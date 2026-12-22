// Scouting trips (Scout screen): cost and length by scope, intake and band
// width by scout level, the trip finishing on the week tick (once), the report
// replaced by the next trip, closer reads kept per player and used by
// ratingRange (so the Transfers market shows them), and the size cap.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const SM = h.req("src/utils/scoutMissions.js");
const SC = h.req("src/utils/scouting.js");
const W = h.req("src/utils/weekFlow.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};
const team = (s) => s.teams.find((t) => t.id === s.playerTeam);
const withBudget = (s, b) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: b } : t)) });
const withScout = (s, rating, sub) => ({ ...s, staff: { ...(s.staff || {}), scout: { id: "sc1", name: "Ida Eyes", role: "scout", rating, wage: 20000, contract: 2, morale: 70, ...(sub ? { sub } : {}) } } });
// Advance one week the plain way (no matches needed for the scouting tick)
const tick = (s) => {
  const r = h.playWeek(s);
  return r.s;
};

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  s = withBudget(s, 500_000_000);
  const rows = await h.q("SELECT * FROM players");
  const pool = SM.buildPool(s, rows);
  ok(pool.length > 15000, `pool from the database (${pool.length})`);
  ok(!pool.some((p) => String(p.teamId) === String(s.playerTeam)), "own players left out of the pool");
  const live = s.teams.find((t) => t.id !== s.playerTeam).players[0];
  ok(pool.find((p) => p.id === String(live.id))?.teamName === s.teams.find((t) => t.id !== s.playerTeam).name, "league players use the live club");

  console.log("== cost and length by scope");
  const costs = SM.SCOPE_KEYS.map((k) => SM.missionCost(s, k));
  const weeks = SM.SCOPE_KEYS.map((k) => SM.missionWeeks(k));
  ok(costs[0] < costs[1] && costs[1] < costs[2], `country < continent < world cost (${costs})`);
  ok(weeks[0] < weeks[1] && weeks[1] < weeks[2], `country < continent < world weeks (${weeks})`);
  const poor = { ...s, _moneyScale: 0.15 };
  ok(SM.missionCost(poor, "world") < costs[2], "poorer league, cheaper trips");

  console.log("== scout level: intake and band width");
  ok(SM.homeNation(s) === "England", `home nation (${SM.homeNation(s)})`);
  ok(SM.continentOf("Brazil") === "southAmerica" && SM.continentOf("Côte d'Ivoire") === "africa" && SM.continentOf("Republic of Ireland") === "europe", "continents");
  ok(SM.scoutLevel({ staff: {} }).stars === 0, "no scout, level 0");
  const lo = SM.scoutLevel(withScout(s, 50));
  const hi = SM.scoutLevel(withScout(s, 95));
  ok(lo.stars < hi.stars, `stars ${lo.stars} < ${hi.stars}`);
  for (const k of SM.SCOPE_KEYS) ok(SM.intakeCount(k, lo) < SM.intakeCount(k, hi), `${k}: better contacts, more names (${SM.intakeCount(k, lo)} < ${SM.intakeCount(k, hi)})`);
  ok(SM.intakeCount("country", hi) < SM.intakeCount("world", hi), "wider search, more names");
  ok(SM.knowledgeWidth(lo.eye) > SM.knowledgeWidth(hi.eye), `better eye, tighter band (${SM.knowledgeWidth(lo.eye)} > ${SM.knowledgeWidth(hi.eye)})`);
  ok(SM.knowledgeWidth(5) >= 1, "always a range, even for a five-star eye");
  const weak = withScout(s, 50);
  ok(SM.knowledgeWidth(SM.scoutLevel(weak).eye) < SC.baseRatingWidth(weak), `a trip's read is closer than the market's (${SM.knowledgeWidth(SM.scoutLevel(weak).eye)} < ${SC.baseRatingWidth(weak)})`);
  // Sub-skills: contacts drive numbers, eye drives the read
  const subbed = SM.scoutLevel(withScout(s, 70, { eye: 5, contacts: 1 }));
  ok(subbed.eye === 5 && subbed.contacts === 1, "sub-skills used when present");

  console.log("== matching");
  const fr = SM.pickFinds(pool, { scope: "country", filters: {}, home: "England", level: hi, seed: "t1" });
  ok(fr.length === SM.intakeCount("country", hi) && fr.every((p) => p.nationality === "England"), `country trip finds English players (${fr.length})`);
  const fc = SM.pickFinds(pool, { scope: "continent", filters: { position: "DEF", maxAge: 21 }, home: "England", level: hi, seed: "t2" });
  ok(fc.length > 0 && fc.every((p) => SM.continentOf(p.nationality) === "europe" && p.position === "DEF" && p.age <= 21), "continent trip respects position and age");
  const fw = SM.pickFinds(pool, { scope: "world", filters: { minPotential: 80, maxValue: 20_000_000 }, home: "England", level: hi, seed: "t3" });
  ok(fw.length > 0 && fw.every((p) => p.potential >= 80 && p.value <= 20_000_000), "world trip respects potential and price");
  ok(new Set(fw.map((p) => SM.continentOf(p.nationality))).size > 1, "world trip spans continents");
  // Overall floor: ready-now players, ranked on current ability
  const fo = SM.pickFinds(pool, { scope: "world", filters: { minOverall: 75 }, home: "England", level: hi, seed: "t4" });
  ok(fo.length > 0 && fo.every((p) => p.overall >= 75), `world trip respects overall (${fo.length})`);
  const fp = SM.pickFinds(pool, { scope: "world", filters: { minPotential: 75 }, home: "England", level: hi, seed: "t4" });
  const avg = (xs) => xs.reduce((n, p) => n + p.overall, 0) / Math.max(1, xs.length);
  ok(avg(fo) > avg(fp), `overall search brings more ready players (${avg(fo).toFixed(1)} > ${avg(fp).toFixed(1)})`);
  ok(SM.MIN_OVERALLS[0] === null && SM.MIN_OVERALLS.length > 2, "overall choices");
  ok(SM.matchCount(pool, { scope: "world", filters: { minOverall: 99 }, home: "England" }) < SM.matchCount(pool, { scope: "world", filters: { minOverall: 60 }, home: "England" }), "higher floor, fewer fits");
  {
    const o = R(withScout(s, 80), { type: "START_SCOUT_MISSION", payload: { scope: "country", filters: { minOverall: 70 }, pool } });
    const om = SM.activeMission(o);
    ok(om && om.filters.minOverall === 70 && om.finds.every((p) => p.overall >= 70), "trip keeps the overall floor");
    const bad = R(withScout(s, 80), { type: "START_SCOUT_MISSION", payload: { scope: "country", filters: { minOverall: "x" }, pool } });
    ok(SM.activeMission(bad)?.filters.minOverall === null, "junk overall ignored");
  }

  console.log("== starting a trip");
  let t = withScout(s, 72); // a 3-star scout: the market band is wider than a trip's read
  ok(SM.missionBlock({ ...t, staff: {} }, "country"), "no scout, no trip");
  ok(SM.missionBlock(withBudget(t, 10), "world"), "can't afford, no trip");
  const b0 = team(t).budget;
  t = R(t, { type: "START_SCOUT_MISSION", payload: { scope: "continent", filters: { maxAge: 23 }, pool } });
  const m = SM.activeMission(t);
  ok(m && m.scope === "continent" && m.weeksLeft === SM.missionWeeks("continent"), "trip under way");
  ok(team(t).budget === b0 - SM.missionCost(t, "continent"), "trip paid for");
  ok((t.finances || [])[0]?.type === "staff" && /Scouting trip/.test(t.finances[0].description), "ledger entry");
  ok(m.finds.length === SM.intakeCount("continent", SM.scoutLevel(t)), `finds held back until the end (${m.finds.length})`);
  const t2 = R(t, { type: "START_SCOUT_MISSION", payload: { scope: "country", pool } });
  ok(t2 === t || SM.activeMission(t2).id === m.id, "one trip at a time");
  ok(!SM.lastReport(t), "no report yet");

  console.log("== finishing on the week tick");
  const foundId = m.finds[0].id;
  const before = SC.ratingRange({ id: foundId, overall: 70, teamId: "x" }, t);
  let weeksRun = 0;
  while (SM.activeMission(t) && weeksRun < 10) {
    t = tick(t);
    weeksRun++;
  }
  ok(weeksRun === SM.missionWeeks("continent"), `back after ${weeksRun} weeks (expected ${SM.missionWeeks("continent")})`);
  const rep = SM.lastReport(t);
  ok(rep && rep.players.length === m.finds.length, "report filed");
  ok((t.mailbox || []).some((x) => x.id === `mail_scout_${m.id}` && x.link?.screen === "Scout"), "mail links to the Scout screen");
  // Running the tick again in the same week changes nothing (hooks can run twice)
  const again = SM.scoutWeek(t);
  ok(again === t, "tick is idempotent once done");
  const mid = R(withScout(s, 95), { type: "START_SCOUT_MISSION", payload: { scope: "world", pool } });
  const once = SM.scoutWeek({ ...mid, currentWeek: mid.currentWeek + 1 });
  const twice = SM.scoutWeek(once);
  ok(SM.activeMission(once).weeksLeft === SM.missionWeeks("world") - 1 && twice === once, "one week off per week, however often the tick runs");

  console.log("== closer reads persist and drive ratingRange");
  const k = t.scoutKnowledge?.[foundId];
  ok(k && k.w === SM.knowledgeWidth(SM.scoutLevel(t).eye), `knowledge kept (${JSON.stringify(k)})`);
  const after = SC.ratingRange({ id: foundId, overall: 70, teamId: "x" }, t);
  ok(after.hi - after.lo <= k.w && after.hi - after.lo < before.hi - before.lo, `tighter band (${before.label} → ${after.label})`);
  ok(after.lo <= 70 && after.hi >= 70, "true value inside the band");
  const pot = SC.ratingRange({ id: foundId, potential: 80, teamId: "x" }, t, "potential");
  ok(pot.hi - pot.lo <= SC.potentialWidth(k.w) && pot.hi - pot.lo < SC.potentialWidth(SC.baseRatingWidth(t)), `potential band tighter too (${pot.label})`);
  const other = SC.ratingRange({ id: "not-scouted", overall: 70, teamId: "x" }, t);
  ok(other.hi - other.lo === SC.baseRatingWidth(t), "unscouted players keep the market band");
  ok(SC.ratingRange({ id: foundId, overall: 70 }, { ...t, scoutKnowledge: undefined }).hi - SC.ratingRange({ id: foundId, overall: 70 }, { ...t, scoutKnowledge: undefined }).lo === SC.baseRatingWidth(t), "old saves without knowledge work");

  console.log("== next trip replaces the report, reads stay");
  t = R(t, { type: "START_SCOUT_MISSION", payload: { scope: "country", pool } });
  ok(!SM.lastReport(t) && SM.activeMission(t), "report cleared by a new trip");
  ok(t.scoutKnowledge?.[foundId], "earlier reads still kept");
  t = R(t, { type: "CANCEL_SCOUT_MISSION" });
  ok(!SM.activeMission(t), "trip called off");

  console.log("== knowledge map cap");
  let map = {};
  for (let i = 0; i < SM.SCOUT_KNOWLEDGE_CAP + 50; i++) map = SM.addKnowledge(map, [`p${i}`], 2, i);
  ok(Object.keys(map).length === SM.SCOUT_KNOWLEDGE_CAP, `capped at ${SM.SCOUT_KNOWLEDGE_CAP}`);
  ok(!map.p0 && map[`p${SM.SCOUT_KNOWLEDGE_CAP + 49}`], "oldest reads dropped first");
  ok(SM.addKnowledge({ a: { w: 1, at: 1 } }, ["a"], 3, 5).a.w === 1, "a weaker read never widens a closer one");

  console.log("== a real career: hire a scout from the market, every scope can go (user report: always \"not available\")");
  {
    let c = await h.career("Premier League", "Tottenham");
    const noScout = { ...c, staff: { ...(c.staff || {}), scout: undefined } };
    for (const k of SM.SCOPE_KEYS) {
      const b = SM.missionBlockInfo(noScout, k);
      ok(b && b.code === "scout" && /Hire a scout/.test(b.text), `no scout → "${b && b.text}" (${k})`);
    }
    c = R(c, { type: "REFRESH_STAFF_MARKET" });
    const cand = (c.staffMarket || []).find((x) => x.role === "scout");
    ok(!!cand, "the staff market has a scout candidate");
    if (cand) c = R(withBudget(c, 400_000_000), { type: "HIRE_STAFF", payload: { candidate: cand } });
    ok(c.staff?.scout?.name === cand?.name, `scout hired (${c.staff?.scout?.name})`);
    ok(SM.scoutLevel(c).stars > 0, `hired scout has a level (${SM.scoutLevel(c).stars}★)`);
    const realPool = SM.buildPool(c, rows);
    for (const k of SM.SCOPE_KEYS) {
      const b = SM.missionBlockInfo(c, k, { pool: realPool, filters: { position: "ALL", maxAge: 21 } });
      ok(b === null, `${k}: trip can start (${b ? b.text : "ok"})`);
    }
    // Every blocked state gives a reason the manager can act on
    const broke = withBudget(c, 1000);
    const mb = SM.missionBlockInfo(broke, "world");
    ok(mb && mb.code === "money" && /short/.test(mb.text) && /\$/.test(mb.text), `money: "${mb && mb.text}"`);
    const none = SM.missionBlockInfo(c, "country", { pool: realPool, filters: { position: "GK", maxAge: 19, minPotential: 85 } });
    ok(none && none.code === "filters" && /No players match/.test(none.text), `impossible filters: "${none && none.text}"`);
    ok(SM.missionBlockInfo(c, "country", { pool: [] }) === null, "an empty (still loading) pool is not a block");
    ok(SM.missionBlockInfo(c, "country", { fits: 0 })?.code === "filters" && SM.missionBlockInfo(c, "country", { fits: 3 }) === null, "a known count works too");
    const away = R(c, { type: "START_SCOUT_MISSION", payload: { scope: "country", filters: { maxAge: 21 }, pool: realPool } });
    ok(SM.activeMission(away), "trip starts in the real save");
    const ab = SM.missionBlockInfo(away, "world");
    ok(ab && ab.code === "away" && /under way \(2 weeks left\)/.test(ab.text), `away: "${ab && ab.text}"`);
    // A trip nobody can fit is refused by the reducer too (no money wasted)
    const b0 = team(c).budget;
    const refused = R(c, { type: "START_SCOUT_MISSION", payload: { scope: "country", filters: { position: "GK", maxAge: 19, minPotential: 85 }, pool: realPool } });
    ok(!SM.activeMission(refused) && team(refused).budget === b0, "no-match trip refused, nothing paid");
    // The screen: a null block (trip can start) must not turn into a fallback text
    const src = require("fs").readFileSync(require("path").join(h.root, "src/screens/ScoutScreen.js"), "utf8");
    ok(!/"Not available"/.test(src), "Scout screen has no reasonless \"Not available\"");
    ok(/missionBlockInfo\(/.test(src) && /block\.text/.test(src), "Scout screen shows the block reason");
  }

  console.log("== old saves");
  const old = { ...s, scouting: undefined, scoutKnowledge: undefined };
  ok(SM.activeMission(old) === null && SM.lastReport(old) === null && SM.scoutWeek(old) === old, "no scouting state is fine");
  const loaded = R(s, { type: A.LOAD_GAME, payload: { ...s, scouting: undefined } });
  ok(loaded && SM.activeMission(loaded) === null, "loads without scouting");
  ok(W.getContinueAction(t), "week flow unaffected");

  console.log(fails ? `\n${fails} SCOUT CHECK(S) FAILED` : "\nALL SCOUT CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
