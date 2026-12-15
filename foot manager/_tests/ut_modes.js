// Ultimate Team modes: 3v3 Ladder (streak rewards, reduced repeats, daily
// attempts/reset) and the My Player career (stars, OVR bands, trophies,
// goals/assists, sell/train locks, old-save loading).
const h = require("./h.js");
const U = h.req("src/ultimate/utCore.js");
const L = h.req("src/ultimate/utLadder.js");
const C = h.req("src/ultimate/utCareer.js");
const { reducer, migrate } = h.req("src/ultimate/utReducer.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

const pool = { rows: [], byTier: { bronze: [], silver: [], gold: [] }, hi: [] };
for (let i = 0; i < 400; i++) {
  const row = { player_id: 50000 + i, overall: 50 + (i % 45), position: ["GK", "DEF", "MID", "FWD"][i % 4], short_name: `P${i}`, team_name: `Club ${i % 12}`, league_name: "L", nationality: "Spain" };
  pool.rows.push(row);
  pool.byTier[U.tierOf(row.overall)].push(row);
}
pool.hi = pool.rows.filter((r) => r.overall >= 82);

const fresh = () => reducer(null, { type: "CREATE", starter: U.starterCards(pool, 7), clubName: "Test XI", seed: 11 });
const DAY = "2026-12-15";
const DAY2 = "2026-12-16";
const winAction = (s, day, extra = {}) => ({ type: "LADDER_PLAY", day, trio: L.autoTrio(s.cards), gf: 3, ga: 1, goals: [], opponent: { name: "Opp 3s" }, at: 1, ...extra });
const lossAction = (s, day) => ({ ...winAction(s, day), gf: 0, ga: 2 });

console.log("== ladder: streak rewards bank on every win, a loss ends the run");
let s = fresh();
const coins0 = s.coins;
s = reducer(s, winAction(s, DAY));
ok(s.ladder.run.active && s.ladder.run.streak === 1, "win 1 → streak 1, run active");
ok(s.ladder.used === 1, "starting a run uses an attempt");
const r1 = L.ladderReward(1, 0, s.division);
ok(s.coins === coins0 + r1.coins, `rung 1 pays ${r1.coins}`);
s = reducer(s, winAction(s, DAY));
s = reducer(s, winAction(s, DAY));
ok(s.ladder.run.streak === 3 && s.ladder.used === 1, "wins keep the same attempt (streak 3)");
const banked = s.coins;
s = reducer(s, lossAction(s, DAY));
ok(!s.ladder.run.active && s.ladder.run.streak === 0, "loss resets the streak to 0");
ok(s.coins === banked, "loss keeps the rewards already banked");
ok(s.ladder.best === 3, "today's best rung remembered");
ok(s.ladder.last && s.ladder.last.runOver && !s.ladder.last.win, "last result records the lost run");

console.log("== ladder: rewards escalate and repeats pay less until the reset");
for (let i = 2; i <= L.LADDER_TOP; i++) ok(L.ladderReward(i, 0, 10).coins > L.ladderReward(i - 1, 0, 10).coins, `rung ${i} pays more than rung ${i - 1}`);
ok(L.ladderReward(5, 0, 10).pack === "silver" && L.ladderReward(7, 0, 10).pack === "gold", "rungs 5 / 7 add a pack on first clear");
ok(L.ladderReward(2, 3, 10).repeat && L.ladderReward(2, 3, 10).coins < L.ladderReward(2, 0, 10).coins, "rung already reached today → reduced");
ok(!L.ladderReward(4, 3, 10).repeat, "a new rung pays in full");
ok(L.ladderReward(5, 5, 10).pack === null, "no pack on a repeat");
ok(L.ladderReward(3, 0, 0).coins > L.ladderReward(3, 0, 10).coins, "higher division pays more");
let before = s.coins;
s = reducer(s, winAction(s, DAY)); // second attempt, rung 1 (repeat)
ok(s.ladder.used === 2, "second run uses a second attempt");
ok(s.coins - before === L.ladderReward(1, 3, s.division).coins && s.ladder.last.reward.repeat, "repeat rung pays the reduced amount");
s = reducer(s, winAction(s, DAY));
s = reducer(s, winAction(s, DAY));
before = s.coins;
s = reducer(s, winAction(s, DAY)); // rung 4: new today
ok(s.coins - before === L.ladderReward(4, 0, s.division).coins, "beating today's best pays in full again");
ok(s.ladder.best === 4, "best moves up to 4");

console.log("== ladder: 5 attempts a day, then reset tomorrow");
s = reducer(s, lossAction(s, DAY));
for (let i = 0; i < 3; i++) s = reducer(s, lossAction(s, DAY));
ok(s.ladder.used === 5, `5 attempts used (${s.ladder.used})`);
const blocked = reducer(s, winAction(s, DAY));
ok(blocked === s, "a 6th run the same day is refused");
ok(L.ladderStatus(s.ladder, DAY).left === 0 && !L.ladderStatus(s.ladder, DAY).canPlay, "status: no attempts left");
const tomorrow = L.ladderStatus(s.ladder, DAY2);
ok(tomorrow.left === 5 && tomorrow.best === 0, "next day: 5 attempts and full rewards again");
before = s.coins;
s = reducer(s, winAction(s, DAY2));
ok(s.coins - before === L.ladderReward(1, 0, s.division).coins && s.ladder.day === DAY2, "next day rung 1 pays in full");
const carried = L.ladderToday({ ...s.ladder }, "2026-12-17");
ok(carried.run.active && carried.used === 1, "a run still going at midnight carries over as the new day's first attempt");

console.log("== ladder: clearing the top rung ends the run, give-up keeps the attempt");
let c = fresh();
for (let i = 0; i < L.LADDER_TOP; i++) c = reducer(c, winAction(c, DAY));
ok(!c.ladder.run.active && c.ladder.totals.clears === 1 && c.ladder.last.cleared, "7 wins clears the ladder");
ok(c.unopened.includes("silver") && c.unopened.includes("gold"), "first clear gives the rung 5 + 7 packs");
c = reducer(c, winAction(c, DAY));
c = reducer(c, { type: "LADDER_END", day: DAY });
ok(!c.ladder.run.active && c.ladder.used === 2, "giving up ends the run, attempt stays used");
ok(reducer(c, { ...winAction(c, DAY), trio: ["nope", "x", "y"] }) === c, "a trio of unknown cards is refused");

console.log("== ladder sim: always a winner, stronger trio wins more, goals credited to the trio");
const mk = (ovr, pos, i) => ({ ...U.makeCard({ player_id: 900 + i, overall: ovr, position: pos, shooting: ovr, passing: ovr, short_name: `S${i}` }), uid: `u${i}` });
const strong = [mk(85, "DEF", 1), mk(85, "MID", 2), mk(86, "FWD", 3)];
const weak = [mk(62, "DEF", 4), mk(62, "MID", 5), mk(63, "FWD", 6)];
let sw = 0;
for (let i = 0; i < 200; i++) {
  const m = L.simulate3v3(strong, weak, i + 1);
  ok(m.gf !== m.ga, "no draws");
  ok(m.goals.filter((g) => g.mine).length === m.gf && m.goals.filter((g) => !g.mine).length === m.ga, "goal list matches the score");
  ok(m.goals.filter((g) => g.mine).every((g) => strong.some((x) => x.uid === g.uid)), "my goals are scored by my trio");
  if (m.win) sw++;
}
ok(sw > 150, `strong trio wins most (${sw}/200)`);
ok(L.ladderWinChance(strong, weak, 100) > L.ladderWinChance(weak, strong, 100), "win chance follows strength");
ok(L.trioStrength(strong) > L.trioStrength([mk(85, "FWD", 7), mk(85, "FWD", 8), mk(86, "FWD", 9)]), "a balanced trio rates higher than three forwards");
const opp = L.makeLadderOpponent(pool, 75, 3);
ok(opp.cards.length === 3 && opp.cards.every((x) => Math.abs(x.ovr - 75) <= 8), "opponent trio near the rung rating");
ok(L.ladderOpponentRating(10, 7) > L.ladderOpponentRating(10, 1), "opponents scale up the ladder");
const at = L.autoTrio(fresh().cards);
ok(at.length === 3 && new Set(at).size === 3, "auto trio picks 3 distinct cards");

console.log("== my player: creation, locks, old saves");
ok(migrate(fresh()).myPlayer === undefined, "old save without a player loads untouched");
let p = fresh();
const nCards = Object.keys(p.cards).length;
p = reducer(p, { type: "MYPLAYER_CREATE", spec: { name: "  Alex   Star ", role: "ST", style: "pace", nat: "Brazil", faceSeed: "mp_1" }, at: 1000 });
const uid = p.myPlayer.uid;
const card = p.cards[uid];
ok(card && card.myPlayer && card.ovr === 60, "player joins the club at 60 OVR");
ok(Object.keys(p.cards).length === nCards + 1, "counts as one club card");
ok(card.name === "Alex Star" && card.realName === card.name, "name trimmed; real-name pass leaves it alone");
ok(card.pos === "FWD" && card.roles.startsWith("ST") && card.pid === "mp_1", "position + look seed on the card");
ok(card.sho > card.def && card.pac > card.pas, "striker template: shooting/pace over defending/passing");
ok(reducer(p, { type: "MYPLAYER_CREATE", spec: { name: "Two", role: "CB" } }).myPlayer.uid === uid, "only one player");
ok(U.fictionalizeCard(card) === card, "load-time look-alike pass leaves him alone");
const sold = reducer(p, { type: "SELL", uids: [uid] });
ok(sold.cards[uid] && sold.coins === p.coins, "can't be quick sold");
ok(reducer(p, { type: "LIST_CARD", uid, price: 5000 }) === p, "can't be listed");
ok(reducer({ ...p, coins: 1e6 }, { type: "UPGRADE", uid }).cards[uid].level === 0, "can't be trained with coins");
const other = Object.keys(p.cards).find((u) => u !== uid);
ok(reducer(p, { type: "SBC_DONE", id: "x", uids: [uid, other], reward: { coins: 10 } }).cards[uid], "can't go into an SBC");
const sold2 = reducer(p, { type: "SELL", uids: [uid, other] });
ok(sold2.cards[uid] && !sold2.cards[other], "selling alongside others only sells the others");
const lost = { ...p, cards: { ...p.cards } };
delete lost.cards[uid];
ok(migrate(lost).cards[uid], "a missing player card is restored on load");
const chem = U.chemistry([{ role: "ST", card }]);
ok(chem.per[uid] === 3, "full chemistry in position");

console.log("== my player: star costs by band, upgrades, stats follow OVR");
ok(C.starCost(60) === 1 && C.starCost(74) === 1 && C.starCost(75) === 2 && C.starCost(79) === 2 && C.starCost(80) === 3 && C.starCost(85) === 4 && C.starCost(90) === 5 && C.starCost(95) === 6, "band costs 1/2/3/4/5/6");
ok(C.starCost(99) === Infinity, "99 is the cap");
ok(C.starsBetween(60, 75) === 15 && C.starsBetween(75, 80) === 10, "60→75 = 15★, 75→80 = 10★");
ok(reducer(p, { type: "MYPLAYER_UPGRADE" }) === p, "no stars → no upgrade");
let q = { ...p, myPlayer: { ...p.myPlayer, stars: 17 } };
const sho60 = q.cards[uid].sho;
for (let i = 0; i < 20; i++) q = reducer(q, { type: "MYPLAYER_UPGRADE" });
ok(q.myPlayer.ovr === 76 && q.myPlayer.stars === 0 && q.myPlayer.starsSpent === 17, `17★ → 76 OVR (${q.myPlayer.ovr}, ${q.myPlayer.stars} left)`);
ok(q.cards[uid].ovr === 76 && q.cards[uid].tier === "gold", "card updated + gold at 75+");
ok(q.cards[uid].sho === Math.min(99, sho60 + 16), "independent stats rise with the overall");
const gk = C.myPlayerStats("GK", "balanced", 70);
ok(Array.isArray(gk.gk) && gk.gk.length === 6 && C.myPlayerStats("GK", "balanced", 71).gk[0][1] === gk.gk[0][1] + 1, "keeper face stats scale too");

console.log("== my player: stars + trophies from Rivals finishes, goals/assists tracked");
ok(C.starsForFinish(1, 10) === 3 && C.starsForFinish(2, 10) === 2 && C.starsForFinish(3, 10) === 1 && C.starsForFinish(4, 10) === 0, "1st/2nd/3rd = 3/2/1, 4th nothing");
ok(C.starsForFinish(1, 5) === 4 && C.starsForFinish(1, 2) === 5 && C.starsForFinish(1, 0) === 6, "division bonus +1 (6–4), +2 (3–1), +3 (Elite)");
ok(C.trophyForFinish(1, 0).title === "Elite Division Champions" && C.trophyForFinish(3, 7).kind === "bronze" && !C.trophyForFinish(5, 7), "trophies by finish + division");
let m = { ...p, squad: { ...p.squad, xi: [uid, ...p.squad.xi.slice(1)] } };
m = reducer(m, { type: "MATCH_RESULT", gf: 2, ga: 0, reward: 100, opponent: "X", goals: [{ mine: true, pid: uid, aid: other, player: "Alex Star" }, { mine: true, pid: other, aid: uid }], motm: { id: uid }, appeared: [{ id: uid, rating: 8.4 }] });
let t = C.myPlayerTotals(m.myPlayer);
ok(t.apps === 1 && t.goals === 1 && t.assists === 1 && t.motm === 1 && t.avgRating === 8.4, `rivals match credited (${JSON.stringify(t)})`);
const bench = reducer({ ...p, squad: { ...p.squad, xi: p.squad.xi.filter((u) => u !== uid) } }, { type: "MATCH_RESULT", gf: 1, ga: 0, reward: 1, opponent: "X", goals: [] });
ok(C.myPlayerTotals(bench.myPlayer).apps === 0, "no appearance when he didn't play");
// Ladder goals count too
m = reducer(m, { type: "LADDER_PLAY", day: DAY, trio: [uid, ...L.autoTrio(m.cards).filter((u) => u !== uid).slice(0, 2)], gf: 2, ga: 1, goals: [{ mine: true, uid, assistUid: null }, { mine: true, uid: "z", assistUid: uid }, { mine: false, uid: "o" }], opponent: { name: "O" } });
t = C.myPlayerTotals(m.myPlayer);
ok(t.apps === 2 && t.goals === 2 && t.assists === 2 && m.myPlayer.ladder.apps === 1, `ladder match credited (${JSON.stringify(t)})`);
// Finish a season top of the table: force the user's results to wins
let seasonState = m;
for (let i = 0; i < 30 && !seasonState.seasonEnd; i++) seasonState = reducer(seasonState, { type: "MATCH_RESULT", gf: 9, ga: 0, reward: 1, opponent: "X", goals: [] });
ok(seasonState.seasonEnd && seasonState.seasonEnd.position === 1, "season finished 1st");
const mp = seasonState.myPlayer;
ok(mp.stars === C.starsForFinish(1, 10) && mp.starsEarned === 3, `1st in Division 10 earns ${mp.stars}★`);
ok(mp.trophies.length === 1 && mp.trophies[0].title === "Division 10 Champions" && mp.trophies[0].promoted, "champions trophy (promoted)");
ok(mp.notice && mp.notice.stars === 3, "season notice for the My Player view");
ok(mp.seasons[0] && mp.seasons[0].apps >= 1 && mp.season.apps === 0, "season line archived and reset");
ok(C.trophyCabinet([...mp.trophies, ...mp.trophies])[0].count === 2, "cabinet groups repeat trophies");
ok(reducer(seasonState, { type: "MYPLAYER_ACK" }).myPlayer.notice === null, "notice dismissed");
const edited = reducer(seasonState, { type: "MYPLAYER_EDIT", patch: { name: "New Name", faceSeed: "mp_9" } });
ok(edited.cards[uid].name === "New Name" && edited.cards[uid].pid === "mp_9" && edited.cards[uid].realName === "New Name", "rename / new look update the card");

console.log("== look seeds draw the chosen face");
const SK = ["a", "b", "c", "d", "e", "f"];
const HR = ["1", "2", "3", "4", "5", "6", "7"];
const fnv = (seed) => { const s2 = String(seed); let hh = 2166136261; for (let i = 0; i < s2.length; i++) { hh ^= s2.charCodeAt(i); hh = Math.imul(hh, 16777619); } return hh >>> 0; };
const traits = (seed) => { const hh = fnv(seed); return { skin: SK[hh % 6], hair: HR[(hh >>> 4) % 7], hairStyle: (hh >>> 8) % 5, beard: (hh >>> 12) % 4 === 0 }; };
for (const look of [{ skin: 0, hair: 0, hairStyle: 0, beard: false }, { skin: 5, hair: 6, hairStyle: 3, beard: true }, { skin: 2, hair: 4, hairStyle: 4, beard: true }]) {
  const seed = C.findLookSeed(look, traits, { SKIN: SK, HAIR: HR });
  const tt = traits(seed);
  ok(tt.skin === SK[look.skin] && tt.hair === HR[look.hair] && tt.hairStyle === look.hairStyle && tt.beard === look.beard, `look ${JSON.stringify(look)} → ${seed}`);
}
const gfSrc = require("fs").readFileSync(require("path").join(h.root, "src/components/GeneratedFace.js"), "utf8");
ok(/h\.charCodeAt|s\.charCodeAt\(i\)/.test(gfSrc) && /% 4 === 0/.test(gfSrc), "GeneratedFace still uses the hashing this test mirrors");

console.log(fails ? `ut_modes: ${fails} FAILED` : "ut_modes: all passed");
process.exit(fails ? 1 : 0);
