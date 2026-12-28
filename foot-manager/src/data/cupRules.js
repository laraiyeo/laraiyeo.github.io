/**
 * cupRules.js — how each country's cups are played (2027-28; where a change
 * isn't decided yet, the 2026-27 format), fitted to the clubs the game has.
 *
 *   limit      only this many clubs enter (the best divisions first)
 *   entry      { at, who }: these clubs come in at the round of `at`, the rest
 *              play for the places next to them. who: "euro" (clubs in Europe),
 *              "superCup" (this season's super cup clubs), { levels: 2 } (the
 *              top two divisions), { top: 8 } (the best eight)
 *   names      { size: name } for rounds that aren't "Round of N"
 *   legs       { size: 2 }: rounds over two legs
 *   lowerHome  a club this many divisions lower is at home whatever the draw
 *   neutral    rounds from this size on are on neutral ground (2 = the final)
 *   extra      extra time in the rounds of this many clubs or fewer (2 = only
 *              the final, ALL = every round); in a two-leg round after the
 *              second leg. Without it a level tie goes straight to penalties
 *   window     first and last round, as fractions of the season
 */
const ALL = 999;
const FA_NAMES = { 64: "Third Round", 32: "Fourth Round", 16: "Fifth Round" };

export const CUP_RULES = {
  England: { names: FA_NAMES, early: ["First Round", "Second Round"], entry: { at: 64, who: { levels: 2 } }, neutral: 4, extra: ALL, window: [0.3, 0.95] },
  Spain: { entry: { at: 32, who: "superCup" }, legs: { 4: 2 }, lowerHome: 1, neutral: 2, extra: ALL },
  Germany: { lowerHome: 1, lowerHomeFrom: 3, neutral: 2, extra: ALL },
  France: { lowerHome: 2, neutral: 2, extra: 2, window: [0.3, 0.95] },
  Italy: { limit: 44, entry: { at: 16, who: { top: 8 } }, legs: { 4: 2 }, neutral: 2, extra: 4, window: [0.03, 0.95] },
  Netherlands: { entry: { at: 32, who: "euro" }, neutral: 2, extra: ALL },
  Portugal: { lowerHome: 1, neutral: 2, extra: ALL },
  Belgium: { legs: { 4: 2 }, neutral: 2, extra: ALL },
  Turkey: { legs: { 4: 2 }, neutral: 2, extra: ALL },
  Scotland: { neutral: 4, extra: ALL, window: [0.4, 0.95] },
  USA: { extra: ALL },
  Brazil: { legs: { 32: 2, 16: 2, 8: 2, 4: 2 }, neutral: 2 },
  Argentina: { neutral: 128 },
  Japan: { neutral: 2, extra: ALL },
  "Saudi Arabia": { limit: 32, neutral: 2, extra: ALL },
  "South Korea": { neutral: 2, extra: ALL },
  // The countries with one league in the game: a plain knock-out of its clubs
  ...Object.fromEntries(
    ["Czechia", "Denmark", "Norway", "Austria", "Switzerland", "Poland", "Sweden", "Croatia", "Ukraine", "Cyprus", "Hungary", "Azerbaijan", "Finland", "Ireland", "Mexico", "China", "Australia", "UAE", "India"].map((c) => [c, { neutral: 2, extra: ALL }]),
  ),
  Greece: { legs: { 4: 2 }, neutral: 2, extra: ALL },
  Romania: { neutral: 2, extra: ALL },
  Chile: { legs: { 8: 2, 4: 2 }, neutral: 2 },
  Colombia: { legs: { 16: 2, 8: 2, 4: 2, 2: 2 } },
  Uruguay: { neutral: 2 }, Paraguay: { neutral: 2 }, Ecuador: { neutral: 2 }, Venezuela: { neutral: 2 },
  Peru: { legs: { 4: 2 }, neutral: 2 },
  Bolivia: { legs: { 8: 2, 4: 2, 2: 2 } },
};

/** The second cup of the countries that have one. */
export const LEAGUE_CUP_RULES = {
  England: { name: "EFL Cup", names: { 32: "Third Round", 16: "Fourth Round" }, early: ["First Round", "Second Round"], entry: { at: 32, who: "euro" }, legs: { 4: 2 }, neutral: 2, extra: 4, window: [0.03, 0.74], euro: "UECL" },
  // (a group stage in July in reality)
  Scotland: { name: "Scottish League Cup", neutral: 4, extra: ALL, window: [0.03, 0.45] },
  Portugal: { name: "Taça da Liga", limit: 8, neutral: 4, window: [0.25, 0.55] },
  Japan: { name: "J.League Cup", legs: { 8: 2, 4: 2 }, neutral: 2, extra: ALL, window: [0.05, 0.62] },
};

export function cupRoundName(teamsInRound) {
  if (teamsInRound <= 2) return "Final";
  if (teamsInRound <= 4) return "Semi-finals";
  if (teamsInRound <= 8) return "Quarter-finals";
  return `Round of ${teamsInRound}`;
}

const powerUp = (n) => {
  let s = 1;
  while (s < n) s *= 2;
  return s;
};

/**
 * The shape of a cup for these clubs.
 * @param rule   a CUP_RULES entry (or undefined: a plain knock-out)
 * @param clubs  [{ id, level, rating }]
 * @param groups { euro: Set, superCup: Set } of ids for `entry.who`
 * @returns {{ clubs, rounds: [{ name, size, legs, neutral, extra }], first, byes, late: { at, ids }|null }}
 *   first: who plays in round one; byes: the others already in round two;
 *   late: who waits until round `at`
 */
export function planCup(rule = {}, clubs, groups = {}) {
  let ranked = [...clubs].sort((a, b) => a.level - b.level || b.rating - a.rating);
  if (rule.limit) ranked = ranked.slice(0, rule.limit);
  let late = null;
  let spared = null; // too few others for that: these clubs have a bye in round one instead
  const { entry } = rule;
  if (entry) {
    const who = entry.who;
    const set = typeof who === "string" ? groups[who] || new Set() : null;
    const ids = (who.top ? ranked.slice(0, who.top) : who.levels ? ranked.filter((c) => c.level <= who.levels) : ranked.filter((c) => set.has(String(c.id)))).map((c) => c.id);
    const pool = ranked.length - ids.length;
    const need = 2 * (entry.at - ids.length);
    if (ids.length && ids.length < entry.at && pool >= need) late = { ids, need };
    else if (ids.length) spared = new Set(ids);
  }
  const waiting = new Set(late ? late.ids : []);
  let pool = ranked.filter((c) => !waiting.has(c.id));
  if (spared) pool = [...pool.filter((c) => spared.has(c.id)), ...pool.filter((c) => !spared.has(c.id))];
  // Down to a bracket that halves every round: `target` clubs play the second round
  let size = late ? late.need : powerUp(pool.length);
  if (late) while (size * 2 <= pool.length) size *= 2;
  const target = pool.length === size ? size : late ? size : size / 2;
  const ties = pool.length === target ? target / 2 : pool.length - target;
  const early = [];
  if (pool.length !== target) early.push({ size: pool.length });
  const byes = pool.slice(0, pool.length - ties * 2).map((c) => c.id);
  const first = pool.slice(pool.length - ties * 2).map((c) => c.id);
  const sizes = [];
  if (late) {
    for (let s = target; s >= late.need; s /= 2) early.push({ size: s });
    for (let s = entry.at; s >= 2; s /= 2) sizes.push(s);
  } else for (let s = target; s >= 2; s /= 2) sizes.push(s);
  const nameOf = (s) => rule.names?.[s] || cupRoundName(s);
  // Rounds before the big names come in: "First Round", "Second Round"…
  const EARLY = rule.early || ["First Round", "Second Round", "Third Round", "Fourth Round"];
  const rounds = [
    ...early.map((r, i) => ({ name: EARLY[i], size: r.size, legs: 1, neutral: (rule.neutral || 0) >= 128, extra: rule.extra === ALL })),
    ...sizes.map((s) => ({ name: nameOf(s), size: s, legs: rule.legs?.[s] || 1, neutral: s <= (rule.neutral || 0), extra: s <= (rule.extra || 0) })),
  ];
  return { clubs: ranked, rounds, first, byes, late: late ? { at: early.length, ids: late.ids } : null };
}

/** Which of two clubs is at home: the draw's first, unless the lower-division club always is. */
export function cupHome(rule, a, b, levelOf) {
  const gap = rule?.lowerHome;
  if (!gap) return [a, b];
  const [la, lb] = [levelOf(a), levelOf(b)];
  if (lb - la >= gap && lb >= (rule.lowerHomeFrom || 0)) return [b, a];
  return [a, b];
}
