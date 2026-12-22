/**
 * weekFlow.js
 *
 * Decides what the global "Continue" button does next — the heartbeat of a
 * Football Manager career: play the next fixture, advance the week, or
 * close out the season.
 */

import { scheduleOf, byMatchOrder, matchWhen } from "./schedule";
import { standingPosition } from "./standings";
import { TIER_BY_KEY } from "../data/worldLeagues";
import { tournamentContinueAction } from "./tournamentMode";

/**
 * Day of the week a fixture is played, as an offset from the week's
 * Saturday: -1 Friday, 0 Saturday, 1 Sunday, 2 Monday … 6 Friday (see
 * schedule.js — league Fri–Mon, Europe Tue/Wed, cup ties midweek).
 */
export const fixtureDay = (m) => scheduleOf(m).day;

export function getSeasonLength(state) {
  return (state.matches || []).reduce((mx, m) => (m.isCup ? mx : Math.max(mx, m.week || 0)), 0) || 38;
}

/**
 * The manager's fixture for a week. A week can hold a league match, a
 * friendly and a midweek tie: the unplayed one that kicks off first (date,
 * then kick-off time) is the one to play.
 */
export function getUserMatchForWeek(state, week = state.currentWeek) {
  const mine = (state.matches || []).filter(
    (m) =>
      m.week === week &&
      (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam),
  );
  // Unplayed games in calendar order (a friendly can sit between the two)
  const open = mine.filter((m) => !m.played).sort(byMatchOrder);
  return open[0] || mine.find((m) => !m.isCup) || mine[0];
}

export function getNextFixture(state) {
  return (state.matches || [])
    .filter(
      (m) =>
        !m.played &&
        (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam),
    )
    .sort((a, b) => (a.week || 0) - (b.week || 0) || byMatchOrder(a, b))[0];
}

/**
 * @returns {{ type: 'none'|'event'|'match'|'advance'|'season_end', label, sub?, matchId? }}
 */
export function getContinueAction(state) {
  if (!state?.playerTeam) return { type: "none", label: "" };
  if (state.sacked) return { type: "sacked", label: "Job Centre", sub: "Choose your next club" };
  // In the red at the season's end (insolvency.js): sell players or move on
  if (state.insolvency) return { type: "insolvency", label: "In the red", sub: "Sell players or move on to a new club" };
  if (state.pendingEvent) return { type: "event", label: "Decide", sub: "A club decision is waiting" };

  const mustRead = mustReadInfo(state);
  if (mustRead.count) {
    return {
      type: "mail",
      label: "Read Mail",
      sub: `${mustRead.count} message${mustRead.count === 1 ? "" : "s"} need${mustRead.count === 1 ? "s" : ""} a reply — ${mustRead.mail.subject}`,
      mailId: mustRead.mail.id,
    };
  }

  // A summer tournament comes before the club's new season (tournaments.js)
  const inTournament = tournamentContinueAction(state);
  if (inTournament) return inTournament;

  const seasonLength = getSeasonLength(state);
  const userMatch = getUserMatchForWeek(state);
  const teamName = (id) => state.teams.find((t) => t.id === id)?.name || state.world?.teams?.[id]?.name || "Opponent";

  if (userMatch && !userMatch.played) {
    const home = userMatch.homeTeam === state.playerTeam;
    return {
      type: "match",
      label: userMatch.isFriendly ? "Friendly" : userMatch.isCup ? "Cup Match" : "Match Day",
      sub: `${home ? "vs" : "@"} ${teamName(home ? userMatch.awayTeam : userMatch.homeTeam)} · ${userMatch.isFriendly ? "Club friendly" : userMatch.isCup ? `${userMatch.competition} ${userMatch.round}` : `Week ${state.currentWeek}`} · ${matchWhen(userMatch, state.currentSeason)}`,
      matchId: userMatch.id,
    };
  }

  const weekDone = (state.matches || [])
    .filter((m) => m.week === state.currentWeek)
    .every((m) => m.played);

  if (state.currentWeek >= seasonLength && weekDone) {
    return { type: "season_end", label: "End Season", sub: `Season ${state.currentSeason} complete` };
  }

  const next = getNextFixture(state);
  const nextHome = next && next.homeTeam === state.playerTeam;
  return {
    type: "advance",
    label: "Continue",
    sub: next
      ? `Next: ${nextHome ? "vs" : "@"} ${teamName(nextHome ? next.awayTeam : next.homeTeam)} · Week ${next.week} · ${matchWhen(next, state.currentSeason)}`
      : `Advance to week ${state.currentWeek + 1}`,
  };
}

/**
 * Mail the manager must respond to before the week can move on. A message
 * counts as outstanding while it is unread or has `requiresReply` with no
 * `answered` choice recorded.
 */
export function pendingReplies(state) {
  return (state?.mailbox || []).filter(
    (m) => m.requiresReply && !m.answered && m.season === state.currentSeason,
  );
}

export function mustReadInfo(state) {
  const list = pendingReplies(state);
  return { count: list.length, mail: list[0] || null };
}

/** This season's ground inspection failed for the division above (grading.js result). */
export const groundFailedThisSeason = (state) => state?.grading?.season === state?.currentSeason && state.grading.passedUp === false;

/** Expected finishing position from squad strength rank in the league. */
export function getBoardObjective(state) {
  const teams = state.teams || [];
  if (!teams.length || !state.playerTeam) return null;
  const strength = (t) => {
    const top = [...(t.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
    return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
  };
  const ranked = [...teams].sort((a, b) => strength(b) - strength(a));
  const rank = ranked.findIndex((t) => t.id === state.playerTeam) + 1;
  const n = teams.length;
  let target;
  let label;
  // Below the top flight the ambitions are promotion (top two up, 3rd–6th play off)
  const level = Number(state.leagueData?.level) || TIER_BY_KEY[state.world?.userLeague]?.level || 1;
  // The bottom division has no drop: the ask there is to stay out of the bottom three
  const SURVIVE = TIER_BY_KEY[state.world?.userLeague]?.lowest ? "Stay out of the bottom three" : "Avoid relegation";
  if (level > 1 && n >= 12) {
    if (rank <= 2) {
      target = 2;
      label = "Win automatic promotion";
    } else if (rank <= 6) {
      target = 6;
      label = "Reach the play-offs";
    } else if (rank <= Math.ceil(n * 0.6)) {
      target = Math.ceil(n / 2);
      label = "Finish in the top half";
    } else {
      target = n - 3;
      label = SURVIVE;
    }
  } else if (rank <= 2) {
    target = 1;
    label = "Win the league";
  } else if (rank <= 4) {
    target = 4;
    label = state.realNames === false ? "Qualify for the Champions Cup" : "Qualify for the Champions League";
  } else if (rank <= 7) {
    target = 7;
    label = "Qualify for Europe";
  } else if (rank <= Math.ceil(n * 0.6)) {
    target = Math.ceil(n * 0.6);
    label = "Finish in the top half";
  } else {
    target = n - 3;
    label = SURVIVE;
  }
  // A club founded for this career starts at the bottom: its first season's ask is survival
  const mine = teams.find((t) => t.id === state.playerTeam);
  if (mine?.isCustom && (state.currentSeason || 1) <= 1 && target < n - 3) {
    target = n - 3;
    label = SURVIVE;
  }
  const pos = standingPosition(state.league, state.playerTeam);
  const played = (state.league || []).find((e) => e.teamId === state.playerTeam)?.played || 0;
  // Promotion needs the ground too (grading.js): failed this season's inspection → can't go up
  const promotion = level > 1 && target <= 6;
  const groundBlocked = promotion && groundFailedThisSeason(state);
  let status = groundBlocked ? "failing" : "neutral";
  if (played > 0 && !groundBlocked) status = pos <= target ? "on_track" : pos <= target + 3 ? "behind" : "failing";
  return { target, label, rank, pos, status, promotion, groundBlocked };
}
