import React, { useMemo, useState } from "react";
import { View, Text, TouchableOpacity, Alert } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useUT } from "./UTContext";
import UTCard from "./UTCard";
import { todayKey, PACK_BY_ID, chemistry, squadRating, cardRating } from "./utCore";
import { getFormationSlots } from "../utils/formations";
import { DRAFT_REWARDS, draftEntry, draftFormations, draftNext, draftOptions, draftOrder, draftRounds, draftXi } from "./utModes";
import { DRAFT_BUDGET, DRAFT_PLACES, draftMoney, draftShapes, fmtPrice } from "./utDraft";
import DraftBuilder, { DraftPitch, plain } from "./DraftBuilder";
import { ms, fmtCoins } from "./modeStyles";

const ROLE_NAME = { GK: "a goalkeeper", CB: "a centre-back", LB: "a left-back", RB: "a right-back", LWB: "a left wing-back", RWB: "a right wing-back", CDM: "a holding midfielder", CM: "a central midfielder", CAM: "an attacking midfielder", LM: "a left midfielder", RM: "a right midfielder", LW: "a left winger", RW: "a right winger", ST: "a striker", CF: "a forward" };

/**
 * Draft: buy a team on a budget (DraftBuilder), then play until you lose. A run
 * from before the budget is seen through as it began: five cards a position.
 */
export default function DraftView({ navigation }) {
  const { ut, dispatch, pool, showCard } = useUT();
  const [width, setWidth] = useState(0);
  const day = todayKey(), run = ut.draft?.run, entry = draftEntry(ut, day), live = run && !run.over;
  const step = run?.step || 0;
  const budget = !!run?.budget, rounds = draftRounds(run), money = live && budget && run.formation ? draftMoney(run) : null;
  const [building, setBuilding] = useState(false);
  const options = useMemo(() => (live && run.formation && !budget ? draftOptions(pool, run) : []), [pool, live, budget, run?.seed, run?.formation, step]);
  const xi = draftXi(run), chem = chemistry(xi), current = live && run.formation && !budget && step < 11 ? draftOrder(run.formation, run.seed)[step] : -1;
  const next = draftNext(run);
  // (half a team: the average of who's in it so far)
  const picked = xi.map((e) => e.card).filter(Boolean);
  const rating = picked.length === 11 ? squadRating(picked) : picked.length ? Math.round(picked.reduce((t, c) => t + cardRating(c), 0) / picked.length) : 0;
  const start = () => {
    const go = () => dispatch({ type: "DRAFT_START", day, seed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0 });
    if (!entry.cost) return go();
    if (ut.coins < entry.cost) return Alert.alert("Not enough coins", `Another draft today costs ${entry.cost.toLocaleString()} coins. There is a free one tomorrow.`);
    Alert.alert("Draft again?", `Today's free draft is used. Another costs ${entry.cost.toLocaleString()} coins.`, [{ text: "Not now", style: "cancel" }, { text: "Draft", onPress: go }]);
  };
  const cashOut = () =>
    Alert.alert("End this draft?", `You take what ${run.wins} ${run.wins === 1 ? "win is" : "wins are"} worth: ${DRAFT_REWARDS[run.wins].coins.toLocaleString()} coins${DRAFT_REWARDS[run.wins].pack ? ` + ${PACK_BY_ID[DRAFT_REWARDS[run.wins].pack].name}` : ""}.`, [
      { text: "Keep playing", style: "cancel" },
      { text: "End it", style: "destructive", onPress: () => dispatch({ type: "DRAFT_END" }) },
    ]);
  return (
    <View testID="ut-draft" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <LinearGradient colors={["#0E3B5C", "#0D1420"]} style={ms.hero}>
        <View style={ms.row}>
          <View style={{ flex: 1 }}>
            <Text asWritten style={ms.kicker}>BUILD A TEAM, PLAY IT</Text>
            <Text asWritten style={ms.heroTitle}>Draft</Text>
            <Text asWritten style={ms.heroDim}>{fmtPrice(DRAFT_BUDGET).replace(".0", "")} for eleven players and a bench. Then up to {rounds.length} matches, harder each time, until you lose.</Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Text asWritten style={[ms.big, { color: "#FFC94A" }]} testID="draft-best">{ut.draft?.best || 0}</Text>
            <Text asWritten style={ms.kicker}>BEST RUN</Text>
          </View>
        </View>
      </LinearGradient>

      {run?.over ? (
        <View style={[ms.card, { marginTop: 10 }]} testID="draft-over">
          <Text style={ms.title}>{run.wins >= rounds.length ? "Unbeaten: draft champions!" : `Draft over after ${run.wins} ${run.wins === 1 ? "win" : "wins"}`}</Text>
          <Text style={ms.dim}>
            Paid: {DRAFT_REWARDS[run.wins].coins.toLocaleString()} coins{DRAFT_REWARDS[run.wins].pack ? ` + ${PACK_BY_ID[DRAFT_REWARDS[run.wins].pack].name}` : ""}.
          </Text>
        </View>
      ) : null}

      {!live ? (
        <View style={[ms.row, { marginTop: 10 }]}>
          <TouchableOpacity testID="draft-start" style={[ms.playBtn, !pool && ms.off]} disabled={!pool} onPress={start}>
            <Ionicons name="shuffle" size={16} color="#FFFFFF" />
            <Text style={ms.playText}>{entry.free ? "Start a draft · free today" : `Draft again · ${entry.cost.toLocaleString()} coins`}</Text>
          </TouchableOpacity>
        </View>
      ) : !run.formation ? (
        <>
          <Text style={ms.section}>Pick a formation</Text>
          <View style={[ms.row, { flexWrap: "wrap" }]}>
            {(budget ? draftShapes : draftFormations)(run.seed).map((f) => (
              <TouchableOpacity key={f} testID={`draft-formation-${f}`} style={s.formation} onPress={() => (dispatch({ type: "DRAFT_FORMATION", formation: f }), budget && setBuilding(true))}>
                <View style={s.mini}>
                  {getFormationSlots(f).map((x, i) => <View key={i} style={[s.miniDot, { left: (x.x / 100) * 62, top: ((100 - x.y) / 100) * 66 }]} />)}
                </View>
                <Text style={ms.title}>{f}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : (
        <>
          {step < 11 && budget ? (
            <>
              <View style={[ms.row, { marginTop: 10 }]}>
                <TouchableOpacity testID="draft-build" style={[ms.playBtn, !pool && ms.off]} disabled={!pool} onPress={() => setBuilding(true)}>
                  <Ionicons name="cart" size={16} color="#FFFFFF" />
                  <Text style={ms.playText}>{money.open === DRAFT_PLACES ? "Buy your team" : money.open ? "Carry on buying" : "Look it over and settle it"}</Text>
                </TouchableOpacity>
              </View>
              <Text style={[ms.dim, { textAlign: "center" }]} testID="draft-money">
                {fmtPrice(money.left)} left{money.open ? `, ${money.open} of ${DRAFT_PLACES} still to buy (${fmtPrice(money.average)} each)` : ". Everyone is bought."}
              </Text>
            </>
          ) : step < 11 ? (
            <>
              <Text style={ms.section}>Pick {step + 1} of 11 · {ROLE_NAME[plain(xi[current]?.role)] || plain(xi[current]?.role)}</Text>
              <View style={[ms.row, { justifyContent: "center", flexWrap: "wrap" }]}>
                {options.map((c, i) => (
                  <TouchableOpacity key={c.uid} testID={`draft-option-${i}`} accessibilityRole="button" accessibilityLabel={`Pick ${c.name}, ${c.ovr}`} onPress={() => dispatch({ type: "DRAFT_PICK", card: c })}>
                    <UTCard card={showCard ? showCard(c) : c} size="md" width={Math.max(60, Math.min(98, ((width || 340) - 34) / 5))} />
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={ms.dim}>Clubs, leagues and countries in common add chemistry, and chemistry makes the team play better.</Text>
            </>
          ) : (
            <>
              <View style={[ms.row, { marginTop: 10 }]}>
                {next ? (
                  <TouchableOpacity testID="draft-play" style={ms.playBtn} onPress={() => navigation?.navigate("UTMatch", { event: "draft" })}>
                    <Ionicons name="football" size={16} color="#FFFFFF" />
                    <Text style={ms.playText} numberOfLines={1}>{next.name} · vs {next.team.name} ({next.team.rating})</Text>
                  </TouchableOpacity>
                ) : null}
                {run.wins > 0 ? (
                  <TouchableOpacity testID="draft-end" style={ms.endBtn} onPress={cashOut}>
                    <Text style={ms.endText}>End</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </>
          )}
          <View style={[ms.row, { marginVertical: 10, justifyContent: "space-around" }]}>
            <Text style={ms.text}>Rating {rating || "–"}</Text>
            <Text style={ms.text} testID="draft-chem">Chemistry {chem.total}/33</Text>
            <Text style={ms.text}>{run.formation}</Text>
          </View>
          {width ? <DraftPitch xi={showCard ? xi.map((e) => (e.card ? { ...e, card: showCard(e.card) } : e)) : xi} chem={chem} current={current} width={Math.min(width, 460)} onSlot={budget && step < 11 && pool ? () => setBuilding(true) : undefined} /> : null}
        </>
      )}

      <Text style={ms.section}>What a run is worth</Text>
      <View style={ms.card}>
        {DRAFT_REWARDS.map((r, i) => (
          <View key={i} style={[ms.row, { paddingVertical: 5 }, run && i === run.wins && { opacity: 1 }]} testID={`draft-reward-${i}`}>
            <Text style={[ms.text, { flex: 1 }, run && i === run.wins && { color: theme.colors.accent }]}>{i === 1 ? "1 win" : `${i} wins`}{i ? ` · the last against ~${rounds[i - 1]}` : ""}</Text>
            {r.pack ? <View style={ms.packTag}><Ionicons name="albums" size={10} color={theme.colors.gold} /><Text style={ms.packTagText}>{PACK_BY_ID[r.pack].name}</Text></View> : null}
            <Text style={ms.gold}>+{fmtCoins(r.coins)}</Text>
          </View>
        ))}
        <Text style={ms.dim}>Drafted players leave when the run ends. A run in progress waits for you, whatever the day.</Text>
      </View>
      {budget && live && run.formation && step < 11 ? <DraftBuilder visible={building} run={run} pool={pool} dispatch={dispatch} showCard={showCard} onClose={() => setBuilding(false)} /> : null}
    </View>
  );
}

const s = trackStyles({
  formation: { alignItems: "center", gap: 6, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, flexGrow: 1, minWidth: 96 },
  mini: { width: 68, height: 74, borderRadius: 6, backgroundColor: "#1B6B3A" },
  miniDot: { position: "absolute", width: 6, height: 6, borderRadius: 3, backgroundColor: "#FFFFFF" },
});
