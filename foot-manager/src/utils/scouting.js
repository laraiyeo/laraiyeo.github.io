/**
 * scouting.js — what the club's scouts know about players at other clubs.
 *
 *   Every figure about a player at another club (OVR, potential, attributes,
 *   transfer value, loan fee) is shown as a band. One number drives them all:
 *   the read width W, the width of the OVR band in points.
 *
 *     W comes from the head scout's Eye for a player (scoutEye):
 *
 *       Eye      none  ½★  1★  1½★  2★  2½★  3★  3½★  4★  4½★  5★
 *       OVR W     14   13  12   11   9    8   6    5   4    3   2
 *
 *     minus 1 at Scouting Network Lv 5-8 and 2 at Lv 9-10 (never below 2).
 *     A scouting trip's report on the player halves it (min 1) for good
 *     (state.scoutKnowledge, utils/scoutMissions.js).
 *
 *     potential W = max(W + 1, round(1.4 W))   (14 → 20, 12 → 17, 6 → 8, 2 → 3)
 *     attribute W = W
 *     money band  = ±(2.9% × W), min ±3%      (12 → ±35%, 6 → ±17%, 2 → ±6%)
 *
 *   Bands are seeded from the player id (no re-roll between renders), always
 *   contain the true figure and sit off-centre by a per-player amount, so the
 *   midpoint never gives the truth away. Everything the market shows, sorts or
 *   filters by comes from these bands. Players at the manager's club, and
 *   anyone who has been at it (loans included), are known exactly.
 */
import { halfStars } from "./staffSystem";
import { hashStr } from "./fictional";
import { loanAsk } from "./loans";
import { diff } from "./difficulty";
import { feeFreshness } from "./lastFee";
import { staffMember } from "./staffRelativity";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** OVR band width by the scout's Eye in whole stars (index 0 = no scout). */
export const OVR_WIDTH_BY_EYE = [14, 12, 9, 6, 4, 2];
/** Money band per point of OVR width (±), and its floor. */
export const FEE_PCT_PER_POINT = 0.029;
export const MIN_FEE_PCT = 0.03;

/**
 * The head scout's Eye for a player, ½–5 (0 = no scout). Sub-skill when the
 * scout has one, else their star rating; an unsettled scout (morale < 45)
 * reads a star worse.
 */
export function scoutEye(state) {
  const m = staffMember(state, "scout");
  if (!m || !m.rating) return 0;
  const stars = halfStars(m.rating);
  const dip = (m.morale ?? 65) < 45 ? 1 : 0;
  const raw = Number.isFinite(m.sub?.eye) ? m.sub.eye : stars;
  return clamp(raw - dip, 0.5, 5);
}

const interp = (table, x) => {
  const i = clamp(Number(x) || 0, 0, table.length - 1);
  const a = Math.floor(i);
  const b = Math.min(table.length - 1, a + 1);
  return table[a] + (table[b] - table[a]) * (i - a);
};

/** OVR band width the market shows for this Eye (0 = no scout) and network level. */
export function eyeWidth(eye, network = 1) {
  const net = Math.floor(Math.max(0, (Number(network) || 1) - 1) / 4); // Lv 5-8: -1, Lv 9-10: -2
  return Math.max(2, Math.round(interp(OVR_WIDTH_BY_EYE, eye)) - net);
}

/** OVR band width a scouting trip brings back (half the market's, min 1). */
export const tripWidth = (eye) => Math.max(1, Math.round(eyeWidth(eye || 0.5) / 2));

/** Potential reads are looser than OVR reads. */
export const potentialWidth = (w) => (w > 0 ? Math.max(w + 1, Math.round(w * 1.4)) : 0);
/** ± share of the value the money bands span for an OVR width. */
export const feePct = (w) => (w > 0 ? clamp(w * FEE_PCT_PER_POINT, MIN_FEE_PCT, 0.45) : 0);

/** Band width the general scouting gives every player at another club. */
export const baseRatingWidth = (state) => eyeWidth(scoutEye(state), state?.facilities?.scoutingNetwork?.level ?? 1);

// Ids of everyone who has been at the manager's club (transfers and loans,
// both ways), cached per transferHistory array.
const hadCache = new WeakMap();
const NO_IDS = new Set();
function hadIds(state) {
  const hist = state?.transferHistory;
  if (!Array.isArray(hist) || !hist.length) return NO_IDS;
  const own = String(state.playerTeam);
  const clubs = managedClubs(state);
  const hit = hadCache.get(hist);
  if (hit && hit.own === own && hit.clubs === clubs.size) return hit.ids;
  const ids = new Set();
  hist.forEach((t) => {
    if (!t || t.playerId == null) return;
    const to = t.toTeamId != null ? String(t.toTeamId) : t.type === "IN" ? own : null;
    const from = t.fromTeamId != null ? String(t.fromTeamId) : t.type === "OUT" ? own : null;
    if (clubs.has(to) || clubs.has(from)) ids.add(String(t.playerId));
  });
  hadCache.set(hist, { own, clubs: clubs.size, ids });
  return ids;
}

// The clubs the manager has run: this one and earlier jobs (state.managerHistory)
const clubsCache = new WeakMap();
function managedClubs(state) {
  const own = String(state.playerTeam);
  const hist = state?.managerHistory;
  if (!Array.isArray(hist) || !hist.length) return new Set([own]);
  const hit = clubsCache.get(hist);
  if (hit && hit.own === own) return hit.ids;
  const ids = new Set([own]);
  hist.forEach((h) => h?.teamId != null && ids.add(String(h.teamId)));
  clubsCache.set(hist, { own, ids });
  return ids;
}

/**
 * Known exactly: at the manager's club now, out on loan from it, or been at
 * one of his clubs before (signed, loaned in or out, an earlier job), or
 * left with his figures on record (knownPlayers.js).
 */
export function knownExactly(player, state) {
  if (!player || state?.playerTeam == null) return false;
  const own = String(state.playerTeam);
  if (String(player.teamId) === own) return true;
  if (player.loanOut && String(player.loanOut.parentId) === own) return true;
  if (player.id != null && state.knownPlayers?.[String(player.id)]) return true;
  const clubs = managedClubs(state);
  if (clubs.size > 1 && clubs.has(String(player.teamId))) return true;
  if (Array.isArray(player.teamHistory) && player.teamHistory.some((h) => h && clubs.has(String(h.teamId)))) return true;
  return player.id != null && hadIds(state).has(String(player.id));
}
const isOwn = knownExactly;

/**
 * The closer read a scouting trip brought back on this player (Scout screen,
 * utils/scoutMissions.js): its OVR width, or null. Older saves have none.
 */
export function scoutedWidth(player, state) {
  const k = state?.scoutKnowledge?.[String(player?.id ?? "")];
  return k && Number.isFinite(k.w) ? Math.max(0, k.w) : null;
}

/**
 * The read width W on this player (OVR points; 0 = known exactly): the
 * market's width for the club's scouting, or a trip's closer read.
 */
export function readWidth(player, state) {
  if (isOwn(player, state)) return 0;
  const base = baseRatingWidth(state);
  const known = scoutedWidth(player, state);
  return known == null ? base : Math.max(1, Math.min(base, known));
}

/**
 * A band of `width` points that contains `val`, placed by a stable hash of
 * `seed` and kept inside [min, max] without losing width.
 */
export function bandAround(val, width, seed, min = 1, max = 99) {
  const v = Math.round(Number(val) || 0);
  const w = Math.max(0, Math.round(width || 0));
  if (w === 0) return { lo: v, hi: v, mid: v, width: 0, exact: true, label: String(v) };
  const below = hashStr(String(seed)) % (w + 1);
  let lo = v - below;
  let hi = v + (w - below);
  if (hi > max) {
    lo -= hi - max;
    hi = max;
  }
  if (lo < min) {
    hi = Math.min(max, hi + (min - lo));
    lo = min;
  }
  lo = Math.min(lo, v);
  hi = Math.max(hi, v);
  return { lo, hi, mid: (lo + hi) / 2, width: hi - lo, exact: false, label: `${lo}–${hi}` };
}

/**
 * What the scouts think a rating is: OVR by default, "potential", or any
 * attribute key. Exact for players known exactly; a band otherwise.
 */
export function ratingRange(player, state, key = "overall") {
  return scoutedValue(player, state, player?.[key], key);
}

/** The same band for a figure that isn't a player field (derived keeper attributes). */
export function scoutedValue(player, state, value, key = "overall") {
  const w = readWidth(player, state);
  const width = key === "potential" ? potentialWidth(w) : w;
  return bandAround(value, width, `${player?.id || player?.name}|${key}`);
}

/**
 * What the scouts think a player is worth, plus the minimum fee the selling
 * club would really accept (hidden: some clubs are motivated sellers, others
 * hold out for more). The true value always lies inside [lo, hi].
 */
/** A player released on a free (contracts.js) only wants a signing-on fee. */
export const FREE_AGENT_FEE_SHARE = 0.2;
/** What a club would want for him: his value, or a signing-on fee for a released free agent. */
export const transferValue = (player) => Math.round((player?.value || 0) * (player?.released && player.teamId == null ? FREE_AGENT_FEE_SHARE : 1));

export function valuationRange(player, state) {
  // (clubs ask for more, or less, by the career's difficulty: difficulty.js)
  // …and a club that has just paid for him wants its money back (lastFee.js)
  const fresh = feeFreshness(player, state), ask = diff(state, "ask");
  const value = Math.round(transferValue(player) * (ask + Math.max(0, 1 - ask) * fresh));
  const spread = feePct(readWidth(player, state));
  // Deterministic per player, so the range does not jump between renders
  const seedStr = String(player?.id || player?.name || "x");
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) % 100000;
  const sellerMood = (h % 1000) / 1000; // 0 = motivated seller, 1 = hard bargainer
  // Skew in [-0.6, 0.6]: the band sits off-centre around the true value
  const skew = ((hashStr(`${seedStr}|value`) % 1001) / 1000 - 0.5) * 1.2;
  const lo = Math.max(0, Math.round(value * (1 - spread * (1 + skew))));
  const hi = Math.round(value * (1 + spread * (1 - skew)));
  const minFactor = 0.68 + sellerMood * 0.35;
  const minAsk = Math.max(0, Math[fresh > 0 ? "ceil" : "round"]((value * (minFactor + Math.max(0, 1 - minFactor) * fresh)) / 100000) * 100000);
  return { lo, hi, mid: (lo + hi) / 2, minAsk, exact: spread === 0, pct: spread, sellerMood };
}

/** "$12.5M" / "$9.8M–14.1M" for a money band (or an exact value). */
export function moneyBandLabel(r, exactValue) {
  const m = (n) => `${((n || 0) / 1e6).toFixed(n > 0 && n < 1e6 ? 2 : 1)}M`;
  return r.exact ? `$${m(exactValue ?? r.mid)}` : `$${m(r.lo)}–${m(r.hi)}`;
}

/**
 * The widths for one scouting level, for tests and the Scout screen:
 * { eye, ovr, potential, feePct, trip: { ovr, potential, feePct } }.
 */
export function widthsForEye(eye, network = 1) {
  const ovr = eyeWidth(eye, network);
  const t = tripWidth(eye);
  return { eye, ovr, potential: potentialWidth(ovr), feePct: feePct(ovr), trip: { ovr: Math.min(ovr, t), potential: potentialWidth(Math.min(ovr, t)), feePct: feePct(Math.min(ovr, t)) } };
}

/**
 * The price the market shows and "Offer asking price" pays: the top of the
 * scouts' band (the true value always lies at or under it), or the exact value
 * once scouting is elite. Never the hidden minimum.
 */
export function askingPrice(player, state) {
  const r = valuationRange(player, state);
  return r.exact ? r.mid : r.hi;
}

/**
 * A loan (season-long at full wage unless `opts` say otherwise) as the market
 * shows it: the fee the parent club takes without haggling, through the same
 * scouting band as the value, and the weekly wage you would pay.
 */
export function marketLoanTerms(player, state, opts = {}) {
  const r = valuationRange(player, state);
  const ask = loanAsk(player, state, opts);
  // (the band carries the difficulty's price already: loan fees don't)
  const ratio = (player?.value || 0) > 0 ? ask.safeFee / player.value / diff(state, "ask") : 0;
  return {
    fee: ask.safeFee,
    lo: Math.round(r.lo * ratio),
    hi: Math.round(r.hi * ratio),
    exact: r.exact,
    wage: ask.weeklyWage,
    endWeek: ask.endWeek,
  };
}

/**
 * Market order from what the scouts report (band midpoints), so the list
 * never leaks a true rating or value. Sorts a copy.
 */
export function sortMarket(players, sortBy, state, dir) {
  const ovr = new Map();
  const val = new Map();
  const o = (p) => (ovr.has(p.id) ? ovr.get(p.id) : ovr.set(p.id, ratingRange(p, state).mid).get(p.id));
  const v = (p) => (val.has(p.id) ? val.get(p.id) : val.set(p.id, valuationRange(p, state).mid).get(p.id));
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  const list = [...players];
  // dir ("asc" | "desc", default the key's natural MARKET_SORT_DIRS one)
  // flips only the primary key; ties break the same way either way.
  const key = MARKET_SORT_DIRS[sortBy] ? sortBy : "overall";
  const flip = dir && dir !== MARKET_SORT_DIRS[key] ? -1 : 1;
  if (key === "value") list.sort((a, b) => flip * (v(a) - v(b)) || o(b) - o(a) || byName(a, b));
  else if (key === "age") list.sort((a, b) => flip * ((a.age || 0) - (b.age || 0)) || o(b) - o(a) || byName(a, b));
  else list.sort((a, b) => flip * (o(b) - o(a)) || v(a) - v(b) || byName(a, b));
  return list;
}

/** Natural direction of each market sort: OVR high→low, price cheapest first, age youngest first. */
export const MARKET_SORT_DIRS = { overall: "desc", value: "asc", age: "asc" };

/**
 * Feedback after a rejected bid, in terms of what the scouts show: never the
 * selling club's hidden minimum or any exact figure.
 */
export function offerHint(fee, player, state) {
  const r = valuationRange(player, state);
  const floor = r.minAsk;
  if (fee >= floor) {
    return r.sellerMood > 0.62
      ? "They are holding firm. A little more on the fee or the wage should help."
      : "The fee is in the right area. Try improving the wage or the contract.";
  }
  const short = (floor - fee) / Math.max(1, floor);
  if (short <= 0.08) return "Not far off. A small step up may do it.";
  if (fee < r.lo) return "Nowhere near. They expect an offer inside the scouted range.";
  return short > 0.2
    ? "They want closer to the top of the scouted range."
    : "They want a fair bit more. Aim higher in the scouted range.";
}
