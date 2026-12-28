/**
 * life.js — what moves on the ground: cars on the roads, people on the paths,
 * flags, tower cranes. The routes are pure functions of time; the models are
 * built once per club colour.
 */
import { Mesh, parseColor } from "./mesh";
import { hash } from "./detail";
import { shade } from "../iso";

const WORLD = 90;

/** A closed or open line of points with its length, for walking along. */
export function makePath(points, closed = false, round = 0) {
  let pts = points;
  if (round) {
    // Cut each corner with a small curve
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        out.push(pts[i]);
        continue;
      }
      const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
      const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      const r = Math.min(round, la / 2, lc / 2);
      const p = [b[0] + ((a[0] - b[0]) / la) * r, b[1] + ((a[1] - b[1]) / la) * r], q = [b[0] + ((c[0] - b[0]) / lc) * r, b[1] + ((c[1] - b[1]) / lc) * r];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4, u = 1 - t;
        out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]);
      }
    }
    pts = out;
  }
  const at = [0];
  const all = closed ? [...pts, pts[0]] : pts;
  for (let i = 1; i < all.length; i++) at.push(at[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
  return { pts: all, at, len: at[at.length - 1], closed };
}

/** Where someone is after `d` along a path: { x, y, yaw } (yaw 0 = heading along +x). */
export function along(path, d) {
  const s = ((d % path.len) + path.len) % path.len;
  let lo = 0, hi = path.at.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (path.at[m] <= s) lo = m;
    else hi = m;
  }
  const a = path.pts[lo], b = path.pts[lo + 1];
  const t = (s - path.at[lo]) / Math.max(1e-6, path.at[lo + 1] - path.at[lo]);
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, yaw: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

const ring = (m, reverse) => {
  const lo = -m, hi = WORLD + m;
  const p = [[lo, lo], [hi, lo], [hi, hi], [lo, hi]];
  return makePath(reverse ? p.reverse() : p, true, 3);
};
// Drive on the left: clockwise on the inside lane, the other way on the outside
const OUT = 150;
const LANES = [
  () => ring(1.25, false),
  () => ring(2.55, true),
  () => makePath([[44.35, WORLD + OUT], [44.35, WORLD + 2.55], [-2.55, WORLD + 2.55], [-2.55, 44.35], [-OUT, 44.35]], false, 2),
  () => makePath([[45.65, -OUT], [45.65, -2.55], [WORLD + 2.55, -2.55], [WORLD + 2.55, 45.65], [WORLD + OUT, 45.65]], false, 2),
];

/** Traffic and walkers for a ground: more of both when there's a game on. */
export function makeLife({ owned = [], matchday = false, onlyStadium = false } = {}) {
  if (onlyStadium) return { cars: [], people: [] };
  const lanes = LANES.map((f) => f());
  const cars = [];
  const nCars = matchday ? 26 : 13;
  for (let i = 0; i < nCars; i++) {
    const lane = i % 5 === 3 ? 2 : i % 5 === 4 ? 3 : i % 2;
    cars.push({ path: lanes[lane], off: hash(`car${i}`) * lanes[lane].len, speed: lane > 1 ? 7.5 : 5 + (lane ? 0.8 : 0), model: Math.floor(hash(`cm${i}`) * 6.99) });
  }
  // Keep a gap: cars in one lane go at one speed, spread out evenly
  lanes.forEach((l) => {
    const mine = cars.filter((c) => c.path === l);
    mine.forEach((c, i) => (c.off = (l.len * (i + (hash(`g${i}`) - 0.5) * 0.4)) / Math.max(1, mine.length)));
  });
  const has = (x, y) => owned.some((p) => p.x === x && p.y === y);
  const loops = [makePath([[29.3, 29.3], [60.7, 29.3], [60.7, 60.7], [29.3, 60.7]], true, 0.8), makePath([[-3.95, -3.95], [WORLD + 3.95, -3.95], [WORLD + 3.95, WORLD + 3.95], [-3.95, WORLD + 3.95]], true, 1)];
  if (has(2, 2) && has(6, 2) && has(2, 6) && has(6, 6)) loops.push(makePath([[20, 20], [70, 20], [70, 70], [20, 70]], true, 0.6));
  // Little rounds about a plot or two
  owned.forEach((p, i) => {
    if (i % 3 === 0) loops.push(makePath([[p.x * 10, p.y * 10], [p.x * 10 + 10, p.y * 10], [p.x * 10 + 10, p.y * 10 + 10], [p.x * 10, p.y * 10 + 10]], true, 0.5));
  });
  const people = [];
  const nPeople = matchday ? 84 : 30;
  for (let i = 0; i < nPeople; i++) {
    const path = loops[matchday && i % 3 ? 0 : Math.floor(hash(`pl${i}`) * loops.length * 0.9999)];
    people.push({ path, off: hash(`po${i}`) * path.len, speed: (0.55 + hash(`ps${i}`) * 0.4) * (hash(`pd${i}`) > 0.5 ? 1 : -1), side: (hash(`pw${i}`) - 0.5) * (path === loops[0] ? 0.9 : 0.45), model: Math.floor(hash(`pm${i}`) * 7.99), phase: hash(`pp${i}`) * 6 });
  }
  return { cars, people };
}

/** The models: one mesh, with the part each one takes up in it. */
export function buildModels(teamColors) {
  const m = new Mesh(8192);
  const part = {};
  const open = (key, fn) => {
    const start = m.count;
    fn();
    part[key] = [start, m.count - start];
  };
  const C = parseColor;
  // Cars: heading along +x, 1.7 long
  ["#C0392B", "#2C3E50", "#ECF0F1", "#2F7FC1", "#E9B23B", "#7F8C8D", "#3C8D5A"].forEach((c, i) =>
    open(`car${i}`, () => {
      [[-0.52, -0.36], [0.52, -0.36], [-0.52, 0.36], [0.52, 0.36]].forEach(([x, y]) => m.box(x, y, 0, 0.3, 0.12, 0.26, C("#16181C")));
      m.box(0, 0, 0.13, 1.7, 0.78, 0.3, C(c), C(shade(c, 1.12)));
      m.box(-0.1, 0, 0.43, 0.95, 0.68, 0.27, C("#25303D"), C(shade(c, 1.12)));
      m.quad([0.86, -0.32, 0.22], [0.86, -0.14, 0.22], [0.86, -0.14, 0.34], [0.86, -0.32, 0.34], [1, 0, 0], C("#FFF6D8"), 1);
      m.quad([0.86, 0.14, 0.22], [0.86, 0.32, 0.22], [0.86, 0.32, 0.34], [0.86, 0.14, 0.34], [1, 0, 0], C("#FFF6D8"), 1);
      m.quad([-0.86, -0.34, 0.24], [-0.86, -0.16, 0.24], [-0.86, -0.16, 0.34], [-0.86, -0.34, 0.34], [-1, 0, 0], C("#E33B3B"), 0.9);
      m.quad([-0.86, 0.16, 0.24], [-0.86, 0.34, 0.24], [-0.86, 0.34, 0.34], [-0.86, 0.16, 0.34], [-1, 0, 0], C("#E33B3B"), 0.9);
    }),
  );
  const team = (teamColors || []).filter(Boolean);
  const shirts = [team[0] || "#C8102E", team[1] || "#FFFFFF", team[0] || "#C8102E", "#3E5C76", "#B08968", "#6B7280", "#E07A5F", team[0] || "#C8102E"];
  const skins = ["#F1C9A5", "#8D5524", "#D9A066", "#5B3A21", "#FFDBAC", "#C68642", "#F1C9A5", "#8D5524"];
  shirts.forEach((c, i) => {
    const leg = ["#2C3440", "#3F5170", "#20242C", "#6B5B45"][i % 4];
    open(`man${i}`, () => {
      m.box(0, 0, 0.3, 0.17, 0.26, 0.32, C(c));
      m.box(0, 0, 0.63, 0.15, 0.16, 0.16, C(skins[i]), C(["#2B1B12", "#111111", "#C9A15A", "#6B4A2B"][(i * 3) % 4]));
    });
    open(`legA${i}`, () => m.box(0, -0.065, 0, 0.11, 0.1, 0.31, C(leg)));
    open(`legB${i}`, () => m.box(0, 0.065, 0, 0.11, 0.1, 0.31, C(leg)));
  });
  // Soft shadow under anything that moves: dark in the middle, clear at the rim
  open("blob", () => {
    const mid = [0, 0, 0, 105], rim = [0, 0, 0, 0];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2;
      m.v(0, 0, 0, 0, 127, 0, 0, mid);
      m.v(Math.cos(a), 0, Math.sin(a), 0, 127, 0, 0, rim);
      m.v(Math.cos(b), 0, Math.sin(b), 0, 127, 0, 0, rim);
    }
  });
  // Club flag: pole, and cloth that ripples further from it
  open("flag", () => {
    m.box(0, 0, 0, 0.14, 0.14, 7, C("#D5D9DF"));
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x0 = 0.07 + (i / n) * 2.8, x1 = 0.07 + ((i + 1) / n) * 2.8;
      [[5.2, 6.0, team[0] || "#C8102E"], [6.0, 6.8, team[1] || "#FFFFFF"]].forEach(([z0, z1, c]) => {
        const col = C(c), s0 = -127 * (i / n), s1 = -127 * ((i + 1) / n);
        [[x0, z0, s0], [x1, z0, s1], [x1, z1, s1], [x0, z0, s0], [x1, z1, s1], [x0, z1, s0]].forEach(([x, z, s]) => m.v(x, z, 0, 0, 0, 127, s, col));
      });
    }
  });
  // Tower crane: a mast one unit tall (stretched to fit) and the arm on top of it
  open("mast", () => {
    [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].forEach(([x, y]) => m.box(x, y, 0, 0.09, 0.09, 1, C("#F2B91E")));
    for (let i = 0; i < 12; i++) m.box(0, 0, i / 12, 0.5, 0.5, 0.012, C("#D9A212"));
  });
  open("jib", () => {
    m.box(3.1, 0, 0, 8.2, 0.22, 0.28, C("#F2B91E"));
    m.box(-1.9, 0, 0, 2.6, 0.22, 0.28, C("#F2B91E"));
    m.box(-2.7, 0, -0.55, 0.8, 0.5, 0.6, C("#5B6270"));
    m.box(0.35, 0.3, -0.75, 0.55, 0.45, 0.6, C("#E9EDF2"), C("#F2B91E"));
    m.box(0, 0, 0.28, 0.16, 0.16, 1.1, C("#F2B91E"));
    m.box(5.6, 0, -3.6, 0.04, 0.04, 3.6, C("#30343A"));
    m.box(5.6, 0, -4.1, 0.7, 0.7, 0.45, C("#B5654A"));
  });
  return { mesh: m, part };
}
