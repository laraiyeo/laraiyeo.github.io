// Tactics "Auto pick" must not depend on the shape currently selected.
// Root cause of "first auto pick always says 4-4-2": the familiarity bonus
// treated the *selected* shape as 60% familiar and every unrecorded shape as
// 45%, so the starting 4-4-2 got a free edge until the user tapped another
// shape (which records it at 45 via UPDATE_LINEUP and moves the edge).
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const F = h.req("src/utils/formations.js");
const EO = h.req("src/utils/effectiveOverall.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
const ids = (xi) => xi.map((e) => e.player?.id ?? null).join(",");
// What the Tactics screen does when a formation chip is tapped (persisted lineup)
const selectShape = (s, f) => {
  const team = mine(s);
  const xi = F.autoPickXI(team.players, f);
  const slots = xi.map((e) => ({ slotId: e.slot.id, role: e.slot.role, playerId: e.player?.id || null }));
  return gs.gameReducer(s, { type: A.UPDATE_LINEUP, payload: { teamId: team.id, formation: f, lineup: { formation: f, slots, starting11: {}, substitutes: [] } } });
};
// The old (buggy) bonus, kept here to show the bias it produced
const oldPick = (players, fam, current) =>
  F.bestFormationXI(players, { bonus: (f) => 0.5 * Math.max(-3, Math.min(2, ((fam[f] ?? (f === current ? 60 : 45)) - 60) / 20)) });

(async () => {
  console.log("== familiarity bonus depends only on the club's record");
  ok(F.formationFamiliarityBonus({}, "4-4-2") === F.formationFamiliarityBonus({}, "3-5-2"), "unrecorded shapes are equal");
  ok(F.formationFamiliarityBonus({ "4-3-3": 45 }, "4-3-3") === F.formationFamiliarityBonus({}, "4-3-3"), "a shape merely selected (recorded at 45) = unrecorded");
  ok(F.formationFamiliarityBonus({ "4-4-2": 100 }, "4-4-2") === 1, "fully drilled shape: +1");
  ok(F.formationFamiliarityBonus({ "4-4-2": 30 }, "4-4-2") < F.formationFamiliarityBonus({}, "4-4-2"), "an abandoned, decayed shape is weaker");
  ok(F.formationFamiliarityBonus(null, "4-4-2") === F.formationFamiliarityBonus(undefined, "4-4-2"), "old saves without a record");
  const src = fs.readFileSync(path.join(h.root, "src/screens/TacticsBoardScreen.js"), "utf8");
  ok(!/f === formation \? 60/.test(src) && /autoPickFormation\(players, fam\)/.test(src), "Tactics screen uses autoPickFormation (no selected-shape bonus)");

  const clubs = ["Tottenham", "Arsenal", "Chelsea", "Everton", "Brentford", "Fulham"];
  const picked = [];
  let biased = 0;
  let repro = 0;
  for (const club of clubs) {
    console.log(`== ${club}: same result from every starting shape`);
    let s = await h.career("Premier League", club);
    const start = mine(s);
    const ref = F.autoPickFormation(start.players, start.tacticFamiliarity || {});
    picked.push(ref.formation);
    ok(ref.xi.filter((e) => e.player).length === 11, `${club}: 11 starters`);
    // Fitness-adjusted rating (effectiveOverall) still drives the score
    const plain = F.bestFormationXI(start.players, { formations: [ref.formation] });
    ok(Math.abs(plain.score + F.formationFamiliarityBonus(start.tacticFamiliarity || {}, ref.formation) - ref.score) < 1e-9, `${club}: score = condition-adjusted XI + familiarity`);
    const avgEff = ref.xi.reduce((t, e) => t + (e.player ? EO.effectiveRating(F.positionRating(e.player, e.slot.role), e.player.fitness) : 0), 0) / 11;
    ok(Math.abs(avgEff - plain.score) < 1e-9, `${club}: XI rated at today's condition`);
    for (const f of F.FORMATION_LIST) {
      const s2 = selectShape(s, f);
      const team = mine(s2);
      ok(team.formation === f, `${club}: ${f} selected`);
      const r = F.autoPickFormation(team.players, team.tacticFamiliarity || {});
      ok(r.formation === ref.formation, `${club}: from ${f} → ${r.formation}, expected ${ref.formation}`);
      ok(ids(r.xi) === ids(ref.xi), `${club}: from ${f} the XI differs`);
      // Repeated presses agree too
      ok(ids(F.autoPickFormation(team.players, team.tacticFamiliarity || {}).xi) === ids(r.xi), `${club}: deterministic`);
    }
    // The old bonus would have kept the initially selected shape for some squads
    const old442 = oldPick(start.players, {}, start.formation || "4-4-2").formation;
    const oldOther = oldPick(start.players, {}, ref.formation === "4-3-3" ? "4-2-3-1" : "4-3-3").formation;
    if (old442 !== oldOther) biased++;
    if (old442 === "4-4-2" && ref.formation !== "4-4-2") repro++;
    console.log(`  ${club}: best ${ref.formation} (${ref.score.toFixed(2)}); old first pick ${old442}`);
  }
  ok(repro > 0, "the old bonus reproduces the bug: first pick 4-4-2 although another shape is stronger");
  console.log(`  old bonus gave a selection-dependent answer for ${biased}/${clubs.length} clubs`);

  console.log("== earned familiarity is a real but small edge");
  {
    const s = await h.career("Premier League", "Tottenham");
    const team = mine(s);
    const ref = F.autoPickFormation(team.players, {});
    const alt = F.FORMATION_LIST.filter((f) => f !== ref.formation)
      .map((f) => ({ f, score: F.bestFormationXI(team.players, { formations: [f] }).score }))
      .sort((a, b) => b.score - a.score)[0];
    const gap = ref.score - F.formationFamiliarityBonus({}, ref.formation) - alt.score;
    const drilled = F.autoPickFormation(team.players, { [alt.f]: 100 });
    // +1 for a fully drilled shape vs -0.375 for unrecorded: wins iff within 1.375
    ok(drilled.formation === (gap < 1.375 ? alt.f : ref.formation), `drilled ${alt.f} (gap ${gap.toFixed(2)}) → ${drilled.formation}`);
  }

  console.log(fails ? `autopick_formation: ${fails} failure(s)` : "autopick_formation: all passed");
  process.exit(fails ? 1 : 0);
})();
