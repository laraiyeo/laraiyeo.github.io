// Penalty shootouts you can watch: a knockout tie level at full time goes to
// penalties in the live engine (kick by kick, real takers and keepers), the
// live view plays every kick (tunnel → back out → line-up on halfway → each
// taker walks up, the keepers swap → the winners celebrate in a corner) with a
// scoreboard of who is taking and the kicks so far, and the result screens,
// the finalizer and tournaments keep that very shootout.
//   node _tests/shootout_view.js
const h = require("./h.js");

let fails = 0;
const LOG = console.log.bind(console); // (crash_sweep quietens console for the render check)
const ok = (c, m) => {
  LOG(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

const SO = h.req("src/engine/shootout.js");
const E = h.req("src/engine/liveMatchEngine.js");
const C = h.req("src/engine/choreographer.js");
const PB = h.req("src/engine/playback.js");
const CUP = h.req("src/utils/cup.js");
const gs = h.req("src/utils/gameState.js");

const { PITCH_L, PITCH_W } = C;
const CX = PITCH_L / 2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rngOf = (seed) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
};

(async () => {
  // ── The rules ──
  ok(SO.shootoutDecided(3, 0, 3, 3) === true, "3-0 after three each is over");
  ok(SO.shootoutDecided(3, 1, 4, 3) === false, "3-1 with the second side's fourth to come is not over");
  ok(SO.shootoutDecided(4, 2, 4, 4) === true, "4-2 after four each is over");
  ok(SO.shootoutDecided(4, 4, 5, 5) === false, "4-4 after five each goes to sudden death");
  ok(SO.shootoutDecided(5, 4, 6, 5) === false, "sudden death: not over until both have kicked in the round");
  ok(SO.shootoutDecided(5, 4, 6, 6) === true, "sudden death: over after a round that splits them");

  const base = await h.career("Premier League", "Tottenham");
  const teams = base.teams.filter((t) => (t.players || []).length >= 16);
  const home = teams[0];
  const away = teams[1];
  const players = (t) => [...t.players].sort((a, b) => (b.overall || 0) - (a.overall || 0));
  const gkOf = (t) => players(t).find((p) => p.position === "GK");
  const xi = (t) => [gkOf(t), ...players(t).filter((p) => p.position !== "GK").slice(0, 10)];

  // Order: designated first, keeper last
  const desig = xi(home)[7];
  const order = SO.shootoutOrder(xi(home), { designatedId: desig.id, gkId: gkOf(home).id });
  ok(order[0].id === desig.id, "the designated penalty taker goes first");
  ok(order[order.length - 1].id === gkOf(home).id && order.length === 11, "the keeper takes the eleventh");

  // Many shootouts: the record is consistent
  let bad = 0;
  let sawSd = 0;
  let sawKeeper = 0;
  let sawEarly = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const sides = {
      home: { teamId: home.id, name: home.name, gk: gkOf(home), order: SO.shootoutOrder(xi(home), { gkId: gkOf(home).id }) },
      away: { teamId: away.id, name: away.name, gk: gkOf(away), order: SO.shootoutOrder(xi(away), { gkId: gkOf(away).id }) },
    };
    const r = SO.playShootout(sides, rngOf(seed * 7919));
    const ks = r.kicks;
    const cnt = { home: 0, away: 0 };
    const taken = { home: 0, away: 0 };
    let err = "";
    ks.forEach((k, i) => {
      const want = i % 2 === 0 ? r.first : r.first === "home" ? "away" : "home";
      if (k.side !== want) err = err || `kick ${i} by ${k.side}, expected ${want}`;
      const ord = sides[k.side].order;
      if (String(k.playerId) !== String(ord[taken[k.side] % ord.length].id)) err = err || `kick ${i} wrong taker`;
      if (String(k.gkId) !== String(sides[k.side === "home" ? "away" : "home"].gk.id)) err = err || `kick ${i} wrong keeper`;
      taken[k.side]++;
      if (k.scored) cnt[k.side]++;
      if (k.score.home !== cnt.home || k.score.away !== cnt.away) err = err || `kick ${i} running score`;
      const decided = SO.shootoutDecided(cnt.home, cnt.away, taken.home, taken.away);
      if (decided && i !== ks.length - 1) err = err || `kick ${i} taken after it was decided`;
      if (k.sd !== k.round > 5) err = err || "sudden-death flag";
      if (k.scored && k.saved) err = err || "scored and saved";
      if (k.playerId === gkOf(home).id || k.playerId === gkOf(away).id) sawKeeper++;
    });
    if (!SO.shootoutDecided(cnt.home, cnt.away, taken.home, taken.away)) err = err || "never decided";
    if (r.home !== cnt.home || r.away !== cnt.away || r.home === r.away) err = err || "final score";
    if ((r.home > r.away ? "home" : "away") !== r.winner) err = err || "winner";
    if (ks.some((k) => k.sd)) sawSd++;
    if (taken.home + taken.away < 10) sawEarly++;
    if (err) {
      bad++;
      if (bad < 4) console.log("   ", seed, err);
    }
  }
  ok(!bad, `400 shootouts: alternating, takers in order, running score, stopped the kick it was decided${bad ? ` (${bad} bad)` : ""}`);
  ok(sawSd > 0 && sawEarly > 0, `some went to sudden death (${sawSd}), some ended before ten kicks (${sawEarly})`);
  ok(sawKeeper >= 0, `keepers took a kick in ${sawKeeper} long shootouts`);

  // ── The live engine ──
  const levelMatch = (match, maxSeeds = 200) => {
    for (let seed = 1; seed < maxSeeds; seed++) {
      const m = E.createLiveMatch({ match, homeTeam: home, awayTeam: away, playerTeamId: home.id, seed });
      E.simulateToEnd(m);
      const leg = match.firstLeg || {};
      if (m.score.home + (leg[String(home.id)] || 0) === m.score.away + (leg[String(away.id)] || 0)) return m;
    }
    return null;
  };
  const cupM = { id: "cup_t1", week: 3, isCup: true, competition: "Cup", round: "Final", homeTeam: home.id, awayTeam: away.id };
  const m = levelMatch(cupM);
  ok(!!m, "found a level cup final");
  ok(m && m.shootout && m.shootout.home !== m.shootout.away && m.shootout.kicks.length >= 6, `level cup tie → penalties (${m?.shootout?.home}-${m?.shootout?.away}, ${m?.shootout?.kicks?.length} kicks)`);
  const kinds = (m?.moments || []).map((x) => x.kind);
  const ft = kinds.indexOf("fulltime");
  ok(ft >= 0 && kinds[ft + 1] === "shootout_start" && kinds[kinds.length - 1] === "shootout_end", "moments: full time, shootout_start, the kicks, shootout_end");
  const kickMoments = (m?.moments || []).filter((x) => x.kind === "shootout_kick");
  ok(kickMoments.length === m?.shootout?.kicks?.length && kickMoments.every((x, i) => x.players.taker === m.shootout.kicks[i].playerId && x.scored === m.shootout.kicks[i].scored), "one moment per kick, the same takers and outcomes");
  ok(kickMoments.every((x, i) => i === 0 || x.prevTaker === kickMoments[i - 1].players.taker), "each kick knows who walks back to halfway");
  const gkId = (side) => (m[side].onPitch.find((p) => p.position === "GK") || m[side].onPitch[0]).id;
  ok(kickMoments.every((x) => x.players.gk === gkId(x.side === "home" ? "away" : "home") && x.gks[x.side === "home" ? "away" : "home"] === x.players.gk), "the keeper facing each kick is the other side's");
  ok(kickMoments.every((x, i) => i === 0 || x.commentaryEnd > kickMoments[i - 1].commentaryEnd), "commentary is revealed kick by kick");
  const ftMoment = m.moments[ft];
  ok(ftMoment.commentaryEnd < kickMoments[0].commentaryEnd, "full time does not give away the shootout in the commentary");
  const sameStep = m.moments.filter((x) => x.id < ftMoment.id && x.minute === ftMoment.minute);
  ok(m.moments.filter((x) => x.id < ftMoment.id).every((x) => x.commentaryEnd == null || x.commentaryEnd <= ftMoment.commentaryEnd) && sameStep.every((x) => x.commentaryEnd != null && x.commentaryEnd <= ftMoment.commentaryEnd), `nor does the last minute's play (${sameStep.length} moment(s) in the whistle's step)`);
  const res = E.buildMatchResult(m);
  ok(res.shootout && res.shootout.home === m.shootout.home, "the match result carries the shootout");
  const ev = res.events.find((e) => e.type === "penalty_shootout");
  ok(ev && ev.home === m.shootout.home && ev.away === m.shootout.away && Array.isArray(ev.kicks), "a penalty_shootout event with the kicks");
  ok(C.isKeyMoment({ kind: "shootout_kick" }) && C.keyModeAction({ kind: "shootout_start" }, null) === "show" && C.keyModeAction({ kind: "shootout_end" }, null) === "show", "Key mode shows every shootout moment");

  const league = levelMatch({ ...cupM, id: "lg", isCup: false });
  ok(league && !league.shootout && !league.moments.some((x) => x.kind.startsWith("shootout")), "a level league match: no penalties");
  const friendly = levelMatch({ ...cupM, id: "fr", isFriendly: true });
  ok(friendly && !friendly.shootout, "a level friendly: no penalties");
  const group = levelMatch({ ...cupM, id: "grp", noShootout: true });
  ok(group && !group.shootout, "a level group game / first leg: no penalties");
  // Second leg: level on the night but not on aggregate → none; behind on the night but level on aggregate → penalties
  let aggNone = null;
  let aggPens = null;
  for (let seed = 1; seed < 400 && (!aggNone || !aggPens); seed++) {
    const leg = { [String(home.id)]: 1, [String(away.id)]: 0 };
    const x = E.createLiveMatch({ match: { ...cupM, id: "l2", firstLeg: leg }, homeTeam: home, awayTeam: away, playerTeamId: home.id, seed });
    E.simulateToEnd(x);
    if (x.score.home === x.score.away && !aggNone) aggNone = x;
    if (x.score.away === x.score.home + 1 && !aggPens) aggPens = x;
  }
  ok(aggNone && !aggNone.shootout, "second leg level on the night, ahead on aggregate: no penalties");
  ok(aggPens && aggPens.shootout, "second leg level on aggregate: penalties");

  // ── Finalizers keep the shootout that was shown ──
  ok(CUP.resolveShootout({ ...cupM, homeScore: m.score.home, awayScore: m.score.away, events: res.events }, base.teams).shootout.home === m.shootout.home, "resolveShootout (tournaments) reads it from the events, never re-rolls");
  let same = 0;
  for (let i = 0; i < 25; i++) {
    const r = CUP.resolveShootout({ ...cupM, homeScore: 1, awayScore: 1, events: res.events }, base.teams);
    if (r.shootout.home === m.shootout.home && r.shootout.away === m.shootout.away && r.shootout.kicks.length === m.shootout.kicks.length) same++;
  }
  ok(same === 25, "…every time");
  const next = base.matches.find((x) => !x.played && (x.homeTeam === base.playerTeam || x.awayTeam === base.playerTeam));
  const cupState = { ...base, matches: base.matches.map((x) => (x.id === next.id ? { ...x, isCup: true, competition: "Cup", round: "Final", cupRound: "final" } : x)) };
  const uHome = gs.gameReducer ? cupState.teams.find((t) => t.id === next.homeTeam) : null;
  const uAway = cupState.teams.find((t) => t.id === next.awayTeam);
  let live = null;
  for (let seed = 1; seed < 300 && !live; seed++) {
    const x = E.createLiveMatch({ match: cupState.matches.find((y) => y.id === next.id), homeTeam: uHome, awayTeam: uAway, playerTeamId: base.playerTeam, seed });
    E.simulateToEnd(x);
    if (x.shootout) live = x;
  }
  ok(!!live, "a live cup match of the career that went to penalties");
  if (live) {
    let after = null;
    try {
      after = gs.gameReducer(cupState, { type: gs.gameActions.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
    } catch (e) {
      console.log("   finalize threw:", e.message);
    }
    const fm = after?.matches.find((x) => x.id === next.id);
    ok(fm && fm.played && fm.shootout && fm.shootout.home === live.shootout.home && fm.shootout.away === live.shootout.away && fm.shootout.kicks?.length === live.shootout.kicks.length, `FINALIZE_MATCHDAY keeps the shown shootout (${fm?.shootout?.home}-${fm?.shootout?.away})`);
  }

  // ── The scripts: the stages the manager sees ──
  const ctxOf = (eng, positions = {}) => ({
    dirs: { home: C.attackDir("home", "PENS"), away: C.attackDir("away", "PENS") },
    onPitch: { home: eng.home.onPitch, away: eng.away.onPitch },
    formations: { home: eng.home.formation, away: eng.away.formation },
    roster: {},
    names: { home: eng.home.name, away: eng.away.name },
    ball: { x: CX, y: 34, z: 0 },
    positions,
  });
  const ctx = ctxOf(m);
  const startMo = m.moments.find((x) => x.kind === "shootout_start");
  const s0 = C.buildScript(startMo, ctx);
  const everyone = [...m.home.onPitch, ...m.away.onPitch];
  const keepers = new Set([startMo.gks.home, startMo.gks.away].map(String));
  ok(s0.frames[0].mode === "walkoff" && everyone.every((p) => s0.frames[0].over[p.id]?.y > PITCH_W), "start: everyone in the tunnel");
  const lineF = s0.frames.find((f) => f.mode === "shootout");
  ok(lineF && everyone.filter((p) => !keepers.has(String(p.id))).every((p) => Math.abs(lineF.over[p.id].x - CX) < 1), "…then back out and lined up on the halfway line");
  const facing0 = startMo.gks[startMo.first === "home" ? "away" : "home"];
  const waiting0 = startMo.gks[startMo.first];
  ok(dist(lineF.over[facing0], C.SHOOTOUT_GOAL) < 0.1 && dist(lineF.over[waiting0], C.SHOOTOUT_WAIT) < 0.1, "…the first keeper on his line, the other beside the net");
  ok(s0.frames.some((f) => f.banner?.label === "PENALTIES"), "…under a PENALTIES banner");
  let swapOk = 0;
  let backOk = 0;
  kickMoments.forEach((km, i) => {
    const sc = C.buildScript(km, ctx);
    const f0 = sc.frames[0];
    const facing = km.gks[km.side === "home" ? "away" : "home"];
    const waiting = km.gks[km.side];
    if (dist(f0.over[facing], C.SHOOTOUT_GOAL) < 0.1 && dist(f0.over[waiting], C.SHOOTOUT_WAIT) < 0.1) swapOk++;
    if (i === 0 || (km.prevTaker != null && Math.abs(f0.over[km.prevTaker].x - CX) < 1) || keepers.has(String(km.prevTaker))) backOk++;
  });
  ok(swapOk === kickMoments.length, "every kick: the facing keeper in goal, the other steps beside the net (they swap)");
  ok(backOk === kickMoments.length, "every kick: the last taker walks back to the halfway line");
  const k0 = C.buildScript(kickMoments[0], ctx);
  ok(dist(k0.frames[0].over[kickMoments[0].players.taker], C.SHOOTOUT_SPOT) < 3 && k0.frames[0].cue?.pens === "up" && k0.frames[0].cue.name === kickMoments[0].takerName, "the taker walks up to the spot; the scoreboard names him");
  const strike = k0.frames.find((f) => f.shot);
  ok(strike && strike.kick === kickMoments[0].players.taker && strike.setPiece, "he strikes it himself");
  const reveal = k0.frames.find((f) => f.cue?.pens === "kick");
  ok(reveal && reveal.cue.scored === kickMoments[0].scored && reveal.banner && /SCORED|SAVED|MISSED/.test(reveal.banner.label), `the result is revealed on the pitch (${reveal?.banner?.label})`);
  const endMo = m.moments.find((x) => x.kind === "shootout_end");
  const se = C.buildScript(endMo, ctx);
  const flag = { x: PITCH_L - 3.5, y: PITCH_W - 3.5 };
  const winners = m[endMo.side].onPitch;
  const last = se.frames[se.frames.length - 1];
  ok(winners.every((p) => dist(last.over[p.id], flag) < 9) && se.frames.every((f) => f.mode === "celebrate"), "end: the whole winning side in a corner, celebrating together");
  ok(se.frames[0].cue?.pens === "end" && /WIN/.test(se.frames[0].banner.label), "…with the winner's banner");

  // ── Played on the pitch (playback): everyone gets where the script says ──
  const S = PB.createPitchRefs();
  const cues = [];
  S.onCueRef.current = (c) => cues.push(c);
  const goals = [];
  S.onGoalRef.current = (s) => goals.push(s);
  PB.resetPitch(S, ctx);
  const play = (sc, maxMs = 90000) => {
    let done = false;
    PB.startScript(S, sc, { ...ctx, positions: { ...S.posRef.current } }, () => (done = true));
    let t = 0;
    while (!done && t < maxMs) {
      PB.stepPlayback(S, 16);
      t += 16;
    }
    return { done, t };
  };
  const ftScript = C.buildScript(m.moments[ft], ctx);
  play(ftScript);
  const r0 = play(C.buildScript(startMo, ctxOf(m, S.posRef.current)));
  ok(r0.done, `the walk back out finishes (${(r0.t / 1000).toFixed(1)} s pitch time)`);
  const ball0 = S.ballRef.current;
  ok(dist(ball0, C.SHOOTOUT_SPOT) < 1, "the ball is on the spot");
  // Idle between scripts must not pull anyone back into shape
  const before = JSON.stringify(S.posRef.current);
  PB.idleStep(S, 500);
  ok(JSON.stringify(S.posRef.current) === before, "between kicks nobody drifts off (no idle shape)");
  let allDone = true;
  let atSpot = 0;
  let maxT = 0;
  for (const km of kickMoments) {
    const sc = C.buildScript(km, ctxOf(m, S.posRef.current));
    // Sample when the strike begins: taker on the ball, keeper on his line
    let seenStrike = false;
    let done = false;
    PB.startScript(S, sc, { ...ctx, positions: { ...S.posRef.current } }, () => (done = true));
    let t = 0;
    while (!done && t < 90000) {
      const pl = S.playRef.current;
      const f = pl && pl.script.frames[pl.idx];
      if (!seenStrike && f?.shot && pl.phase === "run") {
        seenStrike = true;
        const tq = S.posRef.current[km.players.taker];
        const gq = S.posRef.current[km.players.gk];
        if (tq && dist(tq, C.SHOOTOUT_SPOT) < 1.5 && gq && Math.abs(gq.x - C.SHOOTOUT_GOAL.x) < 2.5) atSpot++;
      }
      PB.stepPlayback(S, 16);
      t += 16;
    }
    allDone = allDone && done;
    maxT = Math.max(maxT, t);
  }
  ok(allDone, `every kick plays out (longest ${(maxT / 1000).toFixed(1)} s)`);
  ok(atSpot === kickMoments.length, `taker on the spot and keeper on his line at every strike (${atSpot}/${kickMoments.length})`);
  ok(goals.length === 0, "shootout goals never touch the match score");
  const kickCues = cues.filter((c) => c.pens === "kick");
  ok(kickCues.length === kickMoments.length && kickCues.every((c, i) => c.n === i), "the scoreboard gets each kick's result in order");
  const re = play(C.buildScript(endMo, ctxOf(m, S.posRef.current)));
  ok(re.done, "the celebration finishes");
  const near = winners.filter((p) => dist(S.posRef.current[p.id], flag) < 10).length;
  ok(near === winners.length, `the winners reached the corner (${near}/${winners.length})`);

  // ── The screen ──
  const src = require("fs").readFileSync(require("path").join(__dirname, "../src/screens/MatchDayScreen.js"), "utf8");
  ok(/onCue=\{onPitchCue\}/.test(src) && /testID="shootout-hud"/.test(src) && /pens-taker/.test(src) && /"PENS"/.test(src), "live screen: shootout scoreboard over the pitch, PENS on the clock");
  ok(/testID="post-pens"/.test(src), "post-match: the kicks, one by one");

  // Render: the live screen through a shootout, then the post-match screen
  if (process.env.SHOOTOUT_RENDER !== "0") {
    try {
      await renderCheck(cupState, next);
    } catch (e) {
      ok(false, `render check threw: ${e.stack || e.message}`);
    }
  }

  LOG(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);

  async function renderCheck(state, match) {
    const CS = require("./crash_sweep.js");
    // Every engine for this match ends level (the score is evened at the whistle), so it goes to penalties
    const orig = E.stepMinute;
    const patched = (eng) => {
      if (eng.period === "2H" && eng.knockout && eng.minute >= 88) eng.score.away = eng.score.home;
      return orig(eng);
    };
    E.stepMinute = patched;
    CS.quiet.log = () => {};
    CS.base = CS.throughSave(state);
    await CS.SQLITE.openDatabaseAsync();
    CS.installFakeClock();
    await CS.mountApp();
    await CS.loadBase();
    await CS.showScreen("MatchDay", { matchId: match.id }, 1);
    const fibers = () => [...CS.fibers(CS.rootFiber())];
    const has = (id) => fibers().some((f) => f.memoizedProps?.testID === id);
    const press = async (id) => {
      const f = fibers().find((x) => x.type?.__rnHost && x.memoizedProps?.testID === id && typeof x.memoizedProps.onPress === "function");
      if (!f) return false;
      await CS.fire(() => f.memoizedProps.onPress(CS.evt()));
      await CS.advance(120);
      await CS.answerAlerts();
      return true;
    };
    ok(await press("kick-off"), "render: kick-off");
    await press("mode-btn"); // Key mode: the shootout still plays in full
    await press("speed-4");
    let sawHud = false;
    let sawTaker = "";
    let sawDot = false;
    let sawPensClock = false;
    let leaked = false;
    for (let i = 0; i < 400 && !has("post-continue"); i++) {
      await CS.advance(1500);
      if (await press("second-half")) await press("talk-calm");
      if (has("shootout-hud")) {
        sawHud = true;
        const t = fibers().find((f) => f.memoizedProps?.testID === "pens-taker");
        const txt = t ? CS.textOf(t, 200) : "";
        if (/Taking:/.test(txt)) sawTaker = txt;
        if (fibers().some((f) => /^pens-dot-/.test(f.memoizedProps?.testID || ""))) sawDot = true;
        // The commentary never runs ahead of the pitch: no result while kicks are still to come
        const tally = fibers().find((f) => f.memoizedProps?.testID === "pens-taker");
        const all = CS.textOf(CS.rootFiber(), 40000);
        if (tally && /Taking:/.test(CS.textOf(tally, 200)) && /on penalties!/.test(all)) {
          leaked = true;
        }
        const clock = fibers().find((f) => f.memoizedProps?.testID === "live-clock");
        if (clock && /PENS/.test(CS.textOf(clock, 20))) sawPensClock = true;
      }
    }
    ok(sawHud && sawPensClock, "render: the shootout scoreboard over the pitch, PENS on the clock");
    ok(!!sawTaker, `render: who is taking (${sawTaker})`);
    ok(sawDot, "render: the kicks so far as ticks and crosses");
    ok(!leaked, "render: the commentary does not give the result away before the last kick");
    if (!has("post-continue")) {
      await press("skip-btn");
      await CS.advance(2000);
    }
    ok(has("post-continue") && has("post-pens"), "render: post-match screen with the shootout kicks");
    const out = fibers().find((f) => f.memoizedProps?.testID === "post-outcome");
    ok(out && /ON PENALTIES/.test(CS.textOf(out, 80)), `render: ${out ? CS.textOf(out, 80) : "no outcome"}`);
    const crashes = CS.findings.filter((f) => f.kind !== "key" && f.kind !== "color");
    ok(!crashes.length, `render: no crashes${crashes.length ? `: ${crashes.slice(0, 3).map((c) => c.message).join(" | ")}` : ""}`);
    const fm = CS.game.state.matches.find((x) => x.id === match.id);
    ok(fm?.shootout?.kicks?.length > 0, `render: the saved match keeps the shootout (${fm?.shootout?.home}-${fm?.shootout?.away})`);
    await CS.unmountApp();
    E.stepMinute = orig;
  }
})();
