/**
 * LookPicker — every choice there is about what a player looks like, in groups
 * a thumb can get round: his face, hair, eyes, nose and mouth, beard, marks,
 * what he wears, his body and his kit. He stands beside it as he'd be drawn.
 */
import React, { memo, useMemo, useRef, useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme, trackStyles } from "../../styles/theme";
import GeneratedFace from "../GeneratedFace";
import LookFigure from "./LookFigure";
import {
  ALL_BROWS, ALL_EYES, ALL_NOSES, BANDS, BOOT_COLORS, CUTS, EARRINGS, FACIAL, GLASSES, GLOVES, HAIRS, HEIGHT, INKS, IRISES, lookNow, lookSeed, MOLES, MOODS, NECK_INKS, randomLook, SCARS, SHAPES, SHIRT_COLORS, SKINS, SLEEVES, SOCKS, TAPES,
} from "./traits";
import { CROWNS } from "./crown";

const BALD = CUTS.findIndex((c) => c.id === "bald");
const word = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/([A-Z])/g, " $1").toLowerCase();
const first = (list) => list.map(([n]) => n);
const FACIAL_NAMES = { full: "Full beard", long: "Long beard", vandyke: "Van Dyke", boxed: "Boxed beard", shadow: "Unshaven", heavyStubble: "Heavy stubble", mutton: "Mutton chops", pencil: "Pencil line", soulpatch: "Soul patch", braided: "Braided beard" };
// Light to dark (the numbers in a look are the order they were added in)
const SKIN_ORDER = [6, 0, 1, 2, 7, 3, 8, 4, 5, 9];
const HAIR_ORDER = [7, 0, 5, 1, 2, 3, 10, 4, 11, 8, 6, 9, 12, 13, 14, 15, 16, 17, 18];
// The part of a face a row of pictures shows
const EYES_VIEW = "29 25 42 42", CROWN_VIEW = "17 1 66 66", MOUTH_VIEW = "31 37 38 38", NECK_VIEW = "28 42 44 44";
const SIZES = ["Smallest", "Smaller", "Medium", "Bigger", "Biggest"];

/**
 * The rows. kind: faces (pictures of him with each) · colors · size (five
 * steps) · chips (words) · tall. `like`: what a colour follows until one is
 * chosen for it. `bare`: drawn without his hair, which would hide it.
 */
const GROUPS = [
  { id: "face", label: "Face", icon: "happy", rows: [
    { id: "skin", label: "Skin", kind: "colors", colors: SKINS, order: SKIN_ORDER },
    { id: "shape", label: "Shape", kind: "faces", items: SHAPES.map(word) },
    { id: "crown", label: "Top of head", kind: "faces", items: CROWNS, view: CROWN_VIEW, bare: true }, { id: "crownHigh", label: "Head height", kind: "size", items: ["Lowest", "Lower", "Medium", "Higher", "Highest"] },
    { id: "expression", label: "Expression", kind: "faces", items: MOODS.map(word) },
    { id: "jaw", label: "Jaw", kind: "size" }, { id: "cheek", label: "Cheekbones", kind: "size" }, { id: "ears", label: "Ears", kind: "size" },
  ] },
  { id: "hair", label: "Hair", icon: "cut", rows: [
    { id: "hair", label: "Colour", kind: "colors", colors: HAIRS, order: HAIR_ORDER },
    { id: "cut", label: "Style", kind: "faces", items: CUTS.map((c) => c.name) },
    { id: "grey", label: "Going grey", kind: "chips", items: ["No", "A little", "Salt and pepper", "Silver"] },
    { id: "part", label: "Falls to the", kind: "chips", items: ["Right", "Left"] },
    { id: "headband", label: "Headband", kind: "faces", items: first(BANDS) },
  ] },
  { id: "eyes", label: "Eyes", icon: "eye", rows: [
    { id: "iris", label: "Colour", kind: "colors", colors: IRISES },
    { id: "eyes", label: "Shape", kind: "faces", items: ALL_EYES.map(word), view: EYES_VIEW },
    { id: "eyeSize", label: "Size", kind: "size" }, { id: "eyeGap", label: "Apart", kind: "size" },
    { id: "brows", label: "Brows", kind: "faces", items: ALL_BROWS.map(word), view: EYES_VIEW },
    { id: "browTone", label: "Brow colour", kind: "colors", colors: HAIRS, order: HAIR_ORDER, like: "As hair" },
    { id: "browLift", label: "Brow height", kind: "size" },
    { id: "browSlit", label: "Shaved line", kind: "chips", items: ["None", "Left", "Right", "Double"] },
  ] },
  { id: "nose", label: "Nose, mouth", icon: "chatbubble-ellipses", rows: [
    { id: "nose", label: "Nose", kind: "faces", items: ALL_NOSES.map(word), view: MOUTH_VIEW },
    { id: "noseSize", label: "Nose length", kind: "size" }, { id: "mouth", label: "Mouth width", kind: "size" }, { id: "lips", label: "Lips", kind: "size" },
  ] },
  { id: "beard", label: "Beard", icon: "man", rows: [
    { id: "beardStyle", label: "Style", kind: "faces", items: FACIAL.map((b) => (b ? FACIAL_NAMES[b] || word(b) : "None")) },
    { id: "beardTone", label: "Colour", kind: "colors", colors: HAIRS, order: HAIR_ORDER, like: "As hair" },
  ] },
  { id: "marks", label: "Age, marks", icon: "finger-print", rows: [
    { id: "age", label: "Wrinkles", kind: "faces", items: ["Smooth", "Early lines", "Lined", "Weathered", "Veteran"] },
    { id: "freckles", label: "Freckles", kind: "chips", items: ["None", "Some", "Many"] },
    { id: "scar", label: "Scar", kind: "chips", items: SCARS.map((x) => (x ? word(x) : "None")) },
    { id: "mole", label: "Mole", kind: "chips", items: MOLES.map((x) => (x ? { right: "Left cheek", left: "Right cheek", lip: "By the lip", chin: "Chin", two: "Two" }[x] : "None")) },
    { id: "neckInk", label: "Neck tattoo", kind: "faces", items: NECK_INKS, view: NECK_VIEW },
    { id: "ink", label: "Tattoos", kind: "chips", items: INKS },
  ] },
  { id: "extras", label: "Extras", icon: "sparkles", rows: [
    { id: "earring", label: "Earring", kind: "faces", view: "23 28 54 54", items: first(EARRINGS) },
    { id: "earSide", label: "Worn on", kind: "chips", items: ["Right ear", "Left ear", "Both"] },
    { id: "glasses", label: "Sports glasses", kind: "faces", items: first(GLASSES) },
    { id: "strip", label: "Nose strip", kind: "chips", items: ["Off", "On"] },
    { id: "shirt", label: "Portrait shirt", kind: "colors", colors: SHIRT_COLORS },
  ] },
  { id: "body", label: "Body", icon: "body", rows: [
    { id: "height", label: "Height", kind: "tall" },
    { id: "build", label: "Build", kind: "chips", items: ["Slight", "Slim", "Athletic", "Strong", "Broad"] },
  ] },
  { id: "kit", label: "Kit", icon: "shirt", rows: [
    { id: "boots", label: "Boots", kind: "colors", colors: BOOT_COLORS, like: "His pair" },
    { id: "sleeves", label: "Sleeves", kind: "chips", items: SLEEVES },
    { id: "socks", label: "Socks", kind: "chips", items: SOCKS },
    { id: "gloves", label: "Gloves", kind: "chips", items: first(GLOVES) },
    { id: "tape", label: "Wrist tape", kind: "chips", items: first(TAPES) },
  ] },
];
const feet = (cm) => {
  const i = Math.round(cm / 2.54);
  return `${Math.floor(i / 12)}'${i % 12}"`;
};

const Face = memo(function Face({ seed, label, on, onPress, testID, view }) {
  return (
    <TouchableOpacity testID={testID} accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={[styles.option, on && styles.optionOn]}>
      <View style={view ? styles.close : null}><GeneratedFace seed={seed} size={54} view={view} /></View>
      <Text style={[styles.optionText, on && { color: theme.colors.accent }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
});
const Label = ({ text, note }) => (
  <Text style={styles.label}>{text}{note ? <Text style={styles.note}>  {note}</Text> : null}</Text>
);

/**
 * `look` is lookDetail()'s shape with whatever has been chosen beyond it,
 * `salt` the start of the seed being made, `keeper` draws him in gloves,
 * `kit` { shirt, trim, shorts, socks } and `bootColor` what he plays in.
 */
export default function LookPicker({ look, onChange, salt = "cp", prefix = "look", keeper = false, kit, bootColor }) {
  const [group, setGroup] = useState("face"), cur = GROUPS.find((g) => g.id === group), [was, setWas] = useState([]);
  const now = useMemo(() => lookNow(look, salt), [look, salt]), seed = lookSeed(look, salt);
  const send = (next) => {
    setWas((l) => [...l, look].slice(-20));
    onChange(next);
  };
  const having = (patch) => {
    const next = { ...look, ...patch, v: 2 };
    if (patch.cut != null) next.hairStyle = CUTS[patch.cut].style;
    if (patch.beardStyle != null) next.beard = !!FACIAL[patch.beardStyle] && FACIAL[patch.beardStyle] !== "shadow";
    return next;
  };
  const set = (id, i) => now[id] !== i && send(having({ [id]: i }));
  const back = () => {
    onChange(was[was.length - 1]);
    setWas(was.slice(0, -1));
  };
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.stage} testID={`${prefix}-preview`}>
        <LookFigure seed={seed} height={176} kit={kit} keeper={keeper} bootColor={bootColor} />
        <GeneratedFace seed={seed} size={112} />
        <View style={styles.tools}>
          <Tool testID={`${prefix}-random`} icon="shuffle" label="Random" main onPress={() => send(randomLook())} />
          <Tool testID={`${prefix}-undo`} icon="arrow-undo" label="Undo" off={!was.length} onPress={back} />
        </View>
      </View>
      <View style={styles.groups}>
        {GROUPS.map((g) => (
          <TouchableOpacity key={g.id} testID={`${prefix}-tab-${g.id}`} accessibilityState={{ selected: group === g.id }} onPress={() => setGroup(g.id)} style={[styles.tab, group === g.id && styles.tabOn]}>
            <Ionicons name={g.icon} size={13} color={group === g.id ? theme.colors.accent : theme.colors.textTertiary} />
            <Text style={[styles.tabText, group === g.id && { color: theme.colors.accent }]} numberOfLines={1}>{g.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {cur.rows.map((row) => <Row key={row.id} row={row} now={now} having={having} set={set} salt={salt} prefix={prefix} />)}
    </View>
  );
}

const Tool = ({ icon, label, main, off, onPress, testID }) => (
  <TouchableOpacity testID={testID} disabled={off} onPress={onPress} accessibilityRole="button" style={[styles.tool, main && { backgroundColor: theme.colors.accent }, off && { opacity: 0.4 }]}>
    <Ionicons name={icon} size={14} color={main ? "#FFFFFF" : theme.colors.textPrimary} />
    <Text style={[styles.toolText, main && { color: "#FFFFFF" }]}>{label}</Text>
  </TouchableOpacity>
);

function Row({ row, now, having, set, salt, prefix }) {
  const v = now[row.id], id = (i) => `${prefix}-${row.id}-${i}`, scroll = useRef(null);
  if (row.kind === "faces")
    return (
      <View>
        <Label text={row.label} note={row.items[v]} />
        <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.scrollRow} contentOffset={{ x: Math.max(0, v * 80 - 130), y: 0 }}>
          {row.items.map((label, i) => <Face key={label} testID={id(i)} label={label} view={row.view} seed={lookSeed(having(row.bare ? { [row.id]: i, cut: BALD, headband: 0 } : { [row.id]: i }), salt)} on={v === i} onPress={() => set(row.id, i)} />)}
        </ScrollView>
      </View>
    );
  if (row.kind === "colors") {
    const off = row.like ? 1 : 0, order = row.order || row.colors.map((_, i) => i);
    return (
      <View>
        <Label text={row.label} />
        <View style={styles.swatches}>
          {row.like ? <Chip testID={id(0)} label={row.like} on={!v} onPress={() => set(row.id, 0)} /> : null}
          {order.map((i) => (
            <TouchableOpacity key={i} testID={id(i + off)} accessibilityState={{ selected: v === i + off }} onPress={() => set(row.id, i + off)} style={[styles.swatch, v === i + off && styles.swatchOn]}>
              <View style={[styles.dot, { backgroundColor: row.colors[i] }]} />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }
  if (row.kind === "size") {
    const names = row.items || SIZES;
    return (
      <View style={styles.line}>
        <Text style={[styles.label, { flex: 1, marginBottom: 0 }]}>{row.label}</Text>
        <Text style={styles.note}>{names[v]}</Text>
        <View style={styles.steps}>
          {names.map((name, i) => (
            <TouchableOpacity key={name} testID={id(i)} hitSlop={{ top: 6, bottom: 6 }} accessibilityLabel={`${row.label}: ${name}`} accessibilityState={{ selected: v === i }} onPress={() => set(row.id, i)} style={styles.step}>
              <View style={[styles.stepDot, { width: 8 + i * 3, height: 8 + i * 3 }, v === i && { backgroundColor: theme.colors.accent }]} />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }
  if (row.kind === "tall") {
    const cm = v || 181, by = (d) => set(row.id, Math.max(HEIGHT[0], Math.min(HEIGHT[1], cm + d)));
    return (
      <View style={styles.line}>
        <Text style={[styles.label, { flex: 1, marginBottom: 0 }]}>{row.label}</Text>
        {[-5, -1].map((d) => <Bump key={d} testID={`${prefix}-height${d}`} label={`−${-d}`} off={cm <= HEIGHT[0]} onPress={() => by(d)} />)}
        <Text style={styles.tall} testID={`${prefix}-height`}>{cm} cm<Text style={styles.note}> {feet(cm)}</Text></Text>
        {[1, 5].map((d) => <Bump key={d} testID={`${prefix}-height+${d}`} label={`+${d}`} off={cm >= HEIGHT[1]} onPress={() => by(d)} />)}
      </View>
    );
  }
  return (
    <View>
      <Label text={row.label} />
      <View style={styles.chips}>{row.items.map((label, i) => <Chip key={label} testID={id(i)} label={label} on={v === i} onPress={() => set(row.id, i)} />)}</View>
    </View>
  );
}
const Chip = ({ label, on, onPress, testID }) => (
  <TouchableOpacity testID={testID} onPress={onPress} accessibilityState={{ selected: on }} style={[styles.chip, on && styles.tabOn]}>
    <Text style={[styles.chipText, on && { color: theme.colors.accent }]}>{label}</Text>
  </TouchableOpacity>
);
const Bump = ({ label, off, onPress, testID }) => (
  <TouchableOpacity testID={testID} disabled={off} onPress={onPress} style={[styles.bump, off && { opacity: 0.35 }]}><Text style={styles.bumpText}>{label}</Text></TouchableOpacity>
);

const styles = trackStyles({
  stage: { flexDirection: "row", alignItems: "center", justifyContent: "space-evenly", gap: 6, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 14, backgroundColor: theme.colors.surfaceSecondary },
  close: { borderRadius: 14, overflow: "hidden" },
  tools: { gap: 8 },
  tool: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.surfaceTertiary },
  toolText: { fontSize: 11.5, fontWeight: "900", color: theme.colors.textPrimary },
  groups: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tab: { flexGrow: 1, flexBasis: "30%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 6, paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  tabOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  tabText: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary },
  scroll: { flexGrow: 0, flexShrink: 0 },
  scrollRow: { gap: 6, alignItems: "center", paddingTop: 2, paddingBottom: 4, paddingRight: 4 },
  label: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textPrimary, marginBottom: 5 },
  note: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary },
  line: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 34 },
  steps: { flexDirection: "row", alignItems: "center", borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  step: { width: 34, height: 32, alignItems: "center", justifyContent: "center" },
  stepDot: { borderRadius: 11, backgroundColor: theme.colors.textMuted },
  swatches: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  swatchOn: { borderColor: theme.colors.accent },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chipText: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary },
  tall: { minWidth: 88, textAlign: "center", fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  bump: { minWidth: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  bumpText: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  option: { width: 74, alignItems: "center", paddingVertical: 6, borderRadius: 12, borderWidth: 1.5, borderColor: "transparent", backgroundColor: theme.colors.surfaceSecondary },
  optionOn: { borderColor: theme.colors.accent },
  optionText: { marginTop: 4, fontSize: 10, fontWeight: "700", color: theme.colors.textSecondary, paddingHorizontal: 3 },
});
