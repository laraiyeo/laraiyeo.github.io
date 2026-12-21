// Round 22 (from the League One → Premier League wonderkid playthrough):
//  • Development: room to grow (potential) and minutes on the pitch speed up
//    a young player's yearly growth; weekly training gains a little from
//    headroom too; tactical and recovery weeks still develop (more slowly)
//  • Custom Team squad: a wage limit (the league's richest club's bill) —
//    shown, enforced on adding and confirming, respected by auto-fill
//  • Board objectives: no "Avoid relegation" in a bottom division; a
//    promotion ask fails once the ground has failed its inspection
//  • Building work: a finished job whose completion payment can't be made is
//    handed over with the bill on account (a loan line), not left half-closed
//   node _tests/round22.js
const h = require("./h");
const { req, q } = h;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const seeded = (seed) => {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
};

(async () => {
  const AG = req("src/utils/aging.js");
  const TR = req("src/utils/training.js");
  const CS = req("src/utils/customSquad.js");
  const WF = req("src/utils/weekFlow.js");
  const OBJ = req("src/utils/objectives.js");
  const CON = req("src/utils/construction.js");
  const FIN = req("src/utils/finance.js");
  const W = req("src/utils/world.js");
  const D = req("src/data/worldLeagues.js");

  // ── Development ────────────────────────────────────────────────────────────
  console.log("== development: potential and minutes");
  ok(AG.potentialGrowth(18, 39, 1) > AG.potentialGrowth(18, 5, 1) * 5, "more headroom, faster growth (60/99 vs 60/65)");
  ok(AG.potentialGrowth(18, 39, 1) > AG.potentialGrowth(18, 39, 0) * 2.5, "a starter gains well over twice a reserve who never plays");
  ok(AG.potentialGrowth(25, 30, 1) === 0 && AG.potentialGrowth(24, 30, 1) > 0, "the bonus ends at 24 (the age curve's flat peak takes over)");
  ok(AG.playShareOf({ statistics: { 3: { minutesPlayed: 900 } } }, 3, 20) === 0.5 && AG.playShareOf({}, 3, 0) === null, "share of minutes = minutes / (90 × club games)");

  const yearMean = (pot, share, n = 600) => {
    const rng = seeded(11);
    return avg(Array.from({ length: n }, () => AG.agePlayerOneYear({ id: "k", age: 18, overall: 60, potential: pot, value: 2e6, wage: 1e3 }, { year: 2026, rng, playShare: share }).yearDelta.ovr));
  };
  const wk = yearMean(99, 1), slow = yearMean(65, 1), bench = yearMean(99, 0);
  console.log(`  mean yearly change at 18 (60 OVR): 99 pot starter ${wk.toFixed(2)}, 99 pot unused ${bench.toFixed(2)}, 65 pot starter ${slow.toFixed(2)}`);
  ok(wk > slow + 1.5 && wk > bench + 1, "a 60/99 starter outgrows a 60/65 one and a 60/99 who doesn't play");

  // ageWorld counts the club's games: a starter and an unused reserve with the same profile
  {
    const kid = (id, mins) => ({ id, name: id, age: 18, overall: 60, potential: 95, value: 1e6, wage: 1e3, statistics: { 1: { minutesPlayed: mins } } });
    const matches = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, homeTeam: "A", awayTeam: "B", played: true, season: 1 }));
    let a = 0, b = 0;
    const rngW = seeded(99);
    for (let i = 0; i < 300; i++) {
      const out = AG.ageWorld({ currentSeason: 1, matches, teams: [{ id: "A", players: [kid("starter", 1800), kid("unused", 0)] }] }, { year: 2026, rng: rngW });
      a += out.teams[0].players[0].overall - 60;
      b += out.teams[0].players[1].overall - 60;
    }
    ok(a > b * 1.2, `the yearly aging reads the minutes (starter +${(a / 300).toFixed(2)}, unused +${(b / 300).toFixed(2)} a year)`);
  }

  console.log("== development: weekly training");
  ok(TR.focusGrowthShare("balanced") === 1 && TR.focusGrowthShare("tactical") === 0.5 && TR.focusGrowthShare("recovery") > 0.25 && TR.focusGrowthShare("recovery") < 0.5, "tactical weeks develop at half pace, recovery weeks at a third");
  ok(TR.headroomMult(60, 99) > 1.15 && TR.headroomMult(80, 80) === 0.7, "room to grow speeds the weekly gains (×1.2 for 60/99, ×0.7 at the ceiling)");
  const gains = (focus, weeks = 400) => {
    const rng = seeded(5);
    let team = { id: "me", players: [{ id: "p", name: "P", age: 18, overall: 60, potential: 99, pace: 60, shooting: 60, passing: 60, dribbling: 60, defending: 40, physical: 60, fitness: 100, fatigue: 0 }] };
    let up = 0;
    for (let w = 0; w < weeks; w++) {
      const r = TR.applyWeeklyTraining([team], { playerTeamId: "me", training: { focus, intensity: "normal" }, rng });
      team = r.teams[0];
      if (team.players[0].trainingDelta) up++;
      // keep the headroom fixed; a training knock heals (the match weeks do that in the game)
      team = { ...team, players: team.players.map((p) => ({ ...p, overall: 60, injured: 0 })) };
    }
    return up;
  };
  const gBal = gains("balanced"), gRec = gains("recovery"), gTac = gains("tactical");
  console.log(`  attribute gains in 400 weeks: balanced ${gBal}, tactical ${gTac}, recovery ${gRec}`);
  ok(gRec > 0 && gRec < gBal * 0.55 && gTac > gRec && gTac < gBal, "recovery and tactical weeks still develop, more slowly than a skills focus");

  // A 60/99 18-year-old over six seasons: regular starter on normal training vs unused on recovery weeks
  ok(TR.eliteMult(75) === 1 && Math.abs(TR.eliteMult(90) - 0.5) < 1e-9 && TR.eliteMult(99) === 0.3, "the last points come hardest (×1 to 80, ×0.5 at 90, ×0.3 from 94)");
  const career6 = (share, focus, years = 6) => {
    const rng = seeded(21);
    let p = { id: "wk", name: "WK", age: 18, overall: 60, potential: 99, pace: 70, shooting: 58, passing: 55, dribbling: 62, defending: 30, physical: 55, value: 2e6, wage: 1e3, fitness: 100, fatigue: 0 };
    for (let y = 0; y < years; y++) {
      for (let w = 0; w < 46; w++) p = { ...TR.applyWeeklyTraining([{ id: "me", players: [p] }], { playerTeamId: "me", training: { focus, intensity: "normal" }, rng }).teams[0].players[0], injured: 0 };
      p = AG.agePlayerOneYear(p, { year: 2026 + y, rng, playShare: share });
    }
    return p;
  };
  const star = career6(0.9, "balanced"), shelf = career6(0.05, "recovery");
  console.log(`  60/99 at 18 → at 24: regular starter ${star.overall}, unused on recovery weeks ${shelf.overall}`);
  ok(star.overall >= 82 && star.overall <= 96, `a 60/99 who plays every week is a top player by 24 (${star.overall}), not yet at his ceiling`);
  const peak = career6(0.9, "balanced", 9);
  console.log(`  …at 27: ${peak.overall}`);
  ok(peak.overall - star.overall <= 7 && peak.overall <= 96, `after 24 the gains slow right down (${star.overall} → ${peak.overall} at 27)`);
  ok(shelf.overall < star.overall - 6, `one who never plays and only does recovery weeks falls well short (${shelf.overall})`);

  // ── Custom Team: wage limit ────────────────────────────────────────────────
  console.log("== custom team squad: wage limit");
  const all = await q("SELECT team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count FROM teams");
  const rows3 = W.resolveTierRows(D.TIER_BY_KEY.ENG3, all);
  const ids3 = rows3.filter((r) => !r.generated).map((r) => r.team_id);
  const pl3 = await q(`SELECT * FROM players WHERE team_id IN (${ids3.join(",")})`);
  const money = CS.leagueBudget(rows3, pl3);
  const bills = new Map();
  pl3.forEach((p) => bills.set(String(p.team_id), (bills.get(String(p.team_id)) || 0) + (p.wage_eur || 0)));
  const richest = Math.max(...bills.values());
  ok(money.wageBudget >= richest && money.wageBudget < richest + 1000, `League One's wage limit is its richest club's bill (${money.wageBudget}/wk)`);
  const cheap = (n, wage) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, position: ["GK", "DEF", "MID", "FWD"][i % 4], overall: 65, wage, squadPrice: 100000 }));
  const okSquad = cheap(18, Math.floor(money.wageBudget / 20));
  ok(CS.squadSummary(okSquad, money.budget, money.wageBudget).canConfirm, "a squad inside the limit can be confirmed");
  const rich = [...okSquad, { id: "star", position: "FWD", overall: 73, wage: money.wageBudget, squadPrice: 1.5e6 }];
  const sum = CS.squadSummary(rich, money.budget, money.wageBudget);
  ok(!sum.canConfirm && sum.problems.some((x) => /wage/i.test(x)) && sum.wagesLeft < 0, "over the wage limit: confirm is blocked, with the reason");
  ok(CS.cannotAdd(okSquad, money.budget, 1.5e6, money.wageBudget, money.wageBudget) === "Wage bill too high" && CS.cannotAdd(okSquad, money.budget, 1.5e6, 1000, money.wageBudget) === null, "adding a player who breaks the wage limit is refused; a modest earner is fine");
  ok(!CS.squadSummary(rich, money.budget).problems.some((x) => /wage/i.test(x)), "no limit given (old callers): wages aren't checked");
  // Auto-fill from the world: inside both budgets
  const worldRows = await q("SELECT * FROM players WHERE team_id IS NOT NULL AND overall BETWEEN 60 AND 80 ORDER BY player_id LIMIT 6000");
  // (squadPool.poolItem's shape: squadPool.js itself needs the app's database module)
  const poolItem = (r) => ({ id: String(r.player_id), name: r.short_name, position: r.position || "MID", role: String(r.original_positions || r.position || "").split(",")[0].trim(), age: r.age, overall: r.overall, value: r.value_eur, price: CS.squadPrice({ value: Number(r.value_eur) || 100000 }), wage: Number(r.wage_eur) || 5000, teamName: r.team_name, row: r });
  const pool = worldRows.map(poolItem);
  const srcPool = require("fs").readFileSync(require("path").join(__dirname, "..", "src/screens/customTeam/squadPool.js"), "utf8");
  ok(/wage: Number\(row\.wage_eur\) \|\| 5000/.test(srcPool), "the builder's pool items carry the player's wage");
  const filled = CS.autoFill(pool, [], money.budget, 20, (it) => ({ ...it, squadPrice: it.price, wage: it.wage }), { targetOvr: 66, wageBudget: money.wageBudget });
  const filledSum = CS.squadSummary(filled, money.budget, money.wageBudget);
  console.log(`  auto-fill: ${filled.length} players, ${(filledSum.spent / 1e6).toFixed(1)}M of ${(money.budget / 1e6).toFixed(1)}M, wages ${filledSum.wages}/wk of ${money.wageBudget}/wk`);
  ok(filled.length >= CS.SQUAD_MIN && filledSum.wages <= money.wageBudget && filledSum.left >= 0, "auto-fill stays inside the transfer budget and the wage limit");
  const unbounded = CS.squadSummary(CS.autoFill(pool, [], money.budget, 20, (it) => ({ ...it, squadPrice: it.price, wage: it.wage }), { targetOvr: 66 }), money.budget);
  ok(unbounded.wages >= filledSum.wages, `(without the limit the same fill pays ${unbounded.wages}/wk)`);

  // ── Board objectives ───────────────────────────────────────────────────────
  console.log("== board objectives");
  const strongest = [...rows3].sort((a, b) => (b.avg_overall || 0) - (a.avg_overall || 0))[0];
  const weakest = [...rows3].sort((a, b) => (a.avg_overall || 0) - (b.avg_overall || 0))[0];
  const low = await h.worldCareer("ENG3", weakest.display_name || weakest.team_name, true);
  const lb = WF.getBoardObjective(low);
  ok(!/relegation/i.test(lb.label), `League One has no drop: a weak club isn't asked to avoid relegation (${lb.label})`);
  const lowEng1 = await h.worldCareer("ENG1", "Burnley", true);
  const eb = WF.getBoardObjective(lowEng1);
  ok(eb.rank < 15 || /relegation/i.test(eb.label), `the Premier League still has "Avoid relegation" for its weakest (${eb.label}, rank ${eb.rank})`);

  const top = await h.worldCareer("ENG3", strongest.display_name || strongest.team_name, true);
  const tb = WF.getBoardObjective(top);
  ok(tb.promotion && tb.target <= 6, `a strong League One club is asked for promotion (${tb.label})`);
  const objs = OBJ.generateSeasonObjectives(top);
  const main = objs.list.find((o) => o.main);
  ok(main.promotion === true, "the season's main objective knows it's a promotion target");
  const failedGround = { ...top, grading: { season: top.currentSeason, passedUp: false, passedStay: true, upName: "Championship", failed: ["Capacity"] } };
  const ev = OBJ.evaluateObjective(failedGround, main);
  ok(!ev.achieved && ev.failed && /failed the inspection for Championship/.test(ev.display), `ground failed → the promotion objective fails ("${ev.display}")`);
  ok(WF.getBoardObjective(failedGround).status === "failing" && WF.getBoardObjective(failedGround).groundBlocked, "…and the board doesn't count the season as on track");
  const passedGround = { ...top, grading: { season: top.currentSeason, passedUp: true, passedStay: true, upName: "Championship", failed: [] } };
  ok(!OBJ.evaluateObjective(passedGround, main).groundBlocked, "ground passed → judged on the table as before");
  ok(OBJ.evaluateObjective(failedGround, { ...main, promotion: undefined, label: "Win automatic promotion (2nd or better)" }).groundBlocked, "an objective from an older save (no flag) is recognised by its label");

  // ── Building work: completion payment on account ──────────────────────────
  console.log("== building work: the last payment on account");
  const pay = (s, amount, type, description) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: t.budget + amount } : t)), finances: [{ type, description, amount }, ...(s.finances || [])] });
  const job = { kind: "stand", label: "East Stand works", target: { standKey: "east", draft: {} }, cost: 5e6, weeks: 4 };
  let st = { playerTeam: "me", currentSeason: 1, currentWeek: 1, teams: [{ id: "me", budget: 3.2e6 }], contracts: [], loans: [] };
  const started = CON.startContract(st, job, "premium", pay);
  st = started.state;
  const price = started.contract.price;
  const events = [];
  for (let w = 0; w < 20; w++) {
    // money for the frame payment, none for the completion one
    if (w === 1) st = { ...st, teams: [{ id: "me", budget: price * 0.45 }] };
    const r = CON.tickContracts({ ...st, currentWeek: 2 + w }, pay, () => 0);
    st = r.state;
    events.push(...r.events);
    if (r.events.some((e) => e.type === "done")) break;
  }
  const c = st.contracts.find((x) => x.id === started.contract.id);
  const onAcc = events.find((e) => e.type === "onAccount");
  ok(c?.status === "done" && events.some((e) => e.type === "done"), "the finished job is handed over (done), not halted");
  ok(!events.some((e) => e.type === "stalled" || e.type === "halted"), "no stoppage over the last invoice");
  const loan = (st.loans || []).find((l) => l.product === "builderCredit");
  ok(onAcc && loan && loan.principal === Math.round(price * 0.4) && loan.total > loan.principal && loan.weeksLeft === CON.ON_ACCOUNT_WEEKS, `the completion payment went on account (${loan?.name}: ${loan?.weekly}/wk for ${loan?.weeksLeft} weeks)`);
  ok(FIN.debt(st) >= loan.total, "it counts as club debt (the bank sees it)");
  const paid = FIN.payLoans(st, pay);
  ok(paid.total === loan.weekly && paid.state.loans[0].weeksLeft === CON.ON_ACCOUNT_WEEKS - 1, "repaid weekly with the loan repayments");
  // An older save: a finished job left halted over its completion payment
  const halted = { ...c, status: "halted", paid: [true, true, false], progress: 1, onAccount: undefined, id: "job_old" };
  const r2 = CON.tickContracts({ ...st, loans: [], contracts: [halted] }, pay, () => 0);
  ok(r2.state.contracts[0].status === "done" && r2.events.some((e) => e.type === "done") && r2.state.loans.length === 1, "an old save's finished-but-halted job opens, its bill on account");
  // Mid-build stoppages are unchanged
  let st3 = { playerTeam: "me", currentSeason: 1, currentWeek: 1, teams: [{ id: "me", budget: 2e6 }], contracts: [], loans: [] };
  st3 = CON.startContract(st3, { ...job, cost: 5e6 }, "fair", pay).state;
  st3 = { ...st3, teams: [{ id: "me", budget: 0 }] };
  const ev3 = [];
  for (let w = 0; w < 12; w++) { const r = CON.tickContracts(st3, pay, () => 0); st3 = r.state; ev3.push(...r.events); }
  ok(ev3.some((e) => e.type === "halted") && !ev3.some((e) => e.type === "onAccount"), "a job stuck at the frame payment still stops and the crew still leaves");

  // The club tick mails the manager about it
  const srcMail = require("fs").readFileSync(require("path").join(__dirname, "..", "src/utils/clubReducer.js"), "utf8");
  ok(/ev\.type === "onAccount"/.test(srcMail) && /final payment on account/.test(srcMail), "the weekly club tick sends a mail when a bill goes on account");

  // ── Loans: the only goalkeeper stays ───────────────────────────────────────
  console.log("== loans: never the last goalkeeper");
  const LO = req("src/utils/loans.js");
  const gk = (id, extra = {}) => ({ id, name: id, position: "GK", age: 20, overall: 60, value: 5e5, wage: 1000, ...extra });
  const outf = { id: "m1", name: "m1", position: "MID", age: 20, overall: 60, value: 5e5, wage: 1000 };
  const loanState = (players) => ({ playerTeam: "me", currentSeason: 1, currentWeek: 10, loanedPlayers: [], teams: [{ id: "me", name: "Me", players }, { id: "x", name: "X", players: [] }] });
  const one = loanState([gk("g1"), outf]);
  ok(LO.isLastKeeper(one, one.teams[0].players[0]) && !LO.canListForLoan(one, one.teams[0].players[0]).ok && /only goalkeeper/.test(LO.canListForLoan(one, one.teams[0].players[0]).reason), "the only goalkeeper can't be listed for loan, with the reason");
  const two = loanState([gk("g1"), gk("g2"), outf]);
  ok(!LO.isLastKeeper(two, two.teams[0].players[0]) && LO.canListForLoan(two, two.teams[0].players[0]).ok, "with a second keeper he can go");
  const away = loanState([gk("g1"), gk("g2", { loanedOut: true }), outf]);
  ok(LO.isLastKeeper(away, away.teams[0].players[0]), "a keeper already out on loan doesn't count");
  ok(!LO.isLastKeeper(one, outf), "outfielders are unaffected");

  console.log(fails ? `\n${fails} round 22 check(s) FAILED` : "\nall round 22 checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
