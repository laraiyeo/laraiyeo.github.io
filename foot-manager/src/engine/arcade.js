/**
 * arcade.js — a chance you play yourself (player career, src/playercareer).
 *
 * Twenty-two players and a ball for ten to twenty seconds. One of them, the
 * hero, is moved by the person holding the phone; everyone else plays football
 * around him (engine/arcadeMinds.js); the ground rules are engine/arcadeCore.js.
 *
 * Pure and headless: `stepArcade(A, dt, input)` moves it on, `writeRefs(A, S)`
 * puts it where the 3D view reads a match from (engine/playback.js refs).
 *
 * Coordinates: metres, the hero's side always attacks towards u = 105
 * (v runs 0..68 across). `A.dir` turns that into the real end when drawing.
 *
 * input = { x, y, press: [event], aiming, striking, resting }
 *   x, y      which way to run and how hard (length 0..1): x towards their goal, y towards v = 68
 *   aiming    he's picking his spot: slow motion, while his concentration lasts
 *   striking  he's looking at the ball: time all but stops
 *   resting   no finger on him after a run: slow motion too, to look round in
 *   events    kick { du, dv, power, sx, sy, chip }  a kick that way, hitting the ball right (+) or left of its middle and below (+) or above it; chip: lifted, not driven
 *             skill { y } · lunge { du, dv, power } a tackle, a slide when it's hard · dive { y, z, power } a keeper: across, how high; { fwd, du, dv } headlong that way, { jump } straight up · call
 *             order { id } the captain points at one of his men (arcadeMinds.js order)
 */
import { buildSlotTable, shapeTarget } from "./choreographer";
import { airborne, ARMS, BAR, clamp, crossing, crossTo, dist, dive, end, G, gauss, give, go, GOAL_V, hyp, inBox, jump, keeper, keeperTouches, L, leadOf, lerp, lobTime, meet, mkRng, moveDive, note, outfield, passTo, plunge, POST, pressure, readShot, ROLL, shootAt, shotOver, shotSpeed, steer, strike, takeBall, W } from "./arcadeCore";
import { after, botInput, cpu, keep, listens, order, orderWay, think } from "./arcadeMinds";

export { BAR, botInput, crossing, end, GOAL_V, L, listens, mkRng, order, orderWay, POST, W };

/** What each kind of chance is called and asks for. */
export const CHANCES = {
  through: { title: "Through on goal", tip: "You're away from the last man. Go, then bring your finger back into the ring to shoot. If the keeper comes out, go well round him", side: "attack", limit: 13 },
  counter: { title: "Counter-attack", tip: "Drag out of the ring and he runs the other way. Back into it to pass or shoot", side: "attack", limit: 16 },
  box: { title: "Edge of the box", tip: "Make a yard, then back into the ring. The closer to the middle, the softer the shot", side: "attack", limit: 12 },
  wing: { title: "Out wide", tip: "Double tap for a trick. Then cut inside, or tap for a chip and point at a man in the box to cross", side: "attack", limit: 14 },
  cross: { title: "Chance in the box", tip: "It has dropped to your feet. A touch away from him, then back into the ring to shoot", side: "attack", limit: 9 },
  create: { title: "On the ball", tip: "Pull away from a team-mate to find him, or drive forward", side: "attack", limit: 17 },
  freekick: { title: "Free kick", tip: "Pull back to aim, let go, then tap the ball. Hit its right side and it bends left", side: "dead", limit: 25 },
  penalty: { title: "Penalty", tip: "Pull back to aim, let go, then tap the ball where he should strike it", side: "dead", limit: 25 },
  corner: { title: "Your corner", tip: "Pull away from the man you want: further is longer. Tap for a chip to hang it up", side: "dead", limit: 25 },
  cornerIn: { title: "Corner: it falls to you", tip: "It's a crowd in there. Find a yard and shoot, or roll it to a man who's free", side: "attack", limit: 9 },
  defend: { title: "You've won it", tip: "Play your way out. Pull away from a team-mate to find him, or carry it clear", side: "defend", limit: 14 },
  press: { title: "Won it high up", tip: "They're round you. Find a man, or run it out of there before they take it back", side: "defend", limit: 13 },
  keeper: { title: "Shot coming", tip: "Drag out to get in line. Back in and let go: he dives away from your finger", side: "keeper", limit: 11 },
  keeperOne: { title: "One on one", tip: "Come out at him. Push up and let go to dive at his feet, pull sideways for a dive to the side", side: "keeper", limit: 9 },
  keeperLong: { title: "Shot from distance", tip: "Get in line with it first. Then into the ring and let go: he dives away from your finger", side: "keeper", limit: 8 },
  keeperCross: { title: "Cross coming in", tip: "Close to you? Be where it comes down, or drag straight back and let go to jump for it. Too far off: stay", side: "keeper", limit: 9 },
  keeperCorner: { title: "Corner against you", tip: "Close to you? Be where it comes down, or drag straight back and let go to jump for it. Too far off: stay", side: "keeper", limit: 9 },
  keeperFk: { title: "Free kick to face", tip: "The wall has one side. Cover the other, and dive as it comes over", side: "keeper", limit: 9 },
  keeperPen: { title: "Penalty to face", tip: "Pull back the other way from where you'll dive, and let go as he strikes it", side: "keeper", limit: 9 },
};

const face = (p, k) => Number(p?.[k]) || Number(p?.overall) || 60;

/** Speed in m/s flat out. */
const topSpeed = (pace) => 5.9 + (pace / 100) * 3.0;

/**
 * o: { kind, us: { players, formation }, them: { players, formation }, heroId,
 *      hero: { finishing, power, longShots, setPieces, shortPass, vision, crossing, control, agility, composure,
 *              tackling, marking, strength, heading, acceleration, sprint, diving, reflexes, handling, positioning },
 *      perks: Set | [], energy 0..100, help (aim and reactions, 1 = normal), rivals (how sharp they are, 1 = normal),
 *      drill (true: the training ground, which puts everybody in place itself: in a match he always starts with the ball),
 *      takerId (whose chance it is when he's in goal: the penalty, the shot, the header), big (a better chance than most of its kind), captain (true: he has the armband, and his men do what he says: order), shootout (true: a kick of a penalty shootout, the rest on the halfway line and no rebounds), dir (1 | -1), usKey ("home" | "away"), loc, seed, conditions }
 */
export function createArcade(o) {
  const rng = mkRng(o.seed ?? 1);
  const def = CHANCES[o.kind] || CHANCES.box;
  const slots = { us: buildSlotTable(o.us.players, o.us.formation), them: buildSlotTable(o.them.players, o.them.formation) };
  const h = o.hero || {};
  const perks = new Set(o.perks || []);
  const ps = [];
  const add = (p, side) => {
    const hero = p.id === o.heroId;
    const gk = p.position === "GK";
    const tired = hero ? 1 - clamp((70 - (o.energy ?? 90)) / 100, 0, 0.6) * 0.22 : 1;
    const a = {
      pace: hero ? (h.sprint + h.acceleration) / 2 : face(p, "pace"), sho: hero ? h.finishing : face(p, "shooting"), pas: hero ? h.shortPass : face(p, "passing"),
      def: hero ? h.tackling : face(p, "defending"), dri: hero ? h.control : face(p, "dribbling"), phy: hero ? h.strength : face(p, "physical"), ovr: Number(p.overall) || 60,
      head: hero ? h.heading : face(p, "physical"),
    };
    ps.push({
      id: p.id, name: p.name, side, gk, hero, pos: p.position, a, u: 50, v: 34, vu: 0, vv: 0, fu: side === "us" ? 1 : -1, fv: 0,
      max: topSpeed(hero ? h.sprint : a.pace) * tired * (side === "them" ? 0.97 + 0.03 * (o.rivals || 1) : 1) * (hero && perks.has("rapid") ? 1.05 : 1),
      acc: hero ? pushOf(h, perks) : 10.5 + (a.pace / 100) * 2, // (m/s²)
      cool: 0, stun: 0, down: 0, tack: (0.4 + rng() * 0.8) * (hero ? 0 : 1), run: null, think: rng() * 0.3, seed: rng(), have: 0,
    });
  };
  o.us.players.forEach((p) => add(p, "us"));
  o.them.players.forEach((p) => add(p, "them"));
  const A = {
    kind: o.kind, def, t: 0, limit: def.limit, dir: o.dir || 1, usKey: o.usKey || "home", ps, byId: Object.fromEntries(ps.map((p) => [p.id, p])), slots, rng,
    ball: { u: 52, v: 34, z: 0, vu: 0, vv: 0, vz: 0, curl: 0, owner: null, last: null, shot: null, air: false },
    phase: def.side === "dead" ? "aim" : "live", over: 0, result: null, log: [], buf: null, call: 0, skill: 0, skillCool: 0,
    help: o.help || 1, rivals: o.rivals || 1, h, perks, energy: o.energy ?? 90, captain: !!o.captain, stam: 1, gear: 0.3, wet: o.conditions?.weather === "rain" || o.conditions?.weather === "heavyRain", wind: o.conditions?.weather === "wind" ? (rng() - 0.5) * 1.6 : 0,
    tries: [], acted: null, // his shots ({ u, v, to, how }), and where he last did something
    passer: null, themHad: 0, stats: { shots: 0, passes: 0, passesOk: 0, dribbles: 0, tackles: 0, interceptions: 0, touches: 0, distance: 0 }, slow: 1, loc: o.loc || null, note: null, wall: [],
  };
  A.heroP = A.byId[o.heroId];
  setUp(A, o);
  if (o.shootout) {
    A.so = true;
    const taker = A.kind === "penalty" ? A.heroP.id : A.pen.by, n = { us: 0, them: 0 };
    ps.filter((p) => !p.gk && p.id !== taker).forEach((p) => at(p, 52.5, 34 + (p.side === "us" ? -1 : 1) * (1.3 + n[p.side]++ * 1.25)));
    const spare = keeper(A, A.kind === "penalty" ? "us" : "them");
    if (spare) at(spare, A.kind === "penalty" ? 103.8 : 1.2, 23.5);
  }
  return A;
}

const at = (p, u, v) => {
  p.u = u;
  p.v = v;
  p.vu = p.vv = 0;
};
/** Everyone in shape for a ball at (u, v). */
function shape(A, u, v, poss) {
  const ball = { x: u, y: v };
  A.ps.forEach((p) => {
    const s = A.slots[p.side][p.id];
    const q = s ? shapeTarget(s, p.side === "us" ? 1 : -1, ball, poss === p.side, "play") : { x: 52, y: 34 };
    at(p, q.x + (A.rng() - 0.5) * 2, q.y + (A.rng() - 0.5) * 2);
  });
}

/** Puts the men of the scene in place. */
function setUp(A, o) {
  // In a match his moments start with the ball at his feet (a keeper's start with theirs)
  const his = !o.drill && A.def.side !== "keeper" && A.def.side !== "dead";
  A.mine = his;
  const r = A.rng, hero = A.heroP, flip = r() < 0.5 ? 1 : -1, V = (d) => GOAL_V + d * flip;
  const mates = outfield(A, "us").filter((p) => p !== hero), opp = outfield(A, "them");
  const by = (list, pos) => [...list].sort((a, b) => pos.indexOf(a.pos) - pos.indexOf(b.pos) || b.a.ovr - a.a.ovr);
  const att = by(mates, ["FWD", "MID", "DEF"]), mid = by(mates, ["MID", "FWD", "DEF"]), backs = by(opp, ["DEF", "MID", "FWD"]), mids = by(opp, ["MID", "DEF", "FWD"]);
  const lead = (list) => list.sort((a, b) => (b.id === o.takerId ? 1 : 0) - (a.id === o.takerId ? 1 : 0)); // (in goal: the man whose chance it is comes first)
  const place = (list, spots) => spots.forEach(([u, v], i) => list[i] && at(list[i], u + (r() - 0.5) * 1.5, clamp(v + (r() - 0.5) * 1.5, 2, 66)));
  const gkT = keeper(A, "them"), gkU = keeper(A, "us");
  const start = (u, v, poss) => {
    shape(A, u, v, poss);
    if (gkT) at(gkT, 102.6, GOAL_V);
    if (gkU) at(gkU, poss === "us" ? 14 : 2.4, GOAL_V);
  };
  switch (A.kind) {
    case "through": {
      if (his) {
        // Just past the last man, who's at his shoulder
        const u0 = 75.2 + r() * 3.5;
        start(u0, V(3), "us");
        place(backs, [[u0 + 1.2, V(-3.5)], [u0 + 0.6, V(8.5)], [u0 + 1, V(-17)], [u0, V(20)]]);
        place(mids, [[u0 - 7, V(4)], [u0 - 6, V(-9)]]);
        place(att, [[u0 - 1, V(17)], [u0 - 3, V(-17)], [u0 - 11, V(7)]]);
        at(hero, u0, V(2 + r() * 1.5));
        give(A, hero, true);
        break;
      }
      const u0 = 63 + r() * 6;
      start(u0, V(6), "us");
      place(backs, [[80, V(-3)], [80.5, V(8)], [79, V(-17)], [79, V(20)]]);
      place(mids, [[68, V(4)], [70, V(-9)]]);
      at(mid[0], u0, V(8 + r() * 5));
      place(att.filter((p) => p !== mid[0]), [[77, V(18)], [73, V(-18)]]);
      at(hero, 77.5, V(2.5));
      give(A, mid[0], true);
      A.serve = { by: mid[0].id, type: "through", at: 0.75 + r() * 0.5 };
      break;
    }
    case "counter":
      start(50, V(6), "us");
      place(backs, [[73, V(1)], [71, V(12)], [60, V(-22)], [55, V(24)]]);
      place(mids, [[46, V(3)], [44, V(-10)], [43, V(14)]]);
      at(hero, 53, V(5));
      place(att, [[57, V(-14)], [55, V(20)]]);
      give(A, hero, true);
      break;
    case "box":
      start(84, V(6), "us");
      place(backs, [[93, V(1)], [92, V(8)], [91, V(-8)], [92, V(16)]]);
      place(mids, [[87.5, V(6.5)], [84, V(-4)]]);
      at(hero, 83.5 + r() * 2, V(7 + r() * 4));
      place(att, [[93, V(-3)], [90, V(14)], [80, V(-9)]]);
      give(A, hero, true);
      break;
    case "wing":
      start(80, V(26), "us");
      place(backs, [[96, V(-2)], [96, V(5)], [86, V(23)], [94, V(-12)]]);
      place(mids, [[85, V(12)], [84, V(-4)]]);
      at(hero, 78 + r() * 3, V(27));
      place(att, [[93, V(1)], [91, V(-9)], [85, V(6)]]);
      give(A, hero, true);
      break;
    case "cross":
      if (his) {
        // It has come in from the wing and he has it down, a man on his back
        start(94, V(10), "us");
        place(backs, [[90.6, V(-8.6)], [95.5, V(-4)], [93, V(18)], [97.5, V(4)]]);
        place(mids, [[87, V(-7)], [86, V(-13)]]);
        place(att.filter((p) => p !== mid[0]), [[96, V(8)], [88, V(9)]]);
        at(mid[0], 91, V(26));
        at(hero, 86.4 + r() * 2, V(-11.5 + r() * 2.5));
        give(A, hero, true);
        break;
      }
      start(92, V(25), "us");
      place(backs, [[99, V(1)], [98.5, V(-5)], [93, V(21)], [97, V(-13)]]);
      place(mids, [[91, V(4)], [90, V(-7)]]);
      at(hero, 90.5, V(-3));
      at(mid[0], 91, V(27));
      place(att.filter((p) => p !== mid[0]), [[95, V(5)], [88, V(9)]]);
      give(A, mid[0], true);
      A.serve = { by: mid[0].id, type: "cross", at: 1.0 + r() * 0.5 };
      break;
    case "create":
      start(62, V(4), "us");
      place(backs, [[82, V(-3)], [82.5, V(7)], [80, V(-19)], [80, V(21)]]);
      place(mids, [[69.5, V(4)], [72, V(-9)], [71, V(15)]]);
      at(hero, 60 + r() * 4, V(5));
      place(att, [[80, V(2)], [77, V(20)], [77, V(-19)]]);
      give(A, hero, true);
      break;
    case "freekick": {
      const u = clamp(A.loc?.u ?? 80 + r() * 6, 74, 90), v = clamp(A.loc?.v ?? V(4 + r() * 11), 14, 54);
      start(u, v, "us");
      const gu = L - u, gv = GOAL_V - v, gd = hyp(gu, gv);
      const n = gd < 22 ? 4 : 3, near = v > GOAL_V ? 1 : -1;
      const tu = L - u, tv = GOAL_V + near * 2.1 - v, td = hyp(tu, tv);
      by(opp, ["MID", "FWD", "DEF"]).slice(0, n).forEach((p, i) => {
        const w = (i - (n - 1) / 2) * 0.62;
        at(p, u + (tu / td) * 9.2 - (tv / td) * w, v + (tv / td) * 9.2 + (tu / td) * w);
        A.wall.push(p.id);
      });
      const free = opp.filter((p) => !A.wall.includes(p.id));
      place(by(free, ["DEF"]), [[94, V(-6)], [94, V(1)], [93, V(8)], [90, V(-13)]]);
      place(att, [[92.5, V(-4)], [92.5, V(3)], [92, V(10)], [88, V(-14)]]);
      // (his own men keep out of the way of a shot: either side of the lines to the two posts)
      const kept = [0, 0];
      mates.filter((p) => !p.gk && p.u > u + 1.2).forEach((p) => {
        const k = (p.u - u) / (L - u), gap = 1.1 + (p.u - u) * 0.01, lo = v + (GOAL_V - POST - v) * k - gap, hi = v + (GOAL_V + POST - v) * k + gap;
        if (p.v <= lo || p.v >= hi) return;
        const side = p.v - lo < hi - p.v ? 0 : 1;
        at(p, p.u, side ? hi + 1.1 * kept[1]++ : lo - 1.1 * kept[0]++);
      });
      at(hero, u - 1.6, v - 0.6);
      Object.assign(A.ball, { u, v, owner: null, last: hero.id });
      A.spot = { u, v };
      if (gkT) at(gkT, 103.6, GOAL_V - near * 0.7);
      break;
    }
    case "penalty":
      start(80, V(0), "us");
      A.ps.filter((p) => !p.gk && p !== hero).forEach((p, i) => at(p, 86.5 - (i % 3) * 1.6, 14 + ((i * 40) / 19 + 6) % 42));
      at(hero, 92.2, GOAL_V - 0.8);
      Object.assign(A.ball, { u: 94, v: GOAL_V, owner: null, last: hero.id });
      A.spot = { u: 94, v: GOAL_V };
      if (gkT) at(gkT, 104.7, GOAL_V);
      break;
    case "corner":
    case "cornerIn": {
      const cv = flip > 0 ? 67.4 : 0.6;
      start(90, V(0), "us");
      place(backs, [[101, V(3)], [100, V(-1)], [99, V(-5)], [97, V(2)]]);
      place(mids, [[95.5, V(5)], [94, V(-3)], [93, V(0)]]);
      place(att, [[95, V(1)], [94, V(-5)], [97, V(6)], [92, V(3)], [87, V(-2)]]);
      if (gkT) at(gkT, 103.4, V(0.6));
      A.flag = cv;
      if (A.kind === "corner") {
        at(hero, 104.2, cv + (flip > 0 ? 0.5 : -0.5));
        Object.assign(A.ball, { u: 104.4, v: cv, owner: null, last: hero.id });
        A.spot = { u: 104.4, v: cv };
      } else if (his) {
        at(mid[0], 103, cv);
        at(hero, 86.5 + r() * 2, V(-6 + r() * 12));
        place(mids, [[hero.u + 1.9, hero.v + 0.6], [hero.u + 1.2, hero.v - 1.9], [92.5, V(0)]]);
        give(A, hero, true);
      } else {
        at(hero, 91.5, V(-1));
        at(mid[0], 104.2, cv);
        give(A, mid[0], true);
        A.ball.u = 104.4;
        A.ball.v = cv;
        A.serve = { by: mid[0].id, type: "cross", at: 1.3 + r() * 0.5 };
      }
      break;
    }
    case "defend":
    case "press": {
      const deep = A.kind === "defend", u = deep ? 40 : 56;
      if (his) {
        // He has just taken it off them: the man he robbed and two more want it back
        const u0 = (deep ? 32 : 52) + r() * 4, foes = by(opp, deep ? ["FWD", "MID", "DEF"] : ["MID", "FWD", "DEF"]);
        start(u0, V(4), "us");
        place(by(mates, ["MID", "FWD", "DEF"]), deep ? [[u0 + 9, V(-9)], [u0 + 14, V(9)], [u0 + 4, V(22)]] : [[u0 + 8, V(-10)], [u0 + 11, V(13)], [u0 - 8, V(2)]]);
        at(hero, u0, V(4));
        place(foes, [[u0 + 2.6, V(5.5)], [u0 + 7, V(0)], [u0 + 6, V(12)], [u0 - 4, V(-6)]]);
        foes[0].stun = 0.5;
        if (gkU) at(gkU, 5, GOAL_V);
        give(A, hero, true);
        A.stats.tackles = 1;
        A.from = u0;
        break;
      }
      start(u, V(5), "them");
      const run = by(opp, deep ? ["FWD", "MID", "DEF"] : ["MID", "FWD", "DEF"]);
      at(run[0], u, V(6));
      run[0].fu = -1;
      at(hero, u - (deep ? 9 : 8), V(3));
      place(run.slice(1), deep ? [[u - 3, V(-12)], [u + 4, V(20)]] : [[u - 9, V(-10)], [u - 7, V(18)], [u + 9, V(-2)]]);
      place(by(mates, ["DEF", "MID", "FWD"]), deep ? [[24, V(-7)], [27, V(17)], [30, V(-20)]] : [[u - 17, V(-8)], [u - 18, V(8)]]);
      if (gkU) at(gkU, 3, GOAL_V);
      give(A, run[0], true);
      A.danger = 5.2 + r() * 2.2;
      break;
    }
    case "keeper": {
      const u = (o.big ? 14 : 19) + r() * (o.big ? 4 : 7);
      start(u + 4, V(6), "them");
      const run = lead(by(opp, ["FWD", "MID", "DEF"]));
      at(run[0], u + 5, V(3 + r() * 9));
      run[0].fu = -1;
      place(run.slice(1), [[u - 2, V(-8)], [u + 6, V(17)]]);
      place(by(mates, ["DEF", "MID", "FWD"]), o.big ? [[u - 6, V(-7)], [u - 3, V(14)], [u + 6, V(4)]] : [[u - 7, V(-4)], [u - 5, V(12)], [u + 1, V(1)]]);
      at(hero, 2.2, GOAL_V);
      give(A, run[0], true);
      A.danger = (o.big ? 0.9 : 1.3) + r() * (o.big ? 0.8 : 1.5);
      break;
    }
    case "keeperLong": {
      const u = 20.5 + r() * 6;
      start(u + 6, V(5), "them");
      const run = lead(by(opp, ["MID", "FWD", "DEF"]));
      at(run[0], u + 2.5, V(1 + r() * 11));
      run[0].fu = -1;
      place(run.slice(1), [[u - 7, V(-9)], [u - 5, V(16)], [u + 8, V(-8)]]);
      place(by(mates, ["DEF", "MID", "FWD"]), [[u - 9, V(-6)], [u - 8, V(13)], [u - 4.5, V(-2)]]);
      at(hero, 2.6, GOAL_V);
      give(A, run[0], true);
      A.danger = 0.7 + r() * 0.9;
      break;
    }
    case "keeperCross":
    case "keeperCorner": {
      // Somebody out wide, and his man in the middle of it
      const dead = A.kind === "keeperCorner", cv = flip > 0 ? 67.4 : 0.6, u = dead ? 0.8 : 8 + r() * 8;
      start(12, V(dead ? 0 : 18), "them");
      const run = lead(by(opp, ["FWD", "MID", "DEF"])), wing = by(opp, ["MID", "FWD", "DEF"]).find((p) => p !== run[0]) || run[0], rest = run.filter((p) => p !== wing);
      at(wing, u, dead ? cv : V(24 + r() * 3));
      place(rest, dead ? [[9, V(-2)], [7.5, V(4)], [11, V(-7)], [8, V(0)], [17, V(2)]] : [[13, V(-4)], [14, V(4)], [20, V(-1)]]);
      place(by(mates, ["DEF", "MID", "FWD"]), dead ? [[7, V(-1)], [5.6, V(4)], [8.6, V(-5)], [6, V(1)], [11, V(3)]] : [[10, V(-3)], [10.5, V(4)], [12.5, V(20)], [16, V(0)]]);
      at(hero, 1.8, V(dead ? 0 : 1));
      give(A, wing, true);
      if (dead) Object.assign(A.ball, { u: 0.8, v: cv });
      // (one in three drops where a keeper can come for it)
      const his1 = !o.big && r() < 0.36;
      A.serve = { by: wing.id, type: "cross", at: 0.9 + r() * 0.5, to: his1 ? { u: 3.4 + r() * 2.8, v: V((r() - 0.5) * 8) } : { u: 6.8 + r() * 3.4, v: V(-5.5 + r() * 9) } };
      A.target = rest[0]?.id;
      break;
    }
    case "keeperFk": {
      const u = clamp(A.loc?.u ?? 20 + r() * 6, 17.5, 28), v = clamp(A.loc?.v ?? V(4 + r() * 11), 14, 54);
      start(u, v, "them");
      const run = lead(by(opp, ["MID", "FWD", "DEF"])), d = hyp(u, GOAL_V - v), near = v > GOAL_V ? 1 : -1, tu = -u, tv = GOAL_V + near * 2.1 - v, td = hyp(tu, tv), n = d < 22 ? 4 : 3;
      by(mates, ["MID", "FWD", "DEF"]).slice(0, n).forEach((p, i) => {
        const w = (i - (n - 1) / 2) * 0.62;
        at(p, u + (tu / td) * 9.2 - (tv / td) * w, v + (tv / td) * 9.2 + (tu / td) * w);
        A.wall.push(p.id);
      });
      place(run.slice(1), [[12, V(-5)], [12.5, V(4)], [14, V(9)]]);
      place(by(mates.filter((p) => !A.wall.includes(p.id)), ["DEF", "MID", "FWD"]), [[10.5, V(-5)], [11, V(4)], [12, V(9)]]);
      at(run[0], u - (tu / td) * 3, v - (tv / td) * 3 + 0.8);
      at(hero, 0.7, GOAL_V - near * 0.9);
      Object.assign(A.ball, { u, v, owner: null, last: run[0].id });
      A.spot = { u, v };
      // Over the wall and down into its corner, or hard at the other one
      const over = r() < 0.62;
      A.pen = { by: run[0].id, at: 1.6 + r() * 0.7, fk: true, v: near * (over ? 1 : -1) * (1.7 + r() * 1.5), high: over ? 0.55 + r() * 0.45 : r() * 0.7, curl: near * (over ? 1 : -1) * (3 + r() * 4), power: over ? 0.18 + r() * 0.2 : 0.55 + r() * 0.3 };
      break;
    }
    case "keeperOne": {
      start(30, V(4), "them");
      const run = lead(by(opp, ["FWD", "MID", "DEF"]));
      at(run[0], 27, V(3 + r() * 4));
      run[0].fu = -1;
      place(by(mates, ["DEF", "MID", "FWD"]), [[31, V(-3)], [32, V(10)]]);
      at(hero, 4, GOAL_V);
      give(A, run[0], true);
      A.danger = 1.8 + r() * 0.9;
      break;
    }
    case "keeperPen": {
      start(22, V(0), "them");
      const run = lead(by(opp, ["FWD", "MID", "DEF"]));
      A.ps.filter((p) => !p.gk && p !== run[0]).forEach((p, i) => at(p, 18.8 + (i % 3) * 1.5, 14 + ((i * 40) / 19 + 6) % 42));
      at(run[0], 14.5, GOAL_V + 1.2);
      run[0].fu = -1;
      at(hero, 0.4, GOAL_V);
      Object.assign(A.ball, { u: 11, v: GOAL_V, owner: null, last: run[0].id });
      A.pen = { by: run[0].id, at: 1.7 + r() * 0.9, side: (r() < 0.5 ? -1 : 1) * (0.55 + r() * 0.42), high: r() * 0.8, hint: r() < 0.7 };
      break;
    }
    default:
      start(80, V(0), "us");
      give(A, hero, true);
  }
  // Their keeper is where he should be for a ball that's already in front of him
  if (his && gkT && A.ball.u > 80) {
    const du = A.ball.u - L, dv = A.ball.v - GOAL_V, d = hyp(du, dv) || 1, out = clamp(d * 0.24, 1.4, 3.8);
    at(gkT, L + (du / d) * out, GOAL_V + (dv / d) * out);
  }
  // They come into the picture on the move, not from a standing start
  const way = A.def.side === "attack" || his ? 1 : -1, stroll = { through: his ? 5 : 2.6, counter: 4.2, defend: 3.4, press: 2.2, wing: 2.4, create: 1.6, box: 1, keeper: 2.2, keeperOne: 4, keeperLong: 1.6, keeperCross: 2.4 }[A.kind] || 0;
  A.ps.forEach((p) => !p.gk && (p.vu = way * stroll * (0.8 + r() * 0.3) * (p === hero && A.kind === "through" && !his ? 0.4 : 1)));
  A.ps.forEach((p) => {
    const d = dist(p, A.ball) || 1;
    if (A.ball.owner !== p.id) {
      p.fu = (A.ball.u - p.u) / d;
      p.fv = (A.ball.v - p.v) / d;
    }
  });
}

// ── What a kick would be ─────────────────────────────────────────────────────
export const deadSigma = (A) => ((1.18 - clamp((A.h.setPieces - 25) / 74, 0, 1)) * (A.kind === "penalty" ? 0.42 : 0.95) * (A.perks.has("deadball") ? 0.7 : 1) * (A.kind === "penalty" && A.perks.has("nerveless") ? 0.6 : 1)) / clamp(A.help, 0.6, 1.5);
/** How much of the pressure on him gets to him. */
export const nerves = (h) => 1.15 - h.composure / 160;
/** Finishing error in metres at the goal. */
export function heroSigma(A, { head = false } = {}) {
  const p = A.heroP, D = hyp(L - p.u, GOAL_V - p.v), far = clamp((D - 17) / 6, 0, 1);
  const skill = head ? A.h.heading : lerp(A.h.finishing, A.h.longShots, far);
  const press = pressure(A, p) * nerves(A.h) * (A.perks.has("snapshot") ? 0.5 : 1);
  const run = clamp(hyp(p.vu, p.vv) / 9, 0, 1) * 0.22;
  let s = (0.2 + (1 - clamp((skill - 30) / 69, 0, 1)) * 1.0) * Math.pow(Math.max(6, D) / 15, 0.8) * (1 + press * 0.55 + run);
  if (head) s *= A.kind === "cornerIn" ? 3.7 : 2.6; // (a crowd round him at a corner)
  if (A.perks.has("clinical") && !far && !head) s *= 0.78;
  if (A.perks.has("aerial") && head) s *= 0.7;
  if (A.perks.has("rangefinder") && far) s *= 0.75;
  if (A.energy < 45) s *= 1.12;
  return s / clamp(A.help, 0.6, 1.5);
}

/** Where the hero will strike the ball: where it lies, or where he'll meet it. */
export function kickFrom(A) {
  const b = A.ball;
  if (A.phase === "aim") return A.spot;
  if (b.owner === A.heroP.id) return { u: b.u, v: b.v };
  return b.drop && b.z > 0.5 ? b.drop : meet(A, A.heroP);
}
/** Is the ball his to hit, or on its way to him? "own" | "coming" | null */
export function heroBall(A) {
  const b = A.ball, p = A.heroP;
  if (A.phase === "aim" || b.owner === p.id) return "own";
  if (p.gk || b.owner || A.result) return null;
  const ours = b.last && A.byId[b.last].side === "us";
  if (b.target === p.id || (b.cross && b.drop && hyp(b.drop.u - p.u, b.drop.v - p.v) < 9) || (ours && meet(A, p).t < 1.1) || (A.saved && meet(A, p).t < 0.9)) return "coming";
  return null;
}

/**
 * What a kick in the direction (du, dv) at this power means. Right at a
 * team-mate it's a pass to him, wherever he stands, in front of the goal too;
 * anywhere else it's a shot that way. Nobody is looked for beside the line.
 * (to: the man he had in his sights as he let go: it stays his.)
 * → { type: shot | pass | cross | space (a shot, but not at the goal), label, q (the man), a (angle), vg (where it meets the goal line), D, chip }
 */
export function intent(A, du, dv, power = 0.5, chip = false, to = null) {
  const f = kickFrom(A), p = A.heroP, n = hyp(du, dv) || 1, x = du / n, y = dv / n, a = Math.atan2(y, x), out = { a, x, y, from: { u: f.u, v: f.v }, power, chip: !!chip };
  const vg = x > 0.05 ? f.v + (y * (L - f.u)) / x : null, D = vg == null ? 99 : hyp(L - f.u, vg - f.v);
  const goalward = vg != null && A.kind !== "corner" && D < 60 && Math.abs(vg - GOAL_V) < POST + 1.1 + D * 0.1;
  if (A.kind === "corner") {
    // Hung up where the pull says: further is longer. For a man only if he's on the line, about there
    const d = clamp(14 + power * 34, 14, 50), u = clamp(f.u + x * d, 84, 103), v = clamp(f.v + y * d, 14, 54), q = onLine(A, f, x, y, 1, 0.03, (m) => hyp(m.u - u, m.v - v)), near = q && hyp(q.u - u, q.v - v) < 6 ? q : null;
    return { ...out, type: "cross", label: near ? `Cross: ${last(near.name)}` : "Cross", q: near, u, v };
  }
  // (across the goal a man has to be in the way of it; elsewhere a finger's width beside him will do)
  const had = to != null && A.byId[to], mate = A.kind === "penalty" ? null : had && had.side === "us" ? had : goalward ? onLine(A, f, x, y, 0.6, 0.01) : onLine(A, f, x, y, 1.1, 0.035);
  if (mate) {
    // (from out wide, a lifted one to a man in the box is a cross)
    const wide = f.u > 74 && Math.abs(f.v - GOAL_V) > 11 && mate.u > 87 && Math.abs(mate.v - GOAL_V) < 15;
    if (wide && chip) return { ...out, type: "cross", label: `Cross: ${last(mate.name)}`, q: mate };
    return { ...out, type: "pass", label: `${chip ? "Lofted pass" : "Pass"}: ${last(mate.name)}`, q: mate };
  }
  const label = chip ? "Chip" : "Shot";
  if (goalward) return { ...out, type: "shot", label, vg, D };
  return { ...out, type: "space", label: f.u < 40 && !A.drill ? "Clear it" : label };
}
/** The team-mate a line from f along (x, y) runs into: the first of them, or the best by `rank`. Within `wide` metres of it, and `more` for every metre away. */
function onLine(A, f, x, y, wide, more, rank = null) {
  let best = null, least = 1e9;
  for (const q of A.ps) {
    if (q.side !== "us" || q === A.heroP) continue;
    const du = q.u - f.u, dv = q.v - f.v, along = du * x + dv * y;
    if (along < 1.2 || along > 62 || Math.abs(du * y - dv * x) > wide + along * more) continue;
    const k = rank ? rank(q) : along;
    if (k < least) (best = q), (least = k);
  }
  return best;
}
/** From one angle to another, the short way round. */
const turned = (to, a) => Math.atan2(Math.sin(to - a), Math.cos(to - a));
const last = (name) => String(name || "").split(" ").slice(-1)[0];

/** Height at the goal for a strike of this power that hits the ball sy below (+) or above (−) its middle. */
const shotHeight = (power, sy) => Math.max(0.12, 0.15 + (0.55 + 0.75 * power) * (1 + sy) + Math.max(0, sy) ** 2 * (1.2 + 2.2 * power));
/** Bend, m/s² to the right: hit it on the right and it goes round to the left. How much is his curl. */
export const bend = (A, sx) => -sx * (A.kind === "freekick" ? 9.5 : 8.2) * (0.6 + (A.h.curl ?? 60) / 150) * (A.perks.has("curler") || (A.perks.has("deadball") && A.phase === "aim") ? 1.35 : 1);
const shotPower = (A, it) => (A.kind === "penalty" ? 0.32 + it.power * 0.6 : A.kind === "freekick" ? 0.02 + it.power * 0.5 : Math.max(0.12, it.power));

/** Everything about a shot before anybody misses anything. */
function shotOf(A, it, sx, sy, head = false) {
  const chip = !head && !!it.chip, power = shotPower(A, it), curl = head ? 0 : bend(A, sx);
  // (a chip hangs: the softer, the higher over the keeper and the longer it takes)
  const T = chip ? clamp(it.D / lerp(10.5, 17, it.power), 0.75, 2.3) : it.D / shotSpeed(A, A.heroP, power, head);
  const ground = !head && !chip && sy < -0.45; // over the top of it: along the grass
  return { power, T, curl, chip, ground, v: clamp(it.vg - GOAL_V + 0.5 * curl * T * T, -9, 9), z: ground ? 0.12 : head ? 0.3 + it.power * 1.1 - sy * 0.8 : chip ? clamp(0.95 + sy * 0.9 + Math.max(0, it.power - 0.6) * 1.6, 0.2, 3) : shotHeight(it.power, sy) };
}
/** How much of a kick's line he sees beforehand, 0.4..1. */
export const seen = (A) => clamp(0.45 + ((A.phase === "aim" ? A.h.setPieces : A.h.vision) / 100) * 0.5 * A.help + (A.perks.has("deadball") && A.phase === "aim" ? 0.2 : 0), 0.4, 1);
/** The line of a kick as he sees it: [{ u, v, z }], and `.end` where it's going if he can see that far. */
export function kickLine(A, it, sx = 0, sy = 0) {
  const f = it.from, pts = [];
  if (it.type === "shot") {
    const s = shotOf(A, it, sx, sy), see = seen(A);
    const T = s.T, tz = s.z, tv = GOAL_V + s.v, du = L - f.u, dv = tv - f.v, d = hyp(du, dv) || 1, nu = -dv / d, nv = du / d, vz = (tz - 0.1) / T + 0.5 * G * T;
    for (let i = 1; i <= 18; i++) {
      const k = (i / 18) * see, t = T * k, side = 0.5 * s.curl * (t * t - T * t);
      pts.push({ u: f.u + du * k + nu * side, v: f.v + dv * k + nv * side, z: s.ground ? 0.1 : Math.max(0.05, 0.1 + vz * t - 0.5 * G * t * t) });
    }
    pts.end = see >= 0.8 ? { u: L, v: tv, z: tz } : null;
    return pts;
  }
  const lob = it.type === "cross" ? it.chip || sy > -0.35 : lofted(it, sy), to = it.type === "cross" ? { u: it.u, v: it.v } : it.q ? leadOf(A, { ...A.heroP, u: f.u, v: f.v }, it.q, { lob, power: it.power }) : { u: f.u + it.x * (8 + it.power * 26), v: f.v + it.y * (8 + it.power * 26) };
  const d = hyp(to.u - f.u, to.v - f.v), T = it.type === "pass" && lob ? lobTime(d, it.power) : clamp(d / 21, 0.75, 2.1) * (it.type === "cross" && it.chip && A.phase === "aim" ? HANG : 1), nu = -(to.v - f.v) / (d || 1), nv = (to.u - f.u) / (d || 1), c = lob ? bend(A, sx) * 0.7 : 0;
  for (let i = 1; i <= 14; i++) {
    const k = i / 14, t = T * k, side = 0.5 * c * (t * t - T * t);
    pts.push({ u: lerp(f.u, to.u, k) + nu * side, v: lerp(f.v, to.v, k) + nv * side, z: lob ? Math.max(0.05, 0.5 * G * t * (T - t)) : 0.05 });
  }
  pts.end = { u: to.u, v: to.v, z: 0 };
  return pts;
}

const HANG = 1.28; // how much longer a chipped corner is in the air (in open play every cross is a chip)
/** Does a pass leave the ground? */
const lofted = (it, sy) => !!it.chip || sy > 0.35;

/** How good his crosses are, 0..1.1 (from a corner his set pieces count too). */
export const crossSkill = (h, perks, dead = false) => clamp((h.crossing * (dead ? 0.6 : 1) + (dead ? h.setPieces * 0.4 : 0) - 33) / 66, 0, 1) * (has(perks, "whipped") ? 1.1 : 1);
/** He kicks it (or heads it). sx, sy: where on the ball, −1..1, right and down. */
function doKick(A, it, sx = 0, sy = 0, head = false) {
  const p = A.heroP, b = A.ball, dead = A.phase === "aim", miss = Math.max(0, it.power - 0.82) * 1.9 + Math.max(0, hyp(sx, sy) - 0.85) * 1.6;
  if (it.type === "shot") {
    const f = dead ? A.spot : b, s = shotOf(A, { ...it, D: hyp(L - f.u, it.vg - f.v) }, sx, sy, head);
    shootAt(A, p, { v: s.v, z: s.z }, { power: s.power, time: s.chip ? s.T : 0, ground: s.ground, sigma: (s.chip ? (A.perks.has("dink") ? 0.4 : 0.8) : 1) * (A.first && A.perks.has("firsttime") ? 0.7 : 1) * (dead ? deadSigma(A) * (1 + Math.abs(sx) * 2.6 * clamp(1.05 - A.h.setPieces / 100, 0, 0.7)) : heroSigma(A, { head })) * (1 + miss), head, curl: s.curl, spot: dead ? { ...A.spot } : null });
    if (dead) b.shot.v0.z = 0.1;
    return;
  }
  if (it.type !== "space") {
    A.stats.passes++;
    A.heroPass = { t: A.t, to: it.q?.id };
  }
  if (A.perks.has("onetwo")) A.burst = { t: 2, k: 1 };
  if (it.type === "cross") {
    const q = it.q, u = q ? clamp(q.u + q.vu * 0.75 + 1, 86, 101.5) : it.u, v = q ? q.v + q.vv * 0.75 : it.v, k = crossSkill(A.h, A.perks, dead);
    if (sy <= -0.35 && q && !it.chip) return passTo(A, p, { ...q, u, v, vu: 0, vv: 0 }, { power: Math.max(0.55, it.power) }); // drilled across the ground
    // (from a dead ball it goes where it was put, not to the man)
    return crossTo(A, p, dead ? lerp(it.u, u, 0.35) : u, dead ? lerp(it.v, v, 0.35) : v, k, bend(A, sx) * 0.6, dead && it.chip ? HANG : 1);
  }
  // (as hard as he pulled, no harder and no softer)
  if (it.q) return passTo(A, p, it.q, { lob: lofted(it, sy), power: it.power, curl: lofted(it, sy) ? bend(A, sx) * 0.5 : 0 });
  // (into space it leaves as quick as a shot too, and runs as far as its weight says)
  const sp = shotSpeed(A, p, it.power), up = Math.max(it.chip ? 0.7 : 0, sy), roll = (sp * sp) / 2 / (6 + it.power * 10 + it.power ** 2 * 30);
  return strike(A, p, it.x * sp * (1 - up * 0.25), it.y * sp * (1 - up * 0.25), up * (4 + it.power * 7), { curl: bend(A, sx) * 0.4, roll });
}

/** How quick the step of a trick is, m/s. */
export const stepSpeed = (h) => 4.6 + h.agility / 34;
/** Chance (0..1) of winning the ball off a man with this dribbling; front: 1 = square in front of him. */
export const tackleWin = (h, perks, dri, { front = 0.6, slide = false } = {}) => 0.38 + (h.tackling - dri) / 105 + front * 0.12 + (slide ? 0.08 : 0) + (has(perks, "ironman") ? 0.13 : 0);
/** A keeper's dive in m/s, and how many metres he puts right by himself when he goes the right way. */
export const diveSpeed = (h, perks, pen = false) => (pen ? 3.3 : 3.8) + (h.diving / 100) * 1.9 + (has(perks, "reach") ? 0.5 : 0) + (pen && has(perks, "spotreader") ? 0.6 : 0);
export const diveSure = (h, perks, pen = false, help = 1) => 0.35 + (h.reflexes / 100) * 0.75 * clamp(help, 0.6, 1.4) + (has(perks, "reach") ? 0.2 : 0) + (pen && has(perks, "spotreader") ? 0.3 : 0);
/** Chance of holding a shot, standing or diving: off = metres from his middle, pace in m/s; ease: the difficulty setting (1 = normal, more is easier). */
export const holdChance = (hands, perks, off, pace, wet = false, ease = 1) => clamp(0.42 + hands / 165 - off * 0.2 - Math.max(0, pace - 17) * 0.036 - (wet ? 0.15 : 0) + (has(perks, "catcher") ? 0.2 : 0) + (ease - 1) * 0.35, 0.03, 0.96);
/** Chance of taking the ball off a man's feet once he's down at it. */
export const smotherChance = (h, perks) => 0.5 + h.positioning / 260 + (has(perks, "sweeper") ? 0.18 : 0);

// ── What the hero does ───────────────────────────────────────────────────────
function heroPress(A, e, x, y) {
  const p = A.heroP, b = A.ball, mine = b.owner === p.id;
  if (e.type === "kick") {
    if (p.stun > 0 && mine) return;
    const it = e.it || intent(A, e.du, e.dv, e.power ?? 0.5, e.chip, e.to);
    if (mine) {
      const at = it.type === "shot" ? it : { ...it, from: { u: b.u, v: b.v } };
      return void doKick(A, at, e.sx, e.sy);
    }
    // On its way to him: he hits it the moment he gets there
    if (heroBall(A) === "coming" || !b.owner) A.buf = { it, sx: e.sx || 0, sy: e.sy || 0, until: A.t + 2.4 };
    else A.call = 1.6;
    return;
  }
  if (e.type === "call" && !mine) A.call = 1.6;
  if (e.type === "skill" && mine && A.skillCool <= 0) {
    A.skill = A.perks.has("trickster") ? 0.62 : 0.46;
    A.skillCool = A.perks.has("trickster") ? 1.1 : 1.6;
    A.tricks = (A.tricks || 0) + 1;
    // A step to the side he's told, or away from the nearest man
    const near = A.ps.filter((q) => q.side === "them" && !q.gk).sort((a, c) => dist(a, p) - dist(c, p))[0];
    let sy = Math.abs(e.y || 0) > 0.3 ? Math.sign(e.y) : near ? Math.sign(p.v - near.v) || 1 : 1;
    if (p.v < 5) sy = 1;
    if (p.v > W - 5) sy = -1;
    A.step = { t: 0.24, v: sy * stepSpeed(A.h), u: Math.max(1.5, p.vu * 0.85) };
    return;
  }
  if (e.type === "lunge" && !mine && !p.gk && !p.lunge && (p.tack > 0 || p.down > 0 || p.stun > 0)) {
    // (still getting over the last one: he goes in as soon as he can, or it's gone)
    A.late = { e, until: A.t + 0.5 };
    return;
  }
  if (e.type === "lunge" && !mine && !p.gk && !p.lunge) {
    A.late = null;
    // Into the tackle: the harder, the further, down to a slide
    const slide = (e.power || 0) > 0.55, db = dist(p, b) || 1, n = hyp(e.du, e.dv) || 1;
    let du = e.du / n, dv = e.dv / n;
    // (if it's more or less at the ball, it's at the ball)
    const lead = 0.12, bu = (b.u + (b.owner ? A.byId[b.owner].vu : b.vu) * lead - p.u) / db, bv = (b.v + (b.owner ? A.byId[b.owner].vv : b.vv) * lead - p.v) / db;
    if (du * bu + dv * bv > 0.7 - (A.help - 1) * 0.3 && db < 4.5) (du = bu), (dv = bv);
    const m = hyp(du, dv) || 1;
    p.lunge = { t: 0, T: slide ? 0.55 : 0.3, du: du / m, dv: dv / m, sp: slide ? 8.6 : 6.4, slide };
    p.tack = slide ? 1.7 : 1.05;
    p.leg = { at: A.t, slide, du: p.lunge.du, dv: p.lunge.dv }; // (for whoever draws it)
    if (slide) p.down = A.perks.has("cleanslide") ? 0.6 : 0.95;
    note(A, "tackle", p);
    return;
  }
  if (e.type === "dive" && p.gk && !p.dive) {
    const y1 = clamp(e.y || 0, -1, 1), pow = clamp(e.power ?? 0.8, 0.15, 1), pen = A.kind === "keeperPen";
    let v = p.v + y1 * 3.3, z = 0.2 + clamp(e.z ?? 0.3, 0, 1) * 2.1;
    // Near enough where it's going and good hands do the rest
    const c = b.shot && b.shot.side === "them" ? crossing(A, p) : null, sure = diveSure(A.h, A.perks, pen, A.help);
    if (e.jump) return void jump(A, p, c && Math.abs(c.v - p.v) < 1.3 ? c.v : b.cross && b.drop && Math.abs(b.drop.v - p.v) < 1.3 ? b.drop.v : p.v);
    // Out in front of him, or down at somebody's feet: to the ball, if that's about the way he goes
    const foe = !c && !pen && b.z < 0.9 && (b.owner ? A.byId[b.owner].side === "them" : !b.shot), db = dist(p, b), own = foe && b.owner && A.byId[b.owner];
    const n = hyp(e.du || 0, e.dv || 0) || 1, at = foe && db < 4.2 && (e.fwd ? ((b.u - p.u) * (e.du || 0) + (b.v - p.v) * (e.dv || 0)) / n > db * 0.45 : db < 3.1 && ((b.v - p.v) * y1 > 0 || Math.abs(b.v - p.v) < 0.9));
    if (at || e.fwd) {
      const T = 0.1 + db / 14, to = at ? { u: b.u + (own ? own.vu : b.vu) * T, v: b.v + (own ? own.vv : b.vv) * T } : { u: p.u + ((e.du || 1) / n) * (1.5 + pow * 1.9), v: p.v + ((e.dv || 0) / n) * (1.5 + pow * 1.9) };
      return void plunge(A, p, to.u, to.v, { speed: diveSpeed(A.h, A.perks) * (0.85 + pow * 0.25) });
    }
    if (c && Math.sign(c.v - p.v) === Math.sign(v - p.v) && Math.abs(c.v - p.v) > 0.5) v = Math.abs(c.v - v) < sure * 1.9 ? c.v : v + Math.sign(c.v - v) * sure;
    if (c && Math.abs(c.v - v) < 0.7 && Math.abs(c.z - z) < sure * 1.3) z = c.z;
    dive(A, p, v, z, { speed: diveSpeed(A.h, A.perks, pen) * (0.7 + pow * 0.3) });
  }
}

/** His leg out, or the slide: he has to get to the ball. */
function heroLunge(A, dt) {
  const p = A.heroP, l = p.lunge, b = A.ball, o = b.owner && A.byId[b.owner];
  l.t += dt;
  const sp = l.t < l.T * 0.7 ? l.sp : l.sp * Math.exp(-(l.t - l.T * 0.7) * 7);
  go(p, l.du * sp, l.dv * sp, dt, 2.4);
  const foot = { u: p.u + l.du * (l.slide ? 0.8 : 0.5), v: p.v + l.dv * (l.slide ? 0.8 : 0.5) }, d = Math.min(dist(foot, b), dist(p, b));
  if (l.done) {
    if (l.t > l.T) p.lunge = null;
    return;
  }
  if (d < (l.slide ? 1.0 : 0.85) && b.z < 0.7 && (!o || o.side === "them")) {
    l.done = true;
    if (!o) return void (p.cool <= 0 && takeBall(A, p));
    const front = ((p.u - o.u) * o.fu + (p.v - o.v) * o.fv) / (dist(p, o) || 1); // 1 = square in front of him
    const win = tackleWin(A.h, A.perks, o.a.dri, l.slide ? { front, slide: true } : { front }) - (A.rivals - 1) * 0.12 + (A.help - 1) * 0.15 - (A.kind === "press" ? 0.07 : 0);
    if (A.rng() < clamp(win, 0.12, 0.93)) {
      A.stats.tackles++;
      o.stun = 0.9;
      takeBall(A, p, true);
      return;
    }
    const foul = (l.slide ? 0.3 : 0.1) * (front < -0.2 ? 2 : 1) * careful(A, l);
    if (A.rng() < foul) fouled(A, o, l.slide);
    else p.stun = l.slide ? 0 : 0.7;
    return;
  }
  // The man and not the ball
  if (o && o.side === "them" && dist(p, o) < 0.55 && d > 1) {
    l.done = true;
    if (A.rng() < (l.slide ? 0.75 : 0.35) * careful(A, l)) fouled(A, o, l.slide);
    return;
  }
  if (l.t > l.T) {
    p.lunge = null;
    if (!l.slide) p.stun = Math.max(p.stun, 0.3); // off balance for a moment
  }
}
const careful = (A, l) => (A.perks.has("cleansheet") ? 0.6 : 1) * (l.slide && A.perks.has("cleanslide") ? 0.4 : 1);
const fouled = (A, o, slide) => end(A, "foulBy", { spot: { u: o.u, v: o.v }, pen: o.u < 16.5 && Math.abs(o.v - GOAL_V) < 20.2, card: slide && A.rng() < 0.45 ? "yellow" : A.rng() < 0.12 ? "yellow" : null, on: o.id });

// ── Winning and losing the ball ──────────────────────────────────────────────
/** From how far a loose ball comes to his feet, in metres. */
export const magnetOf = (A) => 2.6 + ((A.h.control ?? 60) / 100) * 0.8 + (A.perks.has("velcro") ? 0.7 : 0);
/** … and how close a pass of theirs has to come for him to cut it out: he sees it coming. */
export const cutReach = (A) => magnetOf(A) * (0.4 + (A.h.marking ?? 60) / 400) * (A.perks.has("reader") ? 1.35 : 1);
/** Chance that a pass this quick (m/s) bounces off him. */
export const heavyTouch = (h, perks, sp) => (has(perks, "cushion") || sp <= 15 ? 0 : clamp((sp - 13) * 0.028 * (1.25 - h.control / 100), 0, 1));
/**
 * A loose ball near the hero comes to him, and one he has passed does the same
 * for the man it's meant for (or whoever of his is near). The others get no
 * such help: they have to get a foot to it.
 */
function magnet(A, dt) {
  const b = A.ball, h = A.heroP, by = b.last && A.byId[b.last];
  if (b.owner || b.shot || b.z > 1 || A.net || A.result) return;
  const can = (p) => p && !p.gk && p.cool <= 0 && p.stun <= 0 && p.down <= 0 && !p.lunge;
  const near = (p, r) => {
    const d = dist(p, b);
    // (a ball he has just played away from himself is let go)
    return d < r && !(by === p && (b.vu * (b.u - p.u) + b.vv * (b.v - p.v)) / (d || 1) > 2.5) ? 1 - d / r : 0;
  };
  // (a pass of theirs has to come closer to him than one of his own)
  const theirs = by && by.side === "them" && b.target;
  let p = can(h) && !(by === h && b.target) ? h : null, k = p ? near(p, theirs ? cutReach(A) : magnetOf(A)) : 0;
  if (!k && by === h) {
    for (const q of A.ps) {
      if (q.side !== "us" || q === h || !can(q)) continue;
      const n = near(q, q.id === b.target ? 3 : 2.2);
      if (n > k) (p = q), (k = n);
    }
  }
  if (!k) return;
  const d = dist(p, b) || 1, sp = clamp(hyp(b.vu, b.vv) * 0.8, 5, 13), q = 1 - Math.exp(-dt * (4 + k * 14));
  b.vu += (p.vu + ((p.u - b.u) / d) * sp - b.vu) * q;
  b.vv += (p.vv + ((p.v - b.v) / d) * sp - b.vv) * q;
}

/** Has anybody got to a loose ball? */
function contest(A) {
  const b = A.ball;
  if (b.shot || A.result) return shotContact(A);
  if (b.z > (A.heroP.gk && airborne(A.heroP) ? 3 : 2.7)) return;
  if (b.z > 1.0) return header(A);
  const sp = hyp(b.vu, b.vv);
  let best = null;
  for (const p of A.ps) {
    if (p.cool > 0 || p.stun > 0 || (p.down > 0 && !p.lunge) || (p.dive && !p.dive.small && p.dive.ext > 0.9 && p.dive.lie)) continue;
    const d = p.dive && !p.dive.small && p.dive.ext > 0.1 ? (keeperTouches(p, b) && (p.dive.fwd || Math.abs(p.u - b.u) < 0.7) ? 0.3 : 9) : dist(p, b);
    const r = p.gk ? (inBox(p) ? 1.15 : 0.9) : p.hero ? (A.perks.has("velcro") ? 1.4 : 1.2) : p.side === "them" ? (b.last && A.byId[b.last].side === "us" ? (b.last === A.heroP.id && A.perks.has("disguise") ? 0.36 : 0.55) : 0.8) : b.last === A.heroP.id ? 1.1 : 0.92;
    if (d > r) continue;
    if (!best || d < best.d) best = { p, d };
  }
  if (!best) return;
  const p = best.p;
  // A hard ball can get away from him
  const touch = p.hero ? A.h.control : p.side === "them" && b.last && A.byId[b.last].side === "us" ? p.a.def * 0.9 : p.a.dri;
  const cuts = p.side === "them" && b.last && A.byId[b.last].side === "us"; // (a boot in the way of a pass isn't the ball won)
  if (!p.gk && !(p.hero && A.buf) && sp > (cuts ? 10 : 15) && A.rng() < (p.hero ? heavyTouch(A.h, A.perks, sp) : (sp - (cuts ? 6 : 13)) * 0.028 * (1.25 - touch / 100))) {
    b.vu *= 0.35 + A.rng() * 0.2;
    b.vv = b.vv * 0.35 + (A.rng() - 0.5) * 4;
    p.cool = 0.3;
    b.last = p.id;
    if (p.side === "them") A.passer = null;
    return;
  }
  takeBall(A, p);
  if (p.gk && p.side === "them") end(A, "claimed", { by: p.id });
}

/** A ball in the air: whoever gets up best. */
function header(A) {
  const b = A.ball;
  if (b.vz > 0.5) return; // still going up
  const near = A.ps.filter((p) => p.cool <= 0 && p.stun <= 0 && p.down <= 0 && dist(p, b) < (p.gk ? (p.hero && A.perks.has("command") ? 2.3 : 1.4) + (airborne(p) ? 0.5 : 0) : p.hero ? 1.7 : 1.05));
  if (!near.length) return;
  // (he's coming for it, and nobody gets up three metres: a moment later they all go together)
  if (b.z > 2.25 && A.buf && A.buf.until > A.t && !near.some((p) => p.hero) && dist(A.heroP, b.drop || b) < 2.6) return;
  const gk = near.find((p) => p.gk && inBox(p));
  const hero = near.find((p) => p.hero);
  const want = hero && A.buf && A.buf.until > A.t;
  const from = b.last && A.byId[b.last], served = b.cross && from ? clamp((from.hero ? A.h.crossing : from.a.pas) - 40, 0, 60) * (from.hero ? 0.55 : 0.28) : 0;
  const k = (p) => p.a.head * 0.9 + p.a.phy * 0.3 - dist(p, b) * 26 + A.rng() * 34 + (from && p.side === from.side ? served : 0) + (p.hero ? (want ? (A.kind === "cornerIn" ? 14 : 20) : -30) + (A.perks.has("aerial") ? 14 : 0) + (A.help - 1) * 22 : p.side === "them" ? (A.kind === "cornerIn" ? 26 : 12) + (A.rivals - 1) * 16 : hero && want ? -9 : 0);
  if (gk && A.rng() < (0.55 + (gk.hero ? A.h.handling : gk.a.ovr) / 400 + (gk.hero && A.perks.has("command") ? 0.2 : 0) + (airborne(gk) ? 0.3 : 0)) * (want ? 0.45 : 1)) {
    takeBall(A, gk);
    end(A, "claimed", { by: gk.id });
    return;
  }
  const p = [...near.filter((x) => !x.gk)].sort((x, y) => k(y) - k(x))[0];
  if (!p) return;
  if (p.hero) {
    if (!want) {
      // He brings it down
      b.vu *= 0.25;
      b.vv *= 0.25;
      b.vz = -1;
      p.cool = 0;
      b.last = p.id;
      b.z = Math.min(b.z, 0.95);
      return;
    }
    const e = A.buf;
    A.buf = null;
    noteAssist(A, p);
    doKick(A, e.it, e.sx, e.sy, b.z > 1.05);
    return;
  }
  const s = p.side === "us" ? 1 : -1, gd = s > 0 ? L - p.u : p.u;
  if ((p.side === "us" || A.def.side === "keeper") && gd < 15 && Math.abs(p.v - GOAL_V) < 13) {
    noteAssist(A, p);
    const q = clamp((p.a.head + p.a.sho) / 2 / 100, 0.3, 0.95);
    shootAt(A, p, { v: (A.rng() < 0.5 ? -1 : 1) * (1.2 + A.rng() * 1.9), z: 0.4 + A.rng() * 1.3 }, { power: 0.35 + A.rng() * 0.3, sigma: (1.6 - q) * (0.7 + gd / 9) * 1.35, head: true });
    return;
  }
  // Headed clear
  strike(A, p, s * (9 + A.rng() * 5), (p.v - GOAL_V > 0 ? 1 : -1) * (4 + A.rng() * 5), 3.5, { head: true });
  if (p.side === "them" || A.def.side === "keeper") end(A, "cleared", { by: p.id });
}
const noteAssist = (A, p) => {
  const from = A.ball.last && A.byId[A.ball.last];
  if (from && from !== p && from.side === p.side) {
    A.passer = { id: from.id, t: A.t };
    if (from.hero) A.stats.passesOk++;
  }
};

/** A shot on its way: nobody it meets is a ghost. Bodies stop or turn it, and so does the keeper. */
function shotContact(A) {
  const b = A.ball, s = b.shot;
  if (!s || s.dead) return;
  for (const p of A.ps) {
    if (p.id === s.by || p.gk || A.t - s.at < 0.05) continue;
    const wall = A.wall.includes(p.id);
    if (dist(p, b) > (p.side === s.side ? 0.26 : p.down > 0 ? 0.7 : 0.36) || b.z > (p.down > 0 ? 0.55 : wall ? 2.05 : 1.75)) continue;
    b.vu *= -0.25;
    b.vv = b.vv * 0.3 + (A.rng() - 0.5) * 9;
    b.vz = 1 + A.rng() * 3;
    b.last = p.id;
    b.curl = 0;
    p.cool = 0.3;
    note(A, "block", p);
    s.dead = true;
    b.shot = null;
    shotOver(A, s.by, "blocked");
    if (p.side === s.side) return; // off one of his own: play goes on
    A.blocked = { by: p.id, shooter: s.by, t: A.t };
    if (s.side === "them") end(A, "blocked", { by: p.id, shooter: s.by });
    return;
  }
  const g = keeper(A, s.side === "us" ? "them" : "us");
  if (!g || s.met) return;
  const du = b.u - g.u, step = Math.abs(b.vu) / 60, flat = !!g.dive?.fwd && g.dive.ext > 0.05;
  if (!flat && Math.abs(du) > step * 0.6 + 0.3) return;
  if (!keeperTouches(g, b)) {
    if (flat && Math.abs(du) < 1.6) return; // (stretched out along the way it's going: it may still run into him)
    // Past him (a ball driven across the goal may still run into him, level with him as it is)
    if (Math.sign(du) === Math.sign(b.vu) && (Math.abs(b.vu) > Math.abs(b.vv) * 0.6 || Math.abs(du) > 0.45)) s.met = true;
    return;
  }
  s.met = true;
  s.dead = true;
  b.shot = null;
  b.last = g.id;
  b.curl = 0;
  A.saved = { by: g.id, shooter: s.by, t: A.t };
  if (g.hero) A.acted = { u: g.u, v: g.v };
  shotOver(A, s.by, "saved");
  const off = Math.abs(b.v - g.v), pace = hyp(b.vu, b.vv), hands = g.hero ? A.h.handling : g.a.ovr;
  const hold = A.rng() < holdChance(hands, g.hero ? A.perks : null, off, pace, A.wet, g.hero ? A.help - (A.rivals - 1) : 1);
  note(A, hold ? "receive" : "parry", g);
  if (hold) {
    give(A, g);
    end(A, s.side === "us" ? "saved" : "save", { by: g.id, shooter: s.by, held: true });
    return;
  }
  const out = s.side === "us" ? -1 : 1, side = Math.sign(b.v - GOAL_V) || 1;
  b.vu = out * (2 + A.rng() * 6);
  b.vv = side * (4 + A.rng() * 6);
  b.vz = 1.5 + A.rng() * 2.5;
  g.cool = 0.9;
  if (s.side === "them" || A.so || A.calm || A.rng() < 0.45) {
    if (s.side === "us") b.vv = side * 12;
    end(A, s.side === "us" ? "saved" : "save", { by: g.id, shooter: s.by, parried: true });
  }
}

/** A keeper down at a man's feet takes the ball off him if he gets to it. */
function smother(A) {
  const b = A.ball, o = b.owner && A.byId[b.owner];
  if (!o || o.gk || A.result) return;
  const g = keeper(A, o.side === "us" ? "them" : "us"), d = g?.dive;
  if (!g || !inBox(g)) return;
  // Run straight into him and he picks it up: he has to be gone round (or beaten with a trick)
  const du = g.u - o.u, dv = g.v - o.v, far = hyp(du, dv) || 1;
  if (g.stun <= 0 && !(g.dive && A.t > g.dive.at + 0.5) && far < 1.25 && hyp(b.u - g.u, b.v - g.v) < 0.75 && (o.vu * du + o.vv * dv) / far > 1.6 && !(o.hero && A.skill > 0)) {
    takeBall(A, g, true);
    return void end(A, "claimed", { by: g.id });
  }
  if (!d || !d.feet || A.t < d.at || d.ext < 0.25) return;
  if (d.fwd ? !keeperTouches(g, b) : Math.abs(b.u - g.u) > 1.15 || !keeperTouches(g, { ...b, u: g.u })) return;
  d.feet = false;
  // (a man with quick feet has it past him now and then)
  const p = g.hero ? smotherChance(A.h, A.perks) : clamp(0.68 + (g.a.ovr - 70) / 160 - ((o.hero ? (A.h.control + A.h.agility) / 2 : o.a.dri) - 70) / 220, 0.4, 0.86);
  if (A.rng() > p || (o.hero && A.skill > 0 && A.rng() < 0.7)) return;
  takeBall(A, g, true);
  end(A, "claimed", { by: g.id });
}

/** How deep the net is at height z: it slopes from the stanchion behind the bar down to the ground (as world3d/pitch.js draws it). */
export const netDeep = (z) => lerp(2.6, 0.95, clamp(z / BAR, 0, 1));
const BALL = 0.13;
/**
 * The nets are there: a ball that's in stays in, gives them a tug and drops;
 * one from outside comes back off the side, the back or the roof.
 * (b.net: 1 | −1, in which of the two goals it is.)
 */
function nets(b, u0, v0, z0) {
  for (const end1 of [1, -1]) {
    const line = end1 > 0 ? L : 0, deep = (b.u - line) * end1, off = b.v - GOAL_V, side = Math.sign(off) || 1;
    if (b.net === end1) {
      const back = netDeep(b.z) - BALL;
      if (deep > back) {
        const hit = Math.abs(b.vu);
        b.u = line + end1 * back;
        b.vu = -end1 * Math.min(1.1, hit * 0.05);
        b.vv *= 0.3;
        b.vz = b.vz * 0.35 - Math.min(1.2, hit * 0.05);
      }
      if (Math.abs(off) > POST - BALL) {
        b.v = GOAL_V + side * (POST - BALL);
        b.vv *= -0.12;
        b.vu *= 0.5;
      }
      if (b.z > BAR - BALL) {
        b.z = BAR - BALL;
        b.vz = Math.min(0, b.vz * -0.1);
        b.vu *= 0.6;
      }
      if (deep < 0.15 && b.vu * end1 < 0) b.vu = 0; // (it doesn't roll out again)
      b.curl = 0;
      continue;
    }
    // From outside
    if (deep <= 0 || deep >= netDeep(b.z) || Math.abs(off) >= POST + BALL || b.z >= BAR + BALL) continue;
    const deep0 = (u0 - line) * end1;
    if (deep0 <= 0 && Math.abs(v0 - GOAL_V) < POST && z0 < BAR) continue; // (through the mouth of it: that's the goal line's to say)
    b.curl = 0;
    if (z0 >= BAR + BALL) {
      b.z = BAR + BALL;
      b.vz = Math.abs(b.vz) * 0.12;
      b.vu = b.vu * 0.45 + end1 * 0.5;
      b.vv *= 0.5;
    } else if (Math.abs(v0 - GOAL_V) >= POST + BALL) {
      b.v = GOAL_V + side * (POST + BALL + 0.01);
      b.vv *= -0.14;
      b.vu *= 0.4;
      b.vz *= 0.5;
    } else {
      b.u = line + end1 * (netDeep(b.z) + 0.01);
      b.vu *= -0.14;
      b.vv *= 0.4;
      b.vz *= 0.5;
    }
  }
}

function moveBall(A, dt) {
  const b = A.ball;
  if (b.owner) {
    const p = A.byId[b.owner], sp = hyp(p.vu, p.vv);
    b.net = 0;
    if (p.gk && p.dive && !p.dive.small) {
      // Between his hands, all the way down to the grass
      const d = p.dive, t = d.t ?? A.t - d.at, low = clamp((t - 0.4) / 0.25, 0, 1), k = 1 - Math.exp(-dt * 26);
      b.u = lerp(b.u, d.fwd ? p.u + d.du * lerp(d.ext * ARMS * 0.94, 0.55, clamp((t - 0.7) / 0.35, 0, 1)) : p.u + p.fu * 0.22, k);
      b.v = lerp(b.v, p.v + (d.fwd ? d.dv : d.way) * lerp(d.ext * ARMS * 0.94, 0.5, clamp((t - 0.7) / 0.35, 0, 1)), k);
      b.z = lerp(b.z, lerp(d.h, 0.24, low), k);
      p.have += dt;
      return;
    }
    // At his feet, a touch further ahead the quicker he goes; a keeper has it in his arms
    const lead = p.gk ? 0.35 : 0.46 + sp * 0.07 + (sp > 3 ? 0.14 * Math.sin(A.t * 9 + p.seed * 6) : 0);
    const tu = p.u + p.fu * lead, tv = p.v + p.fv * lead, du = tu - b.u, dv = tv - b.v, d = hyp(du, dv), k = 1 - Math.exp(-dt * 14), most = (sp + 7) * dt;
    const s = d > 0 ? Math.min(1, Math.max(k, 0), (most + p.max * dt) / d) : 0;
    b.u += du * s + p.vu * dt * (1 - k) * (d < 1 ? 1 : 0);
    b.v += dv * s + p.vv * dt * (1 - k) * (d < 1 ? 1 : 0);
    b.z = p.gk ? lerp(b.z, airborne(p) ? 1.9 + p.dive.hop : 1, 1 - Math.exp(-dt * (airborne(p) ? 14 : 6))) : Math.max(0, b.z - dt * 5);
    p.have += dt;
    // (walked over the line between the posts it's a goal)
    if (!p.gk && !A.result && Math.abs(b.v - GOAL_V) < POST - 0.06 && (p.side === "us" ? b.u >= L : b.u <= 0)) {
      Object.assign(b, { owner: null, vu: p.vu * 0.7, vv: p.vv * 0.7, vz: 0, net: p.side === "us" ? 1 : -1 });
      A.net = { u: p.side === "us" ? L : 0, dir: b.net };
      end(A, p.side === "us" ? "goal" : "conceded", { by: p.id, assist: p.side === "us" && A.passer && A.passer.id !== p.id && A.t - A.passer.t < 7 ? A.passer.id : null, how: "walked", D: 1 });
      return;
    }
    if (!p.gk && (b.v < 0 || b.v > W || b.u > L || b.u < 0) && !A.result) end(A, "out", { by: p.id });
    return;
  }
  const sp = hyp(b.vu, b.vv);
  if (sp > 0.01) {
    // curl pushes it sideways
    if (b.curl && (b.z > 0.02 || b.shot)) {
      const nu = -b.vv / sp, nv = b.vu / sp;
      b.vu += nu * b.curl * dt;
      b.vv += nv * b.curl * dt;
    }
    if (b.z <= 0.03 && !b.shot) {
      const f = Math.max(0, 1 - ((b.roll || ROLL) * (A.wet ? 0.81 : 1) * dt) / sp);
      b.vu *= f;
      b.vv *= f;
    }
  }
  const u0 = b.u, v0 = b.v, z0 = b.z;
  b.u += b.vu * dt;
  b.v += b.vv * dt;
  b.z += b.vz * dt;
  b.vz -= G * dt;
  if (b.z <= 0) {
    b.z = 0;
    if (b.vz < -1.4) {
      b.vz *= -0.52;
      if (!b.shot) {
        b.vu *= 0.8;
        b.vv *= 0.8;
      }
    } else b.vz = 0;
  }
  // The goals
  for (const [line, side] of [[L, "us"], [0, "them"]]) {
    const crossed = line ? u0 < L && b.u >= L : u0 > 0 && b.u <= 0;
    if (!crossed) continue;
    const off = Math.abs(b.v - GOAL_V), shooter = b.shot?.by || A.saved?.shooter || A.blocked?.shooter || b.last;
    if (off < POST - 0.06 && b.z < BAR - 0.05) {
      b.net = line ? 1 : -1;
      if (A.result && A.result.type !== "goal") continue;
      A.net = { u: line, dir: line ? 1 : -1 };
      const scorer = A.byId[shooter]?.side === side ? shooter : [...A.ps].filter((p) => p.side === side && !p.gk).sort((x, y) => dist(x, b) - dist(y, b))[0]?.id;
      const from = A.passer && A.passer.id !== scorer && A.t - A.passer.t < 7 ? A.passer.id : null;
      end(A, side === "us" ? "goal" : "conceded", { by: scorer, assist: side === "us" ? from : null, loose: !!(A.saved || A.blocked || A.post), how: b.shot?.head ? "header" : A.kind === "keeperFk" && scorer === A.pen.by && !A.saved && !A.blocked && !A.post ? "free_kick" : A.kind === "penalty" && !A.saved && !A.post ? "penalty" : A.kind === "freekick" && scorer === A.heroP.id && !A.saved && !A.blocked && !A.post ? "free_kick" : "open", D: b.shot?.D });
    } else if (off < POST + 0.14 && b.z < BAR + 0.12) {
      b.u = line ? L - 0.1 : 0.1;
      b.vu *= -0.5;
      b.vv = b.vv * 0.6 + (A.rng() - 0.5) * 5;
      b.vz *= 0.4;
      A.post = { t: A.t, shooter };
      shotOver(A, shooter, "post");
      b.last = null; // (it comes off the frame to whoever is there: not from him)
      note(A, "post", null);
      if (b.shot) b.shot = null;
      if (A.kind === "penalty" || side === "them") end(A, side === "us" ? "post" : "wideThem", { shooter, post: true });
    } else end(A, b.shot || A.saved || A.blocked ? (A.saved ? "saved" : A.blocked ? "blocked" : side === "us" ? "wide" : "wideThem") : "out", { shooter, by: A.saved?.by || A.blocked?.by, over: off < POST && b.z >= BAR });
  }
  nets(b, u0, v0, z0);
  if ((b.v < 0 || b.v > W) && !A.result) end(A, A.saved ? "saved" : A.blocked ? "blocked" : "out", { by: A.saved?.by || A.blocked?.by || b.last, shooter: A.saved?.shooter || A.blocked?.shooter });
}

// ── His legs ─────────────────────────────────────────────────────────────────
/** The share of his top speed he can keep up all day; beyond it he's sprinting. */
export const JOG = 0.72;
const has = (perks, id) => !!(perks?.has ? perks.has(id) : perks?.includes?.(id));
/** How much of his sprint a second flat out takes (1 = all of it). h: his attributes. */
export const stamDrain = (h, perks) => (has(perks, "engine") ? 0.78 : 1) * (has(perks, "economy") ? 0.78 : 1) / (4.6 + ((h?.stamina ?? 60) / 100) * 6.4);
/** … and how much a second without sprinting gives back. */
export const stamGain = (h, perks) => (0.09 + ((h?.stamina ?? 60) / 100) * 0.12) * (has(perks, "engine") ? 1.2 : 1) * (has(perks, "lungs") ? 1.5 : 1);
/** The share of his top speed he's at in a stride or two; the rest comes over this many seconds of running flat out. */
export const GEAR0 = 0.84;
export const gearTime = (h, perks) => (4.4 - clamp(((h?.acceleration ?? 60) - 30) / 69, 0, 1.02) * 2.9) * (has(perks, "quickstep") ? 0.55 : 1);
/** Top speed in m/s, fresh and without the ball; and the share of it he keeps with it at his feet. */
export const topOf = (h, perks) => topSpeed(h?.sprint ?? 60) * (has(perks, "rapid") ? 1.05 : 1);
export const onBall = (h, perks) => (has(perks, "glue") ? 1 : 0.93 + ((h?.control ?? 60) / 100) * 0.04);
/** How well he turns with the ball (a share of what he can without it), and his legs' push in m/s². */
export const ballTurn = (h) => 0.72 + (h?.agility ?? 60) / 450;
export const pushOf = (h, perks) => 11 + ((h?.agility ?? 60) / 100) * 6 + (has(perks, "quickstep") ? 3 : 0);

/** Opponents about to be on him: [{ id, u, v (from him), k 0..1 how close }], the nearest first. */
export function closing(A) {
  const h = A.heroP, out = [];
  if (h.gk || A.result || A.phase === "aim") return out;
  for (const p of A.ps) {
    if (p.side === h.side || p.gk || p.stun > 0 || p.down > 0) continue;
    const u = p.u - h.u, v = p.v - h.v, d = hyp(u, v), to = ((h.vu - p.vu) * u + (h.vv - p.vv) * v) / (d || 1);
    // (right on him, or there within a second or so: a man who only keeps an eye on him from six metres isn't news)
    if (d < 1.7 || (d < 7 && to > 1 && (d - 1) / to < 1.15)) out.push({ id: p.id, u, v, k: clamp((7.4 - d) / 5.6, 0.15, 1) });
  }
  return out.sort((a, b) => b.k - a.k).slice(0, 3);
}

// ── A step ───────────────────────────────────────────────────────────────────
export function heroMove(A, dt, x, y) {
  const p = A.heroP, b = A.ball;
  if (p.tack > 0) p.tack -= dt;
  if (A.late && A.t > A.late.until) A.late = null;
  else if (A.late && p.tack <= 0 && p.down <= 0 && p.stun <= 0) heroPress(A, A.late.e, x, y);
  if (p.dive) {
    if (moveDive(A, p, dt)) return;
  }
  if (p.lunge) {
    heroLunge(A, dt);
    if (p.down > 0) p.down -= dt;
    return;
  }
  if (p.stun > 0) {
    p.stun -= dt;
    return void go(p, p.vu * 0.4, p.vv * 0.4, dt, 0.7);
  }
  if (p.down > 0) {
    p.down -= dt;
    return void go(p, 0, 0, dt, 0.5);
  }
  if (A.step) {
    // the step of a trick
    A.step.t -= dt;
    go(p, A.step.u, A.step.v, dt, 2.6);
    if (A.step.t <= 0) A.step = null;
    return;
  }
  const len = Math.min(1, hyp(x, y)), mine = b.owner === p.id;
  // Past a man, or on after a pass (perks): a moment in top gear at once
  if (A.perks.has("burst") && A.stats.dribbles > (A.beaten || 0)) A.burst = { t: 1.8, k: 1.07 };
  A.beaten = A.stats.dribbles;
  if (A.burst && (A.burst.t -= dt) <= 0) A.burst = null;
  let max = p.max * (mine ? onBall(A.h, A.perks) : 1) * (A.burst?.k || 1);
  if (!mine && p.u < L / 2 && b.owner && A.byId[b.owner].side === "them" && A.perks.has("lastman")) max *= 1.07;
  if (p.gk) max *= A.kind === "keeperPen" ? 0.18 : 0.72;
  // Told to hit it first time, or no hand on him: he runs onto a ball that's meant for him
  if (!b.owner && !p.gk && !b.shot && ((A.buf && A.buf.until > A.t) || (len < 0.12 && (b.target === p.id || b.cross)))) {
    const m = b.drop && b.z > 0.5 ? b.drop : meet(A, p);
    if (len < 0.12 || hyp(m.u - p.u, m.v - p.v) < 8) return void steer(p, m.u, m.v, dt, max);
  }
  if (len < 0.12) return void go(p, 0, 0, dt, 0.8);
  // Flat out only while there's something left in his legs
  // … and once he has got going: the last of his speed takes a few seconds in a line (acceleration)
  const v = hyp(p.vu, p.vv), on = v < 1 ? 1 : (x * p.vu + y * p.vv) / (hyp(x, y) * v);
  A.gear = A.burst ? 1 : clamp(A.gear + (len > 0.8 && on > 0.6 ? dt / gearTime(A.h, A.perks) : -dt / 0.8), 0, 1);
  const sp = Math.min(len, JOG + (1 - JOG) * clamp(A.stam / 0.16, 0, 1), GEAR0 + (1 - GEAR0) * A.gear);
  if (!p.gk) A.effort = clamp((sp - JOG) / (1 - JOG), 0, 1);
  // Turning on the ball is slower, and quicker the better he handles it
  go(p, (x / hyp(x, y)) * sp * max, (y / hyp(x, y)) * sp * max, dt, mine ? ballTurn(A.h) : 1);
}

const NONE = { x: 0, y: 0, press: [] };
/** Seconds of slow motion he has for one ball (utils: composure buys a little more). */
export const focusFor = (A) => 3.2 + (A.h.composure || 60) / 40;

/** With no finger on him: how slow it all goes, for how many seconds of real time, and what it eases up to after that (nobody stands there for ever). */
export const REST = 0.22, REST_FOR = 8.5, REST_END = 0.6;
/** Whether letting go slows things down just now: not once it's decided, while a ball is on its way to a goal, or while he waits for a kick to be taken. */
const restful = (A) => !A.result && A.phase === "live" && !A.ball.shot && !(A.pen && !A.kicked);

/** Move it on by dt seconds (real time; slow motion is taken off here). input: { x, y, press, aiming, striking } */
export function stepArcade(A, dt, input = NONE) {
  const press = input.press || [];
  press.forEach((e) => e.type === "order" && order(A, e.id));
  if (A.phase === "aim") {
    A.t += dt;
    const e = press.find((p) => p.type === "kick");
    if (e || A.t > A.limit) deadBall(A, e || lastResort(A));
    A.ps.forEach((p) => p.gk && !p.hero && keep(A, p, dt));
    A.ps.forEach((p) => integrate(A, p, dt));
    return A;
  }
  // The world slows while he picks his spot (not for ever), and all but stops while he looks at the ball; and as a shot comes at his goal
  const incoming = A.heroP?.gk && A.ball.shot && A.ball.shot.side === "them" && !A.result;
  if (A.focus == null) A.focus = focusFor(A);
  const lent = input.aiming && !A.result && A.focus > 0;
  A.focus = input.aiming ? Math.max(0, A.focus - dt) : Math.min(focusFor(A), A.focus + dt * 0.8);
  A.aiming = !!input.aiming;
  // A hand off him: time to think. What he uses up of it comes back while he plays
  const rests = !!input.resting && !input.aiming && !input.striking && restful(A);
  A.rested = clamp((A.rested || 0) + (rests ? dt : -dt * 0.8), 0, REST_FOR + 2);
  A.resting = rests;
  const want = A.result ? 0.85 : input.striking ? 0.05 : rests ? lerp(REST, REST_END, clamp((A.rested - REST_FOR) / 2, 0, 1)) : lent ? clamp(0.135 - (A.help - 1) * 0.08, 0.08, 0.2) * (incoming ? 0.85 : 1) : incoming ? (A.perks.has("cat") ? 0.19 : 0.28) / clamp(A.help, 0.8, 1.3) : 1;
  A.slow += (want - A.slow) * Math.min(1, dt * (rests ? 8 : want < A.slow ? 16 : 9)); // (eased, either way)
  let left = Math.min(0.1, dt) * A.slow;
  if (!A.result) press.forEach((e) => heroPress(A, e, input.x || 0, input.y || 0));
  while (left > 1e-6) {
    const h = Math.min(1 / 60, left);
    left -= h;
    tick(A, h, input);
  }
  return A;
}

function tick(A, dt, input) {
  A.t += dt;
  A.call = Math.max(0, A.call - dt);
  A.skill = Math.max(0, A.skill - dt);
  A.skillCool = Math.max(0, A.skillCool - dt);
  const b = A.ball;
  A.stam = clamp(A.stam + (A.effort > 0 ? -A.effort * stamDrain(A.h, A.perks) * (1 + clamp((65 - A.energy) / 60, 0, 0.6)) : stamGain(A.h, A.perks)) * dt, 0, 1);
  A.effort = 0;
  if (A.stam < 0.03 && !A.fresh2 && A.perks.has("secondwind")) (A.stam = 0.6), (A.fresh2 = true); // (once in a chance)
  if (A.pen && !A.kicked) {
    const p = A.byId[A.pen.by];
    if (A.pen.fk) (A.t > A.pen.at - 0.8 ? steer(p, A.spot.u + 0.25, A.spot.v, dt, 5.5) : go(p, 0, 0, dt));
    else if (A.t > A.pen.at - 0.7) steer(p, 11.4, GOAL_V + 0.3, dt, 5);
    if (A.t >= A.pen.at) {
      A.kicked = true;
      const q = clamp(p.a.sho / 100, 0.3, 0.97);
      if (A.pen.fk) shootAt(A, p, { v: A.pen.v, z: 0.35 + A.pen.high * 1.7 }, { power: A.pen.power, sigma: (1.45 - q) * 0.95, curl: A.pen.curl, spot: { ...A.spot } });
      else shootAt(A, p, { v: A.pen.side * 3.1, z: 0.2 + A.pen.high * 1.7 }, { power: 0.55 + A.rng() * 0.3, sigma: (1.3 - q) * 0.55 });
    }
  }
  if (!A.result) think(A, dt);
  for (const p of A.ps) {
    p.cool = Math.max(0, p.cool - dt);
    if (p.hero) heroMove(A, dt, A.result ? 0 : input.x || 0, A.result ? 0 : input.y || 0);
    else if (A.result) after(A, p, dt);
    else if (A.so && !(p.gk && p.side === (A.kind === "penalty" ? "them" : "us")) && p.id !== A.pen?.by) go(p, 0, 0, dt);
    else if (!(A.pen && !A.kicked)) A.mind?.(A, p, dt) || cpu(A, p, dt);
    else if (!p.gk && p.id !== A.pen.by) go(p, 0, 0, dt);
    integrate(A, p, dt);
  }
  apart(A, dt);
  magnet(A, dt);
  moveBall(A, dt);
  if (b.owner) smother(A);
  else if (!A.net) contest(A);
  if (!A.result) A.rule?.(A, dt); // (a drill's own rules: engine/arcadeDrills.js)
  // It has reached him with his mind made up: first time
  if (A.got) {
    A.got = false;
    const e = A.buf;
    A.buf = null;
    if (e && e.until > A.t && !A.result && b.owner === A.heroP.id) {
      A.first = true;
      doKick(A, e.it, e.sx, e.sy);
      A.first = false;
    }
  }
  if (A.buf && A.buf.until <= A.t) A.buf = null;
  if (A.result) return;
  // They've had it too long, or it has fizzled out
  const o = b.owner && A.byId[b.owner];
  if (chasing(A)) {
    // Lost: five seconds to win it back, from the moment one of theirs has it until one of his does. Every time anew
    if (o) A.lost = o.side === "us" ? null : A.lost ?? BACK_IN;
    if (A.lost != null && (A.lost -= dt) <= 0) end(A, A.saved ? "saved" : A.blocked ? "blocked" : "lost", { by: o?.id || b.last, shooter: A.saved?.shooter || A.blocked?.shooter });
    // (and won back late, there's still time to do something with it)
    if (A.lost != null) A.wasLost = true;
    else if (A.wasLost) (A.wasLost = false), (A.limit = Math.min(A.def.limit + 14, Math.max(A.limit, A.t + 6)));
    if (A.lost != null) return;
    if (A.kind === "press" && o?.side === "us" && (A.usHad = (A.usHad || 0) + dt) > 1) end(A, "won", { by: o.id, hero: !!o.hero || A.stats.tackles + A.stats.interceptions > 0 });
  } else if (A.def.side !== "defend" && A.def.side !== "keeper") {
    A.themHad = o && o.side === "them" ? A.themHad + dt : 0;
    if (A.themHad > 1.5) end(A, A.saved ? "saved" : A.blocked ? "blocked" : "lost", { by: o.id, shooter: A.saved?.shooter || A.blocked?.shooter });
  } else {
    if (A.mine && !A.lostIt) return void playOut(A, o, dt);
    const mine = o ? o.side === "us" : (A.usHad || 0) > 0.2 && b.last && A.byId[b.last].side === "us"; // (passing it on is still having it)
    A.usHad = mine ? (A.usHad || 0) + dt : 0;
    if (A.usHad > 1) end(A, "won", { by: o?.id || b.last, hero: !!o?.hero || A.stats.tackles + A.stats.interceptions > 0 });
  }
  if (A.t > A.limit) end(A, A.saved ? "saved" : A.blocked ? "blocked" : A.def.side === "defend" ? "held" : A.def.side === "keeper" ? "held" : "time", { shooter: A.saved?.shooter || A.blocked?.shooter, by: A.saved?.by });
}

/** Seconds he has to win back a ball he has lost while attacking. */
export const BACK_IN = 5;
/** Is losing it the start of a countdown? Going forward it is; at the training ground, at a penalty shootout and at the back it isn't. */
const chasing = (A) => !A.drill && !A.so && (A.def.side === "attack" || A.def.side === "dead" || (A.kind === "press" && !!A.mine && A.heroP.pos === "FWD" && !!A.lostIt));

/** He has won it and has to get it away: a team-mate has it, he's clear of them, or they have it back and come at the goal. */
function playOut(A, o, dt) {
  const h = A.heroP;
  if (o?.side === "them") {
    A.lostIt = true;
    A.limit = Math.max(A.limit, A.t + 9);
    A.danger = A.t + (A.kind === "defend" ? 3.2 : 4.2) + A.rng() * 2;
    return;
  }
  const won = () => end(A, "won", { by: o?.id || h.id, hero: true, out: true });
  if (o && !o.hero) return void ((A.usHad = (A.usHad || 0) + dt) > 0.4 && won());
  A.usHad = 0;
  if ((o && h.u > A.from + 18 && pressure(A, h) < 0.6) || A.t > A.limit) won();
}

function integrate(A, p, dt) {
  p.u = clamp(p.u + p.vu * dt, -1.5, L + 1.5);
  p.v = clamp(p.v + p.vv * dt, -1.5, W + 1.5);
  const s = hyp(p.vu, p.vv);
  if (p.hero) A.stats.distance += s * dt;
  if (s > 0.5) {
    // He turns the way he's going, over a moment
    const now = Math.atan2(p.fv, p.fu);
    let d = Math.atan2(p.vv, p.vu) - now;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const a = now + clamp(d * (1 - Math.exp(-dt * 12)), -11 * dt, 11 * dt);
    p.fu = Math.cos(a);
    p.fv = Math.sin(a);
  }
}

/** Nobody stands inside anybody else: they lean each other apart rather than jump. */
function apart(A, dt) {
  const ps = A.ps, R = 0.74, most = 2.6 * dt;
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j], du = b.u - a.u, dv = b.v - a.v, d2 = du * du + dv * dv;
      if (d2 > R * R || d2 < 1e-6 || a.down > 0 || b.down > 0 || a.dive || b.dive) continue;
      const d = Math.sqrt(d2), k = Math.min(most, (R - d) / 2) / d;
      a.u -= du * k;
      a.v -= dv * k;
      b.u += du * k;
      b.v += dv * k;
    }
}

// ── Set pieces ───────────────────────────────────────────────────────────────
/** He never chose: a decent ball all the same. */
function lastResort(A) {
  const s = A.spot, to = A.kind === "corner" ? { u: 97, v: GOAL_V } : { u: L, v: GOAL_V + 2 }, d = hyp(to.u - s.u, to.v - s.v);
  return { du: (to.u - s.u) / d, dv: (to.v - s.v) / d, power: 0.55, sx: 0, sy: A.kind === "corner" ? 0 : 0.1 };
}
function deadBall(A, e) {
  const it = intent(A, e.du, e.dv, e.power ?? 0.5, e.chip, e.to);
  A.t = 0;
  doKick(A, it, e.sx || 0, e.sy || 0);
  A.kicked = true;
  A.phase = "live";
  A.limit = 6;
}

/** Long enough since it was decided for the screen to move on. */
export const arcadeDone = (A) => !!A.result && A.t - A.over > (A.result.type === "goal" || A.result.type === "conceded" ? 1.5 : A.result.held ? 1.45 : 1.0);

// ── For whoever draws it ─────────────────────────────────────────────────────
export const toWorld = (A, u, v) => (A.dir > 0 ? { x: u, y: v } : { x: L - u, y: W - v });

/** Into the refs world3d/cast.js reads (engine/playback.js createPitchRefs). */
export function writeRefs(A, S) {
  const pos = S.posRef.current, b = A.ball;
  A.ps.forEach((p) => {
    const w = toWorld(A, p.u, p.v), q = pos[p.id] || (pos[p.id] = {}), d = p.dive && A.t >= p.dive.at ? p.dive : null;
    q.x = w.x;
    q.y = w.y;
    q.down = p.down > 0 || (!!d && !d.small); // (a jump is a small one: he stays on his feet)
    // Which way a keeper goes, how high, and when he only shifts and catches
    // A tackle: feet first along the grass, or a leg stuck out on his feet. (Down without one, he was brought down)
    const g = p.leg, on = g && A.t - g.at < (g.slide ? 2 : 0.5) ? g : null;
    q.tackle = on ? { n: on.at, slide: on.slide, t: A.t - on.at, x: on.du * A.dir, y: on.dv * A.dir } : null;
    q.aims = !!A.aiming && p.hero && b.owner === p.id && !A.result; // (his leg goes back while he picks his spot)
    q.dive = d ? { way: d.way * A.dir, up: clamp((d.h - 0.2) / 2, 0, 1), small: d.small, t: d.t ?? A.t - d.at, ...(d.fwd ? { fwd: [d.du * A.dir, d.dv * A.dir] } : d.jump ? { hop: d.hop } : {}) } : null;
    q.watch = p.gk || p.job?.type === "press" || p.job?.type === "cover" || (p.hero && A.def.side === "defend"); // eyes on the ball, on his toes
  });
  const w = toWorld(A, b.u, b.v), B = S.ballRef.current;
  B.x = w.x;
  B.y = w.y;
  B.z = b.z;
  S.holderRef.current = b.owner || null;
  S.ovRef.current.carrier = A.heroP?.id ?? null;
  const c = toWorld(A, clamp(b.u - 9, 5, 98), clamp(b.v + (b.v > 34 ? -9 : 9), 5, 63)), R = S.refPos.current;
  R.x += clamp(c.x - R.x, -0.09, 0.09);
  R.y += clamp(c.y - R.y, -0.09, 0.09);
  if (!S.logRef.current) S.logRef.current = [];
  A.log.forEach((e) => {
    if (e.type === "kick") S.logRef.current.push({ type: "kick", pid: e.pid, frameKind: e.shot ? "shot" : "pass", ball: { x: w.x, y: w.y } });
    else if (e.type === "receive") S.logRef.current.push({ type: "receive", pid: e.pid, held: !!A.byId[e.pid]?.gk });
  });
  A.heard = A.log.length ? A.log.slice() : A.heard;
  A.log.length = 0;
  const r = A.result, party = r && (r.type === "goal" || r.type === "conceded");
  const side = party ? (r.type === "goal" ? A.usKey : A.usKey === "home" ? "away" : "home") : null;
  S.playRef.current = party ? { script: { frames: [{ mode: "celebrate", goalFor: side }] }, idx: 0 } : null;
}
