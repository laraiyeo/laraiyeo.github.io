import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Modal, TouchableOpacity, Dimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { TeamBadge } from "./UI";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/** Shown when the board sacks the manager: appeal, take a job offer or start again. */
export default function SackedModal({ navigationRef }) {
  const { state, dispatch } = useGame();
  const [route, setRoute] = useState(null);
  useEffect(() => {
    if (!navigationRef?.addListener) return undefined;
    return navigationRef.addListener("state", () => setRoute(navigationRef.getCurrentRoute?.()?.name || null));
  }, [navigationRef]);
  const sacked = state.sacked;
  // Step aside while the manager is picking a new career
  if (!sacked || !state.playerTeam || route === "LeagueSelect" || route === "CustomTeam") return null;
  const team = (id) => state.teams.find((t) => t.id === id);

  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.card} testID="sacked-modal">
          <View style={styles.head}>
            <View style={styles.icon}>
              <Ionicons name="briefcase" size={22} color="#F0526B" />
            </View>
            <Text style={styles.kicker}>BOARD DECISION</Text>
            <Text style={styles.title}>You've been sacked</Text>
            <Text style={styles.body}>
              {sacked.teamName} have dismissed you after board confidence hit zero (season {sacked.season}, week {sacked.week}).
            </Text>
          </View>

          {sacked.offers?.length > 0 && <Text style={styles.section}>Job offers</Text>}
          {(sacked.offers || []).map((o) => {
            const t = team(o.teamId);
            return (
              <TouchableOpacity
                key={o.teamId}
                testID={`job-${o.teamId}`}
                style={styles.offer}
                onPress={() => {
                  dispatch({ type: gameActions.TAKE_JOB, payload: { teamId: o.teamId } });
                  if (navigationRef?.isReady?.()) navigationRef.navigate("Main", { screen: "Home" });
                }}
              >
                <TeamBadge teamName={t?.name} teamColor={t?.teamColor} logoUrl={t?.teamLogoUrl} size={30} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.offerName}>{o.name}</Text>
                  <Text style={styles.dim}>
                    {o.position ? `${ord(o.position)} in the table · ` : ""}squad {o.strength} OVR
                  </Text>
                </View>
                <Text style={styles.accept}>Accept</Text>
              </TouchableOpacity>
            );
          })}

          <View style={styles.actions}>
            {!state.secondChanceUsed && (
              <TouchableOpacity testID="appeal-board" style={styles.secondary} onPress={() => dispatch({ type: gameActions.APPEAL_BOARD })}>
                <Ionicons name="hand-left" size={15} color={theme.colors.textPrimary} />
                <Text style={styles.secondaryText}>Appeal (once)</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              testID="new-career-sacked"
              style={styles.secondary}
              onPress={() => {
                if (navigationRef?.isReady?.()) navigationRef.navigate("LeagueSelect");
              }}
            >
              <Ionicons name="refresh" size={15} color={theme.colors.textPrimary} />
              <Text style={styles.secondaryText}>New career</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(3, 6, 12, 0.88)", alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: Math.min(SCREEN_WIDTH - 40, 420), backgroundColor: theme.colors.cardBackground, borderRadius: theme.borderRadius.lg, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.borderStrong, paddingBottom: 14 },
  head: { alignItems: "center", padding: 20, backgroundColor: "rgba(240,82,107,0.08)" },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(240,82,107,0.15)", marginBottom: 10 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4, color: theme.colors.textTertiary },
  title: { fontSize: 21, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 4 },
  body: { fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary, textAlign: "center", marginTop: 8 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 4, paddingHorizontal: 16 },
  offer: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 14, marginTop: 6, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  offerName: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  accept: { fontSize: 12, fontWeight: "900", color: theme.colors.accent },
  actions: { flexDirection: "row", gap: 8, paddingHorizontal: 14, marginTop: 14 },
  secondary: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder },
  secondaryText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
});
