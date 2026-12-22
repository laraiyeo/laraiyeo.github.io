// Summer tournaments (utils/tournaments.js, tournamentMode.js, tournamentFlow.js):
// the calendar, the invitation mail (one tournament per summer, declining),
// the country pick, the 22 from the nation's pool (generated filler for small
// nations), the draw (replayable shape), groups → knockout → a winner through
// the reducer with the manager's matches on the live engine, honours and the
// roll of honour, no Transfers tab, the club season starting normally after,
// Club World Cup and continental formats, old saves.
//   node _tests/tournaments.js
const Module = require("module");
const h = require("./h.js");
const SQL = h.req("src/utils/tournamentSql.js");
const dbStub = {
  getAllTeams: () => h.q(`SELECT * FROM teams ORDER BY avg_overall DESC`),
  getPlayersForTeams: (ids) => (ids.length ? h.q(`SELECT * FROM players WHERE team_id IN (${ids.map(Number).join(",")}) ORDER BY overall DESC`) : []),
  getPlayersByNationalities: (n, k) => {
    const sql = SQL.nationalityPlayersSql(n, k);
    return sql ? h.q(sql) : [];
  },
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (/(^|[\\/])database$/.test(request)) return dbStub;
  if (/^expo-/.test(request)) return {};
  return origLoad.call(this, request, ...rest);
};

const gs = h.req("src/utils/gameState.js");
const WF = h.req("src/utils/weekFlow.js");
const TM = h.req("src/utils/tournamentMode.js");
const TO = h.req("src/utils/tournaments.js");
const TF = h.req("src/utils/tournamentFlow.js");
const TD = h.req("src/data/tournamentData.js");
const E = h.req("src/engine/liveMatchEngine.js");
const CS = h.req("src/utils/careerStats.js");
const A = TM.TOURNAMENT_ACTIONS;
const G = gs.gameActions;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const R = (s, action) => gs.gameReducer(s, action);

/** Play the season to its end; `onInvite(state, mail)` answers the tournament invitation. */
function playSeason(s, onInvite) {
  let invite = null;
  for (let i = 0; i < 80; i++) {
    const a = WF.getContinueAction(s);
    if (a.type === "sacked") throw new Error(`sacked in week ${s.currentWeek}`);
    // The invitation, as soon as it is in the mailbox (h.playWeek would answer
    // it with the first choice when a club event comes up the same week)
    const m = !invite && (s.mailbox || []).find((x) => x?.data?.kind === "tournamentInvite" && !x.answered && x.requiresReply);
    if (m) {
      invite = { mail: m, week: s.currentWeek };
      s = onInvite(s, m);
      continue;
    }
    const r = h.playWeek(s);
    // (the board's patience isn't under test: a bad run mustn't end the career mid-test)
    s = { ...r.s, managerTrust: Math.max(r.s.managerTrust ?? 65, 75) };
    if (r.ended) break;
  }
  return { s, invite };
}

/** Play the manager's tournament match on the live engine, through the scoped dispatch. */
function playUserMatch(s, matchId, seed) {
  const view = TM.tournamentView(s);
  const m = view.matches.find((x) => x.id === matchId);
  const live = E.createLiveMatch({ match: m, homeTeam: view.teams.find((t) => t.id === m.homeTeam), awayTeam: view.teams.find((t) => t.id === m.awayTeam), playerTeamId: view.playerTeam, seed });
  E.simulateToEnd(live);
  let out = s;
  TM.scopeDispatch((act) => {
    out = R(out, act);
  })({ type: G.FINALIZE_MATCHDAY, payload: E.buildMatchResult(live) });
  return out;
}

/** Continue through a whole tournament the way the dock does. */
function playTournament(s) {
  const log = { userMatches: 0, sims: 0, rounds: new Set(), koStartedWith: null, actions: [] };
  for (let guard = 0; guard < 60 && s.tournament; guard++) {
    const a = WF.getContinueAction(s);
    log.actions.push(a.type + ":" + a.label);
    if (s.tournament.round >= 4 && log.koStartedWith == null) log.koStartedWith = s.tournament.matches.filter((m) => m.stage === "ko" && m.ko === 0).length;
    log.rounds.add(s.tournament.round);
    if (a.type === "mail") {
      const m = s.mailbox.find((x) => x.id === a.mailId);
      s = R(s, { type: G.ANSWER_MAIL, payload: { id: a.mailId, answer: m?.choices?.[0]?.label || "OK" } });
      continue;
    }
    if (a.type === "match") {
      ok(a.tournament === true, `continue: a tournament match day is flagged (${a.sub})`);
      s = playUserMatch(s, a.matchId, guard * 31 + 7);
      log.userMatches++;
      continue;
    }
    if (a.type === "tournament") {
      if (a.label === "Back to Club") return { s, log, done: a };
      if (!a.dispatch) return { s, log, stuck: a };
      s = R(s, a.dispatch);
      log.sims++;
      continue;
    }
    return { s, log, stuck: a };
  }
  return { s, log };
}

(async () => {
  const t0 = Date.now();

  // ── 1. Calendar & names ──────────────────────────────────────────────────
  {
    const y = (k) => [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033].filter((yr) => TD.TOURNAMENTS[k].years(yr));
    ok(JSON.stringify(y("WC")) === "[2026,2030]", `World Cup every four years from 2026 (${y("WC")})`);
    ok(JSON.stringify(y("EURO")) === "[2028,2032]" && JSON.stringify(y("COPA")) === "[2028,2032]", "EURO and Copa América in 2028 and 2032");
    ok(JSON.stringify(y("CWC")) === "[2029,2033]", `Club World Cup 2029, 2033 (${y("CWC")})`);
    ok(y("AFCON").includes(2027) && y("GOLD").includes(2027) && y("ASIAN").includes(2027), "AFCON, Gold Cup and Asian Cup in 2027");
    ok(TO.summerYear(1) === 2026 && TO.summerYear(2) === 2027, "season 1 ends in summer 2026");
    ok(TO.tournamentName("WC", 2026, true) === "FIFA World Cup 2026" && TO.tournamentName("WC", 2026, false) === "World Championship 2026", "licensed / unlicensed names");
    ok(!/FIFA|UEFA|AFC|CONCACAF|Copa/.test(TD.TOURNAMENT_ORDER.map((k) => TO.tournamentName(k, 2030, false)).join("|")), "unlicensed names carry no federation brands");
    for (const k of TD.TOURNAMENT_ORDER) {
      const def = TD.TOURNAMENTS[k];
      if (def.kind === "clubs") continue;
      const f = TO.qualifyNations(k, 2030);
      ok(f.length === def.field && new Set(f.map((e) => e.id)).size === def.field, `${k}: ${def.field} distinct nations qualify`);
    }
    const wc = TO.qualifyNations("WC", 2026);
    ok(["United States", "Mexico", "Canada"].every((n) => wc.some((e) => e.name === n && e.host)), "2026 hosts qualify as hosts");
  }

  // ── 2. A world career: the invitation two weeks before the end ──────────
  let base = await h.worldCareer("ENG1", "Arsenal");
  const L = WF.getSeasonLength(base);
  let entered = null;
  let declined = null;
  let inviteSeen = null;
  const r1 = playSeason(base, (s, m) => {
    inviteSeen = { mail: m, week: s.currentWeek };
    // Branch: one career declines (the automated answer), one enters
    declined = R(s, { type: G.ANSWER_MAIL, payload: { id: m.id, answer: m.choices[0].label } });
    entered = R(s, { type: G.ANSWER_MAIL, payload: { id: m.id, answer: m.choices[1].label } });
    return declined;
  });
  ok(!!inviteSeen, "the tournament invitation arrives");
  ok(inviteSeen && inviteSeen.week >= L - 2 && inviteSeen.week < L, `… about two weeks before the end (week ${inviteSeen?.week} of ${L})`);
  ok(inviteSeen?.mail.requiresReply === true, "… and must be answered");
  ok(/Stay/.test(inviteSeen?.mail.choices[0].label) && inviteSeen?.mail.choices.length === 2, `… choices: ${inviteSeen?.mail.choices.map((c) => c.label).join(" / ")}`);
  ok(entered.tournamentEntry?.key === "WC" && entered.tournamentEntry.year === 2026, "answering 'Manage at…' enters the World Cup");
  ok(declined.tournamentEntry?.key === null && declined.tournamentEntry.year === 2026, "answering 'Stay' declines it");
  const again = TO.maybeSendInvite({ ...entered, currentWeek: L - 1 });
  ok(again.mailbox.filter((m) => m.data?.kind === "tournamentInvite").length === 1, "the invitation is sent once");

  // One tournament per summer (2027: AFCON, Asian Cup, Gold Cup)
  {
    const s27 = TO.maybeSendInvite({ ...base, currentSeason: 2, currentWeek: L - 2, mailbox: [], tournamentEntry: null });
    const inv = s27.mailbox.find((m) => m.id === TO.inviteMailId(2027));
    ok(inv && inv.choices.length === 4, `2027: three tournaments offered (${inv?.choices.slice(1).map((c) => c.label.replace("Manage at the ", "")).join(", ")})`);
    ok(/only manage at one/.test(inv?.body || ""), "… the mail says only one can be entered");
    let s = R(s27, { type: G.ANSWER_MAIL, payload: { id: inv.id, answer: inv.choices[2].label } });
    ok(s.tournamentEntry?.key === inv.choices[2].effect.tournament, `… the answer enters exactly one (${s.tournamentEntry?.key})`);
    s = R(s, { type: G.ANSWER_MAIL, payload: { id: inv.id, answer: inv.choices[3].label } });
    ok(s.tournamentEntry?.key === inv.choices[2].effect.tournament, "… and a second answer can't add another");
    // A Club World Cup is never offered: the club is in it (a mail, no choice) or the usual invitation comes
    const s29 = TO.maybeSendInvite({ ...base, currentSeason: 4, currentWeek: L - 2, mailbox: [], tournamentEntry: null });
    const inv29 = s29.mailbox.find((m) => m.id === TO.inviteMailId(2029));
    const q29 = s29.mailbox.find((m) => m.id === TO.cwcMailId(2029));
    ok(s29.cwcQual?.year === 2029 && s29.cwcQual.key === "CWC", `2029 (world career): the club's Club World Cup place is decided (in: ${s29.cwcQual?.mine})`);
    ok(q29 ? s29.tournamentEntry?.auto && !inv29 : inv29 && !inv29.choices.some((c) => c.effect?.tournament === "CWC"), "… and it is never a choice in the invitation");
  }

  // ── 3. Declined: next season starts as usual, the World Cup is decided without us
  let dec = playSeason(declined, (s, m) => s).s;
  dec = await h.nextSeason(dec);
  ok(!dec.tournament, "declined: no tournament mode after the season");
  const wc26 = (dec.tournamentHistory || []).find((x) => x.key === "WC" && x.year === 2026);
  ok(!!wc26 && !wc26.managed && wc26.winner?.name, `declined: the 2026 World Cup was still played (winner ${wc26?.winner?.name})`);
  ok(WF.getContinueAction(dec).type !== "tournament", `declined: Continue is the club's (${WF.getContinueAction(dec).label})`);

  // ── 4. Entered: tournament mode after the season
  let s = playSeason(entered, (x) => x).s;
  const clubSeasonEnd = s;
  s = await h.nextSeason(s);
  ok(s.currentSeason === 2 && s.tournament?.key === "WC" && s.tournament.phase === "pick", `entered: season 2 opens in tournament mode (${s.tournament?.name}, ${s.tournament?.phase})`);
  ok(s.tournament.entrants.length === 48, "48 nations to pick from");
  ok(TM.tournamentActive(s), "tournamentActive → the tab bar hides Transfers");
  let act = WF.getContinueAction(s);
  ok(act.type === "tournament" && act.label === "Pick Nation" && act.navigate === "Home", `Continue: ${act.label}`);
  ok(s.mailbox.some((m) => m.id === `mail_tourn_${s.tournament.id}_start`), "a mail says the tournament is about to begin");
  ok(!(s.tournamentHistory || []).some((x) => x.key === "WC" && x.year === 2026), "the entered edition isn't pre-simulated");

  // Picking a nation
  ok(R(s, { type: A.PICK, payload: { id: "nat_XXX" } }) === s, "picking a nation that didn't qualify does nothing");
  const eng = s.tournament.entrants.find((e) => e.name === "England");
  s = R(s, { type: A.PICK, payload: { id: eng.id } });
  ok(s.tournament.phase === "squad" && s.tournament.userId === eng.id, "PICK England → the squad step");
  ok(WF.getContinueAction(s).label === "Pick Squad", "Continue: Pick Squad");
  s = R(s, { type: A.UNPICK });
  ok(s.tournament.phase === "pick", "UNPICK → back to the map");
  s = R(s, { type: A.PICK, payload: { id: eng.id } });

  // The pool
  const pool = await TF.loadSquadPool(s);
  const arsenal = s.teams.find((t) => t.id === s.playerTeam);
  const myEnglish = arsenal.players.filter((p) => p.nationality === "England");
  ok(pool.length > 100, `England's pool: ${pool.length} players`);
  ok(pool.filter((p) => p.mine).length === myEnglish.length && myEnglish.length > 0, `… with the ${myEnglish.length} English players of my club ("My club" filter)`);
  ok(pool.every((p) => p.nationality === "England"), "… all English");
  const squad = TF.autoPick(pool);
  const posCount = (list) => ["GK", "DEF", "MID", "FWD"].map((p) => list.filter((x) => x.position === p).length).join("/");
  ok(squad.length === 22 && posCount(squad) === "3/7/7/5", `auto-pick: 22 (${posCount(squad)})`);
  ok(R(s, { type: A.START, payload: { squad: squad.slice(0, 21), rows: [] } }) === s, "fewer than 22 can't start the tournament");
  const rows = await TF.loadOpponentRows(s);
  s = R(s, { type: A.START, payload: { squad, rows } });
  const T = s.tournament;
  ok(T.phase === "play" && T.round === 1, "START → the draw, round 1");
  ok(T.teams.length === 48 && T.teams.every((t) => t.players.length === 22), "48 squads of 22");
  ok(T.teams.find((t) => t.id === eng.id).players.map((p) => String(p.id)).sort().join() === squad.map((p) => p.id).sort().join(), "my 22 are the ones I picked");

  // The draw: replayable shape
  const d = T.draw;
  ok(Array.isArray(d.pots) && d.pots.length === 4 && d.pots.every((p) => p.length === 12), "draw.pots: 4 pots of 12");
  ok(d.groups.length === 12 && d.groups.every((g) => g.length === 4), "draw.groups: 12 groups of 4");
  ok(d.order.length === 48 && new Set(d.order.map((o) => o.team)).size === 48 && d.order.every((o) => o.pot >= 1 && /^[A-L]$/.test(o.group) && o.slot >= 1), "draw.order: every team once ({ pot, team, group, slot })");
  ok(d.order.every((o) => d.groups["ABCDEFGHIJKL".indexOf(o.group)].includes(o.team) && d.pots[o.pot - 1].includes(o.team)), "draw.order replays into draw.groups");
  ok(T.hosts.every((hn) => d.pots[0].includes(TD.nationId(hn))), "hosts are in pot 1");
  const confOf = (id) => T.entrants.find((e) => e.id === id).confed;
  const byConf = {};
  T.entrants.forEach((e) => (byConf[e.confed] = (byConf[e.confed] || 0) + 1));
  ok(d.groups.every((g) => Object.entries(byConf).every(([c, n]) => g.filter((id) => confOf(id) === c).length <= Math.ceil(n / 12))), `confederations kept apart (${d.rule})`);
  ok(T.matches.length === 72 && T.matches.every((m) => m.isTournament && m.venue && m.dateLabel && m.noShootout), "72 group matches (venue, date, no shootouts)");
  ok(s.mailbox.some((m) => m.id === `mail_tourn_${T.id}_draw`), "the draw mail");
  // The draw ceremony (utils/draws.js) replays exactly the stored draw
  const DR = h.req("src/utils/draws.js");
  const drawMail = s.mailbox.find((m) => m.id === `mail_tourn_${T.id}_draw`);
  ok(DR.isDrawInvite(drawMail) && /attend the draw/i.test(drawMail.body) && /Group [A-L]/.test(drawMail.draw.resultBody), "the draw mail invites the manager to the draw (results kept back)");
  const spec = DR.buildDrawSpec(s, DR.drawRefForMail(drawMail));
  const res = spec && DR.drawResult(spec);
  ok(spec && spec.kind === "groups" && spec.pots.length === 4 && spec.steps.length === 48, "ceremony spec: 4 pots, 48 balls");
  ok(res && res.groups.length === 12 && res.groups.every((g, i) => g.teams.join() === d.groups[i].map(String).join()), "the ceremony ends with exactly the drawn groups (same order)");
  ok(spec && spec.mine === String(eng.id) && spec.teams[String(eng.id)].flag, "the manager's nation is highlighted and shown with its flag");
  const seen = DR.resolveDrawMail(drawMail, "attended");
  ok(!DR.isDrawInvite(seen) && seen.body === drawMail.draw.resultBody, "attending reveals the groups in the mail");
  ok(DR.buildDrawSpec({ ...s, tournament: null }, DR.drawRefForMail(drawMail)) === null, "no replay once the tournament is over");
  ok(s.teams.find((t) => t.id === s.playerTeam).players.length === arsenal.players.length, "the club squad is untouched");

  // Tactics on the tournament side only
  const clubFormation = s.teams.find((t) => t.id === s.playerTeam).formation;
  let tac = s;
  TM.scopeDispatch((a2) => (tac = R(tac, a2)))({ type: G.UPDATE_FORMATION, payload: { teamId: eng.id, formation: "3-5-2" } });
  ok(tac.tournament.teams.find((t) => t.id === eng.id).formation === "3-5-2" && tac.teams.find((t) => t.id === s.playerTeam).formation === clubFormation, "a formation change goes to the nation, not the club");
  let blocked = s;
  TM.scopeDispatch((a2) => (blocked = R(blocked, a2)))({ type: "ADVANCE_WEEK" });
  ok(blocked === s, "club actions from tournament screens are dropped");
  ok(TM.tournamentView(s).playerTeam === eng.id && TM.tournamentView(s).matches === T.matches, "tournament view: my nation, the tournament's fixtures");

  // Groups → knockout → the final
  const played = playTournament(s);
  s = played.s;
  ok(!played.stuck, `the tournament runs to the end${played.stuck ? ` (stuck at ${JSON.stringify(played.stuck)})` : ""}`);
  ok(played.log.userMatches >= 3, `the manager played ${played.log.userMatches} matches on the live engine`);
  ok(played.log.koStartedWith === 16, `knockout: a Round of 32 (${played.log.koStartedWith} ties)`);
  const Tf = s.tournament;
  ok(Tf.phase === "done" && Tf.result?.winner?.name, `final whistle: ${Tf.result?.winner?.name} win (${Tf.result?.final?.score}); we: ${Tf.result?.userResult}`);
  ok(Tf.matches.filter((m) => m.stage === "ko").length === 31 && Tf.matches.every((m) => m.played), "31 knockout matches, everything played");
  ok(Tf.matches.filter((m) => m.stage === "ko" && m.homeScore === m.awayScore).every((m) => m.shootout), "level knockout matches went to penalties");
  ok(TO.bracketRounds(Tf).length === 5 && TO.bracketRounds(Tf).at(-1).ties[0].top.id, "bracket: R32 → final");
  ok((Tf.result.awards || []).length >= 3, `awards: ${(Tf.result.awards || []).map((a) => `${a.key} ${a.name}`).join(", ")}`);
  const boot = Tf.result.awards.find((a) => a.key === "goldenBoot");
  ok(!boot || boot.playerId === TO.topScorers(Tf, 1)[0].id, "the Golden Boot goes to the top scorer");
  const winners = Tf.teams.find((t) => t.id === Tf.result.winner.id).players;
  const hon = s.tournamentHonours?.[String(winners[0].id)] || [];
  ok(hon.some((x) => x.award === "t_WC_winner" && x.tid === Tf.id && x.seasonLabel === `Season ${Tf.season}`), "the winners' players have a World Cup winner honour");
  const merged = CS.honoursBySeason({ ...winners[0], awards: [...(winners[0].awards || []), ...hon] });
  ok(merged.some((g) => g.awards.some((a) => a.award === "t_WC_winner")), "… which the player screen's honours list shows");
  const hist = (s.tournamentHistory || []).find((x) => x.key === "WC" && x.year === 2026);
  ok(hist && hist.managed && hist.userTeam?.name === "England" && hist.userResult === Tf.result.userResult, `roll of honour: 2026 recorded (we: ${hist?.userResult})`);
  // Prize money for the club (utils/tournamentPrizes.js), paid once at the final whistle
  {
    const TP = h.req("src/utils/tournamentPrizes.js");
    const rows = (s.finances || []).filter((f) => f.tournament === "WC" && f.season === s.currentSeason);
    const bonus = rows.find((f) => /association's bonus for leading England/.test(f.description));
    ok(!!bonus && bonus.amount > 0, `the FA's bonus for leading England is paid to the club (${bonus && bonus.amount}, ${Tf.result.userResult})`);
    const mineCalled = Tf.teams.reduce((n, t) => n + t.players.filter((p) => arsenal.players.some((q) => String(q.id) === String(p.id))).length, 0);
    const ben = rows.find((f) => /club benefits/.test(f.description));
    ok(mineCalled ? ben && ben.amount > 0 : !ben, `club benefits for ${mineCalled} Arsenal players called up (${ben && ben.amount})`);
    ok(Tf.result.userResult !== "Winners" || rows.some((f) => /winners' bonus/.test(f.description)), "a winners' bonus when we won it");
    const total = rows.reduce((a, f) => a + f.amount, 0);
    ok(total > 0 && s.mailbox.some((m) => m.id === `mail_tourn_${Tf.id}_prizes` && m.body.includes("paid")), `a prize-money mail (${total})`);
    ok(Tf.paid === true, "paid once (the tournament remembers)");
    // Club World Cup with the manager's own club: the full prize money
    const fake = { name: "Club World Cup", kind: "clubs", userId: "cwc_me", entrants: [{ id: "cwc_me", clubId: String(s.playerTeam), name: "Arsenal" }],
      matches: [{ stage: "group", played: true, homeTeam: "cwc_me", awayTeam: "x", homeScore: 2, awayScore: 0 }, { stage: "group", played: true, homeTeam: "y", awayTeam: "cwc_me", homeScore: 1, awayScore: 1 }] };
    const P = TP.CLUB_TOURNAMENT_PRIZES;
    const won = TP.tournamentPrizeLines(s, fake, { cwc_me: 5 }, 4).reduce((a, l) => a + l.amount, 0);
    ok(won === P.entry + P.win + P.draw + P.stages[0] + P.stages[1] + P.stages[2] + P.stages[3] + P.winner, `Club World Cup winners with our club: ${won}`);
    const groups = TP.tournamentPrizeLines(s, fake, { cwc_me: 0 }, 4);
    ok(groups.reduce((a, l) => a + l.amount, 0) === P.entry + P.win + P.draw, "… out in the groups: entry and group results only");
    const other = TP.tournamentPrizeLines(s, { ...fake, entrants: [{ id: "cwc_me", clubId: "somebody", name: "Other FC" }] }, { cwc_me: 5 }, 4);
    ok(other.length && other.every((l) => /leading Other FC/.test(l.what)), "leading another club: the manager's bonus, not the club's prize money");
  }
  const roll = TO.rollOfHonour(s, "WC");
  ok(roll[0].year === 2026 && roll.some((x) => x.year === 2022 && x.winner.name === "Argentina" && x.real), "past winners: our 2026, then the real history (2022 Argentina)");
  act = WF.getContinueAction(s);
  ok(act.label === "Back to Club" && act.dispatch?.type === A.CLOSE, "Continue: Back to Club");
  s = R(s, act.dispatch);
  ok(!s.tournament && !TM.tournamentActive(s), "back at the club: tournament mode over (Transfers tab back)");
  ok(s.currentSeason === 2 && s.currentWeek === 1, "… season 2, week 1");
  act = WF.getContinueAction(s);
  ok(act.type === "match" || act.type === "advance", `… Continue: the club season (${act.label} — ${act.sub})`);
  ok((s.tournamentHonours?.[String(winners[0].id)] || []).length > 0 && s.tournamentHistory.length >= 1, "… honours and history are kept");
  const wk = h.playWeek(s);
  ok(wk.s.currentWeek === 2 && !wk.s.tournament, "… and the club season plays on");

  // ── 5. Old saves ──────────────────────────────────────────────────────────
  {
    const old = { ...clubSeasonEnd };
    delete old.tournament;
    delete old.tournamentEntry;
    delete old.tournamentHistory;
    delete old.tournamentHonours;
    const loaded = R(gs.initialGameState, { type: G.LOAD_GAME, payload: old });
    ok(loaded.playerTeam === old.playerTeam && !loaded.tournament, "old save (no tournament fields) loads");
    ok(WF.getContinueAction(loaded).type !== "tournament", "… and plays as before");
    const broken = R(gs.initialGameState, { type: G.LOAD_GAME, payload: { ...old, tournament: { key: "NOPE", entrants: [] } } });
    ok(!broken.tournament, "a broken tournament in a save is dropped");
    const halfT = { ...TO.createTournament(old, "WC", 2026), phase: "play", userId: "nat_ENG", teams: [] };
    const half = R(gs.initialGameState, { type: G.LOAD_GAME, payload: { ...old, tournament: halfT } });
    ok(half.tournament?.phase === "pick", "a tournament without its squads goes back to the picker");
    const rt = R(gs.initialGameState, { type: G.LOAD_GAME, payload: JSON.parse(JSON.stringify(Tf ? { ...clubSeasonEnd, tournament: Tf } : old)) });
    ok(rt.tournament?.phase === "done" && rt.tournament.result?.winner?.name === Tf.result.winner.name, "a saved tournament loads intact");
  }

  // ── 6. Skipping from the map: decided without us
  {
    let k = await h.nextSeason(playSeason(entered, (x) => x).s);
    k = R(k, { type: A.CLOSE });
    ok(!k.tournament && (k.tournamentHistory || []).some((x) => x.key === "WC" && x.year === 2026 && !x.managed), "skip at the map: the World Cup is decided without us");
  }

  // ── 7. A small nation: generated players fill the pool
  {
    const fx = { ...clubSeasonEnd, tournament: TO.createTournament(clubSeasonEnd, "ASIAN", 2027) };
    const counts = {};
    for (const e of fx.tournament.entrants) counts[e.id] = (await h.q(`SELECT COUNT(*) AS n FROM players WHERE nationality='${e.nation.replace(/'/g, "''")}'`))[0].n;
    const small = [...fx.tournament.entrants].sort((a, b) => counts[a.id] - counts[b.id])[0];
    const fs2 = R(fx, { type: A.PICK, payload: { id: small.id } });
    const p2 = await TF.loadSquadPool(fs2);
    const gen = p2.filter((p) => p.generated);
    ok(gen.length > 0, `${small.name} (${counts[small.id]} in the database): ${gen.length} generated players fill the pool`);
    ok(Object.entries(TF.POOL_MIN).every(([pos, n]) => p2.filter((p) => p.position === pos).length >= n) && p2.length >= 22, `… enough in every position (${posCount(p2)})`);
    ok(gen.every((p) => p.nationality === small.nation && p.name && p.overall > 30), "… named for the country");
    const sq = TF.autoPick(p2);
    const st = R(fs2, { type: A.START, payload: { squad: sq, rows: await TF.loadOpponentRows(fs2) } });
    ok(st.tournament.phase === "play" && st.tournament.teams.length === 24 && st.tournament.teams.every((t) => t.players.length === 22), "Asian Cup: 24 squads of 22 (filler where needed)");
    // Continental format: 6 groups, the best four thirds go through
    let x = R(st, { type: A.SIM, payload: { all: true, force: true } });
    const ko0 = x.tournament.matches.filter((m) => m.stage === "ko" && m.ko === 0);
    const tables = TO.groupTables(x.tournament);
    const thirds = new Set(TO.thirdPlaced(x.tournament, tables).slice(0, 4).map((r) => r.id));
    ok(ko0.length === 8 && ko0.filter((m) => thirds.has(m.homeTeam) || thirds.has(m.awayTeam)).length === 4, "Asian Cup: Round of 16 with the four best third-placed sides");
    ok(x.tournament.phase === "done", `simulated to a winner: ${x.tournament.result?.winner?.name}`);
  }

  // ── 8. Club World Cup (2025 format): 32 clubs, groups then knockout; my club keeps its tactics
  {
    const cs = { ...clubSeasonEnd, tournament: TO.createTournament(clubSeasonEnd, "CWC", 2029) };
    const C = cs.tournament;
    ok(C.entrants.length === 32 && C.kind === "clubs", "Club World Cup: 32 clubs");
    const perConf = {};
    C.entrants.forEach((e) => (perConf[e.confed] = (perConf[e.confed] || 0) + 1));
    ok(perConf.UEFA >= 12 && perConf.CONMEBOL >= 6 && perConf.OFC >= 1, `… by confederation ${JSON.stringify(perConf)}`);
    const perCountry = {};
    C.entrants.filter((e) => e.confed === "UEFA").forEach((e) => (perCountry[e.country] = (perCountry[e.country] || 0) + 1));
    ok(Object.values(perCountry).every((n) => n <= 2), "… at most two European clubs per country");
    let c = R(cs, { type: A.PICK, payload: { id: C.entrants.find((e) => e.clubId !== String(cs.playerTeam)).id } });
    const cp = await TF.loadSquadPool(c);
    ok(cp.length >= 22 && cp.every((p) => !p.mine), `another club's pool is its squad (${cp.length})`);
    c = R(c, { type: A.START, payload: { squad: TF.autoPick(cp), rows: await TF.loadOpponentRows(c) } });
    ok(c.tournament.groups.length === 8 && c.tournament.groups.every((g) => {
      const countries = g.map((id) => c.tournament.entrants.find((e) => e.id === id).country);
      return new Set(countries).size === countries.length;
    }), "8 groups of 4, no two clubs of one country together");
    c = R(c, { type: A.SIM, payload: { all: true, force: true } });
    ok(c.tournament.matches.filter((m) => m.stage === "ko" && m.ko === 0).length === 8 && c.tournament.phase === "done", `Round of 16 → winner (${c.tournament.result?.winner?.name})`);
    // Leaving early mid-tournament: the rest is simulated, the edition recorded as ours
    let lv = R(cs, { type: A.PICK, payload: { id: C.entrants[0].id } });
    lv = R(lv, { type: A.START, payload: { squad: TF.autoPick(await TF.loadSquadPool(lv)), rows: await TF.loadOpponentRows(lv) } });
    lv = R(lv, { type: A.CLOSE });
    const h29 = (lv.tournamentHistory || []).find((x) => x.key === "CWC" && x.year === 2029);
    ok(!lv.tournament && h29?.managed, "leaving early: the Club World Cup is finished without us watching and recorded");
    const rn = TO.rollOfHonour({ ...lv, realNames: false }, "CWC");
    ok(rn.some((x) => x.year === 2025 && x.real && x.winner.name !== "Chelsea"), "unlicensed past winners use fictional club names");
  }

  console.log(`\n${fails ? `${fails} FAILED` : "all passed"} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
