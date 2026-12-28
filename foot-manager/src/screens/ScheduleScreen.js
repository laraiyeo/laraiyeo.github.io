/**
 * ScheduleScreen — the manager's whole season on one page (Home > Full
 * schedule): every fixture of every competition in date and kick-off order,
 * grouped by month, with the opponent, home/away, the competition and the
 * result of the games already played. Opens scrolled to the next game.
 * Tap a result for its match report; tap the next game to play it, any other
 * upcoming game to open its week in Fixtures. Cup rounds still to be drawn
 * show as "opponent to be drawn" while the club is in the cup.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { useGame } from "../context/GameContext";
import { theme, themed } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { teamById } from "../utils/teamLookup";
import { isNeutral, neutralVenue } from "../utils/venues";
import { competitionTag } from "../utils/matchContext";
import { getNextFixture } from "../utils/weekFlow";
import { teamSchedule, matchDateOf, kickoffLabel, dateLabel, MONTHS, fixtureKind } from "../utils/schedule";

const RES_COLOR = themed({ W: theme.colors.win || "#22C55E", D: theme.colors.draw || "#F5B942", L: theme.colors.loss || "#F0526B" });
const JS_DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const FILTERS = [
  { id: "all", label: "All" },
  { id: "league", label: "League" },
  { id: "cup", label: "Cups" },
  { id: "euro", label: "Europe" },
  { id: "friendly", label: "Friendlies" },
];
const filterOf = (m) => {
  const k = fixtureKind(m);
  if (k === "league") return "league";
  if (k === "euro") return "euro";
  if (k === "friendly") return "friendly";
  return "cup";
};

function resultOf(m, home) {
  if (!m.played) return null;
  const my = home ? m.homeScore : m.awayScore;
  const th = home ? m.awayScore : m.homeScore;
  if (my !== th) return my > th ? "W" : "L";
  if (m.shootout) return (home ? m.shootout.home > m.shootout.away : m.shootout.away > m.shootout.home) ? "W" : "L";
  return "D";
}

/**
 * Where to scroll so a row (content y `rowY`, height `rowH`) is in view, given
 * the list's scroll offset and viewport height. `y` is null when the whole row
 * is already on screen (the caller just highlights it).
 */
export function jumpTarget({ rowY, rowH = 0, scrollY = 0, viewH = 0, pad = 8 }) {
  if (rowY == null || !Number.isFinite(rowY)) return { y: null, visible: false };
  const visible = viewH > 0 && rowY >= scrollY && rowY + rowH <= scrollY + viewH;
  return { y: visible ? null : Math.max(0, rowY - pad), visible };
}

/** Cup rounds not drawn yet while the club is still in the cup (placeholders). */
const pendingCupRounds = (state) => [state.cup, state.leagueCup].flatMap((cup) => pendingRounds(state, cup));
function pendingRounds(state, cup) {
  const me = String(state.playerTeam);
  if (!cup || cup.season !== state.currentSeason || cup.winner) return [];
  if (!(cup.alive || []).map(String).includes(me) || me in (cup.exitedIn || {})) return [];
  return (cup.rounds || [])
    .filter((r) => !r.drawn && r.week && !(cup.late && r.index < cup.late.at && (cup.late.ids || []).map(String).includes(me)))
    .map((r) => {
      const m = { id: `tbd_${cup.slot || "cup"}_${cup.season}_${r.index}`, week: r.week, day: r.name === "Final" ? 0 : 4, kickoff: r.name === "Final" ? 1050 : 1185, isCup: true, competition: cup.name, round: r.name, season: cup.season };
      return { tbd: true, match: m, date: matchDateOf(m, state.currentSeason), kickoff: m.kickoff, home: null, oppId: null };
    });
}

export default function ScheduleScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { headerTop, compact } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const [filter, setFilter] = useState("all");
  const scrollRef = useRef(null);
  const monthY = useRef({});
  const scrolled = useRef(false);
  const cardY = useRef({}); // month key -> card's y inside its month block
  const nextRow = useRef(null); // { key, y, h } of the next game's row inside its card
  const scrollY = useRef(0);
  const viewH = useRef(0);
  const pendingJump = useRef(false);
  const flashTimer = useRef(null);
  const [flashId, setFlashId] = useState(null);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const all = useMemo(() => {
    const list = [...teamSchedule(state), ...pendingCupRounds(state)];
    return list.sort((a, b) => a.date - b.date || a.kickoff - b.kickoff);
  }, [state.matches, state.playerTeam, state.currentSeason, state.cup, state.leagueCup]);
  const next = useMemo(() => getNextFixture(state), [state.matches, state.playerTeam]);
  const present = useMemo(() => new Set(all.map((e) => filterOf(e.match))), [all]);
  const rows = useMemo(() => (filter === "all" ? all : all.filter((e) => filterOf(e.match) === filter)), [all, filter]);
  const months = useMemo(() => {
    const out = [];
    rows.forEach((e) => {
      const key = `${e.date.getFullYear()}-${e.date.getMonth()}`;
      let g = out[out.length - 1];
      if (!g || g.key !== key) out.push((g = { key, label: `${MONTHS[e.date.getMonth()]} ${e.date.getFullYear()}`, items: [] }));
      g.items.push(e);
    });
    return out;
  }, [rows]);

  const played = all.filter((e) => e.match.played && !e.match.isFriendly);
  const rec = played.reduce(
    (r, e) => {
      const res = resultOf(e.match, e.home);
      r[res] = (r[res] || 0) + 1;
      return r;
    },
    { W: 0, D: 0, L: 0 },
  );
  const toPlay = all.filter((e) => !e.match.played).length;

  // Open on the month of the next game, with that game in view
  const nextKey = next ? (() => {
    const d = matchDateOf(next, state.currentSeason);
    return `${d.getFullYear()}-${d.getMonth()}`;
  })() : null;
  // The next game's row in content coordinates (month block + card + row)
  const nextRowY = () => {
    const r = nextRow.current;
    if (!r || monthY.current[r.key] == null) return null;
    return monthY.current[r.key] + (cardY.current[r.key] || 0) + r.y;
  };
  const scrollToNext = (animated) => {
    const y = nextRowY();
    const fallback = nextKey != null && monthY.current[nextKey] != null ? Math.max(0, monthY.current[nextKey] - 8) : null;
    const t = y == null ? { y: fallback, visible: false } : jumpTarget({ rowY: y, rowH: nextRow.current?.h || 0, scrollY: scrollY.current, viewH: viewH.current });
    if (t.y != null) scrollRef.current?.scrollTo?.({ y: t.y, animated });
    return t;
  };
  const flash = (id) => {
    clearTimeout(flashTimer.current);
    setFlashId(id);
    flashTimer.current = setTimeout(() => setFlashId(null), 1400);
  };
  // Jump to the next game: scroll it into view (showing every competition if a
  // filter hides it) and flash its row, so the button always answers, even
  // when the game is already on screen
  const jumpToNext = () => {
    if (!next) return;
    if (!rows.some((e) => e.match.id === next.id)) {
      pendingJump.current = true;
      setFilter("all");
      flash(next.id);
      return;
    }
    scrollToNext(true);
    flash(next.id);
  };
  // Open with the next game in view: once its row (and its month) have been laid out
  const settle = () => {
    if (pendingJump.current) {
      pendingJump.current = false;
      setTimeout(() => scrollToNext(true), 30);
      return;
    }
    if (scrolled.current) return;
    scrolled.current = true;
    setTimeout(() => scrollToNext(false), 0);
  };
  const onMonthLayout = useCallback(
    (key, y) => {
      monthY.current[key] = y;
      if (key === nextKey && nextRow.current?.key === key) settle();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nextKey],
  );
  const onNextRowLayout = (key, y, h) => {
    nextRow.current = { key, y, h };
    if (monthY.current[key] != null) settle();
  };

  const open = (e) => {
    if (e.tbd) {
      navigation.navigate("Cup");
      return;
    }
    const m = e.match;
    if (m.played) navigation.navigate("MatchDetail", { matchId: m.id });
    else if (next && m.id === next.id && m.week === state.currentWeek) navigation.navigate("MatchDay", { matchId: m.id });
    else navigation.navigate("Main", { screen: "Fixtures", params: { week: m.week } });
  };

  const filterChips = FILTERS.filter((f) => f.id === "all" || present.has(f.id)).map((f) => (
    <TouchableOpacity key={f.id} testID={`schedule-filter-${f.id}`} style={[styles.chip, compact && styles.chipCompact, filter === f.id && styles.chipOn]} onPress={() => setFilter(f.id)}>
      <Text style={[styles.chipText, filter === f.id && styles.chipTextOn]}>{f.label}</Text>
    </TouchableOpacity>
  ));

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="schedule-back">
          <Ionicons name="chevron-back" size={compact ? 18 : 22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <View style={compact ? null : { flex: 1, alignItems: "center" }}>
          <Text style={[styles.title, compact && styles.titleCompact]}>Schedule</Text>
          <Text style={styles.dim}>
            Season {state.currentSeason} · {rec.W}W {rec.D}D {rec.L}L · {toPlay} to play
          </Text>
        </View>
        {/* On a phone on its side the filters sit in the header row */}
        {compact ? (
          <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.filtersInline}>
            {filterChips}
          </ScrollView>
        ) : null}
        <TouchableOpacity
          style={[styles.iconBtn, compact && styles.iconBtnCompact, !next && { opacity: 0.4 }]}
          onPress={jumpToNext}
          disabled={!next}
          testID="schedule-jump-next"
          accessibilityLabel={next ? "Jump to the next game" : "No games left to play"}
        >
          <Ionicons name="locate" size={18} color={theme.colors.accent} />
        </TouchableOpacity>
      </View>

      {compact ? null : <View style={styles.filters}>{filterChips}</View>}

      <ScrollView showsVerticalScrollIndicator={false}
        ref={scrollRef}
        contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 30 }}
        testID="schedule-list"
        onLayout={(ev) => {
          viewH.current = ev.nativeEvent.layout.height;
        }}
        onScroll={(ev) => {
          scrollY.current = ev.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={32}
      >
        {months.length ? (
          months.map((g) => (
            <View key={g.key} onLayout={(ev) => onMonthLayout(g.key, ev.nativeEvent.layout.y)} style={{ marginBottom: 14 }}>
              <View style={styles.monthHead}>
                <Text style={styles.monthTitle}>{g.label}</Text>
                <Text style={styles.dim}>
                  {g.items.length} game{g.items.length === 1 ? "" : "s"}
                </Text>
              </View>
              <View
                style={styles.card}
                onLayout={(ev) => {
                  cardY.current[g.key] = ev.nativeEvent.layout.y;
                }}
              >
                {g.items.map((e, i) => {
                  const m = e.match;
                  const opp = e.oppId != null ? teamById(state, e.oppId) : null;
                  const res = e.tbd ? null : resultOf(m, e.home);
                  const isNext = !!next && m.id === next.id;
                  const kind = filterOf(m);
                  const tag = m.isFriendly ? "Friendly" : `${competitionTag(m, state)}${m.isCup && m.round ? ` · ${m.round}` : ""}`;
                  return (
                    <TouchableOpacity
                      key={`${m.id}`}
                      testID={`schedule-row-${m.id}`}
                      style={[styles.row, i > 0 && styles.rowLine, isNext && styles.rowNext, flashId === m.id && styles.rowFlash]}
                      onLayout={isNext ? (ev) => onNextRowLayout(g.key, ev.nativeEvent.layout.y, ev.nativeEvent.layout.height) : undefined}
                      activeOpacity={0.75}
                      onPress={() => open(e)}
                      accessibilityLabel={`${dateLabel(e.date)} ${kickoffLabel(e.kickoff)}, ${e.tbd ? "opponent to be drawn" : `${isNeutral(m) ? "against" : e.home ? "home to" : "away at"} ${opp?.name || "opponent"}`}, ${tag}`}
                    >
                      <View style={styles.dateBox}>
                        <Text style={styles.dow}>{JS_DOW[e.date.getDay()]}</Text>
                        <Text style={styles.dayNum}>{e.date.getDate()}</Text>
                        <Text style={styles.ko}>{kickoffLabel(e.kickoff)}</Text>
                      </View>
                      {e.tbd ? (
                        <View style={styles.tbdBadge}>
                          <Ionicons name="help" size={16} color={theme.colors.textTertiary} />
                        </View>
                      ) : (
                        <TeamBadge teamName={opp?.name} teamColor={opp?.teamColor} logoUrl={opp?.teamLogoUrl} size={30} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.opp} numberOfLines={1}>
                          {e.tbd ? "Opponent to be drawn" : `${e.home || isNeutral(m) ? "vs" : "@"} ${opp?.name || "Opponent"}`}
                        </Text>
                        <View style={styles.tagRow}>
                          {kind !== "league" ? (
                            <CompetitionLogo
                              name={kind === "friendly" ? null : m.competition}
                              size={16}
                              icon={kind === "friendly" ? "football-outline" : "trophy"}
                              color={kind === "friendly" ? theme.colors.sky : theme.colors.amber}
                            />
                          ) : null}
                          <Text
                            style={[styles.dim, { flex: 1 }, isNext && { color: theme.colors.textSecondary }, kind !== "league" && { color: kind === "friendly" ? theme.colors.sky : theme.colors.amber }]}
                            numberOfLines={1}
                          >
                            {tag} · Wk {m.week}
                          </Text>
                        </View>
                        {m.rescheduled ? (
                          <Text style={[styles.dim, { color: theme.colors.amber }]} numberOfLines={1}>
                            Moved for the {m.rescheduled.reason} final
                          </Text>
                        ) : null}
                      </View>
                      {res ? (
                        <View style={{ alignItems: "flex-end", gap: 3 }}>
                          <View style={[styles.resPill, { backgroundColor: RES_COLOR[res] }]}>
                            <Text style={styles.resText}>{res}</Text>
                          </View>
                          <Text style={styles.score}>
                            {e.home ? m.homeScore : m.awayScore}-{e.home ? m.awayScore : m.homeScore}
                            {m.shootout ? "*" : ""}
                          </Text>
                        </View>
                      ) : e.tbd ? null : (
                        <View style={{ alignItems: "flex-end", gap: 3 }}>
                          <View style={[styles.haPill, { backgroundColor: e.home ? theme.colors.accentSoft : theme.colors.skySoft }]}>
                            <Text style={[styles.haText, { color: e.home ? theme.colors.accent : theme.colors.sky }]}>{e.home ? "H" : "A"}</Text>
                          </View>
                          {isNext ? <Text style={styles.nextTag}>NEXT</Text> : null}
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))
        ) : (
          <Text style={[styles.dim, { textAlign: "center", padding: 24 }]}>No fixtures scheduled.</Text>
        )}
        {all.some((e) => e.match.shootout) ? <Text style={styles.dim}>* decided on penalties</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  // A phone on its side: one slim header row (back · title · filters · next game)
  headerCompact: { paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  iconBtnCompact: { width: 32, height: 32, borderRadius: 16 },
  titleCompact: { fontSize: 17 },
  filtersInline: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  chipCompact: { paddingVertical: 5 },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  monthHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 6, paddingHorizontal: 2 },
  monthTitle: { fontSize: 13, fontWeight: "900", letterSpacing: 0.5, color: theme.colors.textPrimary, textTransform: "uppercase" },
  card: { paddingHorizontal: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  rowNext: { backgroundColor: theme.colors.accentSoft, marginHorizontal: -10, paddingHorizontal: 10 },
  rowFlash: { backgroundColor: theme.alpha ? theme.alpha(theme.colors.accent, 0.32) : theme.colors.accentSoft, borderLeftWidth: 3, borderLeftColor: theme.colors.accent, paddingLeft: 7 },
  dateBox: { width: 50, alignItems: "center" },
  dow: { fontSize: 9, fontWeight: "800", color: theme.colors.textSecondary, textTransform: "uppercase" },
  dayNum: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  ko: { fontSize: 9, fontWeight: "700", color: theme.colors.textSecondary },
  tbdBadge: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 1, borderStyle: "dashed", borderColor: theme.colors.cardBorder },
  opp: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  tagRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  resPill: { minWidth: 20, height: 17, paddingHorizontal: 4, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  resText: { fontSize: 10, fontWeight: "900", color: "#06140D" },
  score: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  haPill: { minWidth: 22, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, alignItems: "center" },
  haText: { fontSize: 10, fontWeight: "900" },
  nextTag: { fontSize: 9, fontWeight: "900", color: theme.colors.accent, letterSpacing: 0.5 },
});
