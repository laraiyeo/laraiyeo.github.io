/**
 * PcCharts.js — the player career's charts: a line over time and columns by
 * season. One series each, so the title names it and there's no legend.
 * Touch and slide along the line (or tap a column) to read any point; the
 * same numbers are in the table underneath ("Show numbers").
 */
import React, { useCallback, useMemo, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { niceStep } from "../Charts";

export const SERIES = "#3987E5"; // (reads on the dark and the light card alike)
const PAD = { top: 16, right: 14, bottom: 20, left: 36 };
const useWidth = (first = 300) => {
  const [w, setW] = useState(0);
  const onLayout = useCallback((e) => setW(Math.floor(e.nativeEvent.layout.width)), []);
  return [w || first, onLayout];
};
/** Round ticks that cover [lo, hi]: { min, max, ticks }. */
export function scaleFor(values, { want = 3, floor = null, whole = false, flat = 0 } = {}) {
  const v = values.filter((x) => Number.isFinite(x));
  if (!v.length) return { min: 0, max: 1, ticks: [0, 1] };
  let lo = Math.min(...v), hi = Math.max(...v);
  if (hi - lo < (whole ? 2 : 0.4)) (lo -= whole ? 1 : 0.2), (hi += whole ? 1 : 0.2);
  // (a line that has hardly moved: enough room above and below for the numbers beside it to differ)
  const room = Math.abs(hi) * flat;
  if (hi - lo < room) (lo -= (room - (hi - lo)) / 2), (hi = lo + room);
  let step = niceStep(hi - lo, want);
  if (whole) step = Math.max(1, Math.round(step));
  let min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step;
  if (floor != null) min = Math.max(floor, min);
  const ticks = [];
  for (let t = min; t <= max + step * 0.001 && ticks.length < 9; t += step) ticks.push(Math.round(t * 1000) / 1000);
  return { min, max, ticks };
}

/**
 * points: [{ label, full, value }] · refs: [{ value, label }] dashed lines with
 * their name and number · format(value) → text
 */
export function TrendChart({ points, refs = [], format = String, height = 150, floor = null, whole = false, flat = 0, testID, empty = "The line starts after your first week." }) {
  const [w, onLayout] = useWidth(), [at, setAt] = useState(null);
  const sc = useMemo(() => scaleFor([...points.map((p) => p.value), ...refs.map((r) => r.value)], { floor, whole, flat }), [points, refs, floor, whole, flat]);
  // The first label, the last, and up to three between, where the label changes
  const marks = useMemo(() => marksOf(points), [points]);
  if (points.length < 2) return <Text style={s.empty} testID={testID}>{empty}</Text>;
  const right = w - PAD.right, bottom = height - PAD.bottom, X = (i) => PAD.left + (i / (points.length - 1)) * (right - PAD.left), Y = (v) => PAD.top + (1 - (v - sc.min) / (sc.max - sc.min || 1)) * (bottom - PAD.top);
  const d = points.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(" "), n = points.length - 1, sel = at == null ? null : Math.max(0, Math.min(n, at));
  const move = (e) => setAt(Math.round(((e.nativeEvent.locationX - PAD.left) / Math.max(1, right - PAD.left)) * n));
  const tipW = 128, tipX = sel == null ? 0 : Math.max(2, Math.min(w - tipW - 2, X(sel) - tipW / 2)), last = points[n];
  return (
    <View onLayout={onLayout} style={{ height }} testID={testID} accessible accessibilityLabel={`${format(points[0].value)} at the start, ${format(last.value)} now`}>
      <Svg width={w} height={height}>
        {sc.ticks.map((t) => <Line key={t} x1={PAD.left} x2={right} y1={Y(t)} y2={Y(t)} stroke={theme.colors.cardBorder} strokeWidth="1" />)}
        {refs.map((r) => <Line key={r.label} x1={PAD.left} x2={right} y1={Y(r.value)} y2={Y(r.value)} stroke={theme.colors.textSecondary} strokeWidth="1.5" strokeDasharray="6 4" />)}
        <Path d={`${d} L${X(n).toFixed(1)} ${bottom} L${PAD.left} ${bottom} Z`} fill={SERIES} fillOpacity="0.1" />
        <Path d={d} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {sel != null ? <Line x1={X(sel)} x2={X(sel)} y1={PAD.top} y2={bottom} stroke={theme.colors.textTertiary} strokeWidth="1" /> : null}
        <Circle cx={X(sel ?? n)} cy={Y(points[sel ?? n].value)} r="5" fill={SERIES} stroke={theme.colors.cardBackground} strokeWidth="2" />
      </Svg>
      {sc.ticks.map((t) => <Text key={t} style={[s.axis, s.y, { top: Y(t) - 7 }]}>{format(t)}</Text>)}
      {marks.map((i) => <Text key={i} style={[s.axis, s.x, { left: Math.max(PAD.left - 8, Math.min(w - 44, X(i) - 22)), top: bottom + 4 }]}>{points[i].label}</Text>)}
      {refs.map((r) => <Text key={r.label} style={[s.ref, { top: Y(r.value) - 14 }]}>{r.label} {format(r.value)}</Text>)}
      {sel == null ? <Text style={[s.end, { top: Math.max(0, Y(last.value) - 20) }]}>{format(last.value)}</Text> : (
        <View style={[s.tip, { left: tipX, width: tipW }]} pointerEvents="none">
          <Text style={s.tipV}>{format(points[sel].value)}</Text>
          <Text style={s.tipL} numberOfLines={1}>{points[sel].full || points[sel].label}</Text>
        </View>
      )}
      <View style={s.touch} testID={testID ? `${testID}-touch` : undefined} onStartShouldSetResponder={() => true} onResponderGrant={move} onResponderMove={move} onResponderRelease={() => setAt(null)} onResponderTerminate={() => setAt(null)} />
    </View>
  );
}
function marksOf(points) {
  const n = points.length - 1, first = points.map((p, i) => i).filter((i) => i === 0 || points[i].label !== points[i - 1].label), step = Math.max(1, Math.ceil(first.length / 5)), out = first.filter((_, k) => k % step === 0 && first[k] < n * 0.9);
  return out.length && points[out[out.length - 1]]?.label === points[n].label ? out : [...out, n];
}

/** points: [{ label, value, full, now }] — tap one to read it; the best and the latest carry their number. */
export function ColumnChart({ points, format = String, height = 140, testID }) {
  const [w, onLayout] = useWidth(), [at, setAt] = useState(null);
  const sc = scaleFor([0, ...points.map((p) => p.value)], { floor: 0, whole: points.every((p) => Number.isInteger(p.value)) }), bottom = height - PAD.bottom, right = w - PAD.right, band = (right - PAD.left) / Math.max(1, points.length), bar = Math.min(24, Math.max(4, band - 2)), Y = (v) => PAD.top + (1 - v / (sc.max || 1)) * (bottom - PAD.top);
  const best = points.reduce((b, p, i) => (p.value > points[b].value ? i : b), 0), n = points.length - 1, every = Math.max(1, Math.ceil(points.length / 8));
  return (
    <View onLayout={onLayout} style={{ height }} testID={testID}>
      <Svg width={w} height={height}>
        {sc.ticks.map((t) => <Line key={t} x1={PAD.left} x2={right} y1={Y(t)} y2={Y(t)} stroke={theme.colors.cardBorder} strokeWidth="1" />)}
        {points.map((p, i) => {
          const x = PAD.left + band * (i + 0.5) - bar / 2, y = Y(p.value), h = bottom - y, r = Math.min(4, h, bar / 2);
          return h > 0.5 ? <Path key={i} d={`M${x} ${bottom} V${y + r} Q${x} ${y} ${x + r} ${y} H${x + bar - r} Q${x + bar} ${y} ${x + bar} ${y + r} V${bottom} Z`} fill={SERIES} fillOpacity={at == null || at === i ? 1 : 0.45} /> : <Rect key={i} x={x} y={bottom - 1} width={bar} height="1" fill={SERIES} />;
        })}
      </Svg>
      {sc.ticks.map((t) => <Text key={t} style={[s.axis, s.y, { top: Y(t) - 7 }]}>{format(t)}</Text>)}
      {points.map((p, i) => (i % every === 0 || i === n ? <Text key={i} style={[s.axis, s.x, { left: PAD.left + band * (i + 0.5) - 22, top: bottom + 4 }]}>{p.label}</Text> : null))}
      {points.map((p, i) => ((at == null ? i === best || i === n : i === at) && p.value ? <Text key={i} style={[s.cap, { left: PAD.left + band * (i + 0.5) - 26, top: Y(p.value) - 15 }]}>{format(p.value)}</Text> : null))}
      {points.map((p, i) => <TouchableOpacity key={i} activeOpacity={1} accessibilityLabel={`${p.full || p.label}: ${format(p.value)}`} style={{ position: "absolute", top: 0, bottom: 0, left: PAD.left + band * i, width: band }} onPress={() => setAt(at === i ? null : i)} />)}
    </View>
  );
}

/** Then and now on one line, 0-99: a ring where he started, a dot where he is. */
export function ThenNow({ rows }) {
  const [w, onLayout] = useWidth(200), X = (v) => 6 + (Math.max(20, Math.min(99, v)) - 20) / 79 * (w - 12);
  return (
    <View>
      <View style={s.key}>
        <View style={[s.dot, { backgroundColor: "transparent", borderWidth: 2, borderColor: SERIES }]} /><Text style={s.tipL}>When you started</Text>
        <View style={[s.dot, { backgroundColor: SERIES, marginLeft: 8 }]} /><Text style={s.tipL}>Now</Text>
      </View>
      {rows.map((r, i) => (
        <View key={r.label} style={s.row}>
          <Text style={s.rowL} numberOfLines={1}>{r.label}</Text>
          <View style={{ flex: 1, height: 16 }} onLayout={i ? undefined : onLayout}>
            <Svg width={w} height={16}>
              <Line x1={6} x2={w - 6} y1={8} y2={8} stroke={theme.colors.cardBorder} strokeWidth="1" />
              <Line x1={X(r.from)} x2={X(r.to)} y1={8} y2={8} stroke={SERIES} strokeWidth="2" />
              <Circle cx={X(r.from)} cy={8} r="4" fill={theme.colors.cardBackground} stroke={SERIES} strokeWidth="2" />
              <Circle cx={X(r.to)} cy={8} r="5" fill={SERIES} stroke={theme.colors.cardBackground} strokeWidth="1.5" />
            </Svg>
          </View>
          <Text style={s.rowV}>{Math.round(r.from)} → {Math.round(r.to)}</Text>
        </View>
      ))}
    </View>
  );
}

/** The numbers behind a chart, newest first. */
export function Numbers({ points, format = String }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <TouchableOpacity onPress={() => setOpen(!open)} hitSlop={6} style={{ alignSelf: "flex-start", paddingVertical: 4 }}><Text style={s.link}>{open ? "Hide numbers" : "Show numbers"}</Text></TouchableOpacity>
      {open ? [...points].reverse().slice(0, 60).map((p, i) => (
        <View key={i} style={s.num}><Text style={s.tipL}>{p.full || p.label}</Text><Text style={s.numV}>{format(p.value)}</Text></View>
      )) : null}
    </View>
  );
}

const s = trackStyles({
  empty: { fontSize: 12, color: theme.colors.textTertiary, paddingVertical: 14 },
  axis: { position: "absolute", fontSize: 9.5, color: theme.colors.textTertiary, fontVariant: ["tabular-nums"] },
  y: { left: 0, width: PAD.left - 6, textAlign: "right" },
  x: { width: 44, textAlign: "center" },
  ref: { position: "absolute", left: PAD.left + 2, fontSize: 9.5, fontWeight: "700", color: theme.colors.textSecondary },
  end: { position: "absolute", right: 4, fontSize: 11, fontWeight: "900", color: theme.colors.textPrimary },
  cap: { position: "absolute", width: 52, textAlign: "center", fontSize: 10.5, fontWeight: "900", color: theme.colors.textPrimary },
  touch: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  tip: { position: "absolute", top: -6, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: theme.colors.surfaceTertiary },
  tipV: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  tipL: { fontSize: 10.5, color: theme.colors.textSecondary },
  key: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  rowL: { width: 74, fontSize: 11.5, fontWeight: "700", color: theme.colors.textSecondary },
  rowV: { width: 54, textAlign: "right", fontSize: 11.5, fontWeight: "900", color: theme.colors.textPrimary, fontVariant: ["tabular-nums"] },
  link: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  num: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  numV: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary, fontVariant: ["tabular-nums"] },
});
