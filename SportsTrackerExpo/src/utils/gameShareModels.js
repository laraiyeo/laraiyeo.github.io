/**
 * gameShareModels.js
 *
 * Builds the normalised "share model" consumed by <GameShareCardModal />.
 *
 * Every builder returns the same shape so the card component stays sport-agnostic:
 *
 * {
 *   key, sport,
 *   header: { venue, league, statusMain, statusSub,
 *             away: { abbr, logo, score, record, winner },
 *             home: { abbr, logo, score, record, winner },
 *             awayColor, homeColor },
 *   linescore: { labels[], away[], home[], awayAbbr, homeAbbr,
 *                totalLabels[], totals: { away[], home[] } } | null,
 *   teamStats: [ { label, away, home, awayNum, homeNum } ],
 *   players: { away: [player], home: [player] },
 *   teamStatsLabel, playerModeLabel,
 * }
 *
 * player = { id, name, shortName, headshot, jersey, position, teamAbbr,
 *            stats: [ { label, value } ] }
 */

/* ── shared helpers ─────────────────────────────────────────────────────── */

const num = (v) => {
  if (v == null) return 0;
  const s = String(v);
  const slash = s.match(/^(\d+)\s*-\s*(\d+)$/);
  if (slash) return parseInt(slash[1], 10) || 0;
  const n = parseFloat(s.replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const shortNameOf = (fullName) => {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  return parts[parts.length - 1];
};

const hexColor = (raw, fallback) => {
  if (!raw) return fallback;
  const s = String(raw).trim();
  if (!s) return fallback;
  return s.startsWith("#") ? s : `#${s}`;
};

const periodLabel = (index, regulation = 4) => {
  if (index < regulation) return String(index + 1);
  const ot = index - regulation + 1;
  return ot === 1 ? "OT" : `${ot}OT`;
};

const getNhlSeasonSpan = (now = new Date()) => {
  const year = now.getFullYear();
  const month = now.getMonth();
  return month >= 8 ? `${year}${year + 1}` : `${year - 1}${year}`;
};

const nhlMugUrl = (seasonCode, teamAbbr, playerId) => {
  const season = String(seasonCode || "").trim();
  const team = String(teamAbbr || "")
    .trim()
    .toUpperCase();
  const id = Number(playerId);
  if (!season || !team || !Number.isFinite(id)) return null;
  return `https://assets.nhle.com/mugs/nhl/${season}/${team}/${id}.png`;
};

const mlbHeadshotUrl = (playerId) =>
  playerId
    ? `https://img.mlbstatic.com/mlb-photos/image/upload/d_people:generic:headshot:67:current.png/w_213,q_auto:best/v1/people/${playerId}/headshot/67/current`
    : null;

// Compact position label for the badge on the player headshot. Long soccer
// position names ("Central Midfielder") collapse to their initials, and the
// common ones map to the standard abbreviations.
const POSITION_ABBR = {
  Goalkeeper: "GK",
  "Centre Back": "CB",
  "Center Back": "CB",
  "Left Back": "LB",
  "Right Back": "RB",
  Sweeper: "SW",
  "Defensive Midfielder": "DM",
  "Central Midfielder": "CM",
  "Left Midfielder": "LM",
  "Right Midfielder": "RM",
  "Attacking Midfielder": "AM",
  "Left Winger": "LW",
  "Right Winger": "RW",
  "Left Wing": "LW",
  "Right Wing": "RW",
  "Second Striker": "SS",
  "Centre Forward": "CF",
  "Center Forward": "CF",
  Striker: "ST",
  Defender: "DF",
  Midfielder: "MF",
  Attacker: "FW",
  Forward: "FW",
};

const positionAbbr = (raw) => {
  const name = String(raw || "").trim();
  if (!name) return "";
  if (POSITION_ABBR[name]) return POSITION_ABBR[name];
  // Already short (e.g. "GK", "C", "LW", "SS", "P") — keep as-is.
  if (name.length <= 3) return name.toUpperCase();
  if (name.includes(" ")) {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 3);
  }
  return name.slice(0, 2).toUpperCase();
};

/* ── NBA / WNBA ─────────────────────────────────────────────────────────── */

const NBA_TEAM_STATS = [
  { key: "fieldGoalsMade-fieldGoalsAttempted", label: "FIELD GOALS" },
  { key: "threePointFieldGoalsMade-threePointFieldGoalsAttempted", label: "3-POINT FG" },
  { key: "freeThrowsMade-freeThrowsAttempted", label: "FREE THROWS" },
  { key: "totalRebounds", label: "REBOUNDS" },
  { key: "assists", label: "ASSISTS" },
  { key: "steals", label: "STEALS" },
  { key: "blocks", label: "BLOCKS" },
  { key: "turnovers", label: "TURNOVERS" },
];

const NBA_PLAYER_STATS = [
  { key: "points", label: "PTS" },
  { key: "rebounds", label: "REB" },
  { key: "assists", label: "AST" },
  { key: "steals", label: "STL" },
  { key: "blocks", label: "BLK" },
  { key: "minutes", label: "MIN" },
];

const recordText = (comp) =>
  comp?.records?.[0]?.summary ||
  comp?.records?.[0]?.displayValue ||
  comp?.record?.[0]?.summary ||
  comp?.record?.[0]?.displayValue ||
  "";

// "7:30 PM · Dec 9" — shown under the status in the card header.
// `tzOffsetHours` mirrors screens that shift the parsed UTC value for display
// (e.g. the soccer Top5 screen adds +4h via parseUtcForDisplay).
const formatDateTime = (dateStr, tzOffsetHours = 0) => {
  if (!dateStr) return "";
  const raw = String(dateStr).trim();
  if (!raw) return "";
  const iso = raw.includes("T") ? raw : raw.replace(" ", "T");
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso);
  let dt = new Date(hasZone ? iso : `${iso}Z`);
  if (Number.isNaN(dt.getTime())) return "";
  if (tzOffsetHours) {
    dt = new Date(dt.getTime() + tzOffsetHours * 60 * 60 * 1000);
  }
  const time = dt.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  const date = dt.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${time} · ${date}`;
};

/* ── Smart team colors (mirrors the game-details resolveMatchColors) ─────── */

const parseHex = (hex) => {
  if (!hex || typeof hex !== "string") return null;
  const raw = hex.trim().replace("#", "");
  if (raw.length !== 3 && raw.length !== 6) return null;
  const expanded =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return null;
  return {
    r: parseInt(expanded.slice(0, 2), 16),
    g: parseInt(expanded.slice(2, 4), 16),
    b: parseInt(expanded.slice(4, 6), 16),
  };
};

const colorsSimilar = (a, b) => {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return false;
  const dr = ca.r - cb.r;
  const dg = ca.g - cb.g;
  const db = ca.b - cb.b;
  return Math.sqrt(dr * dr + dg * dg + db * db) <= 60;
};

// Picks away/home colors that are visually distinct, preferring each team's
// primary then alternate color — same algorithm the game-details screens use.
const resolveSmartColors = ({
  homePrimary,
  homeSecondary,
  awayPrimary,
  awaySecondary,
  homeFallback,
  awayFallback,
}) => {
  const homeColors = [homePrimary, homeSecondary, homeFallback].filter(Boolean);
  const awayColors = [awayPrimary, awaySecondary, awayFallback].filter(Boolean);
  for (const h of homeColors) {
    for (const a of awayColors) {
      if (!colorsSimilar(h, a)) return { homeColor: h, awayColor: a };
    }
  }
  return {
    homeColor: homeColors[0] || homeFallback,
    awayColor: awayColors[0] || awayFallback,
  };
};

// Builds the { homePrimary, homeSecondary, awayPrimary, awaySecondary } inputs
// from an ESPN-style team object (color / alternateColor).
const espnTeamColorArgs = (homeTeam, awayTeam, colors) => ({
  homePrimary: homeTeam?.color ? hexColor(homeTeam.color) : null,
  homeSecondary: homeTeam?.alternateColor
    ? hexColor(homeTeam.alternateColor)
    : null,
  awayPrimary: awayTeam?.color ? hexColor(awayTeam.color) : null,
  awaySecondary: awayTeam?.alternateColor
    ? hexColor(awayTeam.alternateColor)
    : null,
  homeFallback: colors?.primary || "#333",
  awayFallback: colors?.secondary || "#666",
});

const buildBasketballShareModel = ({
  details,
  sport = "nba",
  colors,
  getTeamLogoUrl,
  isDarkMode,
}) => {
  if (!details) return null;

  const competition = details?.header?.competitions?.[0] || null;
  const competitors = competition?.competitors || [];
  const awayComp = competitors.find((c) => c.homeAway === "away") || competitors[0];
  const homeComp = competitors.find((c) => c.homeAway === "home") || competitors[1];
  if (!awayComp || !homeComp) return null;

  const statusType = competition?.status?.type || {};
  const state = statusType?.state;
  const awayScore = awayComp?.score ?? "0";
  const homeScore = homeComp?.score ?? "0";
  const isFinal = state === "post" || statusType?.completed;
  const awayWinner = isFinal ? num(awayScore) > num(homeScore) : null;
  const homeWinner = isFinal ? num(homeScore) > num(awayScore) : null;

  const logoOf = (comp) =>
    comp?.team?.logos?.[isDarkMode ? 1 : 0]?.href ||
    comp?.team?.logo ||
    getTeamLogoUrl?.(sport, comp?.team?.abbreviation) ||
    null;

  // status text
  let statusMain = "";
  let statusSub = "";
  if (state === "pre") {
    const dt = new Date(competition?.date || Date.now());
    statusMain = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    statusSub = dt.toLocaleDateString([], { month: "short", day: "numeric" });
  } else if (state === "in") {
    statusMain = competition?.status?.displayClock || "0:00";
    const p = Number(competition?.status?.period || 1);
    statusSub = `${p <= 4 ? ["1st", "2nd", "3rd", "4th"][p - 1] : "OT"} Quarter`;
  } else {
    statusMain = "FT";
    statusSub = "Final";
  }

  // Top line — mirrors the game details banner exactly:
  //   venue · [season type] · gameNote
  const topText = [
    details?.gameInfo?.venue?.fullName || competition?.venue?.fullName,
    details?.header?.season?.type === 1 ? (sport === "wnba" ? "WNBA" : "NBA") : null,
    details?.header?.gameNote ||
      (details?.header?.season?.type === 1
        ? "Preseason"
        : sport === "wnba"
          ? "WNBA"
          : "NBA"),
  ]
    .filter(Boolean)
    .join(" · ");

  // linescore
  const awayLS = awayComp?.linescores || [];
  const homeLS = homeComp?.linescores || [];
  const maxPeriods = Math.max(awayLS.length, homeLS.length);
  const linescore =
    maxPeriods > 0
      ? {
          labels: Array.from({ length: maxPeriods }, (_, i) => periodLabel(i, 4)),
          away: Array.from({ length: maxPeriods }, (_, i) =>
            awayLS[i]?.displayValue ?? "-",
          ),
          home: Array.from({ length: maxPeriods }, (_, i) =>
            homeLS[i]?.displayValue ?? "-",
          ),
          awayAbbr: awayComp?.team?.abbreviation || "AWY",
          homeAbbr: homeComp?.team?.abbreviation || "HME",
          totalLabels: ["T"],
          totals: { away: [awayScore], home: [homeScore] },
        }
      : null;

  // team stats
  const teams = details?.boxscore?.teams || [];
  const awayTeamBox = teams.find((t) => t.homeAway === "away") || teams[0];
  const homeTeamBox = teams.find((t) => t.homeAway === "home") || teams[1];
  const teamStats = NBA_TEAM_STATS.map(({ key, label }) => {
    const a = awayTeamBox?.statistics?.find((s) => s.name === key);
    const h = homeTeamBox?.statistics?.find((s) => s.name === key);
    if (!a && !h) return null;
    const away = a?.displayValue ?? "-";
    const home = h?.displayValue ?? "-";
    return { label, away, home, awayNum: num(away), homeNum: num(home) };
  }).filter(Boolean);

  // players
  const playersBox = details?.boxscore?.players || [];
  const awayPlayers = [];
  const homePlayers = [];
  const awayTeamId = String(awayComp?.team?.id ?? "");
  const homeTeamId = String(homeComp?.team?.id ?? "");

  for (const teamBox of playersBox) {
    const boxTeamId = String(teamBox?.team?.id ?? "");
    const isAway = boxTeamId === awayTeamId;
    const isHome = boxTeamId === homeTeamId;
    if (!isAway && !isHome) continue;
    const bucket = isAway ? awayPlayers : homePlayers;
    const teamAbbr = teamBox?.team?.abbreviation || "";
    const teamName =
      teamBox?.team?.displayName || teamBox?.team?.name || teamAbbr || "";
    const teamLogo =
      teamBox?.team?.logos?.[isDarkMode ? 1 : 0]?.href ||
      teamBox?.team?.logo ||
      getTeamLogoUrl?.(sport, teamAbbr) ||
      null;

    for (const group of teamBox?.statistics || []) {
      const labels = group?.labels || [];
      const keys = group?.keys || [];
      for (const entry of group?.athletes || []) {
        const athlete = entry?.athlete;
        if (!athlete?.id) continue;
        if (bucket.some((p) => String(p.id) === String(athlete.id))) continue;
        const stats = entry?.stats || [];
        const picked = NBA_PLAYER_STATS.map(({ key, label }) => {
          const idx = keys.indexOf(key);
          const raw = idx >= 0 ? stats[idx] : null;
          return { label, value: raw != null ? String(raw) : "-" };
        });
        bucket.push({
          id: athlete.id,
          name: athlete.displayName || athlete.fullName || "",
          shortName: shortNameOf(athlete.displayName || athlete.fullName),
          headshot: athlete.headshot?.href || athlete.headshot || null,
          jersey: athlete.jersey || null,
          position: positionAbbr(
            athlete.position?.abbreviation || athlete.position?.name,
          ),
          teamAbbr,
          teamName,
          teamLogo,
          stats: picked,
        });
      }
    }
  }

  const smartColors = resolveSmartColors(
    espnTeamColorArgs(homeComp?.team, awayComp?.team, colors),
  );

  return {
    key: `basketball-${competition?.id || awayTeamId}-${homeTeamId}`,
    sport,
    header: {
      topText,
      dateTime: formatDateTime(competition?.date),
      statusMain,
      statusSub,
      away: {
        abbr: awayComp?.team?.abbreviation || "",
        name:
          awayComp?.team?.displayName ||
          awayComp?.team?.name ||
          awayComp?.team?.abbreviation ||
          "",
        logo: logoOf(awayComp),
        score: awayScore,
        record: recordText(awayComp),
        winner: awayWinner,
      },
      home: {
        abbr: homeComp?.team?.abbreviation || "",
        name:
          homeComp?.team?.displayName ||
          homeComp?.team?.name ||
          homeComp?.team?.abbreviation ||
          "",
        logo: logoOf(homeComp),
        score: homeScore,
        record: recordText(homeComp),
        winner: homeWinner,
      },
      awayColor: smartColors.awayColor,
      homeColor: smartColors.homeColor,
    },
    linescore,
    teamStats,
    players: { away: awayPlayers, home: homePlayers },
    teamStatsLabel: "Team Stats",
    playerModeLabel: "Player vs",
  };
};

/* ── NFL ────────────────────────────────────────────────────────────────── */

const NFL_TEAM_STATS = [
  { key: "totalYards", label: "Total Yards" },
  { key: "netPassingYards", label: "Pass Yards" },
  { key: "rushingYards", label: "Rush Yards" },
  { key: "firstDowns", label: "First Downs" },
  { key: "thirdDownEff", label: "3rd Down" },
  { key: "turnovers", label: "Turnovers" },
  { key: "sacksYardsLost", label: "Sacks" },
  { key: "possessionTime", label: "Possession" },
];

const NFL_CATEGORY_PRIORITY = ["passing", "rushing", "receiving", "defensive"];

const buildNflShareModel = ({
  gameDetails,
  colors,
  getTeamLogoUrl,
  isDarkMode,
}) => {
  if (!gameDetails) return null;

  const competition = gameDetails?.header?.competitions?.[0] || null;
  const competitors = competition?.competitors || [];
  const awayTeam = competitors.find((c) => c.homeAway === "away");
  const homeTeam = competitors.find((c) => c.homeAway === "home");
  if (!awayTeam || !homeTeam) return null;

  const statusType = competition?.status?.type || {};
  const state = statusType?.state;
  const awayScore = awayTeam?.score ?? "0";
  const homeScore = homeTeam?.score ?? "0";
  const isFinal = state === "post" || statusType?.completed;
  const awayWinner = isFinal ? num(awayScore) > num(homeScore) : null;
  const homeWinner = isFinal ? num(homeScore) > num(awayScore) : null;

  const logoOf = (comp) =>
    comp?.team?.logos?.[isDarkMode ? 1 : 0]?.href ||
    comp?.team?.logo ||
    getTeamLogoUrl?.("nfl", comp?.team?.abbreviation) ||
    null;

  let statusMain = "";
  let statusSub = "";
  if (state === "pre") {
    const dt = new Date(competition?.date || Date.now());
    statusMain = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    statusSub = dt.toLocaleDateString([], { month: "short", day: "numeric" });
  } else if (state === "in") {
    statusMain = competition?.status?.displayClock || "0:00";
    const p = Number(competition?.status?.period || 1);
    statusSub = `${p <= 4 ? ["1st", "2nd", "3rd", "4th"][p - 1] : "OT"} Quarter`;
  } else {
    statusMain = "FT";
    statusSub = "Final";
  }

  // Top line — mirrors the game details banner exactly:
  //   venue · gameNote (or "Regular Season Week N")
  const headerText =
    gameDetails?.season?.type !== 3
      ? `${
          gameDetails?.header?.season?.type === 1
            ? "Preseason"
            : gameDetails?.header?.season?.type === 2
              ? "Regular Season"
              : ""
        } Week ${
          (gameDetails?.header?.week ?? 0) +
          (gameDetails?.header?.season?.type === 1 ? -1 : 0)
        }`.trim()
      : null;
  const topText = [
    gameDetails?.gameInfo?.venue?.fullName ||
      competition?.venue?.fullName ||
      "NFL",
    gameDetails?.header?.gameNote || headerText || "NFL",
  ]
    .filter(Boolean)
    .join(" · ");

  const awayLS = awayTeam?.linescores || [];
  const homeLS = homeTeam?.linescores || [];
  const maxPeriods = Math.max(awayLS.length, homeLS.length, 4);
  const linescore = {
    labels: Array.from({ length: maxPeriods }, (_, i) => periodLabel(i, 4)),
    away: Array.from({ length: maxPeriods }, (_, i) =>
      awayLS[i]?.displayValue ?? "-",
    ),
    home: Array.from({ length: maxPeriods }, (_, i) =>
      homeLS[i]?.displayValue ?? "-",
    ),
    awayAbbr: awayTeam?.team?.abbreviation || "AWY",
    homeAbbr: homeTeam?.team?.abbreviation || "HME",
    totalLabels: ["T"],
    totals: { away: [awayScore], home: [homeScore] },
  };

  const teams = gameDetails?.boxscore?.teams || [];
  const awayBox = teams.find((t) => t.homeAway === "away") || teams[0];
  const homeBox = teams.find((t) => t.homeAway === "home") || teams[1];
  const teamStats = NFL_TEAM_STATS.map(({ key, label }) => {
    const a = awayBox?.statistics?.find((s) => s.name === key);
    const h = homeBox?.statistics?.find((s) => s.name === key);
    if (!a && !h) return null;
    const away = a?.displayValue ?? "-";
    const home = h?.displayValue ?? "-";
    return { label, away, home, awayNum: num(away), homeNum: num(home) };
  }).filter(Boolean);

  // players
  const playersBox = gameDetails?.boxscore?.players || [];
  const awayTeamId = String(awayTeam?.team?.id ?? "");
  const homeTeamId = String(homeTeam?.team?.id ?? "");
  const awayPlayers = [];
  const homePlayers = [];

  for (const teamBox of playersBox) {
    const boxTeamId = String(teamBox?.team?.id ?? "");
    const isAway = boxTeamId === awayTeamId;
    const isHome = boxTeamId === homeTeamId;
    if (!isAway && !isHome) continue;
    const bucket = isAway ? awayPlayers : homePlayers;
    const teamAbbr = teamBox?.team?.abbreviation || "";
    const teamName =
      teamBox?.team?.displayName || teamBox?.team?.name || teamAbbr || "";
    const teamLogo =
      teamBox?.team?.logos?.[isDarkMode ? 1 : 0]?.href ||
      teamBox?.team?.logo ||
      getTeamLogoUrl?.("nfl", teamAbbr) ||
      null;

    // Collect every category a player appears in
    const byPlayer = new Map();
    for (const category of teamBox?.statistics || []) {
      const catName = String(category?.name || "").toLowerCase();
      const labels = category?.labels || [];
      for (const entry of category?.athletes || []) {
        const athlete = entry?.athlete;
        if (!athlete?.id) continue;
        const id = String(athlete.id);
        if (!byPlayer.has(id)) {
          byPlayer.set(id, { athlete, categories: [] });
        }
        byPlayer.get(id).categories.push({
          name: catName,
          labels,
          stats: entry?.stats || [],
        });
      }
    }

    for (const { athlete, categories } of byPlayer.values()) {
      const primary =
        NFL_CATEGORY_PRIORITY.map((n) =>
          categories.find((c) => c.name === n),
        ).find(Boolean) || categories[0];
      if (!primary) continue;
      const stats = (primary.labels || []).slice(0, 6).map((label, i) => ({
        label: String(label).toUpperCase(),
        value: primary.stats[i] != null ? String(primary.stats[i]) : "-",
      }));
      bucket.push({
        id: athlete.id,
        name: athlete.displayName || athlete.fullName || "",
        shortName: shortNameOf(athlete.displayName || athlete.fullName),
        headshot: athlete.headshot?.href || athlete.headshot || null,
        jersey: athlete.jersey || null,
        position: positionAbbr(
          athlete.position?.abbreviation || athlete.position?.name,
        ),
        teamAbbr,
        teamName,
        teamLogo,
        stats,
      });
    }
  }

  const { awayColor, homeColor } = resolveSmartColors(
    espnTeamColorArgs(homeTeam?.team, awayTeam?.team, colors),
  );

  return {
    key: `nfl-${competition?.id || awayTeamId}-${homeTeamId}`,
    sport: "nfl",
    header: {
      topText,
      dateTime: formatDateTime(competition?.date),
      statusMain,
      statusSub,
      away: {
        abbr: awayTeam?.team?.abbreviation || "",
        name:
          awayTeam?.team?.displayName ||
          awayTeam?.team?.name ||
          awayTeam?.team?.abbreviation ||
          "",
        logo: logoOf(awayTeam),
        score: awayScore,
        record: recordText(awayTeam),
        winner: awayWinner,
      },
      home: {
        abbr: homeTeam?.team?.abbreviation || "",
        name:
          homeTeam?.team?.displayName ||
          homeTeam?.team?.name ||
          homeTeam?.team?.abbreviation ||
          "",
        logo: logoOf(homeTeam),
        score: homeScore,
        record: recordText(homeTeam),
        winner: homeWinner,
      },
      awayColor,
      homeColor,
    },
    linescore,
    teamStats,
    players: { away: awayPlayers, home: homePlayers },
    teamStatsLabel: "Team Stats",
    playerModeLabel: "Player vs",
  };
};

/* ── NHL ────────────────────────────────────────────────────────────────── */

const NHL_TEAM_STATS = [
  { key: "sog", label: "Shots" },
  { key: "faceoffWinningPctg", label: "Faceoff %" },
  { key: "powerPlayPctg", label: "Power Play %" },
  { key: "pim", label: "PIM" },
  { key: "hits", label: "Hits" },
  { key: "blockedShots", label: "Blocked" },
  { key: "giveaways", label: "Giveaways" },
  { key: "takeaways", label: "Takeaways" },
];

const NHL_SKATER_STATS = [
  { key: "goals", label: "G" },
  { key: "assists", label: "A" },
  { key: "points", label: "PTS" },
  { key: "sog", label: "SOG" },
  { key: "plusMinus", label: "+/-" },
  { key: "toi", label: "TOI" },
];

const buildNhlShareModel = ({
  game,
  colors,
  awayColor,
  homeColor,
  getTeamLogoUrl,
}) => {
  if (!game) return null;

  // The NHL game-details screen resolves colors with
  // NHLService.getTeamColor(abbr, themeColor) — reuse exactly what it passes in
  // so the share card matches the banner.
  const resolvedAwayColor =
    awayColor || hexColor(game?.away?.color, colors?.primary || "#333");
  const resolvedHomeColor =
    homeColor || hexColor(game?.home?.color, colors?.secondary || "#666");

  // Some NHL payloads (notably the ESPN fallback path) omit `logo`, so fall
  // back to the shared logo helper exactly like the game-details banner does.
  const awayLogo =
    game?.away?.logo ||
    getTeamLogoUrl?.("nhl", game?.away?.abbreviation) ||
    null;
  const homeLogo =
    game?.home?.logo ||
    getTeamLogoUrl?.("nhl", game?.home?.abbreviation) ||
    null;

  const byPeriod = Array.isArray(game?.lineScoreByPeriod)
    ? game.lineScoreByPeriod
    : [];
  const teamStatsRaw = Array.isArray(game?.teamGameStats)
    ? game.teamGameStats
    : [];

  const findStat = (key) =>
    teamStatsRaw.find(
      (row) => String(row?.category || "").toLowerCase() === key.toLowerCase(),
    );

  const sogRow = findStat("sog");
  const awaySog = sogRow?.awayValue ?? "-";
  const homeSog = sogRow?.homeValue ?? "-";

  const linescore =
    byPeriod.length > 0
      ? {
          labels: byPeriod.map((row, idx) => {
            const p = Number(row?.periodDescriptor?.number || idx + 1);
            return p <= 3 ? String(p) : p === 4 ? "OT" : `${p - 3}OT`;
          }),
          away: byPeriod.map((row) => Number(row?.away ?? 0)),
          home: byPeriod.map((row) => Number(row?.home ?? 0)),
          awayAbbr: game?.away?.abbreviation || "AWY",
          homeAbbr: game?.home?.abbreviation || "HME",
          totalLabels: ["T", "SOG"],
          totals: {
            away: [game?.away?.score ?? 0, awaySog],
            home: [game?.home?.score ?? 0, homeSog],
          },
        }
      : null;

  const teamStats = NHL_TEAM_STATS.map(({ key, label }) => {
    const row = findStat(key);
    if (!row) return null;
    const away = row?.awayValue ?? "-";
    const home = row?.homeValue ?? "-";
    return { label, away, home, awayNum: num(away), homeNum: num(home) };
  }).filter(Boolean);

  // players (skaters only)
  const seasonCode = getNhlSeasonSpan();
  const byGame = game?.boxscorePlayerByGameStats || {};
  const buildSide = (sideKey, teamAbbr, teamName, teamLogo) => {
    const side = byGame?.[sideKey] || {};
    const skaters = [
      ...(Array.isArray(side?.forwards) ? side.forwards : []),
      ...(Array.isArray(side?.defense) ? side.defense : []),
    ];
    return skaters
      .filter((p) => p?.playerId != null)
      .map((p) => ({
        id: p.playerId,
        name: p.name || "",
        shortName: shortNameOf(p.name),
        headshot: nhlMugUrl(seasonCode, teamAbbr, p.playerId),
        jersey: p.sweaterNumber != null ? p.sweaterNumber : null,
        position: positionAbbr(p.position),
        teamAbbr,
        teamName,
        teamLogo,
        stats: NHL_SKATER_STATS.map(({ key, label }) => ({
          label,
          value: p?.[key] != null && p?.[key] !== "" ? String(p[key]) : "-",
        })),
      }));
  };

  const awayPlayers = buildSide(
    "awayTeam",
    game?.away?.abbreviation,
    game?.away?.name,
    awayLogo,
  );
  const homePlayers = buildSide(
    "homeTeam",
    game?.home?.abbreviation,
    game?.home?.name,
    homeLogo,
  );

  return {
    key: `nhl-${game?.away?.id || ""}-${game?.home?.id || ""}-${game?.startTimeUtc || ""}`,
    sport: "nhl",
    header: {
      topText: [game?.venue, game?.leagueName].filter(Boolean).join(" · "),
      dateTime: formatDateTime(game?.startTimeUtc),
      statusMain: game?.statusMain || "",
      statusSub: game?.statusSub || "",
      away: {
        abbr: game?.away?.abbreviation || "",
        name: game?.away?.name || game?.away?.abbreviation || "",
        logo: awayLogo,
        score: game?.away?.score ?? 0,
        record: game?.away?.record || "",
        winner: game?.isFinished ? Number(game?.away?.score) > Number(game?.home?.score) : null,
      },
      home: {
        abbr: game?.home?.abbreviation || "",
        name: game?.home?.name || game?.home?.abbreviation || "",
        logo: homeLogo,
        score: game?.home?.score ?? 0,
        record: game?.home?.record || "",
        winner: game?.isFinished ? Number(game?.home?.score) > Number(game?.away?.score) : null,
      },
      awayColor: resolvedAwayColor,
      homeColor: resolvedHomeColor,
    },
    linescore,
    teamStats,
    players: { away: awayPlayers, home: homePlayers },
    teamStatsLabel: "Team Stats",
    playerModeLabel: "Player vs",
  };
};

/* ── MLB ────────────────────────────────────────────────────────────────── */

const MLB_TEAM_STATS = [
  { group: "batting", key: "hits", label: "Hits" },
  { group: "batting", key: "homeRuns", label: "HR" },
  { group: "batting", key: "rbi", label: "RBI" },
  { group: "batting", key: "baseOnBalls", label: "BB" },
  { group: "batting", key: "strikeOuts", label: "K" },
  { group: "batting", key: "stolenBases", label: "SB" },
  { group: "fielding", key: "errors", label: "Errors" },
  { group: "pitching", key: "era", label: "ERA" },
];

const MLB_BATTER_STATS = [
  { key: "atBats", label: "AB" },
  { key: "runs", label: "R" },
  { key: "hits", label: "H" },
  { key: "homeRuns", label: "HR" },
  { key: "rbi", label: "RBI" },
  { key: "baseOnBalls", label: "BB" },
];

const buildMlbShareModel = ({
  gameData,
  linescore,
  boxscore,
  awayTeam,
  homeTeam,
  awayColor,
  homeColor,
  awayWinner,
  homeWinner,
  isGameFinished,
  status,
  gameDateTime,
  venue,
  getTeamLogo,
}) => {
  if (!gameData) return null;

  const awayScore = linescore?.teams?.away?.runs ?? "-";
  const homeScore = linescore?.teams?.home?.runs ?? "-";

  const coded = status?.codedGameState ?? "";
  const isScheduled = ["S", "P"].includes(coded);
  let statusMain = "";
  let statusSub = "";
  if (isScheduled) {
    const dt = gameDateTime ? new Date(gameDateTime) : new Date();
    statusMain = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    statusSub = dt.toLocaleDateString([], { month: "short", day: "numeric" });
  } else if (isGameFinished) {
    statusMain = "FT";
    statusSub = "Final";
  } else {
    statusMain = status?.detailedState || "Live";
    statusSub = linescore?.inningState
      ? `${linescore.inningState} ${linescore?.currentInningOrdinal || ""}`.trim()
      : "";
  }

  const innings = linescore?.innings ?? [];
  const ls =
    innings.length > 0
      ? {
          labels: innings.map((inn) => String(inn?.num ?? "")),
          away: innings.map((inn) => inn?.away?.runs ?? "-"),
          home: innings.map((inn) => inn?.home?.runs ?? "-"),
          awayAbbr: awayTeam?.abbreviation || "AWY",
          homeAbbr: homeTeam?.abbreviation || "HME",
          totalLabels: ["R", "H", "E"],
          totals: {
            away: [
              linescore?.teams?.away?.runs ?? "-",
              linescore?.teams?.away?.hits ?? "-",
              linescore?.teams?.away?.errors ?? "-",
            ],
            home: [
              linescore?.teams?.home?.runs ?? "-",
              linescore?.teams?.home?.hits ?? "-",
              linescore?.teams?.home?.errors ?? "-",
            ],
          },
        }
      : null;

  const awayTs = boxscore?.teams?.away?.teamStats ?? {};
  const homeTs = boxscore?.teams?.home?.teamStats ?? {};
  const teamStats = MLB_TEAM_STATS.map(({ group, key, label }) => {
    const a = awayTs?.[group]?.[key];
    const h = homeTs?.[group]?.[key];
    if (a == null && h == null) return null;
    return {
      label,
      away: a != null ? String(a) : "-",
      home: h != null ? String(h) : "-",
      awayNum: num(a),
      homeNum: num(h),
    };
  }).filter(Boolean);

  // players
  const buildSide = (sideKey) => {
    const side = boxscore?.teams?.[sideKey];
    const players = side?.players ?? {};
    const teamAbbr = side?.team?.abbreviation || "";
    const teamName =
      side?.team?.name || side?.team?.teamName || teamAbbr || "";
    const teamLogo = getTeamLogo?.(side?.team?.id) || null;
    const order = Array.isArray(side?.battingOrder) ? side.battingOrder : [];
    const ids = order.length
      ? order
      : Object.keys(players)
          .map((k) => Number(String(k).replace("ID", "")))
          .filter((id) => players[`ID${id}`]?.stats?.batting);
    return ids
      .map((id) => {
        const p = players?.[`ID${id}`];
        if (!p) return null;
        const batting = p?.stats?.batting ?? {};
        if (Object.keys(batting).length === 0) return null;
        return {
          id,
          name: p?.person?.fullName || "",
          shortName: shortNameOf(p?.person?.fullName),
          headshot: mlbHeadshotUrl(id),
          jersey: p?.jerseyNumber || null,
          position: positionAbbr(p?.position?.abbreviation),
          teamAbbr,
          teamName,
          teamLogo,
          stats: MLB_BATTER_STATS.map(({ key, label }) => ({
            label,
            value: batting?.[key] != null ? String(batting[key]) : "-",
          })),
        };
      })
      .filter(Boolean);
  };

  const awayPlayers = buildSide("away");
  const homePlayers = buildSide("home");

  return {
    key: `mlb-${awayTeam?.id || ""}-${homeTeam?.id || ""}-${gameDateTime || ""}`,
    sport: "mlb",
    header: {
      topText: venue || "MLB",
      dateTime: formatDateTime(gameDateTime),
      statusMain,
      statusSub,
      away: {
        abbr: awayTeam?.abbreviation || "",
        name: awayTeam?.name || awayTeam?.abbreviation || "",
        logo: getTeamLogo?.(awayTeam?.id) || null,
        score: awayScore,
        record: awayTeam?.leagueRecord
          ? `${awayTeam.leagueRecord.wins}-${awayTeam.leagueRecord.losses}`
          : "",
        winner: isGameFinished ? awayWinner : null,
      },
      home: {
        abbr: homeTeam?.abbreviation || "",
        name: homeTeam?.name || homeTeam?.abbreviation || "",
        logo: getTeamLogo?.(homeTeam?.id) || null,
        score: homeScore,
        record: homeTeam?.leagueRecord
          ? `${homeTeam.leagueRecord.wins}-${homeTeam.leagueRecord.losses}`
          : "",
        winner: isGameFinished ? homeWinner : null,
      },
      awayColor,
      homeColor,
    },
    linescore: ls,
    teamStats,
    players: { away: awayPlayers, home: homePlayers },
    teamStatsLabel: "Team Stats",
    playerModeLabel: "Player vs",
  };
};

/* ── Soccer (Top 5) ─────────────────────────────────────────────────────── */

const SOCCER_TEAM_STATS = [
  { match: ["ball possession", "possesion"], label: "Possession %" },
  { match: ["shots total", "total shots", "shots"], label: "Shots" },
  {
    match: [
      "successful dribbles percentage",
      "dribbles percentage",
      "successful dribbles",
      "dribbles",
    ],
    label: "Dribbles %",
  },
  { match: ["big chances created", "big chances"], label: "Big Chances" },
  { match: ["duels won"], label: "Duels Won" },
  { match: ["passes total", "total passes", "passes"], label: "Passes" },
  { match: ["touches"], label: "Touches" },
  { match: ["corners", "corner kicks"], label: "Corners" },
  { match: ["yellowcards", "yellow cards"], label: "Yellow" },
];

// Soccer player stat pool, in display priority order. The card shows the first
// six stats a player actually recorded, so attackers surface goals/assists/shots
// while defenders and midfielders surface tackles/clearances/touches — the
// selection is driven purely by which stats exist, never by position.
const SOCCER_PLAYER_STAT_POOL = [
  { match: ["rating"], label: "RTG" },
  { match: ["goals", "goal"], label: "GLS" },
  { match: ["assists", "assist"], label: "AST" },
  // Attacking
  { match: ["shots on target", "shot on target"], label: "SOT" },
  { match: ["shots total", "shots", "shots on"], label: "SHT" },
  { match: ["big chances missed"], label: "BCM" },
  { match: ["chances created"], label: "CHC" },
  // Possession / passing
  { match: ["saves", "goalkeeper saves"], label: "SAV" },
  { match: ["touches"], label: "TCH" },
  { match: ["passes total", "total passes", "passes"], label: "PAS" },
  { match: ["key passes"], label: "KP" },
  { match: ["successful dribbles", "dribbles"], label: "DRB" },
  // Defending
  { match: ["tackles", "tackle"], label: "TKL" },
  { match: ["clearances", "clearance"], label: "CLR" },
  // Goalkeeper
  { match: ["goals conceded"], label: "GA" },
  { match: ["yellowcards", "yellowcard"], label: "YC" },
  { match: ["redcards", "redcard"], label: "RC" },
  // Minutes
  { match: ["minutes played", "minutes"], label: "MIN" },
];

// Stats that should always be shown when present, even if the value is 0.
const SOCCER_ALWAYS_STATS = ["RTG", "MIN"];

const normKey = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

// Resolves the best-matching stat value from a list of { name, value } entries.
// Exact matches win, then prefix, then substring — preferring the shortest name
// so "Shots" doesn't resolve to "Shots On Target".
const pickStatValue = (entries, matchers) => {
  const wanted = matchers.map(normKey).filter(Boolean);
  if (wanted.length === 0) return null;
  const scored = [];
  for (const entry of entries) {
    const k = normKey(entry?.name);
    if (!k) continue;
    for (let i = 0; i < wanted.length; i += 1) {
      const w = wanted[i];
      if (k === w) scored.push({ entry, score: i, len: k.length });
      else if (k.startsWith(w))
        scored.push({ entry, score: 100 + i, len: k.length });
      else if (k.includes(w))
        scored.push({ entry, score: 200 + i, len: k.length });
    }
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => a.score - b.score || a.len - b.len);
  return scored[0].entry?.value ?? null;
};

const isZeroish = (v) => {
  if (v == null || v === "") return true;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ""));
  return !Number.isFinite(n) || n === 0;
};

// Builds the 6 stats shown for a soccer player. Always keeps RTG/GLS/AST when
// present, then fills the remaining slots with whatever else the player recorded
// (non-zero stats first) so no slot is wasted on a missing value.
const buildSoccerPlayerStats = (statFor) => {
  const picked = [];
  const used = new Set();
  const add = (entry, value) => {
    if (picked.length >= 6 || used.has(entry.label)) return;
    used.add(entry.label);
    picked.push({ label: entry.label, value: String(value) });
  };

  // Pass 0 — headline stats, shown even when zero.
  for (const entry of SOCCER_PLAYER_STAT_POOL) {
    if (!SOCCER_ALWAYS_STATS.includes(entry.label)) continue;
    const v = statFor(entry.match);
    if (v == null || v === "") continue;
    add(entry, v);
  }

  // Pass 1 — stats the player actually recorded.
  for (const entry of SOCCER_PLAYER_STAT_POOL) {
    if (picked.length >= 6) break;
    if (SOCCER_ALWAYS_STATS.includes(entry.label)) continue;
    const v = statFor(entry.match);
    if (v == null || v === "" || isZeroish(v)) continue;
    add(entry, v);
  }

  // Pass 2 — fill any remaining slots with other available stats (incl. zeros).
  for (const entry of SOCCER_PLAYER_STAT_POOL) {
    if (picked.length >= 6) break;
    if (SOCCER_ALWAYS_STATS.includes(entry.label)) continue;
    const v = statFor(entry.match);
    if (v == null || v === "") continue;
    add(entry, v);
  }

  return picked;
};

const buildSoccerShareModel = ({
  fixture,
  home,
  away,
  homeColor,
  awayColor,
  homeScore,
  awayScore,
  statusInfo,
  colors,
}) => {
  if (!fixture || !home || !away) return null;

  const stateCode = String(fixture?.state?.state || "").toUpperCase();
  const isFinished = ["FT", "AET", "PEN", "AP", "FINISHED"].includes(stateCode);
  const homeWinner = isFinished ? num(homeScore) > num(awayScore) : null;
  const awayWinner = isFinished ? num(awayScore) > num(homeScore) : null;

  const scoreByDesc = (desc, participant) =>
    fixture?.scores?.find(
      (s) =>
        s?.description === desc && s?.score?.participant === participant,
    )?.score?.goals;

  const h1 = scoreByDesc("1ST_HALF", "home");
  const a1 = scoreByDesc("1ST_HALF", "away");
  const h2 = scoreByDesc("2ND_HALF_ONLY", "home");
  const a2 = scoreByDesc("2ND_HALF_ONLY", "away");

  const hasHalves = h1 != null || a1 != null || h2 != null || a2 != null;
  // Card order is home-first (matching the Top5 banner), so the "away" slot in
  // the model carries the home team's numbers and vice versa.
  const linescore = hasHalves
    ? {
        labels: ["1H", "2H"],
        away: [h1 ?? "-", h2 ?? "-"],
        home: [a1 ?? "-", a2 ?? "-"],
        awayAbbr: home?.short_code || home?.name?.slice(0, 3)?.toUpperCase() || "HME",
        homeAbbr: away?.short_code || away?.name?.slice(0, 3)?.toUpperCase() || "AWY",
        totalLabels: ["T"],
        totals: { away: [homeScore ?? "-"], home: [awayScore ?? "-"] },
      }
    : null;

  // team stats
  const statsRows = fixture?.statistics ?? [];
  const findStat = (participantId, matchers) => {
    const rows = statsRows.filter(
      (r) => String(r?.participant_id) === String(participantId),
    );
    return pickStatValue(
      rows.map((r) => ({ name: r?.type?.name, value: r?.data?.value })),
      matchers,
    );
  };

  const teamStats = SOCCER_TEAM_STATS.map(({ match, label }) => {
    const a = findStat(away?.id, match);
    const h = findStat(home?.id, match);
    if (a == null && h == null) return null;
    // Home-first ordering: the model's "away" slot is the home team.
    return {
      label,
      away: h != null ? String(h) : "-",
      home: a != null ? String(a) : "-",
      awayNum: num(h),
      homeNum: num(a),
    };
  }).filter(Boolean);

  // players
  const lineups = fixture?.lineups ?? [];
  const buildSide = (teamId) => {
    const isHome = String(teamId) === String(home?.id);
    const teamAbbr = isHome
      ? home?.short_code || ""
      : away?.short_code || "";
    const teamName = isHome ? home?.name || "" : away?.name || "";
    const teamLogo = isHome
      ? home?.image_path || null
      : away?.image_path || null;
    const rows = lineups.filter((l) => String(l?.team_id) === String(teamId));
    return rows
      .map((l) => {
        const player = l?.player ?? {};
        const details = l?.details ?? [];
        const statEntries = details.map((x) => ({
          name: x?.type?.name,
          value: x?.data?.value,
        }));
        const statFor = (matchers) => pickStatValue(statEntries, matchers);
        const rating = parseFloat(statFor(["rating"]));
        const name =
          player?.name ||
          [player?.firstname, player?.lastname].filter(Boolean).join(" ") ||
          "";
        return {
          id: l?.player_id ?? player?.id,
          name,
          shortName: shortNameOf(name),
          headshot:
            player?.image_path && !String(player.image_path).includes("placeholder")
              ? player.image_path
              : null,
          jersey: l?.jersey_number ?? player?.jersey_number ?? null,
          position: positionAbbr(
            l?.detailedposition?.name || l?.position?.name,
          ),
          teamAbbr,
          teamName,
          teamLogo,
          rating: Number.isFinite(rating) ? rating : -1,
          stats: buildSoccerPlayerStats(statFor),
        };
      })
      .filter((p) => p.id != null)
      .sort((a, b) => b.rating - a.rating);
  };

  const awayPlayers = buildSide(away?.id);
  const homePlayers = buildSide(home?.id);

  return {
    key: `soccer-${fixture?.id || ""}`,
    sport: "soccer",
    header: {
      topText: [fixture?.venue?.name, fixture?.league?.name]
        .filter(Boolean)
        .join(" · "),
      // The Top5 screen renders times via parseUtcForDisplay (+4h), so mirror it.
      dateTime: formatDateTime(fixture?.starting_at, 4),
      statusMain: statusInfo?.line1 || "",
      statusSub: statusInfo?.line2 || "",
      // The Top5 game-details banner shows HOME on the left and AWAY on the
      // right, so the card follows the same order.
      away: {
        abbr: home?.short_code || home?.name?.slice(0, 3)?.toUpperCase() || "",
        name: home?.name || home?.short_code || "",
        logo: home?.image_path || null,
        score: homeScore ?? "-",
        record: "",
        winner: homeWinner,
      },
      home: {
        abbr: away?.short_code || away?.name?.slice(0, 3)?.toUpperCase() || "",
        name: away?.name || away?.short_code || "",
        logo: away?.image_path || null,
        score: awayScore ?? "-",
        record: "",
        winner: awayWinner,
      },
      awayColor: homeColor || colors?.secondary || "#666",
      homeColor: awayColor || colors?.primary || "#333",
    },
    linescore,
    teamStats,
    players: { away: homePlayers, home: awayPlayers },
    teamStatsLabel: "Team Stats",
    playerModeLabel: "Best Player",
    // Soccer shows a single "Best Player" — no player pickers.
    lockPlayers: true,
  };
};

export {
  buildBasketballShareModel,
  buildNflShareModel,
  buildNhlShareModel,
  buildMlbShareModel,
  buildSoccerShareModel,
};
