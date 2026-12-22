/**
 * KitEditor — home / away / keeper kit designer (team creation + Club Look).
 *
 * Same layout as the badge designer: kit preview pinned on top (tap a
 * thumbnail to switch kit), category tabs under it, options below. Shows a
 * warning when the keeper kit is too close to an outfield kit — callers use
 * keeperClash(kits) to block moving on.
 *
 *   <KitEditor kits={kits} onChange={setKits} crest={crest} footer={…} />
 */
import React, { useMemo, useState } from "react";
import { useScreenSize } from "../../utils/useScreenSize";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import KitView from "./KitView";
import { ColorPicker, Chips, Tabs, Label, IconBtn, Toggle } from "../crest/EditorUI";
import { PATTERNS, crestColours, readableOn } from "../../utils/crest";
import {
  normalizeKits, keeperClash, kitsClash, COLLAR_STYLES, SOCK_STYLES, NUMBER_FONTS, pickKeeperColor, keeperKitFor, kitsFromCrest,
} from "../../utils/kits";

const TABS = [
  { id: "style", label: "Shirt", icon: "shirt-outline" },
  { id: "sleeves", label: "Sleeves", icon: "resize-outline" },
  { id: "collar", label: "Collar", icon: "ellipse-outline" },
  { id: "shorts", label: "Shorts", icon: "remove-outline" },
  { id: "socks", label: "Socks", icon: "footsteps-outline" },
  { id: "number", label: "Number", icon: "keypad-outline" },
];
const SLOTS = [
  { id: "home", label: "Home", number: 10 },
  { id: "away", label: "Away", number: 7 },
  { id: "keeper", label: "Keeper", number: 1 },
];

export default function KitEditor({ kits, onChange, crest, matchKits = null, clubName = "", footer, topExtra }) {
  const { width, height } = useScreenSize();
  const all = useMemo(() => normalizeKits(kits), [kits]);
  const [slot, setSlot] = useState("home");
  const [tab, setTab] = useState("style");
  const kit = all[slot];
  const clash = keeperClash(all);
  const outfieldClash = kitsClash(all.home, all.away);
  const big = Math.round(Math.min(118, Math.max(84, height * 0.13), width * 0.3));

  const setKit = (patch) => onChange?.(normalizeKits({ ...all, [slot]: { ...kit, ...patch } }));
  const setPart = (part, patch) => setKit({ [part]: { ...kit[part], ...patch } });
  const others = SLOTS.filter((s) => s.id !== slot);

  return (
    <View style={styles.root}>
      <View style={styles.previewWrap}>
        {topExtra}
        <View style={styles.previewRow}>
          <SmallKit s={others[0]} kit={all[others[0].id]} onPress={() => setSlot(others[0].id)} />
          <View style={styles.bigStage}>
            <KitView kit={kit} size={big} number={SLOTS.find((s) => s.id === slot).number} />
          </View>
          <SmallKit s={others[1]} kit={all[others[1].id]} onPress={() => setSlot(others[1].id)} />
        </View>
        <View style={styles.segment}>
          {SLOTS.map((s) => {
            const on = s.id === slot;
            const bad = s.id === "keeper" && clash.clash;
            return (
              <TouchableOpacity key={s.id} onPress={() => setSlot(s.id)} style={[styles.segBtn, on && styles.segOn]} testID={`kit-slot-${s.id}`}>
                {bad ? <Ionicons name="alert-circle" size={13} color={theme.colors.rose} /> : null}
                <Text style={[styles.segText, on && styles.segTextOn]}>{s.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {clash.clash ? (
          <View style={styles.warn} testID="keeper-clash">
            <Ionicons name="alert-circle" size={14} color={theme.colors.rose} />
            <Text style={styles.warnText}>Keeper kit is too close to the {clash.with} kit — pick a colour that stands out.</Text>
          </View>
        ) : outfieldClash ? (
          <View style={[styles.warn, { backgroundColor: theme.colors.amberSoft }]}>
            <Ionicons name="information-circle" size={14} color={theme.colors.amber} />
            <Text style={[styles.warnText, { color: theme.colors.amber }]}>Home and away kits look alike — the away kit is worn when colours clash.</Text>
          </View>
        ) : null}
      </View>

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {tab === "style" && (
          <View>
            {slot === "keeper" ? (
              <View style={styles.row}>
                <IconBtn
                  icon="color-wand-outline"
                  label="Auto-pick a keeper colour"
                  onPress={() => {
                    const c = pickKeeperColor([all.home, all.away], hashStr(clubName) + Date.now() % 7);
                    onChange?.(normalizeKits({ ...all, keeper: keeperKitFor(c, hashStr(clubName)) }));
                  }}
                />
              </View>
            ) : crest ? (
              <View style={styles.row}>
                <IconBtn
                  icon="color-palette-outline"
                  label="Match badge colours"
                  onPress={() => {
                    const k = kitsFromCrest(crest, clubName)[slot];
                    if (slot === "away") {
                      const { primary } = crestColours(crest);
                      onChange?.(normalizeKits({ ...all, away: { ...k, secondary: primary } }));
                    } else onChange?.(normalizeKits({ ...all, [slot]: k }));
                  }}
                />
              </View>
            ) : matchKits?.[slot] ? (
              // Clubs using their own image: reset to the kit built from the chosen club colours
              <View style={styles.row}>
                <IconBtn icon="color-palette-outline" label="Match club colours" onPress={() => onChange?.(normalizeKits({ ...all, [slot]: matchKits[slot] }))} />
              </View>
            ) : null}
            <Label>Shirt style</Label>
            <View style={styles.grid}>
              {PATTERNS.map((p) => {
                const on = p.id === kit.pattern;
                return (
                  <TouchableOpacity key={p.id} style={[styles.tile, on && styles.tileOn]} onPress={() => setKit({ pattern: p.id })}>
                    <KitView kit={{ ...kit, pattern: p.id }} size={40} part="shirt" number={null} />
                    <Text style={[styles.tileText, on && styles.tileTextOn]} numberOfLines={1}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <ColorPicker label="Main colour" value={kit.primary} onChange={(c) => setKit({ primary: c, sleeves: { ...kit.sleeves, color: kit.sleeves.color === kit.primary ? c : kit.sleeves.color }, number: { ...kit.number, color: kit.number.color === readableOn(kit.primary) ? readableOn(c) : kit.number.color } })} />
            <ColorPicker label="Second colour (pattern & trim)" value={kit.secondary} onChange={(c) => setKit({ secondary: c })} />
            <View style={styles.row}>
              <IconBtn icon="swap-horizontal" label="Swap colours" onPress={() => setKit({ primary: kit.secondary, secondary: kit.primary })} />
            </View>
          </View>
        )}

        {tab === "sleeves" && (
          <View>
            <Label>Length</Label>
            <Chips options={[{ id: "short", label: "Short" }, { id: "long", label: "Long" }]} value={kit.sleeves.length} onChange={(v) => setPart("sleeves", { length: v })} />
            <ColorPicker label="Sleeve colour" value={kit.sleeves.color} onChange={(c) => setPart("sleeves", { color: c })} />
            <View style={styles.row}>
              <IconBtn icon="shirt-outline" label="Same as shirt" onPress={() => setPart("sleeves", { color: kit.primary })} />
              <IconBtn icon="contrast-outline" label="Contrast" onPress={() => setPart("sleeves", { color: kit.secondary })} />
            </View>
            <Toggle label="Cuffs" value={!!kit.sleeves.cuff} onChange={(v) => setPart("sleeves", { cuff: v ? kit.secondary : null })} />
            {kit.sleeves.cuff ? <ColorPicker label="Cuff colour" value={kit.sleeves.cuff} onChange={(c) => setPart("sleeves", { cuff: c })} /> : null}
          </View>
        )}

        {tab === "collar" && (
          <View>
            <Label>Collar</Label>
            <Chips options={COLLAR_STYLES} value={kit.collar.style} onChange={(v) => setPart("collar", { style: v })} />
            {kit.collar.style !== "none" ? <ColorPicker label="Collar colour" value={kit.collar.color} onChange={(c) => setPart("collar", { color: c })} /> : null}
          </View>
        )}

        {tab === "shorts" && (
          <View>
            <ColorPicker label="Shorts colour" value={kit.shorts.color} onChange={(c) => setPart("shorts", { color: c })} />
            <ColorPicker label="Shorts trim" value={kit.shorts.trim} onChange={(c) => setPart("shorts", { trim: c })} />
            <View style={styles.row}>
              <IconBtn icon="shirt-outline" label="Match shirt" onPress={() => setPart("shorts", { color: kit.primary, trim: kit.secondary })} />
              <IconBtn icon="contrast-outline" label="Contrast" onPress={() => setPart("shorts", { color: kit.secondary, trim: kit.primary })} />
            </View>
          </View>
        )}

        {tab === "socks" && (
          <View>
            <Label>Style</Label>
            <Chips options={SOCK_STYLES} value={kit.socks.style} onChange={(v) => setPart("socks", { style: v })} />
            <ColorPicker label="Sock colour" value={kit.socks.color} onChange={(c) => setPart("socks", { color: c })} />
            {kit.socks.style !== "plain" ? <ColorPicker label="Band / hoop colour" value={kit.socks.trim} onChange={(c) => setPart("socks", { trim: c })} /> : null}
          </View>
        )}

        {tab === "number" && (
          <View>
            <Label>Number font</Label>
            <Chips options={NUMBER_FONTS} value={kit.number.font} onChange={(v) => setPart("number", { font: v })} />
            <ColorPicker label="Number colour" value={kit.number.color} onChange={(c) => setPart("number", { color: c })} />
            <View style={styles.row}>
              <IconBtn icon="eye-outline" label="Most readable" onPress={() => setPart("number", { color: readableOn(kit.primary) })} />
            </View>
            <Toggle label="Outline" value={!!kit.number.outline} onChange={(v) => setPart("number", { outline: v ? kit.secondary : null })} />
            {kit.number.outline ? <ColorPicker label="Outline colour" value={kit.number.outline} onChange={(c) => setPart("number", { outline: c })} /> : null}
          </View>
        )}
      </ScrollView>
      {footer}
    </View>
  );
}

function SmallKit({ s, kit, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.small}>
      <KitView kit={kit} size={46} number={s.number} />
      <Text style={styles.smallText}>{s.label}</Text>
    </TouchableOpacity>
  );
}

function hashStr(s) {
  let h = 0;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const styles = trackStyles({
  root: { flex: 1 },
  previewWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 8, backgroundColor: theme.colors.secondary },
  previewRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  bigStage: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  small: { alignItems: "center", opacity: 0.85 },
  smallText: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2 },
  segment: { flexDirection: "row", marginTop: 8, backgroundColor: theme.colors.surface, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: theme.colors.cardBorder },
  segBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 9 },
  segOn: { backgroundColor: theme.colors.accentSoft },
  segText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  segTextOn: { color: theme.colors.accent },
  warn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    marginHorizontal: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: theme.colors.roseSoft,
  },
  warnText: { flex: 1, fontSize: 11, fontWeight: "700", color: theme.colors.rose },
  body: { padding: 16, paddingBottom: 40 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  tile: {
    width: "22.8%",
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  tileOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  tileText: { fontSize: 10, fontWeight: "700", color: theme.colors.textSecondary, marginTop: 4 },
  tileTextOn: { color: theme.colors.accent },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 },
});
