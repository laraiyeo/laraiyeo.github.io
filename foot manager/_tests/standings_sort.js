// One league-table order: the Home tab's mini table (sortStandings on
// state.league), the Standings screen (sortStandings) and the world view
// (world.leagueTable / userLeagueRows) must always agree, ties included.
const h = require("./h");
const { req } = h;
const ST = req("src/utils/standings.js");
const W = req("src/utils/world.js");

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};

const e = (teamId, name, points, goalsFor, goalsAgainst, played = 10) => ({ teamId, name, played, won: 0, drawn: 0, lost: 0, goalsFor, goalsAgainst, goalDifference: goalsFor - goalsAgainst, points });

// Stored in a deliberately scrambled order
const league = [
  e("t9", "Zeta", 20, 15, 10), // 20 pts, +5, 15 GF
  e("t1", "Alpha", 20, 15, 10), // identical to Zeta → name decides (Alpha first)
  e("t3", "Gamma", 20, 18, 13), // +5 but more goals → above both
  e("t4", "Delta", 20, 12, 5), // +7 → top of the 20s
  e("t5", "Epsilon", 23, 9, 12), // most points despite negative GD
  e("t6", "Eta", 0, 0, 0, 0),
  e("t7", "Beta", 0, 0, 0, 0), // all-zero ties (start of season): A→Z
  e("t8", "Theta", 20, 15, 10), // ties Alpha/Zeta too
  e("t2", "Iota", 19, 30, 1),
];
const state = { league, playerTeam: "t8", teams: [], world: { userLeague: "X1", leagues: { X1: { teams: league.map((x) => x.teamId) } }, teams: {} } };

const home = ST.sortStandings(state.league).map((x) => x.teamId); // PortalScreen / StandingsScreen
const world = W.leagueTable(state, "X1").map((x) => x.id); // WorldLeaguesView (Standings → World tab)
const user = W.userLeagueRows(state).map((x) => x.id);
console.log("  order:", home.join(" "));
ok(JSON.stringify(home) === JSON.stringify(["t5", "t4", "t3", "t1", "t8", "t9", "t2", "t7", "t6"]), "points → goal difference → goals scored → name");
ok(JSON.stringify(home) === JSON.stringify(world), "Home mini table = Standings world table");
ok(JSON.stringify(home) === JSON.stringify(user), "Home mini table = userLeagueRows");
ok(ST.standingPosition(state.league, "t8") === 5 && ST.standingPosition(state.league, "nope") === 0, "position of the manager's club");

// Any input order gives the same table
let stable = true;
for (let i = 0; i < 40; i++) {
  const shuffled = [...league].sort(() => Math.random() - 0.5);
  const a = ST.sortStandings(shuffled).map((x) => x.teamId);
  const b = W.leagueTable({ ...state, league: shuffled }, "X1").map((x) => x.id);
  if (JSON.stringify(a) !== JSON.stringify(home) || JSON.stringify(b) !== JSON.stringify(home)) stable = false;
}
ok(stable, "order never depends on how state.league happens to be stored");
ok(league[0].teamId === "t9", "sortStandings never mutates state.league");

// Same names (an unlicensed clash) still give a fixed order via the id
const twins = [e("b", "Same", 1, 1, 1), e("a", "Same", 1, 1, 1)];
ok(ST.sortStandings(twins).map((x) => x.teamId).join() === "a,b" && ST.sortStandings([...twins].reverse()).map((x) => x.teamId).join() === "a,b", "full ties with equal names fall back to the id");

// World-row shape (pts/gf/ga) and league-entry shape sort the same
const rows = league.map((x) => ({ id: x.teamId, name: x.name, pts: x.points, gf: x.goalsFor, ga: x.goalsAgainst }));
ok(JSON.stringify(ST.sortStandings(rows).map((x) => x.id)) === JSON.stringify(home), "world rows and league entries share the comparator");

// The real game: a played career's table agrees too
(async () => {
  const s = await h.worldCareer("ENG1", "");
  let st = s;
  for (let i = 0; i < 3; i++) st = h.playWeek(st).s;
  const a = ST.sortStandings(st.league).map((x) => String(x.teamId));
  const b = W.leagueTable(st, st.world.userLeague).map((x) => String(x.id));
  ok(a.length > 10 && JSON.stringify(a) === JSON.stringify(b), `real career after 3 weeks: Home and Standings agree (${a.length} clubs)`);
  const fresh = ST.sortStandings(s.league).map((x) => String(x.teamId));
  ok(JSON.stringify(fresh) === JSON.stringify(W.leagueTable(s, s.world.userLeague).map((x) => String(x.id))), "season start (everyone on 0): same order");
  console.log(fails ? `standings_sort: ${fails} failure(s)` : "standings_sort: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((err) => {
  console.log("FAIL crashed", err.stack);
  process.exitCode = 1;
});
