/**
 * townBuild.js — his neighbourhood in shapes: streets, shops, the park, the
 * training ground, the lake, other people's homes. Where things stand is
 * lifeTown.js; the bricks are the main game's (world3d/kit.js).
 */
import { M } from "../world3d/materials";
import { rnd, tone } from "../world3d/geo";
import { awning, bench, bin, car, CAR_PAINT, door, fence, festoon, flagpole, flatRoof, floodPole, hedge, lampPost, lerp, miniPitch, parasol, pick, pitched, planter, ribbon, sides, sign, through, tree, walls, win, windows } from "../world3d/kit";
import { BENCHES, BLOCKS, BUILDINGS, CAMPUS, EDGE, FENCES, HOUSES, JETTY, LAMPS, LOT, PADDOCK, PARK, PARKED, POND, RING, ROAD_Y, SHOWN, TABLES, TREES } from "../../playercareer/lifeTown";
import { CAR, PAINT, PLACE } from "../../playercareer/lifeData";
import { carModel } from "./carModels";

const TEAM = "#C8102E";
// ── The ground ───────────────────────────────────────────────────────────────
function ground(out, team) {
  const g = out.solid, G = "#4A6334", PV = "#99978F";
  g.use(M.TARMAC, "#45484C");
  g.floor(EDGE.x0 - 30, EDGE.z0 - 30, EDGE.x1 + 30, 66, ROAD_Y);
  // Blocks: a kerb, then what's on them
  BLOCKS.forEach(([x0, z0, x1, z1]) => { g.use(M.CONCRETE, "#BDBBB4"); g.box(x0, -0.3, z0, x1, -0.012, z1, { top: false }); g.floor(x0, z0, x1, z1, -0.012); });
  const pave = (x0, z0, x1, z1) => { g.use(M.PAVE, PV); g.floor(x0, z0, x1, z1, 0); }, grass = (x0, z0, x1, z1, c = G) => { g.use(M.TURF, c); g.floor(x0, z0, x1, z1, 0.004); };
  pave(-87.6, -79.6, -3.8, -4.4); pave(3.8, -79.6, 87.6, -4.4);
  grass(-86.4, -62.6, -84.8, -21.4); grass(-9.4, -62.6, -5.4, -21.4);
  pave(-150, -93, 150, -88.4); pave(-150, 4.4, 87.6, 8.4); pave(-101, -88, -96.4, -4.4); pave(96.4, -88, 101, -4.4); pave(96.4, 4.4, 101, 66); pave(83, 8.4, 87.6, 66); pave(88, 46.2, 96, 66);
  grass(-150, 8.4, -33, 63); grass(33, 8.4, 83, 63); grass(-150, -150, 150, -93); grass(-150, -88, -101, -4.4); grass(101, -88, 150, -4.4); grass(101, 4.4, 150, 66);
  g.use(M.GRAVEL, "#B8AC92"); g.floor(-150, 62.4, 87.6, 65.2, 0.012);
  // The car park behind the shops, and what the garage, station and campus stand on
  const tar = (x0, z0, x1, z1) => { g.use(M.TARMAC, "#54575B"); g.floor(x0, z0, x1, z1, 0.012); }, line = (x0, z0, x1, z1) => { g.use(M.PAINT, "#E4E6E2"); g.floor(x0, z0, x1, z1, 0.02); };
  tar(LOT.x0, LOT.z0, LOT.x1, LOT.z1);
  for (let i = 0; i <= 13; i++) { const x = -78.5 + i * 5; line(x - 0.06, -33.4, x + 0.06, -27.8); line(x - 0.06, -54.8, x + 0.06, -49.2); }
  tar(-101, -44, -96, -16); tar(-120, -47, -94.4, -44); tar(-94, -16, -100.5, -13);
  tar(51, -18.6, 81, -9); tar(CAMPUS.x0 + 2, -101, CAMPUS.x1 - 2, CAMPUS.z1); tar(-41, -93, -31, -88.3);
  // Roads: middle dashes, and crossings
  const dash = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(L / 5); g.use(M.PAINT, "#D9DAD4"); for (let i = 0; i < n; i++) { const t = (i + 0.2) / n, u = (i + 0.65) / n, a = lerp(x0, x1, t), b = lerp(z0, z1, t), c = lerp(x0, x1, u), d = lerp(z0, z1, u); g.floor(Math.min(a, c) - (z0 === z1 ? 0 : 0.07), Math.min(b, d) - (x0 === x1 ? 0 : 0.07), Math.max(a, c) + (z0 === z1 ? 0 : 0.07), Math.max(b, d) + (x0 === x1 ? 0 : 0.07), ROAD_Y + 0.008); } };
  [[-86, 0, -5, 0], [5, 0, 86, 0], [-86, -84, -5, -84], [5, -84, 86, -84], [-92, -78, -92, -6], [92, -78, 92, -6], [0, -78, 0, -6], [92, 6, 92, 44], [-148, -84, -98, -84], [-148, 0, -98, 0], [98, 0, 148, 0], [98, -84, 148, -84]].forEach((d) => dash(...d));
  const cross = (x, z, along) => { g.use(M.PAINT, "#E9EAE5"); for (let i = 0; i < 7; i++) { const u = -3.5 + i * 1.15; if (along) g.floor(x - 1.5, z + u, x + 1.5, z + u + 0.6, ROAD_Y + 0.01); else g.floor(x + u, z - 1.5, x + u + 0.6, z + 1.5, ROAD_Y + 0.01); } };
  cross(-8, 0, true); cross(8, 0, true); cross(-55, 0, true); cross(66, 0, true); cross(-36, -84, true); cross(24, -84, true); cross(92, -44, false); cross(-92, -34, false); cross(0, -73, false);
  // The ends of the streets: barriers
  [[EDGE.x0 + 1, 0, 0], [EDGE.x0 + 1, -84, 0], [EDGE.x1 - 1, 0, 0], [EDGE.x1 - 1, -84, 0]].forEach(([x, z]) => { for (let i = -1; i <= 1; i++) { g.use(M.PAINT, i ? "#D8412F" : "#F2F2EE"); g.block(x, ROAD_Y, z + i * 2.7, 0.5, 0.95, 2.6); } });
  // Paddock
  grass(PADDOCK.x0, PADDOCK.z0, PADDOCK.x1, PADDOCK.z1, "#55703A");
  g.use(M.WOOD, "#7B5A3C"); g.block(-140, 0, 38, 6, 2.6, 4); pitched(g, -140, 38, 6, 4, 2.6, 1.3, { color: "#4F4A44", wallMat: M.WOOD, wall: "#7B5A3C" });
  // Park: lawn, paths, pond, a small pitch
  const P = PARK;
  grass(P.x0, P.z0, P.x1, P.z1, "#4F6B37");
  g.use(M.GRAVEL, "#C2B69B");
  const path = (x0, z0, x1, z1) => g.floor(x0, z0, x1, z1, 0.02);
  path(9.6, -60, 48.8, -57.2); path(9.6, -35.4, 48.8, -32.6); path(9.6, -60, 12.4, -32.6); path(46, -60, 48.8, -32.6); path(3.8, -47.4, 11, -44.6); path(26, -32.6, 29, -21.4); path(48.8, -47.4, 50, -44.6);
  const ring = (k) => Array.from({ length: 30 }, (_, i) => { const a = (-i / 30) * 6.2832, r = 1 + Math.sin(a * 3 + 1) * 0.07; return [POND.x + Math.cos(a) * (POND.rx + k) * r, POND.z + Math.sin(a) * (POND.rz + k) * r]; });
  g.use(M.STONE, "#A8A294"); g.plate(ring(0.7), 0.03); g.use(M.WATER, "#24454C"); g.plate(ring(0), 0.05);
  g.use(M.LEAF, "#5E7F3C"); for (let i = 0; i < 9; i++) { const a = i * 0.8, R = 1.02; g.cyl(POND.x + Math.cos(a) * POND.rx * R, POND.z + Math.sin(a) * POND.rz * R, 0, 0.7 + rnd(i, 4) * 0.5, 0.16, 0.05, 5); }
  [[22, -47, 0.4], [25.5, -44.4, 2], [27, -48, 4]].forEach(([x, z, yaw], i) => g.at(x, 0.05, z, yaw, (q) => { q.use(M.PAINT, i === 1 ? "#6B5B45" : "#8B8272"); q.ball(0, 0.1, 0, 0.13, 0.11, 0.22, 8, 5); q.use(M.PAINT, i === 1 ? "#7B6A52" : "#2F6446"); q.ball(0, 0.27, 0.16, 0.065, 0.07, 0.08, 6, 5); q.use(M.PAINT, "#EFB03B"); q.box(-0.03, 0.24, 0.22, 0.03, 0.27, 0.32); }));
  miniPitch(g, P.pitch.x, P.pitch.z, P.pitch.w, P.pitch.d, { goal: 3, margin: 1 });
  // Swings and a slide
  g.use(M.STEEL, "#C22A2F"); [[13.6, -54], [18.4, -54]].forEach(([x, z]) => { g.bar([x, 0, z - 1], [x, 2.3, z], 0.05, 5); g.bar([x, 0, z + 1], [x, 2.3, z], 0.05, 5); }); g.bar([13.6, 2.3, -54], [18.4, 2.3, -54], 0.05, 5);
  [15.2, 16.8].forEach((x) => { g.use(M.STEEL, "#3A4046"); [-0.2, 0.2].forEach((e) => g.bar([x + e, 2.3, -54], [x + e, 0.5, -54.1], 0.012, 3)); g.use(M.PAINT, "#15171A"); g.box(x - 0.24, 0.46, -54.25, x + 0.24, 0.5, -53.95, { bottom: true }); });
  // Flower beds along the avenue
  [-70, -58, -34, -24].forEach((z) => planter(out, -7.2, z, 1.6, 4, { color: "#A9A69D" }));
  // Training ground: its pitch, lights and hedge
  const C = CAMPUS;
  miniPitch(g, C.pitch.x, C.pitch.z, C.pitch.w, C.pitch.d, { bands: 12 });
  [[-43, -98.6, 0], [23, -98.6, 0], [-43, -143, Math.PI], [23, -143, Math.PI]].forEach(([x, z, y]) => floodPole(out, x, z, 11, y));
  hedge(g, C.x0 + 1.4, C.z0 + 1.4, C.x1 - 1.4, C.z0 + 1.4, 2.4, 1.4); hedge(g, C.x0 + 1.4, C.z0, C.x0 + 1.4, C.z1 - 2, 2.4, 1.4);
  [C.gate[0], C.gate[1]].forEach((x) => { g.use(M.BRICK, "#97553F"); g.block(x, 0, C.z1, 0.9, 2.6, 0.9); g.use(M.CONCRETE, "#C9C7C0"); g.block(x, 2.6, C.z1, 1.1, 0.16, 1.1); });
  g.at((C.gate[0] + C.gate[1]) / 2, 0, C.z1, 0, (q) => { q.use(M.STEEL, "#2C3238"); q.box(-4, 3.3, -0.12, 4, 4.3, 0.12, { bottom: true }); [-4, 4].forEach((x) => q.bar([x, 2.6, 0], [x, 3.4, 0], 0.09, 6)); sign(q, "TRAINING GROUND", 0, 3.8, 0.42, 7, { bg: team, z: 0.12, exact: true }); });
  // Kerbside things
  LAMPS.forEach(([x, z, yaw]) => lampPost(out, x, z, 5.6, { yaw }));
  BENCHES.forEach(([x, z, yaw]) => bench(g, x, z, yaw));
  TREES.forEach(([x, z, h, k]) => tree(out, x, z, h, k));
  FENCES.forEach(([x0, z0, x1, z1, h, kind]) => fence(g, [[x0, z0], [x1, z1]], h, kind === "wood" ? { color: "#8D6B4A" } : { kind: "mesh", color: "#3F474E" }));
  [[-28.4, -5.2], [50, -5.2], [-9.6, -30], [30.6, -36.4], [98.2, -20]].forEach(([x, z]) => bin(g, x, z));
}
/** Fields and hills beyond, and the lake with its far shore. */
function beyond(out) {
  const g = out.solid, R = 620;
  g.use(M.WATER, "#28505C"); g.floor(-R, 66, R, 420, -0.55);
  g.use(M.CONCRETE, "#A9A69D"); g.box(-R, -1.2, 65.2, 87.8, -0.01, 66.2); g.box(96.2, -1.2, 65.2, R, -0.01, 66.2);
  g.use(M.WOOD, "#8D6B4A"); g.box(JETTY.x0, -0.35, 66, JETTY.x1, 0, JETTY.z1, { bottom: true });
  for (let z = 68; z < JETTY.z1; z += 5) [JETTY.x0, JETTY.x1].forEach((x) => { g.use(M.WOOD, "#5E4630"); g.cyl(x, z, -1.4, 0.75, 0.15, 0.14, 7); });
  const F = ["#5C7A3B", "#6B8443", "#7E8A4B", "#4F6E35", "#8C8A52"];
  for (let i = -5; i < 5; i++) for (let k = 0; k < 4; k++) { const x0 = i * 120, z0 = -178 - k * 105; g.use(M.TURF, F[(i * 3 + k * 5 + 40) % 5]); g.floor(x0, z0 - 105, x0 + 120, z0, -0.12); }
  [[-R, -178, -178, 66], [178, -178, R, 66]].forEach(([a, b, c, d]) => { for (let i = 0; i < 3; i++) { g.use(M.TURF, F[i + 1]); g.floor(a, lerp(b, d, i / 3), c, lerp(b, d, (i + 1) / 3), -0.12); } });
  const hill = (x, z, w, h, d, s) => { g.use(M.TURF, pick(["#54713A", "#4C6836", "#5E7840"], rnd(s, 5))); g.sheet(12, 5, (u, v) => { const a = u * Math.PI; return [x - Math.cos(a) * w * (1 - v * 0.55), h * Math.sin(v * 1.57) * Math.sin(a) ** 0.6 * (0.8 + 0.3 * rnd(Math.round(u * 12), s)), z + (v - 0.5) * d]; }); };
  for (let i = 0; i < 9; i++) hill(-520 + i * 130, -470 - rnd(i, 2) * 60, 120, 30 + rnd(i, 3) * 38, -160, i);
  for (let i = 0; i < 8; i++) hill(-480 + i * 135, 400 + rnd(i, 7) * 30, 125, 26 + rnd(i, 8) * 40, 150, i + 20);
  for (let i = 0; i < 46; i++) { const a = rnd(i, 1, 9) * 6.28, r = 190 + rnd(i, 2, 9) * 210, x = Math.cos(a) * r, z = -Math.abs(Math.sin(a)) * r * 0.9 - 20; if (Math.abs(x) > 160 || z < -165) out.tree(x, -0.1, z, 8 + rnd(i, 3, 9) * 6, i % 3, pick(["#4E6B34", "#5B7A3A", "#3F5C2F"], rnd(i, 4, 9)), a, 0.5); }
}

// ── Shops and the rest ───────────────────────────────────────────────────────
/** A shop's front: glass, a door, a sign over it. q: z = 0 on the wall. */
function front(q, o, name, c, x) {
  const w = o.w, dx = o.door || 0;
  q.use(M.PAINT, x.frame || "#2C3238"); q.box(-w / 2 + 0.3, 0, 0, w / 2 - 0.3, 0.45, 0.14); q.box(-w / 2 + 0.3, 3.05, 0, w / 2 - 0.3, 3.2, 0.2, { bottom: true });
  q.use(M.GLAZE, x.glass || "#5F6E79"); q.quad([-w / 2 + 0.3, 0.45, 0.05], [w / 2 - 0.3, 0.45, 0.05], [w / 2 - 0.3, 3.05, 0.05], [-w / 2 + 0.3, 3.05, 0.05], { v0: 0.7 });
  const n = Math.round(w / 2.4); q.use(M.PAINT, x.frame || "#2C3238"); for (let i = 0; i <= n; i++) { const X = lerp(-w / 2 + 0.3, w / 2 - 0.3, i / n); if (Math.abs(X - dx) > 1) q.box(X - 0.05, 0.4, 0, X + 0.05, 3.1, 0.12); }
  q.at(0, 0, 0.07, 0, (p) => door(p, dx, 1.7, 2.45, { glass: true, frame: x.frame || "#2C3238" })); // (proud of the glass)
  if (x.awn) awning(q, -w / 2 + 0.5, w / 2 - 0.5, 3.25, 1.5, x.awn[0], x.awn[1]);
  sign(q, name, 0, x.signY || 3.95, x.signH || 0.5, w - 1.6, { bg: c, w: w - 0.8 });
}
const mannequin = (q, x, top, legs) => { q.use(M.PAINT, "#E6DCCB"); q.ball(x, 2.1, 0.32, 0.1, 0.13, 0.1, 7, 5); q.use(M.PAINT, top); q.cyl(x, 0.32, 1.35, 1.95, 0.16, 0.19, 8); q.use(M.PAINT, legs); q.cyl(x, 0.32, 0.5, 1.36, 0.1, 0.15, 7); };
const FRONTS = {
  sports: (q, o, f, team) => { f(team, { awn: [team, "#F2F2EE"] }); [-3.6, -1.2].forEach((x, i) => { q.use(M.PAINT, i ? "#D9E021" : "#E8E8E4"); q.ball(x, 0.85, 0.35, 0.22, 0.22, 0.22, 10, 7); }); },
  boutique: (q, o, f) => { f("#16181C", { frame: "#C9A46A", signH: 0.46 }); [[-5.6, "#9C88BE", "#15171A"], [-3.9, "#BFA57E", "#3E5F85"], [3.8, "#2F6446", "#363B41"], [5.6, "#D9722E", "#DDD0B6"]].forEach((m) => mannequin(q, ...m)); },
  cafe: (q, o, f) => f("#3B2A20", { awn: ["#7A4A32", "#EBDCC2"], frame: "#3B2A20" }),
  restaurant: (q, o, f) => f("#1F5440", { awn: ["#1F5440", "#F2EDE0"], frame: "#5A3A26" }),
  pets: (q, o, f) => { f("#2B8C8A", { frame: "#F0EFEA" }); q.use(M.PAINT, "#F4C24A"); q.at(5.2, 4.95, 0.1, 0, (p) => { p.ball(0, 0, 0, 0.42, 0.36, 0.12, 10, 7); [-0.45, -0.16, 0.16, 0.45].forEach((x, i) => p.ball(x, 0.5 - (i % 3 ? 0 : 0.16), 0, 0.15, 0.19, 0.1, 8, 6)); }); },
  agent: (q, o, f) => { f("#D9C9A0", { frame: "#8A5E3B" }); for (let i = 0; i < 6; i++) { const x = -4.1 + (i % 3) * 1.5, y = 1 + Math.floor(i / 3) * 0.95; q.use(M.SCREEN, "#F6F2E6", 0.5); q.quad([x, y, 0.09], [x + 1.1, y, 0.09], [x + 1.1, y + 0.75, 0.09], [x, y + 0.75, 0.09]); q.use(M.PAINT, pick(["#97553F", "#CBB79A", "#7B8388"], rnd(i, 3))); q.quad([x + 0.2, y + 0.15, 0.1], [x + 0.9, y + 0.15, 0.1], [x + 0.9, y + 0.45, 0.1], [x + 0.2, y + 0.45, 0.1]); } },
};
function shop(out, o, team) {
  const g = out.solid, name = PLACE[o.id]?.name || "";
  const look = { sports: [M.PAINT, "#DCDCD6"], boutique: [M.STONE, "#CFC9BC"], cafe: [M.BRICK, "#A9694B"], restaurant: [M.PAINT, "#E0C9A2"], pets: [M.PAINT, "#EDE7D8"], agent: [M.BRICK, "#97553F"] }[o.id];
  walls(g, 0, 0, o.w, o.d, o.h, look[0], look[1]);
  flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 1, seed: o.w * 3 + o.x, trim: tone(look[1], 0.85) });
  sides(g, 0, 0, o.w, o.d, (q, L, i) => {
    if (i === 0) FRONTS[o.id](q, o, (c, x = {}) => front(q, o, name.toUpperCase(), c, x), team);
    if (o.h > 6.5) windows(q, L, 1, { y: i === 0 ? 4.1 : 3.8, gap: 2.9, w: 1.2, h: 1.35 });
    if (i === 2) { door(q, L * 0.3, 1.1, 2.1, { color: "#59616A" }); windows(q, L * 0.6, 1, { gap: 3.4, w: 1, h: 1, y: 0.4, bars: false }); }
  });
}
const BIG = {
  furniture(g, o, out) {
    walls(g, 0, 0, o.w, o.d, 5.4, M.WOOD, "#8E3B2E"); pitched(g, 0, 0, o.w, o.d, 5.4, 3.4, { color: "#4A4640", mat: M.SHEET, wallMat: M.WOOD, wall: "#8E3B2E", trim: "#F0EFEA" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => {
      if (i) return windows(q, L, 1, { gap: 3.6, y: 0.6 });
      door(q, 0, 2.8, 2.9, { glass: true, frame: "#F0EFEA" });
      [-7.6, 7.6].forEach((x) => { q.use(M.GLAZE, "#5F6E79"); q.quad([x - 2.9, 0.5, 0.05], [x + 2.9, 0.5, 0.05], [x + 2.9, 3, 0.05], [x - 2.9, 3, 0.05], { v0: 0.7 }); q.use(M.PAINT, "#F0EFEA"); q.box(x - 3.05, 0.35, 0, x + 3.05, 0.5, 0.14); q.box(x - 3.05, 3, 0, x + 3.05, 3.15, 0.14); [-3, 0, 3].forEach((u) => q.box(x + u - 0.06, 0.4, 0, x + u + 0.06, 3.1, 0.13)); });
      sign(q, "THE FURNITURE BARN", 0, 4.4, 0.62, 18, { bg: "#F0EFEA", color: "#8E3B2E", exact: true });
      // Outside: a sofa in the sun, half price
      q.use(M.FABRIC, "#4F7A86"); q.box(-4.6, 0.12, 0.9, -2.6, 0.45, 1.7); q.box(-4.6, 0.45, 0.9, -2.6, 0.85, 1.1); [-4.6, -2.8].forEach((x) => q.box(x, 0.45, 0.9, x + 0.2, 0.65, 1.7));
    });
    planter(out, 11, o.d / 2 + 1, 1.2, 1.2, { tree: 3.4 });
  },
  dealer(g, o, out) {
    g.use(M.CONCRETE, "#C9C7C0"); g.box(-o.w / 2, 0, -o.d / 2, o.w / 2, 0.14, o.d / 2);
    walls(g, 0, -1, o.w, o.d - 2, 5.2, M.PAINT, "#E6E8E8", { plinth: false }); flatRoof(g, 0, 0, o.w + 1, o.d + 1, 5.4, { plant: 2, seed: 4, trim: "#C22A2F" });
    g.at(0, 0, o.d / 2, 0, (q) => { ribbon(q, -o.w / 2 + 0.2, o.w / 2 - 0.2, 0.3, 4.9, { step: 3.2, frame: "#D7DBDD", glass: "#6D7F8C" }); door(q, 0, 2.4, 2.6, { glass: true }); sign(q, "MAIN STREET MOTORS", 0, 5.75, 0.6, 20, { bg: "#C22A2F", z: 0.6, exact: true }); });
    [-12, -6, 6, 12].forEach((x, i) => flagpole(out, x, o.d / 2 + 15, 6.5, i % 2 ? "#C22A2F" : "#F2F2EE"));
    SHOWN.forEach(([id, x, z, yaw]) => g.at(x - o.x, 0.01, z - o.z, yaw, (q) => carModel(q, id, PAINT[CAR[id].paint].hex, { fine: false })));
  },
  gym(g, o) {
    walls(g, 0, 0, o.w, o.d, o.h, M.BRICK, "#5B3A32"); flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 3, seed: 8, trim: "#23272D" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { if (i) return windows(q, L, 1, { y: 3, gap: 3.4, w: 2, h: 2.4, frame: "#23272D" }); ribbon(q, -o.w / 2 + 0.8, 1.6, 0.8, 4.6, { step: 2.2, frame: "#23272D" }); door(q, o.door, 1.8, 2.5, { glass: true, frame: "#23272D" }); sign(q, "IRON WORKS", 0, 6.5, 0.95, 18, { bg: "#15171A", color: "#F2A33A", w: 15, exact: true }); });
  },
  spa(g, o, out) {
    walls(g, 0, 0, o.w, o.d, o.h, M.PAINT, "#EDE9DF"); flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 0, green: true, trim: "#8A7355" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { if (i) return windows(q, L, 1, { gap: 4, y: 0.4, w: 0.8, h: 2.2, bars: false }); q.use(M.WOOD, "#9A7046"); for (let k = 0; k < 26; k++) { const x = -o.w / 2 + 0.6 + k * 0.62; if (Math.abs(x) > 1.7) q.box(x - 0.1, 0.3, 0, x + 0.1, 4.6, 0.22); } door(q, 0, 2.2, 2.6, { glass: true, frame: "#8A7355" }); sign(q, "STILLWATER SPA", 0, 5.5, 0.56, 13, { bare: true, color: "#2F6E72", exact: true }); });
    planter(out, -3.2, o.d / 2 + 0.9, 1.2, 1.2, {}); planter(out, 3.2, o.d / 2 + 0.9, 1.2, 1.2, {});
  },
  studio(g, o) {
    walls(g, 0, 0, o.w, o.d, o.h, M.PAINT, "#2B2F35"); flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 2, seed: 5, trim: "#15171A" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { if (i) return windows(q, L, 1, { y: 3, gap: 5, w: 1.4, h: 1, frame: "#59616A" }); q.use(M.GLOW, "#F4F1E8", 0.8); q.box(-1.6, 1.4, 0, 6.6, 6, 0.25); q.use(M.PAINT, "#15171A"); q.at(2.5, 3.7, 0.27, 0, (p) => { p.box(-1.3, -0.8, 0, 1.3, 0.8, 0.02); p.box(-0.5, 0.8, 0, 0.5, 1.1, 0.02); }); q.use(M.GLOW, "#F4F1E8", 0.9); q.ball(2.5, 3.7, 0.3, 0.55, 0.55, 0.05, 14, 7); door(q, o.door, 1.6, 2.4, { frame: "#F4F1E8", color: "#C22A2F" }); sign(q, "LIGHTBOX STUDIO", -4, 5.6, 0.36, 5.5, { bare: true, color: "#F4F1E8", exact: true }); });
  },
  club(g, o, out) {
    walls(g, 0, 0, o.w, o.d, o.h, M.PAINT, "#191520"); flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 1, seed: 6, trim: "#3A1E4A" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { if (i) return; q.use(M.GLOW, "#FF3FA0", 0.9); [[-6.6, 0.4], [6.6, 0.4]].forEach(([x]) => q.box(x - 0.05, 0.4, 0, x + 0.05, 6, 0.12)); q.box(-6.6, 5.95, 0, 6.6, 6.05, 0.12); door(q, 0, 2, 2.5, { color: "#0E0B12", frame: "#FF3FA0" }); q.use(M.GLOW, "#48D7FF", 0.9); q.box(-2.4, 3, 0, 2.4, 3.06, 1.4, { bottom: true }); sign(q, "CLUB MERIDIAN", 0, 4.6, 0.7, 11, { bare: true, color: "#FF7CC0", exact: true }); q.use(M.STEEL, "#C9A43A"); [-1.6, 1.6].forEach((x) => [0.8, 2.2].forEach((z) => q.cyl(x, z, 0, 0.95, 0.05, 0.05, 6))); q.use(M.FABRIC, "#8A1F3A"); [-1.6, 1.6].forEach((x) => q.box(x - 0.03, 0.72, 0.8, x + 0.03, 0.84, 2.2, { bottom: true })); });
    out.lamp([o.x, 4.6, o.z - o.d / 2 - 0.6], 4, "#FF5CB0");
  },
  hall(g, o, out) {
    walls(g, 0, 0, o.w, o.d, o.h, M.STONE, "#D2CBB9"); flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 0, trim: "#C2BAA6" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { windows(q, L, 2, { gap: 3.4, fh: 4.4, w: 1.3, h: 2.3, sillY: 1.3, skip: (f, k, n) => i === 0 && Math.abs(k - (n - 1) / 2) < 1.6 }); if (i) return; door(q, 0, 2.2, 3.2, { color: "#5A3A26" }); q.use(M.STONE, "#DCD5C4"); [-4.6, -2.4, 2.4, 4.6].forEach((x) => { q.cyl(x, 0.9, 0.3, 7.4, 0.38, 0.33, 12); q.block(x, 7.4, 0.9, 1, 0.3, 1); }); q.box(-5.4, 7.7, 0, 5.4, 8.6, 1.5, { bottom: true }); q.slab([[-5.6, 8.6, 1.5], [5.6, 8.6, 1.5], [0, 11, 1.5]], [0, 0, -1.6]); q.box(-5.4, 0, 0, 5.4, 0.16, 1.5); sign(q, "TOWN HALL", 0, 8.15, 0.5, 9, { bare: true, z: 1.5, color: "#4A4032", exact: true }); });
    g.use(M.STONE, "#D2CBB9"); g.block(0, o.h, 0, 4.4, 5, 4.4); g.use(M.TILE, "#4F6E68"); [0, 1, 2, 3].forEach((k) => g.at(0, o.h + 5, 0, (k * Math.PI) / 2, (q) => q.tri([-2.6, 0, 2.6], [2.6, 0, 2.6], [0, 4, 0])));
    [0, 1, 2, 3].forEach((k) => g.at(0, o.h + 3.2, 0, (k * Math.PI) / 2, (q) => { q.use(M.GLOW, "#F6F0DC", 0.7); q.ball(0, 0, 2.2, 1.1, 1.1, 0.06, 16, 7); q.use(M.PAINT, "#22262B"); q.bar([0, 0, 2.3], [0, 0.85, 2.3], 0.05, 4); q.bar([0, 0, 2.3], [0.5, 0.3, 2.3], 0.05, 4); }));
    void out;
  },
  clinic(g, o) {
    const C = ["#F2A33A", "#4FA9C9", "#7CB85C", "#E06A6A"];
    walls(g, 0, 0, o.w, o.d, o.h, M.PAINT, "#EEF0EE"); flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 5, seed: 9, solar: true });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => {
      windows(q, L, 4, { gap: 3.1, fh: 3.35, w: 1.9, h: 1.5, frame: "#C9D3D6", bars: false, skip: (f, k, n) => i === 0 && f === 0 && Math.abs(k - (n - 1) / 2) < 2 });
      for (let f = 1; f < 4; f++) { q.use(M.PAINT, C[(f + i) % 4]); q.box(-L / 2 + 0.1, f * 3.35 - 0.02, 0, L / 2 - 0.1, f * 3.35 + 0.3, 0.1); }
      if (i) return;
      door(q, 0, 2.8, 2.6, { glass: true, canopy: "#4FA9C9" }); sign(q, "CHILDREN'S HOSPITAL", 0, 12.6, 0.72, 26, { bare: true, color: "#2E7FA0", exact: true });
      // The painted fish
      [[-9, 1.5, 0], [-6, 2.3, 1], [6.4, 1.4, 2], [10, 2.2, 3]].forEach(([x, y, c]) => { q.use(M.PAINT, C[c]); q.ball(x, y, 0.06, 0.6, 0.34, 0.06, 10, 6); q.tri([x - 0.5, y, 0.1], [x - 1, y + 0.3, 0.1], [x - 1, y - 0.3, 0.1], [0, 0, 1]); });
    });
  },
  training(g, o, out, team) {
    walls(g, 0, 0, o.w, o.d, 4, M.BRICK, "#8C6A52"); walls(g, -3, -1, o.w - 10, o.d - 3, 3.6, M.PAINT, "#E4E6E6", { y: 4, plinth: false }); flatRoof(g, 0, 0, o.w, o.d, 4, { plant: 0, green: true }); flatRoof(g, -3, -1, o.w - 10, o.d - 3, 7.6, { plant: 2, seed: 3, trim: team });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { if (i) return windows(q, L, 1, { gap: 3.4 }); ribbon(q, -o.w / 2 + 1, o.w / 2 - 1, 0.6, 3.3, { step: 3 }); door(q, 0, 2.2, 2.6, { glass: true, canopy: team }); sign(q, "FIRST TEAM CENTRE", 0, 4.7, 0.5, 16, { bg: team, exact: true }); });
    flagpole(out, 18, 7, 8, team, "#F2F2EE");
  },
  garage(g, o) {
    walls(g, 0, 0, o.w, o.d, o.h, M.SHEET, "#5B6670"); flatRoof(g, 0, 0, o.w, o.d, o.h, { plant: 1, seed: 7, trim: "#F2A33A" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { if (i) return windows(q, L, 1, { gap: 5, y: 1.6, w: 1.8, h: 0.9 }); [-9, -4, 1].forEach((x, k) => { q.use(k === 1 ? M.PAINT : M.SHEET, k === 1 ? "#15171A" : "#D3D8DB"); q.quad([x - 1.9, 0.02, 0.06], [x + 1.9, 0.02, 0.06], [x + 1.9, 3.3, 0.06], [x - 1.9, 3.3, 0.06], { u0: 0 }); q.use(M.PAINT, "#F2A33A"); q.box(x - 2.05, 3.3, 0, x + 2.05, 3.5, 0.14); [-2, 2].forEach((u) => q.box(x + u - 0.07, 0, 0, x + u + 0.07, 3.4, 0.14)); }); door(q, o.door, 1.4, 2.3, { glass: true }); sign(q, "APEX GARAGE", 0, 4.9, 0.8, 18, { bg: "#15171A", color: "#F2A33A", exact: true });
      q.use(M.PAINT, "#17191C"); [[11.4, 0], [11.4, 1], [11.4, 2], [12.2, 0]].forEach(([x, k]) => { q.at(x, 0.13 + k * 0.24, 0.9, 0, (p) => { for (let t = 0; t < 10; t++) { const a = t * 0.628, b2 = a + 0.628; p.bar([Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27], [Math.cos(b2) * 0.27, 0, Math.sin(b2) * 0.27], 0.11, 5); } }); }); });
  },
  station(g, o) {
    walls(g, 0, 0, o.w, o.d, 6, M.BRICK, "#A9694B"); pitched(g, 0, 0, o.w, o.d, 6, 3.4, { color: "#474C52", wallMat: M.BRICK, wall: "#A9694B", hip: true });
    walls(g, 0, 1.2, 10, o.d - 1, 8.4, M.BRICK, "#9A5B42"); pitched(g, 0, 1.2, 10, o.d - 1, 8.4, 2.6, { color: "#474C52", wallMat: M.BRICK, wall: "#9A5B42" });
    g.at(0, 0, o.d / 2, 0, (q) => { [-16, -12.4, -8.8, 8.8, 12.4, 16].forEach((x) => { win(q, x, 1, 1.7, 2.4); q.use(M.WINDOW, "#51606C"); q.plate([], 0); }); });
    g.at(0, 0, o.d / 2 + 0.72, 0, (q) => { door(q, 0, 2.6, 2.8, { glass: true, canopy: "#1F5440" }); [-3.4, 3.4].forEach((x) => win(q, x, 1, 1.5, 2.2)); q.use(M.GLOW, "#F6F0DC", 0.7); q.ball(0, 7.2, 0.1, 0.75, 0.75, 0.06, 14, 7); q.use(M.PAINT, "#22262B"); q.bar([0, 7.2, 0.18], [0, 7.75, 0.18], 0.04, 4); q.bar([0, 7.2, 0.18], [0.35, 7.05, 0.18], 0.04, 4); sign(q, "CENTRAL STATION", 0, 5.3, 0.5, 9, { bg: "#1F5440", exact: true }); });
    // The line behind it, and the 10:12
    g.use(M.CONCRETE, "#B4B4B0"); g.box(-o.w / 2 - 8, 0, -o.d / 2 - 4.4, o.w / 2 + 8, 0.7, -o.d / 2 - 0.2); g.use(M.GRAVEL, "#77736B"); g.box(-70, 0, -o.d / 2 - 9.4, 70, 0.14, -o.d / 2 - 4.6);
    g.use(M.STEEL, "#8A8F94"); [-7.7, -6.3].forEach((z) => g.box(-70, 0.14, -o.d / 2 + z - 0.04, 70, 0.28, -o.d / 2 + z + 0.04));
    [0, 1, 2].forEach((k) => g.at((k - 1) * 17, 0.3, -o.d / 2 - 7, 0, (q) => { q.use(M.STEEL, k === 1 ? "#E3E6E2" : "#1F5440"); q.box(-8.2, 0.5, -1.35, 8.2, 3.3, 1.35, { bottom: true }); q.use(M.STEEL, "#59616A"); q.box(-8, 3.3, -1.1, 8, 3.6, 1.1); [1.37, -1.37].forEach((z) => { q.use(M.WINDOW, "#27323C"); for (let i = 0; i < 6; i++) q.quad([-7.4 + i * 2.55, 1.7, z], [-5.5 + i * 2.55, 1.7, z], [-5.5 + i * 2.55, 2.7, z], [-7.4 + i * 2.55, 2.7, z], { w: 0.9, h: 0.9, u0: i, n: [0, 0, Math.sign(z)] }); }); }));
  },
  marina(g, o) {
    walls(g, 0, 0, o.w, o.d, 3.2, M.WOOD, "#6D8C99"); pitched(g, 0, 0, o.w, o.d, 3.2, 2.2, { color: "#E0E2DE", mat: M.SHEET, wallMat: M.WOOD, wall: "#6D8C99", trim: "#F0EFEA" });
    sides(g, 0, 0, o.w, o.d, (q, L, i) => { if (i) return windows(q, L, 1, { gap: 3, w: 1.4 }); door(q, 0, 1.8, 2.3, { glass: true, frame: "#F0EFEA" }); [-5, 5].forEach((x) => win(q, x, 0.9, 2.6, 1.6, { frame: "#F0EFEA" })); sign(q, "LAKE & SKY", 0, 3.75, 0.55, 12, { bg: "#F0EFEA", color: "#22506A", exact: true }); });
    g.use(M.PAINT, "#E8412F"); g.at(-7, 1.6, o.d / 2 + 0.2, 0, (q) => { for (let i = 0; i < 12; i++) { const a = i * 0.5236, b2 = a + 0.5236; q.use(M.PAINT, i % 3 ? "#F2F2EE" : "#E8412F"); q.bar([Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], [Math.cos(b2) * 0.4, Math.sin(b2) * 0.4, 0], 0.09, 6); } });
  },
};

// ── Other people's homes ─────────────────────────────────────────────────────
const WALLS = [[M.BRICK, "#97553F"], [M.BRICK, "#A9694B"], [M.BRICK, "#864A3B"], [M.PAINT, "#DCD3C0"], [M.PAINT, "#CBB79A"], [M.PAINT, "#B9C2C4"], [M.BRICK, "#B78B62"], [M.PAINT, "#E6E1D6"]];
const ROOFS = ["#5B4238", "#6E4A3B", "#474C52", "#7C5240"], DOORS = ["#7A2A25", "#28465E", "#2F5A42", "#22262A", "#C4902E", "#5B3E66"];
export function house(g, o) {
  const r = (k) => rnd(o.seed, k, 17), [mat, c] = pick(WALLS, r(1)), roof = pick(ROOFS, r(2)), two = o.h > 4, dx = r(6) > 0.5 ? o.w * 0.24 : -o.w * 0.24, frame = r(5) > 0.3 ? "#F0EFEA" : "#3A4046";
  walls(g, 0, 0, o.w, o.d, o.h, mat, c);
  sides(g, 0, 0, o.w, o.d, (q, L, i) => {
    if (i === 0) { door(q, dx, 1.05, 2.1, { color: pick(DOORS, r(7)), canopy: r(8) > 0.45 ? tone(roof, 0.95) : null }); win(q, -dx, 0.85, 2.1, 1.35, { frame }); if (two) [-dx, dx].forEach((p) => win(q, p, 3.55, 1.45, 1.25, { frame })); }
    else if (i === 2) [-1, 1].forEach((k) => { win(q, k * o.w * 0.24, 0.95, 1.5, 1.25, { frame, bars: false }); if (two) win(q, k * o.w * 0.24, 3.6, 1.2, 1.15, { frame, bars: false }); });
    else if (r(9) > 0.4) win(q, 0.8, two ? 3.6 : 1, 0.9, 1.1, { frame, bars: false });
  });
  pitched(g, 0, 0, o.w, o.d, o.h, 2.4 + r(11), { color: roof, wallMat: mat, wall: c, hip: r(12) > 0.72, chimney: r(14) > 0.5 ? 0.38 : -0.38, trim: frame });
}

/** Parts of the town (not his own plot): [{ id, key, build }]. */
export function townParts(team = TEAM) {
  const parts = [{ id: "beyond", key: "1", shadow: false, inTop: false, build: beyond }, { id: "ground", key: team, build: (out) => ground(out, team) }];
  BUILDINGS.forEach((o) => parts.push({ id: `at:${o.id}`, key: team, build: (out) => { const g = out.solid; g.at(o.x, 0, o.z, o.yaw, () => (BIG[o.id] ? BIG[o.id](g, o, out, team) : shop(out, o, team))); } }));
  // Homes a few to a part; hedges along their fronts
  for (let i = 0; i < HOUSES.length; i += 3) parts.push({ id: `homes${i}`, key: "1", build: (out) => HOUSES.slice(i, i + 3).forEach((o) => out.solid.at(o.x, 0, o.z, o.yaw, (g) => { house(g, o); g.use(M.PAVE, "#A39F95"); g.floor(-0.9 + (rnd(o.seed, 6, 17) > 0.5 ? 1 : -1) * o.w * 0.24, o.d / 2, 0.9 + (rnd(o.seed, 6, 17) > 0.5 ? 1 : -1) * o.w * 0.24, o.d / 2 + 7.4, 0.02); })) });
  parts.push({ id: "parked", key: "1", build: (out) => { const g = out.solid; PARKED.forEach(([x, z, yaw, p, k]) => car(g, x, z, yaw, CAR_PAINT[p], k, 0.02, true)); TABLES.forEach(([x, z, c]) => parasol(g, x, z, c ? "#1F5440" : "#7A4A32", "#F2EDE0")); festoon(out, [-37.6, -5], [-24, -5], 3.9); } });
  return parts;
}
export { fence, through, RING };
