// Round 23 (match / ground / landscape):
//  - the grading meter counts the league's real requirements (not "of 5")
//  - the pre-match assistant explains when a more attacking mentality lowers the win chance
//  - a stand shut for building work offers no seat in the stands view
//  - a match-plan condition that stops holding puts the set-up back as it was
//  - the squad picker (custom team / tournament squads) scrolls in landscape
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const G = h.req("src/utils/grading.js");
const P = h.req("src/utils/matchPlan.js");
const E = h.req("src/engine/liveMatchEngine.js");
const SC = h.req("src/components/stands/standsCamera.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  const me = s.teams.find((t) => t.id === s.playerTeam);
  const opp = s.teams.find((t) => t.id !== me.id);

  console.log("== grading meter: one segment per requirement");
  const g = G.gradingStatus(s);
  const meter = G.promotionMeter(s);
  const lv = g.up || g.stay;
  ok(meter.segments === lv.total && lv.total > 5, `top flight meter: ${meter.filled} of ${meter.segments} (the league has ${lv.total} requirements, not 5)`);
  ok(meter.filled === lv.met, "filled = requirements met");
  ok(["good", "mid", "bad"].includes(meter.tone), `tone ${meter.tone}`);
  for (const lvl of [1, 2, 3]) {
    const n = G.gradingChecks(G.groundStats(s.stadium, s.ground), lvl).length;
    ok(n > 5, `level ${lvl}: ${n} requirements`);
  }
  ok(!/of 5\b/.test(src("src/screens/StadiumScreen.js")) && !/of 5`/.test(src("src/screens/ClubScreen.js")), "no hard-coded \"of 5\" left on the Stadium / Club screens");
  ok(/length: meter\.segments/.test(src("src/screens/StadiumScreen.js")), "the Stadium meter draws one bar per requirement");

  console.log("== mentality and the odds");
  const mk = (ment, boostMe = 0, oppCounter = null) => {
    const team = { ...me, mentality: ment, tactics: { ...(me.tactics || {}), mentality: ment } };
    const m = E.createLiveMatch({ match: { id: "o", week: 1 }, homeTeam: team, awayTeam: opp, playerTeamId: me.id, seed: 1 });
    m.home.strengthBoost = boostMe;
    if (oppCounter != null) m.away.tactics = { ...m.away.tactics, counter: oppCounter };
    return m;
  };
  const winOf = (m) => E.estimateOdds(m).home;
  const deterministic = winOf(mk("positive")) === winOf(mk("positive"));
  ok(deterministic, "the odds are deterministic (no noise between previews)");
  ok(E.mentalityOddsNote(mk("neutral"), "home") === null, "Balanced: nothing to explain");
  // The note appears exactly when going forward costs win chance (rounded, as shown)
  let agree = 0, tried = 0, sawCounter = false, sawStronger = false, example = null;
  for (const boost of [-25, -15, -8, -3, 0, 4, 10]) {
    for (const counter of [false, true]) {
      for (const ment of ["positive", "offensive", "all_out"]) {
        const m = mk(ment, boost, counter);
        const bal = mk("neutral", boost, counter);
        const drop = Math.round(winOf(m) * 100) < Math.round(winOf(bal) * 100);
        const note = E.mentalityOddsNote(m, "home");
        tried++;
        if (!!note === drop) agree++;
        if (note?.reason === "counter") { sawCounter = true; example = example || note; }
        if (note?.reason === "stronger") sawStronger = true;
      }
    }
  }
  ok(agree === tried, `the assistant speaks up exactly when the win chance falls (${agree}/${tried})`);
  ok(sawCounter && sawStronger, "…naming the reason: a counter-attacking side, or a stronger side in an open game");
  ok(example && /counter/i.test(example.text) && /\d+% → \d+%/.test(example.text), `e.g. "${example?.text}"`);
  {
    // A favourite going forward: win chance goes up, no note
    const up = winOf(mk("offensive", 12, false)) > winOf(mk("neutral", 12, false));
    ok(up && E.mentalityOddsNote(mk("offensive", 12, false), "home") === null, "the favourite going forward: win chance rises, nothing to explain");
  }
  const md = src("src/screens/MatchDayScreen.js");
  ok(/mentalityOddsNote\(previewEng, userSide\)/.test(md) && /testID="mentality-odds-note"/.test(md), "pre-match: the note sits under the mentality chips");

  console.log("== stands view: no seat in a stand shut for building");
  const model = { stands: { north: { closed: 0 }, south: { closed: 1 }, east: { closed: 0.5 }, west: { closed: 0 } }, corners: {} };
  const seats = SC.availableSeats(model);
  ok(!seats.some((x) => x.id === "south"), "the shut stand isn't a seat");
  ok(seats.some((x) => x.id === "east" && /part closed/.test(x.sub)), "a half-closed stand still has seats, marked part closed");
  ok(SC.closedStands(model).map((x) => x.id).join() === "south", "closedStands lists it for the seat pill");
  ok(SC.cycleSeat(seats, "north", 1) !== "south" && SC.cycleSeat(seats, "west", -1) !== "south", "‹ › skip it");
  const allShut = SC.availableSeats({ stands: { north: { closed: 1 }, south: { closed: 1 } } });
  ok(allShut.length === 1 && allShut[0].id === "pitchside", "every stand shut → pitchside");
  ok(/testID="stands-closed"/.test(src("src/components/stands/StandsView.js")), "the seat pill says which stands are closed");

  console.log("== match plan: a condition that stops holding is undone");
  const said = [];
  const api = { say: (m, t) => said.push(t), setFormation: E.changeFormation };
  const engine = (rules) => {
    const team = { ...me, mentality: "neutral", tactics: { ...(me.tactics || {}), mentality: "neutral" }, matchTriggers: rules, autoSub: true };
    const m = E.createLiveMatch({ match: { id: "p", week: 1 }, homeTeam: team, awayTeam: opp, playerTeamId: me.id, seed: 3 });
    m.period = "2H";
    m.minute = 61;
    return m;
  };
  const at = (m, h0, a0) => {
    m.score = { home: h0, away: a0 };
    m.minute++;
    return P.runMatchPlan(m, api);
  };
  {
    const m = engine([P.makeRule("losing1", 60, [{ type: "mentality", value: "all_out" }, { type: "autoSub", value: false }])]);
    const pressing0 = m.home.tactics.pressing;
    at(m, 0, 1);
    ok(m.home.mentality === "all_out" && m.home.tactics.mentality === "all_out" && m.home.autoSub === false, "1 down: all-out attack, auto subs off");
    at(m, 1, 1);
    ok(m.home.mentality === "neutral" && m.home.tactics.mentality === "neutral" && m.home.autoSub === true && m.home.tactics.pressing === pressing0, "level again: back to balanced, auto subs back on");
    ok(said.some((t) => /no longer 1 down/.test(t) && /balanced mentality/.test(t)), `commentary: "${said[said.length - 1]}"`);
    at(m, 1, 2);
    ok(m.home.mentality === "all_out", "1 down again: the instruction applies again");
  }
  {
    // A manual change while the rule holds is kept when it ends
    const m = engine([P.makeRule("losing1", 60, { type: "mentality", value: "offensive" })]);
    at(m, 0, 1);
    m.home.mentality = "cautious";
    m.home.tactics = { ...m.home.tactics, mentality: "cautious" };
    at(m, 1, 1);
    ok(m.home.mentality === "cautious", "the manager's own change since isn't undone");
  }
  {
    // Two rules taking over from each other: 1 down → Attacking, 2 down → All-out
    const m = engine([P.makeRule("losing1", 60, { type: "mentality", value: "offensive" }), P.makeRule("losing2", 60, { type: "mentality", value: "all_out" })]);
    at(m, 0, 1);
    ok(m.home.mentality === "offensive", "1 down: attacking");
    at(m, 0, 2);
    ok(m.home.mentality === "all_out", "2 down: all-out");
    at(m, 1, 2);
    ok(m.home.mentality === "offensive", "back to 1 down: attacking (not all-out, not balanced)");
    at(m, 2, 2);
    ok(m.home.mentality === "neutral", "level: balanced, as before any rule");
  }
  {
    // A preset and a shape change come back too
    const m = engine([P.makeRule("winning1", 60, [{ type: "preset", value: "bus" }, { type: "formation", value: "5-4-1" }])]);
    const t0 = { ...m.home.tactics };
    const f0 = m.home.formation;
    at(m, 1, 0);
    ok(m.home.tactics.mentality === "very_defensive" && (m.home.formation === "5-4-1" || f0 === "5-4-1"), `1 up: park the bus in a 5-4-1 (was ${f0})`);
    at(m, 1, 1);
    const same = Object.keys(t0).every((k) => m.home.tactics[k] === t0[k]);
    ok(same && m.home.formation === f0, `level: the old instructions and ${f0} are back`);
  }
  {
    // Red cards don't go away: that rule stays
    const m = engine([P.makeRule("redFor", 0, { type: "mentality", value: "defensive" })]);
    m.home.sentOff = ["x"];
    at(m, 0, 0);
    at(m, 0, 1);
    ok(m.home.mentality === "defensive", "a red-card rule holds for the rest of the match");
  }

  console.log("== landscape: the squad picker scrolls");
  const sb = src("src/screens/customTeam/SquadBuilder.js");
  ok(/const \{ compact, split \} = useScreenSize\(\);/.test(sb), "SquadBuilder reads the screen size");
  ok(/<SplitPanes\s+testID="sb-split"/.test(sb) && /\{toolbarEl\}\s*\{summaryEl\}\s*\{segmentEl\}/.test(sb), "wide landscape: summary, tabs and Confirm in a scrolling left pane, the pool on the right");
  ok(/testID="sb-pinned"[\s\S]{0,120}\{toolbarEl\}\s*\{segmentEl\}/.test(sb) && /testID="sb-summary-scroll"/.test(sb), "narrow landscape: only the title row and tabs stay; the summary scrolls with the list");
  ok(/\{compact \? null : filtersEl\}/.test(sb) && /\{compact \? <View style=\{styles\.filtersInList\}>\{filtersEl\}<\/View> : null\}/.test(sb), "the search / scope / position filters scroll away with the list in landscape");

  console.log(fails ? `\n${fails} round 23 match check(s) FAILED` : "\nall round 23 match checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
