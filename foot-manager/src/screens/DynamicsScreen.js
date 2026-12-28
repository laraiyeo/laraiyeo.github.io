import React, { useMemo, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import { STATUS, TALKS, squadStatuses, hierarchy, moraleLabel, teamMood, canTalk, personality, REQUEST_SETTLED } from "../utils/dynamics";
import { saleListing } from "../utils/sales";
import { clubCaptain } from "../engine/matchEvents";
import ModalSides from "../components/ModalSides";

/** Dressing room: squad mood, hierarchy, promises and one-to-one talks. */
export default function DynamicsScreen({ navigation, route }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  // compact: a phone on its side (slim header); split: the talk docks beside the squad
  const { compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const [tab, setTab] = useState("happiness");
  const [talkTo, setTalkTo] = useState(route?.params?.playerId ?? null); // (from a transfer-request mail)
  const d = state.dynamics || {};

  const data = useMemo(() => {
    if (!team) return null;
    const status = squadStatuses(team);
    const hier = hierarchy(team);
    const apps = d.apps || {};
    const players = [...team.players]
      .map((p) => {
        const hist = apps[p.id] || [];
        const share = hist.length ? hist.reduce((s, x) => s + x, 0) / hist.length : null;
        const st = status[p.id];
        const reasons = [];
        if (share != null && hist.length >= 3 && share < STATUS[st].expect - 0.35 && !(p.injured > 0)) reasons.push("Wants more playing time");
        if ((d.promises || []).some((x) => x.playerId === p.id && x.status === "broken")) reasons.push("Broken promise");
        if ((d.requests || []).includes(p.id)) reasons.push("Transfer request");
        if ((p.morale ?? 75) >= 80) reasons.push("Happy with recent results");
        return { p, st, share, reasons, inf: hier.of[p.id] };
      })
      .sort((a, b) => (a.p.morale ?? 75) - (b.p.morale ?? 75));
    return { status, hier, players, mood: teamMood(team) };
  }, [team, d.apps, d.promises, d.requests]);

  if (!team || !data) return null;
  const moodL = moraleLabel(data.mood);
  const activePromises = (d.promises || []).filter((x) => x.status === "active");
  const closedPromises = (d.promises || []).filter((x) => x.status === "kept" || x.status === "broken").slice(-6).reverse();
  const talkPlayer = talkTo && team.players.find((p) => p.id === talkTo);
  const talkListing = talkPlayer ? saleListing(state, talkPlayer.id) : null;
  const talkWeeks = talkListing ? Math.max(0, (talkListing.weeks || 1) - (talkListing.ticks || 0)) : 0;
  const lastTalk = d.lastTalk && d.lastTalk.playerId === talkTo ? d.lastTalk : null;
  const trend = (d.history || []).slice(-8);
  const captainId = clubCaptain(team)?.id;

  const squadList = (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <View style={styles.moodCard} testID="team-mood">
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>TEAM MORALE</Text>
            <Text style={[styles.moodVal, { color: moodL.color }]}>{moodL.label}</Text>
            <View style={styles.meter}>
              <View style={[styles.meterFill, { width: `${data.mood}%`, backgroundColor: moodL.color }]} />
            </View>
          </View>
          <View style={styles.trend}>
            {trend.map((h, i) => (
              <View key={i} style={[styles.trendBar, { height: Math.max(4, (h.mood - 30) * 0.7), backgroundColor: moraleLabel(h.mood).color }]} />
            ))}
          </View>
        </View>
        <Text style={[styles.dim, { marginTop: 6 }]}>
          Morale moves with results, playing time and promises, and feeds straight into match performance. Team leaders' mood spreads to the rest of the squad.
          {d.requests?.length ? ` ${d.requests.length} player(s) have asked to leave.` : ""}
        </Text>

        <View style={styles.tabs}>
          {[
            ["happiness", "Happiness"],
            ["hierarchy", "Hierarchy"],
            ["promises", `Promises${activePromises.length ? ` (${activePromises.length})` : ""}`],
          ].map(([k, l]) => (
            <TouchableOpacity key={k} testID={`dyn-tab-${k}`} style={[styles.tab, tab === k && styles.tabOn]} onPress={() => setTab(k)}>
              <Text style={[styles.tabText, tab === k && { color: theme.colors.accent }]}>{l}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === "happiness" &&
          data.players.map(({ p, st, reasons, inf }) => {
            const ml = moraleLabel(p.morale ?? 75);
            return (
              <TouchableOpacity key={p.id} testID="dyn-player" style={[styles.row, split && talkTo === p.id && styles.rowOn]} onPress={() => setTalkTo(p.id)}>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={30} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {p.name}
                    {(d.requests || []).includes(p.id) ? "  ⚠️" : ""}
                  </Text>
                  <Text style={[styles.dim, { color: STATUS[st]?.color }]} numberOfLines={1}>
                    {STATUS[st]?.label}
                    {inf ? ` · ${inf}` : ""}
                    {reasons[0] ? ` · ${reasons[0]}` : ""}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={[styles.morale, { color: ml.color }]}>{ml.label}</Text>
                  <Text style={styles.dim}>{Math.round(p.morale ?? 75)}</Text>
                </View>
                <Ionicons name="chatbubbles-outline" size={16} color={theme.colors.textTertiary} />
              </TouchableOpacity>
            );
          })}

        {tab === "hierarchy" &&
          [
            ["Team Leaders", data.hier.leaders, theme.colors.gold],
            ["Highly Influential", data.hier.high, theme.colors.accent],
            ["Influential", data.hier.influential, theme.colors.sky],
          ].map(([label, list, color]) => (
            <View key={label} style={styles.card}>
              <Text style={[styles.cardTitle, { color }]}>{label}</Text>
              {list.map((p) => (
                <TouchableOpacity key={p.id} style={styles.hRow} onPress={() => setTalkTo(p.id)}>
                  <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={24} />
                  <Text style={[styles.name, { flex: 1 }]} numberOfLines={1}>
                    {p.name}
                    {captainId === p.id ? " (C)" : ""}
                  </Text>
                  <Text style={styles.dim}>{personality(p)}</Text>
                  <Text style={[styles.morale, { color: moraleLabel(p.morale ?? 75).color, marginLeft: 8 }]}>{Math.round(p.morale ?? 75)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ))}

        {tab === "promises" && (
          <View>
            {activePromises.length === 0 && <Text style={[styles.dim, { marginTop: 10 }]}>No active promises. Talk to a player to make one.</Text>}
            {activePromises.map((pr) => {
              const left = pr.deadline - (state.currentSeason * 100 + state.currentWeek);
              return (
                <View key={pr.id} style={styles.card} testID="promise-active">
                  <Text style={styles.name}>{pr.playerName}</Text>
                  <Text style={styles.dim}>{pr.label}</Text>
                  {pr.type === "playing_time" && (
                    <View style={[styles.meter, { marginTop: 6 }]}>
                      <View style={[styles.meterFill, { width: `${Math.min(100, ((pr.progress || 0) / pr.target) * 100)}%`, backgroundColor: theme.colors.accent }]} />
                    </View>
                  )}
                  <Text style={[styles.dim, { marginTop: 4 }]}>
                    {pr.type === "playing_time" ? `${pr.progress || 0}/${pr.target} appearances · ` : ""}
                    {left > 0 ? `${left} week${left === 1 ? "" : "s"} left` : "Due now"}
                  </Text>
                </View>
              );
            })}
            {closedPromises.length > 0 && <Text style={styles.section}>Recent</Text>}
            {closedPromises.map((pr) => (
              <View key={pr.id} style={styles.hRow}>
                <Ionicons name={pr.status === "kept" ? "checkmark-circle" : "close-circle"} size={16} color={pr.status === "kept" ? "#22C55E" : "#F0526B"} />
                <Text style={[styles.name, { flex: 1 }]} numberOfLines={1}>{pr.playerName}</Text>
                <Text style={styles.dim} numberOfLines={1}>{pr.label}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
  );

  // The one-to-one talk: a bottom sheet, or docked beside the squad in split screen
  const talkBody = talkPlayer ? (
              <>
                <View style={styles.sheetHead}>
                  <PlayerFace name={talkPlayer.name} faceUrl={talkPlayer.playerFaceUrl} playerId={talkPlayer.id} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetName}>{talkPlayer.name}</Text>
                    <Text style={styles.dim}>
                      {STATUS[data.status[talkPlayer.id]]?.label} · {personality(talkPlayer)} · Morale {moraleLabel(talkPlayer.morale ?? 75).label}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      if (lastTalk) dispatch({ type: gameActions.DISMISS_TALK });
                      setTalkTo(null);
                    }}
                    testID="talk-close"
                  >
                    <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                {talkListing?.kind === "request" ? (
                  <View style={styles.leaving} testID="talk-leaving">
                    <Ionicons name="exit-outline" size={16} color="#F0526B" />
                    <Text style={styles.leavingText}>
                      He has asked to leave. Morale {Math.round(talkPlayer.morale ?? 75)}, and {REQUEST_SETTLED} keeps him here. {talkWeeks > 0 ? `${talkWeeks} week${talkWeeks === 1 ? "" : "s"} left` : "This is the last week"} before he is sold to the best offer.
                    </Text>
                  </View>
                ) : null}
                {lastTalk ? (
                  <View style={styles.reaction} testID="talk-reaction">
                    <Text style={styles.reactionText}>{lastTalk.reaction}</Text>
                    <Text style={[styles.dim, { marginTop: 4, color: lastTalk.delta > 0 ? "#22C55E" : lastTalk.delta < 0 ? "#F0526B" : theme.colors.textTertiary }]}>
                      Morale {lastTalk.delta > 0 ? "+" : ""}
                      {lastTalk.delta}
                    </Text>
                  </View>
                ) : canTalk(state, talkPlayer.id) ? (
                  TALKS.map((t) => (
                    <TouchableOpacity
                      key={t.id}
                      testID={`talk-${t.id}`}
                      style={styles.talkBtn}
                      onPress={() => dispatch({ type: gameActions.PLAYER_TALK, payload: { playerId: talkPlayer.id, talkId: t.id } })}
                    >
                      <Ionicons name={t.icon} size={16} color={t.promise ? theme.colors.gold : theme.colors.accent} />
                      <Text style={styles.talkText}>{t.label}</Text>
                      {t.promise && <Text style={styles.promiseTag}>PROMISE</Text>}
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={[styles.dim, { marginVertical: 12 }]}>You spoke to him recently. Give it a couple of weeks.</Text>
                )}
                <TouchableOpacity
                  style={styles.profileBtn}
                  onPress={() => {
                    setTalkTo(null);
                    dispatch({ type: gameActions.DISMISS_TALK });
                    navigation.navigate("PlayerDetail", { player: talkPlayer, team });
                  }}
                >
                  <Text style={styles.link}>View profile ›</Text>
                </TouchableOpacity>
                {lastTalk && (
                  <TouchableOpacity
                    style={styles.doneBtn}
                    testID="talk-done"
                    onPress={() => {
                      dispatch({ type: gameActions.DISMISS_TALK });
                      setTalkTo(null);
                    }}
                  >
                    <Text style={styles.doneText}>Done</Text>
                  </TouchableOpacity>
                )}
              </>
  ) : null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="dyn-back">
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, compact && styles.titleCompact]}>Dressing Room</Text>
        <View style={{ width: compact ? 34 : 40 }} />
      </View>

      {split ? (
        <SplitPanes
          testID="dyn-split"
          leftFlex={1.2}
          left={squadList}
          right={
            talkBody ? (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} testID="talk-pane">
                {talkBody}
              </ScrollView>
            ) : (
              <View style={styles.paneEmpty} testID="talk-pane-empty">
                <Ionicons name="chatbubbles-outline" size={34} color={theme.colors.textTertiary} />
                <Text style={[styles.dim, { textAlign: "center" }]}>Tap a player for a one-to-one talk.</Text>
              </View>
            )
          }
        />
      ) : (
        squadList
      )}

      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!!talkPlayer && !split} transparent animationType="fade" onRequestClose={() => setTalkTo(null)}><ModalSides>
        <View style={styles.backdrop}>
          <View style={styles.sheet} testID="talk-sheet">
            {!split && talkBody}
          </View>
        </View>
      </ModalSides></Modal>
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  titleCompact: { fontSize: 17 },
  rowOn: { backgroundColor: theme.colors.accentSoft, borderRadius: 8, paddingHorizontal: 6 },
  paneEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  link: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },
  moodCard: { flexDirection: "row", alignItems: "flex-end", gap: 14, padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  moodVal: { fontSize: 22, fontWeight: "900", marginTop: 2 },
  meter: { height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceSecondary, overflow: "hidden", marginTop: 8 },
  meterFill: { height: "100%", borderRadius: 3 },
  trend: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 50 },
  trendBar: { width: 7, borderRadius: 2 },
  tabs: { flexDirection: "row", gap: 6, marginTop: 14, marginBottom: 6 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  tabOn: { backgroundColor: theme.colors.accentSoft },
  tabText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  name: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  morale: { fontSize: 12, fontWeight: "900" },
  card: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardTitle: { fontSize: 12, fontWeight: "900", letterSpacing: 0.6, marginBottom: 4, textTransform: "uppercase" },
  hRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 6 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: { padding: 16, paddingBottom: 28, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: theme.colors.secondary, maxWidth: 620, width: "100%", alignSelf: "center" },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  sheetName: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  talkBtn: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 12, marginTop: 6, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  talkText: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  promiseTag: { fontSize: 9, fontWeight: "900", color: theme.colors.gold, letterSpacing: 0.8 },
  leaving: { flexDirection: "row", gap: 8, alignItems: "center", padding: 12, borderRadius: 12, backgroundColor: theme.colors.cardBackground, marginBottom: 6 },
  leavingText: { flex: 1, color: theme.colors.textPrimary, fontSize: 12, lineHeight: 17 },
  reaction: { padding: 14, borderRadius: 12, backgroundColor: theme.colors.cardBackground, marginVertical: 6 },
  reactionText: { fontSize: 14, color: theme.colors.textPrimary, lineHeight: 20 },
  profileBtn: { alignItems: "center", paddingVertical: 10 },
  doneBtn: { alignItems: "center", paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accent },
  doneText: { fontSize: 14, fontWeight: "900", color: "#FFFFFF" },
});
