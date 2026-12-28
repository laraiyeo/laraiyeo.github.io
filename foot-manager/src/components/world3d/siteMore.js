/**
 * siteMore.js — the second half of the catalogue: places to eat, travel, train,
 * live and work round the ground. Same rules as site.js: 70 × 70 m, front +z.
 */
import { M } from "./materials";
import { rnd, tone } from "./geo";
import { putText } from "./glyphs";
import { shield } from "./facade";
import {
  FLOOR as F, awning, bench, bin, car, door, fence, festoon, flagpole, flatRoof, floodPole, hedge, lampPost, lerp, miniPitch, parasol, pick, pitched, planter, sides, sign, through, tree, walls, win, windows,
} from "./kit";
import { R, second, paved, lawn, tarmac, bays, block, forecourt, greenEdge, bricks, shirt, picnic, banner } from "./siteKit";

const TAU = Math.PI * 2;
const ring = (g, cx, cz, r0, r1, y, n = 32) => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
    g.plate([[cx + Math.cos(a) * r0, cz + Math.sin(a) * r0], [cx + Math.cos(b) * r0, cz + Math.sin(b) * r0], [cx + Math.cos(b) * r1, cz + Math.sin(b) * r1], [cx + Math.cos(a) * r1, cz + Math.sin(a) * r1]], y);
  }
};
const disc = (g, cx, cz, rx, rz, y, n = 28) => g.plate(Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * TAU) * rx, cz + Math.sin((i / n) * TAU) * rz]), y);
/** Water in a stone rim, any oval. */
const pool = (g, cx, cz, rx, rz, h = 0.35, stone = "#CFC5B0") => {
  g.use(M.STONE, stone);
  g.sheet(32, 1, (s, t) => { const a = -s * TAU; return [cx + Math.cos(a) * (rx + 0.45), t * h, cz + Math.sin(a) * (rz + 0.45)]; }, { close: true });
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU, b = ((i + 1) / 32) * TAU;
    g.plate([[cx + Math.cos(a) * rx, cz + Math.sin(a) * rz], [cx + Math.cos(b) * rx, cz + Math.sin(b) * rz], [cx + Math.cos(b) * (rx + 0.45), cz + Math.sin(b) * (rz + 0.45)], [cx + Math.cos(a) * (rx + 0.45), cz + Math.sin(a) * (rz + 0.45)]], h);
  }
  g.use(M.WATER, "#2C6272");
  disc(g, cx, cz, rx, rz, h - 0.08, 32);
};
/** A path through grass along a line of points, w wide. */
const path = (g, pts, w = 2, y = 0.14, c = "#BDB4A2") => {
  g.use(M.GRAVEL, c);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / L) * (w / 2), nz = ((bx - ax) / L) * (w / 2);
    g.plate([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]], y);
    disc(g, bx, bz, w / 2, w / 2, y, 10);
  }
};
const grass = (g, c = "#4A6132") => {
  g.use(M.TURF, c);
  g.floor(-R - 1.5, -R - 1.5, R + 1.5, R + 1.5, 0.05);
};
const flowers = (g, x, z, w, d, seed = 1) => {
  g.use(M.SOIL, "#4A3A2C");
  g.box(x - w / 2, 0, z - d / 2, x + w / 2, 0.22, z + d / 2);
  const n = Math.min(26, Math.max(4, Math.round(w * d * 1.1)));
  for (let i = 0; i < n; i++) {
    const px = x + (rnd(i, seed, 1) - 0.5) * (w - 0.5), pz = z + (rnd(i, seed, 2) - 0.5) * (d - 0.5);
    g.use(M.LEAF, "#4F6E35");
    g.ball(px, 0.32, pz, 0.36, 0.24, 0.36, 6, 4, 0.4, i);
    g.use(M.PAINT, pick(["#D9435A", "#F0C843", "#F1EEF6", "#B15BC4", "#E98B3A"], rnd(i, seed, 3)));
    g.ball(px + 0.1, 0.56, pz, 0.15, 0.12, 0.15, 5, 3);
    g.ball(px - 0.16, 0.5, pz + 0.12, 0.12, 0.1, 0.12, 5, 3);
  }
};
const bike = (g, x, z, yaw, c) => g.at(x, 0.02, z, yaw, (q) => {
  q.use(M.PAINT, "#17191C");
  [-0.52, 0.52].forEach((u) => q.pipe(Array.from({ length: 9 }, (_, i) => [0, 0.34 + Math.sin((i / 8) * TAU) * 0.32, u + Math.cos((i / 8) * TAU) * 0.32]), 0.022, 3));
  q.use(M.STEEL, c);
  q.pipe([[0, 0.34, -0.52], [0, 0.78, -0.22], [0, 0.8, 0.36], [0, 0.34, 0.52]], 0.028, 3);
  q.pipe([[0, 0.78, -0.22], [0, 0.32, 0], [0, 0.8, 0.36]], 0.028, 3);
  q.use(M.PAINT, "#17191C");
  q.box(-0.08, 0.86, -0.4, 0.08, 0.92, -0.14);
  q.bar([-0.24, 0.96, 0.36], [0.24, 0.96, 0.36], 0.025, 3);
});
/** Rows of solar panels tilted to the front. */
const solarRow = (g, x0, x1, z) => {
  const n = Math.round((x1 - x0) / 3.2);
  for (let i = 0; i < n; i++) {
    const a = x0 + (i * (x1 - x0)) / n, b = x0 + ((i + 1) * (x1 - x0)) / n - 0.12;
    g.use(M.CUSHION, "#1C2C48");
    g.quad([a, 0.7, z + 1.1], [b, 0.7, z + 1.1], [b, 2.1, z - 1.1], [a, 2.1, z - 1.1]);
    g.use(M.STEEL, "#B7BEC4");
    g.quad([b, 0.66, z + 1.1], [a, 0.66, z + 1.1], [a, 2.06, z - 1.1], [b, 2.06, z - 1.1]);
    g.bar([a + 0.1, 0, z + 0.8], [a + 0.1, 0.9, z + 0.8], 0.05, 4);
    g.bar([a + 0.1, 0, z - 0.8], [a + 0.1, 1.9, z - 0.8], 0.05, 4);
  }
};
const lounger = (g, x, z, c) => {
  g.use(M.FABRIC, c);
  g.quad([x - 0.35, 0.4, z + 1], [x + 0.35, 0.4, z + 1], [x + 0.35, 0.4, z - 0.4], [x - 0.35, 0.4, z - 0.4]);
  g.quad([x - 0.35, 0.4, z - 0.4], [x + 0.35, 0.4, z - 0.4], [x + 0.35, 1, z - 1], [x - 0.35, 1, z - 1]);
  g.use(M.WOOD, "#A67B52");
  [-0.3, 0.3].forEach((s) => g.box(x + s - 0.04, 0, z - 0.4, x + s + 0.04, 0.38, z + 0.9));
};
/** A half-round roof over a hall w along x and d deep. */
const barrel = (g, cx, cz, w, d, y, rise, mat, color, end) => {
  g.use(mat, color);
  g.sheet(2, 14, (s, t) => { const a = t * Math.PI; return [cx + lerp(-w / 2 - 0.5, w / 2 + 0.5, s), y + Math.sin(a) * rise, cz + Math.cos(a) * (d / 2 + 0.4)]; });
  [-1, 1].forEach((k) => {
    g.use(end.mat, end.color);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI, X = cx + (k * w) / 2;
      const p = [X, y + Math.sin(a) * rise, cz + Math.cos(a) * (d / 2)], q = [X, y + Math.sin(b) * rise, cz + Math.cos(b) * (d / 2)], p0 = [X, y, p[2]], q0 = [X, y, q[2]];
      if (k > 0) g.quad(p0, q0, q, p); else g.quad(q0, p0, p, q);
    }
  });
};

export const MORE = {
  restaurant(out, lv, o) {
    const g = out.solid;
    paved(g, "#9A8F80");
    const w = 22 + lv * 4, h = 4.4;
    walls(g, 0, -12, w, 15, h, M.WOOD, "#7A5638");
    sides(g, 0, -12, w, 15, (q, L, i) => {
      if (i === 2) return windows(q, L, 1, { gap: 4 });
      q.use(M.GLAZE, "#6A5C4A");
      q.quad([-L / 2 + 0.6, 0.35, 0.06], [L / 2 - 0.6, 0.35, 0.06], [L / 2 - 0.6, h - 0.9, 0.06], [-L / 2 + 0.6, h - 0.9, 0.06], { v0: 0.4 });
      if (i === 0) { door(q, 0, 2.4, 2.7, { glass: true }); awning(q, -L / 2 + 0.4, -2.2, 3.4, 2.2, o.home[0], "#F4F1EA"); awning(q, 2.2, L / 2 - 0.4, 3.4, 2.2, o.home[0], "#F4F1EA"); }
    });
    const deck = lv >= 3;
    flatRoof(g, 0, -12, w, 15, h, { trim: "#3B2C20", green: !deck, color: "#A98A66", plant: 1 });
    if (deck) g.at(0, h + 0.1, 0, 0, (q) => {
      fence(q, [[-w / 2 + 1, -5.4], [w / 2 - 1, -5.4], [w / 2 - 1, -18], [-w / 2 + 1, -18], [-w / 2 + 1, -5.4]], 1.1, { color: "#2C3238" });
      for (let i = 0; i < 4 + lv; i++) parasol(q, -w / 2 + 4 + (i * (w - 8)) / (3 + lv), i % 2 ? -8.4 : -14, "#F4F1EA", o.home[0]);
    });
    g.at(0, 0, -4.4, 0, (q) => sign(q, "CLUB RESTAURANT", 0, h + 0.75, 0.8, 18, { bg: "#2A211A", color: "#F2D9A0", exact: true, z: 0.1 }));
    // Tables outside under strings of lights, a herb garden and a kitchen block
    for (let i = 0; i < 6 + lv * 2; i++) parasol(g, -24 + (i % 7) * 8, 5 + Math.floor(i / 7) * 7, i % 2 ? "#F4F1EA" : o.home[0], i % 2 ? o.home[0] : "#F4F1EA");
    [1.5, 9, 16.5].forEach((z) => festoon(out, [-27, z], [27, z], 4.6));
    walls(g, -w / 2 - 4, -14, 8, 9, 3.3, M.BRICK, bricks[1]); flatRoof(g, -w / 2 - 4, -14, 8, 9, 3.3, { plant: 2 });
    for (let i = 0; i < 4; i++) flowers(g, 21 + (i % 2) * 5, -24 + Math.floor(i / 2) * 5, 3.6, 3, i + 3);
    [-22, -8, 8, 22].forEach((x) => planter(out, x, 24, 4.6, 1.7, { tree: 5 }));
    lampPost(out, -29, 22); lampPost(out, 29, 22); greenEdge(out, "b");
  },

  cafe(out, lv, o) {
    const g = out.solid;
    paved(g, "#A39A8C");
    // A round glass pavilion under a wide roof
    const r = 7 + lv * 1.3;
    g.use(M.GLAZE, "#6B5F50"); g.cyl(-6, -9, 0.3, 3.6, r, r, 24, { top: false });
    g.use(M.CONCRETE, "#CFCBC2"); g.cyl(-6, -9, 0, 0.32, r + 0.5, r + 0.5, 24);
    g.use(M.WOOD, "#B98B5C"); g.cyl(-6, -9, 3.6, 4.1, r + 2.4, r + 2.4, 28, { top: false });
    g.use(M.SHEET, "#4E5A52"); g.cyl(-6, -9, 4.1, 6.4, r + 2.5, 0.8, 28);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; g.use(M.WOOD, "#8A6242"); g.bar([-6 + Math.cos(a) * (r + 1.9), 0, -9 + Math.sin(a) * (r + 1.9)], [-6 + Math.cos(a) * (r + 1.9), 3.7, -9 + Math.sin(a) * (r + 1.9)], 0.12, 6); }
    g.at(-6, 0, -9 + r + 0.05, 0, (q) => door(q, 0, 2, 2.6, { glass: true }));
    g.at(-6, 0, -9 + r + 2.4, 0, (q) => sign(q, "COFFEE", 0, 4.05, 0.62, 8, { bg: "#3C2A20", color: "#F4E7CE", exact: true }));
    // The cup on the roof
    g.use(M.PAINT, "#F6F2E9"); g.cyl(-6, -9, 6.4, 8.8, 1.2, 1.7, 20); g.use(M.SOIL, "#4B2F20"); disc(g, -6, -9, 1.5, 1.5, 8.83, 20);
    g.use(M.PAINT, "#F6F2E9"); g.pipe(Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (i / 8) * Math.PI; return [-6 + 1.4 + Math.cos(a) * 0.85, 7.7 + Math.sin(a) * 0.75, -9]; }), 0.15, 6);
    g.use(M.PAINT, o.home[0]); g.cyl(-6, -9, 7.3, 7.8, 1.48, 1.57, 20, { top: false });
    // Bakery next door, then a book nook
    if (lv >= 2) {
      walls(g, 17, -11, 15, 11, 3.6, M.BRICK, bricks[2]);
      sides(g, 17, -11, 15, 11, (q, L, i) => { if (i) return windows(q, L, 1); door(q, 0, 1.6, 2.4, { glass: true }); [-4.6, 4.6].forEach((x) => { q.use(M.GLAZE, "#6A5C4A"); q.quad([x - 2.4, 0.6, 0.06], [x + 2.4, 0.6, 0.06], [x + 2.4, 2.7, 0.06], [x - 2.4, 2.7, 0.06], { v0: 0.6 }); }); awning(q, -7, 7, 3.2, 1.8, "#E0A458", "#F6F2E9"); });
      pitched(g, 17, -11, 15, 11, 3.6, 3, { color: "#5C4A42", wallMat: M.BRICK, wall: bricks[2], chimney: 0.3 });
      g.at(17, 0, -5.4, 0, (q) => sign(q, "BAKERY", 0, 4.1, 0.5, 6, { bg: "#7A4A2A", exact: true }));
    }
    for (let i = 0; i < 8 + lv * 2; i++) parasol(g, -24 + (i % 8) * 6.8, 7 + Math.floor(i / 8) * 7, "#F6F2E9", i % 3 ? "#C9905A" : o.home[0]);
    if (lv >= 3) { lawn(g, -27, 20, 27, 29); for (let i = 0; i < 5; i++) picnic(g, -20 + i * 10, 24.5); }
    [-26, 26].forEach((x) => { tree(out, x, 14, 8); lampPost(out, x, 4); }); bin(g, 6, 3); greenEdge(out, "b", 8);
  },

  transitStop(out, lv, o) {
    const g = out.solid;
    paved(g, "#8E8D89");
    tarmac(g, -R - 1.5, -6, R + 1.5, 1.5); tarmac(g, -R - 1.5, 11, R + 1.5, 18.5);
    g.use(M.PAINT, "#EDEDE6"); for (let i = 0; i < 16; i++) [-2.25, 14.75].forEach((z) => g.floor(-R + i * 4, z - 0.07, -R + i * 4 + 2, z + 0.07, 0.11));
    g.use(M.PAINT, "#E8C53A"); [-5.9, 1.3, 11.1, 18.3].forEach((z) => g.floor(-R, z, R, z + 0.12, 0.12));
    const stop = (x, z, L) => g.at(x, 0, z, 0, (q) => {
      q.use(M.CONCRETE, "#BDBCB6"); q.box(-L / 2 - 1, 0, -1.6, L / 2 + 1, 0.2, 1.7);
      q.use(M.STEEL, "#3A434B"); q.box(-L / 2, 2.7, -1.5, L / 2, 2.85, 1.5, { bottom: true });
      for (let i = 0; i <= Math.round(L / 3); i++) q.bar([-L / 2 + 0.2 + (i * (L - 0.4)) / Math.round(L / 3), 0.2, -1.3], [-L / 2 + 0.2 + (i * (L - 0.4)) / Math.round(L / 3), 2.7, -1.3], 0.06, 5);
      through(q, (c) => c.use(M.CLEAR, "#BCD3DE", 0.3).quad([-L / 2, 0.4, -1.3], [L / 2, 0.4, -1.3], [L / 2, 2.6, -1.3], [-L / 2, 2.6, -1.3]));
      q.use(M.WOOD, "#A67B52"); q.box(-L / 2 + 0.8, 0.62, -1.1, L / 2 - 0.8, 0.7, -0.6);
      q.use(M.PAINT, o.home[0]); q.box(-L / 2, 2.85, 1.3, L / 2, 3.15, 1.52);
      q.use(M.GLOW, "#FFF1CE", 0.8); q.box(-L / 2 + 0.6, 2.62, -0.1, L / 2 - 0.6, 2.69, 0.1, { bottom: true });
    });
    const n = 1 + lv;
    for (let i = 0; i < n; i++) stop(-20 + (i * 40) / Math.max(1, n - 1), 4.2, 9);
    [-14, 12].forEach((x) => stop(x, 8.2, 11));
    const paint = [o.home[0], "#F2F2EE", "#2F6FAE", "#3F8F5B"];
    for (let i = 0; i < Math.min(4, lv + 1); i++) car(g, -21 + (i % 3) * 16, i < 3 ? -2.3 + (i % 2 ? 0 : 0.4) : 14.6, Math.PI / 2, paint[i], 3, 0.08);
    g.at(24, 0, 8, 0, (q) => { q.use(M.STEEL, "#2C3238"); q.bar([0, 0, 0], [0, 5.4, 0], 0.1, 6); sign(q, "BUS", 0, 5, 0.6, 3, { bg: o.home[0], exact: true }); });
    if (lv >= 2) {
      const h = block(g, 0, -20, 34, 11, lv >= 3 ? 2 : 1, { glass: [0], color: "#DADCD9", trim: "#3A434B", fh: 4.4, canopy: o.home[0], solar: true });
      g.at(0, 0, -14.4, 0, (q) => sign(q, "STADIUM STATION", 0, h + 0.7, 0.85, 20, { bg: o.home[0], color: second(o), exact: true }));
    } else [-20, -7, 7, 20].forEach((x, i) => tree(out, x, -18, 9, i % 2));
    if (lv >= 3) {
      // Tram lines along the front, a tram and its wires
      g.use(M.STEEL, "#6C747A"); [22, 23.45, 26, 27.45].forEach((z) => g.box(-R - 1.5, 0, z - 0.05, R + 1.5, 0.13, z + 0.05));
      for (let k = 0; k < 3; k++) g.at(-11 + k * 10.6, 0.15, 22.7, 0, (q) => {
        q.use(M.STEEL, o.home[0]); q.box(-5.1, 0.35, -1.25, 5.1, 1.5, 1.25); q.use(M.STEEL, "#F2F3F2"); q.box(-5.1, 2.9, -1.25, 5.1, 3.4, 1.25); q.use(M.GLAZE, "#3C4A56"); q.box(-5.05, 1.5, -1.22, 5.05, 2.9, 1.22, { top: false }); q.use(M.PAINT, "#2C3238"); q.box(-3, 3.4, -0.7, 3, 3.75, 0.7);
      });
      [-26, 0, 26].forEach((x) => { g.use(M.STEEL, "#3A434B"); g.bar([x, 0, 24.7], [x, 6.4, 24.7], 0.13, 6); g.bar([x, 6, 22.4], [x, 6, 27], 0.05, 4); });
      g.use(M.STEEL, "#22262A"); [22.7, 26.7].forEach((z) => g.bar([-R - 1, 5.8, z], [R + 1, 5.8, z], 0.025, 3));
    } else { planter(out, -18, 25, 6, 2, { tree: 6 }); planter(out, 18, 25, 6, 2, { tree: 6 }); bench(g, 0, 25, Math.PI); }
    lampPost(out, -28, 8.6); lampPost(out, 28, 5);
  },

  cyclePark(out, lv, o) {
    const g = out.solid;
    paved(g, "#96948D");
    g.use(M.PAINT, "#8F3B32"); g.floor(-R - 1.5, 21, R + 1.5, 25.4, 0.09); g.floor(-2, -R, 2, 21, 0.09);
    g.use(M.PAINT, "#F0F0EA"); for (let i = 0; i < 12; i++) g.floor(-R + i * 5.4, 23.1, -R + i * 5.4 + 2.6, 23.25, 0.12);
    [-18, 16].forEach((x) => g.at(x, 0.13, 23.2, Math.PI / 2, (q) => bike(q, 0, 0, 0, "#F0F0EA")));
    const rows = lv >= 2 ? 3 : 2;
    for (let r = 0; r < rows; r++) [-1, 1].forEach((s) => {
      const z = -18 + r * 13, x = s * 16.5;
      g.use(M.STEEL, "#D7DBDD");
      for (let k = 0; k <= 4; k++) { const X = x - 12 + k * 6; g.pipe([[X, 0, z - 2.4], [X, 2.4, z - 2.4], [X, 3, z], [X, 2.7, z + 2.6]], 0.07, 5); }
      g.use(M.SHEET, tone(o.home[0], 0.92)); g.sheet(2, 6, (u, v) => [x + lerp(-12.4, 12.4, u), 3.05 - Math.pow(v - 0.45, 2) * 2.4, z + lerp(2.9, -2.8, v)]);
      g.sheet(2, 6, (u, v) => [x + lerp(12.4, -12.4, u), 3.0 - Math.pow(v - 0.45, 2) * 2.4, z + lerp(2.9, -2.8, v)]);
      for (let k = 0; k < 12; k++) {
        const X = x - 11 + k * 2;
        g.use(M.STEEL, "#8B949B"); g.pipe([[X, 0, z - 1], [X, 0.75, z - 1], [X, 0.75, z - 0.3], [X, 0, z - 0.3]], 0.03, 4);
        if (rnd(k, r, s + 5) > 0.3) bike(g, X + 0.22, z - 0.1, rnd(k, r) * 0.2 - 0.1, pick(["#C0392B", "#2F6FAE", "#2E6B4B", "#E0A92A", "#22262A", "#E8EAEA"], rnd(k, r, 3)));
      }
    });
    // Repair shed with a pump and a map
    walls(g, -22, 15.4, 11, 6, 3, M.WOOD, "#9C7A56"); sides(g, -22, 15.4, 11, 6, (q, L, i) => { if (i === 0) { door(q, -2.6, 2.4, 2.3, { color: o.home[0] }); win(q, 2.4, 1, 3, 1.3); sign(q, "CYCLES", 0, 3.45, 0.5, 6, { bg: o.home[0], exact: true }); } }); flatRoof(g, -22, 15.4, 11, 6, 3, { plant: 0, green: true });
    [12, 22].forEach((x) => tree(out, x, 15, 8)); lampPost(out, -4, 18); lampPost(out, 4, 18); bench(g, 17, 18, 0); greenEdge(out, "b");
  },

  gym(out, lv, o) {
    const g = out.solid;
    paved(g);
    const n = lv >= 3 ? 3 : 2, w = 30 + lv * 3;
    const h = block(g, -2, -14, w, 18, n, { color: "#2D343B", trim: "#E8EAEA", glass: [0, 1], tint: "#4A6878", fh: 4, solar: lv >= 2, canopy: o.home[0] });
    g.at(-2, 0, -4.9, 0, (q) => { q.use(M.PAINT, o.home[0]); q.box(-w / 2, h - 1.1, 0, w / 2, h + 1.6, 0.35, { bottom: true }); q.use(M.TEXT, second(o), 1); putText(q, "FITNESS CLUB", [0, h + 0.2, 0.4], [1, 0, 0], [0, 1, 0], 1.25, w * 0.8); });
    // Outdoor rig, tyres and rubber floor
    g.use(M.PAINT, "#3A3F45"); g.floor(-28, 3, -6, 18, 0.1);
    g.use(M.STEEL, o.home[0]); for (let i = 0; i < 5; i++) [6, 9].forEach((z) => g.bar([-26 + i * 4, 0, z], [-26 + i * 4, 3, z], 0.08, 6));
    [6, 9].forEach((z) => g.bar([-26, 3, z], [-10, 3, z], 0.06, 5)); for (let i = 0; i < 9; i++) g.bar([-26 + i * 2, 3, 6], [-26 + i * 2, 3, 9], 0.045, 4);
    for (let i = 0; i < 4; i++) { g.use(M.PAINT, "#17191C"); g.cyl(-25 + i * 4.6, 14.5, 0.1, 0.55, 0.9, 0.9, 14); g.use(M.SOIL, "#3A3F45"); disc(g, -25 + i * 4.6, 14.5, 0.5, 0.5, 0.58, 12); }
    if (lv >= 2) {
      // An open-air pool with loungers
      g.use(M.STONE, "#DDD8CC"); g.floor(-2, 2, 29, 20, 0.1);
      g.use(M.STONE, "#EFEBE0"); g.box(2, 0, 5, 25, 0.35, 15.5); g.use(M.WATER, "#2F93B5"); g.floor(2.5, 5.5, 24.5, 15, 0.37);
      g.use(M.PAINT, "#F0F4F5"); for (let i = 1; i < 4; i++) for (let k = 0; k < 14; k++) g.box(3 + k * 1.55, 0.38, 5.5 + i * 2.37 - 0.05, 3.9 + k * 1.55, 0.44, 5.5 + i * 2.37 + 0.05);
      for (let i = 0; i < 8; i++) lounger(g, 3 + i * 3, 18, i % 2 ? "#F4F1EA" : o.home[0]);
    } else { lawn(g, 0, 3, 28, 18); tree(out, 8, 10, 8); tree(out, 21, 9, 8, 1); }
    if (lv >= 4) { miniPitch(g, 0, 26, 30, 9, { a: "#2F5D8C", b: "#35679A", bands: 4, goal: 2.4, line: 0.08, margin: 0.4 }); fence(g, [[-15, 21.5], [15, 21.5], [15, 30.5], [-15, 30.5], [-15, 21.5]], 3, { kind: "mesh", color: "#2C3238" }); } else bays(g, -26, 26, 29, -1, o, 0.6, lv + 4);
    greenEdge(out, "b");
  },

  sportsHall(out, lv, o) {
    const g = out.solid;
    paved(g);
    const w = 38 + lv * 4, d = 24;
    walls(g, 0, -13, w, d, 6, M.WOOD, "#B28A5E");
    sides(g, 0, -13, w, d, (q, L, i) => { q.use(M.GLAZE, "#5A6B78"); q.quad([-L / 2 + 1, i ? 4 : 0.4, 0.06], [L / 2 - 1, i ? 4 : 0.4, 0.06], [L / 2 - 1, 5.6, 0.06], [-L / 2 + 1, 5.6, 0.06], { v0: 0.4 }); if (i === 0) { q.use(M.WOOD, "#94703F"); for (let k = 0; k < 9; k++) q.box(-L / 2 + 1 + (k * (L - 2)) / 8 - 0.2, 0, 0, -L / 2 + 1 + (k * (L - 2)) / 8 + 0.2, 6, 0.7); door(q, 0, 3, 2.8, { glass: true, canopy: o.home[0] }); } });
    barrel(g, 0, -13, w, d, 6, 5.4, M.SHEET, "#C7CDD1", { mat: M.GLAZE, color: "#5A6B78" });
    g.at(0, 0, -0.3, 0, (q) => sign(q, "SPORTS HALL", 0, 6.5, 0.9, 18, { bg: o.home[0], color: second(o), exact: true, z: 0.1 }));
    // Courts outside
    const court = (x, c, c2) => {
      g.use(M.PAINT, c); g.floor(x - 13, 5, x + 13, 20, 0.1); g.use(M.PAINT, c2); g.floor(x - 13, 10, x - 8, 15, 0.12); g.floor(x + 8, 10, x + 13, 15, 0.12);
      g.use(M.PAINT, "#F4F4EF"); [[x - 13, 5, x + 13, 5.1], [x - 13, 19.9, x + 13, 20], [x - 13, 5, x - 12.9, 20], [x + 12.9, 5, x + 13, 20], [x - 0.05, 5, x + 0.05, 20]].forEach(([a, b, e, f]) => g.floor(a, b, e, f, 0.13)); ring(g, x, 12.5, 1.7, 1.8, 0.13, 20);
      [-1, 1].forEach((s) => { const X = x + s * 13.4; g.use(M.STEEL, "#3A434B"); g.pipe([[X, 0, 12.5], [X, 3.2, 12.5], [X - s * 1.2, 3.4, 12.5]], 0.09, 6); g.use(M.PAINT, "#F4F4EF"); g.box(X - s * 1.2 - 0.04, 2.9, 11.6, X - s * 1.2 + 0.04, 4, 13.4); g.use(M.STEEL, "#E8663D"); g.pipe(Array.from({ length: 9 }, (_, i) => [X - s * 1.55 + Math.cos((i / 8) * TAU) * 0.25, 3.05, 12.5 + Math.sin((i / 8) * TAU) * 0.25]), 0.025, 4); });
    };
    court(lv >= 2 ? -15 : 0, "#2F5D8C", o.home[0]); if (lv >= 2) court(15, "#3F7A52", "#E0A458");
    if (lv >= 3) [[-29.5, 4, 0.7], [29.5, 4, -0.7], [-29.5, 21, 2.4], [29.5, 21, -2.4]].forEach(([x, z, a]) => floodPole(out, x, z, 9, a));
    forecourt(out, o, R - 4, 3); greenEdge(out, "b");
  },

  indoorDome(out, lv, o) {
    const g = out.solid;
    paved(g, "#8E8F8C");
    const w = 56, d = 40, H = 13 + lv, cz = -6;
    g.use(M.CONCRETE, "#B9BAB6"); g.box(-w / 2 - 0.6, 0, cz - d / 2 - 0.6, w / 2 + 0.6, 0.9, cz + d / 2 + 0.6, { top: false });
    // The air dome: a cushioned shell with cables over it
    const dome = (s, t) => { const a = s * TAU, e = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p), k = Math.cos(t * Math.PI * 0.5); return [-e(Math.cos(a), 0.55) * (w / 2) * Math.pow(k, 0.42), 0.9 + Math.pow(Math.sin(t * Math.PI * 0.5), 0.72) * H, cz + e(Math.sin(a), 0.55) * (d / 2) * Math.pow(k, 0.42)]; };
    g.use(M.FABRIC, "#F1F3F2"); g.sheet(48, 14, dome, { close: true });
    g.use(M.STEEL, "#C2C9CD"); for (let i = 0; i < 48; i += 3) g.pipe(Array.from({ length: 9 }, (_, k) => dome(i / 48, (k / 8) * 0.97).map((v, c) => (c === 1 ? v + 0.08 : v))), 0.05, 4);
    g.use(M.PAINT, o.home[0]); g.sheet(48, 1, (s, t) => { const p = dome(s, 0.02 + t * 0.05); return [p[0] * 1.004, p[1], cz + (p[2] - cz) * 1.004]; }, { close: true });
    // The way in
    block(g, 0, 19, 26 + lv * 6, 8, lv >= 3 ? 2 : 1, { glass: [0], color: "#2F3A44", trim: "#E8EAEA", canopy: o.home[0], solar: lv >= 2 });
    g.at(0, 0, 23.1, 0, (q) => sign(q, "INDOOR CENTRE", 0, (lv >= 3 ? 2 : 1) * F + 0.8, 0.85, 20, { bg: o.home[0], color: second(o), exact: true }));
    for (let i = 0; i < lv; i++) { g.use(M.STEEL, "#A9B2B8"); g.box(-27 + i * 4, 0, 16.5, -24 + i * 4, 2.2, 19); g.use(M.PAINT, "#3A434B"); g.cyl(-25.5 + i * 4, 17.75, 2.2, 2.6, 0.8, 0.8, 12); }
    [-27, 27].forEach((x) => { tree(out, x, 27, 8); lampPost(out, x * 0.7, 28); }); [-10, 10].forEach((x) => bench(g, x, 28, Math.PI)); 
  },

  scienceLab(out, lv, o) {
    const g = out.solid;
    paved(g, "#A2A4A4");
    const n = lv >= 3 ? 3 : 2, w = 30 + lv * 2;
    const h = block(g, 5, -11, w, 15, n, { color: "#F2F4F4", trim: "#FFFFFF", glass: [0], fins: "#D9DEE1", tint: "#4F7E8C", solar: true, door: false });
    // A glass drum at the corner with a spiral ramp inside
    const cx = 5 - w / 2, r = 7.5; g.use(M.GLAZE, "#4F8C96"); g.cyl(cx, -7, 0.3, h + 1.6, r, r, 28, { top: false }); g.use(M.PAINT, "#FFFFFF"); for (let f = 0; f <= n; f++) g.cyl(cx, -7, f * F, f * F + 0.35, r + 0.35, r + 0.35, 28); g.cyl(cx, -7, h + 1.6, h + 2, r + 0.5, r + 0.5, 28);
    g.at(cx, 0, -7 + r + 0.1, 0, (q) => door(q, 0, 2.4, 2.6, { glass: true, canopy: o.home[0] }));
    g.at(5, 0, -3.4, 0, (q) => sign(q, "SPORTS SCIENCE", 3, h + 0.75, 0.8, 18, { bg: "#1D7F8C", exact: true, z: 0.1 }));
    // Hydrotherapy pools under a glass lean-to
    g.use(M.STONE, "#E4E6E3"); g.floor(-8, 1, 27, 15, 0.1);
    const pools = Math.min(3, 1 + Math.floor(lv / 2)); for (let i = 0; i < pools; i++) { const x = 0 + i * 9.6; g.use(M.STONE, "#F4F6F4"); g.box(x - 4, 0, 4, x + 4, 0.55, 12); g.use(M.WATER, i % 2 ? "#3C8FB5" : "#2FA0A8"); g.floor(x - 3.6, 4.4, x + 3.6, 11.6, 0.57); }
    g.use(M.STEEL, "#C9CED2"); const px = -4.6, qx = -4.6 + pools * 9.6; for (let i = 0; i <= pools * 2; i++) { const x = lerp(px, qx, i / (pools * 2)); g.pipe([[x, 0, 13.2], [x, 3, 13.2], [x, 4.6, 2]], 0.06, 5); }
    through(g, (q) => q.use(M.CLEAR, "#BFE0E6", 0.28).quad([px, 3, 13.2], [qx, 3, 13.2], [qx, 4.6, 2], [px, 4.6, 2]));
    // A sprint track with timing gates
    g.use(M.PAINT, "#A9473A"); g.floor(-R, 19, R, 25, 0.1); g.use(M.PAINT, "#F2F2EC"); for (let i = 0; i <= 4; i++) g.floor(-R, 19 + i * 1.5 - 0.04, R, 19 + i * 1.5 + 0.04, 0.13);
    for (let i = 0; i < 4; i++) [18.6, 25.4].forEach((z) => { g.use(M.STEEL, "#2C3238"); g.bar([-22 + i * 14, 0, z], [-22 + i * 14, 1.2, z], 0.05, 5); g.use(M.GLOW, "#42E07E", 1); g.ball(-22 + i * 14, 1.25, z, 0.09, 0.09, 0.09, 6, 4); });
    tree(out, -27, 10, 7); tree(out, -22, 14, 7, 1); lampPost(out, -10, 28); lampPost(out, 14, 28); greenEdge(out, "b");
  },

  playersLodge(out, lv, o) {
    const g = out.solid;
    grass(g);
    path(g, [[0, 31], [0, 6], [-14, 2]], 3); path(g, [[0, 6], [16, 2]], 3);
    const wing = (x, z, w, d, n, yaw = 0) => g.at(x, 0, z, yaw, (s) => {
      const h = n * 3.1;
      walls(s, 0, 0, w, d, h, M.STONE, "#C9BFA9"); s.use(M.WOOD, "#7A5638"); sides(s, 0, 0, w, d, (q, L, i) => { q.use(M.WOOD, "#8A6242"); q.box(-L / 2, 2.9, 0, L / 2, h, 0.12, { bottom: true }); windows(q, L, n, { fh: 3.1, gap: 3.4, skip: (f, k, m) => i === 0 && f === 0 && k === m >> 1 }); if (i === 0) door(q, 0, 1.9, 2.4, { color: tone(o.home[0], 0.8), canopy: "#4A3B36" }); });
      pitched(s, 0, 0, w, d, h, 4.6, { color: "#4A3F3A", wallMat: M.WOOD, wall: "#8A6242", over: 1.2, chimney: 0.3 });
    });
    wing(0, -14, 26 + lv * 2, 12, 2); if (lv >= 2) wing(-21, -3, 18, 10, 2, Math.PI / 2); if (lv >= 3) wing(21, -3, 18, 10, 2, -Math.PI / 2);
    g.at(0, 0, -6.75, 0, (q) => sign(q, "PLAYERS LODGE", 0, 5.2, 0.6, 14, { bg: "#3B2C20", color: "#F2D9A0", exact: true, z: 0.2 }));
    // Fire pit, a pond, hammocks and head tennis
    g.use(M.STONE, "#A79C88"); g.cyl(0, 2, 0, 0.5, 1.4, 1.4, 14); g.use(M.GLOW, "#FF9A3C", 1); g.cyl(0, 2, 0.45, 1.25, 0.7, 0.05, 8); out.lamp([0, 1.4, 2], 3, "#FFB060");
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; bench(g, Math.cos(a) * 4, 2 + Math.sin(a) * 4, -a - Math.PI / 2); }
    pool(g, -17, 20, 8, 5.5, 0.2, "#A79C88"); [[-26, 26], [-8, 26], [-26, 13]].forEach(([x, z], i) => tree(out, x, z, 8, i % 2));
    g.use(M.PAINT, "#3F7A52"); g.floor(9, 13, 25, 21, 0.12); g.use(M.PAINT, "#F4F4EF"); [[9, 13, 25, 13.1], [9, 20.9, 25, 21], [9, 13, 9.1, 21], [24.9, 13, 25, 21]].forEach(([a, b, c, d]) => g.floor(a, b, c, d, 0.15)); fence(g, [[17, 12.6], [17, 21.4]], 1, { kind: "mesh", color: "#E8EAEA" });
    [27, 27.5].forEach((z, i) => tree(out, 12 + i * 14, z, 9, i)); lampPost(out, 3, 12, 4); lampPost(out, -3, 22, 4); greenEdge(out, "blr", 10);
  },

  miniStadium(out, lv, o) {
    const g = out.solid;
    paved(g, "#8B8C88");
    miniPitch(g, 0, 0, 50, 34, { bands: 10, goal: 5 });
    fence(g, [[-26, -18], [26, -18], [26, 18], [-26, 18], [-26, -18]], 1.05, { color: "#F1F3F2" });
    // A little stand on each side, more of them as it grows
    const stand = (x, z, yaw, L, rows, roof) => g.at(x, 0, z, yaw, (q) => {
      for (let r = 0; r < rows; r++) {
        const y = 0.5 + r * 0.42, a = -r * 0.85;
        q.use(M.STEP, "#B4B4B0"); q.box(-L / 2, 0, a - 0.85, L / 2, y, a);
        const n = Math.floor(L / 0.62);
        for (let i = 0; i < n; i++) { if (Math.abs(i - n / 2) < 1.2) continue; q.use(M.SEAT, r === rows - 2 || i % 14 < 2 ? second(o) : o.home[0]); q.box(-L / 2 + 0.1 + i * 0.62, y, a - 0.55, -L / 2 + 0.58 + i * 0.62, y + 0.42, a - 0.42); q.box(-L / 2 + 0.1 + i * 0.62, y + 0.12, a - 0.5, -L / 2 + 0.58 + i * 0.62, y + 0.18, a - 0.12); }
      }
      const back = -rows * 0.85, H = 0.5 + rows * 0.42;
      q.use(M.SHEET, "#D5D9DB"); q.box(-L / 2, 0, back - 0.3, L / 2, H + (roof ? 2.6 : 1), back);
      if (!roof) return;
      q.use(M.STEEL, o.home[0]); q.quad([-L / 2 - 0.5, H + 3.3, 0.8], [L / 2 + 0.5, H + 3.3, 0.8], [L / 2 + 0.5, H + 2.6, back - 0.6], [-L / 2 - 0.5, H + 2.6, back - 0.6]);
      q.use(M.PAINT, "#EEF0F0"); q.quad([L / 2 + 0.5, H + 3.2, 0.8], [-L / 2 - 0.5, H + 3.2, 0.8], [-L / 2 - 0.5, H + 2.5, back - 0.6], [L / 2 + 0.5, H + 2.5, back - 0.6]); q.use(M.PAINT, second(o)); q.box(-L / 2 - 0.5, H + 3.05, 0.78, L / 2 + 0.5, H + 3.4, 0.92);
      q.use(M.STEEL, "#C9CED2"); for (let i = 0; i <= 6; i++) q.bar([-L / 2 + (i * L) / 6, 0.5, -rows * 0.5], [-L / 2 + (i * L) / 6, H + 3, -rows * 0.5], 0.07, 5);
    });
    stand(0, -19.5, 0, 38, 7 + lv, true); if (lv >= 2) stand(0, 19.5, Math.PI, 40, 5 + lv, lv >= 3); if (lv >= 3) { stand(-27, 0, Math.PI / 2, 26, 4, false); stand(27, 0, -Math.PI / 2, 26, 4, false); }
    [[-28, -22, 0.9], [28, -22, -0.9], [-28, 24, 2.3], [28, 24, -2.3]].forEach(([x, z, a]) => floodPole(out, x, z, 12 + lv, a));
    if (lv < 2) { for (let i = 0; i < 5; i++) tree(out, -20 + i * 10, 27, 7, i % 3); walls(g, -20, 23, 9, 5, 2.8, M.BRICK, bricks[0]); flatRoof(g, -20, 23, 9, 5, 2.8, { plant: 0 }); }
    g.at(22, 0, lv >= 3 ? 24.5 : 20.5, Math.PI, (q) => { q.use(M.STEEL, "#3A434B"); [-2, 2].forEach((x) => q.bar([x, 0, 0], [x, 4, 0], 0.1, 5)); q.use(M.SCREEN, "#10243C", 0.9); q.box(-3, 3, -0.1, 3, 5.4, 0.15, { bottom: true }); q.use(M.TEXT, "#FFE29A", 1); putText(q, "HOME 2-1", [0, 4.2, 0.2], [1, 0, 0], [0, 1, 0], 0.7, 5); });
  },

  clubCollege(out, lv, o) {
    const g = out.solid;
    paved(g, "#9A9184");
    const w = 40 + lv * 3, n = lv >= 2 ? 3 : 2, h = n * 3.6, c = "#9A5540";
    walls(g, 0, -15, w, 13, h, M.BRICK, c);
    sides(g, 0, -15, w, 13, (q, L, i) => { windows(q, L, n, { gap: 3.2, w: 1.4, h: 2.1, frame: "#EFE9DA", skip: (f, k, m) => i === 0 && Math.abs(k - (m - 1) / 2) < 1.6 }); q.use(M.STONE, "#DDD3BE"); for (let f = 1; f < n; f++) q.box(-L / 2, f * 3.6 - 0.12, 0, L / 2, f * 3.6 + 0.12, 0.14, { bottom: true }); });
    pitched(g, 0, -15, w, 13, h, 4.4, { color: "#4C5157", wallMat: M.BRICK, wall: c, hip: 0.6 });
    // The clock tower over the door
    g.use(M.BRICK, "#8B4A3A"); g.box(-3.6, 0, -9.6, 3.6, h + 6, -4.4); g.use(M.STONE, "#DDD3BE"); [h + 0.2, h + 5.8].forEach((y) => g.box(-3.9, y, -9.9, 3.9, y + 0.45, -4.1)); g.box(-3, 0, -4.5, 3, 4.2, -3.6);
    g.at(0, 0, 0, 0, () => { g.use(M.TILE, "#4C5157"); const y = h + 6.2; [[[-4, -10], [4, -10]], [[4, -10], [4, -4]], [[4, -4], [-4, -4]], [[-4, -4], [-4, -10]]].forEach(([a, b]) => g.tri([b[0], y, b[1]], [a[0], y, a[1]], [0, y + 5, -7])); });
    g.at(0, 0, -4.36, 0, (q) => { q.use(M.GLOW, "#FFF6DD", 0.7); q.at(0, h + 3.4, 0, 0, (s) => s.plate([], 0)); const p = Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * TAU) * 1.7, h + 3.3 + Math.sin((i / 20) * TAU) * 1.7, 0.02]); q.slab(p, [0, 0, 0.12], { convex: true }); q.use(M.PAINT, "#1D2125"); q.bar([0, h + 3.3, 0.2], [0.6, h + 4.1, 0.2], 0.07, 4); q.bar([0, h + 3.3, 0.2], [-0.15, h + 4.75, 0.2], 0.05, 4); });
    g.at(0, 0, -3.6, 0, (q) => { door(q, 0, 2.4, 3, { color: tone(o.home[0], 0.75) }); sign(q, "CLUB COLLEGE", 0, 5, 0.6, 9, { bg: o.home[0], color: second(o), exact: true, z: -0.75 }); });
    if (lv >= 2) { block(g, -w / 2 + 5, -2, 12, 12, 1 + Math.min(1, lv - 2), { glass: true, trim: "#2F3A44", green: true, door: false, plant: 0 }); }
    // The quad
    lawn(g, -26, 7, -4, 27); lawn(g, 4, 7, 26, 27); [[-22, 12], [-9, 23], [9, 12], [21, 22]].forEach(([x, z], i) => tree(out, x, z, 9, i % 2)); for (let i = 0; i < 4; i++) picnic(g, -18 + i * 12, 17 + (i % 2) * 5);
    [-2.6, 2.6].forEach((x) => [9, 17, 25].forEach((z) => lampPost(out, x, z, 4.4))); flagpole(out, 29, 4, 9, o.home[0], second(o)); greenEdge(out, "b", 9);
  },

  playPark(out, lv, o) {
    const g = out.solid;
    grass(g);
    g.use(M.PAINT, "#3C8FB5"); disc(g, -8, -4, 21, 15, 0.1, 36); g.use(M.PAINT, "#F0B93A"); disc(g, -16, -8, 7, 6, 0.13); g.use(M.PAINT, "#4AA35F"); disc(g, 3, 1, 8, 6, 0.13);
    // The castle: two towers, a bridge and two slides
    const tower = (x, z, c) => g.at(x, 0, z, 0, (q) => { q.use(M.WOOD, "#A67B52"); [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]].forEach(([a, b]) => q.bar([a, 0, b], [a, 5, b], 0.13, 6)); q.box(-1.5, 2.4, -1.5, 1.5, 2.6, 1.5, { bottom: true }); q.use(M.PAINT, "#F4F1EA"); [[-1.5, 1.4, 1.5, 1.5], [-1.5, -1.5, 1.5, -1.4]].forEach(([a, b, e, f]) => q.box(a, 2.6, b, e, 3.3, f)); q.use(M.PAINT, c); [0, 1, 2, 3].forEach((k) => q.at(0, 0, 0, (k * Math.PI) / 2, (s) => s.tri([-1.9, 4.9, 1.9], [1.9, 4.9, 1.9], [0, 7.2, 0]))); });
    tower(-19, -8, o.home[0]); tower(-11, -8, second(o) === "#FFFFFF" ? "#E8663D" : second(o));
    g.use(M.WOOD, "#C09A66"); for (let k = 0; k < 10; k++) g.box(-17.4 + k * 0.5, 2.45 - Math.sin((k / 9) * Math.PI) * 0.35, -8.7, -17 + k * 0.5, 2.55 - Math.sin((k / 9) * Math.PI) * 0.35, -7.3, { bottom: true }); [-8.7, -7.3].forEach((z) => { g.use(M.STEEL, "#C9CED2"); g.bar([-17.5, 3.4, z], [-12.5, 3.4, z], 0.04, 4); });
    const slide = (x, z, yaw, c) => g.at(x, 0, z, yaw, (q) => { q.use(M.PAINT, c); q.sheet(5, 12, (s, t) => { const a = s * Math.PI; return [-Math.cos(a) * 0.5, 2.55 - t * 2.3 + (t > 0.85 ? (t - 0.85) * 1.2 : 0) + 0.32 * Math.pow(Math.cos(a), 2), 1.4 + t * 5.4]; }); q.sheet(5, 12, (s, t) => { const a = (1 - s) * Math.PI; return [-Math.cos(a) * 0.56, 2.48 - t * 2.3 + (t > 0.85 ? (t - 0.85) * 1.2 : 0) + 0.32 * Math.pow(Math.cos(a), 2), 1.4 + t * 5.4]; }); });
    slide(-19, -8, 0, "#F0B93A"); slide(-11, -8, 0.3, "#E8663D");
    // Swings, a see-saw, and a climbing net pyramid
    g.at(4, 0, 2, 0.3, (q) => { q.use(M.PAINT, "#E8663D"); [-4, 4].forEach((x) => { q.bar([x, 0, -1.3], [x, 3.2, 0], 0.09, 6); q.bar([x, 0, 1.3], [x, 3.2, 0], 0.09, 6); }); q.bar([-4, 3.2, 0], [4, 3.2, 0], 0.09, 6); [-2.4, 0, 2.4].forEach((x, i) => { q.use(M.STEEL, "#59616A"); [-0.28, 0.28].forEach((u) => q.bar([x + u, 3.2, 0], [x + u, 0.65, 0.3 - i * 0.3], 0.02, 3)); q.use(M.PAINT, "#23272C"); q.box(x - 0.33, 0.58, 0.15 - i * 0.3, x + 0.33, 0.66, 0.45 - i * 0.3); }); });
    g.at(-10, 0, 5, 0.6, (q) => { q.use(M.STEEL, "#3A434B"); q.cyl(0, 0, 0, 0.6, 0.2, 0.12, 8); q.use(M.PAINT, "#4AA35F"); q.at(0, 0, 0, 0, (s) => s.slab([[-2.4, 0.35, -0.14], [2.4, 0.95, -0.14], [2.4, 1.05, -0.14], [-2.4, 0.45, -0.14]], [0, 0, 0.28])); });
    g.at(20, 0, -13, 0, (q) => { const N = 6, H = 7, r = 6; q.use(M.STEEL, "#2C3238"); q.bar([0, 0, 0], [0, H, 0], 0.13, 7); q.use(M.PAINT, "#C8333B"); for (let i = 0; i < N; i++) { const a = (i / N) * TAU, b = ((i + 1) / N) * TAU; q.bar([Math.cos(a) * r, 0, Math.sin(a) * r], [0, H, 0], 0.045, 4); for (let k = 1; k < 6; k++) { const t = k / 6, R2 = r * (1 - t); q.bar([Math.cos(a) * R2, t * H, Math.sin(a) * R2], [Math.cos(b) * R2, t * H, Math.sin(b) * R2], 0.03, 3); } } });
    // A football as big as a house to climb on
    g.use(M.PAINT, "#F6F6F3"); g.ball(19, 3.3, 5, 3.6, 3.6, 3.6, 24, 16); g.use(M.PAINT, "#1D2125"); for (let i = 0; i < 9; i++) { const a = i * 2.4, b = [1.35, 0.5, -0.35][i % 3], d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]; g.ball(19 + d[0] * 3.12, 3.3 + d[1] * 3.12, 5 + d[2] * 3.12, 0.82, 0.82, 0.82, 10, 7); }
    if (lv >= 2) { g.use(M.PAINT, "#2FA0A8"); disc(g, -4, 21, 12, 6.5, 0.12, 30); g.use(M.WATER, "#3C9FB5"); disc(g, -4, 21, 10.8, 5.4, 0.15, 30); for (let i = 0; i < 6; i++) { const x = -12 + i * 3.2, c = ["#E8663D", "#F0B93A", "#7A5AA8"][i % 3]; g.use(M.STEEL, c); g.pipe(Array.from({ length: 9 }, (_, k) => [x + Math.cos((k / 8) * Math.PI) * 1.2, 0.15 + Math.sin((k / 8) * Math.PI) * 2.6, 21 + (i % 2) * 2 - 1]), 0.09, 5); } } else for (let i = 0; i < 4; i++) picnic(g, -18 + i * 9, 20);
    fence(g, [[-30, 28.5], [-3, 28.5]], 1, { kind: "picket", color: "#F4F2EA" }); fence(g, [[3, 28.5], [30, 28.5]], 1, { kind: "picket", color: "#F4F2EA" }); path(g, [[0, 31], [0, 27], [14, 20], [14, 10]], 2.4);
    [[27, 20], [22, 25], [-27, 14], [-26, -20]].forEach(([x, z], i) => tree(out, x, z, 9, i % 2)); bench(g, 12, 26, Math.PI); bench(g, -27, 5, Math.PI / 2); lampPost(out, 7, 14, 4.4); greenEdge(out, "blr", 9);
  },

  clubPark(out, lv, o) {
    const g = out.solid;
    grass(g, "#48632F");
    pool(g, 9, -7, 13, 8.5, 0.18, "#A79C88"); g.use(M.TURF, "#5C7A3A"); g.ball(12, 0, -8, 3, 0.8, 2.2, 14, 6, 0.2, 2); tree(out, 12, -8, 6, 0, 0.5);
    path(g, [[0, 32], [-3, 20], [-12, 10], [-14, -6], [-6, -19], [10, -21], [24, -14], [26, 0], [18, 10], [4, 15], [-3, 20]], 2.6);
    path(g, [[-32, 4], [-13, 4]], 2.6); path(g, [[26, 0], [32, 0]], 2.6);
    // A wooden bridge to the island and rowing boats
    g.use(M.WOOD, "#A67B52"); for (let k = 0; k < 14; k++) g.box(11.3, 0.25 + Math.sin((k / 13) * Math.PI) * 0.9, 1.9 - k * 0.62, 13, 0.35 + Math.sin((k / 13) * Math.PI) * 0.9, 1.4 - k * 0.62, { bottom: true });
    for (let i = 0; i < 2 + lv; i++) g.at(1 + i * 3.4, 0.1, -10 + (i % 2) * 6, i, (q) => { q.use(M.PAINT, i % 2 ? "#F4F1EA" : o.home[0]); q.sheet(6, 8, (s, t) => { const a = s * Math.PI, w = 0.62 * Math.pow(Math.sin(Math.PI * lerp(0.1, 0.92, t)), 0.6); return [-Math.cos(a) * w, 0.5 - Math.sin(a) * 0.42, (t - 0.5) * 3]; }, { flip: true }); q.use(M.WOOD, "#A67B52"); [-0.6, 0.4].forEach((z) => q.box(-0.55, 0.32, z, 0.55, 0.38, z + 0.25)); });
    // The bandstand
    if (lv >= 2) g.at(-21, 0, -14, 0, (q) => { q.use(M.STONE, "#CFC5B0"); q.cyl(0, 0, 0, 0.8, 4.6, 4.6, 8); q.use(M.STEEL, "#F4F2EA"); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; q.bar([Math.cos(a) * 4.1, 0.8, Math.sin(a) * 4.1], [Math.cos(a) * 4.1, 4, Math.sin(a) * 4.1], 0.09, 6); } q.use(M.SHEET, tone(o.home[0], 0.9)); q.cyl(0, 0, 4, 6.3, 5, 0.4, 8); q.use(M.GLOW, "#FFE2A8", 1); q.ball(0, 3.8, 0, 0.3, 0.3, 0.3, 8, 5); });
    if (lv >= 3) { [[-22, 20], [18, 24]].forEach(([x, z], i) => { flowers(g, x, z, 9, 5, i + 2); hedge(g, x - 5, z + 3.2, x + 5, z + 3.2, 0.8); }); g.at(-26, 0, 9, 0, (q) => { q.use(M.WOOD, "#8A6242"); for (let i = 0; i < 4; i++) q.pipe([[0, 0, i * 1.8], [0, 2.8, i * 1.8], [3, 2.8, i * 1.8], [3, 0, i * 1.8]], 0.1, 5); for (let i = 0; i < 7; i++) { q.use(M.LEAF, i % 2 ? "#5E7F3C" : "#4F6E35"); q.ball(0.2 + (i % 3) * 1.2, 2.95, i * 0.85, 0.8, 0.4, 0.8, 7, 5, 0.4, i); } }); } else { flowers(g, -22, 21, 6, 3, 2); flowers(g, 20, 24, 6, 3, 4); }
    [[-27, -26], [-15, -27], [2, -28], [17, -27], [28, -23], [-28, -3], [28, 14], [-10, 26], [10, 27], [28, 27], [-28, 28], [-5, 1], [22, 6]].forEach(([x, z], i) => tree(out, x, z, 9 + (i % 3) * 2, i % 5 === 1 ? 2 : i % 2));
    [[-9, 13, 2.4], [-11, -13, 1.2], [21, 4, -1.2], [2, 18, 3]].forEach(([x, z, a]) => bench(g, x, z, a)); [[-1, 24], [-15, 2], [17, -20], [22, 8]].forEach(([x, z]) => lampPost(out, x, z, 4.4)); bin(g, -7, 16);
  },

  memorialGarden(out, lv, o) {
    const g = out.solid;
    grass(g, "#4C6A33");
    path(g, [[0, 32], [0, -14]], 4, 0.14, "#C9C0AE"); path(g, [[-28, 4], [28, 4]], 3, 0.14, "#C9C0AE");
    // A curved wall of names behind a flame
    const N = 22, wall = (r, y0, y1) => { for (let i = 0; i < N; i++) { const a = Math.PI * (0.12 + (0.76 * i) / N), b = Math.PI * (0.12 + (0.76 * (i + 1)) / N); g.quad([-Math.cos(a) * r, y0, 2 - Math.sin(a) * r], [-Math.cos(b) * r, y0, 2 - Math.sin(b) * r], [-Math.cos(b) * r, y1, 2 - Math.sin(b) * r], [-Math.cos(a) * r, y1, 2 - Math.sin(a) * r], { u0: i }); } };
    g.use(M.STONE, "#DDD6C6"); wall(21, 0, 3.6); g.use(M.PAINT, "#23282D"); wall(20.85, 0.7, 2.9);
    g.use(M.STONE, "#CFC7B6"); for (let i = 0; i < N; i++) { const a = Math.PI * (0.12 + (0.76 * i) / N), b = Math.PI * (0.12 + (0.76 * (i + 1)) / N), P = (t, r) => [-Math.cos(t) * r, 2 - Math.sin(t) * r]; g.plate([P(a, 20.6), P(a, 22), P(b, 22), P(b, 20.6)], 3.62); g.quad([P(b, 22)[0], 0, P(b, 22)[1]], [P(a, 22)[0], 0, P(a, 22)[1]], [P(a, 22)[0], 3.62, P(a, 22)[1]], [P(b, 22)[0], 3.62, P(b, 22)[1]]); g.use(M.PAINT, "#C9A861"); const m = (a + b) / 2, p = P(m, 20.75); g.at(p[0], 0, p[1], Math.PI / 2 - m, (q) => { for (let k = 0; k < 5; k++) q.box(-0.8, 1.05 + k * 0.33, 0, 0.8 - ((i + k) % 3) * 0.35, 1.13 + k * 0.33, 0.03); }); g.use(M.STONE, "#CFC7B6"); }
    g.use(M.STONE, "#DDD6C6"); g.cyl(0, -10, 0, 0.4, 4.4, 4.4, 24); g.cyl(0, -10, 0.4, 0.8, 3.4, 3.4, 24); g.box(-1, 0.8, -11, 1, 6.5, -9); g.box(-1.4, 6.5, -11.4, 1.4, 6.9, -8.6);
    g.use(M.STEEL, "#8A6534"); g.cyl(0, -10, 6.9, 7.5, 0.5, 1.1, 12); g.use(M.GLOW, "#FF9A3C", 1); g.cyl(0, -10, 7.4, 8.8, 0.6, 0.05, 8); out.lamp([0, 8.2, -10], 3.4, "#FFB060");
    g.at(0, 0, -8.98, 0, (q) => { shield(q, 0, 4.6, 0, 0.85, o); q.use(M.TEXT, "#8A6A2E"); putText(q, "ALWAYS WITH US", [0, 2.4, 0.03], [1, 0, 0], [0, 1, 0], 0.17, 1.9); });
    [[-10, 10], [10, 10], [-10, 21], [10, 21]].forEach(([x, z], i) => { flowers(g, x, z, 9, 4, i + 6); hedge(g, x - 5.5, z - 3, x + 5.5, z - 3, 0.7, 0.6); hedge(g, x - 5.5, z + 3, x + 5.5, z + 3, 0.7, 0.6); });
    [[-4, 7, Math.PI / 2], [4, 7, -Math.PI / 2], [-14, 1, 0], [14, 1, 0]].forEach(([x, z, a]) => bench(g, x, z, a)); [[-25, -24], [25, -24], [-26, 12], [26, 12], [-25, 27], [25, 27], [-10, -26], [10, -26]].forEach(([x, z], i) => tree(out, x, z, 10, i % 2)); [[-3, 14], [3, 14], [-3, 26], [3, 26]].forEach(([x, z]) => lampPost(out, x, z, 4)); greenEdge(out, "blr", 9);
  },

  fountainSquare(out, lv, o) {
    const g = out.solid;
    paved(g, "#B0A695");
    g.use(M.PAINT, tone(o.home[0], 0.85)); ring(g, 0, 0, 17.5, 19, 0.09, 40); g.use(M.STONE, "#8B8578"); ring(g, 0, 0, 21, 21.5, 0.09, 40);
    const r = 9 + lv * 2; pool(g, 0, 0, r, r, 0.75); 
    g.use(M.STONE, "#DDD3BE"); g.cyl(0, 0, 0.6, 2.2, 1.1, 0.8, 14); g.cyl(0, 0, 2.2, 2.9, 0.9, 3.6, 24); g.use(M.WATER, "#3C8FA5"); disc(g, 0, 0, 3.3, 3.3, 2.93, 24); g.use(M.STONE, "#DDD3BE"); g.cyl(0, 0, 2.9, 4.6, 0.55, 0.4, 12); g.cyl(0, 0, 4.6, 5.1, 0.5, 1.7, 20);
    // Jets: thin arcs of white water
    const jet = (p, q, h) => { g.use(M.GLOW, "#DDF1F8", 0.35); g.pipe(Array.from({ length: 11 }, (_, i) => { const t = i / 10; return [lerp(p[0], q[0], t), lerp(p[1], q[1], t) + Math.sin(t * Math.PI) * h, lerp(p[2], q[2], t)]; }), 0.055, 4); };
    for (let i = 0; i < 10 + lv * 4; i++) { const a = (i / (10 + lv * 4)) * TAU; jet([Math.cos(a) * (r - 0.8), 0.6, Math.sin(a) * (r - 0.8)], [Math.cos(a) * 3.9, 0.7, Math.sin(a) * 3.9], 3.2); jet([Math.cos(a) * 0.4, 5.1, Math.sin(a) * 0.4], [Math.cos(a) * 2.7, 2.95, Math.sin(a) * 2.7], 1.1); }
    if (lv >= 2) [0, 1, 2, 3].forEach((k) => { const a = (k * Math.PI) / 2 + Math.PI / 4, x = Math.cos(a) * r, z = Math.sin(a) * r; g.use(M.STEEL, "#8A6534"); g.at(x, 0.75, z, -a + Math.PI / 2, (q) => { shield(q, 0, 1.6, 0, 1.1, o); q.use(M.STONE, "#DDD3BE"); q.block(0, 0, 0, 1.6, 0.5, 0.8); }); });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; bench(g, Math.cos(a) * 16, Math.sin(a) * 16, -a + Math.PI / 2 + Math.PI); }
    [[-24, -24], [24, -24], [24, 24], [-24, 24]].forEach(([x, z]) => { lawn(g, x - 6, z - 6, x + 6, z + 6); tree(out, x, z, 10); flowers(g, x, z + Math.sign(z) * -4.4, 9, 1.8, Math.abs(x) + 1); }); [[0, -26], [0, 26], [-26, 0], [26, 0]].forEach(([x, z]) => { lampPost(out, x, z, 5); }); [[-13, -27], [13, -27]].forEach(([x, z], i) => flagpole(out, x, z, 9, i ? second(o) : o.home[0]));
    out.lamp([0, 3.4, 0], 6, "#BFE4FF");
  },

  walkOfFame(out, lv, o) {
    const g = out.solid;
    paved(g, "#A79E90");
    g.use(M.PAINT, tone(o.home[0], 0.85)); g.floor(-4.5, -R, 4.5, R + 1.5, 0.09);
    for (let i = 0; i < 9; i++) { const z = 27 - i * 6.4, s = 1.5; g.use(M.PAINT, "#E2C27A"); [-2.2, 2.2].forEach((x) => { const p = Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * TAU - Math.PI / 2, r = k % 2 ? s * 0.42 : s; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }); for (let k = 0; k < 10; k++) { const a = p[k], b = p[(k + 1) % 10]; g.plate([[x, z], a, b], 0.12); } }); }
    // Arches of light over the carpet, busts and shirts down both sides
    const arches = 2 + lv; for (let i = 0; i < arches; i++) { const z = 26 - (i * 50) / (arches - 1), P = (r) => Array.from({ length: 17 }, (_, k) => { const a = (k / 16) * Math.PI; return [-Math.cos(a) * r, 1.4 + Math.sin(a) * r * 1.05, z]; }); g.use(M.STEEL, "#2C3238"); g.pipe([[-6, 0, z], ...P(6), [6, 0, z]], 0.2, 6); g.use(M.GLOW, i % 2 ? "#FFE2A8" : o.home[0], 1); g.pipe(P(5.75), 0.07, 5); }
    g.at(0, 0, 26.3, 0, (q) => sign(q, "WALK OF FAME", 0, 8.6, 0.75, 13, { bg: o.home[0], color: second(o), exact: true }));
    const n = 2 + lv; for (let i = 0; i < n; i++) [-1, 1].forEach((s) => { const z = 19 - (i * 36) / (n - 1), x = s * 11; g.use(M.STONE, "#DDD3BE"); g.block(x, 0, z, 1.7, 2, 1.7); g.block(x, 2, z, 2, 0.2, 2); g.at(x, 2.2, z, -s * Math.PI / 2, (q) => { q.use(M.STEEL, "#8A6534"); q.sheet(12, 5, (u, v) => { const a = -u * TAU; return [Math.cos(a) * lerp(0.62, 0.24, v), v * 0.75, Math.sin(a) * lerp(0.36, 0.2, v)]; }, { close: true }); q.ball(0, 1.12, 0.03, 0.31, 0.4, 0.35, 12, 8); q.ball(0, 1.28, -0.06, 0.33, 0.3, 0.34, 10, 6, 0.15, i + 3); q.at(0, -2.2, 0.86, 0, (p) => { p.use(M.PAINT, "#C9A24C"); p.box(-0.55, 0.9, 0, 0.55, 1.5, 0.04); }); }); });
    for (let i = 0; i < 3 + lv; i++) [-1, 1].forEach((s) => { const z = 22 - i * 8.2; g.at(s * 24, 0, z, -s * Math.PI / 2, (q) => { q.use(M.STEEL, "#2C3238"); [-1.5, 1.5].forEach((x) => q.bar([x, 0, 0], [x, 4.2, 0], 0.07, 5)); q.use(M.PAINT, "#F1EFE8"); q.box(-1.7, 1.1, -0.06, 1.7, 4.2, 0.06, { bottom: true }); shirt(q, 0, 2.7, 0.08, 1.05, i % 2 ? second(o) : o.home[0], i % 2 ? o.home[0] : second(o)); q.use(M.TEXT, "#1D2125"); putText(q, String([10, 7, 9, 1, 4, 8, 11][i % 7]), [0, 1.38, 0.09], [1, 0, 0], [0, 1, 0], 0.4, 2); }); });
    [-17, 17].forEach((x) => [22, 7, -8, -23].forEach((z) => { tree(out, x, z, 9, 1); bench(g, x, z - 6, x > 0 ? -Math.PI / 2 : Math.PI / 2); })); lampPost(out, -7.6, 30, 5); lampPost(out, 7.6, 30, 5); greenEdge(out, "blr");
  },

  supportersHall(out, lv, o) {
    const g = out.solid;
    paved(g, "#8D8379");
    const w = 26 + lv * 4, h = 5.4;
    walls(g, 0, -12, w, 17, h, M.BRICK, "#8B4A3A");
    sides(g, 0, -12, w, 17, (q, L, i) => {
      if (i === 0) { door(q, 0, 3, 2.9, { color: tone(o.home[0], 0.8) }); [-1, 1].forEach((s) => [0.3, 0.42].forEach((f) => win(q, s * L * f, 1.1, 2.2, 2))); } else if (i === 2) windows(q, L, 1, { gap: 4 });
      else {
        // Murals on both ends: hoops in the club's colours round the badge
        for (let k = 0; k < 7; k++) { q.use(M.PAINT, k % 2 ? second(o) : o.home[0]); q.quad([-L / 2 + 0.4, 0.5 + k * 0.68, 0.05], [L / 2 - 0.4, 0.5 + k * 0.68, 0.05], [L / 2 - 0.4, 1.18 + k * 0.68, 0.05], [-L / 2 + 0.4, 1.18 + k * 0.68, 0.05]); }
        shield(q, 0, 2.9, 0.1, 2, o);
      }
    });
    pitched(g, 0, -12, w, 17, h, 4.8, { color: "#3E4348", wallMat: M.BRICK, wall: "#8B4A3A", mat: M.SHEET });
    g.at(0, 0, -2.95, 0, (q) => sign(q, "SUPPORTERS HALL", 0, h - 0.4, 0.85, 18, { bg: o.home[0], color: second(o), exact: true, z: 0.1 }));
    [-1, 1].forEach((s) => banner(g, s * (w / 2 - 1.6), -3.45, 4.9, 3.6, s > 0 ? second(o) : o.home[0], o));
    // Flags, drums, long tables and a grill
    const n = 4 + lv * 2; for (let i = 0; i < n; i++) flagpole(out, -26 + (i * 52) / (n - 1), 28.5, 7 + (i % 2), i % 2 ? second(o) : o.home[0], i % 3 === 0 ? second(o) : null);
    for (let i = 0; i < 4 + lv * 2; i++) picnic(g, -20 + (i % 6) * 8, 6 + Math.floor(i / 6) * 7);
    [[-24, 0], [-21.5, 1]].forEach(([x, z], i) => { g.use(M.PAINT, i ? second(o) : o.home[0]); g.cyl(x, z, 0.1, 1.2, 0.8, 0.8, 16); g.use(M.FABRIC, "#F4F1EA"); disc(g, x, z, 0.76, 0.76, 1.23, 16); });
    g.use(M.STEEL, "#22262A"); g.box(20, 0.7, 0, 25, 1.1, 1.4, { bottom: true }); [[20.2, 0.2], [24.8, 0.2], [20.2, 1.2], [24.8, 1.2]].forEach(([x, z]) => g.bar([x, 0, z], [x, 0.7, z], 0.05, 4)); g.use(M.GLOW, "#FF7A2C", 0.8); g.floor(20.2, 0.2, 24.8, 1.2, 1.12);
    festoon(out, [-26, 3], [26, 3], 4.4); if (lv >= 2) festoon(out, [-26, 17], [26, 17], 4.4); if (lv >= 3) { const x = -w / 2 - 4.5; walls(g, x, -13, 9, 12, 3.6, M.BRICK, "#7E4B3C"); sides(g, x, -13, 9, 12, (q, L) => windows(q, L, 1)); flatRoof(g, x, -13, 9, 12, 3.6, { trim: o.home[0] }); }
    greenEdge(out, "b", 8);
  },

  eventsStage(out, lv, o) {
    const g = out.solid;
    paved(g, "#8A857C");
    // The shell over the stage
    const w = 26 + lv * 2, H = 12 + lv; g.use(M.WOOD, "#6E5238"); g.box(-w / 2, 0, -28, w / 2, 1.4, -14);
    const shell = (k) => (s, t) => { const a = s * Math.PI, d = 1 - 0.62 * Math.pow(t, 1.5); return [-Math.cos(a) * (w / 2 + 2 + k) * d, Math.sin(a) * (H + k) * d + 0.2, lerp(-11, -29, t)]; };
    g.use(M.FABRIC, "#F2F1EC"); g.sheet(28, 8, shell(0.35)); g.use(M.RIBS, tone(o.home[0], 0.9)); g.sheet(28, 8, shell(0), { flip: true });
    g.use(M.STEEL, "#E8EAEA"); g.pipe(Array.from({ length: 29 }, (_, i) => shell(0.2)(i / 28, 0)), 0.22, 6);
    g.use(M.SCREEN, "#14304E", 1); g.quad([-7, 2.4, -25], [7, 2.4, -25], [7, 8, -25], [-7, 8, -25]); g.use(M.TEXT, "#FFFFFF", 1); putText(g, "LIVE TONIGHT", [0, 5.2, -24.9], [1, 0, 0], [0, 1, 0], 1.1, 12);
    g.use(M.STEEL, "#2C3238"); g.bar([-w / 2 + 2, H * 0.62, -15], [w / 2 - 2, H * 0.62, -15], 0.14, 5); for (let i = 0; i < 9; i++) { const x = -w / 2 + 3.5 + (i * (w - 7)) / 8; g.use(M.GLOW, ["#FF5C7A", "#FFD27A", "#5AC8FA"][i % 3], 1); g.ball(x, H * 0.62 - 0.35, -14.9, 0.26, 0.3, 0.26, 8, 5); }
    [-1, 1].forEach((s) => { g.use(M.PAINT, "#15181B"); for (let k = 0; k < 5; k++) g.box(s * (w / 2 - 1) - 0.8, 1.4 + k * 1.05, -14.8, s * (w / 2 - 1) + 0.8, 2.4 + k * 1.05, -13.7); });
    // Curved seating stepping up away from the stage
    const rows = 7 + lv * 3; for (let r = 0; r < rows; r++) {
      const R0 = 13 + r * 1.75, y = 0.35 + r * 0.34, N = 22;
      for (let i = 0; i < N; i++) { if (i === 7 || i === 14) continue; const a = Math.PI * (0.17 + (0.66 * i) / N), b = Math.PI * (0.17 + (0.66 * (i + 1)) / N), P = (t, q) => [Math.cos(t) * q, -13 + Math.sin(t) * q]; const A = P(a, R0), B = P(b, R0), C = P(b, R0 + 1.75), D = P(a, R0 + 1.75); if (Math.max(Math.abs(A[0]), Math.abs(B[0]), Math.abs(C[0]), Math.abs(D[0])) > R + 1 || Math.max(C[1], D[1]) > R + 1) continue; g.use(M.STEP, "#B9B4A8"); g.plate([A, D, C, B], y); g.quad([A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], y, B[1]], [A[0], y, A[1]]); g.quad([C[0], 0, C[1]], [D[0], 0, D[1]], [D[0], y, D[1]], [C[0], y, C[1]]); g.use(M.WOOD, "#A67B52"); const E = P(a, R0 + 0.6), G = P(b, R0 + 0.6), H2 = P(b, R0 + 1.1), I = P(a, R0 + 1.1); g.plate([E, I, H2, G], y + 0.42); g.quad([E[0], y, E[1]], [G[0], y, G[1]], [G[0], y + 0.42, G[1]], [E[0], y + 0.42, E[1]]); }
    }
    [-26, 26].forEach((x, i) => { tree(out, x, -22, 9); tree(out, x, 26, 9, 1); g.at(x, 0, 17, 0, (q) => { q.use(M.PAINT, i ? "#E0A458" : o.home[0]); q.box(-2.2, 0, -1.4, 2.2, 2.7, 1.4); awning(q, -2.2, 2.2, 2.6, 1.6, "#F4F1EA", o.home[0]); }); }); lampPost(out, -29, 6); lampPost(out, 29, 6); hedge(g, -R, -R, R, -R, 1.3);
  },

  gamesArena(out, lv, o) {
    const g = out.solid;
    paved(g, "#6C6F75");
    const w = 34 + lv * 4, h = 10 + lv; g.use(M.SHEET, "#23272F"); g.box(-w / 2, 0, -25, w / 2, h, -4); flatRoof(g, 0, -14.5, w, 21, h, { trim: "#15181D", plant: 3 });
    const neon = [o.home[0], "#7A5CFF", "#2FD3E0"]; g.at(0, 0, -4, 0, (q) => {
      q.use(M.GLAZE, "#3A3F5C"); q.quad([-w / 2 + 1, 0.3, 0.06], [w / 2 - 1, 0.3, 0.06], [w / 2 - 1, 3.6, 0.06], [-w / 2 + 1, 3.6, 0.06], { v0: 0.4 }); door(q, 0, 3, 2.8, { glass: true, canopy: o.home[0] });
      for (let i = 0; i < 5 + lv * 2; i++) { const x = lerp(-w / 2 + 1, w / 2 - 1, (i + 0.5) / (5 + lv * 2)); q.use(M.GLOW, neon[i % 3], 1); q.pipe([[x - 1.4, 4.2, 0.12], [x, 5.4, 0.12], [x, h - 1.2, 0.12], [x + 1.2, h - 0.2, 0.12]], 0.075, 5); }
      q.use(M.SCREEN, "#1B1540", 1); q.box(-7.5, 4.8, 0.2, 7.5, h - 0.4, 0.55, { bottom: true }); q.use(M.TEXT, "#FFFFFF", 1); putText(q, "GAMES ARENA", [0, h - 1.7, 0.6], [1, 0, 0], [0, 1, 0], 1.1, 13.4);
      // A pad: cross on the left, four buttons on the right
      const y = lerp(4.8, h - 3, 0.5); q.use(M.GLOW, "#FFFFFF", 0.9); q.box(-3.7, y - 0.3, 0.56, -1.7, y + 0.3, 0.62); q.box(-3, y - 1, 0.56, -2.4, y + 1, 0.62); [[0, 0.75, "#42E07E"], [0.75, 0, "#FF5C5C"], [0, -0.75, "#5AA8FF"], [-0.75, 0, "#FFD24A"]].forEach(([a, b, c]) => { q.use(M.GLOW, c, 1); q.ball(2.7 + a, y + b, 0.6, 0.32, 0.32, 0.1, 10, 6); });
    });
    // Neon frames to walk through, street tables, an e-kart track when it's big
    for (let i = 0; i < 2 + lv; i++) { const z = 4 + i * 4.4; g.use(M.GLOW, neon[i % 3], 1); g.pipe([[-3.4, 0, z], [-3.4, 4.4, z], [3.4, 4.4, z], [3.4, 0, z]], 0.12, 5); }
    for (let i = 0; i < 6; i++) { const x = (i < 3 ? -1 : 1) * (10 + (i % 3) * 7), z = 5; g.at(x, 0, z, 0, (q) => { q.use(M.PAINT, i % 2 ? "#2F5D8C" : "#3F7A52"); q.box(-1.37, 0.7, -0.76, 1.37, 0.78, 0.76, { bottom: true }); q.use(M.PAINT, "#F4F4EF"); q.box(-0.02, 0.78, -0.8, 0.02, 0.95, 0.8); q.use(M.STEEL, "#2C3238"); [[-1.1, 0], [1.1, 0]].forEach(([a, b]) => q.box(a - 0.05, 0, b - 0.5, a + 0.05, 0.7, b + 0.5)); }); }
    if (lv >= 2) { const P = Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * TAU; return [18 + Math.cos(a) * 10.5, 18.5 + Math.sin(a) * 8 + Math.sin(a * 2) * 1.6]; }); path(g, P, 3.4, 0.11, "#3A3F45"); g.use(M.TARMAC, "#3A3F45"); [0, 9, 20, 31].forEach((k, i) => { const p = P[k], q2 = P[k + 1]; g.at(p[0], 0.12, p[1], Math.atan2(q2[0] - p[0], q2[1] - p[1]), (q) => { q.use(M.STEEL, neon[i % 3]); q.box(-0.5, 0.15, -0.9, 0.5, 0.42, 1, { bottom: true }); q.box(-0.25, 0.42, 0.45, 0.25, 0.6, 0.95); q.use(M.SEAT, "#22262A"); q.box(-0.32, 0.42, -0.55, 0.32, 0.95, -0.4); q.use(M.PAINT, "#17191C"); [-0.7, 0.7].forEach((e) => [-0.62, 0.62].forEach((s) => q.bar([s - 0.12, 0.24, e], [s + 0.12, 0.24, e], 0.24, 9))); q.use(M.PAINT, "#F4F1EA"); q.ball(0, 1.12, -0.28, 0.2, 0.22, 0.22, 8, 6); }, 1.3); }); } else { lawn(g, 9, 11, 28, 27); tree(out, 18, 19, 8); }
    lawn(g, -28, 11, -9, 27); [[-23, 15], [-14, 23]].forEach(([x, z], i) => tree(out, x, z, 8, i)); lampPost(out, -6, 28); lampPost(out, 6, 28); out.lamp([0, 6, 1], 7, "#9A7CFF");
  },

  officeBlock(out, lv, o) {
    const g = out.solid;
    paved(g, "#8F9396");
    const n = 3 + lv * 2, h = block(g, 3, -10, 24, 17, n, { glass: true, tint: "#456078", trim: "#E3E7E9", fins: lv >= 3 ? "#D3D9DD" : null, canopy: "#2F3A44", plant: 3 });
    const m = Math.max(2, n - 3); block(g, -16, -12, 14, 15, m, { glass: [0, 3], color: "#CFD4D6", trim: "#2F3A44", green: true, door: false, plant: 1 });
    if (lv >= 4) { g.use(M.STEEL, "#C9CED2"); g.bar([3, h, -10], [3, h + 9, -10], 0.22, 7, 0.06); g.use(M.GLOW, "#FF4A3C", 1); g.ball(3, h + 9.2, -10, 0.22, 0.22, 0.22, 6, 4); }
    g.at(3, 0, -1.4, 0, (q) => { sign(q, `${String(o.name || "CLUB").slice(0, 14)} HOUSE`, 0, h - 1, 0.95, 20, { bg: o.home[0], color: second(o), z: 0.55 }); shield(q, -9, h - 3.6, 0.55, 1.2, o); });
    // Lobby forecourt with a water strip and parking
    g.use(M.STONE, "#CFCBC2"); g.box(-12, 0, 4, 18, 0.45, 7); g.use(M.WATER, "#2C6272"); g.floor(-11.6, 4.3, 17.6, 6.7, 0.47); [-24, 24].forEach((x) => planter(out, x, 5, 5, 3, { tree: 6 }));
    tarmac(g, -R, 11, R, 30); bays(g, -28, 28, 11.6, 1, o, 0.8, lv); bays(g, -28, 28, 29.6, -1, o, 0.7, lv + 1); lampPost(out, -29, 9); lampPost(out, 29, 9); [-3, 0, 3].forEach((x, i) => flagpole(out, x + 26, 2, 8, i === 1 ? second(o) : o.home[0])); greenEdge(out, "b");
  },

  apartments(out, lv, o) {
    const g = out.solid;
    paved(g, "#9A958B");
    const n = 3 + lv, tower = (x, z, w, d, f, c, yaw) => g.at(x, 0, z, yaw, (s) => {
      const h = f * 3.1; walls(s, 0, 0, w, d, h, M.BRICK, c); s.use(M.PAINT, "#EFEBE0"); s.box(-w / 2 - 0.1, h - 0.4, -d / 2 - 0.1, w / 2 + 0.1, h, d / 2 + 0.1, { top: false });
      sides(s, 0, 0, w, d, (q, L, i) => {
        windows(q, L, f, { fh: 3.1, gap: 3.6, w: i % 2 ? 1.3 : 2, h: 1.9, sillY: 0.7, skip: (k, j, m) => i === 0 && k === 0 && j === m >> 1 }); if (i === 0) door(q, 0, 2, 2.4, { glass: true, canopy: o.home[0] }); if (i % 2) return;
        const m = Math.max(1, Math.floor((L - 1) / 3.6)); for (let k = 1; k < f; k++) for (let j = 0; j < m; j++) { const X = (j - (m - 1) / 2) * 3.6; if ((j + k) % 2 && f > 4) continue; q.use(M.CONCRETE, "#D9D5CB"); q.box(X - 1.5, k * 3.1 - 0.1, 0, X + 1.5, k * 3.1 + 0.1, 1.5, { bottom: true }); q.use(M.STEEL, "#3A434B"); q.pipe([[X - 1.45, k * 3.1 + 1.05, 0], [X - 1.45, k * 3.1 + 1.05, 1.45], [X + 1.45, k * 3.1 + 1.05, 1.45], [X + 1.45, k * 3.1 + 1.05, 0]], 0.035, 4); for (let b = 0; b <= 6; b++) q.bar([X - 1.45 + b * 0.483, k * 3.1 + 0.1, 1.45], [X - 1.45 + b * 0.483, k * 3.1 + 1.05, 1.45], 0.015, 3); if ((j * 3 + k) % 4 === 0) { q.use(M.LEAF, "#5E7F3C"); q.ball(X + 0.9, k * 3.1 + 0.5, 0.9, 0.35, 0.42, 0.35, 6, 5, 0.4, k); } }
      });
      flatRoof(s, 0, 0, w, d, h, { green: true, solar: lv >= 2, plant: 1 });
    });
    tower(-12, -15, 32, 12, n, "#B08A68", 0); if (lv >= 2) tower(21, -7, 26, 12, Math.max(3, n - 1), "#9A5540", -Math.PI / 2); if (lv >= 4) tower(-24, 8, 20, 11, Math.max(3, n - 2), "#C9BFA9", Math.PI / 2);
    // The shared garden
    lawn(g, lv >= 4 ? -14 : -28, -3, 11, 17); [[-9, 2], [5, 12], [-2, 8]].forEach(([x, z], i) => tree(out, x, z, 8, i % 2)); bench(g, 0, 1, 0); picnic(g, -8, 11); flowers(g, 6, 1, 5, 2.4, 3); if (lv < 4) { tree(out, -22, 5, 9); picnic(g, -20, 12); }
    tarmac(g, -R, 21, R, 31); bays(g, -28, 28, 30.6, -1, o, 0.75, lv + 7); lampPost(out, -16, 19.6); lampPost(out, 14, 19.6); hedge(g, -R, -R, R, -R, 1.3);
  },

  energyCentre(out, lv, o) {
    const g = out.solid;
    grass(g, "#55703A");
    const rows = 3 + lv; for (let i = 0; i < rows; i++) solarRow(g, -29, lv >= 3 ? 14 : 26, -26 + i * 5.2);
    // Plant house and battery cabinets
    tarmac(g, -30, 15, 30, 30, 0.08, "#6A6D70"); const h = block(g, -14, 21.5, 20, 9, 1, { mat: M.SHEET, color: "#4C5A66", trim: "#7BC96F", solar: true, fh: 4.4 }); g.at(-14, 0, 26.1, 0, (q) => sign(q, "ENERGY CENTRE", 0, h + 0.5, 0.65, 14, { bg: "#2E8B57", exact: true, z: 0.1 }));
    for (let i = 0; i < 3 + lv; i++) { const x = 3 + i * 3.6; g.use(M.STEEL, "#E8ECEC"); g.box(x, 0.2, 18, x + 2.8, 3, 23, { bottom: true }); g.use(M.STEEL, "#7BC96F"); g.box(x - 0.02, 2.2, 17.98, x + 2.82, 2.5, 23.02); g.use(M.PAINT, "#59616A"); for (let k = 0; k < 5; k++) g.box(x + 0.3, 0.6 + k * 0.28, 23, x + 2.5, 0.72 + k * 0.28, 23.05); g.use(M.GLOW, "#42E07E", 1); g.box(x + 1.2, 2.65, 23.02, x + 1.6, 2.8, 23.08); }
    if (lv >= 3) [[22, -20], ...(lv >= 4 ? [[23, 4]] : [])].forEach(([x, z], j) => { const H = 24; g.use(M.PAINT, "#F2F4F4"); g.cyl(x, z, 0, H, 0.85, 0.45, 14); g.at(x, H, z, 0.3, (q) => { q.box(-0.6, -0.55, -1.6, 0.6, 0.65, 1.2, { bottom: true }); q.ball(0, 0, 1.4, 0.55, 0.55, 0.55, 10, 7); for (let b = 0; b < 3; b++) { const a = (b / 3) * TAU + 0.4 + j, c = Math.cos(a), s = Math.sin(a); q.slab([[c * 0.4 - s * 0.35, s * 0.4 + c * 0.35, 1.5], [c * 3 - s * 0.6, s * 3 + c * 0.6, 1.5], [c * 11, s * 11, 1.5], [c * 3 + s * 0.35, s * 3 - c * 0.35, 1.5], [c * 0.4 + s * 0.35, s * 0.4 - c * 0.35, 1.5]], [0, 0, 0.16], { convex: true }); } }); });
    fence(g, [[-30.5, 30.5], [-30.5, -30.5], [30.5, -30.5], [30.5, 30.5]], 2, { kind: "mesh", color: "#3A5A48" }); lampPost(out, -28, 28); lampPost(out, 28, 28);
  },

  groundsYard(out, lv, o) {
    const g = out.solid;
    paved(g, "#8C887E");
    // Turf nursery: strips of pitch grass in different states
    ["#3B5A2A", "#4A6E33", "#5E8440"].slice(0, 1 + Math.min(2, lv)).forEach((c, i) => { lawn(g, -29, -28 + i * 7, 10, -22.6 + i * 7, 0.09, c); }); g.use(M.TURF, "#3B5A2A"); for (let i = 0; i < 6; i++) g.bar([13 + (i % 3) * 2.2, 0.55 + Math.floor(i / 3) * 0.95, -27], [13 + (i % 3) * 2.2, 0.55 + Math.floor(i / 3) * 0.95, -24], 0.52, 12);
    // The big shed with mowers in the doorway
    const w = 18 + lv * 3; walls(g, -13, 1, w, 11, 4.4, M.SHEET, "#4E6B52"); pitched(g, -13, 1, w, 11, 4.4, 2.6, { color: "#3A4A3E", mat: M.SHEET, wallMat: M.SHEET, wall: "#4E6B52" });
    g.at(-13, 0, 6.5, 0, (q) => { [-1, 1].forEach((s) => { q.use(M.PAINT, "#2A3630"); q.quad([s * w * 0.24 - 2.6, 0, 0.05], [s * w * 0.24 + 2.6, 0, 0.05], [s * w * 0.24 + 2.6, 3.5, 0.05], [s * w * 0.24 - 2.6, 3.5, 0.05]); }); sign(q, "GROUNDS TEAM", 0, 4.1, 0.6, 12, { bg: o.home[0], color: second(o), exact: true, z: 0.6 }); });
    const mower = (x, z, yaw) => g.at(x, 0.05, z, yaw, (q) => { q.use(M.STEEL, "#2E8B3E"); q.box(-0.6, 0.45, -1.1, 0.6, 1, 0.9, { bottom: true }); q.box(-0.45, 1, -1.1, 0.45, 1.35, -0.1); q.use(M.SEAT, "#E0C22E"); q.box(-0.3, 1, 0.1, 0.3, 1.15, 0.6); q.box(-0.3, 1.15, 0.5, 0.3, 1.6, 0.62); q.use(M.STEEL, "#C9CED2"); q.bar([-1.1, 0.3, 1.4], [1.1, 0.3, 1.4], 0.26, 10); q.use(M.PAINT, "#17191C"); [-0.75, 0.75].forEach((s) => { q.bar([s - 0.14, 0.42, -0.8], [s + 0.14, 0.42, -0.8], 0.42, 12); }); });
    for (let i = 0; i < 1 + lv; i++) mower(-20 + i * 4.6, 11.5, 0.2 - i * 0.15);
    // Glasshouses
    const glass = (x, z, L) => { through(g, (q) => { q.use(M.CLEAR, "#CFE6E2", 0.3); [[-3, 3], [3, -3]].forEach(([a]) => q.quad([x + a, 0.4, z - (a > 0 ? -L / 2 : L / 2)], [x + a, 0.4, z + (a > 0 ? -L / 2 : L / 2)], [x + a, 2.6, z + (a > 0 ? -L / 2 : L / 2)], [x + a, 2.6, z - (a > 0 ? -L / 2 : L / 2)])); q.quad([x - 3, 2.6, z - L / 2], [x - 3, 2.6, z + L / 2], [x, 4.3, z + L / 2], [x, 4.3, z - L / 2]); q.quad([x + 3, 2.6, z + L / 2], [x + 3, 2.6, z - L / 2], [x, 4.3, z - L / 2], [x, 4.3, z + L / 2]); }); g.use(M.BRICK, bricks[1]); [[x - 3.1, z - L / 2, x - 2.9, z + L / 2], [x + 2.9, z - L / 2, x + 3.1, z + L / 2]].forEach(([a, b, c, d]) => g.box(a, 0, b, c, 0.5, d)); g.use(M.PAINT, "#F4F6F4"); const m = Math.round(L / 2); for (let i = 0; i <= m; i++) { const Z = z - L / 2 + (i * L) / m; g.pipe([[x - 3, 0.4, Z], [x - 3, 2.6, Z], [x, 4.3, Z], [x + 3, 2.6, Z], [x + 3, 0.4, Z]], 0.045, 4); } for (let i = 0; i < 3; i++) [-1.5, 1.5].forEach((u) => flowers(g, x + u, z - L / 2 + 2 + i * (L / 3), 1.6, L / 3 - 1.4, i + 4)); };
    glass(17, -8, 16); if (lv >= 2) glass(25, -8, 16);
    // Sand, topsoil and lighting rigs for the winter
    [["#D8C49A", 8, 14], ["#5C4632", 15, 15], ["#E4DFD2", 22, 14]].slice(0, 1 + lv).forEach(([c, x, z], i) => { g.use(M.CONCRETE, "#B4B4B0"); g.box(x - 3.2, 0, z - 3.4, x + 3.2, 1.3, z - 3); [-3.2, 3.2].forEach((s) => g.box(x + s - 0.15, 0, z - 3, x + s + 0.15, 1.3, z + 2.6)); g.use(M.SOIL, c); g.ball(x, 0.1, z - 0.4, 2.8, 1.9, 2.5, 12, 6, 0.25, i); });
    if (lv >= 3) for (let k = 0; k < 2; k++) { const z = 24 + k * 4; g.use(M.STEEL, "#D9DDE0"); g.box(-26, 2.1, z - 0.15, -6, 2.35, z + 0.15, { bottom: true }); [-24, -8].forEach((x) => { g.bar([x, 0.4, z - 0.8], [x, 2.1, z], 0.07, 5); g.bar([x, 0.4, z + 0.8], [x, 2.1, z], 0.07, 5); }); g.use(M.GLOW, "#FFC46B", 1); for (let i = 0; i < 9; i++) g.box(-25 + i * 2.2, 1.95, z - 0.25, -23.9 + i * 2.2, 2.08, z + 0.25, { bottom: true }); } else { tree(out, -24, 24, 8); tree(out, -14, 26, 8, 1); }
    car(g, 20, 25, Math.PI / 2, "#F2F4F2", 2, 0.05); lampPost(out, 5, 27); bin(g, 1, 10); greenEdge(out, "b", 7);
  },
};
