const { req, career, playWeek } = require("./h");
(async () => {
  const gs = req("src/utils/gameState.js"); const O = req("src/utils/objectives.js"); const A = req("src/utils/awards.js");
  let s = await career();
  console.log("objectives", s.seasonObjectives.list.map(o => o.label + " | " + O.objectiveRewardText(o)));
  console.log("alts", s.seasonObjectives.alternatives.map(o => o.label));
  s = gs.gameReducer(s, { type: gs.gameActions.SWAP_OBJECTIVE, payload: { index: 2, altIndex: 0 } });
  console.log("after swap", s.seasonObjectives.list[2].label);
  let ended = false, w = 0; const t0 = Date.now();
  while (!ended && w++ < 60) { const r = playWeek(s); s = r.s; ended = r.ended; }
  console.log("weeks", w, "ms", Date.now() - t0, "income lines", s.weeklyReport.income.lines.map(l => l.label + ":" + (l.amount/1e6).toFixed(2)).join(", "));
  console.log("eval", O.evaluateAllObjectives(s).map(o => o.label + " => " + o.progress.display + " achieved " + o.progress.achieved + " pay " + o.progress.payout));
  const aw = A.computeSeasonAwards(s);
  for (const k of A.AWARD_ORDER) console.log(k, aw[k].slice(0,3).map(e => e.name + " (" + e.teamName + ") " + e.display).join(" ; "));
  const budBefore = s.teams.find(t => t.id === s.playerTeam).budget;
  s = gs.gameReducer(s, { type: gs.gameActions.ADVANCE_SEASON });
  console.log("budget", (budBefore/1e6).toFixed(1), "->", (s.teams.find(t => t.id === s.playerTeam).budget/1e6).toFixed(1), "review", JSON.stringify(s.lastSeasonReview).slice(0, 400));
  console.log("mails", s.mailbox.slice(0, 4).map(m => m.subject));
  console.log("new objectives s" + s.seasonObjectives.season, s.seasonObjectives.list.map(o => o.label));
  const withAwards = s.teams.flatMap(t => t.players).filter(p => p.awards?.length).length;
  console.log("players with awards", withAwards, "history", s.awardsHistory.length);
})();
