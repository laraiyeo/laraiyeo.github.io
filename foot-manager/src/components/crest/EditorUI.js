/**
 * EditorUI.js — small controls shared by the badge and kit designers:
 * a one-thumb slider, colour picker (swatches + hex), option chips, category
 * tabs and section labels. Styled with the app theme.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, ScrollView, PanResponder, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import { PALETTE, normHex, readableOn } from "../../utils/crest";

const KNOB = 22;
const PAD = 14;

/** One-thumb slider: drag the thumb or tap the track. */
export function Slider({ label, value, min = 0, max = 100, step = 1, onChange, format, testID }) {
  const [w, setW] = useState(0);
  const live = useRef({});
  live.current = { value, min, max, step, onChange, w };
  const grabX = useRef(0);
  const track = Math.max(1, w - PAD * 2);
  const frac = max > min ? (Math.min(max, Math.max(min, value)) - min) / (max - min) : 0;

  const valueAt = (x) => {
    const L = live.current;
    const tw = Math.max(1, L.w - PAD * 2);
    const f = Math.max(0, Math.min(1, (x - PAD) / tw));
    const raw = L.min + f * (L.max - L.min);
    const v = Math.round(raw / L.step) * L.step;
    return Math.round(Math.max(L.min, Math.min(L.max, v)) * 1000) / 1000;
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        grabX.current = e.nativeEvent.locationX;
        const v = valueAt(grabX.current);
        if (v !== live.current.value) live.current.onChange?.(v);
      },
      onPanResponderMove: (_, g) => {
        const v = valueAt(grabX.current + g.dx);
        if (v !== live.current.value) live.current.onChange?.(v);
      },
    }),
  ).current;

  return (
    <View style={ui.sliderWrap} testID={testID}>
      {label ? (
        <View style={ui.sliderHead}>
          <Text style={ui.sliderLabel}>{label}</Text>
          <Text style={ui.sliderValue}>{format ? format(value) : String(value)}</Text>
        </View>
      ) : null}
      <View style={ui.sliderTouch} onLayout={(e) => setW(e.nativeEvent.layout.width)} {...pan.panHandlers}>
        <View pointerEvents="none" style={[ui.sliderTrack, { left: PAD, right: PAD }]} />
        <View pointerEvents="none" style={[ui.sliderFill, { left: PAD, width: frac * track }]} />
        <View pointerEvents="none" style={[ui.sliderKnob, { left: PAD + frac * track - KNOB / 2 }]} />
      </View>
    </View>
  );
}

/** Palette swatches in a horizontal row + a hex field. */
export function ColorPicker({ label, value, onChange, palette = PALETTE, testID }) {
  const [hex, setHex] = useState(value || "");
  useEffect(() => setHex(value || ""), [value]);
  const current = normHex(value);
  return (
    <View style={ui.block} testID={testID}>
      {label ? <Text style={ui.label}>{label}</Text> : null}
      <View style={ui.colorRow}>
        <View style={[ui.currentSwatch, { backgroundColor: current || "#000" }]} />
        <TextInput
          style={ui.hexInput}
          value={hex}
          onChangeText={(t) => {
            setHex(t);
            const n = normHex(t);
            if (n && /^#?[0-9a-f]{6}$/i.test(t.trim())) onChange?.(n);
          }}
          onBlur={() => {
            const n = normHex(hex);
            if (n) onChange?.(n);
            else setHex(value || "");
          }}
          autoCapitalize="characters"
          maxLength={7}
          placeholder="#RRGGBB"
          placeholderTextColor={theme.colors.textTertiary}
        />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.swatches}>
        {palette.map((c) => {
          const on = current === normHex(c);
          return (
            <TouchableOpacity key={c} onPress={() => onChange?.(normHex(c))} style={[ui.swatch, { backgroundColor: c }, on && ui.swatchOn]}>
              {on ? <Ionicons name="checkmark" size={14} color={readableOn(c)} /> : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Wrapping row of selectable chips. options = [{ id, label, render? }] */
export function Chips({ options, value, onChange, renderItem, columns }) {
  return (
    <View style={ui.chips}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <TouchableOpacity
            key={o.id}
            onPress={() => onChange?.(o.id)}
            style={[ui.chip, renderItem && ui.tileChip, columns && { width: `${100 / columns - 2.5}%` }, on && ui.chipOn]}
          >
            {renderItem ? renderItem(o, on) : null}
            <Text style={[ui.chipText, on && ui.chipTextOn]} numberOfLines={1}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Category tabs under the preview. tabs = [{ id, label, icon }] */
export function Tabs({ tabs, active, onChange }) {
  return (
    <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.tabs} style={ui.tabsBar}>
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <TouchableOpacity key={t.id} onPress={() => onChange(t.id)} style={[ui.tab, on && ui.tabOn]} testID={`tab-${t.id}`}>
            {t.icon ? <Ionicons name={t.icon} size={14} color={on ? theme.colors.accent : theme.colors.textSecondary} /> : null}
            <Text style={[ui.tabText, on && ui.tabTextOn]}>{t.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export function Label({ children, right }) {
  return (
    <View style={ui.labelRow}>
      <Text style={ui.label}>{children}</Text>
      {right}
    </View>
  );
}

/** Small icon button (nudges, add/remove). */
export function IconBtn({ icon, onPress, label, disabled, tone }) {
  const color = disabled ? theme.colors.textTertiary : tone === "danger" ? theme.colors.rose : theme.colors.textPrimary;
  return (
    <TouchableOpacity disabled={disabled} onPress={onPress} style={[ui.iconBtn, disabled && { opacity: 0.45 }]}>
      <Ionicons name={icon} size={16} color={color} />
      {label ? <Text style={[ui.iconBtnText, { color }]}>{label}</Text> : null}
    </TouchableOpacity>
  );
}

export function Toggle({ label, value, onChange }) {
  return (
    <TouchableOpacity onPress={() => onChange(!value)} style={ui.toggleRow}>
      <Text style={ui.toggleLabel}>{label}</Text>
      <View style={[ui.toggle, value && ui.toggleOn]}>
        <View style={[ui.toggleKnob, value && { alignSelf: "flex-end" }]} />
      </View>
    </TouchableOpacity>
  );
}

export const ui = trackStyles({
  block: { marginBottom: 14 },
  labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6, marginBottom: 8 },
  label: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 },
  sliderWrap: { marginBottom: 10 },
  sliderHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sliderLabel: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  sliderValue: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  sliderTouch: { height: 36, justifyContent: "center" },
  sliderTrack: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary },
  sliderFill: { position: "absolute", height: 4, borderRadius: 2, backgroundColor: theme.colors.accent },
  sliderKnob: {
    position: "absolute",
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: "#FFFFFF",
    borderWidth: 3,
    borderColor: theme.colors.accent,
  },
  colorRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  currentSwatch: { width: 30, height: 30, borderRadius: 8, borderWidth: 2, borderColor: "rgba(255,255,255,0.35)" },
  hexInput: {
    flex: 1,
    maxWidth: 130,
    backgroundColor: theme.colors.surface,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  swatches: { gap: 8, paddingRight: 8 },
  swatch: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  swatchOn: { borderWidth: 3, borderColor: theme.colors.accent },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    alignItems: "center",
  },
  tileChip: { borderRadius: 12, paddingHorizontal: 6, paddingVertical: 8, minWidth: 70 },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  tabsBar: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder, backgroundColor: theme.colors.secondary },
  tabs: { paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  tab: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  tabOn: { backgroundColor: theme.colors.accentSoft },
  tabText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  tabTextOn: { color: theme.colors.accent },
  iconBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  iconBtnText: { fontSize: 11, fontWeight: "700" },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, marginBottom: 6 },
  toggleLabel: { fontSize: 13, fontWeight: "700", color: theme.colors.textSecondary },
  toggle: { width: 42, height: 24, borderRadius: 12, padding: 3, backgroundColor: theme.colors.surfaceTertiary },
  toggleOn: { backgroundColor: theme.colors.accent },
  toggleKnob: { width: 18, height: 18, borderRadius: 9, backgroundColor: "#FFFFFF" },
});
