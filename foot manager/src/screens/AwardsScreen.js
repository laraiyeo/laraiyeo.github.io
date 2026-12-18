import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { AWARD_DEFS, AWARD_ORDER, AWARD_PLACES, GOLDEN_BALL_RULES, awardStarsStale, computeSeasonAwards, defaultAwardsSeason } from "../utils/awards";
import { ensureAwardStars } from "../utils/worldFlow";

// Gold, silver, bronze: only the podium is awarded
const MEDAL = ["#FFD23F", "#C9D2E3", "#D08A4A"];

// Awards whose order comes from a blended score (not just the stat on show):
// the row shows that score, so the list reads in order. Mirrors computeSeasonAwards.
export const AWARD_RANKED_BY = {
  bestDefender: "Ranked by score: average rating + 0.05 × tackles & interceptions per game",
  youngPlayer: "Ranked by score: average rating + 0.8 × (goals + assists) per game",
};
export const awardScoreUnit = (k) => (k === "goldenBall" ? "PTS" : AWARD_RANKED_BY[k] ? "SCORE" : null);

export default function AwardsScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const history = state.awardsHistory || [];
  // The Golden Ball race includes the stars of every European league
  const starsSeason = state.world?.stars?.season;
  const starsVersion = state.world?.stars?.v || 1;
  const worldSeason = state.world?.season;
  useEffect(() => {
    if (awardStarsStale(state.world)) ensureAwardStars(state, dispatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [starsSeason, starsVersion, worldSeason, !!state.world]);
  // Newest first: the live race, then finished seasons from the latest back
  const pastSeasons = useMemo(
    () => [...history].filter((h) => h && h.season != null).sort((a, b) => Number(b.season) - Number(a.season)),
    [history],
  );
  const seasons = [
    { key: "live", label: `Season ${state.currentSeason} race` },
    ...pastSeasons.map((h) => ({ key: String(h.season), label: `Season ${h.season}` })),
  ];
  const liveAwards = useMemo(() => computeSeasonAwards(state), [state]);
  // Opens on the current season (or the latest finished one before it starts)
  const [sel, setSel] = useState(() => defaultAwardsSeason(state, liveAwards));
  const [showGbInfo, setShowGbInfo] = useState(false);
  const record = sel === "live" ? { awards: liveAwards } : pastSeasons.find((h) => String(h.season) === sel);
  const isWorld = !!state.world;

  // A Golden Ball entry can be a spell at a club he has since left: open him
  // wherever he plays now
  const openPlayer = (e) => {
    const has = (t) => (t.players || []).some((p) => String(p.id) === String(e.playerId));
    const team = state.teams.find((t) => String(t.id) === String(e.teamId) && has(t)) || state.teams.find((t) => !t.guest && has(t));
    const player = team?.players.find((p) => String(p.id) === String(e.playerId));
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
      {/* flexShrink 0: next to the tall list below, Yoga would otherwise squash this row and clip the chips.
          One season only (the live race): nothing to switch to, so no chips */}
      {seasons.length > 1 ? (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent}>
        {seasons.map((s) => (
          <TouchableOpacity key={s.key} testID={`awards-season-${s.key}`} style={[styles.chip, sel === s.key && styles.chipOn]} onPress={() => setSel(s.key)}>
            <Text style={[styles.chipText, sel === s.key && { color: theme.colors.accent }]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      ) : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, paddingBottom: 40 + insets.bottom }}>
        <Text style={styles.dim}>
          {sel === "live"
            ? "Live standings — awards are decided when you end the season. Only the top three of each award are honoured; clubs earn prize money for every player finishing 1st–3rd."
            : `${record?.leagueName || ""} awards. Winners gained value and potential.`}
          {" "}The Golden Ball judges each club spell on its own; the other awards count a player's whole season in the league (shown at his current club).
        </Text>
        {AWARD_ORDER.map((k) => {
          const def = AWARD_DEFS[k];
          // The podium only (seasons from older saves stored five places)
          const list = (record?.awards?.[k] || []).slice(0, AWARD_PLACES);
          const gb = k === "goldenBall";
          // Awards ranked by a blended score show that score (what decides the order) above the stats
          const scored = awardScoreUnit(k);
          return (
            <View key={k} style={styles.card} testID={`award-${k}`}>
              <View style={styles.cardHead}>
                <View style={[styles.awardIcon, { backgroundColor: theme.alpha(def.color, 0.15) }]}>
                  <Ionicons name={def.icon} size={16} color={def.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.awardName}>{def.name}</Text>
                  <Text style={styles.dim}>
                    {gb
                      ? `${isWorld ? "Best player in Europe's leagues" : def.short} · per club`
                      : `${def.short} · whole season in the league`}
                  </Text>
                  {AWARD_RANKED_BY[k] ? (
                    <Text style={styles.dim} testID={`award-${k}-rankedby`}>
                      {AWARD_RANKED_BY[k]}
                    </Text>
                  ) : null}
                </View>
                {gb && (
                  <TouchableOpacity
                    testID="awards-gb-help"
                    style={styles.helpBtn}
                    onPress={() => setShowGbInfo(true)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="How the Golden Ball is decided"
                  >
                    <Text style={styles.helpText}>?</Text>
                  </TouchableOpacity>
                )}
              </View>
              {list.length === 0 && <Text style={styles.dim}>No contenders yet.</Text>}
              {list.map((e, i) => {
                const mine = e.teamId === state.playerTeam;
                return (
                  <TouchableOpacity key={`${e.playerId}_${e.teamId}_${i}`} style={[styles.row, i > 0 && styles.rowGap, mine && styles.rowMine]} onPress={() => openPlayer(e)}>
                    <Text style={[styles.rank, { color: MEDAL[i] }]}>{i + 1}</Text>
                    <PlayerFace name={e.name} faceUrl={e.faceUrl} playerId={e.playerId} size={i === 0 ? 34 : 28} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, i === 0 && { fontSize: 14 }]} numberOfLines={1}>
                        {e.name}
                      </Text>
                      <View style={styles.teamLine}>
                        <TeamBadge teamName={e.teamName} teamColor={e.teamColor} logoUrl={e.teamLogoUrl} size={14} />
                        <Text style={[styles.dim, { flexShrink: 1 }]} numberOfLines={1}>
                          {e.teamName}
                          {e.league ? ` · ${e.league}` : ""}
                        </Text>
                      </View>
                    </View>
                    {scored ? (
                      <View style={styles.gbValue}>
                        <Text style={styles.pts}>
                          {Number(e.value || 0).toFixed(2)} <Text style={styles.ptsUnit}>{scored}</Text>
                        </Text>
                        <Text style={styles.value} numberOfLines={1}>
                          {e.display}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.value}>{e.display}</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          );
        })}
      </ScrollView>

      <GoldenBallInfo visible={showGbInfo} onClose={() => setShowGbInfo(false)} isWorld={isWorld} />
    </View>
  );
}

/** How the Golden Ball is decided — mirrors computeSeasonAwards in utils/awards.js. */
function GoldenBallInfo({ visible, onClose, isWorld }) {
  const R = GOLDEN_BALL_RULES;
  const pctMin = Math.round(R.minAppsShare * 100);
  // A worked example: 7.20 average, 12 goals and 6 assists in 30 games
  const ex = { avg: 7.2, goals: 12, assists: 6, apps: 30 };
  const bonus = ((ex.goals + ex.assists * R.assistShare) / ex.apps) * R.goalWeight;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.sheetHead}>
            <View style={[styles.awardIcon, { backgroundColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.15) }]}>
              <Ionicons name="trophy" size={16} color={AWARD_DEFS.goldenBall.color} />
            </View>
            <Text style={[styles.awardName, { flex: 1 }]}>How the Golden Ball is won</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} testID="awards-gb-help-close">
              <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.p}>The player with the most Golden Ball points (PTS) at the end of the season wins. Only PTS decides the order; ties go to the higher average rating.</Text>

            <View style={styles.formula}>
              <Text style={styles.formulaText}>
                PTS = avg rating + {R.goalWeight} × (goals + {R.assistShare} × assists) ÷ apps
              </Text>
            </View>

            <InfoLine icon="stats-chart" title="Average match rating" text="The base of the score: his average rating over every match he played this season — league, domestic cup and European games all count." />
            <InfoLine icon="football" title="Goals" text={`Each goal per appearance is worth ${R.goalWeight} points. Scoring often matters more than scoring a lot in a few games.`} />
            <InfoLine icon="git-network" title="Assists" text={`An assist counts as ${R.assistShare} of a goal (${(R.goalWeight * R.assistShare).toFixed(2)} points per assist per appearance).`} />
            <InfoLine icon="shield-checkmark" title="Wins, clean sheets, tackles" text="Not counted directly — they only help through his match ratings, which rise with good team results and strong all-round games." />
            <InfoLine
              icon="calendar"
              title="Enough games"
              text={`To be in the race he must have played at least ${pctMin}% of the most appearances anyone in your league has made this season (and at least ${R.minApps} games) for one club.`}
            />
            <InfoLine
              icon="swap-horizontal"
              title="One entry per club"
              text={`The Golden Ball follows the club, not just the player. A player who moved mid-season is judged separately for each club he played for, using only the matches, goals and assists he made there, and can appear once for every club where he reached the appearance bar. Moving clubs never adds one spell's numbers to the other.`}
            />
            {isWorld ? (
              <InfoLine
                icon="globe"
                title="Who is in the pool"
                text={`Every European league in the game, every division: England, Spain, Germany, France, Italy, the Netherlands, Portugal, Belgium, Turkey and Scotland. Your players are only in it while your club plays in one of them. Stars of the other leagues get season figures from their quality and their club's results (points per game) in that league's table, and need ${pctMin}% of their club's games.`}
              />
            ) : (
              <InfoLine icon="globe" title="Who is in the pool" text="Every player in your league with enough games." />
            )}

            <Text style={styles.subHead}>Example</Text>
            <Text style={styles.p}>
              {`${ex.avg.toFixed(2)} average, ${ex.goals} goals and ${ex.assists} assists in ${ex.apps} games: ${ex.avg.toFixed(2)} + ${R.goalWeight} × (${ex.goals} + ${R.assistShare} × ${ex.assists}) ÷ ${ex.apps} = ${ex.avg.toFixed(2)} + ${bonus.toFixed(2)} = ${(ex.avg + bonus).toFixed(2)} PTS.`}
            </Text>

            <Text style={styles.subHead}>The other awards</Text>
            <Text style={styles.p}>Golden Boot, Playmaker, Golden Glove, Defender and Young Player of the Season are league awards: everything a player does in your league this season counts, even across a move to another club in the same league, and he is listed at his current club. Matches played in another league before joining never count towards them.</Text>

            <Text style={styles.subHead}>Rewards</Text>
            <Text style={styles.p}>The winner gains +1 overall, +2 potential and 10% in value, and becomes a star. Only the top three of each award are honoured, and every club with a player on the podium earns prize money (1st gets the most, then 2nd and 3rd).</Text>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const InfoLine = ({ icon, title, text }) => (
  <View style={styles.infoLine}>
    <View style={styles.infoIcon}>
      <Ionicons name={icon} size={14} color={theme.colors.accent} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.infoTitle}>{title}</Text>
      <Text style={styles.p}>{text}</Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  chips: { flexGrow: 0, flexShrink: 0 },
  chipsContent: { gap: 6, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center" },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, lineHeight: 15, fontWeight: "800", color: theme.colors.textSecondary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  card: { marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  awardIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  awardName: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  helpBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.14),
    borderWidth: 1,
    borderColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.5),
  },
  helpText: { fontSize: 14, lineHeight: 17, fontWeight: "900", color: AWARD_DEFS.goldenBall.color },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 6, borderRadius: 8 },
  rowGap: { marginTop: 4 },
  rowMine: { backgroundColor: theme.colors.accentSoft },
  rank: { width: 16, fontSize: 13, fontWeight: "900", textAlign: "center" },
  name: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary },
  teamLine: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  value: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary, maxWidth: 130, textAlign: "right" },
  gbValue: { alignItems: "flex-end", maxWidth: 140 },
  pts: { fontSize: 14, fontWeight: "900", color: AWARD_DEFS.goldenBall.color, marginBottom: 1 },
  ptsUnit: { fontSize: 9.5, fontWeight: "900", letterSpacing: 0.6 },

  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", alignItems: "center", padding: 20 },
  sheet: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "85%",
    backgroundColor: theme.colors.secondary,
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  closeBtn: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  p: { fontSize: 12, lineHeight: 18, color: theme.colors.textSecondary },
  formula: { marginVertical: 10, padding: 10, borderRadius: 10, backgroundColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.1), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(AWARD_DEFS.goldenBall.color, 0.4) },
  formulaText: { fontSize: 12.5, lineHeight: 18, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center" },
  infoLine: { flexDirection: "row", gap: 10, marginTop: 10 },
  infoIcon: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft, marginTop: 1 },
  infoTitle: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary, marginBottom: 1 },
  subHead: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 14, marginBottom: 4 },
});
