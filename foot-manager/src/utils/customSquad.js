/**
 * customSquad.js — building a custom club's squad (Custom Team → Squad step).
 *
 *  - The budget is what an average club of the chosen league has in its squad:
 *    the mean total transfer value of the league's squads. (A club's cash
 *    `budget` — max(5M, avg_overall × 200k), ≈ £15M even in the Premier
 *    League — can't buy 15 players, so it's what the club starts with in the
 *    bank instead; see startingBudget.)
 *  - Every squad-builder signing costs 75% of the player's transfer value
 *    (SQUAD_DISCOUNT = 25% off), market and created players alike.
 *  - Created players are priced with the same curve real players follow
 *    (fitted to the FC26 data the database is built from: value by OVR at
 *    prime age × an age curve × a small position factor), so a 90-OVR
 *    creation costs about what a 90-OVR player does. Skill moves / weak foot
 *    stars and badges multiply that (traitValueMult, badgeValueMult). The
 *    result is the player's ordinary `value` field, and the game only ever
 *    scales value (training: × 1.06 per OVR point; season aging:
 *    × (1 + 0.1·Δ); awards: × (1 + 0.1·n)), never rebuilds it from OVR, so
 *    the premium stays with him for his career. (`valuePremium` records it.)
 *  - Created players may list up to two secondary positions that suit the
 *    primary one (SECONDARY_OPTIONS); they go in `originalPositions` like a
 *    real player's ("ST, LW") and get matching `positionRatings`.
 *  - Auto-fill aims at the league's usual squad level, prefers 19–28 year
 *    olds and keeps a balanced shape within budget.
 *  - The club replaces the league's lowest-rated side (lowestRatedTeam: the
 *    lowest OVR the team list shows, shownTeamOvr; ties by squad level).
 *  - applySquadToWorld removes picked players from the clubs they came from;
 *    each club is paid and promotes a generated replacement in that position.
 *
 * Pure: no React, no database. Safe to import from gameState.js.
 */
import { generatedSquadRows } from "./world";
import { niceMoney } from "./clubScale";
import { sellerAfterSale } from "./aiTransfers";
import { seeded } from "./sim";
import { hashStr } from "./fictional";
import { getBadgePower } from "./badgeSystem";

export const SQUAD_MIN = 15;
export const SQUAD_MAX = 22;
export const SQUAD_DISCOUNT = 0.25;
/** "25% off" — for UI text. */
export const DISCOUNT_PCT = Math.round(SQUAD_DISCOUNT * 100);
export const CREATE_AGE = [16, 38];
export const CREATE_OVR = [40, 99];
export const POSITIONS = ["GK", "DEF", "MID", "FWD"];

/** Detailed roles the creator offers, with the group each belongs to. */
export const ROLES = [
  { id: "GK", group: "GK", label: "Goalkeeper" },
  { id: "CB", group: "DEF", label: "Centre-back" },
  { id: "LB", group: "DEF", label: "Left-back" },
  { id: "RB", group: "DEF", label: "Right-back" },
  { id: "CDM", group: "MID", label: "Holding mid" },
  { id: "CM", group: "MID", label: "Central mid" },
  { id: "CAM", group: "MID", label: "Attacking mid" },
  { id: "LM", group: "MID", label: "Left mid" },
  { id: "RM", group: "MID", label: "Right mid" },
  { id: "LW", group: "FWD", label: "Left wing" },
  { id: "RW", group: "FWD", label: "Right wing" },
  { id: "ST", group: "FWD", label: "Striker" },
];
export const roleGroup = (role) => ROLES.find((r) => r.id === role)?.group || "MID";

/**
 * Secondary positions a created player may also list, by primary role (at
 * most MAX_SECONDARY). Keepers have none; nobody else can list GK, and
 * attackers can't list defensive roles.
 */
export const MAX_SECONDARY = 2;
export const SECONDARY_OPTIONS = {
  GK: [],
  CB: ["LB", "RB", "CDM"],
  LB: ["CB", "RB", "LM"],
  RB: ["CB", "LB", "RM"],
  CDM: ["CB", "CM"],
  CM: ["CDM", "CAM", "LM", "RM"],
  CAM: ["CM", "LW", "RW", "ST"],
  LM: ["LW", "RM", "LB", "CM"],
  RM: ["RW", "LM", "RB", "CM"],
  LW: ["LM", "RW", "ST", "CAM"],
  RW: ["RM", "LW", "ST", "CAM"],
  ST: ["CAM", "LW", "RW"],
};
/** The secondary roles kept for this primary: allowed, unique, at most two. */
export function validSecondaries(role, list) {
  const allowed = SECONDARY_OPTIONS[role] || [];
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (allowed.includes(r) && !out.includes(r) && out.length < MAX_SECONDARY) out.push(r);
  }
  return out;
}

/** Play styles: how the six face stats spread around the overall. */
export const STYLES = [
  { id: "balanced", label: "Balanced", bias: {} },
  { id: "pace", label: "Pacey", bias: { pace: 7, physical: -2, passing: -2 } },
  { id: "technical", label: "Technical", bias: { dribbling: 5, passing: 4, physical: -5 } },
  { id: "power", label: "Powerful", bias: { physical: 7, shooting: 2, pace: -4, dribbling: -3 } },
];

// Nations a created player can come from, each with its flag (regional-
// indicator emoji; England / Scotland / Wales use their subdivision flags).
const tagFlag = (code) => `\u{1F3F4}${[...code].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join("")}\u{E007F}`;
const isoFlag = (iso) => String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
export const NATION_FLAGS = {
  England: tagFlag("gbeng"), Scotland: tagFlag("gbsct"), Wales: tagFlag("gbwls"), Ireland: isoFlag("IE"),
  Spain: isoFlag("ES"), France: isoFlag("FR"), Germany: isoFlag("DE"), Italy: isoFlag("IT"), Portugal: isoFlag("PT"),
  Netherlands: isoFlag("NL"), Belgium: isoFlag("BE"), Denmark: isoFlag("DK"), Sweden: isoFlag("SE"), Norway: isoFlag("NO"),
  Poland: isoFlag("PL"), Croatia: isoFlag("HR"), Serbia: isoFlag("RS"), Turkey: isoFlag("TR"),
  Brazil: isoFlag("BR"), Argentina: isoFlag("AR"), Uruguay: isoFlag("UY"), Colombia: isoFlag("CO"), Mexico: isoFlag("MX"),
  "United States": isoFlag("US"), Nigeria: isoFlag("NG"), Ghana: isoFlag("GH"), Senegal: isoFlag("SN"), Morocco: isoFlag("MA"),
  Japan: isoFlag("JP"), "Korea Republic": isoFlag("KR"),
};
/** A nation's flag emoji (white flag when unknown). */
export const nationFlag = (n) => NATION_FLAGS[n] || "\u{1F3F3}\u{FE0F}";
const foldName = (s) => {
  let t = String(s || "");
  try {
    t = t.normalize("NFD").replace(/[̀-ͯ]/g, "");
  } catch {
    /* engines without normalize: compare as typed */
  }
  return t.toLowerCase();
};
/** Alphabetical, ignoring case and accents. */
export const NATIONS = Object.keys(NATION_FLAGS).sort((a, b) => {
  const x = foldName(a);
  const y = foldName(b);
  return x < y ? -1 : x > y ? 1 : 0;
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

// ── Value / wage curves ─────────────────────────────────────────────────────
// Median value (€) of 24–29 year-olds at each overall in the FC26 data.
const VALUE_AT = [
  [45, 50_000], [50, 65_000], [55, 150_000], [60, 330_000], [63, 600_000], [65, 830_000],
  [68, 1_400_000], [70, 1_800_000], [72, 2_600_000], [74, 4_400_000], [76, 8_000_000],
  [78, 15_000_000], [80, 22_500_000], [82, 31_500_000], [84, 46_000_000], [86, 70_000_000],
  [88, 93_000_000], [90, 122_500_000], [91, 150_000_000],
];
// Median weekly wage at each overall.
const WAGE_AT = [
  [45, 450], [50, 500], [55, 650], [60, 950], [62, 1_100], [64, 1_800], [66, 3_000], [68, 6_000],
  [70, 8_000], [72, 14_000], [74, 21_000], [76, 27_000], [78, 38_000], [80, 57_000], [82, 72_000],
  [84, 100_000], [86, 145_000], [88, 175_000], [90, 260_000],
];
// Value of an age relative to a 24–29 year-old of the same overall.
const AGE_VALUE = {
  16: 2.0, 17: 2.0, 18: 2.0, 19: 1.95, 20: 1.9, 21: 1.85, 22: 1.8, 23: 1.58, 24: 1.3, 25: 1.13,
  26: 1.04, 27: 0.94, 28: 0.83, 29: 0.81, 30: 0.79, 31: 0.65, 32: 0.6, 33: 0.45, 34: 0.31,
  35: 0.25, 36: 0.18, 37: 0.17, 38: 0.16,
};
const POS_VALUE = { GK: 0.8, DEF: 0.95, MID: 1, FWD: 1.08 };

/** Log-linear interpolation over [x, y] anchors; geometric extrapolation at the ends. */
function curve(anchors, x, upStep, downStep) {
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  if (x <= first[0]) return first[1] * Math.pow(downStep, first[0] - x);
  if (x >= last[0]) return last[1] * Math.pow(upStep, x - last[0]);
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i];
    if (x <= x1) {
      const [x0, y0] = anchors[i - 1];
      const t = (x - x0) / (x1 - x0);
      return Math.exp(Math.log(y0) + t * (Math.log(y1) - Math.log(y0)));
    }
  }
  return last[1];
}

/** Potential a player of this age/overall usually has (FC26 medians). */
export const typicalPotential = (overall, age) => clamp(Math.round(overall + Math.max(0, (28 - age) * 1.7)), overall, 99);

/** OVR the badges are worth in matches (badgeSystem's match bonus, max +2.5). */
const badgeOvr = (badges) => Math.min(2.5, getBadgePower({ badges }) * 0.18);

// ── Trait premiums (created players) ────────────────────────────────────────
/** Value premium per badge, by level. */
export const BADGE_PREMIUM = { bronze: 0.02, silver: 0.05, gold: 0.09, diamond: 0.15 };
/** Badges can add at most this much (+100%: e.g. seven diamonds). */
export const BADGE_PREMIUM_CAP = 1.0;
/** Value multiplier for a set of badges ({ id: level }). */
export function badgeValueMult(badges) {
  const sum = Object.values(badges || {}).reduce((s, lvl) => s + (BADGE_PREMIUM[lvl] || 0), 0);
  return 1 + Math.min(BADGE_PREMIUM_CAP, sum);
}
// 3★ is the norm (no premium); fewer stars cost a little less, more cost more
const SKILL_MULT = { 1: 0.94, 2: 0.97, 3: 1, 4: 1.06, 5: 1.15 };
const WEAK_FOOT_MULT = { 1: 0.94, 2: 0.97, 3: 1, 4: 1.06, 5: 1.13 };
/** Value multiplier for skill moves and weak foot stars (1–5). */
export function traitValueMult(skillMoves = 3, weakFoot = 3) {
  const sm = clamp(Math.round(Number(skillMoves) || 3), 1, 5);
  const wf = clamp(Math.round(Number(weakFoot) || 3), 1, 5);
  return SKILL_MULT[sm] * WEAK_FOOT_MULT[wf];
}

const roundMoney = (v) => {
  const a = Math.abs(v);
  const step = a >= 10_000_000 ? 100_000 : a >= 1_000_000 ? 25_000 : a >= 100_000 ? 5_000 : 500;
  return Math.max(step, Math.round(v / step) * step);
};

/**
 * Transfer value of a player with this profile: the OVR/age/position curve,
 * potential above what's usual for the age costs extra, and badges and skill
 * moves / weak foot stars multiply it (badgeValueMult, traitValueMult).
 */
export function playerValue({ overall = 60, age = 25, position = "MID", potential, badges, skillMoves = 3, weakFoot = 3 } = {}) {
  const ovr = clamp(Number(overall) || 60, 30, 99);
  const a = clamp(Math.round(Number(age) || 25), 16, 38);
  const typical = typicalPotential(Math.round(ovr), a);
  const pot = potential == null ? typical : Number(potential);
  const potMult = clamp(Math.pow(1.05, pot - typical), 0.75, 2.5);
  const v = curve(VALUE_AT, ovr, 1.18, 0.9) * (AGE_VALUE[a] ?? 0.16) * (POS_VALUE[position] || 1) * potMult * badgeValueMult(badges) * traitValueMult(skillMoves, weakFoot);
  return roundMoney(Math.max(25_000, v));
}

/** Weekly wage for a player with this profile. */
export function playerWage({ overall = 60, age = 25, badges } = {}) {
  const ovr = clamp(Number(overall) || 60, 30, 99) + badgeOvr(badges);
  const a = Number(age) || 25;
  const ageMult = a <= 19 ? 0.6 : a <= 21 ? 0.8 : a >= 34 ? 0.85 : 1;
  const w = curve(WAGE_AT, ovr, 1.12, 0.95) * ageMult;
  return Math.max(500, Math.round(w / 100) * 100);
}

/** What the squad builder charges: 75% of the transfer value (25% off). */
export const squadPrice = (p) => Math.round((Number(p?.value ?? p?.value_eur) || 100_000) * (1 - SQUAD_DISCOUNT));

// ── Budget ──────────────────────────────────────────────────────────────────
/**
 * The squad budget for a league: the mean transfer value of its clubs'
 * squads. `rows` are the league's team rows (resolveTierRows), `playerRows`
 * any player rows/objects with team_id (or teamId) and value_eur (or value).
 * Generated clubs without rows are valued from their generated squads.
 *   → { budget, clubBudget, clubs }
 * clubBudget: the mean cash a club of this league starts with (the game's
 * max(5M, avg_overall × 200k)).
 */
export function leagueBudget(rows, playerRows) {
  const byTeam = new Map();
  const wagesByTeam = new Map();
  for (const p of playerRows || []) {
    const k = String(p.team_id ?? p.teamId);
    byTeam.set(k, (byTeam.get(k) || 0) + (Number(p.value_eur ?? p.value) || 0));
    wagesByTeam.set(k, (wagesByTeam.get(k) || 0) + (Number(p.wage_eur ?? p.wage) || 0));
  }
  const squadValue = (r) => {
    const v = byTeam.get(String(r.team_id));
    if (v) return v;
    if (r.generated) return generatedSquadRows(r, r.nationality).reduce((s, p) => s + p.value_eur, 0);
    return 0;
  };
  const values = (rows || []).map(squadValue).filter((v) => v > 0);
  const budget = values.length ? niceMoney(mean(values)) : 50_000_000;
  const cash = (rows || []).map((r) => Math.max(5_000_000, Math.round((Number(r.avg_overall) || 60) * 200_000)));
  const clubBudget = cash.length ? niceMoney(mean(cash)) : 10_000_000;
  // Wages: no more a week than the league's richest club pays (its income can't carry more)
  const bills = (rows || []).map((r) => wagesByTeam.get(String(r.team_id)) || (r.generated ? generatedSquadRows(r, r.nationality).reduce((s, p) => s + (p.wage_eur || 0), 0) : 0)).filter((v) => v > 0);
  const wageBudget = bills.length ? Math.ceil(Math.max(...bills) / 1000) * 1000 : null;
  return { budget, clubBudget, wageBudget, clubs: (rows || []).length };
}

/** The squad's weekly wage bill. */
export const squadWages = (players) => (players || []).reduce((s, p) => s + (Number(p.wage) || 0), 0);

/**
 * Cash the custom club starts with: a normal club's money plus what the squad
 * didn't use — at most one more club budget, so an unspent squad budget
 * (hundreds of millions in a top flight) can't flood the club's finances.
 */
export const carriedOver = (clubBudget, budgetLeft) => Math.min(Math.max(0, budgetLeft || 0), Math.max(0, clubBudget || 0));
export const startingBudget = (clubBudget, budgetLeft) => Math.max(0, Math.round((clubBudget || 0) + carriedOver(clubBudget, budgetLeft)));

// ── Squad checks ────────────────────────────────────────────────────────────
export function positionCounts(players) {
  const c = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const p of players || []) c[POSITIONS.includes(p.position) ? p.position : "MID"]++;
  return c;
}

export const squadSpent = (players) => (players || []).reduce((s, p) => s + (p.squadPrice ?? squadPrice(p)), 0);

/**
 * Everything the builder's header and confirm button need.
 *   → { count, spent, left, positions, canConfirm, problems: [string], warnings: [string] }
 */
export function squadSummary(players, budget, wageBudget = null) {
  const count = (players || []).length;
  const spent = squadSpent(players);
  const left = (budget || 0) - spent;
  const wages = squadWages(players);
  const positions = positionCounts(players);
  const problems = [];
  if (count < SQUAD_MIN) problems.push(`Pick at least ${SQUAD_MIN} players (${SQUAD_MIN - count} more)`);
  if (count > SQUAD_MAX) problems.push(`At most ${SQUAD_MAX} players`);
  if (left < 0) problems.push("Over budget");
  if (wageBudget > 0 && wages > wageBudget) problems.push("Wage bill over the league's limit");
  const ids = (players || []).map((p) => String(p.id));
  if (new Set(ids).size !== ids.length) problems.push("A player is in the squad twice");
  const warnings = [];
  if (!positions.GK) warnings.push("No goalkeeper");
  else if (positions.GK < 2 && count >= SQUAD_MIN) warnings.push("Only one goalkeeper");
  if (count && positions.DEF < 4) warnings.push("Fewer than 4 defenders");
  return { count, spent, left, wages, wageBudget: wageBudget > 0 ? wageBudget : null, wagesLeft: wageBudget > 0 ? wageBudget - wages : null, positions, canConfirm: !problems.length, problems, warnings };
}

/** Can one more player at this price (and wage) join? → null or the reason. */
export function cannotAdd(players, budget, price, wage = 0, wageBudget = null) {
  if ((players || []).length >= SQUAD_MAX) return `Squad full (${SQUAD_MAX})`;
  if (squadSpent(players) + price > budget) return "Not enough budget";
  if (wageBudget > 0 && squadWages(players) + (Number(wage) || 0) > wageBudget) return "Wage bill too high";
  return null;
}

// ── Market players ──────────────────────────────────────────────────────────
/**
 * A world player joining the squad: the converted game player with a fresh
 * contract, the price paid and where he came from (needed to take him off
 * that club when the career starts).
 */
export function marketPick(player) {
  const price = squadPrice(player);
  return {
    ...player,
    id: String(player.id),
    contract: 3,
    squadPrice: price,
    squadSource: "market",
    squadFrom: { teamId: player.teamId != null ? String(player.teamId) : null, teamName: player.teamName || "" },
  };
}

// ── Created players ─────────────────────────────────────────────────────────
let saltCounter = 0;
/**
 * A fresh salt for created-player ids: "cp<time><counter>" never matches a
 * database id (numbers), a generated one (numbers) or academy/replacement ids.
 * The screen turns it into a look seed (customTeam/lookSeed.js); faces are
 * drawn from the player id, so a created player's id is that seed.
 */
export const newCreateSalt = () => `cp${Date.now().toString(36)}${(saltCounter++).toString(36)}`;

export const DEFAULT_SPEC = {
  name: "",
  nationality: "England",
  age: 21,
  role: "CM",
  overall: 70,
  potential: null, // null → typical for the age
  foot: "Right",
  style: "balanced",
  skillMoves: 3,
  weakFoot: 3,
  look: { skin: 2, hair: 0, hairStyle: 1, beard: false },
  badges: {},
  secondary: [], // up to two roles from SECONDARY_OPTIONS[role]
};

/** Normalised creator spec (clamped numbers, known role/style). */
export function normSpec(spec = {}) {
  const s = { ...DEFAULT_SPEC, ...spec, look: { ...DEFAULT_SPEC.look, ...(spec.look || {}) }, badges: { ...(spec.badges || {}) } };
  s.age = clamp(Math.round(Number(s.age) || 21), CREATE_AGE[0], CREATE_AGE[1]);
  s.overall = clamp(Math.round(Number(s.overall) || 60), CREATE_OVR[0], CREATE_OVR[1]);
  if (!ROLES.some((r) => r.id === s.role)) s.role = "CM";
  if (!STYLES.some((x) => x.id === s.style)) s.style = "balanced";
  s.potential = s.potential == null ? null : clamp(Math.round(Number(s.potential)), s.overall, 99);
  s.skillMoves = clamp(Math.round(Number(s.skillMoves) || 3), 1, 5);
  s.weakFoot = clamp(Math.round(Number(s.weakFoot) || 3), 1, 5);
  s.foot = s.foot === "Left" ? "Left" : "Right";
  s.name = String(s.name || "").trim().slice(0, 28);
  s.secondary = validSecondaries(s.role, s.secondary);
  return s;
}

/** Price, value and wage of a spec — what the creator shows before adding. */
export function specPricing(spec) {
  const s = normSpec(spec);
  const position = roleGroup(s.role);
  const potential = s.potential ?? typicalPotential(s.overall, s.age);
  const value = playerValue({ overall: s.overall, age: s.age, position, potential, badges: s.badges, skillMoves: s.skillMoves, weakFoot: s.weakFoot });
  const wage = playerWage({ overall: s.overall, age: s.age, badges: s.badges });
  const premium = Math.round(badgeValueMult(s.badges) * traitValueMult(s.skillMoves, s.weakFoot) * 1000) / 1000;
  return { value, wage, price: squadPrice({ value }), potential, position, premium };
}

// ── Position ratings (created players) ──────────────────────────────────────
// Where each role plays: depth (own goal → attack) and whether it's wide.
const ROLE_SPOT = {
  GK: [0, 0], CB: [1, 0], LB: [1, 1], RB: [1, 1], LWB: [1.5, 1], RWB: [1.5, 1],
  CDM: [2, 0], CM: [2.5, 0], LM: [2.5, 1], RM: [2.5, 1], CAM: [3, 0],
  LW: [3.5, 1], RW: [3.5, 1], CF: [3.5, 0], ST: [4, 0],
};
// FIFA rating keys → the role they are
const RATING_KEYS = {
  LS: "ST", ST: "ST", RS: "ST", LW: "LW", LF: "CF", CF: "CF", RF: "CF", RW: "RW",
  LAM: "CAM", CAM: "CAM", RAM: "CAM", LM: "LM", LCM: "CM", CM: "CM", RCM: "CM", RM: "RM",
  LWB: "LWB", LDM: "CDM", CDM: "CDM", RDM: "CDM", RWB: "RWB", LB: "LB", LCB: "CB", CB: "CB", RCB: "CB", RB: "RB", GK: "GK",
};
const sideOf = (r) => (/^L/.test(r) ? "L" : /^R/.test(r) ? "R" : "C");
const roleDistance = (a, b) => {
  const [da, wa] = ROLE_SPOT[a] || ROLE_SPOT.CM;
  const [db, wb] = ROLE_SPOT[b] || ROLE_SPOT.CM;
  const flank = wa && wb && sideOf(a) !== sideOf(b) ? 0.3 : 0; // other wing
  return Math.abs(da - db) + (wa !== wb ? 0.6 : 0) + flank;
};
/**
 * FIFA-style position ratings for a created player: his overall in his
 * primary role, one less in each secondary, and less the further a role is
 * from them (measured from the primary, or from a secondary + half a step;
 * never above overall − 2), keepers outside goal / outfielders in goal very low.
 */
export function createdPositionRatings(role, secondary = [], overall = 60) {
  const o = clamp(Math.round(Number(overall) || 60), 1, 99);
  const mine = [role, ...validSecondaries(role, secondary)];
  const out = {};
  for (const [key, r] of Object.entries(RATING_KEYS)) {
    let v;
    if (r === role) v = o;
    else if (mine.includes(r)) v = o - 1;
    else if (role === "GK") v = r === "GK" ? o : Math.round(o * 0.35);
    else if (r === "GK") v = Math.round(o * 0.3);
    else {
      const d = Math.min(roleDistance(role, r), ...mine.slice(1).map((m) => roleDistance(m, r) + 0.5));
      v = Math.min(o - 2, Math.round(o - 3 * d * (1 + d)));
    }
    out[key] = clamp(v, 10, 99);
  }
  return out;
}

// Face stats around the overall for each role (same idea as generatedSquadRows)
const ROLE_BIAS = {
  GK: { pace: -15, shooting: -35, passing: -20, dribbling: -25, defending: -30, physical: 0 },
  CB: { pace: -4, shooting: -20, passing: -6, dribbling: -12, defending: 8, physical: 6 },
  LB: { pace: 5, shooting: -16, passing: -2, dribbling: -4, defending: 4, physical: 0 },
  RB: { pace: 5, shooting: -16, passing: -2, dribbling: -4, defending: 4, physical: 0 },
  CDM: { pace: -4, shooting: -8, passing: 2, dribbling: -2, defending: 4, physical: 4 },
  CM: { pace: -2, shooting: -3, passing: 5, dribbling: 2, defending: -6, physical: 0 },
  CAM: { pace: 0, shooting: 2, passing: 5, dribbling: 5, defending: -25, physical: -6 },
  LM: { pace: 6, shooting: -3, passing: 2, dribbling: 4, defending: -18, physical: -4 },
  RM: { pace: 6, shooting: -3, passing: 2, dribbling: 4, defending: -18, physical: -4 },
  LW: { pace: 8, shooting: 0, passing: 0, dribbling: 6, defending: -30, physical: -6 },
  RW: { pace: 8, shooting: 0, passing: 0, dribbling: 6, defending: -30, physical: -6 },
  ST: { pace: 4, shooting: 6, passing: -6, dribbling: 1, defending: -32, physical: 4 },
};
const STATS = ["pace", "shooting", "passing", "dribbling", "defending", "physical"];

function faceStats(spec, id) {
  const r = seeded(hashStr(`stats|${id}`));
  const bias = ROLE_BIAS[spec.role] || {};
  const style = STYLES.find((x) => x.id === spec.style)?.bias || {};
  const out = {};
  for (const k of STATS) out[k] = clamp(Math.round(spec.overall + (bias[k] || 0) + (style[k] || 0) + (r() - 0.5) * 6), 20, 99);
  return out;
}

function detailedFrom(st, spec, id) {
  const r = seeded(hashStr(`detail|${id}`));
  const v = (base, off = 0) => clamp(Math.round(base + off + (r() - 0.5) * 6), 10, 99);
  const gk = spec.role === "GK";
  const o = spec.overall;
  return {
    attacking_crossing: v(st.passing, -2),
    attacking_finishing: v(st.shooting, 1),
    attacking_heading_accuracy: v((st.shooting + st.physical) / 2, -2),
    attacking_short_passing: v(st.passing, 2),
    attacking_volleys: v(st.shooting, -5),
    skill_dribbling: v(st.dribbling),
    skill_curve: v((st.passing + st.shooting) / 2, -3),
    skill_fk_accuracy: v((st.passing + st.shooting) / 2, -6),
    skill_long_passing: v(st.passing, -3),
    skill_ball_control: v(st.dribbling, 2),
    movement_acceleration: v(st.pace),
    movement_sprint_speed: v(st.pace),
    movement_agility: v((st.pace + st.dribbling) / 2),
    movement_reactions: v(o),
    movement_balance: v(st.dribbling, -3),
    power_shot_power: v(st.shooting, 3),
    power_jumping: v(st.physical),
    power_stamina: v(st.physical, 2),
    power_strength: v(st.physical),
    power_long_shots: v(st.shooting, -3),
    mentality_aggression: v((st.physical + st.defending) / 2),
    mentality_interceptions: v(st.defending),
    mentality_positioning: v(st.shooting, -1),
    mentality_vision: v(st.passing, 1),
    mentality_penalties: v(st.shooting, -2),
    mentality_composure: v(o, -2),
    defending_marking_awareness: v(st.defending),
    defending_standing_tackle: v(st.defending, 1),
    defending_sliding_tackle: v(st.defending, -2),
    goalkeeping_diving: gk ? v(o, 2) : 10,
    goalkeeping_handling: gk ? v(o) : 10,
    goalkeeping_kicking: gk ? v(o, -5) : 10,
    goalkeeping_positioning: gk ? v(o) : 10,
    goalkeeping_reflexes: gk ? v(o, 3) : 10,
  };
}

/**
 * A created player in the game's normal player shape.
 *   spec: { name, nationality, age, role, overall, potential?, foot, style,
 *           skillMoves, weakFoot, look: { skin, hair, hairStyle, beard }, badges }
 *   opts.id: the player id — pass lookSeed(spec.look, newCreateSalt()) so the
 *   face matches the look (customTeam/lookSeed.js); reuse it when editing.
 */
/** Height and weight: the ones chosen with his look (height in cm, build 0..4), else what was drawn for him. */
export const bodyOf = ({ height, build }, cm, kg) => (height ? { heightCm: height, weightKg: Math.round(((height - 100) * (0.84 + (build ?? 2) * 0.05))) } : { heightCm: cm, weightKg: kg });

export function createCustomPlayer(spec, opts = {}) {
  const s = normSpec(spec);
  const id = String(opts.id || `${opts.salt || newCreateSalt()}_0`);
  const { value, wage, price, potential, position, premium } = specPricing(s);
  const st = faceStats(s, id);
  const r = seeded(hashStr(`body|${id}`));
  const name = s.name || "New Player";
  const parts = name.split(" ");
  return {
    id,
    name: parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(" ")}` : name,
    fullName: name,
    position,
    originalPositions: [s.role, ...s.secondary].join(", "),
    age: s.age,
    overall: s.overall,
    potential,
    ...st,
    value,
    wage,
    contract: 3,
    morale: 80,
    fitness: 100,
    suspended: 0,
    suspensionAge: 0,
    injured: 0,
    yellowCardAccumulation: 0,
    nationality: s.nationality,
    preferredFoot: s.foot,
    ...bodyOf(opts, Math.round((position === "GK" ? 189 : position === "DEF" ? 184 : 178) + (r() - 0.5) * 12), Math.round(70 + r() * 16)),
    skillMoves: s.skillMoves,
    weakFoot: s.weakFoot,
    internationalReputation: s.overall >= 85 ? 3 : s.overall >= 75 ? 2 : 1,
    workRate: "Medium/Medium",
    playerFaceUrl: "",
    playerTags: "",
    playerTraits: "",
    positionRatings: createdPositionRatings(s.role, s.secondary, s.overall),
    jerseyNumber: 0,
    teamId: "",
    teamName: "",
    leagueId: null,
    leagueName: "",
    detailedAttrs: detailedFrom(st, s, id),
    badges: { ...s.badges },
    teamHistory: [],
    look: { ...s.look },
    isCreated: true,
    // badges × skill moves × weak foot premium already in `value` (kept by
    // the game's multiplicative value updates)
    valuePremium: premium,
    creatorSpec: s,
    squadPrice: price,
    squadSource: "created",
  };
}

// ── League level ────────────────────────────────────────────────────────────
const teamKey = (p) => {
  const k = p?.team_id ?? p?.teamId ?? p?.row?.team_id;
  return k == null || k === "" ? null : String(k);
};
/** A squad's strength: mean OVR of its best 16 (world.js squadRating). */
export function squadLevel(overalls, top = 16) {
  const best = [...(overalls || [])].map(Number).filter((n) => n > 0).sort((a, b) => b - a).slice(0, top);
  return best.length ? Math.round((best.reduce((s, x) => s + x, 0) / best.length) * 10) / 10 : null;
}
/** team id → squad level, from any player rows/objects that carry their club (team_id / teamId / row.team_id). */
export function teamLevels(players, top = 16) {
  const by = new Map();
  for (const p of players || []) {
    const k = teamKey(p);
    if (k == null) continue;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(Number(p.overall) || 0);
  }
  const out = new Map();
  for (const [k, list] of by) if (list.length >= 11) out.set(k, squadLevel(list, top));
  return out;
}
/** The league's usual squad level (mean of its clubs' best-16 averages), or null. */
export function leagueSquadLevel(players, top = 16) {
  const levels = [...teamLevels(players, top).values()].filter((v) => v != null);
  return levels.length ? Math.round(mean(levels) * 10) / 10 : null;
}

/**
 * The OVR the club pickers show for a club row (LeagueSelectScreen's team
 * list: Math.round(avg_overall)); null when the row has none.
 */
export const shownTeamOvr = (row) => {
  const a = Number(row?.avg_overall);
  return a > 0 ? Math.round(a) : null;
};

/**
 * The club a custom side replaces: the league's lowest-rated, by the OVR the
 * team list shows (shownTeamOvr), so the club named is the one the player sees
 * at the bottom. Ties → lower raw avg_overall → lower squad level (best-16
 * average; avg_overall + 1.5 without player rows) → team id. Rows without an
 * avg_overall are ranked by squad level − 1.5. → the row (or null for no rows).
 */
export function lowestRatedTeam(rows, players) {
  const levels = teamLevels(players);
  const keyOf = (r) => {
    const avg = Number(r.avg_overall) > 0 ? Number(r.avg_overall) : null;
    const lvl = levels.get(String(r.team_id)) ?? (avg ?? 62) + 1.5;
    const raw = avg ?? lvl - 1.5;
    return [Math.round(raw), raw, lvl];
  };
  let best = null;
  for (const r of rows || []) {
    const k = keyOf(r);
    let less = !best;
    if (best) {
      const i = k.findIndex((v, j) => v !== best.k[j]);
      less = i >= 0 ? k[i] < best.k[i] : String(r.team_id) < String(best.row.team_id);
    }
    if (less) best = { row: r, k };
  }
  return best ? best.row : null;
}
/**
 * A brand-new club's starting reputation: just under the league's lowest
 * (the other clubs' reputations), so its fan base, ground and standing start
 * at the bottom of the league. Never under the game's floor of 30.
 */
export const NEW_CLUB_REP_GAP = 2;
export function newClubReputation(otherReps) {
  const reps = (otherReps || []).map(Number).filter((r) => r > 0);
  if (!reps.length) return 30;
  return Math.max(30, Math.min(...reps) - NEW_CLUB_REP_GAP);
}
/** Squad level of one club (for "replaces X (level)" text). */
export const teamLevelOf = (row, players) => (row ? teamLevels(players).get(String(row.team_id)) ?? (Number(row.avg_overall) || 62) + 1.5 : null);

// ── Auto-fill ───────────────────────────────────────────────────────────────
const AUTO_SHAPE = { GK: 2, DEF: 6, MID: 6, FWD: 4 };
// First choices per group (the rest of each group are back-ups)
const AUTO_STARTERS = { GK: 1, DEF: 4, MID: 4, FWD: 2 };
// Roles a balanced 18 holds before more of the same are frowned on
const ROLE_CAP = { GK: 2, CB: 3, LB: 1, RB: 1, CDM: 2, CM: 2, CAM: 1, LM: 1, RM: 1, LW: 1, RW: 1, ST: 2 };
/** Ages auto-fill looks for (no penalty inside). */
export const AUTO_AGES = [19, 28];

/** OVR-points penalty auto-fill gives an age: next to none 19–28, rising fast from 31. */
export function autoAgePenalty(age) {
  const a = Number(age) || 25;
  if (a < 18) return 6;
  if (a < AUTO_AGES[0]) return 2;
  if (a <= AUTO_AGES[1]) return Math.max(0, a - 24) * 0.3; // a nudge towards the younger end
  if (a <= 30) return (a - AUTO_AGES[1]) * 1.5; // 29: 1.5, 30: 3
  return 3 + (a - 30) * 3.5; // 31: 6.5, 32: 10, 33: 13.5 …
}

const itemPrice = (p) => (p.price != null ? p.price : squadPrice(p));
const itemRole = (p) => {
  const r = String(p.role || p.originalPositions || "").split(",")[0].trim();
  return r || p.position;
};

/**
 * Fill the squad up to `target` (default 18) with a balanced shape, within
 * the money left. Each place aims at the league's level: first choices a
 * little above `targetOvr`, back-ups a little below, so the squad's best-16
 * average lands near the league's. Ages 19–28 are preferred and 31+ heavily
 * penalised, so it isn't a squad of veterans about to retire. Money is shared
 * between the open places (first choices weighted higher); a place may go
 * over its share only when enough is left for the rest at the cheapest prices.
 *   pool items: id / position / overall / age / value (or price) [/ role]
 *   toPick: item → squad player (default marketPick, for game-shaped players)
 *   opts.targetOvr: the league's squad level (leagueSquadLevel); defaults to
 *   the level of the pool's own clubs, else its 80th-percentile OVR.
 * Returns the picks to add.
 */
export function autoFill(pool, current, budget, target = 18, toPick = marketPick, opts = {}) {
  const picked = [...(current || [])];
  const ids = new Set(picked.map((p) => String(p.id)));
  const counts = positionCounts(picked);
  const roleCount = {};
  for (const p of picked) roleCount[itemRole(p)] = (roleCount[itemRole(p)] || 0) + 1;

  let T = Number(opts.targetOvr);
  if (!(T > 0)) {
    T = leagueSquadLevel(pool);
    if (!(T > 0)) {
      const o = (pool || []).map((p) => Number(p.overall) || 0).sort((a, b) => a - b);
      T = o.length ? o[Math.floor(o.length * 0.8)] : 65;
    }
  }

  // Open places, GK first, first choices before back-ups
  const slots = [];
  for (const pos of POSITIONS) {
    for (let i = counts[pos]; i < AUTO_SHAPE[pos]; i++) slots.push({ pos, starter: i < AUTO_STARTERS[pos] });
  }
  slots.sort((a, b) => (a.pos === "GK" && a.starter ? -1 : b.pos === "GK" && b.starter ? 1 : 0) || (b.starter ? 1 : 0) - (a.starter ? 1 : 0));
  const free = Math.min(SQUAD_MAX, Math.max(target, SQUAD_MIN)) - picked.length;
  const open = slots.slice(0, Math.max(0, free));
  while (open.length < free) open.push({ pos: POSITIONS[1 + (open.length % 3)], starter: false });
  const weight = (s) => (s.starter ? 1.6 : 0.7);

  const byPos = {};
  for (const p of pool || []) {
    if (ids.has(String(p.id))) continue;
    (byPos[p.position] ||= []).push(p);
  }
  // Cheapest prices per position (reserve for the places still to fill)
  const cheapest = {};
  for (const pos of POSITIONS) cheapest[pos] = (byPos[pos] || []).map(itemPrice).sort((a, b) => a - b);
  const reserveFor = (rest) => {
    const used = {};
    return rest.reduce((s, sl) => {
      const k = (used[sl.pos] = (used[sl.pos] || 0) + 1);
      return s + (cheapest[sl.pos][k - 1] ?? 0);
    }, 0);
  };

  // Wages (opts.wageBudget): the same idea — a share each, the cheapest kept back for the rest
  const wageBudget = Number(opts.wageBudget) > 0 ? Number(opts.wageBudget) : null;
  const wageOf = (p) => Number(p.wage) || 0;
  const cheapestWage = {};
  for (const pos of POSITIONS) cheapestWage[pos] = (byPos[pos] || []).map(wageOf).sort((a, b) => a - b);
  const wageReserveFor = (rest) => {
    const used = {};
    return rest.reduce((s, sl) => {
      const k = (used[sl.pos] = (used[sl.pos] || 0) + 1);
      return s + (cheapestWage[sl.pos][k - 1] ?? 0);
    }, 0);
  };
  let wagesLeft = wageBudget != null ? wageBudget - squadWages(picked) : Infinity;

  const out = [];
  let left = (budget || 0) - squadSpent(picked);
  for (let i = 0; i < open.length; i++) {
    const slot = open[i];
    const rest = open.slice(i + 1);
    const share = (left * weight(slot)) / open.slice(i).reduce((s, x) => s + weight(x), 0);
    const cap = left - reserveFor(rest);
    const wageShare = wageBudget != null ? (wagesLeft * weight(slot)) / open.slice(i).reduce((s, x) => s + weight(x), 0) : Infinity;
    const wageCap = wageBudget != null ? wagesLeft - wageReserveFor(rest) : Infinity;
    const want = slot.starter ? T + 1.5 : T - 3;
    let choice = null;
    let bestScore = Infinity;
    for (const p of byPos[slot.pos] || []) {
      if (ids.has(String(p.id))) continue;
      const price = itemPrice(p);
      if (price > cap) continue;
      const wage = wageOf(p);
      if (wage > wageCap) continue;
      const d = (Number(p.overall) || 0) - want;
      let score = d < 0 ? -d : d * 0.35;
      score += autoAgePenalty(p.age);
      if (price > share) score += Math.log2(price / Math.max(1, share)) * 4;
      const role = itemRole(p);
      if ((roleCount[role] || 0) >= (ROLE_CAP[role] ?? 2)) score += 3;
      score += (price / Math.max(1, share)) * 0.05; // cheaper breaks ties
      if (wage > wageShare) score += Math.log2(wage / Math.max(1, wageShare)) * 3;
      if (score < bestScore) {
        bestScore = score;
        choice = p;
      }
    }
    if (!choice) continue;
    const pick = toPick(choice);
    ids.add(String(pick.id));
    roleCount[itemRole(choice)] = (roleCount[itemRole(choice)] || 0) + 1;
    left -= pick.squadPrice ?? itemPrice(choice);
    wagesLeft -= Number(pick.wage) || wageOf(choice);
    out.push(pick);
  }
  return out;
}

// ── Finishing the squad ─────────────────────────────────────────────────────
/** Squad numbers: keep a player's own if free, otherwise the lowest free one (1–99). */
export function assignShirtNumbers(players) {
  const used = new Set();
  const out = (players || []).map((p) => {
    const n = Number(p.jerseyNumber) || 0;
    if (n > 0 && n < 100 && !used.has(n)) {
      used.add(n);
      return p;
    }
    return { ...p, jerseyNumber: 0 };
  });
  let next = 1;
  return out.map((p) => {
    if (p.jerseyNumber) return p;
    while (used.has(next)) next++;
    used.add(next);
    return { ...p, jerseyNumber: next };
  });
}

/** What onComplete hands over: shirt numbers sorted out, totals computed. */
export function finalizeSquad(players, budget, clubBudget) {
  const list = assignShirtNumbers(players);
  const spent = squadSpent(list);
  const budgetLeft = (budget || 0) - spent;
  return { players: list, spent, budgetLeft, budget, wages: squadWages(list), startingBudget: startingBudget(clubBudget, budgetLeft) };
}

export const squadAverageOverall = (players) => Math.round(mean((players || []).map((p) => Number(p.overall) || 50)) || 50);

/** A player built by the squad builder (already in game shape — no DB conversion). */
export const isBuiltSquadPlayer = (p) => !!p && (p.squadSource === "market" || p.squadSource === "created");

/**
 * The squad as it joins the custom club: the club's id/name on each player
 * and a team history that starts there (the previous club, if any, is kept
 * as a closed entry before it).
 */
export function prepareSquadForTeam(players, team, { season = 1, week = 1 } = {}) {
  const tid = String(team?.id ?? "");
  const entry = { teamId: tid, teamName: team?.name || "", teamColor: team?.teamColor || "", teamLogoUrl: team?.teamLogoUrl || "", startSeason: season, startWeek: week };
  return (players || []).map((p) => ({
    ...p,
    teamId: tid,
    teamName: entry.teamName,
    teamHistory: [{ ...entry }],
  }));
}

/**
 * Take the squad's players off every other club. Accepts the teams array or a
 * state (returns the same kind). Each selling club is paid the price and, if
 * left short, gets a generated replacement (aiTransfers.sellerAfterSale).
 *   opts.customTeamId  the custom club (left alone)
 *   opts.makePlayer    (position, [lo, hi]) => player, for replacements
 */
export function applySquadToWorld(teamsOrState, players, opts = {}) {
  const isState = teamsOrState && !Array.isArray(teamsOrState);
  const teams = isState ? teamsOrState.teams || [] : teamsOrState || [];
  const keep = opts.customTeamId != null ? String(opts.customTeamId) : null;
  const picks = (players || []).filter((p) => p && p.id != null);
  if (!picks.length) return teamsOrState;
  const ids = new Set(picks.map((p) => String(p.id)));
  let changed = false;
  const next = teams.map((t) => {
    if (keep != null && String(t.id) === keep) return t;
    if (!(t.players || []).some((p) => ids.has(String(p.id)))) return t;
    changed = true;
    let team = t;
    for (const p of picks) {
      if (!(team.players || []).some((x) => String(x.id) === String(p.id))) continue;
      // The club is paid and promotes a replacement in the same position (it never plays a man short)
      team = sellerAfterSale(team, p, p.squadPrice ?? squadPrice(p), { makePlayer: opts.makePlayer, season: opts.season ?? 1, week: opts.week ?? 1, replace: opts.replace !== false });
    }
    return team;
  });
  if (!changed) return teamsOrState;
  return isState ? { ...teamsOrState, teams: next } : next;
}

/** Transfer-history lines for the squad's market signings (type IN). */
export function squadTransferHistory(players, team, { season = 1, week = 1 } = {}) {
  return (players || [])
    .filter((p) => p.squadSource === "market")
    .map((p) => ({
      type: "IN",
      playerName: p.name,
      playerId: p.id,
      position: p.position,
      overall: p.overall,
      age: p.age,
      amount: p.squadPrice ?? squadPrice(p),
      week,
      season,
      timestamp: Date.now(),
      fromTeam: p.squadFrom?.teamName || "Unknown",
      fromTeamId: p.squadFrom?.teamId ?? null,
      toTeam: team?.name || "Unknown",
      toTeamId: team?.id != null ? String(team.id) : null,
    }));
}
