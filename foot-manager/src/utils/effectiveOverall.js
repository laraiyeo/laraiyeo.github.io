/**
 * effectiveOverall.js — what a player is worth on the pitch today.
 *
 * A player's `overall` is his true level: value, wages, transfers, awards and
 * ratings keep using it. His effective overall is that level after today's
 * condition (fitness.js fitnessPenaltyShare: nothing from 90% up, up to −15%
 * near the fitness floor). Injured players are not discounted here — they
 * can't be picked at all.
 *
 * The match engine, the instant sims, auto-pick and the squad screens all go
 * through this one curve, so a tired player is shown, picked and played at
 * the same level.
 */
import { fatiguePenalty, restPenalty, selectionPenalty, FRESH_AT, REST_BELOW } from "./fitness";

export { FRESH_AT, REST_BELOW };

/** A rating (overall or a role rating) after the condition penalty, unrounded. */
export function effectiveRating(rating, fitness) {
  const r = Number(rating) || 0;
  return r - fatiguePenalty(fitness, r);
}

/** The player's overall after today's condition (rounded, never above his overall). */
export function effectiveOverall(p, fitness = p?.fitness) {
  const ovr = p?.overall || 0;
  return Math.min(ovr, Math.round(effectiveRating(ovr, fitness)));
}

/**
 * Selection score for a rating: the effective rating minus a rest margin
 * below 75% condition, so a tired player keeps his place only over a clearly
 * weaker fresh option (an 84 at 70% scores ≈ 77.7, so a fresh 78 plays
 * instead; at 85% he scores ≈ 83.4 and keeps his place).
 */
export function selectionRating(rating, fitness) {
  return effectiveRating(rating, fitness) - restPenalty(fitness);
}

/** Selection score of a player by his overall (AI line-ups, quick sims). */
export function selectionScore(p) {
  const ovr = p?.overall || 0;
  return ovr - selectionPenalty(p?.fitness, ovr);
}

/**
 * For the squad screens: { base, eff, drop } — drop > 0 when the player is
 * playing below his overall today ("84 → 79").
 */
export function overallToday(p) {
  const base = p?.overall || 0;
  const eff = effectiveOverall(p);
  return { base, eff, drop: Math.max(0, base - eff) };
}
