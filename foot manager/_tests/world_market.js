// worldMarket.js: the rest of the world trades in the windows.
//  • deals only in the windows, the same deals every time (seeded)
//  • signings by need, clubs keep a playable squad, nobody moves twice a season
//  • a deal moves the player everywhere: squads, simulated stats, database reads
//  • the league's AI clubs sign from abroad (AI_WORLD_SIGNINGS)
//  • next season's world ratings follow the squads; old moves fold into homes
//  • the Recent transfers "World" filter
//   node _tests/world_market.js
const h = require("./h");
const fs = require("fs");
const path = require("path");
const { req } = h;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

(async () => {
  const WS = req("src/utils/worldSim.js");
  const WM = req("src/utils/worldMarket.js");
  const WP = req("src/utils/worldPlayers.js");
  const AT = req("src/utils/aiTransfers.js");
  const RT = req("src/utils/recentTransfers.js");
  const gs = req("src/utils/gameState.js");

  let s = await h.worldCareer("ENG1", "Arsenal");
  ok(WM.worldMarketWeek(s).length === 0, "no pool yet: no world deals");
  const rows = await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL");
  WS.setWorldPool(rows);

  console.log("== the windows");
  const win = [];
  for (let w = 1; w <= 46; w++) if (AT.aiTransferWindow(w, s.currentSeason)) win.push(w);
  ok(win.length >= 6, `window weeks this season: ${win.join(", ")}`);
  const shut = Array.from({ length: 46 }, (_, i) => i + 1).find((w) => !win.includes(w));
  ok(WM.worldMarketWeek(s, shut).length === 0, `week ${shut}: window shut, no deals`);
  const t0 = Date.now();
  const d1 = WM.worldMarketWeek(s, win[0]);
  const ms = Date.now() - t0;
  ok(d1.length >= 10, `week ${win[0]}: ${d1.length} deals (${d1.filter((x) => x.loan).length} loans) in ${ms} ms`);
  ok(ms < 1500, "a week's market is quick");
  ok(JSON.stringify(WM.worldMarketWeek(s, win[0])) === JSON.stringify(d1), "the same deals every time");
  const userClubs = new Set(s.world.leagues[s.world.userLeague].teams.map(String));
  ok(d1.every((x) => !userClubs.has(x.from) && !userClubs.has(x.to) && x.from !== x.to), "never the career's own league");
  ok(d1.every((x) => s.world.teams[x.to]?.dbId != null), "buyers are the world's clubs");
  ok(new Set(d1.map((x) => x.id)).size === d1.length, "one deal per player");
  const big = d1.filter((x) => !x.loan).sort((a, b) => b.fee - a.fee)[0];
  const bigRaw = WS.worldPool().byId.get(big.id);
  console.log(`  biggest: ${bigRaw.short_name} (${bigRaw.overall}) ${s.world.teams[big.from]?.name || bigRaw.team_name} → ${s.world.teams[big.to].name} for ${(big.fee / 1e6).toFixed(1)}M`);
  ok(d1.filter((x) => x.loan).every((x) => x.until === s.currentSeason && x.fee === 0), "loans run to the end of the season");

  console.log("== a summer, traded");
  let w = s;
  for (const wk of win.filter((x) => x < 20)) w = { ...w, world: WM.withWorldMarket(w, w.world, wk) };
  const moves = w.world.moves || [];
  ok(moves.length >= 40, `${moves.length} world deals over the summer window`);
  ok(new Set(moves.map((x) => x.id)).size === moves.length, "nobody moves twice in a season");
  const end = WM.worldSquadsNow(w, w.currentSeason, 30).clubs;
  const sizes = [...end.values()].map((l) => l.length);
  const startSizes = WM.worldSquadsNow(s, s.currentSeason, 1).clubs;
  const thin = [...end].filter(([id, l]) => l.length < Math.min(20, startSizes.get(id)?.length || 0));
  ok(thin.length === 0, `no club sold below a playable squad (sizes ${Math.min(...sizes)}–${Math.max(...sizes)})`);

  console.log("== a deal moves him everywhere");
  const m = moves.find((x) => !x.loan && s.world.teams[x.from]);
  const s2 = { ...w, currentWeek: 30 };
  ok(WS.squadAt(s2, m.to, s2.currentSeason).some((x) => String(x.row.player_id) === m.id), "in his new club's squad");
  const old = WS.squadAt(s2, m.from, s2.currentSeason).find((x) => String(x.row.player_id) === m.id);
  ok(!old || old.to < m.w, "his old club had him only until he left");
  WP.setWorldContext(s2);
  const dbRows = await h.q(`SELECT * FROM players WHERE team_id IN (${m.from}, ${m.to})`);
  const extra = WP.movedInto([m.to]);
  ok(extra.includes(m.id), "the database layer knows who joined");
  const toRows = WP.atClubs(WP.worldRows(dbRows.concat(extra.length ? await h.q(`SELECT * FROM players WHERE player_id IN (${extra.join(",")})`) : []), { sort: true }), [m.to]);
  const fromRows = WP.atClubs(WP.worldRows(dbRows, { sort: true }), [m.from]);
  ok(toRows.some((r) => String(r.player_id) === m.id) && !fromRows.some((r) => String(r.player_id) === m.id), "database reads: at his new club, gone from the old");
  const one = WP.worldRow((await h.q(`SELECT * FROM players WHERE player_id = ${m.id}`))[0]);
  ok(String(one.team_id) === m.to && !!one.team_name, `the market shows his new club (${one.team_name})`);
  for (const f of ["src/utils/database.js", "src/utils/database.web.js"]) {
    const src = fs.readFileSync(path.join(h.root, f), "utf8");
    ok(/clubRows\(/.test(src) && /movedInto\(/.test(src) && /atClubs\(/.test(src), `${f}: club squads follow the world's deals`);
  }
  WP.resetWorldContext();

  console.log("== the league's clubs shop abroad");
  let lw = { ...w, currentWeek: win[1] };
  const bids = WM.leagueWorldBids(lw);
  ok(bids.length >= 1 && bids.every((b) => b.teamId !== String(lw.playerTeam)), `${bids.length} bid(s) this week, never for the manager's club`);
  WP.setWorldContext(lw);
  const full = await h.q(`SELECT * FROM players WHERE player_id IN (${bids.map((b) => b.pid).join(",")})`);
  const signings = bids.map((b) => ({ ...b, row: WP.worldRow(full.find((r) => String(r.player_id) === b.pid)) })).filter((b) => b.row);
  const before = lw.teams.find((t) => t.id === bids[0].teamId);
  const after = gs.gameReducer(lw, { type: gs.gameActions.AI_WORLD_SIGNINGS, payload: { season: lw.currentSeason, week: lw.currentWeek, signings } });
  const team = after.teams.find((t) => t.id === bids[0].teamId);
  const signed = team.players.find((p) => String(p.id) === bids[0].pid);
  ok(!!signed && team.budget === before.budget - bids[0].fee, `${team.name} signed ${signed?.name} for ${(bids[0].fee / 1e6).toFixed(1)}M`);
  ok(signed.teamHistory.length === 2 && String(signed.teamHistory[0].teamId) === String(bids[0].from), "his history starts at his world club");
  ok(after.transferHistory.some((e) => e.world && e.playerId === bids[0].pid), "in the transfer history");
  const again = gs.gameReducer(after, { type: gs.gameActions.AI_WORLD_SIGNINGS, payload: { season: lw.currentSeason, week: lw.currentWeek, signings } });
  ok(again === after && WM.leagueWorldBids(after).length === 0, "once a week only");
  ok(!WM.worldSquadsNow(after, after.currentSeason, after.currentWeek).clubs.get(String(bids[0].from))?.some((x) => x.pid === bids[0].pid), "gone from his world club's squad");
  WP.resetWorldContext();

  console.log("== Recent transfers: World");
  const rr = RT.recentTransferRows(after, { filter: "world" });
  ok(RT.RECENT_FILTERS.some((f) => f.key === "world") && rr.length >= moves.length, `${rr.length} rows under World`);
  ok(rr.every((r) => r.from.name && r.to.name && r.playerName && r.overall > 0), "each with the player and both clubs");
  ok(rr.some((r) => r.kind === "world" && r.loan) && rr.some((r) => r.entry.world && r.kind === "league"), "loans and the league's signings from abroad among them");
  // All: the last two weeks of everything, the manager's own deals first (round 15)
  const allRows = RT.recentTransferRows(after, { filter: "all", weeks: Infinity });
  ok(allRows.some((r) => r.kind === "world") && allRows.some((r) => r.kind !== "world"), "All includes world deals alongside the league's");
  ok(RT.recentTransferRows(after, { filter: "in" }).every((r) => r.kind === "in"), "In stays the career's own signings");

  console.log("== next season");
  const up = WM.worldRatingUpdates(w);
  const changed = Object.keys(up).filter((id) => Math.abs(up[id] - w.world.teams[id].rating) > 0.05);
  ok(Object.keys(up).length > 300 && changed.length > 100, `${Object.keys(up).length} world clubs re-rated from their squads (${changed.length} changed)`);
  const seller = Object.entries(moves.reduce((a, x) => ((a[x.from] = (a[x.from] || 0) + (x.loan ? 0 : 1)), a), {})).sort((a, b) => b[1] - a[1])[0];
  console.log(`  biggest seller ${w.world.teams[seller[0]]?.name}: ${w.world.teams[seller[0]]?.rating} → ${up[seller[0]]}`);
  ok(Object.values(up).every((v) => v >= 45 && v <= 92), "ratings stay in range");
  const cw = WM.compactWorldMoves({ ...w.world, moves: moves.map((x) => ({ ...x, s: 1 })) }, 1 + WM.WORLD_MOVES_KEEP_SEASONS + 1);
  ok(cw.moves.length === 0 && Object.keys(cw.homes).length === moves.length, "moves from long ago fold into homes");
  const loan1 = moves.find((x) => x.loan);
  ok(!loan1 || String(cw.homes[loan1.id]) === loan1.from, "…a loanee's home is his parent club");
  ok(String(cw.homes[m.id]) === m.to, "…a signing's is his new club");

  // the reducer runs the market (when the pool is loaded)
  console.log("== in the game");
  let g = s;
  let deals = 0;
  for (let i = 0; i < 6; i++) {
    g = h.playWeek(g).s;
    deals = (g.world.moves || []).length;
  }
  ok(deals > 0, `six weeks played: ${deals} world deals in the save`);
  ok(JSON.stringify(g.world.moves).length < 40000, `compact (${JSON.stringify(g.world.moves).length} bytes)`);

  WP.resetWorldContext();
  console.log(fails ? `\n${fails} FAIL` : "\nall world market checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
