/**
 * arcadeCore.js — the ground rules of a chance you play yourself: how people
 * run, how a ball flies, who can reach it. Shared by engine/arcade.js (the
 * chance and the hero) and engine/arcadeMinds.js (everybody else).
 *
 * Coordinates: metres, the hero's side always attacks towards u = 105
 * (v runs 0..68 across; facing up the pitch, larger v is to the right).
 */
export const L = 105, W = 68, GOAL_V = 34, POST = 3.66, BAR = 2.44;
export const G = 9.81, ROLL = 4.2; // how quickly a rolling ball slows
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const hyp = Math.hypot;
export const dist = (a, b) => hyp(a.u - b.u, a.v - b.v);
export const mkRng = (seed) => {
  let s = seed >>> 0 || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
/** About a standard normal, never beyond 4.2. */
export const gauss = (r) => {
  let n = 0;
  for (let i = 0; i < 6; i++) n += r();
  return (n - 3) / 0.7071;
};

export const outfield = (A, side) => A.ps.filter((p) => p.side === side && !p.gk);
export const keeper = (A, side) => A.ps.find((p) => p.side === side && p.gk);
export const note = (A, type, p, o = {}) => A.log.push({ type, pid: p?.id, t: A.t, ...o });
export const inBox = (p) => (p.side === "us" ? p.u < 16.5 : p.u > 88.5) && Math.abs(p.v - GOAL_V) < 20.2;

// ── Running ──────────────────────────────────────────────────────────────────
/**
 * Towards the velocity (wu, wv): no faster than legs can push (p.acc m/s²,
 * a little more to stop or turn than to set off), and easing in at the end,
 * so nobody ever jumps from one speed or direction to another.
 */
export function go(p, wu, wv, dt, push = 1) {
  const du = wu - p.vu, dv = wv - p.vv, d = hyp(du, dv);
  if (d < 1e-4) return;
  const a = p.acc * push * (wu * p.vu + wv * p.vv < 0 ? 1.35 : 1);
  const k = Math.min(1 - Math.exp(-dt * 11), (a * dt) / d);
  p.vu += du * k;
  p.vv += dv * k;
}
/** To a place, slowing down in time to stop there. */
export function steer(p, u, v, dt, speed) {
  const du = u - p.u, dv = v - p.v, d = hyp(du, dv);
  const s = d < 0.12 ? 0 : Math.min(speed, Math.sqrt(2 * p.acc * 0.45 * d));
  go(p, d > 0.01 ? (du / d) * s : 0, d > 0.01 ? (dv / d) * s : 0, dt);
}

// ── Who can reach what ───────────────────────────────────────────────────────
/** 0 = nobody near him, 1 = a man on his toes. */
export function pressure(A, p) {
  let m = 9;
  for (const q of A.ps) if (q.side !== p.side && !q.gk && q.stun <= 0) m = Math.min(m, dist(p, q));
  return clamp((3.2 - m) / 2.4, 0, 1);
}
/** How open the lane from a to (u, v) is: 1 = nobody near it. */
export function lane(A, a, u, v, side) {
  const du = u - a.u, dv = v - a.v, d = hyp(du, dv) || 1;
  let open = 1;
  for (const p of A.ps) {
    if (p.side === side || p.stun > 0.3) continue;
    const k = clamp(((p.u - a.u) * du + (p.v - a.v) * dv) / (d * d), 0, 1.02);
    if (k < 0.08) continue;
    const off = hyp(a.u + du * k - p.u, a.v + dv * k - p.v);
    open = Math.min(open, clamp((off - 0.5) / (1.1 + k * d * 0.09), 0, 1));
  }
  return open;
}
/** The last-but-one opponent's line for a side attacking. */
export function offsideLine(A, side) {
  const us = side === "us", xs = A.ps.filter((p) => p.side !== side).map((p) => p.u).sort((a, b) => (us ? b - a : a - b));
  const second = xs[1] ?? (us ? L : 0);
  return us ? Math.max(second, A.ball.u, L / 2) : Math.min(second, A.ball.u, L / 2);
}
/** Where a ball on the move can be met by p, and how long that takes. */
export function meet(A, p) {
  const b = A.ball, sp = hyp(b.vu, b.vv), roll = b.roll || ROLL, stops = sp / roll, step = sp > 12 ? 0.06 : 0.12; // (a quick ball is looked at more closely)
  for (let t = 0.1; t < 2.6; t += step) {
    const on = b.z > 0.05 || b.vz > 1 ? t : Math.min(t, stops) * (1 - (roll * Math.min(t, stops)) / 2 / Math.max(0.1, sp)), u = b.u + b.vu * on, v = b.v + b.vv * on;
    if (hyp(u - p.u, v - p.v) < p.max * Math.max(0, t - 0.12) + 0.6) return { u: clamp(u, 0.5, L - 0.5), v: clamp(v, 0.5, W - 0.5), t };
  }
  return { u: b.u, v: b.v, t: 3 };
}
/** Would the keeper be out to a ball that takes T seconds to (u, v) before q can do anything with it? */
export function keeperFirst(A, q, u, v, T = 0) {
  const g = keeper(A, q.side === "us" ? "them" : "us");
  return !!g && hyp(g.u - u, g.v - v) / 6.4 < Math.max(T, hyp(q.u - u, q.v - v) / q.max) + 0.15;
}
/** How good a place this is to shoot from, for a side attacking u = 105 (us) or 0 (them): 0..0.8, about a goal's worth. */
export function xgAt(u, v, side = "us") {
  const x = Math.max(0.5, side === "us" ? L - u : u), y = v - GOAL_V, ang = Math.atan2(7.32 * x, x * x + y * y - 13.4);
  return clamp(1.15 * Math.exp(-hyp(x, y) / 8.4) * clamp((ang < 0 ? ang + Math.PI : ang) / 0.55, 0.12, 1.25), 0, 0.8);
}

// ── The ball ─────────────────────────────────────────────────────────────────
/** His ball. It isn't put at his feet: it gets there (moveBall), or it would jump. */
export const give = (A, p, now = false) => {
  const b = A.ball;
  Object.assign(b, { owner: p.id, last: p.id, vu: 0, vv: 0, vz: 0, curl: 0, roll: 0, shot: null, air: false });
  if (now) {
    Object.assign(b, { u: p.u + p.fu * 0.6, v: p.v + p.fv * 0.6, z: 0, net: 0 });
    A.net = null; // (a fresh ball: the last one may have ended up in the goal)
  }
  p.have = 0;
};
export function strike(A, p, vu, vv, vz, o = {}) {
  const b = A.ball;
  if (b.owner === p.id || b.z < 0.3) b.z = Math.max(b.z, 0.05);
  Object.assign(b, { owner: null, last: p.id, vu, vv, vz, curl: o.curl || 0, roll: o.roll || 0, shot: o.shot || null, air: vz > 2, target: o.target || null, cross: !!o.cross, drop: null });
  p.cool = o.cool || 0.4;
  if (p.hero) A.acted = { u: b.u, v: b.v };
  if (p.side === "us") A.passer = o.shot ? A.passer : { id: p.id, t: A.t };
  note(A, "kick", p, { shot: !!o.shot, head: !!o.head });
}
/** How hard a pass over d metres is hit when nobody says how hard, 0..1 as the power of a shot. */
export const weightFor = (d) => clamp(0.06 + d / 60, 0.1, 0.75);
/**
 * A pass along the grass over d metres: it leaves the boot as quick as a shot
 * of the same power does. To feet it zips all the way; into space it's struck
 * so that it holds up where he's going to run onto it.
 * → { v0 m/s, roll: how quickly it slows, T seconds until it's there }
 */
export function weigh(A, p, d, { through = false, power = weightFor(d), pace = 1 } = {}) {
  const v0 = shotSpeed(A, p, power) * pace, end = through ? 6.5 : 13;
  const roll = clamp((v0 * v0 - end * end) / (2 * Math.max(4, d)), ROLL, through ? 15 : 11);
  return { v0, roll, T: (v0 - Math.sqrt(Math.max(4, v0 * v0 - 2 * roll * d))) / roll };
}

/** What passing and vision come to between them, 0..1: how true his passes are and how far ahead of a runner he plays them. */
export const passSkill = (h) => clamp(((h.shortPass + h.vision) / 2 - 40) / 59, 0, 1);
/** How far off a pass goes, in radians (long: over 22 m or lifted). */
export const passOff = (skill, perks, long = false) => (0.06 - 0.045 * skill) * (perks?.has("incisive") ? 0.6 : 1) * (long && perks?.has("longball") ? 0.5 : 1);
/** Metres a ball into space is played ahead of the runner. */
export const leadFor = (skill) => 4.5 + 3.5 * skill;
/** Metres a cross drifts from where it was meant. */
export const crossSd = (skill) => (1 - skill) * 2.4 + 0.35;
/** Seconds a lifted pass over d metres is in the air: the harder, the flatter. */
export const lobTime = (d, power = 0.5) => clamp(d / (16 + power * 10), 0.8, 1.8);
/** Where q will be when a pass from p gets to him (through: into the space ahead of him). */
export function leadOf(A, p, q, { through = false, lob = false, power, pace = 1 } = {}) {
  const s = p.side === "us" ? 1 : -1, skill = p.hero ? passSkill(A.h) : clamp((p.a.pas - 40) / 55, 0, 1);
  let tu = q.u, tv = q.v, T = 0.5;
  for (let i = 0; i < 3; i++) {
    T = lob ? lobTime(hyp(tu - p.u, tv - p.v), power) : weigh(A, p, hyp(tu - p.u, tv - p.v), { through, power, pace }).T;
    tu = q.u + q.vu * T * 0.9 + (through ? s * leadFor(skill) * clamp((s > 0 ? L - q.u : q.u) / 26, 0.35, 1) : 0); // (less, the nearer the goal: the keeper is there)
    tv = q.v + q.vv * T * 0.9 + (through ? clamp(GOAL_V - q.v, -3, 3) * 0.4 : 0);
  }
  return { u: clamp(tu, 1.5, L - 2.5), v: clamp(tv, 1.5, W - 1.5), T, skill };
}
export function passTo(A, p, q, { through = false, lob = false, curl = 0, pace = 1, power } = {}) {
  const t = leadOf(A, p, q, { through, lob, power, pace }), d = hyp(t.u - p.u, t.v - p.v);
  const off = gauss(A.rng) * passOff(t.skill, p.hero ? A.perks : null, lob || d > 22) * (pressure(A, p) > 0.6 ? 1.4 : 1);
  const a = Math.atan2(t.v - p.v, t.u - p.u) + off, T = t.T;
  if (lob) strike(A, p, Math.cos(a) * (d / T), Math.sin(a) * (d / T), (G * T) / 2 + 0.3, { target: q.id, curl });
  else {
    const w = weigh(A, p, d, { through, power, pace });
    strike(A, p, Math.cos(a) * w.v0, Math.sin(a) * w.v0, 0, { target: q.id, roll: w.roll });
  }
  if (lob) A.ball.drop = { u: t.u, v: t.v, t: A.t + T };
  // Offside is judged as the ball is played
  const line = offsideLine(A, p.side);
  if ((p.side === "us" ? q.u - line : line - q.u) > 0.9 && (p.side === "us" ? q.u > L / 2 : q.u < L / 2)) A.ball.offside = q.id;
  else A.ball.offside = null;
}
/** A cross to (u, v), arriving at head height. */
export function crossTo(A, p, u, v, skill, curl = 0, hang = 1) {
  const d = hyp(u - p.u, v - p.v), sd = crossSd(skill), b = A.ball;
  const tu = u + gauss(A.rng) * sd * 0.6, tv = v + gauss(A.rng) * sd, T = clamp(d / 21, 0.75, 2.1) * hang, dd = hyp(tu - b.u, tv - b.v) || 1;
  const vu = (tu - b.u) / T, vv = (tv - b.v) / T, nu = -(tv - b.v) / dd, nv = (tu - b.u) / dd;
  strike(A, p, vu - 0.5 * curl * nu * T, vv - 0.5 * curl * nv * T, (1.85 + 0.5 * G * T * T) / T, { curl, cross: true });
  b.drop = { u: tu, v: tv, t: A.t + T };
  b.offside = null;
}

/**
 * A shot at goal. aim: { v: metres from the middle of the goal, z: height }.
 * The keeper reads it as it's struck (readShot) and goes; whether he gets
 * there is settled by where his body and hands are when the ball arrives.
 * time: seconds in the air, for a chip (else its speed says) · ground: along the grass.
 */
export function shootAt(A, p, aim, { power = 0.6, sigma = 0.6, head = false, curl = 0, spot = null, time = 0, ground = false } = {}) {
  const s = p.side === "us" ? 1 : -1, goalU = s > 0 ? L : 0, b = A.ball;
  if (spot) Object.assign(b, spot);
  const D = Math.max(1.5, hyp(goalU - b.u, GOAL_V + aim.v - b.v));
  const tv = GOAL_V + aim.v + gauss(A.rng) * sigma + A.wind * clamp(D / 25, 0, 1.4), up = gauss(A.rng) * sigma * 0.42, tz = ground ? 0.12 : Math.max(0.12, aim.z + up);
  const speed = shotSpeed(A, p, power, head);
  const T = time || D / speed, z0 = Math.max(b.z, 0.1), du = goalU - b.u, dv = tv - b.v, dd = hyp(du, dv) || 1, nu = -dv / dd, nv = du / dd;
  const vz = ground ? 0 : (tz - z0) / T + 0.5 * G * T;
  strike(A, p, (du / dd) * (dd / T) - 0.5 * curl * nu * T, (dv / dd) * (dd / T) - 0.5 * curl * nv * T, vz, { shot: { by: p.id, side: p.side, tv, tz, T, at: A.t, D, head, chip: time > 0 }, curl, head, cool: 0.7 });
  if (p.hero) {
    A.stats.shots++;
    A.tries.push({ u: b.u, v: b.v, to: null, how: null });
  }
  b.shot.on = Math.abs(tv - GOAL_V) < POST && tz < BAR;
  b.shot.v0 = { u: b.u, v: b.v, vu: b.vu, vv: b.vv, vz, z: z0, curl, nu, nv };
  const g = keeper(A, p.side === "us" ? "them" : "us");
  if (g && !g.hero) readShot(A, g, curl);
}
export const shotSpeed = (A, p, power, head = false) => (head ? 13 + power * 6 : (16.5 + power * 15) * (p.hero ? 0.86 + (A.kind === "freekick" ? 0.12 : (A.h.power / 100) * 0.2) + (A.perks.has("hammer") ? 0.06 : 0) : 0.9 + (p.a.sho / 100) * 0.14));

/** Where the ball will be when it reaches the keeper's line. */
export function crossing(A, g) {
  const s = A.ball.shot?.v0;
  if (!s) return null;
  // (u over time is all but straight)
  const t = Math.max(0, (g.u - s.u) / (s.vu || 0.001)), z = Math.max(0.05, s.z + s.vz * t - 0.5 * G * t * t);
  return { t, v: s.v + s.vv * t + 0.5 * s.curl * s.nv * t * t, z };
}

// ── Keepers ──────────────────────────────────────────────────────────────────
export const ARMS = 1.05; // how far his hands are from his middle at full stretch
/** A computer keeper sees the shot: when he goes, which way, and how well he has read it. */
export function readShot(A, g, curl = 0) {
  const c = crossing(A, g), b = A.ball;
  if (!c || (g.dive?.fwd && A.t - g.dive.at < 1.35)) return; // (he's down at somebody's feet: what's past him is past him)
  const q = clamp((g.a.ovr - 45) / 48, 0, 1.08) * (0.9 + 0.1 * A.rivals), pen = A.kind === "penalty", r = A.rng;
  g.dive = null;
  if (Math.abs(b.shot.tv - GOAL_V) > POST + 1.1 || b.shot.tz > 3.2) return; // he can see it's going wide
  let v = c.v + gauss(r) * (0.6 - 0.36 * q), z = c.z + gauss(r) * (0.2 - 0.12 * q);
  const react = pen ? 0.02 : 0.37 - 0.14 * q + r() * 0.12 + Math.abs(curl) * 0.002 + (A.byId[b.shot.by]?.hero && A.perks.has("knuckle") && Math.abs(curl) < 1.6 && !b.shot.chip && !b.shot.head ? 0.11 : 0) + (A.kind === "freekick" ? 0.22 + (A.byId[b.shot.by]?.hero ? clamp((A.h.setPieces - 60) / 40, -0.4, 1) * 0.16 : 0) : 0) + (b.shot.head ? -0.13 : 0);
  // From the spot he has to guess
  if (pen && r() > 0.38 + q * 0.12) v = 2 * g.v - v - Math.sign(v - g.v || 1) * 0.6;
  const speed = (pen ? 2.7 : 3.3) + q * 1.5;
  dive(A, g, v, z, { speed, read: true });
  // He's off as it leaves the boot, towards where it's going. His reactions say how far he gets:
  // what he'd have covered had he stood there taking it in is what he covers by the time it arrives.
  const d = g.dive, late = Math.max(0, c.t - react);
  if (d.small) return void (d.go = Math.min(d.go, 3.2 * late));
  const a = (c.v - g.v) * d.way, got = late > 0.013 ? covered(late, speed, d.go) : null;
  const most = got ? got.done + got.ext * ARMS : 0, beaten = a > (got ? Math.max(0.66, most + 0.52) : 0.66);
  let by = clamp(most - ARMS, 0.15, 2.5); // (how far his body goes)
  if (beaten) {
    d.past = true;
    by = clamp(a - ARMS - 0.55, 0.15, Math.max(by, speed * 0.75 * c.t));
    const along = a - by;
    if (along <= ARMS + 0.33) {
      // Not wide of him, so under him or over him
      const f = clamp(along / ARMS, 0, 1), miss = (h) => Math.abs(c.z - lerp(0.35 + h * 0.35, h, f)), over = clamp(c.z + 0.95, 1.2, 1.85);
      d.h = c.z > 0.85 && miss(0.12) > miss(over) ? 0.12 : over;

    }
  }
  // (at full stretch as it gets there; one from a long way off he takes a step or two to first)
  const T = Math.max(0.12, c.t - 0.02), leap = Math.min(T, 0.7), wait = T - leap, steps = clamp(2.4 * wait, 0, by - 0.15);
  Object.assign(d, { at: A.t + 0.02 + wait, plan: { leap, full: clamp(leap * 1.7, 0.2, 0.38), by: by - steps, step: wait > 0 ? steps / wait : 0 } });
}
/** How far a dive has got t seconds after he went. */
function covered(t, speed, go) {
  let done = 0;
  for (let k = 0; k < t; k += 1 / 60) done += Math.min(Math.max(0, go - done), (k < 0.55 ? speed * clamp(0.55 + k * 4, 0, 1) : speed * Math.exp(-(k - 0.55) * 6)) / 60);
  return { done, ext: clamp(t / 0.26, 0, 1) };
}
/** Off he goes: his hands to (v, z). Near him he only shifts and catches. */
export function dive(A, g, v, z, { at = A.t, speed = 4.5, read = false } = {}) {
  const need = v - g.v, far = Math.abs(need), way = Math.sign(need) || 1, small = far < 0.62;
  g.dive = { at, way, speed, read, small, h: clamp(z, 0.12, 2.35), go: small ? far : clamp(far - ARMS, 0.25, 2.5), from: g.v, ext: 0, done: 0, lie: 0 };
}
/** Down at a man's feet, or out in front of him: headlong towards (u, v), hands first. */
export function plunge(A, g, u, v, { speed = 5 } = {}) {
  const du = u - g.u, dv = v - g.v, far = hyp(du, dv) || 1;
  g.dive = { at: A.t, fwd: true, feet: true, du: du / far, dv: dv / far, way: Math.sign(dv) || 1, speed, read: false, small: false, h: 0.2, go: clamp(far - ARMS + 0.15, 0.3, 2.7), from: g.v, ext: 0, done: 0, lie: 0 };
}
/** Straight up, arms and all, and a step to the side (v) if he needs one: for what's too high for a man on the ground. */
export const HOP = 0.55, HOP_FOR = 0.78;
export function jump(A, g, v = g.v) {
  const need = clamp(v - g.v, -0.75, 0.75);
  g.dive = { at: A.t, jump: true, small: true, way: Math.sign(need) || 1, speed: 0, read: false, h: 2.4, go: Math.abs(need), from: g.v, ext: 0, done: 0, lie: 0, hop: 0 };
}
/** Is he up in the air just now? */
export const airborne = (g) => !!g.dive?.jump && g.dive.hop > 0.08;

/** A keeper on his way: a push, through the air, a slide along the grass, and up again. */
export function moveDive(A, g, dt) {
  const d = g.dive, pl = d.plan, r = A.t - d.at;
  if (d.jump) {
    d.t = r;
    d.hop = HOP * Math.max(0, Math.sin((Math.PI * clamp(r - 0.09, 0, HOP_FOR - 0.16)) / (HOP_FOR - 0.16)));
    const s = Math.min(d.go - d.done, 2.4 * dt);
    g.v += d.way * s;
    d.done += s;
    d.ext = Math.min(0.35, r * 2);
    g.vu *= Math.exp(-dt * 3);
    g.vv *= Math.exp(-dt * 3);
    if (r > HOP_FOR) g.dive = null;
    return true;
  }
  if (r < 0) {
    if (!pl?.step) return false;
    g.v += d.way * pl.step * dt;
    g.vu = g.vv = 0;
    return true;
  }
  // (t: how far through it he is; with a plan it's in time with the ball)
  const t = (d.t = pl ? (r < pl.leap ? (r / pl.leap) * pl.full : pl.full + r - pl.leap) : r);
  if (d.small) {
    // a step across, hands to the ball
    const left = d.go - d.done, s = Math.min(left, 3.2 * dt);
    g.v += d.way * s;
    d.done += s;
    d.ext = Math.min(0.35, t * 2);
    g.vu = g.vv = 0;
    if (t > 0.7) g.dive = null;
    return true;
  }
  d.ext = clamp(t / (pl ? Math.min(0.26, pl.full * 0.9) : 0.26), 0, 1);
  if (pl) {
    const x = Math.min(1, r / pl.leap), s = r < pl.leap ? Math.max(0, pl.by * Math.pow(x, 1.4) - d.done) : ((1.4 * pl.by) / pl.leap) * Math.exp(-(r - pl.leap) * 8) * dt;
    if (Math.abs(g.v + d.way * s - GOAL_V) < POST - 0.3 || (g.v - GOAL_V) * d.way < 0) g.v += d.way * s;
    d.done += s;
    g.vu = g.vv = 0;
    if (t > 1.35) g.dive = null;
    return true;
  }
  const air = t < 0.55, sp = air ? d.speed * clamp(0.55 + t * 4, 0, 1) : d.speed * Math.exp(-(t - 0.55) * 6);
  const left = d.go - d.done, s = Math.min(Math.max(0, left), sp * dt) + (air || left > 0 ? 0 : sp * 0.35 * dt);
  if (d.fwd) g.u = clamp(g.u + d.du * s, 0.2, L - 0.2);
  g.v += (d.fwd ? d.dv : d.way) * s;
  d.done += s;
  g.vu = g.vv = 0;
  if (t > 1.35) g.dive = null;
  return true;
}
/** Is any of him where the ball is? Standing: his body and his arms; stretched: from his hips to his hands. */
export function keeperTouches(g, b) {
  const dv = b.v - g.v, d = g.dive, z = b.z;
  // (a high one over his head he goes up for; a chip is meant to beat that)
  const high = d && d.h > 1.9 && !b.shot?.chip ? 2.72 : 2.35;
  if (d?.jump) return Math.abs(dv) < 0.72 && z < 2.45 + d.hop && z > d.hop * 0.7;
  // (headlong: anywhere from his hips to his gloves, and as wide as his arms are apart)
  if (d?.fwd && d.ext > 0.05) {
    const du = b.u - g.u, on = du * d.du + dv * d.dv, off = Math.abs(du * d.dv - dv * d.du);
    return on > -0.3 && on < d.ext * ARMS + 0.35 && off < 0.5 && z < (d.t < 0.2 ? 1.5 : 0.85);
  }
  if (!d || d.small || d.ext <= 0.05) return Math.abs(dv) < 0.62 && z < (d?.small || !d ? high : 1.9);
  const along = dv * d.way, reach = d.ext * ARMS;
  if (along < -0.42 || along > reach + 0.33) return false; // (his gloves and the ball itself)
  if (Math.abs(along) < 0.3 && d.ext < 0.6) return z < 1.95;
  if (d.past && along > 0.35) return false; // (he's going to be just too late: readShot)
  if (high > 2.5 && along < 0.75 && z > 1.6 && z < high) return true;
  const f = clamp(along / Math.max(0.3, reach), 0, 1), body = lerp(0.35 + d.h * 0.35, d.h, f);
  return Math.abs(z - body) < 0.5 || (d.h < 0.7 && z < 0.8);
}

export function end(A, type, o = {}) {
  if (A.result || A.keepOn?.(A, type)) return; // (a drill that carries on: engine/arcadeDrills.js)
  // A rebound that came to nothing: the save or the block is what's remembered
  if (["cleared", "lost", "out", "time", "claimed", "held"].includes(type) && (A.saved || A.blocked)) {
    const was = A.saved || A.blocked, ours = A.byId[was.shooter]?.side === "us";
    if (ours || A.def.side !== "attack") {
      type = A.saved ? (ours ? "saved" : "save") : "blocked";
      o = { by: was.by, shooter: was.shooter };
    }
  }
  tryEnds(A, type === "goal" ? "goal" : type === "saved" || type === "claimed" ? "saved" : type === "post" ? "post" : type === "wide" || type === "out" ? "wide" : "blocked");
  if (!A.acted && A.heroP) A.acted = { u: A.heroP.u, v: A.heroP.v };
  A.result = { type, t: A.t, ...o };
  A.over = A.t;
  A.phase = "over";
}

/** Somebody has it. A.got tells the hero's side of things that it has reached him. */
/**
 * A shot is over (a save, a block, the post, a goal, wide): nobody set up what
 * comes of the rebound, and the hero's own is kept with where it ended.
 */
export function shotOver(A, by, how) {
  A.passer = null;
  if (by === A.heroP?.id) tryEnds(A, how);
}
export function tryEnds(A, how) {
  const x = A.tries[A.tries.length - 1];
  if (x && !x.to) Object.assign(x, { to: { u: A.ball.u, v: A.ball.v }, how });
}
export function takeBall(A, p, won = false) {
  const b = A.ball, from = b.last && A.byId[b.last];
  if (b.offside && !A.drill && b.offside === p.id && p.side === from?.side) return end(A, "offside", { by: p.id });
  if (p.side === "us" && from && from.side === "us" && from !== p) {
    A.passer = { id: from.id, t: A.t };
    if (from.hero) {
      A.stats.passesOk++;
      A.heroPass = null;
    }
  }
  if (p.hero) {
    A.stats.touches++;
    if (!won && from && from.side !== "us") A.stats.interceptions++;
    A.got = true;
  }
  if (p.side === "them") A.passer = null;
  if (p.hero) A.acted = { u: p.u, v: p.v };
  if (!p.gk) tryEnds(A, "blocked");
  give(A, p);
  p.think = 0.25 + A.rng() * 0.25;
  b.offside = null;
  b.drop = null;
  b.cross = false;
  note(A, "receive", p);
  return undefined;
}
