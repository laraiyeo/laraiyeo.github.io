// Awards: only the top three are listed/awarded/paid, and the Golden Ball pool
// takes in every European league of the world (all divisions).
const h = require("./h");
const { req, worldCareer } = h;
const A = req("src/utils/awards.js");
const W = req("src/utils/world.js");
const WF = A; // awardStarsStale / AWARD_STARS_VERSION live in awards.js (worldFlow needs the database)
const D = req("src/data/worldLeagues.js");

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};

// A small league: two clubs, plenty of scorers, keepers, defenders and kids
function synthetic() {
  const mk = (id, i, pos, age) => ({
    id, name: id.toUpperCase(), position: pos, age, overall: 70, value: 1e6,
    statistics: { 1: { appearances: 10, goals: pos === "FWD" ? 10 - i : 1, assists: 8 - i, cleanSheets: pos === "GK" ? 6 - i : 0, tackles: 20 + i, interceptions: 5, matchRating: (68 + i) * 10, matchRatingCount: 10 } },
  });
  const players = (club) => [
    ...[0, 1, 2, 3, 4].map((i) => mk(`${club}f${i}`, i, "FWD", 20 + i)),
    ...[0, 1, 2].map((i) => mk(`${club}g${i}`, i, "GK", 25)),
    ...[0, 1, 2, 3, 4].map((i) => mk(`${club}d${i}`, i, "DEF", 19 + i)),
  ];
  return { currentSeason: 1, playerTeam: "a", leagueData: { leagueName: "Test League" }, teams: [{ id: "a", name: "A", players: players("a") }, { id: "b", name: "B", players: players("b") }] };
}

(async () => {
  console.log("== the podium only");
  ok(A.AWARD_PLACES === 3, "AWARD_PLACES is 3");
  const st = synthetic();
  const aw = A.computeSeasonAwards(st);
  ok(A.AWARD_ORDER.every((k) => Array.isArray(aw[k]) && aw[k].length === 3), `every award lists exactly three (${A.AWARD_ORDER.map((k) => `${k}:${aw[k].length}`).join(" ")})`);
  const gala = A.applySeasonAwards(st, 1e8);
  ok(gala.lines.length > 0 && gala.lines.every((l) => l.rank >= 1 && l.rank <= 3 && l.amount > 0), "prize money only for 1st–3rd");
  const ranks = gala.state.teams.flatMap((t) => t.players.flatMap((p) => p.awards || [])).map((a) => a.rank);
  ok(ranks.length > 0 && ranks.every((r) => r <= 3), "honours on players only for 1st–3rd");
  ok(Object.values(gala.record.awards).every((l) => l.length <= 3), "the season record keeps three per award");
  // An old record with five places is still read (the screen slices it to three)
  const old = { ...st, awardsHistory: [{ season: 0, awards: { goldenBoot: [1, 2, 3, 4, 5].map((n) => ({ playerId: `x${n}`, name: `X${n}`, teamId: "a" })) } }] };
  ok(A.defaultAwardsSeason(old) === "live", "old five-place records still load");

  console.log("== Golden Ball leagues: every European top flight in the game");
  const euro = new Set(A.GOLDEN_BALL_LEAGUES);
  ok(["ENG1", "ESP1", "ITA1", "GER1", "FRA1", "NED1", "POR1", "BEL1", "TUR1", "SCO1"].every((k) => euro.has(k)), "all European top flights");
  ok(!["ENG2", "ENG3", "ESP2", "GER3", "ITA2", "FRA3", "SCO2"].some((k) => euro.has(k)), "no second tier or below");
  ok(A.GOLDEN_BALL_LEAGUES.every((k) => D.TIER_BY_KEY[k].level === 1), "top flights only");
  ok(!["USA1", "BRA1", "ARG1", "JPN1", "KSA1", "KOR1"].some((k) => euro.has(k)), "no league outside Europe");
  ok(A.GOLDEN_BALL_LEAGUES.every((k) => A.EUROPEAN_COUNTRIES.includes(D.TIER_BY_KEY[k].country)), "derived from the world's countries");
  ok(A.starsPerClub("ENG1") === 4 && A.starsPerClub("ENG2") === 2, "4 stars per top-flight club, 2 below");

  console.log("== award stars pool version");
  ok(WF.awardStarsStale({ season: 2, stars: { season: 2, byTeam: {} } }), "a big-five-only pool (no version) is reloaded");
  ok(WF.awardStarsStale({ season: 2, stars: { season: 2, v: 2, byTeam: {} } }), "an all-divisions v2 pool is reloaded");
  ok(!WF.awardStarsStale({ season: 2, stars: { season: 2, v: WF.AWARD_STARS_VERSION, byTeam: {} } }), "this season's current pool is kept");
  ok(WF.awardStarsStale({ season: 3, stars: { season: 2, v: WF.AWARD_STARS_VERSION, byTeam: {} } }), "a new season reloads");

  console.log("== a real world: stars of smaller European leagues can win it");
  const s = await worldCareer("ENG1", "");
  const half = W.advanceWorld(s.world, 12, 38);
  const pick = (key) => half.leagues[key].teams.find((id) => half.leagues[key].table?.[id]?.p > 0);
  const ned = pick("NED1");
  const eng3 = pick("ENG3");
  const usa = pick("USA1");
  const star = (id, name) => [{ id, name, position: "FWD", age: 24, overall: 99, face: "" }];
  const byTeam = { [ned]: star("ned_star", "Dutch Star"), [eng3]: star("eng3_star", "League One Star") };
  if (usa) byTeam[usa] = star("usa_star", "MLS Star");
  const w = { ...half, stars: { season: half.season, v: WF.AWARD_STARS_VERSION, byTeam } };
  const t0 = Date.now();
  const gb = A.computeSeasonAwards({ ...s, world: w }).goldenBall;
  const ms = Date.now() - t0;
  ok(gb.length === 3, `Golden Ball podium of three (${gb.map((e) => `${e.name} · ${e.league}`).join(" | ")})`);
  ok(gb.some((e) => e.playerId === "ned_star"), "an Eredivisie star is in the race");
  ok(!gb.some((e) => e.playerId === "eng3_star"), "a League One star is not, however good (top flights only)");
  ok(!gb.some((e) => e.playerId === "usa_star"), "an MLS star is not (outside Europe)");
  const t1 = Date.now();
  A.computeSeasonAwards({ ...s, world: w });
  const ms2 = Date.now() - t1;
  ok(ms2 < 400, `cheap to recompute (${ms} ms first, ${ms2} ms again)`);
  // The manager's own league (any European division) feeds real stats
  const mineKeys = A.goldenBallLeagues(w);
  ok(mineKeys.includes(w.userLeague) && mineKeys.includes("SCO1") && !mineKeys.includes("JPN1"), "the world's Golden Ball leagues include the manager's and Scotland, not Japan");

  console.log(fails ? `awards_top3: ${fails} failure(s)` : "awards_top3: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((e) => {
  console.log("FAIL crashed", e.stack);
  process.exitCode = 1;
});
