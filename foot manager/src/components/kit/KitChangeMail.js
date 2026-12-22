/**
 * KitChangeMail — the "new kits for the season" mail (data.kind "newKits",
 * kits.newKitsMail): each redesigned kit, last season's beside this season's.
 */
import React from "react";
import { View, Text, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import KitView from "./KitView";

const C = theme.colors;
const LABEL = { home: "Home", away: "Away", keeper: "Keeper" };
const NUM = { home: 10, away: 7, keeper: 1 };

export default function KitChangeMail({ d }) {
  const changes = Array.isArray(d?.changes) ? d.changes : [];
  if (!changes.length) return null;
  return (
    <View style={s.card} testID="mail-new-kits">
      <View style={s.headRow}>
        <Ionicons name="shirt-outline" size={13} color={C.accent} />
        <Text style={s.head}>NEW KITS{d.season ? ` · SEASON ${d.season}` : ""}</Text>
      </View>
      {changes.map((c) => (
        <View key={c.slot} style={s.row} testID={`mail-new-kit-${c.slot}`}>
          <Text style={s.slot}>{LABEL[c.slot] || c.slot}</Text>
          <View style={s.pair}>
            <View style={s.cell}>
              <View style={s.old}>
                <KitView kit={c.before} size={62} number={NUM[c.slot] || 10} />
              </View>
              <Text style={s.tag}>Last season</Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color={C.textTertiary} />
            <View style={s.cell}>
              <KitView kit={c.after} size={62} number={NUM[c.slot] || 10} />
              <Text style={[s.tag, { color: C.accent }]}>This season</Text>
            </View>
          </View>
          {c.now ? (
            <Text style={s.desc} numberOfLines={3}>
              {c.now}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const s = trackStyles({
  card: { borderRadius: 14, padding: 12, marginTop: 10, backgroundColor: C.surface, borderWidth: 1, borderColor: C.cardBorder },
  headRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  head: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8, color: C.accent },
  row: { paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardBorder },
  slot: { fontSize: 12, fontWeight: "800", color: C.textPrimary, marginBottom: 4 },
  pair: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18 },
  cell: { alignItems: "center" },
  old: { opacity: 0.6 },
  tag: { fontSize: 10, fontWeight: "700", color: C.textTertiary, marginTop: 2 },
  desc: { fontSize: 11, color: C.textSecondary, textAlign: "center", marginTop: 4, lineHeight: 15 },
});
