/**
 * lifeWalk.js — moving about in his world: on foot, behind the wheel, and the
 * camera behind him. Numbers in, numbers out: no React, no GL, so the tests
 * walk the same town the player does.
 *
 * Solids are lifeTown.js boxes and posts. Nobody gets through one: every step
 * is cut into pieces shorter than he is wide, and he's pushed out of whatever
 * he has walked into, along its side.
 */
export const BODY = 0.34; // half his width
export const WALK = 1.7, RUN = 5.4;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Shortest way round from a to b. */
export const turn = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

const CELL = 8;
/** Solids by place, so a step only looks at what's near. */
export class Solids {
  constructor(list = []) {
    this.cells = new Map();
    this.list = [];
    this.loose = []; // things that move: other cars, people standing
    list.forEach((s) => this.add(s));
  }
  add(s) {
    this.list.push(s);
    const [x0, z0, x1, z1] = s.r ? [s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r] : [s.x0, s.z0, s.x1, s.z1];
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) {
        const key = i * 4096 + k, c = this.cells.get(key);
        if (c) c.push(s);
        else this.cells.set(key, [s]);
      }
  }
  near(x, z, r) {
    const out = new Set();
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let k = Math.floor((z - r) / CELL); k <= Math.floor((z + r) / CELL); k++) this.cells.get(i * 4096 + k)?.forEach((s) => out.add(s));
    this.loose.forEach((s) => Math.abs(s.x - x) < r + s.r && Math.abs(s.z - z) < r + s.r && out.add(s));
    return out;
  }
}
/** Pushes a disc out of one solid: [dx, dz] or null. */
function push(x, z, r, s) {
  if (s.r) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz), R = r + s.r;
    if (d >= R) return null;
    return d < 1e-6 ? [R, 0] : [(dx / d) * (R - d), (dz / d) * (R - d)];
  }
  const nx = clamp(x, s.x0, s.x1), nz = clamp(z, s.z0, s.z1), dx = x - nx, dz = z - nz, d = Math.hypot(dx, dz);
  if (d >= r) return null;
  if (d > 1e-6) return [(dx / d) * (r - d), (dz / d) * (r - d)];
  // the middle itself is inside: out by the nearest side
  const o = [x - s.x0, s.x1 - x, z - s.z0, s.z1 - z], i = o.indexOf(Math.min(...o)), out = o[i] + r;
  return i === 0 ? [-out, 0] : i === 1 ? [out, 0] : i === 2 ? [0, -out] : [0, out];
}
/** A disc moved clear of everything round it: { x, z, hit, free, nx, nz }. */
export function clearOf(solids, x, z, r) {
  let hit = false, free = false, nx = 0, nz = 0;
  const near = solids.near(x, z, r + 0.5);
  for (let i = 0; i < 6; i++) {
    let moved = false;
    near.forEach((s) => {
      const p = push(x, z, r, s);
      if (!p || Math.hypot(p[0], p[1]) < 1e-5) return;
      x += p[0]; z += p[1]; nx += p[0]; nz += p[1];
      moved = hit = true;
    });
    if (!moved) { free = true; break; }
  }
  return { x, z, hit, free, nx, nz };
}
export const isFree = (solids, x, z, r = BODY) => { for (const s of solids.near(x, z, r + 0.1)) { const p = push(x, z, r - 0.01, s); if (p) return false; } return true; };

/** The nearest free place to stand: rings outward from (x, z). */
export function freeNear(solids, x, z, r = BODY, reach = 12) {
  if (isFree(solids, x, z, r)) return [x, z];
  for (let d = 0.4; d <= reach; d += 0.4) for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (isFree(solids, X, Z, r)) return [X, Z]; }
  return [x, z];
}

// ── On foot ──────────────────────────────────────────────────────────────────
export const walker = (x, z, yaw = 0) => ({ x, z, yaw, v: 0, step: 0, stuck: 0, safe: [x, z] });
/**
 * way: { x, y } from the stick (−1..1; y up the screen) · look: the way the
 * camera looks. He turns smoothly and slides along what he meets.
 */
export function walk(m, way, look, dt, solids) {
  const push1 = Math.min(1, Math.hypot(way.x, way.y)), want = push1 < 0.08 ? 0 : push1 < 0.6 ? WALK * (push1 / 0.6) + 0.35 : WALK + ((push1 - 0.6) / 0.4) * (RUN - WALK);
  m.v += clamp(want - m.v, -dt * 16, dt * 11);
  if (push1 >= 0.08) {
    // (up the screen is where the camera looks; right of it is his right)
    const a = look - Math.atan2(way.x, way.y), d = turn(m.yaw, a);
    m.yaw += clamp(d, -dt * 11, dt * 11);
    if (Math.abs(d) > 1.9) m.v *= Math.max(0, 1 - dt * 9);
  }
  const far = m.v * dt, n = Math.max(1, Math.ceil(far / (BODY * 0.6))), x0 = m.x, z0 = m.z;
  for (let i = 0; i < n; i++) {
    const c = clearOf(solids, m.x + (Math.sin(m.yaw) * far) / n, m.z + (Math.cos(m.yaw) * far) / n, BODY);
    if (!c.free) break; // no room there: stay
    m.x = c.x;
    m.z = c.z;
  }
  const went = Math.hypot(m.x - x0, m.z - z0);
  m.pace = dt > 0 ? went / dt : 0;
  m.step += went;
  // Shut in (a car parked on him, a sofa put where he stands)? Back to the last good place
  if (isFree(solids, m.x, m.z, BODY * 0.9)) {
    m.stuck = 0;
    if (Math.hypot(m.x - m.safe[0], m.z - m.safe[1]) > 1.5) m.safe = [m.x, m.z];
  } else {
    m.stuck += dt;
    if (m.stuck > 0.4) { [m.x, m.z] = freeNear(solids, isFree(solids, m.safe[0], m.safe[1]) ? m.safe[0] : m.x, isFree(solids, m.safe[0], m.safe[1]) ? m.safe[1] : m.z); m.stuck = 0; }
  }
  return m;
}

// ── Driving ──────────────────────────────────────────────────────────────────
export const driver = (x, z, yaw, car) => ({ x, z, yaw, v: 0, steer: 0, roll: 0, car, bump: 0 });
const HALF = 1.35, WIDE = 0.98;
/** way: { x: steering, y: gas (+) or brake and reverse (−) }. car: lifeData CARS (top, pull, grip). */
export function drive(m, way, dt, solids) {
  const c = m.car, bike = !!c.bike, wide = bike ? 0.4 : WIDE, half = bike ? 0.5 : HALF;
  const gas = clamp(way.y, -1, 1), top = Math.min(c.top, 30) * (gas < 0 ? 0.25 : 1); // (the streets are short)
  if (Math.abs(gas) > 0.06) {
    const braking = Math.sign(gas) !== Math.sign(m.v) && Math.abs(m.v) > 0.5;
    m.v += (braking ? Math.sign(gas) * 22 : gas * c.pull * (1 - clamp(Math.abs(m.v) / top, 0, 1) ** 2)) * dt;
  } else m.v -= clamp(m.v, -dt * 5, dt * 5);
  m.v = clamp(m.v, -c.top * 0.25, Math.min(c.top, 30));
  m.steer += clamp(clamp(way.x, -1, 1) - m.steer, -dt * 5.5, dt * 5.5);
  // Tight at walking pace, wide at speed
  const bend = m.steer * (c.grip || 2) / (1 + Math.abs(m.v) * 0.09), da = -bend * clamp(m.v / 5.5, -1, 1) * dt;
  m.yaw += da;
  const far = m.v * dt, n = Math.max(1, Math.ceil(Math.abs(far) / 0.4));
  m.bump = 0;
  for (let i = 0; i < n; i++) {
    let x = m.x + (Math.sin(m.yaw) * far) / n, z = m.z + (Math.cos(m.yaw) * far) / n, px = 0, pz = 0, twist = 0, ok = true;
    for (let k = -1; k <= 1; k++) {
      const X = x + Math.sin(m.yaw) * half * k, Z = z + Math.cos(m.yaw) * half * k, q = clearOf(solids, X, Z, wide);
      if (!q.hit) continue;
      if (!q.free) ok = false;
      const dx = q.x - X, dz = q.z - Z;
      px += dx; pz += dz;
      twist += k * (dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw));
    }
    if (px || pz) {
      const L = Math.hypot(px, pz) || 1, head = ((px / L) * Math.sin(m.yaw) + (pz / L) * Math.cos(m.yaw)) * Math.sign(m.v || 1);
      if (head < 0) { m.bump = Math.max(m.bump, -head * Math.abs(m.v)); m.v *= 1 + head * 0.9; } // straight on: stops; a glance: goes on
      m.yaw += clamp(twist * 0.35, -0.05, 0.05);
      if (!ok) { m.v = 0; break; }
      x += px; z += pz;
    }
    m.x = x; m.z = z;
    if (px || pz) break;
  }
  m.spin = (m.spin || 0) + far;
  m.roll += (clamp(bend * m.v * 0.006, -0.06, 0.06) - m.roll) * Math.min(1, dt * 6);
  return m;
}
/** Is the car's whole length free here? */
export const carFits = (solids, x, z, yaw, bike) => [-1, 0, 1].every((k) => isFree(solids, x + Math.sin(yaw) * (bike ? 0.5 : HALF) * k, z + Math.cos(yaw) * (bike ? 0.5 : HALF) * k, bike ? 0.4 : WIDE));
/** Where he gets out: his side, the other side, or behind. */
export function stepOut(m, solids) {
  const s = Math.sin(m.yaw), c = Math.cos(m.yaw);
  for (const [a, b] of [[1.75, 0], [-1.75, 0], [0, -3.2], [0, 3.2]]) { const x = m.x + c * a + s * b, z = m.z - s * a + c * b; if (isFree(solids, x, z)) return [x, z]; }
  return freeNear(solids, m.x, m.z);
}

// ── The camera behind him ────────────────────────────────────────────────────
/** How far along a ray (unit direction) the first solid is, up to `far`. */
export function sight(solids, x, y, z, dx, dy, dz, far) {
  let best = far;
  const seen = new Set();
  for (let t = 0; t <= far; t += 4) solids.near(x + dx * t, z + dz * t, 3.2).forEach((s) => seen.add(s));
  seen.forEach((s) => {
    if (s.crown) { // the leaves of a tree
      const ox = x - s.x, oy = y - s.crown[0], oz = z - s.z, b = ox * dx + oy * dy + oz * dz, c = ox * ox + oy * oy + oz * oz - s.crown[1] ** 2, D = b * b - c;
      if (c > 0 && D > 0 && b < 0) best = Math.min(best, -b - Math.sqrt(D));
    }
    if (s.r) return; // posts and trunks may come between
    let a = 0, b = best;
    for (const [o, d, lo, hi] of [[x, dx, s.x0, s.x1], [y, dy, 0, s.h], [z, dz, s.z0, s.z1]]) {
      if (Math.abs(d) < 1e-7) { if (o < lo || o > hi) return; continue; }
      const p = (lo - o) / d, q = (hi - o) / d;
      a = Math.max(a, Math.min(p, q));
      b = Math.min(b, Math.max(p, q));
      if (a > b) return;
    }
    if (a < best) best = a;
  });
  return best;
}
/** Does the line from a to b (on the plan) cross a box? */
export function crosses(ax, az, bx, bz, s) {
  let a = 0, b = 1;
  for (const [o, d, lo, hi] of [[ax, bx - ax, s.x0, s.x1], [az, bz - az, s.z0, s.z1]]) {
    if (Math.abs(d) < 1e-7) { if (o < lo || o > hi) return false; continue; }
    const p = (lo - o) / d, q = (hi - o) / d;
    a = Math.max(a, Math.min(p, q));
    b = Math.min(b, Math.max(p, q));
    if (a > b) return false;
  }
  return true;
}
/** What he could use from where he stands: the nearest of `things` ({ x, z, r }) within reach, those in front of him first. */
export function nearest(m, things, reach = 0) {
  let best = null, score = Infinity;
  things.forEach((t) => {
    const d = Math.hypot(t.x - m.x, t.z - m.z), R = (t.r || 1.6) + reach;
    if (d > R) return;
    const off = d < 0.3 ? 0 : Math.abs(turn(m.yaw, Math.atan2(t.x - m.x, t.z - m.z)));
    const s = d / R + off * 0.25 - (t.first || 0);
    if (s < score) { score = s; best = t; }
  });
  return best;
}
