/**
 * homes.js — the six homes he can live in, from outside, with their drives,
 * gardens and pools. Blocks, doors, walls and bays come from lifeTown.js
 * HOME_SITES, so the house is where he bumps into it.
 */
import { M } from "../world3d/materials";
import { rnd, tone } from "../world3d/geo";
import { door, fence, flatRoof, hedge, lampPost, lerp, miniPitch, pitched, planter, ribbon, sides, through, tree, walls, win, windows } from "../world3d/kit";
import { PADDOCK, PLOT_AT, siteOf } from "../../playercareer/lifeTown";

const balcony = (q, x, y, w, d = 1.4, slab = "#D8D5CC") => {
  q.use(M.CONCRETE, slab); q.box(x - w / 2, y - 0.16, 0, x + w / 2, y, d, { bottom: true });
  through(q, (u) => u.use(M.CLEAR, "#BCD3DE", 0.35).box(x - w / 2, y, d - 0.05, x + w / 2, y + 1, d, { top: false }));
  q.use(M.STEEL, "#C6CBD0"); q.bar([x - w / 2, y + 1.02, d - 0.02], [x + w / 2, y + 1.02, d - 0.02], 0.025, 4);
};
const glassWall = (q, x0, x1, y0, y1, step = 2.2, frame = "#2C3238") => ribbon(q, x0, x1, y0, y1, { step, frame, glass: "#6B7F8C" });

const HOME = {
  digs(g) {
    // Six terraced houses; Joan's is the one with the yellow door and the flowers
    const mat = M.BRICK, c = "#9A5B42", roof = "#54483F";
    g.at(0, 0, 13, 0, (q) => {
      walls(q, 0, 0, 31, 9, 6.4, mat, c); pitched(q, 0, 0, 31, 9, 6.4, 3.2, { color: roof, wallMat: mat, wall: c });
      [0, Math.PI].forEach((t, back) => q.at(0, 0, 0, t, (e0) => e0.at(0, 0, 4.5, 0, (e) => {
        for (let i = 0; i < 6; i++) {
          const X = (i - 2.5) * 5.16, mine = i === 3 && !back;
          door(e, X - 1.08, 1.05, 2.15, { color: mine ? "#EFC23B" : ["#28465E", "#2F5A42", "#7A2A25", "", "#22262A", "#5B3E66"][i] || "#59616A", canopy: mine ? "#2F6446" : null });
          win(e, X + 0.95, 0.85, 1.7, 1.5); win(e, X - 1.08, 3.75, 1, 1.35, { bars: false }); win(e, X + 1.1, 3.75, 1.25, 1.35);
          if (mine) { e.use(M.CONCRETE, "#B06A4C"); e.box(X + 0.1, 0.5, 0.1, X + 1.8, 0.72, 0.4); for (let k = 0; k < 7; k++) { e.use(M.LEAF, "#4F6E35"); e.ball(X + 0.22 + k * 0.24, 0.8, 0.26, 0.13, 0.12, 0.12, 6, 4); e.use(M.PAINT, ["#D9435A", "#F0C843", "#E9E6F2"][k % 3]); e.ball(X + 0.22 + k * 0.24, 0.92, 0.28, 0.06, 0.06, 0.06, 5, 3); } }
        }
      })));
      for (let i = -3; i <= 3; i += 2) { q.use(M.BRICK, "#8A4A38"); q.block(i * 5.16, 8, 0, 1.3, 2.7, 0.8); q.use(M.PAINT, "#B06A4C"); [-0.4, 0, 0.4].forEach((p) => q.cyl(i * 5.16 + p, 0, 10.7, 11.1, 0.12, 0.1, 6)); }
    });
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 5.16; if (i < 5) fence(g, [[x + 2.58, 8.4], [x + 2.58, -14]], 1.5, { kind: "picket", color: "#8D6B4A" }); }
  },
  flat(g) {
    g.at(-7, 0, 9, 0, (q) => {
      walls(q, 0, 0, 27, 13, 13.4, M.BRICK, "#B78B62"); flatRoof(q, 0, 0, 27, 13, 13.4, { plant: 2, solar: true, seed: 3, trim: "#E8E8E4" });
      sides(q, 0, 0, 27, 13, (e, L, i) => {
        windows(e, L, 4, { gap: 3.35, fh: 3.3, w: 1.5, h: 1.55, frame: "#3A4046", bars: false, skip: (f, k, n) => i === 0 && (f === 0 ? Math.abs(k - (n - 1) / 2) < 1.2 : k % 2 === 0) });
        if (i % 2) return;
        for (let f = 1; f < 4; f++) for (let k = 0; k < 4; k++) { const x = -10.05 + k * 6.7; glassWall(e, x - 1.2, x + 1.2, f * 3.3 + 0.12, f * 3.3 + 2.4, 1.2, "#3A4046"); balcony(e, x, f * 3.3, 3); if ((f + k) % 2) { e.use(M.LEAF, "#4F6E35"); e.ball(x + 1.1, f * 3.3 + 0.4, 1, 0.25, 0.4, 0.25, 7, 5); } }
        if (i === 0) { e.use(M.PAINT, "#22506A"); e.box(-2.4, 0, 0, 2.4, 3.15, 0.14); door(e, 0, 2.2, 2.5, { glass: true, canopy: "#22506A" }); }
      });
    });
    g.use(M.WOOD, "#8D6B4A"); g.block(10, 0, 4.5, 3, 1.6, 2);
  },
  town(g) {
    const c = "#7F3F33";
    g.at(-2, 0, 9, 0, (q) => {
      walls(q, 0, 0, 9.4, 9.4, 11.4, M.BRICK, c); q.use(M.STONE, "#D8D0BE"); q.box(-4.78, 3.7, -4.78, 4.78, 3.95, 4.78); q.box(-4.86, 11.1, -4.86, 4.86, 11.5, 4.86);
      sides(q, 0, 0, 9.4, 9.4, (e, L, i) => {
        if (i % 2) return [0, 1, 2].forEach((f) => win(e, 1.4, 1 + f * 3.6, 1, 1.8, { bars: false }));
        [1, 2].forEach((f) => [-2.8, 0, 2.8].forEach((x) => win(e, x, 1 + f * 3.6, 1.25, 1.95)));
        if (i === 0) { e.at(-2, 0, 0, 0, (d) => { door(d, 0, 1.2, 2.5, { color: "#1E2A44" }); d.use(M.STONE, "#D8D0BE"); [-0.95, 0.95].forEach((x) => d.cyl(x, 0.35, 0, 2.8, 0.13, 0.12, 9)); d.box(-1.25, 2.8, 0, 1.25, 3.1, 0.6, { bottom: true }); }); [0.7, 3].forEach((x) => win(e, x, 1, 1.35, 1.95)); }
        else { glassWall(e, -3.8, 1.6, 0.2, 2.9, 1.8); win(e, 3.2, 1, 1.2, 1.7); }
      });
      pitched(q, 0, 0, 9.4, 9.4, 11.5, 2.8, { color: "#474C52", hip: 0.8, chimney: 0.36 });
    });
    g.at(5.3, 0, 8.6, 0, (q) => { walls(q, 0, 0, 5, 8.6, 3.2, M.BRICK, c); flatRoof(q, 0, 0, 5, 8.6, 3.2, { plant: 0, green: true, parapet: 0.3, trim: "#D8D0BE" }); q.at(0, 0, 4.3, 0, (e) => { e.use(M.SHEET, "#2B3440"); e.quad([-1.9, 0.02, 0.05], [1.9, 0.02, 0.05], [1.9, 2.5, 0.05], [-1.9, 2.5, 0.05]); e.use(M.STONE, "#D8D0BE"); e.box(-2.1, 2.5, 0, 2.1, 2.75, 0.12); }); q.at(0, 0, -4.3, Math.PI, (e) => glassWall(e, -1.9, 1.9, 0.2, 2.5, 1.3)); });
  },
  pent(g, out) {
    const H = 45, fh = 3.6;
    g.use(M.STONE, "#3A4046"); g.box(-11, 0, -9, 11, 4, 9);
    sides(g, 0, 0, 22, 18, (q, L, i) => {
      glassWall(q, -L / 2 + 0.5, L / 2 - 0.5, 0.4, 3.7, 2.2);
      q.use(M.GLAZE, "#54687A"); q.quad([-L / 2, 4, 0.02], [L / 2, 4, 0.02], [L / 2, 37, 0.02], [-L / 2, 37, 0.02], { v0: 0 });
      for (let f = 1; f <= 9; f++) { q.use(M.PAINT, "#E4E6E6"); q.box(-L / 2 - 0.1, f * fh + 0.35, 0, L / 2 + 0.1, f * fh + 0.62, 0.14); }
      if (i % 2 === 0) for (let f = 1; f < 9; f++) balcony(q, (f % 2 ? -1 : 1) * 4.6, f * fh + 0.62, 6.4, 1.7);
      if (i === 0) { door(q, 0, 2.8, 2.8, { glass: true, canopy: "#C9A46A" }); }
    });
    g.use(M.PAINT, "#E4E6E6"); g.box(-11.4, 36.9, -9.4, 11.4, 37.4, 9.4, { bottom: true });
    // His: the top, set back behind a terrace with trees
    g.use(M.WOOD, "#A67B52"); g.floor(-11, -9, 11, 9, 37.42);
    through(g, (q) => { q.use(M.CLEAR, "#BCD3DE", 0.3); q.box(-11.2, 37.4, -9.2, 11.2, 38.5, 9.2, { top: false }); });
    walls(g, 0, -1, 16, 12, 5, M.PAINT, "#F0EFEA", { y: 37.4, plinth: false });
    g.at(0, 37.4, 0, 0, (q) => sides(q, 0, -1, 16, 12, (e, L) => glassWall(e, -L / 2 + 0.5, L / 2 - 0.5, 0.2, 4, 2.6, "#C9A46A")));
    flatRoof(g, 0, -1, 17.4, 13.4, 42.4, { plant: 0, green: true, parapet: 0.35, trim: "#F0EFEA" });
    g.use(M.WATER, "#3A8CA0"); g.floor(5.2, 5.6, 10.4, 8.4, 37.6); g.use(M.STONE, "#D8D0BE"); [[5, 5.4, 10.6, 5.6], [5, 8.4, 10.6, 8.6], [5, 5.4, 5.2, 8.6], [10.4, 5.4, 10.6, 8.6]].forEach((b) => g.box(b[0], 37.4, b[1], b[2], 37.75, b[3]));
    [[-9.6, 7.4], [-6.6, 7.6], [9.6, -7.6], [-9.6, -7.6], [-9.8, 1]].forEach(([x, z]) => { g.use(M.CONCRETE, "#B9B6AE"); g.block(x, 37.4, z, 1.1, 0.6, 1.1); const p = [PLOT_AT.x - x, 38, PLOT_AT.z - z]; out.tree(...p, 3.2, 0, "#5B7A3A", x, 0.4); });
    void H;
    planter(out, -7.4, 13.6, 4, 2); planter(out, 7.4, 13.6, 4, 2);
  },
  villa(g) {
    const W = "#EFEDE6", K = "#2C3238";
    // Two white boxes, one across the other, and a wooden wing
    walls(g, 0, 6, 24, 10, 3.5, M.PAINT, W, { plinthC: "#59616A" });
    g.use(M.WOOD, "#9A7046"); g.box(-9.5, 3.5, 0.2, 9, 7, 11.4, { bottom: true });
    g.at(-0.25, 0, 11.4, 0, (q) => { glassWall(q, -8.6, -1.4, 4, 6.5, 1.8, K); glassWall(q, 1, 8.4, 4, 6.5, 1.8, K); });
    g.at(-0.25, 0, 0.2, Math.PI, (q) => { glassWall(q, -8.6, 8.6, 4, 6.5, 2.1, K); balcony(q, 0, 3.55, 16, 2.4, W); });
    flatRoof(g, -0.25, 5.8, 18.5, 11.2, 7, { plant: 0, solar: true, parapet: 0.3, trim: W }); flatRoof(g, 0, 6, 24, 10, 3.5, { plant: 0, parapet: 0.25, trim: W, green: true });
    sides(g, 0, 6, 24, 10, (q, L, i) => {
      if (i === 0) { door(q, 3, 1.5, 2.6, { color: "#C27B3A", frame: K }); glassWall(q, -10.8, 0.4, 0.3, 3, 2.2, K); glassWall(q, 5.4, 11, 0.3, 3, 1.8, K); }
      else glassWall(q, -L / 2 + 0.8, L / 2 - 0.8, 0.2, 3.1, 2.3, K);
    });
    walls(g, -14.5, 3, 7, 14, 3.6, M.WOOD, "#8A6242"); flatRoof(g, -14.5, 3, 7, 14, 3.6, { plant: 0, green: true, trim: W, parapet: 0.3 });
    g.at(-14.5, 0, 10, 0, (q) => { q.use(M.SHEET, "#363B41"); [-1.7, 1.7].forEach((x) => q.quad([x - 1.5, 0.02, 0.05], [x + 1.5, 0.02, 0.05], [x + 1.5, 2.6, 0.05], [x - 1.5, 2.6, 0.05])); });
    g.at(-14.5, 0, -4, Math.PI, (q) => glassWall(q, -3, 3, 0.2, 3, 1.5, K));
  },
  estate(g, out) {
    const S = "#DDD5C2", R = "#4B4F55";
    const wing = (x, z, w, d) => { walls(g, x, z, w, d, 9.6, M.STONE, S); sides(g, x, z, w, d, (q, L, i) => windows(q, L, 2, { gap: 3.3, fh: 4.4, w: 1.35, h: 2.3, sillY: 1.1, skip: (f, k, n) => i === 0 && w > 20 && f === 0 && Math.abs(k - (n - 1) / 2) < 1.1 })); };
    wing(0, -1, 34, 12); wing(-13.4, 7.4, 8, 5); wing(13.4, 7.4, 8, 5);
    pitched(g, 0, -1, 34, 12, 9.6, 3.4, { color: R, hip: true, chimney: 0.3 }); pitched(g, 0, -1, 8, 12.05, 9.6, 3.2, { color: R, hip: false, wallMat: M.STONE, wall: S });
    [-13.4, 13.4].forEach((x) => g.at(x, 0, 7.4, 0, (q) => { q.use(M.STONE, "#CFC7B3"); q.box(-4.3, 9.4, -2.6, 4.3, 9.9, 2.8); pitched(q, 0, -0.6, 8, 6, 9.8, 2.4, { color: R, hip: true }); }));
    g.use(M.STONE, "#CFC7B3"); g.box(-17.3, 4.5, -7.3, 17.3, 4.75, 5.12);
    g.at(0, 0, 5, 0, (q) => { q.use(M.STONE, "#E8E1D0"); [-3.6, -1.5, 1.5, 3.6].forEach((x) => { q.cyl(x, 0.75, 0, 7.6, 0.34, 0.29, 12); q.block(x, 7.6, 0.75, 0.9, 0.3, 0.9); }); q.box(-4.6, 7.9, 0, 4.6, 8.8, 1.3, { bottom: true }); q.slab([[-4.8, 8.8, 1.3], [4.8, 8.8, 1.3], [0, 11, 1.3]], [0, 0, -1.4]); door(q, 0, 2, 3.2, { color: "#1F3B2C" }); });
    g.at(0, 0, -7, Math.PI, (q) => { q.use(M.STONE, "#D8D0BE"); q.box(-9, 0, 0, 9, 0.16, 3.4); });
    // The gatehouse, and the gates
    walls(g, 9.4, 22, 4.4, 4, 3.6, M.STONE, S); pitched(g, 9.4, 22, 4.4, 4, 3.6, 1.8, { color: R, hip: true }); g.at(9.4, 0, 24, 0, (q) => door(q, 0, 1, 2.1, { color: "#1F3B2C" })); g.at(9.4, 0, 20, Math.PI, (q) => win(q, 0, 1, 1.2, 1.2)); g.at(7.2, 0, 22, -Math.PI / 2, (q) => win(q, 0, 1, 1.2, 1.2));
    [-3.9, 3.9].forEach((x) => { g.use(M.STONE, "#CFC7B3"); g.block(x, 0, 25.2, 0.9, 3, 0.9); g.ball(x, 3.35, 25.2, 0.35, 0.35, 0.35, 10, 7); });
    [-1, 1].forEach((k) => g.at(k * 3.4, 0, 25, k * 1.25, (q) => { q.use(M.STEEL, "#1B1E22"); for (let i = 0; i < 9; i++) q.bar([-k * i * 0.36, 0.1, 0], [-k * i * 0.36, 2.1 + i * 0.06, 0], 0.025, 4); q.bar([0, 0.3, 0], [-k * 2.9, 0.3, 0], 0.03, 4); q.bar([0, 1.9, 0], [-k * 2.9, 1.9, 0], 0.03, 4); }));
    void out;
  },
};

/** His plot: the ground, the house, walls, trees, water. */
export function homePart(out, home) {
  const g = out.solid, s = siteOf(home), grand = home === "villa" || home === "estate";
  g.at(PLOT_AT.x, 0, PLOT_AT.z, Math.PI, () => {
    const lawn = (x0, z0, x1, z1, c = "#557038", y = 0.012) => { g.use(M.TURF, c); g.floor(x0, z0, x1, z1, y); };
    lawn(-32.6, -28.8, 32.6, 25.6, grand ? "#5A7A3A" : "#506B36");
    const pv = home === "estate" ? [M.GRAVEL, "#CDBF9F"] : home === "villa" ? [M.PAVE, "#BDB9AF"] : home === "town" ? [M.STONE, "#A9A294"] : [M.TARMAC, "#5B5E62"];
    // The drive: under the bays and out to the street; a path to the door
    g.use(...pv);
    const xs = s.bays.map((b) => b[0]), zs = s.bays.map((b) => b[1]), groups = home === "pent" || home === "estate" ? [xs.filter((x) => x < 0), xs.filter((x) => x > 0)] : [xs];
    groups.forEach((q) => g.floor(Math.min(...q) - 1.9, Math.min(...zs) - 3, Math.max(...q) + 1.9, 26, 0.024));
    if (home === "estate") { g.floor(-32, 6.5, 32, 21, 0.022); g.floor(-3.4, 20, 3.4, 26, 0.022); g.floor(-9.3, 5, 9.3, 8, 0.022); }
    g.floor(s.door[0] - 1.1, s.door[1], s.door[0] + 1.1, 26, 0.03);
    if (home === "flat" || home === "pent") { g.use(M.PAINT, "#E4E6E2"); s.bays.forEach(([x, z]) => [-1.8, 1.8].forEach((d) => g.floor(x + d - 0.05, z - 2.6, x + d + 0.05, z + 2.6, 0.034))); }
    (HOME[home] || HOME.digs)(g, out);
    s.walls.forEach(([x0, z0, x1, z1, h], i) => (home === "digs" ? hedge(g, x0, z0, x1, z1, h, 0.5) : home === "villa" ? hedge(g, x0, z0, x1, z1, h, 0.9, "#466230") : fence(g, [[x0, z0], [x1, z1]], h - 0.1, { kind: "wall", mat: home === "estate" ? M.STONE : M.BRICK, color: home === "estate" ? "#CFC7B3" : "#7F3F33" }), i));
    if (home === "digs") s.more.forEach(([x, z, w, d, h]) => { g.use(M.WOOD, "#8D6B4A"); g.block(x, 0, z, w, h - 0.2, d); g.use(M.SHEET, "#5B6268"); g.block(x, h - 0.2, z, w + 0.3, 0.12, d + 0.3); });
    s.trees.forEach(([x, z, h, k]) => tree(out, x, z, h, k));
    if (s.pool) {
      const [x, z, w, d] = s.pool;
      g.use(M.STONE, "#DAD5C8"); g.floor(x - w / 2 - 2.6, z - d / 2 - 2, x + w / 2 + 2.6, z + d / 2 + 2, 0.02);
      g.use(M.PAINT, "#EDF2F2"); g.box(x - w / 2 - 0.3, 0, z - d / 2 - 0.3, x + w / 2 + 0.3, 0.1, z + d / 2 + 0.3); g.use(M.WATER, "#2E96AE"); g.floor(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0.12);
      for (let i = 0; i < 3; i++) { const X = x - w / 2 + 2 + i * 2.4, Z = z - d / 2 - 1.2; g.use(M.FABRIC, "#F2F2EE"); g.box(X - 0.35, 0.28, Z - 0.5, X + 0.35, 0.36, Z + 0.9, { bottom: true }); g.quad([X - 0.35, 0.36, Z - 0.5], [X + 0.35, 0.36, Z - 0.5], [X + 0.35, 0.85, Z - 0.95], [X - 0.35, 0.85, Z - 0.95]); }
      [-1, 1].forEach((k) => lampPost(out, x + k * (w / 2 + 1.6), z - d / 2 - 1.4, 2.4));
    }
    if (s.pitch) miniPitch(g, ...s.pitch, { goal: 2.6, margin: 0.8, bands: 6 });
    if (s.pad) { const [x, z, r] = s.pad; g.use(M.CONCRETE, "#8C8F92"); g.cyl(x, z, 0, 0.12, r, r, 28); g.use(M.PAINT, "#F2F2EE"); for (let i = 0; i < 28; i++) { const a = i * 0.2244, b = a + 0.2244, q = (t, R) => [x + Math.cos(t) * R, z + Math.sin(t) * R]; g.plate([q(a, r - 0.9), q(b, r - 0.9), q(b, r - 0.6), q(a, r - 0.6)], 0.14); } g.floor(x - 1.7, z - 2.2, x - 1.1, z + 2.2, 0.14); g.floor(x + 1.1, z - 2.2, x + 1.7, z + 2.2, 0.14); g.floor(x - 1.1, z - 0.3, x + 1.1, z + 0.3, 0.14); }
    if (s.garden) { const [x, z] = s.garden.seat; g.use(M.PAVE, "#B9B2A2"); if (home === "town") g.floor(-12, -4.8, 7.6, 4.3, 0.026); else g.floor(x - 2.4, z - 2, x + 2.4, z + 2, 0.028); }
    [[-1, 1], [1, 1]].forEach(([k]) => (home === "digs" ? null : lampPost(out, s.door[0] + k * 2, s.door[1] + (home === "estate" ? 9 : 3.4), 2.6)));
  });
}

/** Big things he owns that live outside: the boat, the horse, the plane passing over. */
export function toysPart(out, goods) {
  const g = out.solid;
  if (goods.includes("yacht")) g.at(98.5, -0.5, 82, 0, (q) => {
    const L = 11, hull = (t, a) => { const w = 2.6 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + (1 - t) * 0.95) * 0.5 + 0.2), 0.7) * (t > 0.5 ? Math.sqrt(Math.max(0.0001, 1 - ((t - 0.5) / 0.5) ** 2.2)) : 1); return [Math.cos(a) * w, 1.9 + t * 0.7 - Math.sin(a) * 2.4, (t - 0.5) * 2 * L]; };
    q.use(M.STEEL, "#F4F5F3"); q.sheet(10, 14, (s, t) => hull(t, s * Math.PI));
    q.use(M.WOOD, "#B98C5E"); q.sheet(2, 14, (s, t) => { const a = hull(t, 0); return [a[0] * (1 - s * 2), a[1] - 0.05, a[2]]; });
    q.use(M.PAINT, "#1E2A44"); q.sheet(1, 14, (s, t) => { const a = hull(t, 0.25 + s * 0.12); return [a[0] * 1.01, a[1], a[2]]; }); q.sheet(1, 14, (s, t) => { const a = hull(t, Math.PI - 0.25 - s * 0.12); return [a[0] * 1.01, a[1], a[2]]; });
    [[2, 2.2, -8, 4, 1.7], [1.7, 4, -6.5, 1.6, 1.6]].forEach(([w, y, z0, z1, h]) => { q.use(M.WINDOW, "#27323C"); q.box(-w, y, z0, w, y + h, z1); q.use(M.STEEL, "#F4F5F3"); q.box(-w - 0.2, y + h, z0 - 0.8, w + 0.2, y + h + 0.18, z1 + 0.5, { bottom: true }); q.box(-w - 0.03, y, z0 - 0.03, w + 0.03, y + 0.4, z1 + 0.03); });
    q.bar([0, 5.8, -3], [0, 8.4, -4], 0.06, 5);
  });
  if (goods.includes("horse")) g.at((PADDOCK.x0 + PADDOCK.x1) / 2, 0, 50, 0.7, (q) => {
    const C = "#6B3F26"; q.use(M.PAINT, C); q.ball(0, 1.25, 0, 0.32, 0.36, 0.8, 12, 8); q.bar([0, 1.4, 0.6], [0, 2.05, 1.05], 0.2, 8, 0.12); q.ball(0, 2.1, 1.22, 0.12, 0.14, 0.34, 8, 6);
    [[-0.17, 0.5], [0.17, 0.55], [-0.17, -0.5], [0.17, -0.55]].forEach(([x, z]) => { q.use(M.PAINT, C); q.bar([x, 1.15, z], [x, 0.55, z + 0.03], 0.1, 7, 0.06); q.bar([x, 0.55, z + 0.03], [x, 0.08, z], 0.055, 6); q.use(M.PAINT, "#1B1410"); q.cyl(x, z, 0, 0.1, 0.075, 0.06, 7); });
    q.use(M.PAINT, "#1B1410"); q.bar([0, 1.4, -0.75], [0, 0.6, -0.98], 0.09, 6, 0.03); q.bar([0, 1.62, 0.55], [0, 2.24, 1.0], 0.07, 5, 0.05); [-0.06, 0.06].forEach((x) => q.bar([x, 2.2, 1.05], [x, 2.36, 1.03], 0.035, 4, 0.005));
    q.use(M.STEEL, "#9AA2A8"); q.box(2.4, 0, -0.4, 4, 0.5, 0.3, { bottom: true });
  });
  if (goods.includes("jet")) g.at(-150, 88, -120, 1.1, (q) => { q.use(M.STEEL, "#F4F5F3"); q.sheet(10, 10, (s, t) => { const a = -s * 6.2832, r = 1.1 * Math.pow(Math.sin(Math.PI * lerp(0.06, 0.96, t)), 0.5); return [Math.cos(a) * r, Math.sin(a) * r, lerp(-8, 8, t)]; }, { close: true }); q.slab([[0, -0.3, 2], [8.5, 0.2, -2.6], [8.5, 0.2, -3.6], [0, -0.3, -1.4]], [0, 0.12, 0]); q.slab([[0, -0.3, 2], [-8.5, 0.2, -2.6], [-8.5, 0.2, -3.6], [0, -0.3, -1.4]], [0, 0.12, 0]); q.slab([[-0.06, 0.8, -5], [-0.06, 3.6, -7.6], [-0.06, 3.6, -8.6], [-0.06, 0.6, -7.6]], [0.12, 0, 0]); q.slab([[0, 3.5, -7.4], [3, 3.6, -8.4], [3, 3.6, -9], [-3, 3.6, -9], [-3, 3.6, -8.4]], [0, 0.08, 0], { convex: true }); q.use(M.STEEL, "#C22A2F"); [-1.6, 1.6].forEach((x) => q.bar([x, 0.5, -3.4], [x, 0.5, -6], 0.55, 10)); });
  void rnd; void tone;
}
/** The cat and the dog: at the door, or indoors. */
export function petModel(g, kind) {
  const dog = kind === "dog", C = dog ? "#D3A35C" : "#59554F", k = dog ? 1 : 0.52;
  g.at(0, 0, 0, 0, (q) => {
    q.use(M.PAINT, C); q.ball(0, 0.42, 0, 0.13, 0.15, 0.32, 10, 7); q.bar([0, 0.5, 0.24], [0, 0.7, 0.38], 0.09, 7, 0.07); q.ball(0, 0.76, 0.42, 0.1, 0.1, 0.12, 9, 7); if (dog) q.ball(0, 0.73, 0.55, 0.05, 0.045, 0.08, 7, 5);
    [[-0.08, 0.2], [0.08, 0.2], [-0.08, -0.2], [0.08, -0.2]].forEach(([x, z]) => q.bar([x, 0.36, z], [x, 0.02, z + 0.01], 0.045, 6, 0.035));
    q.bar([0, 0.5, -0.28], [0, dog ? 0.72 : 0.95, dog ? -0.52 : -0.4], 0.04, 6, 0.02);
    q.use(M.PAINT, tone(C, 0.7)); [-1, 1].forEach((s) => (dog ? q.ball(s * 0.1, 0.74, 0.4, 0.025, 0.09, 0.05, 6, 5) : q.bar([s * 0.06, 0.82, 0.42], [s * 0.07, 0.93, 0.42], 0.035, 4, 0.004)));
    q.use(M.PAINT, "#15110F"); q.ball(0, dog ? 0.745 : 0.75, dog ? 0.63 : 0.54, 0.02, 0.016, 0.014, 5, 4); [-1, 1].forEach((s) => q.ball(s * 0.045, 0.79, 0.52, 0.014, 0.016, 0.01, 5, 4));
  }, k);
}
