/**
 * worldTrophies.js — the rest of the world's trophies, on the records of the
 * players who won them.
 *
 * playerTrophies.js hands out what the career's own clubs win. Everyone
 * else's silverware is filed here when it is decided: every other league's
 * title, the other nations' cups, the European trophies won by clubs outside
 * the career's league, and the career nation's cup when a club from outside
 * the league lifts it. One record per win, with the players who played their
 * part (worldSim / cupSim: an appearance for that club in that competition):
 *
 *   state.worldTrophies = { [winId]: { s, kind, name, club, tn, tc, tl, p: [playerId] } }
 *     winId "season|kind|clubId|name" (playerTrophies.js's key, so a win
 *     both know of is shown once)
 *
 * worldTrophiesOf(state, playerId) gives a player's in playerTrophies' honour
 * shape, for the player screen's Honours.
 */
import { leagueTable, totalRounds, simulateLeagueTo } from "./world";
import { EURO_COMPS } from "./competitions";
import { TROPHY_KIND } from "./playerTrophies";
import { clubSeason, worldPoolReady } from "./worldSim";
import { competitionMatches } from "./cupSim";

const str = (v) => (v == null ? "" : String(v));
const norm = (s) => str(s).toLowerCase().replace(/\s+/g, " ").trim();

/** Seasons of records kept. */
export const WORLD_TROPHY_SEASONS = 25;

const winId = (season, kind, clubId, name) => `${season}|${kind}|${str(clubId)}|${norm(name)}`;

/**
 * The world's wins decided so far this season, outside the career's clubs:
 * [{ id, season, kind, name, club, src }] (src: what to read the players from).
 */
export function worldClubWins(state, { seasonEnd = false } = {}) {
  const world = state?.world;
  const season = state?.currentSeason;
  if (!world || season == null) return [];
  const career = new Set((state.teams || []).filter((t) => !t.guest).map((t) => str(t.id)));
  const out = [];
  const add = (kind, name, club, src) => {
    if (club == null || !name || career.has(str(club))) return;
    const wt = world.teams?.[str(club)];
    // (clubs the world generated have no real squad to hand medals to)
    if (!wt || wt.dbId == null) return;
    out.push({ id: winId(season, kind, club, name), season, kind, name, club: str(club), src });
  };
  // Every other league's title, once its last round is played (at the season's
  // end: the rounds left are played out, as the archive does)
  for (const [key, lg] of Object.entries(world.leagues || {})) {
    if (key === world.userLeague || !(lg?.teams?.length > 1)) continue;
    let table = null;
    if ((lg.played || 0) >= totalRounds(lg.teams.length)) table = leagueTable(state, key);
    else if (seasonEnd) {
      const done = simulateLeagueTo(lg, world.teams, Infinity, world.season);
      table = leagueTable({ ...state, world: { ...world, leagues: { ...world.leagues, [key]: done } } }, key);
    }
    const top = table?.[0];
    if (top) add("league", world.meta?.[key]?.name || key, top.id, { kind: "league" });
  }
  // The other nations' cups
  if (world.cups?.season === season)
    for (const c of Object.values(world.cups.list || {})) if (c?.winner != null) add("cup", c.name || `${c.country} Cup`, c.winner, { kind: "nations", country: c.country });
  // The career nation's cup, won by a club from outside the league
  if (state.cup?.season === season && state.cup.winner != null) add("cup", state.cup.name || "Cup", state.cup.winner, { kind: "domestic" });
  // European trophies
  if (world.europe?.season === season)
    for (const c of Object.values(world.europe.comps || {})) {
      if (c?.winner == null) continue;
      const def = EURO_COMPS.find((d) => d.key === c.key);
      add("europe", def ? (state.realNames === false ? def.fakeFull : def.full) : c.name || c.key, c.winner, { kind: "euro", key: c.key });
    }
  return out;
}

/** The players who played their part in a win: an appearance for the club in that competition. */
function winners(state, win) {
  const ids = new Set();
  if (win.src.kind === "league") {
    for (const [pid, t] of Object.entries(clubSeason(state, win.club, win.season)?.players || {})) if (t.ap > 0) ids.add(str(pid));
  } else {
    try {
      const { matches } = competitionMatches(state, { ...win.src, club: win.club });
      for (const m of matches || [])
        for (const e of m.events || []) if (e.type === "match_rating" && e.playerId != null && str(e.team ?? e.teamId) === win.club) ids.add(str(e.playerId));
    } catch (e) {
      // (no ties to read: the club's league squad stands in below)
    }
    // A cup won before anyone's games could be read: the club's regulars
    if (!ids.size) for (const [pid, t] of Object.entries(clubSeason(state, win.club, win.season)?.players || {})) if (t.ap > 0) ids.add(str(pid));
  }
  return [...ids];
}

/**
 * File the wins decided in `from` (the state the season was played in) into
 * `into` (the state after the action: the same, or the next season's).
 * Idempotent; needs the world's player pool (until it loads, a win waits).
 */
export function awardWorldTrophies(from, into = from, opts = {}) {
  if (!from?.world || !into || !worldPoolReady()) return into;
  const have = into.worldTrophies || {};
  const wins = worldClubWins(from, opts).filter((w) => !have[w.id]);
  if (!wins.length) return into;
  const store = { ...have };
  for (const w of wins) {
    // (filed even with nobody to hand it to, so it isn't worked out again every week)
    const p = winners(from, w);
    const wt = from.world.teams?.[w.club] || {};
    store[w.id] = { s: w.season, kind: w.kind, name: w.name, club: w.club, tn: wt.name || "", tc: wt.color || "", tl: wt.logo || "", p };
  }
  // The last WORLD_TROPHY_SEASONS seasons
  const cut = (from.currentSeason || 1) - WORLD_TROPHY_SEASONS;
  for (const [id, r] of Object.entries(store)) if ((r?.s || 0) <= cut) delete store[id];
  return { ...into, worldTrophies: store };
}

// By player, worked out once per record set
let INDEX = { src: null, byPid: new Map() };
function indexOf(store) {
  if (INDEX.src === store) return INDEX.byPid;
  const byPid = new Map();
  for (const [id, r] of Object.entries(store || {}))
    for (const pid of r?.p || []) {
      const k = str(pid);
      if (!byPid.has(k)) byPid.set(k, []);
      byPid.get(k).push(id);
    }
  INDEX = { src: store, byPid };
  return byPid;
}

/** A player's world trophies as honours (playerTrophies' shape), newest first. */
export function worldTrophiesOf(state, playerId) {
  const store = state?.worldTrophies;
  if (!store) return [];
  const ids = indexOf(store).get(str(playerId)) || [];
  return ids
    .map((id) => {
      const r = store[id];
      const def = TROPHY_KIND[r.kind] || TROPHY_KIND.cup;
      return {
        club: true,
        world: true,
        key: id,
        award: `club_${r.kind}`,
        season: r.s,
        kind: r.kind,
        name: r.kind === "league" ? `${r.name} champions` : `${r.name} winner`,
        short: r.kind === "league" ? `${r.name} title` : r.name,
        icon: "trophy",
        color: def.color,
        rank: 1,
        teamId: r.club,
        teamName: r.tn || "",
        teamColor: r.tc || "",
        teamLogo: r.tl || "",
      };
    })
    .sort((a, b) => (b.season || 0) - (a.season || 0));
}

/** A player's club trophies: the career's (playerTrophies.js) and the world's, each win once. */
export function allClubTrophies(state, playerId) {
  const own = state?.playerTrophies?.[str(playerId)] || [];
  const keys = new Set(own.map((h) => h.key));
  return [...own, ...worldTrophiesOf(state, playerId).filter((h) => !keys.has(h.key))];
}
