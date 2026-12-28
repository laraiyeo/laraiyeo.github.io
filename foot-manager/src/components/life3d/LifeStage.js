/**
 * LifeStage — his neighbourhood on the screen (lifeView.js) with the hands on
 * it. On the map: one finger moves, two zoom, turn and tilt, a tap picks. On
 * the ground: a thumb stick on the left, look round on the right, one button
 * for whatever he's standing at. On a computer: WASD or arrows (Shift walks
 * slowly), E or Enter for the button, the mouse to look, the wheel to zoom.
 *
 * All touches come through one surface, or a second thumb would be lost to a
 * button that sits above it.
 *
 * ref: the LifeView (null until it's there).
 */
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Animated, Platform, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { trackStyles } from "../../styles/theme";
import GlStage from "./GlStage";
import { LifeView } from "./lifeView";

const R = 50, KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };

const LifeStage = forwardRef(function LifeStage({ world, time = 0, start = null, mode = "map", action, paused = false, onNear, onPick, onAct, onReady, onFail, onGesture, edge = NO_EDGE, testID = "life-stage" }, ref) {
  const [view, setView] = useState(null), [size, setSize] = useState({ w: 0, h: 0 });
  const surface = useRef(null), at = useRef({ x: 0, y: 0 }), T = useRef(new Map()), keys = useRef(new Set()), way = useRef({ x: 0, y: 0 }), btn = useRef(null), nearKey = useRef("");
  const knob = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current, base = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current, live = useRef({});
  live.current = { world, time, start, mode, paused, onNear, onPick, onAct, onReady, onGesture, size, view };
  useImperativeHandle(ref, () => view, [view]);

  const make = useCallback((ctx, o) => {
    const v = new LifeView(ctx, { low: o.low, soften: o.soften, finer: 1.15 }), p = live.current;
    v.setTime(p.time, true);
    v.setWorld(p.world);
    if (o.kept) v.restore(o.kept);
    else if (p.start) p.start(v);
    return v;
  }, []);
  const seen = useRef(null);
  const gotView = useCallback((v) => { seen.current = v ? live.current.world : null; setView(v); if (v) live.current.onReady?.(v); }, []);
  useEffect(() => { if (view && seen.current !== world) { seen.current = world; view.setWorld(world); } }, [view, world]);
  useEffect(() => { view?.setTime(time); }, [view, time]);

  const release = () => { way.current = { x: 0, y: 0 }; knob.setValue({ x: 0, y: 0 }); base.setValue({ x: 0, y: 0 }); };
  useEffect(() => { T.current.clear(); keys.current.clear(); release(); }, [mode, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = useCallback((v, dt) => {
    let { x, y } = way.current;
    if (live.current.paused) x = y = 0;
    else if (keys.current.size) {
      let kx = 0, ky = 0;
      keys.current.forEach((k) => { if (KEYS[k]) { kx += KEYS[k][0]; ky += KEYS[k][1]; } });
      const L = Math.hypot(kx, ky);
      if (L) { const slow = keys.current.has("shift") && v.mode !== "drive" ? 0.55 : 1; x = v.mode === "drive" ? kx : (kx / L) * slow; y = v.mode === "drive" ? ky : (ky / L) * slow; }
    }
    // (steering hard shouldn't take the foot off the gas)
    if (v.mode === "drive") y = Math.max(-1, Math.min(1, y * 1.6));
    v.advance(dt, { x, y });
    const n = v.near, key = n ? `${n.kind}:${n.id}:${n.slot?.piece || ""}` : "";
    if (key !== nearKey.current) { nearKey.current = key; live.current.onNear?.(n); }
  }, []);

  // ── Hands ──
  const rest = { x: edge.left + 26 + R, y: size.h - edge.bottom - 30 - R };
  const stick = (t, x, y) => {
    let dx = x - t.ox, dy = y - t.oy;
    const L = Math.hypot(dx, dy);
    // Further out than the ring: the ring comes along
    if (L > R * 1.5) { t.ox += dx * (1 - (R * 1.5) / L); t.oy += dy * (1 - (R * 1.5) / L); base.setValue({ x: t.ox - rest.x, y: t.oy - rest.y }); dx = x - t.ox; dy = y - t.oy; }
    const k = Math.min(1, R / Math.max(1, Math.hypot(dx, dy)));
    knob.setValue({ x: dx * k, y: dy * k });
    way.current = { x: (dx * k) / R, y: (-dy * k) / R };
  };
  const hit = (x, y) => { const b = btn.current; return b && x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 8 && y < b.y + b.h + 8; };
  const hands = {
    down(id, x, y) {
      const p = live.current, m = T.current;
      if (p.mode === "map") { m.set(id, { x, y, ox: x, oy: y, t: Date.now(), far: m.size ? 99 : 0 }); if (m.size > 1) m.forEach((t) => (t.far = 99)); p.onGesture?.(true); return; }
      if (!p.paused && action && hit(x, y)) { m.set(id, { role: "act" }); p.onAct?.(); return; }
      const has = [...m.values()].some((t) => t.role === "stick");
      if (!p.paused && !has && id !== "mouse" && x < size.w * 0.46 && y > size.h * 0.3) { const t = { role: "stick", ox: x, oy: y }; m.set(id, t); base.setValue({ x: x - rest.x, y: y - rest.y }); stick(t, x, y); return; }
      m.set(id, { role: "look", x, y });
    },
    move(id, x, y) {
      const p = live.current, m = T.current, t = m.get(id), v = p.view;
      if (!t || !v) return;
      if (p.mode === "map") {
        const others = [...m.entries()].filter(([k]) => k !== id), px = t.x, py = t.y;
        t.x = x; t.y = y;
        if (others.length) {
          const o = others[0][1], d0 = Math.hypot(px - o.x, py - o.y) || 1, d1 = Math.hypot(x - o.x, y - o.y) || 1;
          let da = Math.atan2(y - o.y, x - o.x) - Math.atan2(py - o.y, px - o.x);
          if (da > Math.PI) da -= Math.PI * 2;
          if (da < -Math.PI) da += Math.PI * 2;
          v.zoom(d1 / d0);
          v.turnMap(da, (y - py) * 0.003);
          return;
        }
        t.far = Math.max(t.far, Math.hypot(x - t.ox, y - t.oy));
        if (t.far >= 6) v.pan(x - px, y - py, size.h);
        return;
      }
      if (t.role === "stick") stick(t, x, y);
      else if (t.role === "look") { v.lookBy(x - t.x, y - t.y); t.x = x; t.y = y; }
    },
    up(id) {
      const p = live.current, m = T.current, t = m.get(id);
      if (!t) return;
      m.delete(id);
      if (t.role === "stick") release();
      if (p.mode === "map") {
        p.onGesture?.(m.size > 0);
        if (t.far < 7 && Date.now() - t.t < 450 && size.w && p.onPick) { const id2 = p.view?.pick(t.ox / size.w, t.oy / size.h); if (id2) p.onPick(id2); }
      }
    },
  };
  const H = useRef(hands);
  H.current = hands;
  const touched = useRef(0);
  const each = (fn) => (e) => {
    const n = e.nativeEvent, list = n.changedTouches?.length ? n.changedTouches : [n];
    touched.current = Date.now();
    for (let i = 0; i < list.length; i++) H.current[fn](`t${list[i].identifier ?? 0}`, (list[i].pageX ?? 0) - at.current.x, (list[i].pageY ?? 0) - at.current.y);
  };
  const measure = () => surface.current?.measureInWindow?.((x, y) => (at.current = { x: x || 0, y: y || 0 }));
  const begin = (e) => { measure(); each("down")(e); };

  // Mouse and keyboard
  useEffect(() => {
    if (Platform.OS !== "web") return undefined;
    const el = surface.current;
    if (!el?.addEventListener) return undefined;
    let turning = null;
    const real = () => Date.now() - touched.current > 900; // (a touch sends mouse events after it)
    const here = (e) => { const b = el.getBoundingClientRect(); at.current = { x: b.left, y: b.top }; return [e.clientX - b.left, e.clientY - b.top]; };
    const down = (e) => { if (!real()) return; if (live.current.mode === "map" && (e.button === 2 || e.shiftKey)) { turning = [e.clientX, e.clientY]; return; } H.current.down("mouse", ...here(e)); };
    const move = (e) => { if (turning) { live.current.view?.turnMap((e.clientX - turning[0]) * 0.008, (e.clientY - turning[1]) * 0.006); turning = [e.clientX, e.clientY]; } else if (T.current.has("mouse")) H.current.move("mouse", ...here(e)); };
    const up = () => { turning = null; H.current.up("mouse"); };
    const wheel = (e) => { e.preventDefault(); if (live.current.mode === "map") live.current.view?.zoom(e.deltaY < 0 ? 1.14 : 1 / 1.14, false); };
    const menu = (e) => e.preventDefault(), still = (e) => e.cancelable && e.preventDefault();
    el.addEventListener("mousedown", down);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    el.addEventListener("touchmove", still, { passive: false });
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => { el.removeEventListener("mousedown", down); el.removeEventListener("wheel", wheel); el.removeEventListener("contextmenu", menu); el.removeEventListener("touchmove", still); window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
  }, []);
  const walking = mode !== "map";
  useEffect(() => {
    if (Platform.OS !== "web" || !walking) return undefined;
    const typing = (e) => /input|textarea|select/i.test(e.target?.tagName || "");
    const down = (e) => {
      const k = e.key.toLowerCase();
      if (typing(e) || live.current.paused || e.ctrlKey || e.metaKey) return;
      if (KEYS[k] || k === "shift") { keys.current.add(k); if (KEYS[k]) e.preventDefault(); } else if ((k === "e" || k === "enter" || k === " ") && !e.repeat) { e.preventDefault(); live.current.onAct?.(); }
    };
    const up = (e) => keys.current.delete(e.key.toLowerCase()), lost = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", lost);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", lost); keys.current.clear(); };
  }, [walking]);

  const dark = time > 0.75;
  if (!action) btn.current = null;
  return (
    <View style={StyleSheet.absoluteFill} testID={testID} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; setSize({ w, h }); measure(); }}>
      <GlStage make={make} step={step} onView={gotView} onFail={onFail} calm={!walking} back={dark ? "#0E1424" : "#BFD9EA"} testID="life-3d" />
      <View
        ref={surface}
        style={[StyleSheet.absoluteFill, Platform.OS === "web" ? STILL : null]}
        collapsable={false}
        testID="life-surface"
        onStartShouldSetResponder={YES} onStartShouldSetResponderCapture={YES} onMoveShouldSetResponder={YES} onMoveShouldSetResponderCapture={YES} onResponderTerminationRequest={NO} onResponderGrant={YES}
        onTouchStart={begin} onTouchMove={each("move")} onTouchEnd={each("up")} onTouchCancel={each("up")}
      />
      {walking && !paused ? (
        <>
          <Animated.View pointerEvents="none" testID="life-stick" style={[s.ring, { left: rest.x - R - 6, top: rest.y - R - 6, transform: base.getTranslateTransform() }]}>
            <Animated.View style={[s.knob, { transform: knob.getTranslateTransform() }]} />
          </Animated.View>
          {action ? (
            <View pointerEvents="none" testID="life-action" accessibilityLabel={action.label} style={[s.act, { right: edge.right + 20, bottom: edge.bottom + 44, maxWidth: Math.max(150, size.w * 0.5) }]} onLayout={(e) => { const l = e.nativeEvent.layout; btn.current = { x: l.x, y: l.y, w: l.width, h: l.height }; }}>
              <View style={s.actIcon}><Ionicons asWritten name={action.icon} size={20} color="#111111" /></View>
              <View style={{ flexShrink: 1 }}>
                <Text asWritten style={s.actText} numberOfLines={1}>{action.label}</Text>
                {action.sub ? <Text asWritten style={s.actSub} numberOfLines={1}>{action.sub}</Text> : null}
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
});
export default LifeStage;

const YES = () => true, NO = () => false, NO_EDGE = { left: 0, right: 0, bottom: 0 };
const STILL = { touchAction: "none", overscrollBehavior: "contain", userSelect: "none", cursor: "grab" };
const s = trackStyles({
  ring: { position: "absolute", width: R * 2 + 12, height: R * 2 + 12, borderRadius: R + 6, borderWidth: 2, borderColor: "rgba(255,255,255,0.55)", backgroundColor: "rgba(10,14,22,0.24)", alignItems: "center", justifyContent: "center" },
  knob: { width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(255,255,255,0.86)" },
  act: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 9, paddingLeft: 7, paddingRight: 16, paddingVertical: 7, borderRadius: 26, backgroundColor: "rgba(12,16,24,0.86)", borderWidth: 1.5, borderColor: "#FFD65C" },
  actIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#FFD65C", alignItems: "center", justifyContent: "center" },
  actText: { fontSize: 13.5, fontWeight: "900", color: "#FFFFFF" },
  actSub: { fontSize: 10.5, fontWeight: "700", color: "#D5DCE8", marginTop: 1 },
});
