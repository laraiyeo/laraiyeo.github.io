// Board jeopardy (jobSecurity.js): below 45% board confidence the manager's
// position is under review for 4 competitive matches; recovery ends it,
// running out (or 0%) gets him sacked. Sacked → exactly 5 job offers shaped
// by the league and his record, and he must take one (SackedModal).
const fs = require("fs");
const path = require("path");
const h = require("./h");
const { req, career, playWeek, worldCareer } = h;

let fails = 0;
const ok = (c, msg) => {
  console.log(`${c ? "ok  " : "FAIL"} ${msg}`);
  if (!c) fails++;
};
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

(async () => {
  const gs = req("src/utils/gameState.js");
  const JS = req("src/utils/jobSecurity.js");
  const mine = (s) => (m) => !m.played && !m.isFriendly && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam);
  // Mark the manager's next competitive match played (what a real matchday does to the fixture)
  const playOne = (s) => {
    const m = s.matches.filter(mine(s)).sort((a, b) => a.week - b.week)[0];
    return { ...s, matches: s.matches.map((x) => (x === m ? { ...x, played: true, homeScore: 0, awayScore: 1 } : x)) };
  };
  const playFriendly = (s) => {
    const other = s.teams.find((t) => t.id !== s.playerTeam);
    return { ...s, matches: [...s.matches, { id: "fr_test", homeTeam: s.playerTeam, awayTeam: other.id, played: true, isFriendly: true, isCup: true, week: s.currentWeek, season: s.currentSeason, homeScore: 1, awayScore: 0 }] };
  };

  const fresh = await career("Premier League", "Everton");
  // A new career has a 6-week honeymoon: no review yet
  ok(!JS.checkJobSecurity({ ...fresh, managerTrust: 30 }).jobReview, "no review in the first weeks of a new career");
  // The mechanics with a default board (45% review, dismissal at 0%); every club's own limits: round19.js
  const base = { ...fresh, currentWeek: 10, board: { teamId: String(fresh.playerTeam), season: fresh.currentSeason, review: 45, sackAt: 0, ultimatum: 25, label: "Measured" } };

  // ── Review starts below 45 ──
  let s = JS.checkJobSecurity({ ...base, managerTrust: 45 });
  ok(!s.jobReview, "45% is safe: no review");
  s = JS.checkJobSecurity({ ...base, managerTrust: 44 });
  ok(s.jobReview && s.jobReview.matchesLeft === 5, "44%: position under review with 5 matches left");
  ok(s.mailbox[0].subject === "Your position is under review" && /45%/.test(s.mailbox[0].body) && /5 competitive matches/.test(s.mailbox[0].body), "review mail explains the 45% target and the 5 matches");
  ok(JS.checkJobSecurity(s) === s, "idempotent when nothing changed");
  ok(JS.boardReviewStatus(s)?.matchesLeft === 5 && JS.boardReviewStatus(s)?.target === 45, "boardReviewStatus for the UI");

  // ── Counts down only on competitive matches ──
  let r = JS.checkJobSecurity(playFriendly(s));
  ok(r.jobReview.matchesLeft === 5, "a friendly doesn't count down");
  r = JS.checkJobSecurity({ ...r, currentWeek: r.currentWeek + 1 });
  ok(r.jobReview.matchesLeft === 5, "a week without a match doesn't count down");
  r = JS.checkJobSecurity(playOne(r));
  ok(r.jobReview.matchesLeft === 4, "a competitive match counts down (4 left)");
  r = JS.checkJobSecurity({ ...playOne(r), managerTrust: 20 });
  ok(r.jobReview.matchesLeft === 3 && r.mailbox[0].subject === "Board ultimatum", "≤25% during a review: one final warning");
  const r2 = JS.checkJobSecurity({ ...r, managerTrust: 18 });
  const ults = (q) => q.mailbox.filter((m) => m.subject === "Board ultimatum").length;
  ok(ults(r2) === ults(r) && r2.jobReview.lowest === 18, "only one ultimatum per review (lowest still tracked)");

  // ── Recovery ends the review ──
  const rec = JS.checkJobSecurity({ ...r, managerTrust: 46 });
  ok(!rec.jobReview && rec.mailbox[0].subject === "The board review is over", "back to 45%+: review over, relief mail");
  ok(!JS.checkJobSecurity({ ...rec, managerTrust: 40 }).jobReview, "no new review in the same week one ended");
  ok(!!JS.checkJobSecurity({ ...rec, managerTrust: 40, currentWeek: rec.currentWeek + 1 }).jobReview, "a new review the week after");

  // ── Expiry sacks ──
  let x = r;
  for (let i = 0; i < 3; i++) x = JS.checkJobSecurity(playOne(x));
  ok(!!x.sacked && x.sacked.reason === "review" && !x.jobReview, "review runs out below 45% → sacked");
  ok(x.mailbox[0].id.startsWith("mail_sacked_") && x.sacked.offers.every((o) => x.mailbox[0].body.includes(o.name)), "sacking mail lists every offer");
  // ── On course for the season objective: one reprieve a season ──
  const onTrack = (s0) => ({ ...s0, league: s0.league.map((e) => ({ ...e, played: 10, points: e.teamId === s0.playerTeam ? 30 : 10 })) });
  let rp = onTrack(r);
  for (let i = 0; i < 3; i++) rp = JS.checkJobSecurity(playOne(rp));
  ok(!rp.sacked && !rp.jobReview && rp.jobReprieve?.season === rp.currentSeason, "review runs out but on course for the objective → reprieve, not sacked");
  ok(rp.managerTrust >= 45 && rp.mailbox[0].id.startsWith("mail_review_reprieve_"), "reprieve: confidence back to 45%, mail explains it");
  let rp2 = JS.checkJobSecurity({ ...rp, managerTrust: 40, currentWeek: rp.currentWeek + 1 });
  ok(!!rp2.jobReview, "a second review the same season");
  for (let i = 0; i < 5 && !rp2.sacked; i++) rp2 = JS.checkJobSecurity(playOne(rp2));
  ok(!!rp2.sacked && rp2.sacked.reason === "review", "only one reprieve a season: second expiry sacks");
  // ── 0% sacks at once ──
  const z = JS.checkJobSecurity({ ...base, managerTrust: 0 });
  ok(!!z.sacked && z.sacked.reason === "zero", "0% → sacked immediately");
  // ── New-club grace ──
  const g = { ...base, managerTrust: 30, jobStarted: { season: base.currentSeason, week: base.currentWeek } };
  ok(!JS.checkJobSecurity(g).jobReview && !JS.checkJobSecurity({ ...g, currentWeek: g.currentWeek + 5 }).jobReview, "no review in the first 6 weeks at a new club");
  ok(!!JS.checkJobSecurity({ ...g, currentWeek: g.currentWeek + 6 }).jobReview, "review possible from week 7 at the club");

  // ── Through the real reducer: trust low → review mail → matches → sacked ──
  let p = { ...base, managerTrust: 30 };
  p = playWeek(p).s;
  ok(!!p.jobReview || !!p.sacked || (p.managerTrust ?? 0) >= 45, "reducer: review starts after a week below 45%");
  for (let i = 0; i < 12 && !p.sacked; i++) p = playWeek({ ...p, managerTrust: Math.min(p.managerTrust, 30) }).s;
  ok(!!p.sacked && p.sacked.reason === "review", "reducer: sacked when the review expires");
  ok(req("src/utils/weekFlow.js").getContinueAction(p).type === "sacked", "continue button: Job Centre");

  // ── Offers: exactly 5, distinct, not the old club, in the league, deterministic ──
  const offers = x.sacked.offers;
  const leagueIds = new Set(x.league.map((e) => String(e.teamId)));
  ok(offers.length === 5, `exactly 5 offers (${offers.length})`);
  ok(new Set(offers.map((o) => String(o.teamId))).size === 5, "5 different clubs");
  ok(offers.every((o) => String(o.teamId) !== String(x.playerTeam)), "never the club that sacked you");
  ok(offers.every((o) => leagueIds.has(String(o.teamId))), "all from the manager's league");
  ok(offers.every((o) => o.name && o.reason && o.strength > 0 && o.tierLabel && o.league), "each offer: name, reason, strength, tier, league");
  ok(offers[0].tier === "reach" && offers[4].tier === "safe" && offers.slice(1, 4).every((o) => o.tier === "fit"), "band: 1 ambitious, 3 at level, 1 safe");
  ok(JSON.stringify(JS.jobOffers(x)) === JSON.stringify(JS.jobOffers(x)), "deterministic for a given state");

  // ── Record → better offers ──
  const s2 = { ...base, currentSeason: 2, matches: base.matches.map((m) => ({ ...m, season: 2 })) };
  const me = s2.teams.find((t) => t.id === s2.playerTeam);
  const great = {
    ...s2,
    seasonHistory: [{ season: 1, position: 1, points: 90, league: "Premier League", level: 1 }],
    lastSeasonReview: { season: 1, objectives: [{ label: "Win", main: true, achieved: true }, { label: "x", achieved: true }], awardLines: [{ rank: 1 }] },
    teams: s2.teams.map((t) => (t.id === me.id ? { ...t, trophies: [{ season: 1, name: "FA Cup" }, { season: 1, name: "UEFA Europa League" }] } : t)),
  };
  const poor = { ...s2, seasonHistory: [{ season: 1, position: 17, points: 30, league: "Premier League", level: 1 }], lastSeasonReview: { season: 1, objectives: [{ label: "Top half", main: true, achieved: false }], awardLines: [] } };
  const recG = JS.managerRecord(great);
  const recP = JS.managerRecord(poor);
  ok(recG.score > 1.5 && recP.score < 0, `record scores: great ${recG.score}, poor ${recP.score}`);
  const oG = JS.jobOffers(great);
  const oP = JS.jobOffers(poor);
  ok(avg(oG.map((o) => o.strength)) > avg(oP.map((o) => o.strength)), `great record → stronger offers (${avg(oG.map((o) => o.strength)).toFixed(1)} vs ${avg(oP.map((o) => o.strength)).toFixed(1)})`);
  ok(/title|FA Cup|Europa/.test(oG[0].reason), `reasons mention the accolades ("${oG[0].reason}")`);
  ok(oG.length === 5 && oP.length === 5, "5 offers either way");

  const champ = await career("Championship", "");
  const oC = JS.jobOffers({ ...champ, managerTrust: 0 });
  ok(oC.length === 5 && avg(offers.map((o) => o.strength)) > avg(oC.map((o) => o.strength)), `higher league → stronger offers (PL ${avg(offers.map((o) => o.strength)).toFixed(1)} vs Championship ${avg(oC.map((o) => o.strength)).toFixed(1)})`);

  // ── Taking a job ──
  const pick = offers[2];
  const j = gs.gameReducer(x, { type: gs.gameActions.TAKE_JOB, payload: { teamId: pick.teamId } });
  ok(String(j.playerTeam) === String(pick.teamId) && !j.sacked && !j.jobReview, "TAKE_JOB: new club, not sacked, no review");
  ok(j.managerTrust === 60 && j.jobStarted?.week === x.currentWeek, "fresh board confidence and new-club grace");
  ok(j.seasonObjectives?.list?.length > 0 && j.seasonObjectives !== x.seasonObjectives, "objectives regenerated");
  ok(!!j.ground && !!j.fans && (j.sponsors || []).every((d) => d.inherited) && j.mailbox.some((m) => m.subject === "Welcome to " + pick.name) && j.mailbox.some((m) => m.subject === "What you inherit at " + pick.name), "club systems rebuilt (the new club's own sponsors), welcome and hand-over mails");
  let k = j;
  for (let i = 0; i < 3; i++) k = playWeek(k).s;
  ok(String(k.playerTeam) === String(pick.teamId) && !k.sacked && k.currentWeek > j.currentWeek, "3 weeks at the new club play fine");

  // ── World career: offers from the manager's league, and from other leagues (foreignJob.js, round 18) ──
  const w = await worldCareer("ENG2", "");
  const wz = JS.checkJobSecurity({ ...w, managerTrust: 0 });
  const wIds = new Set(w.league.map((e) => String(e.teamId)));
  const wHome = wz.sacked.offers.filter((o) => !o.foreign);
  const wAbroad = wz.sacked.offers.filter((o) => o.foreign);
  ok(wHome.length === 3 && wHome.every((o) => wIds.has(String(o.teamId))), "world career: 3 offers from the manager's league, all takeable");
  ok(wAbroad.length >= 2 && wAbroad.every((o) => !wIds.has(String(o.teamId)) && w.world.teams[String(o.teamId)]), "world career: offers from other leagues too");
  const wj = gs.gameReducer(wz, { type: gs.gameActions.TAKE_JOB, payload: { teamId: wHome[0].teamId } });
  ok(String(wj.playerTeam) === String(wHome[0].teamId) && !wj.sacked, "world career: taking an offer works");

  // ── Old save: dismissed with 3 offers → 5 on load / when the modal asks ──
  const oldSacked = { season: 1, week: 2, teamName: "Everton", offers: offers.slice(0, 3).map(({ teamId, name, strength, position }) => ({ teamId, name, strength, position })) };
  const oldSave = { ...x, sacked: oldSacked };
  ok(JS.offersStale(oldSave), "old 3-offer save detected as stale");
  const loaded = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.LOAD_GAME, payload: oldSave });
  ok(loaded.sacked?.offers?.length === 5 && loaded.sacked.offers.every((o) => o.reason), "LOAD_GAME: old save gets 5 offers");
  const refreshed = gs.gameReducer(oldSave, { type: gs.gameActions.REFRESH_JOB_OFFERS });
  ok(refreshed.sacked.offers.length === 5 && !JS.offersStale(refreshed), "REFRESH_JOB_OFFERS: 5 offers");
  ok(gs.gameReducer(refreshed, { type: gs.gameActions.REFRESH_JOB_OFFERS }) === refreshed, "REFRESH_JOB_OFFERS: no-op when fresh");

  // ── The modal: must choose, no escape hatches ──
  const src = fs.readFileSync(path.join(h.root, "src/components/SackedModal.js"), "utf8");
  ok(!/APPEAL_BOARD|appeal-board|Appeal/.test(src), "modal: no appeal");
  ok(!/new-career|New career|navigate\("LeagueSelect"\)/.test(src), "modal: no new career");
  ok(/onOpenJobCentre/.test(src) && /job-later/.test(src) && !/close-sacked/.test(src), "modal: opens from Continue (the Job Centre), can be put off but never skipped");
  ok(/job-accept/.test(src) && /TAKE_JOB/.test(src) && /REFRESH_JOB_OFFERS/.test(src), "modal: confirm then TAKE_JOB; refreshes stale offers");

  console.log(fails ? `board_jeopardy: ${fails} failure(s)` : "board_jeopardy: all passed");
  process.exitCode = fails ? 1 : 0;
})().catch((err) => {
  console.log("FAIL crashed", err.stack);
  process.exitCode = 1;
});
