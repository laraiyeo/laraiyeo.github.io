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
import { View, Text, StyleSheet, Platform } from "react-native";

// Native renders ~100 absolutely positioned views per frame; 30fps keeps the
// JS thread responsive while the simulation itself still steps every frame.
const MIN_RENDER_MS = Platform.OS === "web" ? 0 : 32;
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
import {
  PITCH_L,
  PITCH_W,
  buildSlotTable,
  shapeTarget,
} from "../../engine/choreographer";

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
const TopLayer = memo(function TopLayer({ cw, ch, look }) {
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

function Token({ id, number, sx, sy, size, shirt, label, down, highlight }) {
  const numColor = readableOn(shirt);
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
        }}
      >
        <Text style={{ fontSize: Math.max(6, size * 0.48), fontWeight: "900", color: numColor, includeFontPadding: false }}>{number}</Text>
      </View>
      {label ? (
        <View style={[styles.label, { marginTop: 1 }]}>
          <Text style={styles.labelText} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const ptsStr = (pts) =>
  pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

function rand01(i) {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

// ── Static stadium + pitch layer ────────────────────────────────────────────
const StadiumLayer = memo(function StadiumLayer({ cw, ch, look }) {
  const P = useMemo(() => makeProjector(cw, ch), [cw, ch]);
  const {
    homeColor,
    awayColor,
    seatColor = "#8E8E93",
    standHeight = 3,
    tiers = 1,
    roof = false,
    floodlights = 2,
    pitchQuality = 1,
  } = look || {};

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

  const stand = useMemo(() => {
    const depth = 6 + standHeight * 1.6;
    const height = 4 + standHeight * 1.9;
    const poly = [
      P(-14, -2.5, 0),
      P(PITCH_L + 14, -2.5, 0),
      P(PITCH_L + 14, -2.5 - depth, height),
      P(-14, -2.5 - depth, height),
    ];
    const tierLines = [];
    for (let t = 1; t < tiers; t++) {
      const f = t / tiers;
      tierLines.push([
        P(-14, -2.5 - depth * f, height * f),
        P(PITCH_L + 14, -2.5 - depth * f, height * f),
      ]);
    }
    const dots = [];
    const rows = 5 + Math.round(standHeight * 1.6);
    const cols = 64;
    for (let r = 0; r < rows; r++) {
      const f = (r + 0.5) / rows;
      for (let c = 0; c < cols; c++) {
        const h = rand01(r * 131 + c * 7 + 1);
        if (h < 0.16) continue;
        const x = -12 + ((PITCH_L + 24) * (c + rand01(c * 3 + r) * 0.6)) / cols;
        const p = P(x, -2.5 - depth * f, height * f);
        const color =
          h > 0.84 ? awayColor : h > 0.42 ? homeColor : h > 0.3 ? "#E8E8E8" : seatColor;
        dots.push({ x: p.x, y: p.y, c: color, r: Math.max(0.9, p.s * 1.3) });
      }
    }
    const roofPoly = roof
      ? [
          P(-16, -2.5 - depth * 0.3, height + 3),
          P(PITCH_L + 16, -2.5 - depth * 0.3, height + 3),
          P(PITCH_L + 16, -2.5 - depth - 2, height + 4.5),
          P(-16, -2.5 - depth - 2, height + 4.5),
        ]
      : null;
    return { poly, tierLines, dots, roofPoly, height, depth };
  }, [P, standHeight, tiers, roof, homeColor, awayColor, seatColor]);

  const endStands = useMemo(() => {
    const h = 3 + standHeight * 1.2;
    const mk = (x0, x1) => [P(x0, -2, 0), P(x0, PITCH_W + 2, 0), P(x1, PITCH_W + 2, h), P(x1, -2, h)];
    return [mk(-3, -10), mk(PITCH_L + 3, PITCH_L + 10)];
  }, [P, standHeight]);

  const boards = useMemo(() => {
    const segs = [];
    const n = 10;
    for (let i = 0; i < n; i++) {
      const x0 = -2 + ((PITCH_L + 4) * i) / n;
      const x1 = -2 + ((PITCH_L + 4) * (i + 1)) / n;
      segs.push({
        pts: [P(x0, -1.2, 0), P(x1, -1.2, 0), P(x1, -1.2, 1), P(x0, -1.2, 1)],
        c: i % 2 ? homeColor : "#1C2942",
      });
    }
    return segs;
  }, [P, homeColor]);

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

  const lights = useMemo(() => {
    const pts = [
      [-10, -10],
      [PITCH_L + 10, -10],
      ...(floodlights > 2 ? [[PITCH_L * 0.33, -16], [PITCH_L * 0.66, -16]] : []),
    ];
    return pts.map(([x, y]) => ({ base: P(x, y, 0), top: P(x, y, stand.height + 10) }));
  }, [P, floodlights, stand.height]);

  const grassA = pitchQuality >= 3 ? "#228043" : pitchQuality === 2 ? "#1D743C" : "#1A6434";
  const grassB = pitchQuality >= 3 ? "#186A33" : "#14532A";
  const c = (x, y) => P(x, y);

  return (
    <Svg width={cw} height={ch} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#050A14" />
          <Stop offset="1" stopColor="#0D1A2E" />
        </LinearGradient>
        <LinearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={grassB} />
          <Stop offset="1" stopColor={grassA} />
        </LinearGradient>
        <LinearGradient id="standG" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#1A2438" />
          <Stop offset="1" stopColor="#0B1220" />
        </LinearGradient>
        <RadialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFF4C8" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#FFF4C8" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={cw} height={ch} fill="url(#sky)" />
      {lights.map((l, i) => (
        <G key={`fl${i}`}>
          <Line x1={l.base.x} y1={l.base.y} x2={l.top.x} y2={l.top.y} stroke="#3A4660" strokeWidth={2} />
          <Circle cx={l.top.x} cy={l.top.y} r={cw * 0.05} fill="url(#glow)" />
          <Rect x={l.top.x - 6} y={l.top.y - 3} width={12} height={5} rx={1} fill="#FFF7D6" />
        </G>
      ))}
      {endStands.map((p, i) => (
        <Polygon key={`es${i}`} points={ptsStr(p)} fill="#121C2E" stroke="#1E2A40" strokeWidth={1} />
      ))}
      <Polygon points={ptsStr(stand.poly)} fill="url(#standG)" />
      {stand.dots.map((d, i) => (
        <Circle key={`c${i}`} cx={d.x} cy={d.y} r={d.r} fill={d.c} opacity={0.85} />
      ))}
      {stand.tierLines.map((l, i) => (
        <Polyline key={`tl${i}`} points={ptsStr(l)} stroke="#2A3954" strokeWidth={2} fill="none" />
      ))}
      {stand.roofPoly && (
        <Polygon points={ptsStr(stand.roofPoly)} fill="#0A111D" stroke="#33415C" strokeWidth={1} />
      )}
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

function Sprite({ id, number, sx, sy, s, unit, shirt, down, label }) {
  const h = 13 * unit * s;
  const w = 7 * unit * s;
  const head = 3 * unit * s;
  const skin = skinFor(id);
  if (down) {
    return (
      <View testID={`sprite-${id}`} pointerEvents="none" style={{ position: "absolute", left: sx - h * 0.55, top: sy - w }}>
        <View style={{ width: h * 0.8, height: w * 0.9, backgroundColor: shirt, borderRadius: w / 3, borderWidth: 0.5, borderColor: "rgba(0,0,0,0.5)" }} />
        <View style={{ position: "absolute", left: h * 0.78, top: w * 0.45 - head, width: head * 2, height: head * 2, borderRadius: head, backgroundColor: skin }} />
      </View>
    );
  }
  const numColor = readableOn(shirt);
  return (
    <View testID={`sprite-${id}`} pointerEvents="none" style={{ position: "absolute", left: sx - w, top: sy - h - head * 1.7, width: w * 2, alignItems: "center" }}>
      {label ? (
        <View style={styles.label}>
          <Text style={styles.labelText} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ) : null}
      <View style={{ width: head * 2, height: head * 2, borderRadius: head, backgroundColor: skin, marginBottom: -head * 0.25, zIndex: 2 }} />
      <View style={{ width: w, height: h * 0.6, backgroundColor: shirt, borderTopLeftRadius: w * 0.4, borderTopRightRadius: w * 0.4, borderBottomLeftRadius: 1.5, borderBottomRightRadius: 1.5, borderWidth: 0.6, borderColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {h > 15 ? (
          <Text style={{ fontSize: Math.max(5, h * 0.28), fontWeight: "900", color: numColor, includeFontPadding: false }}>{number}</Text>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: w * 0.14 }}>
        <View style={{ width: w * 0.34, height: h * 0.36, backgroundColor: "#151515", borderBottomLeftRadius: 2, borderBottomRightRadius: 2 }} />
        <View style={{ width: w * 0.34, height: h * 0.36, backgroundColor: "#151515", borderBottomLeftRadius: 2, borderBottomRightRadius: 2 }} />
      </View>
    </View>
  );
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const lastName = (n) => {
  const parts = String(n || "").trim().split(" ");
  return parts[parts.length - 1];
};

function gkShirt(teamColor) {
  return readableOn(teamColor) === "#FFFFFF" ? "#FFD23F" : "#2EC4B6";
}

/**
 * MatchPitch — 2.5D broadcast-view match renderer.
 *
 * Imperative API (ref):
 *   reset(ctx)            place everyone in kickoff shape
 *   play(script, ctx)     → Promise resolved when the script finishes
 *   getPositions(), getBall()
 *
 * ctx = { dirs, onPitch: {home, away}, formations: {home, away}, roster: {id: player} }
 */
const MatchPitch = forwardRef(function MatchPitch(
  { width, height, look, homeColor, awayColor, paused, speed = 1, camera = "wide", onGoalShown },
  ref,
) {
  const top = camera === "top";
  const zoom = camera === "broadcast" ? 1.75 : 1;
  const cw = width * zoom;
  const ch = height * zoom;
  const P = useMemo(() => (top ? makeTopProjector(cw, ch) : makeProjector(cw, ch)), [cw, ch, top]);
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
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const ovRef = useRef({ banner: null, caption: null, card: null, sub: null, flash: 0, carrier: null, medic: null, flag: null });
  const hiddenRef = useRef(new Set());
  const ghostRef = useRef([]);
  const onGoalRef = useRef(onGoalShown);
  const lastTs = useRef(0);
  const holderRef = useRef(null);
  const anchorRef = useRef({ x: PITCH_L / 2, y: PITCH_W / 2 });
  const lastRender = useRef(0);

  pausedRef.current = paused;
  speedRef.current = speed;
  onGoalRef.current = onGoalShown;

  const rebuildSlots = useCallback((ctx) => {
    slotsRef.current = {
      home: buildSlotTable(ctx.onPitch.home, ctx.formations.home),
      away: buildSlotTable(ctx.onPitch.away, ctx.formations.away),
    };
  }, []);

  const targetFor = useCallback((pid, side, frame, anchor, plan) => {
    if (plan && plan.over[pid]) return plan.over[pid];
    if (frame.over && frame.over[pid]) return frame.over[pid];
    const ctx = ctxRef.current;
    const slot = slotsRef.current[side]?.[pid];
    if (!slot || !ctx) return posRef.current[pid] || { x: PITCH_L / 2, y: PITCH_W / 2 };
    return shapeTarget(
      slot,
      ctx.dirs[side],
      anchor || frame.ball,
      frame.poss === side,
      frame.mode === "kickoff" ? "kickoff" : "play",
    );
  }, []);

  const placeAll = useCallback(
    (frame) => {
      const ctx = ctxRef.current;
      if (!ctx) return;
      for (const side of ["home", "away"]) {
        for (const p of ctx.onPitch[side]) {
          const t = targetFor(p.id, side, frame);
          posRef.current[p.id] = { x: t.x, y: t.y, down: false };
        }
      }
    },
    [targetFor],
  );

  useImperativeHandle(
    ref,
    () => ({
      reset(ctx) {
        ctxRef.current = ctx;
        rebuildSlots(ctx);
        ballRef.current = { x: PITCH_L / 2, y: PITCH_W / 2, z: 0 };
        holderRef.current = null;
        anchorRef.current = { x: PITCH_L / 2, y: PITCH_W / 2 };
        placeAll({ ball: ballRef.current, mode: "kickoff", poss: "home", over: {} });
        setTick((t) => t + 1);
      },
      getPositions() {
        return { ...posRef.current };
      },
      getBall() {
        return { ...ballRef.current };
      },
      isPlaying() {
        return !!playRef.current;
      },
      play(script, ctx) {
        return new Promise((resolve) => {
          ctxRef.current = ctx;
          rebuildSlots(ctx);
          ghostRef.current = script.ghosts || [];
          hiddenRef.current = new Set();
          for (const side of ["home", "away"]) {
            for (const p of ctx.onPitch[side]) {
              if (!posRef.current[p.id])
                posRef.current[p.id] = { x: PITCH_L / 2 + 1.5, y: PITCH_W + 2, down: false };
            }
          }
          const ends = [];
          let acc = 0;
          for (const f of script.frames) {
            acc += Math.max(10, f.d);
            ends.push(acc);
          }
          if (!script.frames.length) {
            resolve();
            return;
          }
          playRef.current = { script, ends, total: acc, t: 0, idx: -1, segBall: { ...ballRef.current }, resolve };
        });
      },
    }),
    [placeAll, rebuildSlots],
  );

  /**
   * Decide who actually plays the ball in a frame: the scripted receiver, or
   * the nearest team-mate to where the ball is going; a short carry is a
   * dribble (ball glued to the carrier's feet); one opponent presses.
   */
  const planFrame = useCallback((f) => {
    const ctx = ctxRef.current;
    const plan = { over: {}, dribbler: null, nextHolder: null };
    if (!ctx || !f.ball) return plan;
    const b0 = ballRef.current;
    const b1 = f.ball;
    const travel = Math.hypot(b1.x - b0.x, b1.y - b0.y);
    const live = !f.mode || f.mode === "play";
    const inPitch = b1.x > 0.5 && b1.x < PITCH_L - 0.5 && b1.y > 0.5 && b1.y < PITCH_W - 0.5;
    const pos = (id) => posRef.current[id] || { x: PITCH_L / 2, y: PITCH_W / 2 };
    const near = (a, b, d) => Math.hypot(a.x - b.x, a.y - b.y) < d;
    if (f.poss && live && inPitch) {
      const mates = ctx.onPitch[f.poss] || [];
      const scripted = mates.find((p) => f.over?.[p.id] && near(f.over[p.id], b1, 4));
      const holder = holderRef.current && mates.find((p) => p.id === holderRef.current);
      if (scripted) {
        plan.nextHolder = scripted.id;
        if (holder && holder.id === scripted.id && travel < 9 && !(f.arc > 1)) plan.dribbler = holder.id;
      } else if (travel > 0.5) {
        if (holder && travel < 9 && !(f.arc > 1) && near(pos(holder.id), b0, 4)) {
          plan.over[holder.id] = { x: b1.x, y: b1.y };
          plan.dribbler = holder.id;
          plan.nextHolder = holder.id;
        } else {
          const dir = ctx.dirs[f.poss];
          const ownGoalX = dir > 0 ? 0 : PITCH_L;
          let best = null;
          let bd = 1e9;
          for (const p of mates) {
            if (p.position === "GK" && Math.abs(b1.x - ownGoalX) > 18) continue;
            const q = pos(p.id);
            const d = Math.hypot(q.x - b1.x, q.y - b1.y);
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
          if (best) {
            plan.over[best.id] = { x: b1.x, y: b1.y };
            plan.nextHolder = best.id;
          }
        }
      } else if (holder) {
        plan.nextHolder = holder.id;
      }
      // One defender steps out to press the ball
      const opp = ctx.onPitch[f.poss === "home" ? "away" : "home"] || [];
      const odir = ctx.dirs[f.poss === "home" ? "away" : "home"];
      let presser = null;
      let pd = 1e9;
      for (const p of opp) {
        if (p.position === "GK" || f.over?.[p.id]) continue;
        const q = pos(p.id);
        const d = Math.hypot(q.x - b1.x, q.y - b1.y);
        if (d < pd) {
          pd = d;
          presser = p;
        }
      }
      if (presser && pd < 22) {
        plan.over[presser.id] = { x: Math.max(1, Math.min(PITCH_L - 1, b1.x - odir * 1.8)), y: b1.y + (b1.y > PITCH_W / 2 ? -0.8 : 0.8) };
        plan.presser = presser.id;
      }
    } else {
      plan.nextHolder = f.carrier || null;
    }
    return plan;
  }, []);

  useEffect(() => {
    let raf = null;
    const loop = (ts) => {
      const rawDt = lastTs.current ? Math.min(0.05, (ts - lastTs.current) / 1000) : 0.016;
      lastTs.current = ts;
      const pl = playRef.current;
      const ov = ovRef.current;
      if (pl && !pausedRef.current) {
        const dt = rawDt * speedRef.current;
        pl.t += dt * 1000;
        // Kick-offs only restart once every player is back in position
        const curF = pl.idx >= 0 ? pl.script.frames[pl.idx] : null;
        if (curF && curF.mode === "kickoff" && !curF.snap && pl.t >= pl.ends[pl.idx] - 1) {
          const ctxK = ctxRef.current;
          let ready = true;
          if (ctxK) {
            for (const side of ["home", "away"]) {
              for (const p of ctxK.onPitch[side]) {
                const q = posRef.current[p.id];
                const t = targetFor(p.id, side, curF, null, pl.plan);
                if (!q || Math.hypot(q.x - t.x, q.y - t.y) > 1.6) {
                  ready = false;
                  break;
                }
              }
              if (!ready) break;
            }
          }
          pl.waited = (pl.waited || 0) + dt * 1000;
          if (!ready && pl.waited < 9000) pl.t = pl.ends[pl.idx] - 1;
        }
        let idx = pl.ends.findIndex((e) => pl.t < e);
        if (idx < 0) idx = pl.ends.length - 1;
        while (pl.idx < idx) {
          if (pl.plan) holderRef.current = pl.plan.nextHolder;
          pl.idx++;
          pl.waited = 0;
          const f = pl.script.frames[pl.idx];
          pl.segBall = { ...ballRef.current };
          // The referee places the ball on the spot; it never rolls back on its own
          const prevF = pl.idx > 0 ? pl.script.frames[pl.idx - 1] : null;
          if ((f.mode === "kickoff" || (f.mode === "set" && (!prevF || prevF.mode !== "set"))) && f.ball) {
            pl.segBall = { ...f.ball };
            ballRef.current = { ...f.ball };
          }
          if (f.snap) {
            placeAll(f);
            anchorRef.current = { x: f.ball.x, y: f.ball.y };
          }
          if (f.spawn)
            Object.entries(f.spawn).forEach(([pid, p]) => {
              posRef.current[pid] = { x: p.x, y: p.y, down: false };
            });
          if (f.hide) f.hide.forEach((id) => hiddenRef.current.add(id));
          if (f.mode && f.mode !== "play") holderRef.current = f.carrier || null;
          pl.plan = planFrame(f);
          ov.banner = f.banner || null;
          ov.caption = f.caption || null;
          ov.card = f.card || null;
          ov.sub = f.sub || null;
          ov.medic = f.medic || null;
          ov.flag = f.flag || null;
          ov.carrier = f.carrier || pl.plan.nextHolder || null;
          if (f.flash) ov.flash = 1;
          if (f.goalFor && onGoalRef.current) onGoalRef.current(f.goalFor);
        }
        const f = pl.script.frames[idx];
        const plan = pl.plan || { over: {} };
        const start = idx === 0 ? 0 : pl.ends[idx - 1];
        const segDur = Math.max(10, f.d);
        const u = Math.max(0, Math.min(1, (pl.t - start) / segDur));
        const e = easeInOut(u);
        const b0 = pl.segBall;
        const b1 = f.ball;
        const remaining = Math.max(0.06, ((1 - u) * segDur) / 1000);
        const ctx = ctxRef.current;
        // Shape follows a lagged ball so the block shifts smoothly instead
        // of every player sprinting at each pass
        const an = anchorRef.current;
        const k = Math.min(1, dt * (f.mode === "kickoff" ? 6 : 1.3));
        anchorRef.current = { x: an.x + (ballRef.current.x - an.x) * k, y: an.y + (ballRef.current.y - an.y) * k };
        if (ctx) {
          const all = [
            ...ctx.onPitch.home.map((p) => [p.id, "home"]),
            ...ctx.onPitch.away.map((p) => [p.id, "away"]),
            ...ghostRef.current.map((g) => [g.id, g.side]),
          ];
          for (const [pid, side] of all) {
            const cur = posRef.current[pid] || { x: PITCH_L / 2, y: PITCH_W + 2 };
            const tg = targetFor(pid, side, f, anchorRef.current, plan);
            const isOver = !!(plan.over[pid] || (f.over && f.over[pid]));
            const seed = (pid.charCodeAt(0) || 1) + pid.length * 7;
            const jx = isOver ? 0 : Math.sin(pl.t / 1400 + seed) * 0.35;
            const jy = isOver ? 0 : Math.cos(pl.t / 1700 + seed * 1.3) * 0.35;
            const dx = tg.x + jx - cur.x;
            const dy = tg.y + jy - cur.y;
            const dist = Math.hypot(dx, dy);
            let v;
            if (isOver) v = Math.min(pid === plan.presser ? 7.5 : 16, Math.max(2.5, dist / remaining));
            else if (f.mode === "kickoff") v = Math.min(10, Math.max(5, dist / Math.max(0.4, remaining)));
            else if (f.mode === "walkoff") v = 3.2;
            else if (f.mode === "celebrate") v = 8;
            else v = dist > 12 ? 6.8 : dist > 5 ? 4.6 : dist > 1.2 ? 2.6 : 0;
            const step = Math.min(dist, v * dt);
            posRef.current[pid] = {
              x: dist > 0.001 ? cur.x + (dx / dist) * step : cur.x,
              y: dist > 0.001 ? cur.y + (dy / dist) * step : cur.y,
              down: !!(f.over?.[pid]?.down && dist < 3),
            };
          }
        }
        // Ball: glued to a dribbling player's feet, otherwise in flight
        const dribbler = plan.dribbler && posRef.current[plan.dribbler];
        if (dribbler) {
          const hx = b1.x - dribbler.x;
          const hy = b1.y - dribbler.y;
          const hd = Math.hypot(hx, hy) || 1;
          const lead = Math.min(0.9, hd);
          ballRef.current = { x: dribbler.x + (hx / hd) * lead, y: dribbler.y + (hy / hd) * lead, z: 0 };
        } else {
          ballRef.current = {
            x: b0.x + (b1.x - b0.x) * e,
            y: b0.y + (b1.y - b0.y) * e,
            z: Math.max(0, (b0.z || 0) + ((b1.z || 0) - (b0.z || 0)) * u + (f.arc || 0) * 4 * u * (1 - u)),
          };
        }
        if (ctx) {
          const rTarget = f.ref || {
            x: Math.max(4, Math.min(PITCH_L - 4, ballRef.current.x - 7)),
            y: Math.max(4, Math.min(PITCH_W - 4, ballRef.current.y + (ballRef.current.y < 34 ? 9 : -9))),
          };
          const rdx = rTarget.x - refPos.current.x;
          const rdy = rTarget.y - refPos.current.y;
          const rd = Math.hypot(rdx, rdy);
          const rs = Math.min(rd, (f.ref ? 9 : 5) * dt);
          if (rd > 0.01)
            refPos.current = { x: refPos.current.x + (rdx / rd) * rs, y: refPos.current.y + (rdy / rd) * rs };
        }
        if (pl.t >= pl.total) {
          playRef.current = null;
          ghostRef.current = [];
          ov.banner = null;
          ov.caption = null;
          ov.card = null;
          ov.sub = null;
          ov.medic = null;
          ov.flag = null;
          ov.carrier = null;
          pl.resolve();
        }
      }
      if (ov.flash > 0) ov.flash = Math.max(0, ov.flash - rawDt * 1.6);

      const cam = camRef.current;
      if (zoom > 1) {
        const bp = P(ballRef.current.x, ballRef.current.y, 0);
        const tx = Math.min(0, Math.max(width - cw, width / 2 - bp.x));
        const ty = Math.min(0, Math.max(height - ch, height * 0.55 - bp.y));
        if (!cam.init) {
          cam.ox = tx;
          cam.oy = ty;
          cam.init = true;
        } else {
          const k = Math.min(1, rawDt * 3);
          cam.ox += (tx - cam.ox) * k;
          cam.oy += (ty - cam.oy) * k;
        }
      } else {
        cam.ox = 0;
        cam.oy = 0;
      }
      if (ts - lastRender.current >= MIN_RENDER_MS) {
        lastRender.current = ts;
        setTick((t) => (t + 1) % 1000000);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      lastTs.current = 0;
    };
  }, [P, zoom, width, height, cw, ch, placeAll, targetFor, planFrame]);

  useEffect(() => {
    camRef.current.init = false;
  }, [camera]);

  // ── Render ──
  const ctx = ctxRef.current;
  const ov = ovRef.current;
  const sprites = [];
  if (ctx) {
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
  sprites.forEach((s, i) => {
    if (i === ballIdx && !top) pushBall();
    const teamColor = s.side === "home" ? homeColor : awayColor;
    const shirt = s.p.position === "GK" ? gkShirt(teamColor) : teamColor;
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
        down={s.pos.down}
        label={ov.carrier === s.p.id ? lastName(s.p.name) : null}
      />,
    );
  });
  if (top || ballIdx >= sprites.length) pushBall();

  const cardPos = ov.card ? P(ov.card.at.x, ov.card.at.y) : null;
  const medicPos = ov.medic ? P(ov.medic.x, ov.medic.y) : null;
  const flagPos = ov.flag ? P(ov.flag.x, ov.flag.y) : null;
  const bannerKind = ov.banner?.kind;
  const darkText = bannerKind === "goal" || (bannerKind === "card" && ov.banner.card !== "red");

  return (
    <View testID="match-pitch" style={{ width, height, overflow: "hidden", backgroundColor: "#050A14" }}>
      <View style={{ position: "absolute", width: cw, height: ch, left: cam.ox, top: cam.oy }}>
        {top ? <TopLayer cw={cw} ch={ch} look={look} /> : <StadiumLayer cw={cw} ch={ch} look={{ ...look, homeColor, awayColor }} />}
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

      {ov.flash > 0 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(255,255,255,${(ov.flash * 0.5).toFixed(3)})` }]} />
      ) : null}

      {ov.caption ? (
        <View pointerEvents="none" style={styles.caption}>
          <Text style={styles.captionText}>{ov.caption}</Text>
        </View>
      ) : null}

      {ov.sub ? (
        <View pointerEvents="none" style={styles.subBoard} testID="sub-board">
          <Text style={styles.subTitle}>SUBSTITUTION{ov.sub.reason === "injury" ? " · INJURY" : ""}</Text>
          <View style={styles.subRow}>
            <Text style={[styles.subArrow, { color: "#00E08A" }]}>▲</Text>
            <Text style={styles.subName} numberOfLines={1}>{ov.sub.inName}</Text>
          </View>
          <View style={styles.subRow}>
            <Text style={[styles.subArrow, { color: "#FF5C7A" }]}>▼</Text>
            <Text style={[styles.subName, { color: "#C9D2E3" }]} numberOfLines={1}>{ov.sub.outName}</Text>
          </View>
        </View>
      ) : null}

      {ov.banner ? (
        <View pointerEvents="none" style={styles.bannerWrap} testID="pitch-banner">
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
  );
});

const styles = StyleSheet.create({
  label: {
    position: "absolute",
    bottom: "100%",
    marginBottom: 2,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: "rgba(5,10,20,0.8)",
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
  medicText: { color: "#E63946", fontWeight: "900", fontSize: 13, lineHeight: 15 },
  caption: {
    position: "absolute",
    left: 8,
    bottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(5,10,20,0.75)",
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
    backgroundColor: "rgba(5,10,20,0.9)",
    borderWidth: 1,
    borderColor: "#FFC94A",
  },
  subTitle: { fontSize: 9, fontWeight: "900", color: "#FFC94A", letterSpacing: 1, marginBottom: 4 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  subArrow: { fontSize: 10, fontWeight: "900" },
  subName: { flex: 1, fontSize: 12, fontWeight: "800", color: "#fff" },
  bannerWrap: { position: "absolute", left: 0, right: 0, top: "26%", alignItems: "center" },
  banner: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "rgba(10,17,29,0.92)",
    alignItems: "center",
    maxWidth: "86%",
  },
  bannerText: { fontSize: 22, fontWeight: "900", color: "#fff", letterSpacing: 2 },
  bannerSub: { fontSize: 12, fontWeight: "800", color: "#C9D2E3", marginTop: 1 },
  bannerSub2: { fontSize: 10, fontWeight: "700", color: "#9AA8C2", marginTop: 1 },
});

export default MatchPitch;
