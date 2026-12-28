import React, { useMemo, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TouchableOpacity,
  Pressable,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import LineChart, { calloutLayout, segmentStarts } from "../components/Charts";
import { weeklyFlow, USUAL_WEEK_SPAN } from "../utils/finance";
import { formatMoney as money } from "../utils/clubSystems";
import { fundsStyle, fundsColor, projectedMerit } from "../utils/money";
import { shadeRamp, layoutSegments, flowScales } from "../utils/flowBar";

const IN_GREEN = "#22C55E";
const OUT_RED = "#F0526B";
// Segments run lighter → darker in list order (biggest first)
const IN_LIGHT = "#BBF7D0";
const IN_DARK = "#14532D";
const OUT_LIGHT = "#FECDD3";
const OUT_DARK = "#881337";
const SEG_FONT = 11;

/**
 * Money on this screen: every summary figure (balance, totals, a usual week,
 * the chart) in the game's one compact format ($3.6M, $60K — clubSystems'
 * formatMoney); only ledger lines, where the exact sum matters, in full.
 */
export const summaryMoney = (v) => money(v);
/** "$7,127,450" — a ledger line, to the dollar. */
export const ledgerMoney = (v) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v || 0)).toLocaleString("en-US")}`;
// A label goes inside its segment only whole
const segVariants = (s) => [`${money(s.amount)} ${s.label}`];

/**
 * One stacked bar: segments sized by amount (flex), each labelled inside when
 * its whole label fits, otherwise listed under the bar (never an ellipsis).
 */
function FlowBar({ segs, side, picked, onPick, fill, overlay }) {
  return (
    <View style={[styles.flowBar, { flex: fill }]}>
      {segs.map((s, i) => (
        <Pressable
          key={s.key}
          testID={`finances-${side}-${s.key}`}
          onPress={() => onPick(`${side}:${s.key}`)}
          style={[styles.flowSeg, { flex: s.amount, backgroundColor: s.shade.bg }, i > 0 && styles.flowSegGap, picked && picked !== `${side}:${s.key}` && { opacity: 0.4 }]}
        >
          {s.text ? (
            <Text style={[styles.flowSegText, { color: s.shade.ink }]} numberOfLines={1} ellipsizeMode="clip">
              {s.text}
            </Text>
          ) : null}
        </Pressable>
      ))}
      {overlay}
    </View>
  );
}

/** Labels that did not fit inside their segment, listed under the bar. */
function BelowLabels({ segs, side, picked, onPick }) {
  const list = segs.filter((s) => s.below);
  if (!list.length) return null;
  return (
    <View style={styles.flowBelow} testID={`finances-${side}-below`}>
      {list.map((s) => (
        <Pressable key={s.key} style={styles.flowBelowItem} onPress={() => onPick(`${side}:${s.key}`)}>
          <View style={[styles.flowSwatch, { backgroundColor: s.shade.bg }]} />
          <Text style={[styles.flowBelowText, picked === `${side}:${s.key}` && { color: theme.colors.textPrimary }]}>
            {s.label} <Text style={styles.flowBullet}>•</Text> {money(s.amount)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * What a tapped segment is, written in a box right under its own bar (In or
 * Out), centred under the segment and slid sideways so it never runs off the
 * card, with a caret pointing up at it.
 */
const CALLOUT_W = 230;
export function pickText(side, sel, flow) {
  if (!sel) return "";
  return side === "in"
    ? `${sel.label} brings in ${money(sel.amount)} a week · ${Math.round((sel.amount / Math.max(1, flow.in)) * 100)}% of income`
    : `${sel.label} costs ${money(sel.amount)} a week · ${Math.round((sel.amount / Math.max(1, flow.outTotal)) * 100)}% of spending`;
}
export function PickCallout({ side, segs, pickKey, barW, flow, color }) {
  const i = segs.findIndex((s) => s.key === pickKey);
  if (i < 0) return null;
  const sel = segs[i];
  const at = calloutLayout({ start: segmentStarts(segs)[i], width: sel.px, barWidth: barW, boxWidth: CALLOUT_W });
  return (
    <View style={styles.flowCalloutWrap} testID={`finances-${side}-pick`}>
      <View style={[styles.flowCaret, { marginLeft: at.caretLeft, borderBottomColor: color }]} />
      <View style={[styles.flowCallout, { marginLeft: at.boxLeft, width: at.boxWidth || undefined, borderColor: color }]}>
        <Text style={styles.flowPicked} testID={`finances-${side}-pick-text`}>{pickText(side, sel, flow)}</Text>
      </View>
    </View>
  );
}

/**
 * Money in and out in a usual week (the last USUAL_WEEK_SPAN weeks' average —
 * the same weeklyFlow the Club Office's Money tab shows — building, upgrades,
 * transfers and other one-offs left out): a stacked bar of the income
 * streams (light → dark green) across the full width, then the costs (light →
 * dark red) — shorter by what is left over, or full width when they outrun the
 * income — with what is left over or short written above it, and the cost
 * breakdown listed under the card. Tap a segment for its figure.
 */
function UsualWeekCard({ state, estWidth }) {
  const flow = useMemo(() => weeklyFlow(state, USUAL_WEEK_SPAN), [state.finances, state.weeklyReport]);
  const [picked, setPicked] = useState(null);
  // The bars' real width (first frame: the screen-width estimate)
  const [barW, setBarW] = useState(Math.max(0, estWidth || 0));
  if (!flow.weeks || (!flow.in && !flow.outTotal)) {
    return (
      <View style={styles.graphCard} testID="finances-usual-week">
        <View style={styles.graphHead}>
          <Ionicons name="swap-vertical" size={14} color={theme.colors.accent} />
          <Text style={styles.graphTitle}>A Usual Week</Text>
        </View>
        <Text style={styles.flowEmpty}>Play a week to see where the money comes from and goes.</Text>
      </View>
    );
  }
  // In always spans the full width; Out is on the In scale, or full width when it outruns In
  const bars = flowScales(flow.in, flow.outTotal);
  const leftOver = bars.leftOver;
  const inShades = shadeRamp(flow.income.length, IN_LIGHT, IN_DARK, "#04210F", "#F2FFF6");
  const outShades = shadeRamp(flow.out.length, OUT_LIGHT, OUT_DARK, "#2A0610", "#FFF1F3");
  const lay = (list, shades, scale) =>
    layoutSegments(
      list.map((s, i) => ({ ...s, shade: shades[i] })),
      { scale, barWidth: barW, variants: segVariants, fontSize: SEG_FONT },
    );
  const inSegs = lay(flow.income, inShades, bars.inScale);
  const outSegs = lay(flow.out, outShades, bars.outScale);
  const pick = (key) => setPicked((p) => (p === key ? null : key));
  const [pickSide, pickKey] = String(picked || "").split(":");
  const onLayout = (e) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - barW) > 1) setBarW(w);
  };

  return (
    <View style={styles.graphCard} testID="finances-usual-week">
      <View style={styles.graphHead}>
        <Ionicons name="swap-vertical" size={14} color={theme.colors.accent} />
        <Text style={styles.graphTitle}>A Usual Week</Text>
        <Text style={styles.graphNote}>
          Avg of last {flow.weeks} week{flow.weeks === 1 ? "" : "s"} · no building
        </Text>
      </View>

      <View onLayout={onLayout}>
        {/* In */}
        <View style={styles.flowHead}>
          <Text style={[styles.flowHeadText, { color: IN_GREEN }]}>In</Text>
          <Text style={styles.flowBullet}>•</Text>
          <Text style={[styles.flowHeadText, { color: IN_GREEN }]} testID="finances-usual-in">{money(flow.in)}</Text>
        </View>
        <View style={styles.flowBarRow}>
          {flow.in > 0 && <FlowBar segs={inSegs} side="in" picked={picked} onPick={pick} fill={1} />}
        </View>
        {pickSide === "in" && <PickCallout side="in" segs={inSegs} pickKey={pickKey} barW={barW} flow={flow} color={IN_GREEN} />}
        <BelowLabels segs={inSegs} side="in" picked={picked} onPick={pick} />

        {/* Out: on the In scale while it fits, else full width (the shortfall is written above it) */}
        <View style={[styles.flowHead, { marginTop: 12 }]}>
          <Text style={[styles.flowHeadText, { color: OUT_RED }]}>Out</Text>
          <Text style={styles.flowBullet}>•</Text>
          <Text style={[styles.flowHeadText, { color: OUT_RED }]} testID="finances-usual-out">{money(flow.outTotal)}</Text>
        </View>
        {/* What is left over (or short) sits above the right end of the bar and may run over the red */}
        {leftOver !== 0 && (
          <Text style={[styles.flowLeftText, { color: leftOver > 0 ? IN_GREEN : OUT_RED }]} testID="finances-usual-left" numberOfLines={1}>
            {leftOver > 0 ? `${money(leftOver)} • left over` : `${money(-leftOver)} • short`}
          </Text>
        )}
        <View style={styles.flowBarRow}>
          {flow.outTotal > 0 && (
            <FlowBar
              segs={outSegs}
              side="out"
              picked={picked}
              onPick={pick}
              fill={flow.outTotal}
            />
          )}
          {leftOver > 0 && <View style={[styles.flowLeft, { flex: leftOver }, flow.outTotal > 0 && styles.flowSegGapWide]} />}
        </View>
        {pickSide === "out" && <PickCallout side="out" segs={outSegs} pickKey={pickKey} barW={barW} flow={flow} color={OUT_RED} />}
      </View>

      {outSegs.length > 0 && (
        <View style={styles.flowLegend} testID="finances-usual-costs">
          {outSegs.map((s) => (
            <View key={s.key} style={styles.flowLegendRow}>
              <View style={[styles.flowSwatch, { backgroundColor: s.shade.bg }]} />
              <Ionicons name={s.icon} size={13} color={OUT_RED} />
              <Text style={styles.flowLegendText} numberOfLines={1}>
                {s.label} <Text style={styles.flowBullet}>•</Text> {money(s.amount)}
              </Text>
              <Text style={styles.flowLegendPct}>{Math.round((s.amount / Math.max(1, flow.outTotal)) * 100)}%</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const FinancesScreen = ({ navigation }) => {
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { headerTop, compact, split, width } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const season = state.currentSeason;
  // Split screen (a phone on its side, a tablet): budget, graph and a usual week | the ledger
  const SPLIT = { leftFlex: 1.15, rightFlex: 1 };
  // A phone on its side too narrow to split: the budget card shrinks to one row
  const slimCard = compact && !split;
  // First-frame estimate only; LineChart measures the card it sits in.
  const graphW = (split ? paneWidths(width, SPLIT).left : width) - 56;
  const budget = playerTeam?.budget || 0;
  // Top flights: the season-end merit payment for the current place (money.js)
  const merit = useMemo(() => {
    try {
      return projectedMerit(state);
    } catch (e) {
      return null;
    }
  }, [state.league, state.teams, state.leagueData, state.playerTeam]);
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

  const shortMoney = money;

  const getTypeIcon = (type) => {
    switch (type) {
      case "transfer_in": return { icon: "arrow-down-circle", color: "#FF3B30" };
      case "transfer_out": return { icon: "arrow-up-circle", color: "#34C759" };
      case "wage": return { icon: "cash-outline", color: "#FF9500" };
      case "prize": return { icon: "trophy-outline", color: "#FFD700" };
      case "coins": return { icon: "ellipse", color: "#F6C445" };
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
            {isPositive ? "+" : "-"}{ledgerMoney(Math.abs(item.amount))}
          </Text>
          <Text style={[styles.financeBalance, fundsStyle(item.balance)]}>
            Bal: {ledgerMoney(item.balance)}
          </Text>
        </View>
      </View>
    );
  };

  const summaryEl = (
    <View style={[styles.summaryRow, slimCard && styles.summaryRowInline]}>
      <View style={styles.summaryItem}>
        <Text style={styles.summaryLabel}>Spent</Text>
        <Text style={[styles.summaryValue, { color: "#FF3B30" }]}>
          {money(
            Math.abs(finances
              .filter((f) => f.amount < 0)
              .reduce((s, f) => s + f.amount, 0)),
          )}
        </Text>
      </View>
      <View style={styles.summaryItem}>
        <Text style={styles.summaryLabel}>Earned</Text>
        <Text style={[styles.summaryValue, { color: "#34C759" }]}>
          {money(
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
  );

  {/* Budget Card */}
  const budgetCardEl = playerTeam && (
    <View style={[styles.budgetCard, slimCard && styles.budgetCardSlim, split && styles.budgetCardInPane]}>
      <View style={styles.budgetRow}>
        <TeamBadge
          teamName={playerTeam.displayName || playerTeam.name}
          teamColor={playerTeam.teamColor || theme.colors.accent}
          logoUrl={playerTeam.teamLogoUrl}
          size={slimCard ? 28 : 36}
        />
        <View style={slimCard ? { marginLeft: 10 } : { flex: 1, marginLeft: 10 }}>
          <Text style={styles.budgetLabel}>Current Budget</Text>
          <Text style={[styles.budgetValue, slimCard && styles.budgetValueSlim, fundsStyle(playerTeam.budget)]} testID="finances-balance">
            {money(playerTeam.budget)}
          </Text>
        </View>
        {/* On a phone on its side the summary sits in the budget row */}
        {slimCard ? summaryEl : null}
      </View>
      {/* Summary stats */}
      {slimCard ? null : summaryEl}
      {/* Top flights: the merit payment for the final place, if the table stayed as it is */}
      {merit ? (
        <View style={styles.meritRow} testID="finances-merit">
          <Ionicons name="trophy" size={13} color="#A78BFA" />
          <Text style={styles.meritText}>
            Season-end merit payment: {merit.position}
            {["th", "st", "nd", "rd"][(merit.position % 100 > 10 && merit.position % 100 < 14) || merit.position % 10 > 3 ? 0 : merit.position % 10]} of {merit.of} now earns {money(merit.amount)} ({money(merit.perPlace)} a place)
          </Text>
        </View>
      ) : null}
    </View>
  );

  const chartsEl = (
    <>
      {/* Weekly Funds Graph */}
      {playerTeam && (
        <View style={styles.graphCard} testID="finances-graph">
          <View style={styles.graphHead}>
            <Ionicons name="trending-up" size={14} color={theme.colors.success} />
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
              <Text style={[styles.graphFootText, { color: fundsColor(budget, "#22C55E") }]}>Now {shortMoney(budget)}</Text>
            </View>
          )}
        </View>
      )}
      {/* Money in and out in a usual week */}
      {playerTeam && <UsualWeekCard state={state} estWidth={graphW} />}
    </>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity
          style={[styles.backBtn, compact && styles.backBtnCompact]}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={compact ? 20 : 24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]}>Finances</Text>
        <View style={{ width: compact ? 32 : 40 }} />
      </View>

      {split ? (
        <SplitPanes
          testID="finances-split"
          leftFlex={SPLIT.leftFlex}
          rightFlex={SPLIT.rightFlex}
          left={
            <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
              {budgetCardEl}
              {chartsEl}
            </ScrollView>
          }
          right={
            <FlatList
              data={finances}
              renderItem={renderFinanceItem}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<Text style={styles.ledgerEmpty}>No transactions yet this season.</Text>}
            />
          }
        />
      ) : (
        <>
          {budgetCardEl}

          {/* Transaction List */}
          <FlatList
            data={finances}
            renderItem={renderFinanceItem}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={chartsEl}
          />
        </>
      )}
    </View>
  );
};

const styles = trackStyles({
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  // A phone on its side: a slim header, the budget card in one row
  headerCompact: { paddingBottom: 6 },
  backBtnCompact: { width: 32, height: 32 },
  headerTitleCompact: { fontSize: 17 },
  budgetCardSlim: { marginTop: 8, paddingVertical: 8, paddingHorizontal: 12 },
  budgetValueSlim: { fontSize: 18, marginTop: 0 },
  meritRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  meritText: { flex: 1, fontSize: 11.5, color: theme.colors.textSecondary },
  summaryRowInline: { flex: 1, marginTop: 0, paddingTop: 0, borderTopWidth: 0, marginLeft: 12 },
  // In the left pane, whose content already pads 16 each side
  budgetCardInPane: { marginHorizontal: 0, marginTop: 8 },
  ledgerEmpty: { fontSize: 12, color: theme.colors.textTertiary, textAlign: "center", paddingVertical: 24 },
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
  // A usual week
  flowEmpty: { fontSize: 12, color: theme.colors.textTertiary, paddingVertical: 14, textAlign: "center" },
  flowHead: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, marginBottom: 6 },
  flowHeadText: { fontSize: 14, fontWeight: "900" },
  flowBullet: { fontSize: 12, fontWeight: "900", color: theme.colors.textTertiary },
  flowBarRow: { flexDirection: "row", height: 30 },
  flowBar: { flexDirection: "row", borderRadius: 8, overflow: "hidden" },
  flowSeg: { minWidth: 4, justifyContent: "center", paddingHorizontal: 7 },
  flowSegGap: { borderLeftWidth: 1.5, borderLeftColor: theme.colors.surface },
  flowSegGapWide: { marginLeft: 4 },
  flowSegText: { fontSize: 11, fontWeight: "900" },
  flowLeft: {
    minWidth: 4,
    borderRadius: 8,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: IN_GREEN,
  },
  // "left over" / "short": above the out bar, right-aligned to its end, free to run over the red
  flowLeftText: { fontSize: 11, fontWeight: "900", textAlign: "right", marginBottom: 3 },
  flowBelow: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4, marginTop: 6 },
  flowBelowItem: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 1 },
  flowBelowText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  flowPicked: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  flowCalloutWrap: { marginTop: 4, alignSelf: "stretch" },
  flowCaret: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
  flowCallout: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    backgroundColor: theme.colors.surface,
  },
  flowLegend: { marginTop: 10, gap: 4 },
  flowLegendRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  flowSwatch: { width: 8, height: 8, borderRadius: 2 },
  flowLegendText: { flex: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  flowLegendPct: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary },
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