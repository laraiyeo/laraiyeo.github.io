/**
 * database.web.js
 *
 * Web implementation of the database service. Metro picks this file instead
 * of database.js when bundling for web, because expo-sqlite cannot open the
 * bundled football.db in a browser. We load the same .db file with sql.js
 * (SQLite compiled to WebAssembly) so the web build plays with real data.
 *
 * The exported API mirrors database.js exactly.
 */

import { worldRows, worldRow, movedInto, atClubs } from "./worldPlayers";
import { nationalityPlayersSql } from "./tournamentSql";
import { Asset } from "expo-asset";

let db = null;
let dbReady = false;
let initPromise = null;

async function loadSqlJs() {
  const initSqlJs = require("sql.js/dist/sql-wasm-browser.js");
  const wasmAsset = Asset.fromModule(
    require("sql.js/dist/sql-wasm-browser.wasm"),
  );
  await wasmAsset.downloadAsync();
  const wasmUrl = wasmAsset.localUri || wasmAsset.uri;
  return initSqlJs({ locateFile: () => wasmUrl });
}

export async function initDatabase() {
  if (dbReady && db) return db;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const SQL = await loadSqlJs();
    const dbAsset = Asset.fromModule(require("../../assets/data/football.db"));
    await dbAsset.downloadAsync();
    const res = await fetch(dbAsset.localUri || dbAsset.uri);
    if (!res.ok) throw new Error(`football.db fetch failed: ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    db = new SQL.Database(buf);
    dbReady = true;
    return db;
  })();

  try {
    return await initPromise;
  } catch (e) {
    initPromise = null;
    console.error("❌ Web database init failed:", e);
    throw e;
  }
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

function queryFirst(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows[0] || null;
}

async function ensure() {
  if (!db) await initDatabase();
}

export async function getLeagues(minTeams = 10) {
  await ensure();
  return queryAll(
    `SELECT league_id, league_name, league_short_name, league_color, league_logo_url, league_api_id, league_level, team_count, country
     FROM leagues WHERE team_count >= ?
     ORDER BY league_level ASC, team_count DESC`,
    [minTeams],
  );
}

export async function getCountries(minTeams = 10) {
  await ensure();
  return queryAll(
    `SELECT country, COUNT(*) as league_count, SUM(team_count) as total_teams
     FROM leagues WHERE team_count >= ? AND country IS NOT NULL AND country != ''
     GROUP BY country ORDER BY total_teams DESC`,
    [minTeams],
  );
}

export async function getLeaguesByCountry(country, minTeams = 10) {
  await ensure();
  return queryAll(
    `SELECT league_id, league_name, league_short_name, league_color, league_logo_url, league_api_id, league_level, team_count, country
     FROM leagues WHERE country = ? AND team_count >= ? AND league_level <= 2
     ORDER BY league_level ASC, team_count DESC`,
    [country, minTeams],
  );
}

export async function getTeamsInLeague(leagueId) {
  await ensure();
  return queryAll(
    `SELECT team_id, team_name, display_name, short_name, symbolic_name,
            team_color, team_away_color, team_logo_url,
            league_id, league_name, avg_overall, player_count
     FROM teams WHERE league_id = ? ORDER BY avg_overall DESC`,
    [leagueId],
  );
}

export async function getAllTeams() {
  await ensure();
  return queryAll(
    `SELECT team_id, team_name, display_name, short_name, symbolic_name,
            team_color, team_away_color, team_logo_url,
            league_id, league_name, avg_overall, player_count
     FROM teams ORDER BY avg_overall DESC`,
  );
}

export async function getPlayersForTeams(teamIds) {
  await ensure();
  const ids = (teamIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
  if (!ids.length) return [];
  // Aged for the career (worldPlayers.js): the retired left out, best first again;
  // after the world's transfers (worldMarket.js): who left gone, who joined in
  return clubRows(queryAll(`SELECT * FROM players WHERE team_id IN (${ids.join(",")}) ORDER BY overall DESC`), ids);
}

function clubRows(rows, ids) {
  const extra = movedInto(ids).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
  const all = extra.length ? rows.concat(queryAll(`SELECT * FROM players WHERE player_id IN (${extra.join(",")})`)) : rows;
  return atClubs(worldRows(all, { sort: true }), ids);
}

/** Players of the given nationalities (see database.js). */
export async function getPlayersByNationalities(nationalities, perPosition = 0) {
  await ensure();
  const sql = nationalityPlayersSql(nationalities, perPosition);
  return sql ? worldRows(queryAll(sql), { sort: true }) : [];
}

export async function getPlayersForTeam(teamId) {
  await ensure();
  return clubRows(queryAll(`SELECT * FROM players WHERE team_id = ? ORDER BY overall DESC`, [teamId]), [teamId]);
}

export async function getPlayerById(playerId) {
  await ensure();
  return worldRow(queryFirst(`SELECT * FROM players WHERE player_id = ?`, [playerId]));
}

/** Name, nationality and face of the given players (Settings → real names). */
export async function getPlayerNamesByIds(playerIds) {
  await ensure();
  const ids = [...new Set((playerIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x)))];
  const out = [];
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    out.push(...queryAll(`SELECT player_id, short_name, long_name, nationality, player_face_url, team_id FROM players WHERE player_id IN (${chunk.join(",")})`));
  }
  return out;
}

export async function getDatabaseStats() {
  await ensure();
  return {
    leagues: queryFirst("SELECT COUNT(*) as count FROM leagues")?.count || 0,
    teams: queryFirst("SELECT COUNT(*) as count FROM teams")?.count || 0,
    players: queryFirst("SELECT COUNT(*) as count FROM players")?.count || 0,
  };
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
  await ensure();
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
  return worldRows(queryAll(sql, params));
}

export async function getTransferMarketPlayers({
  count = 50,
  minOverall = 50,
  maxOverall = 90,
  excludeTeamId = null,
  keepRetired = false,
} = {}) {
  await ensure();
  let sql = `SELECT * FROM players WHERE overall BETWEEN ? AND ?`;
  const params = [minOverall, maxOverall];
  if (excludeTeamId) {
    sql += ` AND team_id != ?`;
    params.push(parseInt(excludeTeamId, 10));
  }
  sql += ` ORDER BY RANDOM() LIMIT ?`;
  params.push(count);
  // keepRetired: the market turns the world's retirees into regens (worldPlayers.worldRegens)
  return worldRows(queryAll(sql, params), { keepRetired });
}

/** Every club player, light (see database.js). */
export async function getWorldPoolRows() {
  await ensure();
  return queryAll(`SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL`);
}

/** Full rows of the given players (see database.js). */
export async function getPlayersByIds(playerIds) {
  await ensure();
  const ids = [...new Set((playerIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x)))];
  if (!ids.length) return [];
  return worldRows(queryAll(`SELECT * FROM players WHERE player_id IN (${ids.join(",")})`), { keepRetired: true });
}

export async function getLeagueDestinations(leagueId) {
  await ensure();
  return queryAll(
    `SELECT * FROM league_destinations WHERE league_id = ? ORDER BY position_start ASC`,
    [leagueId],
  );
}

export async function getTeamDetails(teamId) {
  await ensure();
  return queryFirst(`SELECT * FROM teams WHERE team_id = ?`, [teamId]);
}

export async function getTeamBrandingRows() {
  await ensure();
  return queryAll(
    "SELECT team_id, team_logo_url, team_name, team_color FROM teams WHERE team_logo_url IS NOT NULL AND team_logo_url != ''",
  );
}

export async function closeDatabase() {
  if (db) {
    db.close();
    db = null;
    dbReady = false;
    initPromise = null;
  }
}

export function isDatabaseReady() {
  return dbReady;
}

/** Lightweight rows for the Ultimate Team card pool. */
export async function getCardPool(minOverall = 50) {
  await ensure();
  return queryAll(`SELECT player_id, short_name, overall, potential, position, original_positions, nationality, team_id, team_name, league_id, league_name, pace, shooting, passing, defending, dribbling, physic, player_face_url, age, height_cm, skill_moves, goalkeeping_diving, goalkeeping_handling, goalkeeping_kicking, goalkeeping_reflexes, goalkeeping_positioning, movement_sprint_speed FROM players WHERE overall >= ? AND team_id IS NOT NULL`, [minOverall]);
}
