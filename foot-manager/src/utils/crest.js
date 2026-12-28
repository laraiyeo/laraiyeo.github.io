/**
 * crest.js — serialisable club badge ("crest") specs.
 *
 * A crest spec is plain JSON stored on a team (`team.crest`) and drawn by
 * components/crest/CrestBadge.js in a 100×100 box:
 *
 *   {
 *     v: 1,
 *     shape: "shield" | "peaked" | … (CREST_SHAPES),
 *     bg: { pattern: "plain" | "stripes" | … (PATTERNS), c1, c2 },
 *     emblems: [{ id, x, y, scale, rot, color, flip }]   (max 3, drawn in order)
 *     texts:   [{ content, x, y, size, arc, spacing, color, font }] (max 3)
 *     border:  { width, color, style: "solid" | "double" | "dashed" | "dotted" | "none" },
 *   }
 *
 * x / y are positions in the 100 box (an emblem's centre, a text's middle).
 * `arc` bends text along a curve (-100 … 100, 0 = straight, + = arched up).
 *
 * Also here: colour helpers shared with kits.js, pattern geometry shared by
 * badges and shirts, the emblem artwork (SVG path data), presets, a spec
 * that mimics a club's generated crest, and a tiny registry that lets
 * GeneratedCrest find the badge a club designed from just its name.
 *
 * No React in this file (the tests load it directly).
 */
import { hashStr } from "./fictional";

// ─────────────────────────────────────────────────────────────────────────────
// Colour helpers
// ─────────────────────────────────────────────────────────────────────────────

/** "#abc" / "abc" / "#aabbcc" / "aabbcc" → "#AABBCC" (or the fallback). */
export function normHex(c, fallback = null) {
  const h = String(c ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) return `#${h.split("").map((x) => x + x).join("")}`.toUpperCase();
  if (/^[0-9a-f]{6}$/i.test(h)) return `#${h}`.toUpperCase();
  if (/^[0-9a-f]{8}$/i.test(h)) return `#${h.slice(0, 6)}`.toUpperCase();
  return fallback;
}
export const isHex = (c) => normHex(c) != null;

export function hexToRgb(c) {
  const h = normHex(c);
  if (!h) return null;
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex([r, g, b]) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}
/** Mix two colours (t = 0 → a, 1 → b). */
export function mixHex(a, b, t = 0.5) {
  const x = hexToRgb(a) || [0, 0, 0];
  const y = hexToRgb(b) || [0, 0, 0];
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
}
/** Multiply each channel (f < 1 darker, > 1 lighter). */
export function shadeHex(c, f) {
  const x = hexToRgb(c) || [58, 110, 165];
  return rgbToHex(x.map((v) => v * f));
}
/** Perceived brightness 0..255. */
export function brightness(c) {
  const x = hexToRgb(c);
  if (!x) return 0;
  return x[0] * 0.299 + x[1] * 0.587 + x[2] * 0.114;
}
/** Dark or light ink for text drawn on a colour. */
export const readableOn = (c) => (brightness(c) > 150 ? "#0B1220" : "#FFFFFF");

function rgbToLab([r, g, b]) {
  const lin = (v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
/**
 * Perceptual colour difference (CIE76 ΔE in Lab space). ~2 is barely
 * visible, < 25 reads as "the same colour" on a small pitch sprite, > 50 is
 * clearly different. Unparseable colours count as very different (999).
 */
export function deltaE(a, b) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  if (!x || !y) return 999;
  const p = rgbToLab(x);
  const q = rgbToLab(y);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Swatches offered by the colour pickers (badges and kits). */
export const PALETTE = [
  "#FFFFFF", "#E0E1DD", "#9E9E9E", "#4A4E69", "#1D1D1D", "#000000",
  "#C8102E", "#EF0107", "#E63946", "#7A0A1C", "#6C1D45", "#A50044",
  "#FF7F11", "#F77F00", "#FCBF49", "#F4D03F", "#FFD60A", "#F4B400",
  "#C6FF00", "#34C759", "#0B6E4F", "#1B998B", "#2D6A4F", "#004D40",
  "#9AD3F5", "#6CABDD", "#00B4D8", "#2EC4B6", "#005F73", "#0057B8",
  "#1D4F9C", "#0B2545", "#14213D", "#063672", "#4B1F7A", "#7B2CBF",
  "#AF52DE", "#FF4FA3", "#F7B2BD", "#A2845E", "#6F4E37", "#D4AF37",
];

// ─────────────────────────────────────────────────────────────────────────────
// Path helpers (all geometry is SVG path data in a 100×100 box)
// ─────────────────────────────────────────────────────────────────────────────
const r2 = (v) => Math.round(v * 100) / 100;
export function circlePath(cx, cy, r) {
  return `M${r2(cx - r)} ${r2(cy)} a${r2(r)} ${r2(r)} 0 1 0 ${r2(2 * r)} 0 a${r2(r)} ${r2(r)} 0 1 0 ${r2(-2 * r)} 0 Z`;
}
export function polyPath(points) {
  return `M${points.map(([x, y]) => `${r2(x)} ${r2(y)}`).join(" L")} Z`;
}
/** n-pointed star (r2 = 0 → regular polygon with n corners). */
export function starPath(cx, cy, n, ro, ri, rotDeg = -90) {
  const pts = [];
  const steps = ri ? n * 2 : n;
  for (let i = 0; i < steps; i++) {
    const r = ri && i % 2 ? ri : ro;
    const a = ((rotDeg + (i * 360) / steps) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return polyPath(pts);
}
function gearPath(cx, cy, teeth, ro, ri) {
  const pts = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const w = (Math.PI * 2) / teeth;
    const at = (a, r) => pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    at(a0, ri);
    at(a0 + w * 0.15, ro);
    at(a0 + w * 0.45, ro);
    at(a0 + w * 0.6, ri);
  }
  return polyPath(pts);
}
const ray = (cx, cy, a, r0, r1) => {
  const t = (a * Math.PI) / 180;
  return `M${r2(cx + r0 * Math.cos(t))} ${r2(cy + r0 * Math.sin(t))} L${r2(cx + r1 * Math.cos(t))} ${r2(cy + r1 * Math.sin(t))}`;
};

// ─────────────────────────────────────────────────────────────────────────────
// Badge shapes
// ─────────────────────────────────────────────────────────────────────────────
export const CREST_SHAPES = [
  { id: "shield", label: "Shield", d: "M12 8 H88 V48 C88 74 70 88 50 96 C30 88 12 74 12 48 Z" },
  { id: "peaked", label: "Peaked", d: "M50 3 L90 14 V50 C90 76 72 90 50 97 C28 90 10 76 10 50 V14 Z" },
  { id: "rounded", label: "Rounded", d: "M10 20 Q10 7 23 7 H77 Q90 7 90 20 V52 C90 76 72 90 50 96 C28 90 10 76 10 52 Z" },
  { id: "pointed", label: "Pointed", d: "M10 6 H90 V44 Q88 70 50 97 Q12 70 10 44 Z" },
  { id: "round", label: "Round", d: circlePath(50, 50, 46) },
  { id: "oval", label: "Oval", d: "M50 3 C74 3 90 24 90 50 C90 76 74 97 50 97 C26 97 10 76 10 50 C10 24 26 3 50 3 Z" },
  { id: "square", label: "Square", d: "M12 8 H88 Q92 8 92 12 V88 Q92 92 88 92 H12 Q8 92 8 88 V12 Q8 8 12 8 Z" },
  { id: "spanish", label: "Spanish", d: "M10 6 H90 V56 A40 40 0 0 1 10 56 Z" },
  { id: "french", label: "French", d: "M8 6 H92 V60 Q92 80 72 86 Q58 88 50 97 Q42 88 28 86 Q8 80 8 60 Z" },
  { id: "crowned", label: "Crowned", d: "M10 14 Q30 14 50 4 Q70 14 90 14 V54 C90 76 72 90 50 97 C28 90 10 76 10 54 Z" },
  { id: "diamond", label: "Diamond", d: "M50 3 L95 50 L50 97 L5 50 Z" },
  { id: "hexagon", label: "Hexagon", d: starPath(50, 50, 6, 47, 0, -90) },
  { id: "octagon", label: "Octagon", d: starPath(50, 50, 8, 47, 0, -112.5) },
  { id: "banner", label: "Banner", d: "M10 6 H90 V94 L50 78 L10 94 Z" },
];
export const SHAPE_BY_ID = Object.fromEntries(CREST_SHAPES.map((s) => [s.id, s]));

// ─────────────────────────────────────────────────────────────────────────────
// Patterns (badge backgrounds and shirts share them)
// ─────────────────────────────────────────────────────────────────────────────
export const PATTERNS = [
  { id: "plain", label: "Plain" },
  { id: "stripes", label: "Stripes" },
  { id: "thinStripes", label: "Pinstripes" },
  { id: "centreStripe", label: "Centre stripe" },
  { id: "hoops", label: "Hoops" },
  { id: "thinHoops", label: "Thin hoops" },
  { id: "band", label: "Band" },
  { id: "halves", label: "Halves" },
  { id: "split", label: "Split" },
  { id: "quarters", label: "Quarters" },
  { id: "sash", label: "Sash" },
  { id: "diagonal", label: "Diagonal" },
  { id: "chevron", label: "Chevron" },
  { id: "cross", label: "Cross" },
  { id: "saltire", label: "Saltire" },
  { id: "checks", label: "Checks" },
  { id: "chief", label: "Top band" },
];
export const PATTERN_IDS = PATTERNS.map((p) => p.id);

/** Share of the area a pattern paints in the second colour (for clash checks). */
export const PATTERN_COVER = {
  plain: 0, stripes: 0.43, thinStripes: 0.12, centreStripe: 0.24, hoops: 0.43, thinHoops: 0.2, band: 0.28,
  halves: 0.5, split: 0.5, quarters: 0.5, sash: 0.3, diagonal: 0.5, chevron: 0.22, cross: 0.36, saltire: 0.4, checks: 0.5, chief: 0.3,
};

/**
 * Path data for the second-colour areas of a pattern inside a box. Paths may
 * spill past the box; callers clip them to the badge / shirt outline.
 */
export function patternPaths(pattern, box = { x: 0, y: 0, w: 100, h: 100 }) {
  const { x, y, w, h } = box;
  const R = (x0, y0, ww, hh) => polyPath([[x0, y0], [x0 + ww, y0], [x0 + ww, y0 + hh], [x0, y0 + hh]]);
  const P = (pts) => polyPath(pts.map(([u, v]) => [x + u * w, y + v * h]));
  const out = [];
  switch (pattern) {
    case "stripes":
      for (let i = 1; i < 7; i += 2) out.push(R(x + (i * w) / 7, y - 2, w / 7, h + 4));
      break;
    case "thinStripes":
      for (let i = 1; i < 12; i++) out.push(R(x + (i * w) / 12 - w * 0.012, y - 2, w * 0.024, h + 4));
      break;
    case "centreStripe":
      out.push(R(x + w * 0.38, y - 2, w * 0.24, h + 4));
      break;
    case "hoops":
      for (let i = 1; i < 7; i += 2) out.push(R(x - 2, y + (i * h) / 7, w + 4, h / 7));
      break;
    case "thinHoops":
      for (let i = 1; i < 10; i++) out.push(R(x - 2, y + (i * h) / 10 - h * 0.022, w + 4, h * 0.044));
      break;
    case "band":
      out.push(R(x - 2, y + h * 0.36, w + 4, h * 0.28));
      break;
    case "halves":
      out.push(R(x + w / 2, y - 2, w / 2 + 2, h + 4));
      break;
    case "split":
      out.push(R(x - 2, y + h / 2, w + 4, h / 2 + 2));
      break;
    case "quarters":
      out.push(R(x + w / 2, y - 2, w / 2 + 2, h / 2 + 2), R(x - 2, y + h / 2, w / 2 + 2, h / 2 + 2));
      break;
    case "sash":
      out.push(P([[-0.05, 0.05], [0.25, -0.05], [1.05, 0.75], [1.05, 1.05], [0.75, 1.05], [-0.05, 0.3]]));
      break;
    case "diagonal":
      out.push(P([[1.05, -0.05], [1.05, 1.05], [-0.05, 1.05]]));
      break;
    case "chevron":
      out.push(P([[-0.05, 0.22], [0.5, 0.58], [1.05, 0.22], [1.05, 0.44], [0.5, 0.8], [-0.05, 0.44]]));
      break;
    case "cross":
      out.push(R(x + w * 0.41, y - 2, w * 0.18, h + 4), R(x - 2, y + h * 0.38, w + 4, h * 0.18));
      break;
    case "saltire":
      out.push(P([[-0.05, 0.08], [0.08, -0.05], [1.05, 0.92], [0.92, 1.05]]), P([[0.92, -0.05], [1.05, 0.08], [0.08, 1.05], [-0.05, 0.92]]));
      break;
    case "checks": {
      const n = 5;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if ((i + j) % 2) out.push(R(x + (i * w) / n, y + (j * h) / n, w / n, h / n));
      break;
    }
    case "chief":
      out.push(R(x - 2, y - 2, w + 4, h * 0.3 + 2));
      break;
    default:
      break;
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Emblems — artwork in a 100×100 box centred on (50, 50)
// part = { d, mode: "fill" | "stroke", w?: strokeWidth, rule?: "evenodd", t?: transform }
// ─────────────────────────────────────────────────────────────────────────────
const F = (d, extra) => ({ d, mode: "fill", ...extra });
const S = (d, w = 5, extra) => ({ d, mode: "stroke", w, ...extra });

const helmSpokes = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => ray(50, 50, a, 6, 44)).join(" ");
const helmKnobs = [0, 45, 90, 135, 180, 225, 270, 315]
  .map((a) => circlePath(50 + 44 * Math.cos((a * Math.PI) / 180), 50 + 44 * Math.sin((a * Math.PI) / 180), 4.5))
  .join(" ");
const ballSpokes = [0, 1, 2, 3, 4].map((i) => ray(50, 50, -90 + i * 72, 14, 40)).join(" ");

export const EMBLEMS = [
  { id: "ball", label: "Ball", parts: [S(circlePath(50, 50, 40), 6), F(starPath(50, 50, 5, 15, 0)), S(ballSpokes, 4)] },
  { id: "star", label: "Star", parts: [F(starPath(50, 53, 5, 46, 19))] },
  { id: "crown", label: "Crown", parts: [F("M14 78 L8 32 L30 52 L50 20 L70 52 L92 32 L86 78 Z"), F("M14 82 H86 V92 H14 Z"), F(`${circlePath(8, 29, 5)} ${circlePath(50, 16, 6)} ${circlePath(92, 29, 5)}`)] },
  { id: "ship", label: "Ship", parts: [F("M8 66 H92 L80 86 H20 Z"), S("M50 10 V66", 3), F("M54 16 L82 60 H54 Z"), F("M46 22 L22 60 H46 Z"), F("M50 10 L63 14 L50 18 Z"), S("M6 93 Q16 88 26 93 T46 93 T66 93 T86 93 T96 92", 2.5)] },
  { id: "bridge", label: "Bridge", parts: [F("M3 60 H97 V67 H3 Z"), F("M25 16 H31 V90 H25 Z M69 16 H75 V90 H69 Z"), S("M4 50 Q16 50 28 20 Q50 62 72 20 Q84 50 96 50", 3), S("M38 33 V60 M44 39 V60 M50 41 V60 M56 39 V60 M62 33 V60 M12 47 V60 M18 40 V60 M82 47 V60 M88 40 V60", 1.6), S("M4 84 Q14 78 24 84 T44 84 T64 84 T84 84 T96 82", 3)] },
  { id: "lamp", label: "Lamp", parts: [F("M35 21 L50 8 L65 21 Z"), F("M38 23 H62 L57 42 H43 Z M44 27 H56 L53 38 H47 Z", { rule: "evenodd" }), F("M46 42 H54 V86 H46 Z"), F("M36 86 H64 V94 H36 Z"), S("M30 30 L22 28 M70 30 L78 28 M31 38 L23 42 M69 38 L77 42", 2.5)] },
  { id: "wheel", label: "Wheel", parts: [S(circlePath(50, 50, 29), 6), S(helmSpokes, 5), F(circlePath(50, 50, 10)), F(helmKnobs)] },
  { id: "anchor", label: "Anchor", parts: [S(circlePath(50, 17, 8), 5), S("M50 25 V86", 7), S("M32 38 H68", 6), S("M18 60 Q20 88 50 88 Q80 88 82 60", 7), F("M11 66 L18 52 L27 64 Z M89 66 L82 52 L73 64 Z")] },
  { id: "castle", label: "Castle", parts: [F("M10 92 V34 H18 V26 H26 V34 H32 V44 H40 V36 H46 V44 H54 V36 H60 V44 H68 V34 H74 V26 H82 V34 H90 V92 Z M41 92 V72 Q50 60 59 72 V92 Z M18 50 H24 V60 H18 Z M76 50 H82 V60 H76 Z", { rule: "evenodd" })] },
  { id: "tower", label: "Tower", parts: [F("M34 94 V36 H28 V16 H36 V24 H44 V16 H56 V24 H64 V16 H72 V36 H66 V94 Z M45 46 H55 V60 H45 Z M43 94 V80 Q50 70 57 80 V94 Z", { rule: "evenodd" })] },
  { id: "lion", label: "Lion", parts: [F(`${starPath(50, 50, 16, 46, 36, -90)} ${circlePath(50, 52, 26)}`, { rule: "evenodd" }), F(`${circlePath(40, 45, 3.8)} ${circlePath(60, 45, 3.8)}`), F("M43 55 H57 L50 64 Z"), S("M50 64 Q45 72 39 67 M50 64 Q55 72 61 67", 2.6), F(`${circlePath(30, 30, 6)} ${circlePath(70, 30, 6)}`)] },
  { id: "eagle", label: "Eagle", parts: [F("M50 16 C57 16 59 22 57 27 L55 32 C70 22 84 18 97 22 L89 28 L95 32 L85 36 L91 41 L79 44 L83 49 L69 50 C63 52 59 56 57 62 L65 80 L57 76 L53 88 L50 79 L47 88 L43 76 L35 80 L43 62 C41 56 37 52 31 50 L17 49 L21 44 L9 41 L15 36 L5 32 L11 28 L3 22 C16 18 30 22 45 32 L43 27 C41 22 43 16 50 16 Z"), F("M56 21 L64 24 L56 27 Z")] },
  { id: "tree", label: "Oak", parts: [F("M50 8 C64 8 70 18 70 24 C82 24 89 34 86 44 C93 50 89 66 76 66 H24 C11 66 7 50 14 44 C11 34 18 24 30 24 C30 18 36 8 50 8 Z"), F("M45 64 H55 L58 88 H42 Z"), F("M28 88 H72 V94 H28 Z")] },
  { id: "key", label: "Key", parts: [S(circlePath(28, 50, 15), 7), F("M42 46 H92 V54 H42 Z"), F("M74 54 H81 V68 H74 Z M85 54 H92 V64 H85 Z")] },
  { id: "sword", label: "Sword", parts: [F("M50 4 L56 14 V64 H44 V14 Z"), F("M30 64 H70 V71 H30 Z"), F("M46 71 H54 V88 H46 Z"), F(circlePath(50, 92, 5))] },
  { id: "swords", label: "Swords", parts: [
    F("M50 4 L56 14 V64 H44 V14 Z M30 64 H70 V71 H30 Z M46 71 H54 V88 H46 Z", { t: "rotate(-35 50 55)" }),
    F("M50 4 L56 14 V64 H44 V14 Z M30 64 H70 V71 H30 Z M46 71 H54 V88 H46 Z", { t: "rotate(35 50 55)" }),
  ] },
  { id: "hammers", label: "Hammers", parts: [
    F("M46 22 H54 V94 H46 Z M28 8 H72 V26 H28 Z", { t: "rotate(-35 50 55)" }),
    F("M46 22 H54 V94 H46 Z M28 8 H72 V26 H28 Z", { t: "rotate(35 50 55)" }),
  ] },
  { id: "cannon", label: "Cannon", parts: [F("M10 52 L76 30 C84 28 88 38 82 42 L16 66 Z"), F("M80 30 L88 28 L92 40 L84 42 Z"), S(circlePath(38, 68, 16), 5), F(circlePath(38, 68, 4.5)), S("M38 52 V84 M22 68 H54", 2.5)] },
  { id: "bolt", label: "Bolt", parts: [F("M60 4 L22 56 H46 L36 96 L78 40 H54 Z")] },
  { id: "flame", label: "Flame", parts: [F("M50 4 C58 24 80 34 77 60 C75 82 62 94 50 94 C38 94 25 82 23 62 C22 48 31 40 36 28 C40 42 44 46 48 46 C44 32 46 16 50 4 Z M50 54 C56 64 62 70 60 80 C58 86 54 88 50 88 C46 88 41 85 40 79 C39 71 46 64 50 54 Z", { rule: "evenodd" })] },
  { id: "heart", label: "Heart", parts: [F("M50 88 C20 66 6 50 6 32 C6 18 18 8 30 8 C40 8 46 14 50 22 C54 14 60 8 70 8 C82 8 94 18 94 32 C94 50 80 66 50 88 Z")] },
  { id: "trophy", label: "Trophy", parts: [F("M28 10 H72 V30 C72 46 62 56 50 56 C38 56 28 46 28 30 Z"), S("M29 18 C14 18 14 42 32 42 M71 18 C86 18 86 42 68 42", 5), F("M45 56 H55 V72 H45 Z"), F("M32 72 H68 V84 H32 Z M26 84 H74 V92 H26 Z")] },
  { id: "fleur", label: "Fleur", parts: [F("M50 6 C63 22 63 40 50 56 C37 40 37 22 50 6 Z"), F("M46 58 C36 40 18 38 13 50 C10 60 21 66 28 58 C30 67 40 64 46 58 Z M54 58 C64 40 82 38 87 50 C90 60 79 66 72 58 C70 67 60 64 54 58 Z"), F("M28 58 H72 V66 H28 Z"), F("M45 66 H55 L58 84 C58 92 42 92 42 84 Z")] },
  { id: "sun", label: "Sun", parts: [F(`${starPath(50, 50, 12, 47, 28)} ${circlePath(50, 50, 23)}`, { rule: "evenodd" }), F(circlePath(50, 50, 18))] },
  { id: "moon", label: "Moon", parts: [F("M62 8 A42 42 0 1 0 62 92 A50 50 0 0 1 62 8 Z"), F(starPath(74, 40, 5, 11, 4.5))] },
  { id: "gear", label: "Gear", parts: [F(`${gearPath(50, 50, 10, 46, 36)} ${circlePath(50, 50, 14)}`, { rule: "evenodd" })] },
  { id: "waves", label: "Waves", parts: [S("M6 32 Q18 22 30 32 T54 32 T78 32 T96 30", 7), S("M6 52 Q18 42 30 52 T54 52 T78 52 T96 50", 7), S("M6 72 Q18 62 30 72 T54 72 T78 72 T96 70", 7)] },
  { id: "mountain", label: "Mountain", parts: [F("M3 88 L36 28 L50 50 L64 18 L97 88 Z M30 39 L36 28 L42 39 L38 36 L36 40 L34 36 Z M58 30 L64 18 L70 30 L66 27 L64 31 L62 27 Z", { rule: "evenodd" })] },
  { id: "cross", label: "Cross", parts: [F("M40 6 H60 V36 H92 V56 H60 V94 H40 V56 H8 V36 H40 Z")] },
  { id: "disc", label: "Disc", parts: [F(circlePath(50, 50, 46))] },
  { id: "ring", label: "Ring", parts: [S(circlePath(50, 50, 44), 5)] },
];
export const EMBLEM_BY_ID = Object.fromEntries(EMBLEMS.map((e) => [e.id, e]));
/** Drawn size of an emblem at scale 1 (in badge units). */
export const EMBLEM_UNIT = 44;

// ─────────────────────────────────────────────────────────────────────────────
// Text fonts (families resolved per platform in CrestBadge)
// ─────────────────────────────────────────────────────────────────────────────
export const CREST_FONTS = [
  { id: "heavy", label: "Heavy", family: "sans", weight: "900" },
  { id: "sans", label: "Sans", family: "sans", weight: "700" },
  { id: "light", label: "Light", family: "sans", weight: "400" },
  { id: "serif", label: "Serif", family: "serif", weight: "700" },
  { id: "classic", label: "Classic", family: "serif", weight: "400", italic: true },
  { id: "mono", label: "Mono", family: "mono", weight: "700" },
];
export const FONT_BY_ID = Object.fromEntries(CREST_FONTS.map((f) => [f.id, f]));
export const BORDER_STYLES = ["none", "solid", "double", "dashed", "dotted"];

export const MAX_EMBLEMS = 3;
export const MAX_TEXTS = 3;
export const MAX_TEXT_LEN = 18;

// ─────────────────────────────────────────────────────────────────────────────
// Spec defaults & validation
// ─────────────────────────────────────────────────────────────────────────────
const clamp = (v, lo, hi, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

export function defaultEmblem(id = "ball", color = "#FFFFFF") {
  return { id, x: 50, y: 50, scale: 1, rot: 0, color, flip: false };
}
export function defaultText(content = "FC", color = "#FFFFFF") {
  return { content, x: 50, y: 22, size: 12, arc: 0, spacing: 1, color, font: "heavy" };
}

export const DEFAULT_CREST = {
  v: 1,
  shape: "shield",
  bg: { pattern: "plain", c1: "#1D4F9C", c2: "#FFFFFF" },
  emblems: [defaultEmblem("ball", "#FFFFFF")],
  texts: [],
  border: { width: 4, color: "#0B1220", style: "solid" },
};

export function normalizeEmblem(e) {
  if (!e || !EMBLEM_BY_ID[e.id]) return null;
  return {
    id: e.id,
    x: clamp(e.x, 0, 100, 50),
    y: clamp(e.y, 0, 100, 50),
    scale: clamp(e.scale, 0.2, 2.2, 1),
    rot: ((Math.round(clamp(e.rot, -3600, 3600, 0)) % 360) + 360) % 360,
    color: normHex(e.color, "#FFFFFF"),
    flip: !!e.flip,
  };
}
export function normalizeText(t) {
  if (!t) return null;
  const content = String(t.content ?? "").slice(0, MAX_TEXT_LEN);
  return {
    content,
    x: clamp(t.x, 0, 100, 50),
    y: clamp(t.y, 0, 100, 22),
    size: clamp(t.size, 5, 30, 12),
    arc: Math.round(clamp(t.arc, -100, 100, 0)),
    spacing: clamp(t.spacing, -2, 8, 1),
    color: normHex(t.color, "#FFFFFF"),
    font: FONT_BY_ID[t.font] ? t.font : "heavy",
  };
}

/**
 * A complete, valid spec from anything (old saves, user input, presets).
 * Returns null for a missing spec so callers can fall back to old behaviour.
 */
export function normalizeCrest(spec) {
  if (!spec || typeof spec !== "object") return null;
  const bg = spec.bg || {};
  const border = spec.border || {};
  const style = BORDER_STYLES.includes(border.style) ? border.style : DEFAULT_CREST.border.style;
  return {
    v: 1,
    shape: SHAPE_BY_ID[spec.shape] ? spec.shape : DEFAULT_CREST.shape,
    bg: {
      pattern: PATTERN_IDS.includes(bg.pattern) ? bg.pattern : "plain",
      c1: normHex(bg.c1, DEFAULT_CREST.bg.c1),
      c2: normHex(bg.c2, DEFAULT_CREST.bg.c2),
    },
    emblems: (Array.isArray(spec.emblems) ? spec.emblems : []).map(normalizeEmblem).filter(Boolean).slice(0, MAX_EMBLEMS),
    texts: (Array.isArray(spec.texts) ? spec.texts : []).map(normalizeText).filter(Boolean).slice(0, MAX_TEXTS),
    border: {
      width: style === "none" ? 0 : clamp(border.width, 0, 10, DEFAULT_CREST.border.width),
      color: normHex(border.color, DEFAULT_CREST.border.color),
      style,
    },
  };
}

/** "Riverside Rovers" → "RR", "Harbour" → "HAR". */
export function initialsOf(name) {
  const words = String(name || "")
    .replace(/[^A-Za-zÀ-ÿ0-9 ]/g, " ")
    .split(" ")
    .filter((w) => w && !/^(FC|CF|AFC|SC|CD|SD|UD|AC|AS|US|SV|VfL|VfB|de|del|la|of|the)$/i.test(w));
  if (!words.length) return "FC";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
}

/** Two main colours of a crest (background + strongest contrasting colour). */
export function crestColours(spec) {
  const c = normalizeCrest(spec) || DEFAULT_CREST;
  const primary = c.bg.c1;
  const candidates = [c.bg.pattern !== "plain" ? c.bg.c2 : null, ...c.emblems.map((e) => e.color), c.border.width ? c.border.color : null, c.bg.c2].filter(Boolean);
  const secondary = candidates.find((x) => deltaE(x, primary) > 25) || readableOn(primary);
  return { primary, secondary };
}

// ─────────────────────────────────────────────────────────────────────────────
// Presets — "$NAME" / "$SHORT" in text are filled with the club's name
// ─────────────────────────────────────────────────────────────────────────────
const E = (id, color, x = 50, y = 50, scale = 1, rot = 0) => ({ id, x, y, scale, rot, color, flip: false });
const T = (content, y, size, color, extra = {}) => ({ content, x: 50, y, size, arc: 0, spacing: 1, color, font: "heavy", ...extra });

export const CREST_PRESETS = [
  { id: "mariners", label: "Mariners", spec: { shape: "shield", bg: { pattern: "hoops", c1: "#14213D", c2: "#FFFFFF" }, emblems: [E("disc", "#14213D", 50, 52, 1.35), E("ship", "#F4B400", 50, 52, 0.95)], texts: [], border: { width: 4, color: "#F4B400", style: "solid" } } },
  { id: "pride", label: "Pride", spec: { shape: "peaked", bg: { pattern: "plain", c1: "#C8102E", c2: "#FFFFFF" }, emblems: [E("lion", "#F4D03F", 50, 58, 1)], texts: [T("$SHORT", 22, 13, "#FFFFFF")], border: { width: 5, color: "#7A0A1C", style: "solid" } } },
  { id: "ironbridge", label: "Ironbridge", spec: { shape: "round", bg: { pattern: "plain", c1: "#6C1D45", c2: "#9AD3F5" }, emblems: [E("ring", "#9AD3F5", 50, 50, 1.62), E("bridge", "#9AD3F5", 50, 56, 0.95)], texts: [T("$NAME", 27, 8, "#FFFFFF", { arc: 70, spacing: 1.5, font: "sans" })], border: { width: 4, color: "#9AD3F5", style: "double" } } },
  { id: "eagles", label: "Eagles", spec: { shape: "rounded", bg: { pattern: "halves", c1: "#111111", c2: "#FFFFFF" }, emblems: [E("disc", "#C8102E", 50, 50, 1.25), E("eagle", "#F4B400", 50, 50, 1.05)], texts: [], border: { width: 4, color: "#111111", style: "solid" } } },
  { id: "lamplighters", label: "Lamplighters", spec: { shape: "pointed", bg: { pattern: "stripes", c1: "#0057B8", c2: "#FFFFFF" }, emblems: [E("disc", "#0B1F4D", 50, 46, 1.3), E("lamp", "#FFD23F", 50, 46, 0.95)], texts: [T("$SHORT", 82, 10, "#0B1F4D")], border: { width: 5, color: "#0B1F4D", style: "solid" } } },
  { id: "royals", label: "Royals", spec: { shape: "oval", bg: { pattern: "plain", c1: "#4B1F7A", c2: "#D4AF37" }, emblems: [E("crown", "#D4AF37", 50, 42, 0.95)], texts: [T("$SHORT", 74, 15, "#D4AF37", { font: "serif", spacing: 2 })], border: { width: 4, color: "#D4AF37", style: "solid" } } },
  { id: "anchors", label: "Anchors", spec: { shape: "square", bg: { pattern: "chief", c1: "#0B2545", c2: "#8DA9C4" }, emblems: [E("anchor", "#FFFFFF", 50, 58, 0.95)], texts: [T("$SHORT", 16, 11, "#0B2545", { spacing: 3 })], border: { width: 4, color: "#8DA9C4", style: "solid" } } },
  { id: "citadel", label: "Citadel", spec: { shape: "shield", bg: { pattern: "quarters", c1: "#D62828", c2: "#FCBF49" }, emblems: [E("disc", "#FFFFFF", 50, 50, 1.25), E("castle", "#111111", 50, 50, 0.9)], texts: [], border: { width: 5, color: "#111111", style: "solid" } } },
  { id: "oaks", label: "Oaks", spec: { shape: "spanish", bg: { pattern: "plain", c1: "#0B6E4F", c2: "#F1FAEE" }, emblems: [E("tree", "#F1FAEE", 50, 46, 1.05)], texts: [T("$SHORT", 84, 11, "#F1FAEE", { spacing: 2 })], border: { width: 4, color: "#F1FAEE", style: "dashed" } } },
  { id: "stars", label: "Stars", spec: { shape: "round", bg: { pattern: "sash", c1: "#0D1B2A", c2: "#E0E1DD" }, emblems: [E("star", "#FFC300", 50, 50, 0.8), E("star", "#FFC300", 26, 74, 0.32), E("star", "#FFC300", 74, 26, 0.32)], texts: [], border: { width: 4, color: "#FFC300", style: "solid" } } },
  { id: "helmsmen", label: "Helmsmen", spec: { shape: "hexagon", bg: { pattern: "chevron", c1: "#005F73", c2: "#E9D8A6" }, emblems: [E("wheel", "#FFFFFF", 50, 36, 0.7)], texts: [T("$SHORT", 82, 12, "#E9D8A6", { spacing: 2 })], border: { width: 5, color: "#0A2F38", style: "solid" } } },
  { id: "gunners", label: "Gunners", spec: { shape: "french", bg: { pattern: "plain", c1: "#EF0107", c2: "#FFFFFF" }, emblems: [E("cannon", "#FFFFFF", 50, 58, 0.95)], texts: [T("$NAME", 26, 8, "#FFFFFF", { arc: 45, font: "sans", spacing: 1 })], border: { width: 5, color: "#063672", style: "solid" } } },
  { id: "thunder", label: "Thunder", spec: { shape: "diamond", bg: { pattern: "diagonal", c1: "#FFD60A", c2: "#000814" }, emblems: [E("disc", "#000814", 50, 50, 1.1), E("bolt", "#FFD60A", 50, 50, 0.8)], texts: [], border: { width: 4, color: "#000814", style: "solid" } } },
  { id: "saints", label: "Saints", spec: { shape: "crowned", bg: { pattern: "stripes", c1: "#C8102E", c2: "#FFFFFF" }, emblems: [E("disc", "#111111", 50, 54, 1.2), E("fleur", "#F4D03F", 50, 54, 0.85)], texts: [], border: { width: 4, color: "#111111", style: "double" } } },
];

/** What "$NAME" / "$SHORT" become for a club. */
export function clubTextFill({ name = "", short = "" } = {}) {
  return {
    club: String(name || "").trim().toUpperCase().slice(0, MAX_TEXT_LEN) || "FOOTBALL CLUB",
    ini: String(short || "").trim().toUpperCase().slice(0, 4) || initialsOf(name) || "FC",
  };
}

/** A preset filled in for a club (text placeholders → its name / initials). */
export function applyPreset(preset, { name = "", short = "" } = {}) {
  const p = typeof preset === "string" ? CREST_PRESETS.find((x) => x.id === preset) : preset;
  if (!p) return normalizeCrest(DEFAULT_CREST);
  const { club, ini } = clubTextFill({ name, short });
  const spec = {
    ...p.spec,
    texts: (p.spec.texts || []).map((t) => ({ ...t, content: String(t.content).replace("$NAME", club).replace("$SHORT", ini) })),
  };
  return normalizeCrest(spec);
}

/** A preset index for a new club's starting badge (fixed once picked — never derived from the name being typed). */
export const startPresetIndex = (rnd = Math.random) => Math.min(CREST_PRESETS.length - 1, Math.floor(rnd() * CREST_PRESETS.length));

/**
 * The badge for the club-name step: the starting preset (`presetId`) filled
 * with the current name, or — once a badge exists (`crest`, filled for the
 * club `filledFor` = { name, short }) — that badge with only the text lines
 * that still read the old name / initials swapped for the new ones. Shape,
 * colours, emblems and any text the user changed stay exactly as they are.
 * Pure; the same inputs always give the same badge.
 */
export function crestForClub({ presetId, crest, filledFor } = {}, club = {}) {
  if (!crest) return applyPreset(presetId || CREST_PRESETS[0].id, club);
  const old = clubTextFill(filledFor || {});
  const now = clubTextFill(club);
  if (old.club === now.club && old.ini === now.ini) return crest;
  let changed = false;
  const texts = (crest.texts || []).map((t) => {
    const c = t.content === old.club ? now.club : t.content === old.ini ? now.ini : t.content;
    if (c === t.content) return t;
    changed = true;
    return { ...t, content: c };
  });
  return changed ? { ...crest, texts } : crest;
}

// ─────────────────────────────────────────────────────────────────────────────
// A spec that looks like GeneratedCrest's drawing (starting point when a club
// without a designed badge opens the badge editor)
// ─────────────────────────────────────────────────────────────────────────────
const GEN_FALLBACK = ["#C8102E", "#1D4F9C", "#0B6E4F", "#F5A800", "#6A1B9A", "#111111"];
/** The base colour GeneratedCrest uses for a club. */
export function crestBaseColor(name, color) {
  return normHex(color) || GEN_FALLBACK[hashStr(name || "club") % 6];
}
export function generatedCrestSpec(name, color) {
  const h = hashStr(name || "club");
  const base = crestBaseColor(name, color);
  const light = shadeHex(base, 1.45);
  const dark = shadeHex(base, 0.55);
  const second = (h >>> 3) % 3 === 0 ? "#FFFFFF" : (h >>> 3) % 3 === 1 ? light : "#F4D03F";
  const shape = ["peaked", "shield", "crowned", "round"][(h >>> 5) % 4];
  const pattern = ["stripes", "halves", "hoops", "diagonal", "chief"][(h >>> 7) % 5];
  const emblem = (h >>> 10) % 4;
  const cy = emblem === 0 ? 58 : emblem === 3 ? 50 : 54;
  const ini = initialsOf(name).slice(0, initialsOf(name).length >= 3 && /\s/.test(String(name || "").trim()) ? 2 : 3);
  const emblems = [E("disc", dark, 50, cy, 1.38), E("ring", light, 50, cy, 1.2)];
  if (emblem === 0) emblems.push(E("star", "#F4D03F", 50, 19, 0.24));
  return normalizeCrest({
    shape,
    bg: { pattern, c1: base, c2: pattern === "chief" ? dark : second },
    emblems,
    texts: [T(ini, cy, ini.length >= 3 ? 20 : 25, "#FFFFFF", { spacing: 0 })],
    border: { width: 5, color: dark, style: "solid" },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Registry: designed crests by club name, so <GeneratedCrest name=…/> (used by
// TeamBadge and many screens that only know a club's name) can draw them.
// GameContext calls syncCrestRegistry(state.teams) on every teams change.
// ─────────────────────────────────────────────────────────────────────────────
let registry = new Map();
const listeners = new Set();

/** Rebuild from teams; returns true when something changed. Doesn't notify. */
export function syncCrestRegistry(teams) {
  const next = new Map();
  (teams || []).forEach((t) => {
    if (t && t.crest) {
      const key = t.name || t.displayName;
      if (key) next.set(key, t.crest);
      if (t.displayName && t.displayName !== key) next.set(t.displayName, t.crest);
    }
  });
  let changed = next.size !== registry.size;
  if (!changed) for (const [k, v] of next) if (registry.get(k) !== v) { changed = true; break; }
  if (changed) registry = next;
  return changed;
}
export function notifyCrestRegistry() {
  listeners.forEach((f) => {
    try { f(); } catch { /* a listener failing must not stop the rest */ }
  });
}
export function subscribeCrests(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const crestForName = (name) => (name ? registry.get(name) || null : null);
