/**
 * weekFlow.js
 *
 * Decides what the global "Continue" button does next — the heartbeat of a
 * Football Manager career: play the next fixture, advance the week, or
 * close out the season.
 */

/**
 * Day of the week a fixture is played, as an offset from the weekend:
 * 0 Saturday (league) … 4 Wednesday (cup / Europe) … 6 Friday. Friendlies
 * carry their own `day`.
 */
export const fixtureDay = (m) => (m?.day != null ? m.day : m?.isCup ? 4 : 0);

export function getSeasonLength(state) {
  return (state.matches || []).reduce((mx, m) => (m.isCup ? mx : Math.max(mx, m.week || 0)), 0) || 38;
}

/**
 * The manager's fixture for a week. A week can hold a league match and a
 * midweek cup tie; the league game comes first, then the cup tie.
 */
export function getUserMatchForWeek(state, week = state.currentWeek) {
  const mine = (state.matches || []).filter(
    (m) =>
      m.week === week &&
      (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam),
  );
  // Unplayed games in calendar order (a friendly can sit between the two)
  const open = mine
    .filter((m) => !m.played)
    .sort((a, b) => fixtureDay(a) - fixtureDay(b) || (a.isCup ? 1 : 0) - (b.isCup ? 1 : 0));
  return open[0] || mine.find((m) => !m.isCup) || mine[0];
}

export function getNextFixture(state) {
  return (state.matches || [])
    .filter(
      (m) =>
        !m.played &&
        (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam),
    )
    .sort((a, b) => a.week - b.week || fixtureDay(a) - fixtureDay(b) || (a.isCup ? 1 : 0) - (b.isCup ? 1 : 0))[0];
}

/**
 * @returns {{ type: 'none'|'event'|'match'|'advance'|'season_end', label, sub?, matchId? }}
 */
export function getContinueAction(state) {
  if (!state?.playerTeam) return { type: "none", label: "" };
  if (state.sacked) return { type: "sacked", label: "Job Centre", sub: "You have been dismissed" };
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

  const seasonLength = getSeasonLength(state);
  const userMatch = getUserMatchForWeek(state);
  const teamName = (id) => state.teams.find((t) => t.id === id)?.name || state.world?.teams?.[id]?.name || "Opponent";

  if (userMatch && !userMatch.played) {
    const home = userMatch.homeTeam === state.playerTeam;
    return {
      type: "match",
      label: userMatch.isFriendly ? "Friendly" : userMatch.isCup ? "Cup Match" : "Match Day",
      sub: `${home ? "vs" : "@"} ${teamName(home ? userMatch.awayTeam : userMatch.homeTeam)} · ${userMatch.isFriendly ? "Club friendly" : userMatch.isCup ? `${userMatch.competition} ${userMatch.round}` : `Week ${state.currentWeek}`}`,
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
      ? `Next: ${nextHome ? "vs" : "@"} ${teamName(nextHome ? next.awayTeam : next.homeTeam)} · Week ${next.week}`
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

/** Expected finishing position from squad strength rank in the league. */export function getBoardObjective(state) {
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
  if (rank <= 2) {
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
    label = "Avoid relegation";
  }
  // A club founded for this career starts at the bottom: its first season's ask is survival
  const mine = teams.find((t) => t.id === state.playerTeam);
  if (mine?.isCustom && (state.currentSeason || 1) <= 1 && target < n - 3) {
    target = n - 3;
    label = "Avoid relegation";
  }
  const pos = (state.league || []).findIndex((e) => e.teamId === state.playerTeam) + 1;
  const played = (state.league || []).find((e) => e.teamId === state.playerTeam)?.played || 0;
  let status = "neutral";
  if (played > 0) status = pos <= target ? "on_track" : pos <= target + 3 ? "behind" : "failing";
  return { target, label, rank, pos, status };
}
