/**
 * cup.js — domestic knock-out cup (FA Cup, Copa del Rey, …).
 *
 * Every club in the country enters — the manager's league plus every other
 * division of that nation in the world (worldLeagues.js). Lower-division clubs
 * play the preliminary round while the top-flight sides (then the strongest
 * of the rest) get byes, and the bracket halves each round down to a final.
 * Clubs outside the manager's league have no full squad in state.teams: the
 * manager's own opponent is brought in as a guest squad for the week
 * (europeFlow.syncGuests); any other tie involving them is settled from the
 * club ratings stored on the match (simulateDetachedMatch).
 * How each country plays its cup — who comes in when, two-leg rounds, neutral
 * finals, the smaller club at home — is in data/cupRules.js. Ties are matches
 * in `state.matches` with `isCup: true` (they never touch the league table); a
 * draw goes straight to penalties, a two-leg tie on aggregate.
 *
 * Two slots: `state.cup` (the national cup) and `state.leagueCup` (the second
 * cup of the countries that have one: EFL Cup, Scottish League Cup, …).
 *
 * After each round the draw for the next one is made and posted to the inbox.
 * Clubs earn prize money for every round they win, and one tie per round is
 * picked for live TV, which pays a broadcast fee (Local Hero / FM style).
 */
import { leagueWealth, formatBonus } from "./objectives";
import { getSeasonLength } from "./weekFlow";
import { TIER_BY_KEY, countryTiers, fictionalCupName, isSecondTeam } from "../data/worldLeagues";
import { CUP_RULES, LEAGUE_CUP_RULES, planCup, cupHome, cupRoundName } from "../data/cupRules";
import { NATION_CUP_NAMES } from "./competitions";
import { simulateScore, simulatePens } from "./sim";
import { teamById } from "./teamLookup";
import { venueText } from "./venues";
import { playExtraTime, decidedText } from "./extraTime";

const findTeam = teamById;
import { cupDrawData, cupResultData, cupFinalData } from "./mailReport";
import { scheduleFixtures, matchWhen, matchDateOf, dateLabel, byMatchOrder } from "./schedule";
import { attachDraw } from "./draws";
import { editionOf } from "./edition";

/** "between Tue 23 Sep and Thu 25 Sep" / "on Wed 24 Sep": the dates a round's ties are played. */
function roundDates(s, ids) {
  const ms = (ids || []).map((id) => s.matches.find((m) => m.id === id)).filter(Boolean).sort(byMatchOrder);
  if (!ms.length) return "midweek";
  const a = dateLabel(matchDateOf(ms[0], s.currentSeason), true);
  const b = dateLabel(matchDateOf(ms[ms.length - 1], s.currentSeason), true);
  return a === b ? `on ${a}` : `between ${a} and ${b}`;
}

const CUP_NAMES = {
  england: "FA Cup",
  spain: "Copa del Rey",
  italy: "Coppa Italia",
  france: "Coupe de France",
  germany: "DFB-Pokal",
  usa: "U.S. Open Cup",
  portugal: "Taça de Portugal",
  netherlands: "KNVB Cup",
  scotland: "Scottish Cup",
};

/** Where the two cups live: state field, match id prefix, mail ids, prize money next to the national cup's. */
export const CUP_SLOTS = {
  cup: { field: "cup", prefix: "cup", draw: "mail_cupdraw", final: "mail_cupfinal", money: 1 },
  leagueCup: { field: "leagueCup", prefix: "lcup", draw: "mail_lcupdraw", final: "mail_lcupfinal", money: 0.45 },
};
export const slotOfCup = (cup) => CUP_SLOTS[cup?.slot] || CUP_SLOTS.cup;
/** This season's domestic cups the manager's country has: [cup, league cup]. */
export const domesticCups = (state) => [state?.cup, state?.leagueCup].filter((c) => c && c.season === state.currentSeason);
/** Is this fixture one of the domestic cups' (not Europe, play-offs, super cups)? `slot` narrows it to one of them. */
export const isDomesticCupMatch = (m, slot = null) => {
  if (!m?.isCup || m.isEuro || m.isPlayoff || m.isSuperCup || m.isFriendly) return false;
  const league = String(m.id).startsWith("lcup");
  return !slot || league === (slot === "leagueCup");
};
const cupCountry = (state) => state.world?.meta?.[state.world?.userLeague]?.country || TIER_BY_KEY[state.world?.userLeague]?.country || state.leagueData?.country || "";
export function leagueCupName(state) {
  const country = cupCountry(state);
  if (state.realNames === false || state.world?.realNames === false) return `${country || "National"} League Cup`;
  return LEAGUE_CUP_RULES[country]?.name || `${country} League Cup`;
}

export function cupName(state) {
  // Unlicensed saves never show a real cup brand
  if (state.realNames === false || state.world?.realNames === false) {
    const country = state.world?.meta?.[state.world?.userLeague]?.country || state.leagueData?.country;
    return fictionalCupName(country);
  }
  const country = (state.leagueData?.country || "").toLowerCase();
  for (const [k, v] of Object.entries(CUP_NAMES)) if (country.includes(k)) return v;
  const nation = NATION_CUP_NAMES[state.world?.meta?.[state.world?.userLeague]?.country];
  if (nation) return nation;
  const league = state.leagueData?.leagueName || "";
  if (/premier league|championship|league one|league two/i.test(league)) return "FA Cup";
  if (/la ?liga/i.test(league)) return "Copa del Rey";
  if (/serie a|serie b/i.test(league)) return "Coppa Italia";
  if (/ligue/i.test(league)) return "Coupe de France";
  if (/bundesliga/i.test(league)) return "DFB-Pokal";
  if (/mls|major league soccer/i.test(league)) return "U.S. Open Cup";
  return `${league || "National"} Cup`;
}

export const roundName = cupRoundName;

const strength = (t) => {
  const top = [...(t?.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
  return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
};

/** Strength of any entrant: a full squad when we have one, else the world rating. */
function ratingOf(state, id) {
  const t = (state.teams || []).find((x) => x.id === id && !x.guest);
  if (t?.players?.length) return Math.round(strength(t) * 10) / 10;
  const w = state.world?.teams?.[String(id)];
  if (w?.rating) return w.rating;
  const g = findTeam(state, id);
  return g?.players?.length ? Math.round(strength(g) * 10) / 10 : 60;
}

/**
 * Every club in the manager's country: his league (state.teams) plus the
 * other divisions of that nation in the world. [{ id, level, rating }].
 * Second teams (Benfica B, Jong Ajax…) aren't allowed in the cups
 * — unless the manager runs one: his own club always plays.
 */
export function cupEntrants(state) {
  const edition = editionOf(state);
  const own = (state.teams || []).filter((t) => !t.guest && (t.isCustom || t.id === state.playerTeam || !isSecondTeam(t.id, edition)));
  const world = state.world;
  const userKey = world?.userLeague;
  const userTier = userKey ? TIER_BY_KEY[userKey] : null;
  const userLevel = userTier?.level || world?.meta?.[userKey]?.level || 1;
  const out = own.map((t) => ({ id: t.id, level: userLevel, rating: strength(t) }));
  if (!world?.leagues || !userTier) return out;
  const seen = new Set(own.map((t) => String(t.id)));
  for (const tier of countryTiers(userTier.country)) {
    if (tier.key === userKey) continue;
    for (const id of world.leagues[tier.key]?.teams || []) {
      const sid = String(id);
      if (seen.has(sid) || !world.teams?.[sid] || (!world.teams[sid].custom && isSecondTeam(sid, edition))) continue;
      seen.add(sid);
      out.push({ id: sid, level: tier.level, rating: world.teams[sid].rating || 60 });
    }
  }
  return out;
}

/**
 * Result for a cup match whose clubs aren't both full squads in `teams`
 * (lower-division clubs): the quick score model on the stored ratings, with
 * goal events credited to the players of whichever side we do have.
 */
export function simulateDetachedMatch(match, teams = []) {
  if (!match?.isCup || match.isEuro) return null;
  const home = teams.find((t) => t.id === match.homeTeam);
  const away = teams.find((t) => t.id === match.awayTeam);
  const rh = home?.players?.length ? strength(home) : match.simRatings?.[0] ?? 60;
  const ra = away?.players?.length ? strength(away) : match.simRatings?.[1] ?? 60;
  const [homeScore, awayScore] = simulateScore(rh, ra, Math.random, !!match.neutral);
  const events = [];
  const pickWeighted = (players) => {
    const pool = (players || []).filter((p) => !p.injured && !p.suspended && p.position !== "GK");
    const w = (p) => (p.position === "FWD" ? 5 : p.position === "MID" ? 2.5 : 0.8) * Math.max(1, (p.overall || 60) - 50);
    const total = pool.reduce((s, p) => s + w(p), 0);
    let x = Math.random() * total;
    for (const p of pool) if ((x -= w(p)) <= 0) return p;
    return pool[0] || null;
  };
  const goals = (team, n) => {
    for (let i = 0; i < n; i++) {
      const minute = 1 + Math.floor(Math.random() * 90);
      const scorer = team?.players?.length ? pickWeighted(team.players) : null;
      const assist = scorer && Math.random() < 0.7 ? pickWeighted(team.players.filter((p) => p.id !== scorer.id)) : null;
      events.push({
        type: "goal",
        team: team?.id ?? null,
        teamId: team?.id ?? null,
        minute,
        ...(scorer ? { player: scorer.name, playerId: scorer.id } : {}),
        ...(assist ? { assist: assist.name, assistId: assist.id } : {}),
      });
    }
  };
  goals(home || { id: match.homeTeam }, homeScore);
  goals(away || { id: match.awayTeam }, awayScore);
  events.sort((a, b) => a.minute - b.minute);
  return { homeScore, awayScore, events, quickSim: true };
}

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Prize for winning a tie in round `i` of `R`, scaled to league wealth. */
export function roundPrize(wealth, i, R) {
  const depth = (i + 1) / Math.max(1, R);
  return Math.round((wealth * (0.25 + 3 * depth * depth)) / 10000) * 10000;
}

export const tvFee = (wealth) => Math.round((wealth * 0.45) / 10000) * 10000;
export const winnerBonus = (wealth) => Math.round((wealth * 4) / 10000) * 10000;

/**
 * Weeks the `R` dates (rounds, and second legs) are played in, spread over
 * the cup's part of the season (`window`), never two in one week or in a week
 * of `avoid` (the other cup's).
 */
function scheduleWeeks(len, R, fromWeek, window = null, avoid = null) {
  const start = Math.max(2, fromWeek);
  const end = Math.max(start, len - 2);
  const a = Math.min(end - R + 1, Math.max(start, window ? Math.round(window[0] * len) : start + 3));
  const b = Math.min(end, Math.max(a + R - 1, window ? Math.round(window[1] * len) : end));
  const weeks = [];
  for (let i = 0; i < R; i++) {
    let w = Math.max(start, Math.round(a + (b - a) * (R === 1 ? 1 : i / (R - 1))));
    if (weeks.length && w <= weeks[weeks.length - 1]) w = weeks[weeks.length - 1] + 1;
    while (avoid?.has(w) && w < len - 1) w++;
    weeks.push(Math.min(len, w));
  }
  return weeks;
}

const tieMatch = (cup, r, k, home, away, state, leg = 0) => ({
  ...(state ? { simRatings: [ratingOf(state, home), ratingOf(state, away)] } : {}),
  id: `${slotOfCup(cup).prefix}${cup.season}_r${r.index}_${k}${leg === 2 ? "_l2" : ""}`,
  homeTeam: home,
  awayTeam: away,
  homeScore: 0,
  awayScore: 0,
  played: false,
  week: leg === 2 ? r.week2 : r.week,
  season: cup.season,
  events: [],
  isCup: true,
  competition: cup.name,
  round: leg ? `${r.name} · ${leg === 1 ? "1st" : "2nd"} leg` : r.name,
  ...(leg === 1 ? { noShootout: true } : r.extra ? { extraTime: true } : {}),
  ...(r.neutral ? { neutral: true } : {}),
});

/**
 * The fixtures of a round from its pairs [[home, away], …] (both legs of a
 * two-leg round), and the round knowing them.
 */
export function roundFixtures(cup, r, pairs, state) {
  const two = r.legs === 2;
  const first = pairs.map(([h, a], k) => tieMatch(cup, r, k, h, a, state, two ? 1 : 0));
  const second = two ? pairs.map(([h, a], k) => tieMatch(cup, r, k, a, h, state, 2)) : [];
  return { round: { ...r, matchIds: first.map((m) => m.id), ...(two ? { leg2Ids: second.map((m) => m.id) } : {}) }, first, matches: [...first, ...second] };
}

/** The round a club that hasn't played yet comes in at (a bye, or a later start for the big clubs). */
export function entryRound(cup, id) {
  const sid = String(id);
  if (cup?.late?.ids?.some((x) => String(x) === sid)) return cup.rounds[cup.late.at] || null;
  return cup?.rounds?.[1] || null;
}

/**
 * The midweeks the domestic cups can take from a club this season: every round
 * from the one it comes in at until it is out (`open`: only rounds not drawn yet).
 */
export function cupWeeksOf(state, id, { open = false } = {}) {
  const sid = String(id);
  const out = new Set();
  for (const c of domesticCups(state)) {
    if (c.winner != null || sid in (c.exitedIn || {}) || !(c.alive || []).some((x) => String(x) === sid)) continue;
    const early = (c.rounds?.[0]?.byes || []).some((x) => String(x) === sid);
    const from = early ? (entryRound(c, sid)?.index ?? 0) : 0;
    for (const r of c.rounds || []) if (r.index >= from && !(open && r.drawn)) [r.week, r.week2].forEach((w) => w && out.add(w));
  }
  return out;
}

const pairUp = (cup, ids) => {
  const lv = (id) => cup.levels?.[String(id)] || 1;
  const out = [];
  for (let k = 0; k + 1 < ids.length; k += 2) out.push(cupHome(cup.rule, ids[k], ids[k + 1], lv));
  return out;
};

/** Pick the televised tie: the user's tie often, otherwise the biggest clubs. */
function pickTv(state, ties) {
  if (!ties.length) return null;
  const mine = ties.find((t) => t.homeTeam === state.playerTeam || t.awayTeam === state.playerTeam);
  if (mine && Math.random() < 0.4) return mine.id;
  const rep = (id) => state.teams.find((t) => t.id === id && !t.guest)?.reputation || ratingOf(state, id);
  return [...ties].sort((a, b) => rep(b.homeTeam) + rep(b.awayTeam) - (rep(a.homeTeam) + rep(a.awayTeam)))[0].id;
}

/** Clubs a cup lets in late, by why: { euro, superCup } sets of ids. */
function entryGroups(state, country) {
  const w = state.world;
  const ids = (list) => new Set((list || []).map(String));
  return {
    euro: ids(Object.values(w?.europe?.comps || {}).flatMap((c) => c.order || [])),
    superCup: ids(w?.superCups?.list?.[country]?.seeds),
  };
}

/** A fresh cup for the current season with the first round drawn (`slot`: which of the two). */
export function createCup(state, fromWeek = 1, slot = "cup") {
  // Every club of the nation (European guests aren't in the domestic cup)
  const all = cupEntrants(state);
  if (all.length < 4) return null;
  const country = cupCountry(state);
  const rule = (slot === "leagueCup" ? LEAGUE_CUP_RULES : CUP_RULES)[country] || {};
  const plan = planCup(rule, all, entryGroups(state, country));
  const teams = plan.clubs;
  const n = teams.length;
  const len = getSeasonLength(state);
  const other = slot === "leagueCup" ? state.cup : null;
  const avoid = other?.season === state.currentSeason ? new Set(other.rounds.flatMap((r) => [r.week, r.week2]).filter(Boolean)) : null;
  // (a cup picked up mid-season squeezes its rounds into what is left)
  const weeks = scheduleWeeks(len, plan.rounds.reduce((x, r) => x + r.legs, 0), fromWeek, fromWeek <= 2 ? rule.window : null, avoid);
  let at = 0;
  const rounds = plan.rounds.map((p, i) => ({
    index: i,
    name: p.name,
    week: weeks[at++],
    ...(p.legs === 2 ? { legs: 2, week2: weeks[at++] } : {}),
    ...(p.neutral ? { neutral: true } : {}),
    ...(p.extra ? { extra: true } : {}),
    matchIds: [],
    byes: [],
    drawn: false,
    done: false,
    tvMatchId: null,
  }));
  const cup = {
    season: state.currentSeason,
    name: slot === "leagueCup" ? leagueCupName(state) : cupName(state),
    ...(slot === "leagueCup" ? { slot } : {}),
    ...(rule.lowerHome ? { rule: { lowerHome: rule.lowerHome, lowerHomeFrom: rule.lowerHomeFrom || 0 } } : {}),
    ...(plan.late ? { late: plan.late } : {}),
    rounds,
    alive: teams.map((t) => t.id),
    entrants: n,
    // Division of every entrant, for the draw and the UI ("League One" sides etc.)
    levels: Object.fromEntries(teams.map((t) => [String(t.id), t.level])),
    exitedIn: {},
    winner: null,
    runnerUp: null,
  };
  // First round: the lowest-division (then weakest) clubs play off so the rest
  // of the bracket halves every round; the others have byes or come in later
  const made = roundFixtures(cup, { ...rounds[0], byes: [...(plan.late?.ids || []), ...plan.byes], drawn: true }, pairUp(cup, shuffle(plan.first)), state);
  cup.rounds[0] = { ...made.round, tvMatchId: pickTv(state, made.first) };
  return { cup, matches: made.matches };
}

/** The goals of a second leg's sides over both legs: [home, away] (null for any other match). */
export const aggregateOf = (m) => (m?.firstLeg ? [m.homeScore + (m.firstLeg[String(m.homeTeam)] || 0), m.awayScore + (m.firstLeg[String(m.awayTeam)] || 0)] : null);

/** Who went through with this match (null for a first leg, which decides nothing). */
export function winnerOf(m) {
  if (!m?.played) return null;
  if (m.noShootout && / · 1st leg$/.test(m.round || "")) return null;
  const agg = aggregateOf(m);
  if (agg && agg[0] !== agg[1]) return agg[0] > agg[1] ? m.homeTeam : m.awayTeam;
  if (agg) return m.shootout && m.shootout.home < m.shootout.away ? m.awayTeam : m.homeTeam;
  if (m.homeScore > m.awayScore) return m.homeTeam;
  if (m.awayScore > m.homeScore) return m.awayTeam;
  if (m.shootout) return m.shootout.home > m.shootout.away ? m.homeTeam : m.awayTeam;
  return m.homeTeam;
}

/**
 * Decide a drawn cup tie: extra time where the competition has it, then
 * penalties. Each kick scores ~75% of the time,
 * nudged by the gap in squad quality; sudden death after five each.
 */
export function resolveShootout(match, teams) {
  if (!match?.isCup || match.shootout || (match.noShootout && !match.extraTime)) return match;
  // Played live: the engine already took the shootout kick by kick (engine/shootout.js)
  // and the live view showed it — keep that one, never roll another
  const live = (match.events || []).find((e) => e && e.type === "penalty_shootout" && Number.isFinite(e.home) && Number.isFinite(e.away) && e.home !== e.away);
  if (live) return { ...match, shootout: { home: live.home, away: live.away, ...(live.first ? { first: live.first } : {}), ...(Array.isArray(live.kicks) ? { kicks: live.kicks } : {}) } };
  // Second legs (European ties) are decided on aggregate
  const leg1 = match.firstLeg;
  const level = leg1
    ? match.homeScore + (leg1[String(match.homeTeam)] || 0) === match.awayScore + (leg1[String(match.awayTeam)] || 0)
    : match.homeScore === match.awayScore;
  if (!level) return match;
  // Clubs without a full squad here (lower divisions) use the rating stored on the match
  const str = (id, i) => {
    const t = (teams || []).find((x) => x.id === id);
    return t?.players?.length ? strength(t) : match.simRatings?.[i] ?? 60;
  };
  if (match.extraTime && !match.aet) return resolveShootout(playExtraTime(match, teams, [str(match.homeTeam, 0), str(match.awayTeam, 1)]), teams);
  if (match.noShootout) return match;
  const gap = (str(match.homeTeam, 0) - str(match.awayTeam, 1)) / 100;
  const pH = Math.min(0.9, Math.max(0.6, 0.75 + gap));
  const pA = Math.min(0.9, Math.max(0.6, 0.75 - gap));
  let h = 0;
  let a = 0;
  for (let i = 0; i < 5; i++) {
    if (Math.random() < pH) h++;
    if (Math.random() < pA) a++;
    if (h > a + (5 - i - 1) || a > h + (5 - i - 1)) break;
  }
  let guard = 0;
  while (h === a && guard++ < 20) {
    const sh = Math.random() < pH;
    const sa = Math.random() < pA;
    if (sh) h++;
    if (sa) a++;
  }
  if (h === a) h++;
  return {
    ...match,
    shootout: { home: h, away: a },
    events: [...(match.events || []), { type: "penalty_shootout", minute: 120, team: h > a ? match.homeTeam : match.awayTeam, home: h, away: a }],
  };
}

/** "2-1" / "1-1 (5-4 pens)" from the winner's side. */
export function winnerFirstScore(m, winnerId) {
  const homeWon = winnerId === m.homeTeam;
  const agg = aggregateOf(m);
  const [hs, as] = agg || [m.homeScore, m.awayScore];
  const a = homeWon ? hs : as;
  const b = homeWon ? as : hs;
  const pens = m.shootout ? ` (${homeWon ? m.shootout.home : m.shootout.away}-${homeWon ? m.shootout.away : m.shootout.home} pens)` : m.aet ? " a.e.t." : "";
  return `${a}-${b}${agg ? " on aggregate" : ""}${pens}`;
}

export function cupMatchLabel(m) {
  if (!m?.isCup) return null;
  return `${m.competition || "Cup"} · ${m.round || ""}`.trim();
}

const mail = (state, id, subject, body, extra = {}) => ({
  id,
  subject,
  body,
  type: "cup",
  read: false,
  week: state.currentWeek,
  season: state.currentSeason,
  timestamp: Date.now(),
  ...extra,
});

function pay(state, amount, description) {
  if (!amount) return state;
  const teams = state.teams.map((t) => (t.id === state.playerTeam ? { ...t, budget: (t.budget || 0) + amount } : t));
  const balance = teams.find((t) => t.id === state.playerTeam)?.budget || 0;
  return {
    ...state,
    teams,
    finances: [
      { id: `fin_cup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: "bonus", description, amount, balance, week: state.currentWeek, season: state.currentSeason, timestamp: Date.now() },
      ...(state.finances || []),
    ].slice(0, 400),
  };
}

/**
 * Make sure this season's cup exists; settle completed rounds, pay prizes,
 * and draw the next round. Idempotent — safe to call after every week.
 */
export function progressCup(state) {
  if (!state?.playerTeam || !(state.teams || []).length) return state;
  return progressSlot(progressSlot(state, "cup"), "leagueCup");
}

/** Can a league cup start now? Only with the season: a save picked up later waits for the summer. */
const canStartLeagueCup = (s) => !!LEAGUE_CUP_RULES[cupCountry(s)] && !!s.world?.leagues && (s.currentWeek || 1) <= 1 && !(s.matches || []).some((m) => m.played && !m.isFriendly && m.season === s.currentSeason);

function progressSlot(state, slotKey) {
  const slot = CUP_SLOTS[slotKey];
  let s = state;
  if (!s[slot.field] || s[slot.field].season !== s.currentSeason) {
    if (slotKey === "leagueCup" && !canStartLeagueCup(s)) return s;
    const created = createCup(s, s.currentWeek, slotKey);
    if (!created) return s;
    const { cup, matches } = created;
    s = { ...s, [slot.field]: cup, matches: [...s.matches.filter((m) => m.isFriendly || !(m.isCup && m.season === s.currentSeason && (slotKey === "cup" ? !String(m.id).startsWith("lcup") : isDomesticCupMatch(m, slotKey)))), ...matches] };
    // Dates and kick-offs now, so the draw mail can name them (schedule.js)
    s = scheduleFixtures(s);
    const r0 = cup.rounds[0];
    const mine0 = matches.find((m) => m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam);
    const mine = mine0 && (s.matches.find((m) => m.id === mine0.id) || mine0);
    const opp = mine && findTeam(s, (mine.homeTeam === s.playerTeam ? mine.awayTeam : mine.homeTeam));
    const roundWhen = roundDates(s, r0.matchIds);
    s = {
      ...s,
      mailbox: [
        // Drawn into the first round: an invitation to the draw (draws.js), results inside
        (mine ? (m) => attachDraw(s, m, { source: "cup", season: cup.season, round: 0, ...(cup.slot ? { slot: cup.slot } : {}) }, { title: `${cup.name} ${r0.name} draw` }) : (m) => m)(mail(
          s,
          `${slot.draw}_${cup.season}_0`,
          `${cup.name} draw — ${r0.name}`,
          mine
            ? `You've been drawn ${mine.neutral ? "against" : mine.homeTeam === s.playerTeam ? "at home to" : "away to"} ${opp?.name} in the ${r0.name} (${matchWhen(mine, s.currentSeason)}${venueText(s, mine)}).${r0.tvMatchId === mine.id ? " The match has been picked for live TV!" : ""}`
            : `Your club comes in at the ${entryRound(cup, s.playerTeam)?.name || "next round"} as one of the bigger sides. ${r0.matchIds.length} matches will be played ${roundWhen}.`,
          { data: { ...cupDrawData(s, { cupName: cup.name, roundName: r0.name, week: r0.week, matches, byes: r0.byes || [], tvMatchId: r0.tvMatchId }), when: mine ? matchWhen(mine, s.currentSeason) : null, matchId: mine?.id ?? null } },
        )),
        ...(s.mailbox || []),
      ],
    };
  }

  const wealth = leagueWealth(s.teams);
  let cup = s[slot.field];
  const worth = (n) => Math.round((n * slot.money) / 10000) * 10000;
  const R = cup.rounds.length;
  for (let guard = 0; guard < R; guard++) {
    const ri = cup.rounds.findIndex((r) => r.drawn && !r.done);
    if (ri < 0) break;
    const r = cup.rounds[ri];
    let ms = r.matchIds.map((id) => s.matches.find((m) => m.id === id)).filter(Boolean);
    if (ms.length !== r.matchIds.length || ms.some((m) => !m.played)) break;
    if (r.legs === 2) {
      // Both first legs' scores go onto the second legs, which decide the ties
      const firsts = new Map(ms.map((m, k) => [r.leg2Ids[k], m]));
      if (s.matches.some((m) => firsts.has(m.id) && !m.firstLeg))
        s = { ...s, matches: s.matches.map((m) => { const f1 = firsts.get(m.id); return f1 && !m.firstLeg ? { ...m, firstLeg: { [String(f1.homeTeam)]: f1.homeScore, [String(f1.awayTeam)]: f1.awayScore } } : m; }) };
      ms = r.leg2Ids.map((id) => s.matches.find((m) => m.id === id)).filter(Boolean);
      if (ms.length !== r.matchIds.length || ms.some((m) => !m.played)) break;
    }

    const winners = [];
    const exitedIn = { ...cup.exitedIn };
    const notes = [];
    let myResult = null; // the manager's tie this round, for the mail payload
    for (const m of ms) {
      const w = winnerOf(m);
      const l = w === m.homeTeam ? m.awayTeam : m.homeTeam;
      winners.push(w);
      exitedIn[l] = ri;
      const userIn = m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam;
      if (userIn) {
        if (r.tvMatchId === m.id || (r.legs === 2 && `${r.tvMatchId}_l2` === m.id)) {
          const fee = worth(tvFee(wealth));
          s = pay(s, fee, `${cup.name} TV fee (${r.name})`);
          notes.push(`TV broadcast fee: +${formatBonus(fee)}.`);
        }
        const oppName = findTeam(s, (m.homeTeam === s.playerTeam ? m.awayTeam : m.homeTeam))?.name;
        const score = winnerFirstScore(m, w);
        myResult = cupResultData(s, m, w, winnerFirstScore(m, s.playerTeam)); // our score first
        if (w === s.playerTeam) {
          const prize = worth(roundPrize(wealth, ri, R));
          s = pay(s, prize, `${cup.name} ${r.name} prize money`);
          notes.unshift(`${ri === R - 1 ? "We've won the" : "Through!"} ${ri === R - 1 ? cup.name + "!" : `We beat ${oppName} ${score} in the ${r.name}.`} Prize money: +${formatBonus(prize)}.`);
        } else {
          notes.unshift(`Knocked out of the ${cup.name} by ${oppName} (${score}) in the ${r.name}.`);
        }
      }
    }
    const alive = [...(r.byes || []), ...winners];
    const rounds = cup.rounds.map((x) => (x.index === ri ? { ...x, done: true } : x));
    cup = { ...cup, rounds, alive, exitedIn };

    if (ri === R - 1) {
      const fin = ms[0];
      const champ = winners[0];
      const runner = fin ? (champ === fin.homeTeam ? fin.awayTeam : fin.homeTeam) : null;
      cup = { ...cup, winner: champ, runnerUp: runner };
      const champName = findTeam(s, champ)?.name || "Unknown";
      if (champ === s.playerTeam) {
        const bonus = worth(winnerBonus(wealth));
        s = pay(s, bonus, `${cup.name} winners' bonus`);
        notes.push(`Winners' bonus from the board: +${formatBonus(bonus)}.`);
        // Europa League place and a super cup spot next season (superCups.js)
        const perks = slotKey === "leagueCup" ? leagueCupPerk(s) : require("./superCups").cupWinnerNote(s.world?.meta?.[s.world?.userLeague]?.country, s.realNames !== false && s.world?.realNames !== false);
        if (perks) notes.push(perks);
        s = {
          ...s,
          managerTrust: Math.min(100, (s.managerTrust ?? 65) + (slotKey === "leagueCup" ? 7 : 12)),
          teams: s.teams.map((t) => (t.id === champ ? { ...t, trophies: [...(t.trophies || []), { season: cup.season, name: cup.name }] } : t)),
        };
      }
      s = {
        ...s,
        cupHistory: [...(s.cupHistory || []).filter((h) => h.season !== cup.season || (h.slot || "cup") !== slotKey), { ...(cup.slot ? { slot: cup.slot } : {}), season: cup.season, name: cup.name, winner: champ, winnerName: champName, runnerUp: runner, runnerUpName: findTeam(s, runner)?.name, score: fin ? winnerFirstScore(fin, champ) : "" }].slice(-60),
        mailbox: [
          mail(s, `${slot.final}_${cup.season}`, `${champName} win the ${cup.name}!`, `${notes.length ? notes.join(" ") + "\n\n" : ""}${champName} lifted the ${cup.name} after beating ${findTeam(s, runner)?.name} ${fin ? winnerFirstScore(fin, champ) : ""} in the final.`, { data: cupFinalData(s, { cupName: cup.name, winnerId: champ, runnerUpId: runner, score: fin ? winnerFirstScore(fin, champ) : "", notes }) }),
          ...(s.mailbox || []),
        ],
      };
      break;
    }

    // Draw the next round
    const next = cup.rounds[ri + 1];
    const waiting = cup.late && ri + 1 < cup.late.at ? cup.late.ids : [];
    const drawn = shuffle(waiting.length ? alive.filter((id) => !waiting.includes(id)) : alive);
    const made = roundFixtures(cup, { ...next, drawn: true, byes: [...waiting, ...(drawn.length % 2 === 1 ? [drawn[drawn.length - 1]] : [])] }, pairUp(cup, drawn), s);
    const newMatches = made.matches;
    const nextRound = { ...made.round, tvMatchId: pickTv(s, made.first) };
    cup = { ...cup, rounds: cup.rounds.map((x) => (x.index === ri + 1 ? nextRound : x)) };
    // Dated now (schedule.js), so the draw mail names the day and kick-off
    s = scheduleFixtures({ ...s, matches: [...s.matches, ...newMatches] });

    const mine0 = newMatches.find((m) => m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam);
    const mine = mine0 && (s.matches.find((m) => m.id === mine0.id) || mine0);
    if (mine || notes.length) {
      const opp = mine && findTeam(s, (mine.homeTeam === s.playerTeam ? mine.awayTeam : mine.homeTeam));
      const drawText = mine
        ? `${nextRound.name} draw: ${mine.neutral ? "against" : mine.homeTeam === s.playerTeam ? "home to" : "away at"} ${opp?.name} on ${matchWhen(mine, s.currentSeason)}${venueText(s, mine)}${nextRound.legs === 2 ? `, with the return ${mine.homeTeam === s.playerTeam ? "away" : "at home"} in week ${nextRound.week2}` : ""}.${nextRound.tvMatchId === mine.id ? " The match will be shown live on TV (broadcast fee on the day)." : ""}`
        : "";
      s = {
        ...s,
        mailbox: [(mine ? (m) => attachDraw(s, m, { source: "cup", season: cup.season, round: ri + 1, ...(cup.slot ? { slot: cup.slot } : {}) }, { preface: notes.join(" "), title: `${cup.name} ${nextRound.name} draw` }) : (m) => m)(mail(s, `${slot.draw}_${cup.season}_${ri + 1}`, `${cup.name} — ${mine ? `${nextRound.name} draw` : r.name}`, [notes.join(" "), drawText].filter(Boolean).join("\n\n"), { data: { ...cupDrawData(s, { cupName: cup.name, roundName: nextRound.name, week: nextRound.week, matches: made.first, byes: nextRound.byes || [], tvMatchId: nextRound.tvMatchId, notes, result: myResult && { ...myResult, round: r.name } }), when: mine ? matchWhen(mine, s.currentSeason) : null, matchId: mine?.id ?? null } })), ...(s.mailbox || [])],
      };
    }
  }
  return cup === s[slot.field] ? s : { ...s, [slot.field]: cup };
}

/** What winning the league cup earns, for the cup-final mail. */
function leagueCupPerk(s) {
  return LEAGUE_CUP_RULES[cupCountry(s)]?.euro ? "The cup also earns a Conference League place next season, unless the league or the national cup has already taken us into Europe." : "";
}

/** Bracket data for <BracketView> (rounds not drawn yet become placeholders). */
export function cupBracketRounds(state, slot = "cup") {
  const cup = state[slot];
  if (!cup) return [];
  const byId = new Map((state.matches || []).filter((m) => m.isCup).map((m) => [m.id, m]));
  const R = cup.rounds.length;
  return cup.rounds.map((r, i) => {
    const ties = r.drawn ? r.matchIds.map((id) => byId.get(id)).filter(Boolean) : [];
    if (!ties.length) return { name: r.name, ties: Array.from({ length: Math.max(1, 2 ** (R - 1 - i)) }, () => ({ top: { id: null }, bottom: { id: null }, note: "" })) };
    if (r.legs === 2)
      return {
        name: r.name,
        ties: ties.map((m1, k) => {
          const m2 = byId.get(r.leg2Ids?.[k]);
          const w = winnerOf(m2);
          const sum = (id) => [m1, m2].reduce((x, m) => (m?.played ? (x ?? 0) + (m.homeTeam === id ? m.homeScore : m.awayScore) : x), null);
          const legs = m1.played ? `${m2?.played ? "Agg" : "1st leg"} (${m1.homeScore}-${m1.awayScore}${m2?.played ? `, ${m2.awayScore}-${m2.homeScore}` : ""})` : "";
          return {
            top: { id: m1.homeTeam, score: sum(m1.homeTeam), win: !!w && w === m1.homeTeam },
            bottom: { id: m1.awayTeam, score: sum(m1.awayTeam), win: !!w && w === m1.awayTeam },
            note: [legs, m2?.shootout ? `${m2.shootout.away}-${m2.shootout.home} pens` : decidedText(m2)].filter(Boolean).join(" · "),
          };
        }),
      };
    return {
      name: r.name,
      ties: ties.map((m) => {
        const w = winnerOf(m);
        return {
          top: { id: m.homeTeam, score: m.played ? m.homeScore : null, win: !!w && w === m.homeTeam },
          bottom: { id: m.awayTeam, score: m.played ? m.awayScore : null, win: !!w && w === m.awayTeam },
          note: decidedText(m) || (r.tvMatchId === m.id && !m.played ? "Live on TV" : ""),
        };
      }),
    };
  });
}

/** For UI: rounds with their ties resolved against state.matches. */
export function cupOverview(state, slot = "cup") {
  const cup = state[slot];
  if (!cup) return null;
  const byId = new Map((state.matches || []).filter((m) => m.isCup).map((m) => [m.id, m]));
  const rounds = cup.rounds.map((r) => ({ ...r, ties: r.matchIds.map((id) => byId.get(id)).filter(Boolean), second: (r.leg2Ids || []).map((id) => byId.get(id)).filter(Boolean) }));
  const userAlive = cup.alive.includes(state.playerTeam) && !(state.playerTeam in cup.exitedIn);
  const userExit = cup.exitedIn[state.playerTeam];
  const wealth = leagueWealth(state.teams || []);
  const worth = (n) => Math.round((n * slotOfCup(cup).money) / 10000) * 10000;
  return {
    ...cup,
    rounds,
    userAlive: cup.winner ? cup.winner === state.playerTeam : userAlive,
    userExitRound: userExit != null ? cup.rounds[userExit]?.name : null,
    prizes: cup.rounds.map((r, i) => worth(roundPrize(wealth, i, cup.rounds.length))),
    tvFee: worth(tvFee(wealth)),
    winnerBonus: worth(winnerBonus(wealth)),
  };
}
