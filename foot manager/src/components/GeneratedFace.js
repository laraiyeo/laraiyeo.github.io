import React, { memo } from "react";
import Svg, { Circle, Path, Ellipse, Rect, Defs, ClipPath, G } from "react-native-svg";

/**
 * Deterministic procedural face avatar.
 *
 * Used whenever a real photo is unavailable (web builds, CDN failures,
 * academy prospects). The same seed always produces the same face, so a
 * player looks identical everywhere in the app.
 */

export const SKIN = ["#F5D0B5", "#E8B894", "#D49A6A", "#B97A4E", "#8D5A3B", "#5E3A24"];
export const HAIR = ["#1B1410", "#3B2A1E", "#6B4A2E", "#A8743F", "#D9B26F", "#2B2B2B", "#8C2F1B"];
const SHIRTS = ["#00E08A", "#4DA3FF", "#FF5C7A", "#FFC94A", "#A78BFA", "#FFA53D"];

function hashSeed(seed) {
  const s = String(seed ?? "x");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(arr, h, shift) {
  return arr[(h >>> shift) % arr.length];
}

/** The look a seed produces (skin/hair colours, hair style, beard). */
export function faceTraits(seed) {
  const h = hashSeed(seed);
  return {
    hash: h,
    skin: pick(SKIN, h, 0),
    hair: pick(HAIR, h, 4),
    hairStyle: (h >>> 8) % 5, // 0 buzz, 1 short, 2 quiff, 3 afro, 4 bald
    beard: (h >>> 12) % 4 === 0,
    shirt: pick(SHIRTS, h, 16),
  };
}

/**
 * Just the head (hair, ears, face, beard) in the face's 100×100 space, with
 * no background, neck or shoulders, so it can sit on another drawing (the
 * walkout's full-body figure). Must be rendered inside an <Svg>.
 */
export function FaceHead({ seed, transform }) {
  const { skin, hair, hairStyle, beard } = faceTraits(seed);
  return (
    <G transform={transform}>
      {/* Hair back (afro) */}
      {hairStyle === 3 && <Circle cx="50" cy="38" r="27" fill={hair} />}
      {/* Head */}
      <Ellipse cx="50" cy="42" rx="20" ry="23" fill={skin} />
      {/* Ears */}
      <Ellipse cx="30" cy="44" rx="3.5" ry="5" fill={skin} />
      <Ellipse cx="70" cy="44" rx="3.5" ry="5" fill={skin} />
      {/* Hair top */}
      {hairStyle === 0 && (
        <Path d="M30 38 Q32 18 50 18 Q68 18 70 38 Q66 28 50 27 Q34 28 30 38 Z" fill={hair} opacity="0.85" />
      )}
      {hairStyle === 1 && (
        <Path d="M29 40 Q28 15 50 15 Q72 15 71 40 Q68 26 50 25 Q32 26 29 40 Z" fill={hair} />
      )}
      {hairStyle === 2 && (
        <Path d="M29 40 Q27 14 52 11 Q76 14 71 40 Q66 22 54 24 Q44 20 29 40 Z" fill={hair} />
      )}
      {hairStyle === 3 && (
        <Path d="M28 36 Q30 14 50 14 Q70 14 72 36 Q60 26 50 26 Q40 26 28 36 Z" fill={hair} />
      )}
      {/* Eyebrows */}
      <Rect x="37" y="36" width="9" height="2.4" rx="1.2" fill={hair} opacity="0.9" />
      <Rect x="54" y="36" width="9" height="2.4" rx="1.2" fill={hair} opacity="0.9" />
      {/* Eyes */}
      <Circle cx="41.5" cy="43" r="2.4" fill="#141414" />
      <Circle cx="58.5" cy="43" r="2.4" fill="#141414" />
      {/* Nose */}
      <Path d="M50 45 L47 53 L52 53" fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="1.8" />
      {/* Mouth */}
      <Path d="M43 57 Q50 61 57 57" fill="none" stroke="rgba(60,20,20,0.6)" strokeWidth="2" />
      {/* Beard */}
      {beard && (
        <Path
          d="M30 46 Q31 66 50 67 Q69 66 70 46 Q66 60 50 61 Q34 60 30 46 Z"
          fill={hair}
          opacity="0.75"
        />
      )}
    </G>
  );
}

function GeneratedFace({ seed, size = 40, shirtColor }) {
  const t = faceTraits(seed);
  const shirt = shirtColor || t.shirt;
  const id = `gf${t.hash}`;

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
        <Path d="M10 100 Q14 74 50 70 Q86 74 90 100 Z" fill={shirt} />
        <Path d="M40 71 L50 82 L60 71" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="3" />
        {/* Neck */}
        <Rect x="42" y="58" width="16" height="16" rx="4" fill={t.skin} />
        <FaceHead seed={seed} />
      </G>
    </Svg>
  );
}

export default memo(GeneratedFace);
