/**
 * hands.js — one finger and a ring round the player: how a chance you play
 * yourself is controlled. No React here, so the tests can use the same hands.
 *
 * Everything is turned round, like a slingshot: he goes, kicks and dives away
 * from the finger.
 *
 *   out of the ring    he runs the other way, quicker the further out it is. It has to be dragged
 *                      out of it: a finger put down outside moves nobody
 *   back into the ring time slows down and he sets himself: the kick goes from
 *                      the finger through the middle, softer the closer to it.
 *                      Right in the middle, or out of the ring again: never mind
 *   let go of a run    he pulls up, and time slows down until the next touch
 *   let go             the view from behind the ball: touch it where he should strike it
 *   a tap              a shot or a chip, by turns; without the ball a shout for it
 *   two quick taps     a trick with the ball
 *   a tap on a man     the captain tells him what to do (engine/arcadeMinds.js order)
 *   two fingers        nearer or further away (H.zoom)
 *
 * None of the last four, nor a finger held outside the ring, ends the slow motion of
 * a player who has pulled up: only running, aiming at something or a kick does.
 *
 * Without the ball the same pull is a tackle (near the edge of the ring a
 * slide), and for a keeper a dive: across, away from the finger; with the finger
 * pushed up the screen headlong out in front of him, straight back a jump. At a dead ball the pull can start anywhere.
 *
 * Everything is in points on the screen. `c`, what the stage last saw:
 *   { cx, cy  the middle of the ring · toPitch(dx, dy) → { x, y } the way on the pitch (engine/arcade.js frame)
 *     rim(dx, dy)  how far from the middle its edge is that way: it lies on the grass, so it's wider than it's tall
 *     job     "ball" | "tackle" | "dive" | "call" | "dead"
 *     mateAt(x, y)  the id of the man of his there, if he's one to give orders to }
 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hyp = Math.hypot;

export const TAP_MS = 260;
const TWICE_MS = 320; // between the two taps of a trick
const STILL = 14; // a finger that moves less than this hasn't moved
export const LOOK_MS = 4500; // how long the ball waits to be struck
export const SOFTEST = 0.13; // of the ring: closer to the middle than this is no kick at all
const DEAD = new Set(["freekick", "penalty", "corner"]);
export const isDead = (kind) => DEAD.has(kind);
export const isKeeperKind = (kind) => String(kind).startsWith("keeper");
export const isDefending = (kind) => kind === "defend" || kind === "press";
/** The camera a chance is filmed with; `view` is the player's choice for open play, `drill` the one a drill needs; `open`: a dead ball that has been taken and is in play. */
export const cameraFor = (kind, view = "play", drill = null, open = false) => (drill ? drill : isDead(kind) && !open ? "dead" : isKeeperKind(kind) ? "keeper" : view === "behind" ? "behind" : "play");

/** The ring on a w × h screen. */
export const ringSize = (w, h) => clamp(Math.min(w, h) * 0.26, 78, 132);
/** The close-up of the ball where there's no 3D to look through: middle and radius. */
export const ballBox = (w, h) => ({ x: w / 2, y: h * (h > w ? 0.56 : 0.54), r: clamp(Math.min(w, h) * 0.27, 84, 150) });

/** chip: what a kick is (shot | chip), until a tap changes it. */
/** From the middle of the ring to its edge, towards (dx, dy). */
export const rimOf = (H, c, dx, dy) => (c.rim ? c.rim(dx, dy) : H.R);
/** Where the finger is: `d` from the middle, `over` past the edge (−: inside it). */
const from = (H, c, x, y) => {
  const dx = x - c.cx, dy = y - c.cy, d = hyp(dx, dy);
  return { d, over: d - rimOf(H, c, dx, dy) };
};
export const createHands = (R) => ({ R, mode: "idle", key: null, x: 0, y: 0, x0: 0, y0: 0, t0: 0, from: null, run: { x: 0, y: 0 }, chip: false, tapped: -1e9, second: null, look: null, press: [], keys: new Set(), keyPull: null, rest: false, was: false, pinch: null, zoom: 1 });

export function clearHands(H) {
  Object.assign(H, { mode: "idle", key: null, from: null, second: null, look: null, press: [], run: { x: 0, y: 0 }, tapped: -1e9, keyPull: null, rest: false, was: false, pinch: null, zoom: 1 });
  H.keys.clear();
}
/** How much nearer (> 1) or further away two fingers have asked for since the last time. */
export function takeZoom(H) {
  const z = H.zoom;
  H.zoom = 1;
  return z;
}
/** With a finger down that hasn't asked for anything yet: he goes on standing there, and time stays slow. */
const WAITING = new Set(["touch", "off", "spent"]);
/** Shot to chip and back. */
export const switchKick = (H) => (H.chip = !H.chip);
/** Back from the ball to the game, nothing kicked. */
export function neverMind(H) {
  H.look = null;
  H.mode = "idle";
  H.rest = true; // (and a moment to think again)
}

/** Finger down at (x, y). `c` as above, `box`: the ball on the screen ({ x, y, r }) while he's looking at it. */
export function handDown(H, key, x, y, t, c, box) {
  if (H.look) {
    // (a thumb is wider than a ball: a little beside it is its edge)
    if (H.look.key != null || !box || hyp(x - box.x, y - box.y) > Math.max(box.r * 1.75, box.r + 34)) return;
    H.look.key = key;
    H.look.spot = spotOf(x, y, box);
    return;
  }
  if (H.key != null) {
    if (H.second) return;
    H.second = { key, x, y, t, x0: x, y0: y, mate: c.mateAt?.(x, y) ?? null };
    // Two fingers, and the first one hasn't done anything yet: nearer or further away
    if (WAITING.has(H.mode) || (H.mode === "pull" && !moved(H))) H.pinch = { d: Math.max(20, hyp(H.x - x, H.y - y)), on: false };
    return;
  }
  Object.assign(H, { key, x, y, x0: x, y0: y, t0: t, from: null, was: H.rest, rest: false, mate: c.mateAt?.(x, y) ?? null });
  const out = from(H, c, x, y).over > 0;
  if (c.job === "dead") {
    H.mode = "pull";
    if (out) H.from = { x, y };
  } else H.mode = out ? "off" : "touch";
}
const spotOf = (x, y, box) => {
  const dx = (x - box.x) / box.r, dy = (y - box.y) / box.r, d = hyp(dx, dy), k = d > 0.94 ? 0.94 / d : 1;
  return { sx: dx * k, sy: dy * k };
};
const moved = (H) => hyp(H.x - H.x0, H.y - H.y0) > STILL;

export function handMove(H, key, x, y, c, box) {
  if (H.look) {
    if (H.look.key === key && box) H.look.spot = spotOf(x, y, box);
    return;
  }
  if (H.pinch && (key === H.key || key === H.second?.key)) {
    const o = key === H.key ? H : H.second;
    o.x = x;
    o.y = y;
    const d = Math.max(20, hyp(H.x - H.second.x, H.y - H.second.y));
    if (!H.pinch.on && Math.abs(d - H.pinch.d) < 10) return;
    if (H.pinch.on) H.zoom *= d / H.pinch.d;
    else H.mode = "spent";
    H.pinch.on = true;
    H.pinch.d = d;
    return;
  }
  if (key !== H.key) return;
  H.x = x;
  H.y = y;
  if (c.job === "dead" || H.mode === "spent") return;
  const over = from(H, c, x, y).over;
  if ((H.mode === "run" || H.mode === "off") && over < -H.R * 0.02) H.mode = "pull";
  else if ((H.mode === "touch" || H.mode === "pull") && over > H.R * 0.06) H.mode = "run";
}

/** Finger up. */
export function handUp(H, key, t, c) {
  if (H.look) {
    if (H.look.key === key) strikeNow(H);
    return;
  }
  if (H.second?.key === key) {
    // (another finger while the first one aims or runs)
    const s = H.second;
    H.second = null;
    if (!H.pinch?.on && t - s.t < TAP_MS && hyp(s.x - s.x0, s.y - s.y0) <= STILL) tap(H, t, c, s.mate);
    H.pinch = null;
    return;
  }
  if (key !== H.key) return;
  const wait = WAITING.has(H.mode), pinched = !!H.pinch?.on || H.mode === "spent";
  H.key = null;
  H.second = H.pinch = null;
  H.rest = true;
  if (pinched) H.rest = H.was;
  else if (t - H.t0 < TAP_MS && !moved(H)) {
    H.rest = H.was; // (a tap changes nothing about that)
    tap(H, t, c, H.mate);
  } else if (wait && !(H.mode === "touch" && moved(H))) H.rest = H.was; // (held somewhere, and nothing asked for)
  else if (H.mode === "pull" || (H.mode === "touch" && moved(H))) {
    const p = pullOf(H, c);
    if (p.on) letGo(H, p, t, c);
  }
  if (!H.look) H.mode = "idle";
}
/** On one of his men: an order. Else, with the ball or a kick to take: the other sort of kick, and twice a trick. Without it, a shout. */
function tap(H, t, c, mate = null, side = 0) {
  if (mate != null) return void H.press.push({ type: "order", id: mate });
  if (c.job !== "ball" && c.job !== "dead") return void H.press.push({ type: "call" });
  switchKick(H);
  if (c.job === "ball" && t - H.tapped < TWICE_MS) {
    H.press.push({ type: "skill", y: side });
    H.tapped = -1e9;
  } else H.tapped = t;
}

/** The sling as it is: { dx, dy (the way it points, on the screen), power 0..1, on (enough to count) } */
export function pullOf(H, c) {
  if (H.keyPull) return { dx: H.keyPull.dx, dy: H.keyPull.dy, power: H.keyPull.power, on: true };
  const dx = (H.from ? H.from.x : c.cx) - H.x, dy = (H.from ? H.from.y : c.cy) - H.y, d = hyp(dx, dy), k = d / (c.job === "dead" ? H.R : rimOf(H, c, dx, dy)); // (a dead ball's ring takes in the ball and the man behind it: there the pull has the usual length, whatever size that is)
  return d < 1 ? { dx: 0, dy: -1, power: 0, on: false } : { dx: dx / d, dy: dy / d, power: clamp((k - SOFTEST) / (0.94 - SOFTEST), 0, 1), on: k >= SOFTEST };
}
/** Which way that is on the pitch. */
export const pointed = (p, c) => {
  const q = c.toPitch(p.dx, p.dy);
  return { du: q.x, dv: q.y };
};

/** What a keeper's pull is: "jump" (the finger straight back) | "forward" (pushed up the screen) | "side". On the keys it's the arrow itself. */
export function diveOf(H, p) {
  const back = H.keyPull ? p.dy : -p.dy; // (1: the finger is right below the ring)
  return back > 0.92 ? "jump" : back < -0.62 ? "forward" : "side";
}

function letGo(H, p, t, c) {
  const way = pointed(p, c);
  H.rest = false; // (he has done something: it goes on)
  if (c.job === "ball" || c.job === "dead") {
    H.look = { ...way, power: p.power, t0: t, key: null, spot: null };
    H.mode = "look";
  } else if (c.job === "tackle") H.press.push({ type: "lunge", ...way, power: p.power });
  else if (c.job === "dive") {
    // Across is across; up the screen is up in the goal
    const right = c.toPitch(1, 0).y >= 0 ? 1 : -1, hard = 0.35 + p.power * 0.65, sort = diveOf(H, p);
    if (sort === "jump") return void H.press.push({ type: "dive", jump: true, y: 0, z: 1, power: p.power });
    if (sort === "forward") {
      const q = c.toPitch(p.dx, -Math.abs(p.dy));
      return void H.press.push({ type: "dive", fwd: true, du: q.x, dv: q.y, y: 0, z: 0, power: p.power });
    }
    H.press.push({ type: "dive", y: clamp(p.dx * right * hard * 1.15, -1, 1), z: clamp(0.12 - p.dy * hard * 1.05, 0, 1), power: p.power });
  } else H.press.push({ type: "call" });
}
function strikeNow(H) {
  const l = H.look, s = l.spot || { sx: 0, sy: 0 };
  H.press.push({ type: "kick", du: l.du, dv: l.dv, power: l.power, sx: s.sx, sy: s.sy, chip: H.chip, to: l.to });
  neverMind(H);
  H.rest = false;
}

/** In words, what striking it there does. */
export function strikeWords(spot, type, chip = false) {
  const { sx = 0, sy = 0 } = spot || {}, out = [];
  if (Math.abs(sx) > 0.22) out.push(`${Math.abs(sx) > 0.62 ? "Big bend" : "Bends"} ${sx > 0 ? "left" : "right"}`);
  if (chip) out.push(type === "shot" ? (sy > 0.35 ? "dinked up high" : sy < -0.35 ? "dinked low" : "dinked over the keeper") : type === "cross" ? "hung up high" : "lifted");
  else if (type === "cross") out.push(sy <= -0.35 ? "low and hard" : sy > 0.4 ? "hung up high" : "head height");
  else if (type === "pass" || type === "space") out.push(sy > 0.35 ? "lifted" : "along the ground");
  else out.push(sy > 0.6 ? "right up high" : sy > 0.22 ? "rising" : sy < -0.55 ? "along the grass" : sy < -0.2 ? "kept down" : out.length ? "medium height" : "Clean strike");
  const s = out.join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** How fast he goes for a finger this far from the middle, 0..1: a walk at the ring, flat out about as far out again. */
export const paceAt = (d, R) => clamp(0.32 + (0.68 * (d - R)) / (R * 0.8), 0.32, 1);

/** This frame's input for stepArcade. */
export function readHands(H, t, c) {
  if (H.look && (t - H.look.t0 > LOOK_MS || (c.job !== "ball" && c.job !== "dead"))) {
    // (he thought about it for too long, or the ball has gone)
    if (c.job === "ball" || c.job === "dead") strikeNow(H);
    else neverMind(H);
  }
  const out = { x: 0, y: 0, press: H.press, aiming: false, striking: !!H.look, resting: (H.key == null ? H.rest : H.was && WAITING.has(H.mode)) && !H.look && !H.keyPull && !wayOf(H) };
  H.press = [];
  // (held still in the ring he sets himself; one that's on its way out of it doesn't)
  if (H.mode === "touch" && t - H.t0 > TAP_MS + 60) H.mode = "pull";
  if (H.mode === "run") {
    const dx = c.cx - H.x, dy = c.cy - H.y, d = hyp(dx, dy) || 1, k = paceAt(d - rimOf(H, c, dx, dy) + H.R, H.R), q = c.toPitch(dx, dy);
    H.run = { x: q.x * k, y: q.y * k };
    Object.assign(out, H.run);
  } else if (H.mode === "pull" || H.mode === "touch" || H.look) {
    out.aiming = H.mode === "pull";
    // (he keeps going the way he was, unless he's setting himself)
    if (c.job === "ball" || (c.job === "tackle" && H.mode === "pull")) Object.assign(out, { x: H.run.x * 0.7, y: H.run.y * 0.7 });
  } else H.run = { x: 0, y: 0 };
  if (H.keys.size || H.keyPull) keysInput(H, t, c, out);
  return out;
}

// ── A keyboard, for a browser or a tablet with one ───────────────────────────
// (the arrows say where he goes: nothing is turned round here)
export const MOVES = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
const wayOf = (H) => {
  let x = 0, y = 0;
  H.keys.forEach((k) => MOVES[k] && ((x += MOVES[k][0]), (y += MOVES[k][1])));
  const d = hyp(x, y);
  return d ? { dx: x / d, dy: y / d } : null;
};
export function keyDown(H, k, t, c) {
  if (MOVES[k] || k === "shift") {
    H.keys.add(k);
    H.rest = false;
    if (H.look) {
      const w = wayOf(H);
      H.look.spot = w ? { sx: w.dx * 0.6, sy: w.dy * 0.6 } : H.look.spot;
    }
    return true;
  }
  if (k === " ") {
    if (H.look) strikeNow(H);
    else if (!H.keyPull && H.key == null) {
      const w = wayOf(H) || H.last || { dx: c.job === "dead" ? 0 : 1, dy: c.job === "dead" ? -1 : 0 };
      H.keyPull = { ...w, power: 0.05, t };
      H.mode = "pull";
    }
    return true;
  }
  if (k === "q" || k === "c") {
    switchKick(H);
    return true;
  }
  if (k === "escape" && H.look) {
    neverMind(H);
    return true;
  }
  if (k === "k" || k === "e") {
    if (c.job === "ball") H.press.push({ type: "skill", y: c.toPitch(H.keys.has("a") || H.keys.has("arrowleft") ? -1 : 1, 0).y });
    else H.press.push({ type: "call" });
    return true;
  }
  return false;
}
export function keyUp(H, k, t, c) {
  H.keys.delete(k);
  if (MOVES[k] && !H.look && !wayOf(H)) H.rest = true;
  if (k === " " && H.keyPull) {
    const p = pullOf(H, c);
    H.keyPull = null;
    letGo(H, p, t, c);
    if (!H.look) H.mode = "idle";
  }
}
function keysInput(H, t, c, out) {
  const w = wayOf(H);
  if (H.keyPull) {
    // the arrows turn it, the space bar loads it
    if (w) Object.assign(H.keyPull, w);
    H.keyPull.power = clamp((t - H.keyPull.t) / 1000, 0.05, 1);
    out.aiming = true;
    return;
  }
  if (w && !H.look && H.key == null) {
    H.last = w;
    // (Shift: flat out)
    const q = c.toPitch(w.dx, w.dy), k = H.keys.has("shift") ? 1 : 0.72;
    H.run = { x: q.x * k, y: q.y * k };
    Object.assign(out, H.run);
  }
}

/**
 * A direction on the screen → the same one on the grass, for any camera:
 * `at(u, v)` says where a place on the pitch is on the screen, (u, v) is the
 * player. The local map between the two is turned round.
 */
export const screenToPitch = (at, u, v) => groundAt(at, u, v).toPitch;
/** The same, with the scale: { toPitch, metres(dx, dy) of grass per point of screen that way, scale: points per metre where it's widest }. */
export function groundAt(at, u, v) {
  const p = at(u, v), a = at(u + 0.6, v), b = at(u, v + 0.6), none = { toPitch: (dx, dy) => unit(-dy, dx), metres: null, scale: 0 };
  if (!p || !a || !b) return none;
  const xu = (a[0] - p[0]) / 0.6, yu = (a[1] - p[1]) / 0.6, xv = (b[0] - p[0]) / 0.6, yv = (b[1] - p[1]) / 0.6, det = xu * yv - xv * yu;
  if (Math.abs(det) < 1e-6) return none;
  const back = (dx, dy) => [(dx * yv - dy * xv) / det, (dy * xu - dx * yu) / det], s = xu * xu + yu * yu + xv * xv + yv * yv;
  return {
    toPitch: (dx, dy) => unit(...back(dx, dy)),
    metres: (dx, dy) => hyp(...back(dx, dy)) / (hyp(dx, dy) || 1),
    scale: Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2),
  };
}
const unit = (x, y) => {
  const d = hyp(x, y) || 1;
  return { x: x / d, y: y / d };
};
