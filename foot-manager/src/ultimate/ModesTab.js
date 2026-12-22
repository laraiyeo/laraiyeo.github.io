import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import LadderView from "./LadderView";
import CareerPlayerView from "./CareerPlayerView";
import { ladderStatus } from "./utLadder";
import { todayKey } from "./utCore";

/**
 * true from the second frame on. Opening the tab first paints the light
 * header (the tab bar highlight responds at once); the heavy body — the
 * ladder's card strip, trio and opponent cards, each with an SVG face — is
 * mounted right after that paint instead of blocking the tap.
 * rAF runs just before the next paint; the timeout inside it runs after it
 * (web), and on native the light commit is already on its way to the UI thread.
 */
export function useAfterFirstPaint() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let timer = null;
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => (timer = setTimeout(() => setReady(true), 0))) : null;
    if (raf == null) timer = setTimeout(() => setReady(true), 16);
    return () => {
      if (raf != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, []);
  return ready;
}

/** Ultimate Team "Modes" tab: the 3v3 Ladder and the My Player career. */
export default function ModesTab() {
  const { ut } = useUT();
  const [mode, setMode] = useState(ut?.myPlayer?.notice ? "player" : "ladder");
  const ready = useAfterFirstPaint();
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
      {!ready ? (
        <View style={styles.placeholder} testID="ut-modes-loading">
          <View style={[styles.ghost, { height: 128 }]} />
          <View style={[styles.ghost, { height: 220 }]} />
        </View>
      ) : mode === "ladder" ? (
        <LadderView />
      ) : (
        <CareerPlayerView />
      )}
    </View>
  );
}

const styles = trackStyles({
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
  placeholder: { gap: 12 },
  ghost: { borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, opacity: 0.6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.gold, marginLeft: "auto" },
});
