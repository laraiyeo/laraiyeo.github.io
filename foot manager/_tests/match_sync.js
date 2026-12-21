// Live match view: ball/player sync for every touch, penalties (rate, flag,
// "(P.)" goal times) in the live engine and the rating-simulated AI matches.
const h = require("./h.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

const E = h.req("src/engine/liveMatchEngine.js");
const C = h.req("src/engine/choreographer.js");
const PB = h.req("src/engine/playback.js");
const X = h.req("src/engine/matchEvents.js");

/** Play a whole live match through the choreographer + playback, like MatchDayScreen. */
function playMatchVisual(eng, { dt = 16, onScript } = {}) {
  const S = PB.createPitchRefs();
  S.logRef.current = [];
  const ctxFor = (period) => ({
    dirs: { home: C.attackDir("home", period), away: C.attackDir("away", period) },
    onPitch: { home: eng.home.onPitch, away: eng.away.onPitch },
    formations: { home: eng.home.formation, away: eng.away.formation },
    roster: {},
    ball: { ...S.ballRef.current },
    positions: { ...S.posRef.current },
  });
  let idx = 0;
  let scripts = 0;
  let animMs = 0;
  let longest = { ms: 0 };
  E.stepMinute(eng); // kick-off
  PB.resetPitch(S, ctxFor("1H"));
  let guard = 0;
  while (guard++ < 400) {
    while (idx < eng.moments.length) {
      const mo = eng.moments[idx++];
      const ctx = ctxFor(mo.period);
      const script = C.buildScript(mo, ctx);
      let done = false;
      PB.startScript(S, script, ctx, () => (done = true));
      let t = 0;
      const startLog = S.logRef.current.length;
      while (!done && t < 120000) {
        PB.stepPlayback(S, dt);
        t += dt;
      }
      if (!done) ok(false, `script ${mo.kind} (${mo.outcome || ""}) never finished`);
      scripts++;
      animMs += t;
      if (t > longest.ms) longest = { ms: t, kind: mo.kind, outcome: mo.outcome, planned: script.duration };
      if (onScript) onScript(mo, script, S.logRef.current.slice(startLog), t);
    }
    if (eng.period === "FT") break;
    E.stepMinute(eng);
  }
  return { log: S.logRef.current, scripts, animMs, longest };
}

(async () => {
  const s = await h.career("Premier League", "Tottenham");
  const teams = s.teams;

  // ── 1. Ball and players stay together ────────────────────────────────────
  console.log("== touch sync (headless playback of full matches)");
  const all = [];
  let waits = [];
  const setKinds = new Set();
  for (let i = 0; i < 4; i++) {
    const a = teams[(i * 3) % teams.length];
    const b = teams[(i * 3 + 5) % teams.length];
    const eng = E.createLiveMatch({ match: { id: `sync${i}`, week: 1 }, homeTeam: a, awayTeam: b, playerTeamId: s.playerTeam, seed: 1234 + i * 77 });
    const r = playMatchVisual(eng, {
      onScript: (mo, script, log) => {
        for (const e of log) if (e.type === "kick" && e.setPiece) setKinds.add(mo.kind);
      },
    });
    all.push(...r.log);
    waits.push(...r.log.filter((e) => e.type === "receive").map((e) => e.waited));
    console.log(`  match ${i}: ${eng.score.home}-${eng.score.away}, ${r.scripts} scripts, ${(r.animMs / 60000).toFixed(1)} min of animation, ${r.log.length} touches; longest ${r.longest.kind}/${r.longest.outcome || "-"} ${(r.longest.ms / 1000).toFixed(1)}s (planned ${(r.longest.planned / 1000).toFixed(1)}s)`);
  }
  const kicks = all.filter((e) => e.type === "kick");
  const recvs = all.filter((e) => e.type === "receive");
  const late = all.filter((e) => e.type.startsWith("late"));
  const badKicks = kicks.filter((e) => !(e.d <= PB.KICK_R + 0.05));
  const badRecv = recvs.filter((e) => !(e.d <= PB.RECV_R + 0.05));
  ok(kicks.length > 400, `plenty of kicks checked (${kicks.length})`);
  ok(recvs.length > 200, `plenty of receptions checked (${recvs.length})`);
  ok(badKicks.length === 0, `every kick is struck by a player at the ball (${badKicks.length} bad, e.g. ${JSON.stringify(badKicks[0] || null)})`);
  ok(badRecv.length === 0, `every reception is by a player at the ball (${badRecv.length} bad, e.g. ${JSON.stringify(badRecv[0] || null)})`);
  ok(late.length === 0, `no touch had to be forced after a timeout (${late.length}, e.g. ${JSON.stringify(late[0] || null)})`);
  for (const k of ["corner", "throw_in", "free_kick", "goal_kick"])
    ok(setKinds.has(k), `set pieces of kind ${k} were taken by a taker standing on the ball`);
  waits.sort((x, y) => x - y);
  const avgWait = waits.reduce((t, w) => t + w, 0) / Math.max(1, waits.length);
  const p90 = waits[Math.floor(waits.length * 0.9)] || 0;
  console.log(`  kicks ${kicks.length} (max dist ${Math.max(...kicks.map((e) => e.d)).toFixed(2)} m), receptions ${recvs.length} (max ${Math.max(...recvs.map((e) => e.d)).toFixed(2)} m), receiver wait avg ${avgWait.toFixed(0)} ms, p90 ${p90} ms`);
  ok(avgWait < 250, `receivers arrive about when the ball does (avg wait ${avgWait.toFixed(0)} ms)`);
  ok(p90 < 600, `90% of receptions need under 0.6 s of waiting (p90 ${p90} ms)`);

  // A corner: the cross only comes once the taker has reached the flag and set himself
  {
    const a = teams[0], b = teams[1];
    const eng = E.createLiveMatch({ match: { id: "cx", week: 1 }, homeTeam: a, awayTeam: b, playerTeamId: s.playerTeam, seed: 99 });
    E.stepMinute(eng);
    const S = PB.createPitchRefs();
    S.logRef.current = [];
    const ctx = { dirs: { home: 1, away: -1 }, onPitch: { home: eng.home.onPitch, away: eng.away.onPitch }, formations: { home: eng.home.formation, away: eng.away.formation }, ball: { x: 52.5, y: 34, z: 0 }, positions: {} };
    PB.resetPitch(S, ctx);
    const taker = eng.home.onPitch.filter((p) => p.position === "DEF")[0];
    const target = eng.home.onPitch.filter((p) => p.position === "FWD")[0] || eng.home.onPitch[9];
    const mo = { id: 5, minute: 10, period: "1H", kind: "corner", side: "home", outcome: "cleared", cornerSide: "top", players: { taker: taker.id, target: target.id, gk: eng.away.onPitch[0].id } };
    const script = C.buildScript(mo, { ...ctx, ball: S.ballRef.current });
    let done = false;
    PB.startScript(S, script, ctx, () => (done = true));
    let t = 0;
    let crossAt = null;
    while (!done && t < 60000) {
      const before = S.logRef.current.length;
      PB.stepPlayback(S, 16);
      t += 16;
      const k = S.logRef.current.slice(before).find((e) => e.type === "kick" && e.pid === taker.id);
      if (k && crossAt == null) crossAt = { t, d: k.d, ball: k.ball };
    }
    ok(crossAt, "the corner was crossed by the named taker");
    ok(crossAt && crossAt.d <= PB.KICK_R + 0.05, `taker was on the ball when he crossed it (${crossAt && crossAt.d.toFixed(2)} m)`);
    ok(crossAt && (crossAt.ball.x > 100 || crossAt.ball.x < 5) && (crossAt.ball.y < 2 || crossAt.ball.y > 66), `cross struck from the corner flag (${crossAt && JSON.stringify(crossAt.ball)})`);
    // A centre-back starting near his own box needs a while to get there: the
    // script waits instead of crossing at its nominal 2.3 s.
    ok(crossAt && crossAt.t > 2300, `delivery waited for the taker (${crossAt && crossAt.t} ms > 2300 ms planned)`);
  }

  // ── 2. Penalties in the live engine ──────────────────────────────────────
  console.log("== penalties (live engine)");
  let pens = 0, penGoals = 0, missed = 0, N = 700, scoreMismatch = 0, flagMissing = 0, wrongTaker = 0;
  for (let i = 0; i < N; i++) {
    const a = teams[i % teams.length], b = teams[(i * 7 + 3) % teams.length];
    if (a.id === b.id) continue;
    const m = E.createLiveMatch({ match: { id: "p" + i, week: 1 }, homeTeam: a, awayTeam: b, playerTeamId: s.playerTeam, seed: i * 977 + 1 });
    E.simulateToEnd(m);
    const awards = m.events.filter((e) => e.type === "penalty");
    pens += awards.length;
    const pg = m.events.filter((e) => e.type === "goal" && X.isPenaltyGoal(e));
    penGoals += pg.length;
    missed += m.events.filter((e) => e.type === "penalty_missed").length;
    pg.forEach((g) => { if (!g.penalty) flagMissing++; });
    awards.forEach((aw) => {
      const side = aw.teamId === m.home.teamId ? "home" : "away";
      // Who was on the pitch when it was given: drop men already subbed off or
      // sent off (by event order — a sub can come on and take one in the same minute)
      const at = m.events.indexOf(aw);
      const gone = new Set(m.events.filter((e, i) => (e.type === "substitution" ? e.teamId === aw.teamId : e.type === "red_card" && e.teamId === aw.teamId) && i < at).map((e) => e.playerOutId || e.playerId));
      const later = new Set(m.events.filter((e, i) => e.type === "substitution" && e.teamId === aw.teamId && i > at).map((e) => e.playerInId));
      const pool = [...m[side].onPitch, ...m[side].used, ...m[side].sentOff].filter((p) => p.position !== "GK" && !gone.has(p.id) && !later.has(p.id));
      const best = X.penaltyTaker(pool, m[side].penaltyTaker);
      if (!pool.some((p) => p.id === aw.playerId)) wrongTaker++;
      else if (!m[side].penaltyTaker && X.penaltySkill(pool.find((p) => p.id === aw.playerId)) + 1e-9 < X.penaltySkill(best)) wrongTaker++;
    });
    const gH = m.events.filter((e) => e.type === "goal" && e.teamId === m.home.teamId).length;
    const gA = m.events.filter((e) => e.type === "goal" && e.teamId === m.away.teamId).length;
    if (gH !== m.score.home || gA !== m.score.away) scoreMismatch++;
  }
  const rate = pens / N, conv = penGoals / Math.max(1, pens);
  console.log(`  ${N} matches: ${rate.toFixed(3)} penalties/match, ${(conv * 100).toFixed(1)}% scored, ${missed} missed`);
  ok(rate >= 0.22 && rate <= 0.38, `penalty rate ~0.25–0.35 a match (${rate.toFixed(3)})`);
  ok(conv >= 0.68 && conv <= 0.86, `penalties scored ~75–80% (${(conv * 100).toFixed(1)}%)`);
  ok(penGoals + missed === pens, `every penalty is either scored or missed (${penGoals}+${missed} vs ${pens})`);
  ok(flagMissing === 0, "penalty goals carry penalty: true");
  ok(scoreMismatch === 0, "goal events (incl. penalties) add up to the score");
  ok(wrongTaker === 0, `penalties are taken by an on-pitch player who is the designated/best taker (${wrongTaker} odd)`);

  // Commentary and the visual script show it
  {
    let m = null;
    for (let i = 0; i < 200 && !m; i++) {
      const c = E.createLiveMatch({ match: { id: "pc" + i, week: 1 }, homeTeam: teams[0], awayTeam: teams[5], playerTeamId: s.playerTeam, seed: 5000 + i });
      E.simulateToEnd(c);
      if (c.moments.some((mo) => mo.kind === "penalty" && mo.outcome === "goal")) m = c;
    }
    ok(m, "found a match with a scored penalty");
    if (m) {
      ok(m.commentary.some((c) => /PENALTY!/.test(c.text)), "commentary announces the penalty");
      const mo = m.moments.find((x) => x.kind === "penalty" && x.outcome === "goal");
      ok(C.shouldShowMoment(mo, "key"), "penalties are shown even on key-moments-only");
      const ctx = { dirs: { home: 1, away: -1 }, onPitch: { home: m.home.onPitch, away: m.away.onPitch }, formations: {}, ball: { x: 52.5, y: 34, z: 0 }, positions: {} };
      const sc = C.buildScript(mo, ctx);
      ok(sc.frames.some((f) => f.banner?.kind === "penalty"), "live view shows a PENALTY! banner");
      ok(sc.frames.some((f) => f.banner?.kind === "goal" && /Penalty/.test(f.banner.sub2 || "")), "goal banner marks it as a penalty");
      const g = m.events.find((e) => e.type === "goal" && e.penalty);
      ok(/\(P\.\)$/.test(X.goalMinuteText(g)), `goal time shows (P.): ${X.goalMinuteText(g)}`);
    }
  }

  // ── 3. Penalties in rating-simulated AI matches ───────────────────────────
  console.log("== penalties (AI simulated matches)");
  const M = h.req("src/utils/matchSimulation.js");
  let aiPenGoals = 0, aiMissed = 0, aiGoals = 0, aiBadTaker = 0, aiMissAsGoal = 0;
  const AN = 1500;
  for (let i = 0; i < AN; i++) {
    const a = teams[i % teams.length], b = teams[(i * 7 + 3) % teams.length];
    if (a.id === b.id) continue;
    const r = M.simulateMatch(a.id, b.id, teams);
    const pg = r.events.filter((e) => e.type === "goal" && X.isPenaltyGoal(e));
    aiPenGoals += pg.length;
    aiMissed += r.events.filter((e) => e.type === "penalty_missed").length;
    aiGoals += r.homeScore + r.awayScore;
    pg.forEach((g) => { if (!g.penalty || g.assist) aiBadTaker++; });
    const goalsH = r.events.filter((e) => e.type === "goal" && e.team === a.id).length;
    if (goalsH !== r.homeScore) aiMissAsGoal++;
  }
  const aiRate = (aiPenGoals + aiMissed) / AN;
  console.log(`  ${AN} matches: ${aiRate.toFixed(3)} penalties/match (${aiPenGoals} scored, ${aiMissed} missed), ${(aiGoals / AN).toFixed(2)} goals/match`);
  ok(aiRate >= 0.2 && aiRate <= 0.38, `AI matches award penalties at a similar rate (${aiRate.toFixed(3)})`);
  ok(aiPenGoals / Math.max(1, aiPenGoals + aiMissed) > 0.65, "most AI penalties are scored");
  ok(aiBadTaker === 0, "AI penalty goals are flagged and unassisted");
  ok(aiMissAsGoal === 0, "missed AI penalties never count as goals");

  // Penalty goals count in player stats; missed ones do not
  {
    const home = teams[2], away = teams[3];
    const taker = home.players.find((p) => p.position === "FWD") || home.players[10];
    const events = [
      { type: "goal", team: home.id, player: taker.name, playerId: taker.id, minute: 30, penalty: true, how: "penalty" },
      { type: "shot_off_target", team: home.id, player: taker.name, playerId: taker.id, minute: 60, penalty: true },
      { type: "penalty_missed", team: home.id, player: taker.name, playerId: taker.id, minute: 60 },
    ];
    const res = M.processAIMatchStats([{ id: "ps1", homeTeam: home.id, awayTeam: away.id, homeScore: 1, awayScore: 0, played: true, week: 1, events }], teams, 1);
    const acts = res.statActions || res;
    const goalsFor = (acts || []).filter((x) => String(x.playerId) === String(taker.id) && (x.statType === "goal" || x.stat === "goal")).length;
    const tallied = JSON.stringify(acts).match(new RegExp(`"playerId":"?${taker.id}"?[^}]*"goals":(\\d+)`));
    ok(goalsFor === 1 || (tallied && Number(tallied[1]) === 1), `the penalty goal counts once for the taker (${goalsFor}, ${tallied && tallied[1]})`);
  }

  // ── 4. Formatting ────────────────────────────────────────────────────────
  console.log("== (P.) goal times");
  ok(X.goalMinuteText({ type: "goal", minute: 45, penalty: true }) === "45' (P.)", "45' (P.)");
  ok(X.goalMinuteText({ type: "goal", minute: 90, added: 3, how: "penalty" }) === "90+3' (P.)", "90+3' (P.)");
  ok(X.goalMinuteText({ type: "goal", minute: 12, isPenalty: true }) === "12' (P.)", "legacy isPenalty");
  ok(X.goalMinuteText({ type: "goal", minute: 12 }) === "12'", "open-play goal has no marker");
  ok(X.goalMinuteText({ type: "goal", minute: 12, isPenalty: false }) === "12'", "isPenalty:false has no marker");
  ok(X.goalMinuteText({ type: "yellow_card", minute: 40 }) === "40'", "cards unaffected");
  const MC = h.req("src/utils/matchContext.js");
  const gg = MC.groupGoals([{ player: "Harry Kane", playerId: 1, minute: 45, penalty: true }, { player: "Harry Kane", playerId: 1, minute: 70 }]);
  ok(gg[0].minutes === "45' (P.), 70'", `live scoreboard groups as "45' (P.), 70'" (${gg[0].minutes})`);

  console.log(fails ? `\n${fails} MATCH SYNC CHECK(S) FAILED` : "\nALL MATCH SYNC CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
