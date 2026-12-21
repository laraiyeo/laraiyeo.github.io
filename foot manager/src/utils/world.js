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
import { ALL_TIERS, TIER_BY_KEY, SWAP, countryTiers, fictionalLeagueName, fictionalLeagueShort } from "../data/worldLeagues";
import { poolFor } from "../data/namePools";
import { compareStandings } from "./standings";
import { uniqueTeamName, fakeShortName, hashStr } from "./fictional";
import { seeded, simulateScore, simulatePens, doubleRoundRobin } from "./sim";
import { buildEurope, advanceEurope, buildNationsCups, advanceNationsCups, euroDestinations, cupAdjustedDestinations, nationCupName } from "./competitions";
import { buildSuperCups, advanceSuperCups, superCupRecord, cupFinalists } from "./superCups";

export { seeded, simulateScore, doubleRoundRobin };

// ── Promotion rules ──────────────────────────────────────────────────────────
// Below the top flight: the top AUTO_UP clubs go up automatically and the next
// PLAYOFF_SIZE (3rd–6th) play semi-finals + a final for the last place. The
// bottom SWAP clubs of the division above come down.
export const AUTO_UP = 2;
export const PLAYOFF_SIZE = 4;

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
  const t = typeof tier === "string" ? TIER_BY_KEY[tier] : tier;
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
    short_name: abbr(g.name),
    symbolic_name: "",
    team_color: g.color || "#3A6EA5",
    team_away_color: "#FFFFFF",
    team_logo_url: "",
    league_id: t.key,
    league_name: t.name,
    avg_overall: g.rating,
    player_count: 25,
    generated: true,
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

function playRound(league, teams, season) {
  const n = league.teams.length;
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
  const max = Math.min(upto, totalRounds((league?.teams || []).length));
  while (l.played < max) {
    l = playRound(l, teams, season);
    rounds.push(l.results);
  }
  return { rounds, table: l.table };
}

/** Bring a simulated league up to `targetRound` rounds played. */
export function simulateLeagueTo(league, teams, targetRound, season) {
  let l = league;
  const max = totalRounds(l.teams.length);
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
  };
}

/** Strength of a full team: average of its best 16 players. */
export function squadRating(team) {
  const top = [...(team.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
  return top.length ? Math.round((top.reduce((s, p) => s + p.overall, 0) / top.length) * 10) / 10 : 62;
}

function newLeague(key, ids) {
  return { key, teams: ids, table: Object.fromEntries(ids.map((id) => [id, emptyRow()])), played: 0, results: [], rr: 2 };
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
  const tiers = [...ALL_TIERS];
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
      lowest: t.lowest,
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
          generated: !!x.isCustom || !/^\d+$/.test(String(x.id)),
          nationality: t.nationality,
        };
      });
    } else {
      const rows = resolveTierRows(t, dbTeams).filter((r) => !userIds.has(String(r.team_id)));
      rows.forEach((r) => (teams[String(r.team_id)] = compactTeam(r, t, realNames, taken)));
      ids = rows.map((r) => String(r.team_id));
    }
    leagues[t.key] = newLeague(t.key, ids);
  }
  const world = { season, userLeague: userKey, realNames: !!realNames, teams, leagues, meta, history: [] };
  return withCompetitions(world, { dbTeams, userDest: leagueData?.destinations });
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
    const destOf = (key, n) => destOverride?.[key] || tierDestinations(key, key === world.userLeague ? userDest : [], n);
    // Last season's domestic cup winners earn a Europa League place (competitions.applyCupPlace)
    const last = world.history?.[0];
    const cupWinners = last && Number(last.season) === Number(world.season) - 1 ? last.cups || {} : {};
    const { europe, teams } = buildEurope(world, { tables: order, destOf, dbTeams, realNames: world.realNames !== false, cupWinners });
    const w = { ...world, teams, europe };
    const withCups = { ...w, cups: buildNationsCups(w, world.meta?.[world.userLeague]?.country) };
    // Super cups between last season's winners (superCups.js)
    return { ...withCups, superCups: buildSuperCups(withCups) };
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
    const target = Math.floor((week * totalRounds(lg.teams.length)) / Math.max(1, seasonLength));
    if (target > lg.played) leagues[key] = simulateLeagueTo(lg, world.teams, target, world.season);
  }
  return advanceCompetitions({ ...world, leagues }, Math.min(1, Math.max(0, week / Math.max(1, seasonLength))));
}

const finishAll = (world) => {
  const leagues = { ...world.leagues };
  for (const key of Object.keys(leagues)) {
    if (key === world.userLeague) continue;
    leagues[key] = simulateLeagueTo(leagues[key], world.teams, totalRounds(leagues[key].teams.length), world.season);
  }
  return advanceCompetitions({ ...world, leagues }, 1);
};

// ── Promotion play-offs ──────────────────────────────────────────────────────
/** Divisions below a top flight promote AUTO_UP clubs + one play-off winner. */
export const hasPlayoffs = (key) => (TIER_BY_KEY[key]?.level || 1) > 1;

/** The manager's club when its ground failed the inspection for the level above. */
export function gradingFailedClub(state, key) {
  return key === state.world?.userLeague && state.grading?.season === state.currentSeason && state.grading?.passedUp === false ? String(state.playerTeam) : null;
}

/** Automatic promotion places and play-off seeds (3rd–6th, skipping a club that can't go up). */
export function promotionPlaces(rows, failed = null) {
  const eligible = rows.map((r) => String(r.id)).filter((id) => id !== failed);
  const auto = eligible.slice(0, AUTO_UP);
  const seeds = eligible.length >= AUTO_UP + PLAYOFF_SIZE ? eligible.slice(AUTO_UP, AUTO_UP + PLAYOFF_SIZE) : [];
  return { auto, seeds };
}

/** Semi-finals 3rd v 6th and 4th v 5th (higher seed at home), final at a neutral ground. */
export function simulatePlayoff(seeds, ratingOf, seedStr) {
  const r = seeded(hashStr(seedStr));
  const tie = (h, a, neutral) => {
    const [hg, ag] = simulateScore(ratingOf(h), ratingOf(a), r, neutral);
    const pens = hg === ag ? simulatePens(ratingOf(h), ratingOf(a), r) : null;
    return { h, a, hg, ag, pens, w: hg > ag || (pens && pens[0] > pens[1]) ? h : a, played: true };
  };
  const semis = [tie(seeds[0], seeds[3]), tie(seeds[1], seeds[2])];
  const final = tie(semis[0].w, semis[1].w, true);
  return { seeds, semis, final, winner: final.w };
}

const userLeagueComplete = (state) => {
  const ms = (state.matches || []).filter((m) => !m.isCup);
  return ms.length > 0 && ms.every((m) => m.played);
};

const tieFromMatch = (m) => {
  if (!m) return null;
  const pens = m.shootout ? [m.shootout.home, m.shootout.away] : null;
  const w = !m.played ? null : m.homeScore > m.awayScore ? m.homeTeam : m.awayScore > m.homeScore ? m.awayTeam : pens && pens[1] > pens[0] ? m.awayTeam : m.homeTeam;
  return { h: String(m.homeTeam), a: String(m.awayTeam), hg: m.played ? m.homeScore : null, ag: m.played ? m.awayScore : null, pens, w: w != null ? String(w) : null, played: !!m.played, matchId: m.id };
};

/**
 * A division's promotion play-off for the UI and the season rollover.
 * status: "projected" (season running: current 3rd–6th), "pending"/"live"
 * (the manager's club is in it and plays it through the match flow), "done".
 */
export function leaguePlayoff(state, key) {
  const world = state.world;
  if (!world || !hasPlayoffs(key) || !world.leagues?.[key]) return null;
  const rows = leagueTable(state, key);
  const { auto, seeds } = promotionPlaces(rows, gradingFailedClub(state, key));
  if (seeds.length < PLAYOFF_SIZE) return null;
  const isUser = key === world.userLeague;
  const po = isUser && state.playoff?.season === state.currentSeason && state.playoff?.league === key ? state.playoff : null;
  const byId = (id) => (state.matches || []).find((m) => m.id === id);
  if (po) {
    const semis = (po.semis || []).map((id) => tieFromMatch(byId(id)));
    const final = po.final ? tieFromMatch(byId(po.final)) : null;
    const winner = final?.w || null;
    return { auto, seeds: po.seeds.map(String), semis, final, winner, status: winner ? "done" : "live" };
  }
  const lg = world.leagues[key];
  const complete = isUser ? userLeagueComplete(state) : (lg?.played || 0) >= totalRounds(lg.teams.length);
  const pairs = [
    { h: seeds[0], a: seeds[3] },
    { h: seeds[1], a: seeds[2] },
  ];
  if (!complete) return { auto, seeds, semis: pairs, final: null, winner: null, status: "projected" };
  if (isUser && seeds.includes(String(state.playerTeam))) return { auto, seeds, semis: pairs, final: null, winner: null, status: "pending" };
  const rating = (id) => world.teams[id]?.rating ?? squadRating(state.teams?.find((t) => String(t.id) === String(id)) || {});
  return { auto, ...simulatePlayoff(seeds, rating, `${world.season}|${key}|playoff`), status: "done" };
}

/**
 * End-of-season promotion/relegation plan (pure + deterministic, so the UI
 * can pre-load incoming squads before dispatching ADVANCE_SEASON).
 */
export function planRollover(state) {
  const world = finishAll(state.world);
  const tableOf = (key) => (key === world.userLeague ? userLeagueRows(state) : leagueTable({ ...state, world }, key));
  const lists = Object.fromEntries(Object.keys(world.leagues).map((k) => [k, [...world.leagues[k].teams]]));
  const champions = {};
  Object.keys(world.leagues).forEach((k) => {
    const top = tableOf(k)[0];
    if (top) champions[k] = top.id;
  });
  const moves = [];
  const blocked = [];
  const playoffs = {};
  const finished = { ...state, world };
  const countries = [...new Set(ALL_TIERS.map((t) => t.country))];
  for (const c of countries) {
    const tiers = countryTiers(c);
    for (let i = 0; i < tiers.length - 1; i++) {
      const upper = tiers[i].key;
      const lower = tiers[i + 1].key;
      if (!world.leagues[upper] || !world.leagues[lower]) continue;
      const down = tableOf(upper).slice(-SWAP).map((r) => String(r.id));
      // Ground grading: a club whose ground failed the inspection can't go up
      // (automatically or through the play-offs) — the next club takes its place
      const failed = gradingFailedClub(state, lower);
      const lowerTable = tableOf(lower);
      let up;
      const po = leaguePlayoff(finished, lower);
      if (po && po.status !== "projected") {
        let winner = po.winner;
        if (!winner) winner = simulatePlayoff(po.seeds, (id) => world.teams[id]?.rating ?? 65, `${world.season}|${lower}|playoff`).winner;
        up = [...po.auto, String(winner)];
        playoffs[lower] = { winner: String(winner), seeds: po.seeds, final: po.final ? { h: po.final.h, a: po.final.a, hg: po.final.hg, ag: po.final.ag, pens: po.final.pens || null } : null };
      } else {
        up = promotionPlaces(lowerTable, failed).auto.concat(lowerTable.map((r) => String(r.id)).filter((id) => id !== failed).slice(AUTO_UP, SWAP));
      }
      if (failed && lowerTable.slice(0, AUTO_UP + PLAYOFF_SIZE).some((r) => String(r.id) === failed)) blocked.push({ league: lower, id: failed });
      lists[upper] = lists[upper].filter((id) => !down.includes(String(id))).concat(up);
      lists[lower] = lists[lower].filter((id) => !up.includes(String(id))).concat(down);
      moves.push({ from: upper, to: lower, ids: down, dir: "down" }, { from: lower, to: upper, ids: up, dir: "up" });
    }
  }
  // Finishing order of every top flight → next season's European places
  const finalOrder = {};
  const euroDest = {};
  Object.keys(world.leagues).forEach((k) => {
    if (world.meta?.[k]?.level !== 1) return;
    const rows = tableOf(k);
    finalOrder[k] = rows.map((r) => String(r.id));
    euroDest[k] = tierDestinations(k, k === world.userLeague ? state.leagueData?.destinations : [], rows.length);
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
  return { world, lists, champions, moves, newUserLeague, incoming, outgoing, userMove, blocked, playoffs, finalOrder, euroDest, userCup };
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
  const leagues = Object.fromEntries(Object.entries(plan.lists).map(([k, ids]) => [k, newLeague(k, ids)]));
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
      top,
      superCups: superCupRecord(w.superCups),
    },
    ...(w.history || []),
  ].slice(0, 15);
  const next = { ...w, season, teams, leagues, userLeague: plan.newUserLeague, history };
  const dest = plan.euroDest || {};
  return withCompetitions(next, { tables: plan.finalOrder, userDest: null, dbTeams: null, destOverride: dest });
}

/** League-table colours/labels for a division (promotion, relegation, Europe). */
export function tierDestinations(key, dbDestinations = [], teamCount = 20) {
  const t = TIER_BY_KEY[key];
  const out = [];
  if (!t || t.level === 1) {
    const euro = (dbDestinations || []).filter((d) => !/relegat|promot/i.test(d.destination_name || d.destination || ""));
    if (euro.length) out.push(...euro.map((d) => ({ ...d, destination: d.destination_name || d.destination })));
    else if (t && euroDestinations(t.country)) out.push(...euroDestinations(t.country));
    else if (!t) out.push(...euroDestinations("England"));
    else {
      out.push({ destination: "Continental Champions Cup", destination_name: "Continental Champions Cup", position_start: 1, position_end: 4, color: "#F5CB25" });
    }
  } else if (teamCount >= AUTO_UP + PLAYOFF_SIZE + SWAP) {
    out.push(
      { destination: "Promotion", destination_name: "Promotion", position_start: 1, position_end: AUTO_UP, color: "#22C55E" },
      { destination: "Play-offs", destination_name: "Play-offs", position_start: AUTO_UP + 1, position_end: AUTO_UP + PLAYOFF_SIZE, color: "#3B82F6" },
    );
  } else {
    out.push({ destination: "Promotion", destination_name: "Promotion", position_start: 1, position_end: SWAP, color: "#22C55E" });
  }
  if (t && !t.lowest) out.push({ destination: "Relegation", destination_name: "Relegation", position_start: teamCount - SWAP + 1, position_end: teamCount, color: "#E61034" });
  return out;
}

/** Zones for the manager's own table (older saves stored the pre-play-off rule). */
export function userDestinations(state) {
  const key = state.world?.userLeague;
  const n = (state.league || []).length || 20;
  if (key && TIER_BY_KEY[key]) return tierDestinations(key, state.leagueData?.destinations, n);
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
  const base = isUser ? userDestinations(state) : tierDestinations(key, [], rows.length);
  const meta = world?.meta?.[key];
  if (!meta || meta.level !== 1 || meta.custom) return base;
  const winner = domesticCupWinner(state, meta.country);
  if (!winner) return base;
  try {
    return cupAdjustedDestinations(base, rows.map((r) => String(r.id)), winner, nationCupName(meta.country, world.realNames !== false && state.realNames !== false));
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
