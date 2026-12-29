/**
 * crown.js — the top of a head: everything above the brow, pulled into another
 * shape. One function (top) says where each point of a rounded skull goes, and
 * the drawn face (draw.js) and the body in 3D (world3d/figure.js) both ask it,
 * so a cone in the portrait is the same cone on the pitch. Hair, headbands and
 * hats go with it: they keep their distance from the skull under them.
 *
 * A head nobody has reshaped never comes through here.
 */

/** By number in a look (traits.js `crown`). Append only. */
export const CROWNS = ["Natural", "Round", "Flat", "Square", "Cone", "Tall", "Wide", "Sloped back", "Bumpy", "Two humps"];
/** How far up it goes, by number in a look (`crownHigh`); the middle one is as he was born. */
const HIGH = [0.74, 0.87, 1, 1.15, 1.3];

/** Which one a face has: null, or "cone, a bit higher" as "43". */
export const crownOf = (t) => (t.crown || (t.crownHigh ?? 2) !== 2 ? `${t.crown || 0}${t.crownHigh ?? 2}` : null);

const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How far out a rounder (p → 2) or squarer shape goes along a way (a, b). */
const out = (p, ...way) => way.reduce((s, v) => s + Math.abs(v) ** p, 0) ** (-1 / p);
// Bumps: which way (x, y, z), how high, how wide
const BUMPS = [[-0.86, 0.5, 0.1, 0.22, 0.29], [-0.42, 0.88, 0.2, 0.26, 0.26], [0.16, 0.97, -0.05, 0.28, 0.25], [0.72, 0.7, 0.05, 0.26, 0.27], [0.36, 0.6, 0.7, 0.16, 0.26], [-0.3, 0.45, 0.82, 0.14, 0.27], [0.75, 0.32, -0.55, 0.19, 0.29], [-0.55, 0.62, -0.56, 0.22, 0.29], [0.12, 0.62, -0.78, 0.23, 0.29], [0.05, 0.86, 0.5, 0.13, 0.24]];

/**
 * A point of a round skull (x to a side, y up, z ahead; length 1, y ≥ 0) → where
 * it goes. At the brow line (y 0) nothing moves, so the face stays as it is.
 */
function top(kind, x, y, z) {
  const h = Math.hypot(x, z), e = ease(0, 0.42, y);
  let r = 1;
  switch (kind) {
    case 1: r = out(2, h, y / 1.28); break;
    case 2: r = out(6, h, y / 0.6); break;
    case 3: { // (four corners seen from above too, but only further up: no brim over the ears)
      r = out(6, h, y / 1.02);
      const w = h < 1e-6 ? r : r * (1 + (out(4, x / h, z / h) - 1) * 0.75 * ease(0.15, 0.85, y));
      return [x * w, y * r, z * w];
    }
    case 4: r = 1 + (out(1.18, h, y / 1.85) - 1) * e; break;
    case 5: r = out(2.5, h, y / 1.52); break;
    case 6: { const w = 1 + 0.3 * ease(0, 0.75, y) * (1 - 0.3 * ease(0.7, 1, y)); return [x * w, y, z]; }
    case 7: return [x * (1 - 0.2 * e), y * (1.14 - 0.3 * Math.max(0, z) * e + 0.3 * Math.max(0, -z)), z - 0.62 * y * y];
    case 8: r = 1 + e * BUMPS.reduce((s, [a, b, c, up, w]) => s + up * Math.exp(-((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (w * w)), -0.05); break;
    case 9: return [x * (1 + 0.1 * e), y * (1 + 0.26 * Math.exp(-(((Math.abs(x) - 0.52) / 0.26) ** 2)) - 0.26 * Math.exp(-((x / 0.2) ** 2))), z];
    default:
  }
  return [x * r, y * r, z * r];
}
/**
 * The same for any point, in halves of the head's own width, height above the
 * brow and depth: on the skull or inside it, it goes with it; further out
 * (hair, a hat) it stays as far off it as it was.
 */
function moved(key, x, y, z) {
  const s = Math.hypot(x, y, z);
  if (y <= 0 || s < 1e-6) return [x, y, z];
  const k = Math.min(1, s), t = top(+key[0], x / s, y / s, z / s), over = Math.max(0, s - 1) / s;
  return [t[0] * k + x * over, t[1] * k * HIGH[+key[1]] + y * over, t[2] * k + z * over];
}

// ── The drawn face ───────────────────────────────────────────────────────────
const BROW = 33, UP = 14; // (draw.js headPath: widest at 33, the crown at 19)
/** In the portrait's 100 × 100: `half` the head's width at the temples. */
export function crownPoint(key, half, [x, y]) {
  if (y >= BROW) return [x, y];
  const q = moved(key, (x - 50) / half, (BROW - y) / UP, 0);
  return [50 + q[0] * half, BROW - q[1] * UP];
}
/** What's tied round the head: as wide as it is there, still level, never above it. */
export function bandPath(key, half, d) {
  const low = Math.min(1, ((BROW - crownPoint(key, half, [50, BROW - UP])[1]) / UP) * 1.3);
  return withPoints(d, (p) => [crownPoint(key, half, p)[0], BROW - (BROW - p[1]) * (p[1] < BROW ? low : 1)]);
}
const CUT = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, T: 2, A: 7, Z: 0 };
/** A path → curves [[x, y] × 4] in lists, one for each stroke of the pen: { from, curves, shut }. */
function curvesOf(d) {
  const all = [], word = /([MLHVCQTAZ])([^MLHVCQTAZ]*)/gi;
  let m, now = [0, 0], start = now, last = null, line = null;
  const to = (a, b, c) => { line.curves.push([now, a, b, c]); now = c; };
  const straight = (p) => to([now[0] + (p[0] - now[0]) / 3, now[1] + (p[1] - now[1]) / 3], [now[0] + ((p[0] - now[0]) * 2) / 3, now[1] + ((p[1] - now[1]) * 2) / 3], p);
  while ((m = word.exec(d))) {
    let c = m[1].toUpperCase();
    const n = (m[2].match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) || []).map(Number), w = CUT[c], rel = m[1] !== c;
    if (c === "Z") { if (Math.hypot(now[0] - start[0], now[1] - start[1]) > 0.05) straight(start); line.shut = true; now = start; last = null; continue; }
    for (let i = 0; i + w <= n.length; i += w) {
      const [ox, oy] = rel ? now : [0, 0], p = (k) => [n[i + k] + ox, n[i + k + 1] + oy];
      if (c === "M") { now = start = p(0); all.push((line = { from: now, curves: [], shut: false })); c = "L"; last = null; continue; }
      if (line.shut) all.push((line = { from: now, curves: [], shut: false }));
      if (c === "L") straight(p(0));
      else if (c === "H") straight([n[i] + ox, now[1]]);
      else if (c === "V") straight([now[0], n[i] + oy]);
      else if (c === "C") to(p(0), p(2), p(4));
      else if (c === "A") { // (only ever half a circle, left to right or back: dots)
        const r = n[i], e = p(5), s = e[0] > now[0] ? 1 : -1, k = 0.5523 * r, mid = [(now[0] + e[0]) / 2, now[1] + s * r];
        to([now[0], now[1] + s * k], [mid[0] - s * k, mid[1]], mid);
        to([mid[0] + s * k, mid[1]], [e[0], e[1] + s * k], e);
      } else { // Q, and T: the last bend turned over
        const q = c === "Q" ? p(0) : last ? [2 * now[0] - last[0], 2 * now[1] - last[1]] : now, e = p(c === "Q" ? 2 : 0), a = now;
        to([a[0] + ((q[0] - a[0]) * 2) / 3, a[1] + ((q[1] - a[1]) * 2) / 3], [e[0] + ((q[0] - e[0]) * 2) / 3, e[1] + ((q[1] - e[1]) * 2) / 3], e);
        last = q;
        continue;
      }
      last = null;
    }
  }
  return all;
}
const n1 = (v) => Math.round(v * 10) / 10, half2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** A curve in two (and those in two again, `deep` times): short ones follow a new outline closely. */
function halves(c, deep) {
  if (!deep) return [c];
  const [a, b, d, e] = c, ab = half2(a, b), bd = half2(b, d), de = half2(d, e), l = half2(ab, bd), r = half2(bd, de), m = half2(l, r);
  return [...halves([a, ab, l, m], deep - 1), ...halves([m, r, de, e], deep - 1)];
}
/** A drawn path with the crown pulled into shape. */
export const crownPath = (key, half, d) => withPoints(d, (p) => crownPoint(key, half, p));
function withPoints(d, fn) {
  const at = (p) => fn(p).map(n1).join(" ");
  return curvesOf(d).map((l) => `M${at(l.from)}${l.curves.flatMap((c) => (c.every((p) => p[1] >= BROW) ? [c] : halves(c, 2))).map((c) => `C${at(c[1])} ${at(c[2])} ${at(c[3])}`).join("")}${l.curves.length ? "" : "h.1"}${l.shut ? "Z" : ""}`).join("");
}
/** The highest a path goes. */
export const topOf = (d) => curvesOf(d).reduce((t, l) => l.curves.reduce((a, c) => Math.min(a, (c[0][1] + 3 * c[1][1] + 3 * c[2][1] + c[3][1]) / 8, c[3][1]), Math.min(t, l.from[1])), 100);

// ── The body ─────────────────────────────────────────────────────────────────
// The skull above the brow (metres, standing at rest): its middle, and half as wide, high and deep
const C = [0, 1.713, 0.052], H = [0.0755, 0.0935, 0.1055];
export const CROWN_FROM = C[1];
/** A point on a body at rest. */
export function crownAt(key, p) {
  if (p[1] <= C[1]) return p;
  const q = moved(key, (p[0] - C[0]) / H[0], (p[1] - C[1]) / H[1], (p[2] - C[2]) / H[2]);
  return [C[0] + q[0] * H[0], C[1] + q[1] * H[1], C[2] + q[2] * H[2]];
}
/** What's tied round it: against the head all the way round, still level. */
export function bandAt(key, p) {
  const x = (p[0] - C[0]) / H[0], y = (p[1] - C[1]) / H[1], z = (p[2] - C[2]) / H[2], r = Math.hypot(x, z);
  if (y <= 0 || y >= 1 || !r) return p;
  const a = x / r, b = z / r, up = (k) => moved(key, a * Math.cos(k), Math.sin(k), b * Math.cos(k));
  let lo = 0, hi = 0.1;
  while (hi < 1.5 && up(hi)[1] < y) { lo = hi; hi += 0.1; }
  for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (up(m)[1] < y) lo = m; else hi = m; }
  const q = up(hi), w = q[0] * a + q[2] * b + r - Math.sqrt(1 - y * y);
  return [C[0] + a * w * H[0], p[1], C[2] + b * w * H[2]];
}
/** …and which way its surface faces there now. */
export function crownFacing(key, p, n) {
  const l = Math.hypot(...n) || 1, m = n.map((v) => v / l), o = Math.abs(m[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0], E = 0.003;
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const a = cross(o, m), la = Math.hypot(...a), u = a.map((v) => v / la), v = cross(m, u);
  const along = (w) => { const x = crownAt(key, p.map((c, i) => c + w[i] * E)), y = crownAt(key, p.map((c, i) => c - w[i] * E)); return x.map((c, i) => c - y[i]); };
  const r = cross(along(u), along(v)), lr = Math.hypot(...r);
  return lr < 1e-9 ? m : r.map((c) => c / lr);
}
