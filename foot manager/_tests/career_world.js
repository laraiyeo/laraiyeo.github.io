// Careers of players signed from other world leagues (estimated seasons at the
// old club, archived world tables), Golden Ball per club spell vs league-wide
// awards, and game-log opponents resolved from the whole world.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const C = h.req("src/utils/careerStats.js");
const A = h.req("src/utils/awards.js");
const SC = h.req("src/utils/seasonClose.js");
const L = h.req("src/utils/loans.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
// The Golden Ball line without its honours bonus (" · +X honours")
const play = (d) => String(d || "").replace(/ · \+[\d.]+ honours$/, "");

// ── A small world: the manager in a non-big-five league, a French top flight
const row = (p, pts, ga) => ({ p, w: 0, d: 0, l: 0, gf: 0, ga, pts, form: "" });
const mkStats = (apps, goals, assists, rating, extra = {}) => ({
  appearances: apps, goals, assists, matchRating: rating * apps, matchRatingCount: apps, minutesPlayed: apps * 90, matches: [], ...extra,
});
function baseState() {
  const me = { id: "me", name: "My FC", teamColor: "#f00", budget: 5e8, players: [] };
  const rival = { id: "r1", name: "Rival", teamColor: "#0f0", players: [] };
  const world = {
    season: 2,
    userLeague: "X_1",
    teams: {
      me: { id: "me", name: "My FC", rating: 70 },
      r1: { id: "r1", name: "Rival", rating: 70 },
      psg: { id: "psg", name: "Paris Blue", color: "#004", logo: "http://psg/logo.png", rating: 80 },
      lyo: { id: "lyo", name: "Lyon Red", color: "#a00", rating: 72 },
      mar: { id: "mar", name: "Marseille Sky", color: "#0af", rating: 70 },
      nan: { id: "nan", name: "Nantes Gold", color: "#fd0", rating: 66 },
    },
    leagues: {
      X_1: { key: "X_1", teams: ["me", "r1"], table: {}, played: 0 },
      FRA1: { key: "FRA1", teams: ["psg", "lyo", "mar", "nan"], table: { psg: row(20, 50, 15), lyo: row(20, 33, 22), mar: row(20, 28, 25), nan: row(20, 15, 34) }, played: 20 },
    },
    meta: { X_1: { name: "My League" }, FRA1: { name: "Ligue 1" } },
    stars: { season: 2, byTeam: { psg: [{ id: "star9", name: "Star Nine", position: "FWD", age: 26, overall: 88, face: "" }] } },
  };
  return { playerTeam: "me", currentSeason: 2, currentWeek: 23, teams: [me, rival], matches: [], league: [], world, leagueData: { leagueName: "My League" } };
}
// What the transfer market hands over for a club outside the manager's league
const marketCopy = (id, name, teamId, extra = {}) => ({
  id, name, position: "FWD", age: 26, overall: 88, value: 9e7, wage: 2e5, contract: 4, teamId, teamName: "Paris Blue",
  teamHistory: [{ teamId, teamName: "Paris Blue", startSeason: 1, startWeek: 1 }], ...extra,
});

console.log("== world season line = the Golden Ball race's line");
{
  const s = baseState();
  const gb = A.computeSeasonAwards(s).goldenBall;
  const star = gb.find((e) => e.playerId === "star9");
  ok(!!star && star.teamId === "psg", `world star in the race at his club (${star && star.teamId})`);
  const w = C.worldSeasonLine({ season: 2, key: "FRA1", playerId: "star9", overall: 88, position: "FWD", row: s.world.leagues.FRA1.table.psg, star: true });
  ok(play(star.display) === `${w.avg.toFixed(2)} avg · ${w.goals}G ${w.assists}A`, `same figures (${star.display})`);
}

console.log("== buying a star from another league brings his seasons there");
let afterBuy;
{
  let s = baseState();
  s.worldTables = { 1: { psg: ["FRA1", 38, 84, 30, 79] } };
  const w2 = C.worldSeasonLine({ season: 2, key: "FRA1", playerId: "star9", overall: 88, position: "FWD", row: s.world.leagues.FRA1.table.psg, star: true });
  s = gs.gameReducer(s, { type: "BUY_PLAYER", payload: { playerId: "star9", player: marketCopy("star9", "Star Nine", "psg"), fee: 9e7 } });
  const p = mine(s).players.find((x) => x.id === "star9");
  ok(!!p, "signed");
  const s2 = (p.compStats?.[2] || []).find((l) => l.t === "psg");
  ok(s2 && s2.est === 1 && s2.lk === "FRA1" && s2.n === "Ligue 1", `season 2 line at the old club (${JSON.stringify(s2)})`);
  ok(s2 && s2.ap === w2.apps && s2.g === w2.goals && (s2.a || 0) === w2.assists, "season 2 figures = his Golden Ball line on the day of the move");
  const s1 = (p.compStats?.[1] || []).find((l) => l.t === "psg");
  const w1 = C.worldSeasonLine({ season: 1, key: "FRA1", playerId: "star9", overall: 88, position: "FWD", row: { p: 38, pts: 84, ga: 30 }, clubRating: 79, star: true });
  ok(s1 && s1.ap === w1.apps && s1.g === w1.goals, `season 1 from the archived final table (${s1 && s1.ap} apps, ${s1 && s1.g}G)`);
  const rows = C.careerSeasonRows(p);
  ok(rows.length === 2 && rows.every((r) => r.teamId === "psg"), `career rows before playing for me (${rows.map((r) => r.season + ":" + r.teamId).join(",")})`);
  // He plays for me: season 2 splits into two club rows, newest club first
  s = gs.gameReducer(s, { type: gs.gameActions.BATCH_UPDATE_PLAYER_STATS, payload: [
    { playerId: "star9", statType: "appearance", season: 2, week: 23, matchId: "m1" },
    { playerId: "star9", statType: "goal", season: 2, week: 23, matchId: "m1" },
    { playerId: "star9", statType: "match_rating", rating: 8, season: 2, week: 23, matchId: "m1" },
  ] });
  const p2 = mine(s).players.find((x) => x.id === "star9");
  const r2 = C.careerSeasonRows(p2).filter((r) => r.season === 2);
  ok(r2.length === 2 && r2[0].teamId === "me" && r2[1].teamId === "psg", `S2: my club then old club (${r2.map((r) => r.teamId).join(",")})`);
  ok(r2[0].totals.ap === 1 && r2[0].totals.g === 1 && !r2[0].comps.some((c) => c.k === "X"), "my row only has my matches (estimate not subtracted from the aggregate)");
  ok(r2[1].totals.ap === w2.apps, "old club row keeps his figures");
  const est = C.estimatedTotals(p2);
  ok(est.ap === w1.apps + w2.apps && est.g === w1.goals + w2.goals, "career totals include the estimated seasons");
  // Signing him again later never doubles the lines
  const again = C.withWorldHistory(s, p2, "psg");
  ok(again === p2, "no duplicate estimate for a season that already has the club");
  afterBuy = s;
}

console.log("== Golden Ball: one entry per club spell; frozen old-club spell");
{
  let s = afterBuy;
  // His old club plays on: the spell he took with him does not grow
  s = { ...s, world: { ...s.world, leagues: { ...s.world.leagues, FRA1: { ...s.world.leagues.FRA1, table: { ...s.world.leagues.FRA1.table, psg: row(30, 72, 20) } } } } };
  const gb = A.computeSeasonAwards(s).goldenBall;
  const his = gb.filter((e) => e.playerId === "star9");
  const line = mine(s).players.find((x) => x.id === "star9").compStats[2].find((l) => l.t === "psg");
  ok(his.length === 1 && his[0].teamId === "psg", `frozen spell at the old club (${his.map((e) => e.teamId).join(",")})`);
  ok(his[0] && play(his[0].display).endsWith(`${line.g}G ${line.a || 0}A`), `figures frozen at the move (${his[0] && his[0].display})`);
  // A few games short of 45% of his old club's games now: out of the race
  const short = { ...s, world: { ...s.world, leagues: { ...s.world.leagues, FRA1: { ...s.world.leagues.FRA1, table: { ...s.world.leagues.FRA1.table, psg: row(Math.ceil(line.ap / 0.45) + 6, 90, 20) } } } } };
  ok(!A.computeSeasonAwards(short).goldenBall.some((e) => e.playerId === "star9"), "spell needs 45% of his old club's games");
}

console.log("== league awards aggregate across clubs of the league; Golden Ball splits");
{
  const s = baseState();
  s.world = null; // pool = the manager's league
  const mover = {
    id: "mv", name: "Mover", position: "FWD", age: 24, teamId: "me",
    teamHistory: [{ teamId: "r1", startSeason: 1, startWeek: 1, endSeason: 2, endWeek: 12 }, { teamId: "me", startSeason: 2, startWeek: 12 }],
    statistics: { 2: mkStats(24, 16, 3, 7.0) },
    compStats: { 2: [{ t: "r1", k: "L", n: "My League", ap: 12, g: 4, a: 1, rs: 780, rc: 12 }, { t: "me", k: "L", n: "My League", ap: 12, g: 12, a: 2, rs: 900, rc: 12 }] },
  };
  const steady = { id: "st", name: "Steady", position: "FWD", age: 27, teamId: "r1", statistics: { 2: mkStats(24, 14, 2, 7.2) }, compStats: { 2: [{ t: "r1", k: "L", n: "My League", ap: 24, g: 14, a: 2, rs: 1728, rc: 24 }] } };
  s.teams = [{ ...s.teams[0], players: [mover] }, { ...s.teams[1], players: [steady] }];
  const aw = A.computeSeasonAwards(s);
  const boot = aw.goldenBoot;
  ok(boot[0].playerId === "mv" && boot[0].display === "16 goals" && boot[0].teamId === "me", `Golden Boot: whole league season, current club (${boot[0].display} @ ${boot[0].teamId})`);
  ok(boot.filter((e) => e.playerId === "mv").length === 1, "league award lists him once");
  const gbm = aw.goldenBall.filter((e) => e.playerId === "mv");
  ok(gbm.length === 2 && gbm.some((e) => e.teamId === "r1" && play(e.display).endsWith("4G 1A")) && gbm.some((e) => e.teamId === "me" && play(e.display).endsWith("12G 2A")), `Golden Ball: one entry per club with that club's stats (${gbm.map((e) => e.teamId + " " + e.display).join(" | ")})`);
  ok(gbm.find((e) => e.teamId === "r1").teamName === "Rival", "spell entry carries the old club's name");
  // A spell under the appearance bar drops out on its own
  const s3 = { ...s, teams: [{ ...s.teams[0], players: [{ ...mover, compStats: { 2: [{ ...mover.compStats[2][0], ap: 3, rc: 3, rs: 210 }, { ...mover.compStats[2][1], ap: 21, rc: 21, rs: 1575 }] } }] }, s.teams[1]] };
  const gb3 = A.computeSeasonAwards(s3).goldenBall.filter((e) => e.playerId === "mv");
  ok(gb3.length === 1 && gb3[0].teamId === "me", "short spell not eligible, the other still is");
  // Old save: no compStats, the aggregate is one spell at his club
  ok(C.seasonSpells({ statistics: { 2: mkStats(10, 1, 1, 7) } }, 2, "me").length === 1, "old save: single spell from the aggregate");
  // The gala: the Golden Ball attaches to the spell's club, league awards to his current club
  const gala = A.applySeasonAwards(s, 1e8);
  const got = gala.state.teams.find((t) => t.id === "me").players.find((p) => p.id === "mv").awards;
  const gbAw = got.filter((a) => a.award === "goldenBall");
  ok(gbAw.length === 2 && gbAw.some((a) => a.teamId === "r1") && gbAw.some((a) => a.teamId === "me"), `Golden Ball honours per club (${gbAw.map((a) => a.teamId + "#" + a.rank).join(",")})`);
  ok(got.filter((a) => a.award === "goldenBoot").every((a) => a.teamId === "me"), "Golden Boot honour at his current club");
  const groups = C.honoursBySeason({ awards: got });
  ok(groups.some((g) => g.teamId === "r1") && groups.some((g) => g.teamId === "me"), "honours list groups by club spell");
}

console.log("== loan from another league carries his record too");
{
  let s = baseState();
  const copy = marketCopy("lyo7", "Loan Seven", "lyo", { position: "MID", overall: 74, teamName: "Lyon Red" });
  copy.teamHistory = [{ teamId: "lyo", teamName: "Lyon Red", startSeason: 1, startWeek: 1 }];
  s = gs.gameReducer(s, { type: L.loanActions.LOAN_IN_PLAYER, payload: { player: copy, fee: 100000, wageShare: 0.5 } });
  const p = mine(s).players.find((x) => x.id === "lyo7");
  ok(!!p && p.isLoan, "loaned in");
  ok(!!p && (p.compStats?.[2] || []).some((l) => l.t === "lyo" && l.est && l.ap > 0), "season 2 spell at his parent club");
  ok(!!p && (p.compStats?.[1] || []).some((l) => l.t === "lyo" && l.est), "season 1 estimated (no archive) from the club's level");
}

console.log("== a guest squad or league club never gets estimates");
{
  const s = baseState();
  const p = { id: "z", name: "Z", position: "MID", overall: 70, teamHistory: [{ teamId: "r1", startSeason: 1 }] };
  ok(C.withWorldHistory(s, p, "r1") === p, "club of the manager's league: real stats only");
  ok(C.withWorldHistory(s, p, "nowhere") === p, "unknown club: untouched");
  ok(C.withWorldHistory(s, p, null) === p, "free agent: untouched");
}

console.log("== season close archives the world tables");
{
  const s = baseState();
  const out = SC.archiveWorldTables({ ...s, worldTables: { 1: { a: ["FRA1", 1, 1, 1, 1] }, 0: {}, "-1": {}, "-2": {}, "-3": {}, "-4": {}, "-5": {}, "-6": {} } });
  const snap = out.worldTables[2];
  ok(snap && Array.isArray(snap.psg) && snap.psg[0] === "FRA1" && snap.psg[1] >= 20, `final table archived (${JSON.stringify(snap && snap.psg)})`);
  ok(!snap.me, "the manager's league is not archived (real stats)");
  ok(Object.keys(out.worldTables).length === 6 && out.worldTables[1] && !out.worldTables[-4], `kept the latest 6 seasons (${Object.keys(out.worldTables).join(",")})`);
  const a = C.archivedRow(out, 2, "psg");
  ok(a && a.key === "FRA1" && a.rating === 80, "archived row readable");
}

console.log("== game log opponents from the whole world");
{
  const s = baseState();
  s.euroTeams = [{ id: "eu1", name: "Euro Guest", teamColor: "#123" }];
  const m1 = { id: "a", homeTeam: "me", awayTeam: "psg" };
  const o1 = C.matchOpponent(s, m1, "me");
  ok(o1.isHome && o1.name === "Paris Blue" && o1.logo === "http://psg/logo.png", `other-league club (${o1.name})`);
  const o2 = C.matchOpponent(s, { id: "b", homeTeam: "eu1", awayTeam: "me" }, "me");
  ok(!o2.isHome && o2.name === "Euro Guest", `European guest from the store (${o2.name})`);
  const o3 = C.matchOpponent(s, { id: "c", homeTeam: "me", awayTeam: "gone" }, "me", { vs: "Old Opponent", vsC: "#abc" });
  ok(o3.name === "Old Opponent" && o3.color === "#abc", "name kept on the log entry");
  ok(C.matchOpponent(s, { id: "d", homeTeam: "me", awayTeam: "gone" }, "me").name === "Unknown", "truly unknown");
  // Cup appearances record the opponent's name on the log entry
  const cup = { ...s, matches: [{ id: "cup1", homeTeam: "me", awayTeam: "nan", isCup: true, competition: "Cup", season: 2 }],
    teams: [{ ...s.teams[0], players: [{ id: "q", name: "Q", position: "MID" }] }, s.teams[1]] };
  const after = gs.gameReducer(cup, { type: gs.gameActions.BATCH_UPDATE_PLAYER_STATS, payload: [{ playerId: "q", statType: "appearance", season: 2, week: 5, matchId: "cup1" }] });
  const entry = mine(after).players[0].statistics[2].matches[0];
  ok(entry.vs === "Nantes Gold" && entry.vsC === "#fd0", `cup log entry keeps the opponent (${entry.vs})`);
}

// The bot's results can cost the job; this test is about world stats, so keep the board onside
const safeWeek = (s) => h.playWeek({ ...s, managerTrust: Math.max(s.managerTrust ?? 65, 75), jobReview: null });
// ── Real world: manager in the Championship buys a Ligue 1 star mid-season ──
(async () => {
  console.log("== real world: signing from another league, across a rollover");
  let s = await h.worldCareer("ENG2");
  const W = h.req("src/utils/world.js");
  const fraClubs = s.world.leagues.FRA1.teams.map((id) => s.world.teams[id]).filter((c) => c.dbId != null);
  const rows = await h.q(`SELECT * FROM players WHERE team_id IN (${fraClubs.map((c) => c.dbId).join(",")})`);
  const byTeam = {};
  for (const c of fraClubs) {
    byTeam[c.id] = rows.filter((p) => String(p.team_id) === String(c.dbId)).sort((a, b) => b.overall - a.overall).slice(0, 4)
      .map((p) => ({ id: String(p.player_id), name: p.short_name, position: p.position || "MID", age: p.age, overall: p.overall, face: "" }));
  }
  s = gs.gameReducer(s, { type: gs.gameActions.SET_WORLD_STARS, payload: { season: s.world.season, byTeam } });
  for (let i = 0; i < 14; i++) s = safeWeek(s).s;
  const gb = A.computeSeasonAwards(s).goldenBall;
  const target = gb.find((e) => byTeam[e.teamId]);
  if (!target) console.log("  race:", gb.slice(0, 12).map((e) => `${e.name}@${e.teamId} ${e.value} ${e.display}`).join(" | "), "stars at", Object.keys(byTeam).join(","));
  ok(!!target, `a Ligue 1 star in the Golden Ball race (${target && target.name} ${target && target.display})`);
  const dbp = rows.find((p) => String(p.player_id) === String(target.playerId));
  const copy = { id: String(dbp.player_id), name: target.name, position: dbp.position || "MID", age: dbp.age, overall: dbp.overall, value: 5e7, wage: 1e5, contract: 3,
    teamId: String(target.teamId), teamName: target.teamName, teamHistory: [{ teamId: String(target.teamId), teamName: target.teamName, startSeason: 1, startWeek: 1 }] };
  const season1 = s.currentSeason;
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 1e9 } : t)) };
  s = gs.gameReducer(s, { type: "BUY_PLAYER", payload: { playerId: copy.id, player: copy, fee: 5e7 } });
  const p = mine(s).players.find((x) => String(x.id) === copy.id);
  const line = (p?.compStats?.[season1] || []).find((l) => String(l.t) === String(target.teamId));
  ok(line && target.display.endsWith(`${line.g || 0}G ${line.a || 0}A`), `his Golden Ball goals/assists are his career line at the old club (${line && line.g}G ${line && line.a}A)`);
  const gbAfter = A.computeSeasonAwards(s).goldenBall.filter((e) => String(e.playerId) === copy.id);
  ok(gbAfter.every((e) => String(e.teamId) === String(target.teamId)), "still in the race for his old club spell");
  // Play the season out and roll over
  let ended = false;
  for (let w = 0; w < 60 && !ended; w++) { const r = safeWeek(s); s = r.s; ended = r.ended; }
  ok(ended, "season played out");
  s = await h.nextSeason(s);
  ok(s.currentSeason === season1 + 1, "rolled over");
  ok(s.worldTables && s.worldTables[season1] && Object.keys(s.worldTables[season1]).length > 100, `world tables archived (${Object.keys(s.worldTables?.[season1] || {}).length} clubs)`);
  const fraRow = s.worldTables[season1][String(target.teamId)];
  ok(fraRow && fraRow[1] === W.totalRounds(fraRow[0] === "FRA1" ? s.world.leagues.FRA1?.teams.length || 18 : 18), `complete final table (${JSON.stringify(fraRow)})`);
  const signedNow = s.teams.flatMap((t) => t.players).find((x) => String(x.id) === copy.id);
  const rowsNow = C.careerSeasonRows(signedNow).filter((r) => r.season === season1);
  ok(rowsNow.some((r) => String(r.teamId) === String(target.teamId)), "old club season survives the rollover");
  // Season 2: sign another player of a Ligue 1 club, his season 1 there comes from the archive
  for (let i = 0; i < 6; i++) s = safeWeek(s).s;
  const club2 = fraClubs.find((c) => String(c.id) !== String(target.teamId) && s.worldTables[season1][String(c.id)]);
  const dbp2 = rows.filter((x) => String(x.team_id) === String(club2.dbId)).sort((a, b) => b.overall - a.overall)[5];
  const copy2 = { id: String(dbp2.player_id), name: dbp2.short_name, position: dbp2.position || "MID", age: dbp2.age, overall: dbp2.overall, value: 1e7, wage: 5e4, contract: 3,
    teamId: String(club2.id), teamName: club2.name, teamHistory: [{ teamId: String(club2.id), teamName: club2.name, startSeason: 1, startWeek: 1 }] };
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 1e9 } : t)) };
  s = gs.gameReducer(s, { type: "BUY_PLAYER", payload: { playerId: copy2.id, player: copy2, fee: 1e7 } });
  const p2 = mine(s).players.find((x) => String(x.id) === copy2.id);
  const a = C.archivedRow(s, season1, club2.id);
  const want = C.worldSeasonLine({ season: season1, key: a.key, playerId: copy2.id, overall: copy2.overall, position: copy2.position, row: a, clubRating: a.rating, star: false });
  const got1 = (p2?.compStats?.[season1] || []).find((l) => String(l.t) === String(club2.id));
  ok(got1 && got1.ap === want.apps, `season ${season1} from the archived table (${got1 && got1.ap} apps)`);
  ok((p2?.compStats?.[season1 + 1] || []).some((l) => String(l.t) === String(club2.id) && l.ap > 0), "this season up to the move");

  console.log(fails ? `\ncareer_world: ${fails} FAILED` : "\ncareer_world: all passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.log(e.stack);
  process.exit(1);
});
