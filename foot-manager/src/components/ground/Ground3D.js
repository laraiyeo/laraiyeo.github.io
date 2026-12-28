/**
 * Ground3D — the club ground in real 3D (world3d/groundView.js on an expo-gl view).
 * Takes the same props as the drawn map (GroundMap.js), which it stands in for,
 * and measures places in that map's units (a plot is 10); 3D works in metres.
 *
 *   • one finger moves about, two fingers zoom, turn and tilt, a tap picks;
 *   • the buttons do the same one-handed (Rotate comes from the screen);
 *   • a card on another screen (interactive={false}) turns slowly on its own
 *     for a while, then rests;
 *   • nothing is drawn while the screen isn't the one showing, and a still
 *     ground is drawn at half the frame rate of a moving one.
 *
 * If the graphics can't start (`onFail`), the drawn map takes over.
 */
import React, { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { View, PanResponder, TouchableOpacity, StyleSheet, Platform, Text, ActivityIndicator, AppState } from "react-native";
import { NavigationContext } from "@react-navigation/native";
import Svg, { Polygon, Circle, Text as SvgText } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { trackStyles } from "../../styles/theme";
import { STAND_DEFS } from "../../utils/groundBuilder";
import { viewDirection } from "./scene";
import { GroundView, azForRot, MAX_EL, worksOf } from "../world3d/groundView";
import { glView, LOW, SHARPNESS, SOFTEN, world3DReady } from "../world3d/glView";
import { weatherOf } from "../world3d/match3d";

export const ground3DReady = world3DReady;

const metres = (u) => (u - 45) * 7;
const BASE = 770, BASE_STADIUM = 385; // how many metres off the camera starts at zoom 1
const TILTS = [0.62, 1.05, MAX_EL, 0.24];
const CARD_MS = 40000; // a preview card moves this long, then rests

/** Shortest way from angle a to b. */
const turnTo = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d;
};

/** Is this screen the one showing (and the app in front)? */
function useShowing() {
  const nav = useContext(NavigationContext);
  const [focused, setFocused] = useState(true);
  const [active, setActive] = useState(true);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active" || s === "inactive"));
    if (!nav?.addListener) return () => sub.remove();
    setFocused(nav.isFocused ? nav.isFocused() : true);
    const a = nav.addListener("focus", () => setFocused(true));
    const b = nav.addListener("blur", () => setFocused(false));
    return () => {
      sub.remove();
      a();
      b();
    };
  }, [nav]);
  return focused && active;
}

function Ground3D({
  stadium, ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition, lux, crowd = false, night = false, rot = 0,
  selected, plan = false, onPick, height = 360, width, interactive = true, onlyStadium = false, standNames, initialZoom = 1.5, controls = true, focus, testID, onGesture,
  compass, clubName, contracts, placing = false, weather, view, onFail,
}) {
  const View3D = glView();
  const showing = useShowing();
  const [box, setBox] = useState({ w: width || 0, h: height });
  const [ready, setReady] = useState(false);
  const [moved, setMoved] = useState(false);
  const [touched, setTouched] = useState(false); // the hint goes after the first touch
  const [az, setAz] = useState(azForRot(rot));
  const eng = useRef(null);
  const gl = useRef(null);
  const wrap = useRef(null);
  const page = useRef({ x: 0, y: 0 });
  const g = useRef({ on: false });
  const live = useRef({});
  // A phone's canvas keeps the size it was made with: turned on its side, it is made again
  const [canvas, setCanvas] = useState(0);
  const made = useRef(null); // the size of the one in use
  const keep = useRef(null); // where the camera was, for the next one
  const base = onlyStadium ? BASE_STADIUM : BASE;
  const showCompass = compass ?? (interactive && controls && !onlyStadium);

  const inputs = useMemo(
    () => ({ stadium, ground: onlyStadium ? null : ground, teamColor: teamColor || teamColors?.[0], teamColors, boardColors, ledBoards, pitchCondition: pitchCondition == null ? undefined : Math.round(pitchCondition), lux, crowd: crowd === true ? 0.9 : crowd || 0, clubName, onlyStadium }),
    [stadium, ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition, lux, crowd, clubName, onlyStadium],
  );
  // The old ground stays up (and the screen responsive) while a changed one is built
  const dInputs = useDeferredValue(inputs);
  live.current = { inputs: dInputs, night, plan, placing, selected, ground, stadium, contracts, onlyStadium, showing, interactive, onFail, weather, box };

  const overlay = (e) => {
    const p = live.current;
    e.setOverlay({
      plots: (p.plan || p.placing) && !p.onlyStadium ? p.ground?.plots : null,
      placing: p.placing,
      selected: p.selected,
      works: p.interactive && !p.onlyStadium ? worksOf(p.stadium, p.ground, p.contracts) : [],
    });
  };
  const shown = useRef(null);
  const showScene = (e, animate) => {
    const inp = live.current.inputs;
    if (shown.current?.e === e && shown.current.inp === inp) return;
    e.setScene(inp, { animate });
    shown.current = { e, inp };
  };

  // Where the camera should be for the props: focused on something, or the whole ground
  const framing = () => (focus ? { x: metres(focus.x), z: metres(focus.y), dist: base / (focus.zoom || 2.4) } : { x: 0, z: 0, dist: base / Math.max(0.6, initialZoom * 0.92) });
  const setWeather = (e) => {
    const kind = live.current.weather;
    const w = kind && kind !== "clear" ? weatherOf({ weather: kind }, 0) : null;
    e.setWeather(w ? { cloud: w.light.cloud, fog: w.light.fog, fx: w.fx } : null);
  };

  const letGo = () => {
    try {
      eng.current?.destroy();
    } catch (e) {
      // its canvas went first
    }
    eng.current = null;
  };
  const onContext = (ctx) => {
    try {
      letGo();
      const e = new GroundView(ctx, { onlyStadium, low: LOW || !interactive, soften: SOFTEN, finer: interactive ? 1.3 : 1 });
      gl.current = ctx;
      showScene(e, false);
      e.setNight(live.current.night, true);
      setWeather(e);
      e.setGoal({ az: azForRot(rot), el: onlyStadium ? 0.55 : TILTS[0], ...framing(), ...view, ...keep.current }, true);
      keep.current = null;
      overlay(e);
      eng.current = e;
      made.current = { ...live.current.box };
      setReady(true);
    } catch (err) {
      if (__DEV__) console.warn("3D ground:", err?.message);
      eng.current = null;
      live.current.onFail?.();
    }
  };
  useEffect(() => letGo, []);

  // Turned or resized (not on the web, where the canvas follows its size)
  const stale = Platform.OS !== "web" && ready && made.current?.w > 0 && box.w > 0 && (Math.abs(made.current.w - box.w) > 2 || Math.abs(made.current.h - box.h) > 2);
  useEffect(() => {
    if (ready && made.current && !made.current.w) made.current = { ...box };
    if (!stale) return undefined;
    // (once the size has settled: a rotation reports a few on its way)
    const id = setTimeout(() => {
      const c = eng.current?.goal;
      keep.current = c ? { x: c.x, z: c.z, dist: c.dist, az: c.az, el: c.el } : null;
      letGo();
      gl.current = null;
      setReady(false);
      setCanvas((n) => n + 1);
    }, 220);
    return () => clearTimeout(id);
  }, [stale, box.w, box.h]);

  // Props that change the picture
  useEffect(() => {
    if (eng.current) {
      showScene(eng.current, true);
      overlay(eng.current);
    }
  }, [dInputs]);
  useEffect(() => {
    if (eng.current) overlay(eng.current);
  }, [plan, placing, selected?.kind, selected?.id, ground, stadium, contracts]);
  useEffect(() => eng.current?.setNight(night), [night]);
  useEffect(() => {
    if (eng.current) setWeather(eng.current);
  }, [weather]);
  // A builder's tab asks for its own angle: { x, z, dist, az, el } in metres and radians
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    if (!eng.current || !view) return;
    eng.current.setGoal({ ...view, ...(view.az == null ? null : { az: turnTo(eng.current.goal.az, view.az) }) });
    setMoved(true);
  }, [view]);
  const firstRot = useRef(rot);
  useEffect(() => {
    if (!eng.current || firstRot.current === rot) return;
    const d = (((rot - firstRot.current) % 4) + 4) % 4;
    firstRot.current = rot;
    eng.current.turn((d === 3 ? 1 : -d) * (Math.PI / 2), 0, false);
  }, [rot]);
  const firstFocus = useRef(true);
  useEffect(() => {
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    if (!eng.current || !focus) return;
    eng.current.setGoal(framing());
    setMoved(true);
  }, [focus?.x, focus?.y, focus?.zoom]);

  // The frame loop
  useEffect(() => {
    if (!ready || !showing) return undefined;
    let raf = 0, last = 0, lastAz = 99, stop = false;
    // Frames are only queued here; every so often wait for the queue to see whether
    // the graphics chip keeps up. If not: fewer frames, and a card stops turning
    let n = 0, since = 0, gap = 31, slow = false;
    const keepUp = (ctx) => {
      n++;
      since++;
      if (n !== 2 && since < (slow ? 4 : 15)) return;
      const t = Date.now();
      ctx.getError?.();
      const wait = Date.now() - t;
      slow = wait > 120;
      gap = slow ? Math.min(600, Math.max(60, (wait / since) * 1.5)) : 31;
      since = 0;
    };
    const t0 = Date.now();
    const tick = () => {
      if (stop) return;
      raf = requestAnimationFrame(tick);
      const e = eng.current, ctx = gl.current;
      if (!e || !ctx) return;
      const now = Date.now();
      const dt = Math.min(80, now - (last || now - 16));
      const lively = g.current.on || e.pop || e.moving || !!e.weather?.fx.falling;
      if (last && now - last < (slow ? gap : lively ? 0 : 31)) return;
      const card = !live.current.interactive;
      if (card && slow && shown.current && !lively) {
        if (shown.current.rested) return;
        shown.current.rested = true;
      }
      if (card && now - t0 > CARD_MS && !lively && shown.current?.rested) return;
      if (card) {
        if (!slow && now - t0 < CARD_MS) e.setGoal({ az: e.goal.az + dt * 0.00005 }, false);
        shown.current.rested = slow || now - t0 > CARD_MS;
      }
      last = now;
      try {
        e.advance(dt / 1000);
        e.render(ctx.drawingBufferWidth, ctx.drawingBufferHeight, dt / 1000);
        ctx.endFrameEXP?.();
        keepUp(ctx);
      } catch (err) {
        stop = true;
        live.current.onFail?.();
        return;
      }
      if (showCompass && Math.abs(e.cam.az - lastAz) > 0.03) {
        lastAz = e.cam.az;
        setAz(e.cam.az);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
    };
  }, [ready, showing, showCompass]);

  const measure = () => wrap.current?.measure?.((x, y, w, h, px, py) => (page.current = { x: px, y: py }));
  const responder = useMemo(() => {
    const two = (t) => {
      const dx = t[1].pageX - t[0].pageX, dy = t[1].pageY - t[0].pageY;
      return { d: Math.hypot(dx, dy) || 1, a: Math.atan2(dy, dx), x: (t[0].pageX + t[1].pageX) / 2, y: (t[0].pageY + t[1].pageY) / 2 };
    };
    return PanResponder.create({
      // Take the drag before a parent ScrollView can, and keep it: dragging
      // the ground must never scroll the screen round it.
      onStartShouldSetPanResponder: () => interactive,
      onStartShouldSetPanResponderCapture: () => interactive,
      onMoveShouldSetPanResponder: () => interactive,
      onMoveShouldSetPanResponderCapture: () => interactive,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        onGesture?.(true);
        measure();
        const t = e.nativeEvent.touches || [];
        g.current = { on: true, t0: Date.now(), x0: e.nativeEvent.pageX, y0: e.nativeEvent.pageY, moved: 0, last: [e.nativeEvent.pageX, e.nativeEvent.pageY], pinch: t.length >= 2 ? two(t) : null };
        setTouched(true);
      },
      onPanResponderMove: (e) => {
        const E = eng.current;
        const t = e.nativeEvent.touches || [];
        const s = g.current;
        if (!E || !s.last) return;
        if (t.length >= 2) {
          const p = two(t);
          if (s.pinch) {
            E.zoom(p.d / s.pinch.d);
            let da = p.a - s.pinch.a;
            if (da > Math.PI) da -= Math.PI * 2;
            if (da < -Math.PI) da += Math.PI * 2;
            E.turn(da, (p.y - s.pinch.y) * 0.006);
          }
          s.pinch = p;
          s.moved = 99;
          s.last = null;
          s.last = [p.x, p.y];
          s.wasTwo = true;
          setMoved(true);
          return;
        }
        const x = e.nativeEvent.pageX, y = e.nativeEvent.pageY;
        if (s.wasTwo) {
          // One finger left of a pinch: carry on from where it is
          s.wasTwo = false;
          s.pinch = null;
          s.last = [x, y];
          return;
        }
        s.moved = Math.max(s.moved, Math.hypot(x - s.x0, y - s.y0));
        if (s.moved < 6) return;
        E.pan(x - s.last[0], y - s.last[1], box.h || height);
        s.last = [x, y];
        setMoved(true);
      },
      onPanResponderTerminate: () => {
        g.current.on = false;
        onGesture?.(false);
      },
      onPanResponderRelease: () => {
        const s = g.current;
        s.on = false;
        onGesture?.(false);
        const E = eng.current;
        if (!E || !onPick || s.moved >= 8 || Date.now() - s.t0 > 450 || !box.w) return;
        const hit = E.pick((s.x0 - page.current.x) / box.w, (s.y0 - page.current.y) / box.h);
        if (hit) onPick(hit);
      },
    });
  }, [interactive, onPick, onGesture, box.w, box.h, height]);

  // Mouse on the web: wheel to zoom, right button (or Shift) to turn and tilt
  useEffect(() => {
    if (Platform.OS !== "web" || !interactive) return undefined;
    const el = wrap.current;
    if (!el?.addEventListener) return undefined;
    let drag = null;
    const wheel = (ev) => {
      ev.preventDefault();
      eng.current?.zoom(ev.deltaY < 0 ? 1.12 : 1 / 1.12, false);
      setMoved(true);
    };
    const down = (ev) => {
      if (ev.button !== 2 && !ev.shiftKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      drag = [ev.clientX, ev.clientY];
    };
    const move = (ev) => {
      if (!drag) return;
      ev.stopPropagation();
      eng.current?.turn((ev.clientX - drag[0]) * 0.008, (ev.clientY - drag[1]) * 0.006);
      drag = [ev.clientX, ev.clientY];
      setMoved(true);
    };
    const up = () => (drag = null);
    const menu = (ev) => ev.preventDefault();
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("mousedown", down, true);
    el.addEventListener("contextmenu", menu);
    window.addEventListener("mousemove", move, true);
    window.addEventListener("mouseup", up);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("mousedown", down, true);
      el.removeEventListener("contextmenu", menu);
      window.removeEventListener("mousemove", move, true);
      window.removeEventListener("mouseup", up);
    };
  }, [interactive]);

  const zoomBy = (f) => {
    eng.current?.zoom(f, false);
    setMoved(true);
    setTouched(true);
  };
  const tilt = () => {
    const E = eng.current;
    if (!E) return;
    // The next height after the one nearest to now
    const i = TILTS.reduce((b, t, k) => (Math.abs(t - E.goal.el) < Math.abs(TILTS[b] - E.goal.el) ? k : b), 0);
    E.setGoal({ el: TILTS[(i + 1) % TILTS.length] });
    setMoved(true);
    setTouched(true);
  };
  const recentre = () => {
    const E = eng.current;
    if (!E) return;
    E.setGoal({ x: 0, z: 0, dist: base / Math.max(0.6, initialZoom * 0.92), el: onlyStadium ? 0.55 : TILTS[0], az: turnTo(E.goal.az, azForRot(rot)) });
    setMoved(false);
  };

  // Compass: which way is north on the screen, and the corner we look from
  const dir = viewDirection(Math.round((Math.PI / 4 - az) / (Math.PI / 2)));
  const na = Math.atan2(-Math.sin(az), Math.cos(az));
  const ux = Math.cos(na), uy = Math.sin(na);
  const P = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;
  const nameOf = (k) => standNames?.[k] || STAND_DEFS[k]?.name || k;

  return (
    <View
      ref={wrap}
      testID={testID || "ground-map"}
      style={[styles.wrap, { height, backgroundColor: night ? "#131C36" : "#CFE6F2" }, width ? { width } : null, interactive && Platform.OS === "web" ? WEB_NO_SCROLL : null]}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w > 0 && (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1)) setBox({ w, h });
        measure();
      }}
    >
      <View3D key={canvas} style={CANVAS} pointerEvents="none" msaaSamples={4} onContextCreate={onContext} testID="ground-3d" />
      {(!ready || stale) && (
        <View style={[styles.placeholder, { backgroundColor: night ? "#131C36" : "#CFE6F2" }]} pointerEvents="none">
          <ActivityIndicator size="small" color={night ? "#FFFFFF" : "#2B4A66"} />
        </View>
      )}
      {/* Dragging and tapping the ground: behind the buttons, or it would take their touches */}
      {interactive && <View style={StyleSheet.absoluteFill} collapsable={false} testID="map-surface" {...responder.panHandlers} />}
      {showCompass && (
        <View style={styles.compass} pointerEvents="none" testID="map-compass">
          <Svg width={30} height={30}>
            <Circle cx={15} cy={15} r={14} fill="rgba(17,17,17,0.72)" stroke="rgba(255,255,255,0.3)" strokeWidth={0.8} />
            <Polygon points={[P(15 + ux * 7, 15 + uy * 7), P(15 - uy * 2.6, 15 + ux * 2.6), P(15 + uy * 2.6, 15 - ux * 2.6)].join(" ")} fill="#FF5C7A" />
            <Polygon points={[P(15 - ux * 7, 15 - uy * 7), P(15 - uy * 2.6, 15 + ux * 2.6), P(15 + uy * 2.6, 15 - ux * 2.6)].join(" ")} fill="#E6ECF5" />
            <SvgText x={15 + ux * 11.2} y={15 + uy * 11.2 + 2.6} fontSize={7} fontWeight="bold" fill="#FFFFFF" textAnchor="middle">N</SvgText>
          </Svg>
          <View style={styles.dirBox}>
            {touched ? (
              <>
                <Text asWritten style={styles.dirText} numberOfLines={1}>Viewing from: {dir.from}</Text>
                <Text asWritten style={styles.dirSub} numberOfLines={1}>Nearest: {nameOf(dir.near[0])} · {nameOf(dir.near[1])}</Text>
              </>
            ) : (
              <>
                <Text asWritten style={styles.dirText} numberOfLines={1}>Drag to move · pinch to zoom</Text>
                <Text asWritten style={styles.dirSub} numberOfLines={1}>Twist two fingers to turn, slide them to tilt</Text>
              </>
            )}
          </View>
        </View>
      )}
      {interactive && controls && (
        <View style={styles.zoomCol} pointerEvents="box-none">
          {[
            ["cube-outline", tilt, "map-tilt", "Change the camera height", false],
            ["add", () => zoomBy(1.35), "map-zoom-in", "Zoom in", false],
            ["remove", () => zoomBy(1 / 1.35), "map-zoom-out", "Zoom out", false],
            ["locate", recentre, "map-recenter", moved ? "Re-centre on the ground" : "Already centred", !moved],
          ].map(([icon, fn, id, label, off]) => (
            <TouchableOpacity key={id} style={[styles.zoomBtn, off && { opacity: 0.4 }]} onPress={fn} disabled={off} testID={id} accessibilityLabel={label}>
              <Ionicons asWritten name={icon} size={17} color="#fff" />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

export default React.memo(Ground3D);

// Drawn a little smaller than the screen on very sharp phones, then stretched to fit.
const CANVAS = SHARPNESS === 1 ? StyleSheet.absoluteFill : { position: "absolute", left: `${(1 - SHARPNESS) * 50}%`, top: `${(1 - SHARPNESS) * 50}%`, width: `${SHARPNESS * 100}%`, height: `${SHARPNESS * 100}%`, transform: [{ scale: 1 / SHARPNESS }] };

// Web: stop touch-drags on the ground from scrolling or zooming the page.
const WEB_NO_SCROLL = { touchAction: "none", overscrollBehavior: "contain", userSelect: "none", cursor: "grab" };

const styles = trackStyles({
  wrap: { width: "100%", overflow: "hidden", borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.12)" },
  placeholder: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  zoomCol: { position: "absolute", right: 8, bottom: 8, gap: 6 },
  zoomBtn: { width: 36, height: 36, borderRadius: 11, backgroundColor: "rgba(17,17,17,0.72)", alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)" },
  compass: { position: "absolute", left: 8, bottom: 8, right: 54, flexDirection: "row", alignItems: "center", gap: 6 },
  dirBox: { flexShrink: 1, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: "rgba(17,17,17,0.72)" },
  dirText: { fontSize: 10, fontWeight: "900", color: "#FFFFFF" },
  dirSub: { fontSize: 9, fontWeight: "700", color: "#D5DCE8" },
});
