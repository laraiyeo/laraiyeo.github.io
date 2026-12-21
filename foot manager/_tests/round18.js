// Round 18:
//  • Settings → Manager Career: the career year by year (clubs, leagues,
//    league finishes, cup / European / play-off runs, trophies, players and
//    awards of the season, sackings, summer tournaments)
//  • Sacked: job offers come from other countries and leagues too; taking
//    one moves the career to that league at once, mid-season
//   node _tests/round18.js
const fs = require("fs");
const path = require("path");
const h = require("./h");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const keep = (s) => ({ ...s, managerTrust: 100 });

(async () => {
  const gs = h.req("src/utils/gameState.js");
  const JS = h.req("src/utils/jobSecurity.js");
  const FJ = h.req("src/utils/foreignJob.js");
  const WS = h.req("src/utils/worldSim.js");
  const WP = h.req("src/utils/worldPlayers.js");
  const WF = h.req("src/utils/weekFlow.js");
  const MC = h.req("src/utils/managerCareer.js");
  const HH = h.req("src/utils/headToHead.js");

  let s = await h.worldCareer("ENG1", "Arsenal");
  WS.setWorldPool(await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL"));
  WP.setWorldContext(s);
  for (let i = 0; i < 12; i++) s = h.playWeek(keep(s)).s;
  WP.setWorldContext(s);
  console.log(`(week ${s.currentWeek})`);

  // ── Job offers from abroad ────────────────────────────────────────────────
  console.log("== job offers");
  const sacked = JS.checkJobSecurity({ ...s, managerTrust: 0 });
  ok(!!sacked.sacked, "the board sacks the manager at zero confidence");
  const offers = sacked.sacked.offers || [];
  const home = offers.filter((o) => !o.foreign);
  const abroad = offers.filter((o) => o.foreign);
  ok(home.length >= 1 && abroad.length >= 2, `offers at home and from other leagues (${home.length} + ${abroad.length})`);
  ok(abroad.every((o) => o.league && o.leagueKey && o.leagueKey !== s.world.userLeague && s.world.teams[String(o.teamId)]), "foreign offers name their league and are clubs of the world");
  ok(new Set(abroad.map((o) => o.leagueKey)).size === abroad.length, "one offer per foreign league");
  ok(abroad.some((o) => o.country && o.country !== s.world.meta[s.world.userLeague].country), "at least one offer from another country");
  ok(!JS.offersStale(sacked), "fresh offers are not stale");
  ok(JS.offersStale({ ...sacked, sacked: { ...sacked.sacked, offers: home } }), "an old save's offers (none from abroad) get refreshed");

  // ── Taking a job abroad ───────────────────────────────────────────────────
  console.log("== a job abroad");
  const pick = abroad.find((o) => o.abroad) || abroad[0];
  const need = FJ.foreignJobNeeds(sacked, pick.teamId);
  ok(need.key === pick.leagueKey && need.dbIds.length >= 16, `the new league's clubs to load (${need.dbIds.length})`);
  const rows = await h.q(`SELECT * FROM players WHERE team_id IN (${need.dbIds.join(",")})`);
  const oldKey = sacked.world.userLeague;
  const oldTable = sacked.league.map((e) => `${e.teamId}:${e.played}/${e.points}`).sort().join(",");
  const oldClub = String(sacked.playerTeam);
  let n = gs.gameReducer(sacked, { type: gs.gameActions.TAKE_JOB, payload: { teamId: pick.teamId, rows } });
  ok(String(n.playerTeam) === String(pick.teamId) && !n.sacked, `in charge of ${pick.name}`);
  ok(n.world.userLeague === pick.leagueKey && n.leagueData.leagueName === n.world.meta[pick.leagueKey].name, `the career's league is now the ${n.leagueData.leagueName}`);
  const ol = n.world.leagues[oldKey];
  ok(ol.fx && ol.res && Object.entries(ol.table).map(([id, r]) => `${id}:${r.p}/${r.pts}`).sort().join(",") === oldTable, "the old league goes back to the world with its real table");
  const lm = n.matches.filter((m) => !m.isCup && !m.isFriendly && !m.isEuro);
  const mine = lm.filter((m) => String(m.homeTeam) === String(n.playerTeam) || String(m.awayTeam) === String(n.playerTeam));
  const T = n.teams.filter((t) => !t.guest).length;
  ok(lm.length === T * (T - 1), `a full fixture list for the new league (${lm.length})`);
  ok(mine.some((m) => m.played) && mine.some((m) => !m.played && m.week >= n.currentWeek), "the club's played rounds keep their results; the rest are to play");
  ok(n.league.find((e) => String(e.teamId) === String(n.playerTeam))?.played > 0, "the league table so far comes from the world");
  ok(!n.teams.some((t) => String(t.id) === oldClub && !t.guest), "the old club left the career's league");
  ok(n.euro == null || n.euro.key || n.euro.skipped, "Europe: the new club's campaign (or none)");
  if (n.euro?.key) ok(n.matches.some((m) => m.isEuro && !m.played && m.season === n.currentSeason), "its remaining European ties are the manager's");
  const me = n.teams.find((t) => String(t.id) === String(n.playerTeam));
  ok(me.players.length >= 18, `a full squad (${me.players.length})`);
  const last = n.managerHistory[n.managerHistory.length - 1];
  ok(String(last.teamId) === oldClub && last.left?.sacked && last.left.league && last.left.p > 0 && last.to?.name === pick.name, "the job history keeps where the manager stood when sacked, and where they went");
  ok(n.mailbox.some((m) => /A new league/.test(m.subject)), "a mail explains the move");

  // Play on: the old league keeps going without the manager
  for (let i = 0; i < 4; i++) n = h.playWeek(keep(n)).s;
  ok(n.world.leagues[oldKey].played > ol.played, "the old league plays on in the world");
  ok(n.league.find((e) => String(e.teamId) === String(n.playerTeam)).played > sacked.league[0].played - 2, "the manager plays the new league's fixtures");

  // ── Manager career timeline ───────────────────────────────────────────────
  console.log("== manager career");
  const tl = MC.careerTimeline(n);
  ok(tl.summary.clubs === 2 && tl.summary.sackings === 1, "two clubs and one sacking");
  ok(tl.summary.countries.length >= (pick.abroad ? 2 : 1), `countries: ${tl.summary.countries.join(", ")}`);
  const cur = tl.seasons[0];
  ok(cur.current && cur.spells.length === 2, "this season has both spells");
  const [a, b] = cur.spells;
  ok(a.clubId === oldClub && a.ended && a.sacked && a.toWeek === sacked.currentWeek && a.p > 0, `the old spell: sacked in week ${a.toWeek}, ${a.p} league games`);
  ok(b.current && b.inProgress && b.fromWeek === sacked.currentWeek && b.league === n.leagueData.leagueName, "the new spell: in progress in the new league");
  ok(a.comps.every((c) => c.status !== "alive"), "the old club's runs read as where they stood when the manager left");
  ok(b.totals.p >= 1, "games since the move count for the new club");
  const careerP = HH.careerTotals(n).competitive.p;
  ok(tl.summary.p === careerP, `career games match the results archive (${careerP})`);
  ok(n.careerResults.list.filter((r) => r.k === "C" || r.k === "E").every((r) => r.r == null || typeof r.r === "string"), "cup and European results keep their round");

  // A season closed: its finish, the club, trophies
  const fake = {
    ...n,
    seasonHistory: [{ season: 0, teamId: oldClub, teamName: "Old", position: 1, points: 90, competition: "Relegation", league: "Test League", level: 1, move: null }],
    awardsHistory: [{ season: 0, leagueName: "Test League", awards: { goldenBoot: [{ playerId: 1, name: "Striker", teamId: oldClub, teamName: "Old" }] } }],
    tournamentHistory: [{ id: "WC_2026", key: "WC", year: 2026, season: 0, name: "World Cup", managed: true, userTeam: { name: "England" }, userResult: "Winners", winner: { name: "England" } }],
    careerResults: { ...n.careerResults, list: [{ s: 0, w: 3, d: 0, id: 1, k: "C", n: "Test Cup", o: "9", h: 1, f: 2, a: 1, t: oldClub, r: "Final" }, ...n.careerResults.list] },
    cupHistory: [{ season: 0, name: "Test Cup", winner: oldClub }],
  };
  const tl2 = MC.careerTimeline(fake);
  const s0 = tl2.seasons.find((x) => x.season === 0);
  ok(!!s0 && s0.spells[0]?.pos === 1 && s0.spells[0].qualified == null, "a past season: the title, and no 'Qualified for the Relegation'");
  ok(s0.trophies.some((t) => t.kind === "league") && s0.trophies.some((t) => t.name === "Test Cup") && s0.trophies.some((t) => t.kind === "tournament"), "trophies: league, cup and summer tournament");
  ok(s0.spells[0].comps.find((c) => c.name === "Test Cup")?.label === "Winners", "a cup won reads Winners");
  ok(s0.awards.some((x) => x.award === "Golden Boot" && x.rank === 1), "the season's awards of the manager's players");
  ok(s0.tournaments.length === 1 && s0.tournaments[0].result === "Winners", "summer tournaments the manager took charge of");
  ok(tl2.summary.titles === 1 && tl2.summary.trophies >= 3, "career trophy count");

  // ── Screens ───────────────────────────────────────────────────────────────
  console.log("== screens");
  const settings = src("src/screens/SettingsScreen.js");
  ok(/navigate\("ManagerCareer"\)/.test(settings) && /settings-manager-career/.test(settings), "Settings has a Manager Career button");
  const app = src("App.js");
  ok(/name="ManagerCareer"/.test(app) && /import ManagerCareerScreen/.test(app), "the screen is in the navigator");
  const scr = src("src/screens/ManagerCareerScreen.js");
  ok(/careerTimeline/.test(scr) && /Summer tournaments/.test(scr) && /Season awards/.test(scr) && /Sacked/.test(scr), "the screen shows spells, awards, tournaments and sackings");
  const modal = src("src/components/SackedModal.js");
  ok(/foreignJobNeeds/.test(modal) && /getPlayersForTeams/.test(modal) && /Job offers abroad/.test(modal) && /rows/.test(modal), "the sacked modal lists offers abroad and loads their league before the move");
  ok(/teamColor=\{t\?\.teamColor \|\| o\.color\}/.test(modal), "a foreign club's badge comes from the world");

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
