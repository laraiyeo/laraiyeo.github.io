// Settings → Resign & change club (changeClub.js, ChangeClubScreen): the club
// directory by country and league, the random three by specifications
// (country, league, division, squad strength), resigning to a club of the same
// league and to one abroad (the career moves league), the career timeline
// ("Resigned"), what's refused (dismissed, own club), and the screens render.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const CC = h.req("src/utils/changeClub.js");
const FJ = h.req("src/utils/foreignJob.js");
const MC = h.req("src/utils/managerCareer.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  } else if (process.env.V) console.log("  ok", m);
};
const same = (a, b) => String(a) === String(b);

function renderScreen(file, state, props = {}) {
  const path = require("path");
  const Module = require("module");
  const React = require("react");
  const stubDir = path.join(__dirname, "_stubs");
  const origResolve = Module._resolveFilename;
  const origLoad = Module._load;
  Module._resolveFilename = function (r, parent, ...rest) {
    if (r === "react-native") return path.join(stubDir, "react-native.js");
    if (r === "react-native-svg") return path.join(stubDir, "svg.js");
    if (r === "@expo/vector-icons") return path.join(stubDir, "icons.js");
    if (/components[\\/]UI$/.test(r)) return path.join(stubDir, "ui.js");
    if (r === "react-native-safe-area-context" || r === "@react-native-async-storage/async-storage" || /context[\\/]GameContext$/.test(r)) return r;
    return origResolve.call(this, r, parent, ...rest);
  };
  Module._load = function (r, parent, ...rest) {
    if (r === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 30, bottom: 0, left: 0, right: 0 }) };
    if (r === "@react-native-async-storage/async-storage") return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
    if (/utils[\\/]worldFlow$/.test(r)) return { startNextSeason: () => null };
    if (/context[\\/]GameContext$/.test(r)) return { useGame: () => ({ state, dispatch: () => {} }) };
    return origLoad.call(this, r, parent, ...rest);
  };
  const key = path.join(h.root, file);
  delete require.cache[key];
  const origErr = console.error;
  console.error = () => {};
  try {
    const { renderToStaticMarkup } = require("react-dom/server");
    const S = h.req(file).default;
    return renderToStaticMarkup(React.createElement(S, { navigation: { canGoBack: () => true, goBack: () => {}, navigate: () => {}, reset: () => {} }, ...props }));
  } catch (e) {
    return `render error: ${e.message}`;
  } finally {
    console.error = origErr;
    Module._resolveFilename = origResolve;
    Module._load = origLoad;
  }
}

(async () => {
  let s = await h.worldCareer("ENG1", "Tottenham", true);
  for (let i = 0; i < 4; i++) s = h.playWeek(s).s;
  const myId = s.playerTeam;
  const myName = s.teams.find((t) => same(t.id, myId)).name;

  console.log("== the club directory");
  const dir = CC.clubDirectory(s);
  const all = dir.countries.flatMap((c) => c.leagues.flatMap((l) => l.clubs));
  ok(dir.countries.length >= 4, `several countries (${dir.countries.length})`);
  ok(dir.countries[0].country === dir.homeCountry && dir.homeCountry === "England", `the manager's country first (${dir.countries[0].country})`);
  ok(dir.countries[0].leagues[0].own && dir.ownLeague === s.world.userLeague, "own league first, by division");
  ok(dir.countries.every((c) => c.leagues.every((l, i, ls) => i === 0 || ls[i - 1].level <= l.level)), "leagues by division");
  ok(!all.some((c) => same(c.teamId, myId)), "own club not on the list");
  ok(dir.countries[0].leagues[0].clubs.length === s.league.length - 1, `every other club of the league (${dir.countries[0].leagues[0].clubs.length})`);
  ok(all.every((c) => c.name && c.strength > 30 && c.leagueKey && c.country), "every club has a name, a squad rating, a league and a country");
  ok(all.filter((c) => !c.foreign).every((c) => s.teams.some((t) => same(t.id, c.teamId))) && all.filter((c) => c.foreign).every((c) => s.world.teams[String(c.teamId)] && c.leagueKey !== s.world.userLeague), "career clubs vs world clubs");
  ok(dir.countries[0].leagues[0].clubs.every((c, i, cs) => i === 0 || cs[i - 1].position < c.position), "own league in table order");

  console.log("== filters and the random three");
  const spain = dir.countries.find((c) => c.country === "Spain");
  ok(!!spain && spain.leagues.length >= 1, "Spain is there");
  const es = CC.filterClubs(dir, { country: "Spain" });
  ok(es.length && es.every((c) => c.country === "Spain"), `country filter (${es.length})`);
  const lg = spain.leagues[0].key;
  ok(CC.filterClubs(dir, { league: lg }).every((c) => c.leagueKey === lg), "league filter");
  const top = CC.filterClubs(dir, { level: "top" });
  const lower = CC.filterClubs(dir, { level: "lower" });
  ok(top.length && top.every((c) => c.level === 1) && lower.every((c) => c.level > 1) && top.length + lower.length === all.length, `division filter (${top.length} top, ${lower.length} lower)`);
  const strong = CC.filterClubs(dir, { country: "England", strength: "strong" });
  const weak = CC.filterClubs(dir, { country: "England", strength: "weak" });
  const mid = CC.filterClubs(dir, { country: "England", strength: "mid" });
  ok(strong.length && weak.length && mid.length && Math.min(...strong.map((c) => c.strength)) >= Math.max(...mid.map((c) => c.strength)) && Math.min(...mid.map((c) => c.strength)) >= Math.max(...weak.map((c) => c.strength)), "squad strength thirds");

  const r1 = CC.randomClubs(s, { country: "Spain" }, 0);
  ok(r1.length === 3 && r1.every((c) => c.country === "Spain"), `three Spanish clubs (${r1.map((c) => c.name)})`);
  ok(new Set(r1.map((c) => c.teamId)).size === 3, "three different clubs");
  ok(new Set(r1.map((c) => c.leagueKey)).size === Math.min(3, spain.leagues.length), "spread over the country's leagues when the league is open");
  ok(r1.every((c, i) => i === 0 || r1[i - 1].strength >= c.strength), "strongest first");
  ok(r1.every((c) => c.note), "each with a note on the club's situation");
  ok(JSON.stringify(CC.randomClubs(s, { country: "Spain" }, 0)) === JSON.stringify(r1), "same filters and seed: same clubs");
  const seen = new Set();
  for (let k = 0; k < 6; k++) CC.randomClubs(s, { country: "Spain" }, k).forEach((c) => seen.add(String(c.teamId)));
  ok(seen.size > 6, `shuffle brings other clubs (${seen.size} over 6 shuffles)`);
  const r2 = CC.randomClubs(s, { league: dir.ownLeague, strength: "strong" }, 1);
  ok(r2.length === 3 && r2.every((c) => c.leagueKey === dir.ownLeague && strong.some((x) => same(x.teamId, c.teamId))), "league + strong squad");
  ok(CC.randomClubs(s, { country: "Nowhere" }, 0).length === 0, "nothing matches: no options");
  ok(CC.clubNote({ played: 10, position: 1, of: 20 }) === "Top of the table" && /relegation/.test(CC.clubNote({ played: 10, position: 19, of: 20 })), "club notes");

  console.log("== resign to a club of the same league");
  ok(CC.canResign(s).ok && !CC.canResign({ ...s, sacked: { teamId: myId } }).ok && !CC.canResign({ ...s, playerTeam: null }).ok, "can resign only from a job he has");
  const target = dir.countries[0].leagues[0].clubs[5];
  const histBefore = (s.managerHistory || []).length;
  let n = R(s, { type: A.TAKE_JOB, payload: { teamId: target.teamId, resign: true } });
  ok(same(n.playerTeam, target.teamId) && !n.sacked, `in charge of ${target.name}`);
  ok(n.world.userLeague === s.world.userLeague && n.league.length === s.league.length, "same league, same table");
  const entry = n.managerHistory[histBefore];
  ok(entry && same(entry.teamId, myId) && entry.left?.reason === "resigned" && entry.left.sacked === false && entry.left.resigned, "the spell ends as a resignation (not a sacking)");
  ok(n.mailbox.some((m) => /You have resigned from/.test(m.subject) && m.subject.includes(myName) && m.body.includes(target.name)), "a mail confirms the resignation");
  ok(n.mailbox.some((m) => m.subject === `Welcome to ${target.name}`), "and the welcome from the new club");
  ok(n.managerTrust === 60 && n.jobStarted.week === s.currentWeek, `fresh board confidence (${n.managerTrust}%)`);
  ok((n.seasonObjectives?.list || []).length > 0 && n.seasonObjectives !== s.seasonObjectives, "new objectives");
  const tl = MC.careerTimeline(n);
  const sp = tl.seasons.flatMap((x) => x.spells).find((x) => same(x.clubId, myId) && x.ended);
  ok(sp && sp.reason === "resigned" && !sp.sacked, `career timeline: resigned, not sacked (${sp && sp.reason})`);
  ok(tl.summary.sackings === 0 && tl.summary.clubs === 2, "a resignation isn't counted as a sacking");
  // Refused: resigning while dismissed, to his own club
  ok(R(s, { type: A.TAKE_JOB, payload: { teamId: myId, resign: true } }) === s, "own club: nothing happens");
  const sackedState = { ...s, sacked: { teamId: myId, offers: [] } };
  ok(R(sackedState, { type: A.TAKE_JOB, payload: { teamId: target.teamId, resign: true } }) === sackedState, "dismissed: no resigning (the Job Centre does it)");
  // The new club's season goes on
  let m = n;
  for (let i = 0; i < 2; i++) m = h.playWeek(m).s;
  ok(m.currentWeek === n.currentWeek + 2 && same(m.playerTeam, target.teamId), "the season carries on at the new club");

  console.log("== resign to a club abroad");
  const abroad = CC.randomClubs(s, { country: "Germany", level: "top" }, 0)[0] || CC.filterClubs(dir, { country: "Germany" })[0];
  ok(!!abroad && abroad.foreign, `a German club (${abroad?.name})`);
  const need = FJ.foreignJobNeeds(s, abroad.teamId);
  ok(need.dbIds.length >= 16, `its league's squads to load (${need.dbIds.length})`);
  const rows = await h.q(`SELECT * FROM players WHERE team_id IN (${need.dbIds.join(",")})`);
  const f = R(s, { type: A.TAKE_JOB, payload: { teamId: abroad.teamId, rows, resign: true } });
  ok(same(f.playerTeam, abroad.teamId) && f.world.userLeague === abroad.leagueKey, `the career moves to the ${f.leagueData.leagueName}`);
  ok(!f.teams.some((t) => same(t.id, myId) && !t.guest), "the old club stays behind in the world");
  const fe = f.managerHistory[histBefore];
  ok(fe && fe.left?.reason === "resigned" && fe.left.sacked === false, "abroad too: the spell ends as a resignation");
  ok(f.mailbox.some((m2) => /You have resigned from/.test(m2.subject)) && f.mailbox.some((m2) => /A new league/.test(m2.subject)), "resignation and new-league mails");
  const me = f.teams.find((t) => same(t.id, f.playerTeam));
  ok(me.players.length >= 18, `a full squad (${me.players.length})`);
  let g = f;
  for (let i = 0; i < 2; i++) g = h.playWeek(g).s;
  ok(g.currentWeek === f.currentWeek + 2, "the season carries on abroad");

  console.log("== screens");
  const st = renderScreen("src/screens/SettingsScreen.js", s);
  ok(st.includes("#settings-change-club") || st.includes("settings-change-club"), "Settings: the Resign & change club row");
  const sst = renderScreen("src/screens/SettingsScreen.js", sackedState);
  ok(!/settings-change-club/.test(sst) && !/render error/.test(sst), "Settings: no row while dismissed");
  const pick = renderScreen("src/screens/ChangeClubScreen.js", s);
  ok(!/render error/.test(pick), `the screen renders (${pick.slice(0, 120)})`);
  ok(/cc-mode-pick/.test(pick) && /cc-mode-random/.test(pick) && /cc-list/.test(pick) && pick.includes(`cc-club-${dir.countries[0].leagues[0].clubs[0].teamId}`), "choose mode: the own league's clubs");
  ok(/cc-country-Spain/.test(pick) && pick.includes(`cc-league-${dir.ownLeague}`), "country and league chips");
  ok(pick.includes(myName), "names the club he'd leave");
  const rnd = renderScreen("src/screens/ChangeClubScreen.js", s, { route: { params: { mode: "random" } } });
  ok(!/render error/.test(rnd) && /cc-roll/.test(rnd) && /cc-country-any/.test(rnd) && /cc-strength-strong/.test(rnd) && /cc-level-top/.test(rnd) && /cc-pool/.test(rnd), "random mode: specifications and the find button");
  const blocked = renderScreen("src/screens/ChangeClubScreen.js", sackedState);
  ok(/cc-blocked/.test(blocked), "dismissed: the screen says to use the Job Centre");
  const src = require("fs").readFileSync(require("path").join(h.root, "src/screens/ChangeClubScreen.js"), "utf8");
  ok(/foreignJobNeeds/.test(src) && /getPlayersForTeams/.test(src) && /resign: true/.test(src), "a club abroad: its league is loaded before the move");
  const app = require("fs").readFileSync(require("path").join(h.root, "App.js"), "utf8");
  ok(/name="ChangeClub"/.test(app), "route registered");

  // Without the world (an old single-league save): its own league only
  const solo = await h.career("Premier League", "Tottenham");
  const sd = CC.clubDirectory(solo);
  ok(sd.countries.length === 1 && sd.countries[0].leagues.length === 1 && sd.countries[0].leagues[0].clubs.length === solo.league.length - 1, "single-league career: its own league");
  const so = CC.randomClubs(solo, { strength: "weak" }, 0);
  ok(so.length === 3 && so.every((c) => !c.foreign), "random works there too");

  if (fails) {
    console.log(`${fails} FAIL`);
    process.exit(1);
  }
  console.log("ALL CHANGE CLUB CHECKS PASSED");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
