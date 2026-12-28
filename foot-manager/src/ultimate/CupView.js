import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useUT } from "./UTContext";
import { todayKey, PACK_BY_ID, divisionLabel, teamStrength } from "./utCore";
import { utColor } from "./utIdentity";
import { CUP_ROUNDS, CUP_NAME, CUP_ME, cupEntry, cupNext, cupReward, cupTeam } from "./utModes";
import { ms, fmtCoins } from "./modeStyles";

/** One tie of the draw: two lines, the winner in bold. */
function Tie({ run, tie, clubName, color }) {
  const line = (id, g, p) => {
    const t = cupTeam(run, id), me = id === CUP_ME, through = tie.w === id;
    return (
      <View style={s.line}>
        <View style={[ms.dot, { width: 8, height: 8, backgroundColor: me ? color : t?.color }]} />
        <Text style={[s.name, tie.w && !through && s.lost, me && { color: theme.colors.accent }]} numberOfLines={1}>{me ? clubName : t?.name}</Text>
        {g != null ? <Text style={[s.goals, tie.w && !through && s.lost]}>{g}{p != null ? ` (${p})` : ""}</Text> : <Text style={s.lost}>{me ? "" : t?.rating}</Text>}
      </View>
    );
  };
  const mine = tie.a === CUP_ME || tie.b === CUP_ME;
  return (
    <View style={[s.tie, mine && { borderColor: theme.colors.accent }]} testID={mine ? "cup-tie-me" : "cup-tie"}>
      {line(tie.a, tie.ag, tie.ap)}
      {line(tie.b, tie.bg, tie.bp)}
    </View>
  );
}

/** The Ultimate Cup: a sixteen-club knockout with your own squad. */
export default function CupView({ navigation }) {
  const { ut, dispatch } = useUT();
  const day = todayKey(), run = ut.cup?.run, next = cupNext(run), entry = cupEntry(ut, day);
  const rating = teamStrength(ut).rating;
  const division = next ? run.division : ut.division;
  const enter = () => {
    const go = () => dispatch({ type: "CUP_START", day, seed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0 });
    if (!entry.cost) return go();
    if (ut.coins < entry.cost) return Alert.alert("Not enough coins", `Another entry today costs ${entry.cost.toLocaleString()} coins. There is a free one tomorrow.`);
    Alert.alert("Enter again?", `Today's free entry is used. Another costs ${entry.cost.toLocaleString()} coins.`, [{ text: "Not now", style: "cancel" }, { text: "Enter", onPress: go }]);
  };
  return (
    <View testID="ut-cup">
      <LinearGradient colors={["#5B1A1A", "#1A0F12"]} style={ms.hero}>
        <View style={ms.row}>
          <View style={{ flex: 1 }}>
            <Text asWritten style={ms.kicker}>KNOCKOUT</Text>
            <Text asWritten style={ms.heroTitle}>{CUP_NAME}</Text>
            <Text asWritten style={ms.heroDim}>Sixteen clubs, four rounds, one trophy. Lose and you're out; level after 90 minutes goes to penalties.</Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Ionicons asWritten name="trophy" size={26} color="#FFC94A" />
            <Text asWritten style={[ms.big, { color: "#FFC94A" }]} testID="cup-titles">{ut.cup?.titles || 0}</Text>
            <Text asWritten style={ms.kicker}>WON</Text>
          </View>
        </View>
      </LinearGradient>

      {run && (run.won || run.out) ? (
        <View style={[ms.card, { marginTop: 10 }]} testID="cup-over">
          <Text style={ms.title}>{run.won ? "You won the cup!" : `Out in the ${CUP_ROUNDS[run.round].name.toLowerCase()}`}</Text>
          <Text style={ms.dim}>{run.won ? "The trophy is in the cabinet. A new draw is ready whenever you are." : "Everything won on the way is yours to keep."}</Text>
        </View>
      ) : null}

      <View style={[ms.row, { marginTop: 10 }]}>
        {next ? (
          <TouchableOpacity testID="cup-play" style={ms.playBtn} onPress={() => navigation?.navigate("UTMatch", { event: "cup" })}>
            <Ionicons name="football" size={16} color="#FFFFFF" />
            <Text style={ms.playText} numberOfLines={1}>{next.name} · vs {next.team.name} ({next.team.rating})</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity testID="cup-enter" style={ms.playBtn} onPress={enter}>
            <Ionicons name="enter" size={16} color="#FFFFFF" />
            <Text style={ms.playText}>{entry.free ? "Enter the cup · free today" : `Enter again · ${entry.cost.toLocaleString()} coins`}</Text>
          </TouchableOpacity>
        )}
      </View>
      {next ? <Text style={ms.dim}>Your squad is rated {rating}. Change it in the Squad tab between rounds.</Text> : null}

      <Text style={ms.section}>Prizes · {divisionLabel(division)}</Text>
      <View style={ms.card}>
        {CUP_ROUNDS.map((r, i) => {
          const p = cupReward(i, division), done = run && (run.won || i < run.round);
          return (
            <View key={r.name} style={[ms.row, { paddingVertical: 5 }]} testID={`cup-round-${i}`}>
              <Ionicons name={done ? "checkmark-circle" : next?.round === i ? "ellipse" : "ellipse-outline"} size={15} color={done ? "#22C55E" : next?.round === i ? theme.colors.accent : theme.colors.textTertiary} />
              <Text style={[ms.text, { flex: 1 }]}>{r.name}</Text>
              {p.pack ? <View style={ms.packTag}><Ionicons name="albums" size={10} color={theme.colors.gold} /><Text style={ms.packTagText}>{PACK_BY_ID[p.pack].name}</Text></View> : null}
              <Text style={ms.gold}>+{fmtCoins(p.coins)}</Text>
            </View>
          );
        })}
      </View>

      {run ? (
        <>
          <Text style={ms.section}>The draw</Text>
          <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} testID="cup-bracket" contentContainerStyle={{ gap: 10 }}>
            {run.rounds.map((ties, i) => (
              <View key={i} style={s.col}>
                <Text style={s.colHead}>{CUP_ROUNDS[i].name}</Text>
                <View style={{ flex: 1, justifyContent: "space-around", gap: 8 }}>
                  {ties.map((t) => <Tie key={t.a + t.b} run={run} tie={t} clubName={ut.clubName} color={utColor(ut)} />)}
                </View>
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}

      {(ut.cup?.log || []).length > 0 && (
        <>
          <Text style={ms.section}>Finals won</Text>
          <View style={ms.card}>
            {ut.cup.log.slice(0, 6).map((l, i) => (
              <View key={i} style={[ms.row, { paddingVertical: 4 }]}>
                <Ionicons name="trophy" size={13} color={theme.colors.gold} />
                <Text style={[ms.text, { flex: 1 }]} numberOfLines={1}>{l.gf}–{l.ga} vs {l.opponent}</Text>
                <Text style={ms.dim}>{divisionLabel(l.division)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const s = trackStyles({
  col: { width: 178 },
  colHead: { fontSize: 11, fontWeight: "900", color: theme.colors.textSecondary, marginBottom: 6 },
  tie: { padding: 8, gap: 4, borderRadius: 10, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, fontSize: 11.5, fontWeight: "800", color: theme.colors.textPrimary },
  goals: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  lost: { fontSize: 11, color: theme.colors.textTertiary, fontWeight: "700" },
});
