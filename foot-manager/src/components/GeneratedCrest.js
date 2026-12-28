import React, { memo, useSyncExternalStore } from "react";
import Svg, { Path, Rect, Circle, Text as SvgText, Defs, ClipPath, G, Polygon } from "react-native-svg";
import { hashStr } from "../utils/fictional";
import { subscribeCrests, crestForName } from "../utils/crest";
import CrestBadge from "./crest/CrestBadge";

const SHIELDS = [
  "M50 4 L92 16 L88 62 Q80 86 50 98 Q20 86 12 62 L8 16 Z",
  "M14 8 H86 V56 Q86 84 50 98 Q14 84 14 56 Z",
  "M50 3 C70 10 90 10 94 10 L90 60 C86 80 70 92 50 98 C30 92 14 80 10 60 L6 10 C10 10 30 10 50 3 Z",
  "M50 2 A48 48 0 1 0 50.01 2 Z",
];

const shade = (hex, f) => {
  const h = String(hex || "#3A6EA5").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16);
  if (Number.isNaN(n)) return "#3A6EA5";
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, "0")).join("")}`;
};

const initialsOf = (name) => {
  const words = String(name || "?")
    .replace(/[^A-Za-zÀ-ÿ0-9 ]/g, " ")
    .split(" ")
    .filter((w) => w && !/^(FC|CF|AFC|SC|CD|SD|UD|AC|AS|US|SV|VfL|VfB|de|del|la|of|the)$/i.test(w));
  if (!words.length) return "FC";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
};

/**
 * Deterministic club crest drawn from the club's name and colours.
 * A designed badge wins: the `crest` prop, or the crest a club in the
 * current save designed (looked up by name, see the utils/crest.js registry).
 */
function GeneratedCrest({ name, color, size = 40, crest }) {
  const designed = useSyncExternalStore(subscribeCrests, () => crestForName(name), () => crestForName(name));
  const spec = crest || designed;
  if (spec) return <CrestBadge spec={spec} size={size} />;
  return <AutoCrest name={name} color={color} size={size} />;
}

function AutoCrest({ name, color, size }) {
  const h = hashStr(name || "club");
  const base = color && /^#?[0-9a-f]{3,6}$/i.test(String(color).replace("#", "")) ? (String(color).startsWith("#") ? color : `#${color}`) : ["#C8102E", "#1D4F9C", "#0B6E4F", "#F5A800", "#6A1B9A", "#111111"][h % 6];
  const light = shade(base, 1.45);
  const dark = shade(base, 0.55);
  const second = (h >>> 3) % 3 === 0 ? "#FFFFFF" : (h >>> 3) % 3 === 1 ? light : "#F4D03F";
  const shape = SHIELDS[(h >>> 5) % SHIELDS.length];
  const pattern = (h >>> 7) % 5;
  const emblem = (h >>> 10) % 4;
  const id = `cr${h % 100000}`;
  const ini = initialsOf(name);
  const R = 28;
  const cy = emblem === 0 ? 58 : emblem === 3 ? 50 : 54;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <ClipPath id={id}>
          <Path d={shape} />
        </ClipPath>
      </Defs>
      <Path d={shape} fill={base} />
      <G clipPath={`url(#${id})`}>
        {pattern === 0 && [0, 1, 2, 3, 4].map((i) => <Rect key={i} x={i * 22 - 2} y={0} width={11} height={100} fill={second} opacity={0.9} />)}
        {pattern === 1 && <Rect x={50} y={0} width={50} height={100} fill={second} opacity={0.9} />}
        {pattern === 2 && [0, 1, 2].map((i) => <Rect key={i} x={0} y={18 + i * 26} width={100} height={11} fill={second} opacity={0.9} />)}
        {pattern === 3 && <Polygon points="0,0 100,100 100,70 30,0" fill={second} opacity={0.9} />}
        {pattern === 4 && <Rect x={0} y={0} width={100} height={30} fill={dark} />}
      </G>
      <Path d={shape} fill="none" stroke={dark} strokeWidth={5} />
      {/* Emblem disc: large enough to read at badge sizes (radius 28 of the 100 box) */}
      <Circle cx={50} cy={cy} r={R} fill={dark} opacity={0.9} />
      <Circle cx={50} cy={cy} r={R - 3.5} fill="none" stroke={light} strokeWidth={1.6} opacity={0.55} />
      {emblem === 0 && <Polygon points="50,10 52.8,16.5 59.5,16.5 54.2,20.6 56.3,27 50,23.2 43.7,27 45.8,20.6 40.5,16.5 47.2,16.5" fill="#F4D03F" />}
      <SvgText x={50} y={cy + (ini.length >= 3 ? 7.5 : 9)} fill="#FFFFFF" fontSize={ini.length >= 3 ? 21 : 26} fontWeight="900" textAnchor="middle">
        {ini}
      </SvgText>
    </Svg>
  );
}

export default memo(GeneratedCrest);
