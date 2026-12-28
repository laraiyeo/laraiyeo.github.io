/**
 * scenes.js — the parts of a match that aren't football: the walk out and the
 * warm-up, goal celebrations and the trophy presentation.
 *
 * A scene is plain data: for everyone in it a list of keys — by second `at`,
 * head for (x, y) at `v` m/s and do `act` there — with balls, a trophy and
 * camera shots kept the same way. A script frame carries it (`frame.scene`),
 * engine/playback.js walks everyone from key to key, world3d/cast.js poses
 * them and world3d/match3d.js films it. The flat pitch shows the walking.
 *
 * Times are seconds on the wall at 1× speed; places are match coordinates
 * (x 0..105, y 0..68). Pure: tested in _tests/scenes.js.
 *
 * A key: { at, x, y, v, act, on: do it on the way too, face: {x, y} | "cam",
 *          h: standing this high, down: thrown full length }.
 * An actor may loop: { keys, loop: { from, every, keys } }.
 */

/**
 * Pitch time runs this much faster than the clock on the wall at the 1x
 * setting (see engine/playback.js, which hands it on).
 */
export const PLAYBACK_PACE = 1.3;
export const GOAL_S = 6;
export const WALK_S = 6.5;
export const SPREAD_S = 3; // jogging off to where each group works
export const WARM_S = 12;
export const TROPHY_S = 27;
/** When the captain lifts it. */
export const LIFT_AT = 7.2;

const L = 105, W = 68, CX = L / 2, CY = W / 2;
const RUN = 8.2; // m/s
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const other = (s) => (s === "home" ? "away" : "home");
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** Seconds on the wall to cover `d` metres at `v`. */
const secs = (d, v = RUN) => d / v / PLAYBACK_PACE;
/** Scene seconds → ms of pitch time, for a frame's `d`. */
export const sceneMs = (s) => Math.round(s * 1000 * PLAYBACK_PACE);
const hash = (s) => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** Where things are at a ground nobody described (flat pitch): the tunnel in the middle of the near side. */
export const PLAIN_PLACES = {
  tunnel: { x: CX, y: W + 7.7, ox: 0, oy: 1 },
  benches: { home: { x: CX - 13.5, y: W + 4.6 }, away: { x: CX + 13.5, y: W + 4.6 } },
  boards: { 1: L + 8, "-1": -8 },
  fans: { home: { x: CX, y: -4 }, away: { x: CX + 34, y: W + 3 } },
};

// ── Reading a scene ──────────────────────────────────────────────────────────
function keyAt(a, t) {
  let keys = a.keys, u = t, round = "";
  if (a.loop && t >= a.loop.from) {
    const n = Math.floor((t - a.loop.from) / a.loop.every);
    keys = a.loop.keys;
    u = t - a.loop.from - n * a.loop.every;
    round = `${n}:`;
  }
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].at <= u) i++;
  return { k: keys[i], next: keys[i + 1], id: round + i, u, since: u - keys[i].at };
}

/**
 * The scene at `t` seconds: { over: {pid: where to}, who: {pid: what they do},
 * ref, balls, held (who has the match ball), trophy, shot, lifted }.
 */
export function sceneAt(scene, t) {
  const over = {}, who = {};
  for (const pid in scene.cast) {
    const { k, id, since } = keyAt(scene.cast[pid], t);
    over[pid] = { x: k.x, y: k.y, v: k.v || 3, ...(k.down ? { down: true } : {}) };
    who[pid] = { act: k.act || null, on: !!k.on, face: k.face || null, h: k.h || 0, n: id, since };
  }
  const balls = (scene.balls || []).map((b) => {
    const { k, next, u } = keyAt(b, t);
    if (!next) return { x: k.x, y: k.y, z: k.z || 0 };
    const q = clamp((u - k.at) / Math.max(0.01, next.at - k.at), 0, 1);
    return { x: k.x + (next.x - k.x) * q, y: k.y + (next.y - k.y) * q, z: Math.max(0, (k.z || 0) + ((next.z || 0) - (k.z || 0)) * q + (k.arc || 0) * 4 * q * (1 - q)) };
  });
  const last = (list) => (list || []).reduce((m, k) => (k.at <= t ? k : m), null);
  const shots = scene.shots || [], shot = last(shots), si = shots.indexOf(shot);
  return {
    kind: scene.kind, t, over, who, balls,
    ref: last(scene.ref), held: last(scene.held)?.by ?? null, trophy: last(scene.trophy),
    shot: shot && { ...shot, n: si, q: clamp((t - shot.at) / Math.max(0.1, (shots[si + 1]?.at ?? scene.T) - shot.at), 0, 1) },
    party: scene.party || null, stage: scene.stage || null, confetti: scene.confetti != null && t >= scene.confetti ? t - scene.confetti : null,
  };
}

// ── Goal celebrations ────────────────────────────────────────────────────────
export const CELEBRATIONS = {
  knees: "Knee slide", board: "Up on the boards", ball: "Runs off with the ball", plane: "Arms out like a plane", ears: "Cups the ears", sky: "Points to the sky",
  flip: "Backflip", huddle: "Mobbed by the team", dance: "Dances with the lads", cradle: "Rocks the baby", hush: "Hushes the crowd",
};
const FREE = ["knees", "board", "plane", "ears", "sky", "flip", "huddle", "dance", "cradle"];

/** The one a player does more often than not. */
export const favouriteCelebration = (id) => FREE[hash(`c${id}`) % FREE.length];

/**
 * Which celebration: still behind (or late and level) and he fetches the
 * ball; a late winner brings everyone; otherwise his own favourite about half
 * the time. after: goals ahead now · minute · away: scored away from home.
 */
export function pickCelebration({ rng, scorer, after = 1, minute = 0, away = false }) {
  const r = rng();
  if (after < 0 && r < 0.8) return "ball";
  if (after === 0 && minute >= 80 && r < 0.55) return "ball";
  if (after === 1 && minute >= 85) return ["huddle", "board", "knees"][Math.floor(rng() * 3)];
  if (away && r < 0.12) return "hush";
  if (r < 0.55) return favouriteCelebration(scorer);
  return FREE[Math.floor(rng() * FREE.length)];
}

/**
 * o: { home, away: [player], side, dir, scorer, from: where he struck it,
 *      ball: where it lies, positions, places, kind, rng }
 */
export function goalScene(o) {
  const { side, dir, scorer, rng, kind } = o;
  const places = { ...PLAIN_PLACES, ...(o.places || {}) };
  const ax = (x) => (dir > 0 ? x : L - x);
  const from = o.from || { x: ax(94), y: CY };
  const pos = (id) => o.positions?.[id] || { x: CX, y: CY };
  let sg = from.y === CY ? (rng() < 0.5 ? -1 : 1) : Math.sign(from.y - CY);
  // The visitors' corner at this end: their own go to it, the home side the other way
  const guests = places.fans?.away;
  if (guests && Math.abs(guests.x - ax(L)) < 22 && Math.abs(guests.y - CY) > 4) sg = Math.sign(guests.y - CY) * (side === "away" ? 1 : -1);
  const s = String(scorer);
  const cast = {}, shots = [{ at: 0, type: "star", who: scorer }];
  const keys = [];
  let held = null, at = 0, here = from;
  const go = (x, y, v = RUN, k = {}) => {
    const p = { x, y };
    keys.push({ at, x, y, v, ...k });
    at += secs(gap(here, p), v) + 0.05;
    here = p;
  };
  const stay = (dur, k) => {
    keys.push({ at, x: here.x, y: here.y, v: 4, ...k });
    at += dur;
  };
  const line = CY + sg * 27; // near the touchline on his side
  // Never through the goal: round the post first
  const clearOfGoal = () => Math.abs(from.y - CY) < 6 && go(ax(102.5), CY + sg * 6.4);
  const out = { x: here.x, y: sg > 0 ? W + 20 : -20 }; // the fans on that side
  let group = null; // where the others gather, and what they do there
  const toCorner = (far) => {
    const c = { x: ax(97), y: CY + sg * 27.5 }, d = gap(from, c);
    return mid(from, c, Math.min(1, far / Math.max(1, d)));
  };

  if (kind === "knees") {
    const a = toCorner(12), b = mid(from, a, 1 + 5.2 / Math.max(4, gap(from, a)));
    go(a.x, a.y, RUN, { act: "arms", on: true });
    go(clamp(b.x, 2, L - 2), clamp(b.y, 2, W - 2), 5.4, { act: "knees", on: true });
    stay(1.5, { act: "knees", face: out });
    stay(9, { act: "roar", face: out });
    group = "huddle";
  } else if (kind === "board") {
    clearOfGoal();
    const bx = places.boards?.[dir] ?? ax(L + 8), y = CY + sg * 8;
    go(bx - dir * 0.95, y);
    here = { x: bx, y };
    stay(9, { act: "roar", h: 0.98, face: { x: bx + dir * 9, y } });
    group = "cheer";
  } else if (kind === "ball") {
    const b = { x: clamp(o.ball?.x ?? ax(105.8), -1.1, L + 1.1), y: clamp(o.ball?.y ?? CY, CY - 3, CY + 3) };
    go(b.x, b.y, 7.6);
    held = [{ at: at + 0.1, by: scorer }];
    stay(0.25, { act: "pick" });
    go(ax(103.5), b.y, 5, { act: "tuck", on: true });
    go(ax(78), CY + sg * 5, 6.6, { act: "tuck", on: true });
    go(ax(60), CY + sg * 2, 6, { act: "tuck", on: true });
    group = "along";
  } else if (kind === "plane") {
    go(ax(clamp(dir > 0 ? from.x : L - from.x, 84, 95)), line - sg * 6, 7.4, { act: "plane", on: true });
    for (let i = 0; i < 4; i++) go(ax(91 - i * 6.5), line - sg * (i % 2 ? 4 : 0), 6.6, { act: "plane", on: true });
    stay(9, { act: "roar", face: out });
    group = "huddle";
  } else if (kind === "ears" || kind === "hush") {
    go(ax(93), line, 7.8);
    stay(kind === "hush" ? 2.6 : 3, { act: kind, face: { x: ax(93), y: out.y } });
    stay(9, { act: "roar", face: { x: ax(93), y: out.y } });
    group = "huddle";
  } else if (kind === "sky") {
    const a = toCorner(11);
    go(a.x, a.y, 6.6, { act: "point", on: true });
    stay(2.2, { act: "sky", face: out });
    stay(9, { act: "roar", face: out });
    group = "huddle";
  } else if (kind === "flip") {
    const a = toCorner(13);
    go(a.x, a.y);
    const back = Math.sign(CX - a.x) || 1;
    for (let i = 0; i < 2; i++) go(here.x + back * 1.5, here.y - sg * 0.6, 2, { act: "flip", on: true, face: out });
    stay(9, { act: "roar", face: out });
    group = "cheer";
  } else if (kind === "dance" || kind === "cradle") {
    go(ax(94), line - sg * 1.5, 7.8);
    stay(9, { act: kind, face: { x: ax(94), y: out.y } });
    group = kind;
  } else {
    const a = toCorner(15);
    go(a.x, a.y, 7.6, { act: "arms", on: true });
    stay(9, { act: "roar", face: out });
    group = "mob";
  }
  cast[s] = { keys };
  // The end of his run: everybody comes to him there
  const last = keys[keys.length - 1], star = { x: last.x, y: last.y }, arrive = Math.min(3.4, last.at);

  const mates = (o[side] || []).filter((p) => String(p.id) !== s);
  const outfield = mates.filter((p) => p.position !== "GK").sort((a, b) => gap(pos(a.id), star) - gap(pos(b.id), star));
  const n = group === "mob" ? outfield.length : group === "dance" || group === "cradle" ? 4 : 6;
  outfield.forEach((p, i) => {
    const here0 = pos(p.id);
    if (i >= n) {
      // The rest come up some of the way, arms in the air
      const q = mid(here0, star, 0.35);
      cast[p.id] = { keys: [{ at: 0.2 + (i % 3) * 0.15, x: q.x, y: q.y, v: 5, act: "cheer", on: true, face: star }] };
      return;
    }
    let to, act = "roar", face = star, v = clamp(gap(here0, star) / Math.max(0.6, arrive * PLAYBACK_PACE), 5, 8.3);
    if (group === "dance" || group === "cradle") {
      to = { x: star.x + (i % 2 ? 1 : -1) * (1.15 + Math.floor(i / 2) * 1.15), y: star.y };
      act = group;
      face = { x: to.x, y: out.y };
    } else if (group === "along") {
      to = { x: star.x + dir * (2.5 + i * 1.6), y: star.y + (i % 2 ? 1 : -1) * (2.2 + i * 0.5) };
      act = "cheer";
      v = 5.6;
    } else {
      // round him, on the pitch side of a board or a line
      const ring = i < 5 ? 0 : 1, a = ((i % 5) / 5) * Math.PI * 2 + ring * 0.6, r = (group === "cheer" ? 1.7 : 1.05) + ring * 0.85;
      to = { x: star.x + Math.cos(a) * r, y: star.y + Math.sin(a) * r };
      if (group === "cheer") to = kind === "board" ? { x: star.x - dir * (1.5 + ring * 1.1 + (i % 2) * 0.5), y: star.y + (i - 2.5) * 0.95 } : to;
      else act = "huddle";
    }
    const k = [{ at: 0.15 + (i % 4) * 0.12, x: to.x, y: to.y, v, act, face }];
    cast[p.id] = { keys: k };
  });
  // His own keeper runs out of his box; the other side trudge back
  mates.filter((p) => p.position === "GK").forEach((p) => {
    const q = pos(p.id);
    cast[p.id] = { keys: [{ at: 0.2, x: q.x + dir * 9, y: q.y, v: 5, act: "cheer", on: true }] };
  });
  (o[other(side)] || []).forEach((p, i) => {
    const q = pos(p.id), gk = p.position === "GK";
    cast[p.id] = { keys: [{ at: 0, x: q.x, y: q.y, v: 2, act: "slump" }, { at: 1.6 + (i % 5) * 0.3, x: gk ? q.x : q.x + (CX - q.x) * 0.35, y: q.y + (CY - q.y) * 0.15, v: 1.7, act: "slump" }] };
  });
  return { kind: "goal", how: kind, T: GOAL_S, cast, shots, held, party: side, star };
}

// ── Walking out and warming up ───────────────────────────────────────────────
const STRETCHES = ["toes", "quad", "lunge", "twist", "circles", "calf"];

/**
 * Two files out of the tunnel behind the referee (or up off the benches at a
 * ground without one), then twelve seconds of drills in each side's own half.
 * o: { home, away, dirs, places, rng }
 */
export function walkoutScene(o) {
  const places = { ...PLAIN_PLACES, ...(o.places || {}) }, gate = o.places && "tunnel" in o.places ? o.places.tunnel : PLAIN_PLACES.tunnel;
  const cast = {}, spawn = {}, balls = [];
  let jogger = null;
  const S0 = WALK_S + SPREAD_S, T = S0 + WARM_S;
  // Along the tunnel (ox, oy point into the stand) and across it
  const G = gate && { ...gate, sx: -gate.oy, sy: gate.ox };
  const inPitch = G && { x: G.x - G.ox * 14, y: G.y - G.oy * 14 };
  ["home", "away"].forEach((side) => {
    const dir = o.dirs[side], at = (ax, y) => ({ x: dir > 0 ? ax : L - ax, y });
    const team = [...(o[side] || [])].sort((a, b) => (b.position === "GK") - (a.position === "GK"));
    // Facing back up the tunnel's axis, the home side come out nearer their own half
    const lane = G ? (Math.sign((side === "home" ? -1 : 1) * (G.sx || 0)) || (side === "home" ? -1 : 1)) * 0.95 : 0;
    const enter = (p, i) => {
      if (!G) {
        const b = places.benches[side], q = { x: b.x + (i - 5) * 0.95, y: b.y };
        spawn[p.id] = q;
        return [{ at: 0, x: q.x, y: W + 0.5, v: 1.5 }, { at: 1.4 + i * 0.12, ...at(30, 58 - (i % 4) * 2.5), v: 3.4 }];
      }
      const back = 1.2 + i * 1.12;
      spawn[p.id] = { x: G.x + G.ox * back + G.sx * lane, y: G.y + G.oy * back + G.sy * lane };
      const off = { x: inPitch.x + G.sx * lane, y: inPitch.y + G.sy * lane };
      return [{ at: 0, ...off, v: 2.35 }];
    };
    const drill = (p, i, off, keys, loop) => {
      cast[p.id] = { keys: [...enter(p, i), { at: G ? 4.9 + i * 0.16 : 3.2 + i * 0.1, ...off, v: 6.6 }, ...keys], loop };
    };
    const goal = at(0, CY), keeper = team.find((p) => p.position === "GK"), rest = team.filter((p) => p !== keeper);
    // Shooting: four take it in turns from the edge of the box
    const shooters = rest.slice(-4), EVERY = 1.4, CYCLE = EVERY * 4;
    const face = goal;
    shooters.forEach((p, j) => {
      const i = team.indexOf(p), spot = at(19 + (j % 2) * 1.5, CY + (j - 1.5) * 5), kickAt = 0.35 + j * EVERY;
      const foot = mid(spot, goal, 0.035);
      drill(p, i, spot, [{ at: S0 - 0.2, ...spot, v: 3, face }], {
        from: S0, every: CYCLE,
        keys: [
          { at: 0, ...spot, v: 2.2, act: j ? "ready" : null, face },
          { at: kickAt, ...foot, v: 3, act: "kick", face },
          { at: kickAt + 0.7, ...spot, v: 1.8, face },
        ],
      });
      const save = j % 2 === 1, tall = j === 2 ? 1.7 : j === 3 ? 0.5 : 0.3;
      const mouth = at(save ? 0.9 : -1.1, CY + (j < 2 ? 1 : -1) * (save ? 1.9 : 2.7)), f = mid(spot, goal, 0.055);
      balls.push({
        keys: [{ at: 0, ...f }],
        loop: {
          from: S0, every: CYCLE,
          keys: [
            { at: 0, ...f }, { at: kickAt + 0.12, ...f, arc: 0.5 }, { at: kickAt + 0.62, ...mouth, z: tall }, { at: kickAt + 0.95, ...(save ? at(3, mouth.y + 1) : mouth), z: 0 },
            { at: kickAt + 1.7, ...(save ? at(3, mouth.y + 1) : mouth), arc: save ? 0 : 1.6 }, { at: kickAt + 3.2, ...f }, { at: CYCLE + 0.01, ...f },
          ].filter((k) => k.at <= CYCLE + 0.02),
        },
      });
    });
    if (keeper) {
      const line = at(1, CY), up = [];
      for (let j = 0; j < 4; j++) {
        const k = 0.35 + j * EVERY, y = CY + (j < 2 ? 1 : -1) * 1.9;
        up.push({ at: k + 0.18, ...at(1, y), v: 6.5, down: true }, { at: k + 0.98, ...line, v: 3, act: "ready", face: { x: CX, y: CY } });
      }
      drill(keeper, 0, line, [], { from: S0, every: CYCLE, keys: [{ at: 0, ...line, v: 3, act: "ready", face: { x: CX, y: CY } }, ...up] });
    }
    // Three jog up and down: knees up one way, heels the other
    const others = rest.slice(0, -4);
    others.slice(0, 3).forEach((p, j) => {
      const y = side === "home" ? 9 + j * 2.4 : 9 + j * 2.4, a = at(28, y), b = at(44, y), D = 16;
      const leg = secs(D, 3.2) + 0.35;
      if (side === "away" && j === 1) jogger = p.id;
      drill(p, team.indexOf(p), a, [], { from: S0 + j * 0.25, every: leg * 2, keys: [{ at: 0, ...b, v: 3.2, act: "highknees", on: true }, { at: leg, ...a, v: 3.2, act: "heels", on: true }] });
    });
    // The rest stretch in a ring
    const ring = others.slice(3), mid0 = at(34, 50);
    ring.forEach((p, j) => {
      const a = (j / Math.max(1, ring.length)) * Math.PI * 2 + 0.5, q = { x: mid0.x + Math.cos(a) * 2.7, y: mid0.y + Math.sin(a) * 2.3 };
      drill(p, team.indexOf(p), q, STRETCHES.slice(0, 5).map((act, n) => ({ at: S0 - 0.2 + n * 2.45, ...q, v: 2, act, face: mid0 })));
    });
  });
  // The referee leads them out and waits in the middle
  const ref = [{ at: 0, ...(G ? inPitch : { x: CX, y: CY + 9 }), v: 2.35 }, { at: 5, x: CX, y: CY + 4, v: 3 }];
  const refFrom = G ? { x: G.x - G.ox * 0.4, y: G.y - G.oy * 0.4 } : { x: CX, y: W + 1 };

  // World coordinates from here: x − 52.5, z = y − 34
  const w = (p, y) => [p.x - CX, y, p.y - CY];
  const shots = [];
  if (G) {
    const eye = { x: G.x - G.ox * 13 + G.sx * 5.5, y: G.y - G.oy * 13 + G.sy * 5.5 }, eye2 = { x: G.x - G.ox * 19 + G.sx * 7, y: G.y - G.oy * 19 + G.sy * 7 };
    shots.push({ at: 0, type: "look", eye: w(eye, 1.75), eye2: w(eye2, 2.6), at0: w(G, 1.3), at2: w({ x: G.x - G.ox * 7, y: G.y - G.oy * 7 }, 1.1), fov: 0.5 });
  } else {
    // Off the home bench, then both sides as they trot out
    const q = places.benches.home, t = Math.sign(CX - q.x) || 1;
    shots.push({ at: 0, type: "look", eye: w({ x: q.x + t * 5, y: q.y - 11.5 }, 2.2), eye2: w({ x: q.x - t * 1, y: q.y - 15 }, 2.4), at0: w({ x: q.x, y: q.y - 0.6 }, 1), at2: w({ x: q.x - t * 6, y: q.y - 7 }, 0.9), fov: 0.86 });
  }
  // The two sides jog off to their halves, from across the pitch
  const back = G || { x: CX, y: W + 7.75, ox: 0, oy: 1 }, off = (d, y) => w({ x: back.x - back.ox * d, y: back.y - back.oy * d }, y);
  shots.push(G ? { at: WALK_S - 0.2, type: "look", eye: off(49, 7.5), eye2: off(55, 10), at0: off(22, 0.4), at2: off(30, 0), fov: 0.98 } : { at: 3.4, type: "look", eye: off(47, 7), eye2: off(51, 9), at0: off(24, 0.4), at2: off(28, 0), fov: 1.1 });
  const H = o.dirs.home; // the home side warm up on the west half when it's 1
  const X = (v) => -H * v;
  shots.push(
    { at: S0, type: "look", eye: [X(18.5), 1.6, 23.5], eye2: [X(16), 1.7, 21.8], at0: [X(18.5), 0.95, 16], at2: [X(18.5), 0.95, 16], fov: 0.74 },
    { at: S0 + 4, type: "look", eye: [X(24), 2.4, -9.5], eye2: [X(27), 2.2, -6.5], at0: [X(43), 0.9, 0.5], at2: [X(49), 1, 0.5], fov: 0.66 },
    jogger ? { at: S0 + 8.4, type: "star", who: jogger, wide: 1.35 } : { at: S0 + 8.4, type: "look", eye: [X(-18.5), 1.6, 23.5], eye2: [X(-16), 1.7, 21.8], at0: [X(-18.5), 0.95, 16], at2: [X(-18.5), 0.95, 16], fov: 0.74 },
  );
  return { kind: "walkout", T, cast, balls, ref, refFrom, spawn, shots, gate: G ? { x: G.x, y: G.y, ox: G.ox, oy: G.oy } : null };
}

// ── The trophy ───────────────────────────────────────────────────────────────
/** Shapes of trophy (world3d/props.js) by what was won: none is a real one. */
export const TROPHY_LOOKS = ["cup", "urn", "bowl", "column", "plate"];
export function trophyLook(name = "", kind = "cup") {
  const h = hash(name), pick = kind === "super" ? "plate" : kind === "league" ? ["column", "urn"][h % 2] : kind === "europe" ? ["urn", "cup"][h % 2] : kind === "tournament" ? ["column", "cup"][h % 2] : ["cup", "bowl", "urn"][h % 3];
  return { shape: pick, metal: kind === "league" || kind === "super" || h % 5 < 2 ? "silver" : "gold", size: 0.92 + ((h >>> 8) % 20) / 100, seed: h % 97 };
}

/** The platform it happens on, in the middle of the pitch (metres; the front looks to the near side). */
export const STAGE = { x: CX, y: CY - 1.5, w: 11, d: 3.6, h: 0.34, step: 0.34 };

/**
 * The presentation: the winners on the platform, the captain fetches the
 * trophy, everyone crouches, up it goes; it's handed along; then all of them
 * run to their fans with it.
 * o: { winner: [player], loser, side, captain, name, look, places, rng }
 */
export function trophyScene(o) {
  const { side, captain } = o;
  const places = { ...PLAIN_PLACES, ...(o.places || {}) };
  const cast = {}, spawn = {};
  const team = [...o.winner].sort((a, b) => (String(b.id) === String(captain)) - (String(a.id) === String(captain))).slice(0, 18);
  const cap = team[0], crowd = team.slice(1), front = STAGE.y + 0.75, backY = STAGE.y - 0.85;
  const cam = { x: STAGE.x, y: W + 10 };
  const nBack = Math.min(9, Math.ceil(crowd.length / 2));
  const spots = crowd.map((p, i) => {
    const back = i < nBack, k = back ? i : i - nBack, n = back ? nBack : crowd.length - nBack;
    // (the front row leaves the middle to the captain)
    let u = (k - (n - 1) / 2) * 0.86;
    if (!back) u = (k < n / 2 ? -1 : 1) * (0.92 + (k < n / 2 ? Math.ceil(n / 2) - 1 - k : k - Math.ceil(n / 2)) * 0.84);
    return { p, x: STAGE.x + u, y: back ? backY : front - 0.1, h: back ? STAGE.h + STAGE.step : STAGE.h };
  });
  const plinth = { x: STAGE.x + 3.4, y: STAGE.y + 3.7 };
  // Who else gets hands on it: the two either side of him, then along
  const near = spots.filter((s) => s.h === STAGE.h).sort((a, b) => Math.abs(a.x - STAGE.x) - Math.abs(b.x - STAGE.x));
  const second = near[0], third = near[1];
  const fans = places.fans[side], away = Math.hypot(fans.x - STAGE.x, fans.y - STAGE.y) || 1;
  const u = { x: (fans.x - STAGE.x) / away, y: (fans.y - STAGE.y) / away };
  const GO = 18.2, stop = Math.max(6, away - 5);
  const dash = (i) => {
    // An arc in front of the fans, three deep, the trophy in the middle
    const row = i ? Math.floor((i - 1) / 6) : 0, k = i ? ((i - 1) % 6) - 2.5 : 0, q = stop - (i ? 1.4 + row * 1.4 : 0);
    return { x: clamp(STAGE.x + u.x * q - u.y * k * 1.5, 1, L - 1), y: clamp(STAGE.y + u.y * q + u.x * k * 1.5, -2, W + 2) };
  };
  const end = (i, acts) => {
    const to = dash(i);
    return [
      { at: GO + (i % 5) * 0.12, ...to, v: clamp(stop / (3.6 * PLAYBACK_PACE), 4, 8), act: acts[0], on: true },
      { at: GO + 4.3 + (i % 4) * 0.1, ...to, v: clamp(stop / (3.6 * PLAYBACK_PACE), 4, 8), act: acts[1], face: fans },
    ];
  };
  const C = String(cap.id), podium = { x: STAGE.x, y: front };
  spawn[C] = { x: STAGE.x - 1.6, y: STAGE.y + 3.4 };
  cast[C] = {
    keys: [
      { at: 0, x: plinth.x - 0.75, y: plinth.y, v: 1.7, face: plinth },
      { at: 2.7, x: plinth.x - 0.75, y: plinth.y, v: 1.7, act: "hold", face: plinth },
      { at: 3.2, ...podium, v: 1.7, act: "hold", on: true, h: STAGE.h, face: cam },
      { at: 5, ...podium, v: 1.5, act: "shake", h: STAGE.h, face: cam },
      { at: LIFT_AT, ...podium, v: 1.5, act: "lift", h: STAGE.h, face: cam },
      { at: 11.2, ...podium, v: 1.5, act: "roar", h: STAGE.h, face: cam },
      ...end(0, ["liftrun", "lift"]),
    ],
  };
  const trophy = [
    { at: 0, x: plinth.x, y: plinth.y, z: 1.05 }, { at: 2.7, by: C }, { at: 11.2, by: String(second?.p.id ?? C) }, { at: 14.6, by: String(third?.p.id ?? C) }, { at: GO - 0.2, by: C },
  ];
  spots.forEach((s, i) => {
    const pid = String(s.p.id), here = { x: s.x, y: s.y, v: 2, h: s.h, face: cam };
    spawn[pid] = { x: s.x, y: s.y };
    const mine = s === second ? [11.2, 14.6] : s === third ? [14.6, GO - 0.2] : null;
    const keys = [{ at: 0, ...here, act: i % 3 === 0 ? "sway" : "clap" }, { at: 4.6 + (i % 4) * 0.12, ...here, act: "crouch" }, { at: LIFT_AT + (i % 3) * 0.05, ...here, act: "leap" }];
    if (mine) keys.push({ at: mine[0], ...here, act: "lift" }, { at: mine[1], ...here, act: "roar" });
    else keys.push({ at: 12 + (i % 5) * 0.5, ...here, act: i % 2 ? "sway" : "roar" });
    keys.push(...end(i + 1, ["arms", i % 3 ? "leap" : "clap"]));
    cast[pid] = { keys };
  });
  // The beaten side applaud from a distance, then leave them to it
  (o.loser || []).slice(0, 11).forEach((p, i) => {
    const q = { x: STAGE.x - 17 - (i % 4) * 1.5, y: STAGE.y + 7 + Math.floor(i / 4) * 1.7 };
    const t = places.tunnel || places.benches.away;
    spawn[p.id] = q;
    cast[p.id] = { keys: [{ at: 0, ...q, v: 1.5, act: i % 3 ? "slump" : "clap", face: STAGE }, { at: 9 + (i % 4) * 0.3, x: t.x + (i % 5) - 2, y: Math.min(W + 3, Math.max(-3, t.y)), v: 1.9, act: "slump" }] };
  });
  const S = [STAGE.x - CX, 0, STAGE.y - CY];
  const shots = [
    { at: 0, type: "look", eye: [-8.5, 3.2, S[2] + 14.5], eye2: [-3.5, 2.6, S[2] + 12.5], at0: [0.6, 1.3, S[2] + 1.5], at2: [0.8, 1.35, S[2] + 1], fov: 0.62 },
    { at: 3.4, type: "look", eye: [0.9, 1.5, S[2] + 10.5], eye2: [0.4, 1.35, S[2] + 7.8], at0: [0, 1.5, S[2]], at2: [0, 1.75, S[2]], fov: 0.72 },
    { at: LIFT_AT, type: "look", eye: [0.4, 1.35, S[2] + 7.8], eye2: [-4.4, 2.2, S[2] + 11.5], at0: [0, 1.95, S[2]], at2: [0, 1.8, S[2]], fov: 0.76, ease: true },
    { at: 11.2, type: "look", eye: [6, 1.7, S[2] + 6.5], eye2: [4.2, 1.6, S[2] + 6.2], at0: [0.2, 1.75, S[2] + 0.4], at2: [-0.2, 1.7, S[2] + 0.4], fov: 0.6 },
    { at: 14.6, type: "look", eye: [-14, 7.5, S[2] + 17], eye2: [9, 9, S[2] + 19], at0: [0, 1.4, S[2]], at2: [0, 1.4, S[2]], fov: 0.6 },
    { at: GO, type: "star", who: C, wide: 1.6 },
  ];
  return {
    kind: "trophy", T: TROPHY_S, cast, spawn, shots, trophy, party: side, confetti: LIFT_AT,
    ref: [{ at: 0, x: STAGE.x + 13, y: STAGE.y + 8, v: 2 }], refFrom: { x: STAGE.x + 13, y: STAGE.y + 8 },
    stage: { name: o.name || "", look: o.look || trophyLook(o.name), plinth, side, colors: o.colors || null },
  };
}

/** Everyone in a scene, for a frame's `over` (tests, and anything that only looks at where they end up). */
export const sceneEnds = (scene) => Object.fromEntries(Object.entries(scene.cast).map(([id, a]) => {
  const k = a.keys[a.keys.length - 1];
  return [id, { x: k.x, y: k.y }];
}));
