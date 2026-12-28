/**
 * Figure.js — the player of a walkout, with joints: he walks out towards the
 * camera, breathes and celebrates. Every limb is its own small drawing that
 * turns about its joint, driven by native animations (motion.js has the
 * angles), so nothing is re-rendered while he moves.
 */
import React, { useMemo } from "react";
import { View, Animated } from "react-native";
import Svg, { Path, Rect, Ellipse, Circle, G, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { FaceHead, faceTraits } from "../../components/GeneratedFace";
import { AT, WALK, CELEBRATIONS } from "./motion";

export const FIG_W = 120;
export const FIG_H = 240;
const SHADOW = "#04060B";

// The generated face's head (100×100 space) is scaled onto the body's neck
const HEAD_SCALE = 0.64;
const HEAD_TRANSFORM = `translate(${60 - 50 * HEAD_SCALE} ${33 - 42 * HEAD_SCALE}) scale(${HEAD_SCALE})`;

const cycle = (value, fn, late = 0) => value.interpolate({ inputRange: AT, outputRange: AT.map((t) => fn(t, late)) });
const times = (a, b) => Animated.multiply(a, b);
const plus = (...list) => list.reduce((a, b) => Animated.add(a, b));
const deg = (v) => v.interpolate({ inputRange: [-360, 360], outputRange: ["-360deg", "360deg"] });
const onePlus = (v) => v.interpolate({ inputRange: [-1, 1], outputRange: [0, 2] });

/**
 * The joints' animations. step: 0–1 through a cycle of the walk (looped),
 * walk: how much he is walking (0–1), joy: how much he is celebrating (0–1),
 * breath: 0–1, looped.
 */
export function figureMotion({ step, walk, joy, breath }, pose) {
  const c = CELEBRATIONS[pose] || CELEBRATIONS.arms;
  const slow = breath.interpolate({ inputRange: [0, 1], outputRange: [-1, 1] });
  const side = (late, sg, arm) => {
    const pump = times(joy, slow.interpolate({ inputRange: [-1, 1], outputRange: [-sg * c.pump, sg * c.pump] }));
    return {
      shoulder: deg(plus(times(walk, cycle(step, (t, l) => sg * WALK.shoulder(t, l), late)), joy.interpolate({ inputRange: [0, 1], outputRange: [sg * 4, sg * arm[0]] }), pump, slow.interpolate({ inputRange: [-1, 1], outputRange: [0, sg * 2] }))),
      elbow: deg(plus(times(walk, cycle(step, (t, l) => sg * WALK.elbow(t, l), late)), joy.interpolate({ inputRange: [0, 1], outputRange: [-sg * 6, sg * arm[1]] }))),
      arm: onePlus(times(walk, cycle(step, WALK.arm, late))),
      hip: deg(plus(times(walk, cycle(step, (t, l) => sg * WALK.hip(t, l), late)), joy.interpolate({ inputRange: [0, 1], outputRange: [0, sg * c.legs] }))),
      foot: deg(joy.interpolate({ inputRange: [0, 1], outputRange: [0, -sg * c.legs * 0.7] })),
      thigh: onePlus(times(walk, cycle(step, WALK.thigh, late))),
      shin: onePlus(times(walk, cycle(step, WALK.shin, late))),
    };
  };
  return {
    left: side(0, 1, c.left),
    right: side(0.5, -1, c.right),
    sway: times(walk, cycle(step, WALK.sway)),
    bob: plus(times(walk, cycle(step, WALK.bob)), slow.interpolate({ inputRange: [-1, 1], outputRange: [0, -1.1] })),
    lean: deg(times(walk, cycle(step, WALK.lean))),
    head: deg(plus(times(walk, cycle(step, WALK.head)), joy.interpolate({ inputRange: [0, 1], outputRange: [0, c.head] }), slow.interpolate({ inputRange: [-1, 1], outputRange: [-0.8, 0.8] }))),
    chest: slow.interpolate({ inputRange: [-1, 1], outputRange: [1, 1.012] }),
  };
}

/** A drawing cut to `box` = [x, y, w, h] of the figure's 120 × 240 space, inside a parent whose corner is `o`. */
const Part = ({ box: [x, y, w, h], o, s, children }) => (
  <Svg width={w * s} height={h * s} viewBox={`${x} ${y} ${w} ${h}`} style={{ position: "absolute", left: (x - o[0]) * s, top: (y - o[1]) * s }}>
    {children}
  </Svg>
);
/** A box centred on the joint `at`, so that turning it turns what is in it about the joint. */
function Joint({ at: [x, y], r, o, s, transform, children }) {
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: (x - r - o[0]) * s, top: (y - r - o[1]) * s, width: r * 2 * s, height: r * 2 * s, transform }}>
      {children([x - r, y - r])}
    </Animated.View>
  );
}

function Arm({ m, sg, s, c, skin, kit, rim, lit, gloves }) {
  const X = (x) => 60 + sg * (x - 60); // drawn for the left of the screen, mirrored for the right
  const at = [X(31), 69];
  const elbow = [X(27.5), 103];
  const box = (x, y, w, h) => [sg > 0 ? x : 120 - x - w, y, w, h];
  return (
    <Joint at={at} r={46} o={[0, 0]} s={s} transform={[{ rotate: m.shoulder }, { scaleY: m.arm }]}>
      {(o) => (
        <>
          <Joint at={elbow} r={44} o={o} s={s} transform={[{ rotate: m.elbow }]}>
            {(q) => (
              <Part box={box(14, 94, 26, 56)} o={q} s={s}>
                <Path d={`M${X(21.5)} 102 Q${X(21)} 97 ${X(27.5)} 96.5 Q${X(34)} 97 ${X(33.5)} 102 L${X(31.8)} 136 L${X(22.8)} 136 Z`} fill={skin} />
                <Ellipse cx={X(27.2)} cy="140.5" rx={gloves ? 8.2 : 6} ry={gloves ? 8.6 : 6.8} fill={gloves ? c(kit.boots === "#111418" ? "#E9EDF2" : kit.boots) : skin} />
                {lit && <Path d={`M${X(23)} 104 L${X(23.8)} 134`} stroke="rgba(0,0,0,0.14)" strokeWidth="2.4" />}
              </Part>
            )}
          </Joint>
          <Part box={box(14, 54, 34, 54)} o={o} s={s}>
            <Path d={`M${X(21.5)} 86 L${X(34)} 86 L${X(33.8)} 102 Q${X(27.5)} 107 ${X(21.4)} 102 Z`} fill={skin} />
            {/* the sleeve, over the shoulder */}
            <Path d={`M${X(38)} 58.5 Q${X(24)} 58 ${X(20.5)} 70 L${X(18.6)} 91 Q${X(27)} 95 ${X(36.2)} 91.5 L${X(38.5)} 72 Z`} fill={c(kit.shirt)} stroke={rim} strokeOpacity={lit ? 0.3 : 0.85} strokeWidth={lit ? 0.8 : 1.4} />
            {lit && <Path d={`M${X(18.9)} 88 Q${X(27)} 92 ${X(36.4)} 88.5`} fill="none" stroke={kit.trim} strokeWidth="2.4" opacity="0.9" />}
          </Part>
        </>
      )}
    </Joint>
  );
}

function Leg({ m, sg, s, c, skin, kit, lit }) {
  const X = (x) => 60 + sg * (x - 60);
  const hip = [X(47.5), 146];
  const knee = [X(46.5), 189];
  const box = (x, y, w, h) => [sg > 0 ? x : 120 - x - w, y, w, h];
  return (
    <Joint at={hip} r={92} o={[0, 0]} s={s} transform={[{ rotate: m.hip }, { scaleY: m.thigh }]}>
      {(o) => (
        <>
          <Joint at={knee} r={48} o={o} s={s} transform={[{ rotate: m.foot }, { scale: m.shin }]}>
            {(q) => (
              <Part box={box(28, 180, 32, 54)} o={q} s={s}>
                <Path d={`M${X(39.5)} 186 Q${X(46.5)} 182 ${X(54)} 186 L${X(53)} 200 L${X(40)} 200 Z`} fill={skin} />
                <Path d={`M${X(38.6)} 195 Q${X(46.5)} 192 ${X(55)} 195 L${X(53.4)} 224 L${X(40.6)} 224 Z`} fill={c(kit.socks)} />
                {lit && <Path d={`M${X(38.9)} 199 Q${X(46.5)} 196 ${X(54.8)} 199`} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2.6" />}
                <Path d={`M${X(39)} 221 L${X(55)} 221 Q${X(57)} 232 ${X(54)} 233 L${X(35)} 233 Q${X(31.5)} 229 ${X(39)} 221 Z`} fill={c(kit.boots)} />
                {lit && <Path d={`M${X(37)} 231.4 L${X(54.5)} 231.4`} stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />}
              </Part>
            )}
          </Joint>
          <Part box={box(26, 128, 36, 66)} o={o} s={s}>
            <Path d={`M${X(38.6)} 150 L${X(56)} 150 L${X(54)} 188 Q${X(46.5)} 193 ${X(39.6)} 188 Z`} fill={skin} />
            {lit && <Path d={`M${X(41)} 180 Q${X(46.5)} 185 ${X(52.5)} 180`} fill="none" stroke="rgba(0,0,0,0.16)" strokeWidth="1.6" />}
            <Path d={`M${X(34)} 132 L${X(60)} 132 L${X(59.5)} 160 Q${X(46)} 169 ${X(31.4)} 163 Z`} fill={c(kit.shorts)} />
            {lit && <Path d={`M${X(31.6)} 160 Q${X(46)} 166 ${X(59.4)} 157`} fill="none" stroke={kit.trim} strokeWidth="1.8" opacity="0.75" />}
          </Part>
        </>
      )}
    </Joint>
  );
}

const BODY = "M45 56.5 Q60 64.5 75 56.5 L88 61 Q92 66 90.5 78 L88.5 133 L31.5 133 L29.5 78 Q28 66 32 61 Z";

/**
 * `m` = figureMotion(…). `silhouette`: solid shadow with a lit rim, for the
 * tunnel. Without `m` he stands still.
 */
export default function Figure({ card, kit, height = 260, silhouette = false, rim = "#FFFFFF", m }) {
  const s = height / FIG_H;
  const seed = card.pid || card.name;
  const traits = useMemo(() => faceTraits(seed), [seed]);
  const lit = !silhouette;
  const c = (col) => (silhouette ? SHADOW : col);
  const skin = silhouette ? SHADOW : traits.tone;
  const gloves = card.pos === "GK";
  const limb = { s, c, skin, kit, lit, rim, gloves };
  const id = lit ? "wfShade" : "wfDark";
  return (
    <View pointerEvents="none" style={{ width: FIG_W * s, height: FIG_H * s }}>
      <Animated.View style={{ width: FIG_W * s, height: FIG_H * s, transform: [{ translateX: m.sway }, { translateY: m.bob }] }}>
        <Leg {...limb} m={m.left} sg={1} />
        <Leg {...limb} m={m.right} sg={-1} />
        {/* the upper body leans and turns as one, about the waist */}
        <Joint at={[60, 134]} r={134} o={[0, 0]} s={s} transform={[{ rotate: m.lean }, { scaleY: m.chest }]}>
          {(o) => (
            <View style={{ position: "absolute", left: -o[0] * s, top: -o[1] * s, width: FIG_W * s, height: FIG_H * s }}>
              <Part box={[24, 34, 72, 106]} o={[0, 0]} s={s}>
                <Defs>
                  <SvgGradient id={id} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#000000" stopOpacity="0.3" />
                    <Stop offset="0.42" stopColor="#FFFFFF" stopOpacity="0.1" />
                    <Stop offset="1" stopColor="#000000" stopOpacity="0.34" />
                  </SvgGradient>
                </Defs>
                <Path d="M52.5 38 L67.5 38 L69 60 Q60 66 51 60 Z" fill={skin} />
                {lit && <Path d="M53 50 Q60 55 67 50 L67.8 57 Q60 61 52.2 57 Z" fill="rgba(0,0,0,0.18)" />}
                <Rect x="32" y="126" width="56" height="13" rx="3" fill={c(kit.shorts)} />
                <Path d={BODY} fill={c(kit.shirt)} stroke={rim} strokeOpacity={lit ? 0.3 : 0.85} strokeWidth={lit ? 0.8 : 1.5} />
                {lit && (
                  <G>
                    <Path d={BODY} fill={`url(#${id})`} />
                    <Path d="M50 58 Q60 67 70 58" fill="none" stroke={kit.trim} strokeWidth="3" />
                    <Path d="M40 98 Q44 112 40 128 M80 98 Q76 112 80 128" fill="none" stroke="rgba(0,0,0,0.12)" strokeWidth="1.8" />
                    <Circle cx="73" cy="81" r="4.6" fill={kit.trim} opacity="0.92" />
                    <Path d="M43 81 L49.5 81" stroke={kit.trim} strokeWidth="2" opacity="0.75" />
                    <Path d="M31.8 129.4 L88.2 129.4" stroke={kit.trim} strokeWidth="2.6" />
                  </G>
                )}
              </Part>
              <Joint at={[60, 52]} r={60} o={[0, 0]} s={s} transform={[{ rotate: m.head }]}>
                {(q) => (
                  <Part box={[14, -22, 92, 86]} o={q} s={s}>
                    <FaceHead seed={seed} transform={HEAD_TRANSFORM} {...(silhouette ? { shadow: SHADOW } : {})} />
                  </Part>
                )}
              </Joint>
              <Arm {...limb} m={m.left} sg={1} />
              <Arm {...limb} m={m.right} sg={-1} />
            </View>
          )}
        </Joint>
      </Animated.View>
    </View>
  );
}
