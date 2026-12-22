/**
 * QuotePicker — three builders quote for the same job (Local Hero's
 * "Get quotes"): price × speed × reliability, the payment schedule, and
 * whether the job finishes before the ground inspection.
 */
import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import { formatMoney } from "../../utils/clubSystems";
import { quotesFor } from "../../utils/construction";
import { inspectionWeek } from "../../utils/grading";

export default function QuotePicker({ state, job, onStart, onCancel, sandbox = false, startLabel = "Start building" }) {
  const insp = inspectionWeek(state);
  const quotes = quotesFor(state, job, insp);
  const [pick, setPick] = useState(quotes[1]?.builder || "fair");
  const q = quotes.find((x) => x.builder === pick) || quotes[0];
  const budget = state.teams.find((t) => t.id === state.playerTeam)?.budget || 0;
  const short = Math.max(0, q.deposit - budget);
  if (sandbox) {
    return (
      <View style={styles.box}>
        <Text style={styles.note}>Sandbox: builders work for free and finish instantly. Nothing here touches your career.</Text>
        <View style={styles.row}>
          {onCancel && (
            <TouchableOpacity style={styles.ghost} onPress={onCancel}>
              <Text style={styles.ghostText}>Back</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.go} onPress={() => onStart(null)} testID="quote-start">
            <Ionicons name="flash" size={14} color="#FFFFFF" />
            <Text style={styles.goText}>Build it now</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.box} testID="quote-picker">
      <Text style={styles.kicker}>QUOTES · SAME DESIGN, THREE FIRMS</Text>
      {quotes.map((x) => {
        const on = x.builder === pick;
        return (
          <TouchableOpacity key={x.builder} style={[styles.quote, on && styles.quoteOn]} onPress={() => setPick(x.builder)} activeOpacity={0.85} testID={`quote-${x.builder}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.firm}>{x.name}</Text>
              <Text style={styles.blurb}>"{x.blurb}" · {Math.round(x.reliability * 100)}% reliable</Text>
              <Text style={[styles.when, x.beforeInspection === false && { color: theme.colors.warning }]}>
                {x.weeks} wk{x.weeks > 1 ? "s" : ""} · done ~week {x.finishWeek}
                {x.beforeInspection != null ? (x.beforeInspection ? ` · before the inspection (wk ${insp})` : ` · after the inspection (wk ${insp})`) : ""}
              </Text>
            </View>
            <Text style={styles.price}>{formatMoney(x.price)}</Text>
          </TouchableOpacity>
        );
      })}
      <View style={styles.payRow}>
        {q.payments.map((p) => (
          <View key={p.label} style={styles.pay}>
            <Text style={styles.payLabel}>{p.label}</Text>
            <Text style={styles.payAmt}>{formatMoney(p.amount)}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.note}>
        You pay the deposit now; the rest is taken automatically at each stage. If the bank can't cover a stage, work stops — and after a few weeks the crew goes to another job.
      </Text>
      {short > 0 && <Text style={styles.err}>Not enough for the {formatMoney(q.deposit)} deposit: {formatMoney(short)} short</Text>}
      <View style={styles.row}>
        {onCancel && (
          <TouchableOpacity style={styles.ghost} onPress={onCancel}>
            <Text style={styles.ghostText}>Back</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={[styles.go, short > 0 && styles.goOff]} disabled={short > 0} onPress={() => onStart(q.builder)} testID="quote-start">
          <Ionicons name="hammer" size={14} color="#FFFFFF" />
          <Text style={styles.goText}>{startLabel} {formatMoney(q.deposit)}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = trackStyles({
  box: { gap: 8 },
  kicker: { fontSize: 9, fontWeight: "900", letterSpacing: 1.1, color: theme.colors.textTertiary },
  quote: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  quoteOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  firm: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  blurb: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 1 },
  when: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 2 },
  price: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  payRow: { flexDirection: "row", gap: 6 },
  pay: { flex: 1, padding: 8, borderRadius: 10, backgroundColor: theme.colors.surface, alignItems: "center" },
  payLabel: { fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase" },
  payAmt: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 2 },
  note: { fontSize: 10, color: theme.colors.textTertiary, lineHeight: 14 },
  err: { fontSize: 11, fontWeight: "800", color: theme.colors.error },
  row: { flexDirection: "row", gap: 8 },
  go: { flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 11, borderRadius: 999, backgroundColor: theme.colors.accent },
  goOff: { opacity: 0.4 },
  goText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  ghost: { paddingVertical: 11, paddingHorizontal: 18, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  ghostText: { fontSize: 13, fontWeight: "800", color: theme.colors.textSecondary },
});
