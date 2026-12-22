// Test harness: babel-require project files and build a real-data career.
const babel = require("@babel/core"); const fs = require("fs"); const Module = require("module"); const path = require("path");
const orig = Module._extensions[".js"];
Module._extensions[".js"] = function (mod, f) { if (f.includes("node_modules")) return orig(mod, f);
  mod._compile(babel.transformSync(fs.readFileSync(f, "utf8"), { presets: ["babel-preset-expo"], babelrc: false, configFile: false, filename: f }).code, f); };
const root = path.join(__dirname, "..");
// Images (require("./x.png")) load as a source object, as Metro gives the app
for (const ext of [".png", ".jpg", ".jpeg"]) Module._extensions[ext] = (mod, f) => { mod.exports = { uri: f, testUri: path.basename(f) }; };
const req = (p) => require(path.join(root, p));
let SQLp = null;
async function db() { if (!SQLp) { const initSqlJs = require("sql.js"); SQLp = initSqlJs().then((SQL) => new SQL.Database(fs.readFileSync(path.join(root, "assets/data/football.db")))); } return SQLp; }
async function q(sql) { const d = await db(); const st = d.prepare(sql); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; }
async function career(leagueName = "Premier League", teamName = "Tottenham") {
  const gs = req("src/utils/gameState.js");
  const L = (await q(`SELECT * FROM leagues WHERE league_name='${leagueName}' ORDER BY team_count DESC`))[0];
  let teams = await q(`SELECT * FROM teams WHERE league_id=${L.league_id} ORDER BY avg_overall DESC`);
  if (teams.length > L.team_count) teams = teams.slice(0, L.team_count);
  const players = await q(`SELECT * FROM players WHERE team_id IN (${teams.map((t) => t.team_id).join(",")})`);
  const dest = await q(`SELECT * FROM league_destinations WHERE league_id=${L.league_id}`).catch(() => []);
  return gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { ...L, destinations: dest }, selectedTeam: teams.find((t) => (t.display_name || t.team_name).includes(teamName)) || teams[0], dbTeams: teams, dbPlayers: players } });
}
// Play the current week: user match through the live engine, then advance.
function playWeek(s, opts = {}) {
  // opts.keepJob: a test about something else (Europe, cups, play-offs, saves) keeps the
  // board happy, so a random bad run can't get the manager sacked mid-season
  if (opts.keepJob) s = { ...s, managerTrust: Math.max(s.managerTrust ?? 65, 75) };
  const gs = req("src/utils/gameState.js"); const E = req("src/engine/liveMatchEngine.js"); const W = req("src/utils/weekFlow.js");
  const GUARD = 14;
  for (let guard = 0; guard < GUARD; guard++) {
    const a = W.getContinueAction(s);
    // In the red at the season's end (insolvency.js): quick sales, or a new club
    if (a.type === "insolvency") { s = resolveInsolvency(s); continue; }
    if (a.type === "event") { s = gs.gameReducer(s, { type: gs.gameActions.RESOLVE_EVENT, payload: { event: s.pendingEvent, choiceIndex: openChoice(s, s.pendingEvent?.choices, "event") } }); continue; }
    // Must-read mail blocks the week: the manager answers it, then carries on.
    if (a.type === "mail") {
      const mail = (s.mailbox || []).find((m) => m.id === a.mailId);
      s = gs.gameReducer(s, { type: gs.gameActions.ANSWER_MAIL, payload: { id: a.mailId, answer: mail?.choices?.[openChoice(s, mail?.choices, "mail")]?.label || "OK" } });
      continue;
    }
    if (a.type === "match") {
      const m = s.matches.find((x) => x.id === a.matchId);
      const live = E.createLiveMatch({ match: m, homeTeam: s.teams.find((t) => t.id === m.homeTeam), awayTeam: s.teams.find((t) => t.id === m.awayTeam), playerTeamId: s.playerTeam, seed: opts.seed || (s.currentWeek * 31 + 7), tactics: s.tactics });
      E.simulateToEnd(live);
      s = gs.gameReducer(s, { type: gs.gameActions.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
      continue;
    }
    if (a.type === "advance") return { s: gs.gameReducer(s, { type: gs.gameActions.ADVANCE_WEEK }), ended: false };
    if (a.type === "season_end") return { s, ended: true };
    console.log("  playWeek: no action available", JSON.stringify(a));
    return { s, ended: false };
  }
  console.log("  playWeek: guard exhausted", JSON.stringify(W.getContinueAction(s)));
  return { s, ended: false };
}
// Career in a world division (tier key from worldLeagues.js), unlicensed names by default.
async function worldCareer(tierKey = "ENG1", teamMatch = "", realNames = false) {
  const gs = req("src/utils/gameState.js"); const W = req("src/utils/world.js"); const D = req("src/data/worldLeagues.js");
  const all = await q("SELECT team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count FROM teams");
  const tier = D.TIER_BY_KEY[tierKey]; const rows = W.resolveTierRows(tier, all);
  const dbIds = rows.filter((r) => !r.generated).map((r) => r.team_id);
  const players = dbIds.length ? await q(`SELECT * FROM players WHERE team_id IN (${dbIds.join(",")})`) : [];
  const team = rows.find((r) => (r.display_name || r.team_name).includes(teamMatch)) || rows[0];
  return gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { league_id: tier.key, league_name: tier.name, league_short_name: tier.short, country: tier.country, league_level: tier.level, destinations: W.tierDestinations(tier.key, [], rows.length) },
    selectedTeam: team, dbTeams: rows, dbPlayers: players, worldTeams: all, realNames } });
}
// Season rollover the way the app does it (pre-load incoming squads, then ADVANCE_SEASON).
async function nextSeason(s) {
  const gs = req("src/utils/gameState.js"); const W = req("src/utils/world.js");
  let incomingPlayers = [];
  if (s.world) { const plan = W.planRollover(s); const ids = plan.incoming.map((id) => plan.world.teams[id]).filter((c) => c.dbId != null).map((c) => c.dbId);
    if (ids.length) incomingPlayers = await q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`); }
  return gs.gameReducer(s, { type: gs.gameActions.ADVANCE_SEASON, payload: { incomingPlayers } });
}
/**
 * The first choice the manager can pick (an event's or a letter's): choices
 * that cost money the club doesn't have are shut (money.js).
 */
function openChoice(s, choices, kind = "mail") {
  const list = choices || [];
  const blocks = kind === "event"
    ? req("src/utils/randomEvents.js").eventChoiceBlocks(s, { choices: list })
    : req("src/utils/money.js").choiceBlocks(s, list, (c) => req("src/utils/letters.js").choiceCost(s, c));
  const i = blocks.findIndex((b) => !b);
  return i < 0 ? 0 : i;
}
/**
 * A club in the red at the season's end (insolvency.js), played through the
 * reducer: sell the most valuable players that can go until the account is
 * clear; if that can't clear it, move on and take the first club at home.
 */
function resolveInsolvency(s) {
  const gs = req("src/utils/gameState.js");
  const I = req("src/utils/insolvency.js");
  for (let i = 0; i < 40 && s.insolvency; i++) {
    const next = I.quickSaleList(s).find((x) => !I.quickSaleBlock(s, x.player.id));
    if (!next) break;
    s = gs.gameReducer(s, { type: "QUICK_SELL", payload: { playerId: next.player.id } });
  }
  if (!s.insolvency) return s;
  s = gs.gameReducer(s, { type: "LEAVE_INSOLVENT" });
  const offer = (s.sacked?.offers || []).find((o) => !o.foreign) || s.sacked?.offers?.[0];
  return offer ? gs.gameReducer(s, { type: gs.gameActions.TAKE_JOB, payload: { teamId: offer.teamId } }) : s;
}
module.exports = { req, q, career, playWeek, root, worldCareer, nextSeason, openChoice, resolveInsolvency };

