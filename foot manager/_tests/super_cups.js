// Super cups (Community Shield, Supercopa, …, UEFA Super Cup) and the domestic
// cup winner's Europa League place (with the UEFA pass-down rule).
const h = require("./h");
const { req, playWeek, worldCareer, nextSeason } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

(async () => {
  const C = req("src/utils/competitions.js");
  const SC = req("src/utils/superCups.js");
  const SF = req("src/utils/superCupFlow.js");
  const W = req("src/utils/world.js");
  const HO = req("src/utils/honours.js");
  const gs = req("src/utils/gameState.js");
  const PO = req("src/utils/playoffs.js");
  const S = req("src/utils/schedule.js");

  console.log("== cup winner → Europa League (UEFA pass-down rule)");
  {
    const dest = C.euroDestinations("England"); // UCL 1–4, UEL 5–6, UECL 7
    const order = Array.from({ length: 20 }, (_, i) => `c${i + 1}`);
    const at = (w) => C.applyCupPlace(dest, order, w);
    const z = (r) => r.assign.slice(1, 10).map((x) => x || "-").join(",");
    let r = at(null);
    ok(z(r) === "UCL,UCL,UCL,UCL,UEL,UEL,UECL,-,-" && !r.cup, "no cup winner: the league places only");
    r = at("c12");
    ok(r.assign[12] === "UEL" && r.cup.via === "cup" && z(r) === "UCL,UCL,UCL,UCL,UEL,UEL,UECL,-,-", "12th-placed winners take a Europa League place on top of the league places");
    r = at("c2");
    ok(r.assign[2] === "UCL" && r.cup.via === "UCL" && r.cup.passTo === "c7" && r.cup.eclPassTo === "c8" && z(r) === "UCL,UCL,UCL,UCL,UEL,UEL,UEL,UECL,-", "winners already in the Champions League stay there; the place passes to 7th, the Conference place to 8th");
    r = at("c5");
    ok(r.cup.via === "UEL" && r.cup.passTo === "c7" && r.assign[8] === "UECL", "winners already in the Europa League: the same pass-down");
    r = at("c7");
    ok(r.cup.via === "cup" && r.assign[7] === "UEL" && r.cup.eclPassTo === "c8" && r.assign[8] === "UECL", "winners in the Conference place move up to the Europa League; 8th gets the Conference place");
    r = at("lowerDiv");
    ok(r.cup.via === "cup" && !r.cup.pos && z(r) === "UCL,UCL,UCL,UCL,UEL,UEL,UECL,-,-", "a lower-division winner: Europa League, the table unchanged");
    ok(!C.applyCupPlace([{ destination: "Continental Champions Cup", position_start: 1, position_end: 4 }], order, "c3").cup, "no cup place outside UEFA countries");
    const zones = C.cupAdjustedDestinations(dest, order, "c12", "FA Cup");
    ok(zones.some((d) => d.position_start === 12 && /FA Cup winners/.test(d.destination)) && zones.find((d) => /Conference/.test(d.destination)).position_start === 7, "table zones: 12th marked as FA Cup winners (Europa League)");
    const z2 = C.cupAdjustedDestinations(dest, order, "c1", "FA Cup");
    ok(z2.find((d) => /Europa/.test(d.destination)).position_end === 7 && z2.find((d) => /Conference/.test(d.destination)).position_start === 8, "table zones after a pass-down: Europa League 5–7, Conference 8");
  }

  console.log("== super cup entrants (real formats)");
  {
    // A tiny world: one top flight per country, last season in history[0]
    const ids = (p) => Array.from({ length: 8 }, (_, i) => `${p}${i + 1}`);
    const mk = (p) => ids(p).map((id, i) => [id, { id, name: id, rating: 80 - i }]);
    const world = {
      season: 2,
      realNames: true,
      teams: Object.fromEntries([...mk("e"), ...mk("s"), ...mk("p"), ...mk("u")]),
      leagues: { ENG1: { teams: ids("e") }, ESP1: { teams: ids("s") }, POR1: { teams: ids("p") } },
      meta: { ENG1: { country: "England", level: 1, name: "Premier League" }, ESP1: { country: "Spain", level: 1, name: "La Liga" }, POR1: { country: "Portugal", level: 1, name: "Liga Portugal" } },
      history: [{ season: 1, champions: { ENG1: "e1", ESP1: "s1", POR1: "p1" }, top: { ENG1: ids("e").slice(0, 6), ESP1: ids("s").slice(0, 6), POR1: ids("p").slice(0, 6) }, cups: { England: "e6", Spain: "s1", Portugal: "p1" }, cupRunnersUp: { England: "e8", Spain: "s2", Portugal: "p5" }, europe: { UCL: "u1", UEL: "u2" } }],
    };
    world.leagues.POR1 = { teams: ids("p") };
    const eng = SC.superCupEntrants(world, "England");
    ok(eng.seeds.join() === "e1,e6" && /champions/.test(eng.reasons.e1) && /FA Cup winners/.test(eng.reasons.e6), `Community Shield: champions v FA Cup winners (${eng.seeds})`);
    const w2 = { ...world, history: [{ ...world.history[0], cups: { ...world.history[0].cups, England: "e1" } }] };
    const dbl = SC.superCupEntrants(w2, "England");
    ok(dbl.seeds.join() === "e1,e2" && /runners-up/.test(dbl.reasons.e2) && /FA Cup/.test(dbl.reasons.e1), `the double: champions v league runners-up (${dbl.seeds}, "${dbl.reasons.e1}")`);
    const por = SC.superCupEntrants(world, "Portugal");
    ok(por.seeds.join() === "p1,p5" && /runners-up/.test(por.reasons.p5), `Portugal's double: champions v cup runners-up (${por.seeds})`);
    const esp = SC.superCupEntrants(world, "Spain");
    ok(esp.seeds.join() === "s1,s2,s3,s4", `Supercopa after a double with the league runners-up as cup finalists: 1st–4th of La Liga (${esp.seeds})`);
    const wIt = { ...world, history: [{ ...world.history[0], cups: { ...world.history[0].cups, Spain: "s5" }, cupRunnersUp: { ...world.history[0].cupRunnersUp, Spain: "s7" } }] };
    const esp2 = SC.superCupEntrants(wIt, "Spain");
    ok(esp2.seeds.join() === "s1,s5,s2,s7", `four-club cup: champions, cup winners, runners-up, cup runners-up (${esp2.seeds})`);
    const built = SC.buildSuperCups({ ...wIt, europe: null });
    const sp = built.list.Spain;
    ok(sp.format === "four" && sp.timing === "mid" && sp.semis.length === 2 && sp.semis[0].h === "s1" && sp.semis[0].a === "s7" && sp.semis[1].h === "s5" && sp.semis[1].a === "s2", "semi-finals 1 v 4 and 2 v 3");
    ok(JSON.stringify(sp.draw.pairs) === JSON.stringify([["s1", "s7"], ["s5", "s2"]]), "semi-final pairings stored for a draw ceremony");
    ok(built.list.UEFA && built.list.UEFA.seeds.join() === "u1,u2" && /Champions League winners/.test(built.list.UEFA.reasons.u1), "UEFA Super Cup: Champions League winners v Europa League winners");
    ok(SC.superCupName("England", false) === "English Super Cup" && SC.superCupName("UEFA", false) === "European Super Cup" && SC.superCupName("Germany") === "DFL-Supercup", "neutral names when unlicensed");
    // Simulated: pre-season ones at the first advance, mid-season (January) ones later
    let adv = SC.advanceSuperCups(built, wIt.teams, 0.1);
    ok(adv.list.England.winner && adv.list.UEFA.winner && !adv.list.Spain.winner, "pre-season cups settled at the first week, the Supercopa not yet");
    adv = SC.advanceSuperCups(adv, wIt.teams, 0.56);
    ok(adv.list.Spain.semis.every((t) => t.w) && adv.list.Spain.final && !adv.list.Spain.winner, "Supercopa semi-finals mid-season");
    adv = SC.advanceSuperCups(adv, wIt.teams, 0.6);
    ok(adv.list.Spain.winner && adv.list.Spain.runnerUp && [adv.list.Spain.final.h, adv.list.Spain.final.a].includes(adv.list.Spain.winner), "…then the final");
    const rec = SC.superCupRecord(adv);
    ok(rec.England.w === adv.list.England.winner && rec.Spain.s, "season record for the roll of honour");
    ok(HO.trophyKind("Turkish Super Cup") === "cup" && HO.trophyKind("UEFA Super Cup") === "europe" && HO.trophyKind("FA Community Shield") === "cup", "honours: domestic super cups are cups, the UEFA Super Cup is European");
  }

  // End season 1 with a chosen final table and domestic cup result, then roll over
  const endSeason = async (x, order, cupWinner, cupRunnerUp) => {
    const league = order.map((id, i) => ({ ...x.league.find((e) => e.teamId === id), played: 38, won: 30 - i, drawn: 0, lost: 8 + i, points: 3 * (30 - i), goalsFor: 60 - i, goalsAgainst: 30, goalDifference: 30 - i }));
    const y = { ...x, league, cup: { ...x.cup, season: x.currentSeason, winner: cupWinner, runnerUp: cupRunnerUp }, currentWeek: 38 };
    return { before: y, after: await nextSeason(y) };
  };
  // A save from before the super cups / without this season's
  const stripSC = (st) => ({ ...st, matches: st.matches.filter((m) => !m.isSuperCup), finances: (st.finances || []).filter((f) => !f.superCup), mailbox: (st.mailbox || []).filter((m) => !/^mail_sc/.test(m.id)) });

  console.log("== a new career: the first super cups are seeded and simulated");
  let s = await worldCareer("ENG1", "Liverpool", true);
  const me = String(s.playerTeam);
  {
    const list = s.world.superCups.list;
    ok(Object.keys(list).length >= 12 && list.England && list.Spain && list.Italy && list.Germany && list.UEFA, `super cups built for ${Object.keys(list).length} competitions`);
    ok(Object.values(list).every((c) => c.seeded), "first season: entrants seeded from club strength (no last-season winners)");
    ok(!s.matches.some((m) => m.isSuperCup) && !(s.finances || []).some((f) => f.superCup), "…so the manager's club doesn't play them");
    s = playWeek(s).s;
    ok(Object.values(s.world.superCups.list).filter((c) => c.timing === "pre").every((c) => c.winner), "pre-season super cups simulated in week 1");
  }

  console.log("== FA Cup winners from mid-table → Europa League; Community Shield next season");
  {
    let x = await worldCareer("ENG1", "Brentford", true);
    const meB = String(x.playerTeam);
    const order = (x.league || []).map((e) => e.teamId).filter((id) => String(id) !== meB);
    order.splice(11, 0, x.playerTeam); // the manager's club 12th
    const champ = String(order[0]);
    const runner = String(order[1]);
    const league = order.map((id, i) => ({ ...x.league.find((e) => e.teamId === id), played: 38, won: 30 - i, drawn: 0, lost: 8 + i, points: 3 * (30 - i), goalsFor: 60 - i, goalsAgainst: 30, goalDifference: 30 - i }));
    x = { ...x, league, cup: { ...x.cup, season: 1, winner: x.playerTeam, runnerUp: order[2] }, currentWeek: 38 };
    // Table zones once the final is played
    const zones = W.leagueDestinations(x, x.world.userLeague);
    ok(zones.some((d) => d.position_start === 12 && /FA Cup winners/.test(d.destination)), "the league table marks 12th as FA Cup winners (Europa League)");
    const x2 = await nextSeason(x);
    const hist = x2.world.history[0];
    ok(hist.cups.England === meB && hist.cupRunnersUp.England === String(order[2]) && hist.top.ENG1[0] === champ, "last season's FA Cup winners and table kept in the world history");
    const comps = x2.world.europe.comps;
    ok(Object.values(comps).every((c) => c.order.length === 36 && new Set(c.order).size === 36), "every European field still 36 clubs");
    const entry = C.euroEntryOf(x2.world, meB);
    ok(entry?.key === "UEL" && entry.via === "cup" && /FA Cup winners/.test(entry.note), `the manager's club is in the ${entry?.full} as FA Cup winners`);
    const review = x2.mailbox.find((m) => /^mail_season_1_/.test(m.id));
    ok(review && /Europa League/.test(review.body) && /FA Cup winners/.test(review.body), `season review says why: "${(review?.body || "").match(/Qualification[^.]*\./)?.[0]}"`);
    // A filler club lost its place, not a league qualifier
    const plain = C.buildEurope({ ...x2.world, europe: null }, { tables: Object.fromEntries(Object.entries(hist.top).map(([k]) => [k, W.planRollover(x).finalOrder[k]])), destOf: (k, n) => W.tierDestinations(k, [], n), realNames: true, cupWinners: {} }).europe.comps.UEL;
    const fillers = (c) => c.order.filter((id) => !(id in (c.entry || {})));
    const nowF = fillers(comps.UEL);
    const wasF = fillers(plain);
    ok(nowF.length < wasF.length && nowF.every((id) => wasF.includes(id)), `Europa League: ${wasF.length - nowF.length} filler club(s) replaced by cup places (${wasF.length} → ${nowF.length})`);
    const sc = x2.world.superCups.list.England;
    ok(sc.seeds[0] === champ && sc.seeds[1] === meB && /FA Cup winners/.test(sc.reasons[meB]) && /champions/.test(sc.reasons[champ]) && !sc.seeded, "Community Shield: the champions v the FA Cup winners (us)");
    ok(x2.matches.some((m) => m.isSuperCup && m.superKey === "England" && m.week === 1), "the Community Shield is in our calendar");
    ok(x2.matches.some((m) => m.isEuro && m.euroKey === "UEL"), "Europa League fixtures for the cup winners");
    ok(!W.leagueDestinations(x2, x2.world.userLeague).some((d) => /winners/.test(d.destination)), "new season: the zones go back to the league places until the next final");

    console.log("== the manager plays the Community Shield and the UEFA Super Cup (season 2)");
    // Make us last season's Champions League winners too, for the UEFA Super Cup
    const h0 = x2.world.history[0];
    let y = stripSC({ ...x2, world: { ...x2.world, superCups: null, history: [{ ...h0, europe: { ...h0.europe, UCL: meB } }, ...x2.world.history.slice(1)] } });
    y = SF.progressSuperCups(y);
    const list = y.world.superCups.list;
    ok(list.UEFA?.seeds[0] === meB && /Champions League winners/.test(list.UEFA.reasons[meB]), "UEFA Super Cup: us (Champions League winners) v the Europa League winners");
    const mine = Object.values(list).filter((c) => c.seeds.includes(meB));
    const fx = y.matches.filter((m) => m.isSuperCup);
    ok(mine.length === 2 && fx.length === 2, `fixtures for ${mine.map((c) => c.name).join(", ")}`);
    ok(fx.every((m) => m.week === 1 && m.day < 0 && m.kickoff != null && m.isCup && m.round === "Final" && m.competition), `curtain-raisers before the first league Saturday (${fx.map((m) => `${S.dayShort(m.day)} ${S.kickoffText(m.kickoff)}`).join(", ")})`);
    const W1 = req("src/utils/weekFlow.js");
    ok(y.matches.find((m) => m.id === W1.getContinueAction(y).matchId)?.isSuperCup, "Continue plays a super cup first");
    ok((y.finances || []).filter((f) => f.superCup).length === 2 && y.mailbox.filter((m) => /^mail_sc_2_/.test(m.id)).length === 2, "appearance fees in the ledger, a fixture mail each");
    y = playWeek(y).s;
    const played = y.matches.filter((m) => m.isSuperCup);
    ok(played.length === 2 && played.every((m) => m.played) && y.currentWeek === 2, "played through the match flow, then week 2");
    let trophies = 0;
    for (const c of mine) {
      const cup = y.world.superCups.list[c.key];
      const m = played.find((q) => q.superKey === c.key);
      const w = String(cup.winner);
      ok(cup.winner && cup.final.hg === m.homeScore && cup.final.ag === m.awayScore && (m.homeScore !== m.awayScore || !!m.shootout), `${c.name}: ${m.homeScore}-${m.awayScore}${m.shootout ? ` (${m.shootout.home}-${m.shootout.away} pens)` : ""} → ${y.world.teams[w]?.name}`);
      const P = SF.superCupPrizes(y, cup);
      const paid = (y.finances || []).filter((f) => f.superCup === c.key).reduce((a, f) => a + f.amount, 0);
      ok(paid === P.entry + (w === meB ? P.winner : 0), `${c.name} prize money ${paid}`);
      ok(y.mailbox.some((q) => q.id === `mail_sc_2_${c.key}_result`), `${c.name} result mail`);
      if (w === meB) trophies++;
    }
    const team = y.teams.find((t) => String(t.id) === meB);
    const hon = HO.clubHonours(y, team);
    ok((team.trophies || []).filter((t) => mine.some((c) => c.name === t.name)).length === trophies && hon.filter((q) => mine.some((c) => c.name === q.name)).length === trophies, `${trophies} super cup trophies in the honours`);
    ok(Object.values(y.world.superCups.list).filter((c) => !c.seeds.includes(meB) && c.timing === "pre").every((c) => c.winner), "the other pre-season super cups were simulated");
    ok(!y.teams.some((t) => t.guest), "no guest squad left behind");
  }

  console.log("== a mid-season four-club cup (Supercopa) for the manager");
  {
    let x0 = await worldCareer("ESP1", "Barcelona", true);
    const me2 = String(x0.playerTeam);
    const order = [x0.playerTeam, ...(x0.league || []).map((e) => e.teamId).filter((id) => String(id) !== me2)];
    let x = (await endSeason(x0, order, order[5], order[9])).after;
    const cup = x.world.superCups.list.Spain;
    ok(cup.seeds[0] === me2 && /La Liga champions/.test(cup.reasons[me2]) && !cup.seeded, `La Liga champions in the Supercopa (${cup.seeds.map((id) => cup.reasons[id]).join(", ")})`);
    ok(cup.user && !cup.user.skipped, "set up for the manager");
    const wk = cup.user.weeks;
    const sf = x.matches.find((m) => m.id === cup.user.matchIds.sf);
    const sL = req("src/utils/weekFlow.js").getSeasonLength(x);
    ok(sf && sf.week === wk.semis && wk.final === wk.semis + 1 && wk.semis > sL * 0.3 && wk.semis < sL * 0.75, `semi-final in week ${wk.semis} of ${sL} (mid-season, nearest free weeks to January), final week ${wk.final}`);
    ok([4, 5].includes(sf.day) && sf.round === "Semi-final" && sf.competition === cup.name, `midweek semi-final (${S.dayShort(sf.day)})`);
    const busy = new Set([...(x.cup?.rounds || []).map((r) => r.week), ...(x.euro?.weeks ? [...x.euro.weeks.md, ...x.euro.weeks.ko.flat()] : [])]);
    ok(!busy.has(wk.semis) && !busy.has(wk.final), "no domestic cup or European game in those weeks");
    ok(SC.advanceSuperCups(x.world.superCups, x.world.teams, 0.9).list.Spain === x.world.superCups.list.Spain, "the world doesn't simulate the manager's cup");
    const result = (st, id, mine, theirs) => ({ ...st, matches: st.matches.map((m) => (m.id === id ? { ...m, played: true, homeScore: String(m.homeTeam) === me2 ? mine : theirs, awayScore: String(m.homeTeam) === me2 ? theirs : mine } : m)) });
    // Lose the semi
    const y = SF.progressSuperCups(result({ ...x, currentWeek: wk.semis }, sf.id, 0, 1));
    const cy = y.world.superCups.list.Spain;
    ok(cy.user.out && cy.semis.every((t) => t.w) && cy.final && ![cy.final.h, cy.final.a].includes(me2), "beaten in the semi: out, the final is between the other two");
    ok(y.mailbox.some((m) => m.id === "mail_sc_2_Spain_out"), "elimination mail");
    ok(SC.advanceSuperCups(y.world.superCups, y.world.teams, 0.6).list.Spain.winner, "the final is simulated without us");
    // Win the semi, then the final
    x = SF.progressSuperCups(result({ ...x, currentWeek: wk.semis }, sf.id, 2, 0));
    const c2 = x.world.superCups.list.Spain;
    const fin = x.matches.find((m) => m.id === c2.user.matchIds.f);
    ok(fin && fin.week === wk.final && fin.day === 1 && fin.kickoff != null && fin.round === "Final", "into the final: Sunday of the next week");
    const near = x.matches.filter((m) => m.id !== fin.id && !m.played && m.week === fin.week && (String(m.homeTeam) === me2 || String(m.awayTeam) === me2) && Math.abs((m.day || 0) - fin.day) < 2);
    ok(near.length === 0, `the league game that weekend moved out of the way${near.length ? ` (${near.map((m) => m.day)})` : ""}`);
    const P = SF.superCupPrizes(x, c2);
    ok((x.finances || []).filter((f) => f.superCup === "Spain").reduce((a, f) => a + f.amount, 0) === P.entry + P.final, "appearance fee + final money");
    x = SF.progressSuperCups(result({ ...x, currentWeek: wk.final }, fin.id, 3, 1));
    const c3 = x.world.superCups.list.Spain;
    ok(String(c3.winner) === me2 && c3.user.done, "Supercopa winners");
    ok((x.teams.find((t) => String(t.id) === me2).trophies || []).some((t) => t.name === c3.name), "trophy in the cabinet");
    ok(x.mailbox.some((m) => m.id === "mail_sc_2_Spain_result" && m.data?.kind === "cupFinal" && m.data.mine), "final mail");
    ok(SF.progressSuperCups(x) === x, "idempotent once done");
  }

  console.log("== the double: champions and FA Cup winners → Champions League; the cup place passes down");
  {
    let x = await worldCareer("ENG1", "Arsenal", true);
    const meA = String(x.playerTeam);
    const order = [x.playerTeam, ...(x.league || []).map((e) => e.teamId).filter((id) => String(id) !== meA)];
    const league = order.map((id, i) => ({ ...x.league.find((e) => e.teamId === id), played: 38, won: 30 - i, drawn: 0, lost: 8 + i, points: 3 * (30 - i), goalsFor: 60 - i, goalsAgainst: 30, goalDifference: 30 - i }));
    x = { ...x, league, cup: { ...x.cup, season: 1, winner: x.playerTeam, runnerUp: order[9] }, currentWeek: 38 };
    const x2 = await nextSeason(x);
    const e = C.euroEntryOf(x2.world, meA);
    ok(e?.key === "UCL" && /also FA Cup winners/.test(e.note), `champions + cup: ${e?.full} (${e?.note})`);
    const seventh = String(order[6]);
    const eighth = String(order[7]);
    ok(C.euroEntryOf(x2.world, seventh)?.key === "UEL" && C.euroEntryOf(x2.world, seventh)?.via === "cupPass", "7th takes the FA Cup's Europa League place");
    ok(C.euroEntryOf(x2.world, eighth)?.key === "UECL" && C.euroEntryOf(x2.world, eighth)?.via === "eclPass", "8th gets the Conference League place");
    const review = x2.mailbox.find((m) => /^mail_season_1_/.test(m.id));
    ok(review && /Champions League/.test(review.body) && /FA Cup/.test(review.body), `review: "${(review?.body || "").match(/Qualification[^\n]*/)?.[0]}"`);
    const sc = x2.world.superCups.list.England;
    ok(sc.seeds[0] === meA && sc.seeds[1] === String(order[1]) && /runners-up/.test(sc.reasons[String(order[1])]), "Community Shield after the double: v the league runners-up");
  }

  console.log("== other countries' cups (simulated) feed Europe and the super cups");
  {
    // Season 2 of the Liverpool career via a quick rollover (no matches needed)
    const x2 = await nextSeason({ ...s, currentWeek: 38 });
    const hist = x2.world.history[0];
    const comps = x2.world.europe.comps;
    for (const country of ["Spain", "Italy", "Germany"]) {
      const w = hist.cups?.[country];
      const e = w ? C.euroEntryOf(x2.world, w) : null;
      ok(w && e && ["UCL", "UEL"].includes(e.key), `${country} cup winners (${x2.world.teams[w]?.name}) in the ${e?.full} (${e?.via})`);
    }
    const viaCup = Object.values(comps).flatMap((c) => Object.values(c.entry || {})).filter((x) => x.via !== "league").length;
    ok(viaCup >= 8, `${viaCup} European places came from domestic cups`);
    const es = x2.world.superCups.list.Spain;
    ok(es && !es.seeded && Object.values(es.reasons).some((r) => /Copa del Rey/.test(r)) && Object.values(es.reasons).some((r) => /La Liga champions|La Liga &/.test(r)), `Supercopa from last season: ${es.seeds.map((id) => `${x2.world.teams[id]?.name} (${es.reasons[id]})`).join(", ")}`);
    const ue = x2.world.superCups.list.UEFA;
    ok(ue && ue.seeds[0] === String(hist.europe.UCL) && ue.seeds[1] === String(hist.europe.UEL), "UEFA Super Cup: last season's Champions League and Europa League winners");
    ok(Object.keys(hist.superCups || {}).length >= 10 && SC.superCupWinners(x2.world, "England").length === 1, "past super cup winners kept");
  }

  console.log("== old saves");
  {
    // A save from before the super cups (no world.superCups, no history extras, no Europe entry info)
    const strip = (st) => {
      const w = { ...st.world };
      delete w.superCups;
      w.europe = { ...w.europe, comps: Object.fromEntries(Object.entries(w.europe.comps).map(([k, c]) => { const { entry, ...rest } = c; return [k, rest]; })) };
      return { ...st, world: w, matches: st.matches.filter((m) => !m.isSuperCup), finances: (st.finances || []).filter((f) => !f.superCup), mailbox: (st.mailbox || []).filter((m) => !/^mail_sc/.test(m.id)) };
    };
    let o = await worldCareer("ENG1", "Liverpool", true);
    o = playWeek(o).s; // into week 2: the pre-season date is gone
    let l = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.LOAD_GAME, payload: JSON.parse(JSON.stringify(strip(o))) });
    ok(l.initialized && l.world && !l.world.superCups, "old save loads");
    l = playWeek(l).s;
    const sc = l.world.superCups;
    ok(sc && sc.season === l.currentSeason && Object.keys(sc.list).length >= 10, "super cups built on the next week");
    const mine = Object.values(sc.list).filter((c) => c.seeds.includes(String(l.playerTeam)) && c.timing === "pre");
    ok(mine.every((c) => c.user?.skipped || (c.winner && !c.user)) && !l.matches.some((m) => m.isSuperCup), "a pre-season date that has passed is simulated, not added to the calendar");
    ok(Object.values(sc.list).filter((c) => c.timing === "pre").every((c) => c.winner), "…and the pre-season cups have results");
    const ui = W.leagueDestinations(l, l.world.userLeague);
    ok(Array.isArray(ui) && ui.length >= 3, "table zones still work");
    ok(PO.seasonQualificationText(l, { competition: { name: "Champions League" }, finalPos: 3 }) === " Qualification: Champions League.", "season-review line unchanged without cup info");
  }

  console.log(fails ? `\n${fails} FAILURE(S)` : "\nall super cup tests passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
