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
 *   wait  — if the receiver is still short when the ball stops, the ball sits
 *           until he arrives; only then does possession change hands.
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
 * State lives in ref-like boxes ({ current }) so MatchPitch can share them
 * with its renderer; tests use plain boxes (see createPitchRefs).
 */
import { PITCH_L, PITCH_W, buildSlotTable, shapeTarget } from "./choreographer";

/**
 * Pitch time runs this much faster than the clock on the wall at the 1x
 * setting (MatchPitch multiplies by it). Motion is modelled at real speeds —
 * 8.4 m/s sprints, 28 m/s passes — and played a little quick, as broadcast
 * highlights are, so a match at the default highlight level fits in a few
 * minutes without players or the ball moving at impossible speeds.
 */
export const PLAYBACK_PACE = 1.25;
export const KICK_R = 0.9; // the kicker's feet must be this close to the ball
export const RECV_R = 1.2; // a receiver controls the ball within this
const NEAR_R = 3.2; // "standing over the ball" for set-piece set-up
const SPRINT = 8.4; // m/s, top speed of a scripted run
const PLAN_SPEED = 7.2; // m/s, what a pass is timed against
const DIVE = 11.5; // m/s, a keeper's dive / a sliding block
const DRIBBLE = 6.2; // m/s, running with the ball
const BALL_PACE = 28; // m/s, the fastest a pass travels (shots are not capped)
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
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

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
  return shapeTarget(slot, ctx.dirs[side], anchor || frame.ball, frame.poss === side, frame.mode === "kickoff" ? "kickoff" : "play");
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

const NO_IDLE = new Set(["halftime", "fulltime", "shootout_start", "shootout_kick", "shootout_end"]);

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
  let receiver = null;
  const preIds = Object.keys(pre);
  if (f.to !== undefined) {
    receiver = f.to && usable(S, f, f.to) ? f.to : null;
  } else if (f.interceptBy) {
    // A defender reads it: whoever of that side is nearest steps in
    const busy = [...Object.keys(f.over || {}), ...preIds];
    const p = nearestOf(S, f, ctx.onPitch[f.interceptBy] || [], b1, { exclude: busy }) || nearestOf(S, f, ctx.onPitch[f.interceptBy] || [], b1);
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
      const best = nearestOf(S, f, mates, b1, { exclude: [...(kicker ? [String(kicker)] : []), ...busy] });
      if (best) {
        if (!receiver) receiver = best.id;
        else if (dist(pos(receiver), b1) > dist(pos(best.id), b1) + 10) receiver = best.id;
      }
    }
  }
  const dribble = !!(receiver && receiver === kicker && travel < 9 && !(f.arc > 1));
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
  plan.dest = dest;
  if (dribble) {
    plan.dribbler = kicker;
    plan.over[kicker] = { x: dest.x, y: dest.y };
    dur = Math.max(dur, (travel / DRIBBLE) * 1000);
  } else if (receiver) {
    const want = f.over?.[receiver];
    const target = { x: dest.x, y: dest.y, down: !!want?.down };
    plan.over[receiver] = target;
    const need = (dist(pos(receiver), dest) / speedFor(target)) * 1000;
    dur = Math.max(dur, need + 60);
  }
  plan.receiver = receiver;
  // A 40 m pass is not played in 0.7 s
  plan.ballMs = ballFree && !dribble ? (dist(b0, dest) / BALL_PACE) * 1000 : 0;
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
  const f = frames[pl.idx];
  const prevF = pl.idx > 0 ? frames[pl.idx - 1] : null;
  const ov = S.ovRef.current;
  // The referee places the ball on the spot; it never rolls back on its own
  if ((f.spot || f.mode === "kickoff" || (f.mode === "set" && (!prevF || prevF.mode !== "set"))) && f.ball && !f.kick && !f.place) {
    S.ballRef.current = { ...f.ball };
  }
  pl.segBall = { ...S.ballRef.current };
  if (f.snap) {
    placeAll(S, f);
    S.anchorRef.current = { x: f.ball.x, y: f.ball.y };
  }
  if (f.spawn) Object.entries(f.spawn).forEach(([pid, p]) => (S.posRef.current[pid] = { x: p.x, y: p.y, down: false }));
  if (f.hide) f.hide.forEach((id) => S.hiddenRef.current.add(id));

  const priorHolder = S.holderRef.current;
  // Under 0.8 m the ball counts as held where it is (it does not creep)
  const moving = !!f.ball && dist(S.ballRef.current, f.ball) > 0.8;
  pl.moving = moving;
  pl.kicker = moving && !f.place && !f.deflect ? chooseKicker(S, f, priorHolder, pl) : null;
  pl.pre = lookahead(S, pl);
  if (!moving) {
    if (f.mode && f.mode !== "play") S.holderRef.current = f.carrier || null;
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
  ov.flag = f.flag || null;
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
  if (pl.moving && f.ball && !f.place) {
    const { plan, dur } = planRun(S, f, pl.kicker, pl.pre);
    // The receiver is still well short: rather than roll the ball in slow
    // motion, the man on it carries it on and releases it when the run is on
    const k = pl.kicker;
    const kq = k && S.posRef.current[k];
    const ballMs = Math.max(f.d, plan.ballMs || 0);
    if (!released && plan.receiver && !plan.dribbler && k && plan.receiver !== k && !f.shot && !f.setPiece && dur > ballMs + 450 && kq && dist(kq, S.ballRef.current) <= KICK_R) {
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
    if (h && usable(S, f, h) && !f.over?.[h] && f.mode !== "celebrate" && f.mode !== "walkoff") {
      const b = S.ballRef.current;
      pl.plan.over[h] = { x: b.x, y: b.y };
      pl.plan.holdAt = h;
    }
    pl.dur = Math.max(10, f.d);
  }
  if (pl.kicker) logTouch(S, "kick", pl.kicker, { setPiece: !!f.setPiece, frameKind: f.shot ? "shot" : "pass" });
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
  if (f.mode === "kickoff" && !f.snap) {
    pl.phase = "kwait";
    pl.waitMs = 0;
    return;
  }
  pl.phase = "enter";
}

/**
 * The other side is to have the ball but one of ours is on it and none of
 * theirs is near: rather than a man jogging 25 m to take it off him, he plays
 * it and it is cut out — a pass inserted before the frame, struck by the man
 * on the ball and intercepted by the nearest opponent stepping in.
 */
function looseBall(S, pl) {
  const ctx = S.ctxRef.current;
  const f = pl.script.frames[pl.idx];
  if (!ctx || !f || !f.ball || f.kick || f.place || f.deflect || f.setPiece || f.shot || !f.poss || (f.mode && f.mode !== "play")) return;
  const b = S.ballRef.current;
  if (dist(b, f.ball) <= 0.8) return;
  const h = S.holderRef.current;
  const hq = h && S.posRef.current[h];
  if (!hq || !usable(S, f, h) || sideOf(ctx, h) === f.poss || dist(hq, b) > KICK_R) return;
  const busy = [...Object.keys(f.over || {}), ...Object.keys(pl.pre || {})];
  const p = nearestOf(S, f, ctx.onPitch[f.poss] || [], b, { exclude: busy });
  const q = p && S.posRef.current[p.id];
  if (!q || dist(q, b) < 7) return;
  const at = { x: clamp(q.x + (b.x - q.x) * 0.35, 1, PITCH_L - 1), y: clamp(q.y + (b.y - q.y) * 0.35, 1, PITCH_W - 1), z: 0 };
  const cut = { d: 600, ball: at, arc: 0.3, poss: f.poss, mode: "play", over: {}, kick: h, to: p.id, carrier: p.id, loose: true };
  const frames = pl.script.frames.slice();
  frames.splice(pl.idx, 0, cut);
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

function gateTargets(S, pl, f) {
  const over = {};
  const kicker = pl.kicker;
  const ball = S.ballRef.current;
  if (kicker) {
    const dx = f.ball.x - ball.x;
    const dy = f.ball.y - ball.y;
    const dd = Math.hypot(dx, dy) || 1;
    const settled = !f.setPiece || pl.near.id !== kicker || pl.near.ms >= settleMs(f);
    const back = settled ? 0.35 : 1.6;
    over[kicker] = { x: ball.x - (dx / dd) * back, y: ball.y - (dy / dd) * back, approach: true };
  }
  if (f.ready) Object.entries(f.ready).forEach(([id, p]) => usable(S, f, id) && (over[id] = p));
  return over;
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
  if (f.ready && pl.gateMs < READY_MAX_MS) {
    for (const [id, p] of Object.entries(f.ready)) {
      const r = S.posRef.current[id];
      if (usable(S, f, id) && r && dist(r, p) > 1.5) return false;
    }
  }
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
  if (f.mode === "kickoff") return shapeTarget(slot, dir, anchor || f.ball, f.poss === side, "kickoff");
  const inPoss = !!f.poss && f.poss === side;
  const base = shapeTarget(slot, dir, anchor || f.ball, inPoss, "play");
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
    if (tg.approach) v = d > 2 ? SPRINT : Math.max(1.6, d * 3);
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
    S.posRef.current[pid] = {
      x: d > 0.001 ? cur.x + (dx / d) * step : cur.x,
      y: d > 0.001 ? cur.y + (dy / d) * step : cur.y,
      down: !!(f.over?.[pid]?.down && d < 3),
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
    const ahead = hd > 9 ? 1.2 : 0;
    const over = { ...plan.over, [k]: { x: kq.x + (hx / hd) * ahead, y: kq.y + (hy / hd) * ahead } };
    movePlayers(S, pl, f, { ...plan, over, dribbler: k }, 0.4, dt);
    const nq = S.posRef.current[k];
    S.ballRef.current = { x: nq.x + (hx / hd) * 0.5, y: nq.y + (hy / hd) * 0.5, z: 0 };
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
  movePlayers(S, pl, f, pl.plan, remaining, dt);
  const b0 = pl.segBall;
  const b1 = pl.plan.dest || f.ball || b0;
  const dribbler = pl.plan.dribbler && S.posRef.current[pl.plan.dribbler];
  if (dribbler) {
    const hx = b1.x - dribbler.x;
    const hy = b1.y - dribbler.y;
    const hd = Math.hypot(hx, hy) || 1;
    const lead = Math.min(0.6, hd);
    S.ballRef.current = { x: dribbler.x + (hx / hd) * lead, y: dribbler.y + (hy / hd) * lead, z: 0 };
  } else if (pl.moving) {
    const e = easeInOut(u);
    S.ballRef.current = {
      x: b0.x + (b1.x - b0.x) * e,
      y: b0.y + (b1.y - b0.y) * e,
      z: Math.max(0, (b0.z || 0) + ((b1.z || 0) - (b0.z || 0)) * u + (f.arc || 0) * 4 * u * (1 - u)),
    };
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
  if (h && usable(S, f, h) && dist(S.posRef.current[h] || b, b) < 4) {
    plan.over[h] = { x: b.x, y: b.y };
    plan.holdAt = h;
  }
  const an = S.anchorRef.current;
  const ka = Math.min(1, dt * 2);
  S.anchorRef.current = { x: an.x + (b.x - an.x) * ka, y: an.y + (b.y - an.y) * ka };
  movePlayers(S, null, f, plan, 0.5, dt);
  moveReferee(S, f, dt);
  return true;
}
