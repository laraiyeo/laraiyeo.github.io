import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useUT } from "./UTContext";
import { todayKey, PACK_BY_ID, xiFromSquad, makeOpponent } from "./utCore";
import { changeKit, utColor } from "./utIdentity";
import { lastName } from "../utils/playerName";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import { useScreenSize } from "../utils/useScreenSize";
import ModalSides from "../components/ModalSides";
import ArcadeStage from "../components/play/ArcadeStage";
import ShootoutHud, { teamCode } from "../components/match/ShootoutHud";
import { PENS_ATTEMPTS, pensReward, pensStatus, shootoutWinner } from "./utModes";
import { createPens, pensArcade, pensOutcome, takerOf } from "./utPens";
import { ms, WIN, LOSS } from "./modeStyles";

const GROUND = { seatColor: "#3A2A66", standHeight: 6, tiers: 2, roof: true, floodlights: 4, pitchQuality: 3, arena: true }; // (the club’s arena, as in its matches: UTMatchScreen)

/**
 * The shootout, on the whole screen: your kick, then theirs, each one played
 * as in the player career (pull back to aim, tap the ball; pull to dive).
 */
function Shootout({ game, st, onDone, onClose, onAgain, result }) {
  const size = useScreenSize(), insets = React.useContext(SafeAreaInsetsContext) || { top: 0, bottom: 0 };
  const arcade = useRef(null), alive = useRef(true), over = useRef(false);
  const [kicks, setKicks] = useState([]);
  const [current, setCurrent] = useState(null);
  const [done, setDone] = useState(null);

  useEffect(() => {
    alive.current = true;
    (async () => {
      const mine = [], theirs = [], all = [];
      let w = null;
      while (!w && alive.current && arcade.current) {
        const me = mine.length === theirs.length, list = me ? mine : theirs, side = me ? "home" : "away", n = all.length;
        setCurrent({ n, side, name: lastName(takerOf(game.pens, me, list.length)?.name) });
        const A = await arcade.current.begin(pensArcade(game.pens, me, list.length), {
          roster: game.pens.roster, home: game.pens.home, away: game.pens.away, formations: { home: "4-4-2", away: "4-4-2" },
          onResult: (a) => {
            const o = pensOutcome(a, me);
            all.push({ n, side, scored: o.scored, saved: o.saved, sd: list.length >= 5 });
            if (alive.current) setKicks([...all]);
            return o.note;
          },
        });
        if (!alive.current) return;
        list.push(!!A && pensOutcome(A, me).scored);
        w = shootoutWinner(mine, theirs);
      }
      if (!w || !alive.current) return;
      over.current = true;
      setCurrent(null);
      setDone(w === "me" ? "home" : "away");
      onDone(w === "me", mine.filter(Boolean).length, theirs.filter(Boolean).length);
    })();
    return () => void (alive.current = false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = useCallback(() => {
    if (over.current) return onClose();
    Alert.alert("Leave the shootout?", "It counts as lost.", [{ text: "Stay", style: "cancel" }, { text: "Leave", style: "destructive", onPress: () => { onDone(false, 0, 0, true); onClose(); } }]);
    return undefined;
  }, [onClose, onDone]);

  const top = Math.max(insets.top, 6), w = size.width - size.edge.left - size.edge.right, wide = Math.min(w - 16, 430); // (inside ModalSides)
  return (
    <Modal visible animationType="fade" onRequestClose={leave} statusBarTranslucent navigationBarTranslucent supportedOrientations={MODAL_ORIENTATIONS}><ModalSides solid>
      <View style={s.full} testID="pens-game">
        <ArcadeStage
          ref={arcade} width={w} height={size.height} landscape={size.landscape} topPad={top + 54} energy={false}
          look={GROUND} clubName={game.clubName} kits={{ home: game.color, away: game.oppColor }} minute={91} visible={!done}
        />
        <View pointerEvents="box-none" style={[s.hud, { top, width: wide, marginLeft: -wide / 2 }]}>
          <ShootoutHud so={{ kicks }} pens={{ shown: kicks.length, current: current || {}, done }} homeName={teamCode({ name: game.clubName })} awayName={teamCode({ name: game.oppName })} homeColor={game.color} awayColor={game.oppColor} fullName={{ home: game.clubName, away: game.oppName }} style={{ flex: 1 }} />
          <TouchableOpacity testID="pens-leave" onPress={leave} hitSlop={10} style={s.close}><Ionicons name="close" size={18} color="#FFFFFF" asWritten /></TouchableOpacity>
        </View>
        {result ? (
          <View style={s.end}>
            <View style={[ms.card, s.endCard]} testID="pens-result">
              <Text style={[ms.title, { textAlign: "center", fontSize: 20, color: result.win ? WIN : LOSS }]}>{result.win ? `You win ${result.gf}–${result.ga}!` : `Beaten ${result.gf}–${result.ga}`}</Text>
              <Text style={[ms.dim, { textAlign: "center" }]}>
                {result.win ? `+${result.reward.coins.toLocaleString()} coins${result.reward.pack ? ` + ${PACK_BY_ID[result.reward.pack].name}` : ""}` : "The run of wins starts again."}
              </Text>
              <View style={[ms.row, { marginTop: 8 }]}>
                <TouchableOpacity testID="pens-close" style={ms.endBtn} onPress={onClose}>
                  <Text style={ms.endText}>Close</Text>
                </TouchableOpacity>
                {st.left ? (
                  <TouchableOpacity testID="pens-again" style={ms.playBtn} onPress={onAgain}>
                    <Text style={ms.playText}>Another one · {st.left} left</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </ModalSides></Modal>
  );
}

/** Penalty shootouts, three a day: every kick and every save is yours. */
export default function PenaltiesView() {
  const { ut, dispatch, pool, showCard } = useUT();
  const [game, setGame] = useState(null);
  const [result, setResult] = useState(null);
  const day = todayKey(), st = pensStatus(ut, day);
  const squad = useMemo(() => xiFromSquad(ut).map((e) => e.card).filter(Boolean), [ut]);
  const reward = pensReward(st.streak + 1, ut.division);

  const start = () => {
    if (!pool || !st.left) return;
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, opp = makeOpponent(pool, ut.division, seed);
    dispatch({ type: "PENS_START", day });
    setResult(null);
    setGame({ seed, pens: createPens({ mine: squad, theirs: opp.cards.map(showCard), seed }), color: utColor(ut), oppColor: changeKit(utColor(ut), opp.color), oppName: opp.name, clubName: ut.clubName, reward });
  };
  const done = (win, gf, ga, left = false) => {
    dispatch({ type: "PENS_RESULT", win, gf, ga });
    if (!left) setResult({ win, gf, ga, reward: win ? game.reward : null });
  };

  return (
    <View testID="ut-pens">
      <LinearGradient colors={["#14532D", "#0D1A12"]} style={ms.hero}>
        <View style={ms.row}>
          <View style={{ flex: 1 }}>
            <Text asWritten style={ms.kicker}>YOU TAKE THEM, YOU SAVE THEM</Text>
            <Text asWritten style={ms.heroTitle}>Penalty Shootout</Text>
            <Text asWritten style={ms.heroDim}>
              {st.left} of {PENS_ATTEMPTS} left today · {st.won} won of {st.played} · best run {st.best}
            </Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Text asWritten style={[ms.big, { color: "#FFC94A" }]} testID="pens-streak">{game && !result ? ut.pens?.streak || 0 : st.streak}</Text>
            <Text asWritten style={ms.kicker}>IN A ROW</Text>
          </View>
        </View>
      </LinearGradient>

      {game ? <Shootout key={game.seed} game={game} st={st} result={result} onDone={done} onClose={() => setGame(null)} onAgain={start} /> : null}
      <View style={[ms.row, { marginTop: 10 }]}>
        <TouchableOpacity testID="pens-start" style={[ms.playBtn, (!st.left || !pool) && ms.off]} disabled={!st.left || !pool} onPress={start}>
          <Ionicons name="football" size={16} color="#FFFFFF" />
          <Text style={ms.playText}>{st.left ? `Step up · win ${reward.coins.toLocaleString()} coins${reward.pack ? ` + ${PACK_BY_ID[reward.pack].name}` : ""}` : "Come back tomorrow"}</Text>
        </TouchableOpacity>
      </View>
      <Text style={ms.section}>How it works</Text>
      <View style={ms.card}>
        <Text style={ms.text}>Your best finishers take them in turn, your goalkeeper is in goal.</Text>
        <Text style={ms.dim}>
          Taking: pull back from where you want it, inside the ring: the further, the harder. Let go, then tap the ball where he should strike it (to the side bends it, low lifts it, high keeps it on the grass). Tap the screen to change between Shot and Chip. Better finishers miss by less. In goal: watch the run-up, pull the other way from where you’ll dive and let go as it’s struck.
          {"\n"}Every win in a row pays more, and every fifth one adds a Gold Pack. A shootout you leave counts as lost.
        </Text>
      </View>
    </View>
  );
}

const s = trackStyles({
  full: { flex: 1, backgroundColor: "#0B0F14" },
  hud: { position: "absolute", left: "50%", flexDirection: "row", alignItems: "center", gap: 8 },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(10,12,16,0.72)" },
  end: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", padding: 20 },
  endCard: { width: "100%", maxWidth: 400, padding: 18 },
});
