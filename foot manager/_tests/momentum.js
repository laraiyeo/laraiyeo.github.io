// Match momentum: built from the match's own events, it must lean toward the
// side that created more danger, and show the scorer's pressure around goals.
const h = require("./h.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

(async () => {
  const s = await h.career("Premier League", "Tottenham");
  const E = h.req("src/engine/liveMatchEngine.js");
  const MO = h.req("src/engine/momentum.js");
  const M = h.req("src/utils/matchSimulation.js");
  const teams = s.teams;

  // ── Synthetic: a one-sided spell then the other side's goal ──
  {
    const ev = [];
    for (let m = 10; m <= 20; m += 2) ev.push({ type: "shot_on_target", teamId: "H", minute: m });
    ev.push({ type: "corner", teamId: "H", minute: 14 });
    ev.push({ type: "goal", teamId: "H", minute: 21 });
    for (let m = 60; m <= 70; m += 3) ev.push({ type: "shot_off_target", teamId: "A", minute: m });
    ev.push({ type: "goal", teamId: "A", minute: 72, penalty: true });
    ev.push({ type: "goal", teamId: "A", minute: 90, added: 3 });
    const r = MO.buildMomentum(ev, { homeId: "H", awayId: "A" });
    ok(r.values.every((v) => v >= -1 && v <= 1), "values stay in −1…1");
    ok(r.slots.length === 93, `90 minutes + 3 added = 93 slots (${r.slots.length})`);
    ok(r.values[14] > 0.5, `home spell 10'–20' shows home pressure (${r.values[14].toFixed(2)})`);
    ok(r.values[66] < -0.2, `away spell 60'–70' shows away pressure (${r.values[66].toFixed(2)})`);
    ok(Math.abs(r.values[40]) < 0.1, `a quiet spell sits near the axis (${r.values[40].toFixed(2)})`);
    ok(r.goals.length === 3 && r.goals[1].penalty && r.goals[2].index === 92, "goals are marked (with penalty flag and stoppage slot)");
    const none = MO.buildMomentum([], { homeId: "H", awayId: "A" });
    ok(none.values.length === 90 && none.values.every((v) => v === 0), "no events → flat 90-minute line");
    // match_rating / legacy events without a minute are ignored
    const junk = MO.buildMomentum([{ type: "match_rating", teamId: "H" }, { type: "goal", teamId: "H" }], { homeId: "H", awayId: "A" });
    ok(junk.goals.length === 0, "events without a minute are ignored");
  }

  // ── Live matches: lean toward the side with more danger, pressure at goals ──
  const danger = (events, id) => events.filter((e) => (e.teamId ?? e.team) === id).reduce((t, e) => t + MO.eventDanger(e), 0);
  let clear = 0, agree = 0, goals = 0, goalsOk = 0, barAgree = 0, barN = 0;
  const N = 120;
  for (let i = 0; i < N; i++) {
    const a = teams[i % teams.length], b = teams[(i * 5 + 2) % teams.length];
    if (a.id === b.id) continue;
    const m = E.createLiveMatch({ match: { id: "mo" + i, week: 1 }, homeTeam: a, awayTeam: b, playerTeamId: s.playerTeam, seed: 777 + i * 13 });
    E.simulateToEnd(m);
    const res = E.buildMatchResult(m);
    const r = MO.buildMomentum(res.events, { homeId: a.id, awayId: b.id, possession: res.momentum });
    if (i === 0) ok(r.values.length >= 90 + 3 && res.momentum.every((p) => p.poss === "h" || p.poss === "a"), "live result stores per-minute possession for the chart");
    const dh = danger(res.events, a.id), da = danger(res.events, b.id);
    const sum = r.values.reduce((t, v) => t + v, 0);
    if (Math.max(dh, da) > 1.4 * Math.min(dh, da) + 0.5) {
      clear++;
      if (Math.sign(sum) === Math.sign(dh - da)) agree++;
    }
    for (const g of r.goals) {
      goals++;
      const lo = Math.max(0, g.index - 3);
      const win = r.values.slice(lo, g.index + 1);
      const mean = win.reduce((t, v) => t + v, 0) / win.length;
      if ((g.side === "home" && mean > 0) || (g.side === "away" && mean < 0)) goalsOk++;
    }
    // The live bar (eng.momentum history) points the same way as the chart most of the time
    res.momentum.forEach((p, j) => {
      const v = r.values[Math.min(r.values.length - 1, j)];
      if (Math.abs(p.value) > 40 && Math.abs(v) > 0.4) { barN++; if (Math.sign(p.value) === Math.sign(v)) barAgree++; }
    });
  }
  console.log(`  ${N} live matches: ${agree}/${clear} lopsided games lean the right way; ${goalsOk}/${goals} goals sit on the scorer's pressure; live bar agrees ${barAgree}/${barN}`);
  ok(clear > 30 && agree / clear >= 0.9, `momentum leans toward the side with more dangerous events (${agree}/${clear})`);
  ok(goals > 100 && goalsOk / goals >= 0.92, `the spell before a goal shows the scorer's pressure (${goalsOk}/${goals})`);
  ok(barN > 50 && barAgree / barN >= 0.8, `live momentum bar agrees with the report chart (${barAgree}/${barN})`);

  // ── Rating-simulated AI matches (events only, no possession) ──
  let aClear = 0, aAgree = 0, aGoals = 0, aGoalsOk = 0;
  for (let i = 0; i < 200; i++) {
    const a = teams[i % teams.length], b = teams[(i * 3 + 1) % teams.length];
    if (a.id === b.id) continue;
    const res = M.simulateMatch(a.id, b.id, teams);
    const r = MO.buildMomentum(res.events, { homeId: a.id, awayId: b.id });
    const dh = danger(res.events, a.id), da = danger(res.events, b.id);
    const sum = r.values.reduce((t, v) => t + v, 0);
    if (Math.max(dh, da) > 1.4 * Math.min(dh, da) + 0.5) { aClear++; if (Math.sign(sum) === Math.sign(dh - da)) aAgree++; }
    for (const g of r.goals) {
      aGoals++;
      const v = r.values[g.index];
      if ((g.side === "home" && v > 0) || (g.side === "away" && v < 0)) aGoalsOk++;
    }
  }
  console.log(`  200 AI matches: ${aAgree}/${aClear} lean the right way; ${aGoalsOk}/${aGoals} goals on the scorer's side`);
  ok(aClear > 30 && aAgree / aClear >= 0.9, "AI-match momentum leans toward the more dangerous side");
  ok(aGoalsOk / Math.max(1, aGoals) >= 0.85, "AI-match goals sit on the scorer's side of the axis");

  console.log(fails ? `\n${fails} MOMENTUM CHECK(S) FAILED` : "\nALL MOMENTUM CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
