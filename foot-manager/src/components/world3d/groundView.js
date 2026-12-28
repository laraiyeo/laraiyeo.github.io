/**
 * groundView.js — the club's ground seen in 3D: the stadium (world.js), the
 * plots and the town (town.js), traffic and people, a camera that goes round
 * it, and what's under a finger. No React in here (ground/Ground3D.js).
 */
import { STAND_KEYS } from "../../utils/groundBuilder";
import { weeksLeft } from "../../utils/construction";
import { World3D } from "./engine";
import { Labels } from "./labels";
import { cross3, dot3, sub3 } from "./mat";
import { Program } from "./program";
import { FLAT_FS, FLAT_VS } from "./shaders";
import { HALF_L, HALF_W, PLOT, specOfStadium } from "./spec";
import { layoutOf, townParts } from "./town";
import { planLife, Traffic } from "./traffic";
import { plainSurround, stadiumParts } from "./world";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const MIN_EL = 0.12, MAX_EL = 1.45;
const FOV = 0.7, RISE = 0.95;
/** The turn that matches the drawn map's quarter-turn views. */
export const azForRot = (rot) => Math.PI / 4 - (rot * Math.PI) / 2;

/** What's being built, and how far it's got: [{ id: part, label, progress }]. */
export function worksOf(stadium, ground, contracts = []) {
  const weeks = (n) => `${n} WK${n === 1 ? "" : "S"}`;
  const out = [];
  (ground?.plots || []).forEach((p) => {
    const w = p.building?.work, id = `plot:p${p.x}_${p.y}`;
    if (p.building?.preview) out.push({ id, label: "PREVIEW", progress: 1 });
    else if (w) out.push({ id, label: weeks(w.weeksLeft ?? 1), progress: w.total ? 1 - w.weeksLeft / w.total : 0.5 });
  });
  STAND_KEYS.forEach((k) => {
    const w = stadium?.stands?.[k]?.works;
    if (!w) return;
    const c = (contracts || []).find((q) => q.id === w.contractId);
    out.push({ id: `stand:${k}`, label: c ? weeks(Math.max(1, weeksLeft(c))) : "WORKS", progress: c ? c.progress || 0 : 0.5 });
  });
  return out;
}
export const priceTag = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round((n || 0) / 1e3)}K`);

/** What a point of the grass belongs to (metres): the pitch, a stand's side, a corner, a plot, or nothing. */
export function groundAt(L, x, z) {
  const inX = Math.abs(x) <= HALF_L + 3, inZ = Math.abs(z) <= HALF_W + 3;
  if (inX && inZ) return { kind: "pitch" };
  if (Math.abs(x) <= L.inner[0] && Math.abs(z) <= L.inner[1]) {
    if (inX) return { kind: "stand", id: z < 0 ? "north" : "south" };
    if (inZ) return { kind: "stand", id: x < 0 ? "west" : "east" };
    return { kind: "corner", id: `${z < 0 ? "n" : "s"}${x < 0 ? "w" : "e"}` };
  }
  const p = L.plotAt(x, z);
  return p && !(p[0] >= 3 && p[0] <= 5 && p[1] >= 3 && p[1] <= 5) ? { kind: "plot", id: `p${p[0]}_${p[1]}`, x: p[0], y: p[1] } : null;
}
const tagOf = (id) => {
  const [kind, key] = id.split(":"), m = /^p(\d+)_(\d+)$/.exec(key);
  return m ? { kind, id: key, x: +m[1], y: +m[2] } : { kind, id: key };
};

/** Where a ray enters a box, or Infinity. */
export function rayBox(o, d, lo, hi) {
  let a = 0, b = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return Infinity; continue; }
    const s = (lo[i] - o[i]) / d[i], e = (hi[i] - o[i]) / d[i];
    a = Math.max(a, Math.min(s, e));
    b = Math.min(b, Math.max(s, e));
  }
  return a <= b ? a : Infinity;
}
/** How far along a ray a shape is met, or Infinity. */
export function rayGeo(o, d, g) {
  let best = Infinity;
  const at = (i) => [g.f32[i * 7], g.f32[i * 7 + 1], g.f32[i * 7 + 2]];
  for (let i = 0; i + 2 < g.count; i += 3) {
    const a = at(i), u = sub3(at(i + 1), a), v = sub3(at(i + 2), a), p = cross3(d, v), det = dot3(u, p);
    if (Math.abs(det) < 1e-9) continue;
    const s = sub3(o, a), x = dot3(s, p) / det;
    if (x < 0 || x > 1) continue;
    const q = cross3(s, u), y = dot3(d, q) / det;
    if (y < 0 || x + y > 1) continue;
    const t = dot3(v, q) / det;
    if (t > 0.01 && t < best) best = t;
  }
  return best;
}

/** Coloured shapes laid over the picture: plot outlines, the picked thing, light on the pavement. */
class Overlay {
  constructor(e) {
    this.e = e;
    this.p = new Program(e.gl, FLAT_VS, FLAT_FS, e.low);
    this.sets = {};
  }
  put(name, v) {
    const e = this.e, gl = e.gl;
    let s = this.sets[name];
    if (!s) {
      s = this.sets[name] = { vbo: gl.createBuffer() };
      s.vao = e.vao(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
        e.attr(0, 3, gl.FLOAT, false, 28, 0);
        e.attr(1, 4, gl.FLOAT, false, 28, 12);
      });
    }
    s.count = v.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v.length ? v : 7), gl.STATIC_DRAW);
  }
  draw(e) {
    const gl = e.gl, go = (name, alpha) => {
      const s = this.sets[name];
      if (!s?.count || alpha <= 0.01) return;
      this.p.use().m4("uVP", e.vp).f("uAlpha", alpha);
      gl.bindVertexArray(s.vao);
      gl.drawArrays(gl.TRIANGLES, 0, s.count);
    };
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-2, -4);
    if (e.light.lights > 0.02) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      go("pools", e.light.lights * e.light.night);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    }
    go("plots", 1);
    go("picked", 0.72 + 0.28 * Math.sin(e.time * 3.4));
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
}
const quad4 = (v, a, b, c, d, ca, cb = ca, cc = cb, cd = ca) => [[a, ca], [b, cb], [c, cc], [a, ca], [c, cc], [d, cd]].forEach(([p, q]) => v.push(p[0], p[1], p[2], q[0], q[1], q[2], q[3]));
const flat = (v, x0, z0, x1, z1, y, c) => quad4(v, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], c);
const outline = (v, [x0, z0, x1, z1], w, y, c) => [[x0, z0, x1, z0 + w], [x0, z1 - w, x1, z1], [x0, z0 + w, x0 + w, z1 - w], [x1 - w, z0 + w, x1, z1 - w]].forEach((b) => flat(v, ...b, y, c));

export class GroundView {
  constructor(gl, { onlyStadium = false, low = false, soften = false, finer = 1 } = {}) {
    this.onlyStadium = onlyStadium;
    this.e = new World3D(gl, { low, soften, finer });
    this.e.labels = new Labels();
    this.e.overlay = this.over = new Overlay(this.e);
    this.e.nearMost = 24;
    if (!onlyStadium) this.e.actors = this.life = new Traffic(this.e);
    this.cam = { x: 0, z: 0, dist: onlyStadium ? 300 : 560, az: Math.PI / 4, el: 0.62 };
    this.goal = { ...this.cam };
    this.tod = this.todGoal = 0;
    this.flood = 0.9;
    this.rising = new Map();
    this.over3 = {};
    this.ready = false;
    this.shut = false;
    this.e.onBuilt = (id, p) => {
      this.shut = true;
      if (this.lift && this.lift.has(id)) { this.rising.set(id, 0); p.grow = 0.02; }
    };
    this.setWeather(null);
  }

  /**
   * o: { stadium, ground, crowd 0..1, clubName, teamColor(s), boardColors,
   * pitchCondition, lux, onlyStadium }. What changed since last time rises out
   * of the ground when `animate`.
   */
  setScene(o, { animate = true } = {}) {
    const e = this.e, colors = (o.teamColors || []).filter(Boolean).length ? o.teamColors : [o.teamColor || "#C8102E", "#FFFFFF"];
    const spec = (this.spec = specOfStadium(o.stadium, { crowd: o.crowd || 0, clubName: o.clubName, teamColors: colors, boardColors: o.boardColors }));
    const L = (this.L = layoutOf(spec)), club = { home: spec.home, name: spec.name, seed: spec.seed };
    const plots = (o.ground?.plots || []).filter((p) => !(p.x >= 3 && p.x <= 5 && p.y >= 3 && p.y <= 5));
    const parts = [...stadiumParts(spec, {}), ...(this.onlyStadium || !plots.length ? [plainSurround(spec, { wide: 1500 })] : townParts(spec, { plots, club, matchday: (o.crowd || 0) > 0, low: e.low }))];
    // The stadium first, then outwards
    const far = (p) => { const m = /^plot:p(\d+)_(\d+)$/.exec(p.id); return m ? 10 + Math.hypot(m[1] - 4, m[2] - 4) : p.id === "round" ? 0 : p.id === "roads" || p.id === "country" ? 5 : p.id === "beyond" ? 40 : 1; };
    parts.sort((a, b) => far(a) - far(b));
    const old = this.descs;
    this.descs = new Map(parts.map((p) => [p.id, p]));
    this.plots = plots;
    const same = animate && this.ready && old && this.crowdWas === !!o.crowd, changed = same ? parts.filter((p) => /^(plot|stand|corner):/.test(p.id) && old.get(p.id)?.key !== p.key) : [];
    this.lift = changed.length && changed.length < 14 ? new Set(changed.map((p) => p.id)) : null;
    this.crowdWas = !!o.crowd;
    e.bowl = spec.half;
    const q = (o.pitchCondition ?? 85) / 100;
    e.turf = { a: [lerp(0.060, 0.040, q), 0.090, 0.024], b: [lerp(0.072, 0.064, q), lerp(0.102, 0.126, q), 0.034], mow: q > 0.45 ? 1 : 0, wear: clamp(1.05 - q, 0.06, 0.8), sheen: 0 };
    this.flood = clamp(0.55 + (o.lux || 800) / 4000, 0.6, 1.2);
    e.setParts(parts);
    if (this.life) {
      const sites = [];
      plots.forEach((p) => { if (p.owned && p.building?.work && !p.building.preview) { const [x, z] = L.at(p.x, p.y); sites.push({ x: x + Math.sign(p.x - 4 || 1) * 28, z: z + Math.sign(p.y - 4 || 1) * 28, h: 27 }); } });
      Object.values(spec.stands).forEach((S) => { if (S.works) { const d = S.front + S.dB + 7; sites.push({ x: S.o[0] * d + S.o[1] * 12, z: S.o[1] * d + S.o[0] * 12, h: Math.max(26, spec.topY + 14) }); } });
      this.life.set(planLife(L, { plots, matchday: (o.crowd || 0) > 0, low: e.low, home: spec.home }), sites);
    }
    this.lightWas = null;
    this.shut = true;
  }
  get pop() {
    return this.rising.size > 0 || this.e.queue.length > 0;
  }

  /** plots: outlines and prices · placing: only free plots · selected: { kind, id } · works: worksOf() */
  setOverlay(o = {}) {
    this.over3 = o;
    this.shut = true;
  }
  boxOf(tag) {
    if (!tag) return null;
    if (tag.kind === "plot") {
      const m = /^p(\d+)_(\d+)$/.exec(tag.id || "");
      if (!m || this.onlyStadium) return null;
      const [x, z] = this.L.at(+m[1], +m[2]), p = this.e.parts.get(`plot:${tag.id}`);
      return [x - 34.4, z - 34.4, x + 34.4, z + 34.4, Math.max(5, Math.min(16, (p?.hi?.[1] || 6) + 1))];
    }
    if (tag.kind !== "stand" && tag.kind !== "corner") return null;
    const p = this.e.parts.get(`${tag.kind}:${tag.id}`);
    if (p?.hi) return [p.lo[0] - 0.5, p.lo[2] - 0.5, p.hi[0] + 0.5, p.hi[2] + 0.5, Math.min(16, p.hi[1] + 1)];
    const [hx, hz] = [Math.max(80, this.spec.half[0]), Math.max(60, this.spec.half[1])];
    if (tag.kind === "corner") { const sx = tag.id[1] === "w" ? -1 : 1, sz = tag.id[0] === "n" ? -1 : 1, x = [sx * 57, sx * hx].sort((a, b) => a - b), z = [sz * 38, sz * hz].sort((a, b) => a - b); return [x[0], z[0], x[1], z[1], 5]; }
    return { north: [-54, -hz, 54, -38, 5], south: [-54, 38, 54, hz, 5], west: [-hx, -35, -57, 35, 5], east: [57, -35, hx, 35, 5] }[tag.id] || null;
  }
  layOverlay() {
    this.shut = false;
    const { plots, placing, selected, works = [] } = this.over3, e = this.e, v = [], labels = [];
    const seen = new Map(this.plots.map((p) => [`${p.x}_${p.y}`, p]));
    (this.onlyStadium ? [] : plots || []).forEach((p) => {
      if (!seen.has(`${p.x}_${p.y}`)) return;
      const [x, z] = this.L.at(p.x, p.y), b = [x - 34.4, z - 34.4, x + 34.4, z + 34.4];
      if (p.owned) {
        if (!p.building) flat(v, b[0] + 1, b[1] + 1, b[2] - 1, b[3] - 1, 0.4, placing ? [0.18, 0.95, 0.5, 0.36] : [0.18, 0.95, 0.5, 0.17]);
        outline(v, b, 0.9, 0.5, p.building ? [1, 1, 1, 0.5] : [0.3, 1, 0.58, 0.95]);
      } else if (!placing) {
        flat(v, b[0], b[1], b[2], b[3], 0.4, [0.9, 0.2, 0.2, 0.1]);
        outline(v, b, 0.8, 0.5, [1, 0.42, 0.42, 0.85]);
        labels.push({ p: [x, Math.max(9, (e.parts.get(`plot:p${p.x}_${p.y}`)?.hi?.[1] || 8) + 1), z], text: priceTag(p.price), size: 7 });
      }
    });
    this.over.put("plots", v);
    const s = [], b = this.boxOf(selected);
    if (b) {
      const [x0, z0, x1, z1, h] = b, on = [1, 0.8, 0.22, 0.62], off = [1, 0.8, 0.22, 0], P = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
      outline(s, b, 1, 0.55, [1, 0.84, 0.3, 1]);
      P.forEach((a, i) => { const c = P[(i + 1) % 4]; quad4(s, [a[0], 0.3, a[1]], [c[0], 0.3, c[1]], [c[0], h, c[1]], [a[0], h, a[1]], on, on, off, off); });
    }
    this.over.put("picked", s);
    works.forEach((w) => {
      const p = e.parts.get(w.id);
      if (p?.hi) labels.push({ p: [(p.lo[0] + p.hi[0]) / 2, p.hi[1] + 3, (p.lo[2] + p.hi[2]) / 2], text: w.label, size: 7, bar: w.progress, color: [1, 0.9, 0.58, 1] });
    });
    e.labels.list = labels;
    // Light on the pavement under every street lamp
    const l = [];
    if (!this.onlyStadium)
      e.parts.forEach((p, id) => {
        if (/^(stand|corner|masts|side)/.test(id)) return;
        p.lamps.forEach(([q]) => {
          if (q[1] > 10) return;
          const R = 5 + q[1] * 0.75, c = [1, 0.72, 0.4, 0.34], o = [1, 0.72, 0.4, 0];
          for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28319, b2 = ((i + 1) / 12) * 6.28319; [[0, 0, c], [Math.cos(a) * R, Math.sin(a) * R, o], [Math.cos(b2) * R, Math.sin(b2) * R, o]].forEach(([x, z, k]) => l.push(q[0] + x, 0.25, q[2] + z, ...k)); }
        });
      });
    this.over.put("pools", l);
  }

  setNight(on, now = false) {
    this.todGoal = on ? 1 : 0;
    if (now) this.tod = this.todGoal;
    this.lightWas = null;
  }
  /** null, or { cloud, fog, fx: { snow, wet, heavy, falling, amount, wind } } (match3d.js weatherOf) */
  setWeather(w) {
    this.weather = w;
    this.e.fx.set({ snow: 0, wet: 0, heavy: 0, falling: null, amount: 0, wind: [1, 0], ...(w?.fx || {}) });
    this.lightWas = null;
  }
  relight() {
    const t = this.tod, w = this.weather, n = smooth(0.45, 1, t), span = this.cam.dist;
    if (this.lightWas === null || Math.abs(t - this.lightWas) > 0.03 || (t === this.todGoal && this.lightWas !== t)) {
      this.lightWas = t;
      this.e.setLight({ night: n, dusk: clamp(1 - Math.abs(t - 0.5) * 2, 0, 1) * (1 - n), cloud: w?.cloud || 0.04, fog: (w?.fog || 0) * 0.5, lights: Math.max(smooth(0.35, 0.8, t), w?.cloud > 0.85 ? 0.3 : 0) * this.flood });
      this.fog0 = [this.e.fogK, this.e.fogFrom];
    }
    // Haze starts beyond what's being looked at
    this.e.fogK = Math.min(this.fog0[0], lerp(this.fog0[0], 1 / 1700, clamp(span / 500, 0, 1)));
    this.e.fogFrom = this.fog0[1] + span * 0.95;
    this.e.far = span * 1.2 + 1500;
  }

  // ── Camera ─────────────────────────────────────────────────────────────────
  setGoal(g, now = false) {
    const c = { ...this.goal, ...g }, [lo, hi] = this.onlyStadium ? [60, 560] : [55, 860], room = this.onlyStadium ? 115 : 330;
    c.x = clamp(c.x, -room, room);
    c.z = clamp(c.z, -room, room);
    c.dist = clamp(c.dist, lo, hi);
    c.el = clamp(c.el, MIN_EL, MAX_EL);
    this.goal = c;
    if (now) this.cam = { ...c };
  }
  /** Drag by screen points: the grass under the finger stays under it. */
  pan(dx, dy, heightPts) {
    const g = this.goal, k = (2 * Math.tan((this.e.fovY || FOV) / 2) * g.dist) / Math.max(1, heightPts);
    const right = [Math.sin(g.az), -Math.cos(g.az)], fwd = [-Math.cos(g.az), -Math.sin(g.az)], v = dy / Math.max(0.35, Math.sin(g.el));
    this.setGoal({ x: g.x - right[0] * dx * k + fwd[0] * v * k, z: g.z - right[1] * dx * k + fwd[1] * v * k }, true);
  }
  zoom(f, now = true) {
    this.setGoal({ dist: this.goal.dist / f }, now);
  }
  turn(da, de = 0, now = true) {
    this.setGoal({ az: this.goal.az + da, el: this.goal.el + de }, now);
  }
  get moving() {
    const c = this.cam, g = this.goal;
    return this.tod !== this.todGoal || Math.abs(g.dist - c.dist) > 0.3 || Math.abs(g.az - c.az) > 0.001 || Math.abs(g.el - c.el) > 0.001 || Math.abs(g.x - c.x) + Math.abs(g.z - c.z) > 0.15;
  }

  /** What's under a point of the view (0..1 from the top left): { kind, id, x, y } or null. */
  pick(fx, fy) {
    const e = this.e;
    if (!this.descs || !e.vp) return null;
    const { o, d } = e.ray(fx, fy), near = [];
    e.parts.forEach((p, id) => {
      if (!p.hi || !/^(plot|stand|corner):/.test(id)) return;
      const t = rayBox(o, d, p.lo, p.hi);
      if (t < Infinity) near.push([t, id]);
    });
    near.sort((a, b) => a[0] - b[0]);
    const ground = d[1] < -1e-4 ? -o[1] / d[1] : Infinity;
    let best = ground, hit = null;
    for (const [t, id] of near) {
      if (t > best) break;
      const g = e.shapeOf(this.descs.get(id)), at = rayGeo(o, d, g);
      if (at < best - 0.3) { best = at; hit = tagOf(id); }
    }
    if (hit) return hit;
    if (ground === Infinity || ground > 3000) return null;
    const tag = groundAt(this.L, o[0] + d[0] * ground, o[2] + d[2] * ground);
    return this.onlyStadium && tag?.kind === "plot" ? null : tag;
  }

  // ── A frame ────────────────────────────────────────────────────────────────
  /** dt in seconds. */
  advance(dt) {
    const k = 1 - Math.exp(-dt / 0.11), c = this.cam, g = this.goal;
    ["x", "z", "dist", "az", "el"].forEach((n) => (c[n] = Math.abs(g[n] - c[n]) > (n === "az" || n === "el" ? 0.0006 : 0.05) ? c[n] + (g[n] - c[n]) * k : g[n]));
    if (this.tod !== this.todGoal) this.tod = this.todGoal > this.tod ? Math.min(1, this.tod + dt / 1.7) : Math.max(0, this.tod - dt / 1.7);
    this.rising.forEach((t, id) => {
      const p = this.e.parts.get(id), n = t + dt / RISE;
      if (!p || n >= 1) { if (p) p.grow = 1; this.rising.delete(id); } else {
        p.grow = Math.max(0.02, 1 - Math.pow(2, -9 * n) * Math.cos(n * 9)); // up fast, a little too far, then settle
        this.rising.set(id, n);
      }
      this.e.dirty = true;
    });
  }
  render(w, h, dt = 0) {
    const e = this.e, c = this.cam;
    const more = e.pump(this.ready ? 10 : 26);
    if (!more) this.ready = true;
    if (this.shut) this.layOverlay();
    this.relight();
    const f = Math.cos(c.el) * c.dist, up = this.onlyStadium ? 5 : 3;
    e.view = { eye: [c.x + Math.cos(c.az) * f, up + Math.sin(c.el) * c.dist, c.z + Math.sin(c.az) * f], at: [c.x, up, c.z], fov: FOV };
    e.height = h;
    // Shadows over what's in view; moved in steps so they aren't drawn anew every frame
    const want = clamp(c.dist * 0.72, this.onlyStadium ? 150 : 170, 430), R = want < 200 ? 200 : want < 300 ? 300 : 430, s = e.sunAt;
    if (R !== e.sunBox || Math.hypot(s[0] - c.x, s[2] - c.z) > R * 0.28) {
      e.sunBox = this.onlyStadium ? 170 : R;
      e.sunAt = this.onlyStadium ? [0, 0, 0] : [c.x, 0, c.z];
      if (!this.onlyStadium || !this.sunSet) e.dirty = true;
      this.sunSet = true;
    }
    if (this.life) {
      this.life.reach = clamp(c.dist * 0.4, 40, 130);
      this.life.focusAt = [c.x, 0, c.z];
      e.eye = e.view.eye;
      this.life.step(dt);
    }
    e.render(w, h, dt);
  }
  destroy() {
    this.e.destroy();
  }
}
export { PLOT };
