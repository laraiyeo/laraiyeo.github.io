// Ultimate Team: pack reveal order, transfer list vs quick sell, card grid,
// post-match ratings/rewards and the richer home-tab data (form, best pull).
const h = require("./h.js");
const U = h.req("src/ultimate/utCore.js");
const { reducer, migrate } = h.req("src/ultimate/utReducer.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

const pool = { rows: [], byTier: { bronze: [], silver: [], gold: [] }, hi: [] };
for (let i = 0; i < 450; i++) {
  const row = { player_id: 30000 + i, overall: 50 + (i % 45), position: ["GK", "DEF", "MID", "FWD"][i % 4], short_name: `R${i}`, team_name: `Club ${i % 20}`, league_name: "L", nationality: "Spain" };
  pool.rows.push(row);
  pool.byTier[U.tierOf(row.overall)].push(row);
}
pool.hi = pool.rows.filter((r) => r.overall >= 82);

console.log("== pack reveal: one card at a time, best last, every walkout card gets a walkout");
const mega = U.openPack(pool, "mega", 4242);
const order = U.revealOrder(mega);
ok(order.length === mega.length, "every card is dealt");
ok(order.every((c, i) => i === 0 || U.cardRating(order[i - 1]) <= U.cardRating(c)), "dealt weakest first");
ok(order[order.length - 1] && U.cardRating(order[order.length - 1]) === U.cardRating(mega[0]), "best card is the last one flipped");
const walks = U.walkoutCards(mega);
ok(walks.length >= 2, `mega pack (two 84+) gives every big card a walkout (${walks.length})`);
ok(walks.every(U.isWalkoutCard) && mega.filter(U.isWalkoutCard).length === walks.length, "walkout list = all walkout-worthy cards");
ok(U.revealOrder([null, undefined]).length === 0, "junk input is ignored");
const tie = [{ uid: "a", ovr: 80 }, { uid: "b", ovr: 80, special: "inform" }];
ok(U.revealOrder(tie)[1].uid === "b", "on equal rating a special card is revealed later");
const src = require("fs").readFileSync(require("path").join(h.root, "src/ultimate/PackOpening.js"), "utf8");
ok(/revealOrder/.test(src) && /isWalkoutCard\(top\)/.test(src), "PackOpening deals with revealOrder and walks out each walkout card as it comes up");
ok(/rotateY/.test(src) && /backfaceVisibility/.test(src), "cards flip in 3D with backface handling");
ok(["pack-reveal-card", "pack-reveal-all", "pack-grid", "pack-mark-dupes", "pack-done"].every((id) => src.includes(`testID="${id}"`)), "reveal + summary testIDs present");

console.log("== card grid: last row is left-aligned, full rows span the width");
for (const w of [320, 343, 360, 390, 412, 768]) {
  const { cols, cardW } = U.cardGridLayout(w, 72, 8);
  ok(cols >= 1 && cardW >= 72, `${w}px: ${cols} cols of ${cardW}`);
  const row = cols * cardW + (cols - 1) * 8;
  ok(row <= w && w - row < cols * 0.1 + 0.01, `${w}px: a full row fits exactly (${row})`);
}
const tabs = require("fs").readFileSync(require("path").join(h.root, "src/ultimate/UTTabs.js"), "utf8");
ok(!/justifyContent: "space-between" }/.test(tabs.match(/grid: \{[^}]*\}/)[0]), "grid style is not space-between");
ok((tabs.match(/onLayout=\{grid\.onLayout\}/g) || []).length >= 3, "club, market and SBC grids use the measured grid");

console.log("== quick sell vs transfer list");
let s = reducer(null, { type: "CREATE", starter: U.starterCards(pool, 7), clubName: "Test", seed: 99 });
ok(Array.isArray(s.transferList) && s.transferList.length === 0, "new clubs start with an empty transfer list");
const packCards = U.openPack(pool, "rare_players", 555);
s = reducer(s, { type: "ADD_CARDS", cards: packCards, fromPack: true });
ok(s.stats.best && s.stats.best.card && s.stats.best.card.uid === packCards[0].uid, "best pull stores the full card");
const c = packCards[0];
const qs = U.quickSellValue(c);
const fair = U.listingPrice(c, 1);
ok(U.marketNet(fair) > qs * 3, `listing pays far more than quick sell (${U.marketNet(fair)} vs ${qs})`);
ok(U.marketNet(1000) === 950, "5% market tax");
ok(U.listingSellChance(c, U.listingPrice(c, 0.9)) > U.listingSellChance(c, fair), "cheaper listings sell faster");
ok(U.listingSellChance(c, fair) > U.listingSellChance(c, U.listingPrice(c, 1.2)), "overpriced listings sell slower");
ok(U.listingSellChance(c, fair) < 1, "even a fair price is not guaranteed to sell instantly");
// Instant market sale is gone: SELL is always the quick-sell value
const s0 = reducer(s, { type: "SELL", uids: [c.uid], market: true, prices: { [c.uid]: 999999 } });
ok(s0.coins === s.coins + qs, "SELL always pays the quick-sell value (no instant market cash)");
// List it
const coinsBefore = s.coins;
s = reducer(s, { type: "LIST_CARD", uid: c.uid, price: fair });
ok(!s.cards[c.uid] && s.transferList.length === 1 && s.coins === coinsBefore, "listed card leaves the club, no coins yet");
const back = reducer(s, { type: "UNLIST_CARD", uid: c.uid });
ok(back.cards[c.uid] && back.transferList.length === 0, "a listing can be taken back");
const starter = Object.values(s.cards).find((x) => x.untradeable);
ok(reducer(s, { type: "LIST_CARD", uid: starter.uid, price: 1000 }) === s, "untradeable cards can't be listed");
const squadUid = s.squad.xi.find(Boolean);
ok(reducer(s, { type: "LIST_CARD", uid: squadUid, price: 1000 }) === s, "squad players can't be listed");
// Fill to the slot limit
let full = s;
for (const x of packCards.slice(1)) full = reducer(full, { type: "LIST_CARD", uid: x.uid, price: U.listingPrice(x, 1.2) });
ok(full.transferList.length === Math.min(U.TRANSFER_SLOTS, packCards.length), `transfer list capped at ${U.TRANSFER_SLOTS}`);
// Play matches until it sells (or expires and comes back)
let m = s;
let sold = false;
for (let i = 0; i < U.LISTING_MATCHES + 1 && m.transferList.length; i++) {
  const before = m.coins;
  m = reducer(m, { type: "MATCH_RESULT", gf: 1, ga: 0, reward: 100, opponent: "Opp" });
  if (m.lastResult.sales?.sold?.length) {
    sold = true;
    ok(m.coins === before + 100 + U.marketNet(fair), "sale pays the asking price minus tax on top of the match reward");
    ok(m.saleLog[0].kind === "sold", "sale is logged");
  }
}
ok(m.transferList.length === 0, "a listing always resolves within the listing window");
ok(sold || m.cards[c.uid], "unsold card returns to the club");
// Deterministic: the same state + action always gives the same outcome
const a1 = reducer(s, { type: "MATCH_RESULT", gf: 2, ga: 2, reward: 0, opponent: "X" });
const a2 = reducer(s, { type: "MATCH_RESULT", gf: 2, ga: 2, reward: 0, opponent: "X" });
ok(a1.transferList.length === a2.transferList.length && a1.coins === a2.coins, "transfer list outcome is deterministic");
// Statistics: fair listings mostly sell, premium less often
const rate = (mult) => {
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const card = { ...c, uid: `u${i}` };
    const r = U.processTransferList([{ card, price: U.listingPrice(card, mult), listedAt: 0 }], 1);
    n += r.sold.length;
  }
  return n / 400;
};
const quickR = rate(0.9);
const fairR = rate(1);
const premR = rate(1.2);
ok(quickR > fairR && fairR > premR, `sell rate per match quick ${quickR} > fair ${fairR} > premium ${premR}`);
const exp = U.expectedSellMatches(c, fair);
ok(exp.matches >= 1 && exp.sellOdds >= 0.45 && exp.sellOdds <= 0.75, `fair price: ~${exp.matches.toFixed(1)} matches, ${(exp.sellOdds * 100).toFixed(0)}% to sell`);
// Every option shows its odds: Quick 75-85%, Fair 45-75%, Premium 30-45%, across ratings
for (const ovr of [52, 64, 75, 83, 91]) {
  for (const extra of [{}, { rare: true }, { special: "inform" }]) {
    const card = { ...c, ovr, level: 0, ...extra, uid: `odds${ovr}${Object.keys(extra)[0] || ""}` };
    const o = Object.fromEntries(U.LIST_OPTIONS.map((x) => [x.key, U.expectedSellMatches(card, U.listingPrice(card, x.mult)).sellOdds]));
    const within = (v, lo, hi) => v >= lo - 0.03 && v <= hi + 0.03; // listing prices round to 50 coins
    ok(within(o.quick, 0.75, 0.85) && within(o.fair, 0.45, 0.75) && within(o.premium, 0.3, 0.45) && o.quick > o.fair && o.fair > o.premium,
      `odds ${ovr}${Object.keys(extra)[0] ? " " + Object.keys(extra)[0] : ""}: quick ${(o.quick * 100).toFixed(0)}% fair ${(o.fair * 100).toFixed(0)}% premium ${(o.premium * 100).toFixed(0)}%`);
  }
}
{
  const src = require("fs").readFileSync(require("path").join(__dirname, "../src/ultimate/UTTabs.js"), "utf8");
  ok(src.includes("ut-list-odds-") && !src.includes("exp.sellOdds >= 0.99"), "every listing option shows its % to sell");
}

console.log("== post-match rewards and ratings");
for (const [d, gf, ga] of [[10, 0, 0], [7, 3, 1], [0, 1, 2], [5, 2, 2], [9, 0, 3]]) {
  const old = Math.round((400 + (10 - d) * 110) * (gf > ga ? 1 : gf === ga ? 0.5 : 0.25) + gf * 60 + (ga === 0 ? 100 : 0));
  const b = U.matchRewardBreakdown(d, gf, ga);
  ok(b.total === old && b.result + b.goals + b.cleanSheet === b.total, `reward breakdown sums to the old formula (${d} ${gf}-${ga}: ${b.total})`);
}
const players = [
  { id: "gk", name: "Keeper", pos: "GK", ovr: 80 },
  { id: "d1", name: "Back", pos: "DEF", ovr: 78 },
  { id: "f1", name: "Striker", pos: "FWD", ovr: 84 },
  { id: "m1", name: "Mid", pos: "MID", ovr: 79 },
];
const events = [
  { type: "goal", teamId: "me", playerId: "f1", assistId: "m1" },
  { type: "goal", teamId: "me", playerId: "f1" },
  { type: "save", teamId: "me", playerId: "gk" },
  { type: "yellow_card", teamId: "me", playerId: "d1" },
  { type: "goal", teamId: "opp", playerId: "x" },
];
const ratings = U.utMatchRatings({ events, players, teamId: "me", gf: 2, ga: 1 });
ok(ratings.length === 4 && ratings.every((r) => r.rating >= 3 && r.rating <= 10), "ratings in 3-10");
ok(ratings[0].id === "f1" && ratings[0].goals === 2, "two-goal striker rated highest");
ok(ratings.find((r) => r.id === "m1").assists === 1, "assists counted");
ok(JSON.stringify(U.utMatchRatings({ events, players, teamId: "me", gf: 2, ga: 1 })) === JSON.stringify(ratings), "ratings are deterministic");

console.log("== MATCH_RESULT keeps the detail the home tab shows");
let t = reducer(null, { type: "CREATE", starter: U.starterCards(pool, 8), clubName: "T", seed: 5 });
t = reducer(t, {
  type: "MATCH_RESULT", gf: 2, ga: 1, reward: 900, opponent: "Rivals FC", opponentColor: "#E63946",
  breakdown: U.matchRewardBreakdown(10, 2, 1), goals: [{ minute: 12, player: "A", mine: true }, { minute: 80, added: 0, player: "B", mine: false }],
  motm: { name: "A", rating: 8.4, mine: true }, stats: { possession: [55, 45], shots: [10, 6], xg: [1.8, 0.7] },
});
const lr = t.lastResult;
ok(lr.goals.length === 2 && lr.motm.name === "A" && lr.stats.possession[0] === 55 && lr.opponentColor === "#E63946", "scorers, MOTM, stats and colour stored");
ok(lr.prevPosition >= 1 && lr.position >= 1, "position before and after stored");
ok(t.form.length === 1 && t.form[0].res === "w", "form strip records the result");
const sf = U.seasonForm(t.league);
ok(sf.length === 1 && sf[0].gf === 2 && sf[0].ga === 1 && sf[0].res === "w", "season form rebuilt from the league log (old saves)");

console.log("== old saves keep loading");
const oldSave = JSON.parse(JSON.stringify(t));
delete oldSave.transferList;
delete oldSave.saleLog;
delete oldSave.form;
const someCard = Object.values(oldSave.cards)[0];
oldSave.stats.best = { name: someCard.name, ovr: someCard.ovr };
const loaded = reducer(null, { type: "LOAD", payload: oldSave });
ok(Array.isArray(loaded.transferList) && Array.isArray(loaded.saleLog) && Array.isArray(loaded.form), "new arrays defaulted");
ok(loaded.stats.best.card && loaded.stats.best.card.pid === someCard.pid, "old best pull finds its card in the club");
const gone = JSON.parse(JSON.stringify(oldSave));
gone.stats.best = { name: "Nobody Here", ovr: 90 };
const loaded2 = migrate(gone);
ok(loaded2.stats.best.card === false && loaded2.stats.best.name === "Nobody Here", "a best pull that's gone keeps its name, no card");
ok(reducer(loaded2, { type: "MATCH_RESULT", gf: 0, ga: 0, reward: 0, opponent: "Y" }).stats.matches === loaded2.stats.matches + 1, "old save can play a match");
const mapped = U.mapUTCards({ ...s, transferList: [{ card: { ...c, name: "Fake", realName: "Real" }, price: 1 }] }, U.realNameCard);
ok(mapped.transferList[0].card.name === "Real", "licensed names reach transfer-list cards");
ok(mapped.stats.best.card && mapped.stats.best.card.name === (c.realName || c.name), "licensed names reach the best pull");

console.log("== walkout silhouette has no head ring");
const wsrc = require("fs").readFileSync(require("path").join(h.root, "src/ultimate/Walkout.js"), "utf8");
ok(/function SilhouetteHead/.test(wsrc) && !/rx=\{20 \* HEAD_SCALE \+ 1\}/.test(wsrc), "silhouette head traces the real head shape (no stroked ellipse)");
ok(!/SilhouetteHead[\s\S]{0,900}stroke=/.test(wsrc.slice(wsrc.indexOf("function SilhouetteHead"), wsrc.indexOf("function SilhouetteHead") + 900)), "silhouette head draws no stroke");

console.log(fails ? `FAILS: ${fails}` : "all UT market/reveal checks passed");
if (fails) process.exitCode = 1;
