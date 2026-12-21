// Stamina / fitness model: match drain is persisted (by minutes played and
// tactics), recovery is time-based, training intensity costs or restores
// condition, and an all-out XI cannot be fielded week after week for free.
const h = require("./h");
const { req, career, playWeek } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const r1 = (v) => Math.round(v * 10) / 10;

(async () => {
  const F = req("src/utils/fitness.js");
  const MF = req("src/utils/matchFitness.js");
  const E = req("src/engine/liveMatchEngine.js");
  const T = req("src/utils/training.js");
  const MS = req("src/utils/matchSimulation.js");

  console.log("== unit: drain model");
  const mid = { id: 1, position: "MID", physical: 70, age: 25 };
  const neutral = F.tacticalDrainMult({ mentality: "neutral" }, 50);
  const allOut = F.tacticalDrainMult({ mentality: "all_out", pressing: 4, tempo: 4, counterPress: true }, 50);
  const d90n = F.matchDrain(mid, 90, neutral);
  const d90a = F.matchDrain(mid, 90, allOut);
  console.log(`  90' neutral drain ${r1(d90n)}, all-out+gegenpress ${r1(d90a)}, 30' sub ${r1(F.matchDrain(mid, 30, neutral))}`);
  ok(d90n >= 22 && d90n <= 32, "a balanced 90 minutes costs 22-32 fitness");
  ok(d90a > d90n * 1.4, "all-out + gegenpress drains at least 40% more than balanced");
  ok(Math.abs(F.matchDrain(mid, 30, neutral) - d90n / 3) < 0.5, "drain is proportional to minutes played");
  ok(F.matchDrain({ ...mid, age: 34 }, 90) > F.matchDrain(mid, 90), "veterans tire faster");
  ok(F.matchDrain({ ...mid, physical: 88 }, 90) < F.matchDrain({ ...mid, physical: 50 }, 90), "high stamina tires slower");
  ok(F.matchDrain({ ...mid, detailedAttrs: { power_stamina: 92 } }, 90) < F.matchDrain(mid, 90), "database stamina attribute is used when present");
  ok(F.fatiguePenalty(60) > 4 && F.fatiguePenalty(95) === 0, "a 60% player plays >4 OVR below himself; a fresh one doesn't");
  ok(F.injuryRiskMult(55, 25) > 2, "tired + jaded players are >2x as injury-prone");

  console.log("== unit: recovery is time-based and training matters");
  const tired = { id: 2, position: "MID", age: 26, fitness: 60, fatigue: 12 };
  const r = (days, opts) => F.recoverPlayer(tired, days, F.recoveryOptions(opts)).fitness;
  console.log(`  from 60: 3 days ${r(3)}, 4 days ${r(4)}, 7 days normal ${r(7)}, 7 light ${r(7, { intensity: "light" })}, 7 hard ${r(7, { intensity: "hard" })}, 7 recovery focus ${r(7, { focus: "recovery" })}`);
  ok(r(3) < r(7) - 8, "a 3-day midweek turnaround recovers much less than a full week");
  ok(r(7, { intensity: "hard" }) < r(7, { intensity: "light" }) - 5, "hard training recovers clearly less than light");
  ok(r(7, { focus: "recovery" }) >= r(7), "recovery focus recovers at least as fast");
  const freshHard = F.recoverPlayer({ id: 3, age: 25, fitness: 100, fatigue: 0 }, 28, F.recoveryOptions({ intensity: "hard" }));
  console.log(`  unused player, 4 weeks hard training: fitness ${freshHard.fitness}, fatigue ${freshHard.fatigue}`);
  ok(freshHard.fatigue > 4 && freshHard.fitness < 100, "hard training alone builds fatigue and wears condition down");
  ok(F.weeklyRestDays([{ week: 3, homeTeam: "a", awayTeam: "b" }, { week: 3, homeTeam: "a", awayTeam: "c", isCup: true }], 3, ["a", "b", "d"]).a === 4, "after a league + cup week only 4 rest days remain");

  console.log("== unit: instant-sim minutes (subs drain proportionally)");
  const team = { id: "T", formation: "4-4-2", players: [] };
  ["GK", "DEF", "DEF", "DEF", "DEF", "MID", "MID", "MID", "MID", "FWD", "FWD", "GK", "MID", "FWD"].forEach((pos, i) =>
    team.players.push({ id: `p${i}`, position: pos, overall: 80 - i, physical: 70, age: 25, fitness: 100 }));
  const fakeMatch = { id: "m1", week: 1, homeTeam: "T", awayTeam: "U", played: true,
    events: [{ type: "substitution", team: "T", playerOutId: "p9", playerInId: "p13", minute: 60 }] };
  const after = MF.playersAfterMatch(team, fakeMatch);
  const g = (id) => after.find((p) => p.id === id);
  console.log(`  starter 90' ${g("p5").fitness}, subbed off 60' ${g("p9").fitness}, sub on 30' ${g("p13").fitness}, unused ${g("p12").fitness}`);
  ok(g("p5").fitness < g("p9").fitness && g("p9").fitness < g("p13").fitness && g("p12").fitness === 100, "drain ordered by minutes; unused players untouched");
  ok(g("p5").fatigue > g("p13").fatigue && !g("p12").fatigue, "accumulated load also scales with minutes");

  console.log("== congested week: league + midweek cup");
  {
    const league = { id: "L", week: 5, homeTeam: "T", awayTeam: "U", played: true, events: [] };
    const cup = { id: "C", week: 5, homeTeam: "T", awayTeam: "V", played: false, isCup: true, events: [] };
    const st = { playerTeam: "X", matches: [league, cup], teams: [team] };
    const afterLeague = MF.applyFixtureFitness(st, [league]).teams[0];
    const xiAfter = avg(afterLeague.players.slice(0, 11).map((p) => p.fitness));
    // then the cup tie, then the end-of-week recovery (4 days left)
    const st2 = { ...st, teams: [afterLeague], matches: [league, { ...cup, played: true }] };
    const afterCup = MF.applyFixtureFitness(st2, [{ ...cup, played: true }]).teams[0];
    const days = F.weeklyRestDays(st2.matches, 5, ["T"]).T;
    const endWeek = afterCup.players.map((p) => F.recoverPlayer(p, days, F.recoveryOptions()));
    // a normal week for comparison: one game + 7 days
    const single = MF.applyFixtureFitness({ ...st, matches: [league] }, [league]).teams[0].players.map((p) => F.recoverPlayer(p, 7, F.recoveryOptions()));
    const xi = (ps) => r1(avg(ps.slice(0, 11).map((p) => p.fitness)));
    console.log(`  XI after league + 3-day turnaround ${r1(xiAfter)}, after cup ${xi(afterCup.players)}, next weekend ${xi(endWeek)} (vs ${xi(single)} in a one-game week)`);
    ok(xi(endWeek) < xi(single) - 8, "a two-game week leaves the XI clearly more tired at the next weekend");
  }

  console.log("== AI selection rests exhausted players");
  const squad = [
    { id: "a", position: "FWD", overall: 82, fitness: 52 },
    { id: "b", position: "FWD", overall: 76, fitness: 98 },
  ];
  ok(MS.selectStartingEleven(squad, ["FWD"])[0].id === "b", "an 82 at 52% loses his place to a fresh 76");

  // ── Full-career simulation through the real reducer + live engine ──
  const runCareer = async (label, tactics, weeks = 4) => {
    let s = await career();
    const me = () => s.teams.find((t) => t.id === s.playerTeam);
    const lu = E.getMatchLineup(me());
    const xi = lu.starters.map((p) => p.id);
    // Pin the XI: the manager picks the same eleven every week
    s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, tactics: { ...(t.tactics || {}), ...tactics }, mentality: tactics.mentality, savedLineup: { formation: lu.formation, slots: lu.starters.map((p) => ({ playerId: p.id })), substitutes: lu.bench.map((p) => p.id) } } : t)) };
    const fitOf = () => avg(xi.map((id) => me().players.find((p) => p.id === id)?.fitness ?? 100));
    const fatOf = () => avg(xi.map((id) => me().players.find((p) => p.id === id)?.fatigue || 0));
    const kick = [];
    const post = [];
    const gs = req("src/utils/gameState.js");
    const W = req("src/utils/weekFlow.js");
    for (let w = 0; w < weeks; w++) {
      kick.push(r1(fitOf()));
      // Same steps as h.playWeek, but read the XI right after the final whistle
      for (let guard = 0; guard < 14; guard++) {
        const a = W.getContinueAction(s);
        if (a.type === "event") { s = gs.gameReducer(s, { type: gs.gameActions.RESOLVE_EVENT, payload: { event: s.pendingEvent, choiceIndex: 0 } }); continue; }
        if (a.type === "mail") {
          const mail = (s.mailbox || []).find((m) => m.id === a.mailId);
          s = gs.gameReducer(s, { type: gs.gameActions.ANSWER_MAIL, payload: { id: a.mailId, answer: mail?.choices?.[0]?.label || "OK" } });
          continue;
        }
        if (a.type === "match") {
          const m = s.matches.find((x) => x.id === a.matchId);
          const live = E.createLiveMatch({ match: m, homeTeam: s.teams.find((t) => t.id === m.homeTeam), awayTeam: s.teams.find((t) => t.id === m.awayTeam), playerTeamId: s.playerTeam, seed: s.currentWeek * 31 + 7 });
          E.simulateToEnd(live);
          s = gs.gameReducer(s, { type: gs.gameActions.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
          post.push(r1(fitOf()));
          continue;
        }
        if (a.type === "advance") { s = gs.gameReducer(s, { type: gs.gameActions.ADVANCE_WEEK }); break; }
        break;
      }
    }
    console.log(`  ${label}: XI kickoff fitness by week ${kick.join(" → ")}; after week ${post.join(" → ")}; fatigue ${r1(fatOf())}`);
    return { s, kick, me, xi, fitOf, fatOf };
  };

  console.log("== career: 4 consecutive weeks, same XI");
  const A = await runCareer("all-out + gegenpress", { mentality: "all_out", pressing: 4, tempo: 4, counterPress: true });
  const C = await runCareer("all-out mentality  ", { mentality: "all_out", pressing: 2, tempo: 2, counterPress: false });
  const B = await runCareer("balanced           ", { mentality: "neutral", pressing: 2, tempo: 2, counterPress: false });
  ok(A.kick[3] <= 84, `all-out XI is substantially down by the 4th kickoff (${A.kick[3]})`);
  ok(A.kick[0] - A.kick[3] >= 15, `all-out XI lost >= 15 fitness over 4 games (${r1(A.kick[0] - A.kick[3])})`);
  ok(C.kick[3] <= 92 && C.kick[3] < B.kick[3] - 3, `all-out mentality alone also wears the XI down (${C.kick[3]})`);
  ok(A.kick[1] > A.kick[2] && A.kick[2] > A.kick[3], "all-out decline is progressive week on week");
  // Recovery retune: a 90-minute XI is no longer back to ~99% after one Continue
  ok(B.kick[3] >= 76 && B.kick[3] <= 90, `a balanced XI stays playable week to week, but not fresh (${B.kick[3]})`);
  ok(B.kick[1] <= 93, `one week after a balanced 90 the XI is clearly short of full (${B.kick[1]})`);
  ok(B.kick[3] > A.kick[3] + 6, "all-out is clearly costlier than balanced");

  console.log("== rest week for the exhausted XI");
  {
    const team = A.me();
    const restOne = (p) => F.recoverPlayer(p, 7, F.recoveryOptions({ intensity: "light", focus: "recovery" }));
    const rested = A.xi.map((id) => restOne(team.players.find((p) => p.id === id)));
    const rested2 = rested.map(restOne);
    const restedNormal = A.xi.map((id) => F.recoverPlayer(team.players.find((p) => p.id === id), 7, F.recoveryOptions()));
    console.log(`  XI ${r1(A.fitOf())} → 1 rest week (light/recovery) ${r1(avg(rested.map((p) => p.fitness)))} (normal training ${r1(avg(restedNormal.map((p) => p.fitness)))}), 2 weeks ${r1(avg(rested2.map((p) => p.fitness)))}; fatigue ${r1(A.fatOf())} → ${r1(avg(rested2.map((p) => p.fatigue)))}`);
    // (a recovery week no longer stacks with light intensity — round 20)
    ok(avg(rested.map((p) => p.fitness)) >= 77, "one recovery week brings the XI most of the way back (high 70s)");
    ok(avg(rested2.map((p) => p.fitness)) >= 89, "two rest weeks restore it (around 90)");
    ok(F.recoveryOptions({ intensity: "light", focus: "recovery" }).recovery === F.recoveryOptions({ intensity: "hard", focus: "recovery" }).recovery, "a recovery week ignores the intensity setting");
  }

  console.log("== AI clubs carry fatigue too");
  {
    const ai = A.s.teams.filter((t) => t.id !== A.s.playerTeam);
    const fits = ai.flatMap((t) => [...t.players].sort((a, b) => (a.fitness ?? 100) - (b.fitness ?? 100)).slice(0, 8).map((p) => p.fitness ?? 100));
    const fat = ai.flatMap((t) => t.players.map((p) => p.fatigue || 0));
    console.log(`  AI most-used players avg fitness ${r1(avg(fits))}, avg fatigue over squads ${r1(avg(fat))}`);
    ok(avg(fat) > 0.5, "AI squads accumulate load from their matches");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall fitness checks passed");
  process.exit(fails ? 1 : 0);
})();
