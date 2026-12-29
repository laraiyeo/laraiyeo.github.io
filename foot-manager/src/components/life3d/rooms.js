/**
 * rooms.js — the inside of his home: floors, walls with windows and doors,
 * and in every slot what lifeState.js houseOf() says stands there. The plan
 * is lifeTown.js planOf(). Walls are parts of their own, so the ones between
 * him and the camera can be left out (lifeView.js).
 */
import { M } from "../world3d/materials";
import { tone } from "../world3d/geo";
import { DOOR_W, INSIDE, JOAN, planOf, roomAt, WALL_H, WALL_T } from "../../playercareer/lifeTown";
import { blockAt, chair, pieceModel } from "./pieces";

// Each home's own taste: the hall, then by room type [walls, floor material, floor colour, a second wall colour behind the main piece]
const OAK = [M.WOOD, "#B58A5C"], DARK = [M.WOOD, "#6E4A30"], PALE = [M.WOOD, "#CBB08A"], CARPET = (c) => [M.FABRIC, c], TILES = (c) => [M.PAVE, c];
const TASTE = {
  digs: { hall: ["#D9CDAE", ...CARPET("#7A3B36")], bedroom: ["#C9D3D6", ...CARPET("#6F7C72")], joan: ["#E6D9A8", ...TILES("#B9A58A")] },
  flat: { hall: ["#E9E7E1", ...OAK], living: ["#E9E7E1", ...OAK, "#7F9BA6"], bedroom: ["#E3E4E6", ...OAK, "#59667A"], kitchen: ["#EDEBE4", ...TILES("#A7AAA8")] },
  town: { hall: ["#EFE9DC", ...DARK], living: ["#E9E2D0", ...DARK, "#2F5A4C"], bedroom: ["#DCE0E4", ...DARK, "#3E4F6E"], kitchen: ["#F0ECE2", ...TILES("#8F9490")], gym: ["#D8DADC", M.PAINT, "#4A4F55", "#C22A2F"], trophy: ["#5E1F2F", ...DARK] },
  pent: { hall: ["#D9D9D6", M.STONE, "#9C9C98"], living: ["#E4E3DF", ...PALE, "#4C5560"], games: ["#3A4250", ...DARK, "#7A2C5A"], bedroom: ["#D6D2CB", ...CARPET("#A69F94"), "#5A5148"], kitchen: ["#E9E8E4", M.STONE, "#8C8C89"], trophy: ["#23272D", ...DARK] },
  villa: { hall: ["#F2F0EA", ...PALE], living: ["#F2F0EA", ...PALE, "#B9A58A"], games: ["#DDE5E4", ...PALE, "#22636B"], bedroom: ["#EFEBE2", ...PALE, "#8FA69A"], kitchen: ["#F2F0EA", ...TILES("#C9C4B8")], gym: ["#E3ECEE", M.STONE, "#7E8A8E", "#3E7F8E"], trophy: ["#2B3A4E", ...DARK] },
  estate: { hall: ["#EFE6D0", M.STONE, "#D8D0BE"], living: ["#E6D9BC", ...DARK, "#6B2430"], games: ["#2F4A3C", ...DARK, "#1F3329"], bedroom: ["#E3DACB", ...CARPET("#8E7F6A"), "#4B5A78"], kitchen: ["#EEE8DA", M.STONE, "#B9B4A6"], gym: ["#E6E9E8", ...TILES("#8E9694"), "#2F5A4C"], trophy: ["#4A1C28", ...DARK] },
};
const tasteOf = (home, type) => { const t = TASTE[home] || TASTE.digs; return t[type] || t.living || t.hall; };
const SKY = { day: "#A9D3EC", dusk: "#E9A06A", night: "#15203A" };

function wallPart(out, w, home, sky) {
  const g = out.solid, rich = home === "estate" || home === "town", cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2, along = w.x1 - w.x0 > w.z1 - w.z0;
  if (w.door) { // the front door, seen from the hall
    g.use(M.PAINT, "#F0EFEA"); g.box(w.x0 - 0.03, 0, w.z0 - 0.1, w.x1, 2.32, w.z1 + 0.1);
    g.use(M.PAINT, home === "digs" ? "#EFC23B" : "#1E2A44"); g.box(w.x0 - 0.05, 0.02, w.z0, w.x1, 2.2, w.z1);
    g.use(M.METAL, "#D9A93A"); g.ball(w.x0 - 0.08, 1.05, w.z0 + 0.12, 0.035, 0.035, 0.035, 8, 6);
    g.use(M.FABRIC, "#5A4A3A"); g.floor(w.x0 - 1.2, INSIDE.z - 0.45, w.x0 - 0.3, INSIDE.z + 0.45, 0.012);
    return;
  }
  // Each side in the colour of the room it belongs to
  const sideOf = (dx, dz) => { const r = roomAt(home, cx + dx, cz + dz); return [tasteOf(home, r ? r.type : "hall"), r]; };
  const face = (x0, z0, x1, z1, n, off) => {
    const [t, r] = sideOf(...off), back = r && Math.abs(z0 - z1) < 0.01 && ((r.side === "n" && z0 < r.cz) || (r.side === "s" && z0 > r.cz)), side = r?.type === "living" && Math.abs(x0 - x1) < 0.01 && (r.side === "n" ? x0 < r.cx : x0 > r.cx);
    const main = r?.type === "living" ? side : back, c = main && t[3] ? t[3] : t[0], put = (y0, y1, d) => g.quad([x0 + n[0] * d, y0, z0 + n[2] * d], [x1 + n[0] * d, y0, z1 + n[2] * d], [x1 + n[0] * d, y1, z1 + n[2] * d], [x0 + n[0] * d, y1, z0 + n[2] * d], { n });
    g.use(M.PAINT, c, 0.96); put(0, WALL_H, 0);
    g.use(M.PAINT, home === "digs" ? "#EFE6CF" : "#F4F3EE"); put(0, rich ? 0.2 : 0.11, 0.014);
    if (rich) { put(WALL_H - 0.13, WALL_H, 0.02); if (home === "estate" && !(r?.type === "gym")) { g.use(M.PAINT, tone(c, 0.88)); put(0.86, 0.92, 0.014); } }
  };
  if (along) { face(w.x0, w.z1, w.x1, w.z1, [0, 0, 1], [0, 0.3]); face(w.x1, w.z0, w.x0, w.z0, [0, 0, -1], [0, -0.3]); } else { face(w.x1, w.z1, w.x1, w.z0, [1, 0, 0], [0.3, 0]); face(w.x0, w.z0, w.x0, w.z1, [-1, 0, 0], [-0.3, 0]); }
  // Ends and top
  g.use(M.PAINT, "#F4F3EE"); g.floor(w.x0, w.z0, w.x1, w.z1, WALL_H);
  if (along) { g.quad([w.x1, 0, w.z1], [w.x1, 0, w.z0], [w.x1, WALL_H, w.z0], [w.x1, WALL_H, w.z1], { n: [1, 0, 0] }); g.quad([w.x0, 0, w.z0], [w.x0, 0, w.z1], [w.x0, WALL_H, w.z1], [w.x0, WALL_H, w.z0], { n: [-1, 0, 0] }); }
  // (a wall between two rooms ends inside the ones across it: seen when those are left out of the picture)
  else { const a = w.z0 + 0.02, b = w.z1 - 0.02; g.quad([w.x0, 0, b], [w.x1, 0, b], [w.x1, WALL_H, b], [w.x0, WALL_H, b], { n: [0, 0, 1] }); g.quad([w.x1, 0, a], [w.x0, 0, a], [w.x0, WALL_H, a], [w.x1, WALL_H, a], { n: [0, 0, -1] }); }
  // Windows in this wall
  planOf(home).windows.forEach((q) => {
    if (!along || Math.abs(q.z - cz) > 0.3 || q.x < w.x0 || q.x > w.x1) return;
    g.at(q.x, 0, q.z, q.yaw, (s) => {
      const r = q.wide / 2, tall = home === "villa" || home === "pent" || home === "estate", y0 = tall ? 0.45 : 0.95, y1 = 2.35;
      s.use(M.PAINT, "#F7F6F2"); s.box(-r - 0.08, y0 - 0.08, 0, r + 0.08, y1 + 0.08, 0.03);
      s.use(M.SCREEN, SKY[sky], sky === "night" ? 0.5 : 0.95); s.quad([-r, y0, 0.034], [r, y0, 0.034], [r, y1, 0.034], [-r, y1, 0.034]);
      s.use(M.SCREEN, sky === "night" ? "#101A14" : sky === "dusk" ? "#4B4A34" : "#6F8F55", 0.9); s.quad([-r, y0, 0.036], [r, y0, 0.036], [r, y0 + (y1 - y0) * 0.32, 0.036], [-r, y0 + (y1 - y0) * 0.38, 0.036]);
      s.use(M.PAINT, "#F7F6F2"); s.box(-0.02, y0, 0.03, 0.02, y1, 0.055); if (!tall) s.box(-r, (y0 + y1) / 2 - 0.02, 0.03, r, (y0 + y1) / 2 + 0.02, 0.055); s.box(-r - 0.13, y0 - 0.12, 0, r + 0.13, y0 - 0.08, 0.14, { bottom: true });
      const c = tone(tasteOf(home, roomAt(home, q.x + Math.sin(q.yaw), q.z + Math.cos(q.yaw) * 1)?.type || "hall")[3] || "#C9B58E", 1.12);
      s.use(M.FABRIC, c); [-1, 1].forEach((k) => s.sheet(12, 1, (u, t) => [k * (r + 0.02 + u * 0.3), y0 - (tall ? 0.42 : 0.25) + t * (y1 - y0 + (tall ? 0.55 : 0.4)), 0.07 + 0.022 * Math.sin(u * 19)]));
      s.use(M.STEEL, "#6A5A42"); s.bar([-r - 0.4, y1 + 0.16, 0.08], [r + 0.4, y1 + 0.16, 0.08], 0.013, 5);
    });
  });
}

function floors(out, home) {
  const g = out.solid, p = planOf(home), lay = (t, x0, z0, x1, z1) => { g.use(t[1], t[2]); g.floor(x0, z0, x1, z1, 0); };
  lay(tasteOf(home, "hall"), p.hall.x0, p.hall.z0, p.hall.x1, p.hall.z1);
  p.rooms.forEach((r) => {
    lay(tasteOf(home, r.type), r.x0, r.z0, r.x1, r.z1);
    // The threshold
    const [x, z] = r.door;
    g.use(M.WOOD, "#8A6242"); g.floor(x - DOOR_W / 2, z - WALL_T / 2, x + DOOR_W / 2, z + WALL_T / 2, 0.006);
  });
  // The foot of every wall: the rooms keep their outline where a wall is left out of the picture
  g.use(M.PAINT, "#E4E1D8"); p.walls.forEach((w) => g.box(w.x0, 0, w.z0, w.x1, 0.09, w.z1));
  // Under it all, so the edge of the plan reads as a cut-away model
  g.use(M.PAINT, "#1A1D22"); g.box(p.hall.x0 - 0.3, -0.5, Math.min(...p.rooms.map((r) => r.z0), p.hall.z0) - 0.3, p.hall.x1 + 0.3, -0.02, Math.max(...p.rooms.map((r) => r.z1), p.hall.z1) + 0.3);
  // The hall: hooks, a shoe rack, a runner
  g.use(M.FABRIC, home === "digs" ? "#A5512F" : "#59463A"); g.floor(p.hall.x0 + 0.5, INSIDE.z - 0.42, p.hall.x1 - 1.6, INSIDE.z + 0.42, 0.008);
}

function joan(out, r) {
  const g = out.solid;
  g.at(r.cx, 0, r.cz, r.yaw, (q) => {
    // Units, a stove with a pot, the crumble; a table with an oilcloth; the picture on the fridge
    q.use(M.PAINT, "#9DB89A"); blockAt(q, 0, 0, JOAN.units, 3, 0.86, 0.6); q.use(M.WOOD, "#B98C5E"); blockAt(q, 0, 0.86, JOAN.units, 3.04, 0.05, 0.66); q.use(M.PAINT, "#9DB89A"); [-1.1, -0.4].forEach((x) => blockAt(q, x, 1.5, JOAN.units - 0.12, 0.66, 0.6, 0.32));
    q.use(M.PAINT, "#F0EDE2"); blockAt(q, 0.35, 0, JOAN.units + 0.01, 0.6, 0.9, 0.62); q.use(M.PAINT, "#1B1E22"); blockAt(q, 0.35, 0.25, JOAN.units + 0.32, 0.46, 0.42, 0.01); q.use(M.STEEL, "#C22A2F"); q.cyl(0.25, JOAN.units, 0.91, 1.06, 0.12, 0.12, 14); q.use(M.PAINT, "#C98A4B"); q.cyl(-0.6, JOAN.units, 0.91, 0.98, 0.15, 0.17, 14);
    q.use(M.PAINT, "#F2EFE6"); blockAt(q, 1.2, 0, JOAN.units, 0.62, 1.75, 0.62); [["#C8102E", 1.1, 1.35], ["#CF9F2E", 1.3, 1.25], ["#86B2D3", 1.12, 1.1]].forEach(([c, x, y]) => { q.use(M.PAINT, "#FFFFFF"); blockAt(q, x, y, JOAN.units + 0.315, 0.15, 0.2, 0.004); q.use(M.PAINT, c); blockAt(q, x, y + 0.04, JOAN.units + 0.319, 0.09, 0.11, 0.004); });
    const [tx, tz] = JOAN.table; q.use(M.WOOD, "#9A7046"); [[-0.45, -0.32], [0.45, -0.32], [0.45, 0.32], [-0.45, 0.32]].forEach(([x, z]) => q.bar([tx + x, 0, tz + z], [tx + x, 0.7, tz + z], 0.03, 6)); q.use(M.FABRIC, "#D9435A"); blockAt(q, tx, 0.7, tz, 1.1, 0.03, 0.85); q.use(M.FABRIC, "#F4EEDF"); for (let i = 0; i < 4; i++) blockAt(q, tx - 0.41 + i * 0.27, 0.731, tz, 0.13, 0.002, 0.85);
    q.use(M.PAINT, "#2C5DA0"); q.ball(tx, 0.84, tz, 0.1, 0.09, 0.1, 12, 8); q.bar([tx + 0.08, 0.84, tz], [tx + 0.17, 0.9, tz], 0.018, 6); q.use(M.PAINT, "#F4F3EE"); [-0.28, 0.26].forEach((x) => q.cyl(tx + x, tz + 0.18, 0.735, 0.81, 0.032, 0.04, 9));
  });
  void chair;
}

/**
 * Parts for the inside. house: lifeState houseOf() · honours: for the
 * cabinets, best first · sky: "day" | "dusk" | "night" (the windows).
 */
export function insideParts(home, house, honours, sky) {
  const p = planOf(home), still = { shadow: false, inTop: false }, parts = [{ id: "in:floor", key: home, ...still, build: (out) => floors(out, home) }];
  p.walls.forEach((w, i) => parts.push({ id: `in:wall${i}`, key: `${home}${sky}`, ...still, wall: w, build: (out) => wallPart(out, w, home, sky) }));
  p.rooms.forEach((r) => { // (the frame of a doorway comes and goes with the wall it's in)
    const [x, z] = r.door, w = { x0: x - DOOR_W / 2, x1: x + DOOR_W / 2, z0: z - WALL_T / 2, z1: z + WALL_T / 2, frame: true };
    parts.push({ id: `in:frame-${r.id}`, key: home, ...still, wall: w, build: (out) => { out.solid.use(M.PAINT, "#F4F3EE"); [w.x0, w.x1].forEach((q) => out.solid.box(q - 0.03, 0, w.z0 - 0.02, q + 0.03, 2.2, w.z1 + 0.02)); } });
  });
  // Cabinets fill up in their order of rooms: the best things in the first
  let from = 0;
  const share = {};
  house.forEach((s) => { if (s.kind !== "cabinet" || !s.piece) return; const n = { plank: 3, vitrine: 8, trophyroom: 18 }[s.piece] || 0; share[s.key] = honours.slice(from, from + n); from += n; });
  p.rooms.forEach((r) => {
    const here = house.filter((s) => s.room === r.id && s.piece && p.slots[s.key]);
    parts.push({ id: `in:${r.id}`, key: `${home}${here.map((s) => s.key + s.piece).join()}${here.some((s) => share[s.key]) ? honours.map((h) => h.key).join() : ""}`, inTop: false, build: (out) => {
      if (r.type === "joan") joan(out, r);
      here.forEach((s) => { const [x, z, yaw] = p.slots[s.key]; out.solid.at(x, 0, z, yaw, (g) => pieceModel(g, s.piece, { honours: share[s.key], lamp: (a, b, c, k) => out.lamp(world([x, z, yaw], a, b, c), k * 0.6, "#FFD9A0") })); });
    } });
  });
  return parts;
}
export const world = ([x, z, yaw], a, b, c) => [x + Math.cos(yaw) * a + Math.sin(yaw) * c, b, z - Math.sin(yaw) * a + Math.cos(yaw) * c];
