import React, { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import { MatchView } from "../world3d/match3d";
import { createPacer, glView, LOW, SHARPNESS, SOFTEN } from "../world3d/glView";
import { lastName } from "../../utils/playerName";
import { legacyLookModel } from "./stadiumModel";
import { SeatHud, useSeat } from "../stands/StandsView";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Tells the 3D view about a change, once there is one. */
function useView(box, fail, fn, deps) {
  useEffect(() => {
    const v = box.current.view;
    if (!v) return;
    try {
      fn(v);
    } catch (err) {
      fail(err);
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * The match in 3D (world3d/match3d.js) on a GL canvas. MatchPitch owns the
 * match and calls frame(refs, dt, pace) once a frame; nothing here re-renders
 * while the ball is in play.
 *
 * camera: "wide" | "broadcast" | "goal" | "free" (drag to turn, pinch to
 * zoom) | "stands" (your seat, with arrows to change it), and for a chance you
 * play yourself "play" | "behind" | "keeper" | "dead" (MatchView.playShot).
 * "eyes": through your own player's (star). Two fingers (or the wheel) bring any
 * of them nearer when it's your own player's match (star).
 *
 * win: { x, y, width, height } — the picture fills only that part of the
 * canvas (the canvas stays, so it can go from a strip to the whole screen
 * without the ground being built again). star: whose head the star is over.
 * mate: { id, side, player, up } your own player while he's on the bench (up:
 * warming up); camera "bench" films him there.
 */
const Match3DView = forwardRef(function Match3DView({ width, height, look, clubName, homeColor, awayColor, homeKit, awayKit, camera, conditions, minute = 0, score = null, standNames, gone = null, hidden = false, onFail, win = null, star = null, track = "player", mate = null }, ref) {
  const View3D = glView();
  const box = useRef({ view: null, gl: null }), pacer = useRef(null);
  if (!pacer.current) pacer.current = createPacer();
  const [ready, setReady] = useState(false);
  const key = look?.model?.key || JSON.stringify([look?.seatColor, look?.standHeight, look?.tiers, look?.roof, look?.floodlights]);
  const model = useMemo(() => look?.model || legacyLookModel(look || {}), [key]);
  const seat = useSeat(model, standNames);
  const step = Math.round((minute || 0) / 5);
  const opts = {
    low: LOW, soften: SOFTEN, model, clubName, homeKit, awayKit, homeColor, awayColor, score, pitchQuality: look?.pitchQuality || 2,
    teamColors: [homeColor, homeKit?.outfield?.secondary || "#FFFFFF"], awayColors: [awayColor, awayKit?.outfield?.secondary || "#FFFFFF"], boardColors: look?.boardColors || null,
  };
  const live = useRef({});
  live.current = { opts, gone, conditions, minute: step * 5, camera, seat: seat.seat.id, onFail };

  const fail = (err) => {
    if (__DEV__) console.warn("3D match:", err?.message);
    box.current.view = null;
    live.current.onFail?.();
  };
  /** The view there was, off the canvas it was on (which may have gone before it). */
  const letGo = () => {
    const v = box.current.view;
    box.current.view = box.current.gl = null;
    try {
      v?.destroy();
    } catch (e) {
      // the canvas went first
    }
  };
  const onContext = (gl) => {
    try {
      letGo();
      const p = live.current, v = new MatchView(gl, p.opts);
      v.setDay(p.conditions, p.minute);
      v.setCamera(p.camera);
      v.setGone(p.gone, true);
      v.seat = p.seat;
      box.current = { ...box.current, view: v, gl };
      setReady(true);
    } catch (err) {
      fail(err);
    }
  };
  useEffect(
    () => letGo,
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const first = useRef(true);
  useView(box, fail, (v) => {
    if (first.current) first.current = false;
    else v.setGround(live.current.opts);
  }, [key, clubName, ready]);
  useView(box, fail, (v) => v.setKits(live.current.opts), [homeKit, awayKit, homeColor, awayColor]);
  useView(box, fail, (v) => v.setDay(conditions, step * 5), [conditions, step]);
  useView(box, fail, (v) => v.setCamera(camera), [camera]);
  useView(box, fail, (v) => v.setScore(score), [score?.h, score?.a, score?.clock]);
  useView(box, fail, (v) => v.setGone(gone), [gone?.home, gone?.away]);
  useView(box, fail, (v) => {
    v.seat = seat.seat.id;
    v.cut = true;
  }, [seat.seat.id]);

  useImperativeHandle(ref, () => ({
    frame(S, dt, pace) {
      const { view, gl } = box.current;
      if (!view || !pacer.current.ok()) return;
      try {
        const id = S.ovRef.current.carrier, p = id != null ? S.ctxRef.current?.roster?.[id] || [...(S.ctxRef.current?.onPitch?.home || []), ...(S.ctxRef.current?.onPitch?.away || [])].find((q) => q.id === id) : null;
        const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, k = H / Math.max(1, box.current.h || H), q = box.current.win, who = p ? { id, name: lastName(p.name) } : null;
        view.e.dpr = k;
        view.e.finer = pacer.current.finer;
        view.heroId = box.current.star;
        view.track = box.current.track;
        view.near = box.current.star != null ? box.current.near || 1 : 1;
        view.cast.mate = box.current.mate;
        if (q) {
          const w = Math.min(W, Math.round(q.width * k)), h = Math.min(H, Math.round(q.height * k));
          view.frame(S, dt, pace, w, h, who, { x: Math.round(q.x * k), y: Math.max(0, H - h - Math.round(q.y * k)), full: [W, H] });
        } else view.frame(S, dt, pace, W, H, who);
        gl.endFrameEXP?.();
        pacer.current.drawn(gl);
      } catch (err) {
        fail(err);
      }
    },
    /** Where a point of the pitch (metres, z up) is on the screen, for what's drawn over the picture. */
    project(x, y, z = 0) {
      const q = box.current.win, p = box.current.view?.project(x - 52.5, z, y - 34, q?.width || box.current.w, q?.height || box.current.h) || null;
      return p && q ? [p[0] + q.x, p[1] + q.y] : p;
    },
    /** The ball on the screen: { x, y, r }. */
    ballOn() {
      const q = box.current.win, b = box.current.view?.ballOn(q?.width || box.current.w, q?.height || box.current.h) || null;
      return b && q ? { ...b, x: b.x + q.x, y: b.y + q.y } : b;
    },
    /** The next frame starts with the camera already in place. */
    cut() {
      if (box.current.view) box.current.view.cut = true;
    },
    ready: () => !!box.current.view?.ready,
  }), []);
  box.current.h = height;
  box.current.w = width;
  box.current.win = win;
  box.current.star = star;
  box.current.track = track;
  box.current.mate = mate;

  // The free camera; and with your own player in the match, two fingers on any of them
  const zooms = () => box.current.star != null && !!box.current.view;
  const nearer = (k) => (box.current.near = clamp((box.current.near || 1) * k, 0.55, 3));
  const pan = useMemo(() => {
    let last = null, gap = 0;
    const apart = (t) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) || 1;
    const mine = (e) => live.current.camera === "free" || (zooms() && (e?.nativeEvent?.touches?.length || 0) >= 2);
    return PanResponder.create({
      onStartShouldSetPanResponder: mine,
      onMoveShouldSetPanResponder: mine,
      onPanResponderTerminationRequest: () => false,
      onStartShouldSetPanResponderCapture: (e) => live.current.camera !== "free" && mine(e),
      onMoveShouldSetPanResponderCapture: (e) => live.current.camera !== "free" && mine(e),
      onPanResponderGrant: (e) => {
        last = [e.nativeEvent.pageX, e.nativeEvent.pageY];
        gap = 0;
      },
      onPanResponderMove: (e) => {
        const q = box.current.view?.free, t = e.nativeEvent.touches || [], x = e.nativeEvent.pageX, y = e.nativeEvent.pageY;
        if (!q || !last) return;
        if (t.length >= 2) {
          const d = apart(t);
          if (gap && live.current.camera !== "free") nearer(d / gap);
          else if (gap) q.dist = clamp((q.dist * gap) / d, 9, 190);
          gap = d;
        } else if (!gap && live.current.camera === "free") {
          q.az -= (x - last[0]) * 0.007;
          q.el = clamp(q.el + (y - last[1]) * 0.005, 0.03, 1.35);
        }
        last = [x, y];
      },
      onPanResponderRelease: () => (last = null),
    });
  }, []);
  const wrap = useRef(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el?.addEventListener) return undefined;
    const wheel = (ev) => {
      const q = box.current.view?.free;
      if (!q || (live.current.camera !== "free" && !zooms())) return;
      ev.preventDefault();
      if (live.current.camera !== "free") return void nearer(ev.deltaY < 0 ? 1.1 : 1 / 1.1);
      q.dist = clamp(q.dist * (ev.deltaY < 0 ? 0.9 : 1.11), 9, 190);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  if (!View3D) return null;
  const w = Math.round(width * SHARPNESS), h = Math.round(height * SHARPNESS), size = `${w}x${h}`;
  // (another size is another canvas: nothing more is drawn on the one that's going)
  if (box.current.size !== size) {
    if (box.current.size) letGo();
    box.current.size = size;
  }
  return (
    <View ref={wrap} {...pan.panHandlers} testID={camera === "stands" ? "stands-view" : "match-3d"} style={[StyleSheet.absoluteFill, { overflow: "hidden", backgroundColor: "#0A0F14" }, hidden && { opacity: 0 }]} pointerEvents={hidden ? "none" : "auto"}>
      {/* drawn a little smaller than the screen on very sharp phones, then stretched to fit */}
      <View pointerEvents="none" style={{ position: "absolute", left: (width - w) / 2, top: (height - h) / 2, width: w, height: h, transform: [{ scaleX: width / Math.max(1, w) }, { scaleY: height / Math.max(1, h) }] }}>
        <View3D key={size} style={{ width: w, height: h }} msaaSamples={4} onContextCreate={onContext} />
      </View>
      {camera === "stands" ? (win ? <View pointerEvents="box-none" style={{ position: "absolute", left: win.x, top: win.y, width: win.width, height: win.height }}><SeatHud {...seat} /></View> : <SeatHud {...seat} />) : null}
    </View>
  );
});

export default memo(Match3DView);
