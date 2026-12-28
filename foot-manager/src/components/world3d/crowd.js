/**
 * crowd.js — the many copies of a few small shapes: seats, people in the
 * stands, trees. Each copy is 20 bytes (where, colour, which way and who),
 * kept in blocks so the ones out of view, or too far to tell, cost little.
 */
import { Geo } from "./geo";
import { M } from "./materials";

export const COPY = 20;
export class Copies {
  constructor() {
    this.cap = 1024;
    this.n = 0;
    this.buf = new ArrayBuffer(this.cap * COPY);
    this.f = new Float32Array(this.buf);
    this.b = new Uint8Array(this.buf);
  }
  put(x, y, z, r, g, b, a, f0, f1, f2, f3) {
    if (this.n === this.cap) {
      this.cap *= 2;
      const o = this.b;
      this.buf = new ArrayBuffer(this.cap * COPY);
      this.f = new Float32Array(this.buf);
      this.b = new Uint8Array(this.buf);
      this.b.set(o);
    }
    const i = this.n++, q = i * 5, p = i * COPY + 12, F = this.f, B = this.b;
    F[q] = x; F[q + 1] = y; F[q + 2] = z;
    B[p] = r > 255 ? 255 : r; B[p + 1] = g > 255 ? 255 : g; B[p + 2] = b > 255 ? 255 : b; B[p + 3] = a * 255;
    B[p + 4] = f0 * 255; B[p + 5] = f1 * 255; B[p + 6] = f2 * 255; B[p + 7] = f3 * 255;
  }
  bytes() {
    return this.b.subarray(0, this.n * COPY);
  }
}

const NO_TRIM = [1, 1, 1];
const turn = (a) => {
  const t = a / (Math.PI * 2);
  return t - Math.floor(t);
};
const who = (phase, guest) => (Math.floor(Math.max(0, Math.min(0.999, phase)) * 127) * 2 + (guest ? 1 : 0) + 0.4) / 255;
/** The places in one stand or bend: seats and fans, in blocks between gangways. */
export class CrowdLists {
  constructor() {
    this.blocks = [];
  }
  block(mid, r, kind, comfort = 1) {
    const b = { mid, r, kind, seat: `seat${comfort > 1 ? comfort : ""}`, seats: null, fans: null, under: null };
    this.blocks.push(b);
    return b;
  }
  /** `trim`: the second colour, for the seats that have one (0..1 each). */
  seat(b, x, y, z, yaw, r, g, bl, trim = NO_TRIM) {
    if (!b.seats) b.seats = new Copies();
    b.seats.put(x, y, z, r, g, bl, 1, turn(yaw), trim[0], trim[1], trim[2]);
  }
  /** `guest`: one of the away side's. Kept in the last bit of the phase, with who he is in the rest. */
  fan(b, x, y, z, yaw, r, g, bl, phase, skin, hair, size, guest = false) {
    if (!b.fans) b.fans = new Copies();
    b.fans.put(x, y, z, r, g, bl, who(phase, guest), turn(yaw), skin, hair, size);
  }
  /** The seat a fan is in: only drawn once they have left it. */
  under(b, x, y, z, yaw, r, g, bl, trim, phase, guest) {
    if (!b.under) b.under = new Copies();
    b.under.put(x, y, z, r, g, bl, who(phase, guest), turn(yaw), trim[0], trim[1], trim[2]);
  }
}

// ── The shapes ───────────────────────────────────────────────────────────────
/** A moulded seat: curved back and shell, facing +z, standing on the step. */
function seatNear() {
  const g = new Geo(256);
  g.use(M.SEAT, "#FFFFFF", 1);
  const w = 0.215;
  // back, bent round the sitter
  g.sheet(4, 3, (s, t) => {
    const u = (s - 0.5) * 2;
    return [u * w, 0.42 + t * 0.42, -0.2 - t * 0.05 + (u * u) * 0.05];
  }, { k: (s, t) => 0.72 + 0.28 * t });
  g.sheet(3, 2, (s, t) => {
    const u = (s - 0.5) * 2;
    return [u * w, 0.40 + u * u * 0.02 + (t === 0 ? -0.03 : 0), 0.22 - t * 0.42];
  }, { k: () => 0.9 });
  g.use(M.SEAT, "#8A9096", 0.55);
  g.quad([-0.05, 0, 0], [0.05, 0, 0], [0.05, 0.4, 0], [-0.05, 0.4, 0]);
  return g;
}
function seatFar() {
  const g = new Geo(16);
  g.use(M.SEAT, "#FFFFFF", 0.96);
  g.quad([-0.22, 0.38, -0.2], [0.22, 0.38, -0.2], [0.22, 0.84, -0.25], [-0.22, 0.84, -0.25], { n: [0, 0.35, 0.94] });
  g.use(M.SEAT, "#D8D8D8", 0.9);
  g.quad([-0.22, 0.4, 0.2], [0.22, 0.4, 0.2], [0.22, 0.4, -0.2], [-0.22, 0.4, -0.2], { n: [0, 1, 0] });
  return g;
}

/**
 * Better seats (clubSystems SEAT_TIERS): 2 padded, on a dark cushion with a
 * tall back; 3 leather, with a headrest and armrests; 4 wide executive
 * chairs, dark leather with the seat's colour as piping. Grey parts take the
 * seat's own colour, yellow ones (no blue) the second colour.
 */
function comfySeat(tier, far) {
  const g = new Geo(far ? 64 : 256), w = [0, 0, 0.23, 0.25, 0.285][tier], top = [0, 0, 0.94, 1.02, 1.08][tier];
  const own = "#FFFFFF", pad = "#4A4A4A", trim = "#FFFF00";
  const box = (c, x0, y0, z0, x1, y1, z1, k = 1) => {
    g.use(M.SEAT, c, k);
    if (far) {
      g.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
      g.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    } else g.box(x0, y0, z0, x1, y1, z1);
  };
  const lap = tier === 2 ? pad : tier === 3 ? own : pad, back = tier === 4 ? pad : own;
  box(lap, -w, 0.36, -0.2, w, tier === 2 ? 0.47 : 0.5, 0.24);
  const head = tier === 2 ? top : top - 0.2;
  box(back, -w, 0.46, -0.32, w, head, -0.2);
  if (tier > 2) box(tier === 4 ? own : trim, -w * 0.86, head, -0.33, w * 0.86, top, -0.18);
  else box(trim, -w, head, -0.32, w, head + 0.05, -0.2);
  if (tier > 2) [-1, 1].forEach((k) => box(tier === 4 ? trim : pad, k * w - 0.03, 0.4, -0.24, k * w + 0.03, 0.66, 0.2));
  if (!far) box(pad, -0.06, 0, -0.08, 0.06, 0.36, 0.04, 0.6);
  return g;
}

/**
 * A supporter. The material byte says which part: 0 coat, 1 skin, 2 hair or
 * hat, 3 legs, 4 arms, 5 hands. uv = the z and y a point moves to with the
 * arms thrown up.
 */
function fan(near, standing) {
  const g = new Geo(512);
  const h0 = standing ? 0.82 : 0.46; // hips
  const same = (p) => [p[2], p[1]];
  const part = (id) => ((g.mat = id), (g.c = [255, 255, 255]), (g.k = 255));
  const loft = (id, rows, seg, up) => {
    part(id);
    g.sheet(seg, rows.length - 1, (s, t) => {
      const r = rows[Math.round(t * (rows.length - 1))], a = -s * Math.PI * 2;
      return [r[3] + Math.cos(a) * r[1], r[0], (r[4] || 0) + Math.sin(a) * r[2]];
    }, { close: true, uv: (s, t, p) => (up ? up(p) : same(p)) });
  };
  if (near) {
    loft(0, [[h0 - 0.06, 0.17, 0.13, 0], [h0 + 0.2, 0.175, 0.125, 0], [h0 + 0.44, 0.2, 0.12, 0], [h0 + 0.56, 0.09, 0.08, 0], [h0 + 0.57, 0.01, 0.01, 0]], 7);
    loft(1, [[h0 + 0.54, 0.05, 0.05, 0], [h0 + 0.62, 0.085, 0.09, 0, 0.01], [h0 + 0.72, 0.1, 0.11, 0, 0.01], [h0 + 0.8, 0.075, 0.085, 0, 0.01], [h0 + 0.83, 0.01, 0.01, 0]], 7);
    loft(2, [[h0 + 0.68, 0.106, 0.09, 0, -0.03], [h0 + 0.77, 0.108, 0.115, 0, -0.012], [h0 + 0.845, 0.07, 0.08, 0, -0.01], [h0 + 0.86, 0.01, 0.01, 0]], 7);
    [-1, 1].forEach((k) => {
      const sh = h0 + 0.46, lift = (p) => [p[2] * 0.4 + 0.04, sh + (sh - p[1]) * 1.05 + 0.02];
      loft(4, [[h0 + 0.12, 0.045, 0.05, k * 0.225, 0.12], [h0 + 0.3, 0.05, 0.055, k * 0.25, 0.03], [sh, 0.06, 0.065, k * 0.205, 0]], 5, lift);
      part(5);
      g.ball(k * 0.2, h0 + 0.1, 0.16, 0.05, 0.05, 0.05, 5, 3);
      // the hand goes up with the arm
      const from = g.count - 5 * 3 * 6;
      for (let i = from; i < g.count; i++) {
        const f = i * 7, y = g.f32[f + 1], z = g.f32[f + 2];
        g.f32[f + 4] = z * 0.4; g.f32[f + 5] = sh + (sh - y) * 1.05;
      }
    });
    if (standing) [-1, 1].forEach((k) => loft(3, [[0, 0.06, 0.09, k * 0.09, 0.02], [0.45, 0.065, 0.07, k * 0.09], [h0, 0.085, 0.1, k * 0.085]], 5));
    else {
      part(3);
      [-1, 1].forEach((k) => {
        g.box(k * 0.09 - 0.07, 0.4, 0, k * 0.09 + 0.07, 0.54, 0.42);
        g.box(k * 0.09 - 0.055, 0, 0.32, k * 0.09 + 0.055, 0.42, 0.44);
      });
      fixUV(g);
    }
  } else {
    loft(0, [[standing ? 0.1 : h0 - 0.06, 0.18, 0.14, 0], [h0 + 0.44, 0.23, 0.13, 0], [h0 + 0.57, 0.06, 0.05, 0]], 4);
    loft(1, [[h0 + 0.55, 0.075, 0.08, 0], [h0 + 0.74, 0.1, 0.1, 0]], 4);
    loft(2, [[h0 + 0.7, 0.11, 0.115, 0, -0.01], [h0 + 0.85, 0.05, 0.06, 0]], 4);
    if (!standing) {
      part(3);
      g.box(-0.15, 0.38, 0.05, 0.15, 0.54, 0.42);
      fixUV(g);
    }
  }
  return g;
}
/** Boxes come with uv in metres: put back "stays where it is". */
function fixUV(g) {
  for (let i = 0; i < g.count; i++) {
    if (g.u8[i * 28 + 15] !== 3) continue;
    g.f32[i * 7 + 4] = g.f32[i * 7 + 2];
    g.f32[i * 7 + 5] = g.f32[i * 7 + 1];
  }
}

/** Trees about 1 high (scaled by the copy): round, tall, fir. */
export function treeShape(kind) {
  const g = new Geo(1024);
  g.use(M.WOOD, "#6A513A", 0.8);
  g.cyl(0, 0, 0, 0.42, 0.035, 0.022, 6, { top: false });
  g.use(M.LEAF, "#C8C8C8", 1);
  if (kind === 2) {
    for (let i = 0; i < 4; i++) {
      const y = 0.16 + i * 0.2, r = 0.26 - i * 0.055;
      g.use(M.LEAF, [200 - i * 6, 200, 200], 0.75 + i * 0.08);
      g.cyl(0, 0, y, y + 0.32, r, 0.01, 9, { top: false });
    }
  } else {
    const blobs = kind === 1 ? [[0, 0.62, 0, 0.17, 0.34]] : [[0, 0.62, 0, 0.25, 0.24], [0.15, 0.52, 0.06, 0.17, 0.15], [-0.14, 0.55, -0.07, 0.18, 0.16], [0.02, 0.5, -0.17, 0.16, 0.14], [-0.03, 0.78, 0.06, 0.16, 0.15]];
    blobs.forEach(([x, y, z, r, h], i) => {
      g.use(M.LEAF, [185 + (i % 3) * 22, 200, 200], 0.92);
      g.ball(x, y, z, r, h, r, 9, 6, 0.42, i + kind * 9);
    });
  }
  return g;
}

export const shapes = () => ({
  seat: [seatNear(), seatFar()],
  seat2: [comfySeat(2, false), comfySeat(2, true)],
  seat3: [comfySeat(3, false), comfySeat(3, true)],
  seat4: [comfySeat(4, false), comfySeat(4, true)],
  sit: [fan(true, false), fan(false, false)],
  stand: [fan(true, true), fan(false, true)],
  tree0: [treeShape(0)],
  tree1: [treeShape(1)],
  tree2: [treeShape(2)],
});
