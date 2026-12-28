/**
 * engine.js — draws the club ground in real 3D with WebGL (expo-gl on a
 * phone, a canvas in a browser): sun and moon shadows, floodlights, drifting
 * clouds, haze, traffic, people, cranes and flags. No React in here:
 * Ground3D.js gives it a context, a scene and the touches.
 *
 * Scene space is scene.js's (x east, y south, z up); GL space is x, z, y.
 */
import { IDENTITY, lookAt, mul, norm3, ortho, perspective, place, cross3, sub3 } from "./mat";
import { LIT_VS, LIT_FS, SHADOW_VS, SHADOW_FS, SKY_VS, SKY_FS, BILL_VS, BILL_FS } from "./shaders";
import { STRIDE, Mesh, changedTags, parseColor, pickRay, rangesWithout } from "./mesh";
import { along, buildModels, makeLife } from "./life";
import { textRuns, textWidth, plainText, GLYPH_H } from "./pixelFont";

const FOV = (30 * Math.PI) / 180;
const CENTRE = 45;
export const MIN_EL = 0.2, MAX_EL = 1.45;
const POP_MS = 900;
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hex3 = (h) => parseColor(h).slice(0, 3).map((v) => Math.pow(v / 255, 2));

// Light through the day: [sun direction, sun colour, sky light, ground light, horizon, zenith]
const SKY = {
  day: { sun: norm3([-0.62, 0.86, 0.34]), sunCol: [1.0, 0.94, 0.8], sky: [0.36, 0.43, 0.54], gnd: [0.2, 0.21, 0.15], low: hex3("#CFE6F2"), high: hex3("#5FA8DC") },
  dusk: { sun: norm3([-0.93, 0.3, 0.2]), sunCol: [1.25, 0.62, 0.32], sky: [0.34, 0.3, 0.42], gnd: [0.16, 0.13, 0.12], low: hex3("#F6B27A"), high: hex3("#4A5C93") },
  night: { sun: norm3([0.5, 0.82, -0.3]), sunCol: [0.1, 0.13, 0.22], sky: [0.055, 0.075, 0.14], gnd: [0.02, 0.025, 0.04], low: hex3("#1B2747"), high: hex3("#070C1C") },
};
function lightAt(t) {
  const a = t < 0.5 ? SKY.day : SKY.dusk, b = t < 0.5 ? SKY.dusk : SKY.night, k = t < 0.5 ? t * 2 : t * 2 - 1;
  // The sun sets before the moon takes over the shadows
  const sun = t < 0.62 ? norm3(mix3(SKY.day.sun, SKY.dusk.sun, Math.min(1, t * 2))) : SKY.night.sun;
  const dip = t > 0.5 && t < 0.74 ? 1 - Math.min(1, Math.min(t - 0.5, 0.74 - t) / 0.12) : 1;
  return { sun, sunCol: mix3(a.sunCol, b.sunCol, k).map((v) => v * dip), sky: mix3(a.sky, b.sky, k), gnd: mix3(a.gnd, b.gnd, k), low: mix3(a.low, b.low, k), high: mix3(a.high, b.high, k) };
}

function program(gl, vs, fs, attribs) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Ground shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const p = gl.createProgram();
  const a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a);
  gl.attachShader(p, b);
  attribs.forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Ground program: ${gl.getProgramInfoLog(p)}`);
  gl.deleteShader(a);
  gl.deleteShader(b);
  const cache = {};
  return { p, u: (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n))) };
}

/** Vertices for the camera-facing shapes: anchor (scene), offset, colour. */
class Bills {
  constructor() {
    this.f = [];
    this.c = [];
    this.count = 0;
  }
  v(at, ox, oy, col) {
    this.f.push(at[0], at[2], at[1], ox, oy);
    this.c.push(col);
    this.count++;
  }
  rect(at, x0, y0, x1, y1, col) {
    [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]].forEach(([x, y]) => this.v(at, x, y, col));
  }
  disc(at, r, col, rim = 0, n = 12) {
    const out = [col[0], col[1], col[2], rim];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      this.v(at, 0, 0, col);
      this.v(at, Math.cos(a) * r, Math.sin(a) * r, out);
      this.v(at, Math.cos(b) * r, Math.sin(b) * r, out);
    }
  }
  /** A line of dot-matrix text on a dark plate, `h` tall, centred on the anchor at height y. */
  text(s, at, y, h, col = [255, 255, 255, 255], plate = [16, 20, 28, 205]) {
    const t = plainText(s);
    const k = h / GLYPH_H, w = textWidth(t) * k;
    if (plate) this.rect(at, -w / 2 - k * 2, y - k * 2, w / 2 + k * 2, y + h + k * 2, plate);
    textRuns(t).forEach((r) => this.rect(at, -w / 2 + r.x * k, y + (GLYPH_H - 1 - r.y) * k, -w / 2 + (r.x + r.w) * k, y + (GLYPH_H - r.y) * k, col));
  }
  bytes() {
    const buf = new ArrayBuffer(this.count * 24);
    const f = new Float32Array(buf), u = new Uint8Array(buf);
    for (let i = 0; i < this.count; i++) {
      for (let k = 0; k < 5; k++) f[i * 6 + k] = this.f[i * 5 + k];
      u.set(this.c[i], i * 24 + 20);
    }
    return u;
  }
}

/** The ground's camera: looks at (x, y) on the grass from `dist` away. */
export function makeCamera(onlyStadium) {
  return { x: CENTRE, y: CENTRE, dist: onlyStadium ? 74 : 150, az: Math.PI / 4, el: 0.62 };
}
/** The turn that matches the 2D map's quarter-turn views. */
export const azForRot = (rot) => Math.PI / 4 - (rot * Math.PI) / 2;

export class Ground3DEngine {
  constructor(gl, { onlyStadium = false, shadowSize = 2048 } = {}) {
    this.gl = gl;
    this.onlyStadium = onlyStadium;
    this.cam = makeCamera(onlyStadium);
    this.goal = { ...this.cam };
    this.tod = 0; // 0 day … 1 night
    this.todGoal = 0;
    this.flood = 0.9;
    this.hop = 0;
    this.buffers = {};
    this.pop = null;
    this.shadowDirty = true;
    this.time = 0;
    this.quarter = null;
    this.lit = program(gl, LIT_VS, LIT_FS, ["aPos", "aNrm", "aFx", "aCol"]);
    this.shade = program(gl, SHADOW_VS, SHADOW_FS, ["aPos"]);
    this.skyP = program(gl, SKY_VS, SKY_FS, ["aPos"]);
    this.bill = program(gl, BILL_VS, BILL_FS, ["aPos", "aOff", "aCol"]);
    this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.makeShadowMap(shadowSize);
  }

  makeShadowMap(size) {
    const gl = this.gl;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
    this.shadowSize = Math.min(size, max);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.shadowSize, this.shadowSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, this.shadowSize, this.shadowSize);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    this.shadowOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowTex = tex;
    this.shadowFb = fb;
    this.shadowRb = rb;
  }

  upload(name, bytes, count, stride = STRIDE) {
    const gl = this.gl;
    let b = this.buffers[name];
    if (!b) b = this.buffers[name] = { buf: gl.createBuffer() };
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.bufferData(gl.ARRAY_BUFFER, count ? bytes : new Uint8Array(stride), gl.STATIC_DRAW);
    b.count = count;
    return b;
  }

  /**
   * Show a built ground (Ground3D's buildGround()). A plot or stand whose
   * shape changed since the last one rises out of the ground.
   */
  setScene(built, { animate = true } = {}) {
    const { meshes, seats, scene } = built;
    const before = this.built;
    const same = before && before.onlyStadium === built.onlyStadium;
    const changed = animate && same ? changedTags(before.meshes.ranges, meshes.ranges) : [];
    this.built = built;
    this.upload("ground", meshes.ground.bytes(), meshes.ground.count);
    this.upload("solid", meshes.solid.bytes(), meshes.solid.count);
    this.upload("glass", meshes.glass.bytes(), meshes.glass.count);
    this.upload("steps", seats.steps.bytes(), seats.steps.count);
    this.upload("seats", seats.seats.bytes(), seats.seats.count);
    this.upload("fans", seats.fans.bytes(), seats.fans.count);
    const models = buildModels(built.teamColors);
    this.models = models.part;
    this.upload("models", models.mesh.bytes(), models.mesh.count);
    this.life = makeLife({ owned: built.owned, matchday: built.crowd > 0, onlyStadium: built.onlyStadium });
    this.cranes = scene.cranes || [];
    this.hasLamps = scene.lights.length + (scene.lamps || []).length > 0;
    this.lampBills();
    this.pop = changed.length && changed.length < 12 ? { keys: changed, t: 0 } : null;
    this.shadowDirty = true;
    this.quarter = null;
  }

  lampBills() {
    const b = new Bills();
    const { scene } = this.built;
    scene.lights.forEach((l) => {
      b.disc(l.at, l.r * 0.9, [255, 244, 214, l.roof ? 60 : 110]);
      if (!l.roof) b.disc(l.at, l.r * 0.32, [255, 252, 240, 210]);
    });
    (scene.lamps || []).forEach((at) => b.disc(at, 0.75, [255, 214, 130, 170], 0, 8));
    this.upload("glow", b.bytes(), b.count, 24);
    // Pools of light on the pavement under the street lamps
    const pools = new Mesh(2048);
    (scene.lamps || []).forEach(([x, y]) => {
      for (let i = 0; i < 12; i++) {
        const p = (i / 12) * Math.PI * 2, q = ((i + 1) / 12) * Math.PI * 2;
        pools.v(x, 0.02, y, 0, 127, 0, 127, [255, 196, 110, 90]);
        pools.v(x + Math.cos(p) * 3.4, 0.02, y + Math.sin(p) * 3.4, 0, 127, 0, 127, [255, 196, 110, 0]);
        pools.v(x + Math.cos(q) * 3.4, 0.02, y + Math.sin(q) * 3.4, 0, 127, 0, 127, [255, 196, 110, 0]);
      }
    });
    this.upload("pools", pools.bytes(), pools.count);
  }

  /** Overlay: plot outlines and prices (`plan`), the picked thing, works under way. */
  setOverlay({ plots = null, selected = null, works = [], placing = false } = {}) {
    const flat = new Mesh(2048);
    const bills = new Bills();
    const strip = (x0, y0, x1, y1, w, col, z = 0.06) => {
      [[x0, y0, x1, y0 + w], [x0, y1 - w, x1, y1], [x0, y0, x0 + w, y1], [x1 - w, y0, x1, y1]].forEach(([a, b, c, d]) => flat.quad([a, b, z], [c, b, z], [c, d, z], [a, d, z], [0, 0, 1], col, 1));
    };
    const fill = (x0, y0, x1, y1, col, z = 0.05) => flat.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], col, 1);
    (plots || []).forEach((p) => {
      const x = p.x * 10, y = p.y * 10;
      if (p.owned) {
        if (!p.building) fill(x + 0.4, y + 0.4, x + 9.6, y + 9.6, placing ? [70, 235, 140, 90] : [70, 235, 140, 46]);
        strip(x + 0.25, y + 0.25, x + 9.75, y + 9.75, 0.16, p.building ? [255, 255, 255, 110] : [90, 245, 150, 220]);
      } else if (!placing) {
        strip(x + 0.25, y + 0.25, x + 9.75, y + 9.75, 0.16, [255, 120, 120, 190]);
        bills.text(p.price >= 1e6 ? `$${(p.price / 1e6).toFixed(1)}M` : `$${Math.round(p.price / 1e3)}K`, [x + 5, y + 5, 3.6], 0, 1.15);
      }
    });
    works.forEach((w) => {
      const at = [w.x, w.y, w.z];
      const W = 4.2;
      bills.text(w.label, at, 1.1, 0.95, [255, 224, 130, 255]);
      bills.rect(at, -W / 2 - 0.12, -0.12, W / 2 + 0.12, 0.52, [16, 20, 28, 215]);
      bills.rect(at, -W / 2, 0, -W / 2 + W * clamp(w.progress, 0.03, 1), 0.4, [255, 190, 40, 255]);
    });
    this.selBox = selected;
    this.upload("overlay", flat.bytes(), flat.count);
    this.upload("labels", bills.bytes(), bills.count, 24);
  }

  setNight(on, now = false) {
    this.todGoal = on ? 1 : 0;
    if (now) {
      this.tod = this.todGoal;
      this.shadowDirty = true;
    }
  }

  // ── Camera ──
  limits() {
    return this.onlyStadium ? [16, 110] : [18, 235];
  }
  setGoal(g, now = false) {
    const [lo, hi] = this.limits();
    const c = { ...this.goal, ...g };
    const room = this.onlyStadium ? 16 : 52;
    c.x = clamp(c.x, CENTRE - room, CENTRE + room);
    c.y = clamp(c.y, CENTRE - room, CENTRE + room);
    c.dist = clamp(c.dist, lo, hi);
    c.el = clamp(c.el, MIN_EL, MAX_EL);
    this.goal = c;
    if (now) this.cam = { ...c };
  }
  /** Drag by screen points: the grass under the finger stays under it. */
  pan(dx, dy, heightPts) {
    const g = this.goal;
    const k = (2 * Math.tan(FOV / 2) * g.dist) / Math.max(1, heightPts);
    const right = [-Math.sin(g.az), Math.cos(g.az)], fwd = [-Math.cos(g.az), -Math.sin(g.az)];
    // (GL's right-hand side of the view; y is south, so right is the mirrored tangent)
    const r = [-right[0], -right[1]];
    const v = dy / Math.max(0.35, Math.sin(g.el));
    this.setGoal({ x: g.x - r[0] * dx * k + fwd[0] * v * k, y: g.y - r[1] * dx * k + fwd[1] * v * k }, true);
  }
  zoom(f, now = true) {
    this.setGoal({ dist: this.goal.dist / f }, now);
  }
  turn(da, de = 0, now = true) {
    this.setGoal({ az: this.goal.az + da, el: this.goal.el + de }, now);
  }

  eye(c = this.cam) {
    const h = Math.cos(c.el) * c.dist;
    return [c.x + Math.cos(c.az) * h, 1.5 + Math.sin(c.el) * c.dist, c.y + Math.sin(c.az) * h];
  }
  matrices(aspect) {
    const c = this.cam;
    const eye = this.eye(c);
    const at = [c.x, 1.5, c.y];
    const near = Math.max(1.5, c.dist * 0.3 - 4), far = c.dist + 420;
    const view = lookAt(eye, at, [0, 1, 0]);
    // On a tall view keep the ground's width in shot, not its height
    this.fov = aspect < 1 ? 2 * Math.atan(Math.tan(FOV / 2) / Math.pow(aspect, 0.55)) : FOV;
    const z = norm3(sub3(eye, at)), right = norm3(cross3([0, 1, 0], z));
    return { eye, vp: mul(perspective(this.fov, aspect, near, far), view), right, up: cross3(z, right), z };
  }

  /** What's under a point of the view (fractions 0..1 from the top left). */
  pick(fx, fy, aspect) {
    if (!this.built) return null;
    const { eye, right, up, z } = this.matrices(aspect);
    const t = Math.tan(this.fov / 2);
    const a = (fx * 2 - 1) * t * aspect, b = (1 - fy * 2) * t;
    const d = [0, 1, 2].map((i) => right[i] * a + up[i] * b - z[i]);
    return pickRay(this.built.picks, [eye[0], eye[2], eye[1]], [d[0], d[2], d[1]]);
  }

  // ── Drawing ──
  bindLit(name) {
    const gl = this.gl;
    const b = this.buffers[name];
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.vertexAttribPointer(1, 3, gl.BYTE, true, STRIDE, 12);
    gl.vertexAttribPointer(2, 1, gl.BYTE, true, STRIDE, 15);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
    return b;
  }
  attribs(n) {
    const gl = this.gl;
    for (let i = 0; i < 4; i++) i < n ? gl.enableVertexAttribArray(i) : gl.disableVertexAttribArray(i);
  }
  /** Draw a tagged mesh; whatever is rising is drawn stretched from the ground. */
  drawTagged(name, ranges, modelLoc) {
    const gl = this.gl;
    const b = this.buffers[name];
    if (!b?.count) return;
    if (!this.pop) {
      gl.drawArrays(gl.TRIANGLES, 0, b.count);
      return;
    }
    const keys = this.pop.keys;
    rangesWithout(b.count, ranges, keys).forEach(([s, n]) => gl.drawArrays(gl.TRIANGLES, s, n));
    const t = clamp(this.pop.t, 0.001, 1);
    // Up fast, a little too far, then settle
    const s = t < 1 ? 1 - Math.pow(2, -9 * t) * Math.cos(t * 9) : 1;
    gl.uniformMatrix4fv(modelLoc, false, place(0, 0, 0, 0, 1, Math.max(0.01, s), 1));
    keys.forEach((k) => {
      const r = ranges.get(k);
      if (r) gl.drawArrays(gl.TRIANGLES, r.start, r.count);
    });
    gl.uniformMatrix4fv(modelLoc, false, IDENTITY);
  }

  shadowMatrix(sun) {
    const r = this.onlyStadium ? 27 : 74;
    const at = [CENTRE, 0, CENTRE];
    const eye = [at[0] + sun[0] * 150, sun[1] * 150, at[2] + sun[2] * 150];
    return mul(ortho(-r, r, -r, r, 20, 290), lookAt(eye, at, [0, 1, 0]));
  }
  drawShadows(sun) {
    const gl = this.gl;
    this.shadowM = this.shadowMatrix(sun);
    if (!this.shadowOk) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clearColor(1, 1, 1, 1);
    gl.clearDepth(1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shade.p);
    this.attribs(1);
    gl.uniformMatrix4fv(this.shade.u("uVP"), false, this.shadowM);
    const M = this.shade.u("uModel");
    gl.uniformMatrix4fv(M, false, IDENTITY);
    const solid = this.buffers.solid;
    gl.bindBuffer(gl.ARRAY_BUFFER, solid.buf);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    this.drawTagged("solid", this.built.meshes.ranges, M);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.steps.buf);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    this.drawTagged("steps", this.built.seats.ranges.steps, M);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Ease the camera and the light along; true while something is still on its way. */
  advance(dt) {
    let busy = false;
    const k = 1 - Math.exp(-dt / 110);
    const c = this.cam, g = this.goal;
    for (const key of ["x", "y", "dist", "az", "el"]) {
      const d = g[key] - c[key];
      if (Math.abs(d) > (key === "az" || key === "el" ? 0.0008 : 0.01)) {
        c[key] += d * k;
        busy = true;
      } else c[key] = g[key];
    }
    if (this.tod !== this.todGoal) {
      const step = dt / 1600;
      this.tod = this.todGoal > this.tod ? Math.min(1, this.tod + step) : Math.max(0, this.tod - step);
      this.shadowDirty = true;
      busy = true;
    }
    if (this.pop) {
      this.pop.t += dt / POP_MS;
      this.shadowDirty = true;
      busy = true;
      if (this.pop.t >= 1) this.pop = null;
    }
    this.time += dt / 1000;
    return busy;
  }

  render(width, height) {
    const gl = this.gl;
    if (!this.built || !width || !height) return;
    const L = lightAt(this.tod);
    if (this.shadowDirty) {
      this.drawShadows(L.sun);
      this.shadowDirty = false;
    }
    const aspect = width / height;
    const { eye, vp, right, up } = this.matrices(aspect);
    const night = clamp((this.tod - 0.35) / 0.4, 0, 1);

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // Sky
    gl.useProgram(this.skyP.p);
    this.attribs(1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(this.skyP.u("uPitch"), -this.cam.el);
    gl.uniform1f(this.skyP.u("uHalf"), this.fov / 2);
    gl.uniform1f(this.skyP.u("uYaw"), this.cam.az);
    gl.uniform1f(this.skyP.u("uAspect"), aspect);
    gl.uniform3f(this.skyP.u("uLow"), ...L.low);
    gl.uniform3f(this.skyP.u("uHigh"), ...L.high);
    gl.uniform1f(this.skyP.u("uNight"), night);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // The lit world
    const P = this.lit;
    gl.useProgram(P.p);
    this.attribs(4);
    gl.uniformMatrix4fv(P.u("uVP"), false, vp);
    gl.uniformMatrix4fv(P.u("uShadowM"), false, this.shadowM);
    const M = P.u("uModel");
    gl.uniformMatrix4fv(M, false, IDENTITY);
    gl.uniform3f(P.u("uEye"), ...eye);
    gl.uniform3f(P.u("uSunDir"), ...L.sun);
    gl.uniform3f(P.u("uSunCol"), ...L.sunCol);
    gl.uniform3f(P.u("uSkyCol"), ...L.sky);
    gl.uniform3f(P.u("uGndCol"), ...L.gnd);
    gl.uniform3f(P.u("uFogCol"), ...L.low);
    gl.uniform1f(P.u("uFogK"), 1 / 190);
    gl.uniform1f(P.u("uFogFrom"), this.cam.dist * 1.12 + 12);
    gl.uniform1f(P.u("uTime"), this.time % 600);
    gl.uniform1f(P.u("uNight"), night);
    gl.uniform1f(P.u("uFlood"), night * this.flood);
    gl.uniform1f(P.u("uTexel"), 1 / this.shadowSize);
    gl.uniform1f(P.u("uHop"), 0);
    gl.uniform4f(P.u("uTint"), 0, 0, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(P.u("uShadow"), 0);

    // Flat ground first, in order, then everything that stands on it
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(P.u("uGround"), 1);
    gl.drawArrays(gl.TRIANGLES, 0, this.bindLit("ground").count);
    gl.uniform1f(P.u("uGround"), 0);
    if (night > 0 && this.buffers.pools.count) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform4f(P.u("uTint"), 0.55 * night, 0.38 * night, 0.18 * night, 1);
      gl.drawArrays(gl.TRIANGLES, 0, this.bindLit("pools").count);
      gl.uniform4f(P.u("uTint"), 0, 0, 0, 0);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (this.buffers.overlay?.count) gl.drawArrays(gl.TRIANGLES, 0, this.bindLit("overlay").count);
    const movers = this.movers();
    this.bindLit("models");
    movers.forEach((m) => {
      if (!m.blob) return;
      gl.uniformMatrix4fv(M, false, place(m.x, 0.015, m.y, 0, m.blob));
      gl.drawArrays(gl.TRIANGLES, ...this.models.blob);
    });

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.uniformMatrix4fv(M, false, IDENTITY);
    const { ranges } = this.built.meshes, sr = this.built.seats.ranges;
    this.bindLit("solid");
    this.drawTagged("solid", ranges, M);
    this.bindLit("steps");
    this.drawTagged("steps", sr.steps, M);
    this.bindLit("seats");
    this.drawTagged("seats", sr.seats, M);
    if (this.buffers.fans.count) {
      this.bindLit("fans");
      gl.uniform1f(P.u("uHop"), this.hop || 0.6);
      this.drawTagged("fans", sr.fans, M);
      gl.uniform1f(P.u("uHop"), 0);
    }
    this.bindLit("models");
    movers.forEach((m) => {
      gl.uniformMatrix4fv(M, false, m.m);
      gl.drawArrays(gl.TRIANGLES, ...this.models[m.model]);
    });
    gl.uniformMatrix4fv(M, false, IDENTITY);

    // See-through things, then the glow
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    if (this.buffers.glass.count) gl.drawArrays(gl.TRIANGLES, 0, this.bindLit("glass").count);
    this.drawSelection(P, M);

    gl.useProgram(this.bill.p);
    this.attribs(3);
    gl.uniformMatrix4fv(this.bill.u("uVP"), false, vp);
    gl.uniform3f(this.bill.u("uRight"), ...right);
    gl.uniform3f(this.bill.u("uUp"), ...up);
    const bills = (name, alpha, scale) => {
      const b = this.buffers[name];
      if (!b?.count) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 24, 20);
      gl.uniform1f(this.bill.u("uAlpha"), alpha);
      gl.uniform1f(this.bill.u("uScale"), scale);
      gl.drawArrays(gl.TRIANGLES, 0, b.count);
    };
    if (night > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      bills("glow", night, 1);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.disable(gl.DEPTH_TEST);
    bills("labels", 1, clamp(this.cam.dist / 85, 0.55, 1.9));
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** A pulsing curtain of light round whatever is picked. */
  drawSelection(P, M) {
    const s = this.selBox;
    if (!s) return;
    const gl = this.gl;
    const key = s.join(",");
    if (this.selKey !== key) {
      this.selKey = key;
      const [x0, y0, x1, y1] = s;
      const m = new Mesh(128);
      const base = [255, 214, 64, 190], top = [255, 214, 64, 0];
      const side = (ax, ay, bx, by) => {
        const v = (x, y, z, c) => m.v(x, z, y, 0, 127, 0, 127, c);
        v(ax, ay, 0.05, base); v(bx, by, 0.05, base); v(bx, by, 2.6, top);
        v(ax, ay, 0.05, base); v(bx, by, 2.6, top); v(ax, ay, 2.6, top);
      };
      side(x0, y0, x1, y0); side(x1, y0, x1, y1); side(x1, y1, x0, y1); side(x0, y1, x0, y0);
      this.upload("select", m.bytes(), m.count);
    }
    const k = 0.75 + 0.35 * Math.sin(this.time * 4);
    gl.uniform1f(P.u("uNight"), 1); // (always at full strength, whatever the light)
    gl.uniformMatrix4fv(M, false, place(0, 0, 0, 0, 1, k, 1));
    gl.drawArrays(gl.TRIANGLES, 0, this.bindLit("select").count);
    gl.uniformMatrix4fv(M, false, IDENTITY);
  }

  /** Everything on the move this frame: { model, m (matrix), x, y, blob (shadow size) }. */
  movers() {
    const out = [];
    const t = this.time;
    const { cars, people } = this.life;
    cars.forEach((c) => {
      const p = along(c.path, c.off + t * c.speed);
      out.push({ model: `car${c.model}`, m: place(p.x, 0, p.y, -p.yaw), x: p.x, y: p.y, blob: 1.15 });
    });
    // People close to: legs and all. From far away the walkers are a couple of pixels
    const near = this.cam.dist < 120;
    if (near)
      people.forEach((c) => {
        const p = along(c.path, c.off + t * c.speed);
        const yaw = p.yaw + (c.speed < 0 ? Math.PI : 0);
        const x = p.x - Math.sin(p.yaw) * c.side, y = p.y + Math.cos(p.yaw) * c.side;
        const s = Math.sin(t * 7 * Math.abs(c.speed) + c.phase) * 0.09;
        const step = (d) => place(x + Math.cos(yaw) * d, 0, y + Math.sin(yaw) * d, -yaw);
        out.push({ model: `man${c.model}`, m: place(x, Math.abs(s) * 0.25, y, -yaw), x, y, blob: 0.24 });
        out.push({ model: `legA${c.model}`, m: step(s) }, { model: `legB${c.model}`, m: step(-s) });
      });
    this.cranes.forEach((c, i) => {
      const yaw = Math.sin(t * 0.22 + i * 2) * 1.5 + i;
      out.push({ model: "mast", m: place(c.x, 0, c.y, 0, 1, c.h, 1) }, { model: "jib", m: place(c.x, c.h, c.y, yaw) });
    });
    (this.onlyStadium ? [] : [[28.9, 28.9], [61.1, 28.9], [28.9, 61.1], [61.1, 61.1]]).forEach(([x, y]) => out.push({ model: "flag", m: place(x, 0, y, 0.5) }));
    return out;
  }

  destroy() {
    const gl = this.gl;
    try {
      Object.values(this.buffers).forEach((b) => gl.deleteBuffer(b.buf));
      gl.deleteBuffer(this.skyBuf);
      gl.deleteTexture(this.shadowTex);
      gl.deleteRenderbuffer(this.shadowRb);
      gl.deleteFramebuffer(this.shadowFb);
      [this.lit, this.shade, this.skyP, this.bill].forEach((p) => gl.deleteProgram(p.p));
    } catch (e) {
      // the context has already gone with its view
    }
    this.buffers = {};
    this.built = null;
  }
}
