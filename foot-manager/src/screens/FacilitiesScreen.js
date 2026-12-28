import React, { useMemo } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import {
  FACILITY_DEFS,
  getFacilityUpgradeCost,
  getFacilityLevel,
  formatMoney,
} from "../utils/clubSystems";
import GroundMap from "../components/ground/GroundMap";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import { getFloodlightOption } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import { facilityStatus } from "../utils/construction";
import { compactMoneyIn } from "../utils/groundBuilder";

// The stadium has its own builder (Stadium screen), so it isn't upgraded here.
const FACILITY_KEYS = Object.keys(FACILITY_DEFS).filter((k) => k !== "stadium");

/** Where a facility stands: level, cost of the next step, work in progress.
 *  Falls back to the old facilities mirror if the ground can't be read. */
function statusOf(state, key) {
  try {
    const s = facilityStatus(state, key);
    if (s) return s;
  } catch (e) {
    // fall through
  }
  const level = getFacilityLevel(state.facilities, key);
  const maxed = level >= FACILITY_DEFS[key].maxLevel;
  return { key, level, maxLevel: FACILITY_DEFS[key].maxLevel, maxed, cost: maxed ? Infinity : getFacilityUpgradeCost(key, level), upgrading: null, noPlot: false };
}

export default function FacilitiesScreen({ navigation }) {
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { headerTop, compact, split, width: winW } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  // Stable props so the memoised ground preview doesn't rebuild on every render
  const teamColors = useMemo(() => [playerTeam?.teamColor || "#C8102E", playerTeam?.teamAwayColor || "#FFFFFF"], [playerTeam?.teamColor, playerTeam?.teamAwayColor]);

  // Read straight from the ground + contracts (not the facilities mirror), so
  // a started upgrade shows as "Upgrading" the moment the reducer returns.
  const statuses = useMemo(
    () => Object.fromEntries(FACILITY_KEYS.map((k) => [k, statusOf(state, k)])),
    [state.ground, state.contracts, state.facilities],
  );
  const totalLevel = FACILITY_KEYS.reduce((s, k) => s + (statuses[k]?.level || 0), 0);
  const maxTotal = FACILITY_KEYS.reduce((s, k) => s + (statuses[k]?.maxLevel || FACILITY_DEFS[k].maxLevel), 0);

  const handleUpgrade = (key) => {
    const def = FACILITY_DEFS[key];
    const st = statuses[key];
    const level = st.level;
    if (st.upgrading) {
      Alert.alert("Already upgrading", `${def.name} is being worked on: about ${st.upgrading.weeksLeft} week${st.upgrading.weeksLeft === 1 ? "" : "s"} to go.`);
      return;
    }
    if (st.maxed) {
      Alert.alert("Max Level", `${def.name} is already fully upgraded.`);
      return;
    }
    if (st.noPlot) {
      Alert.alert("No room on the ground", `There's no free plot to build the ${def.name} on. Buy more land on the Stadium screen first.`, [
        { text: "Later", style: "cancel" },
        { text: "Go to Stadium", onPress: () => navigation.navigate("Stadium") },
      ]);
      return;
    }
    const cost = st.cost;
    if (!playerTeam || playerTeam.budget < cost) {
      Alert.alert(
        "Insufficient Funds",
        `You need ${formatMoney(cost)} to ${level ? "upgrade" : "build"} ${def.name}.`,
      );
      return;
    }
    Alert.alert(
      level ? `Upgrade ${def.name}?` : `Build ${def.name}?`,
      `Level ${level} → ${level + 1}\nCost: ${formatMoney(cost)}\n\n${compactMoneyIn(def.effect(level + 1))}\n\nThe builders need a few weeks; the new level counts once they finish.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: level ? "Upgrade" : "Build",
          onPress: () => dispatch({ type: gameActions.UPGRADE_FACILITY, payload: { key } }),
        },
      ],
    );
  };

  // Split screen (a phone on its side, a tablet): the ground and the totals | the facility cards
  const mapW = (split ? paneWidths(winW).left : Math.min(winW, 820)) - 32;

  const overviewEl = (
    <>
        <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate("Stadium")}>
          <View pointerEvents="none">
            <GroundMap
              stadium={state.stadium}
              ground={state.ground}
              teamColor={playerTeam?.teamColor}
              teamColors={teamColors}
              crest={playerTeam ? { name: playerTeam.name, color: playerTeam.teamColor, logoUrl: playerTeam.teamLogoUrl || null, crest: playerTeam.crest || null } : null}
              clubName={playerTeam?.name}
              pitchCondition={state.pitch?.condition}
              lux={getFloodlightOption(state.stadium?.floodlights).lux}
              width={mapW}
              height={Math.round(mapW * 0.6)}
              interactive={false}
              initialZoom={1.3}
            />
          </View>
        </TouchableOpacity>

        <LinearGradient
          colors={theme.gradients.hero}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <Text style={styles.heroLabel}>CLUB INFRASTRUCTURE</Text>
          <Text style={styles.heroValue}>
            {totalLevel}
            <Text style={styles.heroValueDim}> / {maxTotal}</Text>
          </Text>
          <View style={styles.heroBar}>
            <View
              style={[
                styles.heroBarFill,
                { width: `${(totalLevel / maxTotal) * 100}%` },
              ]}
            />
          </View>
          <View style={styles.heroFooter}>
            <Text style={styles.heroFooterLabel}>Available budget</Text>
            <Text style={[styles.heroFooterValue, fundsStyle(playerTeam?.budget)]}>
              {formatMoney(playerTeam?.budget || 0)}
            </Text>
          </View>
        </LinearGradient>
    </>
  );

  const cardsEl = FACILITY_KEYS.map((key) => {
          const def = FACILITY_DEFS[key];
          const st = statuses[key];
          const level = st.level;
          const cost = st.cost;
          const maxed = st.maxed;
          const work = st.upgrading;
          const affordable = playerTeam && playerTeam.budget >= cost;
          const workColor = work?.stalled ? theme.colors.error : theme.colors.amber;
          return (
            <View key={key} style={[styles.card, work && { borderColor: theme.alpha(workColor, 0.45) }]} testID={`facility-${key}`}>
              <View style={styles.cardTop}>
                <View
                  style={[
                    styles.iconWrap,
                    { backgroundColor: theme.alpha(def.color, 0.16) },
                  ]}
                >
                  <Ionicons name={def.icon} size={20} color={def.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{def.name}</Text>
                  <Text style={styles.cardDesc}>{def.description}</Text>
                </View>
                <View style={styles.levelPill}>
                  <Text style={styles.levelPillText}>{level ? `LV ${level}` : "NOT BUILT"}</Text>
                </View>
              </View>

              <View style={styles.pips}>
                {Array.from({ length: def.maxLevel }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.pip,
                      {
                        backgroundColor:
                          i < level
                            ? def.color
                            : work && i < work.toLevel
                              ? theme.alpha(def.color, 0.35)
                              : theme.colors.surfaceTertiary,
                      },
                    ]}
                  />
                ))}
              </View>

              <View style={styles.cardBottom}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.effectText}>{level ? compactMoneyIn(def.effect(level)) : "Not built yet"}</Text>
                  {work ? (
                    <Text style={[styles.workText, { color: workColor }]}>
                      {work.halted
                        ? `The crew left: pay what's owed to resume (Stadium → Works)`
                        : work.stalled
                        ? `Work stopped: ${work.builder || "the builders"} want paying`
                        : `Level ${work.toLevel} next: ${compactMoneyIn(def.effect(work.toLevel))}`}
                    </Text>
                  ) : null}
                </View>
                {work ? (
                  <View
                    style={[styles.upgradeBtn, styles.upgradingBtn, { borderColor: theme.alpha(workColor, 0.5), backgroundColor: theme.alpha(workColor, 0.12) }]}
                    testID={`facility-upgrading-${key}`}
                  >
                    <Ionicons name={work.stalled ? "pause-circle" : "construct"} size={13} color={workColor} />
                    <Text style={[styles.upgradeBtnText, { color: workColor }]}>
                      {work.halted ? "Crew gone" : work.stalled ? "On hold" : `Upgrading… ${work.weeksLeft} wk${work.weeksLeft === 1 ? "" : "s"} left`}
                    </Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.upgradeBtn,
                      maxed && styles.upgradeBtnMaxed,
                      !maxed && !affordable && styles.upgradeBtnDisabled,
                    ]}
                    onPress={() => handleUpgrade(key)}
                    disabled={maxed}
                    activeOpacity={0.8}
                    testID={`facility-upgrade-${key}`}
                  >
                    <Text
                      style={[
                        styles.upgradeBtnText,
                        (maxed || !affordable) && { color: theme.colors.textTertiary },
                      ]}
                    >
                      {maxed ? "MAX" : `${level ? "" : "Build · "}${formatMoney(cost)}`}
                    </Text>
                    {!maxed && (
                      <Ionicons
                        name={level ? "arrow-up" : "hammer"}
                        size={13}
                        color={affordable ? "#FFFFFF" : theme.colors.textTertiary}
                      />
                    )}
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        });

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity
          style={[styles.iconBtn, compact && styles.iconBtnCompact]}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={compact ? 18 : 22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]}>Facilities</Text>
        <View style={{ width: compact ? 32 : 40 }} />
      </View>

      {split ? (
        <SplitPanes
          testID="facilities-split"
          left={
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {overviewEl}
            </ScrollView>
          }
          right={
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {cardsEl}
              <View style={{ height: 40 }} />
            </ScrollView>
          }
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {overviewEl}
          {cardsEl}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surfaceSecondary,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    letterSpacing: -0.3,
  },
  // A phone on its side: a slim header
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 32, height: 32, borderRadius: 16 },
  headerTitleCompact: { fontSize: 17 },
  content: { padding: 16 },
  heroCard: {
    borderRadius: theme.borderRadius.lg,
    padding: 18,
    marginBottom: 16,
    marginTop: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderStrong,
  },
  heroLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    color: theme.colors.textTertiary,
  },
  heroValue: {
    fontSize: 36,
    fontWeight: "900",
    color: theme.colors.textPrimary,
    marginTop: 4,
    letterSpacing: -1,
  },
  heroValueDim: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.textTertiary,
  },
  heroBar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.surfaceTertiary,
    marginTop: 12,
    overflow: "hidden",
  },
  heroBarFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: theme.colors.accent,
  },
  heroFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 14,
  },
  heroFooterLabel: { fontSize: 12, color: theme.colors.textSecondary },
  heroFooterValue: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.success,
  },
  card: {
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  cardDesc: {
    fontSize: 11,
    color: theme.colors.textTertiary,
    marginTop: 2,
  },
  levelPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  levelPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.colors.textSecondary,
    letterSpacing: 0.5,
  },
  pips: { flexDirection: "row", gap: 3, marginTop: 12 },
  pip: { flex: 1, height: 4, borderRadius: 2 },
  cardBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },
  effectText: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  upgradeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.pill,
  },
  upgradeBtnMaxed: { backgroundColor: theme.colors.surfaceSecondary },
  upgradingBtn: { borderWidth: StyleSheet.hairlineWidth },
  workText: { fontSize: 11, fontWeight: "700", marginTop: 3 },
  upgradeBtnDisabled: { backgroundColor: theme.colors.surfaceTertiary },
  upgradeBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
  },
});
