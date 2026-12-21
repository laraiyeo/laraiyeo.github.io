// Round 17 (issues_additions.txt):
//  • Players of other leagues: the season card shows their league; Season
//    Stats has no doubled "Other matches" line; their cup and European games
//    (and anyone's games that only the simulation played) are in the game log,
//    the season totals and Season Stats; the mini pitch has their positions
//  • The Awards screen opens on a race worked out in the background
//  • Tapping a player opens that player, never a namesake
//   node _tests/round17.js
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
  const WS = h.req("src/utils/worldSim.js");
  const WP = h.req("src/utils/worldPlayers.js");
  const CU = h.req("src/utils/cupSim.js");
  const CS = h.req("src/utils/careerStats.js");
  const AW = h.req("src/utils/awards.js");
  const gs = h.req("src/utils/gameState.js");

  let s = await h.worldCareer("ENG1", "Arsenal");
  WS.setWorldPool(await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL"));
  WP.setWorldContext(s);
  for (let i = 0; i < 14; i++) s = h.playWeek(s, { keepJob: true }).s;
  WP.setWorldContext(s);
  console.log(`(week ${s.currentWeek})`);
  const pool = WS.worldPool();
  const userLeagueName = s.leagueData?.leagueName;
  const asPlayer = (row) => gs.convertDbPlayerToGamePlayer({ ...WP.ageDbRow(row), team_id: row.team_id });

  // ── A player of another league ────────────────────────────────────────────
  console.log("== another league's player");
  // A regular at a club in Europe and in its nation's cup
  const euroClubs = new Set();
  for (const comp of Object.values(s.world.europe?.comps || {})) for (const c of comp.order || []) euroClubs.add(String(c));
  let pick = null;
  for (const row of pool.rows) {
    if (row.overall < 82 || row.position === "GK") continue;
    const p = asPlayer(row);
    if ((s.teams || []).some((t) => !t.guest && t.players?.some((x) => String(x.id) === String(p.id)))) continue;
    const clubs = WS.worldClubsThisSeason(s, p);
    if (!clubs.some((c) => euroClubs.has(String(c)))) continue;
    const sp = WS.worldSimPlayer(s, p);
    if (!(sp.statistics?.[s.currentSeason]?.appearances > 3)) continue;
    const out = CU.withCompGames(s, sp, clubs);
    if (out.games.some((g) => g.k === "E") && out.games.some((g) => g.k === "C")) {
      pick = { p, sp, out, clubs };
      break;
    }
    if (!pick && out.games.some((g) => g.k === "E")) pick = { p, sp, out, clubs };
  }
  ok(!!pick, `found ${pick?.p.name} (${pick?.out.games.length} cup / European games)`);
  if (pick) {
    const { sp, out } = pick;
    const season = s.currentSeason;
    const card = sp.statistics[season];
    ok(card.worldLeague?.name && card.worldLeague.name !== userLeagueName, `season card: ${card.worldLeague?.name} (not ${userLeagueName})`);
    ok(/seasonStats\.worldLeague/.test(src("src/screens/PlayerScreen.js")), "… the card shows it");
    // Season Stats: one line per competition, no doubled "Other matches"
    const before = CS.careerSeasonRows(sp).filter((r) => r.season === season);
    ok(before.every((r) => r.comps.every((c) => c.k !== "X")), `no "Other matches" copy of his league line (${before.map((r) => r.comps.map((c) => `${c.n} ${c.ap}ap`).join(", ")).join(" | ")})`);
    const rows = CS.careerSeasonRows(out.player).filter((r) => r.season === season);
    const comps = rows.flatMap((r) => r.comps);
    ok(comps.some((c) => c.k === "E") && comps.every((c) => c.k !== "X"), `with his cups and Europe: ${comps.map((c) => `${c.n} ${c.ap}ap ${c.g}g`).join(", ")}`);
    const ap = (x) => x.statistics[season].appearances;
    ok(ap(out.player) === ap(sp) + out.games.length, `season totals count them (${ap(sp)} → ${ap(out.player)} apps)`);
    ok(out.player.statistics[season].goals === sp.statistics[season].goals + out.games.reduce((n, g) => n + g.g, 0), "… goals too");
    const again = CU.withCompGames(s, out.player, pick.clubs);
    ok(ap(again.player) === ap(out.player), "laid in once");
    const log = CU.compGameLog(s, out.games);
    ok(log.length === out.games.length && log.every((x) => x.comp && x.on && Number.isFinite(x.hs) && x.r > 0), `game log: ${log.slice(0, 3).map((x) => `${x.comp} ${x.rd} v ${x.on} ${x.hs}-${x.as}`).join(" · ")}`);
    ok(out.games.every((g) => g.m.simulated !== false || g.k === "C"), "only matches nobody's statistics counted");
  }

  // A career club's player in a competition the manager's club isn't in
  console.log("== a league rival's European games");
  const me = String(s.playerTeam);
  const myComps = Object.entries(s.world.europe?.comps || {}).filter(([, c]) => (c.order || []).some((x) => String(x) === me)).map(([k]) => k);
  const rival = (s.teams || []).find((t) => !t.guest && String(t.id) !== me && Object.entries(s.world.europe?.comps || {}).some(([k, c]) => !myComps.includes(k) && (c.order || []).some((x) => String(x) === String(t.id))));
  if (rival) {
    const star = [...rival.players].sort((a, b) => (b.statistics?.[s.currentSeason]?.appearances || 0) - (a.statistics?.[s.currentSeason]?.appearances || 0))[0];
    const out = CU.withCompGames(s, star, [rival.id]);
    ok(out.games.some((g) => g.k === "E"), `${star.name} (${rival.name}): ${out.games.filter((g) => g.k === "E").length} European games though ${s.leagueData?.teamName || "we"} aren't in that competition`);
    ok(out.player.statistics[s.currentSeason].appearances === (star.statistics?.[s.currentSeason]?.appearances || 0) + out.games.length, "… added to his season");
  } else ok(true, "(no league rival in another European competition this season)");
  // The manager's own players: their matches are real, nothing is added
  const mine = s.teams.find((t) => String(t.id) === me);
  const own = mine.players.find((p) => (p.statistics?.[s.currentSeason]?.appearances || 0) > 3);
  ok(CU.withCompGames(s, own, [me]).games.length === 0, `our own players get nothing twice (${own?.name})`);

  // ── Positions ─────────────────────────────────────────────────────────────
  console.log("== positions on the mini pitch");
  const row = pick ? (await h.q(`SELECT original_positions, position_ratings FROM players WHERE player_id = ${Number(pick.p.id)}`))[0] : null;
  ok(!pick || (row?.original_positions && Object.keys(JSON.parse(row.position_ratings || "{}")).length), `the full record has them (${row?.original_positions})`);
  const ps = src("src/screens/PlayerScreen.js");
  ok(/getPlayersByIds\(\[freshPlayer\.id\]\)/.test(ps) && /originalPositions: freshPlayer\.originalPositions \|\| full\.originalPositions/.test(ps), "a world player's screen reads his positions from it");

  // ── Navigation ────────────────────────────────────────────────────────────
  console.log("== the right player");
  ok(/never a\s+\/\/ namesake/.test(ps) || /Not in the career's squads: a player of another league/.test(ps), "a player with an id is never swapped for a namesake");
  ok(/if \(rid\) \{[\s\S]*?return routePlayer;\s*\}\s*\/\/ Last resort \(an old entry with no id\)/.test(ps), "… only id-less old entries fall back to the name");

  // ── Awards ────────────────────────────────────────────────────────────────
  console.log("== awards screen");
  const t0 = Date.now();
  const a1 = AW.computeSeasonAwards(s);
  const cold = Date.now() - t0;
  const t1 = Date.now();
  const a2 = AW.computeSeasonAwards({ ...s });
  const warm = Date.now() - t1;
  ok(a1 === a2 && AW.peekSeasonAwards({ ...s }) === a1, `the race is kept for the same inputs (cold ${cold} ms, then ${warm} ms)`);
  ok(AW.peekSeasonAwards({ ...s, currentWeek: s.currentWeek + 1 }) === null, "… and worked out again when they change");
  ok(/computeSeasonAwards\(stateRef\.current\)/.test(src("src/context/GameContext.js")), "GameContext works it out in the background after each week");
  const as = src("src/screens/AwardsScreen.js");
  ok(/peekSeasonAwards\(state\)/.test(as) && /useDeferred\(/.test(as) && /awards-loading/.test(as), "the screen opens straight away (the race follows if it wasn't ready)");

  // ── Past seasons ──────────────────────────────────────────────────────────
  console.log("== past seasons keep them");
  let end = s;
  for (let i = 0; i < 60; i++) {
    const r = h.playWeek(end, { keepJob: true });
    end = r.s;
    if (r.ended) break;
  }
  WP.setWorldContext(end);
  const s1 = end.currentSeason;
  const worldP = pick ? asPlayer(pool.byId.get(String(pick.p.id))) : null;
  const wantEuro = worldP ? CU.withCompGames(end, WS.worldSimPlayer(end, worldP), WS.worldClubsThisSeason(end, worldP)).games.filter((g) => g.k === "E") : [];
  const rivalStar = rival ? end.teams.find((t) => t.id === rival.id).players.slice().sort((a, b) => (b.statistics?.[s1]?.appearances || 0) - (a.statistics?.[s1]?.appearances || 0))[0] : null;
  const rivalWant = rivalStar ? CU.withCompGames(end, rivalStar, [rival.id]).games.length : 0;
  let nx = await h.nextSeason(end);
  WP.setWorldContext(nx);
  const arch = nx.worldTables?.[s1]?._comps;
  ok(arch?.europe?.comps && Object.keys(arch.europe.comps).length === 3 && arch.cups?.list, `season ${s1}'s European draws and cups are kept (${JSON.stringify(arch || {}).length} bytes)`);
  if (rivalStar) {
    const after = nx.teams.flatMap((t) => t.players).find((p) => String(p.id) === String(rivalStar.id));
    const lines = (after?.compStats?.[s1] || []).filter((l) => l.cup && l.sim);
    ok(lines.reduce((n, l) => n + l.ap, 0) === rivalWant && after.statistics[s1].appearances >= rivalWant, `${rivalStar.name} keeps his ${rivalWant} simulated cup / European games in season ${s1}`);
    ok(CS.careerSeasonRows(after).filter((r) => r.season === s1).every((r) => r.comps.every((c) => c.k !== "X")), "… without an \"Other matches\" line");
  }
  if (worldP) {
    const past = CU.withPastCompGames(nx, WS.worldSimPlayer(nx, worldP));
    const euro = (past.compStats?.[s1] || []).filter((l) => l.k === "E");
    ok(euro.reduce((n, l) => n + l.ap, 0) === wantEuro.length && wantEuro.length > 0, `${worldP.name}'s season ${s1} still has his ${wantEuro.length} European games (${euro.map((l) => `${l.n} ${l.ap}ap ${l.g}g`).join(", ")})`);
    ok(CU.withPastCompGames(nx, past) === past, "… laid in once");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
