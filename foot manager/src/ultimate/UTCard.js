import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { PlayerFace } from "../components/UI";
import { RARITY_STYLE, styleKey, cardRating } from "./utCore";

const SIZES = {
  pitch: { w: 56, h: 64, ovr: 12, name: 7.5, face: 30, stats: false, compact: true },
  xs: { w: 52, h: 72, ovr: 13, name: 7.5, face: 30, stats: false },
  sm: { w: 66, h: 92, ovr: 16, name: 8.5, face: 38, stats: false },
  md: { w: 98, h: 136, ovr: 22, name: 10.5, face: 56, stats: true },
  lg: { w: 156, h: 216, ovr: 34, name: 15, face: 92, stats: true },
};

const NAT_ABBR = (n) => (n || "").slice(0, 3).toUpperCase();

/**
 * FUT-style player card. `width` scales every dimension of the chosen size
 * proportionally; "pitch" is a short variant for the squad field view.
 */
export default function UTCard({ card, size = "sm", width, chem, dim, selected, testID }) {
  if (!card) return null;
  const base = SIZES[size] || SIZES.sm;
  const k = width ? width / base.w : 1;
  const S = { ...base, w: base.w * k, h: base.h * k, ovr: base.ovr * k, name: base.name * k, face: Math.round(base.face * k) };
  const st = RARITY_STYLE[styleKey(card)] || RARITY_STYLE.gold;
  const ovr = cardRating(card);
  const lastName = String(card.name || "").split(" ").pop();
  const pos = (card.roles || card.pos).split(",")[0].trim();
  const radius = S.w * 0.12;
  const pad = Math.max(2, 5 * k * (S.compact ? 0.7 : 1));
  const dot = Math.max(3, 5 * k);
  const chemDots =
    chem != null ? (
      <View style={[styles.chemRow, { gap: 2 * k }]}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: i < chem ? "#00E08A" : "rgba(0,0,0,0.25)" }} />
        ))}
      </View>
    ) : null;

  if (S.compact) {
    return (
      <View testID={testID} style={[{ width: S.w, height: S.h }, dim && { opacity: 0.45 }, selected && styles.selected]}>
        <LinearGradient colors={st.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, { borderRadius: radius, padding: pad }]}>
          {card.rare || card.special ? <View style={[styles.shine, { borderRadius: radius }]} /> : null}
          <View style={styles.compactTop}>
            <View style={{ alignItems: "center" }}>
              <Text style={[styles.ovr, { fontSize: S.ovr, color: st.text, lineHeight: S.ovr * 1.1 }]}>{ovr}</Text>
              <Text style={[styles.pos, { fontSize: S.ovr * 0.5, color: st.text, marginTop: 0 }]}>{pos}</Text>
            </View>
            <PlayerFace name={card.name} faceUrl={null} playerId={card.pid} size={S.face} />
          </View>
          <Text style={[styles.name, { fontSize: S.name, color: st.text, marginTop: 1 }]} numberOfLines={1}>{lastName}</Text>
          <View style={[styles.footer, { justifyContent: "center" }]}>{chemDots}</View>
        </LinearGradient>
      </View>
    );
  }

  return (
    <View testID={testID} style={[{ width: S.w, height: S.h }, dim && { opacity: 0.45 }, selected && styles.selected]}>
      <LinearGradient colors={st.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, { borderRadius: radius, padding: pad }]}>
        {card.rare || card.special ? <View style={[styles.shine, { borderRadius: radius }]} /> : null}
        <View style={styles.topRow}>
          <View style={{ alignItems: "center" }}>
            <Text style={[styles.ovr, { fontSize: S.ovr, color: st.text }]}>{ovr}</Text>
            <Text style={[styles.pos, { fontSize: S.ovr * 0.42, color: st.text }]}>{pos}</Text>
            {size !== "xs" && <Text style={[styles.nat, { fontSize: S.ovr * 0.34, color: st.text }]}>{NAT_ABBR(card.nat)}</Text>}
          </View>
          <View style={{ flex: 1, alignItems: "center", marginTop: S.h * 0.02 }}>
            <PlayerFace name={card.name} faceUrl={null} playerId={card.pid} size={S.face} />
          </View>
        </View>
        <Text style={[styles.name, { fontSize: S.name, color: st.text }]} numberOfLines={1}>{lastName}</Text>
        {S.stats ? (
          <View style={styles.stats}>
            {(card.gk || [
              ["PAC", card.pac],
              ["SHO", card.sho],
              ["PAS", card.pas],
              ["DRI", card.dri],
              ["DEF", card.def],
              ["PHY", card.phy],
            ]).map(([key, v]) => (
              <View key={key} style={styles.stat}>
                <Text style={[styles.statVal, { fontSize: S.name * 0.95, color: st.text }]}>{Math.min(99, v + (card.level || 0))}</Text>
                <Text style={[styles.statKey, { fontSize: S.name * 0.62, color: st.text }]}>{key}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.footer}>
          {card.level > 0 ? <Text style={[styles.level, { fontSize: S.name * 0.75, color: st.text }]}>{"★".repeat(card.level)}</Text> : <View />}
          {chemDots}
        </View>
        {size === "lg" && <Text style={[styles.club, { color: st.text, fontSize: 9 * k }]} numberOfLines={1}>{card.club} · {card.league}</Text>}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, padding: 5, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  shine: { position: "absolute", top: -10, left: -30, width: "60%", height: "140%", backgroundColor: "rgba(255,255,255,0.14)", transform: [{ rotate: "20deg" }] },
  selected: { transform: [{ scale: 1.04 }], shadowColor: "#00E08A", shadowOpacity: 0.9, shadowRadius: 8, elevation: 8 },
  topRow: { flexDirection: "row" },
  compactTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  ovr: { fontWeight: "900", lineHeight: undefined },
  pos: { fontWeight: "900", marginTop: -2 },
  nat: { fontWeight: "800", opacity: 0.8 },
  name: { textAlign: "center", fontWeight: "900", marginTop: 2 },
  stats: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: 2 },
  stat: { width: "33%", alignItems: "center" },
  statVal: { fontWeight: "900" },
  statKey: { fontWeight: "700", opacity: 0.8, marginTop: -2 },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: "auto" },
  level: { fontWeight: "900" },
  chemRow: { flexDirection: "row" },
  club: { fontSize: 9, fontWeight: "700", textAlign: "center", opacity: 0.85 },
});
