/** labels.js — lettering that floats over things and always faces the camera: names, prices, weeks left. */
import { eachLetter, lineWidth, plain } from "./glyphs";

export class Labels {
  constructor() {
    this.list = []; // { p: [x,y,z], text, size (points), color, back, bar: 0..1, barColor } | { p, star: true, size }
  }
  draw(e) {
    if (!this.list.length) return;
    const gl = e.gl, back = [], ink = [];
    const quad = (out, p, x0, y0, x1, y1, uv, c) => [[x0, y0, uv[0], uv[1]], [x1, y0, uv[2], uv[1]], [x1, y1, uv[2], uv[3]], [x0, y0, uv[0], uv[1]], [x1, y1, uv[2], uv[3]], [x0, y1, uv[0], uv[3]]].forEach(([x, y, u, v]) => out.push(p[0], p[1], p[2], x, y, u, v, c[0], c[1], c[2], c[3]));
    const none = [-1, -1, -1, -1];
    // a five-pointed star, fanned out from its middle
    const star = (p, cy, R, c) => {
      const at = (i) => [Math.sin((i * Math.PI) / 5) * R * (i % 2 ? 0.46 : 1), cy + Math.cos((i * Math.PI) / 5) * R * (i % 2 ? 0.46 : 1)];
      for (let i = 0; i < 10; i++) [[0, cy], at(i), at(i + 1)].forEach(([x, y]) => back.push(p[0], p[1], p[2], x, y, -1, -1, c[0], c[1], c[2], c[3]));
    };
    const far = (l) => Math.hypot(l.p[0] - e.eye[0], l.p[1] - e.eye[1], l.p[2] - e.eye[2]);
    [...this.list].sort((a, b) => far(b) - far(a)).forEach((l) => {
      const px = (2 * far(l) * Math.tan(e.fovY / 2)) / (e.height || 600); // a pixel there, in metres
      if (l.star) {
        const R = Math.max(0.2, (l.size || 8) * px * (e.dpr || 1));
        star(l.p, R * 1.1, R * 1.42, [0.03, 0.04, 0.06, 0.85]);
        star(l.p, R * 1.1, R, l.color || [1, 0.79, 0.16, 1]);
        return;
      }
      const h = Math.max(0.28, (l.size || 8) * px * (e.dpr || 1)), text = plain(l.text), w = lineWidth(text) * h, up = h * (l.bar == null ? 0.9 : 2);
      const W = Math.max(w / 2 + h * 0.6, l.bar == null ? 0 : h * 2.6), c = l.back || [0.03, 0.04, 0.06, 0.78];
      quad(back, l.p, -W, l.bar == null ? up - h * 0.95 : 0, W, up + h * 0.95, none, c);
      if (l.bar != null) {
        const b = W - h * 0.35, y = h * 0.35;
        quad(back, l.p, -b, y, b, y + h * 0.45, none, [1, 1, 1, 0.2]);
        quad(back, l.p, -b, y, -b + 2 * b * Math.max(0.04, Math.min(1, l.bar)), y + h * 0.45, none, l.barColor || [1, 0.72, 0.16, 1]);
      }
      // letters: the same pen as the signs round the ground
      eachLetter(text, h, (x, y, a, b, cell) => quad(ink, l.p, x - a, up + y - b, x + a, up + y + b, cell, l.color || [1, 1, 1, 1]));
    });
    const put = (v, kind) => {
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
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
      e.pBill.use().m4("uVP", e.vp).v3("uRight", e.right).v3("uUp", e.up).f("uScale", 1).f("uAlpha", 1).i("uKind", kind).i("uGlyph", 4);
      gl.drawArrays(gl.TRIANGLES, 0, v.length / 11);
    };
    gl.disable(gl.DEPTH_TEST);
    put(back, 0);
    put(ink, 2);
    gl.enable(gl.DEPTH_TEST);
  }
}
