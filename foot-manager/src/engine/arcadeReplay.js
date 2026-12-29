/**
 * The replay of a goal scored in a chance you play yourself (engine/arcade.js).
 *
 *   createRecorder(A)       keeps the last seconds of a chance while it's played
 *   record(rec, A, S)       after every step (S: the refs writeRefs has just filled)
 *   cutClip(rec, A)         the goal as a clip, or null when there's none in it
 *   writeClip(clip, t, S)   puts everybody where they were at a moment of it
 *   directClip(clip)        which pictures it's shown in, and how fast
 *   filmClip(...)           where the camera is for each of them
 *
 * It goes by the time of play, not the clock on the wall: however long he
 * took to aim, the replay runs as the move did. A clip is some 15 to 40 KB and is never
 * part of a save: it's gone with the match.
 */
const EVERY = 0.045; // seconds of play between two pictures (what's between them is worked out)
const KEEP = 13; // seconds
const FRAMES = Math.ceil(KEEP / EVERY) + 40;
const DOWN = 1, AIMS = 2, WATCH = 4;
const HEAD = 5; // the ball (x, y, z) and the referee (x, y), then everybody's x and y
const L = 105, W = 68;
const cm = (v) => Math.max(-32000, Math.min(32000, Math.round((v || 0) * 100)));
const lerp = (a, b, q) => a + (b - a) * q;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createRecorder(A) {
  const n = A.ps.length;
  return {
    n, size: HEAD + n * 2, at: 0, count: 0, last: -9, heard: null, base: 0, raw: 0,
    ids: A.ps.map((p) => p.id),
    t: new Float32Array(FRAMES), xy: new Int16Array(FRAMES * (HEAD + n * 2)), flags: new Uint8Array(FRAMES * n), who: new Uint8Array(FRAMES),
    acts: new Array(FRAMES).fill(null), events: [],
  };
}

export function record(rec, A, S) {
  // (a dead ball's clock starts again as it's struck; the replay's goes on)
  if (A.t < rec.raw - 1e-6) rec.base += rec.raw - A.t + 0.016;
  rec.raw = A.t;
  const t = rec.base + A.t;
  // (writeRefs has just handed the touches on: A.heard is what it heard)
  const news = A.heard && A.heard !== rec.heard ? A.heard : null;
  if (news) {
    rec.heard = news;
    news.forEach((e) => (e.type === "kick" || e.type === "receive") && rec.events.push({ t, type: e.type, pid: e.pid, shot: !!e.shot, held: !!A.byId[e.pid]?.gk }));
  }
  // The moment a ball is struck is always in it, whatever the beat
  if (t - rec.last < (news ? 0.004 : EVERY) || rec.ids.length !== A.ps.length) return;
  rec.last = t;
  const k = rec.at, o = k * rec.size, pos = S.posRef.current, b = S.ballRef.current, r = S.refPos.current, xy = rec.xy;
  rec.t[k] = t;
  xy[o] = cm(b.x);
  xy[o + 1] = cm(b.y);
  xy[o + 2] = cm(b.z);
  xy[o + 3] = cm(r.x);
  xy[o + 4] = cm(r.y);
  let acts = null;
  rec.ids.forEach((id, i) => {
    const p = pos[id];
    if (!p) return;
    xy[o + HEAD + i * 2] = cm(p.x);
    xy[o + HEAD + i * 2 + 1] = cm(p.y);
    rec.flags[k * rec.n + i] = (p.down ? DOWN : 0) | (p.aims ? AIMS : 0) | (p.watch ? WATCH : 0);
    if (p.dive || p.tackle) (acts = acts || []).push([i, p.dive || null, p.tackle || null]);
  });
  rec.acts[k] = acts;
  rec.who[k] = S.holderRef.current == null ? 255 : rec.ids.indexOf(S.holderRef.current) & 255;
  rec.at = (k + 1) % FRAMES;
  rec.count = Math.min(FRAMES, rec.count + 1);
}

/** The goal of our side that this chance ended with, from the build-up to the celebration. */
export function cutClip(rec, A) {
  const r = A.result;
  if (!rec || r?.type !== "goal" || rec.count < 12) return null;
  const goal = rec.base + r.t, order = Array.from({ length: rec.count }, (_, i) => (rec.at - rec.count + i + FRAMES) % FRAMES), first = rec.t[order[0]], last = rec.t[order[order.length - 1]];
  // The kick or the header it came from; how far back it's worth going
  const kicks = rec.events.filter((e) => e.type === "kick" && e.t <= goal + 0.01), shot = [...kicks].reverse().find((e) => e.pid === r.by) || kicks[kicks.length - 1], ts = shot ? shot.t : goal - 0.8;
  const dead = r.how === "penalty" || r.how === "free_kick", from = Math.max(first, ts - (dead ? 1.1 : 4.6)), keep = order.filter((k) => rec.t[k] >= from - 0.1), n = keep.length;
  if (n < 8) return null;
  const clip = {
    n, m: rec.n, size: rec.size, ids: rec.ids, t: new Float32Array(n), xy: new Int16Array(n * rec.size), flags: new Uint8Array(n * rec.n), who: new Uint8Array(n), acts: keep.map((k) => rec.acts[k]),
    events: rec.events.filter((e) => e.t >= from - 0.1), from, to: last, shot: clamp(ts, from, goal), goal, dead,
    by: r.by, assist: r.assist || null, how: r.how, hero: A.heroP.id, side: A.usKey, dir: A.dir, us: A.ps.filter((p) => p.side === "us").map((p) => p.id), gks: A.ps.filter((p) => p.gk).map((p) => p.id),
  };
  keep.forEach((k, i) => {
    clip.t[i] = rec.t[k];
    clip.who[i] = rec.who[k];
    clip.xy.set(rec.xy.subarray(k * rec.size, (k + 1) * rec.size), i * rec.size);
    clip.flags.set(rec.flags.subarray(k * rec.n, (k + 1) * rec.n), i * rec.n);
  });
  // How far out, and how hard (the quickest it went in the first moments after the boot)
  const at = (t) => ballAt(clip, t), a = at(clip.shot), gx = A.dir > 0 ? L : 0;
  clip.metres = Math.round(Math.hypot(gx - a.x, 34 - a.y));
  let v = 0;
  for (let i = 1; i < n; i++) {
    const d = clip.t[i] - clip.t[i - 1];
    if (clip.t[i - 1] < clip.shot - 0.01 || clip.t[i] > Math.min(clip.shot + 0.4, clip.goal) || d < 0.02) continue;
    const p = i * clip.size, q = p - clip.size;
    v = Math.max(v, Math.hypot(clip.xy[p] - clip.xy[q], clip.xy[p + 1] - clip.xy[q + 1], clip.xy[p + 2] - clip.xy[q + 2]) / 100 / d);
  }
  clip.kmh = Math.round(v * 3.6);
  return clip;
}

/** The frame before a moment, and how far it is to the next. */
function find(clip, t) {
  let a = 0, b = clip.n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (clip.t[m] <= t) a = m;
    else b = m;
  }
  return { a, b, q: clamp((t - clip.t[a]) / Math.max(1e-4, clip.t[b] - clip.t[a]), 0, 1) };
}
const spot = (clip, f, k) => lerp(clip.xy[f.a * clip.size + k], clip.xy[f.b * clip.size + k], f.q) / 100;
export function ballAt(clip, t) {
  const f = find(clip, t);
  return { x: spot(clip, f, 0), y: spot(clip, f, 1), z: Math.max(0, spot(clip, f, 2)) };
}
export function manAt(clip, id, t) {
  const f = find(clip, t), i = clip.ids.indexOf(id);
  return i < 0 ? null : { x: spot(clip, f, HEAD + i * 2), y: spot(clip, f, HEAD + i * 2 + 1) };
}

/** Everybody where they were at t, for whoever draws it. since: the moment shown before this one (the touches in between are told). aside: metres off, see ReplayStage. */
export function writeClip(clip, t, S, since = t, aside = 0) {
  const f = find(clip, t), near = f.q < 0.5 ? f.a : f.b, pos = S.posRef.current;
  clip.ids.forEach((id, i) => {
    const p = pos[id] || (pos[id] = {}), g = clip.flags[f.a * clip.m + i];
    p.x = spot(clip, f, HEAD + i * 2) + aside;
    p.y = spot(clip, f, HEAD + i * 2 + 1);
    p.down = !!(g & DOWN);
    p.aims = !!(g & AIMS);
    p.watch = !!(g & WATCH);
    const act = clip.acts[f.a]?.find((x) => x[0] === i), more = t - clip.t[f.a];
    p.dive = act?.[1] ? { ...act[1], t: act[1].t + more } : null;
    p.tackle = act?.[2] ? { ...act[2], t: act[2].t + more } : null;
  });
  const b = S.ballRef.current, r = S.refPos.current;
  b.x = spot(clip, f, 0);
  b.y = spot(clip, f, 1);
  b.z = Math.max(0, spot(clip, f, 2));
  r.x = spot(clip, f, 3) + aside;
  r.y = spot(clip, f, 4);
  S.holderRef.current = clip.who[near] === 255 ? null : clip.ids[clip.who[near]] ?? null;
  S.ovRef.current.carrier = null;
  if (!S.logRef.current) S.logRef.current = [];
  if (t > since) clip.events.forEach((e) => {
    if (e.t <= since || e.t > t) return;
    const at = { x: b.x, y: b.y };
    S.logRef.current.push(e.type === "kick" ? { type: "kick", pid: e.pid, frameKind: e.shot ? "shot" : "pass", ball: at } : { type: "receive", pid: e.pid, held: e.held });
  });
  const party = t >= clip.goal;
  S.playRef.current = party ? { script: { frames: [{ mode: "celebrate", goalFor: clip.side }] }, idx: 0 } : null;
  return party;
}

/** For the flat pitch: the same, as components/play/FlatPitch wants it (u up the pitch, towards their goal). */
export function flatClip(clip, t) {
  const b = ballAt(clip, t), way = (p) => (clip.dir > 0 ? { u: p.x, v: p.y } : { u: L - p.x, v: W - p.y }), f = find(clip, t);
  const ps = clip.ids.map((id, i) => ({ id, side: clip.us.includes(id) ? "us" : "them", gk: clip.gks.includes(id), down: clip.flags[f.a * clip.m + i] & DOWN ? 1 : 0, ...way({ x: spot(clip, f, HEAD + i * 2), y: spot(clip, f, HEAD + i * 2 + 1) }) }));
  return { ps, ball: { ...way(b), z: b.z }, heroP: ps.find((p) => p.id === clip.hero), usKey: clip.side };
}

// ── The pictures ─────────────────────────────────────────────────────────────
/**
 * Twice: from the side as it's shown on television, as fast as it was; then
 * slowly, from behind him if there's a run at goal to see, or from behind the
 * goal when it was close in.
 */
export function directClip(clip) {
  const close = clip.metres < 9 && !clip.dead;
  return [
    { cam: "side", from: clip.from, to: Math.min(clip.to, clip.goal + 1.15), slow: false },
    { cam: close ? "goal" : "behind", from: Math.max(clip.from, clip.shot - 0.85), to: Math.min(clip.to, clip.goal + 0.75), slow: true },
  ];
}
/** How fast it runs at t (1: as it was). Slowest as he strikes it, and as it goes in. */
export function paceOf(clip, part, t) {
  if (!part.slow) return 1;
  const near = (at, before, after) => (t < at ? clamp(1 - (at - t) / before, 0, 1) : clamp(1 - (t - at) / after, 0, 1));
  // (a ball that was long on its way isn't made to take for ever)
  const base = clamp((part.to - part.from) / 6.5, 0.55, 1);
  return base - (base - 0.22) * Math.max(near(clip.shot, 0.35, 0.3), near(clip.goal, 0.3, 0.35));
}
/** How long a part takes to show, in seconds. */
export function lengthOf(clip, part) {
  let s = 0;
  for (let t = part.from; t < part.to; t += 0.02) s += 0.02 / paceOf(clip, part, t);
  return s;
}

/**
 * The camera of a part at t: { eye, at, fov } in the 3D world's metres
 * (x from the middle, y up, z). aspect: of the picture. was: the last one
 * (it moves as a cameraman does, a little behind).
 */
export function filmClip(clip, part, t, aspect = 1.6, was = null, dt = 0) {
  const w = (p, y = 0) => [p.x - L / 2, p.z ?? y, p.y - W / 2], b = w(ballAt(clip, t)), s = clip.dir > 0 ? 1 : -1, tall = aspect < 1, by = manAt(clip, clip.by, t) || { x: L / 2, y: W / 2 }, him = w(by, 1), from = w(ballAt(clip, clip.shot));
  let eye, at, least, most, see;
  if (part.cam === "side") {
    // From the side he's nearer to, over the touchline: him, the ball, and the goal as it gets there
    const side = clip.sideZ || (clip.sideZ = from[2] < -4 ? -1 : 1), late = clamp((t - clip.shot + 0.6) / 1.2, 0, 1), k = clamp((t - clip.shot) / 0.5, 0, 1) * 0.35, mx = b[0] * (0.65 + k) + him[0] * (0.35 - k);
    at = [clamp(mx, -47, 47), 0.8, (b[2] * (0.6 + k) + him[2] * (0.4 - k)) * 0.9];
    eye = [at[0] * 0.8 - s * 3, tall ? 17 : 8.5, side * (tall ? 41 : 38)];
    // (once he has struck it, it's about the ball)
    see = [b, ...(t < clip.shot + 0.3 ? [him] : []), ...(late > 0 && s * b[0] > 25 ? [[s * 52.5, 1.2, lerp(b[2], 0, late * 0.8)]] : [])];
    least = 0.26;
    most = 0.62;
  } else if (part.cam === "goal") {
    // Over the net, looking out at him
    eye = [s * 61.5, tall ? 5.4 : 4.4, clamp(from[2] * 0.35, -4, 4) + 1.5];
    at = [(b[0] + him[0]) / 2, 0.9, (b[2] + him[2]) / 2];
    see = [b, him, [s * 52.5, 0.4, 3.4], [s * 52.5, 0.4, -3.4]];
    least = 0.5;
    most = 0.95;
  } else {
    // Behind where he struck it, on one shoulder, looking to the goal
    const g = [s * 52.5, 0, 0], dx = g[0] - from[0], dz = g[2] - from[2], n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n, off = (from[2] > 0 ? -1 : 1) * s * 2.1;
    eye = [from[0] - ux * (tall ? 9.5 : 7.5) - uz * off, tall ? 2.9 : 2.3, from[2] - uz * (tall ? 9.5 : 7.5) + ux * off];
    const q = clamp((t - clip.shot) / Math.max(0.3, clip.goal - clip.shot), 0, 1);
    at = [lerp(from[0] + ux * 6, g[0], q * 0.8), lerp(1, Math.max(1.1, b[1] * 0.6), q), lerp(from[2] + uz * 6, b[2] * 0.7, q * 0.8)];
    see = [b, ...(t < clip.shot + 0.25 ? [him] : []), [g[0], 2.2, g[2] - 3.4], [g[0], 2.2, g[2] + 3.4]];
    least = 0.4;
    most = tall ? 0.7 : 0.62;
  }
  if (was) at = was.at.map((v, i) => v + (at[i] - v) * (1 - Math.exp(-dt * 5)));
  if (was && part.cam === "side") eye = was.eye.map((v, i) => v + (eye[i] - v) * (1 - Math.exp(-dt * 3)));
  const want = wide(eye, at, see, aspect, least, most), fov = was ? was.fov + (want - was.fov) * (1 - Math.exp(-dt * (want > was.fov ? 6 : 1.6))) : want;
  return { eye, at, fov };
}
/** How wide the picture must be to have all of these in it (world3d/match3d.js: fit). */
function wide(eye, at, places, aspect, least, most) {
  const f = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], n = Math.hypot(...f) || 1, F = f.map((v) => v / n), k = Math.hypot(F[0], F[2]) || 1e-6, R = [-F[2] / k, 0, F[0] / k], U = [(-F[1] * F[0]) / k, k, (-F[1] * F[2]) / k], half = aspect < 1 ? aspect / Math.max(0.62, aspect) : aspect;
  let t = Math.tan(least / 2);
  places.forEach((p) => {
    const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], z = d[0] * F[0] + d[1] * F[1] + d[2] * F[2];
    if (z < 1) return;
    t = Math.max(t, (Math.abs(d[0] * R[0] + d[2] * R[2]) / z / half) * 1.15, (Math.abs(d[0] * U[0] + d[1] * U[1] + d[2] * U[2]) / z) * 1.15);
  });
  return Math.min(most, 2 * Math.atan(t));
}
