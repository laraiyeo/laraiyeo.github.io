// Loans out: listing, weekly offers by mail, accept/reject, the player moving
// to the borrower and back, listing expiry, and old-save listings.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const L = h.req("src/utils/loans.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
const where = (s, pid) => s.teams.filter((t) => t.players.some((p) => p.id === pid)).map((t) => t.id);
const advance = (s) => {
  // Clear anything that would block the week, then move it on (no need to play the match for these checks)
  for (let i = 0; i < 6; i++) {
    if (s.pendingEvent) s = gs.gameReducer(s, { type: A.RESOLVE_EVENT, payload: { event: s.pendingEvent, choiceIndex: 0 } });
    const blocking = (s.mailbox || []).find((m) => m.requiresReply && !m.answered && m.season === s.currentSeason);
    if (!blocking) break;
    s = gs.gameReducer(s, { type: A.ANSWER_MAIL, payload: { id: blocking.id, answer: blocking.choices?.[0]?.label || "OK" } });
  }
  return h.playWeek(s).s;
};
// A squad player other clubs would want: a fringe player decent enough to start elsewhere
const pickLoanable = (s) => {
  const ps = [...mine(s).players].filter((p) => !p.isLoan).sort((a, b) => a.overall - b.overall);
  return ps.find((p) => L.loanSuitors(s, p).length >= 3) || ps.find((p) => L.loanSuitors(s, p).length) || ps[ps.length - 1];
};

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  s = advance(s);

  console.log("== listing");
  const p = pickLoanable(s);
  const check = L.canListForLoan(s, p);
  ok(check.ok && check.windowWeeks >= 1 && check.windowWeeks <= 5, `can list (${JSON.stringify(check)})`);
  s = gs.gameReducer(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: p.id } });
  const listing = L.loanListing(s, p.id);
  ok(!!listing && listing.status === "listed", "listing created");
  ok(L.listingWeeksLeft(s, listing) === check.windowWeeks, `weeks left = window (${L.listingWeeksLeft(s, listing)} vs ${check.windowWeeks})`);
  ok(gs.gameReducer(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: p.id } }).loanedPlayers.length === s.loanedPlayers.length, "can't list twice");

  console.log("== offers arrive by mail within the window");
  let guard = 0;
  let offerMail = null;
  const startWeeks = L.listingWeeksLeft(s, listing);
  while (guard++ < 8) {
    s = advance(s);
    offerMail = s.mailbox.find((m) => m.data?.kind === "loanOffer" && m.data.playerId === p.id);
    const l = L.loanListing(s, p.id);
    if (offerMail || !l) break;
    ok(L.listingWeeksLeft(s, l) < startWeeks, "countdown goes down each week");
  }
  ok(!!offerMail, "a loan-offer mail arrived");
  ok(offerMail?.type === "loan" && offerMail.data.offers?.length >= 1, "offer mail carries the offers");
  const live = L.loanListing(s, p.id);
  const pending = (live?.offers || []).filter((o) => o.status === "pending");
  ok(pending.length >= 1, `pending offers on the listing (${pending.length})`);

  console.log("== reject one, accept another");
  if (pending.length > 1) {
    s = gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: pending[1].id, accept: false } });
    ok(L.loanListing(s, p.id).offers.find((o) => o.id === pending[1].id).status === "rejected", "rejected offer marked");
  }
  const offer = pending[0];
  const budget0 = mine(s).budget;
  s = gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: offer.id, accept: true } });
  ok(!L.loanListing(s, p.id), "listing closed on acceptance");
  ok(where(s, p.id).length === 1 && where(s, p.id)[0] === offer.teamId, `player now only at the borrower (${where(s, p.id)})`);
  const out = L.loanedOut(s);
  ok(out.length === 1 && out[0].player.loanOut?.parentId === s.playerTeam, "loanedOut lists him with a parent record");
  ok(mine(s).budget === budget0 + offer.fee, "loan fee received");
  ok(s.mailbox[0]?.data?.kind === "loanOut", "loan-agreed mail with payload");
  ok(gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: offer.id, accept: true } }) === s, "accepting twice does nothing");

  console.log("== AI transfers leave him alone; he plays on");
  for (let i = 0; i < 3; i++) s = advance(s);
  const stillOut = L.loanedOut(s).find((x) => x.player.id === p.id);
  ok(!!stillOut || offer.length === "half", "still out on loan a few weeks later");

  console.log("== he comes back when the loan ends");
  let ended = false;
  guard = 0;
  while (!ended && guard++ < 60) {
    ({ s, ended } = h.playWeek(s));
    if (offer.length === "half" && !L.loanedOut(s).length) break;
  }
  if (offer.length !== "half") {
    ok(where(s, p.id)[0] === offer.teamId, "season loan: still away for the last week");
    s = await h.nextSeason(s);
  }
  ok(where(s, p.id).length === 1 && where(s, p.id)[0] === s.playerTeam, `back home exactly once (${where(s, p.id)})`);
  const home = mine(s).players.find((x) => x.id === p.id);
  ok(home && !home.loanOut && home.teamId === s.playerTeam, "loan record cleared, teamId restored");
  ok(s.mailbox.some((m) => m.data?.kind === "loanReturn" && m.data.playerId === p.id), "back-from-loan mail");

  console.log("== nobody wants him: listing expires with a mail");
  let e = await h.career("Premier League", "Tottenham");
  e = advance(e);
  // A player no club would play: rated far below every squad
  const dud = { ...mine(e).players[0], id: "dud_1", name: "Dud Player", overall: 20, age: 33, value: 1e5 };
  e = { ...e, teams: e.teams.map((t) => (t.id === e.playerTeam ? { ...t, players: [...t.players, dud] } : t)) };
  ok(L.loanSuitors(e, dud).length === 0, "no suitors for a 20-rated 33-year-old");
  e = gs.gameReducer(e, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: "dud_1" } });
  const w = L.loanListing(e, "dud_1")?.windowWeeks;
  ok(w >= 1, `listed with a ${w}-week window`);
  for (let i = 0; i < (w || 0) + 1; i++) e = advance(e);
  ok(!L.loanListing(e, "dud_1"), "off the list after the window");
  ok(e.mailbox.some((m) => m.data?.kind === "loanListing" && m.data.playerId === "dud_1"), "taken-off-the-list mail");
  ok(where(e, "dud_1")[0] === e.playerTeam, "he stays in the squad");

  console.log("== old-save listing (offerWeek, no expiry) is picked up");
  let o = await h.career("Premier League", "Tottenham");
  o = advance(o);
  const op = pickLoanable(o);
  o = { ...o, loanedPlayers: [{ playerId: op.id, playerName: op.name, position: op.position, overall: op.overall, listedWeek: 1, listedSeason: o.currentSeason, offers: [], active: true, offerWeek: 2 }] };
  ok(!!L.loanListing(o, op.id), "legacy listing still live");
  let got = false;
  for (let i = 0; i < 7 && !got; i++) {
    o = advance(o);
    got = o.mailbox.some((m) => m.data?.kind === "loanOffer" && m.data.playerId === op.id) || o.mailbox.some((m) => m.data?.kind === "loanListing" && m.data.playerId === op.id);
  }
  ok(got, "legacy listing produces offers or a closing mail");

  console.log("== cancel");
  let c = await h.career("Premier League", "Tottenham");
  const cp = pickLoanable(c);
  c = gs.gameReducer(c, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: cp.id } });
  c = gs.gameReducer(c, { type: L.loanActions.CANCEL_LOAN_LISTING, payload: { playerId: cp.id } });
  ok(!L.loanListing(c, cp.id), "listing withdrawn");

  console.log(fails ? `FAILS: ${fails}` : "all loan-out checks passed");
  process.exitCode = fails ? 1 : 0;
})().catch((err) => { console.log(err.stack); process.exitCode = 2; });
