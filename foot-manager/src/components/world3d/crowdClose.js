/**
 * crowdClose.js: the fans right in front of the camera, with a real body (the
 * players' own, in a long top and trousers) in place of the plain shapes of
 * crowd.js. Only the nearest few: picked again whenever the camera has moved,
 * and the shader (MANY_VS, uClose) leaves out their plain copies.
 */
import { COPY } from "./crowd";
import { hairPiece, jointsOf, PART, piece, POSES, VERTEX, zero } from "./figure";
import { Geo } from "./geo";
import { BINDS, JOINTS } from "./rig";

const REACH = 10, FURTHEST = 24, MOST = 100; // metres (zoomed in: further), and how many at once
/** What MANY_VS calls the parts: 1 skin, 2 hair, 3 legs, 4 what goes up with the arms, 5 hands, 6 in its own colour. */
const AS = { [PART.HEAD]: 1, [PART.SKIN]: 1, [PART.HAIR]: 2, [PART.SHORTS]: 3, [PART.SHIRT]: 4, [PART.HAND]: 5, [PART.BOOT]: 6, [PART.EYE]: 6 };
const WHITE = [255, 255, 255], SKIN = [232, 220, 214], SHOE = [38, 36, 38], EYES = [44, 34, 30];

/** Joint matrices for the points as they were modelled (arms out), not as he rests. */
function posed(P) {
  const m = jointsOf(P, 0, 0, 0, 0, 0.945), o = new Float32Array(JOINTS * 12);
  for (let j = 0; j < JOINTS; j++) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const a = j * 12 + r * 4, b = j * 12 + c;
    o[a + c] = m[a] * BINDS[b] + m[a + 1] * BINDS[b + 4] + m[a + 2] * BINDS[b + 8] + (c === 3 ? m[a + 3] : 0);
  }
  return o;
}
/** One fan: uv = the z and y each point goes to with the arms thrown up. */
export function closeFan(kind) {
  const down = kind === "sit" ? { ...POSES.sit(0, 0), spine: 0.14, headY: 0, la: [0.5, 0.02], ra: [0.5, 0.02], lf: 0.8, rf: 0.8 } : { ...zero(), la: [0.06, 0.06], ra: [0.06, 0.06], lf: 0.3, rf: 0.3, lt: [0, 0.05], rt: [0, 0.05] };
  const up = { ...down, spine: down.spine - 0.05, head: -0.12, la: [2.75, 0.06], ra: [2.75, 0.06], lf: 0.35, rf: 0.35 };
  const A = posed(down), B = posed(up);
  const g = new Geo(2048), index = [];
  const add = (p, parts) => {
    const s = new Int16Array(p.v.buffer), n8 = new Int8Array(p.v.buffer), v = p.v, at = new Map();
    const put = (i) => {
      if (at.has(i)) return at.get(i);
      const o = i * VERTEX, P = [0, 1, 2].map((k) => s[(o >> 1) + k] / 8000), N = [0, 1, 2].map((k) => n8[o + 8 + k] / 127), sum = v[o + 16] + v[o + 17] + v[o + 18] + v[o + 19] || 1;
      const go = (M, r, q, one) => {
        let t = 0;
        for (let k = 0; k < 4; k++) {
          const w = v[o + 16 + k], m = v[o + 12 + k] * 12 + r * 4;
          if (w) t += (w / sum) * (M[m] * q[0] + M[m + 1] * q[1] + M[m + 2] * q[2] + M[m + 3] * one);
        }
        return t;
      };
      const n = [0, 1, 2].map((r) => go(A, r, N, 0)), l = Math.hypot(...n) || 1, part = v[o + 11];
      g.mat = AS[part];
      g.c = part === PART.BOOT ? SHOE : part === PART.EYE ? EYES : AS[part] === 1 || part === PART.HAND ? SKIN : WHITE;
      g.v(go(A, 0, P, 1), go(A, 1, P, 1), go(A, 2, P, 1), n[0] / l, n[1] / l, n[2] / l, go(B, 2, P, 1), go(B, 1, P, 1), g.c === SKIN ? Math.max(170, v[o + 7]) : v[o + 7]);
      at.set(i, g.count - 1);
      return g.count - 1;
    };
    for (let t = 0; t < p.i.length; t += 3) if (parts.includes(v[p.i[t] * VERTEX + 11])) index.push(put(p.i[t]), put(p.i[t + 1]), put(p.i[t + 2]));
  };
  add(piece("wear1"), [PART.SHIRT, PART.SHORTS]);
  add(piece("body1"), [PART.HEAD, PART.SKIN, PART.HAND, PART.BOOT, PART.EYE]);
  add(hairPiece("short", 1), [PART.HAIR]);
  return { g, index: new Uint16Array(index) };
}

export class CloseFans {
  constructor(e) {
    this.e = e;
    this.kinds = {};
    this.at = [0, 0, 0];
    this.reach = 0;
    this.stale = true;
  }
  shape(kind) {
    if (this.kinds[kind]) return this.kinds[kind];
    const { e } = this, gl = e.gl, { g, index } = closeFan(kind);
    const k = { vbo: e.rawBuffer(g.bytes()), who: e.rawBuffer(new Uint8Array(COPY)), ibo: gl.createBuffer(), count: index.length, n: 0, copies: new Uint8Array(MOST * COPY) };
    k.vao = e.copies(k, k.who);
    gl.bindVertexArray(k.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, k.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return (this.kinds[kind] = k);
  }
  /** Who is near enough: `blocks` of the parts in the picture, each fan list with its own bytes (`raw`). */
  pick(parts, eye) {
    const reach = Math.min(FURTHEST, REACH / Math.max(0.2, Math.tan(this.e.fovY / 2) * 2.4));
    const moved = Math.hypot(eye[0] - this.at[0], eye[1] - this.at[1], eye[2] - this.at[2]);
    const key = parts.length;
    if (!this.stale && moved < 0.6 && Math.abs(reach - this.asked) < 0.6 && key === this.key) return;
    Object.assign(this, { stale: false, at: [eye[0], eye[1], eye[2]], asked: reach, key });
    const near = [];
    parts.forEach((p) => p.blocks.forEach((b) => {
      const c = b.fans;
      if (!c?.raw || Math.hypot(b.mid[0] - eye[0], b.mid[1] - eye[1], b.mid[2] - eye[2]) - b.r > reach) return;
      const f = new Float32Array(c.raw.buffer);
      for (let i = 0; i < c.n; i++) {
        const d = Math.hypot(f[i * 5] - eye[0], f[i * 5 + 1] - eye[1], f[i * 5 + 2] - eye[2]);
        if (d < reach) near.push([d, b.kind, c.raw, i * COPY]);
      }
    }));
    this.reach = near.length ? reach : 0;
    if (near.length > MOST) {
      near.sort((a, b) => a[0] - b[0]);
      this.reach = (near[MOST - 1][0] + near[MOST][0]) / 2;
      near.length = MOST;
    }
    Object.values(this.kinds).forEach((k) => (k.n = 0));
    near.forEach(([, kind, raw, o]) => {
      const k = this.shape(kind);
      k.copies.set(raw.subarray(o, o + COPY), k.n++ * COPY);
    });
    const gl = this.e.gl;
    Object.values(this.kinds).forEach((k) => {
      if (!k.n) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, k.who);
      gl.bufferData(gl.ARRAY_BUFFER, k.copies.subarray(0, k.n * COPY), gl.DYNAMIC_DRAW);
    });
  }
  draw() {
    const gl = this.e.gl;
    Object.values(this.kinds).forEach((k) => {
      if (!k.n) return;
      gl.bindVertexArray(k.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, k.count, gl.UNSIGNED_SHORT, 0, k.n);
    });
  }
}
