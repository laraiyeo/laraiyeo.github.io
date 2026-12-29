/**
 * AchievementsScreen.js — every achievement and how far along it is, your own
 * records, and the way to Game Center / Google Play Games.
 *
 * Works without either: the list is kept on the device
 * (services/achievementLog.js) and passed on when the player signs in.
 */
import React, { useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { useGame } from "../context/GameContext";
import { HeaderBackButton } from "../components/BackButton";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { devOn } from "../utils/developer";
import { ACHIEVEMENTS, ACHIEVEMENT_GROUPS, LEADERBOARDS, TOTAL_POINTS } from "../data/achievements";
import { progressOf } from "../utils/achievements";
import { useAchievements } from "../services/achievementLog";
import { SERVICE, openService, signIn, useGameServices } from "../services/gameServices";

const fmt = (n) => Math.round(n || 0).toLocaleString("en-US");
const day = (at) => new Date(at).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

function Bar({ share, color }) {
  return (
    <View style={styles.bar}>
      <View style={[styles.barFill, { width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

function Row({ a, best, at, first }) {
  const p = progressOf(a, best), done = !!at;
  return (
    <View style={[styles.row, !first && styles.line]} testID={`ach-${a.id}`} accessible accessibilityLabel={`${a.name}. ${done ? `Earned. ${a.done}` : a.how} ${a.points} points.`}>
      <View style={[styles.badge, done ? { backgroundColor: a.color } : styles.badgeOff]}>
        <Ionicons name={a.icon} size={20} color={done ? "#FFFFFF" : theme.colors.textTertiary} />
      </View>
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle}>{a.name}</Text>
        <Text style={styles.rowText}>{done ? a.done : a.how}</Text>
        {done ? (
          <Text style={styles.when}>Earned {day(at)}</Text>
        ) : a.goal > 1 && p.now > 0 ? (
          <View style={styles.progress}>
            <Bar share={p.share} color={a.color} />
            <Text style={styles.count}>{fmt(p.now)} of {fmt(a.goal)}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.points}>
        {done ? <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} /> : null}
        <Text style={[styles.pointsText, done && { color: theme.colors.success }]}>{a.points}</Text>
      </View>
    </View>
  );
}

const WHY = {
  settings: SERVICE === "Game Center" ? "Open the Settings app, tap Game Center and sign in there. Then come back to the game." : "Please try again.",
  unavailable: "This version of the app doesn't have it.",
  failed: `${SERVICE} can't be reached. Check your connection and try again.`,
};

/** Game Center or Google Play Games: signing in, and its own pages. */
function Service() {
  const { status, name } = useGameServices();
  const [busy, setBusy] = useState(null);
  if (status === "unavailable" || status === "idle") return null; // (the web, and builds without it)
  const run = async (what) => {
    setBusy(what);
    const r = what === "signIn" ? await signIn(true) : await openService(what);
    setBusy(null);
    if (!r.ok && WHY[r.reason]) Alert.alert(`${SERVICE} isn't open yet`, WHY[r.reason]);
  };
  const on = status === "in", waiting = busy === "signIn" || status === "signing";
  return (
    <View style={styles.card} testID="ach-service">
      <View style={styles.row}>
        <View style={[styles.badge, { backgroundColor: theme.alpha(theme.colors.accent, 0.15) }]}>
          <Ionicons name={on ? "checkmark" : "game-controller-outline"} size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.rowMain}>
          <Text style={styles.rowTitle}>{SERVICE}</Text>
          <Text style={styles.rowText}>{on ? (name ? `Signed in as ${name}` : "Signed in") : "Sign in to keep your achievements with your account and compare scores with friends."}</Text>
        </View>
        {on ? null : (
          <TouchableOpacity testID="ach-sign-in" style={styles.button} disabled={waiting} onPress={() => run("signIn")}>
            {waiting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Sign in</Text>}
          </TouchableOpacity>
        )}
      </View>
      {on ? (
        <View style={styles.pages}>
          {[["achievements", "Achievements"], ["leaderboards", "Leaderboards"]].map(([page, label]) => (
            <TouchableOpacity key={page} testID={`ach-open-${page}`} style={styles.page} disabled={!!busy} onPress={() => run(page)}>
              {busy === page ? <ActivityIndicator color={theme.colors.accent} /> : <Text style={styles.pageText}>{label}</Text>}
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Records({ best, points }) {
  const figures = { ...best, points };
  return (
    <>
      <Text style={styles.head}>Your records</Text>
      <View style={styles.card} testID="ach-records">
        {LEADERBOARDS.map((l, i) => {
          const v = Math.floor(figures[l.metric] || 0);
          return (
            <View key={l.id} style={[styles.record, i > 0 && styles.line]}>
              <Ionicons name={l.icon} size={17} color={l.color} />
              <Text style={styles.recordName}>{l.name}</Text>
              <Text style={styles.recordValue}>{v ? fmt(v) : "–"}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.small}>Your best in one career. These are also the leaderboards.</Text>
    </>
  );
}

export default function AchievementsScreen({ navigation }) {
  const { state } = useGame();
  const { best, got, points } = useAchievements();
  const { insets, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge();
  const [group, setGroup] = useState("all");
  const pad = { paddingBottom: insets.bottom + 32 };
  const earned = ACHIEVEMENTS.filter((a) => got[a.id]).length;
  // The nearest three that are under way (not the ratings: a player starts with most of one)
  const next = ACHIEVEMENTS.filter((a) => !got[a.id] && a.goal > 1 && a.metric !== "pOvr")
    .map((a) => ({ a, p: progressOf(a, best) }))
    .filter((x) => x.p.now > 0)
    .sort((x, y) => y.p.share - x.p.share)
    .slice(0, 3);
  const groups = ACHIEVEMENT_GROUPS.filter((g) => group === "all" || g.id === group);

  const overview = (
    <>
      <View style={[styles.card, { paddingVertical: 14 }]} testID="ach-summary">
        <View style={styles.sumRow}>
          <Text style={styles.sumBig}>{earned}<Text style={styles.sumOf}> of {ACHIEVEMENTS.length}</Text></Text>
          <Text style={styles.sumPoints}>{fmt(points)} of {fmt(TOTAL_POINTS)} points</Text>
        </View>
        <Bar share={points / TOTAL_POINTS} color={theme.colors.accent} />
      </View>
      {state.playerTeam && devOn(state) ? <Text style={styles.small} testID="ach-dev">This career has developer mode on, so nothing in it counts here. Ultimate Team still does.</Text> : null}
      <Service />
    </>
  );
  const nextEl = next.length ? (
    <>
      <Text style={styles.head}>Almost there</Text>
      <View style={styles.card} testID="ach-next">{next.map((x, i) => <Row key={x.a.id} a={x.a} best={best} first={!i} />)}</View>
    </>
  ) : null;
  const list = (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {[{ id: "all", title: "All" }, ...ACHIEVEMENT_GROUPS].map((g) => (
          <TouchableOpacity key={g.id} testID={`ach-group-${g.id}`} style={[styles.chip, group === g.id && styles.chipOn]} onPress={() => setGroup(g.id)}>
            <Text style={[styles.chipText, group === g.id && styles.chipTextOn]}>{g.title}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {groups.map((g) => (
        <View key={g.id}>
          <View style={styles.groupHead}>
            <Text style={[styles.head, { flex: 1 }]}>{g.title}</Text>
            <Text style={styles.groupCount}>{g.list.filter((a) => got[a.id]).length} of {g.list.length}</Text>
          </View>
          <View style={styles.card}>{g.list.map((a, i) => <Row key={a.id} a={a} best={best} at={got[a.id]} first={!i} />)}</View>
        </View>
      ))}
      <Text style={styles.small}>An older career is counted when you open it. Careers with developer mode don't count.</Text>
    </>
  );
  return (
    <View style={styles.container} testID="achievements-screen">
      <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
        <HeaderBackButton navigation={navigation} testID="ach-back" />
        <Text style={[styles.title, compact && { fontSize: 18 }]} numberOfLines={1}>Achievements</Text>
      </View>
      {split ? (
        <SplitPanes
          testID="ach-split"
          leftFlex={1}
          rightFlex={1.3}
          left={<ScrollView contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false}>{overview}{nextEl}<Records best={best} points={points} /></ScrollView>}
          right={<ScrollView contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false}>{list}</ScrollView>}
        />
      ) : (
        <ScrollView contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false}>
          {overview}
          {nextEl}
          {list}
          <Records best={best} points={points} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  title: { flex: 1, fontSize: 22, fontWeight: "800", color: theme.colors.textPrimary },
  scroll: { padding: 14 },
  head: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 18, marginBottom: 8 },
  card: { backgroundColor: theme.colors.surface, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, paddingHorizontal: 12, marginBottom: 8 },
  sumRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 10 },
  sumBig: { fontSize: 26, fontWeight: "900", color: theme.colors.textPrimary },
  sumOf: { fontSize: 15, fontWeight: "700", color: theme.colors.textSecondary },
  sumPoints: { fontSize: 13, fontWeight: "700", color: theme.colors.textSecondary },
  bar: { flex: 1, height: 6, minHeight: 6, borderRadius: 3, overflow: "hidden", backgroundColor: theme.colors.surfaceSecondary },
  barFill: { height: 6, borderRadius: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  rowText: { fontSize: 12, lineHeight: 16, color: theme.colors.textSecondary, marginTop: 1 },
  when: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  badgeOff: { backgroundColor: theme.colors.surfaceSecondary },
  progress: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
  count: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  points: { minWidth: 34, alignItems: "center", gap: 2 },
  pointsText: { fontSize: 14, fontWeight: "800", color: theme.colors.textTertiary },
  button: { minWidth: 82, alignItems: "center", backgroundColor: theme.colors.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  buttonText: { fontSize: 13.5, fontWeight: "800", color: "#FFFFFF" },
  pages: { flexDirection: "row", gap: 8, paddingBottom: 12 },
  page: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 40, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  pageText: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  chips: { gap: 8, paddingTop: 12 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  chipOn: { backgroundColor: theme.colors.accent },
  chipText: { fontSize: 13, fontWeight: "700", color: theme.colors.textSecondary },
  chipTextOn: { color: "#FFFFFF" },
  groupHead: { flexDirection: "row", alignItems: "baseline" },
  groupCount: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  record: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  recordName: { flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: "600", color: theme.colors.textPrimary },
  recordValue: { fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  small: { fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary, marginTop: 6, marginBottom: 12 },
});
