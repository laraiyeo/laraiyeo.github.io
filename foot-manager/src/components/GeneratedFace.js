import React, { memo } from "react";
import Svg, { Circle, Path, Ellipse, Rect, Defs, ClipPath, G } from "react-native-svg";
import { faceTraits, mixHex, SKIN, HAIR } from "./face/traits";
import { beardLayers, features, hairLayers, headPath, headSize } from "./face/draw";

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
      {t.earring ? <Circle cx={50 + (t.flip ? -1 : 1) * (ex + 0.8)} cy={44 + ear - 0.6} r="1.2" fill="#E8D27A" /> : null}
      <Path d={headPath(t)} fill={skin} />
      {/* Shade under the cheekbones, light on the forehead and the nose */}
      <Path d={`M${50 - size.C} 46Q${50 - size.J + 2} 52 ${50 - size.H - 3} 60Q${50 - size.J - 1} 57 ${50 - size.C} 46ZM${50 + size.C} 46Q${50 + size.J - 2} 52 ${50 + size.H + 3} 60Q${50 + size.J + 1} 57 ${50 + size.C} 46Z`} fill={dark} opacity="0.55" />
      <Ellipse cx="50" cy="31.5" rx="9" ry="3.6" fill={light} opacity="0.2" />
      <Path d="M50 41V49" stroke={light} strokeWidth="2.2" strokeLinecap="round" opacity="0.3" />
      {t.freckles ? <Path d="M40 48h.1M43 49.6h.1M41.4 51h.1M45 48.4h.1M55 48.4h.1M57 49.6h.1M58.6 51h.1M60 48h.1M50 47.6h.1" stroke={mixHex(skin, "#8A4A20", 0.6)} strokeWidth="1.2" strokeLinecap="round" /> : null}
      {beard.map((l, i) => layer(l, i))}
      {/* Eyes */}
      {f.eyes.map((e, i) => (
        <G key={i}>
          <Path d={e.white} fill="#F7F4EF" />
          <Circle cx={e.x} cy={e.y - 0.2} r={e.r} fill={t.iris} />
          <Circle cx={e.x} cy={e.y - 0.2} r={e.r * 0.5} fill="#0E0A08" />
          <Circle cx={e.x + 0.6} cy={e.y - 0.8} r="0.5" fill="#FFFFFF" />
          <Path d={e.lid} fill="none" stroke={mixHex(skin, "#1A0A06", 0.75)} strokeWidth="1.1" strokeLinecap="round" />
        </G>
      ))}
      {t.eyes === "hooded" || t.expression === "tired" ? <Path d={`M${f.eyes[0].x - 3} ${f.eyes[0].y + 3.2}q3 1.4 6 0M${f.eyes[1].x - 3} ${f.eyes[1].y + 3.2}q3 1.4 6 0`} fill="none" stroke={deep} strokeWidth="0.8" opacity="0.5" /> : null}
      {f.brows.map((d, i) => <Path key={i} d={d} fill="none" stroke={t.hairTone} strokeWidth={f.bw} strokeLinecap="round" opacity="0.92" />)}
      {t.browSlit ? <Path d={`M${f.eyes[1].x + 1.6} 34l-.8 4`} stroke={skin} strokeWidth="1.1" /> : null}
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
      {t.lines > 0 ? <Path d="M43 31.4Q50 30.2 57 31.4M44.4 33.6Q50 32.6 55.6 33.6" fill="none" stroke={deep} strokeWidth="0.7" strokeLinecap="round" opacity={0.18 + t.lines * 0.3} /> : null}
      {t.scar === "brow" ? <Path d="M38 32.4l3 6" stroke={light} strokeWidth="1.1" strokeLinecap="round" /> : t.scar === "cheek" ? <Path d="M60 49l4.4 3.4" stroke={light} strokeWidth="1.1" strokeLinecap="round" /> : null}
      {t.mole ? <Circle cx={t.flip ? 41 : 59} cy="53.4" r="0.8" fill={deep} /> : null}
      {hair.front.map((l, i) => layer(l, i))}
    </G>
  );
}

function GeneratedFace({ seed, size = 40, shirtColor }) {
  const t = faceTraits(seed);
  const shirt = shirtColor || t.shirt;
  const id = `gf${t.hash}`;
  const wide = 38 + t.build * 6;

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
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
        <FaceHead seed={seed} />
      </G>
    </Svg>
  );
}

export default memo(GeneratedFace);
