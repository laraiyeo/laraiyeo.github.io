// Must-read mail: week gating, read-all, and reply effects.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const W = h.req("src/utils/weekFlow.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };

(async () => {
  let s = await h.career("Premier League", "Tottenham");

  console.log("== week 1: no must-read yet");
  ok(W.pendingReplies(s).length === 0, "no pending reply in week 1");

  // Play into a week that generates must-read mail
  // (letters are paced — at most one every couple of weeks — so keep going until one lands)
  for (let i = 0; i < 3; i++) s = h.playWeek(s).s;
  for (let tries = 0; tries < 7; tries++) {
    if (tries) s = h.playWeek(s).s;
    s = gs.gameReducer(s, { type: A.ADVANCE_WEEK });
    // A random club event can outrank the mail gate, so clear it first
    if (s.pendingEvent) s = gs.gameReducer(s, { type: A.RESOLVE_EVENT, payload: { event: s.pendingEvent, choiceIndex: 0 } });
    if (W.pendingReplies(s).length) break;
  }

  console.log("== must-read generated");
  const pending = W.pendingReplies(s);
  ok(pending.length >= 1, `pending reply after advance (got ${pending.length})`);
  if (!pending.length) { console.log("FAILS", fails); return; }
  const m = pending[0];
  ok(m.requiresReply === true, "flagged requiresReply");
  ok(Array.isArray(m.choices) && m.choices.length >= 2, "has choices");
  ok(!m.answered, "not answered");

  console.log("== Continue is gated");
  const act = W.getContinueAction(s);
  ok(act.type === "mail", `continue action is mail (got ${act.type})`);
  ok(act.mailId === m.id, "points at the blocking mail");

  console.log("== answering clears the gate");
  const trust0 = s.managerTrust;
  const morale0 = s.teams.find((t) => t.id === s.playerTeam).players.reduce((a, p) => a + (p.morale ?? 75), 0);
  s = gs.gameReducer(s, { type: A.ANSWER_MAIL, payload: { id: m.id, answer: m.choices[0].label } });
  ok(W.pendingReplies(s).length === 0, "gate cleared after reply");
  const after = s.mailbox.find((x) => x.id === m.id);
  ok(after.answered === m.choices[0].label, "answer recorded");
  ok(after.read === true, "marked read");
  const eff = m.choices[0].effect || {};
  if (eff.trust) ok(s.managerTrust === trust0 + eff.trust, `trust moved ${eff.trust}`);
  if (eff.morale) {
    const morale1 = s.teams.find((t) => t.id === s.playerTeam).players.reduce((a, p) => a + (p.morale ?? 75), 0);
    ok(morale1 !== morale0, "morale moved");
  }
  const act2 = W.getContinueAction(s);
  ok(act2.type !== "mail", `continue no longer blocked (got ${act2.type})`);

  console.log("== read all keeps answers");
  const before = s.mailbox.filter((x) => x.answered).length;
  s = gs.gameReducer(s, { type: A.MARK_ALL_MAIL_READ });
  ok(s.mailbox.every((x) => x.read), "everything read");
  ok(s.mailbox.filter((x) => x.answered).length === before, "answers preserved");

  console.log("== reload of the same week does not duplicate");
  const n = s.mailbox.filter((x) => x.id === m.id).length;
  const again = h.playWeek(s).s;
  ok(again.mailbox.filter((x) => x.id === m.id).length === n, "no duplicate must-read");

  console.log("== a season of mail keeps the inbox bounded");
  let t = await h.career("Premier League", "Tottenham");
  for (let i = 0; i < 12; i++) {
    t = h.playWeek(t).s;
    W.pendingReplies(t).forEach((p) => { t = gs.gameReducer(t, { type: A.ANSWER_MAIL, payload: { id: p.id, answer: p.choices[0].label } }); });
  }
  ok(t.mailbox.length <= 200, `mailbox bounded (${t.mailbox.length})`);
  ok(W.pendingReplies(t).length <= 1, `at most one outstanding gate (${W.pendingReplies(t).length})`);

  console.log(fails ? `FAILS: ${fails}` : "all mail checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(2); });
