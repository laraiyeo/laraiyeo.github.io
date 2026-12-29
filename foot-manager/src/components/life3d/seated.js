/**
 * seated.js: him on a bike or at the wheel. His hips are put where the seat is
 * and his arms and legs bent so that hands and feet are where they should be.
 */
import { J, jointsOf, PIVOT, pointOf, zero } from "../world3d/rig";
import { wheelHold } from "./carModels";

const gap = (a, b) => Math.hypot(...PIVOT[a].map((v, i) => v - PIVOT[b][i]));
const THIGH = gap(J.LT, J.LS), SHIN = gap(J.LS, J.LB), UPPER = gap(J.LA, J.LF), LOWER = gap(J.LF, J.HL) + 0.075; // (to the palm)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Two bones reaching (forward, up): [how far the first is swung forward, how far the joint is bent, which way: 1 the knee, −1 the elbow]. */
function reach(f, u, a, b, way) {
  const d = clamp(Math.hypot(f, u), Math.abs(a - b) + 0.02, a + b - 0.004), bend = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  return [Math.atan2(f, -u) + way * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), bend];
}
/**
 * hips [x, y, z] · feet, hands: [left, right], each [x, y, z] (his ankles, his
 * palms), all from where he's put and facing the way he does. Returns the pose
 * and how far up or down (dy) and along (dx, dz) to draw him with it.
 */
export function seated({ hips, feet = null, hands, spine = 0, head = 0, headY = 0, roll = 0 }, size = 1) {
  const P = { ...zero(), spine, head, headY, lt: [1.4, 0.06], rt: [1.4, 0.06], ls: 1.2, rs: 1.2 };
  const to = (p) => [(p[0] - hips[0]) / size, (p[1] - hips[1]) / size, (p[2] - hips[2]) / size];
  const at = (m, j) => pointOf(m, j, ...PIVOT[j]);
  if (feet) feet.forEach((p, i) => {
    const q = to(p), k = i ? -1 : 1, hip = PIVOT[i ? J.RT : J.LT], o = PIVOT[J.HIPS], [s, b] = reach(q[2] - (hip[2] - o[2]), q[1] - (hip[1] - o[1]), THIGH, SHIN, 1);
    P[i ? "rt" : "lt"] = [s, clamp(((q[0] - hip[0]) * k) / 0.8, -0.2, 0.3)];
    P[i ? "rs" : "ls"] = b;
    P[i ? "rb" : "lb"] = clamp(s - b, -0.7, 0.6) * 0.85; // (the sole nearly level)
  });
  const m = jointsOf(P, 0, 0, 0, 0), h = at(m, J.HIPS), S = [at(m, J.LA), at(m, J.RA)];
  hands.forEach((p, i) => {
    const q = to(p), k = i ? -1 : 1, [s, b] = reach(q[2] - (S[i][2] - h[2]), q[1] - (S[i][1] - h[1]), UPPER, LOWER, -1);
    P[i ? "ra" : "la"] = [s + spine, clamp(((q[0] - (S[i][0] - h[0])) * k) / 0.5, -0.5, 0.5)];
    P[i ? "rf" : "lf"] = b;
  });
  P.roll = roll;
  const g = at(jointsOf(P, 0, 0, 0, 0), J.HIPS);
  return { pose: P, dx: hips[0] - g[0] * size, dy: hips[1] * Math.cos(roll) - g[1] * size, dz: hips[2] - g[2] * size };
}

/** On the bike: `turn` how far round the pedals are. */
export const PEDAL = { x: 0.13, y: 0.3, z: -0.06, r: 0.16 };
export function onBike(turn, roll, size) {
  const foot = (k) => [k * PEDAL.x, PEDAL.y + Math.cos(turn + (k > 0 ? 0 : Math.PI)) * PEDAL.r + 0.09, PEDAL.z - 0.09 + Math.sin(turn + (k > 0 ? 0 : Math.PI)) * PEDAL.r];
  return seated({ hips: [0, 0.96, -0.2], feet: [foot(1), foot(-1)], hands: [[0.27, 1.0, 0.24], [-0.27, 1.0, 0.24]], spine: 0.42, head: -0.3, roll }, size);
}
/** In a car without a roof. steer: −1 .. 1 */
export function atWheel(id, steer, size) {
  const w = wheelHold(id), hand = (t) => [w.x + Math.cos(t) * 0.17, w.y + Math.sin(t) * 0.15 + 0.01, w.z - Math.sin(t) * 0.07 - 0.02], a = 0.45 - steer * 0.5;
  return seated({ hips: w.hips, hands: [hand(a), hand(Math.PI - 0.45 - steer * 0.5)], spine: -0.06, headY: -steer * 0.4 }, size);
}
