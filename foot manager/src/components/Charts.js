/**
 * Charts.js — the small SVG line charts used around the club: the season
 * position tracker, the season's win percentage and the weekly club-funds graph.
 *
 * Both are pure renderers over an array of { label, value } points, so the
 * screens only have to build the data.
 *
 * The chart measures the box it is given (onLayout) rather than trusting the
 * `width` a screen computed from the window size: screens subtract their own
 * guess at card padding, and whenever that guess was too small the last point,
 * the line and the fill ran past the right edge of the card. `width` is now
 * only the first-frame estimate.
 */
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Stop, Path, Circle, Line, Text as SvgText } from "react-native-svg";
import { theme } from "../styles/theme";

export const CHART_PAD = { top: 22, bottom: 26, left: 34, right: 12 };
const PAD = CHART_PAD;

/** Dot radius for a series of n points. */
export const dotRadius = (n) => (n > 24 ? 2 : 3);

/**
 * Win percentage after each match, in the order played: the share of all
 * games so far that were won (0–100). Only the club's played games in
 * `matches` count; ties on week keep their given order. Each point carries
 * the result too.
 *
 * @returns [{ label: "W12", value: 50, result: "W"|"D"|"L", won, played }]
 */
export function winRateSeries(matches, teamId) {
  const mine = (matches || [])
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => m && m.played && (m.homeTeam === teamId || m.awayTeam === teamId))
    .sort((a, b) => (Number(a.m.week) || 0) - (Number(b.m.week) || 0) || a.i - b.i);
  let won = 0;
  return mine.map(({ m }, k) => {
    const home = m.homeTeam === teamId;
    const my = Number(home ? m.homeScore : m.awayScore) || 0;
    const th = Number(home ? m.awayScore : m.homeScore) || 0;
    // A cup tie settled on penalties stays a draw, as the record books have it
    const result = my > th ? "W" : my < th ? "L" : "D";
    if (result === "W") won++;
    const played = k + 1;
    return { label: `W${m.week}`, value: Math.round((won / played) * 1000) / 10, result, won, played };
  });
}

/**
 * Pure geometry for a line chart, kept separate so it can be checked in Node.
 *
 * Every point, the line and the fill stay inside the plot box: x runs from the
 * left axis to the right edge minus the dot radius (so the end dot is not cut
 * off), and y values outside [min, max] are clamped to the nearest edge.
 *
 * @returns {{ xy: {x:number,y:number}[], pathD: string, fillD: string,
 *             plot: {left:number,right:number,top:number,bottom:number},
 *             yOf: (v:number)=>number }}
 */
export function lineChartGeometry(points, { width, height, min = 0, max = 20 }) {
  const n = points ? points.length : 0;
  const r = dotRadius(n);
  const left = PAD.left + r + 1;
  const right = Math.max(left, width - PAD.right - r - 1);
  const top = PAD.top;
  const bottom = Math.max(top, height - PAD.bottom);
  const span = max - min || 1;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  // Unclamped — used for gridlines, which are skipped when off the plot.
  const yOf = (v) => top + ((v - min) / span) * (bottom - top);
  const yClamped = (v) => {
    const c = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
    return yOf(c);
  };
  const xOf = (i) => (n > 1 ? left + (i / (n - 1)) * (right - left) : (left + right) / 2);
  const xy = n ? points.map((p, i) => ({ x: xOf(i), y: yClamped(p.value) })) : [];
  const f = (v) => Math.round(v * 10) / 10;
  const pathD = xy.map((p, i) => `${i === 0 ? "M" : "L"} ${f(p.x)} ${f(p.y)}`).join(" ");
  const fillD = xy.length
    ? `${pathD} L ${f(xy[xy.length - 1].x)} ${f(bottom)} L ${f(xy[0].x)} ${f(bottom)} Z`
    : "";
  return { xy, pathD, fillD, plot: { left, right, top, bottom }, yOf };
}

/**
 * Line chart with a gradient fill, dashed gridlines and a dot per point.
 *
 * @param points  [{ label, value }] — x is index order, value is the y value
 * @param width   first-frame width estimate in dp; the chart then fills its parent
 * @param height  chart height in dp
 * @param min/max y-axis bounds (max may be inverted for "lower is better")
 * @param format  value → axis label
 * @param ticks   y values to draw gridlines at
 * @param valueFormat  optional value → label drawn above the dots that carry
 *                an x label (so they never crowd; the last point always has one)
 * A point may carry its own `color` for its dot (e.g. by match result).
 */
export function LineChart({
  points,
  width,
  height = 160,
  min = 0,
  max = 20,
  ticks = [1, 5, 10, 15, 20],
  color = theme.colors.accent,
  format = (v) => `${Math.round(v)}`,
  valueFormat = null,
  testID,
  emptyLabel = "Not enough data yet",
}) {
  const [measured, setMeasured] = useState(0);
  const onLayout = useCallback((e) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    setMeasured((prev) => (w > 0 && w !== prev ? w : prev));
  }, []);
  const w = measured || Math.max(0, Math.floor(width || 0)) || 300;

  const geo = useMemo(
    () => lineChartGeometry(points || [], { width: w, height, min, max }),
    [points, w, height, min, max],
  );

  const gradientId = useMemo(() => `grad-${Math.random().toString(36).slice(2, 9)}`, []);

  if (!points || !points.length) {
    return (
      <View style={[styles.empty, { height }]} testID={testID}>
        <Text style={styles.emptyText}>{emptyLabel}</Text>
      </View>
    );
  }

  const n = points.length;
  const r = dotRadius(n);
  // Label every nth point so the axis does not crowd; the last point is always
  // labelled, so drop a stepped label that would sit on top of it.
  const labelEvery = Math.max(1, Math.ceil(n / 7));
  const showLabel = (i) =>
    i === n - 1 || (i % labelEvery === 0 && (n - 1 - i >= Math.max(1, labelEvery / 2) || n <= 2));

  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} testID={testID}>
      <Svg width={w} height={height}>
        <Defs>
          <LinearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <Stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </LinearGradient>
        </Defs>
        {ticks.map((t) => {
          const y = geo.yOf(t);
          if (!Number.isFinite(y) || y < geo.plot.top - 1 || y > geo.plot.bottom + 1) return null;
          return (
            <React.Fragment key={t}>
              <Line x1={PAD.left} y1={y} x2={w - PAD.right} y2={y} stroke={theme.colors.cardBorder} strokeWidth="0.5" strokeDasharray="4,4" />
              <SvgText x={PAD.left - 5} y={y + 3.5} fontSize="9" fill={theme.colors.textTertiary} textAnchor="end">
                {format(t)}
              </SvgText>
            </React.Fragment>
          );
        })}
        <Path d={geo.fillD} fill={`url(#${gradientId})`} />
        <Path d={geo.pathD} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {geo.xy.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={r} fill={points[i].color || color} />
        ))}
        {valueFormat &&
          geo.xy.map((p, i) => {
            if (!showLabel(i)) return null;
            // Above the dot, or below it when the dot hugs the top of the plot
            const y = p.y - 7 < geo.plot.top - 12 ? p.y + 13 : p.y - 7;
            return (
              <SvgText
                key={`v${i}`}
                x={p.x}
                y={y}
                fontSize="9"
                fontWeight="bold"
                fill={theme.colors.textSecondary}
                textAnchor={n > 1 && i === n - 1 ? "end" : n > 1 && i === 0 ? "start" : "middle"}
              >
                {valueFormat(points[i].value)}
              </SvgText>
            );
          })}
        {points.map((p, i) =>
          showLabel(i) ? (
            <SvgText
              key={`l${i}`}
              x={geo.xy[i].x}
              y={height - 4}
              fontSize="9"
              fill={theme.colors.textTertiary}
              textAnchor={n > 1 && i === n - 1 ? "end" : "middle"}
            >
              {p.label}
            </SvgText>
          ) : null,
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  // Stretch to the parent's width so onLayout reports the real space available.
  wrap: { alignSelf: "stretch", overflow: "hidden" },
  empty: { alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  emptyText: { fontSize: 12, color: theme.colors.textTertiary },
});

export default LineChart;
