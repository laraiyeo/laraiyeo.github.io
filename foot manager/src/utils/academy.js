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
  // Too old for the academy: promote them at 17-18 or they move on
  const agedOut = existing.filter((p) => (p.age || 0) >= ACADEMY_LEAVE_AGE);
  let staying = existing.filter((p) => (p.age || 0) < ACADEMY_LEAVE_AGE);
  let released = [];
  if (opts.mode === "release") {
    released = staying.filter((p) => !p.locked);
    staying = staying.filter((p) => p.locked);
  }
  const rolled = rollIntakeSize(ctx, opts.rng || Math.random);
  const count = Math.min(rolled, Math.max(0, capacity - staying.length));
  const newPlayers = count > 0 ? generateAcademyPlayers(count, ctx.level || 1) : [];
  newPlayers.forEach((p) => {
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

export function generateYouthName() {
  const first = FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];
  const last = LAST_NAMES[Math.floor(Math.random() * LAST_NAMES.length)];
  return `${first} ${last}`;
}

/**
 * Generate `count` academy prospects.
 * Positions come from a balanced pool (2 GK / 5 DEF / 5 MID / 4 FWD per 16),
 * ages 13-16, starting overall 30-45, with 0-5 star talent/work-ethic/skills.
 */
export function generateAcademyPlayers(count = 10, academyLevel = 1) {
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
    const baseStat = () => 25 + Math.floor(Math.random() * 21);
    const startPace = baseStat();
    const startShooting = baseStat();
    const startPassing = baseStat();
    const startDefending = baseStat();
    const startDribbling = baseStat();
    const startPhysical = baseStat();

    players.push({
      id: `acad_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: generateYouthName(),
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
      nationality: "",
      preferredFoot: Math.random() > 0.7 ? "Left" : "Right",
      heightCm: 165 + Math.floor(Math.random() * 20),
      weightKg: 55 + Math.floor(Math.random() * 20),
      skillMoves: 1 + Math.floor(Math.random() * 3),
      weakFoot: 2 + Math.floor(Math.random() * 3),
      playerFaceUrl: "",
      originalPositions: pos,
      positionRatings: {},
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
