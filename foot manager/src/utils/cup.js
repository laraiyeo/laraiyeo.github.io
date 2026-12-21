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
 * Ties are single matches stored in `state.matches` with `isCup: true` (they
 * never touch the league table); a draw goes straight to penalties.
 *
 * After each round the draw for the next one is made and posted to the inbox.
 * Clubs earn prize money for every round they win, and one tie per round is
 * picked for live TV, which pays a broadcast fee (Local Hero / FM style).
 */
import { leagueWealth, formatBonus } from "./objectives";
import { getSeasonLength } from "./weekFlow";
import { TIER_BY_KEY, countryTiers, fictionalCupName } from "../data/worldLeagues";
import { simulateScore, simulatePens } from "./sim";
import { teamById } from "./teamLookup";

const findTeam = teamById;
import { cupDrawData, cupResultData, cupFinalData } from "./mailReport";
import { scheduleFixtures, matchWhen, matchDateOf, dateLabel, byMatchOrder } from "./schedule";
import { attachDraw } from "./draws";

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

export function cupName(state) {
  // Unlicensed saves never show a real cup brand
  if (state.realNames === false || state.world?.realNames === false) {
    const country = state.world?.meta?.[state.world?.userLeague]?.country || state.leagueData?.country;
    return fictionalCupName(country);
  }
  const country = (state.leagueData?.country || "").toLowerCase();
  for (const [k, v] of Object.entries(CUP_NAMES)) if (country.includes(k)) return v;
  const league = state.leagueData?.leagueName || "";
  if (/premier league|championship|league one|league two/i.test(league)) return "FA Cup";
  if (/la ?liga/i.test(league)) return "Copa del Rey";
  if (/serie a|serie b/i.test(league)) return "Coppa Italia";
  if (/ligue/i.test(league)) return "Coupe de France";
  if (/bundesliga/i.test(league)) return "DFB-Pokal";
  if (/mls|major league soccer/i.test(league)) return "U.S. Open Cup";
  return `${league || "National"} Cup`;
}

export function roundName(teamsInRound) {
  if (teamsInRound <= 2) return "Final";
  if (teamsInRound <= 4) return "Semi-finals";
  if (teamsInRound <= 8) return "Quarter-finals";
  return `Round of ${teamsInRound}`;
}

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
 * other divisions of that nation in the world. [{ id, level, rating }]
 */
export function cupEntrants(state) {
  const own = (state.teams || []).filter((t) => !t.guest);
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
      if (seen.has(sid) || !world.teams?.[sid]) continue;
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
  const [homeScore, awayScore] = simulateScore(rh, ra, Math.random);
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

/** Weeks the rounds are played in, spread across the season. */
function scheduleWeeks(len, R, fromWeek) {
  const start = Math.max(2, fromWeek);
  const end = Math.max(start, len - 2);
  const weeks = [];
  for (let i = 0; i < R; i++) {
    const frac = R === 1 ? 1 : i / (R - 1);
    let w = Math.round(start + 3 + (end - start - 3) * frac);
    if (weeks.length && w <= weeks[weeks.length - 1]) w = weeks[weeks.length - 1] + 1;
    weeks.push(Math.min(len, Math.max(start, w)));
  }
  return weeks;
}

const tieMatch = (cup, r, k, home, away, state) => ({
  ...(state ? { simRatings: [ratingOf(state, home), ratingOf(state, away)] } : {}),
  id: `cup${cup.season}_r${r.index}_${k}`,
  homeTeam: home,
  awayTeam: away,
  homeScore: 0,
  awayScore: 0,
  played: false,
  week: r.week,
  season: cup.season,
  events: [],
  isCup: true,
  competition: cup.name,
  round: r.name,
});

/** Pick the televised tie: the user's tie often, otherwise the biggest clubs. */
function pickTv(state, ties) {
  if (!ties.length) return null;
  const mine = ties.find((t) => t.homeTeam === state.playerTeam || t.awayTeam === state.playerTeam);
  if (mine && Math.random() < 0.4) return mine.id;
  const rep = (id) => state.teams.find((t) => t.id === id && !t.guest)?.reputation || ratingOf(state, id);
  return [...ties].sort((a, b) => rep(b.homeTeam) + rep(b.awayTeam) - (rep(a.homeTeam) + rep(a.awayTeam)))[0].id;
}

/** A fresh cup for the current season with the first round drawn. */
export function createCup(state, fromWeek = 1) {
  // Every club of the nation (European guests aren't in the domestic cup)
  const teams = cupEntrants(state);
  const n = teams.length;
  if (n < 4) return null;
  let size = 1;
  while (size < n) size *= 2;
  const R = Math.round(Math.log2(size));
  const len = getSeasonLength(state);
  const weeks = scheduleWeeks(len, R, fromWeek);
  const rounds = weeks.map((week, i) => ({
    index: i,
    name: roundName(size / 2 ** i),
    week,
    matchIds: [],
    byes: [],
    drawn: false,
    done: false,
    tvMatchId: null,
  }));
  const cup = {
    season: state.currentSeason,
    name: cupName(state),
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
  // of the bracket is a power of two; top-flight sides enter later with byes
  const ties = n === size ? n / 2 : n - size / 2;
  const ranked = [...teams].sort((a, b) => a.level - b.level || b.rating - a.rating).map((t) => t.id);
  const byes = ranked.slice(0, n - ties * 2);
  const players = shuffle(ranked.slice(n - ties * 2));
  const r0 = { ...rounds[0], byes, drawn: true, name: byes.length ? "First Round" : rounds[0].name };
  const matches = [];
  for (let k = 0; k < ties; k++) matches.push(tieMatch(cup, r0, k, players[2 * k], players[2 * k + 1], state));
  r0.matchIds = matches.map((m) => m.id);
  r0.tvMatchId = pickTv(state, matches);
  cup.rounds[0] = r0;
  return { cup, matches };
}

export function winnerOf(m) {
  if (!m?.played) return null;
  if (m.homeScore > m.awayScore) return m.homeTeam;
  if (m.awayScore > m.homeScore) return m.awayTeam;
  if (m.shootout) return m.shootout.home > m.shootout.away ? m.homeTeam : m.awayTeam;
  return m.homeTeam;
}

/**
 * Decide a drawn cup tie on penalties. Each kick scores ~75% of the time,
 * nudged by the gap in squad quality; sudden death after five each.
 */
export function resolveShootout(match, teams) {
  if (!match?.isCup || match.shootout || match.noShootout) return match;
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
  const a = homeWon ? m.homeScore : m.awayScore;
  const b = homeWon ? m.awayScore : m.homeScore;
  const pens = m.shootout ? ` (${homeWon ? m.shootout.home : m.shootout.away}-${homeWon ? m.shootout.away : m.shootout.home} pens)` : "";
  return `${a}-${b}${pens}`;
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
  let s = state;
  if (!s.cup || s.cup.season !== s.currentSeason) {
    const created = createCup(s, s.currentWeek);
    if (!created) return s;
    const { cup, matches } = created;
    s = { ...s, cup, matches: [...s.matches.filter((m) => m.isFriendly || !(m.isCup && m.season === s.currentSeason)), ...matches] };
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
        (mine ? (m) => attachDraw(s, m, { source: "cup", season: cup.season, round: 0 }, { title: `${cup.name} ${r0.name} draw` }) : (m) => m)(mail(
          s,
          `mail_cupdraw_${cup.season}_0`,
          `${cup.name} draw — ${r0.name}`,
          mine
            ? `You've been drawn ${mine.homeTeam === s.playerTeam ? "at home to" : "away to"} ${opp?.name} in the ${r0.name} (${matchWhen(mine, s.currentSeason)}).${r0.tvMatchId === mine.id ? " The match has been picked for live TV!" : ""}`
            : `Your club has a bye into the ${cup.rounds[1]?.name || "next round"} as one of the seeded sides. ${r0.matchIds.length} matches will be played ${roundWhen}.`,
          { data: { ...cupDrawData(s, { cupName: cup.name, roundName: r0.name, week: r0.week, matches, byes: r0.byes || [], tvMatchId: r0.tvMatchId }), when: mine ? matchWhen(mine, s.currentSeason) : null, matchId: mine?.id ?? null } },
        )),
        ...(s.mailbox || []),
      ],
    };
  }

  const wealth = leagueWealth(s.teams);
  let cup = s.cup;
  const R = cup.rounds.length;
  for (let guard = 0; guard < R; guard++) {
    const ri = cup.rounds.findIndex((r) => r.drawn && !r.done);
    if (ri < 0) break;
    const r = cup.rounds[ri];
    const ms = r.matchIds.map((id) => s.matches.find((m) => m.id === id)).filter(Boolean);
    if (ms.length !== r.matchIds.length || ms.some((m) => !m.played)) break;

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
        if (r.tvMatchId === m.id) {
          const fee = tvFee(wealth);
          s = pay(s, fee, `${cup.name} TV fee (${r.name})`);
          notes.push(`TV broadcast fee: +${formatBonus(fee)}.`);
        }
        const oppName = findTeam(s, (m.homeTeam === s.playerTeam ? m.awayTeam : m.homeTeam))?.name;
        const score = winnerFirstScore(m, w);
        myResult = cupResultData(s, m, w, winnerFirstScore(m, s.playerTeam)); // our score first
        if (w === s.playerTeam) {
          const prize = roundPrize(wealth, ri, R);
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
        const bonus = winnerBonus(wealth);
        s = pay(s, bonus, `${cup.name} winners' bonus`);
        notes.push(`Winners' bonus from the board: +${formatBonus(bonus)}.`);
        // Europa League place and a super cup spot next season (superCups.js)
        const perks = require("./superCups").cupWinnerNote(s.world?.meta?.[s.world?.userLeague]?.country, s.realNames !== false && s.world?.realNames !== false);
        if (perks) notes.push(perks);
        s = {
          ...s,
          managerTrust: Math.min(100, (s.managerTrust ?? 65) + 12),
          teams: s.teams.map((t) => (t.id === champ ? { ...t, trophies: [...(t.trophies || []), { season: cup.season, name: cup.name }] } : t)),
        };
      }
      s = {
        ...s,
        cupHistory: [...(s.cupHistory || []).filter((h) => h.season !== cup.season), { season: cup.season, name: cup.name, winner: champ, winnerName: champName, runnerUp: runner, runnerUpName: findTeam(s, runner)?.name, score: fin ? winnerFirstScore(fin, champ) : "" }].slice(-30),
        mailbox: [
          mail(s, `mail_cupfinal_${cup.season}`, `${champName} win the ${cup.name}!`, `${notes.length ? notes.join(" ") + "\n\n" : ""}${champName} lifted the ${cup.name} after beating ${findTeam(s, runner)?.name} ${fin ? winnerFirstScore(fin, champ) : ""} in the final.`, { data: cupFinalData(s, { cupName: cup.name, winnerId: champ, runnerUpId: runner, score: fin ? winnerFirstScore(fin, champ) : "", notes }) }),
          ...(s.mailbox || []),
        ],
      };
      break;
    }

    // Draw the next round
    const next = cup.rounds[ri + 1];
    const drawn = shuffle(alive);
    const nextRound = { ...next, drawn: true, matchIds: [], byes: [] };
    const newMatches = [];
    for (let k = 0; k + 1 < drawn.length; k += 2) newMatches.push(tieMatch(cup, nextRound, k / 2, drawn[k], drawn[k + 1], s));
    if (drawn.length % 2 === 1) nextRound.byes = [drawn[drawn.length - 1]];
    nextRound.matchIds = newMatches.map((m) => m.id);
    nextRound.tvMatchId = pickTv(s, newMatches);
    cup = { ...cup, rounds: cup.rounds.map((x) => (x.index === ri + 1 ? nextRound : x)) };
    // Dated now (schedule.js), so the draw mail names the day and kick-off
    s = scheduleFixtures({ ...s, matches: [...s.matches, ...newMatches] });

    const mine0 = newMatches.find((m) => m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam);
    const mine = mine0 && (s.matches.find((m) => m.id === mine0.id) || mine0);
    if (mine || notes.length) {
      const opp = mine && findTeam(s, (mine.homeTeam === s.playerTeam ? mine.awayTeam : mine.homeTeam));
      const drawText = mine
        ? `${nextRound.name} draw: ${mine.homeTeam === s.playerTeam ? "home to" : "away at"} ${opp?.name} on ${matchWhen(mine, s.currentSeason)}.${nextRound.tvMatchId === mine.id ? " The match will be shown live on TV (broadcast fee on the day)." : ""}`
        : "";
      s = {
        ...s,
        mailbox: [(mine ? (m) => attachDraw(s, m, { source: "cup", season: cup.season, round: ri + 1 }, { preface: notes.join(" "), title: `${cup.name} ${nextRound.name} draw` }) : (m) => m)(mail(s, `mail_cupdraw_${cup.season}_${ri + 1}`, `${cup.name} — ${mine ? `${nextRound.name} draw` : r.name}`, [notes.join(" "), drawText].filter(Boolean).join("\n\n"), { data: { ...cupDrawData(s, { cupName: cup.name, roundName: nextRound.name, week: nextRound.week, matches: newMatches, byes: nextRound.byes || [], tvMatchId: nextRound.tvMatchId, notes, result: myResult && { ...myResult, round: r.name } }), when: mine ? matchWhen(mine, s.currentSeason) : null, matchId: mine?.id ?? null } })), ...(s.mailbox || [])],
      };
    }
  }
  return { ...s, cup };
}

/** Bracket data for <BracketView> (rounds not drawn yet become placeholders). */
export function cupBracketRounds(state) {
  const cup = state.cup;
  if (!cup) return [];
  const byId = new Map((state.matches || []).filter((m) => m.isCup).map((m) => [m.id, m]));
  const R = cup.rounds.length;
  return cup.rounds.map((r, i) => {
    const ties = r.drawn ? r.matchIds.map((id) => byId.get(id)).filter(Boolean) : [];
    if (!ties.length) return { name: r.name, ties: Array.from({ length: Math.max(1, 2 ** (R - 1 - i)) }, () => ({ top: { id: null }, bottom: { id: null }, note: "" })) };
    return {
      name: r.name,
      ties: ties.map((m) => {
        const w = winnerOf(m);
        return {
          top: { id: m.homeTeam, score: m.played ? m.homeScore : null, win: !!w && w === m.homeTeam },
          bottom: { id: m.awayTeam, score: m.played ? m.awayScore : null, win: !!w && w === m.awayTeam },
          note: m.shootout ? `${m.shootout.home}-${m.shootout.away} pens` : r.tvMatchId === m.id && !m.played ? "Live on TV" : "",
        };
      }),
    };
  });
}

/** For UI: rounds with their ties resolved against state.matches. */
export function cupOverview(state) {
  const cup = state.cup;
  if (!cup) return null;
  const byId = new Map((state.matches || []).filter((m) => m.isCup).map((m) => [m.id, m]));
  const rounds = cup.rounds.map((r) => ({ ...r, ties: r.matchIds.map((id) => byId.get(id)).filter(Boolean) }));
  const userAlive = cup.alive.includes(state.playerTeam) && !(state.playerTeam in cup.exitedIn);
  const userExit = cup.exitedIn[state.playerTeam];
  const wealth = leagueWealth(state.teams || []);
  return {
    ...cup,
    rounds,
    userAlive: cup.winner ? cup.winner === state.playerTeam : userAlive,
    userExitRound: userExit != null ? cup.rounds[userExit]?.name : null,
    prizes: cup.rounds.map((r, i) => roundPrize(wealth, i, cup.rounds.length)),
    tvFee: tvFee(wealth),
    winnerBonus: winnerBonus(wealth),
  };
}
