// Round-5 performance benchmark (not part of npm test: it builds a late-season
// world career first, ~15 s). Measures, on that state:
//   • reducer cost of common dispatches (ADVANCE_WEEK, FINALIZE_MATCHDAY, UI-only actions)
//   • the matchday badge check, old algorithm vs the one now in badgeSystem.js
//   • squad-builder pools (squadPool.js): first load vs cached, look-alike naming cost
//   • the friendlies invite list and a booking check (friendlies.js)
//   • ground effects / staff lines (Club Office), "fresh in" days (Training)
//   • React: how many consumers a dispatch re-renders with the per-screen hold
//     (GameContext HoldGameWhenBlurred) — the real GameProvider on a tiny fake DOM
// Each optimisation is also checked to give the same result as the code it replaced.
// Bounds are generous (a slow CI box must not flake).
//   node _tests/perf_round5.js          WEEKS=24 by default
const path = require("path");
const Module = require("module");
const h = require("./h.js");
const { req, q, playWeek, worldCareer } = h;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const ms = (t0) => Number(process.hrtime.bigint() - t0) / 1e6;
/** Median ms of fn over n runs (after one warm-up). */
function bench(fn, n = 7) {
  fn();
  const xs = [];
  for (let i = 0; i < n; i++) {
    const t0 = process.hrtime.bigint();
    fn();
    xs.push(ms(t0));
  }
  xs.sort((a, b) => a - b);
  return xs[Math.floor(xs.length / 2)];
}
const f1 = (x) => x.toFixed(1).padStart(7) + " ms";

// ── Stubs: the database (sql.js through h.q) and the native modules GameContext pulls in
const TEAM_COLS = "team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count";
let dbMs = 0;
const timedQ = async (sql) => {
  const t0 = process.hrtime.bigint();
  const r = await q(sql);
  dbMs += ms(t0);
  return r;
};
const dbStub = {
  initDatabase: async () => true,
  getAllTeams: () => timedQ(`SELECT ${TEAM_COLS} FROM teams ORDER BY avg_overall DESC`),
  getPlayersForTeams: (ids) => (ids.length ? timedQ(`SELECT * FROM players WHERE team_id IN (${ids.map(Number).join(",")}) ORDER BY overall DESC`) : []),
  getTransferMarketPlayers: ({ minOverall = 40, maxOverall = 99 } = {}) => timedQ(`SELECT * FROM players WHERE overall BETWEEN ${minOverall} AND ${maxOverall}`),
};
const host = (n) => n;
const rnStub = {
  View: host("View"), Text: host("Text"), ActivityIndicator: host("ActivityIndicator"),
  StyleSheet: { create: (o) => o, hairlineWidth: 1, flatten: (x) => x },
  Platform: { OS: "ios", select: (o) => o.ios ?? o.default },
  InteractionManager: { runAfterInteractions: () => ({ cancel() {} }) }, // no autosave during the test
  AppState: { addEventListener: () => ({ remove() {} }) },
};
const storageStub = { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, multiGet: async () => [], multiSet: async () => {}, multiRemove: async () => {} } };
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/(^|[\\/])database$/.test(request)) return dbStub;
  if (request === "react-native") return rnStub;
  if (request === "@react-native-async-storage/async-storage") return storageStub;
  if (/^expo-/.test(request)) return {};
  return origLoad.call(this, request, ...rest);
};

(async () => {
  const gs = req("src/utils/gameState.js");
  const A = gs.gameActions;
  const EF = req("src/utils/europeFlow.js");
  const EK = req("src/engine/earlyKickoffs.js");
  const E = req("src/engine/liveMatchEngine.js");
  const WF = req("src/utils/weekFlow.js");

  // ── A late-season world career ────────────────────────────────────────────
  const WEEKS = Number(process.env.WEEKS || 24);
  const tBuild = Date.now();
  let s = await worldCareer("ENG1", "Tottenham", true);
  const euro = async (st) => {
    const ids = st.world ? EF.euroSquadsNeeded(st) : [];
    if (!ids.length) return st;
    const dbIds = ids.map((id) => st.world.teams[id]?.dbId).filter((x) => x != null);
    const rows = dbIds.length ? await q(`SELECT * FROM players WHERE team_id IN (${dbIds.join(",")})`) : [];
    return gs.gameReducer(st, { type: A.SET_EURO_SQUADS, payload: { ids, rows } });
  };
  while (s.currentWeek < WEEKS) {
    s = await euro(s);
    s = EK.simEarlyKickoffs(s, { gameReducer: gs.gameReducer, gameActions: A });
    const r = playWeek(s);
    s = r.s;
    if (r.ended) break;
  }
  // Settle on the manager's match of the week (FINALIZE_MATCHDAY needs one)
  for (let g = 0; g < 8; g++) {
    const a = WF.getContinueAction(s);
    if (a.type === "match") break;
    if (a.type === "event") s = gs.gameReducer(s, { type: A.RESOLVE_EVENT, payload: { event: s.pendingEvent, choiceIndex: 0 } });
    else if (a.type === "mail") s = gs.gameReducer(s, { type: A.ANSWER_MAIL, payload: { id: a.mailId, answer: s.mailbox.find((m) => m.id === a.mailId)?.choices?.[0]?.label || "OK" } });
    else if (a.type === "advance") s = gs.gameReducer(s, { type: A.ADVANCE_WEEK });
    else break;
  }
  const stateKb = JSON.stringify(s).length / 1024;
  console.log(`career built to week ${s.currentWeek} in ${Date.now() - tBuild} ms (state ${stateKb.toFixed(0)}k JSON, ${s.matches.length} fixtures, ${s.mailbox.length} mails)`);

  // ── 1. Dispatch cost ──────────────────────────────────────────────────────
  console.log("\n== reducer cost per dispatch (median)");
  const pm = WF.getContinueAction(s);
  let result = null;
  if (pm.type === "match") {
    const m = s.matches.find((x) => x.id === pm.matchId);
    const live = E.createLiveMatch({ match: m, homeTeam: s.teams.find((t) => t.id === m.homeTeam), awayTeam: s.teams.find((t) => t.id === m.awayTeam), playerTeamId: s.playerTeam, seed: 7, tactics: s.tactics });
    E.simulateToEnd(live);
    result = E.buildMatchResult(live);
  }
  const afterMatch = result ? gs.gameReducer(s, { type: A.FINALIZE_MATCHDAY, payload: result }) : s;
  const cost = {
    FINALIZE_MATCHDAY: result ? bench(() => gs.gameReducer(s, { type: A.FINALIZE_MATCHDAY, payload: result }), 5) : null,
    ADVANCE_WEEK: bench(() => gs.gameReducer(afterMatch, { type: A.ADVANCE_WEEK }), 5),
    UPDATE_MAIL_SETTINGS: bench(() => gs.gameReducer(s, { type: "UPDATE_MAIL_SETTINGS", payload: { toasts: "important" } }), 21),
    MARK_ALL_MAIL_READ: bench(() => gs.gameReducer(s, { type: A.MARK_ALL_MAIL_READ }), 21),
    SET_TRAINING: bench(() => gs.gameReducer(s, { type: A.SET_TRAINING, payload: s.training }), 21),
  };
  Object.entries(cost).forEach(([k, v]) => v != null && console.log(`  ${k.padEnd(22)} ${f1(v)}`));
  ok(cost.FINALIZE_MATCHDAY == null || cost.FINALIZE_MATCHDAY < 600, "FINALIZE_MATCHDAY under 600 ms");
  ok(cost.ADVANCE_WEEK < 600, "ADVANCE_WEEK under 600 ms");
  ok(cost.UPDATE_MAIL_SETTINGS < 25 && cost.MARK_ALL_MAIL_READ < 25 && cost.SET_TRAINING < 25, "UI-only actions under 25 ms");
  // The wrappers every hooked action pays
  const HH = req("src/utils/headToHead.js");
  const MS = req("src/utils/mailSettings.js");
  const wrap = { syncCareerResults: bench(() => HH.syncCareerResults(s), 21), pruneOldMail: bench(() => MS.pruneOldMail(s), 21) };
  console.log(`  wrappers: careerResults sync ${wrap.syncCareerResults.toFixed(2)} ms, mail pruning ${wrap.pruneOldMail.toFixed(2)} ms`);
  ok(wrap.syncCareerResults < 15 && wrap.pruneOldMail < 15, "career-results sync and mail pruning stay cheap");

  // ── 2. Matchday badge check: old vs new ───────────────────────────────────
  console.log("\n== badges (every player of every club that played re-checks 24 badges)");
  const B = req("src/utils/badgeSystem.js");
  const oldUpdate = (player) => {
    const out = [];
    player.badges = { ...(player.badges || {}) };
    const cs = B.getPlayerCareerStats(player);
    Object.keys(B.BADGE_DEFINITIONS).forEach((id) => {
      const pr = B.calculateBadgeProgress(player, id, cs);
      for (const lv of ["diamond", "gold", "silver", "bronze"]) {
        if (pr[lv].completed) {
          if (B.awardBadge(player, id, lv)) out.push(`${id}:${lv}`);
          break;
        }
      }
    });
    return out;
  };
  const everyone = s.teams.flatMap((t) => t.players);
  // Make some badges due: double every player's stats (so both versions award)
  const boosted = everyone.map((p) => ({ ...p, badges: {}, statistics: Object.fromEntries(Object.entries(p.statistics || {}).map(([k, v]) => [k, Object.fromEntries(Object.entries(v || {}).map(([a, b]) => [a, typeof b === "number" ? b * 6 : b]))])) }));
  let same = true;
  let awarded = 0;
  for (const p of boosted) {
    const a = { ...p };
    const b = { ...p };
    const ra = oldUpdate(a).join();
    const rb = B.updatePlayerBadges(b).map((x) => `${x.badgeId}:${x.level}`).join();
    awarded += rb ? rb.split(",").length : 0;
    if (ra !== rb || JSON.stringify(a.badges) !== JSON.stringify(b.badges)) same = false;
  }
  ok(same && awarded > 0, `new badge check awards exactly what the old one did (${awarded} badges over ${boosted.length} players)`);
  const tOldB = bench(() => everyone.forEach((p) => oldUpdate({ ...p })), 5);
  const tNewB = bench(() => everyone.forEach((p) => B.updatePlayerBadges({ ...p })), 5);
  console.log(`  ${everyone.length} players: old ${f1(tOldB)}, new ${f1(tNewB)} (${(tOldB / tNewB).toFixed(1)}x)`);
  ok(tNewB < tOldB, "badge check is faster");
  if (result) {
    // The whole matchday with the old check swapped in (matchdayFinalizer reads the live export)
    const newUpdate = B.updatePlayerBadges;
    B.updatePlayerBadges = (p) => oldUpdate(p).map((k) => ({ badgeId: k.split(":")[0], level: k.split(":")[1], badge: B.BADGE_DEFINITIONS[k.split(":")[0]] }));
    const tFmOld = bench(() => gs.gameReducer(s, { type: A.FINALIZE_MATCHDAY, payload: result }), 5);
    B.updatePlayerBadges = newUpdate;
    const tFmNew = bench(() => gs.gameReducer(s, { type: A.FINALIZE_MATCHDAY, payload: result }), 5);
    console.log(`  FINALIZE_MATCHDAY with the old badge check ${f1(tFmOld)} -> now ${f1(tFmNew)}`);
  }

  // ── 3. Squad builder pools ────────────────────────────────────────────────
  console.log("\n== squad builder pools (squadPool.js)");
  const SP = req("src/screens/customTeam/squadPool.js");
  const F = req("src/utils/fictional.js");
  SP.clearPoolCache();
  const loadT = async (fn) => {
    dbMs = 0;
    const t0 = process.hrtime.bigint();
    const out = await fn();
    return { out, t: ms(t0), db: dbMs };
  };
  const w1 = await loadT(() => SP.loadWorld(false));
  const w2 = await loadT(() => SP.loadWorld(false));
  const items1 = bench(() => w1.out.map(SP.poolItem), 1);
  console.log(`  World (look-alike names): first open ${f1(w1.t)} (database ${w1.db.toFixed(0)} ms, naming ${(w1.t - w1.db).toFixed(0)} ms), reopened ${f1(w2.t)}; ${w1.out.length} rows, list items ${items1.toFixed(1)} ms`);
  ok(w2.out === w1.out && w2.t < 50, "World pool is cached for the session (reopening the builder doesn't reload 18k rows)");
  ok(w1.out.map(SP.poolItem)[5] === w1.out.map(SP.poolItem)[5], "list items are memoised per row");
  // Same rows as the per-row fictionalizePlayerRow (country pool: deterministic order)
  const c1 = await loadT(() => SP.loadCountry("ENG1", false));
  const raw = await q(`SELECT * FROM players WHERE player_id IN (${c1.out.map((p) => p.player_id).join(",")})`);
  const exp = new Map(raw.map((p) => [p.player_id, JSON.stringify(F.fictionalizePlayerRow(p, {}))]));
  ok(c1.out.every((p) => exp.get(p.player_id) === JSON.stringify(p)), `look-alike rows identical to fictionalizePlayerRow (${c1.out.length} country rows)`);
  // Naming cost: per-row copies (old) vs in-place with one club name per club (new)
  const sample = raw.slice(0, 1500);
  const tOldName = bench(() => sample.map((p) => F.fictionalizePlayerRow(p, {})), 5);
  console.log(`  naming 1.5k rows the old way: ${f1(tOldName)} (×12 for the world pool)`);
  const c2 = await loadT(() => SP.loadCountry("ENG1", false));
  ok(c2.out === c1.out, "Country pool cached too");

  // ── 4. Friendlies ─────────────────────────────────────────────────────────
  console.log("\n== friendlies (friendlies.js)");
  const FR = req("src/utils/friendlies.js");
  const opps = FR.friendlyOpponents(s);
  const tOpps = bench(() => FR.friendlyOpponents(s), 11);
  const other = opps.find((o) => !o.sameLeague) || opps[0];
  const tDates = bench(() => FR.friendlyDates(s, other.id), 11);
  const d0 = FR.friendlyDates(s, other.id)[0];
  const tCheck = bench(() => FR.canSchedule(s, { oppId: other.id, week: d0?.week, day: d0?.day }), 11);
  const tOldCheckOpp = bench(() => FR.friendlyOpponents(s).find((o) => String(o.id) === String(other.id)), 11);
  const tNewCheckOpp = bench(() => FR.friendlyOpponent(s, other.id), 11);
  console.log(`  invite list ${opps.length} clubs ${f1(tOpps)}; dates for one club ${f1(tDates)}; booking check ${f1(tCheck)} (its opponent lookup ${tOldCheckOpp.toFixed(2)} -> ${tNewCheckOpp.toFixed(2)} ms)`);
  ok(opps.every((o, i) => i % 37 !== 0 || JSON.stringify(FR.friendlyOpponent(s, o.id)) === JSON.stringify(o)), "single-club lookup gives the list's entry");
  ok(FR.friendlyOpponent(s, s.playerTeam) === null, "own club is not an opponent");
  ok(tOpps < 100 && tCheck < 50, "invite list < 100 ms, booking check < 50 ms");

  // ── 5. Club Office / Training helpers ─────────────────────────────────────
  console.log("\n== Club Office / Training helpers");
  const GB = req("src/utils/groundBuilder.js");
  const CF = req("src/utils/clubForecasts.js");
  const FT = req("src/utils/fitness.js");
  const oldEffects = (ground) => {
    const L = (t) => GB.groundBuildings(ground).filter((b) => b.type === t).reduce((x, b) => x + (b.level || 0), 0);
    return { bar: L("bar"), foodStand: L("foodStand"), toilets: L("toilets"), hotel: L("hotel"), fanShop: GB.buildingLevel(ground, "fanShop"), clubhouse: GB.buildingLevel(ground, "clubhouse") };
  };
  const ge = GB.groundEffects(s.ground);
  const oe = oldEffects(s.ground);
  ok(ge.servingCapacity === 6000 + oe.foodStand * 2500 + oe.bar * 2000 && ge.toiletCapacity === 9000 + oe.toilets * 6000 && ge.hotelLevel === oe.hotel && ge.shopLevel === oe.fanShop && ge.clubhouseLevel === oe.clubhouse, "groundEffects unchanged (single pass)");
  const roles = Object.keys(s.staff || {}).length ? Object.keys(s.staff) : ["headCoach", "stadiumManager", "physio"];
  const tStaff = bench(() => roles.forEach((r) => CF.staffSentence(s, r)), 11);
  console.log(`  ground effects ${bench(() => GB.groundEffects(s.ground), 21).toFixed(3)} ms; ${roles.length} staff lines ${tStaff.toFixed(2)} ms`);
  const squad = s.teams.find((t) => t.id === s.playerTeam).players;
  const ro = FT.recoveryOptions();
  const oldDays = (p) => {
    if (!p || (p.fitness ?? 100) >= 95) return null;
    let cur = p;
    for (let d = 1; d <= 35; d++) {
      cur = FT.recoverPlayer(cur, 1, ro);
      if ((cur.fitness ?? 100) >= 95) return d;
    }
    return 35;
  };
  const tired = squad.map((p, i) => ({ ...p, fitness: 40 + (i * 7) % 55, fatigue: (i * 13) % 60 }));
  ok(tired.every((p) => oldDays(p) === FT.daysToRecover(p, ro, 95)), "daysToRecover unchanged (slim copy)");
  const tOldDays = bench(() => tired.forEach(oldDays), 11);
  const tNewDays = bench(() => tired.forEach((p) => FT.daysToRecover(p, ro, 95)), 11);
  console.log(`  "fresh in" for ${tired.length} tired players: old ${tOldDays.toFixed(2)} ms, new ${tNewDays.toFixed(2)} ms`);

  // ── 6. React: who re-renders on a dispatch ────────────────────────────────
  console.log("\n== re-renders per dispatch (real GameProvider, fake DOM)");
  require("./_dom.js");
  // The provider's background effects (euro squads, saves) finish outside act(): quiet
  const quiet = { error: console.error, warn: console.warn, log: console.log };
  console.error = () => {};
  console.warn = () => {};
  const React = require("react");
  const { createRoot } = require("react-dom/client");
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const GC = req("src/context/GameContext.js");
  const renders = {};
  let dispatch = null;
  const Screen = ({ name }) => {
    const { state, dispatch: d } = GC.useGame();
    renders[name] = (renders[name] || 0) + 1;
    if (name === "focused") dispatch = d;
    return React.createElement("Text", null, `${name}:${(state.mailbox || []).filter((m) => !m.read).length}`);
  };
  const Outside = () => {
    GC.useGame();
    renders.outside = (renders.outside || 0) + 1;
    return null;
  };
  const tree = React.createElement(
    GC.GameProvider,
    null,
    React.createElement(GC.HoldGameWhenBlurred, { active: false }, React.createElement(Screen, { name: "blurred" })),
    React.createElement(GC.HoldGameWhenBlurred, { active: true }, React.createElement(Screen, { name: "focused" })),
    React.createElement(Outside),
  );
  const root = createRoot(require("./_dom.js").container());
  await React.act(async () => root.render(tree));
  await React.act(async () => new Promise((r) => setTimeout(r, 20)));
  await React.act(async () => dispatch({ type: A.LOAD_GAME, payload: { ...s, mailbox: s.mailbox.map((m) => ({ ...m, read: false })) } }));
  const base = { ...renders };
  const N = 10;
  for (let i = 0; i < N; i++) {
    // eslint-disable-next-line no-loop-func
    await React.act(async () => dispatch({ type: A.MARK_MAIL_READ, payload: s.mailbox[i % s.mailbox.length]?.id }));
  }
  const d = (k) => (renders[k] || 0) - (base[k] || 0);
  quiet.log(`  ${N} dispatches: focused screen ${d("focused")} renders, blurred screen ${d("blurred")}, root-level UI ${d("outside")}`);
  ok(d("focused") >= N - 1 && d("outside") >= N - 1, "the focused screen and root-level UI still follow every dispatch");
  ok(d("blurred") === 0, "a screen that isn't focused no longer re-renders on every dispatch (was one render per dispatch)");
  await React.act(async () => root.render(React.cloneElement(tree, null,
    React.createElement(GC.HoldGameWhenBlurred, { active: true }, React.createElement(Screen, { name: "blurred" })),
    React.createElement(GC.HoldGameWhenBlurred, { active: true }, React.createElement(Screen, { name: "focused" })),
    React.createElement(Outside))));
  const text = JSON.stringify(require("./_dom.js").doc.body.textContent);
  const unread = (st) => (st.mailbox || []).filter((m) => !m.read).length;
  ok(/blurred:(\d+)/.exec(text)?.[1] === /focused:(\d+)/.exec(text)?.[1], `focused again, the held screen catches up (${/blurred:(\d+)/.exec(text)?.[1]} unread)`);
  void unread;
  root.unmount();
  Object.assign(console, quiet);

  console.log(fails ? `\n${fails} FAILED` : "\nall perf checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
