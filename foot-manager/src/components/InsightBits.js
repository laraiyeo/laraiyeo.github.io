/**
 * InsightBits.js — small building blocks shared by the Team Management and
 * Youth Academy screens: section cards, stat tiles, meters, a sparkline,
 * star ratings, a pill tab bar and filter chips. Styled to match the
 * Season Overview / Club Office screens.
 */
import React, { memo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import Svg, { Path, Circle } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";

const C = theme.colors;

/** Card with an icon + title row and an optional right-hand note or action. */
export function Section({ icon, iconColor = C.accent, title, right, onRight, children, style, testID }) {
  return (
    <View style={[s.section, style]} testID={testID}>
      {title ? (
        <View style={s.sectionHead}>
          {icon ? <Ionicons name={icon} size={14} color={iconColor} /> : null}
          <Text style={s.sectionTitle} numberOfLines={1}>{title}</Text>
          {right ? (
            onRight ? (
              <TouchableOpacity onPress={onRight} hitSlop={8}>
                <Text style={s.link}>{right}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={s.sectionNote}>{right}</Text>
            )
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Value + label tile, with an optional context line ("3rd of 20"). */
export function StatTile({ value, label, sub, subColor, color, style }) {
  return (
    <View style={[s.tile, style]}>
      <Text style={[s.tileValue, color && { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={s.tileLabel} numberOfLines={1}>{label}</Text>
      {sub ? <Text style={[s.tileSub, subColor && { color: subColor }]} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

/** Horizontal meter (0..1), with an optional ghost fill behind (e.g. potential). */
export function Meter({ value = 0, ghost = null, color = C.accent, height = 5, style }) {
  const pct = (v) => `${Math.round(Math.max(0, Math.min(1, v || 0)) * 100)}%`;
  return (
    <View style={[s.track, { height, borderRadius: height / 2 }, style]}>
      {ghost != null ? <View style={[s.fill, { width: pct(ghost), backgroundColor: theme.alpha(color, 0.25) }]} /> : null}
      <View style={[s.fill, { width: pct(value), backgroundColor: color }]} />
    </View>
  );
}

/** Tiny line chart of numbers (no axes). */
export const Sparkline = memo(function Sparkline({ values = [], width = 64, height = 22, color = C.accent, min, max }) {
  if (!values || values.length < 2) return <View style={{ width, height }} />;
  const lo = min ?? Math.min(...values);
  const hi = max ?? Math.max(...values);
  const span = hi - lo || 1;
  const pad = 2.5;
  const xy = values.map((v, i) => [pad + (i / (values.length - 1)) * (width - pad * 2), pad + (1 - (v - lo) / span) * (height - pad * 2)]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lx, ly] = xy[xy.length - 1];
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={color} strokeWidth={1.6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={lx} cy={ly} r={2.2} fill={color} />
    </Svg>
  );
});

/** 0–5 stars in half steps. */
export function Stars({ value = 0, size = 11, color = C.gold }) {
  const out = [];
  for (let i = 1; i <= 5; i++) {
    const name = value >= i ? "star" : value >= i - 0.5 ? "star-half" : "star-outline";
    out.push(<Ionicons key={i} name={name} size={size} color={value >= i - 0.5 ? color : C.textMuted} />);
  }
  return <View style={{ flexDirection: "row", gap: 1 }}>{out}</View>;
}

/** Pill tab bar. tabs: [{ key, label, icon?, badge? }] */
export function PillTabs({ tabs, active, onChange, style }) {
  return (
    <View style={[s.tabBar, style]}>
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <TouchableOpacity key={t.key} style={[s.tab, t.badge && s.tabWide, on && s.tabOn]} onPress={() => onChange(t.key)} testID={`tab-${t.key}`}>
            {t.icon ? <Ionicons name={t.icon} size={12} color={on ? C.accent : C.textSecondary} /> : null}
            <Text style={[s.tabText, on && s.tabTextOn]} numberOfLines={1}>{t.label}</Text>
            {t.badge ? (
              <View style={s.tabBadge}>
                <Text style={s.tabBadgeText}>{t.badge}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Horizontally scrolling chips. items: [{ key, label, testID, dim }] */
export function ChipRow({ items, active, onChange, color = C.accent, label }) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
      {label ? <Text style={s.chipLabel}>{label}</Text> : null}
      {items.map((it) => {
        const on = it.key === active;
        return (
          <TouchableOpacity
            key={it.key}
            testID={it.testID}
            accessibilityState={{ selected: on }}
            style={[s.chip, it.dim && !on && { opacity: 0.5 }, on && { backgroundColor: theme.alpha(color, 0.16), borderColor: color }]}
            onPress={() => onChange(it.key)}
          >
            <Text style={[s.chipText, on && { color }]}>{it.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

/** Row of quick-link buttons. links: [{ key, label, icon, onPress }] */
export function QuickLinks({ links }) {
  return (
    <View style={s.quickRow}>
      {links.map((l) => (
        <TouchableOpacity key={l.key} style={s.quickBtn} onPress={l.onPress} testID={`quick-${l.key}`}>
          <Ionicons name={l.icon} size={14} color={l.color || C.accent} />
          <Text style={s.quickText} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75}>{l.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** Vertical bars with a label under each. bars: [{ key, label, value, color?, note? }] */
export function MiniBars({ bars, max, height = 70, color = C.accent }) {
  const top = max || Math.max(1, ...bars.map((b) => b.value || 0));
  // Every column gets a note line when any has one, so the bars stay level
  const notes = bars.some((b) => b.note);
  return (
    <View style={s.barsRow}>
      {bars.map((b) => (
        <View key={b.key} style={s.barCol}>
          <Text style={s.barValue}>{b.value || 0}</Text>
          <View style={[s.barTrack, { height }]}>
            <View style={[s.barFill, { height: `${Math.round(((b.value || 0) / top) * 100)}%`, backgroundColor: b.color || color }]} />
          </View>
          <Text style={s.barLabel} numberOfLines={1}>{b.label}</Text>
          {notes ? <Text style={s.barNote} numberOfLines={1}>{b.note || " "}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** 1st / 2nd / 3rd … */
export const ordinal = (n) => {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
};

export const insightStyles = trackStyles({
  dim: { fontSize: 11.5, color: C.textTertiary, lineHeight: 16 },
  body: { fontSize: 12, color: C.textSecondary, lineHeight: 17 },
  strong: { color: C.textPrimary, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  subHead: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.9, color: C.textTertiary, marginTop: 10, marginBottom: 4, textTransform: "uppercase" },
  pill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  pillText: { fontSize: 9.5, fontWeight: "900" },
});

const s = trackStyles({
  section: { padding: 12, borderRadius: 14, backgroundColor: C.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  sectionTitle: { flex: 1, fontSize: 12.5, fontWeight: "900", color: C.textPrimary },
  sectionNote: { textAlign: "right", fontSize: 10.5, fontWeight: "700", color: C.textTertiary },
  link: { fontSize: 11, fontWeight: "800", color: C.accent },
  tile: { width: "23%", flexGrow: 1, alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, borderRadius: 10, backgroundColor: C.surfaceSecondary },
  tileValue: { fontSize: 15, fontWeight: "900", color: C.textPrimary },
  tileLabel: { fontSize: 9, fontWeight: "700", color: C.textTertiary, marginTop: 2, textAlign: "center" },
  tileSub: { fontSize: 9, fontWeight: "800", color: C.textSecondary, marginTop: 3 },
  track: { flex: 1, backgroundColor: C.surfaceTertiary, overflow: "hidden", position: "relative" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  tabBar: { flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingTop: 10 },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8, borderRadius: 999, backgroundColor: C.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  tabOn: { backgroundColor: C.accentSoft, borderColor: C.accent },
  tabWide: { flexGrow: 1.45 },
  tabText: { fontSize: 11, fontWeight: "700", color: C.textSecondary },
  tabTextOn: { color: C.accent },
  tabBadge: { minWidth: 15, height: 15, paddingHorizontal: 3, borderRadius: 8, backgroundColor: C.rose, alignItems: "center", justifyContent: "center" },
  tabBadgeText: { fontSize: 9, fontWeight: "900", color: "#fff" },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  chipLabel: { fontSize: 10, fontWeight: "800", color: C.textTertiary, marginRight: 2 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  chipText: { fontSize: 11, fontWeight: "800", color: C.textSecondary },
  quickRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  // Icon above the label, label wraps/shrinks inside the button (long labels like "Dressing room" on narrow phones)
  quickBtn: { flexGrow: 1, flexBasis: "22%", minWidth: 64, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 10, backgroundColor: C.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  quickText: { fontSize: 11, fontWeight: "800", color: C.textPrimary, textAlign: "center", flexShrink: 1, maxWidth: "100%" },
  barsRow: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  barCol: { flex: 1, alignItems: "center" },
  barValue: { fontSize: 10, fontWeight: "900", color: C.textPrimary, marginBottom: 3 },
  barTrack: { width: "70%", maxWidth: 34, justifyContent: "flex-end", borderRadius: 6, backgroundColor: C.surfaceSecondary, overflow: "hidden" },
  barFill: { width: "100%", borderRadius: 6 },
  barLabel: { fontSize: 9.5, fontWeight: "800", color: C.textSecondary, marginTop: 4 },
  barNote: { fontSize: 8.5, fontWeight: "700", color: C.textTertiary },
});
