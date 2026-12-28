/**
 * leagueFormat.js — fixture lists of the leagues that don't simply play a
 * double round robin (leagueRules.js): three meetings and a split table
 * (Scotland), three meetings (South Korea), once each plus the rivals again
 * (MLS, Argentina). Four meetings (Ireland, Croatia) and a split after two
 * (Denmark, Austria, Finland) work the same way. Rounds are lists of [homeIdx, awayIdx] into the club list.
 */
import { doubleRoundRobin } from "./sim";

/** The rivals of each club index: equal groups; clubs without one fill the gaps in order. */
function groupIndexes(ids, groups) {
  const size = groups[0].length;
  if (ids.length % size) return null;
  const at = new Map(ids.map((id, i) => [String(id), i]));
  const out = groups.map((g) => g.map((id) => at.get(String(id))).filter((i) => i != null)).filter((g) => g.length);
  const used = new Set(out.flat());
  const rest = ids.map((_, i) => i).filter((i) => !used.has(i));
  for (const g of out) while (g.length < size && rest.length) g.push(rest.shift());
  while (rest.length) out.push(rest.splice(0, size));
  return out.every((g) => g.length === size) ? out : null;
}

/**
 * The season's rounds for a division, or null for a plain double round robin.
 * @returns {{ fx, rounds, splitAt }} fx: the rounds known now; rounds: how
 *   many the season has in all; splitAt: the round the table splits after
 */
export function seasonFormat(rules, ids) {
  const n = ids?.length || 0;
  if (!rules || n < 4 || n % 2) return null;
  const half = n - 1;
  if (rules.meetings) {
    const rr = doubleRoundRobin(n);
    const fx = Array.from({ length: rules.meetings * half }, (_, r) => rr[r % rr.length]);
    const split = rules.split === fx.length && n % 4 === 0;
    return { fx, rounds: fx.length + (split ? rules.splitRounds : 0), splitAt: split ? fx.length : null };
  }
  if (rules.once) {
    const base = doubleRoundRobin(n).slice(0, half);
    if (!rules.groups) return { fx: base, rounds: half, splitAt: null };
    const groups = groupIndexes(ids, rules.groups);
    if (!groups) return null;
    const homeFirst = new Set(base.flat().map(([h, a]) => `${h}|${a}`));
    const size = groups[0].length;
    const extra = [];
    for (let r = 0; r < size - 1; r++) {
      extra.push(
        groups.flatMap((g) =>
          (size === 2 ? [[0, 1]] : doubleRoundRobin(size)[r]).map(([x, y]) => {
            const [h, a] = [g[x], g[y]];
            // The return game: whoever was away the first time is at home
            return homeFirst.has(`${h}|${a}`) ? [a, h] : [h, a];
          }),
        ),
      );
    }
    // Rivalry rounds spread through the second half of the season
    const fx = [];
    const from = Math.floor(half * 0.45);
    const every = Math.max(1, Math.floor((half - from) / (extra.length + 1)));
    base.forEach((round, r) => {
      fx.push(round);
      if (r >= from && (r - from) % every === every - 1 && extra.length) fx.push(extra.shift());
    });
    fx.push(...extra);
    return { fx, rounds: fx.length, splitAt: null };
  }
  return null;
}

/**
 * The rounds after the split: each half of the table plays itself once, or
 * twice (`more` rounds are left: enough for home and away).
 * `order` are club indexes in table order, `homeCount(h, a)` how often h has
 * been at home to a so far (the pair's next game evens it out).
 */
export function splitRounds(order, homeCount, more = 0) {
  const k = order.length / 2;
  const halves = [order.slice(0, k), order.slice(k)];
  const rr = doubleRoundRobin(k).slice(0, k - 1);
  const homes = new Map();
  const once = rr.map((round) =>
    halves.flatMap((side) =>
      round.map(([x, y]) => {
        const [h, a] = [side[x], side[y]];
        const d = homeCount(h, a) - homeCount(a, h) || (homes.get(h) || 0) - (homes.get(a) || 0);
        const pair = d > 0 ? [a, h] : [h, a];
        homes.set(pair[0], (homes.get(pair[0]) || 0) + 1);
        return pair;
      }),
    ),
  );
  return more >= 2 * once.length ? [...once, ...once.map((round) => round.map(([h, a]) => [a, h]))] : once;
}
