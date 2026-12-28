/**
 * town.js — everything round the stadium: the forecourt, the plots (the
 * club's own from site.js, the rest still people's homes), the ring road, and
 * the country beyond with its fields, woods, river and hills.
 */
import { M } from "./materials";
import { hashStr, rnd, tone } from "./geo";
import { PLOT } from "./spec";
import { bench, bin, car, CAR_PAINT, door, fence, flagpole, flatRoof, hedge, lampPost, lerp, pick, pitched, planter, sides, sign, through, tree, walls, win, windows } from "./kit";
import { buildPlot } from "./site";

const HALF = PLOT / 2; // 35
export const ROAD_HALF = 5.2;
/** Where the plots go: 70 m apart, moved out when the stadium is bigger than its own nine. */
export function layoutOf(spec) {
  const px = Math.max(0, spec.half[0] + 9 - PLOT * 1.5), pz = Math.max(0, spec.half[1] + 9 - PLOT * 1.5);
  const place = (v, p) => { const d = v - 4; return d * PLOT + (Math.abs(d) >= 2 ? Math.sign(d) * p : 0); };
  return {
    px, pz,
    at: (x, y) => [place(x, px), place(y, pz)],
    inner: [PLOT * 1.5 + px, PLOT * 1.5 + pz], // the stadium's own ground
    edge: [PLOT * 4.5 + px, PLOT * 4.5 + pz], // the end of the plots
    road: [PLOT * 4.5 + px + 13, PLOT * 4.5 + pz + 13], // the middle of the ring road
    /** Which plot a point of the ground is on (0..8), or null. */
    plotAt(X, Z) {
      const f = (v, p) => { const s = Math.sign(v) || 1, a = Math.abs(v); if (a < PLOT * 1.5 + p) return 4 + Math.round(Math.max(-1, Math.min(1, v / PLOT))); const d = Math.floor((a - p + HALF) / PLOT); return d <= 4 ? 4 + s * d : null; };
      const x = f(X, px), y = f(Z, pz);
      return x == null || y == null ? null : [x, y];
    },
  };
}
/** A building's front looks at the stadium. */
export const facing = (x, y) => {
  const dx = x - 4, dy = y - 4;
  if (Math.abs(dy) >= Math.abs(dx)) return dy > 0 ? Math.PI : 0;
  return dx > 0 ? -Math.PI / 2 : Math.PI / 2;
};

// ── Homes ────────────────────────────────────────────────────────────────────
const WALLS = [[M.BRICK, "#97553F"], [M.BRICK, "#A9694B"], [M.BRICK, "#864A3B"], [M.PAINT, "#DCD3C0"], [M.PAINT, "#CBB79A"], [M.PAINT, "#B9C2C4"], [M.BRICK, "#B78B62"], [M.PAINT, "#E6E1D6"]];
const ROOFS = ["#5B4238", "#6E4A3B", "#474C52", "#7C5240", "#54483F"];
const DOORS = ["#7A2A25", "#28465E", "#2F5A42", "#22262A", "#C4902E", "#5B3E66"];
function house(out, x, z, yaw, s, o = {}) {
  const g = out.solid, r = (k) => rnd(s, k, 17);
  const [mat, c] = pick(WALLS, r(1)), roof = pick(ROOFS, r(2)), w = o.w || 7.6 + r(3) * 2.2, d = 7.6, n = r(4) > 0.12 ? 2 : 1, h = n * 2.75 + 0.2, white = r(5) > 0.3 ? "#F0EFEA" : "#3A4046";
  g.at(x, 0, z, yaw, (q) => {
    walls(q, 0, 0, w, d, h, mat, c);
    const dx = r(6) > 0.5 ? w * 0.24 : -w * 0.24;
    sides(q, 0, 0, w, d, (e, L, i) => {
      if (i === 0) {
        door(e, dx, 1.05, 2.1, { color: pick(DOORS, r(7)), canopy: r(8) > 0.45 ? tone(roof, 0.95) : null });
        win(e, -dx, 0.85, 2, 1.35, { frame: white });
        if (n > 1) [-dx, dx].forEach((p) => win(e, p, 3.55, 1.45, 1.25, { frame: white }));
      } else if (i === 2) [-w * 0.24, w * 0.24].forEach((p) => { win(e, p, 0.95, 1.5, 1.25, { frame: white, bars: false }); if (n > 1) win(e, p, 3.6, 1.2, 1.15, { frame: white, bars: false }); });
      else if (r(9) > 0.5) win(e, 0.8, n > 1 ? 3.6 : 1, 0.9, 1.1, { frame: white, bars: false });
    });
    if (r(10) > 0.5) { // a bay
      q.use(mat, c); q.box(-dx - 1.3, 0, d / 2, -dx + 1.3, 0.8, d / 2 + 0.85); q.use(M.WINDOW, "#51606C"); q.box(-dx - 1.25, 0.8, d / 2, -dx + 1.25, 2.3, d / 2 + 0.8, { top: false }); q.use(M.PAINT, white); [-1.27, -0.42, 0.42, 1.27].forEach((p) => q.box(-dx + p - 0.05, 0.8, d / 2 + 0.72, -dx + p + 0.05, 2.3, d / 2 + 0.87)); q.use(M.TILE, roof); q.box(-dx - 1.45, 2.3, d / 2, -dx + 1.45, 2.5, d / 2 + 1);
    }
    pitched(q, 0, 0, w, d, h, 2.5 + r(11) * 1.1, { color: roof, wallMat: mat, wall: c, hip: r(12) > 0.72, chimney: r(13) > 0.25 ? (r(14) > 0.5 ? 0.38 : -0.38) : 0, trim: white });
    if (o.garage !== false && r(15) > 0.55) { const gx = (dx > 0 ? 1 : -1) * (w / 2 + 1.7); walls(q, gx, -0.8, 3.2, 5.6, 2.4, mat, c); flatRoof(q, gx, -0.8, 3.2, 5.6, 2.4, { plant: 0, parapet: 0.12, trim: white }); q.use(M.SHEET, "#DADAD5"); q.quad([gx - 1.2, 0.05, 2.04], [gx + 1.2, 0.05, 2.04], [gx + 1.2, 2.05, 2.04], [gx - 1.2, 2.05, 2.04]); }
  });
}
/** A row of terraced homes n long, along x. */
function terrace(out, x, z, yaw, n, s) {
  const g = out.solid, [mat, c] = WALLS[s % 3], roof = pick(ROOFS, rnd(s, 2)), u = 5.4, w = n * u, d = 8, h = 5.6;
  g.at(x, 0, z, yaw, (q) => {
    walls(q, 0, 0, w, d, h, mat, c);
    [0, Math.PI].forEach((t, back) => q.at(0, 0, 0, t, (e0) => e0.at(0, 0, d / 2, 0, (e) => {
      for (let i = 0; i < n; i++) {
        const X = (i - (n - 1) / 2) * u, k = i % 2 ? 1 : -1;
        if (!back) door(e, X + k * 1.4, 1, 2.1, { color: pick(DOORS, rnd(s, i, 3)) });
        win(e, X - k * 0.9, 0.8, back ? 1.4 : 1.9, 1.45);
        win(e, X - k * 1.1, 3.5, 1.2, 1.35, { bars: !back }); win(e, X + k * 1.4, 3.5, 0.95, 1.35, { bars: false });
      }
    })));
    pitched(q, 0, 0, w, d, h, 3, { color: roof, wallMat: mat, wall: c });
    for (let i = 0; i <= n; i += 1) if (i % 2 === 0) { const X = Math.max(-w / 2 + 0.6, Math.min(w / 2 - 0.6, (i - n / 2) * u)); q.use(M.BRICK, "#8A4A38"); q.block(X, h + 1.6, 0, 1.3, 2.5, 0.8); q.use(M.PAINT, "#B06A4C"); [-0.4, 0, 0.4].forEach((p) => q.cyl(X + p, 0, h + 4.1, h + 4.5, 0.12, 0.1, 6)); }
  });
}
function garden(out, x0, z0, x1, z1, s) {
  const g = out.solid;
  g.use(M.TURF, pick(["#4A6132", "#455B2F", "#516636"], rnd(s, 1, 4)));
  g.floor(x0, z0, x1, z1, 0.16);
  const w = x1 - x0, d = z1 - z0;
  if (rnd(s, 2) > 0.35) tree(out, x0 + w * (0.2 + 0.6 * rnd(s, 3)), z0 + d * (0.3 + 0.4 * rnd(s, 5)), 4.5 + rnd(s, 6) * 3.5, Math.floor(rnd(s, 7) * 2.4));
  if (rnd(s, 8) > 0.6) { g.use(M.WOOD, "#8D6B4A"); const X = x0 + 1.9, Z = d > 8 ? z0 + 1.6 : z1 - 1.6; g.block(X, 0.1, Z, 2.4, 1.9, 1.9); g.use(M.SHEET, "#5B6268"); g.block(X, 2, Z, 2.7, 0.12, 2.2); }
}
/** A plot the club doesn't own. Five kinds, always the same for the same place. */
export function homes(out, x, y, seed = 1) {
  const g = out.solid, s = (x * 31 + y * 17 + (seed % 997)) | 0, k = rnd(s, 1, 2);
  g.use(M.TARMAC, "#4C4F53"); g.floor(-HALF, -HALF, HALF, HALF, 0.02);
  g.use(M.CONCRETE, "#BDBBB4"); g.box(-32.2, 0, -32.2, 32.2, 0.1, 32.2); g.use(M.PAVE, "#8F8D87"); g.floor(-32, -32, 32, 32, 0.12);
  const kerbCars = (n) => { for (let i = 0; i < n; i++) { const a = Math.floor(rnd(s, i, 8) * 4), t = (rnd(s, i, 9) - 0.5) * 54; g.at(0, 0, 0, (a * Math.PI) / 2, (q) => car(q, t, 33.4, Math.PI / 2, pick(CAR_PAINT, rnd(s, i, 10)), rnd(s, i, 11) > 0.85 ? 2 : i % 2, 0.02)); } };
  if (k < 0.34) {
    // Back-to-back terraces with yards between them
    [[-21, 0], [21, Math.PI]].forEach(([z, a], i) => { terrace(out, 0, i ? 21 : -21, i ? 0 : Math.PI, 10, s + i); });
    for (let i = 0; i < 10; i++) { const X = -24.3 + i * 5.4; garden(out, X - 2.55, -15.5, X + 2.55, -1.2, s * 3 + i); garden(out, X - 2.55, 1.2, X + 2.55, 15.5, s * 5 + i); }
    [-1, 1].forEach((e) => fence(g, [[-27, e * 1.1], [27, e * 1.1]], 1.6, { kind: "wall", color: "#8E5A45" }));
    [-1, 1].forEach((e) => fence(g, [[-27, e * 28.6], [27, e * 28.6]], 0.7, { kind: "wall", color: "#8E5A45" }));
    kerbCars(7);
  } else if (k < 0.78) {
    // Detached and semi-detached, three a side
    for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
      const X = -20.6 + i * 20.6, e = r ? 1 : -1, q = s * 7 + r * 3 + i;
      garden(out, X - 9.9, r ? 0.4 : -14, X + 9.9, r ? 14 : -0.4, q); garden(out, X - 9.9, r ? 23 : -30.5, X + 9.9, r ? 30.5 : -23, q + 50);
      house(out, X, e * 18.4, r ? 0 : Math.PI, q);
      if (i < 2) hedge(g, X + 10.3, e * 0.6, X + 10.3, e * 14, 1.5, 0.7); hedge(g, X - 9.6, e * 30.8, X + 3, e * 30.8, 0.9, 0.6);
      g.use(M.PAVE, "#A39F95"); g.floor(X + (r ? 4.4 : -8.4), e > 0 ? 22.4 : -31.8, X + (r ? 8.4 : -4.4), e > 0 ? 31.8 : -22.4, 0.19);
      if (rnd(q, 3) > 0.35) car(g, X + (r ? 6.4 : -6.4), e * 27, r ? 0 : Math.PI, pick(CAR_PAINT, rnd(q, 5)), i % 2, 0.19);
    }
    hedge(g, -30.4, 0, 30.4, 0, 1.7, 0.9); kerbCars(3);
  } else if (k < 0.9) {
    // Flats round a green, shops at street level
    [[-1, 0], [1, 1]].forEach(([e, i]) => {
      const fl = 3 + Math.floor(rnd(s, i, 6) * 3), [mat, c] = pick(WALLS, rnd(s, i, 7)), h = fl * 3.1;
      walls(g, e * 17, -6, 13, 42, h, mat, c); flatRoof(g, e * 17, -6, 13, 42, h, { plant: 3, seed: s + i, trim: "#DDDAD0" });
      sides(g, e * 17, -6, 13, 42, (q, L, d) => { windows(q, L, fl, { fh: 3.1, gap: 3.3, w: 1.5, h: 1.6 }); if (d === (e > 0 ? 3 : 1)) for (let f = 1; f < fl; f++) for (let b = 0; b < 6; b++) { q.use(M.CONCRETE, "#C9C7C0"); q.box(-18 + b * 6.6, f * 3.1 - 0.15, 0, -15 + b * 6.6, f * 3.1, 1.2, { bottom: true }); through(q, (u) => u.use(M.CLEAR, "#BCD3DE", 0.35).box(-18 + b * 6.6, f * 3.1, 1.15, -15 + b * 6.6, f * 3.1 + 1, 1.2, { top: false })); } });
    });
    garden(out, -9, -26, 9, 14, s); tree(out, -4, -10, 8); tree(out, 5, 4, 9, 1); bench(g, 0, -4);
    walls(g, 0, 25, 44, 9, 4, M.BRICK, "#A9694B"); flatRoof(g, 0, 25, 44, 9, 4, { plant: 4, seed: s });
    ["BAKERY", "CAFE", "BARBER", "GROCER", "BOOKS"].forEach((t, i) => g.at(-17.6 + i * 8.8, 0, 29.5, 0, (q) => { q.use(M.GLAZE, "#5F6E79"); q.quad([-3.8, 0.4, 0.05], [3.8, 0.4, 0.05], [3.8, 2.7, 0.05], [-3.8, 2.7, 0.05], { v0: 0.6 }); door(q, 2.6, 1.2, 2.3, { glass: true }); sign(q, t, 0, 3.3, 0.42, 7, { bg: DOORS[(i + s) % 6], w: 8.2, exact: true }); }));
    kerbCars(6);
  } else {
    // A little park with a pond, or a church
    g.use(M.TURF, "#4A6334"); g.floor(-30, -30, 30, 30, 0.16);
    g.use(M.GRAVEL, "#B8AC92"); g.floor(-1.6, -30, 1.6, 30, 0.2); g.floor(-30, -1.6, 30, 1.6, 0.2);
    if (k < 0.95) {
      const p = [], q = []; for (let i = 0; i < 26; i++) { const a = (-i / 26) * 6.2832, r = 9 + Math.sin(a * 3 + s) * 1.6; p.push([14 + Math.cos(a) * r * 1.15, 14 + Math.sin(a) * r]); q.push([14 + Math.cos(a) * (r + 0.7) * 1.15, 14 + Math.sin(a) * (r + 0.7)]); }
      g.use(M.STONE, "#A8A294"); g.plate(q, 0.2); g.use(M.WATER, "#24454C"); g.plate(p, 0.23);
      for (let i = 0; i < 14; i++) { const X = (rnd(s, i, 21) - 0.5) * 54, Z = (rnd(s, i, 22) - 0.5) * 54; if (Math.abs(X) < 4 || Math.abs(Z) < 4 || (X > 1 && Z > 1)) continue; tree(out, X, Z, 9, i % 3); }
      [[-6, 3], [6, -3]].forEach(([X, Z]) => bench(g, X, Z, Z > 0 ? Math.PI : 0));
    } else {
      walls(g, -4, -12, 26, 11, 7, M.STONE, "#B3AA98"); sides(g, -4, -12, 26, 11, (q, L) => { for (let i = 0; i < Math.floor(L / 4); i++) win(q, (i - (Math.floor(L / 4) - 1) / 2) * 4, 2, 1.1, 3.4, { frame: "#D8D0BE", glass: "#6A5C74", bars: false }); });
      pitched(g, -4, -12, 26, 11, 7, 6, { color: "#4E5358", wallMat: M.STONE, wall: "#B3AA98" });
      walls(g, 13, -12, 7, 7, 15, M.STONE, "#ADA491"); g.use(M.TILE, "#4E5358"); g.cyl(13, -12, 15, 27, 4.6, 0.05, 4, { top: false }); g.use(M.STEEL, "#D3A93F"); g.bar([13, 27, -12], [13, 28.6, -12], 0.06, 4);
      for (let i = 0; i < 12; i++) { g.use(M.STONE, "#9A968C"); g.block(-20 + (i % 6) * 3, 0.15, 12 + Math.floor(i / 6) * 5, 0.8, 1.1, 0.2); } tree(out, 22, 20, 12); tree(out, -24, -20, 11, 1); tree(out, 20, 8, 9);
    }
    fence(g, [[-30.5, -30.5], [30.5, -30.5], [30.5, 30.5], [-30.5, 30.5], [-30.5, -30.5]], 1.1, { bars: true, color: "#22282D" });
  }
  [-1, 1].forEach((e) => lampPost(out, e * 32, e * 18, 6, { yaw: e > 0 ? Math.PI / 2 : -Math.PI / 2 }));
}

// ── The stadium's own ground ─────────────────────────────────────────────────
function forecourt(spec, L, o) {
  const about = `${spec.half}|${spec.home}|${L.inner}|${o.matchday ? 1 : 0}`;
  return {
    id: "round", key: `court|${about}`, inTop: false,
    build(out) {
      const g = out.solid, [X, Z] = L.inner, [hx, hz] = spec.half;
      g.use(M.PAVE, "#8E8C86"); g.floor(-X, -Z, X, Z, -0.02);
      // Bands in the paving in the club's colours, all the way round
      const band = (r, w, c) => { g.use(M.PAINT, c); [[-X + r, -Z + r, X - r, -Z + r + w], [-X + r, Z - r - w, X - r, Z - r], [-X + r, -Z + r + w, -X + r + w, Z - r - w], [X - r - w, -Z + r + w, X - r, Z - r - w]].forEach((b) => g.floor(b[0], b[1], b[2], b[3], 0.03)); };
      band(3.2, 0.5, tone(spec.home[0], 0.75)); band(4.1, 0.25, "#C9C7C0");
      const room = [X - hx, Z - hz];
      // Trees in grates, benches and lamps along each side where there's room
      const along = (len, depth, fn) => { const n = Math.floor((len * 2 - 24) / 14); for (let i = 0; i <= n; i++) fn(-len + 12 + ((len * 2 - 24) * i) / n, i); void depth; };
      const row = (horizontal, sgn, len, off, space) => along(len, off, (t, i) => {
        const p = (u, d) => (horizontal ? [u, sgn * (off - d)] : [sgn * (off - d), u]);
        const [x, z] = p(t, 7), yaw = horizontal ? (sgn > 0 ? Math.PI : 0) : sgn > 0 ? -Math.PI / 2 : Math.PI / 2;
        if (space < 11) { if (i % 2) lampPost(out, ...p(t, 2.2), 5.5); return; }
        if (i % 3 === 1) { lampPost(out, x, z, 6); bench(g, ...p(t + 3, 7), yaw); } else { g.use(M.STEEL, "#33393E"); g.floor(x - 1, z - 1, x + 1, z + 1, 0.04); tree(out, x, z, 8.5, i % 3 ? 1 : 0); }
        if (i % 4 === 2) bin(g, ...p(t + 4.5, 7));
      });
      row(true, -1, X, Z, room[1]); row(true, 1, X, Z, room[1]); row(false, -1, Z, X, room[0]); row(false, 1, Z, X, room[0]);
      // Corners: flags, planting, and the coach
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => {
        const x = a * (X - 14), z = b * (Z - 14);
        if (hx < X - 16 || hz < Z - 16) { planter(out, x, z, 6, 6); [[-4.6, 0], [4.6, 0], [0, 4.6]].forEach(([p, q], k) => flagpole(out, x + p, z + q, 9, (i + k) % 2 ? spec.home[1] || "#FFFFFF" : spec.home[0], (i + k) % 2 ? spec.home[0] : null)); }
      });
      if (room[1] > 14) car(g, -26, -Z + 12, Math.PI / 2, spec.home[0], 3, 0);
      if (o.matchday) { // Stalls, vans and barriers on a match day
        for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, x = -50 + i * 20; if (room[1] < 16) break; g.at(x, 0, s * (Z - 12), s > 0 ? 0 : Math.PI, (q) => { q.use(M.WOOD, "#A67B52"); q.block(0, 0, 0, 4, 1, 1.4); q.use(M.FABRIC, i % 3 ? spec.home[0] : "#EFEBDF"); q.quad([-2.3, 2.3, 1.2], [2.3, 2.3, 1.2], [2.3, 2.9, 0], [-2.3, 2.9, 0]); q.quad([2.3, 2.3, -1.2], [-2.3, 2.3, -1.2], [-2.3, 2.9, 0], [2.3, 2.9, 0]); q.use(M.STEEL, "#C9CED2"); [[-2.2, 1.1], [2.2, 1.1], [2.2, -1.1], [-2.2, -1.1]].forEach(([a, b]) => q.bar([a, 0, b], [a, 2.35, b], 0.04, 4)); for (let k = 0; k < 9; k++) { q.use(M.PAINT, k % 2 ? spec.home[0] : spec.home[1] || "#FFFFFF"); q.box(-1.8 + k * 0.42, 1, -0.4, -1.5 + k * 0.42, 1.14, 0.4); } }); }
      }
    },
  };
}

// ── Roads and country ────────────────────────────────────────────────────────
const LANES = 1100;
export const RIVER = (L) => L.road[0] + 190;
function roads(L) {
  return {
    id: "roads", key: `roads|${L.road}`, shadow: false, inTop: false,
    build(out) {
      const g = out.solid, [rx, rz] = L.road, [ex, ez] = L.edge, h = ROAD_HALF, y = -0.12;
      const flat = (x0, z0, x1, z1, yy = y) => g.floor(x0, z0, x1, z1, yy);
      g.use(M.PAVE, "#96948E"); // pavements on both sides of the ring road
      [[-rx - h - 3.5, -rz - h - 3.5, rx + h + 3.5, -ez], [-rx - h - 3.5, ez, rx + h + 3.5, rz + h + 3.5], [-rx - h - 3.5, -ez, -ex, ez], [ex, -ez, rx + h + 3.5, ez]].forEach((b) => flat(...b, -0.2));
      g.use(M.TARMAC, "#474A4E");
      [[-rx - h, -rz - h, rx + h, -rz + h], [-rx - h, rz - h, rx + h, rz + h], [-rx - h, -rz + h, -rx + h, rz - h], [rx - h, -rz + h, rx + h, rz - h]].forEach((b) => flat(...b));
      const E = LANES, w = 4.2; // four roads out
      [[-w, -E, w, -rz - h + 0.1], [-w, rz + h - 0.1, w, E], [-E, -w, -rx - h + 0.1, w], [rx + h - 0.1, -w, E, w]].forEach((b) => flat(...b));
      [[-w, -rz + h, w, -ez], [-w, ez, w, rz - h], [-rx + h, -w, -ex, w], [ex, -w, rx - h, w]].forEach((b) => flat(...b, -0.11));
      // White lines
      g.use(M.PAINT, "#DEDCD2");
      const dash = (a, b, fn) => { for (let t = a; t < b; t += 9) fn(t, Math.min(b, t + 3.4)); };
      dash(-rx + h + 3, rx - h - 3, (a, b) => { flat(a, -rz - 0.1, b, -rz + 0.1, y + 0.05); flat(a, rz - 0.1, b, rz + 0.1, y + 0.05); });
      dash(-rz + h + 3, rz - h - 3, (a, b) => { flat(-rx - 0.1, a, -rx + 0.1, b, y + 0.05); flat(rx - 0.1, a, rx + 0.1, b, y + 0.05); });
      dash(0, E - rz - 14, (a, b) => { flat(-0.1, rz + 14 + a, 0.1, rz + 14 + b, y + 0.05); flat(-0.1, -rz - 14 - b, 0.1, -rz - 14 - a, y + 0.05); });
      dash(0, E - rx - 14, (a, b) => { flat(rx + 14 + a, -0.1, rx + 14 + b, 0.1, y + 0.05); flat(-rx - 14 - b, -0.1, -rx - 14 - a, 0.1, y + 0.05); });
      // Zebra crossings where the club's paths meet the road
      [-1, 1].forEach((s) => { for (let k = 0; k < 8; k++) { const t = -h + 0.6 + k * 1.25; flat(16, s * rz + t, 20, s * rz + t + 0.6, y + 0.06); flat(s * rx + t, 16, s * rx + t + 0.6, 20, y + 0.06); } });
      // Lamps along it
      for (let t = -ex + 20; t <= ex - 20; t += 42) [-1, 1].forEach((s) => Math.abs(t) > 9 && lampPost(out, t, s * (rz + h + 1.2), 7.5, { yaw: s > 0 ? Math.PI : 0 }));
      for (let t = -ez + 20; t <= ez - 20; t += 42) [-1, 1].forEach((s) => Math.abs(t) > 9 && lampPost(out, s * (rx + h + 1.2), t, 7.5, { yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2 }));
      // Bus stops
      [[24, 1], [-24, -1]].forEach(([x, s]) => g.at(x, -0.1, s * (rz - h - 2), s > 0 ? 0 : Math.PI, (q) => { q.use(M.STEEL, "#3B4248"); [-1.9, 1.9].forEach((p) => q.bar([p, 0, -0.6], [p, 2.5, -0.6], 0.06, 5)); q.box(-2.1, 2.5, -0.8, 2.1, 2.62, 0.9, { bottom: true }); q.use(M.WOOD, "#9A6E48"); q.box(-1.6, 0.45, -0.5, 1.6, 0.52, -0.1); through(q, (c) => c.use(M.CLEAR, "#BCD3DE", 0.3).quad([-1.9, 0.2, -0.6], [1.9, 0.2, -0.6], [1.9, 2.4, -0.6], [-1.9, 2.4, -0.6])); }));
    },
  };
}
const FIELDS = ["#4E6A33", "#59713A", "#47602F", "#66773D", "#8A7F42", "#53703A", "#6F7A3A", "#4A6535"];
function country(L) {
  return {
    id: "country", key: `country|${L.road}`, shadow: false, inTop: false,
    build(out) {
      const g = out.solid, [rx, rz] = L.road, W = 1900, river = RIVER(L);
      g.use(M.TURF, "#445B30");
      g.floor(-W, -W, river - 30, W, -0.55); g.floor(river + 30, -W, W, W, -0.55);
      // Fields, hedged, some of them ploughed
      const F = 118;
      for (let i = -9; i <= 9; i++) for (let k = -9; k <= 9; k++) {
        const x = i * F, z = k * F, s = (i + 9) * 40 + k;
        if ((Math.abs(x) < rx + F * 0.62 && Math.abs(z) < rz + F * 0.62) || (x + F / 2 > river - 34 && x - F / 2 < river + 34)) continue;
        const c = pick(FIELDS, rnd(s, 1)), a = F / 2 - 3;
        g.use(M.TURF, c); g.floor(x - a, z - a, x + a, z + a, -0.42);
        if (rnd(s, 2) > 0.55) { g.use(rnd(s, 3) > 0.6 ? M.SOIL : M.TURF, rnd(s, 3) > 0.6 ? "#7A6146" : tone(c, 0.86)); for (let q = 0; q < 14; q++) { const u = -a + (q * 2 * a) / 14; rnd(s, 4) > 0.5 ? g.floor(x + u, z - a, x + u + a / 14, z + a, -0.32) : g.floor(x - a, z + u, x + a, z + u + a / 14, -0.32); } }
        if (Math.abs(x) > 12 && Math.abs(z) > 12) { g.use(M.LEAF, "#3C5529"); g.box(x - a - 2.4, -0.5, z - a, x - a - 0.8, 1.2, z + a); g.box(x - a, -0.5, z - a - 2.4, x + a, 1.2, z - a - 0.8); }
        for (let t = 0; t < 5; t++) if (rnd(s, t, 5) > 0.4) out.tree(x - a - 1.5, -0.5, z - a + rnd(s, t, 6) * 2 * a, 8 + rnd(s, t, 7) * 6, t % 2, pick(["#4E6B34", "#466230", "#5B7A3A"], rnd(s, t, 8)), t, 0.5);
      }
      // The river and its banks
      g.use(M.SOIL, "#8F8260"); g.floor(river - 30, -W, river - 24, W, -0.6); g.floor(river + 24, -W, river + 30, W, -0.6);
      g.use(M.WATER, "#25485A"); g.floor(river - 24, -W, river + 24, W, -1.1);
      g.use(M.SOIL, "#6F6448"); [[river - 24, 1], [river + 24, -1]].forEach(([x]) => g.quad([x, -1.1, -W], [x, -1.1, W], [x, -0.6, W], [x, -0.6, -W]));
      // The bridge the east road takes
      g.use(M.STONE, "#A59E8E"); [-1, 1].forEach((s) => { g.box(river - 34, -0.6, s * 4.8 - 0.4, river + 34, 1, s * 4.8 + 0.4); }); for (let k = -1; k <= 1; k++) g.box(river + k * 16 - 1.4, -1.2, -5.4, river + k * 16 + 1.4, -0.3, 5.4);
      g.use(M.CONCRETE, "#9FA09C"); g.box(river - 34, -0.5, -4.4, river + 34, -0.16, 4.4); g.use(M.TARMAC, "#474A4E"); g.floor(river - 34, -4.2, river + 34, 4.2, -0.08);
    },
  };
}
/** Farms, estates, woods and the hills on the skyline. */
function beyond(L, seed, low) {
  return {
    id: "beyond", key: `beyond|${L.road}|${low ? 1 : 0}`, shadow: false, inTop: false,
    build(out) {
      const g = out.solid, [rx, rz] = L.road, river = RIVER(L), built = [];
      const n = low ? 70 : 130;
      for (let i = 0; i < n * 3 && built.length < n; i++) {
        const side = Math.floor(rnd(i, 1, 3) * 4), off = 17 + Math.pow(rnd(i, 2, 3), 1.8) * 170, t = (rnd(i, 3, 3) - 0.5) * 2 * (rx + off * 0.4), row = Math.round(off / 24) * 24 + 3;
        const [x, z, yaw] = side === 0 ? [t, -rz - row, 0] : side === 1 ? [t, rz + row, Math.PI] : side === 2 ? [-rx - row, t, Math.PI / 2] : [rx + row, t, -Math.PI / 2];
        if (Math.abs(x) < 13 || Math.abs(z) < 13 || Math.abs(x - river) < 40 || built.some(([a, b]) => Math.hypot(a - x, b - z) < 21)) continue;
        built.push([x, z]);
        g.at(0, -0.4, 0, 0, () => house(out, x, z, yaw, i * 13 + 5));
        g.at(x, -0.5, z, yaw, () => {
          g.use(M.TURF, "#4A6132"); g.floor(-9, -11, 9, 11, 0.12); g.use(M.LEAF, "#40592C");
          g.box(-9, 0, -11, 9, 1.4, -10.3); g.box(-9, 0, -10.3, -8.3, 1.4, 10.4); g.box(8.3, 0, -10.3, 9, 1.4, 10.4); g.box(-8.3, 0, 10.3, 2.5, 1, 11);
          g.use(M.GRAVEL, "#9C9484"); g.floor(4.2, 3.8, 7.6, 14, 0.18);
        });
        tree(out, x + 7 * (rnd(i, 5) > 0.5 ? 1 : -1), z + 7 * (rnd(i, 6) > 0.5 ? 1 : -1), 5 + rnd(i, 7) * 5, i % 3, -0.4);
      }
      for (let w = 0; w < (low ? 16 : 26); w++) { // woods
        const a = rnd(w, 1, 9) * 6.2832, r = 1.28 * rx + 60 + rnd(w, 2, 9) * 560, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        for (let k = 0; k < (low ? 12 : 22); k++) { const x = cx + (rnd(w, k, 11) - 0.5) * 90, z = cz + (rnd(w, k, 12) - 0.5) * 70; if (Math.abs(x) < 14 || Math.abs(z) < 14 || Math.abs(x - river) < 34 || (Math.abs(x) < rx + 16 && Math.abs(z) < rz + 16) || built.some(([p, q]) => Math.hypot(p - x, q - z) < 11)) continue; out.tree(x, -0.5, z, 10 + rnd(w, k, 13) * 9, w % 3 === 2 ? 2 : k % 2, pick(["#3F5C2F", "#4E6B34", "#466230"], rnd(w, k, 14)), k, 0.6); }
      }
      // Hills round the horizon
      const seg = 72, R = 1250;
      const hill = (a) => 26 + 34 * (0.5 + 0.5 * Math.sin(a * 3 + (seed % 7))) * (0.6 + 0.4 * Math.sin(a * 7 + 1)) + 12 * Math.sin(a * 13);
      g.use(M.TURF, "#5C7346");
      g.sheet(seg, 6, (s, t) => { const a = s * 6.28318; return [Math.cos(a) * (R + t * 420), -2 + Math.max(4, hill(a)) * Math.sin((t * Math.PI) / 2) * (1 + t * 0.5), Math.sin(a) * (R + t * 420)]; }, { close: true, flip: true });
    },
  };
}

/** One plot of the map, for the engine. */
export function plotPart(p, L, club) {
  const [x, z] = L.at(p.x, p.y), b = p.building;
  const what = p.owned ? (b ? JSON.stringify([b.type, b.level, !!b.built, b.work ? [b.work.weeksLeft, b.work.total, b.work.toLevel] : 0, !!b.preview]) : "free") : "homes";
  return {
    id: `plot:p${p.x}_${p.y}`, key: `${what}|${x},${z}|${p.owned ? `${club.home}|${club.name}` : ""}`, inTop: true,
    build(out) {
      const g = out.solid;
      g.at(x, 0, z, facing(p.x, p.y), () => {
        if (p.owned) {
          g.use(M.PAVE, "#96948E"); g.floor(-HALF, -HALF, HALF, HALF, 0);
          buildPlot(out, b, { ...club, seed: hashStr(p.id || `${p.x}${p.y}`) });
        } else homes(out, p.x, p.y, club.seed);
      });
    },
  };
}

/** Every part of the ground outside the stadium. o: { plots, club, matchday, low } */
export function townParts(spec, o) {
  const L = layoutOf(spec), list = [forecourt(spec, L, o)];
  (o.plots || []).forEach((p) => list.push(plotPart(p, L, o.club)));
  list.push(roads(L), country(L), beyond(L, o.club.seed || 1, o.low));
  return list;
}
export { lerp };
