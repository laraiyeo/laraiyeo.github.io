/**
 * lifeTown.js — the plan of his neighbourhood and of the inside of his home:
 * what stands where, where the doors are and what you can't walk through.
 * The pictures (components/life3d) and the walking (lifeWalk.js) both read
 * this, so what you see is what you bump into.
 *
 * Metres; x east, z south, y up. yaw 0 faces south (+z): front = (sin, cos).
 * A solid is a box { x0, z0, x1, z1, h } or a post { x, z, r, h }.
 */
import { GARDENS, PIECE, ROOMS } from "./lifeData";

const TAU = Math.PI * 2;
export const HALF_ROAD = 4.2, MID_ROAD = 3.6, ROAD_Y = -0.1;
/** Middle lines of the streets: the ring, the avenue through it, and the lane to the lake. */
export const RING = { x: 92, z0: -84, z1: 0 };
export const EDGE = { x0: -148, x1: 148, z0: -148, z1: 66 }; // as far as he can walk
/** The ground between the streets (its edges are the kerbs). */
export const BLOCKS = [
  [-87.8, -79.8, -3.6, -4.2], [3.6, -79.8, 87.8, -4.2], [-150, -150, 150, -88.2], [-150, 4.2, 87.8, 66], [96.2, 4.2, 150, 66], [-150, -88.2, -96.2, -4.2], [96.2, -88.2, 150, -4.2], [87.8, 46, 96.2, 66],
];
export const onRoad = (x, z) => x > EDGE.x0 - 2 && x < EDGE.x1 + 2 && z < 66 && !BLOCKS.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);
export const groundY = (x, z) => (onRoad(x, z) ? ROAD_Y : 0);

// ── Buildings you can use ────────────────────────────────────────────────────
const N = 0, S = Math.PI, E = Math.PI / 2, W = -Math.PI / 2; // which way the front looks: N(orth side of the street) looks south…
const b = (id, x, z, w, d, h, yaw, door = 0, more = {}) => ({ id, x, z, w, d, h, yaw, door, ...more });
/** id: lifeData PLACES · w along the front, d deep · door: metres along the front from its middle */
export const BUILDINGS = [
  b("sports", -78.5, -14.2, 13, 12, 7.2, N, 3), b("boutique", -63.5, -14.2, 15, 12, 7.6, N), b("cafe", -48.5, -14.2, 13, 12, 6.6, N, -3), b("restaurant", -30.5, -14.2, 15, 12, 7.4, N, 4), b("pets", -15.5, -14.2, 13, 12, 5.6, N, -2.6),
  b("furniture", 20, -14.7, 24, 13, 8.4, N), b("agent", 38.5, -14.2, 10, 12, 7, N, 2.4), b("dealer", 66, -24.5, 26, 11, 6.4, N),
  b("gym", -74.5, -69.8, 21, 12, 8.4, S, 4), b("spa", -51.5, -69.8, 17, 12, 6.6, S), b("studio", -34, -69.8, 16, 12, 7.6, S, -4), b("club", -17, -69.8, 16, 12, 7, S),
  b("hall", 24, -68.4, 28, 14, 10, S), b("clinic", 65, -68.6, 34, 14, 13.6, S),
  b("training", -64, -108, 32, 14, 8, N), b("garage", -107.5, -30, 26, 14, 6.6, E, 8), b("station", 107, -40, 40, 12, 8.4, W), b("marina", 109, 50, 16, 10, 5.4, W),
];
/** Where you stand to use a place without a front door of its own. */
const SPOTS = { park: [44.5, -40] };
export const inFront = (o, along, out) => [o.x + Math.cos(o.yaw) * along + Math.sin(o.yaw) * (o.d / 2 + out), o.z - Math.sin(o.yaw) * along + Math.cos(o.yaw) * (o.d / 2 + out)];
const foot = (o, grow = 0) => {
  const side = Math.abs(Math.sin(o.yaw)) > 0.5, hw = (side ? o.d : o.w) / 2 + grow, hd = (side ? o.w : o.d) / 2 + grow;
  return { x0: o.x - hw, z0: o.z - hd, x1: o.x + hw, z1: o.z + hd, h: o.h };
};

/** Other people's homes: [x, z, yaw, seed]. */
export const HOUSES = [
  [-112, 20, S, 3], [-90, 20, S, 7], [-68, 20, S, 11], [-46, 20, S, 16], [46, 20, S, 21], [66, 20, S, 26],
  [42, -104, N, 31], [64, -104, N, 35], [86, -104, N, 40], [108, -104, N, 44], [-112, -66, E, 52], [-112, 0 - 86, E, 55], [112, -76, W, 61], [118, 20, S, 68], [-134, 20, S, 73], [-108, -106, N, 81], [-130, -106, N, 84], [130, -104, N, 88],
].map(([x, z, yaw, seed]) => ({ id: `n${seed}`, x, z, yaw, seed, w: 8.4 + (seed % 5) * 0.4, d: 7.6, h: seed % 6 ? 5.7 : 3 }));

export const POND = { x: 24, z: -46, rx: 9.5, rz: 7 };
export const PARK = { x0: 8, z0: -60.4, x1: 85, z1: -31.4, pitch: { x: 64, z: -46, w: 28, d: 18 } };
export const CAMPUS = { x0: -84, z0: -147, x1: 26, z1: -92.4, gate: [-40, -32], pitch: { x: -10, z: -121, w: 62, d: 42 } };
export const LOT = { x0: -84, z0: -61, x1: -10, z1: -22 }; // the car park behind the shops
export const JETTY = { x0: 90, x1: 94, z1: 96 };
export const PADDOCK = { x0: -146, z0: 32, x1: -112, z1: 62 };

/** Trees he can bump into: [x, z, height, kind]. */
const SHADE = [
  ...[-82, -66, -50, -26, -11].map((x, i) => [x + (i % 2) * 3, -5.6, 6, 0]), ...[12, 28, 44].map((x) => [x, -5.6, 6, 0]), ...[-70, -48, -28, -12, 12, 40, 58, 80].map((x) => [x, -78.4, 6, 1]),
  [10, -57, 8, 0], [16, -35, 7.5, 0], [33, -56, 9, 1], [38, -34, 7, 0], [45, -57, 8, 2], [12, -44, 6.5, 0], [82, -34, 8, 0], [83, -58, 8.5, 2], [36, -47, 7, 0], [52, -33, 7, 1],
  [-80, -24, 6, 0], [-60, -24, 6, 0], [-20, -24, 6, 0], [-46, -58, 7, 0], [-72, -59, 6.4, 1], [-14, -56, 7, 0],
  [-100, 10, 7, 0], [-79, 10, 6, 1], [-57, 10, 7, 0], [-36, 12, 6.4, 0], [36, 12, 6.4, 0], [56, 10, 7, 1], [76, 10, 6.6, 0], [104, 10, 7, 0], [-88, 44, 9, 0], [-64, 50, 10, 1], [-46, 44, 8, 2], [46, 46, 9, 0], [66, 50, 8, 1], [80, 40, 8, 0], [128, 40, 9, 2],
  [-104, -52, 7, 0], [-102, -10, 7, 0], [-122, -46, 9, 2], [-124, -20, 8, 1], [104, -12, 7, 0], [104, -66, 7, 1], [34, -94, 7, 0], [53, -94, 7, 1], [75, -94, 7, 0], [97, -94, 7, 0], [-92, -95, 7, 0], [-80, -132, 9, 2], [-70, -140, 9, 0], [-56, -136, 8, 1], [40, -126, 10, 0], [70, -132, 9, 2], [100, -128, 10, 1],
];
/** (none in front of a door: he comes out there, and the camera with him) */
export const TREES = SHADE.filter(([x, z]) => BUILDINGS.every((o) => { const [a, b] = inFront(o, o.door, 2.5); return Math.hypot(a - x, b - z) > 5; }));
/** Street lamps: [x, z, the way the arm points]. */
export const LAMPS = [
  ...[-72, -40, -8, 24, 56].flatMap((x) => [[x + 1, -5.2, 0], [x + 14, 5.2, Math.PI]]), ...[-78, -40, -4.6 - 3, 30, 72].flatMap((x) => [[x, -78.8, Math.PI], [x + 12, -89.2, 0]]),
  ...[-20, -48, -70].flatMap((z) => [[-86.8, z, W], [86.8, z, E]]), [97.2, 24, W], [86.8, 34, E], [4.6, -30, W], [-4.6, -52, E],
];
/** Park and street benches: [x, z, yaw]. */
export const BENCHES = [[24, -36.6, S], [14, -46, E], [34.4, -46, W], [48.4, -52, E], [-26, -5.4, S], [-54, -5.4, S], [6.2, -50, E], [-30, 63, N], [40, 63, N], [70, 63, N], [98.6, -28, E], [98.6, -52, E]];
/** Tables under a parasol, outside the café and the trattoria: [x, z, colour]. */
export const TABLES = [[-47.4, -7.4, 0], [-44, -7.4, 0], [-36, -7.4, 1], [-32.4, -7.4, 1], [100, 54, 0]];
/** Cars that never move: [x, z, yaw, paint 0..9, kind 0 hatch 1 saloon 2 van]. */
export const PARKED = [
  ...[0, 1, 2, 4, 5, 7, 8, 10, 12].map((i) => [-76 + i * 5, -30.5, i % 3 ? N : S, i, i % 4 === 3 ? 2 : i % 2]), ...[1, 3, 4, 6, 9, 11].map((i) => [-76 + i * 5, -52, i % 2 ? N : S, 9 - i, i % 2]),
  [-99.4, 14, S, 2, 1], [-77, 14, S, 5, 0], [59, 14, S, 7, 1], [-103, -57, W, 1, 0], [31, -99, N, 4, 0], [97, -99, N, 0, 1],
];
/** What the dealer has out front: [car, x, z, yaw]. */
export const SHOWN = [["roadster", 52, -13, 0.5], ["suv", 58.5, -13, 0.5], ["nine", 73.5, -13, -0.5], ["wedge", 80, -13, -0.5]];

// ── His own plot ─────────────────────────────────────────────────────────────
/**
 * Between Main Street and the lake. In its own frame: +z to the street, the
 * middle at (0, 34), 64 × 52. blocks: [x, z, w, d, h] · door: [x, z] · bays:
 * [x, z] cars, nose to the street · garden: slot → [x, z, yaw].
 */
export const PLOT_AT = { x: 0, z: 34, hw: 32, hd: 26 };
export const HOME_SITES = {
  digs: { blocks: [[0, 13, 31, 9, 6.4]], door: [1.5, 17.5], bays: [[19.6, 20], [23, 20]], walls: [[-15.5, 22.4, -1, 22.4, 0.8], [4, 22.4, 15.5, 22.4, 0.8]], trees: [[-24, 12, 7, 0], [-20, -8, 8, 0], [24, -6, 9, 1]], more: [[-6, -8, 2.6, 2, 2.2], [10, -10, 2.6, 2, 2.2]] },
  flat: { blocks: [[-7, 9, 27, 13, 13.4]], door: [-7, 15.5], bays: [[13, 15], [16.6, 15], [20.2, 15], [23.8, 15], [27.4, 15]], walls: [], trees: [[-26, 14, 7, 0], [-26, -8, 9, 0], [10, -14, 8, 1], [24, -10, 9, 0]], more: [[10, 4.5, 3, 2, 1.6]] },
  town: { blocks: [[-2, 9, 9.4, 9.4, 11.4], [5.3, 8.6, 5, 8.6, 3.4]], door: [-4, 13.7], bays: [[5.3, 17.2], [9.2, 17.2], [13, 17.2], [5.3, 22.6]], walls: [[-13, 24.6, -5.6, 24.6, 0.9], [-2.4, 24.6, 2, 24.6, 0.9], [-13, -22, 17, -22, 1.6], [-13, -22, -13, 24.6, 1.4], [17, -22, 17, 24.6, 1.4]], trees: [[-9.5, 18, 6, 0], [-9, -17, 7, 0], [13, -18, 8, 1], [-25, 4, 9, 0], [25, 0, 9, 0], [24, 16, 7, 1]], more: [], garden: { seat: [-6, -3, Math.PI], grill: [4.4, -2.6, Math.PI], play: [1.6, -14, 0] } },
  pent: { blocks: [[0, 0, 22, 18, 45]], door: [0, 9], bays: [[-26, 15], [-22.4, 15], [-18.8, 15], [18.8, 15], [22.4, 15], [26, 15]], walls: [], trees: [[-12, 14.6, 6, 1], [12, 14.6, 6, 1], [-24, -8, 9, 0], [24, -8, 9, 0], [-14, -18, 8, 0], [14, -18, 8, 0]], more: [[-7.4, 13.6, 4, 2, 0.6], [7.4, 13.6, 4, 2, 0.6]] },
  villa: { blocks: [[0, 6, 24, 10, 7], [-14.5, 3, 7, 14, 3.6]], door: [3, 11], bays: [[16.6, 12], [20.2, 12], [23.8, 12], [27.4, 12], [16.6, 19], [20.2, 19], [23.8, 19]], walls: [[-31, 25, 1, 25, 1.3]], trees: [[-24, 18, 8, 0], [-10, 19, 6, 1], [-28, -4, 9, 0], [28, -2, 9, 2], [29, -22, 9, 0]], more: [], pool: [0, -9.5, 15, 6], pitch: [-20.5, -16, 18, 13], garden: { seat: [11.4, -3.4, Math.PI], grill: [-8, -3.2, Math.PI], feature: [13, -12, 0], play: [21, -16, 0] } },
  estate: { blocks: [[0, -1, 34, 12, 9.6], [-13.4, 7.4, 8, 5, 9.6], [13.4, 7.4, 8, 5, 9.6], [9.4, 22, 4.4, 4, 3.6]], door: [0, 5], bays: [[-20.4, 10], [-24, 10], [-27.6, 10], [20.4, 10], [24, 10], [27.6, 10], [-20.4, 17], [-24, 17], [20.4, 17], [24, 17]], walls: [[-31.4, 25.2, -4, 25.2, 2], [4, 25.2, 31.4, 25.2, 2], [-31.4, -25, -31.4, 25.2, 2], [31.4, -25, 31.4, 25.2, 2]], trees: [[-12, 21, 7, 1], [-28, 2, 9, 0], [28, 2, 9, 0], [28, -21, 10, 0], [-7, -23, 8, 1]], more: [], pool: [9, -14.4, 18, 7], pad: [-20, -16, 7], garden: { seat: [-3.6, -11, Math.PI], grill: [20.6, -9.6, Math.PI], feature: [0, 14.6, 0], f2: [-6.6, -18, 0], play: [23.6, -17.4, 0] } },
};
const toWorld = (x, z) => [PLOT_AT.x - x, PLOT_AT.z - z]; // (the plot's frame is turned round: its front is to the north)
/** A place on the plot in the world: [x, z, yaw]. */
export const onPlot = (x, z, yaw = 0) => [...toWorld(x, z), yaw + Math.PI];
export const siteOf = (home) => HOME_SITES[home] || HOME_SITES.digs;
export const baysOf = (home) => siteOf(home).bays.map(([x, z]) => onPlot(x, z, 0));

/** Every place with a door: [{ id, x, z, yaw (of its front) }] — where you stand to use it. */
export function doorsOf(home) {
  const out = BUILDINGS.map((o) => { const [x, z] = inFront(o, o.door, 1.5); return { id: o.id, x, z, yaw: o.yaw }; });
  Object.entries(SPOTS).forEach(([id, [x, z]]) => out.push({ id, x, z, yaw: 0 }));
  const h = siteOf(home), [x, z, yaw] = onPlot(h.door[0], h.door[1] + 1.4);
  return [{ id: "home", x, z, yaw }, ...out];
}
/** Where people stand to be talked to: person id → [x, z, yaw]. */
export const STANDING = { neighbour: [-46, 11.6, S], kid: [47.6, -41.6, W], barista: [-52.6, -6.4, 0], mate: [-67.4, -77.6, S], coach: [-58, -99, 0], dealer: [66, -16.4, 0], reporter: [99.2, -46, W] };

/** A tree: a post to walk round, with a crown the camera keeps out of. */
const trunk = ([x, z, h = 7, kind = 0]) => ({ x, z, r: 0.34, h: 2.4, crown: kind === 2 ? [h * 0.5, h * 0.22] : [h * 0.64, h * 0.3] });
const wallBox = ([x0, z0, x1, z1, h], t = 0.2) => ({ x0: Math.min(x0, x1) - t, z0: Math.min(z0, z1) - t, x1: Math.max(x0, x1) + t, z1: Math.max(z0, z1) + t, h });
/** Fences and walls of the town: [x0, z0, x1, z1, height, kind]. */
export const FENCES = [
  [CAMPUS.x0, CAMPUS.z1, CAMPUS.gate[0], CAMPUS.z1, 2, "mesh"], [CAMPUS.gate[1], CAMPUS.z1, CAMPUS.x1, CAMPUS.z1, 2, "mesh"], [CAMPUS.x0, CAMPUS.z0, CAMPUS.x0, CAMPUS.z1, 2, "mesh"], [CAMPUS.x1, CAMPUS.z0, CAMPUS.x1, CAMPUS.z1, 2, "mesh"],
  [PADDOCK.x0, PADDOCK.z0, PADDOCK.x1, PADDOCK.z0, 1.2, "wood"], [PADDOCK.x1, PADDOCK.z0, PADDOCK.x1, PADDOCK.z1, 1.2, "wood"], [PADDOCK.x0, PADDOCK.z1, PADDOCK.x1, PADDOCK.z1, 1.2, "wood"], [PADDOCK.x0, PADDOCK.z0, PADDOCK.x0, PADDOCK.z1, 1.2, "wood"],
  [122, -72, 122, -8, 1.6, "mesh"],
];

/** All solids outside, for the home he has. */
export function townSolids(home) {
  const out = [], site = siteOf(home);
  BUILDINGS.forEach((o) => out.push({ ...foot(o), id: o.id }));
  HOUSES.forEach((o) => out.push({ ...foot(o), id: o.id }));
  TREES.forEach((t) => out.push(trunk(t)));
  LAMPS.forEach(([x, z]) => out.push({ x, z, r: 0.16, h: 6 }));
  BENCHES.forEach(([x, z, yaw]) => { const s = Math.abs(Math.sin(yaw)) > 0.5; out.push({ x0: x - (s ? 0.4 : 1), z0: z - (s ? 1 : 0.4), x1: x + (s ? 0.4 : 1), z1: z + (s ? 1 : 0.4), h: 0.9 }); });
  PARKED.forEach(([x, z, yaw, , kind]) => { const s = Math.abs(Math.sin(yaw)) > 0.5, l = kind === 2 ? 2.5 : kind ? 2.3 : 2; out.push({ x0: x - (s ? l : 0.95), z0: z - (s ? 0.95 : l), x1: x + (s ? l : 0.95), z1: z + (s ? 0.95 : l), h: 1.4 }); });
  TABLES.forEach(([x, z]) => out.push({ x, z, r: 0.75, h: 0.8 }));
  SHOWN.forEach(([, x, z, yaw]) => carPosts(x, z, yaw).forEach((p) => out.push(p)));
  FENCES.forEach((w) => out.push(wallBox(w, 0.12)));
  // Water, and the edge of the world
  out.push({ x: POND.x, z: POND.z, r: POND.rz + 0.6, h: 0.4 }, { x: POND.x - 2.8, z: POND.z, r: POND.rz, h: 0.4 }, { x: POND.x + 2.8, z: POND.z, r: POND.rz, h: 0.4 });
  const far = 40, H = 0.9;
  out.push({ x0: EDGE.x0 - far, z0: EDGE.z1 - 0.5, x1: JETTY.x0, z1: EDGE.z1 + far, h: H }, { x0: JETTY.x1, z0: EDGE.z1 - 0.5, x1: EDGE.x1 + far, z1: EDGE.z1 + far, h: H }, { x0: JETTY.x0 - 4, z0: JETTY.z1, x1: JETTY.x1 + 4, z1: JETTY.z1 + 8, h: H });
  out.push({ x0: EDGE.x0 - far, z0: EDGE.z0 - far, x1: EDGE.x0, z1: EDGE.z1 + far, h: 1.2 }, { x0: EDGE.x1, z0: EDGE.z0 - far, x1: EDGE.x1 + far, z1: EDGE.z1 + far, h: 1.2 }, { x0: EDGE.x0 - far, z0: EDGE.z0 - far, x1: EDGE.x1 + far, z1: EDGE.z0, h: 1.2 });
  // His own plot
  site.blocks.forEach(([x, z, w, d, h], i) => { const [X, Z] = toWorld(x, z); out.push({ x0: X - w / 2, z0: Z - d / 2, x1: X + w / 2, z1: Z + d / 2, h, id: i ? "home2" : "home" }); });
  site.more.forEach(([x, z, w, d, h]) => { const [X, Z] = toWorld(x, z); out.push({ x0: X - w / 2, z0: Z - d / 2, x1: X + w / 2, z1: Z + d / 2, h }); });
  site.walls.forEach(([x0, z0, x1, z1, h]) => out.push(wallBox([...toWorld(x0, z0), ...toWorld(x1, z1), h], 0.16)));
  site.trees.forEach(([x, z, h, kind]) => out.push(trunk([...toWorld(x, z), h, kind])));
  if (site.pool) { const [x, z, w, d] = site.pool, [X, Z] = toWorld(x, z); out.push({ x0: X - w / 2, z0: Z - d / 2, x1: X + w / 2, z1: Z + d / 2, h: 0.3 }); }
  return out;
}
/** A car at any angle, as three posts along it. */
export const carPosts = (x, z, yaw, r = 1, l = 1.35) => [-l, 0, l].map((k) => ({ x: x + Math.sin(yaw) * k, z: z + Math.cos(yaw) * k, r, h: 1.4 }));

/** Traffic keeps to the right: loops of corner points. */
export function lanes() {
  const x = RING.x, a = RING.z0, z = RING.z1, o = 2.1, box = (x0, z0, x1, z1, back) => { const p = [[x1, z1], [x0, z1], [x0, z0], [x1, z0]]; return back ? p.reverse() : p; };
  return [box(-x + o, a + o, x - o, z - o), box(-x - o, a - o, x + o, z + o, true), box(-x + o, a + o, -1.8, z - o), box(1.8, a + o, x - o, z - o)];
}
/** Pavements people stroll along: { points, closed }. */
export function strolls() {
  const p = 2, ring = ([x0, z0, x1, z1]) => ({ closed: true, points: [[x0 + p, z0 + p], [x1 - p, z0 + p], [x1 - p, z1 - p], [x0 + p, z1 - p]] });
  return [ring(BLOCKS[0]), ring(BLOCKS[1]), { closed: false, points: [[-110, 6.4], [85.6, 6.4], [85.6, 42]] }, { closed: false, points: [[-86, -90.6], [118, -90.6]] }, { closed: true, points: [[11, -58.6], [47.4, -58.6], [47.4, -34], [11, -34]] }, { closed: false, points: [[-140, 63.4], [86, 63.4]] }];
}

// ── Inside ───────────────────────────────────────────────────────────────────
export const INSIDE = { x: 0, z: 1200 }; // where the rooms are built, out of the town's sight
export const WALL_H = 2.9, WALL_T = 0.16, HALL = 2.4, DOOR_W = 1.4;
/** How much floor a piece takes: [along, deep, high]; null: you can walk over or under it. */
const KIND_SIZE = {
  sofa: [2.1, 0.95, 0.8], tv: [1.6, 0.5, 1.2], table: [1.1, 0.6, 0.45], rug: null, lamp: [0.4, 0.4, 1.6], shelf: [1.8, 0.45, 1.9], art: null, plant: [0.5, 0.5, 1.4], chair: [0.9, 0.9, 1], bed: [1.7, 2.15, 0.7], wardrobe: [1.8, 0.62, 2.1], desk: [1.5, 0.75, 1.1],
  kitchen: [3.4, 0.68, 1], dining: [1.7, 1.6, 0.8], gadget: [1, 0.62, 1.4], big: [1.5, 2.5, 1], kit: [1.1, 2.1, 1.2], cabinet: [1.7, 0.45, 2], statue: [0.8, 0.8, 1.6], seat: [2.6, 2, 0.8], grill: [0.9, 0.8, 1], feature: [1.8, 1.8, 0.8], play: [3, 1.6, 1.6],
};
const SIZES = {
  corner: [2.7, 0.95, 0.8], cloud: [3, 1.05, 0.8], walltv: null, cinema: null, stonetable: [1.15, 1.15, 0.4], paper: null, single: [1.05, 2.1, 0.6], sleep: [2.05, 2.2, 0.8], rail: [1.2, 0.5, 1.7], walkin: [2.6, 0.62, 2.3], streamer: [1.9, 0.8, 1.3],
  island: [3.8, 0.68, 1], banquet: [2.6, 1.65, 0.8], foldtable: [1.1, 1.5, 0.8], arcade: [1.7, 0.9, 1.8], foosball: [0.95, 1.5, 0.95], pool: [1.5, 2.7, 0.9], pingpong: [1.5, 2.7, 0.8], pinball: [0.8, 1.5, 1.6], piano: [1.5, 1.9, 1.1], golfsim: [2.8, 1.4, 2.4], plank: null, trophyroom: [2.8, 0.45, 2.4], vitrine: [1.7, 0.5, 2],
  sauna: [1.9, 1.7, 2.1], treadmill: [0.85, 1.8, 1.3], icebath: [0.9, 1.7, 0.7], physio: [0.8, 2, 0.8], weights: [1.2, 1.9, 0.4], espresso: [1, 0.62, 1.3], jukebox: [0.95, 0.6, 1.5],
  deckchairs: [2, 1.1, 0.8], outkitchen: [3, 0.8, 1.1], birdbath: [0.7, 0.7, 0.9], hottub: [2.1, 2.1, 0.8], fountain: [2.8, 2.8, 1.8], trampoline: [3.2, 3.2, 1], hoop: [0.8, 0.8, 3], minigoal: [3, 1.1, 1.8],
};
export const sizeOf = (id) => (id in SIZES ? SIZES[id] : KIND_SIZE[PIECE[id]?.kind] ?? null);
export const kindSize = (kind) => KIND_SIZE[kind];

/**
 * Where each slot is in a room w × d: [x, z, yaw], its own frame having the
 * hall (and the door at `door`) at +z. Windows: x along the back wall.
 */
function layOut(r) {
  const { w, d, type } = r, L = -w / 2, B = -d / 2, H = Math.PI / 2, on = (k) => r.slots.some((s) => s.split(":")[0] === k);
  if (type === "living") {
    const sofa = L + Math.min(4.7, w * 0.5), mid = (L + 0.6 + sofa) / 2 + 0.1;
    return { door: w / 2 - 1.3, windows: [-w * 0.26, on("shelf") ? w * 0.38 : w * 0.02], slots: { tv: [L + 0.3, -0.3, H], sofa: [sofa, -0.3, -H], table: [mid, -0.3, H], rug: [mid, -0.3, H], lamp: [sofa + 0.1, B + 0.5, 0], plant: [L + 0.6, d / 2 - 0.6, 0], chair: [mid + 0.2, d / 2 - 1.1, Math.PI], shelf: [w * 0.16, B + 0.3, 0], art: on("shelf") ? [w / 2 - 0.1, -d * 0.1, -H] : [w * 0.27, B + 0.1, 0], trophy: [w / 2 - 0.32, -d * 0.12, -H] } };
  }
  if (type === "bedroom") return { door: w / 2 - 1.1, windows: [-w * 0.3, w * 0.3], slots: { bed: [0, B + 1.2, 0], wardrobe: [w / 2 - 0.4, B + 1.35, -H], desk: [L + 0.48, 0.25, H], rug: [0.1, 0.75, 0], lamp: [L + 0.45, B + 0.45, 0], plant: [L + 0.5, d / 2 - 0.5, 0], art: [0, B + 0.1, 0], trophy: [L + 0.1, d / 2 - 0.85, H] } };
  if (type === "kitchen") return { door: w / 2 - 1.1, windows: [0], slots: { kitchen: [-0.2, B + 0.42, 0], dining: [-w * 0.16, d / 2 - 1.55, 0], gadget: [w / 2 - 0.4, -0.35, -H], plant: [L + 0.45, d / 2 - 0.45, 0] } };
  if (type === "games") return { door: 0, windows: [-w * 0.32, w * 0.32], slots: { g1: [-w * 0.26, -d * 0.1, 0], g2: [w * 0.26, -d * 0.1, 0], art: [0, B + 0.1, 0], lamp: [0, B + 0.5, 0], plant: [w * 0.32, B + 0.7, 0] } };
  if (type === "gym") return { door: 0, windows: [-w * 0.25, w * 0.25], slots: { k1: [-w * 0.33, B + 1.5, 0], k2: [on("k3") ? 0 : w * 0.28, B + 1.5, 0], k3: [w * 0.33, B + 1.5, 0] } };
  if (type === "trophy") return { door: 0, windows: [], slots: { trophy: [0, B + 0.34, 0], cab2: [L + 0.34, -0.2, H], cab3: [w / 2 - 0.34, -0.2, -H], statue: [0, 0, 0], rug: [0, 0, 0] } };
  return { door: w / 2 - 1.1, windows: [0], slots: {} }; // Joan's
}

const plans = new Map();
/**
 * The inside of a home, in world metres:
 * { rooms: [{ …, x0, z0, x1, z1, yaw, door: [x, z] }], hall, walls: [{ x0, z0, x1, z1, face }], windows, slots: { key: [x, z, yaw] }, way out: [x, z], start }
 */
export function planOf(home) {
  const id = ROOMS[home] ? home : "digs";
  if (plans.has(id)) return plans.get(id);
  const list = ROOMS[id], sum = (s) => list.filter((r) => r.side === s).reduce((a, r) => a + r.w, 0), L = Math.max(sum("n"), sum("s")), x0 = INSIDE.x - L / 2, x1 = INSIDE.x + L / 2, h = HALL / 2, zN = INSIDE.z - h, zS = INSIDE.z + h;
  const rooms = [], walls = [], windows = [], slots = {}, at = { n: x0, s: x0 }, t = WALL_T / 2;
  const wall = (a, c, e, f, room) => walls.push({ x0: Math.min(a, e) - t, z0: Math.min(c, f) - t, x1: Math.max(a, e) + t, z1: Math.max(c, f) + t, h: WALL_H, room });
  /** A wall along x at z with a door in it. */
  const front = (a, e, z, gap, room) => { if (gap == null) return wall(a, z, e, z, room); wall(a, z, gap - DOOR_W / 2, z, room); return wall(gap + DOOR_W / 2, z, e, z, room); };
  list.forEach((r) => {
    const north = r.side === "n", a = at[r.side], e = (at[r.side] += r.w), zA = north ? zN - r.d : zS, zB = north ? zN : zS + r.d, yaw = north ? 0 : Math.PI, k = north ? 1 : -1, cx = (a + e) / 2, cz = (zA + zB) / 2, plan = layOut(r), put = (x, z) => [cx + x * k, cz + z * k];
    const [dx] = put(plan.door, 0), zF = north ? zN : zS, zK = north ? zA : zB;
    rooms.push({ ...r, x0: a, z0: zA, x1: e, z1: zB, cx, cz, yaw, door: [dx, zF] });
    front(a, e, zF, dx, r.id);
    wall(a, zK, e, zK, r.id);
    if (a === x0) wall(a, zA, a, zB, r.id);
    wall(e, zA, e, zB, r.id);
    plan.windows.forEach((x) => { const [X] = put(x, 0); windows.push({ x: X, z: zK + k * (t + 0.01), yaw, wide: r.type === "kitchen" ? 1.7 : 1.5 }); });
    r.slots.forEach((s) => { const n = s.split(":")[0], p = plan.slots[n]; if (p) slots[n === "trophy" ? "trophy" : `${r.id}.${n}`] = [...put(p[0], p[1]), p[2] + yaw]; });
  });
  // The hall: its open stretches, the far end and the front door
  ["n", "s"].forEach((s) => at[s] < x1 - 0.01 && wall(at[s], s === "n" ? zN : zS, x1, s === "n" ? zN : zS, "hall"));
  wall(x0, zN, x0, zS, "hall");
  wall(x1, zN, x1, INSIDE.z - 0.6, "hall");
  wall(x1, INSIDE.z + 0.6, x1, zS, "hall");
  walls.push({ x0: x1 - 0.02, z0: INSIDE.z - 0.6, x1: x1 + 0.1, z1: INSIDE.z + 0.6, h: 2.2, room: "hall", door: true });
  const plan = { id, rooms, hall: { x0, z0: zN, x1, z1: zS }, walls, windows, slots, out: [x1 - 0.7, INSIDE.z], start: [x1 - 1.5, INSIDE.z, -Math.PI / 2] };
  plans.set(id, plan);
  return plan;
}
/** The garden slots in the world, for homes with one: { key: [x, z, yaw] }. */
export const gardenOf = (home) => Object.fromEntries((GARDENS[home] || []).map((s) => { const at = s.split(":")[0], [x, z, yaw] = siteOf(home).garden[at]; return [`garden.${at}`, onPlot(x, z, yaw)]; }));

/** The box a piece takes at a slot, or null. */
export function pieceBox(id, [x, z, yaw]) {
  const s = sizeOf(id);
  if (!s) return null;
  const c = Math.abs(Math.cos(yaw)), n = Math.abs(Math.sin(yaw)), hx = (s[0] * c + s[1] * n) / 2, hz = (s[0] * n + s[1] * c) / 2;
  return { x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz, h: s[2] };
}
/** All of it: a corner sofa's long seat and a kitchen island stand out in front. */
export function pieceBoxes(id, at) {
  const main = pieceBox(id, at), more = { corner: [0.9, 0.9, 0.88, 1], cloud: [1.05, 0.95, 0.88, 1], island: [-0.2, 1.45, 2, 0.8] }[id];
  if (!main) return [];
  if (!more) return [main];
  const [x, z, yaw] = at, [a, b, w, d] = more, c = Math.cos(yaw), n = Math.sin(yaw), side = Math.abs(n) > 0.5, X = x + c * a + n * b, Z = z - n * a + c * b, hx = (side ? d : w) / 2, hz = (side ? w : d) / 2;
  return [main, { x0: X - hx, z0: Z - hz, x1: X + hx, z1: Z + hz, h: main.h }];
}
/** Joan's table and units (nobody else's to move). */
export const JOAN = { table: [-0.3, 0.1], stand: [1.2, -1, 0], units: -1.75 };
/** Solids inside, with what stands in every slot: house = lifeState houseOf(). */
export function insideSolids(home, house) {
  const plan = planOf(home), out = plan.walls.map((w) => ({ ...w, wall: true }));
  house.forEach((s) => { const at = plan.slots[s.key]; if (at && s.piece) pieceBoxes(s.piece, at).forEach((b0) => out.push({ ...b0, key: s.key })); });
  plan.rooms.filter((r) => r.type === "joan").forEach((r) => {
    const k = r.side === "n" ? 1 : -1;
    out.push({ x0: r.cx + JOAN.table[0] * k - 0.55, z0: r.cz + JOAN.table[1] * k - 0.45, x1: r.cx + JOAN.table[0] * k + 0.55, z1: r.cz + JOAN.table[1] * k + 0.45, h: 0.8 }, { x0: r.cx - 1.5, z0: r.cz + JOAN.units * k - 0.35, x1: r.cx + 1.5, z1: r.cz + JOAN.units * k + 0.35, h: 1 });
  });
  return out;
}
/** Solids of what stands in the garden. */
export function gardenSolids(home, house) {
  const at = gardenOf(home);
  return house.flatMap((s) => { const p = at[s.key], b0 = p && s.piece ? pieceBox(s.piece, p) : null; return b0 ? [{ ...b0, key: s.key }] : []; });
}
export const roomAt = (home, x, z) => planOf(home).rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) || null;
export { TAU };
