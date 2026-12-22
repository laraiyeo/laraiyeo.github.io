// Staff renewals at a chosen pay rise, the interactive "contracts ended" mail,
// sponsor bubbles, interview reports with an offer from the mail, three-week
// mail housekeeping, old-mail fallbacks and the inbox preview line.
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "@expo/vector-icons") return path.join(stubDir, "icons.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js"); // kit pictures (KitView)
  if (/components[\\/]UI$/.test(req) || req === "./UI") return path.join(stubDir, "ui.js");
  return origResolve.call(this, req, parent, ...rest);
};

const React = require("react");
// Views call plain function components outside a renderer: give them state
React.useState = (init) => [typeof init === "function" ? init() : init, () => {}];

const gs = h.req("src/utils/gameState.js");
const SS = h.req("src/utils/staffSystem.js");
const MS = h.req("src/utils/mailSettings.js");
const MR = h.req("src/utils/mailReport.js");
const MD = h.req("src/components/MailDetail.js");
const SR = h.req("src/components/StaffRenew.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};
function render(el, depth = 0) {
  if (depth > 60 || el == null || typeof el === "boolean") return 0;
  if (Array.isArray(el)) return el.reduce((n, x) => n + render(x, depth + 1), 0);
  if (typeof el !== "object") return 1;
  const { type, props } = el;
  if (typeof type === "function" && !(type.prototype && type.prototype.isReactComponent)) return 1 + render(type(props || {}), depth + 1);
  return 1 + render(props?.children, depth + 1) + render(props?.right, depth + 1);
}
const renders = (data, state, label, mail) => {
  try {
    const n = render(React.createElement(MD.MailDataView, { data, state, dispatch: () => {}, nav: () => {}, mail }));
    ok(n > 5, `${label}: view rendered (${n} nodes)`);
  } catch (e) {
    ok(false, `${label}: render threw ${e.stack.split("\n").slice(0, 3).join(" | ")}`);
  }
};
const budget = (s) => s.teams.find((t) => t.id === s.playerTeam).budget;

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  const roles = Object.keys(s.staff || {}).filter((r) => s.staff[r]);
  ok(roles.length >= 3, `career starts with staff (${roles.length})`);

  console.log("== renewal terms");
  const role0 = roles[0];
  const m0 = { ...s.staff[role0], role: role0 };
  const offers = SS.RENEW_RAISES.map((r) => SS.renewOffer(m0, r, 2));
  ok(offers.every((o, i) => Math.abs(o.wage - Math.round((m0.wage * (1 + SS.RENEW_RAISES[i])) / 100) * 100) < 1), `wages +5/7.5/10% (${offers.map((o) => o.wage)} from ${m0.wage})`);
  ok(SS.raiseLabel(0.075) === "+7.5%" && SS.raiseLabel(0.05) === "+5%" && SS.raiseLabel(0.1) === "+10%", "rise labels");
  const mid = { ...m0, morale: 50, character: "Steady", rating: 80 };
  const ch = SS.RENEW_RAISES.map((r) => SS.renewChance(s, mid, r, 2));
  ok(ch[0] < ch[1] && ch[1] < ch[2], `bigger rise, likelier yes (${ch.map((x) => x.toFixed(2))})`);
  ok(SS.renewChance(s, { ...m0, morale: 20 }, 0.05, 2) < SS.renewChance(s, { ...m0, morale: 90 }, 0.05, 2), "unsettled staff harder to keep");
  ok(SS.renewChance(s, { ...m0, character: "Loyal" }, 0.05, 2) > SS.renewChance(s, { ...m0, character: "Mercenary" }, 0.05, 2), "loyal easier than mercenary");
  const a1 = SS.renewAnswer(s, m0, 0.05, 2);
  const a2 = SS.renewAnswer(s, m0, 0.05, 2);
  ok(a1.ok === a2.ok, "the answer is fixed for the same offer");
  ok(SS.renewOffer(m0, 0.05, 1).fee < SS.renewOffer(m0, 0.05, 3).fee, "longer deal, bigger signing fee");

  console.log("== STAFF_RENEW at a rise (Office / Staff screen)");
  let renewed = false;
  for (const r of SS.RENEW_RAISES) {
    const m = { ...s.staff[role0], role: role0 };
    if (SS.renewBlock(s, m, r)) continue;
    const pred = SS.renewAnswer(s, m, r, 3);
    const b0 = budget(s);
    s = R(s, { type: A.STAFF_RENEW, payload: { role: role0, raise: r, years: 3 } });
    if (pred.ok) {
      ok(s.staff[role0].wage === pred.offer.wage && s.staff[role0].contract === 3, `signed at ${SS.raiseLabel(r)}: ${s.staff[role0].wage}/wk, 3 yrs`);
      ok(budget(s) === b0 - pred.offer.fee, "signing fee paid");
      renewed = true;
      break;
    }
    ok(s.staff[role0].renewTalks?.refusedAt === r, `refusal at ${SS.raiseLabel(r)} noted`);
    ok(!!SS.renewBlock(s, s.staff[role0], r), "can't offer the same again");
    ok(s.staff[role0].wage === m.wage, "wage unchanged after a no");
  }
  console.log(`  ${renewed ? "renewed" : "refused every rise"}`);
  // Forced refusal: a 5% offer the member turns down rules out 5% only
  const tough = { ...s.staff[roles[1]], role: roles[1], renewTalks: { season: s.currentSeason, refusedAt: 0.05 } };
  ok(SS.renewBlock(s, tough, 0.05) && !SS.renewBlock(s, tough, 0.075), "refused 5% blocks 5% only");
  ok(!SS.renewBlock({ ...s, currentSeason: s.currentSeason + 1 }, tough, 0.05), "talks reset next season");
  // Picker renders (with refusal note)
  try {
    const n = render(React.createElement(SR.RenewPicker, { state: s, member: tough, budget: 1e9, onOffer: () => {}, onCancel: () => {} }));
    ok(n > 20, `renew picker renders (${n})`);
  } catch (e) {
    ok(false, `renew picker threw ${e.message}`);
  }

  console.log("== sponsor signed mail");
  const offer = (s.sponsorOffers || []).find((o) => o.slot === "sleeve") || (s.sponsorOffers || [])[0];
  s = R(s, { type: A.SIGN_SPONSOR_OFFER, payload: { offerId: offer.id } });
  const signed = s.mailbox.find((m) => m.data?.kind === "sponsorSigned");
  ok(signed && signed.data.sponsors[0].name === offer.name && signed.data.sponsors[0].slotName, "sponsor signed mail carries the deal");
  if (signed) renders(signed.data, s, "sponsorSigned", signed);
  ok(/\S/.test(MR.mailPreview(signed)) && MR.mailPreview(signed).includes(offer.name), `preview: ${MR.mailPreview(signed)}`);

  console.log("== interview report in the mail");
  const cand = s.staffMarket.find((c) => !c.interviewed && !c.offer);
  s = R(s, { type: A.BOOK_INTERVIEW, payload: { candidateId: cand.id } });
  s = h.playWeek(s).s;
  const iv = s.mailbox.find((m) => m.data?.kind === "staffInterview" && m.data.candidateId === cand.id);
  ok(iv && iv.data.candidate.name === cand.name && iv.data.candidate.role === cand.role, "interview mail carries the candidate");
  ok(iv && MS.isPendingMail(iv, s), "interviewed candidate on the market: pending");
  if (iv) renders(iv.data, s, "staffInterview (open)", iv);
  s = R(s, { type: A.MAKE_STAFF_OFFER, payload: { candidateId: cand.id, offer: { wageMult: 1, contract: 2, promise: "none" } } });
  ok(s.staffMarket.find((c) => c.id === cand.id)?.offer, "offer made (same action as the Office)");
  ok(iv && !MS.isPendingMail(iv, s), "offer made: no longer pending");
  if (iv) renders(iv.data, s, "staffInterview (offered)", iv);
  const oldIv = { ...iv, data: undefined };
  ok(MR.dataForMail(oldIv, s)?.kind === "staffInterview", "old interview mail rebuilds from the shortlist");

  console.log("== contracts and deals that end at the season's close");
  const [rA, rB] = roles.filter((r) => r !== role0).slice(0, 2);
  s = { ...s, staff: { ...s.staff, [rA]: { ...s.staff[rA], contract: 1 }, [rB]: { ...s.staff[rB], contract: 1 } } };
  const deal = s.sponsors.find((x) => x.name === offer.name);
  s = { ...s, sponsors: s.sponsors.map((x) => (x === deal ? { ...x, seasonsLeft: 1 } : x)) };
  const nameA = s.staff[rA].name;
  s = R(s, { type: A.ADVANCE_SEASON });
  ok(!s.staff[rA] && !s.staff[rB], "expired staff leave their chairs");
  const exp = s.mailbox.find((m) => m.data?.kind === "staffExpired");
  ok(exp && exp.data.staff.length >= 2 && exp.data.staff.every((m) => m.role && m.wage), "staff-expiry mail carries every member with role and wage");
  ok(exp && MS.isPendingMail(exp, s), "undecided: pending");
  ok(exp && MR.mailPreview(exp).includes("to decide"), `preview: ${exp && MR.mailPreview(exp)}`);
  if (exp) renders(exp.data, s, "staffExpired", exp);
  const spx = s.mailbox.find((m) => m.data?.kind === "sponsorExpired");
  ok(spx && spx.data.sponsors.some((x) => x.name === offer.name), "sponsor-expiry mail lists the firm");
  if (spx) renders(spx.data, s, "sponsorExpired", spx);

  // Let one go, renew the other
  const mA = exp.data.staff.find((m) => m.role === rA);
  const mB = exp.data.staff.find((m) => m.role === rB);
  s = R(s, { type: A.STAFF_EXPIRED_DECISION, payload: { mailId: exp.id, staffId: SS.expiredKey(mA), decision: "release" } });
  let live = s.mailbox.find((m) => m.id === exp.id);
  ok(live.data.decisions[SS.expiredKey(mA)]?.status === "released" && !s.staff[rA], `${nameA} let go`);
  let outcome = null;
  for (const r of SS.RENEW_RAISES) {
    live = s.mailbox.find((m) => m.id === exp.id);
    const m = live.data.staff.find((x) => SS.expiredKey(x) === SS.expiredKey(mB));
    if (SS.renewBlock(s, m, r)) continue;
    const pred = SS.renewAnswer(s, m, r, 2, { expired: true });
    const b0 = budget(s);
    s = R(s, { type: A.STAFF_EXPIRED_DECISION, payload: { mailId: exp.id, staffId: SS.expiredKey(mB), decision: "renew", raise: r, years: 2 } });
    live = s.mailbox.find((m) => m.id === exp.id);
    const dec = live.data.decisions[SS.expiredKey(mB)];
    if (pred.ok) {
      ok(dec?.status === "renewed" && s.staff[rB]?.wage === pred.offer.wage && s.staff[rB]?.contract === 2, `back in the chair at ${SS.raiseLabel(r)}`);
      ok(budget(s) === b0 - pred.offer.fee, "fee paid");
      outcome = "renewed";
      break;
    }
    if (r === SS.RENEW_RAISES[SS.RENEW_RAISES.length - 1]) {
      ok(dec?.status === "refused" && !s.staff[rB], "refused the top rise: gone");
      outcome = "refused";
    } else ok(!dec, `refused ${SS.raiseLabel(r)}: can still offer more`);
  }
  console.log(`  second member: ${outcome}`);
  // Let the rest go
  for (const m of SS.expiredUndecided(s.mailbox.find((x) => x.id === exp.id))) s = R(s, { type: A.STAFF_EXPIRED_DECISION, payload: { mailId: exp.id, staffId: SS.expiredKey(m), decision: "release" } });
  live = s.mailbox.find((m) => m.id === exp.id);
  ok(!MS.isPendingMail(live, s), "everyone decided: not pending");
  renders(live.data, s, "staffExpired (decided)", live);
  // A chair filled since can't be renewed into
  const filledState = { ...s, staff: { ...s.staff, [rA]: { ...mA, id: "someone_else", name: "New Person" } } };
  ok(SS.expiredStaffDecision(filledState, { mailId: exp.id, staffId: "x", decision: "renew", raise: 0.1 }) === filledState, "unknown member: nothing happens");

  console.log("== old mail without payloads");
  const oldStaff = MR.dataForMail({ id: "mail_staff_left_1_2", type: "staff", body: "Ana Silva (Head Coach), Joe Berg (Physio) left the club. Renew contracts in the Staff screen before the summer to keep people." }, s);
  ok(oldStaff?.kind === "staffExpired" && oldStaff.legacy && oldStaff.staff.length === 2 && oldStaff.staff[1].roleName === "Physio", "old staff-expiry mail: names and roles");
  if (oldStaff) renders(oldStaff, s, "staffExpired (legacy)");
  const oldSp = MR.dataForMail({ id: "mail_sponsor_expired_1_2", type: "sponsor", body: "NovaBank (Main Shirt Sponsor), Apex Energy (Pitch Board 3) ended. New offers are waiting in Sponsors." }, s);
  ok(oldSp?.kind === "sponsorExpired" && oldSp.sponsors.length === 2 && oldSp.sponsors[1].slotName === "Pitch Board 3", "old sponsor-expiry mail: firms and spaces");
  if (oldSp) renders(oldSp, s, "sponsorExpired (legacy)");

  console.log("== three-week housekeeping");
  const W = s.currentWeek;
  const mk = (id, week, extra = {}) => ({ id, subject: id, body: "x", type: "general", read: true, week, season: s.currentSeason, ...extra });
  let t = {
    ...s,
    mailbox: [
      mk("fresh", W),
      mk("two_weeks", W - 2),
      mk("old", W - 3),
      mk("old_reply", W - 5, { requiresReply: true, choices: [{ label: "A" }] }),
      mk("old_answered", W - 5, { requiresReply: true, choices: [{ label: "A" }], answered: "A" }),
      { id: "nostamp", subject: "n", body: "", type: "general" },
    ],
  };
  ok(MS.mailAgeWeeks(t.mailbox[2], t) === 3, "age in weeks");
  ok(MS.mailAgeWeeks({ week: 37, season: t.currentSeason - 1 }, { ...t, currentWeek: 1 }) <= 3, "age across a season boundary");
  const kept = MS.pruneOldMail(t).map((m) => m.id);
  ok(kept.includes("fresh") && kept.includes("two_weeks") && !kept.includes("old"), `old mail goes (${kept})`);
  ok(kept.includes("old_reply") && !kept.includes("old_answered"), "pending decisions stay, answered ones go");
  ok(kept.includes("nostamp"), "mail without a stamp is kept");
  ok(MS.pruneOldMail({ ...t, mailbox: [mk("old_exp", W - 9, { data: live.data })] }).length === 0, "decided staff-expiry mail goes when old");
  ok(MS.pruneOldMail({ ...t, mailbox: [mk("old_exp", W - 9, { data: { ...exp.data, decisions: {} } })] }).length === 1, "undecided staff-expiry mail stays");
  // Through the reducer: the week moving on clears it
  ok(MS.getMailSettings(t).autoDelete === true, "auto-delete on by default (old saves too)");
  // (the harness answers must-read mail as it plays, so an undecided staff mail stands in)
  const t2 = h.playWeek({ ...t, mailbox: [...t.mailbox, mk("old_pending", W - 9, { data: { ...live.data, decisions: {} } })] }).s;
  console.log(`  week ${W} -> ${t2.currentWeek}; kept ${t2.mailbox.filter((m) => ["old", "old_pending", "fresh"].includes(m.id)).map((m) => m.id)}`);
  ok(t2.currentWeek !== W && !t2.mailbox.some((m) => m.id === "old") && t2.mailbox.some((m) => m.id === "old_pending") && t2.mailbox.some((m) => m.id === "fresh"), "advancing the week prunes");
  let off = R(t, { type: "UPDATE_MAIL_SETTINGS", payload: { autoDelete: false } });
  ok(MS.getMailSettings(off).autoDelete === false, "setting can be turned off");
  off = h.playWeek(off).s;
  ok(off.mailbox.some((m) => m.id === "old"), "switched off: nothing pruned");
  const same = R(t, { type: A.MARK_ALL_MAIL_READ });
  ok(same.mailbox.some((m) => m.id === "old"), "no pruning without a week change");

  console.log(fails ? `FAILED: ${fails}` : "staff_mail: all good");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
