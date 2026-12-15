/**
 * matchdayFinalizer.js
 *
 * Pure state transition applied when the manager's match finishes.
 * Replaces the old screen-level handler that fired hundreds of dispatches.
 *
 * In one pass it:
 *   1. records the live match (score, events, stats, lineups, commentary)
 *   2. simulates every other unplayed fixture of the same week
 *   3. credits player stats + match ratings for all those matches
 *   4. updates the league table, fitness, suspensions and injuries
 *   5. adjusts board confidence, builds Team of the Week, sends inbox mail
 */

import { resolveShootout } from "../utils/cup";
import {
  simulateWeekMatches,
  processAIMatchStats,
  updateLeagueTable,
  generateTOTW,
} from "../utils/matchSimulation";
import { updatePlayerBadges } from "../utils/badgeSystem";
import { buildMatchReport } from "../utils/mailReport";

const INJURY_TYPES = [
  "Hamstring strain",
  "Ankle sprain",
  "Knee ligament damage",
  "Groin strain",
  "Calf strain",
  "Thigh strain",
  "Concussion",
  "Back spasm",
];

const sortTable = (league) =>
  [...league].sort(
    (a, b) =>
      b.points - a.points ||
      b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) ||
      b.goalsFor - a.goalsFor,
  );

const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/**
 * @param state     current game state
 * @param result    buildMatchResult() output from the live engine
 * @param helpers   { gameReducer, gameActions, calculateTrustChange }
 */
export function finalizeMatchday(state, result, helpers) {
  const { gameReducer, gameActions, calculateTrustChange } = helpers;
  const match = state.matches.find((m) => m.id === result.matchId);
  if (!match || match.played) return state;

  let finalMatch = {
    ...match,
    played: true,
    homeScore: result.homeScore,
    awayScore: result.awayScore,
    events: result.events,
    matchStats: result.matchStats,
    lineups: result.lineups,
    commentary: (result.commentary || []).slice(-120),
    momentum: result.momentum || [],
    playerEnergy: Object.fromEntries(
      Object.entries(result.fitness || {}).map(([k, v]) => [k, Math.round(v)]),
    ),
    liveSimulated: true,
  };
  if (finalMatch.isCup) finalMatch = resolveShootout(finalMatch, state.teams);

  let matches = state.matches.map((m) => (m.id === match.id ? finalMatch : m));

  // Every other fixture in this round
  const aiMatches = simulateWeekMatches(matches, state.teams, match.week, state.playerTeam);
  aiMatches.forEach((am) => {
    matches = matches.map((m) => (m.id === am.id ? am : m));
  });

  const newlyPlayed = [finalMatch, ...aiMatches];
  const { statActions, allRatings, updatedMatches } = processAIMatchStats(
    newlyPlayed,
    state.teams,
    state.currentSeason,
  );
  updatedMatches.forEach((um) => {
    matches = matches.map((m) => (m.id === um.id ? { ...m, events: um.events, matchStats: um.matchStats } : m));
  });

  let league = state.league;
  newlyPlayed.forEach((m) => {
    league = updateLeagueTable(league, m, state.teams);
  });
  league = sortTable(league);

  const posBefore =
    sortTable(state.league).findIndex((e) => e.teamId === state.playerTeam) + 1;
  const posAfter = league.findIndex((e) => e.teamId === state.playerTeam) + 1;

  let s = gameReducer(state, {
    type: gameActions.UPDATE_MATCHES_AND_LEAGUE,
    payload: { matches, league },
  });
  if (statActions.length) {
    s = gameReducer(s, { type: gameActions.BATCH_UPDATE_PLAYER_STATS, payload: statActions });
  }

  s = applyMatchFitness(s, newlyPlayed, helpers);
  const disc = applyDiscipline(s, newlyPlayed, state.playerTeam, helpers);
  s = disc.state;
  const mails = disc.mails;

  // ── Injuries (heal a week, then apply new ones) ──
  s = gameReducer(s, { type: gameActions.REDUCE_INJURIES, payload: {} });
  const newInjuries = (result.injured || []).map((inj) => {
    const roll = Math.random();
    const severity = roll < 0.55 ? "minor" : roll < 0.85 ? "moderate" : roll < 0.97 ? "serious" : "severe";
    const gamesOut =
      severity === "minor" ? 1 + Math.floor(Math.random() * 2)
      : severity === "moderate" ? 2 + Math.floor(Math.random() * 3)
      : severity === "serious" ? 5 + Math.floor(Math.random() * 6)
      : 10 + Math.floor(Math.random() * 10);
    return {
      ...inj,
      severity,
      gamesOut: Math.max(1, Math.round(gamesOut * (helpers.injuryDurationMult ?? 1))),
      type: INJURY_TYPES[Math.floor(Math.random() * INJURY_TYPES.length)],
    };
  });
  if (newInjuries.length) {
    s = {
      ...s,
      teams: s.teams.map((t) => ({
        ...t,
        players: t.players.map((p) => {
          const inj = newInjuries.find((i) => i.playerId === p.id);
          return inj
            ? { ...p, injured: inj.gamesOut, injuryType: inj.type, injurySeverity: inj.severity }
            : p;
        }),
      })),
    };
    newInjuries
      .filter((i) => i.teamId === state.playerTeam)
      .forEach((i) => {
        const p = s.teams.find((t) => t.id === i.teamId)?.players.find((x) => x.id === i.playerId);
        if (p)
          mails.push({
            subject: `Injury: ${p.name}`,
            body: `${p.name} suffered a ${i.type.toLowerCase()} (${i.severity}). The medical team expects him to miss ${i.gamesOut} match${i.gamesOut > 1 ? "es" : ""}.`,
            type: "injury",
          });
      });
  }
  // ── Board confidence ──
  const trustChange = calculateTrustChange(state.playerTeam, finalMatch, state.teams);
  if (trustChange) {
    s = gameReducer(s, {
      type: gameActions.UPDATE_TRUST,
      payload: { trust: (state.managerTrust ?? 65) + trustChange, change: trustChange },
    });
  }
  if (posBefore > 0 && posAfter > 0 && posBefore !== posAfter) {
    s = gameReducer(s, {
      type: gameActions.UPDATE_RANKING_CHANGE,
      payload: { previousRanking: posBefore, change: posBefore - posAfter },
    });
  }

  // ── Team of the Week ──
  const weekRatings = [...allRatings];
  matches
    .filter((m) => m.week === match.week && m.played && !newlyPlayed.some((n) => n.id === m.id))
    .forEach((m) =>
      (m.events || [])
        .filter((e) => e.type === "match_rating")
        .forEach((e) => {
          const team = s.teams.find((t) => t.id === e.teamId);
          const p = team?.players.find((x) => x.id === e.playerId);
          weekRatings.push({
            playerId: e.playerId,
            teamId: e.teamId,
            teamName: team?.name,
            position: p?.position || "MID",
            rating: e.rating,
            matchId: m.id,
            playerName: e.player,
          });
        }),
    );
  const totw = generateTOTW(weekRatings, match.week);
  if (totw) {
    s = gameReducer(s, { type: gameActions.SET_TOTW, payload: totw });
    const mine = totw.entries.filter((e) => e.teamId === state.playerTeam);
    if (mine.length)
      mails.push({
        subject: `Team of the Week — Week ${match.week}`,
        body: `${mine.map((e) => e.playerName).join(", ")} ${mine.length > 1 ? "have" : "has"} been named in the Team of the Week.`,
        type: "totw",
      });
  }

  // ── Badges for everyone who played this round ──
  const badgeRun = applyBadges(s, newlyPlayed);
  s = badgeRun.state;
  badgeRun.earned
    .filter((e) => e.teamId === state.playerTeam)
    .slice(0, 4)
    .forEach((e) =>
      mails.push({
        subject: `Badge earned: ${e.playerName}`,
        body: `${e.playerName} has earned the ${e.level[0].toUpperCase()}${e.level.slice(1)} ${e.badgeName} badge (+${e.boost} ${e.statBoost}).`,
        type: "totw",
      }),
    );

  // ── Match report mail ──
  const isHome = match.homeTeam === state.playerTeam;
  const myGoals = isHome ? result.homeScore : result.awayScore;
  const theirGoals = isHome ? result.awayScore : result.homeScore;
  const opp = state.teams.find((t) => t.id === (isHome ? match.awayTeam : match.homeTeam));
  const outcome = myGoals > theirGoals ? "Victory" : myGoals === theirGoals ? "Draw" : "Defeat";
  const scorers = result.events
    .filter((e) => e.type === "goal" && e.teamId === state.playerTeam)
    .map((e) => `${e.player} ${e.minute}${e.added ? `+${e.added}` : ""}'`)
    .join(", ");
  const so = finalMatch.shootout;
  const mySo = so && (isHome ? so.home : so.away);
  const theirSo = so && (isHome ? so.away : so.home);
  const cupOutcome = so ? (mySo > theirSo ? `Won ${mySo}-${theirSo} on penalties` : `Lost ${mySo}-${theirSo} on penalties`) : null;
  mails.unshift({
    subject: finalMatch.isCup
      ? `${finalMatch.competition}: ${cupOutcome || outcome} ${myGoals}-${theirGoals} vs ${opp?.name || "opponent"}`
      : `${outcome} ${myGoals}-${theirGoals} vs ${opp?.name || "opponent"}`,
    body: `${scorers ? `Scorers: ${scorers}. ` : ""}${trustChange > 0 ? "The board are pleased with the result." : trustChange < 0 ? "The board expected more." : ""}${
      finalMatch.isCup ? ` ${finalMatch.round} of the ${finalMatch.competition}.` : ` You are now ${ordinal(posAfter || 0)} in the table.`
    }`,
    type: "match",
    // Compact report for the mail sheet: score, top/bottom ratings, line averages, key stats
    matchId: match.id,
    report: buildMatchReport(matches.find((m) => m.id === match.id), state.playerTeam, s.teams),
  });

  const now = Date.now();
  s = {
    ...s,
    mailbox: [
      ...mails.map((m, i) => ({
        id: `mail_md_${match.id}_${i}_${now}`,
        read: false,
        week: state.currentWeek,
        season: state.currentSeason,
        timestamp: now + i,
        ...m,
      })),
      ...(s.mailbox || []),
    ].slice(0, 200),
    teams: s.teams.map((t) => {
      if (t.id !== state.playerTeam) return t;
      // Tactical familiarity grows with every match played in a shape
      const formation = t.savedLineup?.formation || t.formation || "4-4-2";
      const fam = { ...(t.tacticFamiliarity || {}) };
      Object.keys(fam).forEach((k) => {
        if (k !== formation) fam[k] = Math.max(30, fam[k] - 1);
      });
      fam[formation] = Math.min(100, (fam[formation] ?? 60) + 5);
      return { ...t, tacticFamiliarity: fam };
    }),
    lastMatchSummary: {
      matchId: match.id,
      opponent: opp?.name,
      myGoals,
      theirGoals,
      outcome,
      trustChange,
      posBefore,
      posAfter,
    },
  };

  return s;
}

const LEVEL_BOOST = { bronze: 1, silver: 2, gold: 3, diamond: 4 };

/** Re-check every badge for players of the teams that just played. */
export function applyBadges(s, playedMatches) {
  const touched = new Set();
  playedMatches.forEach((m) => {
    touched.add(m.homeTeam);
    touched.add(m.awayTeam);
  });
  const earned = [];
  const teams = s.teams.map((t) =>
    touched.has(t.id)
      ? {
          ...t,
          players: t.players.map((p) => {
            const clone = { ...p };
            try {
              updatePlayerBadges(clone).forEach((nb) =>
                earned.push({
                  teamId: t.id,
                  playerId: p.id,
                  playerName: p.name,
                  level: nb.level,
                  badgeName: nb.badge.name,
                  statBoost: nb.badge.statBoost,
                  boost: LEVEL_BOOST[nb.level] || 1,
                }),
              );
            } catch {
              // badge errors must never block a matchday
            }
            return clone;
          }),
        }
      : t,
  );
  return { state: { ...s, teams }, earned };
}

function applyMatchFitness(s, newlyPlayed, helpers) {
  const { gameReducer, gameActions } = helpers;
  const staminaBatch = [];
  newlyPlayed.forEach((m) => {
    [m.homeTeam, m.awayTeam].forEach((teamId) => {
      const team = s.teams.find((t) => t.id === teamId);
      if (!team) return;
      const played = new Set();
      const lu = m.lineups?.[teamId];
      if (lu) {
        lu.starters.forEach((id) => played.add(id));
        (lu.subs || []).forEach((sb) => played.add(sb.playerId));
      } else {
        team.players
          .filter((p) => !p.injured && !p.suspended)
          .sort((a, b) => b.overall - a.overall)
          .slice(0, 11)
          .forEach((p) => played.add(p.id));
      }
      const updates = {};
      team.players.forEach((p) => {
        const start = p.fitness ?? 100;
        if (played.has(p.id)) {
          const end = m.playerEnergy?.[p.id];
          updates[p.id] =
            end != null ? Math.round(start - (start - end) * 0.5) : Math.max(55, start - 14);
        } else {
          updates[p.id] = Math.min(100, start + 18);
        }
      });
      staminaBatch.push({ teamId, updates });
    });
  });
  s = gameReducer(s, { type: gameActions.BATCH_UPDATE_STAMINA, payload: staminaBatch });
  return s;
}

function applyDiscipline(s, newlyPlayed, playerTeam, helpers) {
  const { gameReducer, gameActions } = helpers;
  const mails = [];
  const reds = [];
  const yellows = [];
  newlyPlayed.forEach((m) =>
    (m.events || []).forEach((e) => {
      if (e.type === "red_card" && e.playerId) reds.push({ playerId: e.playerId, teamId: e.teamId });
      if (e.type === "yellow_card" && e.playerId) yellows.push({ playerId: e.playerId, teamId: e.teamId });
    }),
  );
  const redIds = new Set(reds.map((r) => r.playerId));
  s = gameReducer(s, { type: gameActions.REDUCE_SUSPENSIONS, payload: {} });
  yellows
    .filter((y) => !redIds.has(y.playerId))
    .forEach((y) => {
      s = gameReducer(s, {
        type: gameActions.ADD_SUSPENSION,
        payload: { playerId: y.playerId, games: 1, cardType: "yellow_card" },
      });
    });
  if (redIds.size) {
    s = {
      ...s,
      teams: s.teams.map((t) => ({
        ...t,
        players: t.players.map((p) =>
          redIds.has(p.id) ? { ...p, suspended: 2, suspensionAge: 1 } : p,
        ),
      })),
    };
    reds
      .filter((r) => r.teamId === playerTeam)
      .forEach((r) => {
        const p = s.teams.find((t) => t.id === r.teamId)?.players.find((x) => x.id === r.playerId);
        if (p)
          mails.push({
            subject: `Suspension: ${p.name}`,
            body: `${p.name} was sent off and will miss the next 2 matches.`,
            type: "suspension",
          });
      });
  }

  return { state: s, mails };
}

/**
 * Plays every outstanding fixture of the current week when the manager's club
 * has no match (bye week in an odd-sized league), so ADVANCE_WEEK never
 * leaves results behind.
 */
export function simulateRestOfWeek(state, helpers) {
  const { gameReducer, gameActions } = helpers;
  const week = state.currentWeek;
  const aiMatches = simulateWeekMatches(state.matches, state.teams, week);
  if (!aiMatches.length) return state;

  let matches = state.matches.map((m) => aiMatches.find((a) => a.id === m.id) || m);
  const { statActions, allRatings, updatedMatches } = processAIMatchStats(
    aiMatches,
    state.teams,
    state.currentSeason,
  );
  updatedMatches.forEach((um) => {
    matches = matches.map((m) => (m.id === um.id ? { ...m, events: um.events, matchStats: um.matchStats } : m));
  });
  let league = state.league;
  aiMatches.forEach((m) => {
    league = updateLeagueTable(league, m, state.teams);
  });
  league = sortTable(league);

  let s = gameReducer(state, {
    type: gameActions.UPDATE_MATCHES_AND_LEAGUE,
    payload: { matches, league },
  });
  if (statActions.length) {
    s = gameReducer(s, { type: gameActions.BATCH_UPDATE_PLAYER_STATS, payload: statActions });
  }
  s = applyMatchFitness(s, aiMatches, helpers);
  s = applyDiscipline(s, aiMatches, state.playerTeam, helpers).state;
  s = gameReducer(s, { type: gameActions.REDUCE_INJURIES, payload: {} });
  s = applyBadges(s, aiMatches).state;
  const totw = generateTOTW(allRatings, week);
  if (totw) s = gameReducer(s, { type: gameActions.SET_TOTW, payload: totw });
  return s;
}

