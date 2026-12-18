// Loans in: fee-only charge, wage share, return at the end, no selling,
// legacy saves; and a market order that never uses hidden ratings/values.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const L = h.req("src/utils/loans.js");
const S = h.req("src/utils/scouting.js");
const { computeWeeklyCosts } = h.req("src/utils/clubSystems.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
const teamOf = (s, id) => s.teams.find((t) => t.id === id);
const findIn = (t, pid) => (t?.players || []).filter((p) => p.id === pid);
// A decent player at another league club to borrow
const pickLoanee = (s, skip = new Set()) => {
  for (const t of s.teams) {
    if (t.id === s.playerTeam) continue;
    const p = t.players.find((x) => x.overall >= 70 && x.wage > 0 && !skip.has(x.id));
    if (p) return { player: { ...p, teamId: t.id, teamName: t.name }, parent: t };
  }
  return null;
};
const loanIn = (s, player, opts) => gs.gameReducer(s, { type: L.loanActions.LOAN_IN_PLAYER, payload: { player, ...opts } });

(async () => {
  let s = await h.career("Premier League", "Tottenham");

  console.log("== loan in: only the fee is charged");
  const { player, parent } = pickLoanee(s);
  const budget0 = mine(s).budget;
  const wages0 = -computeWeeklyCosts({ team: mine(s) }).total;
  const ask = L.loanAsk(player, s, { length: "season", wageShare: 0.5 });
  ok(ask.expectedFee > 0 && ask.expectedFee < player.value, `loan ask ${ask.expectedFee} below value ${player.value}`);
  const fee = ask.safeFee;
  s = loanIn(s, player, { fee, wageShare: 0.5, length: "season" });
  const me1 = mine(s);
  const loanee = findIn(me1, player.id)[0];
  ok(!!loanee, "loanee joined the squad");
  ok(me1.budget === budget0 - fee, `budget down by the fee only (${budget0 - me1.budget} vs ${fee}, value ${player.value})`);
  ok(loanee?.isLoan && loanee.loan?.parentId === String(parent.id), "loan record with parent club");
  ok(loanee?.loan?.endWeek === null && loanee?.loan?.endSeason === s.currentSeason, "season-long by default");
  ok(findIn(teamOf(s, parent.id), player.id).length === 0, "left the parent squad");
  ok((s.transferHistory || []).slice(-1)[0]?.loan === true, "history marks the loan");
  ok(s.mailbox[0]?.type === "loan" && s.mailbox[0]?.playerId === player.id, "loan mail");

  console.log("== wages while on loan");
  ok(loanee?.wage === Math.round(player.wage * 0.5), `pays the agreed share (${loanee?.wage} of ${player.wage})`);
  const wages1 = -computeWeeklyCosts({ team: me1 }).total;
  ok(wages1 - wages0 === Math.round(player.wage * 0.5), `weekly wage bill up by the share only (${wages1 - wages0})`);

  console.log("== loanees can't be sold");
  const sold = gs.gameReducer(s, { type: "SELL_PLAYER", payload: { playerId: player.id, salePrice: 5e6 } });
  ok(sold === s, "SELL_PLAYER ignores a loanee");

  console.log("== half-season loan returns after its last week");
  const second = pickLoanee(s, new Set([player.id]));
  const ask2 = L.loanAsk(second.player, s, { length: "half" });
  ok(ask2.length === "half" && ask2.endWeek > s.currentWeek, `half-season ends week ${ask2.endWeek}`);
  ok(ask2.expectedFee < L.loanAsk(second.player, s).expectedFee, "half season costs less");
  s = loanIn(s, second.player, { fee: ask2.safeFee, length: "half" });
  ok(findIn(mine(s), second.player.id)[0]?.wage === second.player.wage, "full wage share by default");
  let guard = 0;
  while (s.currentWeek <= ask2.endWeek && guard++ < 40) s = h.playWeek(s).s;
  ok(findIn(mine(s), second.player.id).length === 0, `half-season loanee gone after week ${ask2.endWeek} (now week ${s.currentWeek})`);
  const back = findIn(teamOf(s, second.parent.id), second.player.id);
  ok(back.length === 1, "back in the parent squad exactly once");
  ok(back[0] && !back[0].isLoan && !back[0].loan && back[0].wage === second.player.wage, "back on his full wage, loan cleared");
  ok(s.mailbox.some((m) => m.subject === `Loan ended: ${second.player.name}`), "loan-ended mail");
  ok(findIn(mine(s), player.id).length === 1, "season-long loanee still here mid-season");

  console.log("== season-long loan returns at season end");
  let ended = false;
  guard = 0;
  while (!ended && guard++ < 60) ({ s, ended } = h.playWeek(s));
  ok(ended, "reached season end");
  ok(findIn(mine(s), player.id).length === 1, "still here for the last week and the awards");
  const season0 = s.currentSeason;
  s = await h.nextSeason(s);
  ok(s.currentSeason === season0 + 1, "season advanced");
  ok(findIn(mine(s), player.id).length === 0, "season-long loanee gone after the rollover");
  const home = s.teams.flatMap((t) => findIn(t, player.id));
  ok(home.length <= 1, "never duplicated");
  ok(home.length === 0 || (!home[0].isLoan && home[0].wage >= player.wage * 0.9), "back home on his own wage");
  ok(s.mailbox.some((m) => m.subject === `Loan ended: ${player.name}`), "loan-ended mail at season end");

  console.log("== legacy saves: isLoan with no record");
  let t = await h.career("Premier League", "Tottenham");
  const leg = pickLoanee(t);
  const ghost = { ...pickLoanee(t, new Set([leg.player.id])).player, id: "ghost_1", teamId: "no_such_club", teamHistory: [] };
  // Old BUY_PLAYER kept the parent's teamId and left him in the parent squad too
  t = { ...t, teams: t.teams.map((x) => (x.id === t.playerTeam ? { ...x, players: [...x.players, { ...leg.player, isLoan: true, loanFee: 1e6 }, { ...ghost, isLoan: true }] } : x)) };
  const mid = L.endLoans(t);
  ok(findIn(mine(mid), leg.player.id).length === 1, "legacy loan not ended mid-season");
  const done = L.endLoans(t, { seasonEnd: true });
  ok(findIn(mine(done), leg.player.id).length === 0 && findIn(mine(done), "ghost_1").length === 0, "legacy loanees leave at season end");
  ok(findIn(teamOf(done, leg.parent.id), leg.player.id).length === 1, "traced parent gets him back once (no duplicate)");
  ok(done.mailbox.some((m) => /released/.test(m.body)), "untraceable parent: released, with a mail");

  console.log("== market order uses only what the scouts show");
  let m = await h.career("Premier League", "Tottenham");
  m = { ...m, staff: { ...(m.staff || {}), scout: null }, facilities: { ...(m.facilities || {}), scoutingNetwork: { level: 0 } } };
  const market = m.teams.filter((x) => x.id !== m.playerTeam).flatMap((x) => x.players.map((p) => ({ ...p, teamId: x.id }))).slice(0, 300);
  const byOvr = S.sortMarket(market, "overall", m);
  const mids = byOvr.map((p) => S.ratingRange(p, m).mid);
  ok(mids.every((v, i) => i === 0 || mids[i - 1] >= v), "OVR sort follows the shown band midpoints");
  const trueOrder = byOvr.map((p) => p.overall);
  ok(trueOrder.some((v, i) => i > 0 && trueOrder[i - 1] < v), "OVR sort is not the true-rating order");
  // The same order rebuilt from the labels a player can see
  const labelMid = (p) => { const [lo, hi = lo] = S.ratingRange(p, m).label.split('–').map(Number); return (lo + hi) / 2; };
  const fromLabels = [...market].sort((a, b) => labelMid(b) - labelMid(a) || S.valuationRange(a, m).mid - S.valuationRange(b, m).mid || String(a.name).localeCompare(String(b.name)));
  ok(fromLabels.map((p) => p.id).join() === byOvr.map((p) => p.id).join(), 'OVR order can be rebuilt from the shown labels alone');
  const byVal = S.sortMarket(market, "value", m);
  const vm = byVal.map((p) => S.valuationRange(p, m).mid);
  ok(vm.every((v, i) => i === 0 || vm[i - 1] <= v), "value sort follows the shown value band");
  ok(byVal.some((p, i) => i > 0 && byVal[i - 1].value > p.value), "value sort is not the true-value order");

  console.log("== asking price is the shown figure, never the hidden minimum");
  const pa = market.find((p) => p.value > 1e6);
  const r = S.valuationRange(pa, m);
  ok(S.askingPrice(pa, m) === r.hi && r.hi >= pa.value && r.lo <= pa.value, "asking price = top of the band, band contains the value");

  console.log("== permanent signing: the player is in exactly one squad");
  let b = await h.career("Premier League", "Tottenham");
  const buy = pickLoanee(b);
  const sellerBudget0 = teamOf(b, buy.parent.id).budget;
  const sellerSize0 = teamOf(b, buy.parent.id).players.length;
  b = gs.gameReducer(b, { type: "BUY_PLAYER", payload: { playerId: buy.player.id, player: buy.player, fee: 9e6 } });
  const everywhere = b.teams.flatMap((x) => findIn(x, buy.player.id).map(() => x.id));
  ok(everywhere.length === 1 && everywhere[0] === b.playerTeam, `bought player in exactly one squad (${everywhere.join(",")})`);
  ok(findIn(mine(b), buy.player.id)[0]?.teamId === b.playerTeam, "his teamId is now the manager's club");
  ok(teamOf(b, buy.parent.id).budget === sellerBudget0 + 9e6, "selling club paid the fee");
  // aiTransfers.sellerAfterSale: a replacement only when the squad or his line (MIN_PER_POSITION) runs short
  const AT = h.req("src/utils/aiTransfers.js");
  const lineLeft = teamOf(b, buy.parent.id).players.filter((p) => p.position === buy.player.position && !p.replacementFor).length;
  const shortLine = lineLeft < (AT.MIN_PER_POSITION[buy.player.position] ?? 0);
  ok(teamOf(b, buy.parent.id).players.length === sellerSize0 - (shortLine ? 0 : 1), `selling club one player down unless his line ran short (${shortLine ? "replaced" : "no replacement"})`);
  const again = gs.gameReducer(b, { type: "BUY_PLAYER", payload: { playerId: buy.player.id, player: buy.player, fee: 9e6 } });
  ok(again === b, "buying a player you already have does nothing");
  // A thin squad gets a generated replacement in the same position
  const thin = pickLoanee(b, new Set([buy.player.id]));
  const AI = h.req("src/utils/aiTransfers.js");
  b = { ...b, teams: b.teams.map((x) => (x.id === thin.parent.id ? { ...x, players: [x.players.find((p) => p.id === thin.player.id), ...x.players.filter((p) => p.id !== thin.player.id).slice(0, AI.MIN_AI_SQUAD - 1)] } : x)) };
  b = gs.gameReducer(b, { type: "BUY_PLAYER", payload: { playerId: thin.player.id, player: thin.player, fee: 5e6 } });
  const thinTeam = teamOf(b, thin.parent.id);
  ok(thinTeam.players.length === AI.MIN_AI_SQUAD, `thin squad kept at ${AI.MIN_AI_SQUAD} (${thinTeam.players.length})`);
  const rep = thinTeam.players.find((p) => p.replacementFor === thin.player.id);
  ok(rep && rep.position === thin.player.position && rep.teamId === thin.parent.id, "replacement in the same position");
  ok(b.teams.flatMap((x) => findIn(x, thin.player.id)).length === 1, "thin-squad signing also in exactly one squad");
  const ids = b.teams.flatMap((x) => x.players.map((p) => p.id));
  ok(new Set(ids).size === ids.length, "no player id appears twice anywhere");

  console.log("== rejected-bid hints never reveal figures");
  const hp = market.find((p) => p.value > 2e6);
  const hints = [0.3, 0.6, 0.85, 0.95, 1.1].map((k) => S.offerHint(Math.round(hp.value * k), hp, m));
  ok(hints.every((x) => x && !/\d|\$/.test(x)), `hints have no numbers: ${hints.join(" | ")}`);

  console.log("== old saves: a player listed at two clubs is cleaned up on load");
  {
    let d = await h.worldCareer("ENG1", "");
    const other = d.teams.find((t) => t.id !== d.playerTeam);
    const dup = other.players[0];
    d = { ...d, teams: d.teams.map((t) => (t.id === d.playerTeam ? { ...t, players: [...t.players, dup] } : t)) };
    const loaded = gs.gameReducer(gs.initialGameState, { type: A.LOAD_GAME, payload: d });
    ok(loaded.teams.filter((t) => findIn(t, dup.id).length).length === 1 && findIn(mine(loaded), dup.id).length === 1, "duplicate kept only at the manager's club");
  }

  console.log(fails ? `FAILS: ${fails}` : "all loan checks passed");
  if (fails) process.exitCode = 1;
})().catch((e) => { console.log(e.stack); process.exitCode = 1; });
