/**
 * scene.js — a tiny 2.5D engine for the club ground.
 *
 * Everything on the map is a list of flat 3D polygons in world units (one
 * plot = 10 units, the ground is 9×9 plots, the stadium sits on the middle
 * 3×3). The renderer rotates the world a quarter-turn at a time, culls faces
 * pointing away, shades them against a fixed light, projects isometrically
 * and paints back to front. Pure JS — no React here, so it's testable.
 */
import {
  STAND_DEFS, STAND_KEYS, CORNER_KEYS, normalizeStand, getStandType, getRoof, getRoofStyle, getWall, totalRows, BUILDINGS,
  ROOF_LIGHT_LUX, pylonCorners,
} from "../../utils/groundBuilder";
import { shade, mix } from "./iso";

export const T = 10;
export const N = 9;
export const WORLD = T * N;
const C30 = Math.cos(Math.PI / 6);

// Stadium footprint and pitch (world units)
export const SX0 = 30, SX1 = 60, SY0 = 30, SY1 = 60;
export const PX0 = 36.4, PX1 = 53.6, PY0 = 39.4, PY1 = 50.6;
const GAP = 0.7;

// Floodlights. Glow radius grows with lux; roof lights shine like Elite LED.
export const lampRadius = (lux) => 2 + lux / 900;
const ELITE_LAMP = "#E9F4FF";
const ROOF_LAMP = ELITE_LAMP;
/** Pylon foot for each corner (inside the stadium footprint's corner). */
export const PYLON_SPOTS = { nw: [SX0 + 1, SY0 + 1], ne: [SX1 - 1, SY0 + 1], sw: [SX0 + 1, SY1 - 1], se: [SX1 - 1, SY1 - 1] };
/**
 * Night glows spaced along a lit roof edge: `at(a)` gives the world point
 * `a` along it, `len` its length. Each is as big as an Elite LED pylon's,
 * a little tighter as they overlap into one band of light.
 */
function roofLightGlows(sc, at, len) {
  const n = Math.max(2, Math.round(len / 4));
  for (let i = 0; i < n; i++) sc.lights.push({ at: at((len * (i + 0.5)) / n), r: lampRadius(ROOF_LIGHT_LUX) * 0.8, roof: true });
}

const hashN = (str) => {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
};

// ─────────────────────────────────────────────────────────────────────────────
// Primitive builders
// ─────────────────────────────────────────────────────────────────────────────

/** Scene accumulator. */
function makeScene() {
  const polys = [];
  const add = (pts, fill, o = {}) => polys.push({ pts, fill, ...o });
  return { polys, add };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Normal from the polygon, flipped to agree with `hint`. */
function faceNormal(pts, hint) {
  const n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
  return hint && dot(n, hint) < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/** Axis-aligned box: 5 visible-candidate faces (no bottom). */
function box(sc, x, y, z, w, d, h, color, o = {}) {
  const X = x + w, Y = y + d, Z = z + h;
  const top = o.top || color;
  sc.add([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], top, { n: [0, 0, 1], ...o.extra });
  sc.add([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], o.front || color, { n: [0, 1, 0], ...o.extra });
  sc.add([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], o.side || color, { n: [1, 0, 0], ...o.extra });
  sc.add([[x, y, z], [X, y, z], [X, y, Z], [x, y, Z]], o.back || color, { n: [0, -1, 0], ...o.extra });
  sc.add([[x, y, z], [x, Y, z], [x, Y, Z], [x, y, Z]], o.side2 || o.side || color, { n: [-1, 0, 0], ...o.extra });
}

/** Box with a pitched roof along x (gables at the x ends) or y. */
function gableHouse(sc, x, y, w, d, h, roofH, wall, roof, alongX = true, extra = {}) {
  box(sc, x, y, 0, w, d, h, wall, { extra });
  if (alongX) {
    const my = y + d / 2;
    sc.add([[x, y, h], [x + w, y, h], [x + w, my, h + roofH], [x, my, h + roofH]], roof, { n: faceNormal([[x, y, h], [x + w, y, h], [x + w, my, h + roofH]], [0, -1, 1]), ...extra });
    sc.add([[x, y + d, h], [x + w, y + d, h], [x + w, my, h + roofH], [x, my, h + roofH]], shade(roof, 1.1), { n: faceNormal([[x, y + d, h], [x + w, y + d, h], [x + w, my, h + roofH]], [0, 1, 1]), ...extra });
    sc.add([[x, y, h], [x, y + d, h], [x, my, h + roofH]], wall, { n: [-1, 0, 0], ...extra });
    sc.add([[x + w, y, h], [x + w, y + d, h], [x + w, my, h + roofH]], wall, { n: [1, 0, 0], ...extra });
  } else {
    const mx = x + w / 2;
    sc.add([[x, y, h], [x, y + d, h], [mx, y + d, h + roofH], [mx, y, h + roofH]], roof, { n: faceNormal([[x, y, h], [x, y + d, h], [mx, y + d, h + roofH]], [-1, 0, 1]), ...extra });
    sc.add([[x + w, y, h], [x + w, y + d, h], [mx, y + d, h + roofH], [mx, y, h + roofH]], shade(roof, 1.1), { n: faceNormal([[x + w, y, h], [x + w, y + d, h], [mx, y + d, h + roofH]], [1, 0, 1]), ...extra });
    sc.add([[x, y, h], [x + w, y, h], [mx, y, h + roofH]], wall, { n: [0, -1, 0], ...extra });
    sc.add([[x, y + d, h], [x + w, y + d, h], [mx, y + d, h + roofH]], wall, { n: [0, 1, 0], ...extra });
  }
}

/** Square pyramid / cone stand-in (trees, tents). */
function pyramid(sc, cx, cy, z, r, h, color, extra = {}) {
  const a = [cx - r, cy - r, z], b = [cx + r, cy - r, z], c = [cx + r, cy + r, z], d = [cx - r, cy + r, z], t = [cx, cy, z + h];
  [[a, b], [b, c], [c, d], [d, a]].forEach(([p, q]) => sc.add([p, q, t], color, { n: faceNormal([p, q, t], [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cy, 0.3]), ...extra }));
}

/** Flat polygon on the ground (drawn in the ground layer). */
const flat = (sc, pts2, z, color, extra = {}) => sc.add(pts2.map(([x, y]) => [x, y, z]), color, { n: [0, 0, 1], ground: true, ...extra });
const rect = (sc, x, y, w, d, z, color, extra) => flat(sc, [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, color, extra);

function tree(sc, x, y, s = 1, seed = 0, lod = 0) {
  const g = ["#2F7D3B", "#3B8F43", "#2A6E35", "#4A9A4A"][Math.floor(seed * 4)];
  if (sc.gl) return sc.gl.tree(sc, x, y, s, seed);
  // Previews: one cone, no trunk
  if (lod) return pyramid(sc, x, y, 0, 1.1 * s, 4 * s, g);
  box(sc, x - 0.15 * s, y - 0.15 * s, 0, 0.3 * s, 0.3 * s, 1.1 * s, "#6B4A2B");
  pyramid(sc, x, y, 0.9 * s, 1.1 * s, 2.6 * s, g);
  pyramid(sc, x, y, 2.2 * s, 0.8 * s, 1.8 * s, shade(g, 1.08));
}

// ─────────────────────────────────────────────────────────────────────────────
// Stands
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Stand frame: origin at the front-left of the stand, `u` runs along it,
 * `v` points away from the pitch. Returns P(along, depth, z).
 */
export function standFrame(key) {
  switch (key) {
    case "north": return { o: [PX0, PY0 - GAP], u: [1, 0], v: [0, -1], len: PX1 - PX0, max: PY0 - GAP - SY0 - 0.4 };
    case "south": return { o: [PX0, PY1 + GAP], u: [1, 0], v: [0, 1], len: PX1 - PX0, max: SY1 - 0.4 - (PY1 + GAP) };
    case "west": return { o: [PX0 - GAP, PY0], u: [0, 1], v: [-1, 0], len: PY1 - PY0, max: PX0 - GAP - SX0 - 0.4 };
    case "east": return { o: [PX1 + GAP, PY0], u: [0, 1], v: [1, 0], len: PY1 - PY0, max: SX1 - 0.4 - (PX1 + GAP) };
    default: return null;
  }
}
const P =(f, a, d, z) => [f.o[0] + f.u[0] * a + f.v[0] * d, f.o[1] + f.u[1] * a + f.v[1] * d, z];

/** Tier profile: [{d0, d1, z0, z1, rows}] fitted into the stand's depth. */
export function tierProfile(st, f) {
  const type = getStandType(st.type);
  const rise = type.id === "seats" ? 0.085 : type.id === "terrace" ? 0.055 : 0.03;
  let dr = f.max / 62;
  const build = (dr) => {
    const out = [];
    let dEnd = 0;
    let zTop = 0.25;
    for (let t = 0; t < (st.tiers || 1); t++) {
      const rows = st.rows?.[t] || 0;
      if (!rows) continue;
      const over = t ? rows * dr * 0.35 : 0;
      const d0 = t ? Math.max(0, dEnd - over) : 0;
      const z0 = t ? zTop + 0.9 : 0.25;
      const d1 = d0 + rows * dr;
      const z1 = z0 + rows * rise * (t ? 1.15 : 1);
      out.push({ d0, d1, z0, z1, rows, t });
      dEnd = d1;
      zTop = z1;
    }
    return out;
  };
  let prof = build(dr);
  const back = prof.reduce((m, p) => Math.max(m, p.d1), 0);
  if (back > f.max) prof = build(dr * (f.max / back));
  return prof;
}

function seatColorFor(st, seg, band, nSeg, nBand, crowd, teamColors) {
  const type = getStandType(st.type).id;
  if (crowd) {
    const r = hashN(`${seg}_${band}_${st.seatColor}`);
    const cols = teamColors || ["#E8E8E8", "#C0392B"];
    return r < crowd ? mix(cols[Math.floor(r * 7) % cols.length], "#2A2A2A", 0.15 + (r * 3 % 1) * 0.2) : mix(st.seatColor || "#888", "#555", 0.3);
  }
  if (type !== "seats") return band % 2 ? "#A3A8B0" : "#8D939C";
  const a = st.seatColor || "#8E8E93";
  const b = st.seatColor2 || "#FFFFFF";
  switch (st.pattern) {
    case "stripes": return seg % 2 ? b : a;
    case "hoops": return band % 2 ? b : a;
    case "halves": return seg < nSeg / 2 ? a : b;
    case "checker": return (seg + band) % 2 ? b : a;
    case "gradient": return mix(a, b, band / Math.max(1, nBand - 1));
    // The crest itself is a decal laid over the seats (see drawStand)
    case "crest": return a;
    default: return a;
  }
}

/** Does the club's name read along +u for someone on the pitch looking at the stand? */
export const readsForward = (f) => f.u[0] * -f.v[1] + f.u[1] * f.v[0] > 0;

/** Camera quarter-turn that shows each stand's seats (it sits on the far side). */
export const PREVIEW_ROT = { north: 0, west: 0, south: 1, east: 3 };
/** Map focus (world point + zoom) for looking at one stand. */
export function standFocus(key) {
  const [x0, y0, x1, y1] = standArea(key);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: 1.9 };
}

const tierSlant = (p) => Math.hypot(p.d1 - p.d0, p.z1 - p.z0);
/** 0 (black) … 1 (white). */
const lightness = (hex) => {
  const h = String(hex || "#888888").replace("#", "").padEnd(6, "0");
  return (0.299 * parseInt(h.slice(0, 2), 16) + 0.587 * parseInt(h.slice(2, 4), 16) + 0.114 * parseInt(h.slice(4, 6), 16)) / 255 || 0;
};

/**
 * Where a stand's extras go: along the stand (0..L, in nSeg segments) and up
 * each tier's rows (t 0 = front row, 1 = back row). Pure, for the renderer
 * and the tests.
 *   mid     segments round the halfway line (press box, TV gantry)
 *   family  segments of the family block (left end, lower tier)
 *   away    segments of the away section (right end, lower tier)
 *   press   { tier, a0, a1, t0, t1 } glass box in the front rows
 *   crest   square patch the club crest is laid over (seat pattern "crest")
 *   name    patch the club's name is lettered across ("Name facing the pitch")
 */
export function standLayout(st0, prof, L, nSeg, clubName, cover = null) {
  const st = normalizeStand(st0);
  const ex = st.extras || {};
  const segC = (s) => (L * (s + 0.5)) / nSeg;
  const segs = Array.from({ length: nSeg }, (_, s) => s);
  const off = (s) => Math.abs(segC(s) - L / 2);
  let mid = segs.filter((s) => off(s) <= L * 0.1 + 1e-9);
  if (!mid.length) {
    const best = Math.min(...segs.map(off));
    mid = segs.filter((s) => off(s) - best < 1e-9);
  }
  const out = { mid, family: [], away: [], press: null, crest: null, crests: [], name: null };
  if (!prof?.length) return out;
  const type = getStandType(st.type).id;
  if (ex.familySection) {
    out.family = segs.filter((s) => segC(s) < L * 0.3);
    if (!out.family.length) out.family = [0];
  }
  if (ex.awayEnd) {
    out.away = segs.filter((s) => segC(s) > L * 0.66 && !out.family.includes(s));
    if (!out.away.length) out.away = [nSeg - 1];
  }
  const taken = [];
  const clash = (r) => taken.some((q) => q.tier === r.tier && r.a0 < q.a1 - 1e-6 && q.a0 < r.a1 - 1e-6 && r.t0 < q.t1 - 1e-6 && q.t0 < r.t1 - 1e-6);
  if (ex.pressBox) {
    out.press = { tier: 0, a0: (L * Math.min(...mid)) / nSeg, a1: (L * (Math.max(...mid) + 1)) / nSeg, t0: 0.02, t1: 0.4 };
    taken.push(out.press);
  }
  // The name goes on the highest tier whose front rows the camera can see
  // (a full roof or the tier above hides the rest), else the lower tier.
  const hidden = (p, t) => {
    const d = p.d0 + (p.d1 - p.d0) * t, z = p.z0 + (p.z1 - p.z0) * t;
    // the fascia hangs ~1 below the roof line at its front edge
    if (cover && d - (cover.zr - 1.0 - z) * 0.8 >= cover.front - 0.1) return true;
    return prof.some((q) => q.t > p.t && d - (q.z0 - 0.55 - z) * 0.8 >= q.d0);
  };
  /** How far up a tier (0..1) the camera sees before the roof or the tier above hides it. */
  const tVis = (p) => {
    let v = 0;
    for (let x = 0.02; x <= 1.0001; x += 0.02) {
      if (hidden(p, x)) break;
      v = x;
    }
    return v;
  };
  let nameTier = 0;
  for (let i = prof.length - 1; i > 0; i--) {
    if (tVis(prof[i]) >= 0.4) {
      nameTier = i;
      break;
    }
  }
  if (st.pattern === "crest" && type === "seats") {
    const sl = tierSlant(prof[0]);
    const c0 = 0.05, c1 = Math.min(0.66, Math.max(0.3, tVis(prof[0])));
    const H = Math.min(sl * (c1 - c0), L * 0.3);
    const dt = H / Math.max(0.01, sl);
    const tc = (c0 + c1) / 2;
    const at = (c) => ({ tier: 0, a0: L * c - H / 2, a1: L * c + H / 2, t0: tc - dt / 2, t1: tc + dt / 2 });
    // A press box takes the middle: a crest on each side of it, mirrored
    // about the box (not pushed off to one end)
    if (out.press) {
      const pc = (out.press.a0 + out.press.a1) / 2;
      const off = (out.press.a1 - out.press.a0) / 2 + L * 0.03 + H / 2;
      const pair = [at((pc - off) / L), at((pc + off) / L)];
      if (pair.every((r) => r.a0 >= -1e-6 && r.a1 <= L + 1e-6 && !clash(r))) out.crests = pair;
    }
    if (!out.crests.length) {
      // Sharing the lower tier with the name, the crest moves to one end
      const order = ex.nameSign && clubName && nameTier === 0 ? [0.14, 0.86, 0.5] : [0.5, 0.2, 0.8];
      out.crests = [order.map(at).find((r) => !clash(r)) || at(order[0])];
    }
    out.crest = out.crests[0];
    taken.push(...out.crests);
  }
  const text = ex.nameSign ? String(clubName || "").trim().toUpperCase() : "";
  if (text) {
    const ti = nameTier;
    // Widest stretch of the tier left free between whatever is already there
    const free = (t0, t1) => {
      const obs = taken.filter((q) => q.tier === ti && q.t0 < t1 && t0 < q.t1).map((q) => [q.a0 - L * 0.03, q.a1 + L * 0.03]).sort((x, y) => x[0] - y[0]);
      let best = null;
      let from = L * 0.05;
      const consider = (a, b) => {
        if (b - a > (best ? best[1] - best[0] : 0)) best = [a, b];
      };
      obs.forEach(([a, b]) => {
        consider(from, Math.min(a, L * 0.95));
        from = Math.max(from, b);
      });
      consider(from, L * 0.95);
      return best;
    };
    // Bands of rows to letter across, kept to the rows the camera can see
    const tv = tVis(prof[ti]);
    const bandsT = [[0.08, 0.5], [0.42, 0.72], [0.56, 0.94]].map(([t0, t1]) => [t0, Math.min(t1, tv)]).filter(([t0, t1]) => t1 - t0 >= 0.2);
    let part = null;
    for (const [t0, t1] of bandsT) {
      const iv = free(t0, t1);
      if (iv && iv[1] - iv[0] >= L * 0.25) {
        out.name = { tier: ti, a0: iv[0], a1: iv[1], t0, t1, text };
        break;
      }
      if (iv && iv[1] - iv[0] >= L * 0.15 && (!part || iv[1] - iv[0] > part.a1 - part.a0)) part = { tier: ti, a0: iv[0], a1: iv[1], t0, t1, text };
    }
    // Short of a long stretch, letter the longest free one rather than over the crests
    if (!out.name && part) out.name = part;
    if (!out.name) out.name = { tier: ti, a0: L * 0.06, a1: L * 0.94, t0: 0.08, t1: Math.max(0.3, Math.min(0.5, tv)), text };
  }
  return out;
}

/** A box in a stand's frame: a along, d back from the front, z up. */
function frameBox(sc, f, a0, a1, d0, d1, z0, z1, col, o = {}) {
  const ex = { tag: o.tag, part: o.part, ...(o.extra || {}) };
  const face = (pts, hint, fill) => sc.add(pts, fill, { n: faceNormal(pts, hint), ...ex });
  const toward = [-f.v[0], -f.v[1], 0];
  face([P(f, a0, d0, z0), P(f, a1, d0, z0), P(f, a1, d0, z1), P(f, a0, d0, z1)], toward, o.front || col);
  face([P(f, a0, d1, z0), P(f, a1, d1, z0), P(f, a1, d1, z1), P(f, a0, d1, z1)], [f.v[0], f.v[1], 0], o.back || shade(col, 0.85));
  face([P(f, a0, d0, z1), P(f, a1, d0, z1), P(f, a1, d1, z1), P(f, a0, d1, z1)], [0, 0, 1], o.top || shade(col, 1.12));
  face([P(f, a0, d0, z0), P(f, a0, d1, z0), P(f, a0, d1, z1), P(f, a0, d0, z1)], [-f.u[0], -f.u[1], 0], o.side || shade(col, 0.92));
  face([P(f, a1, d0, z0), P(f, a1, d1, z0), P(f, a1, d1, z1), P(f, a1, d0, z1)], [f.u[0], f.u[1], 0], o.side || shade(col, 0.92));
}

const FAMILY_SEATS = ["#F4C430", "#FFE08A"];
const AWAY_TINT = "#DDE3EA";

/** One stand (or corner fill) from its real data. */
function drawStand(sc, st0, f, opts) {
  const st = normalizeStand(st0);
  const type = getStandType(st.type).id;
  const prof = tierProfile(st, f);
  if (!prof.length) return;
  const lod = opts.lod || 0;
  const back = prof.reduce((m, p) => Math.max(m, p.d1), 0) + 0.25;
  const top = prof.reduce((m, p) => Math.max(m, p.z1), 0);
  const wall = getWall(st.wall).color;
  const L = f.len;
  const nSeg = lod >= 2 ? 2 : Math.max(3, Math.min(lod ? 6 : 10, Math.round(L / 2.2)));
  const tag = opts.tag;
  const toward = [-f.v[0], -f.v[1], 0.8];
  const works = st.works && opts.showWorks;
  const ex = st.extras || {};
  const roof = getRoof(st.roof);
  const roofed = roof.cover > 0 && type !== "rail";
  const style = getRoofStyle(st.roofStyle);
  const front = roof.cover >= 1 ? -0.4 : back * 0.48;
  const zr = top + 1.5;
  const lay = standLayout(st, prof, L, nSeg, opts.clubName || opts.name, roofed ? { front, zr } : null);
  const dAt = (p, t) => p.d0 + (p.d1 - p.d0) * t;
  const zAt = (p, t) => p.z0 + (p.z1 - p.z0) * t;
  const S = (p, a, t, lift = 0) => P(f, a, dAt(p, t), zAt(p, t) + lift);
  // Crest and name are decals over the seats. The seat cells under them and
  // the decals share one painter depth (the decals' furthest corner), so the
  // decals sit on their own seats and under anything standing in front.
  // (in 3D the crest and the name are spelled out in the seats: gl/seats.js)
  const decals = lod >= 2 || sc.gl ? [] : [...(lay.crests || []).map((c) => ({ ...c, kind: "crest" })), lay.name && { ...lay.name, kind: "text" }].filter(Boolean);
  const groupPts = {};
  decals.forEach((r) => {
    const p = prof[r.tier];
    groupPts[r.tier] = [...(groupPts[r.tier] || []), S(p, r.a0, r.t0), S(p, r.a1, r.t0), S(p, r.a1, r.t1), S(p, r.a0, r.t1)];
  });
  const cells = {}; // tier → band → seg → pts
  const bands = {};
  const sectionColor = (col, s, b) => {
    if (lay.family.includes(s)) return FAMILY_SEATS[b % 2];
    if (lay.away.includes(s)) return mix(col, AWAY_TINT, 0.6);
    if (ex.safeStanding && type === "seats") return mix(col, "#11161D", 0.22);
    return col;
  };

  // Seat / terrace bands on each tier
  prof.forEach((p) => {
    const nBand = Math.min(p.rows, type === "rail" || lod >= 2 ? 1 : lod ? 3 : 6);
    bands[p.t] = nBand;
    cells[p.t] = [];
    const grp = decals.filter((r) => r.tier === p.t);
    for (let b = 0; b < nBand; b++) {
      const t0 = b / nBand, t1 = (b + 1) / nBand;
      const d0 = p.d0 + (p.d1 - p.d0) * t0, d1 = p.d0 + (p.d1 - p.d0) * t1;
      const z0 = p.z0 + (p.z1 - p.z0) * t0, z1 = p.z0 + (p.z1 - p.z0) * t1;
      cells[p.t][b] = [];
      for (let s = 0; s < nSeg; s++) {
        const a0 = (L * s) / nSeg, a1 = (L * (s + 1)) / nSeg;
        const pts = [P(f, a0, d0, z0), P(f, a1, d0, z0), P(f, a1, d1, z1), P(f, a0, d1, z1)];
        cells[p.t][b][s] = pts;
        let col = seatColorFor(st, s, b + p.t * 7, nSeg, nBand, opts.crowd, opts.teamColors);
        if (p.t === 0) col = sectionColor(col, s, b);
        const inGroup = grp.some((r) => a0 < r.a1 - 1e-6 && r.a0 < a1 - 1e-6 && t0 < r.t1 - 1e-6 && r.t0 < t1 - 1e-6);
        if (!sc.gl) sc.add(pts, works ? mix(col, "#C9B37E", 0.45) : col, { n: faceNormal(pts, toward), tag, ...(inGroup ? { sortAt: groupPts[p.t], sortMin: true } : null) });
      }
      // Riser at the front of each band reads as rows from a distance
      if (b === 0 && p.t > 0 && lod < 2) {
        for (let s = 0; s < nSeg; s++) {
          const a0 = (L * s) / nSeg, a1 = (L * (s + 1)) / nSeg;
          const fp = [P(f, a0, p.d0, p.z0 - 0.55), P(f, a1, p.d0, p.z0 - 0.55), P(f, a1, p.d0, p.z0), P(f, a0, p.d0, p.z0)];
          sc.add(fp, st.extras?.execBoxes ? "#9CC8E8" : st.fasciaColor || "#1E2533", { n: faceNormal(fp, toward), tag, glow: !!st.extras?.execBoxes });
        }
      }
    }
    // Rail along the front of the lowest tier
    if (p.t === 0) {
      const rp = [P(f, 0, -0.05, 0.25), P(f, L, -0.05, 0.25), P(f, L, -0.05, 0.6), P(f, 0, -0.05, 0.6)];
      sc.add(rp, type === "rail" ? "#D8D8D8" : shade(wall, 0.8), { n: faceNormal(rp, toward), tag });
    }
  });

  // Back wall (cladding), split so the painter sorts it sensibly
  const wallTop = top + 0.35;
  for (let s = 0; s < nSeg; s++) {
    const a0 = (L * s) / nSeg, a1 = (L * (s + 1)) / nSeg;
    const wp = [P(f, a0, back, 0), P(f, a1, back, 0), P(f, a1, back, wallTop), P(f, a0, back, wallTop)];
    sc.add(wp, wall, { n: faceNormal(wp, [f.v[0], f.v[1], 0]), tag, windows: st.wall === "glass" });
  }
  // Ends: the stand's profile
  [0, L].forEach((a) => {
    const pts = [P(f, a, 0, 0), P(f, a, 0, 0.25)];
    prof.forEach((p) => {
      if (p.t) pts.push(P(f, a, p.d0, p.z0 - 0.55));
      pts.push(P(f, a, p.d0, p.z0), P(f, a, p.d1, p.z1));
    });
    pts.push(P(f, a, back, wallTop), P(f, a, back, 0));
    sc.add(pts, shade(wall, 0.92), { n: a === 0 ? [-f.u[0], -f.u[1], 0] : [f.u[0], f.u[1], 0], tag });
  });

  // ── Extras in the stand ──
  const cellAt = (tier, t, a) => {
    const nb = bands[tier] || 1;
    const b = Math.max(0, Math.min(nb - 1, Math.floor(t * nb)));
    const s = Math.max(0, Math.min(nSeg - 1, Math.floor((a / L) * nSeg)));
    return cells[tier]?.[b]?.[s];
  };
  const p0 = prof[0];
  // Safe standing: rail seats — a steel rail along every row of the lower tier
  if (ex.safeStanding && type === "seats" && lod < 2) {
    const nb = bands[0];
    for (let b = 0; b < nb; b++) {
      [0.3, 0.75].forEach((k) => {
        const t = (b + k) / nb;
        const d = dAt(p0, t), z = zAt(p0, t);
        for (let s = 0; s < nSeg; s++) {
          const a0 = (L * s) / nSeg + 0.04, a1 = (L * (s + 1)) / nSeg - 0.04;
          const rp = [P(f, a0, d, z + 0.05), P(f, a1, d, z + 0.05), P(f, a1, d, z + 0.2), P(f, a0, d, z + 0.2)];
          sc.add(rp, "#E4E9EF", { n: faceNormal(rp, toward), tag, part: "safeRail", sortAt: cells[0][b][s], bias: 0.002 });
        }
      });
    }
  }
  // Away end: segregation netting where the away block starts
  if (lay.away.length && lod < 2 && Math.min(...lay.away) > 0) {
    const aN = (L * Math.min(...lay.away)) / nSeg;
    const nb = bands[0];
    for (let b = 0; b < nb; b++) {
      const t0 = b / nb, t1 = (b + 1) / nb;
      const np = [S(p0, aN, t0, 0.05), S(p0, aN, t1, 0.05), S(p0, aN, t1, 1.3), S(p0, aN, t0, 1.3)];
      sc.add(np, "#F2F4F7", { n: [f.u[0], f.u[1], 0], two: true, opacity: 0.42, tag, part: "awayNet", sortAt: cells[0][b][Math.min(...lay.away)], bias: 0.004 });
    }
    // Steward line along the front of the away block
    const sp = [P(f, aN, -0.08, 0.02), P(f, L, -0.08, 0.02), P(f, L, -0.08, 0.2), P(f, aN, -0.08, 0.2)];
    sc.add(sp, "#F2C230", { n: faceNormal(sp, [-f.v[0], -f.v[1], 0]), tag, part: "awayNet" });
  }
  // Fan banners over the front wall (and the balconies), flags in the crowd
  if (ex.banners && lod < 2) {
    const pal = [...(opts.teamColors || []), st.seatColor2, st.seatColor, "#FFFFFF"].filter(Boolean);
    const out = [-f.v[0], -f.v[1], 0];
    const nB = Math.max(3, Math.round(L / 2.6));
    const banner = (ac, w, d, zb, zt, i) => {
      const c1 = pal[i % pal.length];
      let c2 = pal[(i + 1) % pal.length];
      if (c2 === c1) c2 = "#FFFFFF";
      const bp = [P(f, ac - w / 2, d, zb), P(f, ac + w / 2, d, zb), P(f, ac + w / 2, d, zt), P(f, ac - w / 2, d, zt)];
      sc.add(bp, c1, { n: faceNormal(bp, out), tag, part: "banner" });
      const h = zt - zb;
      const sp = [P(f, ac - w / 2, d - 0.01, zb + h * 0.38), P(f, ac + w / 2, d - 0.01, zb + h * 0.38), P(f, ac + w / 2, d - 0.01, zb + h * 0.62), P(f, ac - w / 2, d - 0.01, zb + h * 0.62)];
      sc.add(sp, c2, { n: faceNormal(sp, out), tag, part: "banner", bias: 0.01 });
    };
    for (let i = 0; i < nB; i++) banner((L * (i + 0.5)) / nB, Math.min(1.6, (L / nB) * 0.72), -0.12, 0.02, 0.68, i);
    prof.slice(1).forEach((p) => {
      for (let i = 0; i < nB; i += 2) banner((L * (i + 0.5)) / nB, Math.min(1.6, (L / nB) * 0.72), p.d0 - 0.08, p.z0 - 0.75, p.z0 - 0.02, i + p.t);
    });
    // Flags on poles in the lower tier
    const nF = Math.max(2, Math.round(L / 4.5));
    for (let j = 0; j < nF; j++) {
      const a = (L * (j + 0.5)) / nF + 0.3;
      const t = j % 2 ? 0.62 : 0.4;
      const d = dAt(p0, t), z = zAt(p0, t);
      const cell = cellAt(0, t, a);
      const pole = [P(f, a - 0.03, d, z), P(f, a + 0.03, d, z), P(f, a + 0.03, d, z + 1.35), P(f, a - 0.03, d, z + 1.35)];
      sc.add(pole, "#CFD4DB", { n: faceNormal(pole, out), two: true, tag, part: "flag", sortAt: cell, bias: 0.003 });
      const fl = [P(f, a + 0.03, d, z + 0.82), P(f, a + 0.85, d, z + 0.9), P(f, a + 0.85, d, z + 1.3), P(f, a + 0.03, d, z + 1.35)];
      sc.add(fl, pal[j % pal.length], { n: faceNormal(fl, out), two: true, tag, part: "flag", sortAt: cell, bias: 0.004 });
    }
  }
  // Press box: a glass-fronted box of desks in the front rows at halfway
  if (lay.press && lod < 2) {
    const r = lay.press;
    const out = [-f.v[0], -f.v[1], 0];
    lay.mid.forEach((s) => {
      const a0 = Math.max(r.a0, (L * s) / nSeg) + 0.05, a1 = Math.min(r.a1, (L * (s + 1)) / nSeg) - 0.05;
      const dA = dAt(p0, r.t0), dB = dAt(p0, r.t1), zA = zAt(p0, r.t0), zB = zAt(p0, r.t1);
      const zt = zB + 0.6;
      const o = { tag, part: "pressBox" };
      const fr = [P(f, a0, dA, zA), P(f, a1, dA, zA), P(f, a1, dA, zt), P(f, a0, dA, zt)];
      sc.add(fr, "#2B3240", { n: faceNormal(fr, out), ...o });
      const gl = [P(f, a0 + 0.06, dA - 0.01, zA + 0.08), P(f, a1 - 0.06, dA - 0.01, zA + 0.08), P(f, a1 - 0.06, dA - 0.01, zt - 0.08), P(f, a0 + 0.06, dA - 0.01, zt - 0.08)];
      sc.add(gl, "#BFE0FF", { n: faceNormal(gl, out), glow: true, window: true, bias: 0.01, ...o });
      // Desks behind the glass, with the odd laptop lit up
      const dk = [P(f, a0 + 0.06, dA - 0.02, zA + 0.08), P(f, a1 - 0.06, dA - 0.02, zA + 0.08), P(f, a1 - 0.06, dA - 0.02, zA + 0.26), P(f, a0 + 0.06, dA - 0.02, zA + 0.26)];
      sc.add(dk, "#6B4A2B", { n: faceNormal(dk, out), bias: 0.02, ...o });
      for (let i = 0; i < 3; i++) {
        const la = a0 + 0.2 + ((a1 - a0 - 0.4) * (i + 0.5)) / 3;
        const lp = [P(f, la - 0.09, dA - 0.03, zA + 0.26), P(f, la + 0.09, dA - 0.03, zA + 0.26), P(f, la + 0.09, dA - 0.03, zA + 0.4), P(f, la - 0.09, dA - 0.03, zA + 0.4)];
        sc.add(lp, "#DDEBFA", { n: faceNormal(lp, out), glow: true, bias: 0.03, ...o });
      }
      const tp = [P(f, a0, dA, zt), P(f, a1, dA, zt), P(f, a1, dB, zt), P(f, a0, dB, zt)];
      sc.add(tp, "#3B4456", { n: [0, 0, 1], ...o });
      [[a0, -1], [a1, 1]].forEach(([a, sg]) => {
        const sp = [P(f, a, dA, zA), P(f, a, dB, zB), P(f, a, dB, zt), P(f, a, dA, zt)];
        sc.add(sp, "#242A35", { n: [f.u[0] * sg, f.u[1] * sg, 0], ...o });
      });
    });
  }

  // Roof
  const liftOf = (s) => (roofed && style.id === "shell" ? (Math.abs((L * (s + 0.5)) / nSeg - L / 2) / (L / 2)) * 0.8 : 0);
  if (roofed) {
    const arc = style.id === "barrel" ? 0.9 : style.id === "shell" ? 1.6 : 0;
    const steps = arc && lod < 2 ? 3 : 1;
    const rc = works ? mix(st.roofColor, "#999", 0.5) : st.roofColor;
    for (let s = 0; s < nSeg; s++) {
      const a0 = (L * s) / nSeg, a1 = (L * (s + 1)) / nSeg;
      const shellLift = liftOf(s);
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps, t1 = (k + 1) / steps;
        const dA = back + 0.3 + (front - back - 0.3) * t0, dB = back + 0.3 + (front - back - 0.3) * t1;
        const zA = zr + Math.sin(Math.PI * t0) * arc - t0 * 0.5 + shellLift, zB = zr + Math.sin(Math.PI * t1) * arc - t1 * 0.5 + shellLift;
        const rp = [P(f, a0, dA, zA), P(f, a1, dA, zA), P(f, a1, dB, zB), P(f, a0, dB, zB)];
        sc.add(rp, style.id === "shell" ? shade(rc, 1.05) : rc, { n: faceNormal(rp, [0, 0, 1]), tag, two: true, roof: true });
      }
      // Fascia along the roof's front edge
      const zF = zr - 0.5 + shellLift;
      const fp = [P(f, a0, front, zF - 0.45), P(f, a1, front, zF - 0.45), P(f, a1, front, zF), P(f, a0, front, zF)];
      sc.add(fp, st.fasciaColor || "#1E2533", { n: faceNormal(fp, toward), tag });
    }
    // Supports
    const zF = zr - 0.95;
    if (lod >= 2) {
      // Mid-rotation proxy frames skip the steelwork
    } else if (style.id === "columns" || style.id === "barrel") {
      const n = Math.max(2, Math.round(L / 5));
      for (let i = 0; i <= n; i++) {
        const a = (L * i) / n;
        const base = prof[0];
        const dCol = Math.max(front, 0.2);
        const zb = base.z0 + (base.z1 - base.z0) * Math.min(1, dCol / Math.max(0.01, base.d1));
        const cp = [P(f, a - 0.08, dCol, zb), P(f, a + 0.08, dCol, zb), P(f, a + 0.08, dCol, zF), P(f, a - 0.08, dCol, zF)];
        sc.add(cp, "#C8CCD2", { n: faceNormal(cp, toward), tag });
      }
    } else if (style.id === "goalpost") {
      // One beam the whole length on a leg at each end. The beam is cut per
      // roof segment: a single long face is painted at its middle's depth and
      // the near half of the roof/fascia was drawn over it.
      for (let s = 0; s < nSeg; s++) {
        const a0 = s === 0 ? -0.3 : (L * s) / nSeg, a1 = s === nSeg - 1 ? L + 0.3 : (L * (s + 1)) / nSeg;
        const bp = [P(f, a0, front - 0.05, zF - 0.4), P(f, a1, front - 0.05, zF - 0.4), P(f, a1, front - 0.05, zF + 0.5), P(f, a0, front - 0.05, zF + 0.5)];
        sc.add(bp, "#E8E8E8", { n: faceNormal(bp, toward), tag, part: "goalBeam" });
      }
      [-0.3, L + 0.3].forEach((a) => {
        const lp = [P(f, a - 0.15, front - 0.05, 0), P(f, a + 0.15, front - 0.05, 0), P(f, a + 0.15, front - 0.05, zF), P(f, a - 0.15, front - 0.05, zF)];
        sc.add(lp, "#E8E8E8", { n: faceNormal(lp, toward), tag, part: "goalLeg" });
      });
    } else if (style.id === "pylons") {
      [0.6, L - 0.6].forEach((a) => {
        const mt = zr + 6;
        const mp = [P(f, a - 0.2, back + 0.7, 0), P(f, a + 0.2, back + 0.7, 0), P(f, a + 0.2, back + 0.7, mt), P(f, a - 0.2, back + 0.7, mt)];
        sc.add(mp, "#DADDE2", { n: faceNormal(mp, toward), tag });
        [0, L / 2 - a].forEach((off) => {
          const cp = [P(f, a, back + 0.7, mt), P(f, a + 0.05, back + 0.7, mt), P(f, a + off * 0.6 + 0.05, front, zr - 0.5), P(f, a + off * 0.6, front, zr - 0.5)];
          sc.add(cp, "#B8BDC6", { two: true, n: [0, 0, 1], tag });
        });
      });
    } else if (style.id === "truss") {
      // Steel girders standing on the roof, front to back, one over every roof
      // segment end to end: posts, diagonals and a top chord (a lattice that
      // reads as upright lines across the stand). Each member is painted just
      // after the roof segment it stands on.
      const dBk = back + 0.3;
      const dAtT = (t) => dBk + (front - dBk) * t;
      const zRoof = (t) => zr - t * 0.5;
      const zTop = (t) => zRoof(t) + 1.25 - 0.85 * t;
      const posts = lod ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
      const member = (a, tA, zA, tB, zB, anchor) => {
        const dA = dAtT(tA), dB = dAtT(tB);
        const len = Math.hypot(dB - dA, zB - zA) || 1;
        const nd = (-(zB - zA) / len) * 0.05, nz = ((dB - dA) / len) * 0.05;
        const mp = [P(f, a, dA + nd, zA + nz), P(f, a, dB + nd, zB + nz), P(f, a, dB - nd, zB - nz), P(f, a, dA - nd, zA - nz)];
        sc.add(mp, "#5E6675", { n: [f.u[0], f.u[1], 0], two: true, tag, part: "girder", sortAt: anchor });
      };
      for (let s = 0; s < nSeg; s++) {
        const a = (L * (s + 0.5)) / nSeg;
        const anchor = [P(f, a, (dBk + front) / 2, zr + 0.4)];
        posts.forEach((t) => member(a, t, zRoof(t), t, zTop(t), anchor));
        for (let i = 0; i < posts.length - 1; i++) {
          const tA = posts[i], tB = posts[i + 1];
          if (i % 2) member(a, tA, zTop(tA), tB, zRoof(tB), anchor);
          else member(a, tA, zRoof(tA), tB, zTop(tB), anchor);
        }
        member(a, 0, zTop(0), 1, zTop(1), anchor);
      }
    }
    if (st.extras?.roofLights) {
      // A lamp strip set into the fascia, end to end, one piece per roof
      // segment so the painter sorts it with the roof it hangs from (a single
      // long strip sorted by its middle got hidden under the end segments).
      for (let s = 0; s < nSeg; s++) {
        const a0 = (L * s) / nSeg, a1 = (L * (s + 1)) / nSeg;
        const shellLift = style.id === "shell" ? (Math.abs((a0 + a1) / 2 - L / 2) / (L / 2)) * 0.8 : 0;
        const zF = zr - 0.5 + shellLift;
        const lp = [P(f, a0, front - 0.06, zF - 0.36), P(f, a1, front - 0.06, zF - 0.36), P(f, a1, front - 0.06, zF - 0.06), P(f, a0, front - 0.06, zF - 0.06)];
        sc.add(lp, ROOF_LAMP, { n: faceNormal(lp, toward), tag, glow: true, lamp: true });
      }
      roofLightGlows(sc, (a) => P(f, a, front, zr - 0.7), L);
    }
  }

  // Extras on top of the stand
  if (st.extras?.bigScreen || st.extras?.scoreboard) {
    const big = !!st.extras.bigScreen;
    const sw = big ? Math.min(5, L * 0.35) : 2.4;
    const a = L / 2 - sw / 2;
    const zb = top + (roof.cover > 0 && type !== "rail" ? 2.2 : 0.6);
    const sp = [P(f, a, back - 0.3, zb), P(f, a + sw, back - 0.3, zb), P(f, a + sw, back - 0.3, zb + (big ? 2 : 1.1)), P(f, a, back - 0.3, zb + (big ? 2 : 1.1))];
    sc.add(sp, big ? "#13223A" : "#111", { n: faceNormal(sp, toward), tag, glow: true, screen: true });
  }
  // TV gantry: a camera platform hung under the roof's front edge at halfway
  // (on an open stand it sits on the back wall), cameras pointing at the pitch
  if (ex.tvGantry && lod < 2) {
    const out = [-f.v[0], -f.v[1], 0];
    lay.mid.forEach((s) => {
      const a0 = (L * s) / nSeg + 0.06, a1 = (L * (s + 1)) / nSeg - 0.06;
      let dF, dB, zb, zt;
      if (roofed) {
        dF = front + 0.12;
        dB = front + 0.95;
        zt = zr - 0.97 + liftOf(s);
        zb = zt - 0.75;
      } else {
        dF = back - 1.0;
        dB = back - 0.15;
        zb = wallTop + 0.05;
        zt = zb + 0.8;
      }
      frameBox(sc, f, a0, a1, dF, dB, zb, zt, "#2B3240", { tag, part: "gantry", top: "#3B4456" });
      const gl = [P(f, a0 + 0.08, dF - 0.01, zb + 0.4), P(f, a1 - 0.08, dF - 0.01, zb + 0.4), P(f, a1 - 0.08, dF - 0.01, zb + 0.62), P(f, a0 + 0.08, dF - 0.01, zb + 0.62)];
      sc.add(gl, "#9CC8E8", { n: faceNormal(gl, out), glow: true, window: true, tag, part: "gantry", bias: 0.01 });
      [0.28, 0.72].forEach((c) => {
        const a = a0 + (a1 - a0) * c;
        frameBox(sc, f, a - 0.13, a + 0.13, dF - 0.38, dF, zb + 0.06, zb + 0.32, "#111418", { tag, part: "camera" });
        const lp = [P(f, a - 0.07, dF - 0.39, zb + 0.12), P(f, a + 0.07, dF - 0.39, zb + 0.12), P(f, a + 0.07, dF - 0.39, zb + 0.26), P(f, a - 0.07, dF - 0.39, zb + 0.26)];
        sc.add(lp, "#4DA3FF", { n: faceNormal(lp, out), glow: true, tag, part: "camera", bias: 0.01 });
      });
    });
  }

  // Decals: the club crest in the seats, and the club's name lettered across them
  if (decals.length) {
    const fw = readsForward(f);
    decals.forEach((r) => {
      const p = prof[r.tier];
      const aL = fw ? r.a0 : r.a1, aR = fw ? r.a1 : r.a0;
      // Top-left of the art is the back row, left as seen from the pitch
      const O = S(p, aL, r.t1, 0.02), X = S(p, aR, r.t1, 0.02), Y = S(p, aL, r.t0, 0.02);
      const ux = sub(X, O), uy = sub(Y, O);
      const W = r.a1 - r.a0, H = tierSlant(p) * (r.t1 - r.t0);
      const w = 100, h = (100 * H) / Math.max(0.01, W);
      const pts = [O, X, [X[0] + uy[0], X[1] + uy[1], X[2] + uy[2]], Y];
      const seatsCol = st.seatColor || "#8E8E93";
      let color = type === "seats" ? st.seatColor2 || "#FFFFFF" : "#FFFFFF";
      if (lightness(color) - lightness(seatsCol) < 0.15 && lightness(seatsCol) - lightness(color) < 0.15) color = lightness(seatsCol) > 0.6 ? "#111111" : "#FFFFFF";
      const decal = { kind: r.kind, o: O, ux, uy, w, h, color };
      if (r.kind === "text") {
        const n = Math.max(1, r.text.length);
        decal.text = r.text;
        decal.font = Math.max(4, Math.min(h * 0.78, w / (n * 0.66)));
        decal.y = h / 2 + decal.font * 0.36;
      }
      sc.add(pts, color, { n: faceNormal(pts, toward), tag, part: r.kind === "text" ? "nameDecal" : "crestDecal", decal, sortAt: groupPts[r.tier], sortMin: true });
    });
  }

  // Building work: scaffold + crane
  if (works && lod < 2) scaffold(sc, P(f, L * 0.15, back * 0.3, 0), P(f, L * 0.85, back * 0.9, 0), wallTop + 1.5, 1, tag);
}

/**
 * Corner arcs: each corner is a quarter-bowl centred on the pitch's corner
 * flag. φ runs from the stand at `a0` to the stand at `a1`; at either end the
 * arc's cross-section is exactly that stand's own end profile, so the bowl
 * sweeps round and joins both neighbours without a step.
 */
export const CORNER_ARCS = {
  nw: { c: [PX0, PY0], a0: Math.PI, a1: Math.PI * 1.5, A: "west", B: "north" },
  ne: { c: [PX1, PY0], a0: Math.PI * 1.5, a1: Math.PI * 2, A: "north", B: "east" },
  se: { c: [PX1, PY1], a0: 0, a1: Math.PI * 0.5, A: "east", B: "south" },
  sw: { c: [PX0, PY1], a0: Math.PI * 0.5, a1: Math.PI, A: "south", B: "west" },
};

/** Point on a corner arc: t 0→1 along the arc, d back from the front, z up. */
export function cornerPoint(ck, t, d, z) {
  const k = CORNER_ARCS[ck];
  const phi = k.a0 + (k.a1 - k.a0) * t;
  const r = GAP + d;
  return [k.c[0] + Math.cos(phi) * r, k.c[1] + Math.sin(phi) * r, z];
}

/**
 * The tier profile of a corner at t (0..1): each tier blends from stand A's
 * end (t = 0) to stand B's end (t = 1). Only the tiers both stands have are
 * carried round, so the bowl never stands taller than either neighbour.
 */
export function cornerProfileAt(profA, profB, t) {
  const n = Math.min(profA.length, profB.length);
  const lerp = (a, b) => a + (b - a) * t;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = profA[i], b = profB[i];
    out.push({ d0: lerp(a.d0, b.d0), d1: lerp(a.d1, b.d1), z0: lerp(a.z0, b.z0), z1: lerp(a.z1, b.z1), rows: Math.max(1, Math.round(lerp(a.rows, b.rows))), t: i });
  }
  return out;
}

/** A curved corner fill joining its two neighbouring stands. */
function drawCorner(sc, ck, stadium, opts) {
  const arc = CORNER_ARCS[ck];
  const rawA = stadium.stands?.[arc.A];
  const rawB = stadium.stands?.[arc.B];
  if (!rawA && !rawB) return;
  const stA = normalizeStand(rawA || rawB);
  const stB = normalizeStand(rawB || rawA);
  const profA = tierProfile(stA, standFrame(arc.A));
  const profB = tierProfile(stB, standFrame(arc.B));
  if (!profA.length || !profB.length) return;
  // Looks (type, colours, roof, cladding) come from the lower of the two, as before
  const topOf = (p) => p.reduce((m, q) => Math.max(m, q.z1), 0);
  const st = { ...(topOf(profA) <= topOf(profB) ? stA : stB), extras: {}, works: null };
  const type = getStandType(st.type).id;
  const lod = opts.lod || 0;
  const tag = opts.tag;
  const wall = getWall(st.wall).color;
  const nArc = lod >= 2 ? 3 : lod ? 4 : 6;
  const Q = (t, d, z) => cornerPoint(ck, t, d, z);
  // Profiles at every arc node
  const nodes = [];
  for (let i = 0; i <= nArc; i++) {
    const t = i / nArc;
    const prof = cornerProfileAt(profA, profB, t);
    const back = prof.reduce((m, p) => Math.max(m, p.d1), 0) + 0.25;
    const top = prof.reduce((m, p) => Math.max(m, p.z1), 0);
    nodes.push({ t, prof, back, top });
  }
  const nTier = nodes[0].prof.length;
  const towardAt = (t) => {
    const phi = arc.a0 + (arc.a1 - arc.a0) * t;
    return [-Math.cos(phi), -Math.sin(phi), 0.8];
  };

  for (let s = 0; s < nArc; s++) {
    const A = nodes[s], B = nodes[s + 1];
    const toward = towardAt((A.t + B.t) / 2);
    for (let ti = 0; ti < nTier; ti++) {
      const pa = A.prof[ti], pb = B.prof[ti];
      const nBand = Math.min(Math.min(pa.rows, pb.rows), type === "rail" || lod >= 2 ? 1 : lod ? 2 : 3);
      for (let b = 0; b < nBand; b++) {
        const f0 = b / nBand, f1 = (b + 1) / nBand;
        const at = (p, f) => [p.d0 + (p.d1 - p.d0) * f, p.z0 + (p.z1 - p.z0) * f];
        const [da0, za0] = at(pa, f0), [da1, za1] = at(pa, f1), [db0, zb0] = at(pb, f0), [db1, zb1] = at(pb, f1);
        const pts = [Q(A.t, da0, za0), Q(B.t, db0, zb0), Q(B.t, db1, zb1), Q(A.t, da1, za1)];
        const col = seatColorFor(st, s, b + ti * 7, nArc, nBand, opts.crowd, opts.teamColors);
        if (!sc.gl) sc.add(pts, col, { n: faceNormal(pts, toward), tag });
      }
      // Riser under the front of an upper tier
      if (ti > 0 && lod < 2) {
        const fp = [Q(A.t, pa.d0, pa.z0 - 0.55), Q(B.t, pb.d0, pb.z0 - 0.55), Q(B.t, pb.d0, pb.z0), Q(A.t, pa.d0, pa.z0)];
        sc.add(fp, st.fasciaColor || "#1E2533", { n: faceNormal(fp, toward), tag });
      }
    }
    // Front rail
    const rp = [Q(A.t, -0.05, 0.25), Q(B.t, -0.05, 0.25), Q(B.t, -0.05, 0.6), Q(A.t, -0.05, 0.6)];
    sc.add(rp, type === "rail" ? "#D8D8D8" : shade(wall, 0.8), { n: faceNormal(rp, toward), tag });
    // Back wall (cladding) following the curve
    const wp = [Q(A.t, A.back, 0), Q(B.t, B.back, 0), Q(B.t, B.back, B.top + 0.35), Q(A.t, A.back, A.top + 0.35)];
    sc.add(wp, wall, { n: faceNormal(wp, [-toward[0], -toward[1], 0]), tag, windows: st.wall === "glass" });
  }
  // Ends only where there's no stand to butt up against
  [[0, rawA], [nArc, rawB]].forEach(([i, raw]) => {
    if (raw) return;
    const nd = nodes[i];
    const pts = [Q(nd.t, 0, 0), Q(nd.t, 0, 0.25)];
    nd.prof.forEach((p) => {
      if (p.t) pts.push(Q(nd.t, p.d0, p.z0 - 0.55));
      pts.push(Q(nd.t, p.d0, p.z0), Q(nd.t, p.d1, p.z1));
    });
    pts.push(Q(nd.t, nd.back, nd.top + 0.35), Q(nd.t, nd.back, 0));
    const phi = arc.a0 + (arc.a1 - arc.a0) * nd.t;
    const side = i === 0 ? -1 : 1; // tangent direction leaving the arc
    sc.add(pts, shade(wall, 0.92), { n: [-Math.sin(phi) * side, Math.cos(phi) * side, 0], tag });
  });

  // Roof, curved with the bowl
  const roof = getRoof(st.roof);
  if (roof.cover > 0 && type !== "rail") {
    const rc = st.roofColor || "#8E99AB";
    // Roof floodlights on a neighbour carry on round the corner's roof edge
    const lit = !!(rawA?.extras?.roofLights || rawB?.extras?.roofLights);
    const frontAt = (nd) => (roof.cover >= 1 ? -0.4 : nd.back * 0.48);
    for (let s = 0; s < nArc; s++) {
      const A = nodes[s], B = nodes[s + 1];
      const frontA = roof.cover >= 1 ? -0.4 : A.back * 0.48, frontB = roof.cover >= 1 ? -0.4 : B.back * 0.48;
      const zA = A.top + 1.5, zB = B.top + 1.5;
      const rp = [Q(A.t, A.back + 0.3, zA), Q(B.t, B.back + 0.3, zB), Q(B.t, frontB, zB - 0.5), Q(A.t, frontA, zA - 0.5)];
      sc.add(rp, rc, { n: faceNormal(rp, [0, 0, 1]), tag, two: true, roof: true });
      if (lod < 2) {
        const fp = [Q(A.t, frontA, zA - 0.95), Q(B.t, frontB, zB - 0.95), Q(B.t, frontB, zB - 0.5), Q(A.t, frontA, zA - 0.5)];
        sc.add(fp, st.fasciaColor || "#1E2533", { n: faceNormal(fp, towardAt((A.t + B.t) / 2)), tag });
      }
      if (lit) {
        const lp = [Q(A.t, frontA - 0.06, zA - 0.86), Q(B.t, frontB - 0.06, zB - 0.86), Q(B.t, frontB - 0.06, zB - 0.56), Q(A.t, frontA - 0.06, zA - 0.56)];
        sc.add(lp, ROOF_LAMP, { n: faceNormal(lp, towardAt((A.t + B.t) / 2)), tag, glow: true, lamp: true });
      }
    }
    if (lit) {
      // Arc length of the roof edge, for spacing the glows
      const mid = nodes[Math.floor(nArc / 2)];
      const r = GAP + frontAt(mid);
      const len = Math.abs(arc.a1 - arc.a0) * Math.max(1, r);
      roofLightGlows(sc, (a) => Q(a / len, frontAt(mid), mid.top + 1.5 - 0.7), len);
    }
  }
}

/** Scaffold poles, netting and a tower crane around a footprint. */
function scaffold(sc, a, b, h, progress = 0.5, tag) {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const net = h * (0.4 + progress * 0.6);
  sc.add([[x0, y1, 0], [x1, y1, 0], [x1, y1, net], [x0, y1, net]], "#E8893A", { n: [0, 1, 0], opacity: 0.38, tag });
  sc.add([[x1, y0, 0], [x1, y1, 0], [x1, y1, net], [x1, y0, net]], "#E8893A", { n: [1, 0, 0], opacity: 0.38, tag });
  [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].forEach(([x, y]) => box(sc, x - 0.08, y - 0.08, 0, 0.16, 0.16, net + 0.4, "#9AA0A8", { extra: { tag } }));
  // Crane (in 3D it turns: the engine draws it)
  if (sc.gl) {
    sc.cranes.push({ x: x0 + (x1 - x0) * 0.25, y: y0 + (y1 - y0) * 0.3, h: h + 6 });
    return;
  }
  const cx = x0 + (x1 - x0) * 0.25, cy = y0 + (y1 - y0) * 0.3;
  const ch = h + 6;
  box(sc, cx - 0.25, cy - 0.25, 0, 0.5, 0.5, ch, "#F2C230", { extra: { tag } });
  box(sc, cx - 3, cy - 0.15, ch, 9, 0.3, 0.35, "#F2C230", { extra: { tag } });
  box(sc, cx - 3, cy - 0.3, ch - 0.6, 1.2, 0.6, 0.6, "#5B6270", { extra: { tag } });
  sc.add([[cx + 5, cy, ch], [cx + 5.04, cy, ch], [cx + 5.04, cy, ch - 4], [cx + 5, cy, ch - 4]], "#333", { two: true, n: [0, 1, 0], tag });
}

// ─────────────────────────────────────────────────────────────────────────────
// Pitch, floodlights, boards
// ─────────────────────────────────────────────────────────────────────────────

function drawPitch(sc, o, lod = 0) {
  const cond = o.pitchCondition ?? 70;
  const base = mix("#8A7A45", "#3E9E46", Math.max(0, Math.min(1, cond / 90)));
  rect(sc, SX0 + 0.2, SY0 + 0.2, SX1 - SX0 - 0.4, SY1 - SY0 - 0.4, 0.01, "#4C8A4A");
  rect(sc, PX0 - GAP + 0.1, PY0 - GAP + 0.1, PX1 - PX0 + 2 * GAP - 0.2, PY1 - PY0 + 2 * GAP - 0.2, 0.015, shade(base, 0.85));
  const stripes = lod >= 2 ? 6 : 12;
  for (let i = 0; i < stripes; i++) {
    const x0 = PX0 + ((PX1 - PX0) * i) / stripes;
    rect(sc, x0, PY0, (PX1 - PX0) / stripes, PY1 - PY0, 0.02, i % 2 ? base : shade(base, 1.09), { pitch: true });
  }
  // Worn goalmouths when the pitch is poor
  if (cond < 60 && lod < 2) {
    const wear = (60 - cond) / 60;
    [[PX0 + 0.3], [PX1 - 3.3]].forEach(([x]) => rect(sc, x, (PY0 + PY1) / 2 - 2.2, 3, 4.4, 0.025, mix(base, "#7A5C34", 0.5 + wear * 0.4), { pitch: true, opacity: 0.4 + wear * 0.5 }));
    rect(sc, (PX0 + PX1) / 2 - 1.5, (PY0 + PY1) / 2 - 1.5, 3, 3, 0.025, mix(base, "#7A5C34", 0.4 + wear * 0.4), { pitch: true, opacity: 0.3 + wear * 0.4 });
  }
  const line = "rgba(255,255,255,0.92)";
  const lw = 0.13;
  const L = (x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * lw, ny = (dx / l) * lw;
    flat(sc, [[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], 0.03, line, { line: true });
  };
  L(PX0, PY0, PX1, PY0); L(PX0, PY1, PX1, PY1); L(PX0, PY0, PX0, PY1); L(PX1, PY0, PX1, PY1);
  const mx = (PX0 + PX1) / 2, my = (PY0 + PY1) / 2;
  L(mx, PY0, mx, PY1);
  if (lod >= 2) return;
  // Centre circle as one ring polygon (outer loop round, inner loop back)
  const ring = (r) => Array.from({ length: 21 }, (_, i) => [mx + Math.cos((i / 20) * Math.PI * 2) * r, my + Math.sin((i / 20) * Math.PI * 2) * r]);
  flat(sc, [...ring(1.5 + lw), ...ring(1.5 - lw).reverse()], 0.03, line, { line: true });
  [[PX0, 1], [PX1, -1]].forEach(([x, dir]) => {
    L(x, my - 3.3, x + dir * 2.7, my - 3.3); L(x + dir * 2.7, my - 3.3, x + dir * 2.7, my + 3.3); L(x, my + 3.3, x + dir * 2.7, my + 3.3);
    L(x, my - 1.5, x + dir * 0.9, my - 1.5); L(x + dir * 0.9, my - 1.5, x + dir * 0.9, my + 1.5); L(x, my + 1.5, x + dir * 0.9, my + 1.5);
    // Goal
    const gx = x - dir * 0.35;
    box(sc, Math.min(gx, x) - 0.02, my - 0.62, 0, 0.35, 0.06, 0.42, "#FFFFFF");
    box(sc, Math.min(gx, x) - 0.02, my + 0.56, 0, 0.35, 0.06, 0.42, "#FFFFFF");
    box(sc, Math.min(gx, x) - 0.02, my - 0.62, 0.38, 0.35, 1.24, 0.05, "#FFFFFF");
  });
  drawBoards(sc, o, mx);
  // Dugouts by the halfway line
  [mx - 2.4, mx + 1.2].forEach((x) => {
    box(sc, x, PY1 + 0.08, 0, 1.2, 0.45, 0.42, "#2B3240", { top: "#9CC8E8" });
  });
}

/**
 * The board run in front of each stand: "led" or "printed" when the stand has
 * that extra, "basic" for the two spaces every ground has (a few boards on
 * each touchline), or null (nothing in front of an end stand).
 */
export function boardStyles(stadium) {
  const out = {};
  STAND_KEYS.forEach((k) => {
    const ex = stadium?.stands?.[k]?.extras || {};
    out[k] = ex.ledBoards ? "led" : ex.boards ? "printed" : k === "north" || k === "south" ? "basic" : null;
  });
  return out;
}

const BOARD_RUNS = {
  north: { lo: PX0 + 0.8, hi: PX1 - 0.8, pt: (a, z) => [a, PY0 - 0.35, z], n: [0, 1, 0] },
  south: { lo: PX0 + 0.8, hi: PX1 - 0.8, pt: (a, z) => [a, PY1 + 0.35, z], n: [0, -1, 0] },
  west: { lo: PY0 + 0.8, hi: PY1 - 0.8, pt: (a, z) => [PX0 - 0.55, a, z], n: [1, 0, 0] },
  east: { lo: PY0 + 0.8, hi: PY1 - 0.8, pt: (a, z) => [PX1 + 0.55, a, z], n: [-1, 0, 0] },
};

/** Pitchside boards in sponsor colours, per side, in the style that side paid for. */
function drawBoards(sc, o, mx) {
  const cols = o.boardColors?.length ? o.boardColors : ["#FFFFFF", o.teamColor || "#C8102E"];
  const styles = boardStyles(o.stadium);
  STAND_KEYS.forEach((k) => {
    const style = styles[k];
    if (!style) return;
    const run = BOARD_RUNS[k];
    const span = run.hi - run.lo;
    const back = [-run.n[0], -run.n[1], 0];
    const off = (pt, e) => [pt[0] - run.n[0] * e, pt[1] - run.n[1] * e, pt[2]];
    const quad = (a0, a1, z0, z1, e = 0) => [off(run.pt(a0, z0), e), off(run.pt(a1, z0), e), off(run.pt(a1, z1), e), off(run.pt(a0, z1), e)];
    const meta = { board: true, part: `board-${style}`, side: k };
    let list;
    if (style === "basic") list = [0, 1, 2, 3].map((i) => [run.lo + (span * (2 * i + 0.5)) / 8, run.lo + (span * (2 * i + 1.5)) / 8]);
    else {
      const n = Math.max(4, Math.round(span / (style === "led" ? 1.1 : 1.4)));
      const gap = style === "led" ? 0 : 0.1;
      list = Array.from({ length: n }, (_, i) => [run.lo + (span * i) / n, run.lo + (span * (i + 1)) / n - gap]);
    }
    // The dugouts sit in front of the middle of the south touchline
    if (k === "south") list = list.filter(([a0, a1]) => a1 < mx - 2.5 || a0 > mx + 2.5);
    const h = style === "led" ? 0.45 : 0.38;
    list.forEach(([a0, a1], i) => {
      const c = cols[i % cols.length];
      sc.add(quad(a0, a1, 0, h, 0.04), "#3A3F48", { n: back, ...meta, back: true });
      if (style === "led") {
        sc.add(quad(a0, a1, 0, h), mix(c, "#FFFFFF", 0.15), { n: run.n, glow: true, ...meta });
        sc.add(quad(a0, a1, h * 0.55, h * 0.68, -0.01), mix(c, "#FFFFFF", 0.6), { n: run.n, glow: true, ...meta });
        sc.add(quad(a0, a1, h, h + 0.06, 0.02), "#0D1117", { n: [0, 0, 1], ...meta });
      } else {
        sc.add(quad(a0, a1, 0, h), c, { n: run.n, ...meta });
        // A white sponsor panel on each printed board (team colour on white boards)
        const w = (a1 - a0) * 0.6;
        const am = (a0 + a1) / 2;
        sc.add(quad(am - w / 2, am + w / 2, h * 0.32, h * 0.68, -0.01), lightness(c) > 0.85 ? o.teamColor || "#C8102E" : "#FFFFFF", { n: run.n, ...meta });
      }
    });
  });
}

function drawFloodlights(sc, o) {
  const lux = o.lux || 800;
  // A corner stand takes down the pylon standing in its corner
  const masts = pylonCorners(lux).filter((ck) => !o.stadium?.corners?.[ck]).map((ck) => PYLON_SPOTS[ck]);
  const h = lux >= 3500 ? 18 : lux >= 2400 ? 16 : lux >= 1600 ? 14 : 12;
  masts.forEach(([x, y]) => {
    if (sc.gl) {
      sc.gl.mast(sc, x, y, h, lux);
      sc.lights.push({ at: [x, y, h + 0.9], r: lampRadius(lux) });
      return;
    }
    box(sc, x - 0.18, y - 0.18, 0, 0.36, 0.36, h, "#AEB4BF", { extra: { mast: true } });
    const dx = x < 45 ? 1 : -1, dy = y < 45 ? 1 : -1;
    const hx = x - 1.1, hy = y - 0.2;
    sc.add([[hx, hy, h - 0.2], [hx + 2.2, hy, h - 0.2], [hx + 2.2, hy, h + 1.3], [hx, hy, h + 1.3]], lux >= 3500 ? ELITE_LAMP : "#FFF3C2", { two: true, n: [dx, dy, 0.3], glow: true, lamp: true });
    sc.lights.push({ at: [x, y, h + 0.5], r: lampRadius(lux) });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Buildings on plots
// ─────────────────────────────────────────────────────────────────────────────

const lift = (n) => Math.max(1, n || 1);

function drawBuilding(sc, b, x0, y0, o) {
  const lv = lift(b.level);
  const tag = { kind: "plot", id: b.plotId };
  const ex = { tag };
  const team = o.teamColor || "#C8102E";
  const X = x0 + 1, Y = y0 + 1, W = 8;
  const win = (x, y, w, h, z, along = true, count = 3) => {
    for (let i = 0; i < count; i++) {
      const a = (w / count) * (i + 0.25);
      if (along) sc.add([[x + a, y, z], [x + a + w / count * 0.5, y, z], [x + a + w / count * 0.5, y, z + h], [x + a, y, z + h]], "#BFE0FF", { n: [0, 1, 0], glow: true, window: true, tag });
      else sc.add([[x, y + a, z], [x, y + a + w / count * 0.5, z], [x, y + a + w / count * 0.5, z + h], [x, y + a, z + h]], "#BFE0FF", { n: [1, 0, 0], glow: true, window: true, tag });
    }
  };
  // Hard standing under most buildings
  const pave = (c = "#B9B4A8") => rect(sc, x0 + 0.5, y0 + 0.5, T - 1, T - 1, 0.02, c, { tag });
  switch (b.type) {
    case "trainingGround": case "trainingPitch": {
      rect(sc, X, Y, W, W, 0.02, "#3E9E46", { tag });
      for (let i = 0; i < 4; i++) rect(sc, X + i * 2, Y, 1, W, 0.025, "#47A850", { tag });
      rect(sc, X + 0.3, Y + 0.3, W - 0.6, 0.12, 0.03, "#FFF", { tag }); rect(sc, X + 0.3, Y + W - 0.42, W - 0.6, 0.12, 0.03, "#FFF", { tag });
      rect(sc, X + W / 2 - 0.06, Y + 0.3, 0.12, W - 0.6, 0.03, "#FFF", { tag });
      if (b.type === "trainingGround") box(sc, X + 0.2, Y + 0.2, 0, 3 + lv * 0.2, 2, 1.4 + lv * 0.15, "#5C6B85", { top: "#7E8CA6", extra: ex });
      break;
    }
    case "youthAcademy": {
      pave();
      const f = 1 + Math.ceil(lv / 3);
      box(sc, X, Y + 1, 0, W, 4, f * 1.4, "#B4643C", { top: "#D68A5E", extra: ex });
      for (let k = 0; k < f; k++) win(X, Y + 5, W, 0.6, k * 1.4 + 0.4, true, 4);
      if (lv >= 4) rect(sc, X, Y + 5.5, W, 2.4, 0.03, "#3E9E46", { tag });
      break;
    }
    case "medicalCentre": {
      pave();
      box(sc, X + 1, Y + 1, 0, 6, 6, 1.6 + lv * 0.25, "#EEF2F6", { extra: ex });
      const z = 1.6 + lv * 0.25 + 0.01;
      sc.add([[X + 3.6, Y + 2.4, z], [X + 4.4, Y + 2.4, z], [X + 4.4, Y + 5.6, z], [X + 3.6, Y + 5.6, z]], "#E63946", { n: [0, 0, 1], tag });
      sc.add([[X + 2.4, Y + 3.6, z], [X + 5.6, Y + 3.6, z], [X + 5.6, Y + 4.4, z], [X + 2.4, Y + 4.4, z]], "#E63946", { n: [0, 0, 1], tag });
      win(X + 1, Y + 7, 6, 0.5, 0.6, true, 4);
      break;
    }
    case "scoutingNetwork": {
      pave();
      box(sc, X + 1, Y + 1.5, 0, 6, 5, 1.8 + lv * 0.3, "#4B3F72", { top: "#7466A8", extra: ex });
      win(X + 1, Y + 6.5, 6, 0.5, 0.8, true, 4);
      break;
    }
    case "commercialDept": {
      pave("#8D96A3");
      const h = 3 + lv * 1.2;
      box(sc, X + 1.5, Y + 1.5, 0, 5, 5, h, "#2F5D8C", { top: "#5C8DC0", extra: ex });
      for (let k = 0; k < Math.floor(h / 1.2); k++) { win(X + 1.5, Y + 6.5, 5, 0.6, k * 1.2 + 0.3, true, 4); win(X + 6.5, Y + 1.5, 5, 0.6, k * 1.2 + 0.3, false, 4); }
      break;
    }
    case "fanShop": {
      pave();
      box(sc, X + 0.5, Y + 2, 0, 7, 4.5, 1.6 + lv * 0.2, "#F4F1EA", { top: team, extra: ex });
      sc.add([[X + 0.5, Y + 6.5, 1.2], [X + 7.5, Y + 6.5, 1.2], [X + 7.5, Y + 7.4, 0.9], [X + 0.5, Y + 7.4, 0.9]], team, { n: [0, 0.4, 1], tag });
      win(X + 0.5, Y + 6.5, 7, 0.6, 0.2, true, 3);
      break;
    }
    case "hospitality": {
      pave("#CFC8BA");
      box(sc, X + 0.5, Y + 1, 0, 7, 6, 1.4 + lv * 0.25, "#C9A227", { top: "#E6C766", extra: ex });
      win(X + 0.5, Y + 7, 7, 0.8, 0.3, true, 4); win(X + 7.5, Y + 1, 6, 0.8, 0.3, false, 3);
      break;
    }
    case "bar": {
      pave("#A89C88");
      gableHouse(sc, X + 1, Y + 1.5, 6, 5, 1.6 + lv * 0.15, 1.3, "#8A4B38", "#3A3A3A", true, ex);
      win(X + 1, Y + 6.5, 6, 0.6, 0.4, true, 3);
      sc.add([[X + 3, Y + 6.55, 1.5], [X + 5, Y + 6.55, 1.5], [X + 5, Y + 6.55, 1.9], [X + 3, Y + 6.55, 1.9]], "#E0A458", { n: [0, 1, 0], tag });
      break;
    }
    case "foodStand": {
      pave();
      for (let i = 0; i < Math.min(4, lv + 1); i++) {
        const kx = X + (i % 2) * 4, ky = Y + Math.floor(i / 2) * 4;
        box(sc, kx + 0.5, ky + 0.5, 0, 2.6, 2, 1.1, "#F2F2F2", { top: "#FF9F0A", extra: ex });
        sc.add([[kx + 0.5, ky + 2.5, 1], [kx + 3.1, ky + 2.5, 1], [kx + 3.1, ky + 3.1, 0.75], [kx + 0.5, ky + 3.1, 0.75]], "#FF9F0A", { n: [0, 0.4, 1], tag });
      }
      break;
    }
    case "toilets": {
      pave();
      for (let i = 0; i < Math.min(3, lv); i++) box(sc, X + 0.5 + i * 2.6, Y + 2, 0, 2.2, 3.5, 1.2, "#5AC8FA", { top: "#3A9FD0", extra: ex });
      break;
    }
    case "ticketOffice": {
      pave();
      box(sc, X + 2, Y + 2, 0, 4, 3, 1.4, "#4DA3FF", { top: "#2F6FB5", extra: ex });
      win(X + 2, Y + 5, 4, 0.6, 0.4, true, 3);
      for (let i = 0; i < 3 + lv; i++) box(sc, X + 0.6 + i * 1.1, Y + 6.2, 0, 0.3, 0.9, 0.7, "#9AA0A8", { extra: ex });
      break;
    }
    case "carPark": {
      rect(sc, X, Y, W, W, 0.02, "#4A4F59", { tag });
      for (let i = 0; i < 5; i++) rect(sc, X + 0.2 + i * 1.6, Y + 0.2, 0.06, 3, 0.025, "#E8E8E8", { tag });
      const cars = Math.min(10, 3 + lv * 2);
      for (let i = 0; i < cars; i++) {
        const c = ["#C0392B", "#2C3E50", "#ECF0F1", "#2980B9", "#F1C40F", "#7F8C8D"][Math.floor(hashN(`${b.plotId}${i}`) * 6)];
        box(sc, X + 0.45 + (i % 5) * 1.6, Y + 0.6 + Math.floor(i / 5) * 4.2, 0, 1, 1.9, 0.55, c, { top: shade(c, 1.15), extra: ex });
      }
      if (lv >= 4) box(sc, X, Y + 4.4, 0, W, 3.4, 2.2, "#8D96A3", { top: "#6B7380", extra: ex });
      break;
    }
    case "fanZone": {
      rect(sc, X, Y, W, W, 0.02, "#6E5E9E", { tag });
      [["#FF5C7A", 1.5, 1.5], ["#FFC94A", 5, 1.5], [team, 1.5, 5]].forEach(([c, dx, dy]) => pyramid(sc, X + dx + 0.8, Y + dy + 0.8, 0, 1.2, 1.8 + lv * 0.1, c, ex));
      box(sc, X + 4.5, Y + 5, 0, 3, 0.4, 2.6, "#13223A", { extra: { ...ex, glow: true, screen: true } });
      break;
    }
    case "museum": {
      pave("#D8D2C4");
      box(sc, X + 1, Y + 1.5, 0, 6, 4.5, 2 + lv * 0.2, "#E9E3D3", { top: "#D6CDB7", extra: ex });
      for (let i = 0; i < 5; i++) box(sc, X + 1.2 + i * 1.35, Y + 6, 0, 0.3, 0.3, 2 + lv * 0.2, "#F4F0E6", { extra: ex });
      gableHouse(sc, X + 1, Y + 6, 6, 0.6, 2 + lv * 0.2, 0.7, "#E9E3D3", "#C7BFA8", true, ex);
      break;
    }
    case "hotel": {
      pave("#8D96A3");
      const h = 5 + lv * 1.6;
      box(sc, X + 1.5, Y + 2, 0, 5, 4, h, "#A78BFA", { top: "#C9B8FF", extra: ex });
      for (let k = 0; k < Math.floor(h / 1.1); k++) { win(X + 1.5, Y + 6, 5, 0.5, k * 1.1 + 0.3, true, 5); win(X + 6.5, Y + 2, 4, 0.5, k * 1.1 + 0.3, false, 4); }
      break;
    }
    case "communityHub": {
      pave();
      gableHouse(sc, X + 1, Y + 1.5, 6, 5, 1.5 + lv * 0.15, 1.1, "#FF8C42", "#7A4A2A", false, ex);
      win(X + 1, Y + 6.5, 6, 0.5, 0.5, true, 3);
      break;
    }
    case "clubhouse": {
      pave("#A89C88");
      const w = 4 + lv * 0.9;
      gableHouse(sc, X + (W - w) / 2, Y + 1.5, w, 4.5, 1.6 + lv * 0.3, 1.2, lv >= 4 ? "#E8E2D4" : "#B8865B", lv >= 3 ? "#2E4A3A" : "#5A3E2B", true, ex);
      win(X + (W - w) / 2, Y + 6, w, 0.7, 0.5, true, 3 + lv);
      if (lv >= 2) box(sc, X + 1, Y + 6.3, 0, W - 2, 1.4, 0.15, "#8B6B4A", { extra: ex });
      break;
    }
    case "changingRooms": {
      pave();
      box(sc, X + 1, Y + 2, 0, 6, 4, 1.3 + lv * 0.25, "#7FA7D9", { top: "#5E86B8", extra: ex });
      win(X + 1, Y + 6, 6, 0.4, 0.7, true, 3);
      break;
    }
    case "firstAid": {
      pave();
      box(sc, X + 3, Y + 3, 0, 2.4, 2, 1.2, "#FFFFFF", { extra: ex });
      sc.add([[X + 3.9, Y + 5, 0.4], [X + 4.5, Y + 5, 0.4], [X + 4.5, Y + 5, 1], [X + 3.9, Y + 5, 1]], "#E63946", { n: [0, 1, 0], tag });
      break;
    }
    case "policeBox": {
      pave();
      box(sc, X + 3, Y + 3, 0, 2, 2, 2.6, "#3E6FB0", { top: "#2C4F80", extra: ex });
      win(X + 3, Y + 5, 2, 0.5, 1.8, true, 2);
      break;
    }
    case "mediaCentre": {
      pave("#8D96A3");
      box(sc, X + 1, Y + 1.5, 0, 6, 5, 2 + lv * 0.5, "#3B3555", { top: "#5A527E", extra: ex });
      win(X + 1, Y + 6.5, 6, 0.7, 0.6, true, 4);
      pyramid(sc, X + 5.5, Y + 3, 2 + lv * 0.5, 0.9, 0.6, "#D8DDE6", ex);
      break;
    }
    case "statue": {
      pave("#CFC8BA");
      box(sc, X + 3.2, Y + 3.2, 0, 1.6, 1.6, 0.9, "#9E9A90", { extra: ex });
      box(sc, X + 3.7, Y + 3.7, 0.9, 0.6, 0.6, 1.7, "#9C7A3C", { top: "#B8924A", extra: ex });
      break;
    }
    case "memorialGates": {
      pave("#CFC8BA");
      box(sc, X + 1, Y + 3.5, 0, 0.8, 0.8, 2.4, "#A3896B", { extra: ex });
      box(sc, X + 6.2, Y + 3.5, 0, 0.8, 0.8, 2.4, "#A3896B", { extra: ex });
      sc.add([[X + 1.8, Y + 3.9, 0.2], [X + 6.2, Y + 3.9, 0.2], [X + 6.2, Y + 3.9, 2.1], [X + 1.8, Y + 3.9, 2.1]], "#2B2B2B", { two: true, n: [0, 1, 0], opacity: 0.75, tag });
      break;
    }
    case "fiveASide": {
      for (let i = 0; i < Math.min(4, lv + 1); i++) {
        const fx = X + (i % 2) * 4.1, fy = Y + Math.floor(i / 2) * 4.1;
        rect(sc, fx, fy, 3.8, 3.8, 0.03, "#2FBF71", { tag });
        sc.add([[fx, fy + 3.8, 0], [fx + 3.8, fy + 3.8, 0], [fx + 3.8, fy + 3.8, 1.2], [fx, fy + 3.8, 1.2]], "#C8D0DA", { n: [0, 1, 0], opacity: 0.35, tag });
        sc.add([[fx + 3.8, fy, 0], [fx + 3.8, fy + 3.8, 0], [fx + 3.8, fy + 3.8, 1.2], [fx + 3.8, fy, 1.2]], "#C8D0DA", { n: [1, 0, 0], opacity: 0.35, tag });
      }
      break;
    }
    case "restaurant": {
      pave("#B9A88F");
      box(sc, X + 0.8, Y + 1, 0, 6.4, 3.4, 1.6 + lv * 0.15, "#7A5638", { top: lv >= 3 ? "#C9A67C" : "#6F8A4E", extra: ex });
      win(X + 0.8, Y + 4.4, 6.4, 0.9, 0.3, true, 5);
      for (let i = 0; i < 3 + lv; i++) pyramid(sc, X + 1 + (i % 4) * 2, Y + 5.8 + Math.floor(i / 4) * 1.6, 0.6, 0.55, 0.5, i % 2 ? "#FFFFFF" : team, ex);
      break;
    }
    case "cafe": {
      pave("#C4B69E");
      box(sc, X + 1.5, Y + 1.2, 0, 4, 3.6, 1.4, "#6B5F50", { top: "#4E5A52", extra: ex });
      pyramid(sc, X + 3.5, Y + 3, 1.4, 2.3, 1.1, "#4E5A52", ex);
      box(sc, X + 3.1, Y + 2.6, 2.3, 0.8, 0.8, 0.9, "#F6F2E9", { top: "#4B2F20", extra: ex });
      for (let i = 0; i < 2 + lv; i++) pyramid(sc, X + 1.2 + i * 1.5, Y + 6.6, 0.6, 0.5, 0.5, i % 2 ? "#FFFFFF" : "#C9905A", ex);
      break;
    }
    case "gym": {
      pave("#8D96A3");
      const h = 2 + lv * 0.7;
      box(sc, X + 0.6, Y + 1, 0, 6.8, 3.8, h, "#2D343B", { top: "#D5D9DB", extra: ex });
      for (let k = 0; k < Math.floor(h / 1.1); k++) win(X + 0.6, Y + 4.8, 6.8, 0.6, k * 1.1 + 0.3, true, 6);
      box(sc, X + 0.6, Y + 4.8, h - 0.3, 6.8, 0.1, 0.6, team, { extra: ex });
      if (lv >= 2) rect(sc, X + 3.4, Y + 5.8, 4, 1.9, 0.03, "#2F93B5", { tag });
      break;
    }
    case "eventsStage": {
      pave("#B9B4A8");
      box(sc, X + 1.4, Y + 0.6, 0, 5.2, 1.8, 0.4, "#6E5238", { extra: ex });
      sc.add([[X + 1.2, Y + 0.5, 0], [X + 1.8, Y + 0.5, 2.4], [X + 4, Y + 0.5, 3.4], [X + 6.2, Y + 0.5, 2.4], [X + 6.8, Y + 0.5, 0]], team, { two: true, n: [0, 1, 0], tag });
      sc.add([[X + 1.8, Y + 0.5, 2.4], [X + 4, Y + 0.5, 3.4], [X + 4, Y + 2.6, 3], [X + 1.6, Y + 2.6, 2]], "#F2F1EC", { two: true, n: [-0.3, 0, 1], tag });
      sc.add([[X + 4, Y + 0.5, 3.4], [X + 6.2, Y + 0.5, 2.4], [X + 6.4, Y + 2.6, 2], [X + 4, Y + 2.6, 3]], "#E2E1DB", { two: true, n: [0.3, 0, 1], tag });
      for (let i = 0; i < 3 + lv; i++) box(sc, X + 1.6 - Math.min(1.4, i * 0.3), Y + 3.6 + i * 0.6, 0, 4.8 + Math.min(2.8, i * 0.6), 0.4, 0.25 + i * 0.16, "#A67B52", { extra: ex });
      break;
    }
    case "gamesArena": {
      pave("#6C6F75");
      const h = 2.6 + lv * 0.4;
      box(sc, X + 0.8, Y + 1, 0, 6.4, 4, h, "#23272F", { top: "#3A3F48", extra: ex });
      box(sc, X + 2.4, Y + 5, 0.9, 3.2, 0.1, h - 1.2, "#3B2FA0", { extra: { ...ex, glow: true, screen: true } });
      ["#7A5CFF", "#2FD3E0", team].forEach((c, i) => box(sc, X + 1.2 + i * 2.6, Y + 6.6, 0, 0.12, 0.12, 1.4, c, { extra: { ...ex, glow: true } }));
      break;
    }
    case "officeBlock": {
      pave("#8F9396");
      const h = 4 + lv * 1.9;
      box(sc, X + 2.6, Y + 1, 0, 4, 3.6, h, "#456078", { top: "#C9D2D8", extra: ex });
      box(sc, X + 0.4, Y + 1, 0, 2.2, 3.2, h * 0.65, "#7C8C98", { top: "#5F7340", extra: ex });
      for (let k = 0; k < Math.floor(h / 1.1); k++) { win(X + 2.6, Y + 4.6, 4, 0.6, k * 1.1 + 0.3, true, 5); win(X + 6.6, Y + 1, 3.6, 0.6, k * 1.1 + 0.3, false, 4); }
      break;
    }
    case "apartments": {
      pave("#A9A395");
      const h = 3 + lv * 0.9;
      const slab = (bx, by, w, d, hh, c) => { box(sc, bx, by, 0, w, d, hh, c, { top: "#8FA06B", extra: ex }); for (let k = 0; k < Math.floor(hh / 0.95); k++) win(bx, by + d, w, 0.45, k * 0.95 + 0.3, true, Math.max(2, Math.round(w))); };
      slab(X + 0.4, Y + 0.6, 4.6, 2, h, "#B08A68");
      if (lv >= 2) slab(X + 5.6, Y + 1.6, 1.9, 3.8, h * 0.85, "#9A5540");
      rect(sc, X + 0.4, Y + 3.6, 4.6, 2.4, 0.03, "#4F9A4C", { tag });
      tree(sc, X + 1.4, Y + 4.8, 0.45, 0.3); tree(sc, X + 3.6, Y + 4.6, 0.45, 0.7);
      break;
    }
    case "transitStop": {
      pave("#A5A49F");
      rect(sc, x0 + 0.5, Y + 2.6, T - 1, 1.3, 0.03, "#4A4F59", { tag }); rect(sc, x0 + 0.5, Y + 5.6, T - 1, 1.3, 0.03, "#4A4F59", { tag });
      for (let i = 0; i < 1 + lv; i++) { box(sc, X + 0.4 + i * 2, Y + 4.4, 0.9, 1.6, 0.8, 0.12, team, { extra: ex }); box(sc, X + 0.5 + i * 2, Y + 4.45, 0, 0.08, 0.08, 0.9, "#59616A", { extra: ex }); }
      box(sc, X + 1, Y + 2.8, 0.15, 2.4, 0.8, 1, team, { top: "#FFFFFF", extra: ex });
      if (lv >= 2) box(sc, X + 4.4, Y + 5.8, 0.15, 2.4, 0.8, 1, "#2F6FAE", { top: "#FFFFFF", extra: ex });
      if (lv >= 2) { box(sc, X + 1, Y + 0.3, 0, 6, 1.7, 1.2 + lv * 0.4, "#456078", { top: "#C9D2D8", extra: ex }); win(X + 1, Y + 2, 6, 0.7, 0.4, true, 6); }
      break;
    }
    case "cyclePark": {
      pave("#B4B1A8");
      rect(sc, X + 3.6, Y, 0.8, W, 0.03, "#A9473A", { tag });
      for (let r = 0; r < 1 + lv; r++) [0, 4.6].forEach((dx) => { box(sc, X + dx, Y + 0.6 + r * 2.4, 0.8, 3.4, 1.2, 0.12, team, { extra: ex }); box(sc, X + dx + 0.1, Y + 1.1 + r * 2.4, 0, 3.2, 0.15, 0.4, "#8B949B", { extra: ex }); });
      break;
    }
    case "sportsHall": {
      pave();
      gableHouse(sc, X + 0.4, Y + 0.6, 7.2, 3.8, 1.5 + lv * 0.15, 1.1, "#B28A5E", "#C7CDD1", true, ex);
      win(X + 0.4, Y + 4.4, 7.2, 0.8, 0.3, true, 7);
      rect(sc, X + 0.4, Y + 5.2, 3.4, 2.4, 0.03, "#2F5D8C", { tag });
      if (lv >= 2) rect(sc, X + 4.2, Y + 5.2, 3.4, 2.4, 0.03, "#3F7A52", { tag });
      break;
    }
    case "playPark": {
      rect(sc, x0 + 0.5, y0 + 0.5, T - 1, T - 1, 0.02, "#5E9E4C", { tag }); rect(sc, X + 0.6, Y + 0.8, 4.6, 3.8, 0.03, "#3C8FB5", { tag }); rect(sc, X + 5.4, Y + 4.6, 2.2, 2.6, 0.03, "#F0B93A", { tag });
      [["#E8663D", 1.4], [team, 3.6]].forEach(([c, dx]) => { box(sc, X + dx, Y + 1.6, 0, 0.8, 0.8, 1.2, "#A67B52", { extra: ex }); pyramid(sc, X + dx + 0.4, Y + 2, 1.2, 0.6, 0.7, c, ex); });
      pyramid(sc, X + 6.4, Y + 1.8, 0, 1.1, 1.8, "#C8333B", ex);
      if (lv >= 2) rect(sc, X + 0.8, Y + 5.2, 3.8, 2, 0.03, "#5AC8FA", { tag });
      break;
    }
    case "clubPark": {
      rect(sc, x0 + 0.5, y0 + 0.5, T - 1, T - 1, 0.02, "#55934A", { tag });
      flat(sc, Array.from({ length: 14 }, (_, i) => [X + 4.8 + Math.cos((i / 14) * 6.283) * 2.2, Y + 3 + Math.sin((i / 14) * 6.283) * 1.5]), 0.03, "#3C8FB5", { tag });
      rect(sc, X + 1.2, Y, 0.6, W, 0.03, "#CFC6B2", { tag }); rect(sc, X + 1.2, Y + 5.4, 6.4, 0.6, 0.03, "#CFC6B2", { tag });
      [[0.5, 0.8], [2.6, 0.7], [7.4, 1], [0.4, 4], [3, 6.8], [5.4, 7], [7.4, 6.7]].forEach(([a, c], i) => tree(sc, X + a, Y + c, 0.45 + (i % 3) * 0.08, (i * 0.23) % 1));
      if (lv >= 2) { box(sc, X + 2.4, Y + 4, 0, 1, 1, 0.8, "#F4F2EA", { extra: ex }); pyramid(sc, X + 2.9, Y + 4.5, 0.8, 0.75, 0.6, team, ex); }
      break;
    }
    case "supportersHall": {
      pave("#A89C88");
      gableHouse(sc, X + 0.8, Y + 1, 6.4, 3.8, 1.5 + lv * 0.15, 1.2, "#8B4A3A", "#3E4348", true, ex);
      win(X + 0.8, Y + 4.8, 6.4, 0.6, 0.4, true, 5);
      box(sc, X + 2.4, Y + 4.8, 1.05, 3.2, 0.1, 0.45, team, { extra: ex });
      for (let i = 0; i < 3 + lv; i++) { box(sc, X + 0.6 + i * 1.3, Y + 7, 0, 0.08, 0.08, 2, "#DDE1E4", { extra: ex }); sc.add([[X + 0.68 + i * 1.3, Y + 7, 1.5], [X + 1.4 + i * 1.3, Y + 7, 1.5], [X + 1.4 + i * 1.3, Y + 7, 2], [X + 0.68 + i * 1.3, Y + 7, 2]], i % 2 ? "#FFFFFF" : team, { two: true, n: [0, 1, 0], tag }); }
      break;
    }
    case "indoorDome": {
      pave("#A5A6A2");
      const R0 = 3.7, H = 2.6 + lv * 0.2, N = 14, P = (i, k) => { const a = (i / N) * 6.283, r = R0 * Math.cos((k / 4) * 1.5); return [X + 4 + Math.cos(a) * r, Y + 3.4 + Math.sin(a) * r * 0.85, H * Math.sin((k / 4) * 1.5)]; };
      for (let k = 0; k < 4; k++) for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N) * 6.283; sc.add([P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1)], k ? "#F1F3F2" : team, { n: [Math.cos(a) * (4 - k), Math.sin(a) * (4 - k), k + 0.6], tag }); }
      box(sc, X + 2, Y + 6.4, 0, 4, 1.3, 0.9 + lv * 0.2, "#456078", { top: "#C9D2D8", extra: ex });
      break;
    }
    case "scienceLab": {
      pave("#D3D6D6");
      const h = 1.8 + lv * 0.5;
      box(sc, X + 2, Y + 1, 0, 5.6, 3, h, "#F2F4F4", { top: "#FFFFFF", extra: ex }); box(sc, X + 0.6, Y + 1.4, 0, 2, 2.6, h + 0.6, "#4F8C96", { top: "#FFFFFF", extra: ex });
      for (let k = 0; k < Math.floor(h / 1); k++) win(X + 2.6, Y + 4, 5, 0.5, k + 0.3, true, 6);
      for (let i = 0; i < Math.min(3, 1 + Math.floor(lv / 2)); i++) rect(sc, X + 2 + i * 1.9, Y + 4.8, 1.5, 1.3, 0.03, "#2FA0A8", { tag });
      rect(sc, X, Y + 6.8, W, 0.9, 0.03, "#A9473A", { tag });
      break;
    }
    case "playersLodge": {
      rect(sc, x0 + 0.5, y0 + 0.5, T - 1, T - 1, 0.02, "#5E9E4C", { tag });
      gableHouse(sc, X + 1.4, Y + 0.6, 5.2, 2.2, 1.6, 1, "#C9BFA9", "#4A3F3A", true, ex); win(X + 1.4, Y + 2.8, 5.2, 0.5, 0.5, true, 5);
      if (lv >= 2) gableHouse(sc, X + 0.2, Y + 2.6, 1.8, 3.2, 1.5, 0.9, "#C9BFA9", "#4A3F3A", false, ex);
      if (lv >= 3) gableHouse(sc, X + 6, Y + 2.6, 1.8, 3.2, 1.5, 0.9, "#C9BFA9", "#4A3F3A", false, ex);
      flat(sc, Array.from({ length: 12 }, (_, i) => [X + 3.8 + Math.cos((i / 12) * 6.283) * 1.3, Y + 6.4 + Math.sin((i / 12) * 6.283) * 0.8]), 0.03, "#3C8FB5", { tag });
      break;
    }
    case "miniStadium": {
      pave("#A5A6A2");
      rect(sc, X + 1.2, Y + 2, 5.6, 4, 0.03, "#3E9E46", { tag }); for (let i = 0; i < 3; i++) rect(sc, X + 1.2 + i * 1.9, Y + 2, 0.95, 4, 0.035, "#47A850", { tag });
      box(sc, X + 1.6, Y + 0.8, 0, 4.8, 0.9, 1 + lv * 0.1, team, { top: shade(team, 0.85), extra: ex });
      if (lv >= 2) box(sc, X + 1.6, Y + 6.3, 0, 4.8, 0.9, 0.9, team, { extra: ex });
      if (lv >= 3) { box(sc, X + 0.2, Y + 2.6, 0, 0.7, 2.8, 0.7, "#B4B4B0", { extra: ex }); box(sc, X + 7.1, Y + 2.6, 0, 0.7, 2.8, 0.7, "#B4B4B0", { extra: ex }); }
      [[0.6, 1.2], [7.2, 1.2], [0.6, 6.8], [7.2, 6.8]].forEach(([a, c]) => { box(sc, X + a, Y + c, 0, 0.12, 0.12, 3, "#AEB6BB", { extra: ex }); box(sc, X + a - 0.2, Y + c, 3, 0.5, 0.15, 0.35, "#FFF3C2", { extra: { ...ex, glow: true } }); });
      break;
    }
    case "clubCollege": {
      pave("#B4AA98");
      const h = 1.8 + lv * 0.45;
      gableHouse(sc, X + 0.4, Y + 1, 7.2, 2.8, h, 1, "#9A5540", "#4C5157", true, ex);
      for (let k = 0; k < Math.floor(h / 0.95); k++) win(X + 0.4, Y + 3.8, 7.2, 0.5, k * 0.95 + 0.3, true, 8);
      box(sc, X + 3.3, Y + 2.9, 0, 1.4, 1.4, h + 1.8, "#8B4A3A", { extra: ex }); pyramid(sc, X + 4, Y + 3.6, h + 1.8, 0.85, 1.3, "#4C5157", ex);
      [0.4, 4.6].forEach((dx) => rect(sc, X + dx, Y + 5, 3, 2.6, 0.03, "#4F9A4C", { tag }));
      break;
    }
    case "energyCentre": {
      rect(sc, x0 + 0.5, y0 + 0.5, T - 1, T - 1, 0.02, "#6A9A55", { tag });
      for (let i = 0; i < Math.min(5, 2 + lv); i++) sc.add([[X + 0.2, Y + 0.9 + i * 1, 0.2], [X + 6.4, Y + 0.9 + i * 1, 0.2], [X + 6.4, Y + 0.3 + i * 1, 0.7], [X + 0.2, Y + 0.3 + i * 1, 0.7]], "#24375C", { n: [0, 0.5, 1], tag });
      for (let i = 0; i < 2 + lv; i++) box(sc, X + 0.4 + i * 1.1, Y + 6.4, 0, 0.8, 1, 0.8, "#E8ECEC", { top: "#7BC96F", extra: ex });
      if (lv >= 3) { box(sc, X + 7.1, Y + 1.6, 0, 0.25, 0.25, 5.4, "#F2F4F4", { extra: ex }); [0.3, 2.4, 4.5].forEach((a) => sc.add([[X + 7.2, Y + 1.9, 5.4], [X + 7.2 + Math.cos(a) * 2.2, Y + 1.9, 5.4 + Math.sin(a) * 2.2], [X + 7.2 + Math.cos(a + 0.12) * 1.4, Y + 1.9, 5.4 + Math.sin(a + 0.12) * 1.4]], "#FFFFFF", { two: true, n: [0, 1, 0], tag })); }
      break;
    }
    case "groundsYard": {
      pave("#A39E93");
      gableHouse(sc, X + 0.4, Y + 2.6, 4, 2.4, 1.2, 0.7, "#4E6B52", "#3A4A3E", true, ex);
      ["#3B7A3A", "#4F9A4C", "#6BB05E"].forEach((c, i) => rect(sc, X + 0.2, Y + 0.2 + i * 0.7, 4.6, 0.6, 0.03, c, { tag }));
      for (let i = 0; i < Math.min(2, lv); i++) gableHouse(sc, X + 5.4 + i * 1.3, Y + 0.6, 1.1, 3, 0.7, 0.5, "#CFE6E2", "#E6F3F0", false, { ...ex, opacity: 0.8 });
      ["#D8C49A", "#5C4632", "#E4DFD2"].slice(0, lv).forEach((c, i) => pyramid(sc, X + 1.4 + i * 2, Y + 6.6, 0, 0.8, 0.8, c, ex));
      break;
    }
    case "memorialGarden": {
      rect(sc, x0 + 0.5, y0 + 0.5, T - 1, T - 1, 0.02, "#55934A", { tag });
      rect(sc, X + 3.6, Y + 1.6, 0.8, 6.4, 0.03, "#D9D0BE", { tag }); rect(sc, X, Y + 4, W, 0.7, 0.03, "#D9D0BE", { tag });
      for (let i = 0; i < 6; i++) box(sc, X + 1.3 + i * 0.92, Y + 0.6 + Math.abs(i - 2.5) * 0.25, 0, 0.9, 0.25, 0.9, "#3A3F45", { top: "#DDD6C6", extra: ex });
      box(sc, X + 3.7, Y + 1.7, 0, 0.6, 0.6, 1.8, "#DDD6C6", { extra: ex }); pyramid(sc, X + 4, Y + 2, 1.8, 0.2, 0.5, "#FF9A3C", { ...ex, glow: true });
      [[1, 5.2], [5, 5.2], [1, 6.8], [5, 6.8]].forEach(([a, c], i) => rect(sc, X + a, Y + c, 2, 0.9, 0.04, ["#D9435A", "#F0C843", "#B15BC4", "#E98B3A"][i], { tag }));
      break;
    }
    case "fountainSquare": {
      pave("#CFC5B0");
      const disc = (r, z, c) => flat(sc, Array.from({ length: 18 }, (_, i) => [X + 4 + Math.cos((i / 18) * 6.283) * r, Y + 4 + Math.sin((i / 18) * 6.283) * r]), z, c, { tag });
      disc(3.6, 0.03, team); disc(3.2, 0.035, "#CFC5B0"); disc(1.5 + lv * 0.4, 0.05, "#3C8FB5");
      box(sc, X + 3.6, Y + 3.6, 0, 0.8, 0.8, 0.8, "#DDD3BE", { extra: ex }); pyramid(sc, X + 4, Y + 4, 0.8, 0.5, 1 + lv * 0.4, "#DDF1F8", { ...ex, opacity: 0.8 });
      [[0.8, 0.8], [7.2, 0.8], [0.8, 7.2], [7.2, 7.2]].forEach(([a, c], i) => tree(sc, X + a, Y + c, 0.45, i * 0.24));
      break;
    }
    case "walkOfFame": {
      pave("#CFC5B0");
      rect(sc, X + 3.2, Y, 1.6, W, 0.03, team, { tag });
      for (let i = 0; i < 5; i++) rect(sc, X + 3.8, Y + 0.6 + i * 1.6, 0.4, 0.4, 0.04, "#E2C27A", { tag });
      for (let i = 0; i < 2 + lv; i++) [1.6, 5.9].forEach((dx) => { box(sc, X + dx, Y + 0.6 + i * 1.5, 0, 0.5, 0.5, 0.7, "#DDD3BE", { extra: ex }); box(sc, X + dx + 0.12, Y + 0.72 + i * 1.5, 0.7, 0.26, 0.26, 0.5, "#9C7A3C", { extra: ex }); });
      [0.8, 7].forEach((c) => { box(sc, X + 2.9, Y + c, 0, 0.15, 0.15, 1.9, "#2C3238", { extra: ex }); box(sc, X + 4.95, Y + c, 0, 0.15, 0.15, 1.9, "#2C3238", { extra: ex }); box(sc, X + 2.9, Y + c, 1.9, 2.2, 0.15, 0.3, team, { extra: ex }); });
      break;
    }
    default:
      pave();
      box(sc, X + 2, Y + 2, 0, 4, 4, 1.5, BUILDINGS[b.type]?.color || "#888", { extra: ex });
  }
  if (b.work) {
    const pr = b.work.total ? 1 - b.work.weeksLeft / b.work.total : 0.5;
    scaffold(sc, [X + 0.5, Y + 0.5, 0], [X + W - 0.5, Y + W - 0.5, 0], 3 + (b.work.toLevel || 1) * 0.4, pr, tag);
  }
}

function drawHouses(sc, p, lod = 0) {
  const tag = { kind: "plot", id: p.id };
  const x0 = p.x * T, y0 = p.y * T;
  rect(sc, x0 + 0.3, y0 + 0.3, T - 0.6, T - 0.6, 0.015, "#7FB069", { tag });
  const r = hashN(p.id);
  const along = r > 0.5;
  const n = 3;
  const walls = ["#B5654A", "#C99A6B", "#E2D3B5", "#A3B8C9", "#C8B6A6"];
  const roofs = ["#4A3B36", "#5C4A42", "#3D4552", "#6B4E3D"];
  if (lod) {
    // Previews: the three houses as one terraced row under a single roof
    const wc = walls[Math.floor(hashN(`${p.id}w0`) * walls.length)];
    const rc = roofs[Math.floor(hashN(`${p.id}r0`) * roofs.length)];
    if (along) gableHouse(sc, x0 + 1, y0 + 1.5, 7.9, 3.2, 1.7, 1.1, wc, rc, true, { tag });
    else gableHouse(sc, x0 + 1.5, y0 + 1, 3.2, 7.9, 1.7, 1.1, wc, rc, false, { tag });
    return tree(sc, along ? x0 + 8 : x0 + 7.5, along ? y0 + 7.5 : y0 + 8.2, 0.7, r, lod);
  }
  for (let i = 0; i < n; i++) {
    const wc = walls[Math.floor(hashN(`${p.id}w${i}`) * walls.length)];
    const rc = roofs[Math.floor(hashN(`${p.id}r${i}`) * roofs.length)];
    if (along) gableHouse(sc, x0 + 1 + i * 2.7, y0 + 1.5, 2.5, 3.2, 1.7, 1.1, wc, rc, false, { tag });
    else gableHouse(sc, x0 + 1.5, y0 + 1 + i * 2.7, 3.2, 2.5, 1.7, 1.1, wc, rc, true, { tag });
  }
  tree(sc, along ? x0 + 8 : x0 + 7.5, along ? y0 + 7.5 : y0 + 8.2, 0.7, r, lod);
  if (sc.gl) sc.gl.houses(sc, p, along);
}

// ─────────────────────────────────────────────────────────────────────────────
// The whole ground
// ─────────────────────────────────────────────────────────────────────────────

/** Proxy stand-in for a plot: one block per plot (rotation frames only). */
function drawPlotProxy(sc, p) {
  const x0 = p.x * T, y0 = p.y * T;
  const tag = { kind: "plot", id: p.id };
  if (!p.owned) {
    rect(sc, x0 + 0.3, y0 + 0.3, T - 0.6, T - 0.6, 0.015, "#7FB069", { tag });
    box(sc, x0 + 1.3, y0 + 1.3, 0, T - 2.6, T - 4.2, 2.2, "#B5654A", { top: "#4A3B36", extra: { tag } });
    return;
  }
  if (!p.building) return rect(sc, x0 + 0.4, y0 + 0.4, T - 0.8, T - 0.8, 0.01, "#79B562", { tag, empty: true });
  const b = p.building;
  const lv = lift(b.level);
  const col = BUILDINGS[b.type]?.color || "#888888";
  rect(sc, x0 + 0.5, y0 + 0.5, T - 1, T - 1, 0.02, "#B9B4A8", { tag });
  const flatTypes = { trainingGround: 1, trainingPitch: 1, carPark: 1, fanZone: 1, fiveASide: 1 };
  if (flatTypes[b.type]) rect(sc, x0 + 1, y0 + 1, T - 2, T - 2, 0.03, b.type === "carPark" ? "#4A4F59" : b.type === "fanZone" ? "#6E5E9E" : "#3E9E46", { tag });
  else box(sc, x0 + 1.8, y0 + 1.8, 0, T - 3.6, T - 3.6, Math.min(12, 1.4 + lv * 0.5), col, { top: shade(col, 1.15), extra: { tag } });
}

/**
 * Build the scene. `o` = { stadium, ground, teamColor, teamColors, boardColors,
 * pitchCondition, lux, crowd (0..1 or false), standNames, clubName, onlyStadium, lod }.
 * Polygons may carry `decal` (crest / lettering laid over the seats, drawn by
 * the map), `sortAt` + `sortMin` / `bias` (painter-depth overrides) and
 * `part` (what they belong to, for tests).
 * lod: 0 = full detail, 1 = preview (fewer seat bands/segments, no road
 * dashes), 2 = proxy for rotation frames (a few hundred polygons).
 */
export function buildScene(o) {
  const sc = makeScene();
  if (o.gl) {
    // The 3D ground's extra detail (gl/detail.js), with the builders it uses
    sc.gl = o.gl;
    sc.prims = { rect, box, gableHouse, flat };
    sc.lamps = [];
  }
  sc.labels = [];
  sc.lights = [];
  sc.cranes = [];
  const lod = o.lod || 0;
  const g = -8, G = WORLD + 8;
  if (!o.onlyStadium) {
    rect(sc, g, g, G - g, G - g, 0, "#6FA85A");
    // Ring road and paths
    rect(sc, -3.2, -3.2, WORLD + 6.4, 2.6, 0.005, "#55595F");
    rect(sc, -3.2, WORLD + 0.6, WORLD + 6.4, 2.6, 0.005, "#55595F");
    rect(sc, -3.2, -0.6, 2.6, WORLD + 1.2, 0.005, "#55595F");
    rect(sc, WORLD + 0.6, -0.6, 2.6, WORLD + 1.2, 0.005, "#55595F");
    if (!lod) {
      for (let i = 0; i < 24; i++) {
        rect(sc, -1 + i * 4, -2, 1.6, 0.18, 0.008, "#E9E2C6");
        rect(sc, -1 + i * 4, WORLD + 1.8, 1.6, 0.18, 0.008, "#E9E2C6");
      }
    }
    rect(sc, SX0 - 1.2, SY0 - 1.2, SX1 - SX0 + 2.4, SY1 - SY0 + 2.4, 0.008, "#BFB8A8");
    // Plots
    (o.ground?.plots || []).forEach((p) => {
      if (lod >= 2) return drawPlotProxy(sc, p);
      const x0 = p.x * T, y0 = p.y * T;
      if (!p.owned) return drawHouses(sc, p, lod);
      if (!p.building) {
        rect(sc, x0 + 0.4, y0 + 0.4, T - 0.8, T - 0.8, 0.01, "#79B562", { tag: { kind: "plot", id: p.id }, empty: true });
        if (hashN(p.id) > 0.55) tree(sc, x0 + 2 + hashN(`${p.id}t`) * 6, y0 + 2 + hashN(`${p.id}u`) * 6, 0.8, hashN(`${p.id}v`), lod);
        return;
      }
      drawBuilding(sc, { ...p.building, plotId: p.id }, x0, y0, o);
    });
    // Trees on the verges
    if (lod < 2) {
      for (let i = 0; i < 14; i++) {
        const r = hashN(`verge${i}`);
        tree(sc, i % 2 ? -5.5 : WORLD + 5.5, 4 + i * 6.2, 0.9, r, lod);
      }
    }
  }
  drawPitch(sc, o, lod);
  const stadium = o.stadium || {};
  STAND_KEYS.forEach((k) => {
    const st = stadium.stands?.[k];
    if (!st) return;
    drawStand(sc, st, standFrame(k), { tag: { kind: "stand", id: k }, crowd: o.crowd, teamColors: o.teamColors, showWorks: true, name: o.standNames?.[k], clubName: o.clubName, lod });
  });
  CORNER_KEYS.forEach((ck) => {
    if (!stadium.corners?.[ck]) return;
    // A corner fill is a curved bowl that sweeps from one neighbour's end
    // profile to the other's (see drawCorner), styled like the lower stand.
    drawCorner(sc, ck, stadium, { tag: { kind: "corner", id: ck }, crowd: o.crowd, teamColors: o.teamColors, lod });
  });
  drawFloodlights(sc, o);
  if (sc.gl) sc.gl.finish(sc, o);
  return sc;
}

/** Proxy (low-poly) version of the ground, cheap enough to repaint every frame of a rotation. */
export const buildProxyScene = (o) => buildScene({ ...o, lod: 2 });

// ─────────────────────────────────────────────────────────────────────────────
// Projection & painting
// ─────────────────────────────────────────────────────────────────────────────

const CX = WORLD / 2, CY = WORLD / 2;
/**
 * Rotation of a world point about the ground's centre, in quarter turns.
 * Whole numbers are exact; fractions (used while the camera swings round
 * between two views) rotate by rot × 90°.
 */
export function rotatePt([x, y, z], rot) {
  const dx = x - CX, dy = y - CY;
  if (!Number.isInteger(rot)) {
    const a = rot * (Math.PI / 2);
    const c = Math.cos(a), s = Math.sin(a);
    return [CX + dx * c - dy * s, CY + dx * s + dy * c, z];
  }
  switch (((rot % 4) + 4) % 4) {
    case 1: return [CX - dy, CY + dx, z];
    case 2: return [CX - dx, CY - dy, z];
    case 3: return [CX + dy, CY - dx, z];
    default: return [x, y, z];
  }
}
const rotateN = (n, rot) => {
  const [x, y, z] = n;
  if (!Number.isInteger(rot)) {
    const a = rot * (Math.PI / 2);
    const c = Math.cos(a), s = Math.sin(a);
    return [x * c - y * s, x * s + y * c, z];
  }
  switch (((rot % 4) + 4) % 4) {
    case 1: return [-y, x, z];
    case 2: return [-x, -y, z];
    case 3: return [y, -x, z];
    default: return n;
  }
};

const COMPASS = ["South-east", "North-east", "North-west", "South-west"];
const NEAR_STANDS = [["south", "east"], ["north", "east"], ["north", "west"], ["south", "west"]];
/**
 * Where the camera stands for a quarter-turn view: the compass corner it
 * looks from and the two stands nearest to it (bottom of the screen).
 */
export function viewDirection(rot) {
  const r = ((Math.round(rot) % 4) + 4) % 4;
  return { rot: r, from: COMPASS[r], near: NEAR_STANDS[r], far: NEAR_STANDS[(r + 2) % 4] };
}
/**
 * Screen-space angle (degrees, 0 = pointing right, 90 = down) that world
 * north points to at rotation `rot` (fractions allowed) — for a compass.
 */
export function northAngle(rot) {
  const a = rot * (Math.PI / 2);
  const vx = Math.sin(a), vy = -Math.cos(a); // north (0,-1) rotated
  return (Math.atan2((vx + vy) * 0.5, (vx - vy) * C30) * 180) / Math.PI;
}
export function unrotatePt([x, y], rot) {
  const p = rotatePt([x, y, 0], (4 - (rot % 4)) % 4);
  return [p[0], p[1]];
}

const CAM = norm([1, 1, 1.25]);
const LIGHT = norm([-0.35, 0.55, 1]);

/** Screen projection at scale k with origin (ox, oy). */
export const project = ([x, y, z], k, ox, oy) => [ox + (x - y) * C30 * k, oy + (x + y) * 0.5 * k - z * 0.82 * k];

/** Bounds of the projected world at scale k (for sizing the canvas). */
export function viewBounds(k, onlyStadium = false) {
  const lo = onlyStadium ? SX0 - 3 : -9;
  const hi = onlyStadium ? SX1 + 3 : WORLD + 9;
  const top = 20 * 0.82 * k;
  const w = 2 * (hi - lo) * C30 * k;
  const h = (hi - lo) * k + top;
  // x−y = 0 sits in the middle; the lowest x+y sits just under the headroom
  return { w, h, ox: w / 2 - (onlyStadium ? 0 : 0), oy: top - lo * k, lo, hi };
}

/**
 * Turn the scene into paint-ordered 2D polygons.
 * opts = { k, ox, oy, rot, night }
 */
export function paint(sc, { k, ox, oy, rot = 0, night = false }) {
  const out = [];
  const ground = [];
  sc.polys.forEach((p, idx) => {
    const pts = p.pts.map((q) => rotatePt(q, rot));
    const n = rotateN(p.n || faceNormal(pts), rot);
    if (!p.two && !p.ground && dot(n, CAM) <= 0.001) return;
    const lit = p.ground ? 1 : 0.62 + 0.38 * Math.max(0, dot(p.two && n[2] < 0 ? [-n[0], -n[1], -n[2]] : n, LIGHT));
    let f = lit;
    let fill = p.fill;
    if (night) {
      if (p.glow || p.lamp) f = 1;
      else if (p.pitch || p.line) f *= 0.8;
      else f *= 0.42;
      if (p.window) fill = "#FFD873";
    }
    const scr = pts.map((q) => project(q, k, ox, oy));
    const item = { d: scr.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" "), fill: f === 1 && fill === p.fill ? fill : shadeTo(fill, f, night), opacity: p.opacity, tag: p.tag, depth: polyDepth(p, pts, rot), idx, ground: p.ground, part: p.part };
    if (p.decal) item.decal = paintDecal(p.decal, { k, ox, oy, rot, f, night });
    if (p.ground) ground.push(item);
    else out.push(item);
  });
  out.sort((a, b) => a.depth - b.depth || a.idx - b.idx);
  const lights = (sc.lights || []).map((l) => {
    const [x, y] = project(rotatePt(l.at, rot), k, ox, oy);
    return { x, y, r: l.r * k };
  });
  const labels = (sc.labels || []).map((l) => {
    const [x, y] = project(rotatePt(l.at, rot), k, ox, oy);
    return { x, y, text: l.text, color: l.color };
  });
  return { ground, solids: out, lights, labels };
}

/**
 * Painter depth of a polygon (already rotated points `pts`): the mean of
 * x + y, nudged by height. `sortAt` swaps in other world points (e.g. the
 * seat cell a rail stands on), `sortMin` takes their nearest-the-back corner
 * instead of the mean (a decal and the seats under it), `bias` breaks ties.
 */
export function polyDepth(p, pts, rot = 0) {
  const q = p.sortAt ? p.sortAt.map((w) => rotatePt(w, rot)) : pts;
  const zs = q.reduce((s, w) => s + w[2], 0) / q.length;
  const xy = p.sortMin ? Math.min(...q.map((w) => w[0] + w[1])) : q.reduce((s, w) => s + w[0] + w[1], 0) / q.length;
  return xy + zs * 0.06 + (p.bias || 0);
}

/**
 * A decal's art box (w × h local units, top-left = o, x along ux, y along uy)
 * as an SVG matrix onto the screen. The projection is affine, so the box
 * lands exactly on the parallelogram its seats cover.
 */
export function paintDecal(dc, { k, ox, oy, rot = 0, f = 1, night = false }) {
  const pr = (w) => project(rotatePt(w, rot), k, ox, oy);
  const o = pr(dc.o);
  const x = pr([dc.o[0] + dc.ux[0], dc.o[1] + dc.ux[1], dc.o[2] + dc.ux[2]]);
  const y = pr([dc.o[0] + dc.uy[0], dc.o[1] + dc.uy[1], dc.o[2] + dc.uy[2]]);
  const m = [(x[0] - o[0]) / dc.w, (x[1] - o[1]) / dc.w, (y[0] - o[0]) / dc.h, (y[1] - o[1]) / dc.h, o[0], o[1]];
  return { kind: dc.kind, text: dc.text, font: dc.font, y: dc.y, w: dc.w, h: dc.h, m, color: shadeTo(dc.color, f, night), dim: night ? 0.55 : 1 };
}

function shadeTo(hex, f, night) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return hex;
  const c = shade(hex, Math.max(0, Math.min(1.2, f)));
  return night ? mix(c, "#0B1640", 0.18) : c;
}

/** Screen point (unscaled canvas coords) → world tile / stand under it. */
export function pickAt(sx, sy, { k, ox, oy, rot = 0 }) {
  const a = (sx - ox) / (C30 * k);
  const b = (sy - oy) / (0.5 * k);
  const rx = (a + b) / 2, ry = (b - a) / 2;
  const [x, y] = unrotatePt([rx, ry], rot);
  return pickWorld(x, y);
}

/** The stand, corner, plot or pitch at a point of the ground (world units). */
export function pickWorld(x, y) {
  if (x >= SX0 && x <= SX1 && y >= SY0 && y <= SY1) {
    const inX = x >= PX0 - GAP && x <= PX1 + GAP;
    const inY = y >= PY0 - GAP && y <= PY1 + GAP;
    if (inX && inY) return { kind: "pitch" };
    if (inX) return { kind: "stand", id: y < PY0 ? "north" : "south" };
    if (inY) return { kind: "stand", id: x < PX0 ? "west" : "east" };
    return { kind: "corner", id: `${y < PY0 ? "n" : "s"}${x < PX0 ? "w" : "e"}` };
  }
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < 0 || ty < 0 || tx >= N || ty >= N) return null;
  return { kind: "plot", id: `p${tx}_${ty}`, x: tx, y: ty };
}

/** Outline of a plot tile in screen coords (selection highlight). */
export function tileOutline(tx, ty, { k, ox, oy, rot = 0 }) {
  const pts = [[tx * T, ty * T, 0.05], [(tx + 1) * T, ty * T, 0.05], [(tx + 1) * T, (ty + 1) * T, 0.05], [tx * T, (ty + 1) * T, 0.05]].map((q) => project(rotatePt(q, rot), k, ox, oy));
  return pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");
}
export function areaOutline(x0, y0, x1, y1, { k, ox, oy, rot = 0 }) {
  const pts = [[x0, y0, 0.05], [x1, y0, 0.05], [x1, y1, 0.05], [x0, y1, 0.05]].map((q) => project(rotatePt(q, rot), k, ox, oy));
  return pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");
}
export const standArea = (key) => {
  switch (key) {
    case "north": return [PX0, SY0, PX1, PY0];
    case "south": return [PX0, PY1, PX1, SY1];
    case "west": return [SX0, PY0, PX0, PY1];
    case "east": return [PX1, PY0, SX1, PY1];
    case "nw": return [SX0, SY0, PX0, PY0];
    case "ne": return [PX1, SY0, SX1, PY0];
    case "sw": return [SX0, PY1, PX0, SY1];
    case "se": return [PX1, PY1, SX1, SY1];
    default: return [SX0, SY0, SX1, SY1];
  }
};
/** Screen position of a plot's centre (for floating labels). */
export const plotCentre = (tx, ty, view) => project(rotatePt([tx * T + T / 2, ty * T + T / 2, 0], view.rot), view.k, view.ox, view.oy);
