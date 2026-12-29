/**
 * SkillsView — his attributes and the points to raise them. A tap on one
 * opens what it really does out there: the figure now, and after one more
 * point (engine/arcadeSkills.js, the same sums the match is played with).
 */
import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { Meter, Section } from "../../components/InsightBits";
import { Btn, pcStyles as P } from "../../components/play/bits";
import { skillReadout } from "../../engine/arcadeSkills";
import { ARCHETYPE, ATTR_GROUPS, ATTR_LABEL, BOOTS } from "../../playercareer/pcData";
import { activePerks, attrCap, attrCost, isKeeper, keyAttrs, spentNow, xpNeed } from "../../playercareer/pcCore";
import { PC } from "../../playercareer/pcReducer";

/** His attributes as he takes them onto the pitch: with his boots on. */
export const withBoots = (pc) => {
  const b = BOOTS.find((x) => x.id === pc.boots)?.bonus || {};
  return Object.fromEntries(Object.entries(pc.attrs).map(([k, v]) => [k, Math.min(99, v + (b[k] || 0))]));
};

export default function SkillsView({ pc, act, split }) {
  const [open, setOpen] = useState(null);
  const keys = keyAttrs(pc), top = new Set(keys.slice(0, 4)), boots = BOOTS.find((b) => b.id === pc.boots)?.bonus || {};
  const spent = spentNow(pc), into = spent.reduce((o, x) => ({ ...o, [x.k]: (o[x.k] || 0) + 1 }), {}), back = spent.reduce((t, x) => t + x.cost, 0);
  const groups = ATTR_GROUPS.filter((g) => isKeeper(pc) || g.id !== "keeping");
  return (
    <>
      <View style={P.card}>
        <View style={P.across}>
          <View style={{ flex: 1 }}>
            <Text style={P.h}>Level {pc.level}</Text>
            <View style={{ flexDirection: "row", height: 7, marginVertical: 6 }}><Meter value={pc.xp / xpNeed(pc.level)} height={7} color={theme.colors.gold} /></View>
            <Text style={P.dim}>{pc.xp} / {xpNeed(pc.level)} XP. Matches, training, goals, titles and awards all count.</Text>
          </View>
          <View style={s.points}><Text style={s.pointsN} testID="pc-points">{pc.points}</Text><Text style={P.dim}>points</Text></View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <Btn testID="auto-spend" small label="Spend for me" icon="flash" kind="quiet" disabled={!pc.points} onPress={() => act(PC.AUTO_SPEND, {})} style={{ flex: 1 }} />
          <Btn testID="auto-keep" small label={pc.autoSpend ? "Always: on" : "Always: off"} icon="repeat" kind={pc.autoSpend ? "main" : "quiet"} onPress={() => act(PC.AUTO_SPEND, { keep: !pc.autoSpend })} style={{ flex: 1 }} />
        </View>
        {spent.length ? (
          <View style={[P.across, { marginTop: 10 }]}>
            <Text style={[P.dim, { flex: 1 }]}>{back} point{back === 1 ? "" : "s"} spent this week. You can take {back === 1 ? "it" : "them"} back until the week ends.</Text>
            <Btn testID="undo-spend" small label="Undo all" icon="arrow-undo" kind="quiet" onPress={() => act(PC.UNSPEND, {})} />
          </View>
        ) : null}
      </View>
      <Text style={P.dim}>Tap a skill to see what it does on the pitch. ★ counts most for a {pc.role}. The faint bar is as far as a {ARCHETYPE[pc.archetype]?.name.replace(/^The /, "")} can take it.</Text>
      <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-start" } : { gap: 12 }}>
        {groups.map((g) => (
          <Section key={g.id} title={g.label} icon="ellipse" iconColor={g.color} right={String(Math.round(g.attrs.reduce((a, k) => a + pc.attrs[k], 0) / g.attrs.length))} style={split ? { width: "48.5%", flexGrow: 1 } : null}>
            {g.attrs.map((k) => {
              const v = pc.attrs[k], cap = attrCap(pc, k), cost = attrCost(pc, k), full = v >= cap, can = !full && pc.points >= cost, on = open === k;
              return (
                <View key={k} style={on && s.opened}>
                  <View style={s.attr}>
                    <TouchableOpacity testID={`skill-${k}`} style={s.tap} activeOpacity={0.7} onPress={() => setOpen(on ? null : k)} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${ATTR_LABEL[k]}, ${v}. What it does`}>
                      <Ionicons name={on ? "chevron-down" : "chevron-forward"} size={12} color={theme.colors.textTertiary} />
                      <Text style={[s.attrName, (top.has(k) || on) && { color: theme.colors.textPrimary, fontWeight: "900" }]} numberOfLines={1}>{ATTR_LABEL[k]}{top.has(k) ? " ★" : ""}</Text>
                      <View style={{ flex: 1, height: 6, flexDirection: "row" }}><Meter value={v / 99} ghost={cap / 99} color={g.color} height={6} /></View>
                      <Text style={s.attrV}>{v}{boots[k] ? <Text style={{ color: theme.colors.success, fontSize: 10 }}>+{boots[k]}</Text> : null}</Text>
                    </TouchableOpacity>
                    {into[k] ? (
                      <TouchableOpacity testID={`down-${k}`} style={s.down} onPress={() => act(PC.UNSPEND, { k })} accessibilityRole="button" accessibilityLabel={`Take one step of ${ATTR_LABEL[k]} back`}>
                        <Ionicons name="arrow-undo" size={12} color={theme.colors.textSecondary} />
                        <Text style={s.downText}>{into[k]}</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity testID={`up-${k}`} disabled={!can} style={[s.up, can && { backgroundColor: theme.colors.accent }]} onPress={() => act(PC.SPEND, { k })} accessibilityLabel={`Raise ${ATTR_LABEL[k]} for ${cost} points`}>
                      <Text style={[s.upText, can && { color: "#FFFFFF" }]}>{full ? "Max" : `+1 · ${cost}`}</Text>
                    </TouchableOpacity>
                  </View>
                  {on ? <Readout pc={pc} k={k} full={full} color={g.color} /> : null}
                </View>
              );
            })}
          </Section>
        ))}
      </View>
    </>
  );
}

/** What it improves, what that comes to for him today, and what the next point would make of it. */
function Readout({ pc, k, full, color }) {
  const r = useMemo(() => skillReadout(k, withBoots(pc), activePerks(pc), { next: !full }), [pc.attrs, pc.boots, pc.perks, pc.slots, k, full]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={[s.read, { borderLeftColor: color }]} testID={`read-${k}`}>
      <Text style={P.p}>{r.text}</Text>
      {full ? null : <View style={s.line}><Text style={[P.dim, { flex: 1 }]} /><Text style={[P.dim, s.now]}>now</Text><Text style={[P.dim, s.next]}>+1 point</Text></View>}
      {r.lines.map((l) => (
        <View key={l.label} style={s.line}>
          <Text style={s.lineLabel}>{l.label}</Text>
          <Text style={[s.lineV, s.now]}>{l.now}</Text>
          {full ? null : <Text style={[s.lineV, s.next, l.gain > 0 && { color: theme.colors.success }]}>{l.gain > 0 ? l.next : "same"}</Text>}
        </View>
      ))}
    </View>
  );
}

const s = trackStyles({
  points: { alignItems: "center", minWidth: 64, paddingVertical: 8, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  pointsN: { fontSize: 24, fontWeight: "900", color: theme.colors.gold },
  attr: { flexDirection: "row", alignItems: "center", gap: 8 },
  tap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 9 },
  opened: { marginBottom: 6 },
  attrName: { width: 98, fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  attrV: { minWidth: 34, textAlign: "right", fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  up: { width: 58, alignItems: "center", paddingVertical: 7, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary },
  down: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceSecondary },
  downText: { fontSize: 11, fontWeight: "900", color: theme.colors.textSecondary },
  upText: { fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary },
  read: { marginLeft: 5, paddingLeft: 12, paddingVertical: 4, borderLeftWidth: 2, gap: 5 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 3, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  lineLabel: { flex: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  lineV: { fontSize: 12.5, fontWeight: "900", color: theme.colors.textPrimary },
  now: { width: 78, textAlign: "right" },
  next: { width: 78, textAlign: "right" },
});
