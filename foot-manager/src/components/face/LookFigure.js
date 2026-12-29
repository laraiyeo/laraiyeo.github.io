/**
 * LookFigure — a player from head to boots, standing: what the look picker
 * shows for his height, build and what he wears. (The portrait is
 * GeneratedFace; the one on the pitch is world3d/figure.js. All three read
 * the same traits.)
 */
import React, { memo } from "react";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { FaceHead } from "../GeneratedFace";
import { headTop } from "./draw";
import { faceTraits, GLOVES, HEIGHT, mixHex, TAPES } from "./traits";

const H = 300, W = 132, INK = "#1B2530";
/** How tall he's drawn: the ground is always at the bottom. */
const tall = (cm) => 0.86 + ((Math.max(HEIGHT[0], Math.min(HEIGHT[1], cm)) - HEIGHT[0]) / (HEIGHT[1] - HEIGHT[0])) * 0.2;

function LookFigure({ seed, height = 190, kit = {}, keeper = false, bootColor }) {
  const t = faceTraits(seed), skin = t.tone, shade = mixHex(skin, "#3A1408", 0.22), k = tall(t.height || 181), w = 0.9 + t.build * 0.2;
  const shirt = kit.shirt || t.shirt, trim = kit.trim || mixHex(shirt, "#FFFFFF", 0.7), shorts = kit.shorts || "#1B2028", sock = kit.socks || shirt;
  const long = t.sleeves === 2 || (keeper && !t.sleeves), under = t.sleeves === 3 ? "#EEF1F4" : t.sleeves === 4 ? "#1A1D22" : null;
  const glove = keeper ? "#E9ECEF" : t.gloves ? GLOVES[t.gloves][1] : null, tape = t.tape ? TAPES[t.tape] : null, boot = t.boots || bootColor || "#15181C";
  const sockTop = t.socks === 1 ? 246 : t.socks === 2 ? 196 : 218, ink = t.ink || 0, sx = 25 * w, hip = 17 * w;
  // (a tall head, or hair on it: the picture begins higher up)
  const over = t.crown || t.crownHigh ? Math.max(0, Math.ceil(289 * (k - 1) + (65 - headTop(t)) * 0.86 * k - 55 * k + 2)) : 0;
  // s: -1 his right arm (on our left), 1 his left
  const arm = (s) => {
    const a = [66 + s * (sx - 1), 72], e = [66 + s * (sx + 7), 108], h = [66 + s * (sx + 9), 144], mid = [(a[0] + e[0]) / 2 + s * 2.4, 90];
    const inked = s > 0 ? [1, 3, 5].includes(ink) : [2, 3, 5].includes(ink);
    return (
      <G key={s}>
        <Path d={`M${a[0]} ${a[1]}L${e[0]} ${e[1]}L${h[0]} ${h[1]}`} fill="none" stroke={under || skin} strokeWidth={11 * w} strokeLinecap="round" strokeLinejoin="round" />
        {inked && !under ? <Path d={`M${e[0] - 4} ${e[1] + 2}l8 5l-8 5l8 5l-8 5M${h[0] - 3.4} ${h[1] - 10}q3.4 3 6.8 0M${mid[0] - 3} ${mid[1] + 8}l7 5M${mid[0] - 2} ${mid[1] + 13}l6 4`} fill="none" stroke={INK} strokeWidth="1.9" opacity="0.72" strokeLinecap="round" /> : null}
        <Circle cx={h[0] + s * 0.6} cy={h[1] + 5} r={5.6} fill={glove || skin} />
        {glove ? <Rect x={h[0] - 5.8} y={h[1] - 7} width="11.6" height="8" rx="2.4" fill={glove} /> : null}
        {tape && tape[2].includes(s > 0 ? "l" : "r") ? <Rect x={h[0] - 5.9} y={h[1] - 9} width="11.8" height="6.4" rx="1.6" fill={tape[1]} /> : null}
        {long ? <Path d={`M${a[0]} ${a[1]}L${e[0]} ${e[1]}L${h[0] - s * 0.2} ${h[1] - 9}`} fill="none" stroke={shirt} strokeWidth={13.6 * w} strokeLinejoin="round" /> : <Path d={`M${a[0]} ${a[1]}L${mid[0] + s} ${mid[1] + 6}`} stroke={shirt} strokeWidth={14.6 * w} />}
        <Circle cx={a[0] - s * 1.2} cy={a[1] + 0.6} r={7.4 * w} fill={shirt} />
        {long ? <Path d={`M${h[0] - 6.4 * w} ${h[1] - 9.6}h${12.8 * w}`} stroke={trim} strokeWidth="2.4" /> : <Path d={`M${mid[0] + s - 6.6 * w} ${mid[1] + 6 + s * 1.4}l${13.2 * w} ${-s * 2.8}`} stroke={trim} strokeWidth="2.2" />}
      </G>
    );
  };
  const leg = (s) => {
    const x = 66 + s * hip * 0.62, lw = 13.5 * w, inked = ink >= 4 && s > 0;
    return (
      <G key={s}>
        <Path d={`M${x} 160L${x + s * 1.6} 212L${x + s * 2} 274`} fill="none" stroke={skin} strokeWidth={lw} strokeLinejoin="round" />
        <Path d={`M${x - 3} 209q3 2.6 6 0`} fill="none" stroke={shade} strokeWidth="1.3" />
        {inked ? <Path d={`M${x - 3} 193q6 3 7 8t-6 7M${x + 1} 195l4 9M${x - 2} 201l6 4M${x - 3} 226q6 3 7 9t-6 9M${x - 2} 236l6 4`} fill="none" stroke={INK} strokeWidth="1.9" opacity="0.72" strokeLinecap="round" /> : null}
        <Path d={`M${x + s * 1.6} ${sockTop}L${x + s * 2} 276`} stroke={sock} strokeWidth={lw + 1.8} />
        <Path d={`M${x + s * 1.7 - (lw + 1.8) / 2} ${sockTop + 2.4}h${lw + 1.8}`} stroke={trim} strokeWidth="3" />
        <Path d={`M${x + s * 2 - lw / 2 - 1.4} 274h${lw + 2.8}l${s > 0 ? 3.4 : 0} 9q.4 4.6-3.4 4.6h${-(lw + 2)}q-4 0-3.4-4.6Z`} fill={boot} />
        <Path d={`M${x + s * 2 - 3} 278.4h6M${x + s * 2 - 3} 281.4h6`} stroke={mixHex(boot, parseInt(boot.slice(1, 3), 16) > 130 ? "#000000" : "#FFFFFF", 0.55)} strokeWidth="1.1" />
      </G>
    );
  };
  return (
    <Svg width={(height * W) / H} height={height} viewBox={`0 ${-over} ${W} ${H + over}`}>
      <Ellipse cx="66" cy="289" rx={30 * w} ry="5" fill="#000000" opacity="0.28" />
      <G transform={`translate(66 289) scale(${k}) translate(-66 -289)`}>
        {[-1, 1].map(leg)}
        <Path d="M60.4 48H71.6V66H60.4Z" fill={shade} />
        {[-1, 1].map(arm)}
        <Path d={`M${66 - hip - 1.4} 142H${66 + hip + 1.4}L${66 + hip + 4.4} 188H68L66 164L64 188H${66 - hip - 4.4}Z`} fill={shorts} />
        <Path d={`M${66 - hip - 4} 186.6H64.2M67.8 186.6H${66 + hip + 4}`} stroke={trim} strokeWidth="2" />
        <Path d={`M58 58.6Q66 66 74 58.6L${66 + sx - 2} 64.4Q${66 + sx + 2} 68 ${66 + sx - 1} 78L${66 + hip + 2.6} 148H${66 - hip - 2.6}L${66 - sx + 1} 78Q${66 - sx - 2} 68 ${66 - sx + 2} 64.4Z`} fill={shirt} />
        <Path d="M57.6 58.8Q66 68 74.4 58.8" fill="none" stroke={trim} strokeWidth="2.6" />
        <Path d={`M${66 - hip + 1} 118Q${66 - hip + 4} 132 ${66 - hip} 145M${66 + hip - 1} 118Q${66 + hip - 4} 132 ${66 + hip} 145`} fill="none" stroke="#000000" strokeWidth="1.6" opacity="0.13" />
        <FaceHead seed={seed} transform="translate(66 55) scale(0.86) translate(-50 -65)" />
      </G>
    </Svg>
  );
}
export default memo(LookFigure);
