/**
 * playback.js — plays a choreographer script on the pitch, frame by frame.
 *
 * This is the motion model behind MatchPitch (the component only renders what
 * this module computes), kept free of React so it can be stepped headlessly.
 *
 * The rule that keeps ball and players together: the ball never moves on its
 * own. Every frame that moves it is a touch by somebody:
 *
 *   gate  — the kicker (the frame's `kick`, else whoever has the ball, else
 *           the nearest player of the side in possession) runs to the ball.
 *           The clock is held until he is on it. Set pieces (`setPiece`) also
 *           need him to have stood over the ball for a moment first, and
 *           `ready: {id: pos}` players (wall, keeper, blocker…) to be set.
 *   run   — the ball travels. A frame meant for a receiver (`to`, a scripted
 *           runner, or the best-placed team-mate) lasts at least as long as
 *           that receiver needs to reach the spot, and he runs onto it.
 *   meet  — a foul needs two: the man on the ball keeps it until the one who
 *           is to bring him down has got to him (`meet`).
 *   wait  — if the receiver is still short when the ball stops, the ball sits
 *           until he arrives; only then does possession change hands.
 *
 * Whoever has the ball keeps it at his feet: it goes where he goes, a touch
 * ahead of him when he runs (atFeet). Frames with `carry` are played by the
 * man on the ball running with it — to the frame's spot, or `run: { ahead,
 * drift }` metres from wherever he got it — weaving a little, and with
 * `takeOn` going past the defender who comes out to him (runWithBall).
 * A struck ball leaves the boot at its quickest and slows down on the grass.
 *
 * Frames that move the ball without a kick: `place` (the referee carries it
 * to the spot), `deflect` (off the post / a parry). Kick-off and the first
 * frame of a set piece put the ball on its spot directly, as before.
 *
 * Nobody stands still waiting for the gate: off the ball every player keeps
 * moving with a purpose (see liveTarget — runs in behind, full-backs
 * overlapping, midfielders showing for it, the nearest men pressing, the
 * block sliding with the ball), and whoever will take the next set piece in
 * the script sets off for the spot frames in advance (lookahead), so the
 * gate rarely has to hold the clock for long. Between scripts idleStep keeps
 * the same off-ball movement going around the man on the ball.
 *
 * Conditions: ctx.pace (utils/matchConditions effects.move, < 1 in snow, heavy
 * rain and heat) slows the off-ball running — the pressing and the jogging
 * back into shape. Scripted runs keep their timing (the script is built for
 * them), so the play itself is never held up.
 *
 * Frames with a `scene` (engine/scenes.js: the walk out, a celebration, the
 * trophy) are not football: everyone goes where the scene has them, and what
 * it says of the moment is left in stageRef for whoever draws it.
 *
 * State lives in ref-like boxes ({ current }) so MatchPitch can share them
 * with its renderer; tests use plain boxes (see createPitchRefs).
 */
import { PITCH_L, PITCH_W, buildSlotTable, simShape } from "./choreographer";
import { PLAYBACK_PACE, sceneAt } from "./scenes";

/**
 * Pitch time runs this much faster than the clock on the wall at the 1x
 * setting (MatchPitch multiplies by it). Motion is modelled at real speeds —
 * 8.4 m/s sprints, 28 m/s passes — and played a little quick, as broadcast
 * highlights are, so a match at the default highlight level fits in a few
 * minutes without players or the ball moving at impossible speeds.
 */
export { PLAYBACK_PACE };
export const KICK_R = 0.9; // the kicker's feet must be this close to the ball
export const RECV_R = 1.2; // a receiver controls the ball within this
const NEAR_R = 3.2; // "standing over the ball" for set-piece set-up
const SPRINT = 8.4; // m/s, top speed of a scripted run
const PLAN_SPEED = 7.2; // m/s, what a pass is timed against
const DIVE = 11.5; // m/s, a keeper's dive / a sliding block
const DRIBBLE = 6.9; // m/s, running with the ball
const BALL_PACE = 21; // m/s, the fastest a pass travels on average
const SHOT_PACE = 31; // m/s, … and a shot
const TOUCH_MS = 560; // between two touches of a man running with the ball
const CARRY_MAX_MS = 4500;
const SETTLE_MS = 380; // a set piece's taker stands over the ball this long
const QUICK_SETTLE_MS = 180; // …a quick free kick / restart in open play
const GATE_MAX_MS = 16000;
const READY_MAX_MS = 5000;
const WAIT_MAX_MS = 9000;
const KICKOFF_MAX_MS = 9000;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TAU = Math.PI * 2;
const CX = PITCH_L / 2;
const CY = PITCH_W / 2;
// MatchPitch builds its own state object; boxes added since are created lazily
const boxOf = (S, k, v) => S[k] || (S[k] = { current: v });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** How far a struck ball has got after `u` of its time: quick off the boot, slowed by the grass (`k`) or barely by the air. */
const flight = (u, k) => u * (1 + k * (1 - u));

/** Fresh state boxes for headless use (MatchPitch passes its own useRefs). */
export function createPitchRefs() {
  const box = (v) => ({ current: v });
  return {
    posRef: box({}),
    ballRef: box({ x: PITCH_L / 2, y: PITCH_W / 2, z: 0 }),
    refPos: box({ x: PITCH_L / 2 - 6, y: PITCH_W / 2 + 8 }),
    ctxRef: box(null),
    slotsRef: box({ home: {}, away: {} }),
    playRef: box(null),
    ovRef: box({ banner: null, caption: null, card: null, sub: null, flash: 0, carrier: null, medic: null, flag: null }),
    hiddenRef: box(new Set()),
    ghostRef: box([]),
    holderRef: box(null),
    anchorRef: box({ x: PITCH_L / 2, y: PITCH_W / 2 }),
    onGoalRef: box(null),
    onCueRef: box(null), // frame `cue`s for the screen (the shootout scoreboard)
    logRef: box(null), // set to [] to record every touch (tests)
    clockRef: box(0), // ms of pitch time, drives the off-ball movement
    stageRef: box(null), // what scenes.js says of this moment, while a scene is on
    idleRef: box(true), // false after the teams have walked off (HT / FT)
  };
}

export function rebuildSlots(S, ctx) {
  S.slotsRef.current = {
    home: buildSlotTable(ctx.onPitch.home, ctx.formations?.home),
    away: buildSlotTable(ctx.onPitch.away, ctx.formations?.away),
  };
}

export function targetFor(S, pid, side, frame, anchor, plan) {
  if (plan && plan.over[pid]) return plan.over[pid];
  if (frame.over && frame.over[pid]) return frame.over[pid];
  const ctx = S.ctxRef.current;
  const slot = S.slotsRef.current[side]?.[pid];
  if (!slot || !ctx) return S.posRef.current[pid] || { x: PITCH_L / 2, y: PITCH_W / 2 };
  return simShape(slot, ctx.dirs[side], anchor || frame.ball, frame.poss === side, frame.mode === "kickoff" ? "kickoff" : "play");
}

export function placeAll(S, frame) {
  const ctx = S.ctxRef.current;
  if (!ctx) return;
  for (const side of ["home", "away"]) {
    for (const p of ctx.onPitch[side]) {
      const t = targetFor(S, p.id, side, frame);
      S.posRef.current[p.id] = { x: t.x, y: t.y, down: false };
    }
  }
}

export function resetPitch(S, ctx) {
  S.ctxRef.current = ctx;
  rebuildSlots(S, ctx);
  S.ballRef.current = { x: PITCH_L / 2, y: PITCH_W / 2, z: 0 };
  S.holderRef.current = null;
  S.anchorRef.current = { x: PITCH_L / 2, y: PITCH_W / 2 };
  boxOf(S, "idleRef", true).current = true;
  boxOf(S, "stageRef", null).current = null;
  placeAll(S, { ball: S.ballRef.current, mode: "kickoff", poss: "home", over: {} });
}

/**
 * Back from a fast-forward (Key mode): the pitch was hidden while minutes
 * went by, so rather than have everyone sprint back from where they were,
 * the teams are put straight into their shape around the ball, `side` on it
 * at `ax` metres from its own goal (attack-normalised), ready for the
 * lead-in. Nothing is changed while a script is still playing.
 */
export function resumePitch(S, ctx, { side = null, ax = 45 } = {}) {
  if (S.playRef.current) return false;
  S.ctxRef.current = ctx;
  rebuildSlots(S, ctx);
  const dir = (side && ctx.dirs?.[side]) || 1;
  const x = dir > 0 ? ax : PITCH_L - ax;
  const ball = { x: clamp(x, 8, PITCH_L - 8), y: PITCH_W / 2, z: 0 };
  S.ballRef.current = ball;
  S.anchorRef.current = { x: ball.x, y: ball.y };
  S.holderRef.current = null;
  S.hiddenRef.current = new Set();
  S.ghostRef.current = [];
  boxOf(S, "idleRef", true).current = true;
  placeAll(S, { ball, mode: "play", poss: side, over: {} });
  // The man nearest the ball (of the side on it) has it at his feet
  if (side) {
    let best = null;
    for (const p of ctx.onPitch[side] || []) {
      const q = S.posRef.current[p.id];
      if (q && (!best || dist(q, ball) < dist(S.posRef.current[best], ball))) best = p.id;
    }
    if (best) {
      S.posRef.current[best] = { x: ball.x, y: ball.y, down: false };
      S.holderRef.current = best;
    }
  }
  return true;
}

const NO_IDLE = new Set(["trophy", "halftime", "extratime", "etbreak", "fulltime", "shootout_start", "shootout_kick", "shootout_end"]);

/** Begin a script; `resolve` is called when it has finished playing. */
export function startScript(S, script, ctx, resolve) {
  S.ctxRef.current = ctx;
  rebuildSlots(S, ctx);
  S.ghostRef.current = script.ghosts || [];
  S.hiddenRef.current = new Set();
  for (const side of ["home", "away"]) {
    for (const p of ctx.onPitch[side]) {
      if (!S.posRef.current[p.id]) S.posRef.current[p.id] = { x: PITCH_L / 2 + 1.5, y: PITCH_W + 2, down: false };
    }
  }
  if (!script.frames || !script.frames.length) {
    S.playRef.current = null;
    if (resolve) resolve();
    return;
  }
  // After the teams walk off, and all through a shootout, nobody drifts back into shape between scripts
  boxOf(S, "idleRef", true).current = !NO_IDLE.has(script.kind);
  S.playRef.current = {
    script,
    idx: -1,
    pre: {},
    preKick: null,
    phase: "enter",
    t: 0,
    dur: 0,
    clock: 0,
    segBall: { ...S.ballRef.current },
    plan: { over: {} },
    near: { id: null, ms: 0 },
    resolve,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function sideOf(ctx, pid) {
  const k = String(pid);
  if (ctx.onPitch.home.some((p) => String(p.id) === k)) return "home";
  if (ctx.onPitch.away.some((p) => String(p.id) === k)) return "away";
  return null;
}

function usable(S, f, pid) {
  if (!pid || S.hiddenRef.current.has(pid)) return false;
  if (f?.hide && f.hide.includes(pid)) return false;
  const ctx = S.ctxRef.current;
  return !!(ctx && sideOf(ctx, pid));
}

function isDown(S, f, pid) {
  return !!(S.posRef.current[pid]?.down || f?.over?.[pid]?.down);
}

const upField = (dir, x) => (dir > 0 ? x : PITCH_L - x);
/** How far up the pitch a man of `side` may be without being offside: the last opponent but one, the ball or halfway (metres from his own goal). */
export function onsideLine(S, side) {
  const ctx = S.ctxRef.current, dir = ctx?.dirs?.[side] || 1;
  let a = 0, b = 0;
  for (const p of ctx?.onPitch?.[side === "home" ? "away" : "home"] || []) {
    const q = !S.hiddenRef.current.has(p.id) && S.posRef.current[p.id];
    if (!q) continue;
    const ax = upField(dir, q.x);
    if (ax > a) [a, b] = [ax, a];
    else if (ax > b) b = ax;
  }
  return Math.max(b, upField(dir, S.ballRef.current.x), PITCH_L / 2);
}
/** Metres `pid` is beyond that line (0 when he's onside). */
function beyondLine(S, pid) {
  const ctx = S.ctxRef.current, side = ctx && sideOf(ctx, pid), q = S.posRef.current[pid];
  return side && q ? Math.max(0, upField(ctx.dirs[side], q.x) - onsideLine(S, side)) : 0;
}

/**
 * How the other side (`by`) could win it from `h`: a pass he might well play, to a
 * team-mate, that one of them is close enough to the line of to get to first.
 * Null when there is none: then he has to be tackled.
 */
function findCut(S, f, h, by, prefer) {
  const ctx = S.ctxRef.current, mine = sideOf(ctx, h), dir = ctx.dirs[mine] || 1, a = S.ballRef.current;
  const line = onsideLine(S, mine);
  let best = null;
  for (const m of ctx.onPitch[mine] || []) {
    if (m.id === h || m.position === "GK" || !usable(S, f, m.id)) continue;
    const q = S.posRef.current[m.id], d = q ? dist(a, q) : 0;
    if (d < 8 || d > 30 || upField(dir, q.x) > line + 0.5) continue;
    const u = { x: (q.x - a.x) / d, y: (q.y - a.y) / d };
    for (const p of ctx.onPitch[by] || []) {
      const o = S.posRef.current[p.id];
      if (!o || p.position === "GK" || !usable(S, f, p.id)) continue;
      const s = (o.x - a.x) * u.x + (o.y - a.y) * u.y;
      if (s < Math.max(4.5, d * 0.35) || s > d + 1.5) continue;
      const at = Math.min(s, d - 0.8), foot = { x: a.x + u.x * at, y: a.y + u.y * at }, off = dist(o, foot);
      if (off > 5.5 || Math.max(0, off - 0.6) / 6.6 > at / 15 + 0.2) continue;
      const score = off * 1.1 + d * 0.1 + (u.x * dir < -0.2 ? 2.5 : 0) - (String(p.id) === String(prefer) ? 5 : 0);
      if (!best || score < best.score) best = { score, p: p.id, m: m.id, at: { x: clamp(foot.x, 1, PITCH_L - 1), y: clamp(foot.y, 1, PITCH_W - 1), z: 0 }, on: { x: q.x, y: q.y } };
    }
  }
  return best;
}

function nearestOf(S, f, players, at, { exclude = [], keeperRange = 20 } = {}) {
  const ctx = S.ctxRef.current;
  let best = null;
  let bd = 1e9;
  for (const p of players) {
    if (!usable(S, f, p.id) || exclude.includes(String(p.id)) || isDown(S, f, p.id)) continue;
    if (p.position === "GK") {
      const side = sideOf(ctx, p.id);
      const ownGoalX = ctx.dirs[side] > 0 ? 0 : PITCH_L;
      if (Math.abs(at.x - ownGoalX) > keeperRange) continue;
    }
    const q = S.posRef.current[p.id];
    if (!q) continue;
    const d = dist(q, at);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** Who strikes the ball at the start of a moving frame. */
function chooseKicker(S, f, priorHolder, pl) {
  const ctx = S.ctxRef.current;
  const ball = S.ballRef.current;
  if (f.kick && usable(S, f, f.kick)) return f.kick;
  // Picked frames ago and already on his way to the spot
  if (pl?.preKick && pl.preKick.at === pl.idx && usable(S, f, pl.preKick.id)) return pl.preKick.id;
  if (priorHolder && usable(S, f, priorHolder)) {
    const q = S.posRef.current[priorHolder];
    if (q && dist(q, ball) < 6 && (!f.poss || sideOf(ctx, priorHolder) === f.poss || f.shot)) return priorHolder;
  }
  const pool = f.poss ? ctx.onPitch[f.poss] : [...ctx.onPitch.home, ...ctx.onPitch.away];
  // Players on scripted runs elsewhere are not the ones who come to the ball
  const busy = [...Object.keys(f.over || {}).filter((id) => f.over[id] && dist(f.over[id], ball) > 4), ...Object.keys(pl?.pre || {})];
  const p = nearestOf(S, f, pool, ball, { exclude: busy }) || nearestOf(S, f, pool, ball, { keeperRange: 999 });
  return p ? p.id : null;
}

function speedFor(target) {
  return target?.down ? DIVE : PLAN_SPEED;
}

/**
 * Work out the receiver and the frame's real duration when the ball is
 * struck (positions are known then, not when the script was written).
 */
function planRun(S, f, kicker, pre = {}) {
  const ctx = S.ctxRef.current;
  const plan = { over: {}, dribbler: null, receiver: null, presser: null, kicker };
  const b0 = S.ballRef.current;
  const b1 = f.ball;
  const travel = dist(b0, b1);
  const inPitch = b1.x > 0.5 && b1.x < PITCH_L - 0.5 && b1.y > 0.5 && b1.y < PITCH_W - 0.5;
  const pos = (id) => S.posRef.current[id] || { x: PITCH_L / 2, y: PITCH_W / 2 };
  const ballFree = !f.shot && !f.place && !f.deflect;
  if (f.carry && kicker) return planCarry(S, f, kicker, plan);
  let receiver = null;
  const preIds = Object.keys(pre);
  if (f.to !== undefined) {
    receiver = f.to && usable(S, f, f.to) ? f.to : null;
  } else if (f.interceptBy) {
    // A defender reads it: whoever of that side is nearest steps in (not the keeper: he'd hold it)
    const busy = [...Object.keys(f.over || {}), ...preIds], men = (ctx.onPitch[f.interceptBy] || []).filter((p) => S.slotsRef.current[f.interceptBy]?.[p.id]?.role !== "GK");
    const p = nearestOf(S, f, men, b1, { exclude: busy }) || nearestOf(S, f, men, b1);
    receiver = p ? p.id : null;
  } else if (f.poss && inPitch && ballFree) {
    const mates = ctx.onPitch[f.poss] || [];
    const scripted = mates.find((p) => f.over?.[p.id] && dist(f.over[p.id], b1) < 4 && usable(S, f, p.id));
    if (scripted) receiver = scripted.id;
    if (!receiver && kicker && kicker === S.holderRef.current && travel < 9 && !(f.arc > 1) && sideOf(ctx, kicker) === f.poss)
      receiver = kicker; // a carry
    if (!receiver || (f.flex && receiver !== kicker)) {
      // The ball goes to whoever is best placed — not to a man on a scripted run elsewhere
      const busy = [...Object.keys(f.over || {}), ...preIds].filter((id) => String(id) !== String(receiver));
      if (!f.setPiece) mates.forEach((p) => beyondLine(S, p.id) > 0.3 && busy.push(p.id));
      const best = nearestOf(S, f, mates, b1, { exclude: [...(kicker ? [String(kicker)] : []), ...busy] });
      if (best) {
        if (!receiver) receiver = best.id;
        else if (dist(pos(receiver), b1) > dist(pos(best.id), b1) + 10 || (!f.setPiece && beyondLine(S, receiver) > 0.3)) receiver = best.id;
      }
    }
  }
  // (nobody passes to himself: a man who is on the ball and is to have it further on runs with it)
  const dribble = !!(receiver && receiver === kicker && !(f.arc > 1));
  let dur = Math.max(10, f.d);
  // `adapt` passes are played into the receiver's path: if the scripted spot
  // is beyond what he can reach in the pass's time, the ball is aimed short
  // of it, on his line of running.
  let dest = { x: b1.x, y: b1.y, z: b1.z || 0 };
  if (receiver && !dribble && f.adapt) {
    const rp = pos(receiver);
    const reach = PLAN_SPEED * (f.d / 1000) * 0.85;
    const d = dist(rp, b1);
    if (d > reach) {
      dest = {
        x: clamp(rp.x + ((b1.x - rp.x) * reach) / d, 1, PITCH_L - 1),
        y: clamp(rp.y + ((b1.y - rp.y) * reach) / d, 1, PITCH_W - 1),
        z: b1.z || 0,
      };
    }
  }
  if (dribble) return planCarry(S, f, kicker, plan);
  // Played along the ground to a man who is still some way off: rolled to where
  // he can meet it, not slowly on to a spot he reaches seconds later
  if (receiver && (f.adapt || f.flex) && !(f.arc > 1) && !f.over?.[receiver]?.down) {
    const rp = pos(receiver);
    const full = dest;
    for (let s = 0; s <= 1; s += 0.1) {
      dest = { x: full.x + (rp.x - full.x) * s, y: full.y + (rp.y - full.y) * s, z: full.z };
      if (dist(rp, dest) / PLAN_SPEED <= Math.max(f.d / 1000, dist(b0, dest) / 13) + 0.1) break;
    }
  }
  plan.dest = dest;
  if (receiver) {
    const want = f.over?.[receiver];
    const target = { x: dest.x, y: dest.y, down: !!want?.down };
    plan.over[receiver] = target;
    const need = (dist(pos(receiver), dest) / speedFor(target)) * 1000;
    dur = Math.max(dur, need + 60);
  }
  plan.receiver = receiver;
  // A 40 m pass is not played in 0.7 s
  plan.ballMs = f.place ? 0 : (dist(b0, dest) / (f.shot ? SHOT_PACE : BALL_PACE)) * 1000;
  dur = Math.max(dur, plan.ballMs);
  // One defender steps out to press the ball in open play
  const live = !f.mode || f.mode === "play";
  if (f.poss && live && inPitch && ballFree) {
    const opp = ctx.onPitch[f.poss === "home" ? "away" : "home"] || [];
    const odir = ctx.dirs[f.poss === "home" ? "away" : "home"];
    let presser = null;
    let pd = 1e9;
    for (const p of opp) {
      if (p.position === "GK" || f.over?.[p.id] || pre[p.id] || p.id === receiver || !usable(S, f, p.id)) continue;
      const d = dist(pos(p.id), dest);
      if (d < pd) {
        pd = d;
        presser = p;
      }
    }
    if (presser && pd < 22) {
      plan.over[presser.id] = { x: clamp(dest.x - odir * 1.8, 1, PITCH_L - 1), y: dest.y + (dest.y > PITCH_W / 2 ? -0.8 : 0.8) };
      plan.presser = presser.id;
    }
  }
  return { plan, dur };
}

/**
 * The man on the ball runs with it: where to, how long it takes, and — asked
 * to take his man on — who comes out to him and which side he goes past.
 */
function planCarry(S, f, kicker, plan) {
  const ctx = S.ctxRef.current;
  const side = sideOf(ctx, kicker);
  const dir = ctx.dirs[side] || 1;
  const a = { ...(S.posRef.current[kicker] || S.ballRef.current) };
  const to = f.run ? { x: a.x + dir * Math.max(f.run.ahead ?? 8, f.run.toAx != null ? f.run.toAx - upField(dir, a.x) : -99), y: f.run.toY ?? a.y + (f.run.drift || 0) } : f.ball;
  const dest = { x: clamp(to.x, 2, PITCH_L - 2), y: clamp(to.y, 2, PITCH_W - 2), z: 0 };
  const far = dist(a, dest);
  const u = { x: (dest.x - a.x) / (far || 1), y: (dest.y - a.y) / (far || 1) };
  const sd = seedOf(kicker) + Math.round(a.x * 7 + a.y * 13);
  let dur = Math.max(f.run ? 350 : Math.max(10, f.d), (far / DRIBBLE) * 1000);
  plan.dribbler = kicker;
  plan.receiver = kicker;
  plan.dest = dest;
  plan.ballMs = 0;
  plan.over[kicker] = { x: dest.x, y: dest.y };
  // Never quite a straight line
  plan.path = { a, u, far, weave: far > 4 ? 0.35 + (sd % 5) * 0.12 : 0, waves: Math.max(1, Math.round(far / 7)), sg: sd % 2 ? 1 : -1, past: null };
  if (f.takeOn && far > 6) {
    const mid = { x: a.x + u.x * far * 0.55, y: a.y + u.y * far * 0.55 };
    const opp = side === "home" ? "away" : "home";
    const p = nearestOf(S, f, (ctx.onPitch[opp] || []).filter((x) => x.position !== "GK" && !f.over?.[x.id]), mid);
    const q = p && S.posRef.current[p.id];
    dur = Math.max(dur, (far / (DRIBBLE - 0.9)) * 1000, 1850);
    // He has to be able to get across; with nobody near it is a free run
    if (q && dist(q, mid) < 7 * (dur / 1000) * 0.5) {
      // Past him on the side with more room
      const sg = (PITCH_W / 2 - mid.y) * u.x > 0 ? 1 : -1;
      plan.path.sg = sg;
      plan.path.past = p.id;
      plan.takeOn = { id: p.id, at: { x: mid.x + u.x * 0.5, y: mid.y + u.y * 0.5 } };
      plan.over[p.id] = { ...plan.takeOn.at };
    }
  }
  return { plan, dur };
}

/** Where the runner is after `t` (0–1) of his run. */
function alongPath(path, t) {
  const { a, u, far, weave, waves, sg, past } = path;
  // Up to his man at a jog, then away from him
  const s = past ? t - 0.055 * Math.sin(TAU * t) : t;
  let side = weave * Math.sin(Math.PI * waves * s) * Math.sin(Math.PI * s);
  if (past) {
    // A feint one way, then past him on the other
    side = -0.5 * Math.exp(-(((s - 0.33) / 0.11) ** 2)) + 1.55 * Math.exp(-(((s - 0.58) / 0.17) ** 2));
  }
  const d = far * s;
  return { x: clamp(a.x + u.x * d - u.y * side * sg, 0.5, PITCH_L - 0.5), y: clamp(a.y + u.y * d + u.x * side * sg, 0.5, PITCH_W - 0.5) };
}

/**
 * The ball at the feet of the man who has it: close when he stands, pushed
 * ahead and caught up with again, touch by touch, when he runs.
 */
function atFeet(S, pid, hx, hy, speed, dt) {
  const q = S.posRef.current[pid];
  if (!q) return;
  const b = S.ballRef.current;
  const m = Math.hypot(hx, hy) || 1;
  const run = clamp((speed - 2) / 4, 0, 1);
  const t = (boxOf(S, "clockRef", 0).current % TOUCH_MS) / TOUCH_MS;
  const lead = 0.42 + run * 0.62 * Math.sin(Math.PI * t);
  const k = Math.min(1, dt * 13);
  const x = q.x + (hx / m) * lead;
  const y = q.y + (hy / m) * lead;
  S.ballRef.current = { x: b.x + (x - b.x) * k, y: b.y + (y - b.y) * k, z: Math.max(0, (b.z || 0) - 7 * dt) };
}

function logTouch(S, type, pid, extra = {}) {
  const log = S.logRef?.current;
  if (!log || !pid) return;
  const q = S.posRef.current[pid];
  const b = S.ballRef.current;
  const pl = S.playRef.current;
  log.push({
    type,
    pid,
    kind: pl?.script?.kind,
    frame: pl?.idx,
    d: q ? dist(q, b) : Infinity,
    ball: { x: b.x, y: b.y },
    at: q ? { x: q.x, y: q.y } : null,
    ...extra,
  });
}

// ── Frame transitions ───────────────────────────────────────────────────────
function enterFrame(S, pl) {
  pl.idx++;
  if (pl.idx >= pl.script.frames.length) return false;
  looseBall(S, pl);
  const frames = pl.script.frames;
  let f = frames[pl.idx];
  if (f.here && f.over) {
    // Everybody named stays where the play has left him, for as long as the game is stopped
    const stay = (o) => Object.fromEntries(Object.entries(o || {}).map(([id, p]) => [id, f.over[id] && S.posRef.current[id] ? { ...p, x: S.posRef.current[id].x, y: S.posRef.current[id].y } : p]));
    let end = pl.idx + 1;
    while (frames[end]?.mode === "set" && !frames[end].spot && !frames[end].place) end++;
    pl.script = { ...pl.script, frames: frames.map((g, i) => (i >= pl.idx && i < end ? { ...g, over: stay(g.over), here: true } : g)) };
    f = pl.script.frames[pl.idx];
  }
  const prevF = pl.idx > 0 ? frames[pl.idx - 1] : null;
  const ov = S.ovRef.current;
  // The referee places the ball on the spot; it never rolls back on its own
  if ((f.spot || f.mode === "kickoff" || (f.mode === "set" && (!prevF || prevF.mode !== "set"))) && f.ball && !f.kick && !f.place && !f.here) {
    S.ballRef.current = { ...f.ball };
  }
  pl.segBall = { ...S.ballRef.current };
  // (after a scene that was skipped everyone is put straight in place)
  if (f.snap || (pl.skipped && !f.scene)) {
    placeAll(S, f);
    if (f.mode === "kickoff") S.ballRef.current = { ...f.ball };
    S.anchorRef.current = { x: f.ball.x, y: f.ball.y };
    pl.skipped = false;
  }
  if (f.scene) {
    if (f.scene.refFrom) S.refPos.current = { ...f.scene.refFrom };
    S.holderRef.current = null;
  }
  boxOf(S, "stageRef", null).current = f.scene ? sceneAt(f.scene, 0) : null;
  if (f.spawn) Object.entries(f.spawn).forEach(([pid, p]) => (S.posRef.current[pid] = { x: p.x, y: p.y, down: false }));
  if (f.hide) f.hide.forEach((id) => S.hiddenRef.current.add(id));

  const priorHolder = S.holderRef.current;
  // Under 0.8 m the ball counts as held where it is (it does not creep)
  const moving = !f.here && (!f.scene && !!f.run || (!f.scene && !!f.ball && dist(S.ballRef.current, f.ball) > 0.8));
  pl.moving = moving;
  pl.kicker = moving && !f.place && !f.deflect ? chooseKicker(S, f, priorHolder, pl) : null;
  // The other side's man is on it: this one has to win it off him first
  const live = !f.mode || f.mode === "play";
  pl.wins = pl.kicker && live && !f.setPiece && priorHolder && priorHolder !== pl.kicker && usable(S, f, priorHolder) && sideOf(S.ctxRef.current, priorHolder) !== sideOf(S.ctxRef.current, pl.kicker) && dist(S.posRef.current[priorHolder] || f.ball, S.ballRef.current) < 1.6 ? priorHolder : null;
  pl.pre = lookahead(S, pl);
  if (!moving) {
    // (a substitution: the man with the ball waits with his foot on it)
    let waits = f.sub && priorHolder && usable(S, f, priorHolder) && !f.over?.[priorHolder] ? priorHolder : null;
    // (nobody has it: the nearest man goes and stands over it)
    if (f.sub && !waits) waits = nearestOf(S, f, [...S.ctxRef.current.onPitch.home, ...S.ctxRef.current.onPitch.away], S.ballRef.current, { exclude: Object.keys(f.over || {}) })?.id || null;
    if (f.mode && f.mode !== "play") S.holderRef.current = f.carrier || waits;
    else if (f.carrier) S.holderRef.current = f.carrier;
  }
  pl.plan = { over: {} };
  pl.gateMs = 0;
  pl.waitMs = 0;
  pl.t = 0;
  pl.dur = Math.max(10, f.d);

  ov.banner = f.banner || null;
  ov.caption = f.caption || null;
  ov.card = f.card || null;
  ov.sub = f.sub || null;
  ov.medic = f.medic || null;
  ov.flag = f.flag ? { ...f.flag, x: pl.offAt ?? f.flag.x } : null;
  ov.carrier = f.carrier || pl.kicker || S.holderRef.current || null;
  if (f.flash) ov.flash = 1;
  if (f.goalFor && S.onGoalRef?.current) S.onGoalRef.current(f.goalFor);
  if (f.cue && S.onCueRef?.current) S.onCueRef.current(f.cue);

  if (pl.kicker) {
    pl.phase = "gate";
  } else {
    beginRun(S, pl, f);
  }
  return true;
}

function beginRun(S, pl, f, released = false) {
  if (f.early) pl.offAt = S.posRef.current[f.early]?.x;
  if (pl.wins) {
    // A foot in, and it's his
    pl.poke = { id: pl.kicker, n: `${pl.idx}w`, until: pl.clock + 500 };
    pl.beaten = { id: pl.wins, until: pl.clock + 900 };
    pl.wins = null;
  }
  if (pl.moving && f.ball && !f.place) {
    const { plan, dur } = planRun(S, f, pl.kicker, pl.pre);
    // The receiver is still well short: rather than roll the ball in slow
    // motion, the man on it carries it on and releases it when the run is on
    const k = pl.kicker;
    const kq = k && S.posRef.current[k];
    const ballMs = Math.max(f.d, plan.ballMs || 0);
    if (!released && plan.receiver && !plan.dribbler && k && plan.receiver !== k && !f.shot && !f.setPiece && !f.early && !f.loose && dur > ballMs + 180 && kq && dist(kq, S.ballRef.current) <= KICK_R) {
      pl.plan = plan;
      pl.phase = "carry";
      pl.carryMs = 0;
      return;
    }
    pl.plan = plan;
    pl.dur = dur;
    if (plan.receiver) S.ovRef.current.carrier = f.carrier || plan.receiver;
  } else {
    // A held ball stays at the holder's feet
    const h = S.holderRef.current;
    pl.plan = { over: {} };
    if (h && usable(S, f, h) && !f.over?.[h] && f.mode !== "celebrate" && (f.mode !== "walkoff" || f.sub)) {
      const b = S.ballRef.current;
      pl.plan.over[h] = { x: b.x, y: b.y };
      pl.plan.holdAt = h;
    }
    // …also when he is on the move himself
    const hq = h && S.posRef.current[h];
    pl.plan.keeps = hq && f.over?.[h] && !f.over[h].down && (!f.mode || f.mode === "play") && dist(hq, S.ballRef.current) < 1.6 && (S.ballRef.current.z || 0) < 0.3 ? h : null;
    pl.dur = Math.max(10, f.d);
  }
  // (a run is not a kick)
  if (pl.kicker && !pl.plan.dribbler) logTouch(S, "kick", pl.kicker, { setPiece: !!f.setPiece, frameKind: f.shot ? "shot" : "pass" });
  pl.segBall = { ...S.ballRef.current };
  pl.t = 0;
  pl.phase = "run";
}

function endRun(S, pl, f) {
  const plan = pl.plan;
  if (pl.moving) {
    // A carried ball stays at the dribbler's feet; a struck one lands on its spot
    const dest = plan.dest || f.ball;
    if (!plan.dribbler) S.ballRef.current = { x: dest.x, y: dest.y, z: Math.max(0, dest.z || 0) };
    if (plan.dribbler) {
      S.holderRef.current = plan.dribbler;
    } else if (plan.receiver) {
      pl.phase = "wait";
      pl.waitMs = 0;
      return;
    } else {
      S.holderRef.current = null;
    }
  }
  afterFrame(S, pl, f);
}

function afterFrame(S, pl, f) {
  if (f.meet && pl.metAt !== pl.idx && f.meet.ids.every((id) => usable(S, f, id) && S.posRef.current[id])) {
    pl.phase = "meet";
    pl.waitMs = 0;
    pl.metAt = pl.idx;
    return;
  }
  if (f.mode === "kickoff" && !f.snap) {
    pl.phase = "kwait";
    pl.waitMs = 0;
    return;
  }
  pl.phase = "enter";
}

/**
 * The other side is to have the ball but one of ours is on it: he looks for a
 * team-mate and it is cut out on the way (a pass inserted before the frame) by
 * somebody who was near its line. Nobody is: the nearest man goes and tackles
 * him (the gate). Never a ball straight to an opponent across the pitch.
 */
function looseBall(S, pl) {
  const ctx = S.ctxRef.current;
  const f = pl.script.frames[pl.idx];
  if (!ctx || !f || !f.ball || f.kick || f.place || f.deflect || f.setPiece || f.shot || !f.poss || (f.mode && f.mode !== "play")) return;
  const b = S.ballRef.current;
  if (dist(b, f.ball) <= 0.8) return;
  const h = S.holderRef.current;
  const hq = h && S.posRef.current[h];
  if (!hq || !usable(S, f, h) || sideOf(ctx, h) === f.poss || dist(hq, b) > 1.6) return;
  const mine = sideOf(ctx, h), near = nearestOf(S, f, ctx.onPitch[f.poss] || [], b), want = f.by && usable(S, f, f.by) ? f.by : null;
  const frames = pl.script.frames.slice();
  // (a keeper with it in his hands isn't tackled)
  const keeper = S.slotsRef.current[mine]?.[h]?.role === "GK";
  const cut = near && (keeper || !(dist(S.posRef.current[near.id], b) < 3)) ? findCut(S, f, h, f.poss, want) : null;
  if (!cut) {
    const w = want && dist(S.posRef.current[want] || { x: 0, y: 0 }, b) < 13 ? want : near?.id;
    if (f.steal && w) {
      frames[pl.idx] = { ...f, kick: w };
      pl.script = { ...pl.script, frames };
    }
    return;
  }
  if (f.steal) frames[pl.idx] = { ...f, kick: cut.p };
  frames.splice(pl.idx, 0, { d: 450, ball: cut.at, arc: 0.3, poss: mine, mode: "play", over: { [cut.m]: cut.on }, kick: h, to: cut.p, carrier: cut.p, loose: true });
  pl.script = { ...pl.script, frames };
  if (pl.preKick && pl.preKick.at >= pl.idx) pl.preKick.at++;
}

/**
 * The taker of the next set piece in this script (the frame's `kick`, else
 * the nearest man of the side to the spot, chosen now and kept) heads for
 * the spot while play is still going on, so the clock does not stand still
 * while he jogs over from the other side of the pitch.
 */
function lookahead(S, pl) {
  const ctx = S.ctxRef.current;
  const frames = pl.script.frames;
  const out = {};
  if (!ctx) return out;
  // The taker of a set piece that follows this script, walking over already
  if (pl.script.handoff) {
    let left = 0;
    for (let k = pl.idx; k < frames.length; k++) left += Math.max(10, frames[k].d || 0);
    for (const [id, p] of Object.entries(pl.script.handoff)) if (usable(S, frames[pl.idx], id)) out[id] = { x: p.x, y: p.y, eta: left };
  }
  for (let j = pl.idx + 1; j < frames.length && j <= pl.idx + 10; j++) {
    const g = frames[j];
    if (g.mode === "celebrate" || g.mode === "kickoff" || g.snap) break;
    if (!g.setPiece) continue;
    const at = frames[j - 1].ball;
    let id = g.kick && usable(S, g, g.kick) ? g.kick : null;
    if (!id && g.poss) {
      if (pl.preKick && pl.preKick.at === j && usable(S, g, pl.preKick.id)) id = pl.preKick.id;
      else {
        const p = nearestOf(S, g, ctx.onPitch[g.poss] || [], at, { exclude: Object.keys(g.over || {}) });
        id = p ? p.id : null;
        if (id) pl.preKick = { at: j, id };
      }
    }
    if (id && at) {
      const side = sideOf(ctx, id);
      const dir = (side && ctx.dirs[side]) || 1;
      let eta = 0;
      for (let k = pl.idx; k < j; k++) eta += Math.max(10, frames[k].d || 0);
      out[id] = { x: clamp(at.x - dir * 1.3, -1.5, PITCH_L + 1.5), y: clamp(at.y, -1.5, PITCH_W + 1.5), eta };
    }
    break;
  }
  return out;
}

const settleMs = (f) => (f.mode === "set" ? SETTLE_MS : QUICK_SETTLE_MS);

/**
 * Who plays the ball next, and in how many seconds of play: { id, in, hard }, or
 * null when nobody is about to. For whoever draws it: a leg has to go back
 * before it can come through.
 */
export function nextKick(S) {
  const pl = S.playRef.current, f = pl?.script?.frames[pl.idx], b = S.ballRef.current;
  if (!f || !pl.phase || f.scene) return null;
  if (pl.phase === "gate" && pl.kicker) {
    const q = S.posRef.current[pl.kicker], wait = f.setPiece ? settleMs(f) - (pl.near?.id === pl.kicker ? pl.near.ms : 0) : 0;
    return q ? { id: pl.kicker, in: Math.max(0, (dist(q, b) - KICK_R) / 4.5, wait / 1000), hard: !!f.shot } : null;
  }
  const g = pl.script.frames[pl.idx + 1], left = pl.phase === "run" ? (pl.dur - pl.t) / 1000 : pl.phase === "wait" ? 0.1 : 9;
  if (!g || left > 0.6 || !f.ball || !g.ball || g.scene || g.place || g.deflect || g.run || g.setPiece || (g.mode && g.mode !== "play")) return null;
  const far = dist(f.ball, g.ball);
  if (far < 0.8 || (far < 9 && !(g.arc > 1) && !g.shot && !g.kick)) return null; // (he carries it on)
  const id = g.kick || pl.plan?.receiver || pl.plan?.dribbler;
  return id ? { id, in: Math.max(0, left), hard: !!g.shot } : null;
}

function gateTargets(S, pl, f) {
  const over = {};
  const kicker = pl.kicker;
  const ball = S.ballRef.current;
  if (kicker) {
    const dx = f.ball.x - ball.x;
    const dy = f.ball.y - ball.y;
    const dd = Math.hypot(dx, dy) || 1;
    const settled = !f.setPiece || pl.near.id !== kicker || (pl.near.ms >= settleMs(f) && placesTaken(S, pl, f));
    const back = settled ? 0.35 : 1.6;
    over[kicker] = { x: ball.x - (dx / dd) * back, y: ball.y - (dy / dd) * back, approach: true };
  }
  if (f.ready) Object.entries(f.ready).forEach(([id, p]) => usable(S, f, id) && (over[id] = p));
  return over;
}

/** Everybody a kick waits for (`ready`) is where he should be, give or take one straggler of many. */
function placesTaken(S, pl, f) {
  if (!f.ready || pl.gateMs >= (f.readyMax || READY_MAX_MS)) return true;
  const all = Object.entries(f.ready);
  let late = 0;
  for (const [id, p] of all) {
    const r = S.posRef.current[id];
    if (usable(S, f, id) && r && dist(r, p) > (f.readyR || 1.5)) late++;
  }
  return late <= (all.length > 7 ? 1 : 0);
}

function gateOpen(S, pl, f) {
  const k = pl.kicker;
  const q = S.posRef.current[k];
  if (!q) return true;
  if (pl.gateMs > GATE_MAX_MS) {
    logTouch(S, "late_kick", k);
    return true;
  }
  if (f.setPiece && (pl.near.id !== k || pl.near.ms < settleMs(f))) return false;
  if (dist(q, S.ballRef.current) > KICK_R) return false;
  if (!placesTaken(S, pl, f)) return false;
  // A run beyond the last man: the ball waits for it if he's to be caught offside, for him to come back if he isn't
  if (f.early && pl.gateMs < 9000 && beyondLine(S, f.early) < 1) return false;
  if (!f.early && f.to && !f.setPiece && !f.shot && (!f.mode || f.mode === "play") && pl.gateMs < 2500 && sideOf(S.ctxRef.current, f.to) === sideOf(S.ctxRef.current, k) && f.to !== k && beyondLine(S, f.to) > 0.3) return false;
  return true;
}

// ── Motion ───────────────────────────────────────────────────────────────────
const seeds = new Map();
function seedOf(pid) {
  const k = String(pid);
  let h = seeds.get(k);
  if (h === undefined) {
    h = 7;
    for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
    seeds.set(k, h);
  }
  return h;
}

/**
 * Where a player off the ball is heading right now: his slot in the shape
 * (which slides with the ball), plus what his role has him doing — forwards
 * spinning in behind and checking back, full-backs overlapping, midfielders
 * showing for the ball; out of possession the block tracks runners and the
 * nearest men (`press`) close the ball down goal-side. In stoppages they
 * mill about. Never a fixed point, so nobody is ever frozen.
 */
function liveTarget(S, pid, side, f, anchor, t, press) {
  const ctx = S.ctxRef.current;
  const slot = S.slotsRef.current[side]?.[pid];
  if (!slot || !ctx) return S.posRef.current[pid] || { x: CX, y: CY };
  const dir = ctx.dirs[side];
  if (f.mode === "kickoff") return simShape(slot, dir, anchor || f.ball, f.poss === side, "kickoff");
  const inPoss = !!f.poss && f.poss === side;
  const base = simShape(slot, dir, anchor || f.ball, inPoss, "play");
  const sd = seedOf(pid);
  const ph = ((sd % 997) / 997) * TAU;
  const P = 4600 + (sd % 9) * 380;
  const w1 = Math.sin((TAU * t) / P + ph);
  const w2 = Math.cos((TAU * t) / (P * 1.43) + ph * 1.7);
  const live = !f.mode || f.mode === "play";
  let ax;
  let ay;
  if (slot.role === "GK") {
    ax = 0.6 * w1;
    ay = 1.3 * w2;
  } else if (!live) {
    ax = 1.4 * w1;
    ay = 1.6 * w2;
  } else if (inPoss) {
    if (slot.role === "FWD") {
      ax = 2 + 4.2 * w1;
      ay = 4 * w2;
    } else if (slot.role === "MID") {
      ax = 2.4 * w1;
      ay = 3.4 * w2;
    } else {
      const wide = Math.abs(slot.oy - CY) > 17;
      ax = wide ? 3 + 4.5 * w1 : 1.6 * w1;
      ay = 1.8 * w2;
    }
  } else {
    ax = 1.6 * w1;
    ay = 2.6 * w2;
  }
  let x = base.x + dir * ax;
  let y = base.y + ay;
  if (live && slot.role !== "GK") {
    const b = S.ballRef.current;
    const d = Math.hypot(b.x - x, b.y - y);
    if (inPoss && slot.role === "MID" && d < 28 && d > 7) {
      x += (b.x - x) * 0.22;
      y += (b.y - y) * 0.22;
    }
    if (press && press.has(String(pid))) {
      const gx = (dir > 0 ? 0 : PITCH_L) - b.x;
      const gy = CY - b.y;
      const gd = Math.hypot(gx, gy) || 1;
      x = b.x + (gx / gd) * 2.6;
      y = b.y + (gy / gd) * 2.6;
    }
  }
  return { x: clamp(x, 1, PITCH_L - 1), y: clamp(y, 1, PITCH_W - 1) };
}

/** The one or two men of the side without the ball who close it down. */
function pressers(S, f, plan, pre) {
  const ctx = S.ctxRef.current;
  const out = new Set();
  if (!ctx || !f.poss || (f.mode && f.mode !== "play")) return out;
  const b = S.ballRef.current;
  if (b.x < 0 || b.x > PITCH_L || b.y < 0 || b.y > PITCH_W) return out;
  const opp = f.poss === "home" ? "away" : "home";
  const cand = [];
  for (const p of ctx.onPitch[opp] || []) {
    const id = String(p.id);
    if (p.position === "GK" || plan.over[id] || f.over?.[id] || pre?.[id] || !usable(S, f, id)) continue;
    const q = S.posRef.current[id];
    if (q) cand.push([dist(q, b), id]);
  }
  cand.sort((a, c) => a[0] - c[0]);
  if (cand[0] && cand[0][0] < 24) out.add(cand[0][1]);
  if (cand[1] && cand[1][0] < 12) out.add(cand[1][1]);
  return out;
}

function movePlayers(S, pl, f, plan, remaining, dt) {
  const ctx = S.ctxRef.current;
  if (!ctx) return;
  const anchor = S.anchorRef.current;
  const t = boxOf(S, "clockRef", 0).current;
  const pre = pl?.pre || {};
  const press = pressers(S, f, plan, pre);
  const setMode = f.mode === "set";
  // Off the ball nobody goes beyond the last man before it's played to him
  const line = f.poss && (!f.mode || f.mode === "play") ? onsideLine(S, f.poss) : null, up = ctx.dirs[f.poss] || 1, gone = pl?.phase === "run" || pl?.phase === "wait";
  const pace = Number.isFinite(ctx.pace) && ctx.pace > 0 ? Math.max(0.6, Math.min(1.2, ctx.pace)) : 1;
  const all = [
    ...ctx.onPitch.home.map((p) => [p.id, "home"]),
    ...ctx.onPitch.away.map((p) => [p.id, "away"]),
    ...S.ghostRef.current.map((g) => [g.id, g.side]),
  ];
  const seen = new Set();
  for (const [pid, side] of all) {
    if (seen.has(pid)) continue;
    seen.add(pid);
    const cur = S.posRef.current[pid] || { x: PITCH_L / 2, y: PITCH_W + 2 };
    const planned = plan.over[pid];
    const scripted = !planned && f.over && f.over[pid];
    const early = !planned && !scripted && pre[pid];
    let tg = planned || scripted || early || liveTarget(S, pid, side, f, anchor, t, press);
    if (line != null && side === f.poss && !tg.down && !tg.approach && pid !== plan.dribbler && pid !== plan.holdAt && pid !== S.holderRef.current && !(gone && (pid === plan.receiver || scripted))) {
      const most = String(f.early) === String(pid) ? (gone ? 999 : null) : line - 0.8;
      // (the one who mistimes it is on his way already)
      if (most == null) tg = { ...tg, x: up > 0 ? line + 1.9 : PITCH_L - line - 1.9 };
      else if (upField(up, tg.x) > most) tg = { ...tg, x: up > 0 ? most : PITCH_L - most };
    }
    if (pl?.beaten && pl.beaten.id === pid && pl.clock < pl.beaten.until) tg = { x: cur.x, y: cur.y };
    // At a set piece the men in the box jostle for position instead of posing
    if (scripted && setMode && !tg.down && dist(cur, tg) < 3) {
      const sd = seedOf(pid);
      const a = (TAU * t) / (2000 + (sd % 5) * 260) + (sd % 13);
      const r = f.ready && f.ready[pid] ? 0.45 : 0.8;
      tg = { ...tg, x: tg.x + Math.cos(a) * r, y: tg.y + Math.sin(a * 1.3) * r };
    }
    const dx = tg.x - cur.x;
    const dy = tg.y - cur.y;
    const d = Math.hypot(dx, dy);
    let v;
    if (tg.v) v = tg.v;
    else if (tg.approach) v = d > 2 ? SPRINT : Math.max(1.6, d * 3);
    else if (pid === plan.receiver || pid === plan.dribbler || pid === plan.holdAt) v = Math.min(tg.down ? DIVE : SPRINT, Math.max(2.5, d / remaining));
    else if (planned || scripted) v = Math.min(pid === plan.presser ? 7.5 : tg.down ? DIVE : SPRINT, Math.max(2.5, d / remaining));
    else if (early) {
      const left = Math.max(0.4, ((early.eta || 0) - (pl?.t || 0)) / 1000);
      v = d > 14 ? SPRINT : d > 2 ? clamp(d / left, 3.2, SPRINT) : Math.max(0.8, d * 2);
    } else if (f.mode === "kickoff") v = Math.min(10, Math.max(5, d / Math.max(0.4, remaining)));
    else if (f.mode === "celebrate") v = 8;
    else if (press.has(String(pid))) v = (d > 4 ? 6.4 : Math.min(4.6, 0.3 + d * 1.5)) * pace;
    else v = (d > 16 ? 5.8 : d > 7 ? 4.1 : Math.min(3.3, 0.25 + d * 1.1)) * pace;
    const step = Math.min(d, v * dt);
    const poke = pl?.poke && pl.poke.id === pid && pl.clock < pl.poke.until;
    S.posRef.current[pid] = {
      ...(poke ? { tackle: { n: pl.poke.n } } : null),
      x: d > 0.001 ? cur.x + (dx / d) * step : cur.x,
      y: d > 0.001 ? cur.y + (dy / d) * step : cur.y,
      down: !!(f.over?.[pid]?.down && d < 3),
      ...(f.over?.[pid]?.slide ? { tackle: { slide: true, n: S.playRef.current?.idx || 0, x: d > 0.05 ? dx / d : cur.tackle?.x || 0, y: d > 0.05 ? dy / d : cur.tackle?.y || 1 } } : null),
    };
  }
}

function moveReferee(S, f, dt) {
  const b = S.ballRef.current;
  const rTarget = f.ref || {
    x: clamp(b.x - 7, 4, PITCH_L - 4),
    y: clamp(b.y + (b.y < 34 ? 9 : -9), 4, PITCH_W - 4),
  };
  const r = S.refPos.current;
  const rdx = rTarget.x - r.x;
  const rdy = rTarget.y - r.y;
  const rd = Math.hypot(rdx, rdy);
  const rs = Math.min(rd, (f.ref ? 9 : 5) * dt);
  if (rd > 0.01) S.refPos.current = { x: r.x + (rdx / rd) * rs, y: r.y + (rdy / rd) * rs };
}

function trackNear(S, pl, f, dtMs) {
  const id = pl.phase === "gate" ? pl.kicker : f.carrier || S.holderRef.current;
  if (!id) {
    pl.near = { id: null, ms: 0 };
    return;
  }
  if (pl.near.id !== id) pl.near = { id, ms: 0 };
  const q = S.posRef.current[id];
  if (q && dist(q, S.ballRef.current) <= NEAR_R) pl.near.ms += dtMs;
  else pl.near.ms = 0;
}

function finish(S, pl) {
  S.playRef.current = null;
  boxOf(S, "stageRef", null).current = null;
  S.ghostRef.current = [];
  const ov = S.ovRef.current;
  ov.banner = null;
  ov.caption = null;
  ov.card = null;
  ov.sub = null;
  ov.medic = null;
  ov.flag = null;
  ov.carrier = null;
  if (pl.resolve) pl.resolve();
}

/** The scene on now, if there is one that can be skipped. */
export const sceneOn = (S) => {
  const pl = S.playRef.current, f = pl && pl.script.frames[pl.idx];
  return f?.scene || null;
};
/** On to what comes after the scene that is on. */
export function skipScene(S) {
  if (!sceneOn(S)) return false;
  const pl = S.playRef.current;
  pl.skipped = true;
  pl.phase = "enter";
  return true;
}

/** One step of a scene: everyone towards where it has them, the balls and the referee too. */
function stepScene(S, pl, f, dtMs) {
  const dt = dtMs / 1000;
  pl.t += dtMs;
  const st = sceneAt(f.scene, pl.t / 1000 / PLAYBACK_PACE);
  S.stageRef.current = st;
  // Left behind (the ball was a long way off): he hurries
  for (const id in st.over) {
    const q = S.posRef.current[id], to = st.over[id];
    if (q && st.kind !== "trophy" && st.t > 4 && dist(q, to) > 4 && to.v < 5) to.v = 6;
  }
  movePlayers(S, pl, { ...f, over: st.over }, { over: {} }, 1, dt);
  if (st.held != null && S.posRef.current[st.held]) {
    const q = S.posRef.current[st.held], b = S.ballRef.current, k = Math.min(1, dt * 12);
    S.ballRef.current = { x: b.x + (q.x - b.x) * k, y: b.y + (q.y - b.y) * k, z: (b.z || 0) + (1 - (b.z || 0)) * k };
  } else {
    // (a ball in the net drops)
    const b = S.ballRef.current;
    if (b.z > 0) S.ballRef.current = { ...b, z: Math.max(0, b.z - 5 * dt) };
  }
  if (st.ref) {
    const r = S.refPos.current, d = dist(r, st.ref), step = Math.min(d, (st.ref.v || 3) * dt);
    if (d > 0.01) S.refPos.current = { x: r.x + ((st.ref.x - r.x) / d) * step, y: r.y + ((st.ref.y - r.y) / d) * step };
  }
  if (pl.t >= pl.dur) afterFrame(S, pl, f);
}

/**
 * Advance playback by `dtMs` of match-animation time (already multiplied by
 * the speed setting). Returns true while a script is still playing.
 */
export function stepPlayback(S, dtMs) {
  const pl = S.playRef.current;
  if (!pl) return false;
  const dt = dtMs / 1000;
  pl.clock += dtMs;
  boxOf(S, "clockRef", 0).current += dtMs;
  let guard = 0;
  while (pl.phase === "enter" && guard++ < 64) {
    if (!enterFrame(S, pl)) {
      finish(S, pl);
      return false;
    }
  }
  const f = pl.script.frames[pl.idx];
  if (!f) {
    finish(S, pl);
    return false;
  }
  if (f.scene) {
    stepScene(S, pl, f, dtMs);
    return true;
  }
  trackNear(S, pl, f, dtMs);

  // Shape follows a lagged ball so the block shifts smoothly instead of
  // every player sprinting at each pass
  const an = S.anchorRef.current;
  const ka = Math.min(1, dt * (f.mode === "kickoff" ? 6 : 1.4));
  const bNow = S.ballRef.current;
  S.anchorRef.current = { x: an.x + (bNow.x - an.x) * ka, y: an.y + (bNow.y - an.y) * ka };

  if (pl.phase === "gate") {
    pl.gateMs += dtMs;
    const plan = { over: gateTargets(S, pl, f) };
    // Somebody else is still on it: he keeps it moving until he is tackled
    const h = S.holderRef.current;
    const hq = h && h !== pl.kicker && (!f.mode || f.mode === "play") && !f.setPiece && usable(S, f, h) && S.posRef.current[h];
    const kq = S.posRef.current[pl.kicker];
    const onIt = hq && kq && dist(hq, S.ballRef.current) < 1.5 && dist(kq, S.ballRef.current) > KICK_R;
    if (onIt) {
      const hx = kq.x - hq.x;
      const hy = kq.y - hq.y;
      const hd = Math.hypot(hx, hy) || 1;
      plan.over[h] = { x: hq.x + (hx / hd) * 1.2, y: hq.y + (hy / hd) * 1.2 };
      plan.holdAt = h;
      movePlayers(S, pl, f, plan, 0.4, dt);
      atFeet(S, h, hx, hy, 3, dt);
      if (gateOpen(S, pl, f)) beginRun(S, pl, f);
      moveReferee(S, f, dt);
      return true;
    }
    movePlayers(S, pl, f, plan, Math.max(0.3, f.d / 1000), dt);
    if (gateOpen(S, pl, f)) beginRun(S, pl, f);
    moveReferee(S, f, dt);
    return true;
  }

  if (pl.phase === "carry") {
    pl.carryMs += dtMs;
    const k = pl.kicker;
    const plan = pl.plan;
    const kq = S.posRef.current[k];
    const dest = plan.dest || f.ball;
    const r = plan.receiver;
    const rq = S.posRef.current[r];
    if (!kq || !rq || !usable(S, f, k)) {
      beginRun(S, pl, f, true);
      return true;
    }
    // Jogs on with it towards the target, the ball at his feet
    const hx = dest.x - kq.x;
    const hy = dest.y - kq.y;
    const hd = Math.hypot(hx, hy) || 1;
    // (close to where it is going: across the pitch, looking for the pass)
    const far = hd > 9;
    const sg = kq.y > PITCH_W / 2 ? -1 : 1;
    const gx = far ? hx / hd : 0.35 * Math.sign(hx || 1);
    const gy = far ? hy / hd : sg;
    const ahead = far ? 1.9 : 1.1;
    const over = { ...plan.over, [k]: { x: clamp(kq.x + gx * ahead, 1.5, PITCH_L - 1.5), y: clamp(kq.y + gy * ahead, 1.5, PITCH_W - 1.5) } };
    movePlayers(S, pl, f, { ...plan, over, dribbler: k }, 0.4, dt);
    atFeet(S, k, gx, gy, far ? 4.8 : 2.8, dt);
    const need = (dist(rq, dest) / PLAN_SPEED) * 1000;
    const ballMs = Math.max(f.d, (dist(S.ballRef.current, dest) / BALL_PACE) * 1000);
    if (need <= ballMs + 150 || pl.carryMs > CARRY_MAX_MS) beginRun(S, pl, f, true);
    moveReferee(S, f, dt);
    return true;
  }

  if (pl.phase === "wait") {
    pl.waitMs += dtMs;
    const r = pl.plan.receiver;
    const b = S.ballRef.current;
    S.ballRef.current = { x: b.x, y: b.y, z: Math.max(0, (b.z || 0) - 9 * dt) };
    const plan = { ...pl.plan, over: { ...pl.plan.over, [r]: { x: b.x, y: b.y } } };
    movePlayers(S, pl, f, plan, 0.3, dt);
    const q = S.posRef.current[r];
    if (!usable(S, f, r) || (q && dist(q, S.ballRef.current) <= RECV_R) || pl.waitMs > WAIT_MAX_MS) {
      if (usable(S, f, r)) {
        logTouch(S, pl.waitMs > WAIT_MAX_MS ? "late_receive" : "receive", r, { waited: pl.waitMs });
        S.holderRef.current = r;
      } else S.holderRef.current = null;
      afterFrame(S, pl, f);
    }
    moveReferee(S, f, dt);
    return true;
  }

  if (pl.phase === "meet") {
    // He keeps it, a touch this way and that, until the challenge comes in
    pl.waitMs += dtMs;
    const [from, to] = f.meet.ids, q = S.posRef.current[to], c = S.posRef.current[from], has = S.holderRef.current === to;
    if (!q || !c || dist(q, c) <= f.meet.r || pl.waitMs > f.meet.max) {
      pl.phase = "enter";
      return true;
    }
    const home = f.over?.[to] || f.ball, a = pl.clock / 520;
    const jink = { x: home.x + Math.cos(a) * 1.1, y: home.y + Math.sin(a * 0.8) * 1.3 }, d = dist(q, jink) || 1;
    const over = { ...f.over, [to]: { ...jink, v: 2.6 }, [from]: { x: q.x, y: q.y, v: SPRINT } };
    movePlayers(S, pl, { ...f, over }, { over: {}, dribbler: to }, 0.4, dt);
    if (has) atFeet(S, to, (jink.x - q.x) / d, (jink.y - q.y) / d, 2.6, dt);
    moveReferee(S, f, dt);
    return true;
  }

  if (pl.phase === "kwait") {
    pl.waitMs += dtMs;
    movePlayers(S, pl, f, pl.plan, 0.4, dt);
    const ctx = S.ctxRef.current;
    let ready = true;
    if (ctx) {
      for (const side of ["home", "away"]) {
        for (const p of ctx.onPitch[side]) {
          const q = S.posRef.current[p.id];
          const t = targetFor(S, p.id, side, f, null, pl.plan);
          if (!q || dist(q, t) > 1.6) {
            ready = false;
            break;
          }
        }
        if (!ready) break;
      }
    }
    if (ready || pl.waitMs > KICKOFF_MAX_MS) pl.phase = "enter";
    moveReferee(S, f, dt);
    return true;
  }

  // run
  pl.t += dtMs;
  const u = clamp(pl.t / pl.dur, 0, 1);
  const remaining = Math.max(0.06, ((1 - u) * pl.dur) / 1000);
  if (pl.plan.takeOn) jockey(S, pl, u);
  movePlayers(S, pl, f, pl.plan, remaining, dt);
  const b0 = pl.segBall;
  const b1 = pl.plan.dest || f.ball || b0;
  const dribbler = pl.plan.dribbler && S.posRef.current[pl.plan.dribbler];
  if (dribbler) {
    runWithBall(S, pl, u, dt);
  } else if (pl.moving) {
    const e = flight(u, f.place ? 0 : f.shot || f.arc > 1 ? 0.12 : 0.42);
    S.ballRef.current = {
      x: b0.x + (b1.x - b0.x) * e,
      y: b0.y + (b1.y - b0.y) * e,
      z: Math.max(0, (b0.z || 0) + ((b1.z || 0) - (b0.z || 0)) * u + (f.arc || 0) * 4 * u * (1 - u)),
    };
  } else if (pl.plan.keeps) {
    const h = pl.plan.keeps;
    const to = f.over[h];
    const q = S.posRef.current[h];
    const d = dist(q, to);
    if (d > 0.3) atFeet(S, h, to.x - q.x, to.y - q.y, 3, dt);
  } else if (f.ball) {
    // A held ball: only its height changes (a throw-in raised overhead), and
    // only once somebody is there to hold it
    const h = S.holderRef.current && S.posRef.current[S.holderRef.current];
    const held = h && dist(h, b0) <= RECV_R + 0.5;
    const z = held ? (b0.z || 0) + ((b1.z || 0) - (b0.z || 0)) * u : S.ballRef.current.z || 0;
    S.ballRef.current = { x: b0.x, y: b0.y, z: Math.max(0, z) };
  }
  moveReferee(S, f, dt);
  if (u >= 1) endRun(S, pl, f);
  return true;
}

/** The man on the ball a step further on his run, and the ball with him. */
function runWithBall(S, pl, u, dt) {
  const id = pl.plan.dribbler;
  const path = pl.plan.path;
  const was = S.posRef.current[id];
  const at = path.far > 0.3 ? alongPath(path, u) : was;
  const ahead = path.far > 0.3 ? alongPath(path, Math.min(1, u + 0.06)) : null;
  S.posRef.current[id] = { x: at.x, y: at.y, down: false, ...(S.posRef.current[id]?.tackle ? { tackle: S.posRef.current[id].tackle } : null) };
  const speed = path.far / Math.max(0.2, pl.dur / 1000);
  const hx = ahead && u < 0.98 ? ahead.x - at.x : path.u.x;
  const hy = ahead && u < 0.98 ? ahead.y - at.y : path.u.y;
  atFeet(S, id, hx, hy, speed, dt);
}

/** The defender being taken on: comes out, holds him up, goes the wrong way and is left behind. */
function jockey(S, pl, u) {
  const { id, at } = pl.plan.takeOn;
  const { u: w, sg, far } = pl.plan.path;
  const q = S.posRef.current[id];
  if (!q) return;
  const left = Math.max(0.12, ((0.5 - u) * pl.dur) / 1000);
  let to;
  if (u < 0.46) to = { ...at, v: clamp(dist(q, at) / left, 1.4, 7.6) };
  else if (u < 0.68) to = { x: at.x + w.y * sg * 1.5, y: at.y - w.x * sg * 1.5, v: 4.2 }; // sold the feint
  else to = { x: at.x + w.x * far * 0.4, y: at.y + w.y * far * 0.4, v: 3.4 }; // turning to chase
  pl.plan.over[id] = to;
}

/**
 * Between scripts (the screen fetching the next minute) the match does not
 * freeze: the man on the ball keeps it and everyone else carries on moving
 * off it. Does nothing after the teams have walked off at half/full time.
 */
export function idleStep(S, dtMs) {
  const ctx = S.ctxRef.current;
  if (!ctx || S.playRef.current || !boxOf(S, "idleRef", true).current) return false;
  const dt = dtMs / 1000;
  boxOf(S, "clockRef", 0).current += dtMs;
  const h = S.holderRef.current;
  const b = S.ballRef.current;
  const poss = (h && sideOf(ctx, h)) || null;
  const f = { mode: "play", poss, ball: b, over: {} };
  const plan = { over: {} };
  const hq = h && S.posRef.current[h];
  const has = hq && usable(S, f, h) && dist(hq, b) < 4;
  // He strolls on with it, upfield and towards the middle
  const dir = (poss && ctx.dirs[poss]) || 1;
  const gk = has && S.slotsRef.current[poss]?.[h]?.role === "GK";
  const walks = has && !gk && dist(hq, b) < 1.5 && (dir > 0 ? hq.x < 88 : hq.x > PITCH_L - 88);
  if (has) {
    plan.over[h] = walks ? { x: hq.x + dir * 1.1, y: hq.y + clamp((CY - hq.y) * 0.05, -0.6, 0.6) } : { x: b.x, y: b.y };
    plan.holdAt = h;
  }
  const an = S.anchorRef.current;
  const ka = Math.min(1, dt * 2);
  S.anchorRef.current = { x: an.x + (b.x - an.x) * ka, y: an.y + (b.y - an.y) * ka };
  movePlayers(S, null, f, plan, 0.5, dt);
  if (walks) atFeet(S, h, dir, 0, 2.4, dt);
  moveReferee(S, f, dt);
  return true;
}
