/**
 * CreatePlayerScreen — the start of a player career, in four steps: who he
 * is, where he comes from, how he plays, and what he's like. The club is
 * picked afterwards (LeagueSelect with { playerCareer, setup }).
 */
import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useScreenSize, useHeaderEdge } from "../../utils/useScreenSize";
import { PlayerFace } from "../../components/UI";
import { ChipRow, Meter, Section } from "../../components/InsightBits";
import { Btn, PcHeader, pcStyles as P } from "../../components/play/bits";
import LookPicker from "../../components/face/LookPicker";
import { lookDetail, lookSeed } from "../../components/face/traits";
import CareerSetup from "../../components/CareerSetup";
import { ARCHETYPES, ARCHETYPE, ATTR_GROUPS, ATTR_LABEL, ORIGIN, ORIGINS, PERKS, PITCH_ROLES, ROLE_KIND, TRAITS, TRAIT_IDS } from "../../playercareer/pcData";
import { count, money, overallOf, startAttrs } from "../../playercareer/pcCore";
import { nationFlag, NATIONS } from "../../utils/customSquad";

const STEPS = ["You", "Story", "Position", "Character"];
const AGES = [16, 17, 18, 19, 20, 21];

export default function CreatePlayerScreen({ navigation }) {
  const { split } = useScreenSize(), edge = useHeaderEdge(), insets = React.useContext(SafeAreaInsetsContext) || { bottom: 0 };
  const [step, setStep] = useState(0), [salt] = useState(() => `pc${Date.now().toString(36)}`), [q, setQ] = useState("");
  const [me, setMe] = useState(() => ({ name: "", nationality: "England", age: 17, number: "", foot: "Right", role: "ST", archetype: "hunter", origin: "academy", personality: "pro", look: { ...lookDetail(salt), expression: 5 } }));
  const [setup, setSetup] = useState({ difficulty: "normal", developer: false });
  const set = (patch) => setMe((m) => ({ ...m, ...patch }));
  const o = ORIGIN[me.origin], kind = ROLE_KIND[me.role], ages = AGES.filter((a) => a >= (o.minAge || 16) && a <= (o.maxAge || 21)), age = ages.includes(me.age) ? me.age : ages[me.age < ages[0] ? 0 : ages.length - 1];
  const seed = lookSeed(me.look, salt), archs = ARCHETYPES.filter((a) => a.kinds.includes(kind)), arch = archs.find((a) => a.id === me.archetype) || archs[0];
  const attrs = useMemo(() => startAttrs({ role: me.role, archetype: arch.id, origin: me.origin, seed, age }), [me.role, arch.id, me.origin, seed, age]);
  const ovr = overallOf({ attrs, role: me.role }), name = me.name.trim().replace(/\s+/g, " "), ok = name.length >= 2;

  const next = () => {
    if (step < 3) return setStep(step + 1);
    return navigation.navigate("LeagueSelect", { playerCareer: { ...me, id: seed, name, age, archetype: arch.id, number: Number(me.number) || 0 }, setup: { difficulty: setup.difficulty, developer: false } });
  };
  const back = () => (step ? setStep(step - 1) : navigation.goBack());

  const card = (
    <View style={[P.card, s.card, split && { flexDirection: "column", flexWrap: "nowrap" }]} testID="create-card">
      <PlayerFace name={name || "New player"} playerId={seed} size={split ? 84 : 66} />
      <View style={{ flex: split ? undefined : 1, minWidth: 0, alignItems: split ? "center" : "flex-start" }}>
        <Text style={s.name} numberOfLines={1}>{name || "Your name"}</Text>
        <Text style={P.p}>{nationFlag(me.nationality)} {age} · {me.role} · {me.foot === "Left" ? "left" : "right"} foot</Text>
        <Text style={[P.dim, { color: arch.color, fontWeight: "800" }]}>{arch.name}</Text>
      </View>
      <View style={{ alignItems: "center" }}><Text style={s.ovr} testID="create-ovr">{ovr}</Text><Text style={P.dim}>potential {o.ceiling}</Text></View>
      {split ? <Bars attrs={attrs} kind={kind} /> : null}
    </View>
  );
  const nations = NATIONS.filter((n) => !q || n.toLowerCase().includes(q.toLowerCase())).slice(0, q ? 24 : 14);
  const body = (
    <>
      {step === 0 ? (
        <>
          <Section icon="id-card" title="Name and number">
            <TextInput testID="create-name" value={me.name} onChangeText={(t) => set({ name: t.slice(0, 28) })} placeholder="First and last name" placeholderTextColor={theme.colors.textMuted} style={s.input} autoCapitalize="words" autoCorrect={false} />
            <View style={[P.across, { marginTop: 8 }]}>
              <Text style={[P.p, { flex: 1 }]}>Shirt number (if it's free at the club)</Text>
              <TextInput testID="create-number" value={String(me.number)} onChangeText={(t) => set({ number: t.replace(/\D/g, "").slice(0, 2) })} placeholder="any" placeholderTextColor={theme.colors.textMuted} keyboardType="number-pad" style={[s.input, { width: 70, textAlign: "center" }]} />
            </View>
            <Text style={s.label}>Stronger foot</Text>
            <ChipRow items={[{ key: "Left", label: "Left" }, { key: "Right", label: "Right" }]} active={me.foot} onChange={(foot) => set({ foot })} />
          </Section>
          <Section icon="flag" title="Country" right={`${nationFlag(me.nationality)} ${me.nationality}`}>
            <TextInput testID="create-nation" value={q} onChangeText={setQ} placeholder="Search countries" placeholderTextColor={theme.colors.textMuted} style={s.input} autoCorrect={false} />
            <View style={[P.wrap, { marginTop: 8 }]}>
              {nations.map((n) => <Pick key={n} testID={`nation-${n}`} on={me.nationality === n} label={`${nationFlag(n)} ${n}`} onPress={() => set({ nationality: n })} />)}
            </View>
          </Section>
          <Section icon="happy" title="Looks"><LookPicker look={me.look} onChange={(look) => set({ look })} salt={salt} prefix="create-look" /></Section>
        </>
      ) : null}
      {step === 1 ? (
        <>
          {ORIGINS.map((x) => (
            <Choice key={x.id} testID={`origin-${x.id}`} on={me.origin === x.id} icon={x.icon} title={x.name} text={x.text} onPress={() => set({ origin: x.id })} facts={[`starts about ${x.start}`, `potential ${x.ceiling}`, `${count(x.fans)} followers`, money(x.cash), `manager ${x.manager}`]} />
          ))}
          <Text style={P.dim}>Potential isn't a wall: past it every step costs double, and great seasons push it up.</Text>
          <Section icon="calendar" title="Age"><ChipRow items={ages.map((a) => ({ key: a, label: String(a) }))} active={age} onChange={(a) => set({ age: a })} /></Section>
        </>
      ) : null}
      {step === 2 ? (
        <>
          <View style={s.pitch} testID="create-pitch">
            <View style={s.circle} /><View style={s.half} /><View style={[s.box, { top: 0, borderTopWidth: 0 }]} /><View style={[s.box, { bottom: 0, borderBottomWidth: 0 }]} />
            {PITCH_ROLES.map((r) => (
              <TouchableOpacity key={r.id} testID={`role-${r.id}`} accessibilityLabel={r.label} hitSlop={4} onPress={() => set({ role: r.id, archetype: ARCHETYPE[me.archetype]?.kinds.includes(ROLE_KIND[r.id]) ? me.archetype : ARCHETYPES.find((a) => a.kinds.includes(ROLE_KIND[r.id])).id })} style={[s.spot, { left: `${r.x}%`, top: `${100 - r.y}%` }, me.role === r.id && s.spotOn]}>
                <Text style={[s.spotText, me.role === r.id && { color: "#111111" }]} asWritten>{r.id}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[P.h, { textAlign: "center" }]}>{PITCH_ROLES.find((r) => r.id === me.role)?.label}</Text>
          {archs.map((a) => (
            <Choice key={a.id} testID={`arche-${a.id}`} on={arch.id === a.id} icon={a.icon} color={a.color} title={a.name} text={a.blurb} onPress={() => set({ archetype: a.id })} facts={[a.strong.length ? `strong: ${a.strong.map((k) => ATTR_LABEL[k].toLowerCase()).join(", ")}` : null, a.weak.length ? `weaker: ${a.weak.map((k) => ATTR_LABEL[k].toLowerCase()).join(", ")}` : null, `perk: ${PERKS[a.signature].name}`].filter(Boolean)} />
          ))}
          {split ? null : <View style={P.card}><Bars attrs={attrs} kind={kind} /></View>}
        </>
      ) : null}
      {step === 3 ? (
        <>
          {TRAIT_IDS.map((id) => <Choice key={id} testID={`person-${id}`} on={me.personality === id} icon={TRAITS[id].icon} color={TRAITS[id].color} title={TRAITS[id].name} text={TRAITS[id].text} onPress={() => set({ personality: id })} />)}
          <Text style={P.dim}>It's only where you start: what you do and say changes who you are.</Text>
          <View style={{ marginHorizontal: -16 }}><CareerSetup value={setup} onChange={setSetup} player startOpen /></View>
        </>
      ) : null}
    </>
  );
  return (
    <View style={P.screen} testID="create-player">
      <PcHeader title="New player career" sub={`Step ${step + 1} of 4 · ${STEPS[step]}`} navigation={{ ...navigation, goBack: back }} back />
      <View style={s.steps}>{STEPS.map((x, i) => <View key={x} style={[s.step, i <= step && { backgroundColor: theme.colors.accent }]} />)}</View>
      {split ? (
        <View style={{ flex: 1, flexDirection: "row" }}>
          <ScrollView style={{ width: 230, flexGrow: 0 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 12 }}>{card}</ScrollView>
          <ScrollView key={step} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={P.body}>{body}</ScrollView>
        </View>
      ) : (
        <>
          <View style={{ paddingHorizontal: 14, paddingTop: 10 }}>{card}</View>
          <ScrollView key={step} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={P.body}>{body}</ScrollView>
        </>
      )}
      <View style={[s.foot, { paddingBottom: Math.max(insets.bottom, 10) }, edge]}>
        {step ? <Btn testID="create-back" kind="quiet" label="Back" onPress={back} style={{ flex: 1 }} /> : null}
        <Btn testID="create-next" label={!ok ? "Give him a name first" : step < 3 ? "Next" : "Choose a club"} icon={step < 3 ? "arrow-forward" : "shield"} disabled={!ok} onPress={next} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const Pick = ({ on, label, onPress, testID }) => (
  <TouchableOpacity testID={testID} onPress={onPress} style={[s.pick, on && s.pickOn]} accessibilityState={{ selected: on }}><Text style={[s.pickText, on && { color: theme.colors.accent }]} numberOfLines={1}>{label}</Text></TouchableOpacity>
);
function Choice({ on, icon, color, title, text, facts = [], onPress, testID }) {
  const c = color || theme.colors.accent;
  return (
    <TouchableOpacity testID={testID} onPress={onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityState={{ selected: on }} style={[P.card, s.choice, on && { borderColor: c, borderWidth: 1.5, backgroundColor: theme.alpha(c, 0.1) }]}>
      <View style={[s.choiceIcon, { backgroundColor: theme.alpha(c, 0.18) }]}><Ionicons name={icon} size={20} color={c} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.choiceTitle}>{title}</Text>
        <Text style={P.p}>{text}</Text>
        {facts.length ? <Text style={[P.dim, { marginTop: 3 }]}>{facts.join(" · ")}</Text> : null}
      </View>
      <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={20} color={on ? c : theme.colors.textMuted} />
    </TouchableOpacity>
  );
}
/** The six (or so) numbers people argue about. */
function Bars({ attrs, kind }) {
  return (
    <View style={{ alignSelf: "stretch", gap: 4 }}>
      {ATTR_GROUPS.filter((g) => (g.id === "keeping") === (kind === "GK") || (kind === "GK" && ["pace", "passing", "physical"].includes(g.id))).map((g) => {
        const v = Math.round(g.attrs.reduce((a, k) => a + attrs[k], 0) / g.attrs.length);
        return <View key={g.id} style={P.across}><Text style={[P.dim, { width: 74 }]}>{g.label}</Text><Meter value={v / 100} color={g.color} height={6} /><Text style={[P.strong, { fontSize: 11, width: 22, textAlign: "right" }]}>{v}</Text></View>;
      })}
    </View>
  );
}

const s = trackStyles({
  steps: { flexDirection: "row", gap: 4, paddingHorizontal: 14, paddingTop: 8 },
  step: { flex: 1, height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary },
  card: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "center" },
  name: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  ovr: { fontSize: 30, lineHeight: 34, fontWeight: "900", color: theme.colors.gold },
  label: { fontSize: 11.5, fontWeight: "800", color: theme.colors.textSecondary, marginTop: 10, marginBottom: 6 },
  input: { height: 42, borderRadius: 10, paddingHorizontal: 12, backgroundColor: theme.colors.surfaceSecondary, color: theme.colors.textPrimary, fontSize: 14, fontWeight: "700" },
  pick: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceSecondary },
  pickOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  pickText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  choice: { flexDirection: "row", alignItems: "center", gap: 12 },
  choiceIcon: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  choiceTitle: { fontSize: 14.5, fontWeight: "900", color: theme.colors.textPrimary, marginBottom: 1 },
  pitch: { alignSelf: "center", width: "100%", maxWidth: 330, aspectRatio: 0.86, borderRadius: 14, overflow: "hidden", backgroundColor: "#1F6B3A", borderWidth: 2, borderColor: "rgba(255,255,255,0.35)" },
  half: { position: "absolute", left: 0, right: 0, top: "50%", height: 1.5, backgroundColor: "rgba(255,255,255,0.35)" },
  circle: { position: "absolute", left: "50%", top: "50%", width: 74, height: 74, marginLeft: -37, marginTop: -37, borderRadius: 37, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" },
  box: { position: "absolute", left: "24%", right: "24%", height: "15%", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" },
  spot: { position: "absolute", width: 44, height: 34, marginLeft: -22, marginTop: -17, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(8,20,12,0.72)", borderWidth: 1, borderColor: "rgba(255,255,255,0.4)" },
  spotOn: { backgroundColor: "#FFC94A", borderColor: "#FFFFFF" },
  spotText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  foot: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingTop: 10, backgroundColor: theme.colors.secondary, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
});
