/**
 * site.js — what the club can build on its plots, one function per building.
 * Each draws on a 70 × 70 m plot in its own frame: the front looks along +z,
 * ±31 m is the plot inside its paths. `lv` is the building's level, `o` has
 * the club: { home: [colour, colour], name, seed }.
 */
import { M } from "./materials";
import { mixC, rnd, tone } from "./geo";
import { putText } from "./glyphs";
import { readable } from "./spec";
import { shield } from "./facade";
import {
  FLOOR as F, awning, bench, bin, car, CAR_PAINT, door, fence, festoon, flagpole, flatRoof, floodPole, hedge, lampPost, lerp, marquee, miniPitch, parasol, pick, pitched, planter, put, ribbon, sides, sign, through, tree, walls, win, windows,
} from "./kit";
import { R, second, paved, lawn, tarmac, bays, block, forecourt, greenEdge, bricks, k2, shirt, picnic, banner } from "./siteKit";
import { MORE } from "./siteMore";

export const SITE = {
  trainingGround(out, lv, o) {
    const g = out.solid;
    g.use(M.TURF, "#3F5629");
    g.floor(-R - 1.5, -R - 1.5, R + 1.5, R + 1.5, 0.05);
    miniPitch(g, 0, 9.5, 60, 40, { bands: 12 });
    fence(g, [[-31, -11.5], [31, -11.5], [31, 30.6], [-31, 30.6], [-31, -11.5]], lv >= 4 ? 3.2 : 1.1, { kind: lv >= 4 ? "mesh" : "rail", color: lv >= 4 ? "#2B4A38" : "#E6E8E8" });
    // Cones, mannequins and a small goal set out for a session
    for (let i = 0; i < 7; i++) {
      g.use(M.PAINT, i % 2 ? "#F08A24" : "#F2D43A");
      g.cyl(-18 + i * 1.6, 2 + (i % 3) * 1.4, 0.1, 0.42, 0.17, 0.03, 7);
    }
    for (let i = 0; i < 4; i++) {
      const x = 13 + i * 0.95;
      g.use(M.PAINT, o.home[0]);
      g.ball(x, 1.62, 16, 0.14, 0.17, 0.12, 7, 5);
      g.box(x - 0.24, 0.55, 15.94, x + 0.24, 1.42, 16.06);
      g.use(M.STEEL, "#C9CED2");
      g.bar([x, 0, 16], [x, 0.6, 16], 0.03, 4);
    }
    // The building behind: hut → pavilion → performance centre
    const n = lv >= 6 ? 2 : 1, w = Math.min(54, 17 + lv * 4);
    if (lv < 3) {
      walls(g, -14, -21, w, 9, 3, M.BRICK, bricks[1]);
      sides(g, -14, -21, w, 9, (q, L, s) => { windows(q, L, 1, { gap: 3.4, skip: (f, i, m) => s === 0 && i === m >> 1 }); if (s === 0) door(q, 0, 1.3, 2.2, { canopy: o.home[0] }); });
      pitched(g, -14, -21, w, 9, 3, 2.3, { color: "#4C5157", mat: M.SHEET, wallMat: M.WOOD, wall: "#9C7A56" });
    } else {
      const h = block(g, 0, -21.5, w, 13, n, { mat: M.WOOD, color: "#A98259", glass: [0], trim: "#F0F0EC", solar: lv >= 7, fh: 4 });
      g.at(0, 0, -15, 0, (q) => {
        sign(q, "TRAINING CENTRE", -w * 0.2, h - 0.55 + 1.0, 0.8, w * 0.5, { bg: o.home[0], color: second(o), exact: true });
        shield(q, w / 2 - 3, h - 2.4, 0.3, 1.5, o);
      });
    }
    if (lv >= 8) {
      // an indoor pitch under a fabric arch, along the back fence
      g.use(M.FABRIC, "#F0F1EF");
      g.sheet(20, 12, (s, t) => { const a = t * Math.PI; return [lerp(-R, R, s), Math.sin(a) * 5.2, -31.5 + 3.6 + Math.cos(a) * 3.4]; });
    }
    if (lv >= 3) [[-30, -10, 0.6], [30, -10, -0.6], [-30, 29.5, 2.5], [30, 29.5, -2.5], ...(lv >= 6 ? [[0, -10.5, 0], [0, 30, Math.PI]] : [])].forEach(([x, z, a]) => floodPole(out, x, z, 13, a));
    if (lv < 3) for (let i = 0; i < 4; i++) tree(out, 6 + i * 7, -24, 8, i % 2);
  },

  trainingPitch(out, lv, o) {
    const g = out.solid;
    g.use(M.TURF, "#3F5629");
    g.floor(-R - 1.5, -R - 1.5, R + 1.5, R + 1.5, 0.05);
    miniPitch(g, 0, 0, 60, 42, { bands: 10, a: "#34502A", b: "#3F5C2F" });
    fence(g, [[-31, -23], [31, -23], [31, 23], [-31, 23], [-31, -23]], lv >= 2 ? 3.4 : 1.05, { kind: lv >= 2 ? "mesh" : "rail", color: lv >= 2 ? "#2B4A38" : "#ECEEEE" });
    // Kit store and a bench under a roof
    g.use(M.SHEET, tone(o.home[0], 0.8));
    g.block(-23, 0, -27.4, 6.1, 2.6, 2.4);
    g.at(4, 0, -25.6, 0, (q) => {
      q.use(M.CONCRETE, "#B4B4B0"); q.box(-6, 0, -2, 6, 0.12, 1.2);
      q.use(M.SEAT, o.home[0]); for (let i = 0; i < 10; i++) q.box(-5 + i * 1.08, 0.4, -1, -4.5 + i * 1.08, 0.85, -0.5);
      q.use(M.STEEL, "#D9DDE0");
      q.box(-6, 2.4, -1.9, 6, 2.5, 1, { bottom: true });
      [-5.9, 0, 5.9].forEach((x) => q.box(x - 0.06, 0, -1.8, x + 0.06, 2.4, -1.7));
      through(q, (c) => c.use(M.CLEAR, "#BCD3DE", 0.3).quad([-6, 0.1, -1.75], [6, 0.1, -1.75], [6, 2.4, -1.75], [-6, 2.4, -1.75]));
    });
    if (lv >= 2) [[-30.5, -22.5, 0.8], [30.5, -22.5, -0.8], [-30.5, 22.5, 2.3], [30.5, 22.5, -2.3]].forEach(([x, z, a]) => floodPole(out, x, z, 12, a));
    if (lv >= 3)
      for (let r = 0; r < 4; r++) {
        g.use(M.STEP, "#B0B0AC");
        g.box(-16, 0, 24.4 + r * 0.85, 16, 0.4 + r * 0.38, 25.25 + r * 0.85);
        for (let i = 0; i < 28; i++) { g.use(M.SEAT, i % 9 < 2 ? second(o) : o.home[0]); g.box(-15.4 + i * 1.1, 0.4 + r * 0.38, 24.75 + r * 0.85, -14.9 + i * 1.1, 0.95 + r * 0.38, 25.15 + r * 0.85); }
      }
    for (let i = 0; i < 6; i++) tree(out, 10 + i * 4, -29, 7, i % 3);
  },

  youthAcademy(out, lv, o) {
    const g = out.solid;
    paved(g);
    const n = Math.min(3, 1 + Math.floor(lv / 3)), w = 26 + Math.min(28, lv * 3);
    const h = block(g, 0, -17, w, 13, n, { mat: M.BRICK, color: bricks[2], punched: true, gap: 3.1, trim: "#F2F1EC", solar: lv >= 5, canopy: o.home[0], skip: (f, i, m) => f === 0 && Math.abs(i - (m - 1) / 2) < 1 });
    // Coloured panels between the windows, and wings as it grows
    g.at(0, 0, -10.45, 0, (q) => {
      const c = [o.home[0], "#F0B93A", "#3C8FB5", "#5BA35C"];
      const m = Math.floor((w - 1) / 3.1);
      for (let f = 0; f < n; f++) for (let i = 0; i < m - 1; i++) if (rnd(i, f, 4) > 0.45) { q.use(M.PAINT, c[(i + f) % 4]); q.box((i - (m - 2) / 2) * 3.1 - 0.45, f * F + 0.9, 0, (i - (m - 2) / 2) * 3.1 + 0.45, f * F + 2.6, 0.08); }
      sign(q, "ACADEMY", 0, h + 0.15, 0.95, 16, { bg: o.home[0], color: second(o), exact: true });
    });
    if (lv >= 4) block(g, -w / 2 - 1, -4, 9, 14, Math.max(1, n - 1), { mat: M.WOOD, color: "#B28A5E", glass: [0, 3], door: false, green: true, plant: 0 });
    miniPitch(g, 8, 14, 40, 26, { bands: 8, a: "#2F5A38", b: "#34633E", goal: 3.6, line: 0.1 });
    fence(g, [[-12.6, 0.6], [28.6, 0.6], [28.6, 27.6], [-12.6, 27.6], [-12.6, 0.6]], 2.4, { kind: "mesh", color: "#2B4A38" });
    if (lv >= 6) [[-12.6, 0.6, 0.7], [28.6, 0.6, -0.7], [-12.6, 27.6, 2.4], [28.6, 27.6, -2.4]].forEach(([x, z, a]) => floodPole(out, x, z, 9, a));
    lawn(g, -29, 6, -16, 27);
    tree(out, -26, 11, 8); tree(out, -20, 22, 7, 1);
    [[-17.5, 3], [-22, 3]].forEach(([x, z]) => bench(g, x, z, 0));
    greenEdge(out, "b", 8);
  },

  medicalCentre(out, lv, o) {
    const g = out.solid;
    paved(g);
    const n = lv >= 7 ? 3 : lv >= 3 ? 2 : 1, w = 26 + lv * 1.6;
    const h = block(g, -2, -9, w, 18, n, { color: "#EDF0F1", trim: "#FFFFFF", tint: "#4F7484", glass: lv >= 5 ? [0] : [], solar: lv >= 6, plant: 3 });
    g.at(-2, 0, 0.05, 0, (q) => {
      // The canopy the ambulance pulls up under
      q.use(M.PAINT, "#F4F6F6");
      q.box(-6, 3.2, 0, 6, 3.6, 6.5, { bottom: true });
      q.use(M.PAINT, "#C8333B"); q.box(-6.03, 3.3, 6.45, 6.03, 3.5, 6.56);
      [-5.5, 5.5].forEach((x) => { q.use(M.STEEL, "#D9DDE0"); q.bar([x, 0, 6], [x, 3.2, 6], 0.13, 8); });
      const cross = (x, y, s, z) => { q.use(M.GLOW, "#D7323C", 0.9); q.box(x - s * 0.17, y - s / 2, z, x + s * 0.17, y + s / 2, z + 0.14); q.box(x - s / 2, y - s * 0.17, z, x + s / 2, y + s * 0.17, z + 0.14); };
      cross(-w / 2 + 2.6, h - 1.8, 2.2, 0.3);
      sign(q, "MEDICAL CENTRE", 3, h + 0.05, 0.75, 14, { bg: "#C8333B", exact: true, z: 0.2 });
    });
    if (lv >= 4) { g.use(M.PAINT, "#9FD0DA"); g.box(-2 - w / 2 - 7, 0, -14, -2 - w / 2, 3.4, -3, { top: false }); flatRoof(g, -5.5 - w / 2, -8.5, 7, 11, 3.4, { plant: 0, green: true }); }
    // Ambulance
    tarmac(g, -R, 9.5, R, 19);
    car(g, -2, 4, Math.PI / 2, "#F2F4F2", 2, 0.05);
    g.at(-2, 0.05, 4, Math.PI / 2, (q) => { q.use(M.GLOW, "#3C78E8", 1); q.box(-0.6, 2.05, 0.6, 0.6, 2.24, 0.85); q.use(M.PAINT, "#E0C22E"); [1, -1].forEach((s) => q.box(s * 0.905, 0.85, -2.2, s * 0.93, 1.1, 1.6)); });
    bays(g, -R + 2, R - 2, 19, 1, o, 0.35, lv);
    tree(out, 24, -4, 8); tree(out, 26, 4, 7, 1); greenEdge(out, "b");
  },

  scoutingNetwork(out, lv, o) {
    const g = out.solid;
    paved(g, "#8F8C85");
    const n = 1 + Math.min(3, Math.floor((lv + 1) / 3));
    const h = block(g, 0, -8, 24 + lv, 14, n, { mat: M.WOOD, color: "#8D6F55", trim: "#2F3A44", glass: [0], tint: "#3F5264", canopy: "#2F3A44", green: true, plant: 1 });
    // Dishes and a mast on the roof
    for (let i = 0; i < Math.min(4, 1 + Math.floor(lv / 2)); i++) {
      const x = -8 + i * 5;
      g.use(M.STEEL, "#C9CED2"); g.bar([x, h, -10], [x, h + 1.7, -10], 0.09, 6);
      g.use(M.PAINT, "#F1F2F2");
      g.sheet(14, 4, (s, t) => { const a = s * Math.PI * 2, r = t * 1.35; return [x + Math.cos(a) * r, h + 2.0 + Math.sin(a) * r * 0.8 + t * t * 0.25, -9.8 + Math.sin(a) * r * -0.55 + t * t * 0.4]; }, { close: true });
      g.use(M.STEEL, "#59616A"); g.bar([x, h + 2, -9.8], [x, h + 2.9, -8.6], 0.035, 4);
    }
    g.use(M.STEEL, "#C23B3B");
    g.bar([9, h, -12], [9, h + 8 + lv * 0.5, -12], 0.14, 6, 0.04);
    [2, 4, 6].forEach((k) => g.bar([8, h + k, -12], [10, h + k, -12], 0.03, 4));
    g.use(M.GLOW, "#FF4A3C", 1); g.ball(9, h + 8.1 + lv * 0.5, -12, 0.16, 0.16, 0.16, 6, 4);
    g.at(0, 0, -0.95, 0, (q) => sign(q, "SCOUTING", 0, h + 0.1, 0.85, 12, { bg: "#2F3A44", exact: true, z: 0.2 }));
    // A turning globe of steel hoops in the forecourt
    g.use(M.CONCRETE, "#B5B3AC"); g.cyl(0, 13, 0, 0.8, 2.6, 2.4, 20);
    g.use(M.STEEL, tone(o.home[0], 0.95));
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI, pts = []; for (let i = 0; i <= 18; i++) { const b = (i / 18) * Math.PI * 2; pts.push([Math.cos(a) * Math.cos(b) * 2, 3 + Math.sin(b) * 2, 13 + Math.sin(a) * Math.cos(b) * 2]); } g.pipe(pts, 0.05, 5); }
    [-1.2, 0, 1.2].forEach((y) => { const r = Math.sqrt(4 - y * y), pts = []; for (let i = 0; i <= 18; i++) { const b = (i / 18) * Math.PI * 2; pts.push([Math.cos(b) * r, 3 + y, 13 + Math.sin(b) * r]); } g.pipe(pts, 0.05, 5); });
    lawn(g, -29, 6, -12, 28); lawn(g, 12, 6, 29, 28);
    tree(out, -22, 14, 8); tree(out, 21, 20, 8, 1); tree(out, 25, 11, 6); greenEdge(out, "b");
  },

  commercialDept(out, lv, o) {
    const g = out.solid;
    paved(g, "#878B8E");
    const n = 3 + lv, w = 24, d = 18;
    block(g, -4, -9, w + 12, d + 5, 1, { fh: 4.4, glass: [0, 1, 3], tint: "#4B5E6E", trim: "#DDE1E3", canopy: "#2B333B", plant: 0, green: true });
    g.at(-4, 4.4, -9, 0, (q) => {
      const h = n * F;
      q.use(M.PAINT, "#DDE1E3"); q.box(-w / 2, 0, -d / 2, w / 2, h, d / 2, { top: false });
      sides(q, 0, 0, w, d, (s, L, i) => {
        s.use(M.GLAZE, i % 2 ? "#3E566B" : "#48637A");
        s.quad([-L / 2 + 0.1, 0.1, 0.05], [L / 2 - 0.1, 0.1, 0.05], [L / 2 - 0.1, h, 0.05], [-L / 2 + 0.1, h, 0.05]);
        s.use(M.STEEL, "#D3D9DD");
        for (let f = 1; f <= n; f++) s.box(-L / 2 - 0.3, f * F - 0.12, 0, L / 2 + 0.3, f * F + 0.06, 0.5, { bottom: true });
        const m = Math.round(L / 3);
        for (let k = 0; k <= m; k++) s.box(-L / 2 + (L * k) / m - 0.09, 0, 0, -L / 2 + (L * k) / m + 0.09, h, 0.42);
        if (i === 0 || i === 2) { shield(s, -L / 2 + 3.6, h - 3.2, 0.6, 2.2, o); }
        if (i === 0) sign(s, o.name, 2.4, h - 2.6, 1.25, L - 8, { bg: tone(o.home[0], 0.9), color: second(o), z: 0.5 });
      });
      flatRoof(q, 0, 0, w, d, h, { trim: "#DDE1E3", plant: 4, solar: lv >= 4, seed: 5 });
    });
    [-9, 0, 9].forEach((x, i) => flagpole(out, x - 4, 19, 9, i === 1 ? second(o) : o.home[0], i === 1 ? o.home[0] : null));
    // A shallow pool by the door
    g.use(M.CONCRETE, "#C5C6C4"); g.box(15, 0, 5, 29, 0.45, 17);
    g.use(M.WATER, "#1F3F4A"); g.floor(15.5, 5.5, 28.5, 16.5, 0.47);
    planter(out, 22, 22, 9, 2.2); planter(out, -25, 14, 2.2, 9); tree(out, 27, -20, 9, 1); tree(out, 27, -10, 9, 1); tree(out, -28, -22, 9, 1);
    [[-14, 13], [8, 13]].forEach(([x, z]) => bench(g, x, z, 0));
    lampPost(out, -R + 1, R - 2); lampPost(out, R - 1, R - 2);
  },

  fanShop(out, lv, o) {
    const g = out.solid;
    paved(g);
    const w = 26 + lv * 2.4, n = lv >= 6 ? 2 : 1, h = 4.6 * n;
    walls(g, 0, -11, w, 18, h, M.PAINT, "#EFEDE7");
    sides(g, 0, -11, w, 18, (q, L, i) => {
      if (i === 0) {
        q.use(M.GLAZE, "#6B7C88"); q.quad([-L / 2 + 0.6, 0.3, 0.05], [L / 2 - 0.6, 0.3, 0.05], [L / 2 - 0.6, 3.3, 0.05], [-L / 2 + 0.6, 3.3, 0.05], { v0: 0.6 });
        if (n > 1) { q.quad([-L / 2 + 0.6, 5, 0.05], [L / 2 - 0.6, 5, 0.05], [L / 2 - 0.6, 8.3, 0.05], [-L / 2 + 0.6, 8.3, 0.05], { v0: 0.6 }); }
        // Shirts in the window
        const m = Math.floor((L - 8) / 3);
        for (let k = 0; k < m; k++) { const x = (k - (m - 1) / 2) * 3 + (k >= m / 2 ? 1.6 : -1.6); shirt(q, x, 1.75, 0.12, 0.55, k % 3 === 1 ? second(o) : o.home[0], k % 3 === 1 ? o.home[0] : second(o)); }
        q.use(M.PAINT, o.home[0]); q.box(-L / 2 - 0.2, 3.45, 0, L / 2 + 0.2, 4.7, 0.5, { bottom: true });
        sign(q, "CLUB SHOP", 0, 4.08, 0.72, 12, { bare: true, z: 0.5, color: readable("#FFFFFF", o.home[0]), exact: true });
        door(q, 0, 2.8, 2.8, { glass: true });
        awning(q, -L / 2 + 0.6, -2.4, 3.4, 2.1, o.home[0], second(o)); awning(q, 2.4, L / 2 - 0.6, 3.4, 2.1, o.home[0], second(o));
      } else if (i !== 2) ribbon(q, -L / 2 + 1.2, L / 2 - 1.2, 2.2, 3.4);
    });
    flatRoof(g, 0, -11, w, 18, h, { trim: tone(o.home[0], 0.85), plant: 2, solar: lv >= 5 });
    // The big shirt on the roof
    g.at(-w / 2 + 6, h + 0.7, -4, 0, (q) => { q.use(M.STEEL, "#59616A"); q.box(-0.12, 0, -0.3, 0.12, 1.4, -0.1); q.box(-1.2, 0, -0.3, -1, 1.4, -0.1); q.box(1, 0, -0.3, 1.2, 1.4, -0.1); shirt(q, 0, 3.2, 0, 2.1, o.home[0], second(o)); });
    for (let i = 0; i < 3; i++) { g.use(M.STEEL, "#C9CED2"); const x = 14 + i * 1.3; g.pipe([[x, 0, 6], [x, 0.85, 6], [x, 0.85, 7.4], [x, 0, 7.4]], 0.04, 5); }
    forecourt(out, o, R - 4, 3);
    [-22, -8, 8, 22].forEach((x, i) => { g.use(M.CONCRETE, "#B9B6AE"); g.cyl(x, 14, 0, 0.45, 1.5, 1.5, 16); tree(out, x, 14, 8, i % 2, 0.3); });
    [-15, 0, 15].forEach((x, i) => flagpole(out, x, 20, 7, i === 1 ? second(o) : o.home[0], i === 1 ? o.home[0] : null));
    g.use(M.PAINT, tone(o.home[0], 0.8)); g.floor(-2.2, -1.6, 2.2, R + 1.4, 0.08);
    greenEdge(out, "b");
  },

  hospitality(out, lv, o) {
    const g = out.solid;
    paved(g, "#9E9789");
    const w = 34 + lv * 1.6, n = lv >= 5 ? 2 : 1, h = 4.6 * n;
    walls(g, 0, -11, w, 18, h, M.STONE, "#CFC4AE");
    sides(g, 0, -11, w, 18, (q, L, i) => {
      if (i === 2) return windows(q, L, n, { fh: 4.6, gap: 4 });
      q.use(M.GLAZE, "#5D5A52"); q.quad([-L / 2 + 0.7, 0.2, 0.06], [L / 2 - 0.7, 0.2, 0.06], [L / 2 - 0.7, h - 0.4, 0.06], [-L / 2 + 0.7, h - 0.4, 0.06]);
      q.use(M.PAINT, "#B9954A"); for (let k = 0; k <= Math.round(L / 4); k++) { const x = -L / 2 + 0.7 + ((L - 1.4) * k) / Math.round(L / 4); q.box(x - 0.1, 0, 0, x + 0.1, h, 0.28); }
      if (n > 1) q.box(-L / 2, 4.4, 0, L / 2, 4.75, 1.8, { bottom: true });
    });
    // A roof like a wing, held on slim gold columns
    g.use(M.RIBS, "#E9E6DE");
    g.sheet(24, 8, (s, t) => [lerp(-w / 2 - 3, w / 2 + 3, s), h + 0.5 + Math.sin(s * Math.PI) * 1.6 + t * 1.1, lerp(-21.5, 4.5, t)]);
    g.use(M.PAINT, "#C7A15A");
    g.sheet(24, 1, (s, t) => [lerp(-w / 2 - 3, w / 2 + 3, s), h + 1.6 + Math.sin(s * Math.PI) * 1.6 - 0.3 * t, 4.52]);
    for (let k = 0; k <= 6; k++) { const s = k / 6, x = lerp(-w / 2 - 1, w / 2 + 1, s); g.bar([x, 0, 3.4], [x, h + 1.4 + Math.sin(s * Math.PI) * 1.5, 3.4], 0.13, 8); }
    g.at(0, 0, -2, 0, (q) => { door(q, 0, 3.4, 3, { glass: true, frame: "#B9954A" }); sign(q, "HOSPITALITY", 0, 3.75, 0.6, 12, { bg: "#22262B", color: "#E2C27A", exact: true, z: 0.1 }); });
    g.use(M.PAINT, "#7C1F2B"); g.floor(-1.7, -1.6, 1.7, 14, 0.09);
    [-2.3, 2.3].forEach((x) => fence(g, [[x, 5], [x, 14]], 0.95, { color: "#C7A15A" }));
    // Terrace
    g.use(M.WOOD, "#9C7650"); g.box(-27, 0, 7, -5, 0.22, 21); g.box(5, 0, 7, 27, 0.22, 21);
    for (let i = 0; i < 6; i++) parasol(g, (i < 3 ? -23 : 10) + (i % 3) * 6.6, 11 + (i % 2) * 5, "#F0EBDD", i % 2 ? "#F0EBDD" : o.home[0]);
    [-27.5, -4.5, 4.5, 27.5].forEach((x) => planter(out, x, 21.8, 1.5, 1.5, { tree: 3.6 }));
    festoon(out, [-27, 21], [-5, 21], 4); festoon(out, [5, 21], [27, 21], 4);
    lampPost(out, -5, 28); lampPost(out, 5, 28); hedge(g, -R, 26, -9, 26, 0.9); hedge(g, 9, 26, R, 26, 0.9);
    if (lv >= 7) { g.use(M.STONE, "#CFC4AE"); g.cyl(0, 24, 0, 0.6, 3.2, 3.2, 22); g.use(M.WATER, "#274E5A"); g.cyl(0, 24, 0.5, 0.62, 2.9, 2.9, 22); g.use(M.STONE, "#D8CEB9"); g.cyl(0, 24, 0.6, 1.9, 0.5, 0.3, 10); g.cyl(0, 24, 1.8, 2.0, 1.1, 1.2, 16); }
    greenEdge(out, "b", 9);
  },

  bar(out, lv, o) {
    const g = out.solid;
    paved(g, "#8D8274");
    const w = 17 + lv * 2.2, h = lv >= 3 ? 6.4 : 3.4, n = lv >= 3 ? 2 : 1;
    walls(g, -4, -12, w, 13, h, M.BRICK, bricks[1]);
    sides(g, -4, -12, w, 13, (q, L, i) => {
      if (i === 0) {
        q.use(M.PAINT, "#20382F"); q.box(-L / 2 + 0.2, 0, 0, L / 2 - 0.2, 3.3, 0.16);
        const m = Math.max(2, Math.floor((L - 4) / 3.2));
        for (let k = 0; k < m; k++) win(q, (k - (m - 1) / 2) * 3.2 + (k >= m / 2 ? 0.9 : -0.9), 0.9, 1.9, 1.55, { frame: "#D9B36A", glass: "#6B5A3C" });
        door(q, 0, 1.4, 2.35, { color: "#7A2A25", frame: "#D9B36A" });
        q.at(0, 0, 0.16, 0, (s) => sign(s, "SUPPORTERS BAR", 0, 2.95, 0.42, L - 2, { bare: true, color: "#E7C67C", exact: true }));
        for (let f = 1; f < n; f++) windows(q, L, 2, { from: 1, fh: 3.2, gap: 3.4 });
        // Hanging sign and baskets
        q.use(M.STEEL, "#23282D"); q.bar([L / 2 - 1, 3.9, 0], [L / 2 - 1, 3.9, 1.7], 0.05, 5);
        q.at(L / 2 - 1, 2.9, 1.1, Math.PI / 2, (s) => { s.use(M.PAINT, "#D9B36A"); s.box(-0.62, -0.62, -0.05, 0.62, 0.8, 0.05); shield(s, 0, 0.05, 0.06, 0.52, o); });
        for (let k = 0; k < 3; k++) { const x = -L / 2 + 2 + k * 3; q.use(M.LEAF, "#4E6E33"); q.ball(x, 2.55, 0.45, 0.4, 0.3, 0.35, 8, 5, 0.4, k); q.use(M.PAINT, "#D9435A"); for (let j = 0; j < 5; j++) q.ball(x + (rnd(j, k) - 0.5) * 0.6, 2.7 + rnd(k, j) * 0.15, 0.6 + rnd(j, 2) * 0.2, 0.08, 0.08, 0.08, 5, 3); }
      } else windows(q, L, n, { fh: 3.2, gap: 3.6 });
    });
    pitched(g, -4, -12, w, 13, h, 4, { color: "#59493F", wallMat: M.BRICK, wall: bricks[1], chimney: 0.36 });
    if (lv >= 4) { walls(g, -4 + w / 2 + 3.6, -13, 7.2, 9, 3.2, M.BRICK, bricks[0]); pitched(g, -0.4 + w / 2, -13, 7.2, 9, 3.2, 2, { color: "#59493F", wallMat: M.BRICK, wall: bricks[0] }); }
    // Beer garden
    g.use(M.GRAVEL, "#C2B394"); g.floor(-26, 0, 26, 25, 0.1);
    for (let i = 0; i < 4 + Math.min(8, lv * 2); i++) {
      const x = -22 + (i % 6) * 8.8, z = 5 + Math.floor(i / 6) * 10 + (i % 2) * 3.2;
      if (i % 3 === 2) picnic(g, x, z); else parasol(g, x, z, i % 2 ? "#2E6B4B" : o.home[0], "#F2EFE6");
    }
    festoon(out, [-26, 1], [0, 1]); festoon(out, [0, 1], [26, 1], 4.2); festoon(out, [-26, 24], [0, 24]); festoon(out, [0, 24], [26, 24]);
    fence(g, [[-26, 1], [-26, 25], [-3, 25]], 0.95, { kind: "picket", color: "#E8E6DE" }); fence(g, [[3, 25], [26, 25], [26, 1]], 0.95, { kind: "picket", color: "#E8E6DE" });
    if (lv >= 5) { g.use(M.WOOD, "#6E5238"); g.box(17, 0, -8, 26, 0.2, -1); [[17.2, -7.8], [25.8, -7.8], [17.2, -1.2], [25.8, -1.2]].forEach(([x, z]) => g.bar([x, 0, z], [x, 2.8, z], 0.09, 5)); pitched(g, 21.5, -4.5, 9, 7, 2.8, 1.6, { color: "#8E9A8A", mat: M.SHEET }); }
    for (let i = 0; i < 5; i++) { g.use(M.WOOD, "#8A6242"); g.cyl(-20 + i * 0.95, -4.4, 0, 0.95, 0.36, 0.36, 10); }
    greenEdge(out, "bl");
  },

  foodStand(out, lv, o) {
    const g = out.solid;
    paved(g);
    const menu = ["PIES", "BURGERS", "CHIPS", "COFFEE", "HOT DOGS", "PIZZA"], cols = ["#D9542E", o.home[0], "#2E7D6B", "#D79A2B", "#3C5F8C", "#8C3B5E"];
    const n = Math.min(6, lv + 1);
    for (let i = 0; i < n; i++) {
      const x = -20 + (i % 3) * 20, z = i < 3 ? -14 : 9, c = cols[i];
      if (i % 3 === 2) {
        // A street-food van
        g.at(x, 0, z, 0, (q) => {
          q.use(M.STEEL, c); q.box(-3.2, 0.6, -1.2, 3.2, 3, 1.2); q.use(M.STEEL, "#F1EFE8"); q.box(-3.22, 2.2, -1.22, 3.22, 3.05, 1.22);
          q.use(M.PAINT, "#17191C"); [[-2, 1], [2, 1], [-2, -1], [2, -1]].forEach(([a, b]) => q.bar([a, 0.4, b * 1.0], [a, 0.4, b * 1.22], 0.4, 10));
          q.use(M.GLOW, "#FFE3AE", 0.55); q.quad([-2.3, 1.5, 1.24], [1.6, 1.5, 1.24], [1.6, 2.6, 1.24], [-2.3, 2.6, 1.24]);
          q.use(M.STEEL, "#C9CED2"); q.box(-2.5, 1.38, 1.2, 1.8, 1.46, 1.75, { bottom: true });
          q.at(-0.35, 0, 1.2, 0, (s) => awning(s, -2.2, 2.2, 3.05, 1.5, c, "#F5F2EA"));
          sign(q, menu[i], 0, 3.45, 0.4, 5, { bg: "#23282D", exact: true, z: 1.0 });
        });
      } else {
        walls(g, x, z, 7, 4.4, 2.9, M.WOOD, "#C9A77C");
        sides(g, x, z, 7, 4.4, (q, L, s) => {
          if (s) return;
          q.use(M.GLOW, "#FFE3AE", 0.5); q.quad([-2.9, 1.1, 0.05], [2.9, 1.1, 0.05], [2.9, 2.5, 0.05], [-2.9, 2.5, 0.05]);
          q.use(M.STEEL, "#C9CED2"); q.box(-3.1, 1.0, 0, 3.1, 1.1, 0.65, { bottom: true });
          [-1.4, 1.4].forEach((u) => { q.use(M.PAINT, "#EFEDE7"); q.box(u - 0.05, 1.1, 0.02, u + 0.05, 2.5, 0.1); });
          awning(q, -3.4, 3.4, 2.95, 2.2, c, "#F5F2EA");
          sign(q, menu[i], 0, 3.45, 0.55, 6, { bg: c, exact: true, z: 0 });
        });
        flatRoof(g, x, z, 7, 4.4, 2.9, { parapet: 0.25, plant: 1, trim: c });
        g.use(M.STEEL, "#C4CACE"); g.cyl(x + 2.2, z - 1, 3, 4.6, 0.2, 0.2, 8); g.cyl(x + 2.2, z - 1, 4.6, 4.8, 0.34, 0.1, 8);
      }
      for (let k = 0; k < 2; k++) picnic(g, x - 3 + k * 6.4, z + 8.4);
      bin(g, x + 5.2, z + 4.6);
    }
    festoon(out, [-29, -4], [0, -4], 4.4); festoon(out, [0, -4], [29, -4], 4.4);
    lampPost(out, -R + 1, 28); lampPost(out, R - 1, 28); planter(out, 0, 27, 6, 1.6); greenEdge(out, "b");
  },

  toilets(out, lv, o) {
    const g = out.solid;
    paved(g);
    const w = 11 + lv * 7;
    walls(g, 0, -4, w, 8, 3.2, M.BRICK, "#B08A66");
    sides(g, 0, -4, w, 8, (q, L, i) => {
      if (i !== 0) { for (let k = 0; k < Math.floor(L / 2.6); k++) win(q, (k - (Math.floor(L / 2.6) - 1) / 2) * 2.6, 2.1, 1.5, 0.6, { bars: false, glass: "#8FA3AE" }); return; }
      [[-1, "GENTS", "#2F5D8C"], [1, "LADIES", "#A33C5F"]].forEach(([s, t, c]) => {
        const x = s * L * 0.28;
        q.use(M.PAINT, "#23282D"); q.quad([x - 1.1, 0, 0.03], [x + 1.1, 0, 0.03], [x + 1.1, 2.5, 0.03], [x - 1.1, 2.5, 0.03]);
        q.use(M.BRICK, "#A07C5A"); q.box(x - 1.9, 0, 1.6, x + 1.9, 2.2, 1.85);
        sign(q, t, x, 2.85, 0.32, 4, { bg: c, exact: true, z: 0.1 });
      });
      q.use(M.PAINT, "#23282D"); q.quad([-0.65, 0, 0.03], [0.65, 0, 0.03], [0.65, 2.3, 0.03], [-0.65, 2.3, 0.03]);
      sign(q, "ACCESS", 0, 2.75, 0.24, 2, { bg: "#2E7D6B", exact: true, z: 0.1 });
    });
    pitched(g, 0, -4, w, 8, 3.2, 1.5, { color: "#6E7A72", mat: M.SHEET, wallMat: M.BRICK, wall: "#B08A66" });
    g.use(M.STEEL, "#C9CED2"); for (let i = 0; i < lv * 2; i++) g.cyl(-w / 2 + 2 + i * 3.4, -5, 3.9, 5.1, 0.1, 0.1, 6);
    lawn(g, -28, 9, -6, 24); lawn(g, 6, 9, 28, 24);
    tree(out, -20, 16, 8); tree(out, 14, 15, 7, 1); tree(out, 23, 19, 8); [-3.5, 3.5].forEach((x) => bench(g, x, 14, Math.PI / 2 * (x > 0 ? -1 : 1)));
    lampPost(out, -4, 7); lampPost(out, 4, 7); greenEdge(out, "b");
  },

  ticketOffice(out, lv, o) {
    const g = out.solid;
    paved(g);
    const m = 3 + lv, w = m * 3.4 + 3;
    walls(g, 0, -12, w, 9, 4, M.PAINT, "#E9E7E0");
    sides(g, 0, -12, w, 9, (q, L, i) => {
      if (i) return windows(q, L, 1, {});
      for (let k = 0; k < m; k++) {
        const x = (k - (m - 1) / 2) * 3.4;
        q.use(M.GLOW, "#FFF0CF", 0.5); q.quad([x - 1, 1.1, 0.05], [x + 1, 1.1, 0.05], [x + 1, 2.5, 0.05], [x - 1, 2.5, 0.05]);
        q.use(M.PAINT, "#33404C"); q.box(x - 1.1, 1.0, 0, x - 1, 2.6, 0.14); q.box(x + 1, 1.0, 0, x + 1.1, 2.6, 0.14); q.box(x - 1.1, 2.5, 0, x + 1.1, 2.62, 0.14); q.box(x - 1.2, 0.95, 0, x + 1.2, 1.06, 0.5, { bottom: true });
        sign(q, String(k + 1), x, 2.92, 0.28, 1, { bg: o.home[0], exact: true });
      }
    });
    flatRoof(g, 0, -12, w, 9, 4, { trim: o.home[0], plant: 2, parapet: 1.3 });
    g.at(0, 0, -7.3, 0, (q) => sign(q, "TICKETS", 0, 4.65, 0.85, 9, { bare: true, color: readable("#FFFFFF", o.home[0]), exact: true }));
    // Canopy over the queues
    g.use(M.SHEET, "#D5D9DB"); g.quad([-w / 2, 3.35, 1], [w / 2, 3.35, 1], [w / 2, 3.75, -7.4], [-w / 2, 3.75, -7.4]);
    g.use(M.STEEL, "#59616A"); for (let k = 0; k <= Math.ceil(m / 2); k++) { const x = lerp(-w / 2 + 0.3, w / 2 - 0.3, k / Math.ceil(m / 2)); g.bar([x, 0, 0.6], [x, 3.4, 0.6], 0.08, 6); }
    for (let k = 0; k <= m; k++) { const x = (k - m / 2) * 3.4; fence(g, [[x, -6.2], [x, 6]], 1, { color: "#C9CED2" }); }
    if (lv >= 3) { // Turnstiles for collections, and a ticket machine row
      for (let i = 0; i < 4; i++) { g.use(M.PAINT, o.home[0]); g.block(-9 + i * 6, 0, 13, 0.9, 1.9, 0.7); g.use(M.SCREEN, "#9FD3F2", 1); g.quad([-9.3 + i * 6, 1.05, 13.37], [-8.7 + i * 6, 1.05, 13.37], [-8.7 + i * 6, 1.6, 13.37], [-9.3 + i * 6, 1.6, 13.37]); }
    }
    forecourt(out, o, R - 4, 2); [-24, 24].forEach((x) => { lawn(g, x - 4, -20, x + 4, 14); tree(out, x, -12, 8); tree(out, x, 4, 7, 1); }); greenEdge(out, "b");
  },

  carPark(out, lv, o) {
    const g = out.solid;
    tarmac(g, -R - 1, -R - 1, R + 1, R + 1);
    const deck = lv >= 3 ? Math.min(4, lv - 1) : 0;
    if (deck) {
      // Multi-storey over the back half
      const x0 = -29, x1 = 29, z0 = -30, z1 = 2, fh = 3.1;
      for (let f = 0; f <= deck; f++) {
        const y = f * fh;
        if (f) {
          g.use(M.CONCRETE, "#B9BAB7"); g.box(x0, y - 0.35, z0, x1, y, z1, { bottom: true });
          g.use(M.TARMAC, "#6B6E71"); g.floor(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, y + 0.02);
        }
        if (f < deck || true) sides(g, 0, (z0 + z1) / 2, x1 - x0, z1 - z0, (q, L, s) => {
          if (!f) return;
          q.use(M.STEEL, f % 2 ? o.home[0] : "#D9DDDE");
          for (let k = 0; k < Math.round(L / 0.8); k++) q.box(-L / 2 + k * 0.8 + 0.1, y - 0.3, 0.02, -L / 2 + k * 0.8 + 0.32, y + 1.15, 0.12);
          void s;
        });
        const top = f === deck;
        for (let i = 0; i < 20; i++) [z0 + 3.2, z1 - 3.2].forEach((z, k) => { if (rnd(i, f, k + lv) > (top ? 0.45 : 0.7)) return; car(g, x0 + 3 + i * 2.7, z, k ? 0 : Math.PI, pick(CAR_PAINT, rnd(i, f, k + 5)), rnd(i, k, f) > 0.55 ? 1 : 0, y + 0.03); });
      }
      g.use(M.CONCRETE, "#A9AAA7");
      for (let i = 0; i <= 7; i++) [z0 + 0.4, (z0 + z1) / 2, z1 - 0.4].forEach((z) => g.block(x0 + 0.5 + ((x1 - x0 - 1) * i) / 7, 0, z, 0.6, deck * fh, 0.6));
      // Stair tower with a P on it
      walls(g, 27, 4.6, 5, 5, deck * fh + 3, M.GLAZE, "#4D6272"); flatRoof(g, 27, 4.6, 5, 5, deck * fh + 3, { plant: 0, trim: o.home[0] });
      g.at(27, 0, 7.1, 0, (q) => sign(q, "P", 0, deck * fh + 1.2, 1.5, 3, { bg: "#2F6FAE", exact: true, z: 0.1 }));
      g.use(M.CONCRETE, "#A9AAA7"); g.quad([-29, 0.05, 14], [-24, 0.05, 14], [-24, fh, 2], [-29, fh, 2]); g.box(-24, 0, 2, -23.7, 1, 14);
      bays(g, -20, 24, 16, 1, o, 0.75, 3); bays(g, -28, 28, 30, -1, o, 0.8, 4);
    } else {
      [[-29.5, 1], [-14, -1], [-14, 1], [5, -1], [5, 1], [30, -1]].forEach(([z, d], i) => bays(g, -29, 29, z, d, o, 0.35 + lv * 0.17, i + 1));
      [-14, 5].forEach((z) => { for (let i = 0; i < 3; i++) { g.use(M.CONCRETE, "#B9BAB7"); g.box(-26 + i * 24, 0, z - 0.5, -20 + i * 24, 0.16, z + 0.5); tree(out, -23 + i * 24, z, 6.5, i % 2); } });
    }
    g.use(M.PAINT, "#E9E9E4"); [[-8, 12], [8, 12]].forEach(([x, z], i) => { const s = i ? 1 : -1; g.plate([[x + s * 1.6, z], [x, z - 0.8], [x, z + 0.8]], 0.12); g.floor(x - (s > 0 ? 2.4 : 0), z - 0.2, x + (s > 0 ? 0 : 2.4), z + 0.2, 0.12); });
    // Barrier and a sign by the way in
    g.use(M.PAINT, "#F0C230"); g.block(-4, 0, 31.2, 0.6, 1.1, 0.6); g.use(M.PAINT, "#E8E8E8"); g.bar([-4, 1, 31.2], [2, 1.1, 31.2], 0.06, 5); g.use(M.PAINT, "#C8333B"); [0.2, 0.5, 0.8].forEach((t) => g.bar([-4 + 6 * t, 1 + 0.1 * t, 31.2], [-3.4 + 6 * t, 1.01 + 0.1 * t, 31.2], 0.065, 5));
    g.use(M.STEEL, "#59616A"); g.bar([6, 0, 31.2], [6, 3, 31.2], 0.08, 6); g.at(6, 0, 31.2, 0, (q) => sign(q, "P", 0, 3.6, 0.9, 2, { bg: "#2F6FAE", exact: true }));
    [[-30, 13], [30, 13], [-30, -30], [30, -30]].forEach(([x, z], i) => !(deck && i > 1) && lampPost(out, x, z, 8, { yaw: i % 2 ? -Math.PI / 2 : Math.PI / 2 }));
  },

  fanZone(out, lv, o) {
    const g = out.solid;
    paved(g, "#8F8A86");
    g.use(M.TURF, "#4B6334"); g.floor(-22, -12, 22, 16, 0.1);
    // Stage with a screen and speakers
    g.at(0, 0, -23, 0, (q) => {
      const w = 15 + lv * 1.8, h = 6.5 + lv * 0.4;
      q.use(M.PAINT, "#23272C"); q.box(-w / 2, 0, -5, w / 2, 1.3, 3.4);
      q.use(M.STEEL, "#C9CED2");
      [-w / 2 + 0.3, w / 2 - 0.3].forEach((x) => [-4.6, 3].forEach((z) => { [[-0.25, -0.25], [0.25, -0.25], [0.25, 0.25], [-0.25, 0.25]].forEach(([a, b]) => q.bar([x + a, 1.3, z + b], [x + a, h + 1.6, z + b], 0.05, 4)); for (let k = 0; k < 7; k++) q.bar([x - 0.25, 1.3 + k * 1.1, z + 0.25], [x + 0.25, 2.4 + k * 1.1, z + 0.25], 0.03, 3); }));
      q.use(M.FABRIC, "#EDEEEE"); q.sheet(16, 4, (s, t) => [lerp(-w / 2 - 0.6, w / 2 + 0.6, s), h + 1.4 + Math.sin(s * Math.PI) * 1.9 - t * 0.5, lerp(-5.2, 4.2, t)]);
      const sw = w - 3, sh = h - 2.4;
      q.use(M.SCREEN, "#10243C", 1); q.quad([-sw / 2, 1.9, -4.2], [sw / 2, 1.9, -4.2], [sw / 2, 1.9 + sh, -4.2], [-sw / 2, 1.9 + sh, -4.2]);
      q.use(M.SCREEN, o.home[0], 0.9); q.quad([-sw / 2, 1.9, -4.15], [sw / 2, 1.9, -4.15], [sw / 2, 1.9 + sh * 0.32, -4.15], [-sw / 2, 1.9 + sh * 0.32, -4.15]);
      q.use(M.TEXT, "#FFFFFF", 1); putText(q, "MATCH DAY LIVE", [0, 1.9 + sh * 0.16, -4.1], [1, 0, 0], [0, 1, 0], sh * 0.13, sw * 0.9);
      shield(q, 0, 1.9 + sh * 0.68, -4.1, sh * 0.24, o);
      [-1, 1].forEach((s) => { q.use(M.PAINT, "#15181B"); for (let k = 0; k < 4; k++) q.box(s * (w / 2 - 1.7) - 0.6, 1.3 + k * 0.95, 1.6, s * (w / 2 - 1.7) + 0.6, 2.2 + k * 0.95, 2.6); q.use(M.GLOW, k2(s, o), 0.9); q.ball(s * (w / 2 - 1), h + 1, 2.8, 0.25, 0.25, 0.25, 7, 5); });
    });
    for (let i = 0; i < Math.min(3, 1 + Math.floor(lv / 2)); i++) { marquee(g, -26, -8 + i * 11, 1, 8, 3.8, i % 2 ? second(o) : o.home[0]); marquee(g, 26, -8 + i * 11, 1, 8, 3.8, i % 2 ? o.home[0] : "#F2EFE6"); }
    for (let i = 0; i < 4 + lv; i++) picnic(g, -16 + (i % 5) * 8, 4 + Math.floor(i / 5) * 7);
    [[-22, -12, 22, -12], [-22, 16, 22, 16], [-22, -12, -22, 16], [22, -12, 22, 16]].forEach(([a, b, c, d]) => festoon(out, [a, b], [c, d], 4.8));
    [-20, -10, 10, 20].forEach((x, i) => flagpole(out, x, 27, 8, i % 2 ? second(o) : o.home[0], i % 2 ? o.home[0] : null));
    if (lv >= 4) { g.use(M.PAINT, o.home[0]); g.at(0, 0, 27, 0, (q) => { const pts = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; pts.push([-Math.cos(a) * 5, Math.sin(a) * 5.4, 0]); } q.pipe(pts, 0.75, 10); sign(q, "FAN ZONE", 0, 5.6, 0.75, 8, { bg: second(o), color: readable(o.home[0], second(o)), exact: true, z: 0.6 }); }); }
  },

  museum(out, lv, o) {
    const g = out.solid;
    paved(g, "#A49C8C");
    const w = 28 + lv * 3, h = 7.4 + lv * 0.4, c = "#D8CDB6";
    walls(g, 0, -12, w, 18, h, M.STONE, c);
    sides(g, 0, -12, w, 18, (q, L, i) => {
      const n = Math.floor((L - 3) / 4.6);
      for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 4.6; if (i === 0 && Math.abs(x) < 9) continue; win(q, x, 1.4, 1.7, 3.8, { frame: "#EFE8D8" }); q.use(M.STONE, "#E5DCC8"); q.box(x - 1.3, 5.45, 0, x + 1.3, 5.75, 0.35, { bottom: true }); }
      q.use(M.STONE, "#E5DCC8"); q.box(-L / 2 - 0.3, h - 0.9, 0, L / 2 + 0.3, h - 0.3, 0.5, { bottom: true });
    });
    flatRoof(g, 0, -12, w, 18, h, { trim: "#E5DCC8", plant: 1, eave: 0.5 });
    // Portico: steps, columns, pediment
    g.use(M.STONE, "#DDD3BE"); for (let s = 0; s < 5; s++) g.box(-9.5 - (4 - s) * 0.45, 0, -3, 9.5 + (4 - s) * 0.45, 0.2 * (s + 1), 4.6 - s * 0.5);
    for (let k = 0; k < 6; k++) { const x = -7.8 + k * 3.12; g.use(M.STONE, "#EAE2D0"); g.block(x, 1, 1.4, 1.35, 0.3, 1.35); g.cyl(x, 1.4, 1.3, h - 0.9, 0.5, 0.42, 14); g.block(x, h - 0.9, 1.4, 1.25, 0.3, 1.25); }
    g.use(M.STONE, "#E5DCC8"); g.box(-9, h - 0.6, -3, 9, h + 0.7, 2.2, { bottom: true });
    g.slab([[-9.3, h + 0.7, 2.1], [9.3, h + 0.7, 2.1], [0, h + 3.7, 2.1]], [0, 0, -5], { convex: true });
    g.at(0, 0, 2.2, 0, (q) => { q.use(M.TEXT, "#5A4A2C"); putText(q, "CLUB MUSEUM", [0, h + 0.05, 0.05], [1, 0, 0], [0, 1, 0], 0.62, 15); shield(q, 0, h + 1.75, -0.04, 0.85, o); });
    g.at(0, 1, -2.95, 0, (q) => door(q, 0, 2.6, 3.8, { color: "#5A3A22", frame: "#E5DCC8" }));
    [-1, 1].forEach((s) => banner(g, s * (w / 2 - 3.4), -2.8, h - 1.4, 5, s > 0 ? second(o) : o.home[0], o));
    if (lv >= 3) { g.use(M.GLAZE, "#5C7180"); g.sheet(16, 6, (s, t) => { const a = t * Math.PI; return [lerp(-6, 6, s), h + 0.8 + Math.sin(a) * 2.6, -14 + Math.cos(a) * 4.4]; }); }
    // A cup on a plinth, and gardens
    g.use(M.STONE, "#CFC5B0"); g.block(0, 0, 16, 2.4, 1.6, 2.4);
    g.use(M.STEEL, "#D3A93F"); g.cyl(0, 16, 1.6, 1.9, 0.6, 0.45, 14); g.cyl(0, 16, 1.9, 2.4, 0.16, 0.2, 10); g.cyl(0, 16, 2.4, 4, 0, 0, 16, { r: (t) => 0.25 + 0.75 * Math.sqrt(t), nv: 6, top: false });
    [-1, 1].forEach((s) => { const p = []; for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI; p.push([s * (0.8 + Math.cos(a) * 0.55), 3.3 + Math.sin(a) * 0.5, 16]); } g.pipe(p, 0.08, 6); });
    lawn(g, -28, 9, -6, 26); lawn(g, 6, 9, 28, 26); [[-24, 22], [-24, 13], [24, 22], [24, 13]].forEach(([x, z]) => tree(out, x, z, 8, 1)); [-15, 15].forEach((x) => { planter(out, x, 17.5, 6, 3.4); bench(g, x, 21, 0); });
    lampPost(out, -4.5, 22); lampPost(out, 4.5, 22);
  },

  hotel(out, lv, o) {
    const g = out.solid;
    paved(g, "#8C8A85");
    const n = 5 + lv * 2, w = 36, d = 14, base = 4.8, h = n * 3.2;
    walls(g, 0, -10, w + 10, d + 12, base, M.STONE, "#C8BFAE");
    sides(g, 0, -10, w + 10, d + 12, (q, L, i) => { q.use(M.GLAZE, "#5F6468"); q.quad([-L / 2 + 1, 0.3, 0.06], [L / 2 - 1, 0.3, 0.06], [L / 2 - 1, base - 0.7, 0.06], [-L / 2 + 1, base - 0.7, 0.06], { v0: 0.6 }); if (i === 0) door(q, 0, 4, 3, { glass: true }); });
    flatRoof(g, 0, -10, w + 10, d + 12, base, { green: true, plant: 0, trim: "#E8E4DA" });
    g.at(0, base, -12, 0, (q) => {
      q.use(M.PAINT, "#EDE9E0"); q.box(-w / 2, 0, -d / 2, w / 2, h, d / 2, { top: false });
      sides(q, 0, 0, w, d, (s, L, i) => {
        if (i % 2) { ribbon(s, -1.4, 1.4, 0.6, h - 0.8, { step: 1.4 }); return; }
        const m = Math.floor(L / 3.4);
        for (let f = 0; f < n; f++)
          for (let k = 0; k < m; k++) {
            const x = (k - (m - 1) / 2) * 3.4, y = f * 3.2;
            s.use(M.GLAZE, "#4A5A66"); s.quad([x - 1.3, y + 0.35, 0.05], [x + 1.3, y + 0.35, 0.05], [x + 1.3, y + 2.75, 0.05], [x - 1.3, y + 2.75, 0.05], { v0: 0.5, u0: k * 3.2 });
            if (i === 0) { s.use(M.PAINT, "#D7D1C4"); s.box(x - 1.5, y + 0.05, 0, x + 1.5, y + 0.25, 1.35, { bottom: true }); s.use(M.STEEL, "#A7AEB3"); s.box(x - 1.5, y + 1.25, 1.27, x + 1.5, y + 1.32, 1.35); s.quad([x - 1.5, y + 0.25, 1.33], [x - 1.5, y + 1.25, 1.33], [x - 1.44, y + 1.25, 1.33], [x - 1.44, y + 0.25, 1.33]); s.quad([x + 1.44, y + 0.25, 1.33], [x + 1.44, y + 1.25, 1.33], [x + 1.5, y + 1.25, 1.33], [x + 1.5, y + 0.25, 1.33]); }
          }
      });
      q.use(M.PAINT, tone(o.home[0], 0.9)); q.box(-w / 2 - 0.25, 0, d / 2 - 3.6, -w / 2 + 2.6, h + 2.6, d / 2 + 0.6);
      "HOTEL".split("").forEach((c, i) => { q.use(M.TEXT, readable("#FFFFFF", o.home[0]), 1); putText(q, c, [-w / 2 + 1.18, h + 0.9 - i * 2.5, d / 2 + 0.66], [1, 0, 0], [0, 1, 0], 1.6); });
      flatRoof(q, 0, 0, w, d, h, { trim: "#F4F1EA", plant: 4, seed: 3 });
      if (lv >= 4) { q.use(M.GLAZE, "#4A5A66"); q.box(-9, h, -5, 12, h + 3.4, 3); flatRoof(q, 1.5, -1, 21, 8, h + 3.4, { plant: 0, trim: "#F4F1EA" }); }
    });
    // Porte-cochère and the drive
    tarmac(g, -R, 11, R, 21);
    g.use(M.PAINT, "#EDE9E0"); g.box(-7, 4, 2.9, 7, 4.6, 16, { bottom: true }); g.use(M.PAINT, "#C7A15A"); g.box(-7.05, 4.2, 15.95, 7.05, 4.4, 16.08);
    [-6, 6].forEach((x) => { g.use(M.STONE, "#C8BFAE"); g.block(x, 0, 15, 0.9, 4, 0.9); });
    car(g, -1, 13.4, Math.PI / 2, "#15191D", 1, 0.08); car(g, 15, 18, -Math.PI / 2, "#E8EAEA", 1, 0.08); bays(g, -28, -10, 28.5, -1, o, 0.7, lv); bays(g, 10, 28, 28.5, -1, o, 0.7, lv + 2);
    [-24, -14, 14, 24].forEach((x) => planter(out, x, 6.4, 2.2, 2.2, { tree: 5 }));
    lampPost(out, -9, 10); lampPost(out, 9, 10); [-3, 0, 3].forEach((x, i) => flagpole(out, x, 26, 8, i === 1 ? second(o) : o.home[0]));
  },

  communityHub(out, lv, o) {
    const g = out.solid;
    paved(g);
    const w = 20 + lv * 2.4;
    walls(g, -6, -11, w, 15, 3.6, M.WOOD, "#C79663");
    sides(g, -6, -11, w, 15, (q, L, i) => {
      if (i === 0) { q.use(M.GLAZE, "#66757E"); q.quad([-L / 2 + 1, 0.3, 0.05], [L / 2 - 1, 0.3, 0.05], [L / 2 - 1, 3, 0.05], [-L / 2 + 1, 3, 0.05], { v0: 0.6 }); door(q, 0, 2.2, 2.5, { glass: true }); const c = ["#E8663D", "#F0B93A", "#4AA3A0", "#7A5AA8", "#5BA35C"]; for (let k = 0; k < Math.floor(L / 2.4); k++) { q.use(M.PAINT, c[k % 5]); q.box(-L / 2 + 0.4 + k * 2.4, 0, 0.05, -L / 2 + 0.62 + k * 2.4, 3.5, 0.5); } } else windows(q, L, 1, { gap: 3 });
    });
    pitched(g, -6, -11, w, 15, 3.6, 5, { color: "#6A8A78", mat: M.SHEET, wallMat: M.GLAZE, wall: "#66757E", over: 1.2 });
    g.at(-6, 0, -2.2, 0, (q) => sign(q, "COMMUNITY HUB", 0, 3.35, 0.55, 13, { bg: "#E8663D", exact: true, z: 0.35 }));
    // Playground: slide tower, swings, soft surface
    g.use(M.PAINT, "#4AA3A0"); g.floor(6, 6, 29, 27, 0.1); g.use(M.PAINT, "#F0B93A"); { const p = []; for (let i = 0; i < 18; i++) p.push([15 + Math.cos(i / 18 * 6.283) * 4.5, 15 + Math.sin(i / 18 * 6.283) * 4.5]); g.plate(p, 0.13); }
    g.at(15, 0, 15, 0.4, (q) => { q.use(M.WOOD, "#A67B52"); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => q.bar([a, 0, b], [a, 3.4, b], 0.1, 6)); q.box(-1.1, 1.6, -1.1, 1.1, 1.75, 1.1, { bottom: true }); q.use(M.PAINT, "#E8663D"); [0, 1, 2, 3].forEach((k) => q.at(0, 0, 0, k * Math.PI / 2, (s) => s.tri([-1.4, 3.3, 1.4], [1.4, 3.3, 1.4], [0, 4.6, 0]))); q.use(M.PAINT, "#F0B93A"); q.sheet(4, 10, (s, t) => { const a = s * Math.PI; return [1.1 + t * 4, 1.75 - t * 1.6 + 0.3 * Math.pow(Math.abs(Math.cos(a)), 2), -Math.cos(a) * 0.42]; }); q.use(M.STEEL, "#C9CED2"); for (let k = 0; k < 5; k++) q.bar([-1.7 + k * 0.12, k * 0.36, -0.4], [-1.7 + k * 0.12, k * 0.36, 0.4], 0.035, 4); });
    g.at(24, 0, 20, 0, (q) => { q.use(M.PAINT, "#3C8FB5"); [-2.6, 2.6].forEach((x) => { q.bar([x, 0, -1.1], [x, 2.8, 0], 0.07, 6); q.bar([x, 0, 1.1], [x, 2.8, 0], 0.07, 6); }); q.bar([-2.6, 2.8, 0], [2.6, 2.8, 0], 0.07, 6); [-1.2, 1.2].forEach((x) => { q.use(M.STEEL, "#59616A"); q.bar([x - 0.25, 2.8, 0], [x - 0.25, 0.6, 0.2], 0.018, 3); q.bar([x + 0.25, 2.8, 0], [x + 0.25, 0.6, 0.2], 0.018, 3); q.use(M.PAINT, "#23272C"); q.box(x - 0.3, 0.55, 0.08, x + 0.3, 0.62, 0.36); }); });
    fence(g, [[5.5, 5.5], [29.5, 5.5], [29.5, 27.5], [5.5, 27.5], [5.5, 5.5]], 0.95, { kind: "picket", color: "#F4F2EA" });
    miniPitch(g, -14, 16.5, 28, 17, { a: "#2F5A38", b: "#34633E", bands: 6, goal: 2.6, line: 0.08 });
    if (lv >= 3) { lawn(g, 15, -22, 29, 0); for (let i = 0; i < 6; i++) { g.use(M.WOOD, "#8A6242"); g.block(19 + (i % 2) * 6, 0, -19 + Math.floor(i / 2) * 6.5, 4, 0.5, 2); g.use(M.LEAF, "#5E7F3C"); for (let k = 0; k < 4; k++) g.ball(17.6 + (i % 2) * 6 + k * 0.95, 0.65, -19 + Math.floor(i / 2) * 6.5, 0.4, 0.32, 0.5, 6, 4, 0.4, k + i); } } else { tree(out, 21, -18, 9); tree(out, 24, -7, 8, 1); }
    greenEdge(out, "b", 8);
  },

  clubhouse(out, lv, o) {
    const g = out.solid;
    paved(g, "#8D8274");
    const w = 22 + lv * 4, n = lv >= 3 ? 2 : 1, h = n * 3.3 + 0.2, c = lv >= 4 ? "#E9E3D5" : "#A8674A", mat = lv >= 4 ? M.PAINT : M.BRICK, roof = lv >= 3 ? "#4A5A52" : "#6B4A3A";
    walls(g, 0, -11, w, 13, h, mat, c);
    sides(g, 0, -11, w, 13, (q, L, i) => { windows(q, L, n, { fh: 3.3, gap: 3.3, skip: (f, k, m) => i === 0 && f === 0 && Math.abs(k - (m - 1) / 2) < 0.8 }); if (i === 0) door(q, 0, 2, 2.4, { color: tone(o.home[0], 0.75) }); });
    pitched(g, 0, -11, w, 13, h, 4.4, { color: roof, wallMat: mat, wall: c, chimney: 0.34 });
    // A gable over the door and a veranda right along the front
    g.at(0, 0, -4.4, 0, (q) => { q.use(mat, c); q.box(-3, h - 0.4, -1, 3, h + 1.2, 0.5); q.at(0, 0, 0, Math.PI / 2, (s) => pitched(s, 2, 0, 5, 6, h + 1.2, 2.2, { color: roof, wallMat: mat, wall: c })); shield(q, 0, h + 1.3, 0.6, 0.95, o); });
    g.use(M.WOOD, "#8A6242"); g.box(-w / 2, 0, -4.4, w / 2, 0.3, 0.6);
    g.use(M.SHEET, roof); g.quad([-w / 2 - 0.4, 2.6, 1], [w / 2 + 0.4, 2.6, 1], [w / 2 + 0.4, 3.25, -4.4], [-w / 2 - 0.4, 3.25, -4.4]);
    g.use(M.PAINT, "#F4F2EA"); g.box(-w / 2 - 0.4, 2.45, 0.92, w / 2 + 0.4, 2.65, 1.05); for (let k = 0; k <= Math.round(w / 4); k++) { const x = lerp(-w / 2 + 0.2, w / 2 - 0.2, k / Math.round(w / 4)); g.box(x - 0.09, 0.3, 0.3, x + 0.09, 2.6, 0.48); }
    g.at(0, 0, 1.06, 0, (q) => sign(q, ["CLUBHOUSE", "FUNCTION SUITE", "THE LOUNGE", "MEMBERS CLUB"][Math.min(3, lv - 1)], 0, 2.9, 0.42, 10, { bg: tone(o.home[0], 0.8), color: second(o), exact: true }));
    if (lv >= 2) { block(g, -w / 2 - 4.5, -12, 9, 11, 1, { mat, color: c, glass: [0, 3], door: false, plant: 0, trim: "#F4F2EA" }); }
    // Terrace, bowling green
    for (let i = 0; i < 3 + lv; i++) parasol(g, -w / 2 + 3 + i * 5, 6, o.home[0], second(o));
    lawn(g, -26, 12, 26, 28, 0.12, "#4A6A34"); hedge(g, -27, 11, -3, 11, 0.8); hedge(g, 3, 11, 27, 11, 0.8);
    flagpole(out, 28, 8, 9, o.home[0], second(o)); lampPost(out, -28.5, 10); [-20, 0, 20].forEach((x) => bench(g, x, 29.4, Math.PI)); greenEdge(out, "b", 9);
    if (lv >= 4) { g.use(M.STONE, "#CFC5B0"); g.cyl(0, 20, 0, 0.6, 2.6, 2.6, 20); g.use(M.WATER, "#274E5A"); g.cyl(0, 20, 0.5, 0.65, 2.3, 2.3, 20); g.use(M.STONE, "#DDD3BE"); g.cyl(0, 20, 0.6, 1.8, 0.3, 0.25, 8); g.cyl(0, 20, 1.7, 1.9, 0.9, 1.0, 14); }
  },

  changingRooms(out, lv, o) {
    const g = out.solid;
    paved(g);
    if (lv <= 2) {
      const w = lv === 1 ? 18 : 28;
      walls(g, 0, -8, w, 9, 3.1, lv === 1 ? M.CONCRETE : M.BRICK, lv === 1 ? "#B4AFA4" : bricks[0]);
      sides(g, 0, -8, w, 9, (q, L, i) => { if (i === 0) { [[-1, "HOME", o.home[0]], [1, "AWAY", "#5A646E"]].forEach(([s, t, c]) => { door(q, s * L * 0.26, 1.2, 2.2, { color: c }); sign(q, t, s * L * 0.26, 2.72, 0.3, 3, { bg: c, exact: true }); }); } for (let k = 0; k < Math.floor(L / 3); k++) { const x = (k - (Math.floor(L / 3) - 1) / 2) * 3; if (i === 0 && Math.abs(Math.abs(x) - L * 0.26) < 1.6) continue; win(q, x, 2.0, 1.6, 0.6, { bars: false, glass: "#8FA3AE" }); } });
      pitched(g, 0, -8, w, 9, 3.1, lv === 1 ? 1.2 : 2.4, { color: lv === 1 ? "#80868A" : "#5B4A40", mat: lv === 1 ? M.SHEET : M.TILE, wallMat: lv === 1 ? M.SHEET : M.BRICK, wall: lv === 1 ? "#9BA2A6" : bricks[0] });
    } else {
      const n = lv - 1, h = block(g, 0, -9, 38, 15, n, { mat: M.PAINT, color: "#E6E7E4", glass: lv >= 4 ? [0] : [], fins: lv >= 4 ? tone(o.home[0], 0.95) : null, canopy: o.home[0], solar: true, trim: "#33404C" });
      g.at(0, 0, -1.4, 0, (q) => { sign(q, "PLAYERS ENTRANCE", 0, 3.4, 0.4, 9, { bg: o.home[0], exact: true, z: 0.55 }); shield(q, -15, h - 2.2, 0.65, 1.5, o); });
    }
    // The path to the pitch, hedged and lined in club colours
    g.use(M.PAINT, tone(o.home[0], 0.85)); g.floor(-1.8, 1, 1.8, R + 1.4, 0.09); [-2.4, 2.4].forEach((x) => fence(g, [[x, 3], [x, 30]], 1, { color: "#E3E6E8" }));
    lawn(g, -28, 6, -6, 28); lawn(g, 6, 6, 28, 28); [[-22, 13], [-12, 23], [15, 12], [24, 22]].forEach(([x, z], i) => tree(out, x, z, 8, i % 2)); lampPost(out, -4, 4); lampPost(out, 4, 4); greenEdge(out, "b");
  },

  firstAid(out, lv, o) {
    const g = out.solid;
    paved(g);
    walls(g, 0, -4, 13, 8, 3.3, M.PAINT, "#F3F5F4");
    sides(g, 0, -4, 13, 8, (q, L, i) => {
      if (i === 0) { door(q, 0, 1.8, 2.4, { glass: true, canopy: "#2E9A5B" }); [-4, 4].forEach((x) => win(q, x, 1, 2, 1.3)); sign(q, "FIRST AID", 0, 3.95, 0.5, 7, { bg: "#2E9A5B", exact: true }); } else windows(q, L, 1, {});
      q.use(M.PAINT, "#2E9A5B"); q.box(-L / 2, 2.85, 0, L / 2, 3.05, 0.06);
    });
    flatRoof(g, 0, -4, 13, 8, 3.3, { trim: "#F3F5F4", plant: 1 });
    g.use(M.PAINT, "#2E9A5B"); g.box(-0.45, 3.4, -5.7, 0.45, 3.5, -2.3); g.box(-1.7, 3.4, -4.45, 1.7, 3.5, -3.55);
    car(g, 13, 2, 0, "#F2F4F2", 2, 0.05);
    lawn(g, -28, 6, -7, 26); lawn(g, 7, 10, 28, 26); tree(out, -20, 14, 8); tree(out, 20, 18, 8, 1); tree(out, -12, 21, 7); bench(g, 0, 10, Math.PI); lampPost(out, -5, 8); greenEdge(out, "blr");
  },

  policeBox(out, lv, o) {
    const g = out.solid;
    paved(g, "#8A8C8E");
    // A glazed cabin on a steel tower, blue and white bands
    g.use(M.STEEL, "#59616A"); [[-3, -3], [3, -3], [3, 3], [-3, 3]].forEach(([x, z], i, a) => { g.bar([x, 0, z - 6], [x * 0.9, 6, z * 0.9 - 6], 0.16, 7); const b = a[(i + 1) % 4]; g.bar([x, 0.2, z - 6], [b[0] * 0.9, 5.8, b[1] * 0.9 - 6], 0.07, 5); });
    g.use(M.CONCRETE, "#B9BAB7"); g.box(-4.6, 6, -10.6, 4.6, 6.35, -1.4, { bottom: true });
    g.use(M.PAINT, "#F1F3F4"); g.box(-3.8, 6.35, -9.8, 3.8, 9.5, -2.2, { top: false });
    sides(g, 0, -6, 7.6, 7.6, (q, L, i) => { q.use(M.GLAZE, "#43586A"); q.quad([-L / 2 + 0.2, 7.3, 0.05], [L / 2 - 0.2, 7.3, 0.05], [L / 2 - 0.2, 9.1, 0.05], [-L / 2 + 0.2, 9.1, 0.05], { v0: 0.7 }); for (let k = 0; k < 10; k++) { q.use(M.PAINT, k % 2 ? "#F1F3F4" : "#2A56A8"); q.quad([-L / 2 + (k * L) / 10, 6.6, 0.05], [-L / 2 + ((k + 1) * L) / 10, 6.6, 0.05], [-L / 2 + ((k + 1) * L) / 10, 7.0, 0.05], [-L / 2 + (k * L) / 10, 7.0, 0.05]); } if (i === 0) sign(q, "POLICE", 0, 9.75, 0.5, 5, { bg: "#2A56A8", exact: true }); });
    flatRoof(g, 0, -6, 7.6, 7.6, 9.5, { trim: "#2A56A8", plant: 1, parapet: 0.5 }); g.use(M.GLOW, "#4C86FF", 1); g.ball(0, 10.4, -2.4, 0.28, 0.3, 0.28, 8, 5);
    fence(g, [[-4.5, -1.5], [4.5, -1.5], [4.5, -10.5], [-4.5, -10.5], [-4.5, -1.5]].map(([x, z]) => [x, z]), 0.01, {}); g.at(0, 6.35, 0, 0, (q) => fence(q, [[-4.5, -1.5], [4.5, -1.5], [4.5, -10.5], [-4.5, -10.5], [-4.5, -1.5]], 1.05, { color: "#C9CED2" }));
    // Stairs up the side
    for (let k = 0; k < 20; k++) { g.use(M.STEEL, "#8B949B"); g.box(-9.6 + k * 0.26, k * 0.31, -3.4, -9.3 + k * 0.26, k * 0.31 + 0.06, -2.2, { bottom: true }); } g.use(M.STEEL, "#C9CED2"); [-3.4, -2.2].forEach((z) => { g.bar([-9.6, 0, z], [-4.4, 6.35, z], 0.06, 5); g.bar([-9.6, 1, z], [-4.4, 7.35, z], 0.04, 5); });
    walls(g, 13, -9, 12, 7, 3.2, M.BRICK, "#8E9296"); sides(g, 13, -9, 12, 7, (q, L, i) => { windows(q, L, 1, { skip: (f, k, m) => i === 0 && k === m >> 1 }); if (i === 0) door(q, 0, 1.3, 2.2, { color: "#2A56A8" }); }); flatRoof(g, 13, -9, 12, 7, 3.2, { trim: "#2A56A8" });
    tarmac(g, -R, 8, R, 24); [[-14, 13], [-9, 13], [6, 13]].forEach(([x, z], i) => { car(g, x, z, 0, "#F2F4F2", i === 2 ? 2 : 1, 0.08); g.at(x, 0.08, z, 0, (q) => { const H = i === 2 ? 2.06 : 1.46; q.use(M.GLOW, "#3C78E8", 1); q.box(-0.6, H, -0.35, 0.6, H + 0.15, -0.1); q.use(M.PAINT, "#2A56A8"); [1, -1].forEach((s) => q.box(s * 0.9, 0.55, -1.7, s * 0.925, 0.8, 1.2)); }); });
    lampPost(out, -20, 6); lampPost(out, 20, 6); greenEdge(out, "blr");
  },

  mediaCentre(out, lv, o) {
    const g = out.solid;
    paved(g, "#878B8E");
    const n = 1 + lv, h = block(g, -4, -10, 34, 16, n, { color: "#2D333A", trim: "#4C555E", glass: [0, 1], tint: "#465A74", canopy: "#C8333B", plant: 3 });
    g.at(-4, 0, -1.9, 0, (q) => { q.use(M.SCREEN, "#0B1626", 1); q.quad([-15, h - 4.6, 0.45], [-3, h - 4.6, 0.45], [-3, h - 0.8, 0.45], [-15, h - 0.8, 0.45]); q.use(M.SCREEN, "#C8333B", 1); q.quad([-15, h - 4.6, 0.48], [-3, h - 4.6, 0.48], [-3, h - 3.5, 0.48], [-15, h - 3.5, 0.48]); q.use(M.TEXT, "#FFFFFF", 1); putText(q, "ON AIR", [-9, h - 4.05, 0.52], [1, 0, 0], [0, 1, 0], 0.55, 8); shield(q, -9, h - 2.1, 0.5, 0.95, o); sign(q, "MEDIA CENTRE", 7.5, h - 1.1, 0.65, 14, { bare: true, color: "#FFFFFF", exact: true, z: 0.3 }); });
    // Lattice mast and big dishes
    { const H = 16 + lv * 4, z = -22, x = 22; g.use(M.STEEL, "#D9DDE0"); const p = (i, y) => { const r = lerp(1.5, 0.25, y / H), a = (i / 3) * 6.283; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; }; for (let i = 0; i < 3; i++) g.bar(p(i, 0), p(i, H), 0.09, 5); const m = Math.round(H / 2); for (let k = 0; k < m; k++) for (let i = 0; i < 3; i++) { g.use(M.STEEL, k % 4 < 2 ? "#C8333B" : "#E9ECEE"); g.bar(p(i, (k * H) / m), p(i + 1, ((k + 1) * H) / m), 0.045, 4); } g.use(M.GLOW, "#FF4A3C", 1); g.ball(x, H + 0.2, z, 0.2, 0.2, 0.2, 6, 4); }
    for (let i = 0; i < lv; i++) { const x = 21, z = -12 + i * 7; g.use(M.CONCRETE, "#B9BAB7"); g.block(x, 0, z, 2, 0.5, 2); g.use(M.STEEL, "#9AA2A8"); g.bar([x, 0.5, z], [x, 2.2, z], 0.16, 7); g.use(M.PAINT, "#F1F2F2"); g.sheet(18, 5, (s, t) => { const a = s * 6.283, r = t * 2.4; return [x + Math.cos(a) * r * 0.9, 3 + Math.sin(a) * r * 0.75 + t * t * 0.7, z + 0.2 - Math.sin(a) * r * 0.55 + t * t * 0.9]; }, { close: true }); g.use(M.STEEL, "#59616A"); g.bar([x, 3, z + 0.2], [x, 4.4, z + 2], 0.05, 4); }
    // Outside-broadcast trucks
    tarmac(g, -R, 10, R, 22);
    for (let i = 0; i < Math.min(3, lv + 1); i++) g.at(-18 + i * 15, 0.08, 16, Math.PI / 2, (q) => { q.use(M.STEEL, ["#1F2A3C", "#E8EAEA", "#8C2230"][i]); q.box(-1.25, 0.9, -5.6, 1.25, 3.9, 3); q.use(M.STEEL, "#E8EAEA"); q.box(-1.2, 0.6, 3.3, 1.2, 3.1, 5.4); q.use(M.WINDOW, "#27323C"); q.quad([-1.05, 1.8, 5.42], [1.05, 1.8, 5.42], [1.05, 2.8, 5.42], [-1.05, 2.8, 5.42], { w: 0.9, h: 0.9 }); q.use(M.PAINT, "#17191C"); [-4.4, -3.2, 4.4].forEach((z) => [-1, 1].forEach((s) => q.bar([s * 0.95, 0.5, z], [s * 1.26, 0.5, z], 0.5, 10))); q.at(1.25, 0, -1.3, Math.PI / 2, (s) => sign(s, "LIVE SPORT", 0, 2.5, 0.6, 6, { bare: true, color: i === 1 ? "#1F2A3C" : "#FFFFFF", exact: true })); });
    forecourt(out, o, R - 4, 2); greenEdge(out, "b");
  },

  statue(out, lv, o) {
    const g = out.solid;
    paved(g, "#A2998B");
    const ring = (r0, r1, y, c, mat = M.STONE) => { g.use(mat, c); const n = 36; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; g.plate([[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(b) * r0, Math.sin(b) * r0], [Math.cos(b) * r1, Math.sin(b) * r1], [Math.cos(a) * r1, Math.sin(a) * r1]], y); } };
    ring(12, 14, 0.09, tone(o.home[0], 0.8), M.PAINT); ring(16, 16.6, 0.09, "#8B8578");
    g.use(M.STONE, "#CFC5B0"); g.cyl(0, 0, 0, 0.35, 5.4, 5.4, 28); g.cyl(0, 0, 0.35, 0.7, 4.4, 4.4, 28); g.box(-1.7, 0.7, -1.7, 1.7, 3.6, 1.7); g.use(M.STONE, "#E0D8C6"); g.box(-2, 3.6, -2, 2, 3.95, 2, { bottom: true }); g.box(-2, 0.7, -2, 2, 1.1, 2);
    g.at(0, 0, 1.7, 0, (q) => { q.use(M.PAINT, "#5A4326"); q.box(-1.2, 1.6, 0, 1.2, 3.1, 0.08); q.use(M.TEXT, "#E7C67C"); putText(q, "CLUB LEGEND", [0, 2.7, 0.12], [1, 0, 0], [0, 1, 0], 0.26, 2.1); putText(q, "ONE OF OUR OWN", [0, 2.15, 0.12], [1, 0, 0], [0, 1, 0], 0.17, 2.1); });
    // The bronze: one arm up, a ball at the foot, three times life size
    g.at(0, 3.95, 0, 0.25, (q) => {
      const b = "#8A6534"; q.use(M.STEEL, b);
      const limb = (p, r) => { for (let i = 1; i < p.length; i++) q.bar(p[i - 1], p[i], r[i - 1], 9, r[i]); p.forEach((v, i) => q.ball(v[0], v[1], v[2], r[i], r[i], r[i], 9, 6)); };
      limb([[-0.13, 0.95, 0], [-0.2, 0.5, 0.06], [-0.22, 0.08, 0]], [0.13, 0.095, 0.06]); limb([[0.13, 0.95, 0], [0.24, 0.56, 0.22], [0.26, 0.24, 0.12]], [0.13, 0.095, 0.06]);
      q.ball(-0.22, 0.05, 0.09, 0.07, 0.06, 0.16, 8, 5); q.ball(0.26, 0.24, 0.22, 0.07, 0.06, 0.16, 8, 5);
      q.sheet(14, 8, (s, t) => { const a = -s * 6.283, w = 0.18 + 0.09 * Math.sin(t * 2.2); return [Math.cos(a) * w * 1.15, 0.92 + t * 0.62, Math.sin(a) * w * 0.72]; }, { close: true });
      q.ball(0, 1.52, 0, 0.27, 0.12, 0.16, 12, 6); limb([[0.27, 1.5, 0], [0.42, 1.82, 0.04], [0.34, 2.14, 0.08]], [0.085, 0.065, 0.05]); limb([[-0.27, 1.5, 0], [-0.46, 1.25, 0.06], [-0.34, 1.02, 0.18]], [0.085, 0.065, 0.05]);
      q.ball(0, 1.78, 0.01, 0.115, 0.15, 0.13, 12, 8); q.bar([0, 1.55, 0], [0, 1.7, 0], 0.07, 8); q.ball(0, 1.84, -0.03, 0.125, 0.12, 0.13, 10, 6, 0.2, 3); q.ball(0.28, 0.13, 0.36, 0.13, 0.13, 0.13, 12, 8); q.box(-0.5, 0, -0.4, 0.55, 0.03, 0.55);
    }, 2.6);
    [0, 1, 2, 3].forEach((k) => g.at(0, 0, 0, (k * Math.PI) / 2 + Math.PI / 4, () => { const a = (k * Math.PI) / 2 + Math.PI / 4; void a; }));
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { lawn(g, a > 0 ? 14 : -28, b > 0 ? 14 : -28, a > 0 ? 28 : -14, b > 0 ? 28 : -14); tree(out, a * 22, b * 22, 9); planter(out, a * 9.4, b * 9.4, 3, 3); });
    [[0, -11.4, 0], [11.4, 0, -Math.PI / 2], [-11.4, 0, Math.PI / 2]].forEach(([x, z, a]) => bench(g, x, z, a));
    [[-12.4, 16], [12.4, 16], [-12.4, -16], [12.4, -16]].forEach(([x, z]) => lampPost(out, x, z));
  },

  memorialGates(out, lv, o) {
    const g = out.solid;
    paved(g, "#998F80", R + 1.5);
    lawn(g, -30, -30, -5, -3); lawn(g, 5, -30, 30, -3); lawn(g, -30, 5, -8, 30); lawn(g, 8, 5, 30, 30);
    const pillar = (x, h, w = 1.7) => { g.use(M.BRICK, bricks[1]); g.block(x, 0, 0, w, h, w); g.use(M.STONE, "#DDD3BE"); g.block(x, 0, 0, w + 0.35, 0.6, w + 0.35); g.block(x, h, 0, w + 0.5, 0.35, w + 0.5); g.ball(x, h + 0.95, 0, 0.55, 0.6, 0.55, 12, 8); };
    [-5.6, 5.6].forEach((x) => pillar(x, 5.6)); [-10.6, 10.6].forEach((x) => pillar(x, 3.8, 1.3));
    // The arch with the club's name
    g.use(M.STEEL, "#1D2125"); { const top = [], low = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI; top.push([-Math.cos(a) * 4.9, 6 + Math.sin(a) * 2.5, 0]); low.push([-Math.cos(a) * 4.9, 5.2 + Math.sin(a) * 2.0, 0]); } g.pipe(top, 0.09, 6); g.pipe(low, 0.07, 6); for (let i = 1; i < 18; i++) g.bar(low[i], top[i], 0.03, 4); }
    g.at(0, 0, 0.12, 0, (q) => { sign(q, o.name, 0, 5.75, 0.62, 8.6, { bg: "#1D2125", color: "#E2C27A" }); shield(q, 0, 9.2, 0, 0.9, o); });
    const leafGate = (x0, x1, h0, h1) => { const n = 11; g.use(M.STEEL, "#1D2125"); for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(x0, x1, t), h = lerp(h0, h1, Math.sin(t * Math.PI / 2)); g.bar([x, 0.15, 0], [x, h, 0], 0.035, 4); g.use(M.STEEL, "#C9A24C"); g.cyl(x, 0, h, h + 0.25, 0.07, 0.01, 5); g.use(M.STEEL, "#1D2125"); } [0.25, 1.4, 2.6].forEach((y) => g.bar([x0, y, 0], [x1, y, 0], 0.05, 5)); for (let i = 0; i < n - 1; i += 2) { const c = lerp(x0, x1, (i + 1) / n), p = []; for (let k = 0; k <= 10; k++) p.push([c + Math.cos(k / 10 * 6.283) * 0.34, 2 + Math.sin(k / 10 * 6.283) * 0.42, 0]); g.pipe(p, 0.025, 4); } };
    leafGate(-4.7, -0.15, 3.2, 4.4); leafGate(4.7, 0.15, 3.2, 4.4); leafGate(-9.9, -6.6, 2.6, 2.9); leafGate(9.9, 6.6, 2.6, 2.9);
    fence(g, [[-30, 0], [-11.4, 0]], 2.2, { bars: true, color: "#1D2125" }); fence(g, [[11.4, 0], [30, 0]], 2.2, { bars: true, color: "#1D2125" });
    [-4.2, 4.2].forEach((x) => { for (let z = 8; z < 30; z += 7) lampPost(out, x * 1.5, z, 4.4); }); [-15, 15].forEach((x) => { for (let z = -26; z < 30; z += 9) if (Math.abs(z) > 4) tree(out, x, z, 9, 1); });
    [-1, 1].forEach((s) => { g.use(M.STONE, "#DDD3BE"); g.block(s * 23, 0, 14, 5, 2.4, 0.5); g.at(s * 23, 0, 14.25, 0, (q) => { q.use(M.PAINT, "#2A2E33"); q.box(-2.2, 0.5, 0, 2.2, 2.15, 0.06); q.use(M.TEXT, "#E2C27A"); putText(q, s < 0 ? "HONOURS" : "IN MEMORY", [0, 1.75, 0.1], [1, 0, 0], [0, 1, 0], 0.27, 4); for (let k = 0; k < 4; k++) { q.use(M.PAINT, "#A98C4E"); q.box(-1.7, 1.25 - k * 0.2, 0.06, 1.7 - (k % 3) * 0.5, 1.31 - k * 0.2, 0.08); } }); planter(out, s * 23, 17, 5, 1.4); });
  },

  fiveASide(out, lv, o) {
    const g = out.solid;
    tarmac(g, -R - 1, -R - 1, R + 1, R + 1, 0.06, "#63666A");
    const n = Math.min(6, lv * 2), cw = 29, ch = 17.5;
    for (let i = 0; i < n; i++) {
      const x = i % 2 ? 15.4 : -15.4, z = -21 + Math.floor(i / 2) * 19.4, c = i % 3 === 2 ? ["#2F5D8C", "#35679A"] : ["#2A5F37", "#2F6A3D"];
      miniPitch(g, x, z, cw, ch, { a: c[0], b: c[1], bands: 6, goal: 3.4, line: 0.09, margin: 0.4 });
      fence(g, [[x - cw / 2, z - ch / 2], [x + cw / 2, z - ch / 2], [x + cw / 2, z + ch / 2], [x - cw / 2, z + ch / 2], [x - cw / 2, z - ch / 2]], 3.6, { kind: "mesh", color: "#2B4A38" });
      g.use(M.PAINT, i % 2 ? second(o) : o.home[0]); [z - ch / 2, z + ch / 2].forEach((e) => g.box(x - cw / 2, 0.05, e - 0.05, x + cw / 2, 1.0, e + 0.05));
      floodPole(out, x, z - ch / 2 - 0.5, 7.5, 0);
    }
    // Reception with a coffee bar
    const z = lv >= 3 ? 34 : 24; if (lv < 3) { walls(g, -16, z, 16, 6, 3.2, M.SHEET, "#4C5A66"); sides(g, -16, z, 16, 6, (q, L, i) => { if (i === 2) return; if (i === 0) { door(q, 0, 1.8, 2.4, { glass: true, canopy: o.home[0] }); [-5, 5].forEach((x) => win(q, x, 0.9, 3, 1.6)); sign(q, "FIVES", 0, 3.7, 0.55, 5, { bg: o.home[0], exact: true }); } else windows(q, L, 1, {}); }); flatRoof(g, -16, z, 16, 6, 3.2, { plant: 1, trim: "#33404C" }); bays(g, 0, 28, 30, -1, o, 0.6, lv); }
  },

  ...MORE,
};

/** Anything without a drawing of its own: a plain hall in the club's colours. */
export const plainHall = (out, lv, o) => {
  paved(out.solid);
  block(out.solid, 0, -8, 30, 16, Math.max(1, Math.min(3, lv)), { trim: o.home[0], canopy: o.home[0] });
  forecourt(out, o);
};

// ── Building work ────────────────────────────────────────────────────────────
/** A building site: hoardings, spoil, materials, a cabin, and the shell as far as it has got (0..1). */
export function buildSite(out, o, done = 0.4) {
  const g = out.solid;
  g.use(M.SOIL, "#8A7052");
  g.floor(-R - 1, -R - 1, R + 1, R + 1, 0.05);
  hoarding(g, o);
  // Slabs and columns going up
  const n = 1 + Math.floor(done * 2.99), w = 30, d = 17;
  for (let f = 0; f <= n; f++) {
    const y = f * 3.6;
    if (f && f === n && done < 0.95) break;
    g.use(M.CONCRETE, "#B3B2AC");
    g.box(-w / 2, y - (f ? 0.35 : 0), -14 - d / 2 + 6, w / 2, y + (f ? 0 : 0.3), -14 + d / 2 + 6, { bottom: true });
  }
  g.use(M.CONCRETE, "#A5A49E");
  for (let i = 0; i <= 5; i++) for (let k = 0; k <= 2; k++) {
    const x = -w / 2 + 0.6 + ((w - 1.2) * i) / 5, z = -8 - d / 2 + 0.6 + ((d - 1.2) * k) / 2, top = (n - (done < 0.95 ? 1 : 0)) * 3.6;
    g.use(M.CONCRETE, "#A5A49E"); g.block(x, 0, z, 0.5, top + (rnd(i, k) > 0.5 ? 1.6 : 0.2), 0.5);
    g.use(M.STEEL, "#8A4A2C"); [[-0.15, -0.15], [0.15, 0.15], [0.15, -0.15]].forEach(([a, b]) => g.bar([x + a, top, z + b], [x + a, top + 2.4, z + b], 0.025, 3));
  }
  scaffold(g, 0, 0.7, w + 2, n * 3.6 + 1);
  piles(g);
  [[-24, 12], [-24, 12]].forEach(([x, z], i) => { g.use(M.SHEET, i ? "#D9DDE0" : "#3F6E8C"); g.box(x - 3, i * 2.6, z - 1.3, x + 3, i * 2.6 + 2.5, z + 1.3); });
  g.at(-24, 0, 13.3, 0, (q) => { door(q, 1.6, 1, 2.1, { color: "#E9ECEE" }); win(q, -1, 1, 1.6, 1); win(q, -1, 3.6, 1.6, 1); });
}
export function hoarding(g, o, r = R + 0.6) {
  sides(g, 0, 0, r * 2, r * 2, (q, L, i) => {
    const n = Math.round(L / 2.4);
    for (let k = 0; k < n; k++) {
      if (i === 0 && Math.abs(k - n / 2) < 2) continue;
      q.use(M.PAINT, k % 6 === 2 ? o.home[0] : k % 6 === 3 ? second(o) : "#E9EAE8");
      q.box(-L / 2 + (k * L) / n, 0, -0.06, -L / 2 + ((k + 1) * L) / n - 0.04, 2.3, 0.06);
    }
  });
}
/** Tubes, boards and toe-rails along x at (cx, z). */
export function scaffold(g, cx, z, w, h) {
  const n = Math.max(2, Math.round(w / 2.4)), m = Math.max(1, Math.round(h / 2));
  g.use(M.STEEL, "#A9B0B5");
  for (let i = 0; i <= n; i++) {
    const x = cx - w / 2 + (w * i) / n;
    [0, 1.2].forEach((d) => g.bar([x, 0, z + d], [x, m * 2 + 1, z + d], 0.05, 5));
    for (let k = 1; k <= m; k++) g.bar([x, k * 2, z], [x, k * 2, z + 1.2], 0.04, 4);
    if (i < n && i % 2 === 0) for (let k = 0; k < m; k++) g.bar([x, k * 2, z + 1.2], [x + w / n, k * 2 + 2, z + 1.2], 0.035, 4);
  }
  for (let k = 1; k <= m; k++) {
    g.use(M.STEEL, "#A9B0B5");
    [0.5, 1].forEach((u) => g.bar([cx - w / 2, k * 2 + u, z + 1.2], [cx + w / 2, k * 2 + u, z + 1.2], 0.035, 4));
    g.use(M.WOOD, "#C09A66");
    g.box(cx - w / 2, k * 2 - 0.05, z + 0.05, cx + w / 2, k * 2 + 0.03, z + 1.15, { bottom: true });
  }
}
function piles(g) {
  g.use(M.SOIL, "#7A6146"); g.ball(20, 0, 18, 5, 2.6, 4, 12, 6, 0.3, 3); g.use(M.GRAVEL, "#B5B1A6"); g.ball(11, 0, 22, 3, 1.6, 2.6, 10, 5, 0.3, 5);
  for (let i = 0; i < 4; i++) { g.use(M.WOOD, "#B99667"); g.box(-12, i * 0.35, 16, -6, i * 0.35 + 0.28, 18); g.use(M.BRICK, "#A8674A"); g.block(-2 + i * 1.7, 0, 17, 1.2, 1, 1.2); }
  for (let i = 0; i < 6; i++) { g.use(M.STEEL, "#8A4A2C"); g.bar([-14, 0.12 + (i % 2) * 0.2, 22 + i * 0.25], [-4, 0.12 + (i % 2) * 0.2, 22 + i * 0.25], 0.1, 6); }
  digger(g, 14, 8, 0.7);
}
function digger(g, x, z, yaw) {
  g.at(x, 0, z, yaw, (q) => {
    q.use(M.PAINT, "#22262A");
    [-1.05, 1.05].forEach((s) => { q.box(s - 0.3, 0.2, -1.9, s + 0.3, 0.75, 1.9); [-1.9, 1.9].forEach((e) => q.bar([s - 0.3, 0.47, e], [s + 0.3, 0.47, e], 0.28, 8)); });
    q.use(M.STEEL, "#E0A92A"); q.box(-1.2, 0.95, -2, 1.2, 1.9, 1); q.box(-1.2, 1.9, -0.9, -0.1, 3, 1);
    q.use(M.WINDOW, "#27323C"); q.quad([-1.15, 2, 1.02], [-0.15, 2, 1.02], [-0.15, 2.9, 1.02], [-1.15, 2.9, 1.02]); q.quad([-1.22, 2, -0.8], [-1.22, 2, 0.9], [-1.22, 2.9, 0.9], [-1.22, 2.9, -0.8]);
    q.use(M.STEEL, "#E0A92A"); q.bar([0.5, 1.6, 0.9], [0.5, 4, 3.2], 0.2, 6); q.bar([0.5, 4, 3.2], [0.5, 1.8, 5], 0.16, 6);
    q.use(M.STEEL, "#5B636A"); q.ball(0.5, 1.4, 4.9, 0.6, 0.45, 0.45, 8, 5);
  });
}

/** What stands on a plot of the club's. b = { type, level, built, work, preview }. */
export function buildPlot(out, b, o) {
  const g = out.solid;
  if (!b) return emptyPlot(out, o);
  const lv = Math.max(1, b.level || 0), w = b.work;
  if ((!b.built && !b.level && w) || (w && !b.level)) return buildSite(out, o, w.total ? 1 - (w.weeksLeft ?? 1) / w.total : 0.3);
  (SITE[b.type] || plainHall)(out, lv, o);
  if (w) {
    // Work on a building that's already open: hoardings, scaffold across the front, a digger
    hoarding(g, o, R + 1);
    scaffold(g, 0, 1.5, 30, 6);
    digger(g, 20, 20, 2.4);
  }
}
/** A plot the club owns with nothing on it: rough lawn, survey pegs. */
export function emptyPlot(out, o) {
  const g = out.solid;
  g.use(M.TURF, "#4A6034");
  g.floor(-R - 1.5, -R - 1.5, R + 1.5, R + 1.5, 0.05);
  g.use(M.WOOD, "#D8B98A");
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
    g.block(a * 29, 0, b * 29, 0.12, 0.9, 0.12);
    g.use(M.PAINT, o.home[0]); g.block(a * 29, 0.7, b * 29, 0.16, 0.18, 0.16); g.use(M.WOOD, "#D8B98A");
  });
  const s = o.seed || 1;
  for (let i = 0; i < 3; i++) if (rnd(s, i, 1) > 0.4) tree(out, (rnd(s, i, 2) - 0.5) * 56, (rnd(s, i, 3) > 0.5 ? 1 : -1) * 27, 7, i % 2);
}

/** A tower crane, w for the jib's turn: the mast h tall at the origin. */
export function craneMast(g, h) {
  g.use(M.CONCRETE, "#B3B2AC"); g.box(-2, 0, -2, 2, 0.8, 2);
  g.use(M.STEEL, "#E0A92A");
  const c = [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]], n = Math.round(h / 2);
  c.forEach(([x, z]) => g.bar([x, 0.8, z], [x, h, z], 0.1, 5));
  for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], y0 = 0.8 + ((h - 0.8) * k) / n, y1 = 0.8 + ((h - 0.8) * (k + 1)) / n; g.bar([a[0], y0, a[1]], [b[0], y1, b[1]], 0.05, 4); g.bar([a[0], y1, a[1]], [b[0], y1, b[1]], 0.05, 4); }
}
export function craneJib(g) {
  g.use(M.STEEL, "#E0A92A");
  const arm = (x0, x1, n) => { for (let i = 0; i < n; i++) { const a = lerp(x0, x1, i / n), b = lerp(x0, x1, (i + 1) / n), m = (a + b) / 2; [[-0.6, 0], [0.6, 0]].forEach(([z]) => { g.bar([a, 1, z], [b, 1, z], 0.07, 4); g.bar([a, 1, z], [m, 2.3, 0], 0.045, 4); g.bar([m, 2.3, 0], [b, 1, z], 0.045, 4); }); g.bar([a, 1, -0.6], [a, 1, 0.6], 0.045, 4); if (i < n - 1) g.bar([m, 2.3, 0], [m + (x1 - x0) / n, 2.3, 0], 0.06, 4); } };
  arm(0, 30, 15); arm(0, -10, 5);
  g.bar([0, 1, 0], [0, 6, 0], 0.16, 6); g.use(M.STEEL, "#59616A"); g.bar([0, 6, 0], [20, 2.4, 0], 0.045, 4); g.bar([0, 6, 0], [-9, 2.4, 0], 0.045, 4);
  g.use(M.CONCRETE, "#8E8F8C"); g.box(-10, -0.8, -0.8, -7.4, 1, 0.8, { bottom: true });
  g.use(M.STEEL, "#E9ECEE"); g.box(0.6, -1, 0.7, 2.3, 1, 2); g.use(M.WINDOW, "#27323C"); g.quad([2.32, -0.5, 0.8], [2.32, -0.5, 1.9], [2.32, 0.7, 1.9], [2.32, 0.7, 0.8]);
  g.use(M.STEEL, "#22262A"); g.bar([19, 1, 0], [19, -9, 0], 0.03, 3); g.box(18.7, -9.8, -0.3, 19.3, -9, 0.3);
  g.use(M.WOOD, "#B99667"); g.box(17.6, -10.6, -0.7, 20.4, -10, 0.7, { bottom: true });
}
export { R as PLOT_R, mixC, put };
