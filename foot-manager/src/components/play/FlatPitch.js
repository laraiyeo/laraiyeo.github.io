/**
 * FlatPitch — the pitch of a playable chance from above, up the screen, where
 * the device can't do 3D. `box` = { w, h, u (middle of the picture), S, A }.
 */
import React from "react";
import { StyleSheet, View } from "react-native";

const ACROSS = 58; // metres of pitch across the picture
const scaleOf = (b) => Math.max(b.w / ACROSS, b.h / 95) * Math.max(0.75, b.zoom || 1);
const across = (b) => {
  const s = scaleOf(b), half = b.w / 2 / s, v = b.A?.heroP ? b.A.heroP.v : 34;
  return half >= 37 ? 34 : Math.max(half - 3, Math.min(71 - half, v));
};
const up = (b) => {
  const half = b.h / 2 / scaleOf(b);
  return half > 57 ? 52.5 : Math.max(-5 + half, Math.min(110 - half, b.u));
};
/** (u, v, z) → [x, y] on that picture. */
export function flatPoint(b, u, v, z = 0) {
  if (!b) return null;
  const s = scaleOf(b);
  return [b.w / 2 + (v - across(b)) * s, b.h / 2 - (u - up(b)) * s - z * s * 0.45];
}

export default function FlatPitch({ box: b, kits, heroId }) {
  if (!b?.A) return <View style={[StyleSheet.absoluteFill, { backgroundColor: "#2E7D3A" }]} />;
  const s = scaleOf(b), at = (u, v) => flatPoint(b, u, v), A = b.A, ours = A.usKey === "home" ? [kits.home, kits.away] : [kits.away, kits.home];
  const line = (u1, v1, u2, v2, key, extra) => {
    const [x0, y1] = at(u1, v1), [x1, y0] = at(u2, v2);
    return <View key={key} style={[{ position: "absolute", left: x0, top: y0, width: Math.max(2, x1 - x0), height: Math.max(2, y1 - y0), borderColor: "rgba(255,255,255,0.75)", borderWidth: 2 }, extra]} />;
  };
  const stripes = [];
  for (let i = 0; i < 10; i += 2) {
    const [x, y] = at((i + 1) * 10.5, 0);
    stripes.push(<View key={i} style={{ position: "absolute", left: x, top: y, width: 68 * s, height: 10.5 * s, backgroundColor: "rgba(0,0,0,0.07)" }} />);
  }
  const r = Math.max(8, s * 1.15), ball = at(A.ball.u, A.ball.v);
  return (
    <View testID="flat-pitch" style={[StyleSheet.absoluteFill, { backgroundColor: "#2E7D3A", overflow: "hidden" }]}>
      {stripes}
      {line(0, 0, 105, 68, "all")}
      {line(52.4, 0, 52.6, 68, "half")}
      {line(0, 13.85, 16.5, 54.15, "b1")}
      {line(88.5, 13.85, 105, 54.15, "b2")}
      {line(0, 24.85, 5.5, 43.15, "s1")}
      {line(99.5, 24.85, 105, 43.15, "s2")}
      {line(-2, 30.34, 0, 37.66, "g1", { backgroundColor: "rgba(255,255,255,0.25)" })}
      {line(105, 30.34, 107, 37.66, "g2", { backgroundColor: "rgba(255,255,255,0.25)" })}
      {A.ps.map((p) => {
        const [x, y] = at(p.u, p.v), mine = p.side === "us";
        return (
          <View key={p.id} style={{ position: "absolute", left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: p.gk ? "#FFD23F" : mine ? ours[0] : ours[1], borderWidth: p.id === heroId ? 3 : 1.5, borderColor: p.id === heroId ? "#FFC94A" : "rgba(255,255,255,0.9)", opacity: p.down > 0 ? 0.6 : 1, alignItems: "center", justifyContent: "center" }} />
        );
      })}
      <View style={{ position: "absolute", left: ball[0] - 5 - A.ball.z, top: ball[1] - 5 - A.ball.z * (1 + s * 0.45), width: 10 + A.ball.z * 2, height: 10 + A.ball.z * 2, borderRadius: 20, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#111111" }} />
    </View>
  );
}
