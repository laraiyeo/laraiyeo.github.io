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

/**
 * Best XI for a formation using role ratings (greedy, strongest slot first).
 * @returns [{ slot, player }]
 */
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

export function autoPickXI(players, formation) {
  const slots = getFormationSlots(formation);
  const pool = (players || []).filter((p) => !p.injured && !p.suspended && !p.loanedOut);
  const out = slots.map((slot) => ({ slot, player: null }));
  // Global greedy over every (slot, player) pair: natural fits and fitness
  // break ties, so a midfielder isn't dropped into centre-back just because
  // that slot was filled first.
  const pairs = [];
  slots.forEach((slot, i) => {
    for (const p of pool) {
      let score = positionRating(p, slot.role);
      if (isNaturalIn(p, slot.role)) score += 1.5;
      if (slot.group === "GK" && p.position !== "GK") score -= 40;
      if (p.fitness != null && p.fitness < 70) score -= (70 - p.fitness) * 0.3;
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

/** Team rating of an XI given slot assignments. */
export function lineupRating(entries) {
  const list = entries.filter((e) => e.player);
  if (!list.length) return 0;
  return Math.round(list.reduce((s, e) => s + positionRating(e.player, e.slot.role), 0) / 11);
}
