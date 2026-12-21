// Custom team squad builder (customSquad.js + customTeam/lookSeed.js): league
// budget, 25% discount, 15–22 limits, created-player pricing (skill moves /
// weak foot / badge premiums, kept as he develops), age floor 18, secondary
// positions, auto-fill aiming at the league's level with younger players,
// unique ids, the lowest-rated club being replaced, and picks taken off the
// clubs they came from when the career starts.
const path = require("path");
const Module = require("module");
const h = require("./h.js");

const stubDir = path.join(__dirname, "_stubs");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req === "react-native") return path.join(stubDir, "react-native.js");
  if (req === "react-native-safe-area-context") return path.join(stubDir, "safe-area.js");
  if (req === "react-native-svg") return path.join(stubDir, "svg.js");
  return origResolve.call(this, req, parent, ...rest);
};

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };
const M = (v) => `${(v / 1e6).toFixed(1)}M`;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

(async () => {
  const CS = h.req("src/utils/customSquad.js");
  const LS = h.req("src/screens/customTeam/lookSeed.js");
  const GF = h.req("src/components/GeneratedFace.js");
  const gs = h.req("src/utils/gameState.js");
  const W = h.req("src/utils/world.js");
  const D = h.req("src/data/worldLeagues.js");
  const T = h.req("src/utils/training.js");

  const all = await h.q("SELECT team_id, team_name, display_name, short_name, symbolic_name, team_color, team_away_color, team_logo_url, league_id, league_name, avg_overall, player_count FROM teams");
  const tierData = async (key) => {
    const rows = W.resolveTierRows(D.TIER_BY_KEY[key], all);
    const ids = rows.filter((r) => !r.generated).map((r) => r.team_id);
    const players = ids.length ? await h.q(`SELECT * FROM players WHERE team_id IN (${ids.join(",")})`) : [];
    return { rows, players };
  };

  console.log("== league budget");
  const eng1 = await tierData("ENG1");
  const eng3 = await tierData("ENG3");
  const b1 = CS.leagueBudget(eng1.rows, eng1.players);
  const b3 = CS.leagueBudget(eng3.rows, eng3.players);
  const sums = eng1.rows.map((r) => eng1.players.filter((p) => String(p.team_id) === String(r.team_id)).reduce((s, p) => s + (p.value_eur || 0), 0));
  const manual = sums.reduce((s, x) => s + x, 0) / sums.length;
  console.log(`  ENG1 budget ${M(b1.budget)} (club cash ${M(b1.clubBudget)}), ENG3 budget ${M(b3.budget)} (club cash ${M(b3.clubBudget)})`);
  ok(Math.abs(b1.budget - manual) / manual < 0.01, "budget = mean squad value of the league's clubs");
  ok(b1.budget > b3.budget * 4, "a top flight gets far more than a third tier");
  const cash = eng1.rows.reduce((s, r) => s + Math.max(5e6, Math.round(r.avg_overall * 200000)), 0) / eng1.rows.length;
  ok(Math.abs(b1.clubBudget - cash) < 100000, "clubBudget = the game's mean club cash (max(5M, avg_overall × 200k))");
  const genRows = [{ team_id: "g_X_0", generated: true, avg_overall: 60, nationality: "England" }, { team_id: "g_X_1", generated: true, avg_overall: 64, nationality: "England" }];
  ok(CS.leagueBudget(genRows, []).budget > 0, "generated clubs are valued from their generated squads");
  ok(CS.leagueBudget([], []).budget > 0, "empty input still gives a budget");

  console.log("== 25% discount");
  ok(CS.SQUAD_DISCOUNT === 0.25 && CS.DISCOUNT_PCT === 25, "squad-builder discount is 25%");
  ok(CS.squadPrice({ value: 1_000_000 }) === 750_000 && CS.squadPrice({ value_eur: 50_000_000 }) === 37_500_000, "price = 75% of the transfer value (game or DB shape)");
  const row = eng1.players.find((p) => p.overall >= 80);
  const pick = CS.marketPick(gs.convertDbPlayerToGamePlayer(row));
  ok(pick.squadPrice === Math.round(row.value_eur * 0.75) && pick.id === String(row.player_id), "a market pick keeps his DB id and costs 75%");
  ok(pick.squadFrom.teamId === String(row.team_id) && pick.contract === 3 && CS.isBuiltSquadPlayer(pick), "remembers his club, fresh 3-year deal, marked as built");

  console.log("== 15–22 players, budget");
  const filler = (n, price = 1_000_000, pos = "MID") => Array.from({ length: n }, (_, i) => ({ id: `f${pos}${i}`, position: i === 0 ? "GK" : pos, overall: 60, squadPrice: price }));
  const sum14 = CS.squadSummary(filler(14), 100e6);
  const sum15 = CS.squadSummary(filler(15), 100e6);
  const sum22 = CS.squadSummary(filler(22), 100e6);
  const sum23 = CS.squadSummary(filler(23), 100e6);
  ok(!sum14.canConfirm && sum15.canConfirm && sum22.canConfirm && !sum23.canConfirm, "confirm only with 15–22 players");
  ok(sum15.spent === 15e6 && sum15.left === 85e6 && sum15.positions.GK === 1, "spent / left / position counts");
  ok(!CS.squadSummary(filler(16, 7e6), 100e6).canConfirm, "over budget can't confirm");
  ok(CS.squadSummary(filler(15, 1e6, "DEF").map((p) => ({ ...p, position: "DEF" })), 100e6).warnings.includes("No goalkeeper"), "warns with no goalkeeper");
  ok(CS.cannotAdd(filler(22), 1e9, 1) && CS.cannotAdd(filler(3), 5e6, 3e6) && !CS.cannotAdd(filler(3), 10e6, 3e6), "cannotAdd: squad full / not enough budget / fine");
  const dup = filler(15); dup.push({ ...dup[3] });
  ok(!CS.squadSummary(dup, 1e9).canConfirm, "the same player twice can't confirm");

  console.log("== created-player pricing");
  const real = await h.q("SELECT overall, age, value_eur, position FROM players WHERE value_eur > 0");
  const realMed = (lo, hi, a0, a1) => med(real.filter((p) => p.overall >= lo && p.overall <= hi && p.age >= a0 && p.age <= a1).map((p) => p.value_eur));
  for (const [ovr, age] of [[90, 27], [84, 26], [75, 24], [68, 28], [60, 22]]) {
    const pr = CS.specPricing({ overall: ovr, age, role: "CM" });
    const r = realMed(ovr - 1, ovr + 1, age - 1, age + 1);
    console.log(`  OVR ${ovr} age ${age}: created ${M(pr.value)} (price ${M(pr.price)}, wage ${pr.wage}/wk) vs real median ${M(r)}`);
    ok(pr.value > r * 0.55 && pr.value < r * 1.8, `OVR ${ovr} age ${age} costs about what real players do`);
    ok(pr.price === Math.round(pr.value * 0.75), `OVR ${ovr}: price is 75% of value`);
  }
  let up = true, wageUp = true;
  for (let o = 40; o < 99; o++) {
    if (CS.specPricing({ overall: o + 1, age: 25 }).value <= CS.specPricing({ overall: o, age: 25 }).value) up = false;
    if (CS.playerWage({ overall: o + 1, age: 25 }) < CS.playerWage({ overall: o, age: 25 })) wageUp = false;
  }
  ok(up && wageUp, "value rises with every OVR point 40→99; wage never falls");
  ok(CS.playerWage({ overall: 85, age: 26 }) > CS.playerWage({ overall: 70, age: 26 }) * 5, "wage clearly rises with OVR");
  ok(CS.specPricing({ overall: 75, age: 30 }).value < CS.specPricing({ overall: 75, age: 24 }).value, "older costs less");
  ok(CS.specPricing({ overall: 75, age: 22, potential: 92 }).value > CS.specPricing({ overall: 75, age: 22 }).value, "more potential costs more");
  ok(CS.specPricing({ overall: 75, age: 25, badges: { FINISHER: "gold", POWER: "diamond" } }).value > CS.specPricing({ overall: 75, age: 25 }).value, "badges cost more");
  ok(CS.specPricing({ overall: 75, age: 25, role: "GK" }).value < CS.specPricing({ overall: 75, age: 25, role: "ST" }).value, "keepers cost a little less than strikers (as in the data)");

  console.log("== skill moves / weak foot / badges in the price");
  for (const ovr of [55, 68, 75, 85]) {
    const v = (x) => CS.specPricing({ overall: ovr, age: 25, role: "CM", ...x }).value;
    const sm = [1, 2, 3, 4, 5].map((n) => v({ skillMoves: n }));
    const wf = [1, 2, 3, 4, 5].map((n) => v({ weakFoot: n }));
    const lv = [null, "bronze", "silver", "gold", "diamond"].map((l) => v(l ? { badges: { FINISHER: l } } : {}));
    const pct = (a, b) => Math.round((a / b - 1) * 100);
    console.log(`  OVR ${ovr}: SM 1→5 ${pct(sm[0], sm[2])}%…+${pct(sm[4], sm[2])}%, WF ${pct(wf[0], wf[2])}%…+${pct(wf[4], wf[2])}%, badge B/S/G/D +${lv.slice(1).map((x) => pct(x, lv[0])).join("/+")}%`);
    ok(sm.every((x, i) => i === 0 || x > sm[i - 1]) && wf.every((x, i) => i === 0 || x > wf[i - 1]), `OVR ${ovr}: every extra skill-move / weak-foot star costs more`);
    ok(pct(sm[4], sm[2]) >= 12 && pct(wf[4], wf[2]) >= 10, `OVR ${ovr}: 5★ skills / weak foot is a real premium over 3★`);
    ok(lv.every((x, i) => i === 0 || x > lv[i - 1]), `OVR ${ovr}: none < bronze < silver < gold < diamond`);
    ok(pct(lv[4], lv[0]) >= 13 && pct(lv[1], lv[0]) <= 4, `OVR ${ovr}: one diamond ≈ +15%, one bronze ≈ +2%`);
  }
  ok(Math.abs(CS.badgeValueMult({ A: "bronze", B: "silver", C: "gold", D: "diamond" }) - 1.31) < 1e-9, "badge premiums add up (+2/+5/+9/+15%)");
  const allDiamond = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`B${i}`, "diamond"]));
  ok(CS.badgeValueMult(allDiamond) === 1 + CS.BADGE_PREMIUM_CAP, `badge premium capped at +${CS.BADGE_PREMIUM_CAP * 100}%`);
  ok(CS.traitValueMult(3, 3) === 1 && CS.traitValueMult() === 1, "3★ / 3★ (the default) is neutral");
  const flair = CS.createCustomPlayer({ name: "Flair Guy", age: 20, overall: 72, potential: 88, role: "LW", skillMoves: 5, weakFoot: 5, badges: { DRIBBLER: "gold", SPEEDSTER: "diamond" } }, { id: "cp_test_flair" });
  const plain = CS.createCustomPlayer({ name: "Plain Guy", age: 20, overall: 72, potential: 88, role: "LW", skillMoves: 3, weakFoot: 3 }, { id: "cp_test_plain" });
  const ratio0 = flair.value / plain.value;
  ok(flair.valuePremium > 1.5 && Math.abs(ratio0 - flair.valuePremium) < 0.05, `created player's value carries the premium (×${ratio0.toFixed(2)}, valuePremium ${flair.valuePremium})`);
  ok(flair.squadPrice === Math.round(flair.value * 0.75), "…and so does his price");
  {
    let q = 0;
    const rngT = () => [0.001, 0, 0.1, 0.9][q++ % 4];
    const tr = T.applyWeeklyTraining([{ id: "T1", players: [flair, plain] }], { playerTeamId: "T1", rng: rngT }).teams[0].players;
    const AG = h.req("src/utils/aging.js");
    const ag = tr.map((p) => { let k = 0; return AG.agePlayerOneYear(p, { year: 1, rng: () => [0.8, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5][k++ % 7] }); }); // same development for both
    const ratio = ag[0].value / ag[1].value;
    console.log(`  after training + a season: flair ${M(ag[0].value)} vs plain ${M(ag[1].value)} (×${ratio.toFixed(2)})`);
    ok(ag[0].overall === ag[1].overall && ag[0].overall > flair.overall && Math.abs(ratio - ratio0) < 0.03, "the premium persists through training and season aging (value is only ever scaled)");
    ok([-3, 0, 4].every((d) => Math.abs(AG.valueAfterAging(flair.value, d, 22) / AG.valueAfterAging(plain.value, d, 22) - ratio0) < 0.01), "aging scales value proportionally, so any development keeps the premium");
  }

  console.log("== created player shape, look and ids");
  const spec = { name: "Sam Kerr", nationality: "Scotland", age: 19, role: "ST", overall: 72, potential: 88, foot: "Left", style: "pace", look: { skin: 4, hair: 2, hairStyle: 3, beard: true }, badges: { FINISHER: "silver" } };
  const salt = CS.newCreateSalt();
  const seed = LS.lookSeed(spec.look, salt);
  const cp = CS.createCustomPlayer(spec, { id: seed });
  const t = GF.faceTraits(cp.id);
  ok(t.skin === GF.SKIN[4] && t.hair === GF.HAIR[2] && t.hairStyle === 3 && t.beard === true, "the id draws the chosen face (skin, hair, style, beard)");
  ok(JSON.stringify(LS.lookOf(cp.id)) === JSON.stringify(spec.look), "lookOf reads the look back");
  const shapeKeys = Object.keys(gs.convertDbPlayerToGamePlayer(row)).filter((k) => !["fullName", "teamId", "teamName", "leagueId", "leagueName", "teamHistory"].includes(k));
  const missing = shapeKeys.filter((k) => !(k in cp));
  ok(!missing.length, `created player has every field a real player has${missing.length ? ` (missing ${missing.join(",")})` : ""}`);
  ok(cp.position === "FWD" && cp.originalPositions === "ST" && cp.preferredFoot === "Left" && cp.potential === 88 && cp.badges.FINISHER === "silver", "position group, role, foot, potential, badges");
  ok(cp.age === 19 && cp.overall === 72 && cp.name === "S. Kerr" && cp.fullName === "Sam Kerr" && cp.nationality === "Scotland", "name / age / OVR / nationality");
  ok(["pace", "shooting", "passing", "dribbling", "defending", "physical"].every((k) => cp[k] >= 20 && cp[k] <= 99) && cp.pace > cp.defending, "face stats fit the role and style");
  ok(cp.detailedAttrs.goalkeeping_diving === 10 && CS.createCustomPlayer({ role: "GK", overall: 80 }, { id: "cpx_1" }).detailedAttrs.goalkeeping_diving > 60, "keeper detail stats only for keepers");
  const n = CS.normSpec({ age: 50, overall: 120, potential: 10 });
  ok(n.age === 38 && n.overall === 99 && n.potential === 99, "age 18–38 and OVR ≤ 99 are enforced");
  ok(CS.CREATE_AGE[0] === 18 && CS.normSpec({ age: 3 }).age === 18 && CS.normSpec({ age: 16 }).age === 18 && CS.normSpec({ age: 18 }).age === 18, "minimum age 18");

  console.log("== secondary positions");
  const F = h.req("src/utils/formations.js");
  const groupOf = (r) => CS.roleGroup(r);
  ok(CS.SECONDARY_OPTIONS.GK.length === 0 && CS.validSecondaries("GK", ["CB", "ST"]).length === 0, "keepers get no secondary position");
  ok(Object.entries(CS.SECONDARY_OPTIONS).every(([r, list]) => !list.includes("GK") && !list.includes(r)), "nobody lists GK (or his own role) as a secondary");
  ok(["ST", "LW", "RW"].every((r) => CS.SECONDARY_OPTIONS[r].every((x) => groupOf(x) !== "DEF")), "attackers can't list defensive roles");
  ok(["CB", "LB", "RB"].every((r) => CS.SECONDARY_OPTIONS[r].every((x) => groupOf(x) !== "FWD")), "defenders can't list forward roles");
  ok(Object.keys(CS.SECONDARY_OPTIONS).length === CS.ROLES.length && CS.ROLES.every((r) => CS.SECONDARY_OPTIONS[r.id]), "every creatable role has a list");
  ok(JSON.stringify(CS.validSecondaries("ST", ["CB", "LW", "LW", "CAM", "RW"])) === JSON.stringify(["LW", "CAM"]), "invalid / duplicate dropped, at most two kept");
  ok(JSON.stringify(CS.normSpec({ role: "CB", secondary: ["LB", "CDM"] }).secondary) === JSON.stringify(["LB", "CDM"]) && CS.normSpec({ role: "ST", secondary: ["LB", "CDM"] }).secondary.length === 0, "changing the primary drops secondaries that no longer fit");
  const st2 = CS.createCustomPlayer({ name: "Two Way", role: "ST", overall: 78, secondary: ["LW", "CAM"] }, { id: "cp_test_sec" });
  ok(st2.originalPositions === "ST, LW, CAM" && st2.position === "FWD", `stored like a real player's positions ("${st2.originalPositions}")`);
  ok(F.isNaturalIn(st2, "LW") && F.isNaturalIn(st2, "CAM") && F.isNaturalIn(st2, "ST") && !F.isNaturalIn(st2, "CB") && !F.isNaturalIn(st2, "RW"), "tactics treat the secondaries as natural positions (and nothing else)");
  ok(F.positionRating(st2, "LW") >= 77 && F.positionRating(st2, "CAM") >= 77 && F.positionRating(st2, "ST") === 78, "full rating in primary, -1 in secondaries");
  ok(F.positionRating(st2, "CB") < 60 && F.positionRating(st2, "GK") < 30 && F.positionRating(st2, "RW") > F.positionRating(st2, "CDM"), "far-away roles rate low (CB, GK), nearby ones in between");
  const gk = CS.createCustomPlayer({ role: "GK", overall: 80, secondary: ["CB"] }, { id: "cp_test_gk" });
  ok(gk.originalPositions === "GK" && F.positionRating(gk, "GK") === 80 && F.positionRating(gk, "ST") < 40, "a keeper stays a keeper only");
  const realLike = gs.convertDbPlayerToGamePlayer(eng1.players.find((p) => /,/.test(p.original_positions || "")));
  ok(Object.keys(realLike.positionRatings).every((k) => k in st2.positionRatings), "created position ratings use the same keys as real players'");
  const xi = F.autoPickXI([st2, ...Array.from({ length: 10 }, (_, i) => CS.createCustomPlayer({ role: ["GK", "CB", "CB", "LB", "RB", "CM", "CM", "CDM", "ST", "RW"][i], overall: 70 }, { id: `cp_xi_${i}` }))], "4-3-3");
  ok(xi.every((x) => x.player) && ["LW", "ST"].includes(xi.find((x) => x.player.id === st2.id)?.slot.role), "auto-pick XI can use him in a secondary role");


  const ids = new Set();
  for (let i = 0; i < 150; i++) {
    const s2 = CS.newCreateSalt();
    ids.add(CS.createCustomPlayer({ look: { skin: i % 6, hair: i % 7, hairStyle: i % 5, beard: i % 2 === 0 } }, { id: LS.lookSeed({ skin: i % 6, hair: i % 7, hairStyle: i % 5, beard: i % 2 === 0 }, s2) }).id);
  }
  const dbIds = new Set(real.length ? (await h.q("SELECT player_id FROM players")).map((p) => String(p.player_id)) : []);
  ok(ids.size === 150, "150 created players, 150 different ids");
  ok([...ids].every((id) => /^cp/.test(id) && !/^\d+$/.test(id) && !dbIds.has(id)), "created ids never look like / collide with database or generated ids");

  console.log("== value and wage follow the player as he develops");
  const kid = CS.createCustomPlayer({ age: 18, overall: 70, potential: 90, role: "CM" }, { id: "cp_test_kid" });
  const team = { id: "T1", players: [kid] };
  let seq = 0;
  const rng = () => [0.001, 0, 0.1, 0.9][seq++ % 4]; // grow, attr 0, OVR up, no injury
  const trained = T.applyWeeklyTraining([team], { playerTeamId: "T1", rng }).teams[0].players[0];
  ok(trained.overall === 71 && trained.value > kid.value, `training: OVR 70 → ${trained.overall}, value ${M(kid.value)} → ${M(trained.value)}`);
  const aged = gs.agePlayers([{ id: "T1", players: [kid] }])[0].players[0];
  ok(aged.overall > kid.overall && aged.value > kid.value && aged.wage >= kid.wage, `season aging: OVR ${kid.overall} → ${aged.overall}, value ${M(kid.value)} → ${M(aged.value)}, wage ${kid.wage} → ${aged.wage}`);
  ok(CS.specPricing({ age: 19, overall: aged.overall, potential: 90 }).value > CS.specPricing({ age: 19, overall: kid.overall, potential: 90 }).value, "re-pricing at the higher OVR is higher too");

  console.log("== auto-fill and finishing");
  const pool = eng3.players.map((p) => gs.convertDbPlayerToGamePlayer(p));
  const fill = CS.autoFill(pool, [], b3.budget, 18);
  const fsum = CS.squadSummary(fill, b3.budget);
  console.log(`  auto-fill: ${fill.length} players, GK ${fsum.positions.GK} DEF ${fsum.positions.DEF} MID ${fsum.positions.MID} FWD ${fsum.positions.FWD}, spent ${M(fsum.spent)} of ${M(b3.budget)}`);
  ok(fill.length === 18 && fsum.canConfirm && fsum.positions.GK === 2, "auto-fill reaches 18 with two keepers, within budget");
  const meanOf = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const [key, data, bud] of [["ENG1", eng1, b1], ["ENG3", eng3, b3]]) {
    const lvl = CS.leagueSquadLevel(data.players);
    const levels = [...CS.teamLevels(data.players).values()];
    const items = data.players.map((p) => ({ id: String(p.player_id), position: p.position, role: String(p.original_positions || p.position).split(",")[0].trim(), age: p.age, overall: p.overall, value: p.value_eur }));
    const af = CS.autoFill(items, [], bud.budget, 18, (it) => ({ ...it, squadPrice: CS.squadPrice(it) }), { targetOvr: lvl });
    const sm = CS.squadSummary(af, bud.budget);
    const ages = af.map((p) => p.age);
    const lv = CS.squadLevel(af.map((p) => p.overall));
    const roles = new Set(af.map((p) => p.role));
    console.log(`  ${key}: league level ${lvl} (clubs ${Math.min(...levels)}–${Math.max(...levels)}), auto-fill level ${lv}, mean age ${meanOf(ages).toFixed(1)}, 31+: ${ages.filter((a) => a >= 31).length}, spent ${M(sm.spent)} of ${M(bud.budget)}`);
    ok(Math.abs(lvl - meanOf(levels)) < 0.1 && lvl > Math.min(...levels) && lvl < Math.max(...levels), `${key}: league level = mean of the clubs' best-16 averages`);
    ok(af.length === 18 && sm.canConfirm, `${key}: 18 players within budget`);
    ok(Math.abs(lv - lvl) <= 2, `${key}: squad level close to the league's (${lv} vs ${lvl})`);
    ok(meanOf(ages) <= 26 && ages.filter((a) => a >= 31).length <= 1 && ages.filter((a) => a >= 19 && a <= 28).length >= 15, `${key}: mostly 19–28, (almost) no 31+`);
    ok(sm.positions.GK === 2 && sm.positions.DEF === 6 && sm.positions.MID === 6 && sm.positions.FWD === 4 && ["CB", "LB", "RB", "ST"].every((r) => roles.has(r)), `${key}: balanced shape (2/6/6/4 with CB, LB, RB, ST)`);
  }
  // Veterans: better and cheaper, but auto-fill still prefers the younger ones
  const synth = [];
  let sid = 0;
  for (const [pos, role] of [["GK", "GK"], ["GK", "GK"], ["DEF", "CB"], ["DEF", "CB"], ["DEF", "CB"], ["DEF", "LB"], ["DEF", "RB"], ["DEF", "CB"], ["MID", "CM"], ["MID", "CM"], ["MID", "CDM"], ["MID", "CAM"], ["MID", "LM"], ["MID", "RM"], ["FWD", "ST"], ["FWD", "ST"], ["FWD", "LW"], ["FWD", "RW"]]) {
    synth.push({ id: `v${sid++}`, position: pos, role, age: 33, overall: 76, value: 1_000_000 });
    synth.push({ id: `y${sid++}`, position: pos, role, age: 23, overall: 72, value: 4_000_000 });
  }
  const vf = CS.autoFill(synth, [], 100_000_000, 18, (it) => ({ ...it, squadPrice: CS.squadPrice(it) }), { targetOvr: 72 });
  ok(vf.length === 18 && vf.filter((p) => p.age >= 31).length === 0, "given 33-year-olds (76, cheap) and 23-year-olds (72) for a 72 league, it picks the young ones");
  const tight = CS.autoFill(synth, [], 30_000_000, 18, (it) => ({ ...it, squadPrice: CS.squadPrice(it) }), { targetOvr: 72 });
  ok(tight.length === 18 && CS.squadSpent(tight) <= 30_000_000, `with too little money for 18 young players it still fills the squad within budget (${tight.filter((p) => p.age >= 31).length} veterans)`);
  const fin = CS.finalizeSquad([...fill, cp], b3.budget, b3.clubBudget);
  const nums = fin.players.map((p) => p.jerseyNumber);
  ok(new Set(nums).size === nums.length && nums.every((x) => x >= 1 && x <= 99), "every player gets his own shirt number");
  ok(fin.spent === CS.squadSpent(fin.players) && fin.budgetLeft === b3.budget - fin.spent, "onComplete totals: spent / budgetLeft");
  ok(fin.startingBudget === Math.round(b3.clubBudget + Math.min(b3.clubBudget, Math.max(0, fin.budgetLeft))), "starting cash = league club cash + what's left (capped)");
  ok(CS.startingBudget(15e6, 400e6) === 30e6 && CS.startingBudget(15e6, 2e6) === 17e6 && CS.startingBudget(15e6, -5) === 15e6, "carry-over capped at one more club budget, never negative");

  console.log("== the lowest-rated club is replaced");
  const rows = eng1.rows;
  const lv1 = CS.teamLevels(eng1.players);
  const minShown = Math.min(...rows.map((r) => CS.shownTeamOvr(r)));
  const lowest = CS.lowestRatedTeam(rows, eng1.players);
  const byAvg = [...rows].sort((a, b) => a.avg_overall - b.avg_overall)[0];
  console.log(`  ENG1: replaced ${lowest.display_name || lowest.team_name} (OVR ${CS.shownTeamOvr(lowest)}, level ${lv1.get(String(lowest.team_id))}); lowest by avg_overall ${byAvg.display_name || byAvg.team_name} (${byAvg.avg_overall})`);
  ok(CS.shownTeamOvr(lowest) === minShown && lowest === byAvg, "lowestRatedTeam = the club with the lowest OVR the team list shows (avg_overall)");
  ok(CS.teamLevelOf(lowest, eng1.players) === lv1.get(String(lowest.team_id)), "teamLevelOf gives its squad level");
  ok(CS.lowestRatedTeam([{ team_id: "a", avg_overall: 70 }, { team_id: "b", avg_overall: 60 }], []).team_id === "b" && CS.lowestRatedTeam([], []) === null, "clubs without player rows fall back to avg_overall; no rows → null");
  const genRowsL = W.resolveTierRows(D.TIER_BY_KEY.ENG3, all);
  const genPl = [...eng3.players];
  genRowsL.filter((t) => t.generated).forEach((t) => genPl.push(...W.generatedSquadRows(t, t.nationality)));
  const low3 = CS.lowestRatedTeam(genRowsL, genPl);
  ok(low3 && CS.shownTeamOvr(low3) === Math.min(...genRowsL.map((r) => CS.shownTeamOvr(r))), "works with generated clubs too (ENG3)");

  console.log("== creating the career: picks leave their clubs");
  const sources = eng1.players.filter((p) => String(p.team_id) !== String(lowest.team_id) && p.overall >= 78).slice(0, 5);
  const picks = sources.map((p) => CS.marketPick(gs.convertDbPlayerToGamePlayer(p)));
  const created = Array.from({ length: 12 }, (_, i) => CS.createCustomPlayer({ name: `Made ${i}`, role: ["GK", "CB", "CM", "ST"][i % 4], overall: 65 + i }, { id: LS.lookSeed({ skin: i % 6 }, CS.newCreateSalt()) }));
  const squad = CS.finalizeSquad([...picks, ...created], b1.budget, b1.clubBudget);
  const customTeam = { ...lowest, team_name: "Squad FC", display_name: "Squad FC", short_name: "SQF", isCustom: true, avg_overall: CS.squadAverageOverall(squad.players), starting_budget: squad.startingBudget };
  const others = eng1.players.filter((p) => String(p.team_id) !== String(lowest.team_id));
  const before = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { league_id: "ENG1", league_name: "Premier League", league_level: 1, country: "England", destinations: [] },
    selectedTeam: lowest, dbTeams: rows, dbPlayers: eng1.players } });
  const s = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { league_id: "ENG1", league_name: "Premier League", league_level: 1, country: "England", destinations: [] },
    selectedTeam: customTeam,
    dbTeams: rows.map((r) => (String(r.team_id) === String(lowest.team_id) ? { ...r, ...customTeam, generated: false } : r)),
    dbPlayers: others,
    worldTeams: all,
    customTeamOverride: { teamId: lowest.team_id, team: customTeam, players: squad.players },
  } });
  const mine = s.teams.find((x) => x.id === String(lowest.team_id));
  ok(mine && mine.players.length === 17 && mine.name === "Squad FC", "the custom club has the 17-man squad");
  ok(mine.players.every((p) => p.teamId === mine.id && p.teamHistory.length === 1 && p.teamHistory[0].teamId === mine.id), "every player's club / history is the custom club");
  ok(mine.budget === squad.startingBudget, `starting cash ${M(mine.budget)} from team.starting_budget`);
  const pickIds = new Set(squad.players.map((p) => p.id));
  const elsewhere = s.teams.filter((x) => x.id !== mine.id).flatMap((x) => x.players.filter((p) => pickIds.has(String(p.id))).map((p) => `${p.name}@${x.name}`));
  ok(!elsewhere.length, `picked players are on no other club${elsewhere.length ? ` (${elsewhere.join(", ")})` : ""}`);
  const srcTeam = String(sources[0].team_id);
  const paid = picks.filter((p) => p.squadFrom.teamId === srcTeam).reduce((x, p) => x + p.squadPrice, 0);
  const bBefore = before.teams.find((x) => x.id === srcTeam).budget;
  const bAfter = s.teams.find((x) => x.id === srcTeam).budget;
  ok(bAfter === bBefore + paid, `the selling club is paid (${M(bBefore)} → ${M(bAfter)})`);
  const madeIn = mine.players.find((p) => p.isCreated);
  ok(madeIn && madeIn.value === created.find((c) => c.id === madeIn.id).value && madeIn.badges && madeIn.look, "created players keep value, badges and look");
  const allIds = s.teams.flatMap((x) => x.players.map((p) => String(p.id)));
  ok(new Set(allIds).size === allIds.length, "no id appears twice in the league");
  const oldName = lowest.display_name || lowest.team_name;
  ok(s.teams.length === rows.length && !s.teams.some((x) => x.name === oldName) && s.league.some((r) => r.teamId === mine.id && r.name === "Squad FC") && !s.league.some((r) => r.name === oldName), `${oldName} is gone from the league and its table; Squad FC is in`);
  const leagueGames = s.matches.filter((m) => !m.isCup && !m.competition);
  const games = leagueGames.filter((m) => m.homeTeam === mine.id || m.awayTeam === mine.id).length;
  const strays = leagueGames.filter((m) => !(s.teams.some((x) => x.id === m.homeTeam) && s.teams.some((x) => x.id === m.awayTeam)));
  if (strays.length) console.log("  strays", JSON.stringify(strays.slice(0, 3)));
  ok(games === 2 * (rows.length - 1) && leagueGames.every((m) => s.teams.some((x) => x.id === m.homeTeam) && s.teams.some((x) => x.id === m.awayTeam)), `fixtures: Squad FC plays ${games} league games, every league fixture is between clubs in the league`);
  ok(s.matches.filter((m) => m.isCup).every((m) => s.world.teams[m.homeTeam] && s.world.teams[m.awayTeam]) && !s.matches.some((m) => [m.homeTeam, m.awayTeam].some((id) => s.world.teams[id]?.name === oldName)), "cup fixtures only involve clubs in the world (none under the replaced name)");
  const oldIds = new Set(eng1.players.filter((p) => String(p.team_id) === String(lowest.team_id)).map((p) => String(p.player_id)));
  const leftover = s.teams.flatMap((x) => x.players).filter((p) => oldIds.has(String(p.id)) && !pickIds.has(String(p.id)));
  ok(oldIds.size > 0 && !leftover.length, `the replaced club's ${oldIds.size} players leave the game (unless signed for the new club)`);
  const wEntry = s.world?.teams?.[mine.id];
  ok(wEntry && wEntry.name === "Squad FC" && wEntry.dbId === null && wEntry.generated === true, "world: the custom club never reloads the replaced club's database squad (dbId null)");
  ok(!Object.values(s.world.teams).some((c) => c.name === oldName && c.id !== mine.id) && s.world.leagues[s.world.userLeague].teams.includes(mine.id), "world: the replaced club isn't anywhere else in the world; the custom club is in the user's league");
  const normal = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: { selectedLeague: { league_id: "ENG1", league_name: "Premier League", league_level: 1, country: "England", destinations: [] }, selectedTeam: rows[0], dbTeams: rows, dbPlayers: eng1.players, worldTeams: all } });
  ok(typeof normal.world.teams[String(rows[0].team_id)].dbId === "number", "normal careers keep their clubs' database ids");

  console.log("== applySquadToWorld on its own");
  const teamsA = [
    { id: "A", name: "A", budget: 0, players: Array.from({ length: 18 }, (_, i) => ({ id: `a${i}`, position: "MID", overall: 70 })) },
    { id: "ME", name: "Me", budget: 0, players: [] },
  ];
  const outA = CS.applySquadToWorld(teamsA, [{ id: "a3", position: "MID", overall: 70, squadPrice: 2e6 }], { customTeamId: "ME", makePlayer: gs.generateRandomPlayer });
  ok(!outA[0].players.some((p) => p.id === "a3") && outA[0].players.length === 18 && outA[0].budget === 2e6, "removed, paid, and topped back up to 18");
  const stA = CS.applySquadToWorld({ teams: teamsA, x: 1 }, [{ id: "a1", squadPrice: 1 }], { customTeamId: "ME" });
  ok(stA.x === 1 && !stA.teams[0].players.some((p) => p.id === "a1"), "works on a whole state too");
  ok(CS.applySquadToWorld(teamsA, [{ id: "zzz" }]) === teamsA, "nothing to remove → same object");

  console.log("== old callers (DB rows) still work");
  const legacy = gs.gameReducer(gs.initialGameState, { type: gs.gameActions.INITIALIZE_GAME_WITH_DATA, payload: {
    selectedLeague: { league_id: "ENG1", league_name: "Premier League", league_level: 1, country: "England", destinations: [] },
    selectedTeam: { ...lowest, display_name: "Old FC" }, dbTeams: rows, dbPlayers: others,
    customTeamOverride: { teamId: lowest.team_id, team: { ...lowest, display_name: "Old FC" }, players: sources } } });
  const lm = legacy.teams.find((x) => x.id === String(lowest.team_id));
  ok(lm.players.length === 5 && lm.players.every((p) => p.teamId === lm.id) && lm.budget === Math.max(5000000, Math.round(lowest.avg_overall * 200000)), "DB rows are converted; no starting_budget → the usual club cash");

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
