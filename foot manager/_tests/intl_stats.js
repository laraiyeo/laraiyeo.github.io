// Country stats (utils/intlStats.js) and the round-11 fixes around them:
//  • tournament copies keep the players' club stats (career, badges and form
//    no longer read zero during a tournament); the tournament's own numbers
//    show as the current season in the tournament view (form on the field view)
//  • per-match logs while the tournament runs (plog), folded into the real
//    players at the end (player.intl: tours + game log); career totals count them
//  • club season rows don't credit the tournament to a club
//  • badge progress counts each requirement's own progress (32/50 → 64%)
//  • the tournament player-stats screen (boards), the country flag in place of a
//    generated crest, the tournament banner on match day (no "first leg"),
//    the draw ceremony (JS driver, a fresh Animated value per phase)
//   node _tests/intl_stats.js
const fs = require("fs");
const path = require("path");
const Module = require("module");
const h = require("./h.js");
const SQL = h.req("src/utils/tournamentSql.js");
const dbStub = {
  getAllTeams: () => h.q(`SELECT * FROM teams ORDER BY avg_overall DESC`),
  getPlayersForTeams: (ids) => (ids.length ? h.q(`SELECT * FROM players WHERE team_id IN (${ids.map(Number).join(",")}) ORDER BY overall DESC`) : []),
  getPlayersByNationalities: (n, k) => {
    const sql = SQL.nationalityPlayersSql(n, k);
    return sql ? h.q(sql) : [];
  },
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/(^|[\\/])database$/.test(request)) return dbStub;
  if (/^expo-/.test(request)) return {};
  return origLoad.call(this, request, ...rest);
};

const gs = h.req("src/utils/gameState.js");
const TM = h.req("src/utils/tournamentMode.js");
const TO = h.req("src/utils/tournaments.js");
const TF = h.req("src/utils/tournamentFlow.js");
const E = h.req("src/engine/liveMatchEngine.js");
const IS = h.req("src/utils/intlStats.js");
const B = h.req("src/utils/badgeSystem.js");
const CS = h.req("src/utils/careerStats.js");
const C_est = (p) => CS.estimatedTotals(p);
const A = TM.TOURNAMENT_ACTIONS;
const R = (s, a) => gs.gameReducer(s, a);
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};

function playUserMatch(s, matchId, seed) {
  const view = TM.tournamentView(s);
  const m = view.matches.find((x) => x.id === matchId);
  const live = E.createLiveMatch({ match: m, homeTeam: view.teams.find((t) => t.id === m.homeTeam), awayTeam: view.teams.find((t) => t.id === m.awayTeam), playerTeamId: view.playerTeam, seed });
  E.simulateToEnd(live);
  let out = s;
  TM.scopeDispatch((act) => {
    out = R(out, act);
  })({ type: gs.gameActions.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
  return out;
}

(async () => {
  // ── A World Cup with England, after some club football ─────────────────────
  let s = await h.worldCareer("ENG1", "Arsenal");
  for (let i = 0; i < 4; i++) s = h.playWeek(s).s;
  const club = s.teams.find((t) => t.id === s.playerTeam);
  const season = s.currentSeason;
  s = { ...s, pendingEvent: null, tournament: TO.createTournament(s, "WC", 2026) };
  const eng = s.tournament.entrants.find((e) => e.name === "England");
  s = R(s, { type: A.PICK, payload: { id: eng.id } });
  const pool = await TF.loadSquadPool(s);
  s = R(s, { type: A.START, payload: { squad: TF.autoPick(pool), rows: await TF.loadOpponentRows(s) } });
  const T0 = s.tournament;
  const me = T0.teams.find((t) => t.id === T0.userId);
  ok(!!me && me.players.length >= 20, `England's 22 named (${me?.players.length})`);

  // Copies keep the club stats (no more zeros on the player screen / badges)
  const clubIds = new Set(club.players.map((p) => String(p.id)));
  const fromClub = me.players.filter((p) => clubIds.has(String(p.id)));
  const withApps = fromClub.find((p) => (p.statistics?.[season]?.appearances || 0) > 0);
  ok(!!withApps, `a club player in the squad keeps his season ${season} stats (${withApps?.name}: ${withApps?.statistics?.[season]?.appearances} apps)`);
  ok(!withApps || (withApps.statistics[season].matches || []).length === 0, "…without the club's match logs (kept small)");
  ok(Array.isArray(T0.trackIds) && T0.trackIds.length > me.players.length, `players tracked for country logs (${T0.trackIds?.length})`);

  // ── Play it through ─────────────────────────────────────────────────────────
  let guard = 0;
  let viewChecked = false;
  while (guard++ < 40) {
    const act = TM.tournamentContinueAction(s);
    if (!act) break;
    if (act.type === "match") s = playUserMatch(s, act.matchId, guard * 31 + 7);
    else if (act.dispatch && act.dispatch.type !== A.CLOSE) s = R(s, act.dispatch);
    else break;
    if (!viewChecked && Object.keys(s.tournament.stats || {}).length) {
      viewChecked = true;
      const T = s.tournament;
      const view = TM.tournamentView(s);
      const vme = view.teams.find((t) => t.id === T.userId);
      const played = vme.players.find((p) => (T.stats[String(p.id)]?.ap || 0) > 0);
      const vs = played?.statistics?.[view.currentSeason];
      ok(!!vs && vs.intl === true && vs.appearances === T.stats[String(played.id)].ap, `tournament view: the current season is his tournament (${vs?.appearances} app)`);
      ok(!!vs && (vs.matches || []).some((m) => m.statType === "match_rating"), "…with a match log the form strip reads");
      const raw = T.teams.find((t) => t.id === T.userId).players.find((p) => p.id === played.id);
      ok(!raw.statistics?.[view.currentSeason]?.intl, "…the stored copy is untouched (overlay only)");
      const plog = T.plog?.[String(played.id)] || [];
      ok(plog.length > 0 && plog[0].opp != null && plog[0].r != null, `per-match country log (${plog.length} entr${plog.length === 1 ? "y" : "ies"})`);
      const live = IS.intlOf(raw, s);
      ok(!!live?.live && live.live.ap > 0 && live.national.length === 1, "intlOf: the tour on now");
    }
  }
  ok(s.tournament.phase === "done", `tournament finished (${s.tournament.phase})`);
  const ghost = Object.values(s.tournament.stats).filter((r) => (r.g > 0 || r.a > 0) && r.ap === 0);
  ok(ghost.length === 0, `every scorer / assister has an appearance (${ghost.length} without)`);
  ok(viewChecked, "stats were checked mid-tournament");

  // ── Back at the club: folded into the real players ─────────────────────────
  const T = s.tournament;
  const best = Object.entries(T.stats)
    .filter(([id]) => clubIds.has(id))
    .sort((a, b) => b[1].ap - a[1].ap)[0];
  s = R(s, { type: A.CLOSE });
  ok(!s.tournament || s.tournament.phase !== "play", "closed");
  if (!best) {
    ok(false, "no club player played for England");
  } else {
    const [pid, st] = best;
    const p = s.teams.flatMap((t) => t.players).find((x) => String(x.id) === pid);
    const tour = p?.intl?.tours?.find((x) => x.key === "WC");
    ok(!!tour && tour.ap === st.ap && tour.g === st.g, `${p?.name}: World Cup folded in (${tour?.ap} caps, ${tour?.g} goals, finish "${tour?.finish}")`);
    const side = T.teams.find((t) => t.id === st.t);
    ok(!!side?.nation && p.intl.nation === side.nation && (p.intl.log || []).length === st.ap, `…nation ${p.intl.nation}, ${p.intl.log?.length} country games in his log`);
    ok((p.intl.log || []).every((x) => x.season != null && x.tn && x.on), "…log entries carry the season and both sides");
    const cs = B.getPlayerCareerStats(p);
    const clubApps = Object.values(p.statistics || {}).reduce((n, x) => n + (x?.appearances || 0), 0);
    ok(cs.appearances === clubApps + st.ap, `career apps = club ${clubApps} + country ${st.ap} (${cs.appearances})`);
    const io = IS.intlOf(p, s);
    ok(io && io.national.length === 1 && !io.live && io.totals.ap === st.ap, "intlOf after the tournament: one finished tour");
    const rows = CS.careerSeasonRows ? CS.careerSeasonRows(p, s) : null;
    ok(!rows || rows.every((r) => !r.intl), "club season rows don't list the tournament");

    // Career Stats = Season Stats + Country Stats (what the Career tab shows)
    const tb = IS.careerTables(p, io);
    const sumOf = (rows, f) => rows.reduce((n, r) => n + (r.totals[f] || 0), 0);
    for (const f of ["ap", "g", "a", "cs", "gc", "mp"]) {
      ok(tb.totals[f] === sumOf(tb.seasonRows, f) + sumOf(tb.natSeasons, f), `career ${f} = season rows ${sumOf(tb.seasonRows, f)} + country rows ${sumOf(tb.natSeasons, f)} (${tb.totals[f]})`);
    }
    ok(tb.natSeasons.length === 1 && tb.natSeasons[0].totals.ap === st.ap, "country rows: his World Cup");
    ok(tb.totals.ap === cs.appearances + C_est(p).ap, `career apps agree with the badge totals (+ estimated spells): ${tb.totals.ap}`);
    const wantR = (sumOf(tb.seasonRows, "rs") / 10 + sumOf(tb.natSeasons, "rs")) / (sumOf(tb.seasonRows, "rc") + sumOf(tb.natSeasons, "ap"));
    ok(Math.abs(tb.totals.rating - wantR) < 1e-9, `career rating from both tables (${tb.totals.rating.toFixed(2)})`);
    ok(tb.totals.motm === (p.statistics[season]?.motm || 0) + (tour.motm || 0) + Object.entries(p.statistics).filter(([k]) => Number(k) !== season).reduce((n, [, x]) => n + (x?.motm || 0), 0), `career MOTM club + country (${tb.totals.motm})`);
    // A Club World Cup tour is listed under the club's season (and counted once)
    const cwc = { tid: "t2029CWC", key: "CWC", kind: "clubs", name: "Club World Cup 2029", season: 9, teamId: s.playerTeam, ap: 3, g: 2, a: 0, rs: 21, cs: 0, gc: 0, mp: 270, motm: 1 };
    const tb2 = IS.careerTables(p, { ...io, tours: [...io.tours, cwc] });
    const cwcRow = tb2.seasonRows.find((r) => r.season === 9);
    ok(!!cwcRow && cwcRow.comps.some((c) => c.n === "Club World Cup 2029") && tb2.natSeasons.length === 1, "Club World Cup: under the club's season, not Country Stats");
    ok(tb2.totals.ap === tb.totals.ap + 3 && tb2.totals.g === tb.totals.g + 2 && tb2.totals.motm === tb.totals.motm + 1, "…and in the career totals once");
    // In the tournament view the tour is the overlay season: still counted once
    const view = { ...p, statistics: { ...p.statistics, 99: { intl: true, appearances: 5, goals: 5, motm: 5, matchRating: 35, matchRatingCount: 5 } } };
    ok(IS.careerTables(view, io).totals.ap === tb.totals.ap && IS.careerTables(view, io).totals.motm === tb.totals.motm, "the tournament overlay season isn't counted twice");

    // The club view of a season that includes the overlay isn't credited to a club
    const fake = { ...p, statistics: { ...p.statistics, [s.currentSeason]: { intl: true, appearances: 9, goals: 9 } } };
    const rows2 = CS.careerSeasonRows ? CS.careerSeasonRows(fake, s) : [];
    ok(!rows2.some((r) => r.season === s.currentSeason && (r.apps === 9 || r.appearances === 9)), "careerSeasonRows skips an intl season");
  }

  // ── Players outside the career's league keep their record (state.intlBank) ──
  // (a Serie A player at the World Cup, then the Gold Cup: his World Cup stays)
  {
    const inCareer = new Set(s.teams.flatMap((t) => t.players.map((p) => String(p.id))));
    const outsider = Object.entries(T.stats)
      .filter(([id, r]) => !inCareer.has(id) && r.ap > 0 && !/^g_|_f\d/.test(id))
      .sort((a, b) => b[1].ap - a[1].ap)[0];
    ok(!!s.intlBank && !!outsider, `bank filed after the tournament (${Object.keys(s.intlBank?.p || {}).length} players, ${Object.keys(s.intlBank?.t || {}).length} tournament)`);
    if (outsider) {
      const [oid, ost] = outsider;
      const fresh = { id: oid, name: ost.n, statistics: {} }; // rebuilt from the database: no intl of his own
      const io = IS.intlOf(fresh, s);
      ok(!!io && io.tours.length === 1 && io.tours[0].ap === ost.ap && io.tours[0].g === ost.g && io.tours[0].key === "WC", `${ost.n} (not in the league): World Cup kept (${io?.tours[0]?.ap} caps, ${io?.tours[0]?.g} goals)`);
      ok(!!io?.tours[0]?.finish && !!io.nation, `…with his nation (${io?.nation}) and finish (${io?.tours[0]?.finish})`);
      const tb = IS.careerTables(fresh, io);
      ok(tb.natSeasons.length === 1 && tb.totals.ap === ost.ap, "…in his Country Stats and career totals");
      const json = JSON.stringify(s.intlBank);
      ok(json.length < 140000, `bank stays small (${(json.length / 1024).toFixed(0)} KB for ${Object.keys(s.intlBank.p).length} players)`);
      // A second tournament: the same player rebuilt from the database again
      const fake2 = {
        id: "t_next", key: "GOLD", kind: "national", name: "Gold Cup 2027", short: "Gold Cup", year: 2027, season: s.currentSeason + 1, phase: "play",
        teams: [{ id: ost.t, name: io.teamName, nation: io.nation, players: [] }],
        stats: { [oid]: { n: ost.n, t: ost.t, ap: 2, g: 1, a: 0, rs: 14, cs: 0, motm: 0, yc: 0, rc: 0 } },
        plog: {},
      };
      const during = IS.intlOf(fresh, { ...s, tournament: fake2 });
      ok(!!during && during.tours.length === 2 && during.national.length === 2 && !!during.live && during.totals.ap === ost.ap + 2, `during the next tournament: both tours (${during?.tours.map((x) => x.short).join(" + ")}, ${during?.totals.ap} caps)`);
      const after = IS.foldIntlIntoCareer(s, { ...fake2, phase: "done" }, () => "Group stage");
      const io2 = IS.intlOf(fresh, after);
      ok(!!io2 && io2.tours.length === 2 && io2.totals.ap === ost.ap + 2 && io2.tours.some((x) => x.key === "WC"), "after it: the World Cup is still there, the Gold Cup added");
      ok(IS.careerTables(fresh, io2).natSeasons.length === 2, "…two Country Stats seasons");
      // He joins the career's league: his banked tours come with him and the bank lets go
      const joined = { ...s.teams[0].players[0], id: oid, name: ost.n, intl: undefined };
      const withHim = { ...after, teams: after.teams.map((t, i) => (i === 0 ? { ...t, players: [...t.players, joined] } : t)) };
      ok(IS.intlOf(joined, withHim)?.tours.length === 2, "signed into the league: intlOf still has both");
      const fake3 = { ...fake2, id: "t_next2", year: 2029, name: "Gold Cup 2029", season: s.currentSeason + 3, stats: { [oid]: { ...fake2.stats[oid] } } };
      const folded = IS.foldIntlIntoCareer(withHim, { ...fake3, phase: "done" }, () => "Winners");
      const him = folded.teams[0].players.find((x) => String(x.id) === oid);
      ok(him?.intl?.tours?.length === 3 && !folded.intlBank.p[oid], `next tournament folds onto him: ${him?.intl?.tours?.length} tours, bank entry moved`);
    }
  }

  // ── Badge progress: each requirement's own share ───────────────────────────
  const mk = (cs) => B.calculateBadgeProgress({ statistics: {} }, "POWER", cs);
  ok(mk({ shotsOnTarget: 16 }).bronze.progress === 64, `16/25 shots on target → 64% (${mk({ shotsOnTarget: 16 }).bronze.progress})`);
  ok(mk({ shotsOnTarget: 32 }).silver.progress === 64, `32/50 → 64% silver (${mk({ shotsOnTarget: 32 }).silver.progress})`);
  ok(mk({ shotsOnTarget: 25 }).bronze.progress === 100 && mk({ shotsOnTarget: 25 }).bronze.completed, "met → 100%");
  const d = mk({ shotsOnTarget: 100, goals: 12 }).diamond;
  ok(d.progress === 74 && !d.completed, `two requirements: (100% + 48%) / 2 → 74% (${d.progress})`);
  ok(mk({ shotsOnTarget: 99.9 }).diamond.progress <= 99, "never 100% before it's complete");

  // ── Tournament player stats screen ─────────────────────────────────────────
  const ST = IS;
  const goals = ST.boardRows(T, "g");
  ok(goals.length > 0 && goals.every((r, i) => i === 0 || goals[i - 1].g >= r.g), `goals board sorted (${goals[0]?.n} ${goals[0]?.g})`);
  const mine = ST.boardRows(T, "g", { mine: true });
  ok(mine.every((r) => r.t === T.userId), "My squad: only the manager's side");
  const rtg = ST.boardRows(T, "rtg");
  const min = ST.minRatedApps(Object.values(T.stats));
  ok(rtg.length > 0 && rtg.every((r) => r.ap >= min), `rating board needs ${min}+ apps`);
  ok(ST.boardRows(T, "cs").every((r) => r.pos === "GK"), "clean sheets: goalkeepers");
  const app = src("App.js");
  ok(/name="TournamentStats"/.test(app) && /guard\(TournamentStatsScreen\)/.test(app), "TournamentStats registered (guarded)");
  ok(/navigate\("TournamentStats"\)/.test(src("src/screens/tournament/TournamentHomeScreen.js")), "linked from the hub");
  ok(/navigate\("TournamentStats"\)/.test(src("src/screens/tournament/TournamentTeamScreen.js")), "linked from the team tab");

  // ── Static: flag, banner, player screen, draw ceremony ─────────────────────
  const ui = src("src/components/UI.js");
  ok(/nation \? flagEmoji\(nation\)/.test(ui) && /testID="team-flag"/.test(ui), "TeamBadge draws the country flag (no generated crest)");
  const md = src("src/screens/MatchDayScreen.js");
  const tb = md.indexOf("match.isTournament");
  ok(tb > 0 && tb < md.indexOf("noShootout", tb) && /Group stage match/.test(md), "match day: tournament banner before the two-leg check");
  const ps = src("src/screens/PlayerScreen.js");
  ok(/testID="country-stats"/.test(ps) && /title="Country Stats"/.test(ps), "player: Country Stats section");
  const iSeason = ps.indexOf('title="Season Stats"'), iCountry = ps.indexOf('title="Country Stats"'), iTeams = ps.indexOf('title="Teams"');
  ok(iSeason > 0 && iSeason < iCountry && iCountry < iTeams, "player: Country Stats sits below Season Stats");
  ok(/testID=\{`country-row-\$\{row\.season\}`\}/.test(ps) && /Season \{row\.season\}/.test(ps) && !/country-stats-grid/.test(ps), "player: country rows per season, expandable (no stat grid)");
  ok(/S\{natFirstSeason\} → Present/.test(ps) && !/National team ·/.test(ps), "player: Teams shows the country as S# → Present");
  const tsv = src("src/screens/tournament/TournamentStatsScreen.js");
  ok(/tabStrip: \{ flexGrow: 0, flexShrink: 0 \}/.test(tsv) && /style=\{styles\.tabStrip\}/.test(tsv), "stats screen: the tab strip never shrinks (labels not cut off)");
  ok(/statGrid\(careerCells/.test(ps) && /cells\.slice\(0, 3\), cells\.slice\(3, 6\)/.test(ps), "player: career stats two rows of three");
  ok(/testID="teams-national"/.test(ps), "player: national team in Teams");
  ok(/<ScrollView[^>]*\bhorizontal\b[^>]*testID=\{`honour-cabinet-/.test(ps) && !/cabinet: \{[^}]*flexWrap/.test(ps), "player: honours in one scrolling row");
  ok(/gamelog-intl-/.test(ps) && /\[\.\.\.\[\.\.\.teamMatches, \.\.\.worldGames\]\.sort\([^)]*\)[^,]*, \.\.\.intlGames\]/.test(ps), "player: country matches in the game log");
  const dc = src("src/components/draw/DrawCeremony.js");
  ok(/const ND = false/.test(dc), "draw: JS driver (no native static-prop swap)");
  ok(/setAnim\(new Animated\.Value\(0\)\)/.test(dc) && !/anim\.setValue\(0\)/.test(dc), "draw: a fresh Animated value per phase (no reset flash)");
  const pm = dc.match(/PHASE_MS = \{([^}]*)\}/);
  const reveal = pm && Number((pm[1].match(/reveal:\s*(\d+)/) || [])[1]);
  ok(reveal >= 2000, `draw: the reveal holds (${reveal} ms)`);

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
