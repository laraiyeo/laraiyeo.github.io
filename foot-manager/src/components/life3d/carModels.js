/**
 * carModels.js — the cars he can own (lifeData.js CARS `shape`): makes that
 * don't exist, each from a side outline, a cabin and a few extras. Nose along
 * +z, wheels on y = 0. The wheels can be left off (`wheels: false`) for the
 * car he is driving, whose own turn and steer (wheelMesh, wheelSpots).
 */
import { M } from "../world3d/materials";
import { Geo, tone } from "../world3d/geo";
import { lerp } from "../world3d/kit";

/**
 * L half length · W half width · belt: [z, height, width] nose last, as shares
 * of L and in metres · cabin: [rear foot, rear roof, front roof, front foot]
 * as shares of L · H roof height · r wheel radius · ax: axles as shares of L ·
 * low: how far the body is off the road · sq: how square its sides are (small
 * is squarer)
 */
const B = (L, W, H, r, ax, belt, cabin, more = {}) => ({ L, W, H, r, ax, belt, cabin, low: 0.24, sq: 0.36, ...more });
export const SHAPES = {
  banger: B(1.75, 0.76, 1.42, 0.27, [-0.66, 0.68], [[-1, 0.6, 0.9], [-0.9, 0.8, 0.98], [-0.2, 0.84, 1], [0.3, 0.84, 1], [0.86, 0.78, 0.95], [1, 0.52, 0.86]], [-0.88, -0.62, 0.12, 0.38], { round: true, chrome: true }),
  hatch: B(1.95, 0.84, 1.46, 0.31, [-0.64, 0.64], [[-1, 0.62, 0.92], [-0.93, 0.92, 1], [-0.1, 0.92, 1], [0.3, 0.9, 1], [0.86, 0.74, 0.97], [1, 0.5, 0.86]], [-0.95, -0.74, 0.08, 0.5]),
  wagon: B(2.4, 0.89, 1.48, 0.33, [-0.6, 0.62], [[-1, 0.62, 0.93], [-0.95, 0.94, 1], [-0.1, 0.92, 1], [0.3, 0.9, 1], [0.86, 0.76, 0.97], [1, 0.52, 0.88]], [-0.97, -0.84, 0.06, 0.4], { rack: true }),
  bee: B(1.8, 0.86, 1.6, 0.33, [-0.72, 0.72], [[-1, 0.7, 0.95], [-0.97, 0.98, 1], [0, 0.98, 1], [0.6, 0.96, 1], [0.95, 0.9, 0.97], [1, 0.6, 0.92]], [-0.96, -0.86, 0.36, 0.72], { sq: 0.24, bar: true, two: "#15171B" }),
  pickup: B(2.65, 0.98, 1.88, 0.42, [-0.6, 0.62], [[-1, 0.9, 0.96], [-0.98, 1.12, 1], [-0.2, 1.12, 1], [0.3, 1.14, 1], [0.92, 1.08, 0.98], [1, 0.72, 0.92]], [-0.16, -0.1, 0.24, 0.42], { low: 0.42, sq: 0.24, bed: true, bull: true }),
  saloon: B(2.35, 0.9, 1.43, 0.33, [-0.6, 0.62], [[-1, 0.66, 0.92], [-0.92, 0.94, 1], [-0.2, 0.92, 1], [0.3, 0.9, 1], [0.88, 0.76, 0.97], [1, 0.52, 0.86]], [-0.68, -0.42, 0.06, 0.4], { low: 0.22 }),
  classic: B(2.05, 0.79, 1.12, 0.31, [-0.62, 0.64], [[-1, 0.52, 0.72], [-0.86, 0.76, 0.93], [-0.45, 0.8, 1], [0, 0.74, 0.98], [0.55, 0.78, 0.96], [1, 0.52, 0.66]], [-0.3, -0.24, 0.1, 0.2], { open: true, round: true, chrome: true, sq: 0.55, low: 0.2 }),
  roadster: B(2.1, 0.92, 1.18, 0.34, [-0.62, 0.62], [[-1, 0.62, 0.9], [-0.9, 0.9, 1], [-0.4, 0.84, 1], [0.1, 0.8, 1], [0.8, 0.66, 0.97], [1, 0.42, 0.8]], [-0.32, -0.24, 0.02, 0.26], { open: true, low: 0.18 }),
  suv: B(2.4, 0.98, 1.84, 0.41, [-0.6, 0.62], [[-1, 0.86, 0.95], [-0.97, 1.12, 1], [0, 1.12, 1], [0.36, 1.12, 1], [0.92, 1.02, 0.98], [1, 0.66, 0.92]], [-0.97, -0.86, 0.16, 0.42], { low: 0.38, sq: 0.26, rack: true }),
  nine: B(2.5, 0.96, 1.4, 0.36, [-0.62, 0.64], [[-1, 0.62, 0.9], [-0.93, 0.96, 1], [-0.2, 0.9, 1], [0.35, 0.86, 1], [0.88, 0.7, 0.97], [1, 0.44, 0.84]], [-0.9, -0.42, 0.06, 0.52], { low: 0.2, bar: true }),
  coupe: B(2.35, 0.95, 1.3, 0.36, [-0.6, 0.63], [[-1, 0.66, 0.9], [-0.92, 0.94, 1], [-0.45, 0.94, 1], [0.1, 0.84, 0.97], [0.85, 0.7, 0.97], [1, 0.46, 0.84]], [-0.82, -0.36, -0.02, 0.28], { low: 0.18 }),
  wedge: B(2.25, 1, 1.15, 0.36, [-0.6, 0.64], [[-1, 0.72, 0.94], [-0.94, 0.9, 1], [-0.5, 0.9, 1], [0, 0.76, 0.97], [0.7, 0.58, 0.98], [1, 0.3, 0.9]], [-0.72, -0.24, 0.02, 0.5], { low: 0.15, sq: 0.22, vents: true, lip: true }),
  limo: B(3, 1, 1.56, 0.38, [-0.62, 0.68], [[-1, 0.7, 0.93], [-0.94, 1, 1], [-0.2, 1, 1], [0.35, 1, 1], [0.92, 0.94, 0.98], [1, 0.6, 0.92]], [-0.7, -0.5, 0.1, 0.32], { low: 0.24, sq: 0.28, chrome: true, grille: true }),
  track: B(2.2, 1, 1.12, 0.35, [-0.6, 0.64], [[-1, 0.66, 0.96], [-0.94, 0.86, 1], [-0.45, 0.88, 1], [0.1, 0.72, 0.95], [0.75, 0.56, 1], [1, 0.26, 0.94]], [-0.66, -0.2, 0.04, 0.46], { low: 0.12, wing: true, vents: true, stripe: true }),
  hyper: B(2.3, 1.02, 1.1, 0.37, [-0.6, 0.65], [[-1, 0.6, 0.92], [-0.9, 0.86, 1], [-0.45, 0.88, 1], [0.05, 0.7, 0.93], [0.7, 0.58, 1], [1, 0.28, 0.82]], [-0.8, -0.24, 0.04, 0.5], { low: 0.12, bar: true, spine: true, two: "#15171B" }),
};
export const shapeOf = (id) => SHAPES[id] || SHAPES.hatch;
export const wheelSpots = (id) => {
  if (id === "bike") return [[0, 0.52, true], [0, -0.52, false]];
  const s = shapeOf(id);
  return [[1, 1], [-1, 1], [1, 0], [-1, 0]].map(([x, f]) => [x * (s.W - 0.1), s.ax[f] * s.L, !!f]);
};
export const wheelRadius = (id) => (id === "bike" ? 0.34 : shapeOf(id).r);
/** A car without a roof: the middle of the steering wheel, and where the hips of whoever is at it go. */
export function wheelHold(id) {
  const s = shapeOf(id), [r0, , , f0] = s.cabin, z = (r0 + f0) / 2, i = Math.max(0, s.belt.findIndex((b, k) => k + 1 < s.belt.length && z <= s.belt[k + 1][0])), a = s.belt[i], b = s.belt[i + 1];
  const y = lerp(a[1], b[1], (z - a[0]) / (b[0] - a[0])) + 0.005, x = s.W * 0.4;
  return { x, y: y + 0.16, z: (f0 + 0.02) * s.L - 0.24, hips: [x, y - 0.13, (r0 - 0.03) * s.L + 0.36] };
}

/** One wheel, its middle at the origin, its outside towards +x. */
export function wheelMesh(g, id, fine = true) {
  const bike = id === "bike", r = wheelRadius(id), c = fine ? 16 : 8, w = bike ? 0.022 : r * 0.34;
  if (bike) {
    g.use(M.PAINT, "#17191C");
    for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.2832, b = ((i + 1) / 18) * 6.2832; g.bar([0, Math.sin(a) * r, Math.cos(a) * r], [0, Math.sin(b) * r, Math.cos(b) * r], w, 5); }
    g.use(M.STEEL, "#C6CBD0");
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 3.1416; g.bar([0, Math.sin(a) * r, Math.cos(a) * r], [0, -Math.sin(a) * r, -Math.cos(a) * r], 0.004, 3); }
    return;
  }
  g.use(M.PAINT, "#17191C");
  g.bar([-w, 0, 0], [w, 0, 0], r, c);
  const sport = ["wedge", "track", "hyper", "coupe", "nine", "roadster"].includes(id), n = sport ? 5 : 8, X = w + 0.004;
  for (const s of [1, -1]) for (let i = 0; i < c; i++) {
    const a = (i / c) * 6.2832, b = ((i + 1) / c) * 6.2832, p = (t, q, x) => [x * s, Math.sin(t) * q, Math.cos(t) * q];
    g.use(M.PAINT, "#17191C"); g.tri([w * s, 0, 0], p(a, r, w), p(b, r, w), [s, 0, 0]);
    if (s > 0) { g.use(M.STEEL, sport ? "#3A4046" : "#7D848B"); g.tri([X, 0, 0], p(a, r * 0.7, X), p(b, r * 0.7, X), [1, 0, 0]); }
  }
  g.use(M.STEEL, sport ? "#AEB5BB" : "#D3D8DB");
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, d = sport ? 0.2 : 0.16, p = (t, q) => [X + 0.012, Math.sin(t) * q, Math.cos(t) * q]; g.quad(p(a - d * 2.2, r * 0.16), p(a + d * 2.2, r * 0.16), p(a + d, r * 0.68), p(a - d, r * 0.68), { n: [1, 0, 0] }); }
}

function bike(q, paint, o) {
  const s = [0, 0.85, -0.22], h = [0, 0.95, 0.36], bb = [0, 0.3, -0.06];
  q.use(M.STEEL, paint);
  [[[0, 0.8, -0.2], bb], [[0, 0.8, 0.33], bb], [[0, 0.78, -0.19], [0, 0.82, 0.33]], [[0, 0.95, 0.31], [0, 0.34, 0.52]], [bb, [0, 0.34, -0.52]], [[0, 0.76, -0.19], [0, 0.34, -0.52]]].forEach(([a, b]) => q.bar(a, b, 0.021, 6));
  q.use(M.PAINT, "#1B1E22");
  q.box(-0.07, s[1] - 0.02, s[2] - 0.13, 0.07, s[1] + 0.03, s[2] + 0.13, { bottom: true });
  q.bar([-0.27, h[1] + 0.02, h[2] - 0.05], [0.27, h[1] + 0.02, h[2] - 0.05], 0.016, 5);
  [-1, 1].forEach((k) => { q.bar([k * 0.27, h[1] + 0.02, h[2] - 0.05], [k * 0.27, h[1] + 0.01, h[2] - 0.18], 0.018, 5); if (o.pedals !== false) q.box(k * 0.12 - 0.045, 0.29 + k * 0.16, -0.11, k * 0.12 + 0.045, 0.31 + k * 0.16, -0.01, { bottom: true }); });
  if (o.wheels !== false) wheelSpots("bike").forEach(([x, z]) => q.at(x, 0.34, z, 0, (w) => wheelMesh(w, "bike")));
}

/** Draws a car into g at the origin. o: { fine, wheels: false, lit } */
export function carModel(g, id, paint = "#B23A34", o = {}) {
  if (id === "bike") return bike(g, paint, o);
  const s = shapeOf(id), { L, W, H } = s, fine = o.fine !== false, nb = s.belt.length - 1, dark = "#1A1D21", trim = s.chrome ? "#D7DBDD" : dark;
  const e = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
  // Along the car, eased between the points of its outline
  const at = (t) => { const f = t * nb, i = Math.min(nb - 1, Math.floor(f)), k = f - i, k2 = k * k * (3 - 2 * k) * 0.5 + k * 0.5; return [lerp(s.belt[i][0], s.belt[i + 1][0], k), lerp(s.belt[i][1], s.belt[i + 1][1], k2), lerp(s.belt[i][2], s.belt[i + 1][2], k2)]; };
  const beltAt = (z) => { for (let i = 0; i < nb; i++) if (z <= s.belt[i + 1][0]) return lerp(s.belt[i][1], s.belt[i + 1][1], (z - s.belt[i][0]) / (s.belt[i + 1][0] - s.belt[i][0])); return s.belt[nb][1]; };
  const wideAt = (z) => { for (let i = 0; i < nb; i++) if (z <= s.belt[i + 1][0]) return lerp(s.belt[i][2], s.belt[i + 1][2], (z - s.belt[i][0]) / (s.belt[i + 1][0] - s.belt[i][0])); return s.belt[nb][2]; };
  // ── Body shell: sill to sill over the bonnet; wider at the hips ──
  g.use(M.STEEL, paint);
  const nu = fine ? 14 : 8, nv = fine ? 16 : 8;
  g.sheet(nu, nv, (u, t) => {
    const [z, y, w] = at(t), a = u * Math.PI, cx = -Math.cos(a), sy = Math.sin(a), hip = s.ax.reduce((m, x) => m + Math.exp(-(((z - x) * L) ** 2) * 5) * 0.035, 0);
    return [e(cx, s.sq) * (W * w + hip * (1 - sy * 0.6)), s.low + e(sy, s.sq) * (y - s.low), z * L];
  });
  // Nose and tail, a little rounded
  [[0, -1], [1, 1]].forEach(([t, d]) => {
    const [z, y, w] = at(t);
    g.sheet(fine ? 8 : 4, 3, (u, v) => { const a = u * Math.PI, k = 1 - v; return [-e(Math.cos(a), s.sq) * W * w * (0.55 + 0.45 * k) * (v === 1 ? 0.0 : 1), s.low + e(Math.sin(a), s.sq) * (y - s.low) * (0.7 + 0.3 * k) * (v === 1 ? 0.6 : 1), z * L + d * 0.07 * Math.sin((v * Math.PI) / 2)]; }, { flip: d < 0 });
  });
  // Bumpers, sills
  g.use(M.PAINT, s.chrome ? "#D7DBDD" : tone(paint, 0.35));
  [1, -1].forEach((d) => { const w = W * (d > 0 ? s.belt[nb][2] : s.belt[0][2]) * 0.98; g.box(-w, s.low + 0.02, d * L - 0.02, w, s.low + 0.13, d * (L + 0.1), { bottom: true }); });
  g.use(M.PAINT, dark);
  g.box(-W * 0.97, s.low - 0.05, s.ax[0] * L + s.r, W * 0.97, s.low + 0.07, s.ax[1] * L - s.r, { bottom: true });
  // Wheel arches: dark hollows the wheels sit in
  wheelSpots(id).forEach(([x, z]) => {
    const k = Math.sign(x), X = k * (W * wideAt(z / L) + 0.045), R = s.r + 0.055, n = fine ? 12 : 7;
    g.use(M.PAINT, "#0E1013");
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI, p = (t, y0) => [X, s.r + (y0 ? -s.r * 0.35 : Math.sin(t) * R), z + Math.cos(t) * R]; g.quad(p(a, 1), p(b, 1), p(b), p(a), { n: [k, 0, 0] }); }
    if (o.wheels !== false) g.at(k * (W - 0.1), s.r, z, k > 0 ? 0 : Math.PI, (q) => wheelMesh(q, id, fine));
  });
  // ── Cabin ──
  const [r0, r1, f1, f0] = s.cabin, w0 = W * 0.93, w1 = W * (s.sq < 0.3 ? 0.82 : 0.72), foot = (z) => Math.min(beltAt(z), beltAt(z)) - 0.05;
  const P = (z, y, w, k) => [k * w, y, z * L], ww = { w: 0.9, h: 0.9 };
  const glass = "#222C35";
  if (s.open) {
    // The hole, two seats, a wheel to steer with, a screen and hoops
    const y = foot((r0 + f0) / 2) + 0.055, z0 = (r0 - 0.03) * L, z1 = (f0 + 0.02) * L;
    g.use(M.PAINT, "#15110F"); g.floor(-W * 0.72, z0, W * 0.72, z1, y + 0.012);
    g.use(M.FABRIC, "#8A5A3A");
    [-1, 1].forEach((k) => { g.box(k * W * 0.4 - 0.23, y - 0.1, z0 + 0.12, k * W * 0.4 + 0.23, y + 0.3, z0 + 0.28, { bottom: true }); g.box(k * W * 0.4 - 0.12, y + 0.3, z0 + 0.13, k * W * 0.4 + 0.12, y + 0.44, z0 + 0.24, { bottom: true }); });
    g.use(M.PAINT, dark); g.box(-W * 0.7, y, z1 - 0.12, W * 0.7, y + 0.09, z1 + 0.04);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, b = ((i + 1) / 12) * 6.2832, q = (t) => [W * 0.4 + Math.cos(t) * 0.17, y + 0.16 + Math.sin(t) * 0.15, z1 - 0.24 - Math.sin(t) * 0.07]; g.bar(q(a), q(b), 0.013, 4); }
    g.use(M.WINDOW, "#6D8794"); g.quad([-w0 * 0.86, y, z1 + 0.04], [w0 * 0.86, y, z1 + 0.04], [w1 * 0.95, H, f1 * L], [-w1 * 0.95, H, f1 * L], ww);
    g.use(M.STEEL, s.chrome ? "#D7DBDD" : dark);
    g.pipe([[-w0 * 0.88, y - 0.02, z1 + 0.05], [-w1 * 0.97, H, f1 * L], [w1 * 0.97, H, f1 * L], [w0 * 0.88, y - 0.02, z1 + 0.05]], 0.022, 5);
    if (!s.round) [-1, 1].forEach((k) => g.pipe([[k * W * 0.4 - 0.16, y, z0 + 0.02], [k * W * 0.4 - 0.13, y + 0.42, z0 + 0.04], [k * W * 0.4 + 0.13, y + 0.42, z0 + 0.04], [k * W * 0.4 + 0.16, y, z0 + 0.02]], 0.02, 5));
  } else {
    const yr = H - 0.07;
    g.use(M.WINDOW, glass);
    g.quad(P(f0, foot(f0), w0 * 0.96, -1), P(f0, foot(f0), w0 * 0.96, 1), P(f1, yr, w1, 1), P(f1, yr, w1, -1), ww);
    g.quad(P(r0, foot(r0), w0 * 0.96, 1), P(r0, foot(r0), w0 * 0.96, -1), P(r1, yr, w1, -1), P(r1, yr, w1, 1), ww);
    [1, -1].forEach((k) => { const a = k > 0 ? [f0, r0, r1, f1] : [r0, f0, f1, r1]; g.quad(P(a[0], foot(a[0]), w0 * 0.97, k), P(a[1], foot(a[1]), w0 * 0.97, k), P(a[2], yr, w1 + 0.002, k), P(a[3], yr, w1 + 0.002, k), ww); });
    g.use(M.STEEL, s.two || paint);
    g.sheet(fine ? 8 : 3, fine ? 6 : 2, (u, t) => [lerp(-w1, w1, u) * 1.015, yr + 0.07 * Math.pow(Math.sin(Math.PI * lerp(0.08, 0.92, u)) * Math.sin(Math.PI * lerp(0.12, 0.88, t)), 0.6), lerp(r1 - 0.01, f1 + 0.01, t) * L]);
    // Pillars in the car's colour
    [1, -1].forEach((k) => { const bar = (za, ya, wa, zb, yb, wb, r) => g.bar([k * wa, ya, za * L], [k * wb, yb, zb * L], r, 4); bar(f0, foot(f0), w0 * 0.965, f1, yr + 0.02, w1, 0.035); bar(r0, foot(r0), w0 * 0.965, r1, yr + 0.02, w1, 0.045); if (L > 1.9 && r1 < -0.3) { g.use(M.PAINT, dark); const m = lerp(r1, f1, 0.42); bar(m, foot(m), w0 * 0.985, m, yr, w1 + 0.01, 0.03); g.use(M.STEEL, s.two || paint); } });
  }
  // Doors, handles, mirrors
  const seam = (z) => { g.use(M.PAINT, tone(paint, 0.45)); [1, -1].forEach((k) => { const X = k * (W * wideAt(z) + 0.006); g.quad([X, s.low + 0.1, z * L - 0.008], [X, s.low + 0.1, z * L + 0.008], [X * 0.985, beltAt(z) - 0.12, z * L + 0.008], [X * 0.985, beltAt(z) - 0.12, z * L - 0.008], { n: [k, 0, 0] }); }); };
  if (fine) {
    const d0 = lerp(f0, f1, 0.35), d2 = lerp(r0, r1, 0.9), mid = lerp(r1, f1, 0.42);
    [d0, ...(L > 2.2 && !s.open && r1 < -0.35 ? [mid] : []), Math.max(d2, s.ax[0] + (s.r + 0.1) / L)].forEach(seam);
    g.use(M.STEEL, s.chrome ? "#D7DBDD" : tone(paint, 0.7));
    [1, -1].forEach((k) => g.box(k * (W * wideAt(mid) + 0.0), beltAt(mid) - 0.17, mid * L + 0.1, k * (W * wideAt(mid) + 0.025), beltAt(mid) - 0.14, mid * L + 0.27, { bottom: true }));
    g.use(M.STEEL, s.two || paint);
    [1, -1].forEach((k) => g.ball(k * (W + 0.1), beltAt(f0) + 0.09, lerp(f0, f1, 0.3) * L, 0.09, 0.06, 0.05, 7, 5));
  }
  // ── Lights and the plates ──
  const yN = lerp(s.low, s.belt[nb][1], 0.72), yT = lerp(s.low, s.belt[0][1], 0.74), wN = W * s.belt[nb][2], wT = W * s.belt[0][2], zN = L + 0.045, zT = -L - 0.045;
  const lamp = (x, y, z, w, h, d) => g.quad([x - w, y - h, z], [x + w, y - h, z], [x + w, y + h, z], [x - w, y + h, z], { n: [0, 0, d] });
  if (s.round) [-1, 1].forEach((k) => { g.use(M.STEEL, "#D7DBDD"); g.ball(k * wN * 0.72, yN + 0.02, L - 0.02, 0.135, 0.135, 0.09, 10, 7); g.use(M.GLOW, "#FFF3D2", 0.9); g.ball(k * wN * 0.72, yN + 0.02, L + 0.03, 0.1, 0.1, 0.07, 10, 7); });
  else if (s.bar) { g.use(M.GLOW, "#F2F8FF", 1); lamp(0, yN, zN + 0.03, wN * 0.62, 0.022, 1); [-1, 1].forEach((k) => g.ball(k * wN * 0.68, yN, L + 0.02, wN * 0.16, 0.045, 0.05, 7, 5)); }
  else { [-1, 1].forEach((k) => { g.use(M.PAINT, dark); g.ball(k * wN * 0.72, yN, L + 0.005, wN * 0.22, 0.075, 0.06, 8, 5); g.use(M.GLOW, "#FFF3D2", 0.95); g.ball(k * wN * 0.72, yN, L + 0.03, wN * 0.15, 0.05, 0.05, 8, 5); }); }
  g.use(M.GLOW, "#E3302C", 0.75);
  if (s.bar) lamp(0, yT, zT - 0.03, wT * 0.78, 0.024, -1);
  else [-1, 1].forEach((k) => g.ball(k * wT * 0.76, yT, -L - 0.01, s.round ? 0.06 : wT * 0.16, 0.055, 0.055, 7, 5));
  g.use(M.PAINT, s.grille ? "#D7DBDD" : dark);
  lamp(0, lerp(s.low, yN, 0.62), zN + 0.036, wN * (s.grille ? 0.4 : 0.5), s.grille ? 0.17 : 0.055, 1);
  if (s.grille) { g.use(M.PAINT, dark); for (let i = 0; i < 9; i++) lamp((i - 4) * wN * 0.085, lerp(s.low, yN, 0.62), zN + 0.042, 0.013, 0.15, 1); }
  g.use(M.PAINT, "#F0F0EA"); lamp(0, s.low + 0.09, L + 0.105, 0.23, 0.045, 1); lamp(0, lerp(s.low, yT, 0.6), zT - 0.032, 0.23, 0.05, -1);
  // ── Extras ──
  if (s.rack) { g.use(M.STEEL, dark); [-1, 1].forEach((k) => g.pipe([[k * w1 * 0.86, H, r1 * L + 0.1], [k * w1 * 0.86, H + 0.07, r1 * L + 0.2], [k * w1 * 0.86, H + 0.07, f1 * L - 0.2], [k * w1 * 0.86, H, f1 * L - 0.1]], 0.018, 4)); }
  if (s.bed) { const y = s.belt[2][1]; g.use(M.PAINT, "#20242A"); g.floor(-W * 0.8, -L * 0.94, W * 0.8, r0 * L - 0.12, y + 0.008); g.use(M.STEEL, "#9AA2A8"); g.pipe([[-W * 0.82, y, r0 * L - 0.12], [-W * 0.74, H - 0.05, r0 * L - 0.16], [W * 0.74, H - 0.05, r0 * L - 0.16], [W * 0.82, y, r0 * L - 0.12]], 0.035, 5); g.use(M.WOOD, "#A67B52"); g.box(-0.5, y, -L * 0.8, 0.1, y + 0.3, -L * 0.6); }
  if (s.bull) { g.use(M.STEEL, dark); g.pipe([[-0.55, 0.45, L + 0.08], [-0.45, 0.95, L + 0.14], [0.45, 0.95, L + 0.14], [0.55, 0.45, L + 0.08]], 0.03, 5); }
  if (s.vents) { g.use(M.PAINT, "#0E1013"); [1, -1].forEach((k) => { const X = k * (W * 0.985 + 0.012); g.tri([X, s.low + 0.2, -0.05 * L], [X, s.low + 0.5, -0.32 * L], [X, s.low + 0.2, -0.32 * L], [k, 0, 0]); }); for (let i = 0; i < 4; i++) g.box(-W * 0.42, 0.93 + i * 0.012, (-0.72 - i * 0.045) * L, W * 0.42, 0.95 + i * 0.012, (-0.7 - i * 0.045) * L); }
  if (s.lip) { g.use(M.PAINT, dark); g.box(-W * 0.9, 0.9, -L * 0.99, W * 0.9, 0.95, -L * 0.9, { bottom: true }); }
  if (s.wing) { g.use(M.PAINT, dark); [-1, 1].forEach((k) => g.box(k * W * 0.55 - 0.02, 0.8, -L * 0.9, k * W * 0.55 + 0.02, 1.12, -L * 0.82)); g.sheet(2, 4, (u, t) => [lerp(-W, W, u), 1.12 + 0.05 * Math.sin(t * 3.1), lerp(-L * 0.98, -L * 0.76, t)]); }
  if (s.stripe && fine) { g.use(M.PAINT, "#F2F4F2"); [-0.17, 0.17].forEach((x) => g.sheet(1, 8, (u, t) => { const z = lerp(0.52, 0.97, t); return [x + (u - 0.5) * 0.16, beltAt(z) + 0.012, z * L]; })); }
  if (s.spine) { g.use(M.PAINT, dark); g.slab([[-0.02, 0.86, -L * 0.35], [-0.02, 1.08, -L * 0.42], [-0.02, 0.92, -L * 0.95], [-0.02, 0.8, -L * 0.95]], [0.04, 0, 0]); }
  return undefined;
}
/** A model's triangles (tests). */
export const carTris = (id) => { const g = new Geo(4096); carModel(g, id); return g.count / 3; };
