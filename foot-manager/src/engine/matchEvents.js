/**
 * matchEvents.js — small, dependency-free helpers shared by the match engines
 * and every screen that lists goals.
 *
 *   • isPenaltyGoal / goalMinuteText — "45' (P.)" wherever a goal time is shown
 *   • byOverall / leaderOf — who wears the armband and takes the set pieces
 *     when nobody has been named: the highest overall on the pitch
 *   • penaltySkill / penaltyTaker / penaltyConversion — who steps up and how
 *     often he scores, for the live engine and the rating-simulated AI matches
 */

/** True for a goal scored from the spot (live engine, AI sim or legacy saves). */
export function isPenaltyGoal(ev) {
  if (!ev || ev.ownGoal) return false;
  return !!(ev.penalty || ev.isPenalty || ev.how === "penalty");
}

/** "45'" / "45+2'" for any event. */
export function minuteText(ev) {
  if (!ev || ev.minute == null) return "";
  const added = ev.added || ev.extra_minute || 0;
  return `${ev.minute}${added ? `+${added}` : ""}'`;
}

/** Goal time with the penalty marker: "45' (P.)", "90+3' (P.)", own goals "12' (OG)". */
export function goalMinuteText(ev) {
  const base = minuteText(ev);
  if (!base) return base;
  if (ev.type === "goal" && ev.ownGoal) return `${base} (OG)`;
  if (ev.type === "goal" || ev.type == null) return isPenaltyGoal(ev) ? `${base} (P.)` : base;
  return base;
}

/** Just the marker (" (P.)" or ""), for screens that format the minute themselves. */
export const penaltyTag = (ev) => (ev && (ev.type === "goal" || ev.type == null) && isPenaltyGoal(ev) ? " (P.)" : "");

const attr = (p, k) => {
  const v = p?.detailedAttrs?.[k];
  return v && v > 0 ? v : null;
};

/** Highest overall first. Level: the career's own player, then the older one. */
export const byOverall = (a, b) =>
  (b?.overall || 0) - (a?.overall || 0) || (b?.isHero ? 1 : 0) - (a?.isHero ? 1 : 0) || (b?.age || 0) - (a?.age || 0) || (String(a?.id) < String(b?.id) ? -1 : 1);

/**
 * The one rule for captain, penalties, free kicks and corners: the man the
 * manager named if he is among `players`, else the highest overall
 * (outfield: a keeper can wear the armband, but takes no set pieces).
 */
export function leaderOf(players, designatedId = null, { outfield = false } = {}) {
  const pool = (players || []).filter((p) => p && (!outfield || p.position !== "GK"));
  const want = designatedId && typeof designatedId === "object" ? designatedId.id : designatedId;
  const named = want != null ? pool.find((p) => String(p.id) === String(want)) : null;
  return named || pool.reduce((best, p) => (!best || byOverall(p, best) < 0 ? p : best), null);
}

/** The club's captain: named by its manager, else its highest overall. */
export const clubCaptain = (team) => leaderOf((team?.players || []).filter((p) => !p.loanedOut), team?.captain);

/** 0–100: how good a player is from 12 yards. */
export function penaltySkill(p) {
  if (!p) return 0;
  const shooting = p.shooting || p.overall || 50;
  const pens = attr(p, "mentality_penalties") ?? shooting;
  const fin = attr(p, "attacking_finishing") ?? shooting;
  const comp = attr(p, "mentality_composure") ?? (p.overall || 60);
  return pens * 0.6 + fin * 0.25 + comp * 0.15;
}

/** 0–100: how good a keeper is at facing one. */
export function keeperPenaltySkill(gk) {
  if (!gk) return 50;
  const base = gk.overall || 60;
  const dive = attr(gk, "goalkeeping_diving") ?? base;
  const refl = attr(gk, "goalkeeping_reflexes") ?? base;
  return dive * 0.5 + refl * 0.5;
}

/**
 * The man who takes it: the club's designated taker if he is on the pitch,
 * otherwise the outfielder with the highest overall.
 */
export const penaltyTaker = (players, designatedId = null) => leaderOf(players, designatedId, { outfield: true });

/** Probability that a penalty is scored (≈0.77 for an average taker vs keeper). */
export function penaltyConversion(taker, gk) {
  const t = penaltySkill(taker) || 70;
  const k = keeperPenaltySkill(gk);
  return Math.max(0.6, Math.min(0.9, 0.79 + (t - 80) * 0.0045 - (k - 80) * 0.003));
}
