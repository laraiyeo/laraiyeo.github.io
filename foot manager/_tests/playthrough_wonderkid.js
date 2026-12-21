// Wonderkid playthrough: a created club in the Premier League with a created
// 18-year-old (60 OVR, 99 potential), played for three seasons by a scripted
// "best effort" manager through the real reducer — the club harness of
// playthrough_3seasons.js (invariants after every action, ledger, save/load,
// staff, sponsors, ground, academy, loans, scouting, friendlies, mail) plus:
//   • the squad built under the Custom Team rules (league budget, 75% prices,
//     15–22 players, world pool) — strong enough for Europe in season 1
//   • tactics: opponent-aware mentality, a saved custom preset, match-plan
//     conditions with several actions, the wonderkid given minutes
//   • training by the squad's condition (recovery weeks), his contract renewed
//   • signings from the rest of the world (their record kept), bids for him refused
//   • the summer tournaments (World Cup 2026 with England, then 2027's)
//   • season awards, honours, the manager career, head-to-head, objectives
//   • Ultimate Team: a club, packs and a My Player season
// Snapshots for the UI tour go to WK_DUMP (a directory) when set.
//   node _tests/playthrough_wonderkid.js            (Premier League, 3 seasons)
//   WK_LEAGUE=ENG3 WK_UNTIL=title node _tests/playthrough_wonderkid.js
//     League One, played on until the Premier League or a European trophy is
//     won (WK_MAX_SEASONS, default 15, is the safety cap)
const fs = require("fs");
const path = require("path");
const H = require("./playthrough_3seasons.js");
const h = require("./h");
const { req, q } = h;
const { out, anomaly, mine, dispatch, userAction, PROTECT, fmtM } = H;

const gs = req("src/utils/gameState.js");
const A = gs.gameActions;
const E = req("src/engine/liveMatchEngine.js");
const F = req("src/utils/formations.js");
const W = req("src/utils/world.js");
const D = req("src/data/worldLeagues.js");
const CS = req("src/utils/customSquad.js");
const CR = req("src/utils/crest.js");
const K = req("src/utils/kits.js");
const SC = req("src/utils/scouting.js");
const WS = req("src/utils/worldSim.js");
const WP = req("src/utils/worldPlayers.js");
const CSt = req("src/utils/careerStats.js");
const AW = req("src/utils/awards.js");
const ST = req("src/utils/standings.js");
const MP = req("src/utils/matchPlan.js");
const TM = req("src/utils/tournamentMode.js");
const TF = req("src/utils/tournamentFlow.js");
const DY = req("src/utils/dynamics.js");
const SS = req("src/utils/saveSystem.js");
const MC = (() => { try { return req("src/utils/managerCareer.js"); } catch { return null; } })();
const HH = (() => { try { return req("src/utils/headToHead.js"); } catch { return null; } })();
const OBJ = (() => { try { return req("src/utils/objectives.js"); } catch { return null; } })();
const PT = req("src/utils/playerTrophies.js");
const GR = req("src/utils/grading.js");
const GB = req("src/utils/groundBuilder.js");
const CON = req("src/utils/construction.js");
const CSY = req("src/utils/clubSystems.js");
const FIN = req("src/utils/finance.js");

const DUMP = process.env.WK_DUMP || "";
const START = process.env.WK_LEAGUE || "ENG1";
const UNTIL_TITLE = process.env.WK_UNTIL === "title";
const MAX_SEASONS = UNTIL_TITLE ? Number(process.env.WK_MAX_SEASONS || 15) : 3;
const WK_NAME = "Kai Wonder";
const sid = (x) => String(x);
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const report = { goal: null, journey: [], ground: [], grading: [], squad: null, wk: [], seasons: [], tournaments: [], worldSignings: [], fitTrace: [], bidsRefused: [], notes: [], awards: [], europe: [], ut: null, tactics: {}, training: {}, wkMatches: { starts: 0, subs: 0, forced: 0 } };
const note = (msg) => report.notes.push(msg);
let WK = null; // the wonderkid's id

// ─────────────────────────────────────────────────────────────────────────────
// The club: Custom Team rules (customSquad.js, SquadBuilder, LeagueSelect)
// ─────────────────────────────────────────────────────────────────────────────
async function makeCareer() {
  const all = await q(`SELECT ${H.TEAM_COLS} FROM teams`);
  const tier = D.TIER_BY_KEY[START];
  const rows = W.resolveTierRows(tier, all);
  const ids = rows.filter((r) => !r.generated).map((r) => r.team_id);
  const leaguePlayers = await q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`);
  const { budget, clubBudget, wageBudget } = CS.leagueBudget(rows, leaguePlayers);
  const replaced = CS.lowestRatedTeam(rows, leaguePlayers);

  // The wonderkid (PlayerCreator): 18, 60 OVR, 99 potential, a striker
  const spec = { name: WK_NAME, nationality: "England", age: 18, role: "ST", secondary: ["CAM", "LW"], overall: 60, potential: 99, foot: "Left", style: "pace", skillMoves: 4, weakFoot: 4 };
  const pricing = CS.specPricing(spec);
  const wk = CS.createCustomPlayer(spec, { id: `${CS.newCreateSalt()}_0` });
  WK = wk.id;

  // The world pool (the builder's "World" tab): every player with a club, 75% of value
  const pool = (await q(`SELECT * FROM players WHERE team_id IS NOT NULL AND overall >= ${START === "ENG1" ? 66 : 55}`))
    .filter((r) => String(r.team_id) !== String(replaced.team_id))
    .map((r) => ({ row: r, price: CS.squadPrice({ value: r.value_eur }), roles: String(r.original_positions || r.position || "").split(",").map((x) => x.trim()) }));
  const used = new Set();
  let left = budget - pricing.price;
  const take = (x) => {
    used.add(x.row.player_id);
    left -= x.price;
    return x;
  };
  // The builder's wage limit (customSquad.leagueBudget: the league's richest
  // club's bill): about two thirds of it for the XI, a quarter for the bench
  const topBill = wageBudget;
  const wageCap = { xi: (wageBudget * 0.65) / 11, bench: (wageBudget * 0.25) / 10 };
  let wageSlot = wageCap.xi;
  const best = (want, cap, ages = [20, 30]) =>
    pool
      .filter((x) => !used.has(x.row.player_id) && x.price <= cap && (x.row.wage_eur || 0) <= wageSlot && x.row.age >= ages[0] && x.row.age <= ages[1] && want(x))
      .sort((a, b) => b.row.overall - a.row.overall || a.price - b.price)[0];
  const has = (...r) => (x) => r.some((k) => x.roles.includes(k));
  // A 4-3-3 first XI (88% of what's left), then a bench of ten (wonderkid makes 22)
  const XI = [["GK"], ["CB"], ["CB"], ["LB", "LWB"], ["RB", "RWB"], ["CDM"], ["CM"], ["CM", "CAM"], ["ST"], ["LW", "LM"], ["RW", "RM"]];
  const starterPot = left * 0.88;
  let potLeft = starterPot;
  const picks = [];
  XI.forEach((roles, i) => {
    const cap = potLeft / (XI.length - i);
    const x = best(has(...roles), cap) || best(has(...roles), cap * 2) || best(has(...roles), Infinity, [18, 34]);
    if (!x) return;
    picks.push({ ...take(x), slot: roles[0] });
    potLeft -= x.price;
  });
  wageSlot = wageCap.bench;
  const BENCH = [["GK"], ["CB"], ["LB", "RB", "LWB", "RWB"], ["CB", "CDM"], ["CM", "CDM"], ["CM", "CAM"], ["LW", "RW", "LM", "RM"], ["ST", "CF"], ["CAM", "CM", "LM", "RM"], ["CB", "LB", "RB"]];
  BENCH.forEach((roles, i) => {
    const cap = Math.max(0, left) / (BENCH.length - i);
    const x = best(has(...roles), cap, [19, 31]);
    if (x) picks.push({ ...take(x), slot: `bench ${roles[0]}` });
  });
  const players = [...picks.map((x) => CS.marketPick(gs.convertDbPlayerToGamePlayer(x.row))), wk];
  const squad = CS.finalizeSquad(players, budget, clubBudget);
  if (squad.budgetLeft < 0) anomaly("custom", `squad over budget by ${fmtM(-squad.budgetLeft)}`, true);
  const check = CS.squadSummary(players, budget, wageBudget);
  if (!check.canConfirm) anomaly("custom", `the builder wouldn't confirm this squad: ${check.problems.join(", ")}`, true);
  if (players.length < CS.SQUAD_MIN || players.length > CS.SQUAD_MAX) anomaly("custom", `squad of ${players.length} (allowed ${CS.SQUAD_MIN}-${CS.SQUAD_MAX})`, true);
  const crest = CR.crestForClub({ presetId: CR.CREST_PRESETS[2]?.id, crest: null, filledFor: null }, { name: "Wonder Athletic", short: "WON" });
  const kits = K.normalizeKits(K.kitsFromCrest(crest, "Wonder Athletic"));
  const customTeam = {
    team_id: replaced.team_id, team_name: "Wonder Athletic", display_name: "Wonder Athletic", short_name: "WON", symbolic_name: "WON",
    team_color: kits.home.primary, team_away_color: kits.away.primary, team_logo_url: "", league_id: START, league_name: tier.name,
    avg_overall: CS.squadAverageOverall(squad.players), player_count: squad.players.length, isCustom: true, customIcon: null, customLogoUri: "", crest, kits, starting_budget: squad.startingBudget,
  };
  report.squad = {
    league: tier.name, topBill, wageCap: wageCap.xi, wages: squad.wages, budget, clubBudget, spent: squad.spent, left: squad.budgetLeft, startingBudget: squad.startingBudget, replaced: replaced.display_name || replaced.team_name,
    wkPrice: pricing.price, wkValue: pricing.value, wkWage: pricing.wage, wkPotential: pricing.potential,
    xi: picks.filter((x) => !String(x.slot).startsWith("bench")).map((x) => `${x.slot} ${x.row.short_name} ${x.row.overall} (${x.row.club_name || x.row.team_name || x.row.team_id}, ${fmtM(x.price)})`),
    bench: picks.filter((x) => String(x.slot).startsWith("bench")).map((x) => `${x.row.short_name} ${x.row.overall}`),
  };
  // LeagueSelect: the picks stay in their clubs' rows; INITIALIZE_GAME_WITH_DATA takes them off
  const others = leaguePlayers.filter((p) => String(p.team_id) !== String(replaced.team_id));
  return gs.gameReducer(gs.initialGameState, {
    type: A.INITIALIZE_GAME_WITH_DATA,
    payload: {
      selectedLeague: { league_id: START, league_name: tier.name, league_short_name: tier.short, league_level: tier.level || 1, country: "England", team_count: rows.length, destinations: W.tierDestinations(START, [], rows.length) },
      selectedTeam: customTeam,
      dbTeams: rows.map((r) => (String(r.team_id) === String(replaced.team_id) ? { ...r, ...customTeam, generated: false } : r)),
      dbPlayers: others,
      worldTeams: all,
      realNames: true,
      customTeamOverride: { teamId: replaced.team_id, team: customTeam, players: squad.players },
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// The manager
// ─────────────────────────────────────────────────────────────────────────────
const wkOf = (s) => mine(s)?.players.find((p) => sid(p.id) === sid(WK)) || null;
const top = (t, n = 14) => avg([...(t?.players || [])].sort((a, b) => b.overall - a.overall).slice(0, n).map((p) => p.overall));
const compOf = (m) => (m.isFriendly ? "friendly" : m.isEuro ? "europe" : m.isCup ? "cup" : m.isPlayoff ? "playoff" : m.isSuperCup ? "super" : "league");

function pick(s, match, st) {
  s = H.pickTeam(s, match);
  const me = mine(s);
  const avail = me.players.filter((p) => !p.injured && !p.suspended && !p.loanedOut);
  const oppId = match.homeTeam === s.playerTeam ? match.awayTeam : match.homeTeam;
  const opp = s.teams.find((t) => t.id === oppId);
  const gap = top(me) - top(opp);
  const comp = compOf(match);
  // Friendlies are for the reserves (and the wonderkid): the regulars rest
  const regulars = new Set([...avail].sort((a, b) => b.overall - a.overall).slice(0, 13).map((p) => p.id));
  const reserves = avail.filter((p) => !regulars.has(p.id) || sid(p.id) === sid(WK));
  const friendlyXi = comp === "friendly" && reserves.length >= 11 && reserves.some((p) => p.position === "GK");
  const best = F.autoPickFormation(friendlyXi ? reserves : avail, me.tacticFamiliarity || {});
  let xi = best.xi;
  // The wonderkid gets minutes: starts against weaker sides, in the cup and friendlies
  const wk = avail.find((p) => sid(p.id) === sid(WK));
  const inXi = xi.some((e) => sid(e.player?.id) === sid(WK));
  if (wk && !inXi && (gap > 2 || comp === "cup" || comp === "friendly")) {
    xi = F.autoPickXI(avail, best.formation, { score: (p, slot) => F.positionRating(p, slot.role) + (sid(p.id) === sid(WK) ? 14 : 0) });
    report.wkMatches.forced++;
  }
  const ids = xi.map((e) => e.player?.id).filter(Boolean);
  const kick = xi.filter((e) => e.player);
  report.fitTrace.push({ s: s.currentSeason, w: s.currentWeek, c: comp[0], f: avg(kick.map((e) => e.player.fitness ?? 100)), fat: avg(kick.map((e) => e.player.fatigue ?? 0)), sq: avg(me.players.filter((p) => !p.loanedOut).map((p) => p.fitness ?? 100)) });
  const bench = F.pickBench(avail, ids, 9).map((p) => p.id);
  if (wk && !ids.includes(wk.id) && !bench.includes(wk.id)) bench[bench.length - 1] = wk.id;
  s = dispatch(s, { type: A.UPDATE_LINEUP, payload: { teamId: s.playerTeam, lineup: { formation: best.formation, slots: xi.map((e) => ({ playerId: e.player?.id ?? null })), substitutes: bench }, formation: best.formation } });
  // Mentality by the gap (the real ids: tactics.MENTALITIES)
  // (a whole season of attacking football costs more in legs than it earns: Balanced
  // unless clearly stronger with a fresh XI, Cautious against much stronger sides)
  const fit = avg(xi.map((e) => e.player?.fitness ?? 100));
  const mentality = gap > 6 && fit > 88 ? "positive" : gap < -6 ? "cautious" : "neutral";
  s = dispatch(s, { type: A.UPDATE_TACTICS, payload: { teamId: s.playerTeam, mentality } });
  lastTactics = JSON.stringify({ m: mine(s).mentality ?? mine(s).tactics?.mentality, p: mine(s).tactics?.pressing, f: mine(s).formation });
  report.tactics[mentality] = (report.tactics[mentality] || 0) + 1;
  return s;
}

let lastTactics = null;
function afterMatch(s, m, res, st) {
  // A condition that fired in the match (another shape, mentality, preset) is the match's only
  const now = JSON.stringify({ m: mine(s).mentality ?? mine(s).tactics?.mentality, p: mine(s).tactics?.pressing, f: mine(s).formation });
  if (lastTactics && now !== lastTactics && compOf(m) !== "friendly") anomaly("tactics", `the club's tactics changed during a match: ${lastTactics} → ${now}`);
  const lu = res.lineups?.[s.playerTeam];
  if (!lu) return s;
  if ((lu.starters || []).map(sid).includes(sid(WK))) report.wkMatches.starts++;
  else if ((lu.subs || []).some((x) => sid(x.playerId) === sid(WK))) report.wkMatches.subs++;
  return s;
}

function weekly(s, st) {
  const me = mine(s);
  const wk = s.currentWeek;
  if (process.env.WK_DEBUG && wk >= 33) { const ps = [...me.players].sort((a, b) => b.overall - a.overall).slice(0, 6); out(`  dbg S${s.currentSeason}W${wk} pre-advance: ${ps.map((p) => `${p.fitness}/${(p.fatigue ?? 0).toFixed(0)}`).join(" ")}`); }
  // Training by condition: a recovery week when the regulars are tired
  const regulars = [...me.players].filter((p) => !p.loanedOut).sort((a, b) => b.overall - a.overall).slice(0, 14);
  const fit = avg(regulars.map((p) => p.fitness ?? 100));
  const t = fit < 70 ? { focus: "recovery", intensity: "light" } : { focus: wk % 3 === 0 ? "tactical" : wk % 2 ? "attacking" : "balanced", intensity: fit > 88 ? "hard" : "normal" };
  s = dispatch(s, { type: A.SET_TRAINING, payload: t });
  report.training[`${t.focus}/${t.intensity}`] = (report.training[`${t.focus}/${t.intensity}`] || 0) + 1;
  // Tactics board, once: a custom preset and match-plan conditions (several actions each)
  if (s.currentSeason === 1 && wk === 1) {
    const preset = MP.makeCustomPreset("Wonder Press", { ...(me.tactics || {}), ...MP.presetPatch(MP.findPreset("gegenpress")), width: "wide" });
    const rules = [
      MP.makeRule("losing1", 60, [{ type: "preset", value: preset.id }, { type: "mentality", value: "offensive" }]),
      MP.makeRule("losing2", 70, [{ type: "formation", value: "3-4-3" }, { type: "mentality", value: "all_out" }, { type: "autoSub", value: true }]),
      MP.makeRule("winning1", 80, [{ type: "mentality", value: "cautious" }]),
      MP.makeRule("redFor", 0, [{ type: "formation", value: "4-4-2" }]),
    ];
    s = dispatch(s, { type: A.UPDATE_TACTICS, payload: { teamId: s.playerTeam, customPresets: [preset], matchTriggers: rules } }, { label: "tactics board: preset + conditions" });
    const saved = mine(s);
    if ((saved.matchTriggers || []).length !== 4 || (saved.customPresets || []).length !== 1) anomaly("tactics", `conditions/preset not saved (${(saved.matchTriggers || []).length} rules, ${(saved.customPresets || []).length} presets)`, true);
    report.tactics.conditions = rules.map((r) => MP.describeRule ? MP.describeRule(r, [preset]) : r.when).join(" | ");
  }
  // His contract: renewed when two years or less are left
  const kid = wkOf(s);
  if (kid && (kid.contract ?? 3) <= 2 && wk === 3) {
    const before = kid;
    s = userAction(s, "renew wonderkid", (x) => dispatch(x, { type: "RENEW_CONTRACT", payload: { playerId: kid.id } }, { label: "RENEW_CONTRACT wonderkid" }));
    const after = wkOf(s);
    report.notes.push(`S${s.currentSeason}: wonderkid renewed: contract ${before.contract}→${after?.contract}, wage ${Math.round((before.wage || 0) / 1000)}K→${Math.round((after?.wage || 0) / 1000)}K/wk`);
  }
  // The ground: graded for the level above before anything else is bought
  s = groundPlan(s);
  // The rest of the world: one signing a window, the best upgrade we can afford
  if ((wk === 2 || wk === 21) && spendOk(s, 0, "transfer")) s = worldSigning(s);
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
// The ground (grading.js): promotion needs the ground graded for the level
// above, so the work starts on day one — a three-year plan and grants, a
// building loan when the bill needs it, every failing check fixed in turn, and
// no signings or extra buildings until the ground would pass
// ─────────────────────────────────────────────────────────────────────────────
const upGrading = (s) => {
  const g = GR.gradingStatus(s);
  return g.up && !g.up.ok ? g.up : null;
};
const RESERVE = 0.4e6;
function spendOk(s, amount, kind) {
  // Signings, loans and nice-to-have buildings wait for the grading work…
  if (upGrading(s)) return kind === "grading";
  // …and for the builders to be paid (stage payments still owed are spoken for)
  return mine(s).budget - CON.outstandingPayments(s) - (amount || 0) > 1.5e6;
}
function groundPlan(s) {
  const up = upGrading(s);
  if (!s.ground?.plots || !s.stadium?.stands) return s;
  const wk = s.currentWeek;
  // A three-year plan (grant panels want one) and the grants, whenever they're open
  if (!s.groundPlan || s.groundPlan === "none") s = dispatch(s, { type: "SET_GROUND_PLAN", payload: { plan: "expand" } }, { label: "SET_GROUND_PLAN expand" });
  for (const id of ["ground", "pitch", "community"]) {
    const before = s;
    s = dispatch(s, { type: "APPLY_GRANT", payload: { id } });
    if (s !== before) report.ground.push(`S${s.currentSeason}W${wk} applied for the ${id} grant`);
  }
  if (!up) return s;
  const need = GR.gradeFor(up.level);
  const fails = new Set(up.checks.filter((c) => !c.ok).map((c) => c.key));
  // Cash that isn't already promised to builders (stage payments still to come)
  const cash = () => mine(s).budget - RESERVE - CON.outstandingPayments(s);
  const did = (label, cost) => report.ground.push(`S${s.currentSeason}W${s.currentWeek} ${label}${cost ? ` (${fmtM(cost)})` : ""}`);
  const act = (label, cost, action) => {
    // The whole price, not just the deposit: stage payments follow within weeks
    if (cost > cash()) return false;
    const before = s;
    s = userAction(s, `ground: ${label}`, (x) => dispatch(x, action, { label: `ground ${action.type}` }));
    if (s === before) return false;
    did(label, cost);
    return true;
  };
  // The bank: a building loan when the bill is bigger than the cash
  const bill = estimateBill(s, up, fails, need);
  if (bill > cash() && !(s.loans || []).some((l) => l.product === "building")) {
    const t = FIN.loanTerms(s, "building");
    if (!t.blocked) { const before = s; s = dispatch(s, { type: "TAKE_LOAN", payload: { product: "building" } }, { label: "TAKE_LOAN building" }); if (s !== before) did(`building loan ${fmtM(t.principal)} (repay ${fmtM(t.total)})`); }
  }
  // A job whose crew left: bring them back once what's owed can be paid
  for (const c of (s.contracts || []).filter((x) => x.status === "halted")) {
    const owed = CON.owedOn(c);
    // (cash() already holds this job's money back: it's the rest that must cover it)
    if (owed <= mine(s).budget - RESERVE - (CON.outstandingPayments(s) - owed)) {
      const before = s;
      s = userAction(s, `ground: resume ${c.label}`, (x) => dispatch(x, { type: "RESUME_CONTRACT", payload: { id: c.id } }, { label: "RESUME_CONTRACT" }));
      if (s !== before) did(`resume ${c.label}, paying the ${fmtM(owed)} still owed`, 0);
    }
  }
  const blds = () => GB.groundBuildings(s.ground);
  const has = (type) => blds().filter((b) => b.type === type);
  const plotFor = (type) => s.ground.plots.find((p) => p.owned && !p.building && !GB.canBuild(s.ground, p.id, type));
  const build = (type) => {
    const plot = plotFor(type);
    if (!plot) return false;
    return act(`build ${GB.BUILDINGS[type].name}`, GB.buildCost(type), { type: "BUILD_ON_PLOT", payload: { plotId: plot.id, type } });
  };
  const upgrade = (type, to) => {
    const b = has(type).filter((x) => !x.work && (x.level || 1) < to).sort((a, c) => (c.level || 1) - (a.level || 1))[0];
    if (!b) return false;
    return act(`upgrade ${GB.BUILDINGS[type].name} to level ${(b.level || 1) + 1}`, GB.upgradeCost(type, b.level || 1), { type: "UPGRADE_BUILDING", payload: { plotId: b.plotId } });
  };
  const busy = (type) => has(type).some((x) => x.work);
  // Cheap, one-off checks first
  if (fails.has("police") && !has("policeBox").length) build("policeBox");
  if (fails.has("firstAid") && !has("firstAid").length) build("firstAid");
  if (fails.has("toilets") && !busy("toilets")) upgrade("toilets", 3) || build("toilets");
  if (fails.has("changing") && !busy("changingRooms")) (has("changingRooms").length ? upgrade("changingRooms", need.changing) : build("changingRooms"));
  if (fails.has("media") && !busy("mediaCentre")) (has("mediaCentre").length ? upgrade("mediaCentre", need.media) : build("mediaCentre"));
  if (fails.has("floodlights")) {
    const opt = CSY.FLOODLIGHT_OPTIONS.find((o) => o.lux >= need.lux);
    if (opt) act(`floodlights → ${opt.name}`, opt.cost, { type: A.SET_STADIUM_OPTION, payload: { option: "floodlights", value: opt.id } });
  }
  // The stands: one job a stand at a time (roof, rows, seats, away end, press box)
  const stats = GR.gradingStatus(s).stats;
  const standFails = ["capacity", "seated", "covered", "awayEnd", "pressBox"].filter((k) => fails.has(k));
  if (!standFails.length) return s;
  const free = GB.STAND_KEYS.filter((k) => !s.stadium.stands[k]?.works && !(s.contracts || []).some((c) => (c.status === "active" || c.status === "stalled") && c.target?.standKey === k));
  const placesOf = (k) => GB.standPlaces(k, { ...GB.normalizeStand(s.stadium.stands[k]), works: null });
  const order = [...free].sort((a, b) => (fails.has("capacity") ? placesOf(a) - placesOf(b) : placesOf(b) - placesOf(a)));
  let awayDone = stats.awayEnd, pressDone = stats.pressBox;
  for (const k of order) {
    const cur = GB.normalizeStand(s.stadium.stands[k]);
    const draft = { ...cur, rows: [...(cur.rows || [10])], extras: { ...(cur.extras || {}) }, works: null };
    if (fails.has("seated") || (need.allSeater && draft.type !== "seats")) draft.type = "seats";
    if (fails.has("covered") && draft.roof !== "full") draft.roof = "full";
    if (fails.has("capacity")) {
      const maxRows = GB.getStandType(draft.type).maxRows;
      const tiers = draft.tiers || 1;
      const lastRows = draft.rows[tiers - 1] || 0;
      if (lastRows < maxRows) draft.rows[tiers - 1] = Math.min(maxRows, lastRows + 8);
      else if (tiers < GB.getStandType(draft.type).maxTiers) { draft.tiers = tiers + 1; draft.rows[tiers] = 10; }
    }
    if (fails.has("awayEnd") && !awayDone) { draft.extras.awayEnd = true; awayDone = true; }
    if (fails.has("pressBox") && !pressDone) { draft.extras.pressBox = true; pressDone = true; }
    const qt = GB.quoteStand(s.stadium, k, draft);
    if (qt.errors.length || !qt.changes.length) continue;
    if (qt.cost > cash()) {
      if (draft.extras.awayEnd && !cur.extras?.awayEnd) awayDone = stats.awayEnd;
      if (draft.extras.pressBox && !cur.extras?.pressBox) pressDone = stats.pressBox;
      continue;
    }
    if (!act(`${GB.STAND_DEFS[k].name}: ${qt.changes.join(", ")}`, qt.cost, { type: "START_STAND_JOB", payload: { stand: k, draft, builder: CON.BUILDERS[1].id } })) {
      // Not affordable this week: the extras wait for the next attempt
      if (draft.extras.awayEnd && !cur.extras?.awayEnd) awayDone = stats.awayEnd;
      if (draft.extras.pressBox && !cur.extras?.pressBox) pressDone = stats.pressBox;
    }
  }
  return s;
}
/** Rough cost of what's still failing (for the loan decision). */
function estimateBill(s, up, fails, need) {
  let c = 0;
  if (fails.has("police")) c += GB.buildCost("policeBox");
  if (fails.has("toilets")) c += GB.buildCost("toilets");
  if (fails.has("changing")) c += GB.upgradeCost("changingRooms", 1) * 1.5;
  if (fails.has("media")) c += GB.buildCost("mediaCentre") * (need.media > 1 ? 2.6 : 1);
  if (fails.has("floodlights")) c += CSY.FLOODLIGHT_OPTIONS.find((o) => o.lux >= need.lux)?.cost || 0;
  if (fails.has("covered")) c += 3e6;
  if (fails.has("capacity")) c += Math.max(0, (need.capacity - (GR.gradingStatus(s).stats.places || 0))) * GB.SEAT_COST * 1.3;
  if (fails.has("awayEnd")) c += GB.STAND_EXTRAS.awayEnd.cost;
  if (fails.has("pressBox")) c += GB.STAND_EXTRAS.pressBox.cost;
  return c;
}

// Signing from another league, the way the Transfers market does it (a DB copy → liveSigning)
let worldRowsCache = null;
function worldSigning(s) {
  const pool = WS.worldPool();
  if (!pool) return s;
  WP.setWorldContext(s);
  const me = mine(s);
  // (as the market: the folded club's players left the game, TransferScreen excludeTeamId)
  const inCareer = new Set(s.teams.flatMap((t) => t.players.map((p) => sid(p.id))));
  const xi = F.autoPickFormation(me.players.filter((p) => !p.loanedOut && !p.injured), me.tacticFamiliarity || {}).xi;
  const weakest = [...xi].filter((e) => e.player).sort((a, b) => F.positionRating(a.player, a.slot.role) - F.positionRating(b.player, b.slot.role))[0];
  if (!weakest) return s;
  const want = weakest.player.position;
  const level = F.positionRating(weakest.player, weakest.slot.role);
  const spend = me.budget * 0.4;
  const cands = pool.rows
    .filter((r) => !inCareer.has(sid(r.player_id)) && sid(r.team_id) !== sid(s.playerTeam) && r.position === want && r.overall >= level + 3 && r.age <= 28)
    .map((r) => gs.convertDbPlayerToGamePlayer({ ...WP.ageDbRow(r), team_id: r.team_id }))
    .map((p) => ({ p, price: SC.askingPrice(p, s) }))
    .filter((x) => x.price <= spend && WS.worldClubsThisSeason(s, x.p).length)
    .sort((a, b) => b.p.overall - a.p.overall || a.price - b.price);
  const c = cands[0];
  if (!c) return s;
  // What his page showed before the deal (PlayerScreen): Season Stats rows
  const CU = req("src/utils/cupSim.js");
  const shownP = CU.withCompGames(s, CU.withPastCompGames(s, WS.worldSimPlayer(s, c.p)), WS.worldClubsThisSeason(s, c.p)).player;
  const shown = CSt.careerSeasonRows(shownP).map((r) => `${r.season}:${r.comps.filter((x) => x.k !== "X").map((x) => `${x.k}${x.ap}`).sort().join("")}`).join(" ");
  const before = s;
  s = userAction(s, `world signing ${c.p.name}`, (x) => {
    let n = dispatch(x, { type: "BUY_PLAYER", payload: { playerId: c.p.id, player: c.p, fee: c.price } }, { label: "BUY_PLAYER world", expectChange: true });
    n = dispatch(n, { type: "ADD_FINANCE", payload: { id: `fin_w${c.p.id}_${Date.now()}`, type: "transfer_in", description: `Signed ${c.p.name}`, amount: -c.price, balance: mine(x).budget - c.price, week: x.currentWeek, season: x.currentSeason, timestamp: Date.now() } });
    return n;
  });
  if (s === before) return s;
  const signed = mine(s).players.find((p) => sid(p.id) === sid(c.p.id));
  const after = signed ? CSt.careerSeasonRows(signed).map((r) => `${r.season}:${r.comps.filter((x) => x.k !== "X").map((x) => `${x.k}${x.ap}`).sort().join("")}`).join(" ") : "(missing)";
  const from = c.p.teamName || s.world?.teams?.[sid(c.p.teamId)]?.name;
  report.worldSignings.push({ at: `S${s.currentSeason}W${s.currentWeek}`, name: c.p.name, ovr: c.p.overall, age: c.p.age, from, fee: c.price, same: shown === after, shown, after, clubs: (signed?.teamHistory || []).map((e) => e.teamName).join(" → ") });
  if (shown !== after) anomaly("signing", `${c.p.name}'s Season Stats changed at signing: ${shown} → ${after}`, true);
  return s;
}

// Mail: the tournament invitation is accepted; bids for the wonderkid are turned down
function chooseMail(s, m) {
  const ch = m.choices || [];
  if (m.data?.kind === "tournamentInvite") return ch.find((c) => /^Manage at/.test(c.label)) || null;
  const aboutWk = sid(m.data?.playerId) === sid(WK) || (m.body || "").includes(WK_NAME) || (m.subject || "").includes(WK_NAME) || (m.body || "").includes(`K. Wonder`);
  if (aboutWk && ch.some((c) => (c.effect?.money || 0) > 0 || /accept|sell/i.test(c.label))) {
    const no = ch.find((c) => /reject|decline|refuse|not for sale|keep/i.test(c.label)) || [...ch].sort((a, b) => (a.effect?.money || 0) - (b.effect?.money || 0))[0];
    report.bidsRefused.push(`S${s.currentSeason}W${s.currentWeek}: "${m.subject}" → ${no?.label}`);
    return no;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Summer tournaments (tournamentMode.js): pick England, the 22 (the wonderkid in), play it out
// ─────────────────────────────────────────────────────────────────────────────
const TA = TM.TOURNAMENT_ACTIONS;
let tlog = null;
async function tournament(s, a, st) {
  const T = s.tournament;
  if (!tlog || tlog.id !== T.id) {
    tlog = { id: T.id, name: T.name, kind: T.kind, matches: [], wkPicked: false };
    report.tournaments.push(tlog);
  }
  if (a.type === "tournament" && T.phase === "pick") {
    // England when they're there; otherwise the strongest side on offer
    const strongest = [...(T.entrants || [])].sort((a, b) => (b.rating ?? b.strength ?? b.ovr ?? 0) - (a.rating ?? a.strength ?? a.ovr ?? 0))[0];
    const nation = T.kind === "clubs" ? T.entrants?.find((e) => sid(e.id) === sid(s.playerTeam)) || strongest : T.entrants.find((e) => e.name === "England") || strongest;
    if (!tlog.entrantKeys) tlog.entrantKeys = Object.keys(T.entrants?.[0] || {}).join(",");
    tlog.side = nation?.name;
    return dispatch(s, { type: TA.PICK, payload: { id: nation.id } }, { label: "tournament PICK" });
  }
  if (a.type === "tournament" && T.phase === "squad") {
    if (T.auto) return dispatch(s, { type: TA.START, payload: { squad: [], rows: [] } }, { label: "tournament START (whole squad)" });
    const pool = await TF.loadSquadPool(s);
    const wkItem = pool.find((p) => sid(p.id) === sid(WK));
    const squad = TF.autoPick(pool, wkItem ? [wkItem] : []);
    tlog.wkPicked = squad.some((p) => sid(p.id) === sid(WK));
    tlog.pool = pool.length;
    const rows = await TF.loadOpponentRows(s);
    return dispatch(s, { type: TA.START, payload: { squad, rows } }, { label: "tournament START" });
  }
  if (a.type === "match" && a.tournament) {
    const view = TM.tournamentView(s);
    const m = view.matches.find((x) => x.id === a.matchId);
    // Tactics on the nation (scoped): best shape for the 22
    const nat = view.teams.find((t) => t.id === view.playerTeam);
    const best = F.autoPickFormation(nat.players.filter((p) => !p.injured && !p.suspended), {});
    let n = s;
    TM.scopeDispatch((act) => (n = dispatch(n, act, { label: `tournament ${act.type}` })))({ type: A.UPDATE_LINEUP, payload: { teamId: nat.id, lineup: { formation: best.formation, slots: best.xi.map((e) => ({ playerId: e.player?.id ?? null })), substitutes: F.pickBench(nat.players, best.xi.map((e) => e.player?.id), 9).map((p) => p.id) }, formation: best.formation } });
    const v2 = TM.tournamentView(n);
    const live = E.createLiveMatch({ match: m, homeTeam: v2.teams.find((t) => t.id === m.homeTeam), awayTeam: v2.teams.find((t) => t.id === m.awayTeam), playerTeamId: v2.playerTeam, seed: tlog.matches.length * 97 + 13 });
    E.simulateToEnd(live);
    const res = E.buildMatchResult(live);
    TM.scopeDispatch((act) => (n = dispatch(n, act, { label: `tournament ${act.type}` })))({ type: A.FINALIZE_MATCHDAY, payload: res });
    const us = m.homeTeam === v2.playerTeam;
    const opp = v2.teams.find((t) => t.id === (us ? m.awayTeam : m.homeTeam));
    const wkPlayed = [...(res.lineups?.[v2.playerTeam]?.starters || []), ...(res.lineups?.[v2.playerTeam]?.subs || []).map((x) => x.playerId)].map(sid).includes(sid(WK));
    tlog.matches.push(`${m.round}: ${live.score[us ? "home" : "away"]}-${live.score[us ? "away" : "home"]} v ${opp?.name}${wkPlayed ? " (KW played)" : ""}`);
    return n;
  }
  if (a.type === "tournament" && a.dispatch) {
    if (T.phase === "done") {
      tlog.result = T.result?.userResult || "?";
      tlog.winner = T.result?.winner?.name;
      tlog.awards = (T.result?.awards || []).map((x) => `${x.key} ${x.name}`).join(", ");
    }
    return dispatch(s, a.dispatch, { label: `tournament ${a.label}` });
  }
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
// Season end: everything a manager reads about the season
// ─────────────────────────────────────────────────────────────────────────────
function wkSnap(s, label) {
  const p = wkOf(s);
  if (!p) return report.wk.push({ label, gone: true });
  const season = s.currentSeason;
  const rows = CSt.careerSeasonRows(p).filter((r) => r.season === season);
  const t = rows.reduce((a, r) => ({ ap: a.ap + r.totals.ap, g: a.g + r.totals.g, a: a.a + r.totals.a, rs: a.rs + r.totals.rs, rc: a.rc + r.totals.rc }), { ap: 0, g: 0, a: 0, rs: 0, rc: 0 });
  report.wk.push({
    label, age: p.age, ovr: p.overall, pot: p.potential, value: p.value, wage: p.wage, contract: p.contract, morale: p.morale, fitness: p.fitness,
    ap: t.ap, g: t.g, a: t.a, avg: t.rc ? (t.rs / 10 / t.rc).toFixed(2) : "-", comps: rows.flatMap((r) => r.comps.map((c) => `${c.n} ${c.ap || 0}/${c.g || 0}/${c.a || 0}`)).join(", "),
    badges: Object.entries(p.badges || {}).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(" "),
    pos: Object.entries(p.positionRatings || {}).filter(([k]) => ["ST", "CAM", "LW", "CF"].includes(k)).map(([k, v]) => `${k}${F.positionRating(p, k)}`).join(" "),
  });
}

async function seasonEnd(s, st, sum) {
  const season = s.currentSeason;
  if (process.env.WK_DEBUG) { const ps = [...mine(s).players].sort((a, b) => b.overall - a.overall).slice(0, 6); out(`  dbg S${season} seasonEnd W${s.currentWeek}: ${ps.map((p) => `${p.fitness}/${(p.fatigue ?? 0).toFixed(0)}`).join(" ")}`); }
  wkSnap(s, `S${season} end`);
  // Awards (the gala's race)
  try {
    const aw = AW.computeSeasonAwards(s);
    const lines = [];
    for (const [k, list] of Object.entries(aw?.awards || aw || {})) {
      if (!Array.isArray(list) || !list.length) continue;
      const w = list[0];
      const ours = list.slice(0, 3).filter((e) => sid(e.teamId) === sid(s.playerTeam)).map((e) => `${e.name || e.playerName}${sid(e.playerId) === sid(WK) ? " (KW)" : ""}`);
      lines.push(`${k}: ${w.name || w.playerName} (${w.teamName || w.teamId})${ours.length ? ` · ours in top 3: ${ours.join(", ")}` : ""}`);
    }
    report.awards.push({ season, lines });
  } catch (e) {
    anomaly("throw", `computeSeasonAwards: ${e.message} @ ${(e.stack || "").split("\n")[1]?.trim()}`, true);
  }
  // Europe: how far we went
  const comps = Object.values(s.world?.europe?.comps || {});
  for (const c of comps) {
    if (!c.userId && !(c.order || []).map(sid).includes(sid(s.playerTeam))) continue;
    const ours = s.matches.filter((m) => m.isEuro && m.played && (m.season == null || m.season === season) && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam));
    const last = ours[ours.length - 1];
    const wdl = ours.reduce((a, m) => { const us = m.homeTeam === s.playerTeam; const gf = us ? m.homeScore : m.awayScore; const ga = us ? m.awayScore : m.homeScore; a[gf > ga ? 0 : gf === ga ? 1 : 2]++; return a; }, [0, 0, 0]);
    report.europe.push(`S${season} ${c.full || c.name}: ${ours.length} games W${wdl[0]} D${wdl[1]} L${wdl[2]}, last: ${last?.round || last?.stage || "-"}; winner ${s.world?.teams?.[c.winner]?.name || s.teams.find((t) => t.id === c.winner)?.name || c.winner || "?"}${sid(c.winner) === sid(s.playerTeam) ? " (US!)" : ""}`);
  }
  // Honours / trophies on the wonderkid's record
  const wk = wkOf(s);
  const trophies = (s.playerTrophies?.[sid(WK)] || []).map((x) => `${x.name} ${x.season}`);
  const hon = (s.tournamentHonours?.[sid(WK)] || []).map((x) => x.award);
  // Manager career, head-to-head, objectives
  let mc = "";
  try {
    const tl = MC.careerTimeline(s);
    const tr = MC.managerTrophies(s);
    const sp = MC.managerSpells(s);
    mc = `${sp.length} spell(s), ${(tl?.seasons || tl || []).length ?? "?"} season(s) on the timeline, trophies: ${(tr || []).map((x) => x.name || x.label || x.key).join(", ") || "none"}`;
  } catch (e) { anomaly("throw", `managerCareer: ${e.message} @ ${(e.stack || "").split("\n")[1]?.trim()}`, true); }
  let obj = "";
  try { obj = (OBJ.evaluateAllObjectives(s) || []).map((o) => `${o.label || o.title || o.text || o.id}: ${o.progress?.status || (o.progress?.met ? "met" : o.progress?.done ? "done" : JSON.stringify(o.progress || {}).slice(0, 60))}`).join("; "); } catch (e) { anomaly("throw", `objectives: ${e.message}`, true); }
  // The journey: where we played, where we finished, what we won
  const lgKey = sum.league || s.world?.userLeague;
  const lgName = D.TIER_BY_KEY[lgKey]?.name || lgKey;
  const euroWon = Object.values(s.world?.europe?.comps || {}).filter((c) => sid(c.winner) === sid(s.playerTeam)).map((c) => c.full || c.name);
  const won = [sum.pos === 1 ? `${lgName} title` : null, s.cup?.winner === s.playerTeam ? s.cup.name || "domestic cup" : null, ...euroWon].filter(Boolean);
  report.journey.push({ season, year: s.world?.season, league: lgKey, lgName, pos: sum.pos, of: sum.of, pts: sum.pts, gd: sum.gd, won, euro: report.europe.filter((x) => x.startsWith(`S${season} `)).map((x) => x.replace(/^S\d+ /, "")), wkOvr: wk?.overall, wkAge: wk?.age, grading: s.grading?.season === season ? (s.grading.passedUp === false ? `ground FAILED for ${s.grading.upName}: ${s.grading.failed.join(", ")}` : s.grading.passedUp ? `ground passed for ${s.grading.upName}` : "no division above") : "not inspected", cap: GR.gradingStatus(s, { projected: false }).stats.places, top14: top(mine(s)).toFixed(1), trust: s.managerTrust, balance: mine(s).budget });
  if ((lgKey === "ENG1" && sum.pos === 1) || euroWon.length) report.goal = report.goal || { season, what: [lgKey === "ENG1" && sum.pos === 1 ? "Premier League" : null, ...euroWon].filter(Boolean).join(" + ") };
  report.seasons.push({
    season, league: lgName, pos: sum.pos, pts: sum.pts, gd: sum.gd, trophies: sum.trophies, cup: sum.cup, trust: s.managerTrust, balance: mine(s).budget, rep: mine(s).reputation,
    wkTrophies: trophies.join(", "), wkTournamentHonours: hon.join(", "), managerCareer: mc, objectives: obj,
    squadOvr: avg(mine(s).players.map((p) => p.overall)).toFixed(1), top14: top(mine(s)).toFixed(1),
  });
  if (DUMP) {
    fs.mkdirSync(DUMP, { recursive: true });
    fs.writeFileSync(path.join(DUMP, `wonderkid_S${season}_end.json`), JSON.stringify(s));
  }
  return s;
}

async function afterRollover(s, st) {
  WP.setWorldContext(s);
  wkSnap(s, `S${s.currentSeason} start`);
  if (DUMP) fs.writeFileSync(path.join(DUMP, `wonderkid_S${s.currentSeason}_start.json`), JSON.stringify(s));
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ultimate Team: a club, the free pack, a My Player, one league season
// ─────────────────────────────────────────────────────────────────────────────
async function ultimateTeam() {
  const U = req("src/ultimate/utCore.js");
  const UC = req("src/ultimate/utCareer.js");
  const { reducer } = req("src/ultimate/utReducer.js");
  const rows = await q("SELECT * FROM players WHERE team_id IS NOT NULL");
  const pool = U.indexPool(rows);
  const r = { packs: 0, matches: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, mpGoals: 0, notes: [] };
  const R = (st, act) => {
    try { return reducer(st, act); } catch (e) { anomaly("throw", `UT ${act.type}: ${e.message} @ ${(e.stack || "").split("\n")[1]?.trim()}`, true); return st; }
  };
  let ut = R(null, { type: "CREATE", starter: U.starterCards(pool, 77), clubName: "Wonder XI", seed: 77 });
  r.startStrength = U.teamStrength(ut);
  ut = R(ut, { type: "MYPLAYER_CREATE", spec: { name: WK_NAME, role: "ST", style: "pace", nat: "England", faceSeed: "mp_wk" }, at: Date.now() });
  const mpUid = ut.myPlayer?.uid;
  r.mpStart = ut.myPlayer ? `${ut.myPlayer.ovr ?? U.cardRating(ut.cards?.[mpUid])} OVR` : "not created";
  if (!mpUid) anomaly("ut", "My Player was not created", true);
  // Packs: the free one, then whatever the coins buy
  ut = R(ut, { type: "CLAIM_FREE" });
  for (let i = 0; i < 6; i++) {
    const packId = ut.unopened?.[0] || (ut.coins >= (U.PACKS[0]?.cost || 1e9) ? U.PACKS[0].id : null);
    if (!packId) break;
    if (ut.unopened?.[0]) ut = R(ut, { type: "TAKE_PACK", packId });
    else ut = R(ut, { type: "SPEND", amount: U.PACK_BY_ID[packId].cost });
    const cards = U.openPack(pool, packId, 1000 + i);
    ut = R(ut, { type: "ADD_CARDS", cards, fromPack: true });
    const worst = cards.filter((c) => U.cardRating(c) < 70).map((c) => c.uid);
    ut = R(ut, { type: "PACK_DONE", sell: worst });
    r.packs++;
  }
  // Best squad (the My Player stays in)
  const best = U.bestSquad(ut.cards);
  if (best) ut = R(ut, { type: "SET_SQUAD", squad: { ...best, xi: best.xi.includes(mpUid) ? best.xi : [...best.xi.slice(0, 10), mpUid] } });
  r.strength = U.teamStrength(ut);
  // A league season on the live engine (UTMatchScreen's setup)
  for (let g = 0; g < U.SEASON_GAMES && !ut.seasonEnd; g++) {
    const fx = U.nextFixture(ut.league);
    if (!fx) break;
    const club = fx.team;
    const opp = club ? { ...U.makeOpponent(pool, ut.division, club.seed, club.rating), name: club.name, color: club.color } : U.makeOpponent(pool, ut.division, g + 5);
    const xi = U.xiFromSquad(ut);
    const home = U.toEngineTeam({ id: "ut_me", name: ut.clubName, formation: ut.squad.formation, xiCards: xi.map((e) => e.card), benchCards: (ut.squad.bench || []).map((u) => ut.cards[u]).filter(Boolean), color: "#00E08A" });
    const away = U.toEngineTeam({ id: "ut_opp", name: opp.name, formation: opp.formation, xiCards: opp.cards, color: opp.color });
    const strength = U.teamStrength(ut);
    let eng;
    try {
      eng = E.createLiveMatch({ match: { id: `ut_${g}`, week: 1 }, homeTeam: home, awayTeam: away, playerTeamId: "ut_me", boosts: { home: { strength: (strength.chem / 33) * 4 - 1.5 } }, homeEdge: -1, seed: 500 + g });
      E.simulateToEnd(eng);
    } catch (e) { anomaly("throw", `UT match: ${e.message} @ ${(e.stack || "").split("\n")[1]?.trim()}`, true); break; }
    const gf = eng.score.home, ga = eng.score.away;
    const breakdown = U.matchRewardBreakdown(ut.division, gf, ga);
    const roster = {};
    [...home.players, ...away.players].forEach((p) => (roster[p.id] = p));
    const appeared = (side) => {
      const sd = eng[side];
      const subs = eng.events.filter((e) => e.type === "substitution" && e.teamId === sd.teamId).map((e) => e.playerInId);
      return [...sd.lineupIds, ...subs].filter((id, i, all) => id && all.indexOf(id) === i && roster[id]).map((id) => ({ id, name: roster[id].name, pos: roster[id].position, ovr: roster[id].overall, sub: !sd.lineupIds.includes(id) }));
    };
    const myRatings = U.utMatchRatings({ events: eng.events, players: appeared("home"), teamId: "ut_me", gf, ga });
    const goals = eng.events.filter((e) => e.type === "goal").map((e) => ({ minute: e.minute, added: e.added || 0, player: e.player || "?", assist: e.assist || null, mine: e.teamId === "ut_me", how: e.how || null, pid: e.playerId || null, aid: e.assistId || null }));
    const bestR = [...myRatings].sort((a, b) => b.rating - a.rating)[0];
    ut = R(ut, { type: "MATCH_RESULT", gf, ga, reward: breakdown.total, opponent: opp.name, opponentColor: opp.color, breakdown, goals, motm: bestR ? { id: bestR.id, name: bestR.name, rating: bestR.rating, mine: true } : null, stats: {}, appeared: myRatings.map((x) => ({ id: x.id, rating: x.rating })) });
    r.matches++; r.gf += gf; r.ga += ga; r[gf > ga ? "w" : gf === ga ? "d" : "l"]++;
    r.mpGoals += goals.filter((x) => x.mine && sid(x.pid) === sid(mpUid)).length;
    // Stars → My Player upgrades
    for (let k = 0; k < 3; k++) { const before = ut.myPlayer?.ovr; ut = R(ut, { type: "MYPLAYER_UPGRADE" }); if (ut.myPlayer?.ovr === before) break; }
  }
  r.division = ut.division;
  r.pos = U.leaguePosition(ut.league);
  r.coins = ut.coins;
  r.mpEnd = ut.myPlayer ? `${ut.myPlayer.ovr} OVR, ${ut.myPlayer.stars ?? 0} stars left, seasons ${(ut.myPlayer.seasons || []).map((x) => `div ${x.division} pos ${x.position} (${x.outcome || "-"}) ${x.apps} apps ${x.goals} g ${x.assists} a, +${x.stars}★`).join("; ") || "-"}, trophies ${(ut.myPlayer.trophies || []).map((x) => x.label || x.id || x.kind).join(", ") || "-"}` : "-";
  r.cards = Object.keys(ut.cards || {}).length;
  // Save → load
  const back = R(null, { type: "LOAD", payload: JSON.parse(JSON.stringify(ut)) });
  if (JSON.stringify(back.cards) !== JSON.stringify(ut.cards) || back.myPlayer?.ovr !== ut.myPlayer?.ovr) anomaly("ut", "UT state differs after LOAD", true);
  report.ut = r;
}

// ─────────────────────────────────────────────────────────────────────────────
(async () => {
  const T0 = Date.now();
  WS.setWorldPool(await q("SELECT player_id, short_name, long_name, position, overall, potential, age, team_id, team_name, nationality, pace, shooting, passing, defending, dribbling, physic, value_eur, wage_eur, preferred_foot, height_cm FROM players WHERE team_id IS NOT NULL"));
  const res = await H.runCareer("W wonderkid club", async () => {
    const s = await makeCareer();
    PROTECT.add(sid(WK));
    WP.setWorldContext(s);
    wkSnap(s, "S1 start");
    const me = mine(s);
    const strength = (t) => top(t);
    const order = [...s.teams].filter((t) => !t.guest).sort((a, b) => strength(b) - strength(a));
    report.squad.rank = `${order.findIndex((t) => t.id === s.playerTeam) + 1}/${order.length} by top-14 OVR (${top(me).toFixed(1)}; best ${order[0].name} ${top(order[0]).toFixed(1)})`;
    report.squad.europeS1 = Object.values(s.world?.europe?.comps || {}).filter((c) => (c.order || []).map(sid).includes(sid(s.playerTeam))).map((c) => c.full || c.name).join(", ") || "none";
    if (DUMP) { fs.mkdirSync(DUMP, { recursive: true }); fs.writeFileSync(path.join(DUMP, "wonderkid_S1_start.json"), JSON.stringify(s)); }
    return s;
  }, { seasons: MAX_SEASONS, hooks: { pick, afterMatch, week: weekly, chooseMail, tournament, seasonEnd, afterRollover, spendOk, stopAfter: () => UNTIL_TITLE && !!report.goal } });
  await ultimateTeam();

  // ── Report ─────────────────────────────────────────────────────────────────
  const R = report;
  out(`\n== The club: Wonder Athletic (replaces ${R.squad.replaced}), ${R.squad.league}`);
  out(`  wage limit (the league's richest club's bill): ${fmtM(R.squad.topBill)}/wk; squad bill ${fmtM(R.squad.wages)}/wk; XI players ≤ ${fmtM(R.squad.wageCap)}/wk each`);
  out(`  squad budget ${fmtM(R.squad.budget)} (club cash ${fmtM(R.squad.clubBudget)}), spent ${fmtM(R.squad.spent)}, left ${fmtM(R.squad.left)} → starts with ${fmtM(R.squad.startingBudget)}`);
  out(`  wonderkid in the creator: price ${fmtM(R.squad.wkPrice)}, value ${fmtM(R.squad.wkValue)}, wage ${Math.round((R.squad.wkWage || 0) / 1000)}K/wk, potential ${R.squad.wkPotential}`);
  out(`  XI: ${R.squad.xi.join("; ")}`);
  out(`  bench: ${R.squad.bench.join(", ")}`);
  out(`  strength: ${R.squad.rank}; Europe in season 1: ${R.squad.europeS1}`);
  if (res) {
    out(`\n== Seasons (${res.secs.toFixed(0)} s; ${res.st.leaguePlayed} league / ${res.st.cupPlayed} cup / ${res.st.euroPlayed} European / ${res.st.friendliesPlayed} friendly matches)`);
    H.printTable(res.rows);
    const st = res.st;
    out(`  actions: bought ${st.bought} (${fmtM(st.boughtFees)}), sold ${st.sold} (${fmtM(st.soldFees)}), loaned in ${st.loanedIn}, loaned out ${st.loanedOut}, promoted ${st.promoted}, scout trips ${st.scoutTrips}, friendlies ${st.friendlies}, builds ${st.builds}+${st.upgrades}, stand jobs ${st.stands}, hires ${st.hires}, sponsors ${st.sponsors}, replies ${st.replies}, events ${st.events}, talks ${st.talks}, sacked ${st.sacked.join(",") || "never"}`);
    out(`  misc: ${Object.entries(st.misc).map(([k, v]) => `${k} ${v}`).join(", ")}; saves ${st.saveKb.join(", ")} KB`);
    for (const [season, b] of Object.entries(res.ledger)) out(`  ledger S${season}: ${Object.entries(b).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 10).map(([k, v]) => `${k} ${fmtM(v)}`).join(", ")}`);
  }
  if (UNTIL_TITLE) {
    out(`\n== The journey (goal: the Premier League or a European trophy; cap ${MAX_SEASONS} seasons)`);
    let prev = null;
    for (const j of R.journey) {
      const move = prev && prev.league !== j.league ? (D.TIER_BY_KEY[j.league]?.level < D.TIER_BY_KEY[prev.league]?.level ? " ↑ promoted" : " ↓ relegated") : "";
      out(`  S${j.season} (${j.year}/${String((j.year || 0) + 1).slice(-2)}) ${j.lgName}${move}: ${j.pos}/${j.of}, ${j.pts} pts, GD ${j.gd}; won ${j.won.join(", ") || "-"}; ${j.grading} (capacity ${j.cap}); Europe ${j.euro.join(" | ") || "-"}; top14 ${j.top14}, KW ${j.wkOvr} at ${j.wkAge}, trust ${j.trust}, balance ${fmtM(j.balance)}`);
      prev = j;
    }
    out(R.goal ? `  GOAL REACHED in season ${R.goal.season}: ${R.goal.what}` : `  goal not reached in ${R.journey.length} seasons`);
  }
  for (const x of R.seasons) out(`  S${x.season} ${x.league}: ${x.pos}th, ${x.pts} pts (GD ${x.gd}), trophies ${x.trophies}, cup ${x.cup}, trust ${x.trust}, balance ${fmtM(x.balance)}, rep ${x.rep}, squad avg ${x.squadOvr} / top14 ${x.top14}\n      objectives: ${x.objectives || "-"}\n      wonderkid trophies: ${x.wkTrophies || "-"}; tournament honours: ${x.wkTournamentHonours || "-"}; manager career: ${x.managerCareer}`);
  out(`\n== Europe`);
  R.europe.forEach((x) => out(`  ${x}`));
  out(`\n== The wonderkid`);
  out(`  matches: ${R.wkMatches.starts} starts, ${R.wkMatches.subs} sub apps (${R.wkMatches.forced} times picked over the strongest XI)`);
  for (const w of R.wk) out(w.gone ? `  ${w.label}: no longer at the club` : `  ${w.label}: age ${w.age}, OVR ${w.ovr}/${w.pot}, value ${fmtM(w.value)}, wage ${Math.round((w.wage || 0) / 1000)}K/wk, contract ${w.contract}y, morale ${w.morale}, ${w.ap} apps ${w.g} g ${w.a} a, avg ${w.avg}${w.comps ? ` [${w.comps}]` : ""}${w.badges ? `, badges ${w.badges}` : ""}, roles ${w.pos}`);
  R.bidsRefused.forEach((x) => out(`  bid refused: ${x}`));
  out(`\n== Awards`);
  R.awards.forEach((a) => { out(`  S${a.season}:`); a.lines.forEach((l) => out(`    ${l}`)); });
  out(`\n== Summer tournaments`);
  if (!R.tournaments.length) out("  (none played)");
  R.tournaments.forEach((t) => out(`  ${t.name} with ${t.side} (pool ${t.pool}, wonderkid picked: ${t.wkPicked}): ${t.matches.join("; ")}\n    → ${t.result}; winners ${t.winner}; awards ${t.awards || "-"}`));
  out(`\n== Signings from the rest of the world`);
  R.worldSignings.forEach((x) => out(`  ${x.at} ${x.name} (${x.ovr}, ${x.age}) from ${x.from} for ${fmtM(x.fee)}: record kept ${x.same ? "yes" : "NO"} [${x.after}] clubs ${x.clubs}`));
  out(`\n== Condition at kick-off (XI fitness / XI fatigue / squad fitness), by month`);
  const byMonth = new Map();
  for (const x of R.fitTrace) { const k = `S${x.s} w${String(Math.floor((x.w - 1) / 4) * 4 + 1).padStart(2, "0")}`; (byMonth.get(k) || byMonth.set(k, []).get(k)).push(x); }
  for (const [k, list] of byMonth) out(`  ${k}: ${list.length} games (${list.map((x) => x.c).join("")}) XI ${avg(list.map((x) => x.f)).toFixed(0)}% fatigue ${avg(list.map((x) => x.fat)).toFixed(0)}, squad ${avg(list.map((x) => x.sq)).toFixed(0)}%`);
  out(`\n== Tactics / training used`);
  out(`  ${Object.entries(R.tactics).filter(([k]) => k !== "conditions").map(([k, v]) => `${k} ×${v}`).join(", ")}`);
  out(`  conditions: ${R.tactics.conditions || "-"}`);
  out(`  training: ${Object.entries(R.training).map(([k, v]) => `${k} ×${v}`).join(", ")}`);
  out(`\n== Ultimate Team`);
  const u = R.ut || {};
  out(`  club strength ${JSON.stringify(u.startStrength)} → ${JSON.stringify(u.strength)}; ${u.packs} packs, ${u.cards} cards, ${u.coins} coins`);
  out(`  season: ${u.matches} matches W${u.w} D${u.d} L${u.l} (${u.gf}-${u.ga}), finished ${u.pos} in division ${u.division}`);
  out(`  My Player: ${u.mpStart} → ${u.mpEnd}; ${u.mpGoals} goals this season`);
  if (R.ground.length) {
    out(`\n== Ground work (${R.ground.length} actions)`);
    R.ground.forEach((g) => out(`  ${g}`));
  }
  out(`\n== Notes`);
  R.notes.forEach((n) => out(`  ${n}`));
  const slow = [...H.actionStats.entries()].sort((a, b) => b[1].max - a[1].max).slice(0, 6);
  out(`\n== slowest actions: ${slow.map(([k, v]) => `${k} max ${v.max.toFixed(0)}ms avg ${(v.ms / v.n).toFixed(1)}ms ×${v.n}`).join("; ")}`);
  out(`\n== anomalies (${H.anomalies.length} distinct)`);
  for (const a of H.anomalies) out(`  ${a.severe ? "FAIL" : "note"} [S${a.season}W${a.week} ${a.action}] ${a.kind}: ${a.msg}${H.counts.get(a.key) > 1 ? ` (×${H.counts.get(a.key)})` : ""}`);
  const severe = H.anomalies.filter((a) => a.severe).length;
  out(`\n${severe ? "FAIL" : "ok  "} wonderkid playthrough: ${severe} invariant violations, ${H.anomalies.length - severe} notes, ${((Date.now() - T0) / 1000).toFixed(0)} s`);
  process.exit(severe ? 1 : 0);
})().catch((e) => {
  out(e.stack);
  process.exit(1);
});
