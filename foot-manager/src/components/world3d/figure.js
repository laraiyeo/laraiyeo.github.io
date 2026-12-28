/**
 * figure.js — the people on the pitch: one smooth body bent by its joints,
 * and the poses that make it run, kick, dive and celebrate. The kit is
 * painted in the shader; the build, skin and hair come from the player.
 *
 * Body space: feet on y = 0, facing +z, x to its left. 1 = a metre.
 */
import * as SH from "./shaders";
import { Program } from "./program";
import { cross3, norm3, sub3 } from "./mat";
import { cellIndex } from "./glyphs";

// ── The skeleton ─────────────────────────────────────────────────────────────
// 0 hips 1 chest 2 head · 3 left arm 4 forearm 5 hand · 6,7,8 right · 9 left thigh 10 shin(+foot 13) · 11 right thigh 12 shin
export const J = { HIPS: 0, CHEST: 1, HEAD: 2, LA: 3, LF: 4, RA: 5, RF: 6, LT: 7, LS: 8, LB: 9, RT: 10, RS: 11, RB: 12, PROP: 13 };
const PIVOT = [
  [0, 0.94, 0], [0, 1.12, 0], [0, 1.5, 0.01],
  [0.175, 1.42, 0], [0.2, 1.15, -0.01], [-0.175, 1.42, 0], [-0.2, 1.15, -0.01],
  [0.095, 0.92, 0], [0.1, 0.5, 0.01], [0.1, 0.085, -0.01], [-0.095, 0.92, 0], [-0.1, 0.5, 0.01], [-0.1, 0.085, -0.01],
  [-0.2, 0.9, 0.02],
];
const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 8, 0, 10, 11, 6];

/** 3×4 affine, row by row. */
const mulA = (a, b) => {
  const o = new Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  return o;
};
/** Turn about a point: x (nod / swing), then z (out to the side), then y (twist). */
function turnAt(p, x, y, z, s = 1) {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  // R = Ry · Rx · Rz
  const m = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx].map((v) => v * s);
  return [
    m[0], m[1], m[2], p[0] - m[0] * p[0] - m[1] * p[1] - m[2] * p[2],
    m[3], m[4], m[5], p[1] - m[3] * p[0] - m[4] * p[1] - m[5] * p[2],
    m[6], m[7], m[8], p[2] - m[6] * p[0] - m[7] * p[1] - m[8] * p[2],
  ];
}

// ── The mesh ─────────────────────────────────────────────────────────────────
const PART = { SHIRT: 0, ARM: 1, HAND: 2, SHORTS: 3, LEG: 4, BOOT: 5, HEAD: 6, HAIR: 7, SKIN: 8, PROP: 9 };
class Body {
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
    const buf = new ArrayBuffer(this.v.length * 28), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    this.v.forEach(([p, n, a, b, w, part, u, v], i) => {
      f.set(p, i * 7);
      i8[i * 28 + 12] = n[0] * 127; i8[i * 28 + 13] = n[1] * 127; i8[i * 28 + 14] = n[2] * 127;
      u8[i * 28 + 16] = a; u8[i * 28 + 17] = b; u8[i * 28 + 18] = Math.round(w * 255); u8[i * 28 + 19] = part;
      f[i * 7 + 5] = u; f[i * 7 + 6] = v;
    });
    return u8;
  }
}

function bodyMesh(fine) {
  const g = new Body(), S = fine ? 14 : 8, A = fine ? 9 : 6;
  // Shirt: hem to collar, a little loose at the waist
  const shirt = [
    [0, 0.815, 0, 0.188, 0.142, 0, 0, 0, 0.2], [0, 0.90, 0, 0.182, 0.134, 0, 0, 0, 0.2], [0, 1.02, 0.004, 0.170, 0.120, 0, 1, 0.5, 0.2], [0, 1.18, 0.008, 0.178, 0.122, 1, 1, 0, 0.2],
    [0, 1.30, 0.006, 0.196, 0.126, 1, 1, 0, 0.2], [0, 1.39, 0, 0.196, 0.112, 1, 1, 0, 0.15], [0, 1.445, -0.004, 0.150, 0.088, 1, 1, 0, 0.1], [0, 1.475, -0.004, 0.082, 0.070, 1, 1, 0], [0, 1.492, -0.002, 0.066, 0.064, 1, 1, 0],
  ];
  g.tube(PART.SHIRT, shirt, S, { v: (j) => (shirt[j][1] - 0.815) / 0.677 });
  g.tube(PART.SKIN, [[0, 1.45, 0, 0.055, 0.055, 1], [0, 1.5, 0.004, 0.054, 0.056, 1, 2, 0.4], [0, 1.56, 0.01, 0.055, 0.058, 2]], fine ? 9 : 6);
  // Shorts: seat, then a leg each
  g.tube(PART.SHORTS, [[0, 0.80, 0, 0.12, 0.11, 0], [0, 0.86, 0, 0.168, 0.122, 0, 0, 0, 0.2], [0, 0.93, 0, 0.160, 0.114, 0, 0, 0, 0.2], [0, 1.0, 0, 0.160, 0.113, 0, 1, 0.3, 0.2]], S, { v: (j) => [0.3, 0.6, 0.8, 0.92][j] });
  [1, -1].forEach((k) => {
    const T = k > 0 ? J.LT : J.RT, Sh = T + 1, B = T + 2, U = k > 0 ? J.LA : J.RA, F = U + 1;
    g.tube(PART.SHORTS, [[k * 0.105, 0.60, 0.006, 0.106, 0.108, T], [k * 0.100, 0.70, 0.004, 0.100, 0.110, T], [k * 0.088, 0.82, 0, 0.092, 0.116, T, 0, 0.35], [k * 0.075, 0.90, 0, 0.078, 0.108, 0, T, 0.25]], fine ? 11 : 7, { v: (j) => [0.97, 0.7, 0.5, 0.4][j] });
    // Leg: thigh, knee, calf, ankle. v runs 0 at the hip to 1 at the ankle
    const leg = [[0.88, 0.078, 0.085, 0, T], [0.72, 0.077, 0.083, 0.004, T], [0.58, 0.063, 0.067, 0.010, T], [0.53, 0.057, 0.062, 0.012, T, Sh, 0.35], [0.49, 0.054, 0.060, 0.012, T, Sh, 0.65], [0.44, 0.056, 0.060, 0.004, Sh], [0.36, 0.061, 0.066, -0.010, Sh], [0.27, 0.053, 0.057, -0.012, Sh], [0.16, 0.040, 0.044, -0.010, Sh], [0.08, 0.040, 0.046, -0.008, Sh, B, 0.5]];
    g.tube(PART.LEG, leg.map(([y, w, d, z, a, b, q]) => [k * (0.1 - (0.88 - y) * 0.004), y, z, w, d, a, b, q]), A, { v: (j) => (0.88 - leg[j][0]) / 0.8 });
    // Boot: a last lying along z
    const boot = [[0.115, 0.041, 0.047, -0.012], [0.075, 0.046, 0.075, 0.006], [0.045, 0.049, 0.125, 0.045], [0.018, 0.050, 0.140, 0.055], [0.0, 0.045, 0.132, 0.055], [0.0, 0.001, 0.001, 0.055]];
    g.tube(PART.BOOT, boot.map(([y, w, d, z]) => [k * 0.1, y, z, w, d, B, B, 0, 0.1]), fine ? 11 : 7);
    // Arm: deltoid to wrist, sleeve flaring to its hem
    const arm = [[1.445, 0.02, 0.03, 0.135, 1], [1.43, 0.058, 0.062, 0.165, 1, U, 0.5], [1.38, 0.062, 0.066, 0.196, U], [1.30, 0.061, 0.066, 0.203, U], [1.22, 0.060, 0.066, 0.206, U], [1.205, 0.045, 0.048, 0.206, U], [1.17, 0.041, 0.045, 0.206, U, F, 0.4], [1.13, 0.040, 0.044, 0.207, U, F, 0.75], [1.06, 0.040, 0.043, 0.208, F], [0.93, 0.029, 0.033, 0.210, F]];
    g.tube(PART.ARM, arm.map(([y, w, d, x, a, b, q]) => [k * x, y, -0.004 + (1.3 - y) * 0.02, w, d, a, b, q]), A, { v: (j) => [0, 0.03, 0.13, 0.27, 0.42, 0.45, 0.52, 0.6, 0.74, 1][j] });
    g.tube(PART.HAND, [[0.935, 0.026, 0.032], [0.89, 0.024, 0.046], [0.83, 0.021, 0.044], [0.77, 0.014, 0.028], [0.76, 0.002, 0.003]].map(([y, w, d]) => [k * 0.211, y, 0.012, w, d, F]), fine ? 7 : 5);
  });
  // Head: jaw, cheeks, crown; a nose and ears close to
  const head = [[1.505, 0.03, 0.035, 0.018], [1.525, 0.052, 0.066, 0.024], [1.56, 0.068, 0.086, 0.018], [1.61, 0.077, 0.095, 0.010], [1.66, 0.080, 0.099, 0.004], [1.71, 0.077, 0.096, 0], [1.75, 0.060, 0.076, -0.002], [1.775, 0.032, 0.04, -0.002], [1.783, 0.002, 0.003, -0.002]];
  g.tube(PART.HEAD, head.map(([y, w, d, z]) => [0, y, z, w, d, 2]), fine ? 16 : 9, { v: (j) => (head[j][0] - 1.505) / 0.278, shape: (a) => 1 + 0.02 * Math.cos(a * 2) });
  if (fine) {
    g.tube(PART.SKIN, [[0, 1.60, 0.106, 0.015, 0.018, 2], [0, 1.617, 0.110, 0.014, 0.020, 2], [0, 1.655, 0.100, 0.008, 0.008, 2]], 6);
    [1, -1].forEach((k) => g.tube(PART.SKIN, [[k * 0.079, 1.595, -0.004, 0.006, 0.010, 2], [k * 0.084, 1.63, -0.006, 0.009, 0.018, 2], [k * 0.082, 1.66, -0.008, 0.006, 0.014, 2]], 5));
  }
  return g.bytes();
}

/**
 * Hair by style (faceTraits().hairStyle and beyond). Each is a cap over the
 * crown, cut away at the face, thicker or higher where the style is.
 */
export const HAIR_MESHES = ["none", "buzz", "short", "quiff", "afro", "long", "bun", "mohawk", "curtains", "locs", "fade", "ponytail", "mullet", "halfUp", "topLocs", "puff", "shortAfro"];
export function hairMesh(kind, g = new Body()) {
  const cap = (y0, grow, o = {}) => {
    // rows from the nape up; the front is lifted to the hairline
    const rows = [[1.58, 0.0785, 0.097, -0.012], [1.62, 0.0815, 0.100, -0.008], [1.665, 0.0835, 0.102, 0], [1.71, 0.081, 0.099, 0], [1.75, 0.065, 0.081, 0], [1.777, 0.036, 0.045, 0], [1.787, 0.002, 0.002, 0]].filter((r) => r[0] >= y0);
    const n = rows.length;
    g.tube(PART.HAIR, rows.map(([y, w, d, z], j) => [0, y + grow * (j / n) * (o.up ?? 1), z + (o.z || 0) * (j / n), w + grow * (o.side ?? 1) * (j ? 1 : 0.15), d + grow * (o.side ?? 1) * (j ? 1 : 0.15), 2]), 14, {
      shape: (a, t) => {
        const front = Math.max(0, Math.cos(a));
        const line = o.line ?? 0.52; // how far up the forehead it starts
        const cut = t < line && front > 0.35 ? 0.86 : 1;
        return cut * (1 + (o.rough || 0) * Math.sin(a * 9 + t * 11) * 0.5);
      },
    });
  };
  const tuft = (x, y, z, w, d, h, joint = 2, lean = 0) => g.tube(PART.HAIR, [[x, y, z, w * 0.9, d * 0.9, joint], [x, y + h * 0.5, z + lean * 0.5, w, d, joint], [x, y + h * 0.9, z + lean * 0.9, w * 0.6, d * 0.6, joint], [x, y + h, z + lean, 0.002, 0.002, joint]], 8);
  switch (kind) {
    case "none": return null;
    case "buzz": cap(1.6, 0.003, { line: 0.55 }); break;
    case "short": cap(1.58, 0.011, { up: 1.5, rough: 0.03 }); break;
    case "fade": cap(1.66, 0.010, { up: 2, line: 0.3, rough: 0.04 }); break;
    case "quiff": cap(1.6, 0.010, { up: 1.4 }); tuft(0, 1.745, 0.05, 0.058, 0.05, 0.075, 2, 0.03); break;
    case "afro": cap(1.59, 0.045, { up: 1.3, rough: 0.05, line: 0.42 }); break;
    case "long": cap(1.58, 0.014, { up: 1.2 }); g.tube(PART.HAIR, [[0, 1.42, -0.075, 0.06, 0.025, 2, 1, 0.5], [0, 1.5, -0.07, 0.082, 0.045, 2], [0, 1.6, -0.045, 0.092, 0.07, 2], [0, 1.68, -0.02, 0.085, 0.085, 2]], 9); break;
    case "bun": cap(1.58, 0.008, { up: 1 }); g.tube(PART.HAIR, [[0, 1.70, -0.105, 0.004, 0.004, 2], [0, 1.72, -0.11, 0.034, 0.030, 2], [0, 1.755, -0.112, 0.038, 0.034, 2], [0, 1.79, -0.108, 0.022, 0.02, 2], [0, 1.8, -0.106, 0.002, 0.002, 2]], 8); break;
    case "mohawk": cap(1.62, 0.002, { line: 0.55 }); for (let i = 0; i < 5; i++) tuft(0, 1.735 - Math.abs(i - 1.5) * 0.012, 0.062 - i * 0.034, 0.018, 0.024, 0.07, 2, -0.01); break;
    case "curtains": cap(1.58, 0.013, { up: 1.3 }); [1, -1].forEach((k) => g.tube(PART.HAIR, [[k * 0.075, 1.615, 0.058, 0.010, 0.022, 2], [k * 0.066, 1.68, 0.078, 0.020, 0.024, 2], [k * 0.03, 1.745, 0.072, 0.034, 0.028, 2], [k * 0.01, 1.765, 0.05, 0.02, 0.02, 2]], 7)); break;
    case "locs": cap(1.6, 0.013, { up: 1.2, rough: 0.09 }); for (let i = 0; i < 11; i++) { const a = Math.PI * (0.32 + (i / 10) * 1.36), x = Math.sin(a) * 0.088, z = Math.cos(a) * 0.1; g.tube(PART.HAIR, [[x * 1.08, 1.48, z * 1.05 - 0.01, 0.010, 0.010, 2, 1, 0.3], [x * 1.1, 1.58, z * 1.05, 0.013, 0.013, 2], [x, 1.69, z, 0.014, 0.014, 2]], 5); } break;
    case "ponytail": cap(1.58, 0.009, { up: 1 }); g.tube(PART.HAIR, [[0, 1.45, -0.155, 0.006, 0.006, 2, 1, 0.3], [0, 1.52, -0.15, 0.022, 0.018, 2], [0, 1.62, -0.135, 0.028, 0.022, 2], [0, 1.68, -0.105, 0.018, 0.018, 2]], 7); break;
    case "mullet": cap(1.6, 0.012, { up: 1.4, rough: 0.03 }); g.tube(PART.HAIR, [[0, 1.455, -0.085, 0.045, 0.014, 2, 1, 0.4], [0, 1.52, -0.082, 0.062, 0.028, 2], [0, 1.6, -0.065, 0.074, 0.045, 2], [0, 1.67, -0.04, 0.07, 0.06, 2]], 9); break;
    case "halfUp": cap(1.58, 0.012, { up: 1.1 }); g.tube(PART.HAIR, [[0, 1.44, -0.078, 0.055, 0.022, 2, 1, 0.5], [0, 1.52, -0.072, 0.076, 0.04, 2], [0, 1.62, -0.045, 0.086, 0.066, 2]], 9); g.tube(PART.HAIR, [[0, 1.735, -0.09, 0.004, 0.004, 2], [0, 1.75, -0.094, 0.028, 0.025, 2], [0, 1.782, -0.092, 0.03, 0.027, 2], [0, 1.808, -0.086, 0.002, 0.002, 2]], 7); break;
    case "topLocs": cap(1.66, 0.008, { line: 0.4, rough: 0.05 }); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, x = Math.sin(a) * 0.03, z = Math.cos(a) * 0.03 - 0.03; g.tube(PART.HAIR, [[x, 1.765, z, 0.012, 0.012, 2], [x * 1.7, 1.825, z * 1.4, 0.012, 0.012, 2], [x * 2.6, 1.81, z * 2, 0.009, 0.009, 2], [x * 3, 1.785, z * 2.3, 0.002, 0.002, 2]], 5); } break;
    case "puff": cap(1.58, 0.006, { up: 1 }); g.tube(PART.HAIR, [[0, 1.715, -0.07, 0.004, 0.004, 2], [0, 1.74, -0.078, 0.062, 0.058, 2], [0, 1.79, -0.08, 0.078, 0.072, 2], [0, 1.835, -0.076, 0.05, 0.048, 2], [0, 1.85, -0.072, 0.002, 0.002, 2]], 9); break;
    case "shortAfro": cap(1.59, 0.024, { up: 1.3, rough: 0.05, line: 0.44 }); break;
    default: cap(1.58, 0.01);
  }
  return g.bytes();
}

/** Things worn on the head, each in its own colour: a headband (one for big hair, a thin one), sports glasses, an earring each side, a strip across the nose. */
function wornMesh(kind) {
  const g = new Body(), ring = (y, h, w, d) => g.tube(PART.PROP, [[0, y, 0, w * 0.97, d * 0.97, 2], [0, y + h * 0.2, 0, w, d, 2], [0, y + h * 0.8, 0, w, d, 2], [0, y + h, 0, w * 0.96, d * 0.96, 2]], 16);
  const lump = (x, y, z, w, h, d) => g.tube(PART.PROP, [[x, y - h, z, w * 0.4, d * 0.4, 2], [x, y - h * 0.6, z, w, d, 2], [x, y + h * 0.6, z, w, d, 2], [x, y + h, z, w * 0.4, d * 0.4, 2]], 6);
  if (kind === "band") ring(1.688, 0.034, 0.0975, 0.1155);
  if (kind === "bandBig") ring(1.688, 0.034, 0.128, 0.145);
  if (kind === "bandThin") ring(1.698, 0.013, 0.0975, 0.1155);
  if (kind === "glasses") {
    ring(1.648, 0.011, 0.0865, 0.1055);
    [1, -1].forEach((k) => lump(k * 0.032, 1.653, 0.1, 0.027, 0.02, 0.008));
  }
  if (kind === "lens") [1, -1].forEach((k) => lump(k * 0.032, 1.653, 0.1025, 0.0215, 0.0145, 0.0085));
  if (kind === "earL" || kind === "earR") lump(kind === "earL" ? 0.09 : -0.09, 1.594, -0.004, 0.0075, 0.009, 0.0075);
  if (kind === "strip") lump(0, 1.641, 0.117, 0.019, 0.007, 0.006);
  return g.bytes();
}
export const WORN = ["band", "bandBig", "bandThin", "glasses", "lens", "earL", "earR", "strip"];

/** Things carried: 1 the referee's card, 2 an assistant's flag, 3 a physio's bag. */
function propMesh(kind) {
  const g = new Body(), x = -0.2;
  const q = (w, h, d, y, z = 0.02) => g.tube(PART.PROP, [[x, y, z, w, d, 13, 13, 0, 1], [x, y + h, z, w, d, 13, 13, 0, 1]], 4);
  if (kind === 1) q(0.05, 0.13, 0.004, 0.76, 0.02);
  if (kind === 2) { q(0.012, 0.5, 0.012, 0.36); g.tube(PART.PROP, [[x, 0.38, 0.17, 0.006, 0.16, 13, 13, 0, 1], [x, 0.66, 0.17, 0.006, 0.16, 13, 13, 0, 1]], 4); }
  if (kind === 3) q(0.09, 0.22, 0.16, 0.5);
  return g.bytes();
}

// ── Poses ────────────────────────────────────────────────────────────────────
const lerp = (a, b, t) => a + (b - a) * t;
const zero = () => ({ y: 0, lean: 0, roll: 0, yaw: 0, spine: 0, twist: 0, side: 0, head: 0, headY: 0, la: [0, 0.12], lf: 0.15, ra: [0, 0.12], rf: 0.15, lt: [0, 0.03], ls: 0, lb: 0, rt: [0, 0.03], rs: 0, rb: 0 });
const mixP = (a, b, t) => {
  if (t <= 0) return a;
  const o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? [lerp(a[k][0], b[k][0], t), lerp(a[k][1], b[k][1], t)] : lerp(a[k], b[k], t);
  return o;
};
/**
 * Angles in radians. Swings: + = forward for thighs and arms, knees bend with
 * +, elbows with +. [swing, out to the side] for arms and thighs.
 */
export const POSES = {
  idle: (t, s) => ({ ...zero(), y: -0.012, spine: 0.05 + 0.012 * Math.sin(t * 1.7 + s), la: [0.08 + 0.03 * Math.sin(t * 1.3 + s), 0.16], ra: [0.05, 0.17], lf: 0.3, rf: 0.32, lt: [0.06, 0.09], rt: [-0.02, 0.09], ls: 0.12, rs: 0.1, headY: 0.35 * Math.sin(t * 0.45 + s * 3) }),
  ready: (t, s) => ({ ...zero(), y: -0.10, spine: 0.32, head: -0.28, la: [0.55, 0.45], ra: [0.55, 0.45], lf: 0.9, rf: 0.9, lt: [0.55, 0.22], rt: [0.55, 0.22], ls: 0.75, rs: 0.75, lb: -0.2, rb: -0.2, twist: 0.05 * Math.sin(t * 2.2 + s) }),
  /** ph: 0..1 through two steps; v: metres a second. */
  move: (ph, v) => {
    const a = ph * Math.PI * 2, r = Math.max(0, Math.min(1, (v - 1.4) / 5.6)), w = Math.max(0, Math.min(1, v / 1.3));
    const sw = lerp(0.42, 0.76, r) * w, s = Math.sin(a), c = Math.cos(a);
    const leg = (p) => {
      // thigh swings; the knee folds as the leg comes through
      const q = Math.sin(p), k = Math.max(0, Math.cos(p));
      return { t: q * sw + 0.23 * r + 0.06 * w, s: 0.10 + k * lerp(0.75, 1.8, r) * w + Math.max(0, q) * q * 0.45 * r + Math.max(0, -q) * 0.10 * r, b: -0.10 * q * w + (q < 0 ? 0.3 * r * -q : 0) };
    };
    const L = leg(a), R = leg(a + Math.PI), arm = lerp(0.35, 1.0, r) * w;
    return {
      ...zero(), y: -0.02 * w - 0.055 * r + Math.abs(c) * lerp(0.025, 0.065, r) * w, lean: lerp(0.02, 0.16, r) * w, spine: 0.04 + 0.06 * r, twist: -s * lerp(0.05, 0.20, r) * w, head: -0.10 * r,
      lt: [L.t, 0.03], ls: L.s, lb: L.b, rt: [R.t, 0.03], rs: R.s, rb: R.b,
      la: [-s * arm + 0.05, 0.12 + 0.10 * r], ra: [s * arm + 0.05, 0.12 + 0.10 * r], lf: lerp(0.25, 1.55, r) * w + 0.15 - s * 0.25 * r, rf: lerp(0.25, 1.55, r) * w + 0.15 + s * 0.25 * r,
    };
  },
  /** t 0..1: back-swing, through the ball at 0.45, follow-through. */
  kick: (t) => {
    const b = t < 0.32 ? t / 0.32 : 1, f = t < 0.32 ? 0 : Math.min(1, (t - 0.32) / 0.22), e = t > 0.6 ? (t - 0.6) / 0.4 : 0;
    const th = lerp(lerp(0, -0.95, b), 1.15, f) * (1 - e * 0.8), kn = lerp(lerp(0.2, 1.55, b), 0.12, f);
    return { ...zero(), y: -0.05, spine: lerp(0.0, 0.18, f), lean: -0.10 * b + 0.1 * f, twist: lerp(-0.35 * b, 0.4, f), roll: -0.10, rt: [th, 0.10], rs: kn, rb: 0.5, lt: [0.10 - 0.1 * f, 0.02], ls: 0.32, la: [lerp(0.5, -0.5, f), 1.0], lf: 0.35, ra: [lerp(-0.6, 0.5, f), 0.5], rf: 0.5, head: 0.18 };
  },
  header: (t) => {
    const j = Math.sin(Math.min(1, t) * Math.PI), k = t < 0.45 ? 0 : Math.min(1, (t - 0.45) / 0.12);
    return { ...zero(), y: j * 0.42, spine: lerp(-0.35, 0.32, k), head: lerp(-0.25, 0.35, k), la: [0.35, 0.95], ra: [0.35, 0.95], lf: 0.9, rf: 0.9, lt: [-0.15, 0.1], rt: [0.05, 0.1], ls: 0.9 * j + 0.1, rs: 0.6 * j + 0.1, lb: 0.4, rb: 0.4 };
  },
  slide: () => ({ ...zero(), y: -0.79, lean: -0.95, roll: 0.12, spine: 0.35, head: 0.4, lt: [1.28, 0.25], ls: 1.55, lb: 0.5, rt: [0.60, 0.05], rs: 0.06, rb: 0.35, la: [-0.75, 0.5], lf: 0.15, ra: [0.2, 0.9], rf: 0.3 }),
  /** A keeper's dive to its left (side 1) or right (−1), at `up` 0 low .. 1 high. */
  dive: (t, side, up) => {
    const e = Math.sin(Math.min(1, t * 1.15) * Math.PI), k = Math.min(1, t * 3.2), down = t > 0.62 ? (t - 0.62) / 0.38 : 0;
    const A = [2.55, side > 0 ? 0.35 : 0.1];
    return { ...zero(), y: lerp(0, e * (0.35 + 0.55 * up) + 0.18, k) - 0.84 * down, roll: -side * lerp(0, 1.38, k), spine: 0.1, side: 0.0, head: -0.2, la: [A[0] * k, 0.18], ra: [2.5 * k, 0.18], lf: 0.15, rf: 0.15, lt: [side > 0 ? 0.75 : 0.1, 0.12], ls: side > 0 ? 0.9 : 0.25, rt: [side < 0 ? 0.75 : 0.1, 0.12], rs: side < 0 ? 0.9 : 0.25 };
  },
  catch: (t) => ({ ...zero(), y: 0.12 * Math.sin(t * Math.PI), spine: 0.12, la: [1.75, -0.02], ra: [1.75, -0.02], lf: 0.55, rf: 0.55, lt: [0.15, 0.08], rt: [0.1, 0.08], ls: 0.3, rs: 0.25 }),
  celebrate: (t, s) => {
    const k = s % 4, b = Math.abs(Math.sin(t * 6 + s));
    if (k === 0) return { ...zero(), y: b * 0.28, la: [2.7, 0.35], ra: [2.7, 0.35], lf: 0.25 + 0.3 * b, rf: 0.25 + 0.3 * b, head: -0.3, ls: 0.3 * b, rs: 0.3 * b };
    if (k === 1) return { ...zero(), la: [0.1, 1.55], ra: [0.1, 1.55], lf: 0.1, rf: 0.1, head: -0.35, spine: -0.12, lt: [0.1, 0.1], rt: [0, 0.1] };
    if (k === 2) return { ...zero(), y: b * 0.12, la: [2.9, 0.1], lf: 0.2 + 0.7 * b, ra: [0.5, 0.35], rf: 1.7, head: -0.2, twist: 0.3 * Math.sin(t * 5) };
    return { ...zero(), y: -0.44, spine: -0.22, head: -0.4, la: [0.5, 1.35], ra: [0.5, 1.35], lf: 1.25, rf: 1.25, lt: [0.12, 0.14], rt: [0.12, 0.14], ls: 1.65, rs: 1.65, lb: 0.9, rb: 0.9 };
  },
  dejected: (t, s) => (s % 2 ? { ...zero(), spine: 0.12, head: 0.25, la: [2.35, 0.75], ra: [2.35, 0.75], lf: 2.15, rf: 2.15, lt: [0.05, 0.08], rt: [0, 0.08] } : { ...zero(), y: -0.10, spine: 0.75, head: 0.35, la: [0.55, 0.08], ra: [0.55, 0.08], lf: 0.2, rf: 0.2, lt: [0.45, 0.1], rt: [0.45, 0.1], ls: 0.55, rs: 0.55 }),
  down: (t) => ({ ...zero(), y: -0.82, lean: 1.45, spine: 0.25, head: -0.15, la: [2.75, 0.45], lf: 0.35, ra: [0.02, 0.35], rf: 0.1, lt: [0.02 + 0.06 * Math.sin(t * 3), 0.12], ls: 0.75 + 0.2 * Math.sin(t * 3), lb: -0.6, rt: [-0.08, 0.1], rs: 0.12, rb: -0.9 }),
  kneel: () => ({ ...zero(), y: -0.42, spine: 0.5, head: 0.2, la: [0.9, 0.1], ra: [0.9, 0.1], lf: 0.7, rf: 0.7, lt: [1.45, 0.05], ls: 1.55, rt: [0.05, 0.05], rs: 1.6, rb: 0.9 }),
  sit: (t, s) => ({ ...zero(), y: -0.45, spine: 0.10 + 0.03 * Math.sin(t + s), la: [0.45, 0.1], ra: [0.45, 0.1], lf: 0.9, rf: 0.9, lt: [1.5, 0.1], rt: [1.5, 0.1], ls: 1.45, rs: 1.45, headY: 0.3 * Math.sin(t * 0.4 + s) }),
  signal: () => ({ ...zero(), ra: [2.85, 0.1], rf: 0.05, la: [0.05, 0.15], lf: 0.2 }),
  flag: () => ({ ...zero(), ra: [2.9, 0.12], rf: 0.05, la: [0.05, 0.12], lf: 0.15, lt: [0.02, 0.05], rt: [0.02, 0.05] }),
  throwin: (t) => {
    const k = Math.min(1, t * 2.2);
    return { ...zero(), spine: lerp(-0.3, 0.3, k), la: [lerp(3.3, 2.1, k), 0.05], ra: [lerp(3.3, 2.1, k), 0.05], lf: lerp(1.3, 0.2, k), rf: lerp(1.3, 0.2, k), lt: [0.25, 0.05], rt: [-0.25, 0.05], rs: 0.3 };
  },
  clap: (t) => { const b = Math.abs(Math.sin(t * 9)) * 0.22; return { ...zero(), la: [1.35, 0.06 - b * 0.4 + 0.1], ra: [1.35, 0.06 - b * 0.4 + 0.1], lf: 0.95 + b, rf: 0.95 + b, spine: 0.05 }; },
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
  sky: (g, t) => ({ ...zero(), ...up([2.86, 0.16], [2.86, 0.16], 0.05), head: -0.62, spine: -0.16 - 0.03 * Math.sin(t * 2), lt: [0.05, 0.1], rt: [0, 0.1] }),
  knees: (g, t) => ({ ...zero(), y: -0.45, lean: -0.18, spine: -0.2 + 0.05 * Math.sin(t * 4), head: -0.35, ...up([0.55, 1.35], [0.55, 1.35], 0.35), lt: [0.22, 0.22], rt: [0.22, 0.22], ls: 1.72, rs: 1.72, lb: 0.95, rb: 0.95 }),
  plane: (g, t) => ({ ...g, ...up([0.08, 1.5], [0.08, 1.5], 0.03), roll: 0.26 * Math.sin(t * 2.4), side: 0.1 * Math.sin(t * 2.4), head: -0.12 }),
  ears: (g, t) => ({ ...zero(), ...up([1.15, 1.02], [1.15, 1.02], 2.42), spine: 0.06, headY: 0.5 * Math.sin(t * 1.3), lt: [0.05, 0.12], rt: [0, 0.12] }),
  hush: (g, t) => ({ ...zero(), ra: [1.12, -0.2], rf: 2.05, la: [0.05, 0.22], lf: 0.25, head: 0.02, headY: 0.35 * Math.sin(t * 1.1), lt: [0.08, 0.08], rt: [0, 0.08] }),
  flip: (g, t, s, q) => {
    const k = Math.max(0, Math.min(1, q / 0.62)), a = Math.max(0, Math.min(1, (k - 0.12) / 0.76)), h = Math.sin(a * Math.PI);
    return { ...zero(), y: h * 0.95 - 0.2 * Math.sin(k * Math.PI * 2) * (k < 0.12 ? 1 : 0), lean: -Math.PI * 2 * (a * a * (3 - 2 * a)), ...up([2.4 * (1 - h) + 0.9 * h, 0.2], [2.4 * (1 - h) + 0.9 * h, 0.2], 0.3), lt: [1.5 * h, 0.08], rt: [1.5 * h, 0.08], ls: 1.9 * h + 0.15, rs: 1.9 * h + 0.15, spine: 0.35 * h, exact: true };
  },
  huddle: (g, t, s) => ({ ...zero(), y: bob(t, 5.5, s % 2) * 0.2, spine: 0.24, head: 0.05, ...up([1.35, 0.85], [1.35, 0.85], 0.35), ls: 0.25, rs: 0.25, lt: [0.12, 0.08], rt: [0.06, 0.08] }),
  dance: (g, t) => {
    const a = Math.sin(t * 5.2), b = Math.sin(t * 10.4);
    return { ...zero(), y: -0.07 - 0.04 * b, side: 0.16 * a, twist: 0.28 * a, la: [1.25 + 0.55 * a, 0.35], ra: [1.25 - 0.55 * a, 0.35], lf: 1.55, rf: 1.55, lt: [0.3 + 0.35 * Math.max(0, a), 0.16], ls: 0.5 + 0.6 * Math.max(0, a), rt: [0.3 + 0.35 * Math.max(0, -a), 0.16], rs: 0.5 + 0.6 * Math.max(0, -a), head: -0.05 };
  },
  cradle: (g, t) => ({ ...zero(), twist: 0.34 * Math.sin(t * 3), side: 0.13 * Math.sin(t * 3), la: [0.62, -0.18], ra: [0.55, -0.18], lf: 1.45, rf: 1.35, head: 0.22, lt: [0.06, 0.13], rt: [0.06, 0.13], ls: 0.12, rs: 0.12 }),
  pick: (g) => ({ ...g, y: -0.28, spine: 1.0, ...up([1.2, 0.05], [1.2, 0.05]), lt: [0.95, 0.1], rt: [0.75, 0.1], ls: 1.0, rs: 0.9 }),
  tuck: (g) => ({ ...g, ra: [-0.12, 0.42], rf: 1.25 }),
  slump: (g, t, s) => (g.still && s % 3 === 0 ? POSES.dejected(t, s) : { ...g, head: 0.42, spine: 0.14, la: [g.la[0] * 0.5, 0.1], ra: [g.ra[0] * 0.5, 0.1] }),
  clap: (g, t) => ({ ...g, ...POSES.clap(t), y: g.y, lt: g.lt, rt: g.rt, ls: g.ls, rs: g.rs, lb: g.lb, rb: g.rb }),
  ready: (g, t, s) => POSES.ready(t, s),
  // The warm-up
  toes: (g, t) => ({ ...zero(), spine: 1.28 + 0.09 * Math.sin(t * 2.2), lean: 0.12, head: 0.35, ...up([1.45, 0.02], [1.45, 0.02], 0.05), lt: [0.02, 0.1], rt: [0.02, 0.1], ls: 0.05, rs: 0.05 }),
  quad: (g, t, s) => ({ ...zero(), side: 0.05, lt: [-0.12, 0.04], ls: 2.3, lb: 0.6, la: [-0.62, 0.12], lf: 0.35, ra: [1.45 + 0.08 * Math.sin(t * 2 + s), 0.5], rf: 0.1, rs: 0.06 }),
  lunge: (g, t) => ({ ...zero(), y: -0.35 + 0.03 * Math.sin(t * 2.4), spine: 0.12, lt: [1.28, 0.05], ls: 1.32, rt: [-0.62, 0.05], rs: 0.55, rb: -0.5, ...up([0.78, 0.12], [0.78, 0.12], 0.4) }),
  twist: (g, t) => ({ ...zero(), twist: 0.85 * Math.sin(t * 2.3), ...up([1.25, 0.75], [1.25, 0.75], 1.7), lt: [0.05, 0.18], rt: [0.05, 0.18], ls: 0.1, rs: 0.1 }),
  circles: (g, t) => ({ ...zero(), ...up([1.57 + 1.35 * Math.sin(t * 3.6), 0.75 + 0.6 * Math.cos(t * 3.6)], [1.57 + 1.35 * Math.sin(t * 3.6), 0.75 + 0.6 * Math.cos(t * 3.6)], 0.05), lt: [0.05, 0.1], rt: [0, 0.1] }),
  calf: (g, t) => ({ ...zero(), y: -0.24 + 0.02 * Math.sin(t * 2), side: 0.18, spine: 0.3, lt: [0.08, 0.72], rt: [0.75, 0.3], rs: 1.15, rb: -0.2, ...up([0.75, 0.1], [0.75, 0.1], 0.6) }),
  highknees: (g) => ({ ...g, y: g.y + 0.03, lean: 0.02, lt: [Math.max(0, g.lt[0]) * 2.3 + 0.05, 0.03], rt: [Math.max(0, g.rt[0]) * 2.3 + 0.05, 0.03], ls: g.ls * 1.25 + Math.max(0, g.lt[0]) * 1.4, rs: g.rs * 1.25 + Math.max(0, g.rt[0]) * 1.4 }),
  heels: (g) => ({ ...g, lt: [g.lt[0] * 0.35, 0.03], rt: [g.rt[0] * 0.35, 0.03], ls: g.ls * 2.1, rs: g.rs * 2.1 }),
  // The trophy
  hold: (g) => ({ ...g, ...up([0.72, -0.02], [0.72, -0.02], 1.3), twist: 0, head: 0.12 }),
  shake: (g, t) => ({ ...zero(), y: -0.30 + 0.035 * Math.sin(t * 26), spine: 0.62, head: -0.3, ...up([0.62 + 0.05 * Math.sin(t * 26), -0.02], [0.62 + 0.05 * Math.sin(t * 26), -0.02], 0.42), lt: [0.85, 0.2], rt: [0.85, 0.2], ls: 1.15, rs: 1.15, lb: -0.3, rb: -0.3 }),
  lift: (g, t, s, q) => ({ ...zero(), y: q > 0.35 ? bob(t, 5) * 0.14 : 0, ...up([2.8, 0.03], [2.8, 0.03], 0.1), head: -0.42, spine: -0.1, lt: [0.06, 0.12], rt: [0, 0.12] }),
  liftrun: (g) => ({ ...g, ...up([2.75, 0.03], [2.75, 0.03], 0.15), twist: 0, head: -0.25 }),
  crouch: (g, t, s) => ({ ...zero(), y: -0.27 + 0.022 * Math.sin(t * 22 + s), spine: 0.66, head: -0.32, ...up([1.05 + 0.1 * Math.sin(t * 22 + s), 0.28], [1.05 + 0.1 * Math.sin(t * 22 + s), 0.28], 0.35), lt: [0.8, 0.16], rt: [0.8, 0.16], ls: 1.1, rs: 1.1, lb: -0.3, rb: -0.3 }),
  leap: (g, t, s) => { const b = bob(t, 5.2 + (s % 5) * 0.16, s); return { ...zero(), y: b * 0.4, ...up([2.75, 0.32 + (s % 3) * 0.12], [2.75 - (s % 4) * 0.25, 0.35], 0.2 + 0.2 * b), head: -0.3, lt: [0.1, 0.1], rt: [0.05, 0.1], ls: 0.55 * b, rs: 0.4 * b, lb: 0.4 * b, rb: 0.4 * b }; },
  sway: (g, t) => ({ ...zero(), ...up([-0.12, 1.22], [-0.12, 1.22], 0.3), side: 0.14 * Math.sin(t * 2.8), roll: 0.05 * Math.sin(t * 2.8), head: -0.12, lt: [0.03, 0.08], rt: [0.03, 0.08] }),
};

const OUT = new Float32Array(14 * 12);
/** Joint matrices of a pose at (x, y, z), facing yaw, built `size` tall (1 = 1.8 m). */
export function jointsOf(P, x, y, z, yaw, size = 1, wide = 1) {
  const c = Math.cos(yaw + P.yaw) * size, s = Math.sin(yaw + P.yaw) * size;
  // Whole body: lean forward and roll about the hips, then place it on the grass
  const root = [c * wide, 0, s * wide, x, 0, size, 0, y + P.y * size, -s * wide, 0, c * wide, z];
  const hips = mulA(root, turnAt(PIVOT[0], P.lean, 0, P.roll));
  const M = [];
  const kid = (j, x1, y1, z1) => (M[j] = mulA(PARENT[j] < 0 ? hips : M[PARENT[j]], turnAt(PIVOT[j], x1, y1, z1)));
  M[0] = mulA(hips, turnAt(PIVOT[0], 0, -P.twist * 0.4, 0));
  kid(1, P.spine, P.twist, P.side);
  kid(2, P.head - P.spine * 0.4, P.headY - P.twist * 0.6, 0);
  kid(3, -P.la[0], 0, P.la[1]);
  kid(4, -P.lf, 0, 0);
  kid(5, -P.ra[0], 0, -P.ra[1]);
  kid(6, -P.rf, 0, 0);
  kid(7, -P.lt[0], 0, P.lt[1]);
  kid(8, P.ls, 0, 0);
  kid(9, P.lb, 0, 0);
  kid(10, -P.rt[0], 0, -P.rt[1]);
  kid(11, P.rs, 0, 0);
  kid(12, P.rb, 0, 0);
  M[13] = M[6];
  M.forEach((m, i) => OUT.set(m, i * 12));
  return OUT;
}
export { Body, mixP, zero };
/** Where the middle of a hand is in the world: 1 left, −1 right. */
export function handOf(m, side) {
  const i = (side > 0 ? 4 : 6) * 12, p = [side * 0.211, 0.84, 0.03];
  return [0, 4, 8].map((r) => m[i + r] * p[0] + m[i + r + 1] * p[1] + m[i + r + 2] * p[2] + m[i + r + 3]);
}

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
/** Draws a list of people. Each: { m: Float32Array joints, paint, skin, hair, hairKind, beard, boot, number, mud, prop, propColor, far, beardTone, wear, worn } */
export class Figures {
  constructor(engine) {
    const e = (this.e = engine);
    this.p = new Program(e.gl, SH.BODY_VS, SH.BODY_FS, e.low);
    this.pd = new Program(e.gl, SH.BODY_DEPTH_VS, SH.DEPTH_FS);
    const up = (bytes) => bytes && this.upload(bytes);
    this.body = [up(bodyMesh(true)), up(bodyMesh(false))];
    this.hair = {};
    HAIR_MESHES.forEach((h) => (this.hair[h] = up(hairMesh(h))));
    this.props = [null, 1, 2, 3].map((k) => k && up(propMesh(k)));
    this.worn = Object.fromEntries(WORN.map((k) => [k, up(wornMesh(k))]));
    this.list = [];
  }
  upload(bytes) {
    const e = this.e, gl = e.gl, vbo = e.rawBuffer(bytes);
    return {
      vbo, count: bytes.length / 28,
      vao: e.vao(() => {
        e.attr(0, 3, gl.FLOAT, false, 28, 0);
        e.attr(1, 3, gl.BYTE, true, 28, 12);
        e.attr(2, 4, gl.UNSIGNED_BYTE, false, 28, 16);
        e.attr(3, 2, gl.FLOAT, false, 28, 20);
      }),
    };
  }
  depth(vp) {
    const gl = this.e.gl, p = this.pd.use();
    p.m4("uVP", vp);
    const l = p.at("uJ[0]");
    this.list.forEach((f) => {
      gl.uniform4fv(l, f.m);
      gl.bindVertexArray(this.body[1].vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.body[1].count);
    });
  }
  draw() {
    const e = this.e, gl = e.gl, p = e.common(this.p.use());
    const l = p.at("uJ[0]"), look = p.at("uLook");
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
      const n = f.number;
      p.v4("uDigit", n == null ? -1 : cellIndex(String(n >= 10 ? Math.floor(n / 10) % 10 : n)), n >= 10 ? cellIndex(String(n % 10)) : -1, f.beard || 0, f.mud || 0);
      const near = f.far ? 1 : 0;
      gl.bindVertexArray(this.body[near].vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.body[near].count);
      const h = this.hair[f.hairKind];
      if (h) {
        gl.bindVertexArray(h.vao);
        gl.drawArrays(gl.TRIANGLES, 0, h.count);
      }
      // (far away only a headband can be made out)
      if (f.worn) f.worn.forEach(([kind, color, small]) => {
        const mesh = this.worn[kind];
        if (!mesh || (small && f.far)) return;
        p.v3("uBoot", color);
        gl.bindVertexArray(mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      });
      if (f.prop && this.props[f.prop]) {
        if (f.propColor) p.v3("uBoot", f.propColor);
        gl.bindVertexArray(this.props[f.prop].vao);
        gl.drawArrays(gl.TRIANGLES, 0, this.props[f.prop].count);
      }
    });
    this.last = this.lastWear = null;
  }
  destroy() {
    [...this.body, ...Object.values(this.hair), ...Object.values(this.worn), ...this.props].forEach((b) => b && this.e.free(b));
  }
}
