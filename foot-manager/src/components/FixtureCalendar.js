/**
 * FixtureCalendar — month-grid calendar of the manager's fixtures (every
 * competition). Finished games show W/D/L with the score and opponent, like
 * the form guide; upcoming ones the opponent's crest and name. Swipe or use
 * the arrows to move between months; tap a result for its match report, an
 * upcoming fixture to jump to that week. Every fixture sits on its own date
 * (schedule.js), with its kick-off time in the month's list.
 */
import React, { useMemo, useState, useEffect } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView, PanResponder, useWindowDimensions } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../styles/theme";
import { TeamBadge } from "./UI";
import { teamById } from "../utils/teamLookup";
import { isNeutral } from "../utils/venues";
import { seasonCalendar, monthGrid, dateKey, MONTHS } from "../utils/matchContext";
import { kickoffLabel } from "../utils/schedule";

const RESULT_COLOR = { W: "#22C55E", D: "#F5B942", L: "#F0526B" };
const DOW = ["M", "T", "W", "T", "F", "S", "S"];
const DOW_LONG = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const abbr = (t) => t?.shortName || (t?.name || "—").slice(0, 3).toUpperCase();

function DayCell({ date, entries, isNext, onPress, cellH }) {
  if (!date) return <View style={[styles.cell, styles.cellEmpty, { height: cellH }]} />;
  const e = entries?.[0];
  const cup = e?.match?.isCup;
  return (
    <TouchableOpacity
      activeOpacity={e ? 0.7 : 1}
      disabled={!e}
      onPress={() => e && onPress(e)}
      testID={e ? `cal-day-${e.match.id}` : undefined}
      style={[
        styles.cell,
        { height: cellH },
        e && styles.cellMatch,
        e?.result && { backgroundColor: RESULT_COLOR[e.result] + "1F", borderColor: RESULT_COLOR[e.result] + "66" },
        isNext && styles.cellNext,
      ]}
    >
      <View style={styles.cellTop}>
        <Text style={[styles.dayNum, e && { color: theme.colors.textPrimary, fontWeight: "900" }]}>{date.getDate()}</Text>
        {cup ? <Ionicons name={e.match.isFriendly ? "football-outline" : "trophy"} size={8} color={e.match.isFriendly ? theme.colors.sky : theme.colors.amber} /> : null}
      </View>
      {e ? (
        e.result ? (
          <View style={styles.cellBody}>
            <View style={[styles.resPill, { backgroundColor: RESULT_COLOR[e.result] }]}>
              <Text style={styles.resText}>{e.result}</Text>
            </View>
            <Text style={styles.cellScore} numberOfLines={1}>{e.my}-{e.th}</Text>
            <Text style={styles.cellOpp} numberOfLines={1}>{e.home || isNeutral(e.match) ? "v" : "@"} {abbr(e.opp)}</Text>
          </View>
        ) : (
          <View style={styles.cellBody}>
            <TeamBadge teamName={e.opp?.name} teamColor={e.opp?.teamColor} logoUrl={e.opp?.teamLogoUrl} size={22} />
            <Text style={[styles.cellOpp, { color: theme.colors.textPrimary }]} numberOfLines={1}>{e.home || isNeutral(e.match) ? "v" : "@"} {abbr(e.opp)}</Text>
          </View>
        )
      ) : null}
      {entries?.length > 1 ? <Text style={styles.more}>+{entries.length - 1}</Text> : null}
    </TouchableOpacity>
  );
}

export default function FixtureCalendar({ visible, onClose, state, onOpenMatch, onSelectWeek }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cal = useMemo(() => (visible ? seasonCalendar(state, teamById) : { byDay: {}, months: [], entries: [] }), [visible, state.matches, state.playerTeam, state.teams, state.euroTeams]);
  const nextEntry = useMemo(() => cal.entries.find((e) => !e.match.played) || null, [cal]);
  const startIdx = useMemo(() => {
    const target = nextEntry?.date || cal.entries[cal.entries.length - 1]?.date;
    if (!target) return 0;
    const i = cal.months.findIndex((mo) => mo.y === target.getFullYear() && mo.m === target.getMonth());
    return Math.max(0, i);
  }, [cal, nextEntry]);
  const [idx, setIdx] = useState(startIdx);
  useEffect(() => {
    if (visible) setIdx(startIdx);
  }, [visible, startIdx]);

  const count = cal.months.length;
  const go = (d) => setIdx((i) => Math.max(0, Math.min(count - 1, i + d)));
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderRelease: (_, g) => {
          if (g.dx < -50) setIdx((i) => Math.min(count - 1, i + 1));
          else if (g.dx > 50) setIdx((i) => Math.max(0, i - 1));
        },
      }),
    [count],
  );

  const mo = cal.months[Math.min(idx, Math.max(0, count - 1))];
  const rows = mo ? monthGrid(mo.y, mo.m) : [];
  const monthEntries = mo ? cal.entries.filter((e) => e.date.getFullYear() === mo.y && e.date.getMonth() === mo.m) : [];
  const played = monthEntries.filter((e) => e.result);
  const nextKey = nextEntry ? dateKey(nextEntry.date) : null;
  const sheetW = Math.min(width, 560);
  const cellH = Math.max(58, Math.min(76, Math.round(((sheetW - 24) / 7) * 1.28)));

  const press = (e) => {
    if (e.match.played) onOpenMatch?.(e.match);
    else onSelectWeek?.(e.match.week, e.match);
  };

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={[styles.sheet, { width: sheetW, maxHeight: height - insets.top - 20, paddingBottom: insets.bottom + 12 }]} testID="fixture-calendar">
          <View style={styles.handle} />
          <View style={styles.head}>
            <Ionicons name="calendar" size={16} color={theme.colors.accent} />
            <Text style={styles.title}>Fixture Calendar</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} testID="calendar-close">
              <Ionicons name="close" size={18} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {!mo ? (
            <Text style={[styles.dim, { padding: 20, textAlign: "center" }]}>No fixtures scheduled yet.</Text>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 6 }}>
              <View style={styles.monthRow}>
                <TouchableOpacity disabled={idx <= 0} onPress={() => go(-1)} style={[styles.arrow, idx <= 0 && { opacity: 0.3 }]} testID="calendar-prev">
                  <Ionicons name="chevron-back" size={18} color={theme.colors.textPrimary} />
                </TouchableOpacity>
                <View style={{ flex: 1, alignItems: "center" }}>
                  <Text style={styles.month} testID="calendar-month">{MONTHS[mo.m]} {mo.y}</Text>
                  <Text style={styles.dim}>
                    {monthEntries.length} match{monthEntries.length === 1 ? "" : "es"}
                    {played.length ? ` · ${played.filter((e) => e.result === "W").length}W ${played.filter((e) => e.result === "D").length}D ${played.filter((e) => e.result === "L").length}L` : ""}
                  </Text>
                </View>
                <TouchableOpacity disabled={idx >= count - 1} onPress={() => go(1)} style={[styles.arrow, idx >= count - 1 && { opacity: 0.3 }]} testID="calendar-next">
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <View {...pan.panHandlers}>
                <View style={styles.dowRow}>
                  {DOW.map((d, i) => (
                    <Text key={i} style={[styles.dow, i >= 5 && { color: theme.colors.textSecondary }]}>{d}</Text>
                  ))}
                </View>
                {rows.map((row, ri) => (
                  <View key={ri} style={styles.weekRow}>
                    {row.map((d, ci) => (
                      <DayCell key={ci} date={d} entries={d ? cal.byDay[dateKey(d)] : null} isNext={!!d && dateKey(d) === nextKey} onPress={press} cellH={cellH} />
                    ))}
                  </View>
                ))}
              </View>

              <View style={styles.legend}>
                {["W", "D", "L"].map((r) => (
                  <View key={r} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: RESULT_COLOR[r] }]} />
                    <Text style={styles.dim}>{r === "W" ? "Win" : r === "D" ? "Draw" : "Loss"}</Text>
                  </View>
                ))}
                <View style={styles.legendItem}>
                  <Ionicons name="trophy" size={10} color={theme.colors.amber} />
                  <Text style={styles.dim}>Cup / Europe</Text>
                </View>
                {cal.entries.some((x) => x.match.isFriendly) ? (
                  <View style={styles.legendItem}>
                    <Ionicons name="football-outline" size={10} color={theme.colors.sky} />
                    <Text style={styles.dim}>Friendly</Text>
                  </View>
                ) : null}
              </View>

              {monthEntries.length > 0 && (
                <View style={styles.list}>
                  {monthEntries.map((e) => (
                    <TouchableOpacity key={e.match.id} style={styles.listRow} onPress={() => press(e)} testID={`cal-row-${e.match.id}`}>
                      <View style={styles.listDate}>
                        <Text style={styles.listDow}>{DOW_LONG[e.date.getDay()]}</Text>
                        <Text style={styles.listDay}>{e.date.getDate()}</Text>
                      </View>
                      <TeamBadge teamName={e.opp?.name} teamColor={e.opp?.teamColor} logoUrl={e.opp?.teamLogoUrl} size={26} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.listOpp} numberOfLines={1}>{e.home || isNeutral(e.match) ? "vs" : "@"} {e.opp?.name || "TBD"}</Text>
                        <Text style={[styles.dim, e.match.isCup && { color: e.match.isFriendly ? theme.colors.sky : theme.colors.amber }]} numberOfLines={1}>
                          {e.match.isFriendly ? `Friendly · Week ${e.match.week}` : e.match.isCup ? `${e.tag}${e.match.round ? ` · ${e.match.round}` : ""}` : `${e.tag} · Week ${e.match.week}`}
                        </Text>
                      </View>
                      {e.result ? (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text style={styles.listScore}>{e.my}-{e.th}{e.match.shootout ? "*" : ""}</Text>
                          <View style={[styles.resPill, { backgroundColor: RESULT_COLOR[e.result] }]}>
                            <Text style={styles.resText}>{e.result}</Text>
                          </View>
                        </View>
                      ) : (
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={[styles.listScore, { fontSize: 12 }]}>{kickoffLabel(e.kickoff)}</Text>
                          <Text style={[styles.dim, nextEntry === e && { color: theme.colors.accent, fontWeight: "800" }]}>{nextEntry === e ? "NEXT" : `Wk ${e.match.week}`}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  ))}
                  {monthEntries.some((e) => e.match.shootout) ? <Text style={[styles.dim, { marginTop: 4 }]}>* decided on penalties</Text> : null}
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = trackStyles({
  backdrop: { flex: 1, backgroundColor: "rgba(7,7,7,0.72)", justifyContent: "flex-end", alignItems: "center" },
  sheet: { backgroundColor: theme.colors.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.borderStrong || theme.colors.cardBorder },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary, marginTop: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10 },
  title: { flex: 1, fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  monthRow: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  arrow: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  month: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  dowRow: { flexDirection: "row", marginBottom: 4 },
  dow: { flex: 1, textAlign: "center", fontSize: 10, fontWeight: "800", color: theme.colors.textTertiary },
  weekRow: { flexDirection: "row", gap: 3, marginBottom: 3 },
  cell: { flex: 1, borderRadius: 8, padding: 3, backgroundColor: theme.colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: "transparent", overflow: "hidden" },
  cellEmpty: { backgroundColor: "transparent" },
  cellMatch: { backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.cardBorder },
  cellNext: { borderColor: theme.colors.accent, borderWidth: 1.5 },
  cellTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dayNum: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary },
  cellBody: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2 },
  resPill: { minWidth: 18, height: 15, paddingHorizontal: 3, borderRadius: 4, alignItems: "center", justifyContent: "center" },
  resText: { fontSize: 9, fontWeight: "900", color: "#06140D" },
  cellScore: { fontSize: 10, fontWeight: "900", color: theme.colors.textPrimary },
  cellOpp: { fontSize: 8, fontWeight: "700", color: theme.colors.textSecondary, maxWidth: "100%" },
  more: { position: "absolute", bottom: 2, right: 3, fontSize: 8, fontWeight: "900", color: theme.colors.accent },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center", marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 2 },
  list: { marginTop: 12, borderRadius: 12, backgroundColor: theme.colors.cardBackground || theme.colors.surface, paddingHorizontal: 10, paddingVertical: 4 },
  listRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  listDate: { width: 30, alignItems: "center" },
  listDow: { fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase" },
  listDay: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  listOpp: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  listScore: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
});
