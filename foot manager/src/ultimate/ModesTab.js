import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import LadderView from "./LadderView";
import CareerPlayerView from "./CareerPlayerView";
import { ladderStatus } from "./utLadder";
import { todayKey } from "./utCore";

/** Ultimate Team "Modes" tab: the 3v3 Ladder and the My Player career. */
export default function ModesTab() {
  const { ut } = useUT();
  const [mode, setMode] = useState(ut?.myPlayer?.notice ? "player" : "ladder");
  const st = ladderStatus(ut.ladder, todayKey());
  const modes = [
    { id: "ladder", label: "3v3 Ladder", icon: "podium", meta: st.run.active ? `Streak ${st.run.streak}` : `${st.left}/5 left today` },
    { id: "player", label: "My Player", icon: "person", meta: ut.myPlayer ? `${ut.cards[ut.myPlayer.uid]?.ovr || ut.myPlayer.ovr} OVR · ${ut.myPlayer.stars || 0}★` : "Create" },
  ];
  return (
    <View>
      <View style={styles.seg}>
        {modes.map((m) => (
          <TouchableOpacity key={m.id} testID={`ut-mode-${m.id}`} style={[styles.segBtn, mode === m.id && styles.segOn]} onPress={() => setMode(m.id)}>
            <Ionicons name={m.icon} size={16} color={mode === m.id ? theme.colors.accent : theme.colors.textTertiary} />
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.segText, mode === m.id && { color: theme.colors.accent }]}>{m.label}</Text>
              <Text style={styles.segMeta} numberOfLines={1}>{m.meta}</Text>
            </View>
            {m.id === "player" && ut.myPlayer?.notice ? <View style={styles.dot} /> : null}
          </TouchableOpacity>
        ))}
      </View>
      {mode === "ladder" ? <LadderView /> : <CareerPlayerView />}
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: "row", gap: 8, marginBottom: 12 },
  segBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.cardBackground,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  segOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  segText: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  segMeta: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.gold, marginLeft: "auto" },
});
