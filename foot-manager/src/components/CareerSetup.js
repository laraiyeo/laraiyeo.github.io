/**
 * CareerSetup — how a new career is played: the difficulty, and developer
 * mode (utils/difficulty.js, utils/developer.js, playercareer/pcDev.js).
 * Used on the club picker and the player career's creation screen;
 * The difficulty can only be picked here.
 */
import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Switch } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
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
  const d = DIFFICULTIES[value.difficulty] || DIFFICULTIES.normal;
  return (
    <View style={styles.box} testID="career-setup">
      <TouchableOpacity testID="career-setup-toggle" style={styles.head} onPress={() => setOpen(!open)} activeOpacity={0.8}>
        <Ionicons name="options" size={18} color={d.color} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>Career set-up</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {d.label} difficulty{value.developer ? " · Developer mode on" : " · Developer mode off"}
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
              <Text style={styles.title}>Developer mode</Text>
              <Text style={styles.sub}>{player ? "Change anything about your player at any time: skills, energy, money, contract, offers and country, and your club and its players too. It can't be added later, and it earns no coins." : "Change anything about your club and its players at any time: funds, ratings, staff, fans, stadium and more. It can't be added later, and it earns no coins."}</Text>
            </View>
            <Switch testID="setup-developer" value={!!value.developer} onValueChange={(developer) => onChange({ ...value, developer })} trackColor={{ true: theme.colors.accent, false: theme.colors.surfaceTertiary }} />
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
  dev: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
});
