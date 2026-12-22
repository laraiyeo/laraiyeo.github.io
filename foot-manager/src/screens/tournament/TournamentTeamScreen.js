/**
 * TournamentTeamScreen — the Club tab during a summer tournament: the 22 the
 * manager named (club, fitness, bans, tournament goals), tactics, and the
 * tournament's roll of honour.
 */
import React, { useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize } from "../../utils/useScreenSize";
import SplitPanes from "../../components/SplitPanes";
import { useGame } from "../../context/GameContext";
import { theme } from "../../styles/theme";
import { PlayerFace } from "../../components/UI";
import SideMark from "../../components/tournament/SideMark";
import { rollOfHonour } from "../../utils/tournaments";
import TournamentWaiting from "./TournamentWaiting";

const POS_ORDER = { GK: 0, DEF: 1, MID: 2, FWD: 3 };

export default function TournamentTeamScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { split } = useScreenSize();
  const T = state.tournament;
  const team = T?.teams?.find((t) => t.id === T.userId);
  const roll = useMemo(() => (T ? rollOfHonour(state, T.key).slice(0, 6) : []), [state, T?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!T || !team) return <TournamentWaiting navigation={navigation} what="team" />;
  const clubs = T.kind === "clubs";
  const players = [...team.players].sort((a, b) => (POS_ORDER[a.position] ?? 4) - (POS_ORDER[b.position] ?? 4) || (b.overall || 0) - (a.overall || 0));
  const avg = Math.round(players.reduce((s, p) => s + (p.overall || 0), 0) / Math.max(1, players.length));
  const fromClub = players.filter((p) => (state.teams || []).some((t) => t.id === state.playerTeam && t.players.some((q) => q.id === p.id))).length;

  // The side and its links, the squad, past winners: one scroll on a phone; on a
  // wide screen the squad has its own column
  const topEl = (
    <>
      <View style={styles.head}>
        <SideMark side={{ ...team, nation: team.nation }} clubs={clubs} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{team.name}</Text>
          <Text style={styles.sub}>
            {T.name} · {players.length} players · OVR {avg}
            {fromClub ? ` · ${fromClub} from your club` : ""}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.action} onPress={() => navigation.navigate("Tactics")} testID="tournament-tactics">
          <Ionicons name="git-network-outline" size={18} color={theme.colors.accent} />
          <Text style={styles.actionText}>Tactics · {team.formation || "4-3-3"}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.action} onPress={() => navigation.navigate("Squad")} testID="tournament-lineup">
          <Ionicons name="people-outline" size={18} color={theme.colors.accent} />
          <Text style={styles.actionText}>Line-up</Text>
        </TouchableOpacity>
      </View>
      <TouchableOpacity style={[styles.action, { marginTop: 10 }]} onPress={() => navigation.navigate("TournamentStats")} testID="tournament-stats-link">
        <Ionicons name="stats-chart" size={18} color={theme.colors.accent} />
        <Text style={[styles.actionText, { flex: 1 }]}>Player stats</Text>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
      </TouchableOpacity>
    </>
  );
  const squadEl = (
    <>
      <Text style={styles.section}>The squad</Text>
      <View style={styles.card}>
        {players.map((p) => {
          const st = T.stats?.[String(p.id)];
          const out = p.injured > 0 ? "INJ" : p.suspended > 0 ? "BAN" : null;
          return (
            <TouchableOpacity
              key={p.id}
              style={styles.row}
              onPress={() => navigation.navigate("PlayerDetail", { player: p, team, tournament: true })}
              testID={`tplayer-${p.id}`}
            >
              <View style={[styles.pos, { backgroundColor: theme.getPositionColor ? theme.alpha(theme.getPositionColor(p.position), 0.18) : theme.colors.surfaceSecondary }]}>
                <Text style={[styles.posText, { color: theme.getPositionColor ? theme.getPositionColor(p.position) : theme.colors.textPrimary }]}>{p.position}</Text>
              </View>
              <PlayerFace name={p.name} playerId={p.id} size={30} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.club} numberOfLines={1}>
                  {p.club || "—"} · {p.age}
                </Text>
              </View>
              {out && <Text style={styles.out}>{out}</Text>}
              {st && st.ap > 0 ? (
                <Text style={styles.stat} testID={`tplayer-stat-${p.id}`}>
                  {st.ap}ap{st.g ? ` · ${st.g}g` : ""}
                  {st.a ? ` · ${st.a}a` : ""} · {(st.rs / st.ap).toFixed(1)}
                </Text>
              ) : null}
              <Text style={[styles.ovr, { color: theme.getOverallColor ? theme.getOverallColor(p.overall) : theme.colors.textPrimary }]}>{p.overall}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );
  const winnersEl = (
    <>
      <Text style={styles.section}>Past winners</Text>
      <View style={styles.card}>
        {roll.map((h) => (
          <View key={`${h.year}`} style={styles.row}>
            <Text style={styles.year}>{h.year}</Text>
            <SideMark side={h.winner} clubs={clubs} size={18} />
            <Text style={styles.name} numberOfLines={1}>{h.winner.name}</Text>
            {h.managed && <Ionicons name="person" size={12} color={theme.colors.gold} />}
          </View>
        ))}
        <TouchableOpacity style={[styles.row, { borderBottomWidth: 0 }]} onPress={() => navigation.navigate("TournamentHistory", { key: T.key })} testID="tournament-history-link">
          <Text style={[styles.name, { color: theme.colors.accent }]}>All tournaments' winners</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
        </TouchableOpacity>
      </View>
    </>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID="tournament-team">
      {split ? (
        <SplitPanes
          testID="tteam-split"
          left={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 28 }}>
              {topEl}
              {winnersEl}
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 28 }}>
              {squadEl}
            </ScrollView>
          }
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 28 }}>
          {topEl}

          {squadEl}

          {winnersEl}
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  screen: { flex: 1, backgroundColor: theme.colors.primary },
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary },
  sub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  actions: { flexDirection: "row", gap: 10, marginTop: 12 },
  action: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 12, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  actionText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  section: { fontSize: 12, fontWeight: "900", letterSpacing: 0.8, textTransform: "uppercase", color: theme.colors.textTertiary, marginTop: 18, marginBottom: 8 },
  card: { borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  pos: { width: 36, paddingVertical: 3, borderRadius: 6, alignItems: "center" },
  posText: { fontSize: 10, fontWeight: "900" },
  name: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  club: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 1 },
  out: { fontSize: 10, fontWeight: "900", color: theme.colors.rose },
  stat: { fontSize: 11, color: theme.colors.textSecondary },
  ovr: { width: 26, textAlign: "right", fontSize: 15, fontWeight: "900" },
  year: { width: 40, fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
});
