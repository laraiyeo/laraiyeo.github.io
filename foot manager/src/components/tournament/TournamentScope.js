/**
 * TournamentScope — the screens of a summer tournament (utils/tournaments.js).
 *
 *  • <TournamentScope> hands the screens inside it the tournament view of the
 *    career (utils/tournamentMode.tournamentView): the tournament's sides and
 *    fixtures, the manager's nation / club as playerTeam. Their dispatches go
 *    through scopeDispatch (a result → TOURNAMENT_RESULT, lineup / tactics /
 *    press conference → the tournament side; anything else is dropped).
 *  • withTournament(ClubScreen, TournamentScreen) — a tab that shows its
 *    tournament version while the career is in tournament mode.
 *  • withTournamentScope(Screen, { when }) — a screen (match day, tactics,
 *    squad, player) that runs on the tournament view when `when` says so.
 *
 * Wrappers are cached per screen so navigator components stay stable.
 */
import React, { useMemo } from "react";
import { useGame, GameScope } from "../../context/GameContext";
import { tournamentActive, tournamentPlaying, tournamentView, scopeDispatch, isTournamentMatch } from "../../utils/tournamentMode";
import TournamentHomeScreen from "../../screens/tournament/TournamentHomeScreen";
import TournamentFixturesScreen from "../../screens/tournament/TournamentFixturesScreen";
import TournamentTeamScreen from "../../screens/tournament/TournamentTeamScreen";
import TournamentWaiting, { TransfersClosed } from "../../screens/tournament/TournamentWaiting";

export function TournamentScope({ children }) {
  const game = useGame();
  const dispatch = game.dispatch;
  const scoped = useMemo(() => scopeDispatch(dispatch), [dispatch]);
  const value = useMemo(() => ({ ...game, state: tournamentView(game.state), dispatch: scoped }), [game, scoped]);
  return <GameScope value={value}>{children}</GameScope>;
}

const named = (C, name) => {
  C.displayName = name;
  return C;
};

const tabCache = new Map();
/** A tab: the club screen normally, `TournamentScreen` while a tournament is on. */
export function withTournament(ClubScreen, TournamentScreen, { when = tournamentActive } = {}) {
  const key = ClubScreen;
  if (tabCache.has(key)) return tabCache.get(key);
  const W = named(function TournamentTab(props) {
    const { state } = useGame();
    if (when(state)) return <TournamentScreen {...props} />;
    return <ClubScreen {...props} />;
  }, ClubScreen.displayName || ClubScreen.name || "Screen");
  tabCache.set(key, W);
  return W;
}

/** When a screen runs on the tournament view (from its route). */
export const SCOPE_RULES = {
  // The match day of a tournament fixture
  match: (state, route) => !!route?.params?.tournament || isTournamentMatch(state, route?.params?.matchId),
  // A tournament side's player
  player: (state, route) => {
    if (!tournamentPlaying(state)) return false;
    const teamId = route?.params?.team?.id;
    const pid = route?.params?.player?.id;
    const teams = state.tournament.teams || [];
    if (route?.params?.tournament) return true;
    if (teamId != null && teams.some((t) => t.id === teamId)) return true;
    // A player the club career doesn't have (a home-based international)
    return pid != null && !(state.teams || []).some((t) => (t.players || []).some((p) => p.id === pid)) && teams.some((t) => t.players.some((p) => p.id === pid));
  },
  // Squad / tactics: whenever the tournament side is picked
  playing: (state) => tournamentPlaying(state),
};

const scopeCache = new Map();
/** A screen that runs on the tournament view when `when(state, route)` holds. */
export function withTournamentScope(Screen, { when = SCOPE_RULES.playing, fallback = null } = {}) {
  const key = Screen;
  if (scopeCache.has(key)) return scopeCache.get(key);
  const Fallback = fallback;
  const W = named(function TournamentScoped(props) {
    const { state } = useGame();
    if (when(state, props.route)) {
      return (
        <TournamentScope>
          <Screen {...props} />
        </TournamentScope>
      );
    }
    // In tournament mode before the squad is picked: a placeholder in place of the club's screen
    if (Fallback && tournamentActive(state)) return <Fallback {...props} />;
    return <Screen {...props} />;
  }, Screen.displayName || Screen.name || "Screen");
  scopeCache.set(key, W);
  return W;
}

/**
 * The app's screens → their tournament-aware versions (App.js wraps every
 * routed screen through this map). `club`: { Home, Squad, Fixtures, Transfers,
 * Club, Tactics, Player, MatchDetail, MatchDay } — the club career's screens.
 */
export function tournamentScreens(club) {
  const pairs = [
    [club.Home, withTournament(club.Home, TournamentHomeScreen)],
    [club.Squad, withTournamentScope(club.Squad, { fallback: TournamentWaiting })],
    [club.Fixtures, withTournament(club.Fixtures, TournamentFixturesScreen)],
    [club.Transfers, withTournament(club.Transfers, TransfersClosed)],
    [club.Club, withTournament(club.Club, TournamentTeamScreen)],
    [club.Tactics, withTournamentScope(club.Tactics)],
    [club.Player, withTournamentScope(club.Player, { when: SCOPE_RULES.player })],
    [club.MatchDetail, withTournamentScope(club.MatchDetail, { when: SCOPE_RULES.match })],
    [club.MatchDay, withTournamentScope(club.MatchDay, { when: SCOPE_RULES.match })],
  ];
  return new Map(pairs.filter(([k]) => k));
}
