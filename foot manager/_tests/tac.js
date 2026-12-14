const { req, career } = require("./h");
(async () => {
  const E = req("src/engine/liveMatchEngine.js"); const T = req("src/utils/tactics.js");
  const s = await career();
  const me = s.teams.find(t => t.id === s.playerTeam);
  const opp = s.teams.find(t => t.name.includes("Wolves")) || s.teams[15];
  const run = (label, tactics, n = 300) => {
    let w=0,d=0,l=0,gf=0,ga=0,sh=0,co=0,off=0,fo=0,ye=0,fit=0;
    for (let i=0;i<n;i++) {
      const m = E.createLiveMatch({ match: { id: 1, week: 1 }, homeTeam: { ...me, tactics }, awayTeam: opp, playerTeamId: me.id, seed: i*7919+3 });
      E.simulateToEnd(m);
      const a=m.score.home,b=m.score.away; gf+=a; ga+=b; if(a>b)w++; else if(a===b)d++; else l++;
      sh+=m.stats.shots[0]; co+=m.stats.corners[0]; off+=m.stats.offsides[1]; fo+=m.stats.fouls[0]; ye+=m.stats.yellowCards[0];
      fit += m.home.onPitch.reduce((t,p)=>t+m.home.fitness[p.id],0)/m.home.onPitch.length;
    }
    console.log(label.padEnd(16), `W${(w/n*100).toFixed(0)} D${(d/n*100).toFixed(0)} L${(l/n*100).toFixed(0)} | ${(gf/n).toFixed(2)}-${(ga/n).toFixed(2)} shots ${(sh/n).toFixed(1)} corners ${(co/n).toFixed(1)} oppOffside ${(off/n).toFixed(1)} fouls ${(fo/n).toFixed(1)} yel ${(ye/n).toFixed(2)} endFit ${(fit/n).toFixed(0)}`);
  };
  run("default", T.defaultTactics());
  for (const p of T.PRESETS) run(p.label, { ...T.defaultTactics(), ...p.tactics });
  run("all_out", { ...T.defaultTactics(), mentality: "all_out" });
  run("very_def", { ...T.defaultTactics(), mentality: "very_defensive" });
  run("offside+line4", { ...T.defaultTactics(), line: 4, offsideTrap: true });
  const lu = E.getMatchLineup(me);
  console.log("XI", lu.formation, lu.starters.map(p => `${p.role}:${p.name.split(" ").pop()}(${p.overall}/${p.baseOverall})`).join(" "));
})();
