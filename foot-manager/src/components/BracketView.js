import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { theme } from "../styles/theme";
import { TeamBadge } from "./UI";

const COL_W = 158;
const SLOT_H = 70;

/**
 * Knock-out bracket. `rounds`: [{ name, ties: [{ top, bottom, note }] }]
 * where a side is { id, score, win } (id null = not drawn yet).
 * Rounds with more than 8 ties are shown as lists (pick them with the chips);
 * the bracket itself starts after the last of those (a cup can open with a
 * small preliminary round and grow). The fullest column makes the height.
 */
export default function BracketView({ rounds, team, highlightId, testID }) {
  const start = rounds.reduce((n, r, i) => (r.ties.length > 8 ? i + 1 : n), 0);
  const early = rounds.slice(0, start);
  const bracket = rounds.slice(start);
  const [listRound, setListRound] = useState(null);
  if (!rounds.length) return null;
  const hl = highlightId != null ? String(highlightId) : null;

  return (
    <View testID={testID}>
      {early.length > 0 && (
        <>
          <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {early.map((r, i) => (
              <TouchableOpacity key={r.name + i} style={[styles.chip, listRound === i && styles.chipOn]} onPress={() => setListRound(listRound === i ? null : i)}>
                <Text style={[styles.chipText, listRound === i && styles.chipTextOn]}>
                  {r.name} · {r.ties.length}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {listRound != null && early[listRound] && (
            <View style={styles.list}>
              {early[listRound].ties.map((t, k) => (
                <TieLine key={k} t={t} team={team} hl={hl} />
              ))}
            </View>
          )}
        </>
      )}
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 4, paddingRight: 8 }}>
        {bracket.map((r, ci) => (
          <View key={r.name + ci} testID={`bracket-col-${ci}`} style={{ width: COL_W, marginRight: 10 }}>
            <Text style={styles.colHead} numberOfLines={1}>
              {r.name}
            </Text>
            <View style={{ flexGrow: 1, justifyContent: "space-around" }}>
              {r.ties.map((t, k) => (
                <View key={k} style={styles.slot}>
                  <TieCard t={t} team={team} hl={hl} />
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function Side({ side, team, hl, decided }) {
  const t = side.id != null ? team(side.id) : null;
  const mine = hl != null && side.id != null && String(side.id) === hl;
  const lost = decided && !side.win;
  return (
    <View style={styles.side}>
      {t ? <TeamBadge teamName={t.name} teamColor={t.color} logoUrl={t.logo} size={14} /> : <View style={styles.tbd} />}
      <Text style={[styles.sideName, lost && styles.dim, side.win && styles.win, side.projected && styles.projected, mine && { color: theme.colors.accent }]} numberOfLines={1}>
        {t ? t.short && t.name.length > 16 ? t.short : t.name : "TBD"}
      </Text>
      <Text style={[styles.sideScore, lost && styles.dim, side.win && styles.win]}>{side.score ?? ""}</Text>
    </View>
  );
}

function TieCard({ t, team, hl }) {
  const decided = !!(t.top.win || t.bottom.win);
  const mine = hl != null && (String(t.top.id) === hl || String(t.bottom.id) === hl);
  return (
    <View style={[styles.card, mine && styles.cardMine]}>
      <Side side={t.top} team={team} hl={hl} decided={decided} />
      <View style={styles.sep} />
      <Side side={t.bottom} team={team} hl={hl} decided={decided} />
      {!!t.note && (
        <Text style={styles.note} numberOfLines={1}>
          {t.note}
        </Text>
      )}
    </View>
  );
}

function TieLine({ t, team, hl }) {
  const name = (s) => (s.id != null ? team(s.id)?.name || "?" : "TBD");
  const mine = hl != null && (String(t.top.id) === hl || String(t.bottom.id) === hl);
  const played = t.top.score != null;
  return (
    <View style={[styles.line, mine && styles.cardMine]}>
      <Text style={[styles.lineTeam, { textAlign: "right" }, t.top.win && styles.win]} numberOfLines={1}>
        {name(t.top)}
      </Text>
      <Text style={styles.lineScore}>{played ? `${t.top.score} - ${t.bottom.score}` : "v"}</Text>
      <Text style={[styles.lineTeam, t.bottom.win && styles.win]} numberOfLines={1}>
        {name(t.bottom)}
        {t.note ? ` (${t.note})` : ""}
      </Text>
    </View>
  );
}

const styles = trackStyles({
  slot: { minHeight: SLOT_H, justifyContent: "center", paddingVertical: 3 },
  chips: { gap: 6, paddingBottom: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  chipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  chipText: { fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary },
  chipTextOn: { color: theme.colors.accent },
  list: { padding: 8, marginBottom: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingHorizontal: 4, borderRadius: 6 },
  lineTeam: { flex: 1, fontSize: 11.5, color: theme.colors.textSecondary },
  lineScore: { width: 44, textAlign: "center", fontSize: 11.5, fontWeight: "900", color: theme.colors.textPrimary },
  colHead: { fontSize: 10, fontWeight: "900", letterSpacing: 0.8, textTransform: "uppercase", color: theme.colors.textTertiary, marginBottom: 6, textAlign: "center" },
  card: { borderRadius: 10, paddingVertical: 5, paddingHorizontal: 8, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardMine: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  side: { flexDirection: "row", alignItems: "center", gap: 6, height: 20 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.cardBorder, marginVertical: 2 },
  tbd: { width: 14, height: 14, borderRadius: 7, backgroundColor: theme.colors.surfaceSecondary },
  sideName: { flex: 1, fontSize: 11.5, fontWeight: "700", color: theme.colors.textPrimary },
  sideScore: { minWidth: 16, textAlign: "right", fontSize: 12, fontWeight: "900", color: theme.colors.textSecondary },
  win: { color: theme.colors.textPrimary, fontWeight: "900" },
  dim: { color: theme.colors.textTertiary },
  projected: { fontStyle: "italic", color: theme.colors.textSecondary },
  note: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2 },
});
