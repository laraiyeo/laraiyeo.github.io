const { req, career, playWeek } = require("./h");
(async () => {
  const C = req("src/utils/cup.js");
  for (const [lg, tm] of [["Championship", "Leeds"], ["La Liga", "Valencia"], ["Bundesliga", "Dortmund"]]) {
    let s = await career(lg, tm);
    const ov = C.cupOverview(s);
    let w = 0, ended = false;
    while (!ended && w++ < 60) { const r = playWeek(s); s = r.s; ended = r.ended; }
    const cupMs = s.matches.filter((m) => m.isCup);
    console.log(lg, ov.name, ov.rounds.map((r) => r.name + "@" + r.week).join(","), "| weeks", w, "played", cupMs.filter((m) => m.played).length + "/" + cupMs.length, "winner", s.cupHistory?.[0]?.winnerName, "league games", [...new Set(s.league.map((e) => e.played))].join("/"));
  }
})();
