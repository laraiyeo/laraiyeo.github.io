// Kick-off order matters for results (round 2 of the schedule work):
//  • the manager's match only plays the week's games that kick off before (or
//    with) it; the later ones are played as the week advances (or before his
//    next match that week), with the Team of the Week once the round is in
//  • the injury / suspension clocks still move once per manager matchday
//  • early kick-offs' cards are settled with the matchday (pendingDiscipline)
//  • cup / Europe / play-off draw mails name the date and kick-off, not "week N"
//  • a European league-phase mail is never built for a competition we're not in
//  • AI clubs trade only in the summer and January windows
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const S = h.req("src/utils/schedule.js");
const W = h.req("src/utils/weekFlow.js");
const EK = h.req("src/engine/earlyKickoffs.js");
const MF = h.req("src/engine/matchdayFinalizer.js");
const EF = h.req("src/utils/europeFlow.js");
const AT = h.req("src/utils/aiTransfers.js");
const E = h.req("src/engine/liveMatchEngine.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (c, m) => {
  if (!c) {
    fails++;
    console.log("  FAIL", m);
  }
};
const str = (v) => String(v);
const mine = (s, m) => str(m.homeTeam) === str(s.playerTeam) || str(m.awayTeam) === str(s.playerTeam);
const DATE_RE = /(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2} · \d{1,2}:\d{2} (AM|PM)/;

function playMatch(s, m) {
  const live = E.createLiveMatch({ match: m, homeTeam: s.teams.find((t) => t.id === m.homeTeam), awayTeam: s.teams.find((t) => t.id === m.awayTeam), playerTeamId: s.playerTeam, seed: 7 + s.currentWeek, tactics: s.tactics });
  E.simulateToEnd(live);
  return R(s, { type: A.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
}

(async () => {
  let s = await h.worldCareer("ENG1", "Tottenham");
  const me = s.playerTeam;

  console.log("== a Friday-night game leaves the weekend unplayed");
  {
    const wk = s.currentWeek;
    let my = s.matches.find((m) => m.week === wk && mine(s, m) && !m.isCup);
    // Our game on Friday night, everyone else Saturday–Monday
    s = { ...s, matches: s.matches.map((m) => (m.id === my.id ? { ...m, day: -1, kickoff: S.KO.FRIDAY } : m.week === wk && !m.isCup && m.day === -1 ? { ...m, day: 0, kickoff: S.KO.SAT } : m)) };
    my = s.matches.find((m) => m.id === my.id);
    // A club with a long injury and a suspension, to watch the clocks
    const other = s.teams.find((t) => t.id !== me && !t.guest);
    const pi = other.players[0].id;
    const ps = other.players[1].id;
    const myInj = s.teams.find((t) => t.id === me).players.slice(-1)[0].id;
    s = {
      ...s,
      teams: s.teams.map((t) =>
        t.id === other.id
          ? { ...t, players: t.players.map((p) => (p.id === pi ? { ...p, injured: 6 } : p.id === ps ? { ...p, suspended: 3, suspensionAge: 2 } : p)) }
          : t.id === me
            ? { ...t, players: t.players.map((p) => (p.id === myInj ? { ...p, injured: 6 } : p)) }
            : t,
      ),
    };
    const totwBefore = s.totw;
    const a = W.getContinueAction(s);
    ok(a.type === "match" && a.matchId === my.id, `the Friday game is next (${a.type} ${a.matchId})`);
    s = playMatch(s, s.matches.find((m) => m.id === my.id));
    const wkMs = s.matches.filter((m) => m.week === wk && !m.isFriendly);
    const later = wkMs.filter((m) => S.matchOrder(m) > S.matchOrder(my));
    ok(later.length > 0, "there are later games this week");
    ok(later.every((m) => !m.played), `games after ours are still to be played (${later.filter((m) => m.played).length} played)`);
    ok(wkMs.filter((m) => S.matchOrder(m) <= S.matchOrder(my)).every((m) => m.played), `games before / with ours are played ${JSON.stringify(wkMs.filter((m) => S.matchOrder(m) <= S.matchOrder(my) && !m.played).map((m) => [m.id, m.day, m.kickoff, m.homeTeam, m.awayTeam, m.isCup]))} me=${me}`);
    ok(s.totw === totwBefore, "no Team of the Week before the round is in");
    ok(!s.mailbox.some((m) => m.type === "totw" && m.subject === `Team of the Week — Week ${wk}`), "no TOTW mail yet");
    const pl = (st, id) => st.teams.flatMap((t) => t.players).find((p) => p.id === id);
    ok(pl(s, pi).injured === 5 && pl(s, myInj).injured === 5, `injuries heal one match at the matchday (${pl(s, pi).injured}, ${pl(s, myInj).injured})`);
    const susp = pl(s, ps).suspended;
    // Played table: only the clubs that have played
    const playedCount = s.league.reduce((n, r) => n + (r.played || 0), 0);
    ok(playedCount === 2 * wkMs.filter((m) => m.played && !m.isCup).length, `table counts only the games played (${playedCount})`);

    // Advance: the rest of the round, then the Team of the Week
    // No physio: a physio may heal an injury a week early at random (staffSystem.applyStaffWeek)
    s = { ...s, staff: { ...(s.staff || {}), physio: null } };
    const before = s;
    s = R(s, { type: A.ADVANCE_WEEK });
    ok(s.currentWeek === wk + 1, "week advanced");
    ok(s.matches.filter((m) => m.week === wk && !m.isFriendly).every((m) => m.played), "the whole round is played on advance");
    ok(s.totw && s.totw.week === wk, `Team of the Week for week ${wk} (${s.totw?.week})`);
    ok(pl(s, pi).injured === 5 && pl(s, myInj).injured === 5, `the clocks moved once this week, not twice (${pl(s, pi).injured}, ${pl(s, myInj).injured})`);
    ok(pl(s, ps).suspended === susp, `suspension clock moved once (${susp} → ${pl(s, ps).suspended})`);
    ok(s.league.reduce((n, r) => n + (r.played || 0), 0) === 2 * s.matches.filter((m) => m.week <= wk && m.played && !m.isCup && !m.isFriendly).length, "table complete at week end");
    void before;
  }

  console.log("== early kick-offs: cards settled with the matchday");
  {
    // Play on to a week where our game isn't the first one
    for (let g = 0; g < 8; g++) {
      const mm = s.matches.find((m) => m.week === s.currentWeek && mine(s, m) && !m.played);
      if (mm && EK.earlyFixtures(s).length) break;
      s = h.playWeek(s).s || s;
    }
    const early = EK.earlyFixtures(s);
    if (early.length) {
      const s2 = EK.simEarlyKickoffs(s, { gameReducer: R, gameActions: A });
      const ids = new Set(early.map((m) => m.id));
      ok(s2.matches.filter((m) => ids.has(m.id)).every((m) => m.played && m.pendingDiscipline), "early games played, cards pending");
      const my = EK.userFixture(s2);
      const s3 = playMatch(s2, my);
      ok(s3.matches.filter((m) => ids.has(m.id)).every((m) => !m.pendingDiscipline), "cards settled at the matchday");
      s = s3;
    } else console.log("  (no week with early kick-offs found — skipped)");
  }

  console.log("== draw mails name the date and kick-off");
  {
    for (let g = 0; g < 40 && !(s.mailbox || []).some((m) => /draw/i.test(m.subject) && m.type === "cup" && m.season === s.currentSeason && /Cup|Pokal|Copa|Coppa|Coupe/.test(m.subject) && !/bye/i.test(m.body)); g++) {
      const r = h.playWeek(s);
      s = r.s || s;
      if (r.ended) break;
    }
    const draws = (s.mailbox || []).filter((m) => m.type === "cup" && /draw/i.test(m.subject));
    ok(draws.length > 0, "some draw mails");
    draws.forEach((m) => ok(!/\bweek \d+/i.test(m.body), `no "week N" in "${m.subject}": ${m.body.slice(0, 140)}`));
    const withFixture = draws.filter((m) => /drawn|draw:|MD1|1st leg|await/.test(m.body));
    withFixture.forEach((m) => ok(DATE_RE.test(m.body), `date + kick-off in "${m.subject}": ${m.body.slice(0, 160)}`));
    const euroDraw = draws.find((m) => /league phase draw/.test(m.subject));
    if (euroDraw) {
      ok((euroDraw.data?.rows || []).every((r) => DATE_RE.test(r.when || "")), "European fixture rows carry the date");
      // The date in the mail is the fixture's stored date (never changed after)
      const first = (euroDraw.data?.rows || [])[0];
      const fm = s.matches.find((m) => m.id === first?.matchId);
      ok(fm && S.matchWhen(fm, s.currentSeason) === first.when, `mail date matches the fixture (${first?.when} / ${fm && S.matchWhen(fm, s.currentSeason)})`);
    }
  }

  console.log("== European league-phase mail only for our competition");
  {
    const comps = s.world?.europe?.comps || {};
    const other = Object.values(comps).find((c) => !(c.order || []).map(str).includes(str(me)));
    if (other) {
      const x = { ...s, euro: { season: s.currentSeason, key: other.key, weeks: s.euro?.weeks || { md: [], ko: [] }, phaseDone: false, out: false, done: false, koDone: {} }, world: { ...s.world, europe: { ...s.world.europe, comps: { ...comps, [other.key]: { ...other, played: other.md } } } } };
      const y = EF.progressEurope(x, {});
      ok(!(y.mailbox || []).some((m) => /of \d+ \(W/.test(m.body) && /^0th|0th of/.test(m.body)), "no 0th-of-36 mail");
      ok(!(y.mailbox || []).some((m) => /Wundefined/.test(m.body)), "no Wundefined mail");
      ok(y.euro?.skipped, "foreign competition is skipped");
    } else console.log("  (no foreign competition — skipped)");
  }

  console.log("== AI transfer windows");
  {
    const win = Array.from({ length: 40 }, (_, i) => AT.aiTransferWindow(i + 1, 1));
    ok(win[0] === "summer", "week 1: summer window");
    ok(win.filter((w) => w === "summer").length >= 2 && win.filter((w) => w === "summer").length <= 4, `summer window lasts 2–4 weeks (${win.filter((w) => w === "summer").length})`);
    ok(win.filter((w) => w === "january").length >= 4 && win.filter((w) => w === "january").length <= 6, `January window 4–6 weeks (${win.filter((w) => w === "january").length})`);
    ok(win[9] === null && win[30] === null, "closed in October and April");
    const jan = win.indexOf("january") + 1;
    const d = S.matchDateOf({ week: jan, day: 0, kickoff: 900, season: 1 }, 1);
    ok(d.getMonth() === 0, `January window starts in January (${d})`);
    const shut = AT.processAITransfers(s.teams, 10, 1, me);
    ok(shut.transfers.length === 0 && shut.updatedTeams === s.teams, "no AI deals with the window shut");
    let n = 0;
    for (let w = 1; w <= 3; w++) n += AT.processAITransfers(s.teams.map((t) => ({ ...t, budget: 3e8 })), w, 1, me).transfers.length;
    ok(n > 0, `AI clubs deal in the summer window (${n})`);
  }

  console.log("== custom squad picks: the club that lost a player promotes a replacement");
  {
    const CS = h.req("src/utils/customSquad.js");
    const big = [{ id: "B", name: "B", budget: 0, players: Array.from({ length: 25 }, (_, i) => ({ id: `b${i}`, position: i < 3 ? "GK" : "DEF", overall: 70 })) }, { id: "ME", name: "Me", players: [] }];
    const out = CS.applySquadToWorld(big, [{ id: "b0", position: "GK", overall: 74, squadPrice: 1e6 }], { customTeamId: "ME", makePlayer: gs.generateRandomPlayer });
    const b = out[0];
    ok(!b.players.some((p) => p.id === "b0") && b.players.length === 25 && b.players.some((p) => p.replacementFor === "b0" && p.position === "GK"), "picked keeper replaced by a generated keeper (squad of 25 kept)");
    ok(b.budget === 1e6, "club paid for the pick");
  }

  console.log("== board objective follows the division; positions from the sorted table");
  {
    const teams = Array.from({ length: 24 }, (_, i) => ({ id: `t${i}`, players: Array.from({ length: 16 }, () => ({ overall: 80 - i })) }));
    const base = { teams, league: [], currentSeason: 2, leagueData: { level: 2 } };
    const at = (id) => W.getBoardObjective({ ...base, playerTeam: id });
    ok(at("t0").target === 2 && /promotion/i.test(at("t0").label), `favourites: automatic promotion (${at("t0").label})`);
    ok(at("t4").target === 6 && /play-off/i.test(at("t4").label), `contenders: play-offs (${at("t4").label})`);
    ok(!/Champions|Europe/.test(at("t9").label) && /relegation/i.test(at("t23").label), `no European target below the top flight (${at("t9").label} / ${at("t23").label})`);
    ok(/Champions/.test(W.getBoardObjective({ ...base, leagueData: { level: 1 }, playerTeam: "t3" }).label), "top flight keeps the European targets");
    // An unsorted table still gives the right position
    const league = [{ teamId: "t1", points: 3 }, { teamId: "t0", points: 9 }, { teamId: "t2", points: 6 }];
    ok(W.getBoardObjective({ ...base, league, playerTeam: "t0" }).pos === 1, "position read from the sorted table");
    const secs = S.fixtureSections([1, 2, 3, 4, 5].map((i) => ({ id: i, week: 1, day: 0, kickoff: 700 + i * 10, homeTeam: i === 5 ? "me" : `h${i}`, awayTeam: `a${i}` })), { playerTeam: "me", collapsed: 2 });
    ok(secs[0].visible.some((m) => m.id === 5) && secs[0].visible.length === 2 && secs[0].visible[0].id === 1 && secs[0].hidden === 3, `collapsed date shows the manager's game (${secs[0].visible.map((m) => m.id)})`);
  }

  console.log(fails ? `\n${fails} schedule round-2 check(s) FAILED` : "\nall schedule round-2 checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
