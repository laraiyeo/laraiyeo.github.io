/**
 * TeamGlow.js — a soft halo in a club's colour behind a round portrait.
 *
 * Shadows with a colour do not draw the same on Android and iPhone, so the
 * glow is a few see-through rings, widest and faintest first. Put it as the
 * first child of a box that is as big as the portrait.
 */
import React from "react";
import { View } from "react-native";

/** A colour light enough to be seen as a glow on a green pitch. */
export function glowColor(hex, fallback = "#ffffff") {
  const c = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}/i.test(c)) return fallback;
  let rgb = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
  const lum = (v) => (0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]) / 255;
  for (let i = 0; i < 8 && lum(rgb) < 0.42; i++) rgb = rgb.map((v) => Math.round(v + (255 - v) * 0.16));
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const RINGS = [
  { grow: 11, alpha: "26" },
  { grow: 7, alpha: "40" },
  { grow: 3.5, alpha: "73" },
];

export default function TeamGlow({ color, size, testID }) {
  const c = glowColor(color);
  return (
    <View pointerEvents="none" testID={testID} style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}>
      {RINGS.map((r) => (
        <View
          key={r.grow}
          style={{
            position: "absolute",
            left: -r.grow,
            top: -r.grow,
            width: size + r.grow * 2,
            height: size + r.grow * 2,
            borderRadius: size / 2 + r.grow,
            backgroundColor: c + r.alpha,
          }}
        />
      ))}
    </View>
  );
}
