// UT league / promotion-relegation / autobuild / market refresh / quick-sell checks.
const { req, q } = require("./h");
const assert = require("assert");
(async () => {
  const U = req("src/ultimate/utCore.js");
  const { reducer } = req("src/ultimate/utReducer.js");
  const rows = await q("SELECT player_id, short_name, overall, potential, position, original_positions, nationality, team_id, team_name, league_id, league_name, pace, shooting, passing, defending, dribbling, physic, player_face_url, age, height_cm, skill_moves, goalkeeping_diving, goalkeeping_handling, goalkeeping_kicking, goalkeeping_reflexes, goalkeeping_positioning, movement_sprint_speed FROM players WHERE overall >= 50 AND team_id IS NOT NULL");
  const pool = U.indexPool(rows);
  let ok = 0;
  const check = (cond, msg) => { assert.ok(cond, msg); ok++; };

  // quick sell / market price safety
  check(U.quickSellValue(undefined) === 0 && U.marketPrice(undefined) === 0, "undefined card is safe");
  check(U.CLUB_NAMES.length >= U.LEAGUE_SIZE * 3 && new Set(U.CLUB_NAMES).size === U.CLUB_NAMES.length, "enough unique club names");

  // round robin integrity
  const rr = U.roundRobin(Array.from({ length: 12 }, (_, i) => `t${i}`));
  check(rr.length === 11 && rr.every((r) => r.length === 6 && new Set(r.flat()).size === 12), "every round has 6 fixtures, all teams once");
  const pairs = new Set(rr.flat().map(([a, b]) => [a, b].sort().join("-")));
  check(pairs.size === 66, "every pair meets exactly once");

  // league generation and consistent opponents
  const L = U.makeLeague(5, 1234);
  check(L.teams.length === 12 && new Set(L.teams.map((t) => t.name).filter(Boolean)).size === 11, "12 teams, unique AI names");
  const ratings = L.teams.filter((t) => !t.user).map((t) => t.rating);
  console.log("div5 ratings", ratings.join(","), "target", U.divisionInfo(5).ovr);
  check(Math.max(...ratings) - Math.min(...ratings) >= 6 && Math.abs(ratings.reduce((a, b) => a + b, 0) / 11 - U.divisionInfo(5).ovr) <= 1.5, "ratings spread around division ovr");
  const t0 = L.teams[1];
  const o1 = U.makeOpponent(pool, 5, t0.seed, t0.rating);
  const o2 = U.makeOpponent(pool, 5, t0.seed, t0.rating);
  check(o1.cards.map((c) => c.pid).join() === o2.cards.map((c) => c.pid).join() && o1.formation === o2.formation, "same club seed → same squad");
  const devs = L.teams.filter((t) => !t.user).map((t) => U.makeOpponent(pool, 5, t.seed, t.rating).rating - t.rating);
  console.log("squad rating − club rating", devs.join(","));
  check(devs.every((d) => Math.abs(d) <= 2), "opponent squads near the club rating");

  // full seasons through the reducer
  const starter = U.starterCards(pool, 42);
  let s = reducer(null, { type: "CREATE", starter, clubName: "Test XI", seed: 777 });
  check(s.league && s.league.division === 10 && U.SEASON_GAMES === 11, "new club has a division 10 league");
  const playSeason = (scoreFn) => {
    const div = s.division;
    const seen = new Set();
    for (let g = 0; g < U.SEASON_GAMES; g++) {
      const fx = U.nextFixture(s.league);
      check(fx && fx.round === g + 1 && !seen.has(fx.team.id), "fresh opponent each round");
      seen.add(fx.team.id);
      const [gf, ga] = scoreFn(g);
      const before = s.league;
      s = reducer(s, { type: "MATCH_RESULT", gf, ga, reward: 100, opponent: fx.team.name });
      if (g < U.SEASON_GAMES - 1) {
        const table = U.standings(s.league);
        check(table.every((r) => r.p === g + 1), "every team played the same number of games");
        const totalGf = table.reduce((a, r) => a + r.gf, 0);
        const totalGa = table.reduce((a, r) => a + r.ga, 0);
        check(totalGf === totalGa, "goals for = goals against");
        const draws = table.reduce((a, r) => a + r.d, 0);
        const pts = table.reduce((a, r) => a + r.pts, 0);
        check(pts === 6 * (g + 1) * 3 - draws / 2, "points sum consistent with W/D/L");
        check(table.every((r) => r.pts === r.w * 3 + r.d && r.p === r.w + r.d + r.l), "row points consistent");
        for (let i = 1; i < table.length; i++) {
          const a = table[i - 1], b = table[i];
          check(a.pts > b.pts || (a.pts === b.pts && (a.gd > b.gd || (a.gd === b.gd && a.gf >= b.gf))), "sorted by pts, gd, gf");
        }
        check(before.round === g && s.league.round === g + 1, "round advanced");
      }
    }
    return { div, end: s.seasonEnd };
  };
  const fmt = (e) => `${U.divisionLabel(e.division)} → ${e.outcome} (${U.ordinal(e.position)}, ${e.pts} pts, +${e.bonus}, ${e.pack}) → ${U.divisionLabel(e.newDivision)}`;

  // Season 1 at Division 10: winning everything → 1st → promoted
  let r1 = playSeason(() => [4, 0]);
  console.log("S1", fmt(r1.end));
  check(r1.end.position === 1 && r1.end.outcome === "promoted" && s.division === 9, "1st in Div 10 → promoted");
  check(r1.end.table.length === 12 && r1.end.table.every((r) => r.p === 11), "final table: all 12 played 11");
  check(s.league.division === 9 && s.league.round === 0 && s.season.games === 0, "new league created for the new division");

  // Season 2 at Division 9: losing everything → 12th → relegated
  let r2 = playSeason(() => [0, 5]);
  console.log("S2", fmt(r2.end));
  check(r2.end.position === 12 && r2.end.outcome === "relegated" && s.division === 10, "12th in Div 9 → relegated");
  check(r2.end.bonus < r1.end.bonus, "rewards scale by position");

  // Division 10 bottom: no relegation
  let r3 = playSeason(() => [0, 5]);
  console.log("S3", fmt(r3.end));
  check(r3.end.outcome === "held" && s.division === 10, "can't be relegated from Division 10");

  // Elite: top → champion, stays in Elite; bottom → relegated to Div 1
  s = { ...s, division: 0, league: U.makeLeague(0, 99), season: { games: 0, pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 } };
  let r4 = playSeason(() => [5, 0]);
  console.log("S4", fmt(r4.end));
  check(r4.end.outcome === "champion" && s.division === 0, "1st in Elite → champion, stays Elite");
  // A 2nd/3rd place finish in Elite is "held"
  check(U.seasonOutcome(2, 0).outcome === "held" && U.seasonOutcome(3, 0).newDivision === 0, "no promotion from Elite");
  check(U.seasonOutcome(10, 0).outcome === "relegated" && U.seasonOutcome(10, 0).newDivision === 1, "relegation from Elite to Div 1");
  check(U.seasonOutcome(3, 5).outcome === "promoted" && U.seasonOutcome(4, 5).outcome === "held" && U.seasonOutcome(9, 5).outcome === "held" && U.seasonOutcome(10, 5).outcome === "relegated", "top 3 up, bottom 3 down");
  check(U.positionZone(12, 10) === null && U.positionZone(1, 0) === null, "zone bounds");
  // Mid-table random season
  let r5 = playSeason((g) => [(g * 7) % 4, (g * 5) % 3]);
  console.log("S5", fmt(r5.end));

  // Migration: old save without a league
  const old = { ...s };
  delete old.league;
  delete old.marketRefresh;
  old.season = { games: 4, pts: 9, w: 3, d: 0, l: 1, gf: 6, ga: 3 };
  const mig = reducer(null, { type: "LOAD", payload: old });
  check(mig.league && mig.league.division === mig.division && mig.league.round === 0 && mig.season.games === 0 && mig.marketRefresh, "old save migrated");
  check(reducer(null, { type: "LOAD", payload: null }) === null, "empty save stays empty");

  // Autobuild across formations
  const big = {};
  for (let i = 0; i < 6; i++) U.openPack(pool, "gold", 100 + i).forEach((c) => (big[c.uid] = c));
  starter.forEach((c) => (big[c.uid] = c));
  const best = U.bestSquad(big);
  const scores = U.UT_FORMATIONS.map((f) => [f, U.effectiveStrength(big, U.autoSquad(big, f))]);
  console.log("autobuild", best.formation, scores.map(([f, v]) => `${f}:${v.toFixed(2)}`).join(" "));
  check(U.UT_FORMATIONS.includes(best.formation) && scores.every(([, v]) => v <= U.effectiveStrength(big, best) + 1e-9), "autobuild picks the strongest formation");
  check(best.xi.filter(Boolean).length === 11, "autobuild fills the XI");

  // Market refresh pricing
  let m = { ...s, coins: 10000, stats: { ...s.stats, matches: 30 }, marketRefresh: { period: 0, count: 5 } };
  const costs = [];
  for (let i = 0; i < 4; i++) {
    const info = U.marketRefreshInfo(m);
    costs.push(info.cost);
    m = reducer(m, { type: "MARKET_REFRESH", market: { seed: i, at: 0, listings: [] } });
  }
  console.log("refresh costs", costs.join(","), "coins left", m.coins, "next reset in", U.marketRefreshInfo(m).nextIn);
  check(costs.join() === "0,500,1000,1500" && m.coins === 10000 - 3000, "first free, then 500/1000/1500");
  check(U.marketRefreshInfo({ ...m, stats: { ...m.stats, matches: 32 } }).cost === 2000, "same 3-match period keeps the price");
  check(U.marketRefreshInfo({ ...m, stats: { ...m.stats, matches: 33 } }).cost === 0, "free again after 3 matches");
  check(U.marketRefreshInfo({ ...m, stats: { ...m.stats, matches: 31 } }).nextIn === 2, "countdown to reset");
  const poor = reducer({ ...m, coins: 100 }, { type: "MARKET_REFRESH", market: { listings: [] } });
  check(poor.coins === 100 && poor.marketRefresh.count === m.marketRefresh.count, "can't refresh without coins");
  // Matches advance the period through MATCH_RESULT
  let mm = { ...m, stats: { ...m.stats, matches: 32 } };
  mm = reducer(mm, { type: "MATCH_RESULT", gf: 1, ga: 0, reward: 0, opponent: "x" });
  check(U.marketRefreshInfo(mm).free, "match played completes the period → free refresh");

  // SELL with stale / unknown uids doesn't throw or pay
  const sold = reducer(s, { type: "SELL", uids: ["nope", undefined] });
  check(sold.coins === s.coins, "selling unknown uids is a no-op");

  // Pack odds
  const t = Date.now();
  const od = U.packOdds(pool, "rare_players", 300);
  const dt = Date.now() - t;
  console.log("odds rare_players", JSON.stringify(od.atLeast.map((x) => `${x.ovr}+:${(x.p * 100).toFixed(0)}%`)), "rares", od.rares.toFixed(1), "inform", (od.inform * 100).toFixed(0) + "%", "best", od.best.toFixed(1), `${dt}ms`);
  check(od.atLeast.find((x) => x.ovr === 80).p === 1 && U.packOdds(pool, "rare_players", 300) === od, "guaranteed 82+ → 100% 80+, memoised");

  // Per-card OVR bands from the real pool: sum to 100, stay inside each pack's tier
  for (const p of U.PACKS) {
    const b = U.packOdds(pool, p.id, 300).bands;
    console.log("bands", p.id, b.map((x) => `${x.label}:${x.pct}%`).join(" "));
    check(Math.round(b.reduce((sum, x) => sum + x.pct, 0) * 10) === 1000, `${p.id} bands add up to 100%`);
  }
  check(U.packBandOdds(pool, "bronze").every((x) => x.lo >= 50 && x.hi <= 64), "bronze buckets are bronze ratings");
  check(U.packBandOdds(pool, "silver").every((x) => x.lo >= 65 && x.hi <= 74), "silver buckets are silver ratings");

  console.log(`ut_league: ${ok} checks passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
