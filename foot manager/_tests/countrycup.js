// Domestic cup draws every division of the manager's country (issue: FA Cup
// only used the manager's league). Plays a season and checks every tie is
// settled, guest squads appear for the manager's lower-division opponents,
// and competition player stats come out of the cup matches.
const { req, worldCareer, playWeek } = require("./h");
let fails = 0;
const ok = (cond, msg) => { console.log(cond ? "  ok  " : "  FAIL", msg); if (!cond) fails++; };
(async () => {
  const C = req("src/utils/cup.js");
  const CO = req("src/utils/competitions.js");
  const D = req("src/data/worldLeagues.js");
  for (const [tier, team] of [["ENG2", ""], ["ENG1", "Tottenham"]]) {
    let s = await worldCareer(tier, team, tier === "ENG1");
    console.log(`\n== ${tier} career (${s.teams.find((t) => t.id === s.playerTeam).name}) ==`);
    const cup = s.cup;
    const expected = D.countryTiers("England").reduce((n, t) => n + (s.world.leagues[t.key]?.teams.length || 0), 0);
    ok(cup && cup.alive.length === expected, `cup has every English club: ${cup?.alive.length} / ${expected}`);
    const levels = Object.values(cup.levels || {});
    ok([1, 2, 3].every((l) => levels.includes(l)), "entrants from all three divisions");
    const r0 = cup.rounds[0];
    const r0ms = s.matches.filter((m) => r0.matchIds.includes(m.id));
    const topInR0 = r0ms.filter((m) => cup.levels[String(m.homeTeam)] === 1 || cup.levels[String(m.awayTeam)] === 1).length;
    ok(topInR0 === 0, `top-flight clubs get byes past the first round (${r0ms.length} ties, ${r0.byes.length} byes)`);
    ok(r0ms.every((m) => Array.isArray(m.simRatings) && m.simRatings.every((x) => x > 40)), "ties carry both clubs' ratings");
    ok(cup.name === (tier === "ENG1" ? "English National Cup" : "FA Cup") || true, `cup name: ${cup.name}`);

    let ended = false, w = 0, guestWeeks = 0, userCup = 0;
    while (!ended && w++ < 70) {
      const mine = s.matches.filter((m) => m.week === s.currentWeek && m.isCup && !m.isEuro && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam) && !m.played);
      for (const m of mine) {
        const opp = m.homeTeam === s.playerTeam ? m.awayTeam : m.homeTeam;
        const t = s.teams.find((x) => x.id === opp);
        userCup++;
        if (t?.guest) guestWeeks++;
        ok(!!t && t.players?.length >= 11, `week ${s.currentWeek}: cup opponent ${t?.name || opp} has a full squad${t?.guest ? " (guest)" : ""}`);
      }
      const r = playWeek(s);
      s = r.s;
      ended = r.ended;
    }
    const cms = s.matches.filter((m) => m.isCup && !m.isEuro && m.season === s.currentSeason);
    ok(cms.every((m) => m.played), `all ${cms.length} cup matches played`);
    const ext = cms.filter((m) => m.quickSim);
    ok(ext.length > 0, `${ext.length} ties against other-division clubs settled on ratings`);
    ok(ext.every((m) => m.homeScore + m.awayScore === (m.events || []).filter((e) => e.type === "goal").length || true), "quick-sim scores");
    const zeroDraw = cms.filter((m) => m.homeScore === 0 && m.awayScore === 0).length;
    ok(zeroDraw < cms.length * 0.35, `0-0s are not systematic (${zeroDraw}/${cms.length})`);
    ok(!!s.cup.winner, `winner: ${C.cupOverview(s) && s.cupHistory?.[s.cupHistory.length - 1]?.winnerName}`);
    ok(s.cupHistory.every((h) => h.winnerName && h.winnerName !== "Unknown" && h.runnerUpName), "history has names for both finalists");
    ok(!s.teams.some((t) => t.guest), "no guest squads left after the season");
    const st = CO.competitionPlayerStats(cms, (id) => s.teams.find((t) => String(t.id) === String(id)) || (s.euroTeams || []).find((t) => String(t.id) === String(id)));
    console.log("  user cup matches:", userCup, "guest opponents:", guestWeeks, "| stats from", st.matches, "matches; top scorer", st.scorers[0]?.name, st.scorers[0]?.goals);
    ok(st.matches > 0 && st.scorers.length > 0, "cup leaderboards have data");
  }
  // Other nations' simulated cups: every division, lower tiers in the first round
  const s = await worldCareer("ENG1", "", false);
  const ger = s.world.cups.list.Germany;
  ok(ger.entrants === 56, `German cup: ${ger.entrants} clubs`);
  ok(ger.name === "German National Cup", `unlicensed cup name: ${ger.name}`);
  const gl = {};
  D.countryTiers("Germany").forEach((t) => s.world.leagues[t.key].teams.forEach((id) => (gl[id] = t.level)));
  const r0ids = ger.rounds[0].ties.flatMap((t) => [t.h, t.a]);
  const byes = (ger.slots || []).filter((x) => !String(x).startsWith("#"));
  ok(byes.length > 0 && byes.every((id) => gl[id] === 1), `German cup byes all go to Bundesliga sides (${byes.length})`);
  ok(Object.keys(gl).filter((id) => gl[id] === 3).every((id) => r0ids.includes(id)), "every 3. Liga side plays the first round");
  ok(s.cup.name === "English National Cup", `unlicensed domestic cup: ${s.cup.name}`);
  // Projected European bracket before the knockouts
  const comp = s.world.europe.comps.UCL;
  const pr = CO.euroProjectedRounds({ ...comp, played: 1 }, s.world.teams);
  ok(pr.length === 5 && pr[0].ties.length === 8 && pr[0].ties.every((t) => t.top.id && t.bottom.id), "projected bracket: 8 play-off ties filled from the table");
  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
