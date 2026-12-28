import React, { useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import { TRAINING_FOCUS, TRAINING_INTENSITY, defaultTraining, focusGrowthShare } from "../utils/training";
import { playShareOf } from "../utils/aging";
import { getFacilityLevel } from "../utils/clubSystems";
import { recoveryRooms } from "../utils/groundBuilder";
import { recoveryOptions, recoverPlayer, conditionLabel, fitnessColor, fitnessCeiling, JADED_AT, weeklyRestDays, daysToRecover, typicalRecoveryProjection, focusSetsIntensity } from "../utils/fitness";

export default function TrainingScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const { compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const training = state.training || defaultTraining();
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const facility = getFacilityLevel(state.facilities, "trainingGround");
  const coach = state.staff?.headCoach;
  const fitCoach = state.staff?.fitnessCoach;
  // A recovery week sets its own pace: intensity can't be chosen on top of it
  const restWeek = focusSetsIntensity(training.focus);
  const intensity = restWeek ? TRAINING_INTENSITY.light : TRAINING_INTENSITY[training.intensity] || TRAINING_INTENSITY.normal;

  const prospects = useMemo(
    () =>
      (team?.players || [])
        .filter((p) => (p.potential || p.overall) > p.overall && p.age <= 24)
        .sort((a, b) => (b.potential - b.overall) - (a.potential - a.overall))
        .slice(0, 8),
    [team],
  );
  const improving = (team?.players || []).filter((p) => p.trainingDelta);
  const growthMult = (focusGrowthShare(training.focus) * intensity.growth * (1 + (facility - 1) * 0.07) * (1 + (coach?.rating || 0) / 220)).toFixed(2);
  // Minutes count at the New Year's development (aging.potentialGrowth): the club's games so far
  const clubGames = useMemo(() => (state.matches || []).filter((m) => m.played && (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam) && (m.season == null || m.season === state.currentSeason)).length, [state.matches, state.playerTeam, state.currentSeason]);

  // Condition: what this week's training does to the legs (utils/fitness.js)
  const medical = getFacilityLevel(state.facilities, "medicalCentre");
  const rooms = recoveryRooms(state.ground);
  const ro = useMemo(
    () => recoveryOptions({ intensity: training.intensity, focus: training.focus, fitnessCoachRating: fitCoach?.rating || 0, medicalLevel: medical, rooms }),
    [training.intensity, training.focus, fitCoach?.rating, medical, rooms],
  );
  // Recovery speed vs a normal week with no fitness staff (100%)
  const recoverySpeed = Math.round(ro.recovery * 100);
  // Days of recovery the next Continue gives: 7 after one game, fewer in a
  // congested week (league + cup / Europe), the same rule ADVANCE_WEEK uses.
  const restDays = useMemo(
    () => (state.playerTeam ? weeklyRestDays(state.matches, state.currentWeek, [state.playerTeam])[state.playerTeam] ?? 7 : 7),
    [state.matches, state.currentWeek, state.playerTeam],
  );
  const matchPending = useMemo(
    () => (state.matches || []).some((m) => m.week === state.currentWeek && !m.played && (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam)),
    [state.matches, state.currentWeek, state.playerTeam],
  );
  // A typical starter after a balanced 90 minutes, under each intensity
  const outlook = useMemo(() => {
    const opts = (intensity) => recoveryOptions({ intensity, focus: training.focus, fitnessCoachRating: fitCoach?.rating || 0, medicalLevel: medical, rooms });
    return {
      current: typicalRecoveryProjection(ro, restDays),
      byIntensity: Object.fromEntries(Object.keys(TRAINING_INTENSITY).map((id) => [id, typicalRecoveryProjection(opts(id), 7)])),
    };
  }, [ro, restDays, training.focus, fitCoach?.rating, medical, rooms]);
  const condition = useMemo(() => {
    const list = (team?.players || [])
      .filter((p) => !p.loanedOut)
      .map((p) => ({ p, next: recoverPlayer(p, restDays, ro), freshIn: daysToRecover(p, ro, 95) }))
      .sort((a, b) => (a.p.fitness ?? 100) - (b.p.fitness ?? 100));
    const fit = list.map((x) => x.p.fitness ?? 100);
    return {
      list,
      avg: fit.length ? Math.round(fit.reduce((a, b) => a + b, 0) / fit.length) : 100,
      jaded: list.filter((x) => (x.p.fatigue || 0) >= JADED_AT).length,
      tired: list.filter((x) => (x.p.fitness ?? 100) < 75).length,
    };
  }, [team, ro, restDays]);

  // The plan (focus, intensity, recovery) and the squad (condition, growth):
  // one scroll on a phone, side by side on a wide screen
  const planEl = (
    <>
        <View style={styles.summary}>
          {[
            ["Growth", `×${growthMult}`, theme.colors.success],
            ["Recovery", `${recoverySpeed}%`, theme.colors.sky],
            ["Fatigue load", ro.load > 0 ? `+${ro.load.toFixed(1)}/wk` : "None", ro.load >= 4 ? theme.colors.rose : theme.colors.amber],
            ["Injury risk", `×${intensity.injury}`, intensity.injury > 1 ? theme.colors.rose : intensity.injury < 1 ? theme.colors.success : theme.colors.textPrimary],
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
        <View style={[styles.segment, restWeek && { opacity: 0.4 }]} testID="training-intensity" pointerEvents={restWeek ? "none" : "auto"}>
          {Object.entries(TRAINING_INTENSITY).map(([id, t]) => {
            const on = !restWeek && training.intensity === id;
            return (
              <TouchableOpacity key={id} testID={`intensity-${id}`} disabled={restWeek} style={[styles.seg, on && { backgroundColor: theme.alpha(t.color, 0.2), borderColor: t.color }]} onPress={() => dispatch({ type: gameActions.SET_TRAINING, payload: { intensity: id } })}>
                <Text style={[styles.segText, on && { color: t.color }]}>{t.name}</Text>
                <Text style={styles.segSub}>90' → {restWeek ? "–" : outlook.byIntensity[id]?.nextWeek ?? "–"}%</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {restWeek ? (
          <Text testID="training-intensity-locked" style={[styles.dim, { marginTop: 6 }]}>
            A recovery week sets its own pace (pool, massage, no load), so intensity doesn't apply. Players still develop, at about a third of the usual pace. Pick another focus to choose an intensity again.
          </Text>
        ) : intensity.note ? (
          <Text style={[styles.dim, { marginTop: 6 }]}>{intensity.note}</Text>
        ) : null}
        <View testID="recovery-outlook" style={[styles.card, { marginTop: 10 }]}>
          <Text style={styles.outlookTitle}>Projected recovery</Text>
          <View style={styles.outlookRow}>
            {[
              ["Full 90'", outlook.current.after],
              [restDays < 7 ? `Next Continue (${restDays}d)` : "Next week", outlook.current.nextWeek],
              ["2 weeks rest", outlook.current.twoWeeks],
            ].map(([l, v], i) => (
              <React.Fragment key={l}>
                {i > 0 && <Ionicons name="arrow-forward" size={14} color={theme.colors.textTertiary} />}
                <View style={styles.outlookItem}>
                  <Text style={[styles.outlookVal, { color: fitnessColor(v) }]}>{v}%</Text>
                  <Text style={styles.summaryLabel}>{l}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>
          <Text style={styles.dim}>
            A typical starter after a balanced 90 minutes with this training. Players who play every week settle below full condition — rotate, or use a Light / Recovery week to get them back to 100%.
          </Text>
        </View>
        <Text style={styles.dim}>
          Matches drain condition by minutes played — more with attacking mentalities, high pressing and fast tempo. Players recover day by day: a midweek fixture leaves only 3 days to recover, and tired players play below themselves and get injured more.
        </Text>
    </>
  );
  const squadEl = (
    <>
        <Text style={[styles.section, split && styles.sectionFirst]}>Squad Condition</Text>
        <View style={styles.card}>
          <View style={styles.condHead}>
            <Text style={styles.condStat}>Avg <Text style={{ color: fitnessColor(condition.avg) }}>{condition.avg}%</Text></Text>
            <Text style={styles.condStat}>Tired <Text style={{ color: condition.tired ? theme.colors.amber : theme.colors.textSecondary }}>{condition.tired}</Text></Text>
            <Text style={styles.condStat}>Jaded <Text style={{ color: condition.jaded ? theme.colors.rose : theme.colors.textSecondary }}>{condition.jaded}</Text></Text>
            <Text style={[styles.dim, { marginLeft: "auto" }]}>{matchPending ? "if rested this week" : "after next Continue"} ({restDays}d) →</Text>
          </View>
          {condition.list.slice(0, 14).map(({ p, next, freshIn }) => {
            const f = p.fitness ?? 100;
            const lab = conditionLabel(p);
            const capped = fitnessCeiling(p.fatigue || 0) < 100 && (p.fatigue || 0) >= 5;
            return (
              <TouchableOpacity key={p.id} testID={`condition-${p.id}`} style={styles.row} onPress={() => navigation.navigate("PlayerDetail", { player: p, team })}>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={26} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.dim}>
                    {p.position} · <Text style={{ color: lab.color, fontWeight: "800" }}>{lab.label}</Text>
                    {capped ? ` · fatigue ${Math.round(p.fatigue)}` : ""}
                    {freshIn ? ` · fresh in ${freshIn >= 35 ? "5+ wks" : freshIn > 10 ? `~${Math.round(freshIn / 7)} wks` : `${freshIn}d`}` : ""}
                    {p.injured ? " · injured" : ""}
                  </Text>
                </View>
                <View style={styles.potTrack}>
                  <View style={[styles.potFill, { width: `${f}%`, backgroundColor: fitnessColor(f) }]} />
                </View>
                <Text style={[styles.potText, { width: 92, color: fitnessColor(f) }]} numberOfLines={1} adjustsFontSizeToFit>
                  {f}%<Text style={{ color: theme.colors.textTertiary, fontWeight: "700" }}> → {next.fitness ?? 100}%</Text>
                </Text>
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
                          OVR {d.overallFrom} → <Text style={{ color: theme.colors.success, fontWeight: "800" }}>{d.overallTo}</Text>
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
          {prospects.length > 0 && <Text style={styles.dim}>The further a prospect is below his potential, the faster he grows, and the more he plays, the more he gains each New Year.</Text>}
          {prospects.map((p) => (
            <TouchableOpacity key={p.id} style={styles.row} onPress={() => navigation.navigate("PlayerDetail", { player: p, team })}>
              <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={26} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.dim}>
                  {p.position} · Age {p.age}
                  {clubGames > 0 ? ` · ${Math.round((playShareOf(p, state.currentSeason, clubGames) || 0) * 100)}% of minutes` : ""}
                </Text>
              </View>
              <View style={styles.potTrack}>
                <View style={[styles.potFill, { width: `${(p.overall / (p.potential || p.overall)) * 100}%` }]} />
              </View>
              <Text style={styles.potText}>{p.overall}<Text style={{ color: theme.colors.success }}>→{p.potential}</Text></Text>
            </TouchableOpacity>
          ))}
        </View>
    </>
  );

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, compact && styles.titleCompact]}>Training</Text>
        <View style={{ width: compact ? 34 : 40 }} />
      </View>
      {split ? (
        <SplitPanes
          testID="training-split"
          left={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>{planEl}</ScrollView>}
          right={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>{squadEl}</ScrollView>}
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          {planEl}
          {squadEl}
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  // A phone on its side: a slim header
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  titleCompact: { fontSize: 17 },
  sectionFirst: { marginTop: 0 },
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
  segSub: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2 },
  outlookTitle: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary, marginBottom: 8 },
  outlookRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  outlookItem: { flex: 1, alignItems: "center" },
  outlookVal: { fontSize: 18, fontWeight: "900" },
  card: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  name: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  up: { fontSize: 11, fontWeight: "800", color: theme.colors.success, textTransform: "capitalize" },
  potTrack: { width: 60, height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  potFill: { height: "100%", backgroundColor: theme.colors.success },
  potText: { width: 54, textAlign: "right", fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  condHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 6, marginBottom: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  condStat: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
});
