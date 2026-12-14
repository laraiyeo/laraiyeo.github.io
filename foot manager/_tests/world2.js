const { req, playWeek, worldCareer, nextSeason } = require("./h");
const W = req("src/utils/world.js");
(async () => {
  let s = await worldCareer("ENG2", "Leicester", false);
  const me = s.teams.find(t => t.id === s.playerTeam);
  console.log("team", me.name, me.players.length, me.players.slice(0,3).map(p=>p.name).join(", "), "logo:", JSON.stringify(me.teamLogoUrl));
  console.log("league teams", s.teams.length, "world leagues", Object.keys(s.world.leagues).length, "user", s.world.userLeague, "teams in world", Object.keys(s.world.teams).length);
  console.log("ENG1 sample", s.world.leagues.ENG1.teams.slice(0,5).map(id=>s.world.teams[id].name).join(", "));
  // boost my team so we likely get promoted
  s = { ...s, teams: s.teams.map(t => t.id === s.playerTeam ? { ...t, players: t.players.map(p => ({ ...p, overall: Math.min(99, p.overall + 14), pace: p.pace+14, shooting: p.shooting+14, passing: p.passing+14, defending: p.defending+14, dribbling: p.dribbling+14, physical: p.physical+14 })) } : t) };
  let weeks = 0, t0 = Date.now();
  for (;;) { const r = playWeek(s); s = r.s; weeks++; if (r.ended || weeks > 60) break; }
  console.log("weeks", weeks, "ms", Date.now()-t0, "ENG1 played", s.world.leagues.ENG1.played, "ESP3 played", s.world.leagues.ESP3.played);
  const tbl = W.userLeagueRows(s); console.log("final pos", tbl.findIndex(r => r.id === s.playerTeam)+1, tbl.slice(0,3).map(r=>`${r.name} ${r.pts}`).join(" | "));
  const plan = W.planRollover(s);
  console.log("plan", plan.userMove, plan.newUserLeague, "in", plan.incoming.map(id => plan.world.teams[id].name), "out", plan.outgoing.length);
  const before = s.budget;
  s = await nextSeason(s);
  console.log("season", s.currentSeason, "league", s.leagueData.leagueName, s.leagueData.level, "teams", s.teams.length, "matches", s.matches.length, "userLeague", s.world.userLeague);
  console.log("incoming squads", s.teams.filter(t => plan.incoming.includes(t.id)).map(t => `${t.name}:${t.players.length}`).join(", "));
  console.log("ENG1 count", s.world.leagues.ENG1.teams.length, "ENG2", s.world.leagues.ENG2.teams.length, "ENG3", s.world.leagues.ENG3.teams.length);
  console.log("history", JSON.stringify(s.world.history[0].moves.slice(0,2)));
  console.log("mail", s.mailbox.slice(0,3).map(m => m.subject + ": " + m.body.slice(0,140)).join("\n"));
  console.log("dest", JSON.stringify(s.leagueData.destinations.map(d=>[d.destination, d.position_start, d.position_end])));
  // dup player ids?
  const ids = s.teams.flatMap(t => t.players.map(p => p.id)); console.log("dup ids", ids.length - new Set(ids).size);
  for (let i = 0; i < 3; i++) s = playWeek(s).s;
  console.log("s2 week", s.currentWeek, "ok");
})().catch(e=>console.log(e.stack));
