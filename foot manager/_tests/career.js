// Player career bookkeeping: per-club/per-competition season lines, archived
// ratings after the rollover, signings keep their history, honours carry the
// club, no stat inflation, keeper attributes.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const C = h.req("src/utils/careerStats.js");
const L = h.req("src/utils/loans.js");
const A = gs.gameActions;

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL", m); } };
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
const allPlayers = (s) => s.teams.flatMap((t) => t.players.map((p) => ({ p, t })));
const sumAp = (p, season) => (p.compStats?.[season] || []).reduce((a, l) => a + (l.ap || 0), 0);
// What the transfer market hands over: a fresh copy built from the database
const marketCopy = (p, t) => ({
  id: p.id, name: p.name, position: p.position, age: p.age, overall: p.overall, potential: p.potential,
  pace: 50, shooting: 50, passing: 50, defending: 50, dribbling: 50, physical: 50,
  value: p.value, wage: p.wage, contract: 3, teamId: String(t.id), teamName: t.name,
  teamHistory: [{ teamId: String(t.id), teamName: t.name, startSeason: 1, startWeek: 1 }],
});

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  const season1 = s.currentSeason;

  console.log("== competition lines match the season aggregate");
  for (let i = 0; i < 6; i++) s = h.playWeek(s).s;
  let checked = 0, mismatched = 0, lineless = 0;
  for (const { p } of allPlayers(s)) {
    const st = p.statistics?.[season1];
    if (!st?.appearances) { if ((p.compStats?.[season1] || []).length) lineless++; continue; }
    checked++;
    if (sumAp(p, season1) !== st.appearances) mismatched++;
    const lines = p.compStats?.[season1] || [];
    const g = lines.reduce((a, l) => a + (l.g || 0), 0);
    const rc = lines.reduce((a, l) => a + (l.rc || 0), 0);
    if (g !== st.goals || rc !== st.matchRatingCount) mismatched++;
  }
  ok(checked > 200, `players with appearances tracked (${checked})`);
  ok(mismatched === 0, `per-competition lines add up to the season totals (${mismatched} mismatches)`);
  ok(lineless === 0, `only players who appeared get a line (${lineless})`);
  const kinds = new Set(allPlayers(s).flatMap(({ p }) => (p.compStats?.[season1] || []).map((l) => l.k)));
  ok(kinds.has("L"), `league lines recorded (${[...kinds].join(",")})`);
  // Each line knows its club
  const me = mine(s);
  const myLine = me.players.flatMap((p) => p.compStats?.[season1] || [])[0];
  ok(myLine && String(myLine.t) === String(me.id) && myLine.n, "line carries club + competition name");

  console.log("== cup / europe / play-off kinds from the fixture");
  ok(C.compOfMatch({ isCup: true, competition: "FA Cup" }, "PL").k === "C", "cup");
  ok(C.compOfMatch({ isCup: true, isEuro: true, competition: "Champions Cup" }, "PL").k === "E", "europe");
  ok(C.compOfMatch({ isCup: true, isPlayoff: true, competition: "Play-offs" }, "PL").k === "P", "play-off");
  ok(C.compOfMatch(null, "PL").n === "PL", "league fallback");
  const cupLines = C.addCompStats({}, 1, "T1", [
    { statType: "goal", matchId: "c1" },
    { statType: "appearance", matchId: "c1" },
    { statType: "match_rating", rating: 7.4, matchId: "c1" },
    { statType: "appearance", matchId: "l1" },
  ], new Map([["c1", { id: "c1", isCup: true, competition: "FA Cup" }], ["l1", { id: "l1" }]]), "Premier League");
  ok(cupLines[1].length === 2, "separate cup and league lines");
  const cl = cupLines[1].find((l) => l.k === "C");
  ok(cl && cl.ap === 1 && cl.g === 1 && cl.rs === 74 && cl.rc === 1, `cup line ${JSON.stringify(cl)}`);
  const noApp = C.addCompStats({}, 1, "T1", [{ statType: "goals_conceded", goals: 2, matchId: "x" }], new Map(), "PL");
  ok(!(noApp[1] || []).length, "no appearance, no line");

  console.log("== no stat inflation (season overview apps)");
  const gk = me.players.filter((p) => p.position === "GK").sort((a, b) => (b.statistics?.[season1]?.appearances || 0) - (a.statistics?.[season1]?.appearances || 0))[0];
  const gkSt = gk.statistics[season1];
  const myPlayed = s.matches.filter((m) => m.played && (m.homeTeam === me.id || m.awayTeam === me.id)).length;
  ok(gkSt.appearances <= myPlayed, `keeper apps ${gkSt.appearances} <= matches played ${myPlayed}`);
  ok(gkSt.matches.length > gkSt.appearances, `the game log has several entries per game (${gkSt.matches.length}) — never use its length as apps`);

  console.log("== batch stats never mutate the previous state");
  const anyP = me.players.find((p) => p.statistics?.[season1]?.appearances);
  const before = JSON.stringify(anyP.statistics[season1]);
  const payload = [{ playerId: anyP.id, statType: "appearance", season: season1, week: 1, matchId: "zz" }, { playerId: anyP.id, statType: "goal", season: season1, week: 1, matchId: "zz" }];
  const s1 = gs.gameReducer(s, { type: A.BATCH_UPDATE_PLAYER_STATS, payload });
  const s2 = gs.gameReducer(s, { type: A.BATCH_UPDATE_PLAYER_STATS, payload });
  ok(JSON.stringify(anyP.statistics[season1]) === before, "old state untouched");
  const pa = (x) => mine(x).players.find((p) => p.id === anyP.id).statistics[season1];
  ok(pa(s1).appearances === pa(s2).appearances && pa(s1).matches.length === pa(s2).matches.length, "replaying an action gives the same result");

  console.log("== buying keeps stats, awards, badges and history");
  const sellers = s.teams.filter((t) => t.id !== s.playerTeam);
  let target = null, seller = null;
  for (const t of sellers) {
    const p = t.players.find((x) => (x.statistics?.[season1]?.appearances || 0) >= 3 && x.position !== "GK");
    if (p) { target = p; seller = t; break; }
  }
  const withAward = { ...target, awards: [{ season: 0, award: "goldenBoot", rank: 2, teamId: seller.id }], badges: { ...(target.badges || {}), sharpshooter: "bronze" } };
  s = { ...s, teams: s.teams.map((t) => (t.id === seller.id ? { ...t, players: t.players.map((p) => (p.id === target.id ? withAward : p)) } : t)) };
  const deal = { ...marketCopy(withAward, seller), value: 12345678, wage: 99000, contract: 4 };
  s = gs.gameReducer(s, { type: "BUY_PLAYER", payload: { playerId: deal.id, player: deal } });
  const signed = mine(s).players.find((p) => p.id === target.id);
  ok(!!signed, "signed");
  ok(signed?.statistics?.[season1]?.appearances === target.statistics[season1].appearances, "season stats kept");
  ok(sumAp(signed, season1) === target.statistics[season1].appearances, "competition lines kept");
  ok(signed?.awards?.length === 1 && signed?.badges?.sharpshooter === "bronze", "awards and badges kept");
  ok(signed?.pace === target.pace && signed?.shooting === target.shooting, "real attributes, not the market's defaults");
  ok(signed?.wage === 99000 && signed?.contract === 4 && signed?.value === 12345678, "agreed terms applied");
  ok(signed?.teamHistory?.length === (target.teamHistory?.length || 0) + 1, "history extended, not reset");
  ok(!s.teams.find((t) => t.id === seller.id).players.some((p) => p.id === target.id), "left the seller");

  console.log("== loaning in keeps his record too");
  let loanT = null, parent = null;
  for (const t of s.teams.filter((x) => x.id !== s.playerTeam)) {
    const p = t.players.find((x) => (x.statistics?.[season1]?.appearances || 0) >= 2 && x.wage > 0);
    if (p) { loanT = p; parent = t; break; }
  }
  s = gs.gameReducer(s, { type: L.loanActions.LOAN_IN_PLAYER, payload: { player: marketCopy(loanT, parent), fee: 100000, wageShare: 0.5 } });
  const loanee = mine(s).players.find((p) => p.id === loanT.id);
  ok(loanee?.isLoan && loanee?.statistics?.[season1]?.appearances === loanT.statistics[season1].appearances, "loanee keeps season stats");
  ok(loanee?.wage === Math.round(loanT.wage * 0.5), `wage share of his real wage (${loanee?.wage})`);

  console.log("== a mid-season move gives one row per club");
  for (let i = 0; i < 3; i++) s = h.playWeek(s).s;
  const signedNow = mine(s).players.find((p) => p.id === target.id);
  const rows = C.careerSeasonRows(signedNow).filter((r) => r.season === season1);
  const playedForMe = (signedNow.compStats[season1] || []).some((l) => String(l.t) === String(s.playerTeam));
  if (playedForMe) {
    ok(rows.length === 2 && String(rows[0].teamId) === String(s.playerTeam), `two club rows, new club first (${rows.map((r) => r.teamId).join(",")})`);
    ok(rows.reduce((a, r) => a + r.totals.ap, 0) === signedNow.statistics[season1].appearances, "rows add up");
  } else console.log("  (signing did not play yet — skipped two-row check)");

  console.log("== season close: rating archived, awards carry the club");
  let ended = false;
  for (let w = 0; w < 60 && !ended; w++) { const r = h.playWeek(s); s = r.s; ended = r.ended; }
  ok(ended, "season played out");
  s = gs.gameReducer(s, { type: A.ADVANCE_SEASON });
  ok(s.currentSeason === season1 + 1, "rolled over");
  const vet = mine(s).players.find((p) => p.statistics?.[season1]?.appearances > 5);
  const vrows = C.careerSeasonRows(vet).filter((r) => r.season === season1);
  ok(vrows.length >= 1 && vrows.every((r) => C.lineRating(r.totals) != null), "previous season still has a rating");
  ok((vet.statistics[season1].matches || []).length === 0, "game log cleared (that used to blank the rating)");
  const awarded = allPlayers(s).filter(({ p }) => (p.awards || []).some((a) => a.season === season1));
  ok(awarded.length > 0, `awards handed out (${awarded.length})`);
  ok(awarded.every(({ p }) => p.awards.filter((a) => a.season === season1).every((a) => a.teamId != null)), "every award records the club");
  const grp = C.honoursBySeason(awarded[0].p);
  ok(grp.length >= 1 && grp[0].awards.length >= 1 && grp[0].teamId != null, "honours grouped by season + club");

  console.log("== old saves: aggregate-only seasons still show");
  const legacy = { id: "x", teamId: "A", teamHistory: [{ teamId: "A", startSeason: 1, startWeek: 1, endSeason: 2, endWeek: 3 }, { teamId: "B", startSeason: 2, startWeek: 3 }],
    statistics: { 1: { appearances: 30, goals: 9, assists: 4, matchRating: 210, matchRatingCount: 30 }, 2: { appearances: 3, goals: 1, matchRating: 21, matchRatingCount: 3 } } };
  const lr = C.careerSeasonRows(legacy);
  ok(lr.length === 2 && lr[1].teamId === "A" && lr[0].teamId === "B", `legacy rows credited to the club of that season (${lr.map((r) => r.season + ":" + r.teamId).join(",")})`);
  ok(Math.abs(C.lineRating(lr[1].totals) - 7) < 1e-9, "legacy rating from the aggregate");

  console.log("== goalkeeper attributes");
  const keepers = allPlayers(s).map(({ p }) => p).filter((p) => p.position === "GK");
  let wild = 0;
  keepers.forEach((p) => {
    const a = C.goalkeeperAttributes(p, {});
    ok(a.length === 6 && a.map((x) => x.k).join() === "DIV,HAN,KIC,REF,SPD,POS", "six keeper attributes");
    const core = [a[0], a[1], a[3], a[5]].map((x) => x.v);
    if (core.some((v) => Math.abs(v - p.overall) > 12)) wild++;
  });
  ok(wild <= Math.ceil(keepers.length * 0.1), `shot-stopping attributes sit near the keeper's overall (${wild}/${keepers.length} off)`);
  const gen = C.goalkeeperAttributes({ id: "g1", overall: 70, pace: 55, passing: 52 }, { goalkeeping: 2 });
  ok(gen.every((x) => x.v >= 30 && x.v <= 85) && gen[0].b === 2, `generated keeper ${gen.map((x) => x.k + x.v).join(" ")}`);

  console.log(fails ? `career: ${fails} FAILED` : "career: all passed");
  process.exit(fails ? 1 : 0);
})();
