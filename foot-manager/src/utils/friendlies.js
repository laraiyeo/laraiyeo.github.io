/**
 * friendlies.js — friendly matches the manager books himself.
 *
 *  • Any club in the world can be invited (list with OVR and fee). The fee
 *    depends on the opponent's level (OVR) and on how much stronger it is than
 *    the manager's side, with a floor that grows with the host's own level
 *    (expenses); it is paid up front through the ledger.
 *  • Always at the manager's ground. The gate is small (friendly prices, a
 *    fraction of a normal crowd) but it is paid after the match.
 *  • The game counts weeks; every fixture has a day in its week (schedule.js:
 *    league games Friday–Monday, European nights Tuesday/Wednesday, cup ties
 *    midweek). A friendly takes any day 0–6 of a week where neither club
 *    plays that day or the day before/after (opponents outside the manager's
 *    league play their own league on one day of each weekend — Fri–Mon,
 *    schedule.worldLeagueDay — and European clubs on their Tuesday or
 *    Wednesday in European weeks; domestic cup rounds not drawn yet, and the
 *    manager's European dates, stay reserved while the club is still in
 *    those competitions).
 *  • At most FRIENDLY_MONTH_CAP friendlies per calendar month, and one per
 *    opponent per calendar month (a club booked for August can't be booked
 *    again for another August date).
 *  • Kick-off: 15:00 at the weekend, 19:30 in the week.
 *  • The fixture is a normal match in `state.matches` (`isCup` + `isFriendly`,
 *    competition "Friendly"): it shows in Fixtures and the calendar, is played
 *    on the match day screen (opponents from other leagues come in as guest
 *    squads, like cup and European opponents), drains fitness and builds
 *    tactical familiarity, but it never touches the league table, season or
 *    award stats, board confidence, suspensions, badges or Team of the Week.
 *  • Cancelling a friendly that hasn't been played refunds the fee in full
 *    three or more weeks ahead, half of it closer to the date.
 */
import { pay } from "./clubReducer";
import { applyFixtureFitness } from "./matchFitness";
import { processAIMatchStats } from "./matchSimulation";
import { buildMatchReport } from "./mailReport";
import { getSeasonLength, fixtureDay } from "./weekFlow";
import { matchDate, MONTHS } from "./matchContext";
import { worldLeagueDay, euroDayFor, friendlyKickoff, dayShort } from "./schedule";
import { euroWeeks } from "./europeFlow";
import { cupWeeksOf } from "./cup";
import { squadRating } from "./world";
import { simulateScore, seeded } from "./sim";
import { hashStr } from "./fictional";
import { computeAttendance } from "./fans";
import { formatMoney } from "./clubSystems";
import { aOrAn } from "./grammar";
import { forfeitPenalties, MIN_PLAYERS } from "./forfeit";

export const FRIENDLY_MONTH_CAP = 3;
/** Weeks ahead (or more) for a full refund when cancelling. */
export const FULL_REFUND_WEEKS = 3;
export const DAY_NAMES = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];
/** Short weekday of a schedule day (-1 Friday … 7 the next Saturday). */
export const dayName = (day) => dayShort(day);

const str = (v) => (v == null ? "" : String(v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Absolute day of the season (0 = first league Saturday). */
export const absDay = (week, day) => (week - 1) * 7 + day;
export const monthKeyOf = (date) => `${date.getFullYear()}-${date.getMonth()}`;
export const monthLabel = (key) => {
  const [y, m] = String(key).split("-").map(Number);
  return `${MONTHS[m] || ""} ${y}`;
};

const mine = (state) => (state?.teams || []).find((t) => str(t.id) === str(state?.playerTeam));

/** OVR of a club: full squads by their best 16, world clubs by their stored rating. */
export function clubOvr(state, id) {
  const sid = str(id);
  const live = (state?.teams || []).find((t) => str(t.id) === sid) || (state?.euroTeams || []).find((t) => str(t.id) === sid);
  if (live?.players?.length) return squadRating(live);
  const w = state?.world?.teams?.[sid];
  return w?.rating != null ? Math.round(w.rating * 10) / 10 : 62;
}

/**
 * Appearance fee for a friendly: grows with the opponent's level (OVR) and
 * with how much stronger it is than the manager's side (big clubs charge
 * small ones more; weaker clubs come cheap).
 */
export function friendlyFee(myOvr, oppOvr) {
  const base = 40000 * Math.pow(1.16, (oppOvr || 62) - 60);
  const rel = clamp(1 + 0.05 * ((oppOvr || 62) - (myOvr || 62)), 0.35, 2);
  // Even a small club's expenses (travel, hosting) grow with the host's level
  const floor = 20000 * Math.pow(1.12, Math.max(0, (myOvr || 62) - 60));
  const fee = Math.max(5000, floor, base * rel);
  const step = fee >= 1e6 ? 50000 : fee >= 100000 ? 5000 : 1000;
  return Math.round(fee / step) * step;
}

/**
 * Lookups shared by the opponent entries (one pass over the clubs instead of
 * a search through every squad for each of the world's ~600 clubs).
 */
function opponentContext(state) {
  const w = state?.world;
  const live = new Map(); // id -> squad (league clubs first, then European guests)
  const nonGuest = new Map(); // id -> non-guest league club
  for (const t of state?.teams || []) {
    const k = str(t.id);
    if (!live.has(k)) live.set(k, t);
    if (!t.guest && !nonGuest.has(k)) nonGuest.set(k, t);
  }
  for (const t of state?.euroTeams || []) if (!live.has(str(t.id))) live.set(str(t.id), t);
  const leagueOf = {};
  if (w?.leagues) for (const [key, lg] of Object.entries(w.leagues)) (lg.teams || []).forEach((id) => (leagueOf[str(id)] = key));
  const ovrOf = (sid) => {
    const t = live.get(sid);
    if (t?.players?.length) return squadRating(t);
    const wt = w?.teams?.[sid];
    return wt?.rating != null ? Math.round(wt.rating * 10) / 10 : 62;
  };
  const me = str(state?.playerTeam);
  return { state, w, nonGuest, leagueOf, ovrOf, me, myOvr: ovrOf(me), userKey: w?.userLeague };
}

function opponentEntry(ctx, sid, base) {
  const { state, w, leagueOf, nonGuest } = ctx;
  const ovr = ctx.ovrOf(sid);
  const key = leagueOf[sid];
  const meta = key ? w?.meta?.[key] : null;
  return {
    id: nonGuest.has(sid) ? nonGuest.get(sid).id : sid,
    name: base.name,
    short: base.short,
    color: base.color,
    logo: base.logo,
    ovr,
    fee: friendlyFee(ctx.myOvr, ovr),
    league: meta?.name || (key ? key : w ? "Europe" : state?.leagueData?.leagueName || "League"),
    level: meta?.level || (key ? 1 : 9),
    country: meta?.country || "",
    flag: meta?.flag || "",
    sameLeague: key ? key === ctx.userKey : !w,
  };
}
const liveBase = (t) => ({ name: t.name, short: t.shortName, color: t.teamColor, logo: t.teamLogoUrl });
const worldBase = (c) => ({ name: c.name, short: c.short, color: c.color, logo: c.logo });

/**
 * Every club that can be invited: [{ id, name, short, color, logo, ovr, fee,
 * league, level, country, flag, sameLeague }]. World clubs when there is a
 * world, else the clubs of the manager's league.
 */
export function friendlyOpponents(state) {
  const ctx = opponentContext(state);
  const out = [];
  const seen = new Set([ctx.me]);
  const push = (id, base) => {
    const sid = str(id);
    if (seen.has(sid)) return;
    seen.add(sid);
    out.push(opponentEntry(ctx, sid, base));
  };
  (state?.teams || []).filter((t) => !t.guest).forEach((t) => push(t.id, liveBase(t)));
  if (ctx.w?.teams) for (const [id, c] of Object.entries(ctx.w.teams)) push(id, worldBase(c));
  return out;
}

/** One entry of friendlyOpponents (same values), without building the whole list. */
export function friendlyOpponent(state, id) {
  const sid = str(id);
  if (id == null || sid === str(state?.playerTeam)) return null;
  const t = (state?.teams || []).find((x) => !x.guest && str(x.id) === sid);
  const c = t ? null : state?.world?.teams?.[sid];
  if (!t && !c) return null;
  return opponentEntry(opponentContext(state), sid, t ? liveBase(t) : worldBase(c));
}

/** The manager's friendlies this season (played and to come). */
export function seasonFriendlies(state) {
  const me = str(state?.playerTeam);
  return (state?.matches || []).filter((m) => m.isFriendly && (m.season ?? state.currentSeason) === state.currentSeason && (str(m.homeTeam) === me || str(m.awayTeam) === me));
}

/** Friendlies booked in each calendar month: { monthKey: n }. */
export function friendliesByMonth(state) {
  const out = {};
  seasonFriendlies(state).forEach((m) => {
    const k = monthKeyOf(matchDate(m, state.currentSeason));
    out[k] = (out[k] || 0) + 1;
  });
  return out;
}

/**
 * Months (monthKeyOf) the manager already has a friendly against each club
 * this season: Map(clubId → Set(monthKey)). One booking per club per month.
 */
export function friendlyBookings(state) {
  const me = str(state?.playerTeam);
  const out = new Map();
  seasonFriendlies(state).forEach((m) => {
    const opp = str(str(m.homeTeam) === me ? m.awayTeam : m.homeTeam);
    if (!out.has(opp)) out.set(opp, new Set());
    out.get(opp).add(monthKeyOf(matchDate(m, state.currentSeason)));
  });
  return out;
}

/** "Already booked in August" (or "" when the club can still be booked that month). */
export function rebookReason(state, oppId, monthKey, bookings = friendlyBookings(state)) {
  const set = bookings.get(str(oppId));
  if (!set || !set.has(monthKey)) return "";
  const m = Number(String(monthKey).split("-")[1]);
  return `Already booked in ${MONTHS[m] || "that month"}`;
}

/** Days a club is busy this season (absolute days, see absDay). */
export function busyDays(state, id) {
  const sid = str(id);
  const busy = new Set();
  let league = false;
  for (const m of state?.matches || []) {
    if ((m.season ?? state.currentSeason) !== state.currentSeason) continue;
    if (str(m.homeTeam) !== sid && str(m.awayTeam) !== sid) continue;
    if (!m.isCup) league = true;
    busy.add(absDay(m.week || 1, fixtureDay(m)));
  }
  const sL = getSeasonLength(state);
  // A club from another league plays its own league once every weekend (Fri–Mon)
  if (!league && sid !== str(state?.playerTeam)) for (let w = 1; w <= sL; w++) busy.add(absDay(w, worldLeagueDay(sid, state.currentSeason, w)));
  // Domestic cup rounds not drawn yet, while the club is still in it
  cupWeeksOf(state, sid, { open: true }).forEach((w) => busy.add(absDay(w, 4)));
  // The manager's European dates still to come (knock-out legs are only drawn later)
  const eu = state?.euro;
  if (sid === str(state?.playerTeam) && eu?.season === state.currentSeason && eu.weeks && !eu.out && !eu.done && !eu.skipped) {
    [...(eu.weeks.md || []), ...(eu.weeks.ko || []).flat()].forEach((w) => busy.add(absDay(w, 4)));
  }
  // …and another club's European games midweek (the manager's own are handled above)
  const comps = sid !== str(state?.playerTeam) && state?.world?.europe?.season === state?.currentSeason ? state.world.europe.comps || {} : {};
  for (const comp of Object.values(comps)) {
    if (!(comp.order || []).map(str).includes(sid)) continue;
    try {
      const wk = euroWeeks(state, comp);
      [...(wk.md || []), ...(wk.ko || []).flat()].forEach((w) => busy.add(absDay(w, euroDayFor(sid, state.currentSeason, w))));
    } catch (e) {
      // schedule unknown: leave it
    }
  }
  return busy;
}

/** First day (absolute) a friendly can still be booked for. */
function earliestDay(state) {
  const me = str(state?.playerTeam);
  const week = state.currentWeek || 1;
  let after = absDay(week, 0) - 1;
  for (const m of state?.matches || []) {
    if (m.week !== week || !m.played) continue;
    if (str(m.homeTeam) !== me && str(m.awayTeam) !== me) continue;
    after = Math.max(after, absDay(week, fixtureDay(m)));
  }
  return after + 1;
}

/**
 * Dates a friendly against `oppId` can be played on:
 * [{ week, day, abs, date, month, label, full, rebooked }]. `full` marks dates
 * in a month that already has FRIENDLY_MONTH_CAP friendlies, `rebooked` (the
 * reason text) dates in a month this club is already booked for — both still
 * listed, not bookable.
 */
export function friendlyDates(state, oppId) {
  if (!state?.playerTeam || oppId == null || str(oppId) === str(state.playerTeam)) return [];
  const sL = getSeasonLength(state);
  const blocked = new Set();
  for (const id of [state.playerTeam, oppId]) busyDays(state, id).forEach((d) => [d - 1, d, d + 1].forEach((x) => blocked.add(x)));
  const counts = friendliesByMonth(state);
  const bookings = friendlyBookings(state);
  const from = earliestDay(state);
  const out = [];
  // Not in the final week: the season (and any play-offs) wrap up then
  for (let week = state.currentWeek || 1; week < sL; week++) {
    for (let day = 0; day < 7; day++) {
      const abs = absDay(week, day);
      if (abs < from || blocked.has(abs)) continue;
      const date = matchDate({ week, day, season: state.currentSeason }, state.currentSeason);
      const month = monthKeyOf(date);
      out.push({ week, day, abs, date, month, label: `${DAY_NAMES[day]} ${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)}`, full: (counts[month] || 0) >= FRIENDLY_MONTH_CAP, rebooked: rebookReason(state, oppId, month, bookings) });
    }
  }
  return out;
}

/** Can this friendly be booked? { ok, reason, fee, opp }. */
export function canSchedule(state, { oppId, week, day } = {}) {
  if (!state?.playerTeam) return { ok: false, reason: "No club" };
  if (oppId == null || str(oppId) === str(state.playerTeam)) return { ok: false, reason: "Pick an opponent" };
  const opp = friendlyOpponent(state, oppId);
  if (!opp) return { ok: false, reason: "Unknown club" };
  const slot = friendlyDates(state, oppId).find((d) => d.week === week && d.day === day);
  if (!slot) return { ok: false, reason: "Both clubs aren't free that day", fee: opp.fee, opp };
  if (slot.full) return { ok: false, reason: `${FRIENDLY_MONTH_CAP} friendlies already booked in ${MONTHS[slot.date.getMonth()]}`, fee: opp.fee, opp };
  if (slot.rebooked) return { ok: false, reason: `${slot.rebooked} — one friendly per club a month`, fee: opp.fee, opp };
  if ((mine(state)?.budget ?? 0) < opp.fee) return { ok: false, reason: `Not enough funds (${formatMoney(opp.fee)})`, fee: opp.fee, opp };
  return { ok: true, reason: "", fee: opp.fee, opp, slot };
}

/** Book a friendly: pay the fee, add the fixture. Unchanged state when it can't be booked. */
export function scheduleFriendly(state, { oppId, week, day } = {}) {
  const chk = canSchedule(state, { oppId, week, day });
  if (!chk.ok) return state;
  const seq = (state.friendlySeq || 0) + 1;
  const myOvr = clubOvr(state, state.playerTeam);
  const match = {
    id: `fr${state.currentSeason}_${seq}`,
    homeTeam: state.playerTeam,
    awayTeam: chk.opp.id,
    homeScore: 0,
    awayScore: 0,
    played: false,
    week,
    day,
    kickoff: friendlyKickoff(day),
    season: state.currentSeason,
    events: [],
    isCup: true,
    isFriendly: true,
    competition: "Friendly",
    round: "Club friendly",
    fee: chk.fee,
    simRatings: [myOvr, chk.opp.ovr],
    bookedWeek: state.currentWeek,
  };
  let s = { ...state, friendlySeq: seq, matches: [...(state.matches || []), match] };
  s = pay(s, -chk.fee, "matchcost", `Friendly fee: ${chk.opp.name} (${chk.slot.label}, home)`, { matchId: match.id, friendly: true });
  return s;
}

/** Refund for cancelling a friendly now. */
export function cancelRefund(state, match) {
  if (!match?.isFriendly || match.played) return 0;
  const fee = match.fee || 0;
  return (match.week || 0) - (state.currentWeek || 0) >= FULL_REFUND_WEEKS ? fee : Math.round(fee / 2);
}

/** Call a friendly off (not once it's been played). */
export function cancelFriendly(state, matchId) {
  const m = (state?.matches || []).find((x) => x.id === matchId);
  if (!m?.isFriendly || m.played) return state;
  const refund = cancelRefund(state, m);
  const oppName = teamName(state, str(m.homeTeam) === str(state.playerTeam) ? m.awayTeam : m.homeTeam);
  let s = { ...state, matches: state.matches.filter((x) => x.id !== matchId) };
  if (refund > 0) s = pay(s, refund, "matchcost", `Friendly vs ${oppName} cancelled — ${refund >= (m.fee || 0) ? "full" : "half"} refund`, { matchId, friendly: true });
  return s;
}

function teamName(state, id) {
  const sid = str(id);
  return (state?.teams || []).find((t) => str(t.id) === sid)?.name || (state?.euroTeams || []).find((t) => str(t.id) === sid)?.name || state?.world?.teams?.[sid]?.name || "Opponent";
}

/** Gate for a friendly: a fraction of what the ground takes on a normal matchday. */
export function friendlyGate(state, match) {
  const oppOvr = clubOvr(state, match.awayTeam);
  const myOvr = clubOvr(state, match.homeTeam);
  const draw = clamp((oppOvr - myOvr + 10) / 20, 0, 1);
  let crowd = 0;
  let takings = 0;
  try {
    const att = computeAttendance(state, { ...match, isCup: false });
    crowd = att.attendance || 0;
    takings = (att.ticketRevenue || 0) + (att.concessionRevenue || 0);
  } catch (e) {
    crowd = 8000;
    takings = 8000 * 15;
  }
  // Friendly prices and a fraction of the usual crowd: bigger names draw more
  const share = 0.04 + 0.12 * draw;
  return { attendance: Math.round(crowd * (0.25 + 0.35 * draw)), gate: Math.round(takings * share) };
}

/** The match stat sheet every report expects (home, away pairs). */
export const STAT_KEYS = ["possession", "shots", "shotsOnTarget", "corners", "fouls", "yellowCards", "redCards", "offsides", "saves", "xg"];
export function emptyMatchStats() {
  const out = Object.fromEntries(STAT_KEYS.map((k) => [k, [0, 0]]));
  out.possession = [50, 50];
  return out;
}
/** Fill in any pair a stat sheet is missing (a quick result, an old save). */
export function withMatchStats(stats) {
  const base = emptyMatchStats();
  const s = stats && typeof stats === "object" ? stats : {};
  const out = { ...base, ...s };
  STAT_KEYS.forEach((k) => {
    if (!Array.isArray(out[k]) || out[k].length < 2) out[k] = base[k];
  });
  return out;
}
/**
 * A believable stat sheet for a friendly played out off-screen: possession
 * leans to the stronger side, every goal came from a shot on target, and the
 * keepers saved the rest. Deterministic for a given rng.
 */
export function quickFriendlyStats(homeGoals, awayGoals, homeOvr, awayOvr, r = Math.random) {
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const lean = Math.max(-14, Math.min(14, ((homeOvr || 70) - (awayOvr || 70)) * 1.2));
  const hp = Math.round(Math.max(30, Math.min(70, 50 + lean + int(-4, 4))));
  const side = (goals, poss) => {
    const shots = goals + int(4, 9) + Math.round((poss - 50) / 6);
    const onT = Math.max(goals, Math.min(shots, Math.round(shots * (0.3 + r() * 0.15)) + Math.ceil(goals / 2)));
    return { shots: Math.max(goals, shots), onT, xg: Math.round((goals * 0.55 + shots * 0.08) * 100) / 100 };
  };
  const h = side(homeGoals, hp);
  const a = side(awayGoals, 100 - hp);
  return {
    possession: [hp, 100 - hp],
    shots: [h.shots, a.shots],
    shotsOnTarget: [h.onT, a.onT],
    corners: [int(1, 7), int(1, 7)],
    fouls: [int(6, 14), int(6, 14)],
    yellowCards: [int(0, 2), int(0, 2)],
    redCards: [0, 0],
    offsides: [int(0, 3), int(0, 3)],
    saves: [Math.max(0, a.onT - awayGoals), Math.max(0, h.onT - homeGoals)],
    xg: [h.xg, a.xg],
  };
}

const INJURY_TYPES = ["Hamstring strain", "Ankle sprain", "Groin strain", "Calf strain", "Thigh strain", "Back spasm"];

/** Is this matchday result for a friendly? */
export const isFriendlyResult = (state, result) => !!(state?.matches || []).find((m) => m.id === result?.matchId)?.isFriendly;

/** A friendly the club can't field a side for: 3-0, a small knock to morale and a mail — no gate, no fine, no board. */
function forfeitFriendly(state, match, result) {
  const oppId = str(match.homeTeam) === str(state.playerTeam) ? match.awayTeam : match.homeTeam;
  const played = { ...match, played: true, forfeit: result.forfeit, homeScore: result.homeScore, awayScore: result.awayScore, events: [], matchStats: null, lineups: result.lineups };
  const s = forfeitPenalties({ ...state, matches: state.matches.map((m) => (m.id === match.id ? played : m)) }, played, pay).state;
  const mail = {
    id: `mail_forfeit_${match.id}_${Date.now()}`, read: false, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now(),
    subject: `Friendly forfeited: 0-3 vs ${teamName(state, oppId)}`,
    body: `We couldn't name ${MIN_PLAYERS} fit players, so the friendly goes down as a 3-0 defeat. There is no fine for a friendly, but the squad aren't happy about it.`,
    type: "general",
    matchId: match.id,
  };
  return { ...s, mailbox: [mail, ...(s.mailbox || [])].slice(0, 200), lastMatchSummary: null };
}

/**
 * FINALIZE_MATCHDAY for a friendly: record the game, fitness, (lighter)
 * injuries, tactical familiarity, gate money and a report mail. Nothing for
 * the table, season stats, awards, board, discipline or badges.
 * helpers: { injuryDurationMult }
 */
export function finalizeFriendly(state, result, helpers = {}) {
  const match = (state.matches || []).find((m) => m.id === result?.matchId);
  if (!match || match.played || !match.isFriendly) return state;
  if (result.forfeit != null) return forfeitFriendly(state, match, result);
  const finalMatch = {
    ...match,
    played: true,
    homeScore: result.homeScore ?? 0,
    awayScore: result.awayScore ?? 0,
    events: result.events || [],
    matchStats: withMatchStats(result.matchStats),
    lineups: result.lineups,
    commentary: (result.commentary || []).slice(-120),
    momentum: result.momentum || [],
    ...(result.conditions ? { conditions: result.conditions } : {}),
    playerEnergy: Object.fromEntries(Object.entries(result.fitness || {}).map(([k, v]) => [k, Math.round(v)])),
    liveSimulated: !!result.lineups,
  };
  if (!finalMatch.lineups) delete finalMatch.lineups;
  // Player ratings and the full stat sheet for the match report (who played,
  // how well — the dressing room counts these minutes too). The season stat
  // payloads it also builds are thrown away: friendlies never count.
  try {
    const um = processAIMatchStats([finalMatch], state.teams, state.currentSeason).updatedMatches?.[0];
    if (um) {
      finalMatch.events = um.events;
      finalMatch.matchStats = um.matchStats;
    }
  } catch (e) {
    // ratings are a nicety; the result stands without them
  }
  let s = { ...state, matches: state.matches.map((m) => (m.id === match.id ? finalMatch : m)) };
  s = applyFixtureFitness(s, [finalMatch]);

  // Knocks happen in friendlies too, but nothing serious
  const mails = [];
  const mult = helpers.injuryDurationMult ?? 1;
  const injured = (result.injured || []).map((inj) => {
    const moderate = Math.random() < 0.25;
    return { ...inj, severity: moderate ? "moderate" : "minor", gamesOut: Math.max(1, Math.round((moderate ? 2 + Math.floor(Math.random() * 2) : 1) * mult)), type: INJURY_TYPES[Math.floor(Math.random() * INJURY_TYPES.length)] };
  });
  if (injured.length) {
    s = {
      ...s,
      teams: s.teams.map((t) => ({
        ...t,
        players: t.players.map((p) => {
          const inj = injured.find((i) => i.playerId === p.id);
          return inj && !p.injured ? { ...p, injured: inj.gamesOut, injuryType: inj.type, injurySeverity: inj.severity } : p;
        }),
      })),
    };
    injured
      .filter((i) => str(i.teamId) === str(state.playerTeam))
      .forEach((i) => {
        const p = mine(s)?.players.find((x) => x.id === i.playerId);
        if (p) mails.push({ subject: `Injury: ${p.name}`, body: `${p.name} picked up ${aOrAn(i.type.toLowerCase())} (${i.severity}) in the friendly and will miss ${i.gamesOut} match${i.gamesOut > 1 ? "es" : ""}.`, type: "injury", playerId: p.id });
      });
  }

  // Tactical familiarity: what friendlies are for
  s = {
    ...s,
    teams: s.teams.map((t) => {
      if (str(t.id) !== str(state.playerTeam)) return t;
      const formation = t.savedLineup?.formation || t.formation || "4-4-2";
      const fam = { ...(t.tacticFamiliarity || {}) };
      fam[formation] = Math.min(100, (fam[formation] ?? 60) + 4);
      return { ...t, tacticFamiliarity: fam };
    }),
  };

  // Home gate (always at the manager's ground)
  const home = str(match.homeTeam) === str(state.playerTeam);
  const oppId = home ? match.awayTeam : match.homeTeam;
  const opp = teamName(state, oppId);
  if (home) {
    const g = friendlyGate(state, finalMatch);
    if (g.gate > 0) s = pay(s, g.gate, "matchday", `Friendly gate vs ${opp}: ${g.attendance.toLocaleString()} fans`, { matchId: match.id, friendly: true });
    s = { ...s, matches: s.matches.map((m) => (m.id === match.id ? { ...m, attendance: g.attendance, gate: g.gate } : m)) };
  }

  const my = home ? finalMatch.homeScore : finalMatch.awayScore;
  const th = home ? finalMatch.awayScore : finalMatch.homeScore;
  const outcome = my > th ? "Victory" : my === th ? "Draw" : "Defeat";
  const scorers = (finalMatch.events || [])
    .filter((e) => e.type === "goal" && str(e.teamId) === str(state.playerTeam))
    .map((e) => `${e.player} ${e.minute}'`)
    .join(", ");
  mails.unshift({
    subject: `Friendly: ${outcome} ${my}-${th} vs ${opp}`,
    body: `${scorers ? `Scorers: ${scorers}. ` : ""}A useful run-out — it doesn't count for anything, but the players got minutes and the shape got sharper.`,
    type: "match",
    matchId: match.id,
    report: buildMatchReport(finalMatch, state.playerTeam, s.teams),
  });
  const now = Date.now();
  const pos = require("./standings").standingPosition(state.league, state.playerTeam);
  return {
    ...s,
    mailbox: [
      ...mails.map((m, i) => ({ id: `mail_md_${match.id}_${i}_${now}`, read: false, week: state.currentWeek, season: state.currentSeason, timestamp: now + i, ...m })),
      ...(s.mailbox || []),
    ].slice(0, 200),
    lastMatchSummary: { matchId: match.id, opponent: opp, myGoals: my, theirGoals: th, outcome, trustChange: 0, posBefore: pos, posAfter: pos, friendly: true },
  };
}

/** Quick result for a friendly nobody played on the match day screen. */
export function quickFriendlyResult(state, match) {
  const r = seeded(hashStr(`${match.id}|${state.currentSeason}`));
  const ho = clubOvr(state, match.homeTeam);
  const ao = clubOvr(state, match.awayTeam);
  const [h, a] = simulateScore(ho, ao, r);
  return { matchId: match.id, homeScore: h, awayScore: a, events: [], matchStats: quickFriendlyStats(h, a, ho, ao, r) };
}

/**
 * Before the week moves on: any friendly of this week (or earlier) still
 * unplayed is played out quickly, so it can never be auto-simulated as a
 * competitive fixture.
 */
export function settleFriendlies(state, helpers = {}) {
  let s = state;
  const me = str(state?.playerTeam);
  const due = (state?.matches || []).filter((m) => m.isFriendly && !m.played && (m.week || 0) <= (state.currentWeek || 0) && (str(m.homeTeam) === me || str(m.awayTeam) === me));
  for (const m of due) s = finalizeFriendly(s, quickFriendlyResult(s, m), helpers);
  return s;
}
