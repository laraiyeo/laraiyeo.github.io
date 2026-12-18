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
import { FACILITY_DEFS, getFacilityUpgradeCost, getFloodlightOption, getPitchOption, getSeatTier, staffStars, formatMoney } from "./clubSystems";

/** Money written out in full inside a description ("$60,000/wk") → the game's compact format ("$60K/wk"). */
export const compactMoneyIn = (text) => String(text ?? "").replace(/\$(\d{1,3}(?:,\d{3})+|\d{4,})(?![\d.])/g, (_, n) => formatMoney(Number(n.replace(/,/g, ""))));
/** A facility's effect at a level, money in the compact format. */
export const facilityEffect = (key, lv) => compactMoneyIn(FACILITY_DEFS[key]?.effect(lv));

export const GRID = 9;
export const STADIUM_RECT = { x: 3, y: 3, w: 3, h: 3 };
/** Rings out from the stadium: 1 = touching it, 3 = the edge of the map. */
export const plotRing = (x, y) => Math.max(Math.abs(x - 4), Math.abs(y - 4)) - 1;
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
  describe: (lv) => (lv > 0 ? facilityEffect(key, lv) : "Not built"),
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
  clubhouse: {
    name: "Clubhouse", icon: "home", color: "#E0A458", maxLevel: 4, maxCount: 1, baseCost: 650_000, costGrowth: 1.8, upkeep: 3_000, buildWeeks: 3, category: "Commercial",
    desc: "The club's front room. Trade all week, and each renovation unlocks bigger events.",
    levelNames: ["Clubhouse bar", "Function suite", "Lounge", "Members' club"],
    describe: (lv) => `${["Clubhouse bar", "Function suite", "Lounge", "Members' club"][Math.max(0, lv - 1)]} · trade all week · unlocks events`,
  },
  changingRooms: {
    name: "Changing Rooms", icon: "shirt", color: "#7FA7D9", maxLevel: 4, maxCount: 1, baseCost: 900_000, costGrowth: 1.7, upkeep: 2_500, buildWeeks: 3, category: "Football",
    desc: "Where the players get ready. Graded by the league, and a proper dressing room is worth a little at home.",
    levelNames: ["Old block", "Changing block", "Changing pavilion", "Main-stand suite"],
    describe: (lv) => `${["Old block", "Changing block", "Changing pavilion", "Main-stand suite"][Math.max(0, lv - 1)]} · home edge +${(lv * 0.05).toFixed(2)}`,
  },
  firstAid: {
    name: "First Aid Post", icon: "medical", color: "#FF6B6B", maxLevel: 1, maxCount: 1, baseCost: 140_000, costGrowth: 1, upkeep: 600, buildWeeks: 1, category: "Operations",
    desc: "Required by ground grading from the third tier upwards.",
    describe: () => "Meets the first-aid grading check",
  },
  policeBox: {
    name: "Police Control", icon: "shield-checkmark", color: "#3E6FB0", maxLevel: 1, maxCount: 1, baseCost: 180_000, costGrowth: 1, upkeep: 800, buildWeeks: 1, category: "Operations",
    desc: "A control box overlooking the crowd. Graded from the second tier up.",
    describe: () => "Meets the police-control grading check",
  },
  mediaCentre: {
    name: "Media Centre", icon: "videocam", color: "#9B8CFF", maxLevel: 3, maxCount: 1, baseCost: 2_400_000, costGrowth: 1.6, upkeep: 6_000, buildWeeks: 4, category: "Operations",
    desc: "Press room and broadcast hub. Graded at the top levels; grows the club's following.",
    describe: (lv) => `Grading level ${lv} · +${lv * 10}% follower growth`,
  },
  statue: {
    name: "Legend Statue", icon: "person", color: "#B8A07A", maxLevel: 1, maxCount: 3, baseCost: 700_000, costGrowth: 1, upkeep: 200, buildWeeks: 4, category: "Heritage",
    desc: "A bronze of a club great outside the ground. Fans walk past it every week.",
    describe: () => "+2% crowds · core fans happier",
  },
  memorialGates: {
    name: "Memorial Gates", icon: "git-network", color: "#A3896B", maxLevel: 1, maxCount: 1, baseCost: 450_000, costGrowth: 1, upkeep: 150, buildWeeks: 3, category: "Heritage",
    desc: "Wrought-iron gates with the club's honours. A proper way in.",
    describe: () => "+1% crowds · fan mood +0.2 at home",
  },
  fiveASide: {
    name: "Five-a-side Pitches", icon: "grid", color: "#2FBF71", maxLevel: 3, maxCount: 2, baseCost: 320_000, costGrowth: 1.5, upkeep: 1_500, buildWeeks: 2, category: "Commercial",
    desc: "Floodlit cages hired out every night of the week. Steady money and local goodwill.",
    describe: (lv) => `Hire income all week · ${lv * 4} pitches`,
  },
};

/** Display name of a building at a given level (renovation ladders). */
export const buildingName = (type, lv) => {
  const def = BUILDINGS[type];
  if (!def) return "Building";
  return def.levelNames?.[Math.max(0, (lv || 1) - 1)] || def.name;
};

export const BUILDING_CATEGORIES = ["Matchday", "Fans", "Commercial", "Football", "Operations", "Heritage"];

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

export const plotPrice = (rep = 60, x = 0, y = 0) => Math.round((150_000 + rep * rep * 60) * [0.45, 0.45, 0.6, 1][Math.max(0, Math.min(3, plotRing(x, y)))] / 1000) * 1000;

// Where existing facilities sit when a ground is first laid out
const DEFAULT_SPOTS = {
  trainingGround: [2, 2],
  youthAcademy: [3, 2],
  medicalCentre: [4, 2],
  scoutingNetwork: [5, 2],
  commercialDept: [6, 3],
  fanShop: [6, 4],
  hospitality: [6, 5],
  ticketOffice: [4, 6],
  foodStand: [3, 6],
  carPark: [2, 5],
  clubhouse: [2, 4],
  changingRooms: [2, 3],
  firstAid: [5, 6],
  policeBox: [6, 6],
  mediaCentre: [6, 2],
  toilets: [2, 6],
};

export function createGround(facilities, rep = 60, level = 1) {
  const plots = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (isStadiumTile(x, y)) continue;
      const inner = plotRing(x, y) <= 2;
      plots.push({ id: `p${x}_${y}`, x, y, owned: inner, price: inner ? 0 : plotPrice(rep, x, y), building: null });
    }
  }
  const put = (type, level) => {
    const [x, y] = DEFAULT_SPOTS[type];
    const p = plots.find((q) => q.x === x && q.y === y);
    if (p && level > 0 && !p.building) p.building = { id: `b_${type}_${x}_${y}`, type, level: Math.min(BUILDINGS[type].maxLevel, level), built: true };
  };
  Object.keys(BUILDINGS).forEach((type) => {
    const def = BUILDINGS[type];
    if (def.facility && DEFAULT_SPOTS[type]) put(type, facilities?.[def.facility]?.level ?? 1);
  });
  put("ticketOffice", 1);
  put("foodStand", 1);
  put("clubhouse", 1);
  // An established club already meets the grading of the level it plays at
  put("changingRooms", level <= 1 ? 3 : level === 2 ? 2 : 1);
  put("firstAid", 1);
  put("toilets", level <= 1 ? 3 : level === 2 ? 1 : 0);
  if (level <= 2 || rep >= 70) put("policeBox", 1);
  if (level <= 1) put("mediaCentre", 2);
  else if (level === 2) put("mediaCentre", 1);
  if (rep >= 70) put("carPark", 1);
  return { v: 2, size: GRID, plots, lastBuilt: null };
}

/** 7×7 grounds (v1) → 9×9: shift everything one tile out and add a new ring of plots to buy. */
export function migrateGround(ground, rep = 60) {
  if (!ground || ground.v >= 2) return ground;
  const plots = ground.plots.map((p) => {
    const x = p.x + 1;
    const y = p.y + 1;
    const building = p.building ? { ...p.building, id: `${p.building.id}_m` } : null;
    return { ...p, id: `p${x}_${y}`, x, y, price: p.owned ? 0 : plotPrice(rep, x, y), building };
  });
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (x === 0 || y === 0 || x === GRID - 1 || y === GRID - 1) plots.push({ id: `p${x}_${y}`, x, y, owned: false, price: plotPrice(rep, x, y), building: null });
    }
  }
  const lastBuilt = ground.lastBuilt ? ground.lastBuilt.replace(/^p(\d+)_(\d+)$/, (_, a, b) => `p${+a + 1}_${+b + 1}`) : null;
  return { ...ground, v: 2, size: GRID, plots, lastBuilt };
}

export const groundBuildings = (ground) => (ground?.plots || []).filter((p) => p.building).map((p) => ({ ...p.building, plotId: p.id, x: p.x, y: p.y }));

export const countOf = (ground, type) => groundBuildings(ground).filter((b) => b.type === type).length;

/** Completed level of the (first) building of a type, 0 if none. */
export const buildingLevel = (ground, type) =>
  groundBuildings(ground).filter((b) => b.type === type).reduce((m, b) => Math.max(m, b.level || 0), 0);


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
    if (!b?.work || b.work.contractId) return p;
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
  // One pass over the buildings (this runs for every staff line, matchday and
  // forecast; it used to rebuild the building list for each of ~40 lookups)
  const built = groundBuildings(ground);
  const sum = {};
  const max = {};
  for (const b of built) {
    sum[b.type] = (sum[b.type] || 0) + (b.level || 0);
    max[b.type] = Math.max(max[b.type] || 0, b.level || 0);
  }
  const L = (t) => sum[t] || 0;
  const M = (t) => max[t] || 0;
  const mood = { ultras: 0, core: 0, families: 0, casuals: 0, corporate: 0 };
  const add = (seg, v) => (mood[seg] += v);
  add("ultras", L("bar") * 1.2 + L("fanZone") * 1);
  add("core", L("bar") * 0.8 + L("museum") * 1.5 + L("fanShop") * 0.3 + L("communityHub") * 0.5);
  add("families", L("foodStand") * 0.6 + L("toilets") * 1.2 + L("carPark") * 0.8 + L("fanZone") * 1 + L("communityHub") * 2);
  add("casuals", L("foodStand") * 0.5 + L("ticketOffice") * 1 + L("fanZone") * 1 + L("carPark") * 0.4);
  add("corporate", L("hospitality") * 1.2 + L("hotel") * 2 + L("carPark") * 0.8 + L("toilets") * 0.4 + L("clubhouse") * 0.8);
  add("core", L("statue") * 1.5 + L("memorialGates") * 1 + L("clubhouse") * 0.6);
  add("ultras", L("statue") * 0.5);
  add("families", L("fiveASide") * 0.6);
  FAN_SEGMENT_KEYS.forEach((k) => (mood[k] = Math.min(22, mood[k])));
  const upkeep = built.reduce((s, b) => s + upkeepOf(b.type, b.level), 0);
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
    shopLevel: M("fanShop"),
    hospitalitySeats: M("hospitality") * 120,
    trainingPitch: L("trainingPitch"),
    fanGrowth: L("museum") * 0.0004 + L("communityHub") * 0.0006 + L("fanZone") * 0.0002 + L("fiveASide") * 0.0002,
    heritage: L("statue") * 0.02 + L("memorialGates") * 0.01,
    clubhouseLevel: M("clubhouse"),
    changingRooms: M("changingRooms"),
    firstAid: M("firstAid"),
    policeBox: M("policeBox"),
    mediaCentre: M("mediaCentre"),
    fiveASide: L("fiveASide"),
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

/** What people stand or sit on. Terraces pack more in for less, but the top level is all-seater. */
export const STAND_TYPES = [
  { id: "seats", name: "Seats", density: 1, costMult: 1, maxTiers: 3, minRows: 4, maxRows: MAX_ROWS, desc: "Every place a seat. Comfortable, and what the top level insists on." },
  { id: "terrace", name: "Terrace", density: 1.45, costMult: 0.42, maxTiers: 2, minRows: 2, maxRows: 24, desc: "Standing on steps behind crush barriers. Cheaper, louder, packs more in." },
  { id: "rail", name: "Rail", density: 1.1, costMult: 0.12, maxTiers: 1, minRows: 1, maxRows: 4, desc: "Hard standing behind a rail. The humblest stand there is." },
];
export const getStandType = (id) => STAND_TYPES.find((t) => t.id === id) || STAND_TYPES[0];

export const STAND_ROOFS = [
  { id: "none", name: "Open", base: 0, perSeat: 0, cover: 0, desc: "Open to the sky: rain and cold keep more of the crowd at home." },
  { id: "partial", name: "Half cover", base: 600_000, perSeat: 70, cover: 0.5, desc: "The back rows stay dry." },
  { id: "full", name: "Full roof", base: 1_500_000, perSeat: 160, cover: 1, desc: "Everyone under cover, and the noise stays in." },
];
export const ROOF_STYLES = [
  { id: "columns", name: "Pillared", mult: 1, pillars: true, desc: "Cheapest. Pillars block a few views." },
  { id: "cantilever", name: "Cantilever", mult: 1.4, desc: "No pillars — better comfort." },
  { id: "truss", name: "Steel truss", mult: 1.25, desc: "Girders over the top." },
  { id: "barrel", name: "Barrel", mult: 1.15, desc: "A curved roof, kop style." },
  { id: "goalpost", name: "Goalpost", mult: 1.3, desc: "One great beam on two legs. No pillars in the way." },
  { id: "pylons", name: "Pylons", mult: 1.55, desc: "Hung from masts with cables. A landmark." },
  { id: "shell", name: "Shell", mult: 1.85, needsFull: true, desc: "A sweeping shell over the whole stand. Only on a full roof." },
];
export const ROOF_COLORS = ["#D9DEE7", "#8E99AB", "#3B4456", "#1E2533", "#B23A3A", "#1F4E8C", "#2E6B45", "#E7C35A", "#FFFFFF", "#6B3FA0"];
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
  bigScreen: { name: "Big Screen", icon: "tv", group: "Over the stand", cost: 2_500_000, upkeep: 4_000, weeks: 3, desc: "Replays & stats — casual & corporate fans", mood: { casuals: 3, corporate: 2, families: 1 } },
  scoreboard: { name: "Scoreboard", icon: "time", group: "Over the stand", cost: 450_000, upkeep: 600, weeks: 2, desc: "Classic score & clock", mood: { casuals: 1, core: 1 } },
  roofLights: { name: "Roof floodlights", icon: "flashlight", group: "Over the stand", cost: 3_500_000, upkeep: 2_500, weeks: 4, needsRoof: true, desc: "Elite LED lights the full length of the roof edge. Each lit stand counts as a quarter of Elite LED for grading, so they make up for pylons lost to corner stands.", mood: {} },
  nameSign: { name: "Name facing the pitch", icon: "text", group: "Over the stand", cost: 300_000, upkeep: 0, weeks: 1, desc: "Stand-naming sponsors pay 20% more.", mood: { core: 0.5 } },
  execBoxes: { name: "Executive Boxes", icon: "wine", group: "In the stand", cost: 3_500_000, upkeep: 6_000, weeks: 6, seatsOnly: true, desc: "20 glass boxes between the tiers (+240 corporate seats)", mood: { corporate: 5 } },
  awayEnd: { name: "Away end", icon: "swap-horizontal", group: "In the stand", cost: 900_000, upkeep: 800, weeks: 2, desc: "A segregated section for visiting fans. Graded from the second tier.", mood: {} },
  pressBox: { name: "Press box", icon: "newspaper", group: "In the stand", cost: 1_200_000, upkeep: 600, weeks: 3, desc: "Desks for the press. Graded at the top level.", mood: {} },
  tvGantry: { name: "TV gantry", icon: "videocam", group: "In the stand", cost: 2_000_000, upkeep: 1_000, weeks: 3, desc: "Camera positions: broadcasters pay more to show your games.", mood: { casuals: 0.5 } },
  safeStanding: { name: "Safe Standing", icon: "people", group: "In the stand", cost: 1_500_000, upkeep: 1_500, weeks: 3, seatsOnly: true, desc: "Rail seats in the lower tier: +10% tier capacity, louder end", mood: { ultras: 6, core: 2 } },
  familySection: { name: "Family Section", icon: "happy", group: "In the stand", cost: 300_000, upkeep: 500, weeks: 1, desc: "Kids' zone with stewards", mood: { families: 4 } },
  banners: { name: "Fan Banners", icon: "flag", group: "In the stand", cost: 40_000, upkeep: 0, weeks: 1, desc: "Flags and flags — the ultras' end", mood: { ultras: 4, core: 1 } },
  boards: { name: "Advertising boards", icon: "easel", group: "Pitchside", cost: 60_000, upkeep: 200, weeks: 1, spaces: 2, desc: "Printed boards on this touchline: +2 sponsor spaces.", mood: {} },
  ledBoards: { name: "LED boards", icon: "tv-outline", group: "Pitchside", cost: 1_800_000, upkeep: 2_000, weeks: 2, spaces: 3, led: true, desc: "Electronic boards: +3 spaces, each worth 2.5× a printed board.", mood: { casuals: 0.5 } },
};
export const EXTRA_GROUPS = ["In the stand", "Over the stand", "Pitchside"];

/** Ready-made looks (Local Hero's STYLE tab). Each returns the fields it sets. */
export const STAND_PRESETS = [
  { id: "rail", name: "Rail & hardstanding", desc: "A rail round the pitch. Cheap as it gets.", fields: { type: "rail", tiers: 1, rows: [3], roof: "none", roofStyle: "columns", wall: "brick" } },
  { id: "kop", name: "Classic kop", desc: "One great terrace under a barrel roof.", fields: { type: "terrace", tiers: 1, rows: [22], roof: "full", roofStyle: "barrel", wall: "brick", roofColor: "#8E99AB" } },
  { id: "victorian", name: "Victorian main stand", desc: "Wooden seats, a gable and pillars.", fields: { type: "seats", tiers: 1, rows: [14], roof: "partial", roofStyle: "columns", wall: "brick", roofColor: "#2E6B45", fasciaColor: "#E7C35A" } },
  { id: "seventies", name: "70s concrete", desc: "Two decks of grey concrete.", fields: { type: "seats", tiers: 2, rows: [16, 8], roof: "full", roofStyle: "cantilever", wall: "concrete", roofColor: "#8E99AB" } },
  { id: "steelbox", name: "90s steel box", desc: "Goalpost roof, steel cladding, all-seater.", fields: { type: "seats", tiers: 2, rows: [18, 12], roof: "full", roofStyle: "goalpost", wall: "steel", roofColor: "#3B4456" } },
  { id: "pylon", name: "Pylon stand", desc: "A roof hung from masts — you'll see it for miles.", fields: { type: "seats", tiers: 2, rows: [20, 14], roof: "full", roofStyle: "pylons", wall: "steel", roofColor: "#D9DEE7" } },
  { id: "modern", name: "Modern main stand", desc: "Three tiers, glass back and boxes.", fields: { type: "seats", tiers: 3, rows: [20, 14, 10], roof: "full", roofStyle: "cantilever", wall: "glass", roofColor: "#D9DEE7", extras: { execBoxes: true } } },
  { id: "bowl", name: "Continental bowl", desc: "Steep, deep and under a shell.", fields: { type: "seats", tiers: 3, rows: [26, 18, 12], roof: "full", roofStyle: "shell", wall: "concrete", roofColor: "#FFFFFF" } },
];

export const CORNER_KEYS = ["nw", "ne", "se", "sw"];
export const CORNER_STANDS = { nw: ["north", "west"], ne: ["north", "east"], se: ["south", "east"], sw: ["south", "west"] };

export const SEAT_COST = 1600;
export const tierFactor = (t) => 1 + t * 0.08;
export const tierCostMult = (t) => 1 + t * 0.5;

/** Places in one tier of a stand (no closures). */
export function tierPlaces(key, st, t) {
  const def = STAND_DEFS[key];
  if (!def || !st || t >= (st.tiers || 1)) return 0;
  let tier = (st.rows?.[t] || 0) * def.seatsPerRow * tierFactor(t) * getStandType(st.type).density;
  if (t === 0 && st.extras?.safeStanding && (st.type || "seats") === "seats") tier *= 1.1;
  return tier;
}

/** Full places a stand holds once built (ignores building work). */
export function standPlaces(key, st) {
  if (!STAND_DEFS[key] || !st) return 0;
  let seats = 0;
  for (let t = 0; t < (st.tiers || 1); t++) seats += tierPlaces(key, st, t);
  if (st.extras?.execBoxes) seats -= 200;
  return Math.max(0, Math.round(seats));
}

/** Places open right now: part of a stand is shut while builders are in. */
export function standSeats(key, st) {
  const full = standPlaces(key, st);
  const closed = Math.max(0, Math.min(1, st?.works?.closed || 0));
  return Math.round(full * (1 - closed));
}

/** Seated places (terraces and rails are standing). */
export const standSeated = (key, st) => ((st?.type || "seats") === "seats" ? standSeats(key, st) : 0);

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

/**
 * Supporters a club "should" have from its reputation and division. A club's
 * reputation comes from its squad, so a League One side rated 65 would carry
 * a top-flight-sized following without the division factor: real third-tier
 * crowds are a third of a mid Premier League club's. The very biggest names
 * (80+) pull clear of the rest, so their grounds sell out week in, week out.
 *   level 1 ×1 · level 2 ×0.56 · level 3 ×0.32 · lower ×0.22
 */
export const FAN_LEVEL_MULT = { 1: 1, 2: 0.56, 3: 0.32 };
export const fanLevelMult = (level = 1) => FAN_LEVEL_MULT[Math.max(1, Math.round(level || 1))] ?? 0.22;
export const fanBaseFor = (rep = 60, level = 1) => {
  const r = Math.max(0, rep - 30);
  const pull = r * r * 26 * (1 + Math.max(0, rep - 80) * 0.02);
  return Math.round((6000 + pull) * fanLevelMult(level));
};
/** A brand-new club starts with about half the following an established club of its level has. */
export const NEW_CLUB_FAN_SHARE = 0.6;
/** The ground a club is given at the start is sized from the older, division-blind measure (then cut by LEVEL_CAPACITY). */
const groundFanBase = (rep = 60) => Math.round(6000 + Math.pow(Math.max(0, rep - 30), 2) * 26);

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
// A new club's ground fits its division too, not only its reputation: a big
// name in the third tier still plays somewhere nearer 14,000 than 34,000.
const LEVEL_CAPACITY = { 1: [1, 62000], 2: [0.62, 36000], 3: [0.4, 24000] };
export function migrateStadium(old, rep = 60, facilities = null, fresh = false, level = 1, minCapacity = 0) {
  if (old?.v === 2) return old;
  const o = old || {};
  const seatColor = o.seatColor || getSeatTier(o.seatTier).color || "#8E8E93";
  const legacyRoof = o.roof === "full" || o.roof === "retractable" ? "full" : o.roof === "partial" ? "partial" : "none";
  const isDefault = !o.stands || Object.entries(o.stands).every(([k, s]) => s?.level === 1 && s?.seats === (k === "north" || k === "south" ? 6000 : 4500));
  let stands;
  if (fresh || isDefault) {
    const [mult, cap] = LEVEL_CAPACITY[level] || [0.25, 15000];
    // (never below the capacity the grading it's built to asks for, with a little to spare)
    const target = Math.max(5000, minCapacity * 1.06, Math.min(cap, (2000 + groundFanBase(rep) * 0.6) * mult));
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

/** A stand with every field filled in (old saves predate types and roof colours). */
export const normalizeStand = (st) => ({
  type: "seats", roofColor: "#D9DEE7", fasciaColor: "#1E2533", roofStyle: "columns", wall: "brick", seatColor2: "#FFFFFF", pattern: "solid",
  ...(st || {}),
  rows: [...(st?.rows || [MIN_ROWS])],
  extras: { ...(st?.extras || {}) },
});

/** Draft = current stand with a preset's fields laid over it. */
export function applyPreset(st, presetId) {
  const pr = STAND_PRESETS.find((p) => p.id === presetId);
  if (!pr) return normalizeStand(st);
  const base = normalizeStand(st);
  const f = pr.fields;
  return { ...base, ...f, rows: [...f.rows], extras: { ...base.extras, ...(f.extras || {}) } };
}

/**
 * Why a roof support can't be picked for a draft stand (null = it can).
 * Shown under the greyed-out option in the stand editor.
 */
export function roofStyleBlock(draft, styleId) {
  const style = ROOF_STYLES.find((r) => r.id === styleId);
  if (!style) return "Unknown roof";
  const d = draft || {};
  if ((d.type || "seats") === "rail") return "A rail can't take a roof";
  if (!d.roof || d.roof === "none") return "Pick a roof cover first";
  if (style.needsFull && d.roof !== "full") return "Needs a full roof (pick Full roof above)";
  return null;
}

/** Why an extra can't be added to a draft stand (null = it can). */
export function extraBlock(draft, id) {
  const e = STAND_EXTRAS[id];
  if (!e) return "Unknown extra";
  const d = draft || {};
  if (d.extras?.[id]) return null; // already on: it can always come off
  if (e.needsRoof && (!d.roof || d.roof === "none" || (d.type || "seats") === "rail")) return "Needs a roof (Roof tab)";
  if (e.seatsOnly && (d.type || "seats") !== "seats") return "Needs a seated stand (Stand tab)";
  return null;
}

/** Problems with a draft stand, as sentences (empty = buildable). */
export function validateStand(key, draft) {
  const errs = [];
  const type = getStandType(draft.type);
  if ((draft.tiers || 1) > type.maxTiers) errs.push(`${type.name} stands go up to ${type.maxTiers} tier${type.maxTiers > 1 ? "s" : ""}`);
  for (let t = 0; t < (draft.tiers || 1); t++) {
    const r = draft.rows?.[t] || 0;
    if (r < type.minRows || r > type.maxRows) errs.push(`Tier ${t + 1}: ${type.name.toLowerCase()} needs ${type.minRows}–${type.maxRows} rows`);
    if (t > 0 && (draft.rows?.[t - 1] || 0) < 10) errs.push(`Tier ${t + 1} needs at least 10 rows in the tier below`);
  }
  if (type.id === "rail" && draft.roof !== "none") errs.push("A rail can't take a roof — build a terrace or seats first");
  if (getRoofStyle(draft.roofStyle).needsFull && draft.roof !== "full") errs.push("A shell roof needs full cover");
  Object.keys(draft.extras || {}).forEach((e) => {
    if (!draft.extras[e] || !STAND_EXTRAS[e]) return;
    if (STAND_EXTRAS[e].needsRoof && draft.roof === "none") errs.push(`${STAND_EXTRAS[e].name} needs a roof`);
    if (STAND_EXTRAS[e].seatsOnly && type.id !== "seats") errs.push(`${STAND_EXTRAS[e].name} needs a seated stand`);
  });
  if (draft.extras?.boards && draft.extras?.ledBoards) errs.push("Pick printed or LED boards for this side, not both");
  return errs;
}

const roofPlaces = (key, st) => standPlaces(key, { ...st, extras: { ...(st.extras || {}), execBoxes: false } });

/**
 * Price, time and effect of turning a stand into `draft` (Local Hero's footer:
 * places · cost · weeks, before → after). Structural work shuts part of the
 * stand until the builders are done.
 */
/** Fields that can be changed for free, on the spot (no builder, no closure). */
export const COSMETIC_FIELDS = ["seatColor", "seatColor2", "pattern", "roofColor", "fasciaColor"];
/** `base` with the cosmetic fields taken from `draft`. */
export const withCosmetics = (base, draft) => COSMETIC_FIELDS.reduce((o, f) => (draft?.[f] !== undefined ? { ...o, [f]: draft[f] } : o), { ...base });

export function quoteStand(stadium, key, draftIn) {
  const cur = normalizeStand(stadium?.stands?.[key]);
  const draft = normalizeStand(draftIn);
  const errors = validateStand(key, draft);
  const changes = [];
  let cost = 0;
  let weeks = 0;
  let closed = 0;
  const curType = getStandType(cur.type);
  const newType = getStandType(draft.type);
  const typeChanged = curType.id !== newType.id;
  const roofPerPlace = (st) => (getRoof(st.roof).perSeat || 0) * getRoofStyle(st.roofStyle).mult;
  const perPlace = (type, t) => SEAT_COST * type.costMult * tierCostMult(t);
  const tiers = Math.max(cur.tiers || 1, draft.tiers || 1);
  let added = 0;
  let structural = false;
  if (typeChanged) {
    structural = true;
    for (let t = 0; t < (draft.tiers || 1); t++) cost += tierPlaces(key, draft, t) * (perPlace(newType, t) + roofPerPlace(draft));
    cost += standPlaces(key, cur) * 60;
    added = Math.max(0, standPlaces(key, draft) - standPlaces(key, cur));
    changes.push(`Rebuild as ${newType.name.toLowerCase()}`);
  } else {
    for (let t = 0; t < tiers; t++) {
      const d = tierPlaces(key, draft, t) - tierPlaces(key, cur, t);
      if (Math.abs(d) < 1) continue;
      structural = true;
      if (d > 0) {
        cost += d * (perPlace(newType, t) + roofPerPlace(draft));
        added += d;
      } else cost += -d * 60;
    }
    if ((draft.rows || []).join() !== (cur.rows || []).join() || draft.tiers !== cur.tiers) changes.push("Rows & tiers");
  }
  for (let t = cur.tiers || 1; t < (draft.tiers || 1); t++) cost += 6_000_000 * t;
  if ((draft.tiers || 1) < (cur.tiers || 1)) cost += 500_000 * ((cur.tiers || 1) - (draft.tiers || 1));
  if (structural) {
    weeks = Math.max(weeks, 4 + Math.round(Math.sqrt(added) / 9) + Math.max(0, (draft.tiers || 1) - (cur.tiers || 1)) * 6 + (typeChanged ? 6 : 0));
    closed = typeChanged || (draft.tiers || 1) !== (cur.tiers || 1) ? 1 : 0.5;
  }
  const placesBefore = standPlaces(key, cur);
  const placesAfter = standPlaces(key, draft);
  if (draft.roof !== cur.roof || draft.roofStyle !== cur.roofStyle) {
    const nr = roofCost(draft.roof, roofPlaces(key, draft), draft.roofStyle);
    const or = roofCost(cur.roof, roofPlaces(key, cur), cur.roofStyle);
    cost += draft.roof === "none" ? (cur.roof === "none" ? 0 : 250_000) : Math.max(nr * 0.3, nr - or * 0.6);
    weeks = Math.max(weeks, 4 + Math.round(Math.sqrt(placesAfter) / 20));
    closed = Math.max(closed, draft.roof === "none" ? 0 : 0.15);
    changes.push(draft.roof !== cur.roof ? `Roof: ${getRoof(draft.roof).name}` : `Roof: ${getRoofStyle(draft.roofStyle).name}`);
  }
  // Colours and seat patterns are cosmetic: free, and done on the spot.
  const cosmetic = [];
  if (draft.roof !== "none" && (draft.roofColor !== cur.roofColor || draft.fasciaColor !== cur.fasciaColor)) cosmetic.push("Roof colours");
  if (draft.wall !== cur.wall) {
    cost += getWall(draft.wall).cost + 50_000;
    weeks = Math.max(weeks, 2);
    changes.push(`Cladding: ${getWall(draft.wall).name}`);
  }
  const seatsLike = newType.id === "seats";
  if (draft.seatColor !== cur.seatColor || draft.seatColor2 !== cur.seatColor2 || draft.pattern !== cur.pattern) cosmetic.push(seatsLike ? "Seat colours" : "Paint");
  Object.keys(STAND_EXTRAS).forEach((e) => {
    const on = !!draft.extras[e];
    const was = !!cur.extras[e];
    if (on === was) return;
    cost += on ? STAND_EXTRAS[e].cost : Math.round(STAND_EXTRAS[e].cost * 0.05);
    if (on) weeks = Math.max(weeks, STAND_EXTRAS[e].weeks || 1);
    changes.push(`${STAND_EXTRAS[e].name} ${on ? "added" : "removed"}`);
  });
  if (changes.length && !weeks) weeks = 1;
  const cosmeticOnly = !changes.length && cosmetic.length > 0;
  return {
    cosmetic,
    cosmeticOnly,
    cost: Math.round(cost),
    weeks,
    closed,
    structural,
    placesBefore,
    placesAfter,
    seatedBefore: (cur.type || "seats") === "seats" ? placesBefore : 0,
    seatedAfter: seatsLike ? placesAfter : 0,
    coverBefore: Math.round(roofPlaces(key, cur) * getRoof(cur.roof).cover),
    coverAfter: Math.round(roofPlaces(key, draft) * getRoof(draft.roof).cover),
    changes: [...changes, ...cosmetic],
    errors,
    draft,
  };
}

/** Sponsor board spaces on the touchlines (2 come with any ground). */
export function boardSpaces(stadium) {
  let printed = 2;
  let led = 0;
  STAND_KEYS.forEach((k) => {
    const ex = stadium?.stands?.[k]?.extras || {};
    if (ex.ledBoards) led += STAND_EXTRAS.ledBoards.spaces;
    else if (ex.boards) printed += STAND_EXTRAS.boards.spaces;
  });
  return { printed, led, total: Math.min(14, printed + led) };
}

export const cornerCost = (stadium, ck) => Math.round(2_500_000 + cornerSeats(stadium, ck) * SEAT_COST * 1.1);

// ─────────────────────────────────────────────────────────────────────────────
// Floodlights: corner pylons + roof floodlights
// ─────────────────────────────────────────────────────────────────────────────

/** Roof floodlights shine as brightly as the best pylons (Elite LED). */
export const ROOF_LIGHT_LUX = 3500;
export const CORNER_LABELS = { nw: "north-west", ne: "north-east", se: "south-east", sw: "south-west" };
/** Which corners hold a pylon for a floodlight level: 4 from Enhanced up, else 2 (diagonal). */
export const pylonCorners = (lux) => (lux >= 1600 ? ["nw", "ne", "se", "sw"] : ["nw", "se"]);

/** The pylons a stadium's floodlights come with, and which are gone because a corner stand was built there. */
export function floodlightPylons(stadium) {
  const all = pylonCorners(getFloodlightOption(stadium?.floodlights).lux);
  const built = (ck) => !!stadium?.corners?.[ck];
  return { all, standing: all.filter((ck) => !built(ck)), removed: all.filter(built) };
}

/** Stands whose roof floodlights actually shine (they need a roof to hang from). */
export function roofLitStands(stadium) {
  return STAND_KEYS.filter((k) => {
    const raw = stadium?.stands?.[k];
    if (!raw?.extras?.roofLights) return false;
    const st = normalizeStand(raw);
    return st.type !== "rail" && getRoof(st.roof).cover > 0;
  });
}

/**
 * Lighting level for grading. Pylons give the bought level, shared between
 * the pylons that still stand (a corner stand takes its corner's pylon down);
 * each lit roof adds a quarter of Elite LED. Capped at the best on offer.
 */
export function floodlightLux(stadium) {
  const optionLux = getFloodlightOption(stadium?.floodlights).lux;
  const pylons = floodlightPylons(stadium);
  const roofLit = roofLitStands(stadium);
  const pylonLux = pylons.all.length ? (optionLux * pylons.standing.length) / pylons.all.length : 0;
  const roofLux = (ROOF_LIGHT_LUX * roofLit.length) / STAND_KEYS.length;
  const lux = Math.round(Math.min(Math.max(ROOF_LIGHT_LUX, optionLux), pylonLux + roofLux));
  return { lux, optionLux, pylonLux: Math.round(pylonLux), roofLux: Math.round(roofLux), pylons, roofLit };
}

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
    const ty = stadium.stands[k]?.type || "seats";
    if (ty === "terrace") (mood.ultras += 2.5), (mood.core += 1);
    if (ty === "rail") (mood.families -= 1), (mood.corporate -= 1.5);
    if (stadium.stands[k]?.roof !== "none" && getRoofStyle(stadium.stands[k]?.roofStyle).pillars) (mood.families -= 0.4), (mood.corporate -= 0.4);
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
    // Corner pylons still standing (a corner stand takes its pylon down)
    pylons: floodlightPylons(stadium).standing,
    pitchQuality: Math.min(4, getPitchOption(stadium?.pitch).quality + (groundsman >= 4 ? 1 : 0)),
    boardColors: boards.length ? boards : null,
    stands: Object.fromEntries(STAND_KEYS.map((k) => {
      const st = normalizeStand(stadium?.stands?.[k]);
      return [k, { tiers: st.tiers || 1, rows: totalRows(st), type: st.type, roof: st.roof, roofStyle: st.roofStyle, roofColor: st.roofColor, seatColor: st.seatColor || stadium?.seatColor, seatColor2: st.seatColor2, pattern: st.pattern, wall: getWall(st.wall).color }];
    })),
  };
}
