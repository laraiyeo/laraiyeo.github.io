import React, { memo, useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { theme, trackStyles } from "../../styles/theme";
import GeneratedFace from "../GeneratedFace";
import { BEARDS, BROWS, CUTS, EXPRESSIONS, EYES, FACE_SHAPES, HAIR, lookSeed, NOSES, SKIN } from "./traits";

const word = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const TABS = [
  { id: "cut", label: "Hair", items: CUTS.map((c) => c.name) },
  { id: "beardStyle", label: "Facial hair", items: ["None", ...BEARDS.map((b) => ({ full: "Full beard", long: "Long beard", vandyke: "Van Dyke", boxed: "Boxed beard" }[b] || word(b))), "Unshaven"] },
  { id: "expression", label: "Expression", items: EXPRESSIONS.map(word) },
  { id: "shape", label: "Face", items: FACE_SHAPES.map(word) },
  { id: "eyes", label: "Eyes", items: EYES.map(word) },
  { id: "brows", label: "Brows", items: BROWS.map(word) },
  { id: "nose", label: "Nose", items: NOSES.map(word) },
];

const Option = memo(function Option({ seed, label, on, onPress, testID }) {
  return (
    <TouchableOpacity testID={testID} accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={[styles.option, on && styles.optionOn]}>
      <GeneratedFace seed={seed} size={52} />
      <Text style={[styles.optionText, on && { color: theme.colors.accent }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
});

function Swatches({ label, colors, value, onPick, prefix }) {
  return (
    <View style={styles.swatchRow}>
      <Text style={styles.label}>{label}</Text>
      {colors.map((c, i) => (
        <TouchableOpacity key={c} testID={`${prefix}-${i}`} hitSlop={4} onPress={() => onPick(i)} style={[styles.swatch, { backgroundColor: c }, value === i && styles.swatchOn]} />
      ))}
    </View>
  );
}

/**
 * Chooses a player's look: skin and hair colour, then each feature from
 * pictures of the face with that feature. `look` is lookDetail()'s shape,
 * `salt` the start of the seed being made.
 */
export default function LookPicker({ look, onChange, salt = "cp", prefix = "look" }) {
  const [tab, setTab] = useState("cut");
  const cur = TABS.find((t) => t.id === tab);
  const set = (patch) => {
    const next = { ...look, ...patch };
    if (patch.cut != null) next.hairStyle = CUTS[patch.cut].style;
    if (patch.beardStyle != null) next.beard = patch.beardStyle > 0 && patch.beardStyle <= BEARDS.length;
    onChange(next);
  };
  const withPick = (i) => ({ ...look, [tab]: i, ...(tab === "cut" ? { hairStyle: CUTS[i].style } : {}) });
  return (
    <View style={{ gap: 8 }}>
      <Swatches label="SKIN" colors={SKIN} value={look.skin} onPick={(skin) => set({ skin })} prefix={`${prefix}-skin`} />
      <Swatches label="HAIR" colors={HAIR} value={look.hair} onPick={(hair) => set({ hair })} prefix={`${prefix}-hair`} />
      <ScrollView horizontal showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.scrollRow}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.id} testID={`${prefix}-tab-${t.id}`} onPress={() => setTab(t.id)} style={[styles.tab, tab === t.id && styles.tabOn]}>
            <Text style={[styles.tabText, tab === t.id && { color: theme.colors.accent }]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView key={tab} horizontal showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.scrollRow}>
        {cur.items.map((label, i) => (
          <Option key={label} testID={`${prefix}-${tab}-${i}`} label={label} seed={lookSeed(withPick(i), salt)} on={look[tab] === i} onPress={() => set({ [tab]: i })} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = trackStyles({
  scroll: { flexGrow: 0, flexShrink: 0 },
  scrollRow: { gap: 6, alignItems: "center", paddingTop: 2, paddingBottom: 6, paddingRight: 4 },
  swatchRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  label: { width: 42, fontSize: 10, fontWeight: "800", color: theme.colors.textTertiary },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: "transparent" },
  swatchOn: { borderColor: theme.colors.accent },
  tab: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  tabOn: { borderColor: theme.colors.accent },
  tabText: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary },
  option: { width: 74, alignItems: "center", paddingVertical: 6, borderRadius: 12, borderWidth: 1.5, borderColor: "transparent", backgroundColor: theme.colors.surfaceSecondary },
  optionOn: { borderColor: theme.colors.accent },
  optionText: { marginTop: 4, fontSize: 10, fontWeight: "700", color: theme.colors.textSecondary, paddingHorizontal: 3 },
});
