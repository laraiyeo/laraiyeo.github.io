/**
 * BallView — the ball close up, once he has let go of the sling: where the
 * finger lands is where he strikes it (components/play/hands.js reads it).
 * Right of the middle bends it left and the other way round, below lifts it,
 * above keeps it on the ground.
 *
 * The camera is down behind the real ball (MatchView.ballShot) and this only
 * marks it (`box`: where it is on the screen); a device without 3D gets a ball
 * drawn here (`drawn`).
 */
import React, { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from "react-native-svg";
import { trackStyles } from "../../styles/theme";

// A football from the front: a pentagon in the middle, five round the edge, the seams between
const ring = (r, a0 = -90) => [0, 1, 2, 3, 4].map((i) => ((a0 + i * 72) * Math.PI) / 180).map((a) => [50 + Math.cos(a) * r, 50 + Math.sin(a) * r]);
const poly = (pts) => `M${pts.map((p) => p.map((v) => v.toFixed(2)).join(" ")).join("L")}Z`;
const MID = ring(14.5), OUT = ring(29), EDGE = ring(41);
const PANELS = [poly(MID), ...EDGE.map(([x, y]) => {
  const a = Math.atan2(y - 50, x - 50), s = 0.31, at = (r, d) => [50 + Math.cos(a + d) * r, 50 + Math.sin(a + d) * r];
  return poly([at(35.5, 0), at(41, s * 0.8), at(48.6, s * 0.72), at(48.6, -s * 0.72), at(41, -s * 0.8)]);
})];
const SEAMS = MID.map((p, i) => `M${p[0].toFixed(2)} ${p[1].toFixed(2)}L${OUT[i][0].toFixed(2)} ${OUT[i][1].toFixed(2)}`)
  .concat(OUT.map((p, i) => {
    const a = (-90 + i * 72) * Math.PI / 180, l = [50 + Math.cos(a - 0.32) * 40, 50 + Math.sin(a - 0.32) * 40], r = [50 + Math.cos(a + 0.32) * 40, 50 + Math.sin(a + 0.32) * 40];
    return `M${l[0].toFixed(2)} ${l[1].toFixed(2)}L${p[0].toFixed(2)} ${p[1].toFixed(2)}L${r[0].toFixed(2)} ${r[1].toFixed(2)}`;
  }));

export const Football = memo(function Football({ size }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="bvLight" cx="0.36" cy="0.3" r="0.82">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.62" stopColor="#E4E7EC" />
          <Stop offset="1" stopColor="#8E96A3" />
        </RadialGradient>
        <RadialGradient id="bvShade" cx="0.36" cy="0.3" r="0.85">
          <Stop offset="0.55" stopColor="#000000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000000" stopOpacity="0.5" />
        </RadialGradient>
      </Defs>
      <Circle cx="50" cy="50" r="49" fill="url(#bvLight)" />
      <G>
        {SEAMS.map((d, i) => <Path key={`s${i}`} d={d} stroke="#5C6470" strokeWidth="0.9" fill="none" />)}
        {PANELS.map((d, i) => <Path key={i} d={d} fill="#1B2029" stroke="#1B2029" strokeWidth="1.6" strokeLinejoin="round" />)}
      </G>
      <Circle cx="50" cy="50" r="49" fill="url(#bvShade)" />
      <Ellipse cx="34" cy="26" rx="13" ry="8" fill="#FFFFFF" opacity="0.35" transform="rotate(-28 34 26)" />
    </Svg>
  );
});

function BallView({ box, spot, label, words, left, drawn, top }) {
  const { x, y } = box, r = Math.max(26, box.r);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="ball-view">
      {drawn ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(6,9,14,0.45)" }]} /> : null}
      <Text asWritten style={[styles.label, { top }]} numberOfLines={1}>{label}</Text>
      <Text asWritten style={[styles.words, { top: top + 27 }]} numberOfLines={1}>{spot ? words : "Tap the ball where he should strike it"}</Text>
      {drawn ? <View style={{ position: "absolute", left: x - r, top: y - r }}><Football size={r * 2} /></View> : null}
      <Clock x={x} y={y} r={r + 9} left={left} />
      {spot ? <View style={[styles.spot, { left: x + spot.sx * r - 13, top: y + spot.sy * r - 13 }]}><View style={styles.dot} /></View> : null}
    </View>
  );
}
/** Round the ball, running out: how long he can take over it. */
function Clock({ x, y, r, left }) {
  const c = 2 * Math.PI * r, n = r + 3;
  return (
    <Svg style={{ position: "absolute", left: x - n, top: y - n }} width={n * 2} height={n * 2}>
      <Circle cx={n} cy={n} r={r} stroke="rgba(255,255,255,0.3)" strokeWidth="2" fill="none" />
      <Circle cx={n} cy={n} r={r} stroke="#FFC928" strokeWidth="3" fill="none" strokeLinecap="round" strokeDasharray={`${(c * left).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${n} ${n})`} />
    </Svg>
  );
}

const styles = trackStyles({
  label: { position: "absolute", left: 16, right: 16, textAlign: "center", color: "#FFC928", fontSize: 20, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  words: { position: "absolute", left: 16, right: 16, textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  spot: { position: "absolute", width: 26, height: 26, borderRadius: 13, borderWidth: 3, borderColor: "#E53935", backgroundColor: "rgba(255,255,255,0.35)", alignItems: "center", justifyContent: "center" },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#E53935" },
});
export default memo(BallView);
