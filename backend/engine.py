import asyncio
import json
import math
import random
import urllib.request
from copy import deepcopy


def overs_to_balls(overs: float) -> int:
    whole = int(overs)
    balls = int(round((overs - whole) * 10))
    return whole * 6 + min(5, max(0, balls))


def balls_to_overs(balls: int) -> float:
    return round((balls // 6) + (balls % 6) / 10.0, 1)


def compute_win_probability(match: dict) -> dict:
    """
    Computes realistic T20/ODI win probability using run-rate differential,
    wickets remaining, target pressure, and chase-overs remaining.
    """
    if match.get("status") == "RESULT":
        return match.get("winProb", {"team1": 0.0, "team2": 100.0})

    limit_overs = int(match.get("chaseOversLimit", 20))
    target = int(match.get("target", 0))
    t1 = match["team1"]
    t2 = match["team2"]

    # Chasing innings active (team2 batting)
    if target > 0 and overs_to_balls(t2.get("overs", 0)) > 0:
        balls_bowled = overs_to_balls(t2["overs"])
        total_balls = limit_overs * 6
        balls_rem = max(0, total_balls - balls_bowled)
        runs_needed = max(0, target - int(t2["runs"]))
        wkts_lost = int(t2["wickets"])

        if runs_needed == 0:
            return {"team1": 0.0, "team2": 100.0}
        if wkts_lost >= 10 or balls_rem == 0:
            return {"team1": 100.0, "team2": 0.0}

        crr = (t2["runs"] * 6.0 / balls_bowled) if balls_bowled > 0 else 8.0
        rrr = runs_needed * 6.0 / balls_rem
        wkts_hand = 10 - wkts_lost

        # Logistic win log-odds: favors team2 when CRR > RRR and wickets in hand >= 5
        z = 0.45 * (crr - rrr) + 0.34 * (wkts_hand - 5) + (1.2 if runs_needed <= balls_rem else -0.25 * ((runs_needed - balls_rem) / 6.0))
        prob_t2 = 100.0 / (1.0 + math.exp(-max(-10.0, min(10.0, z))))
        prob_t2 = round(min(99.0, max(1.0, prob_t2)), 1)
        return {"team1": round(100.0 - prob_t2, 1), "team2": prob_t2}

    # First innings live projection
    balls_b = overs_to_balls(t1.get("overs", 0))
    if balls_b == 0:
        return {"team1": 50.0, "team2": 50.0}
    crr = t1["runs"] * 6.0 / balls_b
    par_crr = 8.6 if limit_overs == 20 else 5.8
    z = 0.42 * (crr - par_crr) - 0.25 * (t1["wickets"] - (balls_b / 24.0))
    prob_t1 = round(min(95.0, max(5.0, 100.0 / (1.0 + math.exp(-max(-8.0, min(8.0, z)))))), 1)
    return {"team1": prob_t1, "team2": round(100.0 - prob_t1, 1)}


def simulate_next_ball(match: dict, outcome_override: str | None = None) -> dict:
    """
    Advances a LIVE match by 1 delivery, updating score, overs, active striker,
    bowler figures, bilingual EN/HI commentary, Manhattan/Worm arrays, and Win Probability.
    """
    m = deepcopy(match)
    if m.get("status") != "LIVE":
        return m

    is_chase = int(m.get("target", 0)) > 0 and overs_to_balls(m["team2"]["overs"]) > 0
    batting_team = m["team2"] if is_chase else m["team1"]
    limit_balls = int(m.get("chaseOversLimit", 20)) * 6

    cur_balls = overs_to_balls(batting_team["overs"])
    if cur_balls >= limit_balls or batting_team["wickets"] >= 10:
        m["status"] = "RESULT"
        return m

    pool = ["0", "1", "1", "2", "4", "6", "1", "W", "0", "4"]
    outcome = outcome_override if outcome_override in {"0", "1", "2", "4", "6", "W"} else random.choice(pool)

    runs_added = 0 if outcome == "W" else int(outcome)
    cur_balls += 1
    batting_team["overs"] = balls_to_overs(cur_balls)
    batting_team["runs"] = int(batting_team["runs"]) + runs_added
    if outcome == "W":
        batting_team["wickets"] = min(10, int(batting_team["wickets"]) + 1)

    # Update striker & bowler figures cleanly
    striker = next((b for b in m.get("batsmen", []) if b.get("onStrike")), (m.get("batsmen") or [None])[0])
    if striker:
        striker["balls"] += 1
        striker["runs"] += runs_added
        if outcome == "4":
            striker["fours"] += 1
        elif outcome == "6":
            striker["sixes"] += 1
        striker["sr"] = round((striker["runs"] * 100.0) / max(1, striker["balls"]), 2)
        if runs_added % 2 == 1 and len(m.get("batsmen", [])) > 1:
            for b in m["batsmen"]:
                b["onStrike"] = not b.get("onStrike", False)

    bowler = (m.get("bowlers") or [None])[0]
    if bowler:
        b_balls = overs_to_balls(bowler["overs"]) + 1
        bowler["overs"] = balls_to_overs(b_balls)
        bowler["runs"] += runs_added
        if outcome == "W":
            bowler["wickets"] += 1
        bowler["econ"] = round((bowler["runs"] * 6.0) / max(1, b_balls), 2)

    # Update partnership, CRR, RRR & Worm/Manhattan charts
    part = m.setdefault("partnership", {"runs": 0, "balls": 0, "batters": "Active Stand"})
    part["balls"] += 1
    part["runs"] += runs_added
    m["crr"] = round((batting_team["runs"] * 6.0) / max(1, cur_balls), 2)

    over_idx = (cur_balls - 1) // 6
    man = m.setdefault("manhattanTeam2", [])
    while len(man) <= over_idx:
        man.append(0)
    man[over_idx] += runs_added

    worm = m.setdefault("wormTeam2" if is_chase else "wormTeam1", [])
    while len(worm) <= over_idx:
        worm.append(batting_team["runs"])
    worm[over_idx] = batting_team["runs"]

    m.setdefault("recentBalls", []).append(outcome)
    m["recentBalls"] = m["recentBalls"][-12:]

    over_label = f"{batting_team['overs']:.1f}"
    b_name = striker["name"].replace("*", "") if striker else "Batter"
    bw_name = bowler["name"].replace("*", "") if bowler else "Bowler"

    comm_templates = {
        "6": (
            f"CLEAN STRIKE! {b_name} dispatches {bw_name} high over long-on for a roaring SIX!",
            f"{over_label}: छक्का! {b_name} ने {bw_name} की गेंद को लॉन्ग-ऑन के ऊपर से दर्शकों में भेजा!",
            "SIX",
        ),
        "4": (
            f"CRACKING FOUR! {b_name} finds the gap at extra cover off {bw_name} — races to the boundary!",
            f"{over_label}: शानदार चौका! {b_name} ने {bw_name} पर एक्स्ट्रा कवर में सटीक टाइमिंग से 4 रन बटोरे!",
            "FOUR",
        ),
        "W": (
            f"OUT! Big breakthrough by {bw_name}! Beats the bat/edge cleanly and sends {b_name} back!",
            f"{over_label}: आउट! {bw_name} को बड़ी सफलता — {b_name} की पारी समाप्त!",
            "W",
        ),
        "2": (
            f"Good running between wickets by {b_name}, converts the gap into 2 runs.",
            f"{over_label}: तेज़ दौड़ के साथ {b_name} ने 2 रन पूरे किए।",
            "2",
        ),
        "1": (
            f"Tucked softly into the leg side by {b_name} for a quick single.",
            f"{over_label}: लेग साइड में हल्का पुश और 1 रन।",
            "1",
        ),
        "0": (
            f"Tight delivery from {bw_name}, defended solidly by {b_name}. Dot ball.",
            f"{over_label}: {bw_name} की सटीक गेंद, {b_name} ने सम्मान के साथ डिफेंड किया।",
            "0",
        ),
    }
    en_txt, hi_txt, ev = comm_templates[outcome]
    m.setdefault("commentary", []).insert(
        0,
        {"over": over_label, "runs": runs_added, "event": ev, "textEn": f"{over_label}: {en_txt}", "textHi": hi_txt},
    )
    m["commentary"] = m["commentary"][:25]

    m["winProb"] = compute_win_probability(m)
    if is_chase:
        rem_runs = max(0, int(m["target"]) - int(batting_team["runs"]))
        rem_balls = max(0, limit_balls - cur_balls)
        m["rrr"] = round((rem_runs * 6.0) / max(1, rem_balls), 2) if rem_balls > 0 else 0.0
        if rem_runs == 0:
            m["status"] = "RESULT"
            m["statusNoteEn"] = f"{batting_team['name']} won by {10 - batting_team['wickets']} wickets!"
            m["statusNoteHi"] = f"{batting_team['nameHi']} ने {10 - batting_team['wickets']} विकेट से जीत दर्ज की!"
        elif rem_balls == 0 or batting_team["wickets"] >= 10:
            m["status"] = "RESULT"
            margin = rem_runs - 1
            m["statusNoteEn"] = f"{m['team1']['name']} won by {margin} runs!" if margin > 0 else "Match Tied!"
            m["statusNoteHi"] = f"{m['team1']['nameHi']} {margin} रन से जीती!" if margin > 0 else "मैच टाई!"
        else:
            m["statusNoteEn"] = f"{batting_team['name']} need {rem_runs} runs in {rem_balls} balls"
            m["statusNoteHi"] = f"{batting_team['nameHi']} को {rem_balls} गेंदों में {rem_runs} रन चाहिए"
    else:
        m["statusNoteEn"] = f"1st Innings in progress — CRR {m['crr']}"
        m["statusNoteHi"] = f"पहली पारी जारी — रन रेट {m['crr']}"

    return m


def _http_get_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "CricPulse-Live/1.0"})
    with urllib.request.urlopen(req, timeout=8.0) as resp:
        return json.loads(resp.read().decode("utf-8"))


async def fetch_external_live_scores(provider: str, api_key: str) -> list[dict]:
    """
    Live adapter for CricketData.org (CricAPI), EntitySport, or Sportmonks when configured.
    Never exposes api_key to clients; normalizes responses into CricPulse match cards.
    """
    if not api_key or provider == "SIMULATOR":
        return []

    if provider == "CRICAPI":
        payload = await asyncio.to_thread(_http_get_json, f"https://api.cricapi.com/v1/currentMatches?apikey={api_key}&offset=0")
        if payload.get("status") != "success":
            raise RuntimeError(payload.get("reason") or "CricketData API rejected request")
        out = []
        for row in (payload.get("data") or [])[:8]:
            t_names = row.get("teams") or ["Team A", "Team B"]
            scores = row.get("score") or []
            s1 = scores[0] if len(scores) > 0 else {"r": 0, "w": 0, "o": 0}
            s2 = scores[1] if len(scores) > 1 else {"r": 0, "w": 0, "o": 0}
            slug = f"{t_names[0].lower().replace(' ', '-')}-vs-{t_names[-1].lower().replace(' ', '-')}-{row.get('id', '')[:8]}"
            out.append({
                "slug": slug,
                "format": str(row.get("matchType", "T20")).upper(),
                "status": "LIVE" if not row.get("matchEnded") else "RESULT",
                "titleEn": row.get("name", "Live Match"),
                "titleHi": row.get("name", "लाइव मैच"),
                "venue": row.get("venue", "Live Stadium"),
                "statusNoteEn": row.get("status", "Live"),
                "statusNoteHi": row.get("status", "लाइव"),
                "team1": {"code": t_names[0][:4].upper(), "name": t_names[0], "nameHi": t_names[0], "runs": s1.get("r", 0), "wickets": s1.get("w", 0), "overs": s1.get("o", 0)},
                "team2": {"code": t_names[-1][:4].upper(), "name": t_names[-1], "nameHi": t_names[-1], "runs": s2.get("r", 0), "wickets": s2.get("w", 0), "overs": s2.get("o", 0)},
            })
        return out

    if provider == "ENTITYSPORT":
        payload = await asyncio.to_thread(_http_get_json, f"https://rest.entitysport.com/v2/matches/?status=3&token={api_key}")
        data = (payload.get("response") or {}).get("items") or []
        return [
            {
                "slug": f"match-{it.get('match_id')}",
                "format": it.get("format_str", "T20"),
                "status": "LIVE",
                "titleEn": it.get("title", "EntitySport Live Match"),
                "titleHi": it.get("title", "लाइव मैच"),
                "venue": (it.get("venue") or {}).get("name", ""),
                "statusNoteEn": it.get("status_note", "Live"),
                "statusNoteHi": it.get("status_note", "लाइव"),
                "team1": {"code": (it.get("teama") or {}).get("short_name", "T1"), "name": (it.get("teama") or {}).get("name", "Team 1"), "nameHi": (it.get("teama") or {}).get("name", "Team 1"), "runs": 0, "wickets": 0, "overs": 0},
                "team2": {"code": (it.get("teamb") or {}).get("short_name", "T2"), "name": (it.get("teamb") or {}).get("name", "Team 2"), "nameHi": (it.get("teamb") or {}).get("name", "Team 2"), "runs": 0, "wickets": 0, "overs": 0},
            }
            for it in data[:8]
        ]

    return []
