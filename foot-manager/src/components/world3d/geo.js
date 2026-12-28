/**
 * geo.js — building shapes for the 3D world, in metres.
 *
 * GL space: x east, y up, z south, the middle of the pitch at the origin.
 * A vertex is 28 bytes:
 *   position  3 × float
 *   normal    3 × int8      smooth where a surface curves
 *   material  1 × uint8     materials.js: how the shader paints it
 *   uv        2 × float     metres along the surface, so bricks are brick-sized
 *   colour    3 × uint8 + 1 × uint8 "k" (shade in corners, glow or see-through: by material)
 *
 * Pure JS, no GL and no React, so it can be tested.
 */
export const STRIDE = 28;

const COLORS = new Map();
/** "#rgb", "#rrggbb" or "rgb(a)(…)" → [r, g, b] (0..255). */
export function rgb(c) {
  if (Array.isArray(c)) return c;
  let hit = COLORS.get(c);
  if (hit) return hit;
  const s = String(c || "");
  let m;
  if (s[0] === "#") {
    const h = s.length === 4 ? s.slice(1).replace(/./g, "$&$&") : s.slice(1, 7);
    const n = parseInt(h, 16);
    hit = Number.isNaN(n) ? [136, 136, 136] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } else if ((m = /rgba?\(([^)]+)\)/.exec(s))) hit = m[1].split(",").slice(0, 3).map((v) => Number(v) || 0);
  else hit = [136, 136, 136];
  if (COLORS.size > 2000) COLORS.clear();
  COLORS.set(c, hit);
  return hit;
}
export const mixC = (a, b, t) => {
  const p = rgb(a), q = rgb(b);
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
};
/** Darker (k < 1) or lighter (k > 1). */
export const tone = (c, k) => {
  const p = rgb(c);
  return k <= 1 ? [p[0] * k, p[1] * k, p[2] * k] : mixC(p, [255, 255, 255], Math.min(1, k - 1));
};
export const luma = (c) => {
  const p = rgb(c);
  return (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255;
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class Geo {
  constructor(cap = 4096) {
    this.count = 0;
    this.alloc(cap);
    this.mat = 0;
    this.c = [200, 200, 200];
    this.k = 255;
    this.x = null; // the transform in force: { m: [9], t: [3] }
    this.stack = [];
  }
  alloc(cap) {
    const buf = new ArrayBuffer(cap * STRIDE), old = this.u8;
    this.cap = cap;
    this.f32 = new Float32Array(buf);
    this.i8 = new Int8Array(buf);
    this.u8 = new Uint8Array(buf);
    if (old) this.u8.set(old);
  }
  /** What the next shapes are made of. */
  use(mat, color, k = 1) {
    this.mat = mat;
    if (color) this.c = rgb(color);
    this.k = Math.max(0, Math.min(255, Math.round(k * 255)));
    return this;
  }
  /** Build inside a turned / moved frame: at (x, y, z), turned by yaw, scaled. */
  at(x, y, z, yaw, fn, s = 1) {
    this.stack.push(this.x);
    const c = Math.cos(yaw) * s, n = Math.sin(yaw) * s;
    const m = [c, 0, n, 0, s, 0, -n, 0, c], t = [x, y, z];
    const p = this.x;
    if (p) {
      const q = p.m, o = [];
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o.push(q[r * 3] * m[k] + q[r * 3 + 1] * m[3 + k] + q[r * 3 + 2] * m[6 + k]);
      this.x = { m: o, t: [0, 1, 2].map((r) => q[r * 3] * x + q[r * 3 + 1] * y + q[r * 3 + 2] * z + p.t[r]), s: (p.s || 1) * s };
    } else this.x = { m, t, s };
    fn(this);
    this.x = this.stack.pop();
  }
  v(x, y, z, nx, ny, nz, u, v, k = this.k) {
    if (this.count === this.cap) this.alloc(this.cap * 2);
    if (this.x) {
      const { m, t, s } = this.x;
      const X = m[0] * x + m[1] * y + m[2] * z + t[0], Y = m[3] * x + m[4] * y + m[5] * z + t[1], Z = m[6] * x + m[7] * y + m[8] * z + t[2];
      const A = (m[0] * nx + m[1] * ny + m[2] * nz) / s, B = (m[3] * nx + m[4] * ny + m[5] * nz) / s, C = (m[6] * nx + m[7] * ny + m[8] * nz) / s;
      x = X; y = Y; z = Z; nx = A; ny = B; nz = C;
    }
    const i = this.count++, f = i * 7, b = i * STRIDE;
    const F = this.f32, I = this.i8, U = this.u8, c = this.c;
    F[f] = x; F[f + 1] = y; F[f + 2] = z;
    I[b + 12] = nx * 127; I[b + 13] = ny * 127; I[b + 14] = nz * 127;
    U[b + 15] = this.mat;
    F[f + 4] = u; F[f + 5] = v;
    U[b + 24] = c[0]; U[b + 25] = c[1]; U[b + 26] = c[2]; U[b + 27] = k;
  }
  /** A flat four-sided face; uv in metres from corner a (a→b is u, a→d is v). */
  quad(a, b, c, d, o = {}) {
    let n = o.n;
    if (!n) {
      n = cross(sub(b, a), sub(d, a));
      if (Math.hypot(n[0], n[1], n[2]) < 1e-9) n = cross(sub(c, b), sub(d, b));
      n = unit(n);
    }
    const U = o.u0 || 0, V = o.v0 || 0;
    const w = o.w ?? dist3(a, b), h = o.h ?? dist3(a, d);
    const w2 = o.w ?? dist3(d, c);
    const [ka, kb, kc, kd] = o.k4 || [this.k, this.k, this.k, this.k];
    this.v(a[0], a[1], a[2], n[0], n[1], n[2], U, V, ka);
    this.v(b[0], b[1], b[2], n[0], n[1], n[2], U + w, V, kb);
    this.v(c[0], c[1], c[2], n[0], n[1], n[2], U + w2, V + h, kc);
    this.v(a[0], a[1], a[2], n[0], n[1], n[2], U, V, ka);
    this.v(c[0], c[1], c[2], n[0], n[1], n[2], U + w2, V + h, kc);
    this.v(d[0], d[1], d[2], n[0], n[1], n[2], U, V + h, kd);
  }
  tri(a, b, c, n0) {
    const n = n0 || unit(cross(sub(b, a), sub(c, a)));
    const ax = unit(sub(b, a)), ay = cross(n, ax);
    const uv = (p) => {
      const q = sub(p, a);
      return [q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2], q[0] * ay[0] + q[1] * ay[1] + q[2] * ay[2]];
    };
    [a, b, c].forEach((p) => this.v(p[0], p[1], p[2], n[0], n[1], n[2], ...uv(p)));
  }
  /** Flat floor x0..x1 × z0..z1 at height y, uv = world metres. */
  floor(x0, z0, x1, z1, y = 0) {
    const p = [[x0, z0], [x1, z0], [x1, z1], [x0, z0], [x1, z1], [x0, z1]];
    p.forEach(([x, z]) => this.v(x, y, z, 0, 1, 0, x, z));
  }
  /** Any flat convex shape on the ground: [[x, z], …]. */
  plate(pts, y = 0) {
    for (let i = 1; i < pts.length - 1; i++) [pts[0], pts[i], pts[i + 1]].forEach(([x, z]) => this.v(x, y, z, 0, 1, 0, x, z));
  }
  /** A box. o.top / o.bottom = false leaves a face out; o.topMat paints the top differently. */
  box(x0, y0, z0, x1, y1, z1, o = {}) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    const v0 = o.v0 ?? y0;
    const side = (a, b, n, u0) => this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], { n, u0, v0 });
    side([x0, z1], [x1, z1], [0, 0, 1], x0);
    side([x1, z1], [x1, z0], [1, 0, 0], z0);
    side([x1, z0], [x0, z0], [0, 0, -1], x0);
    side([x0, z0], [x0, z1], [-1, 0, 0], z0);
    const { mat, c, k } = this;
    if (o.top !== false) {
      if (o.topMat != null) this.use(o.topMat, o.topColor || c, o.topK ?? k / 255);
      this.floor(x0, z0, x1, z1, y1);
      this.mat = mat; this.c = c; this.k = k;
    }
    if (o.bottom) [[x0, z0], [x1, z1], [x1, z0], [x0, z0], [x0, z1], [x1, z1]].forEach(([x, z]) => this.v(x, y0, z, 0, -1, 0, x, z));
  }
  /** Box by middle and size, standing on y. */
  block(cx, y, cz, w, h, d, o) {
    this.box(cx - w / 2, y, cz - d / 2, cx + w / 2, y + h, cz + d / 2, o);
  }
  /**
   * A curved sheet: fn(i / nu, j / nv) → [x, y, z], normals smoothed over it.
   * o.uv(s, t, p) gives its own uv, else metres along both ways. o.close joins
   * the ends (a tube). o.flip turns it inside out.
   */
  sheet(nu, nv, fn, o = {}) {
    const P = [], N = [], UV = [];
    const W = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const at = (i, j) => P[j * W + i];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const l = i > 0 ? at(i - 1, j) : o.close ? at(nu - 1, j) : at(i, j), r = i < nu ? at(i + 1, j) : o.close ? at(1, j) : at(i, j);
        const d = j > 0 ? at(i, j - 1) : at(i, j), u = j < nv ? at(i, j + 1) : at(i, j);
        let n = cross(sub(r, l), sub(u, d));
        if (Math.hypot(n[0], n[1], n[2]) < 1e-9) {
          // a pole: take the normal from the row next to it
          const j2 = j === 0 ? 1 : j - 1;
          n = cross(sub(at(Math.min(nu, i + 1), j2), at(Math.max(0, i - 1), j2)), j === 0 ? sub(at(i, 1), at(i, 0)) : sub(at(i, j), at(i, j2)));
        }
        n = unit(n);
        N.push(o.flip ? [-n[0], -n[1], -n[2]] : n);
      }
    // metres along the sheet: across the middle row, up the middle column
    if (!o.uv) {
      const us = [0], vs = [0], mj = nv >> 1, mi = nu >> 1;
      for (let i = 1; i <= nu; i++) us.push(us[i - 1] + dist3(at(i, mj), at(i - 1, mj)));
      for (let j = 1; j <= nv; j++) vs.push(vs[j - 1] + dist3(at(mi, j), at(mi, j - 1)));
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) UV.push([us[i] + (o.u0 || 0), vs[j] + (o.v0 || 0)]);
    } else for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) UV.push(o.uv(i / nu, j / nv, at(i, j)));
    const kAt = o.k;
    const put = (i, j) => {
      const q = j * W + i, p = P[q], n = N[q], t = UV[q];
      this.v(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1], kAt ? Math.round(255 * kAt(i / nu, j / nv)) : this.k);
    };
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        put(i, j); put(i + 1, j); put(i + 1, j + 1);
        put(i, j); put(i + 1, j + 1); put(i, j + 1);
      }
  }
  /** Upright cylinder or cone. */
  cyl(x, z, y0, y1, r0, r1 = r0, seg = 16, o = {}) {
    this.sheet(seg, o.nv || 1, (s, t) => {
      const a = -s * Math.PI * 2, r = o.r ? o.r(t) : r0 + (r1 - r0) * t;
      return [x + Math.cos(a) * r, y0 + (y1 - y0) * t, z + Math.sin(a) * r];
    }, { close: true, uv: (s, t) => [s * Math.PI * 2 * Math.max(r0, r1), y0 + (y1 - y0) * t] });
    if (o.top !== false && r1 > 0.01) {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
        [[0, 0], [Math.cos(a) * r1, Math.sin(a) * r1], [Math.cos(b) * r1, Math.sin(b) * r1]].forEach(([p, q]) => this.v(x + p, y1, z + q, 0, 1, 0, x + p, z + q));
      }
    }
  }
  /** A round (or square, seg 4) bar from a to b. */
  bar(a, b, r, seg = 5, r2 = r) {
    const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]);
    if (L < 1e-4) return;
    const w = [d[0] / L, d[1] / L, d[2] / L];
    const h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const e1 = unit(cross(h, w)), e2 = cross(w, e1);
    for (let i = 0; i < seg; i++) {
      const p = (i / seg) * Math.PI * 2, q = ((i + 1) / seg) * Math.PI * 2;
      const n0 = [0, 1, 2].map((k) => e1[k] * Math.cos(p) + e2[k] * Math.sin(p)), n1 = [0, 1, 2].map((k) => e1[k] * Math.cos(q) + e2[k] * Math.sin(q));
      const put = (n, end, u) => {
        const o = end ? b : a, R = end ? r2 : r;
        this.v(o[0] + n[0] * R, o[1] + n[1] * R, o[2] + n[2] * R, n[0], n[1], n[2], u, end ? L : 0);
      };
      put(n0, 0, p * r); put(n1, 0, q * r); put(n1, 1, q * r);
      put(n0, 0, p * r); put(n1, 1, q * r); put(n0, 1, p * r);
    }
  }
  /** Bars along a line of points. */
  pipe(pts, r, seg = 5) {
    for (let i = 1; i < pts.length; i++) this.bar(pts[i - 1], pts[i], r, seg);
  }
  /** An upright wall along a line of points on the plan, from y0 to y1 (numbers or fn(t)). */
  wall(pts, y0, y1, o = {}) {
    let u = o.u0 || 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const f = (y, k) => (typeof y === "function" ? y(k / (pts.length - 1)) : y);
      this.quad([a[0], f(y0, i - 1), a[1]], [b[0], f(y0, i), b[1]], [b[0], f(y1, i), b[1]], [a[0], f(y1, i - 1), a[1]], { u0: u, w: L, v0: f(y0, i - 1) });
      u += L;
    }
  }
  /** A flat outline (points in a plane, any simple shape) pushed out by `out`: gable ends, brackets. */
  slab(pts, out, o = {}) {
    const tris = o.convex ? pts.slice(1, -1).map((_, i) => [0, i + 1, i + 2]) : earcut(pts, unit(out));
    const n = unit(out), P2 = pts.map((p) => [p[0] + out[0], p[1] + out[1], p[2] + out[2]]);
    const ax = unit(sub(pts[1], pts[0])), ay = cross(n, ax);
    const uv = (p) => [p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2], p[1] || p[0] * ay[0] + p[2] * ay[2]];
    tris.forEach((t) => {
      t.forEach((i) => this.v(P2[i][0], P2[i][1], P2[i][2], n[0], n[1], n[2], ...uv(P2[i])));
      t.forEach((i) => this.v(pts[i][0], pts[i][1], pts[i][2], -n[0], -n[1], -n[2], ...uv(pts[i])));
    });
    if (o.edge !== false) pts.forEach((p, i) => {
      const j = (i + 1) % pts.length;
      this.quad(p, pts[j], P2[j], P2[i]);
    });
  }
  /** A round blob: r per axis, dented by `rough` (trees, bushes, heads). */
  ball(x, y, z, rx, ry = rx, rz = rx, nu = 10, nv = 7, rough = 0, seed = 0) {
    this.sheet(nu, nv, (s, t) => {
      const a = -s * Math.PI * 2, b = (t - 0.5) * Math.PI;
      const si = Math.round(s * nu) % nu;
      const k = rough ? 1 + rough * (rnd(si * 7 + 3, Math.round(t * nv) * 13, seed) - 0.5) * Math.cos(b) : 1;
      return [x + Math.cos(a) * Math.cos(b) * rx * k, y + Math.sin(b) * ry * k, z + Math.sin(a) * Math.cos(b) * rz * k];
    }, { close: true, uv: (s, t) => [s * rx * 6, t * ry * 3] });
  }
  bytes() {
    return this.u8.subarray(0, this.count * STRIDE);
  }
}

/** 0..1 from whole numbers, the same every time. */
export function rnd(a, b = 0, c = 0) {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 13, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const hashStr = (s) => {
  let h = 2166136261;
  const t = String(s);
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Triangles of a simple outline (ear clipping) seen along n. */
export function earcut(pts, n) {
  const ax = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : unit(cross([0, 1, 0], n)), ay = cross(n, ax);
  const Q = pts.map((p) => [p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2], p[0] * ay[0] + p[1] * ay[1] + p[2] * ay[2]]);
  let idx = pts.map((_, i) => i);
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let sum = 0;
  idx.forEach((_, i) => {
    const a = Q[i], b = Q[(i + 1) % Q.length];
    sum += a[0] * b[1] - b[0] * a[1];
  });
  if (sum < 0) idx.reverse();
  const out = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < 2000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (area(Q[a], Q[b], Q[c]) <= 1e-9) continue;
      const inside = idx.some((k) => k !== a && k !== b && k !== c && area(Q[a], Q[b], Q[k]) >= 0 && area(Q[b], Q[c], Q[k]) >= 0 && area(Q[c], Q[a], Q[k]) >= 0);
      if (inside) continue;
      out.push([a, b, c]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) {
      // corners in a straight line: drop one and go on
      idx.splice(1, 1);
    }
  }
  if (idx.length === 3) out.push(idx);
  return out;
}

export const V = { sub, cross, unit, lerp3, dist3 };
