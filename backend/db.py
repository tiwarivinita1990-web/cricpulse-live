import json
import os
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("CRICPULSE_DB_PATH", str(ROOT / "backend" / "cricpulse.db")))
SEED_PATH = ROOT / "data" / "matches.json"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS matches (
                slug TEXT PRIMARY KEY,
                series_slug TEXT NOT NULL,
                status TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS series (
                slug TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS provider_config (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                provider TEXT NOT NULL,
                api_key TEXT NOT NULL DEFAULT '',
                base_url TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS watchlist (
                client_id TEXT NOT NULL,
                match_slug TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (client_id, match_slug)
            );
            CREATE TABLE IF NOT EXISTS customer_feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project TEXT NOT NULL,
                page_path TEXT NOT NULL DEFAULT '/',
                page_title TEXT NOT NULL DEFAULT '',
                author TEXT NOT NULL DEFAULT 'Guest User',
                category TEXT NOT NULL DEFAULT 'bug',
                sentiment TEXT NOT NULL DEFAULT 'improve',
                rating INTEGER NOT NULL DEFAULT 5,
                comment TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Open',
                upvotes INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            """
        )

        # Seed initial matches and series if database is fresh
        cur = conn.execute("SELECT COUNT(*) FROM matches")
        if cur.fetchone()[0] == 0 and SEED_PATH.exists():
            seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
            for s in seed.get("series", []):
                conn.execute(
                    "INSERT OR REPLACE INTO series (slug, payload_json) VALUES (?, ?)",
                    (s["slug"], json.dumps(s, ensure_ascii=False)),
                )
            for m in seed.get("matches", []):
                conn.execute(
                    "INSERT OR REPLACE INTO matches (slug, series_slug, status, payload_json, updated_at) VALUES (?, ?, ?, ?, datetime('now'))",
                    (m["slug"], m.get("seriesSlug", ""), m.get("status", "LIVE"), json.dumps(m, ensure_ascii=False)),
                )

        conn.execute(
            "INSERT OR IGNORE INTO provider_config (id, provider, api_key, base_url, updated_at) VALUES (1, 'SIMULATOR', '', '', datetime('now'))"
        )
        conn.commit()


def list_matches() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute("SELECT payload_json FROM matches").fetchall()
    return [json.loads(r["payload_json"]) for r in rows]


def get_match(slug: str) -> dict | None:
    with get_conn() as conn:
        row = conn.execute("SELECT payload_json FROM matches WHERE slug = ?", (slug,)).fetchone()
    return json.loads(row["payload_json"]) if row else None


def save_match(match: dict) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO matches (slug, series_slug, status, payload_json, updated_at) VALUES (?, ?, ?, ?, datetime('now'))",
            (
                match["slug"],
                match.get("seriesSlug", ""),
                match.get("status", "LIVE"),
                json.dumps(match, ensure_ascii=False),
            ),
        )
        conn.commit()


def list_series() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute("SELECT payload_json FROM series").fetchall()
    return [json.loads(r["payload_json"]) for r in rows]


def get_provider_config() -> dict:
    with get_conn() as conn:
        row = conn.execute("SELECT provider, api_key, base_url, updated_at FROM provider_config WHERE id = 1").fetchone()
    if not row:
        return {"provider": "SIMULATOR", "hasKey": False, "baseUrl": ""}
    return {
        "provider": row["provider"],
        "hasKey": bool(row["api_key"]),
        "apiKey": row["api_key"],
        "baseUrl": row["base_url"],
        "updatedAt": row["updated_at"],
    }


def save_provider_config(provider: str, api_key: str, base_url: str = "") -> dict:
    with get_conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO provider_config (id, provider, api_key, base_url, updated_at) VALUES (1, ?, ?, ?, datetime('now'))",
            (provider.upper(), api_key.strip(), base_url.strip()),
        )
        conn.commit()
    return get_provider_config()


def toggle_watchlist(client_id: str, match_slug: str) -> list[str]:
    with get_conn() as conn:
        exists = conn.execute(
            "SELECT 1 FROM watchlist WHERE client_id = ? AND match_slug = ?",
            (client_id, match_slug),
        ).fetchone()
        if exists:
            conn.execute("DELETE FROM watchlist WHERE client_id = ? AND match_slug = ?", (client_id, match_slug))
        else:
            conn.execute(
                "INSERT INTO watchlist (client_id, match_slug, created_at) VALUES (?, ?, datetime('now'))",
                (client_id, match_slug),
            )
        conn.commit()
        rows = conn.execute("SELECT match_slug FROM watchlist WHERE client_id = ?", (client_id,)).fetchall()
    return [r["match_slug"] for r in rows]


def list_feedback(project: str = "cricpulse-live", limit: int = 50) -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, project, page_path AS pagePath, page_title AS pageTitle,
                   author, category, sentiment, rating, comment, status, upvotes,
                   created_at AS createdAt
            FROM customer_feedback
            WHERE project = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (project, int(limit)),
        ).fetchall()
    return [dict(r) for r in rows]


def add_feedback(data: dict) -> dict:
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO customer_feedback
                (project, page_path, page_title, author, category, sentiment, rating, comment, status, upvotes, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', 0, datetime('now'))
            """,
            (
                str(data.get("project") or "cricpulse-live")[:64],
                str(data.get("pagePath") or "/")[:240],
                str(data.get("pageTitle") or "")[:200],
                str(data.get("author") or "Guest User")[:80],
                str(data.get("category") or "bug")[:32],
                str(data.get("sentiment") or "improve")[:24],
                max(1, min(5, int(data.get("rating") or 5))),
                str(data.get("comment") or "")[:2000],
            ),
        )
        conn.commit()
        row = conn.execute(
            """
            SELECT id, project, page_path AS pagePath, page_title AS pageTitle,
                   author, category, sentiment, rating, comment, status, upvotes,
                   created_at AS createdAt
            FROM customer_feedback WHERE id = ?
            """,
            (cur.lastrowid,),
        ).fetchone()
    return dict(row)


def upvote_feedback(item_id: int) -> dict | None:
    with get_conn() as conn:
        conn.execute("UPDATE customer_feedback SET upvotes = upvotes + 1 WHERE id = ?", (int(item_id),))
        conn.commit()
        row = conn.execute(
            """
            SELECT id, project, page_path AS pagePath, page_title AS pageTitle,
                   author, category, sentiment, rating, comment, status, upvotes,
                   created_at AS createdAt
            FROM customer_feedback WHERE id = ?
            """,
            (int(item_id),),
        ).fetchone()
    return dict(row) if row else None

