/**
 * GroundMap — the club ground in 2.5D (Local Hero style).
 *
 * Drag to move around, pinch or use +/− to zoom, rotate a quarter-turn at a
 * time, tap anything (a plot, a stand, a corner) to pick it. The scene is
 * painted once into an SVG and moved with transforms, so panning stays
 * smooth even with a couple of thousand polygons on screen.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Animated, PanResponder, TouchableOpacity, StyleSheet, Platform, Text as RNText } from "react-native";
import Svg, { Polygon, Circle, Defs, RadialGradient, Stop, G, Text as SvgText } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { buildScene, paint, viewBounds, pickAt, tileOutline, areaOutline, standArea, plotCentre, T, rotatePt, project } from "./scene";

const K = 6;

function MapInner({
  stadium, ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition, lux, crowd = false, night = false, rot = 0,
  selected, plan = false, onPick, height = 360, width, interactive = true, onlyStadium = false, standNames, initialZoom = 1.5, controls = true, focus, testID, onGesture,
}) {
  // A known width lets the map draw on the first frame (onLayout can be late or missing inside some parents)
  const [box, setBox] = useState({ w: width || 0, h: height });
  useEffect(() => {
    if (width && width !== box.w) setBox({ w: width, h: height });
  }, [width, height]);
  const v = useMemo(() => viewBounds(K, onlyStadium), [onlyStadium]);
  const view = useMemo(() => ({ k: K, ox: v.ox, oy: v.oy, rot }), [v, rot]);

  const scene = useMemo(
    () => buildScene({ stadium, ground: onlyStadium ? null : ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition, lux, crowd, standNames, onlyStadium }),
    [stadium, ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition, lux, crowd, standNames, onlyStadium],
  );
  const painted = useMemo(() => paint(scene, { ...view, night }), [scene, view, night]);

  const solids = useMemo(
    () => (
      <G>
        {painted.ground.map((p, i) => <Polygon key={`g${i}`} points={p.d} fill={p.fill} fillOpacity={p.opacity ?? 1} />)}
        {painted.solids.map((p, i) => <Polygon key={`s${i}`} points={p.d} fill={p.fill} fillOpacity={p.opacity ?? 1} stroke="rgba(0,0,0,0.14)" strokeWidth={0.4} />)}
      </G>
    ),
    [painted],
  );

  const glow = useMemo(
    () => (night ? painted.lights.map((l, i) => <Circle key={`l${i}`} cx={l.x} cy={l.y} r={l.r * 1.6} fill="url(#lampGlow)" />) : null),
    [night, painted],
  );

  // Plan overlay: plot outlines, prices on land for sale
  const planLayer = useMemo(() => {
    if (!plan || onlyStadium || !ground) return null;
    return (
      <G>
        {ground.plots.map((p) => {
          const owned = p.owned;
          return <Polygon key={`pl${p.id}`} points={tileOutline(p.x, p.y, view)} fill={owned ? (p.building ? "transparent" : "rgba(0,224,138,0.12)") : "rgba(255,92,122,0.14)"} stroke={owned ? "rgba(255,255,255,0.55)" : "rgba(255,92,122,0.7)"} strokeWidth={0.8} strokeDasharray={owned ? "3,3" : undefined} />;
        })}
        {ground.plots.filter((p) => !p.owned).map((p) => {
          const [x, y] = plotCentre(p.x, p.y, view);
          return (
            <SvgText key={`pp${p.id}`} x={x} y={y + 3} fontSize={9} fontWeight="bold" fill="#FFFFFF" stroke="rgba(0,0,0,0.6)" strokeWidth={0.6} textAnchor="middle">
              {p.price >= 1e6 ? `$${(p.price / 1e6).toFixed(1)}M` : `$${Math.round(p.price / 1e3)}K`}
            </SvgText>
          );
        })}
      </G>
    );
  }, [plan, onlyStadium, ground, view]);

  const selLayer = useMemo(() => {
    if (!selected) return null;
    let pts = null;
    if (selected.kind === "plot") {
      const m = /^p(\d+)_(\d+)$/.exec(selected.id || "");
      if (m) pts = tileOutline(+m[1], +m[2], view);
    } else if (selected.kind === "stand" || selected.kind === "corner") {
      const [x0, y0, x1, y1] = standArea(selected.id);
      pts = areaOutline(x0, y0, x1, y1, view);
    }
    return pts ? <Polygon points={pts} fill="rgba(255,214,64,0.16)" stroke="#FFD640" strokeWidth={2} /> : null;
  }, [selected, view]);

  const labels = useMemo(
    () => painted.labels.map((l, i) => (
      <SvgText key={`lb${i}`} x={l.x} y={l.y} fontSize={6} fontWeight="bold" fill={l.color} textAnchor="middle">{l.text}</SvgText>
    )),
    [painted],
  );

  // ── Pan / zoom ──
  const fit = box.w ? Math.min(box.w / v.w, box.h / v.h) : 0.4;
  const scale = useRef(new Animated.Value(fit * initialZoom)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const cur = useRef({ s: fit * initialZoom, x: 0, y: 0 });
  const g = useRef({});
  const wrap = useRef(null);
  const page = useRef({ x: 0, y: 0 });

  const setT = (s, x, y, animate = false) => {
    const lim = (val, size, box) => {
      const m = Math.max(0, (size * s - box) / 2 + box * 0.35);
      return Math.max(-m, Math.min(m, val));
    };
    const ns = Math.max(fit * 0.85, Math.min(fit * 8, s));
    const nx = lim(x, v.w, box.w);
    const ny = lim(y, v.h, box.h);
    cur.current = { s: ns, x: nx, y: ny };
    if (animate) {
      Animated.parallel([
        Animated.timing(scale, { toValue: ns, duration: 220, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(tx, { toValue: nx, duration: 220, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(ty, { toValue: ny, duration: 220, useNativeDriver: Platform.OS !== "web" }),
      ]).start();
    } else {
      scale.setValue(ns);
      tx.setValue(nx);
      ty.setValue(ny);
    }
  };

  // Centre on the stadium (or a focus point) when laid out / when focus changes
  const centreOn = (wx, wy, s, animate) => {
    const [px, py] = project(rotatePt([wx, wy, 0], rot), K, v.ox, v.oy);
    setT(s, -(px - v.w / 2) * s, -(py - v.h / 2) * s, animate);
  };
  useEffect(() => {
    if (!box.w) return;
    centreOn(45, 45, fit * initialZoom, false);
  }, [box.w, box.h]);
  useEffect(() => {
    if (!box.w || !focus) return;
    centreOn(focus.x, focus.y, fit * (focus.zoom || 2.4), true);
  }, [focus?.x, focus?.y, focus?.zoom, rot]);
  useEffect(() => {
    if (box.w) centreOn(45, 45, cur.current.s, false);
  }, [rot]);

  const toCanvas = (pageX, pageY) => {
    const px = pageX - page.current.x - box.w / 2;
    const py = pageY - page.current.y - box.h / 2;
    const { s, x, y } = cur.current;
    return [(px - x) / s + v.w / 2, (py - y) / s + v.h / 2];
  };

  const responder = useMemo(
    () => PanResponder.create({
      // Claim the gesture before a parent ScrollView can, and keep it: dragging
      // the map must move the map, never the screen around it.
      onStartShouldSetPanResponder: () => interactive,
      onStartShouldSetPanResponderCapture: () => interactive,
      onMoveShouldSetPanResponder: () => interactive,
      onMoveShouldSetPanResponderCapture: () => interactive,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderTerminate: () => onGesture?.(false),
      onPanResponderGrant: (e) => {
        onGesture?.(true);
        wrap.current?.measure?.((x, y, w, h, px, py) => (page.current = { x: px, y: py }));
        const t = e.nativeEvent.touches || [];
        g.current = { t0: Date.now(), x0: e.nativeEvent.pageX, y0: e.nativeEvent.pageY, moved: 0, start: { ...cur.current }, dist: t.length >= 2 ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) : 0 };
      },
      onPanResponderMove: (e, gs) => {
        const t = e.nativeEvent.touches || [];
        g.current.moved = Math.max(g.current.moved, Math.hypot(gs.dx, gs.dy));
        if (t.length >= 2) {
          const d = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
          if (!g.current.dist) g.current.dist = d;
          const s = g.current.start.s * (d / g.current.dist);
          setT(s, g.current.start.x * (s / g.current.start.s), g.current.start.y * (s / g.current.start.s));
          g.current.moved = 99;
        } else {
          setT(g.current.start.s, g.current.start.x + gs.dx, g.current.start.y + gs.dy);
        }
      },
      onPanResponderRelease: (e) => {
        onGesture?.(false);
        if (g.current.moved < 8 && Date.now() - g.current.t0 < 450 && onPick) {
          const [cx, cy] = toCanvas(g.current.x0, g.current.y0);
          const pick = pickAt(cx, cy, view);
          if (pick) onPick(pick);
        }
      },
    }),
    [interactive, onPick, onGesture, view, box.w, box.h, fit],
  );

  // Mouse wheel zoom on the web
  useEffect(() => {
    if (Platform.OS !== "web" || !interactive) return undefined;
    const node = wrap.current;
    const el = node && (node instanceof HTMLElement ? node : node._node || node.getNode?.());
    if (!el?.addEventListener) return undefined;
    const onWheel = (ev) => {
      ev.preventDefault();
      const s = cur.current.s * (ev.deltaY < 0 ? 1.12 : 1 / 1.12);
      setT(s, cur.current.x * (s / cur.current.s), cur.current.y * (s / cur.current.s));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [interactive, box.w, fit]);

  const zoomBy = (f) => {
    const s = cur.current.s * f;
    setT(s, cur.current.x * (s / cur.current.s), cur.current.y * (s / cur.current.s), true);
  };

  return (
    <View
      ref={wrap}
      testID={testID || "ground-map"}
      style={[styles.wrap, { height, backgroundColor: night ? "#0A1226" : "#A9D8F0" }, width ? { width } : null, interactive && Platform.OS === "web" ? WEB_NO_SCROLL : null]}
      onLayout={(e) => {
        const { width: w, height: hh } = e.nativeEvent.layout;
        if (w > 0 && (Math.abs(w - box.w) > 1 || Math.abs(hh - box.h) > 1)) setBox({ w, h: hh });
        wrap.current?.measure?.((x, y, ww, h2, px, py) => (page.current = { x: px, y: py }));
      }}
      {...(interactive ? responder.panHandlers : {})}
    >
      {box.w > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{ position: "absolute", width: v.w, height: v.h, left: (box.w - v.w) / 2, top: (box.h - v.h) / 2, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}
        >
          <Svg width={v.w} height={v.h}>
            <Defs>
              <RadialGradient id="lampGlow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#FFF6CC" stopOpacity="0.55" />
                <Stop offset="1" stopColor="#FFF6CC" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            {solids}
            {planLayer}
            {selLayer}
            {labels}
            {glow}
          </Svg>
        </Animated.View>
      )}
      {interactive && controls && (
        <View style={styles.zoomCol} pointerEvents="box-none">
          <TouchableOpacity style={styles.zoomBtn} onPress={() => zoomBy(1.3)} testID="map-zoom-in">
            <Ionicons name="add" size={18} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.zoomBtn} onPress={() => zoomBy(1 / 1.3)} testID="map-zoom-out">
            <Ionicons name="remove" size={18} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.zoomBtn} onPress={() => centreOn(45, 45, fit * initialZoom, true)} testID="map-recenter">
            <Ionicons name="locate" size={16} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

export default React.memo(MapInner);

// Web: stop touch-drags on the map from scrolling or zooming the page.
const WEB_NO_SCROLL = { touchAction: "none", overscrollBehavior: "contain", userSelect: "none", cursor: "grab" };

const styles = StyleSheet.create({
  wrap: { width: "100%", overflow: "hidden", borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.12)" },
  zoomCol: { position: "absolute", right: 8, bottom: 8, gap: 6 },
  zoomBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: "rgba(8,14,28,0.72)", alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)" },
});
