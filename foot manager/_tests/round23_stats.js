// Round 23 — stats and honours of players outside the career's league:
//  • the world's trophies (other leagues' titles, other nations' cups,
//    European wins) on the records of the players who won them (worldTrophies.js)
//  • promoted into a league: its players keep the seasons the world played
//    out for them (careerStats.withWorldHistory at the rollover, careerSince)
//  • leaving the league (relegated, released, sold abroad): the seasons in it
//    are kept (leagueAlumni.js) and shown on their world player screen
//  • a summer tournament's field view: Career totals for players of other
//    leagues (SquadScreen.worldCareerTotals)
//  • the awards race: club seasons carried on week to week (same numbers as a
//    full replay), aged rows and fake names cached — fast in a long career
//   node _tests/round23_stats.js
const path = require("path");
const Module = require("module");
const h = require("./h");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  return origResolve.call(this, req, parent, ...rest);
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/^expo-/.test(request)) return {};
  if (request === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  return origLoad.call(this, request, ...rest);
};

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

(async () => {
  const WS = h.req("src/utils/worldSim.js");
  const WP = h.req("src/utils/worldPlayers.js");
  const AW = h.req("src/utils/awards.js");
  const WT = h.req("src/utils/worldTrophies.js");
  const AL = h.req("src/utils/leagueAlumni.js");
  const IS = h.req("src/utils/intlStats.js");
  const W = h.req("src/utils/world.js");
  const FI = h.req("src/utils/fictional.js");
  const gs = h.req("src/utils/gameState.js");
  const rows = await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL");
  WS.setWorldPool(rows);

  // ── A Championship season, the Premier League played out by the world ──
  let s = await h.worldCareer("ENG2", "Leeds");
  WP.setWorldContext(s);
  const races = [];
  let mid = null;
  for (let i = 0; i < 80; i++) {
    const r = h.playWeek(s, { keepJob: true });
    s = r.s;
    if (s.currentWeek % 5 === 0) {
      const t = Date.now();
      AW.computeSeasonAwards(s);
      races.push(Date.now() - t);
    }
    if (s.currentWeek === 20) mid = s;
    if (r.ended) break;
  }

  console.log("== the awards race: club seasons carried on, not replayed");
  const plKey = "ENG1";
  const club = s.world.leagues[plKey].teams.find((id) => s.world.teams[id]?.dbId != null);
  const carried = JSON.stringify(WS.clubSeason(mid, club, mid.currentSeason));
  const later = WS.clubSeason(s, club, s.currentSeason);
  WS.setWorldPool(rows); // (a fresh pool: every cache empty)
  const fresh = WS.clubSeason(s, club, s.currentSeason);
  ok(JSON.stringify(later) === JSON.stringify(fresh), `carried on week by week = played out from scratch (${s.world.teams[club].name}: ${fresh.played} matches)`);
  WS.setWorldPool(rows);
  ok(JSON.stringify(WS.clubSeason(mid, club, mid.currentSeason)) === carried, "…and a season handed out earlier is left as it was");
  const raw = WS.worldPool().byId.get(Object.keys(fresh.players)[0]);
  ok(WS.agedPoolRow(raw, 2) === WS.agedPoolRow(raw, 2) && WS.agedPoolRow(raw, 2).overall === WP.ageDbRow(raw, 2).overall && WS.agedPoolRow(raw, 0) === raw, "aged pool rows: one object per row and season, the same figures as ageDbRow");
  ok(FI.fakePlayerName("B. Saka", "England") === FI.fakePlayerName("B. Saka", "England") && FI.fakePlayerName("Bukayo Saka", "England").split(" ").pop() === FI.fakePlayerName("B. Saka", "England").split(" ").pop(), "fake names: cached, still seeded by the surname");
  const weekly = races.slice(1);
  console.log(`  race every 5 weeks: ${races.join(" ")} ms`);
  ok(Math.max(...weekly) < 900, `the race stays quick as the season goes on (max ${Math.max(...weekly)} ms after the first)`);

  console.log("== the world's trophies on its players' records");
  const plChamp = W.leagueTable(s, plKey)[0];
  const plTable = s.world.leagues[plKey];
  ok(plTable.played >= W.totalRounds(plTable.teams.length), `the ${s.world.meta[plKey].name} is over (${plTable.played} rounds): champions ${s.world.teams[plChamp.id].name}`);
  const champSeason = WS.clubSeason(s, plChamp.id, s.currentSeason);
  const champPid = Object.entries(champSeason.players).sort((a, b) => b[1].ap - a[1].ap)[0][0];
  const benchPid = Object.entries(champSeason.players).find(([, t]) => t.ap === 0)?.[0];
  const titleId = `${s.currentSeason}|league|${plChamp.id}|${s.world.meta[plKey].name.toLowerCase()}`;
  ok(!!s.worldTrophies?.[titleId], "filed the week the league ended (worldTrophies)");
  const hon = WT.worldTrophiesOf(s, champPid);
  ok(hon.some((x) => x.kind === "league" && x.season === s.currentSeason && String(x.teamId) === String(plChamp.id) && /champions/.test(x.name)), `a regular of the champions has it: "${hon[0]?.name}" (${hon[0]?.teamName})`);
  ok(!benchPid || !WT.worldTrophiesOf(s, benchPid).some((x) => x.key === titleId), "nobody who didn't play gets a medal");
  const otherLeagues = Object.values(s.worldTrophies || {}).filter((r) => r.kind === "league");
  ok(otherLeagues.length >= 10 && otherLeagues.every((r) => r.p.length >= 11), `every other league's champions (${otherLeagues.length} titles, each with a squad)`);
  const cups = Object.values(s.worldTrophies || {}).filter((r) => r.kind === "cup");
  ok(cups.length >= 3, `other nations' cups (${cups.length}: ${cups.slice(0, 3).map((c) => c.name).join(", ")})`);
  const again = WT.awardWorldTrophies(s, s);
  ok(again === s, "idempotent: nothing filed twice");
  ok(WT.allClubTrophies({ ...s, playerTrophies: { [champPid]: [{ key: titleId, season: 1, name: "x" }] } }, champPid).filter((x) => x.key === titleId).length === 1, "a win both records know of shows once");

  console.log("== promoted: the new league's players keep their world seasons");
  // Top of the table: promoted
  s = { ...s, league: s.league.map((e) => (e.teamId === s.playerTeam ? { ...e, points: 200, won: 46 } : e)) };
  const leaving = s.teams.filter((t) => !t.guest && t.id !== s.playerTeam);
  const before = WS.clubSeason(s, plChamp.id, 1).players[champPid];
  const s2 = await h.nextSeason(s);
  WP.setWorldContext(s2);
  ok(s2.world.userLeague === plKey && s2.currentSeason === 2, "promoted into the top flight");
  let champ = null;
  for (const t of s2.teams) for (const p of t.players || []) if (String(p.id) === champPid) champ = p;
  const line = champ?.compStats?.[1]?.find((l) => String(l.t) === String(plChamp.id));
  ok(!!line && line.ap === before.ap && line.g === before.g && line.est && line.sim, `his season 1 at ${s2.world.teams[plChamp.id].name}: ${line?.ap} apps, ${line?.g} goals (as the world played it)`);
  ok(champ?.careerSince === 2, "careerSince: the seasons before it stay the world's");
  const rowsOf = IS.careerTables(champ, null).seasonRows;
  ok(rowsOf.some((r) => r.season === 1 && r.totals.ap === before.ap), "…in his Season Stats");
  ok(WT.allClubTrophies(s2, champPid).some((x) => x.key === titleId), "…and the title he won as a world player in his Honours");

  console.log("== left the league: the seasons in it are kept");
  const gone = leaving.flatMap((t) => t.players || []).find((p) => (p.compStats?.[1] || []).some((l) => l.ap > 5) && !s2.teams.some((t) => (t.players || []).some((x) => x.id === p.id)));
  ok(!!gone, `a player of a club left behind in the second tier (${gone?.name})`);
  const rec = s2.leagueAlumni?.[String(gone?.id)];
  // League lines match his own; the filed record may also carry the cup games the world simulated for his club
  const leagueAps = (ls) => (ls || []).filter((l) => l.k === "L").reduce((n, l) => n + (l.ap > 0 ? l.ap : 0), 0);
  ok(!!rec && rec.s === 1 && leagueAps(rec.cs?.[1]) === leagueAps(gone.compStats[1]) && leagueAps(gone.compStats[1]) > 5, "his record in the league is filed (leagueAlumni)");
  const asWorld = WS.worldSimPlayer(s2, { id: gone.id, name: gone.name, position: gone.position, teamId: gone.teamId, statistics: {} });
  const goneRows = IS.careerTables(asWorld, null).seasonRows;
  ok(goneRows.some((r) => r.season === 1 && r.totals.ap > 5), `as a world player his season 1 in the league still shows (${goneRows.filter((r) => r.season === 1).map((r) => r.totals.ap).join("+")} apps)`);
  const s1ap = goneRows.filter((r) => r.season === 1).reduce((n, r) => n + r.totals.ap, 0);
  const filedAp = (rec?.cs?.[1] || []).reduce((n, l) => n + (l.ap > 0 ? l.ap : 0), 0);
  ok(s1ap === filedAp, `…counted once, cup games included (${s1ap} shown, ${filedAp} filed)`);
  const back = AL.withAlumni(s2, { id: gone.id, compStats: { 1: [gone.compStats[1][0]] } });
  ok((back.compStats[1] || []).length === (rec.cs[1] || []).length, "coming back: his lines are laid in once (no doubles)");
  // Only actions that move players file anyone; a loaded save files nobody
  ok(AL.noteLeavers(s2, { ...s2, teams: [] }, { type: "LOAD_GAME" }).leagueAlumni === s2.leagueAlumni, "a loaded save isn't a departure");
  const capped = AL.noteLeavers(
    { ...s2, teams: [{ id: "x", players: Array.from({ length: AL.ALUMNI_CAP + 20 }, (_, i) => ({ id: `z${i}`, compStats: { 2: [{ t: "x", k: "L", ap: 1 }] } })) }] },
    { ...s2, teams: [], leagueAlumni: {} },
    { type: "TRANSFER_PLAYER" },
  );
  ok(Object.keys(capped.leagueAlumni).length === AL.ALUMNI_CAP, `kept small: at most ${AL.ALUMNI_CAP} players`);

  console.log("== a summer tournament's field view: other leagues' players have careers");
  const SQ = h.req("src/screens/SquadScreen.js");
  const ger = rows.filter((r) => r.nationality === "Germany" && !s2.teams.some((t) => (t.players || []).some((p) => String(p.id) === String(r.player_id)))).sort((a, b) => b.overall - a.overall).slice(0, 22);
  const players = ger.map((r) => gs.convertDbPlayerToGamePlayer(r));
  const view = { ...s2, tournamentView: true, clubState: s2 };
  const careers = SQ.worldCareerTotals(view, players);
  const withApps = [...careers.values()].filter((t) => t.appearances > 0);
  ok(withApps.length >= 15, `${withApps.length} of ${players.length} Germans from other leagues show their club careers (apps, goals, form)`);
  ok(withApps.every((t) => t.form > 4 && t.form < 10), "…with a career form for the badge");
  ok(SQ.worldCareerTotals(s2, players).size === 0, "the club's own squad screen (no tournament) is as before");

  console.log(fails ? `\n${fails} check(s) FAILED` : "\nall round 23 stats checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
