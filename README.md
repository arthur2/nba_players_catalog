# NBA Catalog

A static catalog of the 2026-27 NBA season: all 30 teams, current rosters, player bios and stats, cropped headshots, and the regular-season schedule.

Live site: https://arthur2.github.io/nba_players_catalog/

## What you can do

- Browse teams by conference and division, with records, arenas, coaches, and rosters
- Search players, teams, and games from the header
- Filter players by team, position, and conference, then sort by PPG, RPG, APG, GP, FG%, minutes, name, or age
- Open player pages for height, weight, age, birthplace, country, college, draft slot, season averages, career averages, and a season log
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

A GitHub Action (`Refresh NBA catalog data`) can rerun the script on demand or daily.

## Local preview

```bash
python3 -m http.server 8080 --directory site
```

Then open http://localhost:8080/

## GitHub Pages

Pushes to `main` deploy the `site/` directory with the Pages workflow. Asset paths are relative, so the project site works at `/nba_players_catalog/`.

## Sources

Public ESPN JSON and CDN assets, retrieved December 2026:

- Teams, rosters, standings, conferences/divisions, injuries, and schedule: `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/`
- Current-season and career stats: `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/`
- Draft details: `https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/`
- Team logos and player headshots: `https://a.espncdn.com/`
- Fallback player headshots: `https://cdn.nba.com/headshots/nba/latest/`

NBA.com schedule and stats endpoints were blocked or timed out from the build environment, so they are not used. Balldontlie now requires an API key.

Player photos are public ESPN headshots, with NBA.com CDN fallbacks when ESPN has no image, center-cropped to 256×256 WebP avatars. Players without a usable photo get `site/assets/placeholder-avatar.svg`.

This project is unofficial and is not affiliated with the NBA or ESPN.

## Theme

The dark UI uses the dark-theme tokens from [berkeley.test.onboardtaiwan.com](https://berkeley.test.onboardtaiwan.com/) (`colors.css`): warm stone backgrounds, cream text, and salmon accents.
