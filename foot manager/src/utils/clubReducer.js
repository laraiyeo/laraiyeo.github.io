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
import { STAFF_ROLES, FACILITY_DEFS, formatMoney, staffStars } from "./clubSystems";
import {
  BUILDINGS, buildCost, upgradeCost, buildWeeksFor, canBuild, createGround, facilitiesFromGround, syncGroundFromFacilities,
  tickConstruction, groundEffects, migrateStadium, recomputeStadium, priceStandChange, cornerCost, STAND_DEFS, STAND_KEYS,
  CORNER_KEYS, stadiumUpkeep, MAX_ROWS,
} from "./groundBuilder";
import { refreshOffers, migrateSponsor, weeklySponsorPayments, homeSponsorPayments, getSlot, SPONSOR_SLOTS } from "./sponsors";
import { createFans, computeAttendance, weeklyFans, matchdayMoodEffects, seasonFans, fansSentiment, nextHomeMatch, ordinal } from "./fans";
import { generateMarket, hireFee, severance, courseCost, canTakeCourse, renewTerms, applyStaffWeek, boostIntake, candidateFor } from "./staffSystem";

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
};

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
  if (!amount) return s;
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

const mail = (s, id, subject, body, type = "general") => ({ id: `${id}_${Date.now()}_${(seq = (seq + 1) % 100000)}`, subject, body, type, read: false, week: s.currentWeek, season: s.currentSeason, timestamp: Date.now() });
const addMail = (s, m) => ({ ...s, mailbox: [m, ...(s.mailbox || [])].slice(0, 200) });

const withGround = (s, ground) => ({ ...s, ground, facilities: facilitiesFromGround(ground, s.facilities) });
const setPlot = (ground, plotId, fn) => ({ ...ground, plots: ground.plots.map((p) => (p.id === plotId ? fn(p) : p)) });

// ─────────────────────────────────────────────────────────────────────────────
// Migration
// ─────────────────────────────────────────────────────────────────────────────

export function ensureClub(state, { fresh = false } = {}) {
  if (!state?.playerTeam) return state;
  const team = myTeam(state);
  if (!team) return state;
  const rep = team.reputation ?? 60;
  let s = state;
  if (!s.stadium || s.stadium.v !== 2) s = { ...s, stadium: migrateStadium(s.stadium, rep, s.facilities, fresh) };
  if (!s.ground) s = withGround(s, createGround(s.facilities, rep));
  if (!s.fans) s = { ...s, fans: createFans(team) };
  if ((s.sponsors || []).some((x) => !x.slot)) s = { ...s, sponsors: s.sponsors.map(migrateSponsor) };
  if ((s.sponsorOffers || []).some((o) => !o.slot) || (!s.sponsorOffers?.length && (s.sponsors || []).length < SPONSOR_SLOTS.length)) s = { ...s, sponsorOffers: refreshOffers(s, true) };
  if (!s.staffMarket?.length) s = { ...s, staffMarket: generateMarket(s) };
  else if (s.staffMarket.length < 8) s = { ...s, staffMarket: [...s.staffMarket, ...generateMarket(s, 0).slice(0, 14 - s.staffMarket.length)] };
  if (!s.clubMeta) s = { ...s, clubMeta: { lastWeekKey: null, pendingLines: [] } };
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
  if (!p || p.owned || budgetOf(s) < p.price) return s;
  const ground = setPlot(s.ground, plotId, (q) => ({ ...q, owned: true }));
  return pay({ ...s, ground }, -p.price, "facility", `Bought the houses on plot ${p.x + 1}-${p.y + 1}`);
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
  const cost = on ? cornerCost(s.stadium, ck) : 200_000;
  if (budgetOf(s) < cost) return s;
  const stadium = recomputeStadium({ ...s.stadium, corners: { ...(s.stadium.corners || {}), [ck]: on } });
  return pay({ ...s, stadium }, -cost, "facility", `${ck.toUpperCase()} corner ${on ? "filled in" : "cleared"}`);
}

function signOffer(s, offer) {
  if (!offer?.slot || (s.sponsors || []).some((x) => x.slot === offer.slot)) return s;
  const slot = getSlot(offer.slot);
  const home = nextHomeMatch(s);
  const baseCrowd = slot.pay === "home" ? computeAttendance(s, home).attendance : null;
  const deal = { ...offer, id: `sponsor_${offer.slot}_${Date.now()}`, type: offer.slot, seasonsLeft: offer.seasons, signedSeason: s.currentSeason, signedWeek: s.currentWeek, baseCrowd, weeklyAmount: slot.pay === "weekly" ? offer.amount : Math.round(offer.amount / 2) };
  let next = { ...s, sponsors: [...(s.sponsors || []), deal], sponsorOffers: (s.sponsorOffers || []).filter((o) => o.slot !== offer.slot) };
  next = addMail(next, mail(next, `mail_sponsor_${offer.slot}`, `${offer.name} signs as ${slot.name}`, `${offer.name} will pay ${formatMoney(offer.amount)} ${slot.pay === "weekly" ? "every week" : "every home match (more if the crowd grows)"} for ${offer.seasons} season${offer.seasons > 1 ? "s" : ""}.${offer.signingBonus ? ` Signing bonus: ${formatMoney(offer.signingBonus)}.` : ""}`, "sponsor"));
  if (offer.signingBonus) next = pay(next, offer.signingBonus, "sponsor", `${offer.name} signing bonus (${slot.name})`);
  return next;
}

function endSponsor(s, slotId) {
  const deal = (s.sponsors || []).find((x) => x.slot === slotId);
  if (!deal) return s;
  const penalty = Math.round(deal.amount * (deal.pay === "home" ? 3 : 6));
  let next = { ...s, sponsors: s.sponsors.filter((x) => x.slot !== slotId) };
  next = { ...next, sponsorOffers: refreshOffers(next) };
  return pay(next, -penalty, "sponsor", `Ended ${deal.name} deal early (${getSlot(slotId)?.name})`);
}

function hire(s, candidate) {
  if (!candidate || !STAFF_ROLES[candidate.role]) return s;
  const fee = hireFee(candidate);
  if (budgetOf(s) < fee) return s;
  const prev = s.staff?.[candidate.role];
  let next = {
    ...s,
    staff: { ...(s.staff || {}), [candidate.role]: { ...candidate, hiredSeason: s.currentSeason, hiredWeek: s.currentWeek } },
    staffMarket: (s.staffMarket || []).filter((c) => c.id !== candidate.id),
  };
  if (prev) next = pay(next, -severance(prev), "staff", `Paid off ${prev.name} (${STAFF_ROLES[prev.role]?.name})`);
  return pay(next, -fee, "staff", `Hired ${candidate.name} as ${STAFF_ROLES[candidate.role].name} (${staffStars(candidate.rating)}★)`);
}

function fire(s, role) {
  const m = s.staff?.[role];
  if (!m) return s;
  const staff = { ...s.staff };
  delete staff[role];
  return pay({ ...s, staff }, -severance(m), "staff", `Released ${m.name} (${STAFF_ROLES[role]?.name || role})`);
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

function renew(s, role) {
  const m = s.staff?.[role];
  if (!m) return s;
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

export function clubReducer(state, action) {
  const s = ensureClub(state);
  if (!s?.playerTeam || !s.ground) return state;
  const p = action.payload || {};
  switch (action.type) {
    case clubActions.BUILD_ON_PLOT: return build(s, p.plotId, p.type);
    case clubActions.UPGRADE_BUILDING: return upgrade(s, p.plotId);
    case clubActions.DEMOLISH_BUILDING: return demolish(s, p.plotId);
    case clubActions.BUY_PLOT: return buyPlot(s, p.plotId);
    case clubActions.CUSTOMIZE_STAND: return customizeStand(s, p.stand, p.change);
    case clubActions.TOGGLE_CORNER: return toggleCorner(s, p.corner);
    case clubActions.SIGN_SPONSOR_OFFER: return signOffer(s, (s.sponsorOffers || []).find((o) => o.id === p.offerId) || p.offer);
    case clubActions.END_SPONSOR: return endSponsor(s, p.slot);
    case clubActions.STAFF_COURSE: return course(s, p.role);
    case clubActions.STAFF_RENEW: return renew(s, p.role);
    case "UPGRADE_FACILITY": return legacyUpgradeFacility(s, p.facilityKey || p.key);
    case "UPGRADE_STAND": return legacyUpgradeStand(s, p.standKey);
    case "HIRE_STAFF": return hire(s, p.candidate);
    case "FIRE_STAFF": return fire(s, p.role);
    case "REFRESH_STAFF_MARKET": return { ...s, staffMarket: generateMarket(s) };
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
  const mail = (s.mailbox || []).find((m) => m.id === id);
  if (!mail) return s;
  const choice = (mail.choices || []).find((c) => c.label === answer);
  let next = {
    ...s,
    mailbox: s.mailbox.map((m) => (m.id === id ? { ...m, read: true, answered: answer, answeredAt: Date.now() } : m)),
  };
  const e = choice?.effect || {};
  if (e.trust) next = { ...next, managerTrust: Math.max(0, Math.min(100, (next.managerTrust ?? 65) + e.trust)) };
  if (e.morale) {
    next = {
      ...next,
      teams: next.teams.map((t) =>
        t.id === next.playerTeam
          ? { ...t, players: t.players.map((x) => ({ ...x, morale: Math.max(5, Math.min(100, (x.morale ?? 75) + e.morale)) })) }
          : t,
      ),
    };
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
  }
  if (e.fans && next.fans) {
    const seg = {};
    Object.entries(next.fans.segments || {}).forEach(([k, v]) => (seg[k] = { ...v, mood: Math.max(5, Math.min(100, (v.mood ?? 60) + e.fans)) }));
    next = { ...next, fans: { ...next.fans, segments: seg } };
  }
  if (e.academy) next = { ...next, academyBoost: Math.max(0, (next.academyBoost || 0) + e.academy) };
  return next;
}

// ─────────────────────────────────────────────────────────────────────────────
// Home matches
// ─────────────────────────────────────────────────────────────────────────────

const processed = (s, matchId) => (s.fans?.attendance || []).some((a) => a.matchId === matchId);

export function processHomeMatch(s, match) {
  if (!match?.played || match.homeTeam !== s.playerTeam || processed(s, match.id)) return s;
  const opp = s.teams.find((t) => t.id === match.awayTeam);
  const att = computeAttendance(s, match);
  const sponsorPays = homeSponsorPayments(s, att.attendance);
  const sponsorTotal = sponsorPays.reduce((a, x) => a + x.amount, 0);
  const gate = att.ticketRevenue + att.concessionRevenue + att.hospitalityRevenue + att.buildingsRevenue;
  const vs = `${match.isCup ? `${match.competition || "Cup"} ` : ""}vs ${opp?.name || "opponent"}`;
  let next = pay(s, gate, "matchday", `Matchday ${vs}: ${att.attendance.toLocaleString()} fans — tickets ${formatMoney(att.ticketRevenue)}, food & drink ${formatMoney(att.concessionRevenue)}, hospitality ${formatMoney(att.hospitalityRevenue)}, ground ${formatMoney(att.buildingsRevenue)}`, { matchId: match.id });
  if (sponsorTotal > 0) {
    next = pay(next, sponsorTotal, "sponsor", `Home sponsors ${vs} (${sponsorPays.length} deal${sponsorPays.length > 1 ? "s" : ""}): ${sponsorPays.map((x) => `${x.name} ${formatMoney(x.amount)}`).join(", ")}`, { matchId: match.id, details: sponsorPays });
  }
  const record = {
    matchId: match.id, season: s.currentSeason, week: match.week, opponent: opp?.name || "Opponent", opponentId: opp?.id, isCup: !!match.isCup, competition: match.competition || null,
    result: { f: match.homeScore, a: match.awayScore },
    attendance: att.attendance, homeAttendance: att.homeAttendance, awayFans: att.awayFans, capacity: att.capacity, turnedAway: att.turnedAway, demandFans: att.demandFans,
    segments: att.segments, reasons: att.reasons, weather: att.weather, price: att.price, promo: att.promo, queue: Math.round(att.queue * 100) / 100,
    revenue: { tickets: att.ticketRevenue, food: att.concessionRevenue, hospitality: att.hospitalityRevenue, ground: att.buildingsRevenue, sponsors: sponsorTotal },
  };
  const fans = matchdayMoodEffects({ ...next.fans, attendance: [...(next.fans.attendance || []), record].slice(-120) }, att);
  const meta = next.clubMeta || { pendingLines: [] };
  const pendingLines = [
    ...(meta.pendingLines || []),
    { label: `Gate ${vs}`, amount: gate, icon: "ticket", color: "#4DA3FF" },
    ...(sponsorTotal ? [{ label: "Home sponsors", amount: sponsorTotal, icon: "megaphone", color: "#FFC94A" }] : []),
  ];
  next = { ...next, fans, clubMeta: { ...meta, pendingLines } };
  const top = [...att.reasons].filter((r) => r.key !== "regulars").sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 3);
  return addMail(next, mail(next, `mail_gate_${match.id}`, `Matchday report: ${att.attendance.toLocaleString()} at home ${vs}`, `${att.attendance.toLocaleString()} of ${att.capacity.toLocaleString()} (${Math.round(att.fill * 100)}%)${att.turnedAway ? `, ${att.turnedAway.toLocaleString()} turned away` : ""}. ${top.map((r) => `${r.label}: ${r.value > 0 ? "+" : ""}${r.value.toLocaleString()}`).join(" · ")}. Takings ${formatMoney(gate + sponsorTotal)}.`, "fans"));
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
  if ((s.mailbox || []).some((m) => m.requiresReply && !m.answered)) return s;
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

function weeklyTick(prev, s0) {  const key = `${s0.currentSeason}_${s0.currentWeek}`;
  if (s0.clubMeta?.lastWeekKey === key) return s0;
  const doneWeek = s0.currentWeek - 1;
  let s = s0;
  (s.matches || []).filter((m) => m.week === doneWeek && m.played && m.homeTeam === s.playerTeam).forEach((m) => (s = processHomeMatch(s, m)));
  const lines = [...(s.clubMeta?.pendingLines || [])];
  const costLines = [];

  // Construction
  const { ground, finished } = tickConstruction(s.ground);
  if (ground !== s.ground) s = withGround(s, ground);
  if (finished.length) {
    finished.forEach((f) => {
      s = addMail(s, mail(s, `mail_built_${f.type}`, `${BUILDINGS[f.type].name} ${f.level > 1 ? `upgraded to level ${f.level}` : "opened"}`, `${BUILDINGS[f.type].name} (level ${f.level}) is finished. ${BUILDINGS[f.type].describe(f.level)}.`, "general"));
    });
  }

  // Weekly kit sponsors
  const kit = weeklySponsorPayments(s);
  const kitTotal = kit.reduce((a, x) => a + x.amount, 0);
  if (kitTotal > 0) {
    s = pay(s, kitTotal, "sponsor", `Shirt & kit sponsors (week ${s.currentWeek}): ${kit.map((x) => `${x.name} (${getSlot(x.slot)?.name}) ${formatMoney(x.amount)}`).join(", ")}`, { details: kit });
    lines.push({ label: "Shirt & kit sponsors", amount: kitTotal, icon: "shirt", color: "#FFC94A" });
  }

  // Ground income that runs all week
  const ge = groundEffects(s.ground);
  const rep = myTeam(s)?.reputation ?? 60;
  const museum = ge.museumLevel * 1500 * 12;
  const hotel = Math.round(ge.hotelLevel * 60 * 7 * 140 * Math.min(0.95, 0.5 + rep / 200));
  if (museum + hotel > 0) {
    s = pay(s, museum + hotel, "income", `Ground income: ${[museum && `museum ${formatMoney(museum)}`, hotel && `hotel ${formatMoney(hotel)}`].filter(Boolean).join(", ")}`);
    lines.push({ label: "Museum & hotel", amount: museum + hotel, icon: "library", color: "#C7A15A" });
  }
  const upkeep = ge.upkeep + stadiumUpkeep(s.stadium);
  if (upkeep > 0) {
    s = pay(s, -upkeep, "upkeep", `Ground & stadium upkeep (week ${s.currentWeek})`);
    costLines.push({ label: "Ground upkeep", amount: -upkeep, icon: "construct", color: "#FF9F0A" });
  }

  // Staff: specialist coaching, physio
  const sw = applyStaffWeek(s, { trainingPitch: ge.trainingPitch });
  s = { ...s, teams: sw.teams };

  // Fans
  const fans = weeklyFans(s, doneWeek);
  s = { ...s, fans };
  if (s.dynamics) s = { ...s, dynamics: { ...s.dynamics, fanMood: Math.max(-0.5, Math.min(0.5, (s.dynamics.fanMood || 0) * 0.6 + fansSentiment(fans) * 0.4)) } };

  // Sponsor offers & staff market churn
  s = { ...s, sponsorOffers: refreshOffers(s) };
  if (s.currentWeek % 4 === 0) {
    const market = [...(s.staffMarket || [])];
    market.splice(0, 4);
    for (let i = 0; i < 4; i++) market.push(candidateFor(Object.keys(STAFF_ROLES)[Math.floor(Math.random() * Object.keys(STAFF_ROLES).length)], rep));
    s = { ...s, staffMarket: market };
  }

  // Must-read mail: a decision the board expects an answer to this week
  s = mustReadTick(s);

  // Fold everything into this week's report
  if (s.weeklyReport && (lines.length || costLines.length)) {
    const wr = s.weeklyReport;
    const income = { ...wr.income, lines: [...(wr.income?.lines || []), ...lines], total: (wr.income?.total || 0) + lines.reduce((a, l) => a + l.amount, 0) };
    const costs = { ...wr.costs, lines: [...(wr.costs?.lines || []), ...costLines], total: (wr.costs?.total || 0) + costLines.reduce((a, l) => a + l.amount, 0) };
    s = { ...s, weeklyReport: { ...wr, income, costs, net: income.total + costs.total, balance: budgetOf(s) } };
  }
  return { ...s, clubMeta: { ...(s.clubMeta || {}), lastWeekKey: key, pendingLines: [] } };
}

function seasonTick(prev, s0) {
  let s = s0;
  // Last-week home match if the season ended without a week advance
  (prev.matches || []).filter((m) => m.played && m.homeTeam === prev.playerTeam && m.week === prev.currentWeek).forEach((m) => {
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
  if (expired.length) s = addMail(s, mail(s, "mail_sponsor_expired", `${expired.length} sponsorship deal${expired.length > 1 ? "s" : ""} expired`, `${expired.map((x) => `${x.name} (${getSlot(x.slot)?.name})`).join(", ")} ended. New offers are waiting in Sponsors.`, "sponsor"));
  s = { ...s, sponsorOffers: refreshOffers(s) };

  // Staff contracts
  const left = [];
  const staff = {};
  Object.entries(s.staff || {}).forEach(([role, m]) => {
    const contract = (m.contract || 1) - 1;
    if (contract <= 0) left.push(m);
    else staff[role] = { ...m, contract };
  });
  s = { ...s, staff };
  if (left.length) s = addMail(s, mail(s, "mail_staff_left", `${left.length} staff contract${left.length > 1 ? "s" : ""} ended`, `${left.map((m) => `${m.name} (${STAFF_ROLES[m.role]?.name})`).join(", ")} left the club. Renew contracts in the Staff screen before the summer to keep people.`, "staff"));

  // Youth coach lifts the new intake
  const yc = staffStars(prev.staff?.youthCoach?.rating || 0);
  if (yc) {
    const prevTeam = myTeam(prev);
    s = { ...s, teams: s.teams.map((t) => (t.id === s.playerTeam ? boostIntake(prevTeam, t, yc) : t)) };
  }
  return { ...s, clubMeta: { ...(s.clubMeta || {}), pendingLines: [], lastSeasonClosed: prev.currentSeason } };
}

export function clubHooks(prev, next, action) {
  if (!next?.playerTeam || next === prev) return next;
  try {
    let s = next;
    const t = action.type;
    const newClub = t === "INITIALIZE_GAME_WITH_DATA" || (t === "TAKE_JOB" && prev?.playerTeam !== next.playerTeam);
    if (newClub) s = ensureClub({ ...s, ground: null, fans: null, clubMeta: null, stadium: t === "INITIALIZE_GAME_WITH_DATA" ? s.stadium : null }, { fresh: true });
    else if (!s.ground || s.stadium?.v !== 2 || !s.fans || !s.clubMeta) s = ensureClub(s);
    if (t === "FINALIZE_MATCHDAY") {
      const m = s.matches?.find((x) => x.id === action.payload?.matchId);
      if (m) s = processHomeMatch(s, m);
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

export { ordinal, STAND_KEYS };
