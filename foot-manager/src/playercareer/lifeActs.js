/**
 * lifeActs.js — buying, wearing, furnishing and talking: what a life action
 * (PC.LIFE, payload { op, … }) changes. Every function: state → state, and
 * the same state when it can't be done. Free afternoons, homes, boots and the
 * shop's goods stay with pcLife.js.
 */
import { CAR, CLOTH, GOOD, PAINT, paintCost, PEOPLE, PERSON, PIECE, slotsOf, TALKS_A_WEEK } from "./lifeData";
import { countOf, hasCloth, houseOf, lifeOf } from "./lifeState";
import { applyFx, buy, sell, weekOf } from "./pcLife";
import { myClub, roll } from "./pcCore";

const setPc = (state, patch) => ({ ...state, pc: { ...state.pc, ...patch } });
const setLife = (state, patch, more = {}) => setPc(state, { ...more, life: { ...lifeOf(state.pc), ...patch } });

/** A car in the colour he wants (new cars: the paint is free). */
export function buyCar(state, id, paint) {
  if (!CAR[id]) return state;
  const s = buy(state, id);
  return s === state || !PAINT[paint] ? s : setLife(s, { paint: { ...lifeOf(s.pc).paint, [id]: paint } });
}
export function respray(state, id, paint) {
  const c = CAR[id], pc = state.pc;
  if (!c || !PAINT[paint] || !pc.goods.includes(id) || (lifeOf(pc).paint?.[id] || c.paint) === paint || pc.cash < paintCost(c)) return state;
  return setLife(state, { paint: { ...lifeOf(pc).paint, [id]: paint } }, { cash: pc.cash - paintCost(c) });
}

/** Buys something to wear and puts it on. Pieces of one outfit (`good`) come together. */
export function buyCloth(state, id, dye) {
  const c = CLOTH[id], pc = state.pc;
  if (!c || hasCloth(pc, c)) return state;
  if (c.good) {
    const s = buy(state, c.good);
    return s === state ? state : wear(s, c.slot, id, dye);
  }
  if (pc.cash < c.price) return state;
  return wear(setLife(state, { closet: [...(lifeOf(pc).closet || []), id] }, { cash: pc.cash - c.price }), c.slot, id, dye);
}
export function sellCloth(state, id) {
  const c = CLOTH[id], pc = state.pc;
  if (!c || c.free || !hasCloth(pc, c)) return state;
  if (c.good) return sell(state, c.good);
  return setLife(state, { closet: lifeOf(pc).closet.filter((x) => x !== id) }, { cash: pc.cash + Math.round(c.price / 2) });
}
/** id null takes it off. */
export function wear(state, slot, id, dye) {
  const c = CLOTH[id], pc = state.pc;
  if (id && (c?.slot !== slot || !hasCloth(pc, c))) return state;
  return setLife(state, { wear: { ...lifeOf(pc).wear, [slot]: id ? [id, c.dyes.includes(dye) ? dye : c.dyes[0]] : null } });
}

/** Buys a piece; `key` puts it straight into a slot. */
export function buyPiece(state, id, key) {
  const p = PIECE[id], pc = state.pc;
  if (!p || p.free) return state;
  let s;
  if (p.good) s = buy(state, p.good);
  else if (pc.cash < p.price || countOf(pc, id) >= 4) return state;
  else s = setLife(state, { furn: { ...lifeOf(pc).furn, [id]: countOf(pc, id) + 1 } }, { cash: pc.cash - p.price });
  return s === state ? state : key ? place(s, key, id) : s;
}
export function sellPiece(state, id) {
  const p = PIECE[id], pc = state.pc;
  if (!p || p.free || !countOf(pc, id)) return state;
  if (p.good) return sell(state, p.good);
  return setLife(state, { furn: { ...lifeOf(pc).furn, [id]: countOf(pc, id) - 1 } }, { cash: pc.cash + Math.round(p.price / 2) });
}
/** Puts a piece he owns in a slot (from wherever it stands now), or clears it (id "-"). */
export function place(state, key, id) {
  const pc = state.pc, slot = slotsOf(pc.home).find((s) => s.key === key), p = PIECE[id];
  if (!slot || (id !== "-" && (p?.kind !== slot.kind || !countOf(pc, id)))) return state;
  // What is where now becomes his own choice, so nothing else moves by itself
  const now = houseOf(pc), rooms = { ...lifeOf(pc).rooms };
  now.forEach((s) => s.piece && !PIECE[s.piece].free && (rooms[s.key] = s.piece));
  if (p && !p.free) {
    const at = now.filter((s) => s.piece === id);
    if (at.length >= countOf(pc, id) && !at.some((s) => s.key === key)) delete rooms[at[0].key];
  }
  rooms[key] = id;
  return setLife(state, { rooms });
}

// ── People ───────────────────────────────────────────────────────────────────
const wk = (s) => `${s.currentSeason}:${s.currentWeek}`;
/** Who's about: { ...person, name } — the team-mate is somebody real from the squad, another one each week. */
export function peopleOf(state) {
  const mates = (myClub(state)?.players || []).filter((p) => p.id !== state.pc.heroId), mate = mates[Math.floor(roll(wk(state), "mate") * mates.length)];
  return PEOPLE.filter((p) => !p.home || p.home.includes(state.pc.home)).map((p) => (p.name === "mate" ? { ...p, name: mate?.name || "A team-mate", face: mate?.id } : p));
}
/** What somebody says this week, and whether it still does anything. */
export function talkOf(state, id) {
  const p = PERSON[id], w = weekOf(state), talks = w.talks || [], last = state.pc.log?.[0], met = lifeOf(state.pc).met?.[id] || 0;
  if (!p) return null;
  const fresh = last?.goals && last.s === state.currentSeason && state.currentWeek - last.w <= 1, lines = [...p.lines];
  if (fresh && ["kid", "neighbour", "barista"].includes(id)) lines.push({ kid: "\"I saw your goal! I shouted so loud I lost a tooth!\"", neighbour: "\"Heard the roar from my garden. Knew it was you.\"", barista: "\"You scored. Today you don't pay. House rule.\"" }[id]);
  if (last?.motm && id === "coach") lines.push("\"Man of the match. Now go home and lie down.\"");
  const done = talks.includes(id), full = talks.length >= TALKS_A_WEEK;
  return { line: fresh && lines.length > p.lines.length && !done ? lines[lines.length - 1] : lines[Math.floor(roll(wk(state), id, met, done ? "b" : "a") * lines.length)], done, full, counts: !done && !full };
}
/** A chat: a small thing, three a week, each person once. */
export function talk(state, id) {
  const p = PERSON[id], t = talkOf(state, id);
  if (!p || !t?.counts) return state;
  const w = weekOf(state), s = setLife(state, { met: { ...lifeOf(state.pc).met, [id]: (lifeOf(state.pc).met?.[id] || 0) + 1 } }, { week: { ...w, talks: [...(w.talks || []), id] } });
  return applyFx(s, p.fx, { quiet: true }).state;
}

export function lifeAct(state, p = {}) {
  switch (p.op) {
    case "car": return buyCar(state, p.id, p.paint);
    case "paint": return respray(state, p.id, p.paint);
    case "cloth": return buyCloth(state, p.id, p.dye);
    case "sellCloth": return sellCloth(state, p.id);
    case "wear": return wear(state, p.slot, p.id, p.dye);
    case "piece": return buyPiece(state, p.id, p.key);
    case "sellPiece": return sellPiece(state, p.id);
    case "place": return place(state, p.key, p.id);
    case "talk": return talk(state, p.id);
    default: return state;
  }
}
export { GOOD };
