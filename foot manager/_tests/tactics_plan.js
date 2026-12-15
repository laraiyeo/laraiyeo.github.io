// Tactics: auto pick picks a formation + full bench; presets highlight by
// value; custom presets & match-plan conditions persist and fire in the
// live engine (live and instant results share it); squad "in-form XI".
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const F = h.req("src/utils/formations.js");
const T = h.req("src/utils/tactics.js");
const P = h.req("src/utils/matchPlan.js");
const E = h.req("src/engine/liveMatchEngine.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  const me = mine(s);
  const opp = s.teams.find((t) => t.id !== me.id);

  console.log("== auto pick: best formation, full bench");
  const best = F.bestFormationXI(me.players);
  ok(F.FORMATION_LIST.includes(best.formation), `formation ${best.formation}`);
  ok(best.xi.filter((e) => e.player).length === 11, "11 starters");
  for (const f of F.FORMATION_LIST) {
    const xi = F.autoPickXI(me.players, f);
    const avg = xi.reduce((t, e) => t + (e.player ? F.positionRating(e.player, e.slot.role) : 0), 0) / 11;
    ok(avg <= best.score + 1e-6, `${f} (${avg.toFixed(2)}) not better than ${best.formation} (${best.score.toFixed(2)})`);
  }
  const gkSlot = best.xi.find((e) => e.slot.group === "GK");
  ok(gkSlot.player?.position === "GK", "keeper in goal");
  const ids = best.xi.map((e) => e.player?.id);
  const bench = F.pickBench(me.players, ids, 9);
  ok(bench.length === Math.min(9, me.players.filter((p) => !ids.includes(p.id) && !p.injured && !p.suspended && !p.loanedOut).length), `bench full (${bench.length})`);
  ok(bench[0]?.position === "GK", "back-up keeper on the bench");
  ok(!bench.some((p) => ids.includes(p.id)), "no starter on the bench");
  ok(new Set(bench.map((p) => p.id)).size === bench.length, "no duplicates on bench");
  console.log(`   ${best.formation} avg ${best.score.toFixed(2)}, bench ${bench.map((p) => p.position).join(",")}`);

  console.log("== familiarity bonus can keep the known shape");
  const famBest = F.bestFormationXI(me.players, { bonus: (f) => (f === "5-4-1" ? 50 : 0) });
  ok(famBest.formation === "5-4-1", "bonus respected");

  console.log("== presets: highlight by value, after reload");
  const gp = T.PRESETS.find((p) => p.id === "gegenpress");
  const tiki = T.PRESETS.find((p) => p.id === "tiki");
  const tGp = { ...T.defaultTactics(), ...P.presetPatch(gp) };
  ok(P.presetMatches(gp, tGp), "gegenpress highlighted after applying");
  ok(!P.presetMatches(tiki, tGp), "tiki not highlighted");
  const tTiki = { ...tGp, ...P.presetPatch(tiki) };
  ok(P.presetMatches(tiki, tTiki) && !P.presetMatches(gp, tTiki), "switching preset moves the highlight (unnamed keys reset)");
  ok(!P.presetMatches(gp, { ...tGp, width: 4 }), "editing a slider clears the highlight");
  s = gs.gameReducer(s, { type: A.UPDATE_TACTICS, payload: { teamId: me.id, tactics: tGp, mentality: tGp.mentality } });
  ok(P.presetMatches(gp, T.teamTactics(mine(s))), "still highlighted when the screen reopens");

  console.log("== custom presets + rules persist");
  const mine1 = P.makeCustomPreset("All in", { ...T.defaultTactics(), mentality: "all_out", pressing: 4, tempo: 4 });
  const rules = [
    P.makeRule("losing1", 0, { type: "preset", value: mine1.id }),
    P.makeRule("winning1", 0, { type: "autoSub", value: false }),
    P.makeRule("winning2", 0, { type: "formation", value: "5-4-1" }),
    P.makeRule("drawing", 80, { type: "mentality", value: "offensive" }),
  ];
  s = gs.gameReducer(s, { type: A.UPDATE_TACTICS, payload: { teamId: me.id, customPresets: [mine1], matchTriggers: rules } });
  ok(mine(s).customPresets?.length === 1 && mine(s).matchTriggers?.length === 4, "saved on the team");
  ok(P.presetMatches(mine1, T.teamTactics({ tactics: mine1.tactics })), "custom preset highlights like a built-in");
  ok(P.sanitizeRules(undefined).length === 0 && P.sanitizeRules([null, { id: "x", when: "nope" }]).length === 0, "old/bad saves → no rules");
  ok(/losing by 1/.test(P.describeRule(rules[0], [mine1])) && /All in/.test(P.describeRule(rules[0], [mine1])), P.describeRule(rules[0], [mine1]));

  console.log("== rules fire in the engine");
  const team = mine(s);
  let firedAny = 0;
  let sawPreset = 0;
  let sawFormation = 0;
  let sawAutoSub = 0;
  let wrongFire = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const m = E.createLiveMatch({ match: { id: "t" + seed, week: 1 }, homeTeam: team, awayTeam: opp, playerTeamId: team.id, seed: seed * 7919 });
    ok(m.home.matchPlan && m.home.matchPlan.rules.length === 4, "plan loaded for the manager");
    ok(m.away.matchPlan === null, "no plan for the CPU side");
    // Step and check rules fire the minute their condition becomes true
    let prevDiff = 0;
    while (m.period !== "FT") {
      const before = m.commentary.length;
      E.stepMinute(m);
      const lines = m.commentary.slice(before).filter((c) => /^Match plan/.test(c.text));
      const diff = m.score.home - m.score.away;
      for (const l of lines) {
        firedAny++;
        if (/All in/.test(l.text)) {
          sawPreset++;
          if (diff !== -1) wrongFire++;
          ok(m.home.tactics.mentality === "all_out" && m.home.tactics.pressing === 4, "preset applied");
        }
        if (/reshape into a 5-4-1/.test(l.text)) {
          sawFormation++;
          if (diff < 2) wrongFire++;
          ok(m.home.formation === "5-4-1", "formation switched");
          const slots = F.getFormationSlots("5-4-1");
          ok(m.home.onPitch.every((p) => slots.some((sl) => sl.id === p.slotId)), "players re-seated in 5-4-1 slots");
          ok(m.home.onPitch.filter((p) => p.position === "GK").length <= 1, "one keeper");
        }
        if (/takes the substitutions back/.test(l.text)) {
          sawAutoSub++;
          ok(m.home.autoSub === false, "auto subs off");
        }
        ok(l.side === "home" && l.kind === "tactic", "feed line on the manager's side");
      }
      prevDiff = diff;
    }
  }
  ok(sawPreset > 0, `losing-by-1 preset rule fired (${sawPreset})`);
  ok(sawAutoSub > 0, `winning-by-1 auto-sub rule fired (${sawAutoSub})`);
  ok(sawFormation > 0, `winning-by-2 formation rule fired (${sawFormation})`);
  ok(wrongFire === 0, `rules only fire when their condition holds (${wrongFire} wrong)`);
  console.log(`   ${firedAny} rule firings over 60 matches (preset ${sawPreset}, autoSub ${sawAutoSub}, formation ${sawFormation})`);

  console.log("== instant result (simulateToEnd) uses the same plan");
  let instant = 0;
  for (let seed = 100; seed < 130; seed++) {
    const m = E.createLiveMatch({ match: { id: "i" + seed, week: 1 }, homeTeam: team, awayTeam: opp, playerTeamId: team.id, seed });
    E.simulateToEnd(m);
    instant += m.commentary.filter((c) => /^Match plan/.test(c.text)).length;
    const r = E.buildMatchResult(m);
    ok(r.homeScore === m.score.home, "result builds");
  }
  ok(instant > 0, `rules fired in instant results (${instant})`);

  console.log("== minute gate + disabled rules");
  const gated = { ...team, matchTriggers: [P.makeRule("drawing", 80, { type: "mentality", value: "all_out" }), { ...P.makeRule("drawing", 0, { type: "mentality", value: "very_defensive" }), enabled: false }] };
  const m2 = E.createLiveMatch({ match: { id: "g", week: 1 }, homeTeam: gated, awayTeam: opp, playerTeamId: team.id, seed: 5 });
  let firstFire = null;
  while (m2.period !== "FT") {
    const b = m2.commentary.length;
    E.stepMinute(m2);
    const hit = m2.commentary.slice(b).find((c) => /^Match plan/.test(c.text));
    if (hit && firstFire == null) firstFire = hit;
  }
  ok(!firstFire || firstFire.minute >= 80, `no firing before 80' (${firstFire?.minute})`);
  ok(!m2.commentary.some((c) => /very defensive/i.test(c.text) && /^Match plan/.test(c.text)), "disabled rule never fires");

  console.log("== legacy team (no plan fields) still plays");
  const legacy = { ...team };
  delete legacy.matchTriggers;
  delete legacy.customPresets;
  const m3 = E.createLiveMatch({ match: { id: "l", week: 1 }, homeTeam: legacy, awayTeam: opp, playerTeamId: team.id, seed: 9 });
  E.simulateToEnd(m3);
  ok(m3.period === "FT" && !m3.commentary.some((c) => /^Match plan/.test(c.text)), "legacy match ok");

  console.log("== squad in-form XI");
  const season = s.currentSeason;
  const players = team.players.map((p, i) => ({ ...p, statistics: { ...(p.statistics || {}), [season]: { matchRating: 0, matchRatingCount: 0 } } }));
  // Make the lowest-rated outfielder the form player of the season
  const star = [...players].filter((p) => p.position === "FWD").sort((a, b) => a.overall - b.overall)[0];
  star.statistics[season] = { matchRating: 9.1 * 20, matchRatingCount: 20 };
  const fb = F.bestFormationXI(players, { score: (p, slot) => F.formSelectionScore(p, slot, season) });
  ok(fb.xi.some((e) => e.player?.id === star.id), `in-form ${star.name} (${star.overall}) makes the XI`);
  ok(F.playerForm(star, season).toFixed(1) === "9.1", "form = average rating");
  ok(F.playerForm(players[0], "1900") === null, "no ratings → null form");

  console.log(fails ? `\n${fails} FAILURES` : "\nall tactics/plan checks passed");
  process.exit(fails ? 1 : 0);
})();
