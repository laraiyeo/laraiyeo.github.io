/**
 * tournamentMode.js — the career while a summer tournament is on
 * (utils/tournaments.js). Small and dependency-free so the tab bar, the week
 * flow and the screens can use it without pulling in the tournament engine.
 *
 *  • tournamentActive / tournamentPlaying — is the career in tournament mode?
 *  • tournamentView(state) — the state as the tournament side's screens see it:
 *    the tournament's teams and fixtures in place of the club's, the manager's
 *    nation (or club) as `playerTeam`. MatchDay, Squad, Tactics and the player
 *    screen run on it unchanged (components/tournament/TournamentScope.js).
 *  • scopeDispatch — what those screens dispatch, mapped onto tournament
 *    actions (a result, the lineup/tactics, the press conference); anything
 *    else that could touch the club career is dropped.
 *  • tournamentContinueAction — what the Continue button does.
 */

import { overlayTournamentStats } from "./intlStats";

export const TOURNAMENT_ACTIONS = {
  PICK: "TOURNAMENT_PICK", // { id } — the nation / club the manager leads
  UNPICK: "TOURNAMENT_UNPICK", // back to the picker
  START: "TOURNAMENT_START", // { squad: [22 items], rows: [database rows of the other sides] }
  RESULT: "TOURNAMENT_RESULT", // the match engine's result for the manager's match
  SIM: "TOURNAMENT_SIM", // { all?, force? } — play the round's other matches
  CLOSE: "TOURNAMENT_CLOSE", // back to the club
  PROXY: "TOURNAMENT_PROXY", // { action } — lineup / tactics / press conference of the tournament side
};
const ACTION_TYPES = new Set(Object.values(TOURNAMENT_ACTIONS));
export const isTournamentAction = (type) => ACTION_TYPES.has(type);

export const tournamentActive = (state) => !!state?.tournament && !!state.tournament.key;
/** Squads picked: the tournament side's screens are in use. */
export const tournamentPlaying = (state) => tournamentActive(state) && (state.tournament.phase === "play" || state.tournament.phase === "done");
export const isTournamentMatch = (state, id) => tournamentActive(state) && (state.tournament.matches || []).some((m) => m.id === id);

const viewCache = new WeakMap();
/** The state as the tournament side's screens see it (same object while the inputs are unchanged). */
export function tournamentView(state) {
  const T = state?.tournament;
  if (!T) return state;
  const hit = viewCache.get(T);
  if (hit && hit.base === state) return hit.view;
  const view = {
    ...state,
    tournamentView: true,
    // The club career underneath (screens that need the real world: a
    // player's club seasons, played out by worldSim on the club state)
    clubState: state,
    // Each player's current season reads as his tournament (squad, field
    // view, form, game log); his club seasons before stay as they are
    // (utils/intlStats.js)
    teams: overlayTournamentStats(T, state.currentSeason),
    matches: T.matches || [],
    playerTeam: T.userId,
    currentWeek: T.round || 1,
    league: [],
    euroTeams: [],
    euro: null,
    cup: null,
    playoff: null,
    loanedPlayers: [],
    // A neutral ground: no club stadium, pitch or crowd
    stadium: null,
    pitch: null,
    training: null,
    leagueData: { ...(state.leagueData || {}), leagueName: T.name, leagueShortName: T.short },
    dynamics: { ...(state.dynamics || {}), pressDone: null, pressBoost: 0, pressSummary: "", ...(T.dynamics || {}) },
  };
  viewCache.set(T, { base: state, view });
  return view;
}

// Actions the tournament side's screens may dispatch, and where they go
const PROXIED = new Set(["UPDATE_LINEUP", "UPDATE_TACTICS", "UPDATE_FORMATION", "PRESS_CONFERENCE"]);
// Harmless outside the career's squads (mail, settings)
const PASS = new Set(["MARK_MAIL_READ", "MARK_ALL_MAIL_READ", "SET_MAIL_SETTINGS"]);

/** dispatch for screens inside the tournament scope. */
export function scopeDispatch(dispatch) {
  return (action) => {
    if (!action || typeof action !== "object") return;
    if (action.type === "FINALIZE_MATCHDAY") return dispatch({ type: TOURNAMENT_ACTIONS.RESULT, payload: action.payload });
    if (PROXIED.has(action.type)) return dispatch({ type: TOURNAMENT_ACTIONS.PROXY, payload: { action } });
    if (isTournamentAction(action.type) || PASS.has(action.type)) return dispatch(action);
    // (early kick-offs, transfers, contracts… belong to the club career)
  };
}

/** Round name for the dock. */
function roundLabel(T) {
  const r = (T.rounds || []).find((x) => x.n === T.round);
  return r ? r.name : "";
}

/** The Continue button in tournament mode (null when not in it). */
export function tournamentContinueAction(state) {
  const T = state?.tournament;
  if (!tournamentActive(state)) return null;
  const title = `${T.short || T.name}${T.phase === "play" ? ` · ${roundLabel(T)}` : ""}`;
  const side = T.kind === "clubs" ? "club" : "nation";
  if (T.phase === "pick") return { type: "tournament", label: `Pick ${side === "club" ? "Club" : "Nation"}`, sub: `${T.name}: choose the ${side} you'll lead`, navigate: "Home", title };
  // (the Club World Cup: the club's whole squad goes, nothing to pick)
  if (T.phase === "squad" && T.kind === "clubs" && T.auto) return { type: "tournament", label: "Start Tournament", sub: `${T.name}: the whole squad travels`, navigate: "Home", title };
  if (T.phase === "squad") return { type: "tournament", label: "Pick Squad", sub: `${T.name}: name your 22`, navigate: "Home", title };
  if (T.phase === "done") {
    return {
      type: "tournament",
      label: "Back to Club",
      sub: `${T.result?.winner?.name || "The winners"} lift the trophy · Season ${state.currentSeason} awaits`,
      dispatch: { type: TOURNAMENT_ACTIONS.CLOSE },
      navigate: "Home",
      title,
    };
  }
  const mine = (m) => m.homeTeam === T.userId || m.awayTeam === T.userId;
  const m = (T.matches || []).find((x) => x.week === T.round && mine(x) && !x.played);
  const nameOf = (id) => (T.teams || []).find((t) => t.id === id)?.name || "Opponent";
  if (m) {
    const home = m.homeTeam === T.userId;
    return {
      type: "match",
      label: "Match Day",
      sub: `${home ? "vs" : "v"} ${nameOf(home ? m.awayTeam : m.homeTeam)} · ${m.round}${m.dateLabel ? ` · ${m.dateLabel}` : ""}`,
      matchId: m.id,
      tournament: true,
      title,
    };
  }
  const open = (T.matches || []).filter((x) => x.week === T.round && !x.played).length;
  return {
    type: "tournament",
    label: "Continue",
    sub: `${roundLabel(T)}: ${open} match${open === 1 ? "" : "es"} to play${T.userOut ? " (we're out)" : ""}`,
    dispatch: { type: TOURNAMENT_ACTIONS.SIM },
    title,
  };
}
