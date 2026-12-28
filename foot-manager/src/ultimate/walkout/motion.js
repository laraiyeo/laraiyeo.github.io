/**
 * motion.js — how the walkout's player moves: the walk seen from the front and
 * the celebrations, as angles for the joints in Figure.js. No React in here.
 *
 * Angles are degrees, clockwise on the screen. An arm hangs at 0; for the arm
 * on the left of the screen a positive shoulder angle lifts it outwards, for
 * the other one a negative angle does (the poses are written for the left arm
 * and mirrored).
 */
const TAU = Math.PI * 2;
export const SAMPLES = 16;
export const AT = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);

/** One leg's lift (0–1) through the cycle; the other leg is half a cycle later. */
export const lift = (t, late = 0) => Math.max(0, Math.sin(TAU * (t + late)));

/** What each joint does during a cycle of the walk (two steps), t = 0–1. */
export const WALK = {
  // Towards the camera a raised knee shows as a shorter, slightly bigger leg
  thigh: (t, late) => -0.2 * lift(t, late),
  shin: (t, late) => 0.12 * lift(t, late),
  hip: (t, late) => 2.5 * lift(t, late),
  // Arms swing against the legs: forward is a bent elbow and a shorter arm
  shoulder: (t, late) => 3 + 7 * Math.sin(TAU * (t + late + 0.5)),
  elbow: (t, late) => -26 * lift(t, late + 0.5),
  arm: (t, late) => -0.1 * lift(t, late + 0.5),
  sway: (t) => 2.6 * Math.sin(TAU * t),
  bob: (t) => -3.4 * Math.abs(Math.sin(TAU * t)),
  lean: (t) => 1.8 * Math.sin(TAU * t),
  head: (t) => -2.4 * Math.sin(TAU * t + 0.6),
};

/** { left: [shoulder, elbow], right: [shoulder, elbow], pump, legs, head } — right as if it were the left arm */
export const CELEBRATIONS = {
  arms: { left: [146, 14], right: [146, 14], pump: 9, legs: 9, head: 0, hops: 2 },
  sky: { left: [171, 4], right: [171, 4], pump: 3, legs: 5, head: 0, hops: 0 },
  flex: { left: [80, 92], right: [80, 92], pump: 5, legs: 8, head: 0, hops: 1 },
  folded: { left: [14, -98], right: [15, -104], pump: 0, legs: 5, head: 0, hops: 0 },
  point: { left: [44, -98], right: [160, 6], pump: 4, legs: 6, head: 4, hops: 0 },
  ear: { left: [44, -98], right: [46, 138], pump: 3, legs: 6, head: 7, hops: 0 },
};
const FOR = {
  GK: ["arms", "folded", "point", "flex"],
  DEF: ["folded", "flex", "arms", "point"],
  MID: ["ear", "sky", "arms", "point", "folded"],
  FWD: ["arms", "ear", "sky", "point", "flex"],
};
/** Each player has his own; a hero or a Team of the Season card always jumps for joy. */
export function celebrationFor(card, hash = 0) {
  if (card?.special && card.special !== "inform") return "arms";
  const list = FOR[card?.pos] || FOR.FWD;
  return list[Math.abs(hash) % list.length];
}

/** Where a position is on the little pitch of the position beat (0–100, attack on top). */
export const SPOTS = {
  GK: [50, 91], RB: [84, 72], RWB: [87, 62], LB: [16, 72], LWB: [13, 62], CB: [50, 76], RCB: [64, 76], LCB: [36, 76],
  CDM: [50, 61], CM: [50, 50], RM: [84, 46], LM: [16, 46], CAM: [50, 36], RW: [83, 24], LW: [17, 24], CF: [50, 23], ST: [50, 15],
  DEF: [50, 76], MID: [50, 50], FWD: [50, 16],
};
export const spotOf = (pos) => SPOTS[String(pos || "").toUpperCase()] || SPOTS.MID;
