/**
 * clubReducer.js — reducer glue for the ground builder, stadium
 * customisation, sponsors, fans and staff.
 *
 *   clubReducer(state, action)  handles CLUB actions (and takes over the
 *                               legacy facility/stand/staff/sponsor actions)
 *   clubHooks(prev, next, action)  runs after every core action: save
 *                               migration, home-match gate money, weekly
 *                               payments/moods/construction, season rollover
 *
 * No imports from gameState.js (it imports us).
 */
import { proLocked } from "./proStatus";
import { STAFF_ROLES, FACILITY_DEFS, formatMoney, staffStars } from "./clubSystems";
import {
  BUILDINGS, buildCost, upgradeCost, buildWeeksFor, canBuild, createGround, migrateGround, facilitiesFromGround, syncGroundFromFacilities,
  tickConstruction, groundEffects, migrateStadium, recomputeStadium, priceStandChange, cornerCost, STAND_DEFS, STAND_KEYS,
  tunnelStand, withTunnel, CORNER_KEYS, stadiumUpkeep, weeklyTrade, MAX_ROWS, quoteStand, withCosmetics, cornerBlock, normalizeStand, buildingName, getStandType,
} from "./groundBuilder";
import { refreshOffers, migrateSponsor, weeklySponsorPayments, homeSponsorPayments, getSlot, getSlotFor, sponsorSlots, dealEveryWeeks, sponsorTrait, generateSlotOffer, sponsorBreakCost } from "./sponsors";
import { applyStaffDeparture, staffDepartureImpact } from "./dynamics";
import { createFans, migrateFans, computeAttendance, weeklyFans, matchdayMoodEffects, seasonFans, fansSentiment, nextHomeMatch, ordinal, weatherFor } from "./fans";
import { isNeutral, neutralVenue, neutralCrowd } from "./venues";
import { generateMarket, hireFee, severance, courseCost, canTakeCourse, renewTerms, applyStaffWeek, boostIntake, candidateFor, enrichCandidate, staffWage, acceptChance, CHARACTERS, ROLE_BUDGET, WANTS, effStars, renewAnswer, raiseLabel, expiredStaffDecision, poachSuitor } from "./staffSystem";
import { staffSnap, sponsorSnap } from "./mailReport";
import { startContract, tickContracts, jobOn, PAYMENT_PLAN, owedOn, crewWeeksLeft, resumeContract, CREW_PATIENCE_WEEKS } from "./construction";
import { growAcademyStats } from "./academy";
import { defaultBudgets, budgetIndex, weeklyBudgetLines, BUDGETS, YOUTH_SPEED, budgetChairEmpty, budgetsForNewChair, presetAmount, winBonusNextGame, winBonusMoraleHit, WIN_BONUS_SETTLE_GAMES } from "./budgets";
import { createPitch, weeklyPitch, kitPrice, PITCH_KIT } from "./pitch";
import { weeklyFollowers, initialFollowers } from "./media";
import { createCalendar, bookEvent, cancelBooking, runWeekEvents, recoverEnergy, paAutoBook, getEvent, weekSlotsFree } from "./events";
import { takeLoan, repayLoan, payLoans, applyGrant, decideGrants, getGrant, loanTerms, usualWeek } from "./finance";
import { gradingStatus, inspectionWeek, stayFine, getSeasonLength, GRADING, groundStats, groundWarningMail } from "./grading";
import { getMailSettings, isMailDelivered } from "./mailSettings";
import { pickLetter, applyLetterEffect, checkPromises, makeTrialist, bumpFans, bumpReputation, choiceCost } from "./letters";
import { choiceBlocks } from "./money";
import { moneyScale, niceMoney, leagueLevel, hash01, leagueWealth, startGradeLevel } from "./clubScale";
import { autoTicketPrice } from "./ticketing";
import { applyRenewChoice } from "./contracts";
import { clubTint } from "./clubTint";
import { syncStaffRelativity, staffMember, staffRating } from "./staffRelativity";
import { housePrice } from "./housePrices";
import { setBuildTarget } from "./groundPlan";
import { renewSeasonKits, newKitsMail, KIT_AUTO_NEW_CAREER } from "./kits";

export const clubActions = {
  BUILD_ON_PLOT: "BUILD_ON_PLOT",
  UPGRADE_BUILDING: "UPGRADE_BUILDING",
  DEMOLISH_BUILDING: "DEMOLISH_BUILDING",
  BUY_PLOT: "BUY_PLOT",
  CUSTOMIZE_STAND: "CUSTOMIZE_STAND",
  TOGGLE_CORNER: "TOGGLE_CORNER",
  SIGN_SPONSOR_OFFER: "SIGN_SPONSOR_OFFER",
  END_SPONSOR: "END_SPONSOR",
  STAFF_COURSE: "STAFF_COURSE",
  STAFF_RENEW: "STAFF_RENEW",
  ANSWER_MAIL: "ANSWER_MAIL",
  START_STAND_JOB: "START_STAND_JOB",
  APPLY_STAND_DRAFT: "APPLY_STAND_DRAFT",
  START_GROUND_JOB: "START_GROUND_JOB",
  CANCEL_CONTRACT: "CANCEL_CONTRACT",
  RESUME_CONTRACT: "RESUME_CONTRACT",
  SET_BUDGET: "SET_BUDGET",
  BUY_PITCH_KIT: "BUY_PITCH_KIT",
  BOOK_EVENT: "BOOK_EVENT",
  CANCEL_BOOKING: "CANCEL_BOOKING",
  TAKE_LOAN: "TAKE_LOAN",
  REPAY_LOAN: "REPAY_LOAN",
  APPLY_GRANT: "APPLY_GRANT",
  SET_GROUND_PLAN: "SET_GROUND_PLAN",
  BOOK_INTERVIEW: "BOOK_INTERVIEW",
  MAKE_STAFF_OFFER: "MAKE_STAFF_OFFER",
  STAFF_EXPIRED_DECISION: "STAFF_EXPIRED_DECISION",
  SET_STADIUM_NAME: "SET_STADIUM_NAME",
  SAVE_SANDBOX_DESIGN: "SAVE_SANDBOX_DESIGN",
  DELETE_SANDBOX_DESIGN: "DELETE_SANDBOX_DESIGN",
  SET_BUILD_TARGET: "SET_BUILD_TARGET", // the saved design the club is building towards (groundPlan.js)
  // In the red at the season's end (insolvency.js): sell a player at once, or move on
  QUICK_SELL: "QUICK_SELL",
  LEAVE_INSOLVENT: "LEAVE_INSOLVENT",
};

/**
 * Sandbox designs: stadium + ground layouts built in the Ground's sandbox,
 * saved under a name so they can be loaded and looked at again. They never
 * touch the real ground. state.sandboxDesigns is absent on older saves.
 */
export const MAX_SANDBOX_DESIGNS = 8;
export const sandboxDesigns = (s) => (Array.isArray(s?.sandboxDesigns) ? s.sandboxDesigns : []);
export function saveSandboxDesign(s, p = {}) {
  if (!p.stadium || !p.ground) return s;
  const list = sandboxDesigns(s);
  const i = p.id ? list.findIndex((d) => d.id === p.id) : -1;
  if (i < 0 && list.length >= MAX_SANDBOX_DESIGNS) return s;
  const name = String(p.name || "").trim().slice(0, 30) || (i >= 0 ? list[i].name : `Design ${list.length + 1}`);
  const design = { id: p.id || `sbx_${Date.now().toString(36)}_${list.length}`, name, stadium: p.stadium, ground: p.ground, season: s.currentSeason || 1, week: s.currentWeek || 1, savedAt: Date.now() };
  return { ...s, sandboxDesigns: i >= 0 ? list.map((d, j) => (j === i ? design : d)) : [design, ...list] };
}
export const deleteSandboxDesign = (s, id) => ({ ...s, buildTarget: s.buildTarget?.id === id ? null : s.buildTarget, sandboxDesigns: sandboxDesigns(s).filter((d) => d.id !== id) });

// Legacy action types this module now owns
const LEGACY = new Set(["UPGRADE_FACILITY", "UPGRADE_STAND", "HIRE_STAFF", "FIRE_STAFF", "REFRESH_STAFF_MARKET", "SIGN_SPONSOR", "REFRESH_SPONSOR_OFFERS"]);
const OWN = new Set(Object.values(clubActions));
export const isClubAction = (type) => OWN.has(type) || LEGACY.has(type);

const absWeek = (s) => (s.currentSeason || 1) * 60 + (s.currentWeek || 1);
const myTeam = (s) => s.teams?.find((t) => t.id === s.playerTeam);
const budgetOf = (s) => myTeam(s)?.budget || 0;
let seq = 0;

/** Move money and log it in state.finances. */
export function pay(s, amount, type, description, extra = {}) {
  amount = Math.round(amount || 0);
  // (developer mode with free building: the club never pays)
  if (!amount || (amount < 0 && s.developer?.on && s.developer.free && !proLocked())) return s;
  const balance = budgetOf(s) + amount;
  seq = (seq + 1) % 100000;
  return {
    ...s,
    teams: s.teams.map((t) => (t.id === s.playerTeam ? { ...t, budget: balance } : t)),
    finances: [
      { id: `fin_${type}_${Date.now()}_${seq}`, type, description, amount, balance, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now(), ...extra },
      ...(s.finances || []),
    ].slice(0, 400),
  };
}

const mail = (s, id, subject, body, type = "general", extra = {}) => ({ id: `${id}_${Date.now()}_${(seq = (seq + 1) % 100000)}`, subject, body, type, read: false, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now(), ...extra });
const addMail = (s, m) => ({ ...s, mailbox: [m, ...(s.mailbox || [])].slice(0, 200) });

const withGround = (s, ground) => ({ ...s, ground, facilities: facilitiesFromGround(ground, s.facilities) });
const setPlot = (ground, plotId, fn) => ({ ...ground, plots: ground.plots.map((p) => (p.id === plotId ? fn(p) : p)) });

// ─────────────────────────────────────────────────────────────────────────────
// Migration
// ─────────────────────────────────────────────────────────────────────────────

/** Staff wages follow the league's money (a third-tier physio isn't on Premier
 *  League pay): 1 at the top, down to 0.25 in the poorest leagues. */
const wageScale = (s) => Math.max(0.25, Math.min(1, moneyScale(s)));
const scaleWage = (c, k) => ({ ...c, wage: Math.max(100, Math.round(((c.wage || 0) * k) / 100) * 100) });
const localCandidate = (s, role, rep) => scaleWage(candidateFor(role, rep), wageScale(s));
const marketFor = (s, n) => (n === undefined ? generateMarket(s) : generateMarket(s, n)).map((c) => scaleWage(c, wageScale(s)));

const STARTER_ROLES = ["assistantManager", "physio", "groundsman", "scout", "fitnessCoach", "youthCoach"];
// The rest of an established club's backroom, most common first
const ESTABLISHED_ROLES = ["headCoach", "commercialManager", "financialManager", "goalkeepingCoach", "analyst", "mediaOfficer", "stadiumManager", "attackCoach", "defenceCoach", "secretary", "welfareOfficer", "pa"];

/**
 * How established the club is, 0 (a small club of a low division) … 1 (a giant
 * of a top flight): reputation and the division it plays in.
 */
export function clubStature(rep = 60, level = 1) {
  return Math.max(0, Math.min(1, (rep - 45) / 45 - (Math.max(1, level) - 1) * 0.18));
}

/** Six staff already at the club when you arrive: ability tracks the club's
 *  reputation and league (about 2–3½ stars), contracts of one or two seasons.
 *  `established` (a job at an existing club, not a new career): more of the
 *  backroom is in place the bigger the club, and better. */
export function starterStaff(s, rep = 60, level = 1, established = false) {
  const out = {};
  const st = clubStature(rep, level);
  const roles = established ? [...STARTER_ROLES, ...ESTABLISHED_ROLES.slice(0, Math.round(2 + st * 10))] : STARTER_ROLES;
  roles.forEach((role, i) => {
    const c = candidateFor(role, rep);
    const target = 46 + (rep - 40) * 0.35 - (level - 1) * 3 + ((i * 7) % 9) - 4 + (established ? st * 10 : 0);
    const rating = Math.round(Math.max(42, Math.min(established ? 88 : 74, target)));
    out[role] = {
      ...enrichCandidate({ ...c, rating, wage: Math.round((staffWage(role, rating) * wageScale(s)) / 100) * 100, contract: 1 + (i % 2) }),
      morale: 62,
      hiredSeason: s.currentSeason || 1,
      hiredWeek: s.currentWeek || 1,
      inherited: true,
    };
  });
  return out;
}

/**
 * An established club's facility levels: the division it plays in and its
 * reputation (a top-flight giant has most of them at 6–8, a small
 * lower-division club 1–2), a little variation per facility.
 */
export function establishedFacilities(team, rep = 60, level = 1) {
  const st = clubStature(rep, level);
  const out = {};
  Object.keys(FACILITY_DEFS).forEach((key) => {
    const wobble = Math.round((hash01(`fac|${team?.id}|${key}`) - 0.5) * 2);
    const lv = Math.round(1 + st * 5.5 + (level <= 1 ? 0.5 : 0)) + wobble;
    out[key] = { level: Math.max(1, Math.min(FACILITY_DEFS[key].maxLevel || 10, lv)) };
  });
  return out;
}

/** Sponsors already on the books of an established club (no signing mails, no lump sums). */
function establishedSponsors(s, st) {
  const slots = sponsorSlots(s)
    .filter((x) => !x.auto || st > 0.55)
    .sort((a, b) => b.mult - a.mult);
  const n = Math.min(slots.length, Math.round(1 + st * 6));
  const deals = [];
  const used = [];
  for (const slot of slots.slice(0, n)) {
    const o = generateSlotOffer(s, slot.id, used);
    used.push(o.name);
    const seasons = 1 + (deals.length % 2);
    deals.push({
      ...o,
      structure: "standard",
      upfrontTotal: 0,
      signingBonus: 0,
      seasons,
      id: `sponsor_${slot.id}_${s.currentSeason}_${deals.length}`,
      type: slot.id,
      seasonsLeft: seasons,
      signedSeason: s.currentSeason,
      signedWeek: s.currentWeek,
      baseCrowd: slot.pay === "home" ? computeAttendance(s, nextHomeMatch(s)).attendance : null,
      upfront: false,
      autoSigned: false,
      inherited: true,
      weeklyAmount: slot.pay === "weekly" ? o.amount : Math.round(o.amount / 2),
    });
  }
  return deals;
}

export function ensureClub(state, { fresh = false, established = false } = {}) {
  if (!state?.playerTeam) return state;
  const team = myTeam(state);
  if (!team) return state;
  const rep = team.reputation ?? 60;
  let s = state;
  const level = leagueLevel(s);
  // A job at an existing club: its facilities are already built up for its stature
  if (fresh && established) s = { ...s, facilities: establishedFacilities(team, rep, level) };
  // The grading a new ground is built to: a real club's ground already meets
  // its own division's and the one above's (it could go up); a club the
  // manager created starts at its own level only (clubScale.js)
  const gl = fresh ? startGradeLevel(s) : level;
  // A tunnel in the grounds (and sandbox designs) from before it was something you build
  if (s.stadium?.v === 2 && !s.stadium.tunnelSet) {
    s = { ...s, stadium: withTunnel(s.stadium) };
    const k = tunnelStand(s.stadium);
    if (k && (s.contracts || []).some((c) => c.target?.standKey === k && c.target.draft))
      s = { ...s, contracts: s.contracts.map((c) => (c.target?.standKey === k && c.target.draft && (c.target.draft.type || "seats") !== "rail" ? { ...c, target: { ...c.target, draft: { ...c.target.draft, extras: { ...(c.target.draft.extras || {}), tunnel: true } } } } : c)) };
  }
  if ((s.sandboxDesigns || []).some((d) => d?.stadium?.v === 2 && !d.stadium.tunnelSet)) s = { ...s, sandboxDesigns: s.sandboxDesigns.map((d) => (d?.stadium ? { ...d, stadium: withTunnel(d.stadium) } : d)) };
  if (!s.stadium || s.stadium.v !== 2) {
    // A new ground's seats are in the club's colours
    const own = fresh && !s.stadium?.seatColor ? { ...(s.stadium || {}), seatColor: clubTint(team.teamColor, team.teamAwayColor), seatColor2: team.teamAwayColor } : s.stadium;
    s = { ...s, stadium: migrateStadium(own, rep, s.facilities, fresh, level, fresh ? GRADING[Math.min(3, gl)]?.capacity || 0 : 0) };
    // An established club already has the lights its league (and the one above) needs
    if (fresh) s = { ...s, stadium: { ...s.stadium, floodlights: gl <= 1 ? "broadcast" : gl === 2 ? "enhanced" : "standard" } };
    if (fresh && gl <= 1) {
      const stands = { ...s.stadium.stands };
      stands.north = { ...stands.north, extras: { ...(stands.north.extras || {}), pressBox: true, boards: true } };
      stands.south = { ...stands.south, extras: { ...(stands.south.extras || {}), awayEnd: true, boards: true } };
      s = { ...s, stadium: recomputeStadium({ ...s.stadium, stands }) };
    }
    // Every ground has at least its main stand covered
    if (fresh && STAND_KEYS.every((k) => (s.stadium.stands[k]?.roof || "none") === "none")) {
      s = { ...s, stadium: recomputeStadium({ ...s.stadium, stands: { ...s.stadium.stands, north: { ...s.stadium.stands.north, roof: "partial" } } }) };
    }
    // ...and enough roof to meet its own league's grading for cover
    if (fresh) {
      const need = GRADING[Math.min(3, gl)]?.covered || 0;
      const order = ["north", "south", "east", "west"];
      for (const roof of ["partial", "full"]) {
        for (const k of order) {
          if (groundStats(s.stadium, s.ground).covered >= need) break;
          const st = s.stadium.stands[k];
          if (!st || getStandType(st.type).id === "rail" || (roof === "partial" && st.roof !== "none") || st.roof === "full") continue;
          s = { ...s, stadium: recomputeStadium({ ...s.stadium, stands: { ...s.stadium.stands, [k]: { ...st, roof } } }) };
        }
      }
    }
    if (fresh && gl === 2) {
      const stands = { ...s.stadium.stands, south: { ...s.stadium.stands.south, extras: { ...(s.stadium.stands.south.extras || {}), awayEnd: true } } };
      s = { ...s, stadium: recomputeStadium({ ...s.stadium, stands }) };
    }
  }
  if (!s.ground) s = withGround(s, createGround(s.facilities, rep, fresh ? gl : level));
  else if ((s.ground.v || 1) < 2) s = { ...s, ground: migrateGround(s.ground, rep) };
  // Fan base sized for the division; a club the manager created starts smaller (fans.js)
  if (!s.fans) s = { ...s, fans: createFans(team, { level, newClub: !!team.isCustom }) };
  else if (s.fans.followers == null) s = { ...s, fans: { ...s.fans, followers: initialFollowers(s.fans) } };
  if ((s.fans.v || 1) < 2) s = { ...s, fans: migrateFans(s.fans, level) };
  if (!s.budgets) s = { ...s, budgets: defaultBudgets(rep) };
  if (!s.pitch) s = { ...s, pitch: createPitch(s) };
  if (!s.calendar) s = { ...s, calendar: createCalendar() };
  if (!s.contracts) s = { ...s, contracts: [] };
  if (!s.loans) s = { ...s, loans: [] };
  if (!s.grants) s = { ...s, grants: { pending: [], history: [], cooldowns: {} } };
  if (!s.groundPlan) s = { ...s, groundPlan: "none" };
  if ((s.sponsors || []).some((x) => !x.slot)) s = { ...s, sponsors: s.sponsors.map(migrateSponsor) };
  const slotIds = new Set(sponsorSlots(s).map((x) => x.id));
  const taken = new Set((s.sponsors || []).map((x) => x.slot));
  if ((s.sponsorOffers || []).some((o) => !o.slot) || [...slotIds].some((id) => !taken.has(id) && !(s.sponsorOffers || []).some((o) => o.slot === id))) s = { ...s, sponsorOffers: refreshOffers(s, !(s.sponsorOffers || []).length || (s.sponsorOffers || []).some((o) => !o.slot)) };
  // A new club gets its own league's market (staff ability and wages follow the league)
  if (fresh) s = { ...s, staffMarket: marketFor(s) };
  if ((s.staffMarket || []).some((c) => !c.shownRange)) s = { ...s, staffMarket: s.staffMarket.map((c) => (c.shownRange ? c : enrichCandidate(c))) };
  if (!s.staffMarket?.length) s = { ...s, staffMarket: marketFor(s) };
  else if (s.staffMarket.length < 8) s = { ...s, staffMarket: [...s.staffMarket, ...marketFor(s, 0).slice(0, 14 - s.staffMarket.length)] };
  if (!s.clubMeta) s = { ...s, clubMeta: { lastWeekKey: null, pendingLines: [] } };
  // A new club comes with a skeleton backroom team (modest, on short deals);
  // the rest of the 18 roles are yours to fill from the market.
  if (fresh && !Object.keys(s.staff || {}).length) s = { ...s, staff: starterStaff(s, rep, level, established) };
  // ...and its commercial deals are running
  if (fresh && established && !(s.sponsors || []).length) {
    try {
      const deals = establishedSponsors(s, clubStature(rep, level));
      if (deals.length) {
        const taken = new Set(deals.map((d) => d.slot));
        s = { ...s, sponsors: deals, sponsorOffers: (s.sponsorOffers || []).filter((o) => !taken.has(o.slot)) };
      }
    } catch (e) {
      console.warn("Inherited sponsors failed:", e);
    }
    const fac = Object.values(s.facilities || {}).map((f) => f?.level || 1);
    const avg = fac.length ? fac.reduce((a, b) => a + b, 0) / fac.length : 1;
    const staffN = Object.keys(s.staff || {}).length;
    const lines = [
      `Facilities: ${Object.entries(s.facilities || {}).map(([k, f]) => `${FACILITY_DEFS[k]?.name || k} Lv ${f.level}`).join(", ")} (average Lv ${avg.toFixed(1)}).`,
      `Backroom: ${staffN} staff already at the club — ${Object.values(s.staff || {}).map((m) => `${STAFF_ROLES[m.role]?.name || m.role} ${m.name}`).filter(Boolean).slice(0, 8).join(", ")}${staffN > 8 ? "…" : ""}.`,
      (s.sponsors || []).length ? `Sponsors: ${(s.sponsors || []).map((d) => `${d.name} (${getSlotFor(s, d.slot)?.name || d.slot}, ${d.seasonsLeft} season${d.seasonsLeft === 1 ? "" : "s"} left)`).join(", ")}.` : "Sponsors: none signed — every space is open.",
    ];
    s = addMail(s, mail(s, `mail_inherit_${team.id}`, `What you inherit at ${team.name}`, `${team.name} aren't starting from scratch: here's what is already in place.\n\n${lines.join("\n")}`, "general", { link: { screen: "Facilities" } }));
  }
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
// Actions
// ─────────────────────────────────────────────────────────────────────────────

function build(s, plotId, type) {
  const err = canBuild(s.ground, plotId, type);
  const cost = buildCost(type);
  if (err || budgetOf(s) < cost) return s;
  const def = BUILDINGS[type];
  const weeks = buildWeeksFor(type, 1);
  const ground = setPlot(s.ground, plotId, (p) => ({ ...p, building: { id: `b_${type}_${p.x}_${p.y}_${Date.now() % 100000}`, type, level: 0, built: false, work: { toLevel: 1, weeksLeft: weeks, total: weeks } } }));
  return pay(withGround(s, { ...ground, lastBuilt: plotId }), -cost, "facility", `Construction: ${def.name} (${weeks} wk${weeks > 1 ? "s" : ""})`);
}

function upgrade(s, plotId) {
  const p = s.ground.plots.find((q) => q.id === plotId);
  const b = p?.building;
  if (!b || b.work) return s;
  const def = BUILDINGS[b.type];
  const cost = upgradeCost(b.type, b.level);
  if (!Number.isFinite(cost) || budgetOf(s) < cost) return s;
  const weeks = buildWeeksFor(b.type, b.level + 1);
  const ground = setPlot(s.ground, plotId, (q) => ({ ...q, building: { ...b, work: { toLevel: b.level + 1, weeksLeft: weeks, total: weeks } } }));
  return pay(withGround(s, ground), -cost, "facility", `${def.name} upgrade to level ${b.level + 1} (${weeks} wk${weeks > 1 ? "s" : ""})`);
}

function demolish(s, plotId) {
  const p = s.ground.plots.find((q) => q.id === plotId);
  if (!p?.building) return s;
  const def = BUILDINGS[p.building.type];
  const refund = Math.round(buildCost(p.building.type) * 0.25 * Math.max(1, p.building.level));
  const ground = setPlot(s.ground, plotId, (q) => ({ ...q, building: null }));
  return pay(withGround(s, ground), refund, "facility", `Demolished ${def?.name || "building"} (salvage)`);
}

function buyPlot(s, plotId) {
  const p = s.ground.plots.find((q) => q.id === plotId);
  const price = housePrice(s, p); // what the owners ask today (housePrices.js)
  if (!p || p.owned || budgetOf(s) < price) return s;
  const ground = setPlot(s.ground, plotId, (q) => ({ ...q, owned: true }));
  return pay({ ...s, ground }, -price, "facility", `Bought the houses on plot ${p.x + 1}-${p.y + 1}`);
}

function customizeStand(s, standKey, change) {
  if (!STAND_DEFS[standKey] || !change) return s;
  const { cost, stand, error } = priceStandChange(s.stadium, standKey, change);
  if (error || !Number.isFinite(cost) || budgetOf(s) < cost) return s;
  const stadium = recomputeStadium({ ...s.stadium, stands: { ...s.stadium.stands, [standKey]: stand } });
  const before = s.stadium.stands[standKey].seats;
  const what = Object.keys(change).filter((k) => k !== "on").map((k) => (k === "extra" ? `${change.extra}${change.on ? " added" : " removed"}` : k)).join(", ");
  const next = { ...s, stadium };
  if (!cost) return next;
  return pay(next, -cost, "facility", `${STAND_DEFS[standKey].name}: ${what} (${stadium.stands[standKey].seats - before >= 0 ? "+" : ""}${(stadium.stands[standKey].seats - before).toLocaleString()} seats)`);
}

function toggleCorner(s, ck) {
  if (!CORNER_KEYS.includes(ck)) return s;
  const on = !s.stadium.corners?.[ck];
  if (on && cornerBlock(s.stadium, ck)) return s;
  const cost = on ? cornerCost(s.stadium, ck) : 200_000;
  if (budgetOf(s) < cost) return s;
  const stadium = recomputeStadium({ ...s.stadium, corners: { ...(s.stadium.corners || {}), [ck]: on } });
  return pay({ ...s, stadium }, -cost, "facility", `${ck.toUpperCase()} corner ${on ? "filled in" : "cleared"}`);
}

function signOffer(s, offer, auto = false) {
  if (!offer?.slot || (s.sponsors || []).some((x) => x.slot === offer.slot)) return s;
  const slot = getSlotFor(s, offer.slot) || getSlot(offer.slot);
  if (!slot) return s;
  const home = nextHomeMatch(s);
  const baseCrowd = slot.pay === "home" ? computeAttendance(s, home).attendance : null;
  const upfront = offer.structure === "upfront" && offer.upfrontTotal > 0;
  const deal = { ...offer, id: `sponsor_${offer.slot}_${Date.now()}`, type: offer.slot, seasonsLeft: offer.seasons, signedSeason: s.currentSeason, signedWeek: s.currentWeek, baseCrowd, upfront, autoSigned: auto, weeklyAmount: slot.pay === "weekly" ? offer.amount : Math.round(offer.amount / 2) };
  let next = { ...s, sponsors: [...(s.sponsors || []), deal], sponsorOffers: (s.sponsorOffers || []).filter((o) => o.slot !== offer.slot) };
  const terms = upfront ? `${formatMoney(offer.upfrontTotal)} up front` : `${formatMoney(offer.amount)} ${slot.pay === "weekly" ? "every week" : "every home match (more if the crowd grows)"}`;
  const who = auto ? `${s.staff?.commercialManager?.name || "The commercial manager"} has done the legwork: ` : "";
  next = addMail(next, mail(next, `mail_sponsor_${offer.slot}`, `${offer.name} signs as ${slot.name}`, `${who}${offer.name} will pay ${terms} for ${offer.seasons} season${offer.seasons > 1 ? "s" : ""}.${offer.signingBonus ? ` Signing bonus: ${formatMoney(offer.signingBonus)}.` : ""}${sponsorTrait(offer) ? `\n\n${sponsorTrait(offer).label}: ${sponsorTrait(offer).tone > 0 ? "the fans will warm to the club a little every week while the deal runs." : "the fans will grumble about it every week while the deal runs."}` : ""}`, "sponsor", { link: { screen: "Sponsors" }, data: { kind: "sponsorSigned", auto, by: auto ? s.staff?.commercialManager?.name || null : null, sponsors: [sponsorSnap(deal, slot.name)] } }));
  if (upfront) next = pay(next, offer.upfrontTotal, "sponsor", `${offer.name} (${slot.name}): ${offer.seasons} season${offer.seasons > 1 ? "s" : ""} paid up front`);
  if (offer.signingBonus) next = pay(next, offer.signingBonus, "sponsor", `${offer.name} signing bonus (${slot.name})`);
  return next;
}

function endSponsor(s, slotId) {
  const deal = (s.sponsors || []).find((x) => x.slot === slotId);
  if (!deal) return s;
  // A little more than what is left on the deal (sponsors.sponsorBreakCost)
  const penalty = sponsorBreakCost(s, deal).cost;
  let next = { ...s, sponsors: s.sponsors.filter((x) => x.slot !== slotId) };
  next = { ...next, sponsorOffers: refreshOffers(next) };
  return pay(next, -penalty, "sponsor", `Ended ${deal.name} deal early (${getSlotFor(s, slotId)?.name || slotId})`);
}

/**
 * What replacing `prev` with `candidate` costs and does, for the hire mail:
 * { text, severance, fans, morale } (null when the chair was empty).
 */
export function replacementNote(s, prev, role, candidate) {
  if (!prev) return null;
  const sev = severance(prev);
  const left = Math.max(1, prev.contract || 1);
  const imp = staffDepartureImpact(s, prev, role, { replacement: candidate });
  const hits = [imp?.fans ? `fan mood −${imp.fans}` : null, imp?.morale ? `squad morale −${imp.morale}` : null].filter(Boolean);
  const pay = `Releasing ${prev.name} to make room cost ${formatMoney(sev)} (${left} season${left === 1 ? "" : "s"} left on their deal).`;
  const mood = hits.length
    ? `Mood: ${hits.join(", ")} — ${prev.name} was ${imp.why}, and not everyone is happy to see them go.${imp.softened === "upgrade" ? " It would have been worse, but most accept the new appointment is a step up." : ""}`
    : `Mood: nobody is upset about ${prev.name} going — no change to fan mood or squad morale.`;
  return { text: `${pay}\n${mood}`, severance: sev, fans: imp?.fans || 0, morale: imp?.morale || 0, replaced: prev.name };
}

function hire(s, candidate, { mail: withMail = true } = {}) {
  if (!candidate || !STAFF_ROLES[candidate.role]) return s;
  const fee = hireFee(candidate);
  if (budgetOf(s) < fee) return s;
  const prev = s.staff?.[candidate.role];
  // Hired straight from the market over someone: the mail says what it cost and did
  const note = withMail && prev ? replacementNote(s, prev, candidate.role, candidate) : null;
  // Filling an empty chair: their department starts from the minimum it ran on
  const base = prev ? s : budgetsForNewChair(s, candidate.role);
  let next = {
    ...base,
    staff: { ...(s.staff || {}), [candidate.role]: { ...candidate, offer: undefined, interviewing: undefined, morale: candidate.morale ?? 65, hiredSeason: s.currentSeason, hiredWeek: s.currentWeek } },
    staffMarket: (s.staffMarket || []).filter((c) => c.id !== candidate.id),
  };
  if (prev) next = pay(next, -severance(prev), "staff", `Paid off ${prev.name} (${STAFF_ROLES[prev.role]?.name})`);
  // Key staff (long-serving or highly rated) going upsets fans and players
  if (prev) next = applyStaffDeparture(next, prev, candidate.role, { how: "replaced", replacement: candidate });
  next = pay(next, -fee, "staff", `Hired ${candidate.name} as ${STAFF_ROLES[candidate.role].name} (${staffStars(candidate.rating)}★)`);
  if (note) {
    next = addMail(next, mail(next, `mail_hire_${candidate.id}`, `${candidate.name} replaces ${prev.name}`, `${candidate.name} is the new ${STAFF_ROLES[candidate.role].name.toLowerCase()} (fee ${formatMoney(fee)}).\n\n${note.text}`, "staff", { link: { screen: "Office", params: { tab: "Staff" } }, data: { kind: "staffJoined", staffId: candidate.id, member: staffSnap(candidate), severance: note.severance, replaced: note.replaced, fans: note.fans, morale: note.morale } }));
  }
  return next;
}

function fire(s, role) {
  const m = s.staff?.[role];
  if (!m) return s;
  const staff = { ...s.staff };
  delete staff[role];
  let next = { ...s, staff };
  if (m.promise?.type === "time" && (m.contract || 0) > 0) {
    next = { ...next, staffReputation: (next.staffReputation || 0) + 1 };
    next = addMail(next, mail(next, "mail_staff_promise", `You promised ${m.name} time to build`, `${m.name} was promised time to build and has been let go before the contract was up. Word gets round: candidates will be warier of your promises.`, "staff", { data: { kind: "staffCard", role, staffId: m.id ?? null, member: staffSnap({ ...m, role }), left: true } }));
  }
  next = applyStaffDeparture(next, m, role, { how: "released" });
  return pay(next, -severance(m), "staff", `Released ${m.name} (${STAFF_ROLES[role]?.name || role})`);
}

function course(s, role) {
  const m = s.staff?.[role];
  if (canTakeCourse(s, m)) return s;
  const cost = courseCost(m);
  if (budgetOf(s) < cost) return s;
  const gain = 4 + Math.floor(Math.random() * 5);
  const rating = Math.min(99, m.rating + gain);
  const up = { ...m, rating, wage: Math.round(m.wage * 1.06), lastCourse: absWeek(s), courses: (m.courses || 0) + 1 };
  return pay({ ...s, staff: { ...s.staff, [role]: up } }, -cost, "staff", `${m.name} completed a coaching course (+${rating - m.rating} → ${rating}, ${staffStars(rating)}★)`);
}

function renew(s, role, p = {}) {
  const m = s.staff?.[role];
  if (!m) return s;
  // A pay rise the manager picked (staffSystem.renewAnswer): they may say no
  if (p.raise != null) {
    const r = renewAnswer(s, m, p.raise, p.years);
    if (r.ok && budgetOf(s) < r.offer.fee) return s;
    const next = { ...s, staff: { ...s.staff, [role]: r.member } };
    return r.ok ? pay(next, -r.offer.fee, "staff", `${m.name} signed a new ${r.offer.contract}-year deal (${raiseLabel(r.offer.raise)} pay)`) : next;
  }
  const t = renewTerms(m);
  if (budgetOf(s) < t.fee) return s;
  return pay({ ...s, staff: { ...s.staff, [role]: { ...m, wage: t.wage, contract: t.contract } } }, -t.fee, "staff", `${m.name} signed a new ${t.contract}-year deal`);
}

function legacyUpgradeFacility(s, key) {
  if (!FACILITY_DEFS[key] || key === "stadium") return s;
  const type = Object.keys(BUILDINGS).find((t) => BUILDINGS[t].facility === key);
  const plot = s.ground.plots.find((p) => p.building?.type === type);
  if (plot) return upgrade(s, plot.id);
  const free = s.ground.plots.find((p) => p.owned && !p.building);
  return free ? build(s, free.id, type) : s;
}

function legacyUpgradeStand(s, key) {
  const st = s.stadium.stands?.[key];
  if (!st) return s;
  const rows = [...st.rows];
  const t = rows.findIndex((r) => r < MAX_ROWS);
  if (t < 0) return st.tiers < 3 ? customizeStand(s, key, { tiers: st.tiers + 1 }) : s;
  rows[t] = Math.min(MAX_ROWS, rows[t] + 3);
  return customizeStand(s, key, { rows });
}

// ─────────────────────────────────────────────────────────────────────────────
// Building work through contractors
// ─────────────────────────────────────────────────────────────────────────────

const inspWeek = (s) => inspectionWeek(s);

/** Colours and seat patterns: free and instant, even while builders are in
 *  (the change is copied into the running job's plans too). */
function repaintStand(s, key, draftIn) {
  const cur = s.stadium?.stands?.[key];
  if (!cur) return s;
  const stadium = recomputeStadium({ ...s.stadium, stands: { ...s.stadium.stands, [key]: withCosmetics(cur, draftIn) } });
  const contracts = (s.contracts || []).map((c) =>
    c.target?.standKey === key && (c.status === "active" || c.status === "stalled") && c.target.draft ? { ...c, target: { ...c.target, draft: withCosmetics(c.target.draft, draftIn) } } : c,
  );
  return { ...s, stadium, contracts };
}

function startStandJob(s, key, draftIn, builder) {
  if (!STAND_DEFS[key]) return s;
  const q = quoteStand(s.stadium, key, draftIn);
  if (q.errors.length || !q.changes.length) return s;
  if (q.cosmeticOnly) return repaintStand(s, key, q.draft);
  if (jobOn(s, { standKey: key })) return s;
  // Colours go on now; the builders get the structural part
  const s0 = q.cosmetic.length ? repaintStand(s, key, q.draft) : s;
  const r = startContract(s0, { kind: "stand", label: `${STAND_DEFS[key].name} works`, target: { standKey: key, draft: { ...q.draft, works: null } }, cost: q.cost, weeks: q.weeks, closed: q.closed }, builder, pay);
  if (r.error) return s;
  const st = { ...r.state.stadium.stands[key], works: q.closed ? { contractId: r.contract.id, closed: q.closed } : { contractId: r.contract.id, closed: 0 } };
  return { ...r.state, stadium: recomputeStadium({ ...r.state.stadium, stands: { ...r.state.stadium.stands, [key]: st } }) };
}

/**
 * Several stands at once (a style for the whole ground, one roof all round):
 * a job for each with the same builder. No builder = at once (sandbox).
 */
function startGroundJob(s, drafts, builder) {
  return Object.entries(drafts || {}).reduce((n, [key, d]) => (builder ? startStandJob(n, key, d, builder) : applyStandDraft(n, key, d)), s);
}

/** Instant change (sandbox, or free cosmetic changes): pays the full price now. */
function applyStandDraft(s, key, draftIn) {
  if (!STAND_DEFS[key]) return s;
  const q0 = quoteStand(s.stadium, key, draftIn);
  if (!q0.errors.length && q0.cosmeticOnly) return repaintStand(s, key, q0.draft);
  if (jobOn(s, { standKey: key })) return s;
  const q = q0;
  if (q.errors.length || !q.changes.length || budgetOf(s) < q.cost) return s;
  const stadium = recomputeStadium({ ...s.stadium, stands: { ...s.stadium.stands, [key]: { ...q.draft, works: null } } });
  return pay({ ...s, stadium }, -q.cost, "facility", `${STAND_DEFS[key].name}: ${q.changes.join(", ")}`);
}

function buildJob(s, plotId, type, builder) {
  const err = canBuild(s.ground, plotId, type);
  if (err) return s;
  const def = BUILDINGS[type];
  const weeks = buildWeeksFor(type, 1) + 1;
  const r = startContract(s, { kind: "build", label: def.name, target: { plotId, type, toLevel: 1 }, cost: buildCost(type), weeks }, builder, pay);
  if (r.error) return s;
  const ground = setPlot(r.state.ground, plotId, (p) => ({ ...p, building: { id: `b_${type}_${p.x}_${p.y}_${Date.now() % 100000}`, type, level: 0, built: false, work: { toLevel: 1, weeksLeft: r.contract.weeksTotal, total: r.contract.weeksTotal, contractId: r.contract.id } } }));
  return withGround(r.state, { ...ground, lastBuilt: plotId });
}

function upgradeJob(s, plotId, builder) {
  const p = s.ground.plots.find((q) => q.id === plotId);
  const b = p?.building;
  if (!b || b.work) return s;
  const cost = upgradeCost(b.type, b.level);
  if (!Number.isFinite(cost)) return s;
  const weeks = buildWeeksFor(b.type, b.level + 1) + 1;
  const r = startContract(s, { kind: "upgrade", label: `${buildingName(b.type, b.level + 1)} (level ${b.level + 1})`, target: { plotId, type: b.type, toLevel: b.level + 1 }, cost, weeks }, builder, pay);
  if (r.error) return s;
  const ground = setPlot(r.state.ground, plotId, (q) => ({ ...q, building: { ...b, work: { toLevel: b.level + 1, weeksLeft: r.contract.weeksTotal, total: r.contract.weeksTotal, contractId: r.contract.id } } }));
  return withGround(r.state, ground);
}

function cornerJob(s, ck, builder) {
  if (!CORNER_KEYS.includes(ck) || jobOn(s, { corner: ck })) return s;
  const on = !s.stadium.corners?.[ck];
  if (on && cornerBlock(s.stadium, ck)) return s;
  const cost = on ? cornerCost(s.stadium, ck) : 200_000;
  const r = startContract(s, { kind: "corner", label: `${ck.toUpperCase()} corner ${on ? "fill-in" : "clearance"}`, target: { corner: ck, on }, cost, weeks: on ? 8 : 2 }, builder, pay);
  return r.error ? s : r.state;
}

/** Undo a job's footprint (stand reopens as it was, half-built buildings come down). */
function unwindContract(s, c) {
  let next = s;
  if (c.kind === "stand" && next.stadium.stands[c.target.standKey]?.works?.contractId === c.id) {
    const st = { ...next.stadium.stands[c.target.standKey], works: null };
    next = { ...next, stadium: recomputeStadium({ ...next.stadium, stands: { ...next.stadium.stands, [c.target.standKey]: st } }) };
  }
  if (c.kind === "build" || c.kind === "upgrade") {
    const ground = setPlot(next.ground, c.target.plotId, (p) => {
      if (!p.building || p.building.work?.contractId !== c.id) return p;
      return { ...p, building: p.building.level > 0 ? { ...p.building, work: null } : null };
    });
    next = withGround(next, ground);
  }
  return next;
}

/** Where the money for a stopped job could come from: the bank's loans and the club's usual week. */
function fundingLines(s, short, weeksToWait) {
  const lines = [];
  const loans = ["small", "building", "big", "quick"].map((id) => loanTerms(s, id)).filter((l) => !l.blocked);
  if (loans.length) {
    lines.push("Loans you can take now (Club Office → Money):");
    loans.forEach((l) => lines.push(`• ${l.name}: ${formatMoney(l.principal)}, repaid at ${formatMoney(l.weekly)} a week for ${l.weeks} weeks${l.principal >= short ? " — covers it" : ""}`));
  } else lines.push("The bank won't lend the club any more right now.");
  const net = Math.round(usualWeek(s).net || 0);
  if (net > 0) {
    const weeks = Math.ceil(short / net);
    lines.push(`On your usual week (${formatMoney(net)} up), the bank has it in about ${weeks} week${weeks === 1 ? "" : "s"}${weeksToWait != null ? (weeks <= weeksToWait ? " — before the crew would leave." : ` — too late: the crew leaves in ${weeksToWait}.`) : "."}`);
  } else lines.push(`Your usual week ${net < 0 ? `loses ${formatMoney(-net)}` : "breaks even"}, so the money won't come on its own: a loan, a grant or a sale is needed.`);
  return lines;
}

function stoppedWorkBody(s, c, amount) {
  const bank = budgetOf(s);
  const short = Math.max(0, amount - bank);
  const left = crewWeeksLeft(c);
  const leaveWeek = (s.currentWeek || 1) + left;
  return [
    `${c.builderName} need the ${formatMoney(amount)} stage payment before they'll carry on with the ${c.label.toLowerCase()} (${Math.round(c.progress * 100)}% built). It goes out automatically as soon as the bank can cover it — the bank has ${formatMoney(bank)}, ${formatMoney(short)} short.`,
    `You have ${left} week${left === 1 ? "" : "s"} (until week ${leaveWeek}) before the crew walks off to another job. If they go, the site stays exactly as it is — nothing comes down and nothing you've paid is lost — but a crew will only come back for the full ${formatMoney(owedOn(c))} still owed on the job, paid up front.`,
    ...fundingLines(s, short, left),
  ].join("\n\n");
}

function haltedBody(s, c) {
  const owed = owedOn(c);
  const short = Math.max(0, owed - budgetOf(s));
  return [
    `${CREW_PATIENCE_WEEKS} weeks without the stage payment and the crew has gone to another job. The ${c.label.toLowerCase()} stays as it is (${Math.round(c.progress * 100)}% built): nothing comes down and nothing you paid is lost.`,
    `To bring ${c.builderName} back you need the full ${formatMoney(owed)} still owed, up front — then they pick up where they stopped after two weeks setting up. Resume it from the Works panel (Stadium), or call it off there.`,
    ...(short > 0 ? fundingLines(s, short, null) : ["The bank can cover it now."]),
  ].join("\n\n");
}

function cancelContract(s, id) {
  const c = (s.contracts || []).find((x) => x.id === id);
  if (!c || (c.status !== "active" && c.status !== "stalled" && c.status !== "halted")) return s;
  const next = unwindContract(s, c);
  return { ...next, contracts: next.contracts.map((x) => (x.id === id ? { ...x, status: "cancelled" } : x)) };
}

function completeContract(s, c) {
  let next = s;
  if (c.kind === "stand") {
    next = { ...next, stadium: recomputeStadium({ ...next.stadium, stands: { ...next.stadium.stands, [c.target.standKey]: { ...c.target.draft, works: null } } }) };
  } else if (c.kind === "corner") {
    next = { ...next, stadium: recomputeStadium({ ...next.stadium, corners: { ...(next.stadium.corners || {}), [c.target.corner]: c.target.on } }) };
  } else if (c.kind === "build" || c.kind === "upgrade") {
    const ground = setPlot(next.ground, c.target.plotId, (p) => (p.building ? { ...p, building: { ...p.building, level: c.target.toLevel, built: true, work: null } } : p));
    next = withGround(next, ground);
    next = addMail(next, mail(next, `mail_built_${c.target.type}`, `${buildingName(c.target.type, c.target.toLevel)} ${c.kind === "upgrade" ? `is open at level ${c.target.toLevel}` : "is open"}`, `${c.builderName} have finished. ${BUILDINGS[c.target.type].describe(c.target.toLevel)}.`, "general", { link: { screen: "Stadium" } }));
  }
  return next;
}

// ─────────────────────────────────────────────────────────────────────────────
// Office: budgets, pitch kit, calendar, money, hiring
// ─────────────────────────────────────────────────────────────────────────────

/** Bookings that use your two weekly slots. */
/** Free event slots in a week: yours, the PA's and office business share the week's slots. */
export const slotsFree = (s, week = s.currentWeek) => weekSlotsFree(s, week);

function useSlot(s, label, extra = {}) {
  if (slotsFree(s) <= 0) return null;
  const cal = s.calendar || createCalendar();
  const b = { id: `bk_biz_${Date.now() % 1e7}_${(seq = (seq + 1) % 100000)}`, eventId: "business", label, season: s.currentSeason, week: s.currentWeek, by: "you", status: "booked", ...extra };
  return { ...s, calendar: { ...cal, bookings: [...cal.bookings, b] } };
}

function setBudget(s, key, preset) {
  if (!BUDGETS[key] || !BUDGETS[key].presets.some((p) => p.id === preset)) return s;
  // Nobody in the chair that spends it: nothing to set until someone's hired
  if (budgetChairEmpty(s, key)) return s;
  const next = { ...s, budgets: { ...(s.budgets || defaultBudgets()), [key]: preset } };
  // (the win bonus only changes hands at the next game: commitWinBonusGame)
  return next;
}

/**
 * The manager's club plays a game on the win bonus set at kick-off
 * (budgets.winBonusNextGame): the level becomes the one in force and counts
 * the game; a cut from a level they were used to starts the sulk now (no
 * bonus edge, below par for a few games), knocks every player's morale and
 * gets a mail; paying the old level again ends it. Each game is counted once
 * (winBonusRecord.done also keeps the level it was played on, for the pay).
 */
export function commitWinBonusGame(s, match) {
  if (match?.forfeit != null) return s; // not a game the squad played
  if (!match?.id || !s?.playerTeam || match.isFriendly) return s;
  const rec0 = s.winBonusRecord || {};
  if ((rec0.done || []).some((d) => d.id === match.id)) return s;
  const n = winBonusNextGame(s);
  let games;
  if (n.restored) games = WIN_BONUS_SETTLE_GAMES; // back where they were used to: cutting it again stings again
  else if (rec0.idx == null) games = n.idx > 0 ? 99 : 1; // old saves: whatever is set has been there a while
  else if (n.idx === n.was) games = Math.min(999, (rec0.games || 0) + 1);
  else games = 1;
  const done = [...(rec0.done || []), { id: match.id, idx: n.idx }].slice(-8);
  const left = n.cut ? n.cut.left - 1 : 0; // this game was one of the sulk's
  let out = {
    ...s,
    winBonusRecord: { idx: n.idx, games, done },
    winBonusCut: n.cut && left > 0 ? { ...n.cut, left, season: n.fresh ? s.currentSeason : n.cut.season, week: n.fresh ? s.currentWeek : n.cut.week } : null,
  };
  const names = BUDGETS.winBonus.presets;
  if (n.fresh) {
    const hit = winBonusMoraleHit(n.fresh);
    out = {
      ...out,
      teams: (out.teams || []).map((t) =>
        t.id === out.playerTeam ? { ...t, players: (t.players || []).map((x) => ({ ...x, morale: Math.max(5, Math.min(100, (x.morale ?? 75) - hit)) })) } : t,
      ),
    };
    if (out.winBonusCut) out = { ...out, winBonusCut: { ...out.winBonusCut, morale: hit } };
    out = addMail(out, {
      id: `mail_wbcut_${s.currentSeason}_${s.currentWeek}_${match.id}`,
      subject: "The squad aren't happy about the win bonus",
      body: `The players had got used to ${names[n.fresh.from].label.toLowerCase()} after a win, and playing for ${names[n.idx].label.toLowerCase()} has gone down badly in the dressing room. Squad morale is down ${hit}, the bonus isn't giving them any extra edge, and they'll be a little below their best for ${n.fresh.games} games (this one included) — less with every game. Paying ${names[n.fresh.from].label.toLowerCase()} again from the next game ends it.`,
      type: "general",
      read: false,
      week: s.currentWeek,
      season: s.currentSeason,
      timestamp: Date.now(),
    });
  } else if (n.restored) {
    out = addMail(out, { id: `mail_wbcut_${s.currentSeason}_${s.currentWeek}_back`, subject: "Win bonus restored", body: "The players are happy the win bonus is back where it was. The grumbling stops.", type: "general", read: false, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now() });
  }
  return out;
}

function buyKit(s, id) {
  const k = PITCH_KIT.find((x) => x.id === id);
  if (!k || s.pitch?.kit?.[id]) return s;
  const price = kitPrice(s, id);
  if (budgetOf(s) < price) return s;
  return pay({ ...s, pitch: { ...(s.pitch || createPitch(s)), kit: { ...(s.pitch?.kit || {}), [id]: true } } }, -price, "facility", `Pitch kit: ${k.name}`);
}

function grantApply(s, id) {
  if (!getGrant(id)) return s;
  const slotted = useSlot(s, `${getGrant(id).name} application`);
  if (!slotted) return s;
  const next = applyGrant(slotted, id);
  return next === slotted ? s : next;
}

function bookInterview(s, candidateId) {
  const c = (s.staffMarket || []).find((x) => x.id === candidateId);
  if (!c || c.interviewed || c.interviewing) return s;
  const slotted = useSlot(s, `Interview: ${c.name}`);
  if (!slotted) return s;
  return { ...slotted, staffMarket: slotted.staffMarket.map((x) => (x.id === candidateId ? { ...x, interviewing: { season: s.currentSeason, week: s.currentWeek } } : x)) };
}

function makeOffer(s, candidateId, offer) {
  const c = (s.staffMarket || []).find((x) => x.id === candidateId);
  if (!c || c.offer) return s;
  const o = { wageMult: offer?.wageMult ?? 1, contract: offer?.contract ?? c.idealContract ?? 2, promise: offer?.promise || "none" };
  const chance = acceptChance(s, c, o);
  return { ...s, staffMarket: s.staffMarket.map((x) => (x.id === candidateId ? { ...x, offer: { ...o, chance, season: s.currentSeason, week: s.currentWeek } } : x)) };
}

export function clubReducer(state, action) {
  const s = ensureClub(state);
  if (!s?.playerTeam || !s.ground) return state;
  const p = action.payload || {};
  switch (action.type) {
    case clubActions.BUILD_ON_PLOT: return p.builder ? buildJob(s, p.plotId, p.type, p.builder) : build(s, p.plotId, p.type);
    case clubActions.UPGRADE_BUILDING: return p.builder ? upgradeJob(s, p.plotId, p.builder) : upgrade(s, p.plotId);
    case clubActions.DEMOLISH_BUILDING: return demolish(s, p.plotId);
    case clubActions.BUY_PLOT: return buyPlot(s, p.plotId);
    case clubActions.CUSTOMIZE_STAND: return customizeStand(s, p.stand, p.change);
    case clubActions.TOGGLE_CORNER: return p.builder ? cornerJob(s, p.corner, p.builder) : toggleCorner(s, p.corner);
    case clubActions.START_STAND_JOB: return startStandJob(s, p.stand, p.draft, p.builder);
    case clubActions.START_GROUND_JOB: return startGroundJob(s, p.drafts, p.builder);
    case clubActions.APPLY_STAND_DRAFT: return applyStandDraft(s, p.stand, p.draft);
    case clubActions.CANCEL_CONTRACT: return cancelContract(s, p.id);
    case clubActions.RESUME_CONTRACT: {
      const r = resumeContract(s, p.id, pay);
      if (r.error) return s;
      const c = r.contract;
      return addMail(r.state, mail(r.state, `mail_resume_${c.id}`, `Work restarted: ${c.label}`, `${c.builderName} have been paid everything still owed and are coming back. Give them ${2} weeks to set up again, then the ${c.label.toLowerCase()} picks up where it stopped (${Math.round(c.progress * 100)}% built).`, "general", { link: { screen: "Stadium", params: { panel: "works" } } }));
    }
    case clubActions.SET_BUDGET: return setBudget(s, p.key, p.preset);
    case clubActions.QUICK_SELL: return require("./insolvency").quickSell(s, p.playerId);
    case clubActions.LEAVE_INSOLVENT: return require("./insolvency").leaveInsolvent(s);
    case clubActions.BUY_PITCH_KIT: return buyKit(s, p.kit);
    case clubActions.BOOK_EVENT: return bookEvent(s, p.eventId, p.week ?? s.currentWeek, "you", pay);
    case clubActions.CANCEL_BOOKING: return cancelBooking(s, p.id, pay);
    case clubActions.TAKE_LOAN: return takeLoan(s, p.product, pay);
    case clubActions.REPAY_LOAN: return repayLoan(s, p.id, pay);
    case clubActions.APPLY_GRANT: return grantApply(s, p.id);
    case clubActions.SET_GROUND_PLAN: return { ...s, groundPlan: p.plan || "none" };
    case clubActions.BOOK_INTERVIEW: return bookInterview(s, p.candidateId);
    case clubActions.MAKE_STAFF_OFFER: return makeOffer(s, p.candidateId, p.offer);
    case clubActions.SET_STADIUM_NAME: return { ...s, stadium: { ...s.stadium, name: String(p.name || "").trim().slice(0, 40) } };
    case clubActions.SAVE_SANDBOX_DESIGN: return saveSandboxDesign(s, p);
    case clubActions.DELETE_SANDBOX_DESIGN: return deleteSandboxDesign(s, p.id);
    case clubActions.SET_BUILD_TARGET: return setBuildTarget(s, p.id);
    case clubActions.SIGN_SPONSOR_OFFER: return signOffer(s, (s.sponsorOffers || []).find((o) => o.id === p.offerId) || p.offer);
    case clubActions.END_SPONSOR: return endSponsor(s, p.slot);
    case clubActions.STAFF_COURSE: return course(s, p.role);
    case clubActions.STAFF_RENEW: return renew(s, p.role, p);
    case clubActions.STAFF_EXPIRED_DECISION: {
      const next = expiredStaffDecision(s, p, pay);
      // Choosing not to renew key staff (from the "contracts ended" mail)
      // costs fan mood / squad morale just like releasing them mid-contract.
      if (next !== s && p.decision === "release") {
        const m = (s.mailbox || []).find((x) => x.id === p.mailId)?.data?.staff?.find((x) => String(x?.id ?? x?.name ?? "") === String(p.staffId ?? ""));
        if (m) return applyStaffDeparture(next, m, m.role, { how: "released" });
      }
      return next;
    }
    case "UPGRADE_FACILITY": return legacyUpgradeFacility(s, p.facilityKey || p.key);
    case "UPGRADE_STAND": return legacyUpgradeStand(s, p.standKey);
    case "HIRE_STAFF": return hire(s, p.candidate);
    case "FIRE_STAFF": return fire(s, p.role);
    case "REFRESH_STAFF_MARKET": return { ...s, staffMarket: marketFor(s) };
    case "SIGN_SPONSOR": return signOffer(s, p.offer?.slot ? p.offer : p.offer ? { ...migrateSponsor(p.offer), seasons: p.offer.seasons || 1 } : null);
    case "REFRESH_SPONSOR_OFFERS": return { ...s, sponsorOffers: refreshOffers(s, true) };
    case "ANSWER_MAIL": return answerMail(s, p.id, p.answer);
    default: return state;
  }
}

/**
 * Record the manager's reply to a must-read mail and apply the choice's
 * effect (board trust, squad morale, fan mood, academy intake).
 */
export function answerMail(s, id, answer) {
  const mail0 = (s.mailbox || []).find((m) => m.id === id);
  if (!mail0 || mail0.answered) return s;
  const choice = (mail0.choices || []).find((c) => c.label === answer);
  // A reply that costs money the club doesn't have can't be picked (money.js)
  if (choice && choiceBlocks(s, mail0.choices, (c) => choiceCost(s, c))[mail0.choices.indexOf(choice)]) return s;
  let next = s;
  const e = choice?.effect || {};
  const outcome = [];
  if (e.trust) {
    next = { ...next, managerTrust: Math.max(0, Math.min(100, (next.managerTrust ?? 65) + e.trust)) };
    outcome.push(`Board ${e.trust > 0 ? "happier" : "less happy"}`);
  }
  if (e.morale) {
    next = {
      ...next,
      teams: next.teams.map((t) =>
        t.id === next.playerTeam
          ? { ...t, players: t.players.map((x) => ({ ...x, morale: Math.max(5, Math.min(100, (x.morale ?? 75) + e.morale)) })) }
          : t,
      ),
    };
    outcome.push(`Squad morale ${e.morale > 0 ? "up" : "down"}`);
  }
  if (e.fitness) {
    next = {
      ...next,
      teams: next.teams.map((t) =>
        t.id === next.playerTeam
          ? { ...t, players: t.players.map((x) => ({ ...x, fitness: Math.max(20, Math.min(100, (x.fitness ?? 100) + e.fitness)) })) }
          : t,
      ),
    };
    outcome.push(`Squad fitness ${e.fitness > 0 ? "sharper" : "a little tired"} (${e.fitness > 0 ? "+" : ""}${e.fitness})`);
  }
  if (e.fans && next.fans) {
    const seg = {};
    Object.entries(next.fans.segments || {}).forEach(([k, v]) => (seg[k] = { ...v, mood: Math.max(5, Math.min(100, (v.mood ?? 60) + e.fans)) }));
    next = { ...next, fans: { ...next.fans, segments: seg } };
    outcome.push(`The fans ${e.fans > 0 ? "happier" : "less happy"} (${e.fans > 0 ? "+" : ""}${e.fans})`);
  }
  if (e.academy) {
    next = { ...next, academyBoost: Math.max(0, (next.academyBoost || 0) + e.academy) };
    outcome.push(`Academy prospects develop faster for a while (+${e.academy * 5}%)`);
  }
  // Expiring deals (contracts.js): renew the key players / everyone willing / nobody
  if (e.renew) {
    const r = applyRenewChoice(next, mail0, e.renew);
    next = r.state;
    outcome.push(...r.lines);
  }
  const r = applyLetterEffect(next, e, pay, { cancelContract, quickLoan: (x) => takeLoan(x, "quick", pay) });
  next = r.state;
  outcome.push(...r.lines);
  return {
    ...next,
    mailbox: next.mailbox.map((m) => (m.id === id ? { ...m, read: true, answered: answer, answeredAt: Date.now(), outcome } : m)),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Home matches
// ─────────────────────────────────────────────────────────────────────────────

const processed = (s, matchId) => (s.fans?.attendance || []).some((a) => a.matchId === matchId);

/**
 * A final (or a semi-final) of ours on neutral ground: our share of the gate,
 * whichever side of the draw we were on. Nothing happens at our own ground.
 */
const NEUTRAL_SHARE = 0.3; // each club's part of the tickets: the rest is the organisers' and the ground's
function processNeutralMatch(s, match) {
  const me = String(s.playerTeam);
  if (!match?.played || match.isFriendly || match.isTournament || match.venue || (String(match.homeTeam) !== me && String(match.awayTeam) !== me)) return s;
  // Paid once: at full time, or by the weekly pass for a match played another way
  if ((s.finances || []).some((f) => f.type === "matchday" && f.matchId === match.id && f.season === s.currentSeason)) return s;
  const venue = neutralVenue(s, match);
  const crowd = neutralCrowd(s, match, venue.capacity);
  const price = autoTicketPrice(leagueWealth(s.teams), myTeam(s)?.reputation ?? 60) * 1.4;
  const share = Math.round((crowd * price * NEUTRAL_SHARE) / 1000) * 1000;
  const oppId = String(match.homeTeam) === me ? match.awayTeam : match.homeTeam;
  const vs = `${match.competition || "Cup"} vs ${s.teams.find((t) => t.id === oppId)?.name || s.world?.teams?.[oppId]?.name || "opponent"}`;
  let next = pay(s, share, "matchday", `Share of the gate, ${vs}: ${crowd.toLocaleString()} at ${venue.label}`, { matchId: match.id });
  const meta = next.clubMeta || { pendingLines: [] };
  next = { ...next, clubMeta: { ...meta, pendingLines: [...(meta.pendingLines || []), { label: `Gate share ${vs}`, amount: share, icon: "ticket", color: "#4DA3FF" }] } };
  const text = `${crowd.toLocaleString()} at ${venue.label} (neutral ground). Our share of the gate: ${formatMoney(share)}.`;
  const report = (next.mailbox || []).find((m) => m.type === "match" && m.matchId === match.id && !m.gate);
  return report ? { ...next, mailbox: next.mailbox.map((m) => (m === report ? { ...m, body: `${m.body}${m.body ? "\n\n" : ""}${text}` } : m)) } : next;
}

export function processHomeMatch(s, match) {
  // Friendlies take their own (small) gate in friendlies.js
  if (match?.forfeit != null) return s; // nobody came through the gates
  if (isNeutral(match)) return processNeutralMatch(s, match);
  if (!match?.played || match.isFriendly || match.homeTeam !== s.playerTeam || processed(s, match.id)) return s;
  const opp = s.teams.find((t) => t.id === match.awayTeam);
  const att = computeAttendance(s, match);
  const sponsorPays = homeSponsorPayments(s, att.attendance);
  const sponsorTotal = sponsorPays.reduce((a, x) => a + x.amount, 0);
  const gate = att.ticketRevenue + att.concessionRevenue + att.hospitalityRevenue + att.buildingsRevenue;
  const vs = `${match.isCup ? `${match.competition || "Cup"} ` : ""}vs ${opp?.name || "opponent"}`;
  let next = pay(s, gate, "matchday", `Matchday ${vs}: ${att.attendance.toLocaleString()} fans — tickets ${formatMoney(att.ticketRevenue)}, food & drink ${formatMoney(att.concessionRevenue)}, hospitality ${formatMoney(att.hospitalityRevenue)}, ground ${formatMoney(att.buildingsRevenue)}`, { matchId: match.id });
  if (sponsorTotal > 0) {
    next = pay(next, sponsorTotal, "sponsor", `Home sponsors ${vs} (${sponsorPays.length} deal${sponsorPays.length > 1 ? "s" : ""}): ${sponsorPays.map((x) => (x.missed ? `nothing from ${x.name}` : `${x.name} ${formatMoney(x.amount)}`)).join(", ")}`, { matchId: match.id, details: sponsorPays });
  }
  const side = (s.sideIncome || []).reduce((a, x) => a + (x.perHome || 0), 0);
  if (side > 0) next = pay(next, side, "matchday", `Matchday traders ${vs}: ${(s.sideIncome || []).map((x) => x.label).join(", ")}`, { matchId: match.id });
  if (att.stewarding > 0) next = pay(next, -att.stewarding, "matchcost", `Stewards, police & turnstiles ${vs}${s.staff?.secretary ? ` (organised by ${s.staff.secretary.name})` : ""}`, { matchId: match.id });
  const record = {
    matchId: match.id, season: s.currentSeason, week: match.week, opponent: opp?.name || "Opponent", opponentId: opp?.id, isCup: !!match.isCup, competition: match.competition || null,
    result: { f: match.homeScore, a: match.awayScore },
    attendance: att.attendance, homeAttendance: att.homeAttendance, awayFans: att.awayFans, capacity: att.capacity, turnedAway: att.turnedAway, demandFans: att.demandFans,
    segments: att.segments, reasons: att.reasons, weather: att.weather, price: att.price, promo: att.promo, queue: Math.round(att.queue * 100) / 100,
    revenue: { tickets: att.ticketRevenue, food: att.concessionRevenue, hospitality: att.hospitalityRevenue, ground: att.buildingsRevenue, sponsors: sponsorTotal, traders: side, stewarding: -att.stewarding },
    toilets: att.toilets, servingCap: att.queue,
  };
  const fans = matchdayMoodEffects({ ...next.fans, attendance: [...(next.fans.attendance || []), record].slice(-120) }, att);
  const meta = next.clubMeta || { pendingLines: [] };
  const pendingLines = [
    ...(meta.pendingLines || []),
    { label: `Gate ${vs}`, amount: gate + side, icon: "ticket", color: "#4DA3FF" },
    ...(sponsorTotal ? [{ label: "Home sponsors", amount: sponsorTotal, icon: "megaphone", color: "#FFC94A" }] : []),
  ];
  const pendingCosts = [...(meta.pendingCosts || []), ...(att.stewarding ? [{ label: "Matchday staffing", amount: -att.stewarding, icon: "shield", color: "#FF9F0A" }] : [])];
  next = { ...next, fans, clubMeta: { ...meta, pendingLines, pendingCosts } };
  const top = [...att.reasons].filter((r) => r.key !== "regulars" && r.key !== "soldout").sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 3);
  const gateText = `${att.attendance.toLocaleString()} of ${att.capacity.toLocaleString()} (${Math.round(att.fill * 100)}%)${att.turnedAway ? `, ${att.turnedAway.toLocaleString()} turned away` : ""}. ${top.map((r) => `${r.label}: ${r.value > 0 ? "+" : ""}${r.value.toLocaleString()}`).join(" · ")}. Takings ${formatMoney(gate + sponsorTotal)}.`;
  const gateData = { kind: "gate", attendance: att.attendance, capacity: att.capacity, fill: att.fill, turnedAway: att.turnedAway || 0, gate: gate + side, sponsors: sponsorTotal || 0, staffing: att.stewarding || 0, reasons: top.map((r) => ({ label: r.label, value: r.value })) };
  // One mail per match: the gate goes into the match report when there is one
  // (and the manager hasn't muted match reports — then the gate comes on its own)
  const report = (next.mailbox || []).find((m) => m.type === "match" && m.matchId === match.id && !m.gate && isMailDelivered(m, getMailSettings(next)));
  if (report) return { ...next, mailbox: next.mailbox.map((m) => (m === report ? { ...m, gate: gateData, body: `${m.body}${m.body ? "\n\n" : ""}Matchday: ${gateText}` } : m)) };
  return addMail(next, mail(next, `mail_gate_${match.id}`, `Matchday report: ${att.attendance.toLocaleString()} at home ${vs}`, gateText, "fans", { data: gateData }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Must-read mail
// ─────────────────────────────────────────────────────────────────────────────

let mustReadSeq = 0;

/**
 * One board/agent message per week that the manager has to answer before the
 * Continue button will move the week on. Deterministic by season+week so a
 * reload of the same week does not stack duplicates.
 */
function mustReadTick(s) {
  const week = s.currentWeek;
  const season = s.currentSeason;
  // Skip the opening weeks — the inbox already has the welcome + objectives.
  if (week < 2) return s;
  // Only ever one outstanding request, so the manager is never buried.
  if ((s.mailbox || []).some((m) => m.requiresReply && !m.answered && m.season === s.currentSeason)) return s;
  const table = [...(s.league || [])].sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst));
  const position = table.findIndex((e) => e.teamId === s.playerTeam) + 1;
  const team = myTeam(s);
  const rep = team?.reputation ?? 60;
  const seed = (season * 97 + week * 31 + (position || 0)) % 5;

  const templates = [
    () => ({
      subject: "Board: media commitments this week",
      body: `The board has lined up press and community appearances for you in week ${week}.\n\nHow should the club handle them?`,
      type: "board",
      choices: [
        { label: "Full media schedule", hint: "Board +trust, players tire slightly", primary: true, effect: { trust: 3, fitness: -2 } },
        { label: "Keep it light", hint: "No change to trust or fitness", effect: { trust: 0, fitness: 0 } },
        { label: "Decline — focus on training", hint: "Board -trust, players sharper", effect: { trust: -3, fitness: 2 } },
      ],
    }),
    () => ({
      subject: position && position <= 6 ? "Board: push for the title race" : "Board: expectations for this run",
      body: position
        ? `You are currently ${position}${position === 1 ? "st" : position === 2 ? "nd" : position === 3 ? "rd" : "th"} in the table. The board want to know how you plan to approach the next block of fixtures.`
        : `The board want to know how you plan to approach the next block of fixtures.`,
      type: "board",
      choices: [
        { label: "Attack every game", hint: "Squad morale up, fatigue risk", primary: true, effect: { morale: 3, fitness: -2 } },
        { label: "Stay balanced", hint: "Neutral approach", effect: { morale: 0, fitness: 0 } },
        { label: "Grind out results", hint: "Board approves, players less inspired", effect: { trust: 2, morale: -2 } },
      ],
    }),
    () => ({
      subject: "Agent: client wants assurances over playing time",
      body: `An agent has written about one of your squad players. His client is unhappy with his minutes and wants a plan.\n\nWhat do you tell him?`,
      type: "transfer",
      choices: [
        { label: "Promise more starts", hint: "Player happy, squad competition rises", primary: true, effect: { morale: 3 } },
        { label: "Earn it in training", hint: "No promises made", effect: { morale: -1 } },
        { label: "Tell him to look elsewhere", hint: "Agent annoyed, dressing room notices", effect: { morale: -3, trust: -1 } },
      ],
    }),
    () => ({
      subject: "Supporters' trust: matchday prices",
      body: `The supporters' trust has written in about matchday pricing and atmosphere at the ground.\n\nHow do you respond?`,
      type: "fans",
      choices: [
        { label: "Back the fans", hint: "Fan mood up, board mildly concerned", primary: true, effect: { fans: 4, trust: -1 } },
        { label: "Prices are the club's call", hint: "Board happy, fans cool", effect: { trust: 2, fans: -3 } },
        { label: "No comment", hint: "Nothing changes", effect: {} },
      ],
    }),
    () => ({
      subject: "Board: youth development review",
      body: `The board would like a progress note on the academy and how much first-team exposure the youngsters will get.\n\nWhat is your plan?`,
      type: "academy",
      choices: [
        { label: "Give them real minutes", hint: "Academy prospects develop faster", primary: true, effect: { academy: 3 } },
        { label: "Loan them out", hint: "Steady development elsewhere", effect: { academy: 1 } },
        { label: "They must wait", hint: "Board unimpressed", effect: { trust: -2 } },
      ],
    }),
  ];

  const t = templates[seed % templates.length]();
  const id = `mail_must_${season}_${week}`;
  if ((s.mailbox || []).some((m) => m.id === id)) return s;
  mustReadSeq += 1;
  return addMail(s, {
    id,
    subject: t.subject,
    body: t.body,
    type: t.type,
    read: false,
    requiresReply: true,
    choices: t.choices,
    week,
    season,
    timestamp: Date.now() + mustReadSeq,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Weekly / season ticks
// ─────────────────────────────────────────────────────────────────────────────

const segName = (k) => ({ ultras: "Ultras", core: "Core fans", families: "Families", casuals: "Casuals", corporate: "Corporate" })[k] || k;

function weeklyTick(prev, s0) {
  const key = `${s0.currentSeason}_${s0.currentWeek}`;
  if (s0.clubMeta?.lastWeekKey === key) return s0;
  const doneWeek = s0.currentWeek - 1;
  let s = s0;
  (s.matches || []).filter((m) => m.week === doneWeek && m.played && (m.homeTeam === s.playerTeam || isNeutral(m))).forEach((m) => (s = processHomeMatch(s, m)));
  const lines = [...(s.clubMeta?.pendingLines || [])];
  const costLines = [...(s.clubMeta?.pendingCosts || [])];
  const ctx = {};
  const rep = myTeam(s)?.reputation ?? 60;

  // Last week's results (win bonuses, followers buzz)
  const mine = (s.matches || []).filter((m) => m.week === doneWeek && m.played && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam));
  const won = mine.filter((m) => (m.homeTeam === s.playerTeam ? m.homeScore > m.awayScore : m.awayScore > m.homeScore)).length;
  const lost = mine.filter((m) => (m.homeTeam === s.playerTeam ? m.homeScore < m.awayScore : m.awayScore < m.homeScore)).length;
  // The squad's games on the win bonus (counted at full time; any played
  // without the match screen are counted here), and each win paid at the
  // level that game was played on — not whatever is set now (budgets.js)
  mine.forEach((m) => (s = commitWinBonusGame(s, m)));
  const playedAt = (m) => (s.winBonusRecord?.done || []).find((d) => d.id === m.id)?.idx ?? budgetIndex(s, "winBonus");
  const bonus = mine
    .filter((m) => (m.homeTeam === s.playerTeam ? m.homeScore > m.awayScore : m.awayScore > m.homeScore))
    .reduce((n, m) => n + presetAmount(s, "winBonus", playedAt(m)), 0);
  if (won && bonus) {
    s = pay(s, -bonus, "bonus", `Win bonus${won > 1 ? `es (${won})` : ""} for the squad`);
    costLines.push({ label: "Win bonuses", amount: -bonus, icon: "trophy", color: "#FFC94A" });
  }
  const homeRec = [...(s.fans?.attendance || [])].reverse().find((a) => a.season === s.currentSeason && a.week === doneWeek);
  if (homeRec) ctx.lastHome = homeRec;

  // 1. Events booked for last week pay out
  let energy = s.calendar?.energy ?? 10;
  if (s.calendar) {
    const run = runWeekEvents(s, doneWeek);
    energy = run.energy;
    let eventWear = 0;
    const history = [...(s.calendar.history || [])];
    const cooldowns = { ...(s.calendar.cooldowns || {}) };
    run.results.forEach((r) => {
      if (r.money) s = pay(s, r.money, "events", `${r.ev.name}${r.booking.by === "pa" ? " (booked by the PA)" : ""}${r.wet ? " — rained off a bit" : ""}`);
      const fx = r.effects;
      if (fx.fans) s = bumpFans(s, fx.fans);
      if (fx.reputation) s = bumpReputation(s, fx.reputation);
      if (fx.followers && s.fans) s = { ...s, fans: { ...s.fans, followers: Math.round((s.fans.followers || 0) * (1 + fx.followers)) } };
      if (fx.fanBase && s.fans) s = { ...s, fans: { ...s.fans, base: Math.round(s.fans.base * (1 + fx.fanBase)) } };
      if (fx.trust) s = { ...s, managerTrust: Math.max(0, Math.min(100, (s.managerTrust ?? 65) + fx.trust)) };
      if (fx.sponsorBoost) s = { ...s, calendar: { ...s.calendar, boost: Math.max(s.calendar.boost || 0, fx.sponsorBoost) } };
      if (r.trialist && !ctx.trialist) ctx.trialist = makeTrialist(s);
      eventWear += r.pitchWear || 0;
      cooldowns[r.ev.id] = s.currentSeason * 60 + doneWeek + r.ev.cooldown;
      history.push({ eventId: r.ev.id, name: r.ev.name, money: r.money, by: r.booking.by, season: s.currentSeason, week: doneWeek, wet: r.wet, short: r.short });
    });
    const raised = run.results.reduce((a, r) => a + r.money, 0);
    if (raised) lines.push({ label: `Events (${run.results.length})`, amount: raised, icon: "calendar", color: "#00C7BE" });
    const bookings = (s.calendar.bookings || []).map((b) => (b.status === "booked" && (b.season < s.currentSeason || b.week <= doneWeek) ? { ...b, status: "done" } : b)).filter((b) => b.season === s.currentSeason && b.week >= s.currentWeek - 2);
    s = { ...s, calendar: { ...s.calendar, bookings, history: history.slice(-60), cooldowns, boost: Math.max(0, (s.calendar.boost || 0) - 1) } };
    ctx.eventWear = eventWear;
    if (run.results.length) {
      s = addMail(s, mail(s, "mail_events", `Last week: ${run.results.map((r) => r.ev.name).join(", ")}`, run.results.map((r) => `${r.ev.name}: ${r.money ? `raised ${formatMoney(r.money)}` : "done"}${r.wet ? " (the weather kept numbers down)" : ""}${r.short ? " (not enough helpers)" : ""}.${r.note ? ` ${r.note}` : ""}`).join("\n"), "general", { link: { screen: "Clubhouse", params: { tab: "Events" } } }));
    }
  }

  // 2. Building work: contracts move on, payments come out
  const tc = tickContracts(s, pay);
  s = tc.state;
  tc.events.forEach((ev) => {
    const c = ev.contract;
    if (ev.type === "done") {
      s = completeContract(s, c);
      if (c.kind === "stand" || c.kind === "corner") ctx.opened = ctx.opened || c;
    } else if (ev.type === "stalled") {
      // Important: how long until the crew walks, what that means, and where the money could come from
      s = addMail(s, mail(s, `mail_stall_${c.id}`, `Work stopped: ${c.label}`, stoppedWorkBody(s, c, ev.amount), "general", { link: { screen: "Stadium", params: { panel: "works" } }, data: { kind: "workStopped", essential: true, contractId: c.id, owed: ev.amount, weeksLeft: crewWeeksLeft(c) } }));
    } else if (ev.type === "warning") {
      ctx.contractWarning = c;
    } else if (ev.type === "halted") {
      // The site stays as it is: nothing comes down and nothing paid is lost
      s = addMail(s, mail(s, `mail_abandon_${c.id}`, `${c.builderName} have left the site`, haltedBody(s, c), "general", { link: { screen: "Stadium", params: { panel: "works" } }, data: { kind: "workHalted", essential: true, contractId: c.id, owed: owedOn(c) } }));
    } else if (ev.type === "resumed") {
      s = addMail(s, mail(s, `mail_resume_${c.id}`, `Work restarted: ${c.label}`, `${c.builderName} have the money and are back on site.`, "general"));
    } else if (ev.type === "onAccount") {
      // Finished, but the completion payment couldn't be made: handed over, the bill on account
      const l = ev.loan;
      s = addMail(s, mail(s, `mail_onaccount_${c.id}`, `${c.label}: finished, final payment on account`, `${c.builderName} have finished and handed it over, but the bank couldn't cover the ${formatMoney(ev.amount)} completion payment. They've put it on account: ${formatMoney(l.weekly)} a week for ${l.weeks} weeks (${formatMoney(l.total)} in all), taken with the loan repayments. Clear it early from Office → Money to save the charge.`, "general", { link: { screen: "Office", params: { tab: "Money" } }, data: { kind: "workOnAccount", contractId: c.id, owed: ev.amount } }));
    }
  });
  const buildPaid = tc.events.filter((e) => e.type === "payment").reduce((a, e) => a + e.amount, 0);
  if (buildPaid) costLines.push({ label: "Building work", amount: -buildPaid, icon: "construct", color: "#FF9F0A" });

  // Legacy instant-pay construction
  const { ground, finished } = tickConstruction(s.ground);
  if (ground !== s.ground) s = withGround(s, ground);
  finished.forEach((f) => {
    s = addMail(s, mail(s, `mail_built_${f.type}`, `${buildingName(f.type, f.level)} ${f.level > 1 ? `upgraded to level ${f.level}` : "opened"}`, `${buildingName(f.type, f.level)} (level ${f.level}) is finished. ${BUILDINGS[f.type].describe(f.level)}.`, "general"));
  });

  // 3. Weekly kit sponsors
  const kit = weeklySponsorPayments(s);
  const kitTotal = kit.reduce((a, x) => a + x.amount, 0);
  if (kitTotal > 0) {
    s = pay(s, kitTotal, "sponsor", `Shirt & kit sponsors (week ${s.currentWeek}): ${kit.map((x) => (x.missed ? `nothing from ${x.name}` : `${x.name} (${getSlotFor(s, x.slot)?.name}) ${formatMoney(x.amount)}`)).join(", ")}`, { details: kit });
    lines.push({ label: "Shirt & kit sponsors", amount: kitTotal, icon: "shirt", color: "#FFC94A" });
  }

  // 4. Ground income that runs all week
  const ge = groundEffects(s.ground);
  const scale = moneyScale(s);
  const museum = ge.museumLevel * 1500 * 12;
  const hotel = Math.round(ge.hotelLevel * 60 * 7 * 140 * Math.min(0.95, 0.5 + rep / 200));
  const clubhouse = Math.round(ge.clubhouseLevel * 45_000 * scale * (0.7 + (s.fans ? Object.values(s.fans.segments).reduce((a, x) => a + x.mood, 0) / 500 : 0.55) * 0.6));
  const fives = Math.round(ge.fiveASide * 22_000 * scale);
  const places = weeklyTrade(ge, { scale, rep });
  const trade = museum + hotel + clubhouse + fives + places.reduce((a, x) => a + x.amount, 0);
  if (trade > 0) {
    s = pay(s, trade, "income", `Trade in the week: ${[clubhouse && `clubhouse ${formatMoney(clubhouse)}`, fives && `five-a-side ${formatMoney(fives)}`, museum && `museum ${formatMoney(museum)}`, hotel && `hotel ${formatMoney(hotel)}`, ...places.map((x) => `${x.label} ${formatMoney(x.amount)}`)].filter(Boolean).join(", ")}`);
    lines.push({ label: "Trade in the week", amount: trade, icon: "storefront", color: "#C7A15A" });
  }
  const upkeep = ge.upkeep + Math.round(stadiumUpkeep(s.stadium) * (1 - ge.upkeepCut));
  if (upkeep > 0) {
    s = pay(s, -upkeep, "upkeep", `Ground & stadium upkeep (week ${s.currentWeek})`);
    costLines.push({ label: "Ground upkeep", amount: -upkeep, icon: "construct", color: "#FF9F0A" });
  }
  const budgetLines = weeklyBudgetLines(s);
  const budgetTotal = budgetLines.reduce((a, l) => a + l.amount, 0);
  if (budgetTotal > 0) {
    s = pay(s, -budgetTotal, "budgets", `Department budgets: ${budgetLines.map((l) => `${l.label.replace(" budget", "")} ${formatMoney(l.amount)}`).join(", ")}`);
    costLines.push({ label: "Budgets", amount: -budgetTotal, icon: "pie-chart", color: "#A78BFA" });
  }
  const lp = payLoans(s, pay);
  s = lp.state;
  if (lp.total) costLines.push({ label: "Loans", amount: -lp.total, icon: "card", color: "#FF5C7A" });

  // 5. Staff: specialist coaching, physio
  const sw = applyStaffWeek(s, { trainingPitch: ge.trainingPitch });
  s = { ...s, teams: sw.teams };

  // 6. Pitch, followers and fans
  const homeThisWeek = mine.filter((m) => m.homeTeam === s.playerTeam && !isNeutral(m));
  const rain = homeThisWeek.some((m) => ["rain", "cold"].includes(weatherFor(s, m)));
  s = { ...s, pitch: weeklyPitch(s, { homeMatches: homeThisWeek.length, rain, eventWear: ctx.eventWear || 0, seasonLength: getSeasonLength(s) }) };
  if (s.fans) s = { ...s, fans: { ...s.fans, followers: weeklyFollowers(s, { won, lost }) } };
  const fans = weeklyFans(s, doneWeek);
  s = { ...s, fans };
  if (s.dynamics) s = { ...s, dynamics: { ...s.dynamics, fanMood: Math.max(-0.5, Math.min(0.5, (s.dynamics.fanMood || 0) * 0.6 + fansSentiment(fans) * 0.4)) } };

  // Youth budget: the kids develop faster with backing
  const youth = YOUTH_SPEED[budgetIndex(s, "youth")] + ge.youthSpeed; // the college and the second stadium help too
  if (youth > 0) {
    s = { ...s, teams: s.teams.map((t) => (t.id !== s.playerTeam ? t : { ...t, academyPlayers: (t.academyPlayers || []).map((p) => {
      const pot = p.academyPotential || 70;
      const cur = p.exactOverall ?? p.overall;
      if (cur >= pot) return p;
      const ex = Math.min(pot, cur + (pot - cur) * 0.004 * youth * 10);
      // His stats grow with him (academy.js)
      return growAcademyStats({ ...p, exactOverall: ex, overall: Math.round(ex) }, ex - cur);
    }) })) };
  }

  // 7. Sponsors: offers churn, the commercial manager sells boards & the matchday
  s = { ...s, sponsorOffers: refreshOffers(s) };
  if (s.staff?.commercialManager) {
    const every = dealEveryWeeks(s);
    const taken = new Set((s.sponsors || []).map((x) => x.slot));
    const open = sponsorSlots(s).filter((sl) => sl.auto && !taken.has(sl.id));
    const sl = open[0];
    if (sl && hash01(`auto_${s.currentSeason}_${s.currentWeek}_${sl.id}`) < 1 / every) {
      const best = (s.sponsorOffers || []).filter((o) => o.slot === sl.id).sort((a, b) => ((sponsorTrait(a)?.tone || 0) < 0) - ((sponsorTrait(b)?.tone || 0) < 0) || b.totalValue - a.totalValue)[0];
      if (best) s = signOffer(s, best, true);
    }
  }

  // 8. Staff market, interviews, offers, morale, poaching
  s = staffWeek(s, doneWeek, ctx, rep);

  // 9. Grants and grading
  const gd = decideGrants(s, pay);
  s = gd.state;
  gd.decided.forEach((d) => {
    const g = getGrant(d.id);
    s = addMail(s, mail(s, `mail_grant_${d.id}`, d.awarded ? `${g.name}: awarded ${formatMoney(d.amount)}` : `${g.name}: not this time`, d.awarded ? `The panel liked what they saw (${d.reasons.join(", ") || "a sound application"}). ${formatMoney(d.amount)} is in the bank.` : `The panel turned the club down this time.${d.reasons.length ? ` They noted: ${d.reasons.join(", ")}.` : ""} ${s.groundPlan === "none" ? "They wanted to see a three-year ground plan." : "You can try again after the cooldown."}`, "board", { link: { screen: "Office", params: { tab: "Money" } } }));
    if (d.awarded) lines.push({ label: g.name, amount: d.amount, icon: "ribbon", color: "#00E08A" });
  });
  s = gradingWeek(s);

  // 10. The PA fills the diary; helpers recover
  if (s.calendar) {
    s = { ...s, calendar: { ...s.calendar, energy: recoverEnergy(s, energy) } };
    s = paAutoBook(s, pay);
  }

  // 11. Promises to the fans
  const pr = checkPromises(s, ctx);
  s = pr.state;
  pr.results.forEach((r) => {
    s = addMail(s, mail(s, `mail_promise_${r.p.id}`, r.kept ? `Promise kept: ${r.p.label}` : `Promise broken: ${r.p.label}`, r.kept ? "The supporters noticed. Families, core fans and casuals are happier." : "The deadline came and went. Every group of fans is less happy, and the club's name has taken a knock.", "fans"));
  });

  // 12. The treasurer's monthly note
  if (s.currentWeek % 4 === 1 && s.currentWeek > 1) {
    const u = usualWeek(s, 4);
    const fm = staffMember(s, "financialManager");
    s = addMail(s, mail(s, "mail_treasurer", `${fm ? fm.name.split(" ")[0] : "The books"}: the last four weeks ${u.net >= 0 ? "+" : ""}${formatMoney(u.net * u.weeks)}`, `${u.lines.slice(0, 6).map((l) => `${l.label} ${l.amount >= 0 ? "+" : ""}${formatMoney(l.amount)}/wk`).join(" · ")}.${fm ? "" : " (No financial manager — nobody is watching for trouble.)"}`, "finance", { link: { screen: "Office", params: { tab: "Money" } } }));
  }

  // 13. Letters: at most one decision that has to be answered this week
  s = letterTick(s, ctx);

  // Fold everything into this week's report
  if (s.weeklyReport && (lines.length || costLines.length)) {
    const wr = s.weeklyReport;
    const income = { ...wr.income, lines: [...(wr.income?.lines || []), ...lines], total: (wr.income?.total || 0) + lines.reduce((a, l) => a + l.amount, 0) };
    const costs = { ...wr.costs, lines: [...(wr.costs?.lines || []), ...costLines], total: (wr.costs?.total || 0) + costLines.reduce((a, l) => a + l.amount, 0) };
    s = { ...s, weeklyReport: { ...wr, income, costs, net: income.total + costs.total, balance: budgetOf(s) } };
  }
  return { ...s, clubMeta: { ...(s.clubMeta || {}), lastWeekKey: key, pendingLines: [], pendingCosts: [] } };
}

/** Interviews report back, offers get answers, morale moves, rivals come calling. */
function staffWeek(s0, doneWeek, ctx, rep) {
  let s = s0;
  // Market churn: candidates go elsewhere; 4 new names every 4 weeks
  const held = (c) => c.offer || c.interviewing;
  let market = (s.staffMarket || []).map((c) => (held(c) ? c : { ...c, leavesIn: (c.leavesIn ?? 6) - 1 })).filter((c) => held(c) || (c.leavesIn ?? 1) > 0);
  if (s.currentWeek % 4 === 0) {
    market = market.filter((c, i) => c.interviewed || held(c) || i >= 4);
    const roles = Object.keys(STAFF_ROLES);
    for (let i = 0; i < 4; i++) market.push(localCandidate(s, roles[Math.floor(Math.random() * roles.length)], rep));
  }
  const missing = Object.keys(STAFF_ROLES).filter((r) => !market.some((c) => c.role === r));
  missing.slice(0, 3).forEach((r) => market.push(localCandidate(s, r, rep)));
  s = { ...s, staffMarket: market };

  // Interviews held last week
  s.staffMarket.filter((c) => c.interviewing && !c.interviewed).forEach((c) => {
    s = { ...s, staffMarket: s.staffMarket.map((x) => (x.id === c.id ? { ...x, interviewed: true, interviewing: null, leavesIn: Math.max(x.leavesIn ?? 0, 3) } : x)) };
    const sec = s.staff?.secretary?.name || "The club secretary";
    s = addMail(s, mail(s, `mail_interview_${c.id}`, `Interview: ${c.name} (${STAFF_ROLES[c.role]?.name})`, `${sec}: ${c.name} ${c.flavour.charAt(0).toLowerCase()}${c.flavour.slice(1)} ${c.character === "Loyal" ? "Loyal: once they're in, they're in." : `${c.character}: ${CHARACTERS[c.character].desc}`}\n\nThey'd like ${c.idealContract} season${c.idealContract > 1 ? "s" : ""}, and above all: ${WANTS[c.wants].label.toLowerCase()}. Asking about ${formatMoney(c.wage)} a week. On what we saw, ${c.stars} star${c.stars === 1 ? "" : "s"}.`, "staff", { link: { screen: "Office", params: { tab: "Hiring", candidateId: c.id } }, data: { kind: "staffInterview", candidateId: c.id, candidate: staffSnap({ ...c, interviewed: true }) } }));
  });

  // Offers made last week get an answer
  s.staffMarket.filter((c) => c.offer && (c.offer.season < s.currentSeason || c.offer.week <= doneWeek)).forEach((c) => {
    const yes = hash01(`offer_${c.id}`) < c.offer.chance;
    const wage = Math.round(c.wage * c.offer.wageMult);
    const fee = hireFee({ ...c, wage });
    if (yes && budgetOf(s) >= fee) {
      const hired = { ...c, wage, contract: c.offer.contract, promise: c.offer.promise !== "none" ? { type: c.offer.promise, budgetIdx: ROLE_BUDGET[c.role] ? budgetIndex(s, ROLE_BUDGET[c.role]) : null, season: s.currentSeason, week: s.currentWeek, weeksBelow: 0 } : null };
      // Taking someone's chair: what releasing them cost, and who minded
      const note = replacementNote(s, s.staff?.[c.role], c.role, hired);
      s = hire(s, hired, { mail: false });
      s = addMail(s, mail(s, `mail_offer_${c.id}`, note ? `${c.name} said yes — replaces ${note.replaced}` : `${c.name} said yes`, `${c.name} joins as ${STAFF_ROLES[c.role]?.name.toLowerCase()} on ${formatMoney(wage)} a week for ${c.offer.contract} season${c.offer.contract > 1 ? "s" : ""} (fee ${formatMoney(fee)}).${hired.promise ? ` You promised: ${WANTS[hired.promise.type].label.toLowerCase()}. Break it and they'll remember.` : ""}${note ? `\n\n${note.text}` : ""}`, "staff", { link: { screen: "Office", params: { tab: "Staff" } }, data: { kind: "staffJoined", staffId: c.id, member: staffSnap(hired), ...(note ? { severance: note.severance, replaced: note.replaced, fans: note.fans, morale: note.morale } : {}) } }));
    } else {
      s = { ...s, staffMarket: s.staffMarket.filter((x) => x.id !== c.id) };
      s = addMail(s, mail(s, `mail_offer_${c.id}`, `${c.name} said no`, yes ? `${c.name} would have come, but the club couldn't cover the ${formatMoney(fee)} fee.` : `${c.name} has taken another job. One offer only: they're gone.`, "staff", { data: { kind: "staffCard", role: c.role, staffId: c.id, member: staffSnap({ ...c, interviewed: true }), refused: true, offer: { wage, contract: c.offer.contract, chance: c.offer.chance ?? null } } }));
    }
  });

  // Morale and promises
  const staff = { ...(s.staff || {}) };
  const table = s.league || [];
  const me = table.find((e) => e.teamId === s.playerTeam);
  const winRate = me?.played ? me.won / me.played : 0.4;
  let poach = null;
  Object.entries(staff).forEach(([role, m]) => {
    if (!m) return;
    const bk = ROLE_BUDGET[role];
    const idx = bk ? budgetIndex(s, bk) : 1;
    let target = 62 + (idx - 1) * 6 + (["headCoach", "assistantManager", "analyst"].includes(role) ? (winRate - 0.4) * 40 : 0);
    let morale = m.morale ?? 65;
    let promise = m.promise;
    if (promise && !promise.broken) {
      const broken =
        (promise.type === "budget" && bk && idx < 2 && (promise.weeksBelow || 0) >= 3) ||
        (promise.type === "backing" && bk && promise.budgetIdx != null && idx < promise.budgetIdx);
      if (promise.type === "budget" && bk) promise = { ...promise, weeksBelow: idx < 2 ? (promise.weeksBelow || 0) + 1 : 0 };
      if (broken) {
        promise = { ...promise, broken: true };
        morale -= 25;
        s = { ...s, staffReputation: (s.staffReputation || 0) + 0.5 };
        s = addMail(s, mail(s, `mail_broken_${role}`, `${m.name}: "You promised"`, `${m.name} was promised ${WANTS[m.promise.type].label.toLowerCase()} and feels let down. Morale has crashed, and other staff have heard about it.`, "staff", { data: { kind: "staffCard", role, staffId: m.id ?? null, member: staffSnap({ ...m, role, morale: Math.round(Math.max(0, morale)) }) } }));
      } else target += 6;
    }
    morale += (target - morale) * 0.15;
    staff[role] = { ...m, morale: Math.round(Math.max(0, Math.min(100, morale))), promise };
    // Rivals come calling for good, unsettled or ambitious staff
    const st = staffStars(m.rating);
    if (!poach && st >= 3) {
      const ch = 0.004 * st * (CHARACTERS[m.character]?.poach || 1) * (morale < 45 ? 2 : 1);
      if (hash01(`poach_${role}_${s.currentSeason}_${s.currentWeek}`) < ch) {
        // A league rival, or a club from another league / country (staffSystem.poachSuitor)
        const suitor = poachSuitor(s, m, { rep, roll: (tag) => hash01(`pc_${tag}_${role}_${s.currentSeason}_${s.currentWeek}`) });
        // (id + a snapshot so the mail can show who they want, even after they've gone)
        poach = { role, id: m.id ?? null, name: m.name, club: suitor.club, from: suitor.from, current: m.wage, wage: niceMoney(m.wage * suitor.wageMult), promiseTime: m.promise?.type === "time", member: staffSnap({ ...m, role }) };
      }
    }
  });
  s = { ...s, staff };
  if (poach) ctx.poach = poach;
  return s;
}

/** Season-start grading notice and the inspection itself. */
function gradingWeek(s0) {
  let s = s0;
  const g = gradingStatus(s);
  const insp = inspectionWeek(s);
  const flag = (k) => (s.letters?.seen || {})[k];
  if (s.currentWeek === 2 && !flag(`grading_${s.currentSeason}`)) {
    const target = g.up || g.stay;
    const shortList = target.checks.filter((c) => !c.ok).map((c) => `${c.label} (${c.kind === "number" ? `${c.have.toLocaleString()} of ${c.need.toLocaleString()}` : `${c.have}, needs ${c.need}`})`);
    s = addMail(s, mail(s, "mail_grading", g.up ? `Ground grading for ${g.up.name}` : `Ground grading for ${g.stay.name}`, `${g.up ? `To go up to ${g.up.name}, the ground has to pass the league's inspection.` : `The league checks every ground stays up to standard.`} The inspector comes in week ${insp}. Building work due to finish by the end of the season counts.\n\n${shortList.length ? `Short: ${shortList.join("; ")}.` : "Everything the inspector looks for is in place."}${g.up && !g.stay.ok ? `\n\nThe ground is also ${g.stay.short} short of what ${g.stay.name} itself needs.` : ""}`, "board", { link: { screen: "Stadium", params: { panel: "grading" } } }));
    s = { ...s, letters: { ...(s.letters || {}), seen: { ...(s.letters?.seen || {}), [`grading_${s.currentSeason}`]: 1 } } };
  }
  // Chasing promotion with a ground that would fail: tell the manager in time
  const warn = groundWarningMail(s, s.letters?.seen || {});
  if (warn) {
    s = addMail(s, mail(s, "mail_ground_warning", warn.subject, warn.body, "board", { link: { screen: "Stadium", params: { panel: "grading" } } }));
    s = { ...s, letters: { ...(s.letters || {}), seen: { ...(s.letters?.seen || {}), [warn.key]: 1 } } };
  }
  if (s.currentWeek - 1 === insp && s.grading?.season !== s.currentSeason) {
    const passedUp = g.up ? g.up.ok : null;
    const passedStay = g.stay.ok;
    s = { ...s, grading: { season: s.currentSeason, passedUp, passedStay, upName: g.up?.name || null, failed: [...(g.up?.checks || g.stay.checks)].filter((c) => !c.ok).map((c) => c.label) } };
    const parts = [];
    if (g.up) parts.push(passedUp ? `The ground passed the inspection for ${g.up.name}. Finish in the promotion places and the club goes up.` : `The ground is not up to ${g.up.name}: ${g.up.checks.filter((c) => !c.ok).map((c) => c.label.toLowerCase()).join(", ")}. If the team finishes in the promotion places, the next club in line goes up instead.`);
    if (!passedStay) {
      const fine = stayFine(s);
      s = pay(s, -fine, "general", `League fine: ground below ${g.stay.name} grading`);
      s = { ...s, managerTrust: Math.max(0, (s.managerTrust ?? 65) - 6) };
      parts.push(`The ground also fails ${g.stay.name}'s own grading. The league has fined the club ${formatMoney(fine)} and the board is not impressed.`);
    } else if (!g.up) parts.push(`The ground meets everything ${g.stay.name} asks for.`);
    s = addMail(s, mail(s, "mail_inspection", passedUp === false || !passedStay ? "Ground inspection: failed" : "Ground inspection: passed", parts.join("\n\n"), "board", { link: { screen: "Stadium", params: { panel: "grading" } } }));
  }
  return s;
}

/** One decision a week: a state-triggered letter, or one of the board's questions. */
const LETTER_GAP = 2;
const FILLER_GAP = 4;

function letterTick(s0, ctx) {
  let s = s0;
  if ((s.mailbox || []).some((m) => m.requiresReply && !m.answered && m.season === s.currentSeason)) {
    // Keep one-off triggers for later
    const q = ["poach", "contractWarning", "opened", "trialist"].filter((k) => ctx[k]).map((k) => ({ id: k === "contractWarning" ? "builderWarning" : k === "opened" ? "opening" : k, data: ctx[k] }));
    if (q.length) s = { ...s, letters: { ...(s.letters || {}), queue: [...(s.letters?.queue || []), ...q] } };
    return s;
  }
  if (s.currentWeek < 2) return s;
  // Pacing: urgent one-offs (poaching, an unpaid builder, a new building, a
  // trialist) come straight away; other letters at most every LETTER_GAP weeks,
  // and the board's filler requests at most every FILLER_GAP weeks.
  const now = absWeek(s);
  const lastBlock = s.letters?.lastBlocking ?? -99;
  const urgent = ["poach", "contractWarning", "opened", "trialist"].some((k) => ctx[k]) || (s.letters?.queue || []).length > 0;
  if (!urgent && now - lastBlock < LETTER_GAP) return s;
  const wealth = leagueWealth(s.teams);
  const pick = pickLetter({ ...s, _autoTicket: autoTicketPrice(wealth, myTeam(s)?.reputation ?? 60) }, ctx);
  s = { ...s, letters: pick.letters };
  if (!pick.letter) {
    if (now - lastBlock < FILLER_GAP) return s;
    const before = (s.mailbox || []).length;
    const t = mustReadTick(s);
    return (t.mailbox || []).length > before ? { ...t, letters: { ...(t.letters || {}), lastBlocking: now } } : t;
  }
  s = { ...s, letters: { ...(s.letters || {}), lastBlocking: now } };
  const L = pick.letter;
  const id = `mail_letter_${L.deckId}_${s.currentSeason}_${s.currentWeek}`;
  if ((s.mailbox || []).some((m) => m.id === id)) return s;
  return addMail(s, { id, subject: L.subject, body: L.body, sender: L.sender, type: L.type || "general", link: L.link || null, ...(L.data ? { data: L.data } : {}), read: false, requiresReply: true, choices: L.choices, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now() + 1 });
}

function seasonTick(prev, s0) {
  let s = s0;
  // Last-week home match if the season ended without a week advance
  (prev.matches || []).filter((m) => m.played && (m.homeTeam === prev.playerTeam || isNeutral(m)) && m.week === prev.currentWeek).forEach((m) => {
    if (!processed(s, m.id)) s = processHomeMatch({ ...s, matches: prev.matches, league: prev.league, currentWeek: prev.currentWeek, currentSeason: prev.currentSeason }, m);
  });
  s = { ...s, matches: s0.matches, league: s0.league, currentWeek: s0.currentWeek, currentSeason: s0.currentSeason };

  const table = [...(prev.league || [])].sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst));
  const position = table.findIndex((e) => e.teamId === prev.playerTeam) + 1;
  const rec = (s.seasonHistory || []).find((h) => h.season === prev.currentSeason);
  s = { ...s, fans: seasonFans(s.fans, { position, totalTeams: table.length, competition: rec?.competition, season: prev.currentSeason }) };

  // Sponsor contracts run down
  const expired = [];
  const sponsors = (s.sponsors || []).map((x) => ({ ...x, seasonsLeft: (x.seasonsLeft ?? x.seasons ?? 1) - 1 })).filter((x) => (x.seasonsLeft > 0 ? true : (expired.push(x), false)));
  s = { ...s, sponsors };
  if (expired.length) s = addMail(s, mail(s, "mail_sponsor_expired", `${expired.length} sponsorship deal${expired.length > 1 ? "s" : ""} expired`, `${expired.map((x) => `${x.name} (${getSlot(x.slot)?.name})`).join(", ")} ended. New offers are waiting in Sponsors.`, "sponsor", { link: { screen: "Sponsors" }, data: { kind: "sponsorExpired", sponsors: expired.map((x) => sponsorSnap(x, getSlotFor(s, x.slot)?.name || getSlot(x.slot)?.name)) } }));
  s = { ...s, sponsorOffers: refreshOffers(s) };

  // Staff contracts
  const left = [];
  const staff = {};
  Object.entries(s.staff || {}).forEach(([role, m]) => {
    const contract = (m.contract || 1) - 1;
    if (contract <= 0) left.push({ ...m, role: m.role || role });
    else staff[role] = { ...m, contract };
  });
  s = { ...s, staff };
  if (left.length) s = addMail(s, mail(s, "mail_staff_left", `${left.length} staff contract${left.length > 1 ? "s" : ""} ended`, `${left.map((m) => `${m.name} (${STAFF_ROLES[m.role]?.name})`).join(", ")} reached the end of their contract${left.length > 1 ? "s" : ""}. Renew from this mail (or let them go).`, "staff", { data: { kind: "staffExpired", staff: left, decisions: {} } }));

  // Youth coach lifts the new intake
  const yc = staffStars(staffRating(prev, "youthCoach"));
  if (yc) {
    const prevTeam = myTeam(prev);
    s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? boostIntake(prevTeam, t, yc) : t)) };
  }
  // Decisions left unanswered from last season lapse (they'd block nothing, but clutter the inbox)
  s = { ...s, mailbox: (s.mailbox || []).map((m) => (m.requiresReply && !m.answered && m.season < s.currentSeason ? { ...m, answered: "(lapsed)", read: true } : m)) };
  // Promised pay rises land; the close season lets the pitch recover
  const staffNext = {};
  Object.entries(s.staff || {}).forEach(([role, m]) => {
    staffNext[role] = m.promise?.type === "money" && !m.promise.paid ? { ...m, wage: Math.round(m.wage * 1.1), promise: { ...m.promise, paid: true } } : m;
  });
  s = { ...s, staff: staffNext };
  if (s.pitch) s = { ...s, pitch: { ...s.pitch, condition: Math.max(s.pitch.condition || 50, createPitch(s).condition) } };
  if (s.calendar) s = { ...s, calendar: { ...s.calendar, bookings: [], energy: 10 + 4 } };
  // New kits for the season (Club Look setting, kits.renewSeasonKits) and a mail showing them
  const kitsNew = renewSeasonKits(s);
  if (kitsNew) {
    const km = newKitsMail(myTeam(kitsNew.state), s.currentSeason, kitsNew.changes);
    s = addMail(kitsNew.state, mail(s, "mail_new_kits", km.subject, km.body, "general", { link: { screen: "ClubLook" }, data: km.data }));
  }
  return { ...s, clubMeta: { ...(s.clubMeta || {}), pendingLines: [], pendingCosts: [], lastSeasonClosed: prev.currentSeason } };
}

export function clubHooks(prev, next, action) {
  if (!next?.playerTeam || next === prev) return next;
  try {
    let s = next;
    const t = action.type;
    const newClub = t === "INITIALIZE_GAME_WITH_DATA" || (t === "TAKE_JOB" && prev?.playerTeam !== next.playerTeam);
    // A new career: new kits every season unless switched off in Club Look (old saves have no setting: off)
    if (t === "INITIALIZE_GAME_WITH_DATA") s = { ...s, kitAutoNew: { ...KIT_AUTO_NEW_CAREER } };
    // A new job: the old club's ground, fans, budgets, pitch, diary, builders,
    // bank loans and grants stay behind with it (they used to follow the manager)
    if (newClub) s = ensureClub({ ...s, ground: null, fans: null, clubMeta: null, stadium: t === "INITIALIZE_GAME_WITH_DATA" ? s.stadium : null, ...(t === "TAKE_JOB" ? { budgets: null, pitch: null, calendar: null, contracts: null, loans: null, grants: null, groundPlan: null, sideIncome: null } : {}) }, { fresh: true, established: t === "TAKE_JOB" });
    else if (!s.ground || s.stadium?.v !== 2 || !s.fans || (s.fans.v || 1) < 2 || !s.clubMeta) s = ensureClub(s);
    if (t === "FINALIZE_MATCHDAY") {
      const m = s.matches?.find((x) => x.id === action.payload?.matchId);
      if (m) s = processHomeMatch(s, m);
      if (m?.played && (m.homeTeam === s.playerTeam || m.awayTeam === s.playerTeam)) s = commitWinBonusGame(s, m); // the win bonus it was played on (budgets.js)
    } else if (t === "ADVANCE_WEEK") {
      s = weeklyTick(prev, s);
    } else if (t === "ADVANCE_SEASON" && !action._closed) {
      s = seasonTick(prev, s);
    } else if (t === "PRESS_CONFERENCE" && s.dynamics && prev.dynamics) {
      const d = (s.dynamics.fanMood || 0) - (prev.dynamics.fanMood || 0);
      if (d && s.fans) {
        const segments = {};
        Object.entries(s.fans.segments).forEach(([k, v]) => (segments[k] = { mood: Math.max(0, Math.min(100, v.mood + d * 25)) }));
        s = { ...s, fans: { ...s.fans, segments, drivers: [{ label: "Press conference", delta: Math.round(d * 250) / 10, season: s.currentSeason, week: s.currentWeek }, ...(s.fans.drivers || [])].slice(0, 14) } };
      }
    }
    if (prev && next.facilities !== prev.facilities && t !== "LOAD_GAME" && !newClub && s.ground) {
      const g = syncGroundFromFacilities(s.ground, next.facilities);
      if (g !== s.ground) s = withGround(s, g);
    }
    return s;
  } catch (e) {
    console.warn("Club hooks failed:", e);
    return next;
  }
}

/**
 * Runs after every action (gameReducer): staff ratings follow the club's
 * league (staffRelativity.js: old saves' staff are converted once, and a
 * promotion or relegation re-rates everyone), and sponsor offers priced
 * before offers were tied to league, reputation and fans (no `basis`) are
 * replaced once. Signed deals keep what was agreed. Returns `state` itself
 * when nothing changed.
 */
export function relativityHooks(state) {
  if (!state?.playerTeam) return state;
  let s = state;
  try {
    s = syncStaffRelativity(s);
  } catch (e) {
    console.warn("Staff relativity sync failed:", e);
  }
  try {
    if ((s.sponsorOffers || []).some((o) => o && o.slot && !o.basis) && s.teams?.some((t) => t.id === s.playerTeam)) {
      s = { ...s, sponsorOffers: refreshOffers({ ...s, sponsorOffers: s.sponsorOffers.filter((o) => o && o.basis) }) };
    }
  } catch (e) {
    console.warn("Sponsor offer re-pricing failed:", e);
  }
  return s;
}

export { ordinal, STAND_KEYS };
