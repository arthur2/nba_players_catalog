#!/usr/bin/env python3
"""Refresh NBA catalog JSON, team logos, and 1:1 player avatars.

Public sources:
  - ESPN site API (teams, rosters, groups, standings, scoreboard, injuries)
  - ESPN web common v3 (season stats, athlete overview/career)
  - ESPN core API (draft details)
  - ESPN CDN (headshots and logos)
  - Wikipedia / Wikidata (team history, championships, player bios and awards)

The generated site under site/ is fully static and does not call these APIs
at runtime.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

from enrich_wikipedia import enrich_catalog
from enrich_zh import enrich_zh

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
DATA = SITE / "data"
AVATARS = SITE / "assets" / "avatars"
LOGOS = SITE / "assets" / "logos"

UA = "Mozilla/5.0 (compatible; NBACatalog/1.0; +https://github.com/arthur2/nba_players_catalog)"
SEASON_YEAR = 2027
SEASON_LABEL = "2026-27"
AVATAR_SIZE = 256
MONTHS = ["202610", "202611", "202612", "202701", "202702", "202703", "202704"]
# ESPN occasionally has no headshot; NBA.com CDN IDs for those roster players.
NBA_HEADSHOT_FALLBACK = {
    "4684443": "1643572",  # Rafael Castro
    "4997530": "1631215",  # Khalifa Diop
    "5106708": "1642578",  # John Ukomadu
}


def fetch(url: str, retries: int = 4, timeout: int = 40) -> bytes:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as err:  # noqa: BLE001
            last_err = err
            time.sleep(0.6 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def fetch_json(url: str) -> dict:
    return json.loads(fetch(url).decode("utf-8"))


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def num(value):
    if value is None or value == "":
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if n.is_integer():
        return int(n)
    return round(n, 1)


def parse_made_att(text: str | None):
    if not text or "-" not in str(text):
        return None, None
    left, right = str(text).split("-", 1)
    return num(left), num(right)


def crop_avatar(raw: bytes, dest: Path) -> None:
    im = Image.open(io.BytesIO(raw)).convert("RGBA")
    alpha = im.split()[-1]
    bbox = alpha.getbbox() or (0, 0, im.width, im.height)
    x0, y0, x1, y1 = bbox
    side = min(im.width, im.height)
    cx = (x0 + x1) // 2
    left = max(0, min(im.width - side, cx - side // 2))
    # Keep the face and upper body: start near the top of the subject.
    top = max(0, min(im.height - side, y0))
    crop = im.crop((left, top, left + side, top + side)).resize(
        (AVATAR_SIZE, AVATAR_SIZE), Image.Resampling.LANCZOS
    )
    canvas = Image.new("RGBA", (AVATAR_SIZE, AVATAR_SIZE), (28, 23, 20, 255))
    canvas.alpha_composite(crop)
    dest.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(dest, "WEBP", quality=82, method=6)


def save_logo(raw: bytes, dest: Path) -> None:
    im = Image.open(io.BytesIO(raw)).convert("RGBA")
    im.thumbnail((256, 256), Image.Resampling.LANCZOS)
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, "PNG", optimize=True)


def season_stats_from_byathlete(entry: dict) -> dict:
    cats = {c.get("name"): c for c in entry.get("categories") or []}
    general = (cats.get("general") or {}).get("values") or []
    offensive = (cats.get("offensive") or {}).get("values") or []
    defensive = (cats.get("defensive") or {}).get("values") or []

    def g(arr, idx):
        return num(arr[idx]) if idx < len(arr) else None

    return {
        "gp": g(general, 0),
        "mpg": g(general, 1),
        "ppg": g(offensive, 0),
        "fgm": g(offensive, 1),
        "fga": g(offensive, 2),
        "fgPct": g(offensive, 3),
        "tpm": g(offensive, 4),
        "tpa": g(offensive, 5),
        "tpPct": g(offensive, 6),
        "ftm": g(offensive, 7),
        "fta": g(offensive, 8),
        "ftPct": g(offensive, 9),
        "apg": g(offensive, 10),
        "tov": g(offensive, 11),
        "rpg": g(general, 11) if len(general) > 11 else g(general, 9),
        "spg": g(defensive, 0),
        "bpg": g(defensive, 1),
        "pf": g(general, 2),
        "dd": g(general, 6),
        "td": g(general, 7),
    }


def stats_from_overview_split(split: dict | None) -> dict | None:
    if not split:
        return None
    stats = split.get("stats") or []
    # overview labels: GP MIN FG% 3P% FT% REB AST BLK STL PF TO PTS
    keys = ["gp", "mpg", "fgPct", "tpPct", "ftPct", "rpg", "apg", "bpg", "spg", "pf", "tov", "ppg"]
    out = {}
    for i, key in enumerate(keys):
        out[key] = num(stats[i]) if i < len(stats) else None
    return out


def career_from_athlete_stats(payload: dict) -> dict | None:
    cats = payload.get("categories") or []
    averages = next((c for c in cats if c.get("name") == "averages"), None)
    if not averages:
        return None
    totals = averages.get("totals") or []
    # labels: GP GS MIN FG FG% 3PT 3P% FT FT% OR DR REB AST BLK STL PF TO PTS
    if len(totals) < 18:
        return None
    fgm, fga = parse_made_att(totals[3])
    tpm, tpa = parse_made_att(totals[5])
    ftm, fta = parse_made_att(totals[7])
    seasons = []
    for row in averages.get("statistics") or []:
        season = (row.get("season") or {}).get("displayName")
        st = row.get("stats") or []
        if not season or len(st) < 18:
            continue
        seasons.append(
            {
                "season": season,
                "team": row.get("teamSlug"),
                "gp": num(st[0]),
                "gs": num(st[1]),
                "mpg": num(st[2]),
                "fgPct": num(st[4]),
                "tpPct": num(st[6]),
                "ftPct": num(st[8]),
                "rpg": num(st[11]),
                "apg": num(st[12]),
                "bpg": num(st[13]),
                "spg": num(st[14]),
                "ppg": num(st[17]),
            }
        )
    return {
        "gp": num(totals[0]),
        "gs": num(totals[1]),
        "mpg": num(totals[2]),
        "fgm": fgm,
        "fga": fga,
        "fgPct": num(totals[4]),
        "tpm": tpm,
        "tpa": tpa,
        "tpPct": num(totals[6]),
        "ftm": ftm,
        "fta": fta,
        "ftPct": num(totals[8]),
        "rpg": num(totals[11]),
        "apg": num(totals[12]),
        "bpg": num(totals[13]),
        "spg": num(totals[14]),
        "pf": num(totals[15]),
        "tov": num(totals[16]),
        "ppg": num(totals[17]),
        "seasons": seasons,
    }


def load_season_leaders() -> dict[str, dict]:
    leaders: dict[str, dict] = {}
    page = 1
    while True:
        url = (
            "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/"
            f"statistics/byathlete?region=us&lang=en&contentorigin=espn"
            f"&isqualified=false&limit=500&season={SEASON_YEAR}&page={page}"
        )
        payload = fetch_json(url)
        for entry in payload.get("athletes") or []:
            athlete = entry.get("athlete") or {}
            pid = str(athlete.get("id") or "")
            if pid:
                leaders[pid] = season_stats_from_byathlete(entry)
        pagination = payload.get("pagination") or {}
        pages = int(pagination.get("pages") or 1)
        if page >= pages:
            break
        page += 1
    return leaders


def fetch_player_extras(player_id: str) -> dict:
    extras: dict = {"career": None, "draft": None, "overviewSeason": None}
    try:
        stats = fetch_json(
            f"https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/{player_id}/stats"
        )
        extras["career"] = career_from_athlete_stats(stats)
    except Exception:
        try:
            overview = fetch_json(
                f"https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/{player_id}/overview"
            )
            splits = ((overview.get("statistics") or {}).get("splits")) or []
            season = next((s for s in splits if s.get("displayName") == "Regular Season"), None)
            career = next((s for s in splits if s.get("displayName") == "Career"), None)
            extras["overviewSeason"] = stats_from_overview_split(season)
            extras["career"] = stats_from_overview_split(career)
        except Exception:
            pass
    try:
        core = fetch_json(
            f"https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/athletes/{player_id}"
        )
        draft = core.get("draft") or {}
        if draft:
            extras["draft"] = {
                "year": draft.get("year"),
                "round": draft.get("round"),
                "pick": draft.get("selection"),
                "display": draft.get("displayText"),
            }
        if core.get("debutYear"):
            extras["debutYear"] = core.get("debutYear")
    except Exception:
        pass
    return extras


def download_avatar(player_id: str, url: str | None) -> bool:
    dest = AVATARS / f"{player_id}.webp"
    if dest.exists() and dest.stat().st_size > 1000:
        return True
    candidates = []
    if url:
        candidates.append(url)
    candidates.append(f"https://a.espncdn.com/i/headshots/nba/players/full/{player_id}.png")
    nba_id = NBA_HEADSHOT_FALLBACK.get(player_id)
    if nba_id:
        candidates.append(f"https://cdn.nba.com/headshots/nba/latest/1040x760/{nba_id}.png")
    for candidate in candidates:
        try:
            raw = fetch(candidate, retries=3, timeout=25)
            if len(raw) < 800:
                continue
            # NBA.com returns a tiny generic silhouette when no photo exists.
            if "cdn.nba.com" in candidate and len(raw) < 20000:
                continue
            crop_avatar(raw, dest)
            return True
        except Exception:
            continue
    return False


def parse_game(event: dict) -> dict | None:
    competitions = event.get("competitions") or []
    if not competitions:
        return None
    comp = competitions[0]
    competitors = {c.get("homeAway"): c for c in comp.get("competitors") or []}
    home = competitors.get("home") or {}
    away = competitors.get("away") or {}
    home_team = home.get("team") or {}
    away_team = away.get("team") or {}
    status = ((comp.get("status") or {}).get("type")) or ((event.get("status") or {}).get("type")) or {}
    venue = comp.get("venue") or {}
    address = venue.get("address") or {}
    broadcasts = []
    for b in comp.get("broadcasts") or []:
        names = b.get("names") or []
        if names:
            broadcasts.extend(names)
        elif (b.get("media") or {}).get("shortName"):
            broadcasts.append(b["media"]["shortName"])
    odds = None
    if comp.get("odds"):
        first = comp["odds"][0]
        odds = {
            "details": first.get("details"),
            "spread": first.get("spread"),
            "overUnder": first.get("overUnder"),
        }
    season = event.get("season") or {}
    return {
        "id": str(event.get("id")),
        "date": event.get("date") or comp.get("date"),
        "name": event.get("name"),
        "shortName": event.get("shortName"),
        "seasonType": season.get("slug") or season.get("type"),
        "seasonLabel": season.get("displayName") or SEASON_LABEL,
        "status": status.get("name"),
        "statusText": status.get("description") or status.get("detail"),
        "state": status.get("state"),
        "completed": bool(status.get("completed")),
        "detail": status.get("detail") or status.get("shortDetail"),
        "venue": venue.get("fullName"),
        "city": address.get("city"),
        "region": address.get("state"),
        "neutralSite": bool(comp.get("neutralSite")),
        "broadcasts": sorted(set(broadcasts)),
        "odds": odds,
        "home": {
            "id": str(home_team.get("id") or home.get("id") or ""),
            "abbr": home_team.get("abbreviation"),
            "name": home_team.get("displayName"),
            "score": num(home.get("score")),
            "record": ((home.get("records") or [{}])[0].get("summary") if home.get("records") else None),
        },
        "away": {
            "id": str(away_team.get("id") or away.get("id") or ""),
            "abbr": away_team.get("abbreviation"),
            "name": away_team.get("displayName"),
            "score": num(away.get("score")),
            "record": ((away.get("records") or [{}])[0].get("summary") if away.get("records") else None),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Refresh NBA catalog data and images")
    parser.add_argument("--skip-images", action="store_true")
    parser.add_argument("--skip-extras", action="store_true", help="Skip per-player career/draft fetches")
    parser.add_argument("--skip-wiki", action="store_true", help="Skip Wikipedia/Wikidata enrichment")
    parser.add_argument("--skip-zh", action="store_true", help="Skip Traditional Chinese enrichment")
    args = parser.parse_args()

    DATA.mkdir(parents=True, exist_ok=True)
    AVATARS.mkdir(parents=True, exist_ok=True)
    LOGOS.mkdir(parents=True, exist_ok=True)

    print("Fetching teams, groups, standings, injuries…")
    teams_payload = fetch_json("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams")
    groups_payload = fetch_json("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/groups")
    standings_payload = fetch_json("https://site.api.espn.com/apis/v2/sports/basketball/nba/standings")
    try:
        injuries_payload = fetch_json("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries")
    except Exception:
        injuries_payload = {"injuries": []}

    division_by_team: dict[str, dict] = {}
    for conf in groups_payload.get("groups") or []:
        for div in conf.get("children") or []:
            for team in div.get("teams") or []:
                division_by_team[str(team.get("id"))] = {
                    "conference": conf.get("name"),
                    "conferenceAbbr": conf.get("abbreviation"),
                    "division": div.get("name"),
                    "divisionAbbr": div.get("abbreviation"),
                }

    standing_by_team: dict[str, dict] = {}
    for conf in standings_payload.get("children") or []:
        entries = ((conf.get("standings") or {}).get("entries")) or []
        ranked = []
        for entry in entries:
            stats = {s.get("name"): s for s in entry.get("stats") or []}
            ranked.append(
                (
                    num((stats.get("playoffSeed") or {}).get("value")) or 99,
                    str((entry.get("team") or {}).get("id")),
                    stats,
                    entry,
                )
            )
        ranked.sort(key=lambda row: row[0])
        for seed, tid, stats, entry in ranked:
            standing_by_team[tid] = {
                "conferenceRank": seed if seed != 99 else None,
                "wins": num((stats.get("wins") or {}).get("value")),
                "losses": num((stats.get("losses") or {}).get("value")),
                "winPct": num((stats.get("winPercent") or {}).get("value")),
                "gamesBehind": num((stats.get("gamesBehind") or {}).get("value")),
                "ppg": num((stats.get("avgPointsFor") or {}).get("displayValue") or (stats.get("avgPointsFor") or {}).get("value")),
                "oppPpg": num((stats.get("avgPointsAgainst") or {}).get("displayValue") or (stats.get("avgPointsAgainst") or {}).get("value")),
                "diff": num((stats.get("differential") or {}).get("displayValue") or (stats.get("differential") or {}).get("value")),
                "streak": (stats.get("streak") or {}).get("displayValue"),
                "record": (stats.get("overall") or {}).get("displayValue")
                or f"{num((stats.get('wins') or {}).get('value'))}-{num((stats.get('losses') or {}).get('value'))}",
            }

    injuries_by_player: dict[str, dict] = {}
    for team_block in injuries_payload.get("injuries") or []:
        for inj in team_block.get("injuries") or []:
            athlete = inj.get("athlete") or {}
            pid = str(athlete.get("id") or "")
            if not pid:
                for link in athlete.get("links") or []:
                    match = re.search(r"/id/(\d+)", link.get("href") or "")
                    if match:
                        pid = match.group(1)
                        break
            if not pid:
                continue
            injuries_by_player[pid] = {
                "status": inj.get("status"),
                "date": inj.get("date"),
                "short": inj.get("shortComment"),
                "long": inj.get("longComment"),
            }

    print("Fetching season stats…")
    season_stats = load_season_leaders()

    teams = []
    players = []
    raw_teams = teams_payload["sports"][0]["leagues"][0]["teams"]
    print(f"Fetching {len(raw_teams)} rosters…")
    for item in raw_teams:
        t = item["team"]
        tid = str(t["id"])
        detail = fetch_json(f"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/{tid}")
        roster = fetch_json(f"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/{tid}/roster")
        team_detail = detail.get("team") or t
        franchise = team_detail.get("franchise") or {}
        venue = franchise.get("venue") or {}
        venue_addr = venue.get("address") or {}
        grouping = division_by_team.get(tid) or {}
        standing = standing_by_team.get(tid) or {}
        record_items = ((team_detail.get("record") or {}).get("items")) or []
        records = {r.get("type"): r.get("summary") for r in record_items}
        coaches = roster.get("coach") or []
        coach_name = None
        if coaches:
            coach_name = f"{coaches[0].get('firstName', '')} {coaches[0].get('lastName', '')}".strip()
        logo_url = None
        for logo in t.get("logos") or []:
            rel = logo.get("rel") or []
            if "dark" in rel and "scoreboard" not in rel:
                logo_url = logo.get("href")
                break
        if not logo_url:
            logo_url = f"https://a.espncdn.com/i/teamlogos/nba/500-dark/{t['abbreviation'].lower()}.png"
        abbr = t["abbreviation"]
        team = {
            "id": tid,
            "abbr": abbr,
            "slug": t.get("slug"),
            "name": t.get("name"),
            "location": t.get("location"),
            "displayName": t.get("displayName"),
            "shortName": t.get("shortDisplayName"),
            "color": f"#{t.get('color')}" if t.get("color") else None,
            "alternateColor": f"#{t.get('alternateColor')}" if t.get("alternateColor") else None,
            "conference": grouping.get("conference"),
            "conferenceAbbr": grouping.get("conferenceAbbr"),
            "division": grouping.get("division"),
            "divisionAbbr": grouping.get("divisionAbbr"),
            "venue": venue.get("fullName"),
            "city": venue_addr.get("city"),
            "region": venue_addr.get("state"),
            "coach": coach_name,
            "record": records.get("total") or standing.get("record") or roster.get("team", {}).get("recordSummary"),
            "homeRecord": records.get("home"),
            "awayRecord": records.get("road"),
            "standingSummary": team_detail.get("standingSummary") or roster.get("team", {}).get("standingSummary"),
            "standing": standing,
            "logo": f"assets/logos/{abbr.lower()}.png",
            "logoUrl": logo_url,
        }
        teams.append(team)

        if not args.skip_images:
            try:
                save_logo(fetch(logo_url), LOGOS / f"{abbr.lower()}.png")
            except Exception as err:
                print(f"  logo failed {abbr}: {err}")

        for athlete in roster.get("athletes") or []:
            pid = str(athlete.get("id"))
            pos = athlete.get("position") or {}
            birth = athlete.get("birthPlace") or {}
            college = athlete.get("college") or {}
            headshot = (athlete.get("headshot") or {}).get("href")
            player = {
                "id": pid,
                "firstName": athlete.get("firstName"),
                "lastName": athlete.get("lastName"),
                "name": athlete.get("displayName") or athlete.get("fullName"),
                "shortName": athlete.get("shortName"),
                "slug": athlete.get("slug"),
                "jersey": athlete.get("jersey"),
                "position": pos.get("abbreviation") or pos.get("name"),
                "positionName": pos.get("displayName") or pos.get("name"),
                "height": athlete.get("displayHeight"),
                "heightIn": athlete.get("height"),
                "weight": athlete.get("displayWeight"),
                "weightLb": athlete.get("weight"),
                "age": athlete.get("age"),
                "birthDate": (athlete.get("dateOfBirth") or "")[:10] or None,
                "birthCity": birth.get("city"),
                "birthState": birth.get("state"),
                "country": birth.get("country"),
                "college": college.get("name") if isinstance(college, dict) else college,
                "experience": (athlete.get("experience") or {}).get("years"),
                "debutYear": athlete.get("debutYear"),
                "status": (athlete.get("status") or {}).get("name"),
                "teamId": tid,
                "teamAbbr": abbr,
                "teamName": t.get("displayName"),
                "headshotUrl": headshot,
                "avatar": f"assets/avatars/{pid}.webp",
                "hasPhoto": False,
                "seasonStats": season_stats.get(pid),
                "injury": injuries_by_player.get(pid),
            }
            players.append(player)
        print(f"  {abbr}: {len(roster.get('athletes') or [])} players")

    extras_by_id: dict[str, dict] = {}
    if not args.skip_extras:
        print(f"Fetching career/draft for {len(players)} players…")
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
            futures = {pool.submit(fetch_player_extras, p["id"]): p["id"] for p in players}
            done = 0
            for fut in concurrent.futures.as_completed(futures):
                pid = futures[fut]
                try:
                    extras_by_id[pid] = fut.result()
                except Exception:
                    extras_by_id[pid] = {}
                done += 1
                if done % 50 == 0:
                    print(f"  extras {done}/{len(players)}")

    photo_count = 0
    if not args.skip_images:
        print(f"Downloading and cropping {len(players)} headshots…")
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            futures = {
                pool.submit(download_avatar, p["id"], p.get("headshotUrl")): p["id"] for p in players
            }
            results = {}
            done = 0
            for fut in concurrent.futures.as_completed(futures):
                pid = futures[fut]
                try:
                    results[pid] = bool(fut.result())
                except Exception:
                    results[pid] = False
                done += 1
                if done % 50 == 0:
                    print(f"  photos {done}/{len(players)}")
        for p in players:
            p["hasPhoto"] = bool(results.get(p["id"]))
            if p["hasPhoto"]:
                photo_count += 1
            else:
                p["avatar"] = "assets/placeholder-avatar.svg"
    else:
        for p in players:
            dest = AVATARS / f"{p['id']}.webp"
            p["hasPhoto"] = dest.exists()
            if p["hasPhoto"]:
                photo_count += 1
            else:
                p["avatar"] = "assets/placeholder-avatar.svg"

    for p in players:
        extra = extras_by_id.get(p["id"]) or {}
        if extra.get("career"):
            p["careerStats"] = extra["career"]
        if extra.get("overviewSeason") and not p.get("seasonStats"):
            p["seasonStats"] = extra["overviewSeason"]
        if extra.get("draft"):
            p["draft"] = extra["draft"]
        if extra.get("debutYear") and not p.get("debutYear"):
            p["debutYear"] = extra["debutYear"]
        p.pop("headshotUrl", None)

    print("Fetching 2026-27 schedule by month…")
    games_by_id: dict[str, dict] = {}
    for month in MONTHS:
        payload = fetch_json(
            "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/"
            f"scoreboard?dates={month}&limit=1000"
        )
        for event in payload.get("events") or []:
            game = parse_game(event)
            if game and game["id"]:
                games_by_id[game["id"]] = game
        print(f"  {month}: {len(payload.get('events') or [])} events")

    games = sorted(games_by_id.values(), key=lambda g: g.get("date") or "")
    now = datetime.now(timezone.utc)
    upcoming = [
        g
        for g in games
        if not g.get("completed")
        and g.get("state") != "post"
        and (g.get("date") or "") >= now.strftime("%Y-%m-%dT%H:%M")
    ]

    by_division: dict[str, list] = {}
    for team in teams:
        by_division.setdefault(team.get("division") or "", []).append(team)
    for members in by_division.values():
        members.sort(
            key=lambda t: (
                -((t.get("standing") or {}).get("winPct") or 0),
                -((t.get("standing") or {}).get("wins") or 0),
            )
        )
        for idx, team in enumerate(members, start=1):
            summary = team.get("standingSummary") or ""
            if (not summary) or ("Conference Division" in summary):
                suffix = "th" if 10 <= idx % 100 <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(idx % 10, "th")
                team["standingSummary"] = f"{idx}{suffix} in {team.get('division')} Division"

    teams.sort(key=lambda t: t["displayName"])
    players.sort(key=lambda p: (p.get("lastName") or "", p.get("firstName") or ""))

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    meta = {
        "generatedAt": generated_at,
        "season": SEASON_LABEL,
        "seasonYear": SEASON_YEAR,
        "counts": {
            "teams": len(teams),
            "players": len(players),
            "playersWithPhotos": photo_count,
            "games": len(games),
            "upcomingGames": len(upcoming),
        },
        "sources": [
            {
                "name": "ESPN public site API",
                "url": "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/",
                "usedFor": "Teams, rosters, standings, groups, injuries, schedule",
            },
            {
                "name": "ESPN web common v3 API",
                "url": "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/",
                "usedFor": "Current-season and career player statistics",
            },
            {
                "name": "ESPN core API",
                "url": "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/",
                "usedFor": "Draft year, round, and pick",
            },
            {
                "name": "ESPN CDN",
                "url": "https://a.espncdn.com/",
                "usedFor": "Public team logos and player headshots",
            },
        ],
        "notes": [
            "Player photos are public ESPN headshots cropped to 256×256 square avatars.",
            "Game times are stored in UTC and rendered in the visitor's local timezone, with an Eastern Time option.",
            "NBA.com endpoints were unavailable from the build environment (HTTP 403 / timeouts), so ESPN public JSON was used.",
        ],
    }

    if not args.skip_wiki:
        enrich_catalog(teams, players, meta)
    if not args.skip_zh:
        enrich_zh(teams, players, games, meta)

    write_json(DATA / "meta.json", meta)
    write_json(DATA / "teams.json", teams)
    write_json(DATA / "players.json", players)
    write_json(DATA / "games.json", games)
    print(json.dumps(meta["counts"], indent=2))
    print(f"Wrote catalog generated at {generated_at}")
    from build_mock_api import build
    print(json.dumps(build(), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
