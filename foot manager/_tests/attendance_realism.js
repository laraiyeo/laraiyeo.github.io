// Attendance realism: grounds aren't always full. Crowds follow the club's
// fan base (sized for its division), the opponent, the competition and round,
// what's at stake, the fans' mood and a little match-to-match variation; a
// big European night or a giant in town still sells out. A club the manager
// creates in League One starts with a small following and modest sponsor
// offers; a top Premier League club's sponsors stay large.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const W = h.req("src/utils/world.js");
const D = h.req("src/data/worldLeagues.js");
const CS = h.req("src/utils/customSquad.js");
const GB = h.req("src/utils/groundBuilder.js");
const FANS = h.req("src/utils/fans.js");
const SP = h.req("src/utils/sponsors.js");
const FR = h.req("src/utils/friendlies.js");

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const TEAM_COLS = "team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count";
const me = (s) => s.teams.find((t) => t.id === s.playerTeam);
const cap = (s) => Object.values(s.stadium?.stands || {}).reduce((a, x) => a + (x?.seats || 0), 0);
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const homeLeague = (s) => s.matches.filter((m) => !m.isFriendly && !m.isCup && m.homeTeam === s.playerTeam);
const gates = (s) => homeLeague(s).map((m) => FANS.computeAttendance(s, m));
const reasonsAddUp = (a) => Math.abs(a.reasons.reduce((x, r) => x + r.value, 0) - a.attendance) <= a.attendance * 0.03 + 50;
const withGuest = (s, team) => ({ ...s, teams: [...s.teams, { ...team, guest: true }] });
/** Best offer per slot as a weekly figure (home deals ≈ every other week). */
function sponsorWeekly(s) {
  const best = {};
  (s.sponsorOffers || []).forEach((o) => (best[o.slot] = Math.max(best[o.slot] || 0, o.pay === "home" ? o.amount / 2 : o.amount)));
  return Object.values(best).reduce((a, b) => a + b, 0);
}
const wageBill = (s) => me(s).players.reduce((a, p) => a + (p.wage || 0), 0);

(async () => {
  const all = await h.q(`SELECT ${TEAM_COLS} FROM teams`);

  console.log("== a club created in League One");
  const rows = W.resolveTierRows(D.TIER_BY_KEY.ENG3, all);
  const ids = rows.filter((r) => !r.generated).map((r) => r.team_id);
  const players = await h.q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`);
  const low = CS.lowestRatedTeam(rows, players);
  const squad = players.filter((p) => String(p.team_id) === String(low.team_id)).map((p) => gs.convertDbPlayerToGamePlayer(p));
  const fresh = { ...low, team_name: "Fresh FC", display_name: "Fresh FC", short_name: "FFC", isCustom: true, starting_budget: 2e6 };
  const created = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { league_id: "ENG3", league_name: "League One", league_level: 3, country: "England", destinations: W.tierDestinations("ENG3", [], rows.length) },
    selectedTeam: fresh,
    dbTeams: rows.map((r) => (String(r.team_id) === String(low.team_id) ? { ...r, ...fresh, generated: false } : r)),
    dbPlayers: players.filter((p) => String(p.team_id) !== String(low.team_id)),
    worldTeams: all,
    realNames: true,
    customTeamOverride: { teamId: low.team_id, team: fresh, players: squad },
  } });
  const cCap = cap(created);
  const weakest = Math.min(...created.teams.filter((t) => t.id !== created.playerTeam).map((t) => t.reputation));
  ok(created.fans.v === 2 && created.fans.base <= GB.fanBaseFor(weakest, 3) * 0.7, `fan base ${created.fans.base} — well under the weakest real club's ${GB.fanBaseFor(weakest, 3)}`);
  ok(created.fans.base < cCap, `fewer fans (${created.fans.base}) than seats (${cCap})`);
  ok(created.fans.followers < 50_000, `online followers ${created.fans.followers} (not 100k+)`);
  const cg = gates(created);
  const cFill = cg.map((a) => a.fill);
  ok(cg.every((a) => !a.soldOut && a.attendance < a.capacity), `no league sell-outs (fill ${Math.min(...cFill).toFixed(2)}–${Math.max(...cFill).toFixed(2)})`);
  ok(median(cFill) >= 0.3 && median(cFill) <= 0.7, `a new club half-fills its ground (median ${median(cFill).toFixed(2)})`);
  ok(new Set(cg.map((a) => a.attendance)).size > cg.length / 2, "crowds differ from match to match");
  const again = FANS.computeAttendance(created, homeLeague(created)[0]);
  ok(again.attendance === cg[0].attendance, "the same match gives the same crowd (deterministic)");
  ok(cg.every(reasonsAddUp), "reasons add up to the crowd");
  // Sponsors: a few thousand a week for the shirt, nothing like the wage bill
  const unitNew = SP.sponsorUnit(created);
  const shirt = (created.sponsorOffers || []).filter((o) => o.slot === "shirt");
  ok(unitNew < 12_000, `sponsor unit ${Math.round(unitNew)} a week`);
  ok(shirt.length > 0 && shirt.every((o) => o.amount <= 15_000), `shirt offers ${shirt.map((o) => o.amount).join("/")} a week`);
  ok(sponsorWeekly(created) < wageBill(created) * 0.5, `every space sold ≈ ${Math.round(sponsorWeekly(created))}/wk, under half the wage bill ${wageBill(created)}`);
  ok((created.sponsorOffers || []).every((o) => o.totalValue <= 3_000_000), `biggest total offer ${Math.max(...created.sponsorOffers.map((o) => o.totalValue))}`);

  console.log("== an established League One club");
  const l1 = await h.worldCareer("ENG3", "", true);
  const lg = gates(l1);
  const lFill = lg.map((a) => a.fill);
  ok(l1.fans.base > created.fans.base * 1.5 && l1.fans.base < 40_000, `fan base ${l1.fans.base} (division-sized, bigger than the new club's)`);
  ok(median(lFill) > median(cFill) && median(lFill) < 0.97, `median fill ${median(lFill).toFixed(2)} — healthy, not always full`);
  ok(lg.filter((a) => a.soldOut).length < lg.length / 2, `${lg.filter((a) => a.soldOut).length}/${lg.length} league games sold out at the start`);
  ok(SP.sponsorUnit(l1) > unitNew, `established club's unit ${Math.round(SP.sponsorUnit(l1))} > new club's ${Math.round(unitNew)}`);

  console.log("== Premier League");
  const pl = await h.worldCareer("ENG1", "Brentford", true);
  const pg = gates(pl);
  ok(median(pg.map((a) => a.fill)) >= 0.85, `mid Premier League club near full (median ${median(pg.map((a) => a.fill)).toFixed(2)})`);
  const ars = await h.worldCareer("ENG1", "Arsenal", true);
  const ag = gates(ars);
  ok(ag.filter((a) => a.soldOut).length >= ag.length * 0.8, `Arsenal sell out ${ag.filter((a) => a.soldOut).length}/${ag.length} league games`);
  const barca = { ...me(ars), id: "guest_barca", name: "Barcelona", reputation: 92 };
  const ucl = { id: "euro1_md3", homeTeam: ars.playerTeam, awayTeam: barca.id, week: 14, season: 1, isCup: true, isEuro: true, euroKey: "UCL", competition: "UEFA Champions League", round: "League phase · Matchday 3" };
  const night = FANS.computeAttendance(withGuest(ars, barca), ucl);
  ok(night.soldOut && night.attendance === night.capacity && night.turnedAway > 5000, `Arsenal v Barcelona in the Champions League: ${night.attendance} of ${night.capacity}, ${night.turnedAway} turned away`);
  ok(night.reasons.some((r) => r.key === "cup" && /European night/.test(r.label) && r.value > 0), "a European night is named as a reason");
  ok(reasonsAddUp(night), "UCL reasons add up");
  const unitArs = SP.sponsorUnit(ars);
  const arsShirt = (ars.sponsorOffers || []).filter((o) => o.slot === "shirt");
  ok(unitArs > 150_000 && arsShirt.every((o) => o.amount >= 100_000), `top club's sponsor unit ${Math.round(unitArs)}, shirt ${arsShirt.map((o) => o.amount).join("/")}`);
  ok(unitArs > unitNew * 20, `top club out-earns the new League One club ${Math.round(unitArs / unitNew)}×`);

  console.log("== cups and friendlies");
  const l1side = { ...me(l1), id: "guest_l1" };
  const early = FANS.computeAttendance(withGuest(pl, l1side), { id: "cup1_r0_3", homeTeam: pl.playerTeam, awayTeam: l1side.id, week: 6, season: 1, isCup: true, competition: "FA Cup", round: "Round of 64" });
  ok(early.attendance < median(pg.map((a) => a.attendance)) * 0.9, `early cup round v a League One side: ${early.attendance} (league median ${median(pg.map((a) => a.attendance))})`);
  ok(early.reasons.some((r) => r.key === "cup" && r.value < 0), "early round named as a turn-off");
  const giant = { ...me(ars), id: "guest_ars" };
  const giantKill = FANS.computeAttendance(withGuest(l1, giant), { id: "cup1_r1_2", homeTeam: l1.playerTeam, awayTeam: giant.id, week: 10, season: 1, isCup: true, competition: "FA Cup", round: "Round of 32" });
  ok(giantKill.fill >= 0.99, `${me(l1).name} v Arsenal in the cup: ${giantKill.attendance} of ${giantKill.capacity}`);
  const semi = FANS.computeAttendance(withGuest(l1, l1side), { id: "cup1_r4_0", homeTeam: l1.playerTeam, awayTeam: l1side.id, week: 30, season: 1, isCup: true, competition: "FA Cup", round: "Semi-finals" });
  const r1 = FANS.computeAttendance(withGuest(l1, l1side), { id: "cup1_r0_0", homeTeam: l1.playerTeam, awayTeam: l1side.id, week: 5, season: 1, isCup: true, competition: "FA Cup", round: "First Round" });
  ok(semi.demandFans > r1.demandFans * 1.2 && semi.fill >= 0.99 && r1.fill < 0.95, `semi-final demand ${semi.demandFans} (${semi.attendance} in) ≫ first round ${r1.demandFans} (${r1.attendance} in)`);
  const opp = pl.teams.find((t) => t.id !== pl.playerTeam);
  const fm = { id: "fr_test_1", homeTeam: pl.playerTeam, awayTeam: opp.id, week: 2, season: 1, isFriendly: true };
  const fg = FR.friendlyGate(pl, fm);
  ok(fg.attendance > 0 && fg.attendance < median(pg.map((a) => a.attendance)) * 0.7, `friendly crowd ${fg.attendance} — well under a league gate`);

  console.log("== what's at stake");
  const n = pl.league.length;
  const rigged = (myPos, played) => {
    const table = pl.league.map((e, i) => ({ ...e, played, points: (n - i) * 2 + 20 }));
    const mine = table.findIndex((e) => e.teamId === pl.playerTeam);
    const [row] = table.splice(mine, 1);
    table.splice(myPos - 1, 0, row);
    return { ...pl, league: table.map((e, i) => ({ ...e, points: (n - i) * 3 + 10 })) };
  };
  const lateMatch = { ...homeLeague(pl)[0], week: 34 };
  const race = FANS.attendanceContext(rigged(1, 33), lateMatch).factors.find((f) => f.key === "stakes");
  const dead = FANS.attendanceContext(rigged(Math.round(n / 2), 33), lateMatch).factors.find((f) => f.key === "stakes");
  const fight = FANS.attendanceContext(rigged(n - 1, 33), lateMatch).factors.find((f) => f.key === "stakes");
  const earlyS = FANS.attendanceContext(rigged(1, 5), lateMatch).factors.find((f) => f.key === "stakes");
  ok(race.f > 0.08, `title run-in: +${race.f.toFixed(2)} (${race.label})`);
  ok(fight.f > 0, `relegation fight: +${fight.f.toFixed(2)} (${fight.label})`);
  ok(dead.f < 0, `mid-table, nothing to play for: ${dead.f.toFixed(2)} (${dead.label})`);
  ok(earlyS.f === 0, "nothing at stake yet in week 5");

  console.log("== mood and loyalty");
  const glum = { ...created, fans: { ...created.fans, segments: Object.fromEntries(Object.keys(created.fans.segments).map((k) => [k, { mood: 0 }])) } };
  const glumGate = FANS.computeAttendance(glum, homeLeague(created)[0]);
  ok(glumGate.attendance < cg[0].attendance && glumGate.attendance > cg[0].attendance * 0.5, `furious fans still come with season tickets: ${glumGate.attendance} vs ${cg[0].attendance}`);
  ok(glumGate.reasons.some((r) => r.key === "loyal" && r.value > 0) && reasonsAddUp(glumGate), "season-ticket holders named; reasons add up");

  console.log("== old saves");
  const oldFans = { ...l1.fans, v: 1, base: 56_000, followers: 200_000 };
  // (any action that changes the state runs the club hooks)
  const touch = (s) => gs.gameReducer(s, { type: gs.gameActions.SET_TICKETING, payload: { promo: "none" } });
  const migrated = touch({ ...l1, fans: oldFans });
  ok(migrated.fans.v === 2 && migrated.fans.base === Math.round(56_000 * GB.fanLevelMult(3)) && migrated.fans.followers === Math.round(200_000 * GB.fanLevelMult(3)), `League One save: fans ${oldFans.base} → ${migrated.fans.base}, followers ${oldFans.followers} → ${migrated.fans.followers}`);
  const stable = touch(migrated);
  ok(stable.fans.base === migrated.fans.base, "migrated once only");
  const plOld = touch({ ...ars, fans: { ...ars.fans, v: 1 } });
  ok(plOld.fans.base === ars.fans.base, "top-flight saves keep their fan base");

  console.log(fails ? `\n${fails} FAILED` : "\nall attendance realism checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
