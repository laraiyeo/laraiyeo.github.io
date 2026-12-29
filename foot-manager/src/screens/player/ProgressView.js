/**
 * ProgressView — his career in charts (Career → Stats → Charts): overall week
 * by week, form, energy, value and followers, the skills then and now, and the
 * seasons side by side. Everything in the colours of the club he was at then.
 */
import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { getThemeMode, theme } from "../../styles/theme";
import { ChipRow, Section } from "../../components/InsightBits";
import { pcStyles as P } from "../../components/play/bits";
import { ClubKey, clubPaint, ColumnChart, Numbers, ThenNow, TrendChart } from "../../components/play/PcCharts";
import { count, growthOf, kindOf, money, overallOf } from "../../playercareer/pcCore";
import { groupsNow, RECORDS, seasonRanges, seasonSeries, todayOf, trackSeries } from "../../playercareer/pcGrowth";
import { ATTR_GROUPS, figuresFor, isFor } from "../../playercareer/pcData";

const whole = (v) => String(Math.round(v));
const short = (v) => money(v).replace(".0M", "M");
export default function ProgressView({ state, split, views }) {
  const pc = state.pc, [range, setRange] = useState((pc.seasons || []).length ? "career" : "season"), g = growthOf(pc);
  const get = (k) => trackSeries(state, k, range), lines = useMemo(() => ({ o: get("o"), f: get("f"), e: get("e"), v: get("v"), n: get("n") }), [state, range]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = pc.start?.groups, now = groupsNow(pc), gain = lines.o.length > 1 ? lines.o[lines.o.length - 1].value - lines.o[0].value : 0, today = todayOf(state), base = overallOf(pc);
  const seasonOf = [...figuresFor(kindOf(pc), 3), ["rating", "Rating"], ["apps", "Matches"]];
  const [col, setCol] = useState(seasonOf[0][0]), columns = useMemo(() => seasonSeries(state, col), [state, col]), colF = col === "rating" ? (v) => v.toFixed(1) : whole;
  const mode = getThemeMode(), paint = useMemo(() => clubPaint(state), [state.teams, pc.clubs, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Over a career the numbers are a row a season: from its start to its end, or what it was on average
  const rows = (k, format, average) => (range === "season" ? { points: lines[k] } : { note: average ? "The average of each season" : "Start of the season → its end", points: seasonRanges(state, k).map((r) => ({ full: `Season ${r.s}${r.now ? ", so far" : ""}`, text: average ? format(r.avg) : `${format(r.from)} → ${format(r.to)}` })) });
  const small = [
    { k: "f", icon: "pulse", title: "Form", sub: "average of the last five ratings", format: (v) => v.toFixed(1), average: true, fine: (v) => v.toFixed(2) },
    { k: "e", icon: "flash", title: "Energy", sub: "what was left each week", format: whole, floor: 0, average: true },
    { k: "v", icon: "pricetag", title: "Market value", format: short, floor: 0, flat: 0.3 },
    { k: "n", icon: "people", title: "Followers", format: count, floor: 0, flat: 0.3 },
  ];
  return (
    <View style={{ gap: 12 }} testID="pc-progress">
      <View style={split ? { flexDirection: "row", justifyContent: "space-between" } : { gap: 12 }}>
        {views}
        <View><ChipRow items={[{ key: "season", label: "This season", testID: "range-season" }, { key: "career", label: "Career", testID: "range-career" }]} active={range} onChange={setRange} /></View>
      </View>
      <Section icon="trending-up" title="Overall" right={`${gain >= 0 ? "+" : "−"}${Math.abs(gain).toFixed(1)} ${range === "season" ? "this season" : "so far"}`} testID="chart-overall">
        <View style={[P.across, { alignItems: "flex-end", marginBottom: 6 }]}>
          <Text style={{ fontSize: 34, lineHeight: 38, fontWeight: "900", color: theme.colors.textPrimary }}>{base}</Text>
          <Text style={[P.dim, { flex: 1, marginBottom: 5 }]}>{today === base ? "The same on the day" : `${today} on the day`} · {g.name.toLowerCase()}</Text>
        </View>
        <TrendChart testID="trend-o" points={lines.o} paint={paint} refs={[{ value: pc.ceiling, label: "Potential" }]} format={whole} whole height={170} />
        <ClubKey points={lines.o} paint={paint} />
        <Numbers testID="numbers-o" {...rows("o", (v) => v.toFixed(1))} format={(v) => v.toFixed(1)} />
      </Section>
      <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12 } : { gap: 12 }}>
        {small.map((c) => (
          <Section key={c.k} icon={c.icon} title={c.title} right={c.sub} style={split ? { width: "48.5%", flexGrow: 1 } : null}>
            <TrendChart testID={`trend-${c.k}`} points={lines[c.k]} paint={paint} format={c.format} floor={c.floor ?? null} flat={c.flat} height={118} empty={c.k === "f" ? "The line starts after your second match." : undefined} />
            <Numbers testID={`numbers-${c.k}`} {...rows(c.k, c.fine || c.format, c.average)} format={c.format} />
          </Section>
        ))}
      </View>
      {from ? (
        <Section icon="options" title="Skills, then and now" right={`since season ${pc.start.s}`} testID="chart-skills">
          <ThenNow color={paint(pc.clubs?.[0])} rows={ATTR_GROUPS.filter((x) => now[x.id] != null && from[x.id] != null).map((x) => ({ label: x.label, from: from[x.id], to: now[x.id] }))} />
        </Section>
      ) : null}
      <Section icon="bar-chart" title="Season by season" testID="chart-seasons">
        <ChipRow items={seasonOf.map(([key, label]) => ({ key, label }))} active={col} onChange={setCol} />
        <View style={{ height: 8 }} />
        <ColumnChart points={columns} paint={paint} split={col !== "rating"} format={colF} />
        <Numbers points={columns.map((x) => ({ ...x, full: `${x.label} · ${x.club}` }))} format={colF} />
      </Section>
    </View>
  );
}

/** His own bests. */
export function Records({ pc }) {
  const r = pc.records || {}, list = RECORDS.filter(([id,,, who]) => r[id] && isFor(who, kindOf(pc))), ch = pc.challenges;
  return (
    <>
      <Section icon="trophy" title="Your records" testID="pc-records">
        {list.length ? list.map(([id, label, f]) => (
          <View key={id} style={[P.across, { paddingVertical: 6 }]}>
            <View style={{ flex: 1, minWidth: 0 }}><Text style={P.h}>{label}</Text><Text style={P.dim} numberOfLines={1}>{["scoring", "good", "shut"].includes(id) ? "" : `${r[id].text} · `}S{r[id].s} W{r[id].w}</Text></View>
            <Text style={{ fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary }}>{f ? f(r[id].v) : r[id].v}</Text>
          </View>
        )) : <Text style={P.p}>Play a match, and this is where your best ones go.</Text>}
      </Section>
      {ch ? <Section icon="flash" title="Challenges"><Text style={P.p}>{ch.won || 0} won, {ch.drawn || 0} level, {ch.lost || 0} lost.</Text></Section> : null}
    </>
  );
}
