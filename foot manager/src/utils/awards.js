/**
 * awards.js — end-of-season awards gala.
 *
 * Every award ranks the top 3 (AWARD_PLACES) of the league (the Golden Ball:
 * of every European league in the game — see GOLDEN_BALL_LEAGUES below).
 *
 * Eligibility: the Golden Ball is judged per club spell — a player who moved
 * mid-season is a separate candidate for each club he made enough
 * appearances for, with only that club's stats. Every other award is a league
 * award: a player's whole season in the league counts (a move to another club
 * of the same league carries his figures over) and he is listed at his
 * current club. Clubs earn prize money for each
 * player who finishes 1st–3rd, and winners get a permanent boost (value,
 * potential, and for the Golden Ball a small overall bump), as in
 * Superkickoff's awards.
 */

import { generatedSquadRows } from "./world";
import { teamById } from "./teamLookup";
import { clubDisplay, seasonSpells, worldSeasonLine } from "./careerStats";
import { ALL_TIERS, TIER_BY_KEY } from "../data/worldLeagues";

/** Places awarded (and prize money paid) per award: the podium only. */
export const AWARD_PLACES = 3;

/** Countries of the game's world that play in Europe (UEFA). */
export const EUROPEAN_COUNTRIES = ["England", "Spain", "Germany", "France", "Italy", "Netherlands", "Portugal", "Belgium", "Turkey", "Scotland"];

/**
 * The Golden Ball is a European award: its pool is every European league in
 * the game, every division included. Clubs in the manager's league use their
 * real season stats; the others' stars (loaded from the database into
 * `world.stars`, or generated squads as a fallback) get season lines derived
 * from their quality and their club's results in the world table.
 */
export const GOLDEN_BALL_LEAGUES = ALL_TIERS.filter((t) => EUROPEAN_COUNTRIES.includes(t.country)).map((t) => t.key);

/** Stars tracked per club: the top flights' four best, two from lower divisions. */
export const starsPerClub = (key) => ((TIER_BY_KEY[key]?.level || 1) > 1 ? 2 : 4);

/**
 * Version of the `world.stars` pool (worldFlow.ensureAwardStars). v2: every
 * European league (all divisions), not just the big five top flights; older
 * pools are reloaded.
 */
export const AWARD_STARS_VERSION = 2;

/** True when this season's award stars still have to be loaded. */
export const awardStarsStale = (world) => !!world && (world.stars?.season !== world.season || (world.stars?.v || 1) < AWARD_STARS_VERSION);

/** Golden Ball leagues of this world (a custom league counts when its country is European). */
export function goldenBallLeagues(world) {
  if (!world?.leagues) return [];
  return Object.keys(world.leagues).filter((k) => GOLDEN_BALL_LEAGUES.includes(k) || (world.meta?.[k]?.custom && EUROPEAN_COUNTRIES.includes(world.meta[k].country)));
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
      const st = p.statistics?.[season];
      if (!st || !(st.appearances > 0)) continue;
      out.push({
        p,
        team: t,
        apps: st.appearances || 0,
        goals: st.goals || 0,
        assists: st.assists || 0,
        cleanSheets: st.cleanSheets || 0,
        tackles: (st.tackles || 0) + (st.interceptions || 0),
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
 * Golden Ball candidates: club spells in every European league of the world.
 * The manager's players are in the pool only when his league is European (or
 * for a spell they had at a European club before joining). Falls back to the
 * manager's league for saves without those leagues.
 */
function goldenBallPool(state, regular) {
  const world = state.world;
  const keys = goldenBallLeagues(world);
  if (!keys.length) return regular;
  const mine = keys.includes(world.userLeague) ? regular.map((r) => ({ ...r, league: world.meta?.[world.userLeague]?.name || state.leagueData?.leagueName })) : [];
  const others = [...worldStarRows(state, keys), ...frozenWorldRows(state, keys)].filter((r) => r.apps >= Math.max(GOLDEN_BALL_RULES.minApps, r.minApps));
  return mine.length || others.length ? [...mine, ...others] : regular;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Golden Ball points (PTS): average match rating plus a goal-involvement
 * bonus per appearance — PTS = avg + 1.2 × (goals + 0.7 × assists) / apps.
 * The AwardsScreen explainer quotes these constants, so keep them together.
 */
export const GOLDEN_BALL_RULES = {
  goalWeight: 1.2, // points per goal per appearance
  assistShare: 0.7, // an assist counts as 0.7 of a goal
  minAppsShare: 0.45, // must play 45% of the most games anyone played (your league) / of his club's games (elsewhere)
  minApps: 3,
};

export function goldenBallPoints(r) {
  const { goalWeight, assistShare } = GOLDEN_BALL_RULES;
  return (r.avg || 0) + (((r.goals || 0) + (r.assists || 0) * assistShare) / Math.max(1, r.apps || 0)) * goalWeight;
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
});

/** @returns {{ [awardKey]: entry[] }} the top AWARD_PLACES (3) per award */
export function computeSeasonAwards(state) {
  const all = rows(state);
  const maxApps = Math.max(1, ...all.map((r) => r.apps));
  const minApps = Math.max(3, Math.round(maxApps * 0.45));
  const regular = all.filter((r) => r.apps >= minApps);
  // Golden Ball: each club spell on its own, against the same appearance bar
  const spells = spellRows(state).filter((r) => r.apps >= minApps);
  const top = (list, score, display) =>
    [...list]
      .sort((a, b) => score(b) - score(a) || b.avg - a.avg)
      .slice(0, AWARD_PLACES)
      .map((r) => entry(r, Math.round(score(r) * 100) / 100, display(r)));

  return {
    goldenBall: top(
      goldenBallPool(state, spells),
      goldenBallPoints,
      (r) => `${r.avg.toFixed(2)} avg · ${r.goals}G ${r.assists}A`,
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
      all.filter((r) => (r.p.age || 30) <= 21 && r.apps >= Math.max(2, Math.round(minApps * 0.6))),
      (r) => r.avg + (r.goals + r.assists) / Math.max(1, r.apps) * 0.8,
      (r) => `${r.avg.toFixed(2)} avg · ${r.goals}G ${r.assists}A`,
    ),
  };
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
