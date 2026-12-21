// Round 14 (issues_additions.txt):
//  • UT walkouts use the names (and real club crests) of a licensed career
//  • UT listings: every option shows its % to sell (Quick 75-85, Fair 45-75, Premium 30-45) — ut_market.js
//  • Club Office slots grow 2 → 6 with the offices; tapping them explains what uses them
//  • The whole world ages and retires (database rows, worldPlayers.js); regens return after a season away
//  • The assistant manager can handle contract renewals
//  • The squad's year badge sits above the name (its own row), never over it
//  • International stats of players outside the career's league (intl_stats.js)
//   node _tests/round14.js
const fs = require("fs");
const path = require("path");
const h = require("./h");
const { req } = h;

let fails = 0;
const ok = (c, m) => {
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
  if (!c) fails++;
};
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

(async () => {
  const gs = req("src/utils/gameState.js");
  const A = gs.gameActions;
  const EV = req("src/utils/events.js");
  const C = req("src/utils/contracts.js");
  const W = req("src/utils/weekFlow.js");
  const WP = req("src/utils/worldPlayers.js");
  const RT = req("src/utils/retirement.js");
  const mine = (s) => s.teams.find((t) => t.id === s.playerTeam);

  // ── Club Office slots ─────────────────────────────────────────────────────
  console.log("== Club Office: slots grow with the offices");
  const lv = (n) => ({ facilities: { commercialDept: { level: n } } });
  const caps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => EV.slotCapacity(lv(n)));
  ok(caps[0] === 2 && caps[9] === 6 && caps.every((c, i) => i === 0 || c >= caps[i - 1]), `slots by level: ${caps.join(" ")}`);
  ok(EV.slotCapacity({}) === 2, "old saves (no facilities): 2 slots");
  ok(EV.nextSlotLevel(lv(1)) === 4 && EV.nextSlotLevel(lv(10)) === null, "the next level that adds a slot");
  ok(EV.paSlots(lv(1)) === 1 && EV.paSlots(lv(10)) === 2, "the PA's share grows too (1 → 2)");

  let s = await h.career("Premier League", "Everton");
  const wk = s.currentWeek;
  const book = (st, id, by = "you", label) => ({ ...st, calendar: { ...(st.calendar || EV.createCalendar()), bookings: [...((st.calendar || {}).bookings || []), { id, eventId: label ? "business" : "pubCollection", label, season: st.currentSeason, week: wk, by, status: "booked", bookedWeek: wk }] } });
  let b = book(book(s, "b1", "pa"), "b2", "you", "Interview: J. Smith");
  ok(EV.weekSlotsFree(b) === 0, "level 1: two bookings fill the week");
  const big = { ...b, facilities: { ...(b.facilities || {}), commercialDept: { ...(b.facilities?.commercialDept || {}), level: 10 } } };
  ok(EV.weekSlotsFree(big) === 4, "fully built offices: 4 still free");
  const use = EV.weekSlotUse(b);
  ok(use.length === 2 && use.some((u) => u.by === "pa" && /PA/.test(u.byLabel)) && use.some((u) => u.name === "Interview: J. Smith" && u.kind === "Office"), `slot explainer lists what's using them (${use.map((u) => `${u.name} by ${u.byLabel}`).join("; ")})`);
  const office = src("src/screens/ClubOfficeScreen.js");
  const house = src("src/screens/ClubhouseScreen.js");
  const sheet = src("src/components/SlotsExplainer.js");
  ok(!/CHAIRMAN_SLOTS/.test(office + house) && /SlotsButton/.test(office) && /SlotsButton/.test(house), "Club Office and Clubhouse use the tappable slot counter (no fixed 2)");
  ok(/weekSlotUse/.test(sheet) && /Modal/.test(sheet) && /slots-sheet/.test(sheet) && /nextSlotLevel/.test(sheet), "…which opens a sheet: what's using each slot and what the next office level adds");

  // ── The assistant handles contracts ──────────────────────────────────────
  console.log("== the assistant manager handles renewals");
  const sL = W.getSeasonLength(s);
  const picks = [...mine(s).players].filter((p) => !p.isLoan && p.position !== "GK").sort((a, b) => b.overall - a.overall);
  const exp = [picks[0], picks[4], picks[12], picks[picks.length - 2], picks[picks.length - 1]].map((p) => p.id);
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, players: t.players.map((p) => (exp.includes(p.id) ? { ...p, contract: 1, morale: 70, retiring: undefined, age: p.id === exp[4] ? 33 : p.age } : { ...p, contract: Math.max(2, p.contract || 2) })) } : t)) };
  const withAsst = { ...s, staff: { ...(s.staff || {}), assistantManager: { id: "am1", name: "Sam Ward", rating: 82, ability: 82, role: "assistantManager", wage: 20000, contract: 2 } } };
  ok(!C.assistantHandlesContracts(withAsst), "off by default");
  let on = gs.gameReducer(withAsst, { type: A.SET_ASSISTANT_CONTRACTS, payload: { on: true } });
  ok(C.assistantHandlesContracts(on) && on.settings.assistantContracts === true, "SET_ASSISTANT_CONTRACTS turns it on");
  ok(!C.assistantHandlesContracts({ ...on, staff: { ...on.staff, assistantManager: null } }), "…but only with an assistant in the chair");
  const at8 = C.contractsWeek({ ...on, currentWeek: sL - 8 });
  ok(!(at8.mailbox || []).some((m) => m.data?.kind === "contracts"), "no eight-week mail: the assistant has it");
  const at2 = C.contractsWeek({ ...at8, currentWeek: sL - C.ASSISTANT_RENEW_WEEKS_LEFT });
  const am = (at2.mailbox || []).find((m) => m.data?.kind === "contracts");
  const renewed = mine(at2).players.filter((p) => exp.includes(p.id) && p.contract > 1);
  const skipped = am?.data?.players || [];
  console.log(`  mail: "${am?.subject}"\n  ${am?.body.split("\n").slice(0, 12).join("\n  ")}`);
  ok(!!am && am.data.by === "assistant" && am.data.essential, "two weeks before the end: the assistant's mail (important)");
  ok(renewed.some((p) => p.id === exp[0]), "the best player is renewed");
  ok(renewed.every((p) => p.contractTalk?.by === "assistant") && renewed.every((p) => p.wage >= s.teams.find((t) => t.id === s.playerTeam).players.find((x) => x.id === p.id).wage), "renewed on terms the assistant talked down (never below his wage)");
  ok(skipped.length > 0 && skipped.every((r) => r.reason) && am.requiresReply && am.choices?.length === 2, `skipped ${skipped.length}, each with a reason, and a choice to renew them or let them go`);
  ok(renewed.length + skipped.length === exp.length, "every expiring deal is either renewed or named as skipped");
  ok(mine(at2).players.filter((p) => exp.includes(p.id)).every((p) => p.contractTalk?.season === at2.currentSeason), "everyone was told");
  ok(C.contractsWeek(at2) === at2, "once a season");
  const keepAll = gs.gameReducer(at2, { type: A.ANSWER_MAIL, payload: { id: am.id, answer: "Renew the players he skipped" } });
  const willingSkipped = skipped.filter((r) => r.willing).map((r) => r.id);
  ok(willingSkipped.every((id) => mine(keepAll).players.find((p) => p.id === id).contract > 1), "answering 'renew the players he skipped' renews them");
  const letGo = gs.gameReducer(at2, { type: A.ANSWER_MAIL, payload: { id: am.id, answer: "Let them go" } });
  ok(skipped.every((r) => mine(letGo).players.find((p) => p.id === r.id).contract === 1), "'let them go' leaves them to run out");
  ok(!/undefined|NaN/.test(am.body + am.subject), "mail text is clean");
  const tm = src("src/screens/TeamManagementScreen.js");
  ok(/contracts-assistant-toggle/.test(tm) && /SET_ASSISTANT_CONTRACTS/.test(tm), "toggle in the squad's contracts tab");

  // ── The world ages ────────────────────────────────────────────────────────
  console.log("== the whole world ages (database rows)");
  const rows = await h.q("SELECT * FROM players ORDER BY player_id LIMIT 6000");
  WP.resetWorldContext();
  ok(WP.worldRows(rows) === rows, "a new career (no years): the database as it is");
  const ctx = WP.setWorldContext({ playerTeam: "x", currentSeason: 4, lastAgedYear: 2028 });
  ok(ctx.years === 3 && ctx.season === 4, `season 4 after three New Years: ${ctx.years} years`);
  const aged = WP.worldRows(rows, { keepRetired: true });
  const byId = new Map(rows.map((r) => [r.player_id, r]));
  const alive = aged.filter((r) => r.retired_season == null);
  ok(alive.every((r) => r.age === byId.get(r.player_id).age + 3), "everyone still playing is three years older");
  const young = alive.filter((r) => byId.get(r.player_id).age <= 20 && byId.get(r.player_id).potential >= byId.get(r.player_id).overall + 8);
  const old = alive.filter((r) => byId.get(r.player_id).age >= 32);
  const avgD = (list) => list.reduce((n, r) => n + r.overall - byId.get(r.player_id).overall, 0) / Math.max(1, list.length);
  ok(young.length > 20 && avgD(young) > 3, `young prospects improve (avg +${avgD(young).toFixed(1)} over 3 years, ${young.length} players)`);
  ok(old.length > 20 && avgD(old) < -2, `veterans decline (avg ${avgD(old).toFixed(1)})`);
  ok(alive.every((r) => r.overall <= Math.max(byId.get(r.player_id).potential, byId.get(r.player_id).overall) || r.overall <= byId.get(r.player_id).overall), "growth never passes potential");
  const valued = alive.filter((r) => byId.get(r.player_id).value_eur > 0 && r.overall !== byId.get(r.player_id).overall);
  ok(valued.length > 100 && valued.some((r) => r.value_eur !== byId.get(r.player_id).value_eur), "values move with the overall");
  ok(JSON.stringify(WP.worldRows(rows, { keepRetired: true })) === JSON.stringify(aged), "deterministic: the same rows every time");
  const gone = aged.filter((r) => r.retired_season != null);
  ok(gone.length > 30 && gone.every((r) => r.age >= 34), `${gone.length} veterans have retired (all 34+)`);
  const filtered = WP.worldRows(rows);
  ok(filtered.length < aged.length && filtered.every((r) => !WP.isWorldRetired(r)), "retired players leave the database reads (market, squads, call-ups)");
  WP.setWorldContext({ playerTeam: "x", currentSeason: 3, lastAgedYear: 2028 }); // season 3, after January
  ok(gone.some((r) => r.retired_season === 3) && WP.worldRows(rows).some((r) => r.retired_season === 3), "this season's retirees still play it out (season 3)");
  WP.setWorldContext({ playerTeam: "x", currentSeason: 4, lastAgedYear: 2028 });
  ok(!WP.worldRows(rows).some((r) => r.retired_season === 3), "…and are gone the season after");
  const first = WP.ageDbRow(byId.get(gone[0].player_id), 1);
  ok(first.age === byId.get(gone[0].player_id).age + 1, "one year at a time: the same player a year in");

  console.log("== world retirees come back a season later");
  const asMarket = gone.map((r) => ({ id: String(r.player_id), name: r.short_name, position: r.position, nationality: r.nationality, overall: r.overall, potential: r.potential, age: r.age, pace: r.pace, shooting: r.shooting, passing: r.passing, defending: r.defending, dribbling: r.dribbling, physical: r.physic, teamName: r.team_name, worldRetired: r.retired_season }));
  const lastSeason = asMarket.filter((p) => p.worldRetired === 1);
  ok(lastSeason.length > 0, `${lastSeason.length} retired after season 1`);
  const regens2 = WP.worldRegens(lastSeason, { season: 2 });
  const regens3 = WP.worldRegens(lastSeason, { season: 3 });
  const regens4 = WP.worldRegens(lastSeason, { season: 4 });
  const regens5 = WP.worldRegens(lastSeason, { season: 5 });
  ok(regens2.length === 0 && regens3.length === lastSeason.length && regens4.length === lastSeason.length && regens5.length === 0, `retired after season 1: away in season 2, a free agent in seasons 3-4 (${regens2.length}/${regens3.length}/${regens4.length}/${regens5.length})`);
  ok(regens3.every((r) => r.age >= 18 && r.age <= 21 && r.overall <= 62 && r.teamName === "Free agent" && r.formerOf?.world), "regens are 18-21, modest, free agents");
  ok(regens4.every((r, i) => r.age === regens3[i].age + 1 && r.id === regens3[i].id), "the same regen, a year older, the next season");
  ok(WP.worldRegens(lastSeason, { season: 3, taken: new Set([regens3[0].id]) }).length === lastSeason.length - 1, "a signed regen isn't listed again");
  WP.resetWorldContext();
  ok(RT.REGEN_GAP_SEASONS === 1, "the league's own retirees wait a season too (retirement.js)");

  console.log("== the database layer and its callers");
  for (const f of ["src/utils/database.js", "src/utils/database.web.js"]) {
    const d = src(f);
    ok(/worldRows\(/.test(d) && /worldRow\(/.test(d) && /keepRetired/.test(d), `${path.basename(f)} ages its player reads`);
  }
  ok(/setWorldContext/.test(src("src/context/GameContext.js")) && /resetWorldContext/.test(src("src/screens/LeagueSelectScreen.js")) && /resetWorldContext/.test(src("src/screens/customTeam/squadPool.js")), "the career sets the year; a new career resets it");
  const ts = src("src/screens/TransferScreen.js");
  ok(/worldRegens\(/.test(ts) && /keepRetired: true/.test(ts) && /worldRetired/.test(ts), "the market drops the world's retirees and lists their regens");

  // ── UT: real names at walkouts, listing odds ──────────────────────────────
  console.log("== Ultimate Team");
  const U = req("src/ultimate/utCore.js");
  const card = U.fictionalizeCard({ uid: "c1", pid: "1", name: "Real Name", club: "Real Club", nat: "England", ovr: 88 });
  ok(card.name !== "Real Name" && U.realNameCard(card).name === "Real Name" && U.realNameCard(card).club === "Real Club", "licensed view restores the real names");
  const ctxSrc = src("src/ultimate/UTContext.js");
  const scr = src("src/ultimate/UltimateTeamScreen.js");
  const po = src("src/ultimate/PackOpening.js");
  const wo = src("src/ultimate/Walkout.js");
  ok(/showCard/.test(ctxSrc) && /cards\.map\(showCard\)/.test(scr), "pack openings show the licensed names (the walkout had the look-alikes)");
  ok(/getTeamBrandingRows/.test(ctxSrc) && /clubLogo/.test(scr) && /logoUrl=\{clubLogo/.test(po) && /walkout-crest-logo/.test(wo), "…and the real club crest in the walkout");

  // ── Squad: the year badge has its own row ─────────────────────────────────
  const sq = src("src/screens/SquadScreen.js");
  const yb = (sq.match(/yearBadge: \{[^}]*\}/) || [""])[0];
  ok(!!yb && !/position: "absolute"/.test(yb) && /alignSelf: "flex-start"/.test(yb), "squad: the year/overall badge sits above the name in the row's flow (not overlaid)");
  const iBadge = sq.indexOf("squad-year-");
  const iName = sq.indexOf("<Text style={styles.name}");
  ok(iBadge > 0 && iName > iBadge, "…before the name row");

  console.log(fails ? `\n${fails} FAIL` : "\nall round 14 checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
