/**
 * GuideCard.js — on Home in the first weeks of a career: "New here?", to the
 * guide. Gone for good once the guide has been opened or the card closed.
 */
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";

const KEY = "fm_guide_seen";
let seen = null; // null: not read yet

export function markGuideSeen() {
  if (seen) return;
  seen = true;
  AsyncStorage.setItem(KEY, "1").catch(() => {});
}

export default function GuideCard({ state, navigation }) {
  const early = (state.currentSeason || 1) === 1 && (state.currentWeek || 1) <= 6;
  const [show, setShow] = useState(seen === false);
  useEffect(() => {
    if (!early || seen) return undefined;
    let live = true;
    AsyncStorage.getItem(KEY)
      .then((v) => {
        seen = seen || !!v;
        if (live) setShow(!seen);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [early]);
  if (!early || !show || seen) return null;
  return (
    <View style={styles.card} testID="guide-card">
      <TouchableOpacity
        testID="guide-card-open"
        style={styles.main}
        activeOpacity={0.8}
        onPress={() => {
          markGuideSeen();
          setShow(false);
          navigation.navigate("Guide", { chapter: "start" });
        }}
      >
        <View style={styles.icon}>
          <Ionicons name="book" size={18} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>New here?</Text>
          <Text style={styles.text}>Your first week, step by step, and everything after it.</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        testID="guide-card-close"
        style={styles.close}
        onPress={() => {
          markGuideSeen();
          setShow(false);
        }}
        accessibilityLabel="Close"
      >
        <Ionicons name="close" size={18} color={theme.colors.textTertiary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = trackStyles({
  card: { flexDirection: "row", alignItems: "center", backgroundColor: theme.colors.surface, borderRadius: 14, borderWidth: 1, borderColor: theme.alpha(theme.colors.accent, 0.45) },
  main: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  icon: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accent },
  title: { fontSize: 14.5, fontWeight: "800", color: theme.colors.textPrimary },
  text: { fontSize: 12.5, color: theme.colors.textSecondary, marginTop: 1 },
  close: { width: 42, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
});
