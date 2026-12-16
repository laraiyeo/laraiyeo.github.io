/**
 * matchEvents.js — small, dependency-free helpers shared by the match engines
 * and every screen that lists goals.
 *
 *   • isPenaltyGoal / goalMinuteText — "45' (P.)" wherever a goal time is shown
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
 * otherwise the best penalty/finishing player among the outfielders.
 */
export function penaltyTaker(players, designatedId = null) {
  const pool = (players || []).filter((p) => p && p.position !== "GK");
  const want = designatedId && typeof designatedId === "object" ? designatedId.id : designatedId;
  if (want != null) {
    const d = pool.find((p) => String(p.id) === String(want));
    if (d) return d;
  }
  let best = null;
  let bs = -1;
  for (const p of pool) {
    const s = penaltySkill(p);
    if (s > bs) {
      bs = s;
      best = p;
    }
  }
  return best;
}

/** Probability that a penalty is scored (≈0.77 for an average taker vs keeper). */
export function penaltyConversion(taker, gk) {
  const t = penaltySkill(taker) || 70;
  const k = keeperPenaltySkill(gk);
  return Math.max(0.6, Math.min(0.9, 0.79 + (t - 80) * 0.0045 - (k - 80) * 0.003));
}
