import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TouchableOpacity, Animated, Easing, Pressable } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Line, Path, Rect, G } from "react-native-svg";
import { useUT } from "./UTContext";
import { todayKey, PACK_BY_ID, cardRating, xiFromSquad, makeOpponent, rng } from "./utCore";
import { changeKit, utColor } from "./utIdentity";
import { lastName } from "../utils/playerName";
import { PENS_ATTEMPTS, pensReward, pensStatus, savePenalty, shootoutWinner, sweetSpot, takePenalty, theirPenalty } from "./utModes";
import { ms, WIN, LOSS } from "./modeStyles";

const BAR_MS = 1150; // the power bar, bottom to top
/** Where the power bar is `ms` after it started: up and down again. */
export const barAt = (t) => {
  const k = (t / BAR_MS) % 2;
  return k < 1 ? k : 2 - k;
};
const SAY = { goal: "GOAL!", saved: "SAVED!", over: "OVER THE BAR", wide: "WIDE", post: "OFF THE POST" };

/** A keeper, arms up, about 100 × 130; turned and moved by whoever draws it. */
function Keeper({ size, shirt }) {
  return (
    <Svg width={size} height={size * 1.3} viewBox="0 0 100 130">
      <Path d="M36 74 L30 124 L42 124 L50 86 L58 124 L70 124 L64 74 Z" fill="#1E2533" />
      <Path d="M30 36 Q50 28 70 36 L66 78 L34 78 Z" fill={shirt} />
      <Path d="M32 40 L10 14 L18 8 L42 34 Z" fill={shirt} />
      <Path d="M68 40 L90 14 L82 8 L58 34 Z" fill={shirt} />
      <Circle cx="13" cy="10" r="8" fill="#F4F4F4" />
      <Circle cx="87" cy="10" r="8" fill="#F4F4F4" />
      <Circle cx="50" cy="20" r="12" fill="#C68B62" />
      <Path d="M38 18 Q50 2 62 18 Q50 12 38 18 Z" fill="#2B1B12" />
    </Svg>
  );
}

function Kicker({ size, shirt, lean }) {
  return (
    <Svg width={size} height={size * 1.5} viewBox="0 0 100 150" style={{ transform: [{ rotate: `${lean * 9}deg` }] }}>
      <Path d="M36 80 L26 146 L40 146 L52 94 L62 146 L76 146 L64 80 Z" fill="#1E2533" />
      <Path d="M28 38 Q50 28 72 38 L66 86 L34 86 Z" fill={shirt} />
      <Path d="M29 42 L10 74 L19 79 L38 52 Z" fill={shirt} />
      <Path d="M71 42 L90 74 L81 79 L62 52 Z" fill={shirt} />
      <Circle cx="50" cy="20" r="13" fill="#8A5A3C" />
      <Path d="M37 22 Q36 4 50 5 Q64 4 63 22 Q50 10 37 22 Z" fill="#17110D" />
    </Svg>
  );
}

/** ✓ and ✕ for each side. */
function Marks({ list, color }) {
  return (
    <View style={{ flexDirection: "row", gap: 4, flexWrap: "wrap" }}>
      {Array.from({ length: Math.max(5, list.length) }, (_, i) => (
        <View key={i} style={[s.mark, { borderColor: color }, list[i] === true && { backgroundColor: WIN, borderColor: WIN }, list[i] === false && { backgroundColor: LOSS, borderColor: LOSS }]}>
          <Text style={s.markText}>{list[i] === true ? "✓" : list[i] === false ? "✕" : ""}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The shootout itself: tap where to put it, stop the bar in the green, then
 * watch their run-up and dive.
 */
function Shootout({ game, onDone, width }) {
  const { takers, keeper, theirs, theirKeeper, color, oppColor, oppName, clubName } = game;
  const r = useRef(null);
  if (!r.current) r.current = rng(game.seed);
  const [mine, setMine] = useState([]);
  const [opp, setOpp] = useState([]);
  const [phase, setPhase] = useState("aim"); // aim | flight | dive | over
  const [aim, setAim] = useState({ x: 0.7, y: 0.55 });
  const [say, setSay] = useState(null);
  const [kick, setKick] = useState(null);
  const [mineTurn, setMineTurn] = useState(true);
  const bar = useRef(new Animated.Value(0)).current;
  const ball = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const size = useRef(new Animated.Value(1)).current;
  const dive = useRef(new Animated.Value(0)).current;
  const run = useRef(new Animated.Value(0)).current;
  const t0 = useRef(Date.now());
  const timers = useRef([]);
  const later = (fn, wait) => timers.current.push(setTimeout(fn, wait));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const W = Math.min(width, 520), H = Math.round(W * 0.78);
  const gw = W * 0.78, gh = gw * 0.36, gx = (W - gw) / 2, gy = H * 0.16, spot = { x: W / 2, y: H * 0.86 };
  const at = (x, y) => ({ x: W / 2 + (x * gw) / 2, y: gy + gh - y * gh });
  // (the name stays with the kick until the next one)
  const n = (list) => list.length - (say ? 1 : 0);
  const taker = takers[(mineTurn ? n(mine) : mine.length) % takers.length], shooter = theirs[(mineTurn ? opp.length : n(opp)) % theirs.length];
  const [lo, hi] = sweetSpot(taker?.sho);

  // The power bar runs while you aim
  useEffect(() => {
    if (phase !== "aim") return undefined;
    t0.current = Date.now();
    const id = setInterval(() => bar.setValue(barAt(Date.now() - t0.current)), 33);
    return () => clearInterval(id);
  }, [phase, bar]);

  const fly = (x, y, side, then) => {
    const to = at(x, y);
    Animated.parallel([
      Animated.timing(ball, { toValue: { x: to.x - spot.x, y: to.y - spot.y }, duration: 480, easing: Easing.out(Easing.quad), useNativeDriver: false }),
      Animated.timing(size, { toValue: 0.52, duration: 480, useNativeDriver: false }),
      Animated.timing(dive, { toValue: side, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: false }),
    ]).start();
    later(then, 520);
  };
  const reset = () => {
    ball.setValue({ x: 0, y: 0 });
    size.setValue(1);
    dive.setValue(0);
    run.setValue(0);
    setSay(null);
  };
  const next = (a, b, toMe) => {
    const w = shootoutWinner(a, b);
    if (w) {
      setPhase("over");
      onDone(w === "me", a.filter(Boolean).length, b.filter(Boolean).length);
      return;
    }
    reset();
    setMineTurn(toMe);
    if (toMe) setPhase("aim");
    else {
      setKick(theirPenalty({ sho: theirs[b.length % theirs.length]?.sho }, r.current));
      setPhase("dive");
      Animated.timing(run, { toValue: 1, duration: 700, useNativeDriver: false }).start();
    }
  };

  const shoot = () => {
    if (phase !== "aim") return;
    const power = barAt(Date.now() - t0.current);
    bar.setValue(power);
    setPhase("flight");
    const res = takePenalty({ aim, power, sho: taker?.sho, keeper: theirKeeper }, r.current);
    fly(res.x, res.y, res.dive, () => {
      setSay({ text: SAY[res.result], good: res.result === "goal" });
      const a = [...mine, res.result === "goal"];
      setMine(a);
      later(() => next(a, opp, false), 1100);
    });
  };
  const save = (side) => {
    if (phase !== "dive" || !kick) return;
    setPhase("flight");
    const res = savePenalty(kick, side, { keeper }, r.current);
    fly(kick.miss === "wide" ? Math.sign(kick.x || 1) * 1.2 : kick.x, kick.miss === "over" ? 1.35 : kick.y, side, () => {
      setSay({ text: SAY[res.result], good: res.result !== "goal" });
      const b = [...opp, res.result === "goal"];
      setOpp(b);
      later(() => next(mine, b, true), 1100);
    });
  };

  const a0 = at(aim.x, aim.y), ks = gw * 0.2;
  const net = [];
  for (let i = 1; i < 14; i++) net.push(<Line key={`v${i}`} x1={gx + (gw * i) / 14} y1={gy} x2={gx + (gw * i) / 14} y2={gy + gh} stroke="rgba(255,255,255,0.18)" strokeWidth="1" />);
  for (let i = 1; i < 6; i++) net.push(<Line key={`h${i}`} x1={gx} y1={gy + (gh * i) / 6} x2={gx + gw} y2={gy + (gh * i) / 6} stroke="rgba(255,255,255,0.18)" strokeWidth="1" />);

  return (
    <View testID="pens-game">
      <View style={[ms.row, { justifyContent: "space-between", marginBottom: 8, alignItems: "flex-start" }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={ms.text} numberOfLines={1}>{clubName}</Text>
          <Marks list={mine} color={color} />
        </View>
        <Text style={s.score} testID="pens-score">{mine.filter(Boolean).length} – {opp.filter(Boolean).length}</Text>
        <View style={{ flex: 1, gap: 4, alignItems: "flex-end" }}>
          <Text style={ms.text} numberOfLines={1}>{oppName}</Text>
          <Marks list={opp} color={oppColor} />
        </View>
      </View>
      <View style={{ alignItems: "center" }}>
        <Pressable
          testID="pens-goal"
          style={{ width: W, height: H, borderRadius: 14, overflow: "hidden" }}
          onPress={(e) => {
            if (phase !== "aim") return;
            const p = e.nativeEvent;
            setAim({ x: Math.max(-0.97, Math.min(0.97, (p.locationX - W / 2) / (gw / 2))), y: Math.max(0.03, Math.min(0.96, (gy + gh - p.locationY) / gh)) });
          }}
        >
          <Svg width={W} height={H} pointerEvents="none">
            <Rect x="0" y="0" width={W} height={gy + gh * 0.62} fill="#141B2B" />
            <G opacity="0.55">
              {Array.from({ length: 5 }, (_, j) => Array.from({ length: 34 }, (__, i) => (
                <Circle key={`${i}-${j}`} cx={(W * (i + (j % 2) * 0.5)) / 33.5} cy={H * 0.035 + j * H * 0.045} r={W * 0.011} fill={["#C8102E", "#E8EAED", "#2B3A5C", "#8A96A8", "#D9A066"][(i * 7 + j * 3) % 5]} />
              )))}
            </G>
            <Rect x="0" y={gy + gh * 0.62} width={W} height={gh * 0.38} fill="#B31E2C" />
            <Rect x="0" y={gy + gh} width={W} height={H - gy - gh} fill="#2E7D3F" />
            <Path d={`M0 ${H * 0.62} L${W} ${H * 0.62} L${W} ${H * 0.76} L0 ${H * 0.76} Z`} fill="#358A47" />
            <Rect x={gx} y={gy} width={gw} height={gh} fill="rgba(10,14,22,0.55)" />
            {net}
            <Path d={`M${gx} ${gy + gh} L${gx} ${gy} L${gx + gw} ${gy} L${gx + gw} ${gy + gh}`} stroke="#FFFFFF" strokeWidth="5" fill="none" />
            <Line x1="0" y1={gy + gh} x2={W} y2={gy + gh} stroke="rgba(255,255,255,0.85)" strokeWidth="2" />
            <Circle cx={spot.x} cy={spot.y + 7} r="4" fill="rgba(255,255,255,0.85)" />
            {phase === "aim" ? (
              <G>
                <Circle cx={a0.x} cy={a0.y} r="13" stroke="#FFC94A" strokeWidth="2.5" fill="rgba(255,201,74,0.15)" />
                <Line x1={a0.x - 19} y1={a0.y} x2={a0.x + 19} y2={a0.y} stroke="#FFC94A" strokeWidth="1.5" />
                <Line x1={a0.x} y1={a0.y - 19} x2={a0.x} y2={a0.y + 19} stroke="#FFC94A" strokeWidth="1.5" />
              </G>
            ) : null}
          </Svg>
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute", left: W / 2 - ks / 2, top: gy + gh - ks * 1.27,
              transform: [{ translateX: dive.interpolate({ inputRange: [-1, 1], outputRange: [-gw * 0.33, gw * 0.33] }) }, { translateY: dive.interpolate({ inputRange: [-1, 0, 1], outputRange: [-gh * 0.12, 0, -gh * 0.12] }) }, { rotate: dive.interpolate({ inputRange: [-1, 1], outputRange: ["-68deg", "68deg"] }) }],
            }}
          >
            <Keeper size={ks} shirt={mineTurn ? "#F2C230" : "#3DDC84"} />
          </Animated.View>
          {!mineTurn && phase === "dive" ? (
            <Animated.View pointerEvents="none" style={{ position: "absolute", left: spot.x - ks * 0.9, top: spot.y - ks * 1.35, opacity: run, transform: [{ translateY: run.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }] }}>
              <Kicker size={ks * 0.95} shirt={oppColor} lean={kick?.hint || 0} />
            </Animated.View>
          ) : null}
          <Animated.View pointerEvents="none" style={{ position: "absolute", left: spot.x - 13, top: spot.y - 13, width: 26, height: 26, transform: [{ translateX: ball.x }, { translateY: ball.y }, { scale: size }] }}>
            <Svg width={26} height={26} viewBox="0 0 26 26">
              <Circle cx="13" cy="13" r="12" fill="#FFFFFF" stroke="#20242C" strokeWidth="1" />
              <Path d="M13 8 L17.5 11.3 L15.8 16.6 L10.2 16.6 L8.5 11.3 Z" fill="#20242C" />
            </Svg>
          </Animated.View>
          {say ? (
            <View pointerEvents="none" style={s.say}>
              <Text style={[s.sayText, { color: say.good ? WIN : "#FF8A9C" }]} testID="pens-say">{say.text}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      {phase === "over" ? null : mineTurn ? (
        <>
          <Text style={[ms.text, { textAlign: "center", marginTop: 8 }]}>{lastName(taker?.name)} · shooting {taker?.sho} · tap the goal to aim, then stop the bar in the green</Text>
          <View style={[ms.row, { marginTop: 8 }]}>
            <View style={s.bar}>
              <View style={[s.sweet, { left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }]} />
              <Animated.View style={[s.needle, { left: bar.interpolate({ inputRange: [0, 1], outputRange: ["0%", "98%"] }) }]} />
            </View>
            <TouchableOpacity testID="pens-shoot" style={[ms.playBtn, { flex: 0, minWidth: 110 }, phase !== "aim" && ms.off]} disabled={phase !== "aim"} onPress={shoot}>
              <Text style={ms.playText}>Shoot</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          <Text style={[ms.text, { textAlign: "center", marginTop: 8 }]}>{lastName(shooter?.name)} steps up. Watch which way he leans: it gives him away two times in three. Then dive.</Text>
          <View style={[ms.row, { marginTop: 8 }]}>
            {[[-1, "Left", "arrow-back"], [0, "Stay", "remove"], [1, "Right", "arrow-forward"]].map(([side, label, icon]) => (
              <TouchableOpacity key={side} testID={`pens-dive-${side}`} style={[ms.playBtn, phase !== "dive" && ms.off]} disabled={phase !== "dive"} onPress={() => save(side)}>
                <Ionicons name={icon} size={15} color="#FFFFFF" />
                <Text style={ms.playText} numberOfLines={1}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/** Penalty shootouts, three a day: every kick and every save is yours. */
export default function PenaltiesView() {
  const { ut, dispatch, pool } = useUT();
  const [width, setWidth] = useState(0);
  const [game, setGame] = useState(null);
  const [result, setResult] = useState(null);
  const day = todayKey(), st = pensStatus(ut, day);
  const squad = useMemo(() => xiFromSquad(ut).map((e) => e.card).filter(Boolean), [ut]);
  const reward = pensReward(st.streak + 1, ut.division);

  const start = () => {
    if (!pool || !st.left) return;
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, opp = makeOpponent(pool, ut.division, seed);
    const takers = squad.filter((c) => c.pos !== "GK").sort((a, b) => b.sho - a.sho);
    const gk = squad.find((c) => c.pos === "GK"), theirGk = opp.cards.find((c) => c.pos === "GK");
    dispatch({ type: "PENS_START", day });
    setResult(null);
    setGame({
      seed, takers: takers.length ? takers : [{ name: "Trialist", sho: 50 }], keeper: gk ? cardRating(gk) : 50, theirKeeper: theirGk ? cardRating(theirGk) : 65,
      theirs: opp.cards.filter((c) => c.pos !== "GK").sort((a, b) => b.sho - a.sho), color: utColor(ut), oppColor: changeKit(utColor(ut), opp.color), oppName: opp.name, clubName: ut.clubName, reward,
    });
  };
  const done = (win, gf, ga) => {
    dispatch({ type: "PENS_RESULT", win, gf, ga });
    setResult({ win, gf, ga, reward: win ? game.reward : null });
  };

  return (
    <View testID="ut-pens" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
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

      {game && width ? (
        <View style={[ms.card, { marginTop: 10 }]}>
          <Shootout key={game.seed} game={game} onDone={done} width={width - 26} />
          {result ? (
            <View style={{ marginTop: 10 }} testID="pens-result">
              <Text style={[ms.title, { textAlign: "center", color: result.win ? WIN : LOSS }]}>{result.win ? `You win ${result.gf}–${result.ga}!` : `Beaten ${result.gf}–${result.ga}`}</Text>
              <Text style={[ms.dim, { textAlign: "center" }]}>
                {result.win ? `+${result.reward.coins.toLocaleString()} coins${result.reward.pack ? ` + ${PACK_BY_ID[result.reward.pack].name}` : ""}` : "The run of wins starts again."}
              </Text>
              <View style={[ms.row, { marginTop: 8 }]}>
                <TouchableOpacity testID="pens-close" style={ms.endBtn} onPress={() => setGame(null)}>
                  <Text style={ms.endText}>Close</Text>
                </TouchableOpacity>
                {st.left ? (
                  <TouchableOpacity testID="pens-again" style={ms.playBtn} onPress={start}>
                    <Text style={ms.playText}>Another one · {st.left} left</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      ) : (
        <>
          <View style={[ms.row, { marginTop: 10 }]}>
            <TouchableOpacity testID="pens-start" style={[ms.playBtn, (!st.left || !pool) && ms.off]} disabled={!st.left || !pool} onPress={start}>
              <Ionicons name="football" size={16} color="#FFFFFF" />
              <Text style={ms.playText}>{st.left ? `Step up · win ${reward.coins.toLocaleString()} coins${reward.pack ? ` + ${PACK_BY_ID[reward.pack].name}` : ""}` : "Come back tomorrow"}</Text>
            </TouchableOpacity>
          </View>
          <Text style={ms.section}>How it works</Text>
          <View style={ms.card}>
            <Text style={ms.text}>Your best finishers take them, your goalkeeper is in goal.</Text>
            <Text style={ms.dim}>
              Tap a spot in the goal, then stop the bar in the green: too soft and the keeper gets there, too hard and it goes over. The better the finisher, the wider the green. When they shoot, read the run-up and pick a side.
              {"\n"}Every win in a row pays more, and every fifth one adds a Gold Pack. A shootout you leave counts as lost.
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

const s = trackStyles({
  score: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, minWidth: 74, textAlign: "center" },
  mark: { width: 17, height: 17, borderRadius: 9, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  markText: { fontSize: 9, fontWeight: "900", color: "#0B1410" },
  say: { position: "absolute", left: 0, right: 0, top: "52%", alignItems: "center" },
  sayText: { fontSize: 26, fontWeight: "900", letterSpacing: 1, paddingHorizontal: 14, paddingVertical: 4, borderRadius: 10, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.65)" },
  bar: { flex: 1, height: 22, borderRadius: 11, overflow: "hidden", backgroundColor: theme.colors.surfaceTertiary },
  sweet: { position: "absolute", top: 0, bottom: 0, backgroundColor: "#22C55E" },
  needle: { position: "absolute", top: 0, bottom: 0, width: 4, backgroundColor: theme.colors.textPrimary },
});
