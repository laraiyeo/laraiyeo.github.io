// Effective overall: a player's level today, after his fitness. One curve
// (fitness.js fitnessPenaltyShare) used by the live engine, the instant sims,
// auto-pick and the squad screens; the true overall is never changed.
const h = require("./h");
const { req, career } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

(async () => {
  const F = req("src/utils/fitness.js");
  const EO = req("src/utils/effectiveOverall.js");
  const FM = req("src/utils/formations.js");
  const MS = req("src/utils/matchSimulation.js");
  const E = req("src/engine/liveMatchEngine.js");

  console.log("== the curve");
  const p84 = (fitness) => ({ id: "a", position: "MID", overall: 84, fitness });
  const row = [100, 95, 90, 85, 80, 75, 70, 60, 45, 30, 15].map((f) => [f, EO.effectiveOverall(p84(f))]);
  console.log("  84 OVR at fitness: " + row.map(([f, e]) => `${f}%→${e}`).join("  "));
  ok(EO.effectiveOverall(p84(100)) === 84 && EO.effectiveOverall(p84(90)) === 84, "no penalty from 90% up");
  ok(row.every(([, e], i) => i === 0 || e <= row[i - 1][1]), "lower fitness never plays better");
  ok(EO.effectiveOverall(p84(15)) === Math.round(84 * 0.85), "about −15% of OVR at the fitness floor");
  ok(EO.effectiveOverall(p84(80)) >= 82 && EO.effectiveOverall(p84(60)) <= 80, "a small dip when slightly tired, a real one when exhausted");
  ok(Math.abs(EO.effectiveRating(60, 50) / 60 - EO.effectiveRating(90, 50) / 90) < 1e-9, "the penalty is a share of the rating (same % for any level)");
  ok(Math.abs(F.fatiguePenalty(60, 84) - (84 - EO.effectiveRating(84, 60))) < 1e-9, "fatiguePenalty and effectiveOverall are the same curve");
  ok(EO.effectiveOverall({ id: "x", overall: 75 }) === 75, "missing fitness (old saves) counts as fresh");
  const keep = p84(50);
  EO.effectiveOverall(keep);
  ok(keep.overall === 84, "the true overall is left untouched");
  ok(JSON.stringify(EO.overallToday(p84(60))) === JSON.stringify({ base: 84, eff: EO.effectiveOverall(p84(60)), drop: 84 - EO.effectiveOverall(p84(60)) }), "overallToday gives the squad screen's 84 → n");

  console.log("== auto-pick ranks by effective OVR and rests tired players");
  const gk = { id: "gk", position: "GK", overall: 75, fitness: 100 };
  const fill = (n, pos, ovr) => Array.from({ length: n }, (_, i) => ({ id: `${pos}${i}`, position: pos, overall: ovr, fitness: 100 }));
  // One striker slot (4-5-1); a strong back line and midfield so the forwards only compete for it
  const base = [gk, ...fill(4, "DEF", 86), ...fill(5, "MID", 86)];
  const pick = (extra) => FM.autoPickXI([...base, ...extra], "4-5-1").filter((e) => e.slot.group === "FWD").map((e) => e.player.id);
  const star = (fitness) => ({ id: "star", position: "FWD", overall: 84, fitness });
  const fresh = (ovr) => ({ id: `fresh${ovr}`, position: "FWD", overall: ovr, fitness: 100 });
  const ex = (a, b) => `(${a.join(",")} vs ${b})`;
  let got = pick([star(68), fresh(79)]);
  ok(got.includes("fresh79") && !got.includes("star"), `an 84 at 68% is rested for a fresh 79 ${ex(got, "fresh79")}`);
  got = pick([star(88), fresh(82)]);
  ok(got.includes("star") && !got.includes("fresh82"), `an 84 at 88% keeps his place over a fresh 82 ${ex(got, "star")}`);
  got = pick([star(68), fresh(66)]);
  ok(got.includes("star") && !got.includes("fresh66"), `…but a tired 84 still plays when the alternative is a fresh 66 ${ex(got, "star")}`);
  got = pick([star(78), fresh(83)]);
  ok(got.includes("fresh83") && !got.includes("star"), `rank by effective OVR: 84 at 78% (${EO.effectiveRating(84, 78).toFixed(1)}) loses to a fresh 83 ${ex(got, "fresh83")}`);
  const best = FM.bestFormationXI([...base, star(60), fresh(79)], { formations: ["4-5-1", "5-4-1"] });
  ok(best.xi.some((e) => e.player?.id === "fresh79") && !best.xi.some((e) => e.player?.id === "star"), "bestFormationXI (the Tactics screen's Auto pick) agrees");
  const bench = FM.pickBench([...base, star(40), fresh(79), fresh(70)], base.map((p) => p.id), 3);
  ok(bench[0]?.id === "fresh79" || bench.findIndex((p) => p.id === "star") > bench.findIndex((p) => p.id === "fresh79"), "the bench also prefers fresh legs");
  ok(MS.selectStartingEleven([star(60), fresh(78)], ["FWD"])[0].id === "fresh78", "AI selection (instant sims) uses the same rule");

  console.log("== match strength uses it");
  let s = await career();
  const me = s.teams.find((t) => t.id === s.playerTeam);
  const opp = s.teams.find((t) => t.id !== s.playerTeam);
  const tired = (t, f) => ({ ...t, players: t.players.map((p) => ({ ...p, fitness: f })) });
  const sFresh = MS.calculateTeamStrength(me, "4-4-2");
  const sTired = MS.calculateTeamStrength(tired(me, 60), "4-4-2");
  const xi = MS.selectStartingEleven(me.players, MS.getFormationPositions("4-4-2"));
  const expectDrop = avg(xi.map((p) => p.overall - EO.effectiveRating(p.overall, 60)));
  console.log(`  instant-sim strength fresh ${sFresh}, all at 60% ${sTired} (expected drop ≈ ${expectDrop.toFixed(1)})`);
  ok(Math.abs(sFresh - sTired - expectDrop) <= 1.01, "instant-sim team strength drops by the effective-OVR penalty");
  const live = (team) => E.createLiveMatch({ match: { id: "m", homeTeam: team.id, awayTeam: opp.id, week: 1 }, homeTeam: team, awayTeam: opp, playerTeamId: s.playerTeam, seed: 5 });
  const mFresh = live(me);
  const qFresh = E.sideQuality(mFresh, "home");
  const mTired = live(tired(me, 60));
  const qTired = E.sideQuality(mTired, "home");
  const liveDrop = avg(mTired.home.onPitch.map((p) => (p.overall || 60) - EO.effectiveRating(p.overall || 60, 60)));
  console.log(`  live engine side quality fresh ${qFresh.toFixed(2)}, all at 60% ${qTired.toFixed(2)} (penalty ≈ ${liveDrop.toFixed(2)})`);
  ok(qTired < qFresh && Math.abs(qFresh - qTired - liveDrop) < 1.5, "live engine side quality drops by the same curve (no double penalty)");

  console.log(fails ? `\n${fails} FAILED` : "\nall effective-overall checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
