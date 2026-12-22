/**
 * sponsors.js — slot-based sponsorship (Local Hero style).
 *
 * Firms buy a slot: the shirt, sleeve and kit (paid every week), or the
 * pitch-side boards, matchday, stand/stadium naming and training ground
 * (paid per HOME match, scaled by the crowd you pull). Offers depend on
 * the league's money, the club's reputation and fan base (sponsorBasis),
 * league position and the commercial set-up. Signed deals keep the amount
 * agreed when they were signed.
 */
import { getFacilityLevel, staffStars } from "./clubSystems";
import { fanBaseFor, boardSpaces } from "./groundBuilder";
import { followerEffects } from "./media";
import { budgetIndex } from "./budgets";
import { hash01, moneyScale, myTeam, leagueLevel } from "./clubScale";
import { staffRating } from "./staffRelativity";
import { standingPosition } from "./standings";

export const SPONSOR_SLOTS = [
  { id: "shirt", group: "Kit", name: "Main Shirt Sponsor", icon: "shirt", pay: "weekly", mult: 1.0 },
  { id: "kit", group: "Kit", name: "Kit Supplier", icon: "shirt-outline", pay: "weekly", mult: 0.7 },
  { id: "sleeve", group: "Kit", name: "Sleeve Sponsor", icon: "pricetag", pay: "weekly", mult: 0.42 },
  { id: "stadiumNaming", group: "Stadium", name: "Stadium Naming Rights", icon: "business", pay: "home", mult: 1.8 },
  { id: "stand_north", group: "Stadium", name: "North Stand Naming", icon: "arrow-up", pay: "home", mult: 0.35, stand: "north" },
  { id: "stand_south", group: "Stadium", name: "South Stand Naming", icon: "arrow-down", pay: "home", mult: 0.35, stand: "south" },
  { id: "stand_east", group: "Stadium", name: "East Stand Naming", icon: "arrow-forward", pay: "home", mult: 0.28, stand: "east" },
  { id: "stand_west", group: "Stadium", name: "West Stand Naming", icon: "arrow-back", pay: "home", mult: 0.28, stand: "west" },
  ...Array.from({ length: 14 }, (_, i) => i + 1).map((n) => ({ id: `board_${n}`, group: "Pitch-side", name: `Pitch Board ${n}`, icon: "easel", pay: "home", mult: 0.1, auto: true })),
  { id: "matchday", group: "Matchday", name: "Matchday Sponsor", icon: "megaphone", pay: "home", mult: 0.4, auto: true },
  { id: "training", group: "Matchday", name: "Training Ground Naming", icon: "barbell", pay: "home", mult: 0.4, auto: true },
];

/**
 * The spaces this club can actually sell: kit, naming rights, one board
 * per hoarding that's been built (LED boards worth 2.5× a printed one),
 * matchday and the training ground.
 */
export function sponsorSlots(state) {
  const b = boardSpaces(state?.stadium);
  return SPONSOR_SLOTS.filter((sl) => !sl.id.startsWith("board_") || +sl.id.slice(6) <= b.total).map((sl) =>
    sl.id.startsWith("board_") && +sl.id.slice(6) > b.printed ? { ...sl, name: `LED Board ${+sl.id.slice(6) - b.printed}`, mult: 0.25, led: true } : sl,
  );
}

export const PERSONALITIES = {
  friendly: { label: "Friendly", desc: "Easy to deal with. Pays a touch less, renews happily.", mult: 0.95, miss: 0 },
  neutral: { label: "Neutral", desc: "Business is business.", mult: 1, miss: 0.01 },
  tough: { label: "Tough", desc: "Pays more, but chases every clause — and is sometimes late.", mult: 1.08, miss: 0.05 },
};
export const STRUCTURES = {
  standard: { label: "Pay as we go", desc: "Paid every period for the length of the deal." },
  upfront: { label: "All up front", desc: "One payment now (two seasons at most), about a quarter less in total." },
  long: { label: "Long-term", desc: "Four seasons at a lower rate, guaranteed." },
};

/** An up-front deal pays this share of what the same deal pays over time… */
export const UPFRONT_RATE = 0.75;
/** …and covers at most this many seasons. */
export const UPFRONT_MAX_SEASONS = 2;

/** How often a new offer comes along for an empty space (weeks). */
export function dealEveryWeeks(state, idx = budgetIndex(state, "commercial")) {
  const cm = staffStars(staffRating(state, "commercialManager"));
  const boosted = (state?.calendar?.boost || 0) > 0 ? 2 : 1;
  return Math.max(2, Math.round(10 / (1 + idx * 0.5 + cm * 0.2) / boosted));
}
export const SPONSOR_GROUPS = ["Kit", "Stadium", "Pitch-side", "Matchday"];
export const getSlot = (id) => SPONSOR_SLOTS.find((s) => s.id === id);

export const BRANDS = [
  ["Apex Energy", "#FF5C00"], ["NovaBank", "#0057B8"], ["Vertex Motors", "#C8102E"], ["Skyline Air", "#00A3E0"],
  ["Quantum Tech", "#6D28D9"], ["Ironclad Insurance", "#334155"], ["Solaris Telecom", "#F59E0B"], ["Cobalt Logistics", "#1D4ED8"],
  ["Meridian Foods", "#16A34A"], ["Zenith Fitness", "#DC2626"], ["Orbit Streaming", "#7C3AED"], ["Titan Construction", "#EAB308"],
  ["Lumen Health", "#14B8A6"], ["Falcon Freight", "#0EA5E9"], ["Pulse Media", "#EC4899"], ["Everest Outdoors", "#065F46"],
  ["Harbour Brewery", "#92400E"], ["Northgate Builders", "#B45309"], ["Kestrel Cars", "#111827"], ["Bluewave Water", "#0284C7"],
  ["Redline Tyres", "#B91C1C"], ["Copperfield Pies", "#C2410C"], ["Silverline Rail", "#64748B"], ["Greenleaf Grocers", "#15803D"],
  ["Atlas Sportswear", "#1E293B"], ["Vigor Drinks", "#84CC16"], ["Crown Bet", "#A16207"], ["Polar Freezers", "#38BDF8"],
  ["SpinWin Casino", "#9F1239"],
];

/**
 * Fan traits: some firms move the fans while their name is on the club.
 * A popular local brewery or the corner pie shop warms people up; a betting
 * firm or a fossil-fuel giant pays more but grates every week. Most brands
 * have no trait. Applied weekly by fans.js while the deal is signed; the
 * effect scales with how visible the space is (the shirt far more than a
 * pitch-side board).
 */
export const FAN_TRAITS = {
  local: { label: "Local favourite", icon: "heart", tone: 1, payMult: 0.92, segs: { core: 1, ultras: 0.7, families: 0.6, casuals: 0.3 }, desc: "A popular local name. Fans like seeing it on the club; pays a little less." },
  community: { label: "Community brand", icon: "people", tone: 1, payMult: 0.95, segs: { families: 1, core: 0.5, casuals: 0.4 }, desc: "Known for good work in the town. Families warm to it." },
  betting: { label: "Betting firm", icon: "dice", tone: -1, payMult: 1.15, segs: { families: -1, core: -0.7, ultras: -0.3, casuals: -0.2 }, desc: "Pays well, but plenty of fans hate a bookmaker on the club." },
  fossil: { label: "Fossil-fuel giant", icon: "flame", tone: -1, payMult: 1.12, segs: { core: -0.6, families: -0.7, casuals: -0.5, ultras: -0.6 }, desc: "Big money, bad press. Supporters' groups campaign against it." },
};
/** Which brands carry a trait (the rest are plain business). */
export const BRAND_TRAITS = {
  "Harbour Brewery": "local",
  "Copperfield Pies": "local",
  "Greenleaf Grocers": "community",
  "Lumen Health": "community",
  "Crown Bet": "betting",
  "SpinWin Casino": "betting",
  "Apex Energy": "fossil",
};
/** How much of a trait's effect a space carries. */
export function traitReach(slotId = "") {
  const id = String(slotId || "");
  if (id === "shirt" || id === "stadiumNaming") return 1;
  if (id === "kit") return 0.6;
  if (id === "sleeve" || id.startsWith("stand_")) return 0.45;
  if (id === "matchday") return 0.4;
  if (id === "training") return 0.3;
  if (id.startsWith("board_")) return 0.12;
  return 0.3;
}
/** Mood points a week per unit of segment weight, at full reach. */
const TRAIT_WEEKLY = { 1: 0.28, "-1": 0.34 };

/** The fan trait of an offer or a signed deal (null for most firms). Old
 *  deals carry no fanTrait field, so it comes from the brand name. */
export function sponsorTrait(d) {
  if (!d) return null;
  const key = d.fanTrait !== undefined ? d.fanTrait : BRAND_TRAITS[d.name];
  return key && FAN_TRAITS[key] ? { key, ...FAN_TRAITS[key] } : null;
}

/** One deal's weekly pull on each fan group, and a headline number
 *  (average mood points a week over the groups it touches). */
export function traitWeekly(d) {
  const t = sponsorTrait(d);
  if (!t) return null;
  const k = TRAIT_WEEKLY[t.tone] * traitReach(d.slot);
  const seg = {};
  let sum = 0;
  Object.entries(t.segs).forEach(([s, w]) => {
    seg[s] = w * k;
    sum += w * k;
  });
  return { trait: t, seg, perWeek: Math.round((sum / Object.keys(t.segs).length) * 100) / 100 };
}

/**
 * The weekly fan-mood pull of every signed deal with a trait:
 * { seg: { core: 0.2, families: -0.3, ... }, deals: [{ name, slot, trait, perWeek }] }.
 */
export function sponsorFanEffects(state) {
  const seg = {};
  const deals = [];
  (state?.sponsors || []).forEach((d) => {
    const w = traitWeekly(d);
    if (!w) return;
    Object.entries(w.seg).forEach(([k, v]) => (seg[k] = (seg[k] || 0) + v));
    deals.push({ name: d.name, slot: d.slot, trait: w.trait, perWeek: w.perWeek });
  });
  return { seg, deals };
}

export const brandShort = (name = "") => name.split(" ").map((w) => w[0]).join("").slice(0, 3).toUpperCase();

const absWeek = (s) => (s.currentSeason || 1) * 60 + (s.currentWeek || 1);

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** A top-flight shirt "unit" for a club of reputation 80 with 50,000 fans. */
export const SPONSOR_BASE = 136_000;

/**
 * What firms will pay this club, before position and the commercial set-up:
 *   league = moneyScale^1.15 (the league's money: ≈1 Premier League, 0.45
 *            Championship, 0.15 League One), 0.06 – 1.25
 *   rep    = (reputation / 80)², 0.3 – 1.5
 *   fans   = (fan base / 50,000)^0.4, 0.3 – 1.5
 * so a small top-flight club out-earns a giant a division down, and a giant
 * out-earns a small club in the same league. Each factor rises with its input.
 * Third-tier deals are modest: a new League One club is offered a few
 * thousand a week for its shirt, not a top-flight sum.
 */
export function sponsorBasis(state) {
  const team = myTeam(state);
  const rep = team?.reputation ?? 60;
  const fans = state?.fans?.base || fanBaseFor(rep, leagueLevel(state));
  const league = clampN(Math.pow(moneyScale(state), 1.15), 0.06, 1.25);
  const repMult = clampN(Math.pow(rep / 80, 2), 0.3, 1.5);
  const fanMult = clampN(Math.pow(fans / 50_000, 0.4), 0.3, 1.5);
  const w = state?.world;
  const leagueName = w?.meta?.[w?.userLeague]?.name || state?.selectedLeague?.league_name || state?.leagueData?.leagueName || "the league";
  return {
    league: Math.round(league * 100) / 100,
    rep: Math.round(repMult * 100) / 100,
    fans: Math.round(fanMult * 100) / 100,
    mult: league * repMult * fanMult,
    leagueName,
    reputation: rep,
    fanBase: fans,
    text: `Offers are based on your league (${leagueName}), reputation (${Math.round(rep)}) and fan base (${Math.round(fans).toLocaleString("en-GB")}).`,
  };
}

/** Value of one sponsorship "unit" for the club right now. */
export function sponsorUnit(state) {
  const n = state.league?.length || state.teams?.length || 20;
  // Table order (standings.js), not the array order of state.league
  const pos = standingPosition(state.league, state.playerTeam) || Math.ceil(n / 2);
  const played = state.league?.find((e) => String(e.teamId) === String(state.playerTeam))?.played || 0;
  const posFactor = played > 3 ? 1.15 - ((pos - 1) / Math.max(1, n - 1)) * 0.3 : 1;
  const commercial = 1 + getFacilityLevel(state.facilities, "commercialDept") * 0.05 + staffStars(staffRating(state, "commercialManager")) * 0.06 + budgetIndex(state, "commercial") * 0.03;
  return Math.max(1_500, SPONSOR_BASE * sponsorBasis(state).mult * posFactor * commercial * followerEffects(state.fans).sponsorMult);
}

export const getSlotFor = (state, slotId) => sponsorSlots(state).find((s) => s.id === slotId) || getSlot(slotId);

export function generateSlotOffer(state, slotId, exclude = []) {
  const slot = getSlotFor(state, slotId);
  const pool = BRANDS.filter(([n]) => !exclude.includes(n));
  const [name, color] = pool[Math.floor(Math.random() * pool.length)] || BRANDS[0];
  const pk = ["friendly", "neutral", "tough"][Math.floor(Math.random() * 3)];
  const r = Math.random();
  const structure = r < 0.6 ? "standard" : r < 0.8 ? "upfront" : "long";
  // Up-front money covers at most two seasons (a bigger lump buys a squad)
  const seasons = structure === "long" ? 4 : Math.min(structure === "upfront" ? UPFRONT_MAX_SEASONS : 3, 1 + Math.floor(Math.random() * 3));
  const lengthMult = structure === "long" ? 0.9 : 1 - (seasons - 1) * 0.03;
  const named = slot.stand && state.stadium?.stands?.[slot.stand]?.extras?.nameSign ? 1.2 : 1;
  const fanTrait = BRAND_TRAITS[name] || null;
  const traitMult = fanTrait ? FAN_TRAITS[fanTrait].payMult : 1;
  const basis = sponsorBasis(state);
  const base = sponsorUnit(state) * slot.mult * lengthMult * PERSONALITIES[pk].mult * named * traitMult * (0.85 + Math.random() * 0.3);
  const amount = Math.round((slot.pay === "home" ? base * 2 : base) / 500) * 500;
  const periods = (slot.pay === "home" ? 19 : 38) * seasons;
  return {
    id: `offer_${slotId}_${Date.now()}_${Math.floor(Math.random() * 99999)}`,
    slot: slotId,
    name,
    color,
    pay: slot.pay,
    amount,
    seasons,
    personality: pk,
    fanTrait,
    structure,
    // What the price was built on (shown with the offer; old offers without it are re-priced once)
    basis: { league: basis.league, rep: basis.rep, fans: basis.fans, leagueName: basis.leagueName },
    upfrontTotal: structure === "upfront" ? Math.round((amount * periods * UPFRONT_RATE) / 1000) * 1000 : 0,
    totalValue: structure === "upfront" ? Math.round((amount * periods * UPFRONT_RATE) / 1000) * 1000 : amount * periods,
    signingBonus: structure !== "upfront" && seasons >= 3 && Math.random() < 0.5 ? Math.round(amount * (slot.pay === "home" ? 4 : 6)) : 0,
    expires: absWeek(state) + 4 + Math.floor(Math.random() * 4),
  };
}

// ── Breaking a deal ─────────────────────────────────────────────────────────
// A broken contract costs a little more than what is still left on it, so it
// costs less the nearer the deal is to its end. Money already paid up front
// for seasons not yet given is handed back with a heavier premium.
export const BREAK_PREMIUM = { recurring: 1.1, upfront: 1.25 };

/** What is left of a deal: { seasons (fractional), share (0–1 of the whole deal) }. */
export function dealRemaining(state, deal) {
  const len = (state?.matches || []).reduce((mx, m) => (m.isCup || m.isEuro || m.isFriendly ? mx : Math.max(mx, m.week || 0)), 0) || 38;
  const week = Math.max(1, state?.currentWeek || 1);
  const thisSeason = Math.max(0, Math.min(1, (len - week + 1) / len));
  const left = Math.max(1, deal?.seasonsLeft ?? deal?.seasons ?? 1);
  const seasons = Math.max(0, left - 1 + thisSeason);
  const total = Math.max(1, deal?.seasons || left);
  return { seasons, share: Math.max(0, Math.min(1, seasons / total)) };
}

/**
 * The cost of ending `deal` early: { cost, remaining, premium, upfront }.
 *   up front   the unearned part of the lump sum × 1.25
 *   per week / per home game   the payments still due × 1.1
 */
export function sponsorBreakCost(state, deal) {
  if (!deal) return { cost: 0, remaining: 0, premium: 1, upfront: false };
  const { seasons, share } = dealRemaining(state, deal);
  const upfront = !!deal.upfront;
  const remaining = upfront ? (deal.upfrontTotal || 0) * share : (deal.amount || 0) * (deal.pay === "home" ? 19 : 38) * seasons;
  const premium = upfront ? BREAK_PREMIUM.upfront : BREAK_PREMIUM.recurring;
  // (never quite nothing: a home game's or two weeks' worth at the very end)
  const floor = upfront ? (deal.upfrontTotal || 0) * 0.03 : (deal.amount || 0) * (deal.pay === "home" ? 1 : 2);
  const cost = Math.round(Math.max(floor, remaining * premium) / 1000) * 1000;
  return { cost, remaining: Math.round(remaining), premium, upfront };
}

/** Three firms interested in every empty space, keeping still-valid offers. */
export function refreshOffers(state, force = false) {
  const taken = new Set((state.sponsors || []).map((s) => s.slot));
  const now = absWeek(state);
  const slots = sponsorSlots(state);
  const valid = new Set(slots.map((s) => s.id));
  const keep = force ? [] : (state.sponsorOffers || []).filter((o) => o.slot && o.expires > now && !taken.has(o.slot) && valid.has(o.slot));
  const out = [...keep];
  slots.forEach((slot) => {
    if (taken.has(slot.id)) return;
    const have = out.filter((o) => o.slot === slot.id);
    for (let i = have.length; i < 3; i++) out.push(generateSlotOffer(state, slot.id, out.filter((o) => o.slot === slot.id).map((o) => o.name)));
  });
  return out;
}

/** Old {type, weeklyAmount} deals → slot deals. */
export function migrateSponsor(s) {
  if (s.slot) return s;
  const map = { shirt: "shirt", sleeve: "sleeve", stadium: "stadiumNaming", training: "training" };
  const slot = getSlot(map[s.type] || "shirt");
  const brand = BRANDS.find(([n]) => n === s.name);
  return {
    ...s,
    slot: slot.id,
    pay: slot.pay,
    amount: slot.pay === "home" ? (s.weeklyAmount || 0) * 2 : s.weeklyAmount || 0,
    color: brand?.[1] || "#4DA3FF",
    seasonsLeft: s.seasons || 1,
    baseCrowd: null,
  };
}

export const sponsorBoost = (state) =>
  1 + getFacilityLevel(state.facilities, "commercialDept") * 0.03 + staffStars(staffRating(state, "financialManager")) * 0.03;

/** Weekly kit deals for this week. */
export function weeklySponsorPayments(state) {
  const boost = sponsorBoost(state);
  return (state.sponsors || [])
    .filter((s) => s.pay === "weekly" && !s.upfront && s.amount > 0)
    .map((s) => {
      const missed = hash01(`${s.id}_${state.currentSeason}_${state.currentWeek}`) < (PERSONALITIES[s.personality]?.miss || 0);
      return { id: s.id, slot: s.slot, name: s.name, missed, amount: missed ? 0 : Math.round(s.amount * boost) };
    });
}

/** Per-home-match deals, scaled by the crowd compared with the one at signing. */
export function homeSponsorPayments(state, attendance) {
  const boost = sponsorBoost(state);
  return (state.sponsors || [])
    .filter((s) => s.pay === "home" && !s.upfront && s.amount > 0)
    .map((s) => {
      const crowd = s.baseCrowd ? Math.max(0.7, Math.min(1.3, attendance / s.baseCrowd)) : 1;
      const missed = hash01(`${s.id}_${state.currentSeason}_${state.currentWeek}_h`) < (PERSONALITIES[s.personality]?.miss || 0);
      return { id: s.id, slot: s.slot, name: s.name, crowd, missed, amount: missed ? 0 : Math.round(s.amount * boost * crowd) };
    });
}

export const sponsorForSlot = (state, slotId) => (state.sponsors || []).find((s) => s.slot === slotId);

export function stadiumDisplayName(state) {
  const team = state.teams?.find((t) => t.id === state.playerTeam);
  const naming = sponsorForSlot(state, "stadiumNaming");
  if (naming) return `${naming.name} Stadium`;
  return state.stadium?.name || `${team?.name || "Club"} Stadium`;
}

export function standDisplayName(state, key, fallback) {
  const s = sponsorForSlot(state, `stand_${key}`);
  return s ? `${s.name} Stand` : fallback;
}

/** Equivalent weekly value of everything signed (home deals ≈ every other week). */
export function sponsorSummary(state) {
  const boost = sponsorBoost(state);
  let weekly = 0;
  let perHome = 0;
  (state.sponsors || []).forEach((s) => {
    if (s.upfront) return;
    if (s.pay === "weekly") weekly += s.amount * boost;
    else if (s.pay === "home") perHome += s.amount * boost;
  });
  return { weekly: Math.round(weekly), perHome: Math.round(perHome), weeklyEquivalent: Math.round(weekly + perHome / 2) };
}
