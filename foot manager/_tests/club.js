// Club systems end-to-end: ground builder, stands, sponsors, fans, staff over a full season.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const GB = h.req("src/utils/groundBuilder.js");
const SP = h.req("src/utils/sponsors.js");
const FA = h.req("src/utils/fans.js");
const CS = h.req("src/utils/clubSystems.js");
const SS = h.req("src/utils/staffSystem.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log("  FAIL", msg); } };
const team = (s) => s.teams.find((t) => t.id === s.playerTeam);
const budget = (s) => team(s).budget;
const cap = (s) => CS.getStadiumCapacity(s.stadium);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
function scanNaN(obj, path = "", out = []) {
  if (out.length > 5) return out;
  if (typeof obj === "number" && !Number.isFinite(obj)) out.push(path);
  else if (obj && typeof obj === "object") for (const [k, v] of Object.entries(obj)) scanNaN(v, `${path}.${k}`, out);
  return out;
}
const club = (s) => ({ stadium: s.stadium, ground: s.ground, fans: s.fans, sponsors: s.sponsors, staff: s.staff, facilities: s.facilities, finances: s.finances.slice(0, 40), weeklyReport: s.weeklyReport, budget: budget(s) });

// Budget must move exactly by the finance entries logged during a step
let ledgerMismatch = 0;
function step(s, fn, label) {
  const ids = new Set(s.finances.map((f) => f.id));
  const b0 = budget(s);
  const n = fn(s);
  const added = n.finances.filter((f) => !ids.has(f.id)).reduce((a, f) => a + f.amount, 0);
  if (Math.round(budget(n) - b0) !== Math.round(added)) {
    ledgerMismatch++;
    if (ledgerMismatch <= 3) console.log(`  ledger mismatch (${label}): budget ${budget(n) - b0} vs entries ${added}`);
  }
  return n;
}

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 400_000_000 } : t)) };
  console.log("== init");
  ok(s.stadium.v === 2, "stadium migrated to v2");
  ok(s.ground?.plots?.length === 72, "ground has 72 plots (9×9 minus the stadium)");
  ok(s.fans?.base > 10000, "fan base");
  ok(SP.sponsorSlots(s).every((sl) => s.sponsorOffers.some((o) => o.slot === sl.id)), "offers for every slot");
  ok(s.facilities.trainingGround.level === 1, "facility mirror");
  console.log(`  capacity ${cap(s)}, fans ${s.fans.base}, plots owned ${s.ground.plots.filter((p) => p.owned).length}`);

  console.log("== ground builder");
  const free = () => s.ground.plots.filter((p) => p.owned && !p.building);
  let p1 = free()[0];
  let b0 = budget(s);
  s = step(s, (x) => R(x, { type: A.BUILD_ON_PLOT, payload: { plotId: p1.id, type: "bar" } }), "build bar");
  ok(budget(s) === b0 - GB.buildCost("bar"), "bar cost charged");
  ok(s.ground.plots.find((p) => p.id === p1.id).building?.work?.toLevel === 1, "bar under construction");
  const fz = free()[0];
  s = step(s, (x) => R(x, { type: A.BUILD_ON_PLOT, payload: { plotId: fz.id, type: "fanZone" } }), "build fan zone");
  const fz2 = free()[0];
  const before = s;
  s = R(s, { type: A.BUILD_ON_PLOT, payload: { plotId: fz2.id, type: "fanZone" } });
  ok(s === before || countFanZones(s) === 1, "only one fan zone allowed");
  function countFanZones(x) { return GB.countOf(x.ground, "fanZone"); }
  const tgPlot = s.ground.plots.find((p) => p.building?.type === "trainingGround");
  s = step(s, (x) => R(x, { type: A.UPGRADE_BUILDING, payload: { plotId: tgPlot.id } }), "upgrade training ground");
  ok(s.ground.plots.find((p) => p.id === tgPlot.id).building.work?.toLevel === 2, "training ground upgrading");
  s = step(s, (x) => R(x, { type: A.UPGRADE_FACILITY, payload: { key: "medicalCentre" } }), "legacy facility upgrade");
  ok(s.ground.plots.find((p) => p.building?.type === "medicalCentre").building.work?.toLevel === 2, "legacy UPGRADE_FACILITY → building upgrade");
  const kiosk = s.ground.plots.find((p) => p.building?.type === "foodStand");
  s = step(s, (x) => R(x, { type: A.DEMOLISH_BUILDING, payload: { plotId: kiosk.id } }), "demolish");
  ok(!s.ground.plots.find((p) => p.id === kiosk.id).building, "kiosk demolished");
  const locked = s.ground.plots.find((p) => !p.owned);
  s = step(s, (x) => R(x, { type: A.BUY_PLOT, payload: { plotId: locked.id } }), "buy plot");
  ok(s.ground.plots.find((p) => p.id === locked.id).owned, "plot bought");
  s = step(s, (x) => R(x, { type: A.BUILD_ON_PLOT, payload: { plotId: locked.id, type: "museum" } }), "build museum");
  ["toilets", "foodStand", "ticketOffice", "carPark", "hotel", "communityHub", "trainingPitch"].forEach((t) => {
    const f = free()[0];
    if (f) s = step(s, (x) => R(x, { type: A.BUILD_ON_PLOT, payload: { plotId: f.id, type: t } }), `build ${t}`);
  });
  console.log(`  buildings: ${GB.groundBuildings(s.ground).map((b) => `${b.type}${b.work ? "*" : ""}${b.level}`).join(", ")}`);

  console.log("== stand customisation");
  const c0 = cap(s);
  const n0 = s.stadium.stands.north;
  s = step(s, (x) => R(x, { type: A.CUSTOMIZE_STAND, payload: { stand: "north", change: { rows: n0.rows.map((r) => r + 2) } } }), "north rows");
  ok(cap(s) > c0, `capacity grew ${c0} → ${cap(s)}`);
  const w0 = s.stadium.stands.west;
  s = step(s, (x) => R(x, { type: A.CUSTOMIZE_STAND, payload: { stand: "west", change: { tiers: w0.tiers + 1 } } }), "west tier");
  ok(s.stadium.stands.west.tiers === Math.min(3, w0.tiers + 1), "west tier added");
  s = step(s, (x) => R(x, { type: A.CUSTOMIZE_STAND, payload: { stand: "south", change: { roof: "full" } } }), "roof");
  s = step(s, (x) => R(x, { type: A.CUSTOMIZE_STAND, payload: { stand: "south", change: { roofStyle: "cantilever" } } }), "roof style");
  s = step(s, (x) => R(x, { type: A.CUSTOMIZE_STAND, payload: { stand: "east", change: { seatColor: "#FFFFFF", seatColor2: "#132257", pattern: "stripes" } } }), "seats");
  for (const [st, e] of [["north", "bigScreen"], ["west", "execBoxes"], ["east", "banners"], ["east", "safeStanding"], ["south", "scoreboard"], ["south", "familySection"]]) {
    s = step(s, (x) => R(x, { type: A.CUSTOMIZE_STAND, payload: { stand: st, change: { extra: e, on: true } } }), e);
    ok(s.stadium.stands[st].extras[e] === true, `${e} on ${st}`);
  }
  s = step(s, (x) => R(x, { type: A.TOGGLE_CORNER, payload: { corner: "ne" } }), "corner");
  ok(s.stadium.corners.ne && s.stadium.cornerSeats > 0, "corner filled");
  s = step(s, (x) => R(x, { type: A.SET_STADIUM_OPTION, payload: { option: "floodlights", value: "broadcast" } }), "floodlights");
  const look = GB.getMatchLook(s.stadium, s);
  ok(look.roof === false || look.roof === true, "look.roof");
  ok(look.tiers >= 2 && isNum(look.standHeight) && look.seatColor, "look fed from stands");
  ok(look.floodlights === 4, "floodlights in look");
  console.log(`  capacity ${cap(s)}, look ${JSON.stringify(look)}`);

  console.log("== sponsors");
  const slots = ["shirt", "kit", "sleeve", "stadiumNaming", "stand_north", "stand_east", "board_1", "board_2", "matchday", "training"];
  for (const sl of slots) {
    const offer = s.sponsorOffers.find((o) => o.slot === sl);
    s = step(s, (x) => R(x, { type: A.SIGN_SPONSOR_OFFER, payload: { offerId: offer.id } }), `sign ${sl}`);
    ok(s.sponsors.some((d) => d.slot === sl), `signed ${sl}`);
    ok(!s.sponsorOffers.some((o) => o.slot === sl), `offers cleared for ${sl}`);
  }
  ok(SP.stadiumDisplayName(s).endsWith("Stadium") && SP.stadiumDisplayName(s) !== `${team(s).name} Stadium`, "stadium naming applied");
  ok((GB.getMatchLook(s.stadium, s).boardColors || []).length === 2, "board colours in match look");
  s = step(s, (x) => R(x, { type: A.END_SPONSOR, payload: { slot: "board_2" } }), "end board_2");
  ok(!s.sponsors.some((d) => d.slot === "board_2"), "board_2 ended");

  console.log("== staff");
  ok(Object.keys(s.staff || {}).length === 6, `a new club starts with its six inherited staff (${Object.keys(s.staff || {}).join(",")})`);
  s = { ...s, staff: {} }; // measure hiring from an empty office
  const acc0 = CS.getScoutAccuracy(s);
  const unit0 = SP.sponsorUnit(s);
  for (const role of ["headCoach", "scout", "physio", "attackCoach", "defenceCoach", "commercialManager", "groundsman", "stadiumManager", "youthCoach", "analyst", "financialManager"]) {
    let c = s.staffMarket.find((m) => m.role === role);
    if (!c) { s = R(s, { type: A.REFRESH_STAFF_MARKET }); c = s.staffMarket.find((m) => m.role === role); }
    const best = s.staffMarket.filter((m) => m.role === role).sort((a, b) => b.rating - a.rating)[0];
    s = step(s, (x) => R(x, { type: A.HIRE_STAFF, payload: { candidate: best } }), `hire ${role}`);
    ok(s.staff[role]?.id === best.id, `hired ${role} (${best.rating}, ${CS.staffStars(best.rating)}★, ${best.wage}/wk)`);
  }
  ok(CS.getScoutAccuracy(s) > acc0, `scout accuracy ${acc0.toFixed(2)} → ${CS.getScoutAccuracy(s).toFixed(2)}`);
  ok(SP.sponsorUnit(s) > unit0, "commercial manager improves sponsor offers");
  const r0 = s.staff.scout.rating;
  s = step(s, (x) => R(x, { type: A.STAFF_COURSE, payload: { role: "scout" } }), "course");
  ok(s.staff.scout.rating > r0 || r0 >= 99, `course ${r0} → ${s.staff.scout.rating}`);
  const again = R(s, { type: A.STAFF_COURSE, payload: { role: "scout" } });
  ok(again.staff.scout.rating === s.staff.scout.rating, "course cooldown");
  s = step(s, (x) => R(x, { type: A.STAFF_RENEW, payload: { role: "headCoach" } }), "renew");
  ok(s.staff.headCoach.contract === 3, "renewed contract");
  s = step(s, (x) => R(x, { type: A.FIRE_STAFF, payload: { role: "analyst" } }), "fire");
  ok(!s.staff.analyst, "analyst released");
  ok(SS.getMatchPrepBoost(s) > 0, "match prep boost");
  ok(GB.getMatchLook(s.stadium, s).pitchQuality >= 1, "pitch quality");
  ok(scanNaN(club(s)).length === 0, `no NaN after setup ${scanNaN(club(s))}`);

  console.log("== season 1");
  let homeWeeks = 0, awayWeeks = 0, homePayOk = 0, homePayBad = 0, weeklyPayWeeks = 0, weeks = 0;
  const moods0 = JSON.stringify(s.fans.segments);
  let ended = false;
  let tgDone = false;
  while (!ended && weeks < 60) {
    const wk = s.currentWeek;
    const season = s.currentSeason;
    const ids = new Set(s.finances.map((f) => f.id));
    let r;
    s = step(s, (x) => (r = h.playWeek(x)).s, `week ${wk}`);
    ended = r.ended;
    weeks++;
    const added = s.finances.filter((f) => !ids.has(f.id));
    // Weekly kit deals can be paid all up front, or a sponsor can miss a week
    // (the tick runs as the new week): only expect the line when something is due.
    const kitDue = SP.weeklySponsorPayments(s).some((x) => x.amount > 0);
    const homeMatch = s.matches.some((m) => m.week === wk && m.played && m.homeTeam === s.playerTeam);
    const homeSponsor = added.filter((f) => f.type === "sponsor" && f.matchId != null);
    const kitPay = added.filter((f) => f.type === "sponsor" && /Shirt & kit/.test(f.description));
    // A week can hold both a league game and a cup tie, so compare against the
    // number of home fixtures actually played rather than assuming one.
    const homePlayed = s.matches.filter((m) => m.week === wk && m.played && m.homeTeam === s.playerTeam).length;
    const matchdayEntries = added.filter((f) => f.type === "matchday").length;
    if (homeMatch) { homeWeeks++; if (homeSponsor.length >= homePlayed && matchdayEntries >= homePlayed) homePayOk++; else homePayBad++; }
    else { awayWeeks++; if (homeSponsor.length || matchdayEntries) homePayBad++; }
    if (!ended) { if (kitDue ? kitPay.length === 1 : kitPay.length === 0) weeklyPayWeeks++; }
    if (!tgDone && s.facilities.trainingGround.level === 2) tgDone = true;
    const nan = scanNaN(club(s));
    if (nan.length) { ok(false, `NaN in week ${wk}: ${nan.join(",")}`); break; }
    if (wk === 10 && season === 1) {
      // Mid-season tweaks: promo + pricier tickets, upgrade the new bar
      s = R(s, { type: A.SET_TICKETING, payload: { mode: "manual", price: 90, promo: "kids" } });
      const bar = s.ground.plots.find((p) => p.building?.type === "bar" && !p.building.work);
      if (bar) s = step(s, (x) => R(x, { type: A.UPGRADE_BUILDING, payload: { plotId: bar.id } }), "upgrade bar");
    }
    if (wk === 20) s = R(s, { type: A.SET_TICKETING, payload: { mode: "auto", promo: "none" } });
  }
  ok(ended, "season ended");
  console.log(`  ${weeks} weeks, home ${homeWeeks}, away ${awayWeeks}; home-pay ok ${homePayOk}, bad ${homePayBad}; weekly kit pay ${weeklyPayWeeks}`);
  ok(homeWeeks >= 15 && homePayBad === 0 && homePayOk === homeWeeks, "home sponsors + gate only at home matches");
  ok(weeklyPayWeeks >= weeks - 2, "shirt sponsors paid every week");
  ok(tgDone, "training ground construction finished");
  ok(GB.groundBuildings(s.ground).every((b) => !b.work), `construction completes (${GB.groundBuildings(s.ground).filter((b) => b.work).map((b) => `${b.type}:${b.work.weeksLeft}`)})`);
  const att = s.fans.attendance.filter((a) => a.season === 1);
  ok(att.length >= homeWeeks, `attendance records ${att.length} for ${homeWeeks} home weeks`);
  const badSum = att.filter((a) => {
    const sum = a.reasons.reduce((x, r) => x + r.value, 0);
    return Math.abs(sum - a.attendance) > a.attendance * 0.03 + 50;
  });
  ok(badSum.length === 0, `reasons add up to attendance (${badSum.length} off)`);
  ok(att.every((a) => a.attendance > 0 && a.attendance <= a.capacity), "attendance within capacity");
  const promoGame = att.find((a) => a.promo === "kids");
  ok(!!promoGame && promoGame.reasons.some((r) => r.key === "promo"), "promotion shows in breakdown");
  ok(JSON.stringify(s.fans.segments) !== moods0, "moods changed");
  ok(s.fans.moodHistory.filter((m) => m.season === 1).length >= weeks - 2, "mood history per week");
  const lastWeekly = s.weeklyReport;
  ok(lastWeekly.costs.lines.some((l) => l.label === "Staff Wages"), "staff wages in weekly costs");
  ok(lastWeekly.costs.lines.some((l) => l.label === "Ground upkeep"), "ground upkeep in weekly costs");
  console.log(`  avg attendance ${Math.round(att.reduce((a, x) => a + x.attendance, 0) / att.length)} / ${cap(s)}; fan base ${s.fans.base}; moods ${JSON.stringify(s.fans.segments)}`);
  console.log(`  sample reasons: ${att[att.length - 1].reasons.map((r) => `${r.label} ${r.value}`).join(" | ")}`);

  console.log("== season rollover");
  const sp0 = s.sponsors.map((x) => [x.slot, x.seasonsLeft]);
  const staff0 = Object.fromEntries(Object.entries(s.staff).map(([k, v]) => [k, v.contract]));
  const acadIds = new Set((team(s).academyPlayers || []).map((p) => p.id));
  s = step(s, (x) => R(x, { type: A.ADVANCE_SEASON }), "advance season");
  ok(s.currentSeason === 2, "season 2");
  ok(s.fans.seasons?.some((x) => x.season === 1 && x.homeGames === att.length), "fan season summary");
  sp0.forEach(([slot, left]) => ok(left > 1 ? s.sponsors.find((x) => x.slot === slot)?.seasonsLeft === left - 1 : !s.sponsors.some((x) => x.slot === slot), `sponsor ${slot} contract ${left} → ${s.sponsors.find((x) => x.slot === slot)?.seasonsLeft ?? "expired"}`));
  Object.entries(staff0).forEach(([role, c]) => ok(c > 1 ? s.staff[role]?.contract === c - 1 : !s.staff[role], `staff ${role} contract`));
  const intake = (team(s).academyPlayers || []).filter((p) => !acadIds.has(p.id));
  if (s.staff.youthCoach || staff0.youthCoach) ok(intake.length === 0 || intake.every((p) => p.youthCoachBoost > 0), `youth coach boosted ${intake.length} intake players`);
  for (let i = 0; i < 4; i++) {
    const r = h.playWeek(s);
    s = step(s, () => r.s, `s2 week ${i}`);
  }
  ok(s.currentWeek >= 4, "season 2 progressed");
  ok(scanNaN(club(s)).length === 0, "no NaN in season 2");

  console.log("== legacy save migration");
  const old = { ...s, stadium: CS.createDefaultStadium(), ground: undefined, fans: undefined, clubMeta: undefined, sponsors: [{ id: "x", type: "shirt", name: "NovaBank", weeklyAmount: 100000, seasons: 2 }, { id: "y", type: "stadium", name: "Apex Energy", weeklyAmount: 150000, seasons: 1 }], sponsorOffers: [{ id: "o", type: "sleeve", weeklyAmount: 1 }], version: 1 };
  delete old.ground; delete old.fans; delete old.clubMeta;
  const loaded = R(gs.initialGameState, { type: A.LOAD_GAME, payload: JSON.parse(JSON.stringify(old)) });
  ok(loaded.stadium.v === 2 && loaded.ground && loaded.fans, "old save migrated");
  ok(loaded.sponsors.every((x) => x.slot && x.pay), "old sponsors migrated");
  ok(loaded.sponsors.find((x) => x.slot === "stadiumNaming")?.pay === "home", "stadium naming pays at home");
  ok(loaded.sponsorOffers.every((o) => o.slot), "old offers regenerated");
  const custom = { ...old, stadium: { ...CS.createDefaultStadium(), stands: { north: { level: 4, seats: 9800 }, south: { level: 1, seats: 6000 }, east: { level: 1, seats: 4500 }, west: { level: 1, seats: 4500 } }, roof: "full" } };
  const l2 = R(gs.initialGameState, { type: A.LOAD_GAME, payload: JSON.parse(JSON.stringify(custom)) });
  ok(CS.getStadiumCapacity(l2.stadium) >= 24800 && l2.stadium.stands.north.roof === "full", `customised old stadium kept (${CS.getStadiumCapacity(l2.stadium)})`);

  ok(ledgerMismatch === 0, `budget matches the ledger (${ledgerMismatch} mismatches)`);
  console.log(fails ? `\n${fails} FAILURE(S)` : "\nALL CLUB CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error("EXCEPTION", e); process.exit(2); });
