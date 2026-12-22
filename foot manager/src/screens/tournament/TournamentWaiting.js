/**
 * TournamentWaiting — a tab's stand-in while the summer tournament's side and
 * squad aren't picked yet (and the closed transfer window).
 */
import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../../context/GameContext";
import { theme } from "../../styles/theme";

export default function TournamentWaiting({ navigation, what = "squad" }) {
  const { state } = useGame();
  const T = state.tournament;
  const side = T?.kind === "clubs" ? "club" : "nation";
  const transfers = what === "transfers";
  return (
    <View style={styles.screen} testID={`tournament-waiting-${what}`}>
      <Ionicons name={transfers ? "lock-closed" : "flag"} size={40} color={theme.colors.gold} />
      <Text style={styles.title}>{transfers ? "Transfer window closed" : T?.name || "Tournament"}</Text>
      <Text style={styles.sub}>
        {transfers
          ? "No transfers while you're away at the tournament. The window opens with the new season."
          : T?.phase === "squad"
            ? `Name your ${side === "club" ? "club's" : "nation's"} 22 on the Home tab first.`
            : `Pick the ${side} you'll lead on the Home tab first.`}
      </Text>
      <TouchableOpacity style={styles.btn} onPress={() => navigation?.navigate?.("Home")} testID="tournament-waiting-home">
        <Text style={styles.btnText}>Go to Home</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = trackStyles({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10, backgroundColor: theme.colors.primary },
  title: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center" },
  sub: { fontSize: 13, color: theme.colors.textSecondary, textAlign: "center", lineHeight: 19 },
  btn: { marginTop: 8, paddingHorizontal: 18, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accent },
  btnText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
});

/** The Transfers tab while a tournament is on (the tab bar hides it; a stand-in if it's open). */
export function TransfersClosed(props) {
  return <TournamentWaiting {...props} what="transfers" />;
}
