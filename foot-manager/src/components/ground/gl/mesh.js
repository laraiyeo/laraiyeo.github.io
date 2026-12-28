/**
 * mesh.js — the ground's polygons (scene.js) as triangles for WebGL.
 *
 * Pure JS, no React and no GL, so it can be tested. A vertex is 20 bytes:
 *   position   3 × float   GL space: x east, y up, z south (scene.js is x, y, z-up)
 *   normal     3 × int8
 *   effect     1 × int8    > 0 glows at night (0..1), < 0 moves (−1..0: flags, trees, fans)
 *   colour     4 × uint8   r, g, b, opacity
 */
export const STRIDE = 20;

const COLORS = new Map();
/** "#rgb", "#rrggbb" or "rgb(a)(…)" → [r, g, b, a] (0..255). */
export function parseColor(c) {
  const key = String(c);
  let hit = COLORS.get(key);
  if (hit) return hit;
  let m;
  if (key[0] === "#") {
    const h = key.length === 4 ? key.slice(1).replace(/./g, "$&$&") : key.slice(1);
    const n = parseInt(h.slice(0, 6), 16);
    hit = Number.isNaN(n) ? [136, 136, 136, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  } else if ((m = /rgba?\(([^)]+)\)/.exec(key))) {
    const p = m[1].split(",").map(Number);
    hit = [p[0] || 0, p[1] || 0, p[2] || 0, Math.round((p[3] ?? 1) * 255)];
  } else hit = [136, 136, 136, 255];
  if (COLORS.size > 4000) COLORS.clear();
  COLORS.set(key, hit);
  return hit;
}

/** A growing vertex buffer. */
export class Mesh {
  constructor(cap = 4096) {
    this.count = 0;
    this.alloc(cap);
  }
  alloc(cap) {
    const buf = new ArrayBuffer(cap * STRIDE);
    const old = this.u8;
    this.cap = cap;
    this.f32 = new Float32Array(buf);
    this.i8 = new Int8Array(buf);
    this.u8 = new Uint8Array(buf);
    if (old) this.u8.set(old);
  }
  /** One vertex, already in GL space; n = normal ×127, fx = effect ×127, c = [r,g,b,a]. */
  v(x, y, z, nx, ny, nz, fx, c) {
    if (this.count === this.cap) this.alloc(this.cap * 2);
    const i = this.count++;
    const f = i * 5, b = i * STRIDE + 12;
    this.f32[f] = x;
    this.f32[f + 1] = y;
    this.f32[f + 2] = z;
    this.i8[b] = nx;
    this.i8[b + 1] = ny;
    this.i8[b + 2] = nz;
    this.i8[b + 3] = fx;
    this.u8[b + 4] = c[0];
    this.u8[b + 5] = c[1];
    this.u8[b + 6] = c[2];
    this.u8[b + 7] = c[3];
  }
  /** A flat quad a-b-c-d (scene space: z up) with scene normal n. */
  quad(a, b, c, d, n, col, fx = 0) {
    const nx = n[0] * 127, ny = n[2] * 127, nz = n[1] * 127, e = fx * 127;
    this.v(a[0], a[2], a[1], nx, ny, nz, e, col);
    this.v(b[0], b[2], b[1], nx, ny, nz, e, col);
    this.v(c[0], c[2], c[1], nx, ny, nz, e, col);
    this.v(a[0], a[2], a[1], nx, ny, nz, e, col);
    this.v(c[0], c[2], c[1], nx, ny, nz, e, col);
    this.v(d[0], d[2], d[1], nx, ny, nz, e, col);
  }
  /** A box standing on (cx, cy, z), w × d × h, turned by yaw; no underside. */
  box(cx, cy, z, w, d, h, col, topCol = col, fx = 0) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2, z1 = z + h;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], UP, topCol, fx);
    this.quad([x0, y1, z], [x1, y1, z], [x1, y1, z1], [x0, y1, z1], S, col, fx);
    this.quad([x0, y0, z], [x1, y0, z], [x1, y0, z1], [x0, y0, z1], NN, col, fx);
    this.quad([x1, y0, z], [x1, y1, z], [x1, y1, z1], [x1, y0, z1], E, col, fx);
    this.quad([x0, y0, z], [x0, y1, z], [x0, y1, z1], [x0, y0, z1], W, col, fx);
  }
  bytes() {
    return this.u8.slice(0, this.count * STRIDE);
  }
}
const UP = [0, 0, 1], S = [0, 1, 0], NN = [0, -1, 0], E = [1, 0, 0], W = [-1, 0, 0];

export const tagKey = (t) => (t ? `${t.kind}:${t.id}` : "");

function polyNormal(p) {
  if (p.n) {
    const l = Math.hypot(p.n[0], p.n[1], p.n[2]) || 1;
    return [p.n[0] / l, p.n[1] / l, p.n[2] / l];
  }
  const [a, b, c] = p.pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/**
 * How far to push a face out along its normal: windows, lettering and boards
 * lie exactly on the wall they belong to (the 2D map just painted them later).
 */
const liftOf = (p) => (p.ground ? 0 : p.bias ? 0.02 + Math.min(0.08, p.bias * 2) : p.window ? 0.035 : 0);

/** Night glow of a face, 0..1. */
const glowOf = (p) => (p.lamp ? 1 : p.screen ? 0.85 : p.window ? 0.8 : p.glow ? 0.7 : 0);

/** A face as a triangle fan. */
function addPoly(mesh, p) {
  const n = polyNormal(p);
  const col0 = parseColor(p.fill);
  const col = p.opacity != null && p.opacity < 1 ? [col0[0], col0[1], col0[2], Math.round(col0[3] * p.opacity)] : p.ground || col0[3] === 255 ? col0 : [col0[0], col0[1], col0[2], 255];
  const k = liftOf(p);
  const nx = n[0] * 127, ny = n[2] * 127, nz = n[1] * 127;
  const fx = p.sway ? 0 : glowOf(p) * 127;
  const put = (i) => {
    const q = p.pts[i];
    mesh.v(q[0] + n[0] * k, q[2] + n[2] * k, q[1] + n[1] * k, nx, ny, nz, p.sway ? -127 * p.sway[i] : fx, col);
  };
  // A ring (outer loop out, inner loop back) isn't a fan: join the loops
  if (p.ground && p.pts.length > 12) {
    const m = p.pts.length / 2;
    for (let i = 0; i < m - 1; i++) {
      const a = i, b = i + 1, c = p.pts.length - 2 - i, d = p.pts.length - 1 - i;
      [a, b, c, a, c, d].forEach(put);
    }
    return;
  }
  for (let i = 1; i < p.pts.length - 1; i++) {
    put(0);
    put(i);
    put(i + 1);
  }
}

/** Where each tagged thing (a plot, a stand, a corner) sits in a mesh, with a checksum of its shape. */
export class Ranges {
  constructor() {
    this.map = new Map();
  }
  open(key, mesh) {
    this.key = key;
    this.from = mesh.count;
  }
  close(mesh) {
    if (!this.key || mesh.count === this.from) return;
    let sum = 0;
    const f = mesh.f32;
    // (a sample of the heights and places is enough to tell a change of shape)
    const step = Math.max(1, Math.floor((mesh.count - this.from) / 400));
    for (let i = this.from; i < mesh.count; i += step) sum = (sum * 31 + f[i * 5] * 7 + f[i * 5 + 1] * 1013 + f[i * 5 + 2] * 3) % 1e9;
    this.map.set(this.key, { start: this.from, count: mesh.count - this.from, sum: Math.round(sum * 100) + mesh.count - this.from });
  }
}

/**
 * The scene's faces as three meshes: `ground` (flat, painted in order),
 * `solid` (casts shadows) and `glass` (see-through). `ranges` says which part
 * of `solid` belongs to which tag.
 */
export function meshScene(sc) {
  const ground = new Mesh(8192), solid = new Mesh(32768), glass = new Mesh(1024);
  const byTag = new Map([["", []]]);
  for (const p of sc.polys) {
    if (p.ground) addPoly(ground, p);
    else if (p.opacity != null && p.opacity < 1) addPoly(glass, p);
    else {
      const k = tagKey(p.tag);
      if (!byTag.has(k)) byTag.set(k, []);
      byTag.get(k).push(p);
    }
  }
  const ranges = new Ranges();
  for (const [k, list] of byTag) {
    ranges.open(k, solid);
    for (const p of list) addPoly(solid, p);
    ranges.close(solid);
  }
  return { ground, solid, glass, ranges: ranges.map };
}

/** Tags whose shape differs between two builds (new, changed) — what to raise from the ground. */
export function changedTags(before, after) {
  if (!before) return [];
  const out = [];
  after.forEach((r, k) => {
    if (k && before.get(k)?.sum !== r.sum) out.push(k);
  });
  return out;
}

/** The parts of a mesh outside `keys`: [[start, count], …]. */
export function rangesWithout(total, ranges, keys) {
  const cut = keys.map((k) => ranges.get(k)).filter(Boolean).sort((a, b) => a.start - b.start);
  const out = [];
  let at = 0;
  cut.forEach((r) => {
    if (r.start > at) out.push([at, r.start - at]);
    at = Math.max(at, r.start + r.count);
  });
  if (total > at) out.push([at, total - at]);
  return out;
}

// ── Picking ──────────────────────────────────────────────────────────────────

/** Tagged faces with their boxes, for hitting them with a ray. */
export function pickList(sc) {
  const byTag = new Map();
  for (const p of sc.polys) {
    if (!p.tag || p.ground) continue;
    const k = tagKey(p.tag);
    let e = byTag.get(k);
    if (!e) byTag.set(k, (e = { tag: p.tag, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], polys: [] }));
    e.polys.push(p.pts);
    for (const q of p.pts)
      for (let i = 0; i < 3; i++) {
        if (q[i] < e.lo[i]) e.lo[i] = q[i];
        if (q[i] > e.hi[i]) e.hi[i] = q[i];
      }
  }
  return [...byTag.values()];
}

function rayBox(o, d, lo, hi) {
  let a = 0, b = 1e9;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo[i] || o[i] > hi[i]) return null;
      continue;
    }
    let t0 = (lo[i] - o[i]) / d[i], t1 = (hi[i] - o[i]) / d[i];
    if (t0 > t1) [t0, t1] = [t1, t0];
    a = Math.max(a, t0);
    b = Math.min(b, t1);
    if (a > b) return null;
  }
  return a;
}

function rayTri(o, d, A, B, C) {
  const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (Math.abs(det) < 1e-9) return null;
  const s = [o[0] - A[0], o[1] - A[1], o[2] - A[2]];
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
  if (u < 0 || u > 1) return null;
  const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
  if (v < 0 || u + v > 1) return null;
  const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
  return t > 0 ? t : null;
}

/**
 * What a ray (scene space: origin o, direction d) hits first: the tag of a
 * building or stand, with where it met the ground plane as a fallback.
 * Returns { tag, point: [x, y] | null }.
 */
export function pickRay(list, o, d) {
  let best = Infinity, tag = null;
  for (const e of list) {
    const near = rayBox(o, d, e.lo, e.hi);
    if (near == null || near > best) continue;
    for (const pts of e.polys)
      for (let i = 1; i < pts.length - 1; i++) {
        const t = rayTri(o, d, pts[0], pts[i], pts[i + 1]);
        if (t != null && t < best) {
          best = t;
          tag = e.tag;
        }
      }
  }
  const g = d[2] < -1e-6 ? -o[2] / d[2] : null;
  return { tag: g == null || best <= g ? tag : null, point: g == null ? null : [o[0] + d[0] * g, o[1] + d[1] * g] };
}
