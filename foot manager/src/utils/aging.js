/**
 * aging.js — players get older once per calendar year, not per season.
 *
 * A season runs August → May, so it straddles a New Year. Birthdays (and the
 * development / decline that comes with a year) happen in the first week of
 * January in game time: the first week whose league Saturday falls in the new
 * year (week 21 of a 2025/26-style calendar, see matchContext.matchDate).
 *
 *   • state.lastAgedYear — the calendar year the squads were last aged for.
 *     Aging runs when the week reaches January and lastAgedYear is behind,
 *     so it happens exactly once a year across save/load and the season
 *     rollover. A league whose season ends before January (short calendars,
 *     or a season closed early) ages at the season close instead.
 *     Old saves have no lastAgedYear: it is inferred from the week (past
 *     January → already aged this year, since those saves aged in summer).
 *   • state.agedAt = { season, week } — when it last happened; the squad
 *     screen shows each player's change only during that week.
 *   • player.yearDelta = { age: +1, ovr: ±n, year } — the change for the badge.
 *
 * The development curve is the one the game always used at the season
 * rollover (young players grow towards their potential, a flat peak, a
 * decline from the early thirties that speeds up after 33), moved here so it
 * is applied once a year and nowhere else. Weekly training (training.js) still
 * adds its own small, potential-capped growth for the manager's players, as
 * before. Value and wage move with the change through the same formula.
 *
 * Retirement intentions are rolled at the same moment (retirement.js).
 */
import { BASE_YEAR, seasonStart } from "./matchContext";
import { rollRetirements } from "./retirement";

const DAY = 86400000;
const ATTRS = ["pace", "shooting", "passing", "defending", "dribbling", "physical"];

/** The calendar year whose January falls inside `season` (season 1 = 2025/26 → 2026). */
export function newYearOf(season) {
  return BASE_YEAR + Math.max(1, Number(season) || 1);
}

/** First week of `season` whose league Saturday is in the new year. */
export function newYearWeek(season) {
  const start = seasonStart(season || 1);
  const jan1 = new Date(newYearOf(season), 0, 1, 12);
  const days = Math.round((jan1 - start) / DAY);
  return Math.ceil(days / 7) + 1;
}

/** Old saves: the year they were last aged for, from where the season is. */
export function inferLastAgedYear(state) {
  const y = newYearOf(state?.currentSeason);
  return (state?.currentWeek || 1) >= newYearWeek(state?.currentSeason) ? y : y - 1;
}

/** The calendar year the squads were last aged for. */
export function lastAgedYear(state, prev) {
  const v = Number(state?.lastAgedYear);
  return Number.isFinite(v) && state?.lastAgedYear != null ? v : inferLastAgedYear(prev || state);
}

/** Is this season's New Year aging still to come and already due this week? */
export function agingDue(state, prev) {
  if (!state?.playerTeam) return false;
  const year = newYearOf(state.currentSeason);
  return lastAgedYear(state, prev) < year && (state.currentWeek || 1) >= newYearWeek(state.currentSeason);
}

const rndInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

/**
 * Yearly change in overall at `age` (his age before the birthday).
 * Young players grow, ~25-30 is a flat peak, decline from 31, faster from 33.
 * @returns [lo, hi]
 */
export function ageCurve(age) {
  const a = Number(age) || 25;
  if (a <= 21) return [1, 4];
  if (a <= 24) return [0, 3];
  if (a <= 27) return [0, 1];
  if (a <= 30) return [-1, 1];
  if (a <= 32) return [-2, 0];
  if (a === 33) return [-3, -1];
  if (a === 34) return [-4, -2];
  if (a === 35) return [-5, -2];
  return [-6, -3];
}

/**
 * Extra yearly growth for a young player with room to grow: the further his
 * potential is above him, the faster he closes the gap — and only if he plays.
 * A 60/99 18-year-old who starts every week gains about 3 on top of the age
 * curve; a 60/65 one hardly anything; a reserve who never plays half as much.
 * @param playShare share of his club's minutes he played this season (0..1)
 * @returns expected extra overall (fractional; see roundRandom)
 */
export function potentialGrowth(age, headroom, playShare = PLAY_SHARE_UNKNOWN) {
  const a = Number(age) || 25;
  // (from 25 the age curve's flat peak takes over: what's left of the potential comes slowly, by training)
  const k = a <= 21 ? 0.06 : a <= 24 ? 0.04 : 0;
  const share = Math.max(0, Math.min(1, Number.isFinite(playShare) ? playShare : PLAY_SHARE_UNKNOWN));
  return Math.max(0, headroom || 0) * k * (0.4 + 0.8 * share);
}
/** A squad player's share when nobody counted (world rows, before a ball is kicked). */
export const PLAY_SHARE_UNKNOWN = 0.7;
/** 2.6 → 2 or 3 (3 six times in ten). */
export const roundRandom = (x, rng = Math.random) => {
  const f = Math.floor(x);
  return f + (rng() < x - f ? 1 : 0);
};

/**
 * His share of the club's minutes this season: minutes played (statistics of
 * `season`) over 90 × the club's matches played. null when nothing's played yet.
 */
export function playShareOf(player, season, clubMatches) {
  if (!(clubMatches > 0)) return null;
  const mins = player?.statistics?.[season]?.minutesPlayed || 0;
  return Math.max(0, Math.min(1, mins / (clubMatches * 90)));
}

/** Value after a change of `delta` overall at `newAge` (the formula the season rollover used). */
export function valueAfterAging(value, delta, newAge) {
  const ageFactor = newAge >= 33 ? 0.75 : newAge >= 30 ? 0.88 : newAge <= 23 ? 1.08 : 1;
  return Math.max(25000, Math.round((value || 100000) * (1 + 0.1 * delta) * ageFactor));
}

export function wageAfterAging(wage, delta) {
  return Math.max(1000, Math.round((wage || 5000) * Math.max(0.9, 1 + 0.04 * delta)));
}

/**
 * One player one year older: +1 age, development by the age curve (growth
 * capped by potential), attributes, value and wage. Records yearDelta.
 */
export function agePlayerOneYear(player, { year, rng = Math.random, playShare = null } = {}) {
  if (!player) return player;
  const age = player.age || 25;
  const newAge = age + 1;
  const ovr = player.overall || 50;
  const pot = Math.max(player.potential || ovr, ovr);
  const [lo, hi] = ageCurve(age);
  let delta = rndInt(rng, lo, hi);
  // Room to grow and minutes on the pitch (potentialGrowth): young players only
  if (age <= 24 && pot > ovr) delta += roundRandom(potentialGrowth(age, pot - ovr, playShare ?? PLAY_SHARE_UNKNOWN), rng);
  if (delta > 0) delta = Math.min(delta, Math.max(0, pot - ovr));
  const overall = Math.max(30, Math.min(99, ovr + delta));
  delta = overall - ovr;
  const attrs = {};
  ATTRS.forEach((k) => {
    if (player[k] == null) return;
    const physicalDecline = delta < 0 && (k === "pace" || k === "physical") ? -1 : 0;
    attrs[k] = Math.max(10, Math.min(99, player[k] + delta + physicalDecline + rndInt(rng, -1, 1)));
  });
  return {
    ...player,
    ...attrs,
    age: newAge,
    overall,
    exactOverall: overall,
    potential: Math.max(pot, overall),
    value: valueAfterAging(player.value, delta, newAge),
    wage: wageAfterAging(player.wage, delta),
    yearDelta: { age: 1, ovr: delta, year },
  };
}

/** Academy kids just get a year older (their growth is weekly, gameState ADVANCE_WEEK). */
const ageAcademy = (list) => (list || []).map((p) => ({ ...p, age: (p.age || 15) + 1 }));

/**
 * Age every club in the league (not European guest squads), the academy and
 * the free-agent pool for `year`. Pure apart from `rng`.
 */
export function ageWorld(state, { year, rng = Math.random } = {}) {
  // Each club's matches played this season, for the players' share of the minutes
  const season = state.currentSeason;
  const played = new Map();
  for (const m of state.matches || []) {
    if (!m.played || (m.season != null && m.season !== season)) continue;
    for (const id of [m.homeTeam, m.awayTeam]) played.set(String(id), (played.get(String(id)) || 0) + 1);
  }
  const teams = (state.teams || []).map((t) =>
    t.guest
      ? t
      : {
          ...t,
          players: (t.players || []).map((p) => agePlayerOneYear(p, { year, rng, playShare: playShareOf(p, season, played.get(String(t.id))) })),
          ...(t.academyPlayers ? { academyPlayers: ageAcademy(t.academyPlayers) } : {}),
        },
  );
  const freeAgents = Array.isArray(state.freeAgents) ? state.freeAgents.map((p) => agePlayerOneYear(p, { year, rng })) : state.freeAgents;
  return { ...state, teams, ...(freeAgents ? { freeAgents } : {}) };
}

/**
 * The yearly moment: age everyone, record when, then let the veterans decide
 * whether this is their last season (retirement.js, passed in to keep this
 * module free of mail code).
 * @param at { season, week } — the week the badges show in
 */
export function runYearlyAging(state, { year = newYearOf(state.currentSeason), at, rng = Math.random, rollRetirements } = {}) {
  let s = ageWorld(state, { year, rng });
  s = { ...s, lastAgedYear: year, agedAt: at || { season: state.currentSeason, week: state.currentWeek || 1 } };
  if (typeof rollRetirements === "function") s = rollRetirements(s, { year, rng });
  return s;
}

/** Should the squad screen show this player's yearly change now? */
export function showYearBadge(state, player) {
  const d = player?.yearDelta;
  if (!d || !state?.agedAt) return false;
  return (
    d.year === state.lastAgedYear &&
    state.agedAt.season === state.currentSeason &&
    state.agedAt.week === (state.currentWeek || 1)
  );
}

/** "+1 yr" / "+2 OVR" / "−1 OVR" / "= OVR" labels for the badge. */
export function yearBadge(player) {
  const d = player?.yearDelta;
  if (!d) return null;
  const n = d.ovr || 0;
  return {
    age: `+${d.age || 1} yr`,
    ovr: n > 0 ? `+${n} OVR` : n < 0 ? `−${-n} OVR` : "= OVR",
    tone: n > 0 ? "up" : n < 0 ? "down" : "flat",
  };
}

/** Contracts run down a year at every season rollover (unchanged rule). */
export function tickContracts(teams) {
  return (teams || []).map((t) => ({
    ...t,
    players: (t.players || []).map((p) => ({ ...p, contract: Math.max(0, (p.contract ?? 3) - 1) })),
  }));
}

/**
 * ADVANCE_WEEK hook: the first week of January ages everyone (once a year).
 * @param prev the state before the week moved on (old saves infer from it)
 */
export function applyNewYear(state, prev, { rng = Math.random } = {}) {
  if (!state?.playerTeam) return state;
  if (agingDue(state, prev)) {
    return runYearlyAging(state, { year: newYearOf(state.currentSeason), at: { season: state.currentSeason, week: state.currentWeek || 1 }, rng, rollRetirements });
  }
  // Old saves: pin the inferred year so it never has to be guessed again
  if (state.lastAgedYear == null) return { ...state, lastAgedYear: lastAgedYear(state, prev) };
  return state;
}
