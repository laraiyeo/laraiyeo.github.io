// Match context for the home screen / pre-match / fixtures calendar:
// competition-specific standings, calendar dates, grouped goal lists.
const h = require("./h");
const { req, playWeek, worldCareer } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

(async () => {
  const X = req("src/utils/matchContext.js");
  const C = req("src/utils/competitions.js");
  const { teamById } = req("src/utils/teamLookup.js");

  console.log("== goal lists");
  ok(X.shortPlayerName("Dominic Solanke") === "D. Solanke", "Dominic Solanke → D. Solanke");
  ok(X.shortPlayerName("Rodrigo De Paul") === "R. De Paul", "multi-word surnames kept");
  ok(X.shortPlayerName("Rodri") === "Rodri" && X.shortPlayerName("") === "", "single names and blanks untouched");
  const goals = [
    { player: "Dominic Solanke", playerId: 9, minute: 44 },
    { player: "Son Heung-min", playerId: 7, minute: 60 },
    { player: "Dominic Solanke", playerId: 9, minute: 85, how: "penalty" },
    { player: "Dominic Solanke", playerId: 9, minute: 90, added: 2 },
  ];
  const g = X.groupGoals(goals);
  ok(g.length === 2 && g[0].name === "D. Solanke" && g[0].count === 3, "one row per scorer, in first-goal order");
  ok(g[0].minutes === "44', 85' (P.), 90+2'", `minutes grouped: ${g[0].minutes}`);
  ok(X.groupGoals([]).length === 0 && X.groupGoals(undefined).length === 0, "no goals → empty list");

  console.log("== calendar dates");
  const s1 = X.seasonStart(1);
  ok(s1.getFullYear() === 2025 && s1.getMonth() === 7 && s1.getDay() === 6, `season 1 opens on a Saturday in August 2025 (${s1.toDateString()})`);
  ok(X.seasonStart(2).getFullYear() === 2026, "season 2 starts in 2026");
  // Each fixture sits on its own scheduled day (schedule.js): league Fri–Mon, cups midweek
  const lg = X.matchDate({ week: 3, season: 1, day: 0, kickoff: 900 });
  const cup = X.matchDate({ week: 3, season: 1, isCup: true, day: 4, kickoff: 1185 });
  ok(lg.getDay() === 6 && cup.getDay() === 3 && (cup - lg) / 86400000 === 4, "a Saturday league game, a Wednesday cup tie four days later");
  const fri = X.matchDate({ week: 3, season: 1, day: -1, kickoff: 1200 });
  const mon = X.matchDate({ week: 3, season: 1, day: 2, kickoff: 1200 });
  ok(fri.getDay() === 5 && mon.getDay() === 1 && (mon - fri) / 86400000 === 3, "the league weekend runs Friday to Monday");
  ok([1, 2, 3, 4, 5, 6].every((w) => [5, 6, 0, 1].includes(X.matchDate({ id: w * 7, week: w, season: 1 }).getDay())), "an undated league game falls Fri–Mon");
  ok(X.matchDate({ week: 38, season: 1 }).getFullYear() === 2026, "week 38 falls in 2026");
  const grid = X.monthGrid(2025, 8); // September 2025 starts on a Monday
  ok(grid[0][0] && grid[0][0].getDate() === 1 && grid.every((r) => r.length === 7), "month grid is Monday-first, 7 columns");
  ok(grid.flat().filter(Boolean).length === 30, "September has 30 days");

  console.log("== competition standings in a European season");
  let s = await worldCareer(process.env.EURO_TIER || "ENG1", process.env.EURO_CLUB || "Liverpool", true);
  ok(!!s.euro?.key, `club in Europe: ${s.euro?.key}`);
  const key = s.euro?.key;
  // Play until two European league-phase games are done
  for (let i = 0; i < 60; i++) {
    const done = s.matches.filter((m) => m.isEuro && m.euroStage === "md" && m.played).length;
    if (done >= 2 && s.matches.some((m) => m.isCup && !m.isEuro && m.played && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam))) break;
    ({ s } = playWeek(s));
  }
  const me = s.playerTeam;
  const nextEuro = s.matches.find((m) => m.isEuro && m.euroStage === "md" && !m.played);
  if (nextEuro) {
    const st = X.competitionStanding(s, nextEuro, me);
    const comp = s.world.europe.comps[key];
    const table = C.euroTable(comp, s.world.teams);
    const pos = table.findIndex((r) => r.id === String(me)) + 1;
    const row = table[pos - 1];
    ok(st.kind === "euroLeague" && st.pos === pos && st.pts === row.pts, `European standing = competition table (${st.primary}, ${st.secondary})`);
    const played = s.matches.filter((m) => m.isEuro && m.euroStage === "md" && m.played);
    ok(st.record.p === played.length, `record counts our ${played.length} European games, not league games`);
    const opp = nextEuro.homeTeam === me ? nextEuro.awayTeam : nextEuro.homeTeam;
    const so = X.competitionStanding(s, nextEuro, opp);
    ok(so && so.kind === "euroLeague" && so.record.p === played.length, `opponent's European record too (${so?.primary})`);
  } else ok(false, "an unplayed league-phase match to check");

  const league = s.matches.find((m) => !m.isCup && !m.played && (m.homeTeam === me || m.awayTeam === me));
  const ls = X.competitionStanding(s, league, me);
  const li = s.league.findIndex((e) => e.teamId === me);
  ok(ls.kind === "league" && ls.pos === li + 1 && ls.pts === s.league[li].points, `league match → league table (${ls.primary})`);

  const myCup = s.matches.filter((m) => m.isCup && !m.isEuro && !m.isPlayoff && m.played && (m.homeTeam === me || m.awayTeam === me));
  if (myCup.length) {
    const cs = X.competitionStanding(s, { ...myCup[0], played: false }, me);
    ok(cs.kind === "cup" && cs.record.p === myCup.length && cs.pts === null, `domestic cup → cup run (${cs.primary}), no league points`);
  } else console.log("skip domestic cup check (no cup game played yet)");

  // Knock-out view: whole European record (league phase + legs)
  const ko = { ...nextEuro, euroStage: 0, round: "Knockout play-offs · 1st leg" };
  const ks = X.competitionStanding(s, ko, me);
  ok(ks.kind === "euroKO" && ks.pts === null && /^W\d+ D\d+ L\d+$/.test(ks.primary), `European knock-out → record ${ks.primary} (${ks.secondary})`);

  // Old saves without a world/europe still work
  const bare = { league: [], matches: [{ id: "c1", isCup: true, isEuro: true, euroStage: "md", competition: "UEFA Champions League", played: true, homeTeam: 1, awayTeam: 2, homeScore: 2, awayScore: 0 }] };
  const bs = X.competitionStanding(bare, { isCup: true, isEuro: true, euroStage: "md", competition: "UEFA Champions League" }, 1);
  ok(bs.pts === 3 && bs.record.w === 1, "no world data → record from the fixtures");

  console.log("== season calendar");
  const cal = X.seasonCalendar(s, teamById);
  const mine = s.matches.filter((m) => m.homeTeam === me || m.awayTeam === me);
  ok(cal.entries.length === mine.length, `${cal.entries.length} fixtures in the calendar`);
  ok(Object.values(cal.byDay).every((d) => d.length === 1), "never two of our matches on the same day");
  ok(cal.entries.filter((e) => e.match.played).every((e) => ["W", "D", "L"].includes(e.result)), "every finished match has a result");
  ok(cal.entries.every((e) => e.opp && e.opp.name), "every opponent resolves (incl. European guests)");
  ok(cal.months.length >= 9 && cal.months.length <= 12, `${cal.months.length} months, ${X.MONTHS[cal.months[0].m]} → ${X.MONTHS[cal.months[cal.months.length - 1].m]}`);

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
