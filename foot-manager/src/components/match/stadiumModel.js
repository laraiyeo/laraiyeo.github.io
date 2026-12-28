/**
 * stadiumModel.js — the ground drawn around the pitch in the live match view.
 *
 * Two halves, both pure (no React) so they can be memoised once per match and
 * checked in Node:
 *   1. a MODEL: four stands (type, tiers/rows, roof, colours, how full) plus
 *      corners, lights and skyline. The user's home ground comes from what they
 *      built (getMatchLook + state.stadium); every other club gets a
 *      deterministic ground generated from its id, capacity, reputation and
 *      colours, so no two grounds look alike but each always looks the same.
 *   2. a SCENE: the model projected through the match camera into a flat list
 *      of SVG draw ops (polygons, lines, dashed crowd rows).
 */
import { normalizeStand, ROOF_COLORS, pylonCorners } from "../../utils/groundBuilder";
import { getSeatTier } from "../../utils/clubSystems";
import { PITCH_L, PITCH_W } from "../../engine/choreographer";

const SIDES = ["north", "east", "south", "west"];
const CORNERS = { nw: ["north", "west"], ne: ["north", "east"], se: ["south", "east"], sw: ["south", "west"] };
const PER_ROW = { north: 260, south: 260, east: 180, west: 180 };
const WALL = { brick: "#8A4B38", concrete: "#9AA0A8", steel: "#5B6B80", glass: "#7FB8E0" };
const ROOF_LAMP = "#E9F4FF"; // Elite LED white
/** Where each corner's floodlight pylon stands, `back` metres behind the stands. */
const pylonSpot = (ck, back) => [ck[1] === "w" ? -F - back : PITCH_L + F + back, ck[0] === "n" ? -F - back : PITCH_W + F + back];

// ── Small helpers ────────────────────────────────────────────────────────────
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function hashStr(s) {
  let h = 2166136261;
  const str = String(s ?? "");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function makeRand(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (R, arr) => arr[Math.floor(R() * arr.length) % arr.length];
const validHex = (c) => (typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null);
function rgb(hex) {
  const h = validHex(hex) || "#808080";
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
const toHex = (r, g, b) => `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`;
export function mix(a, b, t) {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}
/** f < 0 darkens, f > 0 lightens. */
const shade = (hex, f) => (f < 0 ? mix(hex, "#000000", -f) : mix(hex, "#FFFFFF", f));
const lum = (hex) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

/** Rough capacity for a club we know nothing about but its standing. */
export function estimateCapacity(team) {
  const rep = clamp(team?.reputation ?? 60, 20, 99);
  const jitter = makeRand(hashStr(`cap|${team?.id ?? team?.name}`))();
  const base = 3500 + Math.pow(rep / 100, 3.2) * 80000;
  return Math.round((base * (0.85 + jitter * 0.3)) / 100) * 100;
}

/** A neutral tournament venue (a host city's big ground): 40,000–80,000, the same every visit. */
export function venueCapacity(venue) {
  const r = makeRand(hashStr(`venue|${venue || ""}`))();
  return Math.round((40000 + r * 40000) / 500) * 500;
}

/** Who sits in a corner: the home side, or on a split (neutral) ground the away side at its end. */
export const cornerCrowd = (stands, ck) => (stands?.east?.split && ck[1] === "e" ? { away: [0, 1], awayFill: stands.east.awayFill, split: true } : { away: null });

// ── Models ───────────────────────────────────────────────────────────────────
function splitRows(total, tiers) {
  if (tiers <= 1) return [Math.round(total)];
  const share = tiers === 2 ? [0.58, 0.42] : [0.45, 0.31, 0.24];
  return share.map((s) => Math.max(4, Math.round(total * s)));
}

/**
 * A ground for a club the user doesn't own. Deterministic per club.
 * @param team  { id, name, reputation, teamColor, teamAwayColor }
 * @param opts  { capacity, fill (0..1), awayFill (0..1), split: neutral ground, the east half of it is the away side's }
 */
export function generatedGroundModel(team, { capacity, fill = 0.8, awayFill = 0.6, split = false } = {}) {
  const R = makeRand(hashStr(`ground|${team?.id}|${team?.name}`));
  const rep = team?.reputation ?? 60;
  const cap = Math.max(1500, capacity || estimateCapacity(team));
  const club = validHex(team?.teamColor) || "#3A4660";
  let club2 = validHex(team?.teamAwayColor) || "#FFFFFF";
  if (Math.abs(lum(club2) - lum(club)) < 0.12) club2 = lum(club) > 0.5 ? "#1E2533" : "#FFFFFF";
  // 0 non-league · 1 old-school · 2 nineties rebuild · 3 modern · 4 super-stadium
  let era = cap >= 52000 ? 4 : cap >= 33000 ? 3 : cap >= 20000 ? 2 : cap >= 9000 ? 1 : 0;
  if (rep >= 85 && era < 3) era = 3;
  if (R() < 0.3) era = clamp(era + (R() < 0.5 ? -1 : 1), 0, 4); // some grounds are older / newer than the club
  if (cap < 6000) era = 0;

  const weights = { north: 1.15 + R() * 0.35, south: 0.85 + R() * 0.35, east: 0.55 + R() * 0.4, west: 0.55 + R() * 0.4 };
  const kop = era >= 1 && era <= 2 && R() < 0.6 ? pick(R, ["east", "west"]) : null;
  const wsum = Object.values(weights).reduce((a, b) => a + b, 0);
  const tone0 = era >= 4 ? pick(R, ["#FFFFFF", "#D9DEE7", "#D9DEE7"]) : R() < 0.3 ? shade(club, -0.1) : pick(R, ROOF_COLORS);
  // Bright roofs only in the club's own colour
  const roofTone = ["#B23A3A", "#1F4E8C", "#2E6B45", "#E7C35A", "#6B3FA0"].includes(tone0) ? (lum(club) > 0.75 ? "#8E99AB" : era >= 2 ? "#59636F" : shade(club, -0.1)) : tone0;
  const fascia = R() < 0.5 ? club : pick(R, ["#1E2533", "#3B4456", "#D9DEE7"]);
  const pattern = era >= 2 ? pick(R, ["solid", "solid", "stripes", "halves", "crest", "gradient", "checker", "hoops"]) : "solid";
  const style = era === 4 ? pick(R, ["shell", "cantilever", "shell"]) : era === 3 ? pick(R, ["cantilever", "pylons", "cantilever", "goalpost"]) : era === 2 ? pick(R, ["goalpost", "truss", "cantilever"]) : "columns";
  const wall = era >= 3 ? pick(R, ["glass", "steel", "concrete"]) : era === 2 ? pick(R, ["steel", "concrete"]) : "brick";

  // How it looks in 3D: one idea for the whole ground, on its own dice so the
  // rest of the ground stays what it was
  const Q = makeRand(hashStr(`look|${team?.id}|${team?.name}`));
  const idea =
    era === 4 ? pick(Q, ["cushions", "lattice", "scales", "glass", "fins", "bowl"])
    : era === 3 ? pick(Q, ["glass", "fins", "sails", "arches", "scales", "plain", "stone"])
    : era === 2 ? pick(Q, ["plain", "arches", "stone", "plain", "towers"])
    : era === 1 ? pick(Q, ["gables", "stone", "plain", "gables"]) : "plain";
  const LOOKS = {
    cushions: { backShape: "curved", outerSkin: "cushions", outerColor: Q() < 0.5 ? club : "#F3F5F7", covering: "cushions", access: "inside" },
    lattice: { backShape: "curved", outerSkin: "lattice", outerColor: "#D9DEE7", covering: Q() < 0.5 ? "lattice" : "fabric", access: "ramps" },
    scales: { backShape: Q() < 0.5 ? "curved" : "leaning", outerSkin: "pearl", outerColor: Q() < 0.4 ? club : "#E9ECEF", covering: "panels" },
    glass: { wallType: "glass", backShape: Q() < 0.5 ? "leaning" : "straight", covering: "clearfront", lightStrip: true, access: "stairs" },
    fins: { wallType: "fins", covering: Q() < 0.5 ? "clearfront" : "bands", lightStrip: true },
    bowl: { backShape: "leaning", access: "ramps", covering: "bands" },
    sails: { roofStyle: "canopy", covering: "fabric", roofColor: "#F6F4EE", access: "steps", flags: true },
    arches: { roofStyle: "girders", roofShape: "arched", covering: Q() < 0.5 ? "clearfront" : "sheet", access: "stairs" },
    stone: { wallType: "stone", outerSkin: Q() < 0.45 ? "colonnade" : "none", access: "steps" },
    towers: { access: Q() < 0.5 ? "ramps" : "stairs", backShape: Q() < 0.4 ? "stepped" : "straight" },
    gables: { roofStyle: "pitched", access: "steps", roofColor: pick(Q, ["#5B4238", "#6E4A3B", "#474C52"]) },
    plain: {},
  };
  const look3 = LOOKS[idea];

  const stands = {};
  SIDES.forEach((k) => {
    const places = (cap * weights[k]) / wsum;
    let type = "seats";
    if (era === 0) type = k === "north" ? "seats" : R() < 0.55 ? "rail" : "terrace";
    else if (era === 1 && k !== "north") type = k === kop ? "terrace" : R() < 0.35 ? "terrace" : "seats";
    else if (era === 2 && k === kop) type = "terrace";
    const density = type === "terrace" ? 1.45 : type === "rail" ? 1.1 : 1;
    let rows = places / (PER_ROW[k] * density);
    if (type === "rail") rows = clamp(Math.round(rows), 1, 4);
    rows = clamp(Math.round(rows), type === "rail" ? 1 : 4, 72);
    const maxTiers = type === "seats" ? (era >= 3 ? 3 : era >= 2 ? 2 : 1) : type === "terrace" ? 1 : 1;
    let tiers = rows > 50 ? 3 : rows > 26 ? 2 : 1;
    tiers = Math.min(tiers, maxTiers);
    if (type === "terrace") rows = Math.min(rows, 24 + (k === kop ? 10 : 0));
    if (type === "seats" && tiers === 1) rows = Math.min(rows, 30);
    const roof =
      type === "rail" ? "none"
      : era >= 3 ? "full"
      : era === 2 ? (R() < 0.8 ? "full" : "partial")
      : era === 1 ? (k === "north" || k === kop ? "full" : R() < 0.5 ? "partial" : "none")
      : k === "north" ? "partial" : "none";
    const seatBase = era >= 2 || k === "north" ? club : pick(R, [club, "#3A4660", "#8E99AB", club]);
    stands[k] = {
      type,
      tiers: splitRows(rows, tiers),
      roof,
      roofStyle: k === kop ? "barrel" : era <= 1 ? (R() < 0.75 ? "columns" : "truss") : style,
      roofColor: k === kop ? pick(R, ["#8E99AB", club, "#59636F"]) : roofTone,
      fasciaColor: fascia,
      seatColor: seatBase,
      seatColor2: club2,
      pattern: k === "north" || era >= 3 ? pattern : "solid",
      wall: WALL[k === "north" ? wall : era >= 3 ? wall : pick(R, ["brick", "concrete", wall])],
      fill: clamp(fill * (0.9 + R() * 0.15) * (k === "north" ? 1 : 0.97), 0.05, 1),
      boxes: type === "seats" && tiers > 1 && (k === "north" || (era >= 4 && k === "south")),
      banners: type !== "seats" || (era <= 2 && R() < 0.4) ? Math.floor(2 + R() * 4) : 0,
      ...(type === "rail" ? null : { ...look3, ...(k === kop ? { roofStyle: "barrel" } : null), backName: k === "north", backCrest: era >= 2 && k === "south", ribbon: era >= 3 && tiers > 1, litRoof: era >= 3, entrance: k !== "north" ? "none" : era >= 3 ? "atrium" : era >= 1 ? "hall" : "none" }),
      bigScreen: era >= 3 && (k === "east" || k === "west") && R() < 0.6,
      scoreboard: era === 1 || era === 2 ? k === "south" && R() < 0.5 : false,
    };
  });
  // Away fans get a block of one end
  const awayEnd = kop === "east" ? "west" : kop === "west" ? "east" : pick(R, ["east", "west"]);
  if (split) for (const k of ["north", "south", "east"]) stands[k] = { ...stands[k], away: k === "east" ? [0, 1] : [0.5, 1], awayFill, split: true };
  else stands[awayEnd] = { ...stands[awayEnd], away: [0.55, 0.95], awayFill };

  const cornerOn = era >= 4 ? 1 : era === 3 ? 0.65 : era === 2 ? 0.2 : 0;
  const corners = {};
  Object.keys(CORNERS).forEach((ck) => {
    corners[ck] = R() < cornerOn;
  });
  return {
    key: `gen|${team?.id}|${cap}|${Math.round(fill * 20)}|${club}|${club2}${split ? "|split" : ""}`,
    stands,
    corners,
    floodlights: era >= 1 ? 4 : 2,
    roofLights: era >= 3 && R() < 0.75,
    skyline: era <= 0 ? "trees" : era <= 2 ? pick(R, ["town", "trees", "town"]) : "city",
    seed: hashStr(team?.id ?? team?.name),
  };
}

/**
 * The ground the user built. `look` is getMatchLook(state.stadium, …); the raw
 * stadium supplies rows per tier, extras and corners.
 */
export function userGroundModel(look, stadium, { fill = 0.85, awayFill = 0.6, homeColor } = {}) {
  const stands = {};
  let awayEnd = null;
  SIDES.forEach((k) => {
    const raw = stadium?.stands?.[k];
    const ls = look?.stands?.[k] || {};
    if (!raw && !look?.stands?.[k]) return;
    const st = normalizeStand(raw || {});
    const tiers = clamp(st.tiers || ls.tiers || 1, 1, 3);
    let rows = (st.rows || []).slice(0, tiers).map((r) => Math.max(1, r || 0));
    if (rows.length < tiers) rows = splitRows(ls.rows || 10, tiers);
    const closed = clamp(st.works?.closed || 0, 0, 1);
    if (st.extras?.awayEnd) awayEnd = k;
    stands[k] = {
      type: ls.type || st.type || "seats",
      tiers: rows,
      roof: (ls.type || st.type) === "rail" ? "none" : ls.roof || st.roof || "none",
      roofStyle: ls.roofStyle || st.roofStyle || "columns",
      roofColor: validHex(ls.roofColor || st.roofColor) || "#D9DEE7",
      fasciaColor: validHex(st.fasciaColor) || "#1E2533",
      seatColor: validHex(ls.seatColor || st.seatColor || look?.seatColor) || homeColor || "#3A4660",
      seatColor2: validHex(ls.seatColor2 || st.seatColor2) || "#FFFFFF",
      pattern: ls.pattern || st.pattern || "solid",
      wall: validHex(ls.wall) || WALL[st.wall] || WALL.brick,
      fill: clamp(fill * (1 - closed), 0, 1),
      closed,
      own: true, // the user's ground: only what was built is drawn
      comfort: getSeatTier(stadium?.seatTier).comfort,
      boxes: !!st.extras?.execBoxes,
      banners: st.extras?.banners ? 5 : 0,
      bigScreen: !!st.extras?.bigScreen,
      scoreboard: !!st.extras?.scoreboard,
      roofLights: !!st.extras?.roofLights,
      safeStanding: !!st.extras?.safeStanding && (st.type || "seats") === "seats",
      family: !!st.extras?.familySection,
      gantry: !!st.extras?.tvGantry,
      press: !!st.extras?.pressBox,
      awayEnd: !!st.extras?.awayEnd,
      tunnel: stadium?.tunnelSet ? !!st.extras?.tunnel : k === "south",
      // Only the 3D view shows these (world3d/spec.js)
      covering: st.covering, roofShape: st.roofShape, wallType: st.wall, wallColor: validHex(st.wallColor), wallBase: st.wallBase || null, backShape: st.backShape, outerSkin: st.outerSkin, outerColor: validHex(st.outerColor),
      entrance: st.entrance || "none", access: st.access, curve: st.curve || 0, length: st.length || 1,
      backName: !!st.extras?.backName, backCrest: !!st.extras?.backCrest, flags: !!st.extras?.flags, lightStrip: !!st.extras?.lightStrip, ribbon: !!st.extras?.ribbon, litRoof: !!st.extras?.litRoof, sign: !!st.extras?.nameSign,
    };
  });
  const away = awayEnd || (stands.east ? "east" : stands.west ? "west" : null);
  if (away) stands[away] = { ...stands[away], away: [0.55, 0.95], awayFill };
  const capacity = SIDES.reduce((s, k) => s + (stadium?.stands?.[k]?.seats || 0), 0);
  // Pylons the user's floodlights came with, less any a corner stand replaced.
  // Roof floodlights are drawn per stand (stands[k].roofLights) and don't hide the pylons.
  const floodlights = look?.floodlights || 2;
  const pylons = Array.isArray(look?.pylons) ? look.pylons : pylonCorners(floodlights > 2 ? 1600 : 800).filter((ck) => !stadium?.corners?.[ck]);
  return {
    key: `user|${JSON.stringify(stands)}|${JSON.stringify(stadium?.corners || {})}|${floodlights}|${pylons.join(",")}`,
    stands,
    corners: { ...(stadium?.corners || {}) },
    floodlights,
    pylons,
    roofLights: false,
    skyline: capacity >= 30000 ? "city" : capacity >= 9000 ? "town" : "trees",
    seed: hashStr(stadium?.name || "home"),
  };
}

/** Old-style look objects ({ standHeight, tiers, roof, seatColor }) → a model. */
export function legacyLookModel(look = {}) {
  const rows = Math.round(6 + (look.standHeight || 3) * 4);
  const tiers = clamp(look.tiers || 1, 1, 3);
  const st = (k, f) => ({
    type: "seats",
    tiers: splitRows(Math.round(rows * f), tiers),
    roof: look.roof ? "full" : "none",
    roofStyle: "cantilever",
    roofColor: "#8E99AB",
    fasciaColor: "#1E2533",
    seatColor: validHex(look.seatColor) || "#3A4660",
    seatColor2: "#FFFFFF",
    pattern: "solid",
    wall: WALL.concrete,
    fill: 0.8,
    // Ultimate Team's arena: one glowing bowl
    ...(look.arena ? { roofStyle: "shell", roofShape: "domed", covering: "panels", roofColor: "#EDEBF5", backShape: "curved", outerSkin: "cushions", outerColor: validHex(look.seatColor) || "#3A2A66", ribbon: true, litRoof: true, backName: false, entrance: k === "north" ? "atrium" : "none" } : null),
  });
  return {
    key: `legacy|${rows}|${tiers}|${look.roof}|${look.seatColor}|${look.arena ? 1 : 0}`,
    stands: { north: st("north", 1), south: st("south", look.arena ? 1 : 0.9), east: st("east", look.arena ? 1 : 0.7), west: { ...st("west", look.arena ? 1 : 0.7), away: [0.55, 0.95], awayFill: 0.6 } },
    corners: look.arena ? { nw: true, ne: true, se: true, sw: true } : {},
    floodlights: look.floodlights || 2,
    roofLights: false,
    skyline: "town",
    seed: 7,
  };
}

/**
 * Where the seat-pattern crest goes along a stand (u from uMin to uMax). The
 * press box sits at halfway (±0.06 of the stand), so with one the crest is
 * drawn on both sides of it, mirrored about the box; otherwise once, centred.
 * Shields are ±0.06 wide.
 */
export function crestCentres(press, uMin = 0, uMax = 1) {
  const m = (uMin + uMax) / 2;
  if (!press) return [m];
  const off = (uMax - uMin) * (0.06 + 0.03 + 0.06);
  return [m - off, m + off];
}

// ── Scene ────────────────────────────────────────────────────────────────────
const F = 3; // touchline → front of the stands (m)
const FAR_LIFT = 0.6; // how far the far roof's leading edge is raised (1 ≈ seen from below)
const END_LIFT = 0.5;

function profile(st, k) {
  const type = st.type || "seats";
  const rowD = type === "rail" ? 1.0 : type === "terrace" ? 0.62 : 0.8;
  const rowZ = type === "rail" ? 0.18 : type === "terrace" ? 0.33 : 0.46;
  let d = 0;
  let z = type === "rail" ? 0.25 : 1.1;
  const tiers = [];
  const rowsArr = (st.tiers || [8]).filter((r) => r > 0);
  rowsArr.forEach((rows, t) => {
    const depth = rows * rowD * k;
    const rise = rows * rowZ * k;
    tiers.push({ d0: d, z0: z, d1: d + depth, z1: z + rise, rows });
    if (t < rowsArr.length - 1) {
      d += depth * 0.72;
      z += rise + 2.6 * k;
    }
  });
  const last = tiers[tiers.length - 1] || { d1: 1, z1: 1 };
  return { tiers, dBack: last.d1, zTop: last.z1, type };
}
/** Height of the seating deck at distance d back from the front. */
function deckZ(pr, d) {
  let z = pr.tiers[0]?.z0 ?? 0;
  pr.tiers.forEach((t) => {
    if (d >= t.d0 && d <= t.d1) z = t.z0 + ((t.z1 - t.z0) * (d - t.d0)) / Math.max(0.01, t.d1 - t.d0);
  });
  return z;
}

function roofGeom(st, pr, k) {
  if (!st.roof || st.roof === "none" || pr.type === "rail") return null;
  const full = st.roof === "full";
  const dFront = full ? Math.min(pr.dBack * 0.12, 1.2) : pr.dBack * 0.5;
  const zBack = pr.zTop + 2.4 * k + 0.6;
  const band = (1.4 + (full ? 2.2 : 1.1)) * (st.roofStyle === "shell" ? 1.35 : 1) * Math.max(0.6, k);
  return { dFront, zBack, band, full };
}
// Shared with the stands camera (components/stands), so both views build the same stands
export { profile as standProfile, roofGeom as standRoof, deckZ as standDeckZ, F as STAND_GAP };

/** Surface mapping (u along the stand, d back from the front, z up) → world [x, y, z]. */
function surfFor(side, span) {
  const [a, b] = span;
  if (side === "north") return (u, d, z) => [a + (b - a) * u, -F - d, z];
  if (side === "south") return (u, d, z) => [a + (b - a) * u, PITCH_W + F + d, z];
  if (side === "west") return (u, d, z) => [-F - d, a + (b - a) * u, z];
  return (u, d, z) => [PITCH_L + F + d, a + (b - a) * u, z];
}
/** Which stand each corner arc starts (u = 0) and ends (u = 1) at. */
export const CORNER_ENDS = { nw: ["west", "north"], ne: ["north", "east"], se: ["east", "south"], sw: ["south", "west"] };
/**
 * Corner arc surface. `blend` = { d0, d1, z0, z1 } scales the corner's
 * depth and height from one end to the other, so a corner drawn with the
 * lower stand's profile swells to meet the bigger stand at its other end.
 */
function cornerSurf(ck, blend = null) {
  const cx = ck[1] === "w" ? -F : PITCH_L + F;
  const cy = ck[0] === "n" ? -F : PITCH_W + F;
  const [a0, a1] = { nw: [Math.PI, Math.PI * 1.5], ne: [Math.PI * 1.5, Math.PI * 2], se: [0, Math.PI * 0.5], sw: [Math.PI * 0.5, Math.PI] }[ck];
  return (u, d, z) => {
    const th = a0 + (a1 - a0) * u;
    const sd = blend ? blend.d0 + (blend.d1 - blend.d0) * u : 1;
    const sz = blend ? blend.z0 + (blend.z1 - blend.z0) * u : 1;
    return [cx + Math.cos(th) * d * sd, cy + Math.sin(th) * d * sd, z * sz];
  };
}
/** Scale factors taking `ref` (the profile a corner is drawn with) to each end stand's drawn profile. */
export function cornerBlend(ref, endA, endB) {
  if (!ref || !endA || !endB) return null;
  const s = (p, k) => Math.max(0.5, Math.min(2.5, p[k] / Math.max(0.01, ref[k])));
  return { d0: s(endA, "dBack"), d1: s(endB, "dBack"), z0: s(endA, "zTop"), z1: s(endB, "zTop") };
}

function dashFor(R, coverage, unit) {
  if (coverage >= 0.96) return null;
  if (coverage <= 0.02) return "0.1,9999";
  const out = [];
  for (let i = 0; i < 10; i++) {
    const dash = unit * (1 + Math.floor(R() * 3));
    const gap = Math.max(unit * 0.3, dash * (1 / coverage - 1) * (0.4 + R() * 1.2));
    out.push(dash.toFixed(1), gap.toFixed(1));
  }
  return out.join(",");
}

/**
 * Project a model into SVG draw ops.
 * Op = { t: "poly", pts, fill, stroke?, sw?, op? } | { t: "pl", pts, stroke, sw, dash?, off?, op? }
 *    | { t: "line", x1, y1, x2, y2, stroke, sw, op? } | { t: "rect", x, y, w, h, fill, op? }
 *    | { t: "circle", cx, cy, r, fill }  (fill may be "url(#glow)")
 * @returns {{ back: Op[], front: Op[], lights, horizon: number, k: number }}
 *   back  = everything behind the pitch (far stand, ends, far corners, masts)
 *   front = the near stand and near corners, drawn over the pitch's edge
 */
export function buildStadiumScene(P, model, { cw, ch, homeColor = "#00B36E", awayColor = "#E63946" } = {}) {
  const R = makeRand((model?.seed || 1) * 7 + 13);
  const stands = model?.stands || {};
  const corners = model?.corners || {};
  const back = [];
  const front = [];
  const behind = []; // masts and pylons: behind every stand
  const roofGlows = []; // roof floodlight glows, over the pitch's edge like the near masts'
  const poly = (out, pts, fill, extra = {}) =>
    out.push({ t: "poly", pts: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "), fill, ...extra });
  const line = (out, pts, stroke, sw, extra = {}) =>
    out.push({ t: "pl", pts: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "), stroke, sw, ...extra });
  const proj = (w) => P(w[0], w[1], w[2]);

  // Squeeze the stands vertically if the far one would tower out of frame
  let k = 1;
  const farTop = (kk) => {
    const st = stands.north;
    if (!st) return ch;
    const pr = profile(st, kk);
    const rg = roofGeom(st, pr, kk);
    const z = rg ? rg.zBack + rg.band + (pr.dBack - rg.dFront) * FAR_LIFT : pr.zTop + 1.6;
    const d = pr.dBack;
    return Math.min(P(PITCH_L / 2, -F - d, z).y, P(PITCH_L / 2, -F - (rg ? rg.dFront : d), z).y);
  };
  while (k > 0.42 && farTop(k) < ch * 0.035) k -= 0.04;

  const span = (side) => {
    if (side === "north") return [corners.nw ? -F : -1.5, corners.ne ? PITCH_L + F : PITCH_L + 1.5];
    if (side === "south") return [corners.sw ? -F : -1.5, corners.se ? PITCH_L + F : PITCH_L + 1.5];
    if (side === "west") return [corners.nw ? -F : -1.5, corners.sw ? PITCH_W + F : PITCH_W + 1.5];
    return [corners.ne ? -F : -1.5, corners.se ? PITCH_W + F : PITCH_W + 1.5];
  };

  const profiles = {};
  SIDES.forEach((s) => {
    if (stands[s]) profiles[s] = profile(stands[s], k);
  });
  const maxBack = Math.max(4, ...Object.values(profiles).map((p) => p.dBack));
  const maxTop = Math.max(2, ...Object.values(profiles).map((p) => p.zTop));

  // Ground under and around the stands, out to the horizon
  const ground = [];
  const g = maxBack + 30;
  poly(ground, [P(-F - g, -F - g), P(PITCH_L + F + g, -F - g), P(PITCH_L + F + g, PITCH_W + F + g), P(-F - g, PITCH_W + F + g)], "#0A101B");

  /** Draw one stand (or corner) into `out`. */
  const drawStand = (out, st, pr, surf, opts) => {
    const { K = 1, vrMax = 12, uMin = 0, uMax = 1, liftF = FAR_LIFT, face = null, isCorner = false } = opts;
    const sample = (d, z, u0 = uMin, u1 = uMax, n = K) => {
      const pts = [];
      for (let i = 0; i <= n; i++) pts.push(proj(surf(u0 + ((u1 - u0) * i) / n, d, z)));
      return pts;
    };
    const quad = (u0, u1, d0, z0, d1, z1) => {
      const n = Math.max(1, Math.round((K * (u1 - u0)) / (uMax - uMin)));
      return [...sample(d0, z0, u0, u1, n), ...sample(d1, z1, u0, u1, n).reverse()];
    };
    const seat = st.seatColor || "#3A4660";
    const seat2 = st.seatColor2 || "#FFFFFF";
    const deckBase = pr.type === "terrace" ? "#6E737C" : pr.type === "rail" ? "#4C525B" : seat;

    // Front wall of the lowest tier
    const t0 = pr.tiers[0];
    poly(out, quad(uMin, uMax, 0, 0, 0, t0.z0), "#141C2B");
    // Back wall (above the top row) — what you see of the stand's shell
    poly(out, quad(uMin, uMax, pr.dBack, pr.zTop, pr.dBack, pr.zTop + 1.6 * k + 0.4), shade(st.wall || WALL.brick, -0.25));

    pr.tiers.forEach((t, ti) => {
      // Fascia / boxes between tiers
      if (ti > 0) {
        const zLow = deckZ({ tiers: pr.tiers.slice(0, ti) }, t.d0);
        const fz0 = Math.min(zLow, t.z0 - 0.5);
        poly(out, quad(uMin, uMax, t.d0, fz0, t.d0, t.z0), st.boxes && ti === 1 ? "#1B2C44" : st.fasciaColor || "#1E2533");
        if (st.boxes && ti === 1) {
          line(out, sample(t.d0, (fz0 + t.z0) / 2), "#FFE3A0", Math.max(1, Math.abs(proj(surf(0.5, t.d0, fz0)).y - proj(surf(0.5, t.d0, t.z0)).y) * 0.45), { dash: "3,2", op: 0.8 });
        }
      }
      // Deck in seat colours (pattern shows wherever the crowd is thin)
      poly(out, quad(uMin, uMax, t.d0, t.z0, t.d1, t.z1), deckBase);
      const pat = pr.type === "seats" ? st.pattern || "solid" : "solid";
      const vr = Math.max(1, Math.min(t.rows, pr.type === "rail" ? t.rows : vrMax));
      const band = (v0, v1, u0, u1, c) =>
        poly(out, quad(u0, u1, t.d0 + (t.d1 - t.d0) * v0, t.z0 + (t.z1 - t.z0) * v0, t.d0 + (t.d1 - t.d0) * v1, t.z0 + (t.z1 - t.z0) * v1), c);
      const us = (n) => Array.from({ length: n }, (_, i) => [uMin + ((uMax - uMin) * i) / n, uMin + ((uMax - uMin) * (i + 1)) / n]);
      if (pat === "stripes") us(isCorner ? 4 : 10).forEach(([a, b], i) => i % 2 && band(0, 1, a, b, seat2));
      else if (pat === "halves") band(0, 1, (uMin + uMax) / 2, uMax, seat2);
      else if (pat === "checker") us(isCorner ? 3 : 8).forEach(([a, b], i) => [0, 1, 2].forEach((j) => (i + j) % 2 && band(j / 3, (j + 1) / 3, a, b, seat2)));
      else if (pat === "hoops") for (let r = 1; r < vr; r += 2) band(r / vr, (r + 1) / vr, uMin, uMax, seat2);
      else if (pat === "gradient") for (let r = 0; r < vr; r++) band(r / vr, (r + 1) / vr, uMin, uMax, mix(seat, seat2, r / Math.max(1, vr - 1)));
      if (ti === 0 && st.family && !isCorner) band(0, 1, uMin, uMin + (uMax - uMin) * 0.22, "#F4C430");
      if (pat === "crest" && !isCorner) {
        // A shield in the seats: the club's colours in a badge outline, top at the back rows.
        // A press box at halfway gets one either side of it, mirrored (crestCentres).
        const shield = [[-1, 0], [1, 0], [1, 0.55], [0.7, 0.84], [0, 1], [-0.7, 0.84], [-1, 0.55]];
        crestCentres(!!st.press, uMin, uMax).forEach((m) => {
          const at = (x, y, sx) => {
            const v = 0.9 - y * 0.8;
            return proj(surf(m + x * sx, t.d0 + (t.d1 - t.d0) * v, t.z0 + (t.z1 - t.z0) * v));
          };
          poly(out, shield.map(([x, y]) => at(x, y, 0.06)), seat2, { stroke: shade(seat2, -0.4), sw: 0.6 });
          poly(out, shield.map(([x, y]) => at(x * 0.72, 0.12 + y * 0.76, 0.06)), homeColor);
          poly(out, [[-0.72, 0.35], [0.72, 0.35], [0.72, 0.5], [-0.72, 0.5]].map(([x, y]) => at(x, y, 0.06)), seat2, { op: 0.9 });
        });
      }

      // Crowd: one dashed stroke per visual row per colour layer
      const fill = clamp(st.fill ?? 0.8, 0, 1);
      for (let r = 0; r < vr; r++) {
        const v = (r + 0.5) / vr;
        const d = t.d0 + (t.d1 - t.d0) * v;
        const z = t.z0 + (t.z1 - t.z0) * v + 0.45 * k;
        const mid = proj(surf((uMin + uMax) / 2, d, z));
        const a = proj(surf((uMin + uMax) / 2, d - ((t.d1 - t.d0) / vr) * 0.5, z - ((t.z1 - t.z0) / vr) * 0.5));
        const b = proj(surf((uMin + uMax) / 2, d + ((t.d1 - t.d0) / vr) * 0.5, z + ((t.z1 - t.z0) / vr) * 0.5));
        const sw = clamp(Math.hypot(a.x - b.x, a.y - b.y) * 0.82, 0.7, 9);
        const unit = Math.max(0.9, P.ppm * mid.s * 0.5);
        const sections = [];
        const aw = st.away && (st.split || ti === 0 || pr.tiers.length === 1) ? st.away : null;
        if (aw) {
          const A = uMin + (uMax - uMin) * aw[0];
          const B = uMin + (uMax - uMin) * aw[1];
          sections.push([uMin, A, false], [A, B, true], [B, uMax, false]);
        } else sections.push([uMin, uMax, false]);
        sections.forEach(([u0, u1, isAway]) => {
          if (u1 - u0 < 0.01) return;
          const n = Math.max(1, Math.round((K * (u1 - u0)) / (uMax - uMin)));
          const pts = sample(d, z, u0, u1, n);
          if (isAway) {
            const cov = clamp(st.awayFill ?? 0.5, 0, 1);
            line(out, pts, awayColor, sw, { dash: dashFor(R, cov * 0.8, unit), off: (R() * 20).toFixed(1) });
            line(out, pts, "#E8E8E8", sw, { dash: dashFor(R, cov * 0.25, unit), off: (R() * 20).toFixed(1), op: 0.85 });
            return;
          }
          const layerB = pick(R, ["#E8E8E8", "#1B2230", mix(homeColor, "#FFFFFF", 0.45), "#2B3446"]);
          line(out, pts, homeColor, sw, { dash: dashFor(R, fill * 0.62, unit), off: (R() * 20).toFixed(1) });
          line(out, pts, layerB, sw, { dash: dashFor(R, fill * 0.42, unit), off: (R() * 20).toFixed(1), op: 0.9 });
        });
        // Crush barriers on terraces
        if (pr.type === "terrace" && r % 3 === 2) line(out, sample(d + (t.d1 - t.d0) / vr / 2, z - 0.1, uMin, uMax, K), "#AEB4BD", 0.6, { op: 0.6 });
      }
      if (pr.type === "rail") line(out, sample(0.15, 1.1, uMin, uMax, K), "#C9D2E3", 1, { op: 0.9 });
      // Safe standing: a steel rail in front of every row of the lower tier
      if (ti === 0 && st.safeStanding && !isCorner) {
        for (let r = 0; r < vr; r++) {
          const v = (r + 0.2) / vr;
          line(out, sample(t.d0 + (t.d1 - t.d0) * v, t.z0 + (t.z1 - t.z0) * v + 0.55 * k, uMin, uMax, K), "#DCE3EC", 0.7, { op: 0.85 });
        }
      }
      // Press box: glass box of desks in the front rows at halfway
      if (ti === 0 && st.press && !isCorner) {
        const c = (uMin + uMax) / 2;
        const dA = t.d0 + (t.d1 - t.d0) * 0.05, zA = t.z0 + (t.z1 - t.z0) * 0.05;
        const zB = t.z0 + (t.z1 - t.z0) * 0.4 + 1.2 * k;
        poly(out, quad(c - 0.06, c + 0.06, dA, zA, dA, zB), "#2B3240");
        poly(out, quad(c - 0.055, c + 0.055, dA, zA + 0.35 * k, dA, zB - 0.25 * k), "#BFE0FF", { op: 0.9 });
        line(out, sample(dA, zA + 0.5 * k, c - 0.055, c + 0.055, 1), "#6B4A2B", 1.2);
      }
      // Banners on the front wall
      for (let bI = 0; bI < (ti === 0 ? st.banners || 0 : 0); bI++) {
        const u = uMin + (uMax - uMin) * (0.08 + R() * 0.84);
        const w = (uMax - uMin) * (0.03 + R() * 0.04);
        poly(out, quad(u, u + w, 0, 0.1, 0, t0.z0 + 0.2), pick(R, [homeColor, seat2, "#FFFFFF", homeColor]));
      }
    });

    // Roof
    const rg = roofGeom(st, pr, k);
    if (rg) {
      // Covered seats sit in shade
      pr.tiers.forEach((t) => {
        const d0 = Math.max(t.d0, rg.dFront);
        if (d0 >= t.d1) return;
        poly(out, quad(uMin, uMax, d0, deckZ({ tiers: [t] }, d0) + 0.5, t.d1, t.z1 + 0.5), "#000000", { op: rg.full ? 0.2 : 0.26 });
      });
      const style = st.roofStyle || "columns";
      const lift = (u) => {
        const c = (u - uMin) / Math.max(0.001, uMax - uMin);
        let l = (pr.dBack - rg.dFront) * liftF + rg.band;
        if (style === "barrel" && !isCorner) l += 2.6 * k * Math.sin(Math.PI * c);
        if (style === "shell" && !isCorner) l += rg.band * 0.7 * Math.sin(Math.PI * c) - rg.band * 0.35;
        return l;
      };
      const n = Math.max(K, style === "barrel" || style === "shell" ? 12 : 1);
      const backEdge = [];
      const frontEdge = [];
      for (let i = 0; i <= n; i++) {
        const u = uMin + ((uMax - uMin) * i) / n;
        backEdge.push(proj(surf(u, pr.dBack + 0.4, rg.zBack)));
        frontEdge.push(proj(surf(u, rg.dFront, rg.zBack + lift(u))));
      }
      const roofC = st.roofColor || "#8E99AB";
      if (style === "pylons" && !isCorner) {
        [0.25, 0.75].forEach((u) => {
          const base = proj(surf(u, pr.dBack + 3, 0));
          const top = proj(surf(u, pr.dBack + 3, rg.zBack + lift(u) + 14 * k));
          behind.push({ t: "line", x1: base.x, y1: base.y, x2: top.x, y2: top.y, stroke: "#B8C2D3", sw: 2.2 });
          [-0.18, -0.08, 0.08, 0.18].forEach((du) => {
            const e = proj(surf(clamp(u + du, uMin, uMax), rg.dFront, rg.zBack + lift(u + du)));
            out.push({ t: "line", x1: top.x, y1: top.y, x2: e.x, y2: e.y, stroke: "#B8C2D3", sw: 0.7, op: 0.8 });
          });
        });
      }
      poly(out, [...backEdge, ...frontEdge.slice().reverse()], shade(roofC, -0.32), { stroke: shade(roofC, -0.5), sw: 0.6 });
      // Underside ribs give the roof some depth
      if (!isCorner) {
        const ribs = style === "truss" ? 18 : 7;
        for (let i = 1; i < ribs; i++) {
          const u = uMin + ((uMax - uMin) * i) / ribs;
          const a = proj(surf(u, pr.dBack + 0.4, rg.zBack));
          const b = proj(surf(u, rg.dFront, rg.zBack + lift(u)));
          if (style === "truss") {
            const u2 = uMin + ((uMax - uMin) * (i + (i % 2 ? 1 : -1))) / ribs;
            const c2 = proj(surf(u2, rg.dFront, rg.zBack + lift(u2)));
            out.push({ t: "line", x1: a.x, y1: a.y, x2: c2.x, y2: c2.y, stroke: shade(roofC, -0.6), sw: 0.6, op: 0.8 });
          } else out.push({ t: "line", x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: shade(roofC, -0.55), sw: 0.5, op: 0.5 });
        }
      }
      // The roof's leading edge in the roof colour, fascia under it
      const edgeW = clamp(P.ppm * 0.55 * (style === "goalpost" ? 2.2 : style === "shell" ? 1.6 : 1.2), 1.2, 7);
      line(out, frontEdge, st.fasciaColor || "#1E2533", edgeW + 1.2);
      line(out, frontEdge, roofC, edgeW);
      if (model.roofLights || st.roofLights) {
        // Roof floodlights: one unbroken lamp strip the full length of the
        // roof edge, a halo round it, and glows as big as an Elite LED pylon's
        line(out, frontEdge, ROOF_LAMP, edgeW + 7, { op: 0.22 });
        line(out, frontEdge, ROOF_LAMP, edgeW + 3, { op: 0.45 });
        line(out, frontEdge, "#FFFFFF", Math.max(2, edgeW * 0.8), { glow: true });
        const nG = isCorner ? 2 : 5;
        for (let i = 0; i < nG; i++) {
          const u = uMin + ((uMax - uMin) * (i + 0.5)) / nG;
          const c = proj(surf(u, rg.dFront, rg.zBack + lift(u)));
          roofGlows.push({ t: "circle", cx: c.x, cy: c.y, r: cw * 0.05, fill: "url(#glow)", roofLight: true });
        }
      }
      if (style === "columns" && !isCorner) {
        for (let i = 1; i < 8; i++) {
          const u = uMin + ((uMax - uMin) * i) / 8;
          const a = proj(surf(u, rg.dFront, deckZ(pr, rg.dFront)));
          const b = proj(surf(u, rg.dFront, rg.zBack + lift(u)));
          out.push({ t: "line", x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#C9D2E3", sw: 1, op: 0.75 });
        }
      }
      if (style === "goalpost" && !isCorner) {
        [uMin + 0.005, uMax - 0.005].forEach((u) => {
          const a = proj(surf(u, rg.dFront, 0));
          const b = proj(surf(u, rg.dFront, rg.zBack + lift(u)));
          out.push({ t: "line", x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: shade(roofC, 0.2), sw: 2.4 });
        });
      }
    }
    // TV gantry: a camera box hung under the roof's front edge at halfway
    if (st.gantry && !isCorner) {
      const c = (uMin + uMax) / 2;
      const d = rg ? rg.dFront + 0.6 : pr.dBack;
      const zt = rg ? rg.zBack + (pr.dBack - rg.dFront) * liftF + rg.band - 0.4 : pr.zTop + 3;
      poly(out, quad(c - 0.05, c + 0.05, d, zt - 1.6 * Math.max(0.7, k), d, zt), "#2B3240", { stroke: "#9CC8E8", sw: 0.6 });
      [-0.025, 0.025].forEach((du) => {
        const q = proj(surf(c + du, d - 0.3, zt - 1.2 * Math.max(0.7, k)));
        out.push({ t: "circle", cx: q.x, cy: q.y, r: 1.3, fill: "#4DA3FF" });
      });
    }
    // Big screen / scoreboard above the back of the stand
    if ((st.bigScreen || st.scoreboard) && !isCorner) {
      const zb = (rg ? rg.zBack + 0.5 : pr.zTop + 2) + 0.5;
      const h = (st.bigScreen ? 5 : 3) * Math.max(0.7, k);
      const w = st.bigScreen ? 0.14 : 0.09;
      const c = (uMin + uMax) / 2;
      poly(out, quad(c - w, c + w, pr.dBack + 0.6, zb, pr.dBack + 0.6, zb + h), "#0B1626", { stroke: st.bigScreen ? "#4DA3FF" : "#FFC94A", sw: 1 });
    }
    // The end of an end stand faces the camera
    if (face) {
      const outline = [proj(face(0, 0)), proj(face(0, t0.z0))];
      pr.tiers.forEach((t) => {
        outline.push(proj(face(t.d0, t.z0)), proj(face(t.d1, t.z1)));
      });
      outline.push(proj(face(pr.dBack, pr.zTop + 1.6 * k + 0.4)), proj(face(pr.dBack, 0)));
      poly(out, outline, shade(st.wall || WALL.brick, -0.45), { stroke: shade(st.wall || WALL.brick, -0.2), sw: 0.6 });
    }
  };

  // Floodlight masts (behind everything) — or lights along the roofs.
  // Masts stand in the corners; a corner stand takes its corner's mast down.
  // `model.pylons` (the user's ground) lists the corners that still have one.
  const lights = [];
  const mastTop = maxTop + 12 * k + 6;
  const cornerPylons = Array.isArray(model.pylons)
    ? model.pylons
    : !model.roofLights && model.floodlights > 2
      ? ["nw", "ne", "sw", "se"].filter((ck) => !corners[ck])
      : null;
  if (cornerPylons || !model.roofLights) {
    const pts = cornerPylons
      ? cornerPylons.filter((ck) => /^[ns][ew]$/.test(ck)).map((ck) => pylonSpot(ck, maxBack * 0.55 + 6))
      : [[PITCH_L * 0.22, -F - (profiles.north?.dBack || 4) - 4], [PITCH_L * 0.78, -F - (profiles.north?.dBack || 4) - 4]];
    pts.forEach(([x, y]) => {
      const base = P(x, y, 0);
      const top = P(x, y, model.floodlights > 2 ? mastTop : Math.max(8, maxTop + 6));
      lights.push({ base, top, size: model.floodlights > 2 ? 1 : 0.7, near: y > PITCH_W });
    });
  }
  const nearLights = [];
  lights.forEach((l) => {
    const out = l.near ? nearLights : behind;
    const w = 12 * l.size;
    out.push({ t: "line", x1: l.base.x, y1: l.base.y, x2: l.top.x, y2: l.top.y, stroke: "#3A4660", sw: 2 * l.size + 0.4 });
    out.push({ t: "circle", cx: l.top.x, cy: l.top.y, r: cw * 0.05 * l.size, fill: "url(#glow)" });
    out.push({ t: "rect", x: l.top.x - w / 2, y: l.top.y - 3, w, h: 5 * l.size, fill: "#FFF7D6" });
  });

  // The near (south) stand is drawn cut down to its first tier, roofless; the
  // near corners blend towards that, not its full profile
  const southDrawn = stands.south ? profile({ ...stands.south, tiers: [Math.min(stands.south.tiers?.[0] || 6, 12)] }, k) : null;
  const drawnProfile = (s) => (s === "south" ? southDrawn : profiles[s]);
  const cornerFor = (ck) => {
    const [a, b] = CORNERS[ck];
    const st = profiles[a].dBack <= profiles[b].dBack ? stands[a] : stands[b];
    const pr = profile(st, k);
    const [e0, e1] = CORNER_ENDS[ck];
    return { st, pr, surf: cornerSurf(ck, cornerBlend(pr, drawnProfile(e0), drawnProfile(e1))) };
  };

  // Far stand, far corners, ends — back to front
  if (stands.north) drawStand(back, stands.north, profiles.north, surfFor("north", span("north")), { K: 1, vrMax: 14 });
  ["nw", "ne"].forEach((ck) => {
    if (!corners[ck]) return;
    const [a, b] = CORNERS[ck];
    if (!stands[a] || !stands[b]) return;
    const { st, pr, surf } = cornerFor(ck);
    drawStand(back, { ...st, ...cornerCrowd(stands, ck), bigScreen: false, scoreboard: false, banners: 0, roofLights: !!(stands[a].roofLights || stands[b].roofLights) }, pr, surf, { K: 6, vrMax: 8, isCorner: true, liftF: 0.5 });
  });
  ["west", "east"].forEach((s) => {
    if (!stands[s]) return;
    const sp = span(s);
    const nearY = sp[1];
    const face = corners[s === "west" ? "sw" : "se"] ? null : (d, z) => (s === "west" ? [-F - d, nearY, z] : [PITCH_L + F + d, nearY, z]);
    drawStand(back, stands[s], profiles[s], surfFor(s, sp), { K: 7, vrMax: 10, liftF: END_LIFT, face });
  });
  // Near stand and corners sit in front of the camera, over the pitch's near edge
  ["sw", "se"].forEach((ck) => {
    if (!corners[ck]) return;
    const [a, b] = CORNERS[ck];
    if (!stands[a] || !stands[b]) return;
    const { st, pr, surf } = cornerFor(ck);
    drawStand(front, { ...st, ...cornerCrowd(stands, ck), bigScreen: false, scoreboard: false, banners: 0, roof: "none" }, pr, surf, { K: 5, vrMax: 5, isCorner: true });
  });
  if (stands.south) {
    const st = { ...stands.south, roof: "none", bigScreen: false, scoreboard: false };
    drawStand(front, st, southDrawn, surfFor("south", span("south")), { K: 1, vrMax: 5 });
  }

  // Skyline on the horizon — only small grounds leave room to see it
  const horizon = P(PITCH_L / 2, -F - g, 0).y;
  const sky = [];
  if (horizon > 8) {
    const base = horizon + 1;
    const SR = makeRand((model.seed || 1) + 99);
    const pts = [`0,${base.toFixed(1)}`];
    let x = 0;
    while (x < cw) {
      if (model.skyline === "trees") {
        const w = 10 + SR() * 22;
        const h = 6 + SR() * 12;
        for (let i = 0; i <= 6; i++) pts.push(`${(x + (w * i) / 6).toFixed(1)},${(base - h * Math.sin((Math.PI * i) / 6) - 2).toFixed(1)}`);
        x += w * 0.85;
      } else {
        const w = 8 + SR() * (model.skyline === "city" ? 16 : 24);
        const h = model.skyline === "city" ? 8 + SR() * 34 : 4 + SR() * 10;
        pts.push(`${x.toFixed(1)},${(base - h).toFixed(1)}`);
        if (model.skyline === "town" && SR() < 0.5) pts.push(`${(x + w / 2).toFixed(1)},${(base - h - 4).toFixed(1)}`);
        pts.push(`${(x + w).toFixed(1)},${(base - h).toFixed(1)}`);
        x += w;
      }
    }
    pts.push(`${cw.toFixed(1)},${base.toFixed(1)}`);
    sky.push({ t: "poly", pts: pts.join(" "), fill: model.skyline === "trees" ? "#0A1A16" : "#0B1322" });
    if (model.skyline === "city") {
      for (let i = 0; i < 26; i++) {
        const wx = SR() * cw;
        const wy = base - 4 - SR() * 26;
        sky.push({ t: "rect", x: wx, y: wy, w: 1.4, h: 1.4, fill: "#FFE7A8", op: 0.5 });
      }
    }
  }
  return { back: [...sky, ...ground, ...behind, ...back], front: [...roofGlows, ...front, ...nearLights], lights, horizon, k };
}
