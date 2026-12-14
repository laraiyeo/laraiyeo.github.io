const { req, career } = require("./h");
(async () => {
  const gs = req("src/utils/gameState.js"); const O = req("src/utils/objectives.js");
  let s = await career();
  const w1 = O.leagueWealth(s.teams);
  const me = s.teams.find(t=>t.id===s.playerTeam);
  s = gs.gameReducer(s, { type: gs.gameActions.ADVANCE_SEASON });
  const w2 = O.leagueWealth(s.teams);
  const me2 = s.teams.find(t=>t.id===s.playerTeam);
  console.log((w1/1e6).toFixed(2), (w2/1e6).toFixed(2), me.players.slice(0,3).map(p=>p.wage), me2.players.slice(0,3).map(p=>p.name+":"+p.wage));
})();
