/**
 * academy.js
 *
 * Youth academy: prospect generation, the size of each summer's intake and
 * the manager's intake policy. Kept free of React so the game reducer and the
 * node tests can use it.
 *
 * Intake size (rollIntakeSize):
 *   • ceiling = academy capacity, which grows with the Youth Academy facility
 *     level: 10 at Lv 1 … 30 at Lv 10 (ACADEMY_MAX);
 *   • the expected share of that ceiling depends on the club (reputation),
 *     the youth budget and the Head of Youth (youth coach) — from ~35% for a
 *     small club with volunteers and no Head of Youth to ~85% for a giant
 *     with a big budget and a 5-star Head of Youth;
 *   • plus luck (about ±15% of the ceiling), so it is rarely the maximum.
 *
 * Intake policy (state.academySettings.intakeMode):
 *   • "keep"    — the intake joins and everyone stays until you release or
 *                 promote them (the original behaviour);
 *   • "release" — auto-release: when the new intake arrives every academy
 *                 player you haven't locked is let go first, so each summer
 *                 starts with a fresh group plus the ones you chose to keep.
 */

import { budgetIndex } from "./budgets";
import { getFacilityLevel, staffStars } from "./clubSystems";
import { staffRating } from "./staffRelativity";
import { createdPositionRatings } from "./customSquad";
import { poolFor } from "../data/namePools";
import { diff } from "./difficulty";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Most players an academy can hold (and the largest possible intake). */
export const ACADEMY_MAX = 30;
/** Players leave the academy the summer they turn this old. */
export const ACADEMY_LEAVE_AGE = 19;

/** Academy squad capacity for a Youth Academy facility level: 10 … 30. */
export function academyCapacity(level = 1) {
  const l = clamp(Math.round(level || 1), 1, 10);
  return Math.round(10 + ((l - 1) * (ACADEMY_MAX - 10)) / 9);
}

export const INTAKE_MODES = {
  keep: {
    label: "Keep all",
    icon: "people",
    desc: "New kids join every summer and everyone stays until you release or promote them.",
  },
  release: {
    label: "Auto-release",
    icon: "exit-outline",
    desc: "When the new intake arrives each summer, everyone you haven't locked is let go first. Lock the ones you want to keep.",
  },
};

export const intakeMode = (state) => (state?.academySettings?.intakeMode === "release" ? "release" : "keep");

/** The inputs that shape an intake, read from the game state. */
export function intakeContext(state, team) {
  const t = team || (state?.teams || []).find((x) => x.id === state?.playerTeam);
  return {
    level: getFacilityLevel(state?.facilities, "youthAcademy"),
    reputation: t?.reputation ?? 60,
    youthBudget: state ? budgetIndex(state, "youth") : 0, // 0..3
    youthCoachRating: staffRating(state, "youthCoach"),
    potShift: diff(state, "academyPot"), // the career's difficulty (difficulty.js)
  };
}

/**
 * Expected intake for a context: { min, max, ceiling, expected, share, factors }.
 * factors: [{ key, label, value (0..1), note }] for the Academy screen.
 */
export function intakeOutlook(ctx = {}) {
  const level = clamp(Math.round(ctx.level || 1), 1, 10);
  const ceiling = academyCapacity(level);
  const rep = clamp(((ctx.reputation ?? 60) - 50) / 45, 0, 1);
  const budget = clamp((ctx.youthBudget || 0) / 3, 0, 1);
  const hoy = clamp(staffStars(ctx.youthCoachRating || 0) / 5, 0, 1);
  const share = 0.35 + 0.5 * (rep * 0.4 + budget * 0.3 + hoy * 0.3);
  const min = clamp(Math.round(ceiling * (share - 0.15)), Math.min(3, ceiling), ceiling);
  const max = clamp(Math.round(ceiling * (share + 0.15)), min, ceiling);
  return {
    min,
    max,
    ceiling,
    expected: Math.round(ceiling * share),
    share,
    factors: [
      { key: "academy", label: "Academy level", value: (level - 1) / 9, note: `Lv ${level} · up to ${ceiling}` },
      { key: "club", label: "Club pull", value: rep, note: `Reputation ${Math.round(ctx.reputation ?? 60)}` },
      { key: "budget", label: "Youth budget", value: budget, note: ["Volunteers", "Some", "Decent", "Big"][clamp(ctx.youthBudget || 0, 0, 3)] },
      { key: "hoy", label: "Head of Youth", value: hoy, note: ctx.youthCoachRating ? `${staffStars(ctx.youthCoachRating)}★` : "None" },
    ],
  };
}

/** How many kids turn up this summer (min … max of intakeOutlook). */
export function rollIntakeSize(ctx = {}, rng = Math.random) {
  const o = intakeOutlook(ctx);
  // Luck: a triangular spread of ±15% of the ceiling around the expected share
  const luck = (rng() + rng() - 1) * 0.15;
  return clamp(Math.round(o.ceiling * (o.share + luck)), o.min, o.max);
}

/**
 * The summer intake for the manager's academy.
 * @param existing  current academy players (already a year older)
 * @param opts { ctx, mode: "keep"|"release", rng, season, team }
 * @returns { academyPlayers, newPlayers, released, agedOut, turnedAway, rolled, capacity }
 */
export function runAcademyIntake(existing = [], opts = {}) {
  const ctx = opts.ctx || {};
  const capacity = academyCapacity(ctx.level);
  // Too old for the academy: promote them at 16-18 or they move on
  const agedOut = existing.filter((p) => (p.age || 0) >= ACADEMY_LEAVE_AGE);
  let staying = existing.filter((p) => (p.age || 0) < ACADEMY_LEAVE_AGE);
  let released = [];
  if (opts.mode === "release") {
    released = staying.filter((p) => !p.locked);
    staying = staying.filter((p) => p.locked);
  }
  const rolled = rollIntakeSize(ctx, opts.rng || Math.random);
  const count = Math.min(rolled, Math.max(0, capacity - staying.length));
  const newPlayers = count > 0 ? generateAcademyPlayers(count, ctx.level || 1, { nationality: opts.nationality }) : [];
  newPlayers.forEach((p) => {
    if (ctx.potShift && p.academyPotential) p.academyPotential = clamp(p.academyPotential + ctx.potShift, (p.overall || 40) + 2, 99);
    if (opts.team) {
      p.teamId = opts.team.id;
      p.teamName = opts.team.name || opts.team.displayName || "";
    }
    if (opts.season != null) p.joinedSeason = opts.season;
  });
  return {
    academyPlayers: [...staying, ...newPlayers],
    newPlayers,
    released,
    agedOut,
    turnedAway: Math.max(0, rolled - count),
    rolled,
    capacity,
  };
}

const FIRST_NAMES = [
  "Marcus", "Kai", "Jude", "Bukayo", "Phil", "Cole", "Jamal", "Florian",
  "Eduardo", "Luis", "Carlos", "Miguel", "André", "Lucas", "Matheus",
  "Gabriel", "Rafael", "Daniel", "David", "Marco", "Leon", "Tim", "Felix",
  "Noah", "Emil", "Oscar", "Anton", "Hugo", "Ivan", "Nico", "Youssef",
  "Amine", "Karim", "Omar", "Ali", "Ibrahim", "Santiago", "Thiago", "Mateo",
  "Enzo", "Mathis", "Dylan",
];

const LAST_NAMES = [
  "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller",
  "Rodriguez", "Martinez", "Anderson", "Taylor", "Thomas", "Moore", "Silva",
  "Santos", "Oliveira", "Souza", "Costa", "Ferreira", "Müller", "Schmidt",
  "Fischer", "Weber", "Meyer", "Wagner", "Rossi", "Russo", "Ferrari",
  "Bianchi", "Romano", "Fernández", "López", "González", "Hernández",
  "Pérez", "Dubois", "Moreau", "Laurent", "Simon", "Leroy", "Van Dijk",
  "De Jong", "Jansen", "De Boer", "Smit",
];

export function generateYouthName(nationality, rng = Math.random) {
  // From the country's own names when it's known (data/namePools.js)
  const pool = nationality ? poolFor(nationality) : null;
  const firsts = pool?.first?.length ? pool.first : FIRST_NAMES;
  const lasts = pool?.last?.length ? pool.last : LAST_NAMES;
  const first = firsts[Math.floor(rng() * firsts.length)];
  const last = lasts[Math.floor(rng() * lasts.length)];
  return `${first} ${last}`;
}

// ── Roles, stats and nationality ────────────────────────────────────────────

/** The specific roles of each group, with how common each is among kids. */
const GROUP_ROLES = {
  GK: [["GK", 1]],
  DEF: [["CB", 5], ["LB", 2], ["RB", 2]],
  MID: [["CM", 4], ["CDM", 2], ["CAM", 2], ["LM", 1], ["RM", 1]],
  FWD: [["ST", 4], ["LW", 2], ["RW", 2]],
};
/** A second role a kid of each role often also plays. */
const SECOND_ROLE = { CB: ["CDM", "RB", "LB"], LB: ["LM", "CB"], RB: ["RM", "CB"], CDM: ["CM", "CB"], CM: ["CDM", "CAM"], CAM: ["CM", "ST"], LM: ["LW", "LB"], RM: ["RW", "RB"], ST: ["CAM", "LW", "RW"], LW: ["LM", "ST"], RW: ["RM", "ST"] };
/** Stat leanings per role (added to the overall when a kid's stats are drawn; weights for growth). */
const ROLE_LEAN = {
  GK: { pace: -10, shooting: -20, passing: -8, dribbling: -12, defending: -14, physical: 4 },
  CB: { pace: -3, shooting: -12, passing: -4, dribbling: -8, defending: 8, physical: 6 },
  LB: { pace: 5, shooting: -10, passing: -1, dribbling: -2, defending: 4, physical: 0 },
  RB: { pace: 5, shooting: -10, passing: -1, dribbling: -2, defending: 4, physical: 0 },
  CDM: { pace: -3, shooting: -6, passing: 2, dribbling: -2, defending: 5, physical: 4 },
  CM: { pace: -1, shooting: -2, passing: 5, dribbling: 2, defending: -3, physical: 0 },
  CAM: { pace: 1, shooting: 2, passing: 5, dribbling: 5, defending: -12, physical: -4 },
  LM: { pace: 6, shooting: -2, passing: 2, dribbling: 4, defending: -9, physical: -3 },
  RM: { pace: 6, shooting: -2, passing: 2, dribbling: 4, defending: -9, physical: -3 },
  LW: { pace: 7, shooting: 1, passing: 0, dribbling: 5, defending: -14, physical: -4 },
  RW: { pace: 7, shooting: 1, passing: 0, dribbling: 5, defending: -14, physical: -4 },
  ST: { pace: 4, shooting: 6, passing: -4, dribbling: 1, defending: -15, physical: 3 },
};
export const ACADEMY_STATS = ["pace", "shooting", "passing", "defending", "dribbling", "physical"];

function pickWeighted(list, rng) {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let t = rng() * total;
  for (const [v, w] of list) if ((t -= w) <= 0) return v;
  return list[0][0];
}

/** The role a kid's stats suit best within his group (for old saves with only GK/DEF/MID/FWD). */
function bestRoleFor(p) {
  const group = GROUP_ROLES[p.position] ? p.position : "MID";
  let best = GROUP_ROLES[group][0][0];
  let score = -Infinity;
  for (const [role] of GROUP_ROLES[group]) {
    const lean = ROLE_LEAN[role];
    const sc = ACADEMY_STATS.reduce((s, k) => s + (p[k] || 40) * (1 + (lean[k] || 0) / 20), 0);
    if (sc > score) {
      score = sc;
      best = role;
    }
  }
  return best;
}

/**
 * A young player's make-up for a position group and overall, drawn from `rng`
 * (seeded by the caller, so the same prospect comes out every time): a
 * specific role (often a second one), the six stats leaning to the role, the
 * position ratings, foot, build and a name from the country. Used by the AI
 * clubs' youth intakes (aiYouth.js).
 */
export function prospectBody(pos = "MID", overall = 50, nationality = "", rng = Math.random) {
  const group = GROUP_ROLES[pos] ? pos : "MID";
  const role = pickWeighted(GROUP_ROLES[group], rng);
  const alts = role === "GK" ? [] : SECOND_ROLE[role] || [];
  const second = alts.length && rng() < 0.55 ? [alts[Math.floor(rng() * alts.length)]] : [];
  const lean = ROLE_LEAN[role];
  const stats = {};
  for (const k of ACADEMY_STATS) stats[k] = Math.max(18, Math.min(92, Math.round(overall + (lean[k] || 0) * 0.8 + (rng() - 0.5) * 12)));
  return {
    name: generateYouthName(nationality, rng),
    position: group,
    ...stats,
    nationality,
    originalPositions: [role, ...second].join(", "),
    positionRatings: createdPositionRatings(role, second, overall),
    preferredFoot: /^L/.test(role) ? (rng() < 0.8 ? "Left" : "Right") : /^R/.test(role) ? (rng() < 0.9 ? "Right" : "Left") : rng() > 0.7 ? "Left" : "Right",
    heightCm: (role === "GK" || role === "CB" ? 180 : 168) + Math.floor(rng() * 16),
    weightKg: 62 + Math.floor(rng() * 18),
    skillMoves: 1 + Math.floor(rng() * 4),
    weakFoot: 2 + Math.floor(rng() * 3),
  };
}

/** The club's country: the nation its academy mostly draws from. */
export function academyCountry(state) {
  const w = state?.world;
  return w?.meta?.[w?.userLeague]?.country || state?.leagueData?.country || state?.leagueData?.nation || "";
}

/** Most kids come from the club's country; a few from abroad. */
const ABROAD = ["France", "Spain", "Portugal", "Brazil", "Netherlands", "Belgium", "Germany", "Nigeria", "Ghana", "Ireland", "Argentina", "Morocco"];
export function kidNation(home, rng) {
  if (!home) return ABROAD[Math.floor(rng() * ABROAD.length)];
  return rng() < 0.85 ? home : ABROAD.filter((c) => c !== home)[Math.floor(rng() * (ABROAD.length - 1))];
}

/**
 * A kid's specific position(s), position levels and nationality: filled in
 * for players that only have a group (older saves, generated before this) —
 * idempotent for everyone else.
 */
export function withAcademyIdentity(p, { nationality } = {}, rng = Math.random) {
  if (!p) return p;
  let out = p;
  const first = String(p.originalPositions || "").split(",")[0].trim().toUpperCase();
  if (!first || (GROUP_ROLES[first] && first !== "GK")) {
    const role = bestRoleFor(p);
    const alts = role === "GK" ? [] : SECOND_ROLE[role] || [];
    const second = alts.length && rng() < 0.6 ? [alts[Math.floor(rng() * alts.length)]] : [];
    out = { ...out, originalPositions: [role, ...second].join(", ") };
  }
  if (!out.positionRatings || !Object.keys(out.positionRatings).length) {
    const [role, ...second] = String(out.originalPositions).split(",").map((x) => x.trim().toUpperCase());
    out = { ...out, positionRatings: createdPositionRatings(role, second, out.overall || 40) };
  }
  if (!out.nationality) out = { ...out, nationality: nationality || kidNation("", rng) };
  return out;
}

/**
 * A kid grows `gain` overall points (the unrounded step of exactOverall): his
 * six stats grow with it, leaning to what his role uses. Fractions are kept
 * (exactAttrs) so small weekly steps add up instead of rounding away.
 */
export function growAcademyStats(p, gain, rng = Math.random) {
  if (!p || !(gain > 0)) return p;
  const role = String(p.originalPositions || "").split(",")[0].trim().toUpperCase();
  const lean = ROLE_LEAN[role] || ROLE_LEAN[GROUP_ROLES[p.position]?.[0]?.[0]] || ROLE_LEAN.CM;
  const exact = { ...(p.exactAttrs || {}) };
  const out = { ...p };
  for (const k of ACADEMY_STATS) {
    const cur = exact[k] ?? p[k] ?? 40;
    // The role's stats grow fastest (×1.35 at most), its weak spots slowest (×0.5)
    const w = Math.max(0.5, Math.min(1.35, 1 + (lean[k] || 0) / 25));
    const next = Math.min(99, cur + gain * w * (0.8 + rng() * 0.4));
    exact[k] = Math.round(next * 1000) / 1000;
    out[k] = Math.round(next);
  }
  out.exactAttrs = exact;
  return out;
}

/**
 * Generate `count` academy prospects.
 * Positions come from a balanced pool (2 GK / 5 DEF / 5 MID / 4 FWD per 16),
 * ages 13-16, starting overall 30-45, with 0-5 star talent/work-ethic/skills.
 */
export function generateAcademyPlayers(count = 10, academyLevel = 1, opts = {}) {
  // Better academy facilities raise the odds of high-talent intakes.
  const lift = () => (Math.random() < (academyLevel - 1) * 0.09 ? 1 : 0);
  const players = [];
  // A balanced pool (2 GK / 5 DEF / 5 MID / 4 FWD per 16), repeated for the
  // bigger intakes of a top academy (up to 30).
  const selectedPositions = [];
  const posCounts = { GK: 2, DEF: 5, MID: 5, FWD: 4 };
  while (selectedPositions.length < count) {
    const posPool = [];
    for (const pos of Object.keys(posCounts)) {
      for (let i = 0; i < posCounts[pos]; i++) posPool.push(pos);
    }
    for (let i = posPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [posPool[i], posPool[j]] = [posPool[j], posPool[i]];
    }
    selectedPositions.push(...posPool.slice(0, count - selectedPositions.length));
  }

  for (const pos of selectedPositions) {
    const age = 13 + Math.floor(Math.random() * 4);
    const overall = 30 + Math.floor(Math.random() * 16);
    const talent = Math.min(5, Math.floor(Math.random() * 6) + lift());
    const workEthic = Math.floor(Math.random() * 6);
    const skills = Math.min(5, Math.floor(Math.random() * 6) + lift());
    // Talent & Skills drive potential ceiling, Work Ethic is secondary
    // 3★/3★/3★ → ~70, 5★/5★/5★ → 85 max, 4★/4★/0★ → ~67
    const traitBonus = talent * 4 + skills * 3 + Math.round(workEthic * 1.5);
    const academyPotential = Math.min(
      85,
      Math.max(30, 43 + traitBonus + Math.floor(Math.random() * 4)),
    );
    const proPotential = Math.min(
      94,
      academyPotential + 5 + Math.floor(Math.random() * 6),
    );
    // A specific role (and often a second one), and stats around the overall that suit it
    const role = pickWeighted(GROUP_ROLES[pos], Math.random);
    const alts = role === "GK" ? [] : SECOND_ROLE[role] || [];
    const second = alts.length && Math.random() < 0.55 ? [alts[Math.floor(Math.random() * alts.length)]] : [];
    const lean = ROLE_LEAN[role];
    const baseStat = (k) => Math.max(18, Math.min(70, Math.round(overall + (lean[k] || 0) * 0.8 + (Math.random() - 0.5) * 12)));
    const startPace = baseStat("pace");
    const startShooting = baseStat("shooting");
    const startPassing = baseStat("passing");
    const startDefending = baseStat("defending");
    const startDribbling = baseStat("dribbling");
    const startPhysical = baseStat("physical");
    const nationality = kidNation(opts.nationality, Math.random);

    players.push({
      id: `acad_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: generateYouthName(nationality),
      position: pos,
      age,
      overall,
      exactOverall: overall,
      potential: academyPotential,
      academyPotential,
      pace: startPace,
      shooting: startShooting,
      passing: startPassing,
      defending: startDefending,
      dribbling: startDribbling,
      physical: startPhysical,
      talent,
      workEthic,
      skills,
      proPotential,
      academyStartStats: {
        pace: startPace,
        shooting: startShooting,
        passing: startPassing,
        defending: startDefending,
        dribbling: startDribbling,
        physical: startPhysical,
        overall,
      },
      value: 50000 + overall * 1000,
      wage: 1000,
      contract: 3,
      morale: 80,
      fitness: 100,
      suspended: 0,
      suspensionAge: 0,
      injured: 0,
      yellowCardAccumulation: 0,
      nationality,
      preferredFoot: /^L/.test(role) ? (Math.random() < 0.8 ? "Left" : "Right") : /^R/.test(role) ? (Math.random() < 0.9 ? "Right" : "Left") : Math.random() > 0.7 ? "Left" : "Right",
      heightCm: 165 + Math.floor(Math.random() * 20),
      weightKg: 55 + Math.floor(Math.random() * 20),
      skillMoves: 1 + Math.floor(Math.random() * 3),
      weakFoot: 2 + Math.floor(Math.random() * 3),
      playerFaceUrl: "",
      originalPositions: [role, ...second].join(", "),
      positionRatings: createdPositionRatings(role, second, overall),
      jerseyNumber: 30 + players.length,
      teamId: "",
      teamName: "",
      teamHistory: [],
      isAcademy: true,
      locked: false,
      seasonProgress: [],
    });
  }
  return players;
}
