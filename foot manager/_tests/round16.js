// Round 16 (issues_additions.txt):
//  • Golden Ball: other leagues' players come from the match-by-match world
//    sim plus their cup and European games
//  • Position levels move with the player's overall; weak foot = green at wf/5
//  • Contracts mails show player cards; summer-tournament mails a section each
//  • Unmanaged summer tournaments are fully played (groups, knockout scores, awards)
//  • Academy kids grow their attributes, play a real position, have a country
//  • Pre-match venue capacity; ground colours use the team colour picker
//  • Club World Cup: never chosen — the club qualifies (a mail two weeks before
//    the season ends) and plays; the national-team invitation comes two weeks
//    before its final
//   node _tests/round16.js
const fs = require("fs");
const path = require("path");
const Module = require("module");
const h = require("./h");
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

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

(async () => {
  const gs = h.req("src/utils/gameState.js");
  const G = gs.gameActions;
  const R = (s, a) => gs.gameReducer(s, a);
  const TM = h.req("src/utils/tournamentMode.js");
  const TO = h.req("src/utils/tournaments.js");
  const TF = h.req("src/utils/tournamentFlow.js");
  const WF = h.req("src/utils/weekFlow.js");
  const WS = h.req("src/utils/worldSim.js");
  const WP = h.req("src/utils/worldPlayers.js");
  const AW = h.req("src/utils/awards.js");
  const F = h.req("src/utils/formations.js");
  const AC = h.req("src/utils/academy.js");
  const CS = h.req("src/utils/careerStats.js");
  const SM = h.req("src/components/match/stadiumModel.js");
  const A = TM.TOURNAMENT_ACTIONS;

  // ── Position levels, weak foot ────────────────────────────────────────────
  console.log("== position levels and weak foot");
  const pl = { overall: 84, naturalRating: 80, position: "FWD", originalPositions: "ST, CAM", positionRatings: { ST: 80, CAM: 74, LW: 72 } };
  ok(F.livePositionRating(pl, "ST") === 84 && F.livePositionRating(pl, "CAM") === 78, `levels follow the overall (ST ${F.livePositionRating(pl, "ST")}, CAM ${F.livePositionRating(pl, "CAM")})`);
  ok(F.livePositionRating(pl, "RW") === F.livePositionRating(pl, "LW") || F.livePositionRating(pl, "RW") === null, "side variants read the stored rating");
  const ps = src("src/screens/PlayerScreen.js");
  ok(/livePositionRating\(player, pos\)/.test(ps) && /player-primary-level/.test(ps), "the player screen (pitch, chips) shows the live levels");
  ok(/opacity: strong \? 1 : wf \/ 5/.test(ps) && /player-foot-/.test(ps), "weak foot: green, opacity by its stars (3★ → 60%)");

  // ── Mails with cards ──────────────────────────────────────────────────────
  console.log("== mail cards");
  const md = src("src/components/MailDetail.js");
  ok(/"contracts", "tournamentInvite"/.test(md) && /function ContractsReport/.test(md) && /mail-contract-\$\{v\.id\}/.test(md), "renewal mails show player cards");
  ok(/function TournamentInvite/.test(md) && /mail-tourn-\$\{k\}/.test(md), "summer-tournament mails show a section per tournament");
  ok(/textFirst \|\| short/.test(src("src/screens/MailboxScreen.js")), "… leading with a short summary (the full text under Details)");

  // ── Academy ───────────────────────────────────────────────────────────────
  console.log("== academy");
  const kids = AC.generateAcademyPlayers(16, 3, { nationality: "France" });
  const roles = kids.map((k) => String(k.originalPositions || "").split(",")[0].trim());
  ok(roles.every((r) => r && !["DEF", "MID", "FWD"].includes(r)), `every kid plays a real position (${[...new Set(roles)].join(", ")})`);
  ok(kids.every((k) => k.positionRatings && Object.keys(k.positionRatings).length), "… with position levels (the mini pitch)");
  ok(kids.every((k) => k.nationality) && kids.filter((k) => k.nationality === "France").length >= 8, `… and a country (${kids.filter((k) => k.nationality === "France").length}/16 French)`);
  const k0 = kids.find((k) => k.position !== "GK");
  const grown = AC.growAcademyStats(k0, 4, () => 0.5);
  ok(AC.ACADEMY_STATS.every((st) => (grown.exactAttrs[st] ?? grown[st]) > (k0[st] ?? 0)), `growth raises the attributes, not just the overall (${AC.ACADEMY_STATS.map((st) => `${k0[st]}→${grown[st]}`).join(" ")})`);
  const old = { id: "y1", position: "MID", overall: 60, pace: 60, shooting: 55, passing: 70, defending: 50, dribbling: 66, physical: 58, academyGraduate: true };
  const fixed = AC.withAcademyIdentity(old, { nationality: "Spain" });
  ok(/^[A-Z]{2,3}/.test(fixed.originalPositions) && !/^MID/.test(fixed.originalPositions) && fixed.nationality === "Spain" && Object.keys(fixed.positionRatings || {}).length, `an old save's graduate is given a position (${fixed.originalPositions}) and a country`);
  ok(/withAcademyIdentity\(player/.test(src("src/utils/academyInsights.js")) && /seniorFromAcademy\(/.test(src("src/screens/AcademyScreen.js")), "promotion keeps the position and country (academyInsights.seniorFromAcademy)");

  // ── Venue capacity, ground colours ────────────────────────────────────────
  console.log("== venue capacity and ground colours");
  const caps = ["Wembley", "Lusail", "MetLife Stadium"].map(SM.venueCapacity);
  ok(caps.every((c) => c >= 40000 && c <= 80000) && SM.venueCapacity("Wembley") === caps[0], `neutral venues: ${caps.join(", ")}`);
  const mdScreen = src("src/screens/MatchDayScreen.js");
  ok(/\? venueCapacity\(match\.venue\)/.test(mdScreen) && /\? getStadiumCapacity\(state\.stadium\) \|\| 20000/.test(mdScreen) && /estimateCapacity\(homeTeam\)/.test(mdScreen), "pre-match capacity: the venue, the club's own stands, or the home side's ground");
  ok(/ColorPicker/.test(src("src/components/ground/StandEditor.js")), "ground colours use the same colour picker as the team / kit editor");

  // ── Honours from the awards history ───────────────────────────────────────
  console.log("== world player honours");
  const hist = [{ season: 3, awards: { goldenBall: [{ playerId: "9" }, { playerId: "7", teamId: 1 }, { playerId: "5" }] } }];
  const aw = CS.awardsFromHistory(hist, { id: 5 });
  ok(aw.length === 1 && aw[0].rank === 3 && aw[0].award === "goldenBall", "a world player's Golden Ball podium shows in his honours");
  ok(/clubState: state/.test(src("src/utils/tournamentMode.js")) && /state\.clubState \|\| state/.test(ps), "his club seasons still show while you manage at a tournament");

  // ── A world career: Golden Ball, unmanaged tournaments, the Club World Cup ─
  let base = await h.worldCareer("ENG1", "Arsenal");
  WS.setWorldPool(await h.q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL"));
  WP.setWorldContext(base);

  console.log("== golden ball");
  let s = base;
  for (let i = 0; i < 8; i++) s = h.playWeek(s).s;
  const awards = AW.computeSeasonAwards(s);
  const gb = awards.goldenBall || [];
  const userLeague = s.world?.userLeague;
  const other = gb.filter((e) => e.league && e.league !== (s.world?.meta?.[userLeague]?.name || s.leagueData?.leagueName));
  ok(gb.length >= 3 && gb.every((e) => e.value > 0), `Golden Ball race: ${gb.slice(0, 5).map((e) => `${e.name} (${e.teamName}) ${e.display}`).join(" | ")}`);
  ok(other.length > 0, `… other leagues' players are in it (${other.length} of the top ${gb.length})`);
  ok(/competitionMatches/.test(src("src/utils/awards.js")) && /simCompTotals/.test(src("src/utils/awards.js")), "… with their cup and European games added");

  console.log("== unmanaged tournaments");
  const ed = TO.simulateSkippedEditions({ ...base, tournamentHistory: [] }, 2027, null);
  const eds = ed.tournamentHistory || [];
  ok(eds.length === 3 && eds.every((e) => !e.managed && e.score && (e.ko || []).length >= 3), `2027: ${eds.map((e) => `${e.key} ${e.winner.name} ${e.score} ${e.runnerUp?.name}`).join(" · ")}`);
  ok(eds.every((e) => (e.ko || []).every((r) => r.ties.every((t) => Number.isFinite(t[2]) && Number.isFinite(t[3])))), "… every knockout tie has a score");
  ok(eds.every((e) => (e.topScorers || []).length && (e.awards || []).length), "… top scorers and awards");
  ok(ed.tournament === undefined, "… and no tournament mode is opened");
  ok(/history-ko-\$\{/.test(src("src/screens/tournament/TournamentHistoryScreen.js")), "the history screen shows the knockout scores");

  console.log("== club world cup: qualified");
  const L = WF.getSeasonLength(base);
  const myId = String(base.playerTeam);
  const champ = { ...base, currentSeason: 4, currentWeek: L - 2, mailbox: [], tournamentEntry: null, cwcQual: null, tournamentHistory: [] };
  champ.teams = champ.teams.map((t) => (String(t.id) === myId ? { ...t, trophies: [...(t.trophies || []), { name: "Champions League", season: 4 }] } : t));
  let q = TO.maybeSendInvite(champ);
  const qm = q.mailbox.find((m) => m.id === TO.cwcMailId(2029));
  ok(!!qm && !qm.requiresReply && !qm.choices, `qualified: "${qm?.subject}" (no choice to make)`);
  ok(!q.mailbox.some((m) => m.id === TO.inviteMailId(2029)), "… and no national-team invitation yet");
  ok(q.tournamentEntry?.key === "CWC" && q.tournamentEntry.auto && q.cwcQual?.mine, "… the club is entered");
  ok(qm?.summary && qm.data?.kind === "tournamentInvite" && qm.data.qualified, "… the mail has a short summary and the tournament card");
  ok(TO.maybeSendInvite({ ...q, currentWeek: L - 1 }).mailbox.length === q.mailbox.length, "sent once");
  // The place is fixed: losing the title bonus later doesn't drop the club
  const later = { ...q, teams: q.teams.map((t) => (String(t.id) === myId ? { ...t, trophies: [] } : t)) };
  ok(TO.qualifyClubs(later, "CWC", 2029).some((e) => e.mine), "the place, once won, is kept to the summer");
  ok(!TO.enterableTournaments(q, 2029).includes("CWC"), "the Club World Cup is never in the invitation's choices");

  // The season ends: straight into the squad step with the club
  const next = { ...later, currentSeason: 5, currentWeek: 1 };
  let c = TO.tournamentHooks(later, next, { type: "ADVANCE_SEASON" });
  const T = c.tournament;
  const own = T?.entrants.find((e) => e.mine);
  ok(T?.key === "CWC" && T.auto && T.phase === "squad" && own && T.userId === own.id, `the Club World Cup starts with ${own?.name} (${T?.phase})`);
  ok(!(c.tournamentHistory || []).some((x) => x.year === 2029), "… the summer's national tournaments wait for the manager's answer");
  ok(WF.getContinueAction(c).label === "Start Tournament", `Continue: ${WF.getContinueAction(c).label} (round 20: the whole squad travels)`);
  ok(R(c, { type: A.UNPICK }).tournament.phase === "squad" && R(c, { type: A.PICK, payload: { id: T.entrants.find((e) => !e.mine).id } }).tournament.userId === own.id, "no other club can be picked");
  ok(c.mailbox.some((m) => m.id === `mail_tourn_${T.id}_start` && /squad travels/.test(m.subject)), "a mail says the whole squad travels");

  // The Club World Cup: the club's whole squad, whatever is sent (round 20)
  const clubSize = c.teams.find((t) => t.id === c.playerTeam).players.filter((p) => !p.loanedOut).length;
  c = R(c, { type: A.START, payload: { squad: [], rows: await TF.loadOpponentRows(c) } });
  ok(c.tournament.phase === "play", "started, the groups begin");
  const mineT = c.tournament.teams.find((t) => t.id === c.tournament.userId);
  ok(mineT && mineT.players.length === clubSize && clubSize > 22, `the whole club squad travels (${mineT?.players.length} of ${clubSize})`);
  for (let i = 0; i < 3 && c.tournament.round <= 3; i++) c = R(c, { type: A.SIM, payload: { force: true } });
  ok(c.tournament.round === 4, `after the group stage (round ${c.tournament.round})`);
  const inv = c.mailbox.find((m) => m.id === TO.inviteMailId(2029));
  ok(inv && inv.requiresReply && inv.data.after, `two weeks before the final: "${inv?.subject}"`);
  ok(inv && !inv.choices.some((c2) => c2.effect?.tournament === "CWC") && inv.choices.length === 3, `… national tournaments only (${inv?.choices.slice(1).map((x) => x.label.replace("Manage at the ", "")).join(", ")})`);
  ok(/Club World Cup ends in two weeks|ends in two weeks/.test(inv?.summary || ""), `… "${inv?.summary}"`);

  // Answer yes: the chosen tournament follows the Club World Cup
  const pickKey = inv.choices[1].effect.tournament;
  let y = R(c, { type: G.ANSWER_MAIL, payload: { id: inv.id, answer: inv.choices[1].label } });
  ok(y.tournamentEntry.key === "CWC" && y.tournamentEntry.next === pickKey, `answered: ${pickKey} after the Club World Cup`);
  y = R(y, { type: A.SIM, payload: { all: true, force: true } });
  ok(y.tournament.phase === "done", `Club World Cup over (${y.tournament.result?.winner?.name})`);
  y = R(y, { type: A.CLOSE });
  const hy = y.tournamentHistory || [];
  ok(hy.some((x) => x.key === "CWC" && x.year === 2029 && x.managed), "the Club World Cup is recorded as ours");
  ok(y.tournament?.key === pickKey && y.tournament.phase === "pick", `then the ${y.tournament?.name}: pick a nation`);
  ok(hy.filter((x) => x.year === 2029 && x.key !== "CWC" && x.key !== pickKey).length === TO.tournamentsForYear(2029).length - 2, "… the other one is played out");
  ok(!hy.some((x) => x.key === pickKey && x.year === 2029), "… the chosen one isn't");

  // No answer: back to the club, the national tournaments played out
  let n = R(c, { type: A.CLOSE });
  ok(!n.tournament && TO.tournamentsForYear(2029).every((k) => (n.tournamentHistory || []).some((x) => x.key === k && x.year === 2029)), "no answer: back to the club, every 2029 tournament decided");
  ok(n.mailbox.find((m) => m.id === inv.id)?.answered === "(lapsed)", "… the invitation lapses (it doesn't block the club's week)");

  console.log("== club world cup: not qualified");
  const notQ = { ...base, currentSeason: 4, currentWeek: L - 2, mailbox: [], tournamentEntry: null, cwcQual: { year: 2029, key: "CWC", mine: false, clubId: myId } };
  const nq = TO.maybeSendInvite(notQ);
  const ninv = nq.mailbox.find((m) => m.id === TO.inviteMailId(2029));
  ok(!nq.mailbox.some((m) => m.id === TO.cwcMailId(2029)) && ninv && !ninv.choices.some((x) => x.effect?.tournament === "CWC"), "not qualified: the usual invitation (no Club World Cup in it)");
  ok(!TO.qualifyClubs(notQ, "CWC", 2029).some((e) => e.mine), "… and the club isn't in the field");
  ok(ninv?.summary && /season ends in two weeks/i.test(ninv.summary), `… with a summary: "${ninv?.summary}"`);

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
