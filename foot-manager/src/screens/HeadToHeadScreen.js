/**
 * HeadToHeadScreen — every club the manager has faced in his career and his
 * record against each (headToHead.js), the top rival / bogey team /
 * favourite opponent, and club records (team and players).
 */
import React, { useMemo, useState } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, FlatList, Modal } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme, themed } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { teamById } from "../utils/teamLookup";
import { H2H_COLUMNS, H2H_COL_W, H2H_COL_GAP, h2hStatsWidth, h2hCell } from "../utils/h2hColumns";
import { useSort, SortArrow } from "../components/SortControl";
import { sortBy, sortA11yLabel } from "../utils/sorting";
import {
  opponentRecords,
  meetingsWith,
  rivals,
  careerTotals,
  clubRecords,
  managedClubs,
  archivedName,
  resultOf,
  KIND_LABEL,
} from "../utils/headToHead";
import ModalSides from "../components/ModalSides";

const RES_COLOR = themed({ W: theme.colors.win, D: theme.colors.draw, L: theme.colors.loss });
const FILTERS = [
  { id: "all", label: "All" },
  { id: "competitive", label: "Competitive" },
  { id: "friendly", label: "Friendlies" },
];
// Tap for the natural order (most first; Recent newest first; Name A→Z); tap again to reverse
const SORTS = [
  { id: "p", key: "p", label: "Played", dir: "desc" },
  { id: "w", key: "w", label: "Wins", dir: "desc" },
  { id: "l", key: "l", label: "Defeats", dir: "desc" },
  { id: "winPct", key: "winPct", label: "Win %", dir: "desc" },
  { id: "recent", key: "recent", label: "Recent", dir: "desc" },
  { id: "name", key: "name", label: "Name", dir: "asc" },
];
const KIND_COLOR = themed({ L: theme.colors.sky, C: theme.colors.amber, E: theme.colors.violet, P: theme.colors.gold, F: theme.colors.textTertiary });
const chrono = (r) => (r ? r.s * 1000 + r.w * 8 + (r.d || 0) : -1);
const byName = (a, b) => a.name.localeCompare(b.name);
// Opponent-table accessors for sortBy; `then` keeps ties in the same order either way
const OPP_SORTS = {
  p: { get: (r) => r.p, dir: "desc", then: (a, b) => b.w - a.w || byName(a, b) },
  w: { get: (r) => r.w, dir: "desc", then: (a, b) => a.l - b.l || byName(a, b) },
  l: { get: (r) => r.l, dir: "desc", then: (a, b) => a.w - b.w || byName(a, b) },
  winPct: { get: (r) => r.winPct, dir: "desc", then: (a, b) => b.p - a.p || byName(a, b) },
  recent: { get: (r) => (r.last ? chrono(r.last) : null), dir: "desc", then: byName },
  name: { get: (r) => r.name, dir: "asc" },
};

function Badge({ state, id, size = 28 }) {
  const t = teamById(state, id);
  const name = t?.name || archivedName(state, id);
  return <TeamBadge teamName={name} teamColor={t?.teamColor} logoUrl={t?.teamLogoUrl} size={size} />;
}

function ResultPill({ r }) {
  const res = resultOf(r);
  return (
    <View style={[styles.resPill, { backgroundColor: theme.alpha(RES_COLOR[res], 0.18), borderColor: RES_COLOR[res] }]}>
      <Text style={[styles.resText, { color: RES_COLOR[res] }]}>{res} {r.f}-{r.a}</Text>
    </View>
  );
}

export default function HeadToHeadScreen({ navigation, route }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { headerTop, compact, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const [tab, setTab] = useState(route?.params?.tab === "records" ? "records" : "opponents");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const { key: sort, dir: sortDir, onSort } = useSort("p", "desc", SORTS);
  const [open, setOpen] = useState(route?.params?.oppId != null ? String(route.params.oppId) : null); // opponent id
  // The current club first, then the others the manager had (most recent first)
  const clubs = useMemo(() => {
    const list = managedClubs(state);
    return [...list.filter((c) => c.current), ...list.filter((c) => !c.current).reverse()];
  }, [state.careerResults, state.managerHistory, state.playerTeam]);
  const [scope, setScope] = useState(String(state.playerTeam)); // records: a club id or "career"
  // Opponents: one club's games, or the whole career
  const [oppScope, setOppScope] = useState(String(state.playerTeam));
  const oppClub = clubs.length > 1 && oppScope !== "career" ? oppScope : null;
  const scopeOptions = [...clubs.map((cl) => ({ id: cl.id, label: cl.name + (cl.current ? " (now)" : "") })), { id: "career", label: "All clubs" }];

  const rows = useMemo(() => opponentRecords(state, { filter, club: oppClub }), [state.careerResults, filter, oppClub]);
  const totals = useMemo(() => careerTotals(state, { club: oppClub }), [state.careerResults, oppClub]);
  const rv = useMemo(() => rivals(state, { club: oppClub }), [state.careerResults, oppClub]);
  const records = useMemo(
    () => (tab === "records" ? clubRecords(state, { club: scope === "career" ? null : scope }) : []),
    [tab, scope, state.careerResults, state.league, state.teams],
  );

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = rows.filter((r) => !q || r.name.toLowerCase().includes(q));
    return sortBy(out, OPP_SORTS[sort] ? sort : "p", sortDir, OPP_SORTS);
  }, [rows, query, sort, sortDir]);

  const meetings = useMemo(() => (open != null ? meetingsWith(state, open).filter((r) => !oppClub || r.t === oppClub) : []), [open, state.careerResults, oppClub]);
  const openRow = open != null ? opponentRecords(state, { club: oppClub }).find((r) => r.id === String(open)) || opponentRecords(state).find((r) => r.id === String(open)) : null;
  const c = totals.competitive;

  const rivalCard = (title, e, icon, color, note) => (
    <TouchableOpacity key={title} style={styles.rivalCard} activeOpacity={0.8} disabled={!e} onPress={() => e && setOpen(e.id)} testID={`h2h-${title.replace(/\s/g, "-").toLowerCase()}`}>
      <View style={styles.rivalHead}>
        <Ionicons name={icon} size={12} color={color} />
        <Text style={[styles.rivalTitle, { color }]}>{title}</Text>
      </View>
      {e ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
            <Badge state={state} id={e.id} size={22} />
            <Text style={styles.rivalName} numberOfLines={1}>{e.name}</Text>
          </View>
          <Text style={styles.dim}>P{e.p} · W{e.w} D{e.d} L{e.l}</Text>
        </>
      ) : (
        <Text style={[styles.dim, { marginTop: 6 }]}>{note}</Text>
      )}
    </TouchableOpacity>
  );

  // The career summary and the rival cards
  const summaryEl = (
    <>
      <View style={[styles.hero]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>{oppClub ? `${(clubs.find((cl) => cl.id === oppClub)?.name || "CLUB").toUpperCase()} · COMPETITIVE` : "CAREER · COMPETITIVE"}</Text>
          <Text style={styles.heroBig}>
            {c.p} games · <Text style={{ color: theme.colors.win }}>W{c.w}</Text> <Text style={{ color: theme.colors.draw }}>D{c.d}</Text> <Text style={{ color: theme.colors.loss }}>L{c.l}</Text>
          </Text>
          <Text style={styles.dim}>
            Goals {c.gf}-{c.ga} · {c.p ? Math.round((c.w / c.p) * 100) : 0}% won · {rows.length} opponents{totals.friendly.p ? ` · ${totals.friendly.p} friendlies` : ""}
          </Text>
        </View>
      </View>
      <View style={styles.rivals}>
        {rivalCard("Top rival", rv.rival, "flame", theme.colors.rose, "Needs two meetings")}
        {rivalCard("Bogey team", rv.bogey, "skull", theme.colors.amber, "Nobody has beaten you twice")}
        {rivalCard("Favourite", rv.favourite, "happy", theme.colors.win, "No club beaten twice yet")}
      </View>
      <Text style={styles.note}>
        Top rival: the club you've met most in competitive games, weighted by how tight they were (draw 3, one-goal game 2, otherwise 1). Bogey team: most defeats. Friendlies are listed but never count here.
      </Text>
    </>
  );

  // Club scope, search, filters, sorts and the table head over the opponent list
  const filtersEl = (
    <>
      {clubs.length > 1 && (
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chipRow, { marginBottom: 8 }]} testID="h2h-opp-clubs">
          {scopeOptions.map((o) => (
            <TouchableOpacity key={o.id} testID={`h2h-opp-club-${o.id}`} style={[styles.chip, oppScope === o.id && styles.chipOn]} onPress={() => setOppScope(o.id)}>
              <Text style={[styles.chipText, oppScope === o.id && styles.chipTextOn]}>{o.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <View style={styles.search}>
        <Ionicons name="search" size={15} color={theme.colors.textTertiary} />
        <TextInput testID="h2h-search" value={query} onChangeText={setQuery} placeholder="Search opponents" placeholderTextColor={theme.colors.textTertiary} style={styles.searchInput} autoCorrect={false} />
      </View>
      <View style={[styles.chipRow, { marginTop: 8 }]}>
        {FILTERS.map((f) => (
          <TouchableOpacity key={f.id} style={[styles.chip, filter === f.id && styles.chipOn]} onPress={() => setFilter(f.id)}>
            <Text style={[styles.chipText, filter === f.id && styles.chipTextOn]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chipRow, { marginTop: 6 }]}>
        {SORTS.map((s) => (
          <TouchableOpacity
            key={s.id}
            testID={`h2h-sort-${s.id}`}
            style={[styles.chip, sort === s.id && styles.chipOn, { flexDirection: "row", alignItems: "center", gap: 3 }]}
            onPress={() => onSort(s.id)}
            accessibilityRole="button"
            accessibilityLabel={sortA11yLabel(s.label, s.id, sort === s.id, sortDir)}
          >
            <Text style={[styles.chipText, sort === s.id && styles.chipTextOn]}>{s.label}</Text>
            {sort === s.id ? <SortArrow dir={sortDir} size={11} /> : null}
          </TouchableOpacity>
        ))}
      </ScrollView>
      {/* Same box, widths and gap as each row's stat block (utils/h2hColumns) */}
      <View style={styles.tableHead}>
        <Text style={[styles.th, styles.thName]} numberOfLines={1}>Opponent</Text>
        <View style={styles.statCols}>
          {H2H_COLUMNS.map((c) => (
            <Text key={c.key} style={[styles.th, styles.statCell]}>{c.label}</Text>
          ))}
        </View>
      </View>
    </>
  );

  const recordGroups = [
    ["team", "Team"],
    ["player", "Players"],
  ];
  const recordGroupEl = (g, label, first) => {
    const items = records.filter((r) => r.group === g);
    if (!items.length) return null;
    return (
      <View key={g}>
        <Text style={[styles.section, first && { marginTop: 0 }]}>{label}</Text>
        <View style={styles.card}>
          {items.map((r, i) => (
            <TouchableOpacity
              key={r.key}
              testID={`record-${r.key}`}
              activeOpacity={r.opp || r.playerId ? 0.7 : 1}
              onPress={() => (r.opp ? setOpen(r.opp) : null)}
              style={[styles.recRow, i > 0 && styles.rowLine]}
            >
              <View style={styles.recIcon}>
                <Ionicons name={r.icon} size={15} color={theme.colors.gold} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.recLabel}>{r.label}</Text>
                <Text style={styles.dim} numberOfLines={2}>{r.sub}</Text>
              </View>
              <Text style={styles.recValue}>{r.value}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };
  const recordsIntroEl = (
    <>
      {clubs.length > 1 && (
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {scopeOptions.map((o) => (
            <TouchableOpacity key={o.id} style={[styles.chip, scope === o.id && styles.chipOn]} onPress={() => setScope(o.id)}>
              <Text style={[styles.chipText, scope === o.id && styles.chipTextOn]}>{o.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <Text style={styles.note}>Competitive games under your management only — friendlies never count. Records from before this archive existed are rebuilt from what the save still remembers.</Text>
    </>
  );
  const noRecordsEl = <Text style={[styles.dim, { marginTop: 12 }]}>No records yet — they build up as you play.</Text>;

  // Every meeting with the open opponent: in the bottom sheet, or docked beside
  // the opponent list (split screen)
  const renderMeetings = (docked) =>
    openRow && (
      <>
        <View style={styles.sheetHead}>
          <Badge state={state} id={openRow.id} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroText} numberOfLines={1}>{openRow.name}</Text>
            <Text style={styles.dim}>
              P{openRow.p} · W{openRow.w} D{openRow.d} L{openRow.l} · goals {openRow.gf}-{openRow.ga}{openRow.fr ? ` · ${openRow.fr} friendl${openRow.fr === 1 ? "y" : "ies"}` : ""}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setOpen(null)} style={styles.iconBtn}>
            <Ionicons name="close" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        </View>
        {String(openRow.id) !== String(state.playerTeam) && !state.pc && (
          <TouchableOpacity
            testID="h2h-arrange-friendly"
            style={styles.arrange}
            onPress={() => {
              const id = openRow.id;
              setOpen(null);
              navigation.navigate("Friendlies", { oppId: id });
            }}
          >
            <Ionicons name="calendar" size={13} color={theme.colors.sky} />
            <Text style={styles.arrangeText}>Arrange a friendly</Text>
          </TouchableOpacity>
        )}
        <ScrollView showsVerticalScrollIndicator={false} style={docked ? { marginTop: 10 } : { maxHeight: compact ? 220 : 420, marginTop: 10 }} scrollEnabled={!docked}>
          {meetings.map((m, i) => {
            const live = m.s === state.currentSeason && (state.matches || []).some((x) => x.id === m.id && x.played);
            return (
              <TouchableOpacity
                key={`${m.s}_${m.id}`}
                style={[styles.meet, i > 0 && styles.rowLine]}
                activeOpacity={live ? 0.7 : 1}
                // (past seasons' fixtures are gone: only this season's open the match report)
                disabled={!live}
                onPress={() => {
                  if (!live) return;
                  setOpen(null);
                  navigation.navigate("MatchDetail", { matchId: m.id });
                }}
              >
                <View style={{ width: 54 }}>
                  <Text style={styles.meetSeason}>S{m.s}</Text>
                  <Text style={styles.dim}>wk {m.w}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.meetComp, { color: KIND_COLOR[m.k] || theme.colors.textSecondary }]} numberOfLines={1}>
                    {m.n || KIND_LABEL[m.k] || "Match"} · {m.h ? "Home" : "Away"}
                  </Text>
                  <Text style={styles.dim} numberOfLines={1}>
                    {[
                      m.g?.length ? m.g.map(([n, k]) => `${n}${k > 1 ? ` ×${k}` : ""}`).join(", ") : m.bf ? "From the old save" : "",
                      m.ps ? `pens ${m.ps[0]}-${m.ps[1]}` : "",
                      clubs.length > 1 ? archivedName(state, m.t) : "",
                    ].filter(Boolean).join(" · ") || " "}
                  </Text>
                </View>
                <ResultPill r={m} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </>
    );
  // Split screen: the opponents tab docks the meetings in the right pane
  const docked = split && tab === "opponents";

  const segmentEl = (
    <View style={[styles.segment, compact && styles.segmentInline]}>
      {[
        ["opponents", "Opponents", "people"],
        ["records", "Club records", "ribbon"],
      ].map(([id, label, icon]) => (
        <TouchableOpacity
          key={id}
          testID={`h2h-tab-${id}`}
          style={[styles.segBtn, compact && styles.segBtnCompact, tab === id && styles.segOn]}
          onPress={() => {
            setTab(id);
            // (a docked opponent would otherwise pop up as a sheet over the records)
            if (split) setOpen(null);
          }}
        >
          <Ionicons name={icon} size={13} color={tab === id ? theme.colors.accent : theme.colors.textTertiary} />
          <Text style={[styles.chipText, tab === id && styles.chipTextOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderOpp = ({ item: r }) => (
    <TouchableOpacity testID={`h2h-opp-${r.id}`} style={[styles.oppRow, docked && String(open) === String(r.id) && styles.oppRowOpen]} activeOpacity={0.8} onPress={() => setOpen(r.id)}>
      <Badge state={state} id={r.id} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={[styles.name, { flexShrink: 1 }]} numberOfLines={1}>{r.name}</Text>
          {rv.rival?.id === r.id ? <Ionicons name="flame" size={12} color={theme.colors.rose} /> : null}
        </View>
        <Text style={styles.dim} numberOfLines={1}>
          Last: {resultOf(r.last)} {r.last.f}-{r.last.a} {r.last.h ? "home" : "away"} · S{r.last.s} wk {r.last.w}{r.last.k === "F" ? " · friendly" : ""}
        </Text>
      </View>
      <View style={styles.statCols}>
        {H2H_COLUMNS.map((c) => (
          <Text key={c.key} style={[styles.td, styles.statCell, c.tone && { color: theme.colors[c.tone] }]} numberOfLines={1}>
            {h2hCell(r, c.key)}
          </Text>
        ))}
      </View>
    </TouchableOpacity>
  );
  const oppListEl = (listHeader) => (
    <FlatList showsVerticalScrollIndicator={false}
      data={list}
      keyExtractor={(r) => r.id}
      ListHeaderComponent={listHeader}
      contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
      initialNumToRender={20}
      windowSize={8}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={<Text style={[styles.dim, { padding: 12 }]}>{rows.length ? "No opponents match." : "Play a match and your opponents will appear here."}</Text>}
      renderItem={renderOpp}
    />
  );

  let body;
  if (tab === "opponents" && split) {
    // Split screen (a phone on its side, a tablet): the opponents | the open one's meetings (or the career summary)
    body = (
      <SplitPanes
        testID="h2h-split"
        leftFlex={1.15}
        left={oppListEl(<View>{filtersEl}</View>)}
        right={
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
            {openRow ? <View testID="h2h-docked">{renderMeetings(true)}</View> : summaryEl}
          </ScrollView>
        }
      />
    );
  } else if (tab === "opponents") {
    body = oppListEl(
      <View>
        {summaryEl}
        {filtersEl}
      </View>,
    );
  } else if (split) {
    // Split screen: team records | player records
    body = (
      <SplitPanes
        testID="h2h-records-split"
        left={
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
            {recordsIntroEl}
            {records.length ? recordGroupEl("team", "Team") : noRecordsEl}
          </ScrollView>
        }
        right={<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>{recordGroupEl("player", "Players", true)}</ScrollView>}
      />
    );
  } else {
    body = (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        {recordsIntroEl}
        {records.length ? recordGroups.map(([g, label]) => recordGroupEl(g, label)) : noRecordsEl}
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 8 }, headerEdge]}>
        <TouchableOpacity style={[styles.iconBtn, compact && styles.iconBtnCompact]} onPress={() => navigation.goBack()} testID="h2h-back">
          <Ionicons name="chevron-back" size={compact ? 18 : 22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, compact && styles.titleCompact]}>Head to Head</Text>
        {/* On a phone on its side the tabs sit in the header row */}
        {compact ? segmentEl : <View style={{ width: 40 }} />}
      </View>
      {compact ? null : segmentEl}

      {body}

      <Modal supportedOrientations={MODAL_ORIENTATIONS} visible={open != null && !docked} transparent animationType="slide" onRequestClose={() => setOpen(null)}><ModalSides>
        <View style={styles.sheetWrap}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setOpen(null)} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }]}>
            {!docked && renderMeetings(false)}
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
  segment: { flexDirection: "row", padding: 3, marginHorizontal: 14, marginTop: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  segBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 7, borderRadius: 9 },
  segOn: { backgroundColor: theme.colors.cardBackground },
  // A phone on its side: one slim header row (back · title · tabs)
  headerCompact: { paddingBottom: 6, gap: 10 },
  iconBtnCompact: { width: 32, height: 32, borderRadius: 16 },
  titleCompact: { fontSize: 17 },
  segmentInline: { flex: 1, maxWidth: 420, marginHorizontal: 0, marginTop: 0 },
  segBtnCompact: { paddingVertical: 5 },
  // The opponent whose meetings are docked in the right pane
  oppRowOpen: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  hero: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  kicker: { fontSize: 9, fontWeight: "900", letterSpacing: 1.2, color: theme.colors.textTertiary },
  heroBig: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 2 },
  heroText: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  dim: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  note: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 8, marginBottom: 10, lineHeight: 14 },
  rivals: { flexDirection: "row", gap: 8, marginTop: 10 },
  rivalCard: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  rivalHead: { flexDirection: "row", alignItems: "center", gap: 4 },
  rivalTitle: { fontSize: 9, fontWeight: "900", letterSpacing: 0.8, textTransform: "uppercase" },
  rivalName: { flex: 1, fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 16, marginBottom: 8 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: theme.colors.textPrimary },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  // Header: same horizontal padding, (invisible) border and gap as oppRow, so the stat blocks line up
  tableHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, marginTop: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: "transparent" },
  thName: { flex: 1, minWidth: 0, textAlign: "left" },
  statCols: { flexDirection: "row", alignItems: "center", flexShrink: 0, width: h2hStatsWidth(), columnGap: H2H_COL_GAP },
  statCell: { width: H2H_COL_W, textAlign: "center", fontVariant: ["tabular-nums"] },
  th: { fontSize: 9, fontWeight: "900", color: theme.colors.textTertiary },
  td: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  oppRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 10, marginTop: 6, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  name: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  card: { paddingHorizontal: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  recRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  recIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.goldSoft },
  recLabel: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  recValue: { fontSize: 14, fontWeight: "900", color: theme.colors.gold, maxWidth: 110, textAlign: "right" },
  resPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  resText: { fontSize: 11, fontWeight: "900" },
  sheetWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { padding: 14, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: theme.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  arrange: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, marginTop: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: theme.colors.skySoft },
  arrangeText: { fontSize: 11, fontWeight: "800", color: theme.colors.sky },
  meet: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 },
  meetSeason: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  meetComp: { fontSize: 12, fontWeight: "800" },
});
