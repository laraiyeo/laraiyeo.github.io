/**
 * world.js
 *
 * The wider football world around the manager's league: every division in
 * `worldLeagues.js` keeps a compact roster (name, colours, strength) and a
 * live table. Other leagues are simulated round by round as the career
 * weeks pass (score model driven by team strength), and at the end of the
 * season clubs are promoted/relegated between neighbouring divisions.
 *
 * The manager's own league is NOT simulated here – it is the fully played
 * league in `state.teams` / `state.league`; the world only mirrors it.
 */
import { LEAGUE_CUP_RULES } from "../data/cupRules";
import { ALL_TIERS, TIER_BY_KEY, RESERVE_CLUBS, isSecondTeam, countryTiers, tierInEdition, fictionalLeagueName, fictionalLeagueShort } from "../data/worldLeagues";
import { poolFor } from "../data/namePools";
import { compareStandings } from "./standings";
import { uniqueTeamName, fakeShortName, hashStr } from "./fictional";
import { seeded, simulateScore, simulatePens, doubleRoundRobin } from "./sim";
import { buildEurope, advanceEurope, buildNationsCups, advanceNationsCups, euroDestinations, cupAdjustedDestinations, nationCupName } from "./competitions";
import { rulesFor, RULES_VERSION } from "../data/leagueRules";
import { fieldSize, simulateTree, projectedTree, simulateTreeTie } from "./playoffTree";
import { seasonFormat, splitRounds } from "./leagueFormat";
import { activeEdition } from "./edition";
import { buildSuperCups, advanceSuperCups, superCupRecord, cupFinalists } from "./superCups";

export { seeded, simulateScore, doubleRoundRobin };

// ── Tier rosters ─────────────────────────────────────────────────────────────
const abbr = (name) => {
  const words = String(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z ]/g, " ")
    .split(" ")
    .filter((w) => w.length > 2 && !/^(FC|CF|CD|SD|AD|UD|SC|AC|US|AS|ASD|LB|SM|EC|Club|Real)$/i.test(w));
  const base = (words[0] || name).toUpperCase();
  return words.length >= 2 && words[0].length < 5 ? (words[0][0] + words[1].slice(0, 2)).toUpperCase() : base.slice(0, 3);
};

export const generatedTeamId = (tierKey, i) => `g_${tierKey}_${i}`;

/**
 * Database-shaped team rows for one division (DB clubs + generated clubs),
 * capped to the division size, strongest first.
 */
export function resolveTierRows(tier, dbTeams) {
  const base = typeof tier === "string" ? TIER_BY_KEY[tier] : tier;
  if (!base) return [];
  const t = tierInEdition(base, activeEdition());
  if (!t) return [];
  const byId = new Map((dbTeams || []).map((r) => [String(r.team_id), r]));
  const exclude = new Set((t.exclude || []).map(String));
  let rows = [];
  if (t.ids) rows = t.ids.map((id) => byId.get(String(id))).filter(Boolean);
  if (t.db) rows = rows.concat((dbTeams || []).filter((r) => t.db.includes(Number(r.league_id)) && !exclude.has(String(r.team_id))));
  for (const id of t.include || []) {
    const r = byId.get(String(id));
    if (r && !rows.some((x) => String(x.team_id) === String(id))) rows.push(r);
  }
  rows = rows.map((r) => {
    const rename = t.rename?.[r.team_id];
    return {
      ...r,
      team_id: r.team_id,
      team_name: rename || r.team_name,
      display_name: rename || r.display_name || r.team_name,
      short_name: rename ? abbr(rename) : r.short_name,
      league_id: t.key,
      league_name: t.name,
    };
  });
  const seen = new Set();
  rows = rows.filter((r) => !seen.has(String(r.team_id)) && seen.add(String(r.team_id)));
  rows.sort((a, b) => (b.avg_overall || 0) - (a.avg_overall || 0));
  const gen = (t.generated || []).map((g, i) => ({
    team_id: generatedTeamId(t.key, i),
    team_name: g.name,
    display_name: g.name,
    short_name: g.short || abbr(g.name),
    symbolic_name: g.short || "",
    team_color: g.color || "#3A6EA5",
    team_away_color: g.away || "#FFFFFF",
    team_logo_url: g.logo || "",
    league_id: t.key,
    league_name: t.name,
    avg_overall: g.rating,
    player_count: 25,
    generated: true,
    ...(g.reserve ? { reserve: true } : {}),
    nationality: t.nationality,
  }));
  const room = Math.max(0, (t.size || 20) - rows.length);
  rows = rows.slice(0, t.size || 20).concat(gen.slice(0, room));
  return rows.sort((a, b) => (b.avg_overall || 0) - (a.avg_overall || 0));
}

// ── Generated squads ─────────────────────────────────────────────────────────
const SQUAD_SHAPE = [
  ["GK", "GK"], ["GK", "GK"], ["GK", "GK"],
  ["DEF", "CB"], ["DEF", "CB"], ["DEF", "CB"], ["DEF", "CB"], ["DEF", "LB"], ["DEF", "RB"], ["DEF", "LB, LWB"], ["DEF", "RB, RWB"],
  ["MID", "CDM, CM"], ["MID", "CDM"], ["MID", "CM"], ["MID", "CM, CAM"], ["MID", "CAM"], ["MID", "LM, LW"], ["MID", "RM, RW"], ["MID", "CM"],
  ["FWD", "ST"], ["FWD", "ST"], ["FWD", "ST, CF"], ["FWD", "LW, LM"], ["FWD", "RW, RM"], ["FWD", "ST"],
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * 25 database-shaped player rows for a club the database doesn't cover.
 * Deterministic per club id, so a club keeps the same players.
 */
export function generatedSquadRows(team, nationality) {
  const r = seeded(hashStr(`squad|${team.team_id}`));
  const pool = poolFor(nationality || team.nationality);
  const avg = Number(team.avg_overall) || 62;
  const used = new Set();
  const idBase = 9000000 + (hashStr(String(team.team_id)) % 800000) * 32;
  return SQUAD_SHAPE.map(([pos, roles], i) => {
    let name;
    for (let tries = 0; tries < 8; tries++) {
      const f = pool.first[Math.floor(r() * pool.first.length)];
      const l = pool.last[Math.floor(r() * pool.last.length)];
      name = `${f[0]}. ${l}`;
      if (!used.has(name)) break;
    }
    used.add(name);
    const starter = i % 3 !== 2;
    const ovr = Math.round(clamp(avg + (starter ? 1.5 : -2.5) + (r() - 0.5) * 7, 45, 88));
    const age = 18 + Math.floor(r() * 16);
    const st = (bias) => Math.round(clamp(ovr + bias + (r() - 0.5) * 12, 25, 95));
    const isGk = pos === "GK";
    const attrs = {
      pace: st(isGk ? -15 : pos === "FWD" ? 5 : 0),
      shooting: st(isGk ? -35 : pos === "FWD" ? 4 : pos === "DEF" ? -18 : -3),
      passing: st(isGk ? -20 : pos === "MID" ? 4 : -4),
      dribbling: st(isGk ? -25 : pos === "DEF" ? -10 : 3),
      defending: st(isGk ? -30 : pos === "DEF" ? 6 : pos === "FWD" ? -28 : -6),
      physic: st(pos === "DEF" ? 4 : 0),
    };
    const value = Math.round(Math.pow(1.2, ovr - 50) * 120000 * (age < 24 ? 1.4 : age > 30 ? 0.6 : 1));
    return {
      player_id: idBase + i,
      short_name: name,
      long_name: name.replace(/^.\. /, `${pool.first[Math.floor(r() * pool.first.length)]} `),
      position: pos,
      original_positions: roles,
      overall: ovr,
      potential: Math.min(92, ovr + Math.max(0, Math.round((26 - age) * 1.2 + r() * 4))),
      age,
      ...attrs,
      value_eur: value,
      wage_eur: Math.round(value / 260),
      team_id: team.team_id,
      team_name: team.display_name || team.team_name,
      league_id: team.league_id,
      league_name: team.league_name,
      nationality: r() < 0.8 ? nationality || team.nationality || "" : ["Brazil", "France", "Nigeria", "Argentina", "Portugal", "Morocco"][Math.floor(r() * 6)],
      preferred_foot: r() < 0.75 ? "Right" : "Left",
      height_cm: Math.round((isGk ? 188 : pos === "DEF" ? 184 : 178) + (r() - 0.5) * 12),
      weight_kg: Math.round(70 + r() * 16),
      skill_moves: 1 + Math.floor(r() * 4),
      weak_foot: 2 + Math.floor(r() * 3),
      international_reputation: ovr >= 75 ? 2 : 1,
      work_rate: "Medium/Medium",
      player_face_url: "",
      jersey_number: i + 1,
      goalkeeping_diving: isGk ? st(2) : 10,
      goalkeeping_handling: isGk ? st(0) : 10,
      goalkeeping_kicking: isGk ? st(-4) : 10,
      goalkeeping_positioning: isGk ? st(0) : 10,
      goalkeeping_reflexes: isGk ? st(3) : 10,
    };
  });
}

// ── Fixtures for simulated leagues ───────────────────────────────────────────
export const totalRounds = (n) => 2 * ((n % 2 ? n + 1 : n) - 1);

/** Rounds in a league's season: its own format's (leagueFormat.js), else a double round robin. */
export const leagueRounds = (league) => league?.rounds || (Array.isArray(league?.fx) ? league.fx.length : totalRounds((league?.teams || []).length));

/**
 * Double round robin: [homeIdx, awayIdx] pairs of round r. Balanced
 * home/away (never more than two in a row) — see sim.doubleRoundRobin.
 */
export function roundPairs(n, r) {
  const rounds = doubleRoundRobin(n);
  return rounds[r % rounds.length] || [];
}

/** The pre-2.0 pairing, kept so leagues already part-way through a season stay consistent. */
function legacyRoundPairs(n, r) {
  const m = n % 2 ? n + 1 : n;
  const half = m - 1;
  const rr = r % half;
  const order = [0];
  for (let k = 1; k < m; k++) order.push(1 + ((k - 1 + rr) % half));
  const out = [];
  for (let i = 0; i < m / 2; i++) {
    let a = order[i];
    let b = order[m - 1 - i];
    if ((i === 0 && rr % 2 === 1) || (i > 0 && i % 2 === 1)) [a, b] = [b, a];
    if (r >= half) [a, b] = [b, a];
    if (a < n && b < n) out.push([a, b]);
  }
  return out;
}

/**
 * The [homeIdx, awayIdx] pairs a league plays in round r (its own pairing
 * scheme). A league the manager left mid-season keeps the fixture order it
 * was playing (`fx`, foreignJob.js).
 */
export const leaguePairs = (league, r) => (Array.isArray(league?.fx) ? league.fx[r] || [] : (league?.rr === 2 ? roundPairs : legacyRoundPairs)((league?.teams || []).length, r));

/** A result already decided for match i of round r (the manager's former league: its real results). */
export const fixedResult = (league, r, i) => league?.res?.[`${r}|${i}`] || null;

/** The seed of match i of round r (playRound; worldSim replays with it). */
export const worldMatchSeed = (season, key, round, i) => hashStr(`${season}|${key}|${round}|${i}`);

const emptyRow = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: "" });

/** The split is due: the table's halves are fixed and the last rounds drawn. */
function drawSplit(league) {
  const ids = league.teams;
  const rows = ids.map((id) => ({ id, ...(league.table[id] || emptyRow()) })).sort(compareStandings);
  const index = new Map(ids.map((id, i) => [id, i]));
  const met = new Map();
  league.fx.slice(0, league.splitAt).flat().forEach(([h, a]) => met.set(`${h}|${a}`, (met.get(`${h}|${a}`) || 0) + 1));
  const more = splitRounds(rows.map((r) => index.get(r.id)), (h, a) => met.get(`${h}|${a}`) || 0, (league.rounds || 0) - league.splitAt);
  const top = new Set(rows.slice(0, rows.length / 2).map((r) => r.id));
  return {
    ...league,
    fx: [...league.fx.slice(0, league.splitAt), ...more],
    table: Object.fromEntries(ids.map((id) => [id, { ...(league.table[id] || emptyRow()), split: top.has(id) ? 0 : 1 }])),
  };
}

function playRound(league0, teams, season) {
  let league = league0;
  if (league.splitAt && league.played === league.splitAt && league.teams.length && league.table[league.teams[0]]?.split == null) league = drawSplit(league);
  const round = league.played;
  const results = [];
  const table = { ...league.table };
  leaguePairs(league, round).forEach(([hi, ai], i) => {
    const h = league.teams[hi];
    const a = league.teams[ai];
    const r = seeded(worldMatchSeed(season, league.key, round, i));
    const [hg, ag] = fixedResult(league, round, i) || simulateScore(teams[h]?.rating, teams[a]?.rating, r);
    results.push({ h, a, hg, ag });
    const upd = (id, gf, ga) => {
      const row = { ...(table[id] || emptyRow()) };
      row.p++;
      row.gf += gf;
      row.ga += ga;
      const res = gf > ga ? "W" : gf === ga ? "D" : "L";
      if (res === "W") {
        row.w++;
        row.pts += 3;
      } else if (res === "D") {
        row.d++;
        row.pts += 1;
      } else row.l++;
      row.form = (row.form + res).slice(-5);
      table[id] = row;
    };
    upd(h, hg, ag);
    upd(a, ag, hg);
  });
  return { ...league, table, played: round + 1, results };
}

/**
 * A simulated league's rounds played again from the start, up to `upto`:
 * { rounds: [[{ h, a, hg, ag }]], table } (deterministic: the same seeds).
 */
export function replayLeague(league, teams, season, upto = league?.played || 0) {
  let l = { ...league, played: 0, results: [], table: Object.fromEntries((league?.teams || []).map((id) => [id, emptyRow()])) };
  const rounds = [];
  const max = Math.min(upto, leagueRounds(league));
  while (l.played < max) {
    l = playRound(l, teams, season);
    rounds.push(l.results);
  }
  return { rounds, table: l.table };
}

/** Bring a simulated league up to `targetRound` rounds played. */
export function simulateLeagueTo(league, teams, targetRound, season) {
  let l = league;
  const max = leagueRounds(l);
  const target = Math.min(max, targetRound);
  while (l.played < target) l = playRound(l, teams, season);
  return l;
}

// ── Tables ───────────────────────────────────────────────────────────────────
// The one table order (utils/standings.js), shared with the Home tab's mini table
const sortRows = (rows) => rows.sort(compareStandings);

/** The user's league table (from the real league) in world-row form. */
export function userLeagueRows(state) {
  return sortRows(
    (state.league || []).map((e) => ({
      id: e.teamId,
      name: e.name,
      p: e.played || 0,
      w: e.won || 0,
      d: e.drawn || 0,
      l: e.lost || 0,
      gf: e.goalsFor || 0,
      ga: e.goalsAgainst || 0,
      pts: e.points || 0,
      ...(e.split != null ? { split: e.split } : {}),
    })),
  );
}

/** Sorted standings for any league key (user league included). */
export function leagueTable(state, key) {
  const world = state.world;
  if (!world) return [];
  if (key === world.userLeague) return userLeagueRows(state);
  const lg = world.leagues[key];
  if (!lg) return [];
  return sortRows(lg.teams.map((id) => ({ id, name: world.teams[id]?.name || id, ...(lg.table[id] || emptyRow()) })));
}

// ── Building the world ───────────────────────────────────────────────────────
function compactTeam(row, tier, realNames, taken) {
  const realName = row.display_name || row.team_name;
  // Unlicensed: "<place> <colour>" names, unique across the whole world
  const name = realNames ? realName : uniqueTeamName(realName, row.team_color, row.team_away_color, taken);
  return {
    id: String(row.team_id),
    name,
    short: realNames ? row.short_name || abbr(realName) : fakeShortName(name, row.short_name || abbr(realName)) || abbr(name),
    color: row.team_color || "#3A6EA5",
    away: row.team_away_color || "#FFFFFF",
    logo: realNames ? row.team_logo_url || "" : "",
    rating: Math.round(((Number(row.avg_overall) || 62) + 1.5) * 10) / 10,
    dbId: row.generated ? null : Number(row.team_id),
    generated: !!row.generated,
    nationality: row.nationality || tier.nationality,
    ...(row.reserve || RESERVE_CLUBS.has(String(row.team_id)) ? { reserve: true } : {}),
  };
}

/** Strength of a full team: average of its best 16 players. */
export function squadRating(team) {
  const top = [...(team.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
  return top.length ? Math.round((top.reduce((s, p) => s + p.overall, 0) / top.length) * 10) / 10 : 62;
}

function newLeague(key, ids, world = null) {
  const fmt = world ? seasonFormat(rulesFor(world, key), ids.map((id) => world.teams?.[id]?.dbId ?? id)) : null;
  return {
    key,
    teams: ids,
    table: Object.fromEntries(ids.map((id) => [id, emptyRow()])),
    played: 0,
    results: [],
    rr: 2,
    // A format of its own (leagueFormat.js): the rounds, how many there are, where the table splits
    ...(fmt ? { fx: fmt.fx, rounds: fmt.rounds, ...(fmt.splitAt ? { splitAt: fmt.splitAt } : {}) } : {}),
  };
}

/** Find the division that best matches a list of team ids. */
export function findTierForTeams(teamIds, dbTeams) {
  const ids = new Set(teamIds.map(String));
  let best = null;
  for (const t of ALL_TIERS) {
    const rows = resolveTierRows(t, dbTeams);
    const hits = rows.filter((r) => ids.has(String(r.team_id))).length;
    if (hits && (!best || hits > best.hits)) best = { tier: t, hits };
  }
  return best && best.hits >= Math.min(ids.size, 4) ? best.tier : null;
}

/**
 * @param dbTeams    every DB team row
 * @param userTeams  the manager's league (full team objects)
 * @param userTier   world tier key of that league (or a custom tier object)
 */
export function buildWorld({ dbTeams, userTeams, userTier, realNames, season = 1, leagueData }) {
  const teams = {};
  const leagues = {};
  const meta = {};
  const userIds = new Set(userTeams.map((t) => String(t.id)));
  const taken = new Set(userTeams.map((t) => t.name));
  const edition = activeEdition();
  const tiers = ALL_TIERS.filter((t) => tierInEdition(t, edition));
  let userKey = typeof userTier === "string" ? userTier : null;
  if (!userKey || !TIER_BY_KEY[userKey]) {
    userKey = `X_${leagueData?.leagueId || "custom"}`;
    tiers.push({
      key: userKey,
      name: leagueData?.leagueName || "League",
      short: leagueData?.leagueShortName || "",
      country: leagueData?.country || "World",
      nationality: leagueData?.country || "",
      flag: "\u{1F30D}",
      level: 1,
      lowest: true,
      custom: true,
    });
  }
  for (const t of tiers) {
    const fakeLeague = !realNames && !t.custom;
    meta[t.key] = {
      key: t.key,
      name: fakeLeague ? fictionalLeagueName(t) : t.name,
      short: fakeLeague ? fictionalLeagueShort(t) : t.short,
      country: t.country,
      flag: t.flag,
      level: t.level,
      // (the lowest division this world has: some are only in the newer database)
      lowest: t.custom || !tiers.some((x) => x.country === t.country && x.level === t.level + 1),
      custom: !!t.custom,
    };
    let ids;
    if (t.key === userKey) {
      ids = userTeams.map((x) => String(x.id));
      userTeams.forEach((x) => {
        teams[String(x.id)] = {
          id: String(x.id),
          name: x.name,
          short: x.shortName || abbr(x.name),
          color: x.teamColor || "#3A6EA5",
          away: x.teamAwayColor || "#FFFFFF",
          logo: x.teamLogoUrl || "",
          rating: squadRating(x),
          // A custom club sits on the id of the club it replaced: never reload that club's database squad for it
          dbId: !x.isCustom && /^\d+$/.test(String(x.id)) ? Number(x.id) : null,
          ...(x.isCustom ? { custom: true } : {}),
          generated: !!x.isCustom || !/^\d+$/.test(String(x.id)),
          nationality: t.nationality,
        };
      });
    } else {
      const rows = resolveTierRows(t, dbTeams).filter((r) => !userIds.has(String(r.team_id)));
      rows.forEach((r) => (teams[String(r.team_id)] = compactTeam(r, t, realNames, taken)));
      ids = rows.map((r) => String(r.team_id));
    }
    leagues[t.key] = ids;
  }
  const rules = { rules: RULES_VERSION, meta, teams };
  for (const key of Object.keys(leagues)) leagues[key] = newLeague(key, leagues[key], rules);
  const world = { season, rules: RULES_VERSION, userLeague: userKey, realNames: !!realNames, teams, leagues, meta, history: [] };
  return withCompetitions(world, { dbTeams, userDest: leagueData?.destinations });
}

/** Divisions of this edition's world a save doesn't have yet (the rest of FC 27's leagues came later). */
export const missingTiers = (world, edition = activeEdition()) =>
  !world?.leagues || edition < 27 ? [] : ALL_TIERS.filter((t) => t.level === 1 && t.lowest && tierInEdition(t, edition) && !world.leagues[t.key] && !Object.values(world.meta || {}).some((m) => m.country === t.country));

/**
 * A running career gets the leagues its world is missing: the clubs and their
 * season so far. They enter their cups and Europe from next season on.
 */
export function extendWorld(world, dbTeams, week, seasonLength, own = []) {
  const add = missingTiers(world);
  if (!add.length || !dbTeams?.length) return world;
  const teams = { ...world.teams };
  const meta = { ...world.meta };
  const leagues = { ...world.leagues };
  const realNames = world.realNames !== false;
  const placed = new Set([...own.map(String), ...Object.values(leagues).flatMap((l) => l.teams.map(String))]);
  const taken = new Set(Object.values(teams).map((t) => t.name));
  for (const t of add) {
    const ids = [];
    for (const r of resolveTierRows(t, dbTeams)) {
      const id = String(r.team_id);
      if (placed.has(id)) continue;
      // (already known from Europe: keeps its name and strength)
      const { euroFill, ...known } = teams[id] || {};
      teams[id] = euroFill ? { ...known, nationality: t.nationality } : compactTeam(r, t, realNames, taken);
      ids.push(id);
    }
    if (ids.length < 4) continue;
    meta[t.key] = { key: t.key, name: realNames ? t.name : fictionalLeagueName(t), short: realNames ? t.short : fictionalLeagueShort(t), country: t.country, flag: t.flag, level: t.level, lowest: true, custom: false };
    const lg = newLeague(t.key, ids, { ...world, meta, teams });
    leagues[t.key] = simulateLeagueTo(lg, teams, Math.floor((week * leagueRounds(lg)) / Math.max(1, seasonLength)), world.season);
  }
  return { ...world, teams, meta, leagues };
}

const ratingOrder = (world, key) => [...(world.leagues[key]?.teams || [])].sort((a, b) => (world.teams[b]?.rating || 0) - (world.teams[a]?.rating || 0));

/**
 * Attach this season's European competitions and other nations' cups.
 * @param tables  finishing order of each top division (defaults to strength order)
 */
export function withCompetitions(world, { tables, userDest, dbTeams, destOverride } = {}) {
  try {
    const order =
      tables ||
      Object.fromEntries(
        Object.keys(world.leagues)
          .filter((k) => world.meta?.[k]?.level === 1)
          .map((k) => [k, ratingOrder(world, k)]),
      );
    const destOf = (key, n) => destOverride?.[key] || tierDestinations(key, key === world.userLeague ? userDest : [], n, world);
    // Last season's domestic cup winners earn a Europa League place (competitions.applyCupPlace)
    const last = world.history?.[0];
    const cupWinners = last && Number(last.season) === Number(world.season) - 1 ? last.cups || {} : {};
    const { europe, teams } = buildEurope(world, { tables: order, destOf, dbTeams, realNames: world.realNames !== false, cupWinners, leagueCupWinners: last && cupWinners === last.cups ? last.leagueCups || {} : {} });
    const w = { ...world, teams, europe };
    // Super cups between last season's winners (superCups.js), then the cups (Spain's super cup clubs come in late)
    const withSupers = { ...w, superCups: buildSuperCups(w) };
    return { ...withSupers, cups: buildNationsCups(withSupers, world.meta?.[world.userLeague]?.country) };
  } catch (e) {
    console.warn("Competitions build failed:", e);
    return world;
  }
}

function advanceCompetitions(world, frac) {
  let w = world;
  if (!w.europe || w.europe.season !== w.season || !w.cups || w.cups.season !== w.season) w = withCompetitions(w);
  // Saves from before the super cups: this season's are built on the fly
  if (!w.superCups || w.superCups.season !== w.season) w = { ...w, superCups: buildSuperCups(w) };
  try {
    const europe = advanceEurope(w.europe, w.teams, frac);
    const cups = advanceNationsCups(w.cups, w.teams, frac);
    const superCups = advanceSuperCups(w.superCups, w.teams, frac);
    if (europe !== w.europe || cups !== w.cups || superCups !== w.superCups) w = { ...w, europe, cups, superCups };
  } catch (e) {
    console.warn("Competitions update failed:", e);
  }
  return w;
}

/** Rounds every simulated league should have played after `week` of `seasonLength`. */
export function advanceWorld(world, week, seasonLength) {
  if (!world) return world;
  const leagues = { ...world.leagues };
  for (const key of Object.keys(leagues)) {
    if (key === world.userLeague) continue;
    const lg = leagues[key];
    const target = Math.floor((week * leagueRounds(lg)) / Math.max(1, seasonLength));
    if (target > lg.played) leagues[key] = simulateLeagueTo(lg, world.teams, target, world.season);
  }
  return advanceCompetitions({ ...world, leagues }, Math.min(1, Math.max(0, week / Math.max(1, seasonLength))));
}

const finishAll = (world) => {
  const leagues = { ...world.leagues };
  for (const key of Object.keys(leagues)) {
    if (key === world.userLeague) continue;
    leagues[key] = simulateLeagueTo(leagues[key], world.teams, leagueRounds(leagues[key]), world.season);
  }
  return advanceCompetitions({ ...world, leagues }, 1);
};

// ── Promotion, relegation and title play-offs (data/leagueRules.js) ─────────
/** The rules a division of this save is played under. */
export const leagueRules = (state, key) => rulesFor(state?.world, key);

/** Its promotion (or title) play-offs, or null. */
export const playoffSpec = (state, key) => {
  const r = leagueRules(state, key);
  return r.po || r.title || null;
};

/** The manager's club when its ground failed the inspection for the level above. */
export function gradingFailedClub(state, key) {
  return key === state.world?.userLeague && state.grading?.season === state.currentSeason && state.grading?.passedUp === false ? String(state.playerTeam) : null;
}

/** Clubs that can't leave this division upwards: a failed ground, reserve sides below the top flight. */
export function barredFrom(state, key) {
  const failed = gradingFailedClub(state, key);
  // (Germany keeps its second teams out of the second division as well)
  const top = state.world?.meta?.[key]?.level === 2 || key === "GER3";
  // The manager's own club is never barred: running a second team would be a dead end
  const founded = (id) => id === String(state.playerTeam) || state.world.teams?.[id]?.custom || (state.teams || []).some((t) => t.isCustom && String(t.id) === id);
  const reserves = top ? (state.world?.leagues?.[key]?.teams || []).map(String).filter((id) => !founded(id) && (state.world.teams?.[id]?.reserve || RESERVE_CLUBS.has(id) || isSecondTeam(id, activeEdition()))) : [];
  return failed ? [failed, ...reserves] : reserves;
}

/**
 * Automatic promotion places and play-off seeds, skipping the clubs that can't
 * go up (`barred`: one id or a list). `challenger`: the club that goes straight into the play-off against
 * one from the division above (Germany's third place).
 */
export function promotionPlaces(rows, barred = null, rules = {}) {
  const out = new Set([].concat(barred || []).map(String));
  const eligible = rows.map((r) => String(r.id)).filter((id) => !out.has(id));
  const auto = eligible.slice(0, rules.auto || 0);
  const spec = rules.po;
  const seeds = spec && eligible.length >= spec.to ? eligible.slice(spec.from - 1, spec.to) : [];
  return { auto, seeds, challenger: rules.challenger ? eligible[rules.challenger - 1] || null : null };
}

/** Every league game of the manager's season is played (the ones after a split included). */
export const leagueOver = (state) => {
  const ms = (state.matches || []).filter((m) => !m.isCup && !m.isFriendly);
  const planned = state.leagueFormat?.season === state.currentSeason && state.leagueFormat.splitAt && !state.leagueFormat.splitDone;
  return ms.length > 0 && !planned && ms.every((m) => m.played);
};

const ratingFor = (state) => (id) => state.world?.teams?.[id]?.rating ?? squadRating((state.teams || []).find((t) => String(t.id) === String(id)) || {});

/** The manager's own play-offs of this season (playoffs.js), if they are this division's. */
const playedPlayoff = (state, key) => {
  const po = state.playoff;
  return po?.season === state.currentSeason && po.league === key && Array.isArray(po.stages) ? po : null;
};

/** A tie of the manager's play-offs from its matches, in playoffTree.js shape. */
export function tieFromMatches(state, tie) {
  const ms = (tie.ids || []).map((id) => (state.matches || []).find((m) => m.id === id));
  const h = String(tie.h);
  const legs = ms.map((m) => (m?.played ? (String(m.homeTeam) === h ? [m.homeScore, m.awayScore] : [m.awayScore, m.homeScore]) : null));
  const done = legs.length > 0 && legs.every(Boolean) && ms.length === (tie.legs || 1);
  const got = legs.filter(Boolean);
  const last = ms[ms.length - 1];
  const pens = done && last?.shootout ? (String(last.homeTeam) === h ? [last.shootout.home, last.shootout.away] : [last.shootout.away, last.shootout.home]) : null;
  return {
    h,
    a: String(tie.a),
    hg: got.length ? got.reduce((n, l) => n + l[0], 0) : null,
    ag: got.length ? got.reduce((n, l) => n + l[1], 0) : null,
    pens,
    ...(done && last?.aet ? { aet: true } : {}),
    w: tie.w != null ? String(tie.w) : null,
    legs: (tie.legs || 1) === 2 ? got : null,
    matchId: (ms.find((m) => m && !m.played) || last)?.id,
    played: done && tie.w != null,
  };
}

/**
 * A division's play-offs for the UI and the season rollover:
 * { kind: "promotion" | "title", auto, seeds, stages, winners, winner, status }
 * status: "projected" (season running: the places as they stand), "pending" /
 * "live" (the manager's club is in them, played through the match flow), "done".
 */
export function leaguePlayoff(state, key) {
  const world = state.world;
  const lg = world?.leagues?.[key];
  if (!lg) return null;
  const rules = leagueRules(state, key);
  const spec = rules.po || rules.title;
  if (!spec) return null;
  const kind = rules.po ? "promotion" : "title";
  const rows = leagueTable(state, key);
  let { auto, seeds } = promotionPlaces(rows, kind === "promotion" ? barredFrom(state, key) : null, { auto: rules.auto, po: spec });
  if (seeds.length < fieldSize(spec)) return null;
  const base = { key, kind, spec, name: spec.name || "Play-offs", auto, need: rules.winners || 1 };
  const isUser = key === world.userLeague;
  const po = isUser ? playedPlayoff(state, key) : null;
  if (po && po.kind === kind) {
    const winners = (po.winners || []).map(String);
    return {
      ...base,
      seeds: po.seeds.map(String),
      stages: spec.stages.map((st, i) => ({ name: st.name, legs: st.legs, neutral: !!st.neutral, ties: (po.stages[i]?.ties || []).map((t) => tieFromMatches(state, t)) })),
      winners,
      winner: winners[0] || null,
      status: winners.length ? "done" : "live",
    };
  }
  const complete = isUser ? leagueOver(state) : (lg.played || 0) >= leagueRounds(lg);
  if (!complete || (isUser && seeds.includes(String(state.playerTeam)))) return { ...base, ...projectedTree(spec, seeds), winner: null, status: complete ? "pending" : "projected" };
  const tree = simulateTree(spec, seeds, ratingFor(state), `${world.season}|${key}|playoff`);
  return { ...base, ...tree, winner: tree.winners[0], status: "done" };
}

/** Played out whatever the save says (a rollover while the manager's own play-offs are unfinished). */
function playoffWinners(state, key, po) {
  if (po.winners.length) return po.winners;
  return simulateTree(po.spec, po.seeds, ratingFor(state), `${state.world.season}|${key}|playoff`).winners;
}

/**
 * What the end of the season does between two neighbouring divisions. The
 * tables have to be final.
 * { down, up, auto, po, playout: tie|null, relegation: { tie, upper, lower }|null, failed }
 */
export function boundaryResult(state, upper, lower) {
  const world = state.world;
  const ru = leagueRules(state, upper);
  const rl = leagueRules(state, lower);
  const uTable = leagueTable(state, upper).map((r) => String(r.id));
  const lTable = leagueTable(state, lower).map((r) => String(r.id));
  const failed = gradingFailedClub(state, lower);
  const barred = barredFrom(state, lower);
  const rating = ratingFor(state);
  const down = uTable.slice(uTable.length - (ru.down || 0));
  const { auto, challenger } = promotionPlaces(lTable.map((id) => ({ id })), barred, rl);
  const up = [...auto];
  const po = rl.po ? leaguePlayoff(state, lower) : null;
  const poWinners = po ? playoffWinners(state, lower, po).map(String) : [];
  // The manager's own two-legged fight against the drop (playoffs.js)
  // — only at the boundary it was played over: up from the lower division, or to stay in the upper one
  const mine = playedPlayoff(state, upper) || playedPlayoff(state, lower);
  const across = mine?.relegation && mine.league === (mine.kind === "survival" ? upper : lower);
  let playout = null;
  if (ru.playout) {
    const [h, a] = ru.playout.map((p) => uTable[p - 1]);
    const ours = mine?.kind === "playout" && mine.league === upper ? mine.stages[0]?.ties[0] : null;
    playout = ours?.w != null ? tieFromMatches(state, ours) : simulateTreeTie(h, a, { legs: 2, level: "seed" }, rating, seeded(hashStr(`${world.season}|${upper}|playout`)));
    down.unshift(playout.w === playout.h ? playout.a : playout.h);
  }
  let relegation = null;
  const own = across ? mine.relegation : null;
  const candidate = own ? String(own.a) : poWinners[0] || challenger;
  if (ru.relPo && candidate) {
    const club = own ? String(own.h) : uTable[ru.relPo - 1];
    const tie = own?.w != null ? tieFromMatches(state, own) : simulateTreeTie(club, candidate, { legs: 2 }, rating, seeded(hashStr(`${world.season}|${upper}|relegation`)));
    relegation = { tie, upper: club, lower: candidate };
    if (tie.w === candidate) {
      down.unshift(club);
      up.push(candidate);
    }
  } else up.push(...poWinners);
  // Whatever the rules, as many go up as come down (a failed ground, a short division)
  for (const id of lTable) if (up.length < down.length && !barred.includes(id) && !up.includes(id)) up.push(id);
  while (up.length > down.length) up.pop();
  return { down, up, auto, po, winners: poWinners, playout, relegation, failed };
}

/** The world with every other league, cup and European competition played out. */
export const finishedWorld = (state) => finishAll(state.world);

/**
 * The manager's league at its split: the table order and the rounds each half
 * plays, as club ids.
 */
export function splitUserLeague(state) {
  const rows = userLeagueRows(state);
  const met = new Map();
  (state.matches || []).filter((m) => !m.isCup && !m.isFriendly).forEach((m) => {
    const k = `${m.homeTeam}|${m.awayTeam}`;
    met.set(k, (met.get(k) || 0) + 1);
  });
  const fmt = state.leagueFormat;
  return { rows, rounds: splitRounds(rows.map((r) => String(r.id)), (h, a) => met.get(`${h}|${a}`) || 0, fmt?.splitAt ? fmt.rounds - fmt.splitAt : 0) };
}

/** The last round's result of a play-off for the season's record. */
const lastTie = (tree) => {
  const t = tree?.stages?.[tree.stages.length - 1]?.ties?.[0];
  return t?.played ? { h: t.h, a: t.a, hg: t.hg, ag: t.ag, pens: t.pens || null } : null;
};

/** The champions of a finished division: its title play-offs' winner, else the top of the table. */
export function leagueChampion(state, key) {
  const top = leagueTable(state, key)[0];
  if (!leagueRules(state, key).title) return top ? String(top.id) : null;
  const po = leaguePlayoff(state, key);
  return po?.winner || (po ? null : top ? String(top.id) : null);
}

/**
 * End-of-season promotion/relegation plan (pure + deterministic, so the UI
 * can pre-load incoming squads before dispatching ADVANCE_SEASON).
 */
export function planRollover(state) {
  const world = finishAll(state.world);
  const finished = { ...state, world };
  const tableOf = (key) => leagueTable(finished, key);
  const lists = Object.fromEntries(Object.keys(world.leagues).map((k) => [k, [...world.leagues[k].teams]]));
  const champions = {};
  const moves = [];
  const blocked = [];
  const playoffs = {};
  Object.keys(world.leagues).forEach((k) => {
    if (!world.leagues[k].teams.length) return;
    if (leagueRules(finished, k).title) {
      const po = leaguePlayoff(finished, k);
      if (po) {
        champions[k] = playoffWinners(finished, k, po)[0];
        playoffs[k] = { kind: "title", name: po.name, winner: champions[k], seeds: po.seeds, final: lastTie(po) };
        return;
      }
    }
    const top = tableOf(k)[0];
    if (top) champions[k] = String(top.id);
  });
  const countries = [...new Set(ALL_TIERS.map((t) => t.country))];
  for (const c of countries) {
    const tiers = countryTiers(c);
    for (let i = 0; i < tiers.length - 1; i++) {
      const upper = tiers[i].key;
      const lower = tiers[i + 1].key;
      if (!world.leagues[upper]?.teams.length || !world.leagues[lower]?.teams.length) continue;
      const b = boundaryResult(finished, upper, lower);
      if (b.po) {
        const pw = b.winners;
        playoffs[lower] = { winner: pw[0], winners: pw, seeds: b.po.seeds, final: lastTie(b.po) };
      }
      if (b.relegation) playoffs[`${upper}|${lower}`] = { kind: "relegation", winner: b.relegation.tie.w, final: { h: b.relegation.tie.h, a: b.relegation.tie.a, hg: b.relegation.tie.hg, ag: b.relegation.tie.ag, pens: b.relegation.tie.pens || null } };
      const rl = leagueRules(finished, lower);
      const reach = rl.po ? rl.po.to : rl.challenger || rl.auto || 0;
      if (b.failed && tableOf(lower).slice(0, reach).some((r) => String(r.id) === b.failed)) blocked.push({ league: lower, id: b.failed });
      lists[upper] = lists[upper].filter((id) => !b.down.includes(String(id))).concat(b.up);
      lists[lower] = lists[lower].filter((id) => !b.up.includes(String(id))).concat(b.down);
      moves.push({ from: upper, to: lower, ids: b.down, dir: "down" }, { from: lower, to: upper, ids: b.up, dir: "up" });
    }
  }
  // Finishing order of every top flight → next season's European places
  const finalOrder = {};
  const euroDest = {};
  Object.keys(world.leagues).forEach((k) => {
    if (world.meta?.[k]?.level !== 1) return;
    const rows = tableOf(k);
    finalOrder[k] = rows.map((r) => String(r.id));
    euroDest[k] = tierDestinations(k, k === world.userLeague ? state.leagueData?.destinations : [], rows.length, world);
  });
  const me = String(state.playerTeam);
  const newUserLeague = Object.keys(lists).find((k) => lists[k].includes(me)) || world.userLeague;
  const current = new Set((state.teams || []).map((t) => String(t.id)));
  const incoming = lists[newUserLeague].filter((id) => !current.has(id));
  const outgoing = [...current].filter((id) => !lists[newUserLeague].includes(id));
  const userMove = newUserLeague === world.userLeague ? null : (world.meta[newUserLeague]?.level || 1) < (world.meta[world.userLeague]?.level || 1) ? "promoted" : "relegated";
  // The manager's own domestic cup (cup.js) — the other nations' cups are in world.cups
  const uc = state.cup;
  const userCountry = world.meta?.[world.userLeague]?.country;
  const userCup = uc && uc.season === state.currentSeason && uc.winner != null && userCountry ? { country: userCountry, winner: String(uc.winner), runnerUp: uc.runnerUp != null ? String(uc.runnerUp) : null } : null;
  // The country's second cup earns a Conference League place where the rules say so (cupRules.js)
  const lc = state.leagueCup;
  const leagueCup = lc && lc.season === state.currentSeason && lc.winner != null && LEAGUE_CUP_RULES[userCountry]?.euro ? { country: userCountry, winner: String(lc.winner) } : null;
  return { world, lists, champions, moves, newUserLeague, incoming, outgoing, userMove, blocked, playoffs, finalOrder, euroDest, userCup, leagueCup };
}

/** Apply a rollover plan: new rosters, reset tables, small strength drift. */
export function applyRollover(plan, updatedRatings = {}) {
  const w = plan.world;
  const season = w.season + 1;
  const teams = { ...w.teams };
  for (const [id, t] of Object.entries(teams)) {
    const drift = ((hashStr(`${season}|${id}`) % 100) / 100 - 0.5) * 1.6;
    teams[id] = { ...t, rating: Math.round(((updatedRatings[id] ?? t.rating) + (updatedRatings[id] != null ? 0 : drift)) * 10) / 10 };
  }
  // Promoted clubs strengthen a little, relegated ones lose players
  for (const m of plan.moves) {
    for (const id of m.ids) if (teams[id] && updatedRatings[id] == null) teams[id] = { ...teams[id], rating: Math.round((teams[id].rating + (m.dir === "up" ? 0.8 : -0.8)) * 10) / 10 };
  }
  // (a career from before the real formats plays them from this summer on)
  const rules = { rules: RULES_VERSION, meta: w.meta, teams };
  const leagues = Object.fromEntries(Object.entries(plan.lists).map(([k, ids]) => [k, newLeague(k, ids, rules)]));
  const europe = Object.fromEntries(Object.entries(w.europe?.comps || {}).map(([k, c]) => [k, c.winner || null]));
  const cups = Object.fromEntries(Object.entries(w.cups?.list || {}).map(([k, c]) => [k, c.winner || null]));
  const cupRunnersUp = Object.fromEntries(Object.entries(w.cups?.list || {}).map(([k, c]) => [k, cupFinalists(c).runnerUp]));
  if (plan.userCup) {
    cups[plan.userCup.country] = plan.userCup.winner;
    cupRunnersUp[plan.userCup.country] = plan.userCup.runnerUp;
  }
  // Top of every top flight (super cup entrants and replacements)
  const top = Object.fromEntries(Object.entries(plan.finalOrder || {}).map(([k, ids]) => [k, ids.slice(0, 6)]));
  const history = [
    {
      season: w.season,
      champions: plan.champions,
      moves: plan.moves.filter((m) => m.ids.length),
      playoffs: plan.playoffs || {},
      europe,
      cups,
      cupRunnersUp,
      ...(plan.leagueCup ? { leagueCups: { [plan.leagueCup.country]: plan.leagueCup.winner } } : {}),
      top,
      superCups: superCupRecord(w.superCups),
    },
    ...(w.history || []),
  ].slice(0, 15);
  const next = { ...w, season, rules: RULES_VERSION, teams, leagues, userLeague: plan.newUserLeague, history };
  const dest = plan.euroDest || {};
  return withCompetitions(next, { tables: plan.finalOrder, userDest: null, dbTeams: null, destOverride: dest });
}

/** League-table colours/labels for a division (promotion, play-offs, relegation, Europe). */
export function tierDestinations(key, dbDestinations = [], teamCount = 20, world = null) {
  const t = TIER_BY_KEY[key];
  const w = world || { rules: RULES_VERSION };
  const modern = (w.rules || 0) >= RULES_VERSION;
  const rules = rulesFor(w, key);
  const lowest = world?.meta?.[key] ? !!world.meta[key].lowest : t ? !tierInEdition(countryTiers(t.country)[t.level], activeEdition()) : true;
  const out = [];
  const zone = (name, from, to, color) => out.push({ destination: name, destination_name: name, position_start: from, position_end: to, color });
  if (!t || t.level === 1) {
    const euro = (dbDestinations || []).filter((d) => !/relegat|promot|play-?out/i.test(d.destination_name || d.destination || ""));
    // Careers on the older rules keep the places their database listed
    if (euro.length && !modern) out.push(...euro.map((d) => ({ ...d, destination: d.destination_name || d.destination })));
    else if (t && euroDestinations(t.country, modern)) out.push(...euroDestinations(t.country, modern));
    else if (!t) out.push(...euroDestinations("England", modern));
    else if (rules.title) zone(rules.title.name === "MLS Cup" ? "MLS Cup play-offs" : rules.title.name, rules.title.from, rules.title.to, "#07C98B");
    else zone("Continental Champions Cup", 1, 4, "#F5CB25");
  } else {
    if (rules.auto) zone("Promotion", 1, rules.auto, "#22C55E");
    if (rules.po && teamCount >= rules.po.to + (rules.down || 0)) zone("Play-offs", rules.po.from, rules.po.to, "#3B82F6");
    else if (rules.challenger) zone("Promotion play-off", rules.challenger, rules.challenger, "#3B82F6");
  }
  if (!lowest) {
    if (rules.relPo) zone("Relegation play-off", rules.relPo, rules.relPo, "#FF6B35");
    if (rules.playout) zone("Relegation play-out", rules.playout[0], rules.playout[1], "#FF6B35");
    if (rules.down) zone("Relegation", teamCount - rules.down + 1, teamCount, "#E61034");
  }
  return out;
}

const NTH = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const COUNT = ["no", "one", "two", "three", "four", "five", "six"];

/** One sentence on how the division works: "Top 2 promoted, 3rd–8th play off for one more place. Bottom 3 relegated." */
export function leagueRulesText(state, key, teamCount) {
  const r = leagueRules(state, key);
  const meta = state?.world?.meta?.[key];
  const level = meta?.level || TIER_BY_KEY[key]?.level || 1;
  const parts = [];
  if (r.meetings) parts.push(`Every club meets ${["", "", "twice", "three times", "four times"][r.meetings]}${r.split ? `, then the table splits in two for the last ${r.splitRounds} games` : ""}.`);
  if (r.once) parts.push(key === "USA1" ? "Every club meets once, division rivals twice." : "Every club meets once, the derby is played twice.");
  if (r.title) parts.push(`The top ${r.title.to} play off for the title.`);
  if (level > 1) {
    const auto = r.auto === 1 ? "The champions go up" : `The top ${r.auto} go up`;
    if (r.po) parts.push(`${auto}, ${NTH(r.po.from)}–${NTH(r.po.to)} play off for ${COUNT[r.winners || 1]} more ${(r.winners || 1) === 1 ? "place" : "places"}.`);
    else if (r.challenger) parts.push(`${auto}, ${NTH(r.challenger)} plays off against a club from the division above.`);
    else parts.push(`${auto}.`);
  }
  if (meta?.custom) return parts.join(" ");
  if (meta ? meta.lowest : TIER_BY_KEY[key]?.lowest) parts.push(level === 1 ? "No relegation from this league." : "Lowest division: no relegation.");
  else {
    const bits = [];
    if (r.down) bits.push(`The bottom ${r.down === 1 ? "club goes" : `${r.down} go`} down`);
    if (r.relPo) bits.push(`${NTH(r.relPo)} has to win a play-off to stay up`);
    if (r.playout) bits.push(`${NTH(r.playout[0])} and ${NTH(r.playout[1])} play off to stay up`);
    if (bits.length) parts.push(`${bits.join(", ")}.`);
  }
  return parts.join(" ");
}

/** Zones for the manager's own table (older saves stored the pre-play-off rule). */
export function userDestinations(state) {
  const key = state.world?.userLeague;
  const n = (state.league || []).length || 20;
  if (key && TIER_BY_KEY[key]) return tierDestinations(key, state.leagueData?.destinations, n, state.world);
  return state.leagueData?.destinations || [];
}

/** This season's domestic cup winner of a country (the manager's own cup or a simulated one), or null. */
export function domesticCupWinner(state, country) {
  const world = state?.world;
  if (!world || !country) return null;
  if (country === world.meta?.[world.userLeague]?.country) {
    const c = state.cup;
    return c && c.season === state.currentSeason && c.winner != null ? String(c.winner) : null;
  }
  const c = world.cups?.list?.[country];
  return c && c.season === world.season && c.winner != null ? String(c.winner) : null;
}

/**
 * Table zones of any division, with the domestic cup winner's Europa League
 * place applied once the cup final has been played (top flights of countries
 * with European places — competitions.applyCupPlace).
 */
export function leagueDestinations(state, key) {
  const world = state?.world;
  const isUser = key === world?.userLeague;
  const rows = leagueTable(state, key);
  const base = isUser ? userDestinations(state) : tierDestinations(key, [], rows.length, world);
  const meta = world?.meta?.[key];
  if (!meta || meta.level !== 1 || meta.custom) return base;
  const winner = domesticCupWinner(state, meta.country);
  const mine = meta.country === world.meta?.[world.userLeague]?.country;
  const lc = mine && LEAGUE_CUP_RULES[meta.country]?.euro && state.leagueCup?.season === state.currentSeason && state.leagueCup.winner != null ? { winner: state.leagueCup.winner, name: state.leagueCup.name } : undefined;
  if (!winner && !lc) return base;
  try {
    return cupAdjustedDestinations(base, rows.map((r) => String(r.id)), winner, nationCupName(meta.country, world.realNames !== false && state.realNames !== false), lc);
  } catch (e) {
    return base;
  }
}

/** Division name for display: unlicensed saves show "English First Division" style names. */
export function tierName(world, key) {
  const meta = world?.meta?.[key];
  if (world?.realNames === false && TIER_BY_KEY[key]) return fictionalLeagueName(key);
  return meta?.name || TIER_BY_KEY[key]?.name || "League";
}

export const tierMeta = (world, key) => world?.meta?.[key] || (TIER_BY_KEY[key] ? { ...TIER_BY_KEY[key] } : null);
