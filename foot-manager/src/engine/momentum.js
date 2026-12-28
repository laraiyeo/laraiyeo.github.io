/**
 * momentum.js — match momentum derived from what actually happened.
 *
 * Every event that signals one side pressing (goals, penalties, shots by
 * quality, corners, dangerous free kicks, key passes, offsides, fouls won)
 * is an impulse for that side at its minute; the live engine adds which side
 * had the ball each minute. The impulses are smoothed with a short Gaussian
 * window, so a spell of pressure reads as a hill and a goal sits on top of
 * the spell that produced it. Values are −1 … +1 (positive = home).
 *
 * Shared by the live engine (the momentum bar on Match Day) and the match
 * report's momentum chart, so both tell the same story.
 */

const WEIGHTS = {
  goal: 1.0,
  penalty: 0.6,
  shot_on_target: 0.45,
  shot_off_target: 0.3,
  corner: 0.22,
  free_kick: 0.2,
  key_pass: 0.12,
  offside: 0.08,
  foul_won: 0.05,
};

/** Pressure an event shows for the side that made it (0 = neutral event). */
export function eventDanger(ev) {
  if (!ev || !ev.type) return 0;
  // A penalty's shot is the award itself — don't count it twice
  if ((ev.type === "shot_on_target" || ev.type === "shot_off_target") && ev.penalty) return 0;
  if (ev.type === "shot_off_target") return ev.woodwork ? 0.45 : ev.blocked ? 0.25 : WEIGHTS.shot_off_target;
  return WEIGHTS[ev.type] || 0;
}

const teamOf = (ev) => ev.teamId ?? ev.team;

/** +1 home, −1 away, 0 unknown. Own goals count for the side credited with them. */
export function eventSign(ev, homeId, awayId) {
  const t = teamOf(ev);
  if (t == null) return 0;
  if (String(t) === String(homeId)) return 1;
  if (String(t) === String(awayId)) return -1;
  return 0;
}

/**
 * Minute slots for the chart: 1…45, the first half's stoppage time, 46…90
 * and the second half's stoppage time (then 91…120 the same way when the
 * match went to extra time).
 */
export function momentumSlots(events, possession = []) {
  let first = 0;
  let second = 0;
  let third = 0;
  let fourth = 0;
  let extra = false;
  const seen = [...(events || []), ...(possession || [])];
  for (const e of seen) {
    const m = e.minute || 0;
    const a = e.added || e.extra_minute || 0;
    if (e.type === "penalty_shootout") continue;
    if (m > 90) extra = true;
    if (a > 0 && m > 105) fourth = Math.min(10, Math.max(fourth, a));
    else if (a > 0 && m > 90) third = Math.min(10, Math.max(third, a));
    else if (a > 0 && m <= 45) first = Math.max(first, a);
    else if (a > 0 && m >= 90) second = Math.max(second, a);
  }
  first = Math.min(first, 10);
  second = Math.min(second, 15);
  const slots = [];
  for (let m = 1; m <= 45; m++) slots.push({ minute: m, added: 0 });
  for (let a = 1; a <= first; a++) slots.push({ minute: 45, added: a });
  for (let m = 46; m <= 90; m++) slots.push({ minute: m, added: 0 });
  for (let a = 1; a <= second; a++) slots.push({ minute: 90, added: a });
  const extraIndex = extra ? slots.length : null;
  if (extra) {
    for (let m = 91; m <= 105; m++) slots.push({ minute: m, added: 0 });
    for (let a = 1; a <= third; a++) slots.push({ minute: 105, added: a });
    for (let m = 106; m <= 120; m++) slots.push({ minute: m, added: 0 });
    for (let a = 1; a <= fourth; a++) slots.push({ minute: 120, added: a });
  }
  return { slots, first, second, third, fourth, extraIndex, halfIndex: 45 + first };
}

function slotIndex(meta, ev) {
  const m = Math.max(0, ev.minute || 0);
  const a = ev.added || ev.extra_minute || 0;
  const { first, second } = meta;
  if (m <= 45) {
    if (m === 45 && a > 0) return 44 + Math.min(a, first);
    return Math.max(0, m - 1);
  }
  const base2 = 45 + first;
  if (meta.extraIndex != null && m > 90) {
    if (m <= 105) return meta.extraIndex + (m - 91) + (m === 105 ? Math.min(a, meta.third) : 0);
    return meta.extraIndex + 15 + meta.third + (Math.min(m, 120) - 106) + (m >= 120 ? Math.min(a, meta.fourth) : 0);
  }
  if (m >= 90 && a > 0) return base2 + 44 + Math.min(a, second);
  if (m > 90) return Math.min(base2 + 44 + second, base2 + 44 + (m - 90));
  return base2 + (m - 46);
}

/**
 * @param events     the match's events
 * @param opts.homeId / opts.awayId
 * @param opts.possession  optional per-minute [{ minute, added?, poss: "h"|"a" }]
 * @returns { values: number[] (−1..1), slots, halfIndex, goals: [{ index, side, minute, added, penalty, ownGoal, player }] }
 */
export function buildMomentum(events, { homeId, awayId, possession = null, sigma = 1.8 } = {}) {
  const evs = (events || []).filter((e) => e && e.minute != null && e.type !== "match_rating");
  const poss = Array.isArray(possession) ? possession.filter((p) => p && (p.poss === "h" || p.poss === "a")) : [];
  const meta = momentumSlots(evs, poss);
  const n = meta.slots.length;
  const impulse = new Array(n).fill(0);
  const goals = [];
  for (const ev of evs) {
    const sign = eventSign(ev, homeId, awayId);
    if (!sign) continue;
    const i = Math.min(n - 1, slotIndex(meta, ev));
    const w = eventDanger(ev);
    if (w) impulse[i] += sign * w;
    if (ev.type === "goal") {
      goals.push({
        index: i,
        side: sign > 0 ? "home" : "away",
        minute: ev.minute,
        added: ev.added || ev.extra_minute || 0,
        penalty: !!(ev.penalty || ev.isPenalty || ev.how === "penalty"),
        ownGoal: !!ev.ownGoal,
        player: ev.player || null,
      });
    }
  }
  // Territory: who had the ball, minute by minute (live matches only)
  for (const p of poss) {
    const i = Math.min(n - 1, slotIndex(meta, p));
    impulse[i] += p.poss === "h" ? 0.07 : -0.07;
  }
  // Gaussian smoothing (truncated at 3σ)
  const R = Math.ceil(sigma * 3);
  const kern = [];
  for (let k = -R; k <= R; k++) kern.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  const raw = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -R; k <= R; k++) {
      const j = i + k;
      if (j < 0 || j >= n) continue;
      s += impulse[j] * kern[k + R];
    }
    raw[i] = s;
  }
  // Scale to the match's own peaks, without inflating a quiet game
  const peak = Math.max(0.9, ...raw.map((v) => Math.abs(v)));
  const values = raw.map((v) => Math.max(-1, Math.min(1, v / peak)));
  return { values, slots: meta.slots, halfIndex: meta.halfIndex, extraIndex: meta.extraIndex, goals, impulse };
}

/** Signed pressure of a batch of events (one live minute), for the live bar. */
export function minutePressure(events, homeId, awayId) {
  let s = 0;
  for (const ev of events || []) s += eventSign(ev, homeId, awayId) * eventDanger(ev);
  return s;
}
