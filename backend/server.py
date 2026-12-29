import asyncio
import html
import json
import os
from pathlib import Path
from typing import Dict, Set

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import db
import engine

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
SITE_URL = os.environ.get("CRICPULSE_SITE_URL", "https://tiwarivinita1990-web.github.io/cricpulse-live").rstrip("/")

app = FastAPI(title="CricPulse Live Server", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PollVote(BaseModel):
    choice: str  # "team1" | "team2"


class ProviderConfigIn(BaseModel):
    provider: str
    apiKey: str = ""
    baseUrl: str = ""


class TickIn(BaseModel):
    outcome: str | None = None


class WatchlistIn(BaseModel):
    clientId: str = "default-app"
    matchSlug: str


class ConnectionManager:
    def __init__(self):
        self.rooms: Dict[str, Set[WebSocket]] = {}

    async def connect(self, slug: str, ws: WebSocket):
        await ws.accept()
        self.rooms.setdefault(slug, set()).add(ws)

    def disconnect(self, slug: str, ws: WebSocket):
        if slug in self.rooms:
            self.rooms[slug].discard(ws)

    async def broadcast(self, slug: str, payload: dict):
        dead = []
        for ws in list(self.rooms.get(slug, set())):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(slug, ws)


ws_manager = ConnectionManager()


@app.on_event("startup")
async def startup_event():
    db.init_db()


@app.get("/health")
def health():
    cfg = db.get_provider_config()
    return {
        "status": "ok",
        "service": "cricpulse-live",
        "provider": cfg["provider"],
        "hasExternalKey": cfg["hasKey"],
        "matchesCount": len(db.list_matches()),
    }


@app.get("/api/matches")
async def api_list_matches():
    cfg = db.get_provider_config()
    matches = db.list_matches()
    external = []
    if cfg["hasKey"] and cfg["provider"] != "SIMULATOR":
        try:
            external = await engine.fetch_external_live_scores(cfg["provider"], cfg["apiKey"])
            for em in external:
                db.save_match(em)
        except Exception as exc:
            return {"matches": matches, "series": db.list_series(), "provider": cfg["provider"], "externalError": str(exc)}
    return {
        "matches": external if external else matches,
        "series": db.list_series(),
        "provider": cfg["provider"],
        "liveCount": sum(1 for x in (external if external else matches) if x.get("status") == "LIVE"),
    }


@app.post("/api/sync")
async def api_sync_live():
    cfg = db.get_provider_config()
    if not (cfg["hasKey"] and cfg["provider"] != "SIMULATOR"):
        return {"ok": False, "provider": cfg["provider"], "message": "No external API key configured on server"}
    external = await engine.fetch_external_live_scores(cfg["provider"], cfg["apiKey"])
    for em in external:
        db.save_match(em)
        await ws_manager.broadcast(em["slug"], {"type": "MATCH_UPDATE", "match": em})
    return {
        "ok": True,
        "provider": cfg["provider"],
        "syncedCount": len(external),
        "liveMatches": [m["titleEn"] for m in external if m.get("status") == "LIVE"],
    }


@app.get("/api/matches/{slug}")
def api_get_match(slug: str):
    m = db.get_match(slug)
    if not m:
        raise HTTPException(status_code=404, detail="Match not found")
    return m


@app.post("/api/matches/{slug}/tick")
async def api_tick_match(slug: str, body: TickIn | None = None):
    m = db.get_match(slug)
    if not m:
        raise HTTPException(status_code=404, detail="Match not found")
    updated = engine.simulate_next_ball(m, body.outcome if body else None)
    db.save_match(updated)
    await ws_manager.broadcast(slug, {"type": "MATCH_UPDATE", "match": updated})
    return updated


@app.post("/api/matches/{slug}/vote")
async def api_vote_poll(slug: str, vote: PollVote):
    m = db.get_match(slug)
    if not m:
        raise HTTPException(status_code=404, detail="Match not found")
    poll = m.setdefault("poll", {"team1Votes": 0, "team2Votes": 0})
    if vote.choice == "team1":
        poll["team1Votes"] = int(poll.get("team1Votes", 0)) + 1
    elif vote.choice == "team2":
        poll["team2Votes"] = int(poll.get("team2Votes", 0)) + 1
    else:
        raise HTTPException(status_code=400, detail="choice must be team1 or team2")
    db.save_match(m)
    await ws_manager.broadcast(slug, {"type": "POLL_UPDATE", "poll": poll})
    return {"slug": slug, "poll": poll}


@app.post("/api/watchlist/toggle")
def api_watchlist_toggle(body: WatchlistIn):
    items = db.toggle_watchlist(body.clientId, body.matchSlug)
    return {"clientId": body.clientId, "watchlist": items}


@app.get("/api/config/provider")
def api_get_provider():
    cfg = db.get_provider_config()
    return {"provider": cfg["provider"], "hasKey": cfg["hasKey"], "baseUrl": cfg["baseUrl"]}


@app.post("/api/config/provider")
def api_save_provider(body: ProviderConfigIn):
    allowed = {"SIMULATOR", "CRICAPI", "ENTITYSPORT", "SPORTMONKS"}
    prov = body.provider.upper().strip()
    if prov not in allowed:
        raise HTTPException(status_code=400, detail="Unsupported cricket API provider")
    saved = db.save_provider_config(prov, body.apiKey, body.baseUrl)
    return {"provider": saved["provider"], "hasKey": saved["hasKey"]}


@app.websocket("/ws/live/{slug}")
async def ws_live_match(websocket: WebSocket, slug: str):
    await ws_manager.connect(slug, websocket)
    try:
        m = db.get_match(slug)
        if m:
            await websocket.send_json({"type": "SNAPSHOT", "match": m})
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                msg = {"action": raw}
            action = msg.get("action")
            if action == "PING":
                await websocket.send_json({"type": "PONG"})
            elif action == "TICK":
                cur = db.get_match(slug)
                if cur:
                    nxt = engine.simulate_next_ball(cur, msg.get("outcome"))
                    db.save_match(nxt)
                    await ws_manager.broadcast(slug, {"type": "MATCH_UPDATE", "match": nxt})
    except WebSocketDisconnect:
        ws_manager.disconnect(slug, websocket)


class FeedbackIn(BaseModel):
    project: str = "cricpulse-live"
    pagePath: str = "/"
    pageTitle: str = ""
    author: str = "Guest User"
    category: str = "bug"
    sentiment: str = "improve"
    rating: int = 5
    comment: str


@app.get("/api/feedback")
def api_list_feedback(project: str = "cricpulse-live", limit: int = 50):
    return {"ok": True, "items": db.list_feedback(project=project, limit=max(1, min(100, limit)))}


@app.post("/api/feedback")
def api_create_feedback(body: FeedbackIn):
    if not body.comment.strip():
        raise HTTPException(status_code=400, detail="Comment cannot be empty")
    item = db.add_feedback(body.model_dump())
    return {"ok": True, "item": item}


@app.post("/api/feedback/{item_id}/upvote")
def api_upvote_feedback(item_id: int):
    item = db.upvote_feedback(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Feedback item not found")
    return {"ok": True, "item": item}


@app.get("/cricket-match/{slug}/", response_class=HTMLResponse)
def ssr_match_seo_page(slug: str):
    """
    Serve full interactive built SEO page when present, or dynamic Server-Side
    Rendered (SSR) fallback for new live matches added at runtime.
    """
    static_match_html = DIST_DIR / "cricket-match" / slug / "index.html"
    if static_match_html.exists():
        return HTMLResponse(content=static_match_html.read_text(encoding="utf-8"))

    m = db.get_match(slug)
    if not m:
        raise HTTPException(status_code=404, detail="Match not found")

    t1, t2 = m["team1"], m["team2"]
    schema = {
        "@context": "https://schema.org",
        "@type": "SportsEvent",
        "name": m["titleEn"],
        "sport": "Cricket",
        "location": {"@type": "Place", "name": m.get("venue", "Stadium")},
        "competitor": [
            {"@type": "SportsTeam", "name": t1["name"]},
            {"@type": "SportsTeam", "name": t2["name"]},
        ],
        "description": m.get("statusNoteEn", ""),
    }
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{html.escape(m["titleEn"])} | CricPulse Live</title>
  <meta name="description" content="{html.escape(m.get('statusNoteEn', ''))} — Fast ad-free live score, win probability, Hindi commentary &amp; scorecard at {html.escape(m.get('venue', ''))}.">
  <link rel="canonical" href="{html.escape(SITE_URL)}/cricket-match/{html.escape(slug)}/">
  <script type="application/ld+json">{json.dumps(schema)}</script>
</head>
<body style="font-family:system-ui,sans-serif;background:#0B1220;color:#F8FAFC;margin:0;padding:24px;">
  <main style="max-width:920px;margin:0 auto;">
    <p><a href="/" style="color:#38BDF8;">← CricPulse Home</a></p>
    <h1>{html.escape(m["titleEn"])}</h1>
    <p style="color:#94A3B8;">{html.escape(m.get("venue", ""))} · {html.escape(m.get("tossEn", ""))}</p>
    <div style="background:#111B2E;padding:18px;border-radius:12px;border:1px solid #1E293B;margin:16px 0;">
      <div style="font-size:22px;font-weight:800;">{html.escape(t1["code"])}: {t1["runs"]}/{t1["wickets"]} ({t1["overs"]})</div>
      <div style="font-size:22px;font-weight:800;margin-top:6px;">{html.escape(t2["code"])}: {t2["runs"]}/{t2["wickets"]} ({t2["overs"]})</div>
      <p style="color:#10B981;font-weight:700;margin-top:10px;">{html.escape(m.get("statusNoteEn", ""))}</p>
    </div>
    <h2>Ball-by-Ball Commentary</h2>
    <ul>
      {''.join(f"<li><strong>{html.escape(str(c.get('over','')))}</strong> — {html.escape(c.get('textEn',''))}</li>" for c in m.get('commentary', []))}
    </ul>
  </main>
  <section id="customer-feedback-section" class="cpfb-section" style="max-width:920px;margin:28px auto;" data-repo="cricpulse-live" data-project="CricPulse Live" data-api-port="8010" data-lang="en" data-theme="dark"></section>
  <script src="/assets/js/feedback-widget.js" defer></script>
</body>
</html>"""


@app.get("/sitemap.xml")
def dynamic_sitemap():
    matches = db.list_matches()
    series = db.list_series()
    urls = [f"<url><loc>{SITE_URL}/</loc></url>"]
    for m in matches:
        urls.append(f"<url><loc>{SITE_URL}/cricket-match/{m['slug']}/</loc></url>")
        urls.append(f"<url><loc>{SITE_URL}/hi/cricket-match/{m['slug']}/</loc></url>")
    for s in series:
        urls.append(f"<url><loc>{SITE_URL}/series/{s['slug']}/</loc></url>")
    xml = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(urls) + "\n</urlset>"
    return Response(content=xml, media_type="application/xml")


if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="static")

