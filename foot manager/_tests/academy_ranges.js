// Academy potential bands (utils/academyInsights.js): potential and pro
// potential are ranges whose width depends on the Head of Youth's stars,
// stable per kid, always containing the truth; stars, tiers and the
// potential sort come from the band midpoints; legacy callers (no Head of
// Youth level passed) still get the exact figures.
const h = require("./h.js");
const A = h.req("src/utils/academy.js");
const I = h.req("src/utils/academyInsights.js");

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};

(async () => {
  console.log("== width table by Head of Youth stars");
  console.log("  HoY    potential  pro potential");
  for (const st of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]) {
    const w = I.academyWidths(st);
    console.log(`  ${st ? `${st}★`.padEnd(5) : "none "}  ${String(w.potential).padStart(5)}  ${String(w.pro).padStart(9)}`);
  }
  const table = { 0: [16, 20], 1: [14, 18], 2: [11, 14], 3: [8, 10], 4: [5, 7], 5: [2, 3] };
  Object.entries(table).forEach(([st, [pw, rw]]) => {
    const w = I.academyWidths(Number(st));
    ok(w.potential === pw && w.pro === rw, `${st}★: ${w.potential}/${w.pro} (expected ${pw}/${rw})`);
  });
  ok([0, 1, 2, 3, 4].every((st) => I.academyWidths(st).potential > I.academyWidths(st + 1).potential), "a better Head of Youth, a narrower band");
  ok(I.academyWidths(undefined).potential === 0, "no level passed → exact (legacy callers)");

  console.log("== Head of Youth level from the state");
  ok(I.youthEyeStars({ staff: {} }) === 0, "no Head of Youth → 0 (widest)");
  ok(I.youthEyeStars({ staff: { youthCoach: { rating: 95 } } }) === 5 && I.youthEyeStars({ staff: { youthCoach: { rating: 50 } } }) <= 1, "stars from the rating");

  console.log("== bands: containment, width, stability");
  const kids = [];
  for (let i = 0; i < 20; i++) kids.push(...A.generateAcademyPlayers(30, 1 + (i % 10)));
  let miss = 0;
  let wrongW = 0;
  let reroll = 0;
  let centred = 0;
  let n = 0;
  for (const st of [0, 1, 2, 3, 4, 5]) {
    const w = I.academyWidths(st);
    for (const p of kids) {
      n++;
      const pot = I.academyPotentialRange(p, st);
      const pro = I.proPotentialRange(p, st);
      if (!(pot.lo <= p.academyPotential && p.academyPotential <= pot.hi)) miss++;
      if (!(pro.lo <= p.proPotential && p.proPotential <= pro.hi)) miss++;
      if (pot.hi - pot.lo !== w.potential || pro.hi - pro.lo !== w.pro) wrongW++;
      const again = I.academyPotentialRange({ ...p }, st);
      const again2 = I.proPotentialRange(JSON.parse(JSON.stringify(p)), st);
      if (again.label !== pot.label || again2.label !== pro.label) reroll++;
      if (pot.mid === p.academyPotential) centred++;
    }
  }
  ok(miss === 0, `truth always inside (${miss} misses)`);
  ok(wrongW === 0, `widths match the table (${wrongW} off)`);
  ok(reroll === 0, `stable per kid (${reroll} re-rolls)`);
  ok(centred < n * 0.3, `midpoint isn't the truth (${centred} of ${n})`);
  const kid = kids[0];
  console.log(`  e.g. ${kid.name}: potential ${kid.academyPotential} / pro ${kid.proPotential} → none ${I.academyPotentialRange(kid, 0).label} / ${I.proPotentialRange(kid, 0).label}, 3★ ${I.academyPotentialRange(kid, 3).label} / ${I.proPotentialRange(kid, 3).label}, 5★ ${I.academyPotentialRange(kid, 5).label} / ${I.proPotentialRange(kid, 5).label}`);
  ok(I.proPotentialRange({ id: "x", academyPotential: 60 }, 3) === null, "no pro potential → no band");
  const noPro = I.ceilingRange({ id: "y", academyPotential: 60 }, 3);
  ok(noPro.lo <= 67 && noPro.hi >= 67, "ceiling without pro potential: academy band + 7");

  console.log("== stars, tiers and sorting from the band");
  ok(I.potentialStars({ proPotential: 90 }) === 5 && I.potentialStars({ proPotential: 70 }) === 2.5, "legacy: exact stars");
  const p = { id: "star-kid", proPotential: 80, academyPotential: 72 };
  const mid = I.ceilingRange(p, 1).mid;
  ok(I.potentialStars(p, 1) === Math.max(0.5, Math.min(5, Math.round(((mid - 50) / 40) * 10) / 2)), `stars from the midpoint (${mid} → ${I.potentialStars(p, 1)}★)`);
  ok(I.prospectTier(p, 5).key === I.prospectTier({ proPotential: Math.round(I.ceilingRange(p, 5).mid) }).key, "tier from the band");
  const group = kids.slice(0, 40);
  const sorted = I.sortProspects(group, { sort: "potential", hoy: 1 });
  const mids = sorted.map((k) => I.ceilingRange(k, 1).mid);
  ok(mids.every((v, i) => i === 0 || mids[i - 1] >= v), "potential sort follows the band midpoints");
  const asc = I.sortProspects(group, { sort: "potential", hoy: 1, dir: "asc" }).map((k) => I.ceilingRange(k, 1).mid);
  ok(asc.every((v, i) => i === 0 || asc[i - 1] <= v), "and flips");
  const legacy = I.sortProspects(group, { sort: "potential" }).map((k) => I.ceilingOf(k));
  ok(legacy.every((v, i) => i === 0 || legacy[i - 1] >= v), "no level: exact order as before");

  console.log("== a real career");
  const s = await h.career();
  const team = s.teams.find((t) => t.id === s.playerTeam);
  const hoy = I.youthEyeStars(s);
  const kidsNow = team.academyPlayers || [];
  ok(kidsNow.length > 0, `academy has kids (${kidsNow.length})`);
  ok(kidsNow.every((k) => { const r = I.academyPotentialRange(k, hoy); return r.lo <= k.academyPotential && r.hi >= k.academyPotential && r.hi - r.lo === I.academyWidths(hoy).potential; }), `bands for the club's Head of Youth (${hoy}★, ${I.academyWidths(hoy).potential} points)`);
  const better = { ...s, staff: { ...(s.staff || {}), youthCoach: { name: "Top Coach", rating: 95 } } };
  const k0 = kidsNow[0];
  ok(I.academyPotentialRange(k0, I.youthEyeStars(better)).hi - I.academyPotentialRange(k0, I.youthEyeStars(better)).lo < I.academyPotentialRange(k0, I.youthEyeStars({ staff: {} })).hi - I.academyPotentialRange(k0, I.youthEyeStars({ staff: {} })).lo, "a 5★ Head of Youth reads closer than none");
  // The screen uses the bands (cards, detail, stars, sort)
  const src = require("fs").readFileSync(require("path").join(h.root, "src/screens/AcademyScreen.js"), "utf8");
  ok(/academyPotentialRange\(p, hoy\)/.test(src) && /proPotentialRange\(p, hoyStars\)/.test(src) && /potentialStars\(p, hoy\)/.test(src) && /hoy: hoyStars/.test(src), "Academy screen shows bands, stars and sort from them");
  ok(!/\{p\.academyPotential\}|\{p\.proPotential\}|\{watch\.academyPotential\}/.test(src), "no exact potential printed on the Academy screen");

  console.log(fails ? `\n${fails} ACADEMY RANGE CHECK(S) FAILED` : "\nALL ACADEMY RANGE CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
