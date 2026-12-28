import { matchdayProjection } from "./ticketing";
import { staffRating } from "./staffRelativity";
/**
 * clubSystems.js
 *
 * Club-level systems that sit on top of the core match engine:
 *   • Facilities  – upgradeable stadium / training / academy / medical / scouting
 *   • Staff       – head coach, assistant, scout, physio, financial manager, youth coach
 *   • Sponsors    – shirt / stadium / sleeve deals paying weekly income
 *   • Random events – narrative beats with player-facing choices
 *   • Competitions – UEFA Champions League / Europa League / Conference qualification
 *
 * Everything here is pure: functions take state and return new values so the
 * reducer stays predictable and the save file stays JSON-serialisable.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Facilities
// ─────────────────────────────────────────────────────────────────────────────

export const FACILITY_DEFS = {
  stadium: {
    name: "Stadium",
    icon: "business",
    color: "#4DA3FF",
    description: "Matchday revenue and atmosphere",
    maxLevel: 10,
    baseCost: 4_000_000,
    costGrowth: 1.55,
    effect: (level) => `Capacity ${(20000 + level * 8000).toLocaleString()}`,
  },
  trainingGround: {
    name: "Training Ground",
    icon: "barbell",
    color: "#00E08A",
    description: "Player development speed",
    maxLevel: 10,
    baseCost: 2_500_000,
    costGrowth: 1.5,
    effect: (level) => `+${level * 4}% training gain`,
  },
  youthAcademy: {
    name: "Youth Academy",
    icon: "school",
    color: "#FFA53D",
    description: "Academy intake quality",
    maxLevel: 10,
    baseCost: 2_000_000,
    costGrowth: 1.5,
    effect: (level) => `+${level * 3} academy potential`,
  },
  medicalCentre: {
    name: "Medical Centre",
    icon: "medkit",
    color: "#FF5C7A",
    description: "Injury prevention and recovery",
    maxLevel: 10,
    baseCost: 1_800_000,
    costGrowth: 1.45,
    effect: (level) => `-${level * 4}% injury risk`,
  },
  scoutingNetwork: {
    name: "Scouting Network",
    icon: "search",
    color: "#A78BFA",
    description: "Transfer market reach",
    maxLevel: 10,
    baseCost: 1_500_000,
    costGrowth: 1.45,
    effect: (level) => (level >= 9 ? "Scout reads 2 OVR tighter" : level >= 5 ? "Scout reads 1 OVR tighter" : "Wider transfer reach"),
  },
  commercialDept: {
    name: "Commercial Dept",
    icon: "briefcase",
    color: "#FFC94A",
    description: "Sponsorship value",
    maxLevel: 10,
    baseCost: 2_200_000,
    costGrowth: 1.5,
    effect: (level) => `+${level * 6}% sponsor income`,
  },
  fanShop: {
    name: "Club Shop",
    icon: "cart",
    color: "#00C7BE",
    description: "Merchandise revenue",
    maxLevel: 10,
    baseCost: 900_000,
    costGrowth: 1.4,
    effect: (level) => `${formatMoney(level * 45_000)}/wk`,
  },
  hospitality: {
    name: "Hospitality",
    icon: "restaurant",
    color: "#FF9500",
    description: "Matchday hospitality suites",
    maxLevel: 10,
    baseCost: 1_200_000,
    costGrowth: 1.42,
    effect: (level) => `${formatMoney(level * 60_000)}/wk`,
  },
};

export const createDefaultFacilities = () => {
  const out = {};
  Object.keys(FACILITY_DEFS).forEach((key) => {
    out[key] = { level: 1 };
  });
  return out;
};

// ─────────────────────────────────────────────────────────────────────────────
// Stadium detail: stands, seats, roof, floodlights, pitch, branding
// ─────────────────────────────────────────────────────────────────────────────

export const STADIUM_STANDS = {
  north: { name: "North Stand", icon: "arrow-up", baseCost: 1_800_000 },
  south: { name: "South Stand", icon: "arrow-down", baseCost: 1_800_000 },
  east: { name: "East Stand", icon: "arrow-forward", baseCost: 2_200_000 },
  west: { name: "West Stand", icon: "arrow-back", baseCost: 2_200_000 },
};

export const SEAT_TIERS = [
  { id: "basic", name: "Basic Plastic", costPerSeat: 45, comfort: 1, color: "#8E8E93" },
  { id: "padded", name: "Padded", costPerSeat: 120, comfort: 2, color: "#4DA3FF" },
  { id: "premium", name: "Premium Leather", costPerSeat: 260, comfort: 3, color: "#A78BFA" },
  { id: "executive", name: "Executive", costPerSeat: 520, comfort: 4, color: "#FFC94A" },
];

export const ROOF_OPTIONS = [
  { id: "none", name: "Open Air", cost: 0, weatherProtection: 0 },
  { id: "partial", name: "Partial Cover", cost: 6_500_000, weatherProtection: 1 },
  { id: "full", name: "Full Roof", cost: 18_000_000, weatherProtection: 2 },
  { id: "retractable", name: "Retractable", cost: 42_000_000, weatherProtection: 3 },
];

export const FLOODLIGHT_OPTIONS = [
  { id: "standard", name: "Standard", cost: 0, lux: 800 },
  { id: "enhanced", name: "Enhanced", cost: 3_200_000, lux: 1600 },
  { id: "broadcast", name: "Broadcast Grade", cost: 9_500_000, lux: 2400 },
  { id: "elite", name: "Elite LED", cost: 22_000_000, lux: 3500 },
];

export const PITCH_OPTIONS = [
  { id: "natural", name: "Natural Grass", cost: 0, quality: 1 },
  { id: "hybrid", name: "Hybrid Grass", cost: 4_500_000, quality: 2 },
  { id: "desso", name: "Desso GrassMaster", cost: 11_000_000, quality: 3 },
  { id: "elite", name: "Elite Hybrid Turf", cost: 24_000_000, quality: 4 },
];

export const createDefaultStadium = () => ({
  stands: {
    north: { level: 1, seats: 6000 },
    south: { level: 1, seats: 6000 },
    east: { level: 1, seats: 4500 },
    west: { level: 1, seats: 4500 },
  },
  seatTier: "basic",
  roof: "none",
  floodlights: "standard",
  pitch: "natural",
  // Cosmetic customisation
  primaryColor: "#00E08A",
  secondaryColor: "#0B1220",
  seatColor: "#8E8E93",
  pattern: "solid", // solid | stripes | halves | sash
  name: "",
});

export const STADIUM_PATTERNS = [
  { id: "solid", name: "Solid" },
  { id: "stripes", name: "Vertical Stripes" },
  { id: "halves", name: "Halves" },
  { id: "sash", name: "Sash" },
  { id: "hoops", name: "Hoops" },
];

export const getStandUpgradeCost = (standKey, currentLevel) => {
  const def = STADIUM_STANDS[standKey];
  if (!def) return Infinity;
  if (currentLevel >= 10) return Infinity;
  return Math.round(def.baseCost * Math.pow(1.42, currentLevel - 1));
};

export const getStandSeats = (level) => Math.round(6000 * Math.pow(1.18, level - 1));

export const getStadiumCapacity = (stadium) => {
  if (!stadium?.stands) return 0;
  return Object.values(stadium.stands).reduce(
    (sum, s) => sum + (s?.seats || 0),
    0,
  );
};

export const getSeatTier = (id) =>
  SEAT_TIERS.find((t) => t.id === id) || SEAT_TIERS[0];
export const getRoofOption = (id) =>
  ROOF_OPTIONS.find((r) => r.id === id) || ROOF_OPTIONS[0];
export const getFloodlightOption = (id) =>
  FLOODLIGHT_OPTIONS.find((f) => f.id === id) || FLOODLIGHT_OPTIONS[0];
export const getPitchOption = (id) =>
  PITCH_OPTIONS.find((p) => p.id === id) || PITCH_OPTIONS[0];

/**
 * Matchday revenue multiplier derived from stadium detail choices.
 * Better seats, roof and pitch all raise the per-seat yield.
 */
export const getStadiumRevenueMultiplier = (stadium) => {
  if (!stadium) return 1;
  const seat = getSeatTier(stadium.seatTier);
  const pitch = getPitchOption(stadium.pitch);
  const flood = getFloodlightOption(stadium.floodlights);
  // Ground-builder stadiums roof each stand separately: weight cover by seats
  let protection = getRoofOption(stadium.roof).weatherProtection;
  let extras = 0;
  if (stadium.v === 2) {
    const stands = Object.values(stadium.stands || {});
    const seats = stands.reduce((s, x) => s + (x?.seats || 0), 0) || 1;
    protection = stands.reduce((s, x) => s + (x?.seats || 0) * (x?.roof === "full" ? 2 : x?.roof === "partial" ? 1 : 0), 0) / seats;
    extras = stands.reduce((s, x) => s + (x?.extras?.bigScreen ? 0.01 : 0) + (x?.extras?.execBoxes ? 0.015 : 0), 0);
  }
  return (
    1 +
    (seat.comfort - 1) * 0.09 +
    protection * 0.05 +
    (pitch.quality - 1) * 0.06 +
    (flood.lux / 800 - 1) * 0.04 +
    extras
  );
};

export const getFacilityUpgradeCost = (key, currentLevel) => {
  const def = FACILITY_DEFS[key];
  if (!def) return Infinity;
  if (currentLevel >= def.maxLevel) return Infinity;
  return Math.round(def.baseCost * Math.pow(def.costGrowth, currentLevel - 1));
};

export const getFacilityLevel = (facilities, key) =>
  facilities?.[key]?.level ?? 1;

// ─────────────────────────────────────────────────────────────────────────────
// Staff
// ─────────────────────────────────────────────────────────────────────────────

export const STAFF_ROLES = {
  headCoach: {
    name: "Head Coach",
    icon: "clipboard",
    color: "#00E08A",
    description: "Improves team strength and tactics",
    baseWage: 90_000,
    effect: (rating) => `+${(rating * 0.12).toFixed(1)} team strength`,
  },
  assistantManager: {
    name: "Assistant Manager",
    icon: "people",
    color: "#4DA3FF",
    description: "Boosts match-day decisions",
    baseWage: 45_000,
    effect: (rating) => `+${(rating * 0.06).toFixed(1)} team strength`,
  },
  scout: {
    name: "Chief Scout",
    icon: "search",
    color: "#A78BFA",
    description: "Reveals better transfer targets",
    baseWage: 30_000,
    effect: (rating) => `+${rating * 2}% market quality`,
  },
  fitnessCoach: {
    name: "Fitness Coach",
    icon: "barbell",
    color: "#FFA53D",
    description: "Reduces stamina drain",
    baseWage: 28_000,
    effect: (rating) => `-${(rating * 0.4).toFixed(1)}% fatigue`,
  },
  physio: {
    name: "Head Physio",
    icon: "medkit",
    color: "#FF5C7A",
    description: "Speeds up injury recovery",
    baseWage: 26_000,
    effect: (rating) => `-${(rating * 0.5).toFixed(1)}% injury time`,
  },
  financialManager: {
    name: "Financial Manager",
    icon: "cash",
    color: "#FFC94A",
    description: "Grows commercial income",
    baseWage: 32_000,
    effect: (rating) => `+${rating * 1.5}% income`,
  },
  youthCoach: {
    name: "Youth Coach",
    icon: "school",
    color: "#00C7BE",
    description: "Raises academy intake quality",
    baseWage: 22_000,
    effect: (rating) => `+${staffStars(rating)} potential on youth intakes`,
  },
  attackCoach: {
    name: "Attacking Coach",
    icon: "flash",
    color: "#FF5C7A",
    description: "Extra development for forwards & midfielders",
    baseWage: 26_000,
    effect: (rating) => `+${staffStars(rating) * 12}% attacking training`,
  },
  defenceCoach: {
    name: "Defensive Coach",
    icon: "shield",
    color: "#4DA3FF",
    description: "Extra development for defenders",
    baseWage: 26_000,
    effect: (rating) => `+${staffStars(rating) * 12}% defensive training`,
  },
  goalkeepingCoach: {
    name: "Goalkeeping Coach",
    icon: "hand-left",
    color: "#FFA53D",
    description: "Extra development for goalkeepers",
    baseWage: 18_000,
    effect: (rating) => `+${staffStars(rating) * 15}% goalkeeper training`,
  },
  analyst: {
    name: "Match Analyst",
    icon: "analytics",
    color: "#A78BFA",
    description: "Opposition reports before every match",
    baseWage: 20_000,
    effect: (rating) => `+${(rating * 0.012).toFixed(1)} match prep strength`,
  },
  commercialManager: {
    name: "Commercial Manager",
    icon: "megaphone",
    color: "#FFC94A",
    description: "Finds better sponsor offers",
    baseWage: 24_000,
    effect: (rating) => `+${staffStars(rating) * 6}% sponsor offers`,
  },
  groundsman: {
    name: "Head Groundsman",
    icon: "leaf",
    color: "#7BD88F",
    description: "Pitch quality and fewer knocks",
    baseWage: 12_000,
    effect: (rating) => `+${staffStars(rating)} pitch condition`,
  },
  stadiumManager: {
    name: "Stadium Manager",
    icon: "business",
    color: "#4DA3FF",
    description: "Matchday operations, queues and ticketing",
    baseWage: 16_000,
    effect: (rating) => `+${staffStars(rating) * 2}% matchday revenue, shorter queues`,
  },
  pa: {
    name: "Personal Assistant",
    icon: "calendar",
    color: "#00C7BE",
    description: "Books and runs the club's events for you",
    baseWage: 9_000,
    effect: (rating) => `Books 2 events a week · +${staffStars(rating) * 5}% per event`,
  },
  mediaOfficer: {
    name: "Media Team",
    icon: "phone-portrait",
    color: "#9B8CFF",
    description: "Socials, video and the club channel",
    baseWage: 11_000,
    effect: (rating) => `+${staffStars(rating) * 6}% follower growth`,
  },
  secretary: {
    name: "Club Secretary",
    icon: "document-text",
    color: "#8E99AB",
    description: "Forms, fixtures and stewarding",
    baseWage: 8_000,
    effect: (rating) => `${100 - staffStars(rating) * 3}% stewarding costs, fewer mix-ups`,
  },
  welfareOfficer: {
    name: "Community Officer",
    icon: "heart-circle",
    color: "#FF8C42",
    description: "Community work and the volunteers",
    baseWage: 7_000,
    effect: (rating) => `Families +${staffStars(rating)} mood · +${staffStars(rating)} helpers`,
  },
};

/** Half-star skill (0.5–5) for the Local Hero style staff cards. */
export function halfStars(rating) {
  if (!rating) return 0;
  return Math.max(0.5, Math.min(5, Math.round(((rating - 40) / 55) * 10) / 2));
}

/**
 * Hiring: how a candidate compares with whoever already holds the job.
 * `candidateStars` is the LOW end of what you can see of them (their exact
 * stars once interviewed); `currentStars` is your current person's stars.
 * Within half a star either way counts as "about the same".
 */
export function staffComparison(candidateStars, currentStars) {
  if (!currentStars || candidateStars == null || Number.isNaN(candidateStars)) return null;
  const diff = Math.round((candidateStars - currentStars) * 2) / 2;
  if (diff > 0.5) return { key: "better", diff, label: "Better than current" };
  if (diff < -0.5) return { key: "worse", diff, label: "Worse than current" };
  return { key: "same", diff, label: "About the same as current" };
}

/**
 * Hiring card highlight, by priority: an offer is out ("offered"), you've
 * interviewed them or booked one ("interviewed"), or they'd fill an empty
 * chair ("empty"). Null otherwise.
 */
export function candidateHighlight(c, staff = {}) {
  if (!c) return null;
  if (c.offer) return "offered";
  if (c.interviewed || c.interviewing) return "interviewed";
  if (!staff?.[c.role]) return "empty";
  return null;
}

/** 1–5 star skill level from a 40–99 staff rating. */
export function staffStars(rating) {
  const r = rating || 0;
  if (r >= 90) return 5;
  if (r >= 80) return 4;
  if (r >= 70) return 3;
  if (r >= 58) return 2;
  return r > 0 ? 1 : 0;
}

const STAFF_FIRST = [
  "Marco", "Diego", "Andre", "Luis", "Stefan", "Pavel", "Yuki", "Omar",
  "Rafael", "Tomas", "Nils", "Ivan", "Karim", "Sven", "Hugo", "Mateo",
];
const STAFF_LAST = [
  "Rossi", "Silva", "Kovac", "Muller", "Novak", "Tanaka", "Haddad", "Costa",
  "Berg", "Petrov", "Larsen", "Moreau", "Fischer", "Duarte", "Ibrahim", "Vidal",
];

export const generateStaffCandidate = (role, qualityBias = 0) => {
  const rating = Math.max(
    40,
    Math.min(99, Math.round(55 + Math.random() * 35 + qualityBias)),
  );
  const def = STAFF_ROLES[role];
  return {
    id: `staff_${role}_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    role,
    name: `${STAFF_FIRST[Math.floor(Math.random() * STAFF_FIRST.length)]} ${
      STAFF_LAST[Math.floor(Math.random() * STAFF_LAST.length)]
    }`,
    rating,
    wage: Math.round(def.baseWage * (0.6 + rating / 100)),
    contract: 2 + Math.floor(Math.random() * 3),
  };
};

export const generateStaffMarket = (count = 6, qualityBias = 0) => {
  const roles = Object.keys(STAFF_ROLES).sort(() => Math.random() - 0.5);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(generateStaffCandidate(roles[i % roles.length], qualityBias));
  }
  return out;
};

export const getStaffRating = (staff, role) => staff?.[role]?.rating ?? 0;

/**
 * How well the club can judge a player's true ability: 0..1.
 * Chief Scout skill plus the Scouting Office on the ground.
 */
export function getScoutAccuracy(state) {
  const rating = staffRating(state, "scout");
  const level = state?.facilities?.scoutingNetwork?.level ?? 1;
  const fromScout = rating ? 0.12 + (rating - 40) / 59 * 0.43 : 0;
  return Math.max(0.1, Math.min(0.98, 0.2 + fromScout + Math.max(0, level) * 0.035));
}

export const getStaffWageBill = (staff) =>
  Object.values(staff || {}).reduce((sum, s) => sum + (s?.wage || 0), 0);

// ─────────────────────────────────────────────────────────────────────────────
// Sponsors
// ─────────────────────────────────────────────────────────────────────────────

export const SPONSOR_TYPES = {
  shirt: { name: "Shirt Sponsor", icon: "shirt", color: "#00E08A", multiplier: 1.0 },
  stadium: { name: "Stadium Naming", icon: "business", color: "#4DA3FF", multiplier: 1.6 },
  sleeve: { name: "Sleeve Sponsor", icon: "pricetag", color: "#FFC94A", multiplier: 0.55 },
  training: { name: "Training Kit", icon: "barbell", color: "#A78BFA", multiplier: 0.4 },
};

const SPONSOR_BRANDS = [
  "Apex Energy", "NovaBank", "Vertex Motors", "Skyline Air", "Quantum Tech",
  "Ironclad Insurance", "Solaris Telecom", "Cobalt Logistics", "Meridian Foods",
  "Zenith Fitness", "Orbit Streaming", "Titan Construction", "Lumen Health",
  "Falcon Freight", "Pulse Media", "Everest Outdoors",
];

export const generateSponsorOffer = (type, reputation = 60, commercialLevel = 1) => {
  const def = SPONSOR_TYPES[type] || SPONSOR_TYPES.shirt;
  const base = 40_000 + reputation * 1_800;
  const weekly = Math.round(
    base * def.multiplier * (1 + commercialLevel * 0.06) * (0.85 + Math.random() * 0.3),
  );
  return {
    id: `sponsor_${type}_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    type,
    name: SPONSOR_BRANDS[Math.floor(Math.random() * SPONSOR_BRANDS.length)],
    weeklyAmount: weekly,
    seasons: 1 + Math.floor(Math.random() * 3),
    signedSeason: null,
    signedWeek: null,
  };
};

// Slot-based deals (src/utils/sponsors.js) are paid by the club hooks with
// their own ledger lines, so only legacy deals count here.
export const getSponsorWeeklyIncome = (sponsors) =>
  (sponsors || []).reduce((sum, s) => sum + (s.slot ? 0 : s.weeklyAmount || 0), 0);

// ─────────────────────────────────────────────────────────────────────────────
// Weekly income
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Weekly TV money: an equal central share of the league's deal (about half the
 * league's average weekly wage bill) plus a facility fee of up to a fifth more
 * for famous clubs, picked for live games more often. Depends only on the
 * league's money and the club's reputation — never on its own wage bill.
 */
export function broadcastShare(leagueWageBill, reputation = 60) {
  const L = Math.max(0, leagueWageBill || 0);
  const fame = Math.max(0, Math.min(1, (reputation - 50) / 45));
  // Lower divisions: central distribution and solidarity money follow the
  // square root of the league's wealth, like the club's running costs
  // (moneyScale), so a third-tier club isn't left with TV money worth a
  // fraction of its ground upkeep. Below the top flight's own deal.
  const solidarity = BROADCAST_SOLIDARITY * Math.max(0.12, Math.min(1.3, Math.sqrt(L / 1_800_000)));
  return Math.round(Math.max(L * (0.48 + 0.2 * fame), solidarity));
}
/** Weekly central-distribution floor at top-flight money (scaled by √ of the league's wealth). */
export const BROADCAST_SOLIDARITY = 650_000;

/**
 * Weekly league merit: the top of the table earns about a third of the league's
 * average wage bill a week, the bottom a sliver.
 */
export function leagueMerit(leagueWageBill, position = 10, totalTeams = 20) {
  const n = Math.max(1, totalTeams);
  const pos = Math.max(1, Math.min(n, position || n));
  return Math.round(Math.max(0, leagueWageBill || 0) * 0.32 * ((n - pos + 1) / n));
}

/**
 * Top flights pay their merit money the Premier League way: by where you
 * finish, once the season is over, each place worth the same step (the
 * champions get n shares, the bottom club one). Half the merit pot is paid
 * this way; the other half stays a weekly running share for the club's
 * current place, so the season's total for a given finish is unchanged.
 */
export const TOP_FLIGHT_MERIT_LUMP = 0.5;
/** The weekly running share's multiplier for a league (`level` 1 = a top flight). */
export const weeklyMeritShare = (level = 1) => (level === 1 ? 1 - TOP_FLIGHT_MERIT_LUMP : 1);

/**
 * The season-end merit payment for finishing `position` of `totalTeams` in a
 * top flight whose clubs' average weekly wage bill is `leagueWageBill`, over a
 * season of `weeks` league weeks: { amount, perPlace }.
 */
export function seasonMeritPayment(leagueWageBill, position, totalTeams = 20, weeks = 38) {
  const n = Math.max(1, totalTeams);
  const pos = Math.max(1, Math.min(n, position || n));
  const pot = Math.max(0, leagueWageBill || 0) * 0.32 * TOP_FLIGHT_MERIT_LUMP * Math.max(1, weeks);
  const perPlace = pot / n;
  // Round numbers, like the league's statement: to the nearest $10K
  const r = (v) => Math.round(v / 10_000) * 10_000;
  return { amount: r(perPlace * (n - pos + 1)), perPlace: r(perPlace) };
}

/**
 * Compute the club's weekly income breakdown.
 * Returns { total, lines: [{ label, amount, icon, color }] }
 */
export const computeWeeklyIncome = ({
  team,
  facilities,
  sponsors,
  staff,
  leaguePosition = 10,
  totalTeams = 20,
  stadium = null,
  leagueTeams = null,
  ticketing = null,
  form = 0,
  leagueLevel = 0,
}) => {
  const lines = [];
  const stadiumLevel = getFacilityLevel(facilities, "stadium");
  const shopLevel = getFacilityLevel(facilities, "fanShop");
  const hospitalityLevel = getFacilityLevel(facilities, "hospitality");
  const commercialLevel = getFacilityLevel(facilities, "commercialDept");
  const finRating = getStaffRating(staff, "financialManager");

  const reputation = team?.reputation ?? 60;

  // Matchday: only meaningful when a home game is played, but we smooth it
  // across the season so the budget doesn't spike unpredictably.
  // When detailed stadium data exists, real capacity + seat tier drive revenue.
  // The detailed stadium replaces the abstract facility-level capacity, so we
  // take the larger of the two to avoid punishing players who upgraded the
  // facility before the detailed stadium existed.
  const detailedCapacity = stadium ? getStadiumCapacity(stadium) : 0;
  const facilityCapacity = 20_000 + stadiumLevel * 8_000;
  const capacity = Math.max(detailedCapacity, facilityCapacity);
  const revenueMult = stadium ? getStadiumRevenueMultiplier(stadium) : 1;
  const wageOfTeam = (t) => (t?.players || []).reduce((s, p) => s + (p.wage || 0), 0);
  const wealth =
    leagueTeams && leagueTeams.length
      ? leagueTeams.reduce((s, t) => s + wageOfTeam(t), 0) / leagueTeams.length
      : wageOfTeam(team) || 500000;
  // Home games are every other week, so a matchday's takings are halved
  const md = matchdayProjection({
    capacity,
    reputation,
    revenueMult: revenueMult * (1 + (stadiumLevel - 1) * 0.04),
    wealth,
    ticketing,
    leaguePosition,
    totalTeams,
    form,
  });
  // Ground-builder stadiums (v2) take their gate, food and hospitality money
  // at each home match instead (see clubReducer → processHomeMatch).
  const perMatchday = stadium?.v === 2;
  if (!perMatchday) {
    lines.push({ label: "Ticket Sales", amount: Math.round(md.ticketRevenue / 2), icon: "ticket", color: "#4DA3FF" });
    lines.push({ label: "Food & Drink", amount: Math.round(md.concessionRevenue / 2), icon: "fast-food", color: "#FF9F0A" });
  }

  // Money scales with the league's wealth: League One merit and merch aren't Premier League money
  const leagueWageBill =
    leagueTeams && leagueTeams.length
      ? leagueTeams.reduce((sum, t) => sum + (t?.players || []).reduce((a, p) => a + (p.wage || 0), 0), 0) / leagueTeams.length
      : (team?.players || []).reduce((a, p) => a + (p.wage || 0), 0) || 1_800_000;
  const wealthScale = Math.max(0.12, Math.min(1.3, Math.sqrt(leagueWageBill / 1_800_000)));
  const merch = Math.round(shopLevel * 45_000 * (0.8 + reputation / 200) * wealthScale);
  if (merch > 0) {
    lines.push({ label: "Merchandise", amount: merch, icon: "cart", color: "#00C7BE" });
  }

  const hospitality = perMatchday ? 0 : Math.round(hospitalityLevel * 60_000 * (0.8 + reputation / 200));
  if (hospitality > 0) {
    lines.push({
      label: "Hospitality",
      amount: hospitality,
      icon: "restaurant",
      color: "#FF9500",
    });
  }

  const sponsorBase = getSponsorWeeklyIncome(sponsors);
  const sponsorBoost = 1 + commercialLevel * 0.06 + finRating * 0.015;
  const sponsorIncome = Math.round(sponsorBase * sponsorBoost);
  if (sponsorIncome > 0) {
    lines.push({
      label: "Sponsors",
      amount: sponsorIncome,
      icon: "megaphone",
      color: "#FFC94A",
    });
  }

  // Broadcasting: the league's deal, not the club's own payroll (raising your
  // own wages must not raise your TV money). An equal central share tied to
  // the league's money (its average wage bill) plus a facility fee for how
  // often the club is picked for live games (reputation).
  // (the league's money is measured on the other clubs, so the own payroll has no say at all)
  const rivals = (leagueTeams || []).filter((t) => t && t.id !== team?.id);
  const leagueMoney = rivals.length ? rivals.reduce((s, t) => s + wageOfTeam(t), 0) / rivals.length : leagueWageBill;
  const broadcast = broadcastShare(leagueMoney, reputation);
  lines.push({ label: "TV & Broadcasting", amount: broadcast, icon: "tv", color: "#00E08A" });

  // League merit – the running share of the league's merit pot for the current
  // position. This is the only position money: the season review pays no
  // second "prize" for the same finish (gameState ADVANCE_SEASON).
  // (a top flight pays half its merit pot at the season's end, by the final place: seasonMeritPayment)
  const merit = Math.round(leagueMerit(leagueMoney, leaguePosition, totalTeams) * (leagueLevel ? weeklyMeritShare(leagueLevel) : 1));
  lines.push({ label: "League Merit", amount: merit, icon: "trophy", color: "#A78BFA" });

  const total = lines.reduce((s, l) => s + l.amount, 0);
  return { total, lines };
};

export const computeWeeklyCosts = ({ team, staff }) => {
  const wageBill = (team?.players || []).reduce((s, p) => s + (p.wage || 0), 0);
  const staffBill = getStaffWageBill(staff);
  const lines = [
    { label: "Player Wages", amount: -wageBill, icon: "people", color: "#FF5C7A" },
  ];
  if (staffBill > 0) {
    lines.push({ label: "Staff Wages", amount: -staffBill, icon: "briefcase", color: "#FFA53D" });
  }
  const total = lines.reduce((s, l) => s + l.amount, 0);
  return { total, lines };
};

// ─────────────────────────────────────────────────────────────────────────────
// Random events
// ─────────────────────────────────────────────────────────────────────────────

const EVENT_TEMPLATES = [
  {
    id: "sponsor_bonus",
    weight: 10,
    title: "Bonus Clause Triggered",
    body: "A sponsor has activated a performance bonus clause after your recent run of results.",
    choices: [
      { label: "Bank the bonus", effect: { money: 750_000 }, tone: "positive" },
      { label: "Reinvest in facilities", effect: { money: 250_000, facilityBoost: true }, tone: "neutral" },
    ],
  },
  {
    id: "pitch_repairs",
    weight: 8,
    title: "Pitch Damage",
    body: "Heavy rain has damaged the playing surface. The groundskeeper needs funds for emergency repairs.",
    choices: [
      { label: "Pay for repairs", effect: { money: -400_000, pitch: 12, morale: 2 }, tone: "neutral" },
      { label: "Play on", effect: { pitch: -10, morale: -2 }, tone: "negative" },
    ],
  },
  {
    id: "youth_prodigy",
    weight: 7,
    title: "Academy Prodigy",
    body: "Your youth coaches have spotted a remarkable 14-year-old in a local tournament.",
    choices: [
      { label: "Sign them immediately", effect: { money: -150_000, academyPlayer: true }, tone: "positive" },
      { label: "Pass for now", effect: {}, tone: "neutral" },
    ],
  },
  {
    id: "fan_protest",
    weight: 6,
    title: "Fan Protest",
    body: "Supporters are unhappy with recent performances and have organised a protest outside the stadium.",
    choices: [
      { label: "Meet the fans", effect: { fans: 4, money: -50_000 }, tone: "positive" },
      { label: "Ignore them", effect: { fans: -6, morale: -2 }, tone: "negative" },
    ],
  },
  {
    id: "tv_deal",
    weight: 6,
    title: "Television Offer",
    body: "A broadcaster wants to feature your club in a documentary series.",
    choices: [
      { label: "Accept the deal", effect: { money: 1_200_000, morale: -2, fans: 2 }, tone: "positive" },
      { label: "Decline politely", effect: { morale: 2, fans: 1 }, tone: "neutral" },
    ],
  },
  {
    id: "injury_scare",
    weight: 7,
    title: "Training Ground Scare",
    body: "One of your best players took a heavy knock in training. The physio wants to send him for scans.",
    choices: [
      { label: "Full medical work-up", effect: { money: -80_000, scan: true }, tone: "neutral" },
      { label: "Rest and monitor", effect: { injuryRisk: 0.4 }, tone: "neutral" },
    ],
  },
  {
    id: "merch_boom",
    weight: 8,
    title: "Merchandise Boom",
    body: "A viral social media moment has sent shirt sales through the roof.",
    choices: [
      { label: "Restock quickly", effect: { money: 600_000 }, tone: "positive" },
      { label: "Limited edition drop", effect: { money: 900_000, morale: 1 }, tone: "positive" },
    ],
  },
  {
    id: "board_review",
    weight: 5,
    title: "Board Review",
    body: "The board has requested a meeting to discuss the club's direction.",
    choices: [
      { label: "Present ambitious plans", effect: { trust: 5 }, tone: "positive" },
      { label: "Promise stability", effect: { trust: 2, money: 300_000 }, tone: "neutral" },
    ],
  },
  {
    id: "stadium_offer",
    weight: 4,
    title: "Stadium Investment Offer",
    body: "A local council has offered a grant towards stadium improvements.",
    choices: [
      { label: "Accept the grant", effect: { money: 1_500_000, facilityBoost: true }, tone: "positive" },
      { label: "Decline – stay independent", effect: { morale: 2 }, tone: "neutral" },
    ],
  },
  {
    id: "transfer_rumour",
    weight: 6,
    title: "Transfer Rumours",
    body: "Media reports link one of your key players with a move away.",
    choices: [
      { label: "Publicly back the player", effect: { playerMorale: 10, morale: 1 }, tone: "positive" },
      { label: "Stay silent", effect: { playerMorale: -8 }, tone: "neutral" },
    ],
  },
];

/** Events that talk about results only come up when the last four games fit them. */
const EVENT_FITS = {
  sponsor_bonus: (form) => form.played >= 3 && form.points >= 7,
  fan_protest: (form) => form.played >= 3 && form.points <= 3,
};
const recentForm = (state) => {
  const me = state.playerTeam;
  const last = (state.matches || []).filter((m) => m.played && !m.isFriendly && (m.homeTeam === me || m.awayTeam === me))
    .sort((a, b) => a.week - b.week)
    .slice(-4);
  const points = last.reduce((n, m) => {
    const d = (m.homeScore - m.awayScore) * (m.homeTeam === me ? 1 : -1);
    return n + (d > 0 ? 3 : d === 0 ? 1 : 0);
  }, 0);
  return { played: last.length, points };
};

export const rollRandomEvent = (state) => {
  // ~22% chance of an event each week
  if (Math.random() > 0.22) return null;
  const form = recentForm(state);
  const pool = EVENT_TEMPLATES.filter((e) => !EVENT_FITS[e.id] || EVENT_FITS[e.id](form));
  const totalWeight = pool.reduce((s, e) => s + e.weight, 0);
  let r = Math.random() * totalWeight;
  let picked = pool[0];
  for (const e of pool) {
    r -= e.weight;
    if (r <= 0) {
      picked = e;
      break;
    }
  }
  return {
    ...picked,
    instanceId: `event_${picked.id}_${Date.now()}`,
    week: state.currentWeek,
    season: state.currentSeason,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Competitions
// ─────────────────────────────────────────────────────────────────────────────

export const COMPETITIONS = {
  championsLeague: {
    name: "UEFA Champions League",
    short: "UCL",
    color: "#4DA3FF",
    icon: "trophy",
    prize: 25_000_000,
    positions: [1, 2, 3, 4],
  },
  europaLeague: {
    name: "UEFA Europa League",
    short: "UEL",
    color: "#FFA53D",
    icon: "trophy",
    prize: 9_000_000,
    positions: [5, 6],
  },
  conferenceLeague: {
    name: "UEFA Conference League",
    short: "UECL",
    color: "#00C7BE",
    icon: "trophy",
    prize: 4_000_000,
    positions: [7],
  },
  promotion: {
    name: "Promotion",
    short: "PRO",
    color: "#22C55E",
    icon: "arrow-up",
    prize: 0,
    positions: [1, 2, 3],
  },
  relegation: {
    name: "Relegation",
    short: "REL",
    color: "#FF5C7A",
    icon: "arrow-down",
    prize: 0,
    positions: null, // computed from team count
  },
};

/**
 * Resolve which competition a league position qualifies for.
 * `destinations` comes from the DB (league_destinations table) when available.
 */
export const getCompetitionForPosition = (position, totalTeams, destinations) => {
  if (destinations && destinations.length > 0) {
    const match = destinations.find(
      (d) =>
        position >= (d.position_start ?? 0) &&
        position <= (d.position_end ?? 0),
    );
    if (!match) return null;
    const key = (match.destination || match.destination_name || "").toLowerCase();
    if (key.includes("champions")) return COMPETITIONS.championsLeague;
    if (key.includes("europa")) return COMPETITIONS.europaLeague;
    if (key.includes("conference")) return COMPETITIONS.conferenceLeague;
    if (key.includes("relegat")) return COMPETITIONS.relegation;
    if (key.includes("promot")) return COMPETITIONS.promotion;
    return null;
  }
  if (position <= 4) return COMPETITIONS.championsLeague;
  if (position <= 6) return COMPETITIONS.europaLeague;
  if (position === 7) return COMPETITIONS.conferenceLeague;
  if (position > totalTeams - 3) return COMPETITIONS.relegation;
  return null;
};

export const getCompetitionPrize = (competition, position) => {
  if (!competition) return 0;
  if (competition === COMPETITIONS.championsLeague) {
    return Math.round(25_000_000 * (1 - (position - 1) * 0.06));
  }
  if (competition === COMPETITIONS.europaLeague) {
    return Math.round(9_000_000 * (1 - (position - 5) * 0.08));
  }
  if (competition === COMPETITIONS.conferenceLeague) {
    return 4_000_000;
  }
  return 0;
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

export const formatMoney = (amount) => {
  const abs = Math.abs(amount || 0);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
  return `${sign}$${abs.toFixed(0)}`;
};
