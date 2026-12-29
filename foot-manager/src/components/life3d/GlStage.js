/**
 * GlStage — an expo-gl canvas with a frame loop on it, for the life side's 3D
 * views (lifeView.js, lookView.js). It makes the view, draws it while the
 * screen is the one showing, slows down when the graphics chip can't keep up,
 * and frees everything on the way out.
 *
 *   make(ctx, { low, soften })  → a view: { render(w, h, dt), destroy(), moving?, keep?() }
 *   step(view, dt)              before every frame
 *   onView(view | null)         made (or gone)
 *   onFail()                    the graphics couldn't start: show the lists instead
 */
import React, { useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from "react-native";
import { NavigationContext } from "@react-navigation/native";
import { createPacer, glView, LOW, SHARPNESS, SOFTEN } from "../world3d/glView";
import { trackStyles } from "../../styles/theme";

/** Is this screen the one showing (and the app in front)? */
export function useShowing() {
  const nav = useContext(NavigationContext), [focused, setFocused] = useState(true), [active, setActive] = useState(true);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active" || s === "inactive"));
    if (!nav?.addListener) return () => sub.remove();
    setFocused(nav.isFocused ? nav.isFocused() : true);
    const a = nav.addListener("focus", () => setFocused(true)), b = nav.addListener("blur", () => setFocused(false));
    return () => { sub.remove(); a(); b(); };
  }, [nav]);
  return { focused, active, showing: focused && active };
}

export default function GlStage({ make, step, onView, onFail, calm = false, back = "#0E131C", testID }) {
  const View3D = glView(), { showing, focused } = useShowing();
  const [ready, setReady] = useState(false), [canvas, setCanvas] = useState(0), [box, setBox] = useState({ w: 0, h: 0 }), [away, setAway] = useState(false);
  const view = useRef(null), gl = useRef(null), made = useRef(null), kept = useRef(null), live = useRef({});
  live.current = { make, step, onView, onFail, calm, box };

  const letGo = () => {
    const v = view.current;
    view.current = null;
    if (!v) return;
    kept.current = v.keep?.() || null;
    live.current.onView?.(null);
    try { v.destroy(); } catch (e) { /* its canvas went first */ }
  };
  const fail = (e) => {
    if (__DEV__) console.warn("Life 3D:", e?.message);
    letGo();
    live.current.onFail?.();
  };
  const onContext = (ctx) => {
    try {
      letGo();
      gl.current = ctx;
      made.current = { ...live.current.box };
      const v = live.current.make(ctx, { low: LOW, soften: SOFTEN, kept: kept.current });
      view.current = v;
      live.current.onView?.(v);
      setReady(true);
    } catch (e) {
      fail(e);
    }
  };
  useEffect(() => letGo, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A phone's canvas keeps the size it was made with: turned on its side, it's made again
  const stale = Platform.OS !== "web" && ready && made.current?.w > 0 && box.w > 0 && (Math.abs(made.current.w - box.w) > 2 || Math.abs(made.current.h - box.h) > 2);
  useEffect(() => {
    if (ready && made.current && !made.current.w) made.current = { ...box };
    if (!stale) return undefined;
    const id = setTimeout(() => { letGo(); gl.current = null; setReady(false); setCanvas((n) => n + 1); }, 220);
    return () => clearTimeout(id);
  }, [stale, box.w, box.h]); // eslint-disable-line react-hooks/exhaustive-deps

  // Under another screen for a while (a match, a drill): its canvas is given back, and made again on the way back.
  // Two 3D worlds in memory at once are more than many phones have
  useEffect(() => {
    if (focused) {
      setAway(false);
      return undefined;
    }
    const id = setTimeout(() => {
      letGo();
      gl.current = null;
      setReady(false);
      setAway(true);
    }, 1500);
    return () => clearTimeout(id);
  }, [focused]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready || !showing) return undefined;
    let raf = 0, last = 0, stop = false;
    const pacer = createPacer();
    const tick = () => {
      if (stop) return;
      raf = requestAnimationFrame(tick);
      const v = view.current, ctx = gl.current;
      if (!v || !ctx) return;
      const now = Date.now(), dt = Math.min(90, now - (last || now - 16));
      if ((last && now - last < (live.current.calm && !v.moving ? 31 : 0)) || !pacer.ok(now)) return;
      last = now;
      try {
        live.current.step?.(v, dt / 1000);
        v.render(ctx.drawingBufferWidth, ctx.drawingBufferHeight, dt / 1000);
        ctx.endFrameEXP?.();
        pacer.drawn(ctx);
        if (v.e && pacer.finer < 1) v.e.finer = (v.fine0 = v.fine0 || v.e.finer) * pacer.finer;
      } catch (e) {
        stop = true;
        fail(e);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => { stop = true; cancelAnimationFrame(raf); };
  }, [ready, showing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!View3D) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: back }]} pointerEvents="none" testID={testID} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w > 0 && (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1)) setBox({ w, h }); }}>
      {away ? null : <View3D key={canvas} style={CANVAS} pointerEvents="none" msaaSamples={4} onContextCreate={onContext} />}
      {!ready || stale ? <View style={[StyleSheet.absoluteFill, styles.wait, { backgroundColor: back }]}><ActivityIndicator size="small" color="#FFFFFF" /></View> : null}
    </View>
  );
}
// Drawn a little smaller than the screen on very sharp phones, then stretched to fit
const CANVAS = SHARPNESS === 1 ? StyleSheet.absoluteFill : { position: "absolute", left: `${(1 - SHARPNESS) * 50}%`, top: `${(1 - SHARPNESS) * 50}%`, width: `${SHARPNESS * 100}%`, height: `${SHARPNESS * 100}%`, transform: [{ scale: 1 / SHARPNESS }] };
const styles = trackStyles({ wait: { alignItems: "center", justifyContent: "center" } });
