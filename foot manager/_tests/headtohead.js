// Career results archive, head-to-head records, rivals and club records
// (utils/headToHead.js): synthetic archives, a real season through the match
// engine with a rollover, the old-save backfill and a change of club.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const H = h.req("src/utils/headToHead.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};
const mineOf = (s, m) => String(m.homeTeam) === String(s.playerTeam) || String(m.awayTeam) === String(s.playerTeam);

console.log("== synthetic archive: opponents, rivals, records");
{
  const rec = (s, w, o, f, a, extra = {}) => ({ s, w, d: 0, id: `${s}_${w}`, k: "L", n: "Lg", o, h: w % 2, f, a, t: "me", ...extra });
  const list = [
    rec(1, 1, "a", 2, 1),
    rec(1, 2, "b", 0, 3),
    rec(1, 3, "a", 1, 1),
    rec(1, 4, "c", 5, 0),
    rec(1, 5, "b", 1, 2),
    rec(1, 6, "a", 2, 2),
    rec(1, 7, "c", 1, 0),
    rec(1, 8, "d", 3, 0),
    rec(1, 9, "d", 1, 0),
    rec(1, 10, "e", 9, 0, { k: "F", n: "Friendly" }), // friendly: never a record
    rec(1, 11, "c", 2, 0),
    rec(2, 1, "b", 0, 6), // heaviest defeat
    rec(2, 2, "a", 1, 0),
  ];
  const s = { playerTeam: "me", currentSeason: 2, matches: [], teams: [{ id: "me", name: "Me", players: [] }], league: [], careerResults: { v: 1, list, names: { a: "Alpha", b: "Beta", c: "Gamma", d: "Delta", e: "Epsilon", me: "Me" }, seasons: [], players: [], bf: true } };
  const rows = H.opponentRecords(s);
  const a = rows.find((r) => r.id === "a");
  ok(rows.length === 5, `5 opponents (${rows.length})`);
  ok(a && a.p === 4 && a.w === 2 && a.d === 2 && a.l === 0 && a.gf === 6 && a.ga === 4, `record vs Alpha ${JSON.stringify(a && [a.p, a.w, a.d, a.l, a.gf, a.ga])}`);
  ok(a.last.s === 2 && a.last.w === 2, "last meeting is the most recent");
  ok(rows.find((r) => r.id === "e").fr === 1, "friendly flagged in the opponent row");
  ok(H.opponentRecords(s, { filter: "competitive" }).every((r) => r.id !== "e"), "competitive filter drops friendly-only opponents");
  ok(H.opponentRecords(s, { filter: "friendly" }).length === 1, "friendly filter");
  const rv = H.rivals(s);
  // Alpha: 2-1 (2) + 1-1 (3) + 2-2 (3) + 1-0 (2) = 10; Beta: 1 + 2 + 1 = 4; Gamma 1+2+1 = 4… Delta 1+2 = 3
  ok(rv.rival?.id === "a", `top rival = Alpha (${rv.rival?.name} ${rv.rival?.score})`);
  ok(rv.bogey?.id === "b", `bogey team = Beta (${rv.bogey?.name})`);
  ok(rv.favourite?.id === "c", `favourite = Gamma (${rv.favourite?.name})`);
  ok(H.meetingsWith(s, "a").length === 4 && H.meetingsWith(s, "a")[0].s === 2, "meetings newest first");
  const recs = Object.fromEntries(H.clubRecords(s, { club: "me" }).map((r) => [r.key, r]));
  ok(recs.bigWin?.value === "5-0", `biggest win 5-0, not the 9-0 friendly (${recs.bigWin?.value})`);
  ok(recs.bigLoss?.value === "0-6", `heaviest defeat (${recs.bigLoss?.value})`);
  ok(recs.goalFest?.value === "6 goals", `highest-scoring game (${recs.goalFest?.value})`);
  // Wins from wk 7 (c 1-0), wk 8, wk 9, (friendly skipped) wk 11 = 4 in a row
  ok(recs.winRun?.value === "4 games", `longest winning run ignores the friendly (${recs.winRun?.value})`);
  ok(recs.unbeaten?.value === "4 games" || recs.unbeaten?.value === "5 games", `unbeaten run (${recs.unbeaten?.value})`);
  const tot = H.careerTotals(s);
  ok(tot.competitive.p === 12 && tot.friendly.p === 1 && tot.all.p === 13, "career totals split friendlies");
}

console.log("== record from a match; sync is idempotent");
{
  const s0 = { playerTeam: "me", currentSeason: 3, teams: [{ id: "me", name: "Me" }, { id: "x", name: "Ex" }], leagueData: { leagueName: "Lg" }, matches: [
    { id: 1, week: 4, season: 3, homeTeam: "x", awayTeam: "me", played: true, homeScore: 1, awayScore: 1, isCup: true, competition: "Cup", round: "R1", shootout: { home: 3, away: 4 }, events: [{ type: "goal", teamId: "me", player: "Nine" }] },
    { id: 2, week: 5, season: 3, homeTeam: "me", awayTeam: "x", played: false },
    { id: 3, week: 5, season: 3, homeTeam: "x", awayTeam: "y", played: true, homeScore: 2, awayScore: 0 },
  ] };
  const s1 = H.syncCareerResults(s0);
  const r = s1.careerResults.list[0];
  ok(s1.careerResults.list.length === 1, "only the manager's played games");
  ok(r.k === "C" && r.h === 0 && r.f === 1 && r.a === 1 && r.ps[0] === 4 && r.ps[1] === 3 && r.d === 4, `cup record ${JSON.stringify(r)}`);
  ok(r.g && r.g[0][0] === "Nine", "scorers kept");
  ok(H.resultOf(r) === "D", "a shoot-out counts as a draw in the record books");
  ok(H.syncCareerResults(s1) === s1, "second sync: nothing new, same object");
  ok(s1.careerResults.names.x === "Ex", "opponent name stored");
}

(async () => {
  console.log("== a real season through the engine, then the rollover");
  let s = await h.career("Premier League", "Tottenham");
  let ended = false;
  for (let i = 0; i < 60 && !ended; i++) ({ s, ended } = h.playWeek(s));
  ok(ended, "season played to the end");
  const played = s.matches.filter((m) => m.played && mineOf(s, m));
  const list = s.careerResults?.list || [];
  ok(list.length === played.length, `every game archived (${list.length}/${played.length})`);
  ok(played.every((m) => list.some((r) => r.id === m.id && r.f === (String(m.homeTeam) === String(s.playerTeam) ? m.homeScore : m.awayScore))), "scores match the fixtures");
  const row = s.league.find((e) => e.teamId === s.playerTeam);
  const lg = list.filter((r) => r.k === "L");
  ok(lg.length === row.played && lg.filter((r) => H.resultOf(r) === "W").length === row.won && lg.filter((r) => H.resultOf(r) === "L").length === row.lost, "league records agree with the table");
  const sorted = [...s.league].sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor);
  const finalPts = row.points;
  const finalPos = sorted.findIndex((e) => e.teamId === s.playerTeam) + 1;
  // Top scorer this season among the club's players (competitive)
  const my = s.teams.find((t) => t.id === s.playerTeam);
  const topGoals = Math.max(0, ...my.players.map((p) => (p.compStats?.[1] || []).filter((l) => String(l.t) === String(s.playerTeam)).reduce((a, l) => a + (l.g || 0), 0)));

  const s2 = await h.nextSeason(s);
  const arch = s2.careerResults;
  ok(arch.list.filter((r) => r.s === 1).length === played.length, "season 1 results survive the rollover");
  ok(s2.matches.every((m) => !m.played), "new fixtures");
  const snap = arch.seasons.find((x) => x.s === 1);
  ok(snap && snap.pts === finalPts && snap.pos === finalPos && snap.p === row.played, `season line snapshot ${JSON.stringify(snap)} vs ${finalPts} pts ${finalPos}`);
  ok(arch.players.some((p) => p.s === 1) && arch.players.every((p) => p.ap > 0), `player season lines kept (${arch.players.length})`);
  const recs = Object.fromEntries(H.clubRecords(s2).map((r) => [r.key, r]));
  console.log("  records:", Object.values(recs).map((r) => `${r.label}: ${r.value} (${r.sub})`).join("\n           "));
  ok(recs.points?.value === `${finalPts} pts`, `most points record (${recs.points?.value})`);
  ok(!topGoals || recs.pGoals?.value === `${topGoals} goals`, `top scorer record (${recs.pGoals?.value} vs ${topGoals})`);
  ok(!!recs.bigWin || !!recs.bigLoss, "match records exist");
  ok(!!recs.tApps, "all-time appearances record");
  const opp = H.opponentRecords(s2);
  ok(opp.length >= 19, `faced every league club (${opp.length})`);
  ok(H.rivals(s2).rival != null, "a top rival after a full season");
  // Playing on in season 2 doesn't duplicate season 1
  let s3 = s2;
  for (let i = 0; i < 2; i++) s3 = h.playWeek(s3).s;
  ok(s3.careerResults.list.filter((r) => r.s === 1).length === played.length && s3.careerResults.list.some((r) => r.s === 2), "season 2 adds, season 1 untouched");

  console.log("== old save backfill (archive missing)");
  {
    const old = { ...s3 };
    delete old.careerResults;
    // What an old save still remembers: match mails, gate records, season history
    const mails = (old.mailbox || []).filter((m) => m.type === "match" && m.report && m.season === 1).length;
    const gates = (old.fans?.attendance || []).filter((g) => g.season === 1).length;
    const loaded = R(gs.initialGameState, { type: A.LOAD_GAME, payload: old });
    const a2 = loaded.careerResults;
    ok(a2 && a2.bf === true, "backfilled once");
    const s1recs = a2.list.filter((r) => r.s === 1);
    console.log(`  backfilled ${s1recs.length} season-1 results (mails ${mails}, gate records ${gates})`);
    ok(s1recs.length > 0 && s1recs.every((r) => r.bf === 1), `season 1 rebuilt from mails/gates (${s1recs.length}; mails ${mails}, gates ${gates})`);
    ok(new Set(s1recs.map((r) => r.id)).size === s1recs.length, "no duplicates between mails and gate records");
    ok(a2.list.filter((r) => r.s === 2).length === s3.careerResults.list.filter((r) => r.s === 2).length, "current season synced from the fixtures");
    ok(a2.seasons.some((x) => x.s === 1 && x.pts === finalPts), "season line from the season history");
    const again = R(gs.initialGameState, { type: A.LOAD_GAME, payload: loaded });
    ok(again.careerResults.list.length === a2.list.length, "loading again adds nothing");
    // Spot check: a backfilled result equals the real one
    const real = s3.careerResults.list.find((r) => r.s === 1 && s1recs.some((b) => b.id === r.id));
    const bf = real && s1recs.find((b) => b.id === real.id);
    ok(!real || (bf.f === real.f && bf.a === real.a && bf.o === real.o && bf.h === real.h), "backfilled score/opponent/venue correct");
    ok(H.clubRecords(loaded).length > 0, "records from a backfilled save");
  }

  console.log("== change of club mid-season");
  {
    let c = await h.career("Premier League", "Tottenham");
    for (let i = 0; i < 3; i++) c = h.playWeek(c).s;
    const old = c.playerTeam;
    const before = c.careerResults.list.length;
    const target = c.teams.find((t) => t.id !== old);
    c = R(c, { type: A.TAKE_JOB, payload: { teamId: target.id } });
    ok(c.playerTeam === target.id, "job taken");
    ok(c.careerResults.list.length === before && c.careerResults.list.every((r) => r.t === String(old)), "new club's earlier games not credited to the manager");
    for (let i = 0; i < 2; i++) c = h.playWeek(c).s;
    const fresh = c.careerResults.list.filter((r) => r.t === String(target.id));
    ok(fresh.length >= 1 && fresh.every((r) => r.w > 3), `games at the new club archived (${fresh.length})`);
    ok(H.managedClubs(c).length === 2, "two clubs managed");
    ok(H.clubRecords(c, { club: null }).length >= H.clubRecords(c).length, "career-wide records");
  }

  console.log("== backfill from match-report mails (away games too)");
  {
    let c = await h.career("Premier League", "Tottenham");
    for (let i = 0; i < 6; i++) c = h.playWeek(c).s;
    const truth = c.careerResults.list;
    // An old save one season on: no archive, no gate log, last season's mails still in the inbox
    const old = { ...c, currentSeason: 2, fans: { ...c.fans, attendance: [] } };
    delete old.careerResults;
    const mails = old.mailbox.filter((m) => m.type === "match" && m.report).length;
    const a = H.backfillCareerResults(old).careerResults;
    console.log(`  ${a.list.length} rebuilt from ${mails} match mails`);
    ok(a.list.length === mails && mails > 0, "one result per match mail");
    ok(a.list.some((r) => r.h === 0), "away games rebuilt from mails");
    ok(a.list.every((r) => { const t = truth.find((x) => x.id === r.id); return t && t.f === r.f && t.a === r.a && t.o === r.o && t.h === r.h && t.k === r.k; }), "mail results match the real ones");
    const full = H.ensureCareerResults(old).careerResults;
    ok(full.list.length === truth.length, `fixtures + mails merge without duplicates (${full.list.length}/${truth.length})`);
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall head-to-head checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
