import React, { memo } from "react";
import Svg, { Circle, Path, Ellipse, Rect, Defs, ClipPath, G } from "react-native-svg";
import { EARRINGS, faceTraits, GLASSES, mixHex, SKIN, HAIR } from "./face/traits";
import { beardLayers, crownShade, features, hairLayers, headFit, headPath, headSize } from "./face/draw";

/**
 * Deterministic procedural face avatar.
 *
 * Used whenever a real photo is unavailable (web builds, CDN failures,
 * academy prospects). The same seed always produces the same face, so a
 * player looks identical everywhere in the app. What the seed decides is in
 * face/traits.js, the shapes are in face/draw.js.
 */
export { SKIN, HAIR, faceTraits };

const layer = (l, i, shadow) =>
  l.stroke ? (
    <Path key={i} d={l.d} fill="none" stroke={shadow || l.stroke} strokeWidth={l.w} strokeLinecap="round" opacity={shadow ? 1 : l.op} />
  ) : (
    <Path key={i} d={l.d} fill={shadow || l.fill} opacity={shadow ? 1 : l.op} />
  );

/** An earring: a stud, a hoop or a plug. */
function Ring({ x, y, style, k }) {
  const [, color, kind] = EARRINGS[style] || EARRINGS[1];
  if (kind === 1) return <Circle cx={x + k * 0.2} cy={y + 1.6} r="1.9" fill="none" stroke={color} strokeWidth="0.9" />;
  if (kind === 2) return <Circle cx={x - k * 0.4} cy={y - 0.4} r="1.7" fill={color} stroke="#8A93A0" strokeWidth="0.4" />;
  return (
    <G>
      <Circle cx={x} cy={y} r={style === 3 ? 1.5 : 1.3} fill={color} />
      {style === 3 ? <Path d={`M${x - 0.7} ${y - 0.3}h1.4M${x} ${y - 1}v1.4`} stroke="#8CC7E8" strokeWidth="0.5" /> : null}
    </G>
  );
}
const SCAR_LINES = { brow: "M38 32.4l3 6", cheek: "M60 49l4.4 3.4", chin: "M52.4 61.4l3 2.4", lip: "M54.6 54.6l-1.4 5", forehead: "M42 27.4l6.6 3.4M44.4 27.2l-.8 2.6", jaw: "M37.4 53l4.4 6.4" };
const MOLE_AT = { right: [[59, 53.4]], left: [[41, 53.4]], lip: [[45.2, 54.8]], chin: [[53, 62]], two: [[59.4, 51.6], [61.6, 54.8]] };

/**
 * Just the head (hair, ears, face, beard) in the face's 100×100 space, with
 * no background, neck or shoulders, so it can sit on another drawing (the
 * walkout's full-body figure). Must be rendered inside an <Svg>.
 * `shadow` = a colour: the outline only, filled with it (a backlit head).
 */
export function FaceHead({ seed, transform, shadow }) {
  const t = faceTraits(seed);
  const hair = hairLayers(t), beard = beardLayers(t), size = headSize(t);
  const ear = 4.4 + t.ears * 1.4, ex = size.C - 0.4;
  if (shadow)
    return (
      <G transform={transform}>
        {hair.back.map((l, i) => layer(l, i, shadow))}
        <Ellipse cx={50 - ex} cy="44" rx="3.4" ry={ear} fill={shadow} />
        <Ellipse cx={50 + ex} cy="44" rx="3.4" ry={ear} fill={shadow} />
        <Path d={headPath(t)} fill={shadow} />
        {hair.front.filter((l) => l.fill && l.op > 0.6).map((l, i) => layer(l, i, shadow))}
      </G>
    );
  const skin = t.tone, dark = mixHex(skin, "#3A1408", 0.24), deep = mixHex(skin, "#2A0C06", 0.5), light = mixHex(skin, "#FFF1DD", 0.35);
  const lip = mixHex(skin, "#A03A3A", 0.42), f = features(t), m = f.mouth;
  return (
    <G transform={transform}>
      {hair.back.map((l, i) => layer(l, i))}
      <Ellipse cx={50 - ex} cy="44" rx="3.4" ry={ear} fill={skin} />
      <Ellipse cx={50 + ex} cy="44" rx="3.4" ry={ear} fill={skin} />
      <Path d={`M${49.4 - ex} 41.4q-1.6 2.6 0 5.2M${50.6 + ex} 41.4q1.6 2.6 0 5.2`} fill="none" stroke={dark} strokeWidth="1.1" />
      {t.earring && t.ring ? [-1, 1].filter((k) => t.ringSide === 2 || k === (t.ringSide === 0 ? -1 : 1)).map((k) => <Ring key={k} x={50 + k * (ex + 0.8)} y={44 + ear - 0.6} style={t.ring} k={k} />) : t.earring ? <Circle cx={50 + (t.flip ? -1 : 1) * (ex + 0.8)} cy={44 + ear - 0.6} r="1.2" fill="#E8D27A" /> : null}
      <Path d={headPath(t)} fill={skin} />
      {/* Shade under the cheekbones, light on the forehead and the nose */}
      <Path d={`M${50 - size.C} 46Q${50 - size.J + 2} 52 ${50 - size.H - 3} 60Q${50 - size.J - 1} 57 ${50 - size.C} 46ZM${50 + size.C} 46Q${50 + size.J - 2} 52 ${50 + size.H + 3} 60Q${50 + size.J + 1} 57 ${50 + size.C} 46Z`} fill={dark} opacity="0.55" />
      <Ellipse cx="50" cy="31.5" rx="9" ry="3.6" fill={light} opacity="0.2" />
      {t.crown && crownShade(t) ? <Path d={crownShade(t)} fill="none" stroke={dark} strokeWidth="1.3" strokeLinecap="round" opacity="0.6" /> : null}
      <Path d="M50 41V49" stroke={light} strokeWidth="2.2" strokeLinecap="round" opacity="0.3" />
      {t.freckles ? <Path d="M40 48h.1M43 49.6h.1M41.4 51h.1M45 48.4h.1M55 48.4h.1M57 49.6h.1M58.6 51h.1M60 48h.1M50 47.6h.1" stroke={mixHex(skin, "#8A4A20", 0.6)} strokeWidth="1.2" strokeLinecap="round" /> : null}
      {t.manyFreckles ? <Path d="M38.4 50h.1M44.6 50.6h.1M39.6 52.6h.1M43.4 52.4h.1M47.4 49.6h.1M52.6 49.6h.1M55.4 50.6h.1M56.6 52.4h.1M60.4 52.6h.1M61.6 50h.1M47 31h.1M54 32.4h.1M50.4 29.8h.1M43.6 33h.1M57 30.6h.1" stroke={mixHex(skin, "#8A4A20", 0.55)} strokeWidth="1" strokeLinecap="round" /> : null}
      {beard.map((l, i) => layer(l, i))}
      {/* Eyes */}
      {f.eyes.map((e, i) => (f.wink && i === 1 ? <Path key={i} d={`M${e.x - 3.8} ${e.y + 0.8}Q${e.x} ${e.y - 1.8} ${e.x + 3.8} ${e.y + 0.6}`} fill="none" stroke={mixHex(skin, "#1A0A06", 0.75)} strokeWidth="1.4" strokeLinecap="round" /> : (
        <G key={i}>
          <Path d={e.white} fill="#F7F4EF" />
          <Circle cx={e.x} cy={e.y - 0.2} r={e.r} fill={t.iris} />
          <Circle cx={e.x} cy={e.y - 0.2} r={e.r * 0.5} fill="#0E0A08" />
          <Circle cx={e.x + 0.6} cy={e.y - 0.8} r="0.5" fill="#FFFFFF" />
          <Path d={e.lid} fill="none" stroke={mixHex(skin, "#1A0A06", 0.75)} strokeWidth="1.1" strokeLinecap="round" />
        </G>
      )))}
      {t.eyes === "hooded" || t.eyes === "sleepy" || t.expression === "tired" ? <Path d={`M${f.eyes[0].x - 3} ${f.eyes[0].y + 3.2}q3 1.4 6 0M${f.eyes[1].x - 3} ${f.eyes[1].y + 3.2}q3 1.4 6 0`} fill="none" stroke={deep} strokeWidth="0.8" opacity="0.5" /> : null}
      {f.brows.map((d, i) => <Path key={i} d={d} fill="none" stroke={t.browTone || t.hairTone} strokeWidth={f.bw} strokeLinecap="round" opacity="0.92" />)}
      {t.browSlit ? <Path d={t.slitAt === 2 ? `M${f.eyes[0].x - 1.6} 34l.8 4` : `M${f.eyes[1].x + 1.6} 34l-.8 4${t.slitAt === 3 ? "m2.6 -3.6l-.8 4" : ""}`} stroke={skin} strokeWidth="1.1" /> : null}
      <Path d={f.nose} fill="none" stroke={deep} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" opacity="0.62" />
      {/* Mouth */}
      {m.teeth ? (
        <G>
          <Path d={m.teeth} fill="#5A1F1C" stroke={lip} strokeWidth="1.2" strokeLinejoin="round" />
          <Path d={`M${50 - m.w * 0.86} ${m.y - 0.6}Q50 ${m.y + 0.6} ${50 + m.w * 0.86} ${m.y - 0.6}Q50 ${m.y + 3} ${50 - m.w * 0.86} ${m.y - 0.6}Z`} fill="#FBF8F2" />
        </G>
      ) : (
        <G>
          <Path d={m.lower} fill={lip} opacity="0.75" />
          <Path d={m.line} fill="none" stroke={mixHex(skin, "#4A1010", 0.7)} strokeWidth="1.4" strokeLinecap="round" />
        </G>
      )}
      {f.smiling || t.lines > 0.4 ? <Path d={`M${50 - m.w - 2.6} ${m.y - 4.4}q-1.2 2 -.6 4M${50 + m.w + 2.6} ${m.y - 4.4}q1.2 2 .6 4`} fill="none" stroke={deep} strokeWidth="0.9" strokeLinecap="round" opacity="0.45" /> : null}
      {t.aged >= 2 ? <Path d={`M${f.eyes[0].x - 5} ${f.eyes[0].y - 0.6}l-2.2 -1.2M${f.eyes[0].x - 5} ${f.eyes[0].y + 0.8}l-2.4 .5M${f.eyes[1].x + 5} ${f.eyes[1].y - 0.6}l2.2 -1.2M${f.eyes[1].x + 5} ${f.eyes[1].y + 0.8}l2.4 .5`} fill="none" stroke={deep} strokeWidth="0.7" strokeLinecap="round" opacity={0.3 + t.aged * 0.08} /> : null}
      {t.aged >= 3 ? <Path d={`M${f.eyes[0].x - 3} ${f.eyes[0].y + 3.6}q3 1.8 6 0M${f.eyes[1].x - 3} ${f.eyes[1].y + 3.6}q3 1.8 6 0M48.6 37.6v2.6M51.4 37.6v2.6`} fill="none" stroke={deep} strokeWidth="0.8" strokeLinecap="round" opacity="0.5" /> : null}
      {t.aged >= 4 ? <Path d={`M42.6 29.2Q50 28 57.4 29.2M${50 - size.J + 2.4} 52q1 3.6 3.6 5.8M${50 + size.J - 2.4} 52q-1 3.6-3.6 5.8`} fill="none" stroke={deep} strokeWidth="0.8" strokeLinecap="round" opacity="0.45" /> : null}
      {t.lines > 0 ? <Path d="M43 31.4Q50 30.2 57 31.4M44.4 33.6Q50 32.6 55.6 33.6" fill="none" stroke={deep} strokeWidth="0.7" strokeLinecap="round" opacity={0.18 + t.lines * 0.3} /> : null}
      {t.scar ? <Path d={SCAR_LINES[t.scar]} fill="none" stroke={light} strokeWidth="1.1" strokeLinecap="round" /> : null}
      {t.mole ? (MOLE_AT[t.moleAt] || MOLE_AT[t.flip ? "left" : "right"]).map(([x, y]) => <Circle key={x} cx={x} cy={y} r="0.8" fill={deep} />) : null}
      {t.strip ? <Path d="M45 46.6Q50 43.8 55 46.6" fill="none" stroke="#F1E7D6" strokeWidth="2.6" strokeLinecap="round" /> : null}
      {hair.front.map((l, i) => layer(l, i))}
      {t.glasses ? <Glasses eyes={f.eyes} edge={size.C} color={GLASSES[t.glasses]?.[1]} /> : null}
    </G>
  );
}

/** Sports glasses on a strap. */
const Glasses = ({ eyes, edge, color }) => (
  <G>
    <Path d={`M${50 - edge - 0.6} 41H${eyes[0].x - 6}M${eyes[1].x + 6} 41H${50 + edge + 0.6}`} stroke={color} strokeWidth="1.8" />
    {eyes.map((e, i) => <Rect key={i} x={e.x - 6.4} y="37.8" width="12.8" height="9.4" rx="3.6" fill="#BFE3F5" fillOpacity="0.22" stroke={color} strokeWidth="1.5" />)}
  </G>
);
const NECK_INK = {
  1: "M45 66l.8 1.6 1.8.2-1.3 1.2.4 1.7-1.7-.8-1.6.8.3-1.7-1.3-1.2 1.8-.2ZM50.6 69.4l.6 1.2 1.3.2-1 .9.3 1.3-1.2-.6-1.2.6.3-1.3-1-.9 1.3-.2ZM54.8 65.6l.7 1.3 1.4.2-1 1 .2 1.4-1.3-.7-1.3.7.3-1.4-1-1 1.4-.2Z",
  2: "M43.4 68.6q1-2.4 2-.2t2 .2q.6-3 1.8-.4t2 .4q.8-2.6 1.8-.2t2.8-.8",
  3: "M50 65.6q2.6 0 2.6 2.4T50 70.6 47.4 68 50 65.6M50 67q1.2.2 1 1.4M48.4 69.8q-2.4.4-3.6-1.4M51.6 69.8q2.4.4 3.6-1.4M50 70.6v3",
  4: "M42.6 66.4L46 68.6 50 66.4 54 68.6 57.4 66.4M42.6 69L46 71.2 50 69 54 71.2 57.4 69",
};

let drawn = 0;
/** `view`: a part of it, close to: "26 28 48 48". */
function GeneratedFace({ seed, size = 40, shirtColor, view = "0 0 100 100" }) {
  const t = faceTraits(seed);
  const shirt = shirtColor || t.shirt;
  // (one of its own: on the web a clip shared with the same face on a hidden screen clips nothing)
  const id = `gf${(drawn = (drawn + 1) % 1e6)}`;
  const wide = 38 + t.build * 6, fit = headFit(t);

  return (
    <Svg width={size} height={size} viewBox={view}>
      <Defs>
        <ClipPath id={id}>
          <Circle cx="50" cy="50" r="50" />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id})`}>
        <Rect x="0" y="0" width="100" height="100" fill="#1C2942" />
        {/* Shoulders / shirt */}
        <Path d={`M${50 - wide} 100Q${52 - wide} 77 50 71Q${48 + wide} 77 ${50 + wide} 100Z`} fill={shirt} />
        <Path d="M40 73Q50 84 60 73" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="3" />
        {/* Neck, in the shade of the chin */}
        <Path d="M41.6 56H58.4V72Q50 80 41.6 72Z" fill={mixHex(t.tone, "#3A1408", 0.2)} />
        {t.neckInk ? <Path d={NECK_INK[t.neckInk]} fill={t.neckInk === 1 ? "#17202B" : "none"} stroke="#17202B" strokeWidth={t.neckInk === 1 ? 0 : 1} strokeLinecap="round" strokeLinejoin="round" opacity="0.72" /> : null}
        <FaceHead seed={seed} transform={fit < 1 ? `translate(50 66) scale(${fit}) translate(-50 -66)` : undefined} />
      </G>
    </Svg>
  );
}

export default memo(GeneratedFace);
