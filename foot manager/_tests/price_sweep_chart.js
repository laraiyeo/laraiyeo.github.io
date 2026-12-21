// Clubhouse → Prices: the "crowd and takings by ticket price" chart layout
// (components/Charts.priceSweepGeometry).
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
const CH = h.req("src/components/Charts.js");
const T = h.req("src/utils/ticketing.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

// A sweep shaped like ClubhouseScreen.priceSweep, from the real ticketing model
function sweepFor(capacity, wealth) {
  const base = { capacity, reputation: 70, wealth, leaguePosition: 5, totalTeams: 20 };
  const auto = T.matchdayProjection(base).autoPrice;
  const lo = Math.round(auto * 0.5);
  const hi = Math.round(auto * 2.2);
  const prices = [];
  for (let i = 0; i < 12; i++) prices.push(Math.round(lo + ((hi - lo) * i) / 11));
  if (!prices.includes(auto)) prices.push(auto);
  prices.sort((a, b) => a - b);
  const rows = prices.map((price) => {
    const r = T.matchdayProjection({ ...base, ticketing: { mode: "manual", price } });
    return { price, crowd: r.attendance, fill: r.fill, takings: r.total, fanMood: r.fanMood };
  });
  const calm = rows.filter((r) => r.fanMood !== "Furious");
  const best = calm.reduce((b, r) => (r.takings > b.takings ? r : b), calm[0]);
  return { rows, best, auto, furiousFrom: rows.find((r) => r.fanMood === "Furious")?.price ?? null, lo: prices[0], hi: prices[prices.length - 1], capacity };
}

for (const [cap, wealth, width] of [[32000, 900000, 340], [8000, 200000, 260], [62000, 3000000, 420]]) {
  const sw = sweepFor(cap, wealth);
  const price = sw.auto;
  const g = CH.priceSweepGeometry(sw, { width, price });
  const tag = `cap ${cap} w${width}`;
  ok(g.width <= width + 0.5 && g.left > 0 && g.right <= width, `${tag}: fits its width (${g.width})`);
  ok(g.crowd.bottom < g.money.top, `${tag}: crowd panel above the takings panel`);
  ok(g.bars.length === sw.rows.length && g.bars.every((b) => b.x >= g.left - 0.1 && b.x + b.w <= g.right + 0.1 && b.y >= g.crowd.top - 0.1 && b.y + b.h <= g.crowd.bottom + 0.1), `${tag}: every bar inside the crowd panel`);
  ok(g.bars.every((b, i) => i === 0 || b.h <= g.bars[i - 1].h + 0.11), `${tag}: crowd never rises with the price`);
  ok(g.capY === g.crowd.top && g.crowdTicks[2].value === g.capacity, `${tag}: capacity line on top, labelled with the capacity`);
  ok(g.moneyTicks.length >= 2 && g.moneyTicks[g.moneyTicks.length - 1].value >= Math.max(...sw.rows.map((r) => r.takings)), `${tag}: money axis covers the takings (${g.moneyTicks.map((t) => CH.compactNumber(t.value)).join(", ")})`);
  ok(g.best && g.best.y >= g.money.top - 0.1 && g.best.y <= g.money.bottom + 0.1, `${tag}: best-price dot on the takings panel`);
  ok(Math.abs(g.you.x - g.xOf(price)) < 0.1 && Math.abs(g.auto.x - g.xOf(sw.auto)) < 0.1, `${tag}: your price and the going rate marked`);
  const xs = g.ticks.map((t) => t.x);
  ok(g.ticks.length >= 3 && g.ticks.some((t) => t.auto) && xs.every((x, i) => i === 0 || x - xs[i - 1] >= 20), `${tag}: price ticks readable (${g.ticks.map((t) => (t.auto ? `[${t.value}]` : t.value)).join(" ")})`);
  ok(!g.furious || (g.furious.x > g.auto.x && g.furious.x <= g.right), `${tag}: furious zone to the right of the going rate`);
}
ok(CH.niceStep(37, 4) === 10 && CH.niceStep(180, 4) === 50 && CH.niceStep(2.4, 2) === 2, "nice steps");
ok(CH.compactNumber(32000) === "32K" && CH.compactNumber(1_250_000) === "1.3M" && CH.compactNumber(0) === "0", "compact numbers");
const empty = CH.priceSweepGeometry({ rows: [], lo: 10, hi: 20, auto: 15, capacity: 0 }, { width: 300, price: 15 });
ok(empty.bars.length === 0 && empty.lineD === "", "empty sweep draws nothing, no crash");

console.log(fails ? `price_sweep_chart: ${fails} failure(s)` : "price_sweep_chart: all passed");
process.exitCode = fails ? 1 : 0;
