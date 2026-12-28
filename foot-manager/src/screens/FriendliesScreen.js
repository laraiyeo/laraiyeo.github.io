/**
 * FriendliesScreen — book friendly matches (friendlies.js): pick any club in
 * the world (OVR and fee shown), then a date that suits both clubs. Always at
 * home; up to three a month and one per club a month (a club already booked
 * for a month shows as unavailable for it); cancel ones not yet played
 * (refund policy shown).
 */
import React, { memo, useCallback, useDeferredValue, useMemo, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, FlatList, Modal, Alert } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme, themed } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { teamById } from "../utils/teamLookup";
import { formatMoney } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import { useSort, SortArrow } from "../components/SortControl";
import { sortBy, sortA11yLabel } from "../utils/sorting";
import { matchDate, MONTHS } from "../utils/matchContext";
import useAfterTransition from "../utils/useAfterTransition";
import { byMatchOrder, kickoffText, scheduleOf } from "../utils/schedule";
import {
  friendlyOpponents,
  friendlyOpponent,
  friendlyDates,
  seasonFriendlies,
  friendliesByMonth,
  canSchedule,
  cancelRefund,
  clubOvr,
  monthLabel,
  FRIENDLY_MONTH_CAP,
  FULL_REFUND_WEEKS,
  friendlyBookings,
  rebookReason,
  monthKeyOf,
  dayName,
} from "../utils/friendlies";
import ModalSides from "../components/ModalSides";

// Tap for the natural order (OVR high→low, Fee cheapest first, Name A→Z); tap again to reverse
const SORTS = [
  { id: "ovr", key: "ovr", label: "OVR", dir: "desc" },
  { id: "fee", key: "fee", label: "Fee", dir: "asc" },
  { id: "name", key: "name", label: "Name", dir: "asc" },
];
const OPP_SORTS = {
  ovr: { get: (o) => o.ovr, dir: "desc", then: (a, b) => a.fee - b.fee },
  fee: { get: (o) => o.fee, dir: "asc", then: (a, b) => b.ovr - a.ovr },
  name: { get: (o) => o.name, dir: "asc" },
};
const SCOPES = [
  { id: "league", label: "My league" },
  { id: "country", label: "My country" },
  { id: "all", label: "All clubs" },
];
const RES_COLOR = themed({ W: theme.colors.win, D: theme.colors.draw, L: theme.colors.loss });
// One club in the invite list (memoised: typing in the search box or opening
// a club's dates doesn't redraw every visible row)
// `blocked`: "Already booked in August" when the club is taken for the current month;
// `bookedNote`: the other months it is booked for
const OppRow = memo(function OppRow({ o, myOvr, onPick, blocked, bookedNote }) {
  const diff = Math.round((o.ovr - myOvr) * 10) / 10;
  return (
    <TouchableOpacity testID={`friendly-opp-${o.id}`} style={[styles.oppRow, blocked && { opacity: 0.55 }]} activeOpacity={0.8} onPress={() => onPick(o)} accessibilityHint={blocked || undefined}>
      <TeamBadge teamName={o.name} teamColor={o.color} logoUrl={o.logo} size={30} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{o.name}</Text>
        <Text style={styles.dim} numberOfLines={1}>{o.flag ? `${o.flag} ` : ""}{o.league}</Text>
        {blocked || bookedNote ? (
          <Text style={[styles.dim, { color: theme.colors.amber, fontWeight: "800" }]} numberOfLines={1} testID={blocked ? `friendly-opp-blocked-${o.id}` : undefined}>
            {blocked || bookedNote}
          </Text>
        ) : null}
      </View>
      <View style={styles.ovrBox}>
        <Text style={styles.ovr}>{Math.round(o.ovr)}</Text>
        <Text style={[styles.ovrDiff, { color: diff > 0 ? theme.colors.loss : diff < 0 ? theme.colors.win : theme.colors.textTertiary }]}>{diff > 0 ? `+${diff}` : diff}</Text>
      </View>
      <Text style={styles.fee}>{formatMoney(o.fee)}</Text>
    </TouchableOpacity>
  );
});

const dateText = (m, season) => {
  const d = matchDate(m, season);
  return `${dayName(m.day ?? 0)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} · ${kickoffText(scheduleOf(m).kickoff)}`;
};

export default function FriendliesScreen({ navigation, route }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { headerTop, compact, split, height } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const [query, setQuery] = useState("");
  const { key: sort, dir: sortDir, onSort } = useSort("ovr", "desc", SORTS);
  const [scope, setScope] = useState("league");
  // The ~600-club list is built once the card has slid in (the frame and the
  // booked friendlies show straight away)
  const ready = useAfterTransition();
  const opponents = useMemo(() => (ready ? friendlyOpponents(state) : []), [ready, state.teams, state.world, state.playerTeam, state.euroTeams]);
  // Opened from head-to-head with a club in mind
  const [pick, setPick] = useState(() => (route?.params?.oppId != null ? friendlyOpponent(state, route.params.oppId) : null));
  const [slot, setSlot] = useState(null);
  const onPick = useCallback((o) => {
    setPick(o);
    setSlot(null);
  }, []);
  // Typing stays responsive: the 600-row filter follows a beat behind
  const searchQuery = useDeferredValue(query);

  const me = state.teams.find((t) => t.id === state.playerTeam);
  const myOvr = useMemo(() => clubOvr(state, state.playerTeam), [state.teams, state.playerTeam]);
  const myCountry = useMemo(() => opponents.find((o) => o.sameLeague)?.country || "", [opponents]);
  const booked = useMemo(
    () => seasonFriendlies(state).sort(byMatchOrder),
    [state.matches, state.currentSeason, state.playerTeam],
  );
  const byMonth = useMemo(() => friendliesByMonth(state), [state.matches, state.currentSeason, state.playerTeam]);
  // One friendly per club a month: clubs already booked for this month show as unavailable
  const bookings = useMemo(() => friendlyBookings(state), [state.matches, state.currentSeason, state.playerTeam]);
  const thisMonth = useMemo(() => monthKeyOf(matchDate({ week: state.currentWeek || 1, day: 0, season: state.currentSeason }, state.currentSeason)), [state.currentWeek, state.currentSeason]);

  const list = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let out = opponents.filter((o) => {
      if (scope === "league" && !o.sameLeague) return false;
      if (scope === "country" && myCountry && o.country !== myCountry) return false;
      if (!q) return true;
      return `${o.name} ${o.short || ""} ${o.league}`.toLowerCase().includes(q);
    });
    return sortBy(out, sort, sortDir, OPP_SORTS);
  }, [opponents, searchQuery, sort, sortDir, scope, myCountry]);

  const dates = useMemo(() => (pick ? friendlyDates(state, pick.id) : []), [pick, state.matches, state.currentWeek, state.world, state.cup, state.leagueCup, state.euro]);
  const dateMonths = useMemo(() => {
    const out = [];
    dates.forEach((d) => {
      let g = out.find((x) => x.month === d.month);
      if (!g) out.push((g = { month: d.month, items: [] }));
      g.items.push(d);
    });
    return out;
  }, [dates]);
  const check = useMemo(() => (pick && slot ? canSchedule(state, { oppId: pick.id, week: slot.week, day: slot.day }) : null), [pick, slot, state]);
  const renderOpp = useCallback(
    ({ item }) => {
      const set = bookings.get(String(item.id));
      const blocked = set ? rebookReason(null, item.id, thisMonth, bookings) : "";
      const others = set ? [...set].filter((k) => k !== thisMonth).map((k) => monthLabel(k).split(" ")[0]) : [];
      return <OppRow o={item} myOvr={myOvr} onPick={onPick} blocked={blocked} bookedNote={others.length ? `Already booked in ${others.join(", ")}` : ""} />;
    },
    [myOvr, onPick, bookings, thisMonth],
  );

  const book = () => {
    if (!check?.ok) return;
    dispatch({ type: gameActions.SCHEDULE_FRIENDLY, payload: { oppId: pick.id, week: slot.week, day: slot.day } });
    setPick(null);
    setSlot(null);
  };

  const cancel = (m) => {
    const opp = teamById(state, m.awayTeam === state.playerTeam ? m.homeTeam : m.awayTeam);
    const refund = cancelRefund(state, m);
    Alert.alert(
      "Cancel friendly?",
      `${opp?.name || "Opponent"} on ${dateText(m, state.currentSeason)}. Refund: ${formatMoney(refund)} of the ${formatMoney(m.fee || 0)} fee (${refund >= (m.fee || 0) ? "in full" : "half — less than " + FULL_REFUND_WEEKS + " weeks' notice"}).`,
      [
        { text: "Keep it", style: "cancel" },
        { text: "Cancel friendly", style: "destructive", onPress: () => dispatch({ type: gameActions.CANCEL_FRIENDLY, payload: { matchId: m.id } }) },
      ],
    );
  };

  const heroEl = (
      <View style={[styles.hero]}>
        <Ionicons name="football-outline" size={24} color={theme.colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.heroText}>Friendly matches</Text>
          <Text style={styles.dim}>
            Always at home. Up to {FRIENDLY_MONTH_CAP} a month (one per club a month), on a day both clubs are free (not the day before or after a game). The fee depends on the opponent's level and how much stronger they are than you (OVR {myOvr}). Friendlies give minutes and match sharpness but never count for the table, stats or awards.
          </Text>
        </View>
      </View>
  );

  const seasonEl = (
    <>
      <Text style={styles.section}>This season</Text>
      {Object.keys(byMonth).length ? (
        <View style={styles.chipRow}>
          {Object.entries(byMonth).map(([k, n]) => (
            <View key={k} style={[styles.monthChip, n >= FRIENDLY_MONTH_CAP && { borderColor: theme.colors.amber }]}>
              <Text style={styles.monthChipText}>{monthLabel(k).split(" ")[0].slice(0, 3)} {n}/{FRIENDLY_MONTH_CAP}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {booked.length ? (
        <View style={styles.card}>
          {booked.map((m, i) => {
            const oppId = String(m.homeTeam) === String(state.playerTeam) ? m.awayTeam : m.homeTeam;
            const opp = teamById(state, oppId);
            const home = String(m.homeTeam) === String(state.playerTeam);
            const my = home ? m.homeScore : m.awayScore;
            const th = home ? m.awayScore : m.homeScore;
            const res = m.played ? (my > th ? "W" : my < th ? "L" : "D") : null;
            return (
              <TouchableOpacity
                key={m.id}
                testID={`friendly-${m.id}`}
                style={[styles.row, i > 0 && styles.rowLine]}
                activeOpacity={m.played ? 0.7 : 1}
                onPress={() => m.played && navigation.navigate("MatchDetail", { matchId: m.id })}
              >
                <View style={styles.dateBox}>
                  <Text style={styles.dateDow}>{dayName(m.day ?? 0)}</Text>
                  <Text style={styles.dateDay}>{matchDate(m, state.currentSeason).getDate()}</Text>
                  <Text style={styles.dateMon}>{MONTHS[matchDate(m, state.currentSeason).getMonth()].slice(0, 3)}</Text>
                </View>
                <TeamBadge teamName={opp?.name} teamColor={opp?.teamColor} logoUrl={opp?.teamLogoUrl} size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>vs {opp?.name || "Opponent"}</Text>
                  <Text style={styles.dim} numberOfLines={1}>
                    Week {m.week} · {kickoffText(scheduleOf(m).kickoff)} · fee {formatMoney(m.fee || 0)}{m.played && m.gate ? ` · gate ${formatMoney(m.gate)}` : ""}
                  </Text>
                </View>
                {m.played ? (
                  <View style={[styles.resPill, { backgroundColor: theme.alpha(RES_COLOR[res], 0.18), borderColor: RES_COLOR[res] }]}>
                    <Text style={[styles.resText, { color: RES_COLOR[res] }]}>{res} {my}-{th}</Text>
                  </View>
                ) : (
                  <TouchableOpacity testID={`friendly-cancel-${m.id}`} style={styles.cancelBtn} onPress={() => cancel(m)}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <Text style={[styles.dim, { marginBottom: 4 }]}>No friendlies booked yet.</Text>
      )}
    </>
  );

  const inviteEl = (
    <>
      <Text style={[styles.section, split && { marginTop: 0 }]}>Invite a club</Text>
      <View style={styles.search}>
        <Ionicons name="search" size={15} color={theme.colors.textTertiary} />
        <TextInput
          testID="friendly-search"
          value={query}
          onChangeText={setQuery}
          placeholder="Search clubs or leagues"
          placeholderTextColor={theme.colors.textTertiary}
          style={styles.searchInput}
          autoCorrect={false}
        />
      </View>
      <View style={[styles.chipRow, { marginTop: 8 }]}>
        {SCOPES.map((s) => (
          <TouchableOpacity key={s.id} style={[styles.chip, scope === s.id && styles.chipOn]} onPress={() => setScope(s.id)}>
            <Text style={[styles.chipText, scope === s.id && styles.chipTextOn]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
        </View>
        <View style={[styles.chipRow, { marginTop: 8 }]}>
        {SORTS.map((s) => (
          <TouchableOpacity
            key={s.id}
            testID={`friendly-sort-${s.id}`}
            style={[styles.chip, sort === s.id && styles.chipOn, { flexDirection: "row", alignItems: "center", gap: 3 }]}
            onPress={() => onSort(s.id)}
            accessibilityRole="button"
            accessibilityLabel={sortA11yLabel(s.label, s.id, sort === s.id, sortDir)}
          >
            <Text style={[styles.chipText, sort === s.id && styles.chipTextOn]}>{s.label}</Text>
            {sort === s.id ? <SortArrow dir={sortDir} size={11} /> : null}
          </TouchableOpacity>
        ))}
      </View>
    </>
  );

  // The picked club's dates: in the bottom sheet, or docked beside the list (split screen)
  const datesEl = dateMonths.length ? (
    dateMonths.map((g) => {
      const n = byMonth[g.month] || 0;
      const again = g.items[0]?.rebooked || "";
      return (
        <View key={g.month} style={{ marginBottom: 10 }}>
          <Text style={styles.monthHead}>
            {monthLabel(g.month)} <Text style={{ color: n >= FRIENDLY_MONTH_CAP ? theme.colors.amber : theme.colors.textTertiary }}>· {n}/{FRIENDLY_MONTH_CAP} booked</Text>
          </Text>
          {again ? <Text style={[styles.dim, { color: theme.colors.amber, marginTop: -4, marginBottom: 6 }]} testID={`friendly-rebooked-${g.month}`}>{again} — one friendly per club a month</Text> : null}
          <View style={styles.chipRow}>
            {g.items.map((d) => {
              const on = slot && slot.week === d.week && slot.day === d.day;
              return (
                <TouchableOpacity
                  key={`${d.week}_${d.day}`}
                  testID={`friendly-date-${d.week}-${d.day}`}
                  disabled={d.full || !!d.rebooked}
                  style={[styles.dateChip, on && styles.chipOn, (d.full || d.rebooked) && { opacity: 0.35 }]}
                  onPress={() => setSlot(d)}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{d.label}</Text>
                  <Text style={styles.chipSub}>Wk {d.week}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      );
    })
  ) : (
    <Text style={styles.dim}>No free dates left this season for both clubs.</Text>
  );
  const renderPicker = (docked) =>
    pick && (
      <>
        <View style={styles.sheetHead}>
          <TeamBadge teamName={pick.name} teamColor={pick.color} logoUrl={pick.logo} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroText} numberOfLines={1}>{pick.name}</Text>
            <Text style={styles.dim}>{pick.league} · OVR {Math.round(pick.ovr)} · fee {formatMoney(pick.fee)}</Text>
          </View>
          <TouchableOpacity onPress={() => setPick(null)} style={styles.iconBtn}>
            <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        </View>
        <Text style={[styles.section, { marginTop: 10 }]}>Dates that suit both clubs</Text>
        {docked ? (
          datesEl
        ) : (
          // A phone on its side: the sheet's date list leaves room for the head and the button
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: compact ? Math.max(110, height - 240) : 320 }}>{datesEl}</ScrollView>
        )}
        {check && !check.ok ? <Text style={[styles.dim, { color: theme.colors.loss, marginTop: 6 }]}>{check.reason}</Text> : null}
        <TouchableOpacity testID="friendly-book" style={[styles.bookBtn, !check?.ok && { opacity: 0.45 }]} disabled={!check?.ok} onPress={book}>
          <Ionicons name="calendar" size={16} color="#fff" />
          <Text style={styles.bookText}>{slot ? `Book ${slot.label} · ${formatMoney(pick.fee)}` : "Pick a date"}</Text>
        </TouchableOpacity>
      </>
    );

  const listEl = (listHeader) => (
    <FlatList showsVerticalScrollIndicator={false}
      data={list}
      keyExtractor={(o) => String(o.id)}
      ListHeaderComponent={listHeader}
      contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
      initialNumToRender={20}
      windowSize={8}
      keyboardShouldPersistTaps="handled"
      maxToRenderPerBatch={16}
      renderItem={renderOpp}
      ListEmptyComponent={<Text style={[styles.dim, { padding: 12 }]}>{ready ? "No clubs match." : "Loading clubs…"}</Text>}
    />
  );

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="friendlies-back">
          <Ionicons name="chevron-back" size={compact ? 18 : 22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, compact && styles.titleCompact]}>Friendlies</Text>
        <View style={styles.budget}>
          <Text style={[styles.budgetText, fundsStyle(me?.budget)]}>{formatMoney(me?.budget || 0)}</Text>
        </View>
      </View>
      {split ? (
        // Split screen (a phone on its side, a tablet): the clubs to invite | the picked club's dates
        // (or the rules) and this season's friendlies
        <SplitPanes
          testID="friendlies-split"
          leftFlex={1.1}
          left={listEl(<View>{inviteEl}</View>)}
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              {pick ? <View style={styles.docked} testID="friendly-docked">{renderPicker(true)}</View> : heroEl}
              {seasonEl}
            </ScrollView>
          }
        />
      ) : (
        listEl(
          <View>
            {heroEl}
            {seasonEl}
            {inviteEl}
          </View>,
        )
      )}

      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={!split && !!pick} transparent animationType="slide" onRequestClose={() => setPick(null)}><ModalSides>
        <View style={styles.sheetWrap}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setPick(null)} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }]}>
            {!split && renderPicker(false)}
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
  // A phone on its side: a slim header
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 32, height: 32, borderRadius: 16 },
  titleCompact: { fontSize: 17 },
  // The picked club's dates docked in the right pane
  docked: { padding: 12, borderRadius: 14, backgroundColor: theme.colors.secondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.accent },
  budget: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.alpha(theme.colors.success, 0.12), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(theme.colors.success, 0.5) },
  budgetText: { fontSize: 12, fontWeight: "900", color: theme.colors.success },
  hero: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  heroText: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  card: { paddingHorizontal: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  dateBox: { width: 34, alignItems: "center" },
  dateDow: { fontSize: 8, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase" },
  dateDay: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  dateMon: { fontSize: 8, fontWeight: "700", color: theme.colors.textTertiary },
  name: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  resPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  resText: { fontSize: 11, fontWeight: "900" },
  cancelBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: theme.colors.roseSoft },
  cancelText: { fontSize: 11, fontWeight: "800", color: theme.colors.rose },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  chipSub: { fontSize: 9, color: theme.colors.textTertiary, marginTop: 1, textAlign: "center" },
  monthChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.cardBackground, marginBottom: 8 },
  monthChipText: { fontSize: 10, fontWeight: "800", color: theme.colors.textSecondary },
  search: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: theme.colors.textPrimary },
  oppRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, paddingHorizontal: 10, marginTop: 6, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  ovrBox: { width: 40, alignItems: "center" },
  ovr: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  ovrDiff: { fontSize: 9, fontWeight: "800" },
  fee: { width: 64, textAlign: "right", fontSize: 12, fontWeight: "900", color: theme.colors.gold },
  sheetWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { padding: 14, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: theme.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  monthHead: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, marginBottom: 6 },
  dateChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, alignItems: "center", backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  bookBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 10, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.accentDark },
  bookText: { fontSize: 14, fontWeight: "900", color: "#fff" },
});
