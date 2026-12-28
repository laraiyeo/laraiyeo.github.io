/**
 * bowl.js — the inside of the ground: rows as real concrete steps, gangways,
 * the entrances the crowd comes up through, balcony fronts, boxes, end walls,
 * and a place for every seat and fan (drawn as many copies of one: crowd.js).
 */
import { M } from "./materials";
import { rnd, rgb, mixC, tone, luma } from "./geo";
import { putText, fitName, lineWidth } from "./glyphs";
import { readable } from "./spec";
import { GLYPH_H, textDot, textWidth } from "./pixelFont";
import { seatName } from "./seatName";

const CONC = "#A9ABAB", CONC_D = "#8B8E90", STEEL = "#C9CED3";
const lerp = (a, b, t) => a + (b - a) * t;

/** Quads between two lines that follow the run. f0, f1: stand → [d, y]. */
export function strip(g, run, f0, f1, s0 = 0, s1 = 1, seg = run.seg, o = {}) {
  const n = Math.max(1, Math.ceil(seg * (s1 - s0)));
  const L = run.len(o.d || 0);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    g.quad(run.at(a, f0), run.at(b, f0), run.at(b, f1), run.at(a, f1), { u0: a * L, w: (b - a) * L, v0: o.v0 || 0, k4: o.k4 });
  }
}
/** A solid band: front, top and back between depths d0..d1 (a parapet, a beam). */
export function band(g, run, f0, f1, thick, s0 = 0, s1 = 1, o = {}) {
  const off = (f, d) => (S, s) => {
    const p = f(S, s);
    return [p[0] + d, p[1]];
  };
  strip(g, run, f0, f1, s0, s1, run.seg, o);
  strip(g, run, f1, off(f1, thick), s0, s1);
  strip(g, run, off(f0, thick), off(f1, thick), s0, s1);
  if (o.under) strip(g, run, f0, off(f0, thick), s0, s1);
  // the ends
  [s0, s1].forEach((s) => g.quad(run.at(s, f0), run.at(s, off(f0, thick)), run.at(s, off(f1, thick)), run.at(s, f1)));
}

/** Gangways: where they are (0..1) and which of them an entrance opens on. */
export function gangways(run) {
  const L = run.len(6);
  const n = Math.max(1, Math.round(L / 13));
  const out = [];
  if (run.corner) {
    if (L > 14) out.push({ s: 0.5, vom: true });
    return out;
  }
  for (let i = 1; i < n; i++) out.push({ s: i / n, vom: i % 2 === 1 });
  return out;
}
/** Rows an entrance takes out of a tier: from r0, n rows (enough headroom to walk through). */
export const vomRows = (T) => {
  const n = Math.max(3, Math.ceil(2.3 / T.rise));
  if (T.rows < n + 5) return null;
  return { r0: Math.max(2, Math.floor((T.rows - n) * 0.42)), n };
};

/** The seats' own colours: the pattern, then the club's name and crest spelled out in them. */
function painter(run, ti, C, name) {
  const S = run.S, T = S.t[ti], a = rgb(S.seat), b = rgb(S.seat2);
  const letter = Math.abs(luma(S.seat) - luma(S.seat2)) >= 0.15 ? b : luma(S.seat) > 0.6 ? [18, 20, 26] : [255, 255, 255];
  const R = T.rows;
  const nameTier = S.t.reduce((m, t, i) => (t.rows > S.t[m].rows ? i : m), 0);
  const crest = !run.corner && S.type === "seats" && S.pattern === "crest" && ti === 0 && R >= 6;
  const signed = !run.corner && S.type === "seats" && S.sign && ti === nameTier && R >= GLYPH_H + 1;
  const crestR = Math.min(R * 0.5, 10), cAsp = 1.35; // seats are narrower than rows are deep
  const crestC = crest && signed ? crestR * cAsp + 5 : C / 2;
  // (the visitors' end of the tier is not ours to write on)
  const ours = S.guest && ti === 0 ? Math.floor(C * S.away[0]) - 5 : C;
  const cols = crest && signed ? ours - Math.ceil(crestR * cAsp * 2) - 8 : ours;
  let wide = 2; // two seats to a dot across, one row up: letters in proportion
  let text = signed ? seatName(name, Math.floor(cols / wide)) : "";
  if (signed && text.length < 3) {
    // (narrow letters say more than an initial)
    const slim = seatName(name, cols);
    if (slim.length > text.length) [text, wide] = [slim, 1];
  }
  const tall = R >= GLYPH_H * 2 + 2 && textWidth(text) * 4 + 8 <= cols ? 2 : 1;
  const tw = textWidth(text) * wide * tall;
  const x0 = Math.round((crest && signed ? ours - cols : 0) + (cols - tw) / 2), y0 = Math.max(0, Math.round((R - GLYPH_H * tall) / 2));
  return (c, r, plainOnly) => {
    if (text) {
      const y = R - 1 - r - y0;
      if (y >= 0 && y < GLYPH_H * tall && c >= x0 && c < x0 + tw && textDot(text, Math.floor((c - x0) / (wide * tall)), Math.floor(y / tall))) return plainOnly ? (luma(S.seat) > 0.55 ? [27, 34, 48] : a) : letter;
    }
    if (plainOnly) return null; // only asked about the lettering
    if (crest) {
      const x = (c - crestC) / (crestR * cAsp), y = 1 - (2 * (r + 0.5)) / R;
      const half = y < 0.1 ? 0.8 : 0.8 * Math.sqrt(Math.max(0, 1 - ((y - 0.1) / 0.9) ** 2));
      if (Math.abs(x) <= half) {
        const hx = x / 0.8, hy = y / 0.86, h2 = hy < 0.1 ? 0.8 : 0.8 * Math.sqrt(Math.max(0, 1 - ((hy - 0.1) / 0.9) ** 2));
        return Math.abs(hx) <= h2 && Math.abs(hy) <= 1 ? (Math.abs(x) < 0.16 ? letter : mixC(S.seat, "#000000", 0.25)) : letter;
      }
    }
    switch (S.pattern) {
      case "stripes": return Math.floor(c / 9) % 2 ? b : a;
      case "hoops": return Math.floor(r / 3) % 2 ? b : a;
      case "halves": return c < C / 2 ? a : b;
      case "checker": return (Math.floor(c / 9) + Math.floor(r / 4)) % 2 ? b : a;
      case "gradient": return mixC(a, b, r / Math.max(1, R - 1));
      case "mixed": return rnd(c, r, 5) > 0.62 ? b : rnd(c, r, 9) > 0.7 ? tone(S.seat, 0.75) : a;
      default: return a;
    }
  };
}

/** The steps, gangways and entrances of one tier. */
function steps(g, run, ti, gw) {
  const T = run.S.t[ti], rail = run.S.type === "rail";
  const vom = rail ? null : vomRows(T);
  const HALF = 0.65, VH = 1.25;
  const y = (r) => (S) => S.t[ti].y0 + r * S.t[ti].rise;
  const line = (r, up) => (S) => [S.t[ti].d0 + r * S.t[ti].rowD, y(r + (up ? 0 : -1))(S)]; // foot or top of row r's riser
  for (let r = 0; r < T.rows; r++) {
    const L = run.len(T.d0 + r * T.rowD);
    const inVom = vom && r >= vom.r0 && r < vom.r0 + vom.n;
    const holes = gw.map((w) => ({ s: w.s, h: (inVom && w.vom ? VH : HALF) / L, vom: inVom && w.vom }));
    let s = 0;
    const top = line(r, true), foot = line(r, false);
    const back = (S) => [S.t[ti].d0 + (r + 1) * S.t[ti].rowD, y(r)(S)];
    const piece = (a, b, way) => {
      g.use(M.STEP, way ? "#B9BBBA" : r % 2 ? CONC : "#A2A5A6", 1);
      if (r > 0) strip(g, run, foot, top, a, b, run.seg, { k4: way ? undefined : [150, 150, 215, 215] });
      strip(g, run, top, back, a, b, run.seg, { k4: way ? undefined : [255, 255, 175, 175] });
      if (way && r < T.rows - 1) {
        // the half step up to the next row, with its painted edge
        const h = T.rise / 2, f = (dd, up) => (S) => [S.t[ti].d0 + (r + 1) * S.t[ti].rowD - dd, y(r)(S) + up];
        g.use(M.STEP, "#C4C6C4");
        strip(g, run, f(0.36, 0), f(0.36, h), a, b, 1);
        g.use(M.STEP, "#D8C766");
        strip(g, run, f(0.36, h), f(0.29, h), a, b, 1);
        g.use(M.STEP, "#C4C6C4");
        strip(g, run, f(0.29, h), f(0, h), a, b, 1);
      }
    };
    holes.forEach((h) => {
      piece(s, h.s - h.h, false);
      if (!h.vom) piece(h.s - h.h, h.s + h.h, !rail);
      s = h.s + h.h;
    });
    piece(s, 1, false);
  }
  if (vom)
    gw.filter((w) => w.vom).forEach((w) => {
      const { r0, n } = vom, L = run.len(T.d0 + r0 * T.rowD), h = VH / L, a = w.s - h, b = w.s + h;
      const fl = y(r0)(run.S) - 0.02;
      const D = (k) => T.d0 + k * T.rowD;
      const pt = (s, d, yy) => run.at(s, (S) => [d + S.t[ti].d0 - T.d0, yy + S.t[ti].y0 - T.y0]);
      g.use(M.CONCRETE, "#8F9294");
      g.quad(pt(a, D(r0), fl), pt(b, D(r0), fl), pt(b, D(r0 + n), fl), pt(a, D(r0 + n), fl));
      g.use(M.CONCRETE, "#9A9DA0");
      [a, b].forEach((s) => {
        const top = (k) => y(k)(run.S) + 0.55;
        g.quad(pt(s, D(r0), fl), pt(s, D(r0 + n), fl), pt(s, D(r0 + n), top(r0 + n)), pt(s, D(r0), top(r0)));
        g.use(M.STEEL, STEEL);
        g.bar(pt(s, D(r0), top(r0) + 0.4), pt(s, D(r0 + n), top(r0 + n) + 0.4), 0.035, 4);
        g.use(M.CONCRETE, "#9A9DA0");
      });
      const yb = y(r0 + n)(run.S);
      g.quad(pt(a, D(r0 + n), yb - 0.12), pt(b, D(r0 + n), yb - 0.12), pt(b, D(r0 + n), yb + 0.75), pt(a, D(r0 + n), yb + 0.75));
      g.use(M.PAINT, "#1B1E22", 0.6);
      g.quad(pt(a, D(r0 + n) - 0.02, fl), pt(b, D(r0 + n) - 0.02, fl), pt(b, D(r0 + n) - 0.02, yb - 0.12), pt(a, D(r0 + n) - 0.02, yb - 0.12));
      g.use(M.GLOW, "#FFE2B0", 0.35);
      g.quad(pt(lerp(a, b, 0.2), D(r0 + n) - 0.05, yb - 0.35), pt(lerp(a, b, 0.8), D(r0 + n) - 0.05, yb - 0.35), pt(lerp(a, b, 0.8), D(r0 + n) - 0.05, yb - 0.22), pt(lerp(a, b, 0.2), D(r0 + n) - 0.05, yb - 0.22));
    });
}

/** Underside of a tier at depth d: the line its slab follows. */
export const soffit = (T, d) => lerp(T.y0 - 0.95, T.yE - 0.9, (d - T.d0) / (T.dE - T.d0));

/** Between two bodies of supporters: metres of seats covered up on each side of the away section. */
const NO_MAN = 1.6;
const SEAT_W = [0.5, 0.5, 0.52, 0.56, 0.62]; // wider chairs, wider places
/** Where the press sit: the last rows but one, across the halfway line. */
const pressAt = (S, ti, r, s) => S.press && ti === 0 && pressDesks(S) && r >= S.t[0].rows - 4 && r < S.t[0].rows - 1 && s > 0.415 && s < 0.59;
const pressDesks = (S) => S.type === "seats" && S.t[0].rows >= 6;

/** Seats and people of one tier into the crowd lists. */
function people(out, run, ti, gw, o) {
  const S = run.S, T = S.t[ti];
  if (S.type === "rail" && !(S.fill > 0)) return;
  const vom = S.type === "rail" ? null : vomRows(T);
  const pitch = S.type === "terrace" ? 0.52 : S.type === "rail" ? 0.7 : SEAT_W[S.comfort] || 0.5;
  const second = rgb(Math.abs(luma(S.seat2) - luma(S.seat)) > 0.12 ? S.seat2 : luma(S.seat) > 0.5 ? "#1B2230" : "#FFFFFF").map((v) => v / 255);
  const guest = rgb(luma(S.seat) > 0.5 ? "#4A525C" : "#C9CFD6");
  const L0 = run.len(run.corner ? T.d0 : 0);
  const home = o.home.map(rgb), away = o.away2.map(rgb);
  const paint = painter(run, ti, Math.floor(L0 / pitch), o.name);
  const cuts = [0, ...gw.map((w) => w.s), 1];
  const seated = S.type === "seats";
  const kind = seated && !(S.rail && ti === 0) ? "sit" : "stand";
  for (let b = 0; b < cuts.length - 1; b++) {
    const mid = run.at((cuts[b] + cuts[b + 1]) / 2, (Q) => [(Q.t[ti].d0 + Q.t[ti].dE) / 2, (Q.t[ti].y0 + Q.t[ti].yE) / 2]);
    const block = out.block(mid, Math.hypot(T.dE - T.d0, 14, T.yE - T.y0) / 2 + 2, kind, S.comfort);
    for (let r = 0; r < T.rows; r++) {
      const d = T.d0 + (r + 0.5) * T.rowD, L = run.len(d);
      const C = Math.floor(L / pitch);
      const inVom = vom && r >= vom.r0 && r < vom.r0 + vom.n;
      const gapAt = (w) => (inVom && w?.vom ? 1.5 : 0.85) / L;
      const lo = cuts[b] + (b ? gapAt(gw[b - 1]) : 0.35 / L), hi = cuts[b + 1] - (b < gw.length ? gapAt(gw[b]) : 0.35 / L);
      for (let c = Math.ceil(lo * C - 0.5); (c + 0.5) / C <= hi; c++) {
        const s = (c + 0.5) / C;
        const p = run.at(s, (Q) => [Q.t[ti].d0 + (r + 0.56) * Q.t[ti].rowD, Q.t[ti].y0 + r * Q.t[ti].rise]);
        const f = run.face(s), yaw = Math.atan2(f[0], f[1]);
        const visitors = S.away && (S.split || ti === 0) && s > S.away[0] && s < S.away[1];
        const edge = S.away && !S.split && ti === 0 && (Math.abs(s - S.away[0]) < NO_MAN / L || Math.abs(s - S.away[1]) < NO_MAN / L);
        if ((edge && S.guest) || pressAt(S, ti, r, s)) continue; // netted off, or a desk
        const q = rnd(c + b * 31, r, o.seed + ti * 7 + S.side.length);
        const shut = S.closed && s > 1 - S.closed;
        const here = !edge && !shut && q < (visitors ? S.awayFill : S.fill);
        // What the seat is painted, whoever is in it
        const seatC = () => {
          const col = S.family && ti === 0 && s < 0.3 && !run.corner ? paint(c, r, true) || (r % 2 ? [244, 196, 48] : [255, 224, 138]) : visitors && S.guest ? guest : paint(c, r);
          const j = (0.94 + 0.1 * rnd(c, r, 31)) * (S.rail && ti === 0 ? 0.74 : 1); // (rail seats are tipped up in the shade of their frames)
          return [col[0] * j, col[1] * j, col[2] * j];
        };
        if (here) {
          // (a few of the away side's fans got tickets among the home ones)
          const stray = !visitors && rnd(c + 7, r + 13, o.seed + 41) < 0.012, theirs = !!visitors || stray;
          const pal = theirs ? away : home;
          const h1 = rnd(c, r, o.seed + 3), h2 = rnd(c, r, o.seed + 5);
          // Mostly club colours, some in coats
          const coat = stray ? false : visitors ? h1 > 0.72 : h1 > 0.6;
          const base = coat ? COATS[Math.floor(h2 * COATS.length * 0.999)] : pal[h1 < 0.42 ? 0 : 1 % pal.length];
          const t = 0.82 + 0.3 * rnd(r, c, 11);
          out.fan(block, p[0] + (h1 - 0.5) * 0.08, p[1], p[2], yaw, base[0] * t, base[1] * t, base[2] * t, h2, rnd(c, r, 21), rnd(c, r, 23), rnd(c, r, 27), theirs);
          if (seated) {
            const u = seatC();
            out.under(block, p[0], p[1], p[2], yaw, u[0], u[1], u[2], second, h2, theirs);
          }
        } else if (seated && !shut) {
          const u = seatC();
          out.seat(block, p[0], p[1], p[2], yaw, u[0], u[1], u[2], second);
        }
      }
    }
  }
}
const COATS = ["#23262D", "#2E3A4E", "#4A4038", "#6B7078", "#8C2F2B", "#384A38", "#B9B3A6", "#1D2A44"].map(rgb);

/** Crush barriers on a terrace, rail seating, and the rail round the front. */
function rails(g, run, ti, gw) {
  const S = run.S, T = S.t[ti];
  const at = (s, r, h) => run.at(s, (Q) => [Q.t[ti].d0 + r * Q.t[ti].rowD, Q.t[ti].y0 + Math.floor(r) * Q.t[ti].rise + h]);
  const L = run.len(T.d0 + 4);
  if (S.type === "terrace") {
    g.use(M.STEEL, "#D9B63A");
    const cuts = [0, ...gw.map((w) => w.s), 1];
    for (let r = 4; r < T.rows - 1; r += 5)
      for (let b = 0; b < cuts.length - 1; b++) {
        const odd = (r / 5) & 1, a = lerp(cuts[b], cuts[b + 1], odd ? 0.14 : 0.36), e = lerp(cuts[b], cuts[b + 1], odd ? 0.6 : 0.86);
        g.bar(at(a, r + 0.1, 1.05), at(e, r + 0.1, 1.05), 0.045, 5);
        [a, (a + e) / 2, e].forEach((s) => g.bar(at(s, r + 0.1, 0), at(s, r + 0.1, 1.05), 0.035, 4));
      }
  } else if (S.type === "seats" && S.rail && ti === 0) {
    // A bright steel frame in front of every row, a post to every other place
    const n = Math.max(1, Math.round(L / 13));
    for (let r = 0; r < T.rows; r++)
      for (let k = 0; k < n; k++) {
        const a = (k + 0.08) / n, b = (k + 0.92) / n;
        g.use(M.STEEL, "#E9EDF0");
        g.bar(at(a, r + 0.12, 1.0), at(b, r + 0.12, 1.0), 0.045, 4);
        g.bar(at(a, r + 0.12, 0.6), at(b, r + 0.12, 0.6), 0.03, 4);
        for (let i = 0; i <= 6; i++) g.bar(at(lerp(a, b, i / 6), r + 0.12, 0), at(lerp(a, b, i / 6), r + 0.12, 1.0), 0.03, 3);
      }
  } else if (S.type === "rail") {
    g.use(M.STEEL, "#E8EAEC");
    const n = Math.round(L / 2.5);
    for (let k = 0; k <= n; k++) g.bar(run.at(k / n, () => [-0.4, 0]), run.at(k / n, () => [-0.4, 1.1]), 0.04, 4);
    [1.08, 0.58].forEach((h) => g.bar(run.at(0, () => [-0.4, h]), run.at(1, () => [-0.4, h]), 0.045, 5));
  }
}

/** The away section: fences down both sides of it and netting over the seats left empty between the fans. */
function segregation(g, run, o) {
  const S = run.S, T = S.t[0];
  if (!S.guest || run.corner) return;
  const at = (s, r, h) => run.at(s, () => [T.d0 + r * T.rowD, T.y0 + Math.min(T.rows - 1, Math.max(0, r)) * T.rise + h]);
  S.away.forEach((mid) => {
    const e = NO_MAN / S.L, n = Math.max(2, Math.ceil(T.rows / 3));
    g.use(M.FABRIC, luma(o.home[0]) > 0.75 ? "#23262D" : o.home[0], 0.9);
    g.sheet(2, n, (u, v) => at(mid + lerp(-e, e, u), v * T.rows, 0.62 + (u === 0.5 ? -0.12 : 0)));
    [-e, e].forEach((k) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * T.rows, b = ((i + 1) / n) * T.rows;
        g.use(M.STEEL, "#F2C230");
        g.bar(at(mid + k, a, 1.55), at(mid + k, b, 1.55), 0.06, 5);
        g.bar(at(mid + k, a, 0), at(mid + k, a, 1.55), 0.05, 4);
        g.use(M.NET, "#D9DEE3", 0.9);
        g.quad(at(mid + k, a, 0.1), at(mid + k, b, 0.1), at(mid + k, b, 1.5), at(mid + k, a, 1.5));
      }
    });
  });
}

/** The name facing the pitch goes on the roof's edge or in the seats; without either, on a board of its own. */
export const nameBoard = (S) => S.sign && !S.cover && !(S.type === "seats" && Math.max(...S.rows) >= GLYPH_H + 1);

/** A board on posts at the back of the lower tier, facing the pitch: which section this is. */
function sectionSign(g, run, s, text, bg, w, h, lift = 0) {
  const S = run.S, T = S.t[0], rail = S.type === "rail", boxed = S.boxes;
  const d = rail ? T.dE - 0.2 : boxed ? T.dE + 0.38 : T.back - 0.3, up = (rail ? 2.0 : boxed ? 3.15 : 2.3) + lift, y = rail ? 0 : T.yE;
  const p = run.at(s, () => [d, y]), f = run.face(s);
  g.at(p[0], p[1], p[2], Math.atan2(f[0], f[1]), (q) => {
    q.use(M.STEEL, "#59616A");
    [-w * 0.4, w * 0.4].forEach((x) => q.box(x - 0.06, 0, -0.14, x + 0.06, up, -0.04));
    q.use(M.PAINT, bg);
    q.box(-w / 2, up, -0.14, w / 2, up + h, 0, { bottom: true });
    q.use(M.TEXT, readable("#FFFFFF", bg));
    putText(q, text, [0, up + h / 2, 0.03], [1, 0, 0], [0, 1, 0], h * 0.56, w * 0.9);
  });
}

/** Executive boxes with no tier above them: a glazed row along the back, under its own flat roof. */
function boxRow(g, run) {
  const S = run.S, H = 3.0;
  const f = (d, y) => (Q) => [Q.t[0].dE + 0.6 + d, Q.t[0].yE + y], b = (y) => (Q) => [Q.dB + 0.2, Q.t[0].yE + y];
  g.use(M.PAINT, "#DADDE0");
  strip(g, run, f(0, 0), f(0, 0.5));
  strip(g, run, f(0, 2.75), f(0, H + 0.1));
  strip(g, run, f(-0.35, H + 0.1), b(H + 0.1));
  strip(g, run, f(-0.35, H - 0.05), f(-0.35, H + 0.1));
  g.use(M.CONCRETE, "#A9ACAD");
  strip(g, run, b(0), b(H + 0.1));
  [0, 1].forEach((s) => g.quad(run.at(s, f(0, 0)), run.at(s, b(0)), run.at(s, b(H + 0.1)), run.at(s, f(0, H + 0.1))));
  g.use(M.GLAZE, "#54626E");
  strip(g, run, f(0.02, 0.5), f(0.02, 2.75), 0, 1, run.seg, { v0: 0.5 });
  g.use(M.PAINT, "#C7CCD1");
  const k = Math.max(3, Math.round(run.len(S.t[0].dE) / 5));
  for (let i = 0; i <= k; i++) g.quad(run.at(i / k, f(-0.45, 0)), run.at(i / k, f(0.05, 0)), run.at(i / k, f(0.05, H)), run.at(i / k, f(-0.45, H)));
}

/** Fronts: the wall by the pitch, balconies, boxes behind glass, and what closes the ends. */
function fronts(g, run, o) {
  const S = run.S, n = S.t.length;
  const club = o.home[0];
  if (S.type === "rail") {
    g.use(M.CONCRETE, "#B5B6B3");
    strip(g, run, () => [-0.9, 0.06], () => [0, 0.06]);
    band(g, run, (Q) => [Q.t[0].dE, 0], (Q) => [Q.t[0].dE, 1.7], 0.15);
    if (S.ribbon) {
      g.use(M.LED, club, 1);
      strip(g, run, () => [-0.46, 1.12], () => [-0.46, 1.5]);
      g.use(M.STEEL, "#3A4047");
      strip(g, run, () => [-0.42, 1.5], () => [-0.42, 1.12]);
    }
    return;
  }
  // Front wall and its rail
  g.use(M.CONCRETE, "#B9BBBA");
  band(g, run, () => [-0.25, 0], (Q) => [-0.25, Q.t[0].y0 + 0.35], 0.22);
  if (S.ribbon && n === 1) {
    // One tier: the band hangs on the rail, over the advertising boards
    g.use(M.LED, club, 1);
    strip(g, run, (Q) => [-0.24, Q.t[0].y0 + 0.36], (Q) => [-0.24, Q.t[0].y0 + 0.84]);
  }
  g.use(M.PAINT, S.seat, 1);
  strip(g, run, () => [-0.27, 0.25], (Q) => [-0.27, Q.t[0].y0 + 0.2]);
  g.use(M.STEEL, STEEL);
  const L = run.len(0), posts = Math.max(2, Math.round(L / 3.4));
  strip(g, run, (Q) => [-0.2, Q.t[0].y0 + 0.78], (Q) => [-0.2, Q.t[0].y0 + 0.86]);
  strip(g, run, (Q) => [-0.2, Q.t[0].y0 + 0.86], (Q) => [-0.13, Q.t[0].y0 + 0.86]);
  for (let i = 0; i <= posts; i++) g.bar(run.at(i / posts, (Q) => [-0.16, Q.t[0].y0 + 0.3]), run.at(i / posts, (Q) => [-0.16, Q.t[0].y0 + 0.84]), 0.03, 4);

  for (let t = 1; t < n; t++) {
    // Balcony front: a deep white edge, the club's colour under it
    const lip = (dy, dd = 0) => (Q) => [Q.t[t].d0 - 0.2 + dd, Q.t[t].y0 + dy];
    g.use(M.PAINT, "#E4E6E6");
    band(g, run, lip(-1.0), lip(0.5), 0.2, 0, 1, { under: true });
    if (S.ribbon) {
      g.use(M.LED, club, 1);
      strip(g, run, lip(-0.75, -0.06), lip(0.3, -0.06), 0, 1, run.seg, {});
    } else {
      g.use(M.PAINT, club);
      strip(g, run, lip(-0.55, -0.03), lip(0.12, -0.03));
    }
    g.use(M.STEEL, STEEL);
    strip(g, run, lip(0.9), lip(0.97));
    const m = Math.max(2, Math.round(run.len(S.t[t].d0) / 3.4));
    for (let i = 0; i <= m; i++) g.bar(run.at(i / m, lip(0.45)), run.at(i / m, lip(0.94)), 0.03, 4);
    // Its underside, going back over the tier below
    g.use(M.CONCRETE, "#7E8285", 0.8);
    strip(g, run, (Q) => [Q.t[t].d0, Q.t[t].y0 - 1.0], (Q) => [Q.t[t - 1].back, soffit(Q.t[t], Q.t[t - 1].back)], 0, 1, run.seg, { k4: [235, 235, 90, 90] });
  }
  for (let t = 0; t < n; t++) {
    const up = S.t[t + 1];
    const top = up ? (Q) => soffit(Q.t[t + 1], Q.t[t].back) : (Q) => Q.top + 1.15;
    const fl = (Q) => Q.t[t].yE;
    // The gangway along the top of the tier
    g.use(M.STEP, "#A5A8A9");
    strip(g, run, (Q) => [Q.t[t].dE, fl(Q)], (Q) => [Q.t[t].back, fl(Q)], 0, 1, run.seg, { k4: [230, 230, 120, 120] });
    if (up && S.boxes && t === 0) {
      // Executive boxes: a row of glass rooms with balconies between them
      const f = (d, y) => (Q) => [Q.t[t].dE + 0.5 + d, fl(Q) + y];
      g.use(M.PAINT, "#DADDE0");
      strip(g, run, f(0, 0), f(0, 0.5));
      strip(g, run, f(0, 3.0), (Q) => [Q.t[t].dE + 0.5, soffit(Q.t[t + 1], Q.t[t].dE + 0.5)]);
      g.use(M.GLAZE, "#54626E");
      strip(g, run, f(0.02, 0.5), f(0.02, 3.0), 0, 1, run.seg, { v0: 0.5 });
      g.use(M.PAINT, "#C7CCD1");
      const k = Math.max(3, Math.round(run.len(S.t[t].dE) / 5));
      for (let i = 0; i <= k; i++) g.quad(run.at(i / k, f(-0.45, 0)), run.at(i / k, f(0.05, 0)), run.at(i / k, f(0.05, 3)), run.at(i / k, f(-0.45, 3)));
    } else {
      if (!up && S.boxes && n === 1) boxRow(g, run);
      g.use(M.CONCRETE, up ? "#6E7276" : "#8E9294", 0.85);
      strip(g, run, (Q) => [Q.t[t].back, fl(Q)], (Q) => [Q.t[t].back, top(Q)], 0, 1, run.seg, { v0: 0, k4: up ? [150, 150, 80, 80] : [215, 215, 235, 235] });
      // Doors through to the concourse
      // (an open stand has no wall up here to put them in)
      const m = up || S.cover ? Math.round(run.len(S.t[t].back) / 11) : 0;
      for (let i = 0; i < m; i++) {
        const s = (i + 0.5) / m, h = 0.9 / run.len(S.t[t].back);
        g.use(M.PAINT, "#22262B");
        g.quad(run.at(s - h, (Q) => [Q.t[t].back - 0.04, fl(Q)]), run.at(s + h, (Q) => [Q.t[t].back - 0.04, fl(Q)]), run.at(s + h, (Q) => [Q.t[t].back - 0.04, fl(Q) + 2.1]), run.at(s - h, (Q) => [Q.t[t].back - 0.04, fl(Q) + 2.1]));
        g.use(M.GLOW, "#FFE6BC", 0.4);
        g.quad(run.at(s - h, (Q) => [Q.t[t].back - 0.05, fl(Q) + 2.12]), run.at(s + h, (Q) => [Q.t[t].back - 0.05, fl(Q) + 2.12]), run.at(s + h, (Q) => [Q.t[t].back - 0.05, fl(Q) + 2.25]), run.at(s - h, (Q) => [Q.t[t].back - 0.05, fl(Q) + 2.25]));
      }
    }
  }
}

/** The raking wall that closes a stand's end. */
export function endWall(g, run, s, color) {
  const S = run.S;
  if (S.type === "rail") return;
  const side = s < 0.5 ? -1 : 1, T = 0.35;
  const w = [run.S.r[0] * side * T, 0, run.S.r[1] * side * T];
  const p = (d, y) => run.at(s, () => [d, y]);
  g.use(M.CONCRETE, color || "#A7AAAB");
  const poly = (pts) => g.slab(pts.map(([d, y]) => p(d, y)), w, { convex: true });
  const a = S.t[0];
  poly([[-0.25, 0], [a.back, 0], [a.back, a.yE + 0.95], [a.dE, a.yE + 0.95], [-0.25, a.y0 + 0.95]]);
  S.t.forEach((q, i) => {
    if (!i) return;
    poly([[q.d0 - 0.2, q.y0 - 1], [q.dE, q.yE - 0.9], [q.dE, q.yE + 0.95], [q.d0 - 0.2, q.y0 + 0.95]]);
    const from = S.t[i - 1].back;
    const to = i === S.t.length - 1 ? S.dB : q.back;
    const line = (d) => (d > q.dE ? q.yE + 0.95 : soffit(q, d) + 0.05);
    if (to > from + 0.1) {
      if (q.dE > from && q.dE < to) {
        poly([[from, 0], [q.dE, 0], [q.dE, line(q.dE)], [from, line(from)]]);
        poly([[q.dE, 0], [to, 0], [to, q.yE + 0.95], [q.dE, q.yE + 0.95]]);
      } else poly([[from, 0], [to, 0], [to, line(to)], [from, line(from)]]);
    }
  });
  if (S.dB > S.t[S.t.length - 1].back + 0.05 && S.t.length === 1) poly([[a.back, 0], [S.dB, 0], [S.dB, a.yE + 0.95], [a.back, a.yE + 0.95]]);
}

/** Things that stand or hang in the stand: banners, press desks, camera gantry, name on the front. */
function dressing(g, run, o) {
  const S = run.S;
  if (run.corner) return;
  const T = S.t[0], up = S.t[S.t.length - 1];
  const R = [S.r[0], 0, S.r[1]];
  if (S.banners) {
    const back = S.type === "rail"; // (on the wall behind: boards would hide them on the rail)
    const n = S.banners, y = S.t.length > 1 ? S.t[1].y0 - 1.35 : back ? 0.55 : T.y0 + 0.1;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n, w = Math.min(7, (S.L / n) * 0.7) / S.L / 2;
      const c = i % 3 === 0 ? o.home[0] : i % 3 === 1 ? o.home[1] || "#FFFFFF" : "#F2F2EE";
      const at = (ss, yy) => run.at(ss, () => (S.t.length > 1 ? [S.t[1].d0 - 0.3, yy + 0.35] : [back ? T.dE - 0.04 : -0.32, yy]));
      const h = S.t.length > 1 ? 1.5 : 0.95;
      g.use(M.PAINT, c);
      g.quad(at(s - w, y - (S.t.length > 1 ? 0.5 : 0)), at(s + w, y - (S.t.length > 1 ? 0.5 : 0)), at(s + w, y + h), at(s - w, y + h));
      const word = ["", "FOREVER", "", "TOGETHER", "", "WE ARE", ""][(i + o.seed) % 7] || fitName(o.name, 5, 0.6);
      g.use(M.TEXT, readable(o.home[0], c));
      const m = at(s, y + h * 0.45 - (S.t.length > 1 ? 0.2 : 0));
      putText(g, word, [m[0] - S.o[0] * 0.04, m[1], m[2] - S.o[1] * 0.04], R, [0, 1, 0], 0.62, w * 2 * S.L * 0.85);
    }
  }
  if (S.family) sectionSign(g, run, 0.15, "FAMILY AREA", "#E2A21B", 9, 1.15);
  if (S.guest) sectionSign(g, run, (S.away[0] + S.away[1]) / 2, "VISITORS", "#59636F", 8, 1.15);
  if (S.press) sectionSign(g, run, 0.5, "PRESS", "#14181D", 5, 0.95);
  segregation(g, run, o);
  if (nameBoard(S)) {
    // No roof edge and no room to spell it in the seats: a board over the back
    const h = 1.7, t = fitName(o.name, S.L * 0.45, h * 0.56);
    sectionSign(g, run, 0.5, t, luma(S.seat) > 0.8 ? "#1B2230" : S.seat, Math.max(8, Math.min(S.L * 0.5, lineWidth(t) * h * 0.56 + 2)), h, S.press ? 1.2 : 0);
  }
  if (S.press && !pressDesks(S)) {
    // Too few rows (or none with seats) for desks: a cabin on legs over the back
    const s = 0.63, p = run.at(s, () => [S.type === "rail" ? T.dE + 1.6 : S.dB - 0.4, S.type === "rail" ? 0 : T.yE]), f = run.face(s);
    g.at(p[0], p[1], p[2], Math.atan2(f[0], f[1]), (q) => {
      q.use(M.STEEL, "#59616A");
      [-4, 4].forEach((x) => [-1, 1].forEach((z) => q.box(x - 0.08, 0, z - 0.08, x + 0.08, 1.3, z + 0.08)));
      q.use(M.SHEET, "#E4E7E9");
      q.box(-4.4, 1.3, -1.3, 4.4, 3.9, 1.2, { bottom: true });
      q.use(M.PAINT, luma(S.seat) > 0.8 ? "#1B2230" : S.seat);
      q.box(-4.6, 3.9, -1.5, 4.6, 4.15, 1.5, { bottom: true });
      q.use(M.GLAZE, "#54626E");
      q.quad([-4.1, 2.2, 1.24], [4.1, 2.2, 1.24], [4.1, 3.5, 1.24], [-4.1, 3.5, 1.24]);
    });
  }
  if (pressDesks(S) && S.press) {
    // Desks with screens behind the halfway line, where the seats would be
    for (let r = T.rows - 4; r < T.rows - 1; r++) {
      g.use(M.PAINT, "#E9ECEE");
      const f = (d, h) => (Q) => [Q.t[0].d0 + (r + 0.05 + d) * Q.t[0].rowD, Q.t[0].y0 + r * Q.t[0].rise + h];
      strip(g, run, f(0, 0.78), f(0.38, 0.78), 0.42, 0.58);
      strip(g, run, f(0, 0.3), f(0, 0.78), 0.42, 0.58);
      for (let i = 0; i < 10; i++) {
        const p = run.at(0.425 + i * 0.0165, f(0.12, 0.8));
        g.use(M.SCREEN, "#3A6EA5", 0.8);
        g.at(p[0], p[1], p[2], Math.atan2(S.o[0], S.o[1]), (q) => q.quad([-0.2, 0, 0], [0.2, 0, 0], [0.2, 0.26, 0.05], [-0.2, 0.26, 0.05]));
      }
    }
  }
  if (S.gantry) {
    const y = S.cover ? S.eave - 1.6 : up.yE + 2.6, d = S.cover ? Math.max(S.r0 + 3, S.dB * 0.38) : up.dE;
    const f = (dd, h) => () => [d + dd, y + h];
    g.use(M.STEEL, "#4B535C");
    strip(g, run, f(0, 0), f(2, 0), 0.4, 0.6);
    strip(g, run, f(0, 0), f(0, 0.95), 0.4, 0.6);
    for (let i = 0; i <= 5; i++) {
      const s = 0.4 + i * 0.04;
      g.bar(run.at(s, f(0, 0)), run.at(s, f(0, S.cover ? 2.6 : -2.6)), 0.05, 4);
    }
    for (let i = 0; i < 3; i++) {
      const p = run.at(0.45 + i * 0.05, f(0.5, 0));
      g.at(p[0], p[1], p[2], Math.atan2(-S.o[0], -S.o[1]), (q) => {
        q.use(M.STEEL, "#22262B");
        q.pipe([[-0.35, 0, 0], [0, 1.2, 0], [0.35, 0, 0]], 0.03, 4);
        q.box(-0.16, 1.2, -0.45, 0.16, 1.55, 0.35);
        q.cyl(0, 0, 0, 0.01, 0.01, 0.01, 3);
      });
    }
  }
  if (S.type === "terrace" || (S.cover && S.t.length === 1 && S.sign)) return;
}

/** One stand (or bend): geometry into g, places into the crowd lists. */
export function buildStand(g, run, crowd, o) {
  const gw = gangways(run);
  run.S.t.forEach((_, ti) => {
    steps(g, run, ti, gw);
    rails(g, run, ti, gw);
    people(crowd, run, ti, gw, o);
  });
  fronts(g, run, o);
  dressing(g, run, o);
}
