/**
 * formations.js — one source of truth for formation slots, role codes and
 * position-specific ratings.
 *
 * Every formation is 11 slots ordered GK → DEF → MID → FWD (the same order as
 * getFormationPositions / matchChoreography.getSlots). Each slot has a FIFA
 * style role code (LB, CB, CDM, CAM, ST …) used to look up a player's rating
 * in that role, so anyone can play anywhere — at a cost.
 */
import { getSlots } from "./matchChoreography";
import { getFormationPositions } from "./matchSimulation";
import { selectionPenalty } from "./fitness";
import { effectiveRating, selectionScore } from "./effectiveOverall";

export const FORMATION_LIST = ["4-4-2", "4-3-3", "4-2-3-1", "4-5-1", "3-5-2", "3-4-3", "3-3-4", "5-3-2", "5-4-1", "5-2-3"];

export const FORMATION_STYLE = {
  "4-4-2": "Balanced",
  "4-3-3": "Attacking",
  "4-2-3-1": "Balanced",
  "4-5-1": "Defensive",
  "3-5-2": "Balanced",
  "3-4-3": "Attacking",
  "3-3-4": "Very attacking",
  "5-3-2": "Defensive",
  "5-4-1": "Very defensive",
  "5-2-3": "Counter",
};

const GROUP_ROLES = {
  GK: ["GK"],
  DEF: ["LB", "LCB", "CB", "RCB", "RB", "LWB", "RWB"],
  MID: ["CDM", "LDM", "RDM", "LCM", "CM", "RCM", "LM", "RM", "CAM", "LAM", "RAM"],
  FWD: ["ST", "LS", "RS", "CF", "LW", "RW"],
};

export const ROLE_GROUP = Object.fromEntries(
  Object.entries(GROUP_ROLES).flatMap(([g, roles]) => roles.map((r) => [r, g])),
);

function roleFor(group, depth, lateral, peers) {
  const wide = lateral < 20 || lateral > 80;
  const left = lateral < 50;
  if (group === "GK") return "GK";
  if (group === "DEF") {
    if (wide) return peers >= 5 ? (left ? "LWB" : "RWB") : left ? "LB" : "RB";
    if (lateral < 45) return "LCB";
    if (lateral > 55) return "RCB";
    return "CB";
  }
  if (group === "MID") {
    if (wide) return left ? "LM" : "RM";
    if (depth <= 42) return lateral < 45 ? "LDM" : lateral > 55 ? "RDM" : "CDM";
    if (depth >= 58) return lateral < 35 ? "LAM" : lateral > 65 ? "RAM" : "CAM";
    return lateral < 42 ? "LCM" : lateral > 58 ? "RCM" : "CM";
  }
  if (lateral < 30) return "LW";
  if (lateral > 70) return "RW";
  return lateral < 46 ? "LS" : lateral > 54 ? "RS" : "ST";
}

const cache = {};
/**
 * @returns [{ id, role, group, x, y }] — x: 0 left → 100 right touchline,
 *          y: 0 own goal → 100 opponent goal
 */
export function getFormationSlots(formation) {
  if (cache[formation]) return cache[formation];
  const coords = getSlots(formation);
  const groups = getFormationPositions(formation);
  const counts = {};
  groups.forEach((g) => (counts[g] = (counts[g] || 0) + 1));
  const used = {};
  const slots = coords.map(([depth, lateral], i) => {
    const group = groups[i] || "MID";
    const role = roleFor(group, depth, lateral, counts[group]);
    used[role] = (used[role] || 0) + 1;
    const id = used[role] > 1 ? `${role}${used[role]}` : role;
    return { id, role, group, x: lateral, y: depth };
  });
  cache[formation] = slots;
  return slots;
}

const baseRole = (role) => role.replace(/\d+$/, "");
const lookupKey = (role) => {
  const r = baseRole(role);
  // FIFA ratings use LDM/RDM/LAM/RAM/LS/RS too, so most map directly
  return r;
};

/** The player's rating in their best (natural) role. */
export function naturalRating(player) {
  const pr = player?.positionRatings;
  if (pr && Object.keys(pr).length) return Math.max(...Object.values(pr).map(Number).filter((n) => !Number.isNaN(n)));
  return player?.overall || 50;
}

function attributeRole(player, group) {
  const a = (k) => player?.[k] ?? 50;
  switch (group) {
    case "GK":
      return player.position === "GK" ? player.overall : Math.round(18 + a("physical") * 0.12);
    case "DEF":
      return a("defending") * 0.55 + a("physical") * 0.25 + a("pace") * 0.1 + a("passing") * 0.1;
    case "MID":
      return a("passing") * 0.35 + a("dribbling") * 0.25 + a("defending") * 0.12 + a("shooting") * 0.1 + a("physical") * 0.18;
    default:
      return a("shooting") * 0.45 + a("pace") * 0.2 + a("dribbling") * 0.25 + a("physical") * 0.1;
  }
}

const GROUP_GAP = { GK: { DEF: 30, MID: 32, FWD: 34 }, DEF: { MID: 3, FWD: 8, GK: 35 }, MID: { DEF: 3, FWD: 3, GK: 35 }, FWD: { MID: 3, DEF: 9, GK: 36 } };

/**
 * A position's level as it is now (development since the ratings were set
 * included — what the engine and auto-pick use), or null when the player has
 * no rating for it.
 */
export function livePositionRating(player, pos) {
  const pr = player?.positionRatings;
  if (!pr || !pos) return null;
  const k = String(pos).trim().toUpperCase();
  const key = pr[k] != null ? k : pr[k.replace(/^[LR]/, "")] != null ? k.replace(/^[LR]/, "") : null;
  return key ? positionRating(player, key) : null;
}

/**
 * Effective overall of `player` in `role` (a slot role code such as "LB" or
 * a group "DEF"). Uses the player's FIFA position ratings, shifted by any
 * development since, and falls back to attributes for generated players.
 */
export function positionRating(player, role) {
  if (!player) return 0;
  const overall = player.overall || 50;
  const group = ROLE_GROUP[baseRole(role)] || (GROUP_ROLES[role] ? role : "MID");
  const pr = player.positionRatings;
  const key = lookupKey(role);
  if (pr && pr[key] != null) {
    // Every position moves with the player's development since the ratings were set
    const drift = overall - naturalRating(player);
    return Math.max(15, Math.min(99, Math.round(Number(pr[key]) + drift)));
  }
  if (group === player.position) return overall;
  const gap = GROUP_GAP[player.position]?.[group] ?? 6;
  const natural = attributeRole(player, player.position);
  const target = attributeRole(player, group);
  const est = overall + (target - natural) * 0.6;
  return Math.max(15, Math.min(overall - gap, Math.round(est)));
}

/**
 * A player's rating in `role` at today's condition, for the line-up screens:
 * { base, eff, drop }. `base` is the role rating (positionRating), `eff` the
 * same fitness curve as effectiveOverall.js applied to it, rounded the same
 * way and never above `base`, so a natural striker shows exactly what his
 * squad chip shows ("84↓1") on the bench and at ST. The live engine plays the
 * same number (sideQuality: role rating − fatiguePenalty).
 * Without a role it falls back to the player's overall (= overallToday).
 */
export function roleRatingToday(player, role, fitness = player?.fitness) {
  if (!player) return { base: 0, eff: 0, drop: 0 };
  const base = role ? positionRating(player, role) : player.overall || 0;
  const eff = Math.min(base, Math.round(effectiveRating(base, fitness)));
  return { base, eff, drop: Math.max(0, base - eff) };
}

/** Rating penalty band for UI colouring. */
export function fitLevel(player, role) {
  const diff = (player?.overall || 0) - positionRating(player, role);
  if (diff <= 1) return "natural";
  if (diff <= 4) return "accomplished";
  if (diff <= 9) return "awkward";
  return "unconvincing";
}

export const FIT_COLOR = {
  natural: "#22C55E",
  accomplished: "#A3E635",
  awkward: "#F5B942",
  unconvincing: "#F0526B",
};

const CANON = { LCB: "CB", RCB: "CB", LDM: "CDM", RDM: "CDM", LCM: "CM", RCM: "CM", LAM: "CAM", RAM: "CAM", LS: "ST", RS: "ST" };

/** Does the player list this role among his real positions? */
export function isNaturalIn(player, role) {
  const r = baseRole(role);
  const want = CANON[r] || r;
  const list = String(player?.originalPositions || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!list.length) return ROLE_GROUP[r] === player?.position;
  return list.some((x) => (CANON[x] || x) === want);
}

/**
 * The assignment of rows to columns (rows ≤ columns) with the largest total
 * score: Hungarian algorithm, O(rows² × columns). @returns column per row.
 */
function bestAssignment(score) {
  const n = score.length;
  const m = n ? score[0].length : 0;
  if (!n || !m) return [];
  const INF = 1e18;
  const u = new Array(n + 1).fill(0);
  const v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0);
  const way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(INF);
    const used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = -score[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const out = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}

/**
 * Best XI for a formation: the eleven (and their slots) with the highest total
 * score — an exact assignment, so no swap of two players or of a starter for
 * a substitute can raise it.
 * @param opts.score optional (player, slot) => base score; defaults to the
 *                   player's rating in that role (the position rating, not
 *                   his overall). Each rating is taken at today's condition
 *                   (effectiveOverall.js, what the board's XI rating shows)
 *                   and a player under 75% is rested when a comparable
 *                   fresher option exists (fitness.js selectionPenalty).
 *                   Keepers stay in goal; a natural fit only breaks ties.
 * @returns [{ slot, player }]
 */
export function autoPickXI(players, formation, opts = {}) {
  const slots = getFormationSlots(formation);
  const pool = (players || []).filter((p) => p && !p.injured && !p.suspended && !p.loanedOut);
  const out = slots.map((slot) => ({ slot, player: null }));
  if (!pool.length) return out;
  const base = typeof opts.score === "function" ? opts.score : (p, slot) => positionRating(p, slot.role);
  const score = slots.map((slot) =>
    pool.map((p) => {
      let v = base(p, slot);
      if (isNaturalIn(p, slot.role)) v += 0.05;
      if (slot.group === "GK" && p.position !== "GK") v -= 40;
      if (slot.group !== "GK" && p.position === "GK") v -= 40;
      if (p.fitness != null) v -= selectionPenalty(p.fitness, positionRating(p, slot.role));
      return v;
    }),
  );
  // Fewer players than slots: fill what can be filled (columns ≥ rows)
  if (pool.length < slots.length) {
    const cols = slots.map((_, i) => i);
    const byPlayer = pool.map((_, j) => cols.map((i) => score[i][j]));
    bestAssignment(byPlayer).forEach((i, j) => {
      if (i >= 0) out[i].player = pool[j];
    });
    return out;
  }
  bestAssignment(score).forEach((j, i) => {
    if (j >= 0) out[i].player = pool[j];
  });
  return out;
}

/**
 * Try every formation and keep the one whose best XI scores highest.
 * @param opts.formations formations to consider (default: all)
 * @param opts.score      (player, slot) => score used both to pick and to
 *                        rate the XI (default: role rating at today's
 *                        condition, so a tired squad's shape is judged as it
 *                        would actually play)
 * @param opts.bonus      (formation) => extra points on the XI average, e.g.
 *                        tactical familiarity
 * @param opts.shownFirst rank by the XI rating as the board shows it
 *                        (rounded) first, the bonus only between equals
 * @returns { formation, xi, score, rating }
 */
export function bestFormationXI(players, opts = {}) {
  const formations = opts.formations?.length ? opts.formations : FORMATION_LIST;
  const value = typeof opts.score === "function" ? opts.score : (p, slot) => effectiveRating(positionRating(p, slot.role), p.fitness);
  let best = null;
  for (const f of formations) {
    const xi = autoPickXI(players, f, { score: opts.score });
    const avg = xi.reduce((s, e) => s + (e.player ? value(e.player, e.slot) : 0), 0) / 11;
    const total = avg + (opts.bonus ? opts.bonus(f) || 0 : 0);
    const rating = opts.shownFirst ? lineupRating(xi, { condition: true }) : 0;
    const better = !best || rating > best.rating || (rating === best.rating && total > best.score + 1e-9);
    if (better) best = { formation: f, xi, score: total, rating };
  }
  return best;
}

/** Familiarity a shape is assumed to have before the club has any record of it. */
export const NEUTRAL_FAMILIARITY = 45;

/**
 * Auto pick's tactical-familiarity edge for `formation`: half the match
 * engine's effect, clamped to [-1.5, +1]. Depends ONLY on the club's
 * recorded familiarity (earned in matches) — never on which shape happens to
 * be selected on screen — so an unrecorded shape (including the club's
 * starting one) and a shape merely tapped once (recorded at 45 by
 * UPDATE_LINEUP) are scored the same.
 */
export function formationFamiliarityBonus(familiarity, formation) {
  const v = Number(familiarity?.[formation]);
  const level = Number.isFinite(v) ? v : NEUTRAL_FAMILIARITY;
  return 0.5 * Math.max(-3, Math.min(2, (level - 60) / 20));
}

/**
 * The Tactics screen's Auto pick: the strongest shape + XI for this squad at
 * today's condition (fitness-adjusted position ratings) — the highest XI
 * rating the board can show; the club's earned familiarity only decides
 * between shapes that rate the same. Deterministic: same squad + same
 * familiarity record → same formation and XI, whatever is currently selected.
 * @returns { formation, xi, score, rating }
 */
export function autoPickFormation(players, familiarity = {}, opts = {}) {
  return bestFormationXI(players, { ...opts, shownFirst: true, bonus: (f) => formationFamiliarityBonus(familiarity, f) });
}

/**
 * A balanced substitutes' bench from the players not in the XI: a back-up
 * keeper first, then cover for each outfield line, then the best of the rest.
 * @returns player[] (at most `size`)
 */
export function pickBench(players, xiIds, size = 9) {
  const taken = new Set((xiIds || []).filter(Boolean));
  const pool = (players || [])
    .filter((p) => p && !taken.has(p.id) && !p.injured && !p.suspended && !p.loanedOut)
    // By quality at today's condition: a spent starter isn't the first option off the bench
    .sort((a, b) => selectionScore(b) - selectionScore(a));
  const bench = [];
  const add = (p) => {
    if (p && bench.length < size && !bench.includes(p)) bench.push(p);
  };
  add(pool.find((p) => p.position === "GK"));
  for (const g of ["DEF", "MID", "FWD"]) add(pool.find((p) => p.position === g && !bench.includes(p)));
  // The rest by quality, but outfielders before a third keeper
  for (const p of pool) if (p.position !== "GK") add(p);
  for (const p of pool) add(p);
  return bench;
}

/** Season form: average match rating, or null before a rated appearance. */
export function playerForm(player, season) {
  const st = player?.statistics?.[season];
  return st?.matchRatingCount ? st.matchRating / st.matchRatingCount : null;
}

/** Career form: his average match rating over every season he has played (null before any). */
export function careerForm(player) {
  let sum = 0;
  let n = 0;
  for (const st of Object.values(player?.statistics || {})) {
    if (!st?.matchRatingCount) continue;
    sum += st.matchRating || 0;
    n += st.matchRatingCount;
  }
  return n ? sum / n : null;
}

/**
 * Selection score for a "best XI by form": season match ratings (shrunk
 * towards an average 6.5 so one good cameo doesn't beat a season of 7.5s),
 * minus a penalty for playing out of position. Unrated players sit at 6.0;
 * the role rating only breaks ties.
 */
export function formSelectionScore(player, slot, season) {
  const st = player?.statistics?.[season];
  const n = st?.matchRatingCount || 0;
  const form = n ? ((st.matchRating || 0) + 6.5 * 2) / (n + 2) : 6.0;
  const eff = positionRating(player, slot.role);
  const misfit = Math.max(0, (player?.overall || 0) - eff);
  return form * 10 - misfit * 0.6 + eff * 0.05;
}

/** Team rating of an XI given slot assignments (true ratings; at today's condition with { condition: true }). */
export function lineupRating(entries, { condition = false } = {}) {
  const list = entries.filter((e) => e.player);
  if (!list.length) return 0;
  const r = (e) => (condition ? effectiveRating(positionRating(e.player, e.slot.role), e.player.fitness) : positionRating(e.player, e.slot.role));
  return Math.round(list.reduce((s, e) => s + r(e), 0) / 11);
}
