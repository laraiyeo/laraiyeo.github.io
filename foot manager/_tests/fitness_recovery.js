// Fitness recovery after a real user match, through the same path the app
// uses: live engine → FINALIZE_MATCHDAY (matchdayFinalizer) → Continue
// (ADVANCE_WEEK, weekly training/recovery). Prints the XI's condition after
// the final whistle and after every Continue, and checks that one Continue no
// longer restores a 90-minute starter to (nearly) full.
const h = require("./h");
const { req, career } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const r1 = (v) => Math.round(v * 10) / 10;

(async () => {
  const gs = req("src/utils/gameState.js");
  const E = req("src/engine/liveMatchEngine.js");
  const W = req("src/utils/weekFlow.js");
  const F = req("src/utils/fitness.js");

  // One Continue press: answer events/mail, play the user's fixture live if
  // there is one, stop after ADVANCE_WEEK. Returns the state after each step.
  const pressUntilAdvance = (s, onMatch) => {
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
        onMatch && onMatch(s);
        continue;
      }
      if (a.type === "advance") return gs.gameReducer(s, { type: gs.gameActions.ADVANCE_WEEK });
      return s;
    }
    return s;
  };

  let s = await career();
  const me = () => s.teams.find((t) => t.id === s.playerTeam);
  const lu = E.getMatchLineup(me());
  const xi = lu.starters.filter((p) => p.position !== "GK").map((p) => p.id); // outfield starters
  const setLineup = (ids, autoSub) => {
    s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, autoSub, mentality: "neutral", tactics: { ...(t.tactics || {}), mentality: "neutral", pressing: 2, tempo: 2, counterPress: false }, savedLineup: { formation: lu.formation, slots: ids.map((id) => ({ playerId: id })), substitutes: [] } } : t)) };
  };
  const fit = (st = s) => r1(avg(xi.map((id) => st.teams.find((t) => t.id === st.playerTeam).players.find((p) => p.id === id)?.fitness ?? 100)));
  const fat = () => r1(avg(xi.map((id) => me().players.find((p) => p.id === id)?.fatigue || 0)));

  console.log("== one balanced 90 minutes, then the XI is rested (normal training)");
  // Week 1: the XI plays the full 90 (no subs), through the real finalizer
  setLineup(lu.starters.map((p) => p.id), false);
  let afterMatch = null;
  s = pressUntilAdvance(s, (st) => { afterMatch = fit(st); });
  const afterOne = fit();
  // Following weeks: the other players play, the XI only trains and recovers
  const others = me().players.filter((p) => !lu.starters.some((x) => x.id === p.id) && !p.injured && !p.suspended && !p.loanedOut);
  const gk = others.find((p) => p.position === "GK");
  const reserves = [gk, ...others.filter((p) => p !== gk)].filter(Boolean).slice(0, 11).map((p) => p.id);
  setLineup(reserves, false);
  s = pressUntilAdvance(s);
  const afterTwo = fit();
  s = pressUntilAdvance(s);
  const afterThree = fit();
  console.log(`  outfield XI: kickoff 100 → final whistle ${afterMatch} → Continue ${afterOne} → Continue ${afterTwo} → Continue ${afterThree} (fatigue ${fat()})`);
  ok(afterMatch != null && afterMatch <= 82, `a full 90 really costs condition (${afterMatch})`);
  ok(afterOne >= 80 && afterOne <= 91, `one Continue leaves the XI clearly short of full: ~80-90% (${afterOne})`);
  ok(afterOne - afterMatch <= 16, `one week restores at most ~16 points (${r1(afterOne - afterMatch)})`);
  ok(afterTwo > afterOne + 3 && afterTwo >= 92, `a second week out of the side brings them back to the 90s (${afterTwo})`);
  ok(afterThree >= 96, `full condition needs rest: ~3 weeks without a game (${afterThree})`);

  console.log("== unit: projection helpers used by the Training screen");
  const normal = F.typicalRecoveryProjection(F.recoveryOptions());
  const light = F.typicalRecoveryProjection(F.recoveryOptions({ intensity: "light", focus: "recovery" }));
  const hard = F.typicalRecoveryProjection(F.recoveryOptions({ intensity: "hard" }));
  const best = F.typicalRecoveryProjection(F.recoveryOptions({ fitnessCoachRating: 90, medicalLevel: 10 }));
  console.log(`  typical 90': whistle ${normal.after}, next week normal ${normal.nextWeek} / light+recovery ${light.nextWeek} / hard ${hard.nextWeek} / elite staff ${best.nextWeek}; two weeks ${normal.twoWeeks}`);
  ok(normal.nextWeek >= 82 && normal.nextWeek <= 90, "normal training: ~85-88% by the next weekend");
  ok(hard.nextWeek < normal.nextWeek && light.nextWeek > normal.nextWeek, "training intensity orders the projection");
  ok(best.nextWeek <= 93, `even elite staff + Medical Lv10 don't restore a 90' player to full in a week (${best.nextWeek})`);
  const tired = { id: "t", age: 26, fitness: 70, fatigue: 10 };
  const d = F.daysToRecover(tired, F.recoveryOptions());
  ok(d > 7 && d < 28, `daysToRecover: 70% with fatigue 10 needs ${d} days to reach 95%`);
  ok(F.daysToRecover({ fitness: 97 }) === null, "daysToRecover is null for a fresh player");

  console.log(fails ? `\n${fails} FAILED` : "\nall fitness recovery checks passed");
  process.exit(fails ? 1 : 0);
})();
