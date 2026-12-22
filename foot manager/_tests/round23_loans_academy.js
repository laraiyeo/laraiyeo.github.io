// Round 23 (loans & academy):
//  • Career tab transfers: loans marked "Loan Start" / "Loan End" (purple
//    arrow), from the career's history (old saves too) and the world market.
//  • Loan offers for the manager's listed players come from clubs across the
//    world's leagues and countries, up to three on the table at once; a loan
//    to a club abroad (state.loansAbroad) plays out there (stats, wages share,
//    New Year aging) and comes home at the end.
//  • Academy auto-graduate: a prospect set to auto-graduate goes up the week
//    he's old enough; a full squad sends one mail and he goes when there's room.
//  • Graduates who leave the league (sold abroad, released, loaned abroad) stay
//    on the Graduates tab; auto-graduate is only offered before 17.
//  • Loan terms when listing (role, where, length, fee, wages, weeks on the
//    market): offers that meet them arrive every week and wait until it closes.
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const L = h.req("src/utils/loans.js");
const AI = h.req("src/utils/academyInsights.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);

(async () => {
  console.log("== career timeline: loan start / loan end");
  {
    const hist = [
      // A permanent move, then a loan out and back (new records), then a legacy loan in and back (no loanReturn)
      { type: "AI", playerId: "7", playerName: "X", season: 1, week: 3, fromTeam: "A", fromTeamId: "a", toTeam: "B", toTeamId: "b", amount: 5e6 },
      { type: "OUT", loan: true, playerId: "7", playerName: "X", season: 1, week: 10, fromTeam: "B", fromTeamId: "b", toTeam: "C", toTeamId: "c", amount: 2e5 },
      { type: "IN", loan: true, loanReturn: true, playerId: "7", playerName: "X", season: 1, week: 39, fromTeam: "C", fromTeamId: "c", toTeam: "B", toTeamId: "b", amount: 0 },
      { type: "IN", loan: true, playerId: "7", playerName: "X", season: 2, week: 5, fromTeam: "D", fromTeamId: "d", toTeam: "B", toTeamId: "b", amount: 1e5 },
      { type: "OUT", loan: true, playerId: "7", playerName: "X", season: 2, week: 39, fromTeam: "B", fromTeamId: "b", toTeam: "D", toTeamId: "d", amount: 0 },
      { type: "OUT", playerId: "8", playerName: "Y", season: 1, week: 1, fromTeam: "B", fromTeamId: "b", toTeam: "E", toTeamId: "e" },
    ];
    const s = { currentSeason: 3, currentWeek: 4, teams: [], transferHistory: hist, world: { teams: { w1: { name: "Rome Blue", color: "#00f" }, w2: { name: "Lyon Red", color: "#f00" } }, moves: [{ id: "7", from: "w1", to: "w2", s: 2, w: 2, fee: 0, loan: true, until: 2 }] } };
    const mv = L.careerMoves(s, { id: "7", name: "X" });
    const kinds = mv.map((m) => `${m.season}.${m.week}:${m.kind || "transfer"}`);
    ok(mv.length === 7, `his 5 moves + the world loan's start and end (${mv.length}): ${kinds.join(" ")}`);
    ok(mv[0].kind === "loanEnd" && mv[0].season === 2 && mv[0].week === 39, "most recent first: the legacy loan-in's return reads as a Loan End");
    ok(mv.filter((m) => m.kind === "loanStart").length === 3 && mv.filter((m) => m.kind === "loanEnd").length === 3, "three loans, each a start and an end");
    const worldEnd = mv.find((m) => m.world && m.kind === "loanEnd");
    ok(worldEnd && worldEnd.fromTeam === "Lyon Red" && worldEnd.toTeam === "Rome Blue" && worldEnd.season === 2, "a world-market loan ends with its season, back to his club");
    ok(mv.find((m) => m.season === 1 && m.week === 3).kind === null, "a transfer stays a transfer");
    const ps = src("src/screens/PlayerScreen.js");
    ok(/careerMoves\(state, player\)/.test(ps), "Career tab lists careerMoves");
    ok(/color=\{loanKind \? theme\.colors\.violet : theme\.colors\.accent\}/.test(ps) && /t\.kind === "loanStart" \? "Loan Start" : t\.kind === "loanEnd" \? "Loan End"/.test(ps), "loan arrows are purple with Loan Start / Loan End underneath");
    ok(/abroadLoanee\(state, rid\)/.test(ps), "the profile of a player loaned abroad reads his live record");
  }

  console.log("== loan offers from across the world");
  let s = await h.worldCareer("ENG1", "Tottenham", false);
  s = h.playWeek(s, { keepJob: true }).s;
  const squad = [...mine(s).players].filter((p) => !p.isLoan && p.position !== "GK").sort((a, b) => a.overall - b.overall);
  const p = squad.find((x) => L.worldLoanSuitors(s, x).length >= 10) || squad[8];
  const all = L.allLoanSuitors(s, p);
  const world = L.worldLoanSuitors(s, p);
  ok(world.length >= 10 && world.every((x) => x.abroad && x.league?.key !== s.world.userLeague), `${p.name} (${p.overall}, ${p.age}): ${world.length} clubs of other leagues would take him`);
  ok(world.every((x) => x.fit >= -2 && x.fit <= 9), "…all at a sensible level for him (fit −2 … +9)");
  const picks = L.pickLoanSuitors(all, 3, () => 0.5);
  ok(picks.length === 3 && new Set(picks.map((x) => x.league.key)).size === 3, `three offers from three leagues: ${picks.map((x) => `${x.team.name} (${x.league.name}, ${x.league.country})`).join("; ")}`);
  ok(new Set(picks.map((x) => x.league.country)).size >= 2, "…and more than one country");

  s = gs.gameReducer(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: p.id } });
  // Offers due now; the first round brings three (Math.random pinned low)
  s = { ...s, loanedPlayers: s.loanedPlayers.map((l) => (String(l.playerId) === String(p.id) ? { ...l, nextOfferAbs: 0, expiresAbs: s.currentSeason * 60 + s.currentWeek + 4 } : l)) };
  const rnd = Math.random;
  Math.random = () => 0.1;
  s = L.loansOutWeek(s);
  Math.random = rnd;
  let listing = L.loanListing(s, p.id);
  let pending = listing.offers.filter((o) => o.status === "pending");
  ok(pending.length === 3, `three offers on the table at once (${pending.length})`);
  ok(pending.some((o) => o.abroad) && new Set(pending.map((o) => o.leagueName)).size === 3, `from different leagues: ${pending.map((o) => L.loanOfferWhere(o)).join(" | ")}`);
  const mail = s.mailbox.find((m) => m.data?.kind === "loanOffer" && String(m.data.playerId) === String(p.id));
  ok(mail && mail.data.offers.length === 3 && mail.data.offers.every((o) => o.leagueName && o.role), "one mail with all three, each with its league and his role there");
  // Another week: more offers, and the earlier ones stay on the table (up to MAX_PENDING_LOAN_OFFERS)
  s = { ...s, loanedPlayers: s.loanedPlayers.map((l) => (String(l.playerId) === String(p.id) ? { ...l, nextOfferAbs: 0 } : l)) };
  Math.random = () => 0.1;
  s = L.loansOutWeek(s);
  Math.random = rnd;
  listing = L.loanListing(s, p.id);
  const pend2 = listing.offers.filter((o) => o.status === "pending").length;
  ok(pend2 > 3 && pend2 <= L.MAX_PENDING_LOAN_OFFERS && pending.every((o) => listing.offers.find((x) => x.id === o.id)?.status === "pending"), `another week brings more offers; last week's still stand (${pend2} on the table)`);

  console.log("== accept the offer from abroad");
  const abroad = listing.offers.find((o) => o.status === "pending" && o.abroad);
  const budget0 = mine(s).budget;
  s = gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: abroad.id, accept: true } });
  ok(!mine(s).players.some((x) => x.id === p.id) && !s.teams.some((t) => t.players.some((x) => x.id === p.id)), "he leaves the squad (and isn't in any league squad)");
  ok((s.loansAbroad || []).length === 1 && s.loansAbroad[0].club.id === String(abroad.teamId) && s.loansAbroad[0].club.abroad, `he's at ${abroad.teamName} abroad (state.loansAbroad)`);
  ok(mine(s).budget === budget0 + abroad.fee, "the fee is paid to the club");
  ok(L.loanedOut(s).some((x) => x.player.id === p.id && x.team.abroad), "he counts as out on loan (limit, wages, Team Management)");
  const others = L.loanListing(s, p.id);
  ok(!others && s.loanedPlayers.find((l) => String(l.playerId) === String(p.id)).offers.filter((o) => o.id !== abroad.id).every((o) => o.status === "declined"), "the other offers lapse");
  const out = s.transferHistory[s.transferHistory.length - 1];
  ok(out.loan && out.type === "OUT" && out.toTeamId === String(abroad.teamId) && out.toTeamColor !== undefined, "his move is in the transfer history with the club's colours");
  ok(L.abroadLoanee(s, p.id)?.player.loanOut.abroad === true, "the profile can find him");

  console.log("== his weeks abroad");
  for (let i = 0; i < 8; i++) s = h.playWeek(s, { keepJob: true }).s;
  const there = L.abroadLoanee(s, p.id).player;
  const st = there.statistics?.[s.currentSeason] || {};
  const line = (there.compStats?.[s.currentSeason] || []).find((l) => l.t === String(abroad.teamId));
  ok(there.loanOut.weeksAbroad >= 7, `${there.loanOut.weeksAbroad} weeks counted there`);
  ok(st.appearances >= 2 && st.minutesPlayed > 0 && st.matchRatingCount === st.appearances, `he plays: ${st.appearances} apps, ${st.goals || 0} goals, ${st.assists || 0} assists, ${st.minutesPlayed} min`);
  ok(line && line.ap === st.appearances && line.n === abroad.leagueName && !line.est, "a league line for his loan club in his career stats");
  const before = JSON.stringify(there.statistics);
  ok(JSON.stringify(L.abroadWeek(s).loansAbroad[0].player.statistics) === before, "a week is never counted twice");
  // New Year
  const aged = L.ageAbroad({ ...s, lastAgedYear: (there.loanOut.agedYear ?? 2026) + 1 });
  ok(aged.loansAbroad[0].player.age === there.age + 1 && aged.loansAbroad[0].player.yearDelta, "he gets a year older at the New Year with everyone else");

  console.log("== he comes home");
  const appsAbroad = st.appearances;
  s = L.endLoans(s, { seasonEnd: true });
  const home = mine(s).players.find((x) => x.id === p.id);
  ok(home && !home.loanOut && (s.loansAbroad || []).length === 0, "back in the squad, off the abroad list");
  ok(home.statistics[s.currentSeason].appearances >= appsAbroad, "his stats from abroad come with him");
  const back = s.mailbox.find((m) => m.data?.kind === "loanReturn" && String(m.data.playerId) === String(p.id));
  ok(back && back.data.from.name === abroad.teamName && back.data.apps >= appsAbroad, "the back-from-loan mail reports his spell");
  const mv = L.careerMoves(s, home);
  ok(mv[0].kind === "loanEnd" && mv[1].kind === "loanStart" && mv[1].toTeam === abroad.teamName, "Career tab: Loan Start to the club abroad, Loan End back");
  ok(/loanOfferWhere\(offer\)/.test(src("src/screens/TeamManagementScreen.js")) && /loanOfferWhere\(o\)/.test(src("src/components/MailDetail.js")), "offer cards show league · country · role (Team Management and the mail)");

  console.log("== academy auto-graduate");
  let a = await h.career("Premier League", "Tottenham");
  const team = mine(a);
  const kids = team.academyPlayers || [];
  ok(kids.length >= 2, `academy has ${kids.length} prospects`);
  const set = (st0, id, patch) => ({ ...st0, teams: st0.teams.map((t) => (t.id === st0.playerTeam ? { ...t, academyPlayers: t.academyPlayers.map((k) => (k.id === id ? { ...k, ...patch } : k)) } : t)) });
  const young = kids[0];
  a = set(a, young.id, { age: 16 });
  a = gs.gameReducer(a, { type: A.SET_ACADEMY_AUTO_GRADUATE, payload: { playerId: young.id, on: true } });
  ok(mine(a).academyPlayers.find((k) => k.id === young.id)?.autoGraduate === true, "switched on for a 16-year-old: he stays for now");
  a = set(a, young.id, { age: 17 });
  const nSquad = mine(a).players.length;
  a = AI.autoGraduateWeek(a);
  const up = mine(a).players.find((x) => x.id === young.id);
  ok(up && !mine(a).academyPlayers.some((k) => k.id === young.id) && mine(a).players.length === nSquad + 1, "the week he's 17 he's promoted");
  ok(up && up.academyGraduate && !up.isAcademy && up.autoGraduate === undefined && up.teamId === a.playerTeam, "as a senior player with his graduate tag");
  ok(a.mailbox[0].subject.startsWith("Auto-graduated:") && a.mailbox[0].type === "academy", "with a mail");
  // Squad full: one mail, then he goes when there's room
  const squadOf = (st0, n, pads) => ({ ...st0, teams: st0.teams.map((t) => (t.id === st0.playerTeam ? { ...t, players: [...t.players.filter((x) => !String(x.id).startsWith("pad_")).slice(0, n), ...Array.from({ length: pads }, (_, i) => ({ ...t.players[0], id: `pad_${i}` }))] } : t)) });
  const other = mine(a).academyPlayers[0];
  a = squadOf(set(a, other.id, { age: 16 }), AI.SENIOR_SQUAD_MAX - 2, 2);
  ok(mine(a).players.length === AI.SENIOR_SQUAD_MAX, "(squad filled to the limit)");
  a = gs.gameReducer(a, { type: A.SET_ACADEMY_AUTO_GRADUATE, payload: { playerId: other.id, on: true } });
  a = AI.autoGraduateWeek(set(a, other.id, { age: 17 })); // his birthday comes round with the squad full
  const waitMails = () => a.mailbox.filter((m) => m.subject === `No room yet: ${other.name}`).length;
  ok(mine(a).academyPlayers.find((k) => k.id === other.id)?.autoGradWaiting && waitMails() === 1, "squad full: he waits, one mail says so");
  a = AI.autoGraduateWeek(a);
  ok(waitMails() === 1 && mine(a).academyPlayers.some((k) => k.id === other.id), "…no repeat mail the next week, still waiting");
  a = { ...a, teams: a.teams.map((t) => (t.id === a.playerTeam ? { ...t, players: t.players.filter((x) => x.id !== "pad_0") } : t)) };
  a = AI.autoGraduateWeek(a);
  ok(mine(a).players.some((x) => x.id === other.id) && !mine(a).players.find((x) => x.id === other.id).autoGradWaiting, "a place opens: he's promoted that week");
  // Switching off a kid who's off: nothing; on for a 17+ with room: straight up
  a = squadOf(a, AI.SENIOR_SQUAD_MAX - 4, 0);
  const third = mine(a).academyPlayers[0];
  a = set(a, third.id, { age: 18 });
  const off = gs.gameReducer(a, { type: A.SET_ACADEMY_AUTO_GRADUATE, payload: { playerId: third.id, on: false } });
  ok(mine(off).academyPlayers.find((k) => k.id === third.id)?.autoGraduate !== true && mine(off).players.length === mine(a).players.length, "switching off a kid who's off: no change");
  const already = gs.gameReducer(a, { type: A.SET_ACADEMY_AUTO_GRADUATE, payload: { playerId: third.id, on: true } });
  ok(already === a && !mine(already).academyPlayers.find((k) => k.id === third.id)?.autoGraduate, "not offered for an 18-year-old (the Promote button is the way up): switching on does nothing");
  // Through the weekly tick
  const fourth = mine(a).academyPlayers[0];
  if (fourth) {
    a = set(a, fourth.id, { age: 17, autoGraduate: true });
    a = h.playWeek(a, { keepJob: true }).s;
    ok(mine(a).players.some((x) => x.id === fourth.id), "ADVANCE_WEEK runs auto-graduate");
  }
  const ac = src("src/screens/AcademyScreen.js");
  ok(/testID="academy-detail-autograd"/.test(ac) && /SET_ACADEMY_AUTO_GRADUATE/.test(ac) && /seniorFromAcademy\(state, playerTeam, player\)/.test(ac), "Academy screen: auto-graduate switch in the prospect's card; Promote uses the same senior record");
  ok(/\{\(p\.age \|\| 0\) < PROMOTE_AGE \|\| p\.autoGraduate \? \(\s*<TouchableOpacity/.test(ac), "…the switch only shows before he's 17 (or while one already on waits for room)");

  console.log("== graduates who leave the league stay on the Graduates tab");
  {
    // Three of the squad as graduates of this academy (promoted in season 1)
    const tagIds = new Set(mine(a).players.filter((x) => !x.academyGraduate && x.position !== "GK").slice(0, 3).map((x) => x.id));
    let g = { ...a, teams: a.teams.map((t) => (t.id === a.playerTeam ? { ...t, players: t.players.map((x) => (tagIds.has(x.id) ? { ...x, academyGraduate: AI.graduateTag(t, 1, 5, x.overall - 6) } : x)) } : t)) };
    const grads = mine(g).players.filter((x) => tagIds.has(x.id));
    ok(grads.length >= 3, `${grads.length} graduates in the squad`);
    const [gSold, gFree, gAbroad] = grads;
    const before = AI.academyGraduates(g).length;
    // Sold to a club outside the league (the sale's history line names it), released, loaned abroad
    const R = (st0, act) => gs.gameReducer(st0, act);
    const strip = (st0, id) => ({ ...st0, teams: st0.teams.map((t) => (t.id === st0.playerTeam ? { ...t, players: t.players.filter((x) => x.id !== id) } : t)) });
    let g2 = { ...strip(g, gSold.id), transferHistory: [...(g.transferHistory || []), { type: "OUT", playerId: gSold.id, playerName: gSold.name, season: g.currentSeason, week: g.currentWeek, toTeam: "Ajax", toTeamId: "w_ajax", amount: 4e6 }] };
    g2 = AI.noteGraduateLeavers(g, g2, { type: "SELL_PLAYER" });
    let g3 = AI.noteGraduateLeavers(g2, strip(g2, gFree.id), { type: "RELEASE_PLAYER" });
    const abroadP = mine(g3).players.find((x) => x.id === gAbroad.id);
    let g4 = { ...strip(g3, gAbroad.id), loansAbroad: [{ player: { ...abroadP, loanOut: { parentId: g3.playerTeam } }, club: { id: "w_lyon", name: "Lyon" } }] };
    g4 = AI.noteGraduateLeavers(g3, g4, { type: "RESPOND_LOAN_OFFER" });
    const list = AI.academyGraduates(g4);
    const by = (id) => list.find((x) => String(x.player.id) === String(id));
    ok(list.length === before, `all ${before} graduates still listed after a sale abroad, a release and a loan abroad`);
    ok(by(gSold.id)?.gone?.how === "sold" && /Sold to Ajax/.test(AI.graduateGoneText(by(gSold.id).gone)), `sold: "${AI.graduateGoneText(by(gSold.id)?.gone)}"`);
    ok(by(gFree.id)?.gone?.how === "released" && /Released/.test(AI.graduateGoneText(by(gFree.id).gone)), "released: still on the tab");
    ok(by(gAbroad.id) && by(gAbroad.id).onLoan && !by(gAbroad.id).gone && by(gAbroad.id).team?.name === "Lyon", "on loan abroad: listed as on loan at his club");
    // Back in the league: shown live once, not twice
    const g5 = { ...g4, teams: g4.teams.map((t) => (t.id !== g4.playerTeam && !t.guest ? { ...t, players: [...t.players, { ...gSold, teamId: t.id }] } : t)).slice(0) };
    ok(AI.academyGraduates(g5).filter((x) => String(x.player.id) === String(gSold.id)).length === 1, "if he turns up in the league again he's listed once (live)");
    ok(/noteGraduateLeavers\(prev, s, action\)/.test(src("src/utils/gameState.js")), "every action checks for graduates who left (gameReducer)");
  }

  console.log("== loan terms: role, where, length, fee, wages, weeks on the market");
  {
    let t = await h.worldCareer("ENG1", "Tottenham", false);
    t = h.playWeek(t, { keepJob: true }).s;
    const sq = [...mine(t).players].filter((x) => !x.isLoan && x.position !== "GK").sort((x, y) => x.overall - y.overall);
    const pl = sq.find((x) => L.termsSuitors(t, x, { role: "reserve" }).length >= 3 && L.termsSuitors(t, x, { role: "starter" }).length >= 3) || sq[6];
    const any = L.termsSuitors(t, pl, {});
    const starter = L.termsSuitors(t, pl, { role: "starter" });
    const sub = L.termsSuitors(t, pl, { role: "sub" });
    const reserve = L.termsSuitors(t, pl, { role: "reserve" });
    ok(starter.every((x) => L.loanRoleText(L.loanPlayShare(x.fit)) === "Regular starter") && sub.every((x) => L.loanRoleText(L.loanPlayShare(x.fit)) === "In the rotation"), `role bands: ${starter.length} where he'd start, ${sub.length} in the rotation`);
    ok(reserve.length > 0 && reserve.every((x) => L.loanRoleText(L.loanPlayShare(x.fit)) === "Back-up"), `reserve: ${reserve.length} bigger clubs that'd have him as a back-up (not offered under "Any")`);
    ok(any.length === starter.length + sub.length, "Any = starter or sub, as before");
    const home = L.termsSuitors(t, pl, { where: { scope: "league" } });
    const abroad = L.termsSuitors(t, pl, { where: { scope: "abroad" } });
    ok(home.every((x) => !x.abroad) && abroad.every((x) => x.abroad && x.league.country !== "England") && abroad.length > 0, `where: ${home.length} in his league, ${abroad.length} abroad`);
    const dests = L.loanDestinations(t, pl);
    const de = dests.find((d) => d.country !== "England" && d.leagues.length) || dests[0];
    const picked = L.termsSuitors(t, pl, { where: { scope: "pick", country: de.country } });
    ok(picked.length > 0 && picked.every((x) => x.league.country === de.country), `one country: ${picked.length} clubs in ${de.country}`);
    const lg = de.leagues[0];
    ok(L.termsSuitors(t, pl, { where: { scope: "pick", country: de.country, leagueKey: lg.key } }).every((x) => x.league.key === lg.key), `one league: ${lg.name}`);
    ok(L.loanTermsOutlook(t, pl, {}).clubs === any.length && L.loanTermsOutlook(t, pl, { where: { scope: "pick", country: "Nowhere" } }).odds === "none", "the listing screen's outlook counts the clubs that fit");
    ok(L.normalizeLoanTerms({ weeks: 99 }, t).weeks === L.loanMarketMaxWeeks(t) && L.normalizeLoanTerms({ weeks: -2 }, t).weeks === 1, `weeks on the market kept to 1…${L.loanMarketMaxWeeks(t)}`);

    // Listed on terms: offers every week, all meeting them, kept until it closes
    const terms = { role: "any", where: { scope: "any" }, length: "season", fee: "fair", wage: 0.75, weeks: 3 };
    t = gs.gameReducer(t, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: pl.id, terms } });
    let lst = L.loanListing(t, pl.id);
    ok(lst && lst.terms.fee === "fair" && lst.windowWeeks === 3 && lst.expiresAbs - (t.currentSeason * 60 + t.currentWeek) === 3, "listed with his terms, for 3 weeks");
    const counts = [];
    const guide = L.loanFeeGuide(pl);
    for (let w = 0; w < 3; w++) {
      t = h.playWeek(t, { keepJob: true }).s;
      lst = L.loanListing(t, pl.id);
      counts.push(lst ? lst.offers.filter((o) => o.status === "pending").length : -1);
    }
    const offers = lst?.offers || [];
    ok(counts.every((c, i) => c >= (i ? counts[i - 1] : 0)) && counts[2] >= 2, `offers pile up week by week until it closes (${counts.join(" → ")})`);
    ok(offers.length && offers.every((o) => o.length === "season" && o.wageShare >= 0.75 && o.fee >= Math.round((guide * 0.6 * Math.min(1, Math.max(0.2, o.weeks / 38))) / 1000) * 1000 - 1000), "every offer meets the terms (full season, 75%+ of wages, at least the fair fee)");
    ok(L.listingWeeksLeft(t, lst) === 0, "its last week on the market: still open to choose from");
    const pick = offers.filter((o) => o.status === "pending")[1] || offers[0];
    const t2 = gs.gameReducer(t, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: pl.id, offerId: pick.id, accept: true } });
    ok(L.loanedOut(t2).some((x) => String(x.player.id) === String(pl.id)), `picked the ${pick.teamName} offer out of ${offers.length}`);
    const t3 = h.playWeek(t, { keepJob: true }).s;
    ok(!L.loanListing(t3, pl.id), "not picked by then: the listing closes after its last week");
    const tm = src("src/screens/TeamManagementScreen.js");
    ok(/testID="loan-terms"/.test(tm) && /LIST_FOR_LOAN, payload: \{ playerId: termsPlayer\.id, terms \}/.test(tm) && /testID="loan-terms-outlook"/.test(tm), "Team Management: List for loan opens the terms form, with the clubs that fit");
  }

  console.log(fails ? `\n${fails} check(s) FAILED` : "\nall round 23 loans/academy checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
