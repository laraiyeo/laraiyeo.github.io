/**
 * Fx.js — the show around a walkout: light, smoke, flames, crowd, confetti,
 * and the moving flag and lettering. Each effect runs on one or two native
 * animated values shared by all its pieces (a piece is a phase of the loop),
 * so there is nothing for JavaScript to do while they play.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Animated, Easing, Image, Platform, Text } from "react-native";
import Svg, { Path, Rect, Ellipse, Circle, Defs, RadialGradient, LinearGradient as SvgGradient, Stop, Polygon } from "react-native-svg";

export const useNative = Platform.OS !== "web";
const TAU = Math.PI * 2;
const abs = { position: "absolute" };

/** The same "random" numbers every time, so a re-render doesn't reshuffle the show. */
export function dice(seed) {
  let s = (seed * 2654435761) >>> 0 || 7;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** 0 → 1 over and over while mounted. */
export function useLoop(ms, { yoyo = false, easing = Easing.linear } = {}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const go = (toValue) => Animated.timing(v, { toValue, duration: ms, easing, useNativeDriver: useNative });
    const l = Animated.loop(yoyo ? Animated.sequence([go(1), go(0)]) : go(1));
    l.start();
    return () => l.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, ms]);
  return v;
}

/**
 * A loop as seen by a piece that is `phase` (0–1) further on: samples of fn
 * over one round. `fn(0)` and `fn(1)` may differ (it jumps back unseen).
 */
export function phased(v, phase, fn, n = 10) {
  // Two knots at the point where this piece's own round starts again
  const cut = (1 - (phase % 1)) % 1;
  const at = [];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (cut > 0 && at.length && at[at.length - 1] < cut && t >= cut) {
      at.push(Math.max(at[at.length - 1], cut - 0.0001), cut);
      out.push(fn(0.9999), fn(0));
    }
    if (t === cut && cut > 0) continue;
    at.push(t);
    out.push(fn(((t + phase) % 1) + (t === 1 && phase % 1 === 0 ? 1 : 0)));
  }
  return v.interpolate({ inputRange: at, outputRange: out });
}

/** A soft round glow. */
export function Soft({ size, color, id, mid = 0.35, height = size }) {
  return (
    <Svg width={size} height={height}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={color} stopOpacity="1" />
          <Stop offset="0.35" stopColor={color} stopOpacity={mid} />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={size} height={height} fill={`url(#${id})`} />
    </Svg>
  );
}

/** Stage lights: beams that come on one after another and sweep, from above and from the pitch. */
export function Beams({ w, h, color, lights }) {
  const sweep = useLoop(3400, { yoyo: true, easing: Easing.inOut(Easing.sin) });
  const len = Math.max(w, h) * 1.15;
  const wide = Math.max(90, w * 0.2);
  const list = useMemo(
    () => [
      { x: 0.06, y: -0.04, a: -24, d: 16, c: color, o: 0.5 },
      { x: 0.94, y: -0.04, a: 24, d: -16, c: color, o: 0.5 },
      { x: 0.3, y: -0.05, a: -10, d: -20, c: "#FFFFFF", o: 0.28 },
      { x: 0.7, y: -0.05, a: 10, d: 20, c: "#FFFFFF", o: 0.28 },
      { x: 0.16, y: 1.03, a: 200, d: 14, c: color, o: 0.42 },
      { x: 0.84, y: 1.03, a: 160, d: -14, c: color, o: 0.42 },
    ],
    [color],
  );
  return list.map((b, i) => (
    <Animated.View
      key={i}
      pointerEvents="none"
      style={{
        ...abs,
        left: w * b.x - wide / 2,
        top: h * b.y - len,
        width: wide,
        height: len * 2,
        opacity: lights.interpolate({ inputRange: [0, 0.1 + i * 0.13, 0.13 + i * 0.13, 0.17 + i * 0.13, 1], outputRange: [0, 0, b.o * 1.5, b.o * 0.8, b.o] }),
        transform: [{ rotate: sweep.interpolate({ inputRange: [0, 1], outputRange: [`${b.a - b.d}deg`, `${b.a + b.d}deg`] }) }],
      }}
    >
      <Svg width={wide} height={len * 2}>
        <Defs>
          <SvgGradient id={`wb${i}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.5" stopColor={b.c} stopOpacity="0.95" />
            <Stop offset="0.72" stopColor={b.c} stopOpacity="0.3" />
            <Stop offset="1" stopColor={b.c} stopOpacity="0" />
          </SvgGradient>
        </Defs>
        <Polygon points={`${wide * 0.46},${len} ${wide * 0.54},${len} ${wide},${len * 2} 0,${len * 2}`} fill={`url(#wb${i})`} />
      </Svg>
    </Animated.View>
  ));
}

/** Smoke drifting low across the stage. */
export function Smoke({ w, h, color, lights }) {
  const drift = useLoop(14000);
  const size = Math.max(260, w * 0.75);
  return (
    <Animated.View pointerEvents="none" style={{ ...abs, left: 0, right: 0, bottom: 0, height: h * 0.5, opacity: lights }}>
      {[0, 0.27, 0.52, 0.78].map((p, i) => (
        <Animated.View
          key={i}
          style={{
            ...abs,
            left: -size,
            bottom: -size * 0.32 + (i % 2) * h * 0.06,
            opacity: phased(drift, p, (t) => 0.3 * Math.sin(Math.PI * t)),
            transform: [{ translateX: phased(drift, p, (t) => t * (w + size)) }, { scaleY: 0.55 }],
          }}
        >
          <Soft size={size} color={i % 2 ? "#9FB0C8" : color} id={`wsm${i}`} mid={0.4} />
        </Animated.View>
      ))}
    </Animated.View>
  );
}

/** The stand behind: heads that bounce, and phones going off among them. */
export function Crowd({ w, h, lights, excited }) {
  const bounce = useLoop(420, { yoyo: true, easing: Easing.inOut(Easing.quad) });
  const flashes = useLoop(5200);
  const { rows, spots } = useMemo(() => {
    const r = dice(11);
    const rowOf = (n, size, y0) => {
      let d = "";
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5 + (r() - 0.5) * 0.5) * (w / n);
        const y = y0 + (r() - 0.5) * size * 0.7;
        const R = size * (0.42 + r() * 0.12);
        // head, shoulders and, here and there, arms in the air
        d += `M${x - R} ${y}a${R} ${R * 1.15} 0 1 0 ${R * 2} 0a${R} ${R * 1.15} 0 1 0 ${-R * 2} 0Z`;
        d += `M${x - R * 2.2} ${y + R * 6}Q${x - R * 2.1} ${y + R * 1.5} ${x} ${y + R * 1.2}Q${x + R * 2.1} ${y + R * 1.5} ${x + R * 2.2} ${y + R * 6}Z`;
        if (r() < 0.34) d += `M${x - R * 1.9} ${y + R * 2.4}L${x - R * 2.9} ${y - R * 2.6}L${x - R * 2.2} ${y - R * 2.8}L${x - R} ${y + R * 1.8}ZM${x + R * 1.9} ${y + R * 2.4}L${x + R * 2.9} ${y - R * 2.6}L${x + R * 2.2} ${y - R * 2.8}L${x + R} ${y + R * 1.8}Z`;
      }
      return d;
    };
    return {
      rows: [rowOf(Math.round(w / 15), 11, 30), rowOf(Math.round(w / 21), 15, 52)],
      spots: Array.from({ length: 16 }, () => ({ x: r(), y: r(), p: r(), s: 2.5 + r() * 3 })),
    };
  }, [w]);
  const H = 96;
  return (
    <Animated.View pointerEvents="none" style={{ ...abs, left: 0, right: 0, bottom: 0, height: H, opacity: lights }}>
      {rows.map((d, i) => (
        <Animated.View key={i} style={{ ...abs, left: 0, bottom: -10, transform: [{ translateY: Animated.multiply(excited, bounce.interpolate({ inputRange: [0, 1], outputRange: i ? [0, -6] : [-5, 0] })) }] }}>
          <Svg width={w} height={H}>
            <Path d={d} fill={i ? "#020306" : "#0B101A"} />
          </Svg>
        </Animated.View>
      ))}
      {spots.map((q, i) => (
        <Animated.View
          key={`f${i}`}
          style={{ ...abs, left: q.x * w, top: 4 + q.y * (H - 40), width: q.s, height: q.s, borderRadius: q.s, backgroundColor: "#FFFFFF", opacity: phased(flashes, q.p, (t) => (t < 0.05 ? Math.sin((t / 0.05) * Math.PI) * 0.9 : 0), 40) }}
        />
      ))}
    </Animated.View>
  );
}

/** Flame jets on either side of the stage; `fire` (0–1) turns them up. */
export function Flames({ w, h, fire, base }) {
  const lick = useLoop(620);
  const jets = w > 700 ? [0.07, 0.17, 0.83, 0.93] : [0.07, 0.93];
  const H = Math.min(h * 0.42, 330);
  const W = H * 0.3;
  return jets.map((x, i) => (
    <View key={x} pointerEvents="none" style={{ ...abs, left: w * x - W / 2, bottom: base, width: W, height: H, justifyContent: "flex-end" }}>
      {[
        [1, "#FF5A1F", "#FF2A00", 0.7],
        [0.74, "#FFB02E", "#FF6A00", 0.85],
        [0.44, "#FFF6C8", "#FFD35A", 0.95],
      ].map(([k, top, low, o], j) => {
        const flick = phased(lick, (i * 0.37 + j * 0.29) % 1, (t) => 0.9 + 0.12 * Math.sin(TAU * t) + 0.07 * Math.sin(TAU * 3 * t));
        const sway = phased(lick, (i * 0.21 + j * 0.4) % 1, (t) => 5 * Math.sin(TAU * t));
        const hh = H * k;
        const ww = W * (0.5 + k * 0.5);
        return (
          // (twice the height, so that it grows from its foot)
          <Animated.View
            key={j}
            style={{ ...abs, left: (W - ww) / 2, bottom: -hh, width: ww, height: hh * 2, opacity: fire.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, o, o] }), transform: [{ translateX: sway }, { scaleY: Animated.multiply(fire, flick) }] }}
          >
            <Svg width={ww} height={hh * 2} viewBox="0 0 100 400" preserveAspectRatio="none">
              <Defs>
                <SvgGradient id={`wfl${i}${j}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={top} stopOpacity="0" />
                  <Stop offset="0.2" stopColor={top} stopOpacity="0.85" />
                  <Stop offset="0.5" stopColor={low} stopOpacity="1" />
                </SvgGradient>
              </Defs>
              <Path d="M50 0 C58 40 84 70 74 112 C92 100 88 150 72 200 L28 200 C10 156 14 118 28 122 C18 78 44 52 50 0 Z" fill={`url(#wfl${i}${j})`} />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  ));
}

/** Paper falling for as long as he stands there. */
export function Confetti({ w, h, colors, on, count = 34 }) {
  const fall = useLoop(5200);
  const spin = useLoop(1300);
  const bits = useMemo(() => {
    const r = dice(23);
    return Array.from({ length: count }, (_, i) => ({ x: r(), p: r(), a: r(), sway: 14 + r() * 34, s: 6 + r() * 6, c: colors[i % colors.length], turns: r() < 0.5 ? 1 : -1, round: r() < 0.2 }));
  }, [count, colors]);
  return (
    <Animated.View pointerEvents="none" style={{ ...abs, left: 0, top: 0, width: w, height: h, opacity: on }}>
      {bits.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            ...abs,
            left: b.x * w,
            top: -20,
            width: b.s,
            height: b.round ? b.s : b.s * 1.7,
            borderRadius: b.round ? b.s : 1.5,
            backgroundColor: b.c,
            transform: [
              { translateY: phased(fall, b.p, (t) => t * (h + 40)) },
              { translateX: phased(fall, b.p, (t) => Math.sin(TAU * (t * 2 + b.a)) * b.sway, 24) },
              { rotateZ: phased(spin, b.a, (t) => 40 * b.turns * Math.sin(TAU * t)).interpolate({ inputRange: [-360, 360], outputRange: ["-360deg", "360deg"] }) },
              { rotateX: phased(spin, b.p, (t) => 360 * t).interpolate({ inputRange: [-360, 360], outputRange: ["-360deg", "360deg"] }) },
            ],
          }}
        />
      ))}
    </Animated.View>
  );
}

/** The burst: a ring, a streak of light and sparks thrown out that fall back. `v` runs 0 → 1. */
export function Burst({ v, x, y, reach, color }) {
  const sparks = useMemo(() => {
    const r = dice(5);
    return Array.from({ length: 22 }, (_, i) => ({ a: (i / 22) * TAU + r() * 0.25, d: 0.55 + r() * 0.6, s: 3 + r() * 5, white: r() < 0.4 }));
  }, []);
  const fade = (list) => v.interpolate({ inputRange: [0, 0.06, 0.6, 1], outputRange: list });
  return (
    <>
      <Animated.View pointerEvents="none" style={{ ...abs, left: x - reach, top: y - reach, opacity: fade([0, 0.95, 0.25, 0]), transform: [{ scale: v.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.1, 1, 1.35] }) }] }}>
        <Soft size={reach * 2} color={color} id="wbu" mid={0.45} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={{ ...abs, left: x - 60, top: y - 60, width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: color, opacity: fade([0, 0.9, 0.2, 0]), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.1, reach / 45] }) }] }}
      />
      <Animated.View
        pointerEvents="none"
        style={{ ...abs, left: x - reach * 1.4, top: y - 2, width: reach * 2.8, height: 4, borderRadius: 2, backgroundColor: "#FFFFFF", opacity: fade([0, 1, 0, 0]), transform: [{ scaleX: v.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.04, 1, 1.2] }) }] }}
      />
      {sparks.map((p, i) => {
        const X = Math.cos(p.a) * reach * p.d;
        const Y = Math.sin(p.a) * reach * p.d;
        return (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={{
              ...abs,
              left: x - p.s / 2,
              top: y - p.s / 2,
              width: p.s,
              height: p.s,
              borderRadius: p.s,
              backgroundColor: p.white ? "#FFFFFF" : color,
              opacity: v.interpolate({ inputRange: [0, 0.05, 0.7, 1], outputRange: [0, 1, 0.8, 0] }),
              transform: [
                { translateX: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, X * 0.7, X] }) },
                { translateY: v.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: [0, Y * 0.72, Y * 0.86 + reach * 0.08, Y + reach * 0.42] }) },
              ],
            }}
          />
        );
      })}
    </>
  );
}

/** The tunnel he comes out of: arches that rush past as the camera waits for him. `v` = his walk, 0 → 1. */
export function Tunnel({ w, h, color, v }) {
  const rush = useLoop(1500);
  const cx = w / 2;
  const W = Math.min(w, h * 0.8);
  return (
    <Animated.View pointerEvents="none" testID="walkout-tunnel" style={{ ...abs, left: 0, top: 0, width: w, height: h, opacity: v.interpolate({ inputRange: [0, 0.06, 0.6, 0.95], outputRange: [0, 1, 0.75, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] }}>
      {/* daylight at the far end */}
      <View style={{ ...abs, left: cx - W * 0.34, top: h * 0.3 - W * 0.1 }}>
        <Soft size={W * 0.68} height={W * 0.95} color="#FFFFFF" id="wtl" mid={0.55} />
      </View>
      {[0, 0.25, 0.5, 0.75].map((p, i) => (
        <Animated.View
          key={i}
          style={{ ...abs, left: cx - W * 0.5, top: h * 0.5 - W * 0.62, opacity: phased(rush, p, (t) => 0.85 * Math.sin(Math.PI * t)), transform: [{ scale: phased(rush, p, (t) => 0.32 + 1.5 * t * t) }] }}
        >
          <Svg width={W} height={W * 1.24} viewBox="0 0 100 124">
            <Path d="M10 122 V44 Q10 6 50 6 Q90 6 90 44 V122" fill="none" stroke={color} strokeWidth="2.6" opacity="0.9" />
            <Path d="M15 122 V46 Q15 12 50 12 Q85 12 85 46 V122" fill="none" stroke="#FFFFFF" strokeWidth="0.8" opacity="0.8" />
          </Svg>
        </Animated.View>
      ))}
    </Animated.View>
  );
}

/** A flag flying: the picture in upright strips, each a moment behind the last. */
export function Flag({ uri, width, height, onError }) {
  const wave = useLoop(1500);
  const N = 14;
  const sw = width / N;
  return (
    <View style={{ width, height: height + 24, paddingVertical: 12 }}>
      {Array.from({ length: N }, (_, i) => {
        const p = (1 - i / N + 0.001) % 1;
        const k = 1.5 + (i / N) * 8; // still at the pole, free at the end
        return (
          <Animated.View key={i} style={{ ...abs, left: i * sw, top: 12, width: sw + 0.8, height, overflow: "hidden", transform: [{ translateY: phased(wave, p, (t) => k * Math.sin(TAU * t), 12) }] }}>
            <Image source={{ uri }} style={{ width, height, marginLeft: -i * sw }} resizeMode="cover" onError={i ? undefined : onError} />
            {/* the folds catch the light */}
            <Animated.View style={{ ...abs, left: 0, top: 0, right: 0, bottom: 0, backgroundColor: "#000000", opacity: phased(wave, p, (t) => 0.2 + 0.2 * Math.cos(TAU * t), 12) }} />
          </Animated.View>
        );
      })}
    </View>
  );
}

/** Lettering that comes up one letter after another. Words stay whole when the line wraps. */
export function Letters({ text, style, delay = 0, testID }) {
  const v = useRef(new Animated.Value(0)).current;
  const words = String(text || "").split(" ").filter(Boolean);
  const total = Math.max(1, words.join("").length);
  useEffect(() => {
    v.setValue(0);
    const a = Animated.timing(v, { toValue: 1, duration: 420 + Math.min(420, total * 30), delay, easing: Easing.linear, useNativeDriver: useNative });
    a.start();
    return () => a.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  let n = 0;
  return (
    <View testID={testID} accessible accessibilityLabel={String(text || "")} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center" }}>
      {words.map((word, wi) => (
        <View key={wi} style={{ flexDirection: "row", marginHorizontal: (style?.fontSize || 30) * 0.13 }}>
          {[...word].map((ch) => {
            const at = (n++ / total) * 0.55;
            return (
              <Animated.Text
                key={n}
                asWritten
                style={[
                  style,
                  {
                    opacity: v.interpolate({ inputRange: [0, at, at + 0.2, 1.01], outputRange: [0, 0, 1, 1] }),
                    transform: [
                      { translateY: v.interpolate({ inputRange: [0, at, at + 0.26, at + 0.4, 1.01], outputRange: [34, 34, -5, 0, 0] }) },
                      { scale: v.interpolate({ inputRange: [0, at, at + 0.26, at + 0.4, 1.01], outputRange: [1.7, 1.7, 0.96, 1, 1] }) },
                    ],
                  },
                ]}
              >
                {ch}
              </Animated.Text>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A number that runs up to its value. */
export function CountUp({ to, from = Math.max(0, to - 14), ms = 700, style, run = true }) {
  const [n, setN] = useState(run ? from : to);
  useEffect(() => {
    if (!run) return undefined;
    setN(from);
    let k = from;
    const id = setInterval(() => {
      k++;
      setN(Math.min(to, k));
      if (k >= to) clearInterval(id);
    }, ms / Math.max(1, to - from));
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, run]);
  return (
    <Text asWritten style={style}>
      {n}
    </Text>
  );
}

/** A band of light that passes across a box now and then (the crest, the card). */
export function Shine({ width, height, radius = 0, every = 2600 }) {
  const v = useLoop(every);
  return (
    <View pointerEvents="none" style={{ ...abs, left: 0, top: 0, width, height, borderRadius: radius, overflow: "hidden" }}>
      <Animated.View style={{ ...abs, top: -height * 0.3, width: width * 0.5, height: height * 1.6, transform: [{ translateX: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [-width * 0.9, width * 1.4, width * 1.4] }) }, { rotate: "18deg" }] }}>
        <Svg width={width * 0.5} height={height * 1.6}>
          <Defs>
            <SvgGradient id="wsh" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.55" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </SvgGradient>
          </Defs>
          <Rect x="0" y="0" width={width * 0.5} height={height * 1.6} fill="url(#wsh)" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** The pitch of the position beat, seen from behind the goal, with his place lit. */
export function PositionPitch({ width, spot, color }) {
  const ring = useLoop(1100);
  const H = width * 0.62;
  // Perspective: the far end is narrower
  const y = 0.1 + (spot[1] / 100) * 0.86;
  const half = 0.27 + 0.21 * ((y - 0.1) / 0.86);
  const px = (0.5 + ((spot[0] - 50) / 50) * half) * width;
  const py = y * H;
  const line = { stroke: "#FFFFFF", strokeWidth: 0.7, fill: "none", opacity: 0.75 };
  return (
    <View style={{ width, height: H }}>
      <Svg width={width} height={H} viewBox="0 0 100 62">
        <Defs>
          <SvgGradient id="wpp" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0E3B22" stopOpacity="0.5" />
            <Stop offset="1" stopColor="#1C7A42" stopOpacity="0.95" />
          </SvgGradient>
        </Defs>
        <Path d="M23 6 L77 6 L98 60 L2 60 Z" fill="url(#wpp)" />
        <Path d="M23 6 L77 6 L98 60 L2 60 Z" {...line} />
        <Path d="M14.8 27 L85.2 27" {...line} />
        <Ellipse cx="50" cy="27" rx="11" ry="5.4" {...line} />
        <Path d="M36 6 L33.6 13 L66.4 13 L64 6" {...line} />
        <Path d="M25 60 L28.6 48 L71.4 48 L75 60" {...line} />
        <Circle cx="50" cy="27" r="0.8" fill="#FFFFFF" />
      </Svg>
      <View style={{ ...abs, left: px - 34, top: py - 21 }}>
        <Soft size={68} height={42} color={color} id="wps" mid={0.6} />
      </View>
      {[0, 0.5].map((p) => (
        <Animated.View key={p} style={{ ...abs, left: px - 24, top: py - 24, width: 48, height: 48, borderRadius: 24, borderWidth: 2.5, borderColor: color, opacity: phased(ring, p, (t) => 1 - t), transform: [{ scaleY: 0.55 }, { scale: phased(ring, p, (t) => 0.25 + 1.1 * t) }] }} />
      ))}
      <View style={{ ...abs, left: px - 6, top: py - 4, width: 12, height: 8, borderRadius: 6, backgroundColor: "#FFFFFF" }} />
    </View>
  );
}
