/**
 * objectives.js
 *
 * Season objectives: one main board objective (league finish) plus two
 * secondary objectives, each with a cash bonus paid at the end of the season.
 * Before the first league match the manager may swap the secondary
 * objectives for alternatives the board has offered.
 *
 * Harder careers (difficulty.js) get more main objectives (2 on Hard, 3 on
 * Extreme), more secondary ones, and tougher targets for all of them.
 */
import { getBoardObjective, getSeasonLength, groundFailedThisSeason } from "./weekFlow";
import { difficultyOf } from "./difficulty";

const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const round = (v, step) => Math.max(step, Math.round(v / step) * step);

/** Average weekly wage bill of the league's clubs — scales every bonus. */
export function leagueWealth(teams) {
  const bills = (teams || []).map((t) => (t.players || []).reduce((s, p) => s + (p.wage || 0), 0));
  const avg = bills.length ? bills.reduce((a, b) => a + b, 0) / bills.length : 500000;
  return Math.max(150000, avg);
}

function strengthRank(state) {
  const strength = (t) => {
    const top = [...(t.players || [])].sort((a, b) => b.overall - a.overall).slice(0, 16);
    return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
  };
  const ranked = [...state.teams].sort((a, b) => strength(b) - strength(a));
  return { ranked, rank: ranked.findIndex((t) => t.id === state.playerTeam) + 1, n: ranked.length };
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 100000) / 100000;
  };
}

/** Build every possible secondary objective for this club & season. */
function secondaryPool(state, wealth) {
  const { ranked, rank, n } = strengthRank(state);
  const len = getSeasonLength(state);
  const games = Math.max(1, Math.round((len * 2) / Math.max(2, n)) * Math.round(n / 2)) || len;
  const userGames = state.matches.filter((m) => !m.isCup && (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam)).length || games;
  // 1 = strongest squad. A club founded for this career is asked to survive its first
  // season (getBoardObjective), so its other targets are a struggling side's too.
  const founded = state.teams.find((t) => t.id === state.playerTeam)?.isCustom && (state.currentSeason || 1) <= 1;
  const quality = Math.min(founded ? 0.3 : 1, 1 - (rank - 1) / Math.max(1, n - 1));
  const rival = ranked[rank - 2] || ranked[rank]; // the club just above (or below)
  const pool = [];
  // Bonuses are a few weeks of the league's average wage bill at most: a
  // sweetener, not a second income (all scale with the league's money)
  const fixed = (mult) => round(wealth * mult * 0.4, 50000);

  pool.push({ type: "per_goal", rate: round(wealth * 0.02, 5000), label: (o) => `${money(o.rate)} for every league goal` });
  pool.push({ type: "per_clean_sheet", rate: round(wealth * 0.06, 5000), label: (o) => `${money(o.rate)} per clean sheet` });
  pool.push({ type: "per_win", rate: round(wealth * 0.05, 5000), label: (o) => `${money(o.rate)} per league win` });
  pool.push({ type: "per_assist", rate: round(wealth * 0.015, 5000), label: (o) => `${money(o.rate)} for every assist` });
  pool.push({
    type: "goals_target",
    target: Math.round(userGames * (1.05 + quality * 0.95)),
    bonus: fixed(2.2),
    label: (o) => `Score ${o.target}+ league goals`,
  });
  pool.push({
    type: "clean_sheets_target",
    target: Math.max(4, Math.round(userGames * (0.14 + quality * 0.22))),
    bonus: fixed(2),
    label: (o) => `Keep ${o.target}+ clean sheets`,
  });
  pool.push({
    type: "points_target",
    target: Math.round(userGames * (1.05 + quality * 1.15)),
    bonus: fixed(2.5),
    label: (o) => `Collect ${o.target}+ points`,
  });
  pool.push({
    type: "concede_max",
    target: Math.round(userGames * (1.55 - quality * 0.65)),
    bonus: fixed(2),
    label: (o) => `Concede fewer than ${o.target} league goals`,
  });
  pool.push({
    type: "youth_apps",
    target: Math.max(8, Math.round(userGames * 0.5)),
    bonus: fixed(1.6),
    label: (o) => `Give U21 players ${o.target}+ appearances`,
  });
  pool.push({
    type: "top_scorer",
    target: Math.max(8, Math.round(userGames * (0.28 + quality * 0.22))),
    bonus: fixed(1.5),
    label: (o) => `Have a player score ${o.target}+ league goals`,
  });
  pool.push({
    type: "home_unbeaten",
    target: Math.max(1, Math.round(userGames / 2 * (0.4 - quality * 0.3))),
    bonus: fixed(2),
    label: (o) => (o.target <= 1 ? "Lose no more than 1 home league game" : `Lose no more than ${o.target} home league games`),
  });
  if (rival) {
    pool.push({
      type: "finish_above",
      rivalId: rival.id,
      rivalName: rival.name,
      bonus: fixed(1.8),
      label: (o) => `Finish above ${o.rivalName}`,
    });
  }
  return pool;
}

/** Objectives that can be a second or third main one on Hard and Extreme. */
const MAIN_TYPES = ["cup_wins", "points_target", "finish_above", "concede_max", "goals_target", "home_unbeaten", "clean_sheets_target"];
const LOWER_IS_BETTER = new Set(["concede_max", "home_unbeaten"]);
/** A target pulled up (or down) by the difficulty's squeeze. */
function squeezed(o, squeeze) {
  if (!squeeze || o.target == null) return o;
  const by = LOWER_IS_BETTER.has(o.type) ? 1 - squeeze : 1 + squeeze;
  return { ...o, target: Math.max(1, Math.round(o.target * by)) };
}
/** What meeting or missing main objective number `i` (0 = the league one) does to board confidence. */
export const mainTrust = (i) => (i === 0 ? { met: 10, missed: -15 } : { met: 5, missed: -8 });

function finalize(obj, i, main = false) {
  const { label, ...rest } = obj;
  return { ...rest, id: `${obj.type}_${i}`, main, label: label(obj) };
}

/**
 * Generate the board's objectives for the season that `state` is in.
 * @returns {{ season, list, alternatives }}
 */
export function generateSeasonObjectives(state) {
  if (!state?.playerTeam || !state.teams?.length) return null;
  const wealth = leagueWealth(state.teams);
  const board = getBoardObjective(state);
  const rand = hashSeed(`${state.playerTeam}|${state.currentSeason}|${state.leagueData?.leagueId || ""}`);

  const difficulty = board.target <= 1 ? 1.6 : board.target <= 4 ? 1.3 : board.target <= 7 ? 1.1 : 1;
  const main = finalize(
    {
      type: "league_position",
      target: board.target,
      // Promotion places: the ground must pass the inspection too (grading.js)
      promotion: !!board.promotion,
      bonus: round(wealth * 2 * difficulty, 50000),
      label: () => (board.target === 1 ? "Win the league" : `${board.label} (${ord(board.target)} or better)`),
    },
    0,
    true,
  );

  const D = difficultyOf(state);
  const pool = secondaryPool(state, wealth).map((o) => squeezed(o, D.squeeze));
  // shuffle deterministically per season
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const perUnit = pool.filter((p) => p.type.startsWith("per_"));
  const thresholds = pool.filter((p) => !p.type.startsWith("per_"));
  // More main objectives on the harder levels, each worth half as much again
  const mains = [];
  if (D.mains > 1) {
    const cupTies = D.mains >= 3 ? 3 : 2;
    const cup = { type: "cup_wins", target: cupTies, bonus: round(wealth * 1.4, 50000), label: (o) => `Win ${o.target} domestic cup ties` };
    const options = [...(state.world ? [cup] : []), ...thresholds].filter((o) => MAIN_TYPES.includes(o.type));
    const off = Math.floor(rand() * options.length);
    for (let k = 0; k < options.length && mains.length < D.mains - 1; k++) mains.push(options[(off + k) % options.length]);
  }
  const free = thresholds.filter((o) => !mains.includes(o));
  const picked = [perUnit[0], free[0], free[1], perUnit[1]].slice(0, D.extras);
  const perLeft = perUnit.slice(D.extras >= 4 ? 2 : 1);
  const rest = [...perLeft.slice(0, 2), ...free.slice(Math.min(2, D.extras - 1)).slice(0, 3)];
  return {
    season: state.currentSeason,
    difficulty: D.id,
    list: [main, ...mains.map((o, i) => finalize({ ...o, bonus: round((o.bonus || 0) * 1.5, 50000) }, `m${i + 1}`, true)), ...picked.map((o, i) => finalize(o, i + 1))],
    alternatives: rest.map((o, i) => finalize(o, i + 10)),
  };
}

const count = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

function money(v) {
  if (v >= 1e6) return `$${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (v >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${v}`;
}

/** Season-to-date numbers needed by every objective type. */
function seasonFacts(state) {
  const me = state.playerTeam;
  const mine = (state.matches || []).filter((m) => m.played && !m.isCup && (m.homeTeam === me || m.awayTeam === me));
  let goals = 0;
  let conceded = 0;
  let wins = 0;
  let cleanSheets = 0;
  let homeLosses = 0;
  for (const m of mine) {
    const home = m.homeTeam === me;
    const f = home ? m.homeScore : m.awayScore;
    const a = home ? m.awayScore : m.homeScore;
    goals += f;
    conceded += a;
    if (f > a) wins++;
    if (a === 0) cleanSheets++;
    if (home && f < a) homeLosses++;
  }
  const team = state.teams.find((t) => t.id === me);
  const season = state.currentSeason;
  const st = (p) => p.statistics?.[season] || {};
  const assists = (team?.players || []).reduce((s, p) => s + (st(p).assists || 0), 0);
  const youthApps = (team?.players || []).filter((p) => (p.age || 30) <= 21).reduce((s, p) => s + (st(p).appearances || 0), 0);
  const topScorer = Math.max(0, ...(team?.players || []).map((p) => st(p).goals || 0));
  const sorted = [...(state.league || [])].sort(
    (a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor,
  );
  const pos = sorted.findIndex((e) => e.teamId === me) + 1;
  const points = sorted.find((e) => e.teamId === me)?.points || 0;
  // Every league fixture played: the standings are final ("Finished 2nd", not "Currently 2nd")
  const fixtures = (state.matches || []).filter((m) => !m.isCup && (m.homeTeam === me || m.awayTeam === me));
  const seasonOver = fixtures.length > 0 && fixtures.every((m) => m.played);
  // Domestic cup ties won (the national cup and the league cup), shoot-outs too
  const cupNames = [state.cup?.name, state.leagueCup?.name].filter(Boolean);
  const cupWins = (state.matches || []).filter((m) => {
    if (!m.played || !m.isCup || !cupNames.includes(m.competition) || (m.homeTeam !== me && m.awayTeam !== me)) return false;
    const home = m.homeTeam === me;
    const f = (home ? m.homeScore : m.awayScore) + (m.shootout ? (home ? m.shootout.home : m.shootout.away) / 100 : 0);
    const a = (home ? m.awayScore : m.homeScore) + (m.shootout ? (home ? m.shootout.away : m.shootout.home) / 100 : 0);
    return f > a;
  }).length;
  return { cupWins, goals, conceded, wins, cleanSheets, homeLosses, assists, youthApps, topScorer, pos, points, sorted, played: mine.length, seasonOver };
}

/**
 * Progress of an objective right now.
 * @returns {{ current, display, pct, achieved, failed, payout }}
 *   achieved — would be paid if the season ended now
 */
export function evaluateObjective(state, obj, facts = seasonFacts(state)) {
  const f = facts;
  const pctOf = (cur, tgt) => Math.max(0, Math.min(1, tgt ? cur / tgt : 0));
  switch (obj.type) {
    case "league_position": {
      // A promotion ask can't be met once the ground has failed its inspection: the club can't go up
      if ((obj.promotion ?? /promotion|play-offs/i.test(String(obj.label || ""))) && groundFailedThisSeason(state)) {
        const up = state.grading?.upName || "the division above";
        return { current: f.pos, display: `${f.seasonOver ? "Finished" : "Currently"} ${ord(f.pos)}, but the ground failed the inspection for ${up}`, pct: 0, achieved: false, failed: true, settled: true, payout: 0, groundBlocked: true };
      }
      const achieved = f.played > 0 && f.pos > 0 && f.pos <= obj.target;
      return { current: f.pos, display: f.played ? `${f.seasonOver ? "Finished" : "Currently"} ${ord(f.pos)}` : "Season not started", pct: f.played && f.pos ? pctOf(obj.target, f.pos) : 0, achieved, failed: f.seasonOver && !achieved, settled: f.seasonOver, payout: achieved ? obj.bonus : 0 };
    }
    case "per_goal":
      return { current: f.goals, display: `${count(f.goals, "goal")} → ${money(f.goals * obj.rate)}`, pct: 1, achieved: f.goals > 0, payout: f.goals * obj.rate };
    case "per_clean_sheet":
      return { current: f.cleanSheets, display: `${count(f.cleanSheets, "clean sheet")} → ${money(f.cleanSheets * obj.rate)}`, pct: 1, achieved: f.cleanSheets > 0, payout: f.cleanSheets * obj.rate };
    case "per_win":
      return { current: f.wins, display: `${count(f.wins, "win")} → ${money(f.wins * obj.rate)}`, pct: 1, achieved: f.wins > 0, payout: f.wins * obj.rate };
    case "per_assist":
      return { current: f.assists, display: `${count(f.assists, "assist")} → ${money(f.assists * obj.rate)}`, pct: 1, achieved: f.assists > 0, payout: f.assists * obj.rate };
    case "goals_target":
      return thresholdUp(f.goals, obj, "goals");
    case "clean_sheets_target":
      return thresholdUp(f.cleanSheets, obj, "clean sheets");
    case "points_target":
      return thresholdUp(f.points, obj, "pts");
    case "youth_apps":
      return thresholdUp(f.youthApps, obj, "U21 apps");
    case "cup_wins":
      return thresholdUp(f.cupWins || 0, obj, "cup ties won");
    case "top_scorer":
      return thresholdUp(f.topScorer, obj, "goals (best player)");
    case "concede_max": {
      // (nothing is earned before a ball is kicked: "bonus if the season ended now" starts at $0)
      const within = f.conceded < obj.target;
      const achieved = f.played > 0 && within;
      return { current: f.conceded, display: `${f.conceded} conceded (limit ${obj.target - 1})`, pct: pctOf(f.conceded, obj.target), achieved, failed: !within, settled: f.seasonOver || !within, payout: achieved ? obj.bonus : 0, inverse: true };
    }
    case "home_unbeaten": {
      const within = f.homeLosses <= obj.target;
      const achieved = f.played > 0 && within;
      return { current: f.homeLosses, display: `${f.homeLosses} home defeat${f.homeLosses === 1 ? "" : "s"} (limit ${obj.target})`, pct: pctOf(f.homeLosses, obj.target + 1), achieved, failed: !within, settled: f.seasonOver || !within, payout: achieved ? obj.bonus : 0, inverse: true };
    }
    case "finish_above": {
      const rp = f.sorted.findIndex((e) => e.teamId === obj.rivalId) + 1;
      const achieved = f.played > 0 && rp > 0 && f.pos < rp;
      return { current: f.pos, display: f.played ? `You ${ord(f.pos)} · ${obj.rivalName} ${ord(rp)}` : "Season not started", pct: achieved ? 1 : f.played ? 0.4 : 0, achieved, failed: f.seasonOver && !achieved, settled: f.seasonOver, payout: achieved ? obj.bonus : 0 };
    }
    default:
      return { current: 0, display: "", pct: 0, achieved: false, payout: 0 };
  }
}

function thresholdUp(cur, obj, unit) {
  const achieved = cur >= obj.target;
  return { current: cur, display: `${cur}/${obj.target} ${unit}`, pct: Math.min(1, cur / obj.target), achieved, settled: achieved, payout: achieved ? obj.bonus : 0 };
}

export function evaluateAllObjectives(state) {
  const set = state.seasonObjectives;
  if (!set?.list?.length) return [];
  const facts = seasonFacts(state);
  return set.list.map((o) => ({ ...o, progress: evaluateObjective(state, o, facts) }));
}

/** Objectives can be renegotiated until the club plays its first league match. */
export function objectivesLocked(state) {
  const me = state.playerTeam;
  return (state.matches || []).some((m) => m.played && !m.isCup && (m.homeTeam === me || m.awayTeam === me));
}

export function objectiveRewardText(o) {
  if (o.type.startsWith("per_")) return `${money(o.rate)} each`;
  return money(o.bonus);
}

export { money as formatBonus };
