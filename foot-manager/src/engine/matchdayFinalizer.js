/**
 * matchdayFinalizer.js
 *
 * Pure state transition applied when the manager's match finishes.
 * Replaces the old screen-level handler that fired hundreds of dispatches.
 *
 * In one pass it:
 *   1. records the live match (score, events, stats, lineups, commentary)
 *   2. simulates the other unplayed fixtures of the week that kick off before
 *      (or at the same time as) the manager's — a Friday-night game leaves the
 *      Saturday–Monday games unplayed; they are played when the week advances
 *      (simulateRestOfWeek) or before the manager's next match that week
 *   3. credits player stats + match ratings for all those matches
 *   4. updates the league table, fitness, suspensions and injuries
 *   5. adjusts board confidence and sends inbox mail; the Team of the Week is
 *      built once the whole round has been played (here or simulateRestOfWeek)
 *
 * A match the manager's club can't field a side for (utils/forfeit.js) comes
 * through here too: 3-0, nobody plays, a fine, the board and the squad unhappy.
 */

import { resolveShootout } from "../utils/cup";
import { sortStandings } from "../utils/standings";
import {
  simulateWeekMatches,
  processAIMatchStats,
  updateLeagueTable,
  generateTOTW,
} from "../utils/matchSimulation";
import { updatePlayerBadges, badgeDigestMail } from "../utils/badgeSystem";
import { buildMatchReport, totwData, playerSnap } from "../utils/mailReport";
import { goalMinuteText } from "./matchEvents";
import { applyFixtureFitness } from "../utils/matchFitness";
import { teamById } from "../utils/teamLookup";
import { matchOrder, byMatchOrder } from "../utils/schedule";
import { forfeitDue, forfeitResult, forfeitPenalties, awardTie, FORFEIT_TRUST, MIN_PLAYERS } from "../utils/forfeit";
import { formatMoney } from "../utils/clubSystems";
import { simEdge, scaleTrust } from "../utils/difficulty";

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

// One shared order with every table on screen (points, GD, GF, name, id).
const sortTable = (league) => sortStandings(league);
// "an ankle sprain", "a hamstring strain"
const aOrAn = (w) => `${/^[aeiou]/i.test(w) ? "an" : "a"} ${w}`;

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
    // The weather and light it was played in (utils/matchConditions.js)
    ...(result.conditions ? { conditions: result.conditions } : {}),
    playerEnergy: Object.fromEntries(
      Object.entries(result.fitness || {}).map(([k, v]) => [k, Math.round(v)]),
    ),
    liveSimulated: true,
    ...(result.heroRatings ? { heroRatings: result.heroRatings } : {}),
    ...(result.aet ? { aet: true } : {}),
    // The shootout the live view played (engine/shootout.js): resolveShootout keeps it
    ...(result.shootout ? { shootout: result.shootout } : {}),
    ...(result.forfeit != null ? { forfeit: result.forfeit, liveSimulated: false } : {}),
  };
  if (result.forfeit != null) finalMatch = awardTie(finalMatch);
  if (finalMatch.isCup) finalMatch = resolveShootout(finalMatch, state.teams);

  let matches = state.matches.map((m) => (m.id === match.id ? finalMatch : m));

  // The other fixtures of this week that have kicked off by now (date, then
  // kick-off; the same slot counts). Later ones stay unplayed until the
  // manager advances (simulateRestOfWeek) or plays his next match this week.
  const ko = matchOrder(match);
  // The other ties of a cup round are settled with the manager's, whenever they
  // kick off: the round's result and the next draw are in his inbox at full time
  const sameRound = (m) => match.isCup && m.isCup && !match.isFriendly && m.competition === match.competition && m.round === match.round;
  const due = matches.filter((m) => m.week === match.week && !m.played && m.id !== match.id && (matchOrder(m) <= ko || sameRound(m)));
  const aiMatches = simulateWeekMatches(due, state.teams, match.week, state.playerTeam);
  const simById = new Map(aiMatches.map((am) => [am.id, am]));
  if (simById.size) matches = matches.map((m) => simById.get(m.id) || m);

  const newlyPlayed = [finalMatch, ...aiMatches];
  // Early kick-offs played beforehand (earlyKickoffs.js) still owe their cards and badges
  const backlog = matches.filter((m) => m.week === match.week && m.played && m.pendingDiscipline && m.id !== match.id);
  const { statActions, updatedMatches } = processAIMatchStats(
    newlyPlayed.filter((m) => m.forfeit == null), // nobody played in a forfeited match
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

  // (before our first game there is no place to have moved from)
  const posBefore = !((state.league || []).find((e) => e.teamId === state.playerTeam)?.played > 0) ? 0 :
    sortTable(state.league).findIndex((e) => e.teamId === state.playerTeam) + 1;
  const posAfter = league.findIndex((e) => e.teamId === state.playerTeam) + 1;

  let s = gameReducer(state, {
    type: gameActions.UPDATE_MATCHES_AND_LEAGUE,
    payload: { matches, league },
  });
  if (statActions.length) {
    s = gameReducer(s, { type: gameActions.BATCH_UPDATE_PLAYER_STATS, payload: statActions });
  }

  s = applyMatchFitness(s, newlyPlayed.filter((m) => m.forfeit == null), helpers);
  const disc = applyDiscipline(s, [...newlyPlayed, ...backlog], state.playerTeam, helpers);
  s = clearBacklog(disc.state, backlog);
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
            body: `${p.name} suffered ${aOrAn(i.type.toLowerCase())} (${i.severity}). The medical team expects him to miss ${i.gamesOut} match${i.gamesOut > 1 ? "es" : ""}.`,
            type: "injury",
            playerId: p.id,
            data: { kind: "injury", playerId: p.id, player: playerSnap(p), injuryType: i.type, severity: i.severity, gamesOut: i.gamesOut, minute: i.minute ?? null },
          });
      });
  }
  // ── Board confidence ──
  // (a super cup is a curtain-raiser: half the weight of a competitive game)
  const rawTrust = scaleTrust(state, calculateTrustChange(state.playerTeam, finalMatch, state.teams, state));
  const forfeited = finalMatch.forfeit != null;
  const trustChange = (finalMatch.isSuperCup ? Math.round(rawTrust / 2) : rawTrust) + (forfeited ? FORFEIT_TRUST : 0);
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

  // ── Team of the Week, once the whole round has been played ──
  const round = roundTOTW(s, match.week, state.playerTeam, helpers);
  s = round.state;
  if (round.mail) mails.push(round.mail);

  // ── Badges for everyone who played this round ──
  const badgeRun = applyBadges(s, [...newlyPlayed, ...backlog]);
  s = badgeRun.state;
  // One mail for all of them (badgeSystem.js)
  const badgeMail = badgeDigestMail(badgeRun.earned.filter((e) => e.teamId === state.playerTeam));
  if (badgeMail) mails.push(badgeMail);

  // ── Match report mail ──
  const isHome = match.homeTeam === state.playerTeam;
  const myGoals = isHome ? result.homeScore : result.awayScore;
  const theirGoals = isHome ? result.awayScore : result.homeScore;
  // (a guest — European or lower-division cup opponent — may not be in state.teams)
  const opp = teamById(state, isHome ? match.awayTeam : match.homeTeam);
  const outcome = myGoals > theirGoals ? "Victory" : myGoals === theirGoals ? "Draw" : "Defeat";
  const scorers = result.events
    .filter((e) => e.type === "goal" && e.teamId === state.playerTeam)
    .map((e) => `${e.player} ${goalMinuteText(e)}`)
    .join(", ");
  const so = finalMatch.shootout;
  const mySo = so && (isHome ? so.home : so.away);
  const theirSo = so && (isHome ? so.away : so.home);
  const cupOutcome = so ? (mySo > theirSo ? `Won ${mySo}-${theirSo} on penalties` : `Lost ${mySo}-${theirSo} on penalties`) : null;
  let penalty = null;
  if (forfeited) {
    penalty = forfeitPenalties(s, finalMatch, require("../utils/clubReducer").pay);
    s = penalty.state;
  }
  if (forfeited)
    mails.unshift({
      subject: `Match forfeited: ${finalMatch.isCup ? `${finalMatch.competition} ` : ""}${myGoals}-${theirGoals} vs ${opp?.name || "opponent"}`,
      body: [
        `We couldn't name ${MIN_PLAYERS} fit players, so the match goes down as a ${theirGoals}-${myGoals} defeat without a ball being kicked.`,
        `The league has fined the club ${formatMoney(penalty.fine)}. Another forfeit this season costs more.`,
        `Board confidence ${trustChange}, squad morale ${penalty.morale}.${!finalMatch.isCup && posAfter > 0 ? ` You are now ${ordinal(posAfter)} in the table.` : ""}`,
        "Promote from the academy, sign free agents or bring players in on loan before the next game.",
      ].join("\n\n"),
      type: "board",
      matchId: match.id,
      link: { screen: "Academy" },
    });
  else
    mails.unshift({
    subject: finalMatch.isCup
      ? `${finalMatch.competition}: ${cupOutcome || outcome} ${myGoals}-${theirGoals} vs ${opp?.name || "opponent"}`
      : `${outcome} ${myGoals}-${theirGoals} vs ${opp?.name || "opponent"}`,
    body: `${scorers ? `Scorers: ${scorers}. ` : ""}${trustChange > 0 ? "The board are pleased with the result." : trustChange < 0 ? "The board expected more." : ""}${
      finalMatch.isCup ? ` ${finalMatch.round} of the ${finalMatch.competition}.` : posAfter > 0 ? ` You are now ${ordinal(posAfter)} in the table.` : ""
    }`,
    type: "match",
    // Compact report for the mail sheet: score, top/bottom ratings, line averages, key stats
    matchId: match.id,
    report: buildMatchReport(matches.find((m) => m.id === match.id), state.playerTeam, s.teams),
  });

  s = withMails(s, mails, `mail_md_${match.id}`);
  s = {
    ...s,
    teams: s.teams.map((t) => {
      if (t.id !== state.playerTeam || forfeited) return t;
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
      ...(forfeited ? { forfeit: true, fine: penalty.fine, morale: penalty.morale } : {}),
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
            let gained = 0;
            try {
              updatePlayerBadges(clone).forEach((nb) => {
                gained++;
                earned.push({
                  teamId: t.id,
                  playerId: p.id,
                  playerName: p.name,
                  level: nb.level,
                  badgeName: nb.badge.name,
                  statBoost: nb.badge.statBoost,
                  boost: LEVEL_BOOST[nb.level] || 1,
                });
              });
            } catch {
              // badge errors must never block a matchday
            }
            // Unchanged players keep their object (cheaper re-renders and saves)
            return gained || !p.badges ? clone : p;
          }),
        }
      : t,
  );
  return { state: { ...s, teams }, earned };
}

// Fitness: the full drain each player took is persisted (scaled by minutes
// played), unused players get nothing for free, and a club with another
// fixture later this week recovers only the midweek turnaround (matchFitness.js).
function applyMatchFitness(s, newlyPlayed) {
  return applyFixtureFitness(s, newlyPlayed);
}

const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const involves = (m, id) => sameId(m.homeTeam, id) || sameId(m.awayTeam, id);

/** Clear the "cards and badges still to process" flag (earlyKickoffs.js) on these matches. */
function clearBacklog(s, backlog) {
  if (!backlog?.length) return s;
  const ids = new Set(backlog.map((m) => m.id));
  return { ...s, matches: s.matches.map((m) => (ids.has(m.id) ? { ...m, pendingDiscipline: undefined } : m)) };
}

/** Every competitive fixture of `week` has been played (friendlies don't count). */
export function roundComplete(s, week) {
  const list = (s.matches || []).filter((m) => m.week === week && !m.isFriendly);
  return list.length > 0 && list.every((m) => m.played);
}

/**
 * Team of the Week from every played competitive match of `week` (their
 * match_rating events), once the whole round is in. Returns { state, mail }.
 */
export function roundTOTW(s, week, playerTeam, { gameReducer, gameActions }) {
  if (!roundComplete(s, week)) return { state: s, mail: null };
  const teamOf = new Map((s.teams || []).map((t) => [String(t.id), t]));
  const ratings = [];
  s.matches
    .filter((m) => m.week === week && m.played && !m.isFriendly)
    .forEach((m) =>
      (m.events || []).forEach((e) => {
        if (e.type !== "match_rating") return;
        const team = teamOf.get(String(e.teamId));
        const p = team?.players.find((x) => x.id === e.playerId);
        ratings.push({ playerId: e.playerId, teamId: e.teamId, teamName: team?.name, position: p?.position || "MID", rating: e.rating, matchId: m.id, playerName: e.player });
      }),
    );
  const totw = generateTOTW(ratings, week);
  if (!totw) return { state: s, mail: null };
  const next = gameReducer(s, { type: gameActions.SET_TOTW, payload: totw });
  const mine = totw.entries.filter((e) => sameId(e.teamId, playerTeam));
  const mail = mine.length
    ? {
        subject: `Team of the Week — Week ${week}`,
        body: `${mine.map((e) => e.playerName).join(", ")} ${mine.length > 1 ? "have" : "has"} been named in the Team of the Week.`,
        type: "totw",
        data: totwData(totw, next.matches, next),
      }
    : null;
  return { state: next, mail };
}

/** Prepend matchday mails; a rebuilt Team of the Week replaces that week's earlier mail. */
function withMails(s, mails, idBase) {
  if (!mails.length) return s;
  const now = Date.now();
  const totwSubjects = new Set(mails.filter((m) => m.type === "totw" && /^Team of the Week/.test(m.subject)).map((m) => m.subject));
  return {
    ...s,
    mailbox: [
      ...mails.map((m, i) => ({
        id: `${idBase}_${i}_${now}`,
        read: false,
        week: s.currentWeek,
        season: s.currentSeason,
        timestamp: now + i,
        ...m,
      })),
      ...(s.mailbox || []).filter((m) => !(totwSubjects.has(m.subject) && m.season === s.currentSeason)),
    ].slice(0, 200),
  };
}

/**
 * opts.tick (default true): move every suspension on a match first. The
 * games played after the manager's matchday this week don't — his
 * finalizeMatchday already did it for the week.
 */
function applyDiscipline(s, newlyPlayed, playerTeam, helpers, { tick = true } = {}) {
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
  if (tick) s = gameReducer(s, { type: gameActions.REDUCE_SUSPENSIONS, payload: {} });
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
            playerId: p.id,
            data: { kind: "suspension", playerId: p.id, player: playerSnap(p), games: 2, reason: "Red card" },
          });
      });
  }

  return { state: s, mails };
}

/**
 * Plays every outstanding fixture of the current week, so ADVANCE_WEEK never
 * leaves results behind: the games that kick off after the manager's match
 * (finalizeMatchday leaves them), or the whole round in a bye week. Builds
 * the Team of the Week once the round is complete.
 * opts.skipTeam: leave that club's fixtures alone (the Fixtures screen's
 * "simulate the rest" while the manager still has a game this week).
 */
export function simulateRestOfWeek(state, helpers, { skipTeam = null } = {}) {
  const { gameReducer, gameActions } = helpers;
  const week = state.currentWeek;
  const me = state.playerTeam;
  // The manager's own game is still open and he hasn't the players for it: forfeited, not simulated
  if (!skipTeam && helpers.calculateTrustChange) {
    const own = state.matches.filter((m) => m.week === week && !m.played && involves(m, me)).sort(byMatchOrder)[0];
    if (own && !own.isFriendly && forfeitDue(state, own)) return simulateRestOfWeek(finalizeMatchday(state, forfeitResult(state, own), helpers), helpers, { skipTeam });
  }
  const aiMatches = simulateWeekMatches(state.matches, state.teams, week, skipTeam, simEdge(state));
  if (!aiMatches.length) return state;
  // The manager's own matchday this week already moved the injury and
  // suspension clocks on (finalizeMatchday) — once a week, not twice
  const ticked = state.matches.some((m) => m.week === week && m.played && !m.isFriendly && involves(m, me));
  const simIds = new Map(aiMatches.map((a) => [a.id, a]));
  const backlog = state.matches.filter((m) => m.week === week && m.played && m.pendingDiscipline && !simIds.has(m.id));

  let matches = state.matches.map((m) => simIds.get(m.id) || m);
  const { statActions, updatedMatches } = processAIMatchStats(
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
  s = clearBacklog(applyDiscipline(s, [...aiMatches, ...backlog], me, helpers, { tick: !ticked }).state, backlog);
  if (!ticked) s = gameReducer(s, { type: gameActions.REDUCE_INJURIES, payload: {} });
  s = applyBadges(s, [...aiMatches, ...backlog]).state;
  // The table after the whole round: the ranking arrow counts from before the manager's match
  const pos0 = sortTable(state.league || []).findIndex((e) => sameId(e.teamId, me)) + 1;
  const pos1 = league.findIndex((e) => sameId(e.teamId, me)) + 1;
  if (pos0 > 0 && pos1 > 0 && pos0 !== pos1) {
    const prev = ticked && state.previousRanking > 0 ? state.previousRanking : pos0;
    s = gameReducer(s, { type: gameActions.UPDATE_RANKING_CHANGE, payload: { previousRanking: prev, change: prev - pos1 } });
  }
  const round = roundTOTW(s, week, me, helpers);
  s = round.state;
  if (round.mail) s = withMails(s, [round.mail], `mail_rw_${state.currentSeason}_${week}`);
  return s;
}

