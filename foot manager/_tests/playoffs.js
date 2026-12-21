// Fixture home/away balance, promotion play-offs (AI + played through the match flow),
// European trophies, nations cups and the Golden Ball pool.
const h = require("./h");
const { req, playWeek, worldCareer, nextSeason } = h;
const gs = req("src/utils/gameState.js");
const W = req("src/utils/world.js");
const S = req("src/utils/sim.js");
const C = req("src/utils/competitions.js");
const A = req("src/utils/awards.js");
const WF = req("src/utils/weekFlow.js");

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};

(async () => {
  console.log("== fixtures: home/away streaks");
  for (const n of [4, 6, 10, 12, 16, 18, 19, 20, 21, 22, 23, 24]) {
    const teams = Array.from({ length: n }, (_, i) => ({ id: `t${i}` }));
    const fx = gs.generateSeasonFixtures(teams);
    const ids = teams.map((t) => t.id);
    const pairs = new Map();
    let weekOk = true;
    const weeks = new Set(fx.map((f) => f.week));
    for (const w of weeks) {
      const seen = new Set();
      for (const f of fx.filter((x) => x.week === w)) {
        if (seen.has(f.homeTeam) || seen.has(f.awayTeam)) weekOk = false;
        seen.add(f.homeTeam);
        seen.add(f.awayTeam);
      }
    }
    fx.forEach((f) => pairs.set(`${f.homeTeam}>${f.awayTeam}`, (pairs.get(`${f.homeTeam}>${f.awayTeam}`) || 0) + 1));
    const rr = pairs.size === n * (n - 1) && [...pairs.values()].every((v) => v === 1);
    const run = S.longestVenueRun(fx, ids);
    const home = ids.map((id) => fx.filter((f) => f.homeTeam === id).length);
    ok(rr && weekOk && run <= 2 && Math.max(...home) === n - 1 && Math.min(...home) === n - 1, `n=${n}: ${weeks.size} weeks, every pair home+away once, longest home/away run ${run}`);
  }
  for (const n of [18, 20, 24]) {
    const R = W.totalRounds(n);
    const fx = [];
    for (let r = 0; r < R; r++) W.roundPairs(n, r).forEach(([a, b]) => fx.push({ homeTeam: a, awayTeam: b, week: r + 1 }));
    ok(S.longestVenueRun(fx, [...Array(n).keys()]) <= 2, `world leagues (n=${n}) also max 2 in a row`);
  }

  console.log("== play-off rule (tables)");
  const d2 = W.tierDestinations("ENG2", [], 24);
  ok(d2.some((d) => /^Promotion$/.test(d.destination) && d.position_start === 1 && d.position_end === 2), "Championship: top 2 promoted");
  ok(d2.some((d) => /play-off/i.test(d.destination) && d.position_start === 3 && d.position_end === 6), "Championship: 3rd–6th play-offs");
  ok(d2.some((d) => /Relegation/.test(d.destination) && d.position_start === 22), "Championship: bottom 3 relegated");
  ok(!W.tierDestinations("ENG1", [], 20).some((d) => /promot/i.test(d.destination)), "Premier League: no promotion zone");
  const pp = W.promotionPlaces([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: `c${i}` })), "c4");
  ok(pp.auto.join() === "c1,c2" && pp.seeds.join() === "c3,c5,c6,c7", "a club that failed grading is skipped for the play-offs");

  console.log("== AI leagues: 2 automatic + play-off winner");
  let s = await worldCareer("ENG1", "");
  const plan = W.planRollover(s);
  for (const [lower, upper] of [["ENG2", "ENG1"], ["ENG3", "ENG2"], ["ESP2", "ESP1"]]) {
    const up = plan.moves.find((m) => m.from === lower && m.dir === "up").ids;
    const table = W.leagueTable({ ...s, world: plan.world }, lower).map((r) => String(r.id));
    const po = plan.playoffs[lower];
    ok(up.length === 3 && up[0] === table[0] && up[1] === table[1], `${lower}: 1st and 2nd go up`);
    ok(po && table.slice(2, 6).includes(po.winner) && up[2] === po.winner, `${lower}: play-off winner (${table.indexOf(po?.winner) + 1}th) takes the 3rd place`);
    ok(plan.lists[upper].length === s.world.leagues[upper].teams.length && plan.lists[lower].length === s.world.leagues[lower].teams.length, `${lower}/${upper}: division sizes unchanged`);
    const view = W.leaguePlayoff({ ...s, world: plan.world }, lower);
    ok(view?.status === "done" && view.winner === po.winner && view.semis.length === 2 && view.final, `${lower}: play-off bracket visible with results`);
  }

  console.log("== Europe + nations cups");
  const eu = s.world.europe;
  ok(eu && ["UCL", "UEL", "UECL"].every((k) => eu.comps[k]?.order.length === 36), "three European competitions with 36 clubs each");
  ok(new Set(Object.values(eu.comps).flatMap((c) => c.order)).size === 108, "no club in two European competitions");
  ok(eu.comps.UCL.order.every((id) => s.world.teams[id]), "every European club has a team record");
  const big = ["ENG1", "ESP1", "GER1", "ITA1"].every((k) => s.world.leagues[k].teams.filter((id) => eu.comps.UCL.order.includes(id)).length === 4);
  ok(big, "England, Spain, Germany and Italy have 4 Champions League clubs each");
  const rounds = C.leaguePhaseRounds(36, 8);
  const meets = new Set();
  let lpOk = rounds.length === 8;
  rounds.forEach((r) => {
    const seen = new Set();
    r.forEach(([a, b]) => {
      if (seen.has(a) || seen.has(b)) lpOk = false;
      seen.add(a);
      seen.add(b);
      meets.add(`${Math.min(a, b)}-${Math.max(a, b)}`);
    });
    if (seen.size !== 36) lpOk = false;
  });
  ok(lpOk && meets.size === 144, "league phase: 8 matchdays, everyone plays once per matchday, 8 different opponents");
  const fin = W.planRollover(s).world;
  for (const k of ["UCL", "UEL", "UECL"]) {
    const c = fin.europe.comps[k];
    const t = C.euroTable(c);
    ok(c.played === c.md && t.every((r) => r.p === c.md) && c.ko.length === 5 && c.winner, `${k}: league phase + knockouts complete, winner ${fin.teams[c.winner]?.name}`);
    ok(c.ko[1].ties.length === 8 && c.ko[4].ties.length === 1 && t.slice(0, 8).every((r) => c.ko[1].ties.some((x) => x.a === r.id)), `${k}: top 8 seeded into the Round of 16`);
  }
  const cups = fin.cups.list;
  ok(!cups.England && cups.Spain && cups.Germany, "nations cups for every other country (the manager's own is the playable cup)");
  ok(Object.values(cups).every((c) => c.winner), "every nations cup has a winner by season end");
  const br = C.nationsCupBracketRounds(cups.Spain);
  ok(br.length === cups.Spain.rounds.length && br[br.length - 1].ties.length === 1, "nations cup bracket data ends in a final");
  const half = W.advanceWorld(s.world, 12, 38);
  // A competition the manager's club is in waits for the manager's results (see _tests/europe.js)
  const aiComp = ["UCL", "UEL", "UECL"].find((k) => !half.europe.comps[k].userId) || "UCL";
  const midC = half.europe.comps[aiComp];
  ok(midC.played > 0 && midC.played < midC.md, `mid-season: ${aiComp} league phase part-played (${midC.played}/${midC.md})`);

  console.log("== Golden Ball pool");
  const aw = A.computeSeasonAwards({ ...s, world: half });
  const gb = aw.goldenBall;
  ok(gb.length === 3, "three Golden Ball contenders (the podium) mid-season");
  ok(gb.some((e) => e.league && !["Premier League", "English First Division"].includes(e.league)), `pool spans other leagues: ${gb.map((e) => `${e.name} (${e.league})`).join(", ")}`);
  let s2 = await worldCareer("ENG2", "");
  const gb2 = A.computeSeasonAwards({ ...s2, world: W.advanceWorld(s2.world, 30, 46) }).goldenBall;
  // Only European top flights are in the pool: the manager's Championship players are not
  const euroNames = new Set(A.GOLDEN_BALL_LEAGUES.flatMap((k) => [s2.world.meta?.[k]?.name, req("src/data/worldLeagues.js").TIER_BY_KEY[k]?.name]).filter(Boolean));
  ok(gb2.length === 3 && gb2.every((e) => euroNames.has(e.league)), `Championship save: Golden Ball podium from European leagues (${gb2.map((e) => e.league).join(", ")})`);
  ok(gb2.every((e) => e.teamId == null || !(s2.world.leagues.ENG2?.teams || []).includes(e.teamId)), "no Championship club on the Golden Ball podium");
  const partial = { ...s, world: { ...half, leagues: { ENG1: half.leagues.ENG1, ESP1: half.leagues.ESP1 } } };
  ok(A.computeSeasonAwards(partial).goldenBall.length > 0, "save missing some leagues still produces a Golden Ball list");
  ok(A.computeSeasonAwards({ ...s, world: null }).goldenBall !== undefined, "no world: falls back to the manager's league");

  console.log("== user play-off through the match flow");
  s = s2;
  s = { ...s, grading: { season: s.currentSeason, passedUp: true } };
  const len = WF.getSeasonLength(s);
  let guard = 0;
  // This checks the play-offs, not job security: keep the board happy so a bad
  // run can't get the manager sacked before the season ends (it did now and then)
  const calm = (x) => ({ ...x, managerTrust: Math.max(x.managerTrust ?? 65, 75) });
  while (s.currentWeek < len && guard++ < 80) s = playWeek(calm(s)).s;
  // Put the club 4th going into the last round, with clear gaps either side
  const me = String(s.playerTeam);
  const order = [...s.league].sort((a, b) => b.points - a.points).map((e) => String(e.teamId)).filter((id) => id !== me);
  order.splice(3, 0, me);
  s = { ...s, league: s.league.map((e) => ({ ...e, points: 300 - order.indexOf(String(e.teamId)) * 10 })), grading: { season: s.currentSeason, passedUp: true } };
  let ended = false;
  guard = 0;
  while (!ended && guard++ < 6) {
    const r = playWeek(calm(s));
    s = r.s;
    ended = r.ended;
  }
  const po = s.playoff;
  ok(ended, "season ends after the play-offs");
  ok(po && po.season === s.currentSeason && po.semis.length === 2, "play-off created for the manager's club");
  const sfs = (po?.semis || []).map((id) => s.matches.find((m) => m.id === id));
  ok(sfs.every((m) => m?.played && m.isPlayoff), "both semi-finals played");
  ok(sfs.some((m) => String(m.homeTeam) === me || String(m.awayTeam) === me), "manager's club played a semi-final");
  const fm = s.matches.find((m) => m.id === po?.final);
  ok(fm?.played && po.winner != null, `final played — winner ${s.teams.find((t) => t.id === po?.winner)?.name}`);
  ok(s.mailbox.some((m) => /play-off/i.test(m.subject)), "play-off mail sent");
  const ptbl = W.userLeagueRows(s).map((r) => String(r.id));
  ok(ptbl.indexOf(me) === 3, "league table untouched by play-off matches");
  const p2 = W.planRollover(s);
  const up2 = p2.moves.find((m) => m.from === "ENG2" && m.dir === "up").ids.map(String);
  ok(up2.length === 3 && up2[0] === ptbl[0] && up2[1] === ptbl[1] && up2[2] === String(po.winner), "rollover promotes top 2 + the play-off winner");
  ok((p2.userMove === "promoted") === (String(po.winner) === me), `user move matches the play-off result (${p2.userMove || "stays"})`);
  const view = W.leaguePlayoff(s, "ENG2");
  ok(view?.status === "done" && view.semis.every((t) => t.played) && view.final?.played, "play-off bracket reads the played matches");
  s = await nextSeason(s);
  ok(s.currentSeason === 2 && s.matches.every((m) => !m.isPlayoff), "next season starts cleanly");

  console.log("== grading gate keeps a failed club out of the play-offs");
  const failState = { ...s2, grading: { season: s2.currentSeason, passedUp: false } };
  const rows = W.userLeagueRows(failState);
  const meIdx = rows.findIndex((r) => String(r.id) === String(failState.playerTeam));
  const places = W.promotionPlaces(rows, W.gradingFailedClub(failState, "ENG2"));
  ok(meIdx >= 0 && !places.auto.includes(String(failState.playerTeam)) && !places.seeds.includes(String(failState.playerTeam)), "failed inspection: not promoted automatically or via play-offs");

  console.log(fails ? `\n${fails} FAILURE(S)` : "\nALL PLAY-OFF / COMPETITION CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error("EXCEPTION", e);
  process.exit(2);
});
