/**
 * pitch.js — the playing area and everything round it inside the stands:
 * grass, goals, flags, dugouts, tunnel, boards, floodlight masts and screens.
 */
import { M } from "./materials";
import { tone } from "./geo";
import { HALF_L, HALF_W, bend, standRun, tunnelOf } from "./spec";
import { putText, fitName } from "./glyphs";
import { readable } from "./spec";
import { roofLine } from "./roofs";
import { nameBoard } from "./bowl";

const lerp = (a, b, t) => a + (b - a) * t;
export const SPONSORS = ["NORTHGATE", "VOLTA ENERGY", "HARBOUR BANK", "KESTREL AIR", "PIXELWORKS", "MERIDIAN", "OAK & ANVIL", "SUNDIAL", "TRAILBLAZE", "BLUEPEAK", "FERNLEY", "QUAYSIDE"];
const BOARD_C = ["#12315E", "#B4252B", "#0E6B4C", "#1B1E24", "#E2A21B", "#5B2C86", "#0F7FA8", "#E8EAED"];

/** The grass: a flat sheet, finely cut so its light and wear vary (painted in the shader). */
export function buildPitch(g, spec) {
  const X = HALF_L + 9.4, Z = HALF_W + 8.4;
  g.use(M.PITCH, "#4E7F33");
  g.floor(-X, -Z, X, Z, 0.02);
  // The grass goes on to the foot of a stand that curves away from it
  Object.values(spec.stands).forEach((S) => {
    if (!S.bow) return;
    const run = standRun(S), n = 16, at = (i, d) => run.at(i / n, (Q, s) => [d == null ? -bend(Q, s) - 0.2 : d, 0.02]);
    for (let i = 0; i < n; i++) g.quad(at(i), at(i + 1), at(i + 1, -0.2), at(i, -0.2), { n: [0, 1, 0] });
  });
}

export function buildGoals(g, cl) {
  [-1, 1].forEach((k) => {
    const x = k * HALF_L, w = 3.66, h = 2.44, d = 2.0;
    g.use(M.PAINT, "#FFFFFF");
    g.bar([x, 0, -w], [x, h, -w], 0.06, 8);
    g.bar([x, 0, w], [x, h, w], 0.06, 8);
    g.bar([x, h, -w - 0.05], [x, h, w + 0.05], 0.06, 8);
    g.use(M.STEEL, "#8D949B");
    [-1, 1].forEach((s) => g.pipe([[x, h, s * w], [x + k * 0.9, h - 0.05, s * (w + 0.05)], [x + k * (d + 0.6), 0, s * (w + 0.1)]], 0.022, 4));
    g.bar([x + k * (d + 0.6), 0.03, -w - 0.1], [x + k * (d + 0.6), 0.03, w + 0.1], 0.03, 4);
    // The net, sagging a little
    cl.use(M.NET, "#F4F6F7", 0.9);
    const back = (s, t) => {
      const z = lerp(-w, w, s), sag = Math.sin(Math.PI * s) * 0.12;
      if (t < 0.35) return [x + k * lerp(0, 0.95, t / 0.35), h - 0.05 - Math.sin((t / 0.35) * Math.PI) * 0.06, z];
      const q = (t - 0.35) / 0.65;
      return [x + k * (lerp(0.95, d + 0.6, q) + Math.sin(q * Math.PI) * 0.12 + sag * q), (h - 0.05) * (1 - q), z];
    };
    cl.sheet(10, 10, back);
    [-1, 1].forEach((s) => cl.sheet(4, 6, (a, t) => [x + k * a * lerp(0.95, d + 0.6, 1 - t), t * (h - 0.05), s * w], { uv: (a, t) => [a * 2.4, t * 2.4] }));
  });
  // Corner flags
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
    g.use(M.PAINT, "#F6F7F2");
    g.bar([a * HALF_L, 0, b * HALF_W], [a * HALF_L, 1.5, b * HALF_W], 0.025, 5);
  });
}

const BOARD_D = -1.15; // the boards stand this far in front of a stand's front wall
/** Without a stand on that side, the boards stand on a straight line of their own. */
const bareSide = (key) => {
  const end = key === "east" || key === "west", front = end ? HALF_L + 5.4 : HALF_W + 4.8;
  const r = { north: [1, 0], south: [-1, 0], east: [0, 1], west: [0, -1] }[key], o = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[key];
  return { r, o, front, L: end ? 62 : 98, bow: 0 };
};
const TUNNEL = 3.1; // half the gap left for it

/** Advertising boards along the foot of one side's stand, from end to end, bending with it. */
export function boards(g, spec, key, kind, o = {}) {
  const S = spec.stands[key] || bareSide(key), run = standRun(S), half = S.L / 2 - 0.3;
  const t = o.noDugouts ? null : tunnelOf(spec), runs = t?.side === key ? [[-half, t.u - TUNNEL], [t.u + TUNNEL, half]] : [[-half, half]];
  const given = spec.boardC || [];
  let i = 0;
  runs.forEach(([from, to]) => {
    const n = Math.max(1, Math.round((to - from) / (kind === "led" ? 8 : 6))), W = (to - from) / n;
    for (let q = 0; q < n; q++, i++) {
      // Each board is flat, from one point of the line to the next
      const end = (u) => run.at(u / S.L + 0.5, () => [BOARD_D, 0]), A = end(from + q * W), B = end(from + (q + 1) * W);
      const len = Math.hypot(B[0] - A[0], B[2] - A[2]), r = [(B[0] - A[0]) / len, (B[2] - A[2]) / len], out = [r[1], -r[0]];
      const at = (x, d, y) => [A[0] + r[0] * x + out[0] * d, y, A[2] + r[1] * x + out[1] * d];
      const a = 0, b = len - (kind === "led" ? 0 : 0.12);
      const w = given[i % Math.max(1, given.length)];
      const text = (w && w.name) || (i % 4 === 1 ? spec.name : SPONSORS[(i * 5 + spec.seed + key.length) % SPONSORS.length]);
      const c = (w && w.color) || (i % 4 === 1 ? spec.home[0] : BOARD_C[(i * 3 + spec.seed) % BOARD_C.length]);
      g.use(kind === "led" ? M.LED : M.PAINT, c, 1);
      g.quad(at(a, 0, 0.06), at(b, 0, 0.06), at(b, 0.16, 0.98), at(a, 0.16, 0.98), { u0: from + q * W });
      g.use(M.TEXT, readable("#FFFFFF", c), kind === "led" ? 1 : 0.2);
      const k = 0.026, m = at((a + b) / 2, 0.08, 0.52);
      putText(g, fitName(text, W * 0.86, 0.46), [m[0] - out[0] * k, m[1], m[2] - out[1] * k], [r[0], 0, r[1]], [out[0] * 0.17, 0.985, out[1] * 0.17], 0.46, W * 0.86);
      g.use(M.STEEL, "#3A4047");
      g.quad(at(a, 0.2, 0.0), at(b, 0.2, 0.0), at(b, 0.18, 0.98), at(a, 0.18, 0.98));
      g.quad(at(a, 0.16, 0.98), at(b, 0.16, 0.98), at(b, 0.24, 0.98), at(a, 0.24, 0.98));
      [a + 0.4, b - 0.4].forEach((x) => g.bar(at(x, 0.75, 0.02), at(x, 0.2, 0.8), 0.03, 4));
    }
  });
  return S;
}

/** Curved glass shelters with two rows of seats. */
function dugout(g, cl, x, z, facing, o) {
  g.at(x, 0, z, facing, (q) => {
    const L = 4.6;
    q.use(M.CONCRETE, "#B4B6B6");
    q.box(-L - 0.2, 0, -1.9, L + 0.2, 0.12, 0.5);
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < 9; i++) {
        const u = -L + 0.55 + i * 1.02, d = -0.45 - r * 0.85, y = 0.12 + r * 0.22;
        q.use(M.SEAT, o.home[0]);
        q.box(u - 0.24, y, d - 0.25, u + 0.24, y + 0.42, d + 0.2);
        q.box(u - 0.24, y + 0.42, d - 0.3, u + 0.24, y + 1.0, d - 0.2);
      }
    q.use(M.STEEL, "#E6E9EB");
    const arc = (t) => {
      const a = t * Math.PI * 0.62;
      return [-1.75 + (1 - Math.cos(a)) * 1.65, 0.12 + Math.sin(a) * 2.15];
    };
    for (let i = 0; i <= 4; i++) {
      const u = lerp(-L - 0.1, L + 0.1, i / 4), pts = [];
      for (let k = 0; k <= 8; k++) pts.push([u, arc(k / 8)[1], arc(k / 8)[0]]);
      q.pipe(pts, 0.04, 5);
    }
    q.bar([-L - 0.1, arc(1)[1], arc(1)[0]], [L + 0.1, arc(1)[1], arc(1)[0]], 0.05, 5);
  });
  cl.at(x, 0, z, facing, (q) => {
    const L = 4.6;
    q.use(M.CLEAR, "#BCD3DE", 0.24);
    q.sheet(1, 8, (s, t) => {
      const a = t * Math.PI * 0.62;
      return [lerp(-L, L, s), 0.12 + Math.sin(a) * 2.15, -1.75 + (1 - Math.cos(a)) * 1.65];
    });
  });
}

/** Everything round the touchlines. `o.near`: the side the main camera sits on (its boards stay low / off). */
export function buildPitchside(g, cl, spec, o = {}) {
  const st = spec.stands;
  ["north", "east", "south", "west"].forEach((k) => {
    const kind = st[k]?.boards || (o.match ? "print" : null);
    if (kind) boards(g, spec, k, kind, o);
  });
  // The dugouts are on the south side (where the cameras are, as on television), the tunnel in whichever stand has it
  if (o.noDugouts) return;
  const z = HALF_W + 4.5;
  dugout(g, cl, -13.5, z, Math.PI, spec);
  dugout(g, cl, 13.5, z, Math.PI, spec);
  const t = tunnelOf(spec);
  if (t) {
    // A canopy out over the grass from the foot of the stand (z runs into it)
    const reach = Math.abs(t.x * t.o[0] + t.z * t.o[1]) - (t.o[0] ? HALF_L : HALF_W);
    g.at(t.x, 0, t.z, Math.atan2(t.o[0], t.o[1]), (q) => {
      q.use(M.PAINT, spec.home[0]);
      q.box(-2.4, 2.35, -3.4, 2.4, 2.75, 0.2, { bottom: true });
      [-2.4, 2.15].forEach((x) => q.box(x, 0, -3.4, x + 0.25, 2.4, 0.2));
      q.use(M.PAINT, "#14181D", 0.5);
      // (well clear of the wall behind it, or the two flicker into each other from across the pitch)
      q.quad([-2.15, 0.03, -0.45], [2.15, 0.03, -0.45], [2.15, 2.35, -0.45], [-2.15, 2.35, -0.45]);
      q.use(M.TEXT, readable("#FFFFFF", spec.home[0]));
      putText(q, fitName(spec.name, 4.2, 0.24), [0, 2.55, -3.42], [-1, 0, 0], [0, 1, 0], 0.24, 4.2);
      q.use(M.PAINT, tone(spec.home[0], 0.8));
      q.floor(-2, 1.5 - reach, 2, -0.05, 0.035);
    });
  }
}

/** A floodlight mast: a tapering tower with a raked head of lamps. */
export function buildMast(g, x, z, h, o, tier = 4) {
  const a = Math.atan2(-x, -z); // faces the middle of the pitch
  g.at(x, 0, z, a, (q) => {
    q.use(M.CONCRETE, "#A6A9AA");
    q.box(-1.5, 0, -1.5, 1.5, 0.7, 1.5);
    q.use(M.STEEL, "#C8CED3");
    const b = 1.05, t = 0.42, H = h;
    const c = (i, y) => {
      const r = lerp(b, t, y / H), s = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4];
      return [s[0] * r, y, s[1] * r];
    };
    const n = Math.round(H / 3);
    for (let i = 0; i < 4; i++) q.bar(c(i, 0.6), c(i, H), 0.12, 5, 0.08);
    for (let k = 0; k < n; k++)
      for (let i = 0; i < 4; i++) {
        const y0 = 0.6 + ((H - 0.6) * k) / n, y1 = 0.6 + ((H - 0.6) * (k + 1)) / n;
        q.bar(c(i, y0), c(i + 1, y1), 0.045, 4);
        q.bar(c(i, y1), c(i + 1, y1), 0.045, 4);
      }
    const rows = tier >= 4 ? 5 : 3, cols = tier >= 4 ? 7 : 5, w = 1.05;
    for (let r = 0; r < rows; r++) {
      const y = H - 0.4 + r * 1.0, zz = 0.75 + (rows - r) * 0.16;
      q.use(M.STEEL, "#59616A");
      q.bar([(-cols * w) / 2, y, zz - 0.25], [(cols * w) / 2, y, zz - 0.25], 0.07, 4);
      for (let i = 0; i < cols; i++) {
        const u = (i - (cols - 1) / 2) * w;
        q.use(M.STEEL, "#2C3238");
        q.box(u - 0.42, y - 0.36, zz - 0.2, u + 0.42, y + 0.4, zz + 0.04);
        q.use(M.GLOW, "#F6F9FF", 1);
        q.quad([u - 0.36, y - 0.32, zz + 0.1], [u + 0.36, y - 0.32, zz + 0.1], [u + 0.36, y + 0.34, zz + 0.02], [u - 0.36, y + 0.34, zz + 0.02]);
      }
    }
    q.use(M.STEEL, "#59616A");
    [-1, 1].forEach((s) => q.bar([s * cols * w * 0.3, H - 1.6, 0.2], [s * cols * w * 0.3, H + rows - 0.8, 0.8], 0.08, 4));
  });
  if (o.lamp) o.lamp([x + Math.sin(a) * 1.6, h + 1.8, z + Math.cos(a) * 1.6], tier >= 4 ? 13 : 9);
}

/** The top of a covered stand's roof at depth d. */
function roofTop(S, s, d) {
  const line = roofLine(S);
  let best = null;
  for (let i = 0; i <= 40; i++) {
    const p = line(S.style === "shell" ? 0.42 + (i / 40) * 0.58 : i / 40, s);
    if (!best || Math.abs(p[0] - d) < Math.abs(best[0] - d)) best = p;
  }
  return best[1];
}
/** How much steel stands on top of each kind of roof: a screen has to clear it. */
const ON_TOP = { truss: 2.7, goalpost: 6.9, canopy: 3.4, cantilever: 1.7, pylons: 1.7, girders: 3.2, pitched: 1.2 };
/**
 * Where a stand's screen and scoreboard go: { u, w, h, s, d, y, leg }. On a
 * roof they stand on it (`leg`: how far down it is), on an open stand on the
 * wall behind the back row. With both, one to each side of the middle
 * (which also leaves it to a name board).
 */
export function screenSpots(S) {
  const both = S.score && (S.screen || nameBoard(S)), list = [];
  if (S.screen) list.push({ big: true, u: -S.L * 0.25, w: 17, h: 8.6 });
  if (S.score) list.push({ big: false, u: both ? S.L * 0.25 : 0, w: 11, h: 4.2 });
  return list.map((q) => {
    const s = q.u / S.L + 0.5, d = S.cover ? S.r0 + Math.min(3.4, (S.dB - S.r0) * 0.4) : S.type === "rail" ? S.t[0].dE + 0.6 : S.dB - 0.6;
    const foot = S.cover ? roofTop(S, s, d) : S.type === "rail" ? 0 : S.top + 1;
    const leg = S.cover ? ON_TOP[S.style] ?? 1.0 : 2.4 + (S.boxes && S.t.length === 1 ? 2.4 : 0);
    return { ...q, s, d, y: foot + leg, leg };
  });
}

/** Big screens and scoreboards; the picture is drawn by the score the match gives. */
export function buildScreens(g, spec, o = {}) {
  Object.values(spec.stands).forEach((S) => {
    const run = standRun(S);
    screenSpots(S).forEach(({ w, h, s, d, y, leg }) => {
    const at = run.at(s, () => [d, y]), f = run.face(s);
    g.at(at[0], at[1], at[2], Math.atan2(f[0], f[1]), (q) => {
      q.use(M.STEEL, "#2A3037");
      q.box(-w / 2 - 0.35, -0.35, -0.9, w / 2 + 0.35, h + 0.35, 0);
      [-w * 0.32, w * 0.32].forEach((p) => {
        q.box(p - 0.25, -leg - 0.4, -0.7, p + 0.25, -0.3, -0.2);
        if (S.cover) q.bar([p, -leg - 0.3, -2.6], [p, h * 0.4, -0.9], 0.11, 5); // braced from behind
      });
      q.use(M.SCREEN, "#0B1626", 1);
      q.quad([-w / 2, 0, 0.04], [w / 2, 0, 0.04], [w / 2, h, 0.04], [-w / 2, h, 0.04]);
      const sc = o.score || null, c0 = spec.home[0], c1 = (sc && sc.awayColor) || spec.away2[0];
      const bh = h * 0.30;
      q.use(M.SCREEN, c0, 1);
      q.quad([-w / 2 + 0.4, h * 0.36, 0.07], [-w * 0.17, h * 0.36, 0.07], [-w * 0.17, h * 0.36 + bh, 0.07], [-w / 2 + 0.4, h * 0.36 + bh, 0.07]);
      q.use(M.SCREEN, c1, 1);
      q.quad([w * 0.17, h * 0.36, 0.07], [w / 2 - 0.4, h * 0.36, 0.07], [w / 2 - 0.4, h * 0.36 + bh, 0.07], [w * 0.17, h * 0.36 + bh, 0.07]);
      const T = (t, X, Y, H, c, max) => {
        q.use(M.TEXT, c, 1);
        putText(q, String(t), [X, Y, 0.1], [1, 0, 0], [0, 1, 0], H, max);
      };
      T(sc ? sc.home : fitName(spec.name, 4, h * 0.16).slice(0, 3) || "HOM", -w * 0.33, h * 0.51, h * 0.16, readable("#FFFFFF", c0), w * 0.27);
      T(sc ? sc.away : "VIS", w * 0.33, h * 0.51, h * 0.16, readable("#FFFFFF", c1), w * 0.27);
      T(sc ? `${sc.h}-${sc.a}` : "0-0", 0, h * 0.51, h * 0.26, "#FFFFFF", w * 0.3);
      T(sc ? sc.clock : fitName(spec.name, w * 0.8, h * 0.12), 0, h * 0.82, h * 0.13, "#FFD36A", w * 0.85);
      T(sc ? spec.name : "WELCOME", 0, h * 0.17, h * 0.10, "#B9C6D6", w * 0.85);
    });
    });
  });
}
