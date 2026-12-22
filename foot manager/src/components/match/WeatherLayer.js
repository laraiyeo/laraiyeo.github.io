/**
 * WeatherLayer — rain, snow, fog and the light of the hour over the live match.
 *
 * Drawn on top of the pitch (or the stands view), under the HUD. All motion is
 * native-driven Animated loops over pre-drawn SVG tiles: the JS thread does
 * nothing per frame, so the weather costs the match renderer nothing.
 *
 * A falling tile loops seamlessly: the container slides from (-dx, -H) to
 * (0, 0) and holds two copies of the tile, one at (0, 0) and one at (dx, H),
 * so its last frame is its first.
 *
 * props: cond (utils/matchConditions conditionsFor), minute (the light changes
 * through the game), width, height, paused (freeze the loops).
 */
import React, { memo, useEffect, useMemo, useRef } from "react";
import { View, Animated, Easing, StyleSheet } from "react-native";
import Svg, { Line, Circle, Defs, RadialGradient, Stop, Ellipse } from "react-native-svg";
import { ambientTint, particlesOf } from "../../utils/matchConditions";

// Deterministic scatter (same drops every render)
function rand(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A tile of rain streaks (W × H) slanted along (dx, H). */
function rainTile(W, H, n, len, dx, seed) {
  const r = rand(seed);
  const k = Math.hypot(dx, H) || 1;
  const ux = dx / k;
  const uy = H / k;
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = r() * (W + Math.abs(dx) * 2); // tile coords: the Svg sits |dx| left of the view
    const y = r() * H;
    const l = len * (0.6 + r() * 0.8);
    out.push({ x1: x, y1: y, x2: x + ux * l, y2: y + uy * l, o: 0.25 + r() * 0.35 });
  }
  return out;
}
function snowTile(W, H, n, size, dx, seed) {
  const r = rand(seed);
  const out = [];
  for (let i = 0; i < n; i++) out.push({ cx: r() * (W + Math.abs(dx) * 2), cy: r() * H, r: size * (0.5 + r() * 0.9), o: 0.55 + r() * 0.4 });
  return out;
}

/** One falling layer: an Animated.View sliding a doubled tile, looped natively. */
const Falling = memo(function Falling({ W, H, dx, ms, children, paused }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (paused) return undefined;
    t.setValue(0);
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [t, ms, paused]);
  const tx = t.interpolate({ inputRange: [0, 1], outputRange: [-dx, 0] });
  const ty = t.interpolate({ inputRange: [0, 1], outputRange: [-H, 0] });
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: W, height: H * 2, transform: [{ translateX: tx }, { translateY: ty }] }}>
      <View style={{ position: "absolute", left: 0, top: 0 }}>{children}</View>
      <View style={{ position: "absolute", left: dx, top: H }}>{children}</View>
    </Animated.View>
  );
});

/** Banks of fog drifting sideways (a tile W wide, doubled, looped). */
const FogBanks = memo(function FogBanks({ W, H, paused }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (paused) return undefined;
    t.setValue(0);
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 26000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [t, paused]);
  const tx = t.interpolate({ inputRange: [0, 1], outputRange: [-W, 0] });
  const banks = useMemo(() => {
    const r = rand(77);
    return Array.from({ length: 6 }, () => ({ cx: r() * W, cy: H * (0.15 + r() * 0.7), rx: W * (0.25 + r() * 0.25), ry: H * (0.08 + r() * 0.1) }));
  }, [W, H]);
  const tile = (key) => (
    <Svg key={key} width={W} height={H} style={{ position: "absolute", left: key === "b" ? W : 0, top: 0 }}>
      <Defs>
        <RadialGradient id={`fog${key}`} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#E4E8EC" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#E4E8EC" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      {banks.map((b, i) => (
        <Ellipse key={i} cx={b.cx} cy={b.cy} rx={b.rx} ry={b.ry} fill={`url(#fog${key})`} />
      ))}
    </Svg>
  );
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: W * 2, height: H, transform: [{ translateX: tx }] }}>
      {tile("a")}
      {tile("b")}
    </Animated.View>
  );
});

function WeatherLayer({ cond, minute = 0, width, height, paused = false, scale = 1 }) {
  const W = Math.max(1, Math.round(width || 1));
  const H = Math.max(1, Math.round(height || 1));
  const fx = useMemo(() => particlesOf(cond), [cond]);
  // The light only changes in steps (a re-render a few times a match)
  const tint = useMemo(() => ambientTint(cond, minute), [cond, Math.round((minute || 0) / 5)]); // eslint-disable-line react-hooks/exhaustive-deps

  const rain = useMemo(() => {
    if (fx.kind !== "rain") return null;
    const dx = Math.round(H * fx.wind);
    const area = (W * H) / (390 * 250);
    const near = rainTile(W, H, Math.round((fx.heavy ? 90 : 55) * area), 16 * scale, dx, 11);
    const far = rainTile(W, H, Math.round((fx.heavy ? 140 : 80) * area), 9 * scale, dx, 23);
    return { dx, near, far };
  }, [fx, W, H, scale]);
  const snow = useMemo(() => {
    if (fx.kind !== "snow") return null;
    const dx = Math.round(H * fx.wind);
    const area = (W * H) / (390 * 250);
    return { dx, near: snowTile(W, H, Math.round(45 * area), 2.2 * scale, dx, 5), far: snowTile(W, H, Math.round(80 * area), 1.2 * scale, dx, 9) };
  }, [fx, W, H, scale]);

  // The falling layers are built once per weather / size: a new minute (the light) never redraws them
  const rainEls = useMemo(() => {
    if (!rain) return null;
    const A = Math.abs(rain.dx);
    return (
      <>
        <Falling W={W} H={H} dx={rain.dx} ms={fx.heavy ? 900 : 1300} paused={paused}>
          <Svg width={W + A * 2} height={H} style={{ marginLeft: -A }}>
            {rain.far.map((d, i) => (
              <Line key={i} x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke="#C9DAEA" strokeWidth={0.7} opacity={d.o * 0.8} />
            ))}
          </Svg>
        </Falling>
        <Falling W={W} H={H} dx={rain.dx} ms={fx.heavy ? 550 : 800} paused={paused}>
          <Svg width={W + A * 2} height={H} style={{ marginLeft: -A }}>
            {rain.near.map((d, i) => (
              <Line key={i} x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke="#E3EEF8" strokeWidth={1.1} opacity={d.o} />
            ))}
          </Svg>
        </Falling>
        {fx.heavy ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#8796A6", opacity: 0.08 }]} /> : null}
      </>
    );
  }, [rain, fx, W, H, paused]);
  const snowEls = useMemo(() => {
    if (!snow) return null;
    const A = Math.abs(snow.dx);
    return (
      <>
        <Falling W={W} H={H} dx={snow.dx} ms={9000} paused={paused}>
          <Svg width={W + A * 2} height={H} style={{ marginLeft: -A }}>
            {snow.far.map((d, i) => (
              <Circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill="#FFFFFF" opacity={d.o * 0.7} />
            ))}
          </Svg>
        </Falling>
        <Falling W={W} H={H} dx={snow.dx} ms={5500} paused={paused}>
          <Svg width={W + A * 2} height={H} style={{ marginLeft: -A }}>
            {snow.near.map((d, i) => (
              <Circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill="#FFFFFF" opacity={d.o} />
            ))}
          </Svg>
        </Falling>
      </>
    );
  }, [snow, W, H, paused]);
  const fogEls = useMemo(
    () =>
      fx.kind === "fog" ? (
        <>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#D5DADF", opacity: 0.22 }]} />
          <FogBanks W={W} H={H} paused={paused} />
        </>
      ) : null,
    [fx, W, H, paused],
  );

  if (!cond) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} testID={`weather-${cond.weather}`}>
      {tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint.color, opacity: tint.opacity }]} /> : null}
      {fogEls}
      {rainEls}
      {snowEls}
    </View>
  );
}

export default memo(WeatherLayer);
