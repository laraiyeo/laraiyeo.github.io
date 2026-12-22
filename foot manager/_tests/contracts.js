// Player contracts (contracts.js): the "deals ending this summer" mail, the
// renew choices, single renewals, free transfers at the season close (with a
// squad floor), automatic AI renewals and the released players' market fee.
const h = require("./h");
const { req } = h;

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

(async () => {
  const gs = req("src/utils/gameState.js");
  const C = req("src/utils/contracts.js");
  const W = req("src/utils/weekFlow.js");
  const SC = req("src/utils/scouting.js");
  const A = gs.gameActions;
  const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
  const setContracts = (s, fn) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, players: t.players.map(fn) } : t)) });

  let s = await h.career("Premier League", "Everton");
  const sL = W.getSeasonLength(s);
  // Five players in the last year of their deal, one of them unhappy
  const picks = [...mine(s).players].filter((p) => p.position !== "GK" && !p.isLoan).sort((a, b) => b.overall - a.overall);
  const exp = [picks[0], picks[3], picks[picks.length - 5], picks[picks.length - 3], picks[picks.length - 1]].map((p) => p.id);
  s = setContracts(s, (p) => (exp.includes(p.id) ? { ...p, contract: 1, morale: p.id === exp[4] ? 20 : 70, retiring: undefined } : { ...p, contract: Math.max(2, p.contract || 2) }));

  console.log("== terms");
  const star = mine(s).players.find((p) => p.id === exp[0]);
  const t0 = C.renewalTerms(s, star);
  ok(t0.willing && t0.wage >= star.wage && t0.years >= 1, `the best player asks ≥ his wage (${star.wage} → ${t0.wage}) for ${t0.years} years`);
  ok(!C.renewalTerms(s, mine(s).players.find((p) => p.id === exp[4])).willing, "an unhappy player (morale 20) won't talk");
  ok(C.contractYearsFor(34) === 1 && C.contractYearsFor(21) === 4, "veterans sign for a year, youngsters for four");

  console.log("== the mail, eight weeks before the end");
  ok(C.contractsWeek({ ...s, currentWeek: sL - 10 }) === s || !(C.contractsWeek({ ...s, currentWeek: sL - 10 }).mailbox || []).some((m) => m.data?.kind === "contracts"), "no mail before then");
  let m8 = C.contractsWeek({ ...s, currentWeek: sL - 8 });
  const mail = m8.mailbox.find((m) => m.data?.kind === "contracts");
  ok(mail && mail.requiresReply && mail.choices.length === 3 && mail.data.players.length === 5, `must-reply mail with 3 choices listing the 5 expiring deals ("${mail?.subject}")`);
  ok(!/undefined|NaN/.test(mail.body), "mail text is clean");
  ok(C.contractsWeek(m8) === m8, "once a season");
  ok(mine(m8).players.filter((p) => exp.includes(p.id)).every((p) => p.contractTalk?.warned), "the listed players are flagged as told");

  console.log("== answering: key players / everyone / nobody");
  const answer = (st, label) => gs.gameReducer(st, { type: A.ANSWER_MAIL, payload: { id: mail.id, answer: label } });
  const key = answer(m8, "Renew the key players");
  const kp = (id) => mine(key).players.find((p) => p.id === id);
  ok(kp(exp[0]).contract > 1 && kp(exp[0]).wage >= star.wage, "key: the best player renewed on his terms");
  ok(kp(exp[4]).contract === 1, "key: the unhappy one didn't sign");
  ok(key.mailbox.find((m) => m.id === mail.id).answered && W.pendingReplies(key).every((m) => m.id !== mail.id), "the mail is answered and no longer blocks the week");
  const all = answer(m8, "Renew everyone who's willing");
  ok(exp.slice(0, 4).every((id) => mine(all).players.find((p) => p.id === id).contract > 1), "all: every willing player renewed");
  const none = answer(m8, "Let them all go");
  ok(exp.every((id) => mine(none).players.find((p) => p.id === id).contract === 1), "none: nobody renewed (yet)");

  console.log("== single renewal (RENEW_CONTRACT)");
  const r1 = gs.gameReducer(s, { type: A.RENEW_CONTRACT, payload: { playerId: exp[1] } });
  ok(mine(r1).players.find((p) => p.id === exp[1]).contract >= 2, "RENEW_CONTRACT extends his deal");
  ok(gs.gameReducer(s, { type: A.RENEW_CONTRACT, payload: { playerId: exp[4] } }) === s, "an unwilling player can't be renewed");

  console.log("== season close: free transfers, AI renewals");
  const C0 = req("src/utils/contracts.js");
  const before = mine(none).players.length;
  const out = C0.expireContracts({ ...none, currentWeek: sL });
  const left = before - mine(out).players.length;
  ok(left === 5, `the 5 warned, unrenewed players left on a free (${left})`);
  ok(exp.every((id) => (out.freeAgents || []).some((p) => p.id === id && p.released && p.teamId == null)), "…and are free agents");
  ok(exp.every((id) => out.retiredIds.includes(String(id))), "…the database market stops listing them at the club");
  ok(out.mailbox[0].data?.kind === "contractsOut" && /left on a free/.test(out.mailbox[0].subject), `a mail says who left ("${out.mailbox[0].subject}")`);
  const fa = out.freeAgents.find((p) => p.id === exp[0]);
  const feeFree = SC.askingPrice(fa, out);
  const feeClub = SC.askingPrice({ ...fa, released: null, teamId: "x" }, out);
  ok(feeFree > 0 && feeFree < feeClub * 0.5, `a released player only asks a signing-on fee (${feeFree} vs ${feeClub} at a club)`);
  // AI clubs renew automatically
  const ai = out.teams.find((t) => t.id !== out.playerTeam);
  const aiState = { ...none, teams: none.teams.map((t) => (t.id === ai.id ? { ...t, players: t.players.map((p) => ({ ...p, contract: 1, retiring: undefined })) } : t)) };
  const aiOut = C0.expireContracts(aiState);
  ok(aiOut.teams.find((t) => t.id === ai.id).players.every((p) => p.contract >= 2), "AI clubs renew every expiring deal");
  // Never warned (old save): one-year extension instead of walking out
  const quiet = C0.expireContracts({ ...s, currentWeek: sL });
  ok(mine(quiet).players.length === mine(s).players.length && exp.every((id) => mine(quiet).players.find((p) => p.id === id).contract === 2), "unwarned players sign a one-year extension");
  // Squad floor: everyone expiring and let go → the squad keeps 18 and 2 keepers
  let thin = setContracts(s, (p) => ({ ...p, contract: 1, morale: 70, retiring: undefined }));
  thin = C.contractsWeek({ ...thin, currentWeek: sL - 8 });
  const tm = thin.mailbox.find((m) => m.data?.kind === "contracts");
  thin = gs.gameReducer(thin, { type: A.ANSWER_MAIL, payload: { id: tm.id, answer: "Let them all go" } });
  const floor = C0.expireContracts({ ...thin, currentWeek: sL });
  ok(mine(floor).players.length === C.MIN_SQUAD && mine(floor).players.filter((p) => p.position === "GK").length >= 2, `squad never below ${C.MIN_SQUAD} with 2 keepers (${mine(floor).players.length})`);

  console.log("== through the real rollover");
  const rolled = await h.nextSeason({ ...none, currentWeek: sL });
  // (the pre-season round may already have seen a club sign him from the pool, aiTransfers.js)
  const signedBy = rolled.teams.find((t) => t.id !== rolled.playerTeam && t.players.some((p) => p.id === exp[0]));
  ok(exp.every((id) => !mine(rolled).players.some((p) => p.id === id)) && ((rolled.freeAgents || []).some((p) => p.id === exp[0]) || !!signedBy), `ADVANCE_SEASON: unrenewed players gone, in the free-agent pool${signedBy ? ` (or already signed: ${signedBy.name})` : ""}`);
  ok(mine(rolled).players.every((p) => p.isLoan || p.contract >= 1), "nobody at the club is on a 0-year deal");
  ok(rolled.teams.every((t) => t.players.every((p) => p.contract == null || p.contract >= 1)), "nobody in the league is on a 0-year deal");

  console.log(fails ? `${fails} FAILED` : "all contract checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
