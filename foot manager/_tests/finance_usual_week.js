// "A usual week": the Club Office Money tab (finance.usualWeek) and the
// Finances screen (finance.weeklyFlow) show the same figures, and the
// Finances bar layout (utils/flowBar.js) shades and labels its segments right.
const h = require("./h.js");
const F = h.req("src/utils/finance.js");
const FB = h.req("src/utils/flowBar.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

const same = (state, label) => {
  const flow = F.weeklyFlow(state, F.USUAL_WEEK_SPAN); // FinancesScreen
  const uw = F.usualWeek(state); // ClubOfficeScreen Money tab, mailbox, treasurer
  const sum = (sign) => uw.lines.filter((l) => Math.sign(l.amount) === sign).reduce((s, l) => s + l.amount, 0);
  ok(
    uw.in === flow.in && -uw.out === flow.outTotal && uw.net === flow.net && uw.weeks === Math.max(1, flow.weeks),
    `${label}: office in ${uw.in} / out ${-uw.out} / net ${uw.net} = finances in ${flow.in} / out ${flow.outTotal} / net ${flow.net} (${flow.weeks} wks)`,
  );
  ok(sum(1) === flow.in && -sum(-1) === flow.outTotal, `${label}: office lines add up to the same totals`);
  ok(uw.lines.length === flow.income.length + flow.out.length, `${label}: one office line per stream`);
};

// ── A hand-made ledger full of the things that used to split the two ──
(() => {
  const E = (season, week, type, amount, description = "") => ({ id: `${season}_${week}_${type}_${amount}`, season, week, type, amount, description });
  const finances = [];
  for (let w = 1; w <= 14; w++) {
    finances.push(E(1, w, "income", 1_000_000, "Weekly income"));
    finances.push(E(1, w, "wage", -600_000, "Weekly costs"));
    if (w % 2) finances.push(E(1, w, "matchday", 400_000, "Home gate"));
  }
  // One-offs the old office figure counted but the Finances card leaves out
  finances.push(E(1, 13, "transfer_out", 25_000_000, "Sold a player"));
  finances.push(E(1, 12, "transfer_in", -18_000_000, "Bought a player"));
  finances.push(E(1, 14, "grant", 2_000_000, "Grant awarded"));
  finances.push(E(1, 14, "loan", 5_000_000, "Borrowed"));
  finances.push(E(1, 14, "loan", -50_000, "Loan repayment"));
  finances.push(E(1, 11, "sponsor", 3_000_000, "Kit deal paid up front"));
  const state = { currentSeason: 1, currentWeek: 14, finances, weeklyReport: { income: { lines: [{ label: "TV & Broadcasting", amount: 700 }, { label: "Merchandise", amount: 300 }] }, costs: { lines: [{ label: "Player Wages", amount: 5 }, { label: "Staff Wages", amount: 1 }] } } };
  same(state, "ledger with one-offs");
  // Across a season change (the old office window was absWeek-based, the card's is not)
  same({ ...state, currentSeason: 2, currentWeek: 2, finances: [...finances, E(2, 1, "income", 900_000, "Weekly income"), E(2, 2, "wage", -650_000, "Weekly costs")] }, "across a new season");
  same({ currentSeason: 1, currentWeek: 1, finances: [] }, "empty ledger");
  ok(F.usualWeek({ finances: [] }).lines.length === 0 && F.usualWeek({ finances: [] }).net === 0, "empty: no lines, nothing net");
})();

// ── Bar layout: shades and labels ──
(() => {
  const ramp = FB.shadeRamp(5, "#BBF7D0", "#14532D");
  const lum = ramp.map((s) => FB.luminance(s.bg));
  ok(ramp.length === 5 && lum.every((l, i) => i === 0 || l < lum[i - 1]), `green runs lighter → darker (${ramp.map((s) => s.bg).join(" ")})`);
  const red = FB.shadeRamp(4, "#FECDD3", "#881337");
  ok(red.every((s, i) => i === 0 || FB.luminance(s.bg) < FB.luminance(red[i - 1].bg)), "red runs lighter → darker");
  ok(ramp[0].ink !== ramp[4].ink, "ink flips from dark to light as the shade darkens");
  ok(FB.shadeRamp(0, "#000000", "#FFFFFF").length === 0 && FB.shadeRamp(1, "#BBF7D0", "#14532D").length === 1, "0 and 1 segments");

  const items = [
    { key: "tv", label: "TV Money", amount: 3_400_000 },
    { key: "matchday", label: "Matchday", amount: 900_000 },
    { key: "merch", label: "Merchandise", amount: 120_000 },
  ];
  const variants = (s) => [`$${s.amount.toLocaleString("en-US")} ${s.label}`, `$${Math.round(s.amount / 1e5) / 10}M ${s.label}`];
  const lay = FB.layoutSegments(items, { scale: 4_420_000, barWidth: 320, variants });
  ok(lay[0].text && !lay[0].below, `the big segment is labelled inside ("${lay[0].text}")`);
  ok(lay[2].below && lay[2].text === null, "a sliver's label goes under the bar");
  ok(lay.every((s) => !s.text || FB.estimateTextWidth(s.text) <= s.px - 14), "every inside label fits whole (no ellipsis)");
  ok(lay.every((s) => s.below === !s.text), "each label is either inside or below, never both");
  const narrow = FB.layoutSegments(items, { scale: 4_420_000, barWidth: 120, variants });
  ok(narrow.filter((s) => s.below).length >= lay.filter((s) => s.below).length, "narrower bar sends more labels below");
  ok(FB.estimateTextWidth("$3,400,000 TV Money") > FB.estimateTextWidth("$3.4M TV Money"), "short figure is narrower");
})();

// ── In always full width; Out shorter when it fits, full width (shortfall written) when it does not ──
(() => {
  const under = FB.flowScales(4_000_000, 3_000_000);
  ok(under.inFrac === 1 && under.inScale === 4_000_000, "out < in: the In bar spans the full width");
  ok(Math.abs(under.outFrac - 0.75) < 1e-9 && Math.abs(under.leftFrac - 0.25) < 1e-9 && under.leftOver === 1_000_000 && under.short === 0, "out < in: Out is 3/4 of the row, 1/4 left over");
  const over = FB.flowScales(3_000_000, 4_200_000);
  ok(over.inFrac === 1 && over.inScale === 3_000_000, "out > in: the In bar still spans the full width");
  ok(over.outFrac === 1 && over.outScale === 4_200_000 && over.leftFrac === 0, "out > in: the Out bar spans the full width too");
  ok(over.short === 1_200_000 && over.leftOver === -1_200_000, "out > in: the shortfall is reported");
  const even = FB.flowScales(2_000_000, 2_000_000);
  ok(even.inFrac === 1 && even.outFrac === 1 && even.short === 0 && even.leftFrac === 0, "out = in: both full, nothing left over or short");
  const none = FB.flowScales(0, 500_000);
  ok(none.inFrac === 0 && none.outFrac === 1 && none.short === 500_000, "no income: Out full width, all of it short");
  // Segments laid on those scales fill their bar exactly
  const inSegs = FB.layoutSegments([{ amount: 2_000_000 }, { amount: 1_000_000 }], { scale: over.inScale, barWidth: 300, variants: () => [] });
  const outSegs = FB.layoutSegments([{ amount: 4_000_000 }, { amount: 200_000 }], { scale: over.outScale, barWidth: 300, variants: () => [] });
  const sumPx = (l) => l.reduce((t, x) => t + x.px, 0);
  ok(Math.abs(sumPx(inSegs) - 300) < 1e-6 && Math.abs(sumPx(outSegs) - 300) < 1e-6, "out > in: both bars' segments add up to the full width");
  // The Finances card: no costs toggle, no white divider over the red
  const src = require("fs").readFileSync(require("path").join(__dirname, "../src/screens/FinancesScreen.js"), "utf8");
  ok(!/showCosts|Hide costs/.test(src), "Finances: the show/hide costs dropdown is gone (breakdown always listed)");
  ok(!/flowShort/.test(src), "Finances: no white line marking where income ends on the Out bar");
  ok(/flowScales\(flow\.in, flow\.outTotal\)/.test(src), "Finances: the card lays its bars out with flowScales");
})();

// ── A real career ──
(async () => {
  let s = await h.career();
  for (let i = 0; i < 5; i++) s = h.playWeek(s).s;
  same(s, "real career after 5 weeks");
  console.log(fails ? `finance_usual_week: ${fails} failure(s)` : "finance_usual_week: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((e) => {
  console.log("FAIL crashed", e.stack);
  process.exitCode = 1;
});
