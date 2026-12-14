import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import { formatMoney } from "../utils/clubSystems";
import { getFormationSlots, positionRating, fitLevel, FIT_COLOR, autoPickXI } from "../utils/formations";

const FILTERS = ["ALL", "GK", "DEF", "MID", "FWD"];
const SORTS = [
  { id: "overall", label: "OVR" },
  { id: "potential", label: "POT" },
  { id: "age", label: "Age" },
  { id: "fitness", label: "Fit" },
  { id: "form", label: "Form" },
  { id: "value", label: "Value" },
];
const POS_ORDER = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
const lastName = (n) => String(n || "").trim().split(" ").pop();

/**
 * Pitch view: the same formation layout as the tactics board, but with short
 * cards so the whole XI fits without scrolling. Read-only — tap a card to open
 * the player.
 */
function FieldView({ team, width, onPressPlayer }) {
  const formation = team.formation || "4-3-3";
  const slots = useMemo(() => getFormationSlots(formation), [formation]);
  const xi = useMemo(() => autoPickXI(team.players, formation), [team.players, formation]);
  const byId = useMemo(() => Object.fromEntries(team.players.map((p) => [p.id, p])), [team.players]);

  const pitchW = Math.min(width, 820) - 28;
  const pitchH = Math.round(pitchW * 1.16);
  const cardW = Math.min(74, pitchW / 4.6);
  const cardH = Math.round(cardW * 0.86);

  const placed = slots.map((s, i) => {
    const p = xi[i]?.player || byId[xi[i]?.player?.id];
    const cx = pitchW * 0.1 + (s.x / 100) * pitchW * 0.8;
    const depth = Math.max(0, Math.min(1, (s.y - 6) / 76));
    const cy = pitchH * (0.9 - depth * 0.8);
    return { slot: s, player: p, x: cx - cardW / 2, y: cy - cardH / 2 };
  });

  const rating = Math.round(
    placed.reduce((s, e) => s + (e.player ? positionRating(e.player, e.slot.role) : 0), 0) / 11,
  );

  return (
    <View testID="squad-field-view">
      <View style={styles.fieldHead}>
        <Ionicons name="easel" size={13} color={theme.colors.accent} />
        <Text style={styles.fieldTitle}>{formation}</Text>
        <Text style={styles.fieldMeta}>Best XI · {rating} rated</Text>
      </View>
      <View style={[styles.fieldWrap, { height: pitchH }]}>
        <View style={styles.pitch}>
          {Array.from({ length: 8 }).map((_, i) => (
            <View key={i} style={[styles.stripe, { top: (pitchH / 8) * i, height: pitchH / 8, opacity: i % 2 ? 0.05 : 0 }]} />
          ))}
          <View style={styles.halfLine} />
          <View style={[styles.pitchBox, { height: pitchH * 0.13 }]} />
          <View style={[styles.pitchBox, { bottom: 0, height: pitchH * 0.13, top: undefined }]} />
        </View>
        {placed.map((e, i) => {
          const p = e.player;
          const eff = p ? positionRating(p, e.slot.role) : 0;
          const fit = p ? fitLevel(p, e.slot.role) : "natural";
          const out = p && (p.injured > 0 || p.suspended > 0);
          return (
            <TouchableOpacity
              key={`${e.slot.id}-${i}`}
              testID={`squad-field-${i}`}
              activeOpacity={0.75}
              onPress={() => p && onPressPlayer(p)}
              style={[styles.fieldCard, { left: e.x, top: e.y, width: cardW }, out && { opacity: 0.5 }]}
            >
              <View style={[styles.fieldCardTop, { borderColor: p ? FIT_COLOR[fit] : theme.colors.cardBorder }]}>
                <PlayerFace name={p?.name || "?"} playerId={p?.id} size={cardW * 0.42} />
                <View style={[styles.fieldOvr, { backgroundColor: p ? FIT_COLOR[fit] : theme.colors.surfaceTertiary }]}>
                  <Text style={styles.fieldOvrText}>{p ? eff : "–"}</Text>
                </View>
                {out && <Ionicons name={p.injured > 0 ? "medkit" : "card"} size={9} color="#FF5C7A" style={styles.fieldFlag} />}
              </View>
              <Text style={styles.fieldName} numberOfLines={1}>{p ? lastName(p.name) : "Empty"}</Text>
              <Text style={styles.fieldRole} numberOfLines={1}>{e.slot.role}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.fitLegend}>
        {[["natural", "Natural"], ["accomplished", "Accomplished"], ["awkward", "Awkward"], ["unconvincing", "Out of position"]].map(([k, label]) => (
          <View key={k} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: FIT_COLOR[k] }]} />
            <Text style={styles.legendText}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function SquadScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const [filter, setFilter] = useState("ALL");
  const [sort, setSort] = useState("position");
  const [view, setView] = useState("list");

  const rows = useMemo(() => {
    if (!team) return [];
    const season = state.currentSeason;
    const list = team.players.map((p) => {
      const st = p.statistics?.[season];
      const form = st?.matchRatingCount ? st.matchRating / st.matchRatingCount : null;
      return { p, form, apps: st?.appearances || 0, goals: st?.goals || 0 };
    });
    const filtered = filter === "ALL" ? list : list.filter((r) => r.p.position === filter);
    const key = {
      overall: (r) => -r.p.overall,
      potential: (r) => -(r.p.potential || r.p.overall),
      age: (r) => r.p.age,
      fitness: (r) => -(r.p.fitness ?? 100),
      form: (r) => -(r.form ?? 0),
      value: (r) => -(r.p.value || 0),
      position: (r) => (POS_ORDER[r.p.position] ?? 2) * 1000 - r.p.overall,
    }[sort];
    return [...filtered].sort((a, b) => key(a) - key(b));
  }, [team, filter, sort, state.currentSeason]);

  if (!team) return <View style={styles.container} />;

  const wages = team.players.reduce((s, p) => s + (p.wage || 0), 0);
  const value = team.players.reduce((s, p) => s + (p.value || 0), 0);
  const avg = Math.round(team.players.reduce((s, p) => s + p.overall, 0) / Math.max(1, team.players.length));

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>FIRST TEAM</Text>
          <Text style={styles.title}>Squad</Text>
        </View>
        <TouchableOpacity testID="squad-tactics" style={styles.headerBtn} onPress={() => navigation.navigate("Tactics")}>
          <Ionicons name="easel" size={15} color={theme.colors.accent} />
          <Text style={styles.headerBtnText}>Tactics</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="squad-training" style={styles.headerBtn} onPress={() => navigation.navigate("Training")}>
          <Ionicons name="barbell" size={15} color={theme.colors.amber} />
          <Text style={styles.headerBtnText}>Training</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="squad-view-toggle"
          style={[styles.headerBtn, view === "field" && styles.headerBtnActive]}
          onPress={() => setView((v) => (v === "list" ? "field" : "list"))}
        >
          <Ionicons name={view === "list" ? "grid" : "list"} size={15} color={theme.colors.accent} />
          <Text style={styles.headerBtnText}>{view === "list" ? "Field" : "List"}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.summary}>
        {[
          ["Players", team.players.length],
          ["Avg OVR", avg],
          ["Value", formatMoney(value)],
          ["Wages/wk", formatMoney(wages)],
        ].map(([l, v]) => (
          <View key={l} style={styles.summaryItem}>
            <Text style={styles.summaryVal}>{v}</Text>
            <Text style={styles.summaryLabel}>{l}</Text>
          </View>
        ))}
      </View>

      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <TouchableOpacity key={f} style={[styles.filter, filter === f && styles.filterActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.filterText, filter === f && { color: theme.colors.accent }]}>{f === "ALL" ? "All" : f}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {view === "field" ? (
        <FieldView
          team={team}
          width={width}
          onPressPlayer={(p) => navigation.navigate("PlayerDetail", { player: p, team })}
        />
      ) : (
        <>
      <View style={styles.colHead}>
        <TouchableOpacity style={{ flex: 1 }} onPress={() => setSort("position")}>
          <Text style={[styles.colText, sort === "position" && styles.colActive]}>PLAYER</Text>
        </TouchableOpacity>
        {SORTS.map((s) => (
          <TouchableOpacity key={s.id} style={styles.colCell} onPress={() => setSort(s.id)}>
            <Text style={[styles.colText, sort === s.id && styles.colActive]}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.p.id}
        contentContainerStyle={{ paddingBottom: 20 }}
        initialNumToRender={18}
        renderItem={({ item: r }) => {
          const p = r.p;
          const fit = p.fitness ?? 100;
          const pot = p.potential || p.overall;
          return (
            <TouchableOpacity testID={`squad-row-${p.id}`} style={styles.row} activeOpacity={0.75} onPress={() => navigation.navigate("PlayerDetail", { player: p, team })}>
              <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={[styles.posBar, { backgroundColor: theme.getPositionColor(p.position) }]} />
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={30} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                    {p.injured > 0 && <Ionicons name="medkit" size={11} color={theme.colors.rose} />}
                    {p.suspended > 0 && <View style={styles.redMini} />}
                    {p.loanedOut && <Ionicons name="airplane" size={11} color={theme.colors.sky} />}
                    {p.id === team.captain && <Text style={styles.cap}>C</Text>}
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>{p.position} · {p.nationality || "—"} · {r.apps} apps{r.goals ? ` · ${r.goals}⚽` : ""}</Text>
                </View>
              </View>
              <Text style={[styles.cell, { color: theme.getOverallColor(p.overall), fontWeight: "900" }]}>{p.overall}</Text>
              <Text style={[styles.cell, { color: pot > p.overall ? theme.colors.accent : theme.colors.textSecondary }]}>{pot}</Text>
              <Text style={styles.cell}>{p.age}</Text>
              <View style={styles.colCell}>
                <View style={styles.fitTrack}>
                  <View style={[styles.fitFill, { width: `${fit}%`, backgroundColor: fit > 75 ? "#22C55E" : fit > 55 ? "#F5B942" : "#F0526B" }]} />
                </View>
              </View>
              <Text style={[styles.cell, r.form ? { color: theme.getRatingColor(r.form) } : null]}>{r.form ? r.form.toFixed(1) : "—"}</Text>
              <Text style={[styles.cell, { fontSize: 10 }]}>{formatMoney(p.value || 0).replace("$", "")}</Text>
            </TouchableOpacity>
          );
        }}
      />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary },
  title: { fontSize: 26, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -0.5 },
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
  posBar: { width: 3, height: 30, borderRadius: 2 },
  name: { fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary, flexShrink: 1 },
  meta: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 1 },
  cap: { fontSize: 9, fontWeight: "900", color: "#04120C", backgroundColor: theme.colors.gold, paddingHorizontal: 3, borderRadius: 3, overflow: "hidden" },
  redMini: { width: 7, height: 9, borderRadius: 1, backgroundColor: "#E63946" },
  cell: { width: 34, textAlign: "center", fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  fitTrack: { width: 26, height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  fitFill: { height: "100%" },
  headerBtnActive: { backgroundColor: theme.colors.accentSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.accent },
  fieldHead: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
  fieldTitle: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  fieldMeta: { fontSize: 10.5, color: theme.colors.textTertiary },
  fieldWrap: { position: "relative", marginHorizontal: 14, borderRadius: 14, overflow: "hidden" },
  pitch: { ...StyleSheet.absoluteFillObject, backgroundColor: "#2E8B4E", borderRadius: 14, borderWidth: 2, borderColor: "rgba(255,255,255,0.3)", overflow: "hidden" },
  stripe: { position: "absolute", left: 0, right: 0, backgroundColor: "#FFFFFF" },
  halfLine: { position: "absolute", left: 0, right: 0, top: "50%", height: 1.5, backgroundColor: "rgba(255,255,255,0.45)" },
  pitchBox: { position: "absolute", top: 0, left: "22%", right: "22%", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.45)", borderTopWidth: 0 },
  fieldCard: { position: "absolute", alignItems: "center", gap: 1 },
  fieldCardTop: { borderWidth: 2, borderRadius: 10, padding: 2, backgroundColor: "rgba(8,16,28,0.72)", alignItems: "center" },
  fieldOvr: { position: "absolute", bottom: -5, minWidth: 20, paddingHorizontal: 3, height: 15, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  fieldOvrText: { fontSize: 9.5, fontWeight: "900", color: "#04120C" },
  fieldFlag: { position: "absolute", top: -3, left: -3 },
  fieldName: { fontSize: 9.5, fontWeight: "800", color: "#FFFFFF", textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 3, maxWidth: 72, textAlign: "center" },
  fieldRole: { fontSize: 8, fontWeight: "800", color: "rgba(255,255,255,0.7)" },
  fitLegend: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 20 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { fontSize: 9, color: theme.colors.textTertiary },
});
