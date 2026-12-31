#!/usr/bin/env python3
"""Add Traditional Chinese (Taiwan) labels and Wikipedia extracts to catalog JSON.

Sources:
  - Wikidata labels in zh-tw, then zh-hant, then zh converted with OpenCC
  - Chinese Wikipedia extracts requested with variant=zh-tw

English remains the fallback when no Chinese label or article exists.
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from opencc import OpenCC

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site" / "data"
UA = (
    "NBACatalog/1.0 (https://github.com/arthur2/nba_players_catalog; "
    "educational catalog; Traditional Chinese enrichment)"
)
CC = OpenCC("s2twp")

# Taiwan usage for the 30 current franchises.
TEAM_ZH = {
    "ATL": "亞特蘭大老鷹",
    "BOS": "波士頓塞爾提克",
    "BKN": "布魯克林籃網",
    "CHA": "夏洛特黃蜂",
    "CHI": "芝加哥公牛",
    "CLE": "克里夫蘭騎士",
    "DAL": "達拉斯獨行俠",
    "DEN": "丹佛金塊",
    "DET": "底特律活塞",
    "GS": "金州勇士",
    "HOU": "休士頓火箭",
    "IND": "印第安納溜馬",
    "LAC": "洛杉磯快艇",
    "LAL": "洛杉磯湖人",
    "MEM": "曼菲斯灰熊",
    "MIA": "邁阿密熱火",
    "MIL": "密爾瓦基公鹿",
    "MIN": "明尼蘇達灰狼",
    "NO": "紐奧良鵜鶘",
    "NY": "紐約尼克",
    "OKC": "奧克拉荷馬雷霆",
    "ORL": "奧蘭多魔術",
    "PHI": "費城七六人",
    "PHX": "鳳凰城太陽",
    "POR": "波特蘭拓荒者",
    "SAC": "沙加緬度國王",
    "SA": "聖安東尼奧馬刺",
    "TOR": "多倫多暴龍",
    "UTAH": "猶他爵士",
    "WSH": "華盛頓巫師",
}

CITY_ZH = {
    "Atlanta": "亞特蘭大",
    "Boston": "波士頓",
    "Brooklyn": "布魯克林",
    "Charlotte": "夏洛特",
    "Chicago": "芝加哥",
    "Cleveland": "克里夫蘭",
    "Dallas": "達拉斯",
    "Denver": "丹佛",
    "Detroit": "底特律",
    "San Francisco": "舊金山",
    "Oakland": "奧克蘭",
    "Newark": "紐華克",
    "Las Vegas": "拉斯維加斯",
    "Mexico City": "墨西哥城",
    "Paris": "巴黎",
    "Vancouver": "溫哥華",
    "Honolulu": "檀香山",
    "Austin": "奧斯汀",
    "Tulsa": "土爾沙",
    "Houston": "休士頓",
    "Indianapolis": "印第安納波利斯",
    "Los Angeles": "洛杉磯",
    "Inglewood": "英格爾伍德",
    "Memphis": "曼菲斯",
    "Miami": "邁阿密",
    "Milwaukee": "密爾瓦基",
    "Minneapolis": "明尼亞波利斯",
    "New Orleans": "紐奧良",
    "New York": "紐約",
    "Brooklyn": "布魯克林",
    "Oklahoma City": "奧克拉荷馬市",
    "Orlando": "奧蘭多",
    "Philadelphia": "費城",
    "Phoenix": "鳳凰城",
    "Portland": "波特蘭",
    "Sacramento": "沙加緬度",
    "San Antonio": "聖安東尼奧",
    "Toronto": "多倫多",
    "Salt Lake City": "鹽湖城",
    "Washington": "華盛頓",
}

ARENA_ZH = {
    "State Farm Arena": "州立農業球館",
    "TD Garden": "TD花園",
    "Barclays Center": "巴克萊中心",
    "Spectrum Center": "光譜中心",
    "United Center": "聯合中心",
    "Rocket Arena": "火箭競技場",
    "Rocket Mortgage FieldHouse": "火箭抵押貸款廣場",
    "American Airlines Center": "美國航空中心",
    "Ball Arena": "波爾競技場",
    "Little Caesars Arena": "小凱薩球場",
    "Chase Center": "大通中心",
    "Toyota Center": "豐田中心",
    "Gainbridge Fieldhouse": "甘橋球館",
    "Crypto.com Arena": "加密貨幣金融球場",
    "crypto.com Arena": "加密貨幣金融球場",
    "Toyota Center (Houston)": "豐田中心",
    "Oracle Arena": "甲骨文競技場",
    "Prudential Center": "保德信中心",
    "BMO Harris Bradley Center": "BMO Harris Bradley中心",
    "Sleep Train Arena": "Sleep Train競技場",
    "T-Mobile Arena": "T-Mobile Arena",
    "Accor Arena": "Accor酒店競技場",
    "Arena CDMX": "墨西哥城競技場",
    "Rogers Arena": "羅傑斯競技場",
    "Videotron Centre": "Videotron中心",
    "Co-op Live": "Co-op Live",
    "Intuit Dome": "Intuit巨蛋",
    "FedExForum": "聯邦快遞論壇",
    "Kaseya Center": "卡塞亞中心",
    "Fiserv Forum": "Fiserv論壇",
    "Target Center": "標靶中心",
    "Smoothie King Center": "思慕雪國王中心",
    "Madison Square Garden": "麥迪遜廣場花園",
    "Paycom Center": "Paycom中心",
    "Kia Center": "起亞中心",
    "Wells Fargo Center": "富國銀行中心",
    "Xfinity Mobile Arena": "Xfinity行動競技場",
    "Mortgage Matchup Center": "抵押貸款對決中心",
    "Footprint Center": "足跡中心",
    "Moda Center": "摩達中心",
    "Golden 1 Center": "Golden 1中心",
    "Frost Bank Center": "霜庫銀行中心",
    "Scotiabank Arena": "豐業銀行アリーナ".replace("アリーナ", "Arena"),
    "Delta Center": "達美航空中心",
    "Capital One Arena": "第一資本競技場",
}

# Fix accidental Japanese leftover if any; keep a clean Taiwan label.
ARENA_ZH["Scotiabank Arena"] = "豐業銀行競技場"

HISTORICAL_ZH = {
    "new-jersey-nets": "紐澤西籃網",
    "seattle-supersonics": "西雅圖超音速",
    "new-orleans-hornets": "紐奧良黃蜂",
}


def wiki_json(url: str, retries: int = 4) -> dict:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as err:  # noqa: BLE001
            last_err = err
            time.sleep(0.7 * (attempt + 1))
    raise RuntimeError(f"Request failed: {url}: {last_err}")


def to_tw(text: str | None) -> str:
    if not text:
        return ""
    return CC.convert(str(text)).strip()


def pick_label(labels: dict) -> str:
    for lang in ("zh-tw", "zh-hant", "zh-hk", "zh"):
        item = labels.get(lang) or {}
        value = item.get("value") if isinstance(item, dict) else None
        if value:
            return to_tw(value)
    return ""


def write_json(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def fetch_entities(qids: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    ids = [q for q in qids if q]
    for i in range(0, len(ids), 40):
        chunk = ids[i : i + 40]
        url = "https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode(
            {
                "action": "wbgetentities",
                "ids": "|".join(chunk),
                "props": "labels|sitelinks",
                "languages": "zh-tw|zh-hant|zh-hk|zh|en",
                "sitefilter": "zhwiki",
                "format": "json",
            }
        )
        payload = wiki_json(url)
        out.update(payload.get("entities") or {})
        time.sleep(0.15)
    return out


def fetch_zh_extracts(titles: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    uniq = [t for t in dict.fromkeys(titles) if t]
    for i in range(0, len(uniq), 15):
        chunk = uniq[i : i + 15]
        url = "https://zh.wikipedia.org/w/api.php?" + urllib.parse.urlencode(
            {
                "action": "query",
                "prop": "extracts",
                "exintro": "1",
                "explaintext": "1",
                "exlimit": "15",
                "redirects": "1",
                "variant": "zh-tw",
                "titles": "|".join(chunk),
                "format": "json",
                "formatversion": "2",
            }
        )
        payload = wiki_json(url)
        redirects = {item["from"]: item["to"] for item in (payload.get("query") or {}).get("redirects") or []}
        pages = {(page.get("title") or ""): page for page in (payload.get("query") or {}).get("pages") or []}
        for title in chunk:
            resolved = redirects.get(title, title)
            page = pages.get(resolved) or pages.get(title)
            if not page or page.get("missing"):
                continue
            extract = to_tw(page.get("extract") or "")
            display_title = to_tw(page.get("title") or resolved)
            out[title] = {
                "title": display_title,
                "sourceTitle": page.get("title") or resolved,
                "extract": extract,
                "url": "https://zh.wikipedia.org/wiki/"
                + urllib.parse.quote((page.get("title") or resolved).replace(" ", "_"))
                + "?variant=zh-tw",
            }
        time.sleep(0.15)
    return out


def enrich_zh(teams: list[dict], players: list[dict], games: list[dict], meta: dict | None = None) -> dict:
    team_qids = [((t.get("wikipedia") or {}).get("wikidata")) for t in teams]
    player_qids = [((p.get("wikipedia") or {}).get("wikidata")) for p in players]
    print(f"Fetching Wikidata Chinese labels for {len(team_qids)} teams and {sum(1 for q in player_qids if q)} players…")
    entities = fetch_entities(team_qids + player_qids)

    zh_titles: list[str] = []
    for team in teams:
        qid = (team.get("wikipedia") or {}).get("wikidata")
        ent = entities.get(qid or "") or {}
        label = pick_label(ent.get("labels") or {})
        team["nameZh"] = TEAM_ZH.get(team.get("abbr") or "") or label
        team["cityZh"] = CITY_ZH.get(team.get("city") or "") or CITY_ZH.get(team.get("location") or "") or ""
        arena = team.get("venue") or (team.get("wikipedia") or {}).get("arena") or ""
        team["venueZh"] = ARENA_ZH.get(arena) or ""
        zh_title = ((ent.get("sitelinks") or {}).get("zhwiki") or {}).get("title")
        team.setdefault("wikipedia", {})["zhTitle"] = zh_title
        if zh_title:
            zh_titles.append(zh_title)

    players_with_zh_name = 0
    for player in players:
        qid = (player.get("wikipedia") or {}).get("wikidata")
        ent = entities.get(qid or "") or {}
        label = pick_label(ent.get("labels") or {})
        player["nameZh"] = label
        if label:
            players_with_zh_name += 1
        zh_title = ((ent.get("sitelinks") or {}).get("zhwiki") or {}).get("title")
        player.setdefault("wikipedia", {})["zhTitle"] = zh_title
        if zh_title:
            zh_titles.append(zh_title)

    print(f"Fetching {len(set(zh_titles))} Chinese Wikipedia extracts…")
    extracts = fetch_zh_extracts(zh_titles)

    teams_with_zh_bio = 0
    for team in teams:
        title = (team.get("wikipedia") or {}).get("zhTitle")
        page = extracts.get(title or "")
        if page and page.get("extract"):
            team["wikipedia"]["zhSummary"] = page["extract"]
            team["wikipedia"]["zhUrl"] = page["url"]
            team["wikipedia"]["zhTitle"] = page["title"] or team["wikipedia"].get("zhTitle")
            teams_with_zh_bio += 1
            if not team.get("venueZh"):
                # Pull a short arena mention if the extract names one we know.
                for en, zh in ARENA_ZH.items():
                    if zh and zh in page["extract"]:
                        team["venueZh"] = zh
                        break

    players_with_zh_bio = 0
    for player in players:
        title = (player.get("wikipedia") or {}).get("zhTitle")
        page = extracts.get(title or "")
        if page and page.get("extract"):
            player["wikipedia"]["zhSummary"] = page["extract"]
            player["wikipedia"]["zhUrl"] = page["url"]
            player["wikipedia"]["zhTitle"] = page["title"] or player["wikipedia"].get("zhTitle")
            players_with_zh_bio += 1
            if not player.get("nameZh") and page.get("title"):
                player["nameZh"] = page["title"]
                players_with_zh_name += 1

    venues_zh = 0
    for game in games:
        venue = game.get("venue") or ""
        game["venueZh"] = ARENA_ZH.get(venue) or ""
        if game["venueZh"]:
            venues_zh += 1
        city = game.get("city") or ""
        game["cityZh"] = CITY_ZH.get(city) or ""

    counts = {
        "teamsWithChineseNames": sum(1 for t in teams if t.get("nameZh")),
        "playersWithChineseNames": sum(1 for p in players if p.get("nameZh")),
        "teamsWithChineseBios": teams_with_zh_bio,
        "playersWithChineseBios": players_with_zh_bio,
        "gamesWithChineseVenues": venues_zh,
    }
    if meta is not None:
        meta.setdefault("counts", {}).update(counts)
        meta["zhEnrichedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        sources = meta.setdefault("sources", [])
        names = {s.get("name") for s in sources}
        if "Chinese Wikipedia" not in names:
            sources.append(
                {
                    "name": "Chinese Wikipedia",
                    "url": "https://zh.wikipedia.org/",
                    "usedFor": "Traditional Chinese team and player biographies",
                }
            )
        notes = meta.setdefault("notes", [])
        note = "Chinese labels prefer Wikidata zh-tw/zh-hant, with OpenCC Taiwan conversion and English fallback."
        if note not in notes:
            notes.append(note)
    print(json.dumps(counts, indent=2, ensure_ascii=False))
    return counts


def main() -> int:
    teams = json.loads((DATA / "teams.json").read_text(encoding="utf-8"))
    players = json.loads((DATA / "players.json").read_text(encoding="utf-8"))
    games = json.loads((DATA / "games.json").read_text(encoding="utf-8"))
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    enrich_zh(teams, players, games, meta)
    write_json(DATA / "teams.json", teams)
    write_json(DATA / "players.json", players)
    write_json(DATA / "games.json", games)
    write_json(DATA / "meta.json", meta)
    print("Wrote Traditional Chinese catalog fields")
    from build_mock_api import build
    print(json.dumps(build(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
