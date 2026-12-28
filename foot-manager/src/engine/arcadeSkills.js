/**
 * arcadeSkills.js — what each attribute comes to on the pitch, in seconds,
 * metres, km/h and chances. Nothing here is a second opinion: every figure
 * comes out of the functions the chance itself is played with (arcade.js,
 * arcadeCore.js, arcadeMinds.js), or from running him through it.
 */
import {
  ballTurn, bend, crossSkill, cutReach, deadSigma, diveSpeed, diveSure, focusFor, heavyTouch, heroMove, heroSigma, holdChance, magnetOf, nerves, onBall, pushOf, seen, smotherChance, stamDrain, stamGain, stepSpeed, tackleWin, topOf,
} from "./arcade";
import { crossSd, GOAL_V, L, leadFor, passOff, passSkill, shotSpeed } from "./arcadeCore";
import { dribbling, holdsOff } from "./arcadeMinds";
import { matchDrain } from "../utils/fitness";

const KMH = 3.6, FOE = 70; // (whoever he's measured against: a good player, not a great one)

/** Enough of a chance for one man alone, D metres from goal. */
function alone(h, perks, { D = 14, kind = "box", ball = false } = {}) {
  const p = { id: "me", hero: true, side: "us", u: L - D, v: GOAL_V, vu: 0, vv: 0, fu: 1, fv: 0, max: topOf(h, perks), acc: pushOf(h, perks), tack: 0, stun: 0, down: 0, cool: 0 };
  return { h, perks, kind, help: 1, rivals: 1, energy: 100, stam: 1, gear: 0, stats: { dribbles: 0 }, phase: kind === "box" ? "live" : "aim", ps: [p], byId: { me: p }, heroP: p, ball: { u: p.u, v: p.v, z: 0, vu: 0, vv: 0, owner: ball ? "me" : null } };
}
/** Run him in a straight line (or turn him round) until fn(p, t) comes above nought. → seconds */
function clock(A, x, fn) {
  const p = A.heroP, dt = 1 / 120;
  let t = 0, was = fn(p, 0);
  while (t < 9) {
    heroMove(A, dt, x, 0);
    p.u += p.vu * dt;
    t += dt;
    const is = fn(p, t);
    if (is > 0) return t - (dt * is) / (is - was || 1); // (somewhere within the last step)
    was = is;
  }
  return t;
}
/** Seconds from standing until he's as good as flat out. */
export const timeToTop = (h, perks) => clock(alone(h, perks), 1, (p) => p.vu - p.max * 0.985);
/** Seconds over the first n metres. */
export const timeOver = (h, perks, n = 20) => clock(alone(h, perks, { D: 100 }), 1, (p) => p.u - (L - 100 + n));
/** Seconds to turn round with the ball: from running one way to running the other. */
export function turnTime(h, perks) {
  const A = alone(h, perks, { D: 60, ball: true });
  clock(A, 1, (p, t) => t - 0.9);
  return clock(A, -1, (p) => -p.vu - p.max * 0.6);
}
/** Metres a shot from D swings when he catches the edge of the ball. */
export function curlAt(h, perks, D = 20, kind = "box") {
  const A = alone(h, perks, { D, kind }), T = D / shotSpeed(A, A.heroP, 0.55);
  return Math.abs(0.5 * bend(A, 1) * T * T);
}
/** Chance of getting up best against a man this good in the air, both of them right under it. */
export function airWin(h, perks, foe = FOE) {
  const d = ((h.heading - foe) * 0.9 + (h.strength - foe) * 0.3 + 20 - 12 + (perks.has("aerial") ? 14 : 0)) / 34, k = Math.max(0, 1 - Math.abs(d));
  return d >= 0 ? 1 - (k * k) / 2 : (k * k) / 2; // (arcade.js header(): two throws of the same dice)
}
/** Chance that a tackle from the front takes it off him. */
export const robbed = (h, perks, foe = FOE) => Math.max(0.07, Math.min(0.8, 0.42 + (foe - dribbling(h)) / 95 - holdsOff(h, perks)));

// (how a figure is written; x is one more decimal, for a point that wouldn't show otherwise)
const s2 = (v, x = 0) => `${v.toFixed(2 + x)} s`, m2 = (v, x = 0) => `${v.toFixed(2 + x)} m`, m1 = (v, x = 0) => m2(v, x - 1), cm = (v, x = 0) => (v < 1 ? `${(v * 100).toFixed(x)} cm` : m2(v, x)), kmh = (v, x = 0) => `${(v * KMH).toFixed(1 + x)} km/h`, pc = (v, x = 0) => `${(v * 100).toFixed(1 + x)}%`;
/** Per attribute: the sentence, and its figures [label, value, how to write it, +1 more is better / −1 less is]. */
const READ = {
  acceleration: ["How soon he's flat out.", (h, p) => [["Standing to top speed", timeToTop(h, p), s2, -1], ["First 20 metres", timeOver(h, p), s2, -1]]],
  sprint: ["How fast he is once he's there.", (h, p) => [["Top speed", topOf(h, p), kmh, 1], ["With the ball", topOf(h, p) * onBall(h, p), kmh, 1]]],
  finishing: ["How close to where he aims a shot goes. Counts up to 17 metres out, then long shots take over.", (h, p) => [["From 14 m, usual miss", heroSigma(alone(h, p)), cm, -1], ["From 8 m", heroSigma(alone(h, p, { D: 8 })), cm, -1]]],
  power: ["How hard he can hit it.", (h, p) => [["Hardest shot", shotSpeed(alone(h, p), { hero: true }, 1), kmh, 1], ["25 m to goal in", 25 / shotSpeed(alone(h, p), { hero: true }, 1), s2, -1]]],
  longShots: ["How true shots from 23 metres and further go.", (h, p) => [["From 25 m, usual miss", heroSigma(alone(h, p, { D: 25 })), cm, -1], ["From 30 m", heroSigma(alone(h, p, { D: 30 })), cm, -1]]],
  curl: ["How much a ball bends when he hits it off centre: shots, crosses and lifted passes.", (h, p) => [["Shot from 20 m bends", curlAt(h, p), m2, 1], ["Free kick from 24 m bends", curlAt(h, p, 24, "freekick"), m2, 1]]],
  setPieces: ["Free kicks and penalties: how straight they go and how much of their line he sees.", (h, p) => [["Free kick, usual miss", deadSigma(alone(h, p, { kind: "freekick" })), cm, -1], ["Penalty, usual miss", deadSigma(alone(h, p, { kind: "penalty" })), cm, -1], ["Aiming line seen", seen(alone(h, p, { kind: "freekick" })), pc, 1]]],
  shortPass: ["How true his passes are (vision counts for half).", (h, p) => [["Pass over 20 m, usual miss", 20 * passOff(passSkill(h), p), cm, -1], ["Pass over 35 m", 35 * passOff(passSkill(h), p, true), cm, -1]]],
  vision: ["How much of a kick's line he sees, and how well he plays a man in.", (h, p) => [["Aiming line seen", seen(alone(h, p)), pc, 1], ["Ball ahead of a runner", leadFor(passSkill(h)), m1, 1], ["Pass over 20 m, usual miss", 20 * passOff(passSkill(h), p), cm, -1]]],
  crossing: ["How near a cross comes to the head it's meant for.", (h, p) => [["Cross, usual miss", crossSd(crossSkill(h, p)), m2, -1], ["Corner, usual miss", crossSd(crossSkill(h, p, true)), m2, -1]]],
  control: ["How the ball sticks to him.", (h, p) => [["A loose ball comes to him from", magnetOf({ h, perks: p }), m2, 1], ["A 72 km/h pass gets away", heavyTouch(h, p, 20), pc, -1], ["Robbed in a tackle", robbed(h, p), pc, -1]]],
  agility: ["How quickly he turns and steps past people.", (h, p) => [["Turned round with the ball", turnTime(h, p), s2, -1], ["Step of a trick", stepSpeed(h), kmh, 1], ["Grip in a turn on the ball", ballTurn(h), pc, 1]]],
  composure: ["How long the world slows down while he aims, and how little a defender puts him off.", (h, p) => [["Slow motion for one ball", focusFor({ h }), s2, 1], ["A man on him adds to his miss", nerves(h) * 0.55 * (p.has("snapshot") ? 0.5 : 1), pc, -1]]],
  tackling: [`How often he comes away with it, from in front of a dribbler of ${FOE}.`, (h, p) => [["Standing tackle won", tackleWin(h, p, FOE), pc, 1], ["Slide tackle won", tackleWin(h, p, FOE, { slide: true }), pc, 1]]],
  marking: ["How well he reads their passes.", (h, p) => [["Cuts out a pass within", cutReach({ h, perks: p }), m2, 1]]],
  strength: [`How hard he is to knock off the ball, by a tackler of ${FOE}. Helps in the air too.`, (h, p) => [["Robbed in a tackle", robbed(h, p), pc, -1], ["Wins a header", airWin(h, p), pc, 1]]],
  stamina: ["How long he can sprint and how soon he can again. He tires more slowly through the match as well.", (h, p) => [["Flat out for", 1 / stamDrain(h, p), s2, 1], ["All of it back in", 1 / stamGain(h, p), s2, -1], ["Energy a full match takes", matchCost(h, p), (v, x = 0) => v.toFixed(1 + x), -1]]],
  heading: ["How often he gets there first and how straight it goes.", (h, p) => [[`Wins a header against ${FOE}`, airWin(h, p), pc, 1], ["Header from 8 m, usual miss", heroSigma(alone(h, p, { D: 8 }), { head: true }), m2, -1]]],
  diving: ["How fast he goes across his goal.", (h, p) => [["Speed of a dive", diveSpeed(h, p), kmh, 1], ["Speed of a dive at a penalty", diveSpeed(h, p, true), kmh, 1]]],
  reflexes: ["How much of a dive that's nearly right his hands put right.", (h, p) => [["Puts right by himself", diveSure(h, p), m2, 1], ["Puts right at a penalty", diveSure(h, p, true), m2, 1]]],
  handling: ["How often he holds on to what he reaches.", (h, p) => [["Holds a shot half a metre away", holdChance(h.handling, p, 0.5, 23), pc, 1], ["Holds one at full stretch", holdChance(h.handling, p, 1.1, 23), pc, 1]]],
  positioning: ["How often he takes the ball off a man's feet when he goes down at it.", (h, p) => [["Wins a one-on-one at his feet", smotherChance(h, p), pc, 1]]],
};
/** What ninety minutes in midfield take out of him (utils/fitness.js). */
const matchCost = (h, p) => matchDrain({ position: "MID", age: 24, detailedAttrs: { power_stamina: h.stamina } }, 90) * (p.has("engine") ? 0.75 : 1);

/**
 * What an attribute does now and what one more point of it would do:
 * { text, lines: [{ label, now, next, better, gain: how much better, in its own unit }] }
 */
export function skillReadout(k, attrs, perks = [], { next = true } = {}) {
  const p = perks.has ? perks : new Set(perks), [text, fn] = READ[k] || ["", () => []];
  const a = fn(attrs, p), b = next ? fn({ ...attrs, [k]: Math.min(99, attrs[k] + 1) }, p) : null;
  return {
    text,
    lines: a.map(([label, v, write, way], i) => {
      const w = b ? b[i][1] : v, x = b && w !== v && write(v) === write(w) ? 1 : 0;
      return { label, value: v, now: write(v, x), next: b ? write(w, x) : null, gain: (w - v) * way, way };
    }),
  };
}
export const READOUTS = Object.keys(READ);

/** Where a perk shows first (the rest of the game's perks work outside the lines these figures are about). */
const PROOF = {
  clinical: ["finishing"], hammer: ["power"], curler: ["curl"], rangefinder: ["longShots"], aerial: ["heading"], rapid: ["sprint"], quickstep: ["acceleration"], velcro: ["control"], shield: ["strength"], incisive: ["shortPass"], whipped: ["crossing"],
  deadball: ["setPieces"], ironman: ["tackling"], engine: ["stamina"], reach: ["diving", "reflexes"], sweeper: ["positioning"], catcher: ["handling"],
  glue: ["sprint"], cushion: ["control"], snapshot: ["composure"], longball: ["shortPass"], nerveless: ["setPieces"], reader: ["marking"], economy: ["stamina"], lungs: ["stamina"], spotreader: ["diving", "reflexes"],
};
/** What a perk does for this player in figures: [{ label, from, to }], from the same readouts. */
export function perkProof(id, attrs, perks = []) {
  const off = new Set(perks), on = new Set(perks);
  off.delete(id);
  on.add(id);
  return (PROOF[id] || []).flatMap((k) => {
    const a = skillReadout(k, attrs, off, { next: false }).lines, b = skillReadout(k, attrs, on, { next: false }).lines;
    return a.map((l, i) => ({ label: l.label, from: l.now, to: b[i].now, better: (b[i].value - l.value) * l.way > 1e-9 })).filter((l) => l.better);
  }).slice(0, 2);
}
