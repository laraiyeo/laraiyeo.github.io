// Yearly aging: players age once per calendar year, in the first week of
// January (not at the season rollover), exactly once across save/load and
// the season boundary; development curve sanity; the squad screen's yearly
// badge window; value/wage recalculated with the change.
const h = require("./h");
const { req, career } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

// Deterministic rng
const seeded = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

(async () => {
  const gs = req("src/utils/gameState.js");
  const AG = req("src/utils/aging.js");
  const MC = req("src/utils/matchContext.js");

  console.log("== calendar");
  ok(AG.newYearOf(1) === 2026 && AG.newYearOf(3) === 2028, "season 1 (2025/26) has its January in 2026");
  const w1 = AG.newYearWeek(1);
  const d = MC.matchDate({ week: w1, season: 1 });
  const dPrev = MC.matchDate({ week: w1 - 1, season: 1 });
  console.log(`  season 1: New Year week ${w1} (${d.toDateString()}); week ${w1 - 1} is ${dPrev.toDateString()}`);
  ok(d.getFullYear() === 2026 && d.getMonth() === 0 && d.getDate() <= 7 && dPrev.getFullYear() === 2025, "the New Year week is the first whose Saturday is in January");
  for (let s = 2; s <= 6; s++) {
    const w = AG.newYearWeek(s);
    const dd = MC.matchDate({ week: w, season: s });
    if (!(dd.getMonth() === 0 && dd.getDate() <= 7 && dd.getFullYear() === AG.newYearOf(s))) ok(false, `season ${s} New Year week ${w} is ${dd.toDateString()}`);
  }
  ok(true, "seasons 2-6: New Year week always lands in the first week of January");

  console.log("== development curve");
  const rng = seeded(7);
  const meanDelta = (age, ovr = 70, pot = 90, n = 400) => avg(Array.from({ length: n }, () => AG.agePlayerOneYear({ id: "x", age, overall: ovr, potential: pot, value: 1e6, wage: 1e4 }, { year: 2026, rng }).yearDelta.ovr));
  const curve = [19, 23, 26, 29, 31, 33, 34, 36].map((a) => [a, meanDelta(a)]);
  console.log("  mean yearly OVR change by age: " + curve.map(([a, m]) => `${a}: ${m.toFixed(2)}`).join(", "));
  const m = Object.fromEntries(curve);
  ok(m[19] > 2 && m[23] > 1, "young players grow");
  ok(Math.abs(m[26]) <= 0.6 && Math.abs(m[29]) <= 0.3, "26-30 is a roughly flat peak");
  ok(m[31] < 0 && m[33] < m[31] && m[34] < m[33] && m[36] < m[34], "decline from 31, speeding up from 33");
  ok(meanDelta(19, 70, 71) <= 1, "growth is capped by potential");
  const p0 = { id: "v", age: 24, overall: 70, potential: 80, value: 5e6, wage: 4e4, pace: 70, physical: 70, shooting: 60, passing: 60, dribbling: 60, defending: 50 };
  const p1 = AG.agePlayerOneYear(p0, { year: 2026, rng });
  ok(p1.age === 25 && p1.yearDelta.age === 1 && p1.yearDelta.year === 2026 && p1.yearDelta.ovr === p1.overall - 70, "yearDelta records +1 age and the OVR change");
  ok(p1.value === AG.valueAfterAging(5e6, p1.yearDelta.ovr, 25) && p1.wage === AG.wageAfterAging(4e4, p1.yearDelta.ovr), "value and wage recalculated with the change (rollover formula)");
  const old = AG.agePlayerOneYear({ ...p0, age: 34, overall: 80, potential: 80 }, { year: 2026, rng: () => 0 });
  ok(old.overall < 80 && old.value < 5e6, "a declining veteran loses value");

  console.log("== career: aging happens in the first week of January, once");
  let s = await career();
  const me = (st) => st.teams.find((t) => t.id === st.playerTeam);
  const ages = (st) => Object.fromEntries(st.teams.flatMap((t) => t.players.map((p) => [p.id, p.age])));
  const answer = (st) => {
    for (const mm of (st.mailbox || []).filter((x) => x.requiresReply && !x.answered && x.season === st.currentSeason))
      st = gs.gameReducer(st, { type: gs.gameActions.ANSWER_MAIL, payload: { id: mm.id, answer: mm.choices?.[0]?.label || "OK" } });
    return st;
  };
  const advance = (st) => gs.gameReducer(answer(st), { type: gs.gameActions.ADVANCE_WEEK });
  const startAges = ages(s);
  const acad0 = (me(s).academyPlayers || []).map((p) => [p.id, p.age]);
  // Jump to the week before New Year (fixtures before it count as played)
  s = { ...s, currentWeek: w1 - 1, matches: s.matches.map((x) => (x.week < w1 - 1 ? { ...x, played: true, homeScore: 1, awayScore: 1 } : x)) };
  ok(s.lastAgedYear == null && AG.lastAgedYear(s) === 2025, "a new career has not been aged for 2026 yet");
  const before = s;
  s = advance(s);
  console.log(`  week ${before.currentWeek} → ${s.currentWeek}; lastAgedYear ${s.lastAgedYear}; agedAt ${JSON.stringify(s.agedAt)}`);
  const a1 = ages(s);
  const ids = Object.keys(startAges).filter((id) => a1[id] != null);
  ok(s.currentWeek === w1 && ids.length > 300 && ids.every((id) => a1[id] === startAges[id] + 1), `every league player is a year older on entering week ${w1}`);
  ok(s.lastAgedYear === 2026 && s.agedAt.season === 1 && s.agedAt.week === w1, "lastAgedYear and agedAt recorded");
  const acad1 = Object.fromEntries((me(s).academyPlayers || []).map((p) => [p.id, p.age]));
  ok(acad0.every(([id, a]) => acad1[id] == null || acad1[id] === a + 1), "academy kids age in January too");
  const mine = me(s).players;
  ok(mine.every((p) => p.yearDelta && p.yearDelta.year === 2026 && p.yearDelta.age === 1), "each of the manager's players carries yearDelta");
  ok(mine.every((p) => AG.showYearBadge(s, p)), "the squad badge shows during the New Year week");
  const deltas = mine.map((p) => p.yearDelta.ovr);
  console.log(`  manager's squad OVR changes: ${deltas.join(" ")}`);
  // Save / load round trip, then the next week: no second birthday, badge gone
  const loaded = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.LOAD_GAME, payload: JSON.parse(JSON.stringify(s)) });
  ok(loaded.lastAgedYear === 2026 && loaded.agedAt?.week === w1, "aging bookkeeping survives save/load");
  ok(me(loaded).players.every((p) => AG.showYearBadge(loaded, p)), "badge still shows after reloading in the same week");
  let s2 = advance(loaded);
  const a2 = ages(s2);
  ok(s2.currentWeek === w1 + 1 && ids.filter((id) => a2[id] != null).every((id) => a2[id] === a1[id]), "the following week nobody ages again");
  ok(!me(s2).players.some((p) => AG.showYearBadge(s2, p)), "badge gone after the first week of January");
  // Weeks later still nothing
  for (let i = 0; i < 3; i++) s2 = advance(s2);
  const a3 = ages(s2);
  ok(ids.filter((id) => a3[id] != null).every((id) => a3[id] === a1[id]), "…nor in the weeks after");

  console.log("== season rollover: no aging at the season close, contracts still tick");
  const contracts = Object.fromEntries(me(s2).players.map((p) => [p.id, p.contract]));
  const preRoll = ages(s2);
  let n = await h.nextSeason(s2);
  const postRoll = ages(n);
  const kept = Object.keys(preRoll).filter((id) => postRoll[id] != null && !String(id).startsWith("rep_"));
  ok(n.currentSeason === 2 && kept.length > 200 && kept.every((id) => postRoll[id] === preRoll[id]), "ADVANCE_SEASON no longer ages anyone (already aged in January)");
  ok(me(n).players.filter((p) => contracts[p.id] >= 2).every((p) => p.contract === contracts[p.id] - 1), "contracts still run down a year at the rollover");
  // Deals that ended (contracts.js): never warned here, so a one-year extension, not 0 years
  ok(me(n).players.filter((p) => contracts[p.id] != null && contracts[p.id] <= 1).every((p) => p.contract === 1), "an expired deal never leaves a player on 0 years");
  ok(n.lastAgedYear === 2026, "lastAgedYear unchanged by the rollover");
  ok(!me(n).players.some((p) => AG.showYearBadge(n, p)), "no badge in the new season's first week");
  // Season 2's New Year
  n = { ...n, currentWeek: AG.newYearWeek(2) - 1 };
  const preNY2 = ages(n);
  n = advance(n);
  const postNY2 = ages(n);
  ok(n.lastAgedYear === 2027 && Object.keys(preNY2).filter((id) => postNY2[id] != null).every((id) => postNY2[id] === preNY2[id] + 1), "season 2's January ages everyone again (2027)");

  console.log("== old saves (no lastAgedYear)");
  {
    // Past January: those saves already aged in the summer → not again this year
    let o = { ...s2 };
    delete o.lastAgedYear;
    delete o.agedAt;
    const pre = ages(o);
    o = advance(o);
    const post = ages(o);
    ok(o.lastAgedYear === 2026 && Object.keys(pre).filter((id) => post[id] != null).every((id) => post[id] === pre[id]), "an old save loaded after January isn't aged twice in a year; the year is pinned");
    // Before January: ages at the New Year as normal
    let e = { ...before };
    delete e.lastAgedYear;
    e = advance(e);
    ok(e.lastAgedYear === 2026, "an old save before January ages at the New Year");
  }

  console.log("== a season that ends before January ages at the close");
  {
    let c = await career();
    const pre = ages(c);
    c = await h.nextSeason(c); // closed at week 1: the January never came
    const post = ages(c);
    const both = Object.keys(pre).filter((id) => post[id] != null);
    ok(c.lastAgedYear === 2026 && both.length > 200 && both.every((id) => post[id] === pre[id] + 1), "aged once at the close (2026)");
    ok(c.agedAt?.season === 2 && c.agedAt?.week === 1 && me(c).players.some((p) => AG.showYearBadge(c, p)), "badge shows in the first week of the new season instead");
    const c2 = advance({ ...c, currentWeek: AG.newYearWeek(2) - 1 });
    ok(c2.lastAgedYear === 2027, "and the next January is 2027's birthday, not a repeat");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall aging checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
