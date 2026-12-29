/**
 * engine.js — draws the 3D world (WebGL 2: expo-gl on a phone, a canvas in a
 * browser). It knows nothing about football: it is given parts to build,
 * light and weather to paint them in, and a camera.
 *
 *   • A part is { id, key, build(out) }. Parts whose key hasn't changed are
 *     kept; the others are built a few at a time so the screen never freezes,
 *     and the old one stays until its replacement is ready.
 *   • Two depth pictures are kept: from the sun (shadows) and from straight
 *     above (where rain and snow can reach). They are only redrawn when
 *     something was built or the light moved.
 *   • Seats, people and trees are copies of a few shapes, drawn block by
 *     block, the far ones from a simpler shape.
 */
import * as SH from "./shaders";
import { Geo, STRIDE, rgb } from "./geo";
import { COPY, Copies, CrowdLists, shapes } from "./crowd";
import { CloseFans } from "./crowdClose";
import { glyphAtlas, ATLAS } from "./glyphs";
import { dot3, frustum, IDENTITY, inView, lookAt, mul, norm3, ortho, perspective, sub3 } from "./mat";
import { Program } from "./program";
import { WeatherFx } from "./weather";

const NEAR_COPY = 62; // metres: closer than this seats and people get their full shape
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** What a part builds into. */
export class Out {
  constructor(engine) {
    this.solid = new Geo(8192);
    this.clear = new Geo(64);
    this.solid.see = this.clear; // nets and glass met while building something solid (kit.js through)
    this.crowd = new CrowdLists();
    this.trees = [];
    this.lamps = [];
    this.flags = [];
    this.engine = engine;
    this.lamp = (p, size, color) => this.lamps.push([p, size, color || "#F2F6FF"]);
    this.flag = (p, color, h) => this.flags.push([p, color, h]);
    this.tree = (x, y, z, h, kind, color, yaw = 0, fat = 0.4) => this.trees.push([x, y, z, h, kind, color, yaw, fat]);
  }
}

/** Repeating noise: r broad, g middling, b fine, a even. */
function noiseBytes(n) {
  const out = new Uint8Array(n * n * 4);
  const lat = (seed, f) => {
    const v = new Float32Array(f * f);
    let s = seed * 7919 + 17;
    for (let i = 0; i < v.length; i++) {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      v[i] = ((s >> 8) & 0xffff) / 65535;
    }
    return (x, y) => {
      const X = x * f, Y = y * f, x0 = Math.floor(X), y0 = Math.floor(Y);
      let a = X - x0, b = Y - y0;
      a = a * a * (3 - 2 * a);
      b = b * b * (3 - 2 * b);
      const g = (i, j) => v[((j + f) % f) * f + ((i + f) % f)];
      return lerp(lerp(g(x0, y0), g(x0 + 1, y0), a), lerp(g(x0, y0 + 1), g(x0 + 1, y0 + 1), a), b);
    };
  };
  const set = [
    [[1, 4, 0.5], [2, 9, 0.3], [3, 21, 0.2]],
    [[4, 8, 0.5], [5, 17, 0.3], [6, 37, 0.2]],
    [[7, 16, 0.45], [8, 33, 0.35], [9, 64, 0.2]],
    [[10, 5, 0.6], [11, 13, 0.4]],
  ].map((o) => o.map(([s, f, w]) => [lat(s, f), w]));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      set.forEach((o, c) => {
        const v = o.reduce((m, [f, w]) => m + f(x / n, y / n) * w, 0);
        out[(y * n + x) * 4 + c] = Math.max(0, Math.min(255, (v - 0.5) * 1.5 * 255 + 127.5));
      });
  return out;
}

export class World3D {
  constructor(gl, o = {}) {
    this.gl = gl;
    this.low = !!o.low;
    this.soften = !!o.soften; // smooth the edges ourselves (the canvas can't)
    this.finer = o.finer || 1; // and draw this much larger first
    this.density = o.density ?? 1; // share of the crowd's near shapes
    this.parts = new Map();
    this.queue = [];
    this.time = 0;
    this.grow = 1;
    this.hop = [0, 0]; // how lively the home and the away fans are
    this.gone = [0, 0]; // and what share of them has left
    this.live = 0;
    this.view = { eye: [120, 90, 160], at: [0, 0, 0], fov: 0.7 };
    this.sunBox = 175; // half size of the ground the shadow map covers
    this.sunAt = [0, 0, 0];
    this.overlay = null;
    this.actors = null; // cast.js: players, ball
    this.hidden = null; // ids of parts left out of the picture (they still cast shadows)
    this.turf = { a: [0.042, 0.088, 0.024], b: [0.064, 0.122, 0.034], mow: 0, wear: 0.25, sheen: 0 };
    this.bowl = [90, 70];
    this.skinGlow = 0.9;
    this.setLight({});
    const L = (vs, fs) => new Program(gl, vs, fs, this.low);
    this.pWorld = L(SH.WORLD_VS, SH.WORLD_FS);
    this.pMany = L(SH.MANY_VS, SH.WORLD_FS);
    this.pDepth = L(SH.DEPTH_VS, SH.DEPTH_FS);
    this.pDepthMany = L(SH.DEPTH_MANY_VS, SH.DEPTH_FS);
    this.pSky = L(SH.SKY_VS, SH.SKY_FS);
    this.pBill = L(SH.BILL_VS, SH.BILL_FS);
    this.makeTextures();
    this.shapes = {};
    Object.entries(shapes()).forEach(([k, list]) => (this.shapes[k] = list.map((g) => this.buffer(g))));
    this.closeFans = this.low ? null : new CloseFans(this);
    this.quad = this.rawBuffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    this.quadVao = this.vao(() => this.attr(0, 2, gl.FLOAT, false, 8, 0));
    this.fx = new WeatherFx(this);
    this.dirty = true;
  }

  // ── Small GL helpers ───────────────────────────────────────────────────────
  rawBuffer(data) {
    const gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }
  attr(i, size, type, norm, stride, off, div = 0) {
    const gl = this.gl;
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, type, norm, stride, off);
    if (div) gl.vertexAttribDivisor(i, div);
  }
  vao(fn) {
    const gl = this.gl, v = gl.createVertexArray();
    gl.bindVertexArray(v);
    fn();
    gl.bindVertexArray(null);
    return v;
  }
  worldAttrs() {
    const gl = this.gl;
    this.attr(0, 3, gl.FLOAT, false, STRIDE, 0);
    this.attr(1, 3, gl.BYTE, true, STRIDE, 12);
    this.attr(2, 1, gl.UNSIGNED_BYTE, false, STRIDE, 15);
    this.attr(3, 2, gl.FLOAT, false, STRIDE, 16);
    this.attr(4, 4, gl.UNSIGNED_BYTE, true, STRIDE, 24);
  }
  /** A Geo on the card. */
  buffer(g) {
    if (!g.count) return null;
    const vbo = this.rawBuffer(g.bytes());
    return { vbo, count: g.count, vao: this.vao(() => this.worldAttrs()) };
  }
  copies(shape, buf) {
    const gl = this.gl;
    return this.vao(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, shape.vbo);
      this.worldAttrs();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      this.attr(5, 3, gl.FLOAT, false, COPY, 0, 1);
      this.attr(6, 4, gl.UNSIGNED_BYTE, true, COPY, 12, 1);
      this.attr(7, 4, gl.UNSIGNED_BYTE, true, COPY, 16, 1);
    });
  }
  free(b) {
    if (!b) return;
    if (b.vbo) this.gl.deleteBuffer(b.vbo);
    if (b.vao) this.gl.deleteVertexArray(b.vao);
  }
  depthMap(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    let col = null;
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      // some drivers want a colour picture too
      col = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, col);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, col, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, col, w, h };
  }
  /** The picture we draw into before smoothing its edges. */
  canvas(w, h) {
    const gl = this.gl;
    if (this.pic?.w === w && this.pic.h === h) return this.pic;
    if (!this.pic) {
      this.pic = { tex: gl.createTexture(), depth: gl.createRenderbuffer(), fbo: gl.createFramebuffer() };
      this.pSoft = new Program(gl, SH.SOFTEN_VS, SH.SOFTEN_FS);
    }
    const p = Object.assign(this.pic, { w, h });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, p.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindRenderbuffer(gl.RENDERBUFFER, p.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, p.depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) this.soften = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return p;
  }
  makeTextures() {
    const gl = this.gl, S = this.low ? 1024 : 2048;
    this.sunMap = this.depthMap(S, S);
    this.topMap = this.depthMap(1024, 1024);
    this.nearMap = this.depthMap(1024, 1024);
    const tex = (w, fmt, data, wrap, inner = fmt) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, w, 0, fmt, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      return t;
    };
    this.noise = tex(128, gl.RGBA, noiseBytes(128), gl.REPEAT);
    this.glyph = tex(ATLAS, gl.RED, glyphAtlas(), gl.CLAMP_TO_EDGE, gl.R8);
    // a plain "no trails" picture until the weather makes one
    const none = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, none);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 4, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    this.noTrail = none;
  }

  // ── Parts ──────────────────────────────────────────────────────────────────
  setParts(list) {
    const want = new Set(list.map((p) => p.id));
    for (const [id, p] of this.parts) if (!want.has(id)) this.dropPart(id, p);
    this.queue = list.filter((p) => this.parts.get(p.id)?.key !== p.key);
    this.total = this.queue.length;
  }
  dropPart(id, p) {
    this.free(p.solid);
    this.free(p.clear);
    p.blocks.forEach((b) => {
      [b.seats, b.fans, b.under].forEach((c) => {
        if (!c?.vaos) return;
        this.gl.deleteBuffer(c.vbo);
        c.vaos.forEach((v) => v && this.gl.deleteVertexArray(v));
      });
    });
    p.trees.forEach((t) => {
      this.gl.deleteBuffer(t.vbo);
      this.gl.deleteVertexArray(t.vao);
    });
    this.parts.delete(id);
    this.dirty = true;
    this.lampsDirty = true;
  }
  /** Build waiting parts for up to `ms`. True while there are more. */
  pump(ms = 14) {
    if (!this.queue.length) return false;
    const t0 = Date.now();
    do this.buildPart(this.queue.shift());
    while (this.queue.length && Date.now() - t0 < ms);
    return this.queue.length > 0;
  }
  buildPart(d) {
    const out = new Out(this);
    d.build(out);
    const old = this.parts.get(d.id);
    if (old) this.dropPart(d.id, old);
    const gl = this.gl;
    const lists = (c, keep) => (c && c.n ? { vbo: this.rawBuffer(c.bytes()), n: c.n, vaos: [null, null], raw: keep ? c.bytes().slice() : null } : null);
    if (this.closeFans) this.closeFans.stale = true;
    const p = {
      key: d.key,
      solid: (this.lawn?.learn?.(d.id, out.solid), this.buffer(out.solid)),
      clear: this.buffer(out.clear),
      blocks: out.crowd.blocks.filter((b) => b.seats || b.fans).map((b) => ({ mid: b.mid, r: b.r, kind: b.kind, seat: b.seat, seats: lists(b.seats), fans: lists(b.fans, !!this.closeFans), under: b.under?.n ? { bytes: b.under.bytes().slice(), n: b.under.n } : null })),
      trees: [], lamps: out.lamps, flags: out.flags, shadow: d.shadow !== false, inTop: d.inTop !== false,
      ...bounds(out.solid, out.clear),
    };
    [0, 1, 2].forEach((k) => {
      const l = out.trees.filter((t) => t[4] === k);
      if (!l.length) return;
      const c = new Copies();
      l.forEach(([x, y, z, h, , color, yaw, fat]) => {
        const q = rgb(color);
        c.put(x, y, z, q[0], q[1], q[2], 1, yaw, Math.min(1, h / 2 / 12), Math.max(0, Math.min(1, fat)), 0);
      });
      const vbo = this.rawBuffer(c.bytes());
      p.trees.push({ kind: k, n: c.n, vbo, vao: this.copies(this.shapes[`tree${k}`][0], vbo) });
    });
    gl.bindVertexArray(null);
    this.parts.set(d.id, p);
    this.onBuilt?.(d.id, p);
    this.dirty = true;
    this.lampsDirty = true;
  }
  /** A part's solid shape again, for working out what a finger is on. */
  shapeOf(d) {
    const out = new Out(this);
    d.build(out);
    return out.solid;
  }
  counts() {
    let tris = 0, seats = 0, fans = 0;
    this.parts.forEach((p) => {
      tris += ((p.solid?.count || 0) + (p.clear?.count || 0)) / 3;
      p.blocks.forEach((b) => {
        seats += b.seats?.n || 0;
        fans += b.fans?.n || 0;
      });
    });
    return { parts: this.parts.size, tris, seats, fans };
  }

  // ── Light ──────────────────────────────────────────────────────────────────
  /**
   * night 0..1 · dusk 0..1 (sun low and warm) · cloud 0..1 · lights 0..1 (how
   * far up the floodlights are) · fog 0..1.
   */
  setLight(o) {
    const n = o.night || 0, k = o.dusk || 0, c = o.cloud || 0, f = o.fog || 0;
    this.light = { night: n, dusk: k, cloud: c, lights: o.lights ?? n, fog: f };
    const day = 1 - n;
    const sun = mix3(mix3([3.1, 2.8, 2.35], [2.7, 1.45, 0.62], k), [0.13, 0.17, 0.27], n);
    this.sunCol = sun.map((v) => v * (1 - c * 0.86));
    const amb = mix3(mix3([0.62, 0.76, 1.0], [0.62, 0.55, 0.66], k), [0.045, 0.062, 0.115], n);
    this.sky = mix3(amb, amb.map((v, i) => v * 0.35 + [0.78, 0.80, 0.84][i] * (0.06 + 0.86 * day)), c);
    this.gnd = mix3([0.34, 0.33, 0.28], [0.03, 0.032, 0.042], n).map((v) => v * (1 - k * 0.3));
    let low = mix3(mix3([0.62, 0.74, 0.86], [0.95, 0.58, 0.36], k), [0.030, 0.042, 0.075], n);
    let high = mix3(mix3([0.17, 0.36, 0.72], [0.22, 0.25, 0.46], k), [0.007, 0.012, 0.032], n);
    const grey = [0.60, 0.635, 0.67].map((v) => v * (0.05 + 0.95 * day) * (1 - k * 0.25));
    low = mix3(low, grey, c * 0.9);
    high = mix3(high, grey.map((v) => v * 0.72), c * 0.92);
    if (f) {
      const g = [0.66, 0.69, 0.72].map((v) => v * (0.07 + 0.93 * day));
      low = mix3(low, g, f);
      high = mix3(high, g, f * 0.9);
    }
    // The lights catch the fog and the rain inside the ground
    low = low.map((v, i) => v + [0.17, 0.18, 0.19][i] * this.light.lights * n * Math.max(f, c * 0.12));
    this.low3 = low;
    this.high3 = high;
    this.fogK = lerp(1 / 950, 1 / 105, f) * (1 + c * 0.5);
    this.fogFrom = lerp(260, 12, Math.min(1, f * 1.4));
    // Towards the sun (or the moon): round from the south-west, low at dusk
    const el = lerp(lerp(0.84, 0.26, k), 0.95, n);
    const dir = norm3([-0.62 * Math.cos(el) * (1 + 0.5 * k), Math.sin(el), 0.70 * Math.cos(el)]);
    if (!this.sunDir || dot3(dir, this.sunDir) < 0.99995) {
      this.sunDir = dir;
      this.dirty = true;
    }
  }

  // ── Drawing ────────────────────────────────────────────────────────────────
  drawWorldDepth(prog, planes, clearToo) {
    const gl = this.gl;
    prog.m4("uModel", IDENTITY).f("uGrow", this.grow);
    for (const p of this.parts.values()) {
      if (!p.shadow || (planes && !inView(planes, p.x, p.y, p.z, p.r))) continue;
      if (clearToo && !p.inTop) continue;
      prog.f("uGrow", p.grow ?? this.grow);
      if (p.solid) {
        gl.bindVertexArray(p.solid.vao);
        gl.drawArrays(gl.TRIANGLES, 0, p.solid.count);
      }
      if (clearToo && p.clear) {
        gl.bindVertexArray(p.clear.vao);
        gl.drawArrays(gl.TRIANGLES, 0, p.clear.count);
      }
    }
  }
  drawTreesDepth(vp) {
    const gl = this.gl;
    this.pDepthMany.use().m4("uVP", vp);
    for (const p of this.parts.values())
      p.trees.forEach((t) => {
        gl.bindVertexArray(t.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, this.shapes[`tree${t.kind}`][0].count, t.n);
      });
  }
  intoMap(map, vp, fn) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo);
    if (!map.col) gl.drawBuffers([gl.NONE]);
    gl.viewport(0, 0, map.w, map.h);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3);
    this.pDepth.use().m4("uVP", vp);
    fn();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  drawMaps() {
    const R = this.sunBox, [ax, , az] = this.sunAt;
    const D = Math.max(320, R * 1.32);
    const eye = [ax + this.sunDir[0] * D, this.sunDir[1] * D, az + this.sunDir[2] * D];
    this.sunM = mul(ortho(-R, R, -R, R, D - 260 * Math.max(1, R / 200), D + 300 * Math.max(1, R / 200)), lookAt(eye, [ax, 0, az], [0, 1, 0]));
    this.intoMap(this.sunMap, this.sunM, () => {
      this.drawWorldDepth(this.pDepth, frustum(this.sunM));
      this.drawTreesDepth(this.sunM);
    });
    const T = Math.min(R, 260);
    this.topM = mul(ortho(-T, T, -T, T, 1, 160), lookAt([ax, 150, az], [ax, 0, az], [0, 0, -1]));
    this.intoMap(this.topMap, this.topM, () => this.drawWorldDepth(this.pDepth, null, true));
    this.dirty = false;
  }
  /** The uniforms every lit program shares. */
  common(p) {
    const L = this.light;
    p.v3("uEye", this.eye).v3("uSunDir", this.sunDir).v3("uSunCol", this.sunCol).v3("uSky", this.sky).v3("uGnd", this.gnd);
    p.v3("uLow", this.low3).v3("uHigh", this.high3).f("uFogK", this.fogK).f("uFogFrom", this.fogFrom);
    p.f("uTime", this.time % 3600).f("uNight", L.night).f("uFlood", L.lights).f("uWet", this.fx.wet).f("uSnow", this.fx.snow);
    p.m4("uShadowM", this.sunM).m4("uTopM", this.topM).m4("uNearM", this.nearM || this.sunM).f("uNear", this.nearM ? 1 : 0);
    p.v4("uBowl", this.bowl[0], this.bowl[1], 3.3, this.skinGlow);
    p.v4("uTexel", 1 / this.sunMap.w, 1 / this.topMap.w, 1 / this.nearMap.w, 0);
    p.i("uShadow", 0).i("uTop", 1).i("uNearMap", 2).i("uNoise", 3).i("uGlyph", 4).i("uTrail", 5);
    p.m4("uVP", this.vp);
    return p;
  }
  bindTextures() {
    const gl = this.gl;
    [this.sunMap.tex, this.topMap.tex, this.nearMap.tex, this.noise, this.glyph, this.fx.trailTex || this.noTrail].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
  }
  camera(w, h) {
    const { eye, at, fov, roll } = this.view;
    this.eye = eye;
    const d = Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]);
    const near = Math.max(0.12, Math.min(this.nearMost || 3, d * 0.02));
    this.aspect = w / h;
    // fov is the shorter side's angle when the picture is upright, else the height's
    this.fovY = this.aspect < 1 ? 2 * Math.atan(Math.tan(fov / 2) / Math.max(0.62, this.aspect)) : fov;
    this.proj = perspective(this.fovY, this.aspect, near, this.far || 1400);
    const up = roll ? [Math.sin(roll), Math.cos(roll), 0] : [0, 1, 0];
    this.viewM = lookAt(eye, at, up);
    this.vp = mul(this.proj, this.viewM);
    this.right = [this.viewM[0], this.viewM[4], this.viewM[8]];
    this.up = [this.viewM[1], this.viewM[5], this.viewM[9]];
    this.fwd = norm3(sub3(at, eye));
    this.planes = frustum(this.vp);
  }
  /** ox, oy: where on the canvas the picture goes (from its bottom left), when it doesn't fill it; full: the whole canvas, blanked first. */
  render(outW, outH, dt = 0, ox = 0, oy = 0, full = null) {
    const gl = this.gl;
    const x0 = this.soften ? 0 : ox, y0 = this.soften ? 0 : oy;
    const pic = this.soften ? this.canvas(Math.round(outW * this.finer), Math.round(outH * this.finer)) : null;
    const w = this.soften ? pic.w : outW, h = this.soften ? pic.h : outH;
    this.time += dt;
    this.camera(w, h);
    gl.disable(gl.CULL_FACE);
    gl.depthFunc(gl.LEQUAL);
    if (this.dirty) this.drawMaps();
    this.fx.advance(dt);
    if (this.actors) {
      // a sharper shadow picture of just the players, round where the camera looks
      const c = this.actors.focus(), r = this.actors.reach || 30;
      const eye = [c[0] + this.sunDir[0] * 60, this.sunDir[1] * 60, c[2] + this.sunDir[2] * 60];
      this.nearM = mul(ortho(-r, r, -r, r, 5, 130), lookAt(eye, [c[0], 0, c[2]], [0, 1, 0]));
      this.intoMap(this.nearMap, this.nearM, () => this.actors.depth(this.nearM));
    } else this.nearM = null;

    if (this.soften) gl.bindFramebuffer(gl.FRAMEBUFFER, pic.fbo);
    if (full) gl.viewport(0, 0, full[0], full[1]);
    gl.clearColor(0, 0, 0, 1);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.viewport(x0, y0, w, h);
    this.bindTextures();

    const shown = [];
    for (const [id, p] of this.parts) if (!this.hidden?.has(id) && inView(this.planes, p.x, p.y, p.z, p.r)) shown.push(p);
    const eye = this.eye;
    shown.sort((a, b) => Math.hypot(a.x - eye[0], a.z - eye[2]) - a.r - (Math.hypot(b.x - eye[0], b.z - eye[2]) - b.r));

    // Players first: they're in front of nearly everything
    if (this.actors) this.actors.draw();

    const W = this.common(this.pWorld.use());
    this.surface(W);
    W.m4("uModel", IDENTITY).f("uAlpha", 1);
    shown.forEach((p) => {
      if (!p.solid) return;
      W.f("uGrow", p.grow ?? this.grow);
      gl.bindVertexArray(p.solid.vao);
      gl.drawArrays(gl.TRIANGLES, 0, p.solid.count);
    });
    this.actors?.props?.draw(W);
    this.lawn?.draw(W);

    const Q = this.common(this.pMany.use());
    this.surface(Q);
    Q.f("uAlpha", 1).v2("uHop", this.hop[0], this.hop[1]).v2("uGone", this.gone[0], this.gone[1]);
    // (the seats fans have left are only put on the card once somebody has gone)
    const close = Math.min(...this.gone) < 1.12 ? this.closeFans : null;
    close?.pick(shown, eye);
    const left = this.gone[0] > 0.001 || this.gone[1] > 0.001;
    [["seats", 0], ...(Math.min(...this.gone) < 1.12 ? [["fans", 1]] : []), ...(left ? [["under", 3]] : [])].forEach(([what, kind]) => {
      Q.i("uKind", kind).v4("uClose", ...(close && kind === 1 ? close.at : [0, 0, 0]), close && kind === 1 ? close.reach : 0);
      shown.forEach((p) =>
        p.blocks.length && Q.f("uGrow", p.grow ?? this.grow) &&
        p.blocks.forEach((b) => {
          const c = b[what];
          if (!c || !inView(this.planes, b.mid[0], b.mid[1], b.mid[2], b.r)) return;
          if (!c.vbo) Object.assign(c, { vbo: this.rawBuffer(c.bytes), vaos: [null, null], bytes: null });
          const d = Math.hypot(b.mid[0] - eye[0], b.mid[1] - eye[1], b.mid[2] - eye[2]) - b.r * 0.6;
          const zoomed = d * Math.tan(this.fovY / 2) * 2.4; // far but magnified counts as near
          const far = zoomed > (this.low ? NEAR_COPY * 0.45 : NEAR_COPY) ? 1 : 0;
          const shape = this.shapes[what === "fans" ? b.kind : b.seat || "seat"][far];
          if (!c.vaos[far]) c.vaos[far] = this.copies(shape, c.vbo);
          gl.bindVertexArray(c.vaos[far]);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, shape.count, c.n);
        })
      );
    });
    Q.v4("uClose", 0, 0, 0, 0);
    if (close?.reach) {
      Q.i("uKind", 1).f("uGrow", this.grow);
      close.draw();
    }
    Q.i("uKind", 2);
    shown.forEach((p) =>
      p.trees.length && Q.f("uGrow", p.grow ?? this.grow) &&
      p.trees.forEach((t) => {
        gl.bindVertexArray(t.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, this.shapes[`tree${t.kind}`][0].count, t.n);
      })
    );

    // The sky fills what's left
    this.pSky.use().v3("uRight", this.right).v3("uUp", this.up).v3("uFwd", this.fwd).v2("uHalf", Math.tan(this.fovY / 2) * this.aspect, Math.tan(this.fovY / 2));
    this.pSky.v3("uLow", this.low3).v3("uHigh", this.high3).v3("uSunDir", this.sunDir).v3("uSunCol", this.sunCol).f("uNight", this.light.night).f("uTime", this.time % 3600);
    this.pSky.f("uCloud", Math.max(this.light.cloud, this.light.fog)).i("uNoise", 3);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // See-through things, furthest first
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    if (this.overlay) this.overlay.draw(this);
    W.use();
    for (let i = shown.length - 1; i >= 0; i--) {
      const p = shown[i];
      if (!p.clear) continue;
      W.f("uGrow", p.grow ?? this.grow);
      gl.bindVertexArray(p.clear.vao);
      gl.drawArrays(gl.TRIANGLES, 0, p.clear.count);
    }
    this.drawHalos(shown);
    if (this.labels) this.labels.draw(this);
    this.actors?.props?.confetti();
    this.fx.drawFalling();
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (this.soften) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (full) gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.viewport(ox, oy, outW, outH);
      gl.disable(gl.DEPTH_TEST);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pic.tex);
      this.pSoft.use().i("uPic", 0).v2("uPx", 1 / w, 1 / h);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.bindVertexArray(null);
  }
  surface(p) {
    const t = this.turf;
    p.v3("uGrassA", t.a).v3("uGrassB", t.b).v4("uTurf", t.mow, t.wear, t.sheen, this.fx.heavy).f("uLive", this.live).f("uGrow", this.grow);
    p.v4("uTrailBox", this.fx.box[0], this.fx.box[1], this.fx.trailTex ? 1 : 0, 0);
    return p;
  }
  drawHalos(shown) {
    const lit = this.light.lights, gl = this.gl;
    if (this.lampsDirty) {
      this.lampsDirty = false;
      if (this.halo) this.free(this.halo);
      const v = [];
      this.parts.forEach((p) => p.lamps.forEach(([q, size, color]) => {
        const c = rgb(color).map((x) => x / 255);
        [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => v.push(q[0], q[1], q[2], a * size, b * size, a, b, c[0], c[1], c[2], 0.5));
      }));
      this.halo = null;
      if (v.length) {
        const vbo = this.rawBuffer(new Float32Array(v));
        this.halo = { vbo, count: v.length / 11, vao: this.vao(() => this.billAttrs()) };
      }
    }
    void shown;
    if (!this.halo || lit <= 0.02) return;
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    this.pBill.use().m4("uVP", this.vp).v3("uRight", this.right).v3("uUp", this.up).f("uScale", 1).f("uAlpha", lit * (0.35 + 0.65 * this.light.night)).i("uKind", 1).i("uGlyph", 4);
    gl.bindVertexArray(this.halo.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.halo.count);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  }
  billAttrs() {
    const gl = this.gl;
    this.attr(0, 3, gl.FLOAT, false, 44, 0);
    this.attr(1, 2, gl.FLOAT, false, 44, 12);
    this.attr(2, 2, gl.FLOAT, false, 44, 20);
    this.attr(3, 4, gl.FLOAT, false, 44, 28);
  }
  /** Where a world point is on screen: [x, y] 0..1 from the top left, and how far. */
  project(x, y, z) {
    const m = this.vp;
    if (!m) return null;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0) return null;
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5, 0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5, w];
  }
  /** The ray under a point of the screen (0..1). */
  ray(fx, fy) {
    const tx = (fx * 2 - 1) * Math.tan(this.fovY / 2) * this.aspect, ty = (1 - fy * 2) * Math.tan(this.fovY / 2);
    return { o: this.eye, d: norm3([0, 1, 2].map((i) => this.fwd[i] + this.right[i] * tx + this.up[i] * ty)) };
  }
  destroy() {
    for (const [id, p] of [...this.parts]) this.dropPart(id, p);
    this.actors?.destroy?.();
    this.fx.destroy();
    const gl = this.gl;
    [this.sunMap, this.topMap, this.nearMap].forEach((m) => {
      gl.deleteTexture(m.tex);
      gl.deleteFramebuffer(m.fbo);
      if (m.col) gl.deleteTexture(m.col);
    });
    [this.noise, this.glyph, this.noTrail].forEach((t) => gl.deleteTexture(t));
    if (this.pic) {
      gl.deleteTexture(this.pic.tex);
      gl.deleteRenderbuffer(this.pic.depth);
      gl.deleteFramebuffer(this.pic.fbo);
    }
    this.parts.clear();
  }
}

/** The ball round everything a part draws. */
function bounds(...gs) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  gs.forEach((g) => {
    for (let i = 0; i < g.count; i++)
      for (let k = 0; k < 3; k++) {
        const v = g.f32[i * 7 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
  });
  if (lo[0] > hi[0]) return { x: 0, y: 0, z: 0, r: 1e6 };
  return { lo, hi, x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 8 };
}
