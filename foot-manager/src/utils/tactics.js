/**
 * tactics.js — team instructions and how they change the live engine.
 *
 * Modelled on FM26/27: a 7-step mentality, in-possession sliders (tempo,
 * width, passing directness), out-of-possession sliders (line of
 * engagement / pressing, defensive line), transition choices and a few
 * toggles. Each returns multipliers the engine applies every minute.
 */

export const MENTALITIES = [
  { id: "very_defensive", label: "Very Defensive", short: "V.Def", icon: "shield", attack: 0.64, concede: 0.72, poss: -0.07 },
  { id: "defensive", label: "Defensive", short: "Def", icon: "shield-half", attack: 0.78, concede: 0.82, poss: -0.04 },
  { id: "cautious", label: "Cautious", short: "Caut", icon: "lock-closed", attack: 0.9, concede: 0.91, poss: -0.02 },
  { id: "neutral", label: "Balanced", short: "Bal", icon: "options", attack: 1, concede: 1, poss: 0 },
  { id: "positive", label: "Positive", short: "Pos", icon: "trending-up", attack: 1.1, concede: 1.07, poss: 0.02 },
  { id: "offensive", label: "Attacking", short: "Att", icon: "flash", attack: 1.22, concede: 1.15, poss: 0.04 },
  { id: "all_out", label: "All-out Attack", short: "All-out", icon: "rocket", attack: 1.38, concede: 1.32, poss: 0.06 },
];
export const MENTALITY_BY_ID = Object.fromEntries(MENTALITIES.map((m) => [m.id, m]));

export const SLIDERS = {
  pressing: { label: "Line of engagement", icon: "flame", steps: ["Low block", "Mid-low", "Mid block", "High press", "Gegenpress"], hint: "Higher wins the ball back further up but tires players and leaves gaps." },
  line: { label: "Defensive line", icon: "remove", steps: ["Very deep", "Deep", "Standard", "High", "Very high"], hint: "A high line squeezes space and catches runners offside — pacey forwards punish it." },
  width: { label: "Attacking width", icon: "resize", steps: ["Very narrow", "Narrow", "Fluid", "Wide", "Very wide"], hint: "Wide play creates crosses and corners; narrow keeps the ball." },
  tempo: { label: "Tempo", icon: "speedometer", steps: ["Very slow", "Slow", "Standard", "Fast", "Very fast"], hint: "Faster creates more chances for both sides and drains stamina." },
  passing: { label: "Passing", icon: "git-commit", steps: ["Very short", "Short", "Mixed", "Direct", "Very direct"], hint: "Direct balls bypass a high press but give the ball away more." },
};

export const TOGGLES = {
  counterPress: { label: "Counter-press on losing the ball", icon: "refresh" },
  counter: { label: "Counter-attack on winning it", icon: "arrow-redo" },
  offsideTrap: { label: "Offside trap", icon: "flag" },
  timeWasting: { label: "Run down the clock when leading late", icon: "hourglass" },
};

export const SET_PIECES = [
  { id: "mixed", label: "Mixed" },
  { id: "near_post", label: "Near post" },
  { id: "far_post", label: "Far post (aerial)" },
  { id: "short", label: "Short" },
];

export const PRESETS = [
  { id: "gegenpress", label: "Gegenpress", tactics: { mentality: "positive", pressing: 4, line: 3, width: 2, tempo: 4, passing: 2, counterPress: true, counter: true, offsideTrap: false } },
  { id: "tiki", label: "Tiki-Taka", tactics: { mentality: "positive", pressing: 3, line: 3, width: 1, tempo: 1, passing: 0, counterPress: true, counter: false } },
  { id: "wingplay", label: "Wing Play", tactics: { mentality: "positive", pressing: 2, line: 2, width: 4, tempo: 3, passing: 3, counter: false, setPieces: "far_post" } },
  { id: "counter", label: "Counter", tactics: { mentality: "cautious", pressing: 1, line: 1, width: 2, tempo: 4, passing: 4, counterPress: false, counter: true } },
  { id: "bus", label: "Park the Bus", tactics: { mentality: "very_defensive", pressing: 0, line: 0, width: 1, tempo: 1, passing: 4, counter: true, timeWasting: true } },
];

export const defaultTactics = () => ({
  mentality: "neutral",
  pressing: 2,
  line: 2,
  width: 2,
  tempo: 2,
  passing: 2,
  counterPress: false,
  counter: false,
  offsideTrap: false,
  timeWasting: false,
  setPieces: "mixed",
});

/** Normalise a team's stored tactics (old saves only had mentality). */
export function teamTactics(team) {
  const t = { ...defaultTactics(), ...(team?.tactics || {}) };
  if (team?.mentality && !team?.tactics?.mentality) t.mentality = team.mentality;
  if (!MENTALITY_BY_ID[t.mentality]) t.mentality = "neutral";
  return t;
}

/** How many instructions differ from default — FM27's tactical complexity. */
export function tacticalComplexity(t) {
  const d = defaultTactics();
  let n = 0;
  for (const k of Object.keys(d)) if (k !== "mentality" && t[k] !== d[k]) n++;
  return n;
}

/**
 * Per-minute multipliers for a side.
 * @param ctx { oppTactics, oppPace, leading, minute, squadPhysical, tallSquad }
 */
export function tacticEffects(t, ctx = {}) {
  const ment = MENTALITY_BY_ID[t.mentality] || MENTALITY_BY_ID.neutral;
  const p = (t.pressing ?? 2) - 2;
  const l = (t.line ?? 2) - 2;
  const w = (t.width ?? 2) - 2;
  const tp = (t.tempo ?? 2) - 2;
  const d = (t.passing ?? 2) - 2;
  const opp = ctx.oppTactics || defaultTactics();
  const oppAttacking = ["positive", "offensive", "all_out"].includes(opp.mentality);
  const oppHighLine = (opp.line ?? 2) >= 3;

  let attack = ment.attack;
  let concede = ment.concede;
  let poss = ment.poss;
  attack *= 1 + 0.025 * p + 0.03 * tp + 0.01 * w;
  poss += 0.02 * p - 0.015 * tp - 0.025 * d - 0.01 * w + 0.01 * l;
  if (l > 0) concede *= 1 + 0.03 * l * ((ctx.oppPace || 70) > 78 ? 1.6 : 1);
  if (l < 0) {
    concede *= 1 - 0.02 * -l;
    attack *= 1 - 0.02 * -l;
  }
  if (p > 0 && l < 0) concede *= 1 + 0.03 * p; // pressing high with a deep line opens the midfield
  concede *= 1 + 0.02 * tp;
  if (d > 0 && oppHighLine) attack *= 1 + 0.05 * d;
  if (t.counterPress) {
    poss += 0.015;
  }
  if (t.counter) {
    attack *= oppAttacking ? 1.07 : 1.02;
    poss -= 0.02;
  }
  const lateLead = t.timeWasting && ctx.leading && (ctx.minute || 0) >= 70;
  if (lateLead) {
    attack *= 0.75;
    concede *= 0.9;
  }
  return {
    attack,
    concede,
    poss,
    // opponent's chances are dampened by our counter-press / offside trap
    oppAttack: (t.counterPress ? 0.96 : 1) * (t.offsideTrap ? 0.97 : 1),
    corner: 1 + 0.12 * w + (t.setPieces === "short" ? -0.05 : 0),
    cornerGoal: t.setPieces === "far_post" ? (ctx.tallSquad ? 1.18 : 0.95) : t.setPieces === "near_post" ? 1.06 : t.setPieces === "short" ? 0.92 : 1,
    foulsCommitted: 1 + 0.08 * p + (t.counterPress ? 0.06 : 0) + (lateLead ? 0.15 : 0),
    oppOffside: (1 + Math.max(0, l) * 0.25) * (t.offsideTrap ? 1.6 : 1),
    drain: 1 + 0.07 * p + 0.04 * tp + (t.counterPress ? 0.06 : 0) - (lateLead ? 0.08 : 0),
    yellow: lateLead ? 1.4 : 1,
  };
}

/** AI managers adapt to the scoreline like FM's opposition. */
export function aiAdjust(t, { goalDiff, minute, strengthGap }) {
  const next = { ...t };
  if (minute >= 60 && goalDiff < 0) {
    next.mentality = goalDiff <= -2 || minute >= 78 ? "all_out" : "offensive";
    next.tempo = 3;
    next.pressing = Math.max(next.pressing, 3);
  } else if (minute >= 70 && goalDiff > 0) {
    next.mentality = goalDiff >= 2 ? "cautious" : "defensive";
    next.timeWasting = true;
    next.pressing = Math.min(next.pressing, 1);
  } else if (minute >= 75 && goalDiff === 0) {
    next.mentality = strengthGap > 3 ? "offensive" : strengthGap < -3 ? "cautious" : next.mentality;
  }
  return next;
}

/** Starting tactics for a CPU club from its relative strength. */
export function aiInitialTactics(strengthGap, seed = 0) {
  const t = defaultTactics();
  const r = ((seed * 9301 + 49297) % 233280) / 233280;
  if (strengthGap > 6) Object.assign(t, { mentality: "positive", pressing: 3, line: 3, tempo: 3 });
  else if (strengthGap > 2) Object.assign(t, { mentality: "positive", pressing: r > 0.5 ? 3 : 2 });
  else if (strengthGap < -6) Object.assign(t, { mentality: "defensive", pressing: 1, line: 1, counter: true, passing: 3 });
  else if (strengthGap < -2) Object.assign(t, { mentality: "cautious", pressing: 2, counter: r > 0.4 });
  if (r > 0.75) t.width = 3;
  return t;
}
