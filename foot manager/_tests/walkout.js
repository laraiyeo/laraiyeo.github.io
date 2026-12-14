// Walkout gating: rare cards must trigger the FUT-style reveal.
const h = require("./h.js");
const U = h.req("src/ultimate/utCore.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

// Mirrors the predicate PackOpening uses to choose walkout vs grid
const isWalkout = (best) => !!(best && (U.cardRating(best) >= 83 || best.special));

console.log("== walkout is chosen for the right cards");
ok(isWalkout({ ovr: 83 }), "83 rated triggers the walkout");
ok(isWalkout({ ovr: 90 }), "90 rated triggers the walkout");
ok(isWalkout({ ovr: 70, special: "inform" }), "an in-form triggers the walkout");
ok(isWalkout({ ovr: 74, special: "hero" }), "a hero triggers the walkout");
ok(isWalkout({ ovr: 79, level: 4 }), "training levels count towards the rating");
ok(!isWalkout({ ovr: 82 }), "82 rated does not trigger the walkout");
ok(!isWalkout(null), "no cards means no walkout");

console.log("== the walkout card is always the best of the pack");
const pool = { rows: [], byTier: { bronze: [], silver: [], gold: [] }, hi: [] };
for (let i = 0; i < 60; i++) {
  const row = { player_id: 10000 + i, overall: 55 + (i % 40), position: ["GK", "DEF", "MID", "FWD"][i % 4], short_name: `P${i}` };
  pool.rows.push(row);
  pool.byTier[row.overall >= 75 ? "gold" : row.overall >= 65 ? "silver" : "bronze"].push(row);
}
pool.hi = pool.rows.filter((r) => r.overall >= 82);

// The rare pack always contains 9 rare golds with one 82+, so a walkout is certain
const rare = U.openPack(pool, "rare_players", 12345);
ok(rare.length === 9, `rare players pack has 9 cards (${rare.length})`);
ok(U.cardRating(rare[0]) >= 82, `best card is 82+ (${U.cardRating(rare[0])})`);
ok(isWalkout(rare[0]), "the rare pack always walkouts");
ok(rare.filter((c) => c.rare || c.special).length >= 9, "all nine are rare");
ok(rare.every((c) => c && c.name), "every card carries a name for the reveal");

console.log("== the reveal data the walkout shows is present on every card");
for (const c of rare) {
  ok(typeof c.nat === "string", `nation on ${c.name}`);
  ok(typeof c.pos === "string" && c.pos.length, `position on ${c.name}`);
  ok(typeof c.club === "string", `club on ${c.name}`);
  ok(typeof c.pid !== "undefined", `pid on ${c.name} (face seed)`);
}

// The nation -> position -> club -> figure sequence needs an ISO code lookup
const a = U.openPack(pool, "rare_players", 999);
const b = U.openPack(pool, "rare_players", 999);
ok(a[0].name === b[0].name, "same seed gives the same headline card");

console.log(fails ? `FAILS: ${fails}` : "all walkout checks passed");
