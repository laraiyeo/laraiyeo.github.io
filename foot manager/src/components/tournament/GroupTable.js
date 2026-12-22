/**
 * GroupTable — one tournament group (utils/tournaments.groupTables): position,
 * flag / crest, P W D L GD Pts. Top two in green; third in amber when the best
 * third-placed sides go through.
 */
import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { theme } from "../../styles/theme";
import SideMark from "./SideMark";
import { groupLetter } from "../../utils/tournaments";

export default function GroupTable({ T, index, rows, highlightId, thirdsGo = false, onTeam, compact = false }) {
  const teamOf = (id) => (T.teams || []).find((t) => t.id === id) || T.entrants.find((e) => e.id === id) || { name: id };
  return (
    <View style={styles.card} testID={`group-${groupLetter(index)}`}>
      <View style={styles.head}>
        <Text style={styles.title}>Group {groupLetter(index)}</Text>
        {["P", "W", "D", "L", "GD", "Pts"].map((h) => (
          <Text key={h} style={[styles.cell, styles.headCell, h === "Pts" && styles.pts]}>
            {h}
          </Text>
        ))}
      </View>
      {rows.map((r, i) => {
        const t = teamOf(r.id);
        const mine = r.id === highlightId;
        const zone = i < 2 ? theme.colors.success : i === 2 && thirdsGo ? theme.colors.amber || "#FFA53D" : "transparent";
        return (
          <TouchableOpacity key={r.id} activeOpacity={onTeam ? 0.7 : 1} onPress={() => onTeam?.(r.id)} style={[styles.row, mine && styles.rowMine]}>
            <View style={[styles.zone, { backgroundColor: zone }]} />
            <Text style={styles.pos}>{i + 1}</Text>
            <SideMark side={t} clubs={T.kind === "clubs"} size={20} />
            <Text style={[styles.name, mine && { color: theme.colors.gold }]} numberOfLines={1}>
              {compact ? t.shortName || t.code || t.name : t.name}
            </Text>
            {[r.p, r.w, r.d, r.l, r.gd > 0 ? `+${r.gd}` : r.gd, r.pts].map((v, k) => (
              <Text key={k} style={[styles.cell, k === 5 && styles.pts]}>
                {v}
              </Text>
            ))}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = trackStyles({
  card: { backgroundColor: theme.colors.surface, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.cardBorder, paddingVertical: 6, marginBottom: 10 },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 4 },
  title: { flex: 1, fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: 0.4 },
  headCell: { color: theme.colors.textTertiary, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 6, gap: 6 },
  rowMine: { backgroundColor: theme.colors.goldSoft },
  zone: { width: 3, height: 18, borderRadius: 2, marginLeft: -8 },
  pos: { width: 14, fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  name: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  cell: { width: 26, textAlign: "center", fontSize: 12, color: theme.colors.textSecondary },
  pts: { fontWeight: "900", color: theme.colors.textPrimary },
});
