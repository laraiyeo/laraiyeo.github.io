const { req, career, playWeek } = require("./h");
(async () => {
  const gs = req("src/utils/gameState.js");
  const W = req("src/utils/weekFlow.js");
  const D = req("src/utils/dynamics.js");
  let s = await career("Premier League", "Everton");
  s = { ...s, managerTrust: 20 };
  s = playWeek(s).s;
  console.log("trust", s.managerTrust, "warned", s.boardWarnedSeason, "sacked", !!s.sacked, s.mailbox.slice(0, 3).map((m) => m.subject));
  // A win can lift trust back over the line, so keep the board unhappy until they act
  for (let i = 0; i < 6 && !s.sacked; i++) {
    s = { ...s, managerTrust: 0 };
    s = playWeek(s).s;
  }
  if (!s.sacked) throw new Error("never sacked at zero trust");
  console.log("sacked", JSON.stringify(s.sacked), "continue", JSON.stringify(W.getContinueAction(s)));
  const a = gs.gameReducer(s, { type: gs.gameActions.APPEAL_BOARD });
  console.log("appeal -> trust", a.managerTrust, "sacked", a.sacked, "used", a.secondChanceUsed);
  const j = gs.gameReducer(s, { type: gs.gameActions.TAKE_JOB, payload: { teamId: s.sacked.offers[0].teamId } });
  console.log("job -> team", j.teams.find((t) => t.id === j.playerTeam).name, "trust", j.managerTrust, "objectives", j.seasonObjectives.list.map((o) => o.label), "academy", j.teams.find((t) => t.id === j.playerTeam).academyPlayers.length);
  let k = j;
  for (let i = 0; i < 3; i++) k = playWeek(k).s;
  console.log("after 3 weeks", k.currentWeek, "trust", k.managerTrust, "sacked", !!k.sacked, "mood", D.teamMood(k.teams.find((t) => t.id === k.playerTeam)));
  // press conference
  const m = k.matches.find((x) => !x.played && (x.homeTeam === k.playerTeam || x.awayTeam === k.playerTeam));
  const qs = D.buildPressConference(k, m);
  console.log("press", qs.map((q) => q.question + " / " + q.answers.map((a) => a.text).join(" | ")));
  const p = gs.gameReducer(k, { type: gs.gameActions.PRESS_CONFERENCE, payload: { matchId: m.id, answers: qs.map((q) => ({ id: q.id, i: 0 })) } });
  console.log("press summary", p.dynamics.pressSummary, "boost", p.dynamics.pressBoost, "due?", D.pressDue(p, m));
})();
