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
 * Best XI for a formation (global greedy over every slot/player pair).
 * @param opts.score optional (player, slot) => base score; defaults to the
 *                   player's rating in that role. Natural fits, keepers in
 *                   goal and fitness are always factored in on top: each
 *                   rating is taken at today's condition (effectiveOverall.js)
 *                   and a player under 75% is rested when a comparable
 *                   fresher option exists (fitness.js selectionPenalty).
 * @returns [{ slot, player }]
 */
export function autoPickXI(players, formation, opts = {}) {
  const slots = getFormationSlots(formation);
  const pool = (players || []).filter((p) => p && !p.injured && !p.suspended && !p.loanedOut);
  const out = slots.map((slot) => ({ slot, player: null }));
  const base = typeof opts.score === "function" ? opts.score : (p, slot) => positionRating(p, slot.role);
  // Global greedy over every (slot, player) pair: natural fits and fitness
  // break ties, so a midfielder isn't dropped into centre-back just because
  // that slot was filled first.
  const pairs = [];
  slots.forEach((slot, i) => {
    for (const p of pool) {
      let score = base(p, slot);
      if (isNaturalIn(p, slot.role)) score += 1.5;
      if (slot.group === "GK" && p.position !== "GK") score -= 40;
      if (slot.group !== "GK" && p.position === "GK") score -= 40;
      if (p.fitness != null) score -= selectionPenalty(p.fitness, positionRating(p, slot.role));
      pairs.push({ i, p, score });
    }
  });
  pairs.sort((a, b) => b.score - a.score);
  const used = new Set();
  for (const { i, p } of pairs) {
    if (out[i].player || used.has(p.id)) continue;
    out[i].player = p;
    used.add(p.id);
  }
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
 * @returns { formation, xi, score }
 */
export function bestFormationXI(players, opts = {}) {
  const formations = opts.formations?.length ? opts.formations : FORMATION_LIST;
  const value = typeof opts.score === "function" ? opts.score : (p, slot) => effectiveRating(positionRating(p, slot.role), p.fitness);
  let best = null;
  for (const f of formations) {
    const xi = autoPickXI(players, f, { score: opts.score });
    const avg = xi.reduce((s, e) => s + (e.player ? value(e.player, e.slot) : 0), 0) / 11;
    const total = avg + (opts.bonus ? opts.bonus(f) || 0 : 0);
    if (!best || total > best.score + 1e-9) best = { formation: f, xi, score: total };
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
 * today's condition (fitness-adjusted ratings), with the club's earned
 * familiarity as a small edge. Deterministic: same squad + same familiarity
 * record → same formation and XI, whatever is currently selected.
 * @returns { formation, xi, score }
 */
export function autoPickFormation(players, familiarity = {}, opts = {}) {
  return bestFormationXI(players, { ...opts, bonus: (f) => formationFamiliarityBonus(familiarity, f) });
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
