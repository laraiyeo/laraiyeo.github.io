// Round 20 (issues_additions.txt):
//  • The transfer market's players age every January (the list is rebuilt)
//  • Buttons after a match: background work waits for the manager to stop tapping
//  • Breaking a sponsor costs a little more than what is left on the deal
//  • A recovery week sets its own pace: no intensity on top of it
//  • Tactics conditions: several actions at once (one of each kind)
//  • Golden Ball World Cup bonus only for the winning squad; club trophies on
//    the players' records
//  • The Club World Cup: the club's whole squad travels
//   node _tests/round20.js
const fs = require("fs");
const path = require("path");
const h = require("./h");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

(async () => {
  const gs = h.req("src/utils/gameState.js");
  const A = gs.gameActions;

  // ── 1. The world ages in January: the market list follows ────────────────
  console.log("== the transfer market ages every January");
  {
    const WP = h.req("src/utils/worldPlayers.js");
    const rows = await h.q("SELECT * FROM players WHERE age >= 33 AND age <= 35 ORDER BY overall DESC LIMIT 40");
    const base = { playerTeam: "1", currentSeason: 1, currentWeek: 20, lastAgedYear: 2025, world: null };
    WP.setWorldContext(base);
    const before = new Map(WP.worldRows(rows.map((r) => ({ ...r })), { keepRetired: true }).map((r) => [String(r.player_id), r]));
    WP.setWorldContext({ ...base, currentWeek: 22, lastAgedYear: 2026 });
    const after = WP.worldRows(rows.map((r) => ({ ...r })), { keepRetired: true });
    const older = after.filter((r) => before.get(String(r.player_id)) && r.age === before.get(String(r.player_id)).age + 1);
    ok(older.length === after.length && after.length > 0, `every database player a year older after New Year (${older.length}/${after.length})`);
    ok(after.some((r) => r.overall < before.get(String(r.player_id)).overall), "veterans' overall falls with it");
    const market = src("src/screens/TransferScreen.js");
    ok(/\[state\.currentSeason, realNames, state\.playerTeam, worldYearsOf\(state\)\]/.test(market), "the market list is rebuilt when the year turns");
    ok(/\[worldYearsOf\(state\)\]/.test(src("src/screens/ScoutScreen.js")), "… and so is the scouting pool");
  }

  // ── 2. Background work waits for the taps to stop ─────────────────────────
  console.log("== background work waits until the manager stops tapping");
  {
    const I = h.req("src/utils/idle.js");
    let ran = 0;
    I.noteTouch();
    const cancel = I.whenIdle(() => ran++, { quiet: 120, step: 20 });
    await new Promise((r) => setTimeout(r, 60));
    I.noteTouch(); // a tap: the clock starts again
    await new Promise((r) => setTimeout(r, 90));
    ok(ran === 0, "a tap holds the job back");
    await new Promise((r) => setTimeout(r, 120));
    ok(ran === 1, "then it runs once the screen is left alone");
    cancel();
    let forced = 0;
    const stop = setInterval(() => I.noteTouch(), 10);
    I.whenIdle(() => forced++, { quiet: 500, maxWait: 80, step: 20 });
    await new Promise((r) => setTimeout(r, 160));
    clearInterval(stop);
    ok(forced === 1, "a save still lands on a screen that is never left alone (maxWait)");
    const gc = src("src/context/GameContext.js");
    ok(/whenIdle\(\s*\(\) => \{\s*try \{\s*computeSeasonAwards/.test(gc) && /quiet: 4000/.test(gc), "the awards warm-up waits for 4 s without a tap");
    ok(/whenIdle\(\(\) => \{\s*task = InteractionManager\.runAfterInteractions\(\(\) => runSave\(\)\);\s*\}, \{ quiet: 2500, maxWait: 15000 \}\)/.test(gc), "the autosave waits for 2.5 s without a tap (15 s at most)");
    ok(/onStartShouldSetResponderCapture=\{noteTouchCapture\}/.test(src("App.js")), "the app root reports every touch");
  }

  // ── 3. Breaking a sponsor ─────────────────────────────────────────────────
  console.log("== breaking a sponsorship");
  {
    const SP = h.req("src/utils/sponsors.js");
    const matches = Array.from({ length: 38 }, (_, i) => ({ id: `m${i}`, week: i + 1, season: 1 }));
    const st = (week) => ({ currentSeason: 1, currentWeek: week, matches });
    const weekly = { slot: "shirt", pay: "weekly", amount: 100000, seasons: 3, seasonsLeft: 3 };
    const early = SP.sponsorBreakCost(st(1), weekly);
    const later = SP.sponsorBreakCost(st(30), { ...weekly, seasonsLeft: 2 });
    ok(early.cost > early.remaining && early.cost >= Math.round(early.remaining * 1.09), `more than what is left (${early.cost} for ${early.remaining} still due)`);
    ok(later.cost < early.cost, `cheaper as the deal runs down (${early.cost} → ${later.cost})`);
    const lump = { slot: "shirt", pay: "weekly", amount: 100000, seasons: 2, seasonsLeft: 2, upfront: true, upfrontTotal: 7000000 };
    const u1 = SP.sponsorBreakCost(st(1), lump);
    const u2 = SP.sponsorBreakCost(st(19), { ...lump, seasonsLeft: 1 });
    ok(u1.cost >= 7000000 * 1.2 && u1.premium > early.premium, `a paid-up-front deal: the unearned money back and more (${u1.cost} of 7,000,000)`);
    ok(u2.cost < u1.cost && u2.cost > 0, `… less once some of it has been earned (${u2.cost})`);
    ok(SP.sponsorBreakCost(st(38), { ...weekly, seasonsLeft: 1 }).cost > 0, "never quite free at the very end");
    let s = await h.career("Premier League", "Brentford");
    s = { ...s, sponsors: [{ ...weekly, id: "sp1", name: "Acme", type: "shirt", signedSeason: 1, signedWeek: 1 }] };
    const cost = SP.sponsorBreakCost(s, s.sponsors[0]).cost;
    const budget = s.teams.find((t) => t.id === s.playerTeam).budget;
    const after = gs.gameReducer(s, { type: "END_SPONSOR", payload: { slot: "shirt" } });
    ok(!after.sponsors.length && Math.round(budget - after.teams.find((t) => t.id === s.playerTeam).budget) === cost, `ending it charges that (${cost})`);
    ok(/sponsorBreakCost/.test(src("src/screens/SponsorsScreen.js")), "the Sponsors screen shows the same cost");
  }

  // ── 4. Recovery week ──────────────────────────────────────────────────────
  console.log("== a recovery week sets its own pace");
  {
    const F = h.req("src/utils/fitness.js");
    const light = F.recoveryOptions({ intensity: "light", focus: "recovery" });
    const hard = F.recoveryOptions({ intensity: "hard", focus: "recovery" });
    const lightOnly = F.recoveryOptions({ intensity: "light" });
    ok(light.recovery === hard.recovery && light.fade === hard.fade && light.load === 0, "intensity doesn't apply on top of a recovery focus");
    ok(light.recovery < 1.22 * 1.3 - 0.01 && light.recovery > lightOnly.recovery, `no stacking: ×${light.recovery.toFixed(2)} (light alone ×${lightOnly.recovery.toFixed(2)}; it used to be ×${(1.22 * 1.3).toFixed(2)})`);
    // An all-out XI on a recovery week, the same XI every week: legs still go
    const allOut = F.tacticalDrainMult({ mentality: "all_out" }, 50);
    let p = { fitness: 100, fatigue: 0, age: 26, position: "MID", physical: 70 };
    for (let w = 0; w < 10; w++) {
      const d = F.matchDrain(p, 90, allOut);
      p = { ...p, fitness: Math.max(F.FITNESS_FLOOR, p.fitness - d), fatigue: Math.min(F.MAX_FATIGUE, p.fatigue + F.matchLoad(d)) };
      p = F.recoverPlayer(p, 7, light);
    }
    ok(p.fitness <= 80, `all out every week still wears the XI down on recovery weeks (${p.fitness}% at kick-off after 10 games)`);
    const tr = src("src/screens/TrainingScreen.js");
    ok(/disabled=\{restWeek\}/.test(tr) && /testID="training-intensity-locked"/.test(tr), "the Training screen locks intensity on a recovery week");
    const T = h.req("src/utils/training.js");
    ok(/focusSetsIntensity\(t\.focus\) \? TRAINING_INTENSITY\.light/.test(src("src/utils/training.js")) && T.TRAINING_FOCUS.recovery.attrs.length === 0, "and trains like a light week (no development)");
  }

  // ── 5. Conditions with several actions ────────────────────────────────────
  console.log("== tactics conditions: several actions at once");
  {
    const P = h.req("src/utils/matchPlan.js");
    const r = P.makeRule("losing1", 60, [
      { type: "mentality", value: "all_out" },
      { type: "preset", value: P.allPresets([])[0].id },
      { type: "formation", value: "3-4-3" },
      { type: "mentality", value: "offensive" }, // the last of a kind wins
    ]);
    ok(r.actions.length === 3 && r.actions.map((a) => a.type).join(",") === "preset,formation,mentality" && r.actions[2].value === "offensive", `one of each kind, applied preset → shape → mentality (${r.actions.map((a) => `${a.type}:${a.value}`).join(" ")})`);
    const d = P.describeRule(r, []);
    ok(/use .+, switch to 3-4-3 and go/i.test(d), d);
    const legacy = { id: "old", when: "drawing", fromMinute: 0, action: { type: "mentality", value: "positive" } };
    const clean = P.sanitizeRules([legacy]);
    ok(clean.length === 1 && clean[0].actions[0].value === "positive" && !("action" in clean[0]), "old single-action conditions still load");
    // In a match: all three happen at once
    let s = await h.career("Premier League", "Arsenal");
    const me = s.teams.find((t) => t.id === s.playerTeam);
    const opp = s.teams.find((t) => t.id !== s.playerTeam);
    const E = h.req("src/engine/liveMatchEngine.js");
    const fake = { id: "mp1", homeTeam: me.id, awayTeam: opp.id, week: 1, season: 1 };
    const rule = P.makeRule("drawing", 0, [{ type: "formation", value: "3-4-3" }, { type: "mentality", value: "all_out" }, { type: "autoSub", value: false }]);
    const m = E.createLiveMatch({ match: fake, homeTeam: { ...me, matchTriggers: [rule] }, awayTeam: opp, playerTeamId: me.id, seed: 7, tactics: s.tactics });
    for (let i = 0; i < 3; i++) E.stepMinute(m);
    ok(m.home.formation === "3-4-3" && m.home.mentality === "all_out" && m.home.autoSub === false, `formation, mentality and auto subs all changed (${m.home.formation}, ${m.home.mentality}, auto subs ${m.home.autoSub})`);
    const tb = src("src/screens/TacticsBoardScreen.js");
    ok(/picks: \{\}/.test(tb) && /if \(picks\[d\.type\] === val\) delete picks\[d\.type\];/.test(tb) && /makeRule\(draft\.when, draft\.fromMinute, draftActions\)/.test(tb), "the builder keeps one pick per kind and saves them together");
  }

  // ── 6. Trophies on the players' records ───────────────────────────────────
  console.log("== club trophies on the players' records; World Cup bonus for the squad only");
  {
    const PT = h.req("src/utils/playerTrophies.js");
    let s = await h.career("Premier League", "Arsenal");
    const me = s.teams.find((t) => t.id === s.playerTeam);
    const [p1, p2, p3] = me.players;
    const line = (k, n, ap) => ({ t: String(me.id), k, n, ap, g: 0, a: 0 });
    s = {
      ...s,
      cup: { ...(s.cup || {}), season: 1, name: "FA Cup", winner: me.id },
      teams: s.teams.map((t) =>
        t.id !== me.id
          ? t
          : {
              ...t,
              players: t.players.map((p) =>
                p.id === p1.id ? { ...p, compStats: { 1: [line("C", "FA Cup", 4), line("L", "Premier League", 20)] } } : p.id === p2.id ? { ...p, compStats: { 1: [line("L", "Premier League", 25)] } } : p.id === p3.id ? { ...p, compStats: { 1: [line("C", "FA Cup", 0)] } } : p,
              ),
            },
      ),
    };
    const out = PT.awardPlayerTrophies(s);
    const has = (p) => (out.playerTrophies?.[String(p.id)] || []).some((x) => /FA Cup/.test(x.name) && x.season === 1 && String(x.teamId) === String(me.id));
    ok(has(p1) && !has(p2) && !has(p3), "the cup goes to the players who played in it (not the league-only one, not an unused sub)");
    ok(PT.awardPlayerTrophies(out) === out, "handed out once");
    // The league title, once every league game is played
    const done = { ...out, matches: out.matches.map((m) => (m.isCup || m.isEuro ? m : { ...m, played: true })), league: [{ teamId: me.id, points: 99, played: 38 }, ...out.league.filter((r) => r.teamId !== me.id)] };
    const won = PT.awardPlayerTrophies(done);
    const title = (p) => (won.playerTrophies?.[String(p.id)] || []).find((x) => x.kind === "league");
    ok(title(p1) && title(p2) && !title(p3), `the title for those who played in the league (${title(p2)?.name})`);
    ok(/clubTrophies = (state\.playerTrophies|allClubTrophies\(state, player\?\.id\))/.test(src("src/screens/PlayerScreen.js")), "the Player screen's Honours show them");
    ok(/require\("\.\/playerTrophies"\)\.awardPlayerTrophies/.test(src("src/utils/gameState.js")), "handed out after every matchday / week and before the rollover");
    // The Golden Ball World Cup bonus: the squad, not the nation
    const AW = h.req("src/utils/awards.js");
    const club = (id) => ({ id, name: id });
    const pr = (id, nat) => ({ p: { id, name: id, nationality: nat }, team: club("x"), lk: "L1", apps: 30, avg: 7, gl: { L: { g: 1, a: 0 }, C: { g: 0, a: 0 }, E: { g: 0, a: 0 } } });
    const st = { currentSeason: 2, teams: [], matches: [], league: [], world: { leagues: {}, teams: {}, meta: {} }, tournamentHistory: [{ id: "wc26", key: "WC", year: 2026, name: "World Cup", winner: { name: "England", nation: "England" } }], tournamentHonours: { in: [{ tid: "wc26", award: "t_WC_winner" }] } };
    const hon = AW.withGoldenBallHonours(st, [pr("in", "England"), pr("out", "England")]);
    ok(hon[0].honours.some((x) => /World Cup/.test(x.label)) && !hon[1].honours.some((x) => /World Cup/.test(x.label)), "World Cup +50 only for the players in the winning squad");
  }

  // ── 7. The Club World Cup: the whole squad ────────────────────────────────
  console.log("== the Club World Cup takes the whole squad");
  {
    const TO = h.req("src/utils/tournaments.js");
    ok(TO.wholeSquad({ kind: "clubs", auto: true }) && !TO.wholeSquad({ kind: "nations" }), "clubs that qualified: whole squad; nations: 22");
    const s = await h.career("Premier League", "Arsenal");
    const sq = TO.clubTournamentSquad({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, players: t.players.map((p, i) => (i === 0 ? { ...p, loanedOut: true } : p)) } : t)) });
    const size = s.teams.find((t) => t.id === s.playerTeam).players.length;
    ok(sq.length === size - 1 && sq.length > 22, `everyone but the loanee (${sq.length} of ${size})`);
    const home = src("src/screens/tournament/TournamentHomeScreen.js");
    ok(/wholeSquad\(T\) \? <ClubSquadStart/.test(home) && /testID="tournament-club-start"/.test(home), "the Home screen starts it without a 22-man picker");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
