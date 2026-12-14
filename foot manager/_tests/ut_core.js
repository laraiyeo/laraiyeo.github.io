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

console.log(fails ? `FAILS: ${fails}` : "all UT core checks passed");
