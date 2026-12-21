// Club events, mail sheet and globe fixes.
//  • Every club-event choice does what it says (the academy prodigy really
//    joins the academy, the injury scare can injure the named player, fan
//    events move fan mood…), money is scaled to the league, and an outcome
//    card follows the decision.
//  • Mail sheet: the reply area scrolls inside the sheet, so a tall header
//    plus many choices can't push it out of the bubble.
//  • Globe: keeps the drag (any direction) and locks the page scroll.
//  • Awards info sheet scrolls.
const { req, career } = require("./h");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const src = (f) => fs.readFileSync(path.join(root, f), "utf8");

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};

(async () => {
  const gs = req("src/utils/gameState.js");
  const A = gs.gameActions;
  const R = gs.gameReducer;
  const EV = req("src/utils/randomEvents.js");
  const AC = req("src/utils/academy.js");

  let s = await career("Premier League", "Tottenham");
  const mine = (st) => st.teams.find((t) => t.id === st.playerTeam);
  // rollRandomEvent picks at random: roll until the wanted template comes up
  const rollOf = (st, id) => {
    for (let i = 0; i < 4000; i++) {
      const ev = EV.rollClubEvent(st);
      if (ev?.id === id) return ev;
    }
    return null;
  };

  console.log("== the academy prodigy joins the academy");
  const ev = rollOf(s, "youth_prodigy");
  ok(!!ev && ev.prospect?.age === 14, `the event carries the actual 14-year-old (${ev?.prospect?.name}, ${ev?.prospect?.position}, pot ${ev?.prospect?.academyPotential})`);
  ok(ev.body.includes(ev.prospect.name), "and names him in the text");
  const before = mine(s).academyPlayers.length;
  const budget0 = mine(s).budget;
  let s1 = R({ ...s, pendingEvent: ev }, { type: A.RESOLVE_EVENT, payload: { event: ev, choiceIndex: 0 } });
  ok(mine(s1).academyPlayers.length === before + 1, `academy ${before} → ${mine(s1).academyPlayers.length}`);
  ok(mine(s1).academyPlayers.some((p) => p.name === ev.prospect.name && p.age === 14), "he's in the academy at 14");
  ok(mine(s1).budget === budget0 + ev.choices[0].effect.money && ev.choices[0].effect.money < 0, `paid ${ev.choices[0].effect.money}`);
  ok(s1.pendingEvent === null, "the event is cleared");
  ok(s1.eventOutcome?.lines?.some((l) => l.includes("joins the academy")), `outcome card: ${JSON.stringify(s1.eventOutcome?.lines)}`);
  ok(R(s1, { type: A.CLEAR_EVENT_OUTCOME }).eventOutcome === null, "OK closes the outcome card");
  const pass = R({ ...s, pendingEvent: ev }, { type: A.RESOLVE_EVENT, payload: { event: ev, choiceIndex: 1 } });
  ok(mine(pass).academyPlayers.length === before && mine(pass).budget === budget0, "passing costs nothing and signs nobody");

  console.log("== a full academy: the weakest unlocked prospect makes way");
  const cap = AC.academyCapacity(s.facilities?.youthAcademy?.level || 1);
  const filler = AC.generateAcademyPlayers(cap, 1).map((p, i) => ({ ...p, id: `f${i}`, academyPotential: 50 + i, locked: i === 0 ? false : i < 3 ? false : true }));
  const full = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, academyPlayers: filler } : t)) };
  const evFull = EV.personaliseEvent(full, { ...ev, prospect: undefined, body: "" });
  ok(/full/.test(evFull.body) && evFull.body.includes(filler[0].name), "the event says who would make way");
  const sFull = R(full, { type: A.RESOLVE_EVENT, payload: { event: evFull, choiceIndex: 0 } });
  ok(mine(sFull).academyPlayers.length === cap && !mine(sFull).academyPlayers.some((p) => p.id === "f0"), "still at capacity, the weakest unlocked one released");
  const locked = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, academyPlayers: filler.map((p) => ({ ...p, locked: true })) } : t)) };
  const evLocked = EV.personaliseEvent(locked, { ...ev, prospect: undefined, body: "" });
  ok(/No room/.test(evLocked.choices[0].label), `everyone locked: "${evLocked.choices[0].label}"`);
  const sL = R(locked, { type: A.RESOLVE_EVENT, payload: { event: evLocked, choiceIndex: 0 } });
  ok(mine(sL).budget === mine(locked).budget && mine(sL).academyPlayers.length === cap, "and nothing is charged");

  console.log("== the injury scare names the player and can injure him");
  const inj = rollOf(s, "injury_scare");
  const star = EV.starPlayer(mine(s));
  ok(inj.subject?.id === star.id && inj.body.includes(star.name), `about ${star.name}`);
  const risky = { ...inj, choices: inj.choices.map((c) => (c.effect.injuryRisk ? { ...c, effect: { ...c.effect, injuryRisk: 1 } } : c)) };
  const ri = risky.choices.findIndex((c) => c.effect.injuryRisk);
  const sInj = R(s, { type: A.RESOLVE_EVENT, payload: { event: risky, choiceIndex: ri } });
  const hurt = mine(sInj).players.find((p) => p.id === star.id);
  ok(hurt.injured >= 1 && hurt.injured <= 3, `resting him went wrong: out ${hurt.injured}`);
  const si = inj.choices.findIndex((c) => c.effect.scan);
  const sScan = R(s, { type: A.RESOLVE_EVENT, payload: { event: inj, choiceIndex: si } });
  ok(!(mine(sScan).players.find((p) => p.id === star.id).injured > 0) && sScan.eventOutcome.lines.some((l) => l.includes("Scans clear")), "the scan clears him");

  console.log("== transfer rumour: the named player's morale");
  const tr = rollOf(s, "transfer_rumour");
  const m0 = mine(s).players.find((p) => p.id === tr.subject.id).morale ?? 75;
  const sBack = R(s, { type: A.RESOLVE_EVENT, payload: { event: tr, choiceIndex: 0 } });
  const sSil = R(s, { type: A.RESOLVE_EVENT, payload: { event: tr, choiceIndex: 1 } });
  ok(mine(sBack).players.find((p) => p.id === tr.subject.id).morale > m0, "backing him lifts him");
  ok(mine(sSil).players.find((p) => p.id === tr.subject.id).morale < m0, "silence hurts him");

  console.log("== fans and pitch");
  const fp = rollOf(s, "fan_protest");
  const mood = (st) => Object.values(st.fans?.segments || {}).reduce((a, v) => a + (v.mood ?? 60), 0);
  ok(mood(R(s, { type: A.RESOLVE_EVENT, payload: { event: fp, choiceIndex: 0 } })) > mood(s), "meeting the fans lifts fan mood");
  ok(mood(R(s, { type: A.RESOLVE_EVENT, payload: { event: fp, choiceIndex: 1 } })) < mood(s), "ignoring them lowers it");
  const pr = rollOf(s, "pitch_repairs");
  const withPitch = { ...s, pitch: { ...(s.pitch || {}), condition: 60 } };
  ok(R(withPitch, { type: A.RESOLVE_EVENT, payload: { event: pr, choiceIndex: 0 } }).pitch.condition > 60, "repairs improve the pitch");
  ok(R(withPitch, { type: A.RESOLVE_EVENT, payload: { event: pr, choiceIndex: 1 } }).pitch.condition < 60, "playing on wears it");

  console.log("== every choice of every event does something");
  const seen = new Set();
  for (let i = 0; i < 3000 && seen.size < 12; i++) {
    const e = EV.rollClubEvent(s);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    e.choices.forEach((c, ci) => {
      const out = R({ ...s, pitch: { condition: 60 } }, { type: A.RESOLVE_EVENT, payload: { event: e, choiceIndex: ci } });
      const passive = Object.keys(c.effect || {}).length === 0;
      ok(passive || !out.eventOutcome.lines.includes("Nothing changes"), `${e.id} / ${c.label}: ${out.eventOutcome.lines.join("; ")}`);
      ok(!!c.hint || passive, `  has a hint (${c.hint || "none"})`);
    });
  }
  ok(seen.size >= 10, `rolled ${seen.size} different events`);

  console.log("== money is scaled to the league");
  const small = { ...s, _moneyScale: 0.2 };
  const evSmall = EV.personaliseEvent(small, { id: "tv_deal", title: "x", body: "", choices: [{ label: "a", effect: { money: 1_200_000 } }] });
  ok(evSmall.choices[0].effect.money < 400_000, `a small club's TV deal is ${evSmall.choices[0].effect.money}`);

  console.log("== ADVANCE_WEEK rolls tailored events");
  ok(/rollClubEvent\(\{ \.\.\.state, currentWeek: state\.currentWeek \+ 1 \}\)/.test(src("src/utils/gameState.js")), "the week roll uses the club's state");
  ok(/OutcomeCard/.test(src("src/components/RandomEventModal.js")) && /choice\.hint/.test(src("src/components/RandomEventModal.js")), "the modal shows hints and the outcome card");

  console.log("== mail replies say what happened");
  const cr = req("src/utils/clubReducer.js");
  const mail = { id: "m1", requiresReply: true, choices: [{ label: "Decline", effect: { trust: -3, fitness: 2 } }, { label: "Kids", effect: { academy: 3 } }] };
  const sm = { ...s, mailbox: [mail, ...(s.mailbox || [])] };
  const a1 = cr.answerMail(sm, "m1", "Decline").mailbox.find((m) => m.id === "m1");
  ok(a1.outcome.some((l) => /fitness/i.test(l)), `fitness change reported: ${a1.outcome.join("; ")}`);
  const a2 = cr.answerMail(sm, "m1", "Kids").mailbox.find((m) => m.id === "m1");
  ok(a2.outcome.some((l) => /Academy/.test(l)), `academy boost reported: ${a2.outcome.join("; ")}`);

  console.log("== mail sheet keeps the reply inside");
  const mb = src("src/screens/MailboxScreen.js");
  ok(/<View style=\{\[styles\.sheetFooter, \{ maxHeight: footerMax \}\]\}[\s\S]{0,120}<ScrollView[^>]*style=\{styles\.footerScroll\}/.test(mb), "the reply area is capped and scrolls");
  ok(/maxHeight: sheetMax/.test(mb) && /insets\.top/.test(mb), "the sheet is sized below the status bar");
  ok(/paddingBottom: Math\.max\(insets\.bottom/.test(mb), "and clears the home indicator / nav bar");

  console.log("== the globe keeps the drag");
  const wm = src("src/components/tournament/WorldMap.js");
  ok(/onPanResponderTerminationRequest: \(\) => !live\.current\.isGlobe/.test(wm), "a parent ScrollView can't take the gesture");
  ok(/onMoveShouldSetPanResponderCapture: \(\) => live\.current\.isGlobe/.test(wm), "it captures moves in any direction");
  ok(/touchAction: "none"/.test(wm), "web: the browser doesn't pan the page");
  ok(/if \(panRef\.current === undefined\)\s*panRef\.current =\s*PanResponder\?\.create/.test(wm) && !/\[isGlobe, R, markers, items, selectedId\]/.test(wm), "the responder is built once (rebuilding it mid-drag killed the gesture)");
  ok(/live\.current = \{ isGlobe, R, selectAt \}/.test(wm), "and reads live values through a ref");
  ok(/lock\(true\)/.test(wm) && /lock\(false\)/.test(wm), "native: the page scroll is locked during the drag");
  const th = src("src/screens/tournament/TournamentHomeScreen.js");
  ok(/scrollEnabled=\{!mapBusy\}/.test(th) && /onGesture=\{setMapBusy\}/.test(th), "the picker locks its ScrollView");
  const geo = req("src/utils/geo.js");
  const g = geo.globe(400, 30, 300, 180, 180);
  ok(Number.isFinite(g.project(10, 20).x), "the globe projects past ±180° longitude (free spinning)");

  console.log("== the Golden Ball info sheet scrolls");
  const aw = src("src/screens/AwardsScreen.js");
  ok(/sheetScroll: \{ flexGrow: 0, flexShrink: 1/.test(aw), "the list shrinks to the sheet and scrolls");
  ok(!/<Pressable style=\{styles\.sheet\}/.test(aw), "the sheet isn't a Pressable (it swallowed drags)");

  console.log(fails ? `\n${fails} FAILED` : "\nall club event checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
