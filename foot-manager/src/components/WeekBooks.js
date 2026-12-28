import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
// Follows dark / light mode (Settings → Appearance)
import { theme, trackStyles } from "../styles/theme";
import ModalSides from "./ModalSides";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { ledgerWeeks, weekBook, weeklyFlow, USUAL_WEEK_SPAN } from "../utils/finance";
import { formatMoney as money } from "../utils/clubSystems";

const signed = (v) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${money(Math.abs(v))}`;

/** One stream: this week, the usual week and the difference, with what it was made of. */
function StreamRow({ x, side }) {
  const diff = x.amount - x.usual;
  // More in is good, more out is not
  const good = side === "in" ? diff > 0 : diff < 0;
  const parts = x.parts.filter((p) => p.text && p.text !== x.label);
  return (
    <View style={s.stream} testID={`week-${side}-${x.key}`}>
      <View style={s.row}>
        <Ionicons name={x.icon} size={15} color={side === "in" ? theme.colors.win : theme.colors.loss} />
        <Text style={s.label}>{x.label}</Text>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={s.sum}>{money(x.amount)}</Text>
          <Text style={s.usual}>
            {x.usual ? `usually ${money(x.usual)}` : "not in a usual week"}
            {x.usual && Math.abs(diff) >= Math.max(1000, x.usual * 0.01) ? <Text style={{ color: good ? theme.colors.win : theme.colors.loss }}> {signed(diff)}</Text> : null}
          </Text>
        </View>
      </View>
      {parts.map((p, i) => (
        <View key={i} style={s.part}>
          <Text style={s.partText}>{p.text}</Text>
          <Text style={s.partText}>{money(p.amount)}</Text>
        </View>
      ))}
    </View>
  );
}

const Figure = ({ label, value, color, note, testID }) => (
  <View style={s.figure}>
    <Text style={s.figLabel}>{label}</Text>
    <Text style={[s.figValue, { color }]} numberOfLines={1} adjustsFontSizeToFit testID={testID}>{value}</Text>
    <Text style={s.usual} numberOfLines={1}>{note}</Text>
  </View>
);

/**
 * A week's books in full, opened from the Finances screen: every stream in and
 * out next to the usual week, the one-offs, and the other weeks a tap away.
 * `at`: null (closed), "latest", or { season, week }.
 */
export default function WeekBooks({ state, at, onClose }) {
  const insets = useSafeAreaInsets();
  const [pick, setPick] = useState(null);
  useEffect(() => setPick(null), [at]);
  const weeks = useMemo(() => (at ? ledgerWeeks(state) : []), [!!at, state.finances]); // eslint-disable-line react-hooks/exhaustive-deps
  const flow = useMemo(() => (at ? weeklyFlow(state, USUAL_WEEK_SPAN) : null), [!!at, state.finances, state.weeklyReport]); // eslint-disable-line react-hooks/exhaustive-deps
  // The latest week that has had its wages and income, not one with only a transfer in it so far
  const start = useMemo(() => {
    if (!at || !weeks.length) return 0;
    if (at !== "latest") return Math.max(0, weeks.findIndex((w) => w.season === at.season && w.week === at.week));
    const i = weeks.findIndex((w) => weekBook(state, w.season, w.week, flow).outTotal > 0);
    return Math.max(0, i);
  }, [at, weeks, flow]); // eslint-disable-line react-hooks/exhaustive-deps
  const i = Math.min(pick ?? start, Math.max(0, weeks.length - 1)), w = weeks[i];
  const book = useMemo(() => (w ? weekBook(state, w.season, w.week, flow) : null), [w, flow]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (d, name, id) => {
    const off = !weeks[i + d];
    return (
      <TouchableOpacity style={[s.step, off && { opacity: 0.3 }]} disabled={off} onPress={() => setPick(i + d)} accessibilityLabel={name} testID={id}>
        <Ionicons name={d > 0 ? "chevron-back" : "chevron-forward"} size={20} color={theme.colors.textPrimary} />
      </TouchableOpacity>
    );
  };
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!!at} transparent animationType="slide" onRequestClose={onClose}>
      <ModalSides>
        <View style={s.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View style={[s.sheet, { paddingBottom: insets.bottom + 10 }]} testID="week-books">
            <View style={s.head}>
              {step(1, "The week before", "week-prev")}
              <View style={{ flex: 1, alignItems: "center" }}>
                <Text style={s.title} testID="week-title">{w ? `Week ${w.week}` : "No money yet"}</Text>
                {w ? <Text style={s.usual}>Season {w.season}{i === 0 ? " · latest" : ""}</Text> : null}
              </View>
              {step(-1, "The week after", "week-next")}
              <TouchableOpacity style={s.step} onPress={onClose} accessibilityLabel="Close" testID="week-close">
                <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
              </TouchableOpacity>
            </View>
            {book ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
                <View style={s.figures}>
                  <Figure label="In" value={money(book.in)} color={theme.colors.win} note={`usually ${money(book.usualIn)}`} testID="week-in" />
                  <Figure label="Out" value={money(book.outTotal)} color={theme.colors.loss} note={`usually ${money(book.usualOut)}`} testID="week-out" />
                  <Figure label="Net" value={signed(book.in - book.outTotal)} color={book.in < book.outTotal ? theme.colors.loss : theme.colors.win} note={`usually ${signed(book.usualNet)}`} testID="week-net" />
                </View>
                {/* The three figures are the running money, like the usual week; sales and the like are added here */}
                {book.oneOffs.length ? (
                  <Text style={s.whole} testID="week-whole">
                    One-offs {signed(book.oneOff)} · whole week <Text style={{ color: book.net < 0 ? theme.colors.loss : theme.colors.win }}>{signed(book.net)}</Text>
                  </Text>
                ) : null}
                {[["in", "Money in", book.income], ["out", "Money out", book.out]].map(([side, title, list]) => (
                  <View key={side}>
                    <Text style={s.section}>{title}</Text>
                    {list.length ? list.map((x) => <StreamRow key={x.key} x={x} side={side} />) : <Text style={s.partText}>Nothing this week.</Text>}
                  </View>
                ))}
                {book.oneOffs.length ? (
                  <>
                    <Text style={s.section}>One-offs · {signed(book.oneOff)}</Text>
                    {book.oneOffs.map((f) => (
                      <View key={f.id} style={[s.stream, s.row, { alignItems: "flex-start" }]}>
                        <Text style={s.label}>{f.description}</Text>
                        <Text style={[s.sum, { color: f.amount > 0 ? theme.colors.win : theme.colors.loss }]}>{signed(f.amount)}</Text>
                      </View>
                    ))}
                    <Text style={[s.usual, { marginTop: 6 }]}>Transfers, building, prizes and the like. A usual week leaves these out.</Text>
                  </>
                ) : null}
              </ScrollView>
            ) : (
              <Text style={[s.partText, { textAlign: "center", paddingVertical: 24 }]}>Play a week to see where the money comes from and goes.</Text>
            )}
          </View>
        </View>
      </ModalSides>
    </Modal>
  );
}

const s = trackStyles({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { maxHeight: "88%", width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16, paddingTop: 10, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: theme.colors.surface },
  head: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  step: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  figures: { flexDirection: "row", gap: 8, marginTop: 6 },
  figure: { flex: 1, alignItems: "center", paddingVertical: 10, paddingHorizontal: 4, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  figLabel: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary },
  figValue: { fontSize: 20, fontWeight: "900" },
  whole: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center", marginTop: 10 },
  section: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 16, marginBottom: 4 },
  stream: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  sum: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  usual: { fontSize: 11, color: theme.colors.textTertiary },
  part: { flexDirection: "row", justifyContent: "space-between", gap: 12, marginLeft: 23, marginTop: 4 },
  partText: { flexShrink: 1, fontSize: 12, color: theme.colors.textSecondary },
});
