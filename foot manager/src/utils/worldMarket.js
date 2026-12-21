/**
 * worldMarket.js — every club in the world buys, sells and loans players.
 *
 * The career's own league trades through aiTransfers.js (its squads live in
 * state.teams). The rest of the world — every other league's clubs, read
 * from the database (worldSim.js's pool) — trades here, in the same windows
 * (aiTransferWindow: the summer and January), a few deals a week:
 *
 *   • Signings by need: a club strengthens its weakest line with a better
 *     player from a club of its level or below (or from a club outside the
 *     modelled leagues), for about his value, if it can afford him.
 *   • Clearing out: a club with too many players sells its fringe players on
 *     to smaller clubs that are short.
 *   • Loans: big clubs send young players who won't play to smaller clubs
 *     until the end of the season.
 *   • The career's league clubs shop abroad too (leagueWorldBids): GameContext
 *     reads the players' full records and the reducer signs them
 *     (AI_WORLD_SIGNINGS).
 *
 * Every deal is drawn from a seed (season, week), so it doesn't depend on
 * when the pool loaded. Deals are saved compactly in state.world.moves —
 * { id, from, to, s, w, fee, loan?, until? } — and everything else follows
 * from them: squads (worldSim.squadAt), the players' clubs everywhere the
 * database is read (worldPlayers.js), their simulated stats split at the move,
 * and next season's club ratings (worldRatingUpdates: a club that sold its
 * best players gets weaker). Moves older than WORLD_MOVES_KEEP_SEASONS
 * seasons are folded into world.homes (each player's club now).
 */
import { worldPool, worldPoolReady, worldIndex, baseClubOf, clubOfAt } from "./worldSim";
import { ageDbRow } from "./worldPlayers";
import { aiTransferWindow } from "./aiTransfers";
import { seeded } from "./sim";
import { hashStr } from "./fictional";

export const WORLD_MOVES_KEEP_SEASONS = 6;
const POS = ["GK", "DEF", "MID", "FWD"];
/** A balanced squad: bodies per line, and how many of them start. */
const SHAPE = { GK: 3, DEF: 8, MID: 8, FWD: 5 };
const XI = { GK: 1, DEF: 4, MID: 4, FWD: 2 };
const MIN_LINE = { GK: 2, DEF: 6, MID: 6, FWD: 3 };
const MIN_SQUAD = 20;
const MAX_SQUAD = 32;

const str = (v) => (v == null ? "" : String(v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The most a club of this rating pays for one player. */
export const maxFeeFor = (rating) => Math.round(4e5 * Math.exp(((rating || 60) - 55) / 5.2));

const roundFee = (v) => (v >= 1e6 ? Math.round(v / 1e5) * 1e5 : Math.max(0, Math.round(v / 1e4) * 1e4));

/**
 * Every player at a world club now (week `week` of `season`): Map(club id →
 * [{ pid, row }]), the rows aged for the season. Clubs of the career's
 * league and its players are left out (they're in state.teams). Clubs
 * outside the modelled leagues come as `abroad`.
 */
export function worldSquadsNow(state, season = state?.currentSeason || 1, week = state?.currentWeek || 1) {
  const pool = worldPool();
  const world = state?.world;
  const clubs = new Map();
  const abroad = new Map();
  if (!pool || !world) return { clubs, abroad };
  const idx = worldIndex(world);
  const years = Math.max(0, season - 1);
  const career = new Set();
  // (European / cup guest squads stand in for world clubs: they stay the world's)
  const own = (state.teams || []).filter((t) => !t.guest);
  for (const t of own) for (const p of t.players || []) career.add(str(p.id));
  const userClubs = new Set((world.leagues?.[world.userLeague]?.teams || []).map(str));
  for (const t of own) userClubs.add(str(t.id));
  for (const raw of pool.rows) {
    const pid = str(raw.player_id);
    if (career.has(pid)) continue;
    const club = clubOfAt(baseClubOf(world, raw), idx.byPid.get(pid), season, week);
    if (club == null || userClubs.has(club)) continue;
    const row = ageDbRow(raw, years);
    if (row.retired_season != null && season > row.retired_season) continue;
    const wt = world.teams?.[club];
    const into = wt && wt.dbId != null ? clubs : abroad;
    if (!into.has(club)) into.set(club, []);
    into.get(club).push({ pid, row });
  }
  return { clubs, abroad };
}

/** Average of the best 16 (the world's club rating, like world.squadRating). */
export function top16(list) {
  const o = list.map((x) => x.row.overall || 50).sort((a, b) => b - a).slice(0, 16);
  return o.length ? o.reduce((s, v) => s + v, 0) / o.length : 0;
}

function lines(list) {
  const by = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const x of list) (by[x.row.position] || by.MID).push(x.row.overall || 50);
  for (const k of POS) by[k].sort((a, b) => b - a);
  return by;
}

/** Pick from `ids`, mostly (3 in 4) a club of the same country when there is one. */
function pickNear(ids, world, from, r) {
  const nat = world.teams?.[from]?.nationality;
  const home = nat ? ids.filter((o) => world.teams?.[o]?.nationality === nat) : [];
  const list = home.length && r() < 0.75 ? home : ids;
  return list[Math.floor(r() * list.length)];
}

const movedThisSeason = (idx, pid, season) => (idx.byPid.get(pid) || []).some((x) => x.s === season);

/**
 * The world's deals in week `week` (the week being entered): an array of moves
 * (empty outside the windows, or before the pool has loaded).
 */
export function worldMarketWeek(state, week = (state?.currentWeek || 0) + 1) {
  const world = state?.world;
  if (!world || !worldPoolReady()) return [];
  const season = state.currentSeason || world.season || 1;
  const win = aiTransferWindow(week, season);
  if (!win) return [];
  const { clubs, abroad } = worldSquadsNow(state, season, week);
  const ids = [...clubs.keys()].sort();
  if (ids.length < 4) return [];
  const idx = worldIndex(world);
  const r = seeded(hashStr(`worldMarket|${season}|${week}`));
  const rating = (id) => world.teams?.[id]?.rating ?? 60;
  const abroadRating = new Map([...abroad].map(([id, list]) => [id, top16(list) + 1.5]));
  const ratingOf = (id) => (clubs.has(id) ? rating(id) : abroadRating.get(id) ?? 60);
  const squadOf = (id) => clubs.get(id) || abroad.get(id) || [];
  const taken = new Set();
  const moves = [];
  const move = (pid, from, to, extra) => {
    const list = squadOf(from);
    const i = list.findIndex((x) => x.pid === pid);
    const [x] = i >= 0 ? list.splice(i, 1) : [];
    if (x && clubs.has(to)) clubs.get(to).push(x);
    taken.add(pid);
    moves.push({ id: pid, from: str(from), to: str(to), s: season, w: week, ...extra });
  };
  // Everyone who could move, by line
  const byPos = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const [club, list] of [...clubs, ...abroad]) for (const x of list) (byPos[x.row.position] || byPos.MID).push({ ...x, club });
  for (const k of POS) byPos[k].sort((a, b) => (a.pid < b.pid ? -1 : 1));
  // …and by the country of their club (half of every shortlist is looked for at home)
  const byNat = new Map();
  for (const k of POS)
    for (const x of byPos[k]) {
      const nat = world.teams?.[x.club]?.nationality;
      if (!nat) continue;
      if (!byNat.has(nat)) byNat.set(nat, { GK: [], DEF: [], MID: [], FWD: [] });
      byNat.get(nat)[k].push(x);
    }

  // ── Signings by need ──
  const deals = Math.round(ids.length * (win === "summer" ? 0.055 : 0.03));
  const weight = ids.map((id) => Math.pow(Math.max(1, rating(id) - 50), 1.6));
  const wTotal = weight.reduce((s, v) => s + v, 0);
  const pickClub = () => {
    let t = r() * wTotal;
    for (let i = 0; i < ids.length; i++) {
      t -= weight[i];
      if (t <= 0) return ids[i];
    }
    return ids[ids.length - 1];
  };
  for (let d = 0; d < deals; d++) {
    const buyer = pickClub();
    const squad = clubs.get(buyer);
    if (!squad || squad.length >= MAX_SQUAD) continue;
    const br = rating(buyer);
    const by = lines(squad);
    let pos = null;
    let need = -Infinity;
    for (const k of POS) {
      const bar = by[k][XI[k] - 1] ?? 40;
      const n = (br - bar) + Math.max(0, SHAPE[k] - by[k].length) * 4 + r() * 3;
      if (n > need) {
        need = n;
        pos = k;
      }
    }
    const bar = by[pos][XI[pos] - 1] ?? 40;
    const lo = Math.max(bar + 1, br - 6);
    const hi = br + 7;
    const budget = maxFeeFor(br);
    const buyerNat = world.teams?.[buyer]?.nationality;
    const list = byPos[pos];
    let best = null;
    let bestScore = -Infinity;
    const homeList = (buyerNat && byNat.get(buyerNat)?.[pos]) || [];
    for (let k = 0; k < 260 && list.length; k++) {
      const from = k % 2 === 0 && homeList.length ? homeList : list;
      const c = from[Math.floor(r() * from.length)];
      if (c.club === buyer || taken.has(c.pid) || movedThisSeason(idx, c.pid, season)) continue;
      const row = c.row;
      const ovr = row.overall || 50;
      if (ovr < lo || ovr > hi || (row.age || 25) > 31) continue;
      if (ratingOf(c.club) > br + 1.5) continue; // big clubs don't sell down
      const value = row.value_eur || 0;
      if (value > budget) continue;
      const seller = squadOf(c.club);
      if (seller.length <= MIN_SQUAD) continue;
      if (lines(seller)[pos].length <= MIN_LINE[pos]) continue;
      const young = (row.age || 25) <= 23 ? Math.max(0, (row.potential || ovr) - ovr) * 0.3 : 0;
      // Clubs know their own league best: most deals stay in the country
      const home = buyerNat && world.teams?.[c.club]?.nationality === buyerNat ? 4 : 0;
      const score = ovr + young + home - Math.max(0, (row.age || 25) - 28) * 1.2 + r() * 3;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) continue;
    const fee = roundFee(Math.max(5e4, (best.row.value_eur || 0) * (0.95 + r() * 0.45)));
    move(best.pid, best.club, buyer, { fee });
  }

  // ── Clearing out: crowded squads sell their fringe players on ──
  for (const id of ids) {
    const squad = clubs.get(id);
    if (!squad || squad.length <= MAX_SQUAD - 2 || r() > 0.5) continue;
    const fringe = [...squad].filter((x) => !taken.has(x.pid) && !movedThisSeason(idx, x.pid, season)).sort((a, b) => (a.row.overall || 0) - (b.row.overall || 0))[0];
    if (!fringe) continue;
    const ovr = fringe.row.overall || 50;
    const dest = ids.filter((o) => o !== id && (clubs.get(o)?.length || 0) < 26 && Math.abs(rating(o) - ovr) <= 4);
    if (!dest.length) continue;
    const to = pickNear(dest, world, id, r);
    move(fringe.pid, id, to, { fee: roundFee((fringe.row.value_eur || 0) * (0.5 + r() * 0.3)) });
  }

  // ── Loans: big clubs' young players out to play ──
  const loans = Math.round(ids.length * (win === "summer" ? 0.02 : 0.012));
  const big = ids.filter((id) => rating(id) >= 72);
  for (let d = 0; d < loans && big.length; d++) {
    const from = big[Math.floor(r() * big.length)];
    const squad = clubs.get(from);
    if (!squad || squad.length <= MIN_SQUAD + 2) continue;
    const br = rating(from);
    const order = [...squad].sort((a, b) => (b.row.overall || 0) - (a.row.overall || 0));
    const kids = order.slice(18).filter((x) => (x.row.age || 25) <= 21 && !taken.has(x.pid) && !movedThisSeason(idx, x.pid, season) && (x.row.overall || 0) <= br - 6);
    if (!kids.length) continue;
    const kid = kids[Math.floor(r() * kids.length)];
    const ovr = kid.row.overall || 50;
    if (lines(squad)[kid.row.position || "MID"].length <= MIN_LINE[kid.row.position || "MID"] + 1) continue;
    const dest = ids.filter((o) => o !== from && (clubs.get(o)?.length || 0) < MAX_SQUAD - 2 && rating(o) >= ovr - 2 && rating(o) <= ovr + 6);
    if (!dest.length) continue;
    const to = pickNear(dest, world, from, r);
    move(kid.pid, from, to, { fee: 0, loan: true, until: season });
  }
  return moves;
}

/** The world after the week's deals (unchanged when there were none). */
export function withWorldMarket(state, world, week = (state?.currentWeek || 0) + 1) {
  if (!world) return world;
  let deals = [];
  try {
    deals = worldMarketWeek({ ...state, world }, week);
  } catch (e) {
    console.warn("World market:", e);
  }
  if (!deals.length) return world;
  return { ...world, moves: [...(world.moves || []), ...deals] };
}

/**
 * Next season's ratings of the world's database clubs, from their squads:
 * the best 16 now (this season) against the best 16 next season (a year
 * older, after this season's deals, loans back home). Clubs whose squads are
 * too thin keep the usual drift. { [clubId]: rating }.
 */
export function worldRatingUpdates(state) {
  const world = state?.world;
  if (!world || !worldPoolReady()) return {};
  const season = state.currentSeason || world.season || 1;
  const sl = (state.matches || []).reduce((mx, m) => (m.isCup ? mx : Math.max(mx, m.week || 0)), 0) || 38;
  const now = worldSquadsNow(state, season, sl).clubs;
  const next = worldSquadsNow({ ...state, currentSeason: season + 1 }, season + 1, 1).clubs;
  const out = {};
  for (const [id, list] of now) {
    const t = world.teams?.[id];
    if (!t || t.dbId == null || list.length < 14) continue;
    const after = next.get(id) || [];
    if (after.length < 11) continue;
    const drift = ((hashStr(`${season + 1}|${id}|form`) % 100) / 100 - 0.5) * 0.6;
    const delta = clamp(top16(after) - top16(list), -3.5, 3.5);
    out[id] = Math.round(clamp((t.rating || 60) + delta + drift, 45, 92) * 10) / 10;
  }
  return out;
}

/**
 * Fold moves from more than WORLD_MOVES_KEEP_SEASONS seasons ago into
 * world.homes (the club each of those players is at now), keeping the save
 * small. Their old seasons then replay at that club.
 */
export function compactWorldMoves(world, season) {
  const old = (world?.moves || []).filter((x) => x.s < season - WORLD_MOVES_KEEP_SEASONS);
  if (!old.length) return world;
  const keep = world.moves.filter((x) => x.s >= season - WORLD_MOVES_KEEP_SEASONS);
  const homes = { ...(world.homes || {}) };
  const byPid = new Map();
  for (const x of old) {
    const k = str(x.id);
    if (!byPid.has(k)) byPid.set(k, []);
    byPid.get(k).push(x);
  }
  for (const [pid, list] of byPid) {
    list.sort((a, b) => a.s - b.s || a.w - b.w);
    const base = homes[pid] != null ? homes[pid] : list[0].from;
    const club = clubOfAt(base, list, season - WORLD_MOVES_KEEP_SEASONS, 1);
    if (club != null) homes[pid] = club;
  }
  return { ...world, moves: keep, homes };
}

/**
 * The career league's AI clubs shopping abroad this week: a few bids for
 * world players (deterministic). GameContext reads the players' records and
 * dispatches AI_WORLD_SIGNINGS. [{ teamId, pid, from, fee }]
 */
export function leagueWorldBids(state, week = state?.currentWeek || 1) {
  const world = state?.world;
  if (!world || !worldPoolReady() || !state.teams?.length) return [];
  const season = state.currentSeason || 1;
  if (!aiTransferWindow(week, season)) return [];
  if (state.aiWorldWeek === `${season}|${week}`) return [];
  const r = seeded(hashStr(`leagueWorld|${season}|${week}`));
  const ai = state.teams.filter((t) => String(t.id) !== String(state.playerTeam) && !t.guest && (t.players || []).length >= 11 && (t.players || []).length < 30 && (t.budget || 0) >= 1e6);
  if (!ai.length) return [];
  const { clubs, abroad } = worldSquadsNow(state, season, week);
  const idx = worldIndex(world);
  const byPos = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const [club, list] of [...clubs, ...abroad]) {
    if (list.length <= MIN_SQUAD) continue;
    for (const x of list) (byPos[x.row.position] || byPos.MID).push({ ...x, club });
  }
  const bids = [];
  const n = 1 + Math.floor(r() * 2);
  const taken = new Set();
  for (let d = 0; d < n; d++) {
    const team = ai[Math.floor(r() * ai.length)];
    if (bids.some((b) => b.teamId === String(team.id))) continue;
    const players = team.players || [];
    const by = { GK: [], DEF: [], MID: [], FWD: [] };
    for (const p of players) (by[p.position] || by.MID).push(p.overall || 50);
    for (const k of POS) by[k].sort((a, b) => b - a);
    const strength = [...players].map((p) => p.overall || 50).sort((a, b) => b - a).slice(0, 16);
    const tr = strength.reduce((s, v) => s + v, 0) / Math.max(1, strength.length);
    let pos = "MID";
    let need = -Infinity;
    for (const k of POS) {
      const v = tr - (by[k][XI[k] - 1] ?? 40) + Math.max(0, SHAPE[k] - by[k].length) * 4 + r() * 3;
      if (v > need) {
        need = v;
        pos = k;
      }
    }
    const bar = by[pos][XI[pos] - 1] ?? 40;
    const budget = Math.min((team.budget || 0) * 0.35, maxFeeFor(tr + 1.5));
    const list = byPos[pos];
    let best = null;
    for (let k = 0; k < 220 && list.length; k++) {
      const c = list[Math.floor(r() * list.length)];
      const row = c.row;
      const ovr = row.overall || 50;
      if (taken.has(c.pid) || movedThisSeason(idx, c.pid, season)) continue;
      if (ovr <= bar || ovr > tr + 6 || (row.age || 25) > 31) continue;
      const from = clubs.has(c.club) ? world.teams?.[c.club]?.rating ?? 60 : top16(abroad.get(c.club) || []) + 1.5;
      if (from > tr + 3) continue;
      if ((row.value_eur || 0) > budget || (row.value_eur || 0) < 1e5) continue;
      if (!best || ovr > (best.row.overall || 0)) best = c;
    }
    if (!best) continue;
    taken.add(best.pid);
    bids.push({ teamId: String(team.id), pid: best.pid, from: best.club, fee: roundFee((best.row.value_eur || 0) * (1 + r() * 0.3)) });
  }
  return bids;
}
