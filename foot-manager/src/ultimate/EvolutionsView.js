import React, { useMemo, useState } from "react";
import { View, Text, TouchableOpacity, Alert, FlatList } from "react-native";
import { theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useUT } from "./UTContext";
import UTCard from "./UTCard";
import { cardRating } from "./utCore";
import { EVOLUTIONS, EVO_BY_ID, EVO_SLOTS, EVO_TASK, evoDone, evoProblem, evolveCard } from "./utModes";
import { ms } from "./modeStyles";

const STAT = { pac: "pace", sho: "shooting", pas: "passing", dri: "dribbling", def: "defending", phy: "physical", gk: "all goalkeeping" };
const gains = (e) => `+${e.ovr} overall · ${Object.entries(e.stats).filter(([k]) => k !== "gk" || e.pos?.includes("GK") || !e.pos).map(([k, v]) => `+${v} ${STAT[k]}`).join(", ")}`;

/** Evolutions: a player earns his own upgrade by playing. */
export default function EvolutionsView() {
  const { ut, dispatch } = useUT();
  const [open, setOpen] = useState(null);
  const active = (ut.evo?.active || []).filter((a) => ut.cards[a.uid]);
  const cards = useMemo(() => Object.values(ut.cards).filter(Boolean).sort((a, b) => cardRating(b) - cardRating(a)), [ut.cards]);
  const start = (evo, card) => {
    if (ut.bux < evo.cost) return Alert.alert("Not enough bux", `${evo.name} costs ${evo.cost.toLocaleString()} bux.`);
    Alert.alert(`Evolve ${card.name}?`, `${evo.name} costs ${evo.cost.toLocaleString()} bux. He has to play in your team to finish it.`, [
      { text: "Not now", style: "cancel" },
      { text: "Start", onPress: () => { dispatch({ type: "EVO_START", id: evo.id, uid: card.uid }); setOpen(null); } },
    ]);
  };
  return (
    <View testID="ut-evos">
      <LinearGradient colors={["#4A2A7B", "#171022"]} style={ms.hero}>
        <Text asWritten style={ms.kicker}>MAKE A FAVOURITE BETTER</Text>
        <Text asWritten style={ms.heroTitle}>Evolutions</Text>
        <Text asWritten style={ms.heroDim}>Put a player on one, use him in Rivals or the Cup, and claim a permanent upgrade. {EVO_SLOTS} at a time.</Text>
      </LinearGradient>

      {active.length ? <Text style={ms.section}>In progress</Text> : null}
      {active.map((a) => {
        const evo = EVO_BY_ID[a.id], card = ut.cards[a.uid], done = evoDone(a);
        return (
          <View key={a.uid} style={[ms.card, ms.row, { marginBottom: 8, gap: 12 }]} testID={`evo-active-${a.id}`}>
            <UTCard card={done ? evolveCard(card, evo) : card} size="sm" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={ms.title}>{evo.name}</Text>
              {evo.tasks.map(([k, n]) => (
                <View key={k} style={{ marginTop: 5 }}>
                  <Text style={ms.dim}>{EVO_TASK[k]} · {Math.min(n, a.progress?.[k] || 0)}/{n}</Text>
                  <View style={ms.track}><View style={[ms.fill, { width: `${Math.min(100, ((a.progress?.[k] || 0) / n) * 100)}%` }]} /></View>
                </View>
              ))}
              <View style={[ms.row, { marginTop: 8 }]}>
                {done ? (
                  <TouchableOpacity testID="evo-claim" style={[ms.playBtn, { paddingVertical: 9 }]} onPress={() => dispatch({ type: "EVO_CLAIM", uid: a.uid })}>
                    <Text style={ms.playText}>Claim · {cardRating(card)} → {cardRating(evolveCard(card, evo))}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    testID="evo-cancel"
                    onPress={() => Alert.alert("Drop this evolution?", "The bux and the progress are lost.", [{ text: "Keep it", style: "cancel" }, { text: "Drop it", style: "destructive", onPress: () => dispatch({ type: "EVO_CANCEL", uid: a.uid }) }])}
                  >
                    <Text style={[ms.dim, { color: theme.colors.rose, marginTop: 0 }]}>Drop</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        );
      })}

      <Text style={ms.section}>Choose an evolution</Text>
      {EVOLUTIONS.map((e) => {
        const on = open === e.id, fit = on ? cards.filter((c) => !evoProblem(ut, e, c)) : [];
        return (
          <View key={e.id} style={[ms.card, { marginBottom: 8 }, on && { borderWidth: 1, borderColor: theme.colors.accent }]}>
            <TouchableOpacity testID={`evo-${e.id}`} style={[ms.row, { gap: 12 }]} onPress={() => setOpen(on ? null : e.id)}>
              <Ionicons name={e.icon} size={20} color={theme.colors.accent} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={ms.title}>{e.name}</Text>
                <Text style={ms.dim}>{e.desc}</Text>
                <Text style={ms.dim}>{e.tasks.map(([k, n]) => `${EVO_TASK[k]} ${n}`).join(" · ")}</Text>
                <Text style={[ms.dim, { color: theme.colors.gold }]}>{gains(e)}</Text>
              </View>
              <Text style={ms.bux}>{e.cost ? `${e.cost.toLocaleString()} bux` : "Free"}</Text>
              <Ionicons name={on ? "chevron-up" : "chevron-down"} size={16} color={theme.colors.textTertiary} />
            </TouchableOpacity>
            {on ? (
              active.length >= EVO_SLOTS ? (
                <Text style={ms.dim} testID="evo-full">Both places are taken. Finish or drop one first.</Text>
              ) : fit.length ? (
                <FlatList
                  horizontal
                  showsVerticalScrollIndicator={false}
                  data={fit}
                  keyExtractor={(c) => c.uid}
                  initialNumToRender={8}
                  windowSize={3}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, paddingTop: 10 }}
                  renderItem={({ item: c }) => (
                    <TouchableOpacity testID="evo-card" onPress={() => start(e, c)}>
                      <UTCard card={c} size="sm" />
                    </TouchableOpacity>
                  )}
                />
              ) : (
                <Text style={ms.dim} testID="evo-none">Nobody in your club fits this one yet.</Text>
              )
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
