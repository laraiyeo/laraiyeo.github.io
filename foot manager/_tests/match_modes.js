// Live match highlight modes: only Full and Key exist (an old "Ext" /
// "extended" value reads as Full), and Key fast-forwards between key moments,
// dropping back to the chosen speed for a lead-in before each one. Drives the
// same path as MatchDayScreen.runLoop: liveMatchEngine minute by minute →
// choreographer (keyModeAction / scriptForMoment) → playback.
const h = require("./h.js");
const path = require("path");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

// AsyncStorage stand-in (matchPrefs is device storage, not the career save)
const mem = new Map();
const fakeStorage = {
  getItem: async (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: async (k, v) => { mem.set(k, String(v)); },
};
try {
  const asPath = require.resolve("@react-native-async-storage/async-storage", { paths: [path.join(__dirname, "..")] });
  require.cache[asPath] = { id: asPath, filename: asPath, loaded: true, exports: { __esModule: true, default: fakeStorage } };
} catch (e) { /* not installed: matchPrefs is given fakeStorage explicitly below */ }

const E = h.req("src/engine/liveMatchEngine.js");
const C = h.req("src/engine/choreographer.js");
const PB = h.req("src/engine/playback.js");
const MP = h.req("src/utils/matchPrefs.js");

const DT = 16;

/**
 * One match as MatchDayScreen plays it. Returns wall-clock ms at 1x and what
 * happened to every moment ("show" / "lead" / "ff" in Key mode, "show" in Full).
 */
function playMatch(eng, mode) {
  const S = PB.createPitchRefs();
  const ctxFor = (period) => ({
    dirs: { home: C.attackDir("home", period), away: C.attackDir("away", period) },
    onPitch: { home: eng.home.onPitch, away: eng.away.onPitch },
    formations: { home: eng.home.formation, away: eng.away.formation },
    roster: {},
    ball: { ...S.ballRef.current },
    positions: { ...S.posRef.current },
  });
  const rec = { wall: 0, pitchWall: 0, ffWall: 0, log: [], resumes: [], minutes: [] };
  let momentIdx = 0;
  const queue = [];
  const stepEngine = () => {
    E.stepMinute(eng);
    const cEnd = eng.commentary.length;
    while (momentIdx < eng.moments.length) {
      const mo = eng.moments[momentIdx++];
      mo.commentaryEnd = cEnd;
      mo.momentum = eng.momentum;
      queue.push(mo);
    }
  };
  let ff = false;
  let reset = false;
  let guard = 0;
  while (guard++ < 2000) {
    while (momentIdx < eng.moments.length) queue.push(eng.moments[momentIdx++]);
    if (!queue.length) {
      if (eng.period === "FT") break;
      stepEngine(); // (half time: the screen waits for the manager here)
      if (!reset) { PB.resetPitch(S, ctxFor("1H")); reset = true; }
      continue;
    }
    const keyMode = mode === "key";
    if (keyMode && queue.length < 2 && (eng.period === "1H" || eng.period === "2H")) { stepEngine(); continue; }
    const mo = queue.shift();
    const action = keyMode ? C.keyModeAction(mo, queue[0] || null) : "show";
    rec.log.push({ mo, action });
    rec.minutes.push(mo.minute + (mo.period === "2H" || mo.period === "FT" ? 1000 : 0));
    if (action === "ff") {
      ff = true;
      const ms = C.fastForwardMs(mo);
      rec.wall += ms;
      rec.ffWall += ms;
      continue;
    }
    if (ff) {
      ff = false;
      const z = C.ballZoneFor(mo);
      const done = PB.resumePitch(S, ctxFor(mo.period), z ? { side: z.side, ax: Math.min(z.ax, 60) } : {});
      rec.resumes.push({ done, S: JSON.parse(JSON.stringify({ pos: S.posRef.current, ball: S.ballRef.current, holder: S.holderRef.current })), side: z?.side, ids: [...eng.home.onPitch, ...eng.away.onPitch].map((p) => String(p.id)) });
    }
    const ctx = { ...ctxFor(mo.period), next: queue[0] || null };
    const script = C.scriptForMoment(mo, mode, ctx);
    rec.log[rec.log.length - 1].script = script.kind;
    let done = false;
    PB.startScript(S, script, ctx, () => (done = true));
    let t = 0;
    while (!done && t < 120000) { PB.stepPlayback(S, DT); t += DT; }
    ok(done, `${mode}: script for ${mo.kind} finished`);
    const ms = t / PB.PLAYBACK_PACE;
    rec.wall += ms;
    rec.pitchWall += ms;
  }
  return rec;
}

(async () => {
  console.log("== only two modes");
  ok(JSON.stringify(C.HIGHLIGHT_MODES) === JSON.stringify(["full", "key"]), `modes are Full and Key (${JSON.stringify(C.HIGHLIGHT_MODES)})`);
  ok(JSON.stringify(Object.keys(C.HIGHLIGHT_LABEL).sort()) === JSON.stringify(["full", "key"]) && C.HIGHLIGHT_LABEL.full === "Full" && C.HIGHLIGHT_LABEL.key === "Key", "labels: Full / Key (no Ext)");
  ok(C.DEFAULT_HIGHLIGHT_MODE === "full", "default is Full");
  for (const old of ["ext", "Ext", "extended", "EXTENDED", "full", "", null, undefined, 3, "nonsense"]) ok(C.normalizeHighlightMode(old) === "full", `${JSON.stringify(old)} → full`);
  ok(C.normalizeHighlightMode("key") === "key" && C.normalizeHighlightMode(" Key ") === "key", "key stays key");
  ok(C.nextHighlightMode("full") === "key" && C.nextHighlightMode("key") === "full" && C.nextHighlightMode("extended") === "key", "the pill toggles between the two");
  const sample = [{ kind: "buildup", side: "home" }, { kind: "throw_in", side: "away" }, { kind: "attack", side: "home", outcome: "wide" }];
  ok(sample.every((m) => C.shouldShowMoment(m, "extended") === C.shouldShowMoment(m, "full") && C.shouldShowMoment(m, "full")), "an old \"extended\" level plays as Full");

  console.log("== old saved value migrates");
  mem.set(MP.HIGHLIGHT_MODE_KEY, "extended");
  ok((await MP.loadHighlightMode(fakeStorage)) === "full", "stored \"extended\" loads as full");
  ok(mem.get(MP.HIGHLIGHT_MODE_KEY) === "full", `…and is rewritten (${mem.get(MP.HIGHLIGHT_MODE_KEY)})`);
  mem.set(MP.HIGHLIGHT_MODE_KEY, "ext");
  ok((await MP.loadHighlightMode(fakeStorage)) === "full" && mem.get(MP.HIGHLIGHT_MODE_KEY) === "full", "stored \"ext\" migrates to full");
  ok((await MP.saveHighlightMode("key", fakeStorage)) === "key" && mem.get(MP.HIGHLIGHT_MODE_KEY) === "key", "Key is saved");
  ok((await MP.loadHighlightMode(fakeStorage)) === "key" && MP.cachedHighlightMode() === "key", "…and loads back (and is cached for the next match)");
  mem.clear();
  ok((await MP.loadHighlightMode(fakeStorage)) === "full", "nothing stored → full");

  console.log("== key moments");
  ok(C.isKeyMoment({ kind: "attack", outcome: "goal" }) && C.isKeyMoment({ kind: "attack", outcome: "saved" }) && C.isKeyMoment({ kind: "attack", outcome: "post" }), "goals, saves, the woodwork are key");
  ok(C.isKeyMoment({ kind: "penalty", outcome: "wide" }) && C.isKeyMoment({ kind: "foul", card: "red" }) && C.isKeyMoment({ kind: "foul", card: "second_yellow" }), "penalties and red cards are key");
  ok(!C.isKeyMoment({ kind: "foul", card: "yellow" }) && !C.isKeyMoment({ kind: "attack", outcome: "wide" }) && !C.isKeyMoment({ kind: "buildup" }) && !C.isKeyMoment({ kind: "corner", outcome: "cleared" }) && !C.isKeyMoment({ kind: "substitution" }), "bookings, wayward shots, build-up, cleared corners, subs are not");
  ok(JSON.stringify(C.keyModePlan([{ kind: "buildup" }, { kind: "turnover" }, { kind: "throw_in" }, { kind: "attack", outcome: "goal" }, { kind: "buildup" }])) === JSON.stringify(["ff", "ff", "lead", "show", "ff"]), "plan: fast-forward, lead-in, the moment, fast-forward");

  const s = await h.career("Premier League", "Tottenham");
  const teams = s.teams;
  const full = [];
  const key = [];
  const fullMoments = [];
  for (let i = 0; i < 3; i++) {
    const a = teams[(i * 5) % teams.length];
    const b = teams[(i * 5 + 3) % teams.length];
    const mk = () => E.createLiveMatch({ match: { id: `mm${i}`, week: 1 }, homeTeam: a, awayTeam: b, playerTeamId: s.playerTeam, seed: 777 + i * 31 });
    const rf = playMatch(mk(), "full");
    const engK = mk();
    const rk = playMatch(engK, "key");
    full.push(rf.wall);
    fullMoments.push(rf.log.length);
    key.push(rk.wall);
    const acts = rk.log.map((x) => x.action);
    const n = (a2) => acts.filter((x) => x === a2).length;
    console.log(`  match ${i}: ${engK.score.home}-${engK.score.away} — Full ${(rf.wall / 60000).toFixed(1)} min, Key ${(rk.wall / 60000).toFixed(1)} min (${n("show")} shown, ${n("lead")} lead-ins, ${n("ff")} fast-forwarded in ${(rk.ffWall / 1000).toFixed(0)} s)`);

    // Same moments either way (same seed, the engine does not care how it is watched)
    ok(rf.log.length === rk.log.length, `match ${i}: same moments in both modes (${rf.log.length} / ${rk.log.length})`);
    ok(rf.log.every((x) => x.action === "show" && x.script !== "flow"), `match ${i}: Full plays every moment in full on the pitch`);
    // The screen's incremental decisions match the whole-match plan
    ok(JSON.stringify(acts) === JSON.stringify(C.keyModePlan(rk.log.map((x) => x.mo))), `match ${i}: the live loop's look-ahead sees every next moment (plan matches)`);
    // Every key moment and whistle is played; every goal is on the pitch
    ok(rk.log.every((x) => !C.isKeyMoment(x.mo) || x.action === "show"), `match ${i}: every key moment is shown`);
    const goalsShown = rk.log.filter((x) => x.action === "show" && x.mo.outcome === "goal").length;
    ok(goalsShown === engK.score.home + engK.score.away, `match ${i}: every goal is shown (${goalsShown})`);
    ok(["kickoff", "halftime", "fulltime"].every((k) => rk.log.some((x) => x.mo.kind === k && x.action === "show")), `match ${i}: kick-offs and the whistles are shown`);
    // Fast-forward windows end with a lead-in at the chosen speed, then the moment
    let bad = 0;
    let windows = 0;
    for (let k = 0; k < acts.length; k++) {
      if (acts[k] === "ff" && acts[k + 1] !== "ff") {
        windows++;
        if (acts[k + 1] !== "lead" || acts[k + 2] !== "show") bad++;
      }
      if (acts[k] === "lead" && acts[k + 1] !== "show") bad++;
    }
    ok(windows >= 3, `match ${i}: several fast-forward windows (${windows})`);
    ok(bad === 0, `match ${i}: every fast-forward ends with a lead-in then the key moment (${bad} bad)`);
    const leads = rk.log.filter((x) => x.action === "lead");
    ok(leads.every((x) => x.script === "flow"), `match ${i}: lead-ins are brief possession play on the pitch`);
    ok(n("ff") >= rk.log.length * 0.4, `match ${i}: most of the match is fast-forwarded (${n("ff")} of ${rk.log.length})`);
    // The clock never runs backwards
    ok(rk.minutes.every((m, k) => k === 0 || m >= rk.minutes[k - 1]), `match ${i}: the clock only moves forward`);
    // Coming back from a fast-forward: everyone on the pitch, someone on the ball
    const badResume = rk.resumes.filter((r) => !r.done || r.ids.some((id) => { const p = r.S.pos[id]; return !p || p.x < 0 || p.x > C.PITCH_L || p.y < 0 || p.y > C.PITCH_W; }) || (r.side && !r.S.holder));
    ok(rk.resumes.length >= 3 && badResume.length === 0, `match ${i}: the pitch comes back in shape after each fast-forward (${rk.resumes.length} resumes, ${badResume.length} bad)`);
    // The fast-forward really is fast: ~16x
    const ffMoments = n("ff");
    ok(ffMoments === 0 || rk.ffWall / ffMoments <= C.FULL_MOMENT_MS / 12, `match ${i}: a fast-forwarded moment takes ≤ 1/12 of a Full one (${(rk.ffWall / Math.max(1, ffMoments)).toFixed(0)} ms)`);
  }
  const avg = (a) => a.reduce((t, x) => t + x, 0) / a.length;
  console.log(`  average at 1x: Full ${(avg(full) / 60000).toFixed(1)} min, Key ${(avg(key) / 60000).toFixed(1)} min`);
  ok(key.every((k, i) => k < full[i]), "every Key match is shorter than the same match in Full");
  ok(avg(key) <= avg(full) * 0.65, `Key is clearly shorter (${(avg(key) / avg(full) * 100).toFixed(0)}% of Full)`);
  // The engine's typical Full moment (FULL_MOMENT_MS, which paces the fast-forward) is in the right range
  const perMoment = avg(full) / avg(fullMoments);
  ok(Math.abs(C.FULL_MOMENT_MS / perMoment - 1) < 0.4, `FULL_MOMENT_MS (${C.FULL_MOMENT_MS} ms) is close to a measured Full moment (${perMoment.toFixed(0)} ms)`);

  console.log(fails ? `\n${fails} MATCH MODE CHECK(S) FAILED` : "\nALL MATCH MODE CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
