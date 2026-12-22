// Round 25 (buying side):
//  • Transfer and loan talks allow three offers, kept in the game state
//    (utils/negotiations.js) — leaving the screen, reloading or keeping the
//    pop-up open never gives more — then shut for a couple of weeks.
//  • The wage matters: below 85% of what he expects a player refuses
//    whatever the fee; overpaying the fee can't make up for a poor wage.
//  • Season review (Transfers → Recent): every league club's signings and
//    departures, only once the league season is over.
//  • Players who have been through the manager's clubs are known exactly —
//    earlier jobs too — and a player who leaves for a club outside the
//    league keeps the figures the manager knew (utils/knownPlayers.js).
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const N = h.req("src/utils/negotiations.js");
const K = h.req("src/utils/knownPlayers.js");
const S = h.req("src/utils/scouting.js");
const R = h.req("src/utils/recentTransfers.js");
const L = h.req("src/utils/loans.js");
const gs = h.req("src/utils/gameState.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");

(async () => {
  let s0 = await h.career();
  const other = s0.teams.find((t) => t.id !== s0.playerTeam);
  const target = [...other.players].sort((a, b) => b.overall - a.overall)[3];

  console.log("== three offers, kept in the save");
  {
    let s = s0;
    ok(N.negotiationOf(s, target.id).left === 3 && !N.negotiationOf(s, target.id).locked, "a fresh approach: 3 offers");
    s = gs.gameReducer(s, { type: N.negotiationActions.NEGOTIATION_REJECTED, payload: { playerId: target.id } });
    ok(N.negotiationOf(s, target.id).left === 2, "one rejected offer → 2 left");
    // A save and reload keeps the count (the screen's state used to reset it)
    s = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.LOAD_GAME, payload: JSON.parse(JSON.stringify(s)) });
    ok(N.negotiationOf(s, target.id).left === 2, "…still 2 after a save and reload");
    s = gs.gameReducer(s, { type: "NEGOTIATION_REJECTED", payload: { playerId: target.id } });
    s = gs.gameReducer(s, { type: "NEGOTIATION_REJECTED", payload: { playerId: target.id } });
    const n = N.negotiationOf(s, target.id);
    ok(n.locked && n.left === 0, "the third rejection shuts talks");
    ok(n.unlockWeek === s.currentWeek + N.NEGOTIATION_LOCK_WEEKS && N.unlockLabel(s, n) === `Week ${s.currentWeek + 2}`, `…until ${N.unlockLabel(s, n)}`);
    const again = gs.gameReducer(s, { type: "NEGOTIATION_REJECTED", payload: { playerId: target.id } });
    ok(again.negotiations === s.negotiations, "no fourth offer is counted while talks are shut");
    const later = { ...s, currentWeek: s.currentWeek + 2 };
    ok(!N.negotiationOf(later, target.id).locked && N.negotiationOf(later, target.id).left === 3, "two weeks on: talks open again, 3 offers");
    // Next season counts too (absolute weeks)
    const nextSeason = { ...s, currentSeason: s.currentSeason + 1, currentWeek: 1 };
    ok(!N.negotiationOf(nextSeason, target.id).locked, "a new season: open");
    // An old unfinished approach is forgotten after a while
    let t = gs.gameReducer(s0, { type: "NEGOTIATION_REJECTED", payload: { playerId: target.id } });
    ok(N.negotiationOf({ ...t, currentWeek: t.currentWeek + N.NEGOTIATION_FORGET_WEEKS }, target.id).left === 3, `a single rejection is forgotten after ${N.NEGOTIATION_FORGET_WEEKS} weeks`);
    // Stale records are pruned as the map is written
    t = { ...t, currentWeek: t.currentWeek + 10 };
    t = gs.gameReducer(t, { type: "NEGOTIATION_REJECTED", payload: { playerId: "someone_else" } });
    ok(!t.negotiations[String(target.id)] && t.negotiations.someone_else, "stale records are dropped");
  }

  console.log("== the wage matters");
  {
    const p = { overall: 78, wage: 40000, value: 30e6 };
    const want = N.expectedWage(p);
    ok(want === 75000, `expected wage: the going rate for his OVR (${want})`);
    ok(N.expectedWage({ overall: 78, wage: 100000 }) === 110000, "…or a rise on what he earns when that's more");
    ok(N.wageTooLow(p, 0) && N.wageTooLow(p, 1) && N.wageTooLow(p, want * 0.8), "0, $1 or 80% of it: refused");
    ok(!N.wageTooLow(p, want * 0.85) && !N.wageTooLow(p, want), "85% and up: considered");
    const big = N.offerScore({ fee: 3 * p.value, value: p.value, wage: 1, expected: want, years: 3 });
    ok(big < 0.85, `three times his value on a $1 wage scores ${big.toFixed(2)} (fee capped)`);
    const fair = N.offerScore({ fee: p.value, value: p.value, wage: want, expected: want, years: 3 });
    ok(fair >= 1, `a fair fee on the wage he wants scores ${fair.toFixed(2)}`);
    const ts = src("src/screens/TransferScreen.js");
    ok(!/useState\(\{\}\); \/\/ playerId -> remaining bars/.test(ts) && !/setPatience|setCooldowns/.test(ts), "TransferScreen: no per-screen patience / cooldowns");
    ok(/const talks = negotiationOf\(state, negotiationPlayer\.id\);\s*if \(talks\.locked \|\| talks\.left <= 0\)/.test(ts), "an offer from an open pop-up after talks shut is refused");
    ok((ts.match(/negotiationActions\.NEGOTIATION_REJECTED/g) || []).length === 2, "buy and loan rejections both counted in the game state");
    ok(/if \(belowFloor \|\| lowWage\) \{\s*accepted = false;/.test(ts), "below the wage floor: never accepted");
    ok(/if \(talksShut\(player\)\) return;\s*setNegotiationPlayer\(player\);\s*setLoanDuration/.test(ts), "loan talks check the lock too");
    ok(/testID="negotiation-tries"/.test(ts) && /offers left/.test(ts), "the pop-up shows the offers left");
    ok(/Wage \/ Week/.test(ts) && !/\$\/mth\./.test(ts), "the wage box is weekly (like every wage in the game)");
  }

  console.log("== known exactly: earlier jobs, and who left");
  {
    const s = s0;
    const far = { id: "x1", teamId: "old_club", overall: 70, teamHistory: [{ teamId: "old_club" }] };
    ok(!S.knownExactly(far, s), "a stranger: scouted bands");
    const s2 = { ...s, managerHistory: [{ teamId: "old_club", name: "Old", until: { season: 1, week: 5 } }] };
    ok(S.knownExactly(far, s2) && S.ratingRange(far, s2).exact, "a player of a club the manager ran before: exact");
    ok(S.knownExactly({ id: "x2", teamId: "z", teamHistory: [{ teamId: "old_club" }, { teamId: "z" }] }, s2), "…and one who was there and moved on");
    const s3 = { ...s, knownPlayers: { x3: { s: 1, w: 3, y: 0, overall: 71 } } };
    ok(S.knownExactly({ id: "x3", teamId: "q", teamHistory: [] }, s3), "a player with figures on record: exact");
  }

  console.log("== a loanee from abroad goes back: his figures are kept");
  {
    let s = s0;
    const base = [...other.players].sort((a, b) => b.overall - a.overall)[6];
    // A player of a club outside the league (not in state.teams)
    const pl = { ...base, id: "9990001", name: "Abroad Loanee", teamId: "777777", teamName: "Far Away FC", teamHistory: [{ teamId: "777777", teamName: "Far Away FC", startSeason: 1 }] };
    s = gs.gameReducer(s, { type: L.loanActions.LOAN_IN_PLAYER, payload: { player: pl, fee: 1, length: "half" } });
    const mine = () => s.teams.find((t) => t.id === s.playerTeam).players.find((p) => String(p.id) === "9990001");
    ok(!!mine(), "loaned in");
    // He grows while he's here
    s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, players: t.players.map((p) => (String(p.id) === "9990001" ? { ...p, overall: p.overall + 3, pace: (p.pace || 60) + 3 } : p)) } : t)) };
    const grown = mine().overall;
    for (let i = 0; i < 40 && mine(); i++) {
      const r = h.playWeek(s);
      s = r.s;
      if (r.ended) break;
    }
    ok(!mine(), `the loan ended (week ${s.currentWeek})`);
    const rec = s.knownPlayers?.["9990001"];
    ok(rec && rec.overall === grown, `his figures are kept (${rec?.overall} OVR, as he left)`);
    // The market's database row (as the world has him) gets them laid back on
    const row = { id: "9990001", teamId: "777777", overall: base.overall, pace: 50, value: 1, teamHistory: [{ teamId: "777777" }] };
    const k = K.withKnown(s, row);
    ok(k.overall === grown && k.known && S.ratingRange(k, s).exact && S.ratingRange(k, s).label === String(grown), `market: ${S.ratingRange(k, s).label} OVR, exact`);
    // A New Year later: aged from those figures
    const aged = K.withKnown({ ...s, lastAgedYear: 2026 + 3 }, row);
    ok(Number.isFinite(aged.overall) && aged.age > (rec.age || 0), `three New Years on: ${aged.overall} OVR at ${aged.age}`);
    ok(K.withKnown(s, { id: "nobody", overall: 60 }).overall === 60, "an unknown player is left alone");
    const ts = src("src/screens/TransferScreen.js");
    ok(/const known = state\.knownPlayers \? listed\.map\(\(p\) => withKnown\(state, p\)\) : listed;/.test(ts), "TransferScreen: the market build lays the kept figures on");
    ok(/removedRef\.current\.set\(player\.id, player\)/.test(ts) && /back\.push\(now \? mp : withKnown\(state, mp\)\)/.test(ts), "…and a player who leaves the squad is back on the list without a rebuild");
    // Who he is is kept too: a player the database can't list (the first
    // squad's, sold abroad) is put on the market from the record
    ok(rec?.card?.name === "Abroad Loanee", `his name is kept with the figures (${rec?.card?.name})`);
    const extra = K.knownMarketEntries(s);
    const e = extra.find((p) => p.id === "9990001");
    ok(e && e.name === "Abroad Loanee" && e.overall === grown && e.known, `on no list: a market entry from the record (${e && e.name}, ${e && e.overall} OVR)`);
    ok(!K.knownMarketEntries(s, new Set(["9990001"])).some((p) => p.id === "9990001"), "…not when he's already listed");
    const mineNow = s.teams.find((t) => t.id === s.playerTeam).players[0];
    const inSquad = { ...s, knownPlayers: { ...s.knownPlayers, [String(mineNow.id)]: { ...rec, card: { name: "Back Again" } } } };
    ok(!K.knownMarketEntries(inSquad).some((p) => p.id === String(mineNow.id)), "…nor when he's in a squad again");
    ok(/knownMarketEntries\(state, new Set\(base\.map/.test(ts) && /const knownMissing = state\.knownPlayers \? knownMarketEntries\(state\) : \[\]/.test(ts), "TransferScreen: the build and the live sync both add them");
  }

  console.log("== season review: the league's business, at the season's end only");
  {
    let s = s0;
    ok(!R.leagueSeasonOver(s), "a new season: closed");
    const ids = s.teams.filter((t) => !t.guest).map((t) => t.id);
    const [a, b] = ids.filter((id) => id !== s.playerTeam);
    const nameOf = (id) => s.teams.find((t) => t.id === id).name;
    s = {
      ...s,
      transferHistory: [
        { type: "AI", playerName: "Moved Man", playerId: "m1", fromTeam: nameOf(a), fromTeamId: a, toTeam: nameOf(b), toTeamId: b, amount: 12e6, season: s.currentSeason, week: 3 },
        { type: "IN", playerName: "My Buy", playerId: "m2", position: "MID", overall: 74, age: 23, fromTeam: "Far Away FC", fromTeamId: "777777", toTeam: nameOf(s.playerTeam), toTeamId: s.playerTeam, amount: 5e6, season: s.currentSeason, week: 4 },
        { type: "OUT", loan: true, playerName: "Lent", playerId: "m3", fromTeamId: s.playerTeam, toTeam: nameOf(a), toTeamId: a, amount: 1e6, season: s.currentSeason, week: 5 },
        { type: "IN", loan: true, loanReturn: true, playerName: "Lent", playerId: "m3", fromTeamId: a, toTeamId: s.playerTeam, amount: 0, season: s.currentSeason, week: 20 },
        { type: "AI", playerName: "Last Year", playerId: "m4", fromTeamId: a, toTeamId: b, amount: 9e6, season: s.currentSeason - 1, week: 3 },
      ],
    };
    const moves = R.seasonTransferMoves(s);
    const card = (id) => moves.find((c) => String(c.team.id) === String(id));
    ok(moves.length === ids.length, `one card per league club (${moves.length})`);
    ok(card(a).outs.length === 1 && card(b).ins.length === 1 && card(b).ins[0].fee === 12e6, "a deal between two league clubs shows for both");
    ok(card(a).ins.length === 1 && card(a).ins[0].loan && card(a).received === 12e6 && card(a).spent === 1e6, "the loan counts, its return doesn't; fees each way");
    ok(card(s.playerTeam).ins[0]?.other.name === "Far Away FC" && card(s.playerTeam).outs.length === 1, "the manager's own business, a signing from abroad included");
    ok(card(b).net === -12e6 && card(a).net === 11e6, "net spend");
    ok(!moves.some((c) => c.ins.concat(c.outs).some((r) => r.playerName === "Last Year")), "last season's deals left out");
    // The season's league fixtures all played: open
    const over = { ...s, matches: s.matches.map((m) => (!m.isCup && !m.isFriendly ? { ...m, played: true } : m)) };
    ok(R.leagueSeasonOver(over), "every league fixture played: open");
    const ts = src("src/screens/TransferScreen.js");
    ok(/testID="season-moves-btn"/.test(ts) && /seasonOver\s*\? setSeasonMovesOpen\(true\)\s*: Alert\.alert\("Season review"/.test(ts), "Recent view: the Season review chip, locked mid-season with a note");
    ok(/visible=\{seasonMovesOpen && seasonOver\}/.test(ts) && /styles\.reviewScroll/.test(ts), "…the review pop-up only opens at the season's end, and scrolls");
  }

  console.log(fails ? `\n${fails} round 25 (buying) check(s) FAILED` : "\nall round 25 buying checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
