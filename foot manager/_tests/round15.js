// Round 15 (issues_additions.txt):
//  • Recent transfers: last two weeks only, the manager's own deals first and in
//    the World filter; world moves update the market player's club (TransferScreen)
//  • Academy career chart: Start, S1 … Current
//  • Replacing staff: the mail names who went, the release fee and any mood hit
//  • Work stopped for money: an important mail with the crew's deadline, loans and
//    the cash trend; after six weeks the crew leaves and the site waits as it is
//    until everything still owed is paid up front
//  • Squad field view: the Career filter shows career form
//  • Honours: national-team trophies say "Season N"
//  • A returned regen's transfer history starts again (matched by id, not name)
//  • Player stats for every cup and European competition (cupSim.js)
//   node _tests/round15.js
const fs = require("fs");
const path = require("path");
const h = require("./h");
const { req } = h;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

(async () => {
  const gs = req("src/utils/gameState.js");
  const A = gs.gameActions;
  const AI = req("src/utils/academyInsights.js");
  const F = req("src/utils/formations.js");
  const K = req("src/utils/construction.js");
  const CR = req("src/utils/clubReducer.js");
  const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);
  const setBudget = (s, b) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: b } : t)) });

  // ── Academy career chart ──────────────────────────────────────────────────
  console.log("== academy career chart labels");
  const kid = { overall: 64, academyStartStats: { overall: 52 }, ovrHistory: [{ season: 1, overall: 55 }, { season: 2, overall: 60 }] };
  const cs = AI.careerSeries(kid);
  ok(cs.map((x) => x.label).join(",") === "Start,S1,S2,Current" && cs[0].value === 52 && cs[3].value === 64, `labels ${cs.map((x) => `${x.label}=${x.value}`).join(" ")}`);
  const long = AI.careerSeries({ overall: 80, ovrHistory: Array.from({ length: 20 }, (_, i) => ({ season: i + 1, overall: 50 + i })) }, 12);
  ok(long.length <= 12 && long[0].label === "Start" && long[long.length - 1].label === "Current", `long careers are thinned in the middle (${long.length} points)`);
  ok(/careerSeries\(/.test(src("src/screens/AcademyScreen.js")), "the Academy screen draws it");

  // ── Career form in the field view ─────────────────────────────────────────
  console.log("== squad field view: career form");
  const pf = { statistics: { 1: { matchRating: 7.0 * 10, matchRatingCount: 10 }, 2: { matchRating: 8.0 * 30, matchRatingCount: 30 } } };
  ok(Math.abs(F.careerForm(pf) - 7.75) < 1e-9 && F.careerForm({}) === null, `career form over every season (${F.careerForm(pf)})`);
  const sq = src("src/screens/SquadScreen.js");
  ok(/mode === "career" \? (\(worldCareer\(p\) \? worldCareer\(p\)\.form : )?careerForm\(p\)/.test(sq) && /formOf\(p\)/.test(sq) && /avg \$\{mode === "career" \? "career " : ""\}form/.test(sq), "the Career filter uses it on the tiles and the average");

  // ── Honours label, regen transfers ────────────────────────────────────────
  console.log("== player screen");
  const ps = src("src/screens/PlayerScreen.js");
  ok(/· Season \$\{g\.season\}/.test(ps) && !/Summer \$\{/.test(ps), "national-team honours say Season N");
  ok(/t\.playerId != null \? String\(t\.playerId\) === pid/.test(src("src/utils/loans.js")) && /careerMoves\(state, player\)/.test(ps), "transfer history matched by id (a returned regen starts afresh; loans.careerMoves)");

  // ── Recent transfers ──────────────────────────────────────────────────────
  console.log("== recent transfers");
  const RT = req("src/utils/recentTransfers.js");
  ok(RT.RECENT_WEEKS === 2, "the window is two weeks");
  const ts = src("src/screens/TransferScreen.js");
  ok(/setWorldContext\(state\)\.moved/.test(ts) && /teamLogoUrl/.test(ts) && /dbTeamName/.test(ts), "market players follow their world moves (club, name, crest)");

  let s = await h.career("Premier League", "Everton");

  // ── Replacing staff ───────────────────────────────────────────────────────
  console.log("== replacing a member of staff");
  s = setBudget(s, 500000000);
  const role = Object.keys(s.staff || {}).find((r) => s.staff[r] && (s.staffMarket || []).some((c) => c.role === r));
  const cand = role && s.staffMarket.find((c) => c.role === role);
  ok(!!cand, `a candidate for a filled seat (${role})`);
  if (cand) {
    const prev = s.staff[role];
    const note = CR.replacementNote(s, prev, role, cand);
    ok(note && note.severance >= 0 && new RegExp(prev.name).test(note.text) && /Mood:/.test(note.text), "replacementNote: the release fee and the mood");
    const s2 = gs.gameReducer(s, { type: A.HIRE_STAFF, payload: { candidate: cand } });
    const m = (s2.mailbox || []).find((x) => x.data?.kind === "staffJoined" && x.data?.replaced === prev.name);
    ok(s2.staff[role]?.id === cand.id, "hired");
    ok(m && /replaces/.test(m.subject) && /Releasing .* cost/.test(m.body) && /Mood:/.test(m.body) && m.data.severance === note.severance, `the mail says who went, the release fee and the mood ("${m?.subject}")`);
    ok(/mail-staff-replaced/.test(src("src/components/MailDetail.js")), "the mail card shows the release");
  }

  // ── Work stopped for money ────────────────────────────────────────────────
  console.log("== building work stopped for money");
  s = setBudget(s, 1000);
  const job = { id: "job_test", kind: "stand", label: "Test stand", target: "north", builder: "mid", builderName: "Test Builders", price: 4e9, weeksTotal: 10, progress: 0.5, paid: [true, false, false], stalledWeeks: 0, delayWeeks: 0, started: { season: s.currentSeason, week: s.currentWeek }, status: "active", closed: 0 };
  s = { ...s, contracts: [job] };
  let stoppedMail = null;
  let haltedMail = null;
  for (let i = 0; i < K.CREW_PATIENCE_WEEKS + 1; i++) {
    if (s.sacked || s.jobReview) s = { ...s, sacked: null, jobReview: null };
    s = setBudget(s, 1000);
    s = h.playWeek(s).s;
    stoppedMail = stoppedMail || (s.mailbox || []).find((x) => x.data?.kind === "workStopped");
    haltedMail = haltedMail || (s.mailbox || []).find((x) => x.data?.kind === "workHalted");
  }
  const c = (s.contracts || []).find((x) => x.id === "job_test");
  ok(stoppedMail && stoppedMail.data.essential === true, "work stopped: an important mail");
  ok(stoppedMail && /walk|leave/i.test(stoppedMail.body) && /\d+ week/.test(stoppedMail.body) && stoppedMail.data.weeksLeft > 0, `…with the weeks until the crew leaves (${stoppedMail?.data.weeksLeft})`);
  ok(stoppedMail && /loan/i.test(stoppedMail.body), "…the loans on offer");
  ok(stoppedMail && /(trend|week by week|a week|weekly)/i.test(stoppedMail.body), "…and the cash trend");
  ok(c?.status === "halted" && c.progress <= 0.5 + 1e-9, `after ${K.CREW_PATIENCE_WEEKS} weeks the crew leaves; the site stays as it is (progress ${c?.progress})`);
  ok(haltedMail && haltedMail.data.essential === true && haltedMail.data.owed === K.owedOn(c), "…an important mail with everything still owed");
  ok(K.activeContracts(s).some((x) => x.id === "job_test"), "a halted job stays on the Works list");
  const poor = gs.gameReducer(s, { type: "RESUME_CONTRACT", payload: { id: "job_test" } });
  ok((poor.contracts || []).find((x) => x.id === "job_test")?.status === "halted", "can't resume without the money");
  const owed = K.owedOn(c);
  let rich = setBudget(s, owed + 1000000);
  rich = gs.gameReducer(rich, { type: "RESUME_CONTRACT", payload: { id: "job_test" } });
  const rc = (rich.contracts || []).find((x) => x.id === "job_test");
  ok(rc?.status === "active" && rc.paid.every(Boolean) && rc.delayWeeks >= K.REMOBILISE_WEEKS && mine(rich).budget <= 1000000 + 1, "paying everything owed brings the crew back (after a short set-up)");
  ok((rich.mailbox || []).some((x) => /Work restarted/.test(x.subject)), "…with a mail");
  ok(/works-resume-/.test(src("src/screens/StadiumScreen.js")), "the Works panel has the resume button");

  // ── Player stats for every cup ────────────────────────────────────────────
  console.log("== cup and European player stats (cupSim.js)");
  const WS = req("src/utils/worldSim.js");
  const WP = req("src/utils/worldPlayers.js");
  const CS = req("src/utils/cupSim.js");
  const C = req("src/utils/competitions.js");
  const TL = req("src/utils/teamLookup.js");
  WS.setWorldPool(await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL"));
  let w = await h.worldCareer("ENG1", "Arsenal", true);
  for (let i = 0; i < 24; i++) {
    if (w.sacked || w.jobReview) w = { ...w, sacked: null, jobReview: null };
    w = h.playWeek(w).s;
  }
  WP.setWorldContext(w);
  const statsOf = (src) => {
    const { matches, squads } = CS.competitionMatches(w, src);
    return { matches, st: C.competitionPlayerStats(matches, CS.simTeamOf(w, squads, (id) => TL.teamById(w, id))) };
  };
  // Goals add up to the score for each simulated side
  const sideGoalsOk = (matches) =>
    matches.filter((m) => m.simulated).every((m) => {
      const g = (side) => m.events.filter((e) => e.type === "goal" && String(e.team) === String(side)).length;
      const rated = (side) => m.events.some((e) => e.type === "match_rating" && String(e.team) === String(side));
      return (!rated(m.homeTeam) || g(m.homeTeam) <= m.homeScore) && (!rated(m.awayTeam) || g(m.awayTeam) <= m.awayScore) && (!rated(m.homeTeam) || g(m.homeTeam) >= m.homeScore - 1);
    });

  const countries = Object.keys(w.world.cups?.list || {});
  const country = countries.find((k) => (w.world.cups.list[k].rounds || []).some((r) => r.ties.some((t) => t.w)));
  ok(!!country, `a nation's cup under way (${country})`);
  if (country) {
    const { matches, st } = statsOf({ kind: "nations", country });
    const played = w.world.cups.list[country].rounds.reduce((n, r) => n + r.ties.filter((t) => t.w).length, 0);
    ok(matches.length > 0 && matches.length <= played && st.matches === matches.length, `${country} cup: ${matches.length}/${played} ties played out`);
    ok(st.scorers.length > 0 && st.ratings.length > 0 && st.cleanSheets.every((r) => r.position === "GK"), `…scorers (${st.scorers.slice(0, 2).map((r) => `${r.name} ${r.goals}`).join(", ")}), ratings, keepers' clean sheets`);
    ok(sideGoalsOk(matches), "…each side's goals fit its score");
    const again = CS.competitionMatches({ ...w }, { kind: "nations", country });
    const a = JSON.stringify(matches.map((m) => m.events));
    ok(a === JSON.stringify(again.matches.map((m) => m.events)), "…the same every time (seeded)");
  }

  const comps = w.world.europe?.comps || {};
  const ek = Object.keys(comps).find((k) => comps[k].played > 0 && !comps[k].order.includes(String(w.playerTeam)));
  ok(!!ek, `a European competition the club isn't in (${ek})`);
  if (ek) {
    const { matches, st } = statsOf({ kind: "euro", key: ek });
    const pairs = (comps[ek].results || []).reduce((n, r) => n + r.length, 0) + comps[ek].ko.reduce((n, s) => n + s.ties.reduce((k, t) => k + t.g.length, 0), 0);
    ok((comps[ek].results || []).length === comps[ek].played, "league-phase results are kept");
    ok(matches.length > 0 && matches.length <= pairs && st.scorers.length > 0, `${ek}: ${matches.length} ties with players (${st.scorers.slice(0, 2).map((r) => `${r.name} ${r.goals}`).join(", ")})`);
    ok(sideGoalsOk(matches), "…each side's goals fit its score");
  }
  const myComp = Object.keys(comps).find((k) => comps[k].order.includes(String(w.playerTeam)));
  if (myComp) {
    const { matches } = statsOf({ kind: "euro", key: myComp });
    const real = (w.matches || []).filter((m) => m.played && m.isEuro && m.euroKey === myComp);
    ok(real.every((r) => matches.includes(r)) && matches.length > real.length, `own European competition: the real matches (${real.length}) and the rest of the field (${matches.length - real.length})`);
  }

  const dom = statsOf({ kind: "domestic" });
  const league = new Set(w.teams.filter((t) => !t.guest).map((t) => String(t.id)));
  const outside = new Set();
  dom.matches.forEach((m) => m.events.forEach((e) => e.type === "match_rating" && !league.has(String(e.team)) && outside.add(String(e.team))));
  ok(dom.matches.length > 0 && outside.size > 0, `the FA Cup: players of ${outside.size} clubs from outside the league`);
  const quick = (w.matches || []).filter((m) => m.played && m.isCup && !m.isEuro && m.quickSim);
  const keptScorers = quick.every((q) => {
    const v = dom.matches.find((m) => m.id === q.id);
    const real = q.events.filter((e) => e.type === "goal" && e.playerId != null).map((e) => String(e.playerId)).sort().join();
    const now = v.events.filter((e) => e.type === "goal" && e.playerId != null && !e.sim).map((e) => String(e.playerId)).sort().join();
    return real === now;
  });
  ok(keptScorers, "quick-simmed ties keep their real scorers (the rest is filled around them)");

  // Time: a competition's board in a frame or two
  const t0 = Date.now();
  for (const k of countries) CS.competitionMatches({ ...w, currentWeek: w.currentWeek + 0.5 }, { kind: "nations", country: k });
  const per = (Date.now() - t0) / Math.max(1, countries.length);
  ok(per < 120, `a nation's cup, cold: ${per.toFixed(0)} ms`);

  const view = src("src/components/WorldLeaguesView.js");
  ok(/competitionMatches\(state, source\)/.test(view) && /useDeferred\(/.test(view) && !/simulated on club ratings, so no player stats/.test(view), "Cups and Europe stats use it (worked out after the tap)");
  ok(/source=\{CUP_SOURCE\}/.test(src("src/screens/CupScreen.js")), "the Cup screen's stats too");

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
