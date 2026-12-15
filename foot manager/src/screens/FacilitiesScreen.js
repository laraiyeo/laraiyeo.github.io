import React, { useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  useWindowDimensions,
} from "react-native";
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
import { getFloodlightOption } from "../utils/clubSystems";

export default function FacilitiesScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const { width: winW } = useWindowDimensions();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const facilities = state.facilities || {};

  const totalLevel = useMemo(
    () =>
      Object.keys(FACILITY_DEFS).reduce(
        (s, k) => s + getFacilityLevel(facilities, k),
        0,
      ),
    [facilities],
  );
  const maxTotal = Object.keys(FACILITY_DEFS).length * 10;

  const handleUpgrade = (key) => {
    const def = FACILITY_DEFS[key];
    const level = getFacilityLevel(facilities, key);
    if (level >= def.maxLevel) {
      Alert.alert("Max Level", `${def.name} is already fully upgraded.`);
      return;
    }
    const cost = getFacilityUpgradeCost(key, level);
    if (!playerTeam || playerTeam.budget < cost) {
      Alert.alert(
        "Insufficient Funds",
        `You need ${formatMoney(cost)} to upgrade ${def.name}.`,
      );
      return;
    }
    Alert.alert(
      `Upgrade ${def.name}?`,
      `Level ${level} → ${level + 1}\nCost: ${formatMoney(cost)}\n\n${def.effect(level + 1)}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Upgrade",
          onPress: () => dispatch({ type: gameActions.UPGRADE_FACILITY, payload: { key } }),
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Facilities</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate("Stadium")}>
          <View pointerEvents="none">
            <GroundMap
              stadium={state.stadium}
              ground={state.ground}
              teamColor={playerTeam?.teamColor}
              teamColors={[playerTeam?.teamColor || "#C8102E", "#FFFFFF"]}
              pitchCondition={state.pitch?.condition}
              lux={getFloodlightOption(state.stadium?.floodlights).lux}
              width={Math.min(winW, 820) - 32}
              height={Math.round((Math.min(winW, 820) - 32) * 0.6)}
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
            <Text style={styles.heroFooterValue}>
              {formatMoney(playerTeam?.budget || 0)}
            </Text>
          </View>
        </LinearGradient>

        {Object.entries(FACILITY_DEFS).map(([key, def]) => {
          const level = getFacilityLevel(facilities, key);
          const cost = getFacilityUpgradeCost(key, level);
          const maxed = level >= def.maxLevel;
          const affordable = playerTeam && playerTeam.budget >= cost;
          return (
            <View key={key} style={styles.card}>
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
                  <Text style={styles.levelPillText}>LV {level}</Text>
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
                          i < level ? def.color : theme.colors.surfaceTertiary,
                      },
                    ]}
                  />
                ))}
              </View>

              <View style={styles.cardBottom}>
                <Text style={styles.effectText}>{def.effect(level)}</Text>
                <TouchableOpacity
                  style={[
                    styles.upgradeBtn,
                    maxed && styles.upgradeBtnMaxed,
                    !maxed && !affordable && styles.upgradeBtnDisabled,
                  ]}
                  onPress={() => handleUpgrade(key)}
                  disabled={maxed}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.upgradeBtnText,
                      maxed && { color: theme.colors.textTertiary },
                    ]}
                  >
                    {maxed ? "MAX" : formatMoney(cost)}
                  </Text>
                  {!maxed && (
                    <Ionicons
                      name="arrow-up"
                      size={13}
                      color={affordable ? "#04120C" : theme.colors.textTertiary}
                    />
                  )}
                </TouchableOpacity>
              </View>
            </View>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 56,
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
    color: theme.colors.accent,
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
    flex: 1,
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
  upgradeBtnDisabled: { backgroundColor: theme.colors.surfaceTertiary },
  upgradeBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#04120C",
  },
});
