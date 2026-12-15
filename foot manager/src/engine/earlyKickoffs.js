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
import { applyFixtureFitness } from "../utils/matchFitness";

export const SIM_EARLY_KICKOFFS = "SIM_EARLY_KICKOFFS";

const KICKOFF_SLOTS = [
  { h24: 10, m: 30 },
  { h24: 11, m: 0 },
  { h24: 11, m: 30 },
  { h24: 12, m: 0 },
  { h24: 12, m: 30 },
  { h24: 13, m: 0 },
  { h24: 13, m: 30 },
  { h24: 14, m: 0 },
  { h24: 14, m: 30 },
  { h24: 15, m: 0 },
];

/** Deterministic kick-off time for a fixture (from its id). */
export function getMatchKickoff(match) {
  const hash =
    typeof match.id === "number"
      ? match.id
      : String(match.id)
          .split("")
          .reduce((a, c) => a + c.charCodeAt(0), 0);
  const slot = KICKOFF_SLOTS[hash % KICKOFF_SLOTS.length];
  const ampm = slot.h24 >= 12 ? "PM" : "AM";
  const displayH = slot.h24 > 12 ? slot.h24 - 12 : slot.h24;
  const displayM = String(slot.m).padStart(2, "0");
  return { time: `${displayH}:${displayM}`, ampm, sortOrder: slot.h24 * 60 + slot.m };
}

const isMine = (m, me) => m.homeTeam === me || m.awayTeam === me;

/** The manager's next unplayed fixture this week, if any. */
function userFixture(state) {
  const me = state.playerTeam;
  return (state.matches || []).find((m) => m.week === state.currentWeek && !m.played && isMine(m, me)) || null;
}

/** Other fixtures of the week that kick off before the manager's and are still unplayed. */
export function earlyFixtures(state) {
  const mine = userFixture(state);
  if (!mine) return [];
  const ko = getMatchKickoff(mine).sortOrder;
  return (state.matches || []).filter(
    (m) => m.week === state.currentWeek && !m.played && !isMine(m, state.playerTeam) && getMatchKickoff(m).sortOrder < ko,
  );
}

const sortTable = (league) =>
  [...league].sort(
    (a, b) =>
      b.points - a.points ||
      b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) ||
      b.goalsFor - a.goalsFor,
  );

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
  const byId = new Map(simulated.map((m) => [m.id, m]));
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
