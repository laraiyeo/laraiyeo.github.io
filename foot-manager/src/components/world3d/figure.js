/**
 * figure.js — the people on the pitch: a modelled body in shirt, shorts and
 * boots (body/human.js) bent by its joints (rig.js), what's painted on it and
 * what it wears, and the poses that aren't recorded movement: diving, falling,
 * celebrating, warming up. The build, skin and hair come from the player.
 *
 * Body space: feet on y = 0, facing +z, x to its left. 1 = a metre.
 */
import * as SH from "./shaders";
import { Program } from "./program";
import { cross3, norm3, sub3 } from "./mat";
import { cellIndex } from "./glyphs";
import { MESH } from "./body/human";
import { bandAt, CROWN_FROM, crownAt, crownFacing, crownOf } from "../face/crown";
import { BINDS, bytesOf, handOf, J, jointsOf, JOINTS, mirror, mixP, play, resolve, stride, zero } from "./rig";

export { crownOf, handOf, J, jointsOf, mixP, zero };
/** Bytes in a vertex: place (3 × 16 bit, 1/8000 m, in the pose it was modelled in), along the limb, how open to the sky, normal, part, 4 joints and their weights. */
export const VERTEX = 20;

// ── The mesh ─────────────────────────────────────────────────────────────────
export const PART = { SHIRT: 0, ARM: 1, HAND: 2, SHORTS: 3, LEG: 4, BOOT: 5, HEAD: 6, HAIR: 7, SKIN: 8, PROP: 9, EYE: 11 };
/** Inverse of a joint's bind matrix: from how he rests back to how he was modelled. */
const BACK = Array.from({ length: JOINTS }, (_, j) => {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = BINDS.subarray(j * 12, j * 12 + 12), D = 1 / (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g));
  const m = [(e * i - f * h) * D, (c * h - b * i) * D, (b * f - c * e) * D, (f * g - d * i) * D, (a * i - c * g) * D, (c * d - a * f) * D, (d * h - e * g) * D, (b * g - a * h) * D, (a * e - b * d) * D];
  return [m[0], m[1], m[2], -(m[0] * x + m[1] * y + m[2] * z), m[3], m[4], m[5], -(m[3] * x + m[4] * y + m[5] * z), m[6], m[7], m[8], -(m[6] * x + m[7] * y + m[8] * z)];
});
/** Things built from rings round a line: what's worn and carried, and most clothes (life3d/dressed.js). Made on the body at rest. */
export class Body {
  constructor() {
    this.v = [];
  }
  /** Rings [centre x, y, z, half width, half depth, joint a, joint b, weight of b] joined into a smooth tube. */
  tube(part, rings, seg, o = {}) {
    const n = rings.length, P = [], N = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, r = rings[j], sq = r[8] || 0; // sq: squarer in section
        let sx = Math.sin(a), cz = Math.cos(a);
        if (sq) {
          const k = 1 / Math.pow(Math.abs(sx) ** (2 + sq * 3) + Math.abs(cz) ** (2 + sq * 3), 1 / (2 + sq * 3));
          sx *= k; cz *= k;
        }
        const f = o.shape ? o.shape(a, j / (n - 1)) : 1;
        P.push([r[0] + sx * r[3] * f, r[1], r[2] + cz * r[4] * f]);
      }
    const W = seg + 1;
    for (let j = 0; j < n; j++)
      for (let i = 0; i <= seg; i++) {
        const l = P[j * W + (i > 0 ? i - 1 : seg - 1)], r = P[j * W + (i < seg ? i + 1 : 1)], d = P[Math.max(0, j - 1) * W + i], u = P[Math.min(n - 1, j + 1) * W + i];
        let q = cross3(sub3(r, l), sub3(u, d));
        const c = P[j * W + i], out = [c[0] - rings[j][0], 0, c[2] - rings[j][2]];
        if (Math.hypot(...q) < 1e-9) q = j === 0 ? [0, rings[0][1] < rings[n - 1][1] ? -1 : 1, 0] : [0, rings[0][1] < rings[n - 1][1] ? 1 : -1, 0];
        q = norm3(q);
        if (q[0] * out[0] + q[2] * out[2] < 0) q = q.map((x) => -x);
        N.push(q);
      }
    const vAt = o.v || ((j) => j / (n - 1));
    const put = (j, i) => {
      const k = j * W + i, r = rings[j];
      this.v.push([P[k], N[k], r[5], r[6] ?? r[5], r[7] || 0, part, i / seg, vAt(j)]);
    };
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < seg; i++) {
        put(j, i); put(j, i + 1); put(j + 1, i + 1);
        put(j, i); put(j + 1, i + 1); put(j + 1, i);
      }
  }
  bytes() {
    const buf = new ArrayBuffer(this.v.length * VERTEX), p16 = new Int16Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf), c8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    this.v.forEach(([p, n, a, b, w, part, u, v], i) => {
      const A = BACK[a], B = BACK[b], o = i * VERTEX, at = (r, q, k) => (A[r] * q[0] + A[r + 1] * q[1] + A[r + 2] * q[2] + A[r + 3] * k) * (1 - w) + (B[r] * q[0] + B[r + 1] * q[1] + B[r + 2] * q[2] + B[r + 3] * k) * w;
      const N = [0, 4, 8].map((r) => at(r, n, 0)), l = Math.hypot(...N) || 1;
      for (let k = 0; k < 3; k++) { p16[(o >> 1) + k] = Math.round(at(k * 4, p, 1) * 8000); i8[o + 8 + k] = (N[k] / l) * 127; }
      u8[o + 6] = c8(v); u8[o + 7] = 255; u8[o + 11] = part;
      u8[o + 12] = a; u8[o + 13] = b; u8[o + 16] = 255 - c8(w); u8[o + 17] = c8(w);
    });
    return u8;
  }
}
/** A piece of the modelled body, or its hair: { v: vertex bytes, i: triangles }. Fine 0 .. rough 2. */
const pieces = {};
export function piece(name) {
  return (pieces[name] = pieces[name] || { v: bytesOf(MESH[name][0]), i: new Uint16Array(bytesOf(MESH[name][1]).buffer) });
}
/** Hair by style (faceTraits().hairStyle and beyond). */
export const HAIR_MESHES = ["none", "buzz", "short", "quiff", "afro", "long", "bun", "mohawk", "curtains", "locs", "fade", "ponytail", "mullet", "halfUp", "topLocs", "puff", "shortAfro"];
export function hairPiece(kind, rough) {
  if (kind === "none") return null;
  const name = `hair${rough ? 1 : 0}:${MESH[`hair0:${kind}`] ? kind : "short"}`, had = pieces[name], p = piece(name);
  if (rough && !had) {
    // (rough hair on a rough head: a touch prouder, or he'd show through it)
    const w = new Int16Array(p.v.buffer), n = new Int8Array(p.v.buffer);
    for (let o = 0; o < p.v.length; o += VERTEX) for (let a = 0; a < 3; a++) w[(o >> 1) + a] += (n[o + 8 + a] / 127) * 0.006 * 8000;
  }
  return p;
}

/**
 * A mesh with the top of its head in another shape (face/crown.js; key: crownOf()):
 * whatever is above the brow goes, be it skull, hair, a headband or a hat, so
 * nothing floats or cuts in. A modelled head has only a few corners up there:
 * long edges get one more in the middle first, on the curve between their ends,
 * until none is longer than `fine` metres. `band`: tied round the head, so it stays level.
 * Made once for each shape somebody has; drawn like any other body.
 */
const K = BINDS[J.HEAD * 12], KY = BINDS[J.HEAD * 12 + 7]; // (the head rests as it was modelled, but for this)
export function crowned({ v, i }, key, fine = 0.014, band = false) {
  if (!key) return { v, i };
  const n0 = v.length / VERTEX, p16 = new Int16Array(v.buffer, v.byteOffset, v.length >> 1), i8 = new Int8Array(v.buffer, v.byteOffset, v.length);
  const P = [], N = [], B = [], add = (p, n, from) => P.push(p) && N.push(n) && B.push(from) - 1;
  for (let k = 0; k < n0; k++) { const o = k * VERTEX; add([(p16[o >> 1] / 8000) * K, (p16[(o >> 1) + 1] / 8000) * K + KY, (p16[(o >> 1) + 2] / 8000) * K], [i8[o + 8] / 127, i8[o + 9] / 127, i8[o + 10] / 127], [k, k]); }
  const went = [], at = (k) => (went[k] = went[k] || (band ? bandAt : crownAt)(key, P[k])), far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], most = fine * fine;
  let tris = i;
  for (let turn = 0; turn < 4; turn++) {
    const next = [], mids = new Map();
    // (the corner in the middle of an edge, or -1: the same answer from both its triangles)
    const mid = (a, b) => {
      if (P[a][1] <= CROWN_FROM && P[b][1] <= CROWN_FROM) return -1;
      const id = a < b ? a * 65536 + b : b * 65536 + a;
      if (mids.has(id)) return mids.get(id);
      let m = -1;
      if (Math.max(far(P[a], P[b]), far(at(a), at(b))) > most) {
        const p = P[a], q = P[b], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], long = Math.hypot(...d) * 0.45, held = (x) => Math.max(-long, Math.min(long, x)), ka = held(dot(d, N[a])), kb = held(-dot(d, N[b])), n = [0, 1, 2].map((c) => N[a][c] + N[b][c]), l = Math.hypot(...n) || 1, round = v[B[a][0] * VERTEX + 11] === PART.HEAD ? 0.06 : 0.125; // (the skull a little flatter than what grows on it)
        m = add([0, 1, 2].map((c) => (p[c] + q[c]) / 2 - (N[a][c] * ka + N[b][c] * kb) * round), n.map((c) => c / l), B[a][0] <= B[b][0] ? [B[a][0], B[b][1]] : [B[b][0], B[a][1]]);
      }
      mids.set(id, m);
      return m;
    };
    for (let t = 0; t < tris.length; t += 3) {
      const q = [tris[t], tris[t + 1], tris[t + 2]], m = [mid(q[0], q[1]), mid(q[1], q[2]), mid(q[2], q[0])], cut = m.filter((x) => x >= 0).length;
      if (!cut) next.push(...q);
      else if (cut === 3) next.push(q[0], m[0], m[2], m[0], q[1], m[1], m[2], m[1], q[2], m[0], m[1], m[2]);
      else if (cut === 1) { const s = m.findIndex((x) => x >= 0), a = q[s], b = q[(s + 1) % 3], c = q[(s + 2) % 3]; next.push(a, m[s], c, m[s], b, c); }
      else { const s = m.findIndex((x) => x < 0), a = q[s], b = q[(s + 1) % 3], c = q[(s + 2) % 3], bc = m[(s + 1) % 3], ca = m[(s + 2) % 3]; next.push(a, b, bc, a, bc, ca, ca, bc, c); }
    }
    if (next.length === tris.length) break;
    tris = next;
  }
  const out = new Uint8Array(P.length * VERTEX), w16 = new Int16Array(out.buffer), w8 = new Int8Array(out.buffer);
  P.forEach((p, k) => {
    const o = k * VERTEX, [a, b] = B[k].map((x) => x * VERTEX);
    out.set(v.subarray(a, a + VERTEX), o);
    if (k >= n0) { out[o + 6] = (v[a + 6] + v[b + 6]) >> 1; out[o + 7] = (v[a + 7] + v[b + 7]) >> 1; }
    if (p[1] <= CROWN_FROM) return;
    const q = at(k);
    const n = band ? N[k] : crownFacing(key, p, N[k]), proud = band ? 0.004 : v[a + 11] === PART.HAIR ? 0.002 * Math.min(1, (p[1] - CROWN_FROM) / 0.012) : 0; // (hair a touch prouder, or the skull would show through it at a corner)
    for (let c = 0; c < 3; c++) { w16[(o >> 1) + c] = Math.round(((q[c] + n[c] * proud - (c === 1 ? KY : 0)) / K) * 8000); w8[o + 8 + c] = Math.round(n[c] * 127); }
  });
  return { v: out, i: new Uint16Array(tris) };
}
/** …for something made of loose corners (a Body): numbered on the way in. */
export const crownedLoose = (bytes, key, band) => crowned({ v: bytes, i: Uint16Array.from({ length: bytes.length / VERTEX }, (_, k) => k) }, key, 0.02, band);
/** How long an edge may be on the head, by distance. */
export const CROWN_EDGE = [0.017, 0.026, 0.038];

/** Things worn on the head, each in its own colour: a headband (one for big hair, a thin one), sports glasses, an earring each side, a strip across the nose. */
function wornMesh(kind) {
  const H = J.HEAD, g = new Body(), ring = (y, h, w, d, z = 0.054) => g.tube(PART.PROP, [[0, y, z, w * 0.97, d * 0.97, H], [0, y + h * 0.2, z, w, d, H], [0, y + h * 0.8, z, w, d, H], [0, y + h, z, w * 0.96, d * 0.96, H]], 18);
  const lump = (x, y, z, w, h, d) => g.tube(PART.PROP, [[x, y - h, z, w * 0.4, d * 0.4, H], [x, y - h * 0.6, z, w, d, H], [x, y + h * 0.6, z, w, d, H], [x, y + h, z, w * 0.4, d * 0.4, H]], 6);
  if (kind === "band") ring(1.724, 0.032, 0.0905, 0.119);
  if (kind === "bandBig") ring(1.724, 0.032, 0.118, 0.142);
  if (kind === "bandThin") ring(1.734, 0.012, 0.0905, 0.119);
  if (kind === "glasses") {
    ring(1.684, 0.009, 0.089, 0.109);
    [1, -1].forEach((k) => lump(k * 0.0315, 1.688, 0.157, 0.027, 0.02, 0.006));
  }
  if (kind === "lens") [1, -1].forEach((k) => lump(k * 0.0315, 1.688, 0.159, 0.0215, 0.0145, 0.0065));
  if (kind === "earL" || kind === "earR") lump(kind === "earL" ? 0.081 : -0.081, 1.638, 0.036, 0.0065, 0.008, 0.0065);
  if (kind === "strip") lump(0, 1.671, 0.166, 0.017, 0.006, 0.006);
  return g.bytes();
}
export const WORN = ["band", "bandBig", "bandThin", "glasses", "lens", "earL", "earR", "strip"];

/** Things carried: 1 the referee's card, 2 an assistant's flag, 3 a physio's bag. */
function propMesh(kind) {
  const g = new Body(), x = -0.187, P = J.PROP;
  const q = (w, h, d, y, z = 0.03) => g.tube(PART.PROP, [[x, y, z, w, d, P, P, 0, 1], [x, y + h, z, w, d, P, P, 0, 1]], 4);
  if (kind === 1) q(0.05, 0.13, 0.004, 0.655);
  if (kind === 2) { q(0.012, 0.52, 0.012, 0.29); g.tube(PART.PROP, [[x, 0.30, 0.18, 0.006, 0.16, P, P, 0, 1], [x, 0.58, 0.18, 0.006, 0.16, P, P, 0, 1]], 4); }
  if (kind === 3) q(0.09, 0.22, 0.16, 0.5);
  return g.bytes();
}

// ── Poses ────────────────────────────────────────────────────────────────────
const lerp = (a, b, t) => a + (b - a) * t;
/**
 * A movement through several poses: keys = [[seconds, pose], …]. A smooth curve
 * through all of them (Hermite), so nothing stops at one pose before it goes on
 * to the next.
 */
function through(t, keys) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const [ta, a] = keys[i], [tb, b] = keys[i + 1], h = tb - ta, u = (t - ta) / h, u2 = u * u, u3 = u2 * u;
  const before = keys[i - 1], after = keys[i + 2];
  const one = (p, q, o, r) => {
    // (how fast it's going at either end; none at the very ends, and never past a turning point)
    const s = (q - p) / h, s0 = before ? (p - o) / (ta - before[0]) : 0, s1 = after ? (r - q) / (after[0] - tb) : 0;
    const ma = before && s0 * s > 0 ? (2 * s0 * s) / (s0 + s) : 0, mb = after && s1 * s > 0 ? (2 * s1 * s) / (s1 + s) : 0;
    return (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * h * ma + (3 * u2 - 2 * u3) * q + (u3 - u2) * h * mb;
  };
  const out = {};
  for (const k in a) {
    const o = before ? before[1][k] : 0, r = after ? after[1][k] : 0;
    out[k] = Array.isArray(a[k]) ? [one(a[k][0], b[k][0], o ? o[0] : 0, r ? r[0] : 0), one(a[k][1], b[k][1], o ? o[1] : 0, r ? r[1] : 0)] : one(a[k], b[k], o, r);
  }
  return out;
}
/**
 * Angles in radians. Swings: + = forward for thighs and arms, knees bend with
 * +, elbows with +. [swing, out to the side] for arms and thighs.
 */
/** Seconds into each clip when the ball is met. */
export const KICK_AT = { shot: 0.45, pass: 0.35, jump: 0.683, throw: 0.3 };
export const POSES = {
  idle: (t, s) => play("idle", t + s * 1.7),
  ready: (t, s) => ({ ...zero(), y: -0.10, spine: 0.32, head: -0.28, la: [0.55, 0.45], ra: [0.55, 0.45], lf: 0.9, rf: 0.9, lt: [0.55, 0.22], rt: [0.55, 0.22], ls: 0.75, rs: 0.75, lb: -0.2, rb: -0.2, twist: 0.05 * Math.sin(t * 2.2 + s) }),
  /** ph: 0..1 through two steps; v: metres a second. */
  move: (ph, v) => stride(v, 0, ph),
  /** Through the ball: t seconds from when his boot meets it (before: < 0). hard: a shot. side: 1 the right foot. */
  kick: (t, hard, side = 1) => { const n = hard ? "shot" : "pass"; return play(n, t + KICK_AT[n], side); },
  /** Up for a header, t seconds from when he meets it: he goes back at the waist and snaps through it. */
  header: (t, high = 1) => {
    const g = play("jump", t + KICK_AT.jump), k = t < -0.2 ? 0 : t < -0.05 ? (t + 0.2) / 0.15 : t < 0.03 ? 1 - ((t + 0.05) / 0.08) * 1.9 : -0.9 * Math.max(0, 1 - (t - 0.03) / 0.3), up = Math.max(0, g.q[89] - 0.969);
    return { ...g, y: up * (high - 1), spine: -0.34 * k, head: -0.22 * k };
  },
  /** A slide tackle, t seconds in: out of his run onto the turf, one leg at the ball, the other folded under him. side: 1 the right leg leads, −1 the left. */
  slide: (t = 0.34, side = 1) => play("slide", t * 1.25, side),
  /** …and up out of it into a run. t: seconds */
  slideUp: (t, side = 1) => play("slideup", t, side),
  /** A standing tackle, t 0..1: he sits on one leg and hooks the ball away with the other, foot low, body behind it. side as in slide. */
  poke: (t, side = 1) => {
    const out = Math.sin(Math.PI * Math.min(1, t / 0.8)), z = zero();
    const p = { ...z, y: -0.10 - 0.16 * out, lean: -0.05 - 0.22 * out, spine: 0.22 + 0.10 * out, head: 0.16, twist: -0.12 * out, lt: [0.35 + 0.4 * out, 0.12], ls: 0.6 + 0.75 * out, lb: 0.1, rt: [0.2 + 0.85 * out, 0.06], rs: 0.75 - 0.68 * out, rb: 0.1 + 0.25 * out, la: [-0.35 - 0.35 * out, 0.6], lf: 0.5, ra: [0.3, 0.55 + 0.35 * out], rf: 0.55 };
    return side < 0 ? mirror(p) : p;
  },
  /** Brought down, t seconds after: his feet go from under him, he lands on hip and shoulder, rolls and holds his shin. */
  felled: (t = 1.2, side = 1) => {
    const z = zero(), p = through(t, [
      [0, { ...z, y: -0.06, lean: 0.22, spine: 0.2, lt: [0.55, 0.06], ls: 1.0, rt: [-0.4, 0.06], rs: 1.1, rb: 0.5, la: [0.7, 0.6], lf: 0.7, ra: [0.5, 0.7], rf: 0.6 }],
      [0.18, { ...z, y: -0.35, lean: 0.34, roll: -0.42, spine: 0.3, head: -0.2, lt: [0.75, 0.1], ls: 1.4, rt: [0.1, 0.1], rs: 1.5, rb: 0.6, la: [1.0, 0.75], lf: 0.5, ra: [0.85, 0.5], rf: 0.5 }],
      [0.4, { ...z, y: -0.74, lean: 0.10, roll: -1.28, spine: 0.36, head: -0.1, lt: [0.95, 0.12], ls: 1.3, rt: [0.5, 0.16], rs: 1.0, la: [1.2, 0.35], lf: 0.8, ra: [0.9, 0.5], rf: 0.9 }],
      [0.75, { ...z, y: -0.76, roll: -1.46, spine: 0.62, head: 0.25, lt: [1.5, 0.08], ls: 1.75, rt: [1.15, 0.14], rs: 1.45, la: [0.95, 0.1], lf: 0.7, ra: [0.8, 0.2], rf: 0.9 }],
      [1.3, { ...z, y: -0.76, roll: -1.38, spine: 0.7, head: 0.3, lt: [1.62, 0.06], ls: 1.9, rt: [1.2, 0.14], rs: 1.35, la: [0.98, 0.06], lf: 0.8, ra: [0.86, 0.14], rf: 0.95 }],
    ]);
    return side < 0 ? mirror(p) : p;
  },
  /** Going headlong: t seconds after his feet were taken. */
  trip: (t, side = 1) => play("trip", t, side),
  /** Knocked onto his back, and up from there. */
  floored: (t, side = 1) => play("knock", t, side),
  rise: (t, side = 1) => play("getup", t, side),
  /** Up again from the grass: a knee, a push, and he stands. t: 0..1 */
  getup: (t) => through(t, [
    [0, { ...zero(), y: -0.62, lean: -0.05, spine: 0.55, head: -0.05, lt: [1.5, 0.12], ls: 1.9, rt: [0.45, 0.12], rs: 1.95, rb: 0.6, la: [0.35, 0.3], lf: 0.35, ra: [0.75, 0.25], rf: 0.6 }],
    [0.4, { ...zero(), y: -0.40, lean: 0.10, spine: 0.62, head: -0.18, lt: [1.42, 0.08], ls: 1.5, rt: [0.05, 0.08], rs: 1.45, rb: 0.6, la: [0.75, 0.2], lf: 0.6, ra: [0.55, 0.2], rf: 0.6 }],
    [1, { ...zero(), y: -0.08, lean: 0.03, spine: 0.24, head: -0.15, lt: [0.4, 0.12], ls: 0.55, rt: [0.05, 0.12], rs: 0.35, la: [0.3, 0.28], lf: 0.7, ra: [0.3, 0.28], rf: 0.7 }],
  ]),
  /**
   * A keeper's dive to its left (side 1) or right (−1), t seconds after he goes,
   * at `up` 0 along the grass .. 1 the top corner. He loads the near leg, pushes
   * off it, is at full stretch when the ball gets there, comes down on his side,
   * slides, and then either curls round the ball (held 0..1) or pushes himself up.
   */
  dive: (t, side, up, held = 0) => {
    // (as a dive to his left; the other side is its mirror image)
    const z = zero(), low = 1 - up, reach = 2.72 - 0.2 * low;
    const curl = { ...z, y: -0.74, roll: -1.34, spine: 0.62, head: 0.42, la: [1.02, -0.08], ra: [1.0, -0.12], lf: 1.62, rf: 1.62, lt: [1.25, 0.06], ls: 1.5, rt: [0.95, 0.08], rs: 1.25 };
    const push = { ...z, y: -0.74, roll: -1.02, spine: 0.22, twist: 0.12, head: -0.15, la: [1.5, 0.35], ra: [1.15, 0.12], lf: 0.35, rf: 0.55, lt: [1.0, 0.1], ls: 1.35, rt: [0.55, 0.14], rs: 0.95 };
    const last = mixP(push, curl, held), slid = mixP({ ...z, y: -0.76, roll: -1.5, spine: 0.10, head: -0.24, la: [reach - 0.25, 0], ra: [2.25, 0.02], lf: 0.35, rf: 0.45, lt: [0.62, 0.1], ls: 0.95, rt: [0.22, 0.16], rs: 0.5 }, curl, held * 0.55);
    const p = through(t, [
      [0, { ...z, y: -0.13, roll: -0.03, spine: 0.33, head: -0.28, la: [0.62, 0.42], ra: [0.62, 0.42], lf: 0.9, rf: 0.9, lt: [0.6, 0.2], rt: [0.58, 0.22], ls: 0.85, rs: 0.8, lb: -0.2, rb: -0.2 }],
      [0.07, { ...z, y: -0.27 - 0.08 * low, roll: -0.24, side: -0.08, spine: 0.36, head: -0.3, la: [0.8, 0.5], ra: [0.72, 0.3], lf: 0.95, rf: 0.95, lt: [1.0, 0.34], rt: [0.62, 0.1], ls: 1.35, rs: 0.7, lb: -0.3, rb: 0.1 }],
      [0.19, { ...z, y: lerp(-0.44, 0.10, up), roll: lerp(-0.96, -0.72, up), spine: 0.14, head: -0.24, la: [1.75, 0.22], ra: [1.55, 0.12], lf: 0.45, rf: 0.6, lt: [0.42, 0.22], rt: [0.08, 0.2], ls: 0.32, rs: 0.22, lb: 0.5, rb: 0.6 }],
      [0.34, { ...z, y: lerp(-0.60, 0.74, up), roll: lerp(-1.42, -1.16, up), spine: -0.03, head: -0.3, la: [reach, 0.04], ra: [reach - 0.12, -0.10], lf: 0.08, rf: 0.14, lt: [0.30, 0.16], rt: [-0.16, 0.2], ls: 0.55, rs: 0.18, lb: 0.6, rb: 0.7 }],
      [0.52, { ...z, y: lerp(-0.76, 0.34, up), roll: lerp(-1.5, -1.46, up), spine: 0.02, head: -0.28, la: [reach, 0.02], ra: [reach - 0.18, -0.10], lf: 0.14, rf: 0.2, lt: [0.48, 0.12], rt: [-0.05, 0.22], ls: 0.75, rs: 0.32, lb: 0.5, rb: 0.6 }],
      [0.64 + 0.18 * up, { ...z, y: -0.77, roll: -1.53, spine: 0.08, head: -0.2, la: [reach - 0.12, -0.02], ra: [reach - 0.3, -0.08], lf: 0.26, rf: 0.34, lt: [0.66, 0.1], rt: [0.14, 0.18], ls: 1.0, rs: 0.45, lb: 0.3, rb: 0.4 }],
      [0.95 + 0.1 * up, slid],
      [1.3, last],
    ]);
    return side > 0 ? p : mirror(p);
  },
  /** Headlong, at a man's feet or out to a loose ball: hands first and flat on the grass, then round the ball (held 0..1) or up on his elbows. */
  plunge: (t, held = 0) => {
    const z = zero(), reach = 2.75;
    const curl = { ...z, y: -0.70, lean: 1.36, spine: 0.5, head: 0.1, la: [1.35, -0.1], ra: [1.35, -0.1], lf: 1.35, rf: 1.35, lt: [0.95, 0.12], ls: 1.3, rt: [0.7, 0.12], rs: 1.15 };
    const push = { ...z, y: -0.74, lean: 1.36, spine: -0.14, head: -0.5, la: [1.55, 0.3], ra: [1.55, 0.3], lf: 0.8, rf: 0.8, lt: [0.2, 0.14], ls: 0.5, rt: [-0.05, 0.14], rs: 0.25 };
    const flat = { ...z, y: -0.79, lean: 1.5, spine: -0.08, head: -0.5, la: [reach, 0.1], ra: [reach, 0.1], lf: 0.12, rf: 0.12, lt: [0.04, 0.12], ls: 0.35, rt: [-0.1, 0.12], rs: 0.2, lb: 0.6, rb: 0.7 };
    return through(t, [
      [0, { ...z, y: -0.16, lean: 0.1, spine: 0.42, head: -0.3, la: [0.8, 0.3], ra: [0.8, 0.3], lf: 0.8, rf: 0.8, lt: [0.75, 0.16], rt: [0.6, 0.16], ls: 0.95, rs: 0.9 }],
      [0.09, { ...z, y: -0.32, lean: 0.55, spine: 0.4, head: -0.45, la: [1.5, 0.25], ra: [1.5, 0.25], lf: 0.5, rf: 0.5, lt: [0.9, 0.14], rt: [0.2, 0.12], ls: 1.1, rs: 0.6, rb: 0.5 }],
      [0.2, { ...z, y: -0.42, lean: 1.2, spine: 0.05, head: -0.55, la: [reach - 0.2, 0.12], ra: [reach - 0.2, 0.12], lf: 0.1, rf: 0.1, lt: [0.2, 0.12], rt: [-0.2, 0.12], ls: 0.4, rs: 0.15, lb: 0.6, rb: 0.8 }],
      [0.36, flat],
      [0.8, mixP(flat, curl, held * 0.8)],
      [1.3, mixP(push, curl, held)],
    ]);
  },
  /** Straight up with both arms, `hop` metres off the ground, t seconds after he bent his knees. */
  leap: (t, hop) => {
    const up = Math.min(1, Math.max(0, t / 0.16)), load = Math.max(0, 1 - t / 0.13) + Math.max(0, Math.min(1, (t - 0.68) / 0.08));
    return { ...zero(), y: hop - 0.2 * load, spine: 0.22 * load - 0.06 * up, head: -0.45 * up, la: [lerp(1.0, 3.0, up), 0.1], ra: [lerp(1.0, 3.0, up), 0.1], lf: lerp(0.9, 0.12, up), rf: lerp(0.9, 0.12, up), lt: [0.5 * load + 0.42 * up * (1 - load), 0.08], ls: 0.8 * load + 0.75 * up * (1 - load), rt: [0.5 * load, 0.08], rs: 0.8 * load + 0.2, lb: 0.5 * up, rb: 0.6 * up };
  },
  catch: (t) => ({ ...zero(), y: 0.12 * Math.sin(t * Math.PI), spine: 0.12, la: [1.75, -0.16], ra: [1.75, -0.16], lf: 0.55, rf: 0.55, lt: [0.15, 0.08], rt: [0.1, 0.08], ls: 0.3, rs: 0.25 }),
  celebrate: (t, s) => {
    const k = s % 4, b = Math.abs(Math.sin(t * 6 + s));
    if (k === 0) return { ...zero(), y: b * 0.28, la: [2.7, 0.35], ra: [2.7, 0.35], lf: 0.25 + 0.3 * b, rf: 0.25 + 0.3 * b, head: -0.3, ls: 0.3 * b, rs: 0.3 * b };
    if (k === 1) return { ...zero(), la: [0.1, 1.55], ra: [0.1, 1.55], lf: 0.1, rf: 0.1, head: -0.35, spine: -0.12, lt: [0.1, 0.1], rt: [0, 0.1] };
    if (k === 2) return { ...zero(), y: b * 0.12, la: [2.9, 0.1], lf: 0.2 + 0.7 * b, ra: [0.5, 0.35], rf: 1.7, head: -0.2, twist: 0.3 * Math.sin(t * 5) };
    return { ...zero(), y: -0.44, spine: -0.22, head: -0.4, la: [0.5, 1.35], ra: [0.5, 1.35], lf: 1.25, rf: 1.25, lt: [0.12, 0.14], rt: [0.12, 0.14], ls: 1.65, rs: 1.65, lb: 0.9, rb: 0.9 };
  },
  dejected: (t, s) => (s % 2 ? { ...play("idle", t + s), spine: 0.12, head: 0.25, la: [2.35, 0.75], ra: [2.35, 0.75], lf: 2.15, rf: 2.15 } : { ...zero(), y: -0.10, spine: 0.75, head: 0.35, la: [0.55, 0.08], ra: [0.55, 0.08], lf: 0.2, rf: 0.2, lt: [0.45, 0.1], rt: [0.45, 0.1], ls: 0.55, rs: 0.55 }),
  down: (t) => ({ ...zero(), y: -0.82, lean: 1.45, spine: 0.25, head: -0.15, la: [2.75, 0.45], lf: 0.35, ra: [0.02, 0.35], rf: 0.1, lt: [0.02 + 0.06 * Math.sin(t * 3), 0.12], ls: 0.75 + 0.2 * Math.sin(t * 3), lb: -0.6, rt: [-0.08, 0.1], rs: 0.12, rb: -0.9 }),
  kneel: () => ({ ...zero(), y: -0.42, spine: 0.5, head: 0.2, la: [0.9, 0.1], ra: [0.9, 0.1], lf: 0.7, rf: 0.7, lt: [1.45, 0.05], ls: 1.55, rt: [0.05, 0.05], rs: 1.6, rb: 0.9 }),
  sit: (t, s) => ({ ...zero(), y: -0.45, spine: 0.10 + 0.03 * Math.sin(t + s), la: [0.45, 0.1], ra: [0.45, 0.1], lf: 0.9, rf: 0.9, lt: [1.5, 0.1], rt: [1.5, 0.1], ls: 1.45, rs: 1.45, head: 0, headY: 0.3 * Math.sin(t * 0.4 + s) }),
  /** Arms folded, or talking with his hands: a manager on his line. */
  folded: (t, s) => play("folded", t + s),
  talk: (t, s) => play("talk", t + s),
  signal: (t = 0) => ({ ...play("idle", t), ra: [2.85, 0.1], rf: 0.05, la: [0.05, 0.15], lf: 0.2 }),
  flag: (t = 0) => ({ ...play("idle", t), ra: [2.9, 0.12], rf: 0.05 }),
  /** A keeper's long throw, t seconds from letting it go. */
  hurl: (t) => play("throw", t + KICK_AT.throw),
  throwin: (t) => {
    const k = Math.min(1, t * 2.2);
    return { ...zero(), spine: lerp(-0.3, 0.3, k), la: [lerp(3.3, 2.1, k), 0.05], ra: [lerp(3.3, 2.1, k), 0.05], lf: lerp(1.3, 0.2, k), rf: lerp(1.3, 0.2, k), lt: [0.25, 0.05], rt: [-0.25, 0.05], rs: 0.3 };
  },
  clap: (t) => { const b = Math.abs(Math.sin(t * 9)) * 0.22; return { ...zero(), la: [0.95, -0.36 + b * 1.5], ra: [0.95, -0.36 + b * 1.5], lf: 1.0 + b * 0.6, rf: 1.0 + b * 0.6, spine: 0.05 }; },
};

/**
 * What people do in a scene (engine/scenes.js `act`). g: the way they'd be
 * standing or running · t: the clock · s: their own number · q: seconds since
 * they began it.
 */
const bob = (t, w, s = 0) => Math.abs(Math.sin(t * w + s));
const up = (a, b, l = 0.12, r = l) => ({ la: a, ra: b, lf: l, rf: r });
export const ACTS = {
  // Celebrations
  roar: (g, t, s) => POSES.celebrate(t, s % 3),
  cheer: (g, t, s) => ({ ...g, ...up([2.55 + 0.3 * Math.sin(t * 7 + s), 0.4], [2.55 - 0.3 * Math.sin(t * 7 + s), 0.4], 0.3), head: -0.2 }),
  arms: (g) => ({ ...g, ...up([0.12, 1.42], [0.12, 1.42]), head: -0.3, spine: -0.08 }),
  point: (g, t, s) => (s % 2 ? { ...g, ra: [2.5, 0.25], rf: 0.05, head: -0.25 } : { ...g, la: [2.5, 0.25], lf: 0.05, head: -0.25 }),
  sky: (g, t, s) => ({ ...play("idle", t + s), ...up([2.86, 0.16], [2.86, 0.16], 0.05), head: -0.62, spine: -0.16 - 0.03 * Math.sin(t * 2) }),
  knees: (g, t) => ({ ...zero(), y: -0.45, lean: -0.18, spine: -0.2 + 0.05 * Math.sin(t * 4), head: -0.35, ...up([0.55, 1.35], [0.55, 1.35], 0.35), lt: [0.22, 0.22], rt: [0.22, 0.22], ls: 1.72, rs: 1.72, lb: 0.95, rb: 0.95 }),
  plane: (g, t) => ({ ...g, ...up([0.08, 1.5], [0.08, 1.5], 0.03), roll: 0.26 * Math.sin(t * 2.4), side: 0.1 * Math.sin(t * 2.4), head: -0.12 }),
  ears: (g, t, s) => ({ ...play("idle", t + s), ...up([1.15, 1.02], [1.15, 1.02], 2.42), spine: 0.06, headY: 0.5 * Math.sin(t * 1.3) }),
  hush: (g, t, s) => ({ ...play("idle", t + s), ra: [1.12, -0.2], rf: 2.05, head: 0.02, headY: 0.35 * Math.sin(t * 1.1) }),
  flip: (g, t, s, q) => {
    const k = Math.max(0, Math.min(1, q / 0.62)), a = Math.max(0, Math.min(1, (k - 0.12) / 0.76)), h = Math.sin(a * Math.PI);
    return { ...zero(), y: h * 0.95 - 0.2 * Math.sin(k * Math.PI * 2) * (k < 0.12 ? 1 : 0), lean: -Math.PI * 2 * (a * a * (3 - 2 * a)), ...up([2.4 * (1 - h) + 0.9 * h, 0.2], [2.4 * (1 - h) + 0.9 * h, 0.2], 0.3), lt: [1.5 * h, 0.08], rt: [1.5 * h, 0.08], ls: 1.9 * h + 0.15, rs: 1.9 * h + 0.15, spine: 0.35 * h, exact: true };
  },
  huddle: (g, t, s) => ({ ...zero(), y: bob(t, 5.5, s % 2) * 0.2, spine: 0.24, head: 0.05, ...up([1.35, 0.85], [1.35, 0.85], 0.35), ls: 0.25, rs: 0.25, lt: [0.12, 0.08], rt: [0.06, 0.08] }),
  dance: (g, t, s) => play("dance", t + s * 0.31),
  cradle: (g, t) => ({ ...play("idle", t), twist: 0.34 * Math.sin(t * 3), side: 0.13 * Math.sin(t * 3), la: [0.62, -0.18], ra: [0.55, -0.18], lf: 1.45, rf: 1.35, head: 0.22 }),
  pick: () => ({ ...zero(), y: -0.28, spine: 1.0, ...up([1.2, 0.05], [1.2, 0.05]), lt: [0.95, 0.1], rt: [0.75, 0.1], ls: 1.0, rs: 0.9 }),
  tuck: (g) => ({ ...g, ra: [-0.12, 0.42], rf: 1.25 }),
  slump: (g, t, s) => (g.still && s % 3 === 0 ? POSES.dejected(t, s) : { ...g, head: 0.42, spine: 0.14, la: [0.05, 0.12], ra: [0.02, 0.12], lf: 0.25, rf: 0.25 }),
  clap: (g, t) => { const c = POSES.clap(t); return { ...g, la: c.la, ra: c.ra, lf: c.lf, rf: c.rf, spine: c.spine }; },
  talk: (g, t, s) => POSES.talk(t, s),
  folded: (g, t, s) => POSES.folded(t, s),
  ready: (g, t, s) => POSES.ready(t, s),
  // The warm-up
  toes: (g, t) => ({ ...zero(), spine: 1.28 + 0.09 * Math.sin(t * 2.2), lean: 0.12, head: 0.35, ...up([1.45, 0.02], [1.45, 0.02], 0.05), lt: [0.02, 0.1], rt: [0.02, 0.1], ls: 0.05, rs: 0.05 }),
  quad: (g, t, s) => ({ ...zero(), side: 0.05, lt: [-0.12, 0.04], ls: 2.3, lb: 0.6, la: [-0.62, 0.12], lf: 0.35, ra: [1.45 + 0.08 * Math.sin(t * 2 + s), 0.5], rf: 0.1, rs: 0.06 }),
  lunge: (g, t) => ({ ...zero(), y: -0.35 + 0.03 * Math.sin(t * 2.4), spine: 0.12, lt: [1.28, 0.05], ls: 1.32, rt: [-0.62, 0.05], rs: 0.55, rb: -0.5, ...up([0.78, 0.12], [0.78, 0.12], 0.4) }),
  twist: (g, t) => ({ ...zero(), twist: 0.85 * Math.sin(t * 2.3), ...up([1.25, 0.75], [1.25, 0.75], 1.7), lt: [0.05, 0.18], rt: [0.05, 0.18], ls: 0.1, rs: 0.1 }),
  circles: (g, t) => ({ ...zero(), ...up([1.57 + 1.35 * Math.sin(t * 3.6), 0.75 + 0.6 * Math.cos(t * 3.6)], [1.57 + 1.35 * Math.sin(t * 3.6), 0.75 + 0.6 * Math.cos(t * 3.6)], 0.05), lt: [0.05, 0.1], rt: [0, 0.1] }),
  calf: (g, t) => ({ ...zero(), y: -0.24 + 0.02 * Math.sin(t * 2), side: 0.18, spine: 0.3, lt: [0.08, 0.72], rt: [0.75, 0.3], rs: 1.15, rb: -0.2, ...up([0.75, 0.1], [0.75, 0.1], 0.6) }),
  highknees: (g) => { const a = (g.ph || 0) * Math.PI * 4, l = Math.max(0, Math.cos(a)), r = Math.max(0, -Math.cos(a)); return { ...g, y: 0.02 + 0.03 * Math.abs(Math.cos(a)), lean: 0, roll: 0, spine: 0.04, lt: [0.06 + 1.45 * l, 0.04], ls: 0.12 + 1.6 * l, lb: 0.1 - 0.3 * l, rt: [0.06 + 1.45 * r, 0.04], rs: 0.12 + 1.6 * r, rb: 0.1 - 0.3 * r, la: [0.9 * r - 0.35 * l, 0.14], ra: [0.9 * l - 0.35 * r, 0.14], lf: 1.45, rf: 1.45 }; },
  heels: (g) => { const a = (g.ph || 0) * Math.PI * 4, l = Math.max(0, Math.cos(a)), r = Math.max(0, -Math.cos(a)); return { ...g, y: 0.01 + 0.02 * Math.abs(Math.cos(a)), lean: 0.06, roll: 0, spine: 0.06, lt: [0.12 - 0.1 * l, 0.04], ls: 0.2 + 1.95 * l, lb: 0.5 * l, rt: [0.12 - 0.1 * r, 0.04], rs: 0.2 + 1.95 * r, rb: 0.5 * r, la: [0.45 * l - 0.35 * r, 0.14], ra: [0.45 * r - 0.35 * l, 0.14], lf: 1.35, rf: 1.35 }; },
  // The trophy
  hold: (g) => ({ ...g, ...up([0.72, -0.02], [0.72, -0.02], 1.3), spine: 0.04, head: 0.12 }),
  shake: (g, t) => ({ ...zero(), y: -0.30 + 0.035 * Math.sin(t * 26), spine: 0.62, head: -0.3, ...up([0.62 + 0.05 * Math.sin(t * 26), -0.02], [0.62 + 0.05 * Math.sin(t * 26), -0.02], 0.42), lt: [0.85, 0.2], rt: [0.85, 0.2], ls: 1.15, rs: 1.15, lb: -0.3, rb: -0.3 }),
  lift: (g, t, s, q) => ({ ...zero(), y: q > 0.35 ? bob(t, 5) * 0.14 : 0, ...up([2.8, 0.03], [2.8, 0.03], 0.1), head: -0.42, spine: -0.1, lt: [0.06, 0.12], rt: [0, 0.12] }),
  liftrun: (g) => ({ ...g, ...up([2.75, 0.03], [2.75, 0.03], 0.15), spine: 0.02, head: -0.25 }),
  crouch: (g, t, s) => ({ ...zero(), y: -0.27 + 0.022 * Math.sin(t * 22 + s), spine: 0.66, head: -0.32, ...up([1.05 + 0.1 * Math.sin(t * 22 + s), 0.28], [1.05 + 0.1 * Math.sin(t * 22 + s), 0.28], 0.35), lt: [0.8, 0.16], rt: [0.8, 0.16], ls: 1.1, rs: 1.1, lb: -0.3, rb: -0.3 }),
  leap: (g, t, s) => { const b = bob(t, 5.2 + (s % 5) * 0.16, s); return { ...zero(), y: b * 0.4, ...up([2.75, 0.32 + (s % 3) * 0.12], [2.75 - (s % 4) * 0.25, 0.35], 0.2 + 0.2 * b), head: -0.3, lt: [0.1, 0.1], rt: [0.05, 0.1], ls: 0.55 * b, rs: 0.4 * b, lb: 0.4 * b, rb: 0.4 * b }; },
  sway: (g, t) => ({ ...play("idle", t), ...up([-0.12, 1.22], [-0.12, 1.22], 0.3), side: 0.14 * Math.sin(t * 2.8), roll: 0.05 * Math.sin(t * 2.8), head: -0.12 }),
};

const rgb01 = (hex, d = [0.5, 0.5, 0.5]) => {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || "");
  if (!m) return d;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** utils/crest.js PATTERNS → the numbers pattern() in the shader knows. */
export const PATTERNS = { plain: 0, stripes: 1, thinStripes: 2, hoops: 3, halves: 4, quarters: 5, sash: 6, centreStripe: 7, band: 8, chief: 9, checks: 10, chevron: 11, split: 4, diagonal: 6, thinHoops: 12, cross: 13, saltire: 14 };
/** A kit (utils/kits.js) as the shader wants it. */
export function kitPaint(kit, o = {}) {
  const k = kit || {}, p = rgb01(k.primary, [0.8, 0.1, 0.15]), q = rgb01(k.secondary, [1, 1, 1]);
  return {
    shirt: p, shirt2: q, sleeve: rgb01(k.sleeves?.color, p), cuff: rgb01(k.sleeves?.cuff, rgb01(k.sleeves?.color, p)), collar: rgb01(k.collar?.color || k.collarColor, q),
    shorts: rgb01(k.shorts?.color, q), shorts2: rgb01(k.shorts?.trim, p), sock: rgb01(k.socks?.color, p), sock2: rgb01(k.socks?.trim, q), num: rgb01(k.number?.color, q),
    pattern: PATTERNS[k.pattern] ?? 0, long: k.sleeves?.length === "long" || o.long ? 1 : 0, sockStyle: k.socks?.style === "hoops" ? 2 : k.socks?.style === "top" ? 1 : 0, gloves: o.keeper ? 1 : 0,
  };
}
export { rgb01 };

const PLAIN = { socks: 0, sleeves: 0, tape: 0, ink: 0, glove: [0, 0, 0, 0], tapeTone: [1, 1, 1] };
/**
 * Draws a list of people. Each: { m: Float32Array joints, paint, skin, hair, hairKind, beard, boot, number, mud, prop, propColor, far, beardTone, wear, worn, crown }
 * far: false close to, true (or 1) further off, 2 a long way off.
 */
export function bodyAttrs(e) {
  const gl = e.gl;
  e.attr(0, 3, gl.SHORT, false, VERTEX, 0);
  e.attr(1, 2, gl.UNSIGNED_BYTE, true, VERTEX, 6);
  e.attr(2, 4, gl.BYTE, false, VERTEX, 8);
  e.attr(3, 4, gl.UNSIGNED_BYTE, false, VERTEX, 12);
  e.attr(4, 4, gl.UNSIGNED_BYTE, true, VERTEX, 16);
}
export class Figures {
  constructor(engine) {
    const e = (this.e = engine);
    this.p = new Program(e.gl, SH.BODY_VS, SH.BODY_FS, e.low);
    this.pd = new Program(e.gl, SH.BODY_DEPTH_VS, SH.DEPTH_FS);
    const up = (bytes) => bytes && this.upload(bytes);
    this.body = [0, 1, 2].map((k) => this.solid(piece(`body${k}`)));
    this.hair = {};
    this.met = new Set();
    this.shaped = {}; // heads with a top of their own, and what's on them
    this.props = [null, 1, 2, 3].map((k) => k && up(propMesh(k)));
    this.worn = Object.fromEntries(WORN.map((k) => [k, up(wornMesh(k))]));
    this.list = [];
  }
  /** A mesh in this shape of head (null: as it was modelled), sent to the card the first time somebody has it. */
  shape(name, crown, make) {
    const k = `${name}${crown}`;
    if (this.shaped[k] === undefined) this.shaped[k] = make() || null;
    return this.shaped[k];
  }
  /** All three sizes of him at once, when he's first seen: none of it is made in the middle of a run. */
  meet(crown, hair) {
    if (this.met.has(crown + hair)) return;
    this.met.add(crown + hair);
    [0, 1, 2].forEach((lod) => { this.bodyOf(lod, crown); this.hairOf(hair, lod, crown); });
  }
  bodyOf(lod, crown) {
    return crown ? this.shape(`body${lod}`, crown, () => this.solid(crowned(piece(`body${lod}`), crown, CROWN_EDGE[lod]))) : this.body[lod];
  }
  wornOf(kind, crown) {
    return crown ? this.shape(kind, crown, () => this.solid(crownedLoose(wornMesh(kind), crown, /^band/.test(kind)))) : this.worn[kind];
  }
  /** Hair is sent to the card the first time somebody wears it. */
  hairOf(kind, rough, crown) {
    if (crown) return this.shape(`hair${rough}${kind}`, crown, () => { const p = hairPiece(kind, rough); return p && this.solid(crowned(p, crown, CROWN_EDGE[rough])); });
    const k = `${rough ? 1 : 0}${kind}`;
    if (this.hair[k] === undefined) { const p = hairPiece(kind, rough); this.hair[k] = p ? this.solid(p) : null; }
    return this.hair[k];
  }
  /** Bytes with a corner for every corner (Body), or a modelled piece whose triangles share them. */
  upload(bytes) {
    const e = this.e, vbo = e.rawBuffer(bytes);
    return { vbo, count: bytes.length / VERTEX, vao: e.vao(() => bodyAttrs(e)) };
  }
  solid({ v, i }) {
    const e = this.e, gl = e.gl, vbo = e.rawBuffer(v), ibo = gl.createBuffer();
    return { vbo, ibo, count: i.length, vao: e.vao(() => { bodyAttrs(e); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); }) };
  }
  mesh(b) {
    const gl = this.e.gl;
    gl.bindVertexArray(b.vao);
    if (b.ibo) gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_SHORT, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, b.count);
  }
  depth(vp) {
    const gl = this.e.gl, p = this.pd.use();
    p.m4("uVP", vp);
    gl.uniform4fv(p.at("uB[0]"), BINDS);
    const l = p.at("uJ[0]");
    this.list.forEach((f) => {
      gl.uniform4fv(l, f.m);
      this.mesh(this.bodyOf(f.far ? 2 : 1, f.crown));
    });
  }
  draw() {
    const e = this.e, gl = e.gl, p = e.common(this.p.use());
    const l = p.at("uJ[0]"), look = p.at("uLook");
    gl.uniform4fv(p.at("uB[0]"), BINDS);
    this.list.forEach((f) => {
      if (f.hide) return;
      gl.uniform4fv(l, f.m);
      const k = f.paint;
      if (this.last !== k) {
        p.v3("uShirt", k.shirt).v3("uShirt2", k.shirt2).v3("uSleeve", k.sleeve).v3("uCuff", k.cuff).v3("uCollar", k.collar).v3("uShorts", k.shorts).v3("uShorts2", k.shorts2).v3("uSock", k.sock).v3("uSock2", k.sock2).v3("uNum", k.num);
        gl.uniform4i(look, k.pattern, k.long, k.sockStyle, k.gloves);
        this.last = k;
      }
      p.v3("uSkin", f.skin).v3("uHair", f.hair).v3("uBeard", f.beardTone || f.hair).v3("uBoot", f.boot);
      // How he wears it (his chosen look: cast.js bodyLook)
      const w = f.wear || PLAIN;
      if (this.lastWear !== w) {
        gl.uniform4i(p.at("uWear"), w.socks, w.sleeves, w.tape, w.ink);
        p.v4("uGlove", ...w.glove).v3("uTape", w.tapeTone);
        this.lastWear = w;
      }
      const long = w.sleeves === 3 || (k.long && !w.sleeves), under = w.sleeves === 1 || w.sleeves === 2;
      p.v4("uGrow4", long ? 0.0075 : under ? 0.0018 : 0, 0.0032, w.socks === 1 ? 0.8 : w.socks === 2 ? 0.44 : 0.585, k.gloves ? 0.007 : w.glove[3] ? 0.002 : 0);
      const n = f.number;
      p.v4("uDigit", n == null ? -1 : cellIndex(String(n >= 10 ? Math.floor(n / 10) % 10 : n)), n >= 10 ? cellIndex(String(n % 10)) : -1, f.beard || 0, f.mud || 0);
      const lod = Math.min(2, +f.far || 0);
      if (f.crown) this.meet(f.crown, f.hairKind);
      this.mesh(this.bodyOf(lod, f.crown));
      const h = this.hairOf(f.hairKind, lod, f.crown);
      if (h) this.mesh(h);
      // (far away only a headband can be made out)
      if (f.worn) f.worn.forEach(([kind, color, small]) => {
        const mesh = this.worn[kind] && this.wornOf(kind, f.crown);
        if (!mesh || (small && f.far)) return;
        p.v3("uBoot", color);
        this.mesh(mesh);
      });
      if (f.prop && this.props[f.prop]) {
        if (f.propColor) p.v3("uBoot", f.propColor);
        this.mesh(this.props[f.prop]);
      }
    });
    this.last = this.lastWear = null;
  }
  destroy() {
    [...this.body, ...Object.values(this.hair), ...Object.values(this.worn), ...Object.values(this.shaped), ...this.props].forEach((b) => { if (!b) return; if (b.ibo) this.e.gl.deleteBuffer(b.ibo); this.e.free(b); });
  }
}
