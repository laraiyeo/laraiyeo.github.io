/**
 * events.js — the club calendar: fundraisers, community days and business.
 *
 * Local Hero's time economy: you (the manager) have 2 slots a week (up to 6
 * as the Club Offices grow, slotCapacity). Events cost nothing to put on: what
 * they use is the club's helpers (volunteers and staff). Every event booked in
 * the 8-week calendar holds its helpers until it has run, so the pool decides
 * how much the calendar can hold. The pool grows with the clubhouse (the bar
 * and each renovation), the stewards and the community officer's people, and
 * the events budget (expenses that keep more volunteers coming). Events must be
 * booked a few weeks ahead, can't be repeated too often, and the bigger ones
 * need the clubhouse renovated first. Results come in at the end of the week.
 * A Personal Assistant books events for you (without using your slots).
 */
import { moneyScale, niceMoney, absWeek, myTeam, hash01 } from "./clubScale";
import { groundEffects, buildingLevel, BUILDINGS } from "./groundBuilder";
import { staffStars, getFacilityLevel } from "./clubSystems";
import { budgetIndex } from "./budgets";
import { groundWeather, WEATHER } from "./fans";
import { staffMember, staffRating } from "./staffRelativity";

/** Events a week can hold with the first Club Offices (yours, the PA's and office business share them). */
export const CHAIRMAN_SLOTS = 2;
/** ...and with the Club Offices fully built. */
export const MAX_SLOTS = 6;
/** The PA fills at most this many of a week's slots, leaving the rest for you. */
export const PA_SLOTS = 1;

/** Club Offices level (the Commercial Dept building, 1-10). */
export const officeLevel = (state) => Math.max(1, Number(getFacilityLevel(state?.facilities, "commercialDept")) || 1);

/** A week's slots grow with the Club Offices: 2 at level 1-3, then one more every two levels, 6 at level 10. */
export const slotsForLevel = (lv) => Math.min(MAX_SLOTS, CHAIRMAN_SLOTS + Math.floor(Math.max(0, (Number(lv) || 1) - 1) / 2.25));

export const slotCapacity = (state) => slotsForLevel(officeLevel(state));

/** The next Club Offices level that adds a slot (null when it can't grow any more). */
export function nextSlotLevel(state) {
  const now = slotCapacity(state);
  for (let lv = officeLevel(state) + 1; lv <= 10; lv++) if (slotsForLevel(lv) > now) return lv;
  return null;
}

/** The PA's share: one, two once the offices hold five or more. */
export const paSlots = (state) => (slotCapacity(state) >= 5 ? 2 : PA_SLOTS);
export const CALENDAR_WEEKS = 8;

const CLUBHOUSE = BUILDINGS.clubhouse.levelNames;

/**
 * money: [lo, hi] raised at top-flight scale (free to put on: cost stays 0) ·
 * helpers: held from booking until it has run · lead: weeks ahead it must be
 * booked · cooldown: weeks
 */
export const EVENTS = [
  { id: "pubCollection", name: "Collection round the pubs", icon: "beer", kind: "Fundraiser", cost: 0, helpers: 1, lead: 0, cooldown: 2, money: [30_000, 60_000], desc: "Buckets in every pub near the ground on a Friday night.", effects: { fans: { core: 0.5 } } },
  { id: "bagPack", name: "Supermarket bag pack", icon: "bag-handle", kind: "Fundraiser", cost: 0, helpers: 2, lead: 0, cooldown: 4, money: [25_000, 60_000], desc: "Players and volunteers pack bags for tips. Families love it.", effects: { fans: { families: 1 } } },
  { id: "stadiumTours", name: "Stadium tours", icon: "walk", kind: "Fundraiser", cost: 0, helpers: 1, lead: 0, cooldown: 1, money: [50_000, 110_000], museumBonus: 0.2, desc: "Dressing rooms, tunnel and dugouts. Better with a museum.", effects: {} },
  { id: "openTraining", name: "Open training day", icon: "football", kind: "Community", cost: 0, helpers: 1, lead: 1, cooldown: 4, money: [40_000, 90_000], outdoor: true, desc: "Fans watch the squad train and queue for autographs.", effects: { fans: { families: 2, casuals: 1 }, followers: 0.01 } },
  { id: "pitchHire", name: "Hire out the pitch", icon: "football-outline", kind: "Fundraiser", cost: 0, helpers: 1, lead: 0, cooldown: 2, money: [20_000, 60_000], outdoor: true, pitchWear: 3, desc: "Corporate five-a-side and Sunday league finals. The pitch takes a few divots.", effects: {} },
  { id: "pressDay", name: "Media day", icon: "camera", kind: "Community", cost: 0, helpers: 1, lead: 0, cooldown: 4, money: [0, 0], desc: "Open doors for the press and the club channel.", effects: { followers: 0.015 } },
  { id: "fanForum", name: "Fan forum", icon: "chatbubbles", kind: "Community", cost: 0, helpers: 1, lead: 0, cooldown: 6, money: [0, 0], desc: "Q&A with supporters' groups. They like being asked.", effects: { fans: { ultras: 2, core: 2, families: 1, casuals: 1 } } },
  { id: "communityVisit", name: "Community visits", icon: "heart", kind: "Community", cost: 0, helpers: 1, lead: 0, cooldown: 3, money: [0, 0], desc: "Hospitals, schools and care homes.", effects: { fans: { families: 2, core: 1 }, reputation: 0.5 } },
  { id: "crowdfunder", name: "Crowdfunder", icon: "people-circle", kind: "Fundraiser", cost: 0, helpers: 1, lead: 1, cooldown: 12, money: [30_000, 140_000], moodScaled: true, desc: "Ask the fans to chip in. How much depends how they feel.", effects: {} },
  { id: "quizNight", name: "Quiz night", icon: "help-circle", kind: "Fundraiser", cost: 0, helpers: 2, lead: 1, cooldown: 3, money: [85_000, 175_000], needs: { clubhouse: 1 }, desc: "Teams of six, a raffle and a bar.", effects: { fans: { core: 1 } } },
  { id: "raceNight", name: "Race night", icon: "trophy", kind: "Fundraiser", cost: 0, helpers: 2, lead: 1, cooldown: 4, money: [85_000, 225_000], needs: { clubhouse: 3 }, desc: "Recorded horse racing and a tote.", effects: { fans: { core: 0.5, casuals: 1 } } },
  { id: "comedyNight", name: "Comedy night", icon: "happy", kind: "Fundraiser", cost: 0, helpers: 2, lead: 1, cooldown: 4, money: [100_000, 240_000], needs: { clubhouse: 3 }, desc: "A circuit comic and a full bar.", effects: { fans: { casuals: 1 } } },
  { id: "sponsorsEvening", name: "Sponsors' evening", icon: "wine", kind: "Business", cost: 0, helpers: 2, lead: 1, cooldown: 6, money: [110_000, 380_000], needs: { clubhouse: 2 }, desc: "Wine, canapés and the rate card. New deals come quicker for a while.", effects: { sponsorBoost: 6 } },
  { id: "golfDay", name: "Corporate golf day", icon: "golf", kind: "Business", cost: 0, helpers: 2, lead: 2, cooldown: 8, money: [90_000, 270_000], needs: { hospitality: 2 }, outdoor: true, desc: "Eighteen holes with the club's partners.", effects: { fans: { corporate: 2 }, sponsorBoost: 3 } },
  { id: "kitLaunch", name: "Kit launch party", icon: "shirt", kind: "Fundraiser", cost: 0, helpers: 2, lead: 2, cooldown: 20, money: [140_000, 460_000], desc: "Players model next season's shirt. Shop tills ring all week.", effects: { fans: { casuals: 2 }, followers: 0.02 } },
  { id: "seasonTicketDrive", name: "Season-ticket drive", icon: "card", kind: "Community", cost: 0, helpers: 1, lead: 2, cooldown: 20, money: [35_000, 115_000], desc: "Early-bird prices and a stall in town.", effects: { fans: { core: 3 }, fanBase: 0.005 } },
  { id: "youthTournament", name: "Youth tournament", icon: "medal", kind: "Community", cost: 0, helpers: 2, lead: 3, cooldown: 12, money: [30_000, 120_000], needs: { youthAcademy: 1 }, outdoor: true, desc: "Thirty-two local junior teams on the training pitches. You might spot one.", effects: { fans: { families: 3 }, trialist: 0.4 } },
  { id: "trialDay", name: "Academy trial day", icon: "school", kind: "Football", cost: 0, helpers: 1, lead: 1, cooldown: 8, money: [0, 0], needs: { youthAcademy: 1 }, desc: "Open trials for 13–16 year olds. The Head of Youth picks the best.", effects: { trialist: 1 } },
  { id: "legendsMatch", name: "Legends match", icon: "star", kind: "Fundraiser", cost: 0, helpers: 3, lead: 3, cooldown: 16, money: [200_000, 800_000], outdoor: true, pitchWear: 8, desc: "Old favourites pull their boots back on. The pitch suffers.", effects: { fans: { core: 2, ultras: 2 }, followers: 0.01 } },
  { id: "galaDinner", name: "Gala dinner", icon: "restaurant", kind: "Business", cost: 0, helpers: 3, lead: 2, cooldown: 10, money: [250_000, 950_000], needs: { clubhouse: 4 }, desc: "Black tie, an auction and a guest speaker.", effects: { fans: { corporate: 3 }, reputation: 1 } },
  { id: "summerConcert", name: "Concert at the ground", icon: "musical-notes", kind: "Fundraiser", cost: 0, helpers: 3, lead: 4, cooldown: 30, money: [1_000_000, 3_000_000], outdoor: true, pitchWear: 25, desc: "A headline act on a stage over the pitch. Huge money — and a ruined pitch.", effects: { followers: 0.02 } },
  { id: "boardLunch", name: "Lunch with the board", icon: "briefcase", kind: "Business", cost: 0, helpers: 0, lead: 0, cooldown: 8, money: [0, 0], desc: "Keep the people who pay you on side. Works best while results are fine; each lunch in a season counts for less, and no lunch saves a manager under review.", effects: { trust: 3 } },
];

/** Board-trust gain from a lunch, by lunch number in the season (4th and later: nothing). */
const LUNCH_TRUST = [3, 2, 1];

/** Recent competitive results of the manager's club, newest last ("W" / "D" / "L"). */
function recentResults(state, n = 5) {
  const me = state.playerTeam;
  return (state.matches || [])
    .filter((m) => m.played && !m.isFriendly && (m.homeTeam === me || m.awayTeam === me))
    .sort((a, b) => (a.season ?? state.currentSeason) - (b.season ?? state.currentSeason) || (a.week || 0) - (b.week || 0))
    .slice(-n)
    .map((m) => {
      const f = m.homeTeam === me ? m.homeScore : m.awayScore;
      const a = m.homeTeam === me ? m.awayScore : m.homeScore;
      return f > a ? "W" : f < a ? "L" : "D";
    });
}

/**
 * What a lunch with the board does now: { trust, why }. It can't be farmed or
 * used to talk your way out of trouble —
 *   • under a board review (or confidence below 45%) it does nothing: the board want results;
 *   • a poor run (one win or fewer in five) halves it;
 *   • each lunch in the same season counts for less (3, 2, 1, then nothing);
 *   • a board that already rates you highly (75%+) has little left to give.
 */
export function lunchTrust(state) {
  const trust = state.managerTrust ?? 65;
  const lunches = (state.calendar?.history || []).filter((h) => h.eventId === "boardLunch" && h.season === state.currentSeason).length;
  if (state.jobReview || trust < 45) return { trust: 0, why: "The board ate, listened and want results, not lunches." };
  let gain = LUNCH_TRUST[lunches] ?? 0;
  if (!gain) return { trust: 0, why: "Another lunch this season — the board have heard it all before." };
  const res = recentResults(state);
  const wins = res.filter((r) => r === "W").length;
  if (res.length >= 4 && wins <= 1) gain = Math.floor(gain / 2);
  if (trust >= 75) gain = Math.min(gain, 1);
  if (!gain) return { trust: 0, why: wins <= 1 ? "Pleasant enough, but the results did the talking." : "They like you already; nothing more to gain." };
  return { trust: gain, why: lunches ? "Useful, though the board have heard most of it before." : "The board appreciated the update." };
}
export const getEvent = (id) => EVENTS.find((e) => e.id === id);

export const createCalendar = () => ({ energy: 10, bookings: [], cooldowns: {}, history: [], boost: 0 });

/** Helpers the clubhouse brings: a few without one, three more with the bar and with each renovation. */
export const CLUBHOUSE_HELPERS = 3;
export const BASE_HELPERS = 4;
/** Extra volunteers the events budget keeps coming (expenses, food, kit). */
export const EVENTS_BUDGET_HELPERS = [0, 1, 2, 4];

/**
 * Helper pool: volunteers drawn by the clubhouse (the bar first, more with
 * each renovation), plus stewards (stadium manager), the community officer's
 * people and the events budget.
 */
export function helpersMax(state) {
  const sm = staffStars(staffRating(state, "stadiumManager"));
  const wf = staffStars(staffRating(state, "welfareOfficer"));
  const ch = Math.max(0, Number(groundEffects(state?.ground).clubhouseLevel) || 0);
  return BASE_HELPERS + ch * CLUBHOUSE_HELPERS + sm + wf + EVENTS_BUDGET_HELPERS[budgetIndex(state, "events")];
}

/** Helpers held by events booked in the calendar that haven't run yet. */
export function helpersInUse(state) {
  return (state?.calendar?.bookings || [])
    .filter((b) => b.status === "booked")
    .reduce((a, b) => a + (getEvent(b.eventId)?.helpers || 0), 0);
}

export const helpersFree = (state) => Math.max(0, helpersMax(state) - helpersInUse(state));

/**
 * The helpers at a glance: how many are free of the pool. (`energy` is the
 * free count, kept for older callers.)
 */
export function helperMood(state) {
  const max = helpersMax(state);
  const used = Math.min(max, helpersInUse(state));
  const free = max - used;
  const r = max ? free / max : 0;
  const label = free === 0 ? "All busy" : used === 0 ? "All free" : `${free} free`;
  const color = r >= 0.5 ? "#22C55E" : r > 0 ? "#4DA3FF" : "#FFA53D";
  return { label, color, mult: 1, energy: free, free, used, max };
}

const wk = (season, week) => season * 60 + week;
const bookingsIn = (state, week, season = state.currentSeason) => (state.calendar?.bookings || []).filter((b) => b.status === "booked" && b.season === season && b.week === week);
/** Every booking that takes up one of a week's slots (booked or already run). */
export const weekBookings = (state, week, season = state.currentSeason) => (state.calendar?.bookings || []).filter((b) => b.status !== "cancelled" && b.season === season && b.week === week);
export const weekSlotsFree = (state, week = state.currentWeek) => Math.max(0, slotCapacity(state) - weekBookings(state, week).length);

/**
 * What takes up a week's slots, for the slot explainer: each booking with who
 * put it there ("you", "pa"), its name and whether it has run.
 */
export function weekSlotUse(state, week = state.currentWeek, season = state.currentSeason) {
  const pa = staffMember(state, "pa");
  return weekBookings(state, week, season).map((b) => {
    const ev = getEvent(b.eventId);
    const name = b.label || ev?.name || (b.eventId === "business" ? "Office business" : "Event");
    const byLabel = b.by === "pa" ? (pa ? `${pa.name} (PA)` : "Your PA") : "You";
    return { id: b.id, name, by: b.by || "you", byLabel, kind: ev?.kind || (b.eventId === "business" ? "Office" : ""), icon: ev?.icon || "briefcase", status: b.status, booked: b.bookedWeek ?? null };
  });
}

export const eventCost = (state, ev) => niceMoney((ev.cost || 0) * moneyScale(state));

/** Expected money range now (scaled for league, reputation and buildings). */
export function eventEstimate(state, ev) {
  if (!ev.money[1]) return { lo: 0, hi: 0 };
  const rep = myTeam(state)?.reputation ?? 60;
  const repF = 0.7 + (rep - 50) / 100;
  const ge = groundEffects(state.ground);
  const bonus = 1 + (ev.museumBonus ? ev.museumBonus * ge.museumLevel : 0) + (ev.needs?.clubhouse ? (ge.clubhouseLevel - ev.needs.clubhouse) * 0.1 : 0);
  const k = moneyScale(state) * repF * bonus;
  return { lo: niceMoney(ev.money[0] * k), hi: niceMoney(ev.money[1] * k) };
}

/** Why an event can't be booked for a week (null = it can). */
export function cantBook(state, evId, week, by = "you") {
  const ev = getEvent(evId);
  if (!ev) return "Unknown event";
  const season = state.currentSeason;
  const ahead = week - state.currentWeek;
  if (ahead < 0) return "That week has gone";
  if (ahead < ev.lead) return `Needs booking ${ev.lead} week${ev.lead > 1 ? "s" : ""} ahead`;
  if (ahead >= CALENDAR_WEEKS) return "Too far ahead to plan";
  const ge = groundEffects(state.ground);
  if (ev.needs?.clubhouse && ge.clubhouseLevel < ev.needs.clubhouse) return `Needs the clubhouse renovated to its ${CLUBHOUSE[ev.needs.clubhouse - 1].toLowerCase()}`;
  if (ev.needs?.hospitality && buildingLevel(state.ground, "hospitality") < ev.needs.hospitality) return `Needs the hospitality lounge at level ${ev.needs.hospitality}`;
  if (ev.needs?.youthAcademy && buildingLevel(state.ground, "youthAcademy") < ev.needs.youthAcademy) return "Needs a youth academy";
  const until = state.calendar?.cooldowns?.[evId] || 0;
  if (wk(season, week) < until) return `Too soon after last time (again from week ${until - season * 60})`;
  const that = bookingsIn(state, week);
  if (that.some((b) => b.eventId === evId)) return "Already on that week";
  // Lead-time cooldown also counts bookings that haven't happened yet
  const lastBooked = (state.calendar?.bookings || []).filter((b) => b.status === "booked" && b.eventId === evId).map((b) => wk(b.season, b.week));
  if (lastBooked.some((w) => Math.abs(wk(season, week) - w) < ev.cooldown)) return `Already booked within ${ev.cooldown} weeks`;
  if (weekSlotsFree(state, week) <= 0) return `That week is full (${slotCapacity(state)} events a week)`;
  if (by === "pa" && that.filter((b) => b.by === "pa").length >= paSlots(state)) return "The PA's diary is full that week";
  const free = helpersFree(state);
  if (ev.helpers > free) return `Not enough helpers free (needs ${ev.helpers}, ${free} free until booked events have run)`;
  return null;
}

/** Book an event: free to put on, its helpers are held until it has run. (`pay` stays for old data with a cost.) */
export function bookEvent(state, evId, week, by, pay) {
  if (cantBook(state, evId, week, by)) return state;
  const ev = getEvent(evId);
  const cal = state.calendar || createCalendar();
  const booking = { id: `bk_${evId}_${state.currentSeason}_${week}_${Math.floor(Math.random() * 9999)}`, eventId: evId, season: state.currentSeason, week, by, status: "booked", bookedWeek: state.currentWeek };
  let s = { ...state, calendar: { ...cal, bookings: [...cal.bookings, booking] } };
  const cost = eventCost(state, ev);
  if (cost) s = pay(s, -cost, "events", `${ev.name}: putting it on (week ${week})`, { bookingId: booking.id });
  return s;
}

export function cancelBooking(state, bookingId, pay) {
  const cal = state.calendar || createCalendar();
  const b = cal.bookings.find((x) => x.id === bookingId);
  if (!b || b.status !== "booked") return state;
  const ev = getEvent(b.eventId);
  if (!ev) return { ...state, calendar: { ...cal, bookings: cal.bookings.map((x) => (x.id === bookingId ? { ...x, status: "cancelled" } : x)) } };
  let s = { ...state, calendar: { ...cal, bookings: cal.bookings.map((x) => (x.id === bookingId ? { ...x, status: "cancelled" } : x)) } };
  // Free to put on, so nothing to refund: the helpers are simply free again
  return s;
}

/**
 * Run every booking for the week just finished. Returns { results, energy }
 * where each result is { booking, ev, money, text, effects } — the reducer
 * applies money and effects (so the ledger stays in one place).
 */
export function runWeekEvents(state, doneWeek) {
  const cal = state.calendar || createCalendar();
  const energy = cal.energy ?? helpersMax(state);
  const pa = staffMember(state, "pa");
  const fundraising = pa ? 1 + (pa.sub?.fundraising ?? staffStars(pa.rating)) * 0.05 : 1;
  const results = [];
  bookingsIn(state, doneWeek).forEach((b) => {
    const ev = getEvent(b.eventId);
    if (!ev) return;
    // (a booking holds its helpers, so an event always has the people it needs)
    const short = false;
    const est = eventEstimate(state, ev);
    const roll = hash01(`${b.id}_${doneWeek}`);
    const weatherKey = ev.outdoor ? groundWeather(state, `ev_${b.id}`, doneWeek) : null;
    const wet = weatherKey === "rain" || weatherKey === "cold";
    let money = est.lo + (est.hi - est.lo) * roll;
    money *= fundraising * (wet ? 0.45 : 1);
    if (ev.moodScaled) {
      const fansMood = Object.values(state.fans?.segments || {}).reduce((s, x) => s + (x.mood || 55), 0) / 5;
      money *= 0.5 + fansMood / 100;
    }
    money = niceMoney(money);
    const bits = [];
    if (money) bits.push(`raised ${money}`);
    if (wet) bits.push(`${WEATHER[weatherKey].name.toLowerCase()} kept numbers down`);
    if (short) bits.push("not enough helpers");
    const trialist = ev.effects?.trialist && roll < ev.effects.trialist + 0.0001;
    // A lunch's trust depends on the moment (lunchTrust), not a fixed +3
    const lunch = ev.id === "boardLunch" ? lunchTrust(state) : null;
    const effects = lunch ? { ...(ev.effects || {}), trust: lunch.trust } : ev.effects || {};
    results.push({ booking: b, ev, money, wet, short, trialist, effects, pitchWear: ev.pitchWear || 0, note: lunch ? `${lunch.why}${lunch.trust ? ` Board confidence +${lunch.trust}.` : ""}` : null });
  });
  return { results, energy };
}

/** (Old saves) helpers no longer tire: the pool is what's free of the calendar. */
export function recoverEnergy(state) {
  return helpersMax(state);
}

/** Expected value of an event for the PA's planning. */
const eventValue = (state, ev) => {
  const e = eventEstimate(state, ev);
  const mid = (e.lo + e.hi) / 2 - eventCost(state, ev);
  const fansV = Object.values(ev.effects?.fans || {}).reduce((a, b) => a + b, 0) * 20_000 * moneyScale(state);
  return mid + fansV + (ev.effects?.reputation || 0) * 60_000 * moneyScale(state) - (ev.pitchWear || 0) * 25_000 * moneyScale(state);
};

/** The pitch condition the PA keeps clear of: below it the groundsman starts writing letters. */
export const PA_PITCH_FLOOR = 50;

/**
 * The PA won't book an event that churns up the pitch unless the pitch can take
 * it: the surface (counting wear already booked in the diary) must stay at
 * PA_PITCH_FLOOR or better. You can still book them yourself.
 */
export function paPitchOk(state, ev) {
  if (!ev.pitchWear) return true;
  const booked = (state.calendar?.bookings || [])
    .filter((b) => b.status === "booked" && b.season === state.currentSeason && b.week >= state.currentWeek)
    .reduce((a, b) => a + (getEvent(b.eventId)?.pitchWear || 0), 0);
  return (state.pitch?.condition ?? 60) - booked - ev.pitchWear >= PA_PITCH_FLOOR;
}

/**
 * The PA fills their own diary (2 a week, up to 3 weeks ahead) with the best
 * events the events budget allows, keeping the helpers willing.
 */
export function paAutoBook(state, pay) {
  const pa = staffMember(state, "pa");
  if (!pa) return state;
  let s = state;
  const org = pa.sub?.organising ?? staffStars(pa.rating);
  // The PA works with up to about half the helpers (more when well organised), leaving the rest to you
  const share = Math.floor(helpersMax(s) * (0.45 + org * 0.05));
  const paHeld = () => (s.calendar?.bookings || []).filter((b) => b.status === "booked" && b.by === "pa").reduce((a, b) => a + (getEvent(b.eventId)?.helpers || 0), 0);
  for (let ahead = 1; ahead <= 3; ahead++) {
    const week = s.currentWeek + ahead;
    let room = Math.min(helpersFree(s), Math.max(0, share - paHeld()));
    const options = EVENTS.filter((ev) => ev.kind !== "Football" && ev.id !== "boardLunch" && ev.helpers <= room && paPitchOk(s, ev) && !cantBook(s, ev.id, week, "pa"))
      .map((ev) => ({ ev, v: eventValue(s, ev) * (0.85 + hash01(`${ev.id}${week}${s.currentSeason}`) * 0.3) }))
      .filter((o) => o.v > 0)
      .sort((a, b) => b.v - a.v);
    for (const o of options) {
      if (bookingsIn(s, week).filter((b) => b.by === "pa").length >= paSlots(s) || weekSlotsFree(s, week) <= 0) break;
      if (o.ev.helpers > room || cantBook(s, o.ev.id, week, "pa")) continue;
      s = bookEvent(s, o.ev.id, week, "pa", pay);
      room = Math.min(helpersFree(s), Math.max(0, share - paHeld()));
    }
  }
  return s;
}

/** "Every fundraiser is yours to book" / "Books two events a week…" */
export function paSentence(state) {
  const pa = staffMember(state, "pa");
  const total = slotCapacity(state);
  if (!pa) return `Nobody in the chair: every event is yours to book, ${total} a week.`;
  const mine = paSlots(state);
  const org = pa.sub?.organising ?? staffStars(pa.rating);
  const share = Math.floor(helpersMax(state) * (0.45 + org * 0.05));
  return `${pa.name.split(" ")[0]} fills ${mine === 1 ? "one" : "two"} of each week's ${total} slots up to 3 weeks ahead (the other${total - mine > 1 ? "s stay" : " stays"} yours), using up to ${share} of the ${helpersMax(state)} helpers and leaving the rest to you.`;
}

/** Season total raised (for the Clubhouse and the treasurer). */
export const raisedThisSeason = (state) => (state.calendar?.history || []).filter((h) => h.season === state.currentSeason).reduce((s, h) => s + (h.money || 0), 0);

export const calendarAbs = wk;
export { absWeek };
