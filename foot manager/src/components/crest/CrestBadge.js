/**
 * CrestBadge — draws a crest spec (utils/crest.js) with react-native-svg.
 *
 *   <CrestBadge spec={team.crest} size={64} />
 *
 * Layers: background colour → pattern (clipped to the shape) → emblems →
 * text (straight or bent along an arc with <TextPath>) → border.
 */
import React, { memo, useId, useMemo } from "react";
import { Platform } from "react-native";
import Svg, { Path, G, Defs, ClipPath, Text as SvgText, TextPath } from "react-native-svg";
import {
  normalizeCrest, SHAPE_BY_ID, EMBLEM_BY_ID, FONT_BY_ID, patternPaths, EMBLEM_UNIT,
} from "../../utils/crest";

const FAMILY = {
  sans: Platform.select({ ios: "System", android: "sans-serif", default: "Arial, Helvetica, sans-serif" }),
  serif: Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" }),
  mono: Platform.select({ ios: "Courier", android: "monospace", default: "'Courier New', monospace" }),
};

export function fontProps(fontId) {
  const f = FONT_BY_ID[fontId] || FONT_BY_ID.heavy;
  return { fontFamily: FAMILY[f.family], fontWeight: f.weight, fontStyle: f.italic ? "italic" : "normal" };
}

/** One emblem's artwork, positioned/rotated/scaled in the 100 box. */
export function EmblemArt({ e, idp = "" }) {
  const art = EMBLEM_BY_ID[e.id];
  if (!art) return null;
  const k = (e.scale * EMBLEM_UNIT) / 100;
  const sx = e.flip ? -k : k;
  const transform = `translate(${e.x} ${e.y}) rotate(${e.rot}) scale(${sx} ${k}) translate(-50 -50)`;
  return (
    <G transform={transform}>
      {art.parts.map((p, i) =>
        p.mode === "stroke" ? (
          <Path key={`${idp}${i}`} d={p.d} fill="none" stroke={e.color} strokeWidth={p.w || 5} strokeLinecap="round" strokeLinejoin="round" transform={p.t} />
        ) : (
          <Path key={`${idp}${i}`} d={p.d} fill={e.color} fillRule={p.rule || "nonzero"} transform={p.t} />
        ),
      )}
    </G>
  );
}

/** Arc for bent text: a quadratic curve whose apex is `arc`% of the half-width above (or below) the line. */
export function arcPath(t) {
  const half = 42;
  const y = t.y + t.size * 0.35;
  const x1 = t.x - half;
  const x2 = t.x + half;
  const sag = (t.arc / 100) * half * 0.9;
  return `M${x1} ${y + sag * 0.5} Q${t.x} ${y - sag * 1.5} ${x2} ${y + sag * 0.5}`;
}

function CrestText({ t, pathId }) {
  if (!t.content) return null;
  const fp = fontProps(t.font);
  const common = { fill: t.color, fontSize: t.size, letterSpacing: t.spacing, ...fp };
  if (!t.arc) {
    return (
      <SvgText x={t.x} y={t.y + t.size * 0.35} textAnchor="middle" {...common}>
        {t.content}
      </SvgText>
    );
  }
  return (
    <SvgText textAnchor="middle" {...common}>
      <TextPath href={`#${pathId}`} startOffset="50%">
        {t.content}
      </TextPath>
    </SvgText>
  );
}

function CrestBadge({ spec, size = 64, style }) {
  const rawId = useId();
  const uid = `cb${String(rawId).replace(/[^A-Za-z0-9]/g, "")}`;
  const c = useMemo(() => normalizeCrest(spec), [spec]);
  if (!c) return null;
  const shape = SHAPE_BY_ID[c.shape].d;
  const pats = patternPaths(c.bg.pattern);
  const bw = c.border.style === "none" ? 0 : c.border.width;
  const dash = c.border.style === "dashed" ? `${bw * 1.6} ${bw * 1.1}` : c.border.style === "dotted" ? `0.1 ${Math.max(2, bw * 1.6)}` : undefined;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" style={style}>
      <Defs>
        <ClipPath id={`${uid}clip`}>
          <Path d={shape} />
        </ClipPath>
        {c.texts.map((t, i) => (t.arc ? <Path key={`tp${i}`} id={`${uid}tp${i}`} d={arcPath(t)} fill="none" /> : null))}
      </Defs>
      <Path d={shape} fill={c.bg.c1} />
      <G clipPath={`url(#${uid}clip)`}>
        {pats.map((d, i) => (
          <Path key={`p${i}`} d={d} fill={c.bg.c2} />
        ))}
        {c.emblems.map((e, i) => (
          <EmblemArt key={`e${i}`} e={e} idp={`e${i}_`} />
        ))}
        {c.texts.map((t, i) => (
          <CrestText key={`t${i}`} t={t} pathId={`${uid}tp${i}`} />
        ))}
      </G>
      {bw > 0 && c.border.style === "double" ? (
        <>
          <Path d={shape} fill="none" stroke={c.border.color} strokeWidth={bw} strokeLinejoin="round" />
          <Path d={shape} fill="none" stroke={c.border.color} strokeWidth={Math.max(0.8, bw * 0.45)} strokeLinejoin="round" transform={`translate(50 50) scale(${1 - (bw * 2.2) / 100}) translate(-50 -50)`} />
        </>
      ) : bw > 0 ? (
        <Path d={shape} fill="none" stroke={c.border.color} strokeWidth={bw} strokeDasharray={dash} strokeLinecap={c.border.style === "dotted" ? "round" : "butt"} strokeLinejoin="round" />
      ) : null}
    </Svg>
  );
}

export default memo(CrestBadge);
