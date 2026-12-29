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
 *
 * Frame extras: `cue` is handed to the screen (MatchPitch onCue) the moment
 * the frame starts — the shootout's scoreboard updates on the strike, not
 * when the script ends.
 *
 * Who touches the ball (played out by engine/playback.js, which never lets
 * the ball move without a player on it):
 *   kick      id that strikes the ball at the start of the frame (default:
 *             whoever has it, else the nearest player of `poss`)
 *   to        id meant to receive it (null = nobody: a shot, ball out of play)
 *   setPiece  the taker must stand over the ball briefly before striking it
 *   ready     { id: pos } players who must be set before the kick (wall, keeper, blocker)
 *   flex      any well-placed team-mate may receive instead of the scripted one
 *   adapt     the pass is aimed into the receiver's path if the spot is out of reach
 *   spot      the referee puts the ball on its spot at the start of the frame
 *   place     the ball is carried to the spot (no kick)
 *   deflect   the ball comes off a post / a parry (no kick)
 *   carry     the man on the ball runs with it: to `ball`, or run: { ahead, drift }
 *             metres on from where he is when it starts
 *   takeOn    … and goes past the defender who comes out to him
 *   interceptBy  side whose nearest man steps in to take the ball (a block, an interception)
 *   steal     the other side wins it: a pass of the man on it is cut out by somebody who
 *             was near its line, or he is tackled (`by`: who it should be, if he's near)
 *   meet      { ids: [a, b], r, max } the frame goes on until a has got to b (a foul needs two)
 *   here      those named in `over` stay where the play has left them (until play goes on)
 *   early     id who goes too soon: beyond the last man when the ball is played
 *   run.toAx  he carries it at least that far up the pitch
 *
 * Nobody else of the side on the ball is ever beyond the last man before it's
 * played (playback.onsideLine).
 *
 * Nothing happens out of nothing: every restart is led into by the play that
 * caused it when the ball is not already there — a corner by an attack down
 * that wing and a cross deflected behind, a free kick by the run and the
 * foul, a throw-in / goal kick by the ball running out of play. Moments the
 * highlight level does not show in full are still played, briefly, as
 * possession (buildFlowScript), so the clock never runs without football.
 */

import { getSlots } from "../utils/matchChoreography";

import { goalScene, pickCelebration, sceneEnds, sceneMs, trophyScene, walkoutScene } from "./scenes";

export const PITCH_L = 105;
export const PITCH_W = 68;
const CX = PITCH_L / 2;
const CY = PITCH_W / 2;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const other = (s) => (s === "home" ? "away" : "home");

export function attackDir(side, period) {
  const second = period === "2H" || period === "ET2" || period === "ETB" || period === "FT";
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

/** Where a straight line from `from` to (PITCH_L + past, y) crosses the goal line, and the y that makes it cross at `want`. */
const throughLine = (dir, from, past, y, want) => {
  const x = Math.min(fromWorldX(dir, from.x), PITCH_L - 0.2), k = (PITCH_L - x) / (PITCH_L + past - x);
  return { at: from.y + (y - from.y) * k, y: from.y + (want - from.y) / k };
};
/** A spot in the net that a ball from `from` gets to between the posts, not through the side of it. */
function inside(dir, from, past, y) {
  const c = throughLine(dir, from, past, y, 0), side = Math.sign(c.at - CY) || 1;
  if (Math.abs(c.at - CY) <= 3.35) return toWorld(dir, PITCH_L + past, y);
  return toWorld(dir, PITCH_L + past, clamp(throughLine(dir, from, past, y, CY + side * 3.3).y, CY - 3.4, CY + 3.4));
}
/** A spot behind the line beside the goal that a ball from `from` gets to round the outside of the post. */
function beside(dir, from, past, y) {
  const side = y > CY ? 1 : -1, c = throughLine(dir, from, past, y, CY + side * 4.8);
  return toWorld(dir, PITCH_L + past, (c.at - CY) * side >= 4.7 ? y : c.y);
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

/** How far from its own goal a back line stands with the ball `bx` metres from that goal. */
export const backLine = (bx) => clamp(2.5 + bx * 0.52, 5, 43);
const SLOT_BACK = 11.3; // (a defender's own depth in the slot table)
/**
 * shapeTarget for the matches that play themselves: the same shape, but the
 * side without the ball keeps a real back line. It goes up and down with the
 * ball, and the rest of the block closes up as it drops. (Chances somebody plays himself, engine/arcade.js, are balanced on shapeTarget.)
 */
export function simShape(slot, dir, ball, inPossession, mode) {
  if (inPossession || mode === "kickoff" || slot.role === "GK") return shapeTarget(slot, dir, ball, inPossession, mode);
  const bx = fromWorldX(dir, ball.x), line = backLine(bx);
  const ox = line + (slot.ox - SLOT_BACK) * clamp(0.4 + bx * 0.0085, 0.42, 0.92);
  const oy = CY + (slot.oy + (ball.y - CY) * 0.42 - CY) * (bx < 30 ? 0.7 : 0.8);
  return toWorld(dir, clamp(ox, 3, PITCH_L - 3), clamp(oy, 2, PITCH_W - 2));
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
    this.moment = moment;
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
  /** Whoever has just got the ball runs on with it, `ahead` metres. */
  run(side, dir, ahead, extra = {}) {
    const ax = clamp(fromWorldX(dir, this.ball.x) + ahead, 6, 98);
    // Away from the touchline, a little either way otherwise
    const y0 = this.ball.y;
    const drift = extra.drift ?? (y0 < 9 ? 2.5 : y0 > PITCH_W - 9 ? -2.5 : (this.rng() - 0.5) * 7);
    return this.frame({ d: 400, ball: { ...toWorld(dir, ax, clamp(y0 + drift, 3, PITCH_W - 3)), z: 0 }, poss: side, carry: true, run: { ahead, drift }, ...extra });
  }
  hold(d, extra = {}) {
    return this.frame({ d, ball: { ...this.ball }, ...extra });
  }
  done(meta = {}) {
    return { frames: this.frames, ghosts: this.ghosts, ...meta };
  }
}

/** Shares `spots` out among `men`, each spot to whoever is nearest of those left: { id: spot }. */
function placeNear(ctx, men, spots) {
  const pos = ctx.positions || {}, out = {}, left = men.filter(Boolean);
  const far = (p, s) => (pos[p.id] ? Math.hypot(pos[p.id].x - s.x, pos[p.id].y - s.y) : 50);
  const free = spots.map((s, i) => ({ s, i }));
  while (free.length && left.length) {
    // (the shortest walk of all of them, then the next)
    let best = null;
    free.forEach((f, k) => left.forEach((p, j) => {
      const d = far(p, f.s);
      if (!best || d < best.d) best = { d, k, j };
    }));
    out[left[best.j].id] = free[best.k].s;
    free.splice(best.k, 1);
    left.splice(best.j, 1);
  }
  return out;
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

/** The player in `arr` currently closest to `at` (needs ctx.positions). */
function nearestTo(ctx, arr, at) {
  const pos = ctx.positions || {};
  let best = null;
  let bd = 1e9;
  for (const p of arr || []) {
    const q = pos[p.id];
    if (!q) continue;
    const d = Math.hypot(q.x - at.x, q.y - at.y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function outfieldOf(ctx, side) {
  return sidePlayers(ctx, side).filter((p) => p.position !== "GK");
}

function gkOf(ctx, side) {
  return sidePlayers(ctx, side).find((p) => p.position === "GK") || null;
}

function slotsOf(b, side) {
  b._slots = b._slots || {};
  if (!b._slots[side]) b._slots[side] = buildSlotTable(sidePlayers(b.ctx, side), b.ctx.formations?.[side]);
  return b._slots[side];
}

/**
 * Who a pass played to depth `tAx` goes to, and where: a team-mate whose
 * place in the shape (with the ball up there) is near that line, played to
 * his side of the pitch — so receivers have a short run, not a 30 m sprint.
 */
function passTarget(b, side, dir, tAx, { exclude = [], roles = null } = {}) {
  const { rng, ctx } = b;
  const slots = slotsOf(b, side);
  const guess = toWorld(dir, tAx, b.ball.y);
  let best = null;
  let bs = 1e9;
  let bq = null;
  for (const p of outfieldOf(ctx, side)) {
    if (exclude.includes(p.id)) continue;
    const slot = slots[p.id];
    if (!slot) continue;
    const q = simShape(slot, dir, guess, true, "play");
    const score = Math.abs(fromWorldX(dir, q.x) - tAx) + Math.abs(q.y - b.ball.y) * 0.12 + (roles && !roles.includes(p.position) ? 8 : 0) + rng() * 10;
    if (score < bs) {
      bs = score;
      best = p;
      bq = q;
    }
  }
  if (!best) return null;
  return { p: best, spot: toWorld(dir, tAx, clamp(bq.y + (rng() - 0.5) * 8, 4, 64)) };
}

// A sequence of passes moving the ball upfield for `side`.
// Each pass is struck by whoever has the ball and timed to its receiver's run
// (see engine/playback.js). Build-up receivers are interchangeable (`flex`):
// if the picked man is far away, the best-placed team-mate takes it instead.
// `opts.runs` = { id: pos } — players making their runs during the move;
// `opts.avoid` keeps named players (shooter/assister) out of the build-up.
function addPasses(b, side, dir, count, fromAx, toAx, opts = {}) {
  const { rng, ctx } = b;
  const roles = [["DEF", "MID"], ["MID"], ["MID", "FWD"], ["FWD", "MID"]];
  const avoid = (opts.avoid || []).filter(Boolean);
  let lastId = opts.firstCarrier || null;
  const runs = () => {
    const over = {};
    if (opts.runs) Object.entries(opts.runs).forEach(([id, pos]) => pos && (over[id] = pos));
    return over;
  };
  for (let i = 0; i < count; i++) {
    // Never square balls all the way: from where the last run got to, on towards the target
    const tAx = Math.min(Math.max(toAx, 60), Math.max(fromAx + ((toAx - fromAx) * (i + 1)) / count, fromWorldX(dir, b.ball.x) + (toAx > fromAx ? 3 : -30)));
    const roleSet = roles[Math.min(roles.length - 1, Math.floor(((i + 1) / count) * 3))];
    const pick = passTarget(b, side, dir, tAx, { exclude: [lastId, ...avoid], roles: roleSet });
    let receiver = pick?.p || pickFrom(rng, outfieldOf(ctx, side), [lastId, ...avoid]);
    if (i === count - 1 && opts.lastReceiver) receiver = opts.lastReceiver;
    const p = pick?.spot || toWorld(dir, tAx, clamp(8 + rng() * 52, 4, 64));
    const long = Math.abs(tAx - fromAx) / count > 16;
    const over = runs();
    if (receiver) over[receiver.id] = p;
    b.frame({
      d: opts.quick ? 540 + rng() * 180 : 580 + rng() * 260,
      ball: { x: p.x, y: p.y, z: 0 },
      arc: long ? 4 + rng() * 3 : 0.3,
      poss: side,
      over,
      carrier: receiver?.id,
      flex: true,
      adapt: true,
    });
    lastId = receiver?.id;
    // He doesn't just knock it on: into the space ahead, past a man if there is one
    const ax = fromWorldX(dir, b.ball.x);
    const room = Math.max(0, (opts.runTo || 82) - ax);
    const go = rng();
    if (room > 4 && go < (opts.quick ? 0.5 : 0.66) && !(i === count - 1 && opts.lastReceiver)) {
      const takeOn = ax > 28 && rng() < 0.24;
      const far = takeOn ? 9 + rng() * 5 : go < 0.12 ? 12 + rng() * 6 : 4.5 + rng() * 4;
      b.run(side, dir, Math.min(far, room), { over: runs(), takeOn });
    }
  }
  return lastId;
}

function currentAx(b, dir) {
  return clamp(fromWorldX(dir, b.ball.x), 15, 70);
}

const isOut = (p) => p.x < 0 || p.x > PITCH_L || p.y < 0 || p.y > PITCH_W;
const gap = (a, c) => Math.hypot(a.x - c.x, a.y - c.y);

/** The ball is already dead behind the goal line `dir` attacks. */
function outBehind(b, dir) {
  return isOut(b.ball) && fromWorldX(dir, b.ball.x) > PITCH_L - 0.5;
}

// A corner has to come from somewhere: an attack down that wing, a cross,
// and a defender getting a touch that takes it behind.
function cornerLeadIn(b, m, top, avoid) {
  const side = m.side;
  const opp = other(side);
  const dir = b.ctx.dirs[side];
  const { rng } = b;
  if (outBehind(b, dir)) return;
  const ax = fromWorldX(dir, b.ball.x);
  let passes = ax < 68 ? 1 : 0;
  // A taker coming from the far end: the attack goes on a little longer
  // (he is on his way meanwhile) rather than the delivery waiting for him
  const tp = b.ctx.positions?.[m.players?.taker];
  if (tp) {
    const need = gap(tp, toWorld(dir, PITCH_L, top ? 0 : PITCH_W)) / 8;
    const have = passes * 1.6 + 4.9;
    passes += clamp(Math.ceil((need - have) / 1.6), 0, 1);
  }
  if (passes) addPasses(b, side, dir, passes, currentAx(b, dir), Math.max(72, Math.min(ax, 80)), { avoid });
  const wide = toWorld(dir, 86 + rng() * 5, top ? 7 + rng() * 5 : PITCH_W - 7 - rng() * 5);
  // Somebody to cross to: the forwards make for the near post and the middle
  const near = toWorld(dir, 97, top ? 28 : PITCH_W - 28), box = {};
  const fwds = [...byRole(b.ctx, side, ["FWD"]), ...byRole(b.ctx, side, ["MID"])].filter((p) => !avoid?.[0] || p.id !== avoid[0]);
  const runners = [nearestTo(b.ctx, fwds, near) || fwds[0]].filter(Boolean);
  const second = nearestTo(b.ctx, fwds.filter((p) => !runners.includes(p)), toWorld(dir, 94, CY));
  if (second) runners.push(second);
  runners.forEach((p, i) => (box[p.id] = i ? toWorld(dir, 94, CY + (top ? 3 : -3)) : near));
  b.frame({ d: 800, ball: { ...wide, z: 0 }, arc: 0.4, poss: side, flex: true, adapt: true, over: box });
  // Down the line until he can cross it
  b.frame({ d: 400, ball: { ...toWorld(dir, 92, wide.y), z: 0 }, poss: side, carry: true, over: box, takeOn: true, run: { ahead: 6 + rng() * 3, toAx: 87 + rng() * 4, toY: wide.y } });
  // A defender gets there first and turns it behind
  const block = { x: near.x + dir * 1.2, y: near.y + (top ? -1 : 1) };
  b.frame({ d: 650, ball: { ...block, z: 1.1 }, arc: 1.6, poss: side, interceptBy: opp, over: box, caption: "Cross" });
  const out = toWorld(dir, PITCH_L + 1.5, top ? 14 + rng() * 6 : PITCH_W - 14 - rng() * 6);
  b.frame({ d: 500, ball: { ...out, z: 0.6 }, arc: 1.4, poss: opp, to: null, caption: "Behind for a corner" });
}

/** A foul takes two: the play goes on until `a` has got to `b`. */
const contact = (a, b) => (a && b ? { meet: { ids: [a, b], r: 1.5, max: 7500 } } : null);

// A dangerous free kick: the run at the defence and the foul that stops it
// (skipped when the foul has just been shown and the ball is on the spot).
function foulLeadIn(b, m, spot) {
  if (gap(b.ball, spot) < 4) return;
  const side = m.side;
  const dir = b.ctx.dirs[side];
  const { rng } = b;
  const victim = m.players?.victim;
  const fouler = m.players?.fouler;
  const sAx = fromWorldX(dir, spot.x);
  const pre = toWorld(dir, clamp(sAx - 7, 5, 97), clamp(spot.y + (rng() - 0.5) * 8, 4, 64));
  const ax = fromWorldX(dir, b.ball.x);
  if (ax < sAx - 22) addPasses(b, side, dir, ax < sAx - 45 ? 2 : 1, currentAx(b, dir), clamp(sAx - 14, 20, 80), { avoid: [victim], runs: victim ? { [victim]: pre } : {} });
  b.frame({ d: 750, ball: { ...pre, z: 0 }, arc: 0.3, poss: side, over: victim ? { [victim]: pre } : {}, carrier: victim, ...(victim ? { to: victim } : { flex: true }) });
  const challenge = { x: clamp(spot.x + dir * 1.2, 1, PITCH_L - 1), y: spot.y + 0.6 };
  b.frame({ d: 900, ball: { ...spot, z: 0 }, poss: side, over: { ...(victim ? { [victim]: spot } : {}), ...(fouler ? { [fouler]: challenge } : {}) }, carrier: victim, ...contact(fouler, victim) });
  const over = { ...(victim ? { [victim]: { ...spot, down: true } } : {}), ...(fouler ? { [fouler]: { x: spot.x - dir * 1.2, y: spot.y + 0.8 } } : {}) };
  b.hold(1000, { mode: "set", poss: null, over, here: true, ref: { x: spot.x - dir * 3, y: spot.y + 3 }, caption: "Foul", whistle: true });
}

// A throw-in: the other side last touched it — a pass or a tackle that goes out.
// It goes out on the side of the pitch it is on: worked wide first if need be, then
// a pass down the line that runs away from its man. Returns where it crossed.
function throwLeadIn(b, m) {
  const { rng } = b;
  const lineY = (top) => (top ? -1.2 : PITCH_W + 1.2);
  if (b.ball.y < 0 || b.ball.y > PITCH_W) return { x: clamp(b.ball.x, 3, PITCH_L - 3), top: b.ball.y < 0 };
  const opp = other(m.side);
  const odir = b.ctx.dirs[opp];
  const top = Math.abs(b.ball.y - CY) < 7 ? m.loc.y < CY : b.ball.y < CY;
  // Upfield (or back) towards where the game wanted it, as far as passes get it
  const want = clamp(fromWorldX(odir, toWorld(b.ctx.dirs[m.side], m.loc.x, 0).x), 12, 88);
  const have = currentAx(b, odir);
  if (Math.abs(want - have) > 26) addPasses(b, opp, odir, 1, have, clamp(want, 15, 85));
  const ax = fromWorldX(odir, b.ball.x);
  const edge = top ? b.ball.y : PITCH_W - b.ball.y;
  if (edge > 13) {
    const wide = toWorld(odir, clamp(ax + clamp(want - ax, -6, 14), 10, 88), top ? 6 + rng() * 5 : PITCH_W - 6 - rng() * 5);
    b.frame({ d: 700, ball: { ...wide, z: 0 }, arc: 0.4, poss: opp, flex: true, adapt: true });
  }
  const x = clamp(b.ball.x + odir * (7 + rng() * 7), 3, PITCH_L - 3);
  b.frame({ d: 650, ball: { x, y: lineY(top), z: 0 }, arc: 0.5, poss: opp, to: null, caption: "Out of play" });
  return { x, top };
}

// A goal kick: the attacking side's ball runs out over the goal line.
function goalKickLeadIn(b, side) {
  const att = other(side);
  const adir = b.ctx.dirs[att];
  if (outBehind(b, adir)) return;
  const ax = fromWorldX(adir, b.ball.x);
  if (ax < 62) addPasses(b, att, adir, ax < 40 ? 2 : 1, currentAx(b, adir), 74);
  // Carried into the last third on his side, and then there's too much on the ball: a pass down the
  // side of the box that runs behind, or a cross that sails over everybody
  const sg = b.ball.y < CY ? -1 : 1, cross = b.rng() < 0.45;
  b.frame({ d: 400, ball: { ...toWorld(adir, 80, CY + sg * 21), z: 0 }, poss: att, carry: true, run: { ahead: 6, drift: 0, toAx: cross ? 86 : 78, toY: CY + sg * (cross ? 25 : 19) } });
  const out = toWorld(adir, PITCH_L + 2, CY + (cross ? -sg * (15 + b.rng() * 8) : sg * (17 + b.rng() * 7)));
  b.frame({ d: cross ? 1300 : 1100, ball: { ...out, z: 0 }, arc: cross ? 6 : 0.3, poss: att, to: null, chase: true, caption: cross ? "Overhit" : "Too long" });
}

/** Roughly where everyone will be when the script so far has played. */
function endPlaces(b) {
  const out = { ...(b.ctx.positions || {}) };
  const shift = b.ball && b.ctx.ball ? b.ball.x - b.ctx.ball.x : 0;
  ["home", "away"].forEach((side) => sidePlayers(b.ctx, side).forEach((p) => {
    const q = out[p.id] || { x: CX, y: CY };
    const last = [...b.frames].reverse().find((f) => f.over?.[p.id]);
    // Those the script doesn't name slide with the ball (shapeTarget)
    out[p.id] = last ? last.over[p.id] : p.position === "GK" ? q : { x: clamp(q.x + shift * 0.6, 4, PITCH_L - 4), y: q.y };
  }));
  return out;
}

// Goal celebration followed by kickoff for the conceding side.
function addCelebration(b, side, dir, scorerId, scorerName, assistName, penalty = false) {
  const { rng, ctx, moment } = b;
  // Where he struck it from: the last place the script sent him
  const struck = [...b.frames].reverse().find((f) => f.over?.[scorerId]);
  const from = struck ? struck.over[scorerId] : toWorld(dir, PITCH_L - 11, CY + 2);
  const score = moment.score || {}, mine = score[side] || 0, theirs = score[other(side)] || 0;
  const kind = pickCelebration({ rng, scorer: scorerId, after: mine ? mine - theirs : 1, minute: moment.minute || 0, away: side === "away" });
  const scene = goalScene({ home: sidePlayers(ctx, "home"), away: sidePlayers(ctx, "away"), side, dir, scorer: scorerId, from: { x: from.x, y: from.y }, ball: b.ball, positions: endPlaces(b), places: ctx.places, kind, rng });
  const banner = { kind: "goal", label: "GOAL!", sub: scorerName, sub2: penalty ? "Penalty" : assistName ? `Assist: ${assistName}` : null, side };
  // (the ball stays where it is until somebody fetches it)
  b.hold(sceneMs(scene.T), { mode: "celebrate", over: sceneEnds(scene), scene, flash: true, banner, goalFor: side });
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
    d: snap ? 60 : 1200,
    ball: center,
    mode: "kickoff",
    poss: side,
    kickoffSide: side,
    over,
    snap,
    carrier: k1?.id,
  });
  b.hold(snap ? 1300 : 600, { mode: "kickoff", poss: side, kickoffSide: side, over, banner: snap ? { kind: "info", label: "KICK OFF" } : null, whistle: true, carrier: k1?.id });
  const mid = mids.find((p) => p !== k1) || k2;
  const back = toWorld(dir, CX - 9, CY + 6);
  b.frame({ d: 700, ball: { ...back, z: 0 }, arc: 0.2, poss: side, over: mid ? { [mid.id]: back } : {}, carrier: mid?.id, kick: k1?.id, to: mid?.id, adapt: true });
}

// ── Builders per moment kind ─────────────────────────────────────────────────
function buildKickoff(b, m) {
  const { ctx } = b;
  if (ctx.walkout && m.period === "1H") {
    // Out of the tunnel, a warm-up, then to their places
    const scene = walkoutScene({ home: sidePlayers(ctx, "home"), away: sidePlayers(ctx, "away"), dirs: ctx.dirs, places: ctx.places, rng: b.rng });
    b.frame({ d: sceneMs(scene.T), ball: { x: CX, y: CY, z: 0 }, mode: "walkout", poss: null, over: sceneEnds(scene), spawn: scene.spawn, scene, spot: true });
    addKickoff(b, m.side, ctx.dirs[m.side], false);
    b.frames[b.frames.length - 2].banner = { kind: "info", label: "KICK OFF" };
    return;
  }
  addKickoff(b, m.side, ctx.dirs[m.side], true);
}

/**
 * A goal scored in a chance somebody played himself (engine/arcade.js): the
 * celebration from where everybody is, and the kick-off for the other side.
 * o: { side, scorerId, scorerName, assistName, penalty, score: { home, away } after it, minute, id }
 */
export function buildGoalScript(o, ctx) {
  const b = new ScriptBuilder(ctx, { id: o.id || o.minute || 1, minute: o.minute || 0, score: o.score }), at = ctx.positions?.[o.scorerId];
  // (he starts from where he struck it)
  if (at) b.hold(60, { over: { [o.scorerId]: { x: at.x, y: at.y } }, poss: o.side });
  addCelebration(b, o.side, ctx.dirs[o.side], o.scorerId, o.scorerName, o.assistName, !!o.penalty);
  return b.done({ kind: "goal", outcome: "goal", duration: b.frames.reduce((t, f) => t + f.d, 0), important: true });
}
/**
 * The trophy presentation after a final or on the day a league is won
 * (utils/trophyDay.js says when): a script of its own, played after full time.
 * o: { side, captain, name, look, colors, extras: [player] on the bench }
 */
export function buildTrophyScript(o, ctx) {
  const b = new ScriptBuilder({ ...ctx, ball: { x: CX, y: CY, z: 0 } }, { id: 1, minute: 90 });
  const on = sidePlayers(ctx, o.side), extras = (o.extras || []).filter((p) => !on.some((q) => String(q.id) === String(p.id))).slice(0, 7);
  extras.forEach((p) => b.ghosts.push({ id: p.id, side: o.side }));
  const scene = trophyScene({ winner: [...on, ...extras], loser: sidePlayers(ctx, other(o.side)), side: o.side, captain: o.captain, name: o.name, look: o.look, colors: o.colors, places: ctx.places, rng: b.rng });
  b.frame({ d: sceneMs(scene.T), ball: { x: CX, y: PITCH_W + 6, z: 0 }, spot: true, mode: "trophy", poss: null, over: sceneEnds(scene), spawn: scene.spawn, scene, cue: { trophy: "start" } });
  return b.done({ kind: "trophy", duration: b.frames[0].d, important: true });
}

function buildBuildup(b, m) {
  const dir = b.ctx.dirs[m.side];
  const from = currentAx(b, dir);
  const to = clamp(from + 12 + (m.depth || 0.5) * 30, 25, 82);
  addPasses(b, m.side, dir, 2, from, to);
}

function buildTurnover(b, m) {
  const dir = b.ctx.dirs[m.side];
  const from = currentAx(b, dir);
  addPasses(b, m.side, dir, 1, from, from + 10);
  const odir = b.ctx.dirs[other(m.side)];
  // The pass is read or he is tackled, and whoever wins it brings it out before he looks up
  b.run(other(m.side), odir, 6 + b.rng() * 6, { takeOn: b.rng() < 0.4, steal: true, by: m.players?.winner });
  const outlet = toWorld(odir, clamp(fromWorldX(odir, b.ball.x) + 12, 10, 74), clamp(b.ball.y + (b.rng() - 0.5) * 30, 6, 62));
  b.frame({ d: 700, ball: { ...outlet, z: 0 }, arc: 0.5, poss: other(m.side), flex: true, adapt: true });
}

function buildThrowIn(b, m) {
  const dir = b.ctx.dirs[m.side];
  const { rng, ctx } = b;
  const { x, top } = throwLeadIn(b, m);
  const spot = { x, y: top ? -0.6 : PITCH_W + 0.6 };
  const recvPos = toWorld(dir, clamp(fromWorldX(dir, x) + 5, 3, 100), top ? 7 : PITCH_W - 7);
  // The nearest full-back/midfielder takes it, to the nearest man in support
  const thrower =
    nearestTo(ctx, byRole(ctx, m.side, ["DEF", "MID"]), spot) ||
    pickFrom(rng, byRole(ctx, m.side, ["DEF", "MID"])) ||
    pickFrom(rng, outfieldOf(ctx, m.side));
  const recv =
    nearestTo(ctx, byRole(ctx, m.side, ["MID", "FWD", "DEF"]).filter((p) => p.id !== thrower?.id), recvPos) ||
    pickFrom(rng, byRole(ctx, m.side, ["MID", "FWD"]), [thrower?.id]);
  const over = {};
  if (thrower) over[thrower.id] = spot;
  if (recv) over[recv.id] = recvPos;
  b.frame({ d: 900, ball: { ...spot, z: 0.1 }, arc: 1.2, mode: "set", poss: m.side, over, caption: "Throw-in", carrier: thrower?.id, spot: true });
  b.hold(500, { mode: "set", poss: m.side, over: { ...over }, ball: { ...spot, z: 2.1 }, caption: "Throw-in", carrier: thrower?.id });
  b.frame({
    d: 650,
    ball: { ...recvPos, z: 0 },
    arc: 2.2,
    poss: m.side,
    over: recv ? { [recv.id]: recvPos } : {},
    carrier: recv?.id,
    kick: thrower?.id,
    to: recv?.id,
    setPiece: true,
  });
}

function buildGoalKick(b, m) {
  const side = m.side;
  const dir = b.ctx.dirs[side];
  goalKickLeadIn(b, side);
  const gk = m.players?.gk || gkOf(b.ctx, side)?.id;
  const spot = toWorld(dir, 5.5, CY + (b.rng() < 0.5 ? -7 : 7));
  const over = gk ? { [gk]: { x: spot.x - dir * 1.2, y: spot.y } } : {};
  b.frame({ d: 900, ball: { ...spot, z: 0 }, arc: 1, mode: "set", poss: side, over, caption: "Goal kick", carrier: gk, spot: true });
  const pick = passTarget(b, side, dir, 55 + b.rng() * 12);
  const target = pick ? pick.spot : toWorld(dir, 55 + b.rng() * 12, 12 + b.rng() * 44);
  b.frame({ d: 1400, ball: { ...target, z: 0 }, arc: 16, poss: side, over: pick ? { [pick.p.id]: target } : {}, caption: "Goal kick", kick: gk, setPiece: true, flex: true });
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
  const pos = b.ctx.positions || {};
  // Lean the move towards the side the scorer / creator are on, so their
  // runs are runs and not cross-field sprints
  const sy = pos[shooter] ? clamp((pos[shooter].y - CY) * 0.35, -7, 7) : 0;
  const ayOf = (id, fallback) => (pos[id] ? clamp(pos[id].y + (rng() - 0.5) * 10, 8, 60) : fallback);

  // Where the move ends, worked out first so the scorer and the creator are
  // already making their runs while the ball is worked forward.
  let shotSpot;
  let wide = null;
  let pre = null;
  let passFrom = null;
  if (m.finish === "cutback" && assister) {
    const by = (pos[assister] ? pos[assister].y < CY : rng() < 0.5) ? 9 : PITCH_W - 9;
    wide = toWorld(dir, 100, by);
    shotSpot = toWorld(dir, 92, CY + sy * 0.5 + (rng() - 0.5) * 6);
  } else if (m.finish === "long" || m.finish === "edge") {
    shotSpot = toWorld(dir, m.finish === "long" ? 79 : 84, clamp(CY + sy * 1.4 + (rng() - 0.5) * 10, CY - 12, CY + 12));
    pre = assister ? toWorld(dir, 72, clamp(ayOf(assister, shotSpot.y + 12), 6, 62)) : null;
  } else {
    passFrom = toWorld(dir, 76, clamp(ayOf(assister, CY + (rng() - 0.5) * 24), CY - 16, CY + 16));
    shotSpot = toWorld(dir, 90, CY + sy + (rng() - 0.5) * 6);
  }
  const runs = {};
  if (shooter) runs[shooter] = toWorld(dir, fromWorldX(dir, shotSpot.x) - 5, shotSpot.y);
  // A shot that is blocked: the defender is getting across while the move is on
  const blocker = m.outcome === "blocked" ? m.players?.blocker : null;
  const blockAt = { x: shotSpot.x + dir * 3, y: shotSpot.y + (rng() - 0.5) * 2 };
  if (blocker) runs[blocker] = { x: blockAt.x + dir * 2, y: blockAt.y };
  if (assister && assister !== shooter) runs[assister] = wide ? toWorld(dir, 86, wide.y) : pre || passFrom || null;
  // Work it forward for as long as the longest of those runs takes (a pass ≈ 0.8 s)
  let farthest = 0;
  for (const [id, to] of Object.entries(runs)) if (to && pos[id]) farthest = Math.max(farthest, gap(pos[id], to));
  // (and as a run with the ball ≈ 1.2 s goes with most of them)
  const passes = clamp(Math.ceil(farthest / 7 / 1.7) - 1, from >= 30 ? 1 : 2, 2);
  addPasses(b, side, dir, passes, from, 62, { runs, avoid: [shooter, assister], runTo: 70 });
  /** `id` runs with it to `at`; everyone else carries on with his own run. */
  const carryTo = (id, at, takeOn, extra = {}) => {
    const over = { ...(blocker ? { [blocker]: runs[blocker] } : {}), ...(shooter && shooter !== id ? { [shooter]: runs[shooter] } : {}), ...extra };
    b.frame({ d: 300, ball: { ...at, z: 0 }, poss: side, over, carrier: id, to: id, kick: id, carry: true, takeOn });
  };

  if (wide) {
    // Out to the wing, down the line past the full-back, and pulled back
    const start = toWorld(dir, 85, wide.y + (CY - wide.y) * 0.12);
    b.frame({ d: 800, ball: { ...start, z: 0 }, arc: 0.3, poss: side, over: { ...(blocker ? { [blocker]: runs[blocker] } : {}), [assister]: start, ...(shooter ? { [shooter]: runs[shooter] } : {}) }, carrier: assister, to: assister });
    carryTo(assister, wide, true);
    b.frame({ d: 500, ball: { ...shotSpot, z: 0 }, arc: 0.2, poss: side, over: { [shooter]: shotSpot, [assister]: wide }, carrier: shooter, kick: assister, to: shooter });
  } else if (pre || m.finish === "long" || m.finish === "edge") {
    if (pre) b.frame({ d: 650, ball: { ...pre, z: 0 }, arc: 0.3, poss: side, over: { ...(blocker ? { [blocker]: runs[blocker] } : {}), [assister]: pre, ...(shooter ? { [shooter]: runs[shooter] } : {}) }, carrier: assister, to: assister, adapt: true });
    // Picked up in front of the defence, and a run at it before he lets fly
    const own = !assister;
    const pick = toWorld(dir, fromWorldX(dir, shotSpot.x) - (own ? 15 : 7 + rng() * 4), clamp(shotSpot.y + (rng() - 0.5) * (own ? 14 : 8), 8, 60));
    b.frame({ d: 650, ball: { ...pick, z: 0 }, arc: 0.3, poss: side, over: { ...(blocker ? { [blocker]: runs[blocker] } : {}), [shooter]: pick }, carrier: shooter, to: shooter, ...(pre ? { kick: assister } : {}) });
    carryTo(shooter, shotSpot, own || rng() < 0.55, blocker ? { [blocker]: blockAt } : {});
  } else if (!assister) {
    // On his own: from midfield, past a man, and in on goal
    const pick = toWorld(dir, 68 + rng() * 6, clamp(shotSpot.y + (rng() - 0.5) * 20, 10, 58));
    b.frame({ d: 700, ball: { ...pick, z: 0 }, arc: 0.3, poss: side, over: { ...(blocker ? { [blocker]: runs[blocker] } : {}), [shooter]: pick }, carrier: shooter, to: shooter });
    carryTo(shooter, shotSpot, true, blocker ? { [blocker]: blockAt } : {});
  } else {
    b.frame({ d: 650, ball: { ...passFrom, z: 0 }, arc: 0.3, poss: side, over: { ...(blocker ? { [blocker]: runs[blocker] } : {}), [assister]: passFrom, ...(shooter ? { [shooter]: runs[shooter] } : {}) }, carrier: assister, to: assister, adapt: true });
    if (rng() < 0.7) b.run(side, dir, 4 + rng() * 4, { over: { ...(blocker ? { [blocker]: runs[blocker] } : {}), ...(shooter ? { [shooter]: runs[shooter] } : {}) }, kick: assister, takeOn: false });
    // Slipped through: first time, or a stride or two with it before the shot
    const through = rng() < 0.6 ? toWorld(dir, fromWorldX(dir, shotSpot.x) - 5.5, shotSpot.y + (rng() - 0.5) * 3) : null;
    b.frame({ d: 750, ball: { ...(through || shotSpot), z: 0 }, arc: 0.2, poss: side, over: { ...(blocker ? { [blocker]: blockAt } : {}), [shooter]: through || shotSpot }, carrier: shooter, caption: "Through ball", to: shooter, kick: assister });
    if (through) carryTo(shooter, shotSpot, false, blocker ? { [blocker]: blockAt } : {});
  }

  // Keeper sets himself; the shot is only struck once he (and a blocker) are set
  const gkSet = toWorld(dir, PITCH_L - 1.2, CY + (shotSpot.y - CY) * 0.25);
  const shotOver = { [shooter]: shotSpot, ...(blocker ? { [blocker]: blockAt } : {}) };
  if (gk) shotOver[gk] = gkSet;
  b.hold(180, { poss: side, over: shotOver, carrier: shooter });
  const ready = gk ? { [gk]: gkSet } : {};
  const shot = { kick: shooter, shot: true, ready };

  const goalY = CY + (rng() - 0.5) * 6.4;
  switch (m.outcome) {
    case "goal": {
      // The keeper goes for it, the right way, and it's just out of his reach
      const room = 1.9, way = goalY >= gkSet.y ? 1 : -1, right = Math.abs(gkSet.y + way * room - CY) < 3.3 ? way : -way;
      const inY = way === right && Math.abs(goalY - gkSet.y) > room ? goalY : gkSet.y + right * room;
      const target = inside(dir, shotSpot, 1.2, inY);
      const dive = { x: gkSet.x, y: inY - right * 1.55, down: true };
      b.frame({ d: 420, ball: { ...target, z: 0.4 + rng() * 1.6 }, arc: m.finish === "long" ? 2.6 : 0.8, poss: side, over: { [shooter]: shotSpot, ...(gk ? { [gk]: dive } : {}) }, ...shot, to: null });
      addCelebration(b, side, dir, shooter, m.scorerName, m.assistName);
      break;
    }
    case "parried": {
      // Full stretch and a hand to it: it goes on past the post, he never has it
      const up = m.cornerSide ? m.cornerSide === "top" : goalY < CY, sg = up ? -1 : 1;
      const tip = inside(dir, shotSpot, -0.9, CY + sg * (2.3 + rng() * 0.8));
      b.frame({ d: 420, ball: { ...tip, z: 0.5 + rng() * 1.1 }, arc: 0.6, poss: side, over: { [shooter]: shotSpot, ...(gk ? { [gk]: { x: tip.x + dir * 0.1, y: tip.y - sg * 1.75, down: true } } : {}) }, ...shot, to: null });
      const out = beside(dir, tip, 2, CY + sg * (8 + rng() * 4));
      b.frame({ d: 420, ball: { ...out, z: 0.4 }, arc: 1.1, poss: null, over: gk ? { [gk]: { x: tip.x + dir * 0.1, y: tip.y - sg * 1.75, down: true } } : {}, caption: "Behind for a corner", banner: { kind: "save", label: "TIPPED WIDE!" }, deflect: true, to: null });
      break;
    }
    case "saved": {
      const saveAt = toWorld(dir, PITCH_L - 1.2, goalY);
      b.frame({ d: 420, ball: { ...saveAt, z: 0.7 }, arc: 0.6, poss: side, over: { [shooter]: shotSpot, ...(gk ? { [gk]: { ...saveAt, down: true } } : {}) }, ...shot, to: gk || null, banner: { kind: "save", label: "SAVED!" } });
      b.hold(700, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk, caption: "Keeper gathers" });
      const outlet = toWorld(odir, 22, rng() < 0.5 ? 12 : 56);
      b.frame({ d: 900, ball: { ...outlet, z: 0 }, arc: 6, poss: opp, kick: gk, flex: true, adapt: true });
      break;
    }
    case "post": {
      const post = toWorld(dir, PITCH_L, goalY > CY ? 37.6 : 30.4);
      b.frame({ d: 380, ball: { ...post, z: 1.1 }, arc: 0.8, poss: side, over: shotOver, ...shot, to: null, banner: { kind: "info", label: "OFF THE POST!" } });
      const rebound = toWorld(dir, 95, goalY > CY ? 40 : 28);
      b.frame({ d: 450, ball: { ...rebound, z: 0 }, arc: 1.5, poss: null, deflect: true, to: null });
      const clear = toWorld(odir, 40, rng() < 0.5 ? 8 : 60);
      b.frame({ d: 900, ball: { ...clear, z: 0 }, arc: 12, poss: opp, caption: "Cleared", flex: true });
      break;
    }
    case "blocked": {
      // The blocker closes the shooter down before he can pull the trigger
      b.frame({
        d: 250,
        ball: { ...blockAt, z: 0.4 },
        poss: side,
        over: { [shooter]: shotSpot, ...(blocker ? { [blocker]: blockAt } : {}) },
        ...shot,
        ready: { ...ready, ...(blocker ? { [blocker]: blockAt } : {}) },
        to: blocker || null,
        caption: "Blocked!",
      });
      const loose = toWorld(odir, clamp(fromWorldX(odir, blockAt.x) + 14, 5, 60), clamp(blockAt.y + (rng() - 0.5) * 20, 6, 62));
      b.frame({ d: 700, ball: { ...loose, z: 0 }, arc: 3, poss: opp, ...(blocker ? { kick: blocker } : { deflect: true }), flex: true });
      break;
    }
    default: {
      // wide → goal kick
      const wideY = goalY > CY ? 40 + rng() * 4 : 28 - rng() * 4;
      const out = beside(dir, shotSpot, 3, wideY);
      b.frame({ d: 520, ball: { ...out, z: 1.2 + rng() * 2 }, arc: 2.2, poss: side, over: shotOver, ...shot, to: null, caption: "Wide" });
      b.hold(400, { poss: null, caption: "Goal kick" });
      buildGoalKick(b, { side: opp, players: { gk } });
    }
  }
}

/**
 * Which flag (top = y≈0). A corner off a parry goes where the keeper pushed
 * it (the engine's side); otherwise from the taker's own flank of the shape,
 * so a left-sided taker is not sent jogging across to the far flag.
 */
export function cornerTop(m, ctx) {
  if (m.fromSave || !m.players?.taker) return m.cornerSide !== "bottom";
  const side = sidePlayers(ctx, m.side);
  const slot = buildSlotTable(side, ctx.formations?.[m.side])[m.players.taker];
  if (!slot || slot.role === "GK" || Math.abs(slot.oy - CY) < 4) return m.cornerSide !== "bottom";
  return slot.oy < CY;
}

function buildCorner(b, m) {
  const side = m.side;
  const opp = other(side);
  const dir = b.ctx.dirs[side];
  const odir = b.ctx.dirs[opp];
  const { rng, ctx } = b;
  const top = cornerTop(m, ctx);
  const flag = toWorld(dir, PITCH_L - 0.4, top ? 0.4 : PITCH_W - 0.4);
  const takerId = m.players?.taker;
  const targetId = m.players?.target;
  const gk = m.players?.gk || gkOf(ctx, opp)?.id;
  cornerLeadIn(b, m, top, [takerId, targetId]);
  // Already out by the flag: the ball is fetched to the quadrant, not conjured there
  const fetch = isOut(b.ball) && gap(b.ball, flag) < 45;

  const over = {}, ready = {};
  if (takerId) over[takerId] = { x: flag.x + dir * 0.8, y: flag.y + (top ? -0.8 : 0.8) };
  const boxSpots = [[93, 31], [95, 38], [97, 34], [91, 36], [94, 28]].map(([ax, y]) => toWorld(dir, ax, y));
  const edgeSpots = [[81, 27], [81, 42]].map(([ax, y]) => toWorld(dir, ax, y));
  // The man it is meant for, the forwards, and a tall defender or two; the full-backs stay with the halfway line
  const attackers = outfieldOf(ctx, side).filter((p) => p.id !== takerId && p.id !== targetId);
  const back = attackers.filter((p) => p.position === "DEF").sort((a, c) => (a.heading || a.heightCm || 0) - (c.heading || c.heightCm || 0)).slice(0, 2).map((p) => p.id);
  const up = attackers.filter((p) => !back.includes(p.id));
  const goes = placeNear(ctx, up, [...boxSpots.slice(targetId ? 1 : 0), ...edgeSpots]);
  if (targetId) goes[targetId] = boxSpots[0];
  const defenders = outfieldOf(ctx, opp);
  const marks = [...boxSpots.map((s) => ({ x: s.x + dir * 1.3, y: s.y + 0.6 })), toWorld(dir, PITCH_L - 0.8, top ? 30.8 : 37.2), toWorld(dir, 86, 30), toWorld(dir, 86, 38)];
  // (one is left up the pitch)
  const stays = defenders.length > 8 ? [...defenders].sort((a, c) => (c.pace || 0) - (a.pace || 0)).find((p) => p.position === "FWD")?.id : null;
  Object.assign(over, goes, placeNear(ctx, defenders.filter((p) => p.id !== stays), marks));
  if (gk) over[gk] = toWorld(dir, PITCH_L - 0.8, CY + (top ? -1 : 1));
  Object.entries(over).forEach(([id, q]) => String(id) !== String(takerId) && (ready[id] = q));

  b.frame({ d: 1400, ball: { ...flag, z: 0 }, arc: fetch ? 0.4 : 2, mode: "set", poss: side, over, caption: "Corner", banner: { kind: "set", label: "CORNER" }, carrier: takerId, ...(fetch ? { place: true } : { spot: true }) });
  b.hold(300, { mode: "set", poss: side, over, caption: "Corner", carrier: takerId });

  const header = toWorld(dir, 96 + rng() * 2, CY + (rng() - 0.5) * 6);
  const crossOver = { ...over };
  const winnerId = m.outcome === "cleared" ? (over[m.players?.defender] ? m.players.defender : null) || defenders.find((p) => over[p.id])?.id : targetId;
  if (winnerId) crossOver[winnerId] = header;
  // Whipped in only once the taker is on the ball; the winner attacks the delivery
  b.frame({ d: 1000, ball: { ...header, z: 2.3 }, arc: 6.5, mode: "set", poss: side, over: crossOver, kick: takerId, to: winnerId || null, setPiece: true, ready, readyR: 2.6, readyMax: 9000 });

  const goalY = CY + (rng() - 0.5) * 5;
  if (m.outcome === "goal") {
    const target = inside(dir, header, 1.1, goalY);
    b.frame({ d: 330, ball: { ...target, z: 1.2 }, arc: 0.4, poss: side, over: { ...crossOver, ...(gk ? { [gk]: { ...toWorld(dir, PITCH_L - 1, goalY + 2.5), down: true } } : {}) }, shot: true, kick: targetId, to: null });
    addCelebration(b, side, dir, targetId, m.scorerName, m.assistName);
  } else if (m.outcome === "saved") {
    const saveAt = toWorld(dir, PITCH_L - 1, goalY);
    b.frame({ d: 340, ball: { ...saveAt, z: 1 }, arc: 0.4, poss: side, over: { ...crossOver, ...(gk ? { [gk]: saveAt } : {}) }, shot: true, kick: targetId, to: gk || null, banner: { kind: "save", label: "SAVED!" } });
    b.hold(600, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk });
    b.frame({ d: 900, ball: { ...toWorld(odir, 25, rng() < 0.5 ? 10 : 58), z: 0 }, arc: 7, poss: opp, kick: gk, flex: true, adapt: true });
  } else if (m.outcome === "wide") {
    const out = beside(dir, header, 3, goalY > CY ? 42 : 26);
    b.frame({ d: 450, ball: { ...out, z: 3 }, arc: 1.4, poss: side, over: crossOver, shot: true, kick: targetId, to: null, caption: "Over the bar" });
    buildGoalKick(b, { side: opp, players: { gk } });
  } else {
    const clear = toWorld(odir, 30 + rng() * 10, 10 + rng() * 48);
    b.frame({ d: 1000, ball: { ...clear, z: 0 }, arc: 11, poss: opp, caption: "Headed clear", kick: winnerId, flex: true });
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
  foulLeadIn(b, m, spot);

  const over = {};
  if (takerId) over[takerId] = { x: spot.x - ux * 2.4, y: spot.y - uy * 2.4 + 0.6 };
  // The nearest four make the wall; the rest mark, on a line with it
  const wallAt = [0, 1, 2, 3].map((i) => ({ x: wallC.x - uy * (i - 1.5) * 0.85, y: wallC.y + ux * (i - 1.5) * 0.85 }));
  const defs = outfieldOf(ctx, opp), wall = placeNear(ctx, defs, wallAt);
  const deep = clamp(m.loc.x + 11, 86, 94), boxA = [[deep, 29], [deep + 0.8, 38], [deep - 1, 33.5]].map(([ax, y]) => toWorld(dir, ax, y));
  Object.assign(over, wall, placeNear(ctx, outfieldOf(ctx, side).filter((p) => p.id !== takerId), boxA));
  Object.assign(over, placeNear(ctx, defs.filter((p) => !wall[p.id]), boxA.map((s) => ({ x: s.x + dir * 1.2, y: s.y + 0.5 }))));
  if (gk) over[gk] = toWorld(dir, PITCH_L - 0.8, CY + (spot.y - CY) * 0.15);

  b.frame({ d: 1500, ball: { ...spot, z: 0 }, arc: 0.5, mode: "set", poss: side, over, caption: "Free kick", banner: { kind: "set", label: "FREE KICK" }, carrier: takerId, spot: true });
  b.hold(400, { mode: "set", poss: side, over, carrier: takerId, wall: true });

  const topCorner = CY + (spot.y < CY ? 2.8 : -2.8);
  // Struck only once the taker has stood over it and the wall and keeper are set
  const { [takerId]: _t, ...wallReady } = over;
  const strike = { kick: takerId, setPiece: true, ready: wallReady, readyR: 1.8, readyMax: 9000, shot: true };
  if (m.outcome === "goal") {
    const target = inside(dir, spot, 1, topCorner);
    b.frame({ d: 750, ball: { ...target, z: 1.8 }, arc: 3.2, mode: "set", poss: side, over: { ...over, ...(gk ? { [gk]: { ...toWorld(dir, PITCH_L - 1, topCorner - (topCorner - CY) * 0.5), down: true } } : {}) }, ...strike, to: null });
    addCelebration(b, side, dir, takerId, m.scorerName, null);
  } else if (m.outcome === "saved") {
    const saveAt = toWorld(dir, PITCH_L - 1, topCorner);
    b.frame({ d: 720, ball: { ...saveAt, z: 1.9 }, arc: 3.2, mode: "set", poss: side, over: { ...over, ...(gk ? { [gk]: { ...saveAt, down: true } } : {}) }, ...strike, to: gk || null, banner: { kind: "save", label: "SAVED!" } });
    b.hold(600, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk });
    b.frame({ d: 900, ball: { ...toWorld(odir, 25, 14), z: 0 }, arc: 6, poss: opp, kick: gk, flex: true, adapt: true });
  } else if (m.outcome === "wall") {
    b.frame({ d: 320, ball: { ...wallC, z: 1.3 }, arc: 0.6, mode: "set", poss: side, over, ...strike, to: null, caption: "Hits the wall" });
    const loose = { x: clamp(wallC.x - dir * 12, 3, PITCH_L - 3), y: clamp(wallC.y + (rng() - 0.5) * 20, 6, 62) };
    b.frame({ d: 700, ball: { ...loose, z: 0 }, arc: 4, poss: opp, deflect: true, flex: true });
  } else {
    const out = beside(dir, spot, 3, spot.y < CY ? 41 : 27);
    b.frame({ d: 720, ball: { ...out, z: 2.4 }, arc: 3, mode: "set", poss: side, over, ...strike, to: null, caption: "Just wide" });
    buildGoalKick(b, { side: opp, players: { gk } });
  }
}

function buildFoul(b, m, quick = false) {
  const side = m.side; // victim side
  const dir = b.ctx.dirs[side];
  const pos = b.ctx.positions || {};
  let victim = m.players?.victim;
  let fouler = m.players?.fouler;
  const dangerous = m.loc.x > 72 && Math.abs(m.loc.y - 34) < 22;
  if ((quick || m.told === false) && !m.card && !dangerous) {
    // Not named in the commentary: it is whoever is on the ball for them, by the nearest opponent
    if (!pos[victim] || gap(pos[victim], b.ball) > 20) victim = nearestTo(b.ctx, outfieldOf(b.ctx, side), b.ball)?.id || victim;
    const vq = pos[victim] || b.ball;
    if (!pos[fouler] || gap(pos[fouler], vq) > 9) fouler = nearestTo(b.ctx, outfieldOf(b.ctx, other(side)), vq)?.id || fouler;
  }
  const vp = victim && pos[victim];
  // Brought down where he is, a stride towards the ball (a dangerous free
  // kick keeps the engine's spot)
  let spot = toWorld(dir, m.loc.x, m.loc.y);
  if (!dangerous && vp) {
    const k = Math.min(1, 8 / Math.max(1, gap(vp, b.ball)));
    spot = { x: clamp(vp.x + (b.ball.x - vp.x) * k + dir * 2, 3, PITCH_L - 3), y: clamp(vp.y + (b.ball.y - vp.y) * k, 3, PITCH_W - 3) };
  }
  const closing = fouler ? { [fouler]: { x: clamp(spot.x + dir * 1.4, 1, PITCH_L - 1), y: spot.y + 0.7 } } : {};
  b.frame({ d: quick ? 650 : 800, ball: { ...spot, z: 0 }, arc: 0.4, poss: side, over: { ...closing, ...(victim ? { [victim]: spot } : {}) }, carrier: victim, ...contact(fouler, victim) });
  const down = { ...spot, down: true };
  const near = { x: spot.x - dir * 1.2, y: spot.y + 0.8 };
  const ref = { x: spot.x - dir * 3, y: spot.y + 3 };
  const over = { ...(victim ? { [victim]: down } : {}), ...(fouler ? { [fouler]: near } : {}) };
  // (worth a card: he went to ground for it)
  const went = fouler && m.card ? { ...over, [fouler]: { ...near, down: true, slide: true } } : over;
  b.hold(quick ? 700 : 1100, { mode: "set", poss: null, over: went, here: true, ref, caption: "Foul", whistle: true });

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
  if (!dangerous) {
    // Taken quickly by the nearest team-mate (not the man on the floor) once he is on the ball
    const sAx = fromWorldX(dir, spot.x);
    const to = toWorld(dir, clamp(sAx + 6, 5, 95), clamp(spot.y + (b.rng() - 0.5) * 18, 5, 63));
    b.frame({ d: 700, ball: { ...to, z: 0 }, arc: 1, poss: side, setPiece: true, flex: true, adapt: true });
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
  if (fromWorldX(dir, b.ball.x) < 55) addPasses(b, side, dir, fromWorldX(dir, b.ball.x) < 35 ? 2 : 1, currentAx(b, dir), 68, { avoid: [victim, taker], runs: victim ? { [victim]: toWorld(dir, 76, 32) } : {} });
  b.frame({ d: 700, ball: { ...entry, z: 0 }, arc: 0.3, poss: side, over: victim ? { [victim]: entry } : {}, carrier: victim });
  const foulSpot = toWorld(dir, 93, 31);
  b.frame({ d: 700, ball: { ...foulSpot, z: 0 }, poss: side, over: { ...(victim ? { [victim]: foulSpot } : {}), ...(fouler ? { [fouler]: { x: foulSpot.x - dir * 0.8, y: foulSpot.y + 1 } } : {}) }, carrier: victim, ...contact(fouler, victim) });
  const spot = toWorld(dir, PITCH_L - 11, CY);
  const ref = toWorld(dir, PITCH_L - 13, CY + 4);
  b.hold(1200, { mode: "set", over: { ...(victim ? { [victim]: { ...foulSpot, down: true } } : {}), ...(fouler ? { [fouler]: { x: foulSpot.x - dir * 0.8, y: foulSpot.y + 1 } } : {}) }, here: true, ref, whistle: true, banner: { kind: "penalty", label: "PENALTY!", sub: `Foul by ${m.foulerName}` } });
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
  // The referee carries the ball to the spot; the taker places it and steps back
  b.frame({ d: 2000, ball: { ...spot, z: 0 }, arc: 0.6, mode: "set", poss: side, over, ref, caption: "Penalty", place: true });
  b.hold(700, { mode: "set", poss: side, over, ref, carrier: taker });
  b.hold(650, { mode: "set", poss: side, over: { ...over, ...(taker ? { [taker]: { x: spot.x - dir * 0.5, y: spot.y + 0.2 } } : {}) }, ref, carrier: taker });

  const diveY = CY + m.dive * 2.8;
  const strike = { kick: taker, setPiece: true, shot: true, ready: gk ? { [gk]: toWorld(dir, PITCH_L - 0.4, CY) } : {} };
  const gkDive = gk ? { [gk]: { ...toWorld(dir, PITCH_L - 0.6, diveY), down: true } } : {};
  if (m.outcome === "goal") {
    const target = toWorld(dir, PITCH_L + 1.2, CY - m.dive * 2.6);
    b.frame({ d: 380, ball: { ...target, z: 0.7 }, arc: 0.5, mode: "set", poss: side, over: { ...over, ...gkDive }, ref, ...strike, to: null });
    addCelebration(b, side, dir, taker, m.scorerName, null, true);
  } else if (m.outcome === "saved") {
    const saveAt = toWorld(dir, PITCH_L - 0.6, diveY);
    b.frame({ d: 380, ball: { ...saveAt, z: 0.6 }, arc: 0.4, mode: "set", poss: side, over: { ...over, ...gkDive }, ref, ...strike, to: gk || null, banner: { kind: "save", label: "PENALTY SAVED!" } });
    b.hold(800, { poss: opp, over: gk ? { [gk]: saveAt } : {}, carrier: gk });
    b.frame({ d: 900, ball: { ...toWorld(odir, 25, 50), z: 0 }, arc: 6, poss: opp, kick: gk, flex: true, adapt: true });
  } else {
    const out = toWorld(dir, PITCH_L + 3, CY - m.dive * 5.5);
    b.frame({ d: 420, ball: { ...out, z: 3.4 }, arc: 1.8, mode: "set", poss: side, over: { ...over, ...gkDive }, ref, ...strike, to: null, banner: { kind: "info", label: "MISSED!" } });
    buildGoalKick(b, { side: opp, players: { gk } });
  }
}

function buildOffside(b, m) {
  const side = m.side;
  const dir = b.ctx.dirs[side];
  const runner = m.players?.runner;
  const rp = runner && b.ctx.positions?.[runner];
  // He is caught a stride beyond the last man, on his side of the pitch
  const run = rp
    ? toWorld(dir, clamp(fromWorldX(dir, rp.x) + 16, 76, 90), clamp(rp.y + (b.rng() - 0.5) * 10, 12, 56))
    : toWorld(dir, 86, 25 + b.rng() * 18);
  const runFar = rp ? gap(rp, run) : 20;
  addPasses(b, side, dir, clamp(Math.ceil(runFar / 7 / 0.85) - 1, 1, 2), currentAx(b, dir), 62, { avoid: [runner], runs: runner ? { [runner]: toWorld(dir, fromWorldX(dir, run.x) - 6, run.y) } : {} });
  // He goes too soon: over the line before the ball is played (playback places him against the last man as he is then)
  b.frame({ d: 900, ball: { ...run, z: 0 }, arc: 2.5, poss: side, over: runner ? { [runner]: run } : {}, carrier: runner, ...(runner ? { to: runner, early: runner } : {}) });
  b.hold(900, { mode: "set", poss: null, here: true, over: runner ? { [runner]: run } : {}, banner: { kind: "info", label: "OFFSIDE" }, flag: { x: run.x, y: PITCH_W + 1 }, whistle: true });
  const odir = b.ctx.dirs[other(side)];
  // Free kick to the defenders, taken where the offence was once one of them is on it
  b.frame({ d: 900, ball: { ...toWorld(odir, 30, 20 + b.rng() * 28), z: 0 }, arc: 8, poss: other(side), setPiece: true, flex: true, adapt: true });
}

function buildInjury(b, m) {
  const victim = m.players?.victim;
  const pos = (victim && b.ctx.positions?.[victim]) || { x: b.ball.x, y: b.ball.y };
  const down = { x: pos.x, y: pos.y, down: true };
  // Played to him, a challenge, and he stays down
  const side = m.side, by = victim && side ? nearestTo(b.ctx, outfieldOf(b.ctx, other(side)), pos)?.id : null;
  if (by) b.frame({ d: 700, ball: { x: pos.x, y: pos.y, z: 0 }, arc: 0.4, poss: side, to: victim, over: { [victim]: { x: pos.x, y: pos.y }, [by]: { x: pos.x + 1, y: pos.y + 0.6 } }, carrier: victim, ...contact(by, victim) });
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
  b.hold(1900, {
    mode: "walkoff",
    poss: null,
    over,
    spawn: inId ? { [inId]: { x: CX + 1.5, y: PITCH_W + 2 } } : null,
    sub: { side: m.side, inName: m.inName, outName: m.outName, reason: m.reason },
    caption: "Substitution",
  });
  b.hold(800, { mode: "play", poss: null, hide: outId ? [outId] : [], sub: { side: m.side, inName: m.inName, outName: m.outName, reason: m.reason } });
}

function buildBreak(b, m) {
  const label = { halftime: "HALF TIME", extratime: "EXTRA TIME" }[m.kind] || "FULL TIME";
  b.hold(1400, { mode: "set", poss: null, whistle: true, banner: { kind: "whistle", label } });
  const over = {};
  [...sidePlayers(b.ctx, "home"), ...sidePlayers(b.ctx, "away")].forEach((p, i) => {
    over[p.id] = { x: CX + ((i % 6) - 2.5) * 1.6, y: PITCH_W + 2 + (i % 3) };
  });
  b.hold(3200, { mode: "walkoff", over, poss: null, banner: { kind: "whistle", label } });
}

/** Half time in extra time: straight round to the other end. */
function buildChangeEnds(b) {
  b.hold(1500, { mode: "set", poss: null, whistle: true, banner: { kind: "whistle", label: "CHANGE ENDS" } });
}

// ── Penalty shootout ─────────────────────────────────────────────────────────
// Taken at the right-hand goal (x = PITCH_L). Everyone but the man stepping up
// and the keepers stands arm in arm along the halfway line (home one half of
// it, away the other); the keeper facing the kick is on his line, the other
// waits beside the net and the two swap after every kick.
export const SHOOTOUT_SPOT = { x: PITCH_L - 11, y: CY };
export const SHOOTOUT_GOAL = { x: PITCH_L - 0.4, y: CY };
export const SHOOTOUT_WAIT = { x: PITCH_L - 1.2, y: CY - 10.5 }; // beside the net, by the six-yard box
const SHOOTOUT_REF = { x: PITCH_L - 15, y: CY + 7 };
const TUNNEL = (i) => ({ x: CX + ((i % 6) - 2.5) * 1.6, y: PITCH_W + 2 + (i % 3) });

/** Halfway-line places: { pid: {x, y} } for every outfielder and anyone not keeping goal. */
export function shootoutLine(ctx, gks = {}) {
  const out = {};
  const keepers = new Set([gks.home, gks.away].filter((x) => x != null).map(String));
  ["home", "away"].forEach((side) => {
    const sgn = side === "home" ? -1 : 1;
    sidePlayers(ctx, side)
      .filter((p) => !keepers.has(String(p.id)))
      .forEach((p, i) => {
        out[p.id] = { x: CX + (i % 2 ? 0.35 : -0.35), y: clamp(CY + sgn * (1.3 + i * 1.25), 2, PITCH_W - 2) };
      });
  });
  return out;
}

/** Keepers for the kick about to be taken by `side`: the other side's keeper in goal, his own beside the net. */
function keeperSpots(gks, side) {
  const over = {};
  const facing = gks?.[other(side)];
  const waiting = gks?.[side];
  if (facing != null) over[facing] = { ...SHOOTOUT_GOAL };
  if (waiting != null) over[waiting] = { ...SHOOTOUT_WAIT };
  return over;
}

/** The players walk back out of the tunnel and line up; the first keeper goes in goal. */
function buildShootoutStart(b, m) {
  const { ctx } = b;
  const everyone = [...sidePlayers(ctx, "home"), ...sidePlayers(ctx, "away")];
  const tunnel = {};
  everyone.forEach((p, i) => (tunnel[p.id] = TUNNEL(i)));
  const firstName = m.first === "away" ? ctx.names?.away : ctx.names?.home;
  const banner = { kind: "penalty", label: "PENALTIES", sub: firstName ? `${firstName} kick first` : "Level at full time", sub2: "Penalty shootout" };
  // Into the tunnel for the break…
  b.hold(1700, { mode: "walkoff", poss: null, over: tunnel, whistle: true, banner, cue: { pens: "start" } });
  // …and back out: everyone to the halfway line, the keepers to the goal
  const line = { ...shootoutLine(ctx, m.gks), ...keeperSpots(m.gks, m.first || "home") };
  b.frame({ d: 4200, ball: { ...SHOOTOUT_SPOT, z: 0 }, arc: 0.4, place: true, mode: "shootout", poss: null, over: line, ref: SHOOTOUT_REF, caption: "Penalty shootout" });
  b.hold(700, { mode: "shootout", poss: null, over: line, ref: SHOOTOUT_REF });
}

/**
 * One kick: the last taker walks back to the halfway line while the next one
 * comes up; the keeper who just faced a kick steps beside the net and the
 * other comes in. Then the strike: scored, saved or missed.
 */
function buildShootoutKick(b, m) {
  const { ctx } = b;
  const side = m.side;
  const taker = m.players?.taker;
  const gk = m.players?.gk;
  const base = { ...shootoutLine(ctx, m.gks), ...keeperSpots(m.gks, side) };
  const spot = SHOOTOUT_SPOT;
  const walkUp = { ...base, ...(taker ? { [taker]: { x: spot.x - 2.4, y: spot.y + 0.9 } } : {}) };
  const pens = { n: m.n, side, name: m.takerName };
  // Next man up (the ball goes back on the spot)
  b.frame({ d: 2600, ball: { ...spot, z: 0 }, arc: 0.3, place: true, mode: "shootout", poss: null, over: walkUp, ref: SHOOTOUT_REF, carrier: taker, cue: { pens: "up", ...pens } });
  b.hold(600, { mode: "set", poss: side, over: walkUp, ref: SHOOTOUT_REF, carrier: taker });
  const ready = { ...walkUp, ...(taker ? { [taker]: { x: spot.x - 0.5, y: spot.y + 0.2 } } : {}) };
  b.hold(500, { mode: "set", poss: side, over: ready, ref: SHOOTOUT_REF, carrier: taker });

  const dive = m.dive || 1;
  const diveY = CY + dive * 2.8;
  const strike = { kick: taker, setPiece: true, shot: true, ready: gk ? { [gk]: { ...SHOOTOUT_GOAL } } : {} };
  const gkDive = gk ? { [gk]: { x: PITCH_L - 0.6, y: diveY, down: true } } : {};
  const after = { ...ready, ...(taker ? { [taker]: { x: spot.x - 3, y: spot.y + (dive > 0 ? -2 : 2) } } : {}) };
  const reveal = { pens: "kick", ...pens, scored: !!m.scored, saved: !!m.saved, score: m.score };
  if (m.scored) {
    // Sent the other way: the keeper dives one side, the ball goes in the other
    const target = { x: PITCH_L + 1.2, y: CY - dive * 2.6, z: 0.7 };
    b.frame({ d: 380, ball: target, arc: 0.5, mode: "set", poss: side, over: { ...ready, ...gkDive }, ref: SHOOTOUT_REF, ...strike, to: null });
    b.hold(1500, { mode: "shootout", poss: null, over: { ...after, ...gkDive }, ref: SHOOTOUT_REF, flash: true, banner: { kind: "goal", label: "SCORED!", sub: m.takerName, sub2: `${m.score.home} - ${m.score.away}` }, cue: reveal });
  } else if (m.saved) {
    const saveAt = { x: PITCH_L - 0.6, y: diveY, z: 0.6 };
    b.frame({ d: 380, ball: saveAt, arc: 0.4, mode: "set", poss: side, over: { ...ready, ...gkDive }, ref: SHOOTOUT_REF, ...strike, to: gk || null });
    b.hold(1500, { mode: "shootout", poss: null, over: { ...after, ...(gk ? { [gk]: { x: PITCH_L - 2.5, y: CY } } : {}) }, ref: SHOOTOUT_REF, carrier: gk, banner: { kind: "save", label: "SAVED!", sub: m.gkName, sub2: `${m.score.home} - ${m.score.away}` }, cue: reveal });
  } else {
    const out = { x: PITCH_L + 3, y: CY - dive * 5.5, z: 3.4 };
    b.frame({ d: 420, ball: out, arc: 1.8, mode: "set", poss: side, over: { ...ready, ...gkDive }, ref: SHOOTOUT_REF, ...strike, to: null });
    b.hold(1500, { mode: "shootout", poss: null, over: { ...after, ...(taker ? { [taker]: { x: spot.x - 2, y: spot.y, down: true } } : {}) }, ref: SHOOTOUT_REF, banner: { kind: "info", label: "MISSED!", sub: m.takerName, sub2: `${m.score.home} - ${m.score.away}` }, cue: reveal });
  }
}

/** The whole winning side races to a corner and celebrates together; the losers sink to the turf. */
function buildShootoutEnd(b, m) {
  const { ctx } = b;
  const win = m.side;
  const lose = other(win);
  const flag = { x: PITCH_L - 3.5, y: PITCH_W - 3.5 };
  const line = shootoutLine(ctx, m.gks);
  const pile = (r0, spin) => {
    const over = {};
    sidePlayers(ctx, win).forEach((p, i) => {
      const ring = i < 4 ? 0 : i < 11 ? 1 : 2;
      const k = ring === 0 ? 4 : ring === 1 ? 7 : 9;
      const ang = ((i % k) / k) * Math.PI * 2 + spin + ring * 0.5;
      const r = r0 + ring * 1.5;
      over[p.id] = { x: clamp(flag.x - Math.cos(ang) * r - 2, 1, PITCH_L - 1), y: clamp(flag.y - Math.abs(Math.sin(ang)) * r - 1, 1, PITCH_W - 1) };
    });
    sidePlayers(ctx, lose).forEach((p, i) => {
      const at = line[p.id] || (String(p.id) === String(m.gks?.[lose]) ? { x: PITCH_L - 3, y: CY + 2 } : { x: CX, y: CY });
      over[p.id] = { ...at, down: i % 3 === 0 };
    });
    return over;
  };
  const score = m.score || { home: 0, away: 0 };
  const hi = Math.max(score.home, score.away);
  const lo = Math.min(score.home, score.away);
  const banner = { kind: "goal", label: `${(m.winnerName || "").toUpperCase()} WIN!`, sub: `${hi}-${lo} on penalties` };
  b.hold(700, { mode: "celebrate", poss: null, over: pile(1.6, 0), flash: true, whistle: true, banner, cue: { pens: "end", side: win } });
  b.hold(4200, { mode: "celebrate", poss: null, over: pile(1.6, 0), banner });
  b.hold(1100, { mode: "celebrate", poss: null, over: pile(2.2, 0.6), banner });
  b.hold(1100, { mode: "celebrate", poss: null, over: pile(1.4, 1.2), banner });
  b.hold(1400, { mode: "celebrate", poss: null, over: pile(2, 1.8), banner });
}

/** Moments of a shootout (engine/liveMatchEngine runShootout). */
export const SHOOTOUT_KINDS = new Set(["shootout_start", "shootout_kick", "shootout_end"]);

// ── Entry point ──────────────────────────────────────────────────────────────
const IMPORTANT = new Set([
  "shootout_start",
  "shootout_kick",
  "shootout_end",
  "kickoff",
  "attack",
  "corner",
  "free_kick",
  "penalty",
  "substitution",
  "injury",
  "halftime",
  "extratime",
  "etbreak",
  "fulltime",
  "offside",
]);

export function isImportant(moment) {
  if (IMPORTANT.has(moment.kind)) return true;
  if (moment.kind === "foul" && moment.card) return true;
  return false;
}

const DANGER = new Set(["goal", "saved", "parried", "post"]);

// ── Highlight modes ──────────────────────────────────────────────────────────
/**
 * The live match has two modes:
 *   "full" — the whole match: every minute played on the pitch, in full;
 *   "key"  — only the key moments (see isKeyMoment) play on the pitch; the
 *            minutes between them fast-forward (FAST_FORWARD_X) behind a
 *            simplified view, dropping back to the chosen speed for a short
 *            lead-in before each one (keyModeAction).
 * The old third level ("extended", shown as "Ext") looked the same as Full
 * once every minute was played on the pitch; it (and anything unknown) now
 * reads as Full.
 */
export const HIGHLIGHT_MODES = ["full", "key"];
export const DEFAULT_HIGHLIGHT_MODE = "full";
export const HIGHLIGHT_LABEL = { full: "Full", key: "Key" };

export function normalizeHighlightMode(mode) {
  const v = typeof mode === "string" ? mode.trim().toLowerCase() : "";
  if (v === "key" || v === "keys" || v === "key moments") return "key";
  return DEFAULT_HIGHLIGHT_MODE; // "full", the old "extended" / "ext", junk
}

export function nextHighlightMode(mode) {
  return normalizeHighlightMode(mode) === "key" ? "full" : "key";
}

/**
 * A key moment: a goal, a save, the woodwork, a penalty or a red card. These
 * always play on the pitch; everything else is fast-forwarded in Key mode.
 */
export function isKeyMoment(moment) {
  if (!moment) return false;
  switch (moment.kind) {
    case "penalty":
    case "shootout_start":
    case "shootout_kick":
    case "shootout_end":
      return true;
    case "attack":
    case "corner":
    case "free_kick":
      return DANGER.has(moment.outcome);
    case "foul":
      return moment.card === "red" || moment.card === "second_yellow";
    default:
      return false;
  }
}

/** The whistles: always shown, so the pitch is set up for each half and the breaks are seen. */
const WHISTLES = new Set(["kickoff", "halftime", "extratime", "etbreak", "fulltime"]);

/** Should this moment play in full at this highlight mode? */
export function shouldShowMoment(moment, level) {
  if (!moment) return false;
  if (normalizeHighlightMode(level) === "full") return true;
  return WHISTLES.has(moment.kind) || isKeyMoment(moment);
}

/**
 * Key mode, moment by moment: "show" (played on the pitch in full), "lead"
 * (the moment just before one that is shown — played briefly at the chosen
 * speed so the build-up is visible as the pitch comes back) or "ff"
 * (fast-forwarded behind the simplified view). `next` is the moment queued
 * after this one (null if not known yet).
 */
export function keyModeAction(moment, next) {
  if (shouldShowMoment(moment, "key")) return "show";
  if (next && shouldShowMoment(next, "key")) return "lead";
  return "ff";
}

/** keyModeAction over a whole list of moments (tests, previews). */
export function keyModePlan(moments) {
  return moments.map((m, i) => keyModeAction(m, moments[i + 1] || null));
}

/** Fast-forward runs this many times quicker than Full at 1x. */
export const FAST_FORWARD_X = 16;
/**
 * Wall time of a typical moment in Full mode at 1x (pitch time incl. set-up,
 * ÷ PLAYBACK_PACE): a fast-forwarded moment takes 1/FAST_FORWARD_X of it, so
 * the simplified view's clock ticks about three minutes a second.
 */
export const FULL_MOMENT_MS = 5200;
export function fastForwardMs(moment) {
  // A stoppage (a foul the highlights skip) or a sub takes a beat less
  const w = moment && (moment.kind === "foul" || moment.kind === "substitution" || moment.kind === "injury") ? 0.6 : 1;
  return Math.round((FULL_MOMENT_MS * w) / FAST_FORWARD_X);
}

/**
 * Where the ball is for a fast-forwarded moment, for the simplified view:
 * { side, ax } — the side on the ball and how far up the pitch it is, in
 * metres from that side's own goal (0…105). Null for a dead ball.
 */
export function ballZoneFor(moment) {
  if (!moment || !moment.side) return null;
  const side = moment.side;
  switch (moment.kind) {
    case "attack":
    case "penalty":
    case "corner":
      return { side, ax: 90 };
    case "free_kick":
      return { side, ax: clamp(moment.loc?.x ?? 75, 20, 95) };
    case "offside":
      return { side, ax: 80 };
    case "goal_kick":
      return { side, ax: 12 };
    case "throw_in":
      return { side, ax: clamp(moment.loc?.x ?? 52, 10, 95) };
    case "buildup":
      return { side, ax: clamp(30 + (moment.depth ?? 0.5) * 55, 25, 85) };
    case "turnover":
      return { side: other(side), ax: 45 };
    case "foul":
      return { side, ax: clamp(moment.loc?.x ?? 55, 10, 95) };
    case "kickoff":
      return { side, ax: CX };
    default:
      return { side, ax: CX };
  }
}

// ── Moments not shown in full ────────────────────────────────────────────────
// Each minute the highlight level skips is still played on the pitch, briefly,
// as what it was: the side on the ball keeping it moving (forward if there is
// room, recycled if they are already high up), a turnover with the other side
// stepping in to win it, a foul with its quick free kick. ~1–3 s each, so the
// clock, the commentary and the momentum bar only move with football on screen.
function flowFor(b, m) {
  const side = m.side && b.ctx.dirs[m.side] ? m.side : null;
  if (!side) {
    b.hold(500, { poss: null });
    return;
  }
  const dir = b.ctx.dirs[side];
  // A foul the commentary reports is shown (briefly); one it does not is just
  // a stoppage the highlights skip, so play simply carries on
  if (m.kind === "foul" && !m.card && m.told !== false) {
    buildFoul(b, m, true);
    return;
  }
  if (m.kind === "turnover") {
    addPasses(b, side, dir, 1, currentAx(b, dir), currentAx(b, dir) + 8, { quick: true });
    const opp = other(side);
    const odir = b.ctx.dirs[opp];
    const pick = passTarget(b, opp, odir, clamp(fromWorldX(odir, b.ball.x) + 12, 20, 72));
    const spot = pick ? pick.spot : toWorld(odir, clamp(fromWorldX(odir, b.ball.x) + 12, 20, 72), b.ball.y);
    // Won back, and played on
    b.run(opp, odir, 4, { steal: true, by: m.players?.winner });
    b.frame({ d: 750, ball: { ...spot, z: 0 }, arc: 0.4, poss: opp, over: pick ? { [pick.p.id]: spot } : {}, carrier: pick?.p.id, flex: true, adapt: true });
    return;
  }
  const ax = fromWorldX(dir, b.ball.x);
  const deep = m.kind === "attack" || m.kind === "corner" || m.kind === "free_kick" || m.kind === "offside";
  const n = deep ? 2 : 1;
  const to = deep ? 78 : ax > 72 ? clamp(ax - 16, 35, 66) : clamp(ax + 10 + (m.depth || 0.4) * 12, 25, 80);
  addPasses(b, side, dir, n, currentAx(b, dir), to, { quick: true });
}

export function buildFlowScript(moments, ctx) {
  const list = (Array.isArray(moments) ? moments : [moments]).filter(Boolean);
  const b = new ScriptBuilder(ctx, list[0] || {});
  for (const m of list) flowFor(b, m);
  if (!b.frames.length) b.hold(500, { poss: null });
  const duration = b.frames.reduce((s, f) => s + f.d, 0);
  return b.done({ kind: "flow", duration, important: false, covers: list.map((m) => m.kind) });
}

/**
 * If the next moment (same minute — ctx.next) is a corner or a free kick,
 * its taker starts walking over while this one is still being played.
 */
function handoffFor(m, ctx) {
  const nx = ctx.next;
  if (!nx || !m || nx.minute !== m.minute || nx.period !== m.period) return null;
  const taker = nx.players?.taker;
  const dir = ctx.dirs?.[nx.side];
  if (!taker || !dir) return null;
  if (nx.kind === "corner") return { [taker]: toWorld(dir, PITCH_L - 5, cornerTop(nx, ctx) ? 5 : PITCH_W - 5) };
  if (nx.kind === "free_kick" && nx.loc) return { [taker]: toWorld(dir, clamp(nx.loc.x - 4, 2, 100), nx.loc.y) };
  return null;
}

/**
 * The script MatchDayScreen plays for a moment at a highlight level.
 * ctx.next (optional) is the moment queued after it.
 */
export function scriptForMoment(moment, level, ctx) {
  const script = shouldShowMoment(moment, level) ? buildScript(moment, ctx) : buildFlowScript([moment], ctx);
  const handoff = handoffFor(moment, ctx);
  if (handoff) script.handoff = handoff;
  return script;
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
    case "etbreak":
      buildChangeEnds(b);
      break;
    case "halftime":
    case "extratime":
    case "fulltime":
      buildBreak(b, moment);
      break;
    case "shootout_start":
      buildShootoutStart(b, moment);
      break;
    case "shootout_kick":
      buildShootoutKick(b, moment);
      break;
    case "shootout_end":
      buildShootoutEnd(b, moment);
      break;
    default:
      b.hold(400);
  }
  const duration = b.frames.reduce((s, f) => s + f.d, 0);
  return b.done({ kind: moment.kind, duration, important: isImportant(moment) });
}
