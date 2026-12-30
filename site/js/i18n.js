/* Language provider for English, Traditional Chinese, and bilingual display. */
(function () {
  const CONFIG = {
    defaultMode: "bi",
    modes: ["bi", "zh", "en"],
    storageKey: "nba-catalog-lang",
  };

  const STRINGS = {
    en: {
      skip: "Skip to content",
      brand: "Catalog",
      season: "2026-27",
      home: "Home",
      teams: "Teams",
      players: "Players",
      games: "Games",
      search: "Search players, teams, and games",
      searchPlaceholder: "Search…",
      times: "Times",
      local: "Local",
      eastern: "Eastern",
      utc: "UTC",
      language: "Language",
      loading: "Loading catalog…",
      loadError: "Could not load catalog data.",
      heroChip: "regular season",
      heroTitle: "Browse every NBA team, player, and upcoming game.",
      heroBody: "Search current rosters, compare basic stats, open team pages, and scan the rest of the schedule with times in your timezone.",
      nextGames: "Next games",
      fullSchedule: "Full schedule",
      scoringLeaders: "Scoring leaders",
      allPlayers: "All players",
      east: "Eastern Conference",
      west: "Western Conference",
      shown: "shown",
      conference: "Conference",
      division: "Division",
      all: "All",
      easternShort: "Eastern",
      westernShort: "Western",
      teamOrCity: "Team or city",
      noTeams: "No teams match those filters.",
      noPlayers: "No players match those filters.",
      noGames: "No games match those filters.",
      noUpcoming: "No upcoming games found.",
      teamNotFound: "Team not found.",
      playerNotFound: "Player not found.",
      gameNotFound: "Game not found.",
      record: "Record",
      homeAway: "Home / Away",
      ppgOpp: "PPG / Opp",
      coach: "Coach",
      arena: "Arena",
      location: "Location",
      founded: "Founded",
      colors: "Colors",
      titles: "NBA titles",
      gm: "GM",
      clubHistory: "Club history",
      roster: "Roster",
      upcoming: "Upcoming games",
      recent: "Recent results",
      noUpcomingTeam: "No upcoming games listed.",
      noRecent: "No completed games yet.",
      player: "Player",
      pos: "Pos",
      team: "Team",
      searchPlayers: "Name, college, country",
      allTeams: "All teams",
      position: "Position",
      sort: "Sort",
      view: "View",
      table: "Table",
      cards: "Cards",
      points: "Points",
      rebounds: "Rebounds",
      assists: "Assists",
      gamesPlayed: "Games",
      minutes: "Minutes",
      name: "Name",
      age: "Age",
      height: "Height",
      weight: "Weight",
      born: "Born",
      country: "Country",
      birthplace: "Birthplace",
      college: "College",
      draft: "Draft",
      experience: "Experience",
      years: "yrs",
      biography: "Biography",
      highlights: "Career highlights",
      injury: "Injury",
      seasonAvg: "averages",
      careerAvg: "Career averages",
      noStats: "No stats available.",
      seasonLog: "Season log",
      seasonCol: "Season",
      from: "From",
      to: "To",
      status: "Status",
      upcomingStatus: "Upcoming",
      live: "Live",
      completed: "Completed",
      venue: "Venue",
      broadcast: "Broadcast",
      line: "Line",
      searchFor: "Search results for",
      wikipedia: "Wikipedia",
      wikiCredit: "From Wikipedia, available under CC BY-SA 4.0.",
      seasonTotals: "Season totals",
      undrafted: "Undrafted / unavailable",
      drafted: "Drafted",
      round: "Round",
      pick: "Pick",
      at: "at",
      final: "Final",
      tbd: "TBD",
      footerRefresh: "Data refreshed",
      footerWiki: "Team histories, player biographies, and career highlights include text from Wikipedia, available under CC BY-SA 4.0. Wikidata is used to match players to articles.",
      footerTimes: "Game times default to your local timezone and can be switched to Eastern or UTC. This site is unofficial and not affiliated with the NBA, ESPN, or Wikipedia.",
      footerPhotos: "Headshots and logos are public ESPN CDN assets, cropped locally to square avatars.",
    },
    zh: {
      skip: "跳至內容",
      brand: "目錄",
      season: "2026-27",
      home: "首頁",
      teams: "球隊",
      players: "球員",
      games: "賽程",
      search: "搜尋球員、球隊與賽程",
      searchPlaceholder: "搜尋…",
      times: "時間",
      local: "當地",
      eastern: "美東",
      utc: "UTC",
      language: "語言",
      loading: "正在載入目錄…",
      loadError: "無法載入目錄資料。",
      heroChip: "例行賽",
      heroTitle: "瀏覽所有 NBA 球隊、球員與即將進行的比賽。",
      heroBody: "搜尋目前陣容、比較基本數據、開啟球隊頁面，並依你的時區查看剩餘賽程。",
      nextGames: "即將開打",
      fullSchedule: "完整賽程",
      scoringLeaders: "得分領先",
      allPlayers: "所有球員",
      east: "東區",
      west: "西區",
      shown: "筆結果",
      conference: "聯盟",
      division: "分組",
      all: "全部",
      easternShort: "東區",
      westernShort: "西區",
      teamOrCity: "球隊或城市",
      noTeams: "沒有符合條件的球隊。",
      noPlayers: "沒有符合條件的球員。",
      noGames: "沒有符合條件的比賽。",
      noUpcoming: "目前沒有即將進行的比賽。",
      teamNotFound: "找不到球隊。",
      playerNotFound: "找不到球員。",
      gameNotFound: "找不到比賽。",
      record: "戰績",
      homeAway: "主場 / 客場",
      ppgOpp: "場均得分 / 失分",
      coach: "總教練",
      arena: "主場館",
      location: "地點",
      founded: "成立",
      colors: "代表色",
      titles: "NBA 冠軍",
      gm: "總經理",
      clubHistory: "球隊歷史",
      roster: "陣容",
      upcoming: "即將進行",
      recent: "近期戰績",
      noUpcomingTeam: "目前沒有即將進行的比賽。",
      noRecent: "尚無已完成比賽。",
      player: "球員",
      pos: "位置",
      team: "球隊",
      searchPlayers: "姓名、大學、國家",
      allTeams: "所有球隊",
      position: "位置",
      sort: "排序",
      view: "檢視",
      table: "表格",
      cards: "卡片",
      points: "得分",
      rebounds: "籃板",
      assists: "助攻",
      gamesPlayed: "出賽",
      minutes: "時間",
      name: "姓名",
      age: "年齡",
      height: "身高",
      weight: "體重",
      born: "生日",
      country: "國家",
      birthplace: "出生地",
      college: "大學",
      draft: "選秀",
      experience: "年資",
      years: "年",
      biography: "簡介",
      highlights: "生涯榮譽",
      injury: "傷勢",
      seasonAvg: "場均",
      careerAvg: "生涯場均",
      noStats: "沒有數據。",
      seasonLog: "球季紀錄",
      seasonCol: "球季",
      from: "起",
      to: "迄",
      status: "狀態",
      upcomingStatus: "未開打",
      live: "進行中",
      completed: "已結束",
      venue: "場館",
      broadcast: "轉播",
      line: "盤口",
      searchFor: "搜尋結果",
      wikipedia: "維基百科",
      wikiCredit: "內容取自維基百科，依 CC BY-SA 4.0 授權使用。",
      seasonTotals: "球季合計",
      undrafted: "未獲選秀 / 資料不足",
      drafted: "已獲選秀",
      round: "輪",
      pick: "順位",
      at: "對",
      final: "完賽",
      tbd: "待定",
      footerRefresh: "資料更新",
      footerWiki: "球隊歷史、球員簡介與生涯榮譽包含維基百科文字，依 CC BY-SA 4.0 授權使用。維基數據用於對應球員條目。",
      footerTimes: "比賽時間預設為當地時區，可切換美東或 UTC。本站為非官方目錄，與 NBA、ESPN 或維基百科無關。",
      footerPhotos: "球員照片與隊徽取自公開的 ESPN CDN，並在本地裁成正方形頭像。",
    },
  };

  const POSITIONS = {
    G: { zh: "後衛", en: "Guard" },
    F: { zh: "前鋒", en: "Forward" },
    C: { zh: "中鋒", en: "Center" },
    "G-F": { zh: "後衛/前鋒", en: "Guard-Forward" },
    "F-G": { zh: "前鋒/後衛", en: "Forward-Guard" },
    "F-C": { zh: "前鋒/中鋒", en: "Forward-Center" },
    "C-F": { zh: "中鋒/前鋒", en: "Center-Forward" },
  };

  const DIVISIONS = {
    Atlantic: { zh: "大西洋組", en: "Atlantic" },
    Central: { zh: "中央組", en: "Central" },
    Southeast: { zh: "東南組", en: "Southeast" },
    Northwest: { zh: "西北組", en: "Northwest" },
    Pacific: { zh: "太平洋組", en: "Pacific" },
    Southwest: { zh: "西南組", en: "Southwest" },
  };

  const STATS = {
    GP: { zh: "出賽", en: "GP" },
    GS: { zh: "先發", en: "GS" },
    MIN: { zh: "上場時間", en: "MIN" },
    PTS: { zh: "得分", en: "PTS" },
    REB: { zh: "籃板", en: "REB" },
    AST: { zh: "助攻", en: "AST" },
    STL: { zh: "抄截", en: "STL" },
    BLK: { zh: "阻攻", en: "BLK" },
    "FG%": { zh: "投籃命中率", en: "FG%" },
    "3P%": { zh: "三分命中率", en: "3P%" },
    "FT%": { zh: "罰球命中率", en: "FT%" },
    TOV: { zh: "失誤", en: "TOV" },
    PPG: { zh: "場均得分", en: "PPG" },
    RPG: { zh: "場均籃板", en: "RPG" },
    APG: { zh: "場均助攻", en: "APG" },
  };

  function readMode() {
    const saved = localStorage.getItem(CONFIG.storageKey);
    return CONFIG.modes.includes(saved) ? saved : CONFIG.defaultMode;
  }

  const state = { mode: readMode() };

  function t(key) {
    const zh = STRINGS.zh[key] || "";
    const en = STRINGS.en[key] || key;
    if (state.mode === "zh") return zh || en;
    if (state.mode === "en") return en;
    if (zh && en && zh !== en) return `${zh} ${en}`;
    return zh || en;
  }

  function bi(zh, en) {
    const chinese = (zh || "").trim();
    const english = (en || "").trim();
    if (state.mode === "zh") return chinese || english;
    if (state.mode === "en") return english || chinese;
    if (chinese && english && chinese !== english) return `${chinese} ${english}`;
    return chinese || english;
  }

  function biBlock(zh, en) {
    const chinese = (zh || "").trim();
    const english = (en || "").trim();
    if (state.mode === "zh") return chinese || english;
    if (state.mode === "en") return english || chinese;
    if (chinese && english) return `${chinese}\n\n${english}`;
    return chinese || english;
  }

  function teamName(team) {
    if (!team) return "";
    return bi(team.nameZh, team.displayName || team.name);
  }

  function playerName(player) {
    if (!player) return "";
    return bi(player.nameZh, player.name);
  }

  function venueName(venue, venueZh) {
    return bi(venueZh, venue);
  }

  function cityName(city, cityZh) {
    return bi(cityZh, city);
  }

  function positionName(code, fallback) {
    const item = POSITIONS[code];
    if (!item) return fallback || code || "";
    return bi(item.zh, item.en);
  }

  function divisionName(name) {
    const item = DIVISIONS[name];
    if (!item) return name || "";
    return bi(item.zh, item.en);
  }

  function conferenceName(abbr, fallback) {
    if (abbr === "East") return t("east");
    if (abbr === "West") return t("west");
    return fallback || "";
  }

  function statName(code) {
    const item = STATS[code];
    if (!item) return code;
    return bi(item.zh, item.en);
  }

  function locale() {
    if (state.mode === "en") return "en-US";
    return "zh-TW";
  }

  function setMode(mode) {
    if (!CONFIG.modes.includes(mode)) return;
    state.mode = mode;
    localStorage.setItem(CONFIG.storageKey, mode);
    document.documentElement.lang = mode === "en" ? "en" : "zh-Hant";
  }

  window.NBA_I18N = {
    config: CONFIG,
    get mode() { return state.mode; },
    t,
    bi,
    biBlock,
    teamName,
    playerName,
    venueName,
    cityName,
    positionName,
    divisionName,
    conferenceName,
    statName,
    locale,
    setMode,
  };

  document.documentElement.lang = state.mode === "en" ? "en" : "zh-Hant";
})();
