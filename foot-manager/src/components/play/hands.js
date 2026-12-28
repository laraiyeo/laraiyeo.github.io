/**
 * hands.js — one finger and a ring round the player: how a chance you play
 * yourself is controlled. No React here, so the tests can use the same hands.
 *
 *   outside the ring   he runs that way, flat out the further the finger is
 *   back into the ring a slingshot: the kick goes from where the finger is now
 *                      towards where it came in, and the closer it gets to the
 *                      middle the harder. Time slows down. Out again: never mind
 *   let go             the ball, close up: touch it where he should strike it
 *   a quick tap        a trick with the ball; without it, a shout for it
 *
 * Without the ball the same pull is a tackle (deep: a slide), and for a
 * keeper a dive. At a dead ball the pull can start anywhere.
 *
 * Everything is in points on the screen. `view` for readHands:
 *   { cx, cy  the middle of the ring · toPitch(dx, dy) → { x, y } the way on the pitch (engine/arcade.js frame)
 *     job     "ball" | "tackle" | "dive" | "call" | "dead" }
 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hyp = Math.hypot;

export const TAP_MS = 260;
export const LOOK_MS = 4500; // how long the ball waits to be struck
const DEAD = new Set(["freekick", "penalty", "corner"]);
export const isDead = (kind) => DEAD.has(kind);
export const isKeeperKind = (kind) => String(kind).startsWith("keeper");
export const isDefending = (kind) => kind === "defend" || kind === "press";
/** The camera a chance is filmed with; `view` is the player's choice for open play, `drill` the one a drill needs. */
export const cameraFor = (kind, view = "play", drill = null) => (drill ? drill : isDead(kind) ? "dead" : isKeeperKind(kind) ? "keeper" : view === "behind" ? "behind" : "play");

/** The ring on a w × h screen. */
export const ringSize = (w, h) => clamp(Math.min(w, h) * 0.26, 78, 132);
/** The close-up of the ball: middle and radius. */
export const ballBox = (w, h) => ({ x: w / 2, y: h * (h > w ? 0.56 : 0.54), r: clamp(Math.min(w, h) * 0.27, 84, 150) });

export const createHands = (R) => ({ R, mode: "idle", key: null, x: 0, y: 0, x0: 0, y0: 0, t0: 0, ax: 0, ay: 0, run: { x: 0, y: 0 }, second: null, look: null, press: [], keys: new Set(), keyPull: null });

export function clearHands(H) {
  Object.assign(H, { mode: "idle", key: null, second: null, look: null, press: [], run: { x: 0, y: 0 }, keyPull: null });
  H.keys.clear();
}

/** Finger down at (x, y). `c`: { cx, cy, job } as last seen, `box`: the ball's close-up. */
export function handDown(H, key, x, y, t, c, box) {
  if (H.look) {
    if (H.look.key != null) return;
    const d = hyp(x - box.x, y - box.y) / box.r;
    if (d > 1.45) {
      // off the ball: he has changed his mind
      H.look = null;
      H.mode = "idle";
      return;
    }
    H.look.key = key;
    H.look.spot = spotOf(x, y, box);
    return;
  }
  if (H.key != null) {
    if (!H.second) H.second = { key, x, y, t };
    return;
  }
  Object.assign(H, { key, x, y, x0: x, y0: y, t0: t });
  if (c.job === "dead") H.mode = "pull";
  else H.mode = hyp(x - c.cx, y - c.cy) > H.R ? "run" : "touch";
  H.ax = x;
  H.ay = y;
}
const spotOf = (x, y, box) => {
  const dx = (x - box.x) / box.r, dy = (y - box.y) / box.r, d = hyp(dx, dy), k = d > 0.94 ? 0.94 / d : 1;
  return { sx: dx * k, sy: dy * k };
};

/** Where the way from (x0, y0) to (x1, y1) comes into a ring of R round 0,0. */
function edge(x0, y0, x1, y1, R) {
  const dx = x1 - x0, dy = y1 - y0, a = dx * dx + dy * dy, b = x0 * dx + y0 * dy, q = b * b - a * (x0 * x0 + y0 * y0 - R * R);
  if (a > 1 && q > 0 && hyp(x0, y0) > R) {
    const t = (-b - Math.sqrt(q)) / a;
    if (t >= 0 && t <= 1) return [x0 + dx * t, y0 + dy * t];
  }
  const k = R / Math.max(1, hyp(x1, y1));
  return [x1 * k, y1 * k];
}

export function handMove(H, key, x, y, c, box) {
  if (H.look) {
    if (H.look.key === key) H.look.spot = spotOf(x, y, box);
    return;
  }
  if (key !== H.key) return;
  const px = H.x, py = H.y;
  H.x = x;
  H.y = y;
  if (c.job === "dead") return;
  const d = hyp(x - c.cx, y - c.cy);
  if (H.mode === "run" && d < H.R * 0.98) {
    // Into the ring: that's where the sling hangs from. A quick finger may have
    // crossed half of it since we last looked, so it's worked out along its way
    H.mode = "pull";
    const [ax, ay] = edge(px - c.cx, py - c.cy, x - c.cx, y - c.cy, H.R);
    H.ax = c.cx + ax;
    H.ay = c.cy + ay;
  } else if (H.mode === "touch" && hyp(x - H.x0, y - H.y0) > 14) H.mode = d > H.R * 1.05 ? "run" : "pull";
  else if (H.mode === "pull" && d > H.R * 1.08) H.mode = "run";
}

/** Finger up. */
export function handUp(H, key, t, c) {
  if (H.look) {
    if (H.look.key === key) strikeNow(H);
    return;
  }
  if (H.second?.key === key) {
    if (t - H.second.t < TAP_MS) tap(H, H.second.x, c);
    H.second = null;
    return;
  }
  if (key !== H.key) return;
  H.key = null;
  if (H.mode === "touch") {
    if (t - H.t0 < TAP_MS) tap(H, H.x0, c);
  } else if (H.mode === "pull") {
    const p = pullOf(H, c);
    if (p.power >= 0.09) letGo(H, p, t, c);
    else if (t - H.t0 < TAP_MS && c.job !== "dead") tap(H, H.x0, c);
  }
  if (!H.look) H.mode = "idle";
}
const tap = (H, x, c) => H.press.push(c.job === "ball" ? { type: "skill", y: c.toPitch ? c.toPitch(x - c.cx, 0).y : 0 } : { type: "call" });

/** The sling as it is: { dx, dy (the way it points, on the screen), power 0..1 } */
export function pullOf(H, c) {
  if (H.keyPull) return { dx: H.keyPull.dx, dy: H.keyPull.dy, power: H.keyPull.power };
  const dx = H.ax - H.x, dy = H.ay - H.y, d = hyp(dx, dy), full = H.R * (c.job === "dead" ? 1.25 : 0.95);
  return d < 1 ? { dx: 0, dy: -1, power: 0 } : { dx: dx / d, dy: dy / d, power: clamp(d / full, 0, 1) };
}
/** Which way that is on the pitch. */
export const pointed = (p, c) => {
  const q = c.toPitch(p.dx, p.dy);
  return { du: q.x, dv: q.y };
};

function letGo(H, p, t, c) {
  const way = pointed(p, c);
  if (c.job === "ball" || c.job === "dead") {
    H.look = { ...way, power: p.power, t0: t, key: null, spot: null };
    H.mode = "look";
  } else if (c.job === "tackle") H.press.push({ type: "lunge", ...way, power: p.power });
  else if (c.job === "dive") {
    // Across is across; up the screen is up in the goal
    const right = c.toPitch(1, 0).y >= 0 ? 1 : -1, hard = 0.35 + p.power * 0.65;
    H.press.push({ type: "dive", y: clamp(p.dx * right * hard * 1.15, -1, 1), z: clamp(0.12 - p.dy * hard * 1.05, 0, 1), power: p.power });
  } else H.press.push({ type: "call" });
}
function strikeNow(H) {
  const l = H.look, s = l.spot || { sx: 0, sy: 0 };
  H.press.push({ type: "kick", du: l.du, dv: l.dv, power: l.power, sx: s.sx, sy: s.sy });
  H.look = null;
  H.mode = "idle";
}

/** This frame's input for stepArcade. */
export function readHands(H, t, c) {
  if (H.look && (t - H.look.t0 > LOOK_MS || (c.job !== "ball" && c.job !== "dead"))) {
    // (he thought about it for too long, or the ball has gone)
    if (c.job === "ball" || c.job === "dead") strikeNow(H);
    else (H.look = null), (H.mode = "idle");
  }
  const out = { x: 0, y: 0, press: H.press, aiming: false, striking: !!H.look };
  H.press = [];
  if (H.mode === "run") {
    const dx = H.x - c.cx, dy = H.y - c.cy, d = hyp(dx, dy) || 1, k = clamp(0.55 + (0.45 * (d - H.R)) / (H.R * 0.7), 0.55, 1), q = c.toPitch(dx, dy);
    H.run = { x: q.x * k, y: q.y * k };
    Object.assign(out, H.run);
  } else if (H.mode === "pull" || H.look) {
    out.aiming = H.mode === "pull";
    // (he keeps going the way he was, unless he's setting himself)
    if (c.job === "ball" || c.job === "tackle") Object.assign(out, { x: H.run.x * 0.8, y: H.run.y * 0.8 });
  } else if (H.mode === "touch") {
    if (t - H.t0 > TAP_MS) {
      H.mode = "pull";
      out.aiming = true;
    }
    if (c.job === "ball") Object.assign(out, { x: H.run.x * 0.8, y: H.run.y * 0.8 });
  } else H.run = { x: 0, y: 0 };
  if (H.keys.size || H.keyPull) keysInput(H, t, c, out);
  return out;
}

// ── A keyboard, for a browser or a tablet with one ───────────────────────────
export const MOVES = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
const wayOf = (H) => {
  let x = 0, y = 0;
  H.keys.forEach((k) => MOVES[k] && ((x += MOVES[k][0]), (y += MOVES[k][1])));
  const d = hyp(x, y);
  return d ? { dx: x / d, dy: y / d } : null;
};
export function keyDown(H, k, t, c) {
  if (MOVES[k]) {
    H.keys.add(k);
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
      H.keyPull = { ...w, power: 0.1, t };
      H.mode = "pull";
    }
    return true;
  }
  if (k === "k" || k === "e") {
    tap(H, c.cx + (H.keys.has("a") || H.keys.has("arrowleft") ? -1 : 1), c);
    return true;
  }
  return false;
}
export function keyUp(H, k, t, c) {
  H.keys.delete(k);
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
    H.keyPull.power = clamp((t - H.keyPull.t) / 1000, 0.1, 1);
    out.aiming = true;
    return;
  }
  if (w && !H.look && H.key == null) {
    H.last = w;
    const q = c.toPitch(w.dx, w.dy);
    H.run = { x: q.x, y: q.y };
    Object.assign(out, H.run);
  }
}

/**
 * A direction on the screen → the same one on the grass, for any camera:
 * `at(u, v)` says where a place on the pitch is on the screen, (u, v) is the
 * player. The local map between the two is turned round.
 */
export function screenToPitch(at, u, v) {
  const p = at(u, v), a = at(u + 0.6, v), b = at(u, v + 0.6);
  if (!p || !a || !b) return (dx, dy) => unit(-dy, dx);
  const xu = a[0] - p[0], yu = a[1] - p[1], xv = b[0] - p[0], yv = b[1] - p[1], det = xu * yv - xv * yu;
  if (Math.abs(det) < 1e-6) return (dx, dy) => unit(-dy, dx);
  return (dx, dy) => unit((dx * yv - dy * xv) / det, (dy * xu - dx * yu) / det);
}
const unit = (x, y) => {
  const d = hyp(x, y) || 1;
  return { x: x / d, y: y / d };
};
