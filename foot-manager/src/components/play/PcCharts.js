/**
 * PcCharts.js — the player career's charts: a line over time and columns by
 * season. One series each, so the title names it. It's drawn in the colours of
 * the club he was at, with an upright line and the badge where he changed.
 * Touch and slide along the line (or tap a column) to read any point; the
 * same numbers are in the table underneath ("Show numbers").
 */
import React, { useCallback, useMemo, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
// Follows dark / light mode (Settings → Appearance)
import { parseColor, trackStyles, theme } from "../../styles/theme";
import { teamById } from "../../utils/teamLookup";
import { clubTint } from "../../utils/clubTint";
import { TeamBadge } from "../UI";
import { niceStep } from "../Charts";

export const SERIES = "#3987E5"; // (reads on the dark and the light card alike)
const light = (c) => {
  const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
/** A club's colour as a line on the card: lighter on the dark one, darker on the light one, until it can be told from it (3 : 1). */
export function lineColor(hex, card = theme.colors.cardBackground) {
  let c = parseColor(hex);
  const back = parseColor(card);
  if (!c || !back) return SERIES;
  const bg = light(back), to = bg < 0.4 ? 255 : 0, ok = () => (Math.max(light(c), bg) + 0.05) / (Math.min(light(c), bg) + 0.05) >= 3;
  for (let i = 0; i < 12 && !ok(); i++) c = { r: c.r + (to - c.r) * 0.14, g: c.g + (to - c.g) * 0.14, b: c.b + (to - c.b) * 0.14 };
  return hexOf([c.r, c.g, c.b]);
}
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const alike = (a, b) => { const x = parseColor(a), y = parseColor(b); return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b) < 90; };
/** … of an entry of pc.clubs (its second colour when the first is white or black, or can't be told from `beside`: from one red club to another). */
export const clubLine = (state, c, beside = null) => {
  if (!c) return SERIES;
  const t = teamById(state, c.teamId), main = lineColor(clubTint(c.color || t?.teamColor, t?.teamAwayColor));
  if (!beside || !alike(main, beside)) return main;
  const second = t?.teamAwayColor ? lineColor(clubTint(t.teamAwayColor)) : null;
  if (second && !alike(second, beside) && parseColor(t.teamAwayColor) && clubTint(t.teamAwayColor) === t.teamAwayColor) return second;
  // (no second colour to speak of: a paler, or on a light card a deeper, shade of its own)
  const a = parseColor(main), to = light(parseColor(theme.colors.cardBackground)) < 0.4 ? 255 : 0;
  return hexOf(["r", "g", "b"].map((k) => a[k] + (to - a[k]) * 0.5));
};
/** Every club he has been at → its colour, each to be told from the one before. */
export const clubPaint = (state) => {
  const seen = new Map();
  let last = null;
  [...(state.pc?.clubs || [])].reverse().forEach((c) => { const k = String(c.teamId); if (!seen.has(k)) seen.set(k, clubLine(state, c, last)); last = seen.get(k); });
  return (c) => (c ? seen.get(String(c.teamId)) || clubLine(state, c) : SERIES);
};
/** The clubs in a chart, in order, each in its colour. (one club: nothing to tell apart) */
export function ClubKey({ points, paint }) {
  const list = [...new Map(points.filter((p) => p.club).map((p) => [String(p.club.teamId), p.club])).values()];
  if (list.length < 2) return null;
  return <View style={s.clubs} testID="chart-clubs">{list.map((c) => <View key={String(c.teamId)} style={s.clubKey}><View style={[s.dot, { backgroundColor: paint(c) }]} /><Text style={s.tipL} numberOfLines={1}>{c.name}</Text></View>)}</View>;
}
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
  // (nothing lies right on the bottom line)
  if (floor == null && lo - min < step * 0.05) min -= step;
  if (floor != null) min = Math.max(floor, min);
  const ticks = [];
  for (let t = min; t <= max + step * 0.001 && ticks.length < 9; t += step) ticks.push(Math.round(t * 1000) / 1000);
  return { min, max, ticks };
}

/**
 * points: [{ label, full, value, club }] · paint(club) → its colour · refs: [{ value, label }] dashed lines with
 * their name and number · format(value) → text
 */
export function TrendChart({ points, paint = () => SERIES, refs = [], format = String, height = 150, floor = null, whole = false, flat = 0, testID, empty = "The line starts after your first week." }) {
  const [w, onLayout] = useWidth(), [at, setAt] = useState(null);
  const sc = useMemo(() => scaleFor([...points.map((p) => p.value), ...refs.map((r) => r.value)], { floor, whole, flat }), [points, refs, floor, whole, flat]);
  // The first label, the last, and up to three between, where the label changes
  const marks = useMemo(() => marksOf(points), [points]);
  if (points.length < 2) return <Text style={s.empty} testID={testID}>{empty}</Text>;
  const right = w - PAD.right, bottom = height - PAD.bottom, X = (i) => PAD.left + (i / (points.length - 1)) * (right - PAD.left), Y = (v) => PAD.top + (1 - (v - sc.min) / (sc.max - sc.min || 1)) * (bottom - PAD.top);
  // One stretch per club: the week he moved ends one line and starts the next
  const n = points.length - 1, cuts = points.map((p, i) => i).filter((i) => i && points[i].club !== points[i - 1].club), ends = [0, ...cuts, n], runs = ends.slice(0, -1).map((a, k) => ({ a, b: ends[k + 1], color: paint(points[a].club) })).filter((r) => r.b > r.a);
  const path = (a, b) => points.slice(a, b + 1).map((p, i) => `${i ? "L" : "M"}${X(a + i).toFixed(1)} ${Y(p.value).toFixed(1)}`).join(" "), sel = at == null ? null : Math.max(0, Math.min(n, at));
  const move = (e) => setAt(Math.round(((e.nativeEvent.locationX - PAD.left) / Math.max(1, right - PAD.left)) * n));
  const tipW = 148, tipX = sel == null ? 0 : Math.max(2, Math.min(w - tipW - 2, X(sel) - tipW / 2)), last = points[n], dot = paint(points[sel ?? n].club);
  return (
    <View onLayout={onLayout} style={{ height }} testID={testID} accessible accessibilityLabel={`${format(points[0].value)} at the start, ${format(last.value)} now${cuts.length ? `. New club: ${cuts.map((i) => `${points[i].club?.name}, ${points[i].full}`).join("; ")}` : ""}`}>
      <Svg width={w} height={height}>
        {sc.ticks.map((t) => <Line key={t} x1={PAD.left} x2={right} y1={Y(t)} y2={Y(t)} stroke={theme.colors.cardBorder} strokeWidth="1" />)}
        {refs.map((r) => <Line key={r.label} x1={PAD.left} x2={right} y1={Y(r.value)} y2={Y(r.value)} stroke={theme.colors.textSecondary} strokeWidth="1.5" strokeDasharray="6 4" />)}
        {runs.map((r) => <Path key={`f${r.a}`} d={`${path(r.a, r.b)} L${X(r.b).toFixed(1)} ${bottom} L${X(r.a).toFixed(1)} ${bottom} Z`} fill={r.color} fillOpacity="0.13" />)}
        {cuts.map((i) => <Line key={`c${i}`} x1={X(i)} x2={X(i)} y1={PAD.top - 8} y2={bottom} stroke={theme.colors.textSecondary} strokeWidth="1.5" />)}
        {runs.map((r) => <Path key={`l${r.a}`} d={path(r.a, r.b)} fill="none" stroke={r.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
        {sel != null ? <Line x1={X(sel)} x2={X(sel)} y1={PAD.top} y2={bottom} stroke={theme.colors.textTertiary} strokeWidth="1" /> : null}
        <Circle cx={X(sel ?? n)} cy={Y(points[sel ?? n].value)} r="5" fill={dot} stroke={theme.colors.cardBackground} strokeWidth="2" />
      </Svg>
      {cuts.map((i, k) => (cuts[k + 1] != null && X(cuts[k + 1]) - X(i) < 20 ? null : (
        <View key={`b${i}`} style={[s.badge, { left: X(i) - 9, top: bottom - 21 }]} pointerEvents="none" testID={testID ? `${testID}-move` : undefined}><TeamBadge teamName={points[i].club?.name} teamColor={points[i].club?.color} logoUrl={points[i].club?.logo} size={14} /></View>
      )))}
      {sc.ticks.map((t) => <Text key={t} style={[s.axis, s.y, { top: Y(t) - 7 }]}>{format(t)}</Text>)}
      {marks.map((i) => <Text key={i} style={[s.axis, s.x, { left: Math.max(PAD.left - 8, Math.min(w - 44, X(i) - 22)), top: bottom + 4 }]}>{points[i].label}</Text>)}
      {refs.map((r) => <Text key={r.label} style={[s.ref, { top: Y(r.value) - 14 }]}>{r.label} {format(r.value)}</Text>)}
      {sel == null ? <Text style={[s.end, { top: Math.max(0, Y(last.value) - 20) }]}>{format(last.value)}</Text> : (
        <View style={[s.tip, { left: tipX, width: tipW }]} pointerEvents="none">
          <Text style={s.tipV}>{format(points[sel].value)}</Text>
          <Text style={s.tipL} numberOfLines={1}>{points[sel].full || points[sel].label}</Text>
          {cuts.length ? <Text style={s.tipL} numberOfLines={1}>{points[sel].club?.name}</Text> : null}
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

/**
 * points: [{ label, value, full, now, parts: [{ value, club }] }] — tap one to
 * read it; the best and the latest carry their number. A season at two clubs is
 * stacked in both colours (`split`), or takes the last one's (an average).
 */
export function ColumnChart({ points, paint = () => SERIES, split = true, format = String, height = 140, testID }) {
  const [w, onLayout] = useWidth(), [at, setAt] = useState(null);
  const sc = scaleFor([0, ...points.map((p) => p.value)], { floor: 0, whole: points.every((p) => Number.isInteger(p.value)) }), bottom = height - PAD.bottom, right = w - PAD.right, band = (right - PAD.left) / Math.max(1, points.length), bar = Math.min(24, Math.max(4, band - 2)), Y = (v) => PAD.top + (1 - v / (sc.max || 1)) * (bottom - PAD.top);
  const best = points.reduce((b, p, i) => (p.value > points[b].value ? i : b), 0), n = points.length - 1, every = Math.max(1, Math.ceil(points.length / 8));
  return (
    <View onLayout={onLayout} style={{ height }} testID={testID}>
      <Svg width={w} height={height}>
        {sc.ticks.map((t) => <Line key={t} x1={PAD.left} x2={right} y1={Y(t)} y2={Y(t)} stroke={theme.colors.cardBorder} strokeWidth="1" />)}
        {points.map((p, i) => {
          const x = PAD.left + band * (i + 0.5) - bar / 2, y = Y(p.value), h = bottom - y, r = Math.min(4, h, bar / 2);
          const parts = (p.parts || []).filter((q) => q.value > 0), top = paint((parts[parts.length - 1] || p.parts?.[p.parts.length - 1])?.club), dim = at == null || at === i ? 1 : 0.45;
          if (h <= 0.5) return <Rect key={i} x={x} y={bottom - 1} width={bar} height="1" fill={top} />;
          let low = bottom;
          return (
            <React.Fragment key={i}>
              <Path d={`M${x} ${bottom} V${y + r} Q${x} ${y} ${x + r} ${y} H${x + bar - r} Q${x + bar} ${y} ${x + bar} ${y + r} V${bottom} Z`} fill={top} fillOpacity={dim} />
              {split && parts.length > 1 ? parts.slice(0, -1).map((q, k) => {
                const ph = (q.value / p.value) * h;
                low -= ph;
                return <React.Fragment key={k}><Rect x={x} y={low} width={bar} height={ph} fill={theme.colors.cardBackground} /><Rect x={x} y={low + 1.5} width={bar} height={Math.max(0, ph - 1.5)} fill={paint(q.club)} fillOpacity={dim} /></React.Fragment>;
              }) : null}
            </React.Fragment>
          );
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
export function ThenNow({ rows, color = SERIES }) {
  const [w, onLayout] = useWidth(200), X = (v) => 6 + (Math.max(20, Math.min(99, v)) - 20) / 79 * (w - 12);
  return (
    <View>
      <View style={s.key}>
        <View style={[s.dot, { backgroundColor: "transparent", borderWidth: 2, borderColor: color }]} /><Text style={s.tipL}>When you started</Text>
        <View style={[s.dot, { backgroundColor: color, marginLeft: 8 }]} /><Text style={s.tipL}>Now</Text>
      </View>
      {rows.map((r, i) => (
        <View key={r.label} style={s.row}>
          <Text style={s.rowL} numberOfLines={1}>{r.label}</Text>
          <View style={{ flex: 1, height: 16 }} onLayout={i ? undefined : onLayout}>
            <Svg width={w} height={16}>
              <Line x1={6} x2={w - 6} y1={8} y2={8} stroke={theme.colors.cardBorder} strokeWidth="1" />
              <Line x1={X(r.from)} x2={X(r.to)} y1={8} y2={8} stroke={color} strokeWidth="2" />
              <Circle cx={X(r.from)} cy={8} r="4" fill={theme.colors.cardBackground} stroke={color} strokeWidth="2" />
              <Circle cx={X(r.to)} cy={8} r="5" fill={color} stroke={theme.colors.cardBackground} strokeWidth="1.5" />
            </Svg>
          </View>
          <Text style={s.rowV}>{Math.round(r.from)} → {Math.round(r.to)}</Text>
        </View>
      ))}
    </View>
  );
}

/** The numbers behind a chart, newest first. points: [{ full or label, value or text }] · `note`: what they are, when it isn't plain. */
export function Numbers({ points, note, format = String, testID }) {
  const [open, setOpen] = useState(false);
  return (
    <View testID={testID}>
      <TouchableOpacity testID={testID ? `${testID}-open` : undefined} onPress={() => setOpen(!open)} hitSlop={6} style={{ alignSelf: "flex-start", paddingVertical: 4 }}><Text style={s.link}>{open ? "Hide numbers" : "Show numbers"}</Text></TouchableOpacity>
      {open && note ? <Text style={[s.tipL, { paddingBottom: 3 }]}>{note}</Text> : null}
      {open ? [...points].reverse().slice(0, 60).map((p, i) => (
        <View key={i} style={s.num}><Text style={s.tipL}>{p.full || p.label}</Text><Text style={s.numV}>{p.text ?? format(p.value)}</Text></View>
      )) : null}
    </View>
  );
}

const s = trackStyles({
  empty: { fontSize: 12, color: theme.colors.textTertiary, paddingVertical: 14 },
  axis: { position: "absolute", fontSize: 9.5, color: theme.colors.textTertiary, fontVariant: ["tabular-nums"] },
  y: { left: 0, width: PAD.left - 6, textAlign: "right" },
  x: { width: 44, textAlign: "center" },
  ref: { position: "absolute", left: PAD.left + 2, paddingRight: 3, fontSize: 9.5, fontWeight: "700", color: theme.colors.textSecondary, backgroundColor: theme.colors.cardBackground },
  end: { position: "absolute", right: 4, fontSize: 11, fontWeight: "900", color: theme.colors.textPrimary },
  cap: { position: "absolute", width: 52, textAlign: "center", fontSize: 10.5, fontWeight: "900", color: theme.colors.textPrimary },
  touch: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  tip: { position: "absolute", top: -6, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: theme.colors.surfaceTertiary },
  tipV: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  tipL: { fontSize: 10.5, color: theme.colors.textSecondary },
  key: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 6 },
  badge: { position: "absolute", width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.cardBackground },
  clubs: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 3, marginTop: 4 },
  clubKey: { flexDirection: "row", alignItems: "center", gap: 5, maxWidth: 160 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  rowL: { width: 74, fontSize: 11.5, fontWeight: "700", color: theme.colors.textSecondary },
  rowV: { width: 54, textAlign: "right", fontSize: 11.5, fontWeight: "900", color: theme.colors.textPrimary, fontVariant: ["tabular-nums"] },
  link: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  num: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  numV: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary, fontVariant: ["tabular-nums"] },
});
