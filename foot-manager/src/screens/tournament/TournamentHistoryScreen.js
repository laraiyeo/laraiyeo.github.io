/**
 * TournamentHistoryScreen — past winners of every summer tournament: the
 * career's editions (the ones the manager led marked, with his result and the
 * awards) and the real history before them. Also "Your tournaments" and the
 * summers coming up.
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../../utils/useScreenSize";
import SplitPanes from "../../components/SplitPanes";
import { useGame } from "../../context/GameContext";
import { theme } from "../../styles/theme";
import { HeaderBackButton } from "../../components/BackButton";
import SideMark from "../../components/tournament/SideMark";
import { TOURNAMENTS, TOURNAMENT_ORDER } from "../../data/tournamentData";
import { rollOfHonour, tournamentName, upcomingSummers, TOURNAMENT_AWARD_DEFS } from "../../utils/tournaments";

export default function TournamentHistoryScreen({ navigation, route }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const rn = state.realNames !== false;
  const [key, setKey] = useState(route?.params?.key && TOURNAMENTS[route.params.key] ? route.params.key : "WC");
  const [open, setOpen] = useState(null);
  const roll = useMemo(() => rollOfHonour(state, key), [state, key]);
  const mine = (state.tournamentHistory || []).filter((h) => h.managed).sort((a, b) => b.year - a.year);
  const upcoming = useMemo(() => upcomingSummers(state.currentSeason || 1, 3), [state.currentSeason]);
  const clubs = TOURNAMENTS[key].kind === "clubs";
  const titles = useMemo(() => {
    const n = {};
    for (const h of roll) n[h.winner.name] = (n[h.winner.name] || 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [roll]);

  // An edition's details (awards, scorers, the knockout rounds): opened under
  // its row, or on a wide screen beside the list
  const detailOf = (h) => (
    <View style={styles.detail}>
      {h.managed && h.userTeam && (
        <Text style={styles.detailLine}>
          You led {h.userTeam.name}: {h.userResult}
        </Text>
      )}
      {(h.awards || []).map((a) => {
        const d = TOURNAMENT_AWARD_DEFS[a.key];
        return (
          <View key={a.key} style={styles.awardRow}>
            <Ionicons name={d.icon} size={14} color={d.color} />
            <Text style={styles.awardName}>{d.name}</Text>
            <Text style={styles.awardWho} numberOfLines={1}>
              {a.name} ({a.teamName})
            </Text>
          </View>
        );
      })}
      {(h.topScorers || []).length > 0 && (
        <Text style={[styles.detailLine, { marginTop: 6 }]} numberOfLines={2} testID={`history-scorers-${h.year}`}>
          Top scorers: {h.topScorers.slice(0, 3).map((x) => `${x.name} (${x.team}) ${x.g}`).join(" · ")}
        </Text>
      )}
      {/* The knockout rounds with their scores (every edition played since the full simulation) */}
      {(h.ko || [])
        .slice()
        .reverse()
        .map((r) => (
          <View key={r.name} style={{ marginTop: 6 }} testID={`history-ko-${h.year}-${r.name}`}>
            <Text style={[styles.detailLine, { fontWeight: "800" }]}>{r.name}</Text>
            {r.ties.map(([a, b, x, y, pens], i) => (
              <Text key={i} style={styles.dimSmall} numberOfLines={1}>
                {a} {x}-{y} {b}
                {pens ? ` (${pens[0]}-${pens[1]} pens)` : ""}
              </Text>
            ))}
          </View>
        ))}
    </View>
  );
  const mineEl = (
    <>
      {key === "WC" && (mine.length > 0 || upcoming.length > 0) && (
        <View style={styles.card}>
          {mine.length > 0 && <Text style={styles.cardTitle}>Your tournaments</Text>}
          {mine.map((h) => (
            <View key={h.id} style={styles.row}>
              <Text style={styles.year}>{h.year}</Text>
              <SideMark side={h.userTeam} clubs={h.kind === "clubs"} size={18} />
              <Text style={styles.name} numberOfLines={1}>
                {h.userTeam?.name} <Text style={styles.dim}>· {h.name}</Text>
              </Text>
              <Text style={[styles.result, h.userResult === "Winners" && { color: theme.colors.gold }]}>{h.userResult}</Text>
            </View>
          ))}
          <Text style={styles.cardTitle}>Coming up</Text>
          {upcoming.map((u) => (
            <View key={u.year} style={styles.row}>
              <Text style={styles.year}>{u.year}</Text>
              <Text style={styles.name} numberOfLines={2}>
                {u.keys.length ? u.keys.map((k) => tournamentName(k, u.year, rn, true)).join(" · ") : "No tournament"}
              </Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
  const summaryEl = (
    <View style={styles.summary}>
      <Text style={styles.summaryTitle}>{tournamentName(key, 0, rn).replace(/\s*0$/, "")}</Text>
      <Text style={styles.summarySub}>
        {TOURNAMENTS[key].field} {clubs ? "clubs" : "nations"} · most titles{roll.length ? ` since ${roll[roll.length - 1].year}` : ""}: {titles.map(([n, c]) => `${n} ${c}`).join(", ") || "—"}
      </Text>
    </View>
  );
  const openRow = split ? roll.find((h) => open === `${key}_${h.year}`) : null;
  const rollEl = (
    <View style={styles.card}>
      {roll.map((h) => {
        const isOpen = open === `${key}_${h.year}`;
        const canOpen = !h.real && ((h.awards || []).length || h.userTeam || (h.ko || []).length);
        return (
          <View key={h.year}>
            <TouchableOpacity activeOpacity={canOpen ? 0.7 : 1} onPress={() => canOpen && setOpen(isOpen ? null : `${key}_${h.year}`)} style={[styles.row, split && isOpen && styles.rowOpen]} testID={`history-row-${h.year}`}>
              <Text style={styles.year}>{h.year}</Text>
              <SideMark side={h.winner} clubs={clubs} size={20} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{h.winner.name}</Text>
                <Text style={styles.dimSmall} numberOfLines={1}>
                  v {h.runnerUp?.name}
                  {h.score ? ` · ${h.score}` : ""}
                  {h.hosts?.length ? ` · ${h.hosts.join(", ")}` : ""}
                </Text>
              </View>
              {h.managed && (
                <View style={styles.youTag}>
                  <Ionicons name="person" size={10} color={theme.colors.gold} />
                  <Text style={styles.youText}>{h.userResult}</Text>
                </View>
              )}
              {canOpen ? <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={14} color={theme.colors.textTertiary} /> : null}
            </TouchableOpacity>
            {isOpen && !split && detailOf(h)}
          </View>
        );
      })}
    </View>
  );
  const chipsEl = (
    <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, compact && styles.chipsInline]} style={compact ? styles.chipStripInline : { flexGrow: 0 }}>
      {TOURNAMENT_ORDER.map((k) => (
        <TouchableOpacity key={k} onPress={() => setKey(k)} style={[styles.chip, k === key && styles.chipOn]} testID={`history-${k}`}>
          <Text style={[styles.chipText, k === key && styles.chipTextOn]}>{tournamentName(k, 0, rn, true).replace(/\s*0$/, "")}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  return (
    <View style={[styles.screen, { paddingTop: compact ? 0 : insets.top }]} testID="tournament-history">
      {/* (a phone on its side: one slim row: back · title · the tournaments) */}
      <View style={[styles.header, compact && { paddingTop: headerTop }, headerEdge]}>
        <HeaderBackButton navigation={navigation} />
        <View style={compact ? null : { flex: 1 }}>
          <Text style={[styles.title, compact && styles.titleCompact]}>Past winners</Text>
          {!compact && <Text style={styles.sub}>World Cup, continental championships, Club World Cup</Text>}
        </View>
        {compact && chipsEl}
      </View>
      {!compact && chipsEl}
      {split ? (
        <SplitPanes
          testID="history-split"
          left={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 28 }}>
              {summaryEl}
              {rollEl}
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 28 }}>
              {openRow ? (
                <View style={[styles.card, { paddingVertical: 4 }]} testID="history-pane-open">
                  <Text style={styles.cardTitle}>
                    {openRow.year} · {openRow.winner.name}
                  </Text>
                  {detailOf(openRow)}
                </View>
              ) : (
                <Text style={styles.paneHint}>Tap a year the career played to see its awards, scorers and knockout rounds here.</Text>
              )}
              {mineEl}
            </ScrollView>
          }
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 28 }}>
          {mineEl}

          {summaryEl}

          {rollEl}
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  screen: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6 },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary },
  // A phone on its side: the tournaments in the header row
  titleCompact: { fontSize: 18 },
  chipStripInline: { flex: 1 },
  chipsInline: { paddingVertical: 0, alignItems: "center" },
  // A wide screen: the open edition beside the list
  rowOpen: { backgroundColor: theme.colors.surfaceSecondary },
  paneHint: { fontSize: 12, color: theme.colors.textTertiary, textAlign: "center", marginVertical: 16, lineHeight: 17 },
  sub: { fontSize: 12, color: theme.colors.textSecondary },
  chips: { gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  chipOn: { backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  card: { borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder, overflow: "hidden", marginBottom: 14 },
  cardTitle: { fontSize: 11, fontWeight: "900", letterSpacing: 0.8, textTransform: "uppercase", color: theme.colors.textTertiary, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  year: { width: 40, fontSize: 12, fontWeight: "900", color: theme.colors.textSecondary },
  name: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  dim: { color: theme.colors.textTertiary, fontWeight: "600" },
  dimSmall: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 1 },
  result: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  summary: { marginBottom: 10 },
  summaryTitle: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  summarySub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  youTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: theme.colors.goldSoft },
  youText: { fontSize: 10, fontWeight: "800", color: theme.colors.gold },
  detail: { paddingHorizontal: 14, paddingVertical: 10, gap: 6, backgroundColor: theme.colors.surfaceSecondary },
  detailLine: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  awardRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  awardName: { width: 120, fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  awardWho: { flex: 1, fontSize: 12, color: theme.colors.textSecondary },
});
