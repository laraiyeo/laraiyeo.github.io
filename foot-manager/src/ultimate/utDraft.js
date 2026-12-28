/**
 * utDraft.js — the Draft's transfer market (pure logic).
 *
 * A draft hands out one budget for a whole team: eleven players and a bench
 * of five. Every card has a price that climbs steeply with its rating, so a
 * star is paid for with weaker players somewhere else. About half the world's
 * players are up for each draft, prices move a little from one draft to the
 * next, and some players turn up as special cards.
 *
 *   market     draftMarket(pool, run) → entries, light: { pid, row, ovr, pos, special, price, and what links read }
 *   a place    0-10 the formation's slots, "b0".."b4" the bench (draftPlaces)
 *   the run    { budget, picks: { slot: card }, bench: { n: card }, step }
 *              step stays under 11 while the team is being bought and is 11
 *              once it is confirmed (utModes: matches can be played)
 *
 * Nobody can get stuck: DRAFT_FLOOR is kept back for every place still open,
 * there are always hundreds of players at that price for any position, and
 * anyone can be sold back for what he cost until the team is confirmed.
 *
 * Runs without a budget are older ones (five cards offered for each position);
 * utModes still sees those through.
 */
import { rng, cardRating, chemistry, inPosition, makeCard, UT_FORMATIONS } from "./utCore";
import { getFormationSlots } from "../utils/formations";

/** Millions to spend on the sixteen, and the price nobody goes below. */
export const DRAFT_BUDGET = 100;
export const DRAFT_FLOOR = 0.5;
export const DRAFT_BENCH = ["GK", "DEF", "MID", "MID", "FWD"];
/** What a full team is: every place filled. */
export const DRAFT_PLACES = 11 + DRAFT_BENCH.length;
// Nobody lists wing-back as his position, so nobody could play there
export const DRAFT_SHAPES = UT_FORMATIONS.filter((f) => !getFormationSlots(f).some((s) => /WB/.test(s.role)));

const tenth = (v) => Math.round(v * 10) / 10;
/** 0..1, always the same for this player in this run. */
function roll(seed, pid, salt) {
  let h = (seed ^ Math.imul(salt, 2654435761)) >>> 0;
  const s = String(pid);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// Goals cost money: the further forward, the dearer
const POS_PRICE = { GK: 0.8, DEF: 0.92, MID: 1, FWD: 1.12 };
const SPECIAL_PRICE = { inform: 1.08, tots: 1.12, hero: 1.2 };
const SPECIAL_BOOST = { inform: 2, tots: 3, hero: 1 };
/** Every point of rating is a sixth more expensive than the one before. */
export const DRAFT_STEP = 1.17;
export const DRAFT_BASE = 7.6;

/** What a card costs in this run, in millions. Same card, same run, same price. */
export function draftPrice(card, seed = 0) {
  const ovr = cardRating(card);
  if (ovr <= 62) return DRAFT_FLOOR;
  const move = 0.9 + roll(seed, card.pid, 3) * 0.2;
  return Math.max(DRAFT_FLOOR, tenth(DRAFT_BASE * Math.pow(DRAFT_STEP, ovr - 80) * (POS_PRICE[card.pos] || 1) * (SPECIAL_PRICE[card.special] || 1) * move));
}
export const fmtPrice = (v) => `$${(Math.round((v || 0) * 10) / 10).toFixed(1)}M`;

// (one run's market at a time: the view and the auto-fill ask for it over and over)
let last = { pool: null, seed: null, list: [], places: {} };
/** Everyone up for this draft: [{ pid, row, ovr, pos, roles, special, price }], dearest first. */
export function draftMarket(pool, run) {
  if (!pool?.rows?.length || !run) return [];
  if (last.pool === pool && last.seed === run.seed) return last.list;
  const list = [];
  for (const row of pool.rows) {
    if (row.overall < 58) continue;
    // All of the cheap ones are in, so no position ever runs dry
    if (row.overall > 62 && roll(run.seed, row.player_id, 1) < 0.5) continue;
    const s = row.overall >= 74 ? roll(run.seed, row.player_id, 2) : 1;
    const special = s < 0.012 ? "hero" : s < 0.025 ? "tots" : s < 0.07 ? "inform" : "";
    const pid = String(row.player_id);
    // (uid, club, league and country as makeCard has them: links can be counted without making the card)
    const e = { uid: `d${run.seed.toString(36)}_${pid}`, clubId: String(row.team_id || ""), leagueId: String(row.league_id || ""), nat: row.nationality || "", pid, row, ovr: Math.min(97, row.overall + (SPECIAL_BOOST[special] || 0)), pos: row.position || "MID", roles: row.original_positions || "", special };
    e.price = draftPrice(e, run.seed);
    list.push(e);
  }
  list.sort((a, b) => b.price - a.price || b.ovr - a.ovr);
  last = { pool, seed: run.seed, list, places: {} };
  return list;
}
/** Those of them who can fill a place, dearest first. */
export function placeMarket(pool, run, place) {
  const list = draftMarket(pool, run), key = place.bench ? `b${place.group}` : place.role.replace(/\d+$/, "");
  if (!list.length) return list;
  return last.places[key] || (last.places[key] = list.filter((e) => fitsPlace(e, place)));
}

/** The card a market entry is bought as (kept on the entry: names and all are made once). */
export function marketCard(e, run) {
  if (!e.card) e.card = { ...makeCard(e.row, { rare: true, special: e.special, untradeable: true, boost: e.ovr - e.row.overall }), uid: e.uid };
  return e.card;
}

/** Every place of the run in order: [{ id, bench, role, group, slot, card }]. */
export function draftPlaces(run) {
  if (!run?.formation) return [];
  return [
    ...getFormationSlots(run.formation).map((slot, i) => ({ id: String(i), bench: false, role: slot.role, group: slot.group, slot, card: run.picks?.[i] || null })),
    ...DRAFT_BENCH.map((group, i) => ({ id: `b${i}`, bench: true, role: group, group, card: run.bench?.[i] || null })),
  ];
}
/** At home in that place (a substitute only has to be from the right line). */
export const fitsPlace = (card, place) => (place.bench ? card.pos === place.group : inPosition(card, place.role));

/**
 * The money: { spent, left, open, average, max(place) }. `average` is what is
 * left for each open place; `max` the most one place can take with
 * DRAFT_FLOOR kept back for the others (whoever is in it now goes back first).
 */
export function draftMoney(run) {
  const places = draftPlaces(run), cost = (c) => (c ? draftPrice(c, run.seed) : 0);
  const spent = tenth(places.reduce((t, p) => t + cost(p.card), 0)), open = places.filter((p) => !p.card).length;
  const left = tenth((run?.budget || 0) - spent);
  return {
    spent, left, open,
    average: open ? tenth(left / open) : 0,
    max: (place) => tenth(left + cost(place?.card) - DRAFT_FLOOR * (open - (place?.card ? 0 : 1))),
  };
}

/** Why this card can't be bought for that place, or null. */
export function draftProblem(run, placeId, card) {
  if (!run?.budget || run.over || run.step >= 11) return "The team is settled.";
  const places = draftPlaces(run), place = places.find((p) => p.id === String(placeId));
  if (!place || !card) return "Pick a player.";
  if (!fitsPlace(card, place)) return "He doesn't play there.";
  if (places.some((p) => p.id !== place.id && p.card && String(p.card.pid) === String(card.pid))) return "He is already in your team.";
  return draftPrice(card, run.seed) > draftMoney(run).max(place) + 1e-9 ? "You can't afford him and still fill the team." : null;
}

/** The run with that place's card set (null empties it). */
export function withPlace(run, placeId, card) {
  const id = String(placeId), bench = id[0] === "b", key = bench ? id.slice(1) : id, field = bench ? "bench" : "picks";
  const next = { ...run[field] };
  if (card) next[key] = card;
  else delete next[key];
  return { ...run, [field]: next };
}

const xiOf = (run) => getFormationSlots(run.formation).map((slot, i) => ({ role: slot.role, card: run.picks?.[i] || null }));
/** Chemistry points the whole eleven would gain (or lose) with this card in that place. */
export function chemGain(run, placeId, card, before = chemistry(xiOf(run)).total) {
  return String(placeId)[0] === "b" ? 0 : chemistry(xiOf(withPlace(run, placeId, card))).total - before;
}

/**
 * Fills the open places sensibly with the money left: shares it out (the
 * bench gets little), takes the best rating each share buys, then spends what
 * is over on the upgrades that bring the most. Players already bought stay.
 * It doesn't look at links, so a manager who builds around them does better
 * (`links`: how many rating points a chemistry point is worth to it).
 * → [{ place, card }]
 */
export function draftFill(pool, run, { links = 0 } = {}) {
  const market = draftMarket(pool, run), places = draftPlaces(run), open = places.filter((p) => !p.card);
  if (!market.length || !open.length) return [];
  const byRating = new Map();
  const lists = new Map(
    open.map((p) => {
      const l = placeMarket(pool, run, p);
      if (!byRating.has(l)) byRating.set(l, [...l].sort((a, b) => b.ovr - a.ovr || a.price - b.price));
      return [p.id, byRating.get(l)];
    }),
  );
  const weight = (p) => (p.bench ? 0.18 : 1);
  const taken = new Set(places.filter((p) => p.card).map((p) => String(p.card.pid)));
  const chosen = new Map();
  let cur = run;
  // The most points a place can get out of `cash`: rating, and what he adds in links
  const gain = (p, e, before) => (p.bench || !links ? 0 : links * chemGain(cur, p.id, e, before));
  const best = (p, cash, from = -Infinity) => {
    const list = lists.get(p.id), before = p.bench || !links ? 0 : chemistry(xiOf(cur)).total;
    let pick = null, top = from, looked = 0;
    for (const e of list) {
      if (e.price > cash + 1e-9 || taken.has(e.pid)) continue;
      // (sorted by rating: past this nobody can make it up in links)
      if (e.ovr + (p.bench ? 0 : links * 9) < top || looked++ > 60) break;
      const score = e.ovr + gain(p, e, before);
      if (score > top) (pick = e), (top = score);
    }
    return pick && { e: pick, score: top };
  };
  // Hardest to fill first: the fewest good players for the position
  const order = [...open].sort((a, b) => a.bench - b.bench || lists.get(a.id).filter((e) => e.ovr >= 75).length - lists.get(b.id).filter((e) => e.ovr >= 75).length);
  order.forEach((p, i) => {
    const rest = order.slice(i), money = draftMoney(cur), spare = money.left - rest.length * DRAFT_FLOOR;
    const cash = Math.min(money.max(p), DRAFT_FLOOR + spare * (weight(p) / rest.reduce((t, x) => t + weight(x), 0)));
    const hit = best(p, cash) || best(p, money.max(p));
    if (!hit) return;
    taken.add(hit.e.pid);
    chosen.set(p.id, hit.e);
    cur = withPlace(cur, p.id, hit.e);
  });
  // Change left over: the swap that brings most for its price, until none does
  for (let n = 0; n < 14; n++) {
    let up = null;
    for (const p of order) {
      const now = chosen.get(p.id);
      if (!now) continue;
      const at = draftPlaces(cur).find((x) => x.id === p.id), cash = draftMoney(cur).max(at);
      const without = withPlace(cur, p.id, null), kept = cur;
      cur = without;
      taken.delete(now.pid);
      const base = now.ovr + gain(p, now), hit = best(p, cash, base + 0.5);
      cur = kept;
      taken.add(now.pid);
      const worth = hit ? (hit.score - base) * weight(p) : 0;
      if (hit && (!up || worth > up.worth)) up = { p, e: hit.e, now, worth };
    }
    if (!up) break;
    taken.delete(up.now.pid);
    taken.add(up.e.pid);
    chosen.set(up.p.id, up.e);
    cur = withPlace(cur, up.p.id, up.e);
  }
  return [...chosen].map(([place, e]) => ({ place, card: marketCard(e, run) }));
}

/** The shapes on offer in a run. */
export const draftShapes = (seed) => {
  const r = rng((seed ^ 0x51ed) >>> 0), a = [...DRAFT_SHAPES];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, 4);
};
