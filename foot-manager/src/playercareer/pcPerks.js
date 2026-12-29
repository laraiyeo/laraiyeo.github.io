/**
 * pcPerks.js — perks learned by doing (pcData LEARNED): the count of what he
 * has done, which ones that has taught him, and the places he wears them in.
 */
import { hasPerk, isKeeper, post, slotsOpen } from "./pcCore";
import { DEEDS, LEARNED, SLOT_LEVELS } from "./pcData";

const PLAYED = ["dribbles", "passesOk", "onTarget", "keyPasses", "assists", "goals", "pens", "tackles", "interceptions", "won", "saves"];
/** What he has done so far. (A career from before anybody counted starts from its match log and season lines.) */
export function tallyOf(pc) {
  // (the same book holds pcCore's numbers by season: only those in it means nobody has counted for the perks yet)
  if (pc.tally && Object.keys(pc.tally).some((k) => !/^\d+$/.test(k))) return pc.tally;
  const t = {}, add = (k, v) => v && (t[k] = (t[k] || 0) + v), log = (pc.log || []).filter((l) => l.played);
  log.forEach((l) => {
    const s = l.stats || {};
    [["dribbles", s.dribbles], ["keyPasses", s.keyPasses], ["won", s.won], ["goals", l.goals], ["assists", l.assists], ["saves", l.saves], ["minutes", l.minutes], ["apps", 1], ["subs", l.started === false ? 1 : 0], ["wins", l.won ? 1 : 0], ["motm", l.motm ? 1 : 0], ["clean", l.them === 0 && l.minutes >= 60 ? 1 : 0], ["onTarget", l.goals]].forEach(([k, v]) => add(k, v));
  });
  // (the log only goes back eighty matches: what older seasons say counts where it's more)
  const old = (pc.seasons || []).map((r) => r.line || {});
  [["goals", "goals"], ["assists", "assists"], ["saves", "saves"], ["minutes", "minutes"], ["apps", "apps"], ["motm", "motm"], ["clean", "cleanSheets"]].forEach(([k, from]) => (t[k] = Math.max(t[k] || 0, old.reduce((a, l) => a + (l[from] || 0), 0))));
  return { ...(pc.tally || {}), ...t };
}
/** After a match: h = finishHero().hero. */
export function countMatch(state, h) {
  if (!h.played) return state;
  const t = { ...tallyOf(state.pc) }, add = (k, v) => (t[k] = (t[k] || 0) + (v || 0));
  PLAYED.forEach((k) => add(k, h.stats[k]));
  add("minutes", h.minutes);
  add("apps", 1);
  add("subs", h.started ? 0 : 1);
  add("wins", h.won ? 1 : 0);
  add("motm", h.motm ? 1 : 0);
  add("clean", h.them === 0 && h.minutes >= 60 ? 1 : 0);
  return learn({ ...state, pc: { ...state.pc, tally: t } });
}
export function countDrill(state) {
  const t = tallyOf(state.pc);
  return learn({ ...state, pc: { ...state.pc, tally: { ...t, drills: (t.drills || 0) + 1 } } });
}

export const learnable = (pc) => Object.keys(LEARNED).filter((id) => LEARNED[id].for === "all" || (LEARNED[id].for === "gk") === isKeeper(pc));
/** How far he is with one: { have, need, share, text, learned } */
export function deedOf(pc, id) {
  const [k, need] = Object.entries(LEARNED[id].deed)[0], have = Math.min(need, tallyOf(pc)[k] || 0);
  return { have, need, share: have / need, text: `${have} of ${need} ${DEEDS[k]}`, learned: !!pc.learned?.includes(id) };
}
/** Whatever he has done enough of is his. */
export function learn(state) {
  const pc = state.pc, fresh = learnable(pc).filter((id) => !pc.learned?.includes(id) && deedOf(pc, id).share >= 1);
  if (!fresh.length) return state;
  let p = { ...pc, learned: [...(pc.learned || []), ...fresh] };
  // (all at once from an old save: one line for the lot)
  p = post(p, state, "Training ground", fresh.length > 2 ? `${pc.short} has learned ${fresh.length} perks along the way. Time to choose which to wear.` : `${pc.short} has learned ${fresh.map((id) => LEARNED[id].name).join(" and ")}.`, "good");
  return { ...state, pc: { ...p, perkNews: fresh } };
}
/** Wear one (or take it off): place i, id or null. Any time between matches, as often as he likes. */
export function wearPerk(pc, i, id) {
  if (i < 0 || i >= slotsOpen(pc) || (id && !pc.learned?.includes(id))) return pc;
  const slots = SLOT_LEVELS.map((_, n) => (pc.slots?.[n] === id ? null : pc.slots?.[n] || null));
  if (id && !pc.slots?.includes(id) && hasPerk(pc, id)) return pc;
  slots[i] = id || null;
  return { ...pc, slots };
}
