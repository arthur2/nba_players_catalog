# NBA Catalog

A static catalog of the 2026-27 NBA season: all 30 teams, current rosters, player bios and stats, cropped headshots, and the regular-season schedule.

Live site: https://arthur2.github.io/nba_players_catalog/ (redirects to `/site/`)
Catalog app: https://arthur2.github.io/nba_players_catalog/site/

The interface defaults to bilingual Traditional Chinese + English. Use the language switcher for 中文+English, 中文, or English. Search matches both Chinese and English names.

## What you can do

- Browse teams by conference and division, with records, arenas, coaches, and rosters
- Search players, teams, and games from the header
- Filter players by team, position, and conference, then sort by PPG, RPG, APG, GP, FG%, minutes, name, or age
- Open team pages for founded year, arena, colors, championships, coach, and a Wikipedia club history
- Open player pages for height, weight, age, birthplace, country, college, draft slot, Wikipedia biography, career highlights, season averages, career averages, and a season log
- Browse upcoming and completed games with venue, broadcast, and timezone-aware tip times (local, Eastern, or UTC)

## Refresh the data

The committed `site/` folder is self-contained. To regenerate JSON, logos, and avatars:

```bash
python3 -m pip install pillow
python3 scripts/refresh_data.py
```

Useful flags:

- `--skip-images` rebuilds JSON and keeps existing avatars/logos
- `--skip-extras` skips per-player career and draft requests
- `--skip-wiki` skips Wikipedia/Wikidata enrichment
- `--skip-zh` skips Traditional Chinese enrichment

To enrich an already-built catalog without refetching ESPN:

```bash
python3 scripts/enrich_wikipedia.py
python3 -m pip install opencc-python-reimplemented
python3 scripts/enrich_zh.py
```

A GitHub Action (`Refresh NBA catalog data`) can rerun the script on demand or daily.

## Local preview

```bash
python3 -m http.server 8080 --directory site
```

Then open http://localhost:8080/

## GitHub Pages

GitHub Pages currently serves the `main` branch root. The root `index.html` redirects to `./site/`, and `/site/` remains the catalog app. A Pages workflow is also included if the source is later switched to GitHub Actions.

## Sources

Public ESPN JSON and CDN assets, retrieved December 2026:

- Teams, rosters, standings, conferences/divisions, injuries, and schedule: `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/`
- Current-season and career stats: `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/`
- Draft details: `https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/`
- Team logos and player headshots: `https://a.espncdn.com/`
- Fallback player headshots: `https://cdn.nba.com/headshots/nba/latest/`
- Team history, championships, colors, player biographies, awards, and article links: [Wikipedia](https://en.wikipedia.org/) and [Wikidata](https://www.wikidata.org/)
- Traditional Chinese names and biographies: [Chinese Wikipedia](https://zh.wikipedia.org/) (`variant=zh-tw`) and Wikidata `zh-tw` / `zh-hant` labels, converted to Taiwan Traditional Chinese when needed

Wikipedia text is reused under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Team and player pages link back to the source articles.

NBA.com schedule and stats endpoints were blocked or timed out from the build environment, so they are not used. Balldontlie now requires an API key. ESPN already provided the full 2026-27 regular-season schedule, so Wikipedia was not needed for game listings.

Player photos are public ESPN headshots, with NBA.com CDN fallbacks when ESPN has no image, center-cropped to 256×256 WebP avatars. Players without a usable photo get `site/assets/placeholder-avatar.svg`.

This project is unofficial and is not affiliated with the NBA or ESPN.

## Theme

The dark UI uses the dark-theme tokens from [berkeley.test.onboardtaiwan.com](https://berkeley.test.onboardtaiwan.com/) (`colors.css`): warm stone backgrounds, cream text, and salmon accents.


## Static mock API

GitHub Pages publishes the repository root, so the mock API is served from `/api/`.

- Docs (ReDoc): https://arthur2.github.io/nba_players_catalog/api/
- OpenAPI 3.1: https://arthur2.github.io/nba_players_catalog/api/openapi.yaml
- JSON base: https://arthur2.github.io/nba_players_catalog/api/v1/

Regenerate the static JSON endpoints from the committed catalog data:

```bash
python3 scripts/build_mock_api.py
```

`scripts/refresh_data.py` and the enrichment scripts call this builder after they write `site/data/`.

Image paths in the API JSON (`avatarPath`, `logoPath`) are relative to the published site root and point at the existing files under `site/assets/`. The image files are not copied.
