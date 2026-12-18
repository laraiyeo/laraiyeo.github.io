/**
 * earlyKickoffs.js
 *
 * Fixtures of the current week that kick off before the manager's match are
 * already over by the time he plays. This used to run inside the Fixtures
 * tab as a layout effect: every time the tab was opened it simulated the
 * whole round synchronously before the first paint and fired four separate
 * dispatches (each re-rendering the app) — the delay when switching to
 * Fixtures. Now it is one pure state transition, dispatched once the tab
 * transition has finished, that simulates only the fixtures it needs.
 */
import { simulateWeekMatches, processAIMatchStats, updateLeagueTable } from "../utils/matchSimulation";
import { sortStandings } from "../utils/standings";
import { applyFixtureFitness } from "../utils/matchFitness";
import { scheduleOf, kickoff12, kickoffText, matchOrder, byMatchOrder } from "../utils/schedule";

export const SIM_EARLY_KICKOFFS = "SIM_EARLY_KICKOFFS";

/**
 * Kick-off of a fixture (stored on the match, see utils/schedule.js):
 * { time: "3:00", ampm: "PM", label: "15:00", day, kickoff, sortOrder } —
 * sortOrder orders the fixtures of one week by day, then time.
 */
export function getMatchKickoff(match) {
  const { day, kickoff } = scheduleOf(match);
  const { time, ampm } = kickoff12(kickoff);
  return { time, ampm, label: kickoffText(kickoff), day, kickoff, sortOrder: (day + 1) * 1440 + kickoff };
}

const isMine = (m, me) => String(m.homeTeam) === String(me) || String(m.awayTeam) === String(me);

/** The manager's next unplayed fixture this week (the one that kicks off first), if any. */
export function userFixture(state) {
  const me = state.playerTeam;
  return (state.matches || []).filter((m) => m.week === state.currentWeek && !m.played && isMine(m, me)).sort(byMatchOrder)[0] || null;
}

/** Other fixtures of the week that kick off (date, then time) before the manager's and are still unplayed. */
export function earlyFixtures(state) {
  const mine = userFixture(state);
  if (!mine) return [];
  const ko = matchOrder(mine);
  return (state.matches || []).filter(
    (m) => m.week === state.currentWeek && !m.played && !isMine(m, state.playerTeam) && matchOrder(m) < ko,
  );
}

// One shared order with every table on screen (points, GD, GF, name, id).
const sortTable = (league) => sortStandings(league);

/**
 * Play the early fixtures: results, league table, player stats + match
 * ratings, fitness. Returns the same state object when there is nothing to do.
 * helpers: { gameReducer, gameActions }
 */
export function simEarlyKickoffs(state, { gameReducer, gameActions }) {
  if (!state?.playerTeam || !Array.isArray(state.matches)) return state;
  const early = earlyFixtures(state);
  if (!early.length) return state;
  const simulated = simulateWeekMatches(early, state.teams, state.currentWeek, state.playerTeam);
  if (!simulated.length) return state;

  const { statActions, updatedMatches } = processAIMatchStats(simulated, state.teams, state.currentSeason);
  // Cards (suspensions) and badges are settled with the manager's matchday
  // (matchdayFinalizer: the week's suspension clock moves once, there)
  const byId = new Map(simulated.map((m) => [m.id, { ...m, pendingDiscipline: true }]));
  (updatedMatches || []).forEach((um) => {
    const m = byId.get(um.id);
    if (m) byId.set(um.id, { ...m, events: um.events, matchStats: um.matchStats });
  });
  const matches = state.matches.map((m) => byId.get(m.id) || m);

  let league = state.league || [];
  simulated.forEach((m) => {
    league = updateLeagueTable(league, m, state.teams);
  });
  league = sortTable(league);

  let s = gameReducer(state, { type: gameActions.UPDATE_MATCHES_AND_LEAGUE, payload: { matches, league } });
  if (statActions.length) s = gameReducer(s, { type: gameActions.BATCH_UPDATE_PLAYER_STATS, payload: statActions });
  // Those clubs' legs pay for it too (utils/matchFitness.js)
  s = applyFixtureFitness(s, [...byId.values()]);
  return s;
}

export const SIM_REST_OF_WEEK = "SIM_REST_OF_WEEK";
