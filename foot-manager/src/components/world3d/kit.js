/**
 * kit.js — the parts that buildings and streets are put together from: walls
 * with windows, roofs, doors, signs, fences, benches, lamps, cars, planting.
 * Everything is drawn in a local frame: x along the front, z out of it.
 */
import { M } from "./materials";
import { mixC, rgb, rnd, tone } from "./geo";
import { putText, fitName, lineWidth } from "./glyphs";
import { readable } from "./spec";

const lerp = (a, b, t) => a + (b - a) * t;
export const FLOOR = 3.5;
export const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/** Draw something you can see through (nets, glass) from inside a solid part, in the same frame. */
export function through(g, fn) {
  const c = g.see;
  if (!c) return fn(g);
  const old = c.x;
  c.x = g.x;
  fn(c);
  c.x = old;
}
/** The four walls of a w × d block round (cx, cz): fn(q, length, side) with z = 0 on the wall, looking out. 0 front, 1 right, 2 back, 3 left. */
export function sides(g, cx, cz, w, d, fn) {
  [[w, d], [d, w], [w, d], [d, w]].forEach(([L, D], i) => g.at(cx, 0, cz, (i * Math.PI) / 2, (q) => q.at(0, 0, D / 2, 0, (s) => fn(s, L, i))));
}

/** One window: frame, pane, glazing bars and a sill. Its middle at x, standing on y. */
export function win(q, x, y, w, h, o = {}) {
  const f = o.frame || "#F1F0EB", r = w / 2, t = 0.09;
  q.use(M.PAINT, f, 0.94);
  q.quad([x - r - t, y - t, 0.02], [x + r + t, y - t, 0.02], [x + r + t, y + h + t, 0.02], [x - r - t, y + h + t, 0.02]);
  q.use(M.WINDOW, o.glass || "#51606C");
  q.quad([x - r, y, 0.045], [x + r, y, 0.045], [x + r, y + h, 0.045], [x - r, y + h, 0.045], { w: 0.98, h: 0.98, u0: 0.01 });
  q.use(M.PAINT, f);
  if (o.bars !== false && w > 0.8) q.quad([x - 0.035, y, 0.07], [x + 0.035, y, 0.07], [x + 0.035, y + h, 0.07], [x - 0.035, y + h, 0.07]);
  if (o.bars !== false && h > 1.1) q.quad([x - r, y + h * 0.62, 0.07], [x + r, y + h * 0.62, 0.07], [x + r, y + h * 0.62 + 0.07, 0.07], [x - r, y + h * 0.62 + 0.07, 0.07]);
  if (o.sill !== false) q.box(x - r - 0.18, y - 0.17, 0, x + r + 0.18, y - 0.06, 0.15);
}
/** A door with a frame, a step and (o.canopy) a little roof over it. */
export function door(q, x, w = 1.1, h = 2.2, o = {}) {
  const r = w / 2;
  q.use(M.PAINT, o.frame || "#F1F0EB");
  q.quad([x - r - 0.12, 0, 0.02], [x + r + 0.12, 0, 0.02], [x + r + 0.12, h + 0.14, 0.02], [x - r - 0.12, h + 0.14, 0.02]);
  q.use(o.glass ? M.WINDOW : M.PAINT, o.color || (o.glass ? "#4C5A66" : "#3B4A5E"));
  q.quad([x - r, 0, 0.05], [x + r, 0, 0.05], [x + r, h, 0.05], [x - r, h, 0.05], { w: 0.98, h: 0.98, u0: 0.01 });
  if (o.glass) {
    q.use(M.PAINT, "#D7DBDD");
    q.box(x - 0.04, 0, 0.05, x + 0.04, h, 0.09);
  } else {
    q.use(M.WINDOW, "#51606C");
    q.quad([x - r * 0.5, h * 0.62, 0.07], [x + r * 0.5, h * 0.62, 0.07], [x + r * 0.5, h * 0.86, 0.07], [x - r * 0.5, h * 0.86, 0.07], { w: 0.98, h: 0.98 });
  }
  q.use(M.CONCRETE, "#B4B4B0");
  q.box(x - r - 0.3, 0, 0, x + r + 0.3, 0.12, 0.7);
  if (o.canopy) {
    q.use(M.PAINT, o.canopy);
    q.box(x - r - 0.5, h + 0.3, 0, x + r + 0.5, h + 0.46, 1.1, { bottom: true });
    q.use(M.STEEL, "#59616A");
    [-1, 1].forEach((s) => q.bar([x + s * (r + 0.4), h + 0.32, 0.95], [x + s * (r + 0.4), h - 0.5, 0.05], 0.035, 4));
  }
}
/** A band of glass across a wall with posts every `step` metres. */
export function ribbon(q, x0, x1, y0, y1, o = {}) {
  q.use(M.GLAZE, o.glass || "#4A5A68");
  q.quad([x0, y0, 0.05], [x1, y0, 0.05], [x1, y1, 0.05], [x0, y1, 0.05], { v0: 0.6 });
  q.use(M.PAINT, o.frame || "#E4E6E6");
  q.box(x0 - 0.1, y0 - 0.14, 0, x1 + 0.1, y0, 0.16);
  q.box(x0 - 0.1, y1, 0, x1 + 0.1, y1 + 0.14, 0.22);
  const n = Math.max(1, Math.round((x1 - x0) / (o.step || 3.2)));
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    q.box(x - 0.06, y0, 0.02, x + 0.06, y1, 0.16);
  }
}

/** Flat roof: parapet round it, gravel or sedum, plant, solar panels. */
export function flatRoof(g, cx, cz, w, d, y, o = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, p = o.parapet ?? 0.7, e = o.eave ?? 0.18;
  g.use(o.green ? M.TURF : M.GRAVEL, o.green ? "#5F7340" : o.color || "#8C8F90");
  g.floor(x0, z0, x1, z1, y + 0.06);
  g.use(M.PAINT, o.trim || "#E8E8E4");
  g.box(x0 - e, y - 0.1, z1 - 0.3, x1 + e, y + p, z1 + e, { bottom: true });
  g.box(x0 - e, y - 0.1, z0 - e, x1 + e, y + p, z0 + 0.3, { bottom: true });
  g.box(x0 - e, y - 0.1, z0 + 0.3, x0 + 0.3, y + p, z1 - 0.3, { bottom: true });
  g.box(x1 - 0.3, y - 0.1, z0 + 0.3, x1 + e, y + p, z1 - 0.3, { bottom: true });
  const s = o.seed || 1;
  for (let i = 0; i < (o.plant ?? 1); i++) {
    const x = lerp(x0 + 2, x1 - 2, rnd(s, i, 3)), z = lerp(z0 + 1.6, z1 - 2.4, rnd(s, i, 9));
    g.use(M.SHEET, "#AEB4B8");
    g.block(x, y + 0.06, z, 2.2, 1.25, 1.5);
    g.use(M.STEEL, "#4D555C");
    g.cyl(x, z, y + 1.3, y + 1.42, 0.5, 0.5, 10);
  }
  if (o.solar) {
    const n = Math.floor((w - 2.4) / 1.9), m = Math.max(1, Math.floor((d - 3) / 2.6));
    for (let r = 0; r < m; r++)
      for (let i = 0; i < n; i++) {
        if (rnd(i, r, s) > 0.93) continue;
        const x = x0 + 1.4 + i * 1.9, z = z1 - 1.6 - r * 2.6;
        g.use(M.GLAZE, "#26395C");
        g.quad([x, y + 0.25, z], [x + 1.7, y + 0.25, z], [x + 1.7, y + 1.0, z - 1.4], [x, y + 1.0, z - 1.4], { w: 1.6, h: 3 });
        g.use(M.STEEL, "#B9BEC2");
        g.box(x, y + 0.06, z - 1.42, x + 1.7, y + 0.98, z - 1.36);
      }
  }
}

/** A pitched roof over a w × d block, ridge along x; gables closed with `wall`. */
export function pitched(g, cx, cz, w, d, y, rise, o = {}) {
  const over = o.over ?? 0.55, X = w / 2 + (o.hip ? over : over * 0.7), D = d / 2, k = rise / D, yE = y - over * k, Z = D + over;
  const hip = o.hip ? Math.min(w / 2 - 0.2, D * (o.hip === true ? 0.9 : o.hip)) : 0;
  const mat = o.mat ?? M.TILE, th = 0.14;
  const slope = Math.hypot(Z, rise + over * k);
  [1, -1].forEach((s) => {
    g.use(mat, o.color || "#7A4A3A");
    const a = [cx - s * X, yE, cz + s * Z], b = [cx + s * X, yE, cz + s * Z], c = [cx + s * (X - hip), y + rise, cz], e = [cx - s * (X - hip), y + rise, cz];
    g.quad(a, b, c, e, { w: 2 * X, h: slope });
    // eaves and the gutter
    g.use(M.PAINT, o.trim || "#EFEDE6");
    g.quad([a[0], yE - th, a[2]], [b[0], yE - th, b[2]], b, a);
    g.quad([a[0], yE - th, a[2]], [b[0], yE - th, b[2]], [b[0], y - 0.05, cz + s * D], [a[0], y - 0.05, cz + s * D]);
    g.use(M.PAINT, "#33383D");
    g.bar([a[0], yE - 0.06, a[2] + s * 0.07], [b[0], yE - 0.06, b[2] + s * 0.07], 0.075, 5);
  });
  if (hip)
    [1, -1].forEach((s) => {
      g.use(mat, o.color || "#7A4A3A");
      g.quad([cx + s * X, yE, cz + s * Z], [cx + s * X, yE, cz - s * Z], [cx + s * (X - hip), y + rise, cz], [cx + s * (X - hip), y + rise, cz], { h: slope });
      g.use(M.PAINT, o.trim || "#EFEDE6");
      g.quad([cx + s * X, yE - th, cz + s * Z], [cx + s * X, yE - th, cz - s * Z], [cx + s * X, yE, cz - s * Z], [cx + s * X, yE, cz + s * Z]);
    });
  else
    [1, -1].forEach((s) => {
      if (o.wallMat != null) {
        g.use(o.wallMat, o.wall);
        g.quad([cx + (s * w) / 2, y, cz + s * D], [cx + (s * w) / 2, y, cz - s * D], [cx + (s * w) / 2, y + rise, cz], [cx + (s * w) / 2, y + rise, cz], { w: d, w2: 0, v0: y });
      }
      g.use(M.PAINT, o.trim || "#EFEDE6");
      [1, -1].forEach((t) => {
        const x = cx + s * X, p = [x, yE, cz + t * Z], q = [x, y + rise, cz];
        g.quad([x, p[1] - 0.26, p[2]], [x, q[1] - 0.26, q[2]], q, p);
        g.quad([x, p[1] - 0.26, p[2]], [x, q[1] - 0.26, q[2]], [x - s * over * 0.7, q[1] - 0.26, q[2]], [x - s * over * 0.7, p[1] - 0.26, p[2]]);
      });
    });
  g.use(M.PAINT, tone(o.color || "#7A4A3A", 0.75));
  g.bar([cx - X + hip, y + rise + 0.03, cz], [cx + X - hip, y + rise + 0.03, cz], 0.11, 6);
  if (o.chimney) {
    const x = cx + (o.chimney === true ? 0.3 : o.chimney) * w, yc = y + rise * 0.45;
    g.use(M.BRICK, o.stack || "#8A4A38");
    g.block(x, yc, cz - 0.4, 0.95, rise * 0.55 + 1.1, 0.75);
    g.use(M.PAINT, "#B06A4C");
    [-0.22, 0.22].forEach((p) => g.cyl(x + p, cz - 0.4, yc + rise * 0.55 + 1.1, yc + rise * 0.55 + 1.5, 0.12, 0.1, 7));
  }
}

/** Walls of a block, w × d and h tall, on a darker plinth. */
export function walls(g, cx, cz, w, d, h, mat, color, o = {}) {
  g.use(mat, color);
  g.box(cx - w / 2, o.y || 0, cz - d / 2, cx + w / 2, (o.y || 0) + h, cz + d / 2, { top: false });
  if (o.plinth === false) return;
  g.use(M.CONCRETE, o.plinthC || "#8C8B87");
  g.box(cx - w / 2 - 0.08, o.y || 0, cz - d / 2 - 0.08, cx + w / 2 + 0.08, (o.y || 0) + 0.35, cz + d / 2 + 0.08);
}
/** Rows of windows over a wall L long: floors f0.. up to `floors`, about `gap` apart. o.skip(floor, i, n) leaves one out. */
export function windows(q, L, floors, o = {}) {
  const gap = o.gap || 3.2, n = Math.max(1, Math.floor((L - 1) / gap)), w = o.w || 1.25, h = o.h || 1.5, fh = o.fh || FLOOR;
  for (let f = o.from || 0; f < floors; f++)
    for (let i = 0; i < n; i++) if (!o.skip || !o.skip(f, i, n)) win(q, (i - (n - 1) / 2) * gap, (o.y || 0) + f * fh + (o.sillY ?? 0.95), w, h, o);
}

/** Lettering on a panel, or (o.bare) straight on the wall. */
export function sign(q, text, x, y, h, max, o = {}) {
  const bg = o.bg || "#1B2A3D", fg = o.color || readable("#FFFFFF", bg), s = o.exact ? text : fitName(text, max, h);
  const w = Math.min(max, lineWidth(String(s).toUpperCase()) * h) + h * 1.1;
  if (!o.bare) {
    q.use(M.PAINT, bg);
    const W = o.w || w;
    q.box(x - W / 2, y - h * 0.95, o.z || 0, x + W / 2, y + h * 0.95, (o.z || 0) + 0.16, { bottom: true });
  }
  q.use(M.TEXT, fg, o.lit === false ? 0 : 1);
  putText(q, s, [x, y, (o.z || 0) + (o.bare ? 0.05 : 0.19)], [1, 0, 0], [0, 1, 0], h, max);
}
/** A striped awning over a shop front. */
export function awning(q, x0, x1, y, out, a, b) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.8));
  for (let i = 0; i < n; i++) {
    const p = lerp(x0, x1, i / n), r = lerp(x0, x1, (i + 1) / n);
    q.use(M.PAINT, i % 2 ? b : a);
    q.quad([p, y - out * 0.42, out], [r, y - out * 0.42, out], [r, y, 0.05], [p, y, 0.05]);
    q.quad([p, y - out * 0.42 - 0.28, out], [r, y - out * 0.42 - 0.28, out], [r, y - out * 0.42, out], [p, y - out * 0.42, out]);
  }
  q.use(M.STEEL, "#59616A");
  [x0 + 0.1, x1 - 0.1].forEach((x) => q.bar([x, y - out * 0.42, out - 0.05], [x, y - 1.1, 0.05], 0.03, 4));
}
/** Railings along a line of points; o.kind: rail, mesh, picket, wall. */
export function fence(g, pts, h = 1.1, o = {}) {
  const c = o.color || "#2C3238", kind = o.kind || "rail";
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / (kind === "mesh" ? 3 : 2.2)));
    const at = (t) => [lerp(ax, bx, t), lerp(az, bz, t)];
    if (kind === "wall") {
      const yaw = Math.atan2(-(bz - az), bx - ax);
      g.at((ax + bx) / 2, 0, (az + bz) / 2, yaw, (q) => {
        q.use(o.mat ?? M.BRICK, c);
        q.block(0, 0, 0, L + 0.24, h, 0.26);
        q.use(M.CONCRETE, "#C2C0B8");
        q.block(0, h, 0, L + 0.34, 0.1, 0.38);
      });
      continue;
    }
    g.use(kind === "picket" ? M.PAINT : M.STEEL, c);
    for (let k = 0; k <= n; k++) {
      const [x, z] = at(k / n);
      g.bar([x, 0, z], [x, h, z], 0.045, 4);
    }
    const rail = (y, r = 0.03) => g.bar([ax, y, az], [bx, y, bz], r, 4);
    rail(h);
    if (kind === "mesh") {
      through(g, (q) => q.use(M.NET, c, 0.8).quad([ax, 0.05, az], [bx, 0.05, bz], [bx, h, bz], [ax, h, az]));
    } else {
      rail(0.15);
      if (kind === "picket" || o.bars) {
        const m = Math.max(2, Math.round(L / (kind === "picket" ? 0.3 : 0.4)));
        for (let k = 0; k <= m; k++) {
          const [x, z] = at(k / m);
          g.bar([x, 0.1, z], [x, h + (kind === "picket" ? 0.08 : 0), z], kind === "picket" ? 0.05 : 0.016, 3);
        }
      } else rail(h * 0.55);
    }
  }
}
export function hedge(g, x0, z0, x1, z1, h = 1.2, t = 0.8, color = "#3F5B2C") {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.4));
  g.at((x0 + x1) / 2, 0, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0), (q) => {
    q.use(M.LEAF, color, 0.92);
    q.sheet(n, 8, (s, v) => {
      const a = v * Math.PI, w = 0.92 + 0.16 * rnd(Math.round(s * n), Math.round(v * 8), 5);
      return [(s - 0.5) * L, Math.pow(Math.sin(a), 0.4) * h * w, (Math.cos(a) * t * w) / 2];
    });
    q.box(-L / 2, 0, -t * 0.42, L / 2, h * 0.8, t * 0.42);
  });
}
export function bench(g, x, z, yaw = 0) {
  g.at(x, 0, z, yaw, (q) => {
    q.use(M.WOOD, "#9A6E48");
    for (let i = 0; i < 3; i++) q.box(-0.95, 0.44, -0.24 + i * 0.17, 0.95, 0.49, -0.10 + i * 0.17);
    for (let i = 0; i < 2; i++) q.box(-0.95, 0.62 + i * 0.18, -0.34, 0.95, 0.75 + i * 0.18, -0.29);
    q.use(M.STEEL, "#2F353B");
    [-0.8, 0.8].forEach((u) => {
      q.box(u - 0.04, 0, -0.3, u + 0.04, 0.44, -0.22);
      q.box(u - 0.04, 0, 0.18, u + 0.04, 0.44, 0.26);
      q.box(u - 0.04, 0.44, -0.34, u + 0.04, 0.95, -0.28);
    });
  });
}
export function bin(g, x, z, c = "#30373D") {
  g.use(M.PAINT, c);
  g.cyl(x, z, 0, 0.9, 0.26, 0.3, 9);
}
export function planter(out, x, z, w = 1.6, d = 1.6, o = {}) {
  const g = out.solid;
  g.use(M.CONCRETE, o.color || "#B9B6AE");
  g.block(x, 0, z, w, 0.55, d);
  g.use(M.SOIL, "#4A3A2C");
  g.floor(x - w / 2 + 0.12, z - d / 2 + 0.12, x + w / 2 - 0.12, z + d / 2 - 0.12, 0.56);
  if (o.tree) out.tree(...put(g, x, 0.5, z), o.tree, 0, leaf(x + z), x, 0.35);
  else {
    const n = Math.max(1, Math.round((w * d) / 1.1));
    for (let i = 0; i < n; i++) {
      g.use(M.LEAF, pick(["#4F6E35", "#5E7F3C", "#3F5E2E"], rnd(i, x * 7, z * 3)));
      g.ball(x + (rnd(i, 1, x) - 0.5) * (w - 0.5), 0.75, z + (rnd(i, 2, z) - 0.5) * (d - 0.5), 0.42, 0.36, 0.42, 7, 5, 0.4, i);
      g.use(M.PAINT, pick(["#D9435A", "#F0C843", "#E9E6F2", "#B15BC4"], rnd(i, 4, x)));
      for (let k = 0; k < 4; k++) g.ball(x + (rnd(i, k, x + 9) - 0.5) * (w - 0.4), 1.0, z + (rnd(i, k, z + 5) - 0.5) * (d - 0.4), 0.09, 0.08, 0.09, 5, 3);
    }
  }
}
/** A local point as a world one, through the frame in force. */
export function put(g, x, y, z) {
  const f = g.x;
  if (!f) return [x, y, z];
  return [0, 1, 2].map((r) => f.m[r * 3] * x + f.m[r * 3 + 1] * y + f.m[r * 3 + 2] * z + f.t[r]);
}
export const leaf = (n) => pick(["#4E6B34", "#5B7A3A", "#466230", "#6A8440", "#3F5C2F", "#75853D"], rnd(Math.round(n * 13), 3, 1));
/** A tree by local place; `kind` 0 round, 1 tall, 2 fir. */
export function tree(out, x, z, h = 7, kind = 0, y = 0) {
  const p = put(out.solid, x, y, z), s = Math.round(p[0] * 3 + p[2] * 7);
  out.tree(p[0], p[1], p[2], h * (0.85 + 0.3 * rnd(s, 1)), kind, leaf(s), rnd(s, 2) * 6.28, 0.3 + 0.4 * rnd(s, 4));
}
export function lampPost(out, x, z, h = 5.5, o = {}) {
  const g = out.solid;
  g.use(M.STEEL, o.color || "#2E353B");
  g.cyl(x, z, 0, 0.6, 0.12, 0.09, 7);
  g.bar([x, 0.5, z], [x, h, z], 0.06, 6, 0.04);
  const a = o.yaw ?? null;
  if (a != null) {
    const dx = Math.sin(a) * 1.5, dz = Math.cos(a) * 1.5;
    g.bar([x, h, z], [x + dx, h + 0.25, z + dz], 0.045, 5);
    g.box(x + dx - 0.22, h + 0.12, z + dz - 0.22, x + dx + 0.22, h + 0.28, z + dz + 0.22);
    g.use(M.GLOW, "#FFE9BE", 1);
    g.floor(x + dx - 0.17, z + dz - 0.17, x + dx + 0.17, z + dz + 0.17, h + 0.11);
    out.lamp(put(g, x + dx, h + 0.05, z + dz), 2.6, "#FFD9A0");
  } else {
    g.use(M.GLOW, "#FFE9BE", 1);
    g.ball(x, h + 0.18, z, 0.22, 0.24, 0.22, 8, 5);
    g.use(M.STEEL, o.color || "#2E353B");
    g.cyl(x, z, h + 0.38, h + 0.5, 0.28, 0.05, 8);
    out.lamp(put(g, x, h + 0.2, z), 2.4, "#FFD9A0");
  }
}
export function flagpole(out, x, z, h, color, color2) {
  const g = out.solid;
  g.use(M.STEEL, "#E3E6E8");
  g.bar([x, 0, z], [x, h, z], 0.07, 6, 0.04);
  g.ball(x, h + 0.06, z, 0.1, 0.1, 0.1, 6, 4);
  const w = 2.1, t = 1.3, a = rnd(Math.round(x * 3), Math.round(z)) * 6;
  [[color, 0, color2 ? 0.5 : 1], color2 && [color2, 0.5, 1]].filter(Boolean).forEach(([c, v0, v1]) => {
    g.use(M.PAINT, c);
    g.sheet(8, 1, (s, v) => [x + s * w, h - 0.15 - t * (1 - lerp(v0, v1, v)) - s * s * 0.15, z + Math.sin(s * 6 + a) * 0.17 * s]);
  });
}
/** Table under a parasol, with four stools. */
export function parasol(g, x, z, a, b) {
  g.use(M.WOOD, "#A67B52");
  g.cyl(x, z, 0.7, 0.76, 0.6, 0.6, 10);
  g.use(M.STEEL, "#D5D8DA");
  g.bar([x, 0, z], [x, 2.55, z], 0.035, 5);
  for (let i = 0; i < 8; i++) {
    const p = (i / 8) * Math.PI * 2, r = ((i + 1) / 8) * Math.PI * 2;
    g.use(M.FABRIC, i % 2 ? b : a);
    g.tri([x, 2.7, z], [x + Math.cos(r) * 1.55, 2.12, z + Math.sin(r) * 1.55], [x + Math.cos(p) * 1.55, 2.12, z + Math.sin(p) * 1.55]);
  }
  g.use(M.WOOD, "#8A6242");
  for (let i = 0; i < 4; i++) {
    const p = (i / 4) * Math.PI * 2 + 0.6;
    g.cyl(x + Math.cos(p) * 1.05, z + Math.sin(p) * 1.05, 0, 0.45, 0.17, 0.17, 6);
  }
}

export const CAR_PAINT = ["#B23A34", "#2B3E55", "#E8EAEA", "#2F6FAE", "#C9A03A", "#7B8388", "#2E6B4B", "#15191D", "#A9B2B8", "#6D2E3F"];
/** A car, its nose along +z. kind: 0 hatch, 1 saloon, 2 van, 3 bus. */
export function car(g, x, z, yaw, paint, kind = 0, y = 0, fine = false) {
  g.at(x, y, z, yaw, (q) => {
    if (kind === 3) return bus(q, paint);
    const L = [2.0, 2.3, 2.5][kind], W = 0.9, H = kind === 2 ? 2.05 : 1.45, mid = kind === 2 ? 1.05 : 0.82;
    // Body: a rounded shell lofted nose to tail
    const side = kind === 2
      ? [[-1, 0.42, 1.0], [-0.98, 1.0, 1.0], [-0.9, 1.0, 1.0], [0.5, 1.0, 1.0], [0.72, 0.62, 0.98], [1, 0.36, 0.9]]
      : kind === 1
        ? [[-1, 0.62, 0.92], [-0.9, 0.86, 1], [-0.2, 0.92, 1], [0.25, 0.92, 1], [0.85, 0.74, 0.98], [1, 0.5, 0.86]]
        : [[-1, 0.66, 0.92], [-0.93, 0.95, 1], [-0.1, 0.95, 1], [0.3, 0.92, 1], [0.86, 0.74, 0.98], [1, 0.5, 0.86]];
    const top = kind === 2 ? H : mid;
    const body = (t) => {
      const f = t * (side.length - 1), i = Math.min(side.length - 2, Math.floor(f)), k = f - i;
      return [0, 1, 2].map((c) => lerp(side[i][c], side[i + 1][c], k));
    };
    q.use(M.STEEL, paint);
    q.sheet(fine ? 12 : 6, fine ? 10 : 5, (s, t) => {
      const [bz, by, bw] = body(t), a = s * Math.PI, cx = -Math.cos(a), sy = Math.sin(a), e = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
      return [e(cx, 0.35) * W * bw, 0.3 + e(sy, 0.35) * (by * top - 0.3 + (kind === 2 ? 0 : 0.0)), bz * L];
    });
    [[-1, -1], [1, 1]].forEach(([e]) => {
      const [bz, by, bw] = body(e < 0 ? 0 : 1);
      q.quad([-W * bw * 0.97, 0.3, bz * L], [W * bw * 0.97, 0.3, bz * L], [W * bw * 0.9, by * top, bz * L], [-W * bw * 0.9, by * top, bz * L], { n: [0, 0, e] });
    });
    // Cabin
    if (kind !== 2) {
      const r0 = kind === 1 ? -0.62 : -0.93, r1 = kind === 1 ? -0.36 : -0.72, f1 = 0.06, f0 = 0.46;
      const lo = mid * 0.9, w0 = W * 0.93, w1 = W * 0.72;
      const P = (z1, yy, ww, sx) => [sx * ww, yy, z1 * L];
      q.use(M.WINDOW, "#27323C");
      q.quad(P(f0, lo, w0, -1), P(f0, lo, w0, 1), P(f1, H - 0.06, w1, 1), P(f1, H - 0.06, w1, -1), { w: 0.9, h: 0.9 });
      q.quad(P(r0, lo, w0, 1), P(r0, lo, w0, -1), P(r1, H - 0.06, w1, -1), P(r1, H - 0.06, w1, 1), { w: 0.9, h: 0.9 });
      [1, -1].forEach((sx) => q.quad(P(sx > 0 ? f0 : r0, lo, w0, sx), P(sx > 0 ? r0 : f0, lo, w0, sx), P(sx > 0 ? r1 : f1, H - 0.06, w1, sx), P(sx > 0 ? f1 : r1, H - 0.06, w1, sx), { w: 0.9, h: 0.9 }));
      q.use(M.STEEL, paint);
      q.sheet(fine ? 6 : 2, fine ? 4 : 1, (s, t) => [lerp(-w1, w1, s), H - 0.07 + Math.sin(s * Math.PI) * 0.07 * Math.sin(Math.PI * lerp(0.15, 0.85, t)) + 0.02, lerp(r1, f1, t) * L]);
    } else {
      q.use(M.WINDOW, "#27323C");
      q.quad([-W * 0.86, 1.2, 0.735 * L], [W * 0.86, 1.2, 0.735 * L], [W * 0.84, 1.86, 0.54 * L], [-W * 0.84, 1.86, 0.54 * L], { w: 0.9, h: 0.9 });
      [1, -1].forEach((sx) => q.quad([sx * (W + 0.012), 1.15, (sx > 0 ? 0.62 : 0.2) * L], [sx * (W + 0.012), 1.15, (sx > 0 ? 0.2 : 0.62) * L], [sx * (W + 0.012), 1.75, (sx > 0 ? 0.2 : 0.5) * L], [sx * (W + 0.012), 1.75, (sx > 0 ? 0.5 : 0.2) * L], { w: 0.9, h: 0.9 }));
    }
    wheels(q, W, L * 0.62, 0.32, fine);
    q.use(M.GLOW, "#FFF3D2", 0.9);
    lights(q, W * 0.62, 0.62, L * (kind === 2 ? 0.995 : 1.0), 1, fine);
    q.use(M.GLOW, "#E3302C", 0.7);
    lights(q, W * 0.7, 0.74, -L * 1.0, -1, fine);
  });
}
function lights(q, x, y, z, e, fine) {
  [-1, 1].forEach((s) => (fine ? q.ball(s * x, y, z * 0.99, 0.17, 0.1, 0.05, 6, 4) : q.quad([s * x - 0.15, y - 0.09, z + e * 0.012], [s * x + 0.15, y - 0.09, z + e * 0.012], [s * x + 0.15, y + 0.09, z + e * 0.012], [s * x - 0.15, y + 0.09, z + e * 0.012], { n: [0, 0, e] })));
}
function wheels(q, W, z, r, fine = true) {
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([s, t]) => {
    const x = s * (W - 0.12), c = fine ? 12 : 7, Z = t * z;
    q.use(M.PAINT, "#17191C");
    q.bar([x - s * 0.1, r, Z], [x + s * 0.14, r, Z], r, c);
    for (let i = 0; i < c; i++) {
      const a = (i / c) * 6.2832, b = ((i + 1) / c) * 6.2832, X = x + s * 0.14;
      q.use(M.PAINT, "#17191C");
      q.tri([X, r, Z], [X, r + Math.sin(a) * r, Z + Math.cos(a) * r], [X, r + Math.sin(b) * r, Z + Math.cos(b) * r], [s, 0, 0]);
      if (!fine && i % 2) continue;
      q.use(M.STEEL, "#B7BDC2");
      q.tri([X + s * 0.01, r, Z], [X + s * 0.01, r + Math.sin(a) * r * 0.6, Z + Math.cos(a) * r * 0.6], [X + s * 0.01, r + Math.sin(b) * r * 0.6, Z + Math.cos(b) * r * 0.6], [s, 0, 0]);
    }
  });
}
function bus(q, paint) {
  const L = 5.6, W = 1.25, H = 3.1;
  q.use(M.STEEL, paint);
  q.sheet(12, 1, (s, t) => {
    const a = s * Math.PI, e = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.22);
    return [-e(Math.cos(a)) * W, 0.4 + e(Math.sin(a)) * (H - 0.4), (t - 0.5) * 2 * L];
  });
  [1, -1].forEach((s) => q.quad([-W, 0.4, s * L], [W, 0.4, s * L], [W * 0.94, H - 0.06, s * L], [-W * 0.94, H - 0.06, s * L], { n: [0, 0, s] }));
  q.use(M.WINDOW, "#27323C");
  [1, -1].forEach((s) => {
    for (let i = 0; i < 6; i++) q.quad([s * (W + 0.015), 1.45, s * (L - 0.5 - i * 1.75)], [s * (W + 0.015), 1.45, s * (L - 2.1 - i * 1.75)], [s * (W + 0.015), 2.6, s * (L - 2.1 - i * 1.75)], [s * (W + 0.015), 2.6, s * (L - 0.5 - i * 1.75)], { w: 0.9, h: 0.9, u0: i });
    q.quad([-W * 0.9, 1.2, s * (L + 0.02)], [W * 0.9, 1.2, s * (L + 0.02)], [W * 0.88, 2.75, s * (L + 0.02)], [-W * 0.88, 2.75, s * (L + 0.02)], { w: 0.9, h: 0.9 });
  });
  wheels(q, W, L * 0.62, 0.48);
}
/** Artificial or real turf with white lines: a pitch w × d (long side along x). */
export function miniPitch(g, cx, cz, w, d, o = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, n = o.bands || 8, y = o.y ?? 0.07;
  for (let i = 0; i < n; i++) {
    g.use(M.TURF, i % 2 ? o.b || "#445F30" : o.a || "#375129");
    g.floor(lerp(x0, x1, i / n), z0, lerp(x0, x1, (i + 1) / n), z1, y);
  }
  g.use(M.PAINT, "#F2F4F0");
  const t = o.line || 0.12, m = o.margin ?? 1.2, Y = y + 0.03;
  const bar = (a, b, c, e) => g.floor(Math.min(a, c), Math.min(b, e), Math.max(a, c), Math.max(b, e), Y);
  const X0 = x0 + m, X1 = x1 - m, Z0 = z0 + m, Z1 = z1 - m;
  bar(X0, Z0, X1, Z0 + t); bar(X0, Z1 - t, X1, Z1); bar(X0, Z0, X0 + t, Z1); bar(X1 - t, Z0, X1, Z1); bar(cx - t / 2, Z0, cx + t / 2, Z1);
  const ring = (px, pz, r, a0, a1) => {
    const k = 20;
    for (let i = 0; i < k; i++) {
      const p = lerp(a0, a1, i / k), q = lerp(a0, a1, (i + 1) / k);
      g.plate([[px + Math.cos(p) * r, pz + Math.sin(p) * r], [px + Math.cos(q) * r, pz + Math.sin(q) * r], [px + Math.cos(q) * (r - t), pz + Math.sin(q) * (r - t)], [px + Math.cos(p) * (r - t), pz + Math.sin(p) * (r - t)]], Y);
    }
  };
  const R = Math.min(9.15, d * 0.16);
  ring(cx, cz, R, 0, Math.PI * 2);
  const bw = Math.min(40, d * 0.55), bd = Math.min(16, w * 0.16), gw = o.goal || Math.min(7.3, d * 0.2), gh = o.goal ? 2 : 2.4;
  [[X0, 1], [X1, -1]].forEach(([x, s]) => {
    bar(x, cz - bw / 2, x + s * bd, cz - bw / 2 + t); bar(x, cz + bw / 2 - t, x + s * bd, cz + bw / 2); bar(x + s * bd, cz - bw / 2, x + s * (bd - t), cz + bw / 2);
    g.use(M.PAINT, "#F6F7F7");
    g.pipe([[x, 0, cz - gw / 2], [x, gh, cz - gw / 2], [x, gh, cz + gw / 2], [x, 0, cz + gw / 2]], 0.06, 6);
    through(g, (q) => q.use(M.NET, "#F1F3F3", 0.8).quad([x - s * 1.6, 0, cz - gw / 2], [x - s * 1.6, 0, cz + gw / 2], [x, gh, cz + gw / 2], [x, gh, cz - gw / 2]));
    g.use(M.PAINT, "#F2F4F0");
  });
}
/** A small lighting column with two lamps, aimed along yaw. */
export function floodPole(out, x, z, h, yaw) {
  const g = out.solid;
  g.use(M.STEEL, "#AEB6BB");
  g.bar([x, 0, z], [x, h, z], 0.13, 7, 0.07);
  g.at(x, h, z, yaw, (q) => {
    q.use(M.STEEL, "#59616A");
    q.box(-1.0, -0.05, -0.05, 1.0, 0.05, 0.05);
    [-0.65, 0.65].forEach((u) => {
      q.use(M.STEEL, "#2C3238");
      q.box(u - 0.33, -0.12, 0.02, u + 0.33, 0.34, 0.2, { bottom: true });
      q.use(M.GLOW, "#F6F9FF", 1);
      q.quad([u - 0.28, -0.1, 0.24], [u + 0.28, -0.1, 0.24], [u + 0.28, 0.28, 0.21], [u - 0.28, 0.28, 0.21]);
    });
  });
  out.lamp(put(g, x, h + 0.1, z), 4.5, "#EEF4FF");
}
/** Two poles and a string of warm bulbs from one to the other. */
export function festoon(out, a, b, h = 4.2, poles = true) {
  const g = out.solid;
  if (poles) {
    g.use(M.WOOD, "#6E5238");
    [a, b].forEach((p) => g.bar([p[0], 0, p[1]], [p[0], h + 0.1, p[1]], 0.07, 5));
  }
  const n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.3)), at = (t) => [lerp(a[0], b[0], t), h - Math.sin(t * Math.PI) * 0.7, lerp(a[1], b[1], t)];
  for (let i = 0; i < n; i++) {
    g.use(M.PAINT, "#22262B");
    g.bar(at(i / n), at((i + 1) / n), 0.02, 3);
    const p = at((i + 0.5) / n);
    g.use(M.GLOW, "#FFD58A", 1);
    g.ball(p[0], p[1] - 0.1, p[2], 0.09, 0.11, 0.09, 5, 4);
  }
  out.lamp(put(g, ...at(0.5)), 3.4, "#FFC978");
}
/** A marquee: white peaks in a row. */
export function marquee(g, x, z, n, w, h, c, c2) {
  for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * w;
    g.use(M.FABRIC, i % 2 && c2 ? c2 : c);
    [0, 1, 2, 3].forEach((k) => g.at(cx, 0, z, (k * Math.PI) / 2, (q) => q.sheet(6, 5, (s, t) => {
      const u = 1 - t, sag = Math.pow(t, 1.7);
      return [(s - 0.5) * w * u, h * 0.62 + h * 0.75 * sag, (w / 2) * u];
    })));
    g.use(M.STEEL, "#DADDDF");
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => g.bar([cx + (a * w) / 2, 0, z + (b * w) / 2], [cx + (a * w) / 2, h * 0.62, z + (b * w) / 2], 0.05, 5));
  }
}
export { lerp, rgb, mixC, tone, rnd };
