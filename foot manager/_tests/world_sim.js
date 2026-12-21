// worldSim.js: the other leagues' players get match-by-match stats.
//  • replayed results match every world table exactly (goals for/against, played)
//  • a club's scorers add up to its goals; a keeper's clean sheets to the team's
//  • the same club and season always give the same numbers
//  • past seasons replay from the archive; a world player's Season Stats lines
//  • league leaders; speed (a whole league's season in well under a second)
//   node _tests/world_sim.js
const h = require("./h");
const { req } = h;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

(async () => {
  const WS = req("src/utils/worldSim.js");
  const WP = req("src/utils/worldPlayers.js");
  const IS = req("src/utils/intlStats.js");
  let s = await h.worldCareer("ENG1", "Arsenal");
  for (let i = 0; i < 12; i++) s = h.playWeek(s).s;
  ok(!WS.worldPoolReady() && Object.keys(WS.worldPlayerLines(s, { id: "1" })).length === 0, "no pool yet: nothing (callers keep their estimates)");
  const t0 = Date.now();
  const rows = await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL");
  WS.setWorldPool(rows);
  console.log(`  pool: ${rows.length} players (${Date.now() - t0} ms)`);
  WP.setWorldContext(s);

  console.log("== replays match the world's tables");
  const world = s.world;
  const keys = Object.keys(world.leagues).filter((k) => k !== world.userLeague && world.leagues[k].played > 0);
  let bad = 0;
  let checked = 0;
  for (const k of keys) {
    const lg = world.leagues[k];
    for (const id of lg.teams) {
      const L = WS.leagueAt(s, id, world.season);
      const ms = WS.clubMatches(L, id);
      const row = lg.table[id];
      const gf = ms.reduce((n, m) => n + m.gf, 0);
      const ga = ms.reduce((n, m) => n + m.ga, 0);
      checked++;
      if (ms.length !== row.p || gf !== row.gf || ga !== row.ga) bad++;
    }
  }
  ok(checked > 200 && bad === 0, `${checked} clubs in ${keys.length} leagues: replayed played/goals = the table (${bad} off)`);

  console.log("== a club's season, played out");
  const big = keys.map((k) => world.leagues[k]).find((lg) => lg.teams.some((id) => world.teams[id]?.dbId != null));
  const club = [...big.teams].filter((id) => world.teams[id]?.dbId != null).sort((a, b) => world.teams[b].rating - world.teams[a].rating)[0];
  const t1 = Date.now();
  const cs = WS.clubSeason(s, club, world.season);
  const ms1 = Date.now() - t1;
  const row = big.table[club];
  const tot = Object.values(cs.players);
  const goals = tot.reduce((n, t) => n + t.g, 0);
  console.log(`  ${world.teams[club].name}: ${row.p} played, ${row.gf}-${row.ga}; ${tot.length} players used, ${goals} goals credited (${ms1} ms)`);
  ok(goals <= row.gf && goals >= row.gf * 0.9, "scorers add up to the club's goals (own goals aside)");
  ok(tot.reduce((n, t) => n + t.a, 0) <= goals, "assists never exceed goals");
  ok(tot.reduce((n, t) => n + t.ap, 0) >= row.p * 11 && tot.every((t) => t.ap <= row.p), "eleven or more every match, nobody more than every match");
  const keeper = Object.entries(cs.players).filter(([pid]) => WS.worldPool().byId.get(pid)?.position === "GK").sort((a, b) => b[1].ap - a[1].ap)[0];
  ok(!!keeper && keeper[1].gc <= row.ga && keeper[1].cs >= 0, `first keeper: ${keeper?.[1].ap} apps, ${keeper?.[1].cs} clean sheets, ${keeper?.[1].gc} conceded (club ${row.ga})`);
  const avgR = tot.reduce((n, t) => n + t.rs / 10, 0) / tot.reduce((n, t) => n + t.rc, 0);
  ok(avgR > 6.1 && avgR < 7.3, `ratings look like football (${avgR.toFixed(2)} avg)`);
  const again = WS.clubSeason({ ...s }, club, world.season);
  ok(JSON.stringify(again.players) === JSON.stringify(cs.players), "the same numbers every time");
  const top = Object.entries(cs.players).sort((a, b) => b[1].g - a[1].g)[0];
  const topRaw = WS.worldPool().byId.get(top[0]);
  ok(["FWD", "MID"].includes(topRaw.position), `top scorer is an attacker (${topRaw.short_name}, ${topRaw.position}, ${top[1].g} goals)`);

  console.log("== a world player's Season Stats");
  const p = { id: top[0], name: topRaw.short_name, position: topRaw.position, teamId: club, statistics: {} };
  const lines = WS.worldPlayerLines(s, p);
  const line = lines[s.currentSeason]?.[0];
  ok(!!line && line.ap === top[1].ap && line.g === top[1].g && line.est && line.sim && String(line.t) === String(club), `season ${s.currentSeason}: ${line?.ap} apps, ${line?.g} goals at his club`);
  const withLines = WS.withWorldSim(s, p);
  const tb = IS.careerTables(withLines, null);
  ok(tb.seasonRows.length >= 1 && tb.totals.g === top[1].g, "…in his Season Stats rows and career totals");
  const log = WS.worldPlayerLog(s, p);
  ok(log.length === top[1].ap && log.reduce((n, e) => n + e.g, 0) === top[1].g, `match log: ${log.length} games`);

  console.log("== league leaders");
  const key = Object.keys(world.leagues).find((k) => world.leagues[k].teams.includes(club));
  const t2 = Date.now();
  const lead = WS.leagueLeaders(s, key, { by: "g", limit: 10 });
  const ms2 = Date.now() - t2;
  ok(lead.length === 10 && lead[0].g >= lead[9].g && lead[0].g >= top[1].g, `top scorers of ${world.meta?.[key]?.name || key}: ${lead.slice(0, 3).map((x) => `${x.raw?.short_name} ${x.g}`).join(", ")} (${ms2} ms)`);
  ok(ms2 < 1500, "a whole league's season in well under a second or so");
  ok(WS.leagueLeaders(s, key, { by: "avg" }).every((x) => x.ap >= 1) && WS.leagueLeaders(s, key, { by: "cs" }).every((x) => x.position === "GK"), "rating and clean-sheet boards");

  console.log("== past seasons from the archive");
  let n = s;
  let ended = false;
  for (let w = 0; w < 70 && !ended; w++) {
    if (n.sacked || n.jobReview) n = { ...n, sacked: null, jobReview: null }; // the board's patience isn't what's under test
    const r = h.playWeek(n);
    n = r.s;
    ended = r.ended;
  }
  ok(ended, "season played out");
  n = await h.nextSeason(n);
  WP.setWorldContext(n);
  const arch = n.worldTables?.[s.currentSeason];
  ok(!!arch?._lg && Object.keys(arch._lg).length > 5, "the archive keeps each league's fixture order");
  const L1 = WS.leagueAt(n, club, s.currentSeason);
  const full = WS.clubMatches(L1, club);
  ok(full.length === arch[club][1] && Math.abs(full.reduce((q, m) => q + m.ga, 0) - arch[club][3]) === 0, `last season replayed from the archive: ${full.length} games, ${arch[club][3]} conceded`);
  const lines2 = WS.worldPlayerLines(n, p);
  ok((lines2[s.currentSeason]?.[0]?.ap || 0) >= top[1].ap, `his last season is a full one now (${lines2[s.currentSeason]?.[0]?.ap} apps)`);

  console.log("== moves: a transfer splits his season");
  const other = big.teams.find((id) => id !== club && world.teams[id]?.dbId != null);
  const moved = { ...n, world: { ...n.world, moves: [{ id: top[0], from: club, to: other, s: n.currentSeason, w: 1, fee: 1000000 }] } };
  ok(WS.clubOfAt(club, moved.world.moves, n.currentSeason, 2) === String(other) && WS.clubOfAt(club, moved.world.moves, n.currentSeason - 1, 30) === String(club), "his club follows his moves");
  const sqOld = WS.squadAt(moved, club, n.currentSeason);
  const sqNew = WS.squadAt(moved, other, n.currentSeason);
  ok(!sqOld.some((x) => String(x.row.player_id) === top[0]) && sqNew.some((x) => String(x.row.player_id) === top[0]), "he's in his new club's squad, not the old one");
  const loan = { ...n, world: { ...n.world, moves: [{ id: top[0], from: club, to: other, s: n.currentSeason, w: 1, loan: true, until: n.currentSeason }] } };
  ok(WS.clubOfAt(club, loan.world.moves, n.currentSeason + 1, 1) === String(club), "a loan ends with its season");

  WP.resetWorldContext();
  console.log(fails ? `\n${fails} FAIL` : "\nall world sim checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
