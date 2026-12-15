// Club office slice: facility upgrade state, hiring highlights/comparison,
// sponsor fan traits and key-staff departures.
const h = require("./h.js");
const gs = h.req("src/utils/gameState.js");
const CS = h.req("src/utils/clubSystems.js");
const CO = h.req("src/utils/construction.js");
const SP = h.req("src/utils/sponsors.js");
const FA = h.req("src/utils/fans.js");
const DY = h.req("src/utils/dynamics.js");
const A = gs.gameActions;
const R = gs.gameReducer;

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log("  FAIL", msg); } };
const team = (s) => s.teams.find((t) => t.id === s.playerTeam);
const avgMorale = (s) => { const p = team(s).players; return p.reduce((a, x) => a + (x.morale ?? 75), 0) / p.length; };

(async () => {
  let s = await h.career("Premier League", "Tottenham");
  s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: 400_000_000 } : t)) };

  console.log("== facilities: upgrade state");
  ok(CO.facilityStatus(s, "stadium") === null, "stadium has no facility status (own builder)");
  const before = CO.facilityStatus(s, "medicalCentre");
  ok(before && !before.upgrading && Number.isFinite(before.cost), "medical centre upgradable");
  s = R(s, { type: A.UPGRADE_FACILITY, payload: { key: "medicalCentre" } });
  const during = CO.facilityStatus(s, "medicalCentre");
  ok(during.upgrading && during.upgrading.toLevel === before.level + 1, "upgrade in progress after UPGRADE_FACILITY");
  ok(during.upgrading.weeksLeft >= 1, `weeks left shown (${during.upgrading.weeksLeft})`);
  ok(during.level === before.level, "level only counts once the work is done");
  const b1 = team(s).budget;
  const s2 = R(s, { type: A.UPGRADE_FACILITY, payload: { key: "medicalCentre" } });
  ok(team(s2).budget === b1, "second upgrade while building is refused (no double charge)");
  // A facility with no building yet: first build costs buildCost, needs a free plot
  const noGround = { ...s, ground: { ...s.ground, plots: s.ground.plots.filter((p) => p.building?.type !== "fanShop").map((p) => (p.building ? p : { ...p, owned: false })) } };
  const shop = CO.facilityStatus(noGround, "fanShop");
  ok(shop && shop.level === 0 && shop.noPlot, "unbuilt facility with nowhere to go reports noPlot");

  console.log("== hiring highlights & comparison");
  ok(CS.staffComparison(3, 3).key === "same", "same stars → same");
  ok(CS.staffComparison(3.5, 3).key === "same", "+½ star → about the same");
  ok(CS.staffComparison(2.5, 3).key === "same", "−½ star → about the same");
  ok(CS.staffComparison(4, 3).key === "better", "+1 star → better");
  ok(CS.staffComparison(2, 3).key === "worse", "−1 star → worse");
  ok(CS.staffComparison(3, 0) === null, "nobody in the chair → no comparison");
  const staff = { physio: { name: "X" } };
  ok(CS.candidateHighlight({ role: "scout", offer: {}, interviewed: true }, staff) === "offered", "offer beats interview");
  ok(CS.candidateHighlight({ role: "scout", interviewed: true }, staff) === "interviewed", "interviewed → blue");
  ok(CS.candidateHighlight({ role: "scout", interviewing: { week: 1 } }, staff) === "interviewed", "booked interview → blue");
  ok(CS.candidateHighlight({ role: "scout" }, staff) === "empty", "fills an empty chair → orange");
  ok(CS.candidateHighlight({ role: "physio" }, staff) === null, "filled chair, no contact → none");

  console.log("== sponsor fan traits");
  ok(SP.sponsorTrait({ name: "Crown Bet" })?.tone === -1, "betting firm is negative (old deal, no fanTrait field)");
  ok(SP.sponsorTrait({ name: "Harbour Brewery" })?.tone === 1, "local brewery is positive");
  ok(SP.sponsorTrait({ name: "NovaBank" }) === null, "most firms have no trait");
  ok(SP.sponsorTrait({ name: "Crown Bet", fanTrait: null }) === null, "explicit null trait wins");
  const traitBrands = SP.BRANDS.filter(([n]) => SP.BRAND_TRAITS[n]).length;
  ok(traitBrands > 0 && traitBrands < SP.BRANDS.length / 3, `only some brands have traits (${traitBrands}/${SP.BRANDS.length})`);
  ok(Math.abs(SP.traitWeekly({ name: "Crown Bet", slot: "shirt" }).perWeek) > Math.abs(SP.traitWeekly({ name: "Crown Bet", slot: "board_1" }).perWeek), "shirt reaches more fans than a board");
  for (let i = 0; i < 40; i++) {
    const o = SP.generateSlotOffer(s, "shirt");
    if ((SP.BRAND_TRAITS[o.name] || null) !== o.fanTrait) { ok(false, `offer carries its brand trait (${o.name})`); break; }
  }
  const shirtDeal = (name) => ({ id: `sp_${name}`, slot: "shirt", name, pay: "weekly", amount: 100000, seasons: 2, seasonsLeft: 2 });
  const base = { ...s, sponsors: (s.sponsors || []).filter((d) => d.slot !== "shirt") };
  const plain = FA.weeklyFans(base, s.currentWeek);
  const bad = FA.weeklyFans({ ...base, sponsors: [...base.sponsors, shirtDeal("Crown Bet")] }, s.currentWeek);
  const good = FA.weeklyFans({ ...base, sponsors: [...base.sponsors, shirtDeal("Harbour Brewery")] }, s.currentWeek);
  ok(bad.segments.families.mood < plain.segments.families.mood, "betting shirt sponsor lowers families' mood");
  ok(good.segments.core.mood > plain.segments.core.mood, "local brewery raises core fans' mood");
  ok(bad.drivers.some((d) => /Crown Bet/.test(d.label) && d.delta < 0), "fans' 'why' list names the sponsor");
  // Signing through the reducer mentions the trait in the mail
  const offer = { ...SP.generateSlotOffer(s, "sleeve"), name: "Apex Energy", fanTrait: "fossil" };
  let s3 = { ...s, sponsors: (s.sponsors || []).filter((d) => d.slot !== "sleeve"), sponsorOffers: [offer] };
  s3 = R(s3, { type: "SIGN_SPONSOR_OFFER", payload: { offerId: offer.id } });
  ok((s3.sponsors || []).some((d) => d.slot === "sleeve" && d.fanTrait === "fossil"), "signed deal keeps its trait");
  ok(/grumble/.test(s3.mailbox[0]?.body || ""), "signing mail warns about the fans");

  console.log("== key staff departures");
  const season = s.currentSeason || 1;
  const keyAm = { ...(s.staff.assistantManager || {}), name: "Ada Keyes", role: "assistantManager", rating: 86, hiredSeason: season - 3, wage: 20000, contract: 1 };
  const meh = { ...(s.staff.scout || {}), name: "Sam Plain", role: "scout", rating: 50, hiredSeason: season, wage: 5000, contract: 1 };
  ok(DY.keyStaffInfo(s, keyAm, "assistantManager"), "4½★ long-serving assistant manager is key");
  ok(!DY.keyStaffInfo(s, meh, "scout"), "a new 1★ scout isn't key");
  ok(!DY.keyStaffInfo(s, { ...keyAm, rating: 50, hiredSeason: season }, "assistantManager"), "a new low-rated assistant isn't key");
  let k = { ...s, staff: { ...s.staff, assistantManager: keyAm, scout: meh } };
  const fans0 = k.fans.segments.core.mood;
  const mor0 = avgMorale(k);
  const mails0 = k.mailbox.length;
  let k1 = R(k, { type: "FIRE_STAFF", payload: { role: "assistantManager" } });
  ok(!k1.staff.assistantManager, "assistant released");
  ok(k1.fans.segments.core.mood < fans0, `fans unhappy (${fans0} → ${k1.fans.segments.core.mood})`);
  ok(avgMorale(k1) < mor0, `squad morale down (${mor0.toFixed(1)} → ${avgMorale(k1).toFixed(1)})`);
  ok(k1.mailbox.length > mails0 && k1.mailbox.some((m) => /^mail_keystaff_/.test(m.id)), "mail explains it");
  let k2 = R(k, { type: "FIRE_STAFF", payload: { role: "scout" } });
  ok(!k2.mailbox.some((m) => /^mail_keystaff_/.test(m.id)) && k2.fans.segments.core.mood === fans0, "non-key release: no fan/morale hit");
  // Replacing: a clearly better replacement softens the blow
  const full = DY.staffDepartureImpact(k, keyAm, "assistantManager");
  const soft = DY.staffDepartureImpact(k, keyAm, "assistantManager", { replacement: { rating: 99 } });
  ok(soft.fans < full.fans, "better replacement softens the fans' reaction");
  const cand = { ...keyAm, id: "cand_x", name: "Newt Hire", rating: 60, hiredSeason: undefined, inherited: false };
  let k3 = R(k, { type: "HIRE_STAFF", payload: { candidate: cand } });
  ok(k3.staff.assistantManager?.name === "Newt Hire", "replacement hired");
  ok(k3.mailbox.some((m) => /^mail_keystaff_/.test(m.id) && /Replacing/.test(m.subject)), "replacing key staff sends a mail");
  ok(k3.fans.segments.core.mood < fans0, "replacing key staff lowers fan mood");
  // Old saves: staff without hiredSeason don't crash
  ok(DY.staffDepartureImpact({ currentSeason: 3 }, { name: "Old", rating: 90 }, "headCoach")?.fans > 0, "old staff without hiredSeason handled");

  console.log(fails ? `\n${fails} CLUB OFFICE CHECK(S) FAILED` : "\nALL CLUB OFFICE CHECKS PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
