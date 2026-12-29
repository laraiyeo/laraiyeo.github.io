/**
 * traffic.js — life round the ground: cars and a bus on the ring road, people
 * out walking (many more on a match day), cranes over building work. It takes
 * the players' place as the engine's "actors".
 */
import { Geo, hashStr, rnd } from "./geo";
import { place } from "./mat";
import { car, CAR_PAINT } from "./kit";
import { craneJib, craneMast } from "./site";
import { Figures, jointsOf, kitPaint } from "./figure";
import { stride } from "./rig";
import { bodyLook } from "./cast";

const TAU = Math.PI * 2;
/** A line of points to follow, its corners rounded. */
export function makePath(points, closed = false, round = 0) {
  let P = points;
  if (round) {
    P = [];
    const n = points.length;
    points.forEach((p, i) => {
      if (!closed && (i === 0 || i === n - 1)) return P.push(p);
      const a = points[(i + n - 1) % n], b = points[(i + 1) % n];
      const to = (q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, k = Math.min(round, d / 2) / d; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; };
      const s = to(a), e = to(b);
      for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; P.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
    });
  }
  if (closed) P = [...P, P[0]];
  const at = [0];
  for (let i = 1; i < P.length; i++) at.push(at[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return { P, at, len: at[at.length - 1] };
}
/** Where you are d metres along it, and which way it's going: { x, z, yaw } (yaw 0 looks south, +z). */
export function along(path, d) {
  const { P, at, len } = path;
  let t = d % len;
  if (t < 0) t += len;
  let lo = 0, hi = at.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= t) lo = m; else hi = m; }
  const k = (t - at[lo]) / Math.max(1e-6, at[hi] - at[lo]), a = P[lo], b = P[hi];
  return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}
const ring = (x, z, back, r) => { const p = [[-x, -z], [x, -z], [x, z], [-x, z]]; return makePath(back ? p.reverse() : p, true, r); };

const STREET = ["#3E5C76", "#B08968", "#6B7280", "#E07A5F", "#2F4858", "#D9D4C7", "#7A4B6A"];
const LEGS = ["#2C3440", "#3F5170", "#20242C", "#6B5B45", "#8B8272"];

/** Who and what is about, by layout and plots. Pure, so it can be tested. */
export function planLife(L, { plots = [], matchday = false, low = false, home = [] } = {}) {
  const [rx, rz] = L.road, [ex, ez] = L.edge, [ix, iz] = L.inner, out = 690;
  const lanes = [ring(rx - 2.5, rz - 2.5, false, 8), ring(rx + 2.5, rz + 2.5, true, 12),
    makePath([[-2.1, out], [-2.1, rz + 2.5], [-rx - 2.5, rz + 2.5], [-rx - 2.5, 2.1], [-out, 2.1]], false, 9),
    makePath([[2.1, -out], [2.1, -rz - 2.5], [rx + 2.5, -rz - 2.5], [rx + 2.5, -2.1], [out, -2.1]], false, 9)];
  const n = (matchday ? 44 : 24) * (low ? 0.6 : 1), cars = [];
  lanes.forEach((path, l) => {
    const m = Math.round(n * (l < 2 ? 0.32 : 0.18));
    for (let i = 0; i < m; i++) cars.push({ path, off: (path.len * (i + (rnd(i, l, 3) - 0.5) * 0.45)) / m, speed: l > 1 ? 13 : 9 + l, model: l < 2 && i === 0 ? 0 : 1 + Math.floor(rnd(i, l, 5) * 7.99) });
  });
  const loops = [ring(ix - 5.5, iz - 5.5, false, 4), ring(ix - 5.5, iz - 5.5, true, 4), ring(ex + 3, ez + 3, false, 4)];
  const mine = plots.filter((p) => p.owned);
  mine.forEach((p) => { const [x, z] = L.at(p.x, p.y), r = 34; loops.push(makePath([[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]], true, 2)); });
  const people = [], count = Math.round((matchday ? 78 : 30) * (low ? 0.6 : 1));
  for (let i = 0; i < count; i++) {
    const path = loops[matchday && i % 5 < 3 ? i % 2 : Math.floor(rnd(i, 1, 7) * loops.length * 0.9999)], big = path === loops[0] || path === loops[1], fan = matchday ? rnd(i, 2, 7) < 0.75 : rnd(i, 2, 7) < 0.25;
    const shirt = fan ? home[rnd(i, 3, 7) > 0.8 ? 1 : 0] || "#C8102E" : STREET[Math.floor(rnd(i, 4, 7) * STREET.length)];
    people.push({ path, off: rnd(i, 5, 7) * path.len, speed: (1.05 + rnd(i, 6, 7) * 0.5) * (rnd(i, 7, 7) > 0.5 ? 1 : -1), side: (rnd(i, 8, 7) - 0.5) * (big ? 5 : 1.8), shirt, legs: LEGS[Math.floor(rnd(i, 9, 7) * LEGS.length)], id: `w${i}`, phase: rnd(i, 10, 7) });
  }
  return { cars, people };
}

export class Traffic {
  constructor(engine) {
    this.e = engine;
    this.fig = new Figures(engine);
    const buf = (fn) => { const g = new Geo(2048); fn(g); return engine.buffer(g); };
    this.models = [buf((g) => car(g, 0, 0, 0, "#C8333B", 3, 0, true)), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => buf((g) => car(g, 0, 0, 0, CAR_PAINT[i], i % 4 === 3 ? 2 : i % 2, 0, true)))];
    this.jib = buf(craneJib);
    this.masts = new Map();
    this.cranes = [];
    this.cars = [];
    this.people = [];
    this.time = 0;
    this.reach = 60;
    this.focusAt = [0, 0, 0];
  }
  set(plan, cranes = []) {
    this.cars = plan.cars;
    this.people = plan.people.map((p) => ({ ...p, look: bodyLook(p.id, null), paint: kitPaint({ primary: p.shirt, secondary: p.shirt, sleeves: { color: p.shirt, length: "long" }, shorts: { color: p.legs }, socks: { color: p.legs }, collar: { color: p.shirt } }) }));
    this.cranes = cranes;
    cranes.forEach((c) => { const h = Math.round(c.h); if (!this.masts.has(h)) { const g = new Geo(2048); craneMast(g, h); this.masts.set(h, this.e.buffer(g)); } });
  }
  step(dt) {
    this.time += dt;
    const t = this.time, eye = this.e.eye || [0, 100, 200], far = this.e.low ? 190 : 330;
    this.draws = [];
    this.cars.forEach((c) => { const p = along(c.path, c.off + t * c.speed); this.draws.push([this.models[c.model], place(p.x, -0.1, p.z, p.yaw), p.x, p.z]); });
    this.cranes.forEach((c, i) => {
      const h = Math.round(c.h);
      this.draws.push([this.masts.get(h), place(c.x, 0, c.z), c.x, c.z], [this.jib, place(c.x, h, c.z, Math.sin(t * 0.09 + i * 2) * 1.6 + i), c.x, c.z]);
    });
    this.fig.list = [];
    this.people.forEach((w) => {
      const p = along(w.path, w.off + t * w.speed), back = w.speed < 0, x = p.x + Math.cos(p.yaw) * w.side, z = p.z - Math.sin(p.yaw) * w.side, d = Math.hypot(x - eye[0], eye[1], z - eye[2]);
      if (d > far) return;
      const L = w.look, v = Math.abs(w.speed), round = (w.round ||= stride(v).stride * L.size), pose = stride(v, 0, (t * v) / round + w.phase);
      this.fig.list.push({ skin: L.skin, hair: L.hair, hairKind: L.hairKind, beard: L.beard, boot: L.boot, mud: 0, m: Float32Array.from(jointsOf(pose, x, 0.04, z, p.yaw + (back ? Math.PI : 0), L.size, L.wide)), paint: w.paint, far: d > 45 ? 2 : d > 16, x, z });
    });
  }
  focus() {
    return this.focusAt;
  }
  things(prog, only) {
    const gl = this.e.gl, c = this.focusAt, R = this.reach + 14;
    (this.draws || []).forEach(([b, m, x, z]) => {
      if (!b || (only && (Math.abs(x - c[0]) > R || Math.abs(z - c[2]) > R))) return;
      prog.m4("uModel", m);
      gl.bindVertexArray(b.vao);
      gl.drawArrays(gl.TRIANGLES, 0, b.count);
    });
  }
  depth(vp) {
    const all = this.fig.list, c = this.focusAt, R = this.reach + 2;
    this.fig.list = all.filter((f) => Math.abs(f.x - c[0]) < R && Math.abs(f.z - c[2]) < R);
    this.fig.depth(vp);
    this.fig.list = all;
    this.things(this.e.pDepth.use().m4("uVP", vp).f("uGrow", 1), true);
  }
  draw() {
    const e = this.e;
    if (this.fig.list.length) this.fig.draw();
    const W = e.common(e.pWorld.use());
    e.surface(W);
    W.f("uAlpha", 1).f("uGrow", 1);
    this.things(W, false);
  }
  destroy() {
    this.fig.destroy();
    [...this.models, this.jib, ...this.masts.values()].forEach((b) => this.e.free(b));
  }
}
export { TAU, hashStr };
