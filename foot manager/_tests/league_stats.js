// League stats boards and league awards count LEAGUE matches only: cup,
// European and play-off games are left out (the Golden Ball still weighs
// every competition). careerStats.leagueSeasonStats sums a player's
// compStats league lines; tackles + interceptions are tracked per competition.
const h = require("./h");
const { req, worldCareer, playWeek } = h;
const CS = req("src/utils/careerStats.js");
const A = req("src/utils/awards.js");

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};

(async () => {
  console.log("== per-competition lines");
  const matches = new Map([
    ["L1", { id: "L1" }],
    ["C1", { id: "C1", isCup: true, competition: "FA Cup" }],
    ["E1", { id: "E1", isCup: true, isEuro: true, competition: "Champions League" }],
  ]);
  const pay = (matchId, statType, extra = {}) => ({ matchId, statType, ...extra });
  let cs = CS.addCompStats({}, 1, "t1", [pay("L1", "appearance"), pay("L1", "goal"), pay("L1", "successful_tackle"), pay("L1", "interception"), pay("L1", "match_rating", { rating: 7 })], matches, "Premier League");
  cs = CS.addCompStats(cs, 1, "t1", [pay("C1", "appearance"), pay("C1", "goal"), pay("C1", "goal"), pay("C1", "assist"), pay("C1", "successful_tackle"), pay("C1", "match_rating", { rating: 9 })], matches, "Premier League");
  cs = CS.addCompStats(cs, 1, "t1", [pay("E1", "appearance"), pay("E1", "goal"), pay("E1", "match_rating", { rating: 8 })], matches, "Premier League");
  const player = { compStats: cs, statistics: { 1: { appearances: 3, goals: 4, assists: 1, tackles: 2, interceptions: 1, matchRating: 24, matchRatingCount: 3 } } };
  const lg = CS.leagueSeasonStats(player, 1);
  ok(lg.appearances === 1 && lg.goals === 1 && lg.assists === 0, `league figures only (apps ${lg.appearances}, goals ${lg.goals}, assists ${lg.assists})`);
  ok(lg.tackles === 2 && Math.abs(lg.matchRating / lg.matchRatingCount - 7) < 1e-9, "league tackles + interceptions and rating only");
  ok(cs[1].find((l) => l.k === "C").tk === 1, "cup tackles tracked on the cup line");
  const legacy = CS.leagueSeasonStats({ statistics: { 1: { appearances: 5, goals: 3 } } }, 1);
  ok(legacy.goals === 3 && legacy.appearances === 5, "saves without compStats fall back to the season aggregate");
  const preTk = CS.leagueSeasonStats({ compStats: { 1: [{ t: "a", k: "L", n: "PL", ap: 3 }, { t: "a", k: "C", n: "Cup", ap: 1 }] }, statistics: { 1: { tackles: 6, interceptions: 2 } } }, 1);
  ok(preTk.tackles === 6, `lines from before tackle tracking get the league share (${preTk.tackles})`);
  ok(CS.leagueSeasonStats({ compStats: { 1: [{ t: "x", k: "L", n: "Other", ap: 9, g: 9, est: true }] } }, 1).goals === 0, "estimated lines from other leagues never count");

  console.log("== old saves: lines rebuilt from the match log on load");
  const log = [
    { matchId: "L1", statType: "appearance" }, { matchId: "L1", statType: "goal" }, { matchId: "L1", statType: "match_rating", rating: 7 },
    { matchId: "E1", statType: "appearance" }, { matchId: "E1", statType: "goal" }, { matchId: "E1", statType: "goal" },
  ];
  const oldTeams = [{ id: "t1", players: [{ id: "p1", statistics: { 1: { appearances: 2, goals: 3, matches: log } } }, { id: "p2", compStats: { 1: [{ t: "t1", k: "L", n: "PL", ap: 4 }] }, statistics: { 1: { matches: log } } }] }];
  const filled = CS.backfillCompStats(oldTeams, 1, [...matches.values()], "Premier League");
  const p1 = filled[0].players[0];
  ok(CS.leagueSeasonStats(p1, 1).goals === 1 && CS.compSeasonStats(p1, 1, "E").goals === 2, "league and European goals split from the log");
  ok(filled[0].players[1] === oldTeams[0].players[1], "players that already have lines are left alone");
  const gsrc = require("fs").readFileSync(require("path").join(h.root, "src/utils/gameState.js"), "utf8");
  ok(/backfillCompStats\(/.test(gsrc), "LOAD_GAME backfills the lines");

  console.log("== a real season: cup goals stay out of the league boards");
  let s = await worldCareer("ENG1", "", false);
  let cupGoals = 0;
  for (let w = 0; w < 40 && cupGoals === 0; w++) {
    const r = playWeek(s);
    s = r.s;
    if (r.ended) break;
    cupGoals = s.teams.flatMap((t) => t.players || []).reduce((n, p) => n + (p.compStats?.[s.currentSeason] || []).filter((l) => l.k !== "L").reduce((m, l) => m + (l.g || 0), 0), 0);
  }
  ok(cupGoals > 0, `cup/European goals were scored (${cupGoals})`);
  const season = s.currentSeason;
  const all = s.teams.filter((t) => !t.guest).flatMap((t) => t.players || []);
  const scorer = all.find((p) => (p.compStats?.[season] || []).some((l) => l.k !== "L" && l.g > 0));
  if (scorer) {
    const lines = scorer.compStats[season];
    const leagueGoals = lines.filter((l) => l.k === "L" && !l.est).reduce((n, l) => n + (l.g || 0), 0);
    const otherGoals = lines.filter((l) => l.k !== "L").reduce((n, l) => n + (l.g || 0), 0);
    ok(CS.leagueSeasonStats(scorer, season).goals === leagueGoals, `${scorer.name}: league goals ${leagueGoals} (plus ${otherGoals} elsewhere) on the board`);
    ok((scorer.statistics[season].goals || 0) === leagueGoals + otherGoals, "the season aggregate still holds every competition");
  }
  const aw = A.computeSeasonAwards(s);
  const boot = aw.goldenBoot || [];
  ok(boot.length > 0, "a Golden Boot race");
  const byId = new Map(all.map((p) => [String(p.id), p]));
  ok(
    boot.every((r) => {
      const p = byId.get(String(r.playerId));
      return p && Math.floor(r.value) === CS.leagueSeasonStats(p, season).goals;
    }),
    `Golden Boot goals are league goals (${boot.map((r) => `${r.name}:${Math.floor(r.value)}`).join(", ")})`,
  );
  const src = require("fs").readFileSync(require("path").join(h.root, "src/screens/StandingsScreen.js"), "utf8");
  ok(/useState\("L"\)/.test(src) && /compSeasonStats\(p, state\.currentSeason, scope\.key\)/.test(src), "Stats tab opens on league-only figures, with Cups / Europe / All comps switches");
  const cupOnly = CS.compSeasonStats(player, 1, "CP");
  const euro = CS.compSeasonStats(player, 1, "E");
  const every = CS.compSeasonStats(player, 1, "all");
  ok(cupOnly.goals === 2 && cupOnly.assists === 1 && euro.goals === 1 && every.goals === 4, `cups ${cupOnly.goals}, Europe ${euro.goals}, all ${every.goals} goals`);
  ok(CS.compSeasonStats({ statistics: { 1: { goals: 2 } } }, 1, "E") === null, "old saves have no cup/European split");

  console.log(fails ? `\n${fails} FAILED` : "\nall league stats checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
