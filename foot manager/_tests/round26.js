// Round 26:
//  • Computer-run clubs fill the gaps in their squads and strengthen weak spots
//    (utils/aiTransfers.js): needs from the formation (short lines first, then
//    starters below the league's usual for that line, then any line), a board
//    kitty from the squad's value each window, a few deals a window (more for
//    the big clubs), free agents as well as the league's clubs, a pre-season
//    round at the season's changeover; sellers keep their depth and only let a
//    starter go to a clearly bigger club; loanees and this summer's intake are
//    never sold; a full squad makes room in the line it signs for.
//  • Summer tournaments pay the club (utils/tournamentPrizes.js; checked in
//    _tests/tournaments.js on a real World Cup).
//  • The league's youth-intake mail is laid out like the academy intake
//    (MailDetail AiYouthIntake; render checked in _tests/mail_data.js).
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const AT = h.req("src/utils/aiTransfers.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

// A club of `n` per line at `ovr` (value scales with OVR)
let pid = 0;
const pl = (pos, ovr, extra = {}) => ({ id: `p${++pid}`, name: `P${pid}`, position: pos, overall: ovr, potential: ovr, age: 26, value: Math.round(1e5 * 1.18 ** (ovr - 50)), wage: 1000 * ovr, ...extra });
const club = (id, ovr, { gk = 3, def = 7, mid = 7, fwd = 4, budget = 0, formation = "4-4-2" } = {}) => ({
  id,
  name: `Club ${id}`,
  formation,
  budget,
  players: [
    ...Array.from({ length: gk }, (_, i) => pl("GK", ovr - 2 - i * 4)),
    ...Array.from({ length: def }, (_, i) => pl("DEF", ovr + 2 - i)),
    ...Array.from({ length: mid }, (_, i) => pl("MID", ovr + 2 - i)),
    ...Array.from({ length: fwd }, (_, i) => pl("FWD", ovr + 1 - i * 2)),
  ],
});
const summerWeek = [1, 2, 3, 4, 5].find((w) => AT.aiTransferWindow(w, 1) === "summer");
const run = (teams, opts = {}) => AT.processAITransfers(teams, summerWeek, 1, "me", { random: () => 0.1, ...opts });

(async () => {
  console.log("== what a squad is missing");
  {
    ok(JSON.stringify(AT.formationLines("4-2-3-1")) === JSON.stringify({ GK: 1, DEF: 4, MID: 5, FWD: 1 }) && AT.formationLines("3-5-2").DEF === 3, "formation lines: 4-2-3-1 → 4 / 5 / 1, 3-5-2 → 3 at the back");
    const short = club("a", 70, { fwd: 2 });
    const n = AT.squadNeeds(short);
    ok(n[0].kind === "fill" && n[0].pos === "FWD" && n[0].short === 1, `a line short of bodies comes first (${n.map((x) => `${x.kind}:${x.pos}`).join(", ")})`);
    const weakGk = club("b", 75);
    weakGk.players = weakGk.players.map((p) => (p.position === "GK" ? { ...p, overall: p.overall - 12 } : p));
    const nb = AT.squadNeeds(weakGk, { GK: -3, DEF: 0, MID: 0, FWD: -2 });
    ok(nb[0].kind === "upgrade" && nb[0].pos === "GK" && nb[0].minOvr > nb[0].weakest, `a keeper well below the league's usual: an upgrade (${nb[0].weakest} → ${nb[0].minOvr}+)`);
    ok(nb.filter((x) => x.kind === "strengthen").length === 3, "…and the other lines can be strengthened when the money's there");
    const norms = AT.lineNorms([club("x", 70), club("y", 80)]);
    ok(norms.GK < 0 && norms.MID <= 2, `line norms: keepers usually rate below the team (${JSON.stringify(norms)})`);
  }

  console.log("== a window: gaps filled within the budget");
  {
    const buyer = club("buyer", 72, { fwd: 2 });
    const seller = club("seller", 70, { fwd: 6 });
    const r = run([buyer, seller, club("me", 70)]);
    const t = r.transfers.find((x) => x.toTeamId === "buyer");
    ok(!!t && t.position === "FWD" && t.need === "fill", `the club short of a forward signs one (${t && `${t.playerName} ${t.overall}, $${(t.fee / 1e6).toFixed(1)}M`})`);
    const b2 = r.updatedTeams.find((x) => x.id === "buyer");
    const kitty = Math.round(AT.squadValue(buyer.players) * AT.AI_KITTY_SHARE.summer);
    ok(b2.aiWindow?.key === "1:summer" && b2.aiWindow.spent === t.fee && b2.budget === kitty - t.fee, `the board's summer kitty (${(kitty / 1e6).toFixed(1)}M from the squad's value), minus the fee`);
    ok(r.updatedTeams.find((x) => x.id === "seller").budget >= t.fee, "the seller is paid the fee");
    ok(!r.transfers.some((x) => x.fromTeamId === "me" || x.toTeamId === "me"), "the manager's club is never part of it");
    // Can't afford: no deal
    const poor = run([{ ...buyer, players: buyer.players.map((p) => ({ ...p, value: 1000 })) }, seller]);
    ok(!poor.transfers.some((x) => x.toTeamId === "buyer"), "a club whose kitty can't cover the fee doesn't buy");
    // Window caps: a small club does at most its share in a window
    let teams = [club("busy", 62, { fwd: 2, def: 4, mid: 4 }), ...Array.from({ length: 6 }, (_, i) => club(`s${i}`, 64, { fwd: 6, def: 9, mid: 9 }))];
    let deals = 0;
    for (let w = 0; w < 6; w++) {
      const rr = AT.processAITransfers(teams, summerWeek, 1, "me", { random: () => 0.1, preseason: true });
      teams = rr.updatedTeams;
      deals += rr.transfers.filter((x) => x.toTeamId === "busy").length;
    }
    ok(deals > 0 && deals <= AT.AI_WINDOW_DEALS.summer[2], `a small club: ${deals} deals in the summer (at most ${AT.AI_WINDOW_DEALS.summer[2]})`);
  }

  console.log("== sellers, loanees, fresh intakes, free agents");
  {
    // A starter isn't sold to a club of the same size
    const buyer = club("buyer", 80, { fwd: 2 });
    const rival = club("rival", 80, { fwd: 4 });
    const r = run([buyer, rival]);
    const starters = [...rival.players.filter((p) => p.position === "FWD")].sort((a, b) => b.overall - a.overall).slice(0, 2).map((p) => p.id);
    ok(!r.transfers.some((x) => starters.includes(x.playerId)), "a rival of the same size doesn't sell its starting forwards");
    const big = club("big", 86, { fwd: 2 });
    const small = club("small", 76, { fwd: 6 });
    small.players.push(pl("FWD", 85)); // their star
    const r2 = run([big, small]);
    ok(r2.transfers.some((x) => x.toTeamId === "big"), "…a clearly bigger club can buy from a smaller one");
    // Sellers keep their own depth in the line
    const thin = club("thin", 70, { fwd: 3 });
    const r3 = run([club("needy", 72, { fwd: 2 }), thin]);
    ok(!r3.transfers.some((x) => x.fromTeamId === "thin"), "a club with only its own depth up front doesn't sell a forward");
    // Loanees and this summer's intake are never sold
    const lender = club("lender", 70, { fwd: 6 });
    lender.players = lender.players.map((p) => (p.position === "FWD" ? { ...p, loanOut: { from: "me" } } : p));
    const r4 = run([club("needy", 72, { fwd: 2 }), lender]);
    ok(!r4.transfers.some((x) => x.fromTeamId === "lender"), "players on loan at a club are never sold on");
    const academy = club("academy", 70, { fwd: 6 });
    academy.players = academy.players.map((p) => (p.position === "FWD" ? { ...p, youthIntake: { season: 1 } } : p));
    const r5 = run([club("needy", 72, { fwd: 2 }), academy]);
    ok(!r5.transfers.some((x) => x.fromTeamId === "academy"), "this summer's youth intake isn't sold in its first season");
    // Free agents
    const fa = pl("FWD", 71, { released: { season: 1, from: "Old FC" }, teamId: null });
    const r6 = run([club("needy", 72, { fwd: 2 })], { freeAgents: [fa] });
    const t6 = r6.transfers[0];
    ok(t6 && t6.free && t6.playerId === fa.id && !r6.freeAgents.some((p) => p.id === fa.id) && r6.signedFreeIds.includes(fa.id), `a free agent is signed (signing-on fee $${t6 && (t6.fee / 1e3).toFixed(0)}K) and leaves the pool`);
    const signed = r6.updatedTeams[0].players.find((p) => p.id === fa.id);
    ok(signed && !signed.released && signed.teamId === "needy" && signed.lastTransferSeason === 1, "…as a player of the club now");
  }

  console.log("== a full squad makes room");
  {
    const full = club("full", 72, { gk: 3, def: 10, mid: 10, fwd: 3 }); // 26
    full.players.push(...Array.from({ length: 6 }, () => pl("MID", 60))); // 32
    full.players = full.players.filter((p, i) => !(p.position === "FWD" && i === full.players.findIndex((x) => x.position === "FWD")));
    full.players.push(pl("DEF", 58)); // still 32, a forward short
    const r = run([full, club("seller", 70, { fwd: 7 })]);
    const f2 = r.updatedTeams.find((x) => x.id === "full");
    ok(r.transfers.some((x) => x.toTeamId === "full") || f2.players.length <= 32, `a squad at the cap stays within it (${f2.players.length})`);
    const big = club("big", 74, { gk: 3, def: 9, mid: 9, fwd: 2 });
    big.players.push(...Array.from({ length: 8 }, () => pl("DEF", 60))); // 31, a forward short
    const r2 = run([big, club("seller", 70, { fwd: 7 }), club("seller2", 70, { fwd: 7 })]);
    const rel = r2.releases.filter((x) => x.fromTeamId === "big");
    const b2 = r2.updatedTeams.find((x) => x.id === "big");
    const signedFwd = r2.transfers.filter((x) => x.toTeamId === "big");
    ok(signedFwd.length >= 1 && rel.length === signedFwd.length && rel.every((x) => x.position === "DEF" && x.overall === 60) && b2.players.length === 31, `past ${AT.AI_SIGNING_CAP}: a forward in, a spare defender out (${rel.map((x) => `${x.playerName} ${x.position} ${x.overall}`).join(", ")}; ${b2.players.length} players)`);
    ok(r2.freeAgents.some((p) => rel.some((x) => x.playerId === p.id) && p.released?.squadCut), "…and he's a free agent now");
  }

  console.log("== a real league: pre-season business at the changeover");
  {
    let s = await h.worldCareer("ENG3");
    s = await h.nextSeason(s);
    const pre = (s.transferHistory || []).filter((e) => e.type === "AI" && e.season === 2 && e.week === 1 && !e.released);
    ok(pre.length >= 8, `League One clubs did ${pre.length} deals before the season (${new Set(pre.map((e) => e.toTeamId)).size} clubs)`);
    ok(pre.every((e) => e.position && e.overall && e.age != null), "…each recorded with position, OVR and age (the season review shows them)");
    const ai = s.teams.filter((t) => t.id !== s.playerTeam && !t.guest);
    ok(ai.every((t) => t.players.length >= 18 && t.players.length <= 33), `squads between 18 and the cap (${Math.min(...ai.map((t) => t.players.length))}–${Math.max(...ai.map((t) => t.players.length))})`);
    ok(ai.every((t) => (t.budget || 0) >= 0), "no club spends money it doesn't have");
    const R = h.req("src/utils/recentTransfers.js");
    const cards = R.seasonTransferMoves(s, 2);
    ok(cards.some((c) => c.ins.length) && cards.reduce((n, c) => n + c.ins.length, 0) >= pre.length, "the season review lists them");
  }

  console.log("== wiring");
  {
    const g = src("src/utils/gameState.js");
    ok(/processAITransfers\(state\.teams, state\.currentWeek \+ 1, state\.currentSeason, state\.playerTeam, \{ freeAgents: state\.freeAgents \}\)/.test(g), "the weekly round sees the free agents");
    ok(/AT\.processAITransfers\(leagueTeams, 1, state\.currentSeason \+ 1, state\.playerTeam, \{ freeAgents: fa, preseason: true \}\)/.test(g), "the pre-season round runs at the changeover");
    ok(/!x\.released && after\(x, c\)/.test(src("src/utils/sales.js")), "a squad cut isn't mistaken for a sale (sell-on clauses)");
    // A job taken mid-season: the new club's guest squads come in at once (its next match can be a cup tie
    // against another division's club; the playthrough hit "team missing" there)
    const tj = g.slice(g.indexOf("if (action.type === gameActions.TAKE_JOB && next !== state"), g.indexOf("if (!HOOKED_ACTIONS.has(action.type)"));
    ok(/ensureBoardPatience\(next\)/.test(tj) && /progressEurope\(s, \{ buildTeam: buildIncomingTeam \}\)/.test(tj), "TAKE_JOB syncs the new club's guest squads");
  }

  console.log(fails ? `\n${fails} round 26 check(s) FAILED` : "\nall round 26 checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
