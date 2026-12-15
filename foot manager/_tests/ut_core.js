// Ultimate Team core: card pricing must never throw on malformed cards.
const h = require("./h.js");
const U = h.req("src/ultimate/utCore.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

console.log("== quickSellValue never throws");
[
  ["undefined", undefined],
  ["null", null],
  ["empty object", {}],
  ["no tier", { ovr: 80 }],
  ["missing ovr", { tier: "gold", rare: true }],
  ["string", "card"],
  ["array", []],
].forEach(([label, bad]) => {
  ok(!throws(() => U.quickSellValue(bad)), `quickSellValue(${label}) does not throw`);
  ok(Number.isFinite(U.quickSellValue(bad)) || U.quickSellValue(bad) === 0, `quickSellValue(${label}) is a number`);
});

console.log("== marketPrice and styleKey are hardened too");
[undefined, null, {}, { tier: "gold" }].forEach((bad, i) => {
  ok(!throws(() => U.marketPrice(bad)), `marketPrice(${i}) does not throw`);
  ok(!throws(() => U.styleKey(bad)), `styleKey(${i}) does not throw`);
});

console.log("== real cards still price sensibly");
const gold = { ovr: 82, tier: "gold", rare: true, level: 0 };
ok(U.quickSellValue(gold) > 400, `gold rare worth ${U.quickSellValue(gold)}`);
ok(U.quickSellValue(gold) > U.quickSellValue({ ...gold, rare: false }), "rare costs more than non-rare");
ok(U.marketPrice(gold) > U.quickSellValue(gold), "market pays more than quick sell");

console.log("== SBC completion with a spare list never crashes on junk");
const pool = {
  rows: [], byTier: { bronze: [], silver: [], gold: [] }, hi: [],
};
for (let i = 0; i < 40; i++) {
  const row = { player_id: 9000 + i, overall: 60 + (i % 35), position: ["GK", "DEF", "MID", "FWD"][i % 4] };
  pool.rows.push(row);
  pool.byTier[(row.overall >= 75 ? "gold" : row.overall >= 65 ? "silver" : "bronze")].push(row);
}
pool.hi = pool.rows.filter((r) => r.overall >= 82);
const cardList = pool.rows.map((r, i) => U.makeCard(r, { rare: i % 3 === 0 }));
let sbc = null;
for (const def of U.SBCS) {
  let cards = [];
  try { cards = U.autoFillSbc(def, cardList); } catch (e) { ok(false, `autoFillSbc(${def.id}) threw: ${e.message}`); continue; }
  ok(Array.isArray(cards), `buildSbcSquad(${def.id}) returns a list`);
  const check = U.checkSbc(def, cards.filter(Boolean));
  ok(check && typeof check.ok === "boolean", `checkSbc(${def.id}) returns a result`);
  if (!sbc) sbc = def;
}

console.log("== pack odds survive every pack");
for (const def of U.PACKS) {
  const odds = U.packOdds(pool, def.id, 40);
  ok(odds && Array.isArray(odds.atLeast), `packOdds(${def.id})`);
}

console.log("== pack odds: per-card OVR bands sum to 100 and fit the pack tier");
const full = { rows: [], byTier: { bronze: [], silver: [], gold: [] }, hi: [] };
for (let i = 0; i < 450; i++) {
  const row = { player_id: 20000 + i, overall: 50 + (i % 45), position: ["GK", "DEF", "MID", "FWD"][i % 4], short_name: `Q${i}` };
  full.rows.push(row);
  full.byTier[U.tierOf(row.overall)].push(row);
}
full.hi = full.rows.filter((r) => r.overall >= 82);
const TIER_RANGE = { bronze: [50, 64], silver: [65, 74] };
for (const def of U.PACKS) {
  const bands = U.packOdds(full, def.id, 40).bands;
  const sum = Math.round(bands.reduce((s, b) => s + b.pct, 0) * 10) / 10;
  ok(sum === 100, `${def.id}: displayed odds sum to exactly 100 (${sum})`);
  ok(Math.abs(bands.reduce((s, b) => s + b.p, 0) - 1) < 1e-9, `${def.id}: probabilities sum to 1`);
  ok(bands.every((b, i) => i === 0 || b.lo === bands[i - 1].hi + 1), `${def.id}: bands are contiguous and never overlap`);
  ok(bands.every((b) => b.pct >= 0 && b.pct <= 100 && Math.round(b.pct * 10) === b.pct * 10), `${def.id}: one-decimal percentages`);
  if (TIER_RANGE[def.id]) {
    const [lo, hi] = TIER_RANGE[def.id];
    ok(bands[0].lo === lo && bands[bands.length - 1].hi === hi, `${def.id}: bands span ${lo}-${hi} (${bands.map((b) => b.label).join(", ")})`);
    ok(bands.every((b) => b.p > 0.02), `${def.id}: every band is reachable (${bands.map((b) => `${b.label}:${b.pct}%`).join(" ")})`);
  } else {
    ok(bands[bands.length - 1].hi === 99 && bands[bands.length - 1].label.endsWith("+"), `${def.id}: top band is open-ended`);
  }
}
const bronzeBands = U.packBandOdds(full, "bronze");
ok(bronzeBands.length >= 3 && bronzeBands.every((b) => b.lo >= 50 && b.hi <= 64), "bronze buckets stay in the bronze range");
ok(!U.packBandOdds(full, "silver").some((b) => b.lo >= 75), "silver pack shows no gold buckets");
ok(U.packBandOdds(full, "gold").some((b) => b.lo === 65 && b.hi === 74), "gold pack shows its silver share as one band");

// The exact odds must match what openPack actually deals
for (const id of ["bronze", "gold", "rare_players"]) {
  const bands = U.packBandOdds(full, id);
  const hits = bands.map(() => 0);
  let n = 0;
  for (let i = 0; i < 1500; i++) for (const c of U.openPack(full, id, (i + 3) * 40503)) {
    const r = U.cardRating(c);
    hits[bands.findIndex((b) => r >= b.lo && r <= b.hi)]++;
    n++;
  }
  const worst = Math.max(...bands.map((b, i) => Math.abs(hits[i] / n - b.p)));
  ok(worst < 0.02, `${id}: exact odds match ${n} dealt cards (max error ${(worst * 100).toFixed(2)}%)`);
}
ok(U.roundTo100([1 / 3, 1 / 3, 1 / 3]).reduce((a, b) => a + b, 0).toFixed(1) === "100.0", "thirds still round to 100");
ok(U.roundTo100([0.0004, 0.9996], 1).join() === "0,100", "tiny band rounds without breaking the total");

(async () => {
  console.log("== UT top-3 finish pays the career club");
  const { reducer } = h.req("src/ultimate/utReducer.js");
  let s = reducer(null, { type: "CREATE", starter: U.starterCards(full, 42), clubName: "Test XI", seed: 777 });
  const play = (gf, ga) => {
    for (let g = 0; g < U.SEASON_GAMES; g++) s = reducer(s, { type: "MATCH_RESULT", gf, ga, reward: 0, opponent: "x" });
  };
  play(4, 0);
  ok(s.seasonEnd.position === 1 && s.seasonEnd.outcome === "promoted", "won Division 10");
  ok(s.pendingCareerRewards.length === 1 && s.seasonEnd.careerReward, "a career reward is pending");
  const rw = s.pendingCareerRewards[0];
  ok(rw.division === 10 && rw.position === 1 && rw.share > 0, `reward records division/place (share ${rw.share})`);
  play(0, 5);
  ok(s.seasonEnd.position === 12 && s.pendingCareerRewards.length === 1 && !s.seasonEnd.careerReward, "a relegation earns no career money");
  // Placing and division both scale the prize
  const p = (pos, div) => U.careerSeasonPrize(pos, div)?.share || 0;
  ok(p(1, 10) > p(2, 10) && p(2, 10) > p(3, 10) && p(4, 10) === 0, "1st > 2nd > 3rd > nothing");
  ok(p(1, 0) > p(1, 5) && p(1, 5) > p(1, 10), "higher divisions pay more");
  ok(p(1, 0) <= 0.08, "even the Elite title is a bonus, not a fortune");
  ok(U.careerSeasonPrize(3, 0)?.outcome === "held" && p(3, 0) > 0, "top 3 in the Elite Division (no promotion) still pays");

  const gs = h.req("src/utils/gameState.js");
  let career = await h.career();
  const me = () => career.teams.find((t) => t.id === career.playerTeam);
  const before = me().budget;
  const wealth = U.careerWealth(career);
  const amount = U.careerPrizeAmount(rw, career);
  ok(amount > 0 && Math.abs(amount - wealth * rw.share) <= Math.max(2500, 10000 - wealth * rw.share), `amount follows the league's wealth (${amount} of ${wealth})`);
  console.log(`  Division 10 title pays ${amount.toLocaleString()} (league median budget ${wealth.toLocaleString()}); Elite title would pay ${U.careerPrizeAmount(U.careerSeasonPrize(1, 0), career).toLocaleString()}`);
  ok(amount < before * 0.1, `bonus is small next to the club budget (${amount} vs ${before})`);
  const action = { type: gs.gameActions.UT_CAREER_REWARD, payload: { id: rw.id, amount, description: "Ultimate Team bonus: 1st in Division 10", subject: "UT bonus", body: "body" } };
  career = gs.gameReducer(career, action);
  ok(me().budget === before + amount, `budget credited (${before} → ${me().budget})`);
  const fin = career.finances[0];
  ok(fin && fin.amount === amount && fin.balance === me().budget && fin.utRewardId === rw.id && fin.type === "prize", "finance entry recorded with the new balance");
  ok(career.mailbox[0] && career.mailbox[0].subject === "UT bonus", "manager gets a mail (shown as a toast)");
  const again = gs.gameReducer(career, action);
  ok(again === career, "the same reward can't be paid twice");
  ok(gs.gameReducer(gs.initialGameState, action) === gs.initialGameState, "no career loaded: nothing happens (stays pending in UT)");
  const paid = reducer(s, { type: "CAREER_REWARDS_PAID", ids: [rw.id], paid: { amount, club: "X" } });
  ok(paid.pendingCareerRewards.length === 0, "UT clears the reward once paid");

  console.log(fails ? `FAILS: ${fails}` : "all UT core checks passed");
  if (fails) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
