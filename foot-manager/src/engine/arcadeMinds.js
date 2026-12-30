/**
 * arcadeMinds.js — what the other twenty-one do in a chance you play yourself
 * (engine/arcade.js), and a steady pair of hands for the hero when nobody
 * holds the phone (botInput: simulated matches and the tests).
 *
 * Without the ball a side sends one man to it, a second to cover him, and the
 * rest each pick somebody up; with it, one or two run beyond, others come
 * short into space, and the box is filled when the ball is wide. A man on the
 * ball weighs up shooting, every pass and carrying it on.
 */
import { shapeTarget } from "./choreographer";
import { clamp, crossTo, crossing, dist, dive, end, GOAL_V, go, gauss, hyp, keeper, keeperFirst, L, lane, leadOf, lerp, meet, moveDive, note, offsideLine, passTo, plunge, pressure, shootAt, steer, takeBall, W, xgAt } from "./arcadeCore";

const sideWay = (p) => (p.side === "us" ? 1 : -1);

// ── The captain's orders ─────────────────────────────────────────────────────
/** What a tap on a team-mate says, one after the other; after the last he's on his own again. */
const ORDERS = ["go", "stay", "back"];
const SAID = { us: { go: "At their goal", stay: "Stay there", back: "Drop back" }, them: { go: "To the ball", stay: "Stay there", back: "Off the ball" } };
/** Whose ball it is, as far as orders go: a side has it until somebody of the other one has it at his feet. */
export const ballOf = (A) => A.had || (A.def.side === "keeper" ? "them" : "us");
/** Those who listen: his own men, not the keeper, and only to a captain (A.captain). */
export const listens = (A, p) => !!A.captain && !A.drill && !A.so && !A.result && !!p && p.side === "us" && !p.hero && !p.gk;
/** The captain points at one of his men: the next order. Returns it: "go" (at their goal; without the ball, to it) | "stay" | "back" (away from it) | null (as he likes). */
export function order(A, id) {
  const p = A.byId[id];
  if (!listens(A, p)) return undefined;
  p.order = ORDERS[p.order ? ORDERS.indexOf(p.order) + 1 : 0] || null;
  p.told = { n: (p.told?.n || 0) + 1, text: p.order ? SAID[ballOf(A)][p.order] : "On your own" };
  p.job = p.run = null;
  p.tu = p.tv = null;
  return p.order;
}
/** Which way an order sends him, on the pitch ({ u, v } of length 1), or null when he stays. */
export function orderWay(A, p) {
  if (!p.order || p.order === "stay") return null;
  const b = A.ball, k = p.order === "go" ? 1 : -1, [u, v] = ballOf(A) === "us" ? (k > 0 ? [L - p.u, GOAL_V - p.v] : [1, 0]) : [b.u - p.u, b.v - p.v], d = hyp(u, v) || 1;
  return { u: (u / d) * k, v: (v / d) * k };
}
/** One step of doing as he was told. */
function obey(A, p, own, dt) {
  const b = A.ball;
  if (p.order === "stay") return go(p, 0, 0, dt);
  if (ballOf(A) === "us") {
    if (p.order === "back") return steer(p, Math.max(7, p.u - 14), p.v, dt, p.max * 0.9);
    // At their goal, each in his own lane; level with the last man until the ball is played, then after it
    const tu = own ? Math.min(L - 4, offsideLine(A, "us") - 0.5) : L - 4;
    return steer(p, tu, GOAL_V + clamp((p.v - GOAL_V) * 0.4, -9, 9), dt, p.max * 0.97);
  }
  if (p.order === "go") {
    if (own && own.side !== p.side) return close(A, p, own, dt, true);
    const m = b.drop && b.z > 0.5 ? b.drop : meet(A, p);
    return steer(p, m.u, m.v, dt, p.max);
  }
  const du = p.u - b.u, dv = p.v - b.v, d = hyp(du, dv) || 1;
  if (d > 32) return go(p, 0, 0, dt);
  return steer(p, clamp(p.u + (du / d) * 12, 4, L - 4), clamp(p.v + (dv / d) * 12, 3, W - 3), dt, p.max * 0.9);
}

// ── The plan, looked at again a few times a second ───────────────────────────
/** Who goes to the ball, who marks whom, who runs where. Kept until something clearly better turns up. */
export function think(A, dt) {
  A.mull = (A.mull || 0) - dt;
  if (A.mull > 0) return;
  A.mull = 0.13;
  const b = A.ball, own = b.owner && A.byId[b.owner], poss = own ? own.side : b.last ? A.byId[b.last].side : "us";
  if (own) {
    // (it's another game when the ball changes sides: what the captain said was about the last one)
    if (A.had && A.had !== own.side) A.ps.forEach((p) => p.order && (p.order = null));
    A.had = own.side;
  }
  for (const side of ["us", "them"]) {
    A.ps.forEach((p) => p.order && p.side === side && (p.job = null));
    const men = A.ps.filter((p) => p.side === side && !p.gk && !p.hero && !p.order && p.stun <= 0 && p.down <= 0);
    men.forEach((p) => (p.job = null));
    if (!own || own.side !== side) {
      // To the ball (whoever went last time keeps going unless somebody is clearly nearer)
      const list = men.filter((p) => !A.wall.includes(p.id) || A.kicked).map((p) => {
        const t = own ? dist(p, own) / p.max + ((side === "them" ? p.u < own.u : p.u > own.u) ? 0.45 : 0) : meet(A, p).t;
        return { p, t: t - (p.first ? 0.25 : 0) };
      }).sort((x, y) => x.t - y.t);
      men.forEach((p) => (p.first = false));
      if (list[0]) {
        list[0].p.job = { type: own ? "press" : "fetch", t: list[0].t };
        list[0].p.first = true;
      }
      if (list[1] && (own || list[1].t < 0.9)) list[1].p.job = { type: own ? "cover" : "fetch", t: list[1].t };
    }
    if (poss === side) offer(A, side, men.filter((p) => !p.job && p !== own), own);
    else mark(A, side, men.filter((p) => !p.job));
  }
}

/** Every dangerous opponent gets the nearest free man, goal side of him. */
function mark(A, side, men) {
  const b = A.ball, foe = side === "us" ? "them" : "us", gu = side === "us" ? 0 : L;
  const threats = A.ps.filter((o) => o.side === foe && !o.gk && o.id !== b.owner && Math.abs(gu - o.u) < 44).sort((x, y) => xgAt(y.u, y.v, foe) - xgAt(x.u, x.v, foe) || Math.abs(gu - x.u) - Math.abs(gu - y.u));
  const free = men.filter((p) => p.pos !== "FWD");
  for (const o of threats) {
    let best = null;
    for (const p of free) {
      if (p.job) continue;
      const c = dist(p, o) - (p.marks === o.id ? 3 : 0);
      if (c < 15 && (!best || c < best.c)) best = { p, c };
    }
    if (!best) continue;
    best.p.marks = o.id;
    best.p.job = { type: "mark", who: o.id };
  }
  free.forEach((p) => !p.job && (p.marks = null));
}

/** Runs and support for the man on the ball. */
function offer(A, side, men, own) {
  const b = A.ball, s = side === "us" ? 1 : -1, far = s > 0 ? b.u : L - b.u, wide = Math.abs(b.v - GOAL_V) > 12, U = (x) => (s > 0 ? x : L - x);
  const near = Math.sign(b.v - GOAL_V) || 1, free = [...men];
  const take = (u, v, type, sp, fit) => {
    let best = null;
    for (const p of free) {
      const c = hyp(p.u - u, p.v - v) - (p.run?.type === type ? 4 : 0) + fit(p);
      if (!best || c < best.c) best = { p, c };
    }
    if (!best) return;
    free.splice(free.indexOf(best.p), 1);
    best.p.run = { type };
    best.p.job = { type: "run", u, v, sp };
  };
  const up = (p) => (p.pos === "FWD" ? -5 : p.pos === "DEF" ? 14 : 0), any = (p) => (p.pos === "DEF" ? 9 : 0);
  const hero = A.heroP.side === side && !A.heroP.gk && own !== A.heroP ? A.heroP : null;
  if (far > 78 || b.cross) {
    // The box: near post, far post, the spot, and one waiting on the edge (the hero's place is left to him)
    const spots = [[U(L - 5), GOAL_V + near * 2.6, "near"], [U(L - 6.5), GOAL_V - near * 5, "far"], [U(L - 11), GOAL_V - near * 0.5, "spot"]];
    spots.filter(([u, v]) => !hero || hyp(hero.u - u, hero.v - v) > 3).forEach(([u, v, k]) => take(u, v, k, 0.94, up));
    take(U(L - 19), GOAL_V + near * 4, "edge", 0.75, any);
    if (wide) take(U(far - 9), b.v - near * 6, "back", 0.75, any);
  } else {
    // In behind: along the line until the ball is on, one either side
    const line = offsideLine(A, side), ready = own && pressure(A, own) < 0.7;
    [1, -1].forEach((k) => take(line - s * (ready ? 0.7 : 2.6), clamp(lerp(GOAL_V, b.v, 0.3) + k * 11, 6, 62), `run${k}`, 0.95, up));
    // Short: the best gap round the ball for two more
    for (let i = 0; i < 2; i++) {
      let best = null;
      for (const a of [-2.3, -1.5, -0.8, 0.8, 1.5, 2.3]) for (const r of [9, 14]) {
        const u = b.u + Math.cos(a) * r * s, v = b.v + Math.sin(a) * r;
        if (v < 4 || v > W - 4 || u < 4 || u > L - 4) continue;
        let gap = 9, crowd = 9;
        for (const o of A.ps) {
          if (o.side !== side) gap = Math.min(gap, hyp(o.u - u, o.v - v));
          else if (o !== own) crowd = Math.min(crowd, o.job?.u != null ? hyp(o.job.u - u, o.job.v - v) : 9);
        }
        const k = lane(A, own || b, u, v, side) * 1.5 + gap * 0.13 + crowd * 0.12 + Math.cos(a) * 0.35 + (A.spots?.[side + i] && hyp(A.spots[side + i].u - u, A.spots[side + i].v - v) < 4 ? 0.5 : 0);
        if (!best || k > best.k) best = { u, v, k };
      }
      if (!best) break;
      (A.spots = A.spots || {})[side + i] = best;
      take(best.u, best.v, `short${i}`, 0.8, (p) => (p.pos === "MID" ? -4 : p.pos === "FWD" ? 5 : 4));
    }
  }
}

// ── One man, one step ────────────────────────────────────────────────────────
export function cpu(A, p, dt) {
  const b = A.ball, s = sideWay(p), own = b.owner && A.byId[b.owner];
  p.tack -= dt;
  p.think -= dt;
  if (p.stun > 0) {
    p.stun -= dt;
    p.lunge = null;
    return go(p, p.vu * 0.4, p.vv * 0.4, dt, 0.7);
  }
  if (p.down > 0) {
    p.down -= dt;
    return go(p, 0, 0, dt, 0.5);
  }
  if (p.gk) return keep(A, p, dt);
  if (p.lunge) return stab(A, p, dt);
  if (own === p) {
    p.order = null; // (he has the ball: now it's up to him)
    return onBall(A, p, dt);
  }
  // Told what to do, he does that; a ball that's his or rolls past him he still takes
  if (p.order && !(!own && (b.target === p.id || b.shot == null && meet(A, p).t < 0.45))) return obey(A, p, own, dt);
  const j = p.order ? { type: "fetch" } : p.job;
  if (!own && (b.target === p.id || j?.type === "fetch")) {
    // (a pass along the ground takes them a moment to read)
    const reading = p.side === "them" && !b.cross && b.last && A.byId[b.last].side === "us" && A.passer && A.t - A.passer.t < (0.32 + p.seed * 0.2) / A.rivals;
    if (reading) return go(p, p.vu * 0.7, p.vv * 0.7, dt, 0.5);
    const m = b.drop && b.z > 0.5 ? b.drop : meet(A, p);
    return steer(p, m.u, m.v, dt, p.max);
  }
  if (own && own.side !== p.side && (j?.type === "press" || j?.type === "cover")) return close(A, p, own, dt, j.type === "press");
  let q, sp = p.max * 0.72;
  const slot = A.slots[p.side][p.id], poss = own ? own.side : b.last ? A.byId[b.last].side : "us";
  if (A.wall.includes(p.id) && !A.kicked) q = { u: p.u, v: p.v };
  else if (j?.type === "run") (q = j), (sp = p.max * j.sp);
  else if (j?.type === "mark") {
    const o = A.byId[j.who], gu = s > 0 ? 0 : L, gd = hyp(gu - o.u, GOAL_V - o.v) || 1, k = Math.min(gd * 0.5, o.hero ? 1.4 : 2);
    q = { u: o.u + ((gu - o.u) / gd) * k + o.vu * 0.25, v: o.v + ((GOAL_V - o.v) / gd) * k + o.vv * 0.25 };
    sp = p.max * 0.95;
  } else if (slot) {
    const t = shapeTarget(slot, s, { x: b.u, y: b.v }, poss === p.side, "play");
    q = { u: t.x, v: t.y };
  } else q = { u: p.u, v: p.v };
  // What he's after moves about; he goes towards it without twitching
  const k = p.tu == null || hyp(p.tu - q.u, p.tv - q.v) > 12 ? 1 : 1 - Math.exp(-dt * 7);
  p.tu = p.tu == null ? q.u : p.tu + (q.u - p.tu) * k;
  p.tv = p.tv == null ? q.v : p.tv + (q.v - p.tv) * k;
  // (nobody strolls thirty centimetres and back)
  if (hyp(p.tu - p.u, p.tv - p.v) < 0.7 && hyp(p.vu, p.vv) < 0.8) return go(p, 0, 0, dt);
  return steer(p, clamp(p.tu, 1, L - 1), clamp(p.tv, 1, W - 1), dt, sp);
}

/** Up to the man with the ball: goal side, a stride off, and in when he can reach it. */
function close(A, p, own, dt, first) {
  const b = A.ball, gu = p.side === "them" ? L : 0, gd = hyp(gu - own.u, GOAL_V - own.v) || 1, d = dist(p, own);
  const wait = A.serve && A.serve.by === own.id; // (he's allowed to get his pass away)
  const gap = wait ? 3.6 : !first ? 4.6 : p.tack <= 0 ? 0.6 : 1.9;
  const tu = own.u + ((gu - own.u) / gd) * gap, tv = own.v + ((GOAL_V - own.v) / gd) * gap, du = tu - p.u, dv = tv - p.v, off = hyp(du, dv);
  // Near him he moves as the man moves, making up the difference
  const go1 = p.max * (first ? 0.98 : 0.86), k = Math.min(go1, off * 3.4), share = clamp(1 - (off - 1) / 5, 0, 1) * 0.92;
  let wu = own.vu * share + (off > 0.05 ? (du / off) * k : 0), wv = own.vv * share + (off > 0.05 ? (dv / off) * k : 0);
  const w = hyp(wu, wv);
  if (w > go1) (wu *= go1 / w), (wv *= go1 / w);
  go(p, wu, wv, dt);
  if (first && !wait && p.tack <= 0 && d < 2.1 && dist(p, b) < 1.45 && b.z < 0.6) {
    // A leg out for it: he only wins it if he gets to the ball
    p.lunge = { t: 0.3 };
    p.leg = { at: A.t, slide: false, du: (b.u - p.u) / (dist(p, b) || 1), dv: (b.v - p.v) / (dist(p, b) || 1) };
    note(A, "tackle", p);
  }
}
function stab(A, p, dt) {
  const b = A.ball, own = b.owner && A.byId[b.owner], d = dist(p, b) || 1;
  p.lunge.t -= dt;
  go(p, ((b.u - p.u) / d) * p.max, ((b.v - p.v) / d) * p.max, dt, 1.3);
  if (own && own.side !== p.side && d < 0.82 && b.z < 0.6) {
    p.lunge = null;
    tackle(A, p, own);
  } else if (p.lunge.t <= 0) {
    p.lunge = null;
    p.tack = 0.7 + A.rng() * 0.6;
    p.stun = 0.3;
  }
}

/** What a tackler has to beat, and what his body takes off the tackler's chance (0.1 = ten in a hundred). */
export const dribbling = (h) => h.control * 0.6 + h.agility * 0.4;
export const holdsOff = (h, perks) => (h.strength - 60) / 420 + (perks.has("shield") ? 0.1 : 0);
/** A foot on the ball: his, or not. */
function tackle(A, p, o) {
  const hero = o.hero, r = A.rng;
  p.tack = (hero ? 1.2 : 0.95) + r() * 0.7 - (A.rivals - 1) * 0.35;
  if (hero && A.skill > 0) {
    A.stats.dribbles++;
    p.stun = 0.95;
    A.beat = { id: p.id, t: A.t };
    return;
  }
  const dri = hero ? dribbling(A.h) : o.a.dri, quick = hyp(o.vu, o.vv) / o.max;
  let win = 0.42 + (p.a.def - dri) / 95 + (A.rivals - 1) * 0.28 + (quick > 0.9 ? 0.07 : quick < 0.25 ? -0.08 : 0);
  if (hero) win -= holdsOff(A.h, A.perks) + (A.help - 1) * 0.2 + (A.aiming ? 0.08 : 0);
  // From behind it's hard to get the ball cleanly
  const front = ((p.u - o.u) * o.fu + (p.v - o.v) * o.fv) / (dist(p, o) || 1);
  if (front < -0.1) win -= 0.16;
  // His team-mates hold the man up; winning it is the hero's job
  if (p.side === "us" && A.def.side !== "attack") win *= A.def.side === "keeper" ? 0.12 : 0.18;
  if (r() < clamp(win, 0.07, 0.8)) {
    o.stun = hero ? 0.35 : 0.5;
    o.cool = 0.5;
    takeBall(A, p, true);
    return;
  }
  const box = o.u > 88.5 && Math.abs(o.v - GOAL_V) < 20.2;
  if (hero && r() < (front < -0.1 ? 0.13 : 0.07) * (box ? 0.6 : 1)) {
    p.stun = 1;
    o.down = 1.2;
    o.leg = null;
    end(A, "foul", { by: p.id, spot: { u: o.u, v: o.v }, pen: box, card: r() < 0.3 ? "yellow" : null });
    return;
  }
  p.stun = 0.55;
  if (hero) A.stats.dribbles++;
}

/** Which way round the men in front: -1..1. */
export function dodge(A, p) {
  let k = 0;
  for (const o of A.ps) {
    if (o.side === p.side || o.stun > 0) continue;
    const du = o.u - p.u, dv = o.v - p.v, d = hyp(du, dv);
    if (d < 6 && (du * p.fu + dv * p.fv) / (d || 1) > 0.25) k += (dv > 0 ? -1 : 1) * (1 - d / 6);
  }
  if (p.v < 6) k += 0.8;
  if (p.v > W - 6) k -= 0.8;
  return clamp(k, -1, 1);
}

// ── On the ball ──────────────────────────────────────────────────────────────
/** The pass worth most to p: { q, k, through } (k: how good a chance it makes, about a goal's worth). */
function bestPass(A, p) {
  const s = sideWay(p), line = offsideLine(A, p.side), mine = xgAt(p.u, p.v, p.side);
  let best = null;
  for (const q of A.ps) {
    if (q.side !== p.side || q === p || q.gk) continue;
    const d = dist(p, q);
    if (d < 4 || d > 36 || (s > 0 ? q.u - line : line - q.u) > 0.5) continue;
    const run = s * q.vu > 3 && s * (q.u - p.u) > 1;
    for (const through of run ? [false, true] : [false]) {
      const t = leadOf(A, p, q, { through }), open = lane(A, p, t.u, t.v, p.side);
      let near = 9;
      for (const o of A.ps) if (o.side !== p.side) near = Math.min(near, hyp(o.u - t.u, o.v - t.v) - (o.gk ? 2 : 0));
      if (through && (near < 1.5 || keeperFirst(A, q, t.u, t.v, t.T))) continue;
      const k = open ** 1.4 * (xgAt(t.u, t.v, p.side) * clamp(0.35 + near * 0.13, 0.35, 1) + 0.03 + s * (t.u - p.u) * 0.0025) + (q.hero ? 0.045 + (A.call > 0 ? 0.3 : 0) + (A.perks.has("magnet") ? 0.04 : 0) : 0) * open;
      if (open > 0.22 && (!best || k > best.k)) best = { q, k, through, open };
    }
  }
  return best && best.k > 0.02 ? { ...best, up: best.k - mine } : null;
}

export function onBall(A, p, dt) {
  const r = A.rng, s = sideWay(p), goalU = s > 0 ? L : 0, D = hyp(goalU - p.u, GOAL_V - p.v), press = pressure(A, p), hero = A.heroP;
  if (A.serve && A.serve.by === p.id) return serve(A, p, dt);
  const ours = p.side === "us", due = A.danger != null && A.t > A.danger;
  if (p.think <= 0 && p.have > 0.15) {
    p.think = 0.2 + r() * 0.16;
    const q = clamp(p.a.sho / 100, 0.3, 0.97), xg = xgAt(p.u, p.v, p.side) * (0.62 + p.a.sho / 230) * (1 - press * 0.3), sight = Math.abs(p.v - GOAL_V) < 6 + D * 0.58;
    const pass = bestPass(A, p), wide = Math.abs(p.v - GOAL_V) > 14 && (s > 0 ? p.u : L - p.u) > 86;
    const shoot = () => {
      const g = keeper(A, ours ? "them" : "us"), away = g ? -Math.sign(g.v - (p.v + (GOAL_V - p.v) * 0.8)) || (r() < 0.5 ? 1 : -1) : 1;
      // (from out there at the hero's goal he puts everything into it)
      if (hero?.gk && !ours && D > 17.5) return shootAt(A, p, { v: (r() < 0.72 ? away : -away) * (2.3 + r() * 1.3), z: 0.25 + r() * 1.8 }, { power: 0.8 + r() * 0.35, sigma: (1.5 - q) * 0.9 * (1 + press * 0.4), curl: (r() - 0.5) * 9 });
      // (his own men get more of the ball than theirs, now that a pass finds them: they need more chances for a goal)
      return shootAt(A, p, { v: (r() < (ours ? 0.66 : 0.78) ? away : -away) * (1.3 + r() * 1.7), z: 0.2 + r() * 1.35 }, { power: 0.42 + r() * 0.42, sigma: (1.5 - q) * (ours ? 1.7 : 0.95) * Math.pow(Math.max(7, D) / 14, 0.8) * (1 + press * 0.4) });
    };
    if (ours) {
      // The hero in the clear is found; a shot has to be worth more than the pass that's on
      if (sight && xg > 0.1 && xg > (pass?.k || 0) * 0.95 && (press < 0.85 || D < 9)) return shoot();
      if (wide && r() < 0.55) {
        const m = crossMan(A, p);
        if (m) return crossTo(A, p, clamp(m.u + m.vu * 0.8 + 1, 88, 101), m.v + m.vv * 0.7, clamp((p.a.pas - 35) / 60, 0, 1));
      }
      if (pass && (press > 0.5 || pass.k > xg + 0.035 || p.have > 2.2)) return passTo(A, p, pass.q, { through: pass.through });
      if (sight && D < 13 && press > 0.7) return shoot();
    } else {
      const easy = A.kind === "press";
      if (sight && ((xg > (easy ? 0.2 : 0.13) && xg > (pass?.k || 0) * 0.85) || (due && D < 30 && (press < 0.95 || A.t > A.danger + 0.5))) && !(easy && !due && D > 14)) return shoot();
      if (due && A.t > A.danger + 1.4 && D < 38) return shoot();
      if (pass && r() < 0.55 && (press > 0.55 ? pass.open > 0.4 : pass.up > 0.06 && p.have > 0.8) && hero && !hero.gk) return passTo(A, p, pass.q, { through: pass.through });
      if (pass && hero?.gk && A.kind === "keeper" && pass.up > 0.1 && p.have > 0.5 && r() < 0.35) return passTo(A, p, pass.q, { through: pass.through });
    }
  }
  // Carry it: at goal, round whoever is in the way, quicker with grass in front of him
  const inward = (GOAL_V - p.v) * ((s > 0 ? p.u : L - p.u) > 76 ? 0.55 : 0.13), side = dodge(A, p) * 6, du = s * 9, dv = inward + side, d = hyp(du, dv) || 1;
  const sp = p.max * (press > 0.8 ? 0.68 : A.kind === "press" ? 0.62 : 0.8);
  p.wv = lerp(p.wv || 0, dv / d, 1 - Math.exp(-dt * 6)); // (he doesn't zigzag)
  return go(p, (du / d) * sp, p.wv * sp, dt, 0.85);
}

/** The ball he starts the scene with: a through ball or a cross for the hero. */
function serve(A, p, dt) {
  const S = A.serve, hero = A.heroP, late = A.t > S.at + 1.8, r = A.rng;
  const still = S.type === "cross" && (A.kind === "cornerIn" || A.kind === "keeperCorner");
  go(p, still ? 0 : S.type === "cross" ? 0.6 * sideWay(p) : 2.4, 0, dt, 0.6);
  if (A.t < S.at) return undefined;
  if (S.to) {
    // (one of theirs, into the hero's box)
    A.serve = null;
    return crossTo(A, p, S.to.u, S.to.v, clamp((p.a.pas - 35) / 60, 0, 1));
  }
  if (S.type === "through" && hero.u - offsideLine(A, "us") >= 0.6 && !late) return undefined; // he waits for the run to be timed
  A.serve = null;
  if (S.type === "cross") {
    const k = clamp((p.a.pas - 35) / 60, 0, 1), near = hero.u > 86 && Math.abs(hero.v - GOAL_V) < 15;
    if (near) return crossTo(A, p, clamp(hero.u + hero.vu * 1.0 + 1.5, 90, 100.5), clamp(hero.v + hero.vv * 0.9, 24, 44), 0.55 + k * 0.45);
    return crossTo(A, p, 96, GOAL_V, k);
  }
  // (it takes the back line a moment to turn)
  A.ps.forEach((q) => q.side === "them" && !q.gk && (q.stun = Math.max(0, 0.16 + r() * 0.2 - (A.rivals - 1) * 0.3)));
  return passTo(A, p, hero, { through: true });
}

/** The best man to aim a cross at. */
export function crossMan(A, p) {
  let best = null;
  const s = sideWay(p);
  for (const q of A.ps) {
    if (q.side !== p.side || q === p || q.gk) continue;
    const g = s > 0 ? L - q.u : q.u;
    if (g > 19 || Math.abs(q.v - GOAL_V) > 15) continue;
    let near = 9;
    for (const o of A.ps) if (o.side !== q.side && !o.gk) near = Math.min(near, dist(o, q));
    const k = q.a.head * 0.02 + near * 0.5 + (q.hero ? (A.call > 0 ? 3 : 1.1) : 0) - Math.abs(g - 9) * 0.06;
    if (!best || k > best.k) best = { q, k };
  }
  return best?.q || null;
}

// ── A computer keeper ────────────────────────────────────────────────────────
export function keep(A, p, dt) {
  const b = A.ball, s = p.side === "us" ? -1 : 1, line = s > 0 ? L : 0; // the goal he guards
  if (p.dive) {
    if (moveDive(A, p, dt)) return undefined;
    if (A.t < p.dive?.at) return go(p, 0, 0, dt); // set, watching it
  }
  const own = b.owner && A.byId[b.owner], d = hyp(line - b.u, GOAL_V - b.v);
  if (b.shot) return go(p, 0, 0, dt);
  // Out to a loose ball he'll reach first
  if (!own && !b.cross && d < 22) {
    const m = meet(A, p), foe = Math.min(...A.ps.filter((q) => q.side !== p.side).map((q) => meet(A, q).t));
    if (m.t < foe - 0.12 && Math.abs(line - m.u) < 16) return steer(p, m.u, m.v, dt, p.max);
  }
  // For a cross only when he'll be there in time; otherwise his place is on his line
  if (b.cross && b.drop && hyp(line - b.drop.u, GOAL_V - b.drop.v) < 6.5 && p.a.ovr > 62 + p.seed * 45 && dist(p, b.drop) / (p.max * 0.75) < b.drop.t - A.t - 0.05) return steer(p, b.drop.u, b.drop.v, dt, p.max * 0.85);
  // One on one he comes out to narrow the angle
  let out = clamp(d * 0.1, 0.5, 3.4), sp = 4.4;
  if (own && own.side !== p.side && d < 24) {
    const covered = A.ps.some((q) => q.side === p.side && !q.gk && q.stun <= 0 && Math.abs(line - q.u) < Math.abs(line - own.u) - 0.5 && Math.abs(q.v - own.v) < 5);
    if (!covered) (out = clamp(d * 0.32, 1.8, 6)), (sp = 4.6);
    // Nobody between them and the man is close: he comes all the way out at him (the better ones from further off)
    const near = dist(p, b), nerve = 4 + p.seed * 2.4 + clamp((p.a.ovr - 70) / 14, -1, 1.6);
    p.out = !A.so && Math.abs(line - b.u) < 14.5 && Math.abs(b.v - GOAL_V) < 15 && (near < 2.7 || (!covered && near < (p.out ? nerve + 3 : nerve)));
    if (p.out) {
      // Down at his feet as soon as the ball is within a dive: he has to get to it
      if (near < 2.35 && p.think <= 0) {
        p.think = 0.6;
        if (A.rng() < (own.hero && A.skill > 0 ? 0.25 : 0.8)) return void plunge(A, p, b.u + own.vu * 0.16, b.v + own.vv * 0.16, { speed: 4.6 + p.a.ovr / 100 });
      }
      p.tu = p.tv = null;
      return steer(p, b.u + own.vu * 0.2 + s * 0.6, b.v + own.vv * 0.2, dt, p.max * 0.82);
    }
  } else p.out = false;
  const du = b.u - line, dv = b.v - GOAL_V, dd = hyp(du, dv) || 1, tu = line + (du / dd) * out, tv = GOAL_V + (dv / dd) * out;
  if (A.kind === "penalty" && !A.kicked) return steer(p, line, GOAL_V + Math.sin(A.t * 2.1) * 0.35, dt, 1.2);
  const k = p.tu == null ? 1 : 1 - Math.exp(-dt * 9);
  p.tu = p.tu == null ? tu : lerp(p.tu, tu, k);
  p.tv = p.tv == null ? tv : lerp(p.tv, tv, k);
  if (hyp(p.tu - p.u, p.tv - p.v) < 0.16 && hyp(p.vu, p.vv) < 0.6) return go(p, 0, 0, dt);
  return steer(p, p.tu, p.tv, dt, sp);
}

/** When it's all over: the scorer wheels away and the others go to him. */
export function after(A, p, dt) {
  const r = A.result;
  if (p.dive) return void (moveDive(A, p, dt) || go(p, 0, 0, dt));
  p.stun = Math.max(0, p.stun - dt);
  if (p.down > 0) {
    p.down -= dt;
    return go(p, 0, 0, dt, 0.5);
  }
  if (r.type === "goal" || r.type === "conceded") {
    const side = r.type === "goal" ? "us" : "them", s = side === "us" ? 1 : -1, star = A.byId[r.by];
    if (p.side === side && !p.gk && star) {
      if (p === star) return steer(p, s > 0 ? L - 4 : 4, p.v > GOAL_V ? W - 4 : 4, dt, 6.5);
      if (dist(p, star) > 2.2) return steer(p, star.u, star.v, dt, 6);
    }
    return go(p, 0, 0, dt, 0.4);
  }
  return go(p, p.vu * 0.75, p.vv * 0.75, dt, 0.4);
}

// ── Somebody to play it for you ──────────────────────────────────────────────
/** The pass worth playing, to a man's feet; null while nothing is on. */
function openMan(A, p, now) {
  let best = null;
  const line = offsideLine(A, "us");
  for (const q of A.ps) {
    if (q.side !== "us" || q === p || q.gk || q.u - line > 0.4) continue;
    const d = dist(p, q);
    if (d < 5 || d > 32) continue;
    const t = leadOf(A, p, q);
    if (t.u > L - 3) continue;
    const open = lane(A, p, t.u, t.v, "us"), near = A.ps.reduce((m, o) => (o.side === "them" ? Math.min(m, hyp(o.u - t.u, o.v - t.v)) : m), 9);
    if (open < (now ? 0.35 : 0.6)) continue;
    const k = open + near * 0.1 + (t.u - p.u) * 0.035 - Math.abs(t.v - GOAL_V) * 0.008;
    if (k > (now ? 0.6 : 1.1) && (!best || k > best.k)) best = { q, k };
  }
  return best;
}
/** A kick towards (u, v), as a decent player would give it: what the hands send (components/play/hands.js). */
const kickAt = (from, u, v, power, sx = 0, sy = 0) => {
  const d = hyp(u - from.u, v - from.v) || 1;
  return { type: "kick", du: (u - from.u) / d, dv: (v - from.v) / d, power, sx, sy };
};
/** What a competent player would do with the chance this instant. */
export function botInput(A) {
  const p = A.heroP, b = A.ball, press = [], r = A.rng, g = keeper(A, "them");
  // A corner of the goal, away from the keeper, aimed inside the post by as much as he tends to miss
  const goalSpot = (from, k = 2.75) => GOAL_V + ((g ? g.v - (from.v + (GOAL_V - from.v) * 0.8) : 0) > 0 ? -1 : 1) * (k + gauss(r) * 0.3);
  if (A.phase === "aim") {
    if (A.t < 0.8) return { x: 0, y: 0, press };
    const side = r() < 0.5 ? -1 : 1, s = A.spot;
    if (A.kind === "corner") return { x: 0, y: 0, press: [kickAt(s, 97 - r() * 2, GOAL_V + (A.flag > 34 ? 1 : -1) * 1.5, 0.62, 0, 0)] };
    if (A.kind === "penalty") return { x: 0, y: 0, press: [kickAt(s, L, GOAL_V + side * (2.7 + gauss(r) * 0.25), 0.55, 0, -0.1 + r() * 0.3)] };
    return { x: 0, y: 0, press: [kickAt(s, L, GOAL_V + (s.v > GOAL_V ? 1 : -1) * clamp(3.5 - (1.18 - A.h.setPieces / 100) * 1.3, 2.3, 3.3) * (r() < 0.75 ? 1 : -0.9) + gauss(r) * 0.2, 0.5, 0, 0.44 + gauss(r) * 0.08)] };
  }
  const own = b.owner && A.byId[b.owner];
  if (p.gk) {
    const s = b.shot && b.shot.side === "them" ? crossing(A, p) : null;
    if (A.kind === "keeperPen" && A.pen && !p.dive) {
      // He goes as it's struck, the way the run-up says it's going (he reads that right more often than not)
      if (A.t < A.pen.at - 0.03) return { x: 0, y: 0, press };
      const right = r() < 0.5 + (A.pen.hint ? 0.14 : 0) + (A.help - 1) * 0.3 + (A.h.positioning - 70) / 260, way = Math.sign(A.pen.side) * (right ? 1 : -1);
      return { x: 0, y: 0, press: [{ type: "dive", y: way * (0.62 + r() * 0.35), z: clamp(A.pen.high * 0.8 + gauss(r) * 0.22, 0, 1), power: 0.9 }] };
    }
    if (s && A.t - b.shot.at > (0.42 - A.h.reflexes / 370) / A.help) {
      const need = s.v - p.v + gauss(r) * (0.75 - A.h.reflexes / 160);
      if (Math.abs(need) > 0.6) return { x: 0, y: 0, press: [{ type: "dive", y: clamp(need / 3, -1, 1), z: clamp(s.z / 2.3 + gauss(r) * 0.12, 0, 1), power: 0.9 }] };
      return { x: 0, y: clamp(need, -1, 1), press };
    }
    if (own && own.side === "them" && dist(p, b) < 2.4 && r() < 0.12) return { x: 0, y: 0, press: [{ type: "dive", fwd: true, du: b.u - p.u, dv: b.v - p.v, y: 0, z: 0, power: 0.8 }] };
    // One he can get to before anybody heads it
    if (b.cross && b.drop && hyp(b.drop.u, b.drop.v - GOAL_V) < 7.5 && dist(p, b.drop) - 1 < p.max * 0.72 * Math.max(0, b.drop.t - A.t - 0.1)) return { x: clamp((b.drop.u - p.u) * 1.6, -1, 1), y: clamp((b.drop.v - p.v) * 1.6, -1, 1), press };
    if (A.kind === "keeperFk" && !A.kicked) return { x: 0, y: 0, press }; // (on his side of the wall)
    const d = hyp(b.u, b.v - GOAL_V) || 1, out = A.kind === "keeperOne" ? clamp(d * 0.4, 1, 7) : 2;
    const tu = (b.u / d) * out, tv = GOAL_V + ((b.v - GOAL_V) / d) * out;
    return { x: clamp((tu - p.u) * 1.5, -1, 1), y: clamp((tv - p.v) * 1.5, -1, 1), press };
  }
  const D = hyp(L - p.u, GOAL_V - p.v), pr = pressure(A, p);
  if (own === p) {
    const good = Math.abs(p.v - GOAL_V) < 5 + D * 0.45;
    if (p.have > 0.2 && good && (D < 13 || (g && dist(g, p) < 7.5) || (A.kind === "create" ? D < 19 && p.have > 1.6 : D < 23 && (pr > 0.35 || p.have > 1.2)))) return { x: 0.5, y: 0, press: [kickAt(b, L, goalSpot(p), 0.55, 0, r() * 0.35 - 0.2)] };
    const m2 = A.kind === "wing" && p.u > 90 && crossMan(A, p);
    if (m2) return { x: 0.5, y: 0, press: [{ ...kickAt(b, m2.u, m2.v, 0.6), chip: true }] };
    if (pr > 0.7 && A.skillCool <= 0 && r() < 0.35) press.push({ type: "skill" });
    else if ((pr > 0.6 && r() < 0.12) || (A.kind === "create" && p.have > 0.35 && r() < 0.25)) {
      const m = openMan(A, p, p.have > 2.2 || pr > 0.8);
      if (m) return { x: 0.5, y: 0, press: [kickAt(b, m.q.u, m.q.v, clamp((dist(p, m.q) - 5) / 40, 0.12, 0.9))] };
    }
    const dv = clamp((GOAL_V - p.v) * 0.05, -0.7, 0.7) * (A.kind === "wing" && p.u < 90 ? 0.1 : 1) + dodge(A, p) * 0.6;
    return { x: 1, y: dv, press };
  }
  if (own && own.side === "them") {
    const gd = hyp(own.u, GOAL_V - own.v) || 1, k = dist(p, own) < 3 ? 0.6 : 2.2;
    const tu = own.u + (-own.u / gd) * k + own.vu * 0.25, tv = own.v + ((GOAL_V - own.v) / gd) * k + own.vv * 0.25;
    if (dist(p, b) < 1.6 && p.tack <= 0 && r() < 0.2) press.push({ type: "lunge", du: b.u - p.u, dv: b.v - p.v, power: 0.3 });
    return { x: clamp((tu - p.u) * 0.8, -1, 1), y: clamp((tv - p.v) * 0.8, -1, 1), press };
  }
  if (!own) {
    const t = b.drop && b.z > 0.5 ? b.drop : meet(A, p), ours = b.last && A.byId[b.last].side === "us";
    if (ours && D < 17 && !A.buf && (b.cross ? b.drop && b.drop.t - A.t < 0.6 : dist(p, b) < 3.5)) press.push(kickAt(t, L, goalSpot(t), 0.55, 0, 0.05));
    const d = hyp(t.u - p.u, t.v - p.v) || 1;
    return { x: (t.u - p.u) / Math.max(1, d), y: (t.v - p.v) / Math.max(1, d), press };
  }
  // A team-mate has it: stay onside and go when he looks up
  const line = offsideLine(A, "us");
  if (A.t > (A.kind === "create" ? 7 : 0.4)) press.push({ type: "call" }); // (a maker of chances lets the man he found get on with it)
  return { x: clamp((line - 0.3 - p.u) * 0.8, -1, 1), y: 0, press };
}
