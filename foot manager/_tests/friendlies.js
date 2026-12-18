// Friendlies (utils/friendlies.js): fee scaling, dates that suit both clubs,
// the 3-a-month cap, booking/cancelling through the ledger, and a friendly
// played through the normal match path that leaves the table, season stats,
// awards and board alone — plus world opponents as guest squads.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const F = h.req("src/utils/friendlies.js");
const H = h.req("src/utils/headToHead.js");
const W = h.req("src/utils/weekFlow.js");
const AW = h.req("src/utils/awards.js");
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
const team = (s) => s.teams.find((t) => t.id === s.playerTeam);
const budget = (s) => team(s).budget;
const rich = (s) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 5e8 } : t)) });
const mine = (s, m) => String(m.homeTeam) === String(s.playerTeam) || String(m.awayTeam) === String(s.playerTeam);
const book = (s, oppId, d) => R(s, { type: A.SCHEDULE_FRIENDLY, payload: { oppId, week: d.week, day: d.day } });

/** Play the manager's next fixture live (like the match day screen). */
function playMatch(s, m) {
  const live = E.createLiveMatch({ match: m, homeTeam: s.teams.find((t) => t.id === m.homeTeam), awayTeam: s.teams.find((t) => t.id === m.awayTeam), playerTeamId: s.playerTeam, seed: 99 + s.currentWeek, tactics: s.tactics });
  E.simulateToEnd(live);
  return R(s, { type: A.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
}

console.log("== fee scaling");
{
  const fees = [60, 65, 70, 75, 80, 85, 90].map((o) => F.friendlyFee(75, o));
  ok(fees.every((f, i) => i === 0 || f >= fees[i - 1]), `fee rises with the opponent's OVR ${fees.join(", ")}`);
  ok(F.friendlyFee(70, 85) > F.friendlyFee(85, 85), "a weaker host pays a strong club more");
  ok(F.friendlyFee(85, 85) > F.friendlyFee(65, 65), "top-level friendlies cost more than lower-league ones");
  ok(F.friendlyFee(84, 60) > F.friendlyFee(62, 60), "even a minnow costs a big club something (expenses floor)");
  ok(F.friendlyFee(60, 55) >= 5000, "minimum fee");
}

(async () => {
  let s = rich(await h.career("Premier League", "Tottenham"));
  const me = s.playerTeam;
  const opps = F.friendlyOpponents(s);
  ok(opps.length === s.teams.length - 1 && !opps.some((o) => o.id === me), `league clubs to invite without a world (${opps.length})`);
  const strong = [...opps].sort((a, b) => b.ovr - a.ovr)[0];
  const weak = [...opps].sort((a, b) => a.ovr - b.ovr)[0];
  ok(strong.fee > weak.fee, `stronger opponent costs more (${strong.name} ${strong.fee} vs ${weak.name} ${weak.fee})`);

  console.log("== dates that suit both clubs");
  const opp = opps.find((o) => o.id !== me);
  const dates = F.friendlyDates(s, opp.id);
  const busy = new Set([...F.busyDays(s, me), ...F.busyDays(s, opp.id)]);
  ok(dates.length > 20, `plenty of dates (${dates.length})`);
  ok(dates.every((d) => !busy.has(d.abs - 1) && !busy.has(d.abs) && !busy.has(d.abs + 1)), "never on or next to either club's fixture");
  // League rounds run Friday–Monday (schedule.js): never on or next to either club's league day
  const leagueDays = new Set(s.matches.filter((m) => !m.isCup && (mine(s, m) || String(m.homeTeam) === String(opp.id) || String(m.awayTeam) === String(opp.id))).map((m) => F.absDay(m.week, m.day)));
  ok(dates.every((d) => ![d.abs - 1, d.abs, d.abs + 1].some((x) => leagueDays.has(x))), "never on or next to a league game (Fri–Mon weekends)");
  const sL = W.getSeasonLength(s);
  ok(dates.every((d) => d.week >= s.currentWeek && d.week < sL), "this season, not the final week");
  // A week of one of the manager's cup rounds (drawn or not yet): only the Monday is free
  // (a drawn round with a bye leaves the week free)
  const cupWeeks = (s.cup?.rounds || [])
    .filter((r) => !r.drawn || s.matches.some((m) => r.matchIds.includes(m.id) && mine(s, m)))
    .map((r) => r.week)
    .filter((wk) => wk < sL);
  const byeWeek = (s.cup?.rounds || []).find((r) => r.drawn && (r.byes || []).includes(me))?.week;
  if (byeWeek) ok(dates.some((d) => d.week === byeWeek && d.day === 4), `bye in cup week ${byeWeek}: Wednesday free`);
  console.log(`  cup weeks ${cupWeeks.join(",")}; ${dates.length} dates vs ${opp.name}; fee ${opp.fee}`);
  ok(cupWeeks.length > 0, "the cup has rounds this season");
  cupWeeks.forEach((wk) => {
    const inCupWeek = dates.filter((d) => d.week === wk).map((d) => d.day);
    ok(inCupWeek.every((d) => d === 2), `cup week ${wk}: only Monday (${inCupWeek})`);
  });
  // Knocked out: the rest of the cup's midweeks free up again
  {
    const out = { ...s, cup: { ...s.cup, exitedIn: { ...s.cup.exitedIn, [me]: 0 } } };
    const wk = cupWeeks.find((x) => !s.cup.rounds.find((r) => r.week === x).drawn);
    ok(!!wk, "a cup round still to be drawn");
    if (wk) ok(F.busyDays(s, me).has(F.absDay(wk, 4)) && !F.busyDays(out, me).has(F.absDay(wk, 4)), "undrawn round reserved while in the cup, free after an exit");
  }
  const sameDay = dates.find((d) => s.matches.some((m) => m.week === d.week && (m.day ?? (m.isCup ? 4 : 0)) === d.day && mine(s, m)));
  ok(!sameDay, "no date clashes with a fixture");

  console.log("== booking: fee through the ledger, the fixture in the calendar");
  const d0 = dates[0];
  const b0 = budget(s);
  let s1 = book(s, opp.id, d0);
  const fr = s1.matches.find((m) => m.isFriendly);
  ok(!!fr && fr.isCup && fr.homeTeam === me && fr.awayTeam === opp.id && fr.week === d0.week && fr.day === d0.day, "friendly fixture at home");
  ok(budget(s1) === b0 - opp.fee, `fee charged (${b0 - budget(s1)} vs ${opp.fee})`);
  ok(s1.finances[0].amount === -opp.fee && s1.finances[0].friendly && s1.finances[0].balance === budget(s1), "ledger entry");
  ok(book(s1, opp.id, d0) === s1, "same slot can't be booked twice");
  ok(!F.friendlyDates(s1, opp.id).some((d) => Math.abs(d.abs - d0.abs) <= 1), "days around a booked friendly are taken");
  const poor = { ...s, teams: s.teams.map((t) => (t.id === me ? { ...t, budget: 1000 } : t)) };
  ok(book(poor, opp.id, d0) === poor && /funds/i.test(F.canSchedule(poor, { oppId: opp.id, week: d0.week, day: d0.day }).reason), "can't book without the money");
  const cal = h.req("src/utils/matchContext.js").matchDate(fr, s1.currentSeason);
  ok(cal.getDay() === [6, 0, 1, 2, 3, 4, 5][d0.day], "calendar shows the chosen weekday");

  console.log("== three a month");
  {
    let c = s;
    const others = opps.filter((o) => o.id !== me);
    // the month with the most free dates
    const byMonth = {};
    F.friendlyDates(c, others[0].id).forEach((d) => (byMonth[d.month] = (byMonth[d.month] || 0) + 1));
    const month = Object.entries(byMonth).sort((a, b) => b[1] - a[1])[0][0];
    let booked = 0;
    for (let i = 0; i < others.length && booked < 3; i++) {
      const d = F.friendlyDates(c, others[i].id).find((x) => x.month === month && !x.full);
      if (!d) continue;
      const n = book(c, others[i].id, d);
      if (n !== c) booked++;
      c = n;
    }
    ok(booked === 3, `three booked in ${F.monthLabel(month)}`);
    ok(F.friendliesByMonth(c)[month] === 3, "month count");
    const left = others.map((o) => [o, F.friendlyDates(c, o.id).find((x) => x.month === month)]).find(([, d]) => d);
    ok(!!left && left[1].full, "remaining dates that month marked full");
    if (left) {
      const chk = F.canSchedule(c, { oppId: left[0].id, week: left[1].week, day: left[1].day });
      ok(!chk.ok && /already booked/.test(chk.reason), `fourth refused: ${chk.reason}`);
      ok(book(c, left[0].id, left[1]) === c, "reducer refuses the fourth");
    }
    const other = F.friendlyDates(c, others[0].id).find((x) => x.month !== month && !x.full);
    ok(!!other && book(c, others[0].id, other) !== c, "another month is still open");
  }

  console.log("== cancelling");
  {
    const later = F.friendlyDates(s, opp.id).find((d) => d.week >= s.currentWeek + F.FULL_REFUND_WEEKS);
    let c = book(s, opp.id, later);
    const m = c.matches.find((x) => x.isFriendly);
    const before = budget(c);
    c = R(c, { type: A.CANCEL_FRIENDLY, payload: { matchId: m.id } });
    ok(!c.matches.some((x) => x.id === m.id) && budget(c) === before + m.fee, "full refund with enough notice");
    let c2 = book(s, opp.id, d0);
    const m2 = c2.matches.find((x) => x.isFriendly);
    const b2 = budget(c2);
    c2 = R(c2, { type: A.CANCEL_FRIENDLY, payload: { matchId: m2.id } });
    ok(budget(c2) === b2 + Math.round(m2.fee / 2), "half refund at short notice");
    ok(R(c2, { type: A.CANCEL_FRIENDLY, payload: { matchId: "nope" } }) === c2, "unknown friendly: nothing happens");
  }

  console.log("== a friendly through the normal match path");
  {
    // Book one in week 1 (Monday after the league opener), then play the week
    let c = book(s, opp.id, dates.find((d) => d.week === s.currentWeek));
    const frm = c.matches.find((m) => m.isFriendly);
    let cont = W.getContinueAction(c);
    ok(cont.type === "match" && cont.matchId !== frm.id, "league game first");
    let guard = 0;
    let before = null;
    while (guard++ < 10) {
      cont = W.getContinueAction(c);
      if (cont.type === "event") { c = R(c, { type: A.RESOLVE_EVENT, payload: { event: c.pendingEvent, choiceIndex: 0 } }); continue; }
      if (cont.type === "mail") { const ml = c.mailbox.find((x) => x.id === cont.mailId); c = R(c, { type: A.ANSWER_MAIL, payload: { id: cont.mailId, answer: ml?.choices?.[0]?.label || "OK" } }); continue; }
      if (cont.type !== "match") break;
      const m = c.matches.find((x) => x.id === cont.matchId);
      if (m.isFriendly) {
        ok(cont.label === "Friendly", `continue button says Friendly (${cont.label})`);
        before = c;
      }
      c = playMatch(c, m);
      if (m.isFriendly) break;
    }
    ok(!!before, "the friendly came up after the league game");
    const after = c;
    const played = after.matches.find((m) => m.id === frm.id);
    ok(played.played && !played.shootout, "played, never a shoot-out");
    ok(played.events.filter((e) => e.type === "match_rating" && String(e.teamId) === String(me)).length >= 11, "player ratings recorded (minutes count for the dressing room)");
    ok((after.mailbox.find((m) => m.matchId === frm.id && m.type === "match")?.report?.top || []).length > 0, "report shows the best performers");
    ok(JSON.stringify(after.league) === JSON.stringify(before.league), "league table untouched");
    const statsOf = (x) => JSON.stringify(x.teams.map((t) => t.players.map((p) => [p.statistics, p.compStats, p.badges])));
    ok(statsOf(after) === statsOf(before), "season stats, competition lines and badges untouched");
    ok(after.managerTrust === before.managerTrust, "board confidence untouched");
    ok(JSON.stringify(after.totw) === JSON.stringify(before.totw), "Team of the Week untouched");
    const award = (x) => JSON.stringify(AW.computeSeasonAwards(x));
    ok(award(after) === award(before), "award races untouched");
    const gate = after.finances.find((f) => f.friendly && f.amount > 0 && f.matchId === frm.id);
    ok(!!gate && gate.type === "matchday" && gate.amount < frm.fee * 2, `small home gate (${gate && gate.amount} vs fee ${frm.fee})`);
    ok(!after.fans.attendance.some((a) => a.matchId === frm.id), "not a competitive matchday in the gate log");
    const lu = played.lineups?.[me]?.starters || [];
    const fit = (x, id) => team(x).players.find((p) => p.id === id)?.fitness ?? 100;
    ok(lu.length >= 11 && lu.some((id) => fit(after, id) < fit(before, id)), "starters' legs drained");
    ok(after.mailbox.some((m) => m.type === "match" && m.matchId === frm.id && /^Friendly:/.test(m.subject)), "friendly report mail");
    const rec = after.careerResults.list.find((r) => r.id === frm.id);
    ok(rec && rec.k === "F", "archived as a friendly for head-to-head");
    ok(H.opponentRecords(after).find((r) => r.id === String(opp.id))?.fr === 1, "shows (flagged) in head-to-head");
    ok(!H.clubRecords(after).some((r) => r.opp === String(opp.id) && /friendly/i.test(r.sub)), "never a club record");
    ok(H.careerTotals(after).competitive.p === after.careerResults.list.filter((r) => r.k !== "F").length, "competitive totals exclude it");
    // Cup stats and the cup bracket never see it
    ok(h.req("src/utils/cup.js").cupOverview(after) == null || !(after.cup?.rounds || []).some((r) => (r.matchIds || []).includes(frm.id)), "not part of the cup");
  }

  console.log("== an unplayed friendly is settled when the week moves on");
  {
    let c = s;
    let guard = 0;
    // play this week's league game first
    while (guard++ < 10) {
      const cont = W.getContinueAction(c);
      if (cont.type === "match") { c = playMatch(c, c.matches.find((x) => x.id === cont.matchId)); continue; }
      if (cont.type === "event") { c = R(c, { type: A.RESOLVE_EVENT, payload: { event: c.pendingEvent, choiceIndex: 0 } }); continue; }
      if (cont.type === "mail") { const ml = c.mailbox.find((x) => x.id === cont.mailId); c = R(c, { type: A.ANSWER_MAIL, payload: { id: cont.mailId, answer: ml?.choices?.[0]?.label || "OK" } }); continue; }
      break;
    }
    const d = F.friendlyDates(c, opp.id).find((x) => x.week === c.currentWeek);
    if (d) {
      c = book(c, opp.id, d);
      const frm = c.matches.find((m) => m.isFriendly);
      const leagueBefore = JSON.stringify(c.league);
      const next = R(c, { type: A.ADVANCE_WEEK });
      const m = next.matches.find((x) => x.id === frm.id);
      ok(next.currentWeek === c.currentWeek + 1 && m.played && !m.shootout, "played out quickly and the week advanced");
      ok(!next.matches.some((x) => x.week === c.currentWeek && !x.played), "nothing left unplayed");
      const lg = (x) => x.league.find((e) => e.teamId === me);
      ok(lg(next).played === JSON.parse(leagueBefore).find((e) => e.teamId === me).played, "table untouched by the settled friendly");
      const apps = (x) => team(x).players.reduce((a, p) => a + (p.statistics?.[x.currentSeason]?.appearances || 0), 0);
      ok(apps(next) === apps(c), "no appearances credited");
    } else ok(false, "no date this week to test settling");
  }

  console.log("== world opponents: guest squads, their own league weekends");
  {
    let w = rich(await h.worldCareer("ENG1", "Tottenham"));
    const wo = F.friendlyOpponents(w);
    const foreign = wo.filter((o) => !o.sameLeague && !w.teams.some((t) => String(t.id) === String(o.id))).sort((a, b) => b.ovr - a.ovr)[0];
    console.log(`  ${wo.length} clubs; top foreign: ${foreign?.name} (${foreign?.league}) OVR ${foreign?.ovr} fee ${foreign?.fee}`);
    ok(wo.length > 200 && !!foreign, `the whole world to invite (${wo.length}; top foreign ${foreign?.name} ${foreign?.ovr} ${foreign?.league})`);
    const fb = F.busyDays(w, foreign.id);
    const SCH = h.req("src/utils/schedule.js");
    ok([1, 5, 10].every((wk) => fb.has(F.absDay(wk, SCH.worldLeagueDay(foreign.id, w.currentSeason, wk)))), "a foreign club is busy on its league day (Fri–Mon) every weekend");
    const fd = F.friendlyDates(w, foreign.id).find((d) => d.week === w.currentWeek + 1);
    ok(!!fd, "a date next week");
    w = book(w, foreign.id, fd);
    const fm = w.matches.find((m) => m.isFriendly);
    ok(fm.awayTeam === String(foreign.id), "world id kept for the opponent");
    ok(!w.teams.some((t) => String(t.id) === String(foreign.id)), "no guest squad before the week");
    w = h.playWeek(w).s; // week 1 → 2
    ok(w.currentWeek === fd.week, "into the friendly's week");
    const guest = w.teams.find((t) => String(t.id) === String(foreign.id));
    ok(!!guest && guest.guest && guest.players.length >= 11, "guest squad in for the week");
    const lgBefore = JSON.stringify(w.league);
    w = h.playWeek(w).s;
    const done = w.matches.find((m) => m.id === fm.id);
    ok(done.played, "friendly vs a foreign club played");
    ok(!w.teams.some((t) => t.guest && String(t.id) === String(foreign.id)), "guest gone after the week");
    ok(!w.league.some((e) => String(e.teamId) === String(foreign.id)), "never in the league table");
    ok(JSON.parse(lgBefore).length === w.league.length, "table size unchanged");
    ok(H.opponentRecords(w).some((r) => r.id === String(foreign.id) && r.fr === 1), "head-to-head vs the foreign club");
  }

  console.log("== old saves");
  {
    const old = { ...s };
    delete old.friendlySeq;
    const loaded = R(gs.initialGameState, { type: A.LOAD_GAME, payload: old });
    const b = book(loaded, opp.id, d0);
    ok(b.matches.some((m) => m.id === `fr${b.currentSeason}_1`), "first friendly id on a save without the counter");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall friendly checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
