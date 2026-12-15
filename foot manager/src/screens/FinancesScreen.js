import React, { useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import LineChart from "../components/Charts";

const FinancesScreen = ({ navigation }) => {
  const { state } = useGame();
  const { width } = useWindowDimensions();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const season = state.currentSeason;
  // First-frame estimate only; LineChart measures the card it sits in.
  const graphW = width - 56;
  const budget = playerTeam?.budget || 0;
  // The ledger resets every season, so the graph only shows this one.
  const finances = useMemo(
    () => (state.finances || []).filter((f) => (f.season ?? season) === season),
    [state.finances, season],
  );

  /**
   * Closing balance for each week of the season.
   *
   * The per-entry `balance` field drifts (entries are written at different
   * points in a week, and older ones predate transfers), so instead of trusting
   * it we start from the club's real current budget and walk backwards through
   * the season's ledger, undoing each week's entries in turn.
   */
  const weeklyFunds = useMemo(() => {
    const byWeek = new Map();
    // finances are newest-first, so walking forward undoes them in order
    finances.forEach((f) => {
      const w = Number(f.week);
      if (!w || w > 60 || typeof f.amount !== "number") return;
      byWeek.set(w, (byWeek.get(w) || 0) + f.amount);
    });
    const maxWeek = Math.max(state.currentWeek || 1, ...byWeek.keys(), 1);
    const closing = new Array(maxWeek + 1).fill(null);
    let running = budget;
    for (let w = maxWeek; w >= 1; w--) {
      closing[w] = running;
      running -= byWeek.get(w) || 0;
    }
    const out = [];
    for (let w = 1; w <= maxWeek; w++) {
      if (closing[w] == null) continue;
      out.push({ label: `W${w}`, value: Math.round(closing[w]) });
    }
    return { points: out, hasData: out.length > 1 };
  }, [finances, state.currentWeek, budget]);

  const peak = weeklyFunds.points.length ? Math.max(...weeklyFunds.points.map((p) => p.value), budget) : budget;
  const trough = weeklyFunds.points.length ? Math.min(...weeklyFunds.points.map((p) => p.value), budget) : 0;
  const span = Math.max(1, peak - trough);
  // Floor at zero only while the club is solvent; once funds dip negative the
  // axis must reach below zero or the line would fall out of the chart.
  const axisMin = trough >= 0 ? Math.max(0, trough - span * 0.15) : trough - span * 0.15;
  const axisMax = peak + span * 0.15;

  const formatMoney = (amount) => {
    const abs = Math.abs(amount);
    if (abs >= 1000000) return `$${(abs / 1000000).toFixed(1)}M`;
    if (abs >= 1000) return `$${(abs / 1000).toFixed(0)}K`;
    return `$${abs.toFixed(0)}`;
  };

  const shortMoney = (v) => {
    const abs = Math.abs(v);
    if (abs >= 1000000) return `${v < 0 ? "-" : ""}$${(abs / 1000000).toFixed(abs >= 10000000 ? 0 : 1)}M`;
    if (abs >= 1000) return `${v < 0 ? "-" : ""}$${(abs / 1000).toFixed(0)}K`;
    return `${v < 0 ? "-" : ""}$${abs.toFixed(0)}`;
  };

  const getTypeIcon = (type) => {
    switch (type) {
      case "transfer_in": return { icon: "arrow-down-circle", color: "#FF3B30" };
      case "transfer_out": return { icon: "arrow-up-circle", color: "#34C759" };
      case "wage": return { icon: "cash-outline", color: "#FF9500" };
      case "prize": return { icon: "trophy-outline", color: "#FFD700" };
      case "loan_income": return { icon: "swap-horizontal-outline", color: "#5E98F7" };
      default: return { icon: "wallet-outline", color: "#8E8E93" };
    }
  };

  const renderFinanceItem = ({ item }) => {
    const typeInfo = getTypeIcon(item.type);
    const isPositive = item.amount > 0;
    return (
      <View style={styles.financeItem}>
        <View style={[styles.financeIcon, { backgroundColor: typeInfo.color + "22" }]}>
          <Ionicons name={typeInfo.icon} size={18} color={typeInfo.color} />
        </View>
        <View style={styles.financeContent}>
          <Text style={styles.financeDesc} numberOfLines={1}>
            {item.description}
          </Text>
          <Text style={styles.financeTime}>
            S{item.season || "?"}, W{item.week || "?"}
          </Text>
        </View>
        <View style={styles.financeAmount}>
          <Text
            style={[
              styles.financeAmountText,
              { color: isPositive ? "#34C759" : "#FF3B30" },
            ]}
          >
            {isPositive ? "+" : "-"}{formatMoney(item.amount)}
          </Text>
          <Text style={styles.financeBalance}>
            Bal: {formatMoney(item.balance)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Finances</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Budget Card */}
      {playerTeam && (
        <View style={styles.budgetCard}>
          <View style={styles.budgetRow}>
            <TeamBadge
              teamName={playerTeam.displayName || playerTeam.name}
              teamColor={playerTeam.teamColor || theme.colors.accent}
              logoUrl={playerTeam.teamLogoUrl}
              size={36}
            />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.budgetLabel}>Current Budget</Text>
              <Text style={styles.budgetValue}>
                ${(playerTeam.budget / 1000000).toFixed(1)}M
              </Text>
            </View>
          </View>
          {/* Summary stats */}
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>Spent</Text>
              <Text style={[styles.summaryValue, { color: "#FF3B30" }]}>
                {formatMoney(
                  finances
                    .filter((f) => f.amount < 0)
                    .reduce((s, f) => s + f.amount, 0),
                )}
              </Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>Earned</Text>
              <Text style={[styles.summaryValue, { color: "#34C759" }]}>
                {formatMoney(
                  finances
                    .filter((f) => f.amount > 0)
                    .reduce((s, f) => s + f.amount, 0),
                )}
              </Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>Transactions</Text>
              <Text style={styles.summaryValue}>{finances.length}</Text>
            </View>
          </View>
        </View>
      )}

      {/* Transaction List */}
      <FlatList
        data={finances}
        renderItem={renderFinanceItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            {/* Weekly Funds Graph */}
            {playerTeam && (
              <View style={styles.graphCard} testID="finances-graph">
                <View style={styles.graphHead}>
                  <Ionicons name="trending-up" size={14} color={theme.colors.accent} />
                  <Text style={styles.graphTitle}>Club Funds by Week</Text>
                  <Text style={styles.graphNote}>Season {season} only</Text>
                </View>
                <LineChart
                  points={weeklyFunds.points}
                  width={graphW}
                  height={170}
                  min={axisMax}
                  max={axisMin}
                  ticks={[trough, (trough + peak) / 2, peak].map((v) => Math.round(v))}
                  format={shortMoney}
                  color={budget >= 0 ? "#22C55E" : "#F0526B"}
                  testID="finances-graph-chart"
                  emptyLabel="Play a week to start the graph"
                />
                {weeklyFunds.hasData && (
                  <View style={styles.graphFoot}>
                    <Text style={styles.graphFootText}>Low {shortMoney(trough)}</Text>
                    <Text style={styles.graphFootText}>High {shortMoney(peak)}</Text>
                    <Text style={[styles.graphFootText, { color: "#22C55E" }]}>Now {shortMoney(budget)}</Text>
                  </View>
                )}
              </View>
            )}
          </>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 60,
    paddingBottom: 16,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  budgetCard: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  // Sits inside the FlatList, whose listContent already pads 16 each side —
  // no extra margin, so it lines up with the budget card and the ledger rows.
  graphCard: {
    backgroundColor: theme.colors.surface,
    marginTop: 12,
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  graphHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  graphTitle: { flex: 1, fontSize: 12.5, fontWeight: "900", color: theme.colors.textPrimary },
  graphNote: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary },
  graphFoot: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4, marginTop: 4 },
  graphFootText: { fontSize: 10.5, fontWeight: "800", color: theme.colors.textTertiary },
  budgetRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  budgetLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
  },
  budgetValue: {
    fontSize: 28,
    fontWeight: "800",
    color: theme.colors.success,
    marginTop: 2,
  },
  summaryRow: {
    flexDirection: "row",
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  summaryItem: {
    flex: 1,
    alignItems: "center",
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    marginTop: 2,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  financeItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    gap: 12,
  },
  financeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  financeContent: {
    flex: 1,
  },
  financeDesc: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.textPrimary,
  },
  financeTime: {
    fontSize: 11,
    color: theme.colors.textTertiary,
    marginTop: 2,
  },
  financeAmount: {
    alignItems: "flex-end",
  },
  financeAmountText: {
    fontSize: 15,
    fontWeight: "800",
  },
  financeBalance: {
    fontSize: 10,
    color: theme.colors.textTertiary,
    marginTop: 2,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.textSecondary,
  },
  emptySubtext: {
    fontSize: 13,
    color: theme.colors.textTertiary,
    textAlign: "center",
    lineHeight: 18,
  },
});

export default FinancesScreen;