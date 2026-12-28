/**
 * awards.js — end-of-season awards gala.
 *
 * Every award ranks the top 3 (AWARD_PLACES) of the league (the Golden Ball:
 * of every European top flight in the game — see GOLDEN_BALL_LEAGUES below).
 *
 * Eligibility: the Golden Ball is judged per club spell — a player who moved
 * mid-season is a separate candidate for each club he made enough
 * appearances for, with only that club's stats. Every other award is a league
 * award judged on LEAGUE matches only (cup, European and play-off games
 * don't count; the Golden Ball weighs every competition): a player's whole
 * league season counts (a move to another club
 * of the same league carries his figures over) and he is listed at his
 * current club. Clubs earn prize money for each
 * player who finishes 1st–3rd, and winners get a permanent boost (value,
 * potential, and for the Golden Ball a small overall bump), as in
 * Superkickoff's awards.
 */

import { generatedSquadRows } from "./world";
import { teamById } from "./teamLookup";
import { clubDisplay, seasonSpells, worldSeasonLine, leagueSeasonStats } from "./careerStats";
import { ALL_TIERS, TIER_BY_KEY } from "../data/worldLeagues";
import { worldPoolReady, worldPool, clubSeason, agedPoolRow } from "./worldSim";
import { competitionMatches } from "./cupSim";
import { fakePlayerName } from "./fictional";
import { EURO_COMPS } from "./competitions";
import { leagueChampion, leagueOver, leagueRounds } from "./world";
import { sortStandings } from "./standings";
import { playedForWin } from "./playerTrophies";
import { BASE_YEAR } from "./schedule";
import { leagueLevel } from "./clubScale";

/** Places awarded (and prize money paid) per award: the podium only. */
export const AWARD_PLACES = 3;

/** The leagues the Golden Ball's jury follows: the ten biggest in Europe… */
export const GOLDEN_BALL_COUNTRIES = ["England", "Spain", "Germany", "France", "Italy", "Netherlands", "Portugal", "Belgium", "Turkey", "Scotland"];
/** …and every other country of the game's world that plays in Europe (UEFA): in the pool while the manager works there. */
export const EUROPEAN_COUNTRIES = [
  ...GOLDEN_BALL_COUNTRIES,
  "Greece", "Czechia", "Denmark", "Norway", "Austria", "Switzerland", "Poland", "Sweden", "Croatia", "Ukraine", "Cyprus", "Hungary", "Romania", "Azerbaijan", "Finland", "Ireland",
];

/**
 * The Golden Ball is a European award: its pool is the top flights of the ten
 * biggest European countries (Premier League, LaLiga, Serie A, Bundesliga,
 * Ligue 1, Eredivisie, Primeira Liga, Pro League, Süper Lig, Premiership).
 * Second tiers and below are out, so a manager in a lower division only has
 * candidates for spells at top-flight clubs. Clubs in the manager's league use their
 * real season stats; the others' stars (loaded from the database into
 * `world.stars`, or generated squads as a fallback) get season lines derived
 * from their quality and their club's results in the world table.
 */
export const GOLDEN_BALL_LEAGUES = ALL_TIERS.filter((t) => GOLDEN_BALL_COUNTRIES.includes(t.country) && (t.level || 1) === 1).map((t) => t.key);

/** Stars tracked per club: the top flights' four best, two from lower divisions. */
export const starsPerClub = (key) => ((TIER_BY_KEY[key]?.level || 1) > 1 ? 2 : 4);

/**
 * Version of the `world.stars` pool (worldFlow.ensureAwardStars). v2: every
 * European league (all divisions). v3: European top flights only. Older
 * pools are reloaded.
 */
export const AWARD_STARS_VERSION = 3;

/** True when this season's award stars still have to be loaded. */
export const awardStarsStale = (world) => !!world && (world.stars?.season !== world.season || (world.stars?.v || 1) < AWARD_STARS_VERSION);

/** Golden Ball leagues of this world (a custom top flight counts when its country is European). */
export function goldenBallLeagues(world) {
  if (!world?.leagues) return [];
  return Object.keys(world.leagues).filter((k) => GOLDEN_BALL_LEAGUES.includes(k) || ((world.meta?.[k]?.custom || k === world.userLeague) && EUROPEAN_COUNTRIES.includes(world.meta[k].country) && (world.meta[k].level || 1) === 1));
}

export const AWARD_DEFS = {
  goldenBall: { name: "Golden Ball", short: "Player of the Season", icon: "trophy", color: "#FFD23F", base: 4.0 },
  goldenBoot: { name: "Golden Boot", short: "Top Scorer", icon: "football", color: "#F5B942", base: 3.0 },
  playmaker: { name: "Playmaker Award", short: "Most Assists", icon: "git-network", color: "#4DA3FF", base: 2.2 },
  goldenGlove: { name: "Golden Glove", short: "Most Clean Sheets", icon: "hand-left", color: "#00C7BE", base: 2.0 },
  bestDefender: { name: "Defender of the Season", short: "Best Defender", icon: "shield", color: "#A78BFA", base: 1.8 },
  youngPlayer: { name: "Young Player of the Season", short: "Best U21", icon: "sparkles", color: "#00E08A", base: 1.8 },
};

export const AWARD_ORDER = ["goldenBall", "goldenBoot", "playmaker", "goldenGlove", "bestDefender", "youngPlayer"];

// Prize money share for 1st, 2nd and 3rd
const RANK_SHARE = [1, 0.6, 0.4];
/**
 * Award money as a share of the league's average weekly wage bill: a Golden
 * Ball winner is worth about one week of it to his club, a clean sweep of the
 * gala a few weeks — a pat on the back, not a second income.
 */
export const AWARD_PRIZE_SCALE = 0.25;

/** Clubs of the manager's league (European / cup guests excluded). */
const leagueClubs = (state) => (state.teams || []).filter((x) => !x.guest);

/**
 * League award rows: one per player, his whole season in this league. The
 * season aggregate follows a player through a move to another club in the
 * same league, so his standing carries over; he is shown at his current club.
 * Figures from another league (estimated lines) are never in the aggregate.
 */
function rows(state) {
  const season = state.currentSeason;
  const out = [];
  for (const t of leagueClubs(state)) {
    for (const p of t.players || []) {
      // League matches only: cup, European and play-off games don't count
      const st = leagueSeasonStats(p, season);
      if (!st || !(st.appearances > 0)) continue;
      out.push({
        p,
        team: t,
        apps: st.appearances || 0,
        goals: st.goals || 0,
        assists: st.assists || 0,
        cleanSheets: st.cleanSheets || 0,
        tackles: st.tackles || 0,
        avg: st.matchRatingCount ? st.matchRating / st.matchRatingCount : 6,
      });
    }
  }
  return out;
}

const teamCard = (state, teamId, player) => {
  const live = teamById(state, teamId);
  const d = clubDisplay(state, teamId, player);
  return { id: live?.id ?? teamId, name: d.name, teamColor: d.color, teamLogoUrl: d.logo };
};

/**
 * Golden Ball rows of the manager's league: one per (player, club) spell, each
 * with only the stats he made at that club. A player who moved mid-season can
 * appear once for every club he qualifies with.
 */
function spellRows(state) {
  const season = state.currentSeason;
  const out = [];
  for (const t of leagueClubs(state)) {
    for (const p of t.players || []) {
      if (!(p.statistics?.[season]?.appearances > 0)) continue;
      for (const sp of seasonSpells(p, season, t.id)) {
        out.push({
          p,
          team: String(sp.teamId) === String(t.id) ? t : teamCard(state, sp.teamId, p),
          apps: sp.ap,
          goals: sp.g,
          assists: sp.a,
          avg: sp.rc ? sp.rs / 10 / sp.rc : 6,
        });
      }
    }
  }
  return out;
}

// Generated stars are a pure function of the club (id, rating, nationality, size): cache them
const generatedStars = new Map();

/** A club's stars: loaded database players, else its generated squad's best. */
function clubStars(world, id, team, key) {
  const loaded = world.stars?.byTeam?.[id];
  if (loaded?.length) return loaded;
  const n = starsPerClub(key);
  const ck = `${id}|${team.rating}|${team.nationality}|${n}`;
  let list = generatedStars.get(ck);
  if (!list) {
    list = generatedSquadRows({ team_id: id, avg_overall: (team.rating || 64) - 1.5, nationality: team.nationality, display_name: team.name }, team.nationality)
      .sort((a, b) => b.overall - a.overall)
      .slice(0, n)
      .map((p) => ({ id: String(p.player_id), name: p.short_name, position: p.position, age: p.age, overall: p.overall, face: "" }));
    if (generatedStars.size > 2000) generatedStars.clear();
    generatedStars.set(ck, list);
  }
  return list;
}

/**
 * Season lines for the stars of the other Golden Ball leagues. Stars the
 * manager's league has since signed are skipped here: their spell at the old
 * club was frozen on the day they moved (see frozenWorldRows).
 */
function worldStarRows(state, keys) {
  const world = state.world;
  const season = state.currentSeason;
  const signed = new Set(leagueClubs(state).flatMap((t) => (t.players || []).map((p) => String(p.id))));
  const out = [];
  for (const key of keys) {
    if (key === world.userLeague) continue;
    const lg = world.leagues[key];
    if (!lg) continue;
    for (const id of lg.teams || []) {
      const team = world.teams[id];
      const row = lg.table?.[id];
      if (!team || !row?.p) continue;
      for (const p of clubStars(world, id, team, key)) {
        if (signed.has(String(p.id))) continue;
        const w = worldSeasonLine({ season, key, playerId: p.id, overall: p.overall, position: p.position, row, star: true });
        if (!w) continue;
        out.push({
          p: { id: p.id, name: p.name, position: p.position, age: p.age, playerFaceUrl: p.face || "" },
          team: { id, name: team.name, teamColor: team.color, teamLogoUrl: team.logo },
          league: world.meta?.[key]?.name || key,
          lk: key,
          apps: w.apps,
          minApps: w.minApps,
          goals: w.goals,
          assists: w.assists,
          cleanSheets: 0,
          tackles: 0,
          avg: w.avg,
        });
      }
    }
  }
  return out;
}

/**
 * Spells this season at clubs of the other Golden Ball leagues by players the
 * manager's league has signed since: the figures he took with him (estimated
 * lines), measured against his old club's games so far.
 */
function frozenWorldRows(state, keys) {
  const world = state.world;
  const season = state.currentSeason;
  const out = [];
  for (const t of leagueClubs(state)) {
    for (const p of t.players || []) {
      for (const l of p.compStats?.[season] || []) {
        if (!l.est || !keys.includes(l.lk) || l.lk === world.userLeague || !(l.ap > 0)) continue;
        const club = world.teams?.[String(l.t)];
        const clubGames = world.leagues?.[l.lk]?.table?.[String(l.t)]?.p || l.ap;
        out.push({
          p,
          team: club ? { id: String(l.t), name: club.name, teamColor: club.color, teamLogoUrl: club.logo } : teamCard(state, l.t, p),
          league: world.meta?.[l.lk]?.name || l.n,
          lk: l.lk,
          apps: l.ap,
          minApps: Math.round(clubGames * GOLDEN_BALL_RULES.minAppsShare),
          goals: l.g || 0,
          assists: l.a || 0,
          avg: l.rc ? l.rs / 10 / l.rc : 6,
        });
      }
    }
  }
  return out;
}

/**
 * The simulated part of the cups and European competitions (cupSim.js), per
 * player and club: Map(`${playerId}|${clubId}` → { ap, g, a, rs, rc }). Only
 * what was played out there (events flagged sim) — real matches are already
 * in the players' own statistics.
 */
function simCompTotals(state, keys) {
  const world = state.world;
  const out = new Map();
  if (!worldPoolReady() || !world) return out;
  const myCountry = world.meta?.[world.userLeague]?.country;
  const sources = [];
  const countries = new Set(keys.map((k) => world.meta?.[k]?.country).filter(Boolean));
  if (myCountry) countries.add(myCountry);
  for (const c of countries) sources.push(c === myCountry ? { kind: "domestic" } : { kind: "nations", country: c });
  for (const k of Object.keys(world.europe?.comps || {})) if (world.europe.season === state.currentSeason) sources.push({ kind: "euro", key: k });
  const row = (pid, club) => {
    const k = `${pid}|${club}`;
    if (!out.has(k)) out.set(k, { ap: 0, g: 0, a: 0, rs: 0, rc: 0, C: { g: 0, a: 0 }, E: { g: 0, a: 0 }, euKey: null });
    return out.get(k);
  };
  for (const src of sources) {
    const kind = src.kind === "euro" ? "E" : "C";
    let ms = [];
    try {
      ms = competitionMatches(state, src).matches;
    } catch (e) {
      ms = [];
    }
    for (const m of ms) {
      for (const e of m.events || []) {
        if (!e.sim || e.playerId == null) continue;
        const club = String(e.team ?? e.teamId);
        if (e.type === "match_rating") {
          const r = row(String(e.playerId), club);
          r.ap++;
          r.rs += Math.round((e.rating || 6) * 10);
          r.rc++;
          if (kind === "E") r.euKey = src.key;
        } else if (e.type === "goal") {
          if (!e.ownGoal) {
            const r = row(String(e.playerId), club);
            r.g++;
            r[kind].g++;
          }
          if (e.assistId != null) {
            const r = row(String(e.assistId), club);
            r.a++;
            r[kind].a++;
          }
        }
      }
    }
  }
  return out;
}

const addComp = (r, x) => {
  if (!x) return r;
  const rs = r.avg * r.apps * 10 + x.rs;
  const rc = r.apps + x.rc;
  const sp = goldenBallSplit(r);
  const add = (k) => ({ g: sp[k].g + (x[k]?.g || 0), a: sp[k].a + (x[k]?.a || 0) });
  return { ...r, apps: r.apps + x.ap, goals: r.goals + x.g, assists: r.assists + x.a, avg: rc ? rs / 10 / rc : r.avg, comps: (r.comps || 0) + x.ap, gl: { L: sp.L, C: add("C"), E: add("E") }, euKey: x.euKey || r.euKey || null };
};

const EURO_KEY_OF = (name) => EURO_COMPS.find((c) => c.test.test(name || ""))?.key || null;

/**
 * A spell's real cup and European games (the manager's league: matches the
 * career played out), from the player's competition lines: the same shape as
 * a simCompTotals entry. Simulated (sim), estimated (est) and pre-move (pre)
 * lines are left out: the simulation's games come from simCompTotals.
 */
function realCompTotals(p, season, clubId) {
  const out = { ap: 0, g: 0, a: 0, rs: 0, rc: 0, C: { g: 0, a: 0 }, E: { g: 0, a: 0 }, euKey: null };
  let any = false;
  for (const l of p?.compStats?.[season] || []) {
    if (String(l.t) !== String(clubId) || l.sim || l.est || l.pre) continue;
    // (super cups are curtain-raisers, not the domestic cup or Europe)
    if ((l.k !== "C" && l.k !== "E") || /super cup/i.test(l.n || "")) continue;
    any = true;
    out.ap += l.ap || 0;
    out.rs += l.rs || 0;
    out.rc += l.rc || 0;
    out.g += l.g || 0;
    out.a += l.a || 0;
    out[l.k].g += l.g || 0;
    out[l.k].a += l.a || 0;
    if (l.k === "E") out.euKey = EURO_KEY_OF(l.n) || out.euKey;
  }
  return any ? out : null;
}

/**
 * Every player of the other Golden Ball leagues, his season played out
 * (worldSim.clubSeason: the league, match by match, over the real squads) with
 * his cup and European games added — the same stats his player screen shows.
 */
function simWorldRows(state, keys, comp) {
  const world = state.world;
  const season = state.currentSeason;
  const pool = worldPool();
  const realNames = world.realNames !== false && state.realNames !== false;
  const faces = new Map();
  for (const list of Object.values(world.stars?.byTeam || {})) for (const p of list || []) if (p.face) faces.set(String(p.id), p.face);
  const years = Math.max(0, season - 1);
  const out = [];
  for (const key of keys) {
    if (key === world.userLeague) continue;
    const lg = world.leagues?.[key];
    if (!lg) continue;
    for (const id of lg.teams || []) {
      const team = world.teams?.[id];
      const games = lg.table?.[id]?.p || 0;
      if (!team || !games) continue;
      const cs = clubSeason(state, id, season);
      for (const [pid, t] of Object.entries(cs?.players || {})) {
        const raw = pool?.byId.get(pid);
        if (!raw) continue;
        const aged = agedPoolRow(raw, years);
        const real = raw.short_name || raw.long_name || "Player";
        const base = { apps: t.ap, goals: t.g, assists: t.a, avg: t.rc ? t.rs / 10 / t.rc : 6 };
        const r = addComp(base, comp.get(`${pid}|${id}`));
        out.push({
          p: { id: pid, name: realNames ? real : fakePlayerName(real, raw.nationality), position: raw.position || "MID", age: aged.age, nationality: raw.nationality || "", playerFaceUrl: faces.get(pid) || "" },
          team: { id, name: team.name, teamColor: team.color, teamLogoUrl: team.logo },
          league: world.meta?.[key]?.name || key,
          lk: key,
          minApps: Math.round(games * GOLDEN_BALL_RULES.minAppsShare),
          cleanSheets: 0,
          tackles: 0,
          sim: true,
          ...r,
        });
      }
    }
  }
  return out;
}

/**
 * Golden Ball candidates: club spells in every European top flight of the world.
 * The manager's players are in the pool only when his league is European (or
 * for a spell they had at a European club before joining): a League One career's
 * list stays empty until the top flights' players have played enough. Only a
 * top-division save without those leagues falls back to the manager's league.
 */
function goldenBallPool(state, regular) {
  const world = state.world;
  const keys = goldenBallLeagues(world);
  const eligible = world?.userLeague ? keys.includes(world.userLeague) || (!keys.length && leagueLevel(state) === 1) : leagueLevel(state) === 1;
  if (!keys.length) return eligible ? regular : [];
  // With the world's players loaded, everyone's season is played out (league,
  // cups, Europe); before that, the stars' estimated lines stand in
  const simmed = worldPoolReady();
  const comp = simmed ? simCompTotals(state, keys) : new Map();
  const withComps = (r) => {
    const real = addComp(r, realCompTotals(r.p, state.currentSeason, r.team.id));
    return simmed ? addComp(real, comp.get(`${r.p.id}|${r.team.id}`)) : real;
  };
  const mine = keys.includes(world.userLeague) ? regular.map((r) => ({ ...withComps(r), lk: world.userLeague, league: world.meta?.[world.userLeague]?.name || state.leagueData?.leagueName })) : [];
  const others = (simmed ? simWorldRows(state, keys, comp) : [...worldStarRows(state, keys), ...frozenWorldRows(state, keys)]).filter((r) => r.apps >= Math.max(GOLDEN_BALL_RULES.minApps, r.minApps));
  if (mine.length || others.length) return [...mine, ...others];
  return eligible ? regular.map((r) => addComp(r, realCompTotals(r.p, state.currentSeason, r.team.id))) : [];
}

/**
 * What the season's winners are so far (only decided competitions count):
 * { champions: Map(leagueKey → clubId), cups: Set(clubId),
 *   europe: Map(clubId → comp key), worldCup: { nation, clubId },
 *   leaguesDone: Set(leagueKey), euroDone: Set(comp key) }
 */
export function seasonWinners(state) {
  const season = state.currentSeason;
  const world = state.world;
  const champions = new Map();
  const cups = new Set();
  const europe = new Map();
  const leaguesDone = new Set();
  const euroDone = new Set();
  // The manager's league: decided once every league game is played
  const lm = (state.matches || []).filter((m) => !m.isCup && !m.isFriendly && !m.isPlayoff && (m.season ?? season) === season);
  if (lm.length && lm.every((m) => m.played) && leagueOver(state)) {
    // (a league with title play-offs: their winner, once they are played)
    const top = world?.userLeague ? leagueChampion(state, world.userLeague) : sortStandings((state.league || []).filter(Boolean))[0]?.teamId;
    if (top != null) champions.set(world?.userLeague || "user", String(top));
    leaguesDone.add(world?.userLeague || "user");
  }
  for (const [key, lg] of Object.entries(world?.leagues || {})) {
    if (key === world.userLeague || !(lg?.teams?.length > 1)) continue;
    if ((lg.played || 0) < leagueRounds(lg)) continue;
    leaguesDone.add(key);
    const top = leagueChampion(state, key);
    if (top) champions.set(key, String(top));
  }
  // Domestic cups: the career's and the world's
  for (const c of [state.cup, state.leagueCup]) if (c?.season === season && c.winner != null) cups.add(String(c.winner));
  if (world?.cups?.season === season) for (const c of Object.values(world.cups.list || {})) if (c?.winner != null) cups.add(String(c.winner));
  // European trophies (the manager's own win is in the club's cabinet too)
  if (world?.europe?.season === season)
    for (const [k, c] of Object.entries(world.europe.comps || {})) {
      if (c?.winner == null) continue;
      europe.set(String(c.winner), k);
      euroDone.add(k);
    }
  const me = (state.teams || []).find((t) => String(t.id) === String(state.playerTeam));
  for (const t of me?.trophies || []) {
    if (t?.season !== season) continue;
    const k = EURO_KEY_OF(t.name);
    if (k && !/super cup/i.test(t.name)) europe.set(String(me.id), k);
  }
  // The World Cup of the summer before this season (national sides, or the Club World Cup)
  const year = BASE_YEAR + Math.max(1, season - 1);
  let worldCup = null;
  if (season > 1)
    for (const h of state.tournamentHistory || []) {
      if (h?.year !== year || !h.winner || (h.key !== "WC" && h.key !== "CWC")) continue;
      // Only the players who were in the winning squad (tournaments.js records
      // them in tournamentHonours), not everyone of that nation / club
      const players = new Set();
      for (const [pid, list] of Object.entries(state.tournamentHonours || {}))
        if ((list || []).some((x) => x?.tid === h.id && x.award === `t_${h.key}_winner`)) players.add(String(pid));
      worldCup = { ...(h.key === "WC" ? { nation: h.winner.nation || h.winner.name } : { clubId: String(h.winner.id) }), name: h.name, players };
    }
  return { champions, cups, europe, worldCup, leaguesDone, euroDone };
}

/**
 * Golden Ball honours for every row of the pool: `bonus` (points) and
 * `honours` ([{ label, pts }]). Top scorers / assisters are judged within
 * the pool: each league's league goals, each European competition's goals,
 * once that league / competition is over (like the trophies).
 */
export function withGoldenBallHonours(state, pool) {
  const B = GOLDEN_BALL_RULES.bonus;
  const w = seasonWinners(state);
  const best = (list, f) => {
    const max = Math.max(0, ...list.map(f));
    return max > 0 ? max : Infinity;
  };
  const byLeague = new Map();
  const byEuro = new Map();
  pool.forEach((r) => {
    const lk = r.lk || "user";
    if (!byLeague.has(lk)) byLeague.set(lk, []);
    byLeague.get(lk).push(r);
    if (r.euKey) {
      if (!byEuro.has(r.euKey)) byEuro.set(r.euKey, []);
      byEuro.get(r.euKey).push(r);
    }
  });
  const leagueTop = new Map([...byLeague].map(([k, list]) => [k, { g: best(list, (r) => goldenBallSplit(r).L.g), a: best(list, (r) => goldenBallSplit(r).L.a) }]));
  const euroTop = new Map([...byEuro].map(([k, list]) => [k, { g: best(list, (r) => goldenBallSplit(r).E.g), a: best(list, (r) => goldenBallSplit(r).E.a) }]));
  const euroName = (k) => EURO_COMPS.find((c) => c.key === k)?.[state.realNames === false ? "fakeFull" : "full"] || k;
  return pool.map((r) => {
    const club = String(r.team?.id);
    const sp = goldenBallSplit(r);
    const honours = [];
    const add = (label, pts) => pts && honours.push({ label, pts });
    const wc = w.worldCup;
    if (wc?.players?.has(String(r.p?.id))) add(`${wc.name} winner`, B.worldCup);
    // A career player shares a club's trophy only if he played in that
    // competition for the club (as on his own record: playerTrophies.js)
    const playedIn = (kind, name) => !r.p?.compStats?.[state.currentSeason] || playedForWin(r.p, { season: state.currentSeason, clubId: club, kind, name }, club);
    const eu = w.europe.get(club);
    if (eu && playedIn("europe", euroName(eu))) add(`${euroName(eu)} winner`, B.europe[eu] || 0);
    if (w.champions.get(r.lk || "user") === club && playedIn("league", "League")) add("League champion", B.league);
    if (w.cups.has(club) && playedIn("cup", "")) add("Domestic cup winner", B.cup);
    const lt = w.leaguesDone.has(r.lk || "user") ? leagueTop.get(r.lk || "user") : null;
    if (lt && sp.L.g >= lt.g) add("League top scorer", B.leagueTopScorer);
    if (lt && sp.L.a >= lt.a) add("League top assister", B.leagueTopAssister);
    const et = r.euKey && w.euroDone.has(r.euKey) ? euroTop.get(r.euKey) : null;
    // (the Europa / Conference League's top scorer: scaled like their trophy)
    const scale = r.euKey ? (B.europe[r.euKey] || B.europe.UCL) / B.europe.UCL : 1;
    if (et && sp.E.g >= et.g) add(`${euroName(r.euKey)} top scorer`, Math.round(B.europeTopScorer * scale * 10) / 10);
    if (et && sp.E.a >= et.a) add(`${euroName(r.euKey)} top assister`, Math.round(B.europeTopAssister * scale * 10) / 10);
    return { ...r, bonus: honours.reduce((t, h) => t + h.pts, 0), honours };
  });
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Golden Ball points (PTS): what a player did in every competition, how well
 * he played, and what he won.
 *
 *   goals / assists   league 1 / 0.7 · domestic cup 0.7 / 0.4 · Europe 1.6 / 1
 *   match rating      +1 for every 0.1 of his average above 6.5
 *   honours           World Cup (national or Club World Cup) +50 ·
 *                     Champions Cup +35, Europa +30, Conference +25 ·
 *                     league title +25 · domestic cup +20 ·
 *                     league top scorer +10, top assister +10 ·
 *                     European top scorer +15, top assister +12.5 (in the
 *                     Europa / Conference League scaled down like the trophy)
 * The AwardsScreen explainer quotes these constants, so keep them together.
 */
export const GOLDEN_BALL_RULES = {
  goal: { L: 1, C: 0.7, E: 1.6 },
  assist: { L: 0.7, C: 0.4, E: 1 },
  ratingFrom: 6.5, // +1 point for every 0.1 above this average
  bonus: {
    worldCup: 50,
    europe: { UCL: 35, UEL: 30, UECL: 25 },
    league: 25,
    cup: 20,
    leagueTopScorer: 10,
    leagueTopAssister: 10,
    europeTopScorer: 15,
    europeTopAssister: 12.5,
  },
  minAppsShare: 0.45, // must play 45% of the most games anyone played (your league) / of his club's games (elsewhere)
  minApps: 3,
};

/** A row's goals and assists by competition kind (rows without a split: all league). */
export function goldenBallSplit(r) {
  const z = (x) => ({ g: x?.g || 0, a: x?.a || 0 });
  if (r?.gl) return { L: z(r.gl.L), C: z(r.gl.C), E: z(r.gl.E) };
  return { L: { g: r?.goals || 0, a: r?.assists || 0 }, C: z(), E: z() };
}

/** Points from goals, assists and rating (no honours). */
export function goldenBallPlayPoints(r) {
  const R = GOLDEN_BALL_RULES;
  const sp = goldenBallSplit(r);
  let pts = 0;
  for (const k of ["L", "C", "E"]) pts += sp[k].g * R.goal[k] + sp[k].a * R.assist[k];
  if ((r?.apps || 0) > 0) pts += Math.max(0, ((r.avg || 0) - R.ratingFrom) * 10);
  return pts;
}

export function goldenBallPoints(r) {
  return goldenBallPlayPoints(r) + (r?.bonus || 0);
}

/**
 * Which season the Awards screen opens on: the live race for the current
 * season once anyone has played in it, else the latest finished season.
 * @returns {"live" | string} a season key as used by the screen's chips
 */
export function defaultAwardsSeason(state, live) {
  const hist = (state?.awardsHistory || []).filter((h) => h && h.season != null);
  const latest = hist.length ? String(Math.max(...hist.map((h) => Number(h.season) || 0))) : null;
  if (!latest) return "live";
  const awards = live || computeSeasonAwards(state);
  const racing = Object.values(awards || {}).some((list) => Array.isArray(list) && list.length > 0);
  // The current season's race beats an older record (but never a record of this same season)
  if (racing && !hist.some((h) => Number(h.season) === Number(state.currentSeason))) return "live";
  return latest;
}

const entry = (r, value, display) => ({
  playerId: r.p.id,
  name: r.p.name,
  position: r.p.position,
  age: r.p.age,
  teamId: r.team.id,
  teamName: r.team.name,
  teamColor: r.team.teamColor,
  teamLogoUrl: r.team.teamLogoUrl,
  faceUrl: r.p.playerFaceUrl,
  value,
  display,
  ...(r.league ? { league: r.league } : {}),
  // Golden Ball: what earned the points
  ...(r.honours?.length ? { honours: r.honours } : {}),
  ...(r.gl ? { split: goldenBallSplit(r) } : {}),
});

// The last race worked out, by the inputs it read (the Awards screen opens on
// the result GameContext worked out in the background after the week):
// { inputs, out: the podiums, lists: every contender in order (awardStanding) }
let RACE = null;
const raceInputs = (state) => [state?.teams, state?.matches, state?.world, state?.worldTables, state?.currentSeason, state?.currentWeek, state?.realNames, state?.cup, state?.transferHistory, worldPoolReady() ? worldPool() : null];

/** The race already worked out for exactly this state (or null: computeSeasonAwards would have to work). */
export function peekSeasonAwards(state) {
  const inputs = raceInputs(state);
  return RACE && RACE.inputs.length === inputs.length && RACE.inputs.every((x, i) => x === inputs[i]) ? RACE.out : null;
}

/** @returns {{ [awardKey]: entry[] }} the top AWARD_PLACES (3) per award */
export function computeSeasonAwards(state) {
  const inputs = raceInputs(state);
  if (RACE && RACE.inputs.length === inputs.length && RACE.inputs.every((x, i) => x === inputs[i])) return RACE.out;
  const { out, lists } = raceFor(state);
  RACE = { inputs, out, lists };
  return out;
}

function raceFor(state) {
  const all = rows(state);
  const maxApps = Math.max(1, ...all.map((r) => r.apps));
  const minApps = Math.max(3, Math.round(maxApps * 0.45));
  const regular = all.filter((r) => r.apps >= minApps);
  // Golden Ball: each club spell on its own, against the same appearance bar
  const spells = spellRows(state).filter((r) => r.apps >= minApps);
  const top = (list, score, display) => ({ rows: [...list].sort((a, b) => score(b) - score(a) || b.avg - a.avg), score, display });
  const place = (l, r) => entry(r, Math.round(l.score(r) * 100) / 100, l.display(r));
  const youngApps = Math.max(2, Math.round(minApps * 0.6));

  const lists = {
    goldenBall: top(
      withGoldenBallHonours(state, goldenBallPool(state, spells)),
      goldenBallPoints,
      (r) => `${r.avg.toFixed(2)} avg · ${r.goals}G ${r.assists}A${r.bonus ? ` · +${Math.round(r.bonus * 10) / 10} honours` : ""}`,
    ),
    goldenBoot: top(all.filter((r) => r.goals > 0), (r) => r.goals + r.assists * 0.001, (r) => plural(r.goals, "goal")),
    playmaker: top(all.filter((r) => r.assists > 0), (r) => r.assists + r.goals * 0.001, (r) => plural(r.assists, "assist")),
    goldenGlove: top(all.filter((r) => r.p.position === "GK" && r.cleanSheets > 0), (r) => r.cleanSheets + r.avg * 0.001, (r) => plural(r.cleanSheets, "clean sheet")),
    bestDefender: top(
      regular.filter((r) => r.p.position === "DEF"),
      (r) => r.avg + r.tackles / Math.max(1, r.apps) * 0.05,
      (r) => `${r.avg.toFixed(2)} avg · ${r.tackles} tkl+int`,
    ),
    youngPlayer: top(
      all.filter((r) => (r.p.age || 30) <= 21 && r.apps >= youngApps),
      (r) => r.avg + (r.goals + r.assists) / Math.max(1, r.apps) * 0.8,
      (r) => `${r.avg.toFixed(2)} avg · ${r.goals}G ${r.assists}A`,
    ),
  };
  return {
    out: Object.fromEntries(Object.entries(lists).map(([k, l]) => [k, l.rows.slice(0, AWARD_PLACES).map((r) => place(l, r))])),
    lists: { ...lists, place, need: { goldenBall: minApps, bestDefender: minApps, youngPlayer: youngApps } },
  };
}

// What a gap is counted in (the others: their points or score)
const COUNTED = { goldenBoot: ["goals", "goal"], playmaker: ["assists", "assist"], goldenGlove: ["cleanSheets", "clean sheet"] };
/**
 * Where one player stands in every race (the player career shows his own
 * place, however far down): { [awardKey]: { rank, of, entry, gap, podium } },
 * or { out: "why he isn't in it" }. `gap` / `podium`: words for how far he is
 * behind the leader / the third place (null when he's there).
 */
export function awardStanding(state, playerId) {
  computeSeasonAwards(state);
  const { lists } = RACE, id = String(playerId), out = {};
  const me = rows(state).find((r) => String(r.p.id) === id), age = me?.p.age || 30, pos = me?.p.position;
  for (const key of AWARD_ORDER) {
    const l = lists[key], i = l.rows.findIndex((r) => String(r.p.id) === id);
    if (i >= 0) {
      const r = l.rows[i], [stat, word] = COUNTED[key] || [];
      const behind = (to) => {
        if (!to || to === r) return null;
        const d = word ? to[stat] - r[stat] : l.score(to) - l.score(r);
        return word ? (d > 0 ? `${plural(d, word)} behind` : "Level") : `${d.toFixed(d >= 10 ? 0 : d >= 1 ? 1 : 2)} ${key === "goldenBall" ? "points" : ""} behind`.replace("  ", " ");
      };
      out[key] = { rank: i + 1, of: l.rows.length, entry: lists.place(l, r), gap: i ? behind(l.rows[0]) : null, podium: i >= AWARD_PLACES ? behind(l.rows[AWARD_PLACES - 1]) : null, lead: i === 0 && l.rows[1] ? (word ? r[stat] - l.rows[1][stat] : Math.round((l.score(r) - l.score(l.rows[1])) * 100) / 100) : null };
      continue;
    }
    const need = lists.need[key];
    out[key] = {
      out: key === "goldenGlove" && pos && pos !== "GK" ? "For goalkeepers" : key === "bestDefender" && pos && pos !== "DEF" ? "For defenders" : key === "youngPlayer" && me && age > 21 ? "For players aged 21 or younger"
        : !me ? "No league match yet" : COUNTED[key] ? `No ${COUNTED[key][1]} in the league yet` : need && me.apps < need ? `Needs ${need} league matches (${me.apps} so far)` : "Only for clubs in Europe's top flights",
    };
  }
  return out;
}

/**
 * Apply the gala to the state: prize money for the user's nominees, a record
 * in `awardsHistory`, trophy entries on every nominated player, and permanent
 * boosts for winners.
 * @returns {{ state, record, bonus, lines }}
 */
export function applySeasonAwards(state, wealth) {
  const awards = computeSeasonAwards(state);
  const lines = [];
  let bonus = 0;
  const byPlayer = {};
  for (const key of AWARD_ORDER) {
    (awards[key] || []).slice(0, AWARD_PLACES).forEach((e, i) => {
      // The Golden Ball belongs to the club spell it was won with; league
      // awards to the club he finished the season at
      (byPlayer[e.playerId] = byPlayer[e.playerId] || []).push({ key, rank: i + 1, teamId: key === "goldenBall" ? e.teamId : null });
      if (e.teamId === state.playerTeam) {
        const amount = Math.round((wealth * AWARD_DEFS[key].base * AWARD_PRIZE_SCALE * (RANK_SHARE[i] || 0)) / 10000) * 10000;
        bonus += amount;
        lines.push({ key, rank: i + 1, name: e.name, amount });
      }
    });
  }

  const season = state.currentSeason;
  const teams = state.teams.map((t) => (t.guest ? t : {
    ...t,
    players: t.players.map((p) => {
      const got = byPlayer[p.id];
      if (!got) return p;
      const next = { ...p, awards: [...(p.awards || []), ...got.map((g) => ({ season, award: g.key, rank: g.rank, teamId: g.teamId ?? t.id }))] };
      const wins = got.filter((g) => g.rank === 1);
      if (wins.length) {
        next.value = Math.round((p.value || 0) * (1 + 0.1 * wins.length));
        next.potential = Math.min(99, (p.potential || p.overall) + 2 * wins.length);
        if (wins.some((g) => g.key === "goldenBall")) {
          next.overall = Math.min(99, p.overall + 1);
          next.exactOverall = Math.min(99, (p.exactOverall || p.overall) + 1);
          next.star = true;
        }
        if (wins.some((g) => g.key === "youngPlayer")) next.potential = Math.min(99, next.potential + 3);
      }
      return next;
    }),
  }));

  const record = { season, leagueName: state.leagueData?.leagueName || "League", awards };
  return {
    state: { ...state, teams, awardsHistory: [...(state.awardsHistory || []), record].slice(-30) },
    record,
    bonus,
    lines,
  };
}
