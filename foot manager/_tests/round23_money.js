// Round 23 — money:
//  • a balance below zero shows in red wherever the club's funds are shown;
//  • in the red after every season payout: quick sales until clear, or a new
//    club with lower starting board confidence;
//  • clubhouse events are free: they hold helpers for the 8-week calendar,
//    and the pool grows with the clubhouse;
//  • club-event pop-ups and mail replies that cost money are shut while the
//    club can't pay (a free answer always stays open);
//  • cutting a win bonus the squad got used to costs a little effort for a
//    few games, wearing off;
//  • top flights pay half their merit money by the final place, PL-style.
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const MO = h.req("src/utils/money.js");
const I = h.req("src/utils/insolvency.js");
const EV = h.req("src/utils/events.js");
const RE = h.req("src/utils/randomEvents.js");
const LT = h.req("src/utils/letters.js");
const B = h.req("src/utils/budgets.js");
const CS = h.req("src/utils/clubSystems.js");
const CF = h.req("src/utils/clubForecasts.js");
const W = h.req("src/utils/weekFlow.js");
const JS = h.req("src/utils/jobSecurity.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const R = (s, a) => gs.gameReducer(s, a);
const me = (s) => s.teams.find((t) => t.id === s.playerTeam);
const withBudget = (s, b) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: b } : t)) });
const src = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
const M = (n) => `${(n / 1e6).toFixed(2)}M`;

(async () => {
  const base = await h.worldCareer("ENG1", "Brentford", true);

  console.log("== red when overdrawn, everywhere the balance shows");
  ok(MO.fundsColor(-1, "#0f0") === MO.NEGATIVE_FUNDS && MO.fundsColor(5, "#0f0") === "#0f0" && MO.fundsStyle(-10).color === MO.NEGATIVE_FUNDS && MO.fundsStyle(0) === null, "fundsColor / fundsStyle: red below zero only");
  const shows = {
    "src/screens/ClubScreen.js": /fundsStyle\(team\?\.budget\)/,
    "src/screens/FacilitiesScreen.js": /fundsStyle\(playerTeam\?\.budget\)/,
    "src/screens/FriendliesScreen.js": /fundsStyle\(me\?\.budget\)/,
    "src/screens/MailboxScreen.js": /fundsStyle\(team\?\.budget\)/,
    "src/screens/PortalScreen.js": /fundsStyle\(team\.budget\)/,
    "src/screens/SeasonOverviewScreen.js": /fundsColor\(team\.budget\)/,
    "src/screens/SettingsScreen.js": /fundsColor\(playerTeam\?\.budget\)/,
    "src/screens/StadiumScreen.js": /fundsStyle\(budget\)/,
    "src/screens/StaffScreen.js": /fundsColor\(playerTeam\?\.budget/,
    "src/screens/ScoutScreen.js": /fundsStyle\(budget\)/,
    "src/screens/ClubOfficeScreen.js": /fundsStyle\(budget\)/,
    "src/screens/ClubLookScreen.js": /fundsStyle\(team\.budget\)/,
    "src/screens/TransferScreen.js": /fundsStyle\(currentTeam\.budget\)/,
    "src/screens/FinancesScreen.js": /fundsStyle\(item\.balance\)[\s\S]*fundsStyle\(playerTeam\.budget\)[\s\S]*fundsColor\(budget/,
    "src/screens/ClubhouseScreen.js": /fundsColor\(team\.budget\)/,
    "src/components/InsolvencyModal.js": /fundsStyle\(balance\)/,
  };
  const missing = Object.entries(shows).filter(([f, re]) => !re.test(src(f))).map(([f]) => path.basename(f));
  ok(!missing.length, `every balance on screen turns red below zero (${Object.keys(shows).length} places)${missing.length ? ` — missing: ${missing.join(", ")}` : ""}`);

  console.log("== club-event pop-ups and mail replies that cost money");
  {
    const ev = { instanceId: "t1", title: "Burst pipe", body: "", choices: [{ label: "Pay for repairs", effect: { money: -400_000, pitch: 12 } }, { label: "Play on", effect: { pitch: -10 } }] };
    const red = { ...withBudget(base, -2_000_000), pendingEvent: ev };
    const rich = { ...withBudget(base, 50_000_000), pendingEvent: ev };
    const blocks = RE.eventChoiceBlocks(red, ev);
    ok(/in the red/.test(blocks[0] || "") && blocks[1] === null, `in the red: the costly choice is shut ("${blocks[0]}"), the free one open`);
    ok(RE.eventChoiceBlocks(rich, ev).every((b) => b === null), "with money in the bank: both open");
    const tight = { ...withBudget(base, 100_000), pendingEvent: ev };
    ok(/Not enough/.test(RE.eventChoiceBlocks(tight, ev)[0] || ""), "costs more than the bank holds: shut too");
    const tried = R(red, { type: gs.gameActions.RESOLVE_EVENT, payload: { event: ev, choiceIndex: 0 } });
    ok(tried.pendingEvent && me(tried).budget === me(red).budget, "the reducer refuses it as well: nothing paid, the event still waits");
    const done = R(red, { type: gs.gameActions.RESOLVE_EVENT, payload: { event: ev, choiceIndex: 1 } });
    ok(!done.pendingEvent, "the free choice goes through");
    const allCost = { choices: [{ label: "A", effect: { money: -50_000 } }, { label: "B", effect: { money: -200_000 } }] };
    const ab = RE.eventChoiceBlocks(red, allCost);
    ok(ab[0] === null && ab[1], "when every choice costs money the cheapest stays open (a question always keeps an answer)");
    ok(/eventChoiceBlocks/.test(src("src/components/RandomEventModal.js")) && /event-choice-\$\{i\}-blocked/.test(src("src/components/RandomEventModal.js")), "the pop-up shows the shut choice with its reason");

    const mail = { id: "mail_t_cost", subject: "Portaloos", body: "", requiresReply: true, choices: [{ label: "Hire portaloos", effect: { money: -250_000, fansSeg: { families: 2 } } }, { label: "Leave it", effect: {} }], read: false, week: base.currentWeek, season: base.currentSeason, timestamp: 1 };
    const sm = { ...withBudget(base, -500_000), mailbox: [mail, ...(base.mailbox || [])] };
    ok(LT.choiceCost(sm, mail.choices[0]) === 250_000 && LT.choiceCost(sm, mail.choices[1]) === 0, "a reply's cost: the money it pays out");
    const a1 = R(sm, { type: gs.gameActions.ANSWER_MAIL, payload: { id: mail.id, answer: "Hire portaloos" } });
    ok(!a1.mailbox.find((m) => m.id === mail.id).answered && me(a1).budget === -500_000, "in the red: the costly reply is refused");
    const a2 = R(sm, { type: gs.gameActions.ANSWER_MAIL, payload: { id: mail.id, answer: "Leave it" } });
    ok(a2.mailbox.find((m) => m.id === mail.id).answered === "Leave it", "the free reply goes through");
    const kitMail = { choices: [{ label: "Buy", effect: { kit: "covers" } }] };
    ok(LT.choiceCost(base, kitMail.choices[0]) >= 0, "pitch kit replies are priced too");
    ok(/choiceBlocks\(state, liveMail\.choices/.test(src("src/screens/MailboxScreen.js")) && /mail-reply-\$\{i\}-blocked/.test(src("src/screens/MailboxScreen.js")), "the mailbox shows the shut reply with its reason");
  }

  console.log("== clubhouse events: free, they hold helpers");
  {
    ok(EV.EVENTS.every((e) => EV.eventCost(base, e) === 0), "every event is free to put on");
    // Buildings sit on the ground's plots: put a clubhouse of level n on the first plot
    const lv = (s, n) => ({ ...s, ground: { ...(s.ground || {}), plots: [{ id: "p_ch", x: 0, y: 0, building: { id: "ch", type: "clubhouse", level: n } }, ...(s.ground?.plots || []).map((p) => (p.building?.type === "clubhouse" ? { ...p, building: null } : p))] } });
    const s0 = lv(base, 0);
    const s1 = lv(base, 1);
    const s3 = lv(base, 3);
    ok(EV.helpersMax(s1) - EV.helpersMax(s0) === EV.CLUBHOUSE_HELPERS && EV.helpersMax(s3) - EV.helpersMax(s1) === 2 * EV.CLUBHOUSE_HELPERS, `the helper pool grows with the clubhouse (none ${EV.helpersMax(s0)}, bar ${EV.helpersMax(s1)}, level 3 ${EV.helpersMax(s3)})`);
    const withBud = (s, id) => ({ ...s, staff: { ...(s.staff || {}), pa: s.staff?.pa || { name: "Pat Assist", rating: 60, role: "pa" } }, budgets: { ...(s.budgets || {}), events: id } });
    ok(EV.helpersMax(withBud(base, "big")) - EV.helpersMax(withBud(base, "none")) === 4, "the events budget buys helpers (volunteers' expenses), not events");
    const red = withBudget(base, -1_000_000);
    const wk = red.currentWeek + 1;
    const before = me(red).budget;
    const max = EV.helpersMax(red);
    let s = R(red, { type: "BOOK_EVENT", payload: { eventId: "pubCollection", week: wk } });
    ok(s.calendar.bookings.some((b) => b.eventId === "pubCollection") && me(s).budget === before, "booking costs nothing — even in the red");
    ok(EV.helpersInUse(s) === EV.getEvent("pubCollection").helpers && EV.helperMood(s).free === max - EV.getEvent("pubCollection").helpers, `the booking holds its helper(s): ${EV.helperMood(s).free} of ${max} free`);
    // Fill the pool: a booking that needs more helpers than are free is refused
    const full = { ...s, calendar: { ...s.calendar, bookings: [...s.calendar.bookings, { id: "fill", eventId: "legendsMatch", season: s.currentSeason, week: s.currentWeek + 6, by: "you", status: "booked" }, ...Array.from({ length: max }, (_, i) => ({ id: `f${i}`, eventId: "bagPack", season: s.currentSeason, week: s.currentWeek + 7, by: "you", status: "booked" }))] } };
    ok(/helpers/.test(EV.cantBook(full, "stadiumTours", wk) || ""), `no free helpers: "${EV.cantBook(full, "stadiumTours", wk)}"`);
    const b = s.calendar.bookings.find((x) => x.eventId === "pubCollection");
    const c = R(s, { type: "CANCEL_BOOKING", payload: { id: b.id } });
    ok(EV.helpersInUse(c) === 0 && me(c).budget === before, "calling it off frees the helpers (nothing to refund)");
    ok(/helpers/.test(B.BUDGETS.events.desc) && /helper/.test(CF.budgetForecast(withBud(base, "decent"), "events")), "the events budget is described as helpers");
  }

  console.log("== cutting a win bonus the squad got used to");
  {
    const CR = h.req("src/utils/clubReducer.js");
    const set = (st, preset) => R(st, { type: "SET_BUDGET", payload: { key: "winBonus", preset } });
    // A fake game of the manager's club: what full time does (clubHooks → commitWinBonusGame)
    let gid = 0;
    const play = (st) => CR.commitWinBonusGame(st, { id: `wbtest_${++gid}`, homeTeam: st.playerTeam, awayTeam: "x", played: true, homeScore: 1, awayScore: 0, week: st.currentWeek });
    const morale = (st) => me(st).players.reduce((n, p) => n + (p.morale ?? 75), 0) / me(st).players.length;
    const fresh = { ...base, winBonusRecord: { idx: 0, games: 10 }, winBonusCut: null };

    // The menu does nothing on its own: the level lands at the next game
    const picked = set(fresh, "big");
    ok(picked.winBonusRecord.idx === 0 && !picked.winBonusCut && B.winBonusPending(picked), "picking a preset in the menu changes nothing until the next game");
    ok(/Takes effect from the next game/.test(CF.budgetForecast(picked, "winBonus", 3)), "…and the Club Office says so");
    const onBig = play(picked);
    ok(onBig.winBonusRecord.idx === 3 && onBig.winBonusRecord.games === 1 && !B.winBonusPending(onBig), "the game is played on Big: they start counting games on it");
    ok(!play(set(onBig, "none")).winBonusCut, "cut before they got used to it: no sulk");

    let settled = onBig;
    for (let i = 1; i < B.WIN_BONUS_SETTLE_GAMES; i++) settled = play(settled);
    ok(B.winBonusSettled(settled) && settled.winBonusRecord.games === B.WIN_BONUS_SETTLE_GAMES, `${B.WIN_BONUS_SETTLE_GAMES} games on it: they count on it`);
    ok(/loses the bonus edge altogether, knocks squad morale \(−\d+\) and costs a little effort for about \d+ games/.test(CF.budgetForecast(settled, "winBonus", 0)), "the preset picker warns before the cut");

    // Flicking the presets in the menu: nothing happens, nothing to undo
    const flick = set(set(set(set(settled, "none"), "big"), "none"), "drink");
    ok(!flick.winBonusCut && flick.winBonusRecord.idx === 3 && flick.winBonusRecord.games === B.WIN_BONUS_SETTLE_GAMES && !(flick.mailbox || []).some((m) => /win bonus/i.test(m.subject || "") && !(settled.mailbox || []).includes(m)), "switching back and forth in the menu: no sulk, no mail, nothing reset");

    // The cut lands when the next game is played
    const toNone = set(settled, "none");
    const big2none = B.winBonusCutFor(3, 0);
    ok(B.winBonusBoost(toNone) === -big2none.penalty, `the next game, on None: no bonus edge and below par (${B.winBonusBoost(toNone).toFixed(2)})`);
    const drink = set(settled, "drink");
    ok(B.winBonusBoost(drink) < 0 && B.winBonusBoost(drink) === -B.winBonusCutFor(3, 1).penalty, `Big → A drink: not even the drink's edge (${B.winBonusBoost(drink).toFixed(2)}, not +${B.WIN_BONUS_BOOST[1]})`);
    const cut = play(toNone);
    ok(cut.winBonusCut && cut.winBonusCut.left === big2none.games - 1, `Big → None: ${big2none.games} games below par (this one included), ${cut.winBonusCut.left} to go`);
    const hit = B.winBonusMoraleHit(big2none);
    ok(Math.abs(morale(settled) - morale(cut) - hit) < 1.01 && hit >= 8, `squad morale knocked (−${hit}: ${morale(settled).toFixed(1)} → ${morale(cut).toFixed(1)})`);
    const small = B.winBonusCutFor(1, 0);
    ok(small.penalty < big2none.penalty && small.games < big2none.games && B.winBonusMoraleHit(small) < hit, `a smaller cut hurts less (${small.penalty} for ${small.games}, morale −${B.winBonusMoraleHit(small)} vs ${big2none.penalty} for ${big2none.games}, −${hit})`);
    ok((cut.mailbox || []).some((m) => /aren't happy about the win bonus/.test(m.subject || "") && /morale is down/.test(m.body || "")), "the dressing room's mood arrives by mail (with the morale)");
    ok(/still sore about the cut/.test(CF.budgetForecast(cut, "winBonus", 0)), "the Club Office shows the sulk while it lasts");
    ok(B.winBonusBoost(play(cut)) > B.winBonusBoost(cut) && B.winBonusBoost(play(cut)) < 0, "it wears off game by game");

    // Flicking during the sulk: the menu can't clear it
    const flick2 = set(set(cut, "big"), "none");
    ok(flick2.winBonusCut?.left === cut.winBonusCut.left && B.winBonusBoost(flick2) === B.winBonusBoost(cut), "during the sulk, Big then back to None in the menu: the sulk is untouched");
    // Paying Big again for a game ends it (the morale knock stays)
    const back = play(set(cut, "big"));
    ok(!back.winBonusCut && B.winBonusBoost(back) === B.WIN_BONUS_BOOST[3] && morale(back) === morale(cut), "playing a game on Big again ends it (the morale knock stays)");
    ok(!!play(set(back, "none")).winBonusCut, "…and cutting it again stings again");
    // A cut from the sulk's level isn't doubled; a deeper one is measured from what they were used to
    const half = play(set(play(set(settled, "drink")), "none"));
    ok(half.winBonusCut?.from === 3 && half.winBonusCut.to === 0 && half.winBonusCut.left === big2none.games - 1, "Big → A drink → None: one sulk, measured from Big");

    // Win bonuses are paid at the level the game was played on
    let wk = play(set(settled, "decent"));
    const lastGame = wk.winBonusRecord.done[wk.winBonusRecord.done.length - 1];
    ok(lastGame.idx === 2, "each game keeps the level it was played on");

    // Played through weeks: the sulk runs down to nothing
    let p = { ...cut, managerTrust: 80 };
    for (let i = 0; i < 8 && p.winBonusCut; i++) p = h.playWeek(p, { keepJob: true }).s;
    ok(!p.winBonusCut && B.winBonusBoost(p) === 0, "over the next games it wears off completely");
    ok(/winBonusBoost\(state\)/.test(src("src/screens/MatchDayScreen.js")), "the match engine reads the boost (with the sulk in it)");
    // A win on Big, then None picked before Continue: the bonus is still Big's (the level it was played on)
    {
      const E = h.req("src/engine/liveMatchEngine.js");
      const W2 = h.req("src/utils/weekFlow.js");
      let st = { ...settled, managerTrust: 80 };
      let won = null;
      for (let g = 0; g < 6 && !won; g++) {
        const a = W2.getContinueAction(st);
        if (a.type !== "match") { st = h.playWeek(st, { keepJob: true }).s; continue; }
        const m = st.matches.find((x) => x.id === a.matchId);
        for (let seed = 1; seed < 60 && !won; seed++) {
          const live = E.createLiveMatch({ match: m, homeTeam: st.teams.find((t) => t.id === m.homeTeam), awayTeam: st.teams.find((t) => t.id === m.awayTeam), playerTeamId: st.playerTeam, seed, tactics: st.tactics });
          E.simulateToEnd(live);
          const r = E.buildMatchResult(live);
          const mine = m.homeTeam === st.playerTeam ? r.homeScore > r.awayScore : r.awayScore > r.homeScore;
          if (mine) won = { st: R(st, { type: gs.gameActions.FINALIZE_MATCHDAY, payload: r }), m };
        }
        if (!won) st = h.playWeek(st, { keepJob: true }).s;
      }
      if (!won) ok(false, "found a win to pay");
      else {
        const after = R(set(won.st, "none"), { type: gs.gameActions.ADVANCE_WEEK });
        const line = (after.finances || []).find((f) => f.type === "bonus" && !(won.st.finances || []).some((o) => o.id === f.id)); // the new bonus line
        const bigAmt = B.presetAmount(won.st, "winBonus", 3);
        ok(!!line && -line.amount === bigAmt, `won on Big, None picked before Continue: paid Big's ${bigAmt.toLocaleString()} (${line ? -line.amount : "nothing"})`);
      }
    }
  }

  console.log("== top flights pay merit by the final place (PL-style)");
  {
    const a = CS.seasonMeritPayment(1_800_000, 1, 20, 38);
    const b = CS.seasonMeritPayment(1_800_000, 2, 20, 38);
    const z = CS.seasonMeritPayment(1_800_000, 20, 20, 38);
    ok(Math.abs(a.amount - b.amount - a.perPlace) <= 10_000 && Math.abs(z.amount - a.perPlace) <= 10_000 && Math.abs(a.amount - 20 * a.perPlace) <= 20 * 5_000, `linear by place: 1st ${M(a.amount)}, 2nd ${M(b.amount)}, 20th ${M(z.amount)} (${M(a.perPlace)} a place)`);
    ok(CS.weeklyMeritShare(1) === 0.5 && CS.weeklyMeritShare(2) === 1, "top flight: half weekly, half at the end; lower divisions all weekly");
    const pm = MO.projectedMerit(base);
    ok(pm && pm.amount > 0 && pm.position >= 1, `Finances shows the projected payment (${pm?.position} of ${pm?.of}: ${M(pm?.amount || 0)})`);
    ok(/finances-merit/.test(src("src/screens/FinancesScreen.js")), "…on the budget card");
    const l3 = await h.worldCareer("ENG3", "", true);
    ok(MO.projectedMerit(l3) === null, "a third-tier club: no end-of-season merit payment");
  }

  console.log("== in the red after the season's money: sell or move on");
  {
    // Champions at the end: merit + objectives + awards are paid first
    const top = { ...base, league: [...base.league].sort((x, y) => (x.teamId === base.playerTeam ? -1 : y.teamId === base.playerTeam ? 1 : 0)).map((e, i) => ({ ...e, played: 38, points: 100 - i * 3 })) };
    const saved = await h.nextSeason(withBudget(top, -2_000_000));
    ok(!saved.insolvency && me(saved).budget >= 0, `a small overdraft cleared by the season's payouts (now ${M(me(saved).budget)}): no choice to make`);
    const deep = await h.nextSeason(withBudget(base, -60_000_000));
    ok(deep.insolvency && me(deep).budget < 0, `still ${M(me(deep).budget)} after every payout: in the red`);
    ok(W.getContinueAction(deep).type === "insolvency", "the Continue button waits (\"In the red\")");
    ok((deep.mailbox || []).some((m) => m.id === `mail_insolvent_${deep.currentSeason}`), "the board's mail explains the choice");
    const list = I.quickSaleList(deep);
    ok(list.length && list.every((x) => x.price === Math.max(10_000, Math.round(((x.player.value || 0) * I.QUICK_SALE_RATE) / 10_000) * 10_000)), `quick sales at ${Math.round(I.QUICK_SALE_RATE * 100)}% of value (top: ${list[0].player.name} ${M(list[0].price)})`);
    const first = list[0];
    const sold = R(deep, { type: "QUICK_SELL", payload: { playerId: first.player.id } });
    const buyer = sold.teams.find((t) => t.id !== sold.playerTeam && t.players.some((p) => p.id === first.player.id));
    ok(!me(sold).players.some((p) => p.id === first.player.id) && buyer && me(sold).budget === me(deep).budget + first.price, `${first.player.name} goes to ${buyer?.name} for ${M(first.price)}`);
    ok((sold.finances || [])[0]?.type === "transfer_out" && (sold.transferHistory || []).slice(-1)[0]?.toTeamId === buyer?.id, "ledger and transfer history record it");
    // Down to the minimum squad: no more quick sales
    const thin = { ...deep, teams: deep.teams.map((t) => (t.id === deep.playerTeam ? { ...t, players: t.players.slice(0, I.MIN_SQUAD) } : t)) };
    ok(/can't go below/.test(I.quickSaleBlock(thin, me(thin).players[0].id) || ""), `the squad can't be sold below ${I.MIN_SQUAD}`);
    ok(R(thin, { type: "QUICK_SELL", payload: { playerId: me(thin).players[0].id } }) === thin || me(R(thin, { type: "QUICK_SELL", payload: { playerId: me(thin).players[0].id } })).players.length === I.MIN_SQUAD, "…the reducer refuses it too");
    // Sales that clear it end the choice
    const almost = withBudget(deep, -first.price + 10_000);
    const cleared = R(almost, { type: "QUICK_SELL", payload: { playerId: first.player.id } });
    ok(!cleared.insolvency && me(cleared).budget >= 0 && W.getContinueAction(cleared).type !== "insolvency", "back above zero: the season goes on");
    ok((cleared.mailbox || []).some((m) => /Back in the black/.test(m.subject || "")), "…with a note from the board");
    // Any other way back above zero counts too (a normal sale, a budget change)
    const other = R(deep, { type: "UPDATE_TEAM_BUDGET", payload: { teamId: deep.playerTeam, amount: 200_000_000 } });
    ok(!other.insolvency, "money from anywhere clears it");
    // Or move on
    const left = R(deep, { type: "LEAVE_INSOLVENT" });
    ok(left.sacked?.reason === "insolvency" && left.sacked.offers?.length && !left.insolvency, `moving on: the Job Centre with ${left.sacked?.offers?.length} offers`);
    ok(W.getContinueAction(left).type === "sacked", "…the Continue button opens it");
    const home = left.sacked.offers.find((o) => !o.foreign);
    const taken = R(left, { type: gs.gameActions.TAKE_JOB, payload: { teamId: home.teamId } });
    ok(taken.playerTeam === home.teamId && taken.managerTrust === JS.INSOLVENT_START_TRUST && JS.INSOLVENT_START_TRUST < 60, `new club, board confidence starts at ${taken.managerTrust}% (usually 60%)`);
    ok(!taken.insolvency && !taken.sacked, "the old club's debt stays behind");
    // The automated manager resolves it either way
    const auto = h.resolveInsolvency(deep);
    ok(!auto.insolvency && !auto.sacked, "the test driver clears it (sales or a new club)");
    ok(/InsolvencyModal/.test(src("App.js")) && /openInsolvency/.test(src("src/components/FMTabBar.js")) && /gate\.type === "insolvency"/.test(src("src/screens/MatchScreen.js")), "the modal is mounted and Continue opens it");
  }

  console.log(fails ? `\n${fails} round-23 money check(s) FAILED` : "\nall round-23 money checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
