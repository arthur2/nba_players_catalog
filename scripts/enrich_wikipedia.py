#!/usr/bin/env python3
"""Enrich catalog JSON with Wikipedia and Wikidata facts.

Uses:
  - Wikidata SPARQL / EntityData for ESPN ID → article mapping and bio gaps
  - English Wikipedia API for summaries and infobox fields

Wikipedia text is reused under CC BY-SA 4.0. The static site stores extracts
locally so the published catalog does not call Wikipedia at runtime.
"""

from __future__ import annotations

import argparse
import json
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site" / "data"
WIKI_UA = (
    "NBACatalog/1.0 (https://github.com/arthur2/nba_players_catalog; "
    "educational NBA catalog; Wikipedia/Wikidata enrichment)"
)

TEAM_TITLES = {
    "ATL": "Atlanta Hawks",
    "BOS": "Boston Celtics",
    "BKN": "Brooklyn Nets",
    "CHA": "Charlotte Hornets",
    "CHI": "Chicago Bulls",
    "CLE": "Cleveland Cavaliers",
    "DAL": "Dallas Mavericks",
    "DEN": "Denver Nuggets",
    "DET": "Detroit Pistons",
    "GS": "Golden State Warriors",
    "HOU": "Houston Rockets",
    "IND": "Indiana Pacers",
    "LAC": "Los Angeles Clippers",
    "LAL": "Los Angeles Lakers",
    "MEM": "Memphis Grizzlies",
    "MIA": "Miami Heat",
    "MIL": "Milwaukee Bucks",
    "MIN": "Minnesota Timberwolves",
    "NO": "New Orleans Pelicans",
    "NY": "New York Knicks",
    "OKC": "Oklahoma City Thunder",
    "ORL": "Orlando Magic",
    "PHI": "Philadelphia 76ers",
    "PHX": "Phoenix Suns",
    "POR": "Portland Trail Blazers",
    "SAC": "Sacramento Kings",
    "SA": "San Antonio Spurs",
    "TOR": "Toronto Raptors",
    "UTAH": "Utah Jazz",
    "WSH": "Washington Wizards",
}


def wiki_fetch(url: str, retries: int = 4, timeout: int = 45) -> bytes:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": WIKI_UA, "Accept": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as err:  # noqa: BLE001
            last_err = err
            time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Wikipedia/Wikidata request failed: {url}: {last_err}")


def wiki_json(url: str) -> dict:
    return json.loads(wiki_fetch(url).decode("utf-8"))


def write_json(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def strip_wiki(text: str | None) -> str:
    if not text:
        return ""
    value = text
    value = re.sub(r"<!--.*?-->", "", value, flags=re.S)
    value = re.sub(r"<ref[^>]*>.*?</ref>", "", value, flags=re.S | re.I)
    value = re.sub(r"<ref[^/]*/>", "", value, flags=re.I)
    value = re.sub(r"\{\{\s*nbsp\s*\}\}", " ", value, flags=re.I)
    value = re.sub(r"\{\{\s*br\s*\}\}", "\n", value, flags=re.I)
    value = re.sub(r"<br\s*/?>", "\n", value, flags=re.I)
    value = re.sub(r"\{\{\s*nbay\|(\d+)\|end\s*\}\}", lambda m: f"{m.group(1)}–{str(int(m.group(1)) + 1)[-2:]}", value, flags=re.I)
    value = re.sub(r"\{\{\s*nbay\|(\d+)\|start\s*\}\}", lambda m: f"{m.group(1)}–{str(int(m.group(1)) + 1)[-2:]}", value, flags=re.I)
    value = re.sub(r"\{\{\s*nasg\|(\d+)\s*\}\}", r"\1", value, flags=re.I)
    value = re.sub(
        r"\{\{\s*(?:ubl|unbulleted list|plainlist|hlist)\s*\|(.*?)\}\}",
        lambda m: m.group(1).replace("|", "\n"),
        value,
        flags=re.S | re.I,
    )
    value = re.sub(r"\{\{[^{}]*\}\}", "", value)
    value = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", value)
    value = value.replace("'''", "").replace("''", "")
    value = re.sub(r"<[^>]+>", "", value)
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{2,}", "\n", value)
    return value.strip(" \n|")


def extract_infobox(wikitext: str, names: tuple[str, ...]) -> str:
    lower = wikitext.lower()
    start = -1
    for name in names:
        idx = lower.find("{{" + name.lower())
        if idx != -1 and (start == -1 or idx < start):
            start = idx
    if start == -1:
        return ""
    depth = 0
    i = start
    while i < len(wikitext) - 1:
        pair = wikitext[i : i + 2]
        if pair == "{{":
            depth += 1
            i += 2
            continue
        if pair == "}}":
            depth -= 1
            i += 2
            if depth == 0:
                return wikitext[start:i]
            continue
        i += 1
    return ""


def infobox_fields(infobox: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    if not infobox:
        return fields
    body = infobox[2:-2]
    depth = 0
    key = None
    buf: list[str] = []
    i = 0
    while i < len(body):
        pair = body[i : i + 2]
        if pair == "{{":
            depth += 1
            buf.append(pair)
            i += 2
            continue
        if pair == "}}":
            depth = max(0, depth - 1)
            buf.append(pair)
            i += 2
            continue
        if depth == 0 and body[i] == "|" and (i == 0 or body[i - 1] == "\n"):
            if key is not None:
                fields[key] = "".join(buf).strip()
            i += 1
            key_buf = []
            while i < len(body) and body[i] != "=":
                key_buf.append(body[i])
                i += 1
            key = "".join(key_buf).strip().lower()
            buf = []
            i += 1
            continue
        buf.append(body[i])
        i += 1
    if key is not None:
        fields[key] = "".join(buf).strip()
    return fields


def parse_highlights(raw: str | None) -> list[str]:
    text = strip_wiki(raw)
    items = []
    for line in text.splitlines():
        line = line.strip(" *•\t")
        line = re.sub(r"(\d{4}–\d{2})–(\d{4}–\d{2})", r"\1 to \2", line)
        if line:
            items.append(line)
    return items[:16]


def parse_champ_count(raw: str | None) -> dict:
    text = strip_wiki(raw)
    years = re.findall(r"\b(?:19|20)\d{2}\b", text)
    count_match = re.search(r"\b(\d+)\b", text)
    return {
        "count": int(count_match.group(1)) if count_match else (len(years) or 0),
        "years": years,
        "text": re.sub(r"\s+", " ", text).strip(),
    }


def wiki_url(title: str) -> str:
    return "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"))


def fetch_pages(titles: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for i in range(0, len(titles), 20):
        chunk = titles[i : i + 20]
        query = urllib.parse.urlencode(
            {
                "action": "query",
                "prop": "revisions|extracts|pageprops",
                "rvprop": "content",
                "rvslots": "main",
                "exintro": "1",
                "explaintext": "1",
                "exlimit": "20",
                "redirects": "1",
                "titles": "|".join(chunk),
                "format": "json",
                "formatversion": "2",
            }
        )
        payload = wiki_json("https://en.wikipedia.org/w/api.php?" + query)
        redirects = {
            item["from"]: item["to"]
            for item in (payload.get("query") or {}).get("redirects") or []
        }
        pages = {(page.get("title") or ""): page for page in (payload.get("query") or {}).get("pages") or []}
        for title in chunk:
            resolved = redirects.get(title, title)
            page = pages.get(resolved) or pages.get(title)
            if not page or page.get("missing"):
                continue
            revisions = page.get("revisions") or []
            wikitext = ""
            if revisions:
                wikitext = ((revisions[0].get("slots") or {}).get("main") or {}).get("content") or ""
            out[title] = {
                "title": page.get("title") or resolved,
                "extract": (page.get("extract") or "").strip(),
                "wikitext": wikitext,
                "wikidata": ((page.get("pageprops") or {}).get("wikibase_item")),
            }
        time.sleep(0.15)
    return out


def sparql(query: str) -> list[dict]:
    url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(query)
    payload = wiki_json(url)
    return payload.get("results", {}).get("bindings") or []


def map_players_by_espn(player_ids: list[str]) -> dict[str, dict]:
    mapped: dict[str, dict] = {}
    for i in range(0, len(player_ids), 60):
        chunk = player_ids[i : i + 60]
        values = " ".join(f'"{pid}"' for pid in chunk)
        rows = sparql(
            f"""
            SELECT ?espn ?player ?article ?birthPlaceLabel ?countryLabel ?collegeLabel ?draftTeamLabel WHERE {{
              VALUES ?espn {{ {values} }}
              ?player wdt:P3685 ?espn.
              OPTIONAL {{
                ?article schema:about ?player;
                         schema:isPartOf <https://en.wikipedia.org/>.
              }}
              OPTIONAL {{ ?player wdt:P19 ?birthPlace. }}
              OPTIONAL {{ ?player wdt:P27 ?country. }}
              OPTIONAL {{ ?player wdt:P69 ?college. }}
              OPTIONAL {{ ?player wdt:P647 ?draftTeam. }}
              SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
            }}
            """
        )
        for row in rows:
            espn = row.get("espn", {}).get("value")
            if not espn:
                continue
            article = row.get("article", {}).get("value") or ""
            title = urllib.parse.unquote(article.rsplit("/", 1)[-1]).replace("_", " ") if article else None
            current = mapped.setdefault(
                espn,
                {
                    "wikidata": (row.get("player", {}).get("value") or "").rsplit("/", 1)[-1],
                    "title": title,
                    "birthPlace": None,
                    "country": None,
                    "college": None,
                    "draftTeam": None,
                },
            )
            if title and not current.get("title"):
                current["title"] = title
            for src, dest in (
                ("birthPlaceLabel", "birthPlace"),
                ("countryLabel", "country"),
                ("collegeLabel", "college"),
                ("draftTeamLabel", "draftTeam"),
            ):
                value = (row.get(src) or {}).get("value")
                if value and not str(value).startswith("Q"):
                    current[dest] = current.get(dest) or value
        time.sleep(0.2)
    return mapped


def search_wikipedia_title(name: str) -> str | None:
    query = urllib.parse.urlencode(
        {
            "action": "query",
            "list": "search",
            "srsearch": f"{name} basketball",
            "srlimit": "5",
            "format": "json",
        }
    )
    payload = wiki_json("https://en.wikipedia.org/w/api.php?" + query)
    hits = ((payload.get("query") or {}).get("search")) or []
    lowered = name.lower()
    for hit in hits:
        title = hit.get("title") or ""
        if lowered in title.lower() or title.lower() in lowered:
            return title
    return hits[0]["title"] if hits else None


def enrich_teams(teams: list[dict]) -> dict:
    titles = [TEAM_TITLES[t["abbr"]] for t in teams if t.get("abbr") in TEAM_TITLES]
    pages = fetch_pages(titles)
    filled = 0
    for team in teams:
        title = TEAM_TITLES.get(team.get("abbr") or "")
        page = pages.get(title or "")
        if not page:
            continue
        fields = infobox_fields(extract_infobox(page["wikitext"], ("Infobox basketball club", "Infobox NBA team")))
        champs = parse_champ_count(fields.get("league_champs"))
        wiki = {
            "title": page["title"],
            "url": wiki_url(page["title"]),
            "wikidata": page.get("wikidata"),
            "summary": page.get("extract") or "",
            "founded": strip_wiki(fields.get("founded")),
            "history": strip_wiki(fields.get("history")),
            "arena": strip_wiki(fields.get("arena")),
            "colors": strip_wiki(fields.get("colors") or fields.get("colours")),
            "coach": strip_wiki(fields.get("coach") or fields.get("head_coach")),
            "owner": strip_wiki(fields.get("owner")),
            "gm": strip_wiki(fields.get("gm") or fields.get("general_manager")),
            "championships": champs,
            "conferenceTitles": parse_champ_count(fields.get("conf_champs")),
            "divisionTitles": parse_champ_count(fields.get("div_champs")),
        }
        team["wikipedia"] = wiki
        if wiki["coach"] and (not team.get("coach") or team.get("coach") != wiki["coach"]):
            # Keep ESPN coach when present; Wikipedia fills blanks.
            if not team.get("coach"):
                team["coach"] = wiki["coach"]
        if wiki["arena"] and not team.get("venue"):
            team["venue"] = wiki["arena"]
        filled += 1
    return {"teamsWithWikipedia": filled}


def parse_birth_place(raw: str | None) -> tuple[str | None, str | None]:
    text = strip_wiki(raw)
    if not text:
        return None, None
    parts = [p.strip() for p in text.split(",") if p.strip()]
    if len(parts) >= 2:
        return parts[0], parts[-1]
    return text, None


def enrich_players(players: list[dict]) -> dict:
    mapping = map_players_by_espn([p["id"] for p in players])
    missing_titles = []
    for player in players:
        info = mapping.get(player["id"]) or {}
        if not info.get("title"):
            missing_titles.append(player)
    print(f"  Wikidata matched {len(mapping)}/{len(players)} players; searching Wikipedia for {len(missing_titles)} unmatched")
    for player in missing_titles:
        try:
            title = search_wikipedia_title(player["name"])
        except Exception:
            title = None
        if title:
            mapping.setdefault(player["id"], {})["title"] = title
        time.sleep(0.1)

    titles = sorted({(mapping.get(p["id"]) or {}).get("title") for p in players if (mapping.get(p["id"]) or {}).get("title")})
    pages = fetch_pages(titles)
    stats = {
        "playersWithWikipedia": 0,
        "collegeFilled": 0,
        "draftFilled": 0,
        "countryFilled": 0,
        "birthplaceFilled": 0,
        "highlightsFilled": 0,
    }
    for player in players:
        info = mapping.get(player["id"]) or {}
        title = info.get("title")
        page = pages.get(title or "")
        wiki = {
            "title": title,
            "url": wiki_url(title) if title else None,
            "wikidata": info.get("wikidata"),
            "summary": "",
            "highlights": [],
            "draftTeam": info.get("draftTeam"),
        }
        fields = {}
        if page:
            fields = infobox_fields(
                extract_infobox(page["wikitext"], ("Infobox basketball biography", "Infobox NBA biography"))
            )
            wiki["title"] = page["title"]
            wiki["url"] = wiki_url(page["title"])
            wiki["wikidata"] = page.get("wikidata") or wiki.get("wikidata")
            wiki["summary"] = page.get("extract") or ""
            wiki["highlights"] = parse_highlights(fields.get("highlights") or fields.get("career_highlights"))
            wiki["college"] = strip_wiki(fields.get("college") or fields.get("high_school"))
            wiki["birthPlace"] = strip_wiki(fields.get("birth_place"))
            wiki["draftTeam"] = strip_wiki(fields.get("draft_team")) or wiki.get("draftTeam")
            stats["playersWithWikipedia"] += 1
        elif title:
            wiki["url"] = wiki_url(title)
            stats["playersWithWikipedia"] += 1

        if not player.get("college"):
            college = wiki.get("college") or info.get("college")
            if college:
                player["college"] = college
                stats["collegeFilled"] += 1
        if not player.get("country"):
            country = info.get("country")
            if not country and wiki.get("birthPlace"):
                _, country = parse_birth_place(wiki.get("birthPlace"))
            if country:
                player["country"] = country
                stats["countryFilled"] += 1
        if not player.get("birthCity"):
            city, _ = parse_birth_place(wiki.get("birthPlace") or info.get("birthPlace"))
            if city:
                player["birthCity"] = city
                stats["birthplaceFilled"] += 1
        if not player.get("draft"):
            year = strip_wiki(fields.get("draft_year"))
            rnd = strip_wiki(fields.get("draft_round"))
            pick = strip_wiki(fields.get("draft_pick"))
            if year and year.isdigit():
                display = year
                if rnd.isdigit() and pick.isdigit():
                    display = f"{year} Round {rnd} Pick {pick}"
                elif rnd.isdigit():
                    display = f"{year} Round {rnd}"
                player["draft"] = {
                    "year": int(year),
                    "round": int(rnd) if rnd.isdigit() else None,
                    "pick": int(pick) if pick.isdigit() else None,
                    "team": wiki.get("draftTeam"),
                    "display": display,
                    "source": "Wikipedia",
                }
                stats["draftFilled"] += 1
        elif wiki.get("draftTeam") and not player["draft"].get("team"):
            player["draft"]["team"] = wiki["draftTeam"]
        if wiki["highlights"]:
            stats["highlightsFilled"] += 1
        player["wikipedia"] = wiki
    return stats


def enrich_catalog(teams: list[dict], players: list[dict], meta: dict | None = None) -> dict:
    print("Enriching teams from Wikipedia…")
    team_stats = enrich_teams(teams)
    print("Enriching players from Wikidata/Wikipedia…")
    player_stats = enrich_players(players)
    counts = {**team_stats, **player_stats}
    if meta is not None:
        meta.setdefault("counts", {}).update(
            {
                "teamsWithWikipedia": counts["teamsWithWikipedia"],
                "playersWithWikipedia": counts["playersWithWikipedia"],
                "playersWithHighlights": counts["highlightsFilled"],
            }
        )
        sources = meta.setdefault("sources", [])
        wiki_sources = [
            {
                "name": "Wikipedia",
                "url": "https://en.wikipedia.org/",
                "usedFor": "Team history, championships, colors, player bios, awards, and article links",
            },
            {
                "name": "Wikidata",
                "url": "https://www.wikidata.org/",
                "usedFor": "ESPN-to-Wikipedia mapping and bio gap filling",
            },
        ]
        existing = {s.get("name") for s in sources}
        for source in wiki_sources:
            if source["name"] not in existing:
                sources.append(source)
        notes = meta.setdefault("notes", [])
        credit = (
            "Wikipedia summaries and infobox facts are reused under CC BY-SA 4.0. "
            "Each team and player page links back to the source article."
        )
        if credit not in notes:
            notes.append(credit)
        meta["wikipediaEnrichedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(json.dumps(counts, indent=2))
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(description="Enrich existing catalog JSON from Wikipedia/Wikidata")
    parser.parse_args()
    teams = json.loads((DATA / "teams.json").read_text(encoding="utf-8"))
    players = json.loads((DATA / "players.json").read_text(encoding="utf-8"))
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    enrich_catalog(teams, players, meta)
    write_json(DATA / "teams.json", teams)
    write_json(DATA / "players.json", players)
    write_json(DATA / "meta.json", meta)
    print("Wrote Wikipedia-enriched catalog JSON")
    from build_mock_api import build
    print(json.dumps(build(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
