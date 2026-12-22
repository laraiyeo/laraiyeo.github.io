import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { formatMoney } from "../utils/clubSystems";
import { fundsStyle, myBalance } from "../utils/money";
import { quickSaleList, quickSaleBlock, insolvencyOutlook, QUICK_SALE_RATE } from "../utils/insolvency";
import { INSOLVENT_START_TRUST } from "../utils/jobSecurity";
import { openJobCentre } from "./jobCentre";
import ModalSides from "./ModalSides";

// Opened from the Continue button ("In the red") as well as on its own
const listeners = new Set();
export function openInsolvency() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.warn("Insolvency listener failed:", e);
    }
  });
}

/**
 * In the red at the season's end (utils/insolvency.js): every bonus and prize
 * is in and the account is still overdrawn. Sell players straight away (quick
 * sales at a hurried price) until the balance is back above zero, or move on
 * to a new club whose board start less sure of you. It opens by itself when
 * the season ends in the red and again from the Continue button; "Later" puts
 * it aside to look round the squad first, but the season can't go on until
 * it's settled.
 */
export default function InsolvencyModal() {
  const { state, dispatch } = useGame();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ins = state.insolvency;
  useEffect(() => {
    const fn = () => setOpen(true);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);
  // A new overdraft: show it once on its own
  useEffect(() => {
    if (ins?.at) setOpen(true);
    if (!ins) {
      setOpen(false);
      setLeaving(false);
    }
  }, [ins?.at, ins]);
  const list = useMemo(() => (ins ? quickSaleList(state) : []), [ins, state]);
  if (!ins || !open || !state.playerTeam || state.sacked) return null;
  const balance = myBalance(state);
  const outlook = insolvencyOutlook(state);
  const sell = (id) => dispatch({ type: "QUICK_SELL", payload: { playerId: id } });
  const leave = () => {
    dispatch({ type: "LEAVE_INSOLVENT" });
    setOpen(false);
    setTimeout(() => openJobCentre(), 50);
  };

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={() => setOpen(false)}><ModalSides>
      <View style={styles.backdrop}>
        <View style={styles.card} testID="insolvency-modal">
          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={{ paddingBottom: 14 }}>
            <View style={styles.head}>
              <View style={styles.icon}>
                <Ionicons name="alert-circle" size={24} color="#F0526B" />
              </View>
              <Text style={styles.kicker}>END OF SEASON {ins.season}</Text>
              <Text style={styles.title}>The club is in the red</Text>
              <Text style={styles.body}>
                Every bonus and prize is in and the account still stands at{" "}
                <Text style={[{ fontWeight: "900" }, fundsStyle(balance)]} testID="insolvency-balance">{formatMoney(balance)}</Text>. The board won't start a new
                season in debt: sell players now, or move on to a new club.
              </Text>
            </View>

            <Text style={styles.section}>Sell players now</Text>
            <Text style={[styles.dim, { paddingHorizontal: 16 }]}>
              Clubs will take them quickly at about {Math.round(QUICK_SALE_RATE * 100)}% of their value.{" "}
              {outlook.canClear
                ? `Selling ${outlook.sellable === 1 ? "one player" : `up to ${outlook.sellable} players`} could raise ${formatMoney(outlook.raise)}.`
                : `Even the ${outlook.sellable} you could let go would raise only ${formatMoney(outlook.raise)}: not enough to clear it.`}
            </Text>
            {list.map(({ player: p, price }) => {
              const block = quickSaleBlock(state, p.id);
              return (
                <View key={p.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.dim} numberOfLines={1}>
                      {p.position} · {p.age} · {p.overall} OVR{block ? ` · ${block}` : ""}
                    </Text>
                  </View>
                  <TouchableOpacity
                    testID={`insolvency-sell-${p.id}`}
                    style={[styles.sellBtn, block && { opacity: 0.4 }]}
                    disabled={!!block}
                    onPress={() => sell(p.id)}
                  >
                    <Text style={styles.sellText}>Sell · {formatMoney(price)}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}

            <Text style={styles.section}>Or move on</Text>
            {leaving ? (
              <View style={styles.confirm} testID="insolvency-confirm">
                <Text style={styles.confirmText}>
                  Leave {state.teams.find((t) => t.id === state.playerTeam)?.name} and choose a new club from the Job Centre? Your next board will know how
                  you left: their confidence in you starts at {INSOLVENT_START_TRUST}% instead of the usual 60%.
                </Text>
                <View style={styles.actions}>
                  <TouchableOpacity testID="insolvency-leave-cancel" style={styles.secondary} onPress={() => setLeaving(false)}>
                    <Text style={styles.secondaryText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="insolvency-leave-confirm" style={styles.primary} onPress={leave}>
                    <Ionicons name="briefcase" size={15} color="#fff" />
                    <Text style={styles.primaryText}>Find a new club</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity testID="insolvency-leave" style={[styles.secondary, { marginHorizontal: 14, marginTop: 6 }]} onPress={() => setLeaving(true)}>
                <Ionicons name="briefcase-outline" size={15} color={theme.colors.textPrimary} />
                <Text style={styles.secondaryText}>Move on to a new club</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity testID="insolvency-later" style={[styles.secondary, { marginHorizontal: 14, marginTop: 10, borderColor: "transparent" }]} onPress={() => setOpen(false)}>
              <Ionicons name="time-outline" size={15} color={theme.colors.textSecondary} />
              <Text style={[styles.secondaryText, { color: theme.colors.textSecondary }]}>Later (the season waits)</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </ModalSides></Modal>
  );
}

const styles = trackStyles({
  backdrop: { flex: 1, backgroundColor: "rgba(7,7,7,0.88)", alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 460, maxHeight: "100%", backgroundColor: theme.colors.cardBackground, borderRadius: theme.borderRadius.lg, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.borderStrong },
  head: { alignItems: "center", padding: 20, backgroundColor: "rgba(240,82,107,0.08)" },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(240,82,107,0.15)", marginBottom: 10 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: theme.colors.textTertiary },
  title: { fontSize: 21, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 4 },
  body: { fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary, textAlign: "center", marginTop: 8 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 4, paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 14, marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  name: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  sellBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.alpha ? theme.alpha(theme.colors.accent, 0.16) : "rgba(0,224,138,0.16)", borderWidth: 1, borderColor: theme.colors.accent },
  sellText: { fontSize: 12, fontWeight: "900", color: theme.colors.accent },
  confirm: { marginHorizontal: 14, marginTop: 6, padding: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  confirmText: { fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary, textAlign: "center" },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  secondary: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder },
  secondaryText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  primary: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  primaryText: { fontSize: 13, fontWeight: "900", color: "#fff" },
});
