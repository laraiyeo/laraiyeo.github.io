/**
 * SlotsExplainer — the week's event slots as dots you can tap.
 *
 * The pill shows the free slots out of the week's total (2 with the first
 * Club Offices, up to 6 as they grow: events.js slotCapacity). Tapping it
 * opens a sheet that lists what is using each slot this week (an event you
 * booked, one the PA booked, an interview or a grant application), the empty
 * ones, and what the next Club Offices level adds.
 */
import React, { useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { slotCapacity, weekSlotsFree, weekSlotUse, officeLevel, nextSlotLevel, paSlots, slotsForLevel } from "../utils/events";
import { staffMember } from "../utils/staffRelativity";
import ModalSides from "./ModalSides";

const C = theme.colors;

const safe = (fn, fallback) => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export function SlotsSheet({ state, week = state?.currentWeek, visible, onClose }) {
  if (!visible) return null;
  const total = safe(() => slotCapacity(state), 2);
  const free = safe(() => weekSlotsFree(state, week), 0);
  const used = safe(() => weekSlotUse(state, week), []);
  const lv = safe(() => officeLevel(state), 1);
  const next = safe(() => nextSlotLevel(state), null);
  const pa = safe(() => staffMember(state, "pa"), null);
  const paShare = safe(() => paSlots(state), 1);
  const thisWeek = week === state.currentWeek;
  const rows = [...used, ...Array.from({ length: Math.max(0, total - used.length) }, (_, i) => ({ id: `free_${i}`, free: true }))];
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} transparent animationType="fade" visible onRequestClose={onClose}><ModalSides>
      <TouchableOpacity activeOpacity={1} style={styles.backdrop} onPress={onClose} testID="slots-sheet-backdrop">
        <TouchableOpacity activeOpacity={1} style={styles.sheet} onPress={() => {}} testID="slots-sheet">
          <View style={styles.head}>
            <Ionicons name="calendar" size={18} color={C.accent} />
            <Text style={styles.title}>{thisWeek ? "This week's slots" : `Week ${week} slots`}</Text>
            <TouchableOpacity onPress={onClose} testID="slots-sheet-close" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={20} color={C.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={styles.sub} testID="slots-sheet-summary">
            {used.length} of {total} in use · {free} free
          </Text>
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 300 }}>
            {rows.map((r, i) =>
              r.free ? (
                <View key={r.id} style={styles.row} testID="slots-row-free">
                  <View style={[styles.num, { backgroundColor: C.surfaceTertiary }]}>
                    <Text style={styles.numText}>{i + 1}</Text>
                  </View>
                  <Text style={[styles.rowName, { color: C.textTertiary }]}>Free</Text>
                </View>
              ) : (
                <View key={r.id} style={styles.row} testID={`slots-row-${r.by}`}>
                  <View style={[styles.num, { backgroundColor: theme.alpha(r.by === "pa" ? C.violet : r.kind === "Office" ? C.sky : C.gold, 0.25) }]}>
                    <Ionicons name={r.icon || "briefcase"} size={12} color={r.by === "pa" ? C.violet : r.kind === "Office" ? C.sky : C.gold} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {r.by === "pa" ? `Booked by ${r.byLabel}` : r.kind === "Office" ? "Office business you started" : "Booked by you"}
                      {r.booked != null && r.booked !== week ? ` in week ${r.booked}` : ""}
                      {r.status === "done" ? " · done" : ""}
                    </Text>
                  </View>
                </View>
              ),
            )}
          </ScrollView>
          <View style={styles.note}>
            <Text style={styles.noteText}>
              {pa
                ? `${pa.name.split(" ")[0]}, your PA, books up to ${paShare === 1 ? "one slot" : "two slots"} every week (up to 3 weeks ahead) from the events budget, so a slot in use week after week is usually theirs. You can call their events off in the Clubhouse.`
                : "Without a PA every slot is yours: events from the Clubhouse, interviews and grant applications each use one."}
            </Text>
            <Text style={[styles.noteText, { marginTop: 6 }]} testID="slots-sheet-growth">
              Club Offices level {lv}: {total} slot{total > 1 ? "s" : ""} a week.
              {next ? ` Level ${next} adds a slot (${slotsForLevel(next)} a week); fully built offices hold 6.` : " Fully built: the most a week can hold."}
            </Text>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </ModalSides></Modal>
  );
}

/** Tappable slot dots ("2 free") that open the explainer. */
export default function SlotsButton({ state, week = state?.currentWeek, testID = "slots-button", compact = false }) {
  const [open, setOpen] = useState(false);
  const total = safe(() => slotCapacity(state), 2);
  const free = safe(() => weekSlotsFree(state, week), 0);
  return (
    <>
      <TouchableOpacity testID={testID} onPress={() => setOpen(true)} style={styles.dots} activeOpacity={0.75}>
        {Array.from({ length: total }).map((_, i) => (
          <View key={i} style={[styles.dot, i < free ? { backgroundColor: C.accent } : { backgroundColor: C.surfaceTertiary, borderColor: C.borderStrong }]} />
        ))}
        <Text style={styles.dotsText}>{compact ? free : `${free} free`}</Text>
        <Ionicons name="information-circle-outline" size={12} color={C.textSecondary} style={{ marginLeft: 2 }} />
      </TouchableOpacity>
      <SlotsSheet state={state} week={week} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = trackStyles({
  dots: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 28, borderRadius: 14, backgroundColor: C.surfaceSecondary },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: "transparent" },
  dotsText: { fontSize: 10, fontWeight: "700", color: C.textSecondary, marginLeft: 3 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 20 },
  sheet: { backgroundColor: C.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.border, maxWidth: 460, width: "100%", alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: "900", color: C.textPrimary },
  sub: { fontSize: 12, color: C.textSecondary, marginTop: 4, marginBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  numText: { fontSize: 11, fontWeight: "800", color: C.textSecondary },
  rowName: { fontSize: 13, fontWeight: "700", color: C.textPrimary },
  rowSub: { fontSize: 11, color: C.textSecondary, marginTop: 1 },
  note: { marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: C.surfaceSecondary },
  noteText: { fontSize: 11, lineHeight: 16, color: C.textSecondary },
});
