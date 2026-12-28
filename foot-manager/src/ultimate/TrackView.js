import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useUT } from "./UTContext";
import { PACK_BY_ID } from "./utCore";
import { TRACK_LEVELS, TRACK_XP, trackReward, trackStatus } from "./utModes";
import { ms, fmtCoins } from "./modeStyles";

const EARN = [["Rivals match", "100, +50 for a win, +10 a goal"], ["Cup tie", "100, +75 for a win"], ["Draft match", "90, +60 for a win"], ["Evolution finished", "100"], ["SBC", "80"], ["Daily objective claimed", "60"], ["Shootout", "25, 60 for a win"], ["Ladder game", "15, 40 for a win"]];

/** The month's reward track. */
export default function TrackView() {
  const { ut, dispatch } = useUT();
  const t = trackStatus(ut);
  const now = new Date(), left = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  return (
    <View testID="ut-track">
      <LinearGradient colors={["#7A4A0B", "#1D140A"]} style={ms.hero}>
        <View style={ms.row}>
          <View style={{ flex: 1 }}>
            <Text asWritten style={ms.kicker}>{now.toLocaleString("en-GB", { month: "long" }).toUpperCase()} · {left} {left === 1 ? "DAY" : "DAYS"} LEFT</Text>
            <Text asWritten style={ms.heroTitle}>Season track</Text>
            <Text asWritten style={ms.heroDim}>Everything you play earns XP. {TRACK_LEVELS} rewards a month; claim them before it ends.</Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Text asWritten style={[ms.big, { color: "#FFC94A" }]} testID="track-level">{t.level}</Text>
            <Text asWritten style={ms.kicker}>LEVEL</Text>
          </View>
        </View>
        <View style={[ms.track, { backgroundColor: "rgba(255,255,255,0.2)" }]}>
          <View style={[ms.fill, { width: `${(t.into / TRACK_XP) * 100}%`, backgroundColor: "#FFC94A" }]} />
        </View>
        <Text asWritten style={ms.heroDim}>{t.level >= TRACK_LEVELS ? "Track complete" : `${t.into}/${TRACK_XP} XP to level ${t.level + 1}`}</Text>
      </LinearGradient>
      {t.ready.length ? (
        <View style={[ms.row, { marginTop: 10 }]}>
          <TouchableOpacity testID="track-claim" style={ms.playBtn} onPress={() => dispatch({ type: "TRACK_CLAIM" })}>
            <Ionicons name="gift" size={16} color="#FFFFFF" />
            <Text style={ms.playText}>Claim {t.ready.length} {t.ready.length === 1 ? "reward" : "rewards"}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <Text style={ms.section}>Rewards</Text>
      <View style={s.grid}>
        {Array.from({ length: TRACK_LEVELS }, (_, i) => i + 1).map((l) => {
          const r = trackReward(l), got = t.claimed.includes(l), ready = t.ready.includes(l);
          return (
            <TouchableOpacity key={l} testID={`track-${l}`} disabled={!ready} onPress={() => dispatch({ type: "TRACK_CLAIM", level: l })} style={[s.cell, ready && { borderColor: theme.colors.gold, borderWidth: 1.5 }, got && { opacity: 0.55 }]}>
              <Text style={s.level}>{l}</Text>
              <Ionicons name={got ? "checkmark-circle" : r.pack ? "albums" : "ellipse"} size={r.pack || got ? 18 : 14} color={got ? "#22C55E" : theme.colors.gold} />
              <Text style={s.what} numberOfLines={2}>{r.pack ? PACK_BY_ID[r.pack].name : `${fmtCoins(r.coins)} coins`}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={ms.section}>How to earn XP</Text>
      <View style={ms.card}>
        {EARN.map(([k, v]) => (
          <View key={k} style={[ms.row, { paddingVertical: 4 }]}>
            <Text style={[ms.text, { flex: 1 }]}>{k}</Text>
            <Text style={ms.dim}>{v}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const s = trackStyles({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  cell: { flexBasis: "18%", flexGrow: 1, minWidth: 58, alignItems: "center", gap: 3, paddingVertical: 8, paddingHorizontal: 3, borderRadius: 10, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  level: { fontSize: 10, fontWeight: "900", color: theme.colors.textTertiary },
  what: { fontSize: 9.5, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center", minHeight: 24 },
});
