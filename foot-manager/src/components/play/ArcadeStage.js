/**
 * ArcadeStage — a chance you play yourself, on the whole screen: one finger
 * and the ring round the player (hands.js), the line of the kick, the ball
 * close up (BallView), and what's marked over the picture.
 *
 * The picture comes from `pitch` (a MatchPitch ref: the match's own ground
 * with everybody on it) or, without one, from a 3D pitch of its own (training);
 * where the device can't do 3D it's the flat one. ref:
 *   begin(A, { roster, home, away, formations, onResult })  → Promise(A) when it's over
 *   busy()
 */
import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Match3DView from "../match/Match3DView";
import HeroStar from "../match/HeroStar";
import { world3DReady } from "../world3d/glView";
import { createPitchRefs } from "../../engine/playback";
import { arcadeDone, heroBall, intent, kickLine, stepArcade, toWorld, writeRefs } from "../../engine/arcade";
import { DRILL_PLAY } from "../../engine/arcadeDrills";
import { ballBox, cameraFor, clearHands, createHands, handDown, handMove, handUp, isDead, isKeeperKind, keyDown, keyUp, LOOK_MS, pointed, pullOf, readHands, ringSize, screenToPitch } from "./hands";
import { loadPlayView, playView, savePlayView } from "./playPrefs";
import BallView, { strikeWords } from "./BallView";
import FlatPitch, { flatPoint } from "./FlatPitch";
import { trackStyles } from "../../styles/theme";

const READY = 1.1; // seconds of "here it comes" before the clock of a chance starts
const TONE = { goal: "#22C55E", win: "#22C55E", near: "#FFC94A", miss: "#CBD5E1", bad: "#F0526B" };
const GOLD = "#FFC928";
/** A drill filmed its own way (the whole circle in sight, or from behind). */
const drillCam = (A) => (["yard", "behind"].includes(DRILL_PLAY[A?.drill]?.view) ? DRILL_PLAY[A.drill].view : null);
const now = () => (globalThis.performance?.now ? performance.now() : Date.now());

/** What a pull of the sling means just now. */
export function jobOf(A) {
  if (A.phase === "aim") return "dead";
  const p = A.heroP, own = A.ball.owner && A.byId[A.ball.owner];
  if (p.gk) return "dive";
  if (heroBall(A)) return "ball";
  return own && own.side === "us" ? "call" : own || A.def.side === "defend" ? "tackle" : "call";
}
const PULLS = { tackle: (p) => (p > 0.55 ? "Slide tackle" : "Tackle"), dive: () => "Dive", call: () => "Call for it" };

const ArcadeStage = forwardRef(function ArcadeStage({ width, height, landscape = false, edge = { left: 0, right: 0 }, topPad = 44, pitch = null, look, clubName, kits, conditions, minute = 0, score = null, standNames, gone = null, visible = true, onCamera }, ref) {
  const [flat, setFlat] = useState(() => !world3DReady());
  const [view, setView] = useState(() => playView(landscape));
  const [run, setRun] = useState(null); // { A, kind }
  const [hud, setHud] = useState(null); // what's marked over the picture this moment
  const [note, setNote] = useState(null); // { tone, title, text }
  const own = useMemo(() => {
    const refs = createPitchRefs();
    refs.focusRef = { current: null };
    return refs;
  }, []);
  const R = ringSize(width, height), H = useRef(null);
  if (!H.current) H.current = createHands(R);
  H.current.R = R;
  const live = useRef({});
  const view3d = useRef(null), surface = useRef(null), at = useRef({ x: 0, y: 0 });
  const camera = run ? cameraFor(run.kind, view, drillCam(run.A)) : "play";
  const box = useMemo(() => ballBox(width, height), [width, height]);
  Object.assign(live.current, { run, camera, flat: pitch ? flat || !world3DReady() : flat, width, height, box3: box, pitch });

  // The picture: the match's own pitch, or ours
  const host = () => (live.current.pitch ? live.current.pitch.current : null);
  const S = () => host()?.refs() || own;
  const draw = (dt, pace) => (host() ? host().draw(dt, pace) : view3d.current?.frame(own, dt, pace));
  const cut = () => (host() || view3d.current)?.cut?.();
  const project = (x, y, z) => (host() || view3d.current)?.project?.(x, y, z) || null;

  useEffect(() => {
    loadPlayView().then((v) => v && setView(v));
  }, []);
  useEffect(() => {
    setView(playView(landscape));
  }, [landscape]);

  // ── The loop ──
  const stop = useCallback(() => {
    const L = live.current;
    if (L.raf) cancelAnimationFrame(L.raf);
    L.raf = null;
  }, []);
  useEffect(() => stop, [stop]);

  const finish = useCallback((A) => {
    const L = live.current, done = L.done;
    if (!done) return;
    L.done = null;
    stop();
    clearHands(H.current);
    if (!L.settled) {
      L.settled = true;
      L.onResult?.(A);
    }
    setTimeout(() => {
      setRun(null);
      setHud(null);
      setNote(null);
      done(A);
    }, 60);
  }, [stop]);

  /** Where a spot of the pitch (attack frame) is on the screen. */
  const point = useCallback((u, v, z = 0) => {
    const L = live.current;
    if (L.flat) return flatPoint(L.box, u, v, z);
    const w = toWorld(L.A, u, v);
    return project(w.x, w.y, z);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** The ring: round him and the ball, and what a pull in it would do. */
  const ringNow = (A) => {
    const L = live.current, h = A.heroP, b = A.ball, dead = A.phase === "aim", with1 = b.owner === h.id && !h.gk;
    const u = dead ? A.spot.u : with1 ? (h.u + b.u) / 2 : h.u, v = dead ? A.spot.v : with1 ? (h.v + b.v) / 2 : h.v;
    const p = point(u, v, dead ? 0.1 : 0.9), c = L.ring || (L.ring = { cx: L.width / 2, cy: L.height * 0.6 });
    if (p) {
      // (never off the screen, however far the camera is behind)
      const x = Math.max(24, Math.min(L.width - 24, p[0])), y = Math.max(24, Math.min(L.height - 24, p[1]));
      const k = L.ringSet ? 0.45 : 1;
      c.cx += (x - c.cx) * k;
      c.cy += (y - c.cy) * k;
      L.ringSet = true;
    }
    c.job = jobOf(A);
    c.toPitch = screenToPitch((a, d) => point(a, d, 0), u, v);
    return c;
  };

  /** Everything drawn over the picture. */
  const marks = (A, c) => {
    const L = live.current, h = A.heroP, b = A.ball, W = L.width, Hh = L.height, G = H.current, out = { ring: { x: c.cx, y: c.cy, job: c.job } };
    out.hero = L.flat || !L.run ? point(h.u, h.v, 2.1) : null;
    out.own = b.owner === h.id;
    if (!A.result && (G.mode === "pull" || G.look)) {
      const p = G.look ? { ...G.look } : pullOf(G, c), way = G.look || pointed(p, c);
      out.pull = G.look ? null : { ax: G.keyPull ? c.cx : G.ax, ay: G.keyPull ? c.cy : G.ay, x: G.keyPull ? c.cx - p.dx * p.power * G.R : G.x, y: G.keyPull ? c.cy - p.dy * p.power * G.R : G.y, power: p.power, dx: p.dx, dy: p.dy };
      if ((c.job === "ball" || c.job === "dead") && (p.power >= 0.09 || G.look)) {
        const it = intent(A, way.du, way.dv, p.power), s = G.look?.spot || { sx: 0, sy: 0 }, pts = kickLine(A, it, s.sx, s.sy);
        out.label = it.label;
        out.dots = pts.map((q) => point(q.u, q.v, q.z)).filter(Boolean);
        out.end = pts.end ? point(pts.end.u, pts.end.v, pts.end.z) : null;
        out.shotAt = it.type === "shot";
        out.mate = it.q ? point(it.q.u, it.q.v, 2.2) : null;
        if (G.look) out.look = { spot: G.look.spot, label: it.label, words: strikeWords(G.look.spot, it.type), left: Math.max(0, 1 - (now() - G.look.t0) / LOOK_MS) };
      } else if (PULLS[c.job] && p.power >= 0.09) out.label = PULLS[c.job](p.power);
    }
    if (A.phase === "live" && !A.result) {
      if (b.drop && b.z > 0.4) {
        const d = point(b.drop.u, b.drop.v, 0);
        if (d) out.drop = { x: d[0], y: d[1], t: Math.max(0, Math.min(1, (b.drop.t - A.t) / 1.6)) };
      }
      const p = point(b.u, b.v, b.z);
      if (p && (p[0] < 6 || p[0] > W - 6 || p[1] < 6 || p[1] > Hh - 6)) {
        const cx = W / 2, cy = Hh / 2, a = Math.atan2(p[1] - cy, p[0] - cx), k = Math.min((W / 2 - 24) / Math.abs(Math.cos(a) || 1e-6), (Hh / 2 - 24) / Math.abs(Math.sin(a) || 1e-6));
        out.off = { x: cx + Math.cos(a) * k, y: cy + Math.sin(a) * k, a };
      }
      const f = 3.2 + (A.h.composure || 60) / 40;
      out.focus = A.focus != null && A.focus < f - 0.05 ? A.focus / f : null;
    }
    if (A.props) out.props = A.props.map((p) => propAt(A, p, point)).filter(Boolean);
    if (A.tally) out.tally = { good: A.tally.good, of: A.tally.of, clock: A.tally.clock ?? null, left: A.tally.left ?? null, last: A.tally.last && A.t - A.tally.last.t < 0.7 ? A.tally.last.ok : null };
    out.wait = L.wait > 0;
    out.energy = A.energy;
    return out;
  };

  const tick = useCallback((t) => {
    const L = live.current, A = L.A;
    L.raf = requestAnimationFrame(tick);
    if (!A) return;
    const dt = Math.min(0.05, Math.max(0.001, (t - (L.last || t)) / 1000));
    L.last = t;
    const refs = S();
    if (L.flat) L.box = { w: L.width, h: L.height, u: L.box ? L.box.u + ((A.ball.u * 0.5 + A.heroP.u * 0.5) - L.box.u) * 0.16 : A.heroP.u, A, n: (L.box?.n || 0) + 1 };
    const c = ringNow(A);
    if (L.wait > 0) L.wait -= dt;
    else stepArcade(A, dt, readHands(H.current, now(), c));
    writeRefs(A, refs);
    const spot = A.spot ? toWorld(A, A.spot.u, A.spot.v) : null;
    refs.focusRef.current = { id: A.heroP.id, hero: refs.posRef.current[A.heroP.id], spot, corner: A.kind === "corner", dir: A.dir, middle: A.middle ? toWorld(A, A.middle.u, A.middle.v) : null };
    if (!L.flat) draw(dt, L.wait > 0 ? 0.001 : A.slow || 1);
    if (A.result && !L.settled) {
      L.settled = true;
      clearHands(H.current);
      setNote(L.onResult?.(A) || null);
    }
    L.beat = (L.beat || 0) + dt;
    if (L.beat > 0.028) {
      L.beat = 0;
      setHud(marks(A, c));
    }
    if (arcadeDone(A)) finish(A);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(ref, () => ({
    begin(A, { roster = {}, home: hs, away: as, formations, onResult } = {}) {
      const L = live.current, refs = S();
      stop();
      clearHands(H.current);
      const ours = A.usKey === "home" ? A.dir : -A.dir;
      if (!host()) refs.ctxRef.current = { onPitch: { home: hs, away: as }, dirs: { home: ours, away: -ours }, roster, formations };
      refs.posRef.current = {};
      refs.yard = !!A.drill;
      refs.playRef.current = null;
      writeRefs(A, refs);
      Object.assign(L, { A, settled: false, onResult, last: 0, beat: 1, box: null, ring: null, ringSet: false, wait: isDead(A.kind) ? 0.35 : A.drill ? 0.8 : READY });
      setNote(null);
      setRun({ A, kind: A.kind });
      onCamera?.(cameraFor(A.kind, playView(landscape), drillCam(A)));
      cut();
      return new Promise((done) => {
        L.done = done;
        L.raf = requestAnimationFrame(tick);
      });
    },
    busy: () => !!live.current.done,
  }), [tick, stop, landscape, onCamera]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The finger ──
  const ready = () => live.current.A && !live.current.A.result && live.current.wait <= 0.45 && live.current.ring?.toPitch;
  const start = (key, x, y) => ready() && handDown(H.current, key, x, y, now(), live.current.ring, live.current.box3);
  const move = (key, x, y) => ready() && handMove(H.current, key, x, y, live.current.ring, live.current.box3);
  const up = (key) => (ready() ? handUp(H.current, key, now(), live.current.ring) : clearHands(H.current));
  const each = (fn) => (e) => {
    const n = e.nativeEvent, list = n.changedTouches?.length ? n.changedTouches : [n];
    for (let i = 0; i < list.length; i++) fn(`t${list[i].identifier ?? 0}`, (list[i].pageX ?? 0) - at.current.x, (list[i].pageY ?? 0) - at.current.y);
    if (Platform.OS === "web") e.preventDefault?.();
  };
  const measure = () => surface.current?.measureInWindow?.((x, y) => (at.current = { x: x || 0, y: y || 0 }));
  const mouse = Platform.OS === "web" ? {
    onMouseDown: (e) => start("mouse", e.nativeEvent.pageX - at.current.x, e.nativeEvent.pageY - at.current.y),
    onMouseMove: (e) => move("mouse", e.nativeEvent.pageX - at.current.x, e.nativeEvent.pageY - at.current.y),
    onMouseUp: () => up("mouse"),
    onMouseLeave: () => up("mouse"),
  } : null;
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !window.addEventListener || !run) return undefined;
    const down = (e) => ready() && (e.repeat ? e.key === " " : keyDown(H.current, e.key.toLowerCase(), now(), live.current.ring)) && e.preventDefault?.();
    const lift = (e) => live.current.ring?.toPitch && keyUp(H.current, e.key.toLowerCase(), now(), live.current.ring);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", lift);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", lift);
    };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const A = run?.A, kind = run?.kind, off = !visible || !run;
  const switchView = () => {
    const v = (view || playView(landscape)) === "play" ? "behind" : "play";
    savePlayView(v);
    setView(v);
    onCamera?.(cameraFor(kind, v));
    cut();
  };
  const isFlat = live.current.flat;
  return (
    <View testID="arcade-stage" style={[StyleSheet.absoluteFill, !pitch && { backgroundColor: "#0B0F14" }, off && { opacity: 0 }]} pointerEvents={off ? "none" : "auto"}>
      {isFlat ? (
        run ? <FlatPitch box={live.current.box} kits={kits} heroId={A.heroP?.id} beat={hud} /> : null
      ) : pitch ? null : (
        <Match3DView ref={view3d} width={width} height={height} look={look} clubName={clubName} homeColor={kits.home} awayColor={kits.away} homeKit={kits.homeKit} awayKit={kits.awayKit} camera={camera} star={run ? A.heroP?.id : null} conditions={conditions} minute={minute} score={score} standNames={standNames} gone={gone} onFail={() => setFlat(true)} />
      )}
      {run && hud ? <Marks hud={hud} R={R} flat={isFlat} box={box} /> : null}
      {run ? (
        <View
          ref={surface}
          testID="arcade-touch"
          style={StyleSheet.absoluteFill}
          onLayout={measure}
          onStartShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onTouchStart={each(start)}
          onTouchMove={each(move)}
          onTouchEnd={each(up)}
          onTouchCancel={each(up)}
          {...mouse}
        />
      ) : null}
      {run ? (
        <View pointerEvents="box-none" style={[styles.top, { top: topPad, justifyContent: "space-between", paddingLeft: 12 + (landscape ? edge.left : 0), paddingRight: 12 + (landscape ? edge.right : 0) }]}>
          <View style={styles.titleBox} pointerEvents="none">
            <Text asWritten style={styles.title} numberOfLines={1}>{A.def.title}</Text>
            {hud?.wait || A.phase === "aim" ? <Text asWritten style={styles.tip} numberOfLines={3}>{A.def.tip}</Text> : null}
            <Energy value={hud?.energy ?? A.energy} />
          </View>
          {hud?.tally ? (
            <View style={styles.tally} pointerEvents="none" testID="arcade-tally">
              <Text asWritten style={[styles.tallyText, hud.tally.last != null && { color: hud.tally.last ? "#22C55E" : "#F0526B" }]}>{hud.tally.good}/{hud.tally.of}</Text>
              {hud.tally.clock != null || hud.tally.left != null ? <Text asWritten style={styles.tallyTime}>{(hud.tally.clock ?? hud.tally.left).toFixed(1)}s</Text> : null}
            </View>
          ) : null}
          {!isDead(kind) && !isKeeperKind(kind) && !drillCam(A) ? (
            <TouchableOpacity testID="arcade-view" style={styles.round} onPress={switchView} accessibilityLabel="Change the camera">
              <Ionicons asWritten name="videocam" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {note ? (
        <View pointerEvents="none" style={styles.noteWrap} testID="arcade-note">
          <Text asWritten style={[styles.noteTitle, { color: TONE[note.tone] || "#FFFFFF" }]} adjustsFontSizeToFit numberOfLines={1}>{note.title}</Text>
          {note.text ? <Text asWritten style={styles.noteText} numberOfLines={2}>{note.text.replace(/^(GOAL|PENALTY|SAVED|MISSED)! /, "")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
});

const STATE = { good: "#22C55E", bad: "#F0526B", next: GOLD };
/** Something marked on the grass for a drill → what to draw where. */
function propAt(A, p, point) {
  if (p.type === "man") {
    const m = A.byId[p.id], a = m && point(m.u, m.v, 0), b = m && point(m.u, m.v, 2.1);
    return a && b ? { ...p, x: a[0], y: a[1], r: Math.max(13, Math.abs(a[1] - b[1]) * 0.45) } : null;
  }
  if (p.type === "gate") {
    const a = point(p.u, p.v - p.w / 2, 0), b = point(p.u, p.v + p.w / 2, 0), t = point(p.u, p.v, 1.1), g = point(p.u, p.v, 0);
    return a && b && t && g ? { type: "gate", state: p.state, a, b, h: Math.max(7, Math.abs(g[1] - t[1])) } : null;
  }
  if (p.type === "line") {
    const pts = Array.from({ length: 15 }, (_, i) => point(p.u, p.v0 + ((p.v1 - p.v0) * i) / 14, 0)).filter(Boolean);
    return pts.length > 1 ? { type: "line", pts } : null;
  }
  const c = point(p.u, p.v, 0), e = point(p.u, p.v + p.r, 0), n = point(p.u + p.r, p.v, 0);
  return c && e && n ? { type: "zone", state: p.state, x: c[0], y: c[1], rx: Math.max(8, Math.hypot(e[0] - c[0], n[0] - c[0])), ry: Math.max(4, Math.hypot(e[1] - c[1], n[1] - c[1])) } : null;
}
/** Gates, circles and rings of a drill. */
const Props = ({ list }) => list.map((p, i) => {
  const c = STATE[p.state] || "rgba(255,255,255,0.85)";
  if (p.type === "man") return <View key={i} style={{ position: "absolute", left: p.x - p.r, top: p.y - p.r, width: p.r * 2, height: p.r * 2, borderRadius: p.r, transform: [{ scaleY: 0.5 }], borderWidth: p.gold ? 4 : 2, borderColor: p.gold ? GOLD : "rgba(255,255,255,0.8)", backgroundColor: p.gold ? "rgba(255,201,40,0.28)" : "transparent" }} />;
  if (p.type === "zone") return <View key={i} style={{ position: "absolute", left: p.x - p.rx, top: p.y - p.rx, width: p.rx * 2, height: p.rx * 2, borderRadius: p.rx, borderWidth: 4, borderColor: c, backgroundColor: "rgba(255,201,40,0.2)", transform: [{ scaleY: Math.min(1, p.ry / p.rx) }] }} />;
  if (p.type === "line") return p.pts.map((q, k) => <View key={`${i}-${k}`} style={{ position: "absolute", left: q[0] - 5, top: q[1] - 2, width: 10, height: 4, borderRadius: 2, backgroundColor: GOLD }} />);
  const w = p.h * 0.62;
  return [p.a, p.b].map((q, k) => (
    <View key={`${i}-${k}`} style={{ position: "absolute", left: q[0] - w / 2, top: q[1] - p.h, width: 0, height: 0, borderLeftWidth: w / 2, borderRightWidth: w / 2, borderBottomWidth: p.h, borderLeftColor: "transparent", borderRightColor: "transparent", borderBottomColor: p.state ? c : "#FF7A1A" }} />
  ));
});

/** What's left in his legs. */
export const Energy = memo(function Energy({ value }) {
  const v = Math.round(value ?? 100), c = v > 65 ? "#22C55E" : v > 45 ? "#FFC94A" : "#F0526B";
  return (
    <View style={styles.energy} testID="arcade-energy">
      <Ionicons asWritten name="flash" size={11} color={c} />
      <View style={styles.energyTrack}><View style={{ width: `${v}%`, height: 5, borderRadius: 3, backgroundColor: c }} /></View>
      <Text asWritten style={styles.energyText}>{v}%</Text>
    </View>
  );
});

const powerColor = (p) => (p > 0.86 ? "#F0526B" : p > 0.55 ? "#FF9F43" : "#22C55E");

/** The ring and the sling, the line of the kick, where a cross comes down, the ball when it's out of the picture. */
const Marks = memo(function Marks({ hud, R, flat, box }) {
  const { ring, pull, dots, end, off, drop, look, label, hero, mate, focus } = hud, on = !!pull;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {hud.props && !look ? <Props list={hud.props} /> : null}
      {drop ? (
        <>
          <View style={[styles.drop, { left: drop.x - 17 - drop.t * 20, top: drop.y - 9 - drop.t * 11, width: 34 + drop.t * 40, height: 18 + drop.t * 22, borderRadius: 40 }]} />
          <View style={[styles.dropDot, { left: drop.x - 6, top: drop.y - 4 }]} />
        </>
      ) : null}
      {!look ? (
        <>
          <View testID="arcade-ring" style={[styles.ring, { left: ring.x - R, top: ring.y - R, width: R * 2, height: R * 2, borderRadius: R }, on && { borderColor: powerColor(pull.power), backgroundColor: "rgba(10,14,20,0.18)" }]} />
          {on ? <View style={{ position: "absolute", left: ring.x - R * pull.power, top: ring.y - R * pull.power, width: R * 2 * pull.power, height: R * 2 * pull.power, borderRadius: R, backgroundColor: powerColor(pull.power), opacity: 0.22 }} /> : null}
          {focus != null ? <View style={[styles.focus, { left: ring.x - 36, top: ring.y + R + 8 }]}><View style={{ width: `${Math.round(focus * 100)}%`, height: 4, borderRadius: 2, backgroundColor: "#4DA3FF" }} /></View> : null}
        </>
      ) : null}
      {pull ? <Sling p={pull} /> : null}
      {mate ? <View style={[styles.mate, { left: mate[0] - 6, top: mate[1] - 13 }]} /> : null}
      {(dots || []).map((p, i) => (
        <View key={i} style={[styles.dot, { left: p[0] - 3.5, top: p[1] - 3.5, opacity: 0.98 - (i / dots.length) * 0.4 }]} />
      ))}
      {end ? <View style={[styles.target, { left: end[0] - 12, top: end[1] - 12 }]} /> : null}
      {label && !look ? <Text asWritten style={[styles.label, { left: ring.x - 110, top: Math.max(100, ring.y - R - 28) }]} numberOfLines={1}>{label}</Text> : null}
      {flat && hero && !look ? <HeroStar x={hero[0]} y={hero[1]} size={17} /> : null}
      {off ? (
        <View style={{ position: "absolute", left: off.x - 11, top: off.y - 11, width: 22, height: 22, alignItems: "center", justifyContent: "center", transform: [{ rotate: `${off.a}rad` }] }}>
          <Ionicons asWritten name="caret-forward" size={22} color="#FFFFFF" />
        </View>
      ) : null}
      {look ? <BallView box={box} {...look} /> : null}
    </View>
  );
});
/** From where the finger came in to where it is. */
function Sling({ p }) {
  const len = Math.hypot(p.x - p.ax, p.y - p.ay), a = Math.atan2(p.y - p.ay, p.x - p.ax);
  return (
    <>
      <View style={{ position: "absolute", left: (p.x + p.ax) / 2 - len / 2, top: (p.y + p.ay) / 2 - 2, width: len, height: 4, borderRadius: 2, backgroundColor: powerColor(p.power), transform: [{ rotate: `${a}rad` }] }} />
      <View style={[styles.anchor, { left: p.ax - 8, top: p.ay - 8 }]} />
      <View style={[styles.thumb, { left: p.x - 21, top: p.y - 21, borderColor: powerColor(p.power) }]} />
    </>
  );
}

const styles = trackStyles({
  top: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "flex-start", gap: 8 },
  titleBox: { flexShrink: 1, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(10,14,20,0.5)" },
  title: { color: "#FFFFFF", fontSize: 17, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  tip: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700", marginTop: 2, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  tally: { alignItems: "center", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10, backgroundColor: "rgba(10,14,20,0.6)" },
  tallyText: { color: "#FFFFFF", fontSize: 20, fontWeight: "900", fontVariant: ["tabular-nums"] },
  tallyTime: { color: GOLD, fontSize: 12.5, fontWeight: "900", fontVariant: ["tabular-nums"] },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(10,14,20,0.6)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  energy: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4, alignSelf: "flex-start", height: 14 },
  energyTrack: { width: 70, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.22)", overflow: "hidden" },
  energyText: { color: "#FFFFFF", fontSize: 10.5, fontWeight: "900", fontVariant: ["tabular-nums"] },
  ring: { position: "absolute", borderWidth: 3, borderColor: "rgba(255,255,255,0.62)" },
  focus: { position: "absolute", width: 72, height: 4, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.5)", overflow: "hidden" },
  anchor: { position: "absolute", width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: "#FFFFFF" },
  thumb: { position: "absolute", width: 42, height: 42, borderRadius: 21, borderWidth: 3, backgroundColor: "rgba(255,255,255,0.3)" },
  mate: { position: "absolute", width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 9, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#FFFFFF" },
  dot: { position: "absolute", width: 7, height: 7, borderRadius: 4, backgroundColor: "#FFFFFF" },
  target: { position: "absolute", width: 24, height: 24, borderRadius: 12, borderWidth: 3, borderColor: GOLD },
  label: { position: "absolute", width: 220, textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  drop: { position: "absolute", borderWidth: 2.5, borderColor: GOLD },
  dropDot: { position: "absolute", width: 12, height: 8, borderRadius: 6, backgroundColor: GOLD },
  noteWrap: { position: "absolute", left: 20, right: 20, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  noteTitle: { fontSize: 40, fontWeight: "900", textAlign: "center", textShadowColor: "rgba(0,0,0,0.85)", textShadowRadius: 10, textShadowOffset: { width: 0, height: 2 } },
  noteText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", textAlign: "center", marginTop: 4, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
});

export default memo(ArcadeStage);
