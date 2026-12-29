/**
 * grass.js — blades of grass where the camera is down among them: on the pitch
 * behind a dead ball, at a player's feet, at a celebration (Lawn), and on the
 * lawns and verges of the town he walks round (Meadow). A square of them is
 * built once, and once thinner for a little further off, and laid out round the
 * camera. They're painted by the shader that paints the ground they grow on
 * (shaders.js M_BLADE, M_LAWN), so the mowing, the lines, the wear, snow and
 * shadows run on into them. Further away they lie down into the turf.
 */
import { Geo, rnd, STRIDE } from "./geo";
import { inView } from "./mat";
import { M } from "./materials";

/** A square of `side` metres: n blades to the square metre, about w wide and h tall. */
function patch(mat, side, n, w, h, seed) {
  const N = Math.round(n * side * side), g = new Geo(N * 3 + 8);
  for (let i = 0; i < N; i++) {
    const x = rnd(i, seed, 1) * side, z = rnd(i, seed, 2) * side, a = rnd(i, seed, 3) * 6.2832, tall = h * (0.6 + 0.7 * rnd(i, seed, 4)), wide = w * (0.7 + 0.6 * rnd(i, seed, 5));
    const lean = tall * (0.25 + 0.9 * rnd(i, seed, 6)), b = rnd(i, seed, 7) * 6.2832, cx = Math.cos(a) * wide * 0.5, cz = Math.sin(a) * wide * 0.5, tx = Math.cos(b) * lean, tz = Math.sin(b) * lean;
    // (lit mostly as the turf is, a little each its own way)
    const nx = -Math.sin(a) * 0.35 + (tx / tall) * 0.2, nz = Math.cos(a) * 0.35 + (tz / tall) * 0.2, l = Math.hypot(nx, 0.9, nz), own = rnd(i, seed, 8);
    const put = (px, py, pz) => g.v(px, py, pz, nx / l, 0.9 / l, nz / l, own, py / h);
    g.use(mat, "#FFFFFF");
    put(x - cx, -0.002, z - cz); put(x + cx, -0.002, z + cz); put(x + tx, tall, z + tz);
  }
  return g;
}

/** The pitch. */
const FAR = 9, NEAR = 3.2, TURF = 0.02; // metres (the last: how high the pitch lies)
export class Lawn {
  constructor(engine) {
    this.e = engine;
  }
  /** W: the world's program, in use. */
  draw(W) {
    const e = this.e, [ex, ey, ez] = e.eye, zoom = Math.min(1.5, 0.42 / Math.tan(e.fovY / 2)), far = FAR * zoom, reach = Math.sqrt(Math.max(0, far * far - ey * ey));
    if (ey > 3.4 || reach < 1 || Math.abs(ex) > 58 + reach || Math.abs(ez) > 39 + reach) return;
    if (!this.near) {
      this.near = e.buffer(patch(M.BLADE, 1, 2200, 0.0058, 0.028, 1));
      this.thin = e.buffer(patch(M.BLADE, 1, 640, 0.012, 0.028, 2));
    }
    const gl = e.gl, m = new Float32Array(16);
    m[5] = m[15] = 1;
    W.f("uBlades", far).f("uGrow", 1);
    for (let i = Math.floor(ex - reach); i <= ex + reach; i++)
      for (let j = Math.floor(ez - reach); j <= ez + reach; j++) {
        const d = Math.hypot(i + 0.5 - ex, ey, j + 0.5 - ez);
        if (d > far + 0.7 || i < -56 || i > 55 || j < -37 || j > 36 || !inView(e.planes, i + 0.5, 0, j + 0.5, 0.72)) continue;
        // Each square turned another way, so the same one is never seen twice
        const t = Math.floor(rnd(i + 90, j + 60) * 4), c = [1, 0, -1, 0][t], s = [0, 1, 0, -1][t], b = d < NEAR * zoom ? this.near : this.thin;
        m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
        m[13] = TURF; m[12] = i + (c < 0 || s < 0 ? 1 : 0); m[14] = j + (c < 0 || s > 0 ? 1 : 0);
        W.m4("uModel", m);
        gl.bindVertexArray(b.vao);
        gl.drawArrays(gl.TRIANGLES, 0, b.count);
      }
  }
}

/** Is (x, z) in the triangle T (x, z three times from 0)? */
function within(T, x, z) {
  const a = (T[2] - T[0]) * (z - T[1]) - (T[3] - T[1]) * (x - T[0]), b = (T[4] - T[2]) * (z - T[3]) - (T[5] - T[3]) * (x - T[2]), c = (T[0] - T[4]) * (z - T[5]) - (T[1] - T[5]) * (x - T[4]);
  return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
}
const CELL = 0.25, SQ = 4, WIDE = 48;
/** Lawns in a built-up world: wherever the uppermost flat ground is grass. */
export class Meadow {
  constructor(engine, reach = 9) {
    this.e = engine;
    this.reach = reach;
    this.parts = new Map(); // id → { near: { square: [triangles] }, wide: [triangles] }
    this.known = new Map(); // cell → [y, r, g, b] or null
    this.n = 0;
  }
  /** What a part of the world is made of (engine.js hands each one over as it's built): its flat ground. */
  learn(id, g) {
    const F = g.f32, U = g.u8, I = g.i8, near = new Map(), wide = [];
    for (let k = 0; k + 2 < g.count; k += 3) {
      const f = k * 7, y = F[f + 1];
      if (I[k * STRIDE + 13] < 120 || y > 0.2 || y < -0.35 || Math.abs(F[f + 8] - y) > 0.05 || Math.abs(F[f + 15] - y) > 0.05 || F[f + 2] > 600) continue;
      const u = k * STRIDE, T = [F[f], F[f + 2], F[f + 7], F[f + 9], F[f + 14], F[f + 16], y, U[u + 15] === M.TURF, U[u + 24] / 255, U[u + 25] / 255, U[u + 26] / 255];
      const x0 = Math.floor(Math.min(T[0], T[2], T[4]) / SQ), x1 = Math.floor(Math.max(T[0], T[2], T[4]) / SQ), z0 = Math.floor(Math.min(T[1], T[3], T[5]) / SQ), z1 = Math.floor(Math.max(T[1], T[3], T[5]) / SQ);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > WIDE) { wide.push(T); continue; }
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const q = x * 4096 + z, L = near.get(q); if (L) L.push(T); else near.set(q, [T]); }
    }
    if (!near.size && !wide.length) this.parts.delete(id);
    else this.parts.set(id, { near, wide });
    this.known.clear();
    this.at = null;
  }
  /** What grows in the middle of a cell. */
  ground(i, j) {
    const key = i * 65536 + j;
    let q = this.known.get(key);
    if (q !== undefined) return q;
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, sq = Math.floor(x / SQ) * 4096 + Math.floor(z / SQ);
    let top = null;
    const look = (T) => { if ((!top || T[6] >= top[6]) && within(T, x, z)) top = T; };
    this.parts.forEach((p) => { p.wide.forEach(look); p.near.get(sq)?.forEach(look); });
    q = top && top[7] ? [top[6], top[8], top[9], top[10]] : null;
    this.known.set(key, q);
    return q;
  }
  /** The squares round the camera, before it and a little to its sides. */
  lay() {
    const e = this.e, [ex, , ez] = e.eye, l = Math.hypot(e.fwd[0], e.fwd[2]) || 1, fx = e.fwd[0] / l, fz = e.fwd[2] / l, R = this.reach + 0.6, N = Math.ceil(R / CELL), ci = Math.floor(ex / CELL), cj = Math.floor(ez / CELL), wide = Math.cos(Math.min(1.5, Math.atan(Math.tan(e.fovY / 2) * Math.max(1, e.aspect)) + 0.42));
    if (this.known.size > 60000) this.known.clear();
    let n = 0;
    const v = (this.v ||= new Float32Array(7 * 4000));
    for (let i = ci - N; i <= ci + N; i++)
      for (let j = cj - N; j <= cj + N && n < 4000; j++) {
        const dx = (i + 0.5) * CELL - ex, dz = (j + 0.5) * CELL - ez, d = Math.hypot(dx, dz);
        if (d > R || (d > 1.2 && dx * fx + dz * fz < d * wide)) continue;
        const q = this.ground(i, j);
        if (!q) continue;
        const o = n++ * 7;
        v[o] = (i + 0.5) * CELL; v[o + 1] = q[0]; v[o + 2] = (j + 0.5) * CELL; v[o + 3] = Math.floor(rnd(i + 5000, j + 5000) * 4); v[o + 4] = q[1]; v[o + 5] = q[2]; v[o + 6] = q[3];
      }
    this.n = n;
    this.at = [ex, ez, fx, fz];
  }
  draw(W) {
    const e = this.e, gl = e.gl, [ex, ey, ez] = e.eye, a = this.at;
    if (ey > 5 || ez > 600 || !this.parts.size) return;
    const l = Math.hypot(e.fwd[0], e.fwd[2]) || 1;
    if (!a || Math.hypot(ex - a[0], ez - a[1]) > 0.5 || (e.fwd[0] * a[2] + e.fwd[2] * a[3]) / l < 0.95) {
      this.lay();
      if (!this.vbo) {
        const g = patch(M.LAWN, CELL, 850, 0.0125, 0.05, 3);
        this.shape = e.rawBuffer(g.bytes());
        this.count = g.count;
        this.vbo = gl.createBuffer();
        this.vao = e.vao(() => {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.shape);
          e.worldAttrs();
          gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
          e.attr(5, 4, gl.FLOAT, false, 28, 0, 1);
          e.attr(6, 3, gl.FLOAT, false, 28, 16, 1);
        });
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.v.subarray(0, this.n * 7), gl.DYNAMIC_DRAW);
    }
    if (!this.n) return;
    W.f("uBlades", this.reach).f("uGrow", 1);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.count, this.n);
  }
}
