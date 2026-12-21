// Recent-transfers rows (TransferScreen "Recent" view), club honours per season
// (Clubhouse Honours tab) and the Awards screen's Golden Ball points / default season.
const h = require("./h");
const { req } = h;
const RT = req("src/utils/recentTransfers.js");
const HO = req("src/utils/honours.js");
const A = req("src/utils/awards.js");

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};

// ── Recent transfers ────────────────────────────────────────────────────────
console.log("== recent transfers");
{
  const me = { id: "me", name: "My FC", teamColor: "#f00", teamLogoUrl: "", players: [
    { id: "p1", name: "Signed Guy", position: "FWD", age: 24, overall: 78, wage: 50000, contract: 3, nationality: "France" },
    { id: "p3", name: "Loan Guy", position: "MID", age: 21, overall: 70, wage: 12000, contract: 2, isLoan: true, loan: { parentId: "b", parentName: "Club B", fee: 500000, wageShare: 0.6, fullWage: 20000, endSeason: 2, endWeek: 19 } },
  ] };
  const b = { id: "b", name: "Club B", teamColor: "#00f", players: [{ id: "p2", name: "Sold Guy", position: "DEF", age: 29, overall: 74, wage: 30000, contract: 1 }] };
  const c = { id: "c", name: "Club C", players: [{ id: "p4", name: "AI Move", position: "GK", age: 27, overall: 72, wage: 20000, contract: 4 }] };
  const state = {
    playerTeam: "me",
    currentSeason: 2,
    teams: [me, b, c],
    world: { teams: { x: { name: "World X", color: "#0f0", logo: "http://x/logo.png" } } },
    transferHistory: [
      { type: "IN", playerName: "Signed Guy", playerId: "p1", amount: 12500000, season: 1, week: 5, fromTeam: "World X", fromTeamId: "x", toTeam: "My FC", toTeamId: "me", timestamp: 1 },
      { type: "OUT", playerName: "Sold Guy", playerId: "p2", amount: 8000000, season: 2, week: 2, fromTeam: "My FC", fromTeamId: "me", toTeam: "Club B", toTeamId: "b", timestamp: 3 },
      { type: "IN", loan: true, playerName: "Loan Guy", playerId: "p3", amount: 500000, season: 2, week: 1, fromTeam: "Club B", fromTeamId: "b", toTeam: "My FC", toTeamId: "me", timestamp: 2 },
      { type: "AI", playerName: "AI Move", playerId: "p4", amount: 3000000, season: 2, week: 2, fromTeam: "Club B", fromTeamId: "b", toTeam: "Club C", toTeamId: "c" },
      { type: "OUT", loan: true, playerName: "Gone Back", playerId: "p9", amount: 0, season: 1, week: 38, fromTeam: "My FC", fromTeamId: "me", toTeam: "Old Club", toTeamId: null },
      null,
    ],
  };
  const ALL = { weeks: Infinity }; // the row logic over the whole history (the tab itself shows the last two weeks)
  const all = RT.recentTransferRows(state, ALL);
  ok(all.length === 5, `one row per entry, nulls skipped (${all.length})`);
  ok(all[0].season === 2 && all[all.length - 1].season === 1, "newest first");
  ok(all[0].playerName === "Sold Guy", `ties on week broken by timestamp/index (${all[0].playerName}, ${all[1].playerName})`);
  const signed = all.find((r) => r.playerId === "p1");
  ok(signed.kind === "in" && signed.wage === 50000 && signed.contractYears === 3, "signing joined with the live contract");
  ok(signed.expiry === "End of S4", `contract expiry (${signed.expiry})`);
  ok(signed.from.name === "World X" && signed.from.logoUrl === "http://x/logo.png", "from-club crest from the world table");
  ok(signed.nationality === "France", "nationality from the live player");
  const sold = all.find((r) => r.playerId === "p2");
  ok(sold.kind === "out" && !sold.now && sold.contractYears === 1, "sale: contract at his new club");
  const loan = all.find((r) => r.playerId === "p3");
  ok(loan.loan && loan.loanTerms && loan.loanTerms.until === "S2 W19" && loan.loanTerms.wageShare === 0.6, "loan terms from the loan record");
  ok(RT.rowFeeLabel(loan) === "Loan · $500K", `loan fee label (${RT.rowFeeLabel(loan)})`);
  const back = all.find((r) => r.playerId === "p9");
  ok(back.loanReturn && RT.rowFeeLabel(back) === "Loan ended" && back.live === null, "loan return, player not in a league squad");
  const ai = all.find((r) => r.playerId === "p4");
  ok(ai.kind === "league", "AI transfer between two other clubs");
  ok(RT.recentTransferRows(state, { ...ALL, filter: "in" }).every((r) => r.kind === "in"), "filter: signed");
  ok(RT.recentTransferRows(state, { ...ALL, filter: "out" }).length === 2, "filter: sold (incl. loan return)");
  ok(RT.recentTransferRows(state, { ...ALL, filter: "loan" }).length === 2, "filter: loans");
  ok(RT.recentTransferRows(state, { ...ALL, filter: "league" }).length === 1, "filter: league");
  ok(RT.recentTransferRows(state, { ...ALL, query: "club c" }).length === 1, "search by club");
  const byFee = RT.recentTransferRows(state, { ...ALL, sort: "fee" });
  ok(byFee[0].playerId === "p1", "sort by fee");
  ok(RT.feeText(0) === "Free" && RT.feeText(12500000) === "$12.5M" && RT.feeText(750000) === "$750K", "fee text");
  // A player who moved on again since: contract is his current one, flagged
  const moved = { ...state, teams: [me, { ...b, players: [] }, { ...c, players: [...c.players, b.players[0]] }] };
  const soldMoved = RT.recentTransferRows(moved, ALL).find((r) => r.playerId === "p2");
  ok(soldMoved.now && soldMoved.now.name === "Club C", "player who moved on: 'now at' club");
  ok(RT.recentTransferRows({}).length === 0, "old save without history");
  // The tab: only the last two weeks (this week and the two before it), across a season's turn too
  const now = { ...state, currentWeek: 3 };
  const recent = RT.recentTransferRows(now);
  ok(RT.RECENT_WEEKS === 2 && recent.length === 3 && recent.every((r) => r.season === 2), `last two weeks only (${recent.map((r) => r.playerName).join(", ")})`);
  ok(RT.recentTransferRows({ ...state, currentSeason: 2, currentWeek: 1 }).some((r) => r.playerId === "p9"), "week 1: last season's final weeks still count");
  ok(RT.recentTransferRows({ ...now, currentWeek: 6 }).length === 0, "older deals drop off");
  ok(recent[0].kind === "out" || recent[0].kind === "in", "the manager's own deals first within a week");
  ok(RT.recentTransferRows(now, { filter: "world" }).length === 0 && RT.recentTransferRows({ ...state, currentWeek: 5 }, { filter: "world", weeks: Infinity }).some((r) => r.playerId === "p1"), "World: the manager's deals with clubs outside the league too");
}

// ── Honours ─────────────────────────────────────────────────────────────────
console.log("== honours");
{
  const team = { id: "me", trophies: [{ season: 1, name: "FA Cup" }, { season: 2, name: "UEFA Europa League" }] };
  const state = {
    playerTeam: "me",
    currentSeason: 3,
    seasonHistory: [
      { season: 1, position: 1, league: "Premier League" },
      { season: 2, position: 4, move: "promoted", league: "Championship" },
    ],
    cupHistory: [
      { season: 1, name: "FA Cup", winner: "me" }, // same as the trophy entry: not doubled
      { season: 3, name: "League Cup", winner: "me" }, // current season, trophy entry missing
      { season: 2, name: "FA Cup", winner: "other" },
    ],
    playoff: { season: 2, name: "Championship Play-offs", winner: "me" },
  };
  const all = HO.clubHonours(state, team);
  const by = HO.honoursBySeason(all);
  ok(by.get(1).length === 2 && by.get(1).some((x) => x.kind === "league") && by.get(1).some((x) => x.kind === "cup"), "season 1: title + cup (deduped)");
  ok(by.get(2).some((x) => x.kind === "playoff") && !by.get(2).some((x) => x.kind === "promotion"), "season 2: play-off winners instead of plain promotion");
  ok(by.get(2).some((x) => x.kind === "europe"), "season 2: European trophy");
  ok(by.get(3) && by.get(3)[0].name === "League Cup", "cup from cupHistory in the current season");
  ok(HO.trophyCount(all) === 5, `trophy count (${HO.trophyCount(all)})`);
  ok(all[0].season === 3, "newest first");
  ok(HO.clubHonours({}, null).length === 0, "old save without any history");
  ok(HO.trophyKind("UEFA Champions League") === "europe" && HO.trophyKind("Coppa Italia") === "cup", "trophy kinds");
}

// ── Awards: Golden Ball points and default season ───────────────────────────
console.log("== awards");
{
  const pts = A.goldenBallPoints({ avg: 7.2, goals: 12, assists: 6, apps: 30 });
  // League goal +1, assist +0.7, +1 per 0.1 above a 6.5 average (round 19)
  ok(Math.abs(pts - (12 + 0.7 * 6 + 7)) < 1e-9, `PTS formula (${pts.toFixed(3)})`);
  ok(A.goldenBallPoints({ avg: 6.5, goals: 0, assists: 0, apps: 0 }) === 0, "no apps: no points");
  const mk = (id, goals, assists, apps, rating) => ({
    id,
    name: id,
    position: "FWD",
    age: 25,
    statistics: { 2: { appearances: apps, goals, assists, matchRating: rating * apps, matchRatingCount: apps } },
  });
  // (the league is over: its top scorer / assister honours are decided)
  const base = { currentSeason: 2, playerTeam: "a", matches: [{ id: "m1", season: 2, played: true, homeTeam: "a", awayTeam: "b", homeScore: 1, awayScore: 0 }], teams: [{ id: "a", name: "A", players: [mk("x", 10, 2, 10, 7.0), mk("y", 0, 0, 10, 7.6)] }] };
  const aw = A.computeSeasonAwards(base);
  ok(aw.goldenBall[0].playerId === "x" && aw.goldenBall[0].value === Math.round((A.goldenBallPoints({ avg: 7, goals: 10, assists: 2, apps: 10 }) + 20) * 100) / 100, "Golden Ball ranks by PTS (league top scorer and assister +10 each) and stores PTS as value");
  ok(A.defaultAwardsSeason({ ...base, awardsHistory: [] }) === "live", "no history: live race");
  ok(A.defaultAwardsSeason({ ...base, awardsHistory: [{ season: 1, awards: {} }] }) === "live", "season under way: the current race, not season 1");
  const fresh = { currentSeason: 3, teams: [{ id: "a", players: [] }], awardsHistory: [{ season: 2 }, { season: 1 }] };
  ok(A.defaultAwardsSeason(fresh) === "2", "new season not started: latest finished season (order-proof)");
  ok(A.defaultAwardsSeason({ ...base, awardsHistory: [{ season: 1 }, { season: 2 }] }) === "2", "gala done for this season: its record");
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
