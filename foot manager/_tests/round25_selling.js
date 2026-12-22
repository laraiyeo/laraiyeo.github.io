// Round 25 — selling (Team Management, Sell & Loan):
//  • Sale listings work like loan listings: asking price, a sell-on clause,
//    where the buyer plays, weeks on the market; offers from any league and
//    country every week, open until the listing closes; listing hurts his
//    morale (a little more every week), coming off the list gives some back.
//  • A sale to a world club takes him off the career's books and into the
//    world's moves; a sell-on clause pays when the buyer sells him on.
//  • A loan club may ask to keep a player when his loan ends: one offer.
//  • New arrivals are stamped and highlighted for two weeks.
//  • Players out on loan open their player screen from Sell & Loan.
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const S = h.req("src/utils/sales.js");
const L = h.req("src/utils/loans.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");
const me = (s) => s.teams.find((t) => t.id === s.playerTeam);
const mine = (s, id) => me(s).players.find((p) => String(p.id) === String(id));
const M = (n) => `${(n / 1e6).toFixed(2)}M`;
const week = (s) => S.salesWeek({ ...s, currentWeek: s.currentWeek + 1 });

(async () => {
  let base = await h.worldCareer("ENG1", "Tottenham", false);
  base = h.playWeek(base, { keepJob: true }).s;
  const squad = [...me(base).players].filter((p) => p.position !== "GK" && !p.isLoan).sort((a, b) => b.overall - a.overall);
  const star = squad[3];
  const kid = [...squad].filter((p) => p.age <= 22).sort((a, b) => a.age - b.age)[0] || squad[10];

  console.log("== listing for sale: terms, offers every week from anywhere, morale");
  {
    const worth = S.saleWorth(star);
    ok(worth >= (star.value || 0), `worth = at least his value (${star.name}: ${M(worth)} vs ${M(star.value || 0)})`);
    const before = mine(base, star.id).morale ?? 75;
    let s = gs.gameReducer(base, { type: S.saleActions.LIST_FOR_SALE, payload: { playerId: star.id, terms: { price: worth, sellOn: 0, where: "any", weeks: 3 } } });
    const l = S.saleListing(s, star.id);
    ok(l && l.kind === "list" && l.terms.price === Math.round(worth) && l.terms.weeks === 3, "listed with his terms");
    ok((mine(s, star.id).morale ?? 75) === Math.max(5, before - S.SALE_LISTED_MORALE), `listing knocks his morale (${before} → ${mine(s, star.id).morale})`);
    ok(!S.canListForSale(s, mine(s, star.id)).ok, "can't be listed twice");
    s = week(s);
    const m1 = mine(s, star.id).morale;
    ok(m1 === Math.max(5, before - S.SALE_LISTED_MORALE - S.SALE_WEEKLY_MORALE), `…and a little more every week on the list (${m1})`);
    s = week(s);
    s = week(s);
    const offers = S.saleListing(s, star.id)?.offers || [];
    ok(offers.length >= 2, `offers came in every week (${offers.length}: ${offers.map((o) => `${o.teamName} ${M(o.amount)}`).join(", ")})`);
    ok(offers.every((o) => o.amount <= l.terms.price && o.amount >= l.terms.price * 0.6), "…at or under the asking price, none absurdly low");
    const leagues = new Set(offers.map((o) => o.leagueKey || "home"));
    ok(leagues.size >= 2, `…from different leagues (${[...leagues].join(", ")})`);
    ok(offers.some((o) => o.abroad), "…clubs of the world's other leagues bid too");
    ok(offers.every((o) => o.status === "pending"), "offers stay on the table until the listing closes");
    ok((s.mailbox || []).some((m) => m.data?.kind === "saleOffer"), "offers arrive by mail");
    // Week 4: the listing closes, offers lapse, he gets some morale back
    const mBefore = mine(s, star.id).morale;
    s = week(s);
    ok(!S.saleListing(s, star.id), "after its last week the listing closes");
    ok(mine(s, star.id).morale === Math.min(100, mBefore + S.SALE_DELIST_MORALE), `…and he gets some morale back (${mBefore} → ${mine(s, star.id).morale})`);
    ok((s.saleListings.find((x) => String(x.playerId) === String(star.id))?.offers || []).every((o) => o.status === "lapsed"), "…unanswered offers lapse");

    // A player who asked to leave doesn't mind being listed
    const req = { ...base, dynamics: { ...(base.dynamics || {}), requests: [star.id] } };
    const r = gs.gameReducer(req, { type: S.saleActions.LIST_FOR_SALE, payload: { playerId: star.id, terms: { price: worth } } });
    ok((mine(r, star.id).morale ?? 75) >= (mine(req, star.id).morale ?? 75), "a player who asked to leave is pleased to be listed");

    // Withdrawn: some morale back
    let w = gs.gameReducer(base, { type: S.saleActions.LIST_FOR_SALE, payload: { playerId: star.id, terms: { price: worth } } });
    const mw = mine(w, star.id).morale;
    w = gs.gameReducer(w, { type: S.saleActions.CANCEL_SALE_LISTING, payload: { playerId: star.id } });
    ok(!S.saleListing(w, star.id) && mine(w, star.id).morale === mw + S.SALE_DELIST_MORALE, "taken off the list: some of it back");

    // Asking far too much: few or no clubs
    const greedy = S.saleTermsOutlook(base, star, { price: worth * 3 });
    const fair = S.saleTermsOutlook(base, star, { price: worth });
    ok(fair.clubs > 0 && greedy.odds !== "good" && fair.odds !== "none", `the outlook: fair price ${fair.odds} (${fair.clubs} clubs), 3× ${greedy.odds}`);
    // Where: my league only → no world clubs; abroad → no league clubs
    const lg = S.saleSuitors(base, star, "league");
    const ab = S.saleSuitors(base, star, "abroad");
    ok(lg.length && lg.every((x) => !x.abroad), `"my league": league clubs only (${lg.length})`);
    ok(ab.length && ab.every((x) => x.abroad && x.league.country && x.league.country !== "England"), `"abroad": clubs of other countries only (${ab.length})`);
  }

  console.log("== a sell-on clause: lower bids, paid when he's sold on");
  {
    const x = S.saleSuitors(base, star, "any")[0];
    const rng = () => 0.99;
    const plain = S.makeSaleOffer(base, star, { ...x, maxPay: 1e12 }, { price: S.saleWorth(star) * 1.3, sellOn: 0 }, rng);
    const clause = S.makeSaleOffer(base, star, { ...x, maxPay: 1e12 }, { price: S.saleWorth(star) * 1.3, sellOn: 0.25 }, rng);
    ok(plain && clause && clause.amount < plain.amount, `a 25% clause lowers the bid (${M(clause?.amount || 0)} vs ${M(plain?.amount || 0)})`);

    // Sold to a world club with a 20% clause
    const wx = S.saleSuitors(base, kid, "abroad")[0];
    const offer = S.makeSaleOffer(base, kid, { ...wx, maxPay: 1e12 }, { price: S.saleWorth(kid), sellOn: 0.2 }, () => 0.99);
    let s = gs.gameReducer(base, { type: S.saleActions.LIST_FOR_SALE, payload: { playerId: kid.id, terms: { price: S.saleWorth(kid), sellOn: 0.2 } } });
    s = { ...s, saleListings: s.saleListings.map((l, i) => (i === 0 ? { ...l, offers: [offer] } : l)) };
    const budget0 = me(s).budget;
    s = gs.gameReducer(s, { type: S.saleActions.RESPOND_SALE_OFFER, payload: { playerId: kid.id, offerId: offer.id, accept: true } });
    ok(!mine(s, kid.id), `${kid.name} sold abroad to ${offer.teamName}: off the squad`);
    ok(!s.teams.some((t) => t.players.some((p) => String(p.id) === String(kid.id))), "…and off every career squad (he's the world's now)");
    ok(me(s).budget === budget0 + offer.amount, `…the fee is paid (${M(offer.amount)})`);
    ok((s.world.moves || []).some((m) => String(m.id) === String(kid.id) && String(m.to) === String(offer.teamId) && String(m.from) === String(s.playerTeam)), "…he joins that club in the world's moves");
    ok((s.transferHistory || []).some((t) => t.type === "OUT" && String(t.playerId) === String(kid.id) && String(t.toTeamId) === String(offer.teamId)), "…in the transfer history");
    const c = (s.sellOnClauses || []).find((x) => String(x.playerId) === String(kid.id));
    ok(c && c.pct === 0.2 && c.abroad && c.status === "open", "…a 20% sell-on clause is on file");
    ok(S.saleListing(s, kid.id) == null && s.saleListings[0].status === "sold", "…the listing is closed as sold");

    // The world market sells him on: the clause pays
    const later = { ...s, currentSeason: s.currentSeason + 1, currentWeek: 3, world: { ...s.world, moves: [...s.world.moves, { id: String(kid.id), from: String(offer.teamId), to: "999999", s: s.currentSeason + 1, w: 2, fee: 10_000_000 }] } };
    const b1 = me(later).budget;
    const paid = S.sellOnWeek(later);
    ok(me(paid).budget === b1 + 2_000_000, `world move on for $10M: 20% comes back (${M(me(paid).budget - b1)})`);
    ok(paid.sellOnClauses.find((x) => String(x.playerId) === String(kid.id)).status === "paid" && (paid.mailbox || []).some((m) => m.data?.kind === "sellOn"), "…clause marked paid, with a mail");
    ok(S.sellOnWeek(paid) === paid, "…and never paid twice");

    // No world move: a club abroad sells him on in a later window (simulated, seeded)
    let sim = { ...s, currentSeason: s.currentSeason + 1 };
    let hit = null;
    for (let season = sim.currentSeason; season < sim.currentSeason + 5 && !hit; season++)
      for (let w = 1; w <= 46 && !hit; w++) {
        const t = S.sellOnWeek({ ...sim, currentSeason: season, currentWeek: w });
        const cl = t.sellOnClauses.find((x) => String(x.playerId) === String(kid.id));
        if (cl.status === "paid") hit = { t, cl };
      }
    ok(hit && hit.cl.paid > 0 && hit.cl.soldOnTo, hit ? `simulated sale on: ${hit.cl.soldOnTo} paid ${M(hit.cl.soldOnFee)}, your cut ${M(hit.cl.paid)}` : "simulated sale on within 5 seasons");
    ok(hit && hit.t.world.moves.some((m) => String(m.id) === String(kid.id) && String(m.from) === String(offer.teamId)), "…and the world has him at his new club");
    ok(hit && !hit.t.teams.some((x) => String(x.id) === String(hit.cl.soldOnTo)) && !(hit.t.world.leagues[hit.t.world.userLeague]?.teams || []).map(String).includes(String(hit.t.world.moves[hit.t.world.moves.length - 1].to)), "…a club outside the career's league");

    // A league buyer: the AI's transfer on pays; buying him back voids it
    const lx = S.saleSuitors(base, star, "league")[0];
    const lo = S.makeSaleOffer(base, star, { ...lx, maxPay: 1e12 }, { price: S.saleWorth(star), sellOn: 0.15 }, () => 0.99);
    let t = gs.gameReducer(base, { type: S.saleActions.LIST_FOR_SALE, payload: { playerId: star.id, terms: { price: S.saleWorth(star), sellOn: 0.15 } } });
    t = { ...t, saleListings: t.saleListings.map((l, i) => (i === 0 ? { ...l, offers: [lo] } : l)) };
    t = gs.gameReducer(t, { type: S.saleActions.RESPOND_SALE_OFFER, payload: { playerId: star.id, offerId: lo.id, accept: true } });
    const buyer = t.teams.find((x) => x.id === lx.team.id);
    ok(buyer.players.some((p) => String(p.id) === String(star.id)), `sold to ${buyer.name} (league): he's in their squad`);
    const onward = { ...t, currentWeek: t.currentWeek + 3, transferHistory: [...t.transferHistory, { type: "AI", playerId: star.id, playerName: star.name, fromTeamId: buyer.id, fromTeam: buyer.name, toTeamId: "x9", toTeam: "Some Club", amount: 20_000_000, season: t.currentSeason, week: t.currentWeek + 2 }] };
    const b2 = me(onward).budget;
    ok(me(S.sellOnWeek(onward)).budget === b2 + 3_000_000, "the league club sells him on for $20M: 15% comes back");
    const back = { ...t, teams: t.teams.map((x) => (x.id === t.playerTeam ? { ...x, players: [...x.players, { ...star, teamId: t.playerTeam }] } : x.id === buyer.id ? { ...x, players: x.players.filter((p) => String(p.id) !== String(star.id)) } : x)) };
    ok(S.sellOnWeek(back).sellOnClauses.find((x) => String(x.playerId) === String(star.id)).status === "void", "bought back: the clause is void");
  }

  console.log("== the loan club asks to keep him: one offer");
  {
    // (clubs that can afford him: a loan club short of money doesn't ask)
    const rich = { ...base, teams: base.teams.map((t) => (t.id === base.playerTeam ? t : { ...t, budget: 5e8 })) };
    const poor = S.loanClubApproaches({ ...base, teams: base.teams.map((t) => (t.id === base.playerTeam ? t : { ...t, budget: 0 })) }, [{ player: mine(base, kid.id), team: L.loanSuitors(base, mine(base, kid.id), { minFit: -8 })[0].team }], () => 0);
    ok(!S.saleListing(poor, kid.id), "a loan club that can't afford him doesn't ask");
    base = rich;
    const p = mine(base, kid.id);
    const lx = L.loanSuitors(base, p, { minFit: -8 })[0];
    const ap = S.loanClubApproaches(base, [{ player: p, team: lx.team }], () => 0);
    const l = S.saleListing(ap, p.id);
    ok(l && l.kind === "approach" && l.offers.length === 1 && l.weeks === S.APPROACH_WEEKS, `${lx.team.name} make one offer (${M(l?.offers?.[0]?.amount || 0)}), open ${S.APPROACH_WEEKS} weeks`);
    ok((mine(ap, p.id).morale ?? 75) === (p.morale ?? 75), "…no morale hit (he wasn't listed)");
    ok((ap.mailbox || [])[0]?.data?.approach, "…by mail");
    const dec = gs.gameReducer(ap, { type: S.saleActions.RESPOND_SALE_OFFER, payload: { playerId: p.id, offerId: l.offers[0].id, accept: false } });
    ok(!S.saleListing(dec, p.id), "declined: it's over (no second offer)");
    let lapse = ap;
    for (let i = 0; i <= S.APPROACH_WEEKS; i++) lapse = week(lapse);
    ok(!S.saleListing(lapse, p.id) && mine(lapse, p.id), "unanswered: it lapses after two weeks, he stays");
    const acc = gs.gameReducer(ap, { type: S.saleActions.RESPOND_SALE_OFFER, payload: { playerId: p.id, offerId: l.offers[0].id, accept: true } });
    ok(!mine(acc, p.id) && acc.teams.find((t) => t.id === lx.team.id).players.some((x) => String(x.id) === String(p.id)), "accepted: he joins them");
    // Listing him while the approach is open keeps their offer on the table
    const both = gs.gameReducer(ap, { type: S.saleActions.LIST_FOR_SALE, payload: { playerId: p.id, terms: { price: S.saleWorth(p) } } });
    ok(S.saleListing(both, p.id)?.kind === "list" && S.pendingSaleOffers(S.saleListing(both, p.id)).length === 1, "listing him for sale keeps their offer");

    // Wired into the end of a loan out (loans.endLoansOut)
    let s = gs.gameReducer(base, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: kid.id, terms: { where: { scope: "league" }, length: "season", weeks: 3 } } });
    for (let i = 0; i < 3 && !(L.loanListing(s, kid.id)?.offers || []).length; i++) s = L.loansOutWeek({ ...s, currentWeek: s.currentWeek + 1 });
    const lo = L.loanListing(s, kid.id)?.offers?.[0];
    ok(!!lo, "a loan offer to accept");
    if (lo) {
      s = gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: kid.id, offerId: lo.id, accept: true } });
      const rnd = Math.random;
      Math.random = () => 0.01;
      let e;
      try {
        e = L.endLoansOut(s, { seasonEnd: true });
      } finally {
        Math.random = rnd;
      }
      ok(mine(e, kid.id) && S.saleListing(e, kid.id)?.kind === "approach", `back from loan at ${lo.teamName}: they ask to keep him`);
      ok(!mine(e, kid.id).joined, "…and a player back from loan isn't a new arrival");
    }
  }

  console.log("== new arrivals: stamped, highlighted for two weeks");
  {
    const other = base.teams.find((t) => t.id !== base.playerTeam && !t.guest);
    const target = [...other.players].sort((a, b) => b.overall - a.overall)[5];
    let s = gs.gameReducer(base, { type: L.loanActions.LOAN_IN_PLAYER, payload: { player: target, fee: 0, wageShare: 1, length: "season" } });
    const p = mine(s, target.id);
    ok(p && p.joined && p.joined.s === s.currentSeason && p.joined.w === s.currentWeek, `${target.name} joins: stamped (S${p?.joined?.s} W${p?.joined?.w})`);
    ok(S.isNewArrival(s, p), "…NEW now");
    ok(S.isNewArrival({ ...s, currentWeek: s.currentWeek + 1 }, p), "…still NEW next week");
    ok(!S.isNewArrival({ ...s, currentWeek: s.currentWeek + 2 }, p), "…not after two weeks");
    ok(!me(base).players.some((x) => S.isNewArrival(base, x)), "the squad he started with isn't new");
    // Over the summer: signed in the last week still counts in week 1
    const len = h.req("src/utils/weekFlow.js").getSeasonLength(s);
    ok(S.isNewArrival({ ...s, currentSeason: s.currentSeason + 1, currentWeek: 1 }, { ...p, joined: { s: s.currentSeason, w: len } }), "signed in the last week of the season: still new in week 1");
    // Old saves: no stamp, the transfer history says when he came
    const { joined, ...bare } = p;
    ok(S.weeksSinceJoined(s, bare) === 0, "no stamp (an old save): his move into the club");
  }

  console.log("== Team Management");
  {
    const tm = src("src/screens/TeamManagementScreen.js");
    ok(/function SaleTermsForm/.test(tm) && /testID="sale-terms"/.test(tm) && /sale-term-sellon/.test(tm) && /sale-term-where/.test(tm) && /sale-term-weeks-up/.test(tm) && /testID="sale-price"/.test(tm), "the sale terms form: price, sell-on, where, weeks");
    ok(/saleActions\.RESPOND_SALE_OFFER/.test(tm) && /sale-offer-accept-/.test(tm) && /testID="sale-offers-scroll"/.test(tm), "offers to accept or reject, in a scrolling list");
    ok(!/generateBuyerOffers|Find Buyers/.test(tm), "no more instant buyers on the spot");
    ok(/navigation\.navigate\("PlayerDetail", \{ player: p, team \}\)/.test(tm) && /testID=\{`out-loan-\$\{p\.id\}`\}/.test(tm), "players out on loan open their player screen");
    ok(/isNewArrival\(state, player\)/.test(tm) && /styles\.playerRowNew/.test(tm) && />NEW</.test(tm), "new arrivals are highlighted");
    const cards = tm.match(/<Pressable style=\{StyleSheet\.absoluteFill\} onPress=\{\(\) => set\w+\(null\)\} \/>\s*<View style=\{\[styles\.modalContainer, styles\.modalSheet\]\}>\{(\w+)\}<\/View>/g) || [];
    ok(cards.length === 3, `the pop-ups still scroll (${cards.length})`);
    const g = src("src/utils/gameState.js");
    ok(/if \(isSaleAction\(action\.type\)\) return saleReducer\(state, action\);/.test(g) && /s = salesWeek\(s\);/.test(g) && /s = noteJoiners\(prev, s, action\);/.test(g), "wired into the reducer, the week and the after-action hooks");
  }

  console.log("== through the reducer: a listed player gets bids as the weeks go by");
  {
    let s = gs.gameReducer(base, { type: S.saleActions.LIST_FOR_SALE, payload: { playerId: star.id, terms: { price: S.saleWorth(star), weeks: 4 } } });
    for (let i = 0; i < 3; i++) s = h.playWeek(s, { keepJob: true }).s;
    const l = S.saleListing(s, star.id);
    ok(l && (l.offers || []).length > 0 && l.ticks === 3, `3 weeks on: ${(l?.offers || []).length} bids, ${l ? l.weeks - l.ticks : "-"} week(s) left`);
  }

  console.log(fails ? `\n${fails} check(s) FAILED` : "\nall round 25 selling checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
