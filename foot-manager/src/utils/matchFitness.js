/**
 * matchFitness.js — persists what a round of fixtures took out of the legs.
 *
 * For every club that just played:
 *   • participants keep the condition they finished on — live matches use the
 *     engine's final value, instant sims drain by minutes played, stamina,
 *     age and the club's tactics (fitness.js);
 *   • each participant's accumulated load (fatigue) grows with that drain;
 *   • nobody who sat out gets free recovery here — recovery is time-based;
 *   • a club with another fixture later the same week (cup / Europe) gets
 *     only the short midweek turnaround, so congested weeks really cost.
 *
 * The rest of the week's recovery happens on ADVANCE_WEEK (training.js).
 */

import { selectStartingEleven, getFormationPositions } from "./matchSimulation";
import { teamTactics } from "./tactics";
import { getFacilityLevel } from "./clubSystems";
import { recoveryRooms } from "./groundBuilder";
import {
  FITNESS_FLOOR,
  MAX_FATIGUE,
  matchDrain,
  matchLoad,
  tacticalDrainMult,
  recoverPlayer,
  recoveryOptions,
  midweekGap,
} from "./fitness";
import { staffRating } from "./staffRelativity";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const involves = (m, id) => m.homeTeam === id || m.awayTeam === id;

/** Recovery settings for a club: the manager's training and staff, else a normal week. */
export function clubRecoveryOptions(state, teamId) {
  if (teamId !== state?.playerTeam) return recoveryOptions();
  return recoveryOptions({
    intensity: state.training?.intensity,
    focus: state.training?.focus,
    fitnessCoachRating: staffRating(state, "fitnessCoach"),
    medicalLevel: getFacilityLevel(state.facilities, "medicalCentre"),
    rooms: recoveryRooms(state.ground),
  });
}

/**
 * Minutes each player of `team` was on the pitch in match `m`.
 * Uses the recorded lineup (live matches) or rebuilds the instant sim's XI.
 * @returns Map(playerId → minutes)
 */
export function minutesPlayed(m, team, pickFrom = team.players) {
  const out = new Map();
  if (m.forfeit != null) return out; // never kicked off
  const lu = m.lineups?.[team.id];
  const evs = (m.events || []).filter((e) => (e.teamId ?? e.team) === team.id);
  const offAt = {};
  const full = m.aet ? 120 : 90;
  evs.forEach((e) => {
    if (e.type === "substitution" && e.playerOutId) offAt[e.playerOutId] = e.minute ?? 90;
    if (e.type === "red_card" && e.playerId) offAt[e.playerId] = Math.min(offAt[e.playerId] ?? 999, e.minute ?? 90);
  });
  let starters;
  let subs;
  if (lu?.starters?.length) {
    starters = lu.starters;
    subs = (lu.subs || []).map((sb) => ({ id: sb.playerId, minute: sb.minute }));
  } else {
    starters = selectStartingEleven(pickFrom, getFormationPositions(team.formation || "4-4-2")).map((p) => p.id);
    subs = evs.filter((e) => e.type === "substitution" && e.playerInId).map((e) => ({ id: e.playerInId, minute: e.minute }));
  }
  starters.forEach((id) => out.set(id, clamp(offAt[id] ?? full, 0, full)));
  subs.forEach(({ id, minute }) => {
    if (id == null || out.has(id)) return;
    const on = clamp(minute ?? 70, 0, full);
    out.set(id, Math.max(1, clamp(offAt[id] ?? full, on, full) - on));
  });
  return out;
}

/** One club's players after one match. Pure. */
export function playersAfterMatch(team, m, pickFrom = team.players) {
  const minutes = minutesPlayed(m, team, pickFrom);
  if (!minutes.size) return team.players;
  const isLive = !!m.lineups?.[team.id];
  const mult = tacticalDrainMult(teamTactics(team), team.intensity);
  return team.players.map((p) => {
    const mins = minutes.get(p.id);
    if (!mins) return p;
    const start = clamp(p.fitness ?? 100, FITNESS_FLOOR, 100);
    const liveEnd = isLive ? m.playerEnergy?.[p.id] : null;
    const end = liveEnd != null ? clamp(liveEnd, FITNESS_FLOOR, 100) : clamp(start - matchDrain(p, mins, mult), FITNESS_FLOOR, 100);
    const drain = Math.max(0, start - end);
    return {
      ...p,
      fitness: Math.round(end),
      fatigue: Math.round(clamp((p.fatigue || 0) + matchLoad(drain), 0, MAX_FATIGUE) * 10) / 10,
    };
  });
}

const recoverAll = (players, days, ro) => players.map((p) => recoverPlayer(p, days, ro));

/**
 * Apply a batch of just-played fixtures to every club involved.
 * `state.matches` must already mark them played.
 */
export function applyFixtureFitness(state, played) {
  if (!played?.length) return state;
  const batchIds = new Set(played.map((m) => m.id));
  const byTeam = new Map();
  played.forEach((m) =>
    [m.homeTeam, m.awayTeam].forEach((id) => {
      if (!byTeam.has(id)) byTeam.set(id, []);
      byTeam.get(id).push(m);
    }),
  );
  const teams = (state.teams || []).map((team) => {
    const list = byTeam.get(team.id);
    if (!list) return team;
    // League fixture first, then the midweek tie(s)
    list.sort((a, b) => (a.week || 0) - (b.week || 0) || (a.isCup ? 1 : 0) - (b.isCup ? 1 : 0));
    const ro = clubRecoveryOptions(state, team.id);
    let players = team.players;
    list.forEach((m, i) => {
      if (i > 0) {
        const n = (state.matches || []).filter((x) => x.week === m.week && involves(x, team.id)).length;
        players = recoverAll(players, midweekGap(Math.max(2, n)), ro);
      }
      // The XI is picked from the squad as it was before this batch
      players = playersAfterMatch({ ...team, players }, m, team.players);
    });
    // Another fixture still to come this week: only the midweek turnaround
    const last = list[list.length - 1];
    const weekFixtures = (state.matches || []).filter((x) => x.week === last.week && involves(x, team.id));
    const pending = weekFixtures.filter((x) => !x.played && !batchIds.has(x.id)).length;
    if (pending > 0) players = recoverAll(players, midweekGap(weekFixtures.length), ro);
    return { ...team, players };
  });
  return { ...state, teams };
}

/**
 * The same result as a BATCH_UPDATE_STAMINA payload (screens that dispatch):
 * [{ teamId, updates: { playerId: { fitness, fatigue } } }]
 */
export function fixtureFitnessBatch(state, played) {
  const next = applyFixtureFitness(state, played);
  const out = [];
  next.teams.forEach((t, i) => {
    const before = state.teams[i];
    if (t === before) return;
    const updates = {};
    t.players.forEach((p) => {
      updates[p.id] = { fitness: p.fitness ?? 100, fatigue: p.fatigue || 0 };
    });
    out.push({ teamId: t.id, updates });
  });
  return out;
}
