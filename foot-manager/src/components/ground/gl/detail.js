/**
 * detail.js — what only the 3D ground draws, added to the scene (scene.js) as
 * more faces: round trees, windows and gardens on the houses, planting and
 * paths round the club's buildings, street lamps, and the town and the
 * countryside beyond the ring road. Everything is placed by hash, so a ground
 * always looks the same.
 */
import { shade, mix } from "../iso";
import { STAND_KEYS, CORNER_KEYS, normalizeStand, BUILDINGS } from "../../../utils/groundBuilder";
import { tierProfile, standFrame, CORNER_ARCS, cornerPoint, cornerProfileAt } from "../scene";
import { GLYPH_H, plainText, textRuns, textWidth } from "./pixelFont";

const WORLD = 90;
export const hash = (str) => {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 1540483477);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967295;
};
const pick = (list, key) => list[Math.floor(hash(key) * list.length * 0.9999)];

const LEAVES = ["#4F9A45", "#5BAA4C", "#3F8A41", "#6DB551", "#478F3A", "#7DB04B"];
const PINES = ["#2F7040", "#357C48", "#2A6540"];
const PATH = "#CDC6B6", ROAD = "#4F545C", KERB = "#B9BDC3";

/** A many-sided cone or crown: `rings` = [[radius, height], …] from the bottom up. */
function lathe(sc, cx, cy, rings, color, sides, extra, swayTop = 0) {
  const zTop = rings[rings.length - 1][1];
  const z0 = rings[0][1];
  for (let i = 0; i < rings.length - 1; i++) {
    const [r0, za] = rings[i], [r1, zb] = rings[i + 1];
    const s0 = swayTop * ((za - z0) / (zTop - z0) + 0.15), s1 = swayTop * ((zb - z0) / (zTop - z0) + 0.15);
    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2, am = (a0 + a1) / 2;
      const P = (r, a, z) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z];
      const slope = (r0 - r1) / Math.max(0.01, zb - za);
      const n = [Math.cos(am), Math.sin(am), slope];
      const c = shade(color, 0.92 + ((k * 7 + i * 3) % 5) * 0.035);
      if (r1 < 0.01) sc.add([P(r0, a0, za), P(r0, a1, za), P(0, 0, zb)], c, { n, sway: swayTop ? [s0, s0, s1] : undefined, ...extra });
      else if (r0 < 0.01) sc.add([P(0, 0, za), P(r1, a1, zb), P(r1, a0, zb)], c, { n, sway: swayTop ? [s0, s1, s1] : undefined, ...extra });
      else sc.add([P(r0, a0, za), P(r0, a1, za), P(r1, a1, zb), P(r1, a0, zb)], c, { n, sway: swayTop ? [s0, s0, s1, s1] : undefined, ...extra });
    }
  }
}

function tree(sc, x, y, s = 1, seed = 0, extra = {}) {
  const r = hash(`${x.toFixed(1)},${y.toFixed(1)},${seed}`);
  const k = s * (0.85 + r * 0.4);
  const trunk = 0.55 * k;
  lathe(sc, x, y, [[0.17 * k, 0], [0.12 * k, trunk + 0.3 * k]], "#7A5636", 5, extra);
  if (r < 0.32) {
    const g = pick(PINES, `${x}p${y}`);
    lathe(sc, x, y, [[1.0 * k, trunk], [0, trunk + 2.0 * k]], g, 7, extra, 0.35);
    lathe(sc, x, y, [[0.78 * k, trunk + 1.1 * k], [0, trunk + 2.9 * k]], shade(g, 1.08), 7, extra, 0.45);
    lathe(sc, x, y, [[0.52 * k, trunk + 2.05 * k], [0, trunk + 3.6 * k]], shade(g, 1.16), 7, extra, 0.55);
    return;
  }
  const g = pick(LEAVES, `${x}l${y}`);
  const R = (0.95 + r * 0.35) * k, z = trunk;
  lathe(sc, x, y, [[R * 0.45, z], [R * 0.95, z + R * 0.55], [R, z + R * 1.05], [R * 0.72, z + R * 1.65], [0, z + R * 1.95]], g, 7, extra, 0.45);
}

/** A low clipped hedge / a flower bed. */
const hedge = (sc, box, x, y, w, d, h, color, extra) => box(sc, x, y, 0, w, d, h, color, { top: shade(color, 1.15), extra });

/** Windows, a door and a garden for each house on a plot still to buy. */
function houses(sc, p, along) {
  const tag = { kind: "plot", id: p.id };
  const x0 = p.x * 10, y0 = p.y * 10;
  const win = { glow: true, window: true, tag };
  for (let i = 0; i < 3; i++) {
    const hx = along ? x0 + 1 + i * 2.7 : x0 + 1.5, hy = along ? y0 + 1.5 : y0 + 1 + i * 2.7;
    const w = along ? 2.5 : 3.2, d = along ? 3.2 : 2.5;
    const door = pick(["#8E3B2F", "#2F5D8C", "#3F6B4A", "#E0B040", "#3A3A44"], `${p.id}d${i}`);
    // The front looks onto the garden: south for a row along x, east otherwise
    if (along) {
      const y = hy + d;
      sc.add([[hx + 1.0, y, 0], [hx + 1.5, y, 0], [hx + 1.5, y, 0.95], [hx + 1.0, y, 0.95]], door, { n: [0, 1, 0], bias: 0.01, tag });
      [0.25, 1.75].forEach((a) => sc.add([[hx + a, y, 0.5], [hx + a + 0.5, y, 0.5], [hx + a + 0.5, y, 1.0], [hx + a, y, 1.0]], "#CFE6F7", { n: [0, 1, 0], ...win }));
      [0.45, 1.5].forEach((a) => sc.add([[hx + a, hy, 0.7], [hx + a + 0.5, hy, 0.7], [hx + a + 0.5, hy, 1.2], [hx + a, hy, 1.2]], "#CFE6F7", { n: [0, -1, 0], ...win }));
    } else {
      const x = hx + w;
      sc.add([[x, hy + 1.0, 0], [x, hy + 1.5, 0], [x, hy + 1.5, 0.95], [x, hy + 1.0, 0.95]], door, { n: [1, 0, 0], bias: 0.01, tag });
      [0.25, 1.75].forEach((a) => sc.add([[x, hy + a, 0.5], [x, hy + a + 0.5, 0.5], [x, hy + a + 0.5, 1.0], [x, hy + a, 1.0]], "#CFE6F7", { n: [1, 0, 0], ...win }));
      [0.45, 1.5].forEach((a) => sc.add([[hx, hy + a, 0.7], [hx, hy + a + 0.5, 0.7], [hx, hy + a + 0.5, 1.2], [hx, hy + a, 1.2]], "#CFE6F7", { n: [-1, 0, 0], ...win }));
    }
    sc.prims.box(sc, hx + w * 0.62, hy + d * 0.3, 1.9, 0.32, 0.32, 1.15, "#8A5A44", { extra: { tag } });
    // Garden: a path to the door and a hedge between the neighbours
    if (along) {
      sc.prims.rect(sc, hx + 1.05, hy + d, 0.4, 3.6, 0.018, PATH, { tag });
      if (i) hedge(sc, sc.prims.box, hx - 0.16, hy + d + 0.3, 0.14, 3.0, 0.42, "#4B8B42", { tag });
    } else {
      sc.prims.rect(sc, hx + w, hy + 1.05, 3.6, 0.4, 0.018, PATH, { tag });
      if (i) hedge(sc, sc.prims.box, hx + w + 0.3, hy - 0.16, 3.0, 0.14, 0.42, "#4B8B42", { tag });
    }
  }
  if (along) hedge(sc, sc.prims.box, x0 + 0.7, y0 + 9.05, 8.6, 0.22, 0.45, "#458040", { tag });
  else hedge(sc, sc.prims.box, x0 + 9.05, y0 + 0.7, 0.22, 8.6, 0.45, "#458040", { tag });
}

/** Planting, a path to the door, benches and bins round a club building. */
function dress(sc, p) {
  const { rect, box } = sc.prims;
  const x0 = p.x * 10, y0 = p.y * 10;
  const tag = { kind: "plot", id: p.id };
  const type = p.building.type;
  if (["trainingGround", "trainingPitch", "fiveASide", "carPark"].includes(type)) {
    // Ball-stop fences for the pitches, a kerb for the car park
    if (type !== "carPark")
      [[x0 + 0.7, y0 + 0.7, 8.6, 0.05], [x0 + 0.7, y0 + 9.25, 8.6, 0.05], [x0 + 0.7, y0 + 0.7, 0.05, 8.6], [x0 + 9.25, y0 + 0.7, 0.05, 8.6]].forEach(([x, y, w, d]) => box(sc, x, y, 0, w, d, 0.9, "#DDE4EA", { extra: { tag, opacity: 0.3 } }));
    if (type === "trainingGround" || type === "trainingPitch")
      [[x0 + 1.2, y0 + 5], [x0 + 8.8, y0 + 5]].forEach(([x, y], i) => {
        const s = i ? 1 : -1;
        box(sc, x - 0.04, y - 0.7, 0, 0.08, 0.08, 0.62, "#FFFFFF", { extra: { tag } });
        box(sc, x - 0.04, y + 0.62, 0, 0.08, 0.08, 0.62, "#FFFFFF", { extra: { tag } });
        box(sc, x - 0.04, y - 0.7, 0.56, 0.08, 1.4, 0.08, "#FFFFFF", { extra: { tag } });
        sc.add([[x + s * 0.45, y - 0.7, 0], [x + s * 0.45, y + 0.7, 0], [x, y + 0.7, 0.6], [x, y - 0.7, 0.6]], "#FFFFFF", { n: [s, 0, 1], opacity: 0.35, tag });
      });
    return;
  }
  // Verge round the paving, flower beds by the front edge
  const green = "#5FA052";
  [[x0 + 0.5, y0 + 0.5, 0.35, 9], [x0 + 9.15, y0 + 0.5, 0.35, 9]].forEach(([x, y, w, d]) => rect(sc, x, y, w, d, 0.03, green, { tag }));
  const blooms = ["#E8536B", "#F2B632", "#F4F1EA", "#B07CE0"];
  [x0 + 1.1, x0 + 7.4].forEach((x, i) => {
    box(sc, x, y0 + 8.75, 0, 1.5, 0.5, 0.22, "#8B6B4A", { top: pick(blooms, `${p.id}b${i}`), extra: { tag } });
  });
  if (hash(`${p.id}t`) > 0.35) tree(sc, x0 + 0.9, y0 + 1.0, 0.62, 1, { tag });
  if (hash(`${p.id}u`) > 0.35) tree(sc, x0 + 9.1, y0 + 1.0, 0.62, 2, { tag });
  // A bench
  box(sc, x0 + 4.4, y0 + 9.0, 0.16, 1.2, 0.3, 0.07, "#9A6B3F", { extra: { tag } });
  box(sc, x0 + 4.5, y0 + 9.05, 0, 0.08, 0.2, 0.16, "#3A3F48", { extra: { tag } });
  box(sc, x0 + 5.4, y0 + 9.05, 0, 0.08, 0.2, 0.16, "#3A3F48", { extra: { tag } });
}

/** Street lamp; its glow at night is one of the scene's `lamps`. */
function lamp(sc, x, y, dx, dy) {
  const { box } = sc.prims;
  box(sc, x - 0.05, y - 0.05, 0, 0.1, 0.1, 2.5, "#6B7280");
  box(sc, x - 0.05 + (dx < 0 ? dx * 0.7 : 0), y - 0.05 + (dy < 0 ? dy * 0.7 : 0), 2.45, 0.1 + Math.abs(dx) * 0.7, 0.1 + Math.abs(dy) * 0.7, 0.07, "#6B7280");
  box(sc, x + dx * 0.7 - 0.12, y + dy * 0.7 - 0.12, 2.38, 0.24, 0.24, 0.08, "#FFE9B0", { extra: { glow: true, lamp: true } });
  sc.lamps.push([x + dx * 0.7, y + dy * 0.7, 2.35]);
}

/** A floodlight pylon: a tapering lattice mast with a bank of lamps turned to the pitch. */
function mast(sc, x, y, h, lux) {
  const { box } = sc.prims;
  const steel = "#9AA3AF";
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (z) => 0.55 - 0.33 * (z / h);
  const N = Math.round(h / 2);
  for (let i = 0; i < N; i++) {
    const z0 = (h * i) / N, z1 = (h * (i + 1)) / N, a = at(z0), b = at(z1), w = 0.05;
    legs.forEach(([sx, sy], k) => {
      const [tx, ty] = legs[(k + 1) % 4];
      const n = [sx + tx, sy + ty, 0];
      // Leg
      sc.add([[x + sx * a - w, y + sy * a, z0], [x + sx * a + w, y + sy * a, z0], [x + sx * b + w, y + sy * b, z1], [x + sx * b - w, y + sy * b, z1]], steel, { n: [0, sy, 0] });
      sc.add([[x + sx * a, y + sy * a - w, z0], [x + sx * a, y + sy * a + w, z0], [x + sx * b, y + sy * b + w, z1], [x + sx * b, y + sy * b - w, z1]], steel, { n: [sx, 0, 0] });
      // Brace across the face
      const flip = i % 2;
      const p = flip ? [tx, ty] : [sx, sy], q = flip ? [sx, sy] : [tx, ty];
      sc.add([[x + p[0] * a, y + p[1] * a, z0], [x + p[0] * a, y + p[1] * a, z0 + 0.09], [x + q[0] * b, y + q[1] * b, z1], [x + q[0] * b, y + q[1] * b, z1 - 0.09]], "#8A93A0", { n });
    });
  }
  // The bank: rows of lamps on a frame, tilted down at the centre spot
  const ang = Math.atan2(45 - y, 45 - x);
  const f = [Math.cos(ang), Math.sin(ang)], r = [-f[1], f[0]];
  const cols = lux >= 2400 ? 5 : 4, rows = lux >= 3500 ? 4 : lux >= 1600 ? 3 : 2;
  const W = cols * 0.56, H = rows * 0.52;
  const P = (u, v, d) => {
    const z = h + v, lean = d + (H - v) * 0.0 - v * -0.18;
    return [x + r[0] * u + f[0] * lean, y + r[1] * u + f[1] * lean, z];
  };
  const n = [f[0], f[1], -0.18];
  const back = [P(-W / 2 - 0.1, -0.1, 0.12), P(W / 2 + 0.1, -0.1, 0.12), P(W / 2 + 0.1, H + 0.1, 0.12), P(-W / 2 - 0.1, H + 0.1, 0.12)];
  sc.add(back, "#5B6470", { n });
  for (let c = 0; c < cols; c++)
    for (let q = 0; q < rows; q++) {
      const u = -W / 2 + (c + 0.5) * 0.56, v = (q + 0.5) * 0.52;
      sc.add([P(u - 0.21, v - 0.2, 0.2), P(u + 0.21, v - 0.2, 0.2), P(u + 0.21, v + 0.2, 0.2), P(u - 0.21, v + 0.2, 0.2)], lux >= 3500 ? "#EEF6FF" : "#FFF7DC", { n, glow: true, lamp: true });
    }
  box(sc, x - 0.8, y - 0.8, 0, 1.6, 1.6, 0.25, "#9DA1A8");
}

/** The outside of each stand: pillars, doors, rows of windows, a band in the club's colour and its name. */
function facades(sc, o) {
  const team = o.teamColor || "#C8102E";
  STAND_KEYS.forEach((key) => {
    const raw = o.stadium?.stands?.[key];
    if (!raw) return;
    const st = normalizeStand(raw);
    const f = standFrame(key);
    const prof = tierProfile(st, f);
    if (!prof.length) return;
    const tag = { kind: "stand", id: key };
    const back = prof.reduce((m, p) => Math.max(m, p.d1), 0) + 0.25;
    const top = prof.reduce((m, p) => Math.max(m, p.z1), 0) + 0.35;
    const L = f.len;
    const P = (a, d, z) => [f.o[0] + f.u[0] * a + f.v[0] * d, f.o[1] + f.u[1] * a + f.v[1] * d, z];
    const out = [f.v[0], f.v[1], 0], side = [f.u[0], f.u[1], 0];
    const face = (a0, a1, z0, z1, d, col, extra) => sc.add([P(a0, back + d, z0), P(a1, back + d, z0), P(a1, back + d, z1), P(a0, back + d, z1)], col, { n: out, tag, ...extra });
    const glass = st.wall === "glass";
    const n = Math.max(4, Math.round(L / 2.4));
    const bay = L / n;
    // Pillars standing proud of the wall, one between every two bays
    const pil = glass ? "#D5DBE3" : "#8C9098";
    for (let i = 0; i <= n; i++) {
      const a = Math.min(L - 0.16, Math.max(0.16, i * bay));
      face(a - 0.16, a + 0.16, 0, top, 0.22, pil);
      [[a - 0.16, -1], [a + 0.16, 1]].forEach(([e, s]) => sc.add([P(e, back, 0), P(e, back + 0.22, 0), P(e, back + 0.22, top), P(e, back, top)], shade(pil, 0.85), { n: [side[0] * s, side[1] * s, 0], tag }));
    }
    const rows = Math.max(1, Math.floor((top - 1.9) / 1.35));
    for (let i = 0; i < n; i++) {
      const a0 = i * bay + 0.34, a1 = (i + 1) * bay - 0.34;
      // Ground floor: turnstiles, and a wide entrance in the middle
      const main = i === Math.floor(n / 2);
      face(a0, a1, 0, main ? 1.25 : 1.0, 0.04, main ? "#BFE0FF" : "#23282F", main ? { glow: true, window: true } : undefined);
      if (!main) for (let k = 0; k < 3; k++) face(a0 + ((a1 - a0) * (k + 0.2)) / 3, a0 + ((a1 - a0) * (k + 0.8)) / 3, 0, 0.8, 0.07, shade(team, 0.9));
      // Windows of the concourses above
      for (let r = 0; r < rows; r++) {
        const z = 1.75 + r * 1.35;
        if (glass) face(a0 - 0.1, a1 + 0.1, z - 0.15, z + 1.05, 0.05, "#BFE0F4", { glow: true, window: true });
        else [0, 1].forEach((k) => face(a0 + ((a1 - a0) * (k + 0.12)) / 2, a0 + ((a1 - a0) * (k + 0.88)) / 2, z, z + 0.62, 0.04, "#CFE6F7", { glow: true, window: true }));
      }
    }
    // Club colour along the top, and over the doors
    face(0, L, top - 0.42, top, 0.24, team);
    face(0, L, 1.28, 1.46, 0.24, team);
    // The club's name over the main entrance, white on a board in its colour
    if (key === "south" || key === "west") {
      const t = plainText(o.clubName || "").slice(0, 22);
      const k = Math.min(0.2, (L * 0.62) / Math.max(1, textWidth(t)));
      if (t && top > 4) {
        const w = textWidth(t) * k, z0 = Math.max(1.9, top - 0.85 - GLYPH_H * k);
        face(L / 2 - w / 2 - 0.35, L / 2 + w / 2 + 0.35, z0 - 0.25, z0 + GLYPH_H * k + 0.25, 0.27, team);
        // Letters read left to right for someone looking at the wall from outside
        const flip = f.u[0] * f.v[1] - f.u[1] * f.v[0] > 0 ? 1 : -1;
        textRuns(t).forEach((r) => {
          const u0 = (-w / 2 + r.x * k) * flip, u1 = (-w / 2 + (r.x + r.w) * k) * flip;
          face(L / 2 + Math.min(u0, u1), L / 2 + Math.max(u0, u1), z0 + (GLYPH_H - 1 - r.y) * k, z0 + (GLYPH_H - r.y) * k, 0.31, "#FFFFFF", { glow: true });
        });
      }
    }
  });
}

/** The curved outside of a filled corner: pillars, windows and the club-colour band carried round. */
function cornerFacades(sc, o) {
  const team = o.teamColor || "#C8102E";
  CORNER_KEYS.forEach((ck) => {
    if (!o.stadium?.corners?.[ck]) return;
    const arc = CORNER_ARCS[ck];
    const rawA = o.stadium.stands?.[arc.A], rawB = o.stadium.stands?.[arc.B];
    if (!rawA && !rawB) return;
    const stA = normalizeStand(rawA || rawB), stB = normalizeStand(rawB || rawA);
    const pA = tierProfile(stA, standFrame(arc.A)), pB = tierProfile(stB, standFrame(arc.B));
    if (!pA.length || !pB.length) return;
    const tag = { kind: "corner", id: ck };
    const N = 6;
    const node = (t) => {
      const prof = cornerProfileAt(pA, pB, t);
      return { t, d: prof.reduce((m, p) => Math.max(m, p.d1), 0) + 0.25, top: prof.reduce((m, p) => Math.max(m, p.z1), 0) + 0.35 };
    };
    for (let i = 0; i < N; i++) {
      const a = node(i / N), b = node((i + 1) / N);
      const phi = arc.a0 + (arc.a1 - arc.a0) * ((i + 0.5) / N);
      const n = [Math.cos(phi), Math.sin(phi), 0];
      // A panel on this flat of the wall, `s` along it (0..1), `out` proud of it
      const panel = (s0, s1, za, zb, out, col, extra) => {
        const at = (s, z, end) => {
          const p = cornerPoint(ck, a.t, a.d + out, 0), q = cornerPoint(ck, b.t, b.d + out, 0);
          return [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, z + (end || 0)];
        };
        const dz = (s) => (za > 3 && col === team ? (b.top - a.top) * s : 0);
        sc.add([at(s0, za, dz(s0)), at(s1, za, dz(s1)), at(s1, zb, dz(s1)), at(s0, zb, dz(s0))], col, { n, tag, ...extra });
      };
      const low = Math.min(a.top, b.top);
      panel(0, 0.1, 0, low, 0.2, "#8C9098");
      panel(0.2, 0.9, 0, 1.0, 0.04, "#23282F");
      [0.24, 0.48, 0.72].forEach((s) => panel(s, s + 0.15, 0, 0.8, 0.07, shade(team, 0.9)));
      for (let z = 1.75; z < low - 1.2; z += 1.35) [0.2, 0.58].forEach((s) => panel(s, s + 0.3, z, z + 0.62, 0.05, "#CFE6F7", { glow: true, window: true }));
      panel(0, 1, 1.28, 1.46, 0.24, team);
      if (a.top > 3.5) panel(0, 1, a.top - 0.42, a.top, 0.24, team);
    }
  });
}

const SIGNS = {
  youthAcademy: "ACADEMY", medicalCentre: "MEDICAL", scoutingNetwork: "SCOUTING", commercialDept: "OFFICES", fanShop: "CLUB SHOP", hospitality: "HOSPITALITY", bar: "THE BAR",
  ticketOffice: "TICKETS", museum: "MUSEUM", hotel: "HOTEL", communityHub: "COMMUNITY", clubhouse: "CLUBHOUSE", changingRooms: "CHANGING ROOMS", firstAid: "FIRST AID", policeBox: "POLICE", mediaCentre: "MEDIA", toilets: "WC",
};

/** Roof edges, plant on the roof and a sign over the front, for a building that's a plain block. */
function trims(sc, p) {
  const tag = { kind: "plot", id: p.id };
  // Its flat roofs: the upward faces well off the ground
  const roofs = sc.polys.filter((q) => q.tag?.kind === "plot" && q.tag.id === p.id && !q.ground && q.n && q.n[2] === 1 && q.pts.length === 4 && q.pts[0][2] > 1 && q.fill !== "#E63946")
    .map((q) => {
      const xs = q.pts.map((v) => v[0]), ys = q.pts.map((v) => v[1]);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z: q.pts[0][2], fill: q.fill };
    })
    .filter((r) => r.x1 - r.x0 > 1.9 && r.y1 - r.y0 > 1.5);
  const { box } = sc.prims;
  roofs.forEach((r, i) => {
    const c = shade(r.fill, 0.78), t = 0.16, h = 0.2;
    [[r.x0 - 0.04, r.y0 - 0.04, r.x1 - r.x0 + 0.08, t], [r.x0 - 0.04, r.y1 - t + 0.04, r.x1 - r.x0 + 0.08, t], [r.x0 - 0.04, r.y0, t, r.y1 - r.y0], [r.x1 - t + 0.04, r.y0, t, r.y1 - r.y0]].forEach(([x, y, w, d]) => box(sc, x, y, r.z - 0.04, w, d, h, c, { top: shade(r.fill, 0.95), extra: { tag } }));
    if (r.x1 - r.x0 > 3.4 && !["toilets", "medicalCentre"].includes(p.building.type)) {
      const k = hash(`${p.id}ac${i}`);
      box(sc, r.x0 + 0.7 + k, r.y0 + 0.7, r.z, 1.0, 0.75, 0.5, "#C4CAD1", { top: "#AEB5BE", extra: { tag } });
      box(sc, r.x0 + 0.95 + k, r.y0 + 0.92, r.z + 0.5, 0.45, 0.3, 0.05, "#5B6470", { extra: { tag } });
      if (k > 0.4) box(sc, r.x1 - 1.6, r.y0 + 0.8, r.z, 0.6, 0.6, 0.35, "#D5DADF", { extra: { tag } });
    }
  });
  // The sign, on the south front of the biggest block
  const text = SIGNS[p.building.type];
  const walls = sc.polys.filter((q) => q.tag?.kind === "plot" && q.tag.id === p.id && !q.ground && q.n && q.n[1] === 1 && q.n[2] === 0 && q.pts.length === 4 && !q.window && q.opacity == null);
  let best = null;
  walls.forEach((q) => {
    const w = Math.abs(q.pts[1][0] - q.pts[0][0]), z1 = Math.max(...q.pts.map((v) => v[2])), z0 = Math.min(...q.pts.map((v) => v[2]));
    if (w >= 1.9 && z1 - z0 > 0.9 && z0 < 0.1 && (!best || w * (z1 - z0) > best.a)) best = { a: w * (z1 - z0), x0: Math.min(q.pts[0][0], q.pts[1][0]), w, y: q.pts[0][1], z1 };
  });
  if (!text || !best || !best.a) return;
  const k = Math.min(0.105, (best.w * 0.84) / textWidth(text));
  const w = textWidth(text) * k, h = GLYPH_H * k, cx = best.x0 + best.w / 2, y = best.y + 0.12;
  // Above the wall on posts, so it never covers the windows
  const z = best.z1 + 0.22;
  box(sc, cx - w / 2 - 0.22, best.y - 0.02, z - 0.14, w + 0.44, 0.14, h + 0.28, BUILDINGS[p.building.type]?.color && p.building.type !== "firstAid" ? shade(BUILDINGS[p.building.type].color, 0.62) : "#243042", { extra: { tag } });
  textRuns(text).forEach((r) => sc.add([[cx - w / 2 + r.x * k, y + 0.02, z + (GLYPH_H - 1 - r.y) * k], [cx - w / 2 + (r.x + r.w) * k, y + 0.02, z + (GLYPH_H - 1 - r.y) * k], [cx - w / 2 + (r.x + r.w) * k, y + 0.02, z + (GLYPH_H - r.y) * k], [cx - w / 2 + r.x * k, y + 0.02, z + (GLYPH_H - r.y) * k]], "#FFFFFF", { n: [0, 1, 0], glow: true, tag }));
}

const EDGE = 230; // how far the countryside goes before the haze takes it

/** Fields, lanes, woods and a town past the ring road. */
function outskirts(sc) {
  const { rect, box, gableHouse } = sc.prims;
  const lo = -8, hi = WORLD + 8;
  // One big meadow, then a patchwork of fields on it
  const base = [];
  const put = (x, y, w, d, c, z = 0) => base.push({ pts: [[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]], fill: c, n: [0, 0, 1], ground: true });
  put(-EDGE, -EDGE, WORLD + 2 * EDGE, WORLD + 2 * EDGE, "#74AA5C");
  const F = 26;
  const greens = ["#7DB362", "#6BA356", "#86B868", "#73A958", "#94BA62", "#C2B764", "#A9B85F", "#6FA85A"];
  for (let gx = -8; gx < 11; gx++)
    for (let gy = -8; gy < 11; gy++) {
      const x = 45 + (gx - 1) * F - F / 2, y = 45 + (gy - 1) * F - F / 2;
      if (x + F > lo && x < hi && y + F > lo && y < hi) continue;
      const k = `f${gx},${gy}`;
      put(x + 0.5, y + 0.5, F - 1, F - 1, pick(greens, k), 0.001);
      // Ploughed or striped fields
      if (hash(`${k}s`) > 0.62) for (let i = 0; i < 6; i++) put(x + 0.5 + i * (F / 6), y + 0.5, F / 12, F - 1, shade(pick(greens, k), 0.94), 0.002);
    }
  sc.polys.unshift(...base);

  // The river, east of the town, with a lighter middle
  rect(sc, 122, -EDGE, 13, WORLD + 2 * EDGE, 0.003, "#C9BE97");
  rect(sc, 123, -EDGE, 11, WORLD + 2 * EDGE, 0.004, "#4C93BF", { water: true });
  rect(sc, 126, -EDGE, 4, WORLD + 2 * EDGE, 0.005, "#5BA3CC", { water: true });

  // Lanes out from the middle of each side of the ring road
  const lane = (x, y, w, d) => rect(sc, x, y, w, d, 0.006, ROAD);
  lane(43.7, -EDGE, 2.6, EDGE - 3); lane(43.7, WORLD + 3, 2.6, EDGE);
  lane(-EDGE, 43.7, EDGE - 3, 2.6); lane(WORLD + 3, 43.7, EDGE, 2.6);
  for (let i = 0; i < 40; i++) {
    const a = 5 + i * 4.4;
    rect(sc, 44.92, -a, 0.16, 1.7, 0.008, "#E9E2C6"); rect(sc, 44.92, WORLD + a, 0.16, 1.7, 0.008, "#E9E2C6");
    rect(sc, -a, 44.92, 1.7, 0.16, 0.008, "#E9E2C6"); rect(sc, WORLD + a, 44.92, 1.7, 0.16, 0.008, "#E9E2C6");
  }
  // The bridge
  box(sc, 121, 42.9, 0, 15, 0.35, 0.6, "#C9CDD3"); box(sc, 121, 46.75, 0, 15, 0.35, 0.6, "#C9CDD3");

  // Pavement round the ring road, kerbs and lamps
  const P = [[-4.4, -4.4, WORLD + 8.8, 0.9], [-4.4, WORLD + 3.5, WORLD + 8.8, 0.9], [-4.4, -3.5, 0.9, WORLD + 7], [WORLD + 3.5, -3.5, 0.9, WORLD + 7]];
  P.forEach(([x, y, w, d]) => rect(sc, x, y, w, d, 0.006, KERB));
  // (the lanes cross the pavement)
  [[43.7, -4.6, 2.6, 1.3], [43.7, WORLD + 3.3, 2.6, 1.3], [-4.6, 43.7, 1.3, 2.6], [WORLD + 3.3, 43.7, 1.3, 2.6]].forEach(([x, y, w, d]) => rect(sc, x, y, w, d, 0.0065, ROAD));
  for (let i = 0; i < 24; i++) {
    rect(sc, -2, -1 + i * 4, 0.18, 1.6, 0.008, "#E9E2C6");
    rect(sc, WORLD + 1.8, -1 + i * 4, 0.18, 1.6, 0.008, "#E9E2C6");
  }
  for (let i = 0; i < 9; i++) {
    const a = 5 + i * 10;
    if (i !== 4) {
      lamp(sc, a, -3.9, 0, 1); lamp(sc, a, WORLD + 3.9, 0, -1);
      lamp(sc, -3.9, a, 1, 0); lamp(sc, WORLD + 3.9, a, -1, 0);
    }
  }

  // The town: terraces and a few taller blocks along the lanes, thinning out
  const walls = ["#B5654A", "#C99A6B", "#E2D3B5", "#A3B8C9", "#C8B6A6", "#D9C2A3", "#9C5B47"];
  const roofs = ["#4A3B36", "#5C4A42", "#3D4552", "#6B4E3D", "#7B4A3A"];
  const built = [];
  const free = (x, y, r) => built.every(([a, b]) => Math.hypot(a - x, b - y) > r);
  let n = 0;
  for (let i = 0; i < 420 && n < 120; i++) {
    const side = Math.floor(hash(`hs${i}`) * 4), out = 9 + Math.pow(hash(`ho${i}`), 1.6) * 110, along = (hash(`ha${i}`) - 0.5) * (96 + out);
    const [x, y] = side === 0 ? [45 + along, -out] : side === 1 ? [45 + along, WORLD + out] : side === 2 ? [-out, 45 + along] : [WORLD + out, 45 + along];
    if (Math.abs(x - 45) < 5.5 || Math.abs(y - 45) < 5.5 || (x > 114 && x < 142) || !free(x, y, 6)) continue;
    built.push([x, y]);
    n++;
    const wc = pick(walls, `hw${i}`), rc = pick(roofs, `hr${i}`), turn = hash(`ht${i}`) > 0.5;
    if (hash(`hb${i}`) > 0.86 && out < 60) {
      const h = 4 + hash(`hh${i}`) * 6;
      box(sc, x - 2, y - 2, 0, 4, 4, h, mix(wc, "#C9CED6", 0.6), { top: "#8E949E" });
      for (let z = 0.6; z < h - 0.8; z += 1.1)
        for (let k = 0; k < 3; k++) {
          sc.add([[x - 1.6 + k * 1.2, y + 2, z], [x - 0.9 + k * 1.2, y + 2, z], [x - 0.9 + k * 1.2, y + 2, z + 0.6], [x - 1.6 + k * 1.2, y + 2, z + 0.6]], "#CFE6F7", { n: [0, 1, 0], glow: true, window: true });
          sc.add([[x + 2, y - 1.6 + k * 1.2, z], [x + 2, y - 0.9 + k * 1.2, z], [x + 2, y - 0.9 + k * 1.2, z + 0.6], [x + 2, y - 1.6 + k * 1.2, z + 0.6]], "#CFE6F7", { n: [1, 0, 0], glow: true, window: true });
        }
      continue;
    }
    const w = turn ? 3 : 4.4, d = turn ? 4.4 : 3;
    gableHouse(sc, x - w / 2, y - d / 2, w, d, 1.8, 1.2, wc, rc, !turn);
    const X = x + w / 2, Y = y + d / 2;
    [0.2, 0.6].forEach((t) => {
      sc.add([[x - w / 2 + w * t, Y, 0.6], [x - w / 2 + w * t + 0.55, Y, 0.6], [x - w / 2 + w * t + 0.55, Y, 1.15], [x - w / 2 + w * t, Y, 1.15]], "#CFE6F7", { n: [0, 1, 0], glow: true, window: true });
      sc.add([[X, y - d / 2 + d * t, 0.6], [X, y - d / 2 + d * t + 0.55, 0.6], [X, y - d / 2 + d * t + 0.55, 1.15], [X, y - d / 2 + d * t, 1.15]], "#CFE6F7", { n: [1, 0, 0], glow: true, window: true });
    });
  }
  // Trees: by the houses, along the river, in small woods
  for (let i = 0; i < 150; i++) {
    const wood = i % 3 === 0;
    const a = hash(`ta${wood ? Math.floor(i / 12) : i}`) * Math.PI * 2;
    const r = 62 + Math.pow(hash(`tr${wood ? Math.floor(i / 12) : i}`), 1.3) * 95;
    const x = 45 + Math.cos(a) * r * 1.15 + (hash(`tx${i}`) - 0.5) * (wood ? 14 : 4), y = 45 + Math.sin(a) * r * 1.15 + (hash(`ty${i}`) - 0.5) * (wood ? 14 : 4);
    if ((x > lo - 2 && x < hi + 2 && y > lo - 2 && y < hi + 2) || Math.abs(x - 45) < 4 || Math.abs(y - 45) < 4 || (x > 120 && x < 137) || !free(x, y, 3.6)) continue;
    tree(sc, x, y, 1.15 + hash(`tz${i}`) * 0.7, i);
  }
}

/** Paths, planting and gates inside the ring road, then the outskirts. */
function finish(sc, o) {
  const { rect, box } = sc.prims;
  facades(sc, o);
  cornerFacades(sc, o);
  if (o.onlyStadium) {
    // A stand on its own: grass, and paving round the ground
    sc.polys.unshift({ pts: [[-60, -60, 0], [150, -60, 0], [150, 150, 0], [-60, 150, 0]], fill: "#74AA5C", n: [0, 0, 1], ground: true }, { pts: [[27, 27, 0], [63, 27, 0], [63, 63, 0], [27, 63, 0]], fill: "#BFB8A8", n: [0, 0, 1], ground: true });
    return;
  }
  outskirts(sc);
  // Footpaths between the plots the club owns
  const owned = new Set((o.ground?.plots || []).filter((p) => p.owned).map((p) => `${p.x}_${p.y}`));
  const mine = (x, y) => owned.has(`${x}_${y}`) || (x >= 3 && x < 6 && y >= 3 && y < 6);
  for (let i = 0; i <= 9; i++)
    for (let j = 0; j < 9; j++) {
      if (i > 0 && i < 9 && mine(i - 1, j) && mine(i, j) && !(i > 3 && i < 6 && j >= 3 && j < 6)) rect(sc, i * 10 - 0.35, j * 10 - 0.35, 0.7, 10.7, 0.012, PATH);
      if (i > 0 && i < 9 && mine(j, i - 1) && mine(j, i) && !(i > 3 && i < 6 && j >= 3 && j < 6)) rect(sc, j * 10 - 0.35, i * 10 - 0.35, 10.7, 0.7, 0.012, PATH);
    }
  (o.ground?.plots || []).forEach((p) => {
    if (!p.owned || !p.building) return;
    if (!p.building.work || p.building.built) trims(sc, p);
    dress(sc, p);
  });
  // Turnstile blocks at the corners of the stadium's plaza
  [[29.4, 34], [60.1, 34], [29.4, 55], [60.1, 55]].forEach(([x, y]) => {
    box(sc, x - 0.25, y - 0.9, 0, 0.9, 1.8, 0.9, "#4A5260", { top: o.teamColor || "#C8102E" });
    for (let k = 0; k < 3; k++) box(sc, x - 0.35, y - 0.7 + k * 0.55, 0.1, 1.1, 0.3, 0.5, "#20252E");
  });
}

/** The add-on scene.js calls into (its box / rect / house builders come back in `prims`). */
export function makeDetail() {
  return { tree: (sc, x, y, s, seed) => tree(sc, x, y, s, seed), houses, mast, finish: (sc, o) => finish(sc, o) };
}
