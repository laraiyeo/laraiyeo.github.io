/**
 * props.js — the things a scene (engine/scenes.js) brings on: the trophy, the
 * platform it is lifted on, the confetti, and the cones of the warm-up. Made
 * the first time they are needed; drawn by engine.js with the world's shader.
 *
 * The trophies are shapes of our own (a cup, an urn, a bowl, a column with a
 * ball on top, a plate), not copies of real ones.
 */
import * as SH from "./shaders";
import { M } from "./materials";
import { Geo, luma, tone } from "./geo";
import { Program } from "./program";
import { fitName, putText } from "./glyphs";
import { readable } from "./spec";
import { handOf, rgb01 } from "./figure";
import { STAGE } from "../../engine/scenes";

const GOLD = "#E2AE3C", SILVER = "#C9CED6";
const wx = (x) => x - 52.5, wz = (y) => y - 34;
const SX = wx(STAGE.x), SZ = wz(STAGE.y);

/** Turned on a lathe: [height, radius] from the foot up. */
const turned = (g, rows, seg = 22, flute = 0) =>
  g.sheet(seg, rows.length - 1, (s, t) => {
    const r = rows[Math.round(t * (rows.length - 1))], a = -s * Math.PI * 2, k = r[1] * (1 + (r[2] ? flute * Math.cos(a * 12) : 0));
    return [Math.cos(a) * k, r[0], Math.sin(a) * k];
  }, { close: true });

/** A trophy about 0.6 m tall, standing on y = 0. look: { shape, metal, size, seed } (scenes.js trophyLook) */
export function trophyMesh(look = {}, ribbon = ["#C8102E", "#FFFFFF"]) {
  const g = new Geo(4096), metal = look.metal === "gold" ? GOLD : SILVER, trim = look.metal === "gold" ? SILVER : GOLD;
  const foot = (h, r) => {
    g.use(M.WOOD, "#2A1D16", 0.9);
    turned(g, [[0, 0.001], [0, r], [h * 0.8, r], [h, r * 0.9], [h, 0.001]]);
    g.use(M.METAL, trim);
    turned(g, [[h * 0.25, r * 1.01], [h * 0.25, r * 1.02], [h * 0.6, r * 1.02], [h * 0.6, r * 1.01]]);
  };
  const handles = (y0, y1, r0, r1, out) => {
    g.use(M.METAL, trim);
    [-1, 1].forEach((k) => {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12, a = t * Math.PI;
        pts.push([k * (r0 + (r1 - r0) * t + Math.sin(a) * out), y0 + (y1 - y0) * t + Math.sin(a * 2) * 0.012, 0]);
      }
      g.pipe(pts, 0.011, 7);
    });
  };
  const lid = (y, r) => {
    g.use(M.METAL, metal);
    turned(g, [[y, r], [y + 0.02, r * 1.03], [y + 0.055, r * 0.7], [y + 0.075, r * 0.2], [y + 0.09, 0.012]]);
    g.use(M.METAL, trim);
    g.ball(0, y + 0.11, 0, 0.022, 0.026, 0.022, 10, 8);
  };
  const S = look.shape || "cup";
  if (S === "urn") {
    foot(0.07, 0.085);
    g.use(M.METAL, metal);
    turned(g, [[0.07, 0.07], [0.09, 0.03], [0.14, 0.024], [0.17, 0.045, 1], [0.25, 0.10, 1], [0.34, 0.122, 1], [0.42, 0.105, 1], [0.48, 0.07], [0.52, 0.062], [0.56, 0.085], [0.565, 0.075], [0.5, 0.045]], 28, 0.05);
    handles(0.27, 0.53, 0.108, 0.07, 0.085);
  } else if (S === "bowl") {
    foot(0.09, 0.12);
    g.use(M.METAL, metal);
    turned(g, [[0.09, 0.085], [0.11, 0.035], [0.15, 0.03], [0.18, 0.06, 1], [0.23, 0.14, 1], [0.30, 0.185, 1], [0.36, 0.195], [0.372, 0.205], [0.375, 0.19], [0.28, 0.15], [0.22, 0.06]], 30, 0.04);
    handles(0.22, 0.35, 0.135, 0.195, 0.05);
    lid(0.375, 0.17);
  } else if (S === "column") {
    foot(0.09, 0.095);
    g.use(M.METAL, metal);
    turned(g, [[0.09, 0.07], [0.12, 0.05], [0.18, 0.036, 1], [0.28, 0.03, 1], [0.36, 0.045, 1], [0.41, 0.07], [0.43, 0.075]], 24, 0.08);
    // three wings hold a ball
    [0, 1, 2].forEach((i) => {
      const a = (i / 3) * Math.PI * 2 + 0.5, pts = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, r = 0.055 + Math.sin(t * Math.PI) * 0.05 + t * 0.02;
        pts.push([Math.cos(a) * r, 0.24 + t * 0.26, Math.sin(a) * r]);
      }
      g.pipe(pts, 0.012, 6);
    });
    g.use(M.METAL, trim);
    g.ball(0, 0.53, 0, 0.088, 0.088, 0.088, 18, 14);
  } else if (S === "plate") {
    // held up on its edge
    foot(0.035, 0.09);
    const disc = (r0, r1, z0, z1) => g.sheet(36, 1, (s, t) => { const a = -s * Math.PI * 2, r = r0 + (r1 - r0) * t; return [Math.cos(a) * r, 0.27 + Math.sin(a) * r, z0 + (z1 - z0) * t]; }, { close: true });
    g.use(M.METAL, metal);
    disc(0.001, 0.15, 0.012, 0.016); disc(0.17, 0.235, 0.02, 0.004); disc(0.235, 0.001, -0.004, -0.012);
    g.use(M.METAL, trim);
    disc(0.15, 0.17, 0.022, 0.022);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.ball(Math.cos(a) * 0.203, 0.27 + Math.sin(a) * 0.203, 0.016, 0.014, 0.014, 0.01, 7, 5); }
  } else {
    foot(0.10, 0.10);
    g.use(M.METAL, metal);
    turned(g, [[0.10, 0.075], [0.12, 0.03], [0.155, 0.022], [0.17, 0.036], [0.185, 0.022], [0.21, 0.05, 1], [0.27, 0.088, 1], [0.36, 0.108, 1], [0.46, 0.118], [0.50, 0.128], [0.505, 0.118], [0.40, 0.095], [0.26, 0.03]], 28, 0.035);
    handles(0.25, 0.46, 0.08, 0.118, 0.075);
    if ((look.seed || 0) % 2) lid(0.5, 0.115);
  }
  // Ribbons in the winners' colours, tied where the handles are
  if (S === "cup" || S === "urn" || S === "bowl") {
    const y = S === "bowl" ? 0.27 : 0.34, r = S === "bowl" ? 0.2 : 0.165;
    [-1, 1].forEach((k) => [0, 1].forEach((n) => {
      g.use(M.FABRIC, ribbon[n % ribbon.length] || "#FFFFFF", 0.95);
      g.sheet(1, 7, (s, t) => [k * (r + 0.012 * n) + (s - 0.5) * 0.026 + k * 0.02 * Math.sin(t * 5 + n), y - t * (0.24 + n * 0.05), 0.014 * (n ? 1 : -1) + 0.018 * Math.sin(t * 7 + n * 2)]);
    }));
  }
  return g;
}

/** The platform, its backdrop, the plinth and the carpet between them. */
export function stageMesh(info) {
  const g = new Geo(8192), c = info.colors?.[0] || "#C8102E", d = info.colors?.[1] || "#FFFFFF";
  const { w, d: deep, h, step } = STAGE, x0 = SX - w / 2, x1 = SX + w / 2, zb = SZ - deep / 2, zf = SZ + deep / 2, zm = SZ - 0.15;
  g.use(M.PAINT, "#20252C");
  g.box(x0, 0, zb, x1, h, zf);
  g.use(M.PAINT, "#2B313A");
  g.box(x0, h, zb, x1, h + step, zm);
  // Carpet on both levels, and out to the plinth
  g.use(M.FABRIC, tone(c, 0.85), 0.95);
  g.floor(x0 + 0.08, zm + 0.02, x1 - 0.08, zf - 0.06, h + 0.012);
  g.floor(x0 + 0.08, zb + 0.06, x1 - 0.08, zm - 0.04, h + step + 0.012);
  const px = wx(info.plinth.x), pz = wz(info.plinth.y);
  g.floor(px - 1.5, zf, px + 0.9, pz + 1.0, 0.04);
  // A lit edge and the name along the front
  g.use(M.GLOW, luma(d) > 0.3 ? d : "#FFE9A8", 0.75);
  g.box(x0, h - 0.035, zf, x1, h - 0.005, zf + 0.015);
  g.box(x0, h + step - 0.03, zm, x1, h + step - 0.005, zm + 0.012);
  const name = String(info.name || "WINNERS").toUpperCase();
  g.use(M.TEXT, "#F4F6F8", 1);
  putText(g, fitName(name, w * 0.9, 0.2), [SX, h * 0.47, zf + 0.02], [1, 0, 0], [0, 1, 0], 0.2, w * 0.9);
  // Backdrop
  const top = h + step + 2.35, zz = zb - 0.12;
  g.use(M.PAINT, c);
  g.box(x0 - 0.1, 0, zz - 0.12, x1 + 0.1, top, zz);
  g.use(M.PAINT, tone(c, 0.72));
  for (let i = 0; i < 9; i++) {
    const a = x0 + (i + 0.15) * (w / 9);
    g.quad([a, 0.4, zz + 0.008], [a + 0.42, 0.4, zz + 0.008], [a + 1.05, top, zz + 0.008], [a + 0.63, top, zz + 0.008]);
  }
  g.use(M.STEEL, "#D9DEE4");
  g.box(x0 - 0.14, top, zz - 0.14, x1 + 0.14, top + 0.07, zz + 0.03);
  g.use(M.TEXT, readable("#FFFFFF", c), 1);
  putText(g, fitName(name, w * 0.92, 0.42), [SX, top - 0.33, zz + 0.016], [1, 0, 0], [0, 1, 0], 0.42, w * 0.92);
  // The plinth it waits on
  g.use(M.PAINT, "#F1F2F4");
  g.box(px - 0.24, 0, pz - 0.24, px + 0.24, 0.98, pz + 0.24);
  g.use(M.PAINT, c);
  g.box(px - 0.28, 0.98, pz - 0.28, px + 0.28, 1.04, pz + 0.28);
  // Two confetti cannons
  [-1, 1].forEach((k) => {
    g.use(M.STEEL, "#3A4047");
    g.at(SX + k * (w / 2 + 0.7), 0, SZ + 0.6, 0, (q) => {
      q.box(-0.16, 0, -0.16, 0.16, 0.22, 0.16);
      q.bar([0, 0.2, 0], [-k * 0.22, 0.95, 0.05], 0.09, 10);
    });
  });
  return g;
}

function conesMesh() {
  const g = new Geo(2048);
  [-1, 1].forEach((k) => [28, 44].forEach((ax) => [0, 1, 2].forEach((j) => {
    const x = k * (52.5 - ax) + (ax === 28 ? k * 0.6 : -k * 0.6), z = -34 + 9 + j * 2.4;
    g.use(M.PAINT, j % 2 ? "#F4D21F" : "#F2662B");
    g.at(x, 0, z, 0, (q) => {
      q.box(-0.11, 0.02, -0.11, 0.11, 0.035, 0.11);
      q.cyl(0, 0, 0.035, 0.27, 0.075, 0.015, 9);
    });
  })));
  return g;
}

/** A training cone, big enough to steer by, with a white band; its colour says how that gate went. */
export const CONE_TONES = { next: "#FFC928", good: "#22C55E", bad: "#E5484D", plain: "#FF6A1A" };
function coneMesh(tone) {
  const g = new Geo(1024);
  g.use(M.PAINT, tone);
  g.box(-0.2, 0, -0.2, 0.2, 0.035, 0.2);
  const r = (y) => 0.15 - (y - 0.035) * 0.19, seg = (a, b) => g.cyl(0, 0, a, b, r(a), r(b), 14);
  seg(0.035, 0.27);
  seg(0.42, 0.66);
  g.use(M.PAINT, "#F6F7F2");
  seg(0.27, 0.42);
  return g;
}

/** Rotation about y, then to a place, `s` times the size (column by column). */
const placed = (x, y, z, yaw = 0, s = 1, tilt = 0) => {
  const c = Math.cos(yaw), n = Math.sin(yaw), a = Math.cos(tilt), b = Math.sin(tilt);
  return new Float32Array([c * s, 0, -n * s, 0, n * b * s, a * s, c * b * s, 0, n * a * s, -b * s, c * a * s, 0, x, y, z, 1]);
};
const HERE = placed(0, 0, 0);

export class SceneProps {
  constructor(engine) {
    this.e = engine;
    this.made = new Map();
    this.list = [];
    this.cones = []; // a drill's gates: [{ x, z, state }]
  }
  get(key, build) {
    let b = this.made.get(key);
    if (!b) {
      const e = this.e;
      b = e.buffer(build());
      e.gl.bindVertexArray(null);
      this.made.set(key, b);
    }
    return b;
  }
  /** What to draw at this moment of a scene (null: nothing). */
  step(cast, st) {
    this.list = (this.cones || []).map((c) => {
      const tone = CONE_TONES[c.state] || CONE_TONES.plain;
      return [this.get(`cone${tone}`, () => coneMesh(tone)), placed(c.x, 0, c.z)];
    });
    this.blast = null;
    if (!st) return;
    if (st.kind === "walkout") this.list.push([this.get("cones", conesMesh), HERE]);
    const info = st.stage;
    if (!info) return;
    const sig = JSON.stringify([info.name, info.colors, info.look]);
    this.list.push([this.get(`stage${sig}`, () => stageMesh(info)), HERE]);
    const cup = this.get(`cup${sig}`, () => trophyMesh(info.look, info.colors || undefined)), T = st.trophy, p = T?.by != null && cast.people.get(T.by), s = info.look?.size || 1;
    if (p) {
      const a = handOf(p.f.m, 1), b = handOf(p.f.m, -1), up = (a[1] + b[1]) / 2;
      // between the hands, a little in front of the chest when it's low
      const f = up < 1.7 + (p.y || 0) ? 0.05 : 0;
      const to = [(a[0] + b[0]) / 2 + Math.sin(p.yaw) * f, up - 0.05, (a[2] + b[2]) / 2 + Math.cos(p.yaw) * f];
      if (this.by !== T.by && this.was) this.pass = 0;
      this.by = T.by;
      this.pass = Math.min(1, (this.pass ?? 1) + 0.05);
      const k = this.pass, q = this.was && k < 1 ? this.was.map((v, i) => v + (to[i] - v) * k) : to;
      this.was = q;
      this.list.push([cup, placed(q[0], q[1], q[2], p.yaw, s)]);
    } else if (T?.x != null) {
      this.was = [wx(T.x), T.z || 0, wz(T.y)];
      this.list.push([cup, placed(...this.was, 0, s)]);
    }
    if (st.confetti != null) this.blast = { t: st.confetti, colors: info.colors, gold: info.look?.metal !== "silver" };
  }
  depth(prog) {
    const gl = this.e.gl;
    this.list.forEach(([b, m]) => {
      prog.m4("uModel", m);
      gl.bindVertexArray(b.vao);
      gl.drawArrays(gl.TRIANGLES, 0, b.count);
    });
  }
  /** With the world's own program already in use. */
  draw(W) {
    if (!this.list.length) return;
    W.f("uGrow", 1);
    this.depth(W);
    W.m4("uModel", HERE);
  }
  /** Paper in the air (and then on the grass). Drawn among the see-through things. */
  confetti() {
    if (!this.blast) return;
    const e = this.e, gl = e.gl, N = e.low ? 700 : 1700;
    if (!this.pPaper) {
      this.pPaper = new Program(gl, SH.PAPER_VS, SH.PAPER_FS);
      const v = new Float32Array(N * 36);
      let i = 0, s = 977;
      const r = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff), ((s >> 8) & 0xffff) / 65535);
      for (let k = 0; k < N; k++) {
        const a = [r(), r(), r(), r()];
        [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => {
          v.set([...a, x, y], i);
          i += 6;
        });
      }
      const vbo = e.rawBuffer(v);
      this.paper = { vbo, count: N * 6, vao: e.vao(() => { e.attr(0, 4, gl.FLOAT, false, 24, 0); e.attr(1, 2, gl.FLOAT, false, 24, 16); }) };
    }
    const c = this.blast.colors || ["#C8102E", "#FFFFFF"], lit = 0.35 + 0.65 * (1 - e.light.night) + 0.45 * e.light.lights;
    const p = this.pPaper.use();
    p.m4("uVP", e.vp).f("uT", this.blast.t).f("uLit", Math.min(1.1, lit)).v4("uFrom", SX, STAGE.h, SZ, STAGE.w / 2 + 0.75).v2("uWind", e.fx.wind?.[0] || 0, e.fx.wind?.[1] || 0);
    p.v3("uA", rgb01(c[0])).v3("uB", rgb01(c[1] || "#FFFFFF")).v3("uC", rgb01(this.blast.gold ? "#F3C64B" : "#E8ECF2"));
    gl.depthMask(true);
    gl.bindVertexArray(this.paper.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.paper.count);
    gl.depthMask(false);
  }
  destroy() {
    this.made.forEach((b) => this.e.free(b));
    this.made.clear();
    if (this.paper) this.e.free(this.paper);
  }
}
