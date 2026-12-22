/**
 * DrawScreen — the draw room. Opens one draw ceremony:
 *
 *   navigation.navigate("Draw", { ref })            a stored draw (utils/draws.js buildDrawSpec)
 *   navigation.navigate("Draw", { spec })           any spec built elsewhere
 *   navigation.navigate("Draw", { ref, mailId })    from a draw mail: back to that mail at the end
 *
 * Without a draw it lists every draw the save can show this season.
 */
import React, { useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenSize } from "../utils/useScreenSize";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import DrawCeremony from "../components/draw/DrawCeremony";
import { availableDraws, buildDrawSpec, drawActions, resolveDrawRef } from "../utils/draws";

const C = theme.colors;

export default function DrawScreen({ navigation, route }) {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const { compact } = useScreenSize(); // a phone on its side: a slim header
  const params = route?.params || {};
  const { mailId } = params;
  const ref = params.spec ? { spec: params.spec } : params.ref ? resolveDrawRef(state, params.ref) : null;
  // Built once per draw: the ceremony replays a fixed result
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const spec = useMemo(() => (ref ? buildDrawSpec(state, ref) : null), [JSON.stringify(ref || null)]);
  const hasRef = !!ref;
  const list = useMemo(() => (hasRef ? [] : availableDraws(state)), [hasRef, state]);

  const leave = () => {
    if (mailId) {
      dispatch({ type: drawActions.RESOLVE_DRAW_MAIL, payload: { id: mailId, how: "attended" } });
      navigation.navigate("Mailbox", { mailId });
    } else if (navigation.canGoBack?.() !== false) navigation.goBack();
  };

  if (spec) {
    return (
      <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <DrawCeremony spec={spec} onDone={leave} onClose={leave} />
      </View>
    );
  }

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={[s.header, compact && s.headerCompact]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back} testID="draw-back">
          <Ionicons name="chevron-back" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <Text style={[s.title, compact && s.titleCompact]}>Draws</Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        {ref ? (
          <View style={s.empty}>
            <Ionicons name="albums-outline" size={36} color={C.textTertiary} />
            <Text style={s.emptyText}>This draw is no longer available.</Text>
            <Text style={s.emptySub}>Draws can be replayed during the season they were made.</Text>
          </View>
        ) : list.length ? (
          list.map((d, i) => (
            <TouchableOpacity key={i} style={s.row} onPress={() => navigation.setParams({ ref: d.ref })} activeOpacity={0.75}>
              <Ionicons name="albums-outline" size={18} color={C.gold} />
              <Text style={s.rowText} numberOfLines={1}>{d.label}</Text>
              <Ionicons name="play-circle-outline" size={20} color={C.accent} />
            </TouchableOpacity>
          ))
        ) : (
          <View style={s.empty}>
            <Ionicons name="albums-outline" size={36} color={C.textTertiary} />
            <Text style={s.emptyText}>No draws yet this season.</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const s = trackStyles({
  root: { flex: 1, backgroundColor: C.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  back: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: C.surface },
  title: { fontSize: 20, fontWeight: "900", color: C.textPrimary },
  headerCompact: { paddingTop: 6, paddingBottom: 4 },
  titleCompact: { fontSize: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 12, backgroundColor: C.surface, marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.cardBorder },
  rowText: { flex: 1, fontSize: 14, fontWeight: "800", color: C.textPrimary },
  empty: { alignItems: "center", paddingTop: 60, gap: 8 },
  emptyText: { fontSize: 15, fontWeight: "800", color: C.textSecondary },
  emptySub: { fontSize: 12, color: C.textTertiary, textAlign: "center" },
});
