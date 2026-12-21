// Usual-week money flow (finance.js weeklyFlow), transfer market range filters
// (marketFilters.js) and the season win-percentage series (Charts.js).
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  return origResolve.call(this, req, parent, ...rest);
};

const F = h.req("src/utils/finance.js");
const MF = h.req("src/utils/marketFilters.js");
const SC = h.req("src/utils/scouting.js");
const CH = h.req("src/components/Charts.js");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

// ── weeklyFlow on a hand-made ledger ──
(() => {
  const fin = [];
  let id = 0;
  const add = (season, week, type, amount, description = "", extra = {}) => fin.unshift({ id: `f${id++}`, season, week, type, amount, description, ...extra });
  // 12 weeks: S1 W30..W38 then S2 W1..W3 (crosses a season change)
  const weeks = [[1, 30], [1, 31], [1, 32], [1, 33], [1, 34], [1, 35], [1, 36], [1, 37], [1, 38], [2, 1], [2, 2], [2, 3]];
  weeks.forEach(([s, w], i) => {
    add(s, w, "income", 1_000_000, `Weekly income (week ${w})`, { breakdown: [{ label: "TV & Broadcasting", amount: 700_000 }, { label: "Sponsors", amount: 200_000 }, { label: "League Merit", amount: 100_000 }] });
    add(s, w, "wage", -600_000, `Weekly costs (week ${w})`, { breakdown: [{ label: "Player Wages", amount: -500_000 }, { label: "Staff Wages", amount: -100_000 }] });
    add(s, w, "upkeep", -50_000, "Ground & stadium upkeep");
    if (i % 2 === 0) add(s, w, "matchday", 400_000, "Matchday vs X");
    // one-offs that must stay out
    add(s, w, "construction", -5_000_000, "Stand: deposit");
    add(s, w, "facility", -2_000_000, "Upgrade");
    add(s, w, "transfer_in", -20_000_000, "Signed someone");
    add(s, w, "transfer_out", 9_000_000, "Sold someone");
    add(s, w, "loan", 3_000_000, "Small loan from the bank");
    add(s, w, "sponsor", 2_000_000, "Acme (Shirt): 3 seasons paid up front");
  });
  add(2, 3, "loan", -100_000, "Loan repayments (week 3)");
  const state = { finances: fin, currentSeason: 2, currentWeek: 3, weeklyReport: null };
  const f = F.weeklyFlow(state, 10);
  ok(f.weeks === 10, `10 weeks used (got ${f.weeks})`);
  const get = (list, k) => list.find((x) => x.key === k)?.amount || 0;
  ok(get(f.income, "tv") === 700_000, `TV money split from the weekly lump (got ${get(f.income, "tv")})`);
  ok(get(f.income, "sponsors") === 200_000, "sponsors from the lump; up-front sponsor deals left out");
  ok(get(f.income, "merit") === 100_000, "league merit");
  // last 10 weeks = S1 W32..W38 + S2 W1..3 → indexes 2..11, matchday on even indexes (2,4,6,8,10) = 5 games
  ok(get(f.income, "matchday") === 200_000, `matchday averaged over the 10 weeks (got ${get(f.income, "matchday")})`);
  ok(get(f.out, "wages") === 500_000 && get(f.out, "staff") === 100_000, "costs split into player and staff wages");
  ok(get(f.out, "upkeep") === 50_000, "upkeep");
  ok(get(f.out, "loans") === 10_000, "loan repayments count (100K once over 10 weeks)");
  ok(!f.income.some((x) => x.amount >= 1_000_000) && !f.out.some((x) => x.amount >= 1_000_000), "no building, transfer or borrowing in the usual week");
  ok(f.in === 1_200_000 && f.outTotal === 660_000 && f.net === 540_000, `totals in ${f.in} out ${f.outTotal}`);
  ok(f.income[0].key === "tv" && f.income[0].label === "TV Money", "biggest stream first, labelled TV Money");

  // Old save: lump without breakdown, split by the last weekly report's shares
  const old = { ...state, finances: fin.map(({ breakdown, ...x }) => x), weeklyReport: { income: { lines: [{ label: "TV & Broadcasting", amount: 3 }, { label: "Ticket Sales", amount: 1 }, { label: "Trade in the week", amount: 5 }] }, costs: { lines: [] } } };
  const fo = F.weeklyFlow(old, 10);
  ok(get(fo.income, "tv") === 750_000, `old lump split 3:1 by the report (tv ${get(fo.income, "tv")})`);
  ok(get(fo.income, "matchday") === 250_000 + 200_000, "report ticket share joins matchday");
  ok(get(fo.out, "wages") === 600_000, "old costs lump with no report lines all goes to wages");
  // No report at all: the whole lump is TV
  const bare = F.weeklyFlow({ ...old, weeklyReport: null }, 10);
  ok(get(bare.income, "tv") === 1_000_000, "no report: lump stays as one stream");

  // Empty ledger
  const e = F.weeklyFlow({ finances: [] });
  ok(e.weeks === 0 && e.in === 0 && e.income.length === 0, "empty ledger");
  ok(F.weeklyFlow({}).weeks === 0, "no finances key at all");
  ok(!F.isRecurringEntry({ type: "sponsor", amount: 100, description: "X signing bonus (Shirt)" }), "sponsor signing bonus is a one-off");
  ok(F.isRecurringEntry({ type: "sponsor", amount: 100, description: "Shirt & kit sponsors (week 3): ..." }), "weekly kit sponsors recur");
  ok(!F.isRecurringEntry({ type: "bonus", amount: 100 }) && F.isRecurringEntry({ type: "bonus", amount: -100 }), "win bonuses paid recur, bonuses received don't");
})();

// ── Market range filters ──
(() => {
  const state = { playerTeam: 999, teams: [], staff: {}, currentWeek: 5, currentSeason: 1 };
  const P = (id, overall, age, value) => ({ id: `p${id}`, name: `P${id}`, overall, age, value, wage: 20000, position: "MID" });
  const players = [P(1, 60, 19, 1_000_000), P(2, 70, 23, 5_000_000), P(3, 78, 27, 20_000_000), P(4, 85, 31, 60_000_000), P(5, 74, 35, 3_000_000)];
  const all = MF.filterMarketByRanges(players, MF.EMPTY_RANGES, state, "buy");
  ok(all === players, "no ranges → same list back");
  const ovr = (p) => SC.ratingRange(p, state).mid;
  const byOvr = MF.filterMarketByRanges(players, { ...MF.EMPTY_RANGES, ovr: [72, null] }, state, "buy");
  // Bands that reach into the range stay (overlap): the true OVR is always inside the band
  const ovrHi = (p) => SC.ratingRange(p, state).hi;
  ok(byOvr.every((p) => ovrHi(p) >= 72) && byOvr.length === players.filter((p) => ovrHi(p) >= 72).length, "OVR min keeps every band reaching 72");
  ok(players.filter((p) => p.overall >= 72).every((p) => byOvr.includes(p)), "no player whose true OVR fits is filtered out");
  const young = MF.filterMarketByRanges(players, { ...MF.EMPTY_RANGES, age: [null, 23] }, state, "buy");
  ok(young.map((p) => p.id).join() === "p1,p2", "age max 23");
  const price = (p) => MF.shownPrice(p, state);
  const cheap = MF.filterMarketByRanges(players, { ...MF.EMPTY_RANGES, price: [null, 10_000_000] }, state, "buy");
  ok(cheap.length && cheap.every((p) => MF.shownPriceBand(p, state).lo <= 10_000_000) && !cheap.some((p) => p.id === "p4"), "price max on the scouted value band");
  ok(players.filter((p) => p.value <= 10_000_000).every((p) => cheap.includes(p)), "no player truly under the max is filtered out");
  const combo = MF.filterMarketByRanges(players, { ...MF.EMPTY_RANGES, age: [24, 34], price: [2_000_000, null] }, state, "buy");
  ok(combo.every((p) => p.age >= 24 && p.age <= 34 && MF.shownPriceBand(p, state).hi >= 2_000_000), "ranges combine");
  // Loan mode uses the loan fee, and ignores the buy price range
  const fee = (p) => MF.shownLoanFee(p, state);
  const loanR = { ...MF.EMPTY_RANGES, price: [null, 1], loanFee: [null, fee(players[2]) + 1] };
  const loan = MF.filterMarketByRanges(players, loanR, state, "loan");
  ok(loan.length && loan.every((p) => MF.shownLoanFeeBand(p, state).lo <= fee(players[2]) + 1), "loan mode filters on the loan fee, not the transfer price");
  ok(MF.activeRangeCount(loanR, "loan") === 1 && MF.activeRangeCount(loanR, "buy") === 1, "active count per mode");
  // Slider mapping round-trips
  const steps = MF.intSteps(MF.OVR_BOUNDS);
  ok(steps[0] === 40 && steps[steps.length - 1] === 99, "OVR steps 40..99");
  const ix = MF.rangeToIndices([75, 85], steps);
  ok(steps[ix[0]] === 75 && steps[ix[1]] === 85, "range → indices");
  const back = MF.indicesToRange(ix, steps);
  ok(back[0] === 75 && back[1] === 85, "indices → range");
  ok(MF.indicesToRange([0, steps.length - 1], steps).every((v) => v == null), "track ends are open");
  const ms = MF.moneySteps(37_000_000);
  ok(ms[0] === 0 && ms[ms.length - 1] >= 37_000_000 && ms[ms.length - 2] < 37_000_000, "money steps stop at the market's top price");
  const mi = MF.rangeToIndices([null, 37_000_000], ms);
  ok(mi[1] === ms.length - 1 && mi[0] === 0, "between-steps max snaps up");
  ok(MF.rangeLabel([75, null]) === "75+" && MF.rangeLabel([null, 23]) === "Up to 23" && MF.rangeLabel([null, null]) === "Any" && MF.rangeLabel([24, 29]) === "24 – 29", "labels");
})();

// ── Win percentage series ──
(() => {
  const T = 1;
  const m = (week, home, hs, as, extra = {}) => ({ id: `m${week}${home}`, week, played: true, homeTeam: home ? T : 2, awayTeam: home ? 2 : T, homeScore: hs, awayScore: as, ...extra });
  const matches = [
    m(3, true, 0, 0), // D
    m(1, true, 2, 0), // W
    m(2, false, 3, 1), // L (away, 1-3)
    m(4, false, 0, 2), // W (away 2-0)
    m(4, true, 1, 1, { isCup: true, shootout: { home: 5, away: 4 } }), // cup draw on pens → D
    { id: "x", week: 5, played: false, homeTeam: T, awayTeam: 2 },
    { id: "y", week: 5, played: true, homeTeam: 3, awayTeam: 4, homeScore: 1, awayScore: 0 },
  ];
  const s = CH.winRateSeries(matches, T);
  ok(s.length === 5, `only the club's played games (${s.length})`);
  ok(s.map((p) => p.result).join("") === "WLDWD", `in week order: ${s.map((p) => p.result).join("")}`);
  ok(s.map((p) => p.value).join() === "100,50,33.3,50,40", `cumulative win % ${s.map((p) => p.value).join()}`);
  ok(s[0].label === "W1" && s[4].won === 2 && s[4].played === 5, "labels and counts");
  ok(CH.winRateSeries([], T).length === 0 && CH.winRateSeries(null, T).length === 0, "empty");
  // Inverted axis (100 at the top) keeps every point inside the plot
  const g = CH.lineChartGeometry(s, { width: 300, height: 150, min: 100, max: 0 });
  ok(near(g.xy[0].y, g.plot.top, 0.01), "100% sits on the top edge");
  ok(g.xy.every((p) => p.y >= g.plot.top && p.y <= g.plot.bottom && p.x <= 300 - CH.CHART_PAD.right), "points inside the plot");
})();

// ── A real career: weekly entries carry their breakdown and the flow adds up ──
(async () => {
  let s = await h.career();
  for (let i = 0; i < 4; i++) s = h.playWeek(s).s;
  const lump = (s.finances || []).find((f) => f.type === "income" && /^Weekly income/.test(f.description));
  ok(lump && Array.isArray(lump.breakdown) && lump.breakdown.some((l) => l.label === "TV & Broadcasting"), "weekly income entry keeps its per-stream breakdown");
  const costs = (s.finances || []).find((f) => f.type === "wage" && /^Weekly costs/.test(f.description));
  ok(costs && Array.isArray(costs.breakdown), "weekly costs entry keeps its breakdown");
  const f = F.weeklyFlow(s, 10);
  ok(f.weeks >= 3 && f.in > 0 && f.outTotal > 0, `career flow: ${f.weeks} weeks, in ${f.in}, out ${f.outTotal}`);
  ok(f.income.some((x) => x.key === "tv"), "TV money present");
  ok(Number.isFinite(f.net) && f.income.every((x) => Number.isFinite(x.amount)), "finite figures");
  console.log(fails ? `finance_flow: ${fails} failure(s)` : "finance_flow: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { console.log("  FAIL career", e.message); process.exitCode = 1; });
