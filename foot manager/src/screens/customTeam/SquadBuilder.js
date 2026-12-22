/**
 * SquadBuilder.js — the Squad step of creating a custom club.
 *
 * The budget is what an average club of the chosen league has in its squad
 * (customSquad.leagueBudget). Sign players from the league, the country or
 * the whole world for 75% of their transfer value (SQUAD_DISCOUNT), and/or
 * create your own (PlayerCreator; adding one returns to the Market). 15–22
 * players; confirm is disabled outside that, over budget, or with a weekly
 * wage bill above the league's richest club's (wageBudget: the league's
 * income couldn't carry more). Auto-fill aims at the league's usual squad
 * level with players aged 19–28, inside both budgets.
 *
 * Contract: SquadBuilder({ leagueId, onBack, onComplete })
 *   onComplete({ players, spent, budgetLeft, budget, startingBudget })
 *     players         game-shaped players (squadSource "market" | "created")
 *     startingBudget  cash the club should start with — put it on the custom
 *                     team row as `starting_budget` (gameState reads it)
 * Optional props: dbTeams / dbPlayers (the league rows the Custom Team screen
 * already has; saves a database read and keeps unlicensed names), realNames
 * (inferred from dbTeams when not given), initialPlayers (to come back to a
 * squad already built), initialTab ("market" | "create" | "squad"),
 * replacing ({ name, ovr, level }: the club the new side takes the place of; ovr = the OVR the team list shows).
 *
 * Selection mode (tournament squads, screens/tournament/TournamentSquadPicker.js):
 *   selection = { pool, size, title, subtitle?, mineLabel?, allLabel?, note?, autoPick(pool, squad) }
 * pick exactly `size` players from a given pool — no budget, prices or
 * created players; a "My club" filter shows the pool's players from the
 * manager's club (items with `mine`). onComplete({ players }) gets the items.
 */
import React, { useCallback, useDeferredValue, useEffect, useMemo, useState, memo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, TextInput, FlatList, ActivityIndicator, Alert, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme, themed } from "../../styles/theme";
import { PlayerFace } from "../../components/UI";
import RangeSlider from "../../components/RangeSlider";
import { formatMoney } from "../../utils/clubSystems";
import { useSort, SortArrow } from "../../components/SortControl";
import { sortBy, sortA11yLabel } from "../../utils/sorting";
import { intSteps, rangeToIndices, indicesToRange, rangeLabel } from "../../utils/marketFilters";
import {
  SQUAD_MIN,
  SQUAD_MAX,
  POSITIONS,
  leagueBudget,
  squadSummary,
  cannotAdd,
  autoFill,
  finalizeSquad,
  carriedOver,
  squadSpent,
  squadWages,
  leagueSquadLevel,
  DISCOUNT_PCT,
} from "../../utils/customSquad";
import { SCOPES, inferRealNames, loadLeague, loadCountry, loadWorld, poolItem, mergePools, toMarketPick } from "./squadPool";
import PlayerCreator from "./PlayerCreator";
import { useScreenSize } from "../../utils/useScreenSize";
import SplitPanes from "../../components/SplitPanes";

const POS_COLOR = themed({ GK: theme.colors.goalkeeper, DEF: theme.colors.defender, MID: theme.colors.midfielder, FWD: theme.colors.forward });
// One chip per key; tap the active one to reverse (Price ▲ cheapest first, ▼ priciest first)
const SORTS = [
  { id: "ovr", key: "ovr", label: "OVR", dir: "desc" },
  { id: "price", key: "price", label: "Price", dir: "asc" },
  { id: "age", key: "age", label: "Age", dir: "asc" },
];
const MARKET_SORTS = {
  ovr: { get: (it) => it.overall, dir: "desc", then: (a, b) => a.price - b.price },
  price: { get: (it) => it.price, dir: "asc", then: (a, b) => b.overall - a.overall },
  age: { get: (it) => it.age, dir: "asc", then: (a, b) => b.overall - a.overall },
};
const OVR_STEPS = intSteps([40, 99]);
const LIST_CAP = 300; // rows rendered at once; narrow the filters to see others

const MarketRow = memo(function MarketRow({ item, picked, onToggle, noPrice }) {
  return (
    <TouchableOpacity style={[styles.row, picked && styles.rowPicked]} onPress={() => onToggle(item)} activeOpacity={0.7}>
      <PlayerFace playerId={item.id} name={item.name} size={38} />
      <View style={styles.rowInfo}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          <Text style={{ color: POS_COLOR[item.position], fontWeight: "800" }}>{item.role || item.position}</Text> · {item.age} · {item.teamName}
        </Text>
      </View>
      {noPrice ? (
        item.mine ? <Text style={styles.mineTag}>MY CLUB</Text> : item.generated ? <Text style={[styles.mineTag, { color: theme.colors.textTertiary }]}>NEW</Text> : null
      ) : (
        <View style={styles.rowRight}>
          <Text style={styles.rowPrice}>{formatMoney(item.price)}</Text>
          <Text style={styles.rowWas}>{formatMoney(item.value)}</Text>
        </View>
      )}
      <View style={[styles.ovr, { borderColor: theme.getOverallColor(item.overall) }]}>
        <Text style={[styles.ovrText, { color: theme.getOverallColor(item.overall) }]}>{item.overall}</Text>
      </View>
      <Ionicons name={picked ? "checkmark-circle" : "add-circle-outline"} size={24} color={picked ? theme.colors.accent : theme.colors.textTertiary} />
    </TouchableOpacity>
  );
});

/** Pick-exactly-N summary (selection mode): count, positions, whether it can be confirmed. */
function selectionSummary(squad, size) {
  const positions = Object.fromEntries(POSITIONS.map((p) => [p, squad.filter((x) => x.position === p).length]));
  const count = squad.length;
  const warnings = [];
  if (!positions.GK) warnings.push("No goalkeeper");
  else if (positions.GK < 2) warnings.push("Only one goalkeeper");
  return {
    count,
    spent: 0,
    left: Infinity,
    positions,
    warnings,
    canConfirm: count === size,
    problems: [count < size ? `Pick ${size - count} more` : `${count - size} too many — remove some`],
  };
}

export default function SquadBuilder({ leagueId, onBack, onComplete, dbTeams, dbPlayers, realNames: realNamesProp, initialPlayers, initialTab = "market", replacing, selection }) {
  const sel = selection || null;
  const realNames = inferRealNames(dbTeams, realNamesProp);
  const insets = useSafeAreaInsets();
  // Clear of the home indicator / navigation bar, with room to breathe
  const bottomPad = Math.max(insets.bottom, 8) + 8;
  // A phone on its side: the summary can't stay pinned above the list (it would
  // fill the screen). Wide enough → summary + Confirm in a left pane, the pool on
  // the right; narrower → only the title row and tabs stay, the rest scrolls.
  const { compact, split } = useScreenSize();
  const sideBySide = compact && split;
  const scrollTop = compact && !split;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [money, setMoney] = useState({ budget: 0, clubBudget: 0 });
  const [pools, setPools] = useState({ league: [], country: null, world: null });
  const [scope, setScope] = useState(sel ? "all" : "league");
  const [scopeLoading, setScopeLoading] = useState(false);
  const [squad, setSquad] = useState(() => initialPlayers || []);
  const [tab, setTab] = useState(initialTab);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState("ALL");
  const { key: sort, dir: sortDir, onSort } = useSort("ovr", "desc", SORTS);
  const [affordable, setAffordable] = useState(false);
  const [ovrRange, setOvrRange] = useState([null, null]);
  const [showFilters, setShowFilters] = useState(false);
  const deferredQuery = useDeferredValue(query);

  // League pool + budget
  useEffect(() => {
    let live = true;
    if (sel) {
      // Selection mode: the pool is given
      setPools((p) => ({ ...p, league: sel.pool || [] }));
      setLoading(false);
      return undefined;
    }
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const { rows, players } = await loadLeague(leagueId, { dbTeams, dbPlayers, realNames });
        if (!live) return;
        setMoney(leagueBudget(rows, players));
        setPools((p) => ({ ...p, league: players.map(poolItem) }));
      } catch (e) {
        console.warn("SquadBuilder: league load failed", e);
        if (live) setError("Couldn't load the league's players.");
      }
      if (live) setLoading(false);
    })();
    return () => {
      live = false;
    };
  }, [leagueId, sel?.pool]); // eslint-disable-line react-hooks/exhaustive-deps

  // Country / world pools load the first time they are opened
  useEffect(() => {
    if (sel || scope === "league" || pools[scope]) return;
    let live = true;
    (async () => {
      setScopeLoading(true);
      try {
        const rows = scope === "country" ? await loadCountry(leagueId, realNames) : await loadWorld(realNames);
        if (live) setPools((p) => ({ ...p, [scope]: rows.map(poolItem) }));
      } catch (e) {
        console.warn("SquadBuilder: pool load failed", e);
        if (live) setPools((p) => ({ ...p, [scope]: [] }));
      }
      if (live) setScopeLoading(false);
    })();
    return () => {
      live = false;
    };
  }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const { budget, clubBudget, wageBudget } = money;
  const summary = useMemo(() => (sel ? selectionSummary(squad, sel.size) : squadSummary(squad, budget, wageBudget)), [squad, budget, wageBudget, sel?.size]);
  const pickedIds = useMemo(() => new Set(squad.map((p) => String(p.id))), [squad]);
  // The league's usual squad level (best-16 average) — what auto-fill aims at
  const leagueLevel = useMemo(() => leagueSquadLevel(pools.league), [pools.league]);

  const pool = useMemo(() => {
    if (sel) return scope === "mine" ? pools.league.filter((it) => it.mine) : scope === "former" ? pools.league.filter((it) => it.former) : pools.league;
    if (scope === "league") return pools.league;
    if (scope === "country") return mergePools(pools.league, pools.country || []);
    return mergePools(pools.league, pools.country || [], pools.world || []);
  }, [scope, pools]);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const [lo, hi] = ovrRange;
    let list = pool.filter(
      (it) =>
        (pos === "ALL" || it.position === pos) &&
        (lo == null || it.overall >= lo) &&
        (hi == null || it.overall <= hi) &&
        (!affordable || it.price <= summary.left || pickedIds.has(it.id)) &&
        (!q || it.name.toLowerCase().includes(q) || it.teamName.toLowerCase().includes(q) || it.nationality.toLowerCase().includes(q)),
    );
    return sortBy(list, MARKET_SORTS[sort] ? sort : "ovr", sortDir, MARKET_SORTS);
  }, [pool, deferredQuery, pos, ovrRange, affordable, sort, sortDir, summary.left, pickedIds]);

  const shown = filtered.length > LIST_CAP ? filtered.slice(0, LIST_CAP) : filtered;

  const toggleMarket = useCallback(
    (item) => {
      if (squad.some((p) => String(p.id) === item.id)) {
        setSquad((cur) => cur.filter((p) => String(p.id) !== item.id));
        return;
      }
      if (sel) {
        if (squad.length >= sel.size) {
          Alert.alert("Squad full", `You have picked ${sel.size}. Remove a player in My Squad to make room.`);
          return;
        }
        setSquad((cur) => (cur.some((p) => String(p.id) === item.id) ? cur : [...cur, item]));
        return;
      }
      const why = cannotAdd(squad, budget, item.price, item.wage, wageBudget);
      if (why) {
        const msg = why.startsWith("Squad")
          ? `A squad can have at most ${SQUAD_MAX} players.`
          : why.startsWith("Wage")
            ? `${item.name} earns ${formatMoney(item.wage)}/wk; your wage bill would be ${formatMoney(squadWages(squad) + (item.wage || 0))}/wk. No club in this league pays more than ${formatMoney(wageBudget)}/wk: the league's income can't carry it.`
            : `${item.name} costs ${formatMoney(item.price)}; you have ${formatMoney(budget - squadSpent(squad))} left.`;
        Alert.alert(why, msg);
        return;
      }
      const pick = toMarketPick(item);
      setSquad((cur) => (cur.some((p) => String(p.id) === item.id) ? cur : [...cur, pick]));
    },
    [squad, budget, wageBudget, sel],
  );

  const removePlayer = (id) => setSquad((cur) => cur.filter((p) => String(p.id) !== String(id)));

  const saveCreated = (player) => {
    setSquad((cur) => {
      if (editing) return cur.map((p) => (String(p.id) === String(editing.id) ? player : p));
      return [...cur, player];
    });
    if (editing) {
      setEditing(null);
      setTab("squad");
    } else {
      setTab("market"); // back to signing once he's added
    }
  };

  const runAutoFill = () => {
    if (sel) {
      // Best squad by position, keeping the players already picked
      setSquad(sel.autoPick ? sel.autoPick(pools.league, squad) : squad);
      setTab("squad");
      return;
    }
    const target = Math.max(SQUAD_MIN, Math.min(SQUAD_MAX, 18));
    if (squad.length >= target) {
      Alert.alert("Squad already has " + squad.length, `Auto-fill tops a squad up to ${target}.`);
      return;
    }
    const adds = autoFill(pool, squad, budget, target, toMarketPick, { targetOvr: leagueLevel, wageBudget });
    if (!adds.length) {
      Alert.alert("Nothing fits", "No players fit the budget (or the wage bill) that's left.");
      return;
    }
    setSquad((cur) => [...cur, ...adds]);
    setTab("squad");
  };

  const confirm = () => {
    if (!summary.canConfirm) return;
    const done = () => onComplete?.(sel ? { players: squad } : finalizeSquad(squad, budget, clubBudget));
    if (!summary.positions.GK) {
      Alert.alert("No goalkeeper", "Your squad has no goalkeeper. An outfield player will have to go in goal. Continue anyway?", [
        { text: "Go back", style: "cancel" },
        { text: "Continue", onPress: done },
      ]);
      return;
    }
    done();
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
        <Text style={styles.dim}>Loading players…</Text>
      </View>
    );
  }
  if (error) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="alert-circle" size={36} color={theme.colors.error} />
        <Text style={styles.dim}>{error}</Text>
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostText}>Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const pct = budget > 0 ? Math.min(1, summary.spent / budget) : 0;
  const over = summary.left < 0;
  const carry = carriedOver(clubBudget, summary.left);

  // ── Summary header: title row, money / squad summary, tabs ──
  const toolbarEl = (
    <>
      <View style={styles.toolbar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{sel?.title || "Build your squad"}</Text>
          {sel?.subtitle ? <Text style={styles.subTitle} numberOfLines={1}>{sel.subtitle}</Text> : null}
        </View>
        <TouchableOpacity onPress={runAutoFill} style={styles.autoBtn} testID="sb-autofill">
          <Ionicons name="flash" size={14} color={theme.colors.accent} />
          <Text style={styles.autoText}>{sel ? "Auto-pick" : "Auto-fill"}</Text>
        </TouchableOpacity>
      </View>
    </>
  );
  const summaryEl = (
    <>
      {sel ? (
        <View style={styles.moneyRow}>
          <View style={styles.moneyCell}>
            <Text style={styles.moneyLabel}>Picked</Text>
            <Text style={[styles.moneyValue, { color: summary.canConfirm ? theme.colors.accent : theme.colors.textPrimary }]} testID="sb-picked">
              {summary.count}
              <Text style={styles.moneyOf}>/{sel.size}</Text>
            </Text>
          </View>
          <View style={styles.moneyCell}>
            <Text style={styles.moneyLabel}>Pool</Text>
            <Text style={styles.moneyValue}>{pools.league.length}</Text>
          </View>
          <View style={[styles.moneyCell, { alignItems: "flex-end" }]}>
            <Text style={styles.moneyLabel}>{sel.mineLabel || "My club"}</Text>
            <Text style={styles.moneyValue}>{pools.league.filter((it) => it.mine).length}</Text>
          </View>
        </View>
      ) : null}
      {!sel && (
      <View style={styles.moneyRow}>
        <View style={styles.moneyCell}>
          <Text style={styles.moneyLabel}>Budget</Text>
          <Text style={styles.moneyValue}>{formatMoney(budget)}</Text>
        </View>
        <View style={styles.moneyCell}>
          <Text style={styles.moneyLabel}>Spent</Text>
          <Text style={styles.moneyValue}>{formatMoney(summary.spent)}</Text>
        </View>
        <View style={styles.moneyCell}>
          <Text style={styles.moneyLabel}>Left</Text>
          <Text style={[styles.moneyValue, { color: over ? theme.colors.error : theme.colors.success }]}>{formatMoney(summary.left)}</Text>
        </View>
        <View style={[styles.moneyCell, { alignItems: "flex-end" }]}>
          <Text style={styles.moneyLabel}>Squad</Text>
          <Text style={[styles.moneyValue, { color: summary.count < SQUAD_MIN || summary.count > SQUAD_MAX ? theme.colors.warning : theme.colors.textPrimary }]}>
            {summary.count}
            <Text style={styles.moneyOf}>/{SQUAD_MAX}</Text>
          </Text>
        </View>
      </View>
      )}
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${(sel ? Math.min(1, summary.count / sel.size) : pct) * 100}%`, backgroundColor: over ? theme.colors.error : theme.colors.success }]} />
      </View>
      {!sel && summary.wageBudget ? (
        <View style={styles.moneyRow} testID="sb-wages">
          <View style={styles.moneyCell}>
            <Text style={styles.moneyLabel}>Wage bill</Text>
            <Text style={[styles.moneyValue, { color: summary.wagesLeft < 0 ? theme.colors.error : theme.colors.textPrimary }]}>
              {formatMoney(summary.wages)}
              <Text style={styles.moneyOf}>/wk</Text>
            </Text>
          </View>
          <View style={[styles.moneyCell, { flex: 3, alignItems: "flex-end" }]}>
            <Text style={styles.moneyLabel}>League limit (richest club's bill)</Text>
            <Text style={[styles.moneyValue, { color: summary.wagesLeft < 0 ? theme.colors.error : theme.colors.success }]}>
              {formatMoney(summary.wageBudget)}
              <Text style={styles.moneyOf}>/wk · {summary.wagesLeft < 0 ? `${formatMoney(-summary.wagesLeft)} over` : `${formatMoney(summary.wagesLeft)} left`}</Text>
            </Text>
          </View>
        </View>
      ) : null}
      <View style={styles.posRow}>
        {POSITIONS.map((p) => (
          <View key={p} style={[styles.posPill, { borderColor: POS_COLOR[p] + "66" }, p === "GK" && !summary.positions.GK && styles.posPillWarn]}>
            <Text style={[styles.posPillText, { color: POS_COLOR[p] }]}>{p}</Text>
            <Text style={styles.posPillNum}>{summary.positions[p]}</Text>
          </View>
        ))}
        <Text style={styles.minText} numberOfLines={1}>
          {sel ? (summary.count < sel.size ? `${sel.size - summary.count} more needed` : summary.count === sel.size ? "Squad complete" : `${summary.count - sel.size} too many`) : summary.count < SQUAD_MIN ? `${SQUAD_MIN - summary.count} more needed` : `Min ${SQUAD_MIN} · max ${SQUAD_MAX}`}
        </Text>
      </View>
      {summary.warnings.length > 0 && (
        <View style={styles.warnRow}>
          <Ionicons name="warning" size={13} color={theme.colors.warning} />
          <Text style={styles.warnText}>{summary.warnings.join(" · ")}</Text>
        </View>
      )}
    </>
  );
  const segmentEl = (
    <>
      {/* Segmented control */}
      <View style={styles.segment}>
        {[
          { id: "market", label: sel ? "Pool" : "Market", icon: sel ? "list" : "cart" },
          ...(sel ? [] : [{ id: "create", label: editing ? "Edit player" : "Create", icon: "person-add" }]),
          { id: "squad", label: `My Squad (${summary.count})`, icon: "people" },
        ].map((s) => (
          <TouchableOpacity key={s.id} onPress={() => setTab(s.id)} style={[styles.segBtn, tab === s.id && styles.segBtnOn]}>
            <Ionicons name={s.icon} size={14} color={tab === s.id ? theme.colors.primary : theme.colors.textSecondary} />
            <Text style={[styles.segText, tab === s.id && styles.segTextOn]} numberOfLines={1}>
              {s.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </>
  );
  const header = (
    <View style={styles.summary}>
      {toolbarEl}
      {summaryEl}
      {segmentEl}
    </View>
  );
  // Landscape, narrow: the title row and tabs stay; the summary scrolls with the list
  const pinned = (
    <View style={[styles.summary, { paddingBottom: 6 }]} testID="sb-pinned">
      {toolbarEl}
      {segmentEl}
    </View>
  )

  // ── Market ──
  const filtersEl = (
      <View style={styles.filters}>
        <View style={styles.scopeRow}>
          {(sel
            ? [
                { id: "all", label: sel.allLabel || "All players" },
                { id: "mine", label: sel.mineLabel || "My club" },
                // Players of the clubs the manager had before (tournament squads)
                ...((sel.pool || []).some((it) => it.former) ? [{ id: "former", label: sel.formerLabel || "Former clubs" }] : []),
              ]
            : SCOPES
          ).map((s) => (
            <TouchableOpacity key={s.id} testID={`sb-scope-${s.id}`} onPress={() => setScope(s.id)} style={[styles.scopeBtn, scope === s.id && styles.scopeBtnOn]}>
              <Text style={[styles.scopeText, scope === s.id && styles.scopeTextOn]}>{s.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity onPress={() => setShowFilters((v) => !v)} style={[styles.filterToggle, showFilters && styles.scopeBtnOn]}>
            <Ionicons name="options" size={16} color={showFilters ? theme.colors.accent : theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={16} color={theme.colors.textTertiary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Name, club or nation…"
            placeholderTextColor={theme.colors.textTertiary}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={theme.colors.textTertiary} />
            </TouchableOpacity>
          ) : null}
        </View>
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow} testID="sb-pos-chips">
          {["ALL", ...POSITIONS].map((p) => (
            <TouchableOpacity key={p} onPress={() => setPos(p)} style={[styles.chip, pos === p && styles.chipOn]}>
              <Text style={[styles.chipText, pos === p && styles.chipTextOn]}>{p === "ALL" ? "All" : p}</Text>
            </TouchableOpacity>
          ))}
          {!sel && <View style={styles.chipDivider} />}
          {!sel && (
            <TouchableOpacity onPress={() => setAffordable((v) => !v)} style={[styles.chip, affordable && styles.chipOn]}>
              <Text style={[styles.chipText, affordable && styles.chipTextOn]}>Affordable</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
        {showFilters && (
          <View style={styles.moreFilters}>
            <View style={styles.sortRow}>
              <Text style={styles.filterLabel}>Sort</Text>
              {SORTS.map((s) => (
                <TouchableOpacity
                  key={s.id}
                  testID={`sb-sort-${s.id}`}
                  onPress={() => onSort(s.id)}
                  style={[styles.miniChip, sort === s.id && styles.chipOn, { flexDirection: "row", alignItems: "center", gap: 3 }]}
                  accessibilityRole="button"
                  accessibilityLabel={sortA11yLabel(s.label, s.id, sort === s.id, sortDir)}
                >
                  <Text style={[styles.miniChipText, sort === s.id && styles.chipTextOn]}>{s.label}</Text>
                  {sort === s.id ? <SortArrow dir={sortDir} size={10} /> : null}
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.rangeHead}>
              <Text style={styles.filterLabel}>Overall</Text>
              <Text style={styles.rangeValue}>{rangeLabel(ovrRange)}</Text>
            </View>
            {(() => {
              const [a, b] = rangeToIndices(ovrRange, OVR_STEPS);
              return <RangeSlider steps={OVR_STEPS.length} low={a} high={b} onChange={(ix) => setOvrRange(indicesToRange(ix, OVR_STEPS))} />;
            })()}
          </View>
        )}
      </View>
  );
  // Landscape: the summary (narrow) and filters scroll away with the list
  const listTop = (
    <>
      {scrollTop ? <View style={[styles.summary, styles.summaryInList]} testID="sb-summary-scroll">{summaryEl}</View> : null}
      {compact ? <View style={styles.filtersInList}>{filtersEl}</View> : null}
    </>
  );
  const market = (
    <View style={{ flex: 1 }}>
      {compact ? null : filtersEl}
      {scopeLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent} />
          <Text style={styles.dim}>Loading {scope === "world" ? "every club in the world" : "the country's other divisions"}…</Text>
        </View>
      ) : (
        <FlatList showsVerticalScrollIndicator={false}
          data={shown}
          keyExtractor={(it) => it.id}
          renderItem={({ item }) => <MarketRow item={item} picked={pickedIds.has(item.id)} onToggle={toggleMarket} noPrice={!!sel} />}
          extraData={pickedIds}
          initialNumToRender={14}
          maxToRenderPerBatch={20}
          windowSize={9}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.listPad, { paddingBottom: 90 + bottomPad }]}
          ListHeaderComponent={
            <>
            {listTop}
            <Text style={styles.listNote}>
              {filtered.length.toLocaleString()} player{filtered.length === 1 ? "" : "s"} · {sel ? sel.note || `pick ${sel.size}` : `${DISCOUNT_PCT}% off transfer value`}
              {filtered.length > LIST_CAP ? ` · showing the top ${LIST_CAP}` : ""}
            </Text>
            </>
          }
          ListEmptyComponent={<Text style={[styles.dim, { textAlign: "center", marginTop: 30 }]}>No players match.</Text>}
        />
      )}
    </View>
  );

  // ── My squad ──
  const byPos = POSITIONS.map((p) => ({ p, list: squad.filter((x) => x.position === p).sort((a, b) => b.overall - a.overall) }));
  const mySquad = (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.listPad, { paddingBottom: 90 + bottomPad }]}>
      {scrollTop ? <View style={[styles.summary, styles.summaryInList]}>{summaryEl}</View> : null}
      {!squad.length && (
        <View style={styles.empty}>
          <Ionicons name="people-outline" size={40} color={theme.colors.textTertiary} />
          <Text style={styles.emptyTitle}>No players yet</Text>
          <Text style={styles.dim}>{sel ? "Pick players from the pool, or tap Auto-pick." : "Sign players in the Market, create your own, or tap Auto-fill."}</Text>
        </View>
      )}
      {byPos.map(({ p, list }) =>
        list.length ? (
          <View key={p} style={{ marginBottom: 10 }}>
            <Text style={[styles.groupHead, { color: POS_COLOR[p] }]}>
              {p} · {list.length}
            </Text>
            {list.map((pl) => (
              <View key={pl.id} style={styles.row}>
                <PlayerFace playerId={pl.id} name={pl.name} size={38} />
                <View style={styles.rowInfo}>
                  <Text style={styles.rowName} numberOfLines={1}>
                    {pl.name}
                    {pl.isCreated ? <Text style={styles.madeTag}>  CREATED</Text> : null}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {String(pl.originalPositions || pl.position).split(",")[0]} · {pl.age} · {pl.isCreated ? pl.nationality : pl.squadFrom?.teamName || pl.teamName}
                  </Text>
                </View>
                {sel ? (
                  pl.mine ? <Text style={styles.mineTag}>MY CLUB</Text> : null
                ) : (
                  <View style={styles.rowRight}>
                    <Text style={styles.rowPrice}>{formatMoney(pl.squadPrice)}</Text>
                    <Text style={styles.rowWas}>{formatMoney(pl.wage)}/wk</Text>
                  </View>
                )}
                <View style={[styles.ovr, { borderColor: theme.getOverallColor(pl.overall) }]}>
                  <Text style={[styles.ovrText, { color: theme.getOverallColor(pl.overall) }]}>{pl.overall}</Text>
                </View>
                {pl.isCreated && (
                  <TouchableOpacity
                    hitSlop={6}
                    onPress={() => {
                      setEditing(pl);
                      setTab("create");
                    }}
                  >
                    <Ionicons name="create-outline" size={21} color={theme.colors.sky} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity hitSlop={6} onPress={() => removePlayer(pl.id)}>
                  <Ionicons name="close-circle" size={22} color={theme.colors.error} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null,
      )}
      {squad.length > 0 && !sel && (
        <Text style={styles.carryNote}>
          A normal club here starts with {formatMoney(clubBudget)} in the bank. Up to {formatMoney(clubBudget)} of unspent squad budget is added to it
          {carry > 0 ? ` (currently ${formatMoney(carry)})` : ""}.
        </Text>
      )}
      {replacing?.name ? (
        <Text style={styles.carryNote}>
          Your club takes the place of {replacing.name}{replacing.ovr ? ` (OVR ${replacing.ovr})` : ""}, the league's lowest-rated side
          {replacing.level ? ` (squad level ${Math.round(replacing.level)}; the league's usual is ${leagueLevel ? Math.round(leagueLevel) : "—"})` : ""}.
        </Text>
      ) : null}
    </ScrollView>
  );

  const editBudget = editing ? summary.left + (editing.squadPrice || 0) : summary.left;

  const confirmEl = (
          <TouchableOpacity style={[styles.confirmBtn, !summary.canConfirm && styles.confirmOff, compact && styles.confirmCompact]} onPress={confirm} disabled={!summary.canConfirm} testID="sb-confirm">
            <Ionicons name="checkmark" size={18} color={summary.canConfirm ? theme.colors.primary : theme.colors.textTertiary} />
            <Text style={[styles.confirmText, !summary.canConfirm && { color: theme.colors.textTertiary }]} numberOfLines={2}>
              {summary.canConfirm ? `Confirm squad (${summary.count})` : summary.problems[0]}
            </Text>
          </TouchableOpacity>
  );
  const body = (
      <View style={{ flex: 1 }}>
        {tab === "market" && market}
        {tab === "create" && (
          <PlayerCreator
            key={editing ? `edit_${editing.id}` : "new"}
            budgetLeft={editBudget}
            squadFull={squad.length >= SQUAD_MAX}
            initial={editing}
            bottomInset={bottomPad}
            onSave={saveCreated}
            onCancel={() => {
              setEditing(null);
              setTab("squad");
            }}
          />
        )}
        {tab === "squad" && mySquad}
      </View>
  );

  // Landscape, wide: summary, tabs and Confirm on the left (scrolling), the pool / squad on the right
  if (sideBySide) {
    return (
      <View style={styles.container}>
        <SplitPanes
          testID="sb-split"
          leftFlex={0.8}
          rightFlex={1.3}
          left={
            <View style={{ flex: 1 }}>
              <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 8 }}>
                <View style={[styles.summary, { borderBottomWidth: 0 }]}>
                  {toolbarEl}
                  {summaryEl}
                  {segmentEl}
                </View>
              </ScrollView>
              {tab !== "create" ? <View style={[styles.confirmSide, { paddingBottom: bottomPad }]}>{confirmEl}</View> : null}
            </View>
          }
          right={body}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {scrollTop ? (
        <View style={[styles.summary, { paddingBottom: 6 }]} testID="sb-pinned">
          {toolbarEl}
          {segmentEl}
        </View>
      ) : (
        header
      )}
      {body}
      {tab !== "create" && (
        <View style={[styles.confirmBar, { paddingBottom: bottomPad + 4 }, compact && { paddingTop: 6 }]}>
          {confirmEl}
        </View>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 },
  dim: { fontSize: 12, color: theme.colors.textSecondary, textAlign: "center" },
  summary: {
    backgroundColor: theme.colors.secondary,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  toolbar: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  backBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginLeft: -6 },
  title: { flex: 1, fontSize: 17, fontWeight: "800", color: theme.colors.textPrimary },
  subTitle: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1 },
  mineTag: { fontSize: 9, fontWeight: "900", letterSpacing: 0.5, color: theme.colors.accent },
  autoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.accent + "22",
    borderWidth: 1,
    borderColor: theme.colors.accent + "44",
  },
  autoText: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },
  moneyRow: { flexDirection: "row" },
  moneyCell: { flex: 1 },
  moneyLabel: { fontSize: 10, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase", letterSpacing: 0.4 },
  moneyValue: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 1 },
  moneyOf: { fontSize: 12, fontWeight: "700", color: theme.colors.textTertiary },
  bar: { height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceSecondary, marginTop: 8, overflow: "hidden" },
  barFill: { height: 5, borderRadius: 3 },
  posRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  posPill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, borderWidth: 1, backgroundColor: theme.colors.surface },
  posPillWarn: { borderColor: theme.colors.warning, backgroundColor: theme.colors.amberSoft },
  posPillText: { fontSize: 10, fontWeight: "900" },
  posPillNum: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  minText: { flex: 1, textAlign: "right", fontSize: 11, color: theme.colors.textTertiary },
  warnRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  warnText: { fontSize: 11, fontWeight: "700", color: theme.colors.warning },
  segment: { flexDirection: "row", backgroundColor: theme.colors.surface, borderRadius: 10, padding: 3, marginTop: 10, gap: 3 },
  segBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, borderRadius: 8 },
  segBtnOn: { backgroundColor: theme.colors.accent },
  segText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  segTextOn: { color: theme.colors.primary },
  filters: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6, gap: 8 },
  scopeRow: { flexDirection: "row", gap: 6 },
  scopeBtn: { flex: 1, alignItems: "center", paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surface },
  scopeBtnOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accent + "1F" },
  scopeText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  scopeTextOn: { color: theme.colors.accent },
  filterToggle: { width: 40, alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surface },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.textPrimary, padding: 0 },
  // the position chips: never squeezed by the list below, room under the chips
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chipRow: { gap: 6, alignItems: "center", paddingTop: 2, paddingBottom: 6, paddingRight: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.cardBorder },
  chipOn: { backgroundColor: theme.colors.accent + "22", borderColor: theme.colors.accent },
  chipText: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary },
  chipTextOn: { color: theme.colors.accent },
  chipDivider: { width: 1, height: 18, backgroundColor: theme.colors.cardBorder, marginHorizontal: 2 },
  moreFilters: { backgroundColor: theme.colors.surface, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: theme.colors.cardBorder },
  sortRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  filterLabel: { fontSize: 11, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase", marginRight: 2 },
  miniChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.cardBorder },
  miniChipText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  rangeHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  rangeValue: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  listPad: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 96 },
  listNote: { fontSize: 11, color: theme.colors.textTertiary, marginBottom: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    padding: 9,
    marginBottom: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  rowPicked: { borderColor: theme.colors.accent, borderWidth: 1.5 },
  rowInfo: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  rowMeta: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  rowRight: { alignItems: "flex-end" },
  rowPrice: { fontSize: 13, fontWeight: "800", color: theme.colors.accent },
  rowWas: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 1 },
  madeTag: { fontSize: 9, fontWeight: "900", color: theme.colors.violet },
  ovr: { width: 34, height: 34, borderRadius: 7, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  ovrText: { fontSize: 14, fontWeight: "900" },
  groupHead: { fontSize: 12, fontWeight: "900", marginBottom: 6, marginTop: 4, letterSpacing: 0.5 },
  empty: { alignItems: "center", gap: 6, marginTop: 50 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: theme.colors.textPrimary },
  carryNote: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 6, lineHeight: 15 },
  confirmBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 12,
    backgroundColor: theme.colors.secondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  confirmBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.accent },
  confirmOff: { backgroundColor: theme.colors.surfaceSecondary },
  confirmCompact: { paddingVertical: 9 },
  confirmSide: { paddingHorizontal: 12, paddingTop: 8, backgroundColor: theme.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  summaryInList: { marginHorizontal: -14, marginTop: -8, marginBottom: 4 },
  filtersInList: { marginHorizontal: -14 },
  confirmText: { fontSize: 15, fontWeight: "800", color: theme.colors.primary },
  ghostBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder },
  ghostText: { fontSize: 14, fontWeight: "700", color: theme.colors.textSecondary },
});
