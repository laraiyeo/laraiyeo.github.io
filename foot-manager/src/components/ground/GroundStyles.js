/**
 * GroundStyles — dress the whole ground at once: pick a look and see all four
 * stands in it, with or without its sizes. Also shows "this roof all round"
 * from the stand editor (`custom`). One builder does the lot, a job a stand.
 */
import React, { useMemo, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../../styles/theme";
import { MODAL_ORIENTATIONS } from "../../utils/orientation";
import { useScreenSize } from "../../utils/useScreenSize";
import { formatMoney } from "../../utils/clubSystems";
import { GROUND_STYLES, STAND_DEFS, STAND_KEYS, groundStyleDrafts, quoteStands, recomputeStadium } from "../../utils/groundBuilder";
import { jobOn } from "../../utils/construction";
import GroundMap from "./GroundMap";
import QuotePicker from "./QuotePicker";

const n = (v) => Math.round(v).toLocaleString();

export default function GroundStyles({ visible, state, sandbox, custom, teamColors, clubName, crest, boardColors, onClose, onBuild }) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH, compact, side, edge } = useScreenSize();
  const [pick, setPick] = useState(custom ? "custom" : null);
  const [sizes, setSizes] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [night, setNight] = useState(false);
  const busy = (k) => jobOn(state, { standKey: k });
  const looks = useMemo(
    () => [
      ...(custom ? [{ ...custom, id: "custom" }] : []),
      ...GROUND_STYLES.map((g) => ({ id: g.id, name: g.name, desc: g.desc, corners: g.corners, drafts: groundStyleDrafts(state.stadium, g.id, sizes) })),
    ].map((l) => ({ ...l, q: quoteStands(state.stadium, l.drafts, busy) })),
    [state.stadium, state.contracts, sizes, custom],
  );
  const on = looks.find((l) => l.id === pick) || null;
  const shown = useMemo(
    () => (on ? recomputeStadium({ ...state.stadium, stands: { ...state.stadium.stands, ...Object.fromEntries(on.q.go.map((s) => [s.key, { ...s.draft, works: null }])) } }) : state.stadium),
    [state.stadium, on],
  );
  const held = STAND_KEYS.filter(busy);
  const problems = on ? [...new Set(on.q.list.filter((s) => s.errors.length).map((s) => `${STAND_DEFS[s.key].name}: ${s.errors[0]}`))] : [];
  const choose = (id) => {
    setPick(id);
    setQuoting(false);
  };
  const build = (builder) => {
    onBuild(Object.fromEntries(on.q.go.map((s) => [s.key, s.draft])), builder);
    setQuoting(false);
  };
  const quotes = on && quoting ? <QuotePicker state={state} job={{ cost: on.q.cost, weeks: on.q.weeks }} sandbox={sandbox} onCancel={() => setQuoting(false)} onStart={build} /> : null;

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={[styles.container, { paddingTop: insets.top, paddingLeft: side.left + edge.left, paddingRight: side.right + edge.right }]} testID="ground-styles">
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconBtn} onPress={onClose} testID="ground-styles-close">
            <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{sandbox ? "SANDBOX · " : ""}ALL FOUR STANDS</Text>
            <Text style={styles.title} numberOfLines={1}>{on ? on.name : "Style the whole ground"}</Text>
          </View>
        </View>
        <View style={compact ? styles.row : styles.col}>
          <View style={compact ? styles.previewSide : { paddingHorizontal: 12 }}>
            <GroundMap stadium={shown} onlyStadium height={compact ? Math.max(120, winH - (insets.top || 0) - 80) : Math.min(300, Math.round(winW * 0.6))} teamColors={teamColors} teamColor={teamColors?.[0]} boardColors={boardColors} crest={crest} clubName={clubName} night={night} initialZoom={1.6} pitchCondition={state.pitch?.condition} defer="frame" testID="ground-styles-preview" />
            <View style={styles.tools} pointerEvents="box-none">
              <TouchableOpacity style={[styles.tool, night && { backgroundColor: theme.colors.accent }]} onPress={() => setNight((x) => !x)} testID="ground-styles-night" accessibilityLabel="See it at night">
                <Ionicons asWritten name={night ? "moon" : "sunny"} size={15} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ padding: 12 }}>
            {compact ? quotes : null}
            <View style={styles.seg}>
              {[[false, "Keep my sizes", "keep"], [true, "Sizes and all", "all"]].map(([v, label, id]) => (
                <TouchableOpacity key={id} style={[styles.segBtn, sizes === v && styles.segOn]} onPress={() => { setSizes(v); setQuoting(false); }} testID={`ground-styles-${id}`}>
                  <Text style={[styles.segText, sizes === v && styles.segTextOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.hint}>{sizes ? "Every stand is rebuilt in this style: its type, tiers and rows too." : "Your tiers, rows and seats stay; roofs, walls and entrances change."}</Text>
            {looks.map((l) => (
              <TouchableOpacity key={l.id} style={[styles.card, pick === l.id && styles.cardOn]} onPress={() => choose(l.id)} testID={`ground-style-${l.id}`}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{l.name}</Text>
                  <Text style={styles.cardDesc}>{l.desc}</Text>
                  <Text style={styles.cardMeta}>{l.q.go.length ? `${l.q.go.length} stand${l.q.go.length > 1 ? "s" : ""} · ${l.q.weeks} wks${l.q.placesAfter !== l.q.placesBefore ? ` · ${l.q.placesAfter > l.q.placesBefore ? "+" : ""}${n(l.q.placesAfter - l.q.placesBefore)} places` : ""}${l.corners ? " · suits filled corners" : ""}` : "Nothing to change"}</Text>
                </View>
                <Text style={styles.cardCost}>{l.q.go.length ? formatMoney(l.q.cost) : "—"}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {quoting && !compact ? quotes : (
            <>
              {held.length ? <Text style={styles.warn}>{held.map((k) => STAND_DEFS[k].name).join(" and ")}: builders are already in, so {held.length > 1 ? "they stay as they are" : "it stays as it is"}.</Text> : null}
              {problems.map((p) => <Text key={p} style={styles.warn}>{p}</Text>)}
              {on?.q.closed > 0 ? <Text style={styles.hint}>{on.q.closed >= 0.9 ? "The ground is shut" : `About ${Math.round(on.q.closed * 100)}% of the places close`} while the builders are in.</Text> : null}
              {quoting ? null : (
                <TouchableOpacity style={[styles.go, !on?.q.go.length && { opacity: 0.4 }]} disabled={!on?.q.go.length} onPress={() => (on.q.cosmeticOnly ? build(null) : setQuoting(true))} testID="ground-styles-go">
                  <Ionicons name={sandbox ? "flash" : "document-text"} size={15} color="#FFFFFF" />
                  <Text style={styles.goText}>{!on ? "Pick a style" : !on.q.go.length ? "Nothing to change" : sandbox ? "Build (sandbox)" : `Get quotes · about ${formatMoney(on.q.cost)}`}</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  col: { flex: 1 },
  row: { flex: 1, flexDirection: "row" },
  previewSide: { width: "46%", paddingLeft: 12, paddingTop: 4 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  kicker: { fontSize: 9, fontWeight: "900", letterSpacing: 1.2, color: theme.colors.textTertiary },
  title: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  tools: { position: "absolute", left: 20, top: 8, flexDirection: "row", gap: 6 },
  tool: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(17,17,17,0.72)" },
  seg: { flexDirection: "row", padding: 3, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  segBtn: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 999 },
  segOn: { backgroundColor: theme.colors.accentSoft },
  segText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  segTextOn: { color: theme.colors.accent },
  hint: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 6, marginBottom: 8, lineHeight: 15 },
  card: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, marginBottom: 6 },
  cardOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  cardTitle: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  cardDesc: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  cardMeta: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 3 },
  cardCost: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder, backgroundColor: theme.colors.secondary, paddingHorizontal: 12, paddingTop: 10, gap: 4 },
  warn: { fontSize: 11, fontWeight: "700", color: theme.colors.warning },
  go: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 999, backgroundColor: theme.colors.accent },
  goText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
});
