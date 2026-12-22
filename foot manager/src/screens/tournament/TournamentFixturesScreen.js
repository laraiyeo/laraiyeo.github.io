/**
 * TournamentFixturesScreen — the Fixtures tab during a summer tournament:
 * every round (group matchdays, then the knockout rounds), ours first, with
 * results; "Ours" / "All" filter. Played matches open their match report.
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../../utils/useScreenSize";
import SplitPanes from "../../components/SplitPanes";
import { useGame } from "../../context/GameContext";
import { theme } from "../../styles/theme";
import SideMark from "../../components/tournament/SideMark";
import { teamOfT } from "./TournamentHomeScreen";
import { groupLetter } from "../../utils/tournaments";
import TournamentWaiting from "./TournamentWaiting";

export default function TournamentFixturesScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const T = state.tournament;
  const [scope, setScope] = useState("mine");
  const teamOf = useMemo(() => (T ? teamOfT(T) : () => null), [T]);
  const rounds = useMemo(() => {
    if (!T) return [];
    const mine = (m) => m.homeTeam === T.userId || m.awayTeam === T.userId;
    return (T.rounds || [])
      .map((r) => ({
        ...r,
        matches: (T.matches || [])
          .filter((m) => m.week === r.n && (scope === "all" || mine(m)))
          .sort((a, b) => (mine(b) ? 1 : 0) - (mine(a) ? 1 : 0) || (a.group ?? 0) - (b.group ?? 0) || (a.tie ?? 0) - (b.tie ?? 0)),
      }))
      .filter((r) => r.matches.length);
  }, [T, scope]);
  if (!T || T.phase === "pick" || T.phase === "squad") return <TournamentWaiting navigation={navigation} what="fixtures" />;
  const clubs = T.kind === "clubs";

  const chipsEl = (
    <View style={[styles.chips, compact && styles.chipsInline]}>
      {[
        ["mine", "Ours"],
        ["all", "All matches"],
      ].map(([id, label]) => (
        <TouchableOpacity key={id} onPress={() => setScope(id)} style={[styles.chip, scope === id && styles.chipOn]} testID={`fixtures-${id}`}>
          <Text style={[styles.chipText, scope === id && styles.chipTextOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
  // One round's card (its matches, ours first)
  const roundEl = (r) => (
    <View key={r.n} style={{ marginBottom: 14 }}>
      <Text style={[styles.round, r.n === T.round && T.phase === "play" && { color: theme.colors.accent }]}>{r.name}</Text>
      <View style={styles.card}>
        {r.matches.map((m) => {
          const home = teamOf(m.homeTeam);
          const away = teamOf(m.awayTeam);
          const mine = m.homeTeam === T.userId || m.awayTeam === T.userId;
          const go = () => (m.played ? navigation.navigate("MatchDetail", { matchId: m.id }) : mine && m.week === T.round ? navigation.navigate("MatchDay", { matchId: m.id, tournament: true }) : null);
          return (
            <TouchableOpacity key={m.id} style={[styles.row, mine && styles.rowMine]} onPress={go} activeOpacity={0.75} testID={`tfix-${m.id}`}>
              <Text style={styles.when} numberOfLines={1}>
                {m.stage === "group" ? `Grp ${groupLetter(m.group)}` : m.dateLabel?.split(" ").slice(0, 2).join(" ")}
              </Text>
              <Text style={[styles.team, { textAlign: "right" }]} numberOfLines={1}>{home?.name}</Text>
              <SideMark side={home} clubs={clubs} size={18} />
              <Text style={styles.score}>{m.played ? `${m.homeScore}-${m.awayScore}` : "v"}</Text>
              <SideMark side={away} clubs={clubs} size={18} />
              <Text style={styles.team} numberOfLines={1}>
                {away?.name}
                {m.shootout ? ` (${m.shootout.home}-${m.shootout.away}p)` : ""}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
  const emptyEl = rounds.length === 0 && <Text style={styles.empty}>No more matches for us — switch to "All matches" to follow the rest.</Text>;
  // A wide screen: the group stage and the knockout rounds side by side (once there are both)
  const groupRounds = rounds.filter((r) => r.stage === "group");
  const koRounds = rounds.filter((r) => r.stage !== "group");
  const twoCols = split && groupRounds.length > 0 && koRounds.length > 0;

  return (
    <View style={[styles.screen, { paddingTop: compact ? 0 : insets.top }]} testID="tournament-fixtures">
      {/* (a phone on its side: one slim row: title · tournament · chips) */}
      <View style={[styles.header, compact && styles.headerCompact, compact && { paddingTop: headerTop }, headerEdge]}>
        <Text style={[styles.title, compact && styles.titleCompact]}>Fixtures</Text>
        <Text style={[styles.sub, compact && styles.subInline]} numberOfLines={1}>{T.name}</Text>
        {chipsEl}
      </View>
      {twoCols ? (
        <SplitPanes
          testID="tfix-split"
          left={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 24 }}>{groupRounds.map(roundEl)}</ScrollView>}
          right={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 24 }}>{koRounds.map(roundEl)}</ScrollView>}
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 24 }}>
          {emptyEl}
          {rounds.map(roundEl)}
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  screen: { flex: 1, backgroundColor: theme.colors.primary },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 },
  title: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary },
  sub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  chips: { flexDirection: "row", gap: 8, marginTop: 10 },
  // A phone on its side: one slim header row
  headerCompact: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 6 },
  titleCompact: { fontSize: 18 },
  subInline: { flex: 1, marginTop: 0 },
  chipsInline: { marginTop: 0 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  chipOn: { backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  empty: { fontSize: 13, color: theme.colors.textTertiary, textAlign: "center", marginTop: 20 },
  round: { fontSize: 12, fontWeight: "900", letterSpacing: 0.8, textTransform: "uppercase", color: theme.colors.textTertiary, marginBottom: 6 },
  card: { borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  rowMine: { backgroundColor: theme.colors.goldSoft },
  when: { width: 48, fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary },
  team: { flex: 1, fontSize: 12.5, fontWeight: "700", color: theme.colors.textPrimary },
  score: { width: 38, textAlign: "center", fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
});
