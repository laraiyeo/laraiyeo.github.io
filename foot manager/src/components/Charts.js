/**
 * Charts.js — the small SVG line charts used around the club: the season
 * position tracker and the weekly club-funds graph.
 *
 * Both are pure renderers over an array of { label, value } points, so the
 * screens only have to build the data.
 */
import React, { useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Stop, Path, Circle, Line, Text as SvgText } from "react-native-svg";
import { theme } from "../styles/theme";

const PAD = { top: 22, bottom: 26, left: 34, right: 12 };

/**
 * Line chart with a gradient fill, dashed gridlines and a dot per point.
 *
 * @param points  [{ label, value }] — x is index order, value is the y value
 * @param width   chart width in dp
 * @param height  chart height in dp
 * @param min/max y-axis bounds (max may be inverted for "lower is better")
 * @param format  value → axis label
 * @param ticks   y values to draw gridlines at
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
  testID,
  emptyLabel = "Not enough data yet",
}) {
  const chartW = width - PAD.left - PAD.right;
  const chartH = height - PAD.top - PAD.bottom;
  const span = max - min || 1;
  const yOf = (v) => PAD.top + ((v - min) / span) * chartH;

  const { pathD, fillD, stepX } = useMemo(() => {
    if (!points || points.length < 1) return { pathD: "", fillD: "", stepX: 0 };
    const sx = chartW / Math.max(1, points.length - 1);
    const d = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${PAD.left + i * sx} ${yOf(p.value)}`)
      .join(" ");
    const fill = `${d} L ${PAD.left + (points.length - 1) * sx} ${PAD.top + chartH} L ${PAD.left} ${PAD.top + chartH} Z`;
    return { pathD: d, fillD: fill, stepX: sx };
  }, [points, chartW, chartH, min, max]);

  const gradientId = useMemo(() => `grad-${Math.random().toString(36).slice(2, 9)}`, []);

  if (!points || !points.length) {
    return (
      <View style={[styles.empty, { width, height }]} testID={testID}>
        <Text style={styles.emptyText}>{emptyLabel}</Text>
      </View>
    );
  }

  // Label every nth point so the axis does not crowd
  const labelEvery = Math.max(1, Math.ceil(points.length / 7));

  return (
    <Svg width={width} height={height} testID={testID}>
      <Defs>
        <LinearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <Stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </LinearGradient>
      </Defs>
      {ticks.map((t) => {
        const y = yOf(t);
        if (y < PAD.top - 1 || y > PAD.top + chartH + 1) return null;
        return (
          <React.Fragment key={t}>
            <Line x1={PAD.left} y1={y} x2={width - PAD.right} y2={y} stroke={theme.colors.cardBorder} strokeWidth="0.5" strokeDasharray="4,4" />
            <SvgText x={PAD.left - 5} y={y + 3.5} fontSize="9" fill={theme.colors.textTertiary} textAnchor="end">
              {format(t)}
            </SvgText>
          </React.Fragment>
        );
      })}
      <Path d={fillD} fill={`url(#${gradientId})`} />
      <Path d={pathD} fill="none" stroke={color} strokeWidth="2" />
      {points.map((p, i) => (
        <Circle key={i} cx={PAD.left + i * stepX} cy={yOf(p.value)} r={points.length > 24 ? 2 : 3} fill={color} />
      ))}
      {points.map((p, i) =>
        i % labelEvery === 0 || i === points.length - 1 ? (
          <SvgText key={`l${i}`} x={PAD.left + i * stepX} y={height - 4} fontSize="9" fill={theme.colors.textTertiary} textAnchor="middle">
            {p.label}
          </SvgText>
        ) : null,
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", justifyContent: "center" },
  emptyText: { fontSize: 12, color: theme.colors.textTertiary },
});

export default LineChart;
