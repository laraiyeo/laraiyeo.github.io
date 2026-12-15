/**
 * marketFilters.js — the transfer market's range filters (OVR, price, age).
 *
 * The market only ever shows scouted bands, so the filters work on the same
 * numbers sortMarket orders by: the band midpoints (or the exact figure once
 * scouting is elite). They never leak a true rating or value.
 *
 * A range is [min, max]; null on either side means "no limit".
 * In Loan mode the price filter is the loan fee the card shows, kept apart
 * from the transfer-value range (they are worlds apart in size).
 */
import { ratingRange, valuationRange, marketLoanTerms } from "./scouting";

export const OVR_BOUNDS = [40, 99];
export const AGE_BOUNDS = [16, 40];

/** Price ladder: the slider steps through these, trimmed to the market's top price. */
const MONEY_LADDER = [
  0, 25_000, 50_000, 100_000, 250_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000,
  5_000_000, 7_500_000, 10_000_000, 15_000_000, 20_000_000, 30_000_000, 40_000_000, 50_000_000,
  75_000_000, 100_000_000, 150_000_000, 200_000_000, 300_000_000, 500_000_000,
];

export const EMPTY_RANGES = Object.freeze({ ovr: [null, null], age: [null, null], price: [null, null], loanFee: [null, null] });

export const priceKey = (mode) => (mode === "loan" ? "loanFee" : "price");
export const isOpenRange = (r) => !r || (r[0] == null && r[1] == null);

/** How many of the three range filters are set for this mode. */
export function activeRangeCount(ranges, mode = "buy") {
  const r = { ...EMPTY_RANGES, ...(ranges || {}) };
  return ["ovr", "age", priceKey(mode)].filter((k) => !isOpenRange(r[k])).length;
}

export const shownOvr = (p, state) => ratingRange(p, state).mid;
export function shownPrice(p, state) {
  const r = valuationRange(p, state);
  return r.exact ? p?.value || 0 : r.mid;
}
export function shownLoanFee(p, state) {
  const t = marketLoanTerms(p, state);
  return t.exact ? t.fee : (t.lo + t.hi) / 2;
}

const inRange = (v, r) => (r[0] == null || v >= r[0]) && (r[1] == null || v <= r[1]);

/** Keep the players whose scouted OVR / price / age sit inside the ranges. Order is kept. */
export function filterMarketByRanges(players, ranges, state, mode = "buy") {
  const r = { ...EMPTY_RANGES, ...(ranges || {}) };
  const pk = priceKey(mode);
  const checks = [];
  if (!isOpenRange(r.ovr)) checks.push((p) => inRange(shownOvr(p, state), r.ovr));
  if (!isOpenRange(r.age)) checks.push((p) => inRange(Number(p.age) || 0, r.age));
  if (!isOpenRange(r[pk])) {
    const price = pk === "loanFee" ? shownLoanFee : shownPrice;
    checks.push((p) => inRange(price(p, state), r[pk]));
  }
  if (!checks.length) return players;
  return (players || []).filter((p) => checks.every((c) => c(p)));
}

/** Whole-number steps between two bounds (OVR, age). */
export function intSteps([lo, hi]) {
  const out = [];
  for (let v = lo; v <= hi; v++) out.push(v);
  return out;
}

/** Money steps from 0 up to the first ladder rung at or above the dearest player shown. */
export function moneySteps(maxShown) {
  const top = Math.max(0, Number(maxShown) || 0);
  const i = MONEY_LADDER.findIndex((v) => v >= top);
  const end = i < 0 ? MONEY_LADDER.length : i + 1;
  return MONEY_LADDER.slice(0, Math.max(5, end));
}

/**
 * Slider position for a stored range: [loIndex, hiIndex] over `steps`.
 * null ends sit at the ends of the track; a value between steps snaps to the
 * nearest step that still contains it (down for the min, up for the max).
 */
export function rangeToIndices(range, steps) {
  const n = steps.length;
  const [lo, hi] = range || [null, null];
  let a = 0;
  let b = n - 1;
  if (lo != null) {
    a = 0;
    for (let i = 0; i < n; i++) if (steps[i] <= lo) a = i;
  }
  if (hi != null) {
    b = n - 1;
    for (let i = n - 1; i >= 0; i--) if (steps[i] >= hi) b = i;
  }
  if (a > b) a = b;
  return [a, b];
}

/** Stored range for a slider position: the track's ends mean "no limit". */
export function indicesToRange([a, b], steps) {
  const n = steps.length;
  return [a <= 0 ? null : steps[a], b >= n - 1 ? null : steps[b]];
}

/** "75–85", "75+", "≤ 23", "Any" — `fmt` formats one end. */
export function rangeLabel(range, fmt = (v) => String(v)) {
  const [lo, hi] = range || [null, null];
  if (lo == null && hi == null) return "Any";
  if (lo == null) return `Up to ${fmt(hi)}`;
  if (hi == null) return `${fmt(lo)}+`;
  if (lo === hi) return fmt(lo);
  return `${fmt(lo)} – ${fmt(hi)}`;
}
