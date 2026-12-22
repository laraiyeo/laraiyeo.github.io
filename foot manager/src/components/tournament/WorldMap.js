/**
 * WorldMap — the tournament country picker's map (react-native-svg, native
 * and web). Two looks:
 *   • "globe" (World Cup, Club World Cup): a globe zoomed in on the selected
 *     country; it spins there when the selection changes and can be dragged
 *     in any direction (with a little momentum). While a finger is on it the
 *     page doesn't scroll: onGesture(true/false) lets the parent lock its
 *     ScrollView on native, and touchAction: none does it on web.
 *   • "flat" (continental tournaments): a map of the continent.
 * Qualified sides are lit (their flags on top), the selected one in gold.
 * Tap a country (or its flag) to select it: the nearest qualified side to the
 * tap wins, so small nations are easy to hit.
 *
 * Props: region (data/tournamentData MAP_REGIONS key), items [{ id, nation,
 * label, color }], selectedId, onSelect(id), width, height (flat maps),
 * onGesture(busy).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, PanResponder, Platform } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import Svg, { Path, Circle, Defs, RadialGradient, Stop, G } from "react-native-svg";
import { theme } from "../../styles/theme";
import { MAP_REGIONS } from "../../data/tournamentData";
import { countryShapes, nationPoint, shapeNameFor, globe, flatMap, flatMapHeight, countryPath, nearestPoint, lerpLon } from "../../utils/geo";
import { flagEmoji } from "../../utils/flags";

const LAND = "#22304A";
const LAND_LINE = "#2E3D5C";
const LIT = "#1F6F5B";
const LIT_LINE = "#2FAF8A";
const GOLD = "#FFC94A";

function graticule(proj) {
  let d = "";
  for (let lon = -180; lon < 180; lon += 30) {
    const pts = [];
    for (let lat = -80; lat <= 80; lat += 5) pts.push(proj.project(lon, lat));
    d += pathOfFront(pts);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const pts = [];
    for (let lon = -180; lon <= 180; lon += 5) pts.push(proj.project(lon, lat));
    d += pathOfFront(pts);
  }
  return d;
}
function pathOfFront(pts) {
  let d = "";
  let pen = false;
  for (const p of pts) {
    if (!p.front) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

const WEB_NO_SCROLL = { touchAction: "none", overscrollBehavior: "contain", userSelect: "none", cursor: "grab" };
const raf = (fn) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(fn) : setTimeout(fn, 16));
const caf = (id) => (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame(id) : clearTimeout(id));
const clampLat = (v) => Math.max(-60, Math.min(70, v));

export default function WorldMap({ region = "WORLD", items = [], selectedId, onSelect, onGesture, width = 360, height, testID = "tournament-map" }) {
  const def = MAP_REGIONS[region] || MAP_REGIONS.WORLD;
  const isGlobe = def.kind === "globe";
  const W = width;
  const H = isGlobe ? Math.min(width, height || width) : height || flatMapHeight(def, width, 460);
  const selected = items.find((it) => it.id === selectedId) || null;
  const selPoint = selected ? nationPoint(selected.nation) : null;

  // ── Globe orientation (spins to the selection, drag to turn) ──
  const [center, setCenter] = useState(() => (selPoint ? [selPoint[0], Math.max(-50, Math.min(55, selPoint[1]))] : [10, 25]));
  const centerRef = useRef(center);
  centerRef.current = center;
  // One animation at a time: the spin to a new selection, or the momentum
  // after a flick. Grabbing the globe stops either.
  const anim = useRef(null);
  const stopAnim = () => {
    if (anim.current != null) caf(anim.current);
    anim.current = null;
  };
  useEffect(() => {
    if (!isGlobe || !selPoint) return undefined;
    stopAnim();
    const from = centerRef.current;
    const to = [selPoint[0], Math.max(-50, Math.min(55, selPoint[1]))];
    const t0 = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / 480);
      const e = 1 - (1 - t) ** 3;
      setCenter([lerpLon(from[0], to[0], e), from[1] + (to[1] - from[1]) * e]);
      anim.current = t < 1 ? raf(step) : null;
    };
    anim.current = raf(step);
    return stopAnim;
  }, [isGlobe, selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopAnim(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Zoomed in: the globe is bigger than the window onto it
  const R = isGlobe ? W * 0.95 : 0;
  const proj = useMemo(
    () => (isGlobe ? globe(center[0], center[1], R, W / 2, H / 2) : flatMap(def, W, H)),
    [isGlobe, center[0], center[1], R, W, H, region], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const litNations = useMemo(() => new Set(items.map((it) => shapeNameFor(it.nation))), [items]);
  const selShape = selected ? shapeNameFor(selected.nation) : null;
  const paths = useMemo(() => {
    const out = [];
    for (const s of countryShapes()) {
      const d = countryPath(s, proj);
      if (d) out.push({ name: s.name, d });
    }
    return out;
  }, [proj]);
  const grid = useMemo(() => (isGlobe ? graticule(proj) : ""), [isGlobe, proj]);

  // Markers: one per nation (Club World Cup clubs share their country's)
  const markers = useMemo(() => {
    const seen = new Map();
    for (const it of items) {
      if (seen.has(it.nation)) continue;
      const pt = nationPoint(it.nation);
      if (!pt) continue;
      const p = proj.project(pt[0], pt[1]);
      if (!p.front || p.x < -10 || p.y < -10 || p.x > W + 10 || p.y > H + 10) continue;
      seen.set(it.nation, { id: it.id, nation: it.nation, x: p.x, y: p.y });
    }
    return [...seen.values()];
  }, [items, proj, W, H]);

  // ── Touch: drag the globe, tap to select ──
  const moved = useRef(0);
  const start = useRef(center);
  // Drag updates are batched to one redraw per frame (every country is
  // re-projected on each redraw)
  const pending = useRef(null);
  const frame = useRef(null);
  const queue = (c) => {
    pending.current = c;
    if (frame.current == null)
      frame.current = raf(() => {
        frame.current = null;
        if (pending.current) setCenter(pending.current);
      });
  };
  const gestureCb = useRef(onGesture);
  gestureCb.current = onGesture;
  // On web the ScrollView's scrollEnabled swaps its overflow (the page jumps);
  // touchAction: none on the globe stops browser panning instead.
  const lock = (on) => {
    if (Platform.OS !== "web") gestureCb.current?.(on);
  };
  const selectAt = (x, y) => {
    const hit = nearestPoint(markers, x, y, isGlobe ? 44 : 30);
    if (!hit) return;
    // Several clubs from one country: each tap moves to the next of them
    const same = items.filter((it) => it.nation === hit.nation);
    const i = same.findIndex((it) => it.id === selectedId);
    const next = i >= 0 ? same[(i + 1) % same.length] : same[0];
    if (next) onSelect?.(next.id);
  };
  // The responder is created ONCE: rebuilding it while a finger is down
  // (markers change on every frame of a drag) hands the view fresh handlers
  // with an un-granted gesture, so the drag died after one frame and the page
  // scroll took over. Live values are read through `live`.
  const live = useRef({});
  live.current = { isGlobe, R, selectAt };
  const panRef = useRef(undefined);
  if (panRef.current === undefined)
    panRef.current =
      PanResponder?.create
        ? PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            // The globe keeps the gesture: a parent ScrollView can't take it over
            onStartShouldSetPanResponderCapture: () => live.current.isGlobe,
            onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 4,
            onMoveShouldSetPanResponderCapture: () => live.current.isGlobe,
            onPanResponderTerminationRequest: () => !live.current.isGlobe,
            onPanResponderGrant: () => {
              moved.current = 0;
              pending.current = null;
              stopAnim();
              start.current = centerRef.current;
              if (live.current.isGlobe) lock(true);
            },
            onPanResponderMove: (_, g) => {
              moved.current = Math.max(moved.current, Math.abs(g.dx) + Math.abs(g.dy));
              if (!live.current.isGlobe || moved.current < 6) return;
              const k = 180 / (Math.PI * live.current.R);
              queue([start.current[0] - g.dx * k, clampLat(start.current[1] + g.dy * k)]);
            },
            onPanResponderRelease: (e, g) => {
              if (live.current.isGlobe) lock(false);
              if (moved.current < 6) return live.current.selectAt(e.nativeEvent.locationX, e.nativeEvent.locationY);
              if (!live.current.isGlobe) return undefined;
              // A flick keeps it turning for a moment (velocity in px/ms)
              const k = 180 / (Math.PI * live.current.R);
              let vx = -(g.vx || 0) * k * 16;
              let vy = (g.vy || 0) * k * 16;
              if (Math.abs(vx) + Math.abs(vy) < 0.4) return undefined;
              const step = () => {
                const c = pending.current || centerRef.current;
                const next = [c[0] + vx, clampLat(c[1] + vy)];
                pending.current = next;
                setCenter(next);
                vx *= 0.92;
                vy *= 0.92;
                anim.current = Math.abs(vx) + Math.abs(vy) > 0.05 ? raf(step) : null;
              };
              anim.current = raf(step);
              return undefined;
            },
            onPanResponderTerminate: () => {
              if (live.current.isGlobe) lock(false);
            },
          })
        : null;
  const pan = panRef.current;

  return (
    <View style={[styles.wrap, { width: W, height: H }, isGlobe && Platform.OS === "web" ? WEB_NO_SCROLL : null]} testID={testID} {...(pan ? pan.panHandlers : {})}>
      <Svg width={W} height={H}>
        <Defs>
          <RadialGradient id="tm_ocean" cx="45%" cy="40%" r="70%">
            <Stop offset="0" stopColor="#173459" />
            <Stop offset="1" stopColor="#0A1628" />
          </RadialGradient>
        </Defs>
        {isGlobe ? <Circle cx={W / 2} cy={H / 2} r={R} fill="url(#tm_ocean)" /> : <Path d={`M0,0H${W}V${H}H0Z`} fill="#0C1A30" />}
        {grid ? <Path d={grid} stroke="#ffffff" strokeOpacity={0.06} strokeWidth={0.8} fill="none" /> : null}
        <G>
          {paths.map((p) => {
            const sel = p.name === selShape;
            const lit = litNations.has(p.name);
            return (
              <Path
                key={p.name}
                d={p.d}
                fill={sel ? GOLD : lit ? LIT : LAND}
                fillOpacity={sel ? 0.95 : 1}
                stroke={sel ? "#FFE7A3" : lit ? LIT_LINE : LAND_LINE}
                strokeWidth={sel ? 1.4 : 0.6}
              />
            );
          })}
        </G>
        {isGlobe ? <Circle cx={W / 2} cy={H / 2} r={R} fill="none" stroke="#4DA3FF" strokeOpacity={0.25} strokeWidth={2} /> : null}
        {markers.map((m) =>
          m.nation === selected?.nation ? <Circle key={`ring_${m.nation}`} cx={m.x} cy={m.y} r={15} fill="none" stroke={GOLD} strokeWidth={2} /> : null,
        )}
      </Svg>
      {/* Flags over the qualified sides (text, so the emoji draw on every platform) */}
      {markers.map((m) => {
        const sel = m.nation === selected?.nation;
        return (
          <View key={m.nation} pointerEvents="none" style={[styles.flag, { left: m.x - (sel ? 13 : 9), top: m.y - (sel ? 13 : 9), width: sel ? 26 : 18, height: sel ? 26 : 18 }]}>
            <Text style={{ fontSize: sel ? 18 : 12 }}>{flagEmoji(m.nation) || "•"}</Text>
          </View>
        );
      })}
      {selected ? (
        <View pointerEvents="none" style={styles.caption}>
          <Text style={styles.captionText} numberOfLines={1}>
            {flagEmoji(selected.nation)} {selected.label || selected.nation}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = trackStyles({
  wrap: { overflow: "hidden", borderRadius: 18, backgroundColor: "#081222", alignSelf: "center" },
  flag: { position: "absolute", alignItems: "center", justifyContent: "center" },
  caption: {
    position: "absolute",
    left: 12,
    bottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "rgba(13,13,13,0.78)",
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    maxWidth: "80%",
  },
  captionText: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
});
