/**
 * StandsView — the live match watched from a seat in the stands.
 *
 * MatchPitch renders this instead of its own camera when camera === "stands":
 * it keeps owning the playback (positions / ball live in its refs) and hands
 * each frame over. Here:
 *   - the stadium (the ground you built, or the home club's) is projected once
 *     per seat into a wide panoramic canvas (standsCamera.buildBackdrop) and
 *     memoised as SVG — it only changes when you change seat;
 *   - per frame only the players, referee and ball are projected (a couple of
 *     dozen points) and the canvas is panned / zoomed with one transform that
 *     eases after the ball;
 *   - ‹ › buttons move you round the ground, through the seats that are built.
 */
import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect, Polygon, Polyline, Circle, Line } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { legacyLookModel } from "../match/stadiumModel";
import { availableSeats, cycleSeat, buildSeatCamera, buildBackdrop, followTarget, stepFollow, followTransform, projectFrame, FIGURE_H } from "./standsCamera";

/**
 * Viewing choice for the rest of the session (survives leaving the match):
 * on = watching from the stands, seat = the last seat picked.
 */
export const standsSession = { on: false, seat: null };

/** [on, setOn] for the Pitch / Stands toggle, remembered for the session. */
export function useStandsView() {
  const [on, setOnState] = useState(() => standsSession.on);
  const setOn = useCallback((v) => {
    standsSession.on = !!v;
    setOnState(!!v);
  }, []);
  return [on, setOn];
}

/** Small "Pitch | Stands" segmented switch for the match screen. */
export function PitchStandsToggle({ value, onChange, style }) {
  return (
    <View style={[styles.toggle, style]} testID="view-toggle">
      {[
        [false, "Pitch"],
        [true, "Stands"],
      ].map(([v, label]) => (
        <TouchableOpacity key={label} testID={`view-${label.toLowerCase()}`} onPress={() => onChange(v)} style={[styles.tBtn, !!value === v && styles.tBtnOn]}>
          <Text style={[styles.tText, !!value === v && styles.tTextOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function renderOps(ops, prefix) {
  return ops.map((o, i) => {
    const key = `${prefix}${i}`;
    if (o.t === "poly") return <Polygon key={key} points={o.pts} fill={o.fill} stroke={o.stroke} strokeWidth={o.sw} opacity={o.op} />;
    if (o.t === "pl") return <Polyline key={key} points={o.pts} fill="none" stroke={o.stroke} strokeWidth={o.sw} strokeDasharray={o.dash || undefined} opacity={o.op} />;
    if (o.t === "line") return <Line key={key} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.stroke} strokeWidth={o.sw} opacity={o.op} />;
    if (o.t === "circle") return <Circle key={key} cx={o.cx} cy={o.cy} r={o.r} fill={o.fill} opacity={o.op} />;
    return <Rect key={key} x={o.x} y={o.y} width={o.w} height={o.h} fill={o.fill} opacity={o.op} />;
  });
}

/** The static ground behind the players. Memoised: re-rendered only when the seat (or size) changes. */
const Backdrop = memo(function Backdrop({ cw, ch, ops }) {
  return (
    <Svg width={cw} height={ch} style={styles.layer} pointerEvents="none">
      <Defs>
        <LinearGradient id="ssky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#050A14" />
          <Stop offset="1" stopColor="#142742" />
        </LinearGradient>
        <RadialGradient id="sglow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFF4C8" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#FFF4C8" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={cw} height={ch} fill="url(#ssky)" />
      {renderOps(ops, "b")}
    </Svg>
  );
});

/** Your own stand's rows in front of you, over the players' feet. */
const Foreground = memo(function Foreground({ cw, ch, ops }) {
  if (!ops.length) return null;
  return (
    <Svg width={cw} height={ch} style={styles.layer} pointerEvents="none">
      {renderOps(ops, "f")}
    </Svg>
  );
});

const SKIN = ["#F2CBA8", "#D9A274", "#B97A4E", "#8D5A3B", "#5E3A24"];
function skinFor(id) {
  const s = String(id);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return SKIN[h % SKIN.length];
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A player (or the referee) as a few Views: shadow, legs, shorts, shirt, head. */
function figure(f, c, key, label) {
  const h = clamp(FIGURE_H * f.s, 6, 140);
  const w = h * 0.3;
  const els = [<View key={`${key}s`} pointerEvents="none" style={{ position: "absolute", left: f.x - w * 0.9, top: f.y - w * 0.22, width: w * 1.8, height: w * 0.44, borderRadius: w, backgroundColor: "rgba(0,0,0,0.35)" }} />];
  if (f.down) {
    els.push(<View key={`${key}b`} pointerEvents="none" style={{ position: "absolute", left: f.x - h * 0.45, top: f.y - w * 0.7, width: h * 0.9, height: w * 0.7, borderRadius: w * 0.3, backgroundColor: c.shirt }} />);
    return els;
  }
  if (h < 7) {
    // Far away: a shirt over shorts is all you can make out
    els.push(
      <View key={`${key}b`} pointerEvents="none" style={{ position: "absolute", left: f.x - w / 2, top: f.y - h, width: w, height: h * 0.62, backgroundColor: c.shirt }} />,
      <View key={`${key}l`} pointerEvents="none" style={{ position: "absolute", left: f.x - w / 2, top: f.y - h * 0.38, width: w, height: h * 0.38, backgroundColor: c.socks }} />,
    );
    return els;
  }
  const head = h * 0.17;
  els.push(
    <View key={`${key}f`} pointerEvents="none" style={{ position: "absolute", left: f.x - w / 2, top: f.y - h, width: w, alignItems: "center" }}>
      <View style={{ width: head, height: head, borderRadius: head / 2, backgroundColor: c.skin }} />
      <View style={{ width: w, height: h * 0.36, backgroundColor: c.shirt, borderTopLeftRadius: w * 0.35, borderTopRightRadius: w * 0.35, borderWidth: 0.5, borderColor: "rgba(0,0,0,0.45)", overflow: "hidden", alignItems: "center" }}>
        {c.trim ? <View style={{ width: w * 0.3, height: "100%", backgroundColor: c.trim }} /> : null}
      </View>
      <View style={{ width: w * 0.92, height: h * 0.15, backgroundColor: c.shorts }} />
      <View style={{ flexDirection: "row", width: w * 0.8, justifyContent: "space-between" }}>
        <View style={{ width: w * 0.3, height: h * 0.3, backgroundColor: c.socks }} />
        <View style={{ width: w * 0.3, height: h * 0.3, backgroundColor: c.socks }} />
      </View>
    </View>,
  );
  if (label) {
    els.push(
      <View key={`${key}n`} pointerEvents="none" style={[styles.label, { left: f.x - 40, top: f.y - h - 15 }]}>
        <Text style={styles.labelText} numberOfLines={1}>
          {label}
        </Text>
      </View>,
    );
  }
  return els;
}

const STRIPED = new Set(["stripes", "centreStripe", "thinStripes", "halves"]);
function colorsFor(e, { homeKit, awayKit, homeColor, awayColor }) {
  const sideKit = e.side === "home" ? homeKit : awayKit;
  const kit = sideKit ? (e.gk ? sideKit.keeper : sideKit.outfield) : null;
  const base = e.side === "home" ? homeColor : awayColor;
  return {
    shirt: kit?.primary || (e.gk ? "#FFD23F" : base),
    trim: kit && STRIPED.has(kit.pattern) ? kit.secondary : null,
    shorts: kit?.shorts?.color || "#151515",
    socks: kit?.socks?.color || kit?.shorts?.color || "#151515",
    skin: skinFor(e.id),
  };
}
const REF_COLORS = { shirt: "#111111", shorts: "#111111", socks: "#111111", skin: "#D9A274", trim: null };
const lastName = (n) => String(n || "").trim().split(" ").pop();

/**
 * @param sprites  MatchPitch's [{ p: player, side, pos: { x, y, down } }] for this frame
 * @param ball     { x, y, z }  ·  refPos { x, y }  ·  carrier: id of the player on the ball
 * @param model    the ground model (look.model) — falls back to a plain ground
 */
function StandsView({ width, height, look, model: model0, homeColor, awayColor, homeKit, awayKit, sprites, ball, refPos, carrier, standNames, boardColors }) {
  const model = useMemo(() => model0 || look?.model || legacyLookModel(look || {}), [model0, look]);
  const seats = useMemo(() => availableSeats(model, standNames), [model, standNames]);
  const [seatPick, setSeatPick] = useState(() => standsSession.seat);
  const seat = seats.find((s) => s.id === seatPick) || seats.find((s) => s.kind === "side") || seats[0];
  const go = useCallback(
    (dir) => {
      const next = cycleSeat(seats, seat.id, dir);
      standsSession.seat = next;
      setSeatPick(next);
    },
    [seats, seat.id],
  );

  // Static: the camera and the whole ground for this seat
  const cam = useMemo(() => buildSeatCamera(model, seat.id, width, height), [model, seat.id, width, height]);
  const scene = useMemo(
    () => buildBackdrop(model, cam, { homeColor, awayColor, pitchQuality: look?.pitchQuality || 2, boardColors: boardColors || look?.boardColors || null }),
    [model, cam, homeColor, awayColor, look?.pitchQuality, boardColors, look?.boardColors],
  );

  // Per frame: ease the camera after the ball (a new seat cuts straight to it)
  const follow = useRef({ init: false, cam: null, t: 0 });
  const fs = follow.current;
  const now = Date.now();
  if (fs.cam !== cam) {
    fs.init = false;
    fs.cam = cam;
  }
  const dt = fs.t ? Math.min(0.1, (now - fs.t) / 1000) : 0;
  fs.t = now;
  stepFollow(fs, followTarget(cam, ball), dt);
  const tf = followTransform(cam, fs, width, height);

  const entries = (sprites || []).map((s) => ({ id: s.p.id, x: s.pos.x, y: s.pos.y, side: s.side, gk: s.p.position === "GK", down: !!s.pos.down, name: s.p.name }));
  if (refPos) entries.push({ id: "__ref", x: refPos.x, y: refPos.y, side: "ref" });
  const frame = projectFrame(cam, entries, ball);
  const colorOpts = { homeKit, awayKit, homeColor, awayColor };
  const nodes = [];
  const b = frame.ball;
  let ballDone = !b;
  const pushBall = () => {
    const r = Math.max(2, b.s * 0.26);
    nodes.push(
      <View key="bsh" pointerEvents="none" style={{ position: "absolute", left: b.gx - r * 1.2, top: b.gy - r * 0.4, width: r * 2.4, height: r * 0.8, borderRadius: r, backgroundColor: "rgba(0,0,0,0.4)" }} />,
      <View key="ball" testID="stands-ball" pointerEvents="none" style={{ position: "absolute", left: b.x - r, top: b.y - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: "#FFFFFF", borderWidth: 0.6, borderColor: "#222" }} />,
    );
    ballDone = true;
  };
  frame.figures.forEach((f) => {
    if (!ballDone && f.depth < b.depth) pushBall();
    const c = f.side === "ref" ? REF_COLORS : colorsFor(f, colorOpts);
    nodes.push(...figure(f, c, `p${f.id}`, carrier != null && f.id === carrier ? lastName(f.name) : null));
  });
  if (!ballDone) pushBall();

  return (
    <View testID="stands-view" style={{ width, height, overflow: "hidden", backgroundColor: "#050A14" }}>
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: cam.cw,
          height: cam.ch,
          transform: [{ translateX: tf.tx }, { translateY: tf.ty }, { scale: tf.scale }],
        }}
      >
        <Backdrop cw={cam.cw} ch={cam.ch} ops={scene.back} />
        {nodes}
        <Foreground cw={cam.cw} ch={cam.ch} ops={scene.fg} />
      </View>

      <View pointerEvents="none" style={styles.seatPill} testID="stands-seat">
        <Text style={styles.seatKicker}>YOUR SEAT</Text>
        <Text style={styles.seatName} numberOfLines={1}>
          {seat.label}
        </Text>
        <Text style={styles.seatSub} numberOfLines={1}>
          {seat.sub}
        </Text>
      </View>
      <TouchableOpacity testID="stands-prev" style={[styles.arrow, { left: 6 }, seats.length < 2 && styles.arrowOff]} disabled={seats.length < 2} onPress={() => go(-1)}>
        <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
      </TouchableOpacity>
      <TouchableOpacity testID="stands-next" style={[styles.arrow, { right: 6 }, seats.length < 2 && styles.arrowOff]} disabled={seats.length < 2} onPress={() => go(1)}>
        <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, top: 0 },
  label: { position: "absolute", width: 80, alignItems: "center" },
  labelText: { fontSize: 8, fontWeight: "800", color: "#fff", backgroundColor: "rgba(5,10,20,0.8)", paddingHorizontal: 4, borderRadius: 4, overflow: "hidden" },
  seatPill: {
    position: "absolute",
    left: 8,
    top: 8,
    maxWidth: "55%",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(5,10,20,0.75)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
  },
  seatKicker: { fontSize: 8, fontWeight: "900", color: "#9AA8C2", letterSpacing: 1 },
  seatName: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  seatSub: { fontSize: 9, fontWeight: "700", color: "#C9D2E3" },
  arrow: {
    position: "absolute",
    top: "50%",
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(5,10,20,0.6)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.3)",
  },
  arrowOff: { opacity: 0.35 },
  toggle: { flexDirection: "row", borderRadius: 999, backgroundColor: "rgba(5,10,20,0.75)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)", padding: 2 },
  tBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  tBtnOn: { backgroundColor: "rgba(255,255,255,0.18)" },
  tText: { fontSize: 10, fontWeight: "800", color: "#9AA8C2" },
  tTextOn: { color: "#FFFFFF" },
});

export default StandsView;
