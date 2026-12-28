/**
 * PerksView — his perks: the one he was born with, the ones picked level by
 * level, and the ones he learns by doing things on the pitch and wears in the
 * places his level has opened (playercareer/pcPerks.js).
 */
import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { Meter, Section } from "../../components/InsightBits";
import { Btn, pcStyles as P, Row } from "../../components/play/bits";
import { perkProof } from "../../engine/arcadeSkills";
import { ARCHETYPE, ATTR_LABEL, LEARNED, PERK_AREAS, PERKS, SLOT_LEVELS } from "../../playercareer/pcData";
import { activePerks, perkTiers, slotsOpen } from "../../playercareer/pcCore";
import { deedOf, learnable } from "../../playercareer/pcPerks";
import { PC } from "../../playercareer/pcReducer";
import { withBoots } from "./SkillsView";

const low = (keys) => keys.map((k) => ATTR_LABEL[k].toLowerCase()).join(", ");

export default function PerksView({ pc, act, split }) {
  const a = ARCHETYPE[pc.archetype], tiers = perkTiers(pc), choose = tiers.filter((t) => t.open && !t.picked), rest = tiers.filter((t) => !choose.includes(t));
  const wide = split ? { width: "48.5%", flexGrow: 1 } : null, grid = split ? { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-start" } : { gap: 12 };
  // What each one is worth to him, in the figures his skills are shown in
  const proof = useMemo(() => {
    const h = withBoots(pc), on = activePerks(pc);
    return Object.fromEntries([...new Set([...pc.perks, ...tiers.flatMap((t) => t.options), ...learnable(pc)])].map((id) => [id, perkProof(id, h, on)]));
  }, [pc.attrs, pc.boots, pc.perks, pc.slots]); // eslint-disable-line react-hooks/exhaustive-deps
  const Proof = ({ id }) => (proof[id] || []).map((l) => <Text key={l.label} style={s.proof}>{l.label}: {l.from} → {l.to}</Text>);
  const tier = (t) => (
    <Section key={t.i} style={wide} title={`Level ${t.level}`} icon={t.picked ? "checkmark-circle" : t.open ? "lock-open" : "lock-closed"} iconColor={t.picked ? theme.colors.success : t.open ? theme.colors.accent : theme.colors.textTertiary} right={t.picked ? "Chosen" : t.open ? "Pick one" : `${t.level - pc.level} to go`}>
      {t.options.map((id) => {
        const on = t.picked === id, lost = !!t.picked && !on, have = !on && pc.perks.includes(id);
        return (
          <Row key={id} icon={PERKS[id].icon} color={on ? theme.colors.success : theme.colors.accent} title={PERKS[id].name} text={PERKS[id].text} lines={3} disabled={lost || !t.open}
            right={on ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} /> : t.open && !t.picked && !have ? <Btn testID={`perk-${id}`} small label="Choose" onPress={() => act(PC.PERK, { tier: t.i, id })} /> : have ? "Yours" : null}>
            {lost ? null : <Proof id={id} />}
          </Row>
        );
      })}
    </Section>
  );
  return (
    <>
      {choose.length ? <View style={grid}>{choose.map(tier)}</View> : null}
      <Learned pc={pc} act={act} Proof={Proof} grid={grid} wide={wide} />
      <View style={[P.card, { borderColor: theme.alpha(a.color, 0.6) }]}>
        <Row icon={a.icon} color={a.color} title={a.name} text={a.blurb} />
        {a.strong.length ? <Text style={P.p}>Goes furthest in {low(a.strong)}. Limited in {low(a.weak)}.</Text> : null}
        <Row icon={PERKS[a.signature]?.icon} color={theme.colors.gold} title={`${PERKS[a.signature]?.name} (signature)`} text={PERKS[a.signature]?.text}><Proof id={a.signature} /></Row>
      </View>
      <View style={grid}>{rest.map(tier)}</View>
    </>
  );
}

/** The places, and everything he can learn with how far along he is. */
function Learned({ pc, act, Proof, grid, wide }) {
  const open = slotsOpen(pc), slots = SLOT_LEVELS.map((_, i) => pc.slots?.[i] || null), empty = slots.findIndex((id, i) => !id && i < open);
  const [picked, setPicked] = useState(null);
  const at = picked != null && picked < open ? picked : empty >= 0 ? empty : 0, ids = learnable(pc);
  return (
    <>
      <View style={P.card} testID="perk-places">
        <View style={P.across}><Text style={[P.h, { flex: 1 }]}>Perks you've learned</Text><Text style={P.dim}>{slots.filter(Boolean).length} of {open} places in use</Text></View>
        <Text style={[P.p, { marginTop: 3 }]}>Do things on the pitch and he learns from them. Wear the ones that suit the next match: swap them whenever you like between games.</Text>
        <View style={s.slots}>
          {slots.map((id, i) => {
            const shut = i >= open, on = !shut && i === at;
            return (
              <TouchableOpacity key={i} testID={`place-${i}`} disabled={shut} activeOpacity={0.8} onPress={() => setPicked(i)} accessibilityLabel={shut ? `Opens at level ${SLOT_LEVELS[i]}` : id ? LEARNED[id].name : "Empty place"} accessibilityState={{ selected: on, disabled: shut }}
                style={[s.slot, id && { borderStyle: "solid", backgroundColor: theme.alpha(theme.colors.gold, 0.14), borderColor: theme.alpha(theme.colors.gold, 0.6) }, on && { borderColor: theme.colors.accent, borderWidth: 2 }, shut && { opacity: 0.5 }]}>
                <Ionicons name={shut ? "lock-closed" : id ? LEARNED[id].icon : "add"} size={18} color={id ? theme.colors.gold : theme.colors.textTertiary} />
                <Text style={[s.slotText, id && { color: theme.colors.textPrimary }]} numberOfLines={2}>{shut ? `Level ${SLOT_LEVELS[i]}` : id ? LEARNED[id].name : "Empty"}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {slots[at] ? (
          <Row title={LEARNED[slots[at]].name} text={LEARNED[slots[at]].text} lines={3} right={<Btn testID="place-clear" small kind="quiet" label="Take off" onPress={() => act(PC.WEAR, { i: at, id: null })} />} />
        ) : !open ? <Text style={[P.dim, { marginTop: 8 }]}>The first place opens at level {SLOT_LEVELS[0]}.</Text> : null}
      </View>
      <View style={grid}>
        {PERK_AREAS.map(([area, title]) => {
          const list = ids.filter((id) => LEARNED[id].area === area);
          if (!list.length) return null;
          return (
            <Section key={area} title={title} style={wide} right={`${list.filter((id) => pc.learned?.includes(id)).length} of ${list.length}`}>
              {list.map((id) => {
                const L = LEARNED[id], d = deedOf(pc, id), on = slots.includes(id);
                return (
                  <Row key={id} testID={`learned-${id}`} icon={L.icon} color={on ? theme.colors.gold : d.learned ? theme.colors.success : theme.colors.textTertiary} title={L.name} text={L.text} lines={3}
                    right={on ? "Worn" : d.learned && open ? <Btn testID={`wear-${id}`} small label={slots[at] ? "Swap in" : "Wear"} onPress={() => { act(PC.WEAR, { i: at, id }); setPicked(null); }} /> : null}>
                    <Proof id={id} />
                    {d.learned ? null : (
                      <View style={s.deed}>
                        <View style={{ flex: 1, height: 5, flexDirection: "row" }}><Meter value={d.share} color={theme.colors.accent} height={5} /></View>
                        <Text style={P.dim}>{d.text}</Text>
                      </View>
                    )}
                  </Row>
                );
              })}
            </Section>
          );
        })}
      </View>
    </>
  );
}

const s = trackStyles({
  proof: { fontSize: 11, lineHeight: 15, fontWeight: "800", color: theme.colors.success, marginTop: 1 },
  slots: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  slot: { flexGrow: 1, flexBasis: "30%", minHeight: 62, alignItems: "center", justifyContent: "center", gap: 4, padding: 6, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.textTertiary, backgroundColor: theme.colors.surfaceSecondary },
  slotText: { fontSize: 11, fontWeight: "800", textAlign: "center", color: theme.colors.textTertiary },
  deed: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
});
