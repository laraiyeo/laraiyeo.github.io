/**
 * TournamentStatsScreen — player stats of the summer tournament on now
 * (state.tournament.stats): leaderboards for goals, assists, average rating,
 * clean sheets, player of the match and cards, for every side or just the
 * manager's squad. A row opens the player (tournament-scoped PlayerDetail).
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../../utils/useScreenSize";
import { useGame } from "../../context/GameContext";
import { theme } from "../../styles/theme";
import SideMark from "../../components/tournament/SideMark";
import { teamOfT } from "./TournamentHomeScreen";
import { STAT_BOARDS, boardRows, minRatedApps } from "../../utils/intlStats";

const str = (v) => (v == null ? "" : String(v));

export default function TournamentStatsScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { compact, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const T = state.tournament;
  const [board, setBoard] = useState("g");
  const [mine, setMine] = useState(false);
  const teamOf = useMemo(() => (T ? teamOfT(T) : () => null), [T]);
  const rows = useMemo(() => boardRows(T, board, { mine }), [T, board, mine]);
  const def = STAT_BOARDS.find((b) => b.key === board);
  const clubs = T?.kind === "clubs";
  const played = (T?.matches || []).filter((m) => m.played).length;

  const open = (r) => {
    const team = (T.teams || []).find((t) => t.id === r.t);
    const player = team?.players.find((p) => str(p.id) === str(r.id));
    if (player) navigation.navigate("PlayerDetail", { player, team, tournament: true });
  };

  // The boards and the all / my squad switch: under the title, or (a phone on
  // its side) all in one slim row with it
  const tabsEl = (
    <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={styles.tabStrip} contentContainerStyle={[styles.tabs, compact && styles.tabsInline]} testID="tstats-tabs">
      {STAT_BOARDS.map((b) => (
        <TouchableOpacity key={b.key} onPress={() => setBoard(b.key)} style={[styles.tab, board === b.key && styles.tabOn]} testID={`tstats-tab-${b.key}`}>
          <Text style={[styles.tabText, board === b.key && styles.tabTextOn]}>{b.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
  const toggleEl = (
    <View style={[styles.toggle, compact && styles.toggleInline]}>
      {[
        [false, "All players"],
        [true, "My squad"],
      ].map(([v, label]) => (
        <TouchableOpacity key={label} onPress={() => setMine(v)} style={[styles.toggleBtn, compact && styles.toggleBtnCompact, mine === v && styles.toggleOn]} testID={v ? "tstats-mine" : "tstats-all"}>
          <Text style={[styles.toggleText, mine === v && styles.toggleTextOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: compact ? 0 : insets.top }]} testID="tournament-stats">
      <View style={[styles.header, compact && styles.headerCompact, compact && { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} testID="tstats-back" hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={compact ? styles.titleWrapCompact : { flex: 1 }}>
          <Text style={[styles.title, compact && styles.titleCompact]}>Player stats</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {T ? `${T.name} · ${played} match${played === 1 ? "" : "es"} played` : "No tournament on"}
          </Text>
        </View>
        {compact && <View style={styles.tabStripInline}>{tabsEl}</View>}
        {compact && toggleEl}
      </View>

      {/* (never shrinks: a long list below must not squash the tabs) */}
      {!compact && tabsEl}

      {!compact && toggleEl}

      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 28 + insets.bottom }}>
        {board === "rtg" && rows.length > 0 && (
          <Text style={styles.note}>At least {minRatedApps(Object.values(T.stats || {}).filter((r) => !mine || r.t === T.userId))} appearance(s) to be rated.</Text>
        )}
        <View style={styles.card} testID="tstats-list">
          {rows.length === 0 && <Text style={styles.empty}>{played ? "Nobody yet." : "No matches played yet."}</Text>}
          {rows.map((r, i) => {
            const side = teamOf(r.t);
            const me = r.t === T.userId;
            return (
              <TouchableOpacity key={r.id} style={[styles.row, i === rows.length - 1 && { borderBottomWidth: 0 }]} onPress={() => open(r)} testID={`tstats-row-${r.id}`}>
                <Text style={styles.rank}>{i + 1}</Text>
                <SideMark side={side} clubs={clubs} size={20} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.name, me && { color: theme.colors.gold }]} numberOfLines={1}>
                    {r.n}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {r.pos ? `${r.pos} · ` : ""}
                    {side?.short || side?.name || ""} · {def.sub(r)}
                  </Text>
                </View>
                <Text style={styles.value}>{def.show(r)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = trackStyles({
  screen: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 10 },
  back: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary },
  sub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 },
  // A phone on its side: back · title · boards · all/mine in one slim row
  headerCompact: { paddingTop: 0, paddingBottom: 6 },
  titleWrapCompact: { maxWidth: 200, flexShrink: 1 },
  titleCompact: { fontSize: 17 },
  tabStripInline: { flex: 1, minWidth: 0 },
  tabsInline: { paddingHorizontal: 4, paddingBottom: 0 },
  toggleInline: { marginHorizontal: 0, marginBottom: 0, width: 190 },
  toggleBtnCompact: { paddingVertical: 5 },
  tabStrip: { flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: 14, gap: 8, paddingBottom: 8, alignItems: "center" },
  tab: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  tabOn: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
  tabText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  tabTextOn: { color: "#FFFFFF" },
  toggle: { flexShrink: 0, flexDirection: "row", marginHorizontal: 14, marginBottom: 10, padding: 3, borderRadius: 12, backgroundColor: theme.colors.surface },
  toggleBtn: { flex: 1, alignItems: "center", paddingVertical: 7, borderRadius: 10 },
  toggleOn: { backgroundColor: theme.colors.surfaceSecondary },
  toggleText: { fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary },
  toggleTextOn: { color: theme.colors.textPrimary },
  note: { fontSize: 11, color: theme.colors.textTertiary, marginBottom: 6 },
  card: { borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  empty: { padding: 16, fontSize: 13, color: theme.colors.textTertiary, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  rank: { width: 20, fontSize: 12, fontWeight: "900", color: theme.colors.textTertiary, textAlign: "center" },
  name: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  meta: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 1 },
  value: { minWidth: 40, textAlign: "right", fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
});
