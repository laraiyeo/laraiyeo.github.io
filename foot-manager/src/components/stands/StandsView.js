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
 *
 * Players wear their real kits (pattern, sleeves, shorts, socks, number) as in
 * the pitch view. Each is a memoised <Figure> placed with a transform, in a
 * fixed (id) order with zIndex for depth: a frame only updates the figures
 * that moved, never reorders native views, and never re-lays them out — so the
 * stands view runs as smoothly as the pitch view.
 */
import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import HeroStar from "../match/HeroStar";
import KitPattern from "../kit/KitPattern";
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect, Polygon, Polyline, Circle, Line } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { legacyLookModel } from "../match/stadiumModel";
import { availableSeats, closedStands, cycleSeat, buildSeatCamera, buildBackdrop, followTarget, stepFollow, followTransform, projectFrame, FIGURE_H } from "./standsCamera";
import { lastName } from "../../utils/playerName";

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

/** Small "Pitch | Stands" segmented switch for the match screen (other: what the second one is called). */
export function PitchStandsToggle({ value, onChange, style, other = "Stands" }) {
  return (
    <View style={[styles.toggle, style]} testID="view-toggle">
      {[
        [false, "Pitch"],
        [true, other],
      ].map(([v, label]) => (
        <TouchableOpacity key={label} testID={`view-${label.toLowerCase()}`} onPress={() => onChange(v)} style={[styles.tBtn, !!value === v && styles.tBtnOn]}>
          <Text style={[styles.tText, !!value === v && styles.tTextOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** The seats of a ground and the one you're in (kept for the session). */
export function useSeat(model, standNames) {
  const seats = useMemo(() => availableSeats(model, standNames), [model, standNames]);
  // Stands shut for building work: empty, and no seat there until the builders are out
  const shut = useMemo(() => closedStands(model, standNames), [model, standNames]);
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
  return { seats, seat, shut, go };
}

/** Which seat you're in, and the arrows to the next one. */
export function SeatHud({ seats, seat, shut, go }) {
  return (
    <>
      <View pointerEvents="none" style={styles.seatPill} testID="stands-seat">
        <Text style={styles.seatKicker}>YOUR SEAT</Text>
        <Text style={styles.seatName} numberOfLines={1}>
          {seat.label}
        </Text>
        <Text style={styles.seatSub} numberOfLines={1}>
          {seat.sub}
        </Text>
        {shut.length ? (
          <Text style={styles.seatShut} numberOfLines={2} testID="stands-closed">
            {shut.map((c) => c.label).join(", ")} closed for building work
          </Text>
        ) : null}
      </View>
      <TouchableOpacity testID="stands-prev" style={[styles.arrow, { left: 6 }, seats.length < 2 && styles.arrowOff]} disabled={seats.length < 2} onPress={() => go(-1)}>
        <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
      </TouchableOpacity>
      <TouchableOpacity testID="stands-next" style={[styles.arrow, { right: 6 }, seats.length < 2 && styles.arrowOff]} disabled={seats.length < 2} onPress={() => go(1)}>
        <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </>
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
const Backdrop = memo(function Backdrop({ cw, ch, ops, sky = null, glow = 0.55 }) {
  return (
    <Svg width={cw} height={ch} style={styles.layer} pointerEvents="none">
      <Defs>
        <LinearGradient id="ssky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={sky ? sky[0] : "#0A0A0A"} />
          <Stop offset="1" stopColor={sky ? sky[1] : "#142742"} />
        </LinearGradient>
        <RadialGradient id="sglow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFF4C8" stopOpacity={String(glow)} />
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

const r2 = (v) => Math.round(v * 2) / 2;

/**
 * A player (or the referee) in his kit: shadow, head, shirt (pattern, sleeves,
 * number), shorts, socks. Placed with a transform (no re-layout as he moves);
 * memoised on rounded position and size, so a still player costs nothing.
 */
const Figure = memo(function Figure({ x, y, h, down, c, label, z, tid }) {
  const w = h * 0.3;
  const kit = c.kit;
  const box = w * 2.2;
  const base = { position: "absolute", left: 0, top: 0, width: box, height: h + w * 0.3, zIndex: z, transform: [{ translateX: x - box / 2 }, { translateY: y - h }] };
  const shadow = <View style={{ position: "absolute", left: box / 2 - w * 0.9, top: h - w * 0.22, width: w * 1.8, height: w * 0.44, borderRadius: w, backgroundColor: "rgba(0,0,0,0.35)" }} />;
  if (down) {
    return (
      <View pointerEvents="none" style={base} testID={tid}>
        {shadow}
        <View style={{ position: "absolute", left: box / 2 - h * 0.45, top: h - w * 0.7, width: h * 0.9, height: w * 0.7, borderRadius: w * 0.3, backgroundColor: c.shirt, overflow: "hidden" }}>
          <KitPattern kit={kit} w={h * 0.9} h={w * 0.7} />
        </View>
      </View>
    );
  }
  if (h < 7) {
    // Far away: a shirt over shorts is all you can make out
    return (
      <View pointerEvents="none" style={base} testID={tid}>
        <View style={{ position: "absolute", left: box / 2 - w / 2, top: 0, width: w, height: h * 0.62, backgroundColor: c.shirt }} />
        <View style={{ position: "absolute", left: box / 2 - w / 2, top: h * 0.62, width: w, height: h * 0.38, backgroundColor: c.socks }} />
      </View>
    );
  }
  const head = h * 0.17;
  const shirtH = h * 0.36;
  const detail = h >= 18;
  const longSleeves = kit?.sleeves?.length === "long";
  const arm = { width: w * 0.22, height: shirtH * (longSleeves ? 0.92 : 0.5), backgroundColor: c.sleeves, borderRadius: w * 0.08 };
  const legH = h * 0.3;
  const sockTop = detail && c.sockTrim && kit?.socks?.style !== "plain";
  const leg = (
    <View style={{ width: w * 0.3, height: legH, alignItems: "stretch" }}>
      {detail ? <View style={{ height: legH * 0.18, backgroundColor: c.skin }} /> : null}
      {sockTop ? <View style={{ height: Math.max(1, legH * 0.1), backgroundColor: c.sockTrim }} /> : null}
      <View style={{ flex: 1, backgroundColor: c.socks }} />
      {detail ? <View style={{ height: Math.max(1, legH * 0.1), backgroundColor: "#111" }} /> : null}
    </View>
  );
  return (
    <View pointerEvents="none" style={base} testID={tid}>
      {shadow}
      <View style={{ position: "absolute", left: 0, top: 0, width: box, alignItems: "center" }}>
        <View style={{ width: head, height: head, borderRadius: head / 2, backgroundColor: c.skin }} />
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          {detail ? (
            <View style={{ marginRight: -w * 0.04, alignItems: "center" }}>
              <View style={arm} />
              {!longSleeves ? <View style={{ width: w * 0.18, height: shirtH * 0.38, backgroundColor: c.skin, borderRadius: w * 0.08 }} /> : null}
            </View>
          ) : null}
          <View style={{ width: w, height: shirtH, backgroundColor: c.shirt, borderTopLeftRadius: w * 0.35, borderTopRightRadius: w * 0.35, borderWidth: 0.5, borderColor: "rgba(0,0,0,0.45)", overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
            {kit ? <KitPattern kit={kit} w={w} h={shirtH} /> : c.trim ? <View style={{ width: w * 0.3, height: "100%", backgroundColor: c.trim }} /> : null}
            {h >= 34 && c.number ? <Text style={{ fontSize: Math.max(5, shirtH * 0.42), fontWeight: "900", color: c.numColor, includeFontPadding: false }}>{c.number}</Text> : null}
          </View>
          {detail ? (
            <View style={{ marginLeft: -w * 0.04, alignItems: "center" }}>
              <View style={arm} />
              {!longSleeves ? <View style={{ width: w * 0.18, height: shirtH * 0.38, backgroundColor: c.skin, borderRadius: w * 0.08 }} /> : null}
            </View>
          ) : null}
        </View>
        <View style={{ width: w * 0.92, height: h * 0.15, backgroundColor: c.shorts, borderBottomWidth: detail && c.shortsTrim ? Math.max(0.5, h * 0.015) : 0, borderBottomColor: c.shortsTrim || "transparent" }} />
        <View style={{ flexDirection: "row", width: w * 0.8, justifyContent: "space-between" }}>
          {leg}
          {leg}
        </View>
      </View>
      {label ? (
        <View style={[styles.label, { left: box / 2 - 40, top: -15 }]}>
          <Text style={styles.labelText} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

const STRIPED = new Set(["stripes", "centreStripe", "thinStripes", "halves"]);
function readableOn(hex) {
  const h = String(hex || "#000000").replace("#", "");
  if (h.length !== 6) return "#FFFFFF";
  const v = parseInt(h.slice(0, 2), 16) * 0.299 + parseInt(h.slice(2, 4), 16) * 0.587 + parseInt(h.slice(4, 6), 16) * 0.114;
  return v > 150 ? "#0B1220" : "#FFFFFF";
}
/** A player's kit colours (stable per player: cached by StandsView while the kits don't change). */
function colorsFor(e, { homeKit, awayKit, homeColor, awayColor }) {
  const sideKit = e.side === "home" ? homeKit : awayKit;
  const kit = sideKit ? (e.gk ? sideKit.keeper : sideKit.outfield) || null : null;
  const base = e.side === "home" ? homeColor : awayColor;
  const shirt = kit?.primary || (e.gk ? "#FFD23F" : base);
  return {
    kit,
    shirt,
    trim: !kit ? null : STRIPED.has(kit.pattern) ? kit.secondary : null,
    sleeves: kit?.sleeves?.color || shirt,
    shorts: kit?.shorts?.color || "#151515",
    shortsTrim: kit?.shorts?.trim || null,
    socks: kit?.socks?.color || kit?.shorts?.color || "#151515",
    sockTrim: kit?.socks?.trim || null,
    number: e.number || "",
    numColor: kit?.number?.color || readableOn(shirt),
    skin: skinFor(e.id),
  };
}
const REF_COLORS = { kit: null, shirt: "#111111", sleeves: "#111111", shorts: "#111111", socks: "#111111", skin: "#D9A274", trim: null, number: "", numColor: "#FFFFFF" };

/**
 * @param sprites  MatchPitch's [{ p: player, side, pos: { x, y, down } }] for this frame
 * @param ball     { x, y, z }  ·  refPos { x, y }  ·  carrier: id of the player on the ball
 * @param model    the ground model (look.model) — falls back to a plain ground
 */
function StandsView({ width, height, look, light = null, model: model0, homeColor, awayColor, homeKit, awayKit, sprites, ball, refPos, carrier, standNames, boardColors, star = null }) {
  const model = useMemo(() => model0 || look?.model || legacyLookModel(look || {}), [model0, look]);
  const hud = useSeat(model, standNames);
  const { seat } = hud;

  // Static: the camera and the whole ground for this seat
  const cam = useMemo(() => buildSeatCamera(model, seat.id, width, height), [model, seat.id, width, height]);
  const scene = useMemo(
    () => buildBackdrop(model, cam, { homeColor, awayColor, pitchQuality: look?.pitchQuality || 2, boardColors: boardColors || look?.boardColors || null, surface: light?.surface || null }),
    [model, cam, homeColor, awayColor, look?.pitchQuality, boardColors, look?.boardColors, light?.surface],
  );
  // Kit colours per player, rebuilt only when the kits change
  const colorCache = useMemo(() => new Map(), [homeKit, awayKit, homeColor, awayColor]);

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

  const entries = (sprites || []).map((s) => ({ id: s.p.id, x: s.pos.x, y: s.pos.y, side: s.side, gk: s.p.position === "GK", down: !!s.pos.down, name: s.p.name, number: s.p.jerseyNumber || "" }));
  if (refPos) entries.push({ id: "__ref", x: refPos.x, y: refPos.y, side: "ref" });
  const frame = projectFrame(cam, entries, ball);
  const colorOpts = { homeKit, awayKit, homeColor, awayColor };
  // Depth order goes into zIndex; the children keep a fixed (id) order so the
  // native views are only ever updated in place, never moved
  const n = frame.figures.length;
  const b = frame.ball;
  let ballZ = null; // just behind the first figure nearer than the ball
  const figs = frame.figures.map((f, i) => {
    if (b && ballZ == null && f.depth < b.depth) ballZ = i * 2;
    return { f, z: i * 2 + 1 };
  });
  figs.sort((a, c) => (String(a.f.id) < String(c.f.id) ? -1 : String(a.f.id) > String(c.f.id) ? 1 : 0));
  const nodes = figs.map(({ f, z }) => {
    let c;
    if (f.side === "ref") c = REF_COLORS;
    else {
      const k = `${f.id}|${f.side}|${f.gk ? 1 : 0}`;
      c = colorCache.get(k);
      if (!c) {
        c = colorsFor(f, colorOpts);
        colorCache.set(k, c);
      }
    }
    const h = r2(clamp(FIGURE_H * f.s, 6, 140));
    return <Figure key={`p${f.id}`} tid={f.side === "ref" ? undefined : `sprite-${f.id}`} x={r2(f.x)} y={r2(f.y)} h={h} down={f.down} c={c} z={z} label={carrier != null && f.id === carrier ? lastName(f.name) : null} />;
  });
  const own = star != null && frame.figures.find((f) => f.id === star);
  if (own) nodes.push(<View key="star" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, zIndex: 999, transform: [{ translateX: own.x }, { translateY: own.y - clamp(FIGURE_H * own.s, 6, 140) }] }}><HeroStar x={0} y={0} /></View>);
  if (b) {
    const r = Math.max(2, b.s * 0.26);
    const z = ballZ == null ? n * 2 + 2 : ballZ;
    nodes.push(
      <View key="bsh" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: r * 2.4, height: r * 0.8, borderRadius: r, backgroundColor: "rgba(0,0,0,0.4)", zIndex: z, transform: [{ translateX: b.gx - r * 1.2 }, { translateY: b.gy - r * 0.4 }] }} />,
      <View key="ball" testID="stands-ball" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: "#FFFFFF", borderWidth: 0.6, borderColor: "#222", zIndex: z, transform: [{ translateX: b.x - r }, { translateY: b.y - r }] }} />,
    );
  }

  return (
    <View testID="stands-view" style={{ width, height, overflow: "hidden", backgroundColor: "#0A0A0A" }}>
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
        <Backdrop cw={cam.cw} ch={cam.ch} ops={scene.back} sky={light?.sky || null} glow={light?.glow ?? 0.55} />
        <View pointerEvents="none" style={[styles.layer, { width: cam.cw, height: cam.ch }]}>
          {nodes}
        </View>
        <Foreground cw={cam.cw} ch={cam.ch} ops={scene.fg} />
      </View>

      <SeatHud {...hud} />
    </View>
  );
}

const styles = trackStyles({
  layer: { position: "absolute", left: 0, top: 0 },
  label: { position: "absolute", width: 80, alignItems: "center" },
  labelText: { fontSize: 8, fontWeight: "800", color: "#fff", backgroundColor: "rgba(12,12,12,0.8)", paddingHorizontal: 4, borderRadius: 4, overflow: "hidden" },
  seatPill: {
    position: "absolute",
    left: 8,
    top: 8,
    maxWidth: "55%",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(12,12,12,0.75)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
  },
  seatKicker: { fontSize: 8, fontWeight: "900", color: "#C8C8C8", letterSpacing: 1 },
  seatName: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  seatSub: { fontSize: 9, fontWeight: "700", color: "#C9D2E3" },
  seatShut: { fontSize: 9, fontWeight: "800", color: "#FFC94A", marginTop: 2, maxWidth: 180 },
  arrow: {
    position: "absolute",
    top: "50%",
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(12,12,12,0.6)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.3)",
  },
  arrowOff: { opacity: 0.35 },
  toggle: { flexDirection: "row", borderRadius: 999, backgroundColor: "rgba(12,12,12,0.75)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)", padding: 2 },
  tBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  // (over the pitch: light in both modes, so not theme colours)
  tBtnOn: { backgroundColor: "rgba(250,250,250,0.2)" },
  tText: { fontSize: 10, fontWeight: "800", color: "#C8C8C8" },
  tTextOn: { color: "#FFFFFF" },
});

export default StandsView;
