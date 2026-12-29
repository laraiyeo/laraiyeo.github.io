/**
 * lifeView.js — his neighbourhood on the main game's 3D engine
 * (world3d/engine.js), in four ways:
 *
 *   map     from above, like the club ground: drag, pinch, twist, day and night
 *   walk    behind his shoulder, on foot
 *   drive   behind one of his cars
 *   inside  in his own home
 *
 * It owns where he is and what's near enough to use (`near`); what using it
 * does is up to the screen (LifeWorld.js). No React in here.
 */
import { World3D } from "../world3d/engine";
import { Geo, rnd } from "../world3d/geo";
import { Meadow } from "../world3d/grass";
import { Labels } from "../world3d/labels";
import { place } from "../world3d/mat";
import { Program } from "../world3d/program";
import { FLAT_FS, FLAT_VS } from "../world3d/shaders";
import { car, CAR_PAINT } from "../world3d/kit";
import { jointsOf, POSES } from "../world3d/figure";
import { Flow, stride } from "../world3d/rig";
import { along, makePath } from "../world3d/traffic";
import { bodyLook } from "../world3d/cast";
import { CAR, CLOTHES, PLACE } from "../../playercareer/lifeData";
import { BUILDINGS, baysOf, carPosts, doorsOf, gardenOf, gardenSolids, groundY, insideSolids, lanes, PADDOCK, planOf, siteOf, STANDING, strolls, townSolids } from "../../playercareer/lifeTown";
import { crosses, drive, driver, freeNear, nearest, sight, Solids, stepOut, turn, walk, walker } from "../../playercareer/lifeWalk";
import { M } from "../world3d/materials";
import { atWheel, onBike, PEDAL } from "./seated";
import { carModel, wheelMesh, wheelRadius, wheelSpots } from "./carModels";
import { Dressed, dressOf } from "./dressed";
import { homePart, petModel, toysPart } from "./homes";
import { pieceModel } from "./pieces";
import { insideParts, world } from "./rooms";
import { townParts } from "./townBuild";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
const smooth = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
export const MAP_START = { x: -4, z: -22, dist: 236, az: 1.18, el: 0.72 };
const FOV = 0.62, HEAD = 1.48;

/** The engine, with its floodlights turned into a soft light over the whole town. */
class LifeEngine extends World3D {
  common(p) {
    super.common(p);
    return p.v4("uBowl", this.bowl[0], this.bowl[1], this.townLight ?? 0.5, this.skinGlow);
  }
}

// ── Everybody and everything that moves ──────────────────────────────────────
const wardrobe = (seed) => {
  const all = (slot) => CLOTHES.filter((c) => c.slot === slot && c.price < 2700 && !c.good), out = {}, take = (slot, k) => { const l = all(slot), c = l[Math.floor(rnd(seed, k, 5) * l.length)]; out[slot] = { item: c.id, dye: c.dyes[Math.floor(rnd(seed, k, 6) * c.dyes.length)] }; };
  take("top", 1); take("legs", 2); take("shoes", 3);
  if (rnd(seed, 4) > 0.45) take("coat", 4);
  if (rnd(seed, 5) > 0.75) take("hat", 5);
  if (rnd(seed, 6) > 0.7) take("bag", 6);
  if (rnd(seed, 7) > 0.8) take("eyes", 7);
  return out;
};
const ROLE = {
  coach: { top: { item: "tracktop", dye: "black" }, legs: { item: "joggers", dye: "black" }, shoes: { item: "trainers", dye: "white" }, hat: { item: "cap", dye: "black" } },
  dealer: { top: { item: "shirt", dye: "white" }, coat: { item: "suitjk", dye: "navy" }, legs: { item: "suittr", dye: "navy" }, shoes: { item: "loafers", dye: "brown" } },
  barista: { top: { item: "tee", dye: "black" }, legs: { item: "chinos", dye: "sand" }, shoes: { item: "canvas", dye: "black" } },
  neighbour: { top: { item: "jumper", dye: "mustard" }, legs: { item: "cords", dye: "brown" }, shoes: { item: "loafers", dye: "brown" }, hat: { item: "flat", dye: "grey" } },
  reporter: { top: { item: "breton", dye: "navy" }, coat: { item: "raincoat", dye: "mustard" }, legs: { item: "jeans", dye: "black" }, shoes: { item: "boots2", dye: "black" }, bag: { item: "sling", dye: "brown" } },
  kid: { top: { item: "tee", dye: "white" }, legs: { item: "shorts", dye: "navy" }, shoes: { item: "canvas", dye: "red" }, neck: { item: "scarf", dye: "red" } },
  mate: { top: { item: "hoodie", dye: "charcoal" }, legs: { item: "shorts", dye: "black" }, shoes: { item: "trainers", dye: "black" }, bag: { item: "holdall", dye: "black" } },
  joan: { top: { item: "jumper", dye: "teal" }, legs: { item: "cords", dye: "brown" }, shoes: { item: "loafers", dye: "wine" }, eyes: { item: "rounds", dye: "gold" } },
};
const HAIRS = { joan: "bun", reporter: "long", kid: "ponytail", coach: "ponytail", neighbour: "buzz" };

class Actors {
  constructor(view) {
    this.v = view;
    const e = (this.e = view.e);
    this.fig = new Dressed(e);
    this.reach = 30;
    this.at = [0, 0, 0];
    this.models = new Map();
    this.things = []; // [buffer, matrix, x, z]
    const n = e.low ? 10 : 16;
    const paths = lanes().map((p) => makePath(p, true, 7)), S = strolls().map((s) => makePath(s.points, s.closed, 1.2));
    this.cars = Array.from({ length: e.low ? 8 : 12 }, (_, i) => ({ path: paths[i % 4], d: (paths[i % 4].len * (i + 0.5 * rnd(i, 3))) / (e.low ? 8 : 12) * 1.37, v: 0, top: 7 + rnd(i, 4) * 3, model: `t${i % 8}`, wait: 0, i }));
    this.walkers = Array.from({ length: n }, (_, i) => { const look = bodyLook(`stroll${i}`, null), path = S[i % S.length]; return { path, d: rnd(i, 5) * path.len, dir: rnd(i, 7) > 0.5 ? 1 : -1, speed: 1 + rnd(i, 6) * 0.5, side: (rnd(i, 8) - 0.5) * 1, look, dress: dressOf(wardrobe(i + 3), look), ph: rnd(i, 9), v: 1, x: 0, z: 0, yaw: 0 }; });
    this.people = [];
    this.time = 0;
  }
  /** A mesh kept by name. */
  model(key, build) {
    let m = this.models.get(key);
    if (!m) {
      const g = new Geo(4096), c = new Geo(64);
      g.see = c;
      build(g);
      this.models.set(key, (m = this.e.buffer(g)));
    }
    return m;
  }
  street(k) {
    const i = Number(k.slice(1));
    return this.model(k, (g) => car(g, 0, 0, 0, CAR_PAINT[i], i % 4 === 3 ? 2 : i % 2, 0, true));
  }
  focus() { return this.at; }
  /** What gets in the way of walking and driving: cars, people. */
  loose(skip) {
    const out = [], v = this.v;
    if (v.mode === "inside") return v.pets.filter((p) => p.x != null).map((p) => ({ x: p.x, z: p.z, r: 0.18, h: 0.6 }));
    this.cars.forEach((c) => c.x != null && carPosts(c.x, c.z, c.yaw).forEach((p) => out.push(p)));
    v.mine.forEach((c) => c.id !== skip && (c.id === "bike" ? out.push({ x: c.x, z: c.z, r: 0.4, h: 1 }) : carPosts(c.x, c.z, c.yaw, 0.95, wheelSpots(c.id)[0][1] * 0.82).forEach((p) => out.push(p))));
    this.people.forEach((p) => out.push({ x: p.x, z: p.z, r: 0.32, h: 1.8 }));
    this.walkers.forEach((p) => out.push({ x: p.x, z: p.z, r: 0.28, h: 1.8 }));
    return out;
  }
  step(dt) {
    const v = this.v, e = this.e, eye = e.eye || [0, 50, 0], me = v.mode === "drive" ? v.wheel : v.mode === "walk" ? v.me : null, inside = v.mode === "inside";
    this.time += dt;
    const t = this.time;
    this.things = [];
    this.fig.list = [];
    const put = (m, x, y, z, yaw) => m && this.things.push([m, place(x, y, z, yaw), x, z]);
    const body = (o, pose, y, x = o.x, z = o.z, yaw = o.yaw) => { const d = Math.hypot(x - eye[0], (eye[1] || 0) - 1, z - eye[2]); if (d < (e.low ? 120 : 200)) this.fig.list.push({ m: Float32Array.from(jointsOf(typeof pose === "function" ? pose() : pose, x, y, z, yaw, o.look.size, o.look.wide)), dress: o.dress, far: d > (e.low ? 9 : 16), hide: o.hide }); };
    // Standing, walking or running (more: what goes on top of it), one flowing into the next. His feet cover the ground he does.
    const go = (o, v, s, still = "idle", more = null) => {
      const g = stride(v, 0, o.gait ?? s, t, s, still);
      o.gait = ((o.gait ?? s) + (v * dt) / (g.stride * (o.look?.size || 1))) % 60;
      return (o.flow ||= new Flow()).step(more ? { ...g, ...more } : g, still, dt, 0.11);
    };
    if (!inside) {
      const cs = this.cars;
      cs.forEach((c) => {
        const here = along(c.path, c.d), fx = Math.sin(here.yaw), fz = Math.cos(here.yaw), blocks = (x, z, far, wide) => { const dx = x - here.x, dz = z - here.z, f = dx * fx + dz * fz; return f > 0.5 && f < far && Math.abs(dx * fz - dz * fx) < wide; };
        let stop = false;
        if (me && blocks(me.x, me.z, v.mode === "drive" ? 9 : 7.5, 1.9)) stop = true;
        if (v.mode === "walk" || v.mode === "drive") v.mine.forEach((m) => { if (blocks(m.x, m.z, 8, 1.8)) stop = true; });
        if (c.wait < 3) cs.forEach((o) => { if (o !== c && o.x != null && blocks(o.x, o.z, 8, 1.6)) stop = true; });
        c.wait = stop ? c.wait + dt : c.v > 2 ? 0 : c.wait;
        const next = along(c.path, c.d + 6), bend = Math.abs(turn(here.yaw, next.yaw)), want = stop ? 0 : c.top * (1 - Math.min(0.55, bend * 0.8));
        c.v += clamp(want - c.v, -dt * 9, dt * 3.4);
        c.d += c.v * dt;
        Object.assign(c, along(c.path, c.d));
        if (Math.hypot(c.x - eye[0], c.z - eye[2]) > 2.9) put(this.street(c.model), c.x, groundY(c.x, c.z), c.z, c.yaw);
      });
      v.mine.forEach((c) => put(this.model(`c:${c.id}:${c.paint}`, (g) => carModel(g, c.id, c.paint)), c.x, groundY(c.x, c.z), c.z, c.yaw));
      this.walkers.forEach((w) => {
        const p = along(w.path, w.d), yaw = p.yaw + (w.dir < 0 ? Math.PI : 0), x = p.x + Math.cos(p.yaw) * w.side, z = p.z - Math.sin(p.yaw) * w.side;
        const shy = me && Math.hypot(me.x - x, me.z - z) < (v.mode === "drive" ? 3.4 : 1.3) && Math.sin(yaw) * (me.x - x) + Math.cos(yaw) * (me.z - z) > -0.2;
        w.v += clamp((shy ? 0 : w.speed) - w.v, -dt * 5, dt * 2);
        w.d += w.v * w.dir * dt;
        if (!w.path.closed0 && (w.d > w.path.len - 0.5 || w.d < 0.5) && Math.hypot(w.path.P[0][0] - w.path.P[w.path.P.length - 1][0], w.path.P[0][1] - w.path.P[w.path.P.length - 1][1]) > 1) { w.dir *= -1; w.d = clamp(w.d, 0.6, w.path.len - 0.6); }
        w.yaw += clamp(turn(w.yaw, yaw), -dt * 4, dt * 4);
        w.x = x; w.z = z;
        body(w, () => go(w, w.v, w.ph), 0);
      });
    }
    // People to talk to: they look at him when he's near
    this.people.forEach((p) => {
      if (!!p.inside !== inside) return;
      const near = v.me && (inside || v.mode === "walk") && Math.hypot(v.me.x - p.x, v.me.z - p.z) < 3.2, want = near ? Math.atan2(v.me.x - p.x, v.me.z - p.z) : p.face;
      p.yaw += clamp(turn(p.yaw, want), -dt * 3, dt * 3);
            // (his feet follow a little later: his eyes are there at once)
      p.eyes = p.eyes || [0, 0];
      p.eyes[0] += ((near ? clamp(turn(p.yaw, want), -1.1, 1.1) : 0) - p.eyes[0]) * (1 - Math.exp(-dt * 6));
      body(p, () => go(p, 0, p.ph * 9, v.talking === p.id ? "talk" : p.ph > 0.6 && !near ? "folded" : "idle", { look: p.eyes }), 0);
    });
    v.pets.forEach((p) => p.x != null && !!p.inside === inside && put(this.model(`pet:${p.id}`, (g) => petModel(g, p.id)), p.x, 0, p.z, p.yaw));
    // Himself
    const L = v.self;
    if (L && v.mode === "drive") {
      const c = v.wheel, y = groundY(c.x, c.z), id = c.car.id, r = wheelRadius(id), body3 = place(c.x, y, c.z, c.yaw), roll = c.roll * (c.car.bike ? 3.4 : -1);
      if (Math.abs(roll) > 0.002) { const cs = Math.cos(roll), sn = Math.sin(roll), a = [...body3]; for (let i = 0; i < 3; i++) { body3[i] = a[i] * cs + a[4 + i] * sn; body3[4 + i] = a[4 + i] * cs - a[i] * sn; } }
      this.things.push([this.model(`d:${id}:${c.paint}`, (g) => carModel(g, id, c.paint, { wheels: false, pedals: false })), body3, c.x, c.z]);
      const wheel = this.model(`w:${id}`, (g) => wheelMesh(g, id));
      wheelSpots(id).forEach(([x, z, front]) => {
        const X = c.x + Math.cos(c.yaw) * x + Math.sin(c.yaw) * z, Z = c.z - Math.sin(c.yaw) * x + Math.cos(c.yaw) * z, m = place(X, y + r, Z, c.yaw - (front ? c.steer * 0.45 : 0) + (x < 0 ? Math.PI : 0)), a = ((c.spin / r) % 6.28319) * (x < 0 ? -1 : 1), cs = Math.cos(a), sn = Math.sin(a), q = [...m];
        for (let i = 0; i < 3; i++) { m[4 + i] = q[4 + i] * cs + q[8 + i] * sn; m[8 + i] = q[8 + i] * cs - q[4 + i] * sn; }
        this.things.push([wheel, m, X, Z]);
      });
      const ride = (s, roll = 0) => { const X = s.dx - Math.sin(roll) * 0.96; body({ ...L, x: c.x + Math.cos(c.yaw) * X + Math.sin(c.yaw) * s.dz, z: c.z - Math.sin(c.yaw) * X + Math.cos(c.yaw) * s.dz, yaw: c.yaw }, s.pose, y + s.dy); };
      if (c.car.bike) {
        const ph = (c.spin * 1.1) % 6.28319, pedal = this.model("pedal", (g) => { g.use(M.PAINT, "#1B1E22"); g.box(-0.045, -0.01, -0.05, 0.045, 0.01, 0.05, { bottom: true }); });
        [1, -1].forEach((k) => {
          const a = ph + (k > 0 ? 0 : Math.PI), px = k * 0.12, py = PEDAL.y + Math.cos(a) * PEDAL.r, pz = PEDAL.z + Math.sin(a) * PEDAL.r, m = [...body3];
          for (let i = 0; i < 3; i++) m[12 + i] = body3[12 + i] + body3[i] * px + body3[4 + i] * py + body3[8 + i] * pz;
          this.things.push([pedal, m, c.x, c.z]);
        });
        ride(onBike(ph, roll * 0.9, L.look.size), roll);
      } else {
        // (behind glass he'd only show through the roof)
        if (c.car.open) ride(atWheel(id, clamp(c.steer, -1, 1), L.look.size));
      }
    } else if (L && v.mode !== "map") {
      const m = v.me, sp = m.pace || 0, tip = (m.tip ||= [0, 0]), q = 1 - Math.exp(-dt * 7);
      // He leans into a start and a bend, and back when he stops
      if (dt > 0) {
        tip[0] += (clamp((sp - (m.was ?? sp)) / dt, -6, 5) * 0.022 - tip[0]) * q;
        tip[1] += (clamp((turn(m.faced ?? m.yaw, m.yaw) / dt) * sp * 0.03, -0.16, 0.16) - tip[1]) * q;
      }
      m.was = sp; m.faced = m.yaw; m.look = L.look;
      body({ ...L, x: m.x, z: m.z, yaw: m.yaw, hide: v.tight }, go(m, sp, 2, "idle", { tip }), inside ? 0 : groundY(m.x, m.z));
    }
  }
  each(prog, only) {
    const gl = this.e.gl, c = this.at, R = this.reach + 6;
    this.things.forEach(([b, m, x, z]) => {
      if (!b || (only && (Math.abs(x - c[0]) > R || Math.abs(z - c[2]) > R))) return;
      prog.m4("uModel", m);
      gl.bindVertexArray(b.vao);
      gl.drawArrays(gl.TRIANGLES, 0, b.count);
    });
  }
  depth(vp) {
    const all = this.fig.list, c = this.at, R = this.reach + 2;
    this.fig.list = all.filter((f) => Math.abs(f.m[3] - c[0]) < R && Math.abs(f.m[11] - c[2]) < R);
    this.fig.depth(vp);
    this.fig.list = all;
    this.each(this.e.pDepth.use().m4("uVP", vp).f("uGrow", 1), true);
  }
  draw() {
    const e = this.e;
    this.fig.draw();
    const W = e.common(e.pWorld.use());
    e.surface(W);
    W.f("uAlpha", 1).f("uGrow", 1);
    this.each(W, false);
  }
  destroy() {
    this.fig.destroy();
    this.models.forEach((b) => this.e.free(b));
    this.models.clear();
  }
}

/** Light on the pavement under the street lamps, and the ring round what he can use. */
class Glow {
  constructor(e) {
    this.p = new Program(e.gl, FLAT_VS, FLAT_FS, e.low);
    this.sets = {};
  }
  put(e, name, v) {
    const gl = e.gl, s = (this.sets[name] = this.sets[name] || { vbo: gl.createBuffer() });
    if (!s.vao) s.vao = e.vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo); e.attr(0, 3, gl.FLOAT, false, 28, 0); e.attr(1, 4, gl.FLOAT, false, 28, 12); });
    s.count = v.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v.length ? v : 7), gl.DYNAMIC_DRAW);
  }
  draw(e) {
    const gl = e.gl, go = (n, a) => { const s = this.sets[n]; if (!s?.count || a < 0.01) return; this.p.use().m4("uVP", e.vp).f("uAlpha", a); gl.bindVertexArray(s.vao); gl.drawArrays(gl.TRIANGLES, 0, s.count); };
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-2, -4);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    go("pools", e.inRooms ? 0 : e.light.night);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    go("ring", 0.75 + 0.25 * Math.sin(e.time * 4));
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  destroy(e) {
    Object.values(this.sets).forEach((s) => e.free(s));
  }
}

/** Two bits of wall on one line, no more than `gap` apart. */
const inLine = (a, b, gap) => {
  const same = (p, q) => Math.abs(a[p + 0] + a[p + 1] - b[p + 0] - b[p + 1]) < 0.3 && Math.max(a[q + 0], b[q + 0]) - Math.min(a[q + 1], b[q + 1]) < gap;
  return a !== b && (same("z", "x") || same("x", "z"));
};
export class LifeView {
  constructor(gl, { low = false, soften = false, finer = 1 } = {}) {
    const e = (this.e = new LifeEngine(gl, { low, soften, finer }));
    e.labels = new Labels();
    if (!low) e.lawn = new Meadow(e); // grass on the lawns and verges
    e.overlay = this.glow = new Glow(e);
    e.bowl = [190, 170];
    e.turf = { a: [0.06, 0.09, 0.024], b: [0.072, 0.126, 0.034], mow: 0, wear: 0.2, sheen: 0 };
    this.mode = "map";
    this.cam = { ...MAP_START };
    this.goal = { ...MAP_START };
    this.tod = this.todGoal = 0;
    this.me = walker(0, 0, 0);
    this.look = 0; this.tilt = 0.2; this.lookOff = 0; this.idle = 9;
    this.mine = []; this.pets = []; this.house = [];
    this.near = null; this.talking = null; this.tight = false;
    this.ready = false;
    this.cd = 5; // the camera's distance from him now
    e.actors = this.act = new Actors(this);
    this.shut = true;
  }

  /**
   * o: { home, house (houseOf), honours, goods, cars: [{ id, paint: hex }],
   * outfit (wearing), look (bodyLook), people: [{ id, name, face }], team }
   */
  setWorld(o) {
    const was = this.o || {}, first = !this.o;
    this.o = o;
    this.self = { look: o.look, dress: dressOf(o.outfit, o.look) };
    this.house = o.house;
    const goods = o.goods.filter((g) => ["yacht", "horse", "jet"].includes(g)), garden = gardenOf(o.home), out = o.house.filter((s) => garden[s.key] && s.piece);
    if (first || was.home !== o.home || was.house !== o.house) {
      this.town = new Solids([...townSolids(o.home), ...gardenSolids(o.home, o.house), ...(goods.includes("horse") ? [{ x: (PADDOCK.x0 + PADDOCK.x1) / 2, z: 50, r: 1, h: 2 }] : [])]);
      this.rooms = new Solids(insideSolids(o.home, o.house));
      this.walls = planOf(o.home).walls;
    }
    this.outParts = [
      { id: "home", key: o.home, build: (b) => homePart(b, o.home) },
      { id: "garden", key: o.home + out.map((s) => s.piece).join(), build: (b) => out.forEach((s) => { const [x, z, yaw] = garden[s.key]; b.solid.at(x, 0.01, z, yaw, (g) => pieceModel(g, s.piece, { lamp: (p, q, r, k) => b.lamp(world([x, z, yaw], p, q, r), k * 0.6, "#FFB868") })); }) },
      { id: "toys", key: goods.join(), build: (b) => toysPart(b, goods) },
      ...townParts(o.team),
    ];
    this.doors = doorsOf(o.home);
    this.park();
    this.act.people = o.people.map((p) => {
      const base = bodyLook(p.face || `life-${p.id}`, null), L = { ...base, hairKind: HAIRS[p.id] || base.hairKind, beard: HAIRS[p.id] && p.id !== "neighbour" ? 0 : base.beard, size: p.id === "kid" ? 0.74 : p.id === "joan" ? 0.92 : base.size };
      if (p.id === "joan" || p.id === "neighbour") L.hair = [0.72, 0.72, 0.72];
      let at = STANDING[p.id];
      if (p.id === "joan") { const r = planOf(o.home).rooms.find((q) => q.type === "joan"); at = r && [r.cx + (r.side === "n" ? 1 : -1) * 0.9, r.cz + (r.side === "n" ? 1 : -1) * -0.55, r.yaw]; }
      const old = this.act.people.find((q) => q.id === p.id);
      return at && { id: p.id, name: p.name, inside: p.id === "joan", x: at[0], z: at[1], face: at[2], yaw: old?.yaw ?? at[2], flow: old?.flow, gait: old?.gait, eyes: old?.eyes, ph: rnd(p.id.length, p.id.charCodeAt(0)), look: L, dress: dressOf(ROLE[p.id] || wardrobe(p.id.length), L) };
    }).filter(Boolean);
    // The cat keeps to the house; the dog waits by the door (or indoors, when he is)
    const d = this.doors[0], S = planOf(o.home).start;
    this.pets = ["dog", "cat"].filter((p) => o.goods.includes(p)).map((id) => { const i = this.mode === "inside" || id === "cat", a = i ? freeNear(this.rooms, S[0] - (id === "cat" ? 2.6 : 1.3), S[1] + 0.6, 0.2, 4) : freeNear(this.town, d.x + 1.4, d.z + 0.2, 0.25, 4); return { id, inside: i, x: a[0], z: a[1], yaw: i ? Math.PI / 2 : d.yaw }; });
    this.lay();
  }
  /** His cars in their bays; the one he took and left somewhere stays there while he's out. */
  park() {
    const o = this.o, bays = baysOf(o.home), away = this.left;
    this.mine = o.cars.filter((c) => c.id !== "bike").slice(0, bays.length).map((c, i) => ({ ...c, x: bays[i][0], z: bays[i][1], yaw: bays[i][2] }));
    // The bike leans by the front door, and never costs a car its bay
    const bike = o.cars.find((c) => c.id === "bike"), d = this.doors[0];
    if (bike) { const [x, z] = freeNear(this.town, d.x - 2.4 * Math.cos(d.yaw), d.z, 0.7); this.mine.push({ ...bike, x, z, yaw: d.yaw + 1.2 }); }
    if (away) { const c = o.cars.find((q) => q.id === away.id); this.mine = this.mine.filter((q) => q.id !== away.id); if (c) this.mine.push({ ...c, ...away, paint: c.paint }); else this.left = null; }
    if (this.mode === "drive") { this.mine = this.mine.filter((c) => c.id !== this.wheel.car.id); this.wheel.paint = o.cars.find((c) => c.id === this.wheel.car.id)?.paint || this.wheel.paint; }
  }
  /** Which parts there are: the town always, the rooms once he has been in. */
  lay() {
    const o = this.o, sky = this.todGoal > 0.75 ? "night" : this.todGoal > 0.25 ? "dusk" : "day";
    this.inParts = this.wasIn ? insideParts(o.home, o.house, o.honours, sky) : [];
    const list = this.mode === "inside" ? [...this.inParts, ...this.outParts] : [...this.outParts, ...this.inParts];
    this.e.setParts(list);
    this.shut = true;
  }

  // ── Getting about ──────────────────────────────────────────────────────────
  toMap() {
    if (this.mode === "map") return;
    this.mode = "map";
    this.left = null;
    this.park();
    this.near = null;
    this.goal = { ...MAP_START };
    this.cam = { ...this.goal, dist: 90 };
    this.fresh();
  }
  /** Onto the street outside his door. */
  toStreet() {
    const d = this.doors[0], [x, z] = freeNear(this.town, d.x + 1.7 * Math.sin(d.yaw), d.z + 1.7 * Math.cos(d.yaw));
    this.mode = "walk";
    this.me = walker(x, z, d.yaw);
    this.look = d.yaw; this.tilt = 0.2;
    this.fresh();
  }
  /** In front of some place (from the map). */
  toPlace(id) {
    const d = this.doors.find((q) => q.id === id) || this.doors[0], [x, z] = freeNear(this.town, d.x + Math.sin(d.yaw) * 1.6, d.z + Math.cos(d.yaw) * 1.6);
    this.mode = "walk";
    this.me = walker(x, z, d.yaw + Math.PI);
    this.look = d.yaw + Math.PI; this.tilt = 0.16;
    this.fresh();
  }
  enter() {
    if (!this.wasIn) this.wasIn = true;
    const s = planOf(this.o.home).start, [x, z] = freeNear(this.rooms, s[0], s[1]);
    this.mode = "inside";
    this.me = walker(x, z, s[2]);
    this.look = s[2]; this.tilt = 0.72;
    this.lay();
    this.setWorld(this.o);
    this.fresh();
  }
  leave() {
    this.toStreet();
    this.setWorld(this.o);
  }
  getIn(id) {
    const c = this.mine.find((q) => q.id === id);
    if (!c) return;
    this.wheel = { ...driver(c.x, c.z, c.yaw, CAR[id]), paint: c.paint };
    this.mine = this.mine.filter((q) => q.id !== id);
    this.mode = "drive";
    this.look = c.yaw; this.lookOff = 0; this.tilt = 0.2;
    this.fresh();
  }
  getOut() {
    const w = this.wheel;
    this.left = { id: w.car.id, x: w.x, z: w.z, yaw: w.yaw };
    this.mode = "walk";
    this.park();
    this.town.loose = this.act.loose();
    const [x, z] = stepOut(w, this.town);
    this.me = walker(x, z, w.yaw);
    this.look = w.yaw; this.tilt = 0.2;
    this.fresh();
  }
  fresh() {
    this.cd = 2.4; this.idle = 9; this.near = null; this.talking = null; this.lightWas = null; this.e.dirty = true; this.shut = true; this.jump = true;
  }

  // ── Camera by hand ─────────────────────────────────────────────────────────
  setGoal(g, now = false) {
    const c = { ...this.goal, ...g };
    c.x = clamp(c.x, -120, 120); c.z = clamp(c.z, -120, 80); c.dist = clamp(c.dist, 34, 330); c.el = clamp(c.el, 0.22, 1.5);
    this.goal = c;
    if (now) this.cam = { ...c };
  }
  pan(dx, dy, h) {
    const g = this.goal, k = (2 * Math.tan((this.e.fovY || FOV) / 2) * g.dist) / Math.max(1, h), r = [Math.sin(g.az), -Math.cos(g.az)], f = [-Math.cos(g.az), -Math.sin(g.az)], v = dy / Math.max(0.35, Math.sin(g.el));
    this.setGoal({ x: g.x - r[0] * dx * k + f[0] * v * k, z: g.z - r[1] * dx * k + f[1] * v * k }, true);
  }
  zoom(f, now = true) { this.setGoal({ dist: this.goal.dist / f }, now); }
  turnMap(da, de = 0, now = true) { this.setGoal({ az: this.goal.az + da, el: this.goal.el + de }, now); }
  /** Looking round with a finger, in screen points. */
  lookBy(dx, dy) {
    this.idle = 0;
    if (this.mirror) { this.spin += dx * 0.012; return; }
    if (this.mode === "drive") this.lookOff = clamp(this.lookOff - dx * 0.006, -2.6, 2.6);
    else this.look -= dx * 0.006;
    this.tilt = clamp(this.tilt + dy * 0.0045, this.mode === "inside" ? 0.12 : -0.12, this.mode === "inside" ? 1.25 : 1.1);
  }
  setTime(t, now = false) {
    if (this.todGoal === t && !now) return;
    this.todGoal = t;
    if (now) this.tod = t;
    this.lightWas = null;
    if (this.o && this.wasIn) this.lay();
  }
  get moving() {
    const c = this.cam, g = this.goal;
    return this.mode !== "map" || this.tod !== this.todGoal || Math.abs(g.dist - c.dist) > 0.2 || Math.abs(g.az - c.az) > 0.001 || Math.abs(g.el - c.el) > 0.001 || Math.abs(g.x - c.x) + Math.abs(g.z - c.z) > 0.1;
  }
  /** The place under a point of the map (0..1 from the top left): its id, or null. */
  pick(fx, fy) {
    const e = this.e;
    if (!e.vp || this.mode !== "map") return null;
    let best = null, near = 0.075;
    this.doors.forEach((d) => {
      const b = BUILDINGS.find((q) => q.id === d.id), p = e.project(b ? b.x : d.id === "home" ? 0 : d.x, (b?.h || 4) + 3, b ? b.z : d.id === "home" ? 21 : d.z);
      if (!p) return;
      const q = Math.hypot(p[0] - fx, (p[1] - fy) / (e.aspect || 1));
      if (q < near) { near = q; best = d.id; }
    });
    if (best) return best;
    const { o, d } = e.ray(fx, fy);
    if (d[1] > -1e-4) return null;
    const x = o[0] - (d[0] * o[1]) / d[1], z = o[2] - (d[2] * o[1]) / d[1];
    const hit = BUILDINGS.find((b) => Math.abs(x - b.x) < b.w / 2 + 2 && Math.abs(z - b.z) < b.d / 2 + 3);
    if (hit) return hit.id;
    if (Math.abs(x) < 32 && z > 8 && z < 62) return "home";
    return x > 8 && x < 85 && z > -60 && z < -31 ? "park" : null;
  }

  // ── A frame ────────────────────────────────────────────────────────────────
  /** Everything he could use where he is. */
  things() {
    if (this.mode === "inside") {
      const p = planOf(this.o.home), out = [{ kind: "out", id: "out", x: p.out[0], z: p.out[1], r: 1.3, first: 0.2 }];
      this.house.forEach((s) => { const at = p.slots[s.key]; if (!at) return; const deep = s.piece && !["rug", "art"].includes(s.kind) ? 0.7 : 0.4; out.push({ kind: "slot", id: s.key, slot: s, x: at[0] + Math.sin(at[2]) * deep * 0.4, z: at[1] + Math.cos(at[2]) * deep * 0.4, r: { bed: 1.9, big: 2.1, kitchen: 1.7, dining: 1.6, sofa: 1.5, kit: 1.6, cabinet: 1.7 }[s.kind] || 1.25, first: s.kind === "rug" ? -0.6 : s.kind === "art" ? -0.25 : 0 }); });
      this.act.people.forEach((q) => q.inside && out.push({ kind: "person", id: q.id, x: q.x, z: q.z, r: 1.5, first: 0.3 }));
      this.pets.forEach((q) => out.push({ kind: "pet", id: q.id, x: q.x, z: q.z, r: 0.9, first: 0.1 }));
      return out;
    }
    const g = gardenOf(this.o.home);
    return [
      ...this.doors.map((d) => ({ kind: d.id === "home" ? "home" : "place", id: d.id, x: d.x, z: d.z, r: d.id === "park" ? 3 : 2.2 })),
      ...this.mine.map((c) => ({ kind: "car", id: c.id, x: c.x, z: c.z, r: 2.5 })),
      ...this.act.people.filter((q) => !q.inside).map((q) => ({ kind: "person", id: q.id, x: q.x, z: q.z, r: 1.7, first: 0.25 })),
      ...this.pets.filter((q) => !q.inside).map((q) => ({ kind: "pet", id: q.id, x: q.x, z: q.z, r: 1.1, first: 0.1 })),
      ...this.house.filter((s) => g[s.key]).map((s) => ({ kind: "slot", id: s.key, slot: s, x: g[s.key][0], z: g[s.key][1], r: 2.2 })),
    ];
  }
  /** dt seconds · way { x, y } from the stick. */
  advance(dt, way = { x: 0, y: 0 }) {
    const k = 1 - Math.exp(-dt / 0.11), c = this.cam, g = this.goal;
    if (this.tod !== this.todGoal) this.tod = this.todGoal > this.tod ? Math.min(this.todGoal, this.tod + dt / 1.6) : Math.max(this.todGoal, this.tod - dt / 1.6);
    if (this.mode === "map") { ["x", "z", "dist", "az", "el"].forEach((n) => (c[n] += (g[n] - c[n]) * k)); return; }
    this.idle += dt;
    if (this.mirror && this.mode !== "drive") { // turned to the camera, showing what he has on
      const m = this.me;
      if (this.idle > 1) this.spin += dt * 0.4;
      m.v = m.pace = 0;
      m.yaw += turn(m.yaw, this.look + Math.PI - 0.35 + this.spin) * (1 - Math.exp(-dt * 7));
      return;
    }
    const S = this.mode === "inside" ? this.rooms : this.town, steps = Math.max(1, Math.ceil(dt / 0.034));
    S.loose = this.act.loose(this.mode === "drive" ? this.wheel.car.id : null);
    for (let i = 0; i < steps; i++) if (this.mode === "drive") drive(this.wheel, way, dt / steps, S); else walk(this.me, way, this.look, dt / steps, S);
    if (this.mode === "drive") {
      const w = this.wheel;
      if (this.idle > 1.1) this.lookOff *= Math.exp(-dt * 2.6);
      this.look += turn(this.look, w.yaw) * (1 - Math.exp(-dt * 4.2));
      this.near = Math.abs(w.v) < 3 ? { kind: "getout", id: w.car.id } : null;
    } else {
      // Behind him again, bit by bit, when he walks off at a slant (straight to a side stays straight, or he'd go in circles)
      const m = this.me, off = turn(this.look, m.yaw);
      if (this.idle > 0.9 && m.pace > 0.6 && Math.abs(off) < 1.57) this.look += Math.sin(2 * off) * dt * (this.mode === "inside" ? 0.3 : 0.6);
      const n = nearest(m, this.things().filter((t) => this.mode !== "inside" || Math.hypot(t.x - m.x, t.z - m.z) < t.r + 0.1 && !this.walls.some((w) => crosses(m.x, m.z, t.x, t.z, w)))); // (not through a wall)
      if (n?.id !== this.near?.id || n?.kind !== this.near?.kind) { this.near = n; this.shut = true; } else if (n) this.near = n;
      if (!n || n.id !== this.talking) this.talking = null;
    }
  }
  /** The wardrobe: side is where the list is ("bottom" | "right"), or null when it's shut. */
  setMirror(side) {
    if (this.mirror === side) return;
    this.mirror = side;
    this.spin = 0;
    this.idle = 9;
    if (!side || this.mode === "drive" || !this.o) return;
    // Seen from where nothing stands in between: the clearest way round, the present one first
    const S = this.mode === "inside" ? this.rooms : this.town, m = this.me, y = 0.45;
    let best = this.look, most = -1;
    for (let i = 0; i < 16; i++) {
      const a = this.look + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3927, clear = Math.min(...[-0.45, 0, 0.45].map((k) => sight(S, m.x + Math.cos(a) * k, y, m.z - Math.sin(a) * k, -Math.sin(a), 0, -Math.cos(a), 4.6)));
      if (clear > most + 0.35) { most = clear; best = a; }
    }
    this.look = best;
  }
  relight() {
    const t = this.tod, e = this.e, inside = this.mode === "inside";
    e.inRooms = inside;
    if (this.lightWas === null || this.lightIn !== inside || Math.abs(t - this.lightWas) > 0.03 || (t === this.todGoal && this.lightWas !== t)) {
      this.lightWas = t; this.lightIn = inside;
      const n = smooth(0.5, 1, t);
      if (inside) {
        e.setLight({ night: 0, dusk: 0, cloud: 0, fog: 0, lights: 0.28 });
        const w = lerp(1, 0.8, n);
        e.sunCol = [1.25 * w, 1.12 * w, 0.9 * w]; e.sky = [0.92 * w, 0.9 * w, 0.86 * w]; e.gnd = [0.6 * w, 0.54 * w, 0.46 * w];
        e.low3 = [0.035, 0.04, 0.05]; e.high3 = [0.02, 0.024, 0.032];
      } else {
        e.setLight({ night: n, dusk: clamp(1 - Math.abs(t - 0.5) * 2, 0, 1) * (1 - n), cloud: 0.1, fog: 0, lights: smooth(0.4, 0.85, t) });
        // (a town at night, not a field: the sky holds some of its light)
        e.sky = e.sky.map((v, i) => v + [0.05, 0.055, 0.075][i] * n); e.gnd = e.gnd.map((v, i) => v + [0.045, 0.038, 0.03][i] * n);
      }
      e.townLight = inside ? 0 : 0.42;
      this.fog0 = [e.fogK, e.fogFrom];
    }
    if (inside) { e.fogK = 1e-5; e.fogFrom = 900; e.far = 90; } else { const s = this.mode === "map" ? this.cam.dist : 60; e.fogK = Math.min(this.fog0[0], 1 / 1100); e.fogFrom = this.fog0[1] + s * 0.8; e.far = 900 + s; }
  }
  /** The eye, for whichever way he's seen. */
  frame(dt) {
    const e = this.e;
    if (this.mode === "map") {
      const c = this.cam, f = Math.cos(c.el) * c.dist;
      e.nearMost = 12;
      e.view = { eye: [c.x + Math.cos(c.az) * f, 2 + Math.sin(c.el) * c.dist, c.z + Math.sin(c.az) * f], at: [c.x, 2, c.z], fov: FOV };
      this.act.at = [c.x, 0, c.z]; this.act.reach = clamp(c.dist * 0.42, 24, 90);
      return { x: c.x, z: c.z, R: clamp(c.dist * 0.72, 60, 190) };
    }
    if (this.mirror && this.mode !== "drive") return this.frameMirror(dt);
    const dr = this.mode === "drive", inside = this.mode === "inside", m = dr ? this.wheel : this.me, yaw = this.look + (dr ? this.lookOff : 0.62 * ease(this.aside || 0)), up = dr ? 1.25 : inside ? 1.15 : HEAD, gy = inside ? 0 : groundY(m.x, m.z);
    const fast = dr ? clamp(Math.abs(m.v) / 30, 0, 1) : 0, want = dr ? (m.car.bike ? 4.6 : 6.4) + fast * 1.6 : inside ? 5.4 : 4.3, cp = Math.cos(this.tilt), sp = Math.sin(this.tilt);
    // (talking: from the side, so both are in the picture)
    this.aside = clamp((this.aside || 0) + (this.talking ? dt : -dt) * 2.4, 0, 1);
    this.gy = this.jump ? gy : lerp(this.gy ?? gy, gy, 1 - Math.exp(-dt * 9));
    // A list open below: he moves up into what's left of the picture
    this.low = clamp((this.low || 0) + (this.sheet ? dt : -dt) * 3, 0, 1);
    const sag = ease(this.low);
    // A little to his right, so he isn't in the way of what he walks towards
    // (and over him rather than into his back when there's a wall behind)
    const side = dr || inside ? 0 : 0.38 * Math.min(1, e.aspect || 1), a = [m.x - Math.cos(yaw) * side, this.gy + up, m.z + Math.sin(yaw) * side], d = [-Math.sin(yaw) * cp, sp, -Math.cos(yaw) * cp];
    const room = inside ? want : Math.max(0.55, sight(this.town, a[0], a[1], a[2], d[0], d[1], d[2], want + 0.35) - 0.35);
    this.cd = this.jump ? Math.min(room, want) : room < this.cd ? lerp(this.cd, room, 1 - Math.exp(-dt * 22)) : lerp(this.cd, room, 1 - Math.exp(-dt * 3.4));
    this.tight = !dr && !inside && this.cd < 0.95;
    const short = dr || inside ? 0 : clamp(1 - this.cd / want, 0, 1) ** 2 * 1.1, eye = [a[0] + d[0] * this.cd, Math.max(this.gy + 0.22, a[1] + d[1] * this.cd + short), a[2] + d[2] * this.cd];
    const down = [-Math.sin(yaw) * (inside ? 1.5 : 0) * sag, -(inside ? 0.4 : 0.75) * sag, -Math.cos(yaw) * (inside ? 1.5 : 0) * sag];
    [eye, a].forEach((p) => p.forEach((v, i) => (p[i] = v + down[i])));
    eye[1] = Math.max(this.gy + 0.2, eye[1]);
    e.nearMost = 0.22;
    e.view = { eye, at: a, fov: dr ? 0.92 + fast * 0.16 : inside ? 0.86 : 0.9 };
    this.act.at = [m.x, 0, m.z]; this.act.reach = inside ? 9 : dr ? 26 : 16;
    if (this.jump) this.cut = null;
    this.jump = false;
    if (inside) this.cutAway(eye, m, dt);
    return { x: m.x, z: m.z, R: inside ? 14 : dr ? 95 : 55 };
  }
  frameMirror(dt) {
    const e = this.e, m = this.me, inside = this.mode === "inside", right = this.mirror === "right", yaw = this.look, gy = inside ? 0 : groundY(m.x, m.z), want = right ? 3.1 : 4.1;
    const room = inside ? want : Math.max(1.4, sight(this.town, m.x, gy + 1.1, m.z, -Math.sin(yaw), 0.05, -Math.cos(yaw), want + 0.3) - 0.3);
    this.cd = lerp(this.cd, room, 1 - Math.exp(-dt * 7));
    // (he stands in the part of the picture the list leaves free)
    const up = right ? 0.95 : -0.12, side = right ? 1.05 : 0, a = [m.x - Math.cos(yaw) * side, gy + up, m.z + Math.sin(yaw) * side], eye = [a[0] - Math.sin(yaw) * this.cd, gy + (right ? 1.25 : 0.95), a[2] - Math.cos(yaw) * this.cd];
    e.nearMost = 0.22;
    e.view = { eye, at: a, fov: 0.9 };
    this.act.at = [m.x, 0, m.z]; this.act.reach = 9; this.tight = false;
    if (inside) this.cutAway(eye, m, dt);
    return { x: m.x, z: m.z, R: inside ? 14 : 55 };
  }
  /**
   * Sinks the walls between the camera and him into the floor. One that has
   * gone stays away until it's well clear, for about a second: on the line
   * between the two it would come and go with every step. The short end beside
   * a doorway goes with its wall, and the frame of the doorway with either.
   */
  cutAway(eye, m, dt = 0) {
    const hide = new Set(), f = [m.x - eye[0], m.z - eye[2]], L = Math.hypot(f[0], f[1]) || 1, first = !this.cut, cut = (this.cut ||= new Map()), now = new Set();
    const walls = this.inParts.filter((q) => q.wall), short = (w) => Math.max(w.x1 - w.x0, w.z1 - w.z0) < 1.6;
    walls.forEach((q) => {
      const w = q.wall;
      if (w.frame) return;
      // Seen from above every wall on the near side of him would hide the floor he walks on
      const s = [-f[1] / L, f[0] / L];
      const away = cut.has(q.id), wide = away ? 2.1 : 1.5, on = away ? 0.55 : 0, bx = m.x + (f[0] / L) * on, bz = m.z + (f[1] / L) * on, ax = eye[0] - (f[0] / L) * on, az = eye[2] - (f[1] / L) * on;
      if ((away ? [-wide, -wide / 2, 0, wide / 2, wide] : [-wide, 0, wide]).some((k) => crosses(ax + s[0] * k * 0.4, az + s[1] * k * 0.4, bx + s[0] * k, bz + s[1] * k, w))) now.add(q);
    });
    const goes = (q) => now.has(q) || (short(q.wall) && !q.wall.frame && [...now].some((o) => !short(o.wall) && inLine(q.wall, o.wall, 1.5)));
    walls.forEach((q) => {
      if (q.wall.frame) return;
      if (goes(q)) cut.set(q.id, 0.9);
      else if (cut.has(q.id)) { const left = cut.get(q.id) - dt; if (left > 0) cut.set(q.id, left); else cut.delete(q.id); }
    });
    const down = (this.down = first || !this.down ? new Map() : this.down);
    walls.forEach((q) => {
      const gone = q.wall.frame ? walls.some((o) => cut.has(o.id) && !o.wall.frame && inLine(q.wall, o.wall, 0.2)) : cut.has(q.id), was = down.get(q.id) ?? (gone ? 1 : 0);
      const k = clamp(was + (gone ? dt / 0.2 : -dt / 0.34), 0, 1), p = this.e.parts?.get(q.id);
      down.set(q.id, k);
      if (p) p.grow = 1 - k * k * (3 - 2 * k);
      if (k > 0.97) hide.add(q.id);
    });
    this.e.hidden = hide;
  }
  layGlow() {
    this.shut = false;
    const v = [], e = this.e;
    e.parts.forEach((p, id) => {
      if (id.startsWith("in:")) return;
      p.lamps.forEach(([q, , color]) => {
        if (q[1] > 12) return;
        const R = 3.4 + q[1] * 0.75, pink = color === "#FF5CB0", c = pink ? [1, 0.25, 0.6, 0.35] : [1, 0.72, 0.4, 0.36], o = [c[0], c[1], c[2], 0], y = groundY(q[0], q[2]) + 0.04;
        for (let i = 0; i < 12; i++) { const a = i * 0.5236, b = a + 0.5236; [[0, 0, c], [Math.cos(a) * R, Math.sin(a) * R, o], [Math.cos(b) * R, Math.sin(b) * R, o]].forEach(([x, z, k]) => v.push(q[0] + x, y, q[2] + z, ...k)); }
      });
    });
    this.glow.put(e, "pools", v);
    // Names over the places on the map; round what he can use, a ring
    const L = [], ring = [], n = this.near;
    if (this.mode === "map") {
      this.doors.forEach((d) => { const b = BUILDINGS.find((q) => q.id === d.id), home = d.id === "home", h = home ? Math.min(48, siteOf(this.o.home).blocks[0][4] + 4) : (b?.h || 5) + 3.4; L.push({ p: [b ? b.x : home ? 0 : d.x, h, b ? b.z : home ? 24 : d.z], text: PLACE[d.id].name.toUpperCase(), size: home ? 7.4 : 5.4, color: home ? [1, 0.84, 0.36, 1] : [1, 1, 1, 1], back: home ? [0.05, 0.06, 0.09, 0.9] : [0.03, 0.04, 0.06, 0.66] }); });
    } else if (n && n.x != null && n.kind !== "slot") {
      const R = n.kind === "car" ? 0 : n.kind === "person" ? 0.55 : 0.8, y = (this.mode === "inside" ? 0 : groundY(n.x, n.z)) + 0.035, c = [1, 0.84, 0.36, 0.9];
      if (R) for (let i = 0; i < 28; i++) { const a = i * 0.2244, b = a + 0.2244, q = (t, r) => [n.x + Math.cos(t) * r, y, n.z + Math.sin(t) * r]; [q(a, R), q(b, R), q(b, R - 0.09), q(a, R), q(b, R - 0.09), q(a, R - 0.09)].forEach((p) => ring.push(...p, ...c)); }
    }
    this.glow.put(e, "ring", ring);
    this.names = L;
    e.labels.list = this.mode === "map" ? this.apart(L) : L;
  }
  /** Names that don't sit on one another: home first, then whoever was there already. */
  apart(all) {
    const e = this.e, w = e.wide || 390, h = e.height || 600, was = new Set((e.labels.list || []).map((l) => l.text)), taken = [];
    if (!e.vp) return all.slice(0, 1);
    return [...all].sort((a, b) => b.size - a.size || (was.has(b.text) ? 1 : 0) - (was.has(a.text) ? 1 : 0)).filter((l) => {
      const p = e.project(...l.p);
      if (!p) return false;
      const x = p[0] * w, y = p[1] * h, W = l.text.length * l.size * 0.5 + 7, H = l.size * 1.5;
      if (taken.some((t) => Math.abs(t[0] - x) < t[2] + W && Math.abs(t[1] - y) < t[3] + H)) return false;
      taken.push([x, y, W, H]);
      return true;
    });
  }
  render(w, h, dt = 0) {
    const e = this.e, more = e.pump(this.ready ? 9 : 24);
    if (!more && !this.ready) this.ready = true;
    if (e.lampsDirty || this.shut) this.layGlow();
    this.relight();
    if (this.mode !== "inside") e.hidden = null;
    const s = this.frame(dt);
    e.height = h; e.wide = w;
    if (this.mode === "map" && this.names && (this.beat = (this.beat || 0) + 1) % 10 === 0) e.labels.list = this.apart(this.names);
    // Shadows round where he is, moved in steps
    const R = s.R > 130 ? 190 : s.R > 75 ? 100 : s.R > 20 ? 55 : 14, q = e.sunAt;
    if (R !== e.sunBox || Math.hypot(q[0] - s.x, q[2] - s.z) > R * 0.34) { e.sunBox = R; e.sunAt = [s.x, 0, s.z]; e.dirty = true; }
    e.eye = e.view.eye;
    this.act.step(dt);
    e.render(w, h, dt);
  }
  counts() {
    let tris = 0, draws = 0;
    const e = this.e;
    e.parts.forEach((p) => { if (p.solid) { tris += p.solid.count / 3; draws++; } if (p.clear) { tris += p.clear.count / 3; draws++; } p.trees.forEach((t) => { tris += (e.shapes[`tree${t.kind}`][0].count / 3) * t.n; draws++; }); });
    this.act.things.forEach(([b]) => { if (b) { tris += b.count / 3; draws++; } });
    this.act.fig.list.forEach((f) => { tris += this.act.fig.mesh(f.dress, f.far).count / 3; draws++; });
    return { tris: Math.round(tris), draws };
  }
  /** Where everything was, for the next canvas (a phone turned on its side). */
  keep() {
    return { mode: this.mode, me: this.me, wheel: this.wheel, left: this.left, look: this.look, tilt: this.tilt, goal: this.goal, wasIn: this.wasIn };
  }
  restore(k) {
    Object.assign(this, k);
    this.cam = { ...k.goal };
    this.setWorld(this.o);
    this.fresh();
  }
  destroy() {
    this.glow.destroy(this.e);
    this.e.destroy();
  }
}
