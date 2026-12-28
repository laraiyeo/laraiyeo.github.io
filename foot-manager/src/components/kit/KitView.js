/**
 * KitView — draws a kit spec (utils/kits.js) as a flat shirt + shorts + socks
 * with react-native-svg.
 *
 *   <KitView kit={teamKits(team).home} size={120} number={10} />
 *
 * `part="shirt"` draws only the shirt (thumbnails); the full kit is 120×160.
 */
import React, { memo, useId } from "react";
import Svg, { Path, G, Defs, ClipPath, Circle, Text as SvgText } from "react-native-svg";
import { normalizeKit } from "../../utils/kits";
import { patternPaths } from "../../utils/crest";
import { fontProps } from "../crest/CrestBadge";

const BODY = "M44 10 Q60 20 76 10 L90 15 L89 44 L89 92 Q60 95 31 92 L31 44 L30 15 Z";
const BODY_BOX = { x: 30, y: 8, w: 60, h: 88 };
const SLEEVE = {
  short: ["M30 15 L12 30 L20 48 L31 42 Z", "M90 15 L108 30 L100 48 L89 42 Z"],
  long: ["M30 15 L14 30 L8 78 L19 80 L24 50 L31 42 Z", "M90 15 L106 30 L112 78 L101 80 L96 50 L89 42 Z"],
};
const CUFF = { short: ["M12.6 31.4 L19.4 46.6", "M107.4 31.4 L100.6 46.6"], long: ["M8.6 76.6 L18.6 78.6", "M111.4 76.6 L101.4 78.6"] };
const SHORTS = "M31 96 H89 L93 122 H64 L60 113 L56 122 H27 Z";
const SOCKS = ["M34 125 H52 V152 H34 Z", "M68 125 H86 V152 H68 Z"];
const NUMBER_FONT = { block: "heavy", classic: "serif", modern: "mono" };
const OUTLINE = "rgba(0,0,0,0.28)";

function Collar({ c }) {
  const col = c.color;
  switch (c.style) {
    case "vneck":
      return <Path d="M44 10 L60 29 L76 10 L71 10 L60 23 L49 10 Z" fill={col} />;
    case "polo":
      return (
        <G>
          <Path d="M44 10 Q60 20 76 10" fill="none" stroke={col} strokeWidth={3} />
          <Path d="M58.5 18 H61.5 V34 H58.5 Z" fill={col} />
          <Path d="M43 8 L51 25 L60 17 Z M77 8 L69 25 L60 17 Z" fill={col} stroke={OUTLINE} strokeWidth={0.6} />
        </G>
      );
    case "grandad":
      return (
        <G>
          <Path d="M44 10 Q60 20 76 10" fill="none" stroke={col} strokeWidth={3.5} />
          <Path d="M58.8 17 H61.2 V31 H58.8 Z" fill={col} />
          <Circle cx={60} cy={22} r={1.3} fill={col} />
          <Circle cx={60} cy={27.5} r={1.3} fill={col} />
        </G>
      );
    case "none":
      return <Path d="M44 10 Q60 20 76 10" fill="none" stroke={OUTLINE} strokeWidth={1} />;
    default:
      return <Path d="M44 10 Q60 20 76 10" fill="none" stroke={col} strokeWidth={4} />;
  }
}

function KitView({ kit, size = 120, number = 10, part = "full", style }) {
  const rawId = useId();
  const uid = `kv${String(rawId).replace(/[^A-Za-z0-9]/g, "")}`;
  const k = normalizeKit(kit);
  const len = k.sleeves.length === "long" ? "long" : "short";
  const pats = patternPaths(k.pattern, BODY_BOX);
  const shirtOnly = part === "shirt";
  const vb = shirtOnly ? "0 0 120 100" : "0 0 120 160";
  const h = shirtOnly ? (size * 100) / 120 : (size * 160) / 120;
  const fp = fontProps(NUMBER_FONT[k.number.font] || "heavy");
  return (
    <Svg width={size} height={h} viewBox={vb} style={style}>
      <Defs>
        <ClipPath id={`${uid}b`}>
          <Path d={BODY} />
        </ClipPath>
      </Defs>
      {/* Sleeves behind the body */}
      {SLEEVE[len].map((d, i) => (
        <Path key={`s${i}`} d={d} fill={k.sleeves.color} stroke={OUTLINE} strokeWidth={0.8} strokeLinejoin="round" />
      ))}
      {k.sleeves.cuff
        ? CUFF[len].map((d, i) => <Path key={`c${i}`} d={d} stroke={k.sleeves.cuff} strokeWidth={4} strokeLinecap="butt" fill="none" />)
        : null}
      <Path d={BODY} fill={k.primary} />
      <G clipPath={`url(#${uid}b)`}>
        {pats.map((d, i) => (
          <Path key={`p${i}`} d={d} fill={k.secondary} />
        ))}
        {/* soft side shading */}
        <Path d="M30 8 H38 V96 H30 Z" fill="#000000" opacity={0.08} />
        <Path d="M82 8 H90 V96 H82 Z" fill="#000000" opacity={0.08} />
      </G>
      <Path d={BODY} fill="none" stroke={OUTLINE} strokeWidth={0.8} strokeLinejoin="round" />
      <Collar c={k.collar} />
      {/* On a patterned shirt the number sits on a halo of the main colour */}
      {number != null && number !== "" && pats.length && !k.number.outline ? (
        <SvgText x={60} y={70} textAnchor="middle" fontSize={28} fill={k.primary} stroke={k.primary} strokeWidth={7} strokeLinejoin="round" {...fp}>
          {String(number)}
        </SvgText>
      ) : null}
      {number != null && number !== "" ? (
        <SvgText
          x={60}
          y={70}
          textAnchor="middle"
          fontSize={28}
          fill={k.number.color}
          stroke={k.number.outline || undefined}
          strokeWidth={k.number.outline ? 1.2 : 0}
          {...fp}
        >
          {String(number)}
        </SvgText>
      ) : null}
      {!shirtOnly ? (
        <G>
          <Path d={SHORTS} fill={k.shorts.color} stroke={OUTLINE} strokeWidth={0.8} strokeLinejoin="round" />
          <Path d="M31 97.5 H89" stroke={k.shorts.trim} strokeWidth={2.2} />
          <Path d="M31.4 99 L28.4 121" stroke={k.shorts.trim} strokeWidth={2.6} />
          <Path d="M88.6 99 L91.6 121" stroke={k.shorts.trim} strokeWidth={2.6} />
          {SOCKS.map((d, i) => (
            <Path key={`k${i}`} d={d} fill={k.socks.color} stroke={OUTLINE} strokeWidth={0.8} />
          ))}
          {SOCKS.map((_, i) => {
            const x = i ? 68 : 34;
            if (k.socks.style === "plain") return null;
            if (k.socks.style === "hoops")
              return (
                <G key={`kt${i}`}>
                  {[125, 134, 143].map((y) => (
                    <Path key={y} d={`M${x} ${y} H${x + 18} V${y + 4.5} H${x} Z`} fill={k.socks.trim} />
                  ))}
                </G>
              );
            return <Path key={`kt${i}`} d={`M${x} 125 H${x + 18} V131 H${x} Z`} fill={k.socks.trim} />;
          })}
          <Path d="M33 152 H54 V158 H33 Z M66 152 H87 V158 H66 Z" fill="#151515" />
        </G>
      ) : null}
    </Svg>
  );
}

export default memo(KitView);
