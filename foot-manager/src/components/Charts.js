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
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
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
export function lineChartGeometry(points, { width, height, min = 0, max = 20, padLeft = PAD.left }) {
  const n = points ? points.length : 0;
  const r = dotRadius(n);
  const left = padLeft + r + 1;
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

  // Room for the longest label on the axis ("$19.9M")
  const padLeft = Math.max(PAD.left, Math.ceil(Math.max(0, ...ticks.map((t) => String(format(t)).length)) * 5.6) + 8);
  const geo = useMemo(
    () => lineChartGeometry(points || [], { width: w, height, min, max, padLeft }),
    [points, w, height, min, max, padLeft],
  );

  const gradientId = useMemo(() => `grad-${Math.random().toString(36).slice(2, 9)}`, []);

  if (!points || !points.length) {
    return (
      <View style={[styles.empty, { height: Math.min(height, 72) }]} testID={testID}>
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
        {ticks.map((t, i) => {
          const y = geo.yOf(t);
          if (!Number.isFinite(y) || y < geo.plot.top - 1 || y > geo.plot.bottom + 1) return null;
          return (
            <React.Fragment key={`${i}-${t}`}>
              <Line x1={padLeft} y1={y} x2={w - PAD.right} y2={y} stroke={theme.colors.cardBorder} strokeWidth="0.5" strokeDasharray="4,4" />
              <SvgText x={padLeft - 5} y={y + 3.5} fontSize="9" fill={theme.colors.textTertiary} textAnchor="end">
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

// ─────────────────────────────────────────────────────────────────────────────
// Callouts under a tapped bar segment
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Where to put an explanation box under one segment of a horizontal bar:
 * centred under the segment, slid sideways so it never runs past either end
 * of the bar (or the card), with a caret pointing up at the segment.
 *
 * @param start     segment's left edge, px from the bar's left
 * @param width     segment's width in px
 * @param barWidth  the bar's (and the box's container's) width in px
 * @param boxWidth  preferred box width; capped at the bar's width
 * @param caret     caret width in px
 * @returns {{ boxLeft: number, boxWidth: number, caretLeft: number, center: number }}
 *          caretLeft is relative to the bar's left edge, like boxLeft
 */
export function calloutLayout({ start = 0, width = 0, barWidth = 0, boxWidth = 240, caret = 12 } = {}) {
  const bw = Math.max(0, Number(barWidth) || 0);
  const box = Math.max(0, Math.min(bw, Number(boxWidth) || 0));
  const s = Math.max(0, Math.min(bw, Number(start) || 0));
  const center = Math.max(0, Math.min(bw, s + Math.max(0, Number(width) || 0) / 2));
  const boxLeft = Math.max(0, Math.min(bw - box, center - box / 2));
  // The caret stays over the segment but inside the box's rounded corners
  const caretLeft = Math.max(boxLeft + 4, Math.min(boxLeft + box - caret - 4, center - caret / 2));
  const r = (v) => Math.round(v * 10) / 10;
  return { boxLeft: r(boxLeft), boxWidth: r(box), caretLeft: r(Math.max(0, caretLeft)), center: r(center) };
}

/** Left edge (px) of each segment of a stacked bar laid out by flowBar.layoutSegments. */
export function segmentStarts(segs) {
  let x = 0;
  return (segs || []).map((s) => {
    const start = x;
    x += Math.max(0, s?.px || 0);
    return start;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Crowd and takings by ticket price (Clubhouse → Prices)
// ─────────────────────────────────────────────────────────────────────────────

/** A round step giving about `target` intervals across `span`. */
export function niceStep(span, target = 4) {
  const raw = Math.max(1e-9, span / Math.max(1, target));
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
}

/** "32K", "1.2M" — short numbers for axis labels. */
export const compactNumber = (v) => {
  const a = Math.abs(v || 0);
  const s = v < 0 ? "−" : "";
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, "")}K`;
  return `${s}${Math.round(a)}`;
};

/**
 * Layout for the ticket-price chart: two panels on one price axis — the crowd
 * as bars against the ground's capacity (top) and net takings as a line with
 * its own money axis (bottom) — plus markers for the manager's price, the
 * going rate and the best price, and the "fans furious" zone.
 *
 * @param sweep  ClubhouseScreen.priceSweep() result: { rows: [{price, crowd,
 *               fill, takings, fanMood}], best, auto, furiousFrom, lo, hi, capacity }
 */
export function priceSweepGeometry(sweep, { width, price, panelH = 84 }) {
  const P = { l: 40, r: 14, t: 26, gap: 30, b: 32 };
  const left = P.l;
  const right = Math.max(left + 100, (width || 0) - P.r);
  const w = right - left;
  const rows = sweep?.rows || [];
  const lo = sweep?.lo ?? 0;
  const hi = Math.max(lo + 1, sweep?.hi ?? lo + 1);
  const span = hi - lo;
  const x = (p) => left + ((Math.max(lo, Math.min(hi, p)) - lo) / span) * w;
  const f = (v) => Math.round(v * 10) / 10;

  // Crowd panel (bars against the capacity)
  const crowd = { top: P.t, bottom: P.t + panelH };
  const cap = Math.max(1, sweep?.capacity || 0, ...rows.map((r) => r.crowd || 0));
  const yC = (v) => crowd.bottom - Math.max(0, Math.min(1, (v || 0) / cap)) * panelH;
  const xs = rows.map((r) => x(r.price));
  let minGap = w;
  for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 0) minGap = Math.min(minGap, xs[i] - xs[i - 1]);
  const bw = Math.max(3, Math.min(16, minGap * 0.62));
  const bars = rows.map((r, i) => {
    const y = yC(r.crowd);
    return { price: r.price, x: f(Math.max(left, Math.min(right - bw, xs[i] - bw / 2))), w: f(bw), y: f(y), h: f(crowd.bottom - y), furious: r.fanMood === "Furious", soldOut: (r.fill || 0) >= 0.999 };
  });
  const crowdTicks = [0, 0.5, 1].map((t) => ({ value: Math.round(cap * t), y: f(yC(cap * t)) }));

  // Takings panel (line + area on its own money axis)
  const money = { top: crowd.bottom + P.gap, bottom: crowd.bottom + P.gap + panelH };
  const takings = rows.map((r) => r.takings || 0);
  const rawMax = Math.max(1, ...takings, sweep?.best?.takings || 0);
  const minT = Math.min(0, ...takings);
  const step = niceStep(rawMax - minT, 2);
  const maxT = Math.ceil(rawMax / step) * step;
  const yM = (v) => money.bottom - ((v - minT) / Math.max(1, maxT - minT)) * panelH;
  const pts = rows.map((r, i) => ({ x: f(xs[i]), y: f(yM(r.takings || 0)) }));
  const lineD = pts.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" ");
  const base = f(yM(Math.max(minT, 0)));
  const areaD = pts.length ? `${lineD} L ${pts[pts.length - 1].x} ${base} L ${pts[0].x} ${base} Z` : "";
  const moneyTicks = [];
  for (let v = minT < 0 ? Math.floor(minT / step) * step : 0; v <= maxT + 1e-6; v += step) moneyTicks.push({ value: v, y: f(yM(v)) });

  // Price axis: round ticks, the going rate's tick replacing any too close to it
  const autoX = f(x(sweep?.auto ?? lo));
  const priceTicks = (n) => {
    const pStep = niceStep(span, n);
    const out = [];
    for (let v = Math.ceil(lo / pStep) * pStep; v <= hi + 1e-6; v += pStep) out.push({ value: Math.round(v * 100) / 100, x: f(x(v)) });
    const kept = out.filter((t) => Math.abs(t.x - autoX) >= 26);
    kept.push({ value: sweep?.auto ?? lo, x: autoX, auto: true });
    return kept.sort((a, b) => a.x - b.x);
  };
  const nT = Math.max(2, Math.min(6, Math.floor(w / 60)));
  let ticks = priceTicks(nT);
  // The going rate can swallow one of only two round ticks: go one step finer
  if (ticks.length < 3) {
    const finer = priceTicks(nT + 2);
    if (finer.length > ticks.length && finer.every((t, i) => i === 0 || t.x - finer[i - 1].x >= 20)) ticks = finer;
  }

  const furiousPrice = sweep?.furiousFrom != null ? Math.min(sweep.furiousFrom, (sweep.auto || 0) * 1.3) : null;
  return {
    width: right + P.r,
    height: money.bottom + P.b,
    left,
    right,
    crowd,
    money,
    capacity: cap,
    capY: f(yC(cap)),
    bars,
    crowdTicks,
    moneyTicks,
    lineD,
    areaD,
    ticks,
    you: { price, x: f(x(price)) },
    auto: { price: sweep?.auto, x: autoX },
    best: sweep?.best ? { price: sweep.best.price, x: f(x(sweep.best.price)), y: f(yM(sweep.best.takings || 0)), takings: sweep.best.takings } : null,
    furious: furiousPrice != null && furiousPrice < hi ? { price: furiousPrice, x: f(x(furiousPrice)) } : null,
    xOf: x,
  };
}

const styles = trackStyles({
  // Stretch to the parent's width so onLayout reports the real space available.
  wrap: { alignSelf: "stretch", overflow: "hidden" },
  empty: { alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  emptyText: { fontSize: 12, color: theme.colors.textTertiary },
});

export default LineChart;
