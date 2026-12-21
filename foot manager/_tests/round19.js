// Round 19 (issues_additions.txt):
//  • Board confidence judged on the matchup: both squads' available players,
//    the venue, the score and recent form
//  • Sacked: the Job Centre opens from Continue (not on its own); every club's
//    board has its own limits, told by mail on arrival and every season
//  • A new job: the old club's players in the transfer market and in
//    tournament squads ("Former clubs")
//  • A new job: the club's facilities, staff and sponsors already in place
//  • Head to Head → Opponents: filter by club (current club first) or all
//  • Golden Ball: points by competition, rating above 6.5 and honours
//   node _tests/round19.js
const fs = require("fs");
const path = require("path");
const Module = require("module");
const h = require("./h");

const SQL = h.req("src/utils/tournamentSql.js");
const dbStub = {
  getAllTeams: () => h.q(`SELECT * FROM teams ORDER BY avg_overall DESC`),
  getPlayersForTeams: (ids) => (ids.length ? h.q(`SELECT * FROM players WHERE team_id IN (${ids.map(Number).join(",")}) ORDER BY overall DESC`) : []),
  getPlayersByNationalities: (n, k) => {
    const sql = SQL.nationalityPlayersSql(n, k);
    return sql ? h.q(sql) : [];
  },
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/(^|[\\/])database$/.test(request)) return dbStub;
  if (/^expo-/.test(request)) return {};
  return origLoad.call(this, request, ...rest);
};

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const keep = (s) => ({ ...s, managerTrust: 100 });

(async () => {
  const gs = h.req("src/utils/gameState.js");
  const JS = h.req("src/utils/jobSecurity.js");
  const A = h.req("src/utils/awards.js");
  const TF = h.req("src/utils/tournamentFlow.js");
  const HH = h.req("src/utils/headToHead.js");
  const WS = h.req("src/utils/worldSim.js");
  const WP = h.req("src/utils/worldPlayers.js");

  let s = await h.worldCareer("ENG1", "Arsenal");
  WS.setWorldPool(await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL"));
  WP.setWorldContext(s);

  // ── 1. Board confidence ───────────────────────────────────────────────────
  console.log("== board confidence");
  const byStr = s.teams.map((t) => ({ id: t.id, x: gs.availableStrength(t) })).sort((a, b) => a.x - b.x);
  const weak = byStr[0].id;
  const strong = byStr[byStr.length - 1].id;
  const m = (hm, aw, hs, as, extra = {}) => ({ id: "t1", homeTeam: hm, awayTeam: aw, homeScore: hs, awayScore: as, played: true, ...extra });
  const T = (me, match, st = s) => gs.calculateTrustChange(me, match, st.teams, st);
  const lose01 = T(weak, m(strong, weak, 1, 0));
  ok(lose01 <= -1 && lose01 >= -2, `the weakest squad losing 0-1 at the strongest: a small dent (${lose01})`);
  ok(T(weak, m(strong, weak, 1, 1)) >= 3, `drawing there: confidence up (${T(weak, m(strong, weak, 1, 1))})`);
  ok(T(weak, m(strong, weak, 0, 1)) >= 10, `winning there: up a lot (${T(weak, m(strong, weak, 0, 1))})`);
  ok(T(weak, m(strong, weak, 5, 0)) < lose01, "a heavy defeat costs more than a narrow one");
  ok(T(strong, m(strong, weak, 0, 1)) <= -8, `the strongest losing at home to the weakest: a big drop (${T(strong, m(strong, weak, 0, 1))})`);
  ok(T(strong, m(strong, weak, 1, 1)) < 0 && T(strong, m(strong, weak, 1, 0)) >= 1 && T(strong, m(strong, weak, 4, 0)) > T(strong, m(strong, weak, 1, 0)), "the favourite: a draw costs, a win gains a little, a big win more");
  ok(T(weak, m(strong, weak, 0, 0, { isFriendly: true })) === 0, "friendlies don't count");
  // The players available today: the strong side without its best XI is beatable
  const best = (t) => new Set([...t.players].sort((a, b) => (b.overall || 0) - (a.overall || 0)).slice(0, 11).map((p) => p.id));
  const crocked = { ...s, teams: s.teams.map((t) => { if (t.id !== strong) return t; const b = best(t); return { ...t, players: t.players.map((p) => (b.has(p.id) ? { ...p, injured: 3 } : p)) }; }) };
  ok(gs.availableStrength(crocked.teams.find((t) => t.id === strong)) < gs.availableStrength(s.teams.find((t) => t.id === strong)), "injured players don't count towards a squad's strength");
  ok(T(weak, m(strong, weak, 0, 1), crocked) < T(weak, m(strong, weak, 0, 1)), `beating a weakened giant earns less (${T(weak, m(strong, weak, 0, 1), crocked)} v ${T(weak, m(strong, weak, 0, 1))}; strength ${gs.availableStrength(crocked.teams.find((t) => t.id === strong)).toFixed(1)} v ${gs.availableStrength(s.teams.find((t) => t.id === strong)).toFixed(1)})`);
  // Recent form: on a bad run a defeat hurts more
  const run = (res) => ({
    ...s,
    matches: [
      ...s.matches,
      ...[1, 2, 3, 4, 5].map((i) => ({ id: `f${i}`, homeTeam: weak, awayTeam: byStr[5].id, homeScore: res, awayScore: 1, played: true, week: i, season: s.currentSeason })),
    ],
  });
  ok(T(weak, m(byStr[8].id, weak, 2, 0), run(0)) < T(weak, m(byStr[8].id, weak, 2, 0), run(3)), "a defeat on a losing run costs more than one on a winning run");
  ok(/calculateTrustChange\(state\.playerTeam, finalMatch, state\.teams, state\)/.test(src("src/engine/matchdayFinalizer.js")), "the matchday passes the whole state (form, guests)");

  // ── 2. Board patience and the Job Centre ──────────────────────────────────
  console.log("== board patience");
  const P = s.teams.map((t) => JS.boardPatience(s, t.id));
  const pOf = (id) => P.find((p) => p.teamId === String(id));
  ok(new Set(P.map((p) => p.review)).size >= 4 && new Set(P.map((p) => p.sackAt)).size >= 3, "boards differ: review and dismissal limits vary by club");
  ok(pOf(strong).review > pOf(weak).review, `the strongest squad's board is less patient (${pOf(strong).review}% vs ${pOf(weak).review}%)`);
  ok(P.every((p) => p.sackAt < p.ultimatum && p.ultimatum < p.review && p.review >= 30 && p.review <= 58), "limits in order: dismissal < ultimatum < review");
  ok(JSON.stringify(JS.boardPatience(s, strong)) === JSON.stringify(pOf(strong)), "a club's board is always the same");
  ok(s.board?.teamId === String(s.playerTeam) && s.mailbox.some((m) => m.data?.kind === "boardPatience"), "a new career: the board's limits by mail");
  ok(JS.ensureBoardPatience(s) === s, "once per club and season");
  const myP = JS.patienceOf(s);
  ok(!!JS.checkJobSecurity({ ...s, currentWeek: 12, managerTrust: myP.review - 1 }).jobReview && !JS.checkJobSecurity({ ...s, currentWeek: 12, managerTrust: myP.review }).jobReview, `review below this club's ${myP.review}%`);
  if (myP.sackAt > 0) ok(!!JS.checkJobSecurity({ ...s, currentWeek: 12, managerTrust: myP.sackAt }).sacked, `dismissed at this club's ${myP.sackAt}%`);
  const after = h.playWeek(keep(s)).s;
  ok(after.mailbox.filter((x) => x.data?.kind === "boardPatience").length === 1, "no repeat mail during the season");
  const objectives = src("src/screens/ObjectivesScreen.js");
  ok(/patienceOf/.test(objectives) && /board-patience/.test(objectives), "Objectives shows the club's limits");
  const modal = src("src/components/SackedModal.js");
  ok(/onOpenJobCentre/.test(modal) && /!open/.test(modal) && /job-later/.test(modal), "the Job Centre waits to be opened and can be put off");
  ok(/openJobCentre\(\)/.test(src("src/components/FMTabBar.js")) && /openJobCentre\(\)/.test(src("src/screens/MatchScreen.js")), "Continue opens it");
  const WF = h.req("src/utils/weekFlow.js");
  const sk = JS.checkJobSecurity({ ...s, currentWeek: 12, managerTrust: 0 });
  ok(WF.getContinueAction(sk).type === "sacked", "sacked: the career can't go on until a club is chosen");

  // ── 4. The new club is already set up ─────────────────────────────────────
  console.log("== a new club");
  let played = s;
  for (let i = 0; i < 5; i++) played = h.playWeek(keep(played)).s;
  const sk6 = JS.checkJobSecurity({ ...played, managerTrust: 0 });
  const off = sk6.sacked.offers.filter((o) => !o.foreign);
  const big = off.sort((a, b) => b.strength - a.strength)[0];
  const j = gs.gameReducer(sk6, { type: gs.gameActions.TAKE_JOB, payload: { teamId: big.teamId } });
  const fac = Object.values(j.facilities).map((f) => f.level);
  ok(fac.reduce((a, b) => a + b, 0) / fac.length >= 3, `a Premier League club's facilities are built up (avg Lv ${(fac.reduce((a, b) => a + b, 0) / fac.length).toFixed(1)})`);
  ok(Object.keys(j.staff).length > 6, `a fuller backroom (${Object.keys(j.staff).length} staff)`);
  ok((j.sponsors || []).length >= 2 && j.sponsors.every((d) => d.inherited && d.slot && d.seasonsLeft >= 1), `sponsors already signed (${j.sponsors.length})`);
  ok(j.mailbox.some((x) => /^What you inherit at/.test(x.subject)) && j.mailbox[0].data?.kind === "boardPatience", "hand-over mail, then the new board's limits");
  ok(j.board?.teamId === String(big.teamId), "the new board's limits");
  const CR = h.req("src/utils/clubReducer.js");
  ok(CR.clubStature(90, 1) > CR.clubStature(70, 1) && CR.clubStature(70, 1) > CR.clubStature(70, 3), "stature: reputation and division");
  const small = CR.establishedFacilities({ id: "x" }, 50, 4);
  ok(Object.values(small).every((f) => f.level <= 3), "a small lower-division club: modest facilities");

  // ── 3. The old club's players ─────────────────────────────────────────────
  console.log("== the old club's players");
  const market = src("src/screens/TransferScreen.js");
  ok(/\[state\.currentSeason, realNames, state\.playerTeam\b/.test(market), "the market is rebuilt on a change of job (the old club's players back in it)");
  ok(/liveOnly/.test(market), "players the database doesn't have (academy, regens) are in it too");
  const old = sk6.teams.find((t) => String(t.id) === String(sk6.playerTeam));
  const nation = old.players[0].nationality;
  const Tn = { id: "X", kind: "nations", entrants: [{ id: "N", nation, rating: 80 }], userId: "N" };
  const rows = await h.q(`SELECT * FROM players WHERE nationality = '${nation.replace(/'/g, "''")}'`);
  const pool = TF.poolFromRows({ ...j, tournament: Tn }, rows);
  const formerIds = new Set(old.players.filter((p) => p.nationality === nation).map((p) => String(p.id)));
  ok(pool.filter((it) => formerIds.has(String(it.id))).every((it) => it.former) && pool.some((it) => it.former), `tournament pool: the old club's ${nation} players flagged "former"`);
  ok(pool.filter((it) => it.former).every((it) => formerIds.has(String(it.id)) || it.club), "only former clubs' players are flagged");
  ok(/scope === "former"/.test(src("src/screens/customTeam/SquadBuilder.js")) && /Former clubs/.test(src("src/screens/customTeam/SquadBuilder.js")), 'the squad picker has a "Former clubs" filter');

  // ── 5. Head to head by club ───────────────────────────────────────────────
  console.log("== head to head");
  let k = j;
  for (let i = 0; i < 3; i++) k = h.playWeek(keep(k)).s;
  const all = HH.opponentRecords(k);
  const now = HH.opponentRecords(k, { club: k.playerTeam });
  const before = HH.opponentRecords(k, { club: old.id });
  const games = (rs) => rs.reduce((t, r) => t + r.p, 0);
  console.log(`(now ${games(now)}, before ${games(before)}, all ${games(all)})`);
  ok(games(now) > 0 && games(before) > 0 && games(now) + games(before) === games(all), "opponents split by club add up to the whole career");
  const h2h = src("src/screens/HeadToHeadScreen.js");
  ok(/oppScope/.test(h2h) && /h2h-opp-club-/.test(h2h) && /All clubs/.test(h2h), "the Opponents tab filters by club or all");
  ok(/list\.filter\(\(c\) => c\.current\), \.\.\.list\.filter\(\(c\) => !c\.current\)/.test(h2h), "the current club's button comes first");

  // ── 6. Golden Ball ────────────────────────────────────────────────────────
  console.log("== Golden Ball");
  const R = A.GOLDEN_BALL_RULES;
  ok(R.goal.L === 1 && R.assist.L === 0.7 && R.goal.C === 0.7 && R.assist.C === 0.4 && R.goal.E === 1.6 && R.assist.E === 1, "goals / assists by competition");
  ok(R.bonus.worldCup === 50 && R.bonus.europe.UCL === 35 && R.bonus.europe.UEL === 30 && R.bonus.europe.UECL === 25 && R.bonus.league === 25 && R.bonus.cup === 20, "trophy bonuses");
  ok(R.bonus.leagueTopScorer === 10 && R.bonus.leagueTopAssister === 10 && R.bonus.europeTopScorer === 15 && R.bonus.europeTopAssister === 12.5, "top scorer / assister bonuses");
  const row = { avg: 7.0, apps: 30, gl: { L: { g: 20, a: 5 }, C: { g: 2, a: 1 }, E: { g: 5, a: 3 } } };
  ok(Math.abs(A.goldenBallPoints(row) - (20 + 3.5 + 1.4 + 0.4 + 8 + 3 + 5)) < 1e-9, `PTS = goals/assists by competition + 10 × (avg − 6.5) (${A.goldenBallPoints(row).toFixed(2)})`);
  ok(A.goldenBallPoints({ ...row, avg: 6.2 }) === A.goldenBallPoints(row) - 5, "no rating points below 6.5");
  // Honours on a hand-made pool
  const club = (id) => ({ id, name: id });
  const pr = (id, team, lk, L, E, euKey, nat = "England") => ({ p: { id, name: id, nationality: nat }, team: club(team), lk, apps: 30, avg: 7, gl: { L, C: { g: 0, a: 0 }, E }, euKey });
  const fakePool = [pr("a", "c1", "L1", { g: 25, a: 3 }, { g: 8, a: 1 }, "UCL"), pr("b", "c2", "L1", { g: 10, a: 12 }, { g: 2, a: 6 }, "UCL", "Spain"), pr("c", "c3", "L2", { g: 15, a: 4 }, { g: 0, a: 0 }, null), pr("d", "c5", "L3", { g: 30, a: 9 }, { g: 0, a: 0 }, null)];
  const fakeState = {
    currentSeason: 3,
    teams: [],
    matches: [],
    league: [],
    world: {
      userLeague: "L9",
      leagues: {
        L1: { teams: ["c1", "c2"], played: 2, table: { c1: { p: 2, pts: 6, gf: 4, ga: 0 }, c2: { p: 2, pts: 0, gf: 0, ga: 4 } } },
        L2: { teams: ["c3", "c4"], played: 2, table: { c3: { p: 2, pts: 4, gf: 3, ga: 1 }, c4: { p: 2, pts: 1, gf: 1, ga: 3 } } },
        L3: { teams: ["c5", "c6"], played: 1, table: { c5: { p: 1, pts: 3, gf: 2, ga: 0 }, c6: { p: 1, pts: 0, gf: 0, ga: 2 } } }, // still going
      },
      teams: { c1: { name: "c1" }, c2: { name: "c2" }, c3: { name: "c3" }, c4: { name: "c4" }, c5: { name: "c5" }, c6: { name: "c6" } },
      meta: {},
      europe: { season: 3, comps: { UCL: { winner: "c2" } } },
      cups: { season: 3, list: { X: { winner: "c3" } } },
    },
    tournamentHistory: [{ id: "wc27", key: "WC", year: 2025 + 2, name: "World Cup", winner: { name: "England", nation: "England" } }],
    // (round 20: only the winning squad — "c" is English but wasn't picked)
    tournamentHonours: { a: [{ tid: "wc27", award: "t_WC_winner" }], c: [{ tid: "wc27", award: "t_WC_runnerUp" }] },
  };
  const hon = A.withGoldenBallHonours(fakeState, fakePool);
  const H = (id) => hon.find((r) => r.p.id === id);
  const has = (id, re) => H(id).honours.some((x) => re.test(x.label));
  ok(has("a", /World Cup/) && !has("c", /World Cup/) && !has("b", /World Cup/), "World Cup winners' squad +50 (the summer before the season), not everyone of that nation");
  ok(has("b", /Champions League winner|Champions Cup winner/) && H("b").honours.find((x) => /winner/.test(x.label) && !/World/.test(x.label)).pts === 35, "Champions Cup winner +35");
  ok(has("a", /League champion/) && !has("b", /League champion/), "league title +25 (decided leagues only)");
  ok(has("c", /Domestic cup winner/), "domestic cup winner +20");
  ok(has("a", /League top scorer/) && has("b", /League top assister/) && has("c", /League top scorer/), "league top scorer / assister, per league");
  ok(!has("d", /top scorer|top assister|League champion/), "no top scorer / title bonus while the league is still going");
  ok(has("a", /top scorer/) && H("a").honours.some((x) => /Champions.*top scorer/.test(x.label) && x.pts === 15) && H("b").honours.some((x) => /Champions.*top assister/.test(x.label) && x.pts === 12.5), "European top scorer +15, top assister +12.5");
  ok(Math.abs(A.goldenBallPoints(H("a")) - (A.goldenBallPlayPoints(H("a")) + H("a").bonus)) < 1e-9, "honours add to PTS");
  // The live race on a real career
  let w = s;
  for (let i = 0; i < 8; i++) w = h.playWeek(keep(w)).s;
  const aw = A.computeSeasonAwards(w);
  ok(aw.goldenBall.length === 3 && aw.goldenBall.every((e) => typeof e.value === "number" && e.value > 0), "the race ranks by the new PTS");
  ok(aw.goldenBall.some((e) => e.split && (e.split.L.g + e.split.C.g + e.split.E.g) > 0), "entries carry their goals by competition");
  ok(aw.goldenBall[0].value >= aw.goldenBall[1].value, "ordered by PTS");
  const scr = src("src/screens/AwardsScreen.js");
  ok(/R\.goal\.E/.test(scr) && /B\.worldCup/.test(scr) && /awards-gb-honours/.test(scr), "the Awards screen explains the points and lists a nominee's honours");

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
