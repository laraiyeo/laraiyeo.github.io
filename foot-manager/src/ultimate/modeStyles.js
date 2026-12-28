import { StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";

export const fmtCoins = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`);
export const WIN = "#22C55E";
export const LOSS = "#F0526B";

/** What the mode screens share (Cup, Draft, Shootout, Evolutions, Season). */
export const ms = trackStyles({
  hero: { borderRadius: 16, padding: 14 },
  // (the banners are dark in both modes)
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: "rgba(255,255,255,0.65)" },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  heroDim: { fontSize: 11, color: "rgba(255,255,255,0.75)", marginTop: 3, lineHeight: 16 },
  big: { fontSize: 32, fontWeight: "900", color: "#FFC94A" },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 8 },
  card: { padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  title: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  text: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  playBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  playText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
  endBtn: { paddingHorizontal: 16, paddingVertical: 13, justifyContent: "center", borderRadius: 12, backgroundColor: theme.colors.roseSoft },
  endText: { fontSize: 13, fontWeight: "900", color: theme.colors.rose },
  off: { opacity: 0.45 },
  gold: { fontSize: 12.5, fontWeight: "900", color: theme.colors.gold },
  packTag: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.colors.goldSoft },
  packTagText: { fontSize: 9, fontWeight: "800", color: theme.colors.gold },
  dot: { width: 10, height: 10, borderRadius: 5 },
  track: { height: 5, borderRadius: 3, marginTop: 5, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: theme.colors.accent },
});
