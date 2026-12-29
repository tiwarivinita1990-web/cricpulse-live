#!/usr/bin/env python3
"""
Syncs real live & recent matches from configured cricket API (Sportmonks / CricAPI)
into data/matches.json with ZERO API tokens saved to disk or git.
"""
import asyncio
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

import db
import engine

MATCHES_PATH = ROOT / "data" / "matches.json"


def ensure_match_shape(m: dict) -> dict:
    t1 = m.setdefault("team1", {"code": "T1", "name": "Team 1", "nameHi": "Team 1", "runs": 0, "wickets": 0, "overs": 0})
    t2 = m.setdefault("team2", {"code": "T2", "name": "Team 2", "nameHi": "Team 2", "runs": 0, "wickets": 0, "overs": 0})
    t1.setdefault("color", "#F59E0B")
    t2.setdefault("color", "#10B981")
    m.setdefault("chaseOversLimit", int(m.get("oversLimit") or 20))
    m.setdefault("venueHi", m.get("venue") or "Stadium")
    m.setdefault("pitchEn", f"{m.get('seriesName', 'Live Cricket')} match center powered by real-time API sync.")
    m.setdefault("pitchHi", f"{m.get('seriesName', 'लाइव क्रिकेट')} — रियल-टाइम API अपडेटेड स्कोरकार्ड।")
    m.setdefault("tossEn", m.get("tossEn") or "Toss info updated live")
    m.setdefault("tossHi", m.get("tossEn") or "टॉस अपडेट")
    m.setdefault("partnership", {"runs": 0, "balls": 0, "batters": f"{t2['code']} innings"})
    m.setdefault("recentBalls", [])
    m.setdefault("batsmen", [])
    m.setdefault("dismissedBatters", [])
    m.setdefault("bowlers", [])
    m.setdefault("matchups", [])
    m.setdefault("wormTeam1", [0, int(t1.get("runs") or 0)])
    m.setdefault("wormTeam2", [0, int(t2.get("runs") or 0)])
    m.setdefault("manhattanTeam2", [int(t2.get("runs") or 0)])
    m.setdefault("wagonZones", [])
    m.setdefault("commentary", [])
    m.setdefault("poll", {"team1Votes": 120, "team2Votes": 145})
    return m


def main() -> int:
    existing = json.loads(MATCHES_PATH.read_text(encoding="utf-8")) if MATCHES_PATH.exists() else {"series": [], "matches": []}

    provider = os.environ.get("CRICKET_PROVIDER", "").upper().strip()
    api_key = os.environ.get("SPORTMONKS_API_TOKEN", "").strip() or os.environ.get("CRICAPI_KEY", "").strip()
    if os.environ.get("SPORTMONKS_API_TOKEN"):
        provider = "SPORTMONKS"
    elif os.environ.get("CRICAPI_KEY"):
        provider = "CRICAPI"

    if not api_key:
        db.init_db()
        cfg = db.get_provider_config()
        if cfg.get("hasKey") and cfg.get("provider") != "SIMULATOR":
            provider = cfg["provider"]
            api_key = cfg["apiKey"]

    if not api_key or not provider:
        print("No API token configured via env or local DB; skipping live snapshot sync.")
        return 0

    live_matches = asyncio.run(engine.fetch_external_live_scores(provider, api_key))
    if not live_matches:
        print("No matches returned by provider; keeping existing matches.json.")
        return 0

    normalized = [ensure_match_shape(m) for m in live_matches]
    live_slugs = {m["slug"] for m in normalized}

    # Keep demo match ind-vs-aus-3rd-t20i-2026-wankhede so interactive simulator route always exists
    keep_fallback = [
        m for m in existing.get("matches", [])
        if m.get("slug") == "ind-vs-aus-3rd-t20i-2026-wankhede" and m.get("slug") not in live_slugs
    ]
    existing_series = {s["slug"]: s for s in existing.get("series", [])}
    for m in normalized:
        ss = m.get("seriesSlug")
        if ss and ss not in existing_series:
            existing_series[ss] = {
                "slug": ss,
                "nameEn": m.get("seriesName") or ss.upper(),
                "nameHi": m.get("seriesName") or ss.upper(),
                "format": m.get("format") or "T20",
                "pointsTable": [],
            }

    out = {
        "series": list(existing_series.values()),
        "matches": normalized + keep_fallback,
        "rssNews": fetch_public_cricket_rss(),
    }
    MATCHES_PATH.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Synced {len(normalized)} real {provider} matches (+{len(keep_fallback)} fallback) and {len(out['rssNews'])} RSS items into {MATCHES_PATH}")
    return 0


def fetch_public_cricket_rss(max_total: int = 12) -> list[dict]:
    import urllib.request
    import xml.etree.ElementTree as ET

    sources = [
        ("ESPNcricinfo", "https://www.espncricinfo.com/rss/content/story/feeds/6.xml"),
        ("BBC Sport", "https://feeds.bbci.co.uk/sport/cricket/rss.xml"),
        ("NDTV Sports", "https://feeds.feedburner.com/ndtvsports-latest"),
    ]
    items = []
    seen = set()
    for name, url in sources:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "CricPulse-Live/1.0"})
            with urllib.request.urlopen(req, timeout=6.0) as resp:
                raw = resp.read()
            root = ET.fromstring(raw)
            for node in root.findall(".//item")[:5]:
                title = (node.findtext("title") or "").strip()
                link = (node.findtext("link") or "").strip()
                pub = (node.findtext("pubDate") or "").strip()
                if not title or title.lower() in seen:
                    continue
                seen.add(title.lower())
                items.append({"source": name, "title": title, "link": link, "pubDate": pub})
                if len(items) >= max_total:
                    return items
        except Exception:
            continue
    return items


if __name__ == "__main__":
    raise SystemExit(main())

