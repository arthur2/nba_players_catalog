#!/usr/bin/env python3
"""Build the static NBA mock API under api/.

GitHub Pages for this repository publishes the repository root (legacy
branch source: main, path /). The catalog UI lives under site/, so the
mock API is written to api/ at the repository root and is served at /api/.

Image binaries are not copied. JSON records point at the existing files:
  site/assets/avatars/{playerId}.webp
  site/assets/logos/{abbr}.png
  site/assets/placeholder-avatar.svg

Paths are relative to the published site root.
"""

from __future__ import annotations

import json
import shutil
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
DATA = SITE / "data"
API = ROOT / "api"
V1 = API / "v1"

PLACEHOLDER = "site/assets/placeholder-avatar.svg"


def load(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )


def root_asset(path: str | None) -> str | None:
    if not path:
        return None
    cleaned = path.lstrip("./")
    if cleaned.startswith("site/"):
        return cleaned
    return "site/" + cleaned


def require_asset(rel: str, missing: list[str]) -> str:
    if not (ROOT / rel).is_file():
        missing.append(rel)
    return rel


def team_logo_path(team: dict, missing: list[str]) -> str:
    rel = root_asset(team.get("logo")) or f"site/assets/logos/{str(team.get('abbr') or '').lower()}.png"
    return require_asset(rel, missing)


def player_avatar_path(player: dict, missing: list[str]) -> str:
    if player.get("hasPhoto") and player.get("avatar"):
        rel = root_asset(player.get("avatar"))
    else:
        rel = PLACEHOLDER
    assert rel is not None
    return require_asset(rel, missing)


def team_summary(team: dict, missing: list[str]) -> dict:
    return {
        "id": team["id"],
        "abbr": team.get("abbr"),
        "slug": team.get("slug"),
        "name": team.get("name"),
        "location": team.get("location"),
        "displayName": team.get("displayName"),
        "shortName": team.get("shortName"),
        "nameZh": team.get("nameZh"),
        "cityZh": team.get("cityZh"),
        "color": team.get("color"),
        "alternateColor": team.get("alternateColor"),
        "conference": team.get("conference"),
        "conferenceAbbr": team.get("conferenceAbbr"),
        "division": team.get("division"),
        "divisionAbbr": team.get("divisionAbbr"),
        "record": team.get("record"),
        "homeRecord": team.get("homeRecord"),
        "awayRecord": team.get("awayRecord"),
        "standingSummary": team.get("standingSummary"),
        "standing": team.get("standing"),
        "logoPath": team_logo_path(team, missing),
        "logoUrl": team.get("logoUrl"),
    }


def player_summary(player: dict, missing: list[str]) -> dict:
    stats = player.get("seasonStats") or {}
    return {
        "id": player["id"],
        "firstName": player.get("firstName"),
        "lastName": player.get("lastName"),
        "name": player.get("name"),
        "shortName": player.get("shortName"),
        "nameZh": player.get("nameZh"),
        "slug": player.get("slug"),
        "jersey": player.get("jersey"),
        "position": player.get("position"),
        "positionName": player.get("positionName"),
        "teamId": player.get("teamId"),
        "teamAbbr": player.get("teamAbbr"),
        "teamName": player.get("teamName"),
        "status": player.get("status"),
        "avatarPath": player_avatar_path(player, missing),
        "hasPhoto": bool(player.get("hasPhoto")),
        "seasonStats": {
            "gp": stats.get("gp"),
            "mpg": stats.get("mpg"),
            "ppg": stats.get("ppg"),
            "rpg": stats.get("rpg"),
            "apg": stats.get("apg"),
        },
    }


def game_side(side: dict, teams_by_id: dict, missing: list[str]) -> dict:
    team = teams_by_id.get(str(side.get("id")))
    out = {
        "id": side.get("id"),
        "abbr": side.get("abbr"),
        "name": side.get("name"),
        "score": side.get("score"),
        "record": side.get("record"),
    }
    if team:
        out["nameZh"] = team.get("nameZh")
        out["displayName"] = team.get("displayName")
        out["color"] = team.get("color")
        out["logoPath"] = team_logo_path(team, missing)
    else:
        out["nameZh"] = None
        out["displayName"] = side.get("name")
        out["color"] = None
        out["logoPath"] = None
    return out


def game_summary(game: dict, teams_by_id: dict, missing: list[str]) -> dict:
    return {
        "id": game["id"],
        "date": game.get("date"),
        "dateUtc": (game.get("date") or "")[:10],
        "name": game.get("name"),
        "shortName": game.get("shortName"),
        "seasonType": game.get("seasonType"),
        "seasonLabel": game.get("seasonLabel"),
        "status": game.get("status"),
        "statusText": game.get("statusText"),
        "state": game.get("state"),
        "completed": game.get("completed"),
        "detail": game.get("detail"),
        "venue": game.get("venue"),
        "venueZh": game.get("venueZh"),
        "city": game.get("city"),
        "cityZh": game.get("cityZh"),
        "home": game_side(game.get("home") or {}, teams_by_id, missing),
        "away": game_side(game.get("away") or {}, teams_by_id, missing),
    }


def roster_ref(player: dict, missing: list[str]) -> dict:
    return {
        "id": player["id"],
        "name": player.get("name"),
        "nameZh": player.get("nameZh"),
        "jersey": player.get("jersey"),
        "position": player.get("position"),
        "avatarPath": player_avatar_path(player, missing),
    }


BOXSCORES = DATA / "boxscores"

TEAM_STAT_FIELDS = [
    "points", "fgMade", "fgAttempted", "fgPct",
    "threePtMade", "threePtAttempted", "threePtPct",
    "ftMade", "ftAttempted", "ftPct",
    "rebounds", "offRebounds", "defRebounds",
    "assists", "steals", "blocks", "turnovers", "fouls",
    "fastBreakPoints", "pointsInPaint", "largestLead",
]

PLAYER_STAT_FIELDS = [
    "minutes", "points", "rebounds", "offRebounds", "defRebounds",
    "assists", "steals", "blocks", "turnovers", "fouls",
    "fgMade", "fgAttempted", "fgPct",
    "threePtMade", "threePtAttempted", "threePtPct",
    "ftMade", "ftAttempted", "ftPct", "plusMinus",
]

REGULATION_PERIODS = [(1, "Q1"), (2, "Q2"), (3, "Q3"), (4, "Q4")]


def empty_team_stats() -> dict:
    return {field: None for field in TEAM_STAT_FIELDS}


def period_label(period: int) -> str:
    if period <= 4:
        return f"Q{period}"
    return f"OT{period - 4}"


def placeholder_linescores() -> list[dict]:
    return [{"period": n, "label": label, "home": None, "away": None} for n, label in REGULATION_PERIODS]


def box_player(player: dict, missing: list[str], stats: dict | None = None) -> dict:
    stats = stats or {}
    row = {
        "id": str(player["id"]),
        "name": player.get("name"),
        "nameZh": player.get("nameZh"),
        "jersey": player.get("jersey"),
        "position": player.get("position"),
        "avatarPath": player.get("avatarPath") or player_avatar_path(player, missing),
        "starter": stats.get("starter"),
        "didNotPlay": stats.get("didNotPlay"),
        "dnpReason": stats.get("dnpReason"),
    }
    for field in PLAYER_STAT_FIELDS:
        row[field] = stats.get(field)
    return row


def merge_side_players(roster: list[dict], box_players: list[dict] | None, missing: list[str]) -> list[dict]:
    by_id = {str(p.get("id")): p for p in (box_players or []) if p.get("id") is not None}
    merged = []
    seen = set()
    for player in roster:
        pid = str(player["id"])
        seen.add(pid)
        merged.append(box_player(player, missing, by_id.get(pid)))
    for pid, stats in by_id.items():
        if pid in seen:
            continue
        merged.append(box_player({
            "id": pid,
            "name": stats.get("name"),
            "nameZh": stats.get("nameZh"),
            "jersey": stats.get("jersey"),
            "position": stats.get("position"),
            "avatarPath": stats.get("avatarPath"),
            "hasPhoto": False,
        }, missing, stats))
    return merged


def load_boxscore(game_id: str) -> dict | None:
    path = BOXSCORES / f"{game_id}.json"
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def build_boxscore(game_id: str, home_roster: list[dict], away_roster: list[dict], missing: list[str]) -> dict:
    stored = load_boxscore(game_id)
    if not stored:
        return {
            "populated": False,
            "updatedAt": None,
            "linescores": placeholder_linescores(),
            "home": {
                "teamStats": empty_team_stats(),
                "players": [box_player(p, missing) for p in home_roster],
            },
            "away": {
                "teamStats": empty_team_stats(),
                "players": [box_player(p, missing) for p in away_roster],
            },
        }

    linescores = stored.get("linescores") or placeholder_linescores()
    home_box = stored.get("home") or {}
    away_box = stored.get("away") or {}
    home_stats = empty_team_stats()
    away_stats = empty_team_stats()
    home_stats.update({k: v for k, v in (home_box.get("teamStats") or {}).items() if k in home_stats})
    away_stats.update({k: v for k, v in (away_box.get("teamStats") or {}).items() if k in away_stats})
    return {
        "populated": True,
        "updatedAt": stored.get("updatedAt"),
        "linescores": linescores,
        "home": {
            "teamStats": home_stats,
            "players": merge_side_players(home_roster, home_box.get("players"), missing),
        },
        "away": {
            "teamStats": away_stats,
            "players": merge_side_players(away_roster, away_box.get("players"), missing),
        },
    }


def attach_boxscore(detail: dict, missing: list[str]) -> None:
    home_roster = detail["home"].get("roster") or []
    away_roster = detail["away"].get("roster") or []
    box = build_boxscore(str(detail["id"]), home_roster, away_roster, missing)
    detail["boxscore"] = box
    detail["home"]["teamStats"] = box["home"]["teamStats"]
    detail["away"]["teamStats"] = box["away"]["teamStats"]
    detail["home"]["linescores"] = [
        {"period": row.get("period"), "label": row.get("label"), "score": row.get("home")}
        for row in box["linescores"]
    ]
    detail["away"]["linescores"] = [
        {"period": row.get("period"), "label": row.get("label"), "score": row.get("away")}
        for row in box["linescores"]
    ]
    home_by_id = {str(p["id"]): p for p in box["home"]["players"]}
    away_by_id = {str(p["id"]): p for p in box["away"]["players"]}
    detail["home"]["roster"] = [home_by_id.get(str(p["id"]), box_player(p, missing)) for p in home_roster]
    detail["away"]["roster"] = [away_by_id.get(str(p["id"]), box_player(p, missing)) for p in away_roster]
    # Keep box-score-only players that are not on the current roster.
    roster_home = {str(p["id"]) for p in home_roster}
    roster_away = {str(p["id"]) for p in away_roster}
    for p in box["home"]["players"]:
        if str(p["id"]) not in roster_home:
            detail["home"]["roster"].append(p)
    for p in box["away"]["players"]:
        if str(p["id"]) not in roster_away:
            detail["away"]["roster"].append(p)


def build() -> dict:
    teams = load("teams.json")
    players = load("players.json")
    games = load("games.json")
    meta = load("meta.json")

    missing: list[str] = []
    require_asset(PLACEHOLDER, missing)

    if V1.exists():
        shutil.rmtree(V1)
    V1.mkdir(parents=True, exist_ok=True)

    teams_by_id = {str(t["id"]): t for t in teams}
    players_by_team: dict[str, list] = defaultdict(list)
    for player in players:
        players_by_team[str(player.get("teamId"))].append(player)

    team_summaries = [team_summary(t, missing) for t in teams]
    write_json(V1 / "teams.json", team_summaries)

    for team in teams:
        detail = dict(team)
        detail.pop("logo", None)
        detail["logoPath"] = team_logo_path(team, missing)
        roster = players_by_team.get(str(team["id"]), [])
        detail["roster"] = [roster_ref(p, missing) for p in roster]
        detail["rosterCount"] = len(roster)
        write_json(V1 / "teams" / f"{team['id']}.json", detail)
        write_json(
            V1 / "teams" / str(team["id"]) / "players.json",
            [player_summary(p, missing) for p in roster],
        )

    write_json(V1 / "players.json", [player_summary(p, missing) for p in players])
    for player in players:
        detail = dict(player)
        detail.pop("avatar", None)
        detail["avatarPath"] = player_avatar_path(player, missing)
        team = teams_by_id.get(str(player.get("teamId")))
        if team:
            detail["teamLogoPath"] = team_logo_path(team, missing)
            detail["teamNameZh"] = team.get("nameZh")
        write_json(V1 / "players" / f"{player['id']}.json", detail)

    summaries = [game_summary(g, teams_by_id, missing) for g in games]
    summaries.sort(key=lambda g: (g.get("date") or "", g["id"]))
    write_json(V1 / "games.json", summaries)

    by_date: dict[str, list] = defaultdict(list)
    for game, summary in zip(games, [game_summary(g, teams_by_id, missing) for g in games]):
        by_date[summary["dateUtc"]].append((game, summary))

    dates = []
    for date in sorted(by_date):
        items = sorted(by_date[date], key=lambda pair: (pair[1].get("date") or "", pair[1]["id"]))
        dates.append({
            "date": date,
            "gameCount": len(items),
            "path": f"api/v1/games/by-date/{date}.json",
        })
        hydrated = []
        for game, summary in items:
            row = dict(summary)
            row["broadcasts"] = game.get("broadcasts")
            row["odds"] = game.get("odds")
            row["neutralSite"] = game.get("neutralSite")
            row["region"] = game.get("region")
            hydrated.append(row)
        write_json(V1 / "games" / "by-date" / f"{date}.json", {
            "date": date,
            "gameCount": len(hydrated),
            "games": hydrated,
        })
    write_json(V1 / "games" / "dates.json", dates)

    for game in games:
        detail = game_summary(game, teams_by_id, missing)
        detail["broadcasts"] = game.get("broadcasts")
        detail["odds"] = game.get("odds")
        detail["neutralSite"] = game.get("neutralSite")
        detail["region"] = game.get("region")
        home_id = str((game.get("home") or {}).get("id"))
        away_id = str((game.get("away") or {}).get("id"))
        detail["home"]["roster"] = [roster_ref(p, missing) for p in players_by_team.get(home_id, [])]
        detail["away"]["roster"] = [roster_ref(p, missing) for p in players_by_team.get(away_id, [])]
        attach_boxscore(detail, missing)
        write_json(V1 / "games" / f"{game['id']}.json", detail)

    api_meta = {
        "generatedAt": meta.get("generatedAt"),
        "apiGeneratedFrom": "site/data",
        "season": meta.get("season"),
        "seasonYear": meta.get("seasonYear"),
        "counts": {
            "teams": len(teams),
            "players": len(players),
            "games": len(games),
            "gameDates": len(dates),
            "playersWithPhotos": meta.get("counts", {}).get("playersWithPhotos"),
            "upcomingGames": meta.get("counts", {}).get("upcomingGames"),
        },
        "basePaths": {
            "api": "api/",
            "docs": "api/",
            "openapi": "api/openapi.yaml",
            "v1": "api/v1/",
            "avatars": "site/assets/avatars/",
            "logos": "site/assets/logos/",
            "placeholderAvatar": PLACEHOLDER,
        },
        "assetPathConvention": "Paths such as avatarPath and logoPath are relative to the published site root.",
        "dateConvention": "games/by-date/{YYYY-MM-DD}.json groups games by the UTC calendar date of the tip-off timestamp.",
        "sources": meta.get("sources"),
        "notes": meta.get("notes"),
        "wikipediaEnrichedAt": meta.get("wikipediaEnrichedAt"),
        "zhEnrichedAt": meta.get("zhEnrichedAt"),
        "endpoints": [
            "api/v1/meta.json",
            "api/v1/teams.json",
            "api/v1/teams/{teamId}.json",
            "api/v1/teams/{teamId}/players.json",
            "api/v1/players.json",
            "api/v1/players/{playerId}.json",
            "api/v1/games.json",
            "api/v1/games/dates.json",
            "api/v1/games/by-date/{date}.json",
            "api/v1/games/{gameId}.json",
        ],
    }
    write_json(V1 / "meta.json", api_meta)

    if missing:
        unique = sorted(set(missing))
        raise SystemExit("Missing image assets:\n" + "\n".join(unique))

    json_files = sorted(V1.rglob("*.json"))
    return {
        "jsonFiles": len(json_files),
        "teams": len(teams),
        "players": len(players),
        "games": len(games),
        "dates": len(dates),
    }


def main() -> int:
    result = build()
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
