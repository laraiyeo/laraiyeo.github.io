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
import { activeEdition, editionInfo, LATEST_EDITION } from "./edition";

const BUNDLED = {
  26: () => require("../../assets/data/football.db"),
  27: () => require("../../assets/data/football27.db"),
};
const handles = {}; // edition → open database (edition.js)
const opening = {};

async function loadSqlJs() {
  const initSqlJs = require("sql.js/dist/sql-wasm-browser.js");
  const wasmAsset = Asset.fromModule(
    require("sql.js/dist/sql-wasm-browser.wasm"),
  );
  await wasmAsset.downloadAsync();
  const wasmUrl = wasmAsset.localUri || wasmAsset.uri;
  return initSqlJs({ locateFile: () => wasmUrl });
}

export async function initDatabase(edition = activeEdition()) {
  if (handles[edition]) return handles[edition];
  if (!opening[edition])
    opening[edition] = (async () => {
      const SQL = await loadSqlJs();
      const asset = Asset.fromModule(BUNDLED[edition]());
      await asset.downloadAsync();
      const res = await fetch(asset.localUri || asset.uri);
      if (!res.ok) throw new Error(`${editionInfo(edition).db} fetch failed: ${res.status}`);
      handles[edition] = new SQL.Database(new Uint8Array(await res.arrayBuffer()));
      return handles[edition];
    })()
      .catch((e) => {
        console.error("Web database init failed:", e);
        throw e;
      })
      .finally(() => {
        delete opening[edition];
      });
  return opening[edition];
}

// (the edition is read as the call is made, so a career change can't redirect it)
async function queryAll(sql, params = [], edition = activeEdition()) {
  const db = await initDatabase(edition);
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

async function queryFirst(sql, params = [], edition = activeEdition()) {
  return (await queryAll(sql, params, edition))[0] || null;
}

export async function getLeagues(minTeams = 10) {
  return await queryAll(
    `SELECT league_id, league_name, league_short_name, league_color, league_logo_url, league_api_id, league_level, team_count, country
     FROM leagues WHERE team_count >= ?
     ORDER BY league_level ASC, team_count DESC`,
    [minTeams],
  );
}

export async function getCountries(minTeams = 10) {
  return await queryAll(
    `SELECT country, COUNT(*) as league_count, SUM(team_count) as total_teams
     FROM leagues WHERE team_count >= ? AND country IS NOT NULL AND country != ''
     GROUP BY country ORDER BY total_teams DESC`,
    [minTeams],
  );
}

export async function getLeaguesByCountry(country, minTeams = 10) {
  return await queryAll(
    `SELECT league_id, league_name, league_short_name, league_color, league_logo_url, league_api_id, league_level, team_count, country
     FROM leagues WHERE country = ? AND team_count >= ? AND league_level <= 2
     ORDER BY league_level ASC, team_count DESC`,
    [country, minTeams],
  );
}

export async function getTeamsInLeague(leagueId) {
  return await queryAll(
    `SELECT team_id, team_name, display_name, short_name, symbolic_name,
            team_color, team_away_color, team_logo_url,
            league_id, league_name, avg_overall, player_count
     FROM teams WHERE league_id = ? ORDER BY avg_overall DESC`,
    [leagueId],
  );
}

export async function getAllTeams() {
  return await queryAll(
    `SELECT team_id, team_name, display_name, short_name, symbolic_name,
            team_color, team_away_color, team_logo_url,
            league_id, league_name, avg_overall, player_count
     FROM teams ORDER BY avg_overall DESC`,
  );
}

export async function getPlayersForTeams(teamIds) {
  const ids = (teamIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
  if (!ids.length) return [];
  // Aged for the career (worldPlayers.js): the retired left out, best first again;
  // after the world's transfers (worldMarket.js): who left gone, who joined in
  return clubRows(await queryAll(`SELECT * FROM players WHERE team_id IN (${ids.join(",")}) ORDER BY overall DESC`), ids);
}

async function clubRows(rows, ids) {
  const extra = movedInto(ids).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x));
  const all = extra.length ? rows.concat(await queryAll(`SELECT * FROM players WHERE player_id IN (${extra.join(",")})`)) : rows;
  return atClubs(worldRows(all, { sort: true }), ids);
}

/** Players of the given nationalities (see database.js). */
export async function getPlayersByNationalities(nationalities, perPosition = 0) {
  const sql = nationalityPlayersSql(nationalities, perPosition);
  return sql ? worldRows(await queryAll(sql), { sort: true }) : [];
}

export async function getPlayersForTeam(teamId) {
  return clubRows(await queryAll(`SELECT * FROM players WHERE team_id = ? ORDER BY overall DESC`, [teamId]), [teamId]);
}

export async function getPlayerById(playerId) {
  return worldRow(await queryFirst(`SELECT * FROM players WHERE player_id = ?`, [playerId]));
}

/** Name, nationality and face of the given players (Settings → real names). */
export async function getPlayerNamesByIds(playerIds) {
  const ids = [...new Set((playerIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x)))];
  const out = [];
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    out.push(...await queryAll(`SELECT player_id, short_name, long_name, nationality, player_face_url, team_id FROM players WHERE player_id IN (${chunk.join(",")})`));
  }
  return out;
}

export async function getDatabaseStats() {
  return {
    leagues: (await queryFirst("SELECT COUNT(*) as count FROM leagues"))?.count || 0,
    teams: (await queryFirst("SELECT COUNT(*) as count FROM teams"))?.count || 0,
    players: (await queryFirst("SELECT COUNT(*) as count FROM players"))?.count || 0,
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
}

export async function getTransferMarketPlayers({
  count = 50,
  minOverall = 50,
  maxOverall = 90,
  excludeTeamId = null,
  keepRetired = false,
} = {}) {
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
}

/** Every club player, light (see database.js). */
export async function getWorldPoolRows() {
  return await queryAll(`SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL`);
}

/** Full rows of the given players (see database.js). */
export async function getPlayersByIds(playerIds) {
  const ids = [...new Set((playerIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isFinite(x)))];
  if (!ids.length) return [];
  return worldRows(await queryAll(`SELECT * FROM players WHERE player_id IN (${ids.join(",")})`), { keepRetired: true });
}

export async function getLeagueDestinations(leagueId) {
  return await queryAll(
    `SELECT * FROM league_destinations WHERE league_id = ? ORDER BY position_start ASC`,
    [leagueId],
  );
}

export async function getTeamDetails(teamId) {
  return await queryFirst(`SELECT * FROM teams WHERE team_id = ?`, [teamId]);
}

export async function getTeamBrandingRows() {
  return await queryAll(
    "SELECT team_id, team_logo_url, team_name, team_color FROM teams WHERE team_logo_url IS NOT NULL AND team_logo_url != ''",
  );
}

/** Every club's logo and colour for the Ultimate Team cards (the newest database, as their card pool). */
export async function getClubLooks() {
  return await queryAll("SELECT team_id, team_logo_url, team_color FROM teams", [], LATEST_EDITION);
}

export async function closeDatabase() {
  for (const ed of Object.keys(handles)) {
    handles[ed].close();
    delete handles[ed];
  }
}

export const isDatabaseReady = () => !!handles[activeEdition()];

/** Lightweight rows for the Ultimate Team card pool (always the newest database). */
export async function getCardPool(minOverall = 50) {
  return await queryAll(`SELECT player_id, short_name, overall, potential, position, original_positions, nationality, team_id, team_name, league_id, league_name, pace, shooting, passing, defending, dribbling, physic, player_face_url, age, height_cm, skill_moves, goalkeeping_diving, goalkeeping_handling, goalkeeping_kicking, goalkeeping_reflexes, goalkeeping_positioning, movement_sprint_speed FROM players WHERE overall >= ? AND team_id IS NOT NULL`, [minOverall], LATEST_EDITION);
}
