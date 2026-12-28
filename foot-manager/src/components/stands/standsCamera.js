/**
 * standsCamera.js — the match seen from a seat in the stands.
 *
 * Pure geometry (no React) so it can be memoised and checked in Node:
 *   - SEATS: which seats the ground offers (only stands / corners that are built)
 *   - CAMERA: a panoramic projection from the seat. Horizontal is an angle
 *     (a cylinder round the viewer), vertical a true perspective, so panning
 *     the finished picture left / right is the same as turning your head.
 *     The stadium is projected ONCE per seat into a wide canvas; following
 *     the ball is then only a 2D translate + scale of that canvas.
 *   - BACKDROP: the ground model (components/match/stadiumModel.js: the
 *     user's own build, or a generated ground for other clubs) turned into
 *     SVG draw ops — pitch, boards, stands, tiers, roofs, crest, press box,
 *     corners and floodlights — painted far to near.
 *   - FOLLOW: eased pan / zoom that keeps the ball in shot without jitter.
 *
 * World: x 0..105 along the pitch (west → east), y 0..68 (north → south), z up, metres.
 */
import { PITCH_L, PITCH_W } from "../../engine/choreographer";
import { STAND_DEFS } from "../../utils/groundBuilder";
import { standProfile, standRoof, standDeckZ, STAND_GAP as F, crestCentres, mix, cornerCrowd } from "../match/stadiumModel";

const SIDES = ["north", "east", "south", "west"];
const CORNER_STANDS = { nw: ["north", "west"], ne: ["north", "east"], se: ["south", "east"], sw: ["south", "west"] };
const CORNER_NAMES = { nw: "North-West", ne: "North-East", se: "South-East", sw: "South-West" };
/** Seats in order round the ground: the right arrow moves you to your right. */
export const SEAT_ORDER = ["south", "se", "east", "ne", "north", "nw", "west", "sw"];
const CENTRE = [PITCH_L / 2, PITCH_W / 2, 0];
const WALL = "#8A4B38";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shade = (hex, f) => (f < 0 ? mix(hex, "#000000", -f) : mix(hex, "#FFFFFF", f));
function makeRand(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Seats ────────────────────────────────────────────────────────────────────
/** Is this corner actually built (and drawn: both its neighbours stand)? */
const cornerBuilt = (model, ck) => {
  const [a, b] = CORNER_STANDS[ck];
  return !!(model?.corners?.[ck] && model?.stands?.[a] && model?.stands?.[b]);
};

/**
 * The seats this ground offers, in order round it. Sides and ends only where
 * a stand is built, corners only where a corner stand is.
 * @returns [{ id, kind: "side"|"end"|"corner", label, sub }]
 */
export function availableSeats(model, standNames = null) {
  const stands = model?.stands || {};
  const out = [];
  SEAT_ORDER.forEach((id) => {
    if (id.length === 2) {
      if (cornerBuilt(model, id)) out.push({ id, kind: "corner", label: `${CORNER_NAMES[id]} corner`, sub: "Corner seat" });
      return;
    }
    if (!stands[id]) return;
    // The whole stand shut for building work: nobody sits there (you can still see it, empty)
    if ((stands[id].closed || 0) >= 1) return;
    const end = id === "east" || id === "west";
    const part = (stands[id].closed || 0) > 0;
    out.push({ id, kind: end ? "end" : "side", label: standNames?.[id] || STAND_DEFS[id]?.name || id, sub: `${end ? "Behind the goal" : "Halfway line"}${part ? " · part closed for works" : ""}` });
  });
  // Nothing built at all: you watch from the touchline
  if (!out.length) out.push({ id: "pitchside", kind: "side", label: "Pitchside", sub: "On the touchline" });
  return out;
}

/** Stands shut for building work (no seats there this match): [{ id, label }] */
export function closedStands(model, standNames = null) {
  const stands = model?.stands || {};
  return SEAT_ORDER.filter((id) => id.length !== 2 && stands[id] && (stands[id].closed || 0) >= 1).map((id) => ({ id, label: standNames?.[id] || STAND_DEFS[id]?.name || id }));
}

/** Next / previous seat (dir +1 = to your right). */
export function cycleSeat(seats, id, dir) {
  if (!seats.length) return id;
  const i = Math.max(0, seats.findIndex((s) => s.id === id));
  return seats[(i + dir + seats.length) % seats.length].id;
}

/** Where on a stand's lower tier the seat is: d back from the front, eye height z. */
function seatSpot(st) {
  const pr = standProfile(st, 1);
  const t = pr.tiers[0] || { d0: 0, d1: 4, z0: 1, z1: 3 };
  const v = 0.6;
  const d = t.d0 + (t.d1 - t.d0) * v;
  const z = Math.max(2.6, t.z0 + (t.z1 - t.z0) * v + 1.25);
  return { d, z, pr };
}

/** A corner copies its SHORTER neighbour (same tiers and height all the way
 *  round), like the corners on the ground view; the taller stand's side wall
 *  shows above it. */
function cornerStand(model, ck) {
  const [a, b] = CORNER_STANDS[ck];
  const sa = model.stands[a];
  const sb = model.stands[b];
  return standProfile(sa, 1).zTop <= standProfile(sb, 1).zTop ? sa : sb;
}

/** Eye position and where the seat looks (the centre spot). */
export function seatEye(model, seatId) {
  const stands = model?.stands || {};
  if (seatId && seatId.length === 2 && cornerBuilt(model, seatId)) {
    const { d, z } = seatSpot(cornerStand(model, seatId));
    const cx = seatId[1] === "w" ? -F : PITCH_L + F;
    const cy = seatId[0] === "n" ? -F : PITCH_W + F;
    const dx = seatId[1] === "w" ? -1 : 1;
    const dy = seatId[0] === "n" ? -1 : 1;
    return { eye: [cx + dx * d * Math.SQRT1_2, cy + dy * d * Math.SQRT1_2, z], target: CENTRE };
  }
  const st = stands[seatId];
  if (!st) return { eye: [PITCH_L / 2, PITCH_W + F + 1.5, 2.6], target: CENTRE };
  const { d, z } = seatSpot(st);
  const eye =
    seatId === "north" ? [PITCH_L / 2, -F - d, z]
    : seatId === "south" ? [PITCH_L / 2, PITCH_W + F + d, z]
    : seatId === "west" ? [-F - d, PITCH_W / 2, z]
    : [PITCH_L + F + d, PITCH_W / 2, z];
  return { eye, target: CENTRE };
}

// ── Camera ───────────────────────────────────────────────────────────────────
/**
 * Panoramic projector from `eye` facing `target`. P(x, y, z) → { x, y, s, depth }
 * (s = pixels per metre there) or null behind the viewer. f = pixels per radian.
 */
export function makeSeatProjector(eye, target, { f = 300, cx = 0, cy = 0, near = 0.6 } = {}) {
  let hx = target[0] - eye[0];
  let hy = target[1] - eye[1];
  const hl = Math.hypot(hx, hy) || 1;
  hx /= hl;
  hy /= hl;
  const fwd = (x, y) => (x - eye[0]) * hx + (y - eye[1]) * hy;
  const P = (x, y, z = 0) => {
    const dx = x - eye[0];
    const dy = y - eye[1];
    const fw = dx * hx + dy * hy;
    if (fw < near) return null;
    const rt = -dx * hy + dy * hx;
    const rho = Math.hypot(fw, rt);
    return { x: cx + f * Math.atan2(rt, fw), y: cy - (f * (z - eye[2])) / rho, s: f / rho, depth: rho };
  };
  P.fwd = fwd;
  P.near = near;
  P.f = f;
  return P;
}

/** Points worth keeping in shot when sizing the canvas: the pitch, every stand's top. */
function framingPoints(model) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const x = (PITCH_L * i) / 8;
    pts.push([x, 0, 0], [x, PITCH_W, 0]);
  }
  for (let i = 1; i < 6; i++) pts.push([0, (PITCH_W * i) / 6, 0], [PITCH_L, (PITCH_W * i) / 6, 0]);
  const tops = [];
  SIDES.forEach((k) => {
    const st = model?.stands?.[k];
    if (!st) return;
    const pr = standProfile(st, 1);
    const rg = standRoof(st, pr, 1);
    const surf = surfFor(k, spanFor(k, model?.corners || {}));
    const z = rg ? rg.zBack + 1.6 : pr.zTop + 2;
    [0.1, 0.5, 0.9].forEach((u) => tops.push(surf(u, rg ? rg.dFront : pr.dBack, z), surf(u, pr.dBack, z)));
  });
  return { pitch: pts, tops };
}

/**
 * Camera for a seat sized to a W × H viewport: the panoramic canvas (cw × ch)
 * holds the whole pitch and the stands' roofs; the viewport shows ~`fov`
 * radians of it at zoom 1.
 */
/** Players are drawn a little larger than life (2.3 m) so they read at phone size, as in TV football games. */
export const FIGURE_H = 2.3;
/** Zoom range of the follow camera (1 = the canvas at its projected size). */
export const ZOOM_MIN = 1.1;
export const ZOOM_MAX = 2.4;

export function buildSeatCamera(model, seatId, W, H, { fov = 0.8 } = {}) {
  const { eye, target } = seatEye(model, seatId);
  const f = Math.max(60, W / fov);
  const raw = makeSeatProjector(eye, target, { f });
  const fr = framingPoints(model);
  const pp = fr.pitch.map((p) => raw(p[0], p[1], p[2])).filter(Boolean);
  const tp = fr.tops.map((p) => raw(p[0], p[1], p[2])).filter(Boolean);
  const lim = f * 1.5; // never wider than ~86° either side
  let x0 = clamp(Math.min(...pp.map((p) => p.x)) - f * 0.1, -lim, 0);
  let x1 = clamp(Math.max(...pp.map((p) => p.x)) + f * 0.1, 0, lim);
  if (x1 - x0 < W) {
    const pad = (W - (x1 - x0)) / 2;
    x0 -= pad;
    x1 += pad;
  }
  const yBottom = Math.max(...pp.map((p) => p.y)) + f * 0.07;
  const yTops = [...tp.map((p) => p.y), Math.min(...pp.map((p) => p.y)) - f * 0.12];
  let yTop = Math.max(-f * 0.6, Math.min(...yTops) - f * 0.05);
  if (yBottom - yTop < H) yTop = yBottom - H;
  const cw = Math.round(x1 - x0);
  const ch = Math.round(yBottom - yTop);
  const P = makeSeatProjector(eye, target, { f, cx: -x0, cy: -yTop });
  const centre = P(CENTRE[0], CENTRE[1], 0);
  return { seat: seatId, eye, target, f, cw, ch, P, centreDepth: centre ? centre.depth : 50, W, H };
}

// ── Following the ball ───────────────────────────────────────────────────────
/** Where the camera wants to be: the ball (on the ground) and a zoom — tighter when it's far away. */
export function followTarget(cam, ball) {
  // A ball without finite coordinates aims at the centre spot: a NaN here would
  // stick in the eased follow state and reach the canvas transform (iOS throws
  // on a NaN layer position).
  const ok = (q) => q && Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.depth);
  const pb = ball && cam.P(ball.x, ball.y, 0);
  const pc = cam.P(CENTRE[0], CENTRE[1], 0);
  const p = ok(pb) ? pb : ok(pc) ? pc : { x: cam.cw / 2, y: cam.ch / 2, depth: cam.centreDepth };
  const ratio = p.depth / Math.max(1, cam.centreDepth);
  return { x: p.x, y: p.y, zoom: clamp(ZOOM_MIN + (ratio - 0.6) * 0.6, ZOOM_MIN, ZOOM_MAX) };
}

/** Ease `state` ({ x, y, zoom, init }) towards a follow target. Frame-rate independent. */
export function stepFollow(state, tgt, dt) {
  if (!state.init) {
    state.x = tgt.x;
    state.y = tgt.y;
    state.zoom = tgt.zoom;
    state.init = true;
    return state;
  }
  const kp = 1 - Math.exp(-Math.max(0, dt) * 2.6);
  const kz = 1 - Math.exp(-Math.max(0, dt) * 1.1);
  state.x += (tgt.x - state.x) * kp;
  state.y += (tgt.y - state.y) * kp;
  state.zoom += (tgt.zoom - state.zoom) * kz;
  return state;
}

export const AIM_Y = 0.56; // the ball sits a touch below the middle of the shot

/**
 * The canvas transform that puts the look point at the middle of the W × H
 * viewport (RN / CSS order: translate then scale, about the canvas centre),
 * clamped so the canvas always covers the viewport.
 */
export function followTransform(cam, look, W, H) {
  const s = clamp(look.zoom || 1, 1, ZOOM_MAX);
  const Cx = cam.cw / 2;
  const Cy = cam.ch / 2;
  let tx = W / 2 - Cx - s * (look.x - Cx);
  let ty = H * AIM_Y - Cy - s * (look.y - Cy);
  // left edge (Cx + tx - s*Cx) ≤ 0, right edge (Cx + tx + s*Cx) ≥ W
  tx = clamp(tx, W - Cx - s * Cx, s * Cx - Cx);
  ty = clamp(ty, H - Cy - s * Cy, s * Cy - Cy);
  return { tx, ty, scale: s };
}

/** Canvas point → viewport point under a followTransform. */
export const toScreen = (cam, tf, p) => ({ x: cam.cw / 2 + tf.tx + tf.scale * (p.x - cam.cw / 2), y: cam.ch / 2 + tf.ty + tf.scale * (p.y - cam.ch / 2) });

/**
 * Players, referee and ball for one frame, far to near.
 * entries: [{ id, x, y, side, gk, down }] → [{ ...entry, x, y, s, depth }] (canvas coords)
 */
export function projectFrame(cam, entries, ball) {
  const out = [];
  (entries || []).forEach((e) => {
    const p = cam.P(e.x, e.y, 0);
    if (p) out.push({ ...e, wx: e.x, wy: e.y, x: p.x, y: p.y, s: p.s, depth: p.depth });
  });
  out.sort((a, b) => b.depth - a.depth);
  let b = null;
  if (ball) {
    const g = cam.P(ball.x, ball.y, 0);
    const a = cam.P(ball.x, ball.y, Math.max(0, ball.z || 0) + 0.11);
    if (g && a) b = { gx: g.x, gy: g.y, x: a.x, y: a.y, s: g.s, depth: g.depth };
  }
  return { figures: out, ball: b };
}

// ── Geometry helpers ─────────────────────────────────────────────────────────
/** Surface of a straight stand: u along it, d back from the front, z up → world. */
function surfFor(side, span) {
  const [a, b] = span;
  if (side === "north") return (u, d, z) => [a + (b - a) * u, -F - d, z];
  if (side === "south") return (u, d, z) => [a + (b - a) * u, PITCH_W + F + d, z];
  if (side === "west") return (u, d, z) => [-F - d, a + (b - a) * u, z];
  return (u, d, z) => [PITCH_L + F + d, a + (b - a) * u, z];
}
function spanFor(side, corners) {
  if (side === "north") return [corners.nw ? -F : -1.5, corners.ne ? PITCH_L + F : PITCH_L + 1.5];
  if (side === "south") return [corners.sw ? -F : -1.5, corners.se ? PITCH_L + F : PITCH_L + 1.5];
  if (side === "west") return [corners.nw ? -F : -1.5, corners.sw ? PITCH_W + F : PITCH_W + 1.5];
  return [corners.ne ? -F : -1.5, corners.se ? PITCH_W + F : PITCH_W + 1.5];
}
/** Corner arc surface, scaled from one neighbour's profile to the other's. */
function cornerSurf(ck, blend) {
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

/** Keep the part of a world polygon in front of the viewer (fwd ≥ near). */
export function clipPoly(pts, fwd, near) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const fa = fwd(a[0], a[1]) - near;
    const fb = fwd(b[0], b[1]) - near;
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out;
}

const STEP = 5; // metres between samples on long edges (straight lines bend on the panorama)
const STEP_PX = 22; // …and never more than this many pixels apart on screen
function subdivide(pts, closed, proj) {
  const out = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const pa = proj(a);
    const pb = proj(b);
    const px = pa && pb ? Math.hypot(pb.x - pa.x, pb.y - pa.y) / STEP_PX : 0;
    const k = clamp(Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / STEP, px)), 1, 48);
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k, a[2] + ((b[2] - a[2]) * j) / k]);
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}
const fmt = (pts) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

/**
 * Draw-op writer for one camera. Ops (the same shapes MatchPitch draws):
 *   { t: "poly", pts, fill, stroke?, sw?, op?, tag? } | { t: "pl", pts, stroke, sw, dash?, op?, tag? }
 *   | { t: "circle", cx, cy, r, fill, op? } | { t: "rect", x, y, w, h, fill, op? }
 */
function writer(cam) {
  const P = cam.P;
  const proj = (w) => P(w[0], w[1], w[2]);
  const poly = (out, world, fill, extra = {}) => {
    const c = clipPoly(world, P.fwd, P.near + 0.05);
    if (c.length < 3) return null;
    const pts = subdivide(c, true, proj).map(proj).filter(Boolean);
    if (pts.length < 3) return null;
    const op = { t: "poly", pts: fmt(pts), fill, ...extra };
    out.push(op);
    return op;
  };
  const line = (out, world, stroke, sw, extra = {}) => {
    // split where the line passes behind the viewer
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const pts = subdivide(run, false, proj).map(proj).filter(Boolean);
        if (pts.length >= 2) out.push({ t: "pl", pts: fmt(pts), stroke, sw, ...extra });
      }
      run = [];
    };
    world.forEach((w) => {
      if (P.fwd(w[0], w[1]) >= P.near + 0.05) run.push(w);
      else flush();
    });
    flush();
  };
  return { P, proj, poly, line };
}

function dashFor(R, coverage, unit) {
  if (coverage >= 0.96) return null;
  if (coverage <= 0.02) return "0.1,9999";
  const out = [];
  for (let i = 0; i < 8; i++) {
    const dash = unit * (1 + Math.floor(R() * 3));
    const gap = Math.max(unit * 0.3, dash * (1 / coverage - 1) * (0.4 + R() * 1.2));
    out.push(dash.toFixed(1), gap.toFixed(1));
  }
  return out.join(",");
}

// ── Backdrop ─────────────────────────────────────────────────────────────────
/**
 * Everything that doesn't move, projected for one seat.
 * @returns {{ back: Op[], fg: Op[], stands: string[] }}
 *   back = ground, pitch, boards, the other stands / corners, floodlights (behind the players)
 *   fg   = the rows of your own stand in front of you (over the players' feet)
 */
export function buildBackdrop(model, cam, { homeColor = "#00B36E", awayColor = "#E63946", pitchQuality = 2, boardColors = null, surface = null } = {}) {
  const Wr = writer(cam);
  const { P, poly, line } = Wr;
  const R = makeRand((model?.seed || 1) * 31 + 5);
  const stands = model?.stands || {};
  const corners = model?.corners || {};
  const seat = cam.seat;
  const back = [];
  const fg = [];
  const drawn = [];

  // Ground round the stadium, then the grass
  poly(back, [[-90, -90, 0], [PITCH_L + 90, -90, 0], [PITCH_L + 90, PITCH_W + 90, 0], [-90, PITCH_W + 90, 0]], "#0A101B");
  const grassA = pitchQuality >= 3 ? "#228043" : pitchQuality === 2 ? "#1D743C" : "#1A6434";
  const grassB = pitchQuality >= 3 ? "#186A33" : "#14532A";
  poly(back, [[-F, -F, 0], [PITCH_L + F, -F, 0], [PITCH_L + F, PITCH_W + F, 0], [-F, PITCH_W + F, 0]], grassB);
  poly(back, [[0, 0, 0], [PITCH_L, 0, 0], [PITCH_L, PITCH_W, 0], [0, PITCH_W, 0]], grassA);
  const nStripe = 14;
  for (let i = 0; i < nStripe; i += 2) {
    const x0 = (PITCH_L / nStripe) * i;
    const x1 = (PITCH_L / nStripe) * (i + 1);
    poly(back, [[x0, 0, 0], [x1, 0, 0], [x1, PITCH_W, 0], [x0, PITCH_W, 0]], "#FFFFFF", { op: 0.05 });
  }
  // Snow lying / water on the grass (utils/matchConditions surfaceTint)
  if (surface) poly(back, [[-F, -F, 0], [PITCH_L + F, -F, 0], [PITCH_L + F, PITCH_W + F, 0], [-F, PITCH_W + F, 0]], surface.fill, { op: surface.opacity });
  // Markings
  const LC = "rgba(255,255,255,0.8)";
  const lw = 1.1;
  const circle = (cx, cy, r, a0 = 0, a1 = Math.PI * 2, n = 32) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(a0 + ((a1 - a0) * i) / n) * r, cy + Math.sin(a0 + ((a1 - a0) * i) / n) * r, 0]);
  line(back, [[0, 0, 0], [PITCH_L, 0, 0], [PITCH_L, PITCH_W, 0], [0, PITCH_W, 0], [0, 0, 0]], LC, lw);
  line(back, [[PITCH_L / 2, 0, 0], [PITCH_L / 2, PITCH_W, 0]], LC, lw);
  line(back, circle(PITCH_L / 2, PITCH_W / 2, 9.15), LC, lw);
  [0, PITCH_L].forEach((gx) => {
    const d = gx === 0 ? 1 : -1;
    line(back, [[gx, 13.84, 0], [gx + d * 16.5, 13.84, 0], [gx + d * 16.5, 54.16, 0], [gx, 54.16, 0]], LC, lw);
    line(back, [[gx, 24.84, 0], [gx + d * 5.5, 24.84, 0], [gx + d * 5.5, 43.16, 0], [gx, 43.16, 0]], LC, lw);
    const a = Math.acos(5.5 / 9.15);
    line(back, gx === 0 ? circle(11, 34, 9.15, -a, a, 12) : circle(94, 34, 9.15, Math.PI - a, Math.PI + a, 12), LC, lw);
  });
  [[PITCH_L / 2, PITCH_W / 2], [11, 34], [94, 34]].forEach(([x, y]) => {
    const p = P(x, y, 0);
    if (p) back.push({ t: "circle", cx: p.x, cy: p.y, r: Math.max(0.8, p.s * 0.11), fill: "#FFFFFF" });
  });
  // Goals: net, posts and bar
  [0, PITCH_L].forEach((gx) => {
    const bx = gx === 0 ? -2 : PITCH_L + 2;
    const y1 = 30.34;
    const y2 = 37.66;
    const h = 2.44;
    poly(back, [[bx, y1, 0], [bx, y2, 0], [bx, y2, h * 0.7], [bx, y1, h * 0.7]], "#FFFFFF", { op: 0.1, stroke: "rgba(255,255,255,0.35)", sw: 0.5 });
    poly(back, [[gx, y1, h], [gx, y2, h], [bx, y2, h * 0.7], [bx, y1, h * 0.7]], "#FFFFFF", { op: 0.08 });
    [y1, y2].forEach((y) => poly(back, [[gx, y, 0], [gx, y, h], [bx, y, h * 0.7], [bx, y, 0]], "#FFFFFF", { op: 0.07 }));
    const g = P(gx, PITCH_W / 2, 0);
    const pw = Math.max(1, (g ? g.s : 4) * 0.14);
    line(back, [[gx, y1, 0], [gx, y1, h], [gx, y2, h], [gx, y2, 0]], "#FFFFFF", pw);
  });

  // Advertising boards round the pitch; the side(s) between you and the pitch go in front
  const nearSides = new Set(seat?.length === 2 ? [{ n: "north", s: "south" }[seat[0]], { w: "west", e: "east" }[seat[1]]] : [seat]);
  let bi = 0;
  const board = (side, a, b) => {
    const out = nearSides.has(side) ? fg : back;
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
    for (let i = 0; i < n; i++) {
      const p0 = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      const p1 = [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n];
      const c = boardColors?.length ? boardColors[bi % boardColors.length] : bi % 2 ? homeColor : "#1C2942";
      bi++;
      poly(out, [[p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], 0.9], [p0[0], p0[1], 0.9]], c, { op: 0.92 });
    }
  };
  board("north", [-2, -1.5], [PITCH_L + 2, -1.5]);
  board("south", [-2, PITCH_W + 1.5], [PITCH_L + 2, PITCH_W + 1.5]);
  board("west", [-2.6, 2], [-2.6, 28]);
  board("west", [-2.6, 40], [-2.6, PITCH_W - 2]);
  board("east", [PITCH_L + 2.6, 2], [PITCH_L + 2.6, 28]);
  board("east", [PITCH_L + 2.6, 40], [PITCH_L + 2.6, PITCH_W - 2]);

  // Floodlights: pylons in the corners (a corner stand takes its pylon down), else masts behind the main stand
  const profiles = {};
  SIDES.forEach((k) => {
    if (stands[k]) profiles[k] = standProfile(stands[k], 1);
  });
  const maxBack = Math.max(4, ...Object.values(profiles).map((p) => p.dBack));
  const maxTop = Math.max(2, ...Object.values(profiles).map((p) => p.zTop));
  const pylons = Array.isArray(model?.pylons) ? model.pylons : (model?.floodlights || 2) > 2 && !model?.roofLights ? ["nw", "ne", "se", "sw"].filter((ck) => !corners[ck]) : null;
  const masts = pylons
    ? pylons.filter((ck) => /^[ns][ew]$/.test(ck)).map((ck) => {
        const bk = maxBack * 0.55 + 6;
        return [ck[1] === "w" ? -F - bk : PITCH_L + F + bk, ck[0] === "n" ? -F - bk : PITCH_W + F + bk, maxTop + 18];
      })
    : model?.roofLights
      ? []
      : [[PITCH_L * 0.22, -F - (profiles.north?.dBack || 4) - 4, Math.max(10, maxTop + 8)], [PITCH_L * 0.78, -F - (profiles.north?.dBack || 4) - 4, Math.max(10, maxTop + 8)]];
  masts.forEach(([x, y, z]) => {
    const b = P(x, y, 0);
    const t = P(x, y, z);
    if (!b || !t) return;
    back.push({ t: "line", x1: b.x, y1: b.y, x2: t.x, y2: t.y, stroke: "#3A4660", sw: Math.max(1, t.s * 0.5) });
    back.push({ t: "circle", cx: t.x, cy: t.y, r: Math.max(8, t.s * 9), fill: "url(#sglow)" });
    const w = Math.max(4, t.s * 3);
    back.push({ t: "rect", x: t.x - w / 2, y: t.y - w * 0.3, w, h: w * 0.45, fill: "#FFF7D6" });
  });

  // Stands and corners, far to near (painter's order); your own is in front of you
  const items = [];
  SIDES.forEach((k) => {
    if (!stands[k]) return;
    const surf = surfFor(k, spanFor(k, corners));
    items.push({ id: k, st: stands[k], pr: profiles[k], surf, isCorner: false, own: k === seat });
  });
  Object.keys(CORNER_STANDS).forEach((ck) => {
    if (!cornerBuilt(model, ck)) return;
    const [a, b] = CORNER_STANDS[ck];
    const st0 = cornerStand(model, ck);
    const pr = standProfile(st0, 1);
    const st = { ...st0, ...cornerCrowd(stands, ck), bigScreen: false, scoreboard: false, banners: 0, press: false, gantry: false, family: false, pattern: st0.pattern === "crest" ? "solid" : st0.pattern, roofLights: !!(stands[a].roofLights || stands[b].roofLights) };
    items.push({ id: ck, st, pr, surf: cornerSurf(ck, null), isCorner: true, own: ck === seat });
  });
  const dist = (it) => {
    const c = it.surf(0.5, it.pr.dBack * 0.5, it.pr.zTop * 0.5);
    return Math.hypot(c[0] - cam.eye[0], c[1] - cam.eye[1]);
  };
  items.sort((a, b) => dist(b) - dist(a));
  items.forEach((it) => {
    if (it.own) {
      ownRows(fg, it, Wr, cam, R, homeColor);
      return;
    }
    drawn.push(it.id);
    const faces = it.isCorner
      ? []
      : [0, 1].filter((u) => {
          const ck = endCorner(it.id, u);
          if (!cornerBuilt(model, ck)) return true;
          return it.pr.zTop > standProfile(cornerStand(model, ck), 1).zTop + 0.5; // taller than the corner: its side shows
        });
    drawStand(back, it, Wr, cam, R, { homeColor, awayColor, model, faces });
  });
  return { back, fg, stands: drawn };
}

/** Which corner sits at each end (u = 0 / 1) of a stand. */
function endCorner(side, u) {
  if (side === "north") return u ? "ne" : "nw";
  if (side === "south") return u ? "se" : "sw";
  if (side === "west") return u ? "sw" : "nw";
  return u ? "se" : "ne";
}

/** One stand (or corner) seen from across the ground. */
function drawStand(out, it, Wr, cam, R, { homeColor, awayColor, model, faces }) {
  const { st, pr, surf, isCorner, id } = it;
  const { poly, line, proj } = Wr;
  const K = isCorner ? 6 : 1;
  const tag = { stand: id };
  const seat = st.seatColor || "#3A4660";
  const seat2 = st.seatColor2 || "#FFFFFF";
  const deckBase = pr.type === "terrace" ? "#6E737C" : pr.type === "rail" ? "#4C525B" : seat;
  const wall = st.wall || WALL;
  const quad = (u0, u1, d0, z0, d1, z1) => {
    const n = Math.max(1, Math.round(K * (u1 - u0)));
    const a = [];
    const b = [];
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      a.push(surf(u, d0, z0));
      b.push(surf(u, d1, z1));
    }
    return [...a, ...b.reverse()];
  };
  const along = (d, z, u0 = 0, u1 = 1) => {
    const n = Math.max(1, Math.round(K * 2 * (u1 - u0)));
    return Array.from({ length: n + 1 }, (_, i) => surf(u0 + ((u1 - u0) * i) / n, d, z));
  };
  const mid = proj(surf(0.5, pr.dBack * 0.5, pr.zTop * 0.5)) || { s: 3 };

  const t0 = pr.tiers[0];
  poly(out, quad(0, 1, 0, 0, 0, t0.z0), "#141C2B", { tag: { ...tag, part: "front" } });
  pr.tiers.forEach((t, ti) => {
    if (ti > 0) {
      const zLow = standDeckZ({ tiers: pr.tiers.slice(0, ti) }, t.d0);
      const fz0 = Math.min(zLow, t.z0 - 0.5);
      const boxes = st.boxes && ti === 1;
      poly(out, quad(0, 1, t.d0, fz0, t.d0, t.z0), boxes ? "#1B2C44" : st.fasciaColor || "#1E2533", { tag: { ...tag, part: "fascia" } });
      if (boxes) line(out, along(t.d0, (fz0 + t.z0) / 2), "#FFE3A0", Math.max(1, mid.s * 0.5), { dash: "3,2", op: 0.8 });
    }
    poly(out, quad(0, 1, t.d0, t.z0, t.d1, t.z1), deckBase, { tag: { ...tag, part: "deck", tier: ti } });
    const band = (v0, v1, u0, u1, c, extra = {}) =>
      poly(out, quad(u0, u1, t.d0 + (t.d1 - t.d0) * v0, t.z0 + (t.z1 - t.z0) * v0, t.d0 + (t.d1 - t.d0) * v1, t.z0 + (t.z1 - t.z0) * v1), c, extra);
    const pat = pr.type === "seats" ? st.pattern || "solid" : "solid";
    const vr = Math.max(1, Math.min(t.rows, pr.type === "rail" ? t.rows : 8));
    const us = (n) => Array.from({ length: n }, (_, i) => [i / n, (i + 1) / n]);
    if (pat === "stripes") us(isCorner ? 4 : 10).forEach(([a, b], i) => i % 2 && band(0, 1, a, b, seat2));
    else if (pat === "halves") band(0, 1, 0.5, 1, seat2);
    else if (pat === "checker") us(isCorner ? 3 : 8).forEach(([a, b], i) => [0, 1, 2].forEach((j) => (i + j) % 2 && band(j / 3, (j + 1) / 3, a, b, seat2)));
    else if (pat === "hoops") for (let r = 1; r < vr; r += 2) band(r / vr, (r + 1) / vr, 0, 1, seat2);
    else if (pat === "gradient") for (let r = 0; r < vr; r++) band(r / vr, (r + 1) / vr, 0, 1, mix(seat, seat2, r / Math.max(1, vr - 1)));
    if (ti === 0 && st.family && !isCorner) band(0, 1, 0, 0.22, "#F4C430");
    if (ti === 0 && st.away && !st.split && !isCorner) band(0, 1, st.away[0], st.away[1], mix(seat, "#D7263D", 0.5));
    // The crest in the seats — either side of a press box, mirrored about it
    if (ti === 0 && pat === "crest" && !isCorner) {
      const shield = [[-1, 0], [1, 0], [1, 0.55], [0.7, 0.84], [0, 1], [-0.7, 0.84], [-1, 0.55]];
      crestCentres(!!st.press).forEach((m) => {
        const at = (x, y) => {
          const v = 0.92 - y * 0.82;
          return surf(m + x * 0.06, t.d0 + (t.d1 - t.d0) * v, t.z0 + (t.z1 - t.z0) * v + 0.05);
        };
        poly(out, shield.map(([x, y]) => at(x, y)), seat2, { stroke: shade(seat2, -0.4), sw: 0.6, tag: { ...tag, part: "crest", u: m } });
        poly(out, shield.map(([x, y]) => at(x * 0.72, 0.12 + y * 0.76)), homeColor, { tag: { ...tag, part: "crestInner", u: m } });
        poly(out, [[-0.72, 0.35], [0.72, 0.35], [0.72, 0.5], [-0.72, 0.5]].map(([x, y]) => at(x, y)), seat2, { op: 0.9 });
      });
    }
    // Crowd: dashed rows, thinner where the stand's emptier
    const fill = clamp(st.fill ?? 0.8, 0, 1);
    for (let r = 0; r < vr; r++) {
      const v = (r + 0.5) / vr;
      const d = t.d0 + (t.d1 - t.d0) * v;
      const z = t.z0 + (t.z1 - t.z0) * v + 0.45;
      const a = proj(surf(0.5, d - (t.d1 - t.d0) / vr / 2, z - (t.z1 - t.z0) / vr / 2));
      const b = proj(surf(0.5, d + (t.d1 - t.d0) / vr / 2, z + (t.z1 - t.z0) / vr / 2));
      const sw = a && b ? clamp(Math.hypot(a.x - b.x, a.y - b.y) * 0.8, 0.6, 7) : 1;
      const unit = Math.max(0.8, (a ? a.s : 3) * 0.45);
      const secs = st.away && (st.split || (ti === 0 && !isCorner)) ? [[0, st.away[0], false], [st.away[0], st.away[1], true], [st.away[1], 1, false]] : [[0, 1, false]];
      secs.forEach(([u0, u1, isAway]) => {
        if (u1 - u0 < 0.01) return;
        const pts = along(d, z, u0, u1);
        if (isAway) {
          line(out, pts, awayColor, sw, { dash: dashFor(R, clamp(st.awayFill ?? 0.5, 0, 1) * 0.8, unit) });
          return;
        }
        line(out, pts, homeColor, sw, { dash: dashFor(R, fill * 0.62, unit) });
        line(out, pts, R() < 0.5 ? "#E8E8E8" : "#1B2230", sw, { dash: dashFor(R, fill * 0.4, unit), op: 0.9 });
      });
    }
    if (pr.type === "rail") line(out, along(0.15, 1.1), "#C9D2E3", 1, { op: 0.9 });
    // Press box: a glass box of desks in the front rows at halfway
    if (ti === 0 && st.press && !isCorner) {
      const dA = t.d0 + (t.d1 - t.d0) * 0.05;
      const zA = t.z0 + (t.z1 - t.z0) * 0.05;
      const zB = t.z0 + (t.z1 - t.z0) * 0.4 + 1.2;
      poly(out, quad(0.44, 0.56, dA, zA, dA, zB), "#2B3240", { tag: { ...tag, part: "press" } });
      poly(out, quad(0.445, 0.555, dA - 0.05, zA + 0.35, dA - 0.05, zB - 0.25), "#BFE0FF", { op: 0.9 });
    }
  });
  // The top of the stand's shell above the back row
  poly(out, quad(0, 1, pr.dBack, pr.zTop, pr.dBack, pr.zTop + 2), shade(wall, -0.25), { tag: { ...tag, part: "back" } });

  // Roof
  const rg = standRoof(st, pr, 1);
  if (rg) {
    const roofC = st.roofColor || "#8E99AB";
    const style = st.roofStyle || "columns";
    pr.tiers.forEach((t) => {
      const d0 = Math.max(t.d0, rg.dFront);
      if (d0 < t.d1) poly(out, quad(0, 1, d0, standDeckZ({ tiers: [t] }, d0) + 0.5, t.d1, t.z1 + 0.5), "#000000", { op: rg.full ? 0.2 : 0.26 });
    });
    const rise = (u) => 1.2 + (style === "barrel" && !isCorner ? 2.6 * Math.sin(Math.PI * u) : 0) + (style === "shell" && !isCorner ? 1.6 * Math.sin(Math.PI * u) : 0);
    const n = style === "barrel" || style === "shell" || isCorner ? 10 : 4;
    const backEdge = [];
    const frontEdge = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      backEdge.push(surf(u, pr.dBack + 0.4, rg.zBack));
      frontEdge.push(surf(u, rg.dFront, rg.zBack + rise(u)));
    }
    poly(out, [...backEdge, ...frontEdge.slice().reverse()], shade(roofC, -0.32), { stroke: shade(roofC, -0.5), sw: 0.6, tag: { ...tag, part: "roof" } });
    const edgeW = clamp(mid.s * (style === "goalpost" ? 1.2 : style === "shell" ? 0.9 : 0.6), 1, 8);
    line(out, frontEdge, st.fasciaColor || "#1E2533", edgeW + 1);
    line(out, frontEdge, roofC, edgeW, { tag: { ...tag, part: "roofEdge" } });
    if (model?.roofLights || st.roofLights) {
      line(out, frontEdge, "#E9F4FF", edgeW + 5, { op: 0.25 });
      line(out, frontEdge, "#FFFFFF", Math.max(1.5, edgeW * 0.7));
    }
    if (!isCorner) {
      if (style === "columns") {
        for (let i = 1; i < 8; i++) line(out, [surf(i / 8, rg.dFront, standDeckZ(pr, rg.dFront)), surf(i / 8, rg.dFront, rg.zBack + rise(i / 8))], "#C9D2E3", Math.max(0.8, mid.s * 0.15), { op: 0.75 });
      } else if (style === "goalpost") {
        [0.005, 0.995].forEach((u) => line(out, [surf(u, rg.dFront, 0), surf(u, rg.dFront, rg.zBack + rise(u))], shade(roofC, 0.2), Math.max(1.5, mid.s * 0.5)));
      } else if (style === "pylons") {
        [0.25, 0.75].forEach((u) => {
          const top = surf(u, pr.dBack + 3, rg.zBack + 14);
          line(out, [surf(u, pr.dBack + 3, 0), top], "#B8C2D3", Math.max(1.2, mid.s * 0.4));
          [-0.18, -0.08, 0.08, 0.18].forEach((du) => line(out, [top, surf(clamp(u + du, 0, 1), rg.dFront, rg.zBack + rise(u + du))], "#B8C2D3", 0.7, { op: 0.8 }));
        });
      }
    }
  }
  if (st.gantry && !isCorner) {
    const d = rg ? rg.dFront + 0.6 : pr.dBack;
    const zt = rg ? rg.zBack + 0.8 : pr.zTop + 3;
    poly(out, quad(0.46, 0.54, d, zt - 1.6, d, zt), "#2B3240", { stroke: "#9CC8E8", sw: 0.6 });
  }
  if ((st.bigScreen || st.scoreboard) && !isCorner) {
    const zb = (rg ? rg.zBack + 1.5 : pr.zTop + 2.5) + 0.5;
    const h = st.bigScreen ? 5 : 3;
    const w = st.bigScreen ? 0.14 : 0.09;
    poly(out, quad(0.5 - w, 0.5 + w, pr.dBack + 0.6, zb, pr.dBack + 0.6, zb + h), "#0B1626", { stroke: st.bigScreen ? "#4DA3FF" : "#FFC94A", sw: 1, tag: { ...tag, part: st.bigScreen ? "bigScreen" : "scoreboard" } });
  }
  // Open ends: the stand's side wall, where you can see it
  faces.forEach((u) => {
    const a = surf(u, 0, 0);
    const b = surf(u ? 0 : 1, 0, 0);
    const n = [a[0] - b[0], a[1] - b[1]];
    if ((cam.eye[0] - a[0]) * n[0] + (cam.eye[1] - a[1]) * n[1] <= 0) return;
    const outline = [surf(u, 0, 0), surf(u, 0, t0.z0)];
    pr.tiers.forEach((t) => outline.push(surf(u, t.d0, t.z0), surf(u, t.d1, t.z1)));
    outline.push(surf(u, pr.dBack, pr.zTop + 2), surf(u, pr.dBack, 0));
    poly(out, outline, shade(wall, -0.45), { stroke: shade(wall, -0.2), sw: 0.6, tag: { ...tag, part: "end" } });
  });
}

/** The rows of your own stand between you and the pitch: seats in shadow, and the heads in front of you. */
function ownRows(out, it, Wr, cam, R, homeColor) {
  const { pr, surf, st, isCorner } = it;
  const { poly, proj } = Wr;
  const t = pr.tiers[0];
  if (!t) return;
  // seatSpot puts you 60% of the way up the lower tier
  const dSeat = t.d0 + (t.d1 - t.d0) * 0.6;
  const dEnd = dSeat - 0.5;
  if (dEnd <= 0.3) return;
  const zAt = (d) => t.z0 + ((t.z1 - t.z0) * (d - t.d0)) / Math.max(0.01, t.d1 - t.d0);
  const u0 = isCorner ? 0 : 0.03;
  const u1 = isCorner ? 1 : 0.97;
  const n = isCorner ? 8 : 16;
  const strip = (d0, z0, d1, z1) => {
    const a = [];
    const b = [];
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      a.push(surf(u, d0, z0));
      b.push(surf(u, d1, z1));
    }
    return [...a, ...b.reverse()];
  };
  poly(out, strip(0, 0, 0, t.z0), "#070B12", { tag: { stand: it.id, part: "ownFront" } });
  poly(out, strip(0, t.z0, dEnd, zAt(dEnd)), shade(st.seatColor || "#3A4660", -0.62), { tag: { stand: it.id, part: "ownRows" } });
  // Heads and shoulders a few rows in front, either side of your line of sight
  const rowD = pr.type === "terrace" ? 0.62 : 0.8;
  const span = Math.hypot(...[0, 1].map((k) => surf(1, 0, 0)[k] - surf(0, 0, 0)[k])) || 100;
  const fill = clamp(st.fill ?? 0.8, 0, 1);
  for (let d = dSeat - rowD * 2; d > 0.2; d -= rowD) {
    const z = zAt(d);
    const du = 0.55 / span;
    for (let u = 0.5 - 7 / span; u <= 0.5 + 7 / span; u += du) {
      if (R() > fill) continue;
      const uu = u + (R() - 0.5) * du * 0.4;
      const sh = proj(surf(uu, d + 0.15, z + 0.55));
      const hd = proj(surf(uu, d + 0.12, z + 0.92));
      if (!sh || !hd || sh.depth < 2.5) continue;
      const rMax = cam.H * 0.045;
      out.push({ t: "circle", cx: sh.x, cy: sh.y, r: Math.min(rMax, sh.s * 0.23), fill: R() < 0.55 ? mix(homeColor, "#0A0D14", 0.55) : "#11151D" });
      out.push({ t: "circle", cx: hd.x, cy: hd.y, r: Math.min(rMax * 0.5, hd.s * 0.11), fill: R() < 0.5 ? "#1A1410" : "#2A2018" });
    }
  }
}
