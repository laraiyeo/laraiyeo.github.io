import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert, Platform } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { getContinueAction } from "../utils/weekFlow";
import { startNextSeason } from "../utils/worldFlow";
import { tournamentActive } from "../utils/tournamentMode";
import { openJobCentre } from "./jobCentre";
import { openInsolvency } from "./InsolvencyModal";
import { useScreenSize } from "../utils/useScreenSize";
import { edgeBorders } from "../utils/orientation";
import { useMove } from "../screens/player/useMove";

const ICONS = {
  Home: ["home", "home-outline"],
  Squad: ["people", "people-outline"],
  Fixtures: ["calendar", "calendar-outline"],
  Transfers: ["swap-horizontal", "swap-horizontal-outline"],
  Club: ["business", "business-outline"],
};

// A player career (state.pc): the same five tabs, his own screens
const PC_TABS = {
  Squad: { label: "Player", icon: ["person", "person-outline"] },
  Transfers: { label: "Career", icon: ["briefcase", "briefcase-outline"] },
  Club: { label: "Life", icon: ["heart", "heart-outline"] },
};

/**
 * Bottom navigation with a "Continue" dock.
 * The dock always shows what happens next (match day, next week, season end)
 * and drives the career forward from any tab.
 */
export default function FMTabBar({ state: navState, descriptors, navigation }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  // A phone on its side is short: the dock and the tabs share one row
  // edge: the Continue button / tabs keep clear of the rounded corner away from the notch
  const { compact, edge } = useScreenSize();
  const edgeStyle = edgeBorders(edge);
  const [busy, setBusy] = useState(false);
  const action = getContinueAction(state);
  const unread = (state.mailbox || []).filter((m) => !m.read).length;
  const hasTeam = !!state.playerTeam;
  const inTournament = tournamentActive(state);
  const move = useMove(state, dispatch);
  const gold = action.type === "match" || !!action.match;

  const onContinue = () => {
    if (busy) return;
    if (action.type === "match") {
      navigation.navigate("MatchDay", action.tournament ? { matchId: action.matchId, tournament: true } : { matchId: action.matchId });
      return;
    }
    if (action.type === "tournament") {
      // Summer tournament (utils/tournamentMode): a step to dispatch and/or a screen to show
      if (action.dispatch) {
        setBusy(true);
        dispatch(action.dispatch);
        setTimeout(() => setBusy(false), 350);
      }
      if (action.navigate) navigation.navigate(action.navigate);
      return;
    }
    if (action.type === "event") return; // modal is already showing
    if (action.type === "pc") {
      navigation.navigate(...action.go);
      return;
    }
    if (action.type === "pc_return") {
      setBusy(true);
      move.comeBack().finally(() => setBusy(false));
      return;
    }
    // In the red at the season's end: sell players or move on (InsolvencyModal)
    if (action.type === "insolvency") {
      openInsolvency();
      return;
    }
    // Sacked: the Job Centre opens when the manager is ready to choose
    if (action.type === "sacked") {
      openJobCentre();
      return;
    }
    if (action.type === "mail") {
      navigation.navigate("Mailbox", { mailId: action.mailId });
      return;
    }
    if (action.type === "season_end") {
      const go = async () => {
        setBusy(true);
        try {
          await startNextSeason(state, dispatch);
        } finally {
          setBusy(false);
        }
        navigation.navigate("Home");
      };
      if (Platform.OS === "web") go();
      else
        Alert.alert("End Season", `Close out season ${state.currentSeason} and start the next one?`, [
          { text: "Not yet", style: "cancel" },
          { text: "Start new season", onPress: go },
        ]);
      return;
    }
    if (action.type === "advance") {
      setBusy(true);
      dispatch({ type: gameActions.ADVANCE_WEEK });
      setTimeout(() => setBusy(false), 350);
    }
  };

  if (!hasTeam) return null;

  const inboxAndDate = (
    <>
      <TouchableOpacity style={styles.inbox} onPress={() => navigation.navigate("Mailbox")} testID="dock-inbox">
        <Ionicons name="mail" size={18} color={theme.colors.textPrimary} />
        {unread > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
          </View>
        )}
      </TouchableOpacity>
      <View style={styles.dockText}>
        <Text style={styles.dockDate} numberOfLines={1}>
          {action.title || `Season ${state.currentSeason} · Week ${state.currentWeek}`}
        </Text>
        <Text style={styles.dockSub} numberOfLines={1}>
          {action.sub}
        </Text>
      </View>
    </>
  );
  const continueBtn = (
    <TouchableOpacity
      testID="continue-btn"
      style={[styles.continueBtn, gold && styles.continueMatch, busy && { opacity: 0.6 }]}
      onPress={onContinue}
      activeOpacity={0.85}
    >
      <Text style={[styles.continueText, gold && { color: "#111111" }]}>{busy ? "…" : action.label}</Text>
      <Ionicons name={gold ? "football" : "play-forward"} size={15} color={gold ? "#111111" : "#FFFFFF"} />
    </TouchableOpacity>
  );
  const tabButtons = navState.routes.map((route, index) => {
    // No transfer window during a summer tournament
    if (route.name === "Transfers" && inTournament) return null;
    const focused = navState.index === index;
    const his = state.pc ? PC_TABS[route.name] : null;
    const label = his?.label ?? descriptors[route.key].options.tabBarLabel ?? route.name;
    const [on, off] = his?.icon || ICONS[route.name] || ["ellipse", "ellipse-outline"];
    return (
      <TouchableOpacity
        key={route.key}
        testID={`tab-${route.name}`}
        style={[styles.tab, compact && styles.tabCompact]}
        onPress={() => {
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
        }}
        activeOpacity={0.7}
      >
        <View key={focused ? "on" : "off"} style={[styles.iconPill, compact && styles.iconPillCompact, focused && styles.iconPillActive]}>
          <Ionicons name={focused ? on : off} size={compact ? 18 : 20} color={focused ? theme.colors.accent : theme.colors.textTertiary} />
        </View>
        <Text style={[styles.tabLabel, focused && { color: theme.colors.accent }]} numberOfLines={1}>{label}</Text>
      </TouchableOpacity>
    );
  });

  if (compact) {
    return (
      <View style={[styles.wrap, styles.wrapRow, { paddingBottom: Math.max(Math.round(insets.bottom * 0.5), 6) }, edgeStyle]} testID="tabbar-landscape">
        {inboxAndDate}
        <View style={styles.tabsRow}>{tabButtons}</View>
        {continueBtn}
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 8) }, edgeStyle]}>
      <View style={styles.dock}>
        {inboxAndDate}
        {continueBtn}
      </View>
      <View style={styles.tabs}>{tabButtons}</View>
    </View>
  );
}

const styles = trackStyles({
  wrap: {
    backgroundColor: theme.colors.secondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
    backgroundColor: theme.colors.primary,
  },
  inbox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surfaceSecondary,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: theme.colors.rose,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 9, fontWeight: "900", color: "#fff" },
  dockText: { flex: 1 },
  dockDate: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: theme.colors.textTertiary, textTransform: "uppercase" },
  dockSub: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary, marginTop: 1 },
  continueBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.accent,
  },
  continueMatch: { backgroundColor: theme.colors.gold },
  continueText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  tabs: { flexDirection: "row", paddingTop: 6 },
  // Landscape on a phone: inbox · date · tabs · Continue in one row
  wrapRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingTop: 6 },
  tabsRow: { flexDirection: "row", flexShrink: 1 },
  tabCompact: { flex: 0, flexBasis: 66, width: 66 }, // (the basis for the web, where flex: 0 means 0 %)
  iconPillCompact: { width: 40, height: 24, borderRadius: 12 },
  tab: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 2 },
  // (a background from the start + clipping: Android drew one added later with square corners)
  iconPill: { width: 48, height: 28, borderRadius: 14, overflow: "hidden", backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },
  iconPillActive: { backgroundColor: theme.colors.accentSoft },
  tabLabel: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary },
});
