// Fixture dates and kick-off times (utils/schedule.js): league games Fri–Mon,
// European nights Tue/Wed, cup ties midweek, cup finals on Saturday (clashing
// games moved, with a mail), never two games for a club on one day, the next
// match is always the one that kicks off first (the friendly-11:00 vs
// league-14:30 case), the Fixtures date sections, one friendly per club a
// month, and old saves without dates.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const S = h.req("src/utils/schedule.js");
const W = h.req("src/utils/weekFlow.js");
const F = h.req("src/utils/friendlies.js");
const EK = h.req("src/engine/earlyKickoffs.js");
const MC = h.req("src/utils/matchContext.js");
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
const rich = (s) => ({ ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 5e8 } : t)) });
const abs = (m) => S.absDay(m.week, m.day);

function playMatch(s, m) {
  const live = E.createLiveMatch({ match: m, homeTeam: s.teams.find((t) => t.id === m.homeTeam), awayTeam: s.teams.find((t) => t.id === m.awayTeam), playerTeamId: s.playerTeam, seed: 7 + s.currentWeek, tactics: s.tactics });
  E.simulateToEnd(live);
  return R(s, { type: A.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
}

/** Same as h.playWeek, recording the order the manager's games were played in. */
function playWeekLogged(s, log) {
  for (let guard = 0; guard < 16; guard++) {
    const a = W.getContinueAction(s);
    if (a.type === "event") { s = R(s, { type: A.RESOLVE_EVENT, payload: { event: s.pendingEvent, choiceIndex: 0 } }); continue; }
    if (a.type === "mail") { const ml = s.mailbox.find((m) => m.id === a.mailId); s = R(s, { type: A.ANSWER_MAIL, payload: { id: a.mailId, answer: ml?.choices?.[0]?.label || "OK" } }); continue; }
    if (a.type === "match") {
      const m = s.matches.find((x) => x.id === a.matchId);
      // Whatever kicks off first is played first: nothing of ours this week is earlier
      const earlier = s.matches.filter((x) => mine(s, x) && !x.played && x.id !== m.id && x.week === m.week && S.matchOrder(x) < S.matchOrder(m));
      ok(!earlier.length, `wk ${m.week}: ${m.id} played before ${earlier.map((x) => x.id)}`);
      // Early kick-offs: everything before ours is played by the time we kick off
      const early = EK.earlyFixtures(s);
      s = EK.simEarlyKickoffs(s, { gameReducer: R, gameActions: A });
      ok(early.every((e) => s.matches.find((x) => x.id === e.id)?.played), "early kick-offs played before ours");
      ok(!EK.earlyFixtures(s).length, "nothing earlier left unplayed");
      log.push({ id: m.id, order: S.matchOrder(m), week: m.week });
      s = playMatch(s, s.matches.find((x) => x.id === a.matchId));
      continue;
    }
    if (a.type === "advance") return { s: R(s, { type: A.ADVANCE_WEEK }), ended: false };
    if (a.type === "season_end") return { s, ended: true };
    return { s, ended: false };
  }
  return { s, ended: false };
}

function checkRules(s, label) {
  const ms = s.matches;
  ok(ms.every((m) => m.day != null && m.kickoff != null), `${label}: every fixture has a day and a kick-off (${ms.filter((m) => m.day == null || m.kickoff == null).length} missing)`);
  const sL = W.getSeasonLength(s);
  const lg = ms.filter((m) => S.fixtureKind(m) === "league");
  ok(lg.every((m) => m.day >= -1 && m.day <= 2) || lg.filter((m) => m.rescheduled).every((m) => m.day >= 2 && m.day <= 5), `${label}: league games Fri–Mon (or moved midweek for a final)`);
  ok(lg.filter((m) => !m.rescheduled).every((m) => m.day >= -1 && m.day <= 2), `${label}: unmoved league games all Fri–Mon (${[...new Set(lg.filter((m) => !m.rescheduled).map((m) => m.day))]})`);
  const dist = {};
  lg.filter((m) => m.week < sL).forEach((m) => (dist[S.dayShort(m.day)] = (dist[S.dayShort(m.day)] || 0) + 1));
  ok((dist.Sat || 0) > (dist.Sun || 0) && (dist.Fri || 0) > 0 && (dist.Mon || 0) > 0, `${label}: mostly Saturday, some Fri/Sun/Mon ${JSON.stringify(dist)}`);
  ok(lg.filter((m) => m.week === sL).every((m) => m.day === 1 && m.kickoff === S.KO.FINAL_DAY), `${label}: final round together on Sunday 16:00`);
  const eu = ms.filter((m) => m.isEuro);
  ok(eu.every((m) => m.day === 3 || m.day === 4), `${label}: European games Tue/Wed (${eu.map((m) => m.day)})`);
  ok(eu.every((m) => m.kickoff === S.KO.EURO || m.kickoff === S.KO.EURO_EARLY), `${label}: European kick-offs 17:45 / 20:00`);
  const cup = ms.filter((m) => S.fixtureKind(m) === "cup");
  ok(cup.every((m) => m.day >= 3 && m.day <= 5), `${label}: cup ties Tue–Thu (${[...new Set(cup.map((m) => m.day))]})`);
  ok(ms.filter((m) => S.fixtureKind(m) === "cupFinal").every((m) => m.day === 0 && S.dayShort(m.day) === "Sat"), `${label}: cup final on a Saturday`);
  ok(ms.filter((m) => m.isFriendly).every((m) => m.kickoff === S.friendlyKickoff(m.day)), `${label}: friendly kick-offs`);
  // Never two games for a club on one day
  const days = new Map();
  let clash = null;
  ms.forEach((m) => [m.homeTeam, m.awayTeam].forEach((c) => {
    const k = `${str(c)}|${abs(m)}`;
    if (days.has(k) && !clash) clash = `${k}: ${days.get(k)} & ${m.id}`;
    days.set(k, m.id);
  }));
  ok(!clash, `${label}: no club plays twice on one day ${clash || ""}`);
  // The manager's club: at least a day off between games
  const my = ms.filter((m) => mine(s, m)).map(abs).sort((a, b) => a - b);
  const tight = my.filter((d, i) => i && d - my[i - 1] < 2);
  ok(!tight.length, `${label}: the manager's games are never on consecutive days (${tight})`);
}

(async () => {
  console.log("== pure helpers");
  {
    ok(S.kickoffText(870) === "14:30" && S.kickoffLabel(660) === "11:00 AM" && S.kickoffLabel(1200) === "8:00 PM", "kick-off formatting");
    ok(S.dayShort(-1) === "Fri" && S.dayShort(0) === "Sat" && S.dayShort(2) === "Mon" && S.dayShort(7) === "Sat", "day names around the week");
    const d = S.matchDateOf({ week: 1, day: -1, kickoff: 1200, season: 1 }, 1);
    ok(d.getDay() === 5 && d.getMonth() === 7, `week 1's Friday is the Friday before the opening Saturday (${d})`);
    ok(MC.matchDate({ week: 1, day: 0, kickoff: 900, season: 1 }, 1).getDay() === 6, "matchDate: Saturday");
    // Fallback for a match without stored values is stable and inside the rules
    const bare = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, week: 1 + (i % 30), season: 1, homeTeam: "a", awayTeam: "b" }));
    ok(bare.every((m) => { const x = S.scheduleOf(m); return x.day >= -1 && x.day <= 2 && x.kickoff > 600; }), "fallback league slot Fri–Mon");
    ok(bare.every((m) => JSON.stringify(S.scheduleOf(m)) === JSON.stringify(S.scheduleOf({ ...m }))), "fallback is deterministic");
    ok([1, 2, 3, 4, 5].every((i) => [3, 4].includes(S.scheduleOf({ id: `eu1_md${i}`, week: 5, isCup: true, isEuro: true }).day)), "fallback Euro Tue/Wed");
    ok(S.scheduleOf({ id: "cup1_r6_0", week: 30, isCup: true, round: "Final" }).day === 0, "fallback cup final Saturday");
  }

  console.log("== a full season (world career with Europe)");
  let s = await h.worldCareer("ENG1", "Tottenham");
  const me = s.playerTeam;
  ok(s.matches.some((m) => m.isEuro), "in Europe this season");
  checkRules(s, "start");
  // Euro/cup/league for the manager: Tue Europe never right after a Monday league game
  {
    const log = [];
    let ended = false;
    let wk = 0;
    let finalSeen = null;
    while (!ended && wk++ < 60) {
      const r = playWeekLogged(s, log);
      s = r.s;
      ended = r.ended;
      const fin = s.matches.find((m) => S.fixtureKind(m) === "cupFinal");
      if (fin && !finalSeen) finalSeen = fin;
    }
    ok(ended, "season played to the end");
    checkRules(s, "end");
    ok(log.every((x, i) => !i || x.order >= log[i - 1].order || x.week > log[i - 1].week), "the manager's games were played in date/kick-off order");
    const kinds = {};
    log.forEach((x) => { const k = S.fixtureKind(s.matches.find((m) => m.id === x.id)); kinds[k] = (kinds[k] || 0) + 1; });
    console.log(`  played ${log.length} games: ${JSON.stringify(kinds)}`);
    ok(kinds.league >= 30 && kinds.euro >= 6, "league and European games played through the flow");
    const seq = log.map((x) => x.order);
    ok(seq.every((x, i) => !i || x > seq[i - 1]), "strictly chronological across the season");
    if (finalSeen) {
      const fin = s.matches.find((m) => m.id === finalSeen.id);
      const fa = abs(fin);
      const around = s.matches.filter((m) => m.id !== fin.id && [fin.homeTeam, fin.awayTeam].map(str).some((c) => c === str(m.homeTeam) || c === str(m.awayTeam)) && Math.abs(abs(m) - fa) < 2);
      ok(fin.day === 0 && !around.length, `cup final (${S.matchWhen(fin, 1)}) on Saturday with nothing for the finalists the day before/after (${around.map((m) => m.id)})`);
      console.log(`  cup final ${S.matchWhen(fin, 1)}; moved: ${s.matches.filter((m) => m.rescheduled).map((m) => `${m.id}→${S.dayShort(m.day)}`).join(", ") || "none"}`);
    } else console.log("  (no cup final drawn in the sim)");
  }

  console.log("== cup final clash: lower game moved, mail sent");
  {
    let c = await h.career("Premier League", "Tottenham");
    const wk = 30;
    const myLeague = c.matches.find((m) => !m.isCup && m.week === wk && mine(c, m));
    const oppId = str(myLeague.homeTeam) === str(c.playerTeam) ? myLeague.awayTeam : myLeague.homeTeam;
    // Our league game that week is on the Saturday; the other finalist plays the Sunday
    const other = c.teams.find((t) => t.id !== c.playerTeam && t.id !== oppId);
    const otherLeague = c.matches.find((m) => !m.isCup && m.week === wk && (m.homeTeam === other.id || m.awayTeam === other.id));
    c = {
      ...c,
      matches: c.matches.map((m) => (m.id === myLeague.id && m.season === myLeague.season ? { ...m, day: 0, kickoff: 900 } : m === otherLeague ? { ...m, day: 1, kickoff: 840 } : m)),
    };
    const fin = { id: `cup${c.currentSeason}_r9_0`, homeTeam: c.playerTeam, awayTeam: other.id, homeScore: 0, awayScore: 0, played: false, week: wk, season: c.currentSeason, events: [], isCup: true, competition: "FA Cup", round: "Final" };
    // Through the reducer (any action that adds fixtures is dated on the way out)
    const mailsBefore = c.mailbox.length;
    const n = R(c, { type: A.UPDATE_MATCHES_AND_LEAGUE, payload: { matches: [...c.matches, fin], league: c.league } });
    const f2 = n.matches.find((m) => m.id === fin.id);
    const ml = n.matches.find((m) => m.id === myLeague.id && m.week === wk && !m.isCup);
    const ol = n.matches.find((m) => m.id === otherLeague.id && !m.isCup);
    ok(f2.day === 0 && f2.kickoff === S.KO.CUP_FINAL, `final on Saturday ${S.kickoffText(f2.kickoff)} (${S.matchWhen(f2, 1)})`);
    ok(ml.day >= 2 && ml.week === wk && abs(ml) - abs(f2) >= 2 && !!ml.rescheduled, `our league game moved to ${S.matchWhen(ml, 1)}`);
    ok(ol.day >= 2 && !!ol.rescheduled, `the other finalist's Sunday game moved too (${S.matchWhen(ol, 1)})`);
    const mail = n.mailbox.find((m) => /^Fixture moved/.test(m.subject));
    ok(n.mailbox.length > mailsBefore && !!mail && mail.type === "cup" && mail.link?.screen === "Schedule" && /final/.test(mail.body) && /moved from Saturday/.test(mail.body), `mail about it: ${mail?.subject} — ${mail?.body?.split("\n")[0]}`);
    ok(n.mailbox.filter((m) => /^Fixture moved/.test(m.subject)).length === 1, "one mail (only the manager's own game)");
    // Played in order: the final (Saturday) before the league game (moved later)
    const before = W.getUserMatchForWeek({ ...n, currentWeek: wk });
    ok(before.id === fin.id, "the final comes first that week");
    // A friendly booked next to the final moves as well
    const fr = { id: "fr_x", homeTeam: n.playerTeam, awayTeam: other.id, played: false, week: wk + 4, day: 1, isCup: true, isFriendly: true, competition: "Friendly", season: n.currentSeason, events: [] };
    const fin2 = { ...fin, id: "cupX_final", week: wk + 4, day: undefined, kickoff: undefined };
    const n2 = S.scheduleFixtures({ ...n, matches: [...n.matches, fr, fin2].map((m) => (m.id === fin2.id ? (({ day, kickoff, ...rest }) => rest)(m) : m)) });
    const fr2 = n2.matches.find((m) => m.id === "fr_x");
    ok(Math.abs(abs(fr2) - abs(n2.matches.find((m) => m.id === "cupX_final"))) >= 2, `friendly moved away from the final (${S.matchWhen(fr2, 1)})`);
  }

  console.log("== next match: whatever kicks off first (friendly 11:00 vs league 14:30)");
  {
    let c = rich(await h.career("Premier League", "Tottenham"));
    const wk = c.currentWeek;
    const lg = c.matches.find((m) => !m.isCup && m.week === wk && mine(c, m));
    const oppPool = c.teams.filter((t) => t.id !== c.playerTeam && t.id !== lg.homeTeam && t.id !== lg.awayTeam);
    const fr = { id: "fr_test", homeTeam: c.playerTeam, awayTeam: oppPool[0].id, homeScore: 0, awayScore: 0, played: false, week: wk, day: 0, kickoff: 660, season: c.currentSeason, events: [], isCup: true, isFriendly: true, competition: "Friendly", round: "Club friendly" };
    c = { ...c, matches: [...c.matches.map((m) => (m === lg ? { ...m, day: 0, kickoff: 870 } : m)), fr] };
    ok(W.getUserMatchForWeek(c).id === "fr_test", "the 11:00 friendly is this week's game");
    ok(W.getNextFixture(c).id === "fr_test", "…and the next fixture");
    const act = W.getContinueAction(c);
    ok(act.type === "match" && act.matchId === "fr_test" && act.label === "Friendly", `continue plays the friendly (${act.label}: ${act.sub})`);
    ok(/11:00 AM/.test(act.sub), "continue shows the kick-off");
    // Early kick-offs before 11:00: only the Friday game(s) — nothing at 12:30/15:00
    const early = EK.earlyFixtures(c);
    ok(early.every((m) => S.matchOrder(m) < S.matchOrder(fr)) && early.every((m) => m.day === -1), `early fixtures before 11:00 Sat: ${early.length} (Friday night only)`);
    c = playMatch(c, c.matches.find((m) => m.id === "fr_test"));
    ok(c.matches.find((m) => m.id === "fr_test").played, "friendly played");
    const nxt = W.getContinueAction(c);
    ok(nxt.type === "match" && nxt.matchId === lg.id, "then the 14:30 league game");
    // The other way round: league Saturday 14:30, friendly Monday 11:00 → league first
    let d = rich(await h.career("Premier League", "Tottenham"));
    const lg2 = d.matches.find((m) => !m.isCup && m.week === d.currentWeek && mine(d, m));
    d = { ...d, matches: [...d.matches.map((m) => (m === lg2 ? { ...m, day: 0, kickoff: 870 } : m)), { ...fr, day: 2, kickoff: 660 }] };
    ok(W.getUserMatchForWeek(d).id === lg2.id, "Saturday 14:30 before Monday 11:00");
    // Fixtures view: dates in order, Monday's friendly in its own section after Saturday
    const secs = S.fixtureSections(d.matches.filter((m) => m.week === d.currentWeek), { playerTeam: d.playerTeam, season: d.currentSeason });
    ok(secs.every((x, i) => !i || x.abs > secs[i - 1].abs), "sections in date order");
    ok(secs.every((x) => x.matches.every((m, i) => !i || S.matchOrder(m) >= S.matchOrder(x.matches[i - 1]))), "each section in kick-off order");
    ok(secs.every((x) => x.visible.length === Math.min(2, x.matches.length) && x.hidden === x.matches.length - x.visible.length), "collapsed: two games per date");
    ok(secs.every((x) => x.visible.every((m, i) => m === x.matches[i])), "collapsed shows the first two in time order (whoever plays)");
    const sat = secs.find((x) => x.date.getDay() === 6);
    ok(!!sat && sat.mine && /^Saturday \d+ \w+$/.test(sat.label), `Saturday section starred (${sat?.label}, ${sat?.matches.length} games)`);
    ok(secs.filter((x) => x.mine).length === 2, "two starred dates (league Saturday, friendly Monday)");
    ok(secs.filter((x) => !x.mine).every((x) => !x.matches.some((m) => mine(d, m))), "no star where we don't play");
    const open = S.fixtureSections(d.matches.filter((m) => m.week === d.currentWeek), { playerTeam: d.playerTeam, season: d.currentSeason, expanded: { [sat.key]: true } });
    ok(open.find((x) => x.key === sat.key).visible.length === sat.matches.length, "expanded: every game of the date");
  }

  console.log("== friendlies: one booking per club a month");
  {
    let c = rich(await h.career("Premier League", "Tottenham"));
    const opps = F.friendlyOpponents(c);
    const opp = opps[3];
    const dates = F.friendlyDates(c, opp.id);
    // A month with two or more far-apart dates for this club
    const byM = {};
    dates.forEach((d) => (byM[d.month] = byM[d.month] || []).push(d));
    const month = Object.keys(byM).find((k) => byM[k].length >= 3 && byM[k][byM[k].length - 1].abs - byM[k][0].abs >= 3);
    ok(!!month, "a month with several dates");
    const d0 = byM[month][0];
    c = R(c, { type: A.SCHEDULE_FRIENDLY, payload: { oppId: opp.id, week: d0.week, day: d0.day } });
    const frm = c.matches.find((m) => m.isFriendly);
    ok(!!frm && frm.kickoff === S.friendlyKickoff(d0.day), `booked ${d0.label} at ${S.kickoffText(frm?.kickoff)}`);
    const again = F.friendlyDates(c, opp.id).filter((d) => d.month === month);
    ok(again.length > 0 && again.every((d) => /^Already booked in /.test(d.rebooked)), `the rest of ${F.monthLabel(month)} is marked "${again[0]?.rebooked}"`);
    const chk = F.canSchedule(c, { oppId: opp.id, week: again[0]?.week, day: again[0]?.day });
    ok(!chk.ok && /Already booked in/.test(chk.reason), `refused: ${chk.reason}`);
    ok(R(c, { type: A.SCHEDULE_FRIENDLY, payload: { oppId: opp.id, week: again[0]?.week, day: again[0]?.day } }) === c, "the reducer refuses it too");
    const otherMonth = F.friendlyDates(c, opp.id).find((d) => d.month !== month && !d.full && !d.rebooked);
    ok(!!otherMonth && F.canSchedule(c, { oppId: opp.id, week: otherMonth.week, day: otherMonth.day }).ok, "same club, another month: fine");
    const other = opps.find((o) => o.id !== opp.id && F.friendlyDates(c, o.id).some((d) => d.month === month && !d.full && !d.rebooked));
    ok(!!other, "another club the same month: fine");
    ok(F.rebookReason(c, opp.id, month) === `Already booked in ${MC.MONTHS[Number(month.split("-")[1])]}`, "reason text");
    // Friendly dates respect the new days: never next to either club's game
    const busy = new Set([...F.busyDays(c, c.playerTeam), ...F.busyDays(c, opp.id)]);
    ok(F.friendlyDates(c, opp.id).every((d) => ![d.abs - 1, d.abs, d.abs + 1].some((x) => busy.has(x))), "friendly dates keep a day clear of both clubs' games (Fri–Mon league days)");
    // Cancelling frees the month again
    const cx = R(c, { type: A.CANCEL_FRIENDLY, payload: { matchId: frm.id } });
    ok(!F.friendlyDates(cx, opp.id).some((d) => d.rebooked), "cancelled: bookable again");
  }

  console.log("== world clubs: league weekend Fri–Mon, Europe Tue/Wed");
  {
    const w = await h.worldCareer("ENG1", "Tottenham");
    const foreign = Object.keys(w.world.teams).find((id) => !w.teams.some((t) => str(t.id) === id) && w.world.leagues && Object.values(w.world.leagues).some((l) => (l.teams || []).map(str).includes(id)));
    const busy = [...F.busyDays(w, foreign)];
    ok(busy.length >= 20, `foreign club busy every week (${busy.length})`);
    for (let wk = 1; wk <= 10; wk++) {
      const d = S.worldLeagueDay(foreign, w.currentSeason, wk);
      ok(d >= -1 && d <= 2 && busy.includes(S.absDay(wk, d)), `wk ${wk}: league day ${S.dayShort(d)}`);
    }
  }

  console.log("== old saves without dates");
  {
    const c = await h.career("Premier League", "Tottenham");
    const stripped = { ...c, matches: c.matches.map(({ day, kickoff, ...m }) => (m.isFriendly ? { ...m, day } : m)) };
    ok(stripped.matches.every((m) => m.kickoff == null), "save has no kick-off times");
    ok(stripped.matches.every((m) => { const x = S.scheduleOf(m); return Number.isFinite(x.day) && Number.isFinite(x.kickoff); }), "UI fallback works before the load");
    ok(W.getContinueAction(stripped).type === "match", "continue works on the raw save");
    const loaded = R(gs.initialGameState, { type: A.LOAD_GAME, payload: JSON.parse(JSON.stringify(stripped)) });
    ok(loaded.matches.length === c.matches.length && loaded.matches.every((m) => m.day != null && m.kickoff != null), "LOAD_GAME dates every fixture");
    checkRules(loaded, "loaded");
    ok(JSON.stringify(R(gs.initialGameState, { type: A.LOAD_GAME, payload: JSON.parse(JSON.stringify(stripped)) }).matches.map((m) => [m.day, m.kickoff])) === JSON.stringify(loaded.matches.map((m) => [m.day, m.kickoff])), "the same dates every load");
    const cal = MC.seasonCalendar(loaded, null);
    ok(cal.entries.every((e, i) => !i || e.date >= cal.entries[i - 1].date), "calendar in date order");
    ok(S.teamSchedule(loaded).length === loaded.matches.filter((m) => mine(loaded, m)).length, "schedule lists every fixture of ours");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall schedule checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
