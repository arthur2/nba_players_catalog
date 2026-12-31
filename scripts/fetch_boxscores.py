#!/usr/bin/env python3
"""Fetch NBA box scores from ESPN's public summary endpoint.

Writes one normalized file per game to site/data/boxscores/{game_id}.json,
then regenerates the static mock API with scripts/build_mock_api.py.

This script is not run by the catalog refresh workflow. Run it explicitly
when box-score data should be filled in.

Examples:
  python3 scripts/fetch_boxscores.py --game-id 401898388
  python3 scripts/fetch_boxscores.py --date 2026-10-05 --only-completed
  python3 scripts/fetch_boxscores.py --only-completed --limit 20
  python3 scripts/fetch_boxscores.py --game-id 401898388 --force
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site" / "data"
GAMES = DATA / "games.json"
PLAYERS = DATA / "players.json"
BOXSCORES = DATA / "boxscores"

SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={game_id}"
UA = "Mozilla/5.0 (compatible; NBACatalog/1.0; +https://github.com/arthur2/nba_players_catalog)"

TEAM_STAT_ALIASES = {
    "points": ("points",),
    "fgMade": ("fieldGoalsMade",),
    "fgAttempted": ("fieldGoalsAttempted",),
    "fgPct": ("fieldGoalPct", "fieldGoalPercentage"),
    "threePtMade": ("threePointFieldGoalsMade", "threePointMade"),
    "threePtAttempted": ("threePointFieldGoalsAttempted", "threePointAttempted"),
    "threePtPct": ("threePointFieldGoalPct", "threePointPercentage"),
    "ftMade": ("freeThrowsMade",),
    "ftAttempted": ("freeThrowsAttempted",),
    "ftPct": ("freeThrowPct", "freeThrowPercentage"),
    "rebounds": ("totalRebounds", "rebounds"),
    "offRebounds": ("offensiveRebounds",),
    "defRebounds": ("defensiveRebounds",),
    "assists": ("assists",),
    "steals": ("steals",),
    "blocks": ("blocks",),
    "turnovers": ("turnovers", "totalTurnovers"),
    "fouls": ("fouls", "totalFouls"),
    "fastBreakPoints": ("fastBreakPoints",),
    "pointsInPaint": ("pointsInPaint",),
    "largestLead": ("largestLead",),
}

PLAYER_STAT_ALIASES = {
    "minutes": ("minutes", "MIN"),
    "points": ("points", "PTS"),
    "rebounds": ("rebounds", "REB", "totalRebounds"),
    "offRebounds": ("offensiveRebounds", "OREB"),
    "defRebounds": ("defensiveRebounds", "DREB"),
    "assists": ("assists", "AST"),
    "steals": ("steals", "STL"),
    "blocks": ("blocks", "BLK"),
    "turnovers": ("turnovers", "TO"),
    "fouls": ("fouls", "PF"),
    "plusMinus": ("plusMinus", "+/-"),
}


def fetch_json(url: str, retries: int = 4, timeout: int = 40) -> dict:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as err:  # noqa: BLE001
            last_err = err
            time.sleep(0.6 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def to_number(value):
    if value is None or value == "" or value == "--":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value) if isinstance(value, float) and value.is_integer() else value
    text = str(value).strip().replace(",", "")
    if text.endswith("%"):
        text = text[:-1]
    try:
        number = float(text)
    except ValueError:
        return None
    return int(number) if number.is_integer() else number


def split_made_attempted(value) -> tuple:
    if value is None:
        return None, None
    text = str(value).strip()
    if "-" not in text:
        return to_number(text), None
    made, attempted = text.split("-", 1)
    return to_number(made), to_number(attempted)


def period_label(period: int) -> str:
    return f"Q{period}" if period <= 4 else f"OT{period - 4}"


def stat_lookup(statistics: list | None) -> dict:
    found = {}
    for item in statistics or []:
        if not isinstance(item, dict):
            continue
        for key in (item.get("name"), item.get("abbreviation"), item.get("label")):
            if key:
                found[str(key)] = item.get("displayValue", item.get("value"))
    return found


def pick(found: dict, aliases: tuple):
    for alias in aliases:
        if alias in found and found[alias] not in (None, ""):
            return found[alias]
    return None


def parse_team_stats(statistics: list | None) -> dict:
    found = stat_lookup(statistics)
    out = {}
    for field, aliases in TEAM_STAT_ALIASES.items():
        out[field] = to_number(pick(found, aliases))
    if out["fgMade"] is None or out["fgAttempted"] is None:
        made, attempted = split_made_attempted(pick(found, ("fieldGoalsMade-fieldGoalsAttempted", "FG")))
        out["fgMade"] = out["fgMade"] if out["fgMade"] is not None else made
        out["fgAttempted"] = out["fgAttempted"] if out["fgAttempted"] is not None else attempted
    if out["threePtMade"] is None or out["threePtAttempted"] is None:
        made, attempted = split_made_attempted(pick(found, ("threePointFieldGoalsMade-threePointFieldGoalsAttempted", "3PT")))
        out["threePtMade"] = out["threePtMade"] if out["threePtMade"] is not None else made
        out["threePtAttempted"] = out["threePtAttempted"] if out["threePtAttempted"] is not None else attempted
    if out["ftMade"] is None or out["ftAttempted"] is None:
        made, attempted = split_made_attempted(pick(found, ("freeThrowsMade-freeThrowsAttempted", "FT")))
        out["ftMade"] = out["ftMade"] if out["ftMade"] is not None else made
        out["ftAttempted"] = out["ftAttempted"] if out["ftAttempted"] is not None else attempted
    return out


def athlete_stats(keys: list, labels: list, values: list) -> dict:
    found = {}
    for index, value in enumerate(values or []):
        if index < len(keys) and keys[index]:
            found[str(keys[index])] = value
        if index < len(labels) and labels[index]:
            found[str(labels[index])] = value
    out = {}
    for field, aliases in PLAYER_STAT_ALIASES.items():
        raw = pick(found, aliases)
        out[field] = raw if field == "minutes" and isinstance(raw, str) and ":" in raw else to_number(raw)
        if field == "minutes" and out[field] is None and raw not in (None, "", "--"):
            out[field] = str(raw)
    fg_made, fg_att = split_made_attempted(pick(found, ("fieldGoalsMade-fieldGoalsAttempted", "FG")))
    tp_made, tp_att = split_made_attempted(pick(found, ("threePointFieldGoalsMade-threePointFieldGoalsAttempted", "3PT")))
    ft_made, ft_att = split_made_attempted(pick(found, ("freeThrowsMade-freeThrowsAttempted", "FT")))
    out["fgMade"], out["fgAttempted"] = fg_made, fg_att
    out["threePtMade"], out["threePtAttempted"] = tp_made, tp_att
    out["ftMade"], out["ftAttempted"] = ft_made, ft_att
    out["fgPct"] = pct(fg_made, fg_att)
    out["threePtPct"] = pct(tp_made, tp_att)
    out["ftPct"] = pct(ft_made, ft_att)
    return out


def pct(made, attempted):
    if made is None or not attempted:
        return None
    return round(100.0 * float(made) / float(attempted), 1)


def competitors(summary: dict) -> list:
    header = summary.get("header") or {}
    competitions = header.get("competitions") or []
    if competitions:
        return competitions[0].get("competitors") or []
    return []


def parse_linescores(summary: dict) -> list[dict]:
    by_side = {"home": [], "away": []}
    for competitor in competitors(summary):
        side = competitor.get("homeAway")
        if side in by_side:
            by_side[side] = competitor.get("linescores") or []
    count = max(len(by_side["home"]), len(by_side["away"]), 4)
    rows = []
    for index in range(count):
        period = index + 1
        home = by_side["home"][index] if index < len(by_side["home"]) else None
        away = by_side["away"][index] if index < len(by_side["away"]) else None
        rows.append({
            "period": period,
            "label": period_label(period),
            "home": to_number((home or {}).get("value", (home or {}).get("displayValue"))) if isinstance(home, dict) else to_number(home),
            "away": to_number((away or {}).get("value", (away or {}).get("displayValue"))) if isinstance(away, dict) else to_number(away),
        })
    return rows


def side_team_ids(summary: dict) -> dict:
    ids = {}
    for competitor in competitors(summary):
        side = competitor.get("homeAway")
        team = competitor.get("team") or {}
        if side in ("home", "away"):
            ids[side] = str(team.get("id") or competitor.get("id") or "")
    return ids


def parse_boxscore(summary: dict, players_by_id: dict | None = None) -> dict:
    players_by_id = players_by_id or {}
    box = summary.get("boxscore") or {}
    team_ids = side_team_ids(summary)
    sides = {
        "home": {"teamStats": {field: None for field in TEAM_STAT_ALIASES}, "players": []},
        "away": {"teamStats": {field: None for field in TEAM_STAT_ALIASES}, "players": []},
    }

    for team_block in box.get("teams") or []:
        team = team_block.get("team") or {}
        team_id = str(team.get("id") or "")
        side = "home" if team_id and team_id == team_ids.get("home") else "away" if team_id and team_id == team_ids.get("away") else None
        if side is None:
            continue
        sides[side]["teamStats"] = parse_team_stats(team_block.get("statistics"))

    for player_block in box.get("players") or []:
        team = player_block.get("team") or {}
        team_id = str(team.get("id") or "")
        side = "home" if team_id and team_id == team_ids.get("home") else "away" if team_id and team_id == team_ids.get("away") else None
        if side is None:
            continue
        for group in player_block.get("statistics") or []:
            keys = group.get("keys") or group.get("names") or []
            labels = group.get("labels") or group.get("names") or []
            for athlete_row in group.get("athletes") or []:
                athlete = athlete_row.get("athlete") or {}
                pid = str(athlete.get("id") or "")
                if not pid:
                    continue
                catalog = players_by_id.get(pid) or {}
                position = athlete.get("position") or {}
                stats = athlete_stats(keys, labels, athlete_row.get("stats") or [])
                reason = athlete_row.get("reason") or athlete_row.get("didNotPlayReason")
                sides[side]["players"].append({
                    "id": pid,
                    "name": catalog.get("name") or athlete.get("displayName"),
                    "nameZh": catalog.get("nameZh"),
                    "jersey": athlete.get("jersey") or catalog.get("jersey"),
                    "position": (position.get("abbreviation") if isinstance(position, dict) else position) or catalog.get("position"),
                    "starter": athlete_row.get("starter"),
                    "didNotPlay": bool(athlete_row.get("didNotPlay")),
                    "dnpReason": reason or None,
                    **stats,
                })

    return {
        "linescores": parse_linescores(summary),
        "home": sides["home"],
        "away": sides["away"],
    }


def load_games() -> list[dict]:
    return json.loads(GAMES.read_text(encoding="utf-8"))


def load_players_by_id() -> dict:
    players = json.loads(PLAYERS.read_text(encoding="utf-8"))
    return {str(p["id"]): p for p in players}


def select_games(games: list[dict], args: argparse.Namespace) -> list[dict]:
    selected = games
    if args.game_id:
        wanted = {str(g) for g in args.game_id}
        selected = [g for g in selected if str(g.get("id")) in wanted]
        missing = wanted - {str(g.get("id")) for g in selected}
        if missing:
            raise SystemExit("Unknown game id(s): " + ", ".join(sorted(missing)))
    if args.date:
        selected = [g for g in selected if str(g.get("date") or "").startswith(args.date)]
    if args.only_completed:
        selected = [g for g in selected if g.get("completed") is True or g.get("state") == "post"]
    if not args.force:
        selected = [g for g in selected if not (BOXSCORES / f"{g['id']}.json").is_file()]
    selected = sorted(selected, key=lambda g: (g.get("date") or "", str(g.get("id"))))
    if args.limit is not None:
        selected = selected[: args.limit]
    return selected


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fetch ESPN NBA box scores into site/data/boxscores/ and rebuild the static API.")
    parser.add_argument("--limit", type=int, default=None, help="Maximum number of games to fetch.")
    parser.add_argument("--date", help="Only games whose UTC tip-off date is YYYY-MM-DD.")
    parser.add_argument("--game-id", action="append", default=[], help="Fetch one game id. Repeat for more than one.")
    parser.add_argument("--only-completed", action="store_true", help="Only games marked completed.")
    parser.add_argument("--force", action="store_true", help="Refetch games that already have a box-score file.")
    parser.add_argument("--skip-build", action="store_true", help="Write box-score files but do not rebuild api/.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.limit is not None and args.limit < 0:
        raise SystemExit("--limit must be >= 0")
    games = select_games(load_games(), args)
    players_by_id = load_players_by_id()
    written = 0
    failures = []
    for game in games:
        game_id = str(game["id"])
        url = SUMMARY_URL.format(game_id=game_id)
        try:
            summary = fetch_json(url)
            parsed = parse_boxscore(summary, players_by_id)
        except Exception as err:  # noqa: BLE001
            failures.append(f"{game_id}: {err}")
            continue
        parsed["gameId"] = game_id
        parsed["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        parsed["source"] = url
        write_json(BOXSCORES / f"{game_id}.json", parsed)
        written += 1
        print(f"Wrote site/data/boxscores/{game_id}.json")

    if not args.skip_build:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from build_mock_api import build
        print(json.dumps(build(), indent=2))

    print(json.dumps({"selected": len(games), "written": written, "failures": failures}, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
