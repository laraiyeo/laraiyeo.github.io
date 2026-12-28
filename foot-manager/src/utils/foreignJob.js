/**
 * foreignJob.js — taking a job in another league (another country or another
 * division) in the middle of a season, after a sacking.
 *
 * The career's league switches on the spot:
 *   • the league the manager leaves goes back to the world simulation with
 *     the results it really had (world.js: `fx` keeps its fixture order,
 *     `res` its results, its table as played), its clubs' squads go back to
 *     the world's player pool;
 *   • the new league becomes the career's: its clubs get full squads from the
 *     database (loaded by the caller: `rows`), its fixtures are the world's
 *     own (the rounds played so far keep the results the world gave them, the
 *     rest are the manager's to play, in the same weeks of the season), and
 *     the players keep the league numbers the world gave them so far;
 *   • the domestic cup: in the same country nothing changes (every division
 *     is in it). Abroad, the cup left behind becomes a world cup and the new
 *     nation's cup becomes the career's, with the rounds played so far;
 *   • Europe: the old club's European fixtures are dropped (the world plays
 *     its campaign out); if the new club is still in a European competition,
 *     its remaining matchdays or knockout legs become the manager's.
 * Pure (no database access): `deps` brings gameState's team builders.
 */
import { leaguePairs, replayLeague, leagueRounds, tierDestinations } from "./world";
import { roundWeek, worldPlayerLines, worldPoolReady } from "./worldSim";
import { withWorldHistory } from "./careerStats";
import { cupAt, cupRoundName, cupRoundPairs, leaguePhaseRounds, euroTable } from "./competitions";
import { CUP_RULES } from "../data/cupRules";
import { euroWeeks, euroMatchId } from "./europeFlow";
import { getSeasonLength } from "./weekFlow";
import { scheduleFixtures } from "./schedule";
import { handOverOldClub } from "./jobSecurity";
import { countryTiers } from "../data/worldLeagues";

const str = (v) => (v == null ? "" : String(v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isLeagueMatch = (m) => m && !m.isCup && !m.isFriendly && !m.isPlayoff && !m.isSuperCup;

/** The world league a club plays in now (null for the career's own league or an unknown club). */
export function foreignLeagueOf(state, teamId) {
  const world = state?.world;
  if (!world?.leagues) return null;
  const id = str(teamId);
  return Object.keys(world.leagues).find((k) => k !== world.userLeague && (world.leagues[k].teams || []).some((x) => str(x) === id)) || null;
}

/** Database club ids whose squads the move needs (every club of the new league). */
export function foreignJobNeeds(state, teamId) {
  const key = foreignLeagueOf(state, teamId);
  if (!key) return { key: null, dbIds: [] };
  const teams = state.world.teams || {};
  const dbIds = state.world.leagues[key].teams.map((id) => teams[str(id)]?.dbId).filter((x) => x != null);
  return { key, dbIds };
}

// ── The league left behind: back to the world, with its real results ───────

function oldLeagueToWorld(state) {
  const world = state.world;
  const key = world.userLeague;
  const lg = world.leagues[key];
  const ids = (lg?.teams || []).map(str);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const season = state.currentSeason;
  const matches = (state.matches || []).filter((m) => isLeagueMatch(m) && (m.season ?? season) === season && idx.has(str(m.homeTeam)) && idx.has(str(m.awayTeam)));
  const weeks = [...new Set(matches.map((m) => m.week || 1))].sort((a, b) => a - b);
  const fx = [];
  const res = {};
  weeks.forEach((w, r) => {
    const round = matches.filter((m) => (m.week || 1) === w);
    fx.push(round.map((m) => [idx.get(str(m.homeTeam)), idx.get(str(m.awayTeam))]));
    round.forEach((m, i) => {
      if (m.played) res[`${r}|${i}`] = [m.homeScore || 0, m.awayScore || 0];
    });
  });
  // Rounds fully played so far; a result already in a later round waits in `res`
  let played = 0;
  while (played < fx.length && fx[played].every((_, i) => res[`${played}|${i}`])) played++;
  const table = Object.fromEntries(ids.map((id) => [id, { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: "" }]));
  for (let r = 0; r < played; r++) {
    fx[r].forEach(([hi, ai], i) => {
      const [hg, ag] = res[`${r}|${i}`];
      const upd = (id, gf, ga) => {
        const row = { ...table[id] };
        row.p++;
        row.gf += gf;
        row.ga += ga;
        const x = gf > ga ? "W" : gf === ga ? "D" : "L";
        if (x === "W") {
          row.w++;
          row.pts += 3;
        } else if (x === "D") {
          row.d++;
          row.pts++;
        } else row.l++;
        row.form = (row.form + x).slice(-5);
        table[id] = row;
      };
      upd(ids[hi], hg, ag);
      upd(ids[ai], ag, hg);
    });
  }
  // A full season of fixtures or the world's own schedule (a save without them)
  // (a league still to split keeps the rounds drawn so far; world.playRound draws the rest)
  const fmt = state.leagueFormat?.season === season ? state.leagueFormat : null;
  const waiting = fmt?.splitAt && !fmt.splitDone;
  if (fmt?.splitDone) for (const e of state.league || []) if (table[str(e.teamId)]) table[str(e.teamId)].split = e.split;
  const full = fx.length === (waiting ? fmt.splitAt : fmt?.rounds || leagueRounds(lg));
  return full ? { ...lg, key, teams: ids, rr: 2, fx, res, played, table, results: [], ...(fmt ? { rounds: fmt.rounds, ...(fmt.splitAt ? { splitAt: fmt.splitAt } : {}) } : {}) } : { ...lg, key, teams: ids, played: Math.min(played, lg?.played || played), table };
}

// ── Cups ─────────────────────────────────────────────────────────────────────

const winnerOfMatch = (m) => {
  if (!m?.played) return null;
  if (m.homeScore > m.awayScore) return str(m.homeTeam);
  if (m.awayScore > m.homeScore) return str(m.awayTeam);
  if (m.shootout) return str(m.shootout.home > m.shootout.away ? m.homeTeam : m.awayTeam);
  return str(m.homeTeam);
};

/** The career's cup as a world nations' cup (competitions.js shape), to be played on by the world. */
function careerCupToWorld(state, country, flag) {
  const cup = state.cup;
  if (!cup || cup.season !== state.currentSeason) return null;
  const byId = new Map((state.matches || []).filter((m) => m.isCup && !m.isEuro).map((m) => [m.id, m]));
  const rounds = cup.rounds.map((r) => {
    const ties = (r.drawn ? r.matchIds : []).map((id) => byId.get(id)).filter(Boolean).map((m) => {
      const t = { h: str(m.homeTeam), a: str(m.awayTeam) };
      if (m.played) {
        t.hg = m.homeScore;
        t.ag = m.awayScore;
        t.p = m.shootout ? [m.shootout.home, m.shootout.away] : null;
        t.w = winnerOfMatch(m);
        if (m.aet) t.x = true;
      }
      return t;
    });
    if (r.legs === 2)
      ties.forEach((t, k) => {
        // Both legs from the first home side's view; the world plays a leg still to come
        const m1 = byId.get(r.matchIds[k]);
        const m2 = byId.get(r.leg2Ids?.[k]);
        ["hg", "ag", "p", "w", "x"].forEach((f) => delete t[f]);
        t.g = [...(m1?.played ? [[m1.homeScore, m1.awayScore]] : []), ...(m1?.played && m2?.played ? [[m2.awayScore, m2.homeScore]] : [])];
        if (t.g.length < 2) return;
        t.hg = t.g[0][0] + t.g[1][0];
        t.ag = t.g[0][1] + t.g[1][1];
        if (m2.aet) t.x = true;
        t.p = m2.shootout ? [m2.shootout.away, m2.shootout.home] : null;
        t.w = t.hg > t.ag || (t.p && t.p[0] > t.p[1]) ? t.h : t.a;
      });
    return { name: r.name, ...(r.legs === 2 ? { legs: 2 } : {}), ...(r.neutral ? { neutral: true } : {}), ...(r.extra ? { extra: true } : {}), ties, ...(r.done ? { done: true } : {}) };
  });
  // The second round draw: the first round's byes and its winners ("#k")
  const r0 = cup.rounds[0];
  const waits = new Set((cup.late?.ids || []).map(str));
  const byes = (r0?.byes || []).map(str).filter((id) => !waits.has(id));
  const slots = byes.length && !cup.rounds[1]?.drawn ? [...byes, ...rounds[0].ties.map((_, k) => `#${k}`)] : null;
  const low = cup.rule ? Object.fromEntries(Object.entries(cup.levels || {}).filter(([, l]) => l > 1)) : null;
  return { country, flag: flag || "", name: cup.name, season: cup.season, entrants: cup.entrants, slots, ...(cup.late ? { late: { at: cup.late.at, ids: cup.late.ids.map(str) } } : {}), ...(low ? { low } : {}), rounds, winner: cup.winner ? str(cup.winner) : null };
}

/** A world nations' cup as the career's cup: the rounds played so far as played ties, the current round drawn. */
function worldCupToCareer(state, wc, sl, ratingOf) {
  if (!wc) return { cup: null, matches: [] };
  const season = state.currentSeason;
  const R = wc.rounds.length;
  const weekOf = (ri) => clamp(Math.ceil(cupAt(ri, R) * sl), 1, sl);
  const lateIds = (wc.late?.ids || []).map(str);
  const matches = [];
  const exitedIn = {};
  let alive = null;
  const rounds = [];
  for (let ri = 0; ri < R; ri++) {
    const wr = wc.rounds[ri];
    // (a second leg the week after: the next round never comes before it)
    const after = ri ? (rounds[ri - 1].week2 || rounds[ri - 1].week) + 1 : 1;
    const r = { index: ri, name: wr.name || cupRoundName(2 ** (R - ri)), week: Math.min(sl, Math.max(weekOf(ri), after)), ...(wr.legs === 2 ? { legs: 2 } : {}), ...(wr.neutral ? { neutral: true } : {}), matchIds: [], byes: [], drawn: false, done: false, tvMatchId: null };
    let ties = wr.ties || [];
    if (!ties.length && ri > 0 && rounds[ri - 1]?.done && !wr.done) {
      // The round after the last one played: drawn now, as the world would
      ties = cupRoundPairs(wc, ri, wc.rounds[ri - 1]).map(([h, a]) => ({ h, a }));
    }
    if (ri === 0 && wc.slots) r.byes = wc.slots.filter((x) => !String(x).startsWith("#")).map(str);
    if (lateIds.length && ri < wc.late.at) r.byes = [...lateIds, ...r.byes];
    if (ties.length) {
      r.drawn = true;
      r.week = Math.max(r.week, wr.done ? 1 : state.currentWeek);
      if (r.legs === 2) {
        r.week2 = Math.min(sl, r.week + 1);
        r.leg2Ids = [];
      }
      ties.forEach((t, k) => {
        if (r.legs === 2) {
          [0, 1].forEach((li) => {
            const [home, away] = li ? [t.a, t.h] : [t.h, t.a];
            const g = t.g?.[li];
            const m = {
              id: `cup${season}_r${ri}_${k}${li ? "_l2" : ""}`,
              homeTeam: str(home),
              awayTeam: str(away),
              homeScore: g ? g[li] : 0,
              awayScore: g ? g[1 - li] : 0,
              played: !!g,
              week: li ? r.week2 : r.week,
              season,
              events: [],
              isCup: true,
              competition: wc.name,
              round: `${r.name} · ${li ? "2nd" : "1st"} leg`,
              simRatings: [ratingOf(home), ratingOf(away)],
              ...(li ? (wr.extra ? { extraTime: true } : {}) : { noShootout: true }),
              ...(li && t.x ? { aet: true } : {}),
              ...(li && t.g?.length ? { firstLeg: { [str(t.h)]: t.g[0][0], [str(t.a)]: t.g[0][1] } } : {}),
              ...(li && t.p ? { shootout: { home: t.p[1], away: t.p[0] } } : {}),
            };
            matches.push(m);
            (li ? r.leg2Ids : r.matchIds).push(m.id);
          });
          if (t.w) exitedIn[str(t.w) === str(t.h) ? str(t.a) : str(t.h)] = ri;
          return;
        }
        const m = {
          id: `cup${season}_r${ri}_${k}`,
          homeTeam: str(t.h),
          awayTeam: str(t.a),
          homeScore: t.hg ?? 0,
          awayScore: t.ag ?? 0,
          played: !!t.w,
          week: r.week,
          season,
          events: [],
          isCup: true,
          competition: wc.name,
          round: r.name,
          simRatings: [ratingOf(t.h), ratingOf(t.a)],
          ...(r.neutral ? { neutral: true } : {}),
          ...(wr.extra ? { extraTime: true } : {}),
          ...(t.x ? { aet: true } : {}),
          ...(t.p ? { shootout: { home: t.p[0], away: t.p[1] } } : {}),
        };
        matches.push(m);
        r.matchIds.push(m.id);
        if (t.w) exitedIn[str(t.w) === str(t.h) ? str(t.a) : str(t.h)] = ri;
      });
    }
    if (wr.done || (ties.length && ties.every((t) => t.w))) {
      r.done = true;
      alive = [...r.byes, ...ties.map((t) => str(t.w))];
    }
    rounds.push(r);
  }
  const ids = new Set(matches.flatMap((m) => [m.homeTeam, m.awayTeam]));
  (rounds[0]?.byes || []).forEach((id) => ids.add(id));
  const rule = CUP_RULES[wc.country];
  const levels = {};
  const tiers = countryTiers(wc.country) || [];
  tiers.forEach((t, li) => (state.world.leagues?.[t.key]?.teams || []).forEach((id) => (levels[str(id)] = levels[str(id)] ?? li + 1)));
  const last = rounds[R - 1];
  const fin = last?.done ? matches.find((m) => m.id === last.matchIds[0]) : null;
  const winner = fin ? winnerOfMatch(fin) : null;
  return {
    cup: {
      season,
      name: wc.name,
      ...(lateIds.length ? { late: { at: wc.late.at, ids: lateIds } } : {}),
      ...(rule?.lowerHome ? { rule: { lowerHome: rule.lowerHome, lowerHomeFrom: rule.lowerHomeFrom || 0 } } : {}),
      rounds,
      alive: alive || [...ids],
      entrants: wc.entrants || ids.size,
      levels,
      exitedIn,
      winner,
      runnerUp: fin ? (winner === str(fin.homeTeam) ? str(fin.awayTeam) : str(fin.homeTeam)) : null,
    },
    matches,
  };
}

// ── Europe ───────────────────────────────────────────────────────────────────

/** The new club's European campaign from where its competition stands (or none). */
function takeOverEurope(s, clubId) {
  const world = s.world;
  const season = s.currentSeason;
  const me = str(clubId);
  if (!world?.europe?.comps || world.europe.season !== season) return { ...s, euro: { season, skipped: true, done: true } };
  const comp = Object.values(world.europe.comps).find((c) => (c.order || []).some((x) => str(x) === me));
  if (!comp) return { ...s, euro: { season, skipped: true, done: true } };
  const weeks = euroWeeks(s, comp);
  const euroMatch = (tag, home, away, week, round, extra = {}) => ({
    id: euroMatchId(season, tag),
    homeTeam: str(home),
    awayTeam: str(away),
    homeScore: 0,
    awayScore: 0,
    played: false,
    week,
    season,
    events: [],
    isCup: true,
    isEuro: true,
    euroKey: comp.key,
    competition: comp.full,
    round,
    ...extra,
  });
  // Never in a week already gone, never two on one date
  let lastWeek = s.currentWeek - 1;
  const when = (w) => {
    const out = Math.max(w || 1, s.currentWeek, lastWeek + 1);
    lastWeek = out;
    return out;
  };
  const fixtures = [];
  const eu = { season, key: comp.key, weeks, phaseDone: false, out: false, done: false, koDone: {}, squadsTried: [], joined: { week: s.currentWeek } };
  if (comp.played < comp.md) {
    const idx = comp.order.findIndex((x) => str(x) === me);
    leaguePhaseRounds(comp.order.length, comp.md).forEach((pairs, md) => {
      if (md < comp.played) return;
      const pair = pairs.find(([h, a]) => h === idx || a === idx);
      if (!pair) return;
      fixtures.push(euroMatch(`md${md}`, comp.order[pair[0]], comp.order[pair[1]], when(weeks.md[md]), `League phase · Matchday ${md + 1}`, { euroStage: "md", euroLeg: md, noShootout: true }));
    });
  } else {
    const table = euroTable(comp, world.teams);
    const pos = table.findIndex((r) => str(r.id) === me) + 1;
    eu.phaseDone = true;
    eu.position = pos;
    if (pos <= 0 || pos > 24) {
      eu.out = true;
      eu.done = true;
    } else {
      for (let si = 0; si < (comp.ko || []).length; si++) {
        const stage = comp.ko[si];
        const t = stage.ties.find((x) => str(x.a) === me || str(x.b) === me);
        if (stage.done || (t && t.w)) {
          if (t && t.w && str(t.w) !== me) {
            eu.out = true;
            eu.done = true;
            break;
          }
          if (stage.done) {
            eu.koDone = { ...eu.koDone, [si]: true };
            continue;
          }
        }
        if (!t) continue;
        // The legs still to play of the tie he's in
        const final = stage.legs.length === 1;
        const wk = weeks.ko[si] || [];
        for (let li = (t.g || []).length; li < stage.legs.length; li++) {
          const leg = final
            ? euroMatch(`ko${si}_l0`, t.a, t.b, when(wk[0]), "Final", { euroStage: si, euroLeg: 0, extraTime: true, neutral: true })
            : li === 0
              ? euroMatch(`ko${si}_l0`, t.b, t.a, when(wk[0]), `${stage.name} · 1st leg`, { euroStage: si, euroLeg: 0, noShootout: true })
              : euroMatch(`ko${si}_l1`, t.a, t.b, when(wk[1]), `${stage.name} · 2nd leg`, { euroStage: si, euroLeg: 1, extraTime: true, ...(t.g?.[0] ? { firstLeg: { [str(t.a)]: t.g[0][0], [str(t.b)]: t.g[0][1] } } : {}) });
          fixtures.push(leg);
        }
        break;
      }
      if (comp.winner) eu.done = true;
    }
  }
  const comps = { ...world.europe.comps, [comp.key]: { ...comp, userId: eu.done ? comp.userId ?? null : me } };
  return { ...s, matches: [...s.matches, ...fixtures], euro: eu, world: { ...world, europe: { ...world.europe, comps } } };
}

// ── The move ─────────────────────────────────────────────────────────────────

/**
 * The manager takes over `teamId` of another league now. `rows` are the
 * database players of that league's clubs (foreignJobNeeds), `deps` gameState's
 * { buildIncomingTeam, generateRandomPlayer, fillSquadGaps }.
 * Returns the state with the new league in place and the manager at the club
 * (the reducer then runs the usual new-job steps: jobSecurity.takeJob).
 */
export function switchLeague(state, teamId, rows = [], deps = {}) {
  const world = state?.world;
  const id = str(teamId);
  const newKey = foreignLeagueOf(state, id);
  if (!world || !newKey || !world.teams?.[id]) return state;
  const season = state.currentSeason;
  const sl = getSeasonLength(state);
  const oldKey = world.userLeague;
  const oldMeta = world.meta?.[oldKey] || {};
  const meta = world.meta?.[newKey] || {};
  const realNames = state.realNames !== false;
  const newLg = world.leagues[newKey];
  const newIds = newLg.teams.map(str);

  // Players of the new league: the league games the world gave them so far
  // (worked out while they are still world players)
  const preLines = new Map();
  if (worldPoolReady()) {
    for (const r of rows || []) {
      const pid = str(r.player_id);
      try {
        const lines = (worldPlayerLines(state, { id: pid })[season] || []).filter((l) => newIds.includes(str(l.t)));
        if (lines.length) preLines.set(pid, lines);
      } catch (e) {
        // (no lines: he starts the career on nought)
      }
    }
  }

  // Hand the old club over (loans home, its European fixtures dropped)
  let s = handOverOldClub(state);

  // 1. The old league back to the world; the new one out of it
  const oldLeague = oldLeagueToWorld(s);
  const leagues = { ...world.leagues, [oldKey]: oldLeague };
  const rep = replayLeague(newLg, world.teams, world.season, newLg.played || 0);
  const nextWorld = { ...s.world, leagues, userLeague: newKey };

  // 2. Squads: the new league's clubs in full, the old league's out
  const oldIds = new Set((world.leagues[oldKey]?.teams || []).map(str));
  const build = (cid) => {
    let t = deps.buildIncomingTeam(world.teams[cid], rows || [], realNames, meta);
    if (deps.fillSquadGaps) t = deps.fillSquadGaps(t, { makePlayer: deps.generateRandomPlayer, season });
    // This season's games first, then his seasons before (the world's, and any
    // spell he had in the career's league: careerStats.withWorldHistory, which
    // skips the season he already has lines for at this club). careerSince:
    // the seasons before are the world's (worldSim.squadAt)
    return {
      ...t,
      players: (t.players || []).map((p) => ({ ...withWorldHistory(state, withThisSeason(p), cid), careerSince: season })),
    };
  };
  // His league games this season, worked out while he was a world player
  const withThisSeason = (p) => {
    const lines = preLines.get(str(p.id));
    if (!lines) return p;
    const sum = (k) => lines.reduce((n, l) => n + (l[k] || 0), 0);
    const own = lines.map(({ est, ...l }) => ({ ...l, sim: 1, pre: 1 }));
    return {
      ...p,
      compStats: { ...(p.compStats || {}), [season]: [...own, ...((p.compStats || {})[season] || [])] },
      statistics: {
        ...(p.statistics || {}),
        [season]: {
          ...(p.statistics?.[season] || {}),
          appearances: sum("ap"),
          goals: sum("g"),
          assists: sum("a"),
          matchRating: sum("rs") / 10,
          matchRatingCount: sum("rc"),
          cleanSheets: sum("cs"),
          goalsAgainst: sum("gc"),
          minutesPlayed: sum("mp"),
          motm: sum("motm"),
          matches: [],
        },
      },
    };
  };

  const incoming = newIds.map(build);
  const guests = (s.teams || []).filter((t) => t.guest && !newIds.includes(str(t.id)) && !oldIds.has(str(t.id)));
  const teams = [...incoming, ...guests];

  // 3. Fixtures: the old league's go, the new league's (world schedule) come in
  const n = newIds.length;
  // (before a split only the rounds drawn so far: playoffs.progressSplit draws the rest)
  const R = newLg.splitAt ? newLg.fx.length : leagueRounds(newLg);
  const planned = leagueRounds(newLg);
  let nextNum = (s.matches || []).reduce((mx, m) => (typeof m.id === "number" ? Math.max(mx, m.id) : mx), 0) + 1000;
  const fixtures = [];
  for (let r = 0; r < R; r++) {
    const pairs = leaguePairs(newLg, r);
    const week = clamp(roundWeek(r, planned, sl), 1, sl);
    pairs.forEach(([hi, ai], i) => {
      const done = r < rep.rounds.length ? rep.rounds[r][i] : null;
      fixtures.push({
        id: nextNum++,
        homeTeam: newIds[hi],
        awayTeam: newIds[ai],
        homeScore: done ? done.hg : 0,
        awayScore: done ? done.ag : 0,
        played: !!done,
        week,
        season,
        events: [],
        ...(done ? { simulated: true } : {}),
      });
    });
  }
  const me = str(state.playerTeam);
  const keepMatch = (m) => {
    if (isLeagueMatch(m) && (m.season ?? season) === season) return false;
    // The old club's European matches of the season (their ids are the new club's to use)
    if (m.isEuro && (m.season ?? season) === season && (str(m.homeTeam) === me || str(m.awayTeam) === me)) return false;
    // The old club's own unplayed fixtures (friendlies, super cup)
    if (!m.played && (str(m.homeTeam) === me || str(m.awayTeam) === me)) return false;
    return true;
  };
  let matches = [...(s.matches || []).filter(keepMatch), ...fixtures];
  const table = newIds.map((cid) => {
    const r = rep.table[cid] || {};
    return { teamId: cid, name: incoming.find((t) => str(t.id) === cid)?.name || world.teams[cid]?.name || cid, played: r.p || 0, won: r.w || 0, drawn: r.d || 0, lost: r.l || 0, goalsFor: r.gf || 0, goalsAgainst: r.ga || 0, goalDifference: (r.gf || 0) - (r.ga || 0), points: r.pts || 0, ...(r.split != null ? { split: r.split } : {}) };
  });

  // 4. The domestic cup: abroad, the old one becomes the world's and the new nation's the career's
  let cup = s.cup;
  let cups = nextWorld.cups;
  let leagueCup = s.leagueCup || null;
  if (oldMeta.country && meta.country && oldMeta.country !== meta.country) {
    const left = careerCupToWorld(s, oldMeta.country, oldMeta.flag);
    const list = { ...(cups?.list || {}) };
    if (left) list[oldMeta.country] = left;
    const wc = list[meta.country] || null;
    delete list[meta.country];
    cups = { ...(cups || { season: world.season }), list };
    matches = matches.filter((m) => !(m.isCup && !m.isEuro && !m.isPlayoff && !m.isSuperCup && (m.season ?? season) === season));
    const rating = (x) => nextWorld.teams?.[str(x)]?.rating ?? 62;
    const conv = worldCupToCareer({ ...s, world: nextWorld }, wc, sl, rating);
    cup = conv.cup;
    leagueCup = null; // (the new country's starts with the next season)
    matches = [...matches, ...conv.matches];
  }

  s = {
    ...s,
    teams,
    matches,
    league: table,
    cup,
    leagueCup,
    playoff: null,
    leagueFormat: newLg.rounds ? { season, rounds: planned, splitAt: newLg.splitAt || null, splitDone: !!newLg.splitAt && newLg.fx.length > newLg.splitAt } : null,
    world: { ...nextWorld, cups },
    leagueData: {
      ...(s.leagueData || {}),
      leagueId: newKey,
      leagueApiId: null,
      leagueName: meta.name || "League",
      leagueShortName: meta.short || "",
      leagueColor: "",
      leagueLogoUrl: "",
      country: meta.country || "",
      level: meta.level || 1,
      tierKey: newKey,
      destinations: tierDestinations(newKey, [], n, nextWorld),
    },
  };
  // 5. Europe: the new club's campaign from where it stands
  s = takeOverEurope(s, id);
  s = scheduleFixtures(s);
  return s;
}
