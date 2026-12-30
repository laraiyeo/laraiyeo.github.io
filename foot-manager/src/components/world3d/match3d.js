/**
 * match3d.js — a match seen in 3D: the ground (world.js), everyone on it
 * (cast.js), the light and the weather of the day, and the cameras.
 */
import { lightAt, particlesOf } from "../../utils/matchConditions";
import { World3D } from "./engine";
import { Cast } from "./cast";
import { cornerRun, placesOf, specOfModel, standRun } from "./spec";
import { plainSurround, stadiumParts } from "./world";
import { Labels } from "./labels";
import { Lawn } from "./grass";
import { GroundMarks } from "./groundMarks";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
export const CAMERAS = ["wide", "broadcast", "goal", "free"];
const CORNER_OF = { nw: ["north", "west"], ne: ["north", "east"], se: ["south", "east"], sw: ["south", "west"] };

/** The day's light and weather → the engine's numbers. */
export function weatherOf(cond, minute = 0) {
  const l = lightAt(cond, minute), w = cond && !cond.roofClosed ? cond.weather : cond ? "indoors" : "clear", p = particlesOf(cond);
  const cloud = { clear: 0.05, cloudy: 0.7, rain: 0.88, heavyRain: 1, snow: 0.9, fog: 0.8, wind: 0.4, indoors: 0.9 }[w] ?? 0;
  const blow = p.wind || (w === "wind" ? 0.6 : 0.1);
  return {
    light: { night: l.dark, dusk: l.dusk, cloud, lights: l.lights ? Math.max(0.55, l.dark) : 0, fog: { fog: 0.8, snow: 0.22, heavyRain: 0.26, rain: 0.12 }[w] || 0 },
    fx: { snow: w === "snow" ? 0.95 : 0, wet: { heavyRain: 1, rain: 0.7 }[w] || 0, heavy: w === "heavyRain" ? 1 : w === "rain" ? 0.25 : 0, falling: p.kind === "rain" || p.kind === "snow" ? p.kind : null, amount: p.heavy ? 1 : 0.62, wind: [blow * 9, blow * 3] },
  };
}

/** A seat in the 3D ground: where its eyes are, a little above its neighbours' shoulders. */
export function seatAt(spec, id) {
  let run;
  if (spec.corners[id]) run = cornerRun(id, spec.corners[id]);
  else if (spec.stands[id]) run = standRun(spec.stands[id]);
  else return [0, 2.2, 41];
  const t0 = run.S.t.length > 1 ? 1 : 0;
  const p = run.at(run.corner ? 0.5 : 0.487, (S) => {
    const t = S.t[Math.min(t0, S.t.length - 1)], r = Math.floor(t.rows * (t0 ? 0.25 : 0.62));
    return [t.d0 + (r + 0.5) * t.rowD, t.y0 + r * t.rise];
  });
  return [p[0], p[1] + 1.62, p[2]];
}

/** The cameras of engine/arcade.js (MatchView.playShot). */
export const PLAY_CAMS = new Set(["play", "behind", "keeper", "dead", "yard"]);

export class MatchView {
  /**
   * o: { low, model | spec, clubName, teamColors, awayColors, boardColors, homeKit, awayKit, homeColor, awayColor, awayName, noCrowd }
   */
  constructor(gl, o = {}) {
    this.e = new World3D(gl, { low: o.low, soften: o.soften });
    this.camera = "wide";
    this.free = { az: 0.35, el: 0.42, dist: 62 };
    this.cam = null;
    this.follow = [0, 0, 0];
    this.end = 1;
    this.seat = "south";
    this.ready = false;
    this.e.labels = new Labels();
    this.e.overlay = this.marks = new GroundMarks(); // what's marked on the grass round your own player
    if (!this.e.low) this.e.lawn = new Lawn(this.e); // blades of it, when the camera is down there
    this.away = { home: 0, away: 0 }; // the share of each side's fans on their way out
    this.setGround(o);
    this.cast = new Cast(this.e, o);
    this.cast.gate = this.places.tunnel;
    this.e.actors = this.cast;
  }
  setGround(o) {
    this.o = o;
    const e = this.e, spec = (this.spec = o.spec || specOfModel(o.model, o));
    this.places = placesOf(spec);
    if (this.cast) this.cast.gate = this.places.tunnel;
    e.bowl = spec.half;
    const q = o.pitchQuality || 2;
    e.turf = q >= 3 ? { a: [0.040, 0.092, 0.023], b: [0.064, 0.130, 0.033], mow: 1, wear: 0.08, sheen: 0.2 } : q >= 2 ? { a: [0.044, 0.090, 0.025], b: [0.064, 0.122, 0.034], mow: 1, wear: 0.25, sheen: 0 } : { a: [0.058, 0.086, 0.028], b: [0.068, 0.100, 0.034], mow: 0, wear: 0.6, sheen: 0 };
    this.parts(o.score);
  }
  parts(score) {
    this.score = score;
    const list = [...stadiumParts(this.spec, { match: true, score }), plainSurround(this.spec)];
    if (this.o.scenery) list.push(...this.o.scenery(this.spec));
    this.e.setParts(list);
  }
  setScore(score) {
    if (JSON.stringify(score) !== JSON.stringify(this.score)) this.parts(score);
  }
  setKits(k) {
    this.cast.setKits(k);
  }
  /** Conditions of the day at this minute. */
  setDay(cond, minute) {
    const w = weatherOf(cond, minute);
    this.e.setLight(w.light);
    this.e.fx.set(w.fx);
  }
  /** Who has seen enough: { home, away } shares gone (utils/crowdMood.js). They go a few at a time. */
  setGone(g, now = false) {
    this.away = g || { home: 0, away: 0 };
    if (now) this.e.gone = [this.away.home, this.away.away];
  }
  setCamera(name) {
    if (name === this.camera) return;
    this.camera = name;
    this.cut = true;
  }

  /**
   * Filming a scene (engine/scenes.js): "star" stays close to one person,
   * low, going slowly round them; "look" moves from one place to another.
   * The seat in the stands stays where it is and zooms in; the free camera
   * keeps the angle it was given and goes along.
   */
  sceneShot(st) {
    const s = st.shot, mix = (a, b, q) => a.map((v, i) => lerp(v, (b || a)[i], q));
    let at, eye, fov, tall = 4.2;
    if (s.type === "star") {
      const p = this.cast.people.get(s.who) || [...this.cast.people.values()].find((x) => String(x.id) === String(s.who));
      if (!p) return null;
      // From the pitch side, off to one shoulder, so whoever runs up doesn't cover him; then round to see his face
      const to = Math.atan2(-p.x * 0.8 || 0.01, (p.z > 0 ? -1 : 1) * 26 - p.z * 0.4), w = s.wide || 1;
      const sd = p.x * p.z > 0 ? 1 : -1, a = to + sd * (0.55 + 1.15 * clamp((st.t - 1.4) / 3.8, 0, 1)), d = lerp(9.5, 6.4, clamp((st.t - 0.8) / 3.2, 0, 1)) * w;
      const c = this.star || (this.star = [p.x, p.z]);
      [p.x, p.z].forEach((v, i) => (c[i] += (v - c[i]) * (Math.abs(v - c[i]) > 12 ? 1 : 0.16)));
      const y = p.y || 0;
      at = [c[0], 1.08 + y * 0.9, c[1]];
      eye = [clamp(c[0] + Math.sin(a) * d, -58.5, 58.5), 1.75 + y * 0.5 + (w - 1) * 1.4, clamp(c[1] + Math.cos(a) * d, -39.5, 39.5)];
      fov = 0.58;
    } else {
      const q = s.q * s.q * (3 - 2 * s.q);
      eye = mix(s.eye, s.eye2, q);
      at = mix(s.at0, s.at2, q);
      fov = s.fov;
      tall = clamp(Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]) * fov, 4.5, 26);
    }
    if (this.camera === "stands") {
      const e = seatAt(this.spec, this.seat);
      // (what happens right under the seat is seen a little further out)
      if (s.type !== "star") at = [clamp(at[0], -50, 50), at[1], clamp(at[2], -30, 30)];
      return { eye: e, at, fov: clamp((tall * 1.5) / Math.hypot(e[0] - at[0], e[1] - at[1], e[2] - at[2]), 0.07, 0.9) };
    }
    if (this.camera === "free") {
      const f = this.free, r = Math.min(f.dist, s.type === "star" ? 13 : 30), c = Math.cos(f.el) * r;
      return { eye: [at[0] + Math.sin(f.az) * c, Math.max(1.1, at[1] + Math.sin(f.el) * r), at[2] + Math.cos(f.az) * c], at, fov: 0.62 };
    }
    // (upright, a phone shows less to the sides)
    return { eye, at, fov: fov * clamp(1.5 / (this.e.aspect || 1.5), 1, 1.25) };
  }

  /** Your own player while he isn't on the pitch: from the touchline, close, wherever he sits or warms up. */
  benchShot() {
    const p = this.heroId != null && this.cast.whereIs(this.heroId);
    if (!p) return null;
    const tall = clamp(1.3 / (this.e.aspect || 1.6), 0.8, 1.5), sit = p.go === "sit", side = (p.x < 0 ? 1 : -1) * (sit ? 1.15 : 2.4) + Math.sin(this.cast.time * 0.16) * 0.7;
    const back = (sit ? 3.7 : 6.4) * tall;
    return { eye: [p.x + side, sit ? 1.42 : 1.7, p.z - back], at: [p.x + (sit ? side * 0.12 : 0), sit ? 1.2 : 0.95, p.z], fov: 0.62 };
  }

  /**
   * Through your own player's eyes, wherever he is: his head, and what he's
   * looking at. He follows the ball as people do, his head a moment behind it;
   * with it at his feet he looks up the way he's facing.
   */
  eyesShot(dt = 0) {
    const p = this.heroId != null && this.cast.whereIs(this.heroId);
    if (!p) return (this.gaze = null);
    const m = p.f.m, at0 = (r) => m[24 + r * 4] * 0 + m[24 + r * 4 + 1] * 1.688 + m[24 + r * 4 + 2] * 0.12 + m[24 + r * 4 + 3];
    const b = this.cast.ball, head = [at0(0) - p.x, at0(1), at0(2) - p.z], g = this.gaze && !this.cut ? this.gaze : null;
    const off = g ? g.off.map((v, i) => v + (head[i] - v) * (1 - Math.exp(-dt * 9))) : head;
    const eye = [p.x + off[0], Math.max(0.35, off[1]), p.z + off[2]];
    const dx = b.x - eye[0], dz = b.z - eye[2], d = Math.hypot(dx, dz), own = d < 1.7 && p.v > 0.3 && !p.sits;
    let yaw = own || d < 0.35 ? p.yaw : Math.atan2(dx, dz), pitch = own ? -0.2 : clamp(Math.atan2(b.y - eye[1], Math.max(d, 2.4)), -0.5, 0.45);
    if (!own && d > 16) pitch = Math.max(pitch, -0.1) + 0.015;
    if (g) {
      const q = 1 - Math.exp(-dt * (own ? 4.5 : 6)), t = yaw - g.yaw;
      yaw = g.yaw + Math.atan2(Math.sin(t), Math.cos(t)) * q;
      pitch = g.pitch + (pitch - g.pitch) * q;
    }
    this.gaze = { yaw, pitch, off };
    const c = Math.cos(pitch) * 8;
    return { eye, at: [eye[0] + Math.sin(yaw) * c, eye[1] + Math.sin(pitch) * 8, eye[2] + Math.cos(yaw) * c], fov: (this.e.aspect || 1.6) < 1 ? 0.82 : 0.92, now: true };
  }

  /** The picture's half width for a half height of 1, at the angle `fov` stands for (engine.js camera). */
  widthOf() {
    const a = this.e.aspect || 1.6;
    return a < 1 ? a / Math.max(0.62, a) : a;
  }
  /** Looking from eye to at: how wide the angle must be to have all these places in the picture too ([x, y, z]), between two limits. */
  fit(eye, at, places, least, most) {
    const f = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], n = Math.hypot(...f) || 1, F = f.map((v) => v / n), k = Math.hypot(F[0], F[2]) || 1e-6, R = [-F[2] / k, 0, F[0] / k], U = [-F[1] * F[0] / k, k, -F[1] * F[2] / k];
    let t = Math.tan(least / 2);
    places.forEach((p) => {
      const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], z = d[0] * F[0] + d[1] * F[1] + d[2] * F[2];
      if (z < 1) return;
      t = Math.max(t, (Math.abs(d[0] * R[0] + d[2] * R[2]) / z / this.widthOf()) * 1.1, (Math.abs(d[0] * U[0] + d[1] * U[1] + d[2] * U[2]) / z) * 1.1);
    });
    return Math.min(most, 2 * Math.atan(t));
  }

  /** Where the camera wants to be. lock: whoever is kept in the middle of the picture, to the inch (frame). */
  shot() {
    const onHim = this.camera === "bench" ? this.benchShot() : this.camera === "eyes" ? this.eyesShot(this.dt) : null;
    if (onHim) return onHim;
    if (this.focus) return this.playShot(this.focus);
    // Your own player in the match: he's the middle of the picture, and it opens up to have the ball in it
    // (unless you'd rather have it follow the ball, as for anybody else)
    const me = this.heroId != null && this.track !== "ball" && this.cast.whereIs(this.heroId), mid = me && !me.mate && !me.sits ? me : null;
    const b = this.cast.ball, f = mid ? [mid.x, 0, mid.z] : this.follow, sp = this.spec, wide = clamp((this.e.aspect || 1.6) / 1.6, 0.75, 1.6);
    const on = (s, most = 0.95) => {
      if (!mid) return s;
      const at = [mid.x, 0.95, mid.z];
      return { eye: s.eye, at, fov: this.fit(s.eye, at, [[b.x, b.y, b.z]], s.fov, most), lock: mid, slow: true };
    };
    if (Math.abs(b.x) > 7) this.end = Math.abs(this.end) < 1 || Math.sign(b.x) !== this.end ? (Math.abs(b.x) > (this.camera === "goal" ? 14 : 7) ? Math.sign(b.x) : this.end) : this.end;
    if (this.camera === "stands") {
      const eye = seatAt(sp, this.seat), d = Math.hypot(f[0] - eye[0], f[2] - eye[2]);
      return on({ eye, at: [f[0], 0.6, f[2]], fov: clamp(1.15 - d * 0.0085, 0.36, 0.9) }, 1.05);
    }
    if (this.camera === "goal") {
      const s = this.end;
      return on({ eye: [s * (52.5 + 12.5), 7.6 + 1.5 / wide, f[2] * 0.22], at: [f[0] * 0.45 + s * 8, 0, f[2] * 0.55], fov: mid ? 0.6 : 0.74 }, 1.1);
    }
    if (this.camera === "free") {
      const q = this.free, c = Math.cos(q.el) * q.dist, k = mid ? 1 : 0.8, z = mid ? 1 : 0.6;
      return { eye: [f[0] * k + Math.sin(q.az) * c, Math.max(1.2, 1 + Math.sin(q.el) * q.dist), f[2] * z + Math.cos(q.az) * c], at: [f[0] * k, 1, f[2] * z], fov: 0.66 };
    }
    if (this.camera === "broadcast") return on({ eye: [f[0] * 0.72, 17.5, 34 + 30], at: [f[0] * 0.97, 0.4, f[2] * 0.74 + 1], fov: 0.42 / Math.min(1.12, wide) });
    // The one it starts with: as close as a match is shown on television, closer still round the boxes,
    // and it opens up rather than lose the ball
    const deep = clamp((Math.abs(f[0]) - 18) / 22, 0, 1), eye = [f[0] * 0.55, 25 - deep * 3, 34 + 42], at = [f[0] * 0.86, 0, f[2] * 0.52 + 2.5];
    const s = { eye, at, fov: (0.385 - deep * 0.045) / Math.min(1.25, wide) };
    return mid ? on(s) : { ...s, fov: this.fit(eye, at, [[b.x, b.y, b.z]], s.fov, 0.56), slow: true };
  }

  /**
   * The cameras of a chance you play yourself (engine/arcade.js; the hero's
   * side always attacks towards x = +52.5). He's always the middle of the
   * picture; it opens up for the ball, and for the goal once he's near it:
   *   play    from the side and close
   *   behind  from behind him, looking up the pitch
   *   keeper  from behind his own goal, looking out
   *   dead    behind a dead ball and its taker, looking where it's going
   *   yard    from up high behind him: the whole circle of a drill
   */
  playShot(foc0) {
    if (foc0.ball) return this.ballShot(foc0.ball);
    this.ballEye = null;
    // Whichever end he attacks, it's filmed as if it were x = +52.5: turned half round before, and back again after
    const s0 = foc0.dir < 0 ? -1 : 1, him = this.cast.whereIs(foc0.id), hx = s0 * (him ? him.x : foc0.hero ? foc0.hero.x - 52.5 : 0), hz = s0 * (him ? him.z : foc0.hero ? foc0.hero.y - 34 : 0);
    const turned = (p) => (p ? [s0 * (p.x - 52.5), s0 * (p.y - 34)] : null), spot = turned(foc0.spot), middle = turned(foc0.middle), b = this.cast.ball, ball = [s0 * b.x, b.y, s0 * b.z];
    const a = this.e.aspect || 1.6, tall = clamp(1.25 / a, 0, 2), wide = this.widthOf(); // tall > 1: an upright picture
    // Pinched nearer or further away: along the line it looks, the angle stays
    const back = 1 / Math.max(["keeper", "dead"].includes(this.camera) ? 0.72 : 0.5, foc0.zoom || 1);
    const out = (eye1, at, fov, lock = [hx, hz], eye = back === 1 ? eye1 : at.map((v, i) => v + (eye1[i] - v) * back)) => ({ eye: [s0 * eye[0], eye[1], s0 * eye[2]], at: [s0 * at[0], at[1], s0 * at[2]], fov, lock: { x: s0 * lock[0], z: s0 * lock[1] } });
    if (this.camera === "dead" && spot) {
      // (he and the ball he's standing over, with the goal, or the box at a corner, over his head)
      const [sx, sz] = spot, corner = foc0.corner, near = Math.hypot(hx - sx, hz - sz) < 4, mx = near ? (hx + sx) / 2 : hx, mz = near ? (hz + sz) / 2 : hz;
      const tx = corner ? 45.5 : 52.5, tz = corner ? 0 : sz * 0.12, d = Math.hypot(tx - sx, tz - sz) || 1, ux = (tx - sx) / d, uz = (tz - sz) / d;
      const off = corner ? 10 : d < 13 ? 7.4 : 8.6, up = corner ? 7.4 : d < 13 ? 3.3 : 3.9;
      return out([mx - ux * off, up, mz - uz * off], [mx, 0.95, mz], corner ? 0.92 : 0.8, [mx, mz]);
    }
    // (low enough to have his head under the crossbar, and who's coming over it)
    if (this.camera === "keeper") return out([Math.min(-52.5 - 6.4 - tall * 1.2, hx - 8.6), 4.5, hz], [hx, 0.95, hz], 0.9);
    if (this.camera === "yard") {
      // Far enough off for everybody in the circle, wherever in it he is
      const need = Math.max((Math.abs((middle?.[1] ?? hz) - hz) + 10.6) / (12 * wide), (Math.abs((middle?.[0] ?? hx) - hx) + 12) / (17 / Math.min(1, wide))), k = clamp(need, 0.72, 1.75);
      return out([hx - 27 * k, 26 * k, hz], [hx, 0.6, hz], 0.62);
    }
    const goal = 52.5 - hx < 27 ? [[52.5, 1, -3], [52.5, 1, 3]] : [], from = (eye, least, most) => out(eye, [hx, 0.95, hz], this.fit(eye, [hx, 0.95, hz], [ball, ...goal], least, most));
    if (this.camera === "behind") return from([hx - 13.8 - tall * 3.3, 9 + tall * 3.2, hz], tall > 1 ? 0.66 : 0.76, 1.0);
    return from([hx, 13 + tall * 3, hz + 24 + tall * 3], 0.54, 0.95);
  }

  /**
   * From right behind the ball, low over the grass, the way it's going to go
   * (q: { x, y the way on the pitch, fly: it has been struck }). Once it's on
   * its way the camera lifts a little and watches it go.
   */
  ballShot(q) {
    const b = this.cast.ball, tall = (this.e.aspect || 1.6) < 1;
    if (q.fly && this.ballEye) {
      const e = this.ballEye, eye = [e[0] - q.x * 1.6, e[1] + 0.75, e[2] - q.y * 1.6], d = Math.hypot(b.x - eye[0], b.z - eye[2]);
      return { eye, at: [b.x, Math.max(0.5, b.y * 0.7), b.z], fov: clamp(0.72 - d * 0.009, 0.46, 0.7) };
    }
    const back = tall ? 1.15 : 0.95, eye = [b.x - q.x * back, b.y + (tall ? 0.42 : 0.26), b.z - q.y * back], dip = tall ? 0.2 : 0.12;
    this.ballEye = eye;
    return { eye, at: [eye[0] + q.x * 10, eye[1] - dip * 10, eye[2] + q.y * 10], fov: 0.61 };
  }
  /** The ball as it's drawn, on a w × h picture: { x, y, r }, or null. */
  ballOn(w, h) {
    const b = this.cast.ball, r = this.e.right || [1, 0, 0], c = this.project(b.x, b.y, b.z, w, h), s = this.project(b.x + r[0] * 0.115, b.y + r[1] * 0.115, b.z + r[2] * 0.115, w, h);
    return c && s ? { x: c[0], y: c[1], r: Math.hypot(s[0] - c[0], s[1] - c[1]) } : null;
  }

  /** Where a point of the world is on a w × h picture ([x, y], or null when it's behind the camera). */
  project(x, y, z, w, h) {
    const m = this.e.vp;
    if (!m) return null;
    const c = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (c < 0.05) return null;
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / c + 1) * 0.5 * w, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / c) * 0.5 * h];
  }

  /**
   * Leave out a stand that would block the view, when the camera is in it or
   * behind it: across the middle of the picture, or its roof across the lower
   * half. One that's out stays out until it's clear by a good bit.
   */
  clearView(eye, at, fov = 0.5) {
    const hide = new Set(), sp = this.spec, was = this.e.hidden;
    if (this.camera !== "stands") {
      const high = {}, dy = eye[1] - at[1], run = Math.hypot(eye[0] - at[0], eye[2] - at[2]) || 1, low = Math.atan2(dy, run) + fov * 0.36;
      Object.values(sp.stands).forEach((S) => {
        const de = eye[0] * S.o[0] + eye[2] * S.o[1], da = at[0] * S.o[0] + at[2] * S.o[1];
        if (de < S.front - 1) return;
        const more = was?.has?.(`stand:${S.side}`) ? 1.5 : 0, out = Math.max(0, (de - da) / run); // (how square on it's seen)
        const y = (d) => lerp(eye[1], at[1], clamp((de - d) / Math.max(1, de - da), 0, 1));
        const y2 = (d) => (out > 0.3 && low < 1.4 ? eye[1] - ((de - d) / out) * Math.tan(low) : 99);
        const roof = S.cover ? S.eave + (S.style === "arch" || S.style === "cable" || S.style === "barrel" || S.style === "pitched" ? 5 : 3) : S.eave + 0.5;
        const inTheWay = [[S.front, 1.4], [S.front + S.dB * 0.5, S.cover ? S.eave + 2 : S.top * 0.6 + 1], [S.front + S.dB, S.eave + (S.cover ? 4 : 0.5)]].some(([d, h]) => d <= de + 2 && y(d) < h + more);
        const roofInTheWay = S.cover && [S.front + Math.max(0, S.r0), S.front + S.dB].some((d) => d <= de + 2 && y2(d) < roof + more);
        if (inTheWay || roofInTheWay) high[S.side] = true;
      });
      Object.keys(high).forEach((k) => hide.add(`stand:${k}`));
      Object.keys(sp.corners).forEach((ck) => {
        const [a, b] = CORNER_OF[ck];
        const near = Math.hypot(eye[0] - (ck[1] === "w" ? -1 : 1) * 66, eye[2] - (ck[0] === "n" ? -1 : 1) * 47) < 34;
        if ((high[a] && high[b]) || ((high[a] || high[b]) && near)) hide.add(`corner:${ck}`);
      });
    }
    this.e.hidden = hide;
  }

  /**
   * One frame. S: engine/playback.js refs · dt: seconds · pace: speed of play (0 paused) · carrier: { id, name }
   * win: { x, y (from the bottom left), full: [w, h] } when the picture is only part of the canvas
   */
  frame(S, dt, pace, w, h, carrier, win = null) {
    const e = this.e;
    this.dt = dt;
    const more = e.pump(this.ready ? 8 : 24);
    if (!more) this.ready = true;
    this.cast.step(S, dt, pace);
    // A chance being played (S.focusRef: { hero, spot, corner }): the camera minds the hero as well as the ball
    const foc = (this.focus = PLAY_CAMS.has(this.camera) ? S.focusRef?.current || null : null), b = this.cast.ball, eyes = this.camera === "eyes";
    this.marks.list = (foc && !foc.ball && foc.marks) || [];
    if (this.cast.props) this.cast.props.cones = foc?.cones || [];
    // Nobody runs through a dead ball's camera, and at a corner the linesman doesn't stand in front of the taker
    this.cast.room = foc?.ball ? 1.5 : this.camera === "dead" && foc ? (foc.corner ? 9 : 2.6) : 0;
    this.cast.keep = foc?.id ?? null;
    // On your own player on the bench: whatever is being filmed on the pitch, it stays on him
    this.cast.still = this.camera === "bench" || (eyes && this.heroId != null && !!this.cast.whereIs(this.heroId));
    if (this.cast.still) Object.assign(this.cast, { room: eyes ? 0.75 : 2.3, keep: this.heroId ?? null });
    // (he's standing over it, where the camera is; and nobody sees himself)
    this.cast.unseen = foc?.ball ? foc.id : eyes && this.cast.still ? this.heroId : null;
    const f = this.follow;
    const far = (Math.hypot(b.x - f[0], b.z - f[2]) > 45 && !foc) || this.cut || !this.cam;
    const k = far ? 1 : 1 - Math.exp(-dt * (foc ? 4.4 : this.camera === "stands" ? 3.2 : 2.6) * Math.max(1, Math.min(2.4, pace || 1)));
    f[0] += (clamp(b.x, -54, 54) - f[0]) * k;
    f[2] += (clamp(b.z, -36, 36) - f[2]) * k;
    // The fans who have seen enough leave a few at a time (quicker when the match is played quicker)
    [this.away.home, this.away.away].forEach((v, i) => {
      const g = e.gone[i], r = dt * 0.035 * Math.max(1, Math.min(3, pace || 1));
      e.gone[i] = g + clamp(v - g, -r * 4, r);
    });
    const st = S.stageRef?.current, film = st?.shot && !this.cast.still ? this.sceneShot(st) : null, s = film || this.shot();
    const on = film ? `${st.kind}${st.shot.n}` : null;
    if (on !== this.filming) {
      // Into the first shot (and back out of the last) in one move; between two, a cut
      const eased = !on || !this.filming || st.shot.ease;
      const jump = this.cam && Math.hypot(this.cam.at[0] - s.at[0], this.cam.at[2] - s.at[2]) > 70;
      this.swing = eased && this.cam && !jump && (on || this.filming) && st?.kind !== "walkout" && st?.kind !== "trophy" ? { from: this.cam, t: 0 } : null;
      if (!eased || jump || (!this.swing && on)) this.cut = true;
      if (on && !this.filming) this.star = null;
      this.filming = on;
    }
    if (this.swing) {
      this.swing.t += dt / 0.85;
      const q = Math.min(1, this.swing.t), z = q * q * (3 - 2 * q), c = this.swing.from, go = (a, b) => a.map((v, i) => lerp(v, b[i], z));
      this.cam = { eye: go(c.eye, s.eye), at: go(c.at, s.at), fov: lerp(c.fov, s.fov, z) };
      if (q >= 1) this.swing = null;
    } else if (film) {
      this.cam = { eye: s.eye.slice(), at: s.at.slice(), fov: s.fov };
    } else if (far || s.now || this.camera === "free") this.cam = { eye: s.eye, at: s.at, fov: s.fov };
    else {
      const c = this.cam, was = this.locked;
      // It goes with him, step for step; only where it's filmed from takes its time
      if (s.lock && was) [c.eye, c.at].forEach((v) => ((v[0] += s.lock.x - was.x), (v[2] += s.lock.z - was.z)));
      const q = 1 - Math.exp(-dt * (foc?.ball ? 11 : foc ? 6 : 5)), z = s.lock || s.slow ? 1 - Math.exp(-dt * (s.slow ? (s.lock ? 1.6 : 2.6) : 3)) : q;
      c.eye = c.eye.map((v, i) => v + (s.eye[i] - v) * q);
      c.at = c.at.map((v, i) => v + (s.at[i] - v) * q);
      c.fov += (s.fov - c.fov) * z;
    }
    this.locked = !film && s.lock ? { x: s.lock.x, z: s.lock.z } : null;
    this.cut = false;
    // Two fingers on a match you watch: nearer or further, by the angle (the free camera and a chance of your own move instead)
    const near = film || foc || this.camera === "free" ? 1 : this.near || 1;
    const seen = near === 1 ? this.cam : { ...this.cam, fov: clamp(2 * Math.atan(Math.tan(this.cam.fov / 2) / near), 0.08, 1.35) };
    this.clearView(seen.eye, seen.at, seen.fov);
    e.view = seen;
    e.height = h;
    // Sharp shadows where the camera is looking
    const span = Math.hypot(this.cam.eye[0] - this.cam.at[0], this.cam.eye[1], this.cam.eye[2] - this.cam.at[2]);
    this.cast.reach = clamp(span * seen.fov * 0.75, 16, e.low ? 40 : 56);
    this.cast.focusAt = [clamp(this.cam.at[0], -50, 50), 0, clamp(this.cam.at[2], -32, 32)];
    const p = carrier && this.cast.people.get(carrier.id);
    e.labels.list = p && !st && carrier.name && !foc && Math.hypot(p.x - b.x, p.z - b.z) < 6 ? [{ p: [p.x, 2.0 * p.look.size, p.z], text: carrier.name, size: 6.5 }] : [];
    // His team-mates' names, while he looks for one of them
    if (foc && !foc.ball) (foc.names || []).forEach((n) => {
      const q = this.cast.whereIs(n.id);
      if (q) e.labels.list.push({ p: [q.x, 1.98 * q.look.size, q.z], text: n.name, size: 5.4, back: [0.03, 0.04, 0.06, 0.4] });
    });
    // The star over your own player's head (player career), wherever he is
    const hero = this.heroId != null && this.cast.whereIs(this.heroId); // (on the bench too)
    // (not over the taker of a dead ball, who stands right in front of the camera)
    if (hero && !foc?.ball && this.camera !== "dead" && !(eyes && this.cast.still)) e.labels.list.push({ p: [hero.x, hero.mate || hero.sits ? this.cast.headOf(hero) + 0.2 : (hero.y || 0) + (e.labels.list.length && carrier?.id === this.heroId ? 2.75 : 2.15) * hero.look.size, hero.z], star: true, size: this.starSize || 7 });
    e.render(w, h, dt, win?.x || 0, win?.y || 0, win?.full || null);
    return this.ready;
  }
  destroy() {
    this.e.destroy();
  }
}
