/**
 * DrawCeremony — an animated, UEFA-style draw replayed from a draw spec
 * (utils/draws.js). The result is already decided; the ceremony only reveals
 * it ball by ball:
 *
 *   intro → for each step: pick (the ball rises out of its bowl) → open (it
 *   cracks open) → reveal (the slip with the club's name) → assign (league
 *   phase: the software hands out the opponents) → place (the slip flies to
 *   the board) → done (summary: the manager's draw and the full result).
 *
 * Controls: pause / play, 1× 2× 4×, skip to the manager's ball, skip to the
 * end, replay. Big draws (an FA Cup round of 64) run the other ties quicker
 * and slow down for the manager's.
 *
 *   <DrawCeremony spec={normalizedSpec} onDone={…} onClose={…} />
 *
 * Testing / screenshots: autoPlay={false} with initialStep / initialPhase /
 * initialAnim (0–1) freezes the ceremony at any moment.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useScreenSize } from "../../utils/useScreenSize";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Animated, Easing, Platform } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../../styles/theme";
import DrawStage from "./DrawStage";
import DrawBoard, { MyDrawCard } from "./DrawBoard";
import { myDraw, myStepIndex, groupNames } from "../../utils/draws";

const C = theme.colors;
// The JS driver: the stage swaps styles between phases, and a native-driven
// prop that is swapped for a plain value keeps its last animated value on
// device (the slip stayed invisible through the reveal, then flashed back for
// the fly-off). The scene is a handful of views, so the JS driver is cheap.
const ND = false;
// Per phase, at 1×: the ball rises, opens, the name is held long enough to
// read, then the slip goes to the board (about 6 s a ball)
export const PHASE_MS = { intro: 2600, pick: 1100, open: 850, reveal: 2400, assign: 2800, place: 900 };
export const SPEEDS = [1, 2, 4];

/** The phases one ball goes through. */
export const phasesFor = (st) => ["pick", "open", "reveal", ...(st?.opponents?.length ? ["assign"] : []), "place"];

/** Where the ceremony goes after (step, phase). */
export function nextPosition(spec, step, phase) {
  const N = spec.steps.length;
  if (phase === "done") return { step: N, phase: "done" };
  if (phase === "intro") return N ? { step: Math.min(step, N - 1), phase: "pick" } : { step: N, phase: "done" };
  const seq = phasesFor(spec.steps[step]);
  const i = seq.indexOf(phase);
  if (i >= 0 && i < seq.length - 1) return { step, phase: seq[i + 1] };
  return step + 1 < N ? { step: step + 1, phase: "pick" } : { step: N, phase: "done" };
}

/** Is this ball part of the manager's draw (his club, or the other half of his tie)? */
function involvesMe(spec, st) {
  if (!spec.mine || !st) return false;
  if (st.team === spec.mine) return true;
  if (spec.kind === "pairs") return spec.steps.some((x) => x.team === spec.mine && x.slot?.tie === st.slot?.tie);
  return false;
}

/** The announcer's line for the moment. */
export function captionFor(spec, step, phase) {
  const st = spec.steps[step];
  if (phase === "intro") return { text: (spec.notes && spec.notes[0]) || "The draw is about to begin." };
  if (phase === "done" || !st) return { text: "The draw is complete." };
  const t = spec.teams[st.team];
  const mine = st.team === spec.mine;
  const pot = spec.pots[st.pot]?.name || "";
  if (spec.kind === "pairs") {
    const tie = spec.steps.filter((x) => x.slot?.tie === st.slot?.tie);
    const home = tie.find((x) => x.slot?.side !== "away");
    const homeName = home && home !== st ? spec.teams[home.team]?.name : null;
    if (phase === "pick") return { text: homeName ? `${homeName} will play…` : spec.style === "numbered" ? "The next ball…" : `${pot}: the next ball…` };
    return { text: homeName ? `${homeName} v ${t?.name}` : `${t?.name}${spec.legs === 2 ? " — at home in the first leg" : ""}`, mine };
  }
  if (spec.kind === "groups") {
    if (phase === "pick") return { text: `${pot}: the next ball…` };
    const g = groupNames(spec)[st.slot?.group];
    return { text: phase === "place" || phase === "reveal" ? `${t?.name}${g ? ` → ${g}` : ""}` : t?.name, mine };
  }
  if (phase === "pick") return { text: `${pot}: the next ball…` };
  if (phase === "assign") return { text: `The software draws ${t?.name}'s ${st.opponents.length} opponents`, mine };
  return { text: `${t?.name} — ${pot}`, mine };
}

export default function DrawCeremony({ spec, onDone, onClose, autoPlay = true, initialStep = 0, initialPhase = "intro", initialSpeed = 1, initialAnim = 0 }) {
  const dims = useScreenSize();
  const width = Math.min(560, dims?.width || 390);
  const N = spec.steps.length;
  const [pos, setPos] = useState(() => ({ step: Math.max(0, Math.min(initialStep, N)), phase: initialPhase }));
  const [speed, setSpeed] = useState(initialSpeed);
  const [paused, setPaused] = useState(!autoPlay);
  const [selected, setSelected] = useState(null);
  // A fresh Animated value for every phase: the styles of the phase that's
  // ending stay bound to the old (finished) value until React re-renders,
  // instead of snapping back to 0 for a frame (the flash between phases).
  const [anim, setAnim] = useState(() => new Animated.Value(initialAnim));
  const valRef = useRef(initialAnim);
  const tokenRef = useRef(0);
  const scrollRef = useRef(null);
  const { step, phase } = pos;
  const done = phase === "done";
  const mineAt = useMemo(() => myStepIndex(spec), [spec]);
  const mine = useMemo(() => myDraw(spec), [spec]);

  const jump = useCallback((to) => {
    tokenRef.current++;
    valRef.current = 0;
    setAnim(new Animated.Value(0));
    setPos(to);
  }, []);
  const advance = useCallback(() => {
    tokenRef.current++;
    valRef.current = 0;
    setAnim(new Animated.Value(0));
    setPos((p) => nextPosition(spec, p.step, p.phase));
  }, [spec]);

  // One phase at a time: animate 0 → 1, then move on (resumes mid-phase after a pause)
  const playing = autoPlay && !paused && !done;
  useEffect(() => {
    if (!playing) return undefined;
    const st = spec.steps[step];
    // Big draws (a round of 64) run the other balls a little quicker
    const big = N > 40 ? 0.7 : N > 20 ? 0.85 : 1;
    const factor = phase === "intro" || involvesMe(spec, st) ? 1 : big;
    const from = Math.max(0, Math.min(1, valRef.current || 0));
    const dur = Math.max(30, ((PHASE_MS[phase] || 600) * factor * (1 - from)) / speed);
    const token = tokenRef.current;
    const a = Animated.timing(anim, { toValue: 1, duration: dur, easing: Easing.inOut(Easing.quad), useNativeDriver: ND });
    a.start();
    const t = setTimeout(advance, dur);
    return () => {
      clearTimeout(t);
      anim.stopAnimation((v) => {
        if (tokenRef.current === token) valRef.current = v;
      });
    };
  }, [playing, step, phase, speed, spec, N, anim, advance]);

  // Keep the tie being drawn in view
  useEffect(() => {
    if (done || spec.kind !== "pairs" || !scrollRef.current?.scrollTo) return;
    const k = spec.steps[step]?.slot?.tie ?? 0;
    scrollRef.current.scrollTo({ y: Math.max(0, k * 48 - 60), animated: true });
  }, [step, done, spec]);

  const placed = done ? N : phase === "place" ? step + 1 : phase === "intro" ? 0 : step;
  const remaining = spec.pots.map((_, i) => {
    let n = 0;
    for (let k = step; k < N; k++) if (spec.steps[k].pot === i) n++;
    if (!done && phase !== "intro" && spec.steps[step]?.pot === i) n--;
    return Math.max(0, n);
  });
  const cap = captionFor(spec, step, phase);
  const accent = spec.accent || C.gold;
  const canMine = mineAt > step && !done;

  return (
    <View style={s.wrap} testID="draw-ceremony">
      <View style={s.header}>
        <TouchableOpacity onPress={onClose} style={s.iconBtn} testID="draw-close" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.comp, { color: accent }]} numberOfLines={1}>{String(spec.comp || "").toUpperCase()}</Text>
          <Text style={s.title} numberOfLines={1}>{spec.title}</Text>
        </View>
        <View style={s.counter}>
          <Text style={s.counterText}>{done ? N : Math.min(step + (phase === "intro" ? 0 : 1), N)}/{N}</Text>
          <Text style={s.counterLabel}>BALLS</Text>
        </View>
      </View>

      <View style={{ alignItems: "center" }}>
        <DrawStage spec={spec} width={width} phase={phase} step={step} anim={anim} remaining={remaining} />
      </View>

      <View style={[s.caption, cap.mine && { borderColor: C.accent, backgroundColor: C.accentSoft }]} testID="draw-caption">
        {cap.mine ? <Ionicons name="star" size={13} color={C.accent} /> : <Ionicons name="mic-outline" size={13} color={C.textTertiary} />}
        <Text style={[s.captionText, cap.mine && { color: C.accent }]} numberOfLines={2}>
          {cap.text}
        </Text>
      </View>

      <View style={s.controls}>
        {done ? (
          <>
            <TouchableOpacity style={s.ctrl} onPress={() => jump({ step: 0, phase: "intro" })} testID="draw-replay">
              <Ionicons name="refresh" size={15} color={C.textPrimary} />
              <Text style={s.ctrlText}>Replay</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.ctrl, s.ctrlPrimary]} onPress={onDone} testID="draw-done">
              <Ionicons name="checkmark" size={15} color={C.primary} />
              <Text style={[s.ctrlText, { color: C.primary }]}>Done</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity style={s.ctrl} onPress={() => setPaused((v) => !v)} testID="draw-pause">
              <Ionicons name={paused ? "play" : "pause"} size={15} color={C.textPrimary} />
            </TouchableOpacity>
            <View style={s.speeds}>
              {SPEEDS.map((x) => (
                <TouchableOpacity key={x} style={[s.speed, speed === x && { backgroundColor: accent }]} onPress={() => setSpeed(x)} testID={`draw-speed-${x}`}>
                  <Text style={[s.speedText, speed === x && { color: "#0B1220" }]}>{x}×</Text>
                </TouchableOpacity>
              ))}
            </View>
            {canMine ? (
              <TouchableOpacity style={s.ctrl} onPress={() => jump({ step: mineAt, phase: "pick" })} testID="draw-skip-mine">
                <Ionicons name="star-outline" size={14} color={C.accent} />
                <Text style={[s.ctrlText, { color: C.accent }]}>{spec.kind === "pairs" ? "My tie" : "My club"}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={s.ctrl} onPress={() => jump({ step: N, phase: "done" })} testID="draw-skip">
              <Ionicons name="play-skip-forward" size={14} color={C.textPrimary} />
              <Text style={s.ctrlText}>Skip</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={s.boardWrap} showsVerticalScrollIndicator={false}>
        {done ? (
          <>
            <Text style={s.doneHead}>THE DRAW IS COMPLETE</Text>
            <MyDrawCard spec={spec} mine={mine} />
          </>
        ) : null}
        <DrawBoard spec={spec} placed={placed} current={done ? -1 : step} selected={selected} onSelect={setSelected} />
        {done ? (
          <TouchableOpacity style={[s.ctrl, s.ctrlPrimary, { alignSelf: "center", marginTop: 16, paddingHorizontal: 28 }]} onPress={onDone} testID="draw-done-bottom">
            <Text style={[s.ctrlText, { color: C.primary }]}>Done</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </View>
  );
}

const s = trackStyles({
  wrap: { flex: 1, backgroundColor: C.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  iconBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: C.surface },
  comp: { fontSize: 10.5, fontWeight: "900", letterSpacing: 1.4 },
  title: { fontSize: 17, fontWeight: "900", color: C.textPrimary },
  counter: { alignItems: "center", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: C.surface },
  counterText: { fontSize: 13, fontWeight: "900", color: C.textPrimary },
  counterLabel: { fontSize: 8, fontWeight: "800", color: C.textTertiary, letterSpacing: 0.8 },
  caption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.cardBorder,
    minHeight: 40,
  },
  captionText: { flex: 1, fontSize: 13.5, fontWeight: "800", color: C.textPrimary },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  ctrl: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: C.surface, borderWidth: 1, borderColor: C.cardBorder },
  ctrlPrimary: { backgroundColor: C.accent, borderColor: C.accent },
  ctrlText: { fontSize: 12.5, fontWeight: "800", color: C.textPrimary },
  speeds: { flexDirection: "row", borderRadius: 999, backgroundColor: C.surface, borderWidth: 1, borderColor: C.cardBorder, padding: 2 },
  speed: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  speedText: { fontSize: 12, fontWeight: "900", color: C.textSecondary },
  boardWrap: { paddingHorizontal: 12, paddingBottom: 40 },
  doneHead: { fontSize: 11, fontWeight: "900", color: C.gold, letterSpacing: 1.4, textAlign: "center", marginBottom: 10 },
});
