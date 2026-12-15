/**
 * scouting.js — what the club's scouts know about players at other clubs.
 *
 *   Values and ratings are bands whose width comes from scouting accuracy
 *   (scout rating + network level). Each band is skewed per player, so its
 *   midpoint doesn't give the true number away, and everything the market
 *   shows or sorts by is derived from these bands, never the true figures.
 *   Players at the manager's own club are known exactly.
 */
import { getScoutAccuracy } from "./staffSystem";
import { hashStr } from "./fictional";
import { loanAsk } from "./loans";

const isOwn = (player, state) => state?.playerTeam != null && String(player?.teamId) === String(state.playerTeam);

/**
 * What the scouts think a player is worth, plus the minimum fee the selling
 * club would really accept (hidden: some clubs are motivated sellers, others
 * hold out for more). The true value always lies inside [lo, hi].
 */
export function valuationRange(player, state) {
  const accuracy = getScoutAccuracy(state);
  const value = player?.value || 0;
  // Wider band when scouting is poor, tight when it is elite
  const spread = isOwn(player, state) ? 0 : Math.max(0.04, 0.55 * (1 - accuracy) - 0.04);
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
  const minAsk = Math.max(0, Math.round((value * minFactor) / 100000) * 100000);
  return { lo, hi, mid: (lo + hi) / 2, minAsk, exact: spread < 0.06, sellerMood };
}

/**
 * What the scouts think a rating (OVR by default, or any attribute key) is.
 * Exact at ~90% accuracy or for the user's own players.
 */
export function ratingRange(player, state, key = "overall") {
  const val = Math.round(Number(player?.[key]) || 0);
  const accuracy = getScoutAccuracy(state);
  const width = isOwn(player, state) ? 0 : Math.max(0, Math.round((1 - accuracy) * 10) - 1);
  if (width === 0) return { lo: val, hi: val, mid: val, exact: true, label: String(val) };
  const below = hashStr(`${player?.id || player?.name}|${key}`) % (width + 1);
  const lo = Math.max(1, val - below);
  const hi = Math.min(99, val + (width - below));
  return { lo, hi, mid: (lo + hi) / 2, exact: false, label: `${lo}–${hi}` };
}

/**
 * The price the market shows and "Offer asking price" pays: the top of the
 * scouts' band (the true value always lies at or under it), or the exact value
 * once scouting is elite. Never the hidden minimum.
 */
export function askingPrice(player, state) {
  const r = valuationRange(player, state);
  return r.exact ? player?.value || 0 : r.hi;
}

/**
 * A loan (season-long at full wage unless `opts` say otherwise) as the market
 * shows it: the fee the parent club takes without haggling, through the same
 * scouting band as the value, and the weekly wage you would pay.
 */
export function marketLoanTerms(player, state, opts = {}) {
  const r = valuationRange(player, state);
  const ask = loanAsk(player, state, opts);
  const ratio = (player?.value || 0) > 0 ? ask.safeFee / player.value : 0;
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
export function sortMarket(players, sortBy, state) {
  const ovr = new Map();
  const val = new Map();
  const o = (p) => (ovr.has(p.id) ? ovr.get(p.id) : ovr.set(p.id, ratingRange(p, state).mid).get(p.id));
  const v = (p) => (val.has(p.id) ? val.get(p.id) : val.set(p.id, valuationRange(p, state).mid).get(p.id));
  const byName = (a, b) => String(a.name).localeCompare(String(b.name));
  const list = [...players];
  if (sortBy === "value") list.sort((a, b) => v(a) - v(b) || o(b) - o(a) || byName(a, b));
  else if (sortBy === "age") list.sort((a, b) => a.age - b.age || o(b) - o(a) || byName(a, b));
  else list.sort((a, b) => o(b) - o(a) || v(a) - v(b) || byName(a, b));
  return list;
}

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
