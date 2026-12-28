/**
 * seats.js — the inside of the stands in 3D: concrete steps, a seat for
 * every place (in the stand's colours and pattern, with the club's name and
 * its crest spelled out in them), and the fans on a full day.
 */
import { STAND_KEYS, CORNER_KEYS, normalizeStand, getStandType } from "../../../utils/groundBuilder";
import { mix } from "../iso";
import { CORNER_ARCS, cornerPoint, cornerProfileAt, tierProfile, standFrame, readsForward } from "../scene";
import { Mesh, Ranges, parseColor } from "./mesh";
import { GLYPH_H, plainText, textDot, textWidth } from "./pixelFont";

const SEAT = 0.25; // along the row
const ROW = 0.32; // front to back
const CONCRETE = "#A7ABB0", CONCRETE_DARK = "#8D9197";
const SKIN = ["#F1C9A5", "#D9A066", "#8D5524", "#C68642", "#5B3A21", "#FFDBAC"];
const AWAY = ["#F2F4F7", "#C9D2DC", "#59636F"];

const rnd = (a, b, c = 0) => {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 13, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** The longest form of a club's name that fits across `cols` seats. */
export function seatName(name, cols) {
  const full = plainText(name).trim();
  if (!full) return "";
  const words = full.split(/\s+/).filter((w) => !/^(FC|CF|AFC|SC|AC|AS)$/.test(w));
  const tries = [full, words.join(" "), words[words.length - 1], words[0], words.map((w) => w[0]).join("")];
  return tries.find((t) => t && textWidth(t) + 4 <= cols) || "";
}

/** A shield in seats: is the seat `x` across, `y` down (−1..1) inside, and is it the edge? */
const inShield = (x, y) => {
  const half = y < 0.1 ? 0.8 : 0.8 * Math.sqrt(Math.max(0, 1 - Math.pow((y - 0.1) / 0.9, 2)));
  return y >= -1 && y <= 1 && Math.abs(x) <= half;
};

const contrast = (a, b) => {
  const l = (h) => {
    const c = parseColor(h);
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  };
  if (Math.abs(l(a) - l(b)) >= 0.15) return b;
  return l(a) > 0.6 ? "#111111" : "#FFFFFF";
};

/** Seat colour by pattern: `c` of `C` across, `r` of `R` up. */
function patternColor(st, c, C, r, R) {
  const a = st.seatColor || "#8E8E93", b = st.seatColor2 || "#FFFFFF";
  switch (st.pattern) {
    case "stripes": return Math.floor(c / 5) % 2 ? b : a;
    case "hoops": return Math.floor(r / 3) % 2 ? b : a;
    case "halves": return c < C / 2 ? a : b;
    case "checker": return (Math.floor(c / 5) + Math.floor(r / 3)) % 2 ? b : a;
    case "gradient": return mix(a, b, r / Math.max(1, R - 1));
    default: return a;
  }
}

/**
 * One tier of rows. `at(u, d, z)` gives a scene point u (0..1) along the
 * front and d back from it; `len(d)` how long the row is there; `face(u)` the
 * way it looks (towards the pitch).
 */
function fillTier(out, o) {
  const { seats, fans, at, len, face, tierAt, rows, type, colorAt, crowd, teamColors, sections, seed, works, arc } = o;
  const spans = arc ? 5 : 1; // corners: the steps bend round
  for (let r = 0; r < rows; r++) {
    // Steps
    for (let k = 0; k < spans; k++) {
      const u0 = k / spans, u1 = (k + 1) / spans;
      const [d00, z00] = tierAt(u0, r / rows), [d01] = tierAt(u0, (r + 1) / rows);
      const [d10, z10] = tierAt(u1, r / rows), [d11] = tierAt(u1, (r + 1) / rows);
      const zb0 = tierAt(u0, Math.max(0, r - 1) / rows)[1] - (r ? 0 : 0.12), zb1 = tierAt(u1, Math.max(0, r - 1) / rows)[1] - (r ? 0 : 0.12);
      const f = face((u0 + u1) / 2);
      const c = parseColor(works ? "#C9B37E" : r % 2 ? CONCRETE : CONCRETE_DARK);
      out.quad(at(u0, d00, z00), at(u1, d10, z10), at(u1, d11, z10), at(u0, d01, z00), [0, 0, 1], c);
      out.quad(at(u0, d00, zb0), at(u1, d10, zb1), at(u1, d10, z10), at(u0, d00, z00), f, parseColor("#7C8086"));
    }
    if (type === "rail") continue;
    const [dm0] = tierAt(0.5, r / rows), [dm1] = tierAt(0.5, (r + 1) / rows);
    const dd = dm1 - dm0;
    const L = len((dm0 + dm1) / 2);
    const C = Math.max(1, Math.floor(L / SEAT));
    for (let c = 0; c < C; c++) {
      // Gangways every dozen or so seats
      const block = Math.max(9, Math.round(C / Math.max(1, Math.round(C / 13))));
      const aisle = !arc && C > 16 && c % block === block - 1 && c < C - 3;
      const u = (c + 0.5) / C, hw = (0.4 * SEAT) / L;
      const [d, z] = tierAt(u, r / rows);
      const n = face(u);
      const sec = sections ? sections(u) : null;
      if (aisle && !o.solidRow(c, C, r)) continue;
      if (type === "seats") {
        const col = parseColor(sec === "family" ? (r % 2 ? "#F4C430" : "#FFE08A") : colorAt(c, C, r, rows));
        const dk = [col[0] * 0.82, col[1] * 0.82, col[2] * 0.82, 255];
        const bz = z + 0.07, tz = z + 0.21;
        const b0 = d + dd * 0.68, f0 = d + dd * 0.2;
        const A = at(u - hw, b0, bz), B = at(u + hw, b0, bz);
        seats.quad(A, B, [B[0], B[1], tz], [A[0], A[1], tz], n, col); // back
        const F0 = at(u - hw, f0, bz), F1 = at(u + hw, f0, bz);
        seats.quad(F0, F1, B, A, [0, 0, 1], dk); // seat
      }
      if (!crowd) continue;
      const q = rnd(c, r, seed);
      if (q > crowd) continue;
      const pal = sec === "away" ? AWAY : teamColors;
      const p1 = rnd(c, r, seed + 3), p2 = rnd(c, r, seed + 5);
      const shirt = parseColor(mix(pal[Math.floor(p1 * pal.length * 0.999)], p2 > 0.5 ? "#FFFFFF" : "#20242C", 0.05 + 0.25 * Math.abs(p2 - 0.5)));
      const skin = parseColor(SKIN[Math.floor(p2 * SKIN.length * 0.999)]);
      const zb = z + (type === "seats" ? 0.08 : 0), th = type === "seats" ? 0.2 : 0.27, zt = zb + th;
      const dF = d + dd * 0.3, dB = d + dd * 0.62, w = hw * 0.82;
      const fx = -(0.25 + p1 * 0.75); // hops when the ground's bouncing
      const a = at(u - w, dF, zb), b = at(u + w, dF, zb), e = at(u + w, dB, zb), g = at(u - w, dB, zb);
      const up = (v, h) => [v[0], v[1], h];
      const side = [n[1], -n[0], 0];
      fans.quad(a, b, up(b, zt), up(a, zt), n, shirt, fx);
      fans.quad(up(a, zt), up(b, zt), up(e, zt), up(g, zt), [0, 0, 1], shirt, fx);
      fans.quad(b, e, up(e, zt), up(b, zt), side, shirt, fx);
      fans.quad(a, g, up(g, zt), up(a, zt), [-side[0], -side[1], 0], shirt, fx);
      const hx = hw * 0.42;
      const h0 = at(u - hx, dF + dd * 0.05, zt), h1 = at(u + hx, dF + dd * 0.05, zt), h2 = at(u + hx, dB - dd * 0.05, zt), h3 = at(u - hx, dB - dd * 0.05, zt);
      const ht = zt + 0.11;
      const hair = parseColor(["#2B1B12", "#111111", "#6B4A2B", "#C9A15A"][Math.floor(p1 * 3.99)]);
      fans.quad(h0, h1, up(h1, ht), up(h0, ht), n, skin, fx);
      fans.quad(up(h0, ht), up(h1, ht), up(h2, ht), up(h3, ht), [0, 0, 1], hair, fx);
      fans.quad(h1, h2, up(h2, ht), up(h1, ht), side, skin, fx);
      fans.quad(h0, h3, up(h3, ht), up(h0, ht), [-side[0], -side[1], 0], skin, fx);
    }
  }
}

/** Colour of every seat in a straight stand: the pattern, then the name and the crest on top. */
function seatPainter(st, prof, L, tier, rows, clubName, type) {
  const ex = st.extras || {};
  const letter = contrast(st.seatColor || "#8E8E93", st.seatColor2 || "#FFFFFF");
  // The crest goes on the lower tier, the name on the tallest one (sharing: side by side)
  const tierRows = prof.map((p) => Math.max(1, Math.round((p.d1 - p.d0) / ROW)));
  const crestHere = type === "seats" && st.pattern === "crest" && tier === 0 && rows >= 6;
  const nameTier = tierRows.indexOf(Math.max(...tierRows));
  const nameHere = type === "seats" && ex.nameSign && tier === nameTier && rows >= GLYPH_H + 1;
  const C = Math.floor(L / SEAT);
  const crestR = Math.min(rows * 0.46, 9);
  const crestC = crestHere && nameHere ? crestR + 3 : C / 2;
  const cols = crestHere && nameHere ? C - Math.ceil(crestR * 2) - 6 : C;
  const text = nameHere ? seatName(clubName, cols) : "";
  const tw = textWidth(text);
  const x0 = Math.round((crestHere && nameHere ? C - cols : 0) + (cols - tw) / 2);
  const y0 = Math.max(0, Math.round((rows - GLYPH_H) / 2));
  const inText = (c, r) => {
    const y = rows - 1 - r - y0; // the back row is the top of the letters
    return text && c >= x0 - 1 && c <= x0 + tw && y >= -1 && y <= GLYPH_H ? { on: textDot(text, c - x0, y) } : null;
  };
  const crestAt = (c, r) => {
    if (!crestHere) return null;
    const x = (c - crestC) / crestR, y = 1 - (2 * (r + 0.5)) / rows;
    const yy = y / 0.92;
    if (!inShield(x, yy)) return null;
    return inShield(x / 0.8, yy / 0.8) ? "in" : "edge";
  };
  return {
    solidRow: (c, CC, r) => !!inText(c, r) || !!crestAt(c, r),
    colorAt: (forward) => (c0, CC, r, R) => {
      const c = forward ? c0 : CC - 1 - c0;
      const t = inText(c, r);
      if (t) return t.on ? letter : st.seatColor || "#8E8E93";
      const k = crestAt(c, r);
      if (k === "edge") return letter;
      if (k === "in") return Math.abs(c - crestC) < crestR * 0.22 ? letter : mix(st.seatColor || "#8E8E93", "#000000", 0.25);
      return patternColor(st, c, CC, r, R);
    },
  };
}

/**
 * Everything inside the stands: { steps, seats, fans } meshes and the ranges
 * of each stand / corner in them.
 */
export function meshSeats(o) {
  const steps = new Mesh(8192), seats = new Mesh(65536), fans = new Mesh(o.crowd ? 131072 : 16);
  const ranges = { steps: new Ranges(), seats: new Ranges(), fans: new Ranges() };
  const each = (fn) => {
    fn(ranges.steps, steps);
    fn(ranges.seats, seats);
    fn(ranges.fans, fans);
  };
  const stadium = o.stadium || {};
  const teamColors = (o.teamColors || []).filter(Boolean).length ? o.teamColors.filter(Boolean) : ["#E8E8E8", "#C0392B"];
  STAND_KEYS.forEach((key, si) => {
    const raw = stadium.stands?.[key];
    if (!raw) return;
    const st = normalizeStand(raw);
    const f = standFrame(key);
    const prof = tierProfile(st, f);
    if (!prof.length) return;
    const type = getStandType(st.type).id;
    const L = f.len;
    const ex = st.extras || {};
    each((r, m) => r.open(`stand:${key}`, m));
    prof.forEach((p, ti) => {
      const rows = Math.max(1, Math.round((p.d1 - p.d0) / ROW));
      const painter = seatPainter(st, prof, L, ti, rows, o.clubName, type);
      fillTier(steps, {
        seats, fans, rows, type, crowd: st.works ? 0 : o.crowd, teamColors, seed: si * 97 + ti * 31, works: st.works,
        at: (u, d, z) => [f.o[0] + f.u[0] * u * L + f.v[0] * d, f.o[1] + f.u[1] * u * L + f.v[1] * d, z],
        len: () => L,
        face: () => [-f.v[0], -f.v[1], 0],
        tierAt: (u, t) => [p.d0 + (p.d1 - p.d0) * t, p.z0 + (p.z1 - p.z0) * t],
        colorAt: painter.colorAt(readsForward(f)),
        solidRow: painter.solidRow,
        sections: ti === 0 && (ex.familySection || ex.awayEnd) ? (u) => (ex.familySection && u < 0.3 ? "family" : ex.awayEnd && u > 0.68 ? "away" : null) : null,
      });
    });
    each((r, m) => r.close(m));
  });
  CORNER_KEYS.forEach((ck, ci) => {
    if (!stadium.corners?.[ck]) return;
    const arc = CORNER_ARCS[ck];
    const rawA = stadium.stands?.[arc.A], rawB = stadium.stands?.[arc.B];
    if (!rawA && !rawB) return;
    const stA = normalizeStand(rawA || rawB), stB = normalizeStand(rawB || rawA);
    const profA = tierProfile(stA, standFrame(arc.A)), profB = tierProfile(stB, standFrame(arc.B));
    if (!profA.length || !profB.length) return;
    const topOf = (p) => p.reduce((m, q) => Math.max(m, q.z1), 0);
    const st = topOf(profA) <= topOf(profB) ? stA : stB;
    const type = getStandType(st.type).id;
    const cache = [];
    const profAt = (u) => {
      const i = Math.round(u * 40);
      return cache[i] || (cache[i] = cornerProfileAt(profA, profB, i / 40));
    };
    each((r, m) => r.open(`corner:${ck}`, m));
    for (let ti = 0; ti < Math.min(profA.length, profB.length); ti++) {
      const mid = profAt(0.5)[ti];
      const rows = Math.max(1, Math.round((mid.d1 - mid.d0) / ROW));
      fillTier(steps, {
        seats, fans, rows, type, crowd: o.crowd, teamColors, seed: 500 + ci * 41 + ti, arc: true,
        at: (u, d, z) => cornerPoint(ck, u, d, z),
        len: (d) => ((0.7 + Math.max(0.1, d)) * Math.PI) / 2,
        face: (u) => {
          const phi = arc.a0 + (arc.a1 - arc.a0) * u;
          return [-Math.cos(phi), -Math.sin(phi), 0];
        },
        tierAt: (u, t) => {
          const p = profAt(u)[ti];
          return [p.d0 + (p.d1 - p.d0) * t, p.z0 + (p.z1 - p.z0) * t];
        },
        colorAt: (c, C, r, R) => patternColor({ ...st, pattern: st.pattern === "crest" || st.pattern === "halves" ? "plain" : st.pattern }, c, C, r, R),
        solidRow: () => false,
      });
    }
    each((r, m) => r.close(m));
  });
  return { steps, seats, fans, ranges: { steps: ranges.steps.map, seats: ranges.seats.map, fans: ranges.fans.map } };
}

