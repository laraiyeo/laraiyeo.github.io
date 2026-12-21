// Ultimate Team round 4: combine auto-select, walkout crest initials that
// always fit, card-back label sizing, the tilt card's light-only overlay and
// the Modes tab mount cost (cached ladder lookups, virtualised strip).
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const U = h.req("src/ultimate/utCore.js");
const L = h.req("src/ultimate/utLadder.js");
const { reducer } = h.req("src/ultimate/utReducer.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const read = (p) => fs.readFileSync(path.join(h.root, p), "utf8");
const ms = (fn, n = 20) => { fn(); const a = process.hrtime.bigint(); for (let i = 0; i < n; i++) fn(); return Number(process.hrtime.bigint() - a) / 1e6 / n; };

const pool = { rows: [], byTier: { bronze: [], silver: [], gold: [] }, hi: [] };
for (let i = 0; i < 400; i++) {
  const row = { player_id: 70000 + i, overall: 50 + (i % 45), position: ["GK", "DEF", "MID", "FWD"][i % 4], short_name: `P${i}`, team_name: `Club ${i % 12}`, league_name: "L", nationality: "Spain" };
  pool.rows.push(row);
  pool.byTier[U.tierOf(row.overall)].push(row);
}
pool.hi = pool.rows.filter((r) => r.overall >= 82);

(async () => {
  console.log("== combine: auto-select the 3 lowest-rated eligible cards");
  let s = reducer(null, { type: "CREATE", starter: U.starterCards(pool, 5), clubName: "Round4", seed: 9 });
  s = reducer(s, { type: "ADD_CARDS", cards: U.openPack(pool, "gold", 77), fromPack: true });
  const squad = new Set([...s.squad.xi, ...s.squad.bench].filter(Boolean));
  const spare = Object.values(s.cards).filter((c) => !squad.has(c.uid)).sort((a, b) => U.cardRating(a) - U.cardRating(b));
  ok(spare.length >= 4, `enough spare cards for the test (${spare.length})`);
  const pick = U.autoCombinePick(s);
  ok(pick.length === U.COMBINE_COUNT, "picks exactly 3");
  ok(U.combineProblem(s, pick) === null, "the auto pick is always combinable");
  ok(pick.every((u) => !squad.has(u)), "never picks XI / bench players");
  const lowest3 = spare.slice(0, 3).map(U.cardRating);
  ok(JSON.stringify(pick.map((u) => U.cardRating(s.cards[u]))) === JSON.stringify(lowest3), `lowest OVRs first (${pick.map((u) => U.cardRating(s.cards[u]))} vs ${lowest3})`);
  ok(JSON.stringify(U.autoCombinePick(s)) === JSON.stringify(pick), "deterministic");
  // the overall-lowest card in the whole club sits in the XI → skipped
  const xiUid = s.squad.xi.find(Boolean);
  const cheapXi = { ...s, cards: { ...s.cards, [xiUid]: { ...s.cards[xiUid], ovr: 40, level: 0 } } };
  ok(!U.autoCombinePick(cheapXi).includes(xiUid), "a 40-rated XI player is still protected");
  // My Player is never picked, and combineProblem refuses it
  const mpCard = { ...spare[0], uid: "mp1", myPlayer: true, ovr: 30, level: 0 };
  const withMp = { ...s, cards: { ...s.cards, mp1: mpCard }, myPlayer: { uid: "mp1" } };
  ok(!U.autoCombinePick(withMp).includes("mp1"), "My Player is never auto-picked");
  ok(/My Player/.test(U.combineProblem(withMp, ["mp1", spare[1].uid, spare[2].uid]) || ""), "combineProblem rejects My Player");
  ok(!U.combineEligible(withMp, "mp1") && !U.combineEligible(s, xiUid) && U.combineEligible(s, spare[0].uid) && !U.combineEligible(s, "nope"), "combineEligible");
  // keeps a manual pick and fills the rest with the lowest
  const manual = spare[spare.length - 1].uid;
  const filled = U.autoCombinePick(s, [manual]);
  ok(filled[0] === manual && filled.length === 3 && filled.slice(1).every((u) => spare.slice(0, 2).some((c) => c.uid === u)), "keeps the manual pick, fills 2 lowest");
  ok(JSON.stringify(U.autoCombinePick(s, [xiUid])) === JSON.stringify(pick), "drops an ineligible pick");
  ok(JSON.stringify(U.autoCombinePick(s, [manual, spare[spare.length - 2].uid, spare[spare.length - 3].uid])) === JSON.stringify(pick), "full picks → start over with the lowest 3");
  // the filtered view is tried first, the rest of the club fills any gap
  const mids = spare.filter((c) => c.pos === "MID").map((c) => c.uid);
  const fromMid = U.autoCombinePick(s, [], mids);
  ok(fromMid.length === 3 && fromMid.slice(0, Math.min(3, mids.length)).every((u) => mids.includes(u)), "prefers the cards on show (filter)");
  // ties: plain before rare before special
  const tie = { ...s, cards: { ...s.cards } };
  const base = spare.slice(0, 3);
  tie.cards[base[0].uid] = { ...base[0], ovr: 41, level: 0, rare: true };
  tie.cards[base[1].uid] = { ...base[1], ovr: 41, level: 0, rare: false, special: null };
  tie.cards[base[2].uid] = { ...base[2], ovr: 41, level: 0, special: "inform" };
  const tp = U.autoCombinePick(tie);
  ok(tp[0] === base[1].uid && tp[1] === base[0].uid && tp[2] === base[2].uid, "equal OVR: plain, then rare, then special");
  // not enough eligible cards
  const tiny = { ...s, cards: Object.fromEntries(Object.entries(s.cards).filter(([u]) => squad.has(u)).concat([[spare[0].uid, spare[0]]])) };
  ok(U.autoCombinePick(tiny).length === 1, "returns what it can when fewer than 3 are eligible");
  // the reducer accepts the auto pick
  const made = U.combineResult(pool, pick.map((u) => s.cards[u]), 5);
  const after = reducer(s, { type: "COMBINE", uids: pick, card: made });
  ok(U.clubCount(after) === U.clubCount(s) - 2, "COMBINE with the auto pick frees 2 slots");
  const tabs = read("src/ultimate/UTTabs.js");
  ok(tabs.includes('testID="ut-combine-auto"') && /autoCombinePick\(ut, combine/.test(tabs), "Club tab has the auto-select button wired to autoCombinePick");

  console.log("== walkout crest: initials capped, font fitted to the circle");
  ok(U.clubInitials("Manchester City") === "MC", "Manchester City → MC");
  ok(U.clubInitials("Borussia Mönchengladbach Club Fußball Verein") === "BMC", "capped at 3");
  ok(U.clubInitials("") === "FC" && U.clubInitials(null) === "FC", "fallback");
  ok(U.clubInitials("1. FC Köln") === "FK", "punctuation-only words skipped");
  ok(U.clubInitials("Paris Saint-Germain") === "PSG", "hyphenated words count");
  const teams = await h.q("SELECT DISTINCT team_name FROM players WHERE team_name IS NOT NULL");
  const D = 98 - 4 - 8; // crest inner circle minus border and padding (Walkout.js)
  let worst = { name: "", size: 99 };
  let tooLong = 0;
  let overflow = 0;
  for (const { team_name } of teams) {
    const ini = U.clubInitials(team_name);
    if (!ini || ini.length > 3) tooLong++;
    const size = U.crestFontSize(ini, D);
    if (U.textWidthEm(ini, 0.03) * size > D * 0.78 + 0.01) overflow++;
    if (size < worst.size) worst = { name: `${team_name} (${ini})`, size };
  }
  ok(teams.length > 100 && tooLong === 0, `every DB club (${teams.length}) gets 1–3 initials`);
  ok(overflow === 0, `every crest fits on one line (${overflow} overflow)`);
  ok(worst.size >= 20, `smallest crest font stays bold and readable (${worst.size} for ${worst.name})`);
  ok(U.crestFontSize("MSC", D) < 34 && U.crestFontSize("MC", D) === 34, "3 wide letters shrink, 2 keep the full size");
  ok(U.crestFontSize("WWWWWW", D) >= 10, "never below 10");
  const wo = read("src/ultimate/Walkout.js");
  ok(/clubInitials\(card\.club\)/.test(wo) && /crestFontSize\(/.test(wo) && /walkout-crest-text[\s\S]{0,300}numberOfLines=\{1\}/.test(wo), "Walkout uses the capped initials, fitted size and a single line");
  ok(!/const initials = /.test(wo), "old uncapped helper removed");

  console.log("== card backs: ULTIMATE / TEAM never broken mid-word");
  for (let w = 20; w <= 320; w += 3) {
    const lab = U.cardBackLabel(w);
    const inner = (w - 4) * 0.86 - 3;
    ok(lab.fontSize > 0 && lab.lines.length >= 1, `label at ${w}`);
    ok(lab.lines.every((line) => !/\s/.test(line)), `one word per line at ${w}`);
    const widest = Math.max(...lab.lines.map((line) => U.textWidthEm(line, lab.letterSpacing / lab.fontSize) * lab.fontSize));
    ok(widest <= inner + 0.01, `fits the frame at ${w} (${widest.toFixed(1)} ≤ ${inner.toFixed(1)})`);
  }
  const strip = U.cardBackLabel(38);
  ok(strip.lines.join(" ") === "UT", `38px strip backs show "UT" (${strip.lines.join("/")} @${strip.fontSize})`);
  const big = U.cardBackLabel(200);
  ok(big.lines.join(" ") === "ULTIMATE TEAM" && big.fontSize >= 12, `full-size back shows ULTIMATE / TEAM (${big.fontSize}px)`);
  const po = read("src/ultimate/PackOpening.js");
  ok(/cardBackLabel\(width\)/.test(po) && /label\.lines\.map/.test(po) && /numberOfLines=\{1\}/.test(po) && !/>ULTIMATE TEAM</.test(po), "CardBack renders the fitted lines, one line each");

  console.log("== tilt card: only light on top, no dark layer that can peek out");
  const card = read("src/ultimate/UTCard.js");
  const tilt = card.slice(card.indexOf("export function TiltCard"), card.indexOf("export const TILT_RATIO"));
  ok(!/tiltShadow/.test(card), "drop-shadow box removed");
  const code = tilt.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/.*$/gm, "");
  ok(!/rgba\(0,\s*0,\s*0/.test(code) && !/#000\b/.test(code) && !/shadow(Color|Opacity|Radius)|elevation/.test(code), "no black fills, shadows or elevation in the tilt card");
  const grad = (tilt.match(/colors=\{\[([^\]]+)\]\}/) || [])[1] || "";
  ok(grad && grad.match(/rgba\((\d+),\s*(\d+),\s*(\d+)/g).every((c) => /rgba\(255,\s*255,\s*255/.test(c)), "glare gradient stops are all white (transparent white, never transparent black)");
  ok(/export default memo\(UTCard\)/.test(card), "UTCard is memoised");

  console.log("== Modes tab: light first paint, cached ladder lookups, virtualised strip");
  const modes = read("src/ultimate/ModesTab.js");
  ok(/useAfterFirstPaint\(\)/.test(modes) && /!ready \?/.test(modes), "sub-view mounts after the first paint");
  const lv = read("src/ultimate/LadderView.js");
  ok(/<FlatList[^>]*\bhorizontal\b/.test(lv) && /initialNumToRender=\{8\}/.test(lv) && /getItemLayout=\{stripLayout\}/.test(lv) && !/ScrollView/.test(lv), "ladder club strip is a virtualised FlatList");
  ok(/ladderOpponentCached\(/.test(lv) && /ladderWinChanceCached\(/.test(lv), "ladder uses the cached opponent / win chance");
  const ctx = read("src/ultimate/UTContext.js");
  ok(/json === lastSaved\.current/.test(ctx) && /setTimeout\(persist, 500\)/.test(ctx), "UT state persists debounced and skips identical writes");

  // Pure-computation benchmark on the real card pool
  const rows = await h.q("SELECT player_id, short_name, overall, position, nationality, team_name, league_name, pace, shooting, passing, defending, dribbling, physic FROM players WHERE overall >= 50 AND team_id IS NOT NULL");
  const real = U.indexPool(rows);
  let big75 = reducer(null, { type: "CREATE", starter: U.starterCards(real, 3), clubName: "Bench", seed: 3 });
  for (let i = 0; i < 8; i++) big75 = reducer(big75, { type: "ADD_CARDS", cards: U.openPack(real, "mega", 100 + i), fromPack: true });
  const st = L.ladderStatus(big75.ladder, U.todayKey());
  const rating = L.ladderOpponentRating(big75.division, 1);
  const seed = L.ladderOpponentSeed(st);
  const trio = L.autoTrio(big75.cards).map((u) => big75.cards[u]);
  const o1 = L.ladderOpponentCached(real, rating, seed);
  ok(o1 === L.ladderOpponentCached(real, rating, seed), "cached opponent is the same object on remount");
  ok(JSON.stringify(o1.cards.map((c) => c.pid)) === JSON.stringify(L.makeLadderOpponent(real, rating, seed).cards.map((c) => c.pid)), "cache returns the same opponent the plain builder makes");
  ok(L.ladderWinChanceCached(trio, o1.cards, 160) === L.ladderWinChance(trio, o1.cards, 160), "cached win chance matches");
  const before = ms(() => { L.makeLadderOpponent(real, rating, seed); L.ladderWinChance(trio, o1.cards, 160); });
  const afterMs = ms(() => { L.ladderOpponentCached(real, rating, seed); L.ladderWinChanceCached(trio, o1.cards, 160); });
  const n = U.clubCount(big75);
  console.log(`  bench (${rows.length} pool rows, ${n} cards): ladder mount compute ${before.toFixed(2)}ms → ${afterMs.toFixed(3)}ms (cached remount)`);
  console.log(`  cards (SVG faces) built when Modes opens: ${n + 6} in the tapping frame → 0 in the tapping frame, ≤ ${8 + 6} right after it`);
  ok(afterMs < before, "cached remount is cheaper");

  console.log(fails ? `FAILS: ${fails}` : "all UT round-4 checks passed");
  if (fails) process.exitCode = 1;
})();
