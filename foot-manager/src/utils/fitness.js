/**
 * fitness.js — the single model for player condition.
 *
 * Two numbers per player:
 *   • fitness (0-100)  — today's condition. Drained minute by minute in a
 *                        match, recovered day by day between fixtures.
 *   • fatigue (0-60)   — accumulated load ("jaded"). Every match and hard
 *                        training session adds to it; it fades slowly with
 *                        rest. While a player carries fatigue he recovers
 *                        more slowly and cannot get back to full condition.
 *
 * Time is measured in days. A week is 7 days: with one fixture the squad gets
 * the full week to recover; a midweek cup/European tie splits that week
 * (3 + 4 days, or 2 + 2 + 3 with three games), so congested schedules bite.
 *
 * Used by the live engine (per-minute drain), the instant AI sims, the
 * matchday finalizer (persisting the drain, midweek recovery) and weekly
 * training (recovery, training load). Old saves: missing fields default to
 * fitness 100 / fatigue 0.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const FITNESS_FLOOR = 15;
export const MAX_FATIGUE = 60;
/** Fatigue at which the squad screens call a player "jaded". */
export const JADED_AT = 22;

// ── In-match drain ─────────────────────────────────────────────────────────
/** Points of fitness an average outfielder loses per minute at a balanced tempo. */
export const OUTFIELD_DRAIN_PER_MIN = 0.3;
export const GK_DRAIN_PER_MIN = 0.07;

/** Mentality multipliers: going all-out means more sprints, more duels. */
export const MENTALITY_DRAIN = {
  very_defensive: 0.8,
  defensive: 0.87,
  cautious: 0.94,
  neutral: 1,
  positive: 1.1,
  offensive: 1.26,
  all_out: 1.5,
};

export function mentalityDrain(mentality) {
  return MENTALITY_DRAIN[mentality] ?? 1;
}

/** The team's old 0-100 intensity slider: 0 → ×0.8, 50 → ×1, 100 → ×1.2. */
export function intensityDrain(intensity) {
  return 1 + (clamp(intensity ?? 50, 0, 100) - 50) / 250;
}

/** Pressing / tempo / counter-press share of the drain (mirrors tactics.js effects). */
export function instructionDrain(t = {}) {
  const p = (t.pressing ?? 2) - 2;
  const tp = (t.tempo ?? 2) - 2;
  return Math.max(0.8, 1 + 0.07 * p + 0.04 * tp + (t.counterPress ? 0.06 : 0));
}

/** Total tactical drain multiplier for a side's instructions. */
export function tacticalDrainMult(tactics = {}, intensity = 50) {
  return mentalityDrain(tactics.mentality) * instructionDrain(tactics) * intensityDrain(intensity);
}

/** A player's endurance rating: the database stamina attribute, else physical. */
export function staminaRating(p) {
  const d = p?.detailedAttrs?.power_stamina;
  return d > 0 ? d : p?.physical || 65;
}

/** Stamina 90 → ×0.8 drain, 68 → ×1, 45 → ×1.21. */
export function staminaDrainMult(p) {
  return clamp(1 + (68 - staminaRating(p)) / 110, 0.72, 1.32);
}

/** Legs go after thirty: +3.5% drain a year, capped. */
export function ageDrainMult(age = 25) {
  return age <= 29 ? 1 : Math.min(1.25, 1 + (age - 29) * 0.035);
}

/** Youngsters bounce back faster; veterans need longer. */
export function ageRecoveryMult(age = 25) {
  if (age <= 21) return 1.1;
  if (age <= 29) return 1;
  return Math.max(0.72, 1 - (age - 29) * 0.04);
}

/**
 * Fitness a player loses in one minute on the pitch.
 * @param mult  tactical/staff multiplier for his side this minute
 */
export function perMinuteDrain(p, mult = 1) {
  const base = p?.position === "GK" ? GK_DRAIN_PER_MIN : OUTFIELD_DRAIN_PER_MIN;
  return base * staminaDrainMult(p) * ageDrainMult(p?.age) * mult;
}

/** Fitness lost over `minutes` (instant sims, previews). */
export function matchDrain(p, minutes, mult = 1) {
  return perMinuteDrain(p, mult) * clamp(minutes, 0, 125);
}

/**
 * Accumulated load a match adds. Grows faster than the drain itself: a
 * balanced 90 minutes (~27) adds ~10, an all-out 90 (~36) ~18, all-out
 * with a gegenpress (~47) ~31 — the kind of shift a week's rest can't undo.
 */
export const MATCH_LOAD_RATE = 0.38;
export function matchLoad(drain) {
  const d = Math.max(0, drain);
  return d * MATCH_LOAD_RATE * clamp(d / 27, 0.5, 2);
}

// ── Effect on performance and injuries ─────────────────────────────────────
/**
 * The one curve for how condition affects a player's level (used by the
 * match engine, the instant sims, selection and the squad screens through
 * effectiveOverall.js). No penalty from FRESH_AT (90%) up; below that the
 * penalty grows, slightly faster than linearly, to MAX_FITNESS_PENALTY
 * (15%) of his overall at the fitness floor.
 *   84 OVR: 80% → −1.2, 70% → −2.8, 60% → −4.4, 45% → −7, 15% → −12.6
 * (The old flat-points curve gave 80 → −1.3, 60 → −4.7, 45 → −8.7.)
 */
export const FRESH_AT = 90;
export const MAX_FITNESS_PENALTY = 0.15;
export function fitnessPenaltyShare(fitness) {
  const f = fitness ?? 100;
  if (!(f < FRESH_AT)) return 0;
  const x = clamp((FRESH_AT - f) / (FRESH_AT - FITNESS_FLOOR), 0, 1);
  return MAX_FITNESS_PENALTY * Math.pow(x, 1.15);
}

/**
 * Overall-rating points a player plays below himself at this condition.
 * @param overall his (true) overall or role rating; 80 when unknown
 */
export function fatiguePenalty(fitness, overall = 80) {
  return (overall || 0) * fitnessPenaltyShare(fitness);
}

/** Multiplier on injury risk: tired and jaded players break down. */
export function injuryRiskMult(fitness, fatigue = 0) {
  const f = fitness ?? 100;
  return (1 + Math.max(0, 78 - f) / 22) * (1 + Math.max(0, fatigue || 0) / 70);
}

/** Below this condition a selector rests a player when a comparable fresher one exists. */
export const REST_BELOW = 75;
/** Extra mark-down for selection only (on top of the playing penalty) below REST_BELOW. */
export function restPenalty(fitness) {
  const f = fitness ?? 100;
  return f >= REST_BELOW ? 0 : 2 + (REST_BELOW - f) * 0.3;
}

/**
 * How much a selector should mark a player down for being tired: what he
 * would lose on the pitch, plus a rest margin below 75% so a tired star
 * only keeps his place over a clearly weaker fresh option.
 */
export function selectionPenalty(fitness, overall = 80) {
  return fatiguePenalty(fitness, overall) + restPenalty(fitness);
}

// ── Recovery ───────────────────────────────────────────────────────────────
/**
 * Daily recovery = (BASE + SHARE × deficit × (1 + deficit / CURVE)) × training/staff/age/fatigue.
 *
 * Big deficits come back quickly (an emptied player gains ~8 a day early on),
 * the last 10-15% comes back slowly, and accumulated load (fatigue) caps how
 * high a player can get at all. Tuned so that, with normal training:
 *   • one balanced 90' (≈ −27) → ~87% by the next weekend, ~95% a week later;
 *   • the same XI every week settles in the high 70s (playable, never fresh);
 *   • all-out every week sinks to the 50s-60s, two games a week likewise;
 *   • a recovery week brings an exhausted XI back to the high 70s, two
 *     weeks to ~90% (a recovery week sets its own pace: RECOVERY_FOCUS).
 * (Previously BASE 1.5 / SHARE 0.18 / ceiling 0.5 per fatigue: one week of
 * normal training restored a 90-minute player to ~97-99%.)
 */
export const BASE_RECOVERY_PER_DAY = 0.7;
export const RECOVERY_SHARE = 0.04;
export const RECOVERY_CURVE = 12;
/** Reachable condition lost per point of accumulated fatigue. */
export const CEILING_PER_FATIGUE = 0.6;

/** Training intensity: recovery speed, weekly load, and how fast fatigue fades. */
export const TRAINING_FITNESS = {
  light: { recovery: 1.22, load: 0, fade: 1.2 },
  normal: { recovery: 1, load: 1.5, fade: 1 },
  hard: { recovery: 0.76, load: 5.5, fade: 0.75 },
};

/**
 * A recovery week (training focus "recovery") is its own programme — pool
 * sessions, massages, no load — so it sets the pace on its own: the intensity
 * setting doesn't apply on top of it (it used to: light × recovery made a
 * squad that went all out every week practically tireless).
 */
export const RECOVERY_FOCUS = { recovery: 1.3, load: 0, fade: 1.3 };

/** The intensity a focus allows choosing (null: the focus sets it). */
export const focusSetsIntensity = (focus) => focus === "recovery";

/**
 * @param opts { intensity, focus, fitnessCoachRating, medicalLevel, rooms }
 */
export function recoveryOptions(opts = {}) {
  const restFocus = focusSetsIntensity(opts.focus);
  const tr = restFocus ? RECOVERY_FOCUS : TRAINING_FITNESS[opts.intensity] || TRAINING_FITNESS.normal;
  const fitFocus = opts.focus === "fitness";
  // Staff and facilities help, but even the best set-up (fitness coach 90,
  // Medical Centre Lv 10) speeds recovery up by only ~25%.
  // The science centre and the lodge add up to 12.5% (groundBuilder.recoveryRooms).
  const staff = 1 + clamp(opts.fitnessCoachRating || 0, 0, 100) * 0.0012 + clamp((opts.medicalLevel || 1) - 1, 0, 9) * 0.015 + clamp(opts.rooms || 0, 0, 0.15);
  return {
    recovery: tr.recovery * staff,
    // fitness work adds load
    load: tr.load + (fitFocus ? 1.5 : 0),
    fade: tr.fade * (1 + (opts.fitnessCoachRating || 0) * 0.002),
  };
}

/** The condition a player can get back to while he carries this much fatigue. */
export function fitnessCeiling(fatigue = 0) {
  return 100 - clamp(fatigue, 0, MAX_FATIGUE) * CEILING_PER_FATIGUE;
}

/** Fatigue that fades in one day, before the training's fade factor. */
export function fatigueFadePerDay(fatigue = 0) {
  return 0.45 + Math.max(0, fatigue) * 0.05;
}

/**
 * Fitness regained in one day of rest. Quick when the tank is empty, slow
 * for the last few percent: a fixed part plus a share of the deficit to the
 * ceiling, all slowed by age and accumulated fatigue.
 */
export function recoveryPerDay(p, ro = recoveryOptions()) {
  const fatigue = p?.fatigue || 0;
  const deficit = Math.max(0, fitnessCeiling(fatigue) - (p?.fitness ?? 100));
  return (BASE_RECOVERY_PER_DAY + deficit * RECOVERY_SHARE * (1 + deficit / RECOVERY_CURVE)) * ro.recovery * ageRecoveryMult(p?.age) * (1 - fatigue / 120);
}

/**
 * Advance one player by `days` of rest/training.
 * @param ro  recoveryOptions() for his club (training, staff)
 * @returns   a new player object (unchanged if days <= 0)
 */
export function recoverPlayer(p, days, ro = recoveryOptions()) {
  if (!p || !(days > 0)) return p;
  let fitness = p.fitness ?? 100;
  let fatigue = p.fatigue || 0;
  // Injured and loaned-out players don't train with the squad
  const training = !p.injured && !p.loanedOut;
  const loadPerDay = training ? ro.load / 7 : 0;
  for (let d = 0; d < days; d++) {
    fatigue = clamp(fatigue + loadPerDay - fatigueFadePerDay(fatigue) * ro.fade, 0, MAX_FATIGUE);
    const ceil = fitnessCeiling(fatigue);
    const rec = recoveryPerDay({ age: p.age, fatigue, fitness }, ro);
    if (fitness < ceil) fitness = Math.min(ceil, fitness + rec);
    else fitness = Math.max(ceil, fitness - 1); // heavy training wears the fresh ones down too
  }
  const nf = Math.round(clamp(fitness, FITNESS_FLOOR, 100));
  const nfat = Math.round(fatigue * 10) / 10;
  if (nf === (p.fitness ?? 100) && nfat === (p.fatigue || 0)) return p;
  return { ...p, fitness: nf, fatigue: nfat };
}

/** Rest days in one turnaround when a club has `fixtures` games in a week. */
export function midweekGap(fixtures) {
  return fixtures >= 3 ? 2 : 3;
}

const involves = (m, id) => m.homeTeam === id || m.awayTeam === id;

/**
 * Days of the week still to recover at the end of the week, per club:
 * 7 with one fixture, 4 after a league + cup week, 3 after three games.
 * @returns { [teamId]: days }
 */
export function weeklyRestDays(matches, week, teamIds) {
  const out = {};
  const weekMatches = (matches || []).filter((m) => m.week === week);
  teamIds.forEach((id) => {
    const n = weekMatches.filter((m) => involves(m, id)).length;
    out[id] = n <= 1 ? 7 : Math.max(2, 7 - midweekGap(n) * (n - 1));
  });
  return out;
}

/**
 * Days of rest (no matches) a player needs to reach `target` condition, or
 * the best he can reach while his fatigue is still fading. Null if he is
 * already there; capped at `maxDays`.
 */
export function daysToRecover(p, ro = recoveryOptions(), target = 95, maxDays = 35) {
  if (!p || (p.fitness ?? 100) >= target) return null;
  // Day by day on a slim copy (only what recoverPlayer reads): copying the full
  // player each simulated day made the squad's "fresh in" column slow
  let cur = { fitness: p.fitness, fatigue: p.fatigue, injured: p.injured, loanedOut: p.loanedOut, age: p.age };
  for (let d = 1; d <= maxDays; d++) {
    cur = recoverPlayer(cur, 1, ro);
    if ((cur.fitness ?? 100) >= target) return d;
  }
  return maxDays;
}

/**
 * What one balanced 90 minutes does to a typical fresh starter under this
 * training set-up: condition at the final whistle, by the next weekend and a
 * week after that (no further games).
 */
export function typicalRecoveryProjection(ro = recoveryOptions(), restDays = 7) {
  const p = { id: "_typ", position: "MID", physical: 68, age: 26, fitness: 100, fatigue: 0 };
  const drain = matchDrain(p, 90, 1);
  const after = { ...p, fitness: Math.round(100 - drain), fatigue: matchLoad(drain) };
  const next = recoverPlayer(after, restDays, ro);
  const later = recoverPlayer(next, 7, ro);
  return { after: after.fitness, nextWeek: next.fitness ?? 100, twoWeeks: later.fitness ?? 100 };
}

/** "Fresh" / "Tired" / "Jaded" style label for the squad screens. */
export function conditionLabel(p) {
  const f = p?.fitness ?? 100;
  const fat = p?.fatigue || 0;
  if (fat >= JADED_AT && f < 85) return { label: "Jaded", color: "#F0526B" };
  if (f >= 90) return { label: "Fresh", color: "#22C55E" };
  if (f >= 75) return { label: "Match fit", color: "#84CC16" };
  if (f >= 60) return { label: "Tired", color: "#F5B942" };
  return { label: "Exhausted", color: "#F0526B" };
}

/** Colour for a fitness bar (matches the existing match-day thresholds). */
export function fitnessColor(f) {
  const v = f ?? 100;
  return v > 75 ? "#22C55E" : v > 55 ? "#F5B942" : "#F0526B";
}
