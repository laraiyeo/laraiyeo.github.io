/**
 * forfeit.js — a club that can't put a side out loses the match 3-0.
 *
 * At least MIN_PLAYERS (a starting eleven and two on the bench) must be fit
 * and free to play: not injured, not suspended, not out on loan. Short of
 * that the match isn't played: a 3-0 defeat, a league fine that grows with
 * every repeat in the season, board confidence and squad morale down
 * (engine/matchdayFinalizer.js applies it). Nobody gains an appearance and
 * there is no gate. A friendly is simply lost: no fine, no board.
 * Summer tournaments have their own squads and never forfeit.
 */

import { moneyScale, niceMoney } from "./clubScale";

export const MIN_PLAYERS = 13;
export const FORFEIT_GOALS = 3;
export const FORFEIT_TRUST = -8; // on top of what the defeat itself costs
export const FORFEIT_MORALE = -10; // every player of the squad
const FINE_BASE = 250_000; // top division; scaled to the league's money
const REPEAT = 0.5; // each earlier forfeit this season adds half again

const same = (a, b) => a != null && b != null && String(a) === String(b);

/** Can this player be picked today? */
export const isAvailable = (p) => !!p && !(p.injured > 0) && !(p.suspended > 0) && !p.loanedOut;
export const availablePlayers = (team) => (team?.players || []).filter(isAvailable);

const myTeam = (state) => (state?.teams || []).find((t) => same(t.id, state.playerTeam)) || null;
const isMine = (state, m) => same(m?.homeTeam, state?.playerTeam) || same(m?.awayTeam, state?.playerTeam);

/** Forfeits by the manager's club this season. */
export const forfeitsThisSeason = (state) =>
  (state?.matches || []).filter((m) => m.played && !m.isFriendly && same(m.forfeit, state.playerTeam) && (m.season ?? state.currentSeason) === state.currentSeason).length;

export const forfeitFine = (state) => niceMoney(FINE_BASE * moneyScale(state) * (1 + REPEAT * forfeitsThisSeason(state)));

/**
 * Where the squad stands for a match:
 * { due, close, available, short, injured, suspended, need, fine }
 * `close`: enough today, but one or two knocks away from a forfeit.
 */
export function forfeitCheck(state, match) {
  const team = myTeam(state);
  const none = { due: false, close: false, available: 0, short: 0, injured: 0, suspended: 0, need: MIN_PLAYERS, fine: 0 };
  if (!team || !match || match.played || match.isTournament || !isMine(state, match)) return none;
  const available = availablePlayers(team).length;
  const due = available < MIN_PLAYERS;
  return {
    due,
    close: !due && available <= MIN_PLAYERS + 2,
    available,
    short: Math.max(0, MIN_PLAYERS - available),
    injured: team.players.filter((p) => p.injured > 0).length,
    suspended: team.players.filter((p) => p.suspended > 0 && !(p.injured > 0)).length,
    need: MIN_PLAYERS,
    fine: match.isFriendly ? 0 : forfeitFine(state),
  };
}
export const forfeitDue = (state, match) => forfeitCheck(state, match).due;

/** The FINALIZE_MATCHDAY payload of a match the manager's club can't play. */
export function forfeitResult(state, match) {
  const home = same(match.homeTeam, state.playerTeam);
  return {
    matchId: match.id,
    forfeit: state.playerTeam,
    homeScore: home ? 0 : FORFEIT_GOALS,
    awayScore: home ? FORFEIT_GOALS : 0,
    events: [],
    commentary: [],
    momentum: [],
    fitness: {},
    sentOff: [],
    injured: [],
    matchStats: null,
    // Nobody played: empty, so nothing rebuilds an eleven for the match
    lineups: { [match.homeTeam]: { starters: [], subs: [] }, [match.awayTeam]: { starters: [], subs: [] } },
  };
}

/**
 * A second leg that a 3-0 leaves level on aggregate: the side that didn't
 * turn up can't go through on extra time or penalties.
 */
export function awardTie(match) {
  const fl = match.firstLeg;
  if (!match.isCup || !fl || fl[match.homeTeam] == null || fl[match.awayTeam] == null) return match;
  const h = fl[match.homeTeam] + match.homeScore;
  const a = fl[match.awayTeam] + match.awayScore;
  if (h !== a) return match;
  const homeOut = same(match.forfeit, match.homeTeam);
  return { ...match, shootout: { home: homeOut ? 0 : 3, away: homeOut ? 3 : 0, forfeit: true } };
}

/** Morale (and, for a competitive match, the fine) after a forfeit. `pay` books the fine. */
export function forfeitPenalties(state, match, pay) {
  const fine = match.isFriendly ? 0 : forfeitFine({ ...state, matches: (state.matches || []).filter((m) => m.id !== match.id) });
  let s = fine > 0 ? pay(state, -fine, "fine", `League fine: unable to field a team (${MIN_PLAYERS} fit players needed)`, { matchId: match.id }) : state;
  const drop = match.isFriendly ? Math.round(FORFEIT_MORALE / 3) : FORFEIT_MORALE;
  s = {
    ...s,
    teams: s.teams.map((t) =>
      same(t.id, state.playerTeam) ? { ...t, players: t.players.map((p) => ({ ...p, morale: Math.max(0, Math.min(100, (p.morale ?? 75) + drop)) })) } : t,
    ),
  };
  return { state: s, fine, morale: drop };
}
