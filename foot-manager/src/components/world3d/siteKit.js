/**
 * siteKit.js — the pieces the buildings on the plots share (site.js,
 * siteMore.js): ground surfaces, parking bays, modern blocks, planting.
 */
import { M } from "./materials";
import { rnd } from "./geo";
import { shield } from "./facade";
import { FLOOR as F, bench, car, CAR_PAINT, door, flatRoof, hedge, lampPost, lerp, pick, planter, ribbon, sides, tree, walls, windows } from "./kit";

export const R = 31; // half a plot inside its paths
export const second = (o) => o.home[1] || "#FFFFFF";
export const paved = (g, color = "#93918B", r = R + 1.5) => {
  g.use(M.PAVE, color);
  g.floor(-r, -r, r, r, 0.05);
};
export const lawn = (g, x0, z0, x1, z1, y = 0.09, c = "#4A6132") => {
  g.use(M.CONCRETE, "#C3C1BA");
  g.box(x0 - 0.18, 0, z0 - 0.18, x1 + 0.18, y + 0.03, z1 + 0.18, { top: false });
  g.use(M.TURF, c);
  g.floor(x0, z0, x1, z1, y + 0.03);
};
export const tarmac = (g, x0, z0, x1, z1, y = 0.08, c = "#55585C") => {
  g.use(M.TARMAC, c);
  g.floor(x0, z0, x1, z1, y);
};
/** Parking bays along x at z (depth 5, opening on +z or −z), some with a car in. */
export function bays(g, x0, x1, z, dir, o, full = 0.6, seed = 1) {
  const n = Math.floor((x1 - x0) / 2.6);
  g.use(M.PAINT, "#E9E9E4");
  for (let i = 0; i <= n; i++) g.floor(x0 + i * 2.6 - 0.05, Math.min(z, z + dir * 5), x0 + i * 2.6 + 0.05, Math.max(z, z + dir * 5), 0.12);
  for (let i = 0; i < n; i++) {
    if (rnd(i, seed, Math.round(z)) > full) continue;
    const k = rnd(i, seed, 7);
    car(g, x0 + (i + 0.5) * 2.6, z + dir * 2.6, (rnd(i, seed, 2) > 0.4 ? 0 : Math.PI) + (dir > 0 ? Math.PI : 0), pick(CAR_PAINT, rnd(i, seed, 3)), k > 0.86 ? 2 : k > 0.45 ? 1 : 0, 0.09);
  }
}
/** A modern block: floors of glass or wall with ribbon windows, slabs showing, flat roof. */
export function block(g, cx, cz, w, d, n, o = {}) {
  const fh = o.fh || F, h = n * fh + (o.extra || 0);
  walls(g, cx, cz, w, d, h, o.mat ?? M.PAINT, o.color || "#E4E3DD", { plinth: o.plinth });
  sides(g, cx, cz, w, d, (q, L, side) => {
    const glassy = o.glass === true || (o.glass || []).includes?.(side);
    if (glassy) {
      q.use(M.GLAZE, o.tint || "#4A5C6B");
      q.quad([-L / 2 + 0.3, 0.35, 0.06], [L / 2 - 0.3, 0.35, 0.06], [L / 2 - 0.3, h - 0.25, 0.06], [-L / 2 + 0.3, h - 0.25, 0.06], { v0: 0.35 });
      q.use(M.PAINT, o.trim || "#E8EAEA");
      for (let f = 1; f < n; f++) q.box(-L / 2 - 0.05, f * fh - 0.16, 0, L / 2 + 0.05, f * fh + 0.16, 0.28, { bottom: true });
      if (o.fins) {
        const m = Math.round(L / 1.6);
        q.use(M.STEEL, o.fins);
        for (let i = 0; i <= m; i++) q.box(-L / 2 + (L * i) / m - 0.06, 0.4, 0, -L / 2 + (L * i) / m + 0.06, h, 0.5);
      }
    } else if (o.punched) windows(q, L, n, { fh, gap: o.gap || 3, w: o.ww || 1.3, h: o.wh || 1.7, frame: o.frame, from: side === 0 && o.shop ? 1 : 0, skip: o.skip });
    else for (let f = side === 0 && o.shop ? 1 : 0; f < n; f++) ribbon(q, -L / 2 + 1, L / 2 - 1, f * fh + 0.95, f * fh + fh - 0.75, { frame: o.trim });
    if (side === 0 && o.shop) {
      q.use(M.GLAZE, "#5A6B78");
      q.quad([-L / 2 + 0.6, 0.3, 0.06], [L / 2 - 0.6, 0.3, 0.06], [L / 2 - 0.6, fh - 0.6, 0.06], [-L / 2 + 0.6, fh - 0.6, 0.06], { v0: 0.6 });
    }
    if (side === 0 && o.door !== false) door(q, o.doorX || 0, 2.4, 2.6, { glass: true, canopy: o.canopy });
  });
  flatRoof(g, cx, cz, w, d, h, { trim: o.trim, solar: o.solar, green: o.green, plant: o.plant ?? 2, seed: Math.round(w * 3 + cz) });
  return h;
}
/** Beds, lamps and benches along the front of a plot. */
export function forecourt(out, o, z = R - 3, n = 2) {
  const g = out.solid;
  for (let i = 0; i < n; i++) {
    const x = lerp(-R + 5, R - 5, n === 1 ? 0.5 : i / (n - 1));
    planter(out, x, z, 4.2, 1.5);
    bench(g, x + (x > 0 ? -4.4 : 4.4), z, Math.PI);
  }
  [-R + 1, R - 1].forEach((x) => lampPost(out, x, z + 1.6));
}
export const greenEdge = (out, sidesOf = "blr", h = 7) => {
  const g = out.solid;
  if (sidesOf.includes("b")) {
    hedge(g, -R, -R, R, -R, 1.3);
    for (let i = 0; i < 6; i++) tree(out, -R + 6 + i * 10, -R + 2.6, h, i % 3 === 1 ? 1 : 0);
  }
  if (sidesOf.includes("l")) hedge(g, -R, -R, -R, R - 12, 1.1);
  if (sidesOf.includes("r")) hedge(g, R, -R, R, R - 12, 1.1);
};
export const bricks = ["#9A5540", "#8B4A3A", "#A8674A", "#7E4B3C"];

export const k2 = (s, o) => (s > 0 ? o.home[0] : second(o));

/** A football shirt cut out of board: r = half its height. */
export function shirt(q, x, y, z, r, a, b) {
  q.use(M.PAINT, a);
  const p = [[-0.55, -1], [0.55, -1], [0.55, 0.25], [0.8, 0.05], [1.1, 0.45], [0.55, 1], [0.22, 1], [0, 0.82], [-0.22, 1], [-0.55, 1], [-1.1, 0.45], [-0.8, 0.05], [-0.55, 0.25]].map(([u, v]) => [x + u * r, y + v * r, z]);
  q.slab(p, [0, 0, 0.12 * Math.max(1, r)]);
  q.use(M.PAINT, b);
  const Z = z + 0.12 * Math.max(1, r) + 0.02;
  q.quad([x - 0.14 * r, y - r, Z], [x + 0.14 * r, y - r, Z], [x + 0.14 * r, y + 0.78 * r, Z], [x - 0.14 * r, y + 0.78 * r, Z]);
}
export function picnic(g, x, z) {
  g.at(x, 0, z, rnd(Math.round(x * 3), Math.round(z * 5)) * 0.5 - 0.25, (q) => {
    q.use(M.WOOD, "#A67B52");
    q.box(-1, 0.7, -0.4, 1, 0.78, 0.4, { bottom: true });
    [-0.78, 0.78].forEach((s) => q.box(-1, 0.42, s - 0.14, 1, 0.48, s + 0.14, { bottom: true }));
    [-0.7, 0.7].forEach((u) => { q.bar([u, 0, -0.8], [u, 0.72, -0.2], 0.045, 4); q.bar([u, 0, 0.8], [u, 0.72, 0.2], 0.045, 4); });
  });
}
/** A long banner hung on a wall. */
export function banner(g, x, z, y, h, c, o) {
  g.at(x, 0, z, 0, (q) => {
    q.use(M.PAINT, c);
    q.quad([-0.9, y - h, 0.12], [0.9, y - h, 0.12], [0.9, y, 0.12], [-0.9, y, 0.12]);
    shield(q, 0, y - 1.3, 0.14, 0.7, o);
  });
}
