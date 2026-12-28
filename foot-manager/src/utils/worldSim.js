/**
 * worldSim.js — every other league's players get real, match-by-match stats.
 *
 * The world's leagues (world.js) are simulated as scores only: a seeded draw
 * per match from the two clubs' ratings, which stay fixed for a season. That
 * makes every result replayable, exactly, at any time. This module replays a
 * club's season and plays each match out over the club's real squad (the
 * database players, aged for the season, after transfers): who starts and
 * who comes off the bench, who scores and assists every goal the result says
 * the club scored, cards, ratings, clean sheets and man of the match.
 *
 * Nothing is simulated in advance and nothing about it is saved: a club's
 * season is worked out when something asks (a player screen, a league's top
 * scorers, a signing) — a few milliseconds — and cached. The same inputs
 * always give the same numbers, so a player's stats never change on a second
 * look, and the club's goals always add up to its table.
 *
 *   • The squads come from a light copy of every club player, read from the
 *     database once (ensureWorldPool). Until it has loaded, callers fall back
 *     to careerStats' per-player estimates.
 *   • Past seasons replay from the season archive (state.worldTables: each
 *     club's rating and its league's fixture order, seasonClose.js); the
 *     squad is the club's as it was that season (younger, before transfers).
 *   • Transfers between world clubs (world.moves, worldMarket.js) move a
 *     player's appearances to his new club from the week he joined.
 */
import { onCareerSwitch } from "./careerSwitch";
import { leaguePairs, worldMatchSeed, totalRounds, leagueRounds, fixedResult } from "./world";
import { seeded, simulateScore } from "./sim";
import { hashStr } from "./fictional";
import { ageDbRow, clubOfAt, setDbTeamNames } from "./worldPlayers";
import { withAlumni } from "./leagueAlumni";
import { activeEdition, onEdition } from "./edition";

const str = (v) => (v == null ? "" : String(v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ── The pool: every club player, light ───────────────────────────────────────

let POOL = null; // { rows, byTeam: Map(dbTeamId → rows), byId: Map(pid → row) }
let poolPromise = null;
let poolVersion = 0;
const listeners = new Set();

/** Hand the pool its rows (the database read, or a test). */
export function setWorldPool(rows) {
  const byTeam = new Map();
  const byId = new Map();
  const names = new Map();
  for (const r of rows || []) {
    if (!r || r.player_id == null) continue;
    byId.set(str(r.player_id), r);
    const k = str(r.team_id);
    if (!byTeam.has(k)) byTeam.set(k, []);
    byTeam.get(k).push(r);
    if (r.team_name && !names.has(k)) names.set(k, r.team_name);
  }
  setDbTeamNames(names);
  POOL = { rows: rows || [], byTeam, byId };
  poolVersion++;
  CACHE.clear();
  SQUADS.clear();
  LEADERS.clear();
  listeners.forEach((fn) => fn(poolVersion));
  return POOL;
}

export const worldPoolReady = () => !!POOL;

/**
 * A pool row aged `years` seasons (worldPlayers.ageDbRow), the same object
 * every time for the same row and years: the awards race and every club's
 * replay ask for the same few thousand players over and over. Read-only.
 */
const AGED = new WeakMap();
export function agedPoolRow(raw, years) {
  if (!raw || !(years > 0)) return raw;
  let byYears = AGED.get(raw);
  if (!byYears) AGED.set(raw, (byYears = new Map()));
  let row = byYears.get(years);
  if (!row) byYears.set(years, (row = ageDbRow(raw, years)));
  return row;
}
export const worldPool = () => POOL;
export const worldPoolVersion = () => poolVersion;

// A career on the other database: its own pool (loaded again when asked for)
onEdition(() => {
  if (!POOL && !poolPromise) return;
  POOL = null;
  poolPromise = null;
  poolVersion++;
  CACHE.clear();
  SQUADS.clear();
  LEADERS.clear();
  // (this can happen while a screen renders: tell the others after it)
  setTimeout(() => listeners.forEach((fn) => fn(poolVersion)), 0);
});

/** Load the pool once (async: the database). Safe to call often. */
export function ensureWorldPool(loadRows) {
  if (POOL) return Promise.resolve(POOL);
  if (!poolPromise && typeof loadRows === "function") {
    const edition = activeEdition();
    poolPromise = Promise.resolve()
      .then(loadRows)
      // (the career changed while it was loading: not this one's players)
      .then((rows) => (edition === activeEdition() ? setWorldPool(rows || []) : null))
      .catch((e) => {
        poolPromise = null;
        console.warn("World pool failed:", e);
        return null;
      });
  }
  return poolPromise || Promise.resolve(null);
}

/** Be told when the pool arrives (returns an unsubscribe). */
export function onWorldPool(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ── Seasons, leagues and squads ──────────────────────────────────────────────

// (asked for by every replay: worked out once per fixture list)
const SEASON_LENGTH = new WeakMap();
export const seasonLengthOf = (state) => {
  const ms = state?.matches;
  if (!Array.isArray(ms)) return 38;
  let n = SEASON_LENGTH.get(ms);
  if (n == null) SEASON_LENGTH.set(ms, (n = ms.reduce((mx, m) => (m.isCup ? mx : Math.max(mx, m.week || 0)), 0) || 38));
  const fmt = state.leagueFormat;
  return fmt?.splitAt && fmt.season === state.currentSeason ? Math.max(n, fmt.rounds) : n;
};

/** The week round r of a season of `rounds` rounds is played in (inverse of world.advanceWorld). */
export const roundWeek = (r, rounds, seasonLength) => Math.max(1, Math.ceil(((r + 1) * seasonLength) / Math.max(1, rounds)));

/**
 * The league a club played in during `season` and how to replay it:
 * { key, teams, rr, ws, played, rating(id) } or null.
 */
export function leagueAt(state, clubId, season) {
  const world = state?.world;
  if (!world) return null;
  const cid = str(clubId);
  if (season === world.season) {
    for (const [key, lg] of Object.entries(world.leagues || {})) {
      if (key === world.userLeague) continue;
      if (!(lg.teams || []).some((x) => str(x) === cid)) continue;
      return { key, teams: lg.teams, rr: lg.rr || 1, fx: lg.fx, rounds: leagueRounds(lg), res: lg.res, ws: world.season, played: lg.played || 0, rating: (id) => world.teams?.[id]?.rating ?? 65 };
    }
    return null;
  }
  const arch = state.worldTables?.[season];
  const row = arch?.[cid];
  if (!Array.isArray(row)) return null;
  const lg = arch._lg?.[row[0]];
  if (!lg?.t?.length) return null;
  return { key: row[0], teams: lg.t, rr: lg.rr || 1, fx: lg.fx, res: lg.res, ws: lg.ws ?? season, rounds: lg.fx?.length || totalRounds(lg.t.length), played: lg.fx?.length || totalRounds(lg.t.length), rating: (id) => (Array.isArray(arch[str(id)]) ? arch[str(id)][4] : null) ?? world.teams?.[id]?.rating ?? 65 };
}

/** A club's league matches of a season, replayed: [{ round, home, opp, gf, ga }] (rounds `from` on). */
export function clubMatches(lg, clubId, from = 0) {
  if (!lg) return [];
  const cid = str(clubId);
  const out = [];
  const league = { teams: lg.teams, rr: lg.rr, fx: lg.fx };
  for (let r = Math.max(0, from); r < lg.played; r++) {
    const pairs = leaguePairs(league, r);
    for (let i = 0; i < pairs.length; i++) {
      const [hi, ai] = pairs[i];
      const h = str(lg.teams[hi]);
      const a = str(lg.teams[ai]);
      if (h !== cid && a !== cid) continue;
      const [hg, ag] = fixedResult(lg, r, i) || simulateScore(lg.rating(lg.teams[hi]), lg.rating(lg.teams[ai]), seeded(worldMatchSeed(lg.ws, lg.key, r, i)));
      out.push(h === cid ? { round: r, home: true, opp: a, gf: hg, ga: ag } : { round: r, home: false, opp: h, gf: ag, ga: hg });
    }
  }
  return out;
}

/**
 * Transfers between world clubs by player, oldest first: world.moves (the
 * recent ones) on top of world.homes (older permanent moves compacted to the
 * club a player now belongs to, worldMarket.js). Cached per world.
 */
let IDX = { moves: null, homes: null, byPid: new Map(), touching: new Map(), sig: new Map() };
export function worldIndex(world) {
  const moves = world?.moves || null;
  const homes = world?.homes || null;
  if (IDX.moves === moves && IDX.homes === homes) return IDX;
  const byPid = new Map();
  const touching = new Map();
  const touch = (club, pid) => {
    if (club == null) return;
    const k = str(club);
    if (!touching.has(k)) touching.set(k, new Set());
    touching.get(k).add(pid);
  };
  for (const x of moves || []) {
    const k = str(x.id);
    if (!byPid.has(k)) byPid.set(k, []);
    byPid.get(k).push(x);
    touch(x.to, k);
    touch(x.from, k);
  }
  for (const list of byPid.values()) list.sort((a, b) => a.s - b.s || a.w - b.w);
  for (const [pid, club] of Object.entries(homes || {})) touch(club, str(pid));
  IDX = { moves, homes, byPid, touching, sig: new Map() };
  return IDX;
}

/** A club's share of the world's deals, as a short key (its cached seasons only change with it). */
function movesSig(world, cid) {
  const idx = worldIndex(world);
  if (idx.sig.has(cid)) return idx.sig.get(cid);
  let n = 0;
  let h = 0;
  for (const pid of idx.touching.get(cid) || []) {
    const list = idx.byPid.get(pid) || [];
    n += list.length + (idx.homes?.[pid] != null ? 1 : 0);
    for (const x of list) h = (h * 31 + x.s * 64 + x.w + (x.loan ? 7 : 0)) % 1000003;
  }
  const out = `${n}.${h}`;
  idx.sig.set(cid, out);
  return out;
}

// The career's own players (not guest squads), by id: cached per state.teams
let CAREER = { teams: null, map: new Map() };
function careerPlayers(state) {
  if (CAREER.teams === state.teams) return CAREER.map;
  const map = new Map();
  // (a tournament view's sides are call-ups, not signings: their clubs keep them)
  for (const t of state.teams || []) if (!t.guest && !t.tournamentSide) for (const p of t.players || []) map.set(str(p.id), p);
  CAREER = { teams: state.teams, map };
  return map;
}

/** Which of a club's players the career has signed (and when): its cached seasons change with it. */
function careerSig(state, clubId) {
  const career = careerPlayers(state);
  if (!career.size || !POOL) return "";
  const club = state.world?.teams?.[str(clubId)];
  const out = [];
  const seen = new Set();
  const check = (pid) => {
    if (seen.has(pid)) return;
    seen.add(pid);
    const p = career.get(pid);
    if (p) out.push(`${pid}@${(p.teamHistory || []).length}`);
  };
  for (const r of (club?.dbId != null && POOL.byTeam.get(str(club.dbId))) || []) check(str(r.player_id));
  for (const pid of worldIndex(state.world).touching.get(str(clubId)) || []) check(pid);
  return out.join(",");
}
const movesByPlayer = (world) => worldIndex(world).byPid;

/** The club a player belonged to before his recent moves (database club, or his compacted home). */
export const baseClubOf = (world, raw) => {
  const h = world?.homes?.[str(raw?.player_id)];
  return h != null ? h : raw?.team_id;
};

// clubOfAt(dbClub, moves, season, week): the club a player is at (worldPlayers.js)
export { clubOfAt };

/**
 * Squad of a club in `season`: [{ row, from, to }] — the player (aged as at
 * the start of that season) and the weeks he was there (from/to inclusive).
 * Players since signed by the career's own clubs leave the squad when they
 * joined (their games from then are real matches).
 */
const SQUADS = new Map();
export function squadAt(state, clubId, season, seasonLength = seasonLengthOf(state)) {
  if (!POOL) return [];
  const world = state.world;
  const club = world?.teams?.[str(clubId)];
  if (!club || club.dbId == null) return [];
  const cid = str(clubId);
  // The same squad until the club's deals, the career's signings or the pool change
  const sk = `${cid}|${season}|${seasonLength}|${club.dbId}|${movesSig(world, cid)}|${poolVersion}|${careerSig(state, cid)}`;
  const hit = SQUADS.get(sk);
  if (hit) return hit;
  const out = buildSquad(state, world, cid, club, season, seasonLength);
  if (SQUADS.size >= CACHE_MAX) SQUADS.delete(SQUADS.keys().next().value);
  SQUADS.set(sk, out);
  return out;
}

function buildSquad(state, world, cid, club, season, seasonLength) {
  const idx = worldIndex(world);
  const mv = idx.byPid;
  const cands = new Map();
  for (const r of POOL.byTeam.get(str(club.dbId)) || []) cands.set(str(r.player_id), r);
  for (const pid of idx.touching.get(cid) || []) {
    const r = POOL.byId.get(pid);
    if (r) cands.set(pid, r);
  }
  const career = new Map();
  // (European / cup guest squads stand in for world clubs: not the career's)
  for (const [id, p] of careerPlayers(state)) career.set(id, p);
  const years = Math.max(0, season - 1);
  const out = [];
  for (const [pid, raw] of cands) {
    const row = agedPoolRow(raw, years);
    if (row.retired_season != null && season > row.retired_season) continue;
    const moves = mv.get(pid);
    const base = baseClubOf(world, raw);
    const at = (w) => clubOfAt(base, moves, season, w) === cid;
    // The weeks of this season he was at the club
    let from = null;
    let to = null;
    const W = seasonLength;
    for (let w = 1; w <= W; w++) {
      if (at(w)) {
        if (from == null) from = w;
        to = w;
      }
    }
    if (from == null) continue;
    // Signed into the career: his world games stop when he joined (a club
    // that came up into the career's league brought him in at the start of
    // careerSince: the seasons before were the world's)
    const live = career.get(pid);
    if (live && !(live.careerSince > season)) {
      const join = [...(live.teamHistory || [])].reverse().find((h) => str(h.teamId) !== cid);
      if (!join || join.startSeason < season) continue;
      if (join.startSeason === season) to = Math.min(to, Math.max(0, (join.startWeek || 1) - 1));
      if (to < from) continue;
    }
    out.push({ row, from, to });
  }
  return out;
}

// ── Playing the matches out ──────────────────────────────────────────────────

const SHOOT = { FWD: 5.2, MID: 2.0, DEF: 0.55, GK: 0 };
const CREATE = { FWD: 2.1, MID: 3.0, DEF: 1.0, GK: 0.08 };
const BOOK = { DEF: 0.16, MID: 0.13, FWD: 0.08, GK: 0.03 };

function pickWeighted(list, w, r) {
  let total = 0;
  for (const x of list) total += Math.max(0, w(x));
  if (total <= 0) return null;
  let t = r() * total;
  for (const x of list) {
    t -= Math.max(0, w(x));
    if (t <= 0) return x;
  }
  return list[list.length - 1];
}

/**
 * One match over a squad: Map(pid → entry) with each player's part.
 * `fixed` ({ scorers: [pid], assists: [pid] }) is a result whose scorers are
 * already known (a cup tie simulated elsewhere): they start, and the goals are
 * theirs instead of drawn.
 */
export function playMatch(squad, m, seedStr, teamAvg, fixed = null) {
  const r = seeded(hashStr(seedStr));
  const must = new Set(fixed ? [...(fixed.scorers || []), ...(fixed.assists || [])].map(str) : []);
  // Who's fit: a few are injured or rested each week
  const avail = squad.filter((p) => must.has(str(p.id)) || r() > 0.07);
  const pool = avail.length >= 14 ? avail : squad;
  const by = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const p of pool) (by[p.position] || by.MID).push({ ...p, pick: p.overall + (r() - 0.5) * 5 + (must.has(str(p.id)) ? 100 : 0) });
  for (const k of Object.keys(by)) by[k].sort((a, b) => b.pick - a.pick);
  const shape = by.FWD.length >= 3 && r() < 0.45 ? { GK: 1, DEF: 4, MID: 3, FWD: 3 } : { GK: 1, DEF: 4, MID: 4, FWD: 2 };
  const xi = [];
  const bench = [];
  for (const k of ["GK", "DEF", "MID", "FWD"]) {
    xi.push(...by[k].slice(0, shape[k]));
    bench.push(...by[k].slice(shape[k]));
  }
  // Short in a line: the best of the rest fill in
  bench.sort((a, b) => b.pick - a.pick);
  while (xi.length < 11 && bench.length) xi.push(bench.shift());
  // Known scorers left out by the shape take a weaker outfielder's place
  for (const id of must) {
    if (xi.some((p) => str(p.id) === id)) continue;
    const bi = bench.findIndex((p) => str(p.id) === id);
    if (bi < 0) continue;
    let wi = -1;
    xi.forEach((p, i) => {
      if (p.position !== "GK" && !must.has(str(p.id)) && (wi < 0 || p.pick < xi[wi].pick)) wi = i;
    });
    if (wi < 0) continue;
    const [inP] = bench.splice(bi, 1);
    bench.push(xi[wi]);
    xi[wi] = inP;
  }
  const entries = new Map();
  for (const p of xi) entries.set(p.id, { p, on: 0, off: 90, g: 0, a: 0, yc: 0, rc: 0 });
  // Three changes (outfield, like for like when the bench has one)
  const subs = Math.min(bench.filter((b) => b.position !== "GK").length, r() < 0.8 ? 3 : 2);
  const outfield = xi.filter((p) => p.position !== "GK");
  const used = new Set();
  for (let i = 0; i < subs; i++) {
    const offP = outfield[Math.floor(r() * outfield.length)];
    if (!offP || used.has(offP.id)) continue;
    used.add(offP.id);
    const on = bench.find((b) => b.position === offP.position && !entries.has(b.id)) || bench.find((b) => b.position !== "GK" && !entries.has(b.id));
    if (!on) continue;
    const minute = 55 + Math.floor(r() * 30);
    entries.get(offP.id).off = minute;
    entries.set(on.id, { p: on, on: minute, off: 90, g: 0, a: 0, yc: 0, rc: 0, sub: true });
  }
  const onAt = (min) => [...entries.values()].filter((e) => e.on <= min && e.off > min);
  if (fixed) {
    for (const id of fixed.scorers || []) if (entries.has(str(id))) entries.get(str(id)).g++;
    for (const id of fixed.assists || []) if (entries.has(str(id))) entries.get(str(id)).a++;
  }
  // The goals the result says, each with a scorer (and usually an assist)
  for (let k = 0; k < (fixed ? 0 : m.gf); k++) {
    const min = 1 + Math.floor(r() * 90);
    const field = onAt(min);
    if (r() < 0.03) continue; // an own goal by the other side
    const sc = pickWeighted(field, (e) => SHOOT[e.p.position] * Math.pow((e.p.shooting || 55) / 65, 3), r);
    if (!sc) continue;
    sc.g++;
    if (r() < 0.76) {
      const as = pickWeighted(field.filter((e) => e !== sc), (e) => CREATE[e.p.position] * Math.pow((e.p.passing || 55) / 65, 2.5), r);
      if (as) as.a++;
    }
  }
  for (const e of entries.values()) {
    if (r() < BOOK[e.p.position] * ((e.off - e.on) / 90)) e.yc = 1;
    if (r() < 0.0045) e.rc = 1;
  }
  const res = m.gf > m.ga ? 0.35 : m.gf === m.ga ? 0 : -0.35;
  let best = null;
  for (const e of entries.values()) {
    const back = e.p.position === "GK" || e.p.position === "DEF";
    let rt = 6.45 + res + e.g * 0.85 + e.a * 0.45 + (back && m.ga === 0 ? 0.45 : 0) - (back ? m.ga * 0.12 : 0) + (e.p.overall - teamAvg) * 0.03 + (r() - 0.5) * 0.7 - e.rc * 1.2;
    if (e.sub) rt = 6.3 + (rt - 6.45) * 0.6;
    e.r = Math.round(clamp(rt, 4.6, 9.9) * 10) / 10;
    if (!best || e.r > best.r) best = e;
  }
  if (best && (best.r >= 8 || (best.r >= 7.4 && m.gf >= m.ga))) best.motm = 1;
  return entries;
}

const CACHE = new Map();
const CACHE_MAX = 1600;

/**
 * A club's season, played out: { key, matches, players: { [pid]: totals },
 * log: { [pid]: [entries] } } or null (no league, no squad yet).
 * totals = { ap, g, a, rs (rating ×10), rc, cs, gc, mp, motm, yc, rc2 }.
 *
 * Each match is played from its own seed, so a week later the season so far
 * is the same: the cached season is carried on with the rounds played since
 * (one match a club a week) instead of replayed from the first round. The
 * squad (and so every match) only changes with the club's deals, the
 * career's signings from it or the pool: those start it over.
 */
export function clubSeason(state, clubId, season) {
  if (!POOL || !state?.world) return null;
  const lg = leagueAt(state, clubId, season);
  if (!lg) return null;
  const sl = seasonLengthOf(state);
  // Keyed on what this club's season depends on: its league, its own share of
  // the world's deals and of the career's signings (not everyone's)
  const ck = `${clubId}|${season}|${lg.key}|${movesSig(state.world, str(clubId))}|${sl}|${poolVersion}|${careerSig(state, clubId)}`;
  let prev = CACHE.get(ck);
  if (prev && prev.upto === lg.played) return prev.out;
  if (prev && prev.upto > lg.played) prev = null;
  const squad = prev ? prev.squad : squadAt(state, clubId, season, sl);
  const matches = clubMatches(lg, clubId, prev ? prev.upto : 0);
  // (copies of what changes: a season handed out before stays as it was)
  const players = prev ? { ...prev.out.players } : {};
  const log = prev ? { ...prev.out.log } : {};
  const fresh = new Set();
  if (squad.length >= 11) {
    for (const m of matches) {
      const week = roundWeek(m.round, lg.rounds, sl);
      const here = squad.filter((x) => x.from <= week && x.to >= week).map((x) => ({ id: str(x.row.player_id), position: x.row.position || "MID", overall: x.row.overall || 60, shooting: x.row.shooting, passing: x.row.passing }));
      if (here.length < 11) continue;
      const avg = here.reduce((s, p) => s + p.overall, 0) / here.length;
      const entries = playMatch(here, m, `${season}|${lg.key}|${clubId}|${m.round}`, avg);
      for (const e of entries.values()) {
        const pid = e.p.id;
        if (!fresh.has(pid)) {
          fresh.add(pid);
          players[pid] = players[pid] ? { ...players[pid] } : { ap: 0, g: 0, a: 0, rs: 0, rc: 0, cs: 0, gc: 0, mp: 0, motm: 0, yc: 0, rc2: 0 };
          log[pid] = log[pid] ? [...log[pid]] : [];
        }
        const t = players[pid];
        const mins = Math.max(1, e.off - e.on);
        t.ap++;
        t.g += e.g;
        t.a += e.a;
        t.rs += Math.round(e.r * 10);
        t.rc++;
        t.mp += mins;
        t.motm += e.motm || 0;
        t.yc += e.yc;
        t.rc2 += e.rc;
        if (e.p.position === "GK" && e.on === 0) {
          t.gc += m.ga;
          if (m.ga === 0) t.cs++;
        }
        log[pid].push({ rd: m.round + 1, wk: week, opp: m.opp, h: m.home ? 1 : 0, gf: m.gf, ga: m.ga, r: e.r, g: e.g, a: e.a, mins, motm: e.motm || 0, yc: e.yc, rc: e.rc });
      }
    }
  }
  const out = { key: lg.key, played: (prev ? prev.out.played : 0) + matches.length, players, log };
  // Oldest out first (the whole world is ~500 clubs a season)
  CACHE.delete(ck);
  if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(ck, { upto: lg.played, squad, out });
  return out;
}

/**
 * A world player's seasons as Season Stats lines (careerStats' compStats
 * shape, flagged est + sim: other-league matches, not the career's): the
 * current season and the archived ones, at whichever world club he was.
 * @returns { [season]: line[] }  ({} when the pool isn't loaded)
 */
export function worldPlayerLines(state, player, { leagueName } = {}) {
  const world = state?.world;
  if (!POOL || !world || !player) return {};
  const pid = str(player.id);
  const raw = POOL.byId.get(pid);
  if (!raw) return {};
  const moves = movesByPlayer(world).get(pid);
  const cur = state.currentSeason || world.season || 1;
  const seasons = [cur, ...Object.keys(state.worldTables || {}).map(Number).filter((s) => s < cur)].sort((a, b) => a - b);
  const sl = seasonLengthOf(state);
  const out = {};
  for (const s of seasons) {
    const clubs = new Set([clubOfAt(baseClubOf(world, raw), moves, s, 1), clubOfAt(baseClubOf(world, raw), moves, s, sl)].filter(Boolean));
    for (const c of clubs) {
      const cs = clubSeason(state, c, s);
      const t = cs?.players?.[pid];
      if (!t || !t.ap) continue;
      const name = (leagueName && leagueName(cs.key)) || world.meta?.[cs.key]?.name || "League";
      const line = { t: c, k: "L", n: name, est: 1, sim: 1, lk: cs.key, ap: t.ap, g: t.g, a: t.a, rs: t.rs, rc: t.rc, cs: t.cs, gc: t.gc, mp: t.mp };
      if (t.motm) line.motm = t.motm;
      (out[s] = out[s] || []).push(line);
    }
  }
  return out;
}

/** A world player with his simulated seasons laid into compStats (seasons he has lines for already are kept). */
export function withWorldSim(state, player) {
  const add = worldPlayerLines(state, player);
  const seasons = Object.keys(add);
  if (!seasons.length) return player;
  const compStats = { ...(player.compStats || {}) };
  for (const s of seasons) {
    const have = compStats[s] || [];
    const clubs = new Set(have.map((l) => str(l.t)));
    const fresh = add[s].filter((l) => !clubs.has(str(l.t)));
    if (fresh.length) compStats[s] = [...fresh, ...have];
  }
  return { ...player, compStats };
}

/** The world clubs a player of another league is at in a season (start and end; one when he hasn't moved). */
export function worldClubsThisSeason(state, player, season = null) {
  const world = state?.world;
  if (!POOL || !world || !player) return [];
  const raw = POOL.byId.get(str(player.id));
  if (!raw) return [];
  const s = season || state.currentSeason || world.season || 1;
  const moves = movesByPlayer(world).get(str(player.id));
  return [...new Set([clubOfAt(baseClubOf(world, raw), moves, s, 1), clubOfAt(baseClubOf(world, raw), moves, s, seasonLengthOf(state))].filter(Boolean))];
}

/** A world player's match log this season (newest last): [{ rd, wk, opp, h, gf, ga, r, g, a, mins, motm, yc, rc, club }]. */
export function worldPlayerLog(state, player) {
  const world = state?.world;
  if (!POOL || !world || !player) return [];
  const pid = str(player.id);
  const raw = POOL.byId.get(pid);
  if (!raw) return [];
  const s = state.currentSeason || world.season || 1;
  const moves = movesByPlayer(world).get(pid);
  const clubs = new Set([clubOfAt(baseClubOf(world, raw), moves, s, 1), clubOfAt(baseClubOf(world, raw), moves, s, seasonLengthOf(state))].filter(Boolean));
  const out = [];
  for (const c of clubs) for (const e of clubSeason(state, c, s)?.log?.[pid] || []) out.push({ ...e, club: c });
  return out.sort((a, b) => a.wk - b.wk);
}

/**
 * A league's player leaderboard this season (every club played out):
 * [{ id, club, position, ap, g, a, avg, cs, motm }] sorted by `by`.
 */
const LEADERS = new Map();
// Another save is another world: its clubs, seasons and weeks can carry the same keys
onCareerSwitch(() => {
  CACHE.clear();
  SQUADS.clear();
  LEADERS.clear();
});
export function leagueLeaders(state, key, { by = "g", limit = 20 } = {}) {
  const world = state?.world;
  const lg = world?.leagues?.[key];
  if (!POOL || !lg || key === world.userLeague) return [];
  const season = state.currentSeason || world.season;
  // The same board again (switching tabs, coming back to a league): no work
  const lk = `${key}|${season}|${lg.played}|${by}|${limit}|${poolVersion}|${(lg.teams || []).map((c) => `${movesSig(world, str(c))}/${careerSig(state, c)}`).join(";")}`;
  const hitL = LEADERS.get(lk);
  if (hitL) return hitL;
  const rows = [];
  for (const c of lg.teams || []) {
    const cs = clubSeason(state, c, season);
    for (const [pid, t] of Object.entries(cs?.players || {})) {
      const raw = POOL.byId.get(pid);
      rows.push({ id: pid, club: str(c), position: raw?.position || "MID", ap: t.ap, g: t.g, a: t.a, avg: t.rc ? t.rs / 10 / t.rc : 0, cs: t.cs, motm: t.motm, raw });
    }
  }
  const minAp = Math.max(1, Math.round((lg.played || 0) * 0.4));
  const order = {
    g: (a, b) => b.g - a.g || b.a - a.a || a.ap - b.ap,
    a: (a, b) => b.a - a.a || b.g - a.g || a.ap - b.ap,
    avg: (a, b) => b.avg - a.avg || b.ap - a.ap,
    cs: (a, b) => b.cs - a.cs || a.ap - b.ap,
  }[by] || ((a, b) => b.g - a.g);
  const keep = by === "avg" ? (x) => x.ap >= minAp : by === "cs" ? (x) => x.position === "GK" && x.cs > 0 : by === "a" ? (x) => x.a > 0 : (x) => x.g > 0;
  const out = rows.filter(keep).sort(order).slice(0, limit);
  if (LEADERS.size >= 200) LEADERS.delete(LEADERS.keys().next().value);
  LEADERS.set(lk, out);
  return out;
}

/**
 * A world player's clubs as a teamHistory ([{ teamId, teamName, teamColor,
 * teamLogoUrl, startSeason, startWeek, endSeason?, endWeek? }], oldest first)
 * from the world's moves — the same clubs his Season Stats lines are at, so
 * the scout's view and the signed player agree. Names, colours and crests the
 * player's own history has for a club are kept (real names). null when the
 * pool isn't in or he isn't a world player.
 */
export function worldTeamHistory(state, player) {
  const world = state?.world;
  if (!POOL || !world || !player) return null;
  const pid = str(player.id);
  const raw = POOL.byId.get(pid);
  if (!raw) return null;
  const moves = movesByPlayer(world).get(pid) || [];
  const base = baseClubOf(world, raw);
  const cur = state.currentSeason || world.season || 1;
  const wk = state.currentWeek || 1;
  // Every week his club can change: each move, and a loan's return
  const marks = [{ s: 1, w: 1 }];
  for (const x of moves) {
    marks.push({ s: x.s, w: x.w });
    if (x.loan) marks.push({ s: (x.until ?? x.s) + 1, w: 1 });
  }
  marks.sort((a, b) => a.s - b.s || a.w - b.w);
  const known = new Map((player.teamHistory || []).map((e) => [str(e.teamId), e]));
  const out = [];
  for (const m of marks) {
    if (m.s > cur || (m.s === cur && m.w > wk)) break;
    const club = clubOfAt(base, moves, m.s, m.w);
    const last = out[out.length - 1];
    if (str(last?.teamId) === str(club)) continue;
    if (last) Object.assign(last, { endSeason: m.s, endWeek: m.w });
    if (club == null) continue;
    const had = known.get(str(club));
    const wt = world.teams?.[str(club)] || {};
    out.push({
      teamId: club,
      teamName: had?.teamName || wt.name || "",
      teamColor: had?.teamColor || wt.color || "",
      teamLogoUrl: had?.teamLogoUrl || wt.logo || "",
      startSeason: m.s,
      startWeek: m.w,
    });
  }
  return out.length ? out : null;
}

/**
 * A player of another league as the player screen shows him: his simulated
 * seasons in compStats (Season Stats, career totals), his clubs from the
 * world's moves (teamHistory) and this season's totals as statistics[season]
 * (the season card) when he has none of his own.
 */
export function worldSimPlayer(state, player) {
  if (!player) return player;
  // His seasons in the career's league, kept when he left it (leagueAlumni.js)
  player = withAlumni(state, player);
  if (!POOL) return player;
  let p = withWorldSim(state, player);
  const th = worldTeamHistory(state, player);
  if (th) p = { ...p, teamHistory: th };
  const s = state.currentSeason || state.world?.season || 1;
  const line = (p.compStats?.[s] || []).filter((l) => l.sim).reduce((t, l) => {
    for (const k of ["ap", "g", "a", "rs", "rc", "cs", "gc", "mp", "motm"]) t[k] = (t[k] || 0) + (l[k] || 0);
    return t;
  }, {});
  if (line.ap && !(p.statistics?.[s]?.appearances > 0)) {
    const log = worldPlayerLog(state, player);
    // His league (the season card shows it, not the career's)
    const last = log[log.length - 1];
    const lk = last ? leagueAt(state, last.club, s)?.key : null;
    const meta = lk ? state.world?.meta?.[lk] : null;
    p = {
      ...p,
      statistics: {
        ...(p.statistics || {}),
        [s]: {
          worldSim: true,
          ...(meta ? { worldLeague: { key: lk, name: meta.name, short: meta.short, flag: meta.flag, country: meta.country } } : {}),
          appearances: line.ap,
          goals: line.g || 0,
          assists: line.a || 0,
          matchRating: (line.rs || 0) / 10,
          matchRatingCount: line.rc || 0,
          cleanSheets: line.cs || 0,
          goalsAgainst: line.gc || 0,
          minutesPlayed: line.mp || 0,
          motm: line.motm || 0,
          yellowCards: log.reduce((n, e) => n + (e.yc || 0), 0),
          redCards: log.reduce((n, e) => n + (e.rc || 0), 0),
          matches: [],
        },
      },
    };
  }
  return p;
}

/**
 * His world matches this season as game-log entries in the shape of the
 * international log (the player screen draws both the same way).
 */
export function worldGameLog(state, player) {
  const world = state?.world;
  if (!world) return [];
  const s = state.currentSeason || world.season || 1;
  return worldPlayerLog(state, player).map((e) => {
    const own = world.teams?.[e.club] || {};
    const opp = world.teams?.[e.opp] || {};
    const key = leagueAt(state, e.club, s)?.key;
    return {
      m: `w${s}_${e.club}_${e.rd}`,
      rd: `Matchday ${e.rd}`,
      st: "league",
      t: e.club,
      opp: e.opp,
      h: e.h,
      hs: e.h ? e.gf : e.ga,
      as: e.h ? e.ga : e.gf,
      r: e.r,
      g: e.g,
      a: e.a,
      yc: e.yc,
      rc: e.rc,
      motm: e.motm,
      mins: e.mins,
      comp: world.meta?.[key]?.short || world.meta?.[key]?.name || "League",
      season: s,
      wk: e.wk,
      tn: own.name || "",
      tc: own.color || "",
      tl: own.logo || "",
      on: opp.name || "",
      oc: opp.color || "",
      ol: opp.logo || "",
    };
  });
}
