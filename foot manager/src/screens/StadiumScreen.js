import React, { useState } from "react";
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
import GroundsView from "../components/GroundsView";
import TicketingPanel from "../components/TicketingPanel";
import {
  STADIUM_STANDS,
  SEAT_TIERS,
  ROOF_OPTIONS,
  FLOODLIGHT_OPTIONS,
  PITCH_OPTIONS,
  STADIUM_PATTERNS,
  getStandUpgradeCost,
  getStadiumCapacity,
  getSeatTier,
  getRoofOption,
  getFloodlightOption,
  getPitchOption,
  getStadiumRevenueMultiplier,
  formatMoney,
} from "../utils/clubSystems";

const TABS = ["Overview", "Stands", "Upgrades", "Tickets", "Branding"];

const COLOR_PRESETS = [
  "#00E08A", "#4DA3FF", "#FFC94A", "#FF5C7A", "#A78BFA",
  "#FFA53D", "#00C7BE", "#FFFFFF", "#0B1220", "#8E8E93",
];

export default function StadiumScreen({ navigation, route }) {
  const { state, dispatch } = useGame();
  const [tab, setTab] = useState(route?.params?.tab || "Overview");
  const { width: winW } = useWindowDimensions();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const stadium = state.stadium;
  const facilities = state.facilities;

  const capacity = getStadiumCapacity(stadium);
  const revenueMult = getStadiumRevenueMultiplier(stadium);
  const seatTier = getSeatTier(stadium?.seatTier);
  const roof = getRoofOption(stadium?.roof);
  const flood = getFloodlightOption(stadium?.floodlights);
  const pitch = getPitchOption(stadium?.pitch);

  const handleUpgradeStand = (key) => {
    const stand = stadium?.stands?.[key];
    if (!stand) return;
    if (stand.level >= 10) {
      Alert.alert("Max Level", `${STADIUM_STANDS[key].name} is fully expanded.`);
      return;
    }
    const cost = getStandUpgradeCost(key, stand.level);
    if (!playerTeam || playerTeam.budget < cost) {
      Alert.alert("Insufficient Funds", `You need ${formatMoney(cost)}.`);
      return;
    }
    Alert.alert(
      `Expand ${STADIUM_STANDS[key].name}?`,
      `Level ${stand.level} → ${stand.level + 1}\nSeats: ${stand.seats.toLocaleString()} → ${Math.round(6000 * Math.pow(1.18, stand.level)).toLocaleString()}\nCost: ${formatMoney(cost)}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Expand",
          onPress: () =>
            dispatch({ type: gameActions.UPGRADE_STAND, payload: { standKey: key } }),
        },
      ],
    );
  };

  const handleSetOption = (option, value, label, cost) => {
    if (playerTeam && playerTeam.budget < cost) {
      Alert.alert("Insufficient Funds", `You need ${formatMoney(cost)}.`);
      return;
    }
    Alert.alert(
      `Install ${label}?`,
      cost > 0 ? `Cost: ${formatMoney(cost)}` : "No cost.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          onPress: () =>
            dispatch({
              type: gameActions.SET_STADIUM_OPTION,
              payload: { option, value },
            }),
        },
      ],
    );
  };

  const renderOptionRow = (optionKey, options, currentId, costFn, labelFn) => (
    <View style={styles.optionList}>
      {options.map((o) => {
        const active = currentId === o.id;
        const cost = costFn(o);
        return (
          <TouchableOpacity
            key={o.id}
            style={[styles.optionRow, active && styles.optionRowActive]}
            onPress={() => !active && handleSetOption(optionKey, o.id, o.name, cost)}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionName, active && { color: theme.colors.accent }]}>
                {o.name}
              </Text>
              <Text style={styles.optionMeta}>{labelFn(o)}</Text>
            </View>
            {active ? (
              <View style={styles.installedPill}>
                <Ionicons name="checkmark" size={12} color={theme.colors.accent} />
                <Text style={styles.installedText}>Installed</Text>
              </View>
            ) : (
              <Text style={styles.optionCost}>
                {cost > 0 ? formatMoney(cost) : "Free"}
              </Text>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Stadium</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.tabBar}>
        {TABS.map((t) => (
          <TouchableOpacity
            key={t}
            testID={`stadium-tab-${t}`}
            style={[styles.tab, tab === t && styles.tabActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {tab === "Overview" && (
          <>
            <GroundsView facilities={facilities} stadium={stadium} teamColor={stadium?.primaryColor} width={Math.min(winW, 820) - 32} onPressBuilding={(key) => { if (key === "stadium") setTab("Stands"); else navigation.navigate("Facilities"); }} />

            <LinearGradient
              colors={theme.gradients.hero}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroCard}
            >
              <View style={styles.heroRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroLabel}>CAPACITY</Text>
                  <Text style={styles.heroValue}>{capacity.toLocaleString()}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.heroLabel}>REVENUE MULT</Text>
                  <Text style={[styles.heroValue, { color: theme.colors.accent }]}>
                    ×{revenueMult.toFixed(2)}
                  </Text>
                </View>
              </View>
              <View style={styles.heroDivider} />
              <View style={styles.heroRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroLabel}>BUDGET</Text>
                  <Text style={styles.heroSub}>{formatMoney(playerTeam?.budget || 0)}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.heroLabel}>SEATS</Text>
                  <Text style={styles.heroSub}>{seatTier.name}</Text>
                </View>
              </View>
            </LinearGradient>

            <View style={styles.summaryGrid}>
              {[
                { label: "Roof", value: roof.name, icon: "home", color: "#4DA3FF" },
                { label: "Floodlights", value: flood.name, icon: "flash", color: "#FFC94A" },
                { label: "Pitch", value: pitch.name, icon: "leaf", color: "#00E08A" },
                { label: "Pattern", value: stadium?.pattern || "solid", icon: "color-palette", color: "#A78BFA" },
              ].map((s) => (
                <View key={s.label} style={styles.summaryCard}>
                  <Ionicons name={s.icon} size={16} color={s.color} />
                  <Text style={styles.summaryLabel}>{s.label}</Text>
                  <Text style={styles.summaryValue} numberOfLines={1}>
                    {s.value}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}

        {tab === "Stands" && (
          <>
            <Text style={styles.sectionLabel}>Expand each stand to grow capacity</Text>
            {Object.entries(STADIUM_STANDS).map(([key, def]) => {
              const stand = stadium?.stands?.[key] || { level: 1, seats: 6000 };
              const cost = getStandUpgradeCost(key, stand.level);
              const maxed = stand.level >= 10;
              return (
                <View key={key} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={[styles.iconWrap, { backgroundColor: theme.alpha("#4DA3FF", 0.16) }]}>
                      <Ionicons name={def.icon} size={18} color="#4DA3FF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{def.name}</Text>
                      <Text style={styles.cardDesc}>
                        {stand.seats.toLocaleString()} seats · Level {stand.level}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.upgradeBtn, maxed && styles.upgradeBtnMaxed]}
                      onPress={() => handleUpgradeStand(key)}
                      disabled={maxed}
                    >
                      <Text style={[styles.upgradeBtnText, maxed && { color: theme.colors.textTertiary }]}>
                        {maxed ? "MAX" : formatMoney(cost)}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <View style={styles.pips}>
                    {Array.from({ length: 10 }).map((_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.pip,
                          {
                            backgroundColor:
                              i < stand.level ? "#4DA3FF" : theme.colors.surfaceTertiary,
                          },
                        ]}
                      />
                    ))}
                  </View>
                </View>
              );
            })}
          </>
        )}

        {tab === "Upgrades" && (
          <>
            <Text style={styles.sectionLabel}>Seating</Text>
            {renderOptionRow(
              "seatTier",
              SEAT_TIERS,
              stadium?.seatTier,
              (o) => capacity * o.costPerSeat,
              (o) => `Comfort ${o.comfort}/4 · ${formatMoney(o.costPerSeat)}/seat`,
            )}

            <Text style={styles.sectionLabel}>Roof</Text>
            {renderOptionRow(
              "roof",
              ROOF_OPTIONS,
              stadium?.roof,
              (o) => o.cost,
              (o) => `Weather protection ${o.weatherProtection}/3`,
            )}

            <Text style={styles.sectionLabel}>Floodlights</Text>
            {renderOptionRow(
              "floodlights",
              FLOODLIGHT_OPTIONS,
              stadium?.floodlights,
              (o) => o.cost,
              (o) => `${o.lux.toLocaleString()} lux`,
            )}

            <Text style={styles.sectionLabel}>Pitch</Text>
            {renderOptionRow(
              "pitch",
              PITCH_OPTIONS,
              stadium?.pitch,
              (o) => o.cost,
              (o) => `Quality ${o.quality}/4`,
            )}
          </>
        )}

        {tab === "Tickets" && <TicketingPanel />}

        {tab === "Branding" && (
          <>
            <Text style={styles.sectionLabel}>Primary Colour</Text>
            <View style={styles.colorGrid}>
              {COLOR_PRESETS.map((c) => (
                <TouchableOpacity
                  key={`p-${c}`}
                  style={[
                    styles.swatch,
                    { backgroundColor: c },
                    stadium?.primaryColor === c && styles.swatchActive,
                  ]}
                  onPress={() =>
                    dispatch({
                      type: gameActions.SET_STADIUM_COSMETIC,
                      payload: { primaryColor: c },
                    })
                  }
                />
              ))}
            </View>

            <Text style={styles.sectionLabel}>Seat Colour</Text>
            <View style={styles.colorGrid}>
              {COLOR_PRESETS.map((c) => (
                <TouchableOpacity
                  key={`s-${c}`}
                  style={[
                    styles.swatch,
                    { backgroundColor: c },
                    stadium?.seatColor === c && styles.swatchActive,
                  ]}
                  onPress={() =>
                    dispatch({
                      type: gameActions.SET_STADIUM_COSMETIC,
                      payload: { seatColor: c },
                    })
                  }
                />
              ))}
            </View>

            <Text style={styles.sectionLabel}>Seat Pattern</Text>
            <View style={styles.patternRow}>
              {STADIUM_PATTERNS.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={[
                    styles.patternChip,
                    stadium?.pattern === p.id && styles.patternChipActive,
                  ]}
                  onPress={() =>
                    dispatch({
                      type: gameActions.SET_STADIUM_COSMETIC,
                      payload: { pattern: p.id },
                    })
                  }
                >
                  <Text
                    style={[
                      styles.patternText,
                      stadium?.pattern === p.id && { color: theme.colors.accent },
                    ]}
                  >
                    {p.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.previewCard}>
              <Text style={styles.previewLabel}>PREVIEW</Text>
              <View style={styles.previewRow}>
                {Array.from({ length: 12 }).map((_, i) => {
                  const pattern = stadium?.pattern || "solid";
                  let color = stadium?.seatColor || "#8E8E93";
                  if (pattern === "stripes" && i % 2 === 0) color = stadium?.primaryColor;
                  if (pattern === "halves" && i >= 6) color = stadium?.primaryColor;
                  if (pattern === "sash" && (i === 4 || i === 5 || i === 6)) color = stadium?.primaryColor;
                  if (pattern === "hoops" && i % 3 === 0) color = stadium?.primaryColor;
                  return (
                    <View key={i} style={[styles.previewSeat, { backgroundColor: color }]} />
                  );
                })}
              </View>
            </View>
          </>
        )}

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
  tabBar: { flexDirection: "row", paddingHorizontal: 16, paddingTop: 12, gap: 6 },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  tabActive: { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent },
  tabText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  tabTextActive: { color: theme.colors.accent },
  content: { padding: 16 },
  heroCard: {
    borderRadius: theme.borderRadius.lg,
    padding: 16,
    marginTop: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderStrong,
  },
  heroRow: { flexDirection: "row", alignItems: "center" },
  heroLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.1,
    color: theme.colors.textTertiary,
  },
  heroValue: {
    fontSize: 24,
    fontWeight: "900",
    color: theme.colors.textPrimary,
    letterSpacing: -0.6,
    marginTop: 2,
  },
  heroSub: { fontSize: 13, fontWeight: "700", color: theme.colors.textSecondary, marginTop: 3 },
  heroDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.colors.borderStrong,
    marginVertical: 12,
  },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  summaryCard: {
    width: "48%",
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.sm,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    gap: 4,
  },
  summaryLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
  },
  summaryValue: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  sectionLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.1,
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 8,
  },
  card: {
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  cardDesc: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  upgradeBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.accent,
  },
  upgradeBtnMaxed: { backgroundColor: theme.colors.surfaceSecondary },
  upgradeBtnText: { fontSize: 11, fontWeight: "800", color: "#04120C" },
  pips: { flexDirection: "row", gap: 3, marginTop: 12 },
  pip: { flex: 1, height: 4, borderRadius: 2 },
  optionList: { gap: 6 },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.sm,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  optionRowActive: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  optionName: { fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  optionMeta: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 2 },
  optionCost: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  installedPill: { flexDirection: "row", alignItems: "center", gap: 3 },
  installedText: { fontSize: 10, fontWeight: "800", color: theme.colors.accent },
  colorGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 3,
    borderColor: "transparent",
  },
  swatchActive: { borderColor: "#FFFFFF" },
  patternRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  patternChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  patternChipActive: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  patternText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  previewCard: {
    marginTop: 18,
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  previewLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.1,
    color: theme.colors.textTertiary,
    marginBottom: 10,
  },
  previewRow: { flexDirection: "row", gap: 4 },
  previewSeat: { flex: 1, height: 26, borderRadius: 3 },
});
