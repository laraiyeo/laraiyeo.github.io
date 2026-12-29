/**
 * DrillScreen — a training session on the club's own ground: one exercise
 * (engine/arcadeDrills.js), as many goes as it has, and the grade the coaches
 * give for it.
 * params: { id, practice } (practice: no energy, no XP, as often as he likes)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, BackHandler, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { matchConditions } from "../../utils/matchConditions";
import ArcadeStage from "../../components/play/ArcadeStage";
import { matchSetting } from "../../components/play/matchLook";
import { Btn, PcHeader, pcStyles as P } from "../../components/play/bits";
import { EnergyPill } from "../../components/play/PcCards";
import { ATTR_LABEL, DRILL } from "../../playercareer/pcData";
import { myClub } from "../../playercareer/pcCore";
import { drillBlock, drillEnergy, GRADES } from "../../playercareer/pcLife";
import { trainingArcade } from "../../playercareer/pcMatch";
import { DRILL_PLAY, drillMark, drillScore } from "../../engine/arcadeDrills";
import { PC } from "../../playercareer/pcReducer";

const NOBODY = { home: 1.2, away: 1.2 }; // (the stands are empty: past 1, even the last to leave have gone)
const BIBS = { id: "bibs", name: "Bibs", teamColor: "#FFC94A", teamAwayColor: "#FFC94A", reputation: 60, players: [] };

export default function DrillScreen({ navigation, route }) {
  const { state, dispatch } = useGame(), { id, practice } = route.params || {}, d = DRILL[id], pc = state.pc, play = DRILL_PLAY[id] || DRILL_PLAY.finish, GOES = play.goes;
  const size = useScreenSize(), insets = React.useContext(SafeAreaInsetsContext) || { top: 0, bottom: 0 };
  const club = myClub(state);
  const setting = useMemo(() => (club ? matchSetting(state, { id: `drill|${id}`, homeTeam: club.id, awayTeam: "bibs", isFriendly: true, week: state.currentWeek }, club, BIBS) : null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const morning = useMemo(() => ({ ...(matchConditions(state, { id: `drill|${id}`, homeTeam: club?.id, awayTeam: "bibs", isFriendly: true, week: state.currentWeek }, club) || { weather: "clear", sunset: 1140 }), kickoff: 645 }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [marks, setMarks] = useState([]); // 0..1 a go
  const [stage, setStage] = useState("pre"); // pre | go | done
  const arcade = useRef(null), seed = useRef((Date.now() % 1e9) | 0), alive = useRef(true), sent = useRef(false);
  useEffect(() => () => void (alive.current = false), []);
  const block = practice ? null : drillBlock(state);

  const run = useCallback(async () => {
    setMarks([]);
    setStage("go");
    let got = [];
    for (let i = 0; i < GOES && alive.current; i++) {
      let mark = 0;
      try {
        const t = trainingArcade(state, id, seed.current++, i);
        mark = drillScore(await arcade.current.begin(t.A, { roster: t.roster, home: t.home, away: t.away, formations: t.formations, onResult: (done) => noteFor(done, i, GOES) }));
      } catch (e) {
        console.warn("drill:", e?.message || e); // (that go is lost; the session isn't)
      }
      if (!alive.current) return;
      got = [...got, mark];
      setMarks(got);
    }
    setStage("done");
  }, [state, id, GOES]);

  const score = drillMark(id, marks), points = marks.reduce((a, b) => a + b, 0);
  const finish = () => {
    if (!practice && !sent.current) {
      sent.current = true;
      dispatch({ type: PC.DRILL, payload: { id, score } });
    }
    navigation.goBack();
  };
  // Leaving halfway: the goes he had count, the rest are misses
  const leave = useCallback(() => {
    if (stage === "pre" || (stage === "go" && practice)) return navigation.goBack();
    if (stage === "done") return finish();
    Alert.alert("Leave the session?", "The goes you haven't had count as misses.", [{ text: "Stay", style: "cancel" }, { text: "Leave", onPress: finish }]);
    return undefined;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  if (!pc || !d || !setting) return <View style={P.screen} />;
  const dots = <View style={s.dots}>{Array.from({ length: GOES }, (_, i) => <View key={i} style={[s.dot, marks[i] != null && { backgroundColor: markColor(marks[i]) }]} />)}</View>;
  const grade = GRADES.find(([, n]) => score >= n)[0];
  return (
    <View style={P.screen} testID="pc-drill">
      {stage === "go" ? null : <PcHeader title={d.name} sub={practice ? "Free practice: no XP, no energy" : "Training session"} navigation={{ ...navigation, goBack: leave }} back right={<EnergyPill state={state} />} />}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[P.body, { flexGrow: 1, justifyContent: "center" }]}>
        {stage === "pre" ? (
          <View style={[P.card, s.box]}>
            <View style={s.icon}><Ionicons name={d.icon} size={34} color={theme.colors.accent} /></View>
            <Text style={s.big}>{GOES > 1 ? `${GOES} goes` : `${play.of} to get`}</Text>
            <Text style={[P.p, { textAlign: "center" }]}>{play.how}</Text>
            <Text style={[P.dim, { textAlign: "center" }]}>Works on {d.attrs.map((a) => ATTR_LABEL[a].toLowerCase()).join(" and ")}{practice ? "" : ` · costs ${drillEnergy(d)} energy`}</Text>
            {block ? <Text style={[P.p, { color: theme.colors.warning }]}>{block}</Text> : null}
            <Btn testID="drill-start" label="Start" icon="play" kind="gold" disabled={!!block} style={{ alignSelf: "stretch" }} onPress={run} />
          </View>
        ) : null}
        {stage === "done" ? (
          <View style={[P.card, s.box]} testID="drill-done">
            {dots}
            <Text style={s.grade}>{grade}</Text>
            <Text style={P.h}>{GOES > 1 ? `${Math.round(points * 10) / 10} of ${GOES} points` : `${Math.round(points * play.of)} of ${play.of}`}</Text>
            {practice ? (
              <View style={{ flexDirection: "row", gap: 8, alignSelf: "stretch" }}>
                <Btn testID="drill-again" kind="quiet" label="Again" icon="refresh" style={{ flex: 1 }} onPress={run} />
                <Btn testID="drill-finish" label="Done" style={{ flex: 1 }} onPress={finish} />
              </View>
            ) : <Btn testID="drill-finish" label="Hear the coaches" icon="chatbubble" style={{ alignSelf: "stretch" }} onPress={finish} />}
          </View>
        ) : null}
      </ScrollView>
      <ArcadeStage
        ref={arcade} width={size.windowWidth - size.side.left - size.side.right} height={size.height} landscape={size.landscape} edge={size.edge} topPad={Math.max(insets.top, 6) + 36}
        look={setting.look} clubName={club.name} kits={setting.kits} conditions={morning} gone={NOBODY} minute={0} visible={stage === "go"}
      />
      {stage === "go" ? (
        <View pointerEvents="box-none" style={[s.strip, { top: Math.max(insets.top, 6) }]}>
          <Text style={s.stripText} asWritten>{d.name}</Text>
          {dots}
          <TouchableOpacity testID="drill-leave" onPress={leave} hitSlop={10}><Ionicons name="close" size={18} color="#FFFFFF" asWritten /></TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const markColor = (k) => (k >= 0.75 ? "#22C55E" : k >= 0.3 ? "#FFC94A" : "#F0526B");
/** What the coach shouts. */
function noteFor(A, i, goes) {
  const k = drillScore(A), text = goes > 1 ? `Go ${i + 1} of ${goes}` : A.tally ? `${A.tally.good} of ${A.tally.of}` : "";
  if (k >= 0.95) return { title: ["Like that!", "Good!", "Again!"][i % 3], text, tone: "goal" };
  if (k >= 0.3) return { title: k > 0.6 ? "Nearly all of it" : "Half of it", text, tone: "near" };
  return { title: "Not this time", text, tone: "bad" };
}

const s = trackStyles({
  box: { alignItems: "center", gap: 10, padding: 18, alignSelf: "center", width: "100%", maxWidth: 420 },
  icon: { width: 70, height: 70, borderRadius: 35, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft },
  big: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary },
  grade: { fontSize: 64, lineHeight: 72, fontWeight: "900", color: theme.colors.gold },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "rgba(140,150,165,0.55)" },
  strip: { position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(10,12,16,0.72)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.18)" },
  stripText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
});
