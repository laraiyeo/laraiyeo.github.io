/**
 * buildDatabase.js
 *
 * Converts a player CSV into a SQLite database the app bundles and queries at
 * runtime — one per edition (src/utils/edition.js):
 *   26  assets/FC26_20250921.csv → assets/data/football.db   (older careers)
 *   27  assets/FC27_20261124.csv → assets/data/football27.db (new careers;
 *       the CSV comes from scripts/convertFC27.js)
 *
 * Usage:
 *   npm run build-db              (edition 27)
 *   node scripts/buildDatabase.js 26
 *
 * Club names, colours and badges: edition 26 matches league_teams.csv by name;
 * edition 27 takes them over from football.db by club id, then lays the
 * current season's league_teams_27.csv (scripts/fetchLeagues.js) on top.
 *
 * Requires: sql.js  (npm install sql.js --save-dev)
 */

const initSqlJs = require("sql.js");
const fs = require("fs");
const path = require("path");

// ── Paths ──
const EDITION = Number(process.argv[2]) === 26 ? 26 : 27;
const CSV_PATH = path.join(__dirname, "..", "assets", EDITION === 26 ? "FC26_20250921.csv" : "FC27_20261124.csv");
const TEAMS_CSV = path.join(__dirname, "..", "assets", "league_teams.csv");
const DEST_CSV = path.join(
  __dirname,
  "..",
  "assets",
  "league_destinations.csv",
);
const OUT_DIR = path.join(__dirname, "..", "assets", "data");
const DB_26 = path.join(OUT_DIR, "football.db");
const DB_PATH = EDITION === 26 ? DB_26 : path.join(OUT_DIR, "football27.db");

// ── Position mapping ──
function mapPosition(posStr) {
  if (!posStr) return "MID";
  const first = posStr.split(",")[0].trim().toUpperCase();
  if (first === "GK") return "GK";
  if (["CB", "LB", "RB", "LWB", "RWB", "SW"].includes(first)) return "DEF";
  if (["ST", "CF", "LF", "RF", "RW", "LW"].includes(first)) return "FWD";
  // CM, CDM, CAM, LM, RM, AM, DM → MID
  return "MID";
}

// ── CSV parser (handles quoted fields with commas/newlines) ──
function parseCSV(text) {
  const rows = [];
  let current = "";
  let inQuotes = false;
  let row = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(current.trim());
        current = "";
      } else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
        if (ch === "\r") i++; // skip \r in \r\n
        row.push(current.trim());
        if (row.length > 1 || row[0] !== "") rows.push(row);
        row = [];
        current = "";
      } else {
        current += ch;
      }
    }
  }
  // Last field / row
  row.push(current.trim());
  if (row.length > 1 || row[0] !== "") rows.push(row);

  return rows;
}

// ── Safe integer parser ──
function safeInt(val, fallback = 0) {
  if (val === "" || val === null || val === undefined) return fallback;
  const n = parseInt(val, 10);
  return isNaN(n) ? fallback : n;
}

function safeFloat(val, fallback = 0) {
  if (val === "" || val === null || val === undefined) return fallback;
  const n = parseFloat(val);
  return isNaN(n) ? fallback : n;
}

// Normalize a team/league name for fuzzy matching
function normalize(name) {
  return (name || "")
    .toLowerCase()
    .replace(
      /\b(fc|afc|cf|ssc|tsg|rcd|rc|ogc|ud|us|sc|sv|vfl|vfb|1\.|fsv)\b/g,
      "",
    )
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Extra-compact version (no spaces at all) for fallback matching
function normalizeCompact(name) {
  return normalize(name).replace(/\s+/g, "");
}

// Manual league name aliases (API name → FC26 name substring)
const leagueAliases = {
  laliga: "la liga",
  ligue: "ligue 1",
  mls: "major league soccer",
};

// ── Edition 27: club and league branding ──
/** SportsAPI Pro competition → the database's league id. */
const API_LEAGUE = {
  7: 13, 1: 14, 2: 60, 3: 61, 11: 53, 12: 54, 17: 31, 18: 32, 25: 19, 26: 20, 34: 2076, 35: 16, 36: 17,
  57: 10, 73: 308, 78: 68, 98: 4, 61: 50, 104: 39, 113: 7, 649: 350, 618: 83,
  72: 353, 153: 66, 141: 341, 131: 41, 122: 56, 119: 1, 95: 189, 111: 80, 136: 330, 68: 65, 150: 2012, 151: 351, 6172: 2149,
  // only a few clubs of these are in the player data
  84: 63, 117: 319, 129: 332, 158: 317, 160: 318, 137: 64, 126: 322, 5618: 313, 549: 2013,
  620: 336, 135: 335, 617: 338, 621: 337, 5062: 2018, 583: 2020, 634: 2019, 5055: 2017,
};
const LETTERS = { ø: "o", Ø: "O", ł: "l", Ł: "L", ı: "i", đ: "d", æ: "ae", ß: "ss" };
const plainText = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[øØłŁıđæß]/g, (c) => LETTERS[c]);
const nameWords = (n) =>
  plainText(n).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter((w) => w && !/^(fc|afc|cf|sc|sv|ac|as|us|sk|fk|the|de|club)$/.test(w));
/** 0–1: how much two club names share (whole words, and prefixes such as Atl. / Man). */
function nameScore(a, b) {
  const x = nameWords(a);
  const y = nameWords(b);
  if (!x.length || !y.length) return 0;
  if (x.join("") === y.join("")) return 1;
  let hit = 0;
  for (const w of x) if (y.includes(w)) hit += w.length;
  else if (w.length >= 3 && y.some((v) => v.length >= 3 && (v.startsWith(w) || w.startsWith(v)))) hit += 2;
  return hit / Math.max(1, Math.max(x.join("").length, y.join("").length));
}
/** Clubs the two sources call by different names: database id → the table's name. */
const TABLE_NAME = {
  247: "PSV Eindhoven", 1896: "SC Braga", 819384: "Hearts", 1798: "MK Dons", 113222: "Al Hazm", 833791: "Al Faysaly",
  271: "Aarhus", 819: "FC Copenhagen", 1756: "Ham-kam", 811580: "Aalesund", 321: "Halmstad", 305: "Bohemians", 423: "St. Patricks",
  110078: "Petrolul Ploiesti", 871596: "Chivas", 812471: "Atlas Guadalajara", 132681: "East Bengal", 1874: "Ferencvaros", 806508: "Omonia Nicosia",
};
/** What the game calls some of them (the table's name isn't what people say). */
const SHOWN_NAME = {
  918: "Bodø/Glimt", 113459: "Kristiansund BK", 271: "AGF Aarhus", 306: "Shamrock Rovers", 1756: "HamKam", 811580: "Aalesund", 423: "St Patrick's Athletic", 871596: "Guadalajara", 812471: "Atlas", 1874: "Ferencváros",
  111594: "GAIS", 114604: "Macarthur FC", 113888: "Qarabağ", 101047: "Dynamo Kyiv", 111328: "Palestino", 110986: "LDU Quito", 563: "Sligo Rovers", 1572: "Drogheda United",
  114168: "Jamshedpur FC", 517: "Botafogo", 113297: "Chennaiyin FC", 113298: "FC Goa", 113257: "Odisha FC", 113040: "NorthEast United",
};
/** Colours of the few clubs neither the table nor clubColours.js has. */
const BY_HAND_COLOUR = { 563: ["#D2122E", "#FFFFFF"], 1572: ["#7A1F3D", "#4DA3DB"], 114168: ["#D71920", "#1D3F8F"] };
/** The table's spelling, with the accents of the player data's ("Gremio" → "Grêmio"). */
function withAccents(name, full) {
  const words = String(full).split(/[\s-]+/);
  return String(name).split(" ").map((w) => words.find((x) => x !== w && plainText(x).toLowerCase() === w.toLowerCase()) || w).join(" ");
}
/**
 * The generated clubs of src/data/lineups27.js that are in a table we have:
 * their badge, away colour and short name (src/data/lineupBadges27.js).
 */
function badgeLineups(rows, at, inData) {
  const dir = path.join(__dirname, "..", "src", "data");
  const src = fs.readFileSync(path.join(dir, "lineups27.js"), "utf-8");
  const lineups = new Function(src.slice(src.indexOf("export const LINEUPS_27")).replace("export const LINEUPS_27 =", "return"))();
  const COUNTRY = { NED: "Netherlands", POR: "Portugal", BEL: "Belgium", TUR: "Turkiye", SCO: "Scotland", ESP: "Spain", FRA: "France", ITA: "Italy", BRA: "Brazil", ARG: "Argentina", JPN: "Japan", KSA: "Saudi Arabia", KOR: "South Korea",
    GRE: "Greece", CZE: "Czechia", UKR: "Ukraine", CRO: "Croatia", CYP: "Cyprus", HUN: "Hungary", FIN: "Finland", AZE: "Azerbaijan", UAE: "UAE", COL: "Colombia", CHI: "Chile", URU: "Uruguay", PAR: "Paraguay", ECU: "Ecuador", PER: "Peru", VEN: "Venezuela", BOL: "Bolivia", IND: "India" };
  const out = {};
  const without = [];
  let n = 0;
  for (const [key, clubs] of Object.entries(lineups)) {
    // (a lower division's club may have been promoted: only under exactly its own name)
    const least = /1$/.test(key) ? 0.5 : 0.9;
    const list = rows.filter((r) => !inData.has(r) && r[at.country] === COUNTRY[key.slice(0, 3)]);
    if (!list.length) continue;
    const pairs = [];
    clubs.forEach(([name, , , team, alias], i) => {
      if (team === "B") return;
      for (const r of list) {
        const s = Math.max(...[name, alias].filter(Boolean).flatMap((a) => [r[at.team_name], r[at.team_long_name]].filter(Boolean).map((b) => nameScore(a, b))));
        if (s >= least) pairs.push([s, i, r]);
      }
    });
    pairs.sort((a, b) => b[0] - a[0]);
    const got = {};
    const used = new Set();
    for (const [, i, r] of pairs) {
      if (got[i] || used.has(r)) continue;
      used.add(r);
      got[i] = [(r[at.team_image_url].match(/competitors\/(.+)$/) || [])[1] || "", r[at.team_away_color] || "#FFFFFF", r[at.team_symbolic_name] || ""];
      n++;
    }
    if (Object.keys(got).length) out[key] = got;
    if (/1$/.test(key)) clubs.forEach((c, i) => got[i] || without.push(`${c[0]} (${key})`));
  }
  fs.writeFileSync(
    path.join(dir, "lineupBadges27.js"),
    `/**
 * lineupBadges27.js — [badge, away colour, letters] of the clubs in lineups27.js
 * that are in a league table we have, by division and place in the line-up.
 * Made by scripts/buildDatabase.js from assets/league_teams_27.csv.
 */
export const LINEUP_BADGES_27 = {
${Object.entries(out).map(([k, g]) => `  ${k}: { ${Object.entries(g).map(([i, v]) => `${i}: ${JSON.stringify(v)}`).join(", ")} },`).join("\n")}
};
`,
  );
  console.log(`   ✅ ${n} clubs outside the player data have a badge`);
  if (without.length) console.log(`   ⚠️  No badge (not in a table): ${without.join(", ")}`);
}
/** Short names that share no word with the full one. */
const SAME_CLUB = new Set(["QPR", "Lyon", "PSG", "Wolves", "Brest", "Laval", "Rodez"]);
function brandFrom26(db, SQL, leagueMap) {
  const old = new SQL.Database(fs.readFileSync(DB_26));
  const all = (sql) => {
    const st = old.prepare(sql);
    const out = [];
    while (st.step()) out.push(st.getAsObject());
    st.free();
    return out;
  };
  let kept = 0;
  const wrong = [];
  for (const t of all("SELECT * FROM teams WHERE team_color IS NOT NULL AND team_color != ''")) {
    if (nameScore(t.display_name, t.team_name) < 0.3 && !SAME_CLUB.has(t.display_name)) {
      wrong.push(`${t.display_name} for ${t.team_name}`);
      continue;
    }
    db.run("UPDATE teams SET display_name = ?, short_name = ?, symbolic_name = ?, team_color = ?, team_away_color = ?, team_logo_url = ? WHERE team_id = ?",
      [t.display_name, t.short_name, t.symbolic_name, t.team_color, t.team_away_color, t.team_logo_url, t.team_id]);
    kept += db.getRowsModified();
  }
  // The FC 26 name matching gave a few clubs another club's badge (Rangers got Angers'): leave those out
  for (const w of wrong) console.log(`   ⚠️  not taken over: ${w}`);
  for (const l of all("SELECT * FROM leagues"))
    db.run("UPDATE leagues SET league_short_name = ?, league_color = ?, country = ?, league_logo_url = ?, league_api_id = ? WHERE league_id = ?",
      [l.league_short_name, l.league_color, l.country, l.league_logo_url, l.league_api_id, l.league_id]);
  // (league zones come from the game's own rules: src/data/leagueRules.js)
  for (const d of all("SELECT * FROM league_destinations"))
    db.run("INSERT INTO league_destinations (league_id, league_name, destination_name, position_start, position_end, color) VALUES (?, ?, ?, ?, ?, ?)",
      [d.league_id, d.league_name, d.destination_name, d.position_start, d.position_end, d.color]);
  old.close();
  console.log(`   ✅ ${kept} clubs keep their FC 26 names, colours and badges`);

  const csv = path.join(__dirname, "..", "assets", "league_teams_27.csv");
  if (!fs.existsSync(csv)) return console.log("   ⚠️  No league_teams_27.csv yet (scripts/fetchLeagues.js): new clubs have no badge");
  const [head, ...rows] = parseCSV(fs.readFileSync(csv, "utf-8"));
  const at = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
  const byLeague = new Map();
  for (const r of rows) {
    const lid = API_LEAGUE[safeInt(r[at.league_id])];
    if (!lid || !leagueMap.has(lid)) continue;
    if (!byLeague.has(lid)) byLeague.set(lid, []);
    byLeague.get(lid).push(r);
  }
  let matched = 0;
  const missed = [];
  const inData = new Set();
  for (const [lid, list] of byLeague) {
    const st = db.prepare("SELECT team_id, team_name, display_name FROM teams WHERE league_id = ?");
    st.bind([lid]);
    const clubs = [];
    while (st.step()) clubs.push(st.getAsObject());
    st.free();
    // Best pairs first, each club once
    const pairs = [];
    for (const r of list)
      for (const c of clubs) {
        const known = TABLE_NAME[c.team_id];
        if (known && known !== r[at.team_name]) continue;
        const s = known ? 2 : Math.max(...[r[at.team_name], r[at.team_long_name]].filter(Boolean).flatMap((n) => [nameScore(n, c.team_name), nameScore(n, c.display_name || "")]));
        if (s >= 0.34) pairs.push([s, r, c]);
      }
    pairs.sort((a, b) => b[0] - a[0]);
    const usedR = new Set();
    const usedC = new Set();
    for (const [, r, c] of pairs) {
      if (usedR.has(r) || usedC.has(c)) continue;
      usedR.add(r);
      inData.add(r);
      usedC.add(c);
      const name = SHOWN_NAME[c.team_id] || withAccents(r[at.team_name] || r[at.team_long_name], c.team_name);
      db.run("UPDATE teams SET display_name = ?, short_name = ?, symbolic_name = ?, team_color = ?, team_away_color = ?, team_logo_url = ? WHERE team_id = ?",
        [name, r[at.team_short_name] || name, r[at.team_symbolic_name], r[at.team_color], r[at.team_away_color], r[at.team_image_url], c.team_id]);
      matched++;
    }
    for (const r of list) if (!usedR.has(r)) missed.push(`${r[at.team_name]} (${leagueMap.get(lid).name})`);
    const r0 = list[0];
    db.run("UPDATE leagues SET league_api_id = ?, country = ?, league_logo_url = ? WHERE league_id = ?",
      [safeInt(r0[at.league_id]), r0[at.country], `https://api.sportsapipro.com/v1/football/images/competitions/${safeInt(r0[at.league_id])}?imageVersion=1`, lid]);
  }
  for (const [id, name] of Object.entries(SHOWN_NAME)) db.run("UPDATE teams SET display_name = ? WHERE team_id = ? AND (display_name IS NULL OR display_name = '')", [name, Number(id)]);
  for (const [id, [main, away]] of Object.entries(BY_HAND_COLOUR)) db.run("UPDATE teams SET team_color = ?, team_away_color = ? WHERE team_id = ? AND (team_color IS NULL OR team_color = '')", [main, away, Number(id)]);
  console.log(`   ✅ ${matched} clubs updated from league_teams_27.csv, ${missed.length} more in the tables only`);
  badgeLineups(rows, at, inData);
}

/** Shirt colours and patterns (clubColours.js); the patterns go to src/data/clubPatterns.js, by team id. */
function paintClubs(db) {
  const { clubLook } = require("./clubColours");
  const st = db.prepare("SELECT team_id, team_name FROM teams");
  const clubs = [];
  while (st.step()) clubs.push(st.getAsObject());
  st.free();
  const byPattern = {};
  let painted = 0;
  for (const c of clubs) {
    const look = clubLook(c.team_name);
    if (!look) continue;
    db.run("UPDATE teams SET team_color = ?, team_away_color = ? WHERE team_id = ?", [look.main, look.second, c.team_id]);
    painted++;
    (byPattern[look.pattern || "plain"] ||= []).push(Number(c.team_id));
  }
  const lines = Object.entries(byPattern).map(([p, ids]) => `  ${p}: [${ids.sort((a, b) => a - b).join(", ")}],`);
  fs.writeFileSync(
    path.join(__dirname, "..", "src", "data", "clubPatterns.js"),
    `/** clubPatterns.js — the home shirt pattern of real clubs, by team id. Made by scripts/buildDatabase.js from scripts/clubColours.js. */
const BY_PATTERN = {
${lines.join("\n")}
};
const BY_ID = {};
Object.entries(BY_PATTERN).forEach(([p, ids]) => ids.forEach((id) => (BY_ID[id] = p)));

/** "stripes", "hoops", … ("sleeves" = plain with sleeves in the second colour), or null for a club that isn't known. */
export const clubPattern = (id) => BY_ID[id] || null;
`,
  );
  console.log(`   ✅ ${painted} clubs in their own colours`);
}

// ── Main build function ──
async function build() {
  console.log("🏆 Football Manager — Database Builder");
  console.log("======================================\n");

  // Check CSV exists
  if (!fs.existsSync(CSV_PATH)) {
    console.error(`❌ CSV not found at: ${CSV_PATH}`);
    console.error("   See the notes at the top of this script.");
    process.exit(1);
  }

  // Create output directory
  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }

  // Read CSV
  console.log("📄 Reading CSV...");
  const csvText = fs.readFileSync(CSV_PATH, "utf-8");
  const rows = parseCSV(csvText);
  console.log(
    `   Parsed ${rows.length - 1} data rows (${rows[0].length} columns)\n`,
  );

  // Build column index map from header
  const header = rows[0];
  const col = {};
  header.forEach((h, i) => {
    col[h.replace(/[^a-zA-Z0-9_]/g, "_")] = i;
  });

  // Debug: print column names
  console.log(
    "📋 Columns found:",
    Object.keys(col).slice(0, 15).join(", "),
    "...\n",
  );

  // Initialize sql.js
  const SQL = await initSqlJs();
  const db = new SQL.Database();

  // ── Create tables ──
  console.log("🗄️  Creating tables...");

  db.run(`
    CREATE TABLE leagues (
      league_id INTEGER PRIMARY KEY,
      league_name TEXT NOT NULL,
      league_short_name TEXT,
      league_color TEXT,
      league_logo_url TEXT,
      league_api_id INTEGER,
      league_level INTEGER DEFAULT 1,
      team_count INTEGER DEFAULT 0,
      country TEXT
    )
  `);

  db.run(`
    CREATE TABLE teams (
      team_id INTEGER PRIMARY KEY,
      team_name TEXT NOT NULL,
      display_name TEXT,
      short_name TEXT,
      symbolic_name TEXT,
      team_color TEXT,
      team_away_color TEXT,
      team_logo_url TEXT,
      league_id INTEGER,
      league_name TEXT,
      avg_overall REAL DEFAULT 0,
      player_count INTEGER DEFAULT 0,
      FOREIGN KEY (league_id) REFERENCES leagues(league_id)
    )
  `);

  db.run(`
    CREATE TABLE league_destinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      league_id INTEGER,
      league_name TEXT,
      destination_name TEXT,
      position_start INTEGER,
      position_end INTEGER,
      color TEXT,
      FOREIGN KEY (league_id) REFERENCES leagues(league_id)
    )
  `);

  db.run(`
    CREATE TABLE players (
      player_id INTEGER PRIMARY KEY,
      short_name TEXT,
      long_name TEXT,
      position TEXT,
      original_positions TEXT,
      overall INTEGER,
      potential INTEGER,
      age INTEGER,
      pace INTEGER,
      shooting INTEGER,
      passing INTEGER,
      dribbling INTEGER,
      defending INTEGER,
      physic INTEGER,
      value_eur INTEGER,
      wage_eur INTEGER,
      team_id INTEGER,
      team_name TEXT,
      league_id INTEGER,
      league_name TEXT,
      nationality TEXT,
      preferred_foot TEXT,
      height_cm INTEGER,
      weight_kg INTEGER,
      skill_moves INTEGER,
      weak_foot INTEGER,
      international_reputation INTEGER,
      work_rate TEXT,
      player_face_url TEXT,
      player_tags TEXT,
      player_traits TEXT,
      jersey_number INTEGER DEFAULT 0,
      attacking_crossing INTEGER,
      attacking_finishing INTEGER,
      attacking_heading_accuracy INTEGER,
      attacking_short_passing INTEGER,
      attacking_volleys INTEGER,
      skill_dribbling INTEGER,
      skill_curve INTEGER,
      skill_fk_accuracy INTEGER,
      skill_long_passing INTEGER,
      skill_ball_control INTEGER,
      movement_acceleration INTEGER,
      movement_sprint_speed INTEGER,
      movement_agility INTEGER,
      movement_reactions INTEGER,
      movement_balance INTEGER,
      power_shot_power INTEGER,
      power_jumping INTEGER,
      power_stamina INTEGER,
      power_strength INTEGER,
      power_long_shots INTEGER,
      mentality_aggression INTEGER,
      mentality_interceptions INTEGER,
      mentality_positioning INTEGER,
      mentality_vision INTEGER,
      mentality_penalties INTEGER,
      mentality_composure INTEGER,
      defending_marking_awareness INTEGER,
      defending_standing_tackle INTEGER,
      defending_sliding_tackle INTEGER,
      goalkeeping_diving INTEGER,
      goalkeeping_handling INTEGER,
      goalkeeping_kicking INTEGER,
      goalkeeping_positioning INTEGER,
      goalkeeping_reflexes INTEGER,
      position_ratings TEXT,
      FOREIGN KEY (team_id) REFERENCES teams(team_id),
      FOREIGN KEY (league_id) REFERENCES leagues(league_id)
    )
  `);

  db.run(`CREATE INDEX idx_players_team ON players(team_id)`);
  db.run(`CREATE INDEX idx_players_league ON players(league_id)`);
  db.run(`CREATE INDEX idx_players_position ON players(position)`);
  db.run(`CREATE INDEX idx_players_overall ON players(overall DESC)`);
  db.run(`CREATE INDEX idx_teams_league ON teams(league_id)`);

  // ── Parse and insert data ──
  console.log("📥 Inserting players...");

  // Collect unique leagues and teams first
  const leagueMap = new Map(); // league_id → { name, level, teams: Set }
  const teamMap = new Map(); // team_id → { name, league_id, league_name, overalls: [] }
  const playerRows = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 20) continue; // skip malformed rows

    const playerId = safeInt(r[col.player_id]);
    if (!playerId) continue;

    const leagueId = safeInt(r[col.league_id]);
    const leagueName = r[col.league_name] || "Unknown League";
    const leagueLevel = safeInt(r[col.league_level], 1);
    const teamId = safeInt(r[col.club_team_id]);
    const teamName = r[col.club_name] || "Unknown Club";
    const overall = safeInt(r[col.overall]);
    const potential = safeInt(r[col.potential], overall);
    const age = safeInt(r[col.age], 25);

    // Skip players without a team or league
    if (!teamId || !leagueId) continue;

    // Track leagues
    if (!leagueMap.has(leagueId)) {
      leagueMap.set(leagueId, {
        name: leagueName,
        level: leagueLevel,
        teams: new Set(),
      });
    }
    leagueMap.get(leagueId).teams.add(teamId);

    // Track teams
    if (!teamMap.has(teamId)) {
      teamMap.set(teamId, {
        name: teamName,
        leagueId,
        leagueName,
        overalls: [],
      });
    }
    teamMap.get(teamId).overalls.push(overall);

    // Map position
    const mappedPos = mapPosition(r[col.player_positions]);

    playerRows.push({
      playerId,
      shortName: r[col.short_name] || "",
      longName: r[col.long_name] || "",
      position: mappedPos,
      originalPositions: r[col.player_positions] || "",
      overall,
      potential,
      age,
      pace: safeInt(r[col.pace]),
      shooting: safeInt(r[col.shooting]),
      passing: safeInt(r[col.passing]),
      dribbling: safeInt(r[col.dribbling]),
      defending: safeInt(r[col.defending]),
      physic: safeInt(r[col.physic]),
      valueEur: safeInt(r[col.value_eur]),
      wageEur: safeInt(r[col.wage_eur]),
      teamId,
      teamName,
      leagueId,
      leagueName,
      nationality: r[col.nationality_name] || "",
      preferredFoot: r[col.preferred_foot] || "Right",
      heightCm: safeInt(r[col.height_cm]),
      weightKg: safeInt(r[col.weight_kg]),
      skillMoves: safeInt(r[col.skill_moves]),
      weakFoot: safeInt(r[col.weak_foot]),
      internationalReputation: safeInt(r[col.international_reputation]),
      workRate: r[col.work_rate] || "",
      playerFaceUrl: r[col.player_face_url] || "",
      playerTags: r[col.player_tags] || "",
      playerTraits: r[col.player_traits] || "",
      jerseyNumber: safeInt(r[col.club_jersey_number]),
      // Position-specific ratings from CSV (e.g., "85+3" → 85)
      positionRatings: (() => {
        const posCols = [
          "ls",
          "st",
          "rs",
          "lw",
          "lf",
          "cf",
          "rf",
          "rw",
          "lam",
          "cam",
          "ram",
          "lm",
          "lcm",
          "cm",
          "rcm",
          "rm",
          "lwb",
          "ldm",
          "cdm",
          "rdm",
          "rwb",
          "lb",
          "lcb",
          "cb",
          "rcb",
          "rb",
          "gk",
        ];
        const ratings = {};
        for (const pc of posCols) {
          const idx = col[pc];
          if (idx != null) {
            const raw = (r[idx] || "").trim();
            if (raw) {
              const base = parseInt(raw.split("+")[0], 10);
              if (!isNaN(base)) ratings[pc.toUpperCase()] = base;
            }
          }
        }
        return JSON.stringify(ratings);
      })(),
      // Detailed attributes
      attCrossing: safeInt(r[col.attacking_crossing]),
      attFinishing: safeInt(r[col.attacking_finishing]),
      attHeading: safeInt(r[col.attacking_heading_accuracy]),
      attShortPass: safeInt(r[col.attacking_short_passing]),
      attVolleys: safeInt(r[col.attacking_volleys]),
      sklDribbling: safeInt(r[col.skill_dribbling]),
      sklCurve: safeInt(r[col.skill_curve]),
      sklFK: safeInt(r[col.skill_fk_accuracy]),
      sklLongPass: safeInt(r[col.skill_long_passing]),
      sklBallControl: safeInt(r[col.skill_ball_control]),
      movAccel: safeInt(r[col.movement_acceleration]),
      movSprint: safeInt(r[col.movement_sprint_speed]),
      movAgility: safeInt(r[col.movement_agility]),
      movReactions: safeInt(r[col.movement_reactions]),
      movBalance: safeInt(r[col.movement_balance]),
      powShotPower: safeInt(r[col.power_shot_power]),
      powJumping: safeInt(r[col.power_jumping]),
      powStamina: safeInt(r[col.power_stamina]),
      powStrength: safeInt(r[col.power_strength]),
      powLongShots: safeInt(r[col.power_long_shots]),
      menAggression: safeInt(r[col.mentality_aggression]),
      menInterceptions: safeInt(r[col.mentality_interceptions]),
      menPositioning: safeInt(r[col.mentality_positioning]),
      menVision: safeInt(r[col.mentality_vision]),
      menPenalties: safeInt(r[col.mentality_penalties]),
      menComposure: safeInt(r[col.mentality_composure]),
      defMarking: safeInt(r[col.defending_marking_awareness]),
      defStanding: safeInt(r[col.defending_standing_tackle]),
      defSliding: safeInt(r[col.defending_sliding_tackle]),
      gkDiving: safeInt(r[col.goalkeeping_diving]),
      gkHandling: safeInt(r[col.goalkeeping_handling]),
      gkKicking: safeInt(r[col.goalkeeping_kicking]),
      gkPositioning: safeInt(r[col.goalkeeping_positioning]),
      gkReflexes: safeInt(r[col.goalkeeping_reflexes]),
    });
  }

  console.log(`   ${playerRows.length} valid players found\n`);

  // ── Insert leagues ──
  console.log("🏟️  Inserting leagues...");
  const insertLeague = db.prepare(
    `INSERT INTO leagues (league_id, league_name, league_level, team_count, league_logo_url) VALUES (?, ?, ?, ?, ?)`,
  );
  for (const [lid, info] of leagueMap) {
    const logoUrl = `https://api.sportsapipro.com/v1/football/images/competitions/${lid}?imageVersion=1`;
    insertLeague.run([lid, info.name, info.level, info.teams.size, logoUrl]);
  }
  insertLeague.free();

  // ── Insert teams ──
  console.log("⚽ Inserting teams...");
  const insertTeam = db.prepare(
    `INSERT INTO teams (team_id, team_name, league_id, league_name, avg_overall, player_count) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const [tid, info] of teamMap) {
    const avg = info.overalls.reduce((s, v) => s + v, 0) / info.overalls.length;
    insertTeam.run([
      tid,
      info.name,
      info.leagueId,
      info.leagueName,
      Math.round(avg * 10) / 10,
      info.overalls.length,
    ]);
  }
  insertTeam.free();

  // ── Ingest league_teams.csv — match to FC26 teams by name ──
  console.log("🏟️  Ingesting league_teams.csv...");
  const teamsCsvPath = path.join(__dirname, "..", "assets", "league_teams.csv");
  const destCsvPath = path.join(
    __dirname,
    "..",
    "assets",
    "league_destinations.csv",
  );

  if (EDITION === 27) {
    brandFrom26(db, SQL, leagueMap);
    paintClubs(db);
  }
  else if (fs.existsSync(teamsCsvPath)) {
    const teamsCsv = fs.readFileSync(teamsCsvPath, "utf-8");
    const teamsRows = parseCSV(teamsCsv);
    const teamsHeader = teamsRows[0];
    const tcol = {};
    teamsHeader.forEach((h, i) => {
      tcol[h.trim()] = i;
    });

    // Build a map of normalized FC26 team names → team_id
    const fc26NameMap = new Map();
    const fc26CompactMap = new Map();
    for (const [tid, info] of teamMap) {
      const norm = normalize(info.name);
      const compact = normalizeCompact(info.name);
      if (norm) fc26NameMap.set(norm, tid);
      if (compact) fc26CompactMap.set(compact, tid);
      // Also store common short forms
      const parts = info.name.split(/\s+/);
      if (parts.length >= 2) {
        const short = normalize(parts.slice(0, 2).join(" "));
        if (short && !fc26NameMap.has(short)) fc26NameMap.set(short, tid);
      }
    }

    // Manual alias overrides for tricky names
    const teamAliases = {
      "atletico madrid": "atlético madrid",
      "athletic bilbao": "athletic club",
      "sporting kansas city": "sporting kc",
      "inter miami": "inter miami cf",
      "cf montreal": "cf montréal",
    };

    // Match each league_teams row to an FC26 team
    let matched = 0;
    let unmatched = [];
    const updateTeam = db.prepare(`
      UPDATE teams SET display_name = ?, short_name = ?, symbolic_name = ?,
        team_color = ?, team_away_color = ?, team_logo_url = ?,
        league_id = ?, league_name = ?
      WHERE team_id = ?
    `);
    const updateTeamPlayers = db.prepare(`
      UPDATE players SET league_id = ?, league_name = ?
      WHERE team_id = ?
    `);
    const updateLeague = db.prepare(`
      UPDATE leagues SET league_short_name = ?, league_color = ?, country = ?
      WHERE league_id = ?
    `);

    const seenLeagues = new Set();
    const seenApiTeams = new Set();

    for (let i = 1; i < teamsRows.length; i++) {
      const r = teamsRows[i];
      if (r.length < 10) continue;

      const apiLeagueId = safeInt(r[tcol["league_id"]]);
      const leagueName = r[tcol["league_name"]] || "";
      const leagueShort = r[tcol["league_short_name"]] || "";
      const leagueColor = r[tcol["league_color"]] || "";
      const country = r[tcol["country"]] || "";
      const apiTeamId = safeInt(r[tcol["team_id"]]);
      const teamName = r[tcol["team_name"]] || "";
      const teamLongName = r[tcol["team_long_name"]] || "";
      const teamShortName = r[tcol["team_short_name"]] || "";
      const symbolicName = r[tcol["team_symbolic_name"]] || "";
      const teamColor = r[tcol["team_color"]] || "";
      const teamAwayColor = r[tcol["team_away_color"]] || "";
      const teamImageUrl = r[tcol["team_image_url"]] || "";

      // Skip duplicate API team IDs (MLS has two conferences)
      if (seenApiTeams.has(apiTeamId)) continue;
      seenApiTeams.add(apiTeamId);

      // Update league metadata (short name, color, country)
      // Map API league_id → FC26 league_id
      // We'll do this by matching league name
      if (!seenLeagues.has(leagueName)) {
        seenLeagues.add(leagueName);
        // Find FC26 league by name (try both normal and compact)
        const normLeague = normalize(leagueName);
        const compactLeague = normalizeCompact(leagueName);
        // Check aliases
        const aliasTarget =
          leagueAliases[normLeague] || leagueAliases[compactLeague];
        for (const [lid, info] of leagueMap) {
          const normFc26 = normalize(info.name);
          const compactFc26 = normalizeCompact(info.name);
          if (
            normFc26 === normLeague ||
            compactFc26 === compactLeague ||
            normFc26.includes(normLeague) ||
            normLeague.includes(normFc26) ||
            (aliasTarget &&
              (normFc26.includes(aliasTarget) ||
                normalizeCompact(info.name).includes(
                  normalizeCompact(aliasTarget),
                )))
          ) {
            updateLeague.run([leagueShort, leagueColor, country, lid]);
            break;
          }
        }
      }

      // Try to match team by name
      const normTeamName = normalize(teamName);
      const normLongName = normalize(teamLongName);
      const compactTeamName = normalizeCompact(teamName);
      const compactLongName = normalizeCompact(teamLongName);

      // Check aliases first
      const aliasNorm = teamAliases[normTeamName];
      let fc26TeamId = null;
      if (aliasNorm) {
        for (const [norm, tid] of fc26NameMap) {
          if (
            norm === aliasNorm ||
            normalizeCompact(norm) === normalizeCompact(aliasNorm)
          ) {
            fc26TeamId = tid;
            break;
          }
        }
      }

      if (!fc26TeamId) {
        fc26TeamId =
          fc26NameMap.get(normTeamName) ||
          fc26NameMap.get(normLongName) ||
          fc26CompactMap.get(compactTeamName) ||
          fc26CompactMap.get(compactLongName);
      }

      // Try partial match if exact fails
      if (!fc26TeamId) {
        for (const [norm, tid] of fc26NameMap) {
          const compact = normalizeCompact(norm);
          if (
            norm.includes(normTeamName) ||
            normTeamName.includes(norm) ||
            compact.includes(compactTeamName) ||
            compactTeamName.includes(compact)
          ) {
            fc26TeamId = tid;
            break;
          }
        }
      }
      if (!fc26TeamId && normLongName) {
        for (const [norm, tid] of fc26NameMap) {
          const compact = normalizeCompact(norm);
          if (
            norm.includes(normLongName) ||
            normLongName.includes(norm) ||
            compact.includes(compactLongName) ||
            compactLongName.includes(compact)
          ) {
            fc26TeamId = tid;
            break;
          }
        }
      }

      if (fc26TeamId) {
        // Find the FC26 league_id that corresponds to this API league name
        let matchedFc26LeagueId = null;
        const normApiLeague = normalize(leagueName);
        const compactApiLeague = normalizeCompact(leagueName);
        const aliasTarget =
          leagueAliases[normApiLeague] || leagueAliases[compactApiLeague];
        for (const [lid, info] of leagueMap) {
          const normFc26 = normalize(info.name);
          const compactFc26 = normalizeCompact(info.name);
          if (
            normFc26 === normApiLeague ||
            compactFc26 === compactApiLeague ||
            normFc26.includes(normApiLeague) ||
            normApiLeague.includes(normFc26) ||
            (aliasTarget &&
              (normFc26.includes(aliasTarget) ||
                normalizeCompact(info.name).includes(
                  normalizeCompact(aliasTarget),
                )))
          ) {
            matchedFc26LeagueId = lid;
            break;
          }
        }

        const teamLeagueId = matchedFc26LeagueId || apiLeagueId;
        const teamLeagueName = leagueName;

        updateTeam.run([
          teamName || teamLongName,
          teamShortName || teamName,
          symbolicName,
          teamColor,
          teamAwayColor,
          teamImageUrl,
          teamLeagueId,
          teamLeagueName,
          fc26TeamId,
        ]);

        // Also fix the players' league assignment for this team
        updateTeamPlayers.run([teamLeagueId, teamLeagueName, fc26TeamId]);

        matched++;
      } else {
        unmatched.push(`${teamName} (API league ${apiLeagueId})`);
      }
    }
    updateTeam.free();
    updateTeamPlayers.free();
    updateLeague.free();
    console.log(`   ✅ Matched ${matched} teams to FC26 data`);
    if (unmatched.length > 0) {
      console.log(`   ⚠️  ${unmatched.length} unmatched teams:`);
      unmatched.forEach((n) => console.log(`      - ${n}`));
    }
  }

  // ── Ingest league_destinations.csv ──
  console.log("🏟️  Ingesting league_destinations.csv...");
  if (EDITION === 26 && fs.existsSync(destCsvPath)) {
    const destCsv = fs.readFileSync(destCsvPath, "utf-8");
    const destRows = parseCSV(destCsv);
    const destHeader = destRows[0];
    const dcol = {};
    destHeader.forEach((h, i) => {
      dcol[h.trim()] = i;
    });

    // Map destination colors for known competition names
    const destColors = {
      "UEFA Champions League": "#F5CB25",
      "UEFA Champions League Qualifiers": "#F5CB25",
      "UEFA Europa League": "#23EBE4",
      "UEFA Conference League Qualifiers": "#B7D42A",
      Relegation: "#E61034",
      "Relegation Play-off": "#FF6B35",
      "MLS Cup Playoffs": "#07C98B",
      "Wild Card": "#FF9F1C",
    };

    const insertDest = db.prepare(
      `INSERT INTO league_destinations (league_id, league_name, destination_name, position_start, position_end, color) VALUES (?, ?, ?, ?, ?, ?)`,
    );

    for (let i = 1; i < destRows.length; i++) {
      const r = destRows[i];
      if (r.length < 8) continue;

      const apiLeagueId = safeInt(r[dcol["league_id"]]);
      const leagueName = r[dcol["league_name"]] || "";
      const destinations = r[dcol["destinations"]] || "";

      // Find FC26 league_id by matching name
      let fc26LeagueId = null;
      const normDestLeague = normalize(leagueName);
      const compactDestLeague = normalizeCompact(leagueName);
      const aliasTarget =
        leagueAliases[normDestLeague] || leagueAliases[compactDestLeague];
      for (const [lid, info] of leagueMap) {
        const normFc26 = normalize(info.name);
        const compactFc26 = normalizeCompact(info.name);
        if (
          normFc26 === normDestLeague ||
          compactFc26 === compactDestLeague ||
          normFc26.includes(normDestLeague) ||
          normDestLeague.includes(normFc26) ||
          (aliasTarget &&
            (normFc26.includes(aliasTarget) ||
              normalizeCompact(info.name).includes(
                normalizeCompact(aliasTarget),
              )))
        ) {
          fc26LeagueId = lid;
          break;
        }
      }
      if (!fc26LeagueId) {
        console.log(`   ⚠️  Could not match league "${leagueName}" to FC26`);
        continue;
      }

      // Update league with correct API competition ID and logo URL
      const correctLogoUrl = `https://api.sportsapipro.com/v1/football/images/competitions/${apiLeagueId}?imageVersion=1`;
      db.run(
        `UPDATE leagues SET league_logo_url = ?, league_api_id = ? WHERE league_id = ?`,
        [correctLogoUrl, apiLeagueId, fc26LeagueId],
      );
      console.log(
        `   ✅ ${leagueName}: FC26 ID ${fc26LeagueId} → API ID ${apiLeagueId}`,
      );

      // Parse destinations string: "UEFA Champions League: Positions 1-5; UEFA Europa League: Positions 6-7"
      const destParts = destinations
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const part of destParts) {
        const match = part.match(
          /^(.+?):\s*Positions?\s+(\d+)(?:\s*-\s*(\d+))?$/i,
        );
        if (match) {
          const destName = match[1].trim();
          const posStart = safeInt(match[2]);
          const posEnd = safeInt(match[3], posStart);
          const color = destColors[destName] || "#58a6ff";
          insertDest.run([
            fc26LeagueId,
            leagueName,
            destName,
            posStart,
            posEnd,
            color,
          ]);
        }
      }
    }
    insertDest.free();
    console.log("   ✅ League destinations inserted");
  }

  // ── Insert players ──
  console.log("👤 Inserting players...");
  const insertPlayer = db.prepare(`
    INSERT INTO players (
      player_id, short_name, long_name, position, original_positions,
      overall, potential, age, pace, shooting, passing, dribbling, defending, physic,
      value_eur, wage_eur, team_id, team_name, league_id, league_name,
      nationality, preferred_foot, height_cm, weight_kg,
      skill_moves, weak_foot, international_reputation, work_rate,
      player_face_url, player_tags, player_traits, jersey_number,
      attacking_crossing, attacking_finishing, attacking_heading_accuracy,
      attacking_short_passing, attacking_volleys,
      skill_dribbling, skill_curve, skill_fk_accuracy, skill_long_passing, skill_ball_control,
      movement_acceleration, movement_sprint_speed, movement_agility, movement_reactions, movement_balance,
      power_shot_power, power_jumping, power_stamina, power_strength, power_long_shots,
      mentality_aggression, mentality_interceptions, mentality_positioning, mentality_vision,
      mentality_penalties, mentality_composure,
      defending_marking_awareness, defending_standing_tackle, defending_sliding_tackle,
      goalkeeping_diving, goalkeeping_handling, goalkeeping_kicking,
      goalkeeping_positioning, goalkeeping_reflexes,
      position_ratings
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?
    )
  `);

  for (const p of playerRows) {
    insertPlayer.run([
      p.playerId,
      p.shortName,
      p.longName,
      p.position,
      p.originalPositions,
      p.overall,
      p.potential,
      p.age,
      p.pace,
      p.shooting,
      p.passing,
      p.dribbling,
      p.defending,
      p.physic,
      p.valueEur,
      p.wageEur,
      p.teamId,
      p.teamName,
      p.leagueId,
      p.leagueName,
      p.nationality,
      p.preferredFoot,
      p.heightCm,
      p.weightKg,
      p.skillMoves,
      p.weakFoot,
      p.internationalReputation,
      p.workRate,
      p.playerFaceUrl,
      p.playerTags,
      p.playerTraits,
      p.jerseyNumber,
      p.attCrossing,
      p.attFinishing,
      p.attHeading,
      p.attShortPass,
      p.attVolleys,
      p.sklDribbling,
      p.sklCurve,
      p.sklFK,
      p.sklLongPass,
      p.sklBallControl,
      p.movAccel,
      p.movSprint,
      p.movAgility,
      p.movReactions,
      p.movBalance,
      p.powShotPower,
      p.powJumping,
      p.powStamina,
      p.powStrength,
      p.powLongShots,
      p.menAggression,
      p.menInterceptions,
      p.menPositioning,
      p.menVision,
      p.menPenalties,
      p.menComposure,
      p.defMarking,
      p.defStanding,
      p.defSliding,
      p.gkDiving,
      p.gkHandling,
      p.gkKicking,
      p.gkPositioning,
      p.gkReflexes,
      p.positionRatings,
    ]);
  }
  insertPlayer.free();

  // ── Export database to file ──
  console.log("\n💾 Exporting database...");
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);

  // Devices copy the database once per stamp (database.js), so a rebuilt one reaches them with the next app update
  const STAMPS = path.join(__dirname, "..", "src", "data", "dbStamps.js");
  const old = fs.existsSync(STAMPS) ? Object.fromEntries([...fs.readFileSync(STAMPS, "utf-8").matchAll(/^\s*(\d+): "(\w*)"/gm)].map((m) => [m[1], m[2]])) : {};
  const stamps = { 26: "", 27: "", ...old, [EDITION]: require("crypto").createHash("md5").update(buffer).digest("hex").slice(0, 8) };
  if (EDITION === 26) stamps[26] = old[26] ?? ""; // (football.db keeps its name: careers on it are already out there)
  fs.writeFileSync(STAMPS, `/** dbStamps.js — a fingerprint of each bundled database. Made by scripts/buildDatabase.js. */\nexport const DB_STAMPS = {\n${Object.entries(stamps).map(([k, v]) => `  ${k}: "${v}",`).join("\n")}\n};\n`);

  const fileSizeMB = (buffer.length / 1024 / 1024).toFixed(2);

  // ── Summary ──
  console.log("\n✅ Database built successfully!");
  console.log(`   📍 Output: ${DB_PATH}`);
  console.log(`   📦 Size: ${fileSizeMB} MB`);
  console.log(`   🏟️  Leagues: ${leagueMap.size}`);
  console.log(`   ⚽ Teams: ${teamMap.size}`);
  console.log(`   👤 Players: ${playerRows.length}`);

  // Show top leagues
  console.log("\n📊 Top leagues by team count:");
  const leagueSummary = [...leagueMap.entries()]
    .map(([id, info]) => ({ id, name: info.name, teams: info.teams.size }))
    .sort((a, b) => b.teams - a.teams)
    .slice(0, 15);
  leagueSummary.forEach((l) => {
    console.log(`   ${l.name}: ${l.teams} teams`);
  });

  db.close();
}

build().catch((err) => {
  console.error("❌ Build failed:", err);
  process.exit(1);
});
