/**
 * database.js
 *
 * Database service layer for the Football Manager app.
 * Uses expo-sqlite to open the bundled databases (one per edition, edition.js),
 * then provides query helpers for teams, players, and leagues.
 *
 * Architecture:
 *   - football.db / football27.db (bundled, read-only reference data) -> copied to app SQLite dir the first time each is needed
 *   - All game state (saves, transfers, injuries, etc.) stays in AsyncStorage via gameState.js
 *   - This service is only used to READ real player/team/league data for initialization
 */

import { worldRows, worldRow, movedInto, atClubs } from "./worldPlayers";
import { nationalityPlayersSql } from "./tournamentSql";
import * as SQLite from "expo-sqlite";
import * as FileSystem from "expo-file-system/legacy";
import { Asset } from "expo-asset";
import { Platform } from "react-native";
import { clearFaceCache } from "./imageCache";
import { DB_STAMPS } from "../data/dbStamps";
import { activeEdition, editionInfo, LATEST_EDITION } from "./edition";

// One open database per edition (edition.js): careers from before the FC 27
// update stay on football.db, new ones use football27.db. A new file name per
// edition, with the build's stamp in it (data/dbStamps.js), also means an app
// update always brings its data (the bundled file is only copied when the
// device doesn't have that one yet).
const BUNDLED = {
  26: () => require("../../assets/data/football.db"),
  27: () => require("../../assets/data/football27.db"),
};
const handles = {}; // edition → open database
const opening = {}; // edition → promise of one

// ── Query helpers (expo-sqlite v55: prepareAsync -> executeAsync -> getAllAsync/getFirstAsync) ──

const run = async (db, sql, params, read) => {
  const stmt = await db.prepareAsync(sql);
  try {
    return await read(await stmt.executeAsync(params));
  } finally {
    await stmt.finalizeAsync();
  }
};
const firstIn = (db, sql) => run(db, sql, [], async (r) => (await r.getFirstAsync()) || null);

// (the edition is read as the call is made, so a career change can't redirect it)
async function queryAll(sql, params = [], edition = activeEdition()) {
  return run(await initDatabase(edition), sql, params, (r) => r.getAllAsync());
}
async function queryFirst(sql, params = [], edition = activeEdition()) {
  return run(await initDatabase(edition), sql, params, async (r) => (await r.getFirstAsync()) || null);
}

// ── Database initialization ──

/** The tables and the columns added since the first release are all there. */
async function schemaOk(db) {
  try {
    const team = await firstIn(db, "SELECT team_color FROM teams LIMIT 1");
    const league = await firstIn(db, "SELECT league_api_id FROM leagues LIMIT 1");
    const player = await firstIn(db, "SELECT position_ratings FROM players LIMIT 1");
    return !!team && !!league && !!player;
  } catch (e) {
    return false; // a table or column is missing
  }
}

async function copyBundled(edition, dbPath) {
  const asset = Asset.fromModule(BUNDLED[edition]());
  await asset.downloadAsync();
  await FileSystem.copyAsync({ from: asset.localUri || asset.uri, to: dbPath });
}

async function openEdition(edition) {
  // A rebuilt database has a new stamp, so it's copied again and the old copy goes
  const base = editionInfo(edition).db;
  const stamp = DB_STAMPS[edition];
  const name = stamp ? base.replace(".db", `.${stamp}.db`) : base;
  // expo-sqlite stores databases under <documentDirectory>/SQLite/
  const sqliteDir = `${FileSystem.documentDirectory}SQLite/`;
  const dbPath = `${sqliteDir}${name}`;
  if (!(await FileSystem.getInfoAsync(sqliteDir)).exists) await FileSystem.makeDirectoryAsync(sqliteDir, { intermediates: true });
  if (!(await FileSystem.getInfoAsync(dbPath)).exists) {
    await copyBundled(edition, dbPath);
    if (stamp) {
      const files = await FileSystem.readDirectoryAsync(sqliteDir).catch(() => []);
      const mine = base.replace(".db", "");
      for (const f of files) if (f !== name && (f.startsWith(`${base}`) || f.startsWith(`${mine}.`)) && !f.startsWith(name)) await FileSystem.deleteAsync(`${sqliteDir}${f}`, { idempotent: true }).catch(() => {});
    }
  }

  let db = await SQLite.openDatabaseAsync(name);
  if (!(await schemaOk(db))) {
    // An empty file or an old schema: copy the bundled one again
    console.warn(`${name}: missing tables or an old schema — copying it again`);
    await clearFaceCache().catch(() => {}); // (its team and league logos may be stale)
    await db.closeAsync();
    await SQLite.deleteDatabaseAsync(name).catch(() => {});
    await FileSystem.deleteAsync(dbPath, { idempotent: true });
    await copyBundled(edition, dbPath);
    db = await SQLite.openDatabaseAsync(name);
    if (!(await schemaOk(db))) {
      await db.closeAsync().catch(() => {});
      throw new Error(`${name} has no player data`);
    }
  }
  return db;
}

/**
 * The database of an edition (the active career's by default), opened once:
 * the bundled file is copied to the app's SQLite directory the first time.
 */
export async function initDatabase(edition = activeEdition()) {
  if (handles[edition]) return handles[edition];
  if (Platform.OS === "web") return null;
  if (!opening[edition])
    opening[edition] = openEdition(edition)
      .then((db) => (handles[edition] = db))
      .catch((e) => {
        console.error("Database init failed:", e);
        throw e;
      })
      .finally(() => {
        delete opening[edition];
      });
  return opening[edition];
}

// ── Public query methods ──

export async function getLeagues(minTeams = 10) {
  try {
    return await queryAll(
      `SELECT league_id, league_name, league_short_name, league_color, league_logo_url, league_api_id, league_level, team_count, country
       FROM leagues WHERE team_count >= ?
       ORDER BY league_level ASC, team_count DESC`,
      [minTeams],
    );
  } catch (e) {
    console.error("getLeagues:", e);
    return [];
  }
}

export async function getCountries(minTeams = 10) {
  try {
    return await queryAll(
      `SELECT country, COUNT(*) as league_count, SUM(team_count) as total_teams
       FROM leagues WHERE team_count >= ? AND country IS NOT NULL AND country != ''
       GROUP BY country ORDER BY total_teams DESC`,
      [minTeams],
    );
  } catch (e) {
    console.error("getCountries:", e);
    return [];
  }
}

export async function getLeaguesByCountry(country, minTeams = 10) {
  try {
    return await queryAll(
      `SELECT league_id, league_name, league_short_name, league_color, league_logo_url, league_api_id, league_level, team_count, country
       FROM leagues WHERE country = ? AND team_count >= ? AND league_level <= 2
       ORDER BY league_level ASC, team_count DESC`,
      [country, minTeams],
    );
  } catch (e) {
    console.error("getLeaguesByCountry:", e);
    return [];
  }
}

export async function getTeamsInLeague(leagueId) {
  try {
    return await queryAll(
      `SELECT team_id, team_name, display_name, short_name, symbolic_name,
              team_color, team_away_color, team_logo_url,
              league_id, league_name, avg_overall, player_count
       FROM teams WHERE league_id = ? ORDER BY avg_overall DESC`,
      [leagueId],
    );
  } catch (e) {
    console.error("getTeamsInLeague:", e);
    return [];
  }
}

export async function getAllTeams() {
  try {
    return await queryAll(
      `SELECT team_id, team_name, display_name, short_name, symbolic_name,
              team_color, team_away_color, team_logo_url,
              league_id, league_name, avg_overall, player_count
       FROM teams ORDER BY avg_overall DESC`,
    );
  } catch (e) {
    console.error("getAllTeams:", e);
    return [];
  }
}

async function clubRows(rows, ids) {
  const extra = movedInto(ids).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
  const all = extra.length ? rows.concat(await queryAll(`SELECT * FROM players WHERE player_id IN (${extra.join(",")})`)) : rows;
  return atClubs(worldRows(all, { sort: true }), ids);
}

export async function getPlayersForTeams(teamIds) {
  const ids = (teamIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
  if (!ids.length) return [];
  try {
    // Aged for the career (worldPlayers.js): the retired left out, best first again;
    // after the world's transfers (worldMarket.js): who left gone, who joined in
    return await clubRows(await queryAll(`SELECT * FROM players WHERE team_id IN (${ids.join(",")}) ORDER BY overall DESC`), ids);
  } catch (e) {
    console.error("getPlayersForTeams:", e);
    return [];
  }
}

/**
 * Players of the given nationalities (tournament squads, utils/tournamentFlow.js);
 * `perPosition` keeps only each nation's best N per position.
 */
export async function getPlayersByNationalities(nationalities, perPosition = 0) {
  const sql = nationalityPlayersSql(nationalities, perPosition);
  if (!sql) return [];
  try {
    return worldRows(await queryAll(sql), { sort: true });
  } catch (e) {
    console.error("getPlayersByNationalities:", e);
    return [];
  }
}

export async function getPlayersForTeam(teamId) {
  try {
    return await clubRows(await queryAll(`SELECT * FROM players WHERE team_id = ? ORDER BY overall DESC`, [teamId]), [teamId]);
  } catch (e) {
    console.error("getPlayersForTeam:", e);
    return [];
  }
}

export async function getPlayerById(playerId) {
  try {
    return worldRow(await queryFirst(`SELECT * FROM players WHERE player_id = ?`, [playerId]));
  } catch (e) {
    console.error("getPlayerById:", e);
    return null;
  }
}

/** Name, nationality and face of the given players (Settings → real names). */
export async function getPlayerNamesByIds(playerIds) {
  const ids = [...new Set((playerIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x)))];
  const out = [];
  try {
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      out.push(...(await queryAll(`SELECT player_id, short_name, long_name, nationality, player_face_url, team_id FROM players WHERE player_id IN (${chunk.join(",")})`)));
    }
  } catch (e) {
    console.error("getPlayerNamesByIds:", e);
  }
  return out;
}

export async function getDatabaseStats() {
  try {
    const leagues = await queryFirst("SELECT COUNT(*) as count FROM leagues");
    const teams = await queryFirst("SELECT COUNT(*) as count FROM teams");
    const players = await queryFirst("SELECT COUNT(*) as count FROM players");
    return {
      leagues: leagues?.count || 0,
      teams: teams?.count || 0,
      players: players?.count || 0,
    };
  } catch (e) {
    console.error("getDatabaseStats:", e);
    return { leagues: 0, teams: 0, players: 0 };
  }
}

export async function searchPlayers({
  query = "",
  position = "ALL",
  sortBy = "overall",
  limit = 50,
  minOverall = 0,
  maxOverall = 99,
  excludeTeamId = null,
} = {}) {
  try {
    let sql = `SELECT * FROM players WHERE overall BETWEEN ? AND ?`;
    const params = [minOverall, maxOverall];

    if (query) {
      sql += ` AND (short_name LIKE ? OR long_name LIKE ? OR nationality LIKE ?)`;
      const q = `%${query}%`;
      params.push(q, q, q);
    }
    if (position !== "ALL") {
      sql += ` AND position = ?`;
      params.push(position);
    }
    if (excludeTeamId) {
      sql += ` AND team_id != ?`;
      params.push(parseInt(excludeTeamId, 10));
    }

    const sortMap = {
      overall: "overall DESC",
      value: "value_eur DESC",
      age: "age ASC",
      potential: "potential DESC",
      pace: "pace DESC",
      shooting: "shooting DESC",
      name: "short_name ASC",
    };
    sql += ` ORDER BY ${sortMap[sortBy] || "overall DESC"} LIMIT ?`;
    params.push(limit);
    return worldRows(await queryAll(sql, params));
  } catch (e) {
    console.error("searchPlayers:", e);
    return [];
  }
}

export async function getTransferMarketPlayers({
  count = 50,
  minOverall = 50,
  maxOverall = 90,
  excludeTeamId = null,
  keepRetired = false,
} = {}) {
  try {
    let sql = `SELECT * FROM players WHERE overall BETWEEN ? AND ?`;
    const params = [minOverall, maxOverall];
    if (excludeTeamId) {
      sql += ` AND team_id != ?`;
      params.push(parseInt(excludeTeamId, 10));
    }
    sql += ` ORDER BY RANDOM() LIMIT ?`;
    params.push(count);
    // keepRetired: the market turns the world's retirees into regens (worldPlayers.worldRegens)
    return worldRows(await queryAll(sql, params), { keepRetired });
  } catch (e) {
    console.error("getTransferMarketPlayers:", e);
    return [];
  }
}

/**
 * Every club player, light (worldSim.js: the other leagues' squads, their
 * simulated stats and their transfers). Raw database values: worldSim ages
 * them per season.
 */
export async function getWorldPoolRows() {
  try {
    return await queryAll(`SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL`);
  } catch (e) {
    console.error("getWorldPoolRows:", e);
    return [];
  }
}

/** Full rows of the given players (aged; worldSim's signings into the league). */
export async function getPlayersByIds(playerIds) {
  const ids = [...new Set((playerIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x)))];
  if (!ids.length) return [];
  try {
    return worldRows(await queryAll(`SELECT * FROM players WHERE player_id IN (${ids.join(",")})`), { keepRetired: true });
  } catch (e) {
    console.error("getPlayersByIds:", e);
    return [];
  }
}

export async function getLeagueDestinations(leagueId) {
  try {
    return await queryAll(
      `SELECT * FROM league_destinations WHERE league_id = ? ORDER BY position_start ASC`,
      [leagueId],
    );
  } catch (e) {
    console.error("getLeagueDestinations:", e);
    return [];
  }
}

export async function getTeamDetails(teamId) {
  try {
    return await queryFirst(`SELECT * FROM teams WHERE team_id = ?`, [teamId]);
  } catch (e) {
    console.error("getTeamDetails:", e);
    return null;
  }
}

export async function getTeamBrandingRows() {
  try {
    return await queryAll(
      "SELECT team_id, team_logo_url, team_name, team_color FROM teams WHERE team_logo_url IS NOT NULL AND team_logo_url != ''",
    );
  } catch (e) {
    console.error("getTeamBrandingRows:", e);
    return [];
  }
}

/** Every club's logo and colour for the Ultimate Team cards (the newest database, as their card pool). */
export async function getClubLooks() {
  try {
    return await queryAll("SELECT team_id, team_logo_url, team_color FROM teams", [], LATEST_EDITION);
  } catch (e) {
    console.error("getClubLooks:", e);
    return [];
  }
}

export async function closeDatabase() {
  for (const ed of Object.keys(handles)) {
    const db = handles[ed];
    delete handles[ed];
    await db.closeAsync();
  }
}

export const isDatabaseReady = () => !!handles[activeEdition()];

/** Lightweight rows for the Ultimate Team card pool (always the newest database). */
export async function getCardPool(minOverall = 50) {
  try {
    return await queryAll(`SELECT player_id, short_name, overall, potential, position, original_positions, nationality, team_id, team_name, league_id, league_name, pace, shooting, passing, defending, dribbling, physic, player_face_url, age, height_cm, skill_moves, goalkeeping_diving, goalkeeping_handling, goalkeeping_kicking, goalkeeping_reflexes, goalkeeping_positioning, movement_sprint_speed FROM players WHERE overall >= ? AND team_id IS NOT NULL`, [minOverall], LATEST_EDITION);
  } catch (e) {
    console.error("getCardPool:", e);
    return [];
  }
}
