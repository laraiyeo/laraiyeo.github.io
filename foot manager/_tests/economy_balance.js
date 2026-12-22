// Economy balance: the money a club earns follows its league and its results,
// not its own payroll; nothing is paid twice; the board can't be bought with
// lunches; the groundsman writes once per bad spell; generated players earn a
// wage for their level; benched players get unhappy; and a season's cash flow
// stays real-world-like at the top while a third-tier club stays viable.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const CS = h.req("src/utils/clubSystems.js");
const EV = h.req("src/utils/events.js");
const LT = h.req("src/utils/letters.js");
const DY = h.req("src/utils/dynamics.js");
const SC = h.req("src/utils/seasonClose.js");
const SP = h.req("src/utils/sponsors.js");
const AW = h.req("src/utils/awards.js");
const TK = h.req("src/utils/ticketing.js");
const FANS = h.req("src/utils/fans.js");
const W = h.req("src/utils/weekFlow.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const M = (n) => `${(n / 1e6).toFixed(1)}M`;
const me = (s) => s.teams.find((t) => t.id === s.playerTeam);
const wageBill = (t) => t.players.reduce((a, p) => a + (p.wage || 0), 0);
const line = (inc, label) => inc.lines.find((l) => l.label === label)?.amount || 0;
const incomeFor = (s, team, pos = 10) =>
  CS.computeWeeklyIncome({ team, facilities: s.facilities, sponsors: s.sponsors, staff: s.staff, leaguePosition: pos, totalTeams: s.league.length, stadium: s.stadium, leagueTeams: s.teams.map((t) => (t.id === team.id ? team : t)).filter((t) => !t.guest), ticketing: s.ticketing });

(async () => {
  const pl = await h.worldCareer("ENG1", "Brentford", true);
  const l3 = await h.worldCareer("ENG3", "", true);

  console.log("== TV money follows the league, not the club's own wages");
  {
    const team = me(pl);
    const rich = { ...team, players: team.players.map((p) => ({ ...p, wage: p.wage * 3 })) };
    const a = incomeFor(pl, team);
    const b = incomeFor(pl, rich);
    ok(line(a, "TV & Broadcasting") > 0 && line(a, "TV & Broadcasting") === line(b, "TV & Broadcasting"), `tripling the own wage bill leaves TV unchanged (${M(line(a, "TV & Broadcasting"))} = ${M(line(b, "TV & Broadcasting"))})`);
    ok(line(a, "League Merit") === line(b, "League Merit"), "…and the merit payment unchanged");
    ok(CS.broadcastShare(1.8e6, 90) > CS.broadcastShare(1.8e6, 60), "a famous club earns more TV money than an unknown one in the same league");
    ok(CS.broadcastShare(1.8e6, 90) <= 1.8e6 * 0.7, `top-flight TV ${M(CS.broadcastShare(1.8e6, 90))}/wk stays under 70% of the league's average wage bill`);
    ok(CS.leagueMerit(1.8e6, 1, 20) > CS.leagueMerit(1.8e6, 10, 20) && CS.leagueMerit(1.8e6, 10, 20) > CS.leagueMerit(1.8e6, 20, 20), "merit rises with league position");
    const lowL = 60_000;
    ok(CS.broadcastShare(lowL, 65) > lowL * 0.6, `third-tier TV ${Math.round(CS.broadcastShare(lowL, 65) / 1000)}K/wk gets a solidarity floor above the plain share`);
  }

  console.log("== bonuses and lumps are sweeteners, not a second income");
  {
    const L = 1.9e6;
    const wealth = L;
    // Golden Ball winner: about a week of the league's average wage bill
    const gb = wealth * 4.0 * AW.AWARD_PRIZE_SCALE;
    ok(gb <= wealth * 1.05, `Golden Ball prize ≈ ${M(gb)} (≤ one week of the league's wages)`);
    const obj = h.req("src/utils/objectives.js").generateSeasonObjectives(pl);
    const main = obj.list.find((o) => o.main);
    const wealthPl = h.req("src/utils/objectives.js").leagueWealth(pl.teams);
    ok(main.bonus <= wealthPl * 3.3, `main objective bonus ${M(main.bonus)} ≤ ~3 weeks of the league's average wages (${M(wealthPl)})`);
    const fixed = [...obj.list, ...obj.alternatives].filter((o) => !o.main && o.bonus);
    ok(fixed.every((o) => o.bonus <= wealthPl * 1.1), `secondary bonuses ${fixed.map((o) => M(o.bonus)).join("/")} ≤ ~1 week of wages`);
    ok(SP.UPFRONT_RATE <= 0.8 && SP.UPFRONT_MAX_SEASONS <= 2, "up-front sponsor money: two seasons at most, at a real discount");
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const o = SP.generateSlotOffer(pl, "stadiumNaming");
      if (o.structure === "upfront") { ok(o.seasons <= 2, `up-front naming deal covers ${o.seasons} season(s)`); worst = Math.max(worst, o.upfrontTotal); if (worst) break; }
    }
  }

  console.log("== no position prize paid twice");
  {
    // Finish the season top of the table and roll it over
    const s0 = { ...pl, league: [...pl.league].sort((a, b) => (a.teamId === pl.playerTeam ? -1 : b.teamId === pl.playerTeam ? 1 : 0)).map((e, i) => ({ ...e, played: 38, points: 100 - i * 3 })) };
    const before = me(s0).budget;
    const s1 = await h.nextSeason(s0);
    const prize = (s1.finances || []).filter((f) => f.type === "prize" && f.season === s0.currentSeason + 1 && /prize money/i.test(f.description));
    ok(prize.length === 0, `champions get no second "prize money" for the same finish beside the merit payment (${prize.map((f) => `${f.description} ${M(f.amount)}`).join(", ") || "none"})`);
    const review = (s1.mailbox || []).find((m) => /Season \d+ Review/.test(m.subject || ""));
    ok(review && !/Prize money/.test(review.body), "the season review announces no extra prize money for the finish");
    // Top flights pay half the merit pot by the final place at the season's end (the PL way):
    // the weekly running share is halved, so a finish earns the same in all
    const merit = (s1.finances || []).find((f) => f.type === "prize" && /merit payment/i.test(f.description) && f.season === s0.currentSeason + 1);
    const rivals = s0.teams.filter((t) => !t.guest && t.id !== s0.playerTeam && s0.league.some((e) => e.teamId === t.id));
    const L = rivals.reduce((a, t) => a + t.players.reduce((b, p) => b + (p.wage || 0), 0), 0) / rivals.length;
    const weeks = h.req("src/utils/weekFlow.js").getSeasonLength(s0);
    const halfPot = CS.leagueMerit(L, 1, s0.league.length) * weeks * CS.TOP_FLIGHT_MERIT_LUMP;
    ok(merit && Math.abs(merit.amount - halfPot) <= 20_000, `champions' merit payment ${M(merit?.amount || 0)} = half the season's merit at 1st (${M(halfPot)})`);
    ok(/merit payment/i.test(review?.body || ""), "the season review announces the merit payment");
    const weekly = (lv) => line(CS.computeWeeklyIncome({ team: me(s0), facilities: s0.facilities, sponsors: s0.sponsors, staff: s0.staff, leaguePosition: 1, totalTeams: s0.league.length, stadium: s0.stadium, leagueTeams: s0.teams.filter((t) => !t.guest), ticketing: s0.ticketing, leagueLevel: lv }), "League Merit");
    ok(Math.abs(weekly(1) * 2 - weekly(0)) <= 2 && weekly(2) === weekly(0), `top flight: the weekly merit is halved (${M(weekly(1))} vs ${M(weekly(0))}); lower divisions keep it weekly`);
    ok(me(s1).budget - before - (merit?.amount || 0) < 25e6, `season-end money for the champions besides merit ${M(me(s1).budget - before - (merit?.amount || 0))} (objectives + awards) stays modest`);
  }

  console.log("== lunch with the board can't be farmed");
  {
    const lunch = EV.getEvent("boardLunch");
    ok(EV.eventCost(pl, lunch) === 0 && lunch.cooldown >= 8, `a lunch is free to put on (events cost nothing now) but needs ${lunch.cooldown} weeks between`);
    const base = { ...pl, managerTrust: 60, jobReview: null, calendar: { ...(pl.calendar || EV.createCalendar()), history: [] } };
    ok(EV.lunchTrust(base).trust === 3, "first lunch of the season: +3");
    const hist = (n) => Array.from({ length: n }, (_, i) => ({ eventId: "boardLunch", season: base.currentSeason, week: i * 8 + 1 }));
    const seq = [0, 1, 2, 3, 4].map((n) => EV.lunchTrust({ ...base, calendar: { ...base.calendar, history: hist(n) } }).trust);
    ok(seq.join(",") === "3,2,1,0,0", `diminishing returns over a season: ${seq.join(", ")}`);
    ok(EV.lunchTrust({ ...base, calendar: { ...base.calendar, history: hist(3).map((x) => ({ ...x, season: base.currentSeason - 1 })) } }).trust === 3, "a new season starts afresh");
    ok(EV.lunchTrust({ ...base, managerTrust: 40 }).trust === 0, "below 45% confidence a lunch does nothing");
    ok(EV.lunchTrust({ ...base, jobReview: { matchesLeft: 4 } }).trust === 0, "under review: no lunching your way out of it");
    ok(EV.lunchTrust({ ...base, managerTrust: 85 }).trust <= 1, "a board that already rates you has little left to give");
    const losing = { ...base, matches: [1, 2, 3, 4, 5].map((w) => ({ id: `x${w}`, week: w, played: true, homeTeam: base.playerTeam, awayTeam: "opp", homeScore: 0, awayScore: 2 })) };
    ok(EV.lunchTrust(losing).trust < 3, `a poor run halves it (${EV.lunchTrust(losing).trust})`);
    const booked = gs.gameReducer(base, { type: "BOOK_EVENT", payload: { eventId: "boardLunch", week: base.currentWeek } });
    ok(booked.calendar.bookings.some((b) => b.eventId === "boardLunch") && me(booked).budget === me(base).budget, "booking it costs nothing (clubhouse events are free to organise)");
  }

  console.log("== the groundsman writes once per bad spell");
  {
    const now = (s) => s.currentSeason * 60 + s.currentWeek;
    const st = (c, seen, history = []) => ({ ...pl, pitch: { ...(pl.pitch || {}), condition: c, history }, letters: { seen, queue: [] } });
    ok(LT.pitchLetterDue(st(35, {})), "first time below 40: he writes");
    ok(!LT.pitchLetterDue(st(34, { pitch: now(pl) - 10, pitch_c: 36 })), "still around the same level 10 weeks later: no new letter");
    ok(LT.pitchLetterDue(st(25, { pitch: now(pl) - 10, pitch_c: 36 })), "markedly worse (10+ points): he writes again");
    ok(LT.pitchLetterDue(st(36, { pitch: now(pl) - 10, pitch_c: 36 }, [{ season: pl.currentSeason, week: pl.currentWeek - 4, c: 55 }])), "recovered to 50+ and fell back: a new spell, a new letter");
    ok(LT.pitchLetterDue(st(36, { pitch: now(pl) - 30, pitch_c: 36 })), "poor for half a year: a reminder");
    const pick = LT.pickLetter(st(35, {}), {});
    ok(pick.letter?.deckId === "pitch" && pick.letters.seen.pitch_c === 35, "the letter remembers the condition it complained about");
    // Repeated weekly checks over a 20-week bad winter: at most two letters
    let s = st(38, {});
    let n = 0;
    for (let w = 0; w < 20; w++) {
      s = { ...s, currentWeek: 5 + w, pitch: { ...s.pitch, condition: 38 - w * 0.4 } };
      const p = LT.pickLetter(s, {});
      if (p.letter?.deckId === "pitch") n++;
      s = { ...s, letters: p.letters };
    }
    ok(n >= 1 && n <= 2, `a 20-week spell around 30–38 brings ${n} pitch letter(s)`);
    const concert = EV.getEvent("summerConcert");
    ok(!EV.paPitchOk({ ...pl, pitch: { condition: 60 } }, concert) && EV.paPitchOk({ ...pl, pitch: { condition: 80 } }, concert), "the PA only books the concert when the pitch can take it");
    ok(EV.paPitchOk({ ...pl, pitch: { condition: 40 } }, EV.getEvent("quizNight")), "events that don't touch the pitch are unaffected");
  }

  console.log("== generated players earn a wage for their level");
  {
    const p60 = gs.generateRandomPlayer("MID", [60, 60]);
    const p80 = gs.generateRandomPlayer("MID", [80, 80]);
    ok(p60.wage < 20_000, `a 60-rated filler earns ${p60.wage}/wk (was 10% of his value a week ≈ ${Math.round(p60.value * 0.1)})`);
    ok(p80.wage > p60.wage * 10, `an 80-rated one earns far more (${p80.wage}/wk)`);
    const ai = l3.teams.find((t) => t.id !== l3.playerTeam);
    const bad = { ...l3, teams: l3.teams.map((t) => (t.id === ai.id ? { ...t, players: t.players.map((p, i) => (i === 0 ? { ...p, wage: 370_000, value: 3_700_000, overall: 60, age: 27 } : p)) } : t)) };
    const healed = SC.healFillerWages(bad);
    const hp = healed.teams.find((t) => t.id === ai.id).players[0];
    ok(hp.wage < 20_000, `an old save's 370K/wk League One filler is repaired to ${hp.wage}/wk at the season's end`);
    ok(SC.healFillerWages(l3) === l3, "real squads are left alone");
  }

  console.log("== benched players get unhappy");
  {
    let s = { ...pl, dynamics: DY.defaultDynamics() };
    const team = me(s);
    const status = DY.squadStatuses(team);
    const ranked = [...team.players].sort((a, b) => b.overall - a.overall);
    const keyBench = ranked.find((p) => status[p.id] === "key");
    const starters = ranked.filter((p) => p.id !== keyBench.id).slice(0, 11).map((p) => p.id);
    for (let w = 1; w <= 12; w++) {
      const m = { id: `bench_${w}`, week: w, season: s.currentSeason, played: true, homeTeam: s.playerTeam, awayTeam: "opp", homeScore: 1, awayScore: 1, lineups: { [s.playerTeam]: { starters, subs: [] } } };
      s = { ...s, currentWeek: w + 1, matches: [...(s.matches || []).filter((x) => x.week !== w || (x.homeTeam !== s.playerTeam && x.awayTeam !== s.playerTeam)), m] };
      s = DY.weeklyDynamics(s);
    }
    const after = me(s).players;
    const bm = after.find((p) => p.id === keyBench.id).morale;
    const sm = after.filter((p) => starters.includes(p.id)).map((p) => p.morale ?? 75);
    ok(bm < 55, `a key player left out for 12 weeks drops to ${bm} morale (talk-worthy)`);
    ok(sm.every((x) => x >= 60), `the starters stay happy (lowest ${Math.min(...sm)})`);
  }

  console.log("== ticket prices and a season's money");
  {
    ok(TK.autoTicketPrice(1.84e6, 85) <= 45 && TK.autoTicketPrice(1.84e6, 85) >= 30, `top-flight going rate ${TK.autoTicketPrice(1.84e6, 85)}`);
    ok(TK.autoTicketPrice(60_000, 70) >= 12 && TK.autoTicketPrice(60_000, 70) <= 20, `League One going rate ${TK.autoTicketPrice(60_000, 70)}`);
    // Projected season for clubs at the start: TV + merit (mid-table) + league gates vs wage bill
    const project = (s) => {
      const t = me(s);
      const weeks = W.getSeasonLength ? W.getSeasonLength(s) : 38;
      const inc = incomeFor(s, t, Math.ceil(s.league.length / 2));
      const gates = s.matches.filter((m) => !m.isFriendly && !m.isCup && m.homeTeam === s.playerTeam).reduce((a, m) => a + FANS.computeAttendance(s, m).total, 0);
      return { central: inc.total * weeks, gates, wages: wageBill(t) * weeks };
    };
    const ars = await h.worldCareer("ENG1", "Arsenal", true);
    for (const [name, s] of [["Arsenal", ars], ["Brentford", pl], [me(l3).name + " (ENG3)", l3]]) {
      const p = project(s);
      console.log(`     ${name}: central ${M(p.central)}, league gates ${M(p.gates)}, wages ${M(p.wages)}`);
    }
    const pa = project(ars);
    ok(pa.gates < 75e6 && pa.gates > 25e6, `Arsenal's league gates ${M(pa.gates)} a season (real-world-like, not 100M+)`);
    ok(pa.central + pa.gates < pa.wages * 1.4, `Arsenal's TV + gates ${M(pa.central + pa.gates)} don't dwarf a ${M(pa.wages)} wage bill`);
    const p3 = project(l3);
    ok(p3.central + p3.gates > p3.wages * 1.2, `a League One club's TV + gates ${M(p3.central + p3.gates)} cover its ${M(p3.wages)} wages with room for running costs`);
  }

  console.log("== one season played: a mid-table top-flight club");
  {
    let s = await h.worldCareer("ENG1", "Aston Villa", true);
    const start = me(s).budget;
    const wages = wageBill(me(s));
    for (let i = 0; i < 70; i++) {
      const r = h.playWeek(s);
      s = r.s;
      if (r.ended) break;
    }
    const grew = me(s).budget - start;
    // Cup and European prize money (cup.js / europeFlow.js) depend on the draw; the rest is the club's running money
    const prizes = (s.finances || []).filter((f) => f.type === "prize" || (f.type === "bonus" && f.amount > 0 && /prize|fee|bonus/i.test(f.description) && !/objective|award/i.test(f.description))).reduce((a, f) => a + f.amount, 0);
    const running = grew - prizes;
    console.log(`     ${me(s).name}: ${M(start)} → ${M(me(s).budget)} (wage bill ${M(wages * 38)} a season; ${M(prizes)} of it cup/European prize money)`);
    ok(running < wages * 38 * 0.5, `a season without transfers or sponsors grows running cash by ${M(running)} — under half the wage bill`);
    // A deep European run (40M+ in prizes) is the one honest way past it
    ok(grew < wages * 38 * 0.9 + Math.max(0, prizes - 25e6), `…${M(grew)} with the prizes`);
    ok(running > -wages * 38 * 0.3, "…and doesn't bleed money either");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
