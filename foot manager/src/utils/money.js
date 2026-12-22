/**
 * money.js — the club's balance in one place: the red it turns when the club
 * is overdrawn, and the "you can't afford that" rule every choice that costs
 * money follows (club-event pop-ups, letters and other mail with a reply).
 *
 * Kept free of React Native so the reducers can use it too.
 */

/** The colour of money the club doesn't have (theme.colors.error). */
export const NEGATIVE_FUNDS = "#FF5C7A";

/** The manager's club balance. */
export const myBalance = (state) => (state?.teams || []).find((t) => t.id === state?.playerTeam)?.budget || 0;

export const inTheRed = (amount) => (Number(amount) || 0) < 0;

/** A balance's text colour: red when overdrawn, `base` (or nothing) otherwise. */
export const fundsColor = (amount, base) => (inTheRed(amount) ? NEGATIVE_FUNDS : base);

/** A style for a balance: red when overdrawn, null otherwise (drops into a style array). */
export const fundsStyle = (amount) => (inTheRed(amount) ? { color: NEGATIVE_FUNDS } : null);

/**
 * Why the club can't pay `cost` right now (null when it can). Nothing that
 * costs money while the account is overdrawn, and nothing that costs more
 * than the bank holds.
 */
export function costBlock(state, cost) {
  if (!(cost > 0)) return null;
  const bal = myBalance(state);
  if (bal < 0) return "The club is in the red: nothing that costs money until the balance is back above zero";
  if (cost > bal) return "Not enough in the bank";
  return null;
}

/**
 * Why each of a set of choices can't be picked (null where it can), given a
 * cost for each. A question must always keep an answer: when every choice
 * costs more than the club can pay, the cheapest stay open.
 */
export function choiceBlocks(state, choices, costOf) {
  const list = choices || [];
  const costs = list.map((c) => Math.max(0, Number(costOf(c)) || 0));
  const blocks = costs.map((c) => costBlock(state, c));
  if (list.length && blocks.every(Boolean)) {
    const least = Math.min(...costs);
    return blocks.map((b, i) => (costs[i] === least ? null : b));
  }
  return blocks;
}

/**
 * The top flight's season-end merit payment if the table stayed as it is:
 * { position, of, amount, perPlace } or null outside a top flight
 * (clubSystems.seasonMeritPayment, paid in ADVANCE_SEASON).
 */
export function projectedMerit(state) {
  if ((state?.leagueData?.level || 1) !== 1 || !state?.playerTeam || !(state.league || []).length) return null;
  const { seasonMeritPayment } = require("./clubSystems");
  const { sortStandings } = require("./standings");
  const { getSeasonLength } = require("./weekFlow");
  const table = sortStandings(state.league);
  const position = table.findIndex((e) => e.teamId === state.playerTeam) + 1;
  if (!position) return null;
  const rivals = (state.teams || []).filter((t) => !t.guest && t.id !== state.playerTeam && table.some((e) => e.teamId === t.id));
  const money = rivals.length ? rivals.reduce((s, t) => s + (t.players || []).reduce((a, p) => a + (p.wage || 0), 0), 0) / rivals.length : 0;
  const m = seasonMeritPayment(money, position, table.length, getSeasonLength(state));
  return { position, of: table.length, ...m };
}
