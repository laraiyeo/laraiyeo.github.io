// European campaign for the manager's club: fixtures in the calendar, results
// into the competition, two-legged ties, prize money and the same-country draw rule.
const h = require("./h");
const { req, playWeek, worldCareer, nextSeason } = h;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

(async () => {
  const C = req("src/utils/competitions.js");
  const EF = req("src/utils/europeFlow.js");
  const W = req("src/utils/weekFlow.js");
  const W2 = req("src/utils/world.js");
  const { resolveShootout } = req("src/utils/cup.js");

  console.log("== draw: no two clubs from the same country meet in the league phase");
  let s = await worldCareer(process.env.EURO_TIER || "ENG1", process.env.EURO_CLUB || "Liverpool", true);
  const countryOf = (world) => {
    const out = {};
    for (const k of Object.keys(world.leagues)) for (const id of world.leagues[k].teams || []) if (world.meta?.[k]?.country) out[String(id)] = world.meta[k].country;
    return (id) => out[id] || world.teams[id]?.nationality || `#${id}`;
  };
  const checkDraw = (world, label) => {
    const nat = countryOf(world);
    for (const c of Object.values(world.europe.comps)) {
      const bad = [];
      C.leaguePhaseRounds(c.order.length, c.md).forEach((r) => r.forEach(([a, b]) => { if (nat(c.order[a]) === nat(c.order[b])) bad.push(`${world.teams[c.order[a]]?.name} v ${world.teams[c.order[b]]?.name}`); }));
      ok(!bad.length, `${label} ${c.key}: no same-country pairs${bad.length ? ` (${bad.slice(0, 3).join(", ")})` : ""}`);
    }
  };
  checkDraw(s.world, "S1");
  // The draw itself, on a field crowded with big countries (5+5+4+4+4+3 clubs), any seed
  const ranked = Array.from({ length: 36 }, (_, i) => `t${i}`);
  const groups = [5, 5, 4, 4, 4, 3];
  const natTbl = {};
  ranked.forEach((id, i) => { let k = i * 7 % 36; for (let g = 0; g < groups.length; g++) { if (k < groups[g]) { natTbl[id] = `c${g}`; return; } k -= groups[g]; } natTbl[id] = id; });
  const natOf = (id) => natTbl[id];
  let clash = 0;
  let valid = true;
  for (let seed = 1; seed <= 20; seed++) {
    const R = req("src/utils/sim.js").seeded(seed);
    for (const mdN of [8, 6]) {
      const order = C.drawLeaguePhase(ranked, natOf, mdN, R);
      if (new Set(order).size !== 36) valid = false;
      clash += C.leaguePhaseRounds(36, mdN).flat().filter(([a, b]) => natOf(order[a]) === natOf(order[b])).length;
    }
  }
  ok(valid && clash === 0, `drawLeaguePhase keeps countries apart over 40 draws (${clash} clashes)`);

  console.log("== the manager's club is in Europe with fixtures in its own calendar");
  const key = s.euro?.key;
  const comp = s.world.europe.comps[key];
  ok(key && comp?.userId === String(s.playerTeam), `manager's club entered: ${comp?.full}`);
  const sL = W.getSeasonLength(s);
  const euro = () => s.matches.filter((m) => m.isEuro && m.season === s.currentSeason);
  const cupWeeks = new Set((s.cup?.rounds || []).map((r) => r.week));
  const md = euro().filter((m) => m.euroStage === "md");
  ok(md.length === comp.md, `${md.length} league-phase fixtures for ${comp.md} matchdays`);
  ok(md.every((m) => m.isCup && m.competition === comp.full && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam)), "cup-style fixtures labelled with the competition");
  const allWeeks = [...s.euro.weeks.md, ...s.euro.weeks.ko.flat()];
  ok(allWeeks.every((w, i) => i === 0 || w > allWeeks[i - 1]), `European dates strictly in order: ${allWeeks.join(",")}`);
  ok(allWeeks.every((w) => !cupWeeks.has(w) && w >= 1 && w < sL), `no European date in a domestic cup week (${[...cupWeeks].join(",")}) or the last league week`);
  ok(md.every((m) => s.matches.some((x) => !x.isCup && x.week === m.week && (x.homeTeam === s.playerTeam || x.awayTeam === s.playerTeam))), "European ties are midweek games of league weeks");
  const opps = md.map((m) => String(m.homeTeam === s.playerTeam ? m.awayTeam : m.homeTeam));
  ok(new Set(opps).size === comp.md && opps.every((id) => countryOf(s.world)(id) !== countryOf(s.world)(String(s.playerTeam))), "8 different opponents, none from England");
  const fin0 = (s.finances || []).filter((f) => f.euro === key);
  ok(fin0.length === 1 && fin0[0].amount === EF.EURO_PRIZES[key].entry, `participation fee in the ledger (${fin0[0]?.amount})`);
  ok((s.mailbox || []).some((m) => m.id === `mail_euro_${s.currentSeason}_draw`), "league-phase draw mail");

  console.log("== aggregate and penalties");
  const teams = s.teams;
  const base = { isCup: true, played: true, homeTeam: teams[0].id, awayTeam: teams[1].id, events: [] };
  const lvl = resolveShootout({ ...base, homeScore: 1, awayScore: 0, firstLeg: { [teams[0].id]: 0, [teams[1].id]: 1 } }, teams);
  ok(!!lvl.shootout && lvl.shootout.home !== lvl.shootout.away, "2nd leg 1-0 after 0-1: level on aggregate → penalties");
  ok(!resolveShootout({ ...base, homeScore: 1, awayScore: 1, firstLeg: { [teams[0].id]: 2, [teams[1].id]: 0 } }, teams).shootout, "2nd leg 1-1 after 2-0: decided on aggregate, no penalties");
  ok(!resolveShootout({ ...base, homeScore: 1, awayScore: 1, noShootout: true }, teams).shootout, "first legs and league-phase draws stand");
  const tie = { name: "T", legs: [1, 2], ties: [{ a: "x", b: "y", g: [], p: null, w: null }], done: false };
  const cfake = { season: 1, key: "UCL" };
  let st = C.playLeg(cfake, tie, 2, 0, {}, { "x|y": { g: [0, 2] } });
  st = C.playLeg(cfake, st, 2, 1, {}, { "x|y": { g: [3, 1], p: [4, 5] } });
  ok(st.done && st.ties[0].w === "y" && st.ties[0].p[1] === 5, "3-3 on aggregate, real shoot-out 4-5 → the away side goes through");
  st = C.playLeg(cfake, C.playLeg(cfake, tie, 2, 0, {}, { "x|y": { g: [1, 2] } }), 2, 1, {}, { "x|y": { g: [2, 0] } });
  ok(st.ties[0].w === "x" && !st.ties[0].p, "3-2 on aggregate → no penalties");

  console.log("== eliminated in the league phase");
  {
    // Lose every league-phase game: out after matchday 8, the competition carries on without us
    let x = { ...s, matches: s.matches.map((m) => (m.isEuro && m.euroStage === "md" ? { ...m, played: true, homeScore: m.homeTeam === s.playerTeam ? 0 : 3, awayScore: m.homeTeam === s.playerTeam ? 3 : 0 } : m)) };
    x = EF.progressEurope({ ...x, currentWeek: s.euro.weeks.md[7] }, {});
    const cx = x.world.europe.comps[key];
    const row = C.euroTable(cx, x.world.teams).find((r) => r.id === String(s.playerTeam));
    ok(cx.played === 8 && row.l === 8 && row.ga === 24 && x.euro.out && cx.userOut, `8 defeats → ${x.euro.position}th of 36, out`);
    ok((x.finances || []).filter((f) => f.euro === key).length === 1, "no result or round money after eight defeats");
    ok((x.mailbox || []).some((m) => m.id === "mail_euro_1_phase" && /eliminated/.test(m.subject)), "elimination mail");
    const done = W2.advanceWorld(x.world, W.getSeasonLength(x), W.getSeasonLength(x)).europe.comps[key];
    ok(done.winner && done.ko.length === 5 && !done.ko.some((k) => k.ties.some((t) => t.a === String(s.playerTeam) || t.b === String(s.playerTeam))), `competition finishes without us (winner ${x.world.teams[done.winner]?.name})`);
    ok(!x.matches.some((m) => m.isEuro && m.euroStage !== "md"), "no knockout fixtures for an eliminated club");
  }

  console.log("== a full season with the European campaign");
  const meTxt = String(s.playerTeam);
  let ended = false;
  let tableOk = true;
  let clashWeek = null;
  let homeIncome = [];
  const mails = new Set();
  for (let i = 0; i < 80 && !ended; i++) {
    const wk = s.currentWeek;
    // This checks the European campaign, not job security: keep the board happy
    // so a bad run of results can't get the manager sacked mid-season (it did ~1 run in 3)
    s = { ...s, managerTrust: Math.max(s.managerTrust ?? 65, 75) };
    ({ s, ended } = playWeek(s));
    const c = s.world.europe.comps[key];
    // Results feed the table: the manager's row is exactly its played European league games
    const mine = s.matches.filter((m) => m.isEuro && m.euroStage === "md" && m.played && m.season === 1);
    if (mine.length === c.played && c.played) {
      const row = C.euroTable(c, s.world.teams).find((r) => r.id === meTxt);
      const pts = mine.reduce((a, m) => { const f = m.homeTeam === s.playerTeam ? m.homeScore : m.awayScore; const g = m.homeTeam === s.playerTeam ? m.awayScore : m.homeScore; return a + (f > g ? 3 : f === g ? 1 : 0); }, 0);
      const gf = mine.reduce((a, m) => a + (m.homeTeam === s.playerTeam ? m.homeScore : m.awayScore), 0);
      if (!row || row.pts !== pts || row.gf !== gf || row.p !== mine.length) tableOk = false;
    } else if (mine.length !== c.played) tableOk = false;
    const euroThisWeek = s.matches.filter((m) => m.isEuro && m.week === wk && m.season === 1);
    if (euroThisWeek.length > 1 || euroThisWeek.some((m) => cupWeeks.has(m.week))) clashWeek = wk;
    (s.mailbox || []).forEach((m) => String(m.id).startsWith("mail_euro_1_") && mails.add(m.id.replace("mail_euro_1_", "")));
    homeIncome = (s.finances || []).filter((f) => f.type === "matchday" && String(f.matchId || "").startsWith("eu1_"));
  }
  ok(ended, `season 1 reached its end (week ${s.currentWeek})`);
  const c = s.world.europe.comps[key];
  const my = euro();
  ok(my.every((m) => m.played), `all ${my.length} European games played through the match flow`);
  ok(tableOk, "every European league-phase result went into the competition table");
  ok(clashWeek === null, `no week with two European games or a European game in a cup week${clashWeek ? ` (week ${clashWeek})` : ""}`);
  ok(s.league.find((r) => r.id === s.playerTeam || r.teamId === s.playerTeam)?.played === sL || s.league.every((r) => (r.played ?? sL) === sL), "league table counts league games only");
  ok(c.winner && c.ko.length === 5 && c.ko.every((k) => k.done), `${key} completed — winner ${s.world.teams[c.winner]?.name}`);
  // Knockout matches agree with the bracket
  let koOk = true;
  c.ko.forEach((stage, si) => {
    const t = stage.ties.find((x) => x.a === meTxt || x.b === meTxt);
    if (!t) return;
    stage.legs.forEach((_, li) => {
      const m = s.matches.find((x) => x.id === EF.euroMatchId(1, `ko${si}_l${li}`));
      if (!m) { koOk = false; return; }
      const goals = (id) => (String(m.homeTeam) === id ? m.homeScore : m.awayScore);
      if (t.g[li][0] !== goals(t.a) || t.g[li][1] !== goals(t.b)) koOk = false;
      if (li === 1 && JSON.stringify(m.firstLeg) !== JSON.stringify({ [t.a]: t.g[0][0], [t.b]: t.g[0][1] })) koOk = false;
    });
    if (t.p && !s.matches.find((x) => x.id === EF.euroMatchId(1, `ko${si}_l${stage.legs.length - 1}`))?.shootout) koOk = false;
  });
  ok(koOk, "knockout legs, aggregate and penalties match the bracket");
  const stages = c.ko.map((k, si) => (k.ties.some((x) => x.a === meTxt || x.b === meTxt) ? si : -1)).filter((x) => x >= 0);
  console.log(`  ${s.world.teams[meTxt]?.name}: #${s.euro.position} in the league phase, knockout stages ${stages.map((si) => c.ko[si].name).join(" → ") || "none"}${s.euro.won ? ", WINNERS" : ""}`);

  // Prize money = participation + results + rounds reached (+ winners' bonus)
  const P = EF.EURO_PRIZES[key];
  const mdGames = my.filter((m) => m.euroStage === "md");
  const res = mdGames.map((m) => Math.sign((m.homeTeam === s.playerTeam ? 1 : -1) * (m.homeScore - m.awayScore)));
  const expected = P.entry + res.filter((x) => x > 0).length * P.win + res.filter((x) => x === 0).length * P.draw + stages.reduce((a, si) => a + P.rounds[si], 0) + (c.winner === meTxt ? P.winner : 0);
  const ledger = (s.finances || []).filter((f) => f.euro === key && f.season === 1).reduce((a, f) => a + f.amount, 0);
  ok(ledger === expected, `prize money in the ledger ${ledger} = expected ${expected}`);
  ok(mails.has("phase") && stages.every((si) => mails.has(`draw${si}`)) && (s.euro.won ? mails.has("won") : [...mails].some((x) => x.startsWith("out"))), `draw, league-phase, progress and elimination mails (${[...mails].join(", ")})`);
  ok(s.euro.done || c.winner, "campaign closed (knocked out or finished)");
  const homeGames = my.filter((m) => m.homeTeam === s.playerTeam);
  ok(homeIncome.length >= homeGames.length && homeIncome.every((f) => f.amount > 0 && /vs (?!opponent)/.test(f.description) && f.description.includes(comp.full)), `gate income for ${homeGames.length} European home games (${homeIncome[0]?.description?.slice(0, 70)}…)`);
  ok(!s.teams.some((t) => t.guest), "no European guest club left in the domestic teams");

  console.log("== season 2");
  s = await nextSeason(s);
  ok(s.currentSeason === 2 && s.currentWeek === 1 && !s.teams.some((t) => t.guest), `rolled into season 2 (season ${s.currentSeason}, week ${s.currentWeek}, guests ${s.teams.filter((t) => t.guest).map((t) => t.name).join(", ") || "none"})`);
  checkDraw(s.world, "S2");
  if (s.euro?.season === 2) {
    const m2 = s.matches.filter((m) => m.isEuro && m.season === 2);
    ok(m2.length === s.world.europe.comps[s.euro.key].md, `season 2: ${s.world.europe.comps[s.euro.key].full} fixtures scheduled (${m2.length})`);
  } else console.log("  (not in Europe in season 2)");
  const r = playWeek(s);
  ok(r.s.currentWeek === 2, "season 2 week 1 plays");

  console.log("== old saves: \"Promotion 1–3\" becomes Promotion 1–2 + Play-offs 3–6");
  {
    const gs = req("src/utils/gameState.js");
    const { getCompetitionForPosition } = req("src/utils/clubSystems.js");
    let o = await worldCareer("ENG2", "");
    const old = [
      { destination: "Promotion", destination_name: "Promotion", position_start: 1, position_end: 3, color: "#22C55E" },
      { destination: "Relegation", destination_name: "Relegation", position_start: 22, position_end: 24, color: "#E61034" },
    ];
    o = { ...o, leagueData: { ...o.leagueData, destinations: old } };
    o = playWeek(o).s;
    const d = o.leagueData.destinations;
    ok(d.find((x) => x.destination === "Promotion")?.position_end === 2 && d.find((x) => x.destination === "Play-offs")?.position_start === 3 && d.find((x) => x.destination === "Play-offs")?.position_end === 6, "stored destinations migrated on the next week");
    {
      const c3 = getCompetitionForPosition(3, 24, d);
      ok(!/promot/i.test(c3?.name || c3?.destination || ""), `3rd place no longer reads as promotion (${c3?.name || c3?.destination || "none"})`);
    }
    const PO = req("src/utils/playoffs.js");
    const txt = (pos, move) => PO.seasonQualificationText(o, { finalPos: pos, userMove: move });
    ok(txt(1, "promoted") === " Promoted!" && /play-off place/.test(txt(3, "stays")) && /No promotion/.test(txt(9, "stays")), "season-review line follows the new rule");
    ok(gs.gameReducer && PO.migrateDestinations(o) === o, "migration is a no-op once done");
  }

  console.log(fails ? `\n${fails} FAILURE(S)` : "\nall europe tests passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
