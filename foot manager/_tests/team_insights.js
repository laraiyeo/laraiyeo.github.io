// Team Management insights (utils/teamInsights.js): squad overview ranks,
// depth chart, age profile, contracts, wages, morale, form and registration.
const h = require("./h");
const { req, career, playWeek } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

const P = (o) => ({ id: o.id || Math.random().toString(36).slice(2), name: o.name || "P", position: "MID", age: 25, overall: 70, value: 1e6, wage: 10000, contract: 2, morale: 70, fitness: 100, ...o });

(async () => {
  const T = req("src/utils/teamInsights.js");

  console.log("== squad overview ranks against the league");
  const strong = { id: "a", players: [P({ overall: 85, wage: 50000, value: 5e7, age: 24 }), P({ overall: 80, wage: 40000, value: 3e7, age: 26 })] };
  const weak = { id: "b", players: [P({ overall: 60, wage: 5000, value: 1e6, age: 31 }), P({ overall: 62, wage: 6000, value: 2e6, age: 29 })] };
  const mid = { id: "c", players: [P({ overall: 70, age: 22 }), P({ overall: 72, age: 23 })] };
  const o = T.squadOverview(mid, [strong, weak, mid]);
  ok(o.leagueSize === 3, "league size counts each club once (own team not doubled)");
  ok(o.rank.avgOvr === 2 && o.rank.top11 === 2, "middle club ranks 2nd of 3 on OVR");
  ok(o.rank.avgAge === 1, "age rank 1 = youngest squad");
  ok(o.rank.wageBill === 2 && T.squadOverview(strong, [strong, weak, mid]).rank.wageBill === 1, "wage bill ranked highest first");
  ok(o.avgOvr === 71 && o.top11 === 71, `averages computed (${o.avgOvr}/${o.top11})`);
  ok(T.squadOverview({ id: "x", players: [P({ loanedOut: true, overall: 99 }), P({ overall: 60 })] }, []).avgOvr === 60, "players away on loan (old saves) are left out");
  ok(T.squadOverview({ id: "x", players: [] }, []).count === 0, "empty squad does not crash");

  console.log("== depth chart");
  const squad = [
    P({ id: "gk1", position: "GK", originalPositions: "GK", overall: 80 }),
    P({ id: "cb1", position: "DEF", originalPositions: "CB", overall: 78 }),
    P({ id: "cb2", position: "DEF", originalPositions: "CB, LB", overall: 75, positionRatings: { CB: 75, LB: 71 } }),
    P({ id: "rb1", position: "DEF", originalPositions: "RB, RM", overall: 74, injured: 2 }),
    P({ id: "cm1", position: "MID", originalPositions: "CM, CDM", overall: 77 }),
    P({ id: "st1", position: "FWD", originalPositions: "ST", overall: 82 }),
    P({ id: "acad", position: "FWD", originalPositions: "FWD", overall: 60 }),
  ];
  const d = T.depthChart(squad);
  const slot = (k) => d.slots.find((s) => s.key === k);
  ok(slot("GK").players.length === 1 && slot("GK").status === "thin", "one keeper = thin");
  ok(slot("LB").players[0].player.id === "cb2" && slot("LB").players[0].natural === false && slot("LB").players[0].rating === 71, "secondary position covers with its position rating");
  ok(slot("CB").players.map((x) => x.player.id).join() === "cb1,cb2", "CB sorted best first");
  ok(slot("RW").players.some((x) => x.player.id === "rb1"), "RM counts as right-wing cover");
  ok(slot("RB").available === 0 && slot("RB").status === "thin", "only cover injured → thin");
  ok(slot("ST").players.some((x) => x.player.id === "acad"), "broad 'FWD' position (academy grads) maps to striker");
  ok(slot("AM").status === "gap" && d.gaps.includes("AM"), "nobody at AM → gap");
  ok(d.weakest === "LB" && T.depthChart([]).weakest === null, `weakest covered slot is LB at 71 (${d.weakest})`);
  ok(T.playerPositions({ position: "DEF" }).join() === "CB", "no listed positions → broad default");
  ok(T.slotForCode("CDM") === "DM" && T.slotForCode("XYZ") === null, "slotForCode");

  console.log("== age profile");
  const ap = T.ageProfile([P({ age: 18 }), P({ age: 20 }), P({ age: 25 }), P({ age: 33 }), P({ age: 35 })]);
  ok(ap.bands.find((b) => b.key === "u21").count === 2 && ap.bands.find((b) => b.key === "33").count === 2, "bands count players");
  ok(ap.phases.developing === 2 && ap.phases.peak === 1 && ap.phases.veteran === 2, "phases");
  ok(ap.bands.reduce((s, b) => s + b.count, 0) === 5, "every player lands in exactly one band");

  console.log("== contracts");
  const cps = [P({ id: "e1", contract: 1, overall: 90 }), P({ id: "e0", contract: 0, overall: 60 }), P({ id: "n", contract: 2 }), P({ id: "l", contract: 5 }), P({ id: "loan", contract: 1, isLoan: true })];
  const ct = T.contractTimeline(cps, 3);
  ok(ct.buckets[0].players.length === 2 && ct.buckets[0].endSeason === 3, "1 and 0 years left both expire this season");
  ok(ct.buckets[1].players[0].id === "n" && ct.buckets[1].endSeason === 4, "2 years → next season");
  ok(ct.buckets[3].players[0].id === "l", "4+ bucket");
  ok(!ct.buckets.some((b) => b.players.some((p) => p.id === "loan")), "borrowed players are not our contracts");
  ok(ct.expiringKey.some((p) => p.id === "e1"), "a best-XI player expiring is flagged");

  console.log("== wages");
  const ws = T.wageStructure([P({ wage: 100, overall: 60 }), P({ wage: 50, overall: 80 }), P({ wage: 30, overall: 75 }), P({ wage: 20, overall: 70 })], [weak, strong], "me");
  ok(ws.bill === 200 && ws.earners[0].wage === 100 && Math.abs(ws.earners[0].share - 0.5) < 1e-9, "bill and shares");
  ok(ws.medianWage === 40, `median wage (${ws.medianWage})`);
  ok(ws.overpaid.length === 1 && ws.overpaid[0].wage === 100, "top earner below median OVR flagged");
  ok(ws.leagueSize === 3 && ws.rank === 3, "wage bill ranked in league");

  console.log("== morale, form, registration");
  const mb = T.moraleBreakdown([P({ id: "u", morale: 20 }), P({ morale: 95 }), P({ morale: 50 })], { requests: ["u"] });
  ok(mb.buckets.reduce((s, b) => s + b.count, 0) === 3, "each player in one morale bucket");
  ok(mb.unhappy.length === 1 && mb.requests.length === 1, "unhappy and transfer requests");
  const rated = (id, rs) => P({ id, statistics: { 2: { matches: rs.map((r) => ({ statType: "match_rating", rating: r })) } } });
  const ff = T.formFitness([rated("hot", [8, 8.5, 9]), rated("cold", [5.5, 6]), rated("one", [7]), P({ id: "inj", injured: 3, fitness: 50 })], 2);
  ok(ff.inForm[0].player.id === "hot" && ff.outOfForm[0].player.id === "cold", "in / out of form");
  ok(ff.inForm.length === 1 && ff.outOfForm.length === 1, "only good averages count as in form, only poor ones as struggling");
  ok(!ff.inForm.concat(ff.outOfForm).some((x) => x.player.id === "one"), "one rating is not enough to judge form");
  ok(ff.injured.length === 1 && ff.condition.reduce((s, c) => s + c.count, 0) === 4, "injuries and condition buckets");
  const rg = T.registration([P({ nationality: "England" }), P({ nationality: "france" }), P({ nationality: "" }), P({ age: 19, nationality: "england", academyGraduate: { clubId: 7 } })], { country: "England", clubId: 7 });
  ok(rg.domestic === 2 && rg.foreign === 1 && rg.unknown === 1, "domestic / foreign (case-insensitive)");
  ok(rg.graduates === 1 && rg.under21 === 1, "academy graduates and under-21s");

  console.log("== sorting");
  const ss = T.sortSquad([P({ id: "a", position: "GK", age: 30 }), P({ id: "b", position: "MID", age: 20 }), P({ id: "c", position: "MID", age: 22 })], { sort: "age", group: "MID" });
  ok(ss.map((p) => p.id).join() === "b,c", "filter by group and sort by age");

  console.log("== real career data");
  let s = await career();
  for (let i = 0; i < 3; i++) s = playWeek(s).s;
  const team = s.teams.find((t) => t.id === s.playerTeam);
  const league = s.teams.filter((t) => (s.league || []).some((r) => String(r.teamId) === String(t.id)));
  const ov = T.squadOverview(team, league);
  console.log(`  ${team.name}: avg ${ov.avgOvr} (${ov.rank.avgOvr}/${ov.leagueSize}), XI ${ov.top11} (${ov.rank.top11}), age ${ov.avgAge}, bill ${ov.wageBill}`);
  ok(ov.leagueSize === league.length && ov.rank.avgOvr >= 1 && ov.rank.avgOvr <= ov.leagueSize, "ranks within league size");
  const dc = T.depthChart(T.activePlayers(team));
  console.log(`  depth: ${dc.slots.map((x) => `${x.key}:${x.players.length}${x.status === "ok" ? "" : `(${x.status})`}`).join(" ")}`);
  ok(dc.slots.find((x) => x.key === "GK").players.length >= 2 && dc.slots.find((x) => x.key === "CB").players.length >= 3, "a real PL squad has keepers and centre backs");
  const f = T.formFitness(T.activePlayers(team), s.currentSeason);
  console.log(`  form: ${f.inForm.map((x) => `${x.player.name} ${x.avg}`).join(", ")} | struggling: ${f.outOfForm.map((x) => `${x.player.name} ${x.avg}`).join(", ")}`);
  ok(f.rated > 5 && f.inForm.length >= 1 && f.inForm.every((x) => x.avg >= T.IN_FORM_AT), `form computed from real match ratings (${f.rated} rated)`);
  const r = T.registration(T.activePlayers(team), { country: s.leagueData?.country, clubId: s.playerTeam });
  console.log(`  registration: ${r.domestic} domestic, ${r.foreign} foreign of ${team.players.length}; top ${r.nations.map((n) => `${n.name} ${n.count}`).join(", ")}`);
  ok(r.domestic > 0 && r.foreign > 0, "domestic and foreign players found");

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
