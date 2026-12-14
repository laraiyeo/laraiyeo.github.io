import { StyleSheet, Platform } from "react-native";

// ─────────────────────────────────────────────────────────────────────────────
// Football Manager design system
//
// A modern, high-contrast dark theme built around a deep navy base, an
// electric emerald accent and a warm gold highlight. Tokens are grouped so
// screens can compose consistent surfaces without hard-coding colours.
// ─────────────────────────────────────────────────────────────────────────────

const palette = {
  // Base surfaces (darkest → lightest)
  ink: "#070B14",
  base: "#0B1220",
  raised: "#111A2C",
  elevated: "#16213A",
  overlay: "#1C2942",

  // Accents
  emerald: "#00E08A",
  emeraldDeep: "#00B36E",
  emeraldSoft: "rgba(0, 224, 138, 0.14)",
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

  // Text
  text: "#F2F6FF",
  textDim: "#9AA8C2",
  textFaint: "#66748F",
  textGhost: "#3E4A63",

  // Lines
  line: "rgba(255, 255, 255, 0.08)",
  lineStrong: "rgba(255, 255, 255, 0.16)",
};

export const theme = {
  colors: {
    // Core surfaces
    primary: palette.ink,
    secondary: palette.base,
    surface: palette.raised,
    surfaceSecondary: palette.elevated,
    surfaceTertiary: palette.overlay,
    surfaceVariant: palette.elevated,

    // Accents
    accent: palette.emerald,
    accentDark: palette.emeraldDeep,
    accentSoft: palette.emeraldSoft,
    gold: palette.gold,
    goldSoft: palette.goldSoft,
    sky: palette.sky,
    skySoft: palette.skySoft,
    violet: palette.violet,
    violetSoft: palette.violetSoft,
    rose: palette.rose,
    roseSoft: palette.roseSoft,
    amber: palette.amber,
    amberSoft: palette.amberSoft,

    // Semantic
    success: palette.emerald,
    warning: palette.amber,
    error: palette.rose,
    info: palette.sky,

    // Text
    text: palette.text,
    textPrimary: palette.text,
    textSecondary: palette.textDim,
    textTertiary: palette.textFaint,
    textMuted: palette.textGhost,

    // Cards / lines
    cardBackground: palette.raised,
    cardBorder: palette.line,
    border: palette.line,
    borderStrong: palette.lineStrong,

    // Results
    win: "#22C55E",
    draw: "#F5B942",
    loss: "#F0526B",
    live: "#FF3B5C",

    // Positions
    goalkeeper: "#FFA53D",
    defender: "#4DA3FF",
    midfielder: "#00E08A",
    forward: "#FF5C7A",

    // Badge tiers
    bronze: "#CD7F32",
    silver: "#C7D0E0",
    gold: "#FFC94A",
    diamond: "#8FE9FF",
  },

  // Ready-made gradients for LinearGradient
  gradients: {
    hero: ["#0E1A2F", "#0B1220"],
    accent: ["#00E08A", "#00A9C7"],
    gold: ["#FFD873", "#FFA53D"],
    danger: ["#FF7A93", "#E23A5C"],
    pitch: ["#0F3D24", "#0A2A19"],
    card: ["rgba(255,255,255,0.06)", "rgba(255,255,255,0.01)"],
  },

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

  typography: {
    display: { fontSize: 34, fontWeight: "900", color: palette.text, letterSpacing: -0.8 },
    h1: { fontSize: 28, fontWeight: "800", color: palette.text, letterSpacing: -0.5 },
    h2: { fontSize: 22, fontWeight: "800", color: palette.text, letterSpacing: -0.3 },
    h3: { fontSize: 18, fontWeight: "700", color: palette.text },
    body: { fontSize: 15, fontWeight: "400", color: palette.textDim },
    caption: { fontSize: 13, fontWeight: "400", color: palette.textFaint },
    button: { fontSize: 15, fontWeight: "700", color: palette.text },
    tiny: { fontSize: 11, fontWeight: "500", color: palette.textDim },
    label: {
      fontSize: 10,
      fontWeight: "800",
      color: palette.textFaint,
      textTransform: "uppercase",
      letterSpacing: 1.1,
    },
    sectionHeader: {
      fontSize: 12,
      fontWeight: "800",
      color: palette.text,
      textTransform: "uppercase",
      letterSpacing: 1.2,
    },
    score: {
      fontSize: 44,
      lineHeight: 50,
      fontWeight: "900",
      color: palette.text,
      letterSpacing: -1,
    },
    statValue: { fontSize: 22, fontWeight: "800", color: palette.text },
  },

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
        shadowColor: "#00E08A",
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
  getRatingColor(r) {
    if (r == null) return palette.textFaint;
    if (r <= 6.0) return "#F0526B";
    if (r <= 7.0) return "#FFC94A";
    if (r <= 8.0) return "#22C55E";
    return "#8FE9FF";
  },

  getOverallColor(ovr) {
    if (ovr >= 85) return "#8FE9FF";
    if (ovr >= 80) return "#00E08A";
    if (ovr >= 75) return "#7BD88F";
    if (ovr >= 70) return "#FFC94A";
    if (ovr >= 60) return "#FFA53D";
    return "#F0526B";
  },

  getPositionColor(pos) {
    switch (pos) {
      case "GK":
        return "#FFA53D";
      case "DEF":
        return "#4DA3FF";
      case "MID":
        return "#00E08A";
      case "FWD":
        return "#FF5C7A";
      default:
        return palette.textDim;
    }
  },

  getPositionAbbr(pos) {
    return pos || "—";
  },

  // Convert "#RRGGBB" → "rgba(r,g,b,a)"
  alpha(hex, a = 0.15) {
    if (!hex || typeof hex !== "string") return `rgba(255,255,255,${a})`;
    const h = hex.replace("#", "");
    if (h.length !== 6) return `rgba(255,255,255,${a})`;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Shared styles
// ─────────────────────────────────────────────────────────────────────────────

export const commonStyles = {
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },

  card: {
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },

  headerCard: {
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },

  bubble: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    marginHorizontal: 12,
    marginTop: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },

  button: {
    backgroundColor: theme.colors.accent,
    borderRadius: theme.borderRadius.sm,
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  buttonSecondary: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.sm,
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderStrong,
  },

  input: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.sm,
    paddingVertical: 11,
    paddingHorizontal: 14,
    color: theme.colors.textPrimary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderStrong,
    fontSize: 15,
  },

  chip: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.pill,
    paddingVertical: 7,
    paddingHorizontal: 14,
    marginRight: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },

  activeChip: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },

  statCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.sm,
    padding: 12,
    alignItems: "center",
    minWidth: 80,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },

  sectionBubble: {
    backgroundColor: theme.colors.accentSoft,
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignSelf: "flex-start",
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.alpha(theme.colors.accent, 0.35),
  },

  sectionBubbleText: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 1.1,
    color: theme.colors.accent,
  },

  // Screen header used across stack screens
  screenHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 56,
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },

  screenTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    letterSpacing: -0.3,
  },

  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surfaceSecondary,
  },
};

export default theme;
