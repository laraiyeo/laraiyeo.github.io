/**
 * squadPool.js — the players the squad builder can sign.
 *
 *   league  — the chosen league's clubs (what the Custom Team screen already
 *             loaded, or read from the database here). Sets the budget.
 *   country — the rest of that country's divisions (database clubs only).
 *   world   — every database player.
 *
 * Rows stay raw database rows (cheap to filter 18k of them); a row becomes a
 * full game player only when it is picked (toMarketPick).
 * Unlicensed careers (no real-data code) get the same look-alike names the
 * rest of the game uses.
 *
 * Performance: database pools are cached for the session (per scope, league
 * and licence), so reopening the builder or switching scopes back and forth
 * never reads and renames 18k rows again; look-alike club names are worked out
 * once per club rather than once per player; list items are memoised per row.
 */
import { getAllTeams, getPlayersForTeams, getTransferMarketPlayers } from "../../utils/database";
import { resetWorldContext } from "../../utils/worldPlayers";
import { resolveTierRows, generatedSquadRows } from "../../utils/world";
import { TIER_BY_KEY, countryTiers } from "../../data/worldLeagues";
import { fictionalizeTeamRows, fictionalizePlayerRow, fakeTeamName } from "../../utils/fictional";
import { convertDbPlayerToGamePlayer } from "../../utils/gameState";
import { marketPick, squadPrice } from "../../utils/customSquad";
import { activeEdition } from "../../utils/edition";

export const SCOPES = [
  { id: "league", label: "League" },
  { id: "country", label: "Country" },
  { id: "world", label: "World" },
];

/** Licence from rows the Custom Team screen passed: look-alike rows carry real_name. */
export function inferRealNames(dbTeams, explicit) {
  if (typeof explicit === "boolean") return explicit;
  if (Array.isArray(dbTeams) && dbTeams.length) return !dbTeams.some((t) => t && t.real_name !== undefined);
  return false; // the app's default career is unlicensed
}

let allTeamsCache = null;
let allTeamsEdition = 0;
async function allTeams() {
  const edition = activeEdition();
  if (!allTeamsCache || allTeamsEdition !== edition) {
    allTeamsCache = (await getAllTeams()) || [];
    allTeamsEdition = edition;
  }
  return allTeamsCache;
}

// Cache of database pools: key -> Promise (a failed load is retried next time).
// A pool nobody has asked for in POOL_TTL_MS is let go (the World pool is
// 18k full rows; building a club is an occasional thing).
const POOL_TTL_MS = 10 * 60 * 1000;
const poolCache = new Map();
const poolTimers = new Map();
function cached(name, load) {
  resetWorldContext(); // a custom club starts a new career: the newest database, no years yet
  const key = `${activeEdition()}|${name}`;
  let p = poolCache.get(key);
  if (!p) {
    p = load();
    poolCache.set(key, p);
    p.catch(() => poolCache.delete(key));
  }
  clearTimeout(poolTimers.get(key));
  const t = setTimeout(() => {
    poolCache.delete(key);
    poolTimers.delete(key);
  }, POOL_TTL_MS);
  t?.unref?.(); // node (tests): don't keep the process alive
  poolTimers.set(key, t);
  return p;
}
/** Forget the cached pools (tests; a new database). */
export function clearPoolCache() {
  poolCache.clear();
  poolTimers.forEach((t) => clearTimeout(t));
  poolTimers.clear();
  allTeamsCache = null;
}

/**
 * Look-alike names for freshly read player rows, written into the rows (they
 * come straight from the database and belong to this cache; copying 67-column
 * rows was most of the cost). The club's look-alike name is worked out once per
 * distinct club name. Same fields as fictionalizePlayerRow(p, names).
 */
function fictionalizeRows(rows, names = {}) {
  const clubName = new Map();
  for (const p of rows) {
    if (!p) continue;
    const id = String(p.team_id);
    let tn = names[id];
    if (!tn) {
      tn = clubName.get(p.team_name);
      if (tn === undefined) clubName.set(p.team_name, (tn = fakeTeamName(p.team_name)));
    }
    const f = fictionalizePlayerRow(
      { short_name: p.short_name, long_name: p.long_name, nationality: p.nationality, nationality_name: p.nationality_name, team_id: p.team_id, team_name: p.team_name },
      { [id]: tn },
    );
    p.short_name = f.short_name;
    p.long_name = f.long_name;
    p.team_name = f.team_name;
    p.player_face_url = f.player_face_url;
  }
  return rows;
}

/** League rows + player rows, from props when given, else the database. */
export async function loadLeague(leagueId, { dbTeams, dbPlayers, realNames }) {
  if (Array.isArray(dbTeams) && dbTeams.length && Array.isArray(dbPlayers) && dbPlayers.length) {
    return { rows: dbTeams, players: dbPlayers };
  }
  return cached(`league|${leagueId}|${!!realNames}`, () => readLeague(leagueId, realNames));
}
async function readLeague(leagueId, realNames) {
  const rows = resolveTierRows(leagueId, await allTeams());
  const ids = rows.filter((t) => !t.generated).map((t) => t.team_id);
  let players = ids.length ? (resetWorldContext(), await getPlayersForTeams(ids)) || [] : [];
  rows.filter((t) => t.generated).forEach((t) => players.push(...generatedSquadRows(t, t.nationality)));
  if (!realNames) {
    const shown = fictionalizeTeamRows(rows);
    const names = Object.fromEntries(shown.map((t) => [String(t.team_id), t.display_name]));
    const generatedIds = new Set(rows.filter((t) => t.generated).map((t) => String(t.team_id)));
    fictionalizeRows(players.filter((p) => !generatedIds.has(String(p.team_id))), names);
    players = players.map((p) => (generatedIds.has(String(p.team_id)) ? { ...p, team_name: names[String(p.team_id)] || p.team_name } : p));
    return { rows: shown, players };
  }
  return { rows, players };
}

/** Database clubs of the league's country (other divisions). */
export function loadCountry(leagueId, realNames) {
  return cached(`country|${leagueId}|${!!realNames}`, () => readCountry(leagueId, realNames));
}
async function readCountry(leagueId, realNames) {
  const tier = TIER_BY_KEY[leagueId];
  if (!tier) return [];
  const all = await allTeams();
  const rows = countryTiers(tier.country)
    .filter((t) => t.key !== leagueId)
    .flatMap((t) => resolveTierRows(t, all))
    .filter((r) => !r.generated);
  const ids = [...new Set(rows.map((r) => r.team_id))];
  const players = ids.length ? (resetWorldContext(), await getPlayersForTeams(ids)) || [] : [];
  return realNames ? players : fictionalizeRows(players);
}

export function loadWorld(realNames) {
  return cached(`world|${!!realNames}`, async () => {
    const players = (resetWorldContext(), await getTransferMarketPlayers({ count: 20000, minOverall: 40, maxOverall: 99 })) || [];
    return realNames ? players : fictionalizeRows(players);
  });
}

// One list item per row object (cached pools keep their rows, so reopening the
// builder or switching scope reuses the items: no re-pricing 18k rows)
const itemCache = new WeakMap();
/** Light list item for a database row. */
export function poolItem(row) {
  if (row && typeof row === "object") {
    let it = itemCache.get(row);
    if (!it) itemCache.set(row, (it = makePoolItem(row)));
    return it;
  }
  return makePoolItem(row || {});
}
function makePoolItem(row) {
  const value = Number(row.value_eur) || 100000;
  return {
    id: String(row.player_id),
    name: row.short_name || row.long_name || "Unknown",
    position: row.position || "MID",
    role: String(row.original_positions || row.position || "").split(",")[0].trim(),
    age: Number(row.age) || 25,
    overall: Number(row.overall) || 50,
    value,
    price: squadPrice({ value }),
    wage: Number(row.wage_eur) || 5000,
    teamName: row.team_name || "",
    nationality: row.nationality || "",
    row,
  };
}

/** Merge pools without duplicates (first one wins). */
export function mergePools(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const it of list || []) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      out.push(it);
    }
  }
  return out;
}

/** The picked row as a full game player (squad price, source club, fresh contract). */
export function toMarketPick(item) {
  const p = convertDbPlayerToGamePlayer(item.row);
  return marketPick({ ...p, playerFaceUrl: "", teamId: String(item.row.team_id ?? ""), teamName: item.teamName });
}
