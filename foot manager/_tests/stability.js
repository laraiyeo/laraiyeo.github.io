// Stability + save pipeline: incremental autosave produces the same document as
// a full save, save holds, the crash-proof reducer, early kick-offs as one
// state transition, slim game-log entries and badge checks that keep identity.
const h = require("./h.js");
const { req, career, playWeek } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const util = require("util");

(async () => {
  const gs = req("src/utils/gameState.js");
  const sv = req("src/utils/saveSystem.js");
  const EL = req("src/utils/errorLog.js");
  const EK = req("src/engine/earlyKickoffs.js");
  const F = req("src/engine/matchdayFinalizer.js");
  const A = gs.gameActions;
  const strip = (o) => { const x = JSON.parse(JSON.stringify(o)); delete x.savedAt; delete x.version; delete x.liveMatch; return x; };

  let s = await career("Premier League", "Tottenham");
  for (let i = 0; i < 3; i++) s = playWeek(s).s;

  console.log("== incremental autosave");
  sv.resetSaveCache();
  const a = await sv.serializeStateAsync({ ...s, liveMatch: { big: true } });
  ok(util.isDeepStrictEqual(strip(sv.deserializeState(a)), strip(s)), "first save round-trips (liveMatch dropped)");
  ok(sv.deserializeState(a).liveMatch === undefined, "transient key not saved");
  // Change one player, one fixture and a small field
  const s2 = {
    ...s,
    currentWeek: s.currentWeek + 1,
    teams: s.teams.map((t, i) => (i === 2 ? { ...t, budget: 123, players: t.players.map((p, j) => (j === 7 ? { ...p, fitness: 42 } : p)) } : t)),
    matches: s.matches.map((m, i) => (i === 100 ? { ...m, note: "x" } : m)),
  };
  const b = await sv.serializeStateAsync(s2);
  const reused = b.filter((x) => a.includes(x)).length;
  ok(util.isDeepStrictEqual(strip(sv.deserializeState(b)), strip(s2)), "second save round-trips");
  ok(reused >= b.length - 8, `unchanged pieces reused (${reused}/${b.length})`);
  const sync = sv.deserializeState(sv.serializeState(s2));
  ok(util.isDeepStrictEqual(strip(sync), strip(s2)), "sync serializer agrees");
  // Squads added / removed, keys appearing — still one valid document
  const s3 = { ...s2, teams: s2.teams.slice(0, 5), euroTeams: [s2.teams[6]], newKey: { deep: [1, 2, 3] }, world: { a: 1, b: { c: [2] } } };
  ok(util.isDeepStrictEqual(strip(sv.deserializeState(await sv.serializeStateAsync(s3))), strip(s3)), "structure changes round-trip");

  console.log("== save holds");
  const release = sv.holdSaves();
  let done = false;
  const p = sv.serializeStateAsync({ ...s, currentWeek: 99 }).then(() => (done = true));
  await new Promise((r) => setTimeout(r, 30));
  ok(!done, "a held save waits");
  release();
  await p;
  ok(done, "and finishes once released");
  const r2 = sv.holdSaves();
  sv.setSavesUrgent(true);
  await sv.serializeStateAsync({ ...s, currentWeek: 98 });
  ok(true, "urgent (app backgrounded) save runs despite a hold");
  sv.setSavesUrgent(false);
  r2();

  console.log("== crash-proof reducer");
  const boom = EL.safeReducer((st, act) => { if (act.type === "BOOM") throw new Error("kaboom"); return { ...st, n: (st.n || 0) + 1 }; });
  const st0 = { n: 1 };
  ok(boom(st0, { type: "BOOM" }) === st0, "throwing action keeps the previous state");
  ok(EL.getErrorLog()[0]?.message.includes("kaboom") && EL.getErrorLog()[0]?.extra === "BOOM", "and is logged with the action type");
  ok(boom(st0, { type: "X" }).n === 2, "other actions still work");
  ok(EL.errorReport(new Error("e1")).includes("Recent errors"), "error report includes the recent log");

  console.log("== early kick-offs");
  let w = s;
  // find a week where the user has an unplayed match with earlier fixtures
  let tries = 0;
  while (!EK.earlyFixtures(w).length && tries++ < 10) w = playWeek(w).s;
  const early = EK.earlyFixtures(w);
  ok(early.length > 0, `early fixtures found (${early.length})`);
  const w2 = EK.simEarlyKickoffs(w, { gameReducer: gs.gameReducer, gameActions: A });
  const ids = new Set(early.map((m) => m.id));
  ok(w2.matches.filter((m) => ids.has(m.id)).every((m) => m.played), "early fixtures played");
  const mine = w2.matches.find((m) => m.week === w.currentWeek && (m.homeTeam === w.playerTeam || m.awayTeam === w.playerTeam));
  ok(mine && !mine.played, "manager's own match untouched");
  ok(w2.matches.filter((m) => m.week === w.currentWeek && !ids.has(m.id) && !(m.homeTeam === w.playerTeam || m.awayTeam === w.playerTeam)).every((m) => !m.played || w.matches.find((x) => x.id === m.id).played), "later fixtures not played yet");
  const played = (st) => st.league.reduce((x, e) => x + (e.played || 0), 0);
  ok(played(w2) === played(w) + early.length * 2, "league table updated once per fixture");
  ok(w2.matches.filter((m) => ids.has(m.id)).every((m) => (m.events || []).some((e) => e.type === "match_rating")), "match ratings recorded");
  ok(EK.simEarlyKickoffs(w2, { gameReducer: gs.gameReducer, gameActions: A }) === w2, "idempotent (no-op returns the same state)");
  const fin = playWeek(w2).s;
  ok(fin.currentWeek === w.currentWeek + 1 || fin.matches.filter((m) => m.week === w.currentWeek).every((m) => m.played), "the matchday still completes after early kick-offs");

  console.log("== game log + badges");
  const logs = fin.teams.flatMap((t) => t.players.flatMap((p) => p.statistics?.[fin.currentSeason]?.matches || []));
  ok(logs.length > 100 && logs.every((e) => e.season === undefined && e.playerId === undefined), `log entries carry no implied season/playerId (${logs.length})`);
  ok(logs.some((e) => e.statType === "match_rating" && e.rating != null && e.matchId != null), "ratings still logged per match");
  const old = [{ id: "t", players: [{ id: "p", statistics: { 1: { matches: [{ matchId: 1, season: 1, playerId: "p", statType: "goal" }, { matchId: 1, season: 1, playerId: "p", statType: "successful_pass" }] } } }] }];
  const compact = gs.compactTeamsStats(old)[0].players[0].statistics[1].matches;
  ok(compact.length === 1 && compact[0].season === undefined && compact[0].statType === "goal", "old saves are slimmed on load");
  const { state: bs } = F.applyBadges(fin, fin.matches.filter((m) => m.played && m.week === 1));
  const same = bs.teams.flatMap((t) => t.players).filter((p) => fin.teams.some((t) => t.players.includes(p))).length;
  ok(same > 0, `players without new badges keep their object (${same})`);

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
