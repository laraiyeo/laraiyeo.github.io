/**
 * PickCard — the national coach's last decision: who got the place he didn't,
 * or missed out because of him, both men number by number, and why.
 * (The rules: playercareer/pcNation.js placeFor / whyPicked.)
 */
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { PlayerFace } from "../../components/UI";
import { Section } from "../../components/InsightBits";
import { Btn, pcStyles as P } from "../../components/play/bits";
import { whatItTakes, whyPicked } from "../../playercareer/pcNation";

const Man = ({ x, tag, on }) => (
  <View style={{ alignItems: "center", width: "42%" }}>
    <PlayerFace playerId={x.id} name={x.name} size={52} />
    <Text style={[P.h, { marginTop: 4 }]} numberOfLines={1}>{x.name}</Text>
    <Text style={P.dim} numberOfLines={1}>{[x.role, x.club].filter(Boolean).join(" · ")}</Text>
    <View style={[s.tag, { backgroundColor: theme.alpha(on ? theme.colors.success : theme.colors.error, 0.16) }]}><Text style={{ fontSize: 11, fontWeight: "900", color: on ? theme.colors.success : theme.colors.error }}>{tag}</Text></View>
  </View>
);
const title = (p) => (p.called ? "Why you made it" : p.hurt ? "Out injured" : "Why you missed out");
export default function PickCard({ nation }) {
  const p = nation?.pick, old = (nation?.picks || []).filter((x) => x.key !== p?.key), [open, setOpen] = useState(false);
  if (!p) return null;
  const { me, him } = p, rows = him ? [["Overall", me.overall, him.overall], ["Form", me.form, him.form, 1], ["Caps", me.caps, him.caps], ["Age", me.age, him.age, 0, true]] : [], why = whyPicked(p), tip = whatItTakes(p);
  return (
    <Section icon="git-compare" title={title(p)} right={`${p.comp} · S${p.s} W${p.w}`} testID="country-pick">
      {him ? (
        <>
          <Text style={[P.p, { marginBottom: 8 }]}>{p.called ? `${him.name} was up for the same place and missed out because of you.` : `${him.name} has the place you were up for.`}</Text>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
            <Man x={me} tag={p.called ? "Called up" : p.hurt ? "Injured" : "Left out"} on={p.called} />
            <Man x={him} tag={p.called ? "Left out" : "Called up"} on={!p.called} />
          </View>
          {rows.map(([label, a, b, dp = 0, plain]) => (
            <View key={label} style={[P.across, { paddingVertical: 3 }]}>
              <Text style={[s.num, !plain && a > b && { color: theme.colors.success }]}>{Number(a).toFixed(dp)}</Text>
              <Text style={[P.dim, { flex: 1, textAlign: "center" }]}>{label}</Text>
              <Text style={[s.num, !plain && b > a && { color: theme.colors.error }]}>{Number(b).toFixed(dp)}</Text>
            </View>
          ))}
          <View style={s.why}>
            {why.map((x) => (
              <View key={x.id} style={[P.across, { paddingVertical: 3, alignItems: "flex-start" }]} testID={`pick-${x.id}`}>
                <Ionicons name={x.good ? "add-circle" : "remove-circle"} size={16} color={x.good ? theme.colors.success : theme.colors.error} />
                <Text style={[P.p, { flex: 1 }]}>{x.text}</Text>
              </View>
            ))}
          </View>
        </>
      ) : <Text style={P.p}>{p.called ? "Nobody else of your position came close." : p.hurt ? "You're injured, and the coach needs men who can play now." : `The coach wanted about ${Math.ceil(p.need)} overall and took someone he has known for years.`}</Text>}
      {tip ? <Text style={[P.dim, { marginTop: 6 }]}>{tip}</Text> : null}
      {old.length ? <Btn testID="picks-old" small kind="quiet" icon={open ? "chevron-up" : "time"} label={open ? "Hide earlier decisions" : "Earlier decisions"} style={{ marginTop: 8, alignSelf: "flex-start" }} onPress={() => setOpen(!open)} /> : null}
      {open ? old.map((x) => (
        <View key={x.key} style={[P.across, { paddingVertical: 5 }]}>
          <Ionicons name={x.called ? "checkmark-circle" : "close-circle"} size={16} color={x.called ? theme.colors.success : theme.colors.error} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={P.h} numberOfLines={1}>{x.called ? "Called up" : x.hurt ? "Injured" : "Left out"}{x.him ? (x.called ? ` ahead of ${x.him.name}` : `, ${x.him.name} went`) : ""}</Text>
            <Text style={P.dim} numberOfLines={1}>{x.comp} · S{x.s} W{x.w}{x.him ? ` · ${x.me.overall} to ${x.him.overall} overall, form ${x.me.form.toFixed(1)} to ${x.him.form.toFixed(1)}` : ""}</Text>
          </View>
        </View>
      )) : null}
    </Section>
  );
}

const s = trackStyles({
  num: { width: 56, textAlign: "center", fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  tag: { marginTop: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  why: { marginTop: 6, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
});
