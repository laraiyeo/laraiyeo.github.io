import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { AWARD_DEFS, AWARD_ORDER, computeSeasonAwards } from "../utils/awards";
import { ensureAwardStars } from "../utils/worldFlow";

const MEDAL = ["#FFD23F", "#C9D2E3", "#D08A4A", theme.colors.textTertiary, theme.colors.textTertiary];

export default function AwardsScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const history = state.awardsHistory || [];
  // The Golden Ball race includes the stars of Europe's big five leagues
  const starsSeason = state.world?.stars?.season;
  const worldSeason = state.world?.season;
  useEffect(() => {
    if (state.world && starsSeason !== worldSeason) ensureAwardStars(state, dispatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [starsSeason, worldSeason, !!state.world]);
  const seasons = [
    { key: "live", label: `Season ${state.currentSeason} race` },
    ...[...history].reverse().map((h) => ({ key: String(h.season), label: `Season ${h.season}` })),
  ];
  const [sel, setSel] = useState(history.length ? String(history[history.length - 1].season) : "live");
  const live = useMemo(() => (sel === "live" ? computeSeasonAwards(state) : null), [sel, state]);
  const record = sel === "live" ? { awards: live } : history.find((h) => String(h.season) === sel);

  const openPlayer = (e) => {
    const team = state.teams.find((t) => t.id === e.teamId) || state.teams.find((t) => t.players.some((p) => p.id === e.playerId));
    const player = team?.players.find((p) => p.id === e.playerId);
    if (player) navigation.navigate("PlayerDetail", { player, team });
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Awards</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={{ gap: 6, paddingHorizontal: 14 }}>
        {seasons.map((s) => (
          <TouchableOpacity key={s.key} testID={`awards-season-${s.key}`} style={[styles.chip, sel === s.key && styles.chipOn]} onPress={() => setSel(s.key)}>
            <Text style={[styles.chipText, sel === s.key && { color: theme.colors.accent }]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <Text style={styles.dim}>
          {sel === "live"
            ? "Live standings — awards are decided when you end the season. Clubs earn prize money for every player finishing 1st–5th."
            : `${record?.leagueName || ""} awards. Winners gained value and potential.`}
        </Text>
        {AWARD_ORDER.map((k) => {
          const def = AWARD_DEFS[k];
          const list = record?.awards?.[k] || [];
          return (
            <View key={k} style={styles.card} testID={`award-${k}`}>
              <View style={styles.cardHead}>
                <View style={[styles.awardIcon, { backgroundColor: theme.alpha(def.color, 0.15) }]}>
                  <Ionicons name={def.icon} size={16} color={def.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.awardName}>{def.name}</Text>
                  <Text style={styles.dim}>{k === "goldenBall" && state.world ? "Best player in Europe's big five leagues" : def.short}</Text>
                </View>
              </View>
              {list.length === 0 && <Text style={styles.dim}>No contenders yet.</Text>}
              {list.map((e, i) => {
                const mine = e.teamId === state.playerTeam;
                return (
                  <TouchableOpacity key={e.playerId} style={[styles.row, mine && styles.rowMine]} onPress={() => openPlayer(e)}>
                    <Text style={[styles.rank, { color: MEDAL[i] }]}>{i + 1}</Text>
                    <PlayerFace name={e.name} faceUrl={e.faceUrl} playerId={e.playerId} size={i === 0 ? 34 : 26} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, i === 0 && { fontSize: 14 }]} numberOfLines={1}>{e.name}</Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <TeamBadge teamName={e.teamName} teamColor={e.teamColor} logoUrl={e.teamLogoUrl} size={12} />
                        <Text style={[styles.dim, { flexShrink: 1 }]} numberOfLines={1}>
                          {e.teamName}
                          {e.league ? ` · ${e.league}` : ""}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.value}>{e.display}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  chips: { flexGrow: 0, paddingVertical: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  card: { marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  awardIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  awardName: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 8 },
  rowMine: { backgroundColor: theme.colors.accentSoft },
  rank: { width: 16, fontSize: 13, fontWeight: "900", textAlign: "center" },
  name: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary },
  value: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary, maxWidth: 130, textAlign: "right" },
});
