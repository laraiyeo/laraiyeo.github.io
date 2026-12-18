/**
 * clubScale.js — how big the club's world is.
 *
 * Local Hero's numbers are tiny (a pitchside board pays £2.50 a week); foot
 * manager runs from League One to the Premier League. Every new price in the
 * club systems is BASE × moneyScale(state), where BASE is a top-flight figure,
 * so "every pound matters" in the third tier and still adds up at the top.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const myTeam = (s) => s?.teams?.find((t) => t.id === s.playerTeam);
export const absWeek = (s) => (s?.currentSeason || 1) * 60 + (s?.currentWeek || 1);

/** Average weekly wage bill across the league (the game's yardstick for wealth). */
export function leagueWealth(teams) {
  const w = (t) => (t?.players || []).reduce((s, p) => s + (p.wage || 0), 0);
  return teams?.length ? teams.reduce((s, t) => s + w(t), 0) / teams.length : 500000;
}

/** 1.0 in a Premier League-sized league, ~0.5 in the Championship, ~0.2 in League One. */
export function moneyScale(state) {
  if (state?._moneyScale) return state._moneyScale;
  return clamp(Math.sqrt(leagueWealth(state?.teams) / 1_800_000), 0.12, 1.3);
}

/** 1 = top division of the country. */
export function leagueLevel(state) {
  const w = state?.world;
  const lv = w?.meta?.[w.userLeague]?.level;
  if (lv) return lv;
  return state?.selectedLeague?.league_level || state?.leagueLevel || 1;
}

/** Name of the league above (or null at the top / in a one-division country). */
export function leagueAbove(state) {
  const w = state?.world;
  if (!w?.meta) return null;
  const me = w.meta[w.userLeague];
  if (!me || me.level <= 1) return null;
  const up = Object.values(w.meta).find((m) => m.country === me.country && m.level === me.level - 1);
  return up || null;
}

/**
 * The division whose ground grading a new career's ground is built to: a real
 * club plays at a ground that meets its own league's grading and the one
 * above's (it could be promoted this season); a club the manager created
 * starts at its own level and has to build up.
 */
export function startGradeLevel(state) {
  const level = leagueLevel(state);
  if (myTeam(state)?.isCustom) return level;
  const above = leagueAbove(state);
  return above ? Math.max(1, Math.min(level, above.level)) : level;
}

export function currentLeagueMeta(state) {
  const w = state?.world;
  return w?.meta?.[w?.userLeague] || null;
}

/** Round a money amount to something that reads naturally at this scale. */
export function niceMoney(v) {
  const a = Math.abs(v);
  const step = a >= 1_000_000 ? 50_000 : a >= 100_000 ? 5_000 : a >= 10_000 ? 500 : 50;
  return Math.round(v / step) * step;
}

export const scaled = (state, base) => niceMoney(base * moneyScale(state));

/** Small deterministic hash → 0..1 for repeatable rolls. */
export function hash01(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

export const reputationLabel = (rep = 60) =>
  rep >= 90 ? "World famous" : rep >= 82 ? "Known across the continent" : rep >= 74 ? "Known across the country" : rep >= 66 ? "Well known in the league" : rep >= 58 ? "Known in the league" : "A local club";
