/**
 * choreographer.js
 *
 * Converts live-engine moments into keyframed animation scripts.
 *
 * World coordinates are metres: x ∈ [0,105] (left→right on screen),
 * y ∈ [0,68] (far touchline → near touchline), z = ball height.
 * Home attacks +x in the first half and −x in the second (teams swap ends).
 *
 * A script is a list of frames. Each frame is a segment of `d` ms during which
 * the ball travels to `ball` (with optional `arc` height) and players move to
 * either an explicit override (`over[pid]`) or their tactical shape, which is
 * computed by the renderer from the frame's ball position and possession.
 */

import { getSlots } from "../utils/matchChoreography";

export const PITCH_L = 105;
export const PITCH_W = 68;
const CX = PITCH_L / 2;
const CY = PITCH_W / 2;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const other = (s) => (s === "home" ? "away" : "home");

export function attackDir(side, period) {
  const second = period === "2H" || period === "FT";
  const homeDir = second ? -1 : 1;
  return side === "home" ? homeDir : -homeDir;
}

/** Attack-normalised (ax from own goal, y) → world. */
export function toWorld(dir, ax, y) {
  return { x: dir > 0 ? ax : PITCH_L - ax, y };
}

/** World x → distance from the given direction's own goal. */
export function fromWorldX(dir, x) {
  return dir > 0 ? x : PITCH_L - x;
}

// ── Tactical shape ───────────────────────────────────────────────────────────
/**
 * Build a per-side slot table: playerId → { ox, oy, role } in own-normalised
 * metres. Called by the renderer whenever lineups change.
 */
export function buildSlotTable(onPitch, formation) {
  const slots = getSlots(formation);
  const table = {};
  onPitch.forEach((p, i) => {
    const [sx, sy] = slots[i] || [50, 50];
    if (p.position === "GK" || i === 0) {
      table[p.id] = { ox: 3, oy: CY, role: "GK" };
    } else {
      table[p.id] = {
        ox: 10 + ((sx - 20) / 62) * 42,
        oy: 4 + (sy / 100) * 60,
        role: p.position,
      };
    }
  });
  return table;
}

/**
 * Where a player wants to be given ball position and possession.
 * mode: play | kickoff | set | walkoff | celebrate
 */
export function shapeTarget(slot, dir, ball, inPossession, mode) {
  const bx = fromWorldX(dir, ball.x);
  if (slot.role === "GK") {
    const ox = inPossession ? 3 + clamp(bx * 0.12, 0, 14) : 2 + clamp(bx * 0.04, 0, 5);
    const oy = CY + (ball.y - CY) * (bx < 30 ? 0.35 : 0.15);
    return toWorld(dir, ox, oy);
  }
  if (mode === "kickoff") {
    const ox = Math.min(slot.ox * 0.9 + 4, CX - 2.5);
    return toWorld(dir, ox, slot.oy);
  }
  const shift = inPossession ? clamp(bx - 30, -2, 42) : clamp(bx - 52, -8, 26);
  let ox = slot.ox + shift;
  let oy = slot.oy + (ball.y - CY) * 0.35;
  if (!inPossession) oy = CY + (oy - CY) * 0.82;
  ox = clamp(ox, 2, PITCH_L - 3);
  oy = clamp(oy, 2, PITCH_W - 2);
  return toWorld(dir, ox, oy);
}

// ── Script helpers ───────────────────────────────────────────────────────────
function makeRng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

class ScriptBuilder {
  constructor(ctx, moment) {
    this.ctx = ctx;
    this.frames = [];
    this.ball = { ...ctx.ball };
    this.rng = makeRng((moment.id || 0) * 31 + (moment.minute || 0) + 7);
    this.ghosts = [];
  }
  frame(f) {
    const fr = { d: 600, poss: null, mode: "play", over: {}, ...f };
    if (!fr.ball) fr.ball = { ...this.ball };
    this.ball = { ...fr.ball };
    this.frames.push(fr);
    return fr;
  }
  hold(d, extra = {}) {
    return this.frame({ d, ball: { ...this.ball }, ...extra });
  }
  done(meta = {}) {
    return { frames: this.frames, ghosts: this.ghosts, ...meta };
  }
}

function sidePlayers(ctx, side) {
  return ctx.onPitch[side] || [];
}

function byRole(ctx, side, roles) {
  return sidePlayers(ctx, side).filter((p) => roles.includes(p.position));
}

function pickFrom(rng, arr, exclude = []) {
  const pool = arr.filter((p) => p && !exclude.includes(p.id));
  if (!pool.length) return null;
  return pool[Math.floor(rng() * pool.length)];
}

function outfieldOf(ctx, side) {
  return sidePlayers(ctx, side).filter((p) => p.position !== "GK");
}

function gkOf(ctx, side) {
  return sidePlayers(ctx, side).find((p) => p.position === "GK") || null;
}

// A sequence of passes moving the ball upfield for `side`.
function addPasses(b, side, dir, count, fromAx, toAx, opts = {}) {
  const { rng, ctx } = b;
  const roles = [["DEF", "MID"], ["MID"], ["MID", "FWD"], ["FWD", "MID"]];
  let lastId = opts.firstCarrier || null;
  for (let i = 0; i < count; i++) {
    const tAx = fromAx + ((toAx - fromAx) * (i + 1)) / count;
    const ay = clamp(8 + rng() * 52, 4, 64);
    const roleSet = roles[Math.min(roles.length - 1, Math.floor(((i + 1) / count) * 3))];
    let receiver =
      pickFrom(rng, byRole(ctx, side, roleSet), [lastId]) ||
      pickFrom(rng, outfieldOf(ctx, side), [lastId]);
    if (i === count - 1 && opts.lastReceiver) receiver = opts.lastReceiver;
    const p = toWorld(dir, tAx, ay);
    const long = Math.abs(tAx - fromAx) / count > 16;
    b.frame({
      d: 650 + rng() * 300,
      ball: { x: p.x, y: p.y, z: 0 },
      arc: long ? 4 + rng() * 3 : 0.3,
      poss: side,
      over: receiver ? { [receiver.id]: p } : {},
      carrier: receiver?.id,
    });
    lastId = receiver?.id;
  }
  return lastId;
}

function currentAx(b, dir) {
  return clamp(fromWorldX(dir, b.ball.x), 15, 70);
}

// Goal celebration followed by kickoff for the conceding side.
function addCelebration(b, side, dir, scorerId, scorerName, assistName) {
  const { rng, ctx } = b;
  const cornerY = rng() < 0.5 ? 3 : PITCH_W - 3;
  const flag = toWorld(dir, PITCH_L - 4, cornerY);
  const over = { [scorerId]: flag };
  outfieldOf(ctx, side)
    .filter((p) => p.id !== scorerId)
    .slice(0, 6)
    .forEach((p, i) => {
      const ang = (i / 6) * Math.PI * 2;
      over[p.id] = {
        x: clamp(flag.x + Math.cos(ang) * 2.2 - dir * 2, 1, PITCH_L - 1),
        y: clamp(flag.y + Math.sin(ang) * 2.2, 1, PITCH_W - 1),
      };
    });
  const banner = { kind: "goal", label: "GOAL!", sub: scorerName, sub2: assistName ? `Assist: ${assistName}` : null, side };
  b.hold(400, { mode: "celebrate", over, flash: true, banner, goalFor: side });
  b.hold(1900, { mode: "celebrate", over, banner });
  addKickoff(b, other(side), ctx.dirs[other(side)], false);
}

export function addKickoff(b, side, dir, snap) {
  const { ctx } = b;
  const center = { x: CX, y: CY, z: 0 };
  const fwds = byRole(ctx, side, ["FWD"]);
  const mids = byRole(ctx, side, ["MID"]);
  const k1 = fwds[0] || mids[0];
  const k2 = fwds[1] || mids[1];
  const over = {};
  if (k1) over[k1.id] = toWorld(dir, CX - 0.6, CY + 0.4);
  if (k2) over[k2.id] = toWorld(dir, CX - 1.5, CY - 5);
  b.frame({
    d: snap ? 60 : 1900,
    ball: center,
    mode: "kickoff",
    poss: side,
    kickoffSide: side,
    over,
    snap,
  });
  b.hold(snap ? 1300 : 600, { mode: "kickoff", poss: side, kickoffSide: side, over, banner: snap ? { kind: "info", label: "KICK OFF" } : null, whistle: true });
  const mid = mids[0] || k2;
  const back = toWorld(dir, CX - 9, CY + 6);
  b.frame({ d: 700, ball: { ...back, z: 0 }, arc: 0.2, poss: side, over: mid ? { [mid.id]: back } : {}, carrier: mid?.id });
}

// ── Builders per moment kind ─────────────────────────────────────────────────
function buildKickoff(b, m) {
  addKickoff(b, m.side, b.ctx.dirs[m.side], true);
}

function buildBuildup(b, m) {
  const dir = b.ctx.dirs[m.side];
  const from = currentAx(b, dir);
  const to = clamp(from + 12 + (m.depth || 0.5) * 30, 25, 82);
  addPasses(b, m.side, dir, 3, from, to);
}

function buildTurnover(b, m) {
  const dir = b.ctx.dirs[m.side];
  const from = currentAx(b, dir);
  addPasses(b, m.side, dir, 1, from, from + 10);
  const win = m.players?.winner;
  const spot = { ...b.ball };
  const p = { x: clamp(spot.x - dir * 2, 2, PITCH_L - 2), y: spot.y };
  b.frame({ d: 450, ball: { ...p, z: 0 }, poss: other(m.side), over: win ? { [win]: p } : {}, carrier: win });
  const odir = b.ctx.dirs[other(m.side)];
  const outlet = toWorld(odir, clamp(fromWorldX(odir, p.x) + 12, 10, 70), clamp(p.y + (b.rng() - 0.5) * 30, 6, 62));
  b.frame({ d: 700, ball: { ...outlet, z: 0 }, arc: 0.5, poss: other(m.side) });
}

function buildThrowIn(b, m) {
  const dir = b.ctx.dirs[m.side];
  const { rng, ctx } = b;
  const edgeY = m.loc.y < 34 ? -0.6 : PITCH_W + 0.6;
  const inY = m.loc.y < 34 ? 7 : PITCH_W - 7;
  const spot = toWorld(dir, m.loc.x, edgeY);
  const thrower = pickFrom(rng, byRole(ctx, m.side, ["DEF", "MID"])) || pickFrom(rng, outfieldOf(ctx, m.side));
  const recv = pickFrom(rng, byRole(ctx, m.side, ["MID", "FWD"]), [thrower?.id]);
  const recvPos = toWorld(dir, clamp(m.loc.x + 5, 3, 100), inY);
  const over = {};
  if (thrower) over[thrower.id] = spot;
  if (recv) over[recv.id] = recvPos;
  b.frame({ d: 1100, ball: { ...spot, z: 0.1 }, arc: 1.2, mode: "set", poss: m.side, over, caption: "Throw-in", carrier: thrower?.id });
  b.hold(500, { mode: "set", poss: m.side, over: { ...over }, ball: { ...spot, z: 2.1 }, caption: "Throw-in" });
  b.frame({ d: 650, ball: { ...recvPos, z: 0 }, arc: 2.2, poss: m.side, over: recv ? { [recv.id]: recvPos } : {}, carrier: recv?.id });
}

function buildGoalKick(b, m) {
  const side = m.side;
  const dir = b.ctx.dirs[side];
  const gk = m.players?.gk || gkOf(b.ctx, side)?.id;
  const spot = toWorld(dir, 5.5, CY + (b.rng() < 0.5 ? -7 : 7));
  const over = gk ? { [gk]: { x: spot.x - dir * 1.2, y: spot.y } } : {};
  b.frame({ d: 1200, ball: { ...spot, z: 0 }, arc: 1, mode: "set", poss: side, over, caption: "Goal kick" });
  const target = toWorld(dir, 55 + b.rng() * 12, 12 + b.rng() * 44);
  b.frame({ d: 1400, ball: { ...target, z: 0 }, arc: 16, poss: side, caption: "Goal kick" });
}

function buildAttack(b, m) {
  const side = m.side;
  const dir = b.ctx.dirs[side];
  const opp = other(side);
  const odir = b.ctx.dirs[opp];
  const { rng } = b;
  const shooter = m.players?.shooter;
  const assister = m.players?.assister;
  const gk = m.players?.gk || gkOf(b.ctx, opp)?.id;
  const from = currentAx(b, dir);

  addPasses(b, side, dir, 2, from, 66);

  let shotSpot;
  if (m.finish === "cutback" && assister) {
    const by = rng() < 0.5 ? 9 : PITCH_W - 9;
    const wide = toWorld(dir, 100, by);
    b.frame({ d: 900, ball: { ...wide, z: 0 }, arc: 0.3, poss: side, over: { [assister]: wide }, carrier: assister });
    shotSpot = toWorld(dir, 92, CY + (rng() - 0.5) * 6);
    b.frame({ d: 500, ball: { ...shotSpot, z: 0 }, arc: 0.2, poss: side, over: { [shooter]: shotSpot, [assister]: wide }, carrier: shooter });
  } else if (m.finish === "long" || m.finish === "edge") {
    shotSpot = toWorld(dir, m.finish === "long" ? 79 : 84, CY + (rng() - 0.5) * 18);
    const pre = assister ? toWorld(dir, 72, clamp(shotSpot.y + 12, 6, 62)) : null;
    if (pre) b.frame({ d: 650, ball: { ...pre, z: 0 }, arc: 0.3, poss: side, over: { [assister]: pre }, carrier: assister });
    b.frame({ d: 650, ball: { ...shotSpot, z: 0 }, arc: 0.3, poss: side, over: { [shooter]: shotSpot }, carrier: shooter });
  } else {
    const passFrom = toWorld(dir, 76, CY + (rng() - 0.5) * 24);
    if (assister) b.frame({ d: 650, ball: { ...passFrom, z: 0 }, arc: 0.3, poss: side, over: { [assister]: passFrom }, carrier: assister });
    shotSpot = toWorld(dir, 90, CY + (rng() - 0.5) * 12);
    b.frame({ d: 750, ball: { ...shotSpot, z: 0 }, arc: 0.2, poss: side, over: { [shooter]: shotSpot }, carrier: shooter, caption: "Through ball" });
  }

  // Keeper sets himself
  const gkSet = toWorld(dir, PITCH_L - 1.2, CY + (shotSpot.y - CY) * 0.25);
  const shotOver = { [shooter]: shotSpot };
  if (gk) shotOver[gk] = gkSet;
  b.hold(180, { poss: side, over: shotOver, carrier: shooter });

  const goalY = CY + (rng() - 0.5) * 6.4;
  switch (m.outcome) {
    case "goal": {
      const target = toWorld(dir, PITCH_L + 1.2, goalY);
      const dive = { x: gkSet.x, y: clamp(goalY + (goalY > CY ? -3 : 3), 28, 40), down: true };
      b.frame({ d: 420, ball: { ...target, z: 0.4 + rng() * 1.6 }, arc: m.finish === "long" ? 2.6 : 0.8, poss: side, over: { [shooter]: shotSpot, ...(gk ? { [gk]: dive } : {}) }, shot: true });
      addCelebration(b, side, dir, shooter, m.scorerName, m.assistName);
      break;
    }
    case "saved":
    case "parried": {
      const saveAt = toWorld(dir, PITCH_L - 1.2, goalY);
      b.frame({ d: 420, ball: { ...saveAt, z: 0.7 }, arc: 0.6, poss: side, over: { [shooter]: shotSpot, ...(gk ? { [gk]: { ...saveAt, down: true } } : {}) }, shot: true, banner: { kind: "save", label: "SAVED!" } });
      if (m.outcome === "parried") {
        const out = toWorld(dir, PITCH_L + 2, goalY < CY ? 26 : 42);
        b.frame({ d: 500, ball: { ...out, z: 0.5 }, arc: 2, poss: null, over: gk ? { [gk]: { ...saveAt, down: true } } : {}, caption: "Corner" });
      } else {
        b.hold(700, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk, caption: "Keeper gathers" });
        const outlet = toWorld(odir, 22, rng() < 0.5 ? 12 : 56);
        b.frame({ d: 900, ball: { ...outlet, z: 0 }, arc: 6, poss: opp });
      }
      break;
    }
    case "post": {
      const post = toWorld(dir, PITCH_L, goalY > CY ? 37.6 : 30.4);
      b.frame({ d: 380, ball: { ...post, z: 1.1 }, arc: 0.8, poss: side, over: shotOver, shot: true, banner: { kind: "info", label: "OFF THE POST!" } });
      const rebound = toWorld(dir, 95, goalY > CY ? 40 : 28);
      b.frame({ d: 450, ball: { ...rebound, z: 0 }, arc: 1.5, poss: null });
      const clear = toWorld(odir, 40, rng() < 0.5 ? 8 : 60);
      b.frame({ d: 900, ball: { ...clear, z: 0 }, arc: 12, poss: opp, caption: "Cleared" });
      break;
    }
    case "blocked": {
      const blocker = m.players?.blocker;
      const blockAt = { x: shotSpot.x + dir * 3, y: shotSpot.y + (rng() - 0.5) * 2 };
      b.frame({ d: 250, ball: { ...blockAt, z: 0.4 }, poss: side, over: { [shooter]: shotSpot, ...(blocker ? { [blocker]: blockAt } : {}) }, shot: true, caption: "Blocked!" });
      const loose = toWorld(odir, clamp(fromWorldX(odir, blockAt.x) + 14, 5, 60), clamp(blockAt.y + (rng() - 0.5) * 20, 6, 62));
      b.frame({ d: 700, ball: { ...loose, z: 0 }, arc: 3, poss: opp });
      break;
    }
    default: {
      // wide → goal kick
      const wideY = goalY > CY ? 40 + rng() * 4 : 28 - rng() * 4;
      const out = toWorld(dir, PITCH_L + 3, wideY);
      b.frame({ d: 520, ball: { ...out, z: 1.2 + rng() * 2 }, arc: 2.2, poss: side, over: shotOver, shot: true, caption: "Wide" });
      b.hold(400, { poss: null, caption: "Goal kick" });
      buildGoalKick(b, { side: opp, players: { gk } });
    }
  }
}

function buildCorner(b, m) {
  const side = m.side;
  const opp = other(side);
  const dir = b.ctx.dirs[side];
  const odir = b.ctx.dirs[opp];
  const { rng, ctx } = b;
  const top = m.cornerSide !== "bottom";
  const flag = toWorld(dir, PITCH_L - 0.4, top ? 0.4 : PITCH_W - 0.4);
  const takerId = m.players?.taker;
  const targetId = m.players?.target;
  const gk = m.players?.gk || gkOf(ctx, opp)?.id;

  const over = {};
  if (takerId) over[takerId] = { x: flag.x + dir * 0.8, y: flag.y + (top ? -0.8 : 0.8) };
  const boxSpots = [[93, 31], [95, 38], [97, 34], [91, 36], [94, 28]].map(([ax, y]) => toWorld(dir, ax, y));
  const edgeSpots = [[81, 27], [81, 42]].map(([ax, y]) => toWorld(dir, ax, y));
  const attackers = outfieldOf(ctx, side).filter((p) => p.id !== takerId);
  const sorted = [targetId, ...attackers.map((p) => p.id).filter((id) => id !== targetId)].filter(Boolean);
  sorted.slice(0, 5).forEach((id, i) => (over[id] = boxSpots[i]));
  sorted.slice(5, 7).forEach((id, i) => (over[id] = edgeSpots[i]));

  const defenders = outfieldOf(ctx, opp);
  defenders.slice(0, 5).forEach((p, i) => {
    const s = boxSpots[i];
    over[p.id] = { x: s.x + dir * 1.3, y: s.y + 0.6 };
  });
  if (defenders[5]) over[defenders[5].id] = toWorld(dir, PITCH_L - 0.8, top ? 30.8 : 37.2);
  defenders.slice(6, 8).forEach((p, i) => (over[p.id] = toWorld(dir, 86, 30 + i * 8)));
  if (gk) over[gk] = toWorld(dir, PITCH_L - 0.8, CY + (top ? -1 : 1));

  b.frame({ d: 1800, ball: { ...flag, z: 0 }, arc: 2, mode: "set", poss: side, over, caption: "Corner", banner: { kind: "set", label: "CORNER" }, carrier: takerId });
  b.hold(500, { mode: "set", poss: side, over, caption: "Corner", carrier: takerId });

  const header = toWorld(dir, 96 + rng() * 2, CY + (rng() - 0.5) * 6);
  const crossOver = { ...over };
  const winnerId = m.outcome === "cleared" ? m.players?.defender || defenders[0]?.id : targetId;
  if (winnerId) crossOver[winnerId] = header;
  b.frame({ d: 1000, ball: { ...header, z: 2.3 }, arc: 6.5, mode: "set", poss: side, over: crossOver });

  const goalY = CY + (rng() - 0.5) * 5;
  if (m.outcome === "goal") {
    const target = toWorld(dir, PITCH_L + 1.1, goalY);
    b.frame({ d: 330, ball: { ...target, z: 1.2 }, arc: 0.4, poss: side, over: { ...crossOver, ...(gk ? { [gk]: { ...toWorld(dir, PITCH_L - 1, goalY + 2.5), down: true } } : {}) }, shot: true });
    addCelebration(b, side, dir, targetId, m.scorerName, m.assistName);
  } else if (m.outcome === "saved") {
    const saveAt = toWorld(dir, PITCH_L - 1, goalY);
    b.frame({ d: 340, ball: { ...saveAt, z: 1 }, arc: 0.4, poss: side, over: { ...crossOver, ...(gk ? { [gk]: saveAt } : {}) }, shot: true, banner: { kind: "save", label: "SAVED!" } });
    b.hold(600, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk });
    b.frame({ d: 900, ball: { ...toWorld(odir, 25, rng() < 0.5 ? 10 : 58), z: 0 }, arc: 7, poss: opp });
  } else if (m.outcome === "wide") {
    const out = toWorld(dir, PITCH_L + 3, goalY > CY ? 42 : 26);
    b.frame({ d: 450, ball: { ...out, z: 3 }, arc: 1.4, poss: side, over: crossOver, shot: true, caption: "Over the bar" });
    buildGoalKick(b, { side: opp, players: { gk } });
  } else {
    const clear = toWorld(odir, 30 + rng() * 10, 10 + rng() * 48);
    b.frame({ d: 1000, ball: { ...clear, z: 0 }, arc: 11, poss: opp, caption: "Headed clear" });
  }
}

function buildFreeKick(b, m) {
  const side = m.side;
  const opp = other(side);
  const dir = b.ctx.dirs[side];
  const odir = b.ctx.dirs[opp];
  const { rng, ctx } = b;
  const spot = toWorld(dir, m.loc.x, m.loc.y);
  const takerId = m.players?.taker;
  const gk = m.players?.gk || gkOf(ctx, opp)?.id;
  const goal = toWorld(dir, PITCH_L, CY);
  const vx = goal.x - spot.x;
  const vy = goal.y - spot.y;
  const len = Math.hypot(vx, vy) || 1;
  const ux = vx / len;
  const uy = vy / len;
  const wallC = { x: spot.x + ux * 9.15, y: spot.y + uy * 9.15 };

  const over = {};
  if (takerId) over[takerId] = { x: spot.x - ux * 2.4, y: spot.y - uy * 2.4 + 0.6 };
  const defs = outfieldOf(ctx, opp);
  defs.slice(0, 4).forEach((p, i) => {
    const off = (i - 1.5) * 0.85;
    over[p.id] = { x: wallC.x - uy * off, y: wallC.y + ux * off };
  });
  const boxA = [[94, 30], [96, 37], [92, 34]].map(([ax, y]) => toWorld(dir, ax, y));
  outfieldOf(ctx, side).filter((p) => p.id !== takerId).slice(0, 3).forEach((p, i) => (over[p.id] = boxA[i]));
  defs.slice(4, 7).forEach((p, i) => (over[p.id] = { x: boxA[i].x + dir * 1.2, y: boxA[i].y + 0.5 }));
  if (gk) over[gk] = toWorld(dir, PITCH_L - 0.8, CY + (spot.y - CY) * 0.15);

  b.frame({ d: 1900, ball: { ...spot, z: 0 }, arc: 0.5, mode: "set", poss: side, over, caption: "Free kick", banner: { kind: "set", label: "FREE KICK" }, carrier: takerId });
  b.hold(600, { mode: "set", poss: side, over, carrier: takerId, wall: true });

  const topCorner = CY + (spot.y < CY ? 2.8 : -2.8);
  if (m.outcome === "goal") {
    const target = toWorld(dir, PITCH_L + 1, topCorner);
    b.frame({ d: 750, ball: { ...target, z: 2.1 }, arc: 3.4, mode: "set", poss: side, over: { ...over, ...(gk ? { [gk]: { ...toWorld(dir, PITCH_L - 1, topCorner - (topCorner - CY) * 0.5), down: true } } : {}) }, shot: true });
    addCelebration(b, side, dir, takerId, m.scorerName, null);
  } else if (m.outcome === "saved") {
    const saveAt = toWorld(dir, PITCH_L - 1, topCorner);
    b.frame({ d: 720, ball: { ...saveAt, z: 1.9 }, arc: 3.2, mode: "set", poss: side, over: { ...over, ...(gk ? { [gk]: { ...saveAt, down: true } } : {}) }, shot: true, banner: { kind: "save", label: "SAVED!" } });
    b.hold(600, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk });
    b.frame({ d: 900, ball: { ...toWorld(odir, 25, 14), z: 0 }, arc: 6, poss: opp });
  } else if (m.outcome === "wall") {
    b.frame({ d: 320, ball: { ...wallC, z: 1.3 }, arc: 0.6, mode: "set", poss: side, over, shot: true, caption: "Hits the wall" });
    const loose = { x: clamp(wallC.x - dir * 12, 3, PITCH_L - 3), y: clamp(wallC.y + (rng() - 0.5) * 20, 6, 62) };
    b.frame({ d: 700, ball: { ...loose, z: 0 }, arc: 4, poss: opp });
  } else {
    const out = toWorld(dir, PITCH_L + 3, spot.y < CY ? 41 : 27);
    b.frame({ d: 720, ball: { ...out, z: 2.4 }, arc: 3, mode: "set", poss: side, over, shot: true, caption: "Just wide" });
    buildGoalKick(b, { side: opp, players: { gk } });
  }
}

function buildFoul(b, m) {
  const side = m.side; // victim side
  const dir = b.ctx.dirs[side];
  const victim = m.players?.victim;
  const fouler = m.players?.fouler;
  const spot = toWorld(dir, m.loc.x, m.loc.y);
  b.frame({ d: 800, ball: { ...spot, z: 0 }, arc: 0.4, poss: side, over: victim ? { [victim]: spot } : {}, carrier: victim });
  const down = { ...spot, down: true };
  const near = { x: spot.x - dir * 1.2, y: spot.y + 0.8 };
  const ref = { x: spot.x - dir * 3, y: spot.y + 3 };
  const over = { ...(victim ? { [victim]: down } : {}), ...(fouler ? { [fouler]: near } : {}) };
  b.hold(1100, { mode: "set", poss: null, over, ref, caption: "Foul", whistle: true });

  if (m.card) {
    const red = m.card === "red" || m.card === "second_yellow";
    if (fouler && red) b.ghosts.push({ id: fouler, side: m.foulSide });
    b.hold(1500, {
      mode: "set",
      over,
      ref,
      card: { color: red ? "red" : "yellow", at: ref },
      banner: { kind: "card", card: red ? "red" : "yellow", label: m.card === "second_yellow" ? "SECOND YELLOW" : red ? "RED CARD" : "YELLOW CARD", sub: m.foulerName },
    });
    if (red && fouler) {
      b.hold(2200, { mode: "walkoff", over: { [fouler]: { x: CX, y: PITCH_W + 2 } }, ref, caption: `${m.foulerName} is sent off` });
      b.hold(10, { hide: [fouler] });
    }
  }
  // Quick restart if not a dangerous free kick (that follows as its own moment)
  if (!(m.loc.x > 72 && Math.abs(m.loc.y - 34) < 22)) {
    const mate = pickFrom(b.rng, outfieldOf(b.ctx, side), [victim]);
    const to = toWorld(dir, clamp(m.loc.x + 6, 5, 95), clamp(m.loc.y + (b.rng() - 0.5) * 18, 5, 63));
    b.frame({ d: 700, ball: { ...to, z: 0 }, arc: 1, poss: side, over: mate ? { [mate.id]: to } : {}, carrier: mate?.id });
  }
}

function buildPenalty(b, m) {
  const side = m.side;
  const opp = other(side);
  const dir = b.ctx.dirs[side];
  const odir = b.ctx.dirs[opp];
  const { ctx } = b;
  const { taker, gk, fouler, victim } = m.players || {};

  const entry = toWorld(dir, 80, 30);
  b.frame({ d: 700, ball: { ...entry, z: 0 }, arc: 0.3, poss: side, over: victim ? { [victim]: entry } : {}, carrier: victim });
  const foulSpot = toWorld(dir, 93, 31);
  b.frame({ d: 700, ball: { ...foulSpot, z: 0 }, poss: side, over: { ...(victim ? { [victim]: foulSpot } : {}), ...(fouler ? { [fouler]: { x: foulSpot.x - dir * 0.8, y: foulSpot.y + 1 } } : {}) }, carrier: victim });
  const spot = toWorld(dir, PITCH_L - 11, CY);
  const ref = toWorld(dir, PITCH_L - 13, CY + 4);
  b.hold(1200, { mode: "set", over: { ...(victim ? { [victim]: { ...foulSpot, down: true } } : {}), ...(fouler ? { [fouler]: { x: foulSpot.x - dir * 0.8, y: foulSpot.y + 1 } } : {}) }, ref, whistle: true, banner: { kind: "penalty", label: "PENALTY!", sub: `Foul by ${m.foulerName}` } });
  if (m.card) {
    const red = m.card === "red" || m.card === "second_yellow";
    if (red && fouler) b.ghosts.push({ id: fouler, side: opp });
    b.hold(1300, { mode: "set", ref, card: { color: red ? "red" : "yellow", at: ref }, banner: { kind: "card", card: red ? "red" : "yellow", label: red ? "RED CARD" : "YELLOW CARD", sub: m.foulerName } });
    if (red && fouler) b.hold(10, { hide: [fouler] });
  }

  // Everyone outside the box and arc
  const over = {};
  const arcPlayers = [...sidePlayers(ctx, side), ...sidePlayers(ctx, opp)].filter(
    (p) => p.id !== taker && p.id !== gk && p.position !== "GK",
  );
  arcPlayers.forEach((p, i) => {
    const t = (i + 0.5) / arcPlayers.length;
    over[p.id] = toWorld(dir, 84 - Math.sin(t * Math.PI) * 2.5, 16 + t * 36);
  });
  const ownGk = gkOf(ctx, side);
  if (ownGk) over[ownGk.id] = toWorld(dir, 40, CY);
  if (taker) over[taker] = { x: spot.x - dir * 2.4, y: spot.y + 0.9 };
  if (gk) over[gk] = toWorld(dir, PITCH_L - 0.4, CY);
  b.frame({ d: 2000, ball: { ...spot, z: 0 }, arc: 0.6, mode: "set", poss: side, over, ref, caption: "Penalty" });
  b.hold(700, { mode: "set", poss: side, over, ref, carrier: taker });
  b.hold(650, { mode: "set", poss: side, over: { ...over, ...(taker ? { [taker]: { x: spot.x - dir * 0.5, y: spot.y + 0.2 } } : {}) }, ref, carrier: taker });

  const diveY = CY + m.dive * 2.8;
  const gkDive = gk ? { [gk]: { ...toWorld(dir, PITCH_L - 0.6, diveY), down: true } } : {};
  if (m.outcome === "goal") {
    const target = toWorld(dir, PITCH_L + 1.2, CY - m.dive * 2.6);
    b.frame({ d: 380, ball: { ...target, z: 0.7 }, arc: 0.5, mode: "set", poss: side, over: { ...over, ...gkDive }, ref, shot: true });
    addCelebration(b, side, dir, taker, m.scorerName, null);
  } else if (m.outcome === "saved") {
    const saveAt = toWorld(dir, PITCH_L - 0.6, diveY);
    b.frame({ d: 380, ball: { ...saveAt, z: 0.6 }, arc: 0.4, mode: "set", poss: side, over: { ...over, ...gkDive }, ref, shot: true, banner: { kind: "save", label: "PENALTY SAVED!" } });
    b.hold(800, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk });
    b.frame({ d: 900, ball: { ...toWorld(odir, 25, 50), z: 0 }, arc: 6, poss: opp });
  } else {
    const out = toWorld(dir, PITCH_L + 3, CY - m.dive * 5.5);
    b.frame({ d: 420, ball: { ...out, z: 3.4 }, arc: 1.8, mode: "set", poss: side, over: { ...over, ...gkDive }, ref, shot: true, banner: { kind: "info", label: "MISSED!" } });
    buildGoalKick(b, { side: opp, players: { gk } });
  }
}

function buildOffside(b, m) {
  const side = m.side;
  const dir = b.ctx.dirs[side];
  const runner = m.players?.runner;
  addPasses(b, side, dir, 1, currentAx(b, dir), 62);
  const run = toWorld(dir, 86, 25 + b.rng() * 18);
  b.frame({ d: 900, ball: { ...run, z: 0 }, arc: 2.5, poss: side, over: runner ? { [runner]: run } : {}, carrier: runner });
  b.hold(1200, { mode: "set", poss: null, over: runner ? { [runner]: run } : {}, banner: { kind: "info", label: "OFFSIDE" }, flag: { x: run.x, y: PITCH_W + 1 }, whistle: true });
  const odir = b.ctx.dirs[other(side)];
  b.frame({ d: 900, ball: { ...toWorld(odir, 30, 20 + b.rng() * 28), z: 0 }, arc: 8, poss: other(side) });
}

function buildInjury(b, m) {
  const victim = m.players?.victim;
  const pos = (victim && b.ctx.positions?.[victim]) || { x: b.ball.x, y: b.ball.y };
  const down = { x: pos.x, y: pos.y, down: true };
  b.hold(800, { mode: "set", poss: null, over: victim ? { [victim]: down } : {}, whistle: true, caption: "Play stopped" });
  b.hold(2200, { mode: "set", poss: null, over: victim ? { [victim]: down } : {}, medic: pos, banner: { kind: "injury", label: "INJURY", sub: m.victimName } });
  if (victim) b.hold(1600, { mode: "walkoff", over: { [victim]: { x: CX + 3, y: PITCH_W + 2 } }, medic: { x: CX + 4, y: PITCH_W + 2 } });
}

function buildSubstitution(b, m) {
  const outId = m.players?.out;
  const inId = m.players?.in;
  const sideline = { x: CX, y: PITCH_W + 1.6 };
  if (outId) b.ghosts.push({ id: outId, side: m.side });
  const over = {};
  if (outId) over[outId] = sideline;
  if (inId) over[inId] = { x: CX + 1.5, y: PITCH_W + 1.6 };
  b.hold(2300, {
    mode: "walkoff",
    poss: null,
    over,
    spawn: inId ? { [inId]: { x: CX + 1.5, y: PITCH_W + 2 } } : null,
    sub: { side: m.side, inName: m.inName, outName: m.outName, reason: m.reason },
    caption: "Substitution",
  });
  b.hold(1300, { mode: "play", poss: null, hide: outId ? [outId] : [], sub: { side: m.side, inName: m.inName, outName: m.outName, reason: m.reason } });
}

function buildBreak(b, m) {
  const label = m.kind === "halftime" ? "HALF TIME" : "FULL TIME";
  b.hold(1400, { mode: "set", poss: null, whistle: true, banner: { kind: "whistle", label } });
  const over = {};
  [...sidePlayers(b.ctx, "home"), ...sidePlayers(b.ctx, "away")].forEach((p, i) => {
    over[p.id] = { x: CX + ((i % 6) - 2.5) * 1.6, y: PITCH_W + 2 + (i % 3) };
  });
  b.hold(3200, { mode: "walkoff", over, poss: null, banner: { kind: "whistle", label } });
}

// ── Entry point ──────────────────────────────────────────────────────────────
const IMPORTANT = new Set([
  "kickoff",
  "attack",
  "corner",
  "free_kick",
  "penalty",
  "substitution",
  "injury",
  "halftime",
  "fulltime",
  "offside",
]);

export function isImportant(moment) {
  if (IMPORTANT.has(moment.kind)) return true;
  if (moment.kind === "foul" && moment.card) return true;
  return false;
}

const DANGER = new Set(["goal", "saved", "parried", "post"]);

/**
 * Highlight levels: "key" — goals, big chances, penalties, cards, injuries,
 * subs and the whistles; "extended" — every attack and set piece too;
 * "full" — the whole match including build-up play and restarts.
 */
export function shouldShowMoment(moment, level) {
  if (level === "full") return true;
  if (level === "extended") return isImportant(moment);
  switch (moment.kind) {
    case "kickoff":
    case "halftime":
    case "fulltime":
    case "penalty":
    case "injury":
    case "substitution":
      return true;
    case "attack":
    case "corner":
    case "free_kick":
      return DANGER.has(moment.outcome);
    case "foul":
      return !!moment.card;
    default:
      return false;
  }
}

/**
 * @param moment  engine moment
 * @param ctx     { dirs: {home, away}, onPitch: {home:[...], away:[...]},
 *                  ball: {x,y,z}, positions: {pid:{x,y}} }
 */
export function buildScript(moment, ctx) {
  const b = new ScriptBuilder(ctx, moment);
  switch (moment.kind) {
    case "kickoff":
      buildKickoff(b, moment);
      break;
    case "buildup":
      buildBuildup(b, moment);
      break;
    case "turnover":
      buildTurnover(b, moment);
      break;
    case "throw_in":
      buildThrowIn(b, moment);
      break;
    case "goal_kick":
      buildGoalKick(b, moment);
      break;
    case "attack":
      buildAttack(b, moment);
      break;
    case "corner":
      buildCorner(b, moment);
      break;
    case "free_kick":
      buildFreeKick(b, moment);
      break;
    case "foul":
      buildFoul(b, moment);
      break;
    case "penalty":
      buildPenalty(b, moment);
      break;
    case "offside":
      buildOffside(b, moment);
      break;
    case "injury":
      buildInjury(b, moment);
      break;
    case "substitution":
      buildSubstitution(b, moment);
      break;
    case "halftime":
    case "fulltime":
      buildBreak(b, moment);
      break;
    default:
      b.hold(400);
  }
  const duration = b.frames.reduce((s, f) => s + f.d, 0);
  return b.done({ kind: moment.kind, duration, important: isImportant(moment) });
}
