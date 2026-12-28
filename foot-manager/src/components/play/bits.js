/** Small pieces the player career's screens share. */
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { HeaderBackButton } from "../BackButton";
import { useHeaderEdge, useScreenSize } from "../../utils/useScreenSize";
import { Meter, PillTabs } from "../InsightBits";

export const rateColor = (r) => (r >= 8 ? theme.colors.success : r >= 7 ? "#84CC16" : r >= 6 ? theme.colors.warning : theme.colors.error);
export const share = (v) => (v >= 0.66 ? theme.colors.success : v >= 0.4 ? theme.colors.warning : theme.colors.error);

export function PcHeader({ title, sub, navigation, back = false, right }) {
  const { headerTop } = useScreenSize();
  const edge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  return (
    <View style={[s.header, { paddingTop: headerTop }, edge]}>
      {back ? <HeaderBackButton navigation={navigation} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.title} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** The tabs under a header, with as much room below them as above (pages under them start with P.under). */
export const PcTabs = (props) => <PillTabs {...props} style={s.tabs} />;

/** Icon · label · bar · number. */
export function Gauge({ icon, label, value, color, text, testID }) {
  const v = Math.max(0, Math.min(100, value || 0)), c = color || share(v / 100);
  return (
    <View style={s.gauge} testID={testID}>
      <Ionicons name={icon} size={14} color={c} />
      <Text style={s.gaugeLabel} numberOfLines={1}>{label}</Text>
      <Meter value={v / 100} color={c} height={6} />
      <Text style={s.gaugeValue}>{text ?? Math.round(v)}</Text>
    </View>
  );
}

/** A tappable row: icon, title, a line under it, something on the right. */
export function Row({ icon, color, title, text, right, onPress, disabled, testID, chevron, lines = 2, children }) {
  const c = color || theme.colors.accent, Box = onPress ? TouchableOpacity : View;
  return (
    <Box testID={testID} style={[s.row, disabled && { opacity: 0.5 }]} onPress={onPress} disabled={onPress ? !!disabled : undefined} activeOpacity={0.8}>
      {icon ? (
        <View style={[s.rowIcon, { backgroundColor: theme.alpha(c, 0.16) }]}>
          <Ionicons name={icon} size={17} color={c} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={1}>{title}</Text>
        {text ? <Text style={s.rowText} numberOfLines={lines}>{text}</Text> : null}
        {children}
      </View>
      {typeof right === "string" ? <Text style={s.rowRight}>{right}</Text> : right}
      {chevron ? <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} /> : null}
    </Box>
  );
}

export function Btn({ label, icon, onPress, kind = "main", disabled, testID, style, small }) {
  const main = kind === "main", gold = kind === "gold", red = kind === "danger", fg = main ? "#FFFFFF" : gold ? "#111111" : red ? theme.colors.error : theme.colors.textPrimary;
  return (
    <TouchableOpacity testID={testID} disabled={disabled} onPress={onPress} activeOpacity={0.85} accessibilityRole="button" style={[s.btn, small && s.btnSmall, main && { backgroundColor: theme.colors.accent }, gold && { backgroundColor: theme.colors.gold }, red && { borderColor: theme.alpha(theme.colors.error, 0.6), borderWidth: 1 }, disabled && { opacity: 0.45 }, style]}>
      {icon ? <Ionicons name={icon} size={small ? 13 : 16} color={fg} /> : null}
      <Text style={[s.btnText, small && { fontSize: 12 }, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{label}</Text>
    </TouchableOpacity>
  );
}

/** "+12" chips: what something did. */
export function Effects({ lines = [], center }) {
  return (
    <View style={[s.effects, center && { justifyContent: "center" }]}>
      {lines.map((l, i) => (
        <View key={`${l.label}${i}`} style={[s.effect, { backgroundColor: theme.alpha(l.good === false ? theme.colors.error : theme.colors.success, 0.15) }]}>
          <Text style={[s.effectText, { color: l.good === false ? theme.colors.error : theme.colors.success }]}>{l.label} {l.value}</Text>
        </View>
      ))}
    </View>
  );
}

export const pcStyles = trackStyles({
  screen: { flex: 1, backgroundColor: theme.colors.primary },
  body: { padding: 14, gap: 12, paddingBottom: 28 },
  under: { padding: 14, paddingTop: 4, gap: 12, paddingBottom: 28 }, // (body, below PcTabs)
  card: { padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  h: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  p: { fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary },
  dim: { fontSize: 11, lineHeight: 15, color: theme.colors.textTertiary },
  strong: { fontWeight: "900", color: theme.colors.textPrimary },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.cardBorder, marginVertical: 8 },
  across: { flexDirection: "row", alignItems: "center", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});

const s = trackStyles({
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  title: { fontSize: 19, fontWeight: "900", color: theme.colors.textPrimary },
  sub: { fontSize: 11.5, fontWeight: "700", color: theme.colors.textSecondary, marginTop: 1 },
  tabs: { paddingBottom: 10 },
  gauge: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  gaugeLabel: { width: 84, fontSize: 11.5, fontWeight: "700", color: theme.colors.textSecondary },
  gaugeValue: { minWidth: 28, textAlign: "right", fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  rowText: { fontSize: 11.5, lineHeight: 15, color: theme.colors.textSecondary, marginTop: 1 },
  rowRight: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  btnSmall: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 9 },
  btnText: { fontSize: 14, fontWeight: "900" },
  effects: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 6 },
  effect: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  effectText: { fontSize: 11, fontWeight: "900" },
});
