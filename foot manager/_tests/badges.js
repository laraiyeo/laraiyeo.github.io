const { req, career, playWeek } = require("./h");
(async () => {
  const B = req("src/utils/badgeSystem.js");
  let s = await career();
  for (let w = 0; w < 20; w++) s = playWeek(s).s;
  let user = 0, ai = 0, stale = 0, total = 0; const statSample = {};
  for (const t of s.teams) for (const p of t.players) {
    const n = Object.keys(p.badges || {}).length; total++;
    if (t.id === s.playerTeam) user += n; else ai += n;
    const clone = JSON.parse(JSON.stringify(p)); const nb = B.updatePlayerBadges(clone); if (nb.length) stale++;
  }
  const me = s.teams.find(t => t.id === s.playerTeam);
  const st = me.players.find(p => p.name.includes("Solanke")).statistics[1];
  const aiP = s.teams.find(t => t.id !== s.playerTeam).players[5]; 
  console.log({ user, ai, stale, total });
  console.log("solanke", JSON.stringify(st).slice(0, 600));
  console.log("ai", aiP.name, JSON.stringify(aiP.statistics[1]).slice(0, 400));
})();
