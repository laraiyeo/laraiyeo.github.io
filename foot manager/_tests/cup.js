const { req, career, playWeek } = require("./h");
(async () => {
  const gs = req("src/utils/gameState.js");
  const C = req("src/utils/cup.js");
  const D = req("src/utils/dynamics.js");
  const W = req("src/utils/weekFlow.js");
  let s = await career("Premier League", "Everton");
  const ov = C.cupOverview(s);
  console.log("cup", ov.name, ov.rounds.map((r) => `${r.name}@w${r.week}:${r.matchIds.length}t/${r.byes.length}b`).join(" | "));
  console.log("season length", W.getSeasonLength(s), "user cup matches", s.matches.filter((m) => m.isCup && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam)).length);
  let ended = false, w = 0, userCupGames = 0, doubleWeeks = 0;
  const budget0 = s.teams.find((t) => t.id === s.playerTeam).budget;
  while (!ended && w++ < 60) {
    const before = s.matches.filter((m) => m.played).length;
    const mine = s.matches.filter((m) => m.week === s.currentWeek && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam));
    if (mine.length > 1) doubleWeeks++;
    userCupGames += mine.filter((m) => m.isCup).length;
    const r = playWeek(s);
    s = r.s;
    ended = r.ended;
    // talk to a random player every 4 weeks
    if (w % 4 === 0) {
      const p = s.teams.find((t) => t.id === s.playerTeam).players[w % 10];
      s = gs.gameReducer(s, { type: gs.gameActions.PLAYER_TALK, payload: { playerId: p.id, talkId: w % 8 === 0 ? "playing_time" : "praise" } });
    }
  }
  const cupMs = s.matches.filter((m) => m.isCup);
  console.log("weeks", w, "doubleWeeks", doubleWeeks, "userCupGames", userCupGames, "cup played", cupMs.filter((m) => m.played).length, "/", cupMs.length, "unplayed:", cupMs.filter((m) => !m.played).map((m) => m.round + "@" + m.week).join(","));
  const fin = C.cupOverview(s);
  console.log("winner", s.teams.find((t) => t.id === fin.winner)?.name, "history", JSON.stringify(s.cupHistory));
  console.log("shootouts", cupMs.filter((m) => m.shootout).length, "user exit", fin.userExitRound, "alive", fin.userAlive);
  const me = s.teams.find((t) => t.id === s.playerTeam);
  console.log("league played per team", s.league.map((e) => e.played).join(","));
  console.log("pos", s.league.findIndex((e) => e.teamId === s.playerTeam) + 1, "moodHist", s.dynamics.history.map((h) => h.mood).join(","));
  console.log("mood", D.teamMood(me), "morale range", Math.min(...me.players.map((p) => p.morale)), Math.max(...me.players.map((p) => p.morale)));
  console.log("promises", JSON.stringify(s.dynamics.promises.map((p) => [p.playerName, p.type, p.status, p.progress])));
  console.log("requests", s.dynamics.requests, "fanMood", s.dynamics.fanMood.toFixed(2));
  console.log("cup/dyn mails", s.mailbox.filter((m) => m.type === "cup" || m.type === "dynamics").slice(0, 8).map((m) => m.subject));
  console.log("cup finance", s.finances.filter((f) => /Cup|Pokal|Copa/.test(f.description)).map((f) => f.description + " " + (f.amount / 1e6).toFixed(2)));
  s = gs.gameReducer(s, { type: gs.gameActions.ADVANCE_SEASON });
  const ov2 = C.cupOverview(s);
  console.log("season", s.currentSeason, "new cup", ov2.season, ov2.rounds[0].week, ov2.rounds[0].matchIds.length, "matches", s.matches.length, "cup", s.matches.filter((m) => m.isCup).length);
  // second season, a few weeks
  for (let i = 0; i < 8; i++) s = playWeek(s).s;
  console.log("s2 week", s.currentWeek, "cup played", s.matches.filter((m) => m.isCup && m.played).length);
})();

