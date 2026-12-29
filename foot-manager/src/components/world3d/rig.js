/**
 * rig.js — how a body moves: its 22 joints, recorded movement (body/motion.js:
 * running, kicking, sliding …), poses set by hand, and the passing from one to
 * the next without a jump.
 *
 * A pose is written one of two ways, and both can be mixed:
 *   by hand     { y, lean, roll, spine, twist, side, head, headY, la, lf, … }
 *               (figure.js zero()): angles in radians
 *   recorded    { q } — 22 turns and the place of the hips (POSE numbers); any
 *               hand-set part beside it ({ ...g, ra: [2.5, 0.2] }) goes on top
 *
 * Body space: feet on y = 0, facing +z, x to its left. 1 = a metre, 1.8 m tall.
 */
import { BIND, PIVOT } from "./body/human";
import { MOTION } from "./body/motion";

export const J = { HIPS: 0, CHEST: 1, HEAD: 2, LA: 3, LF: 4, RA: 5, RF: 6, LT: 7, LS: 8, LB: 9, RT: 10, RS: 11, RB: 12, PROP: 13, SPINE: 14, NECK: 15, CL: 16, CR: 17, HL: 18, HR: 19, TL: 20, TR: 21 };
export const JOINTS = 22;
export { PIVOT };
const PARENT = [-1, 14, 15, 16, 3, 17, 5, 0, 7, 8, 0, 10, 11, 19, 0, 1, 1, 1, 4, 6, 9, 12];
const ORDER = [0, 14, 1, 15, 2, 16, 17, 3, 5, 4, 6, 18, 19, 7, 10, 8, 11, 9, 12, 20, 21, 13];
const OTHER = [0, 1, 2, 5, 6, 3, 4, 10, 11, 12, 7, 8, 9, 13, 14, 15, 17, 16, 19, 18, 21, 20];
/** Numbers in a pose: 22 turns (x, y, z, w), then the hips: x, height, z. */
export const POSE = JOINTS * 4 + 3;
const HX = 88, HY = 89, HZ = 90;
export const HIP = PIVOT[0][1];
/** Bind matrices for the shader: from the pose the body was modelled in to the one its joints rest in. */
export const BINDS = new Float32Array(BIND.flat());

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** base64 → bytes. */
export function bytesOf(s) {
  const T = bytesOf.t || (bytesOf.t = (() => { const t = new Uint8Array(128); [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].forEach((c, i) => (t[c.charCodeAt(0)] = i)); return t; })());
  const n = s.length, pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0, o = new Uint8Array((n >> 2) * 3 - pad);
  for (let i = 0, k = 0; i < n; i += 4) {
    const v = (T[s.charCodeAt(i)] << 18) | (T[s.charCodeAt(i + 1)] << 12) | (T[s.charCodeAt(i + 2)] << 6) | T[s.charCodeAt(i + 3)];
    o[k++] = v >> 16;
    if (k < o.length) o[k++] = (v >> 8) & 255;
    if (k < o.length) o[k++] = v & 255;
  }
  return o;
}

// ── Recorded movement ────────────────────────────────────────────────────────
const clips = {};
export function clip(name) {
  let c = clips[name];
  if (c) return c;
  const m = MOTION[name], raw = new Int16Array(bytesOf(m.d).buffer), F = new Float32Array(m.n * POSE), W = 87;
  for (let f = 0; f < m.n; f++) {
    const o = f * POSE, r = f * W;
    F[o + HX] = raw[r] / 8000; F[o + HY] = raw[r + 1] / 8000; F[o + HZ] = raw[r + 2] / 8000;
    for (let j = 0, k = r + 3; j < JOINTS; j++) {
      if (j === J.PROP) { F[o + 55] = 1; continue; }
      for (let i = 0; i < 4; i++) F[o + j * 4 + i] = raw[k++] / 32767;
    }
  }
  return (clips[name] = { ...m, d: null, F, secs: m.loop ? m.n / m.fps : (m.n - 1) / m.fps });
}
/** A clip `t` seconds in (a loop: `t` rounds of it), mirrored if side < 0, into `out` with weight w (blending adds up; settle() after). */
function add(out, c, t, w, side = 1) {
  const n = c.n;
  let f = c.loop ? (t - Math.floor(t)) * n : clamp(t * c.fps, 0, n - 1);
  const a = Math.min(n - 1, f | 0), b = a + 1 < n ? a + 1 : c.loop ? 0 : a, k = f - a, F = c.F, A = a * POSE, B = b * POSE;
  for (let j = 0; j < JOINTS; j++) {
    const s = (side < 0 ? OTHER[j] : j) * 4, d = j * 4;
    let x = F[A + s] + (F[B + s] - F[A + s]) * k, y = F[A + s + 1] + (F[B + s + 1] - F[A + s + 1]) * k, z = F[A + s + 2] + (F[B + s + 2] - F[A + s + 2]) * k, q = F[A + s + 3] + (F[B + s + 3] - F[A + s + 3]) * k;
    if (c.loop && b === 0 && F[A + s] * F[B + s] + F[A + s + 1] * F[B + s + 1] + F[A + s + 2] * F[B + s + 2] + F[A + s + 3] * F[B + s + 3] < 0) {
      x = F[A + s] - (F[B + s] + F[A + s]) * k; y = F[A + s + 1] - (F[B + s + 1] + F[A + s + 1]) * k; z = F[A + s + 2] - (F[B + s + 2] + F[A + s + 2]) * k; q = F[A + s + 3] - (F[B + s + 3] + F[A + s + 3]) * k;
    }
    if (side < 0) { y = -y; z = -z; }
    const v = out[d] * x + out[d + 1] * y + out[d + 2] * z + out[d + 3] * q < 0 ? -w : w;
    out[d] += x * v; out[d + 1] += y * v; out[d + 2] += z * v; out[d + 3] += q * v;
  }
  out[HX] += (F[A + HX] + (F[B + HX] - F[A + HX]) * k) * w * (side < 0 ? -1 : 1);
  out[HY] += (F[A + HY] + (F[B + HY] - F[A + HY]) * k) * w;
  out[HZ] += (F[A + HZ] + (F[B + HZ] - F[A + HZ]) * k) * w;
}
function settle(o) {
  for (let i = 0; i < 88; i += 4) {
    const l = 1 / (Math.sqrt(o[i] * o[i] + o[i + 1] * o[i + 1] + o[i + 2] * o[i + 2] + o[i + 3] * o[i + 3]) || 1);
    o[i] *= l; o[i + 1] *= l; o[i + 2] *= l; o[i + 3] *= l;
  }
  return o;
}
/** One moment of a clip: t in seconds (a loop goes round), side −1 the other way about. */
export function play(name, t, side = 1) {
  const c = clip(name), o = new Float32Array(POSE);
  add(o, c, c.loop ? t / c.secs : t, 1, side);
  return pure(settle(o));
}

// ── Getting about ────────────────────────────────────────────────────────────
// The recorded gaits on a scale of speed: [metres a second, [clip, share] …]
const GAITS = [[0, [["idle", 1]]], [0.9, [["walk", 1]]], [1.5, [["walk", 1]]], [2.7, [["jog", 1]]], [3.7, [["run", 1]]], [5.8, [["fast", 0.6], ["run", 0.4]]], [8.4, [["sprint", 0.72], ["run", 0.28]]]];
const BACK = [[0, [["idle", 1]]], [0.7, [["back", 1]]], [1.4, [["back", 1]]], [3, [["jog", 1, -1]]]];
const W = [];
/** The gaits in use at a speed: W = [clip, share, which way round] … and how far one round of them goes. */
function gaits(L, v, share) {
  let i = 0;
  while (i < L.length - 2 && v > L[i + 1][0]) i++;
  const k = clamp((v - L[i][0]) / (L[i + 1][0] - L[i][0]), 0, 1), e = k * k * (3 - 2 * k);
  [[L[i][1], 1 - e], [L[i + 1][1], e]].forEach(([g, s]) => s > 0.001 && g.forEach(([n, p, r = 1]) => W.push(n, p * s * share, r, 1)));
}
/**
 * Moving at v m/s, `way` radians off to his left of where he faces, `ph` of the
 * way through two steps, at the clock t. → { q, ph, v, stride }: the pose, and how
 * many metres a round of it covers (what to move `ph` on by).
 */
export function stride(v, way = 0, ph = 0, t = 0, s = 0, still = "idle") {
  W.length = 0;
  const f = Math.cos(way), x = Math.sin(way), side = Math.abs(x) < 0.25 ? 0 : x * x, go = clamp(v / 0.5, 0, 1);
  gaits(f >= -0.15 ? GAITS : BACK, v, 1 - side * go);
  if (side) W.push("side", side * go, 1, x > 0 ? 1 : -1);
  const o = new Float32Array(POSE);
  let len = 0, all = 0;
  for (let i = 0; i < W.length; i += 4) {
    const name = W[i] === "idle" ? still : W[i], w = W[i + 1], c = clip(name);
    if (W[i] === "idle") add(o, c, (t + s * 1.7) / c.secs, w);
    else {
      add(o, c, ph * W[i + 2], w, W[i + 3]);
      len += c.stride * w; all += w;
    }
  }
  // (creeping along: short steps)
  const amp = all > 0.02 ? (len / all) * clamp(all * 1.15, 0.35, 1) : 1;
  // On the grass: walking one foot always is, running he's in the air between two steps, and never in the ground
  chain(settle(o), 1);
  const low = lowest();
  o[HY] -= low < 0 ? low : Math.max(low * clamp((2.6 - v) / 0.9, 0, 1), Math.min(low, 0.014));
  return pure(o, { ph, v, stride: amp });
}

// ── Set by hand ──────────────────────────────────────────────────────────────
export const zero = () => ({ y: 0, lean: 0, roll: 0, yaw: 0, spine: 0, twist: 0, side: 0, head: 0, headY: 0, la: [0, 0.12], lf: 0.15, ra: [0, 0.12], rf: 0.15, lt: [0, 0.03], ls: 0, lb: 0, rt: [0, 0.03], rs: 0, rb: 0 });
/** Turn j of o: Ry · Rx · Rz. */
function set(o, j, x, y, z) {
  const a = Math.cos(x / 2), b = Math.sin(x / 2), c = Math.cos(y / 2), d = Math.sin(y / 2), e = Math.cos(z / 2), f = Math.sin(z / 2), i = j * 4;
  // Ry·Rx = (b c, a d, −b d, a c)
  const X = b * c, Y = a * d, Z = -b * d, Q = a * c;
  o[i] = X * e + Y * f; o[i + 1] = Y * e - X * f; o[i + 2] = Z * e + Q * f; o[i + 3] = Q * e - Z * f;
}
/** o[j] = the turn (x, y, z, w) and then o[j]. */
function pre(o, j, x, y, z, w) {
  const i = j * 4, a = o[i], b = o[i + 1], c = o[i + 2], d = o[i + 3];
  o[i] = w * a + x * d + y * c - z * b; o[i + 1] = w * b - x * c + y * d + z * a; o[i + 2] = w * c + x * b - y * a + z * d; o[i + 3] = w * d - x * a - y * b - z * c;
}
function arm(o, k, sw, out) {
  // A raised arm takes the shoulder up with it
  const cx = Math.cos(out), up = Math.acos(clamp(Math.cos(sw) * cx, -1, 1)), lift = clamp((up - 0.9) * 0.3, 0, 0.5) * (k > 0 ? 1 : -1), A = k > 0 ? J.LA : J.RA;
  set(o, k > 0 ? J.CL : J.CR, 0, 0, lift);
  set(o, A, -sw, 0, k > 0 ? out : -out);
  if (lift) pre(o, A, 0, 0, -Math.sin(lift / 2), Math.cos(lift / 2));
}
// What can touch the ground, on the old straight-legged measure the hand-set poses were drawn on and on this body: [joint, point, how thick]
const TOUCH = [[0, 0.12, 0.95, 0, 0.1], [0, -0.12, 0.95, 0, 0.1], [8, 0.1, 0.53, 0.02, 0.06], [11, -0.1, 0.53, 0.02, 0.06], [9, 0.1, 0.025, -0.04, 0.025], [12, -0.1, 0.025, -0.04, 0.025], [20, 0.112, 0.02, 0.2, 0.02], [21, -0.112, 0.02, 0.2, 0.02], [18, 0.2, 0.78, 0.03, 0.03], [19, -0.2, 0.78, 0.03, 0.03], [1, 0.17, 1.38, 0, 0.09], [1, -0.17, 1.38, 0, 0.09], [2, 0, 1.7, 0.04, 0.1]];
const LEG0 = [0.42, 0.415, 0.085]; // thigh, shin and ankle of the measure
/** How high his soles would be over the ground, stood on legs of the measure: what a hand-set `y` means. */
function clearance(P) {
  const one = (t, s, b) => {
    const a = P.lean - t[0], c = a + s, d = c + b, w = Math.cos(t[1]), knee = -LEG0[0] * Math.cos(a) * w - 0.06;
    return Math.min(knee, -(LEG0[0] * Math.cos(a) + LEG0[1] * Math.cos(c)) * w - Math.max(LEG0[2] * Math.cos(d) - 0.06 * Math.sin(d), LEG0[2] * Math.cos(d) + 0.15 * Math.sin(d)));
  };
  const r = Math.cos(P.roll), over = Math.abs(Math.sin(P.roll)), h = 0.92 + P.y;
  // (his soles, a hip, a shoulder: whichever is lowest)
  return Math.min(h + Math.min(one(P.lt, P.ls, P.lb), one(P.rt, P.rs, P.rb)) * r, h - 0.09 - over * 0.12, h + 0.48 * Math.cos(P.lean + (P.spine || 0)) * r - over * 0.19 - 0.06);
}
const G = new Float32Array(JOINTS * 9), X = new Float32Array(JOINTS * 3);
/** Every joint's turn and place from a pose's numbers. */
function chain(q, wide) {
  for (let n = 0; n < JOINTS; n++) {
    const j = ORDER[n], p = PARENT[j], i = j * 4, g = j * 9, x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3];
    const a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w), d = 2 * (x * y + z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - x * w), h = 2 * (x * z - y * w), k = 2 * (y * z + x * w), l = 1 - 2 * (x * x + y * y);
    if (p < 0) {
      G[g] = a; G[g + 1] = b; G[g + 2] = c; G[g + 3] = d; G[g + 4] = e; G[g + 5] = f; G[g + 6] = h; G[g + 7] = k; G[g + 8] = l;
      X[0] = q[HX]; X[1] = q[HY]; X[2] = q[HZ];
      continue;
    }
    const u = p * 9, A = PIVOT[j], B = PIVOT[p], ox = (A[0] - B[0]) * wide, oy = A[1] - B[1], oz = A[2] - B[2];
    for (let r = 0; r < 3; r++) {
      const m = G[u + r * 3], m1 = G[u + r * 3 + 1], m2 = G[u + r * 3 + 2];
      G[g + r * 3] = m * a + m1 * d + m2 * h; G[g + r * 3 + 1] = m * b + m1 * e + m2 * k; G[g + r * 3 + 2] = m * c + m1 * f + m2 * l;
      X[j * 3 + r] = X[p * 3 + r] + m * ox + m1 * oy + m2 * oz;
    }
  }
}
/** The lowest of him, with the hips where they are. */
function lowest() {
  let low = 9;
  for (let n = 0; n < TOUCH.length; n++) {
    const [j, x, y, z, r] = TOUCH[n], P = PIVOT[j], g = j * 9 + 3;
    low = Math.min(low, X[j * 3 + 1] + G[g] * (x - P[0]) + G[g + 1] * (y - P[1]) + G[g + 2] * (z - P[2]) - r);
  }
  return low;
}
/** Any pose → its numbers (in `out`). */
export function resolve(P, out = new Float32Array(POSE)) {
  if (P.length) { if (P !== out) out.set(P); return out; }
  const own = !P.q;
  if (own) {
    out.fill(0);
    for (let i = 3; i < 88; i += 4) out[i] = 1;
    out[HY] = HIP;
  } else {
    out.set(P.q);
    if (P.plain === P) return out;
  }
  const { la, ra, lt, rt } = P, trunk = P.spine != null || P.twist != null || P.side != null, sp = P.spine || 0, tw = P.twist || 0, sd = P.side || 0, legs = lt && rt;
  if (own) {
    set(out, J.HIPS, P.lean || 0, 0, P.roll || 0);
    if (tw) { const a = -tw * 0.2, i = 0, s = Math.sin(a), c = Math.cos(a), x = out[i], y = out[1], z = out[2], w = out[3]; out[0] = x * c - z * s; out[1] = y * c + w * s; out[2] = z * c + x * s; out[3] = w * c - y * s; }
  } else {
    if (P.lean) pre(out, 0, Math.sin(P.lean / 2), 0, 0, Math.cos(P.lean / 2));
    if (P.roll) pre(out, 0, 0, 0, Math.sin(P.roll / 2), Math.cos(P.roll / 2));
  }
  if (trunk) { set(out, J.SPINE, sp * 0.45, tw * 0.4, sd * 0.45); set(out, J.CHEST, sp * 0.55, tw * 0.6, sd * 0.55); }
  if (P.head != null || P.headY != null) {
    const h = (P.head || 0) - sp * 0.4, y = (P.headY || 0) - tw * 0.6;
    set(out, J.NECK, h * 0.4, y * 0.4, 0); set(out, J.HEAD, h * 0.6, y * 0.6, 0);
  }
  if (la) arm(out, 1, la[0], la[1]);
  if (ra) arm(out, -1, ra[0], ra[1]);
  if (P.lf != null) { set(out, J.LF, -P.lf, 0, 0); set(out, J.HL, 0, 0, 0.06); }
  if (P.rf != null) { set(out, J.RF, -P.rf, 0, 0); set(out, J.HR, 0, 0, -0.06); }
  if (lt) set(out, J.LT, -lt[0], 0, lt[1]);
  if (rt) set(out, J.RT, -rt[0], 0, -rt[1]);
  if (P.ls != null) set(out, J.LS, P.ls, 0, 0);
  if (P.rs != null) set(out, J.RS, P.rs, 0, 0);
  if (P.lb != null) { set(out, J.LB, P.lb, 0, 0); set(out, J.TL, 0, 0, 0); }
  if (P.rb != null) { set(out, J.RB, P.rb, 0, 0); set(out, J.TR, 0, 0, 0); }
  if (P.look) turnTo(out, P.look[0], P.look[1]);
  if (legs) {
    // On this body's legs, as far off the ground as it was drawn
    chain(out, 1);
    const whole = own ? P : { lean: 0, roll: 0, y: 0, lb: 0, rb: 0, ls: 0, rs: 0, ...P, y: P.y || 0 };
    out[HY] += Math.max(0, clearance(whole)) - lowest();
  } else if (P.y) {
    out[HY] += P.y;
    if (P.y < 0) { chain(out, 1); out[HY] -= Math.min(0, lowest()); }
  }
  if (P.tip) {
    // Leaning into a turn or a burst of pace, from the feet
    const [f, s] = P.tip, l = Math.hypot(f, s);
    if (l > 0.002) {
      const S = Math.sin(l / 2) / l, c = Math.cos(l), n = Math.sin(l), h = out[HY];
      pre(out, 0, f * S, 0, -s * S, Math.cos(l / 2));
      out[HX] += (h * n * s) / l; out[HZ] += (h * n * f) / l; out[HY] = h * c + 0.012 * l;
    }
  }
  return out;
}
/** His head (and a little of his chest) towards something: radians to his left, and down. */
function turnTo(o, y, x) {
  [[J.CHEST, 0.22], [J.NECK, 0.33], [J.HEAD, 0.45]].forEach(([j, k]) => {
    const a = (y * k) / 2, b = (x * k) / 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    pre(o, j, ca * sb, sa * cb, -sa * sb, ca * cb);
  });
}
/** Numbers with nothing on top. (It points at itself, so a copy with something changed is known not to be.) */
const pure = (q, g) => {
  const p = { q, ph: g?.ph, v: g?.v, stride: g?.stride };
  p.plain = p;
  return p;
};
/** From one pose to another, t of the way. */
export function mixP(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  if (a.length) a = pure(a);
  if (b.length) b = pure(b);
  if (!a.q && !b.q) {
    const o = {};
    for (const k in a) o[k] = Array.isArray(a[k]) ? (b[k] ? [a[k][0] + (b[k][0] - a[k][0]) * t, a[k][1] + (b[k][1] - a[k][1]) * t] : a[k]) : typeof a[k] === "number" && typeof b[k] === "number" ? a[k] + (b[k] - a[k]) * t : a[k];
    return o;
  }
  const p = resolve(a), q = b.plain === b ? b.q : resolve(b);
  for (let i = 0; i < 88; i += 4) {
    const s = p[i] * q[i] + p[i + 1] * q[i + 1] + p[i + 2] * q[i + 2] + p[i + 3] * q[i + 3] < 0 ? -t : t, r = 1 - t;
    p[i] = p[i] * r + q[i] * s; p[i + 1] = p[i + 1] * r + q[i + 1] * s; p[i + 2] = p[i + 2] * r + q[i + 2] * s; p[i + 3] = p[i + 3] * r + q[i + 3] * s;
  }
  for (let i = 88; i < POSE; i++) p[i] += (q[i] - p[i]) * t;
  return pure(settle(p), a);
}
/** The same pose on the other side. */
export const mirror = (p) => ({ ...p, roll: -p.roll, yaw: -p.yaw, twist: -p.twist, side: -p.side, headY: -p.headY, la: p.ra, ra: p.la, lf: p.rf, rf: p.lf, lt: p.rt, rt: p.lt, ls: p.rs, rs: p.ls, lb: p.rb, rb: p.lb });

/**
 * Somebody's movement from frame to frame. What he should be doing (`pose`) is
 * shown as it is; when that changes to something else (`key`), the difference
 * between the two is taken along and dies away, so he flows from one into the
 * other while the new one is already moving.
 */
export class Flow {
  constructor() {
    this.now = new Float32Array(POSE);
    this.want = new Float32Array(POSE);
    this.off = new Float32Array(JOINTS * 3 + 3);
    this.vel = new Float32Array(JOINTS * 3 + 3);
    this.key = null;
    this.left = 0;
    this.fresh = true;
  }
  /** half: seconds for half of the difference to go. */
  step(pose, key, dt, half = 0.085) {
    const { now, want, off, vel } = this;
    resolve(pose, want);
    if (this.fresh) {
      this.fresh = false;
      this.key = key;
      this.left = 0;
      now.set(want);
      return now;
    }
    if (key !== this.key) {
      this.key = key;
      this.left = half * 9;
      for (let j = 0; j < JOINTS; j++) {
        // now · want⁻¹, as a turning axis
        const i = j * 4, a = now[i], b = now[i + 1], c = now[i + 2], d = now[i + 3], x = -want[i], y = -want[i + 1], z = -want[i + 2], w = want[i + 3];
        let X1 = d * x + a * w + b * z - c * y, Y1 = d * y - a * z + b * w + c * x, Z1 = d * z + a * y - b * x + c * w, W1 = d * w - a * x - b * y - c * z;
        if (W1 < 0) { X1 = -X1; Y1 = -Y1; Z1 = -Z1; W1 = -W1; }
        const l = Math.sqrt(X1 * X1 + Y1 * Y1 + Z1 * Z1), k = l > 1e-6 ? (2 * Math.atan2(l, W1)) / l : 2, o = j * 3;
        off[o] = X1 * k; off[o + 1] = Y1 * k; off[o + 2] = Z1 * k;
      }
      for (let i = 0; i < 3; i++) off[66 + i] = now[88 + i] - want[88 + i];
      vel.fill(0);
    }
    if (this.left <= 0) {
      now.set(want);
      return now;
    }
    this.left -= dt;
    const y = 1.3863 / half, e = Math.exp(-y * dt);
    for (let i = 0; i < 69; i++) {
      const j = vel[i] + off[i] * y;
      off[i] = e * (off[i] + j * dt);
      vel[i] = e * (vel[i] - j * y * dt);
    }
    for (let j = 0; j < JOINTS; j++) {
      const o = j * 3, x = off[o], u = off[o + 1], z = off[o + 2], l = Math.sqrt(x * x + u * u + z * z), i = j * 4;
      now[i] = want[i]; now[i + 1] = want[i + 1]; now[i + 2] = want[i + 2]; now[i + 3] = want[i + 3];
      if (l > 1e-5) { const s = Math.sin(l / 2) / l; pre(now, j, x * s, u * s, z * s, Math.cos(l / 2)); }
    }
    for (let i = 0; i < 3; i++) now[88 + i] = want[88 + i] + off[66 + i];
    return now;
  }
}

const OUT = new Float32Array(JOINTS * 12), TMP = new Float32Array(POSE);
// How much of somebody's build shows at each joint (not in his head, hands and feet)
const GIRTH = [1, 1, 0.25, 1, 0.8, 1, 0.8, 1, 0.9, 0, 1, 0.9, 0, 0, 1, 0.6, 1, 1, 0, 0, 0, 0];
/** Joint matrices of a pose at (x, y, z), facing yaw, built `size` tall (1 = 1.8 m) and `wide`. One shared array: copy it to keep it. */
export function jointsOf(P, x, y, z, yaw, size = 1, wide = 1) {
  const q = P.length ? P : P.plain === P ? P.q : resolve(P, TMP), a = yaw + (P.yaw || 0), c = Math.cos(a) * size, s = Math.sin(a) * size;
  chain(q, 1 + (wide - 1) * 0.7);
  for (let j = 0; j < JOINTS; j++) {
    const g = j * 9, o = j * 12, P0 = PIVOT[j], w = 1 + (wide - 1) * GIRTH[j], x0 = X[j * 3], y0 = X[j * 3 + 1], z0 = X[j * 3 + 2];
    for (let i = 0; i < 3; i++) {
      const k = i === 1 ? 1 : w, u = G[g + i] * k, v = G[g + 3 + i] * k, t = G[g + 6 + i] * k;
      OUT[o + i] = c * u + s * t; OUT[o + 4 + i] = v * size; OUT[o + 8 + i] = -s * u + c * t;
    }
    OUT[o + 3] = c * x0 + s * z0 + x - (OUT[o] * P0[0] + OUT[o + 1] * P0[1] + OUT[o + 2] * P0[2]);
    OUT[o + 7] = y0 * size + y - (OUT[o + 4] * P0[0] + OUT[o + 5] * P0[1] + OUT[o + 6] * P0[2]);
    OUT[o + 11] = -s * x0 + c * z0 + z - (OUT[o + 8] * P0[0] + OUT[o + 9] * P0[1] + OUT[o + 10] * P0[2]);
  }
  return OUT;
}
/** A point of the body (as it rests) in the world, by the joint it goes with. */
export function pointOf(m, j, x, y, z) {
  const i = j * 12;
  return [0, 4, 8].map((r) => m[i + r] * x + m[i + r + 1] * y + m[i + r + 2] * z + m[i + r + 3]);
}
/** Where the palm of a hand is in the world: 1 left, −1 right. */
export const handOf = (m, side) => pointOf(m, side > 0 ? J.HL : J.HR, side * 0.185, 0.775, 0.03);
