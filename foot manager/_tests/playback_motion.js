// Live match view: players keep moving, play leads into every set piece, and
// the clock / commentary / momentum bar only move with football on the pitch.
// Drives the real path MatchDayScreen uses: liveMatchEngine minute by minute →
// choreographer.scriptForMoment at the default highlight level (Full) → playback.
// Key mode (fast-forward between key moments) is covered by match_modes.js.
const h = require("./h.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

const E = h.req("src/engine/liveMatchEngine.js");
const C = h.req("src/engine/choreographer.js");
const PB = h.req("src/engine/playback.js");

const DT = 16;
const SAMPLE = 100; // ms of pitch time between position samples
const STILL = 0.5; // m/s: a player moving slower than this is standing

/** One match, played like MatchDayScreen.runLoop, with everything recorded. */
function playMatch(eng, level) {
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
  const rec = {
    samples: [], // { t, speeds[], kind, mode, phase }
    display: [], // { t, what, value }
    setPieces: [], // { caption, kind, before, spot, recent }
    gates: [], // ms the clock was held for each kick
    scripts: [],
    t: 0,
    log: S.logRef.current,
  };
  const ids = () => [...eng.home.onPitch, ...eng.away.onPitch].map((p) => String(p.id));
  let last = null;
  let acc = 0;
  const ballTrail = []; // { t, x, y } last few seconds
  const sample = (script) => {
    acc += DT;
    if (acc < SAMPLE) return;
    const pl = S.playRef.current;
    const f = pl && pl.script.frames[pl.idx];
    const cur = {};
    for (const id of ids()) if (S.posRef.current[id]) cur[id] = { ...S.posRef.current[id] };
    if (last) {
      const speeds = [];
      for (const id of Object.keys(cur)) if (last[id]) speeds.push(Math.hypot(cur[id].x - last[id].x, cur[id].y - last[id].y) / (acc / 1000));
      rec.samples.push({ t: rec.t, speeds, kind: script.kind, mode: f?.mode, phase: pl?.phase });
    }
    last = cur;
    acc = 0;
  };
  let display = { minute: 0, commentary: 0, momentum: 0 };
  const show = (patch) => {
    for (const [k, v] of Object.entries(patch)) if (display[k] !== v) rec.display.push({ t: rec.t, what: k, value: v });
    display = { ...display, ...patch };
  };

  E.stepMinute(eng); // kick-off (MatchDayScreen's engine starts here)
  PB.resetPitch(S, ctxFor("1H"));
  let idx = eng.moments.length - 1; // the kick-off moment
  eng.moments[idx].commentaryEnd = eng.commentary.length;
  eng.moments[idx].momentum = eng.momentum;
  const queue = [];
  let guard = 0;
  while (guard++ < 600) {
    while (idx < eng.moments.length) queue.push(eng.moments[idx++]);
    if (!queue.length) {
      if (eng.period === "FT") break;
      E.stepMinute(eng);
      while (idx < eng.moments.length) {
        const mo = eng.moments[idx++];
        mo.commentaryEnd = eng.commentary.length;
        mo.momentum = eng.momentum;
        queue.push(mo);
      }
      continue;
    }
    const mo = queue.shift();
    show({ minute: mo.minute });
    const ctx = { ...ctxFor(mo.period), next: queue[0] || null };
    const script = C.scriptForMoment(mo, level, ctx);
    let done = false;
    PB.startScript(S, script, ctx, () => (done = true));
    const t0 = rec.t;
    let prevIdx = -1;
    let gateStart = null;
    while (!done && rec.t - t0 < 120000) {
      const before = { ...S.ballRef.current };
      PB.stepPlayback(S, DT);
      rec.t += DT;
      const pl = S.playRef.current;
      if (pl && pl.idx !== prevIdx) {
        const f = pl.script.frames[pl.idx];
        // A restart: the referee puts the ball on its spot / it is fetched there
        if (f && f.mode === "set" && (f.spot || f.place) && /Corner|Free kick|Throw-in|Goal kick/.test(f.caption || "")) {
          const recent = ballTrail.filter((b) => rec.t - b.t < 6000);
          rec.setPieces.push({ caption: f.caption, kind: script.kind, before, spot: { ...f.ball }, recent, side: f.poss, script: pl.script });
        }
        prevIdx = pl.idx;
      }
      if (pl && pl.phase === "gate" && gateStart == null) gateStart = rec.t;
      if (pl && pl.phase !== "gate" && gateStart != null) {
        rec.gates.push({ ms: rec.t - gateStart, kind: script.kind });
        gateStart = null;
      }
      const b = S.ballRef.current;
      ballTrail.push({ t: rec.t, x: b.x, y: b.y });
      if (ballTrail.length > 600) ballTrail.shift();
      sample(script);
    }
    ok(done, `script ${script.kind} for ${mo.kind} finished`);
    rec.scripts.push({ kind: script.kind, moment: mo.kind, minute: mo.minute, ms: rec.t - t0, frames: script.frames.length });
    // Between scripts (the screen fetching the next minute) nobody freezes
    if (rec.scripts.length === 25) {
      const p0 = JSON.parse(JSON.stringify(S.posRef.current));
      for (let t = 0; t < 1500; t += DT) PB.idleStep(S, DT);
      rec.idleMoved = Object.keys(p0).filter((id) => S.posRef.current[id] && Math.hypot(S.posRef.current[id].x - p0[id].x, S.posRef.current[id].y - p0[id].y) > 0.5).length;
      rec.idleOf = Object.keys(p0).length;
    }
    show({ commentary: Math.max(display.commentary, mo.commentaryEnd || 0), momentum: mo.momentum ?? 0 });
  }
  rec.S = S;
  return rec;
}

(async () => {
  const s = await h.career("Premier League", "Tottenham");
  const teams = s.teams;
  const level = "full"; // MatchDayScreen's default (the old "extended" level now plays as Full)

  const all = { samples: [], setPieces: [], gates: [], scripts: [], log: [], display: [] };
  const wall = [];
  console.log(`== playback motion (${level} highlights, like MatchDayScreen)`);
  // Four at the default level: every moment in full (throw-ins, goal kicks
  // and every foul get their own scripts)
  for (let i = 0; i < 4; i++) {
    const lvl = level;
    const a = teams[(i * 4) % teams.length];
    const b = teams[(i * 4 + 7) % teams.length];
    const eng = E.createLiveMatch({ match: { id: `pm${i}`, week: 1 }, homeTeam: a, awayTeam: b, playerTeamId: s.playerTeam, seed: 4242 + i * 101 });
    const r = playMatch(eng, lvl);
    for (const k of Object.keys(all)) all[k].push(...r[k]);
    if (lvl === level) wall.push(r.t / PB.PLAYBACK_PACE / 60000);
    console.log(`  match ${i} (${lvl}): ${eng.score.home}-${eng.score.away}, ${r.scripts.length} scripts (${r.scripts.filter((x) => x.kind === "flow").length} as possession play), ${(r.t / 60000).toFixed(1)} min of pitch time = ${(r.t / PB.PLAYBACK_PACE / 60000).toFixed(1)} min at 1x`);

    // Clock and momentum only move with the pitch: every minute shown has
    // football in it, and they change between scripts, never on their own
    const minutes = r.display.filter((d) => d.what === "minute");
    let gaps = 0;
    for (let k = 1; k < minutes.length; k++) if (minutes[k].t - minutes[k - 1].t < 500) gaps++;
    ok(gaps === 0, `match ${i}: the clock never moves on with under 0.5 s of play since the last minute (${gaps} times)`);
    const noPlay = r.scripts.filter((x) => x.ms < 400 && x.moment !== "halftime");
    ok(noPlay.length === 0, `match ${i}: every minute is played on the pitch (${noPlay.length} scripts under 0.4 s, e.g. ${JSON.stringify(noPlay[0] || null)})`);
    // Momentum swings while the ball is moving, not while 18+ men stand still
    const still = new Set(r.samples.filter((x) => x.speeds.filter((v) => v < STILL).length >= 18).map((x) => Math.round(x.t / SAMPLE)));
    const swingsStill = r.display.filter((d) => d.what === "momentum" && still.has(Math.round(d.t / SAMPLE)));
    ok(swingsStill.length <= 2, `match ${i}: momentum bar does not swing over a frozen pitch (${swingsStill.length})`);

    ok(r.idleMoved >= 15, `match ${i}: idle pitch keeps moving between scripts (${r.idleMoved} of ${r.idleOf} moved)`);
    // …but once the teams have walked off at full time they stay off
    const S = r.S;
    const p0 = JSON.parse(JSON.stringify(S.posRef.current));
    for (let t = 0; t < 1000; t += DT) PB.idleStep(S, DT);
    const back = Object.keys(p0).filter((id) => Math.hypot(S.posRef.current[id].x - p0[id].x, S.posRef.current[id].y - p0[id].y) > 0.1).length;
    ok(back === 0, `match ${i}: nobody wanders back on after the full-time walk-off (${back})`);
  }

  // ── 1. Everyone moves ────────────────────────────────────────────────────
  // Team movement per second: mean speed of the 22 over 1 s windows
  const perSec = [];
  for (let k = 0; k + 10 <= all.samples.length; k += 10) {
    const w = all.samples.slice(k, k + 10);
    perSec.push(w.reduce((t, x) => t + x.speeds.reduce((a, v) => a + v, 0) / Math.max(1, x.speeds.length), 0) / w.length);
  }
  perSec.sort((x, y) => x - y);
  const med = perSec[perSec.length >> 1];
  const p10 = perSec[Math.floor(perSec.length * 0.1)];
  const moving = all.samples.map((x) => x.speeds.filter((v) => v >= STILL).length).sort((x, y) => x - y);
  console.log(`  team movement: median ${med.toFixed(2)} m/s per player, p10 ${p10.toFixed(2)}; players moving per sample median ${moving[moving.length >> 1]} of 22, p10 ${moving[Math.floor(moving.length * 0.1)]}`);
  ok(med >= 2.2, `players are on the move (median team speed ${med.toFixed(2)} m/s ≥ 2.2)`);
  ok(p10 >= 1.2, `even the quietest seconds have movement (p10 ${p10.toFixed(2)} m/s ≥ 1.2)`);
  ok(med <= 5, `…without being frantic (median ${med.toFixed(2)} m/s ≤ 5)`);

  // No stretch > 1.5 s with 18+ of 22 standing, except goal celebrations
  // and lining up for a kick-off
  const excused = (x) => x.mode === "celebrate" || x.mode === "kickoff" || x.phase === "kwait";
  let run = 0;
  let worst = { ms: 0 };
  const frozen = [];
  for (const x of all.samples) {
    const n = x.speeds.filter((v) => v < STILL).length;
    if (n >= 18 && !excused(x)) {
      run += SAMPLE;
      if (run > worst.ms) worst = { ms: run, kind: x.kind, mode: x.mode, phase: x.phase };
    } else {
      if (run > 1500) frozen.push(run);
      run = 0;
    }
  }
  ok(frozen.length === 0, `no window > 1.5 s with ≥ 18 players standing (${frozen.length}; longest ${worst.ms} ms in ${worst.kind}/${worst.mode}/${worst.phase})`);

  // ── 2. Play leads into every restart ─────────────────────────────────────
  const byCap = {};
  for (const sp of all.setPieces) (byCap[sp.caption] = byCap[sp.caption] || []).push(sp);
  console.log(`  restarts: ${Object.entries(byCap).map(([k, v]) => `${v.length} ${k}`).join(", ")}`);
  const out = (p) => p.x < 0 || p.x > PB_L || p.y < 0 || p.y > PB_W;
  const PB_L = C.PITCH_L;
  const PB_W = C.PITCH_W;
  const inPlayRecently = (sp) => sp.recent.some((b) => b.x > 1 && b.x < PB_L - 1 && b.y > 1 && b.y < PB_W - 1);
  const bad = [];
  for (const sp of all.setPieces) {
    const { before, spot } = sp;
    const d = Math.hypot(before.x - spot.x, before.y - spot.y);
    let good;
    if (sp.caption === "Corner") good = out(before) && (before.x < 0.5 || before.x > PB_L - 0.5) && d < 45 && inPlayRecently(sp);
    else if (sp.caption === "Throw-in") good = out(before) && (before.y < 0 || before.y > PB_W) && d < 12 && inPlayRecently(sp);
    else if (sp.caption === "Goal kick") good = out(before) && Math.abs(before.x - spot.x) < 12 && inPlayRecently(sp);
    else good = d < 4; // free kick: on the spot of the foul just shown
    if (!good) bad.push({ caption: sp.caption, kind: sp.kind, before, spot });
  }
  ok((byCap["Throw-in"] || []).length >= 5, `throw-ins checked (${(byCap["Throw-in"] || []).length})`);
  ok(all.setPieces.length >= 20, `plenty of restarts checked (${all.setPieces.length})`);
  ok((byCap.Corner || []).length >= 6, `corners checked (${(byCap.Corner || []).length})`);
  ok(bad.length === 0, `every restart is preceded by the ball going out / the foul at that spot (${bad.length} bad, e.g. ${JSON.stringify(bad[0] || null)})`);
  // A free kick is preceded by the foul that won it
  const fks = all.setPieces.filter((sp) => sp.caption === "Free kick");
  const fkNoFoul = fks.filter((sp) => {
    const frames = sp.script.frames;
    const i = frames.findIndex((f) => f.caption === "Free kick");
    return !(sp.kind === "free_kick" && (i > 0 ? frames.slice(0, i).some((f) => f.caption === "Foul" && f.whistle) : true));
  });
  ok(fkNoFoul.length === 0, `free kicks show the foul first when it was not shown on its own (${fkNoFoul.length})`);

  // ── 3. The kicker is still on the ball for every touch ──────────────────
  const kicks = all.log.filter((e) => e.type === "kick");
  const recvs = all.log.filter((e) => e.type === "receive");
  const late = all.log.filter((e) => e.type.startsWith("late"));
  ok(kicks.length > 500, `plenty of kicks (${kicks.length})`);
  ok(kicks.every((e) => e.d <= PB.KICK_R + 0.05), `every kick by a player at the ball (max ${Math.max(...kicks.map((e) => e.d)).toFixed(2)} m)`);
  ok(recvs.every((e) => e.d <= PB.RECV_R + 0.05), "every reception by a player at the ball");
  ok(late.length === 0, `no touch forced after a timeout (${late.length})`);

  // ── 4. Gates are short: takers set off early instead of the clock waiting
  const g = all.gates.map((x) => x.ms).sort((x, y) => x - y);
  const gTotal = g.reduce((t, x) => t + x, 0) / 4;
  const longGates = all.gates.filter((x) => x.ms > 6000);
  console.log(`  gate holds: median ${g[g.length >> 1]} ms, p95 ${g[Math.floor(g.length * 0.95)]} ms, max ${g[g.length - 1]} ms, ${(gTotal / 1000).toFixed(0)} s a match`);
  ok(g[Math.floor(g.length * 0.95)] <= 2000, `95% of gate holds under 2 s (${g[Math.floor(g.length * 0.95)]} ms)`);
  ok(longGates.length === 0, `no gate holds over 6 s (${longGates.length}: ${JSON.stringify(longGates.slice(0, 3))})`);

  // ── 5. Length ────────────────────────────────────────────────────────────
  const avg = wall.reduce((t, x) => t + x, 0) / wall.length;
  console.log(`  a match at ${level} highlights takes ${avg.toFixed(1)} min at 1x (pace ${PB.PLAYBACK_PACE})`);
  // Full shows the whole match; Key (match_modes.js) is the short way to watch
  ok(avg <= 10.5, `a match in Full stays under 10.5 min at 1x (${avg.toFixed(1)})`);

  console.log(fails ? `\n${fails} PLAYBACK MOTION CHECK(S) FAILED` : "\nALL PLAYBACK MOTION CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
