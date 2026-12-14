/**
 * groundBuilder.js — the club ground as a grid of plots (Local Hero style).
 *
 *   • A 7×7 isometric grid. The stadium sits on the centre 3×3, the ring of
 *     plots around it is owned, the outer ring is houses you can buy.
 *   • Buildings go on owned plots, take weeks to build, level up (their
 *     visuals change per level), cost upkeep and feed matchday revenue,
 *     attendance and fan moods.
 *   • The old FACILITY_DEFS facilities are buildings too: their level is
 *     mirrored into state.facilities so every existing consumer keeps working.
 *   • Stadium v2: every stand (N/E/S/W) has its own tiers, rows, roof, seat
 *     colours/pattern and extras; corners can be filled in.
 *
 * Pure functions only — reducer glue lives in clubReducer.js.
 */
import { FACILITY_DEFS, getFacilityUpgradeCost, getFloodlightOption, getPitchOption, getSeatTier, staffStars } from "./clubSystems";

export const GRID = 7;
export const STADIUM_RECT = { x: 2, y: 2, w: 3, h: 3 };
export const isStadiumTile = (x, y) =>
  x >= STADIUM_RECT.x && x < STADIUM_RECT.x + STADIUM_RECT.w && y >= STADIUM_RECT.y && y < STADIUM_RECT.y + STADIUM_RECT.h;

// ─────────────────────────────────────────────────────────────────────────────
// Building catalogue
// ─────────────────────────────────────────────────────────────────────────────

const fac = (key, extra) => ({
  facility: key,
  name: FACILITY_DEFS[key].name,
  icon: FACILITY_DEFS[key].icon,
  color: FACILITY_DEFS[key].color,
  maxLevel: FACILITY_DEFS[key].maxLevel,
  maxCount: 1,
  buildWeeks: 3,
  category: "Football",
  describe: (lv) => (lv > 0 ? FACILITY_DEFS[key].effect(lv) : "Not built"),
  ...extra,
});

export const BUILDINGS = {
  trainingGround: fac("trainingGround", { desc: "Faster player development in weekly training." }),
  youthAcademy: fac("youthAcademy", { desc: "Better youth intakes every summer." }),
  medicalCentre: fac("medicalCentre", { desc: "Fewer training injuries and quicker recovery." }),
  scoutingNetwork: fac("scoutingNetwork", { name: "Scouting Office", desc: "Sharper scouting reports (rating ranges in the market)." }),
  commercialDept: fac("commercialDept", { name: "Club Offices", category: "Commercial", desc: "Commercial staff raise sponsor income." }),
  fanShop: fac("fanShop", { category: "Commercial", desc: "Shirt & merch sales all week, plus matchday trade." }),
  hospitality: fac("hospitality", { name: "Hospitality Lounge", category: "Matchday", desc: "Corporate seats sold every home match." }),
  bar: {
    name: "Supporters' Bar", icon: "beer", color: "#C77C3A", maxLevel: 5, maxCount: 4, baseCost: 450_000, costGrowth: 1.6, upkeep: 5_000, buildWeeks: 2, category: "Matchday",
    desc: "Pints before kick-off. Food & drink capacity, ultras and core fans love it.",
    describe: (lv) => `Serves ${(lv * 2000).toLocaleString()} fans · +${lv * 4}% spend`,
  },
  foodStand: {
    name: "Food Kiosk", icon: "fast-food", color: "#FF9F0A", maxLevel: 5, maxCount: 6, baseCost: 180_000, costGrowth: 1.5, upkeep: 2_500, buildWeeks: 1, category: "Matchday",
    desc: "Pies and burgers. Keeps the queues down; families notice.",
    describe: (lv) => `Serves ${(lv * 2500).toLocaleString()} fans · +${lv * 2}% spend`,
  },
  toilets: {
    name: "Toilet Block", icon: "water", color: "#5AC8FA", maxLevel: 3, maxCount: 4, baseCost: 90_000, costGrowth: 1.5, upkeep: 1_200, buildWeeks: 1, category: "Matchday",
    desc: "Nobody wants a 20-minute queue at half-time.",
    describe: (lv) => `Copes with ${(lv * 6000).toLocaleString()} fans`,
  },
  ticketOffice: {
    name: "Ticket Office", icon: "ticket", color: "#4DA3FF", maxLevel: 5, maxCount: 2, baseCost: 260_000, costGrowth: 1.5, upkeep: 3_000, buildWeeks: 1, category: "Matchday",
    desc: "Walk-up sales and season tickets. More casual fans come through the gates.",
    describe: (lv) => `+${(lv * 0.8).toFixed(1)}% attendance · +${lv}% ticket yield`,
  },
  carPark: {
    name: "Car Park", icon: "car", color: "#8E8E93", maxLevel: 5, maxCount: 3, baseCost: 500_000, costGrowth: 1.45, upkeep: 2_000, buildWeeks: 2, category: "Matchday",
    desc: "Parking fees every home match; families and corporate guests drive in.",
    describe: (lv) => `${(lv * 400).toLocaleString()} spaces · +${lv}% attendance`,
  },
  fanZone: {
    name: "Fan Zone", icon: "flag", color: "#FF5C7A", maxLevel: 5, maxCount: 1, baseCost: 900_000, costGrowth: 1.55, upkeep: 7_000, buildWeeks: 2, category: "Fans",
    desc: "Music, screens and stalls before the match. Lifts every fan group.",
    describe: (lv) => `+${(lv * 1.2).toFixed(1)}% attendance · mood boost`,
  },
  museum: {
    name: "Club Museum", icon: "library", color: "#C7A15A", maxLevel: 5, maxCount: 1, baseCost: 2_200_000, costGrowth: 1.55, upkeep: 9_000, buildWeeks: 3, category: "Fans",
    desc: "Trophies and tours all week. Grows the fan base and pleases core fans.",
    describe: (lv) => `${(lv * 1500).toLocaleString()} visitors/wk · fan base growth`,
  },
  hotel: {
    name: "Club Hotel", icon: "bed", color: "#A78BFA", maxLevel: 5, maxCount: 1, baseCost: 7_000_000, costGrowth: 1.5, upkeep: 30_000, buildWeeks: 5, category: "Commercial",
    desc: "Rooms let all week; corporate guests stay over.",
    describe: (lv) => `${lv * 60} rooms · weekly income`,
  },
  trainingPitch: {
    name: "Training Pitch", icon: "football", color: "#34C759", maxLevel: 3, maxCount: 3, baseCost: 1_200_000, costGrowth: 1.6, upkeep: 6_000, buildWeeks: 2, category: "Football",
    desc: "Extra grass for the coaches. Boosts weekly training.",
    describe: (lv) => `+${lv * 3}% training gain`,
  },
  communityHub: {
    name: "Community Hub", icon: "heart", color: "#FF8C42", maxLevel: 5, maxCount: 1, baseCost: 800_000, costGrowth: 1.5, upkeep: 4_000, buildWeeks: 2, category: "Fans",
    desc: "Kids' coaching and community events. New local fans, happy families.",
    describe: (lv) => `+${(lv * 0.06).toFixed(2)}% fans/week · families mood`,
  },
};

export const BUILDING_CATEGORIES = ["Matchday", "Fans", "Commercial", "Football"];

export function buildCost(type) {
  const def = BUILDINGS[type];
  if (!def) return Infinity;
  if (def.facility) return Math.round(FACILITY_DEFS[def.facility].baseCost * 0.8);
  return def.baseCost;
}

export function upgradeCost(type, level) {
  const def = BUILDINGS[type];
  if (!def || level >= def.maxLevel) return Infinity;
  if (def.facility) return getFacilityUpgradeCost(def.facility, level);
  return Math.round(def.baseCost * Math.pow(def.costGrowth, level));
}

export function upkeepOf(type, level) {
  const def = BUILDINGS[type];
  if (!def || !level) return 0;
  if (def.facility) return Math.round(FACILITY_DEFS[def.facility].baseCost * 0.0035 * level);
  return def.upkeep * level;
}

export const buildWeeksFor = (type, toLevel) => Math.max(1, Math.round((BUILDINGS[type]?.buildWeeks || 1) * (0.6 + toLevel * 0.25)));

// ─────────────────────────────────────────────────────────────────────────────
// Ground: plots + buildings
// ─────────────────────────────────────────────────────────────────────────────

export const plotPrice = (rep = 60, x = 0, y = 0) => Math.round((150_000 + rep * rep * 60) * (x === 0 || y === 0 || x === GRID - 1 || y === GRID - 1 ? 1 : 0.6) / 1000) * 1000;

// Where existing facilities sit when a ground is first laid out
const DEFAULT_SPOTS = {
  trainingGround: [1, 1],
  youthAcademy: [2, 1],
  medicalCentre: [3, 1],
  scoutingNetwork: [4, 1],
  commercialDept: [5, 2],
  fanShop: [5, 3],
  hospitality: [5, 4],
  ticketOffice: [3, 5],
  foodStand: [2, 5],
  carPark: [1, 4],
};

export function createGround(facilities, rep = 60) {
  const plots = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (isStadiumTile(x, y)) continue;
      const inner = x >= 1 && x <= GRID - 2 && y >= 1 && y <= GRID - 2;
      plots.push({ id: `p${x}_${y}`, x, y, owned: inner, price: inner ? 0 : plotPrice(rep, x, y), building: null });
    }
  }
  const put = (type, level) => {
    const [x, y] = DEFAULT_SPOTS[type];
    const p = plots.find((q) => q.x === x && q.y === y);
    if (p && level > 0) p.building = { id: `b_${type}_${x}_${y}`, type, level, built: true };
  };
  Object.keys(BUILDINGS).forEach((type) => {
    const def = BUILDINGS[type];
    if (def.facility && DEFAULT_SPOTS[type]) put(type, facilities?.[def.facility]?.level ?? 1);
  });
  put("ticketOffice", 1);
  put("foodStand", 1);
  if (rep >= 70) put("carPark", 1);
  return { v: 1, plots, lastBuilt: null };
}

export const groundBuildings = (ground) => (ground?.plots || []).filter((p) => p.building).map((p) => ({ ...p.building, plotId: p.id, x: p.x, y: p.y }));

export const countOf = (ground, type) => groundBuildings(ground).filter((b) => b.type === type).length;

/** Completed level of the (first) building of a type, 0 if none. */
export const buildingLevel = (ground, type) =>
  groundBuildings(ground).filter((b) => b.type === type).reduce((m, b) => Math.max(m, b.level || 0), 0);

const totalLevel = (ground, type) => groundBuildings(ground).filter((b) => b.type === type).reduce((s, b) => s + (b.level || 0), 0);

/** Mirror facility buildings into the legacy state.facilities shape. */
export function facilitiesFromGround(ground, prev) {
  const out = { ...(prev || {}) };
  out.stadium = prev?.stadium || { level: 1 };
  Object.entries(BUILDINGS).forEach(([type, def]) => {
    if (def.facility) out[def.facility] = { level: buildingLevel(ground, type) };
  });
  return out;
}

/** Push legacy facility levels (e.g. from a random-event boost) back onto the map. */
export function syncGroundFromFacilities(ground, facilities) {
  if (!ground || !facilities) return ground;
  let changed = false;
  const plots = ground.plots.map((p) => {
    const def = p.building && BUILDINGS[p.building.type];
    if (!def?.facility) return p;
    const lv = facilities[def.facility]?.level;
    if (lv == null || lv === p.building.level || lv <= 0) return p;
    changed = true;
    return { ...p, building: { ...p.building, level: Math.min(def.maxLevel, lv) } };
  });
  return changed ? { ...ground, plots } : ground;
}

export function canBuild(ground, plotId, type) {
  const p = ground?.plots.find((q) => q.id === plotId);
  const def = BUILDINGS[type];
  if (!p || !def) return "Unknown plot or building";
  if (!p.owned) return "Buy this plot first";
  if (p.building) return "Plot already in use";
  if (countOf(ground, type) >= (def.maxCount || 1)) return `You can only have ${def.maxCount || 1} ${def.name}${(def.maxCount || 1) > 1 ? "s" : ""}`;
  return null;
}

/** Weekly construction progress. Returns { ground, finished: [{type, level}] } */
export function tickConstruction(ground) {
  const finished = [];
  if (!ground) return { ground, finished };
  let changed = false;
  const plots = ground.plots.map((p) => {
    const b = p.building;
    if (!b?.work) return p;
    changed = true;
    const weeksLeft = b.work.weeksLeft - 1;
    if (weeksLeft > 0) return { ...p, building: { ...b, work: { ...b.work, weeksLeft } } };
    finished.push({ type: b.type, level: b.work.toLevel });
    return { ...p, building: { ...b, level: b.work.toLevel, built: true, work: null } };
  });
  return { ground: changed ? { ...ground, plots } : ground, finished };
}

// ─────────────────────────────────────────────────────────────────────────────
// Ground effects
// ─────────────────────────────────────────────────────────────────────────────

export const FAN_SEGMENT_KEYS = ["ultras", "core", "families", "casuals", "corporate"];

/** Aggregate effect of everything built on the ground. */
export function groundEffects(ground) {
  const L = (t) => totalLevel(ground, t);
  const mood = { ultras: 0, core: 0, families: 0, casuals: 0, corporate: 0 };
  const add = (seg, v) => (mood[seg] += v);
  add("ultras", L("bar") * 1.2 + L("fanZone") * 1);
  add("core", L("bar") * 0.8 + L("museum") * 1.5 + L("fanShop") * 0.3 + L("communityHub") * 0.5);
  add("families", L("foodStand") * 0.6 + L("toilets") * 1.2 + L("carPark") * 0.8 + L("fanZone") * 1 + L("communityHub") * 2);
  add("casuals", L("foodStand") * 0.5 + L("ticketOffice") * 1 + L("fanZone") * 1 + L("carPark") * 0.4);
  add("corporate", L("hospitality") * 1.2 + L("hotel") * 2 + L("carPark") * 0.8 + L("toilets") * 0.4);
  FAN_SEGMENT_KEYS.forEach((k) => (mood[k] = Math.min(22, mood[k])));
  const upkeep = groundBuildings(ground).reduce((s, b) => s + upkeepOf(b.type, b.level), 0);
  return {
    servingCapacity: 6000 + L("foodStand") * 2500 + L("bar") * 2000,
    toiletCapacity: 9000 + L("toilets") * 6000,
    foodSpendMult: 1 + L("bar") * 0.04 + L("foodStand") * 0.02,
    ticketYield: 1 + L("ticketOffice") * 0.01,
    attendance: {
      access: L("ticketOffice") * 0.008 + L("carPark") * 0.01,
      fanZone: L("fanZone") * 0.012,
    },
    mood,
    parkingSpaces: L("carPark") * 400,
    fanZoneLevel: L("fanZone"),
    museumLevel: L("museum"),
    hotelLevel: L("hotel"),
    shopLevel: buildingLevel(ground, "fanShop"),
    hospitalitySeats: buildingLevel(ground, "hospitality") * 120,
    trainingPitch: L("trainingPitch"),
    fanGrowth: L("museum") * 0.0004 + L("communityHub") * 0.0006 + L("fanZone") * 0.0002,
    upkeep,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Stadium v2 — per-stand customisation
// ─────────────────────────────────────────────────────────────────────────────

export const STAND_KEYS = ["north", "east", "south", "west"];
export const STAND_DEFS = {
  north: { name: "North Stand", short: "N", side: "long", seatsPerRow: 260 },
  south: { name: "South Stand", short: "S", side: "long", seatsPerRow: 260 },
  east: { name: "East Stand", short: "E", side: "end", seatsPerRow: 180 },
  west: { name: "West Stand", short: "W", side: "end", seatsPerRow: 180 },
};
export const MAX_TIERS = 3;
export const MAX_ROWS = 30;
export const MIN_ROWS = 4;

export const STAND_ROOFS = [
  { id: "none", name: "Open", base: 0, perSeat: 0, cover: 0 },
  { id: "partial", name: "Part cover", base: 600_000, perSeat: 70, cover: 0.5 },
  { id: "full", name: "Full roof", base: 1_500_000, perSeat: 160, cover: 1 },
];
export const ROOF_STYLES = [
  { id: "columns", name: "Columns", mult: 1, desc: "Cheap, but pillars block a few views" },
  { id: "cantilever", name: "Cantilever", mult: 1.4, desc: "No pillars — better comfort" },
  { id: "truss", name: "Steel truss", mult: 1.25, desc: "Girders over the top" },
];
export const WALL_MATERIALS = [
  { id: "brick", name: "Brick", cost: 0, color: "#8A4B38" },
  { id: "concrete", name: "Concrete", cost: 150_000, color: "#9AA0A8" },
  { id: "steel", name: "Steel cladding", cost: 350_000, color: "#5B6B80" },
  { id: "glass", name: "Glass", cost: 1_200_000, color: "#7FB8E0" },
];
export const SEAT_PATTERNS = [
  { id: "solid", name: "Solid" },
  { id: "stripes", name: "Stripes" },
  { id: "hoops", name: "Hoops" },
  { id: "halves", name: "Halves" },
  { id: "checker", name: "Checker" },
  { id: "gradient", name: "Fade" },
  { id: "crest", name: "Crest" },
];
export const STAND_EXTRAS = {
  bigScreen: { name: "Big Screen", icon: "tv", cost: 2_500_000, upkeep: 4_000, desc: "Replays & stats — casual & corporate fans", mood: { casuals: 3, corporate: 2, families: 1 } },
  execBoxes: { name: "Executive Boxes", icon: "wine", cost: 3_500_000, upkeep: 6_000, desc: "20 glass boxes between the tiers (+240 corporate seats)", mood: { corporate: 5 } },
  scoreboard: { name: "Scoreboard", icon: "time", cost: 450_000, upkeep: 600, desc: "Classic score & clock", mood: { casuals: 1, core: 1 } },
  banners: { name: "Fan Banners", icon: "flag", cost: 40_000, upkeep: 0, desc: "Flags and flags — the ultras' end", mood: { ultras: 4, core: 1 } },
  safeStanding: { name: "Safe Standing", icon: "people", cost: 1_500_000, upkeep: 1_500, desc: "Rail seats in the lower tier: +10% tier capacity, louder end", mood: { ultras: 6, core: 2 } },
  familySection: { name: "Family Section", icon: "happy", cost: 300_000, upkeep: 500, desc: "Kids' zone with stewards", mood: { families: 4 } },
};
export const CORNER_KEYS = ["nw", "ne", "se", "sw"];
export const CORNER_STANDS = { nw: ["north", "west"], ne: ["north", "east"], se: ["south", "east"], sw: ["south", "west"] };

export const SEAT_COST = 1600;
export const tierFactor = (t) => 1 + t * 0.08;
export const tierCostMult = (t) => 1 + t * 0.5;

export function standSeats(key, st) {
  const def = STAND_DEFS[key];
  if (!def || !st) return 0;
  let seats = 0;
  for (let t = 0; t < (st.tiers || 1); t++) {
    let tier = (st.rows?.[t] || 0) * def.seatsPerRow * tierFactor(t);
    if (t === 0 && st.extras?.safeStanding) tier *= 1.1;
    seats += tier;
  }
  if (st.extras?.execBoxes) seats -= 200;
  return Math.max(0, Math.round(seats));
}

export const totalRows = (st) => (st?.rows || []).slice(0, st?.tiers || 1).reduce((s, r) => s + r, 0);

export const cornerSeats = (stadium, ck) => {
  const [a, b] = CORNER_STANDS[ck];
  const r = Math.min(totalRows(stadium.stands[a]), totalRows(stadium.stands[b]));
  return Math.round(r * 42);
};

export function recomputeStadium(stadium) {
  const stands = {};
  STAND_KEYS.forEach((k) => {
    const st = stadium.stands[k];
    const seats = standSeats(k, st);
    stands[k] = { ...st, seats, level: Math.max(1, Math.min(10, Math.round(totalRows(st) / 7))) };
  });
  const next = { ...stadium, stands };
  next.cornerSeats = CORNER_KEYS.reduce((s, ck) => s + (next.corners?.[ck] ? cornerSeats(next, ck) : 0), 0);
  // Corner seats are folded into the adjacent long stands so getStadiumCapacity (sum of stands) stays right
  if (next.cornerSeats) {
    stands.north = { ...stands.north, seats: stands.north.seats + CORNER_KEYS.filter((ck) => ck[0] === "n" && next.corners[ck]).reduce((s, ck) => s + cornerSeats(next, ck), 0) };
    stands.south = { ...stands.south, seats: stands.south.seats + CORNER_KEYS.filter((ck) => ck[0] === "s" && next.corners[ck]).reduce((s, ck) => s + cornerSeats(next, ck), 0) };
  }
  return next;
}

/** Fan base the club "should" have from its reputation. */
export const fanBaseFor = (rep = 60) => Math.round(6000 + Math.pow(Math.max(0, rep - 30), 2) * 26);

const makeStand = (rows, tiers, seatColor, roof = "none") => {
  const r = [];
  let left = rows;
  for (let t = 0; t < tiers; t++) {
    const n = t === tiers - 1 ? left : Math.min(MAX_ROWS, Math.ceil(rows / tiers));
    r.push(Math.max(MIN_ROWS, Math.min(MAX_ROWS, n)));
    left -= n;
  }
  return { tiers, rows: r, roof, roofStyle: "columns", wall: "brick", seatColor, seatColor2: "#FFFFFF", pattern: "solid", extras: {} };
};

/** Lay out a stand set that holds roughly `target` seats. */
function standsForCapacity(target, seatColor, roof) {
  const perRow = 2 * 260 + 2 * 180;
  const rowsNeeded = Math.max(MIN_ROWS, Math.round(target / perRow));
  const tiers = rowsNeeded > 48 ? 3 : rowsNeeded > 24 ? 2 : 1;
  const stands = {};
  STAND_KEYS.forEach((k) => {
    const end = STAND_DEFS[k].side === "end";
    const rows = Math.max(MIN_ROWS, Math.round(rowsNeeded * (end ? 0.9 : 1.05)));
    stands[k] = makeStand(Math.min(rows, MAX_ROWS * tiers), end && tiers > 1 ? tiers - 1 : tiers, seatColor, roof);
  });
  return stands;
}

/**
 * Upgrade any stadium object to v2. `fresh` lays out a ground sized for the
 * club's reputation; old saves keep their seats (but never shrink below the
 * capacity they effectively had).
 */
export function migrateStadium(old, rep = 60, facilities = null, fresh = false) {
  if (old?.v === 2) return old;
  const o = old || {};
  const seatColor = o.seatColor || getSeatTier(o.seatTier).color || "#8E8E93";
  const legacyRoof = o.roof === "full" || o.roof === "retractable" ? "full" : o.roof === "partial" ? "partial" : "none";
  const isDefault = !o.stands || Object.entries(o.stands).every(([k, s]) => s?.level === 1 && s?.seats === (k === "north" || k === "south" ? 6000 : 4500));
  let stands;
  if (fresh || isDefault) {
    const target = Math.max(5000, Math.min(62000, 2000 + fanBaseFor(rep) * 0.6));
    stands = standsForCapacity(target, seatColor, rep >= 75 ? "partial" : legacyRoof);
  } else {
    const floor = 20000 + (facilities?.stadium?.level ?? 1) * 8000;
    const had = Object.values(o.stands).reduce((s, x) => s + (x?.seats || 0), 0);
    const scale = Math.max(1, floor / Math.max(1, had));
    stands = {};
    STAND_KEYS.forEach((k) => {
      const seats = (o.stands[k]?.seats || 4500) * scale;
      const rows = Math.round(seats / STAND_DEFS[k].seatsPerRow);
      const tiers = rows > 50 ? 3 : rows > 26 ? 2 : 1;
      stands[k] = makeStand(rows, tiers, seatColor, legacyRoof);
    });
  }
  const next = {
    ...o,
    v: 2,
    stands,
    corners: { nw: false, ne: false, se: false, sw: false },
    seatTier: o.seatTier || "basic",
    floodlights: o.floodlights || "standard",
    pitch: o.pitch || "natural",
    primaryColor: o.primaryColor || "#00E08A",
    secondaryColor: o.secondaryColor || "#0B1220",
    seatColor,
    pattern: o.pattern || "solid",
    name: o.name || "",
  };
  return recomputeStadium(next);
}

export const getRoof = (id) => STAND_ROOFS.find((r) => r.id === id) || STAND_ROOFS[0];
export const getRoofStyle = (id) => ROOF_STYLES.find((r) => r.id === id) || ROOF_STYLES[0];
export const getWall = (id) => WALL_MATERIALS.find((w) => w.id === id) || WALL_MATERIALS[0];

export const roofCost = (roofId, seats, styleId = "columns") => {
  const r = getRoof(roofId);
  if (!r.base) return 0;
  return Math.round((r.base + r.perSeat * seats) * getRoofStyle(styleId).mult);
};

/**
 * Price of a stand change. `change` is one of:
 *   { rows: [..] } | { tiers: n } | { roof } | { roofStyle } | { wall }
 *   { seatColor, seatColor2, pattern } | { extra: key, on: bool }
 * Returns { cost, stand } with the new stand (seats not yet recomputed).
 */
export function priceStandChange(stadium, key, change) {
  const st = stadium.stands[key];
  const def = STAND_DEFS[key];
  let next = { ...st, rows: [...(st.rows || [])], extras: { ...(st.extras || {}) } };
  let cost = 0;
  const roofPerSeat = (getRoof(st.roof).perSeat || 0) * getRoofStyle(st.roofStyle).mult;
  if (change.rows) {
    for (let t = 0; t < next.tiers; t++) {
      const want = Math.max(MIN_ROWS, Math.min(MAX_ROWS, change.rows[t] ?? next.rows[t]));
      const delta = want - (next.rows[t] || 0);
      const seats = Math.abs(delta) * def.seatsPerRow * tierFactor(t);
      cost += delta > 0 ? seats * (SEAT_COST * tierCostMult(t) + roofPerSeat) : seats * 60;
      next.rows[t] = want;
    }
  }
  if (change.tiers != null) {
    const want = Math.max(1, Math.min(MAX_TIERS, change.tiers));
    if (want > next.tiers) {
      for (let t = next.tiers; t < want; t++) {
        if ((next.rows[t - 1] || 0) < 10) return { cost: Infinity, stand: st, error: "The tier below needs at least 10 rows" };
        next.rows[t] = 8;
        cost += 6_000_000 * t + 8 * def.seatsPerRow * tierFactor(t) * (SEAT_COST * tierCostMult(t) + roofPerSeat);
      }
    } else if (want < next.tiers) {
      cost += 500_000 * (next.tiers - want);
      next.rows = next.rows.slice(0, want);
    }
    next.tiers = want;
  }
  if (change.roof && change.roof !== st.roof) {
    const seats = standSeats(key, next);
    cost += Math.max(0, roofCost(change.roof, seats, next.roofStyle) - roofCost(st.roof, seats, next.roofStyle) * 0.6);
    if (change.roof === "none") cost = 250_000;
    next.roof = change.roof;
  }
  if (change.roofStyle && change.roofStyle !== st.roofStyle) {
    cost += Math.round(roofCost(next.roof === "none" ? "partial" : next.roof, standSeats(key, next), change.roofStyle) * 0.3);
    next.roofStyle = change.roofStyle;
  }
  if (change.wall && change.wall !== st.wall) {
    cost += getWall(change.wall).cost + 50_000;
    next.wall = change.wall;
  }
  const seats = standSeats(key, next);
  if (change.seatColor && change.seatColor !== st.seatColor) {
    cost += seats * 6;
    next.seatColor = change.seatColor;
  }
  if (change.seatColor2 && change.seatColor2 !== st.seatColor2) {
    cost += seats * 3;
    next.seatColor2 = change.seatColor2;
  }
  if (change.pattern && change.pattern !== st.pattern) {
    cost += seats * 4;
    next.pattern = change.pattern;
  }
  if (change.extra && STAND_EXTRAS[change.extra]) {
    const on = !!change.on;
    if (on && !st.extras?.[change.extra]) cost += STAND_EXTRAS[change.extra].cost;
    if (!on && st.extras?.[change.extra]) cost += Math.round(STAND_EXTRAS[change.extra].cost * 0.05);
    next.extras[change.extra] = on;
  }
  return { cost: Math.round(cost), stand: next };
}

export const cornerCost = (stadium, ck) => Math.round(2_500_000 + cornerSeats(stadium, ck) * SEAT_COST * 1.1);

export function roofCoverage(stadium) {
  const stands = Object.entries(stadium?.stands || {});
  const seats = stands.reduce((s, [, x]) => s + (x?.seats || 0), 0) || 1;
  return stands.reduce((s, [, x]) => s + (x?.seats || 0) * getRoof(x?.roof).cover, 0) / seats;
}

/** Fan-mood bonuses from the stadium bowl itself. */
export function stadiumMood(stadium) {
  const mood = { ultras: 0, core: 0, families: 0, casuals: 0, corporate: 0 };
  if (!stadium?.stands) return mood;
  STAND_KEYS.forEach((k) => {
    const ex = stadium.stands[k]?.extras || {};
    Object.keys(ex).forEach((e) => {
      if (!ex[e] || !STAND_EXTRAS[e]) return;
      Object.entries(STAND_EXTRAS[e].mood).forEach(([seg, v]) => (mood[seg] += v));
    });
    if (stadium.stands[k]?.roofStyle === "cantilever" && stadium.stands[k]?.roof !== "none") {
      mood.families += 0.5;
      mood.corporate += 0.5;
    }
    if (stadium.stands[k]?.wall === "glass") mood.corporate += 1;
  });
  const cover = roofCoverage(stadium);
  const comfort = getSeatTier(stadium.seatTier).comfort;
  mood.families += cover * 5 + (comfort - 1) * 2;
  mood.corporate += cover * 4 + (comfort - 1) * 3;
  mood.casuals += cover * 2 + (comfort - 1);
  mood.ultras += CORNER_KEYS.filter((c) => stadium.corners?.[c]).length * 0.5;
  Object.keys(mood).forEach((k) => (mood[k] = Math.min(20, mood[k])));
  return mood;
}

export const execBoxCount = (stadium) => STAND_KEYS.filter((k) => stadium?.stands?.[k]?.extras?.execBoxes).length;

export function stadiumUpkeep(stadium) {
  if (!stadium?.stands) return 0;
  let u = 0;
  STAND_KEYS.forEach((k) => {
    const st = stadium.stands[k];
    u += (st.seats || 0) * 0.35;
    Object.keys(st.extras || {}).forEach((e) => st.extras[e] && (u += STAND_EXTRAS[e]?.upkeep || 0));
  });
  return Math.round(u);
}

/** Stadium appearance for the live match view (MatchPitch `look`). */
export function getMatchLook(stadium, { staff, sponsors } = {}) {
  const cap = Object.values(stadium?.stands || {}).reduce((s, x) => s + (x?.seats || 0), 0);
  const stands = STAND_KEYS.map((k) => stadium?.stands?.[k]).filter(Boolean);
  const main = stadium?.stands?.north || stands[0];
  const maxTiers = stands.reduce((m, s) => Math.max(m, s.tiers || 1), 1);
  const groundsman = staffStars(staff?.groundsman?.rating || 0);
  const boards = (sponsors || []).filter((s) => s.slot?.startsWith("board_")).map((s) => s.color).filter(Boolean);
  return {
    seatColor: main?.seatColor || stadium?.seatColor || getSeatTier(stadium?.seatTier).color,
    standHeight: Math.max(2, Math.min(9, cap / 7000)),
    tiers: maxTiers,
    roof: roofCoverage(stadium) >= 0.5,
    floodlights: getFloodlightOption(stadium?.floodlights).lux >= 1600 ? 4 : 2,
    pitchQuality: Math.min(4, getPitchOption(stadium?.pitch).quality + (groundsman >= 4 ? 1 : 0)),
    boardColors: boards.length ? boards : null,
  };
}
