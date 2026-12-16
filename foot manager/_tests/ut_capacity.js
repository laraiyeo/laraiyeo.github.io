// Ultimate Team: 75-card club limit (unassigned overflow pile, pack summary,
// market/unlist guards, old over-limit saves), the 3→1 Combine, and the
// best-pull tilt card's glare wiring.
const h = require("./h.js");
const fs = require("fs");
const path = require("path");
const U = h.req("src/ultimate/utCore.js");
const { reducer, migrate } = h.req("src/ultimate/utReducer.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

const pool = { rows: [], byTier: { bronze: [], silver: [], gold: [] }, hi: [] };
for (let i = 0; i < 450; i++) {
  const row = { player_id: 40000 + i, overall: 50 + (i % 45), position: ["GK", "DEF", "MID", "FWD"][i % 4], short_name: `P${i}`, team_name: `Club ${i % 20}`, league_name: "L", nationality: "Spain" };
  pool.rows.push(row);
  pool.byTier[U.tierOf(row.overall)].push(row);
}
pool.hi = pool.rows.filter((r) => r.overall >= 82);
const cardsOf = (n, ovr = 70, extra = {}) => Array.from({ length: n }, (_, i) => ({ ...U.makeCard(pool.rows[(i * 7) % pool.rows.length]), ovr: ovr + (i % 5), ...extra }));
const fresh = () => reducer(null, { type: "CREATE", starter: U.starterCards(pool, 3), clubName: "Cap", seed: 5 });

console.log("== limit and counting");
ok(U.CLUB_LIMIT === 75, "club limit is 75");
let s = fresh();
const starters = U.clubCount(s);
ok(starters === Object.keys(s.cards).length && starters > 11, `XI + bench + reserves all count (${starters})`);
ok(U.clubRoom(s) === 75 - starters && U.canAddCards(s, 1) && !U.capacityBlock(s), "a new club has room");

console.log("== ADD_CARDS fills the club, overflow waits unassigned (nothing lost)");
s = reducer(s, { type: "ADD_CARDS", cards: cardsOf(75 - starters - 2, 60) });
ok(U.clubCount(s) === 73, "filled to 73");
const pack = U.openPack(pool, "premium_gold", 77); // 9 cards
s = reducer(s, { type: "ADD_CARDS", cards: pack, fromPack: true });
ok(U.clubCount(s) === 75, "club stops at 75");
ok(U.unassignedCards(s).length === 7, `7 overflow cards wait unassigned (${U.unassignedCards(s).length})`);
const placed = pack.filter((c) => s.cards[c.uid]);
ok(placed.length === 2 && placed.every((c) => U.unassignedCards(s).every((p) => U.cardRating(c) >= U.cardRating(p))), "the best pack cards take the free slots");
ok(s.stats.best && s.stats.best.card.uid === pack[0].uid, "best pull still sees the whole pack");
ok(!U.canAddCards(s, 1) && /unassigned/.test(U.capacityBlock(s)), "new cards blocked while overflow waits");

console.log("== market buy blocked when full / pile non-empty");
const listing = { card: U.makeCard(pool.rows[5]), price: 100 };
let m = { ...s, coins: 100000, market: { listings: [listing] } };
const afterBuy = reducer(m, { type: "MARKET_BUY", index: 0 });
ok(afterBuy === m, "MARKET_BUY is a no-op while overflow waits");

console.log("== pack summary: sell marked cards, the rest moves in while room");
const pile = U.unassignedCards(s);
let r = reducer(s, { type: "PACK_DONE", sell: pile.slice(0, 3).map((c) => c.uid) });
ok(U.unassignedCards(r).length === 4 && U.clubCount(r) === 75, "selling overflow cards alone still leaves the rest waiting (club still full)");
ok(r.coins === s.coins + pile.slice(0, 3).reduce((t, c) => t + U.quickSellValue(c), 0), "quick sell pays for unassigned cards");
// Make space in the club, then the remaining overflow can move in
const reserves = Object.keys(r.cards).filter((u) => !r.squad.xi.includes(u) && !r.squad.bench.includes(u)).slice(0, 4);
r = reducer(r, { type: "SELL", uids: reserves });
ok(U.clubCount(r) === 71 && U.unassignedCards(r).length === 4, "sold 4 club cards");
r = reducer(r, { type: "CLAIM_UNASSIGNED" });
ok(U.clubCount(r) === 75 && U.unassignedCards(r).length === 0, "CLAIM_UNASSIGNED moves the pile in");
ok(!U.canAddCards(r, 1) && /full/.test(U.capacityBlock(r)), "a full club blocks packs/market with a clear message");
// Selective claim only moves the chosen card
let sel = reducer(r, { type: "SELL", uids: Object.keys(r.cards).filter((u) => !r.squad.xi.includes(u) && !r.squad.bench.includes(u)).slice(0, 1) });
sel = reducer(sel, { type: "ADD_CARDS", cards: cardsOf(3, 80) });
ok(U.clubCount(sel) === 75 && U.unassignedCards(sel).length === 2, "1 slot → 1 in, 2 waiting");
sel = reducer(sel, { type: "SELL", uids: Object.keys(sel.cards).filter((u) => !sel.squad.xi.includes(u) && !sel.squad.bench.includes(u)).slice(0, 1) });
const want = U.unassignedCards(sel)[1].uid;
sel = reducer(sel, { type: "CLAIM_UNASSIGNED", uids: [want] });
ok(sel.cards[want] && U.unassignedCards(sel).length === 1, "CLAIM_UNASSIGNED with uids moves just that card");

console.log("== pack that fits goes straight in");
let f = fresh();
const p2 = U.openPack(pool, "gold", 9);
f = reducer(f, { type: "ADD_CARDS", cards: p2, fromPack: true });
ok(p2.every((c) => f.cards[c.uid]) && U.unassignedCards(f).length === 0, "all cards in the club");
f = reducer(f, { type: "PACK_DONE", sell: [p2[5].uid] });
ok(!f.cards[p2[5].uid] && Object.keys(f.cards).length === starters + 5, "PACK_DONE sells the marked card");

console.log("== transfer list: listed cards leave the club, unlisting needs room");
let t = fresh();
t = reducer(t, { type: "ADD_CARDS", cards: cardsOf(75 - starters, 72) });
const tradeable = Object.values(t.cards).find((c) => !c.untradeable && !t.squad.xi.includes(c.uid) && !t.squad.bench.includes(c.uid));
t = reducer(t, { type: "LIST_CARD", uid: tradeable.uid, price: 5000 });
ok(U.clubCount(t) === 74 && t.transferList.length === 1, "listing frees a club slot");
t = reducer(t, { type: "ADD_CARDS", cards: cardsOf(1, 66) });
ok(U.clubCount(t) === 75, "slot refilled");
const stuck = reducer(t, { type: "UNLIST_CARD", uid: tradeable.uid });
ok(stuck === t, "can't take a card off the list into a full club");
// Expired listing returns to a full club → it waits unassigned
// Even an absurd price keeps a 5% sale chance, seeded by the card's (random) uid:
// pin a uid that the buyer check doesn't sell so this stays deterministic.
const expiring = (uid) => ({ ...t.transferList[0], card: { ...t.transferList[0].card, uid }, price: 10 ** 9, listedAt: -100 });
let xuid = tradeable.uid;
for (let i = 0; !U.processTransferList([expiring(xuid)], t.stats.matches + 1).expired.length; i++) xuid = `expire${i}`;
let e = { ...t, transferList: [expiring(xuid)] };
e = reducer(e, { type: "MATCH_RESULT", gf: 1, ga: 0, reward: 0, opponent: "X" });
ok(e.transferList.length === 0, "listing expired");
ok(U.clubCount(e) === 75 && U.unassignedCards(e).some((c) => c.uid === xuid), "expired card waits unassigned instead of breaking the cap");
// Listing straight from the pile
const fromPile = reducer(e, { type: "LIST_CARD", uid: xuid, price: 4000 });
ok(fromPile.transferList.length === 1 && U.unassignedCards(fromPile).length === 0, "an unassigned card can be listed");

console.log("== old saves over the limit still load");
const big = fresh();
const over = { ...big, cards: { ...big.cards, ...Object.fromEntries(cardsOf(80, 68).map((c) => [c.uid, c])) } };
delete over.transferList;
const loaded = reducer(null, { type: "LOAD", payload: JSON.parse(JSON.stringify(over)) });
ok(U.clubCount(loaded) === starters + 80 && U.clubRoom(loaded) === 0, "nothing trimmed on load");
ok(!U.canAddCards(loaded) && /full/.test(U.capacityBlock(loaded)), "over-limit save can't add more");
const ld2 = reducer(loaded, { type: "ADD_CARDS", cards: cardsOf(2, 70) });
ok(U.clubCount(ld2) === U.clubCount(loaded) && U.unassignedCards(ld2).length === 2, "anything new waits unassigned");
ok(reducer(loaded, { type: "MATCH_RESULT", gf: 0, ga: 0, reward: 0, opponent: "Y" }).stats.matches === loaded.stats.matches + 1, "over-limit save can play");
ok(migrate(fresh()).unassigned === undefined, "migrate doesn't need to add the pile (readers default it)");
const mapped = U.mapUTCards({ ...ld2, unassigned: [{ ...U.unassignedCards(ld2)[0], name: "Fake", realName: "Real" }] }, U.realNameCard);
ok(mapped.unassigned[0].name === "Real", "licensed names reach unassigned cards");

console.log("== Combine 3 → 1");
let c = fresh();
c = reducer(c, { type: "ADD_CARDS", cards: cardsOf(5, 74) });
const spare = Object.values(c.cards).filter((x) => !c.squad.xi.includes(x.uid) && !c.squad.bench.includes(x.uid) && x.ovr >= 74);
const picks = spare.slice(0, 3);
ok(U.combineProblem(c, picks.map((x) => x.uid)) === null, "3 spare cards can be combined");
ok(/exactly/.test(U.combineProblem(c, picks.slice(0, 2).map((x) => x.uid))), "needs exactly 3");
ok(/XI|bench/.test(U.combineProblem(c, [c.squad.xi.find(Boolean), picks[0].uid, picks[1].uid])), "squad players are protected");
const target = U.combineTarget(picks);
const made = U.combineResult(pool, picks, 1234);
ok(made && Math.abs(made.ovr - target) <= 1, `result is rated about the average (${made && made.ovr} vs ${target})`);
ok(!picks.some((x) => x.pid === made.pid), "result is a different player");
const before = U.clubCount(c);
const c2 = reducer(c, { type: "COMBINE", uids: picks.map((x) => x.uid), card: made });
ok(U.clubCount(c2) === before - 2 && c2.cards[made.uid] && picks.every((x) => !c2.cards[x.uid]), "combine frees 2 slots");
ok(reducer(c, { type: "COMBINE", uids: [c.squad.xi.find(Boolean), picks[0].uid, picks[1].uid], card: made }) === c, "reducer refuses squad players");
const untr = U.combineResult(pool, [{ ...picks[0], untradeable: true }, picks[1], picks[2]], 9);
ok(untr.untradeable === true, "any untradeable input → untradeable result");
let seen = 0;
for (let sd = 1; sd < 60; sd++) { const x = U.combineResult(pool, picks, sd); if (Math.abs(x.ovr - target) <= 1) seen++; }
ok(seen === 59, "always within ±1 when the pool has players that close");

console.log("== UI wiring");
const read = (p) => fs.readFileSync(path.join(h.root, p), "utf8");
const tabs = read("src/ultimate/UTTabs.js");
ok(/testID="ut-club-count"/.test(tabs) && /\{count\}\/\{CLUB_LIMIT\}/.test(tabs), "Club tab header shows N/75");
ok(["ut-unassigned", "ut-unassigned-move", "ut-unassigned-sell", "ut-combine-toggle", "ut-combine-confirm", "market-full"].every((id) => tabs.includes(`testID="${id}"`)), "pile, combine and market-full UI present");
const po = read("src/ultimate/PackOpening.js");
ok(/disabled=\{over > 0\}/.test(po) && po.includes('testID="pack-fit"') && po.includes('testID="pack-later"'), "pack summary locks Send-to-club while over the limit");
const scr = read("src/ultimate/UltimateTeamScreen.js");
ok(/blockedByCapacity\("No room for a pack"\)/.test(scr) && /PACK_DONE/.test(scr) && /onGoClub=/.test(scr), "store/market guard with a shortcut to the club");

console.log("== tilt card: glare shares the card's transform, opacity-driven, always mounted");
const card = read("src/ultimate/UTCard.js");
const tilt = card.slice(card.indexOf("export function TiltCard"), card.indexOf("export const TILT_RATIO"));
ok(/transform: \[\s*\{ perspective: 700 \}/.test(tilt), "perspective first in the transform array");
const tiltBox = tilt.indexOf("{ perspective: 700 }");
const glareAt = tilt.indexOf("-glare");
const closeBox = tilt.lastIndexOf("</Animated.View>");
ok(glareAt > tiltBox && glareAt < closeBox, "glare lives inside the transformed card box");
ok(/StyleSheet\.absoluteFill, \{ borderRadius: radius, overflow: "hidden" \}/.test(tilt), "glare clipped to the card's bounds and radius");
ok(/opacity: glow/.test(tilt) && /Animated\.timing\(glow, \{ toValue: 0/.test(tilt), "glare fades on its own value on release (no flicker through the spring)");
ok(!/useState/.test(tilt) && !/\{glow && /.test(tilt), "no per-frame setState / conditional mount");
ok(/backfaceVisibility: "hidden"/.test(tilt), "backface handled for web");
const GLARE_TRAVEL = Number((card.match(/GLARE_TRAVEL = ([\d.]+)/) || [])[1]);
ok(GLARE_TRAVEL > 0 && GLARE_TRAVEL < 0.5, "the 2× glare sheet always covers the whole card");

console.log(fails ? `FAILS: ${fails}` : "all UT capacity/combine/tilt checks passed");
if (fails) process.exitCode = 1;
