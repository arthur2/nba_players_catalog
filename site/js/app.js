const state = {
  meta: null,
  teams: [],
  players: [],
  games: [],
  teamsById: new Map(),
  teamsByAbbr: new Map(),
  playersById: new Map(),
  gamesById: new Map(),
  tz: localStorage.getItem("nba-catalog-tz") || "local",
};

const app = document.getElementById("app");
const searchInput = document.getElementById("q");
const tzSelect = document.getElementById("tz-select");

function $(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtNum(value, digits = 1) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (Number.isNaN(n)) return escapeHtml(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(digits);
}

function teamHref(team) {
  return `#/team/${encodeURIComponent(team.abbr.toLowerCase())}`;
}
function playerHref(player) {
  return `#/player/${encodeURIComponent(player.id)}`;
}
function gameHref(game) {
  return `#/game/${encodeURIComponent(game.id)}`;
}

function teamByAny(idOrAbbr) {
  if (!idOrAbbr) return null;
  return state.teamsById.get(String(idOrAbbr)) || state.teamsByAbbr.get(String(idOrAbbr).toUpperCase()) || null;
}

function avatarSrc(player) {
  return player.hasPhoto ? player.avatar : "assets/placeholder-avatar.svg";
}

function logoSrc(team) {
  return team?.logo || "assets/favicon.svg";
}

function bindFilters(formId, route) {
  const form = document.getElementById(formId);
  if (!form) return;
  const apply = () => {
    const fd = new FormData(form);
    const next = new URLSearchParams();
    for (const [k, v] of fd.entries()) if (v) next.set(k, v);
    const hash = `#/${route}?${next.toString()}`;
    if (location.hash !== hash) location.hash = hash;
  };
  form.addEventListener("change", apply);
  const search = form.querySelector('input[name="q"]');
  if (search) {
    let timer = 0;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(apply, 180);
    });
  }
}

function parseRoute() {
  const hash = location.hash.replace(/^#/, "") || "/";
  const [pathPart, queryPart] = hash.split("?");
  const parts = pathPart.split("/").filter(Boolean);
  const params = new URLSearchParams(queryPart || "");
  return { parts, params, path: "/" + parts.join("/") };
}

function setActiveNav(name) {
  document.querySelectorAll(".nav a").forEach((a) => {
    a.classList.toggle("active", a.dataset.nav === name);
  });
}

function formatWhen(iso) {
  if (!iso) return "TBD";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const opts = {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  if (state.tz === "utc") {
    return `${new Intl.DateTimeFormat(undefined, { ...opts, timeZone: "UTC" }).format(date)} UTC`;
  }
  if (state.tz === "et") {
    return `${new Intl.DateTimeFormat(undefined, { ...opts, timeZone: "America/New_York" }).format(date)} ET`;
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `${new Intl.DateTimeFormat(undefined, opts).format(date)} ${tz}`;
}

function formatDateOnly(iso) {
  if (!iso) return "TBD";
  const date = new Date(iso);
  const tz = state.tz === "utc" ? "UTC" : state.tz === "et" ? "America/New_York" : undefined;
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: tz,
  }).format(date);
}

function gameDayKey(iso) {
  const date = new Date(iso);
  const tz = state.tz === "utc" ? "UTC" : state.tz === "et" ? "America/New_York" : undefined;
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function injuryChip(player) {
  if (!player.injury?.status) return "";
  const status = player.injury.status;
  const cls = /out/i.test(status) ? "out" : "warn";
  return `<span class="chip ${cls}">${escapeHtml(status)}</span>`;
}

function gameStatusChip(game) {
  if (game.completed || game.state === "post") return `<span class="chip ok">Final</span>`;
  if (game.state === "in") return `<span class="chip warn">Live</span>`;
  return `<span class="chip">Upcoming</span>`;
}

function renderGameCard(game) {
  const home = teamByAny(game.home.id) || { abbr: game.home.abbr, displayName: game.home.name, logo: "" };
  const away = teamByAny(game.away.id) || { abbr: game.away.abbr, displayName: game.away.name, logo: "" };
  const showScore = game.completed || game.state === "in" || game.state === "post";
  return `
    <a class="game-card" href="${gameHref(game)}">
      <div>
        <div class="tiny">${escapeHtml(formatWhen(game.date))}</div>
        ${gameStatusChip(game)}
      </div>
      <div class="game-teams">
        <div class="game-side">
          <img src="${logoSrc(away)}" alt="" />
          <strong>${escapeHtml(away.abbr || game.away.abbr)}</strong>
          ${showScore ? `<span class="score">${fmtNum(game.away.score, 0)}</span>` : ""}
        </div>
        <span class="muted">at</span>
        <div class="game-side">
          <img src="${logoSrc(home)}" alt="" />
          <strong>${escapeHtml(home.abbr || game.home.abbr)}</strong>
          ${showScore ? `<span class="score">${fmtNum(game.home.score, 0)}</span>` : ""}
        </div>
      </div>
      <div class="muted">${escapeHtml(game.venue || "Venue TBD")}</div>
    </a>
  `;
}

function leaders(stat, limit = 5) {
  return [...state.players]
    .filter((p) => p.seasonStats && p.seasonStats[stat] != null && (p.seasonStats.gp || 0) >= 5)
    .sort((a, b) => (b.seasonStats[stat] || 0) - (a.seasonStats[stat] || 0))
    .slice(0, limit);
}

function renderHome() {
  setActiveNav("home");
  const now = Date.now();
  const upcoming = state.games.filter((g) => !g.completed && new Date(g.date).getTime() >= now - 3 * 3600 * 1000).slice(0, 8);
  const east = state.teams.filter((t) => t.conferenceAbbr === "East");
  const west = state.teams.filter((t) => t.conferenceAbbr === "West");
  const counts = state.meta.counts;
  app.innerHTML = `
    <section class="hero">
      <div class="hero-card">
        <div class="chip"> ${escapeHtml(state.meta.season)} regular season</div>
        <h1>Browse every NBA team, player, and upcoming game.</h1>
        <p>Search current rosters, compare basic stats, open team pages, and scan the rest of the schedule with times in your timezone.</p>
      </div>
      <div class="kpis">
        <div class="stat-card"><b>${counts.teams}</b><span>Teams</span></div>
        <div class="stat-card"><b>${counts.players}</b><span>Players</span></div>
        <div class="stat-card"><b>${counts.playersWithPhotos}</b><span>Player photos</span></div>
        <div class="stat-card"><b>${counts.upcomingGames}</b><span>Upcoming games</span></div>
      </div>
    </section>

    <div class="section-head"><h2>Next games</h2><a href="#/games">Full schedule</a></div>
    <div class="game-list">${upcoming.map(renderGameCard).join("") || `<div class="empty">No upcoming games found.</div>`}</div>

    <div class="section-head"><h2>Scoring leaders</h2><a href="#/players?sort=ppg">All players</a></div>
    <div class="grid-players">
      ${leaders("ppg", 8).map((p) => `
        <a class="player-card" href="${playerHref(p)}">
          <div class="player-cell">
            <img class="avatar" src="${avatarSrc(p)}" alt="" />
            <div>
              <strong>${escapeHtml(p.name)}</strong>
              <div class="muted">${escapeHtml(p.teamAbbr)} · ${escapeHtml(p.position || "")} · ${fmtNum(p.seasonStats?.ppg)} PPG</div>
            </div>
          </div>
        </a>`).join("")}
    </div>

    <div class="section-head"><h2>Eastern Conference</h2><a href="#/teams?conf=East">Teams</a></div>
    <div class="grid-teams">${east.map(teamCard).join("")}</div>
    <div class="section-head"><h2>Western Conference</h2><a href="#/teams?conf=West">Teams</a></div>
    <div class="grid-teams">${west.map(teamCard).join("")}</div>
  `;
}

function ordinal(n) {
  const v = Number(n);
  if (!v) return "";
  const mod100 = v % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${v}th`;
  return `${v}${({ 1: "st", 2: "nd", 3: "rd" })[v % 10] || "th"}`;
}

function standingLabel(team) {
  const summary = team.standingSummary || "";
  if (summary && !/Conference Division/i.test(summary)) return summary;
  const peers = state.teams
    .filter((t) => t.division === team.division)
    .sort((a, b) => (b.standing?.winPct || 0) - (a.standing?.winPct || 0) || (b.standing?.wins || 0) - (a.standing?.wins || 0));
  const rank = peers.findIndex((t) => t.id === team.id) + 1;
  if (rank && team.division) return `${ordinal(rank)} in ${team.division} Division`;
  return summary;
}

const HISTORICAL_TEAMS = {
  "new-jersey-nets": { name: "New Jersey Nets", logo: "assets/logos/njn.png", successorAbbr: "BKN" },
  "seattle-supersonics": { name: "Seattle SuperSonics", logo: "", successorAbbr: "OKC" },
  "new-orleans-hornets": { name: "New Orleans Hornets", logo: "", successorAbbr: "NO" },
};

function titleFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function resolveSeasonTeam(slug) {
  if (!slug) return { name: "—", logo: "", href: "" };
  if (/totals/i.test(slug)) return { name: "Season totals", logo: "", href: "" };
  const current = state.teams.find((t) => t.slug === slug);
  if (current) return { name: current.displayName, logo: logoSrc(current), href: teamHref(current) };
  const historical = HISTORICAL_TEAMS[slug];
  if (historical) {
    const successor = state.teamsByAbbr.get(historical.successorAbbr);
    return {
      name: historical.name,
      logo: historical.logo,
      href: successor ? teamHref(successor) : "",
    };
  }
  return { name: titleFromSlug(slug), logo: "", href: "" };
}

function teamNameFromSlug(slug) {
  return resolveSeasonTeam(slug).name;
}

function renderSeasonTeamCell(slug) {
  const team = resolveSeasonTeam(slug);
  const logo = team.logo ? `<img class="logo sm" src="${escapeHtml(team.logo)}" alt="" />` : "";
  const label = `<span>${escapeHtml(team.name)}</span>`;
  if (team.href) return `<a class="team-cell" href="${team.href}">${logo}${label}</a>`;
  return `<span class="team-cell">${logo}${label}</span>`;
}

function teamCard(team) {
  const confClass = team.conferenceAbbr === "East" ? "east" : "west";
  return `
    <a class="team-card" href="${teamHref(team)}">
      <img src="${logoSrc(team)}" alt="${escapeHtml(team.displayName)} logo" />
      <div>
        <strong>${escapeHtml(team.displayName)}</strong>
        <div class="muted">${escapeHtml(team.record || "—")} · ${escapeHtml(standingLabel(team))}</div>
        <div class="tiny"><span class="chip ${confClass}">${escapeHtml(team.division || team.conference || "")}</span></div>
      </div>
    </a>
  `;
}

function renderTeams(params) {
  setActiveNav("teams");
  const conf = params.get("conf") || "";
  const division = params.get("div") || "";
  const q = (params.get("q") || "").toLowerCase();
  const divisions = [...new Set(state.teams.map((t) => t.division).filter(Boolean))].sort();
  let teams = state.teams.filter((t) => {
    if (conf && t.conferenceAbbr !== conf) return false;
    if (division && t.division !== division) return false;
    if (q && !`${t.displayName} ${t.abbr} ${t.location} ${t.division}`.toLowerCase().includes(q)) return false;
    return true;
  });
  app.innerHTML = `
    <div class="section-head"><h2>Teams</h2><span class="muted">${teams.length} shown</span></div>
    <form class="filters" id="team-filters">
      <label>Conference
        <select name="conf">
          <option value="">All</option>
          <option value="East" ${conf === "East" ? "selected" : ""}>Eastern</option>
          <option value="West" ${conf === "West" ? "selected" : ""}>Western</option>
        </select>
      </label>
      <label>Division
        <select name="div">
          <option value="">All</option>
          ${divisions.map((d) => `<option ${division === d ? "selected" : ""}>${escapeHtml(d)}</option>`).join("")}
        </select>
      </label>
      <label>Search
        <input name="q" value="${escapeHtml(params.get("q") || "")}" placeholder="Team or city" />
      </label>
    </form>
    <div class="grid-teams">${teams.map(teamCard).join("") || `<div class="empty">No teams match those filters.</div>`}</div>
  `;
  bindFilters("team-filters", "teams");
}

function renderTeam(abbr) {
  setActiveNav("teams");
  const team = teamByAny(abbr);
  if (!team) {
    app.innerHTML = `<div class="empty">Team not found.</div>`;
    return;
  }
  const roster = state.players.filter((p) => p.teamId === team.id);
  const games = state.games.filter((g) => g.home.id === team.id || g.away.id === team.id);
  const upcoming = games.filter((g) => !g.completed).slice(0, 8);
  const recent = games.filter((g) => g.completed).slice(-6).reverse();
  const standing = team.standing || {};
  app.innerHTML = `
    <section class="hero-card detail-hero">
      <img class="logo" style="width:96px;height:96px" src="${logoSrc(team)}" alt="" />
      <div>
        <div class="chip ${team.conferenceAbbr === "East" ? "east" : "west"}">${escapeHtml(team.conference || "")} · ${escapeHtml(team.division || "")}</div>
        <h1>${escapeHtml(team.displayName)}</h1>
        <p class="muted">${escapeHtml(standingLabel(team))}</p>
        <div class="meta-grid">
          <div><span>Record</span><b>${escapeHtml(team.record || "—")}</b></div>
          <div><span>Home / Away</span><b>${escapeHtml(team.homeRecord || "—")} / ${escapeHtml(team.awayRecord || "—")}</b></div>
          <div><span>PPG / Opp</span><b>${fmtNum(standing.ppg)} / ${fmtNum(standing.oppPpg)}</b></div>
          <div><span>Coach</span><b>${escapeHtml(team.coach || "—")}</b></div>
          <div><span>Arena</span><b>${escapeHtml(team.venue || "—")}</b></div>
          <div><span>Location</span><b>${escapeHtml([team.city, team.region].filter(Boolean).join(", ") || "—")}</b></div>
          <div><span>Founded</span><b>${escapeHtml(team.wikipedia?.founded || "—")}</b></div>
          <div><span>Colors</span><b>${escapeHtml(team.wikipedia?.colors || "—")}</b></div>
          <div><span>NBA titles</span><b>${escapeHtml(team.wikipedia?.championships?.text || (team.wikipedia?.championships?.count ?? "—"))}</b></div>
          <div><span>GM</span><b>${escapeHtml(team.wikipedia?.gm || "—")}</b></div>
        </div>
        ${team.wikipedia?.url ? `<p class="wiki-link"><a href="${escapeHtml(team.wikipedia.url)}" target="_blank" rel="noreferrer">Wikipedia: ${escapeHtml(team.wikipedia.title)}</a></p>` : ""}
      </div>
    </section>
    ${team.wikipedia?.summary || team.wikipedia?.history ? `
      <section class="panel bio-panel">
        <h2>Club history</h2>
        ${team.wikipedia?.summary ? `<p>${escapeHtml(team.wikipedia.summary)}</p>` : ""}
        ${team.wikipedia?.history ? `<p class="muted history-text">${escapeHtml(team.wikipedia.history).replaceAll("\n", "<br />")}</p>` : ""}
        <p class="tiny">From Wikipedia, available under CC BY-SA 4.0.</p>
      </section>` : ""}
    <div class="two-col">
      <section class="panel">
        <h2>Roster</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Player</th><th>Pos</th><th>#</th><th>PPG</th><th>RPG</th><th>APG</th><th>GP</th></tr></thead>
            <tbody>
              ${roster.map((p) => `
                <tr>
                  <td><a class="player-cell" href="${playerHref(p)}"><img class="avatar" src="${avatarSrc(p)}" alt="" /><span>${escapeHtml(p.name)}</span></a></td>
                  <td>${escapeHtml(p.position || "—")}</td>
                  <td class="num">${escapeHtml(p.jersey || "—")}</td>
                  <td class="num">${fmtNum(p.seasonStats?.ppg)}</td>
                  <td class="num">${fmtNum(p.seasonStats?.rpg)}</td>
                  <td class="num">${fmtNum(p.seasonStats?.apg)}</td>
                  <td class="num">${fmtNum(p.seasonStats?.gp, 0)}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <div class="panel compact-games" style="margin-bottom:16px">
          <h2>Upcoming games</h2>
          <div class="game-list">${upcoming.map(renderGameCard).join("") || `<p class="muted">No upcoming games listed.</p>`}</div>
        </div>
        <div class="panel compact-games">
          <h2>Recent results</h2>
          <div class="game-list">${recent.map(renderGameCard).join("") || `<p class="muted">No completed games yet.</p>`}</div>
        </div>
      </section>
    </div>
  `;
}

function playerSortValue(player, sort) {
  if (sort === "name") return player.name || "";
  if (sort === "age") return player.age ?? -1;
  if (sort === "jersey") return Number(player.jersey) || 999;
  return player.seasonStats?.[sort] ?? -1;
}

function renderPlayers(params) {
  setActiveNav("players");
  const q = (params.get("q") || "").toLowerCase();
  const team = params.get("team") || "";
  const pos = params.get("pos") || "";
  const conf = params.get("conf") || "";
  const sort = params.get("sort") || "ppg";
  const view = params.get("view") || "table";
  let players = state.players.filter((p) => {
    const t = state.teamsById.get(p.teamId);
    if (team && p.teamAbbr !== team) return false;
    if (pos && p.position !== pos) return false;
    if (conf && t?.conferenceAbbr !== conf) return false;
    if (q && !`${p.name} ${p.teamName} ${p.college || ""} ${p.country || ""} ${p.position || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  players.sort((a, b) => {
    const av = playerSortValue(a, sort);
    const bv = playerSortValue(b, sort);
    if (typeof av === "string") return av.localeCompare(bv);
    return bv - av;
  });
  const positions = [...new Set(state.players.map((p) => p.position).filter(Boolean))].sort();
  app.innerHTML = `
    <div class="section-head"><h2>Players</h2><span class="muted">${players.length} shown</span></div>
    <form class="filters" id="player-filters">
      <label>Search<input name="q" value="${escapeHtml(params.get("q") || "")}" placeholder="Name, college, country" /></label>
      <label>Team
        <select name="team">
          <option value="">All teams</option>
          ${state.teams.map((t) => `<option value="${t.abbr}" ${team === t.abbr ? "selected" : ""}>${escapeHtml(t.displayName)}</option>`).join("")}
        </select>
      </label>
      <label>Position
        <select name="pos">
          <option value="">All</option>
          ${positions.map((p) => `<option ${pos === p ? "selected" : ""}>${escapeHtml(p)}</option>`).join("")}
        </select>
      </label>
      <label>Conference
        <select name="conf">
          <option value="">All</option>
          <option value="East" ${conf === "East" ? "selected" : ""}>East</option>
          <option value="West" ${conf === "West" ? "selected" : ""}>West</option>
        </select>
      </label>
      <label>Sort
        <select name="sort">
          ${[["ppg","Points"],["rpg","Rebounds"],["apg","Assists"],["gp","Games"],["fgPct","FG%"],["mpg","Minutes"],["name","Name"],["age","Age"]].map(([v,l]) => `<option value="${v}" ${sort === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </label>
      <label>View
        <select name="view">
          <option value="table" ${view === "table" ? "selected" : ""}>Table</option>
          <option value="cards" ${view === "cards" ? "selected" : ""}>Cards</option>
        </select>
      </label>
    </form>
    ${view === "cards" ? `
      <div class="grid-players">
        ${players.map((p) => `
          <a class="player-card" href="${playerHref(p)}">
            <img class="avatar" src="${avatarSrc(p)}" alt="" />
            <div style="margin-top:10px">
              <strong>${escapeHtml(p.name)}</strong>
              <div class="muted">${escapeHtml(p.teamAbbr)} · #${escapeHtml(p.jersey || "—")} · ${escapeHtml(p.position || "")}</div>
              <div class="tiny">${fmtNum(p.seasonStats?.ppg)} PPG · ${fmtNum(p.seasonStats?.rpg)} RPG · ${fmtNum(p.seasonStats?.apg)} APG</div>
              ${injuryChip(p)}
            </div>
          </a>`).join("")}
      </div>` : `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Player</th><th>Team</th><th>Pos</th><th>GP</th><th>MIN</th><th>PPG</th><th>RPG</th><th>APG</th><th>FG%</th><th>3P%</th>
            </tr>
          </thead>
          <tbody>
            ${players.map((p) => `
              <tr>
                <td><a class="player-cell" href="${playerHref(p)}"><img class="avatar" src="${avatarSrc(p)}" alt="" /><span>${escapeHtml(p.name)} ${injuryChip(p)}</span></a></td>
                <td><a href="#/team/${p.teamAbbr.toLowerCase()}">${escapeHtml(p.teamAbbr)}</a></td>
                <td>${escapeHtml(p.position || "—")}</td>
                <td class="num">${fmtNum(p.seasonStats?.gp, 0)}</td>
                <td class="num">${fmtNum(p.seasonStats?.mpg)}</td>
                <td class="num">${fmtNum(p.seasonStats?.ppg)}</td>
                <td class="num">${fmtNum(p.seasonStats?.rpg)}</td>
                <td class="num">${fmtNum(p.seasonStats?.apg)}</td>
                <td class="num">${fmtNum(p.seasonStats?.fgPct)}</td>
                <td class="num">${fmtNum(p.seasonStats?.tpPct)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`}
  `;
  bindFilters("player-filters", "players");
}

function statTable(title, stats) {
  if (!stats) return `<section class="panel"><h2>${title}</h2><p class="muted">No stats available.</p></section>`;
  const rows = [
    ["GP", stats.gp, 0], ["GS", stats.gs, 0], ["MIN", stats.mpg], ["PTS", stats.ppg],
    ["REB", stats.rpg], ["AST", stats.apg], ["STL", stats.spg], ["BLK", stats.bpg],
    ["FG%", stats.fgPct], ["3P%", stats.tpPct], ["FT%", stats.ftPct], ["TOV", stats.tov],
  ];
  return `
    <section class="panel">
      <h2>${title}</h2>
      <div class="meta-grid">
        ${rows.filter((r) => r[1] !== undefined).map(([label, value, digits]) => `
          <div><span>${label}</span><b>${fmtNum(value, digits ?? 1)}</b></div>`).join("")}
      </div>
    </section>
  `;
}

function renderPlayer(id) {
  setActiveNav("players");
  const player = state.playersById.get(String(id));
  if (!player) {
    app.innerHTML = `<div class="empty">Player not found.</div>`;
    return;
  }
  const team = state.teamsById.get(player.teamId);
  const draft = player.draft
    ? [player.draft.year, player.draft.round ? `Round ${player.draft.round}` : null, player.draft.pick ? `Pick ${player.draft.pick}` : null, player.draft.team || null].filter(Boolean).join(" · ")
      || player.draft.display
      || "Drafted"
    : "Undrafted / unavailable";
  const seasons = player.careerStats?.seasons || [];
  app.innerHTML = `
    <section class="hero-card detail-hero">
      <img class="avatar lg" src="${avatarSrc(player)}" alt="${escapeHtml(player.name)}" />
      <div>
        <div>${team ? `<a class="chip" href="${teamHref(team)}">${escapeHtml(team.displayName)}</a>` : ""} ${injuryChip(player)}</div>
        <h1>${escapeHtml(player.name)}</h1>
        <p class="muted">#${escapeHtml(player.jersey || "—")} · ${escapeHtml(player.positionName || player.position || "—")}</p>
        <div class="meta-grid">
          <div><span>Height</span><b>${escapeHtml(player.height || "—")}</b></div>
          <div><span>Weight</span><b>${escapeHtml(player.weight || "—")}</b></div>
          <div><span>Age</span><b>${escapeHtml(player.age ?? "—")}</b></div>
          <div><span>Born</span><b>${escapeHtml(player.birthDate || "—")}</b></div>
          <div><span>Country</span><b>${escapeHtml(player.country || "—")}</b></div>
          <div><span>Birthplace</span><b>${escapeHtml([player.birthCity, player.birthState].filter(Boolean).join(", ") || "—")}</b></div>
          <div><span>College</span><b>${escapeHtml(player.college || "—")}</b></div>
          <div><span>Draft</span><b>${escapeHtml(draft)}</b></div>
          <div><span>Experience</span><b>${player.experience != null ? `${player.experience} yrs` : "—"}</b></div>
        </div>
        ${player.wikipedia?.url ? `<p class="wiki-link"><a href="${escapeHtml(player.wikipedia.url)}" target="_blank" rel="noreferrer">Wikipedia: ${escapeHtml(player.wikipedia.title || player.name)}</a></p>` : ""}
      </div>
    </section>
    ${player.wikipedia?.summary ? `
      <section class="panel bio-panel">
        <h2>Biography</h2>
        <p>${escapeHtml(player.wikipedia.summary)}</p>
        <p class="tiny">From Wikipedia, available under CC BY-SA 4.0.</p>
      </section>` : ""}
    ${player.wikipedia?.highlights?.length ? `
      <section class="panel bio-panel">
        <h2>Career highlights</h2>
        <ul class="highlight-list">${player.wikipedia.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </section>` : ""}
    ${player.injury ? `<section class="panel" style="margin-bottom:16px"><h2>Injury</h2><p>${escapeHtml(player.injury.short || player.injury.status)}</p><p class="muted">${escapeHtml(player.injury.long || "")}</p></section>` : ""}
    <div class="two-col">
      ${statTable(`${state.meta.season} averages`, player.seasonStats)}
      ${statTable("Career averages", player.careerStats)}
    </div>
    ${seasons.length ? `
      <div class="section-head"><h2>Season log</h2></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Season</th><th>Team</th><th>GP</th><th>MIN</th><th>PPG</th><th>RPG</th><th>APG</th><th>FG%</th><th>3P%</th></tr></thead>
          <tbody>
            ${seasons.slice().reverse().map((s) => `
              <tr>
                <td>${escapeHtml(s.season)}</td>
                <td>${renderSeasonTeamCell(s.team)}</td>
                <td class="num">${fmtNum(s.gp, 0)}</td>
                <td class="num">${fmtNum(s.mpg)}</td>
                <td class="num">${fmtNum(s.ppg)}</td>
                <td class="num">${fmtNum(s.rpg)}</td>
                <td class="num">${fmtNum(s.apg)}</td>
                <td class="num">${fmtNum(s.fgPct)}</td>
                <td class="num">${fmtNum(s.tpPct)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>` : ""}
  `;
}

function renderGames(params) {
  setActiveNav("games");
  const q = (params.get("q") || "").toLowerCase();
  const team = params.get("team") || "";
  const status = params.get("status") || "upcoming";
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  let games = state.games.filter((g) => {
    if (team && g.home.abbr !== team && g.away.abbr !== team) return false;
    if (status === "upcoming" && (g.completed || g.state === "post")) return false;
    if (status === "final" && !(g.completed || g.state === "post")) return false;
    if (status === "live" && g.state !== "in") return false;
    const day = gameDayKey(g.date);
    if (from && day < from) return false;
    if (to && day > to) return false;
    const hay = `${g.name} ${g.venue || ""} ${g.home.abbr} ${g.away.abbr} ${g.home.name} ${g.away.name}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    return true;
  });
  if (status === "final") games = games.slice().reverse();
  const grouped = new Map();
  for (const game of games) {
    const key = formatDateOnly(game.date);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(game);
  }
  app.innerHTML = `
    <div class="section-head"><h2>Games</h2><span class="muted">${games.length} shown</span></div>
    <form class="filters" id="game-filters">
      <label>Search<input name="q" value="${escapeHtml(params.get("q") || "")}" placeholder="Team or arena" /></label>
      <label>Team
        <select name="team">
          <option value="">All teams</option>
          ${state.teams.map((t) => `<option value="${t.abbr}" ${team === t.abbr ? "selected" : ""}>${escapeHtml(t.abbr)}</option>`).join("")}
        </select>
      </label>
      <label>Status
        <select name="status">
          <option value="upcoming" ${status === "upcoming" ? "selected" : ""}>Upcoming</option>
          <option value="live" ${status === "live" ? "selected" : ""}>Live</option>
          <option value="final" ${status === "final" ? "selected" : ""}>Completed</option>
          <option value="all" ${status === "all" ? "selected" : ""}>All</option>
        </select>
      </label>
      <label>From<input type="date" name="from" value="${escapeHtml(from)}" /></label>
      <label>To<input type="date" name="to" value="${escapeHtml(to)}" /></label>
    </form>
    ${[...grouped.entries()].map(([day, list]) => `
      <div class="section-head"><h2>${escapeHtml(day)}</h2></div>
      <div class="game-list">${list.map(renderGameCard).join("")}</div>
    `).join("") || `<div class="empty">No games match those filters.</div>`}
  `;
  bindFilters("game-filters", "games");
}

function renderGame(id) {
  setActiveNav("games");
  const game = state.gamesById.get(String(id));
  if (!game) {
    app.innerHTML = `<div class="empty">Game not found.</div>`;
    return;
  }
  const home = teamByAny(game.home.id);
  const away = teamByAny(game.away.id);
  const showScore = game.completed || game.state === "in" || game.state === "post";
  app.innerHTML = `
    <section class="hero-card">
      ${gameStatusChip(game)}
      <h1>${escapeHtml(game.away.name)} at ${escapeHtml(game.home.name)}</h1>
      <p class="muted">${escapeHtml(formatWhen(game.date))}</p>
      <div class="game-teams" style="margin-top:18px; gap:24px; flex-wrap:wrap;">
        <a class="game-side" href="${away ? teamHref(away) : "#/teams"}">
          <img src="${logoSrc(away)}" alt="" style="width:56px;height:56px" />
          <div><strong>${escapeHtml(game.away.name)}</strong><div class="muted">${escapeHtml(game.away.record || "")}</div></div>
          ${showScore ? `<span class="score">${fmtNum(game.away.score, 0)}</span>` : ""}
        </a>
        <span class="muted">at</span>
        <a class="game-side" href="${home ? teamHref(home) : "#/teams"}">
          <img src="${logoSrc(home)}" alt="" style="width:56px;height:56px" />
          <div><strong>${escapeHtml(game.home.name)}</strong><div class="muted">${escapeHtml(game.home.record || "")}</div></div>
          ${showScore ? `<span class="score">${fmtNum(game.home.score, 0)}</span>` : ""}
        </a>
      </div>
      <div class="meta-grid">
        <div><span>Venue</span><b>${escapeHtml(game.venue || "TBD")}</b></div>
        <div><span>Location</span><b>${escapeHtml([game.city, game.region].filter(Boolean).join(", ") || "—")}</b></div>
        <div><span>Broadcast</span><b>${escapeHtml((game.broadcasts || []).join(", ") || "—")}</b></div>
        <div><span>Line</span><b>${escapeHtml(game.odds?.details || "—")}${game.odds?.overUnder ? ` · O/U ${game.odds.overUnder}` : ""}</b></div>
      </div>
    </section>
  `;
}

function renderSearch(query) {
  setActiveNav("");
  const q = query.trim().toLowerCase();
  if (!q) {
    renderHome();
    return;
  }
  const teams = state.teams.filter((t) => `${t.displayName} ${t.abbr} ${t.location} ${t.division}`.toLowerCase().includes(q)).slice(0, 12);
  const players = state.players.filter((p) => `${p.name} ${p.teamName} ${p.college || ""} ${p.country || ""}`.toLowerCase().includes(q)).slice(0, 24);
  const games = state.games.filter((g) => `${g.name} ${g.venue || ""} ${g.home.abbr} ${g.away.abbr}`.toLowerCase().includes(q)).slice(0, 16);
  app.innerHTML = `
    <div class="section-head"><h2>Search results for “${escapeHtml(query)}”</h2></div>
    <div class="search-results">
      <section>
        <h2>Teams (${teams.length})</h2>
        <div class="grid-teams">${teams.map(teamCard).join("") || `<p class="muted">No teams.</p>`}</div>
      </section>
      <section>
        <h2>Players (${players.length})</h2>
        <div class="grid-players">
          ${players.map((p) => `
            <a class="player-card" href="${playerHref(p)}">
              <div class="player-cell">
                <img class="avatar" src="${avatarSrc(p)}" alt="" />
                <div><strong>${escapeHtml(p.name)}</strong><div class="muted">${escapeHtml(p.teamAbbr)} · ${escapeHtml(p.position || "")}</div></div>
              </div>
            </a>`).join("") || `<p class="muted">No players.</p>`}
        </div>
      </section>
      <section>
        <h2>Games (${games.length})</h2>
        <div class="game-list">${games.map(renderGameCard).join("") || `<p class="muted">No games.</p>`}</div>
      </section>
    </div>
  `;
}

function renderFooter() {
  const el = document.getElementById("footer-meta");
  const sources = (state.meta.sources || []).map((s) => `<a href="${s.url}" rel="noreferrer">${escapeHtml(s.name)}</a>`).join(" · ");
  el.innerHTML = `
    <p>Data refreshed ${escapeHtml(state.meta.generatedAt)} · ${state.meta.counts.teams} teams · ${state.meta.counts.players} players · ${state.meta.counts.games} games.</p>
    <p>Sources: ${sources}. Headshots and logos are public ESPN CDN assets, cropped locally to square avatars.</p>
    <p>Team histories, player biographies, and career highlights include text from <a href="https://en.wikipedia.org/" rel="noreferrer">Wikipedia</a>, available under <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noreferrer">CC BY-SA 4.0</a>. Wikidata is used to match players to articles.</p>
    <p>Game times default to your local timezone and can be switched to Eastern or UTC. This site is unofficial and not affiliated with the NBA, ESPN, or Wikipedia.</p>
  `;
}

function render() {
  const { parts, params } = parseRoute();
  const q = params.get("q");
  if (parts[0] === "search") searchInput.value = q || "";
  else if (document.activeElement !== searchInput) searchInput.value = "";
  if (parts[0] === "search" || (parts.length === 0 && q && location.hash.startsWith("#/search"))) {
    renderSearch(q || searchInput.value);
    return;
  }
  if (parts[0] === "teams") return renderTeams(params);
  if (parts[0] === "team") return renderTeam(parts[1] || "");
  if (parts[0] === "players") return renderPlayers(params);
  if (parts[0] === "player") return renderPlayer(parts[1] || "");
  if (parts[0] === "games") return renderGames(params);
  if (parts[0] === "game") return renderGame(parts[1] || "");
  if (parts[0] === "search") return renderSearch(params.get("q") || "");
  renderHome();
}

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path}`);
  return res.json();
}

async function boot() {
  tzSelect.value = state.tz;
  try {
    const [meta, teams, players, games] = await Promise.all([
      loadJson("data/meta.json"),
      loadJson("data/teams.json"),
      loadJson("data/players.json"),
      loadJson("data/games.json"),
    ]);
    state.meta = meta;
    state.teams = teams;
    state.players = players;
    state.games = games;
    state.teamsById = new Map(teams.map((t) => [t.id, t]));
    state.teamsByAbbr = new Map(teams.map((t) => [t.abbr, t]));
    state.playersById = new Map(players.map((p) => [p.id, p]));
    state.gamesById = new Map(games.map((g) => [g.id, g]));
    renderFooter();
    render();
  } catch (err) {
    app.innerHTML = `<div class="empty">Could not load catalog data. ${escapeHtml(err.message)}</div>`;
  }
}

document.getElementById("global-search").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = searchInput.value.trim();
  location.hash = q ? `#/search?q=${encodeURIComponent(q)}` : "#/";
});
searchInput.addEventListener("input", () => {
  const q = searchInput.value.trim();
  if (q.length >= 2) location.hash = `#/search?q=${encodeURIComponent(q)}`;
});
tzSelect.addEventListener("change", () => {
  state.tz = tzSelect.value;
  localStorage.setItem("nba-catalog-tz", state.tz);
  render();
});
window.addEventListener("hashchange", render);
boot();
