/**
 * database.js
 *
 * Database service layer for the Football Manager app.
 * Uses expo-sqlite to open the bundled football.db on first launch,
 * then provides query helpers for teams, players, and leagues.
 *
 * Architecture:
 *   - football.db (bundled, read-only reference data) -> copied to app SQLite dir on first launch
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

let db = null;
let dbReady = false;

// ── Query helpers (expo-sqlite v55: prepareAsync -> executeAsync -> getAllAsync/getFirstAsync) ──

async function queryAll(sql, params = []) {
  const stmt = await db.prepareAsync(sql);
  try {
    const result = await stmt.executeAsync(params);
    return await result.getAllAsync();
  } finally {
    await stmt.finalizeAsync();
  }
}

async function queryFirst(sql, params = []) {
  const stmt = await db.prepareAsync(sql);
  try {
    const result = await stmt.executeAsync(params);
    return (await result.getFirstAsync()) || null;
  } finally {
    await stmt.finalizeAsync();
  }
}

// ── Database initialization ──

const DB_NAME = "football.db";

/**
 * Initialize the database by copying the bundled .db file from assets
 * to the app's SQLite directory (only on first launch), then opening it.
 */
export async function initDatabase() {
  if (dbReady && db) return db;

  try {
    if (Platform.OS === "web") {
      console.log("⚠️  SQLite not supported on web, skipping DB init");
      return null;
    }

    // expo-sqlite stores databases under <documentDirectory>/SQLite/
    const sqliteDir = `${FileSystem.documentDirectory}SQLite/`;
    const dbPath = `${sqliteDir}${DB_NAME}`;

    // Ensure the SQLite directory exists
    const dirInfo = await FileSystem.getInfoAsync(sqliteDir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(sqliteDir, { intermediates: true });
    }

    // Check if DB file already exists on disk
    const fileInfo = await FileSystem.getInfoAsync(dbPath);
    if (!fileInfo.exists) {
      console.log("📦 Copying bundled football.db to SQLite directory...");
      const asset = Asset.fromModule(require("../../assets/data/football.db"));
      await asset.downloadAsync();
      const sourceUri = asset.localUri || asset.uri;
      console.log("   Source:", sourceUri);
      console.log("   Dest:", dbPath);
      await FileSystem.copyAsync({ from: sourceUri, to: dbPath });
      console.log("✅ football.db copied successfully");
    } else {
      console.log("✅ football.db already exists on disk");
    }

    // Try to open the database
    db = await SQLite.openDatabaseAsync(DB_NAME);

    // Verify tables and schema are up to date
    let tableCheck = await queryFirst(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='players'",
    );

    // Also check that the teams table has the branding columns (added after initial release)
    let schemaOk = false;
    if (tableCheck) {
      try {
        const colCheck = await queryFirst(
          "SELECT team_color FROM teams LIMIT 1",
        );
        // Also check that leagues table has logo_url column
        const leagueColCheck = await queryFirst(
          "SELECT league_api_id FROM leagues LIMIT 1",
        );
        // Also check that players table has position_ratings column
        const posRatingCheck = await queryFirst(
          "SELECT position_ratings FROM players LIMIT 1",
        );
        schemaOk = !!colCheck && !!leagueColCheck && !!posRatingCheck;
      } catch (e) {
        // Column doesn't exist → schema is outdated
        schemaOk = false;
      }
      if (!schemaOk) {
        console.log(
          "⚠️  DB schema outdated (missing team branding or league logo columns) — re-copying...",
        );
        // Clear image cache so stale team/league logos are re-downloaded
        await clearFaceCache().catch(() => {});
      }
    }

    if (!tableCheck || !schemaOk) {
      // The cached connection is stale (empty DB) or has old schema. Close it, delete the
      // cached reference, re-copy the file, and open fresh.
      console.error(
        "❌ Players table missing or schema outdated — flushing cache and re-opening...",
      );
      await db.closeAsync();
      await SQLite.deleteDatabaseAsync(DB_NAME);
      db = null;

      // Re-copy the bundled DB to ensure the file on disk is correct
      await FileSystem.deleteAsync(dbPath, { idempotent: true });
      const asset = Asset.fromModule(require("../../assets/data/football.db"));
      await asset.downloadAsync();
      await FileSystem.copyAsync({
        from: asset.localUri || asset.uri,
        to: dbPath,
      });

      // Open fresh
      db = await SQLite.openDatabaseAsync(DB_NAME);

      tableCheck = await queryFirst(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='players'",
      );
      if (!tableCheck) {
        throw new Error("Players table still missing after re-copy");
      }
      // Verify new schema columns exist
      const postCopyColCheck = await queryFirst(
        "SELECT team_color FROM teams LIMIT 1",
      );
      if (!postCopyColCheck) {
        throw new Error("Teams table missing branding columns after re-copy");
      }
      const postCopyLeagueColCheck = await queryFirst(
        "SELECT league_api_id FROM leagues LIMIT 1",
      );
      if (!postCopyLeagueColCheck) {
        throw new Error(
          "Leagues table missing league_api_id column after re-copy",
        );
      }
      const postCopyPosRatingCheck = await queryFirst(
        "SELECT position_ratings FROM players LIMIT 1",
      );
      if (!postCopyPosRatingCheck) {
        throw new Error(
          "Players table missing position_ratings column after re-copy",
        );
      }
    }

    // Quick sanity check — count players
    const countRow = await queryFirst("SELECT COUNT(*) as count FROM players");
    console.log(`✅ Database ready — ${countRow?.count ?? 0} players`);

    dbReady = true;
    return db;
  } catch (error) {
    console.error("❌ Database init failed:", error);
    // Last-ditch fallback: maybe the DB is already open from a previous run
    try {
      if (db) {
        const check = await queryFirst(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='players'",
        );
        if (check) {
          dbReady = true;
          return db;
        }
      }
    } catch (_) {
      // ignore
    }
    db = null;
    dbReady = false;
    throw error;
  }
}

// ── Public query methods ──

export async function getLeagues(minTeams = 10) {
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
  try {
    return await clubRows(await queryAll(`SELECT * FROM players WHERE team_id = ? ORDER BY overall DESC`, [teamId]), [teamId]);
  } catch (e) {
    console.error("getPlayersForTeam:", e);
    return [];
  }
}

export async function getPlayerById(playerId) {
  if (!db) await initDatabase();
  try {
    return worldRow(await queryFirst(`SELECT * FROM players WHERE player_id = ?`, [playerId]));
  } catch (e) {
    console.error("getPlayerById:", e);
    return null;
  }
}

/** Name, nationality and face of the given players (Settings → real names). */
export async function getPlayerNamesByIds(playerIds) {
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
  try {
    return await queryAll(`SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL`);
  } catch (e) {
    console.error("getWorldPoolRows:", e);
    return [];
  }
}

/** Full rows of the given players (aged; worldSim's signings into the league). */
export async function getPlayersByIds(playerIds) {
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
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
  if (!db) await initDatabase();
  try {
    return await queryFirst(`SELECT * FROM teams WHERE team_id = ?`, [teamId]);
  } catch (e) {
    console.error("getTeamDetails:", e);
    return null;
  }
}

export async function getTeamBrandingRows() {
  if (!db) await initDatabase();
  try {
    return await queryAll(
      "SELECT team_id, team_logo_url, team_name, team_color FROM teams WHERE team_logo_url IS NOT NULL AND team_logo_url != ''",
    );
  } catch (e) {
    console.error("getTeamBrandingRows:", e);
    return [];
  }
}

export async function closeDatabase() {
  if (db) {
    await db.closeAsync();
    db = null;
    dbReady = false;
  }
}

export function isDatabaseReady() {
  return dbReady;
}

/** Lightweight rows for the Ultimate Team card pool. */
export async function getCardPool(minOverall = 50) {
  if (!db) await initDatabase();
  try {
    return await queryAll(`SELECT player_id, short_name, overall, potential, position, original_positions, nationality, team_id, team_name, league_id, league_name, pace, shooting, passing, defending, dribbling, physic, player_face_url, age, height_cm, skill_moves, goalkeeping_diving, goalkeeping_handling, goalkeeping_kicking, goalkeeping_reflexes, goalkeeping_positioning, movement_sprint_speed FROM players WHERE overall >= ? AND team_id IS NOT NULL`, [minOverall]);
  } catch (e) {
    console.error("getCardPool:", e);
    return [];
  }
}
