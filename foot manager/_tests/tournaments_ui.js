// Summer tournament screens on the real GameProvider (crash_sweep.js's harness:
// react-dom on a fake DOM, fake clock, sql.js database): the routed screens are
// wrapped exactly as App.js wraps them (TournamentScope.tournamentScreens), then
// every tournament screen is mounted and every control pressed, in each phase:
// the country picker (globe and a continental map), the 22-man squad builder,
// the tournament hub / fixtures / team / squad / tactics / player / match day,
// the final, the past winners. Also: no Transfers tab while a tournament is on.
//   node _tests/tournaments_ui.js
const S = require("./crash_sweep.js");
const { h, A, ctx, quiet } = S;

const TO = h.req("src/utils/tournaments.js");
const TF = h.req("src/utils/tournamentFlow.js");
const TM = h.req("src/utils/tournamentMode.js");
const SQL = h.req("src/utils/tournamentSql.js");
const TS = h.req("src/components/tournament/TournamentScope.js");
const TA = TM.TOURNAMENT_ACTIONS;

let fails = 0;
const ok = (c, m) => {
  quiet.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

// Wrap the routed screens the way App.js does
const files = {
  Home: "src/screens/PortalScreen.js",
  Squad: "src/screens/SquadScreen.js",
  Fixtures: "src/screens/MatchScreen.js",
  Transfers: "src/screens/TransferScreen.js",
  Club: "src/screens/ClubScreen.js",
  Tactics: "src/screens/TacticsBoardScreen.js",
  Player: "src/screens/PlayerScreen.js",
  MatchDetail: "src/screens/MatchDetailScreen.js",
  MatchDay: "src/screens/MatchDayScreen.js",
};
const mods = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, h.req(f)]));
const map = TS.tournamentScreens(Object.fromEntries(Object.entries(mods).map(([k, m]) => [k, m.default])));
for (const m of Object.values(mods)) m.default = map.get(m.default) || m.default;

const has = (testID) => [...S.fibers(S.rootFiber())].some((f) => f.memoizedProps?.testID === testID);
const text = () => S.textOf(S.rootFiber(), 20000);
const G = () => S.game.state;
/** Press a control by testID (false when it isn't on screen). */
async function press(testID, prop = "onPress") {
  const f = [...S.fibers(S.rootFiber())].find((x) => x.type?.__rnHost && x.memoizedProps?.testID === testID && typeof x.memoizedProps[prop] === "function" && !x.memoizedProps.disabled);
  if (!f) return false;
  ctx.action = `${testID}.${prop}`;
  await S.fire(() => f.memoizedProps[prop](S.evt()));
  await S.advance(60);
  await S.answerAlerts();
  return true;
}

async function rowsFor(nations, per = 0) {
  return h.q(SQL.nationalityPlayersSql(nations, per));
}
/** A career in a tournament's phase: pick / squad / play (after `rounds` rounds) / done. */
async function tournamentCareer(base, key, year, phase, { pick, rounds = 0 } = {}) {
  let s = { ...base, tournament: TO.createTournament(base, key, year) };
  if (phase === "pick") return s;
  const e = pick ? s.tournament.entrants.find(pick) : s.tournament.entrants[0];
  s = S.gs.gameReducer(s, { type: TA.PICK, payload: { id: e.id } });
  if (phase === "squad") return s;
  const T = s.tournament;
  const clubs = T.kind === "clubs";
  const own = clubs ? await h.q(`SELECT * FROM players WHERE team_id=${Number(e.dbId) || -1}`) : await rowsFor([e.nation]);
  const pool = TF.poolFromRows(s, own);
  const others = T.entrants.filter((x) => x.id !== e.id);
  const rows = clubs
    ? await h.q(`SELECT * FROM players WHERE team_id IN (${others.map((x) => Number(x.dbId)).filter((x) => x > 0).join(",") || -1})`)
    : await rowsFor(others.map((x) => x.nation), 10);
  s = S.gs.gameReducer(s, { type: TA.START, payload: { squad: TF.autoPick(pool), rows } });
  if (phase === "done") return S.gs.gameReducer(s, { type: TA.SIM, payload: { all: true, force: true } });
  for (let i = 0; i < rounds; i++) {
    const m = TO.userMatchNow(s.tournament);
    if (m) {
      // (a quick result for the manager's match: the engine runs in the match day screen below)
      s = S.gs.gameReducer(s, { type: TA.SIM, payload: { force: true } });
    } else s = S.gs.gameReducer(s, { type: TA.SIM });
  }
  return s;
}

async function visit(label, state, screens) {
  ctx.scenario = label;
  quiet.log(`\n== ${label}`);
  S.base = S.throughSave(state);
  await S.mountApp();
  S.queueTarget = () => {}; // (followed screens are visited explicitly)
  for (const [name, params, check] of screens) {
    const before = S.findings.length;
    await S.explore(name, params, { maxActions: 60 });
    // Re-mount for the checks (explore pressed everything)
    await S.loadBase();
    await S.showScreen(name, params, 999);
    if (check) await check();
    const crashes = S.findings.slice(before).filter((f) => f.kind !== "key" && f.kind !== "color");
    ok(!crashes.length, `${label} / ${name}${crashes.length ? `: ${crashes.map((c) => c.message).join(" | ")}` : ""}`);
  }
  await S.unmountApp();
}

(async () => {
  const t0 = S.wall();
  const base = await h.worldCareer("ENG1", "Arsenal");
  const wcPick = await tournamentCareer(base, "WC", 2026, "pick");
  const wcSquad = await tournamentCareer(base, "WC", 2026, "squad", { pick: (e) => e.name === "England" });
  const wcPlay = await tournamentCareer(base, "WC", 2026, "play", { pick: (e) => e.name === "England" });
  const wcKo = await tournamentCareer(base, "WC", 2026, "play", { pick: (e) => e.name === "England", rounds: 3 });
  const wcDone = await tournamentCareer(base, "WC", 2026, "done", { pick: (e) => e.name === "England" });
  const euroPick = await tournamentCareer(base, "EURO", 2028, "pick");
  const cwcPlay = await tournamentCareer(base, "CWC", 2029, "play", { pick: (e) => e.confed === "UEFA" && e.dbId != null });
  await S.SQLITE.openDatabaseAsync();
  S.installFakeClock();
  quiet.log(`careers built in ${((S.wall() - t0) / 1000).toFixed(1)} s`);

  const T = wcPlay.tournament;
  const next = TO.userMatchNow(T);
  const eng = T.teams.find((t) => t.id === T.userId);
  const homeBased = T.teams.find((t) => t.id !== T.userId && t.players.some((p) => p.club === "Home-based")) || T.teams[1];

  await visit("World Cup: pick a nation", wcPick, [
    ["Home", undefined, async () => {
      ok(has("tournament-picker") && has("tournament-map") && has("nation-slider"), "picker: the globe and the flag strip");
      ok(!has("tab-Transfers") && has("tab-Home"), "no Transfers tab in tournament mode");
      ok(/Pick Nation/.test(text()), "the dock: Pick Nation");
      const br = wcPick.tournament.entrants.find((e) => e.name === "Brazil");
      ok(await press(`nation-card-${br.id}`), "a flag on the strip can be tapped");
      ok(/Lead Brazil/.test(text()), "… it selects Brazil (Lead Brazil)");
      ok(await press("picker-confirm") && G().tournament.phase === "squad" && G().tournament.userId === br.id, "Lead Brazil → the squad step");
    }],
    ["Squad", undefined, async () => ok(has("tournament-waiting-squad"), "Squad tab: pick a nation first")],
    ["Transfers", undefined, async () => ok(has("tournament-waiting-transfers"), "Transfers (if open): the window is closed")],
    ["TournamentHistory", { key: "WC" }],
  ]);
  await visit("EURO: a map of Europe", euroPick, [["Home", undefined, async () => ok(has("tournament-map") && has("nation-card-" + euroPick.tournament.entrants[0].id), "picker: the continent and its nations")]]);
  await visit("World Cup: name the 22", wcSquad, [
    ["Home", undefined, async () => {
      for (let i = 0; i < 40 && !has("tournament-squad"); i++) await S.advance(100);
      ok(has("tournament-squad") && has("sb-picked") && has("sb-autofill"), "squad step: the squad builder in selection mode");
      ok(has("sb-scope-mine") && !/Create/.test(text().split("Market")[0] || ""), "… a My club filter, no Create tab");
      await press("sb-autofill");
      ok(/22\s*\/22/.test(text()) || /Confirm squad \(22\)/.test(text()), "auto-pick fills the 22");
      ok(await press("sb-confirm"), "confirm the squad");
      for (let i = 0; i < 60 && G().tournament?.phase !== "play"; i++) await S.advance(100);
      ok(G().tournament?.phase === "play" && G().tournament.teams.length === 48, "… the draw is made and the World Cup starts");
    }],
  ]);
  await visit("World Cup: matchday 1", wcPlay, [
    ["Home", undefined, async () => {
      ok(has("tournament-hub") && has("tournament-next-match") && has("group-" + TO.groupLetter(T.groups.findIndex((g) => g.includes(T.userId)))), "hub: next match and our group");
      ok(!has("tab-Transfers"), "still no Transfers tab");
    }],
    ["Fixtures", undefined, async () => ok(has("tournament-fixtures"), "fixtures")],
    ["Club", undefined, async () => ok(has("tournament-team") && has(`tplayer-${eng.players[0].id}`), "the 22 on the Club tab")],
    ["Squad", undefined, async () => ok(/England/.test(text()) || eng.players.some((p) => text().includes(p.name)), "Squad tab: the nation's squad")],
    ["Tactics", undefined],
    ["PlayerDetail", { player: eng.players[0], team: eng, tournament: true }],
    ["PlayerDetail", { player: homeBased.players[homeBased.players.length - 1], team: homeBased }],
    ["MatchDay", { matchId: next.id, tournament: true }, async () => {
      ok(text().includes(T.teams.find((t) => t.id === (next.homeTeam === T.userId ? next.awayTeam : next.homeTeam)).name), "match day: our opponent");
      ok(text().includes(next.venue), `… at a neutral venue (${next.venue})`);
      // Play it: kick off, skip to the end, the result goes to the tournament (not the club)
      const clubMatches = G().matches.filter((m) => m.played).length;
      const ids = [...new Set([...S.fibers(S.rootFiber())].filter((x) => /^press-|^pre-/.test(x.memoizedProps?.testID || "")).map((x) => x.memoizedProps.testID))];
      for (const id of ids) await press(id);
      ok(await press("kick-off"), "kick-off");
      await S.advance(800);
      await press("skip-btn");
      await S.advance(2000);
      await S.answerAlerts();
      await press("instant-result");
      for (let i = 0; i < 30 && !G().tournament.matches.find((m) => m.id === next.id)?.played; i++) await S.advance(500);
      const pm = G().tournament.matches.find((m) => m.id === next.id);
      ok(pm?.played && pm.liveSimulated, `the match is played on the engine (${pm?.homeScore}-${pm?.awayScore})`);
      ok(G().matches.filter((m) => m.played).length === clubMatches, "… and the club's fixtures are untouched");
    }],
  ]);
  await visit("World Cup: knockout", wcKo, [
    ["Home", undefined, async () => ok(has("tournament-bracket"), "hub: the bracket")],
    ["Fixtures", undefined],
  ]);
  const done = wcDone.tournament;
  const champ = done.teams.find((t) => t.id === done.result.winner.id);
  await visit("World Cup: the final whistle", wcDone, [
    ["Home", undefined, async () => ok(has("tournament-champion") && text().includes(done.result.winner.name), `champions: ${done.result.winner.name}`)],
    ["PlayerDetail", { player: champ.players[0], team: champ, tournament: true }, async () => {
      // Honours tab: winners' medals
      ok(!!(wcDone.tournamentHonours?.[String(champ.players[0].id)] || []).length, "the winners' honours are in the save");
    }],
    ["TournamentHistory", { key: "WC" }, async () => ok(has("history-row-2026") && has("history-row-2022"), "past winners: 2026 (ours) and 2022")],
  ]);
  await visit("Club World Cup", cwcPlay, [
    ["Home", undefined],
    ["Club", undefined],
    ["Squad", undefined],
  ]);

  // Back at the club: the normal Home and the Transfers tab
  const back = S.gs.gameReducer(wcDone, { type: TA.CLOSE });
  await visit("back at the club", back, [["Home", undefined, async () => ok(has("tab-Transfers") && !has("tournament-hub"), "club Home and the Transfers tab again")]]);

  Object.assign(console, quiet);
  const crashes = S.findings.filter((f) => f.kind !== "key" && f.kind !== "color");
  if (crashes.length) {
    console.log(`\nCRASHES (${crashes.length}):`);
    crashes.forEach((f) => console.log(`  [${f.kind}] ${f.scenario} / ${f.screen} / ${f.action}\n      ${f.message}${f.where ? `\n      at ${f.where}` : ""}`));
  }
  console.log(`\n${S.stats.screens} screen visits, ${S.stats.actions} presses`);
  console.log(`\n${fails || crashes.length ? `${fails} FAILED, ${crashes.length} crashes` : "all passed"} (${((S.wall() - t0) / 1000).toFixed(1)} s)`);
  process.exit(fails || crashes.length ? 1 : 0);
})().catch((e) => {
  Object.assign(console, quiet);
  console.error(e);
  process.exit(1);
});
