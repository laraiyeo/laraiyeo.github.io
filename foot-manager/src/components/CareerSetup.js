/**
 * CareerSetup — how a new career is played: the difficulty, and developer
 * mode (utils/difficulty.js, utils/developer.js, playercareer/pcDev.js).
 * Used on the club picker and the player career's creation screen;
 * The difficulty can only be picked here. Developer mode is part of Pro.
 */
import React, { useContext, useState } from "react";
import { NavigationContext } from "@react-navigation/native";
import { View, Text, StyleSheet, TouchableOpacity, Switch } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { usePro } from "../utils/proStatus";
import { DIFFICULTIES, DIFFICULTY_ORDER, difficultyFacts } from "../utils/difficulty";

export function DifficultyPicker({ value, onChange, player = false, facts = true, testID = "difficulty" }) {
  const d = DIFFICULTIES[value] || DIFFICULTIES.normal;
  return (
    <View>
      <View style={styles.levels}>
        {DIFFICULTY_ORDER.map((id) => {
          const x = DIFFICULTIES[id];
          const on = id === d.id;
          return (
            <TouchableOpacity
              key={id}
              testID={`${testID}-${id}`}
              style={[styles.level, on && { borderColor: x.color, backgroundColor: theme.alpha(x.color, 0.14) }]}
              onPress={() => onChange(id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              activeOpacity={0.8}
            >
              <Ionicons name={x.icon} size={16} color={on ? x.color : theme.colors.textTertiary} />
              <Text style={[styles.levelText, on && { color: x.color }]} numberOfLines={1}>{x.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {facts ? (
        <View style={{ marginTop: 8 }}>
          <Text style={styles.blurb}>{d.blurb}</Text>
          {difficultyFacts(d.id, { player }).map((f) => (
            <Text key={f} style={styles.fact}>• {f}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The folded panel on the club picker: { difficulty, developer }. */
export default function CareerSetup({ value, onChange, player = false, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const navigation = useContext(NavigationContext);
  const { locked } = usePro();
  const d = DIFFICULTIES[value.difficulty] || DIFFICULTIES.normal, dev = !!value.developer && !locked;
  const setDev = (developer) => (developer && locked ? navigation?.navigate("Pro", { from: "developer" }) : onChange({ ...value, developer }));
  return (
    <View style={styles.box} testID="career-setup">
      <TouchableOpacity testID="career-setup-toggle" style={styles.head} onPress={() => setOpen(!open)} activeOpacity={0.8}>
        <Ionicons name="options" size={18} color={d.color} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>Career set-up</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {d.label} difficulty{dev ? " · Developer mode on" : " · Developer mode off"}
          </Text>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.colors.textTertiary} />
      </TouchableOpacity>
      {open ? (
        <View style={styles.body}>
          <DifficultyPicker value={d.id} onChange={(difficulty) => onChange({ ...value, difficulty })} player={player} />
          <Text style={[styles.sub, { marginTop: 6 }]}>It stays like this for the whole career.</Text>
          <View style={styles.dev}>
            <View style={{ flex: 1 }}>
              <View style={styles.devHead}>
                <Text style={styles.title}>Developer mode</Text>
                {locked ? (
                  <View style={styles.pro} testID="setup-developer-pro">
                    <Ionicons name="diamond" size={10} color={theme.colors.gold} />
                    <Text style={styles.proText}>Pro</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.sub}>{player ? "Change anything about your player at any time: skills, energy, money, contract, offers and country, and your club and its players too. It can't be added later, and it earns no coins." : "Change anything about your club and its players at any time: funds, ratings, staff, fans, stadium and more. It can't be added later, and it earns no coins."}</Text>
            </View>
            <Switch testID="setup-developer" value={dev} onValueChange={setDev} trackColor={{ true: theme.colors.accent, false: theme.colors.surfaceTertiary }} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = trackStyles({
  box: { marginHorizontal: 16, marginTop: 8, marginBottom: -6, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  body: { paddingHorizontal: 12, paddingBottom: 12 },
  title: { fontSize: 13.5, fontWeight: "800", color: theme.colors.textPrimary },
  sub: { fontSize: 11.5, lineHeight: 16, color: theme.colors.textSecondary, marginTop: 1 },
  levels: { flexDirection: "row", gap: 6 },
  level: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceSecondary },
  levelText: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary },
  blurb: { fontSize: 12, lineHeight: 17, fontWeight: "700", color: theme.colors.textPrimary, marginBottom: 3 },
  fact: { fontSize: 11.5, lineHeight: 17, color: theme.colors.textSecondary },
  devHead: { flexDirection: "row", alignItems: "center", gap: 7 },
  pro: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.colors.goldSoft },
  proText: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary },
  dev: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
});
