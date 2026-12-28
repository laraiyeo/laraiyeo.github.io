/**
 * utPens.js — the kicks of an Ultimate Team shootout, each one a scene you
 * play (engine/arcade.js, as in the player career): your best finishers take
 * them in turn, your goalkeeper faces theirs. The card is what the man can do.
 */
import { cardRating, rng } from "./utCore";
import { createArcade } from "../engine/arcade";

const gkStat = (c, k, o) => Number((c.gk || []).find(([n]) => n === k)?.[1]) || o;

/** What a card can do, in the engine's figures. */
export function cardAttrs(c) {
  const o = cardRating(c), up = c.level || 0, v = (n, w = 50) => Math.min(99, (Number(n) || w) + up), sho = v(c.sho), pas = v(c.pas), dri = v(c.dri), pac = v(c.pac), def = v(c.def), phy = v(c.phy);
  return {
    finishing: sho, power: sho, longShots: sho, setPieces: Math.round(sho * 0.7 + pas * 0.3), curl: Math.round((sho + pas) / 2), composure: Math.round((sho + o) / 2), shortPass: pas, vision: pas, crossing: pas, control: dri, agility: dri,
    acceleration: pac, sprint: pac, stamina: phy, strength: phy, heading: phy, tackling: def, marking: def,
    diving: gkStat(c, "DIV", o), reflexes: gkStat(c, "REF", o), handling: gkStat(c, "HAN", o), positioning: gkStat(c, "POS", o),
  };
}

const TRIALIST = { ovr: 50, sho: 50, pas: 50, dri: 50, pac: 50, def: 50, phy: 50 };
const LINES = ["GK", "DEF", "DEF", "DEF", "DEF", "MID", "MID", "MID", "MID", "FWD", "FWD"];
/** Eleven of a side for the picture and the engine: a goalkeeper first, trialists where nobody's picked. */
export function pensEleven(cards, key) {
  const gk = cards.find((c) => c.pos === "GK"), out = cards.filter((c) => c !== gk).slice(0, 10), used = new Set([gk, ...out].filter(Boolean));
  const list = [gk || { ...TRIALIST, uid: `${key}-t0`, name: "Trialist", pos: "GK" }, ...out];
  while (list.length < 11) list.push({ ...TRIALIST, uid: `${key}-t${list.length}`, name: "Trialist", pos: LINES[list.length] });
  return { cards: list, trialists: list.filter((c) => !used.has(c)).length };
}
const player = (c, i) => ({ id: String(c.uid), name: c.name, position: c.pos, originalPositions: c.roles, overall: cardRating(c), pace: c.pac, shooting: c.sho, passing: c.pas, dribbling: c.dri, defending: c.def, physical: c.phy, nationality: c.nat, heightCm: c.height, age: c.age, jerseyNumber: i + 1, playerFaceUrl: c.face });

/** A shootout: who's in it and in which order they step up (the best finisher first). */
export function createPens({ mine, theirs, seed }) {
  const a = pensEleven(mine, "me"), b = pensEleven(theirs, "opp"), order = (list) => list.filter((c) => c.pos !== "GK").sort((x, y) => (y.sho || 0) - (x.sho || 0) || cardRating(y) - cardRating(x));
  const home = a.cards.map(player), away = b.cards.map(player);
  return { seed: seed >>> 0, takers: order(a.cards), theirs: order(b.cards), keeper: a.cards[0], theirKeeper: b.cards[0], home, away, roster: Object.fromEntries([...home, ...away].map((p) => [p.id, p])) };
}
/** Who takes kick n of a side. */
export const takerOf = (g, mine, n) => (mine ? g.takers[n % g.takers.length] : g.theirs[n % g.theirs.length]);

/** The scene of one kick: yours to take (mine) or to save. n: how many that side has had. */
export function pensArcade(g, mine, n) {
  const c = takerOf(g, mine, n), hero = mine ? c : g.keeper;
  return createArcade({
    kind: mine ? "penalty" : "keeperPen", shootout: true, us: { players: g.home, formation: "4-4-2" }, them: { players: g.away, formation: "4-4-2" }, heroId: String(hero.uid), hero: cardAttrs(hero), takerId: String(c.uid),
    perks: [], energy: 100, dir: mine ? 1 : -1, usKey: "home", seed: Math.floor(rng(g.seed + n * 2 + (mine ? 0 : 1))() * 4294967295) >>> 0,
  });
}

/** What a kick came to: { scored, saved, note: what's called out }. */
export function pensOutcome(A, mine) {
  const t = A.result?.type, scored = t === (mine ? "goal" : "conceded"), saved = !scored && ["saved", "save", "claimed"].includes(t);
  const how = saved ? "SAVED!" : A.result?.post ? "OFF THE POST" : A.result?.over ? "OVER THE BAR" : "MISSED!";
  return { scored, saved, note: { title: scored ? (mine ? "GOAL!" : "They score") : how, text: "", tone: scored ? (mine ? "goal" : "bad") : mine ? "bad" : "win" } };
}
