/**
 * fetchLeagues.js — this season's clubs of every league SportsAPI Pro has a
 * table for, and the ids of competitions whose logo the game still misses.
 *
 *   node scripts/fetchLeagues.js            fetch what isn't cached yet, write the files
 *   node scripts/fetchLeagues.js --refresh  ask for the tables again
 *   node scripts/fetchLeagues.js --max 30   at most 30 requests (default 45)
 *   node scripts/buildDatabase.js           afterwards: puts it all in football27.db
 *
 * Writes
 *   assets/league_teams_27.csv          clubs, badges, positions (same columns as league_teams.csv)
 *   assets/league_destinations_27.csv   what each place leads to
 *   src/data/competitionLogosFound.js   competition ids found by name and country
 *
 * The plan allows 100 requests a day (reset 00:00 UTC), shared with everything
 * else on the key. So every answer is kept in scripts/.cache, the run stops at
 * --max or at the first "quota used up", and running it again picks up where
 * it left off. A full run needs about 73. Images need no key and don't count.
 *
 * The key comes from SPORTSAPI_KEY, or from ../scripts/fetchStandings.js (which
 * isn't in git): never write it in this file.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CACHE = path.join(__dirname, ".cache");
const BASE = "https://api.sportsapipro.com/v1/football";
const args = process.argv.slice(2);
const REFRESH = args.includes("--refresh");
const MAX = args.includes("--max") ? Math.max(0, Number(args[args.indexOf("--max") + 1]) || 0) : 45;

// API competition ids (buildDatabase.js API_LEAGUE maps them to the player database's leagues)
const LEAGUES = [
  7, 1, 2, 3, 11, 12, 17, 18, 25, 26, 34, 35, 36, 57, 73, 78, 98, 61, 104, 113, 649, 618,
  // the rest of FC 27's: whole leagues (Argentina, Poland, Mexico, Norway, Sweden, Denmark, Switzerland, Austria, Romania, Ireland, China, Australia, India)…
  72, 153, 141, 131, 122, 119, 95, 111, 136, 68, 150, 151, 6172,
  // …those it has a few clubs of (Greece, Czechia, Ukraine, Croatia, Cyprus, Hungary, Finland, Azerbaijan, the Emirates, Colombia, Chile, Uruguay, Paraguay, Ecuador, Peru, Venezuela, Bolivia)…
  84, 117, 129, 158, 160, 137, 126, 5618, 549, 620, 135, 617, 621, 5062, 583, 634, 5055,
  // …and Japan's, which it hasn't
  147,
];

/** Competitions without a logo yet: the game's name, what to search for, the country, and names that count as a match. */
const WANTED = [
  ["DFB-Pokal", "DFB Pokal", "Germany", /^(dfb[ -]?pokal|german cup)$/i],
  ["DFL-Supercup", "German Super Cup", "Germany", /^((dfl[ -]?|german )super ?cup|franz beckenbauer supercup)$/i],
  ["KNVB Cup", "KNVB", "Netherlands", /^(knvb (cup|beker)|dutch cup)$/i],
  ["Johan Cruijff Schaal", "Johan Cruijff", "Netherlands", /^(johan cruij?f+ (schaal|shield)|dutch super ?cup)$/i],
  ["Turkish Cup", "Turkish Cup", "Turkey", /^(turkish cup|t[uü]rkiye kupas[iı]|ziraat.*cup)$/i],
  ["Turkish Super Cup", "Turkish Super Cup", "Turkey", /^(turkish super ?cup|s[uü]per kupa)$/i],
  ["King's Cup", "Kings Cup", "Saudi", /^(king'?s? cup.*|saudi (king|fa) ?cup)$/i],
  ["Saudi Super Cup", "Saudi Super Cup", "Saudi", /^(saudi )?super ?cup$/i],
  ["Taça da Liga", "Taca da Liga", "Portugal", /^(ta[cç]a da liga|(portuguese )?league cup|allianz cup)$/i],
  ["Supertaça Cândido de Oliveira", "Supertaca", "Portugal", /^(superta[cç]a.*|(portuguese )?super ?cup)$/i],
  ["Scottish League Cup", "Scottish League Cup", "Scotland", /^((scottish )?league cup|premier sports cup|viaplay cup)$/i],
  ["Trophée des Champions", "Trophee des Champions", "France", /^(troph[eé]e des champions|(french )?super ?cup)$/i],
  ["Liga Profesional", "Liga Profesional", "Argentina", /^(liga profesional.*|primera divisi[oó]n|superliga)$/i],
  ["Belgian Super Cup", "Belgian Super Cup", "Belgium", /^(belgian )?super ?cup$/i],
  ["J.League Cup", "J League Cup", "Japan", /^(j\.? ?league (ybc )?levain cup|j\.? ?league cup|levain cup|ybc levain cup)$/i],
  ["Emperor's Cup", "Emperor Cup", "Japan", /^emperor'?s? cup$/i],
  ["Japanese Super Cup", "Japanese Super Cup", "Japan", /^((japanese|fuji.*) )?super ?cup$/i],
  ["Supercopa Argentina", "Supercopa Argentina", "Argentina", /^supercopa argentina$/i],
  ["AFC Asian Cup", "Asian Cup", null, /^(afc )?asian cup$/i],
  ["CONCACAF Gold Cup", "Gold Cup", null, /^(concacaf )?gold cup$/i],
];

const apiKey = () => {
  if (process.env.SPORTSAPI_KEY) return process.env.SPORTSAPI_KEY;
  const f = path.join(ROOT, "..", "scripts", "fetchStandings.js");
  const m = fs.existsSync(f) && fs.readFileSync(f, "utf8").match(/API_KEY\s*=\s*["']([^"']+)/);
  if (!m) throw new Error("No API key: set SPORTSAPI_KEY");
  return m[1];
};

let used = 0;
let stopped = null; // why no more requests are made
async function get(route, name, refresh = REFRESH) {
  const file = path.join(CACHE, `${name}.json`);
  if (!refresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  if (!stopped && used >= MAX) stopped = `reached --max ${MAX}`;
  if (!stopped) {
    used++;
    try {
      const r = await fetch(`${BASE}/${route}`, { headers: { "x-api-key": apiKey() }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429) stopped = "the API says the quota is used up (it resets at 00:00 UTC)";
      else if (r.status === 401 || r.status === 403) stopped = `the API refused the key (${r.status})`;
      else {
        const j = await r.json();
        if (r.ok && j?.success !== false && j?.data) {
          fs.mkdirSync(CACHE, { recursive: true });
          fs.writeFileSync(file, JSON.stringify(j));
          await new Promise((ok) => setTimeout(ok, 400));
          return j;
        }
        console.log(`   ⚠️  ${route}: ${r.status} ${j?.error || ""}`);
      }
    } catch (e) {
      console.log(`   ⚠️  ${route}: ${e.message}`);
    }
  }
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null; // (an older answer is better than none)
}

const csv = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const write = (file, head, rows) => fs.writeFileSync(path.join(ROOT, "assets", file), [head.join(","), ...rows.map((r) => r.map(csv).join(","))].join("\n") + "\n");

/** Every club of a table once (conferences and groups come as several tables, or repeat their clubs). */
function clubsOf(data) {
  const seen = new Set();
  const out = [];
  for (const t of (data.standings || []).filter((s, i, all) => s.isCurrentStage !== false || all.length === 1))
    for (const r of t.rows || []) {
      if (!r.competitor || seen.has(r.competitor.id)) continue;
      seen.add(r.competitor.id);
      out.push({ ...r, dest: (t.destinations || []).find((d) => d.num === r.destinationNum)?.name || "" });
    }
  return out;
}

(async () => {
  const teams = [];
  const zones = [];
  const missing = [];
  for (const id of LEAGUES) {
    const d = (await get(`competition/${id}/standings`, `standings_${id}`))?.data;
    const comp = d?.competitions?.find((c) => c.id === id) || d?.competitions?.[0];
    const rows = d ? clubsOf(d) : [];
    if (!comp || !rows.length) {
      missing.push(id);
      continue;
    }
    const country = d.countries?.find((c) => c.id === comp.countryId)?.name || d.countries?.[0]?.name || "";
    console.log(`   ${comp.name} (${country}): ${rows.length} clubs, season ${comp.currentSeasonNum}`);
    const lead = [id, comp.name, comp.shortName || "", comp.color || "", country, comp.currentSeasonNum];
    for (const r of rows) {
      const c = r.competitor;
      teams.push([
        ...lead, c.id, c.name, c.longName || "", c.shortName || "", c.symbolicName || "", c.color || "", c.awayColor || "",
        `${BASE}/images/competitors/${c.id}?imageVersion=${c.imageVersion || 1}`,
        r.position, r.gamePlayed, r.gamesWon, r.gamesEven, r.gamesLost, r.for, r.against, r.ratio, r.points, r.dest,
      ]);
    }
    const places = {};
    for (const r of rows) if (r.dest) (places[r.dest] ||= []).push(r.position);
    zones.push([
      ...lead, rows.length,
      Object.entries(places).map(([n, p]) => `${n}: Positions ${Math.min(...p)}${p.length > 1 ? `-${Math.max(...p)}` : ""}`).join("; "),
      `${BASE}/images/competitions/${id}?imageVersion=${comp.imageVersion || 1}`,
    ]);
  }
  const LEAD = ["league_id", "league_name", "league_short_name", "league_color", "country", "season"];
  if (teams.length) {
    write("league_teams_27.csv", [...LEAD, "team_id", "team_name", "team_long_name", "team_short_name", "team_symbolic_name", "team_color", "team_away_color", "team_image_url", "position", "played", "won", "drawn", "lost", "goals_for", "goals_against", "goal_difference", "points", "destination"], teams);
    write("league_destinations_27.csv", [...LEAD, "team_count", "destinations", "league_image_url"], zones);
  }

  const found = {};
  const notFound = [];
  for (const [name, q, country, match] of WANTED) {
    const d = (await get(`search?q=${encodeURIComponent(q)}`, `search_${q.toLowerCase().replace(/\W+/g, "_")}`, false))?.data;
    const lands = Object.fromEntries((d?.countries || []).map((c) => [c.id, c.name]));
    const hit = (d?.competitions || [])
      .filter((c) => c.sportId === 1 && match.test(String(c.name).trim()) && (!country || String(lands[c.countryId] || "").startsWith(country)))
      .sort((a, b) => (b.popularityRank || 0) - (a.popularityRank || 0))[0];
    if (hit) found[name] = hit.id;
    else if (d) notFound.push(name);
  }
  fs.writeFileSync(
    path.join(ROOT, "src", "data", "competitionLogosFound.js"),
    `/** competitionLogosFound.js — SportsAPI Pro ids found by scripts/fetchLeagues.js, by the game's name. */\nexport const FOUND_IDS = ${JSON.stringify(found, null, 2)};\n`,
  );

  console.log(`\n✅ ${teams.length} clubs in ${zones.length} leagues, ${Object.keys(found).length} competition logos · ${used} requests used`);
  if (missing.length) console.log(`   Still to fetch: leagues ${missing.join(", ")}`);
  if (notFound.length) console.log(`   Not found by name: ${notFound.join(", ")}`);
  if (stopped) console.log(`   Stopped asking: ${stopped}. Run it again later; what's here is kept.`);
})().catch((e) => {
  console.error("❌", e.message);
  process.exit(1);
});
