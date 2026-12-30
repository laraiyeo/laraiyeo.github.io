/**
 * groundMarks.js — what lies on the grass while you play a chance or a drill
 * yourself (components/play/ArcadeStage.js): the ring round your player and
 * what's left in his legs, the arrow the way he's running, where a ball comes
 * down, the circles and lines of a drill. They're part of the world: seen in
 * perspective like the lines of the pitch, with boots and the ball on top.
 *
 * list: things in world metres (x, z as everywhere here):
 *   { type: "ring", x, z, r, stam 0..1, on (being aimed in), way: [x, z] | null }
 *   { type: "zone", x, z, r, color, fill } · { type: "drop", x, z, t 1..0 }
 *   { type: "line", x0, z0, x1, z1, color, w }
 *   { type: "order", x, z, does: "go" | "stay" | "back", way: [x, z] | null }  under the feet of a man the captain has told something
 * Cones stand on it: props.js draws those ({ type: "cone", x, z, state }).
 */
const TAU = Math.PI * 2, Y = 0.035, SEG = 56;
const GOLD = [1, 0.79, 0.16], GREEN = [0.13, 0.77, 0.37], AMBER = [1, 0.72, 0.2], RED = [0.94, 0.3, 0.38], WHITE = [1, 1, 1], DARK = [0.03, 0.05, 0.08];
export const MARK_TONE = { next: GOLD, good: GREEN, bad: RED };
/** What a captain's order looks like: at it, stay, away from it. */
export const ORDER_TONE = { go: GREEN, stay: WHITE, back: AMBER };
export const legsTone = (s) => (s > 0.5 ? GREEN : s > 0.22 ? AMBER : RED);

/** The triangles of a list of marks, 11 numbers a corner (engine.js billAttrs). */
export function markTriangles(list, eye = [0, 20, 40]) {
  const v = [];
  const put = (x, z, y, c, a) => v.push(x, y, z, 0, 0, -1, -1, c[0], c[1], c[2], a);
  /** A band from angle a0, `turn` round, between two radii; soft: it fades out at both edges. */
  const band = (x, z, r0, r1, c, a, a0 = 0, turn = TAU, y = Y) => {
    const n = Math.max(2, Math.ceil((SEG * Math.abs(turn)) / TAU));
    for (let i = 0; i < n; i++) {
      const p = a0 + (turn * i) / n, q = a0 + (turn * (i + 1)) / n, at = (g, r) => [x + Math.sin(g) * r, z + Math.cos(g) * r];
      const [A, B, C, D] = [at(p, r0), at(q, r0), at(q, r1), at(p, r1)];
      [A, B, C, A, C, D].forEach((k) => put(k[0], k[1], y, c, a));
    }
  };
  const disc = (x, z, r, c, a, y = Y - 0.008) => {
    for (let i = 0; i < SEG; i++) {
      const p = (TAU * i) / SEG, q = (TAU * (i + 1)) / SEG;
      put(x, z, y, c, a);
      put(x + Math.sin(p) * r, z + Math.cos(p) * r, y, c, a);
      put(x + Math.sin(q) * r, z + Math.cos(q) * r, y, c, a);
    }
  };
  const strip = (x0, z0, x1, z1, w, c, a, y = Y) => {
    const d = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / d) * (w / 2), nz = ((x1 - x0) / d) * (w / 2);
    [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 + nx, z0 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]].forEach((k) => put(k[0], k[1], y, c, a));
  };
  list.forEach((m) => {
    if (m.type === "ring") {
      const { x, z, r } = m, w = Math.max(0.055, r * (m.on ? 0.075 : 0.055)), a0 = Math.atan2(eye[0] - x, eye[2] - z) + Math.PI; // (it's filled from the far side round)
      disc(x, z, r, DARK, m.on ? 0.34 : 0.16);
      band(x, z, r - w * 0.9, r + w * 0.9, DARK, 0.3, 0, TAU, Y - 0.004);
      band(x, z, r - w * 0.55, r + w * 0.55, WHITE, 0.55);
      band(x, z, r - w * 0.75, r + w * 0.75, legsTone(m.stam), 0.96, a0, -TAU * Math.max(0.004, Math.min(1, m.stam)), Y + 0.006);
      if (m.way) {
        // An arrowhead on the grass, the way he's off
        const [ux, uz] = m.way, k = r * 0.24, f = r + w + k * 0.55, at = (a, b) => [x + ux * a - uz * b, z + uz * a + ux * b];
        [[at(f + k * 1.5, 0), at(f, k * 1.05), at(f + k * 0.45, 0)], [at(f + k * 1.5, 0), at(f + k * 0.45, 0), at(f, -k * 1.05)]].forEach((t) => t.forEach((q) => put(q[0], q[1], Y + 0.006, GOLD, 1)));
      }
    } else if (m.type === "order") {
      const { x, z } = m, c = ORDER_TONE[m.does] || GOLD, r = 0.82;
      disc(x, z, r, DARK, 0.3);
      band(x, z, r - 0.13, r, c, 0.95);
      if (m.way) {
        // An arrow from under his feet, the way he's been sent
        const [ux, uz] = m.way, at = (a, b) => [x + ux * a - uz * b, z + uz * a + ux * b], y = Y + 0.006;
        strip(...at(r + 0.1, 0), ...at(r + 1.15, 0), 0.62, DARK, 0.4, y - 0.003);
        strip(...at(r + 0.1, 0), ...at(r + 1.05, 0), 0.42, c, 1, y);
        [at(r + 2.25, 0), at(r + 0.95, 0.8), at(r + 0.95, -0.8)].forEach((q) => put(q[0], q[1], y, c, 1));
      } else [-0.22, 0.22].forEach((k) => strip(x + k, z - 0.36, x + k, z + 0.36, 0.2, c, 0.95)); // (two bars: stay)
    } else if (m.type === "zone") {
      const c = m.color || GOLD, w = m.w || Math.max(0.06, m.r * 0.05);
      if (m.fill) disc(m.x, m.z, m.r, c, m.fill);
      band(m.x, m.z, m.r - w, m.r + w * 0.2, c, m.a ?? 0.95);
    } else if (m.type === "drop") {
      const r = 0.42 + m.t * 1.5;
      disc(m.x, m.z, 0.2, GOLD, 0.95);
      band(m.x, m.z, r - 0.09, r, GOLD, 0.95);
    } else if (m.type === "line") strip(m.x0, m.z0, m.x1, m.z1, m.w || 0.14, m.color || GOLD, m.a ?? 0.92);
  });
  return new Float32Array(v);
}

/** Drawn by engine.js among the see-through things (World3D.overlay), so people stand in front of it. */
export class GroundMarks {
  constructor() {
    this.list = [];
  }
  draw(e) {
    if (!this.list.length) return;
    const gl = e.gl, v = markTriangles(this.list, e.eye);
    if (!v.length) return;
    if (!this.vbo) {
      this.vbo = gl.createBuffer();
      this.vao = e.vao(() => {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        e.billAttrs();
      });
    }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    e.pBill.use().m4("uVP", e.vp).v3("uRight", e.right).v3("uUp", e.up).f("uScale", 1).f("uAlpha", 1).i("uKind", 0).i("uGlyph", 4);
    gl.drawArrays(gl.TRIANGLES, 0, v.length / 11);
  }
}
