import { StyleSheet, Platform } from "react-native";

// ─────────────────────────────────────────────────────────────────────────────
// Football Manager design system: SportsHeart's red theme, dark and light
//
// The brand colour is SportsHeart's red (#dc2626, the "Championship Red"
// palette of SportsTrackerExpo's ThemeContext) on SportsHeart's neutral
// surfaces: #121212 / #1e1e1e / #2a2a2a in dark mode, #f5f5f5 / white in
// light mode. Game colours (results, positions, badge tiers, ratings, kits,
// pitch) keep their meaning; in light mode they are a shade deeper so they
// read on white.
//
// Switching mode at run time (applyThemeMode, utils/themeMode.js):
//   • theme.colors / gradients / typography / shadows / commonStyles change
//     in place (every `theme.colors.x` read at render is current);
//   • every StyleSheet built so far is retinted: installStyleTracking()
//     (index.js, before the app's modules load) makes StyleSheet.create
//     remember which theme colour each style value came from (a value equal
//     to a theme colour, or an alpha of one), and applyThemeMode rewrites
//     them; a faint white overlay (background / border, alpha ≤ 0.3, the
//     dark design's "lighten" tint) becomes the same black tint in light mode;
//   • module-level colour maps go through themed() for the same treatment;
//   • the app re-mounts its screens (App.js), so everything renders again.
// The values of the mode-dependent colours are unique within each mode so a
// style value maps back to exactly one of them.
// ─────────────────────────────────────────────────────────────────────────────

/** SportsHeart's red palette (SportsTrackerExpo ThemeContext basePalettes.red). */
export const SPORTSHEART_RED = {
  primary: "#DC2626",
  primaryDark: "#B91C1C",
  secondary: "#EF4444",
  accent: "#F87171",
  light: "#FECACA",
};

// Neutrals by mode (SportsHeart's darkTheme / lightTheme)
const NEUTRAL = {
  dark: {
    primary: "#121212", // app background
    secondary: "#1E1E1E", // headers, bars
    surface: "#1E1E1E",
    surfaceSecondary: "#2A2A2A",
    surfaceTertiary: "#333333",
    surfaceVariant: "#2A2A2A",
    cardBackground: "#1E1E1E",
    text: "#FAFAFA",
    textPrimary: "#FAFAFA",
    textSecondary: "#CCCCCC",
    textTertiary: "#999999",
    textMuted: "#5E5E5E",
    disabled: "#3D3D3D", // a button that can't be pressed (white text on it)
    cardBorder: "#363636",
    border: "#363636",
    borderStrong: "#4D4D4D",
  },
  light: {
    primary: "#F5F5F5",
    secondary: "#FEFEFE",
    surface: "#FEFEFE",
    surfaceSecondary: "#F1F3F5",
    surfaceTertiary: "#E7EAEE",
    surfaceVariant: "#F1F3F5",
    cardBackground: "#FEFEFE",
    text: "#1F1F1F",
    textPrimary: "#1F1F1F",
    textSecondary: "#5F6368",
    textTertiary: "#8A8F98",
    textMuted: "#979DA6",
    disabled: "#D5D9DE",
    cardBorder: "#E0E0E0",
    border: "#E0E0E0",
    borderStrong: "#CDD2D8",
  },
};

// Game colours (dark-mode values) → the deeper shade light mode uses
const DEEPER = {
  "#FFC94A": "#B7860B", // gold
  "#4DA3FF": "#1F6FD1", // sky / defender / info
  "#A78BFA": "#7C3AED", // violet
  "#FF5C7A": "#E11D48", // rose / forward
  "#FFA53D": "#D9730D", // amber / goalkeeper / warning
  "#22C55E": "#16A34A", // win / success / midfielder
  "#F5B942": "#C28A0E", // draw
  "#F0526B": "#D42E4A", // loss / error
  "#FF3B5C": "#E0234E", // live
  "#CD7F32": "#A8651F", // bronze
  "#C7D0E0": "#7D8796", // silver
  "#8FE9FF": "#0E9CBF", // diamond
  "#7BD88F": "#2F9E4F", // rating band
};

const GAME = {
  gold: "#FFC94A",
  goldSoft: "rgba(255, 201, 74, 0.14)",
  sky: "#4DA3FF",
  skySoft: "rgba(77, 163, 255, 0.14)",
  violet: "#A78BFA",
  violetSoft: "rgba(167, 139, 250, 0.14)",
  rose: "#FF5C7A",
  roseSoft: "rgba(255, 92, 122, 0.14)",
  amber: "#FFA53D",
  amberSoft: "rgba(255, 165, 61, 0.14)",
  // Semantic
  success: "#22C55E",
  positive: "#22C55E",
  warning: "#FFA53D",
  error: "#F0526B",
  info: "#4DA3FF",
  // Results
  win: "#22C55E",
  draw: "#F5B942",
  loss: "#F0526B",
  live: "#FF3B5C",
  // Positions
  goalkeeper: "#FFA53D",
  defender: "#4DA3FF",
  midfielder: "#22C55E",
  forward: "#FF5C7A",
  // Badge tiers
  bronze: "#CD7F32",
  silver: "#C7D0E0",
  diamond: "#8FE9FF",
};

const BRAND = {
  accent: SPORTSHEART_RED.primary,
  accentDark: SPORTSHEART_RED.primaryDark,
  accentBright: SPORTSHEART_RED.secondary,
  accentSoft: "rgba(220, 38, 38, 0.14)",
  onAccent: "#FFFFFF",
};

/** Every colour token for a mode. */
export function themeColorsFor(mode = "dark") {
  const m = mode === "light" ? "light" : "dark";
  const game = {};
  for (const [k, v] of Object.entries(GAME)) game[k] = m === "light" && DEEPER[v] ? DEEPER[v] : v;
  return { ...NEUTRAL[m], ...BRAND, ...game };
}

function gradientsFor(mode) {
  const light = mode === "light";
  return {
    hero: light ? ["#FEFEFE", "#F5F5F5"] : ["#1E1E1E", "#121212"],
    accent: [SPORTSHEART_RED.primary, SPORTSHEART_RED.secondary],
    gold: ["#FFD873", "#FFA53D"],
    danger: ["#FF7A93", "#E23A5C"],
    pitch: ["#0F3D24", "#0A2A19"],
    card: light ? ["rgba(0,0,0,0.035)", "rgba(0,0,0,0.005)"] : ["rgba(255,255,255,0.06)", "rgba(255,255,255,0.01)"],
  };
}

function typographyFor(c) {
  return {
    display: { fontSize: 34, fontWeight: "900", color: c.textPrimary, letterSpacing: -0.8 },
    h1: { fontSize: 28, fontWeight: "800", color: c.textPrimary, letterSpacing: -0.5 },
    h2: { fontSize: 22, fontWeight: "800", color: c.textPrimary, letterSpacing: -0.3 },
    h3: { fontSize: 18, fontWeight: "700", color: c.textPrimary },
    body: { fontSize: 15, fontWeight: "400", color: c.textSecondary },
    caption: { fontSize: 13, fontWeight: "400", color: c.textTertiary },
    button: { fontSize: 15, fontWeight: "700", color: c.textPrimary },
    tiny: { fontSize: 11, fontWeight: "500", color: c.textSecondary },
    label: { fontSize: 10, fontWeight: "800", color: c.textTertiary, textTransform: "uppercase", letterSpacing: 1.1 },
    sectionHeader: { fontSize: 12, fontWeight: "800", color: c.textPrimary, textTransform: "uppercase", letterSpacing: 1.2 },
    score: { fontSize: 44, lineHeight: 50, fontWeight: "900", color: c.textPrimary, letterSpacing: -1 },
    statValue: { fontSize: 22, fontWeight: "800", color: c.textPrimary },
  };
}

// ── Colour values ───────────────────────────────────────────────────────────
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** "#rgb" / "#rrggbb" / "rgb()" / "rgba()" → { r, g, b, a } (null otherwise). */
export function parseColor(v) {
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) {
    const [r, g, b] = m[1].split("").map((x) => parseInt(x + x, 16));
    return { r, g, b, a: 1 };
  }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (m) return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16), a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] };
  return null;
}
const rgbKey = (c) => `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`;
const fmt = (c, a) => (a >= 1 ? `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`.toUpperCase() : `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${+a.toFixed(3)})`);

// Each mode-dependent colour: its value in each mode, looked up by either value
const VARIANTS = (() => {
  const d = themeColorsFor("dark");
  const l = themeColorsFor("light");
  const byMode = { dark: new Map(), light: new Map() };
  for (const k of Object.keys(d)) {
    const cd = parseColor(d[k]);
    const cl = parseColor(l[k]);
    if (!cd || !cl || rgbKey(cd) === rgbKey(cl)) continue;
    const pair = { dark: cd, light: cl };
    byMode.dark.set(rgbKey(cd), pair);
    byMode.light.set(rgbKey(cl), pair);
  }
  // The legacy navy & emerald design's colours, still written out here and there
  const legacy = {
    "#070B14": "primary",
    "#0B1220": "secondary",
    "#111A2C": "surface",
    "#16213A": "surfaceSecondary",
    "#1C2942": "surfaceTertiary",
    "#F2F6FF": "textPrimary",
    "#9AA8C2": "textSecondary",
    "#66748F": "textTertiary",
    "#3E4A63": "textMuted",
  };
  for (const [v, k] of Object.entries(legacy)) byMode.dark.set(rgbKey(parseColor(v)), { dark: parseColor(d[k]), light: parseColor(l[k]) });
  return byMode;
})();
// The old emerald accent, still written out in a few styles: now SportsHeart red
const LEGACY_BRAND = new Map([
  ["0,224,138", { to: SPORTSHEART_RED.primary }],
  ["0,179,110", { to: SPORTSHEART_RED.primaryDark }],
]);

const isColorProp = (k) => typeof k === "string" && /colou?r$/i.test(k);
const TINT_PROPS = /^(backgroundColor|border(Top|Bottom|Left|Right|Start|End)?Color)$/;

let MODE = "dark";
/** The mode the theme is in ("dark" | "light"). */
export const getThemeMode = () => MODE;

/**
 * How a style value follows the mode: { pair, a } (a theme colour, or an alpha
 * of one), { white: a } (a faint white tint) or null (fixed colour).
 */
function describe(value, prop) {
  const c = parseColor(value);
  if (!c) return null;
  const k = rgbKey(c);
  const pair = VARIANTS[MODE].get(k) || (MODE !== "dark" && VARIANTS.dark.get(k));
  if (pair) return { pair, a: c.a };
  if (k === "255,255,255" && c.a <= 0.3 && TINT_PROPS.test(prop)) return { white: c.a };
  return null;
}
function valueOf(d, mode) {
  if (d.pair) return fmt(d.pair[mode], d.a);
  if (d.white != null) return mode === "light" ? fmt({ r: 0, g: 0, b: 0 }, Math.max(0.04, d.white * 0.65)) : fmt({ r: 255, g: 255, b: 255 }, d.white);
  return null;
}

// Every tracked colour: { root, path, plan } — root[path[0]]…[path[n-1]] is
// the object holding the colours, plan its [key, description] pairs. A switch
// builds NEW objects along the path (root itself is a module-level sheet or
// map): React Native deep-freezes every style object it is given in
// development, so a style that has been on screen can't be changed in place.
const TRACKED = [];

function planFor(obj, keyOk) {
  const plan = [];
  for (const key of Object.keys(obj)) {
    const v = obj[key];
    if (typeof v !== "string" || !keyOk(key)) continue;
    const brand = LEGACY_BRAND.get(rgbKey(parseColor(v) || { r: -1, g: -1, b: -1 }));
    if (brand) {
      const a = parseColor(v).a;
      obj[key] = a >= 1 ? brand.to : fmt(parseColor(brand.to), a);
      continue;
    }
    const d = describe(v, key);
    if (!d) continue;
    plan.push([key, d]);
    // Built in the current mode (not on screen yet, so not frozen)
    const now = valueOf(d, MODE);
    if (now !== v) obj[key] = now;
  }
  return plan;
}

/** Follow the mode: every entry of a StyleSheet-shaped object ({ name: { color… } }). */
export function trackStyles(sheet) {
  if (!sheet || typeof sheet !== "object") return sheet;
  for (const k of Object.keys(sheet)) {
    const entry = sheet[k];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const plan = planFor(entry, isColorProp);
    if (plan.length) TRACKED.push({ root: sheet, path: [k], plan });
  }
  return sheet;
}

/**
 * A map of colours kept at module level ({ W: theme.colors.win, … }, or
 * nested: { ok: { label, color } }) that follows the mode.
 */
export function themed(map, depth = 0, root = map, path = []) {
  if (!map || typeof map !== "object" || depth > 3) return map;
  const plan = planFor(map, () => true);
  if (plan.length) TRACKED.push({ root, path, plan });
  for (const key of Object.keys(map)) {
    const v = map[key];
    if (v && typeof v === "object") themed(v, depth + 1, root, [...path, key]);
  }
  return map;
}

/** Put one tracked object in `mode`: a new copy along its path (the root is updated in place). */
function retint({ root, path, plan }, mode) {
  if (!path.length) {
    for (const [key, d] of plan) {
      try {
        root[key] = valueOf(d, mode);
      } catch (e) {
        // (a frozen map: keeps its colour)
      }
    }
    return;
  }
  const chain = [root];
  for (const k of path) {
    const o = chain[chain.length - 1][k];
    if (!o || typeof o !== "object") return;
    chain.push(o);
  }
  let next = Array.isArray(chain[chain.length - 1]) ? [...chain[chain.length - 1]] : { ...chain[chain.length - 1] };
  for (const [key, d] of plan) next[key] = valueOf(d, mode);
  for (let i = path.length - 1; i >= 1; i--) {
    const parent = chain[i];
    next = Array.isArray(parent) ? Object.assign([...parent], { [path[i]]: next }) : { ...parent, [path[i]]: next };
  }
  try {
    root[path[0]] = next;
  } catch (e) {
    // (a frozen root: keeps its colours)
  }
}

/**
 * StyleSheet.create remembers where each colour came from (call once, before
 * the app's modules load: index.js). Entries aren't frozen, so they can be
 * retinted when the mode changes.
 */
export function installStyleTracking() {
  if (StyleSheet?.create?.__fmTracked) return;
  const create = (obj) => trackStyles(obj);
  create.__fmTracked = true;
  try {
    StyleSheet.create = create;
  } catch (e) {
    // (read-only StyleSheet: styles keep the mode they were built in)
  }
}

/** A game colour as the current mode shows it (deeper on light surfaces). */
export function tone(hex) {
  if (MODE !== "light" || typeof hex !== "string") return hex;
  return DEEPER[hex.toUpperCase()] || hex;
}

const C0 = themeColorsFor("dark");

export const theme = {
  mode: "dark",
  colors: { ...C0 },

  // Ready-made gradients for LinearGradient
  gradients: gradientsFor("dark"),

  spacing: {
    xxs: 2,
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 48,
  },

  borderRadius: {
    xs: 6,
    sm: 10,
    md: 14,
    lg: 20,
    xl: 28,
    pill: 999,
  },

  typography: typographyFor(C0),

  shadows: {
    card: Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 16,
      },
      android: { elevation: 6 },
      default: {},
    }),
    button: Platform.select({
      ios: {
        shadowColor: SPORTSHEART_RED.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
      },
      android: { elevation: 4 },
      default: {},
    }),
    subtle: Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 6,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },

  // ── Helpers ──
  tone,

  getRatingColor(r) {
    if (r == null) return theme.colors.textTertiary;
    if (r <= 6.0) return tone("#F0526B");
    if (r <= 7.0) return tone("#FFC94A");
    if (r <= 8.0) return tone("#22C55E");
    return tone("#8FE9FF");
  },

  getOverallColor(ovr) {
    if (ovr >= 85) return tone("#8FE9FF");
    if (ovr >= 80) return tone("#22C55E");
    if (ovr >= 75) return tone("#7BD88F");
    if (ovr >= 70) return tone("#FFC94A");
    if (ovr >= 60) return tone("#FFA53D");
    return tone("#F0526B");
  },

  getPositionColor(pos) {
    switch (pos) {
      case "GK":
        return theme.colors.goalkeeper;
      case "DEF":
        return theme.colors.defender;
      case "MID":
        return theme.colors.midfielder;
      case "FWD":
        return theme.colors.forward;
      default:
        return theme.colors.textSecondary;
    }
  },

  getPositionAbbr(pos) {
    return pos || "—";
  },

  // Convert "#RRGGBB" → "rgba(r,g,b,a)"
  alpha(hex, a = 0.15) {
    if (!hex || typeof hex !== "string") return MODE === "light" ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    const h = hex.replace("#", "");
    if (h.length !== 6) return MODE === "light" ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  },

  /**
   * A team / kit colour used as text on the mode's surface: mixed toward
   * white (dark mode) or black (light mode) until it reads (3:1).
   */
  legible(color) {
    const c = parseColor(color);
    if (!c) return theme.colors.textPrimary;
    const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const lum = (x) => 0.2126 * lin(x.r) + 0.7152 * lin(x.g) + 0.0722 * lin(x.b);
    const light = MODE === "light";
    const bg = lum(parseColor(theme.colors.surface));
    const to = light ? 0 : 255;
    for (let t = 0; t <= 1.0001; t += 0.1) {
      const m = { r: c.r + (to - c.r) * t, g: c.g + (to - c.g) * t, b: c.b + (to - c.b) * t };
      const l = lum(m);
      if ((Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05) >= 3) return t === 0 ? color : "#" + [m.r, m.g, m.b].map(hex2).join("");
    }
    return theme.colors.textPrimary;
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Shared styles
// ─────────────────────────────────────────────────────────────────────────────

function commonStylesFor(c) {
  return {
    container: { flex: 1, backgroundColor: c.primary },
    card: { backgroundColor: c.cardBackground, borderRadius: 14, padding: 16, marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder },
    headerCard: { backgroundColor: c.cardBackground, borderRadius: 20, padding: 24, marginBottom: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder },
    bubble: { backgroundColor: c.surface, borderRadius: 14, marginHorizontal: 12, marginTop: 12, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder },
    button: { backgroundColor: c.accent, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 20, alignItems: "center", justifyContent: "center" },
    buttonSecondary: { backgroundColor: c.surfaceSecondary, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderStrong },
    input: { backgroundColor: c.surfaceSecondary, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 14, color: c.textPrimary, borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderStrong, fontSize: 15 },
    chip: { backgroundColor: c.surfaceSecondary, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14, marginRight: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder },
    activeChip: { backgroundColor: c.accentSoft, borderColor: c.accent },
    statCard: { backgroundColor: c.surfaceSecondary, borderRadius: 10, padding: 12, alignItems: "center", minWidth: 80, borderWidth: StyleSheet.hairlineWidth, borderColor: c.cardBorder },
    sectionBubble: { backgroundColor: c.accentSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, alignSelf: "flex-start", marginBottom: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(c.accent, 0.35) },
    sectionBubbleText: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 1.1, color: c.accent },
    // Screen header used across stack screens
    screenHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 56, paddingBottom: 14, paddingHorizontal: 16, backgroundColor: c.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.cardBorder },
    screenTitle: { fontSize: 19, fontWeight: "800", color: c.textPrimary, letterSpacing: -0.3 },
    iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary },
  };
}

export const commonStyles = commonStylesFor(C0);

// ── Switching mode ──────────────────────────────────────────────────────────
const listeners = new Set();
/** Called with the new mode after every switch; returns the unsubscribe. */
export function onThemeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Put the whole theme (and every tracked style) in `mode`. Returns true when it changed. */
export function applyThemeMode(mode) {
  const next = mode === "light" ? "light" : "dark";
  if (next === MODE) return false;
  MODE = next;
  theme.mode = next;
  const c = themeColorsFor(next);
  Object.assign(theme.colors, c);
  // New objects / arrays rather than writing into ones a screen may hold (frozen in development)
  const g = gradientsFor(next);
  for (const k of Object.keys(g)) theme.gradients[k] = g[k];
  const t = typographyFor(c);
  for (const k of Object.keys(t)) theme.typography[k] = { ...(theme.typography[k] || {}), ...t[k] };
  const cs = commonStylesFor(c);
  for (const k of Object.keys(cs)) commonStyles[k] = { ...(commonStyles[k] || {}), ...cs[k] };
  for (const entry of TRACKED) retint(entry, next);
  listeners.forEach((fn) => {
    try {
      fn(next);
    } catch (e) {
      console.warn("Theme listener failed:", e);
    }
  });
  return true;
}

export default theme;
