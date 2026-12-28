/**
 * GroundMap — the club ground in 2.5D (Local Hero style).
 *
 * Drag to move around, pinch or use +/− to zoom, rotate a quarter-turn at a
 * time, tap anything (a plot, a stand, a corner) to pick it. The scene is
 * painted once into an SVG and moved with transforms, so panning stays
 * smooth even with a couple of thousand polygons on screen.
 *
 * Speed:
 *   • built scenes and their painted views are cached at module level, keyed
 *     on the inputs, so going back to a screen (or opening the Ground from
 *     the Club tab) doesn't rebuild what's already been drawn;
 *   • the heavy SVG mounts after the screen's transition has finished (a
 *     light placeholder shows meanwhile) so tabs and pushes register at
 *     once, and later scene changes render as a deferred (interruptible)
 *     update;
 *   • non-interactive previews use a lighter level of detail.
 *
 * Rotating swings the camera round: a low-poly proxy of the ground is
 * repainted at in-between angles for ~0.4s, then the full scene is shown at
 * the new quarter-turn. A compass in the bottom-left says where the view is
 * from.
 */
import React, { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { View, Animated, PanResponder, TouchableOpacity, StyleSheet, Platform, Text as RNText, ActivityIndicator } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { NavigationContext } from "@react-navigation/native";
import Svg, { Polygon, Path, Circle, Defs, RadialGradient, Stop, G, Text as SvgText, Image as SvgImage } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { buildScene, buildProxyScene, paint, viewBounds, pickAt, tileOutline, areaOutline, standArea, plotCentre, rotatePt, project, viewDirection, northAngle } from "./scene";
import { STAND_DEFS } from "../../utils/groundBuilder";
import Ground3D, { ground3DReady } from "./Ground3D";
import GeneratedCrest from "../GeneratedCrest";
import { getCachedFaceUriSync, logoKey } from "../../utils/imageCache";

const K = 6;
const ROTATE_MS = 420;

// ─────────────────────────────────────────────────────────────────────────────
// Module-level caches (shared by every map on every screen)
// ─────────────────────────────────────────────────────────────────────────────

const ids = new WeakMap();
let nextId = 1;
const idOf = (o) => {
  if (!o || typeof o !== "object") return String(o);
  let id = ids.get(o);
  if (!id) {
    id = nextId++;
    ids.set(o, id);
  }
  return id;
};

const SCENES = new Map(); // key → { scene, painted: Map, proxy }
const MAX_SCENES = 8;

/** Key for a set of scene inputs: object identity for stadium/ground, values for the rest. */
export function sceneKey(inp) {
  return [
    idOf(inp.stadium), idOf(inp.ground), inp.teamColor || "", (inp.teamColors || []).join(","), (inp.boardColors || []).join(","),
    inp.ledBoards ? 1 : 0, inp.pitchCondition ?? "", inp.lux ?? "", inp.crowd || 0, inp.standNames ? JSON.stringify(inp.standNames) : "", inp.onlyStadium ? 1 : 0, inp.lod || 0,
    inp.clubName || "", inp.crest ? JSON.stringify(inp.crest) : "",
  ].join("|");
}

function sceneEntry(inp) {
  const key = sceneKey(inp);
  let hit = SCENES.get(key);
  if (hit) {
    SCENES.delete(key); // refresh LRU position
    SCENES.set(key, hit);
    return hit;
  }
  hit = { key, inp, scene: buildScene(inp), painted: new Map(), proxy: null };
  SCENES.set(key, hit);
  while (SCENES.size > MAX_SCENES) SCENES.delete(SCENES.keys().next().value);
  return hit;
}

function paintedFor(entry, view, night) {
  const k = `${view.rot}|${night ? 1 : 0}|${view.ox}|${view.oy}`;
  let p = entry.painted.get(k);
  if (!p) {
    p = paint(entry.scene, { ...view, night });
    entry.painted.set(k, p);
  }
  return p;
}

/** Ground-layer polygons merged into one Path per run of the same fill (all flat, same winding). */
function groundRuns(list) {
  const runs = [];
  let cur = null;
  list.forEach((p) => {
    const op = p.opacity ?? 1;
    if (!cur || cur.fill !== p.fill || cur.op !== op) {
      cur = { fill: p.fill, op, d: [] };
      runs.push(cur);
    }
    cur.d.push(`M${p.d.replace(/ /g, " L")}Z`);
  });
  return runs;
}

/**
 * The club crest as art in a 100 × 100 box, as the club's badge shows
 * elsewhere: a designed badge (crest.crest, a crest spec) first, then the
 * club's logo, else its generated crest.
 */
function CrestArt({ crest }) {
  const { logoUrl, name, color, ...rest } = crest || {};
  const key = logoKey(name, logoUrl);
  const uri = !rest.crest && logoUrl ? getCachedFaceUriSync(logoUrl, key) || logoUrl : null;
  if (uri) return <SvgImage href={uri} x={0} y={0} width={100} height={100} preserveAspectRatio="xMidYMid meet" />;
  return <GeneratedCrest {...rest} name={name || "Club"} color={color} size={100} />;
}

/** A decal (crest or lettering) mapped onto the seats it covers. */
function Decal({ dc, crest }) {
  const m = dc.m.map((v) => +v.toFixed(4)).join(",");
  return (
    <G transform={`matrix(${m})`} opacity={dc.dim}>
      {dc.kind === "crest" ? (
        <CrestArt crest={crest} />
      ) : (
        <SvgText x={dc.w / 2} y={dc.y} fontSize={dc.font} fontWeight="900" fill={dc.color} textAnchor="middle">{dc.text}</SvgText>
      )}
    </G>
  );
}

const ELEMENTS = new WeakMap(); // painted → React elements (immutable, safe to share)
function paintedElements(painted, crest) {
  let el = ELEMENTS.get(painted);
  if (el) return el;
  el = (
    <G>
      {groundRuns(painted.ground).map((r, i) => <Path key={`g${i}`} d={r.d.join(" ")} fill={r.fill} fillOpacity={r.op} />)}
      {painted.solids.map((p, i) => (p.decal ? <Decal key={`s${i}`} dc={p.decal} crest={crest} /> : <Polygon key={`s${i}`} points={p.d} fill={p.fill} fillOpacity={p.opacity ?? 1} stroke="rgba(0,0,0,0.14)" strokeWidth={0.4} />))}
    </G>
  );
  ELEMENTS.set(painted, el);
  return el;
}

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function MapInner({
  stadium, ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition, lux, crowd = false, night = false, rot = 0,
  selected, plan = false, onPick, height = 360, width, interactive = true, onlyStadium = false, standNames, initialZoom = 1.5, controls = true, focus, testID, onGesture,
  lod, compass, defer, crest, clubName,
}) {
  // A known width lets the map draw on the first frame (onLayout can be late or missing inside some parents)
  const [box, setBox] = useState({ w: width || 0, h: height });
  useEffect(() => {
    if (width && width !== box.w) setBox({ w: width, h: height });
  }, [width, height]);
  const v = useMemo(() => viewBounds(K, onlyStadium), [onlyStadium]);
  // Crest art for the seat decals: what was passed, else a crest from the club's name and colour
  const crestKey = crest ? JSON.stringify(crest) : "";
  const crestIn = useMemo(
    () => (crest ? { ...crest, color: crest.color || teamColor } : { name: clubName || "Club", color: teamColor }),
    [crestKey, clubName, teamColor],
  );
  const detail = lod ?? (interactive ? 0 : 1);
  const showCompass = compass ?? (interactive && controls && !onlyStadium);

  // Mount the heavy SVG once the screen is up. Inside a stack screen that's
  // when the push animation ends (mounting a couple of thousand native views
  // mid-slide stalls it); elsewhere (tabs, modals) it's a couple of frames
  // later, so the tab switch itself registers at once.
  const navigation = useContext(NavigationContext);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const undo = [];
    const go = () => live && setReady(true);
    const inStack = defer !== "frame" && navigation?.getState?.()?.type === "stack" && typeof navigation.addListener === "function";
    if (inStack) {
      undo.push(navigation.addListener("transitionEnd", go));
      const t = setTimeout(go, 600); // no transition to wait for (web, or already shown)
      undo.push(() => clearTimeout(t));
    } else {
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(go);
      });
      undo.push(() => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      });
    }
    return () => {
      live = false;
      undo.forEach((f) => typeof f === "function" && f());
    };
  }, []);

  // Rotation: shownRot is what the full scene is painted at; `angle` is the
  // in-between camera angle while it swings round (null when settled).
  const [shownRot, setShownRot] = useState(((rot % 4) + 4) % 4);
  const [angle, setAngle] = useState(null);
  const anim = useRef({ target: rot, cur: rot, raf: 0, on: false });
  const view = useMemo(() => ({ k: K, ox: v.ox, oy: v.oy, rot: shownRot }), [v, shownRot]);

  const inputs = useMemo(
    () => ({ stadium, ground: onlyStadium ? null : ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition: pitchCondition == null ? undefined : Math.round(pitchCondition), lux, crowd, standNames, onlyStadium, lod: detail, clubName, crest: crestIn }),
    [stadium, ground, teamColor, teamColors, boardColors, ledBoards, pitchCondition, lux, crowd, standNames, onlyStadium, detail, clubName, crestIn],
  );
  // Scene changes render as a deferred update: the old map stays up (and the
  // screen stays responsive) while the new one is built.
  const dInputs = useDeferredValue(inputs);
  const entry = useMemo(() => (ready ? sceneEntry(dInputs) : null), [ready, dInputs]);
  const painted = useMemo(() => (entry ? paintedFor(entry, view, night) : null), [entry, view, night]);
  const solids = useMemo(() => (painted ? paintedElements(painted, entry?.inp?.crest) : null), [painted, entry]);

  useEffect(() => {
    const st = anim.current;
    let d = (((rot - st.target) % 4) + 4) % 4;
    if (d === 0) return;
    if (d === 3) d = -1;
    const from = st.cur;
    const to = st.target + d;
    st.target = to;
    if (!interactive || !entry) {
      st.cur = to;
      setShownRot(((to % 4) + 4) % 4);
      return;
    }
    cancelAnimationFrame(st.raf);
    st.on = true;
    const dur = ROTATE_MS * Math.min(2, Math.max(0.6, Math.abs(to - from)));
    const t0 = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / dur);
      st.cur = from + (to - from) * ease(t);
      if (t < 1) {
        setAngle(st.cur);
        st.raf = requestAnimationFrame(step);
      } else {
        st.cur = to;
        st.on = false;
        setAngle(null);
        setShownRot(((to % 4) + 4) % 4);
      }
    };
    setAngle(from);
    st.raf = requestAnimationFrame(step);
  }, [rot]);
  useEffect(() => () => cancelAnimationFrame(anim.current.raf), []);

  const animating = angle != null && !!entry;
  if (animating && entry && !entry.proxy) entry.proxy = buildProxyScene(entry.inp);
  const proxyLayer = useMemo(() => {
    if (!animating) return null;
    const p = paint(entry.proxy, { ...view, rot: angle, night });
    return (
      <G>
        {groundRuns(p.ground).map((r, i) => <Path key={`pg${i}`} d={r.d.join(" ")} fill={r.fill} fillOpacity={r.op} />)}
        {p.solids.map((q, i) => <Polygon key={`ps${i}`} points={q.d} fill={q.fill} fillOpacity={q.opacity ?? 1} stroke="rgba(0,0,0,0.14)" strokeWidth={0.4} />)}
      </G>
    );
  }, [animating, entry, angle, view, night]);

  const glow = useMemo(
    () => (night && painted ? painted.lights.map((l, i) => <Circle key={`l${i}`} cx={l.x} cy={l.y} r={l.r * 1.6} fill="url(#lampGlow)" />) : null),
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
    () => (painted ? painted.labels.map((l, i) => (
      <SvgText key={`lb${i}`} x={l.x} y={l.y} fontSize={6} fontWeight="bold" fill={l.color} textAnchor="middle">{l.text}</SvgText>
    )) : null),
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
  // Has the view left its starting framing? (the re-centre button only works then)
  const [moved, setMovedState] = useState(false);
  const movedRef = useRef(false);
  const setMoved = (m) => {
    if (movedRef.current === m) return;
    movedRef.current = m;
    setMovedState(m);
  };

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
    const [px, py] = project(rotatePt([wx, wy, 0], shownRot), K, v.ox, v.oy);
    setT(s, -(px - v.w / 2) * s, -(py - v.h / 2) * s, animate);
  };
  useEffect(() => {
    if (!box.w) return;
    if (focus) centreOn(focus.x, focus.y, fit * (focus.zoom || 2.4), false);
    else centreOn(45, 45, fit * initialZoom, false);
    setMoved(!!focus);
  }, [box.w, box.h]);
  useEffect(() => {
    if (!box.w || !focus) return;
    centreOn(focus.x, focus.y, fit * (focus.zoom || 2.4), true);
    setMoved(true);
  }, [focus?.x, focus?.y, focus?.zoom, shownRot]);
  // Back to the whole ground at the opening zoom
  const recentre = () => {
    centreOn(45, 45, fit * initialZoom, true);
    setMoved(false);
  };
  // The camera swings round the ground's centre, so bring that into view first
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
        if (g.current.moved >= 8) setMoved(true);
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
        // No picking while the camera is still swinging round
        if (anim.current.on) return;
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
      setMoved(true);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [interactive, box.w, fit]);

  const zoomBy = (f) => {
    const s = cur.current.s * f;
    setT(s, cur.current.x * (s / cur.current.s), cur.current.y * (s / cur.current.s), true);
    setMoved(true);
  };

  // Compass + "viewing from" label (destination of a rotation shows at once)
  const dir = viewDirection(rot);
  const needle = useMemo(() => {
    if (!showCompass) return null;
    const a = (northAngle(angle ?? shownRot) * Math.PI) / 180;
    const ux = Math.cos(a), uy = Math.sin(a), px = -uy, py = ux;
    const c = 15;
    const P = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;
    return {
      north: [P(c + ux * 7, c + uy * 7), P(c + px * 2.6, c + py * 2.6), P(c - px * 2.6, c - py * 2.6)].join(" "),
      south: [P(c - ux * 7, c - uy * 7), P(c + px * 2.6, c + py * 2.6), P(c - px * 2.6, c - py * 2.6)].join(" "),
      n: [c + ux * 11.2, c + uy * 11.2],
    };
  }, [showCompass, angle, shownRot]);
  const nameOf = (k) => standNames?.[k] || STAND_DEFS[k]?.name || k;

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
    >
      {!solids && (
        <View style={styles.placeholder} pointerEvents="none">
          <ActivityIndicator size="small" color={night ? "#FFFFFF" : "#2B4A66"} />
        </View>
      )}
      {box.w > 0 && solids && (
        <Animated.View
          pointerEvents="none"
          style={{ position: "absolute", width: v.w, height: v.h, left: (box.w - v.w) / 2, top: (box.h - v.h) / 2, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}
        >
          <View style={{ width: v.w, height: v.h, opacity: animating ? 0 : 1 }}>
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
          </View>
          {animating && (
            <View style={[StyleSheet.absoluteFill]}>
              <Svg width={v.w} height={v.h}>{proxyLayer}</Svg>
            </View>
          )}
        </Animated.View>
      )}
      {/* Dragging and tapping the ground: behind the buttons, or it would take their touches */}
      {interactive && <View style={StyleSheet.absoluteFill} collapsable={false} testID="map-surface" {...responder.panHandlers} />}
      {showCompass && needle && (
        <View style={styles.compass} pointerEvents="none" testID="map-compass">
          <Svg width={30} height={30}>
            <Circle cx={15} cy={15} r={14} fill="rgba(17,17,17,0.72)" stroke="rgba(255,255,255,0.3)" strokeWidth={0.8} />
            <Polygon points={needle.north} fill="#FF5C7A" />
            <Polygon points={needle.south} fill="#E6ECF5" />
            <SvgText x={needle.n[0]} y={needle.n[1] + 2.6} fontSize={7} fontWeight="bold" fill="#FFFFFF" textAnchor="middle">N</SvgText>
          </Svg>
          <View style={styles.dirBox}>
            <RNText style={styles.dirText} numberOfLines={1}>Viewing from: {dir.from}</RNText>
            <RNText style={styles.dirSub} numberOfLines={1}>Nearest: {nameOf(dir.near[0])} · {nameOf(dir.near[1])}</RNText>
          </View>
        </View>
      )}
      {interactive && controls && (
        <View style={styles.zoomCol} pointerEvents="box-none">
          <TouchableOpacity style={styles.zoomBtn} onPress={() => zoomBy(1.3)} testID="map-zoom-in">
            <Ionicons name="add" size={18} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.zoomBtn} onPress={() => zoomBy(1 / 1.3)} testID="map-zoom-out">
            <Ionicons name="remove" size={18} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.zoomBtn, !moved && { opacity: 0.4 }]}
            onPress={recentre}
            disabled={!moved}
            testID="map-recenter"
            accessibilityLabel={moved ? "Re-centre on the ground" : "Already centred"}
          >
            <Ionicons name="locate" size={16} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

/**
 * The map every screen uses: the real 3D ground (Ground3D.js) where the app
 * has WebGL, else this file's drawn one.
 */
function GroundMap(props) {
  const [flat, setFlat] = useState(() => !ground3DReady());
  return flat ? <MapInner {...props} /> : <Ground3D {...props} onFail={() => setFlat(true)} />;
}

export default React.memo(GroundMap);

// Web: stop touch-drags on the map from scrolling or zooming the page.
const WEB_NO_SCROLL = { touchAction: "none", overscrollBehavior: "contain", userSelect: "none", cursor: "grab" };

const styles = trackStyles({
  wrap: { width: "100%", overflow: "hidden", borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.12)" },
  placeholder: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  zoomCol: { position: "absolute", right: 8, bottom: 8, gap: 6 },
  zoomBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: "rgba(17,17,17,0.72)", alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)" },
  compass: { position: "absolute", left: 8, bottom: 8, right: 52, flexDirection: "row", alignItems: "center", gap: 6 },
  dirBox: { flexShrink: 1, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: "rgba(17,17,17,0.72)" },
  dirText: { fontSize: 10, fontWeight: "900", color: "#FFFFFF" },
  dirSub: { fontSize: 9, fontWeight: "700", color: "rgba(230,236,245,0.8)" },
});
