import React, { useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import { TRAINING_FOCUS, TRAINING_INTENSITY, defaultTraining } from "../utils/training";
import { getFacilityLevel } from "../utils/clubSystems";

export default function TrainingScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const training = state.training || defaultTraining();
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const facility = getFacilityLevel(state.facilities, "trainingGround");
  const coach = state.staff?.headCoach;
  const fitCoach = state.staff?.fitnessCoach;
  const intensity = TRAINING_INTENSITY[training.intensity];

  const prospects = useMemo(
    () =>
      (team?.players || [])
        .filter((p) => (p.potential || p.overall) > p.overall && p.age <= 24)
        .sort((a, b) => (b.potential - b.overall) - (a.potential - a.overall))
        .slice(0, 8),
    [team],
  );
  const improving = (team?.players || []).filter((p) => p.trainingDelta);
  const growthMult = (intensity.growth * (1 + (facility - 1) * 0.07) * (1 + (coach?.rating || 0) / 220)).toFixed(2);

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Training</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <View style={styles.summary}>
          {[
            ["Growth", `×${growthMult}`, theme.colors.accent],
            ["Recovery", `+${Math.round(intensity.recovery + (fitCoach?.rating || 0) * 0.06 + (training.focus === "recovery" ? 12 : 0))}%/wk`, theme.colors.sky],
            ["Injury risk", `×${intensity.injury}`, theme.colors.rose],
          ].map(([l, v, c]) => (
            <View key={l} style={styles.summaryItem}>
              <Text style={[styles.summaryVal, { color: c }]}>{v}</Text>
              <Text style={styles.summaryLabel}>{l}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.dim}>
          Training Ground Lv {facility} · Head Coach {coach ? `${coach.name} (${coach.rating})` : "vacant"} · Fitness Coach {fitCoach ? fitCoach.rating : "vacant"}
        </Text>

        <Text style={styles.section}>Weekly Focus</Text>
        <View style={styles.grid}>
          {Object.entries(TRAINING_FOCUS).map(([id, f]) => {
            const on = training.focus === id;
            return (
              <TouchableOpacity key={id} testID={`focus-${id}`} style={[styles.focus, on && { borderColor: f.color, backgroundColor: theme.alpha(f.color, 0.12) }]} onPress={() => dispatch({ type: gameActions.SET_TRAINING, payload: { focus: id } })}>
                <Ionicons name={f.icon} size={20} color={on ? f.color : theme.colors.textSecondary} />
                <Text style={[styles.focusName, on && { color: f.color }]}>{f.name}</Text>
                <Text style={styles.focusDesc} numberOfLines={2}>{f.desc}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.section}>Intensity</Text>
        <View style={styles.segment}>
          {Object.entries(TRAINING_INTENSITY).map(([id, t]) => {
            const on = training.intensity === id;
            return (
              <TouchableOpacity key={id} testID={`intensity-${id}`} style={[styles.seg, on && { backgroundColor: theme.alpha(t.color, 0.2), borderColor: t.color }]} onPress={() => dispatch({ type: gameActions.SET_TRAINING, payload: { intensity: id } })}>
                <Text style={[styles.segText, on && { color: t.color }]}>{t.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {improving.length > 0 && (
          <>
            <Text style={styles.section}>Improved Last Week</Text>
            <View style={styles.card}>
              {improving.map((p) => {
                const d = p.trainingDelta;
                // Older saves only stored the attribute name — show it as before.
                const hasAmount = typeof d.amount === "number" && d.amount > 0;
                const ovrUp = d.overallTo != null && d.overallFrom != null && d.overallTo > d.overallFrom;
                return (
                  <View key={p.id} style={styles.row}>
                    <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={26} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                      {ovrUp && (
                        <Text style={styles.dim}>
                          OVR {d.overallFrom} → <Text style={{ color: theme.colors.accent, fontWeight: "800" }}>{d.overallTo}</Text>
                        </Text>
                      )}
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text testID={`training-delta-${p.id}`} style={styles.up}>
                        ▲ {d.attr}{hasAmount ? ` +${d.amount}` : ""}
                      </Text>
                      {hasAmount && d.from != null && d.to != null && (
                        <Text style={styles.dim}>{d.from} → {d.to}</Text>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}

        <Text style={styles.section}>Development Focus — Young Prospects</Text>
        <View style={styles.card}>
          {prospects.length === 0 && <Text style={styles.dim}>No young players with growth headroom.</Text>}
          {prospects.map((p) => (
            <TouchableOpacity key={p.id} style={styles.row} onPress={() => navigation.navigate("PlayerDetail", { player: p, team })}>
              <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={26} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.dim}>{p.position} · Age {p.age}</Text>
              </View>
              <View style={styles.potTrack}>
                <View style={[styles.potFill, { width: `${(p.overall / (p.potential || p.overall)) * 100}%` }]} />
              </View>
              <Text style={styles.potText}>{p.overall}<Text style={{ color: theme.colors.accent }}>→{p.potential}</Text></Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  summary: { flexDirection: "row", gap: 8, marginBottom: 8 },
  summaryItem: { flex: 1, padding: 12, borderRadius: 12, alignItems: "center", backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  summaryVal: { fontSize: 16, fontWeight: "900" },
  summaryLabel: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2 },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 18, marginBottom: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  focus: { width: "48%", flexGrow: 1, padding: 12, borderRadius: 12, gap: 4, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  focusName: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  focusDesc: { fontSize: 10, color: theme.colors.textTertiary },
  segment: { flexDirection: "row", gap: 8 },
  seg: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center", backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  segText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  card: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  name: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  up: { fontSize: 11, fontWeight: "800", color: theme.colors.accent, textTransform: "capitalize" },
  potTrack: { width: 60, height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  potFill: { height: "100%", backgroundColor: theme.colors.accent },
  potText: { width: 54, textAlign: "right", fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
});
