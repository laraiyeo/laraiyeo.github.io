/**
 * lifeState.js — what he owns off the pitch and how it's arranged, read from
 * `state.pc`. Reading only; lifeActs.js changes it.
 *
 * pc.goods      the shop's one-off things and every car (as before)
 * pc.life       { paint: { car: paint }, closet: [cloth], wear: { slot: [cloth, dye] | null },
 *                 furn: { piece: how many }, rooms: { slot key: piece | "-" }, met: { person: times } }
 * Everything in pc.life may be missing (older saves): he then has the basics.
 */
import { BASIC_WEAR, CAR, CARS, CLOTH, CLOTHES, FREE_PIECE, FURNITURE, GOOD, PIECE, slotsOf, WEAR_SLOTS } from "./lifeData";

const NONE = {};
export const lifeOf = (pc) => pc?.life || NONE;
const has = (pc, id) => !!pc?.goods?.includes(id);

// ── Cars ─────────────────────────────────────────────────────────────────────
/** His cars, dearest first. */
export const carsOf = (pc) => CARS.filter((c) => has(pc, c.id)).reverse();
export const paintOf = (pc, id) => lifeOf(pc).paint?.[id] || CAR[id]?.paint || "white";

// ── Clothes ──────────────────────────────────────────────────────────────────
export const hasCloth = (pc, c) => !!c && (!!c.free || (c.good ? has(pc, c.good) : !!lifeOf(pc).closet?.includes(c.id)));
/** What he has on: { slot: { item, dye } }. What he no longer owns falls back to the basics. */
export function wearing(pc) {
  const on = lifeOf(pc).wear || NONE, out = {};
  WEAR_SLOTS.forEach(({ id }) => {
    const [item, dye] = on[id] || [], c = CLOTH[item];
    if (c?.slot === id && hasCloth(pc, c)) out[id] = { item, dye: c.dyes.includes(dye) ? dye : c.dyes[0] };
    else if (BASIC_WEAR[id]) out[id] = { item: BASIC_WEAR[id][0], dye: BASIC_WEAR[id][1] };
  });
  return out;
}
export const styleOf = (outfit) => Object.values(outfit).reduce((a, x) => a + (CLOTH[x.item]?.style || 0), 0);
export const STYLE_WORDS = [[56, "On every magazine cover"], [42, "Photographed at breakfast"], [28, "Well dressed"], [15, "Making an effort"], [0, "Off-duty"]];
export const styleWord = (v) => STYLE_WORDS.find(([n]) => v >= n)[1];

// ── The house ────────────────────────────────────────────────────────────────
export const countOf = (pc, id) => (PIECE[id]?.free ? 99 : PIECE[id]?.good ? (has(pc, PIECE[id].good) ? 1 : 0) : lifeOf(pc).furn?.[id] || 0);
/**
 * What stands in every slot of his home: [{ key, kind, room, piece | null }].
 * His own choices first; what he owns and hasn't put anywhere fills an empty
 * slot of its kind (so goods from older saves turn up by themselves); then
 * whatever the place came with.
 */
export function houseOf(pc, home = pc?.home) {
  const set = lifeOf(pc).rooms || NONE, left = {}, take = (id) => {
    left[id] = left[id] ?? countOf(pc, id);
    return left[id] > 0 ? (left[id]--, true) : false;
  };
  const slots = slotsOf(home).map((s) => {
    const p = PIECE[set[s.key]];
    return { ...s, piece: p && p.kind === s.kind && take(p.id) ? p.id : null, bare: set[s.key] === "-" };
  });
  const spare = FURNITURE.filter((p) => !p.free).sort((a, b) => b.comfort - a.comfort);
  slots.forEach((s) => {
    if (s.piece || s.bare) return;
    const p = spare.find((x) => x.kind === s.kind && (left[x.id] ?? countOf(pc, x.id)) > 0);
    if (p && take(p.id)) s.piece = p.id;
    else if (FREE_PIECE[s.kind]) s.piece = FREE_PIECE[s.kind];
  });
  return slots;
}
/** Bought pieces with no slot to stand in: { id: how many }. */
export function storedOf(pc) {
  const out = {};
  FURNITURE.forEach((p) => !p.free && countOf(pc, p.id) && (out[p.id] = countOf(pc, p.id)));
  houseOf(pc).forEach((s) => s.piece && out[s.piece] && out[s.piece]--);
  return Object.fromEntries(Object.entries(out).filter(([, n]) => n > 0));
}
/** How much of a home it is: { points, share 0..1 }. */
export function cosyOf(pc) {
  const house = houseOf(pc), points = house.reduce((a, s) => a + (PIECE[s.piece]?.comfort || 0), 0);
  return { points, share: Math.min(1, points / Math.max(1, house.length * 5.5)) };
}
export const cosyWord = (v) => (v >= 0.85 ? "A real home" : v >= 0.6 ? "Lovely" : v >= 0.35 ? "Coming along" : v >= 0.18 ? "A bit bare" : "Echoes");

/**
 * What the house and the clothes do for him each week, on top of the goods
 * (pcLife comforts): never more than a good night's sleep.
 */
export function lifePerks(pc) {
  const c = cosyOf(pc).share, s = styleOf(wearing(pc));
  return { mood: c * 2, energy: c * 1.5, fame: 1 + Math.min(0.025, s / 2400) };
}
export { CLOTHES, GOOD };
