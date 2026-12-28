/**
 * worldPlayers.js — the whole football world gets older, not just the league.
 *
 * Only the career's own league lives in state.teams (aged every January by
 * aging.js, retiring through retirement.js). Every other player — the
 * transfer market, other leagues, national squads, promoted clubs — is read
 * from the FC26 database, which never changes. This module ages those rows on
 * the way out of the database (database.js / database.web.js call worldRows),
 * deterministically: the same player in the same year always has the same
 * age, overall, attributes, value and wage, so nothing has to be saved.
 *
 *   • years = New Years the career has passed (state.lastAgedYear − BASE_YEAR).
 *     Each year: +1 age and the aging.js development curve (growth capped by
 *     potential, decline from 31), value and wage moved with it.
 *   • From 34 the same retirementChance as the league: a player who decides
 *     in January of season y finishes season y and is gone from season y + 1
 *     (worldRows leaves him out unless asked to keep him).
 *   • Like the league's retirees he comes back as a regen (retirement.js
 *     makeRegen) after a season away: a free agent on the market from season
 *     y + 2 for FREE_AGENT_SEASONS seasons (worldRegens).
 *
 * The context (years, season) is set from the game state by GameContext on
 * every render (setWorldContext) and reset before a new career reads its
 * squads (resetWorldContext), so a new career starts from the real database.
 */
import { ageCurve, valueAfterAging, wageAfterAging, potentialGrowth, roundRandom } from "./aging";
import { retirementChance, makeRegen, FREE_AGENT_SEASONS } from "./retirement";
import { BASE_YEAR } from "./schedule";
import { setActiveEdition, editionOf, onEdition, LATEST_EDITION } from "./edition";

let ctx = { years: 0, season: 1, week: 1, moved: new Map(), movesRef: null, homesRef: null };
const cache = new Map();
// Database club id → its real name (worldSim's pool fills it): a moved player's new club
let dbTeamNames = new Map();
export const setDbTeamNames = (map) => {
  dbTeamNames = map instanceof Map ? map : new Map();
};
/** A database club's real name (once the world pool has loaded), or null. */
export const dbTeamName = (club) => dbTeamNames.get(String(club)) || null;

// Another database: the same ids can be different ages there
onEdition(() => {
  cache.clear();
  dbTeamNames = new Map();
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** New Years the career has aged through (0 for a new career). */
export function worldYearsOf(state) {
  if (!state?.playerTeam) return 0;
  const v = Number(state.lastAgedYear);
  if (Number.isFinite(v) && state.lastAgedYear != null) return Math.max(0, v - BASE_YEAR);
  // Old saves without lastAgedYear: past January of a season → that season's year
  return Math.max(0, (Number(state.currentSeason) || 1) - 1);
}

/**
 * The club a player is at in week `week` of `season`, from his club before
 * the moves and his moves (oldest first; a loan ends with its season).
 */
export function clubOfAt(dbClub, moves, season, week) {
  let club = dbClub == null ? null : String(dbClub);
  for (const x of moves || []) {
    if (x.s > season || (x.s === season && x.w > week)) break;
    club = x.to == null ? null : String(x.to);
    if (x.loan && (x.until ?? x.s) < season) club = String(x.from);
  }
  return club;
}

/**
 * Where the world's transfers (state.world.moves / homes, worldMarket.js)
 * have taken players by now: Map(pid → club id). Only players whose club
 * changed are in it.
 */
function movedNow(world, season, week) {
  const out = new Map();
  const byPid = new Map();
  for (const x of world?.moves || []) {
    const k = String(x.id);
    if (!byPid.has(k)) byPid.set(k, { from: x.from, list: [] });
    byPid.get(k).list.push(x);
  }
  const homes = world?.homes || {};
  for (const [pid, club] of Object.entries(homes)) if (!byPid.has(pid)) out.set(pid, String(club));
  for (const [pid, { from, list }] of byPid) {
    list.sort((a, b) => a.s - b.s || a.w - b.w);
    const base = homes[pid] != null ? String(homes[pid]) : String(from);
    const club = clubOfAt(base, list, season, week);
    if (club != null) out.set(pid, club);
  }
  return out;
}

/** Point the database layer at this career (cheap; GameContext calls it every render). */
export function setWorldContext(state) {
  if (state?.playerTeam) setActiveEdition(editionOf(state));
  const years = worldYearsOf(state);
  const season = Math.max(1, Number(state?.currentSeason) || 1);
  const week = Math.max(1, Number(state?.currentWeek) || 1);
  const world = state?.world;
  const movesRef = world?.moves || null;
  const homesRef = world?.homes || null;
  if (years !== ctx.years || season !== ctx.season || week !== ctx.week || movesRef !== ctx.movesRef || homesRef !== ctx.homesRef) {
    if (years !== ctx.years) cache.clear();
    const moved = movesRef || homesRef ? movedNow(world, season, week) : new Map();
    ctx = { years, season, week, moved, movesRef, homesRef, teams: world?.teams || null };
  }
  return ctx;
}

/** A new career reads the real database, the newest one (no years yet). */
export function resetWorldContext(edition = LATEST_EDITION) {
  setActiveEdition(edition);
  if (ctx.years !== 0) cache.clear();
  ctx = { years: 0, season: 1, week: 1, moved: new Map(), movesRef: null, homesRef: null };
}

/** A row at the club the world's transfers took him to (unchanged when he hasn't moved). */
function atCurrentClub(row) {
  if (!row || !ctx.moved?.size) return row;
  const club = ctx.moved.get(String(row.player_id));
  if (club == null || String(row.team_id) === club) return row;
  const wt = ctx.teams?.[club];
  const name = dbTeamNames.get(club) || wt?.name || row.team_name;
  return { ...row, team_id: Number(club), team_name: name };
}

/** Players the world's transfers took to any of these clubs (database ids to read as well). */
export function movedInto(teamIds) {
  if (!ctx.moved?.size) return [];
  const want = new Set((teamIds || []).map((x) => String(x)));
  const out = [];
  for (const [pid, club] of ctx.moved) if (want.has(club)) out.push(pid);
  return out;
}

/** Rows read for these clubs, after the world's transfers: those who left gone, one row each. */
export function atClubs(rows, teamIds) {
  if (!Array.isArray(rows) || !ctx.moved?.size) return rows;
  const want = new Set((teamIds || []).map((x) => String(x)));
  const seen = new Set();
  return rows.filter((r) => {
    const k = String(r.player_id);
    if (seen.has(k) || !want.has(String(r.team_id))) return false;
    seen.add(k);
    return true;
  });
}

export const worldContext = () => ctx;

// Seeded per player and year: the same answer every time
function rngFor(pid, year) {
  let h = 2166136261 ^ year;
  const s = `${pid}|${year}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROW_ATTRS = ["pace", "shooting", "passing", "defending", "dribbling", "physic"];

/**
 * One database row after `years` New Years: { ...row, age, overall, potential,
 * attributes, value_eur, wage_eur, retired_season } (retired_season: the
 * season he played his last, or absent). Only fields the row has change.
 */
export function ageDbRow(row, years = ctx.years) {
  if (!row || !(years > 0) || row.player_id == null || row.age == null) return row;
  const key = `${row.player_id}|${years}|${row.overall}|${row.age}`;
  const hit = cache.get(key);
  if (hit) return { ...row, ...hit };
  let age = Number(row.age) || 25;
  let ovr = Number(row.overall) || 50;
  let pot = Math.max(Number(row.potential) || ovr, ovr);
  let value = Number(row.value_eur) || 0;
  let wage = Number(row.wage_eur) || 0;
  const attrs = {};
  ROW_ATTRS.forEach((k) => row[k] != null && (attrs[k] = Number(row[k]) || 0));
  let retired = null;
  for (let y = 1; y <= years; y++) {
    const rng = rngFor(row.player_id, y);
    const [lo, hi] = ageCurve(age);
    let d = lo + Math.floor(rng() * (hi - lo + 1));
    // Room to grow (aging.potentialGrowth; a world player's minutes aren't counted)
    if (age <= 24 && pot > ovr) d += roundRandom(potentialGrowth(age, pot - ovr), rng);
    if (d > 0) d = Math.min(d, Math.max(0, pot - ovr));
    const next = clamp(ovr + d, 30, 99);
    d = next - ovr;
    ovr = next;
    age += 1;
    pot = Math.max(pot, ovr);
    for (const k of Object.keys(attrs)) {
      const phys = d < 0 && (k === "pace" || k === "physic") ? -1 : 0;
      attrs[k] = clamp(attrs[k] + d + phys + (Math.floor(rng() * 3) - 1), 10, 99);
    }
    if (value) value = valueAfterAging(value, d, age);
    if (wage) wage = wageAfterAging(wage, d);
    // January of season y: is this his last season?
    if (age >= 34 && rng() < retirementChance(age, ovr)) {
      retired = y;
      break;
    }
  }
  const out = { age, overall: ovr, potential: pot, ...attrs };
  if (row.value_eur != null) out.value_eur = value;
  if (row.wage_eur != null) out.wage_eur = wage;
  if (retired != null) out.retired_season = retired;
  if (cache.size > 60000) cache.clear();
  cache.set(key, out);
  return { ...row, ...out };
}

/** Has this (aged) row stopped playing by `season`? */
export const isWorldRetired = (row, season = ctx.season) => row?.retired_season != null && season > row.retired_season;

/**
 * Rows out of the database, aged for the career; the retired left out unless
 * `keepRetired` (the market needs them for their regens). Sorted again by
 * overall when `sort` (queries that ordered by overall).
 */
export function worldRows(rows, { keepRetired = false, sort = false } = {}) {
  if (!Array.isArray(rows) || (!(ctx.years > 0) && !ctx.moved?.size)) return rows;
  let out = rows.map((r) => atCurrentClub(ageDbRow(r)));
  if (!keepRetired) out = out.filter((r) => !isWorldRetired(r));
  if (sort) out.sort((a, b) => (b.overall || 0) - (a.overall || 0));
  return out;
}

/** One row (getPlayerById); null when he has retired. */
export function worldRow(row) {
  if (!row || (!(ctx.years > 0) && !ctx.moved?.size)) return row;
  const r = atCurrentClub(ageDbRow(row));
  return isWorldRetired(r) ? null : r;
}

/**
 * The world's retirees back as regens: market players (already converted,
 * `worldRetired` = his last season) who stopped two or more seasons ago come
 * back as free agents for FREE_AGENT_SEASONS seasons (retirement.makeRegen,
 * seeded so the same regen comes back every time). `taken` = ids already
 * in the career (signed, in the pool) to leave out.
 */
export function worldRegens(players, { season = ctx.season, taken = new Set() } = {}) {
  const out = [];
  for (const p of players || []) {
    const last = p?.worldRetired;
    if (last == null) continue;
    const back = last + 2;
    if (season < back || season >= back + FREE_AGENT_SEASONS) continue;
    const year = BASE_YEAR + last;
    const id = `${p.id}_r${year}`;
    if (taken.has(id)) continue;
    const regen = makeRegen({ ...p, peakOverall: Math.max(p.peakOverall || 0, p.potential || 0, p.overall || 0) }, { year, season: last, club: p.teamName || null, rng: rngFor(p.id, 900 + last) });
    out.push({
      ...regen,
      age: regen.age + (season - back),
      formerOf: { ...regen.formerOf, returnSeason: back, world: true },
      teamId: null,
      teamName: "Free agent",
      teamColor: "",
      teamLogoUrl: "",
    });
  }
  return out;
}
