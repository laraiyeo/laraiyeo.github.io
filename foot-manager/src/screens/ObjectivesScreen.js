import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { evaluateAllObjectives, objectivesLocked, objectiveRewardText, formatBonus } from "../utils/objectives";
import { getBoardObjective } from "../utils/weekFlow";
import { difficultyOf } from "../utils/difficulty";
import { boardReviewStatus, patienceOf, REVIEW_MATCHES } from "../utils/jobSecurity";

const TYPE_ICON = {
  league_position: "podium",
  per_goal: "football",
  per_clean_sheet: "hand-left",
  per_win: "trophy",
  per_assist: "git-network",
  goals_target: "football",
  clean_sheets_target: "shield-checkmark",
  points_target: "stats-chart",
  concede_max: "shield",
  youth_apps: "school",
  top_scorer: "flame",
  home_unbeaten: "home",
  finish_above: "flag",
  cup_wins: "trophy",
};

export function ObjectiveRow({ o, compact }) {
  const p = o.progress;
  const color = p.achieved ? "#22C55E" : p.failed ? "#F0526B" : o.main ? theme.colors.gold : theme.colors.sky;
  return (
    <View style={[styles.objRow, compact && { paddingVertical: 8 }]} testID={`objective-${o.id}`}>
      <View style={[styles.objIcon, { backgroundColor: theme.alpha(color, 0.15) }]}>
        <Ionicons name={TYPE_ICON[o.type] || "flag"} size={16} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {o.main && (
            <View style={styles.mainTag}>
              <Text style={styles.mainTagText}>MAIN</Text>
            </View>
          )}
          <Text style={styles.objLabel} numberOfLines={2}>{o.label}</Text>
        </View>
        <Text style={styles.objMeta} numberOfLines={1}>{p.display}</Text>
        {!o.type.startsWith("per_") && (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round((p.inverse ? 1 - p.pct : p.pct) * 100)}%`, backgroundColor: color }]} />
          </View>
        )}
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[styles.reward, { color: p.achieved ? "#22C55E" : theme.colors.textPrimary }]}>
          {o.type.startsWith("per_") ? formatBonus(p.payout) : objectiveRewardText(o)}
        </Text>
        <Text style={styles.rewardSub}>{o.type.startsWith("per_") ? objectiveRewardText(o) : p.achieved ? (p.settled ? "achieved" : "on track") : p.failed && p.settled ? "missed" : "bonus"}</Text>
      </View>
    </View>
  );
}

export default function ObjectivesScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const { headerTop, compact, split } = useScreenSize(); // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const [swapIndex, setSwapIndex] = useState(null);
  const objectives = useMemo(() => evaluateAllObjectives(state), [state]);
  const locked = objectivesLocked(state);
  const board = getBoardObjective(state);
  const alternatives = state.seasonObjectives?.alternatives || [];
  const trust = state.managerTrust ?? 65;
  const projected = objectives.reduce((s, o) => s + (o.progress.achieved ? o.progress.payout : 0), 0);
  // (every league fixture played: the bonus is what will be paid, not a projection)
  const seasonDone = objectives.some((o) => o.type === "league_position" && o.progress.settled);
  const review = state.lastSeasonReview;
  const jobReview = boardReviewStatus(state);

  const summaryEl = (
    <>
        <View style={styles.summary}>
          <View style={styles.sumItem}>
            <Text style={[styles.sumVal, { color: trust >= 70 ? "#22C55E" : trust >= 45 ? "#F5B942" : "#F0526B" }]}>{trust}%</Text>
            <Text style={styles.sumLabel}>Board confidence</Text>
          </View>
          <View style={styles.sumItem}>
            <Text style={[styles.sumVal, { color: "#22C55E" }]}>{formatBonus(projected)}</Text>
            <Text style={styles.sumLabel}>{seasonDone ? "Bonus due at season end" : "Bonus if season ended now"}</Text>
          </View>
          <View style={styles.sumItem}>
            <Text style={styles.sumVal}>{board ? `#${board.rank}` : "—"}</Text>
            <Text style={styles.sumLabel}>Squad strength rank</Text>
          </View>
        </View>

        {jobReview ? (
          <View testID="board-review-objectives" style={styles.reviewBox}>
            <Ionicons name="warning" size={16} color="#F0526B" />
            <Text style={styles.reviewText}>
              <Text style={{ fontWeight: "900", color: "#F0526B" }}>Your position is under review. </Text>
              Get board confidence back to {jobReview.target}% (now {jobReview.trust}%) within {jobReview.matchesLeft} competitive match{jobReview.matchesLeft === 1 ? "" : "es"} or you will be dismissed. At {jobReview.sackAt ?? 0}% you are dismissed immediately.
            </Text>
          </View>
        ) : (
          <Text style={styles.dim} testID="board-patience">
            {(() => {
              const P = patienceOf(state);
              return `${P.label} board: if confidence falls below ${P.review}% your position goes under review (${REVIEW_MATCHES} competitive matches to recover or you are dismissed); at ${P.sackAt}% you are dismissed on the spot.`;
            })()}
          </Text>
        )}
    </>
  );

  const objectivesEl = (
    <>
        <Text style={[styles.section, split && styles.sectionFirst]}>Season {state.currentSeason} objectives · {difficultyOf(state).label}</Text>
        <View style={styles.card}>
          {objectives.map((o, i) => (
            <View key={o.id}>
              <ObjectiveRow o={o} />
              {!o.main && !locked && (
                <TouchableOpacity testID={`swap-objective-${i}`} style={styles.swapBtn} onPress={() => setSwapIndex(swapIndex === i ? null : i)}>
                  <Ionicons name="swap-horizontal" size={13} color={theme.colors.accent} />
                  <Text style={styles.swapText}>{swapIndex === i ? "Cancel" : "Negotiate a different objective"}</Text>
                </TouchableOpacity>
              )}
              {swapIndex === i &&
                alternatives.map((alt, ai) => (
                  <TouchableOpacity
                    key={alt.id}
                    testID={`alt-objective-${ai}`}
                    style={styles.altRow}
                    onPress={() => {
                      dispatch({ type: gameActions.SWAP_OBJECTIVE, payload: { index: i, altIndex: ai } });
                      setSwapIndex(null);
                    }}
                  >
                    <Ionicons name={TYPE_ICON[alt.type] || "flag"} size={14} color={theme.colors.textSecondary} />
                    <Text style={styles.altLabel}>{alt.label}</Text>
                    <Text style={styles.altReward}>{objectiveRewardText(alt)}</Text>
                  </TouchableOpacity>
                ))}
            </View>
          ))}
          {objectives.length === 0 && <Text style={styles.dim}>The board will set objectives at the start of the season.</Text>}
        </View>
        <Text style={styles.dim}>
          {locked
            ? "Objectives are locked once the season is under way. Bonuses are paid when you end the season."
            : `You can renegotiate the ${objectives.filter((o) => !o.main).length === 2 ? "two " : ""}secondary objectives until your first league match.`}{" "}
          {(() => {
            const mains = objectives.filter((o) => o.main).length;
            const D = difficultyOf(state);
            const up = Math.round(10 * D.trustUp);
            const down = Math.round(15 * D.trustDown);
            return mains > 1
              ? `Missing the league objective costs ${down}% board confidence and meeting it adds ${up}%; the other main objectives cost ${Math.round(8 * D.trustDown)}% or add ${Math.round(5 * D.trustUp)}% each.`
              : `Missing the main objective costs ${down}% board confidence; meeting it adds ${up}%.`;
          })()}
        </Text>
    </>
  );

  const reviewEl = (
    <>
        {review && (
          <>
            <Text style={styles.section}>Last season (Season {review.season})</Text>
            <View style={styles.card}>
              {review.objectives.map((o, i) => (
                <View key={i} style={styles.reviewRow}>
                  <Ionicons name={o.achieved ? "checkmark-circle" : "close-circle"} size={16} color={o.achieved ? "#22C55E" : "#F0526B"} />
                  <Text style={styles.reviewLabel} numberOfLines={2}>{o.label}</Text>
                  <Text style={styles.reviewAmt}>{o.payout ? `+${formatBonus(o.payout)}` : "—"}</Text>
                </View>
              ))}
              <Text style={[styles.dim, { marginTop: 6 }]}>Total season bonuses (objectives + awards): {formatBonus(review.bonus)}</Text>
            </View>
          </>
        )}
    </>
  );

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={compact ? 18 : 22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, compact && styles.titleCompact]}>Board Objectives</Text>
        <View style={{ width: compact ? 32 : 40 }} />
      </View>
      {split ? (
        // Split screen (a phone on its side, a tablet): this season's objectives | the board and last season
        <SplitPanes
          testID="objectives-split"
          leftFlex={1.15}
          left={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>{objectivesEl}</ScrollView>}
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
              {summaryEl}
              {reviewEl}
            </ScrollView>
          }
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          {summaryEl}
          {objectivesEl}
          {reviewEl}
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
  iconBtnCompact: { width: 32, height: 32, borderRadius: 16 },
  titleCompact: { fontSize: 17 },
  content: { padding: 14, paddingBottom: 40 },
  sectionFirst: { marginTop: 0 },
  summary: { flexDirection: "row", gap: 8 },
  reviewBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: "rgba(240,82,107,0.1)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(240,82,107,0.4)" },
  reviewText: { flex: 1, fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary },
  sumItem: { flex: 1, padding: 10, borderRadius: 12, alignItems: "center", backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  sumVal: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  sumLabel: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2, textAlign: "center" },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 18, marginBottom: 8 },
  card: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  objRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  objIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  mainTag: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: theme.colors.gold },
  mainTagText: { fontSize: 8, fontWeight: "900", color: "#1A1200", letterSpacing: 0.5 },
  objLabel: { flexShrink: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  objMeta: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  track: { height: 4, borderRadius: 2, marginTop: 6, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 2 },
  reward: { fontSize: 13, fontWeight: "900" },
  rewardSub: { fontSize: 9, color: theme.colors.textTertiary, marginTop: 1 },
  swapBtn: { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: 44, marginBottom: 6 },
  swapText: { fontSize: 11, fontWeight: "700", color: theme.colors.accent },
  altRow: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 44, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, marginBottom: 4, backgroundColor: theme.colors.surfaceSecondary },
  altLabel: { flex: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  altReward: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16, marginTop: 8 },
  reviewRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  reviewLabel: { flex: 1, fontSize: 12, color: theme.colors.textPrimary },
  reviewAmt: { fontSize: 12, fontWeight: "800", color: "#22C55E" },
});
