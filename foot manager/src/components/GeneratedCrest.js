import React, { memo } from "react";
import Svg, { Path, Rect, Circle, Text as SvgText, Defs, ClipPath, G, Polygon } from "react-native-svg";
import { hashStr } from "../utils/fictional";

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

/** Deterministic club crest drawn from the club's name and colours. */
function GeneratedCrest({ name, color, size = 40 }) {
  const h = hashStr(name || "club");
  const base = color && /^#?[0-9a-f]{3,6}$/i.test(String(color).replace("#", "")) ? (String(color).startsWith("#") ? color : `#${color}`) : ["#C8102E", "#1D4F9C", "#0B6E4F", "#F5A800", "#6A1B9A", "#111111"][h % 6];
  const light = shade(base, 1.45);
  const dark = shade(base, 0.55);
  const second = (h >> 3) % 3 === 0 ? "#FFFFFF" : (h >> 3) % 3 === 1 ? light : "#F4D03F";
  const shape = SHIELDS[(h >> 5) % SHIELDS.length];
  const pattern = (h >> 7) % 5;
  const emblem = (h >> 10) % 4;
  const id = `cr${h % 100000}`;
  const ini = initialsOf(name);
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
      <Circle cx={50} cy={emblem === 3 ? 46 : 54} r={20} fill={dark} opacity={0.88} />
      {emblem === 0 && <Polygon points="50,11 53.5,19 62,19 55,24 58,32 50,27 42,32 45,24 38,19 46.5,19" fill="#F4D03F" />}
      <SvgText x={50} y={emblem === 3 ? 52 : 61} fill="#FFFFFF" fontSize={ini.length >= 3 ? 15 : 19} fontWeight="900" textAnchor="middle">
        {ini}
      </SvgText>
    </Svg>
  );
}

export default memo(GeneratedCrest);
