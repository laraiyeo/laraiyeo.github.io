/**
 * ReplayStage — a goal of his own once more (engine/arcadeReplay.js): from the
 * side as it was, then slowly from behind him or from behind the goal, on the
 * whole screen. It starts by itself; at the end it can be seen again.
 *
 * The picture comes from `pitch` (a MatchPitch ref: the match waits where it
 * was, and goes on from there) or, without one (after the match), from a 3D
 * pitch of its own; where the device can't do 3D it's the flat one.
 *
 *   clip     what cutClip gave, with cast: { home, away, roster, formations, dirs }
 *   words    { name, text } under it (replayWords)
 *   onDone   he has seen enough · doneLabel: what that button says
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, BackHandler, Easing, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Match3DView from "../match/Match3DView";
import { world3DReady } from "../world3d/glView";
import { createPitchRefs } from "../../engine/playback";
import { directClip, filmClip, flatClip, lengthOf, paceOf, writeClip } from "../../engine/arcadeReplay";
import FlatPitch from "./FlatPitch";
import { trackStyles } from "../../styles/theme";

const COVER = 0.2; // seconds the sweep between two pictures takes to cover the screen
const ASIDE = 30; // metres: for one picture, under the sweep, everybody is put down over there, so nobody is seen running back to where it starts

/** What it says under the replay of a goal. */
export function replayWords(clip, minute) {
  const name = clip.cast?.roster?.[clip.by]?.name || "Goal", from = clip.how === "penalty" ? "Penalty" : clip.how === "header" ? "Header" : clip.how === "walked" ? "Walked it in" : clip.how === "free_kick" ? `Free kick from ${clip.metres} m` : clip.metres > 1 ? `From ${clip.metres} m` : null;
  return { name, text: [minute != null ? `${minute}'` : null, from, clip.kmh > 30 ? `${clip.kmh} km/h` : null].filter(Boolean).join(" · ") };
}

/** What the match had on its pitch, and putting it back. */
const stash = (S) => ({ play: S.playRef.current, stage: S.stageRef.current, pos: S.posRef.current, ball: { ...S.ballRef.current }, holder: S.holderRef.current, ctx: S.ctxRef.current, ov: { ...S.ovRef.current }, hidden: new Set(S.hiddenRef.current), ghosts: S.ghostRef.current, ref: { ...S.refPos.current } });
function putBack(S, k) {
  S.playRef.current = k.play;
  S.stageRef.current = k.stage;
  S.posRef.current = k.pos;
  Object.assign(S.ballRef.current, k.ball);
  S.holderRef.current = k.holder;
  S.ctxRef.current = k.ctx;
  Object.assign(S.ovRef.current, k.ov);
  S.hiddenRef.current = k.hidden;
  S.ghostRef.current = k.ghosts;
  Object.assign(S.refPos.current, k.ref);
  if (S.logRef.current) S.logRef.current.length = 0;
}

function ReplayStage({ clip, words, width, height, landscape = false, edge = { left: 0, right: 0 }, insets = { top: 0, bottom: 0 }, topPad = 44, pitch = null, look, clubName, kits, conditions, minute = 0, standNames, onDone, doneLabel = "Carry on" }) {
  const [flat, setFlat] = useState(() => !world3DReady() || (!!pitch && pitch.current?.solid?.() === false));
  const [over, setOver] = useState(false); // it has been shown
  const [slow, setSlow] = useState(false), [waits, setWaits] = useState(true), [beat, setBeat] = useState(0);
  const own = useMemo(() => {
    const refs = createPitchRefs();
    refs.focusRef = { current: null };
    return refs;
  }, []);
  const view3d = useRef(null), sweep = useRef(new Animated.Value(1)).current, bar = useRef(new Animated.Value(0)).current;
  const parts = useMemo(() => directClip(clip), [clip]), total = useMemo(() => parts.reduce((s, p) => s + lengthOf(clip, p), 0), [clip, parts]);
  const L = useRef({ part: 0, t: parts[0].from, n: 1, seek: 2, cover: 0, cam: null, spent: 0 }).current;
  Object.assign(L, { flat, width, height });

  const cover = useCallback((on) => Animated.timing(sweep, { toValue: on ? 1 : 0, duration: on ? COVER * 1000 : 300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start(), [sweep]);
  const again = useCallback(() => {
    sweep.setValue(1);
    Object.assign(L, { part: 0, t: parts[0].from, n: L.n + 1, seek: 2, cover: 0, cam: null, spent: 0, over: false });
    setOver(false);
    setSlow(false);
  }, [L, parts, sweep]);

  /** One picture. */
  const turn = (dt) => {
    const host = pitch ? pitch.current : null, S = host ? host.refs() : own, view = host || view3d.current;
    if (!L.flat && !view) return;
    if (!host && !L.flat && !view3d.current?.ready()) {
      // (the ground is still going up: it builds a bit a picture)
      writeClip(clip, L.t, S);
      view3d.current?.frame(S, dt, 0.001);
      return;
    }
    if (!L.on) {
      L.on = true;
      setWaits(false);
    }
    const part = parts[L.part];
    let pace = 0.001, since = L.t;
    if (L.seek) {
      // Under the sweep: everybody away for a picture, then where they belong
      L.seek--;
      if (!L.seek) cover(false);
    } else if (!L.over) {
      pace = paceOf(clip, part, L.t);
      L.t = Math.min(part.to, L.t + dt * pace);
      L.spent += dt;
      const next = L.t + COVER * pace >= part.to;
      if (next && !L.cover && L.part + 1 < parts.length) {
        L.cover = 1;
        cover(true);
      }
      if (L.t >= part.to) {
        if (L.part + 1 < parts.length) {
          Object.assign(L, { part: L.part + 1, n: L.n + 1, seek: 2, cover: 0, cam: null });
          L.t = since = parts[L.part].from;
          pace = 0.001;
          setSlow(!!parts[L.part].slow);
        } else {
          L.over = true;
          setOver(true);
        }
      }
      bar.setValue(L.over ? 1 : Math.min(1, L.spent / total));
    }
    const party = writeClip(clip, L.t, S, since, L.seek === 1 ? ASIDE : 0);
    if (L.flat) {
      L.box = { w: L.width, h: L.height, u: flatClip(clip, L.t).ball.u, A: flatClip(clip, L.t) };
      L.beat = (L.beat || 0) + dt;
      if (L.beat > 0.03) {
        L.beat = 0;
        setBeat((n) => n + 1);
      }
      return;
    }
    // (over: the last picture stays, and costs next to nothing)
    if (L.over && (L.idle = (L.idle || 0) + 1) % 4) return;
    const aspect = L.width / Math.max(1, L.height), film = (L.cam = filmClip(clip, parts[L.part], L.t, aspect, L.seek ? null : L.cam, dt));
    S.stageRef.current = { kind: "replay", who: {}, t: L.spent, party: party ? clip.side : null, shot: { type: "look", eye: film.eye, eye2: film.eye, at0: film.at, at2: film.at, q: 0, fov: film.fov / Math.max(1, Math.min(1.25, 1.5 / aspect)), n: L.n } };
    if (S.focusRef) S.focusRef.current = null;
    if (host) host.draw(dt, pace);
    else view3d.current.frame(S, dt, pace);
  };
  const doing = useRef(turn);
  doing.current = turn;

  useEffect(() => {
    const host = pitch ? pitch.current : null, S = host ? host.refs() : own, was = host ? stash(S) : null, cast = clip.cast || {};
    let raf = null, last = 0, bad = 0;
    host?.hold(true);
    S.posRef.current = {};
    S.yard = false;
    S.ctxRef.current = { ...(was?.ctx || {}), onPitch: { home: cast.home || [], away: cast.away || [] }, dirs: cast.dirs, roster: cast.roster || {}, formations: cast.formations };
    const loop = (ts) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
      last = ts;
      try {
        doing.current(dt);
        bad = 0;
      } catch (e) {
        // A picture that can't be drawn is left out; if it stays that way, the replay is over
        if (__DEV__) console.warn("replay:", e?.message);
        if (++bad === 8) {
          L.over = true;
          setWaits(false);
          setOver(true);
        }
      }
    };
    raf = requestAnimationFrame(loop);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      done.current?.();
      return true;
    });
    return () => {
      cancelAnimationFrame(raf);
      back.remove();
      if (!host) return;
      host.hold(false);
      putBack(S, was);
      host.cut?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const done = useRef(null);
  done.current = onDone;

  const side = { paddingLeft: 14 + (landscape ? edge.left : 0), paddingRight: 14 + (landscape ? edge.right : 0) };
  return (
    <View testID="replay" style={[StyleSheet.absoluteFill, !pitch && { backgroundColor: "#0B0F14" }]}>
      {flat ? <FlatPitch box={L.box} kits={kits} heroId={clip.hero} beat={beat} /> : pitch ? null : (
        <Match3DView ref={view3d} width={width} height={height} look={look} clubName={clubName} homeColor={kits.home} awayColor={kits.away} homeKit={kits.homeKit} awayKit={kits.awayKit} camera="wide" conditions={conditions} minute={minute} standNames={standNames} onFail={() => setFlat(true)} />
      )}
      {/* the sweep between two pictures */}
      <Animated.View pointerEvents="none" testID="replay-sweep" style={[StyleSheet.absoluteFill, st.sweep, { opacity: sweep }]}>
        <Text asWritten style={st.sweepStar}>★</Text>
        {waits ? <ActivityIndicator color="#FFC928" style={{ marginTop: 14 }} /> : null}
      </Animated.View>
      <View pointerEvents="none" style={[st.top, side, { top: topPad }]}>
        <View style={st.tag} testID="replay-mark">
          <View style={st.dot} />
          <Text asWritten style={st.tagText}>REPLAY</Text>
        </View>
        {slow && !over ? <View style={[st.tag, { backgroundColor: "rgba(10,14,20,0.8)" }]}><Text asWritten style={[st.tagText, { color: "#FFC928" }]}>SLOW MOTION</Text></View> : null}
      </View>
      <View pointerEvents="box-none" style={[st.foot, side, { paddingBottom: Math.max(insets.bottom || 0, 14) + (landscape ? 0 : 8) }]}>
        <View pointerEvents="none" style={st.words}>
          <Text asWritten style={st.name} numberOfLines={1}>{words?.name}</Text>
          {words?.text ? <Text asWritten style={st.text} numberOfLines={1}>{words.text}</Text> : null}
          <View style={st.track}><Animated.View style={[st.fill, { transform: [{ translateX: bar.interpolate({ inputRange: [0, 1], outputRange: [-150, 0] }) }] }]} /></View>
        </View>
        {over ? (
          <View style={st.buttons}>
            <TouchableOpacity testID="replay-again" accessibilityRole="button" style={[st.btn, st.plain]} onPress={again}>
              <Ionicons asWritten name="refresh" size={16} color="#FFFFFF" />
              <Text asWritten style={st.btnText}>Watch again</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="replay-done" accessibilityRole="button" style={[st.btn, st.gold]} onPress={onDone}>
              <Text asWritten style={[st.btnText, { color: "#111111" }]}>{doneLabel}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity testID="replay-skip" accessibilityRole="button" accessibilityLabel="Skip the replay" hitSlop={8} style={[st.btn, st.plain]} onPress={onDone}>
            <Text asWritten style={st.btnText}>Skip »</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

/**
 * After his goal: see it again, or on with the match. wait: the party is over,
 * so it goes on by itself after a few seconds (left: how many).
 */
export const ReplayOffer = memo(function ReplayOffer({ wait, left = 6, bottom = 0, onReplay, onGo }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!wait) return undefined;
    const a = Animated.timing(v, { toValue: 0, duration: left * 1000, easing: Easing.linear, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [wait]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View pointerEvents="box-none" style={[st.offer, { bottom: Math.max(bottom, 14) + 8 }]} testID="pm-replay-offer">
      <TouchableOpacity testID="pm-replay" accessibilityRole="button" style={[st.btn, st.gold, { flex: 1.3 }]} onPress={onReplay}>
        <Ionicons asWritten name="play-back" size={16} color="#111111" />
        <Text asWritten style={[st.btnText, { color: "#111111" }]} numberOfLines={1}>Watch replay</Text>
      </TouchableOpacity>
      <TouchableOpacity testID="pm-replay-go" accessibilityRole="button" style={[st.btn, st.plain, { flex: 1, overflow: "hidden" }]} onPress={onGo}>
        {wait ? <Animated.View pointerEvents="none" style={[st.drain, { transform: [{ scaleX: v }] }]} /> : null}
        <Text asWritten style={st.btnText} numberOfLines={1}>Carry on</Text>
      </TouchableOpacity>
    </View>
  );
});

// (over a picture: the same in both modes)
const st = trackStyles({
  sweep: { alignItems: "center", justifyContent: "center", backgroundColor: "#0B0D12" },
  sweepStar: { fontSize: 54, lineHeight: 64, color: "#FFC928" },
  top: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  tag: { flexDirection: "row", alignItems: "center", gap: 7, height: 28, paddingHorizontal: 11, borderRadius: 7, backgroundColor: "#D7263D" },
  tagText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900", letterSpacing: 1.6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#FFFFFF" },
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 10 },
  words: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(10,14,20,0.78)", minWidth: 174, maxWidth: "100%" },
  name: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  text: { color: "rgba(255,255,255,0.85)", fontSize: 12.5, fontWeight: "700", marginTop: 1 },
  track: { width: 150, height: 3, borderRadius: 2, marginTop: 7, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.25)" },
  fill: { width: 150, height: 3, borderRadius: 2, backgroundColor: "#FFC928" },
  buttons: { flexDirection: "row", gap: 8 },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 11, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  btnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "900" },
  plain: { backgroundColor: "rgba(10,14,20,0.82)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  gold: { backgroundColor: "#FFC928" },
  offer: { position: "absolute", left: 14, right: 14, maxWidth: 420, alignSelf: "center", marginHorizontal: "auto", flexDirection: "row", gap: 8 },
  drain: { position: "absolute", left: 0, right: 0, bottom: 0, height: 4, backgroundColor: "#FFC928" },
});

export default ReplayStage;
