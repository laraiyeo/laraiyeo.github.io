// Performance / stability benchmark: builds a world career, plays two full
// seasons through the real reducer (user matches via the live engine), and
// reports state size, per-dispatch reducer time and save serialisation time
// as the career grows. Any action that throws is reported (and fails the run).
//   node _tests/perf.js            -> 2 seasons
//   SEASONS=3 node _tests/perf.js  -> more
const h = require("./h");
const { req, q, playWeek, worldCareer, nextSeason } = h;

const SEASONS = Number(process.env.SEASONS || 2);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

(async () => {
  const gs = req("src/utils/gameState.js");
  const save = req("src/utils/saveSystem.js");
  const EF = req("src/utils/europeFlow.js");
  const EK = req("src/engine/earlyKickoffs.js");
  const LZ = require("lz-string");
  const A = gs.gameActions;

  // The autosave as it was before (whole JSON each time, segments cached by
  // their text) — kept here to compare against saveSystem.serializeStateAsync
  let oldCache = new Map();
  const oldSerialize = (st) => {
    const clean = { ...st };
    delete clean.liveMatch;
    const json = JSON.stringify({ ...clean, savedAt: new Date().toISOString(), version: "5.0" });
    const segs = [];
    const next = new Map();
    for (let i = 0; i < json.length; i += 60000) {
      const piece = json.slice(i, i + 60000);
      let packed = oldCache.get(piece);
      if (packed === undefined) packed = LZ.compressToUTF16(piece);
      next.set(piece, packed);
      segs.push(packed);
    }
    oldCache = next;
    return segs;
  };
  const cpu = async (fn) => {
    const t = process.cpuUsage();
    const out = await fn();
    const c = process.cpuUsage(t);
    return [(c.user + c.system) / 1000, out];
  };
  const saveCost = { old: [], neu: [] };
  // UTF-8 bytes as SQLite (Android AsyncStorage) stores the compressed rows
  const utf8 = (segs) => segs.reduce((a, x) => a + Buffer.byteLength(x, "utf8"), 0);
  let peakStored = 0;

  // Time every reducer call (playWeek calls gs.gameReducer through the module object).
  const realReducer = gs.gameReducer;
  const timing = {}; // type -> [count, totalMs, maxMs]
  let thrown = [];
  gs.gameReducer = (st, action) => {
    const t0 = process.hrtime.bigint();
    let out;
    try { out = realReducer(st, action); } catch (e) { thrown.push(`${action.type}: ${e.message}`); throw e; }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const r = timing[action.type] || (timing[action.type] = [0, 0, 0]);
    r[0]++; r[1] += ms; r[2] = Math.max(r[2], ms);
    return out;
  };

  // The app loads real squads for European / cup opponents from the database
  const euro = async (s) => {
    if (!s.world) return s;
    const ids = EF.euroSquadsNeeded(s);
    if (!ids.length) return s;
    const dbIds = ids.map((id) => s.world.teams[id]?.dbId).filter((x) => x != null);
    const rows = dbIds.length ? await q(`SELECT * FROM players WHERE team_id IN (${dbIds.join(",")})`) : [];
    return gs.gameReducer(s, { type: A.SET_EURO_SQUADS, payload: { ids, rows } });
  };

  const sizeReport = (s) => {
    const parts = Object.entries(s).map(([k, v]) => [k, v === undefined ? 0 : JSON.stringify(v)?.length || 0]).sort((a, b) => b[1] - a[1]);
    return parts.slice(0, 8).map(([k, n]) => `${k}=${(n / 1024).toFixed(0)}k`).join(" ");
  };
  const measure = (s, label) => {
    const t0 = Date.now();
    const json = JSON.stringify(s);
    const tJson = Date.now() - t0;
    const t1 = Date.now();
    const segs = save.serializeState(s);
    const tSer = Date.now() - t1;
    const packed = segs.reduce((a, x) => a + x.length, 0);
    const t2 = Date.now();
    const back = save.deserializeState(segs);
    const tLoad = Date.now() - t2;
    console.log(`  [${label}] state ${(json.length / 1024).toFixed(0)}k json (${tJson}ms) -> packed ${(packed * 2 / 1024).toFixed(0)}k bytes in ${segs.length} segs, serialise ${tSer}ms, load ${tLoad}ms`);
    console.log(`      top: ${sizeReport(s)}`);
    return { bytes: json.length, packed: packed * 2, tSer, ok: !!back };
  };

  let s = await worldCareer(process.env.PERF_TIER || "ENG1", process.env.PERF_CLUB || "Tottenham", true);
  const samples = [];
  samples.push(measure(s, "start"));
  // weekly ADVANCE_WEEK cost over time
  const weekCost = [];
  for (let season = 1; season <= SEASONS; season++) {
    let ended = false, w = 0;
    while (!ended && w++ < 70) {
      s = await euro(s);
      const before = (timing.ADVANCE_WEEK || [0, 0])[1];
      const beforeF = (timing.FINALIZE_MATCHDAY || [0, 0])[1];
      try {
        // The Fixtures tab plays the fixtures that kick off before the manager's
        const e0 = process.hrtime.bigint();
        const before = s;
        s = EK.simEarlyKickoffs(s, { gameReducer: gs.gameReducer, gameActions: A });
        if (s !== before) {
          const r = timing.SIM_EARLY_KICKOFFS || (timing.SIM_EARLY_KICKOFFS = [0, 0, 0]);
          const ms = Number(process.hrtime.bigint() - e0) / 1e6;
          r[0]++; r[1] += ms; r[2] = Math.max(r[2], ms);
        }
        const r = playWeek(s); s = r.s; ended = r.ended;
      } catch (e) {
        console.log("  THROWN in week", s.currentWeek, e.stack.split("\n").slice(0, 4).join(" | "));
        fails++;
        break;
      }
      // Autosave after the week: old vs incremental serialisation (CPU ms)
      const [tOld] = await cpu(() => oldSerialize(s));
      const [tNew, segs] = await cpu(() => save.serializeStateAsync(s));
      saveCost.old.push(tOld); saveCost.neu.push(tNew);
      peakStored = Math.max(peakStored, utf8(segs));
      weekCost.push({ season, week: s.currentWeek, adv: (timing.ADVANCE_WEEK || [0, 0])[1] - before, fin: (timing.FINALIZE_MATCHDAY || [0, 0])[1] - beforeF });
      if (w % 12 === 0) samples.push(measure(s, `S${season} wk${s.currentWeek}`));
    }
    samples.push(measure(s, `S${season} end`));
    s = await nextSeason(s);
    samples.push(measure(s, `S${season + 1} start`));
  }

  console.log("\n== reducer time per action type (count / avg ms / max ms)");
  for (const [k, [n, tot, mx]] of Object.entries(timing).sort((a, b) => b[1][1] - a[1][1]).slice(0, 12)) {
    console.log(`  ${k.padEnd(28)} ${String(n).padStart(5)}  avg ${(tot / n).toFixed(1).padStart(7)}  max ${mx.toFixed(1).padStart(7)}`);
  }
  const bySeason = (n) => weekCost.filter((x) => x.season === n);
  for (let n = 1; n <= SEASONS; n++) {
    const arr = bySeason(n);
    if (!arr.length) continue;
    const half = Math.floor(arr.length / 2);
    const avg = (xs, f) => (xs.reduce((a, x) => a + x[f], 0) / Math.max(1, xs.length)).toFixed(1);
    console.log(`  season ${n}: ADVANCE_WEEK avg first half ${avg(arr.slice(0, half), "adv")}ms, second half ${avg(arr.slice(half), "adv")}ms; FINALIZE_MATCHDAY ${avg(arr.slice(0, half), "fin")} -> ${avg(arr.slice(half), "fin")}ms`);
  }

  const avg = (xs) => (xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length)).toFixed(0);
  const p90 = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.9)]?.toFixed(0);
  console.log(`\n== weekly autosave CPU: old avg ${avg(saveCost.old)}ms (p90 ${p90(saveCost.old)}), incremental avg ${avg(saveCost.neu)}ms (p90 ${p90(saveCost.neu)})`);
  console.log(`   peak stored save ${(peakStored / 1048576).toFixed(2)} MB as UTF-8 (Android AsyncStorage default cap 6 MB)`);
  const peak = samples.reduce((a, x) => (x.bytes > a.bytes ? x : a), samples[0]);
  console.log(`   peak state ${(peak.bytes / 1024).toFixed(0)}k json`);
  const first = samples[0], last = samples[samples.length - 1];
  console.log(`\n== growth: state ${(first.bytes / 1024).toFixed(0)}k -> ${(last.bytes / 1024).toFixed(0)}k json, packed ${(first.packed / 1024).toFixed(0)}k -> ${(last.packed / 1024).toFixed(0)}k, serialise ${first.tSer} -> ${last.tSer}ms`);
  ok(!thrown.length, `no reducer action threw${thrown.length ? ": " + thrown.slice(0, 5).join("; ") : ""}`);
  ok(samples.every((x) => x.ok), "every save round-trips");
  ok(s.currentSeason > 1, `career advanced to season ${s.currentSeason}`);
  if (process.env.PERF_MAX_KB) ok(last.bytes / 1024 < Number(process.env.PERF_MAX_KB), `state under ${process.env.PERF_MAX_KB}k`);
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
