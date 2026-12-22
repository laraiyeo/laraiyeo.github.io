// Round 25 (Fork D):
//  • Club Look: new kits every season, or not (home / away / keeper each).
//    Old saves keep their kits (no setting = off); a new career starts with
//    all three on. At the season's start the ticked kits are redesigned (the
//    home shirt keeps the club's colours; nothing clashes) and a mail shows
//    last season's kit beside this season's (kits.renewSeasonKits).
//  • A player's games on loan at a club of another league are in his game
//    log: the loan club's real fixture that week (opponent, score), his
//    rating, goals, assists and minutes (loanGameLog.js). Loans inside the
//    league were already there (he plays in that club's matches).
const fs = require("fs");
const path = require("path");
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const K = h.req("src/utils/kits.js");
const L = h.req("src/utils/loans.js");
const LG = h.req("src/utils/loanGameLog.js");
const WS = h.req("src/utils/worldSim.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (p) => fs.readFileSync(path.join(h.root, p), "utf8");
const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);

(async () => {
  console.log("== the setting");
  {
    ok(JSON.stringify(K.kitAutoNew({})) === JSON.stringify({ home: false, away: false, keeper: false }) && !K.kitAutoAny({}), "an old save (no setting): off, its kits are kept");
    let s = { kitAutoNew: undefined };
    s = gs.gameReducer({ ...gs.initialGameState }, { type: gs.gameActions.SET_KIT_AUTO_NEW, payload: { slot: "away", on: true } });
    ok(K.kitAutoNew(s).away && !K.kitAutoNew(s).home && !K.kitAutoNew(s).keeper, "SET_KIT_AUTO_NEW: one kit at a time");
    s = gs.gameReducer(s, { type: gs.gameActions.SET_KIT_AUTO_NEW, payload: { slot: "all", on: true } });
    ok(K.kitAutoNew(s).home && K.kitAutoNew(s).away && K.kitAutoNew(s).keeper, "…or all of them");
    s = gs.gameReducer(s, { type: gs.gameActions.SET_KIT_AUTO_NEW, payload: { slot: "keeper" } });
    ok(!K.kitAutoNew(s).keeper, "…a slot with no `on` toggles");
  }

  console.log("== season kits: fresh designs that never clash");
  {
    const rows = await h.q("SELECT team_name, team_color, team_away_color FROM teams ORDER BY team_id LIMIT 120");
    let clash = 0;
    let keeperBad = 0;
    let homeColour = 0;
    let changed = 0;
    let n = 0;
    for (const r of rows) {
      const t = { id: r.team_name, name: r.team_name, teamColor: r.team_color, teamAwayColor: r.team_away_color };
      const before = K.teamKits(t);
      for (const season of [2, 3, 4]) {
        const k = K.seasonKits(t, season, K.KIT_AUTO_NEW_CAREER);
        n++;
        if (K.kitDistance(k.home, k.away) < K.CLASH_DE) clash++;
        if (K.keeperClash(k).clash) keeperBad++;
        if (k.home.primary !== before.home.primary) homeColour++;
        if (JSON.stringify(k) !== JSON.stringify(before)) changed++;
      }
    }
    ok(clash === 0, `home and away never clash (${n} sets, ${clash} clashes)`);
    ok(keeperBad === 0, `the keeper kit is always clear of both shirts (${keeperBad} bad)`);
    ok(homeColour === 0, "the home shirt keeps the club's colour");
    ok(changed === n, `every season brings a new set (${changed}/${n})`);
    const t = { id: "x", name: "Kit Town", teamColor: "#C8102E", teamAwayColor: "#FFFFFF" };
    ok(JSON.stringify(K.seasonKits(t, 5)) === JSON.stringify(K.seasonKits(t, 5)), "deterministic in club and season (a reload never changes them)");
    const only = K.seasonKits(t, 5, { home: false, away: false, keeper: true });
    const cur = K.teamKits(t);
    ok(JSON.stringify(only.home) === JSON.stringify(cur.home) && JSON.stringify(only.away) === JSON.stringify(cur.away) && JSON.stringify(only.keeper) !== JSON.stringify(cur.keeper), "only the ticked kits change");
    ok(/^[A-Z][a-z]/.test(K.describeKit(cur.home)) && /collar/.test(K.describeKit(cur.home)), `kits are described in words ("${K.describeKit(cur.home)}")`);
  }

  console.log("== a new career, and the season's start");
  {
    let s = await h.worldCareer("ENG1", "Tottenham", false);
    ok(K.kitAutoNew(s).home && K.kitAutoNew(s).away && K.kitAutoNew(s).keeper, "a new career: new kits every season, all three");
    const before = K.teamKits(mine(s));
    s = h.playWeek(s, { keepJob: true }).s;
    ok(JSON.stringify(K.teamKits(mine(s))) === JSON.stringify(before), "nothing changes during the season");
    const s2 = await h.nextSeason(s);
    const after = K.teamKits(mine(s2));
    ok(mine(s2).kitsSeason === s2.currentSeason && JSON.stringify(after) !== JSON.stringify(before), `season ${s2.currentSeason}: new kits`);
    ok(after.home.primary === before.home.primary && mine(s2).teamColor === after.home.primary && mine(s2).teamAwayColor === after.away.primary, "the club's colours follow the kits (home keeps its colour)");
    const m = (s2.mailbox || []).find((x) => x.data?.kind === "newKits");
    ok(m && m.data.changes.length === 3 && m.data.changes.every((c) => c.before && c.after && c.now && c.was), `a mail shows the changes: "${m && m.subject}"`);
    ok(m && /Home: /.test(m.body) && /Last season: /.test(m.body) && m.link?.screen === "ClubLook", "…in words too, and it opens Club Look");
    const w = s2.world?.teams?.[mine(s2).id];
    ok(!w || w.color === after.home.primary, "the world's record of the club has the new colours");
    ok(K.renewSeasonKits(s2) === null, "once a season");

    // Switched off: the next season keeps them
    let s3 = gs.gameReducer(s2, { type: gs.gameActions.SET_KIT_AUTO_NEW, payload: { slot: "all", on: false } });
    const kept = K.teamKits(mine(s3));
    s3 = await h.nextSeason(s3);
    ok(JSON.stringify(K.teamKits(mine(s3))) === JSON.stringify(kept) && !(s3.mailbox || []).some((x) => x.data?.kind === "newKits" && x.season === s3.currentSeason), "switched off: the kits stay, no mail");

    // An old save (no setting) keeps its kits
    let old = { ...s2 };
    delete old.kitAutoNew;
    const oldKits = K.teamKits(mine(old));
    old = await h.nextSeason(old);
    ok(JSON.stringify(K.teamKits(mine(old))) === JSON.stringify(oldKits), "an old save keeps its kits");
  }

  console.log("== screens");
  {
    const cl = src("src/screens/ClubLookScreen.js");
    ok(/testID="cl-auto-kits"/.test(cl) && /cl-auto-kit-\$\{slot\}/.test(cl) && /SET_KIT_AUTO_NEW, payload: \{ slot, on: !on \}/.test(cl), "Club Look: the setting, per kit");
    const md = src("src/components/MailDetail.js");
    ok(/case "newKits":\s*\n?\s*return <KitChangeMail/.test(md), "the mail draws last season's kit beside this season's");
  }

  console.log("== loan games abroad in the game log");
  {
    let s = await h.worldCareer("ENG1", "Tottenham", false);
    s = h.playWeek(s, { keepJob: true }).s;
    const squad = [...mine(s).players].filter((p) => !p.isLoan && p.position !== "GK").sort((a, b) => a.overall - b.overall);
    const p = squad.find((x) => L.worldLoanSuitors(s, x).length >= 10) || squad[8];
    s = gs.gameReducer(s, { type: L.loanActions.LIST_FOR_LOAN, payload: { playerId: p.id } });
    let offer = null;
    const rnd = Math.random;
    for (let k = 0; k < 6 && !offer; k++) {
      s = { ...s, loanedPlayers: s.loanedPlayers.map((l) => (String(l.playerId) === String(p.id) ? { ...l, nextOfferAbs: 0, expiresAbs: s.currentSeason * 60 + s.currentWeek + 4 } : l)) };
      Math.random = () => 0.1;
      s = L.loansOutWeek(s);
      Math.random = rnd;
      offer = (L.loanListing(s, p.id)?.offers || []).find((o) => o.status === "pending" && o.abroad);
    }
    ok(!!offer, `an offer from abroad (${offer && offer.teamName})`);
    s = gs.gameReducer(s, { type: L.loanActions.RESPOND_LOAN_OFFER, payload: { playerId: p.id, offerId: offer.id, accept: true } });
    for (let i = 0; i < 8; i++) s = h.playWeek(s, { keepJob: true }).s;
    const there = L.abroadLoanee(s, p.id).player;
    const st = there.statistics?.[s.currentSeason] || {};
    const log = LG.loanGamesIn(there, s.currentSeason);
    ok(log.length >= 2 && log.length === st.appearances, `one game-log entry per appearance (${log.length} entries, ${st.appearances} apps)`);
    ok(log.reduce((n, x) => n + x.g, 0) === (st.goals || 0) && log.reduce((n, x) => n + x.a, 0) === (st.assists || 0) && log.reduce((n, x) => n + x.mins, 0) === st.minutesPlayed, "…adding up to his season (goals, assists, minutes)");
    ok(log.every((x) => x.loan && x.t === String(offer.teamId) && x.tn === offer.teamName), "…for the loan club, marked as a loan");
    ok(log.every((x) => x.opp && x.on && x.hs != null && x.as != null && /^Matchday \d+$/.test(x.rd)), `…against its real league opponents (${log.slice(0, 3).map((x) => `${x.h ? "vs" : "@"} ${x.on} ${x.hs}-${x.as}`).join(", ")})`);
    ok(log.every((x) => x.g <= (x.h ? x.hs : x.as)), "never more goals than his side scored");
    ok(new Set(log.map((x) => x.m)).size === log.length, "never logged twice");
    // The fixture is the world's own result for that week
    const x0 = log[0];
    const lg = WS.leagueAt(s, x0.t, s.currentSeason);
    const all = WS.clubMatches(lg, x0.t, 0);
    const same = all.find((m) => m.round + 1 === Number(/\d+/.exec(x0.rd)[0]));
    ok(same && String(same.opp) === x0.opp && same.gf === (x0.h ? x0.hs : x0.as) && same.ga === (x0.h ? x0.as : x0.hs), "the score is the one in that league's table");
    ok(JSON.stringify(L.abroadWeek(s).loansAbroad[0].player.loanLog) === JSON.stringify(there.loanLog), "a week is never counted twice");
    // Home again: the games stay in his log
    s = L.endLoans(s, { seasonEnd: true });
    const home = mine(s).players.find((x) => x.id === p.id);
    ok(home && LG.loanGamesIn(home, s.currentSeason).length === log.length, "back home, his loan games stay in the log");
    const ps = src("src/screens/PlayerScreen.js");
    ok(/loanGamesIn\(player, state\.currentSeason\)/.test(ps) && /\.\.\.onLoan,/.test(ps) && /gamelog-loan-/.test(ps), "PlayerScreen: the game log shows them (LOAN card)");
  }

  console.log("== helpers");
  {
    const w = { start: true, mins: 90, goals: 2, assists: 1, rating: 7.5, gc: 0, cs: true };
    ok(LG.fitLoanWeek(w, { none: true }) === null, "no fixture that week: no game");
    const f = LG.fitLoanWeek(w, { gf: 1, ga: 2 });
    ok(f.goals === 1 && f.assists === 0 && f.gc === 2 && f.cs === false, "goals and assists within his side's; a keeper concedes what his side did");
    ok(LG.fitLoanWeek(w, null) === w, "a club with no known fixtures: his week as simulated");
    let p = { id: 1 };
    p = LG.recordLoanGame(p, { id: "9", name: "A" }, w, null, { season: 3, week: 4 });
    p = LG.recordLoanGame(p, { id: "9", name: "A" }, w, null, { season: 3, week: 4 });
    ok(p.loanLog.length === 1 && p.loanLog[0].on === "League opponent", "one entry a week; an unknown opponent still reads sensibly");
    p = LG.recordLoanGame(p, { id: "9", name: "A" }, w, null, { season: 5, week: 1 });
    ok(p.loanLog.length === 1 && p.loanLog[0].season === 5, "old seasons are dropped");
  }

  console.log(fails ? `\n${fails} FAILED` : "\nall round 25 (kits, loan log) checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
