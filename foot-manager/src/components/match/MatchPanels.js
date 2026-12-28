/**
 * MatchPanels — what's under the pitch while a match is on: the row of tabs,
 * the commentary and the match stats. One set for both careers
 * (screens/MatchDayScreen.js and components/play/HeroLive.js), so they look
 * and read the same in each.
 */
import React, { useCallback, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";

/** tabs: [{ id, label, testID }] */
export function MatchTabs({ tabs, value, onChange }) {
  return (
    <View style={styles.tabs}>
      {tabs.map((t) => (
        <TouchableOpacity key={t.id} testID={t.testID} style={[styles.tab, value === t.id && styles.tabActive]} onPress={() => onChange(t.id)}>
          <Text style={[styles.tabText, value === t.id && styles.tabTextActive]}>{t.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const COMMENT_ICON = {
  goal: { icon: "football", color: "#00E08A" },
  card: { icon: "square", color: "#FFD23F" },
  red: { icon: "square", color: "#E63946" },
  sub: { icon: "swap-vertical", color: "#4DA3FF" },
  chance: { icon: "flash", color: "#FFA53D" },
  penalty: { icon: "alert-circle", color: "#FF8C42" },
  whistle: { icon: "megaphone", color: "#C9D2E3" },
  injury: { icon: "medkit", color: "#FF5C7A" },
  tactic: { icon: "clipboard", color: "#A78BFA" },
  set: { icon: "flag", color: "#9AA8C2" },
  info: { icon: "ellipse", color: "#66748F" },
};
const fmtMin = (e) => `${e.minute}${e.added ? `+${e.added}` : ""}'`;

/** The last sixty lines, the newest first. shown: how many of them the pitch has got to. */
export function MatchCommentary({ lines, shown }) {
  const list = (lines || []).slice(0, shown).slice(-60).reverse();
  if (!list.length) return <Text style={styles.dim}>Waiting for kick-off…</Text>;
  return list.map((c, i) => {
    const ic = COMMENT_ICON[c.kind] || COMMENT_ICON.info;
    const big = c.kind === "goal" || c.kind === "red" || c.kind === "penalty";
    return (
      <View key={`${c.minute}-${i}-${c.text.length}`} testID="comm-row" style={[styles.commRow, big && styles.commRowBig, big && { borderLeftColor: ic.color }]}>
        <Text style={styles.commMin}>{fmtMin(c)}</Text>
        <Ionicons name={ic.icon} size={12} color={ic.color} style={{ marginTop: 2 }} />
        <Text style={[styles.commText, big && { color: theme.colors.textPrimary, fontWeight: "700" }]}>{c.text}</Text>
      </View>
    );
  });
}

export function StatBar({ label, home, away, homeColor, awayColor, fmt = (v) => v }) {
  const total = (Number(home) || 0) + (Number(away) || 0);
  const hp = total > 0 ? (home / total) * 100 : 50;
  return (
    <View style={styles.statRow}>
      <View style={styles.statHead}>
        <Text style={styles.statVal}>{fmt(home)}</Text>
        <Text style={styles.statLabel}>{label}</Text>
        <Text style={[styles.statVal, { textAlign: "right" }]}>{fmt(away)}</Text>
      </View>
      <View style={styles.statTrack}>
        <View style={{ flex: hp, backgroundColor: theme.legible(homeColor), borderTopLeftRadius: 3, borderBottomLeftRadius: 3 }} />
        <View style={{ width: 2 }} />
        <View style={{ flex: 100 - hp, backgroundColor: theme.legible(awayColor), borderTopRightRadius: 3, borderBottomRightRadius: 3 }} />
      </View>
    </View>
  );
}

/** Home's share of the ball so far, 0..100. */
export const possessionOf = (eng) => (eng ? Math.round((eng.possession.home / Math.max(1, eng.possession.home + eng.possession.away)) * 100) : 50);

/** The Stats tab: both sides, bar by bar. */
export function MatchStats({ eng, homeColor, awayColor }) {
  const st = eng.stats, poss = possessionOf(eng), c = { homeColor, awayColor };
  return (
    <View style={styles.card} testID="match-stats">
      <StatBar label="Possession %" home={poss} away={100 - poss} {...c} />
      <StatBar label="Shots" home={st.shots[0]} away={st.shots[1]} {...c} />
      <StatBar label="On Target" home={st.shotsOnTarget[0]} away={st.shotsOnTarget[1]} {...c} />
      <StatBar label="xG" home={st.xg[0]} away={st.xg[1]} {...c} fmt={(v) => Number(v).toFixed(2)} />
      <StatBar label="Corners" home={st.corners[0]} away={st.corners[1]} {...c} />
      <StatBar label="Fouls" home={st.fouls[0]} away={st.fouls[1]} {...c} />
      <StatBar label="Yellow Cards" home={st.yellowCards[0]} away={st.yellowCards[1]} {...c} />
      <StatBar label="Offsides" home={st.offsides[0]} away={st.offsides[1]} {...c} />
    </View>
  );
}

/**
 * Before the kick-off (the walk out, the warm-up) the match is always seen from
 * the pitch, with no other view on offer; what the user had picked is back when
 * it starts. Give `onStage` to MatchPitch; `end` is for when nothing was filmed.
 */
export function useWarmUp(on = false) {
  const [warming, setWarming] = useState(on);
  const onStage = useCallback((kind, was) => {
    if (was === "walkout" && kind !== "walkout") setWarming(false);
  }, []);
  const start = useCallback(() => setWarming(true), []), end = useCallback(() => setWarming(false), []);
  return { warming, onStage, start, end };
}

const styles = trackStyles({
  dim: { fontSize: 12, color: theme.colors.textTertiary, lineHeight: 17 },
  card: { backgroundColor: theme.colors.cardBackground, borderRadius: theme.borderRadius.md, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  tabs: { flexDirection: "row", marginTop: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  tab: { flex: 1, alignItems: "center", paddingVertical: 9, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabActive: { borderBottomColor: theme.colors.accent },
  tabText: { fontSize: 12, fontWeight: "700", color: theme.colors.textTertiary },
  tabTextActive: { color: theme.colors.accent },
  commRow: { flexDirection: "row", gap: 8, paddingVertical: 6, paddingHorizontal: 6, borderLeftWidth: 2, borderLeftColor: "transparent" },
  commRowBig: { backgroundColor: theme.colors.surface, borderRadius: 6, marginVertical: 2 },
  commMin: { width: 30, fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary },
  commText: { flex: 1, fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  statRow: { paddingVertical: 6 },
  statHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  statVal: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, minWidth: 30 },
  statLabel: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  statTrack: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden" },
});
