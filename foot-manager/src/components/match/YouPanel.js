/**
 * YouPanel — the You tab of a player career's match (components/play/HeroLive):
 * only what concerns your player. His rating and what moved it, his figures,
 * his moments so far, where he's been, the manager, today's targets, the man
 * against him, the armband and the set pieces. The match itself is told in the
 * other two tabs. What it shows is worked out in heroNow.js.
 */
import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Svg, { Circle, Defs, G, Line, RadialGradient, Rect, Stop } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { PlayerFace } from "../UI";
import { Gauge, pcStyles as P, rateColor } from "../play/bits";
import { MATCH_AIMS } from "../../playercareer/pcData";
import { money } from "../../playercareer/pcCore";
import { distanceOf, heroRating, minutesOf } from "../../playercareer/pcMatch";
import { bonusesNow, didSoFar, directRival, dutyList, HEAT_COLS, HEAT_ROWS, heatMap, managerNow, MOMENT, ratingMoves, rivalWord } from "./heroNow";

const other = (s) => (s === "home" ? "away" : "home");
const signed = (v) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
const toneOf = (t) => ({ goal: theme.colors.success, win: theme.colors.success, bad: theme.colors.error })[t] || theme.colors.textPrimary;

export default function YouPanel({ eng, pc, state, minute, nation, status, up = false, flash = null, heat = null, spots = null, plan = null, color, onReplay = null }) {
  const h = eng.hero, s = eng[h.side], played = h.onAt != null, gk = h.kind === "GK", rating = heroRating(eng), energy = s.fitness[h.id] ?? 100;
  const role = s.onPitch.find((p) => p.id === h.id)?.role || pc.role, moves = played ? ratingMoves(eng) : [], man = managerNow(eng, { trust: pc.manager, up, minute });
  const st = h.stats, duels = st.won + st.dribbles + st.fouled, met = duels + (st.lost || 0);
  const tiles = gk
    ? [["Saves", st.saves], ["Conceded", st.conceded], ["Faced", st.chances], ["Passes", `${st.passesOk}/${st.passes}`], ["Balls won", st.won], ["Kilometres", distanceOf(eng).toFixed(1)]]
    : [["Goals", st.goals], ["Assists", st.assists], ["Shots", st.shots], ["On target", st.onTarget], ["Passes", `${st.passesOk}/${st.passes}`], ["Chances made", st.keyPasses], ["Duels won", met ? `${duels}/${met}` : 0], ["Tackles", st.tackles || 0], ["Kilometres", distanceOf(eng).toFixed(1)]];
  const aims = h.aims.map((id) => MATCH_AIMS.find((a) => a.id === id)).filter(Boolean), bonuses = bonusesNow(eng, state, nation), earned = bonuses.reduce((t, b) => t + b.got, 0);
  const now = { against: eng.score[other(h.side)], rating: rating || 0, won: eng.score[h.side] > eng.score[other(h.side)] };
  const him = played || h.day.slot === "bench" ? directRival(eng, pc.role) : null, me = [...s.onPitch, ...s.bench, ...s.used].find((p) => p.id === h.id);
  const place = !h.on && h.offAt == null ? h.day.rival && s.onPitch.find((p) => p.id === h.day.rival.id) : null;
  const history = [...h.history].reverse();

  return (
    <View style={{ gap: 10 }} testID="you-panel">
      {flash ? (
        <View style={[st0.flash, { borderColor: { goal: "#22C55E", win: "#22C55E", bad: "#F0526B" }[flash.tone] || theme.colors.cardBorder }]} testID="pm-flash">
          <Text style={P.h}>{flash.title}</Text>
          {flash.text ? <Text style={P.p}>{flash.text}</Text> : null}
        </View>
      ) : null}

      <View style={P.card} testID="pm-mine">
        <View style={P.across}>
          <PlayerFace name={pc.name} playerId={pc.heroId} size={46} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st0.name} numberOfLines={1}>★ {pc.short}</Text>
            <Text style={P.dim} numberOfLines={2}>{status || `${role} · ${minutesOf(eng)} min${h.started ? "" : " · off the bench"}`}</Text>
          </View>
          {rating && played ? <View style={[st0.rating, { backgroundColor: rateColor(rating) }]} testID="you-rating"><Text style={st0.ratingText}>{rating.toFixed(1)}</Text></View> : null}
        </View>
        <Gauge icon="flash" label="Energy left" value={energy} text={`${Math.round(energy)}%`} testID="pm-energy" />
        {moves.length ? (
          <View testID="you-moves">
            <Text style={[P.dim, { marginTop: 6 }]}>What moved your rating from 6.2</Text>
            <View style={st0.chips}>
              {moves.map((x) => (
                <View key={x.label} style={[st0.chip, { backgroundColor: theme.alpha(x.v > 0 ? theme.colors.success : theme.colors.error, 0.16) }]}>
                  <Text style={st0.chipText}>{x.label} <Text style={{ color: x.v > 0 ? theme.colors.success : theme.colors.error, fontWeight: "900" }}>{signed(x.v)}</Text></Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {played ? (
        <View style={P.card} testID="you-figures">
          <Text style={P.h}>Your match so far</Text>
          <View style={st0.tiles}>
            {tiles.map(([l, v]) => <View key={l} style={st0.tile}><Text style={st0.tileValue}>{v}</Text><Text style={st0.tileLabel} numberOfLines={1}>{l}</Text></View>)}
          </View>
        </View>
      ) : null}

      {played ? (
        <View style={P.card} testID="you-moments">
          <Text style={P.h}>Your moments</Text>
          {history.length ? history.map((x, i) => (
            <View key={history.length - i} style={st0.moment}>
              <Text style={st0.min}>{x.minute}'</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={P.p}><Text style={{ fontWeight: "900", color: toneOf(x.tone) }}>{x.title}</Text>{MOMENT[x.kind] ? `  ${MOMENT[x.kind]}` : ""}</Text>
              </View>
              {eng.clips?.has(x) && onReplay ? <ReplayChip onPress={() => onReplay(eng.clips.get(x))} /> : null}
              {Math.abs(x.points || 0) >= 0.05 ? <Text style={[st0.delta, { color: x.points > 0 ? theme.colors.success : theme.colors.error }]}>{signed(x.points)}</Text> : null}
            </View>
          )) : <Text style={[P.p, { marginTop: 4 }]}>Nothing has fallen to you yet. It will.</Text>}
        </View>
      ) : null}

      {played && heat?.n > 3 ? <Heat heat={heat} spots={spots} color={color} /> : null}

      <View style={P.card} testID="you-manager">
        <View style={P.across}>
          <Ionicons name={man.mood === "good" ? "happy" : man.mood === "ok" ? "chatbubble-ellipses" : "sad"} size={16} color={man.mood === "good" ? theme.colors.success : man.mood === "ok" ? theme.colors.accent : theme.colors.error} />
          <Text style={P.h}>The manager</Text>
        </View>
        <Text style={[P.p, { marginTop: 4 }]}>{man.thinks}</Text>
        <Text style={st0.wants}>“{man.wants}”</Text>
        {plan && h.on ? <Text style={[P.dim, { marginTop: 4 }]}>Your plan for this half: {plan}</Text> : null}
      </View>

      {(aims.length || bonuses.length) && (played || h.day.slot !== "out") ? (
        <View style={P.card} testID="you-targets">
          <Text style={P.h}>Today's targets</Text>
          {aims.map((a) => {
            const done = played && !!a.done(st, now);
            return (
              <View key={a.id} style={[P.across, { paddingVertical: 3 }]}>
                <Ionicons name={done ? "checkmark-circle" : "ellipse-outline"} size={15} color={done ? theme.colors.success : theme.colors.textTertiary} />
                <Text style={[P.p, { flex: 1 }, done && { color: theme.colors.textPrimary }]}>{a.text}</Text>
                <Text style={[st0.right, done && { color: theme.colors.success }]}>+{a.xp} XP</Text>
              </View>
            );
          })}
          {bonuses.length ? (
            <View testID="you-bonuses">
              <Text style={[P.dim, { marginTop: 6 }]}>In your contract{earned > 0 ? <Text style={{ color: theme.colors.success, fontWeight: "900" }}>  {money(earned)} so far</Text> : null}</Text>
              {bonuses.map((b) => (
                <View key={b.id} style={[P.across, { paddingVertical: 3 }]}>
                  <Ionicons name={b.got ? "cash" : b.lost ? "close-circle" : b.open && played ? "time-outline" : "cash-outline"} size={15} color={b.got ? theme.colors.success : b.open && played ? theme.colors.warning : theme.colors.textTertiary} />
                  <Text style={[P.p, { flex: 1 }, b.lost && { color: theme.colors.textTertiary }]}>{b.label}{b.note && !b.lost ? <Text style={P.dim}>  {b.note}</Text> : null}</Text>
                  <Text style={[st0.right, b.got > 0 && { color: theme.colors.success }]}>{b.n > 1 ? `${b.n} × ` : ""}{b.lost ? "Gone" : money(b.each)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {him ? <Rival title={h.on ? "Up against you" : played ? "Who you were up against" : "Who you'd be up against"} p={him} eng={eng} side={other(h.side)} word={h.offAt == null ? rivalWord(eng, me, him) : ""} testID="you-rival" /> : null}
      {place ? <Rival title="In your place" p={place} eng={eng} side={h.side} word={(s.fitness[place.id] ?? 100) < 65 ? "He's tiring. Your chance is coming." : "Still going well."} testID="you-place" /> : null}

      <View style={P.card} testID="you-duties">
        <Text style={P.h}>Armband and set pieces</Text>
        {dutyList(eng).map((d) => (
          <View key={d.id} style={[P.across, { paddingVertical: 3 }]}>
            <Ionicons name={d.icon} size={14} color={d.me ? theme.colors.gold : theme.colors.textTertiary} />
            <Text style={[P.p, { flex: 1 }]}>{d.label}</Text>
            <Text style={[st0.right, d.me && { color: theme.colors.gold }]} numberOfLines={1}>{d.me ? "★ You" : d.who}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Beside a goal of his: see it again. */
export function ReplayChip({ onPress }) {
  return (
    <TouchableOpacity testID="moment-replay" accessibilityRole="button" accessibilityLabel="Watch the replay" hitSlop={8} style={st0.replay} onPress={onPress}>
      <Ionicons name="play-back" size={11} color={theme.colors.accent} />
      <Text style={st0.replayText}>Replay</Text>
    </TouchableOpacity>
  );
}

/** One man: the face, how good he is, how tired, what he's done. */
function Rival({ title, p, eng, side, word, testID }) {
  const legs = Math.round(eng[side].fitness[p.id] ?? 100), did = didSoFar(eng, p.id).slice(0, 4), booked = eng[side].yellows[p.id];
  return (
    <View style={P.card} testID={testID}>
      <Text style={P.h}>{title}</Text>
      <View style={[P.across, { marginTop: 6 }]}>
        <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st0.rivalName} numberOfLines={1}>{p.name}</Text>
          <Text style={P.dim} numberOfLines={2}>{p.role || p.position} · {legs}% energy{booked ? " · booked" : ""}{did.length ? ` · ${did.map(([l, v]) => `${v} ${v === 1 ? { goals: "goal", assists: "assist", shots: "shot", saves: "save", fouls: "foul", "men beaten": "man beaten", "balls won": "ball won" }[l] : l}`).join(" · ")}` : ""}</Text>
        </View>
        <Text style={[st0.ovr, { color: theme.getOverallColor(p.overall) }]}>{p.overall}</Text>
      </View>
      {word ? <Text style={[P.p, { marginTop: 5 }]}>{word}</Text> : null}
    </View>
  );
}

/** Where he's been, his side attacking to the right, with a dot where each of his moments was. */
const PITCH = [105, 68];
// What came of a shot: how its line is drawn, and the word for it
const SHOT = { goal: ["#22C55E", "Goal"], saved: ["#4DA3FF", "Saved"], blocked: ["#F0526B", "Blocked"], wide: ["#FFFFFF", "Off target"], post: ["#FFC94A", "Post"] };
const shotOf = (how) => SHOT[how] || SHOT.wide;
const WARM = ["#FFE04A", "#FBBF24", "#F98A1E", "#F0452B"];
const LINE = { stroke: "rgba(255,255,255,0.42)", strokeWidth: 0.45, fill: "none" };

/** Soft spots, warmer where he was for longer, and over them his moments: a dot, and a line for each shot. */
function Heat({ heat, spots, color }) {
  const map = heatMap(heat), [w, h] = PITCH, sx = w / HEAT_COLS, sy = h / HEAT_ROWS, blobs = [];
  map.forEach((v, i) => v > 0.06 && blobs.push({ i, v, x: ((i % HEAT_COLS) + 0.5) * sx, y: (Math.floor(i / HEAT_COLS) + 0.5) * sy }));
  blobs.sort((p, q) => p.v - q.v); // (the warmest on top)
  const list = spots || [], shots = list.flatMap((q) => q.shots || []), kinds = Object.keys(SHOT).filter((k) => shots.some((s) => shotOf(s.how) === SHOT[k]));
  return (
    <View style={P.card} testID="you-heat">
      <Text style={P.h}>Where you've been</Text>
      <View style={st0.pitch}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`}>
          <Defs>
            {WARM.map((c, i) => (
              <RadialGradient key={c} id={`heat${i}`} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={c} stopOpacity={0.5} />
                <Stop offset="0.45" stopColor={c} stopOpacity={0.28} />
                <Stop offset="1" stopColor={c} stopOpacity={0} />
              </RadialGradient>
            ))}
          </Defs>
          {blobs.map((q) => <Circle key={q.i} cx={q.x} cy={q.y} r={sx * (1.5 + q.v * 0.5)} fill={`url(#heat${Math.min(3, Math.floor(q.v * 4))})`} opacity={Math.min(1, 0.35 + q.v)} />)}
          <Line x1={w / 2} y1={0} x2={w / 2} y2={h} {...LINE} />
          <Circle cx={w / 2} cy={h / 2} r={9.15} {...LINE} />
          <Rect x={-1} y={13.8} width={17.5} height={40.4} {...LINE} />
          <Rect x={w - 16.5} y={13.8} width={17.5} height={40.4} {...LINE} />
          <Rect x={-1} y={24.8} width={6.5} height={18.4} {...LINE} />
          <Rect x={w - 5.5} y={24.8} width={6.5} height={18.4} {...LINE} />
          {[0, w].map((x) => <Line key={x} x1={x} y1={h / 2 - 3.66} x2={x} y2={h / 2 + 3.66} stroke="#FFFFFF" strokeWidth={1.4} />)}
          {shots.map((s, i) => {
            const at = { x1: s.x * w, y1: s.y * h, x2: s.tx * w, y2: s.ty * h }, c = shotOf(s.how)[0];
            return (
              <G key={`s${i}`} testID="heat-shot">
                <Line {...at} stroke="rgba(0,0,0,0.6)" strokeWidth={1.7} strokeLinecap="round" />
                <Line {...at} stroke={c} strokeWidth={0.9} strokeLinecap="round" />
                <Circle cx={at.x2} cy={at.y2} r={0.95} fill={c} stroke="rgba(0,0,0,0.6)" strokeWidth={0.35} />
                <Circle cx={at.x1} cy={at.y1} r={1.6} fill={c} stroke="rgba(0,0,0,0.65)" strokeWidth={0.4} />
              </G>
            );
          })}
          {list.map((q, i) => (q.shots?.length ? null : <Circle key={`d${i}`} testID="heat-dot" cx={q.x * w} cy={q.y * h} r={1.6} fill={q.tone === "goal" || q.tone === "win" ? "#22C55E" : q.tone === "bad" ? "#F0526B" : "#FFFFFF"} stroke="rgba(0,0,0,0.65)" strokeWidth={0.4} />))}
        </Svg>
      </View>
      <View style={[P.across, { marginTop: 5 }]}>
        <Text style={[P.dim, { flex: 1 }]}>{list.length ? (shots.length ? "Dots: your moments. Lines: your shots" : "Dots: your moments") : " "}</Text>
        <Text style={P.dim}>Attacking</Text>
        <Ionicons name="arrow-forward" size={12} color={color ? theme.legible(color) : theme.colors.textTertiary} />
      </View>
      {kinds.length ? (
        <View style={st0.keys}>
          {kinds.map((k) => (
            <View key={k} style={P.across}>
              <View style={[st0.key, { backgroundColor: SHOT[k][0] }]} />
              <Text style={P.dim}>{SHOT[k][1]}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const st0 = trackStyles({
  name: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  rating: { minWidth: 48, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 10, alignItems: "center" },
  ratingText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 5 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  chipText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  tile: { flexGrow: 1, flexBasis: "30%", alignItems: "center", paddingVertical: 7, paddingHorizontal: 4, borderRadius: 9, backgroundColor: theme.colors.surfaceSecondary },
  tileValue: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary },
  tileLabel: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1 },
  moment: { flexDirection: "row", gap: 8, paddingVertical: 4, alignItems: "flex-start" },
  min: { width: 30, fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary, textAlign: "right", lineHeight: 17 },
  replay: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.alpha(theme.colors.accent, 0.16) },
  replayText: { fontSize: 11.5, fontWeight: "900", color: theme.colors.accent },
  delta: { fontSize: 11.5, fontWeight: "900", lineHeight: 17 },
  wants: { fontSize: 13, lineHeight: 18, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 3 },
  right: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary, flexShrink: 1, textAlign: "right" },
  rivalName: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  ovr: { fontSize: 18, fontWeight: "900" },
  flash: { padding: 10, borderRadius: 10, borderWidth: 1.5, backgroundColor: theme.colors.surfaceSecondary },
  // (a pitch is a pitch in both modes)
  pitch: { marginTop: 8, width: "100%", aspectRatio: 1.54, borderRadius: 6, overflow: "hidden", backgroundColor: "#1D6B39", borderWidth: 1, borderColor: "rgba(255,255,255,0.55)" },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 4 },
  key: { width: 14, height: 3, borderRadius: 2, borderWidth: 0.5, borderColor: "rgba(0,0,0,0.5)" },
});
