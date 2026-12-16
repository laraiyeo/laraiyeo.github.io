// Scouting bands (utils/scouting.js): the width tables by the scout's Eye,
// trips halving them, potential wider, money bands as a share of the value,
// stability per player, the truth always inside, exact for our own players
// and anyone who has been at the club, and every screen using the same band
// (market cards and filters, the player page, the scout report).
const h = require("./h.js");
const SC = h.req("src/utils/scouting.js");
const SM = h.req("src/utils/scoutMissions.js");
const MF = h.req("src/utils/marketFilters.js");

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};
const withScout = (s, eye, extra = {}) =>
  eye == null
    ? { ...s, staff: { ...(s.staff || {}), scout: undefined } }
    : { ...s, staff: { ...(s.staff || {}), scout: { id: "sc", name: "Eye Test", role: "scout", rating: 70, morale: 70, sub: { eye, contacts: 3 }, ...extra } } };
const withNetwork = (s, level) => ({ ...s, facilities: { ...(s.facilities || {}), scoutingNetwork: { ...(s.facilities?.scoutingNetwork || {}), level } } });
const pct = (x) => `±${Math.round(x * 100)}%`;

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  s = withNetwork(s, 1);
  const rows = await h.q("SELECT * FROM players WHERE overall >= 45 LIMIT 3000");
  const market = SM.buildPool(s, rows).filter((p) => String(p.teamId) !== String(s.playerTeam));

  console.log("== width table (Scouting Network Lv 1)");
  console.log("  Eye    OVR  POT  fee    | after a trip: OVR POT fee");
  const expectOvr = { 0: 14, 1: 12, 2: 9, 3: 6, 4: 4, 5: 2 };
  for (const eye of [null, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]) {
    const st = withScout(s, eye);
    const w = SC.baseRatingWidth(st);
    const tw = Math.min(w, SM.knowledgeWidth(eye || 0.5));
    console.log(`  ${eye == null ? "none" : `${eye}★`.padEnd(4)}  ${String(w).padStart(3)}  ${String(SC.potentialWidth(w)).padStart(3)}  ${pct(SC.feePct(w)).padEnd(5)}  |  ${eye == null ? "  (no trips)" : `${String(tw).padStart(3)} ${String(SC.potentialWidth(tw)).padStart(3)} ${pct(SC.feePct(tw))}`}`);
    const key = eye == null ? 0 : eye;
    if (expectOvr[key] != null) ok(w === expectOvr[key], `Eye ${eye ?? "none"}: OVR width ${w} (expected ${expectOvr[key]})`);
  }
  ok(SC.feePct(12) > 0.33 && SC.feePct(12) < 0.37, `1★ fee band ≈ ±35% (${pct(SC.feePct(12))})`);
  ok(SC.feePct(2) > 0.05 && SC.feePct(2) < 0.07, `5★ fee band ≈ ±6% (${pct(SC.feePct(2))})`);
  ok([14, 12, 9, 6, 4, 2].every((w) => SC.potentialWidth(w) > w), "potential always wider than OVR");
  // Trips halve the market band, min 1
  ok([1, 2, 3, 4, 5].every((e) => SM.knowledgeWidth(e) === Math.max(1, Math.round(SC.eyeWidth(e) / 2))), "a trip's read is half the market's");
  ok(SM.knowledgeWidth(5) === 1 && SM.knowledgeWidth(1) === 6, `trip widths 1★ ${SM.knowledgeWidth(1)}, 5★ ${SM.knowledgeWidth(5)}`);
  // Scouting network narrows a little; morale dips a star
  ok(SC.baseRatingWidth(withNetwork(withScout(s, 1), 5)) === 11 && SC.baseRatingWidth(withNetwork(withScout(s, 1), 10)) === 10, "network Lv 5 / 10 take 1 / 2 points off");
  ok(SC.baseRatingWidth(withNetwork(withScout(s, 5), 10)) === 2, "never under 2 without a trip");
  ok(SC.baseRatingWidth(withScout(s, 3, { morale: 30 })) === SC.baseRatingWidth(withScout(s, 2)), "an unsettled scout reads a star worse");
  ok(SC.scoutEye(withScout(s, 1)) === 1 && SM.scoutLevel(withScout(s, 1)).eye === 1, "Scout screen and bands read the same Eye");

  console.log("== the user's case: a 1★ Eye shows ~12-point OVR bands on the market");
  const one = withScout(s, 1);
  const p90 = market.find((p) => p.overall >= 88) || market[0];
  const r90 = SC.ratingRange(p90, one);
  console.log(`  ${p90.name} (true ${p90.overall}): ${r90.label}, potential ${SC.ratingRange(p90, one, "potential").label}, value ${SC.moneyBandLabel(SC.valuationRange(p90, one))}`);
  ok(r90.hi - r90.lo === 12 && r90.lo <= p90.overall && r90.hi >= p90.overall, `12-point band containing the truth (${r90.label})`);

  console.log("== containment, exact width, stability (every market player × every Eye)");
  let bad = 0;
  let badW = 0;
  let unstable = 0;
  let centred = 0;
  let money = 0;
  let total = 0;
  for (const eye of [null, 0.5, 1, 2, 3, 4, 5]) {
    const st = withScout(s, eye);
    const w = SC.baseRatingWidth(st);
    for (const p of market) {
      total++;
      for (const key of ["overall", "potential", "pace", "defending"]) {
        const r = SC.ratingRange(p, st, key);
        const v = Math.round(p[key] || 0);
        if (!(r.lo <= v && v <= r.hi)) bad++;
        const want = key === "potential" ? SC.potentialWidth(w) : w;
        if (r.hi - r.lo !== Math.min(want, 98) || r.lo < 1 || r.hi > 99) badW++;
        const again = SC.ratingRange({ ...p }, st, key);
        if (again.lo !== r.lo || again.hi !== r.hi) unstable++;
        if (key === "overall" && r.mid === v) centred++;
      }
      const vr = SC.valuationRange(p, st);
      if (!(vr.lo <= p.value && p.value <= vr.hi) || Math.abs((vr.hi - vr.lo) / p.value - 2 * SC.feePct(w)) > 0.01) money++;
      const lt = SC.marketLoanTerms(p, st);
      if (!(lt.lo <= lt.fee + 1 && lt.fee <= lt.hi + 1)) money++;
    }
  }
  ok(bad === 0, `truth always inside (${bad} misses)`);
  ok(badW === 0, `band width exactly the table's, inside 1-99 (${badW} off)`);
  ok(unstable === 0, `same band every call (${unstable} re-rolls)`);
  ok(centred < total * 0.25, `midpoint rarely the truth (${centred} of ${total})`);
  ok(money === 0, `value / loan-fee bands contain the figure with the table's spread (${money} off)`);
  // Near the edges the band slides rather than shrinks
  const top = SC.ratingRange({ id: "edge-top", overall: 98 }, one);
  const low = SC.ratingRange({ id: "edge-low", overall: 2 }, one);
  ok(top.hi <= 99 && top.hi - top.lo === 12 && low.lo >= 1 && low.hi - low.lo === 12, `edge bands keep their width (${top.label}, ${low.label})`);

  console.log("== known exactly: own players, players who were at the club");
  const mine = s.teams.find((t) => t.id === s.playerTeam).players[0];
  ok(SC.ratingRange(mine, one).exact && SC.ratingRange(mine, one, "potential").exact && SC.valuationRange(mine, one).exact, "own player exact (OVR, potential, value)");
  ok(SC.ratingRange(mine, one).label === String(mine.overall), "own player label is the plain figure");
  const other = market[5];
  ok(!SC.ratingRange(other, one).exact, "another club's player is a band");
  const viaHistory = { ...other, teamHistory: [{ teamId: s.playerTeam }, { teamId: other.teamId }] };
  ok(SC.ratingRange(viaHistory, one).exact && SC.valuationRange(viaHistory, one).exact, "used to play for us (teamHistory) → exact");
  const sold = { ...one, transferHistory: [{ type: "OUT", playerId: other.id, fromTeamId: s.playerTeam, toTeamId: other.teamId }] };
  ok(SC.ratingRange(other, sold).exact, "sold by us (transferHistory) → exact");
  const loanedBack = { ...one, transferHistory: [{ type: "IN", loan: true, playerId: other.id, fromTeamId: other.teamId }] };
  ok(SC.ratingRange(other, loanedBack).exact, "had him on loan → exact");
  const aiMove = { ...one, transferHistory: [{ type: "AI", playerId: other.id, fromTeamId: "x", toTeamId: "y" }] };
  ok(!SC.ratingRange(other, aiMove).exact, "a move between two other clubs doesn't count");
  ok(SC.ratingRange({ ...other, loanOut: { parentId: s.playerTeam } }, one).exact, "out on loan from us → exact");
  const fresh = await h.career("Premier League", "Tottenham");
  ok(!SC.knownExactly(other, { ...fresh, staff: {} }), "old saves without history are fine");

  console.log("== scouting trips narrow a player's bands for good");
  const scouted = { ...one, scoutKnowledge: { [other.id]: { w: SM.knowledgeWidth(1), at: 1 } } };
  const before = SC.ratingRange(other, one);
  const after = SC.ratingRange(other, scouted);
  const vb = SC.valuationRange(other, one);
  const va = SC.valuationRange(other, scouted);
  console.log(`  OVR ${before.label} → ${after.label}; value ${SC.moneyBandLabel(vb)} → ${SC.moneyBandLabel(va)}`);
  ok(after.hi - after.lo === 6 && before.hi - before.lo === 12, "1★ trip: 12 → 6 points");
  ok(va.hi - va.lo < vb.hi - vb.lo && va.lo <= other.value && va.hi >= other.value, "value band narrows too");
  const better = withScout(s, 5);
  ok(SC.readWidth(other, { ...better, scoutKnowledge: scouted.scoutKnowledge }) === 2, "an old read never widens a better scout's band");

  console.log("== every screen uses the same band");
  // Player page attribute rows use scoutedValue with the Transfers card's keys
  for (const k of ["pace", "shooting", "passing", "defending", "dribbling", "physical"]) {
    const a = SC.scoutedValue(other, one, other[k], k);
    const b = SC.ratingRange(other, one, k);
    ok(a.label === b.label, `${k}: player page = market card (${a.label})`);
  }
  // Scout report rows are built with ratingRange / valuationRange (ScoutScreen.js)
  const src = (f) => require("fs").readFileSync(require("path").join(h.root, f), "utf8");
  ok(/ratingRange\(p, state\)/.test(src("src/screens/ScoutScreen.js")) && /valuationRange\(p, state\)/.test(src("src/screens/ScoutScreen.js")), "scout report uses ratingRange / valuationRange");
  ok(/ratingRange\(player, state\)/.test(src("src/screens/PlayerScreen.js")) && /valuationRange\(player, state\)/.test(src("src/screens/PlayerScreen.js")) && /scoutedValue\(/.test(src("src/screens/PlayerScreen.js")), "player page header, value and attribute rows use the bands");
  ok(/ratingRange\(player, state\)/.test(src("src/screens/TransferScreen.js")) && /marketLoanTerms\(/.test(src("src/screens/TransferScreen.js")), "market cards use the bands");

  console.log("== market filters: overlap with the band");
  const ovrR = [80, null];
  const kept = MF.filterMarketByRanges(market, { ...MF.EMPTY_RANGES, ovr: ovrR }, one, "buy");
  ok(market.filter((p) => p.overall >= 80).every((p) => kept.includes(p)), "nobody whose true OVR fits is filtered out");
  ok(kept.every((p) => SC.ratingRange(p, one).hi >= 80), "everyone kept could be 80+");
  ok(kept.some((p) => p.overall < 80), "bands reaching 80 stay even when the truth is lower (so the filter leaks nothing)");
  const priceR = [null, 5_000_000];
  const cheap = MF.filterMarketByRanges(market, { ...MF.EMPTY_RANGES, price: priceR }, one, "buy");
  ok(market.filter((p) => p.value <= 5_000_000).every((p) => cheap.includes(p)) && cheap.every((p) => SC.valuationRange(p, one).lo <= 5_000_000), "price: overlap with the value band");
  const sorted = SC.sortMarket(market.slice(0, 300), "overall", one);
  const mids = sorted.map((p) => SC.ratingRange(p, one).mid);
  ok(mids.every((v, i) => i === 0 || mids[i - 1] >= v), "OVR sort follows the band midpoints");

  console.log(fails ? `\n${fails} RANGE CHECK(S) FAILED` : "\nALL RANGE CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
