/**
 * spec.js — one way to describe a ground, whoever it comes from: the stadium
 * the user built (groundBuilder.js) or the ground a match is played at
 * (match/stadiumModel.js). bowl.js, roofs.js and facade.js only read this.
 *
 * All in metres. A stand's own axes: u along the touchline (rightwards as seen
 * from the pitch), d backwards from its front row, y up.
 */
import { CORNER_KEYS, STAND_KEYS, normalizeStand } from "../../utils/groundBuilder";
import { hashStr, luma } from "./geo";

export const HALF_L = 52.5, HALF_W = 34;
/** The plan the ground is laid out on: 9 × 9 plots of 70 m, the stadium on the middle nine. */
export const PLOT = 70;
export const plotMiddle = (x, y) => [(x - 4) * PLOT, (y - 4) * PLOT];

const SIDE = {
  north: { r: [1, 0], o: [0, -1], base: HALF_W, full: 105 },
  east: { r: [0, 1], o: [1, 0], base: HALF_L, full: 68 },
  south: { r: [-1, 0], o: [0, 1], base: HALF_W, full: 105 },
  west: { r: [0, -1], o: [-1, 0], base: HALF_L, full: 68 },
};
/** Going round clockwise: each corner runs from the end of one stand to the start of the next. */
export const CORNER_RUN = { nw: ["west", "north"], ne: ["north", "east"], se: ["east", "south"], sw: ["south", "west"] };
const GAP = { north: 8, south: 8, east: 9, west: 9 };
const WALL_HEX = { brick: "#96543F", concrete: "#A3A6A8", steel: "#5B6B80", glass: "#5E8093", stone: "#C2B49A", fins: "#C9CED4" };
const WALL_OF = { "#8A4B38": "brick", "#9AA0A8": "concrete", "#5B6B80": "steel", "#7FB8E0": "glass", "#C9B99A": "stone", "#C4CCD6": "fins" };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Where every row of a stand is. Upper tiers start over the back of the one below. */
export function layTiers(type, rowsIn, boxes) {
  const rowD = type === "terrace" ? 0.62 : type === "rail" ? 0.9 : 0.8;
  const out = [];
  let d0 = 0, y0 = type === "rail" ? 0.12 : type === "terrace" ? 0.45 : 0.9;
  rowsIn.forEach((rows, t) => {
    const rise = type === "rail" ? 0.13 : type === "terrace" ? 0.33 : [0.4, 0.52, 0.6][t];
    if (t > 0) {
      const p = out[t - 1];
      const over = Math.min(rows * rowD * 0.42, p.rows * rowD * 0.45, 9);
      d0 = p.dE - over;
      y0 = p.yE + (boxes && t === 1 ? 4.3 : 3.7);
    }
    const dE = d0 + rows * rowD, yE = y0 + (rows - 1) * rise;
    // `back`: the wall behind the gangway at the top of the tier
    out.push({ rows, rowD, rise, d0, y0, dE, yE, back: dE + (type === "rail" ? 0.3 : 2.2) });
  });
  return out;
}

/** Everything the builders need about one stand, worked out from its plain fields. */
export function layStand(raw) {
  const S = { ...raw };
  S.t = layTiers(S.type, S.rows, S.boxes);
  const last = S.t[S.t.length - 1];
  S.top = last.yE;
  S.dB = Math.max(...S.t.map((p) => p.back)) + (S.type === "rail" ? 0 : S.t.length > 1 ? 1.2 : 0.4);
  const covered = S.roof !== "none" && S.type !== "rail";
  S.cover = covered;
  // How deep the roof is: back wall to just past the front row, or over the back half
  S.r0 = covered ? (S.roof === "full" ? -1.8 : S.dB * 0.46) : S.dB;
  const depth = S.dB - S.r0;
  S.head = covered ? 4.4 + depth * 0.05 : 0;
  S.eave = covered ? S.top + S.head : S.top + 1.15; // top of the back wall
  return S;
}

const hexOr = (c, d) => (typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c : d);

/** Roofs with a fascia deep enough that a match ground's always carries the club's name. */
const SIGNED = ["columns", "pitched", "barrel"];
export const COMFORT = { basic: 1, padded: 2, premium: 3, executive: 4 };

/** A stand as saved by the builder → the plain fields. */
function fromBuilder(key, raw, o) {
  const st = normalizeStand(raw), ex = st.extras || {};
  const type = st.type || "seats";
  const n = clamp(st.tiers || 1, 1, 3);
  const rows = [];
  for (let i = 0; i < n; i++) rows.push(clamp(Math.round(st.rows?.[i] || 4), 1, 40));
  const closed = clamp(st.works?.closed || 0, 0, 1);
  return {
    side: key, type, rows, roof: type === "rail" ? "none" : st.roof || "none",
    style: st.roofStyle || "columns", covering: st.covering || "sheet", shape: st.roofShape || "flat",
    roofC: hexOr(st.roofColor, "#D9DEE7"), fasC: hexOr(st.fasciaColor, "#1E2533"),
    seat: hexOr(st.seatColor, "#8E8E93"), seat2: hexOr(st.seatColor2, "#FFFFFF"), pattern: st.pattern || "solid",
    wall: st.wall || "brick", wallC: hexOr(st.wallColor, WALL_HEX[st.wall] || WALL_HEX.brick), base: st.wallBase || null,
    back: st.backShape || "straight", outer: st.outerSkin || "none", entrance: st.entrance || "none", access: st.access || "inside",
    outerC: hexOr(st.outerColor, st.outerSkin === "colonnade" ? "#D8CDB6" : hexOr(st.seatColor, "#D9DEE7")),
    bow: type === "rail" ? 0 : clamp(st.curve || 0, 0, 12), len: clamp(st.length || 1, 0.4, 1),
    boxes: !!ex.execBoxes && type === "seats", comfort: o.comfort || 1, banners: ex.banners ? 6 : 0, screen: !!ex.bigScreen, score: !!ex.scoreboard, roofLights: !!ex.roofLights,
    sign: !!ex.nameSign, press: !!ex.pressBox, gantry: !!ex.tvGantry, rail: !!ex.safeStanding && type === "seats", family: !!ex.familySection,
    boards: ex.ledBoards ? "led" : ex.boards ? "print" : null,
    backName: !!ex.backName, backCrest: !!ex.backCrest, flags: !!ex.flags, strip: !!ex.lightStrip, ribbon: !!ex.ribbon, litRoof: !!ex.litRoof,
    tunnel: o.tunnelSet ? !!ex.tunnel : key === "south",
    away: ex.awayEnd ? [0.6, 0.97] : null, guest: !!ex.awayEnd,
    works: st.works || null, closed,
    fill: closed ? 0 : o.crowd, awayFill: closed ? 0 : o.awayFill ?? o.crowd,
  };
}

/** A stand from the match model → the same fields, the missing ones chosen to suit its era. */
function fromModel(key, st, m) {
  const seed = (m.seed || 1) + key.length * 7;
  const wall = st.wallType || WALL_OF[st.wall] || "concrete";
  const big = st.tiers.length > 2 || st.roofStyle === "shell";
  return {
    side: key, type: st.type || "seats", rows: st.tiers.map((r) => clamp(Math.round(r), 1, 34)),
    roof: st.type === "rail" ? "none" : st.roof || "none", style: st.roofStyle || "columns", covering: st.covering || "sheet", shape: st.roofShape || "flat",
    roofC: hexOr(st.roofColor, "#D9DEE7"), fasC: hexOr(st.fasciaColor, "#1E2533"),
    seat: hexOr(st.seatColor, "#3A4660"), seat2: hexOr(st.seatColor2, "#FFFFFF"), pattern: st.pattern || "solid",
    wall, wallC: hexOr(st.wallColor, WALL_HEX[wall]), base: st.wallBase || null,
    back: st.backShape || "straight", outer: st.outerSkin || "none", entrance: st.entrance || (key === "north" && big ? "atrium" : "none"), access: st.access || "inside",
    outerC: hexOr(st.outerColor, st.outerSkin === "colonnade" ? "#D8CDB6" : hexOr(st.seatColor, "#D9DEE7")),
    bow: st.curve ?? (big && seed % 3 === 0 ? 5 : 0), len: st.length || 1,
    boxes: !!st.boxes && (st.tiers.length > 1 || !!st.own), comfort: st.comfort || 1, banners: st.banners || 0, screen: !!st.bigScreen, score: !!st.scoreboard, roofLights: !!st.roofLights,
    sign: st.own ? !!st.sign : !!st.sign || key === "south" || SIGNED.includes(st.roofStyle), press: !!st.press, gantry: !!st.gantry, rail: !!st.safeStanding, family: !!st.family,
    boards: big || st.tiers.length > 1 ? "led" : "print",
    backName: key === "north" || !!st.backName, backCrest: !!st.backCrest, flags: !!st.flags, strip: !!st.lightStrip, ribbon: !!st.ribbon || (st.tiers.length > 1 && big), litRoof: !!st.litRoof,
    tunnel: st.own ? !!st.tunnel : key === "south",
    // (the south stand runs the other way round here)
    away: st.away ? (st.split && key === "south" ? [1 - st.away[1], 1 - st.away[0]] : st.away) : null, split: !!st.split, guest: !!st.awayEnd, works: null, closed: st.closed || 0, fill: st.fill ?? 0.8, awayFill: st.awayFill ?? st.fill ?? 0.6,
  };
}

function finishSpec(stands, corners, extra) {
  const out = {};
  STAND_KEYS.forEach((k) => {
    if (!stands[k]) return;
    const s = layStand(stands[k]);
    const f = SIDE[k];
    s.gap = GAP[k];
    s.front = f.base + GAP[k];
    s.r = f.r;
    s.o = f.o;
    s.L = f.full * s.len;
    out[k] = s;
  });
  const cs = {};
  CORNER_KEYS.forEach((ck) => {
    const [a, b] = CORNER_RUN[ck];
    if (corners?.[ck] && out[a] && out[b] && out[a].type !== "rail" && out[b].type !== "rail") cs[ck] = cornerSpec(out[a], out[b], out.east?.split && ck[1] === "e" ? out.east : null);
  });
  // Where the back of the bowl is, for the light and the cameras
  const reach = (k, base) => (out[k] ? out[k].front + out[k].dB + out[k].bow : base + 10);
  return {
    stands: out, corners: cs,
    half: [Math.max(reach("east", HALF_L), reach("west", HALF_L)), Math.max(reach("north", HALF_W), reach("south", HALF_W))],
    topY: Math.max(4, ...Object.values(out).map((s) => s.eave)),
    ...extra,
  };
}

/** Two stands meeting: as many tiers and rows as both have, so the rows run on round the bend. */
function cornerSpec(A, B, visitors = null) {
  const n = Math.min(A.rows.length, B.rows.length);
  const rows = Array.from({ length: n }, (_, i) => Math.min(A.rows[i], B.rows[i]));
  const roof = A.roof === "none" || B.roof === "none" ? "none" : A.roof === "full" && B.roof === "full" ? "full" : "partial";
  const cut = (S) => {
    const same = S.rows.length === n && S.rows.every((r, i) => r === rows[i]) && S.roof === roof;
    const q = same ? { ...S } : { ...layStand({ ...S, rows, roof, boxes: A.boxes && B.boxes }), gap: S.gap, front: S.front, r: S.r, o: S.o, L: S.L };
    q.style = A.style === B.style ? A.style : ["shell", "barrel"].includes(A.style) ? B.style : A.style;
    q.away = visitors ? [0, 1] : null;
    q.guest = false;
    q.split = !!visitors;
    if (visitors) q.awayFill = visitors.awayFill;
    q.pattern = ["crest", "halves"].includes(S.pattern) ? "solid" : S.pattern;
    return q;
  };
  return { A: cut(A), B: cut(B), full: n === A.rows.length && n === B.rows.length };
}

/** The user's own ground. */
export function specOfStadium(stadium, o = {}) {
  const stands = {};
  const crowd = o.crowd || 0, comfort = COMFORT[stadium?.seatTier] || 1;
  STAND_KEYS.forEach((k) => {
    if (stadium?.stands?.[k]) stands[k] = fromBuilder(k, stadium.stands[k], { crowd, awayFill: o.awayFill, comfort, tunnelSet: !!stadium.tunnelSet });
  });
  const lights = o.lights ?? { basic: 2, standard: 4, led: 4, elite: 4 }[stadium?.floodlights] ?? 4;
  return finishSpec(stands, stadium?.corners, {
    name: o.clubName || stadium?.name || "",
    home: (o.teamColors || []).filter(Boolean).length ? o.teamColors.filter(Boolean) : ["#C8102E", "#FFFFFF"],
    away2: o.awayColors || ["#E9ECF1", "#59636F"],
    lights, pylons: lights ? CORNER_KEYS.filter((ck) => !stadium?.corners?.[ck]) : [],
    seed: hashStr(o.clubName || stadium?.name || "home"),
    boardC: o.boardColors || null,
  });
}

/** The ground a match is played at. */
export function specOfModel(m, o = {}) {
  const stands = {};
  STAND_KEYS.forEach((k) => {
    if (m?.stands?.[k]) stands[k] = fromModel(k, m.stands[k], m);
  });
  return finishSpec(stands, m?.corners, {
    name: o.clubName || "",
    home: (o.teamColors || []).filter(Boolean).length ? o.teamColors.filter(Boolean) : [stands.north?.seat || "#C8102E", "#FFFFFF"],
    away2: o.awayColors || ["#E9ECF1", "#59636F"],
    lights: m?.floodlights || 4,
    pylons: Array.isArray(m?.pylons) ? m.pylons : CORNER_KEYS.filter((ck) => !m?.corners?.[ck]),
    skyline: m?.skyline, seed: m?.seed || 7, boardC: o.boardColors || null,
  });
}

/** A readable colour for lettering on `bg`: the one offered if it stands out, else white or near-black. */
export const readable = (c, bg) => (Math.abs(luma(c) - luma(bg)) > 0.3 ? c : luma(bg) > 0.55 ? "#141922" : "#FFFFFF");

// ── Runs: a stand, or the bend between two ───────────────────────────────────
/**
 * A run goes from s = 0 to 1 along a stand (or round a corner). `at(s, f)`
 * gives the point where f(stand) → [d, y] is on it; a corner asks both its
 * stands and blends, so anything written for a stand goes round the bend too.
 */
export const bend = (S, s) => (S.bow || 0) * (1 - (2 * s - 1) ** 2);
/** For lettering `x` metres along a stand from `s0`, on the surface f: [middle, right, up]. `way` −1: read from behind. */
export const alongRun = (run, f, s0 = 0.5, way = 1) => (x) => {
  const L = run.S.L, s = s0 + (way * x) / L, e = 0.6 / L;
  const a = run.at(s - way * e, f), b = run.at(s + way * e, f), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
  return [run.at(s, f), d.map((v) => v / l), [0, 1, 0]];
};
export function standRun(S) {
  const run = {
    S, corner: false, seg: S.bow ? 12 : 1,
    at(s, f) {
      const [d, y] = f(S, s), u = (s - 0.5) * S.L, k = S.front + d + bend(S, s);
      return [S.r[0] * u + S.o[0] * k, y, S.r[1] * u + S.o[1] * k];
    },
    /** The way its people look: towards the pitch. */
    face(s) {
      const g = (S.bow * -4 * (2 * s - 1)) / S.L; // slope of the bow
      const x = -S.o[0] + S.r[0] * g, z = -S.o[1] + S.r[1] * g, l = Math.hypot(x, z);
      return [x / l, z / l];
    },
    len: () => S.L,
  };
  return run;
}
/**
 * Where the players come out: { side, u (along the stand from its middle),
 * x, z, o: [x, z] the way in }, or null at a ground without a tunnel (they
 * come up off the benches). In an end stand it's beside the goal.
 */
export function tunnelOf(spec) {
  const S = Object.values(spec.stands).find((s) => s.tunnel && s.type !== "rail");
  if (!S) return null;
  const end = S.side === "east" || S.side === "west", u = end ? (S.side === "east" ? 1 : -1) * Math.min(15, S.L / 2 - 4) : 0;
  const s = u / S.L + 0.5, k = S.front + bend(S, s) - 0.25;
  return { side: S.side, u, x: S.r[0] * u + S.o[0] * k, z: S.r[1] * u + S.o[1] * k, o: S.o };
}
/**
 * The spots a scene (engine/scenes.js) needs at this ground, in match
 * coordinates: the tunnel, the benches, the boards behind each goal and
 * where each side's fans are.
 */
export function placesOf(spec) {
  const P = (x, z) => ({ x: x + HALF_L, y: z + HALF_W }), t = tunnelOf(spec);
  const board = (k) => {
    const S = spec.stands[k], s = S ? 8 / S.L + 0.5 : 0.5, d = S ? S.front + bend(S, s) - 1.15 + 0.2 : HALF_L + 5.4 - 1.15 + 0.2;
    return (k === "east" ? 1 : -1) * d + HALF_L;
  };
  // The visitors' own part of the ground, and the biggest stand without them for the home side
  const inFront = (S, s) => {
    const p = standRun(S).at(s, () => [0, 0]);
    return P(p[0], p[2]);
  };
  const guests = Object.values(spec.stands).find((S) => S.away && S.guest) || Object.values(spec.stands).find((S) => S.away);
  const mine = Object.values(spec.stands).filter((S) => S !== guests && S.side !== "south").sort((a, b) => b.L * b.rows.reduce((x, y) => x + y, 0) - a.L * a.rows.reduce((x, y) => x + y, 0))[0];
  return {
    tunnel: t && { ...P(t.x, t.z), ox: t.o[0], oy: t.o[1] },
    benches: { home: P(-13.5, HALF_W + 5.4), away: P(13.5, HALF_W + 5.4) },
    boards: { 1: board("east"), "-1": board("west") },
    fans: { home: mine ? inFront(mine, 0.5) : P(0, -HALF_W - 5), away: guests ? inFront(guests, (guests.away[0] + guests.away[1]) / 2) : P(30, HALF_W + 5) },
  };
}
const CENTRE = { nw: [-HALF_L, -HALF_W], ne: [HALF_L, -HALF_W], se: [HALF_L, HALF_W], sw: [-HALF_L, HALF_W] };
export function cornerRun(ck, C) {
  const [cx, cz] = CENTRE[ck], { A, B } = C;
  const oa = A.o, ob = B.o;
  const run = {
    S: A, B, corner: true, seg: 12, ck,
    at(s, f) {
      const a = f(A, s), b = f(B, s), th = (s * Math.PI) / 2, e = s * s * (3 - 2 * s);
      const p = Math.cos(th) * (A.gap + a[0]), q = Math.sin(th) * (B.gap + b[0]);
      return [cx + oa[0] * p + ob[0] * q, a[1] + (b[1] - a[1]) * e, cz + oa[1] * p + ob[1] * q];
    },
    face(s) {
      const th = (s * Math.PI) / 2;
      const x = -(oa[0] * Math.cos(th) + ob[0] * Math.sin(th)), z = -(oa[1] * Math.cos(th) + ob[1] * Math.sin(th));
      return [x, z];
    },
    len: (d) => (Math.PI / 2) * ((A.gap + B.gap) / 2 + d) * 0.99,
  };
  return run;
}
