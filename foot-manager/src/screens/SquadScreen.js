import React, { useEffect, useMemo, useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import { View, Text, StyleSheet, FlatList, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons, MaterialCommunityIcons, FontAwesome6 } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import PitchPlayerTile, { PitchField, PitchRow } from "../components/PitchPlayerTile";
import { formatMoney } from "../utils/clubSystems";
import { useSort, SortArrow } from "../components/SortControl";
import { sortBy, sortA11yLabel } from "../utils/sorting";
import { getFormationSlots, fitLevel, FIT_COLOR, bestFormationXI, careerForm, formSelectionScore } from "../utils/formations";
import { overallToday } from "../utils/effectiveOverall";
import { heroToday } from "../playercareer/pcGrowth";
import { showYearBadge, yearBadge } from "../utils/aging";
import { worldSimPlayer, worldPoolVersion, onWorldPool } from "../utils/worldSim";
import { careerTables, intlOf } from "../utils/intlStats";
import { ordinal } from "../components/InsightBits";
import { clubSeasonCard } from "../utils/careerStats";
import { clubCaptain } from "../engine/matchEvents";

const FILTERS = ["ALL", "GK", "DEF", "MID", "FWD"];
// Column sorts: tap a column for its natural order, tap again to reverse.
const SORTS = [
  { id: "overall", key: "overall", label: "OVR", dir: "desc" }, // today's level (true OVR when he's below it)
  { id: "potential", key: "potential", label: "POT", dir: "desc" },
  { id: "age", key: "age", label: "Age", dir: "asc" },
  { id: "fitness", key: "fitness", label: "Fit", dir: "desc" },
  { id: "form", key: "form", label: "Form", dir: "desc" },
  { id: "value", key: "value", label: "Value", dir: "desc" },
];
const SORT_SPECS = [...SORTS, { key: "position", dir: "asc" }];
const byOvr = (a, b) => (b.p.overall || 0) - (a.p.overall || 0);
/** Row accessors for sortBy (rows are { p, form, apps, goals }). Ties: best OVR first. */
export const SQUAD_ROW_SORTS = {
  overall: { get: (r) => (r.today || overallToday(r.p)).eff + (r.p.overall || 0) / 1000, dir: "desc" },
  potential: { get: (r) => r.p.potential || r.p.overall, dir: "desc", then: byOvr },
  age: { get: (r) => r.p.age, dir: "asc", then: byOvr },
  fitness: { get: (r) => r.p.fitness ?? 100, dir: "desc", then: byOvr },
  form: { get: (r) => r.form, dir: "desc", then: byOvr },
  value: { get: (r) => r.p.value || 0, dir: "desc", then: byOvr },
  position: { get: (r) => POS_ORDER[r.p.position] ?? 2, dir: "asc", then: byOvr },
};
const POS_ORDER = { GK: 0, DEF: 1, MID: 2, FWD: 3 };

/** Career (all seasons) totals for the stat bubbles, or one season's card. */
function statTotals(player, card) {
  const list = card === undefined ? Object.values(player?.statistics || {}) : [card];
  const t = { goals: 0, assists: 0, yellowCards: 0, redCards: 0, cleanSheets: 0, appearances: 0, motm: 0 };
  for (const st of list) {
    if (!st) continue;
    for (const k of Object.keys(t)) t[k] += st[k] || 0;
  }
  return t;
}

/**
 * Career totals for the players of a summer tournament's side who don't play
 * in the career's league: their club seasons are the world's (worldSim.js) —
 * the same Season Stats + Country Stats their player screen adds up — so the
 * field view's Career bubbles aren't blank for them. Map(id → totals + form).
 */
export function worldCareerTotals(state, players) {
  const out = new Map();
  const club = state?.clubState;
  if (!club || !players?.length) return out;
  const career = new Set();
  for (const t of club.teams || []) if (!t.guest) for (const p of t.players || []) career.add(String(p.id));
  for (const p of players) {
    if (!p || career.has(String(p.id))) continue;
    try {
      const wp = worldSimPlayer(club, p);
      const tb = careerTables(wp, intlOf(wp, state));
      // (man of the match: the world's seasons count theirs in the lines)
      let motm = tb.totals.motm || 0;
      for (const lines of Object.values(wp.compStats || {})) for (const l of lines || []) if (l.sim) motm += l.motm || 0;
      const own = statTotals(p);
      out.set(String(p.id), {
        goals: tb.totals.g,
        assists: tb.totals.a,
        cleanSheets: tb.totals.cs,
        appearances: tb.totals.ap,
        yellowCards: own.yellowCards,
        redCards: own.redCards,
        motm,
        form: tb.totals.rating,
      });
    } catch (e) {
      // (no world record: his own stats stand)
    }
  }
  return out;
}

/**
 * Old-save fallback for man of the match. New results carry a persistent
 * `motm` stat (and flag the winning match_rating event with `motm: true`);
 * this-season matches played before that existed have no flag, so their MOTM
 * is worked out here from the top match_rating instead.
 */
function legacyMotmCounts(matches) {
  const out = {};
  for (const m of matches || []) {
    if (!m?.played || !m.events) continue;
    let best = null;
    let flagged = false;
    for (const e of m.events) {
      if (e.type !== "match_rating" || e.rating == null || !e.playerId) continue;
      if (e.motm) flagged = true;
      if (!best || e.rating > best.rating) best = e;
    }
    if (best && !flagged) out[best.playerId] = (out[best.playerId] || 0) + 1;
  }
  return out;
}

/**
 * Pitch view: the match-sim pitch (same field and player tiles as the match
 * screen) with the in-form XI — every formation is tried and the one that
 * fits the best-form team wins. The badge shows each player's form (season
 * average rating), the ring around the headshot his fit in that role, and
 * the bubbles his career or season stats. Tap a tile to open the player.
 */
function FieldView({ team, width, matches, season, onPressPlayer, careerOf }) {
  const [mode, setMode] = useState("career");
  const best = useMemo(
    () => bestFormationXI(team.players, { score: (p, slot) => formSelectionScore(p, slot, season) }),
    [team.players, season],
  );
  const formation = best?.formation || team.formation || "4-3-3";
  const slots = useMemo(() => getFormationSlots(formation), [formation]);
  const xi = best?.xi || [];
  const legacyMotm = useMemo(() => legacyMotmCounts(matches), [matches]);

  // Rows of the formation, attack at the top and the keeper at the bottom.
  const rows = useMemo(() => {
    const byDepth = {};
    slots.forEach((slot, i) => {
      (byDepth[slot.y] = byDepth[slot.y] || []).push({ slot, player: xi[i]?.player || null, i });
    });
    return Object.keys(byDepth)
      .map(Number)
      .sort((a, b) => b - a)
      .map((y) => byDepth[y].sort((a, b) => a.slot.x - b.slot.x));
  }, [slots, xi]);

  const pitchW = Math.min(width, 820) - 28;
  const widest = Math.max(1, ...rows.map((r) => r.length));
  const faceSize = Math.round(Math.max(38, Math.min(55, (pitchW / widest) * 0.6)));
  const pitchH = Math.max(420, rows.length * (faceSize + 58));

  // Form follows the Career / Season switch like the stat bubbles
  // (a tournament side's players from other leagues: their world career, worldCareerTotals)
  const worldCareer = (p) => (mode === "career" ? careerOf?.get(String(p.id)) || null : null);
  // (a season's numbers are what he did for this club: someone who came during it starts from nothing here)
  const cards = useMemo(() => new Map(team.players.map((p) => [p.id, clubSeasonCard(p, season, team.id) || null])), [team, season]);
  const formOf = (p) => (mode === "career" ? (worldCareer(p) ? worldCareer(p).form : careerForm(p)) : cards.get(p.id)?.matchRatingCount ? cards.get(p.id).matchRating / cards.get(p.id).matchRatingCount : null);
  const forms = xi.map((e) => (e.player ? formOf(e.player) : null)).filter((f) => f != null);
  const avgForm = forms.length ? forms.reduce((a, b) => a + b, 0) / forms.length : null;

  return (
    <ScrollView showsVerticalScrollIndicator={false} testID="squad-field-view" contentContainerStyle={{ paddingBottom: 20 }}>
      <View style={styles.fieldHead}>
        <Ionicons name="easel" size={13} color={theme.colors.accent} />
        <Text style={styles.fieldTitle}>{formation}</Text>
        <Text style={[styles.fieldMeta, { flex: 1 }]} numberOfLines={1}>In-form XI{avgForm != null ? ` · ${avgForm.toFixed(2)} avg ${mode === "career" ? "career " : ""}form` : " · no ratings yet"}</Text>
        {[["career", "Career"], ["season", "Season"]].map(([id, label]) => (
          <TouchableOpacity
            key={id}
            testID={`squad-field-stats-${id}`}
            style={[styles.modeChip, mode === id && styles.filterActive]}
            onPress={() => setMode(id)}
          >
            <Text style={[styles.filterText, mode === id && { color: theme.colors.accent }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.fieldWrap}>
        <PitchField minHeight={pitchH}>
          {rows.map((row, r) => (
            <PitchRow key={`row-${r}`}>
              {row.map((e) => {
                const p = e.player;
                const form = p ? formOf(p) : null;
                const fit = p ? fitLevel(p, e.slot.role) : "natural";
                const out = p && (p.injured > 0 || p.suspended > 0);
                const totals = p ? worldCareer(p) || (mode === "season" ? statTotals(p, cards.get(p.id)) : statTotals(p)) : {};
                return (
                  <PitchPlayerTile
                    key={`${e.slot.id}-${e.i}`}
                    testID={`squad-field-${e.i}`}
                    player={p}
                    size={faceSize}
                    subtitle={e.slot.role}
                    rating={p ? (form != null ? form.toFixed(1) : "–") : null}
                    ratingColor={form != null ? theme.getRatingColor(form) : theme.colors.surfaceTertiary}
                    ringColor={p ? FIT_COLOR[fit] : undefined}
                    stats={{
                      goals: totals.goals,
                      assists: totals.assists,
                      yellowCards: totals.yellowCards,
                      redCards: totals.redCards,
                      cleanSheets: e.slot.group === "GK" ? totals.cleanSheets : 0,
                      motm: p ? totals.motm + (legacyMotm[p.id] || 0) : 0,
                    }}
                    dimmed={!!out}
                    flag={out ? (p.injured > 0 ? "medkit" : "card") : undefined}
                    onPress={p ? onPressPlayer : undefined}
                  />
                );
              })}
            </PitchRow>
          ))}
        </PitchField>
      </View>
      <View style={styles.fitLegend}>
        <Text style={[styles.legendText, { fontWeight: "800" }]}>Ring · role fit:</Text>
        {[["natural", "Natural"], ["accomplished", "Accomplished"], ["awkward", "Awkward"], ["unconvincing", "Out of position"]].map(([k, label]) => (
          <View key={k} style={styles.legendItem}>
            <View style={[styles.legendRing, { borderColor: FIT_COLOR[k] }]} />
            <Text style={styles.legendText}>{label}</Text>
          </View>
        ))}
      </View>
      <View style={styles.fitLegend}>
        {[
          [<View key="f" style={[styles.legendBadge, { backgroundColor: theme.getRatingColor(7.2) }]}><Text style={styles.legendBadgeText}>7.2</Text></View>, "Form (avg rating)"],
          [<FontAwesome6 key="g" name="soccer-ball" size={9} color={theme.colors.textTertiary} />, "Goals"],
          [<MaterialCommunityIcons key="a" name="shoe-cleat" size={10} color={theme.colors.textTertiary} />, "Assists"],
          [<MaterialCommunityIcons key="c" name="card" size={10} color="#facc15" style={{ transform: [{ rotate: "90deg" }] }} />, "Cards"],
          [<Ionicons key="m" name="star" size={9} color="#E0A800" />, "Man of the match"],
          [<MaterialCommunityIcons key="cs" name="hand-back-left" size={10} color={theme.colors.textTertiary} />, "Clean sheets (GK)"],
        ].map(([icon, label]) => (
          <View key={label} style={styles.legendItem}>
            {icon}
            <Text style={styles.legendText}>{label}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.fieldNote}>
        {mode === "career" ? "Career totals" : `This season for ${team.name || "this club"}`}
      </Text>
    </ScrollView>
  );
}

/**
 * `career`: the same squad inside a player career (My player → Team): list and
 * field as in the main game, without what isn't his business (the money, the
 * tactics, the training). { me } marks his own row; it opens his player screen
 * like everybody else's.
 */
export default function SquadScreen({ navigation, career = null }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { width, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const team = state.teams.find((t) => t.id === state.playerTeam);
  // A summer tournament's side: players from other leagues get their world careers (worldCareerTotals)
  const [poolV, setPoolV] = useState(worldPoolVersion());
  useEffect(() => onWorldPool(setPoolV), []);
  const careerOf = useMemo(
    () => (state.clubState ? worldCareerTotals(state, team?.players) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [team?.players, state.clubState, state.tournament, poolV],
  );
  const [filter, setFilter] = useState("ALL");
  const { key: sort, dir: sortDir, onSort } = useSort("position", "asc", SORT_SPECS);
  const [view, setView] = useState("list");

  const rows = useMemo(() => {
    if (!team) return [];
    const season = state.currentSeason;
    const list = team.players.map((p) => {
      // (for this club: what he did elsewhere this season is on his player screen)
      const st = clubSeasonCard(p, season, team.id);
      const form = st?.matchRatingCount ? st.matchRating / st.matchRatingCount : null;
      return { p, form, today: heroToday(state, p), apps: st?.appearances || 0, goals: st?.goals || 0 };
    });
    const filtered = filter === "ALL" ? list : list.filter((r) => r.p.position === filter);
    return sortBy(filtered, sort, sortDir, SQUAD_ROW_SORTS);
  }, [team, filter, sort, sortDir, state.currentSeason, state.pc]);
  // First week of January: each player's birthday change (aging.js)
  const yearWeek = !!team && team.players.some((p) => showYearBadge(state, p));

  if (!team) return <View style={styles.container} />;

  const captainId = clubCaptain(team)?.id;
  const wages = team.players.reduce((s, p) => s + (p.wage || 0), 0);
  const value = team.players.reduce((s, p) => s + (p.value || 0), 0);
  const avg = Math.round(team.players.reduce((s, p) => s + p.overall, 0) / Math.max(1, team.players.length));

  const age = team.players.reduce((s, p) => s + (p.age || 0), 0) / Math.max(1, team.players.length);
  const summaryItems = career
    ? [
        ["Players", team.players.length],
        ["Avg OVR", avg],
        ["Avg age", age.toFixed(1)],
        ["Your rank", ordinal(1 + team.players.filter((p) => p.overall > (team.players.find((x) => x.id === career.me)?.overall || 0)).length)],
      ]
    : [
        ["Players", team.players.length],
        ["Avg OVR", avg],
        ["Value", formatMoney(value)],
        ["Wages/wk", formatMoney(wages)],
      ];
  const sorts = career ? SORTS.filter((x) => x.id !== "value") : SORTS;
  const summaryCells = summaryItems.map(([l, v]) => (
    <View key={l} style={styles.summaryItem}>
      <Text style={styles.summaryVal}>{v}</Text>
      <Text style={styles.summaryLabel}>{l}</Text>
    </View>
  ));
  const openPlayer = (p) => navigation.navigate("PlayerDetail", { player: p, team });
  const filtersEl = (
    <View style={[styles.filters, compact && styles.filtersCompact]}>
      {FILTERS.map((f) => (
        <TouchableOpacity key={f} style={[styles.filter, filter === f && styles.filterActive]} onPress={() => setFilter(f)}>
          <Text style={[styles.filterText, filter === f && { color: theme.colors.accent }]}>{f === "ALL" ? "All" : f}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
  const listEl = (
    <>
      <View style={styles.colHead}>
        <TouchableOpacity
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 3 }}
          onPress={() => onSort("position")}
          testID="squad-sort-position"
          accessibilityRole="button"
          accessibilityLabel={sortA11yLabel("position", "position", sort === "position", sortDir)}
        >
          <Text style={[styles.colText, sort === "position" && styles.colActive]}>PLAYER</Text>
          {sort === "position" ? <SortArrow dir={sortDir} size={9} /> : null}
        </TouchableOpacity>
        {sorts.map((s) => (
          <TouchableOpacity
            key={s.id}
            style={styles.colCell}
            onPress={() => onSort(s.id)}
            testID={`squad-sort-${s.id}`}
            accessibilityRole="button"
            accessibilityLabel={sortA11yLabel(s.label, s.id, sort === s.id, sortDir)}
          >
            <Text style={[styles.colText, sort === s.id && styles.colActive]}>{s.label}</Text>
            {sort === s.id ? <SortArrow dir={sortDir} size={9} /> : null}
          </TouchableOpacity>
        ))}
      </View>

      <FlatList showsVerticalScrollIndicator={false}
        data={rows}
        keyExtractor={(r) => r.p.id}
        contentContainerStyle={{ paddingBottom: 20 }}
        initialNumToRender={18}
        renderItem={({ item: r }) => {
          const p = r.p;
          const fit = p.fitness ?? 100;
          const pot = p.potential || p.overall;
          const today = r.today || overallToday(p);
          const yb = yearWeek && showYearBadge(state, p) ? yearBadge(p) : null;
          return (
            <TouchableOpacity testID={`squad-row-${p.id}`} style={[styles.row, career?.me === p.id && styles.mine]} activeOpacity={0.75} onPress={() => openPlayer(p)}>
              <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={[styles.posBar, { backgroundColor: theme.getPositionColor(p.position) }]} />
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={30} />
                <View style={{ flex: 1 }}>
                  {yb && (
                    <View testID={`squad-year-${p.id}`} style={styles.yearBadge}>
                      <Text style={styles.yearAge}>{yb.age}</Text>
                      <Text style={[styles.yearOvr, { color: yb.tone === "up" ? "#22C55E" : yb.tone === "down" ? "#F0526B" : theme.colors.textTertiary }]}>{yb.ovr}</Text>
                    </View>
                  )}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                    {p.injured > 0 && <Ionicons name="medkit" size={11} color={theme.colors.rose} />}
                    {p.suspended > 0 && <View style={styles.redMini} />}
                    {p.loanedOut && <Ionicons name="airplane" size={11} color={theme.colors.sky} />}
                    {career?.me === p.id && <Text style={[styles.cap, { backgroundColor: theme.colors.accent, color: "#FFFFFF" }]}>YOU</Text>}
                    {p.id === captainId && <Text style={styles.cap}>C</Text>}
                    {p.retiring && <Text style={styles.retTag}>RET</Text>}
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>{p.position} · {p.nationality || "—"} · {r.apps} {r.apps === 1 ? "app" : "apps"}{r.goals ? ` · ${r.goals}⚽` : ""}</Text>
                </View>
              </View>
              {today.drop ? (
                <View style={styles.colCell} testID={`squad-ovr-${p.id}`}>
                  <Text style={[styles.ovrToday, { color: theme.getOverallColor(today.eff) }]}>{today.eff}</Text>
                  <Text style={[styles.ovrBase, today.drop < 0 && { color: theme.colors.success }]}>{today.base}{today.drop < 0 ? "\u2191" : "\u2193"}{Math.abs(today.drop)}</Text>
                </View>
              ) : (
                <Text style={[styles.cell, { color: theme.getOverallColor(p.overall), fontWeight: "900" }]}>{p.overall}</Text>
              )}
              <Text style={[styles.cell, { color: pot > p.overall ? theme.colors.success : theme.colors.textSecondary }]}>{pot}</Text>
              <Text style={styles.cell}>{p.age}</Text>
              <View style={styles.colCell}>
                <View style={styles.fitTrack}>
                  <View style={[styles.fitFill, { width: `${fit}%`, backgroundColor: fit > 75 ? "#22C55E" : fit > 55 ? "#F5B942" : "#F0526B" }]} />
                </View>
              </View>
              <Text style={[styles.cell, r.form ? { color: theme.getRatingColor(r.form) } : null]}>{r.form ? r.form.toFixed(1) : "—"}</Text>
              {career ? null : <Text style={[styles.cell, { fontSize: 10 }]}>{formatMoney(p.value || 0).replace("$", "")}</Text>}
            </TouchableOpacity>
          );
        }}
      />
    </>
  );
  // Split screen (a phone on its side, a tablet): the list and the field side by side
  const right = split ? Math.max(300, Math.round(width * 0.46)) : width;

  const viewToggle = !split && (
    <TouchableOpacity
      testID="squad-view-toggle"
      style={[styles.headerBtn, view === "field" && styles.headerBtnActive]}
      onPress={() => setView((v) => (v === "list" ? "field" : "list"))}
    >
      <Ionicons name={view === "list" ? "grid" : "list"} size={15} color={theme.colors.accent} />
      <Text style={styles.headerBtnText}>{view === "list" ? "Field" : "List"}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container} testID={career ? "pc-team" : undefined}>
      {career ? (
        <View style={[styles.summary, { alignItems: "center", backgroundColor: "transparent", marginTop: 6 }]}>
          {summaryCells}
          {viewToggle}
        </View>
      ) : (
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 10 }, headerEdge]}>
        <View style={compact ? null : { flex: 1 }}>
          {!compact && <Text style={styles.kicker}>FIRST TEAM</Text>}
          <Text style={[styles.title, compact && styles.titleCompact]}>Squad</Text>
        </View>
        {/* On a phone on its side the summary sits in the header row */}
        {compact ? <View style={styles.summaryInline}>{summaryCells}</View> : null}
        <TouchableOpacity testID="squad-tactics" style={styles.headerBtn} onPress={() => navigation.navigate("Tactics")}>
          <Ionicons name="easel" size={15} color={theme.colors.accent} />
          <Text style={styles.headerBtnText}>Tactics</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="squad-training" style={styles.headerBtn} onPress={() => navigation.navigate("Training")}>
          <Ionicons name="barbell" size={15} color={theme.colors.amber} />
          <Text style={styles.headerBtnText}>Training</Text>
        </TouchableOpacity>
        {viewToggle}
      </View>
      )}

      {!compact && !career && <View style={styles.summary}>{summaryCells}</View>}

      {split ? (
        <SplitPanes
          testID="squad-split"
          left={
            <>
              {filtersEl}
              {listEl}
            </>
          }
          leftFlex={width - right}
          rightFlex={right}
          right={<FieldView team={team} width={right} matches={state.matches} season={state.currentSeason} onPressPlayer={openPlayer} careerOf={careerOf} />}
        />
      ) : view === "field" ? (
        <FieldView team={team} width={width} matches={state.matches} season={state.currentSeason} onPressPlayer={openPlayer} careerOf={careerOf} />
      ) : (
        <>
          {filtersEl}
          {listEl}
        </>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary },
  title: { fontSize: 26, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -0.5 },
  // A phone on its side: one slim header row (title · summary · buttons)
  headerCompact: { alignItems: "center", paddingBottom: 6 },
  titleCompact: { fontSize: 18 },
  summaryInline: { flex: 1, flexDirection: "row" },
  filtersCompact: { paddingVertical: 5 },
  headerBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  headerBtnText: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary },
  summary: { flexDirection: "row", paddingHorizontal: 10, paddingVertical: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryVal: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  summaryLabel: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1, letterSpacing: 0.4 },
  filters: { flexDirection: "row", gap: 6, paddingHorizontal: 12, paddingVertical: 8 },
  filter: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  filterActive: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  filterText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  colHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  colCell: { width: 34, alignItems: "center" },
  colText: { fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary, letterSpacing: 0.5, textAlign: "center" },
  colActive: { color: theme.colors.accent },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  mine: { backgroundColor: theme.colors.accentSoft },
  posBar: { width: 3, height: 30, borderRadius: 2 },
  name: { fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary, flexShrink: 1 },
  meta: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 1 },
  cap: { fontSize: 9, fontWeight: "900", color: "#04120C", backgroundColor: theme.colors.gold, paddingHorizontal: 3, borderRadius: 3, overflow: "hidden" },
  retTag: { fontSize: 8, fontWeight: "900", color: theme.colors.textTertiary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.textTertiary, paddingHorizontal: 2, borderRadius: 3, overflow: "hidden" },
  // In the row's flow, on its own line above the name: it takes its own space and never covers the name
  yearBadge: { alignSelf: "flex-start", marginBottom: 2, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  yearAge: { fontSize: 8.5, fontWeight: "900", color: theme.colors.accent },
  yearOvr: { fontSize: 8.5, fontWeight: "900" },
  ovrToday: { fontSize: 12, fontWeight: "900", textAlign: "center" },
  ovrBase: { fontSize: 7.5, fontWeight: "700", color: "#F0526B", textAlign: "center" },
  redMini: { width: 7, height: 9, borderRadius: 1, backgroundColor: "#E63946" },
  cell: { width: 34, textAlign: "center", fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  fitTrack: { width: 26, height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  fitFill: { height: "100%" },
  headerBtnActive: { backgroundColor: theme.colors.accentSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.accent },
  fieldHead: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
  fieldTitle: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  fieldMeta: { fontSize: 10.5, color: theme.colors.textTertiary },
  fieldWrap: { position: "relative", marginHorizontal: 14, borderRadius: 14, overflow: "hidden" },
  modeChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  fieldNote: { fontSize: 9.5, color: theme.colors.textTertiary, paddingHorizontal: 14 },
  fitLegend: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendRing: { width: 9, height: 9, borderRadius: 5, borderWidth: 2 },
  legendBadge: { borderRadius: 3, paddingHorizontal: 3, paddingVertical: 0.5 },
  legendBadgeText: { fontSize: 8, fontWeight: "800", color: "#111111" },
  legendText: { fontSize: 9, color: theme.colors.textTertiary },
});
