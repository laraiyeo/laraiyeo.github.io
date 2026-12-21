// Round 18 (UI): sacked → tap a club abroad → Accept: the modal loads that
// league's squads from the database and the career moves there; the Manager
// Career screen then shows both spells.
//   node _tests/round18_ui.js
const S = require("./crash_sweep.js");
const { h, A, quiet } = S;
S.silent = true;
let fails = 0;
const ok = (c, m) => {
  quiet.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const press = async (testID) => {
  const f = [...S.fibers(S.rootFiber())].find((x) => x.type?.__rnHost && x.memoizedProps?.testID === testID && typeof x.memoizedProps.onPress === "function" && !x.memoizedProps.disabled);
  if (!f) return false;
  await S.fire(() => f.memoizedProps.onPress(S.evt()));
  await S.advance(120);
  return true;
};
const has = (testID) => [...S.fibers(S.rootFiber())].some((x) => x.memoizedProps?.testID === testID);
const text = () => S.textOf(S.rootFiber(), 100000);

(async () => {
  S.installFakeClock();
  S.realClock(() => {});
  let s = await h.worldCareer("ENG1", "Arsenal", true);
  ({ s } = await S.playWeeks(s, 6));
  S.fakeClock();
  const JS = h.req("src/utils/jobSecurity.js");
  const sacked = JS.checkJobSecurity({ ...s, managerTrust: 0 });
  const abroad = (sacked.sacked?.offers || []).find((o) => o.foreign && o.abroad) || (sacked.sacked?.offers || []).find((o) => o.foreign);
  ok(!!abroad, `an offer from abroad (${abroad?.name}, ${abroad?.league})`);
  S.base = S.throughSave(sacked);
  await S.mountApp();
  await S.loadBase();
  await S.showScreen("Home");
  ok(!has("sacked-modal"), "the Job Centre doesn't pop up on its own");
  await S.fire(() => h.req("src/components/jobCentre.js").openJobCentre());
  await S.advance(60);
  ok(has("sacked-modal") && has("job-abroad"), "the Job Centre (from Continue) lists offers abroad");
  ok(text().includes(abroad.league), "with their league");
  ok(await press(`job-${abroad.teamId}`), "tap the club abroad");
  ok(/switches league mid-season/.test(text()), "the confirmation explains the move");
  ok(await press("job-accept"), "accept");
  for (let i = 0; i < 40 && S.game.state.sacked; i++) {
    S.realClock(() => {});
    await new Promise((r) => setTimeout(r, 50));
    S.fakeClock();
    await S.advance(60);
  }
  const st = S.game.state;
  ok(!st.sacked && String(st.playerTeam) === String(abroad.teamId), `in charge of ${abroad.name}`);
  ok(st.world.userLeague === abroad.leagueKey, `the career is in the ${st.leagueData?.leagueName}`);
  const me = st.teams.find((t) => String(t.id) === String(st.playerTeam));
  ok(me && me.players.length >= 18 && st.teams.filter((t) => !t.guest).every((t) => t.players.length >= 16), "every club of the new league has a full squad (loaded from the database)");
  await S.showScreen("ManagerCareer");
  ok(has("manager-career") && has(`career-spell-${abroad.teamId}`) && has(`career-spell-${sacked.playerTeam}`), "Manager Career shows both spells");
  ok(/Sacked/.test(text()) && text().includes(abroad.name), "with the sacking and the new club");
  S.readErrorLog();
  const crashes = S.findings.filter((f) => !["key", "color"].includes(f.kind));
  ok(!crashes.length, `no crashes${crashes.length ? `: ${crashes.map((f) => f.message).join(" | ")}` : ""}`);
  quiet.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  quiet.error ? quiet.error(e) : console.error(e);
  process.exit(1);
});
