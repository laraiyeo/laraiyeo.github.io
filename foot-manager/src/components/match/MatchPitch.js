import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { View, Text, StyleSheet, Platform, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";

// Native renders ~100 absolutely positioned views per frame; 30fps keeps the
// JS thread responsive while the simulation itself still steps every frame.
const MIN_RENDER_MS = Platform.OS === "web" ? 0 : 32;
// The stands view draws memoised figures moved by transforms (StandsView), so it
// runs at the same rate as the pitch view
const STANDS_RENDER_MS = MIN_RENDER_MS;
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Stop,
  Rect,
  Polygon,
  Polyline,
  Circle,
  Line,
  G,
} from "react-native-svg";
import { PITCH_L, PITCH_W } from "../../engine/choreographer";
import { resetPitch, resumePitch, startScript, stepPlayback, idleStep, skipScene, PLAYBACK_PACE } from "../../engine/playback";
import { placesOf, specOfModel } from "../world3d/spec";
import { buildStadiumScene, legacyLookModel } from "./stadiumModel";
import StandsView from "../stands/StandsView";
import Match3DView from "./Match3DView";
import HeroStar from "./HeroStar";
import { world3DReady } from "../world3d/glView";
import KitPattern from "../kit/KitPattern";
import { lastName } from "../../utils/playerName";
import WeatherLayer from "./WeatherLayer";
import { skyColors, surfaceTint, glowStrength } from "../../utils/matchConditions";

// ── Projection ───────────────────────────────────────────────────────────────
const S_FAR = 0.7;
const S_NEAR = 1.0;

export function makeProjector(cw, ch) {
  const ppm = (cw * 0.9) / PITCH_L;
  const farY = ch * 0.34;
  const nearY = ch * 0.93;
  const norm = (S_FAR + S_NEAR) / 2;
  const proj = (x, y, z = 0) => {
    const t = y / PITCH_W;
    const s = S_FAR + (S_NEAR - S_FAR) * t;
    const g = (S_FAR * t + ((S_NEAR - S_FAR) * t * t) / 2) / norm;
    return {
      x: cw / 2 + (x - PITCH_L / 2) * ppm * s,
      y: farY + (nearY - farY) * g - z * ppm * s * 0.85,
      s,
    };
  };
  proj.ppm = ppm;
  return proj;
}

/** Orthographic top-down projector for the 2D view. */
export function makeTopProjector(cw, ch) {
  const ppm = Math.min((cw * 0.94) / PITCH_L, (ch * 0.9) / PITCH_W);
  const ox = (cw - PITCH_L * ppm) / 2;
  const oy = (ch - PITCH_W * ppm) / 2;
  const proj = (x, y, z = 0) => ({ x: ox + x * ppm, y: oy + y * ppm - z * ppm * 0.35, s: 1 });
  proj.ppm = ppm;
  proj.top = true;
  return proj;
}

function pitchLinePolys(P) {
  const L = [];
  const seg = (x1, y1, x2, y2, n = 10) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(P(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t));
    }
    return pts;
  };
  const circle = (cx, cy, r, a0 = 0, a1 = Math.PI * 2, n = 36) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push(P(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
    return pts;
  };
  L.push([...seg(0, 0, PITCH_L, 0), ...seg(PITCH_L, 0, PITCH_L, PITCH_W), ...seg(PITCH_L, PITCH_W, 0, PITCH_W), ...seg(0, PITCH_W, 0, 0)]);
  L.push(seg(PITCH_L / 2, 0, PITCH_L / 2, PITCH_W));
  L.push(circle(PITCH_L / 2, PITCH_W / 2, 9.15));
  for (const left of [true, false]) {
    const gx = left ? 0 : PITCH_L;
    const d = left ? 1 : -1;
    L.push([P(gx, 13.84), ...seg(gx + d * 16.5, 13.84, gx + d * 16.5, 54.16), P(gx, 54.16)]);
    L.push([P(gx, 24.84), P(gx + d * 5.5, 24.84), P(gx + d * 5.5, 43.16), P(gx, 43.16)]);
    const a = Math.acos(5.5 / 9.15);
    L.push(left ? circle(11, 34, 9.15, -a, a, 16) : circle(94, 34, 9.15, Math.PI - a, Math.PI + a, 16));
  }
  return L;
}

// ── 2D top-down layer (FM-style tactical view) ──────────────────────────────
const TopLayer = memo(function TopLayer({ cw, ch, look, surface = null }) {
  const P = useMemo(() => makeTopProjector(cw, ch), [cw, ch]);
  const lines = useMemo(() => pitchLinePolys(P), [P]);
  const q = look?.pitchQuality || 1;
  const grassA = q >= 3 ? "#2F8F4E" : q === 2 ? "#2A8247" : "#26763F";
  const grassB = q >= 3 ? "#287E44" : "#226C3A";
  const stripes = [];
  for (let i = 0; i < 12; i++) {
    const a = P((PITCH_L / 12) * i, 0);
    const b = P((PITCH_L / 12) * (i + 1), PITCH_W);
    stripes.push({ x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, c: i % 2 ? grassA : grassB });
  }
  const tl = P(0, 0);
  const br = P(PITCH_L, PITCH_W);
  return (
    <Svg width={cw} height={ch} style={StyleSheet.absoluteFill}>
      <Rect x="0" y="0" width={cw} height={ch} fill="#0E2A1A" />
      <Rect x={tl.x - 6} y={tl.y - 6} width={br.x - tl.x + 12} height={br.y - tl.y + 12} fill={grassB} rx={4} />
      {stripes.map((s, i) => (
        <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.c} />
      ))}
      {surface ? <Rect x={tl.x} y={tl.y} width={br.x - tl.x} height={br.y - tl.y} fill={surface.fill} opacity={surface.opacity} /> : null}
      {lines.map((l, i) => (
        <Polyline key={`ln${i}`} points={ptsStr(l)} stroke="rgba(255,255,255,0.8)" strokeWidth={1.2} fill="none" />
      ))}
      {[0, PITCH_L].map((gx, i) => {
        const a = P(gx, 30.34);
        const b = P(gx + (i ? 1.8 : -1.8), 37.66);
        return <Rect key={`g${i}`} x={Math.min(a.x, b.x)} y={a.y} width={Math.abs(b.x - a.x)} height={b.y - a.y} fill="rgba(255,255,255,0.25)" stroke="#FFFFFF" strokeWidth={1.2} />;
      })}
      <Circle cx={P(52.5, 34).x} cy={P(52.5, 34).y} r={1.8} fill="#fff" />
      <Circle cx={P(11, 34).x} cy={P(11, 34).y} r={1.5} fill="#fff" />
      <Circle cx={P(94, 34).x} cy={P(94, 34).y} r={1.5} fill="#fff" />
    </Svg>
  );
});

/** A name over a player: in a box wider than the player, or Android squeezes it down to "E…". */
const NameLabel = ({ text }) => (
  <View style={styles.labelBox}>
    <View style={styles.label}>
      <Text style={styles.labelText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  </View>
);

// The plain panel striped, hooped and checked shirts have behind the number
const plateFor = (kit, shirt) => (kit && kit.pattern && kit.pattern !== "plain" ? { backgroundColor: shirt, borderRadius: 2, paddingHorizontal: 1, overflow: "hidden" } : null);

function Token({ id, number, sx, sy, size, shirt, label, down, highlight, kit, star = false }) {
  const numColor = kit ? kit.number.color : readableOn(shirt);
  return (
    <View testID={`sprite-${id}`} pointerEvents="none" style={{ position: "absolute", left: sx - size / 2, top: sy - size / 2, width: size, alignItems: "center" }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: shirt,
          borderWidth: highlight ? 2 : 1,
          borderColor: highlight ? "#FFFFFF" : "rgba(0,0,0,0.55)",
          alignItems: "center",
          justifyContent: "center",
          opacity: down ? 0.55 : 1,
          overflow: "hidden",
        }}
      >
        <KitPattern kit={kit} w={size} h={size} />
        <Text style={[{ fontSize: Math.max(6, size * 0.48), fontWeight: "900", color: numColor, includeFontPadding: false }, plateFor(kit, shirt)]}>{number}</Text>
      </View>
      {label ? (
        <NameLabel text={label} />
      ) : null}
      {star ? <HeroStar x={size / 2} y={label ? -14 : 0} /> : null}
    </View>
  );
}

const ptsStr = (pts) =>
  pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

// ── Static stadium + pitch layer ────────────────────────────────────────────
/** SVG elements for a list of stadium draw ops (see stadiumModel.buildStadiumScene). */
function renderOps(ops, prefix) {
  return ops.map((o, i) => {
    const key = `${prefix}${i}`;
    if (o.t === "poly") return <Polygon key={key} points={o.pts} fill={o.fill} stroke={o.stroke} strokeWidth={o.sw} opacity={o.op} />;
    if (o.t === "pl")
      return (
        <Polyline
          key={key}
          points={o.pts}
          fill="none"
          stroke={o.stroke}
          strokeWidth={o.sw}
          strokeDasharray={o.dash || undefined}
          strokeDashoffset={o.off || undefined}
          opacity={o.op}
        />
      );
    if (o.t === "line") return <Line key={key} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.stroke} strokeWidth={o.sw} opacity={o.op} />;
    if (o.t === "circle") return <Circle key={key} cx={o.cx} cy={o.cy} r={o.r} fill={o.fill} />;
    return <Rect key={key} x={o.x} y={o.y} width={o.w} height={o.h} fill={o.fill} opacity={o.op} />;
  });
}

const StadiumLayer = memo(function StadiumLayer({ cw, ch, look }) {
  const P = useMemo(() => makeProjector(cw, ch), [cw, ch]);
  const {
    homeColor,
    awayColor,
    pitchQuality = 1,
    boardColors = null,
    sky = null, // [top, bottom] (utils/matchConditions skyColors); null = night
    glow = 0.55, // floodlight halo strength
    surface = null, // snow lying / water on the grass
  } = look || {};
  // The ground itself: per-club stands, tiers, roofs, corners and crowd. Built once
  // per match/camera size — this layer is memoised and never re-renders per frame.
  const legacy = useMemo(() => (look?.model ? null : legacyLookModel(look || {})), [look]);
  const model = look?.model || legacy;
  const scene = useMemo(
    () => buildStadiumScene(P, model, { cw, ch, homeColor, awayColor }),
    [P, model, cw, ch, homeColor, awayColor],
  );
  const backEls = useMemo(() => renderOps(scene.back, "b"), [scene]);
  const frontEls = useMemo(() => renderOps(scene.front, "f"), [scene]);

  const lines = useMemo(() => {
    const L = [];
    const seg = (x1, y1, x2, y2, n = 10) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push(P(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t));
      }
      return pts;
    };
    const circle = (cx, cy, r, a0 = 0, a1 = Math.PI * 2, n = 36) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const a = a0 + ((a1 - a0) * i) / n;
        pts.push(P(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
      }
      return pts;
    };
    L.push(
      [...seg(0, 0, PITCH_L, 0), ...seg(PITCH_L, 0, PITCH_L, PITCH_W), ...seg(PITCH_L, PITCH_W, 0, PITCH_W), ...seg(0, PITCH_W, 0, 0)],
    );
    L.push(seg(PITCH_L / 2, 0, PITCH_L / 2, PITCH_W));
    L.push(circle(PITCH_L / 2, PITCH_W / 2, 9.15));
    for (const left of [true, false]) {
      const gx = left ? 0 : PITCH_L;
      const d = left ? 1 : -1;
      L.push([P(gx, 13.84), ...seg(gx + d * 16.5, 13.84, gx + d * 16.5, 54.16), P(gx, 54.16)]);
      L.push([P(gx, 24.84), P(gx + d * 5.5, 24.84), P(gx + d * 5.5, 43.16), P(gx, 43.16)]);
      const a = Math.acos(5.5 / 9.15);
      L.push(
        left
          ? circle(11, 34, 9.15, -a, a, 16)
          : circle(94, 34, 9.15, Math.PI - a, Math.PI + a, 16),
      );
    }
    return L;
  }, [P]);

  const stripes = useMemo(() => {
    const out = [];
    const n = 14;
    for (let i = 0; i < n; i += 2) {
      const x0 = (PITCH_L / n) * i;
      const x1 = (PITCH_L / n) * (i + 1);
      out.push([P(x0, 0), P(x1, 0), P(x1, PITCH_W), P(x0, PITCH_W)]);
    }
    return out;
  }, [P]);

  const boards = useMemo(() => {
    const segs = [];
    const n = 10;
    for (let i = 0; i < n; i++) {
      const x0 = -2 + ((PITCH_L + 4) * i) / n;
      const x1 = -2 + ((PITCH_L + 4) * (i + 1)) / n;
      segs.push({
        pts: [P(x0, -1.2, 0), P(x1, -1.2, 0), P(x1, -1.2, 1), P(x0, -1.2, 1)],
        c: boardColors?.length ? boardColors[i % boardColors.length] : i % 2 ? homeColor : "#1C2942",
      });
    }
    return segs;
  }, [P, homeColor, boardColors]);

  const goals = useMemo(
    () =>
      [0, PITCH_L].map((gx) => {
        const back = gx === 0 ? -2 : PITCH_L + 2;
        const y1 = 30.34;
        const y2 = 37.66;
        const h = 2.44;
        return {
          posts: [
            [P(gx, y1, 0), P(gx, y1, h)],
            [P(gx, y2, 0), P(gx, y2, h)],
            [P(gx, y1, h), P(gx, y2, h)],
          ],
          net: [
            P(gx, y1, h),
            P(back, y1, h * 0.6),
            P(back, y2, h * 0.6),
            P(gx, y2, h),
            P(gx, y2, 0),
            P(back, y2, 0),
            P(back, y1, 0),
            P(gx, y1, 0),
          ],
        };
      }),
    [P],
  );

  const grassA = pitchQuality >= 3 ? "#228043" : pitchQuality === 2 ? "#1D743C" : "#1A6434";
  const grassB = pitchQuality >= 3 ? "#186A33" : "#14532A";
  const c = (x, y) => P(x, y);

  return (
    <Svg width={cw} height={ch} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={sky ? sky[0] : "#0A0A0A"} />
          <Stop offset="1" stopColor={sky ? sky[1] : "#0D1A2E"} />
        </LinearGradient>
        <LinearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={grassB} />
          <Stop offset="1" stopColor={grassA} />
        </LinearGradient>
        <RadialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFF4C8" stopOpacity={String(glow)} />
          <Stop offset="1" stopColor="#FFF4C8" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={cw} height={ch} fill="url(#sky)" />
      {backEls}
      {boards.map((b, i) => (
        <Polygon key={`bd${i}`} points={ptsStr(b.pts)} fill={b.c} opacity={0.9} />
      ))}
      <Polygon
        points={ptsStr([P(-4, -1), P(PITCH_L + 4, -1), P(PITCH_L + 6, PITCH_W + 4), P(-6, PITCH_W + 4)])}
        fill={grassB}
      />
      <Polygon points={ptsStr([P(0, 0), P(PITCH_L, 0), P(PITCH_L, PITCH_W), P(0, PITCH_W)])} fill="url(#grass)" />
      {stripes.map((s, i) => (
        <Polygon key={`st${i}`} points={ptsStr(s)} fill="rgba(255,255,255,0.045)" />
      ))}
      {surface ? <Polygon points={ptsStr([P(-4, -1), P(PITCH_L + 4, -1), P(PITCH_L + 6, PITCH_W + 4), P(-6, PITCH_W + 4)])} fill={surface.fill} opacity={surface.opacity} /> : null}
      {lines.map((l, i) => (
        <Polyline key={`ln${i}`} points={ptsStr(l)} stroke="rgba(255,255,255,0.75)" strokeWidth={1.2} fill="none" />
      ))}
      <Circle cx={c(52.5, 34).x} cy={c(52.5, 34).y} r={1.6} fill="#fff" />
      <Circle cx={c(11, 34).x} cy={c(11, 34).y} r={1.4} fill="#fff" />
      <Circle cx={c(94, 34).x} cy={c(94, 34).y} r={1.4} fill="#fff" />
      {goals.map((g, i) => (
        <G key={`g${i}`}>
          <Polygon points={ptsStr(g.net)} fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.35)" strokeWidth={0.7} />
          {g.posts.map((p, j) => (
            <Line key={j} x1={p[0].x} y1={p[0].y} x2={p[1].x} y2={p[1].y} stroke="#FFFFFF" strokeWidth={2} />
          ))}
        </G>
      ))}
      {frontEls}
    </Svg>
  );
});

// ── Sprites ─────────────────────────────────────────────────────────────────
const SKIN = ["#F2CBA8", "#D9A274", "#B97A4E", "#8D5A3B", "#5E3A24"];

function skinFor(id) {
  const s = String(id);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return SKIN[h % SKIN.length];
}

function readableOn(hex) {
  const h = (hex || "#000000").replace("#", "");
  if (h.length !== 6) return "#000";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#0B1220" : "#FFFFFF";
}

function Sprite({ id, number, sx, sy, s, unit, shirt, down, label, kit, star = false }) {
  const h = 13 * unit * s;
  const w = 7 * unit * s;
  const head = 3 * unit * s;
  const skin = skinFor(id);
  if (down) {
    return (
      <View testID={`sprite-${id}`} pointerEvents="none" style={{ position: "absolute", left: sx - h * 0.55, top: sy - w }}>
        <View style={{ width: h * 0.8, height: w * 0.9, backgroundColor: shirt, borderRadius: w / 3, borderWidth: 0.5, borderColor: "rgba(0,0,0,0.5)" }} />
        <View style={{ position: "absolute", left: h * 0.78, top: w * 0.45 - head, width: head * 2, height: head * 2, borderRadius: head, backgroundColor: skin }} />
        {star ? <HeroStar x={h * 0.5} y={-2} /> : null}
      </View>
    );
  }
  const numColor = kit ? kit.number.color : readableOn(shirt);
  const leg = { width: w * 0.34, height: h * 0.36, backgroundColor: kit ? kit.shorts.color : "#151515", borderBottomLeftRadius: 2, borderBottomRightRadius: 2, overflow: "hidden", justifyContent: "flex-end" };
  return (
    <View testID={`sprite-${id}`} pointerEvents="none" style={{ position: "absolute", left: sx - w, top: sy - h - head * 1.7, width: w * 2, alignItems: "center" }}>
      {label ? (
        <NameLabel text={label} />
      ) : null}
      {star ? <HeroStar x={w} y={label ? -14 : 0} /> : null}
      <View style={{ width: head * 2, height: head * 2, borderRadius: head, backgroundColor: skin, marginBottom: -head * 0.25, zIndex: 2 }} />
      <View style={{ width: w, height: h * 0.6, backgroundColor: shirt, borderTopLeftRadius: w * 0.4, borderTopRightRadius: w * 0.4, borderBottomLeftRadius: 1.5, borderBottomRightRadius: 1.5, borderWidth: 0.6, borderColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        <KitPattern kit={kit} w={w} h={h * 0.6} />
        {h > 15 ? (
          <Text style={[{ fontSize: Math.max(5, h * 0.28), fontWeight: "900", color: numColor, includeFontPadding: false }, plateFor(kit, shirt)]}>{number}</Text>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: w * 0.14 }}>
        <View style={leg}>{kit ? <View style={{ height: "48%", backgroundColor: kit.socks.color }} /> : null}</View>
        <View style={leg}>{kit ? <View style={{ height: "48%", backgroundColor: kit.socks.color }} /> : null}</View>
      </View>
    </View>
  );
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function gkShirt(teamColor) {
  return readableOn(teamColor) === "#FFFFFF" ? "#FFD23F" : "#2EC4B6";
}

/** The cameras the pitch view offers, in the order the camera button steps through them. */
export const pitchCameras = () => (world3DReady() ? ["wide", "broadcast", "goal", "free", "top"] : ["wide", "broadcast", "top"]);
export const CAMERA_LABEL = { wide: "Wide", broadcast: "TV", goal: "Goal", free: "Free", top: "2D" };
export const nextCamera = (c) => {
  const l = pitchCameras();
  return l[(l.indexOf(c) + 1) % l.length];
};

/**
 * MatchPitch — the match renderer: in 3D (Match3DView) where the device can,
 * else as a 2.5D broadcast view; camera "top" is always the flat 2D board.
 *
 * Imperative API (ref):
 *   reset(ctx)            place everyone in kickoff shape
 *   play(script, ctx)     → Promise resolved when the script finishes
 *   resume(ctx, {side, ax}) put the teams in shape around the ball (after a fast-forward)
 *   getPositions(), getBall()
 *   getPlaces()           where the tunnel, the benches, the boards and the fans are (engine/scenes.js)
 *   skipScene()           on to what comes after the walk out, a celebration or the trophy
 *
 * ctx = { dirs, onPitch: {home, away}, formations: {home, away}, roster: {id: player} }
 *
 * homeKit / awayKit (optional) = { outfield, keeper } kit specs from
 * utils/kits.js resolveMatchKits: players wear them (shirt pattern, shorts,
 * socks, number colour). Without them (Ultimate Team) homeColor/awayColor.
 *
 * gone = { home, away }: the share of each side's fans who have left (utils/crowdMood.js).
 *
 * mate = { id, side, player, up }: your own player (player career) while he's on
 * the bench, `up` when he's warming up; camera "bench" stays on him.
 *
 * onStage(kind, was) is called when a scene (engine/scenes.js) begins or ends:
 * the "walkout" lasts until the banner for the kick-off.
 *
 * onCue(cue) is called when a frame with a `cue` starts (the shootout
 * scoreboard in MatchDayScreen).
 *
 * active=false (Key mode fast-forward, the pitch hidden behind a simplified
 * view) stops the animation/render loop altogether; state is kept.
 */
/** What the button says while a scene is on (engine/scenes.js). */
const SKIPS = { walkout: "Skip to kick-off", goal: "Skip", trophy: "Skip" };

const MatchPitch = forwardRef(function MatchPitch(
  { width: fullW, height: fullH, win = null, noteLeft = 8, star = null, track = "player", look, homeColor, awayColor, homeKit = null, awayKit = null, paused, speed = 1, camera = "wide", onGoalShown, onCue = null, active = true, standNames = null, conditions = null, minute = 0, clubName = "", score = null, gone = null, mate = null, onStage = null },
  ref,
) {
  // win: the picture is only part of the box it's in (screens/player/PlayerMatchScreen); noteLeft: where the small caption starts (beside the map there); star: whose head the star is over; track: what the camera goes with ("player": him, "ball")
  const width = win ? win.width : fullW, height = win ? win.height : fullH;
  const top = camera === "top";
  const [flat, setFlat] = useState(() => !world3DReady()); // no 3D here (or it gave up)
  const solid = !flat && !top;
  const view3d = useRef(null);
  const solidRef = useRef(solid);
  solidRef.current = solid;
  const noFlat = useCallback(() => setFlat(true), []);
  // On your own player, on the pitch or by the bench ("eyes": what he sees; the flat views have no eyes, and a plain bench, so they stay close to him)
  const onBench = camera === "bench" || camera === "eyes";
  // (a player career's match has him in the middle of the picture, whichever view it is)
  const zoom = onBench ? 2.6 : camera === "broadcast" || camera === "goal" ? 1.75 : star != null ? 1.45 : 1;
  const cw = width * zoom;
  const ch = height * zoom;
  const P = useMemo(() => (top ? makeTopProjector(cw, ch) : makeProjector(cw, ch)), [cw, ch, top]);
  // Stable identity so the memoised stadium layer is skipped on every animation frame
  // Weather and light (utils/matchConditions.js): the sky, the lamps and the grass change
  // in steps through the match (every 5 minutes), so the memoised layers rarely redraw
  const lightStep = Math.round((minute || 0) / 5);
  const lightLook = useMemo(
    () => (conditions ? { sky: skyColors(conditions, lightStep * 5), glow: glowStrength(conditions, lightStep * 5), surface: surfaceTint(conditions) } : null),
    [conditions, lightStep],
  );
  const stadiumLook = useMemo(() => ({ ...look, homeColor, awayColor, ...(lightLook || {}) }), [look, homeColor, awayColor, lightLook]);
  // Wide view gets slightly chunkier sprites so players stay readable on phones.
  const unit = (width / 390) * zoom * (zoom > 1 ? 1.1 : 1.3);

  const [, setTick] = useState(0);
  const posRef = useRef({});
  const ballRef = useRef({ x: PITCH_L / 2, y: PITCH_W / 2, z: 0 });
  const refPos = useRef({ x: PITCH_L / 2 - 6, y: PITCH_W / 2 + 8 });
  const camRef = useRef({ ox: 0, oy: 0, init: false });
  const ctxRef = useRef(null);
  const slotsRef = useRef({ home: {}, away: {} });
  const playRef = useRef(null);
  const heldRef = useRef(false);
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const ovRef = useRef({ banner: null, caption: null, card: null, sub: null, flash: 0, carrier: null, medic: null, flag: null });
  const hiddenRef = useRef(new Set());
  const ghostRef = useRef([]);
  const onGoalRef = useRef(onGoalShown);
  const onCueRef = useRef(onCue);
  const onStageRef = useRef(onStage), stageSeen = useRef(null);
  onStageRef.current = onStage;
  const seat = mate ? { x: PITCH_L / 2 + (mate.side === "home" ? -13.5 : 13.5) * (mate.up ? 1.7 : 1), y: PITCH_W + (mate.up ? 1.4 : 2.6) } : null;
  const seatRef = useRef(null);
  seatRef.current = seat;
  const lastTs = useRef(0);
  const holderRef = useRef(null);
  const anchorRef = useRef({ x: PITCH_L / 2, y: PITCH_W / 2 });
  const lastRender = useRef(0);
  const seen = useRef({}); // the overlay last rendered (3D)
  const lookRef = useRef(look);
  lookRef.current = look;
  const starRef = useRef(star);
  starRef.current = star;
  const trackRef = useRef(track);
  trackRef.current = track;
  const placesFor = useRef({ key: null, at: null });

  // camera "stands": the match from a seat in the stands (components/stands/StandsView)
  const standsRef = useRef(false);
  standsRef.current = camera === "stands";
  pausedRef.current = paused;
  speedRef.current = speed;
  onGoalRef.current = onGoalShown;
  onCueRef.current = onCue;

  // All motion lives in engine/playback.js (headless-testable); this component
  // owns the state boxes and renders them.
  const S = useMemo(
    () => ({ posRef, ballRef, refPos, ctxRef, slotsRef, playRef, ovRef, hiddenRef, ghostRef, holderRef, anchorRef, onGoalRef, onCueRef, logRef: { current: world3DReady() ? [] : null }, clockRef: { current: 0 }, stageRef: { current: null }, idleRef: { current: true }, focusRef: { current: null } }),
    [],
  );

  useImperativeHandle(
    ref,
    () => ({
      reset(ctx) {
        resetPitch(S, ctx);
        setTick((t) => t + 1);
      },
      resume(ctx, opts) {
        const done = resumePitch(S, ctx, opts);
        setTick((t) => t + 1);
        return done;
      },
      getPositions() {
        return { ...posRef.current };
      },
      getBall() {
        return { ...ballRef.current };
      },
      getPlaces() {
        const model = lookRef.current?.model || legacyLookModel(lookRef.current || {});
        const p = placesFor.current;
        if (p.key !== model.key) Object.assign(p, { key: model.key, at: placesOf(specOfModel(model)) });
        return p.at;
      },
      skipScene() {
        return skipScene(S);
      },
      isPlaying() {
        return !!playRef.current;
      },
      // For a chance you play yourself (components/play/ArcadeStage), which moves everybody itself
      /** Hands the players over (on) and takes them back. */
      hold(on) {
        heldRef.current = !!on;
        S.focusRef.current = null;
        if (on) {
          playRef.current = null;
          S.stageRef.current = null;
          Object.assign(ovRef.current, { banner: null, caption: null, card: null, sub: null, flash: 0, medic: null, flag: null });
          hiddenRef.current.clear();
          ghostRef.current = [];
        }
        setTick((t) => t + 1);
      },
      refs: () => S,
      solid: () => solidRef.current,
      draw: (dt, pace) => view3d.current?.frame(S, dt, pace),
      project: (x, y, z) => view3d.current?.project(x, y, z) || null,
      ballOn: () => view3d.current?.ballOn?.() || null,
      cut: () => view3d.current?.cut(),
      play(script, ctx) {
        return new Promise((resolve) => startScript(S, script, ctx, resolve));
      },
    }),
    [S],
  );

  useEffect(() => {
    if (!active) return undefined;
    let raf = null, bad = 0;
    const turn = (ts) => {
      const rawDt = lastTs.current ? Math.min(0.05, (ts - lastTs.current) / 1000) : 0.016;
      lastTs.current = ts;
      if (!solidRef.current && S.logRef.current?.length > 40) S.logRef.current.length = 0; // (only the 3D view reads it)
      if (heldRef.current) return;
      const ov = ovRef.current;
      if (!pausedRef.current) {
        // Between scripts the players keep moving off the ball (never a frozen pitch)
        const pitchMs = rawDt * speedRef.current * PLAYBACK_PACE * 1000;
        if (playRef.current) stepPlayback(S, pitchMs);
        else idleStep(S, pitchMs);
      }
      {
        const was = stageSeen.current, f = playRef.current?.script?.frames?.[playRef.current.idx];
        const kind = S.stageRef.current?.kind || (was === "walkout" && f?.mode === "kickoff" && !ov.banner ? was : null);
        if (kind !== was) {
          stageSeen.current = kind;
          onStageRef.current?.(kind, was);
        }
      }
      if (ov.flash > 0) ov.flash = Math.max(0, ov.flash - rawDt * 1.6);

      if (solidRef.current) {
        // 3D draws itself; React only hears about the banners over it
        view3d.current?.frame(S, rawDt, pausedRef.current ? 0 : speedRef.current * PLAYBACK_PACE);
        const sig = seen.current, fl = Math.ceil(ov.flash * 12), on = S.stageRef.current?.kind || null;
        if (sig.on !== on || sig.banner !== ov.banner || sig.caption !== ov.caption || sig.sub !== ov.sub || sig.fl !== fl) {
          seen.current = { banner: ov.banner, caption: ov.caption, sub: ov.sub, fl, on };
          setTick((t) => (t + 1) % 1000000);
        }
        return;
      }

      const cam = camRef.current;
      if (zoom > 1) {
        const him = starRef.current != null && (onBench || trackRef.current !== "ball") && !hiddenRef.current.has(starRef.current) ? posRef.current[starRef.current] : null;
        const look = him || (onBench && seatRef.current) || ballRef.current, bp = P(look.x, look.y, 0), free = top && !!him; // (over the edge of the board, there's grass)
        const tx = free ? width / 2 - bp.x : Math.min(0, Math.max(width - cw, width / 2 - bp.x));
        const ty = free ? height / 2 - bp.y : Math.min(0, Math.max(height - ch, height * 0.55 - bp.y));
        if (!cam.init) {
          cam.ox = tx;
          cam.oy = ty;
          cam.init = true;
        } else {
          const k = Math.min(1, rawDt * (him ? 7 : 3));
          cam.ox += (tx - cam.ox) * k;
          cam.oy += (ty - cam.oy) * k;
        }
      } else {
        cam.ox = 0;
        cam.oy = 0;
      }
      if (ts - lastRender.current >= (standsRef.current ? STANDS_RENDER_MS : MIN_RENDER_MS)) {
        lastRender.current = ts;
        setTick((t) => (t + 1) % 1000000);
      }
    };
    // One bad frame never ends the match: it's left out, and a move that keeps failing is over
    const loop = (ts) => {
      raf = requestAnimationFrame(loop);
      try {
        turn(ts);
        bad = 0;
      } catch (e) {
        if (++bad === 1) console.warn("match view:", e?.message || e);
        if (bad % 5) return;
        const pl = playRef.current;
        playRef.current = null;
        S.stageRef.current = null;
        pl?.resolve?.();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      lastTs.current = 0;
    };
  }, [P, zoom, width, height, cw, ch, S, active, onBench, top]);

  useEffect(() => {
    camRef.current.init = false;
  }, [camera]);

  // ── Render ──
  // The goal's banner and "Skip": well clear of the bottom edge (and of a phone's own bar, when it's the whole screen)
  const goalUp = { bottom: Math.max(44, Math.round(height * 0.22)) };
  const ctx = ctxRef.current;
  const ov = ovRef.current;
  const sprites = [];
  if (ctx && !solid) {
    const entries = [
      ...ctx.onPitch.home.map((p) => ({ p, side: "home" })),
      ...ctx.onPitch.away.map((p) => ({ p, side: "away" })),
      ...ghostRef.current
        .map((g) => (ctx.roster?.[g.id] ? { p: ctx.roster[g.id], side: g.side } : null))
        .filter(Boolean),
    ];
    const seen = new Set();
    for (const e of entries) {
      if (seen.has(e.p.id) || hiddenRef.current.has(e.p.id)) continue;
      seen.add(e.p.id);
      const pos = posRef.current[e.p.id];
      if (!pos) continue;
      sprites.push({ ...e, pos, pr: P(pos.x, pos.y, 0) });
    }
    // Your own player waits by the bench
    if (mate?.player && seat && !seen.has(mate.id) && camera !== "stands") sprites.push({ p: mate.player, side: mate.side, pos: seat, pr: P(seat.x, seat.y, 0) });
    sprites.sort((a, b) => a.pos.y - b.pos.y);
  }
  const ball = ballRef.current;
  const ballG = P(ball.x, ball.y, 0);
  const ballA = P(ball.x, ball.y, ball.z);
  const refP = P(refPos.current.x, refPos.current.y, 0);
  const cam = camRef.current;
  const ballR = top ? Math.max(2.4, P.ppm * 0.55) : Math.max(2, 2.4 * unit * ballG.s);
  const tokenSize = Math.max(11, P.ppm * 3.1);
  let ballIdx = sprites.findIndex((s) => s.pos.y > ball.y);
  if (ballIdx < 0) ballIdx = sprites.length;

  const nodes = [];
  const pushBall = () => {
    nodes.push(
      <View key="bshadow" pointerEvents="none" style={{ position: "absolute", left: ballG.x - ballR * 1.2, top: ballG.y - ballR * 0.45, width: ballR * 2.4, height: ballR * 0.9, borderRadius: ballR, backgroundColor: "rgba(0,0,0,0.4)" }} />,
      <View key="ball" testID="match-ball" pointerEvents="none" style={{ position: "absolute", left: ballA.x - ballR, top: ballA.y - ballR * 2, width: ballR * 2, height: ballR * 2, borderRadius: ballR, backgroundColor: "#FFFFFF", borderWidth: 0.8, borderColor: "#222" }} />,
    );
  };
  // (The stands view draws its own figures from `sprites`)
  if (solid || camera === "stands"); // drawn elsewhere
  else sprites.forEach((s, i) => {
    if (i === ballIdx && !top) pushBall();
    const teamColor = s.side === "home" ? homeColor : awayColor;
    // Club kits (utils/kits.js resolveMatchKits) when given; else plain colours
    const sideKit = s.side === "home" ? homeKit : awayKit;
    const kit = sideKit ? (s.p.position === "GK" ? sideKit.keeper : sideKit.outfield) || null : null;
    const shirt = kit ? kit.primary : s.p.position === "GK" ? gkShirt(teamColor) : teamColor;
    if (top) {
      nodes.push(
        <Token
          key={`tk-${s.p.id}`}
          id={s.p.id}
          number={s.p.jerseyNumber || ""}
          sx={s.pr.x}
          sy={s.pr.y}
          size={tokenSize}
          shirt={shirt}
          kit={kit}
          star={star != null && s.p.id === star}
          down={s.pos.down}
          highlight={ov.carrier === s.p.id}
          label={ov.carrier === s.p.id ? lastName(s.p.name) : null}
        />,
      );
      return;
    }
    nodes.push(
      <View key={`sh-${s.p.id}`} pointerEvents="none" style={{ position: "absolute", left: s.pr.x - 5 * unit * s.pr.s, top: s.pr.y - 1.6 * unit * s.pr.s, width: 10 * unit * s.pr.s, height: 3.2 * unit * s.pr.s, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.32)" }} />,
      <Sprite
        key={`sp-${s.p.id}`}
        id={s.p.id}
        number={s.p.jerseyNumber || ""}
        sx={s.pr.x}
        sy={s.pr.y}
        s={s.pr.s}
        unit={unit}
        shirt={shirt}
        kit={kit}
        star={star != null && s.p.id === star}
        down={s.pos.down}
        label={ov.carrier === s.p.id ? lastName(s.p.name) : null}
      />,
    );
  });
  if (!solid && camera !== "stands" && (top || ballIdx >= sprites.length)) pushBall();

  const cardPos = ov.card ? P(ov.card.at.x, ov.card.at.y) : null;
  const medicPos = ov.medic ? P(ov.medic.x, ov.medic.y) : null;
  const flagPos = ov.flag ? P(ov.flag.x, ov.flag.y) : null;
  const bannerKind = ov.banner?.kind;
  const darkText = bannerKind === "goal" || (bannerKind === "card" && ov.banner.card !== "red");

  return (
    <View testID="match-pitch" style={{ width: fullW, height: fullH, overflow: "hidden", backgroundColor: "#0A0A0A" }}>
      {flat ? null : (
        <Match3DView
          ref={view3d}
          width={fullW}
          height={fullH}
          win={win}
          star={star}
          track={track}
          mate={mate}
          look={look}
          clubName={clubName}
          homeColor={homeColor}
          awayColor={awayColor}
          homeKit={homeKit}
          awayKit={awayKit}
          camera={top ? "wide" : camera}
          conditions={conditions}
          minute={minute}
          score={score}
          standNames={standNames}
          gone={gone}
          hidden={top}
          onFail={noFlat}
        />
      )}
      <View pointerEvents="box-none" style={win ? { position: "absolute", left: win.x, top: win.y, width, height, overflow: "hidden", backgroundColor: top ? "#0E2A1A" : undefined } : [StyleSheet.absoluteFill, top && { backgroundColor: "#0E2A1A" }]}>
      {solid ? null : camera === "stands" ? (
        <StandsView star={star} width={width} height={height} look={look} light={lightLook} homeColor={homeColor} awayColor={awayColor} homeKit={homeKit} awayKit={awayKit} sprites={sprites} ball={ball} refPos={refPos.current} carrier={ov.carrier} standNames={standNames} />
      ) : (
      <View style={{ position: "absolute", width: cw, height: ch, left: cam.ox, top: cam.oy }}>
        {top ? <TopLayer cw={cw} ch={ch} look={look} surface={lightLook?.surface || null} /> : <StadiumLayer cw={cw} ch={ch} look={stadiumLook} />}
        {top ? (
          <View pointerEvents="none" style={{ position: "absolute", left: refP.x - tokenSize * 0.3, top: refP.y - tokenSize * 0.3, width: tokenSize * 0.6, height: tokenSize * 0.6, borderRadius: tokenSize, backgroundColor: "#111", borderWidth: 1, borderColor: "#E9C46A" }} />
        ) : (
        <View pointerEvents="none" style={{ position: "absolute", left: refP.x - 3 * unit * refP.s, top: refP.y - 12 * unit * refP.s, width: 6 * unit * refP.s, height: 11 * unit * refP.s, borderRadius: 2, backgroundColor: "#111", borderTopWidth: 3 * unit * refP.s, borderTopColor: "#E9C46A" }} />
        )}
        {nodes}
        {cardPos ? (
          <View pointerEvents="none" style={{ position: "absolute", left: cardPos.x - 5 * unit, top: cardPos.y - 34 * unit, width: 10 * unit, height: 14 * unit, borderRadius: 2, backgroundColor: ov.card.color === "red" ? "#E63946" : "#FFD23F", borderWidth: 1, borderColor: "#000" }} />
        ) : null}
        {medicPos ? (
          <View pointerEvents="none" style={[styles.medic, { left: medicPos.x - 8, top: medicPos.y - 28 * unit }]}>
            <Text style={styles.medicText}>+</Text>
          </View>
        ) : null}
        {flagPos ? (
          <View pointerEvents="none" style={{ position: "absolute", left: flagPos.x, top: flagPos.y - 22 * unit, width: 9 * unit, height: 7 * unit, backgroundColor: "#FFD23F", borderLeftWidth: 1.5, borderLeftColor: "#fff" }} />
        ) : null}
      </View>
      )}

      {conditions && !solid ? <WeatherLayer cond={conditions} minute={minute} width={width} height={height} paused={!active} scale={top ? 0.8 : 1} /> : null}

      {ov.flash > 0 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(255,255,255,${(ov.flash * 0.5).toFixed(3)})` }]} />
      ) : null}

      {ov.caption ? (
        <View pointerEvents="none" style={[styles.caption, { left: noteLeft }]}>
          <Text style={styles.captionText}>{ov.caption}</Text>
        </View>
      ) : null}

      {ov.sub ? (
        <View pointerEvents="none" style={styles.subBoard} testID="sub-board">
          <Text style={styles.subTitle}>SUBSTITUTION{ov.sub.reason === "injury" ? " · INJURY" : ""}</Text>
          <View style={styles.subRow}>
            <Text style={[styles.subArrow, { color: "#00E08A" }]}>▶</Text>
            <Text style={styles.subName} numberOfLines={1}>{ov.sub.inName}</Text>
          </View>
          <View style={styles.subRow}>
            <Text style={[styles.subArrow, { color: "#FF5C7A" }]}>◀</Text>
            <Text style={[styles.subName, { color: "#C9D2E3" }]} numberOfLines={1}>{ov.sub.outName}</Text>
          </View>
        </View>
      ) : null}

      {SKIPS[S.stageRef.current?.kind] ? (
        <TouchableOpacity testID="skip-scene" accessibilityRole="button" accessibilityLabel={SKIPS[S.stageRef.current.kind]} hitSlop={8} style={[styles.skip, S.stageRef.current.kind === "goal" && goalUp]} onPress={() => skipScene(S)}>
          <Text style={styles.skipText}>{SKIPS[S.stageRef.current.kind]}</Text>
          <Text style={styles.skipText}>»</Text>
        </TouchableOpacity>
      ) : null}

      {ov.banner ? (
        <View pointerEvents="none" style={[styles.bannerWrap, camera === "bench" && styles.bannerAside, S.stageRef.current?.kind === "goal" && [styles.bannerLow, goalUp]]} testID="pitch-banner">
          <View
            style={[
              styles.banner,
              bannerKind === "goal" && { backgroundColor: "#00E08A" },
              bannerKind === "card" && { backgroundColor: ov.banner.card === "red" ? "#E63946" : "#FFD23F" },
              bannerKind === "penalty" && { backgroundColor: "#FF8C42" },
              bannerKind === "save" && { backgroundColor: "#4DA3FF" },
            ]}
          >
            <Text style={[styles.bannerText, darkText && { color: "#06140D" }]}>{ov.banner.label}</Text>
            {ov.banner.sub ? (
              <Text style={[styles.bannerSub, darkText && { color: "rgba(0,0,0,0.72)" }]} numberOfLines={1}>
                {ov.banner.sub}
              </Text>
            ) : null}
            {ov.banner.sub2 ? (
              <Text style={[styles.bannerSub2, darkText && { color: "rgba(0,0,0,0.6)" }]} numberOfLines={1}>
                {ov.banner.sub2}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      </View>
    </View>
  );
});

const styles = trackStyles({
  labelBox: { position: "absolute", bottom: "100%", left: "50%", width: 140, marginLeft: -70, marginBottom: 2, alignItems: "center" },
  label: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: "rgba(12,12,12,0.8)",
  },
  labelText: { fontSize: 8, fontWeight: "800", color: "#fff" },
  medic: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 3,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  skip: { position: "absolute", right: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: "rgba(12,12,12,0.78)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.35)" },
  skipText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  medicText: { color: "#E63946", fontWeight: "900", fontSize: 13, lineHeight: 15 },
  caption: {
    position: "absolute",
    left: 8,
    bottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(12,12,12,0.75)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
  },
  captionText: { color: "#E6ECF5", fontSize: 10, fontWeight: "800", letterSpacing: 0.4 },
  subBoard: {
    position: "absolute",
    right: 8,
    top: 8,
    width: 150,
    padding: 8,
    borderRadius: 8,
    backgroundColor: "rgba(12,12,12,0.9)",
    borderWidth: 1,
    borderColor: "#FFC94A",
  },
  subTitle: { fontSize: 9, fontWeight: "900", color: "#FFC94A", letterSpacing: 1, marginBottom: 4 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  subArrow: { fontSize: 10, fontWeight: "900" },
  subName: { flex: 1, fontSize: 12, fontWeight: "800", color: "#fff" },
  bannerWrap: { position: "absolute", left: 0, right: 0, top: "26%", alignItems: "center" },
  bannerAside: { top: 10, left: 10, alignItems: "flex-start" }, // (the picture is of your own player: not over his face)
  bannerLow: { top: "auto", left: 12, alignItems: "flex-start" }, // (while they celebrate: not over the scorer)
  banner: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "rgba(19,19,19,0.92)",
    alignItems: "center",
    maxWidth: "86%",
  },
  bannerText: { fontSize: 22, fontWeight: "900", color: "#fff", letterSpacing: 2 },
  bannerSub: { fontSize: 12, fontWeight: "800", color: "#C9D2E3", marginTop: 1 },
  bannerSub2: { fontSize: 10, fontWeight: "700", color: "#C8C8C8", marginTop: 1 }, // (over the pitch: light in both modes)
});

// Memoised: the match screen re-renders for every commentary line and clock
// tick, but the pitch only needs to when its own props change (it animates
// itself from refs).
export default memo(MatchPitch);
