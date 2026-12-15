/**
 * awards.js — end-of-season awards gala.
 *
 * Every award ranks the top 5 of the league (the Golden Ball: of Europe's
 * big five top flights — see GOLDEN_BALL_LEAGUES below). Clubs earn prize money for each
 * player who finishes 1st–5th, and winners get a permanent boost (value,
 * potential, and for the Golden Ball a small overall bump), as in
 * Superkickoff's awards.
 */

import { generatedSquadRows } from "./world";
import { seeded } from "./sim";
import { hashStr } from "./fictional";

/**
 * The Golden Ball is a European award: its pool is the top divisions of
 * England, Spain, Italy, Germany and France. Clubs in the manager's league
 * use their real season stats; the others' stars (loaded from the database
 * into `world.stars`, or generated squads as a fallback) get season lines
 * derived from their quality and their club's results in the world table.
 */
export const GOLDEN_BALL_LEAGUES = ["ENG1", "ESP1", "ITA1", "GER1", "FRA1"];

export const AWARD_DEFS = {
  goldenBall: { name: "Golden Ball", short: "Player of the Season", icon: "trophy", color: "#FFD23F", base: 4.0 },
  goldenBoot: { name: "Golden Boot", short: "Top Scorer", icon: "football", color: "#F5B942", base: 3.0 },
  playmaker: { name: "Playmaker Award", short: "Most Assists", icon: "git-network", color: "#4DA3FF", base: 2.2 },
  goldenGlove: { name: "Golden Glove", short: "Most Clean Sheets", icon: "hand-left", color: "#00C7BE", base: 2.0 },
  bestDefender: { name: "Defender of the Season", short: "Best Defender", icon: "shield", color: "#A78BFA", base: 1.8 },
  youngPlayer: { name: "Young Player of the Season", short: "Best U21", icon: "sparkles", color: "#00E08A", base: 1.8 },
};

export const AWARD_ORDER = ["goldenBall", "goldenBoot", "playmaker", "goldenGlove", "bestDefender", "youngPlayer"];

const RANK_SHARE = [1, 0.6, 0.4, 0.25, 0.15];

function rows(state) {
  const season = state.currentSeason;
  const out = [];
  for (const t of (state.teams || []).filter((x) => !x.guest)) {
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

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A club's stars: loaded database players, else its generated squad's best. */
function clubStars(world, id, team) {
  const loaded = world.stars?.byTeam?.[id];
  if (loaded?.length) return loaded;
  return generatedSquadRows({ team_id: id, avg_overall: (team.rating || 64) - 1.5, nationality: team.nationality, display_name: team.name }, team.nationality)
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 4)
    .map((p) => ({ id: String(p.player_id), name: p.short_name, position: p.position, age: p.age, overall: p.overall, face: "" }));
}

/** Season lines for the stars of the other Golden Ball leagues. */
function worldStarRows(state, keys) {
  const world = state.world;
  const season = state.currentSeason;
  const out = [];
  for (const key of keys) {
    if (key === world.userLeague) continue;
    const lg = world.leagues[key];
    for (const id of lg.teams || []) {
      const team = world.teams[id];
      const row = lg.table?.[id];
      if (!team || !row?.p) continue;
      const ppg = row.pts / row.p;
      for (const p of clubStars(world, id, team)) {
        const r = seeded(hashStr(`${season}|gb|${key}|${p.id}`));
        const ovr = p.overall || 70;
        const apps = Math.max(1, Math.round(row.p * (0.78 + r() * 0.17)));
        const edge = Math.max(0, ovr - 62);
        const form = (0.75 + ppg * 0.2) * (0.8 + r() * 0.4);
        const gpa = { FWD: 0.019, MID: 0.008, DEF: 0.0025 }[p.position] || 0;
        const apa = { FWD: 0.008, MID: 0.011, DEF: 0.004 }[p.position] || 0;
        out.push({
          p: { id: p.id, name: p.name, position: p.position, age: p.age, playerFaceUrl: p.face || "" },
          team: { id, name: team.name, teamColor: team.color, teamLogoUrl: team.logo },
          league: world.meta?.[key]?.name || key,
          apps,
          minApps: Math.round(row.p * 0.45),
          goals: Math.round(apps * edge * gpa * form),
          assists: Math.round(apps * edge * apa * form),
          cleanSheets: 0,
          tackles: 0,
          avg: clamp(6.25 + (ovr - 72) * 0.055 + (ppg - 1.35) * 0.35 + (r() - 0.5) * 0.3, 5.8, 8.4),
        });
      }
    }
  }
  return out;
}

/**
 * Golden Ball candidates: the five big top flights. The manager's players are
 * in the pool only when his league is one of them. Falls back to the
 * manager's league for saves without those leagues.
 */
function goldenBallPool(state, regular) {
  const world = state.world;
  const keys = world ? GOLDEN_BALL_LEAGUES.filter((k) => world.leagues?.[k]) : [];
  if (!keys.length) return regular;
  const mine = keys.includes(world.userLeague) ? regular.map((r) => ({ ...r, league: world.meta?.[world.userLeague]?.name || state.leagueData?.leagueName })) : [];
  const others = worldStarRows(state, keys).filter((r) => r.apps >= r.minApps);
  return mine.length || others.length ? [...mine, ...others] : regular;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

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

/** @returns {{ [awardKey]: entry[] }} top five per award */
export function computeSeasonAwards(state) {
  const all = rows(state);
  const maxApps = Math.max(1, ...all.map((r) => r.apps));
  const minApps = Math.max(3, Math.round(maxApps * 0.45));
  const regular = all.filter((r) => r.apps >= minApps);
  const top = (list, score, display) =>
    [...list]
      .sort((a, b) => score(b) - score(a) || b.avg - a.avg)
      .slice(0, 5)
      .map((r) => entry(r, Math.round(score(r) * 100) / 100, display(r)));

  return {
    goldenBall: top(
      goldenBallPool(state, regular),
      (r) => r.avg + (r.goals + r.assists * 0.7) / Math.max(1, r.apps) * 1.2,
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
    (awards[key] || []).forEach((e, i) => {
      (byPlayer[e.playerId] = byPlayer[e.playerId] || []).push({ key, rank: i + 1 });
      if (e.teamId === state.playerTeam) {
        const amount = Math.round((wealth * AWARD_DEFS[key].base * RANK_SHARE[i]) / 10000) * 10000;
        bonus += amount;
        lines.push({ key, rank: i + 1, name: e.name, amount });
      }
    });
  }

  const season = state.currentSeason;
  const teams = state.teams.map((t) => ({
    ...t,
    players: t.players.map((p) => {
      const got = byPlayer[p.id];
      if (!got) return p;
      const next = { ...p, awards: [...(p.awards || []), ...got.map((g) => ({ season, award: g.key, rank: g.rank }))] };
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
