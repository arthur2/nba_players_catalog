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
const langSelect = document.getElementById("lang-select");
const I18N = window.NBA_I18N;

function t(key) { return I18N.t(key); }
function bi(zh, en) { return I18N.bi(zh, en); }
function teamLabel(team) { return I18N.teamName(team); }
function playerLabel(player) { return I18N.playerName(player); }

function applyChrome() {
  document.getElementById("skip-link").textContent = t("skip");
  document.getElementById("brand-label").textContent = t("brand");
  document.getElementById("brand-season").textContent = t("season");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.getElementById("search-label").textContent = t("search");
  searchInput.placeholder = t("searchPlaceholder");
  document.getElementById("lang-label").textContent = t("language");
  document.getElementById("tz-label").textContent = t("times");
  tzSelect.options[0].textContent = t("local");
  tzSelect.options[1].textContent = t("eastern");
  tzSelect.options[2].textContent = t("utc");
  langSelect.value = I18N.mode;
  document.title = `${t("brand")} · ${t("teams")} · ${t("players")} · ${t("games")}`;
}

function matchesQuery(query, parts) {
  const q = (query || "").trim().toLowerCase();
  if (!q) return true;
  return parts.filter(Boolean).join(" ").toLowerCase().includes(q);
}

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

function formatWhenLocale(iso, locale) {
  if (!iso) return t("tbd");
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
    return `${new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(date)} UTC`;
  }
  if (state.tz === "et") {
    return `${new Intl.DateTimeFormat(locale, { ...opts, timeZone: "America/New_York" }).format(date)} ET`;
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `${new Intl.DateTimeFormat(locale, opts).format(date)} ${tz}`;
}

function formatWhen(iso) {
  if (I18N.mode === "en") return formatWhenLocale(iso, "en-US");
  if (I18N.mode === "zh") return formatWhenLocale(iso, "zh-TW");
  return `${formatWhenLocale(iso, "zh-TW")} · ${formatWhenLocale(iso, "en-US")}`;
}

function formatDateOnly(iso) {
  if (!iso) return t("tbd");
  const date = new Date(iso);
  const tz = state.tz === "utc" ? "UTC" : state.tz === "et" ? "America/New_York" : undefined;
  const opts = { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: tz };
  if (I18N.mode === "en") return new Intl.DateTimeFormat("en-US", opts).format(date);
  if (I18N.mode === "zh") return new Intl.DateTimeFormat("zh-TW", opts).format(date);
  return `${new Intl.DateTimeFormat("zh-TW", opts).format(date)} · ${new Intl.DateTimeFormat("en-US", opts).format(date)}`;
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
  const zh = { Out: "缺陣", "Day-To-Day": "每日觀察", Questionable: "出賽成疑", Doubtful: "可能缺陣", Probable: "可能出賽" }[status] || "";
  return `<span class="chip ${cls}">${escapeHtml(bi(zh, status))}</span>`;
}

function gameStatusChip(game) {
  if (game.completed || game.state === "post") return `<span class="chip ok">${escapeHtml(t("final"))}</span>`;
  if (game.state === "in") return `<span class="chip warn">${escapeHtml(t("live"))}</span>`;
  return `<span class="chip">${escapeHtml(t("upcomingStatus"))}</span>`;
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
          <strong>${escapeHtml(teamLabel(away) || away.abbr || game.away.abbr)}</strong>
          ${showScore ? `<span class="score">${fmtNum(game.away.score, 0)}</span>` : ""}
        </div>
        <span class="muted">${escapeHtml(t("at"))}</span>
        <div class="game-side">
          <img src="${logoSrc(home)}" alt="" />
          <strong>${escapeHtml(teamLabel(home) || home.abbr || game.home.abbr)}</strong>
          ${showScore ? `<span class="score">${fmtNum(game.home.score, 0)}</span>` : ""}
        </div>
      </div>
      <div class="muted">${escapeHtml(I18N.venueName(game.venue, game.venueZh) || t("tbd"))}</div>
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
        <div class="chip">${escapeHtml(state.meta.season)} ${escapeHtml(t("heroChip"))}</div>
        <h1>${escapeHtml(t("heroTitle"))}</h1>
        <p>${escapeHtml(t("heroBody"))}</p>
      </div>
      <div class="kpis">
        <div class="stat-card"><b>${counts.teams}</b><span>${escapeHtml(t("teams"))}</span></div>
        <div class="stat-card"><b>${counts.players}</b><span>${escapeHtml(t("players"))}</span></div>
        <div class="stat-card"><b>${counts.playersWithPhotos}</b><span>${escapeHtml(bi("球員照片", "Player photos"))}</span></div>
        <div class="stat-card"><b>${counts.upcomingGames}</b><span>${escapeHtml(t("upcoming"))}</span></div>
      </div>
    </section>

    <div class="section-head"><h2>${escapeHtml(t("nextGames"))}</h2><a href="#/games">${escapeHtml(t("fullSchedule"))}</a></div>
    <div class="game-list">${upcoming.map(renderGameCard).join("") || `<div class="empty">${escapeHtml(t("noUpcoming"))}</div>`}</div>

    <div class="section-head"><h2>${escapeHtml(t("scoringLeaders"))}</h2><a href="#/players?sort=ppg">${escapeHtml(t("allPlayers"))}</a></div>
    <div class="grid-players">
      ${leaders("ppg", 8).map((p) => `
        <a class="player-card" href="${playerHref(p)}">
          <div class="player-cell">
            <img class="avatar" src="${avatarSrc(p)}" alt="" />
            <div>
              <strong>${escapeHtml(playerLabel(p))}</strong>
              <div class="muted">${escapeHtml(teamLabel(state.teamsById.get(p.teamId)) || p.teamAbbr)} · ${escapeHtml(I18N.positionName(p.position, p.positionName))} · ${fmtNum(p.seasonStats?.ppg)} ${escapeHtml(I18N.statName("PPG"))}</div>
            </div>
          </div>
        </a>`).join("")}
    </div>

    <div class="section-head"><h2>${escapeHtml(t("east"))}</h2><a href="#/teams?conf=East">${escapeHtml(t("teams"))}</a></div>
    <div class="grid-teams">${east.map(teamCard).join("")}</div>
    <div class="section-head"><h2>${escapeHtml(t("west"))}</h2><a href="#/teams?conf=West">${escapeHtml(t("teams"))}</a></div>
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
  const match = summary.match(/^(\d+)(?:st|nd|rd|th) in (.+) Division$/i);
  if (match) return bi(`第 ${match[1]}`, summary);
  if (summary && !/Conference Division/i.test(summary)) return summary;
  const peers = state.teams
    .filter((t) => t.division === team.division)
    .sort((a, b) => (b.standing?.winPct || 0) - (a.standing?.winPct || 0) || (b.standing?.wins || 0) - (a.standing?.wins || 0));
  const rank = peers.findIndex((t) => t.id === team.id) + 1;
  if (rank && team.division) {
    return bi(`分組第 ${rank}`, `${ordinal(rank)} in ${team.division} Division`);
  }
  return summary;
}

const HISTORICAL_TEAMS = {
  "new-jersey-nets": { name: "New Jersey Nets", nameZh: "紐澤西籃網", logo: "assets/logos/njn.png", successorAbbr: "BKN" },
  "seattle-supersonics": { name: "Seattle SuperSonics", nameZh: "西雅圖超音速", logo: "", successorAbbr: "OKC" },
  "new-orleans-hornets": { name: "New Orleans Hornets", nameZh: "紐奧良黃蜂", logo: "", successorAbbr: "NO" },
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
  if (/totals/i.test(slug)) return { name: t("seasonTotals"), logo: "", href: "" };
  const current = state.teams.find((team) => team.slug === slug);
  if (current) return { name: teamLabel(current), logo: logoSrc(current), href: teamHref(current) };
  const historical = HISTORICAL_TEAMS[slug];
  if (historical) {
    const successor = state.teamsByAbbr.get(historical.successorAbbr);
    return {
      name: bi(historical.nameZh, historical.name),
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
        <strong>${escapeHtml(teamLabel(team))}</strong>
        <div class="muted">${escapeHtml(team.record || "—")} · ${escapeHtml(standingLabel(team))}</div>
        <div class="tiny"><span class="chip ${confClass}">${escapeHtml(I18N.divisionName(team.division) || I18N.conferenceName(team.conferenceAbbr, team.conference))}</span></div>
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
    if (q && !matchesQuery(q, [t.displayName, t.nameZh, t.abbr, t.location, t.cityZh, t.division, I18N.divisionName(t.division)])) return false;
    return true;
  });
  app.innerHTML = `
    <div class="section-head"><h2>${escapeHtml(t("teams"))}</h2><span class="muted">${teams.length} ${escapeHtml(t("shown"))}</span></div>
    <form class="filters" id="team-filters">
      <label>${escapeHtml(t("conference"))}
        <select name="conf">
          <option value="">${escapeHtml(t("all"))}</option>
          <option value="East" ${conf === "East" ? "selected" : ""}>${escapeHtml(t("easternShort"))}</option>
          <option value="West" ${conf === "West" ? "selected" : ""}>${escapeHtml(t("westernShort"))}</option>
        </select>
      </label>
      <label>${escapeHtml(t("division"))}
        <select name="div">
          <option value="">${escapeHtml(t("all"))}</option>
          ${divisions.map((d) => `<option value="${escapeHtml(d)}" ${division === d ? "selected" : ""}>${escapeHtml(I18N.divisionName(d))}</option>`).join("")}
        </select>
      </label>
      <label>${escapeHtml(t("search"))}
        <input name="q" value="${escapeHtml(params.get("q") || "")}" placeholder="${escapeHtml(t("teamOrCity"))}" />
      </label>
    </form>
    <div class="grid-teams">${teams.map(teamCard).join("") || `<div class="empty">${escapeHtml(t("noTeams"))}</div>`}</div>
  `;
  bindFilters("team-filters", "teams");
}

function renderTeam(abbr) {
  setActiveNav("teams");
  const team = teamByAny(abbr);
  if (!team) {
    app.innerHTML = `<div class="empty">${escapeHtml(t("teamNotFound"))}</div>`;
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
        <div class="chip ${team.conferenceAbbr === "East" ? "east" : "west"}">${escapeHtml(I18N.conferenceName(team.conferenceAbbr, team.conference))} · ${escapeHtml(I18N.divisionName(team.division))}</div>
        <h1>${escapeHtml(teamLabel(team))}</h1>
        <p class="muted">${escapeHtml(standingLabel(team))}</p>
        <div class="meta-grid">
          <div><span>${escapeHtml(t("record"))}</span><b>${escapeHtml(team.record || "—")}</b></div>
          <div><span>${escapeHtml(t("homeAway"))}</span><b>${escapeHtml(team.homeRecord || "—")} / ${escapeHtml(team.awayRecord || "—")}</b></div>
          <div><span>${escapeHtml(t("ppgOpp"))}</span><b>${fmtNum(standing.ppg)} / ${fmtNum(standing.oppPpg)}</b></div>
          <div><span>${escapeHtml(t("coach"))}</span><b>${escapeHtml(team.coach || "—")}</b></div>
          <div><span>${escapeHtml(t("arena"))}</span><b>${escapeHtml(I18N.venueName(team.venue, team.venueZh) || "—")}</b></div>
          <div><span>${escapeHtml(t("location"))}</span><b>${escapeHtml([I18N.cityName(team.city, team.cityZh), team.region].filter(Boolean).join(", ") || "—")}</b></div>
          <div><span>${escapeHtml(t("founded"))}</span><b>${escapeHtml(team.wikipedia?.founded || "—")}</b></div>
          <div><span>${escapeHtml(t("colors"))}</span><b>${escapeHtml(team.wikipedia?.colors || "—")}</b></div>
          <div><span>${escapeHtml(t("titles"))}</span><b>${escapeHtml(team.wikipedia?.championships?.text || (team.wikipedia?.championships?.count ?? "—"))}</b></div>
          <div><span>${escapeHtml(t("gm"))}</span><b>${escapeHtml(team.wikipedia?.gm || "—")}</b></div>
        </div>
        ${team.wikipedia?.url ? `<p class="wiki-link"><a href="${escapeHtml(team.wikipedia.url)}" target="_blank" rel="noreferrer">${escapeHtml(t("wikipedia"))}: ${escapeHtml(team.wikipedia.title)}</a></p>` : ""}
        ${team.wikipedia?.zhUrl ? `<p class="wiki-link"><a href="${escapeHtml(team.wikipedia.zhUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t("wikipedia"))}: ${escapeHtml(team.wikipedia.zhTitle || team.nameZh || "")}</a></p>` : ""}
      </div>
    </section>
    ${team.wikipedia?.summary || team.wikipedia?.zhSummary || team.wikipedia?.history ? `
      <section class="panel bio-panel">
        <h2>${escapeHtml(t("clubHistory"))}</h2>
        ${I18N.biBlock(team.wikipedia?.zhSummary, team.wikipedia?.summary).split("\n\n").map((para) => `<p>${escapeHtml(para)}</p>`).join("")}
        ${team.wikipedia?.history ? `<p class="muted history-text">${escapeHtml(team.wikipedia.history).replaceAll("\n", "<br />")}</p>` : ""}
        <p class="tiny">${escapeHtml(t("wikiCredit"))}</p>
      </section>` : ""}
    <div class="two-col">
      <section class="panel">
        <h2>${escapeHtml(t("roster"))}</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>${escapeHtml(t("player"))}</th><th>${escapeHtml(t("pos"))}</th><th>#</th><th>${escapeHtml(I18N.statName("PPG"))}</th><th>${escapeHtml(I18N.statName("RPG"))}</th><th>${escapeHtml(I18N.statName("APG"))}</th><th>${escapeHtml(I18N.statName("GP"))}</th></tr></thead>
            <tbody>
              ${roster.map((p) => `
                <tr>
                  <td><a class="player-cell" href="${playerHref(p)}"><img class="avatar" src="${avatarSrc(p)}" alt="" /><span>${escapeHtml(playerLabel(p))}</span></a></td>
                  <td>${escapeHtml(I18N.positionName(p.position, p.positionName) || "—")}</td>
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
          <h2>${escapeHtml(t("upcoming"))}</h2>
          <div class="game-list">${upcoming.map(renderGameCard).join("") || `<p class="muted">${escapeHtml(t("noUpcomingTeam"))}</p>`}</div>
        </div>
        <div class="panel compact-games">
          <h2>${escapeHtml(t("recent"))}</h2>
          <div class="game-list">${recent.map(renderGameCard).join("") || `<p class="muted">${escapeHtml(t("noRecent"))}</p>`}</div>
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
    if (q && !matchesQuery(q, [p.name, p.nameZh, p.teamName, t?.nameZh, p.college, p.country, p.position, I18N.positionName(p.position, p.positionName)])) return false;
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
    <div class="section-head"><h2>${escapeHtml(t("players"))}</h2><span class="muted">${players.length} ${escapeHtml(t("shown"))}</span></div>
    <form class="filters" id="player-filters">
      <label>${escapeHtml(t("search"))}<input name="q" value="${escapeHtml(params.get("q") || "")}" placeholder="${escapeHtml(t("searchPlayers"))}" /></label>
      <label>${escapeHtml(t("team"))}
        <select name="team">
          <option value="">${escapeHtml(t("allTeams"))}</option>
          ${state.teams.map((tm) => `<option value="${tm.abbr}" ${team === tm.abbr ? "selected" : ""}>${escapeHtml(teamLabel(tm))}</option>`).join("")}
        </select>
      </label>
      <label>${escapeHtml(t("position"))}
        <select name="pos">
          <option value="">${escapeHtml(t("all"))}</option>
          ${positions.map((p) => `<option value="${escapeHtml(p)}" ${pos === p ? "selected" : ""}>${escapeHtml(I18N.positionName(p, p))}</option>`).join("")}
        </select>
      </label>
      <label>${escapeHtml(t("conference"))}
        <select name="conf">
          <option value="">${escapeHtml(t("all"))}</option>
          <option value="East" ${conf === "East" ? "selected" : ""}>${escapeHtml(t("easternShort"))}</option>
          <option value="West" ${conf === "West" ? "selected" : ""}>${escapeHtml(t("westernShort"))}</option>
        </select>
      </label>
      <label>${escapeHtml(t("sort"))}
        <select name="sort">
          ${[["ppg","points"],["rpg","rebounds"],["apg","assists"],["gp","gamesPlayed"],["fgPct","FG%"],["mpg","minutes"],["name","name"],["age","age"]].map(([v,l]) => `<option value="${v}" ${sort === v ? "selected" : ""}>${escapeHtml(l === "FG%" ? I18N.statName("FG%") : t(l))}</option>`).join("")}
        </select>
      </label>
      <label>${escapeHtml(t("view"))}
        <select name="view">
          <option value="table" ${view === "table" ? "selected" : ""}>${escapeHtml(t("table"))}</option>
          <option value="cards" ${view === "cards" ? "selected" : ""}>${escapeHtml(t("cards"))}</option>
        </select>
      </label>
    </form>
    ${view === "cards" ? `
      <div class="grid-players">
        ${players.map((p) => `
          <a class="player-card" href="${playerHref(p)}">
            <img class="avatar" src="${avatarSrc(p)}" alt="" />
            <div style="margin-top:10px">
              <strong>${escapeHtml(playerLabel(p))}</strong>
              <div class="muted">${escapeHtml(teamLabel(state.teamsById.get(p.teamId)) || p.teamAbbr)} · #${escapeHtml(p.jersey || "—")} · ${escapeHtml(I18N.positionName(p.position, p.positionName))}</div>
              <div class="tiny">${fmtNum(p.seasonStats?.ppg)} ${escapeHtml(I18N.statName("PPG"))} · ${fmtNum(p.seasonStats?.rpg)} ${escapeHtml(I18N.statName("RPG"))} · ${fmtNum(p.seasonStats?.apg)} ${escapeHtml(I18N.statName("APG"))}</div>
              ${injuryChip(p)}
            </div>
          </a>`).join("")}
      </div>` : `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t("player"))}</th><th>${escapeHtml(t("team"))}</th><th>${escapeHtml(t("pos"))}</th><th>${escapeHtml(I18N.statName("GP"))}</th><th>${escapeHtml(I18N.statName("MIN"))}</th><th>${escapeHtml(I18N.statName("PPG"))}</th><th>${escapeHtml(I18N.statName("RPG"))}</th><th>${escapeHtml(I18N.statName("APG"))}</th><th>${escapeHtml(I18N.statName("FG%"))}</th><th>${escapeHtml(I18N.statName("3P%"))}</th>
            </tr>
          </thead>
          <tbody>
            ${players.map((p) => `
              <tr>
                <td><a class="player-cell" href="${playerHref(p)}"><img class="avatar" src="${avatarSrc(p)}" alt="" /><span>${escapeHtml(playerLabel(p))} ${injuryChip(p)}</span></a></td>
                <td><a href="#/team/${p.teamAbbr.toLowerCase()}">${escapeHtml(teamLabel(state.teamsById.get(p.teamId)) || p.teamAbbr)}</a></td>
                <td>${escapeHtml(I18N.positionName(p.position, p.positionName) || "—")}</td>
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
  if (!stats) return `<section class="panel"><h2>${escapeHtml(title)}</h2><p class="muted">${escapeHtml(t("noStats"))}</p></section>`;
  const rows = [
    ["GP", stats.gp, 0], ["GS", stats.gs, 0], ["MIN", stats.mpg], ["PTS", stats.ppg],
    ["REB", stats.rpg], ["AST", stats.apg], ["STL", stats.spg], ["BLK", stats.bpg],
    ["FG%", stats.fgPct], ["3P%", stats.tpPct], ["FT%", stats.ftPct], ["TOV", stats.tov],
  ];
  return `
    <section class="panel">
      <h2>${escapeHtml(title)}</h2>
      <div class="meta-grid">
        ${rows.filter((r) => r[1] !== undefined).map(([label, value, digits]) => `
          <div><span>${escapeHtml(I18N.statName(label))}</span><b>${fmtNum(value, digits ?? 1)}</b></div>`).join("")}
      </div>
    </section>
  `;
}

function renderPlayer(id) {
  setActiveNav("players");
  const player = state.playersById.get(String(id));
  if (!player) {
    app.innerHTML = `<div class="empty">${escapeHtml(t("playerNotFound"))}</div>`;
    return;
  }
  const team = state.teamsById.get(player.teamId);
  const draft = player.draft
    ? [player.draft.year, player.draft.round ? `${t("round")} ${player.draft.round}` : null, player.draft.pick ? `${t("pick")} ${player.draft.pick}` : null, player.draft.team || null].filter(Boolean).join(" · ")
      || player.draft.display
      || t("drafted")
    : t("undrafted");
  const seasons = player.careerStats?.seasons || [];
  app.innerHTML = `
    <section class="hero-card detail-hero">
      <img class="avatar lg" src="${avatarSrc(player)}" alt="${escapeHtml(player.name)}" />
      <div>
        <div>${team ? `<a class="chip" href="${teamHref(team)}">${escapeHtml(teamLabel(team))}</a>` : ""} ${injuryChip(player)}</div>
        <h1>${escapeHtml(playerLabel(player))}</h1>
        <p class="muted">#${escapeHtml(player.jersey || "—")} · ${escapeHtml(I18N.positionName(player.position, player.positionName || player.position) || "—")}</p>
        <div class="meta-grid">
          <div><span>${escapeHtml(t("height"))}</span><b>${escapeHtml(player.height || "—")}</b></div>
          <div><span>${escapeHtml(t("weight"))}</span><b>${escapeHtml(player.weight || "—")}</b></div>
          <div><span>${escapeHtml(t("age"))}</span><b>${escapeHtml(player.age ?? "—")}</b></div>
          <div><span>${escapeHtml(t("born"))}</span><b>${escapeHtml(player.birthDate || "—")}</b></div>
          <div><span>${escapeHtml(t("country"))}</span><b>${escapeHtml(player.country || "—")}</b></div>
          <div><span>${escapeHtml(t("birthplace"))}</span><b>${escapeHtml([player.birthCity, player.birthState].filter(Boolean).join(", ") || "—")}</b></div>
          <div><span>${escapeHtml(t("college"))}</span><b>${escapeHtml(player.college || "—")}</b></div>
          <div><span>${escapeHtml(t("draft"))}</span><b>${escapeHtml(draft)}</b></div>
          <div><span>${escapeHtml(t("experience"))}</span><b>${player.experience != null ? `${player.experience} ${t("years")}` : "—"}</b></div>
        </div>
        ${player.wikipedia?.url ? `<p class="wiki-link"><a href="${escapeHtml(player.wikipedia.url)}" target="_blank" rel="noreferrer">${escapeHtml(t("wikipedia"))}: ${escapeHtml(player.wikipedia.title || player.name)}</a></p>` : ""}
        ${player.wikipedia?.zhUrl ? `<p class="wiki-link"><a href="${escapeHtml(player.wikipedia.zhUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t("wikipedia"))}: ${escapeHtml(player.wikipedia.zhTitle || player.nameZh || "")}</a></p>` : ""}
      </div>
    </section>
    ${player.wikipedia?.summary || player.wikipedia?.zhSummary ? `
      <section class="panel bio-panel">
        <h2>${escapeHtml(t("biography"))}</h2>
        ${I18N.biBlock(player.wikipedia?.zhSummary, player.wikipedia?.summary).split("\n\n").map((para) => `<p>${escapeHtml(para)}</p>`).join("")}
        <p class="tiny">${escapeHtml(t("wikiCredit"))}</p>
      </section>` : ""}
    ${player.wikipedia?.highlights?.length ? `
      <section class="panel bio-panel">
        <h2>${escapeHtml(t("highlights"))}</h2>
        <ul class="highlight-list">${player.wikipedia.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </section>` : ""}
    ${player.injury ? `<section class="panel" style="margin-bottom:16px"><h2>${escapeHtml(t("injury"))}</h2><p>${escapeHtml(player.injury.short || player.injury.status)}</p><p class="muted">${escapeHtml(player.injury.long || "")}</p></section>` : ""}
    <div class="two-col">
      ${statTable(`${state.meta.season} ${t("seasonAvg")}`, player.seasonStats)}
      ${statTable(t("careerAvg"), player.careerStats)}
    </div>
    ${seasons.length ? `
      <div class="section-head"><h2>${escapeHtml(t("seasonLog"))}</h2></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${escapeHtml(t("seasonCol"))}</th><th>${escapeHtml(t("team"))}</th><th>${escapeHtml(I18N.statName("GP"))}</th><th>${escapeHtml(I18N.statName("MIN"))}</th><th>${escapeHtml(I18N.statName("PPG"))}</th><th>${escapeHtml(I18N.statName("RPG"))}</th><th>${escapeHtml(I18N.statName("APG"))}</th><th>${escapeHtml(I18N.statName("FG%"))}</th><th>${escapeHtml(I18N.statName("3P%"))}</th></tr></thead>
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
    const homeTeam = teamByAny(g.home.id);
    const awayTeam = teamByAny(g.away.id);
    if (q && !matchesQuery(q, [g.name, g.venue, g.venueZh, g.city, g.cityZh, g.home.abbr, g.away.abbr, g.home.name, g.away.name, homeTeam?.nameZh, awayTeam?.nameZh, teamLabel(homeTeam), teamLabel(awayTeam)])) return false;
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
    <div class="section-head"><h2>${escapeHtml(t("games"))}</h2><span class="muted">${games.length} ${escapeHtml(t("shown"))}</span></div>
    <form class="filters" id="game-filters">
      <label>${escapeHtml(t("search"))}<input name="q" value="${escapeHtml(params.get("q") || "")}" placeholder="${escapeHtml(t("teamOrCity"))}" /></label>
      <label>${escapeHtml(t("team"))}
        <select name="team">
          <option value="">${escapeHtml(t("allTeams"))}</option>
          ${state.teams.map((tm) => `<option value="${tm.abbr}" ${team === tm.abbr ? "selected" : ""}>${escapeHtml(teamLabel(tm))}</option>`).join("")}
        </select>
      </label>
      <label>${escapeHtml(t("status"))}
        <select name="status">
          <option value="upcoming" ${status === "upcoming" ? "selected" : ""}>${escapeHtml(t("upcomingStatus"))}</option>
          <option value="live" ${status === "live" ? "selected" : ""}>${escapeHtml(t("live"))}</option>
          <option value="final" ${status === "final" ? "selected" : ""}>${escapeHtml(t("completed"))}</option>
          <option value="all" ${status === "all" ? "selected" : ""}>${escapeHtml(t("all"))}</option>
        </select>
      </label>
      <label>${escapeHtml(t("from"))}<input type="date" name="from" value="${escapeHtml(from)}" /></label>
      <label>${escapeHtml(t("to"))}<input type="date" name="to" value="${escapeHtml(to)}" /></label>
    </form>
    ${[...grouped.entries()].map(([day, list]) => `
      <div class="section-head"><h2>${escapeHtml(day)}</h2></div>
      <div class="game-list">${list.map(renderGameCard).join("")}</div>
    `).join("") || `<div class="empty">${escapeHtml(t("noGames"))}</div>`}
  `;
  bindFilters("game-filters", "games");
}

function renderGame(id) {
  setActiveNav("games");
  const game = state.gamesById.get(String(id));
  if (!game) {
    app.innerHTML = `<div class="empty">${escapeHtml(t("gameNotFound"))}</div>`;
    return;
  }
  const home = teamByAny(game.home.id);
  const away = teamByAny(game.away.id);
  const showScore = game.completed || game.state === "in" || game.state === "post";
  app.innerHTML = `
    <section class="hero-card">
      ${gameStatusChip(game)}
      <h1>${escapeHtml(teamLabel(away) || game.away.name)} ${escapeHtml(t("at"))} ${escapeHtml(teamLabel(home) || game.home.name)}</h1>
      <p class="muted">${escapeHtml(formatWhen(game.date))}</p>
      <div class="game-teams" style="margin-top:18px; gap:24px; flex-wrap:wrap;">
        <a class="game-side" href="${away ? teamHref(away) : "#/teams"}">
          <img src="${logoSrc(away)}" alt="" style="width:56px;height:56px" />
          <div><strong>${escapeHtml(teamLabel(away) || game.away.name)}</strong><div class="muted">${escapeHtml(game.away.record || "")}</div></div>
          ${showScore ? `<span class="score">${fmtNum(game.away.score, 0)}</span>` : ""}
        </a>
        <span class="muted">${escapeHtml(t("at"))}</span>
        <a class="game-side" href="${home ? teamHref(home) : "#/teams"}">
          <img src="${logoSrc(home)}" alt="" style="width:56px;height:56px" />
          <div><strong>${escapeHtml(teamLabel(home) || game.home.name)}</strong><div class="muted">${escapeHtml(game.home.record || "")}</div></div>
          ${showScore ? `<span class="score">${fmtNum(game.home.score, 0)}</span>` : ""}
        </a>
      </div>
      <div class="meta-grid">
        <div><span>${escapeHtml(t("venue"))}</span><b>${escapeHtml(I18N.venueName(game.venue, game.venueZh) || t("tbd"))}</b></div>
        <div><span>${escapeHtml(t("location"))}</span><b>${escapeHtml([I18N.cityName(game.city, game.cityZh), game.region].filter(Boolean).join(", ") || "—")}</b></div>
        <div><span>${escapeHtml(t("broadcast"))}</span><b>${escapeHtml((game.broadcasts || []).join(", ") || "—")}</b></div>
        <div><span>${escapeHtml(t("line"))}</span><b>${escapeHtml(game.odds?.details || "—")}${game.odds?.overUnder ? ` · O/U ${game.odds.overUnder}` : ""}</b></div>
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
  const teams = state.teams.filter((team) => matchesQuery(q, [team.displayName, team.nameZh, team.abbr, team.location, team.cityZh, team.division])).slice(0, 12);
  const players = state.players.filter((p) => matchesQuery(q, [p.name, p.nameZh, p.teamName, state.teamsById.get(p.teamId)?.nameZh, p.college, p.country])).slice(0, 24);
  const games = state.games.filter((g) => matchesQuery(q, [g.name, g.venue, g.venueZh, g.home.abbr, g.away.abbr, g.home.name, g.away.name, teamByAny(g.home.id)?.nameZh, teamByAny(g.away.id)?.nameZh])).slice(0, 16);
  app.innerHTML = `
    <div class="section-head"><h2>${escapeHtml(t("searchFor"))} “${escapeHtml(query)}”</h2></div>
    <div class="search-results">
      <section>
        <h2>${escapeHtml(t("teams"))} (${teams.length})</h2>
        <div class="grid-teams">${teams.map(teamCard).join("") || `<p class="muted">${escapeHtml(t("noTeams"))}</p>`}</div>
      </section>
      <section>
        <h2>${escapeHtml(t("players"))} (${players.length})</h2>
        <div class="grid-players">
          ${players.map((p) => `
            <a class="player-card" href="${playerHref(p)}">
              <div class="player-cell">
                <img class="avatar" src="${avatarSrc(p)}" alt="" />
                <div><strong>${escapeHtml(playerLabel(p))}</strong><div class="muted">${escapeHtml(teamLabel(state.teamsById.get(p.teamId)) || p.teamAbbr)} · ${escapeHtml(I18N.positionName(p.position, p.positionName))}</div></div>
              </div>
            </a>`).join("") || `<p class="muted">${escapeHtml(t("noPlayers"))}</p>`}
        </div>
      </section>
      <section>
        <h2>${escapeHtml(t("games"))} (${games.length})</h2>
        <div class="game-list">${games.map(renderGameCard).join("") || `<p class="muted">${escapeHtml(t("noGames"))}</p>`}</div>
      </section>
    </div>
  `;
}

function renderFooter() {
  const el = document.getElementById("footer-meta");
  const sources = (state.meta.sources || []).map((s) => `<a href="${s.url}" rel="noreferrer">${escapeHtml(s.name)}</a>`).join(" · ");
  el.innerHTML = `
    <p>${escapeHtml(t("footerRefresh"))} ${escapeHtml(state.meta.generatedAt)} · ${state.meta.counts.teams} ${escapeHtml(t("teams"))} · ${state.meta.counts.players} ${escapeHtml(t("players"))} · ${state.meta.counts.games} ${escapeHtml(t("games"))}.</p>
    <p>Sources: ${sources}. ${escapeHtml(t("footerPhotos"))}</p>
    <p>${escapeHtml(t("footerWiki"))} <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noreferrer">CC BY-SA 4.0</a></p>
    <p>${escapeHtml(t("footerTimes"))}</p>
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
  applyChrome();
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
    app.innerHTML = `<div class="empty">${escapeHtml(t("loadError"))} ${escapeHtml(err.message)}</div>`;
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
langSelect.addEventListener("change", () => {
  I18N.setMode(langSelect.value);
  applyChrome();
  if (state.meta) renderFooter();
  render();
});
window.addEventListener("hashchange", render);
boot();
