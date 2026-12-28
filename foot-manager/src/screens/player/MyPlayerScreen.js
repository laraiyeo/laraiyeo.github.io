/**
 * MyPlayerScreen — the player himself: skills and points, archetype and
 * perks, the training ground, the dressing room, and his looks, number and
 * position.
 * params: { tab }
 */
import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { PlayerFace } from "../../components/UI";
import { Meter, PillTabs, Section } from "../../components/InsightBits";
import SquadScreen from "../SquadScreen";
import { Badges, EnergyPill } from "../../components/play/PcCards";
import { Btn, PcHeader, pcStyles as P, Row } from "../../components/play/bits";
import LookPicker from "../../components/face/LookPicker";
import { lookDetail, lookSeed, setFaceAlias } from "../../components/face/traits";
import { ARCHETYPE, ATTR_GROUPS, ATTR_LABEL, BOOTS, DRILLS, PERKS, PITCH_ROLES, ROLE_KIND } from "../../playercareer/pcData";
import { attrCap, attrCost, isKeeper, keyAttrs, kindOf, myClub, myPlayer, overallOf, perksWaiting, perkTiers, xpNeed } from "../../playercareer/pcCore";
import { DRILLS_A_WEEK, drillBlock, drillEnergy, GRADES, weekOf } from "../../playercareer/pcLife";
import { PC } from "../../playercareer/pcReducer";

export default function MyPlayerScreen({ navigation, route }) {
  const { state, dispatch } = useGame(), pc = state.pc, { split } = useScreenSize();
  const [tab, setTab] = useState(route?.params?.tab || "skills");
  useEffect(() => {
    if (route?.params?.tab) setTab(route.params.tab);
  }, [route?.params]);
  if (!pc || pc.retired) return <View style={P.screen} />;
  const waiting = perksWaiting(pc);
  const act = (type, payload) => dispatch({ type, payload });
  return (
    <View style={P.screen} testID="pc-player">
      <PcHeader title={pc.name} sub={`${overallOf(pc)} overall · ${ARCHETYPE[pc.archetype]?.name} · level ${pc.level}`} navigation={navigation} right={<EnergyPill state={state} />} />
      <PillTabs active={tab} onChange={setTab} tabs={[{ key: "skills", label: "Skills", badge: pc.points || null }, { key: "perks", label: "Perks", badge: waiting || null }, { key: "badges", label: "Badges" }, { key: "training", label: "Train" }, { key: "team", label: "Team" }, { key: "me", label: "Me" }]} />
      {tab === "team" ? (
        <SquadScreen navigation={navigation} career={{ me: pc.heroId, onMe: () => setTab("skills") }} />
      ) : (
      <ScrollView key={tab} showsVerticalScrollIndicator={false} contentContainerStyle={P.body}>
        {tab === "skills" ? <Skills pc={pc} act={act} split={split} /> : null}
        {tab === "perks" ? <Perks pc={pc} act={act} /> : null}
        {tab === "badges" ? <Badges state={state} split={split} /> : null}
        {tab === "training" ? <Training state={state} act={act} navigation={navigation} split={split} /> : null}
        {tab === "me" ? <Me state={state} act={act} /> : null}
      </ScrollView>
      )}
    </View>
  );
}

function Skills({ pc, act, split }) {
  const keys = keyAttrs(pc), top = new Set(keys.slice(0, 4)), boots = BOOTS.find((b) => b.id === pc.boots)?.bonus || {};
  const groups = ATTR_GROUPS.filter((g) => isKeeper(pc) || g.id !== "keeping");
  return (
    <>
      <View style={P.card}>
        <View style={P.across}>
          <View style={{ flex: 1 }}>
            <Text style={P.h}>Level {pc.level}</Text>
            <View style={{ flexDirection: "row", height: 7, marginVertical: 6 }}><Meter value={pc.xp / xpNeed(pc.level)} height={7} color={theme.colors.gold} /></View>
            <Text style={P.dim}>{pc.xp} / {xpNeed(pc.level)} XP. Matches, training and goals all count.</Text>
          </View>
          <View style={s.points}><Text style={s.pointsN} testID="pc-points">{pc.points}</Text><Text style={P.dim}>points</Text></View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <Btn testID="auto-spend" small label="Spend for me" icon="flash" kind="quiet" disabled={!pc.points} onPress={() => act(PC.AUTO_SPEND, {})} style={{ flex: 1 }} />
          <Btn testID="auto-keep" small label={pc.autoSpend ? "Always: on" : "Always: off"} icon="repeat" kind={pc.autoSpend ? "main" : "quiet"} onPress={() => act(PC.AUTO_SPEND, { keep: !pc.autoSpend })} style={{ flex: 1 }} />
        </View>
      </View>
      <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12 } : { gap: 12 }}>
        {groups.map((g) => (
          <Section key={g.id} title={g.label} icon="ellipse" iconColor={g.color} right={String(Math.round(g.attrs.reduce((a, k) => a + pc.attrs[k], 0) / g.attrs.length))} style={split ? { width: "48.5%", flexGrow: 1 } : null}>
            {g.attrs.map((k) => {
              const v = pc.attrs[k], cap = attrCap(pc, k), cost = attrCost(pc, k), full = v >= cap, can = !full && pc.points >= cost;
              return (
                <View key={k} style={s.attr}>
                  <Text style={[s.attrName, top.has(k) && { color: theme.colors.textPrimary, fontWeight: "900" }]} numberOfLines={1}>{ATTR_LABEL[k]}{top.has(k) ? " ★" : ""}</Text>
                  <View style={{ flex: 1, height: 6, flexDirection: "row" }}><Meter value={v / 99} ghost={cap / 99} color={g.color} height={6} /></View>
                  <Text style={s.attrV}>{v}{boots[k] ? <Text style={{ color: theme.colors.success, fontSize: 10 }}>+{boots[k]}</Text> : null}</Text>
                  <TouchableOpacity testID={`up-${k}`} disabled={!can} style={[s.up, can && { backgroundColor: theme.colors.accent }]} onPress={() => act(PC.SPEND, { k })} accessibilityLabel={`Raise ${ATTR_LABEL[k]} for ${cost} points`}>
                    <Text style={[s.upText, can && { color: "#FFFFFF" }]}>{full ? "Max" : `+1 · ${cost}`}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </Section>
        ))}
      </View>
      <Text style={P.dim}>★ counts most for a {pc.role}. The faint bar is as far as a {ARCHETYPE[pc.archetype]?.name.replace(/^The /, "")} can take it.</Text>
    </>
  );
}

function Perks({ pc, act }) {
  const a = ARCHETYPE[pc.archetype], tiers = perkTiers(pc);
  return (
    <>
      <View style={[P.card, { borderColor: theme.alpha(a.color, 0.6) }]}>
        <Row icon={a.icon} color={a.color} title={a.name} text={a.blurb} />
        {a.strong.length ? <Text style={P.p}>Goes furthest in {a.strong.map((k) => ATTR_LABEL[k].toLowerCase()).join(", ")}. Limited in {a.weak.map((k) => ATTR_LABEL[k].toLowerCase()).join(", ")}.</Text> : null}
        <Row icon={PERKS[a.signature]?.icon} color={theme.colors.gold} title={`${PERKS[a.signature]?.name} (signature)`} text={PERKS[a.signature]?.text} />
      </View>
      {tiers.map((t) => (
        <Section key={t.i} title={`Level ${t.level}`} icon={t.picked ? "checkmark-circle" : t.open ? "lock-open" : "lock-closed"} iconColor={t.picked ? theme.colors.success : t.open ? theme.colors.accent : theme.colors.textTertiary} right={t.picked ? "Chosen" : t.open ? "Pick one" : `${t.level - pc.level} to go`}>
          {t.options.map((id) => {
            const on = t.picked === id, lost = !!t.picked && !on, have = !on && pc.perks.includes(id);
            return (
              <Row key={id} icon={PERKS[id].icon} color={on ? theme.colors.success : theme.colors.accent} title={PERKS[id].name} text={PERKS[id].text} disabled={lost || !t.open}
                right={on ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} /> : t.open && !t.picked && !have ? <Btn testID={`perk-${id}`} small label="Choose" onPress={() => act(PC.PERK, { tier: t.i, id })} /> : have ? "Yours" : null} />
            );
          })}
        </Section>
      ))}
    </>
  );
}

function Training({ state, act, navigation, split }) {
  const pc = state.pc, block = drillBlock(state), week = weekOf(state), kind = kindOf(pc);
  const list = DRILLS.filter((d) => d.who.includes(kind));
  return (
    <>
      <View style={P.card}>
        <Text style={P.h}>{Math.max(0, DRILLS_A_WEEK - week.drills)} of {DRILLS_A_WEEK} sessions left this week</Text>
        <Text style={[P.p, { marginTop: 3 }]}>Play a drill yourself: the better it goes, the more you learn. Or leave it to the coaches. Energy: {myPlayer(state)?.fitness ?? 100}.</Text>
        {block ? <Text style={[P.p, { color: theme.colors.warning, marginTop: 4 }]}>{block}. You can still practise for fun.</Text> : null}
      </View>
      <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12 } : { gap: 12 }}>
        {list.map((d) => {
          const best = pc.drillBest?.[d.id];
          return (
            <View key={d.id} style={[P.card, split && { width: "48.5%", flexGrow: 1 }]}>
              <Row icon={d.icon} title={d.name} text={`${d.attrs.map((k) => ATTR_LABEL[k]).join(" · ")} · −${drillEnergy(d)} energy`} right={best != null ? `Best ${GRADES.find(([, n]) => best >= n)?.[0]}` : null} />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Btn testID={`drill-${d.id}`} small label="Play" icon="game-controller" style={{ flex: 1 }} disabled={!!block} onPress={() => navigation.navigate("Drill", { id: d.id })} />
                <Btn testID={`drill-auto-${d.id}`} small label="Coaches" icon="play-forward" kind="quiet" style={{ flex: 1 }} disabled={!!block} onPress={() => act(PC.DRILL, { id: d.id, auto: true })} />
                <Btn testID={`practise-${d.id}`} small label="Practise" icon="infinite" kind="quiet" style={{ flex: 1 }} onPress={() => navigation.navigate("Drill", { id: d.id, practice: true })} />
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}

function Me({ state, act }) {
  const pc = state.pc, me = myPlayer(state), [look, setLook] = useState(() => pc.look || lookDetail(pc.heroId));
  const used = new Set((myClub(state)?.players || []).filter((p) => p.id !== pc.heroId).map((p) => Number(p.jerseyNumber)));
  const seed = lookSeed(look, String(pc.heroId).replace(/_L[0-9a-z]{9}$/, "")), changed = JSON.stringify(look) !== JSON.stringify(pc.look || lookDetail(pc.heroId));
  const [numbers, setNumbers] = useState(false);
  return (
    <>
      <View style={P.card}>
        <View style={P.across}>
          <PlayerFace playerId={seed} name={pc.name} size={72} />
          <View style={{ flex: 1 }}>
            <Text style={P.h}>{pc.name}</Text>
            <Text style={P.dim}>{me?.age} · {pc.nationality} · {pc.foot} footed</Text>
          </View>
          {changed ? <Btn testID="look-save" small label="Keep it" icon="checkmark" onPress={() => { setFaceAlias(pc.heroId, seed); act(PC.LOOK, { look }); }} /> : null}
        </View>
        <View style={{ marginTop: 10 }}><LookPicker look={look} onChange={setLook} salt={String(pc.heroId).replace(/_L[0-9a-z]{9}$/, "")} prefix="pclook" /></View>
      </View>
      <Section title={`Number ${pc.number}`} icon="shirt" right={numbers ? "Close" : "Change"} onRight={() => setNumbers(!numbers)}>
        {numbers ? (
          <View style={P.wrap}>
            {Array.from({ length: 99 }, (_, i) => i + 1).filter((n) => !used.has(n)).slice(0, 60).map((n) => (
              <TouchableOpacity key={n} testID={`number-${n}`} style={[s.num, n === pc.number && { backgroundColor: theme.colors.accent }]} onPress={() => { act(PC.NUMBER, { n }); setNumbers(false); }}>
                <Text style={[s.numText, n === pc.number && { color: "#FFFFFF" }]}>{n}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : <Text style={P.dim}>Numbers team-mates wear aren't on offer.</Text>}
      </Section>
      {pc.role !== "GK" ? (
        <Section title="Position" icon="locate" right={`${pc.points} points`}>
          <Text style={[P.p, { marginBottom: 8 }]}>Learning a neighbouring position costs 2 points, a very different one 4. Ones you've learned are free. The manager's goals change with it.</Text>
          <View style={P.wrap}>
            {PITCH_ROLES.filter((r) => r.id !== "GK").map((r) => {
              const on = r.id === pc.role, known = pc.secondary.includes(r.id), cost = on || known ? 0 : ROLE_KIND[r.id] === ROLE_KIND[pc.role] ? 2 : 4;
              return (
                <TouchableOpacity key={r.id} testID={`role-${r.id}`} disabled={on || pc.points < cost} style={[s.role, on && { backgroundColor: theme.colors.accent }, !on && pc.points < cost && { opacity: 0.45 }]} onPress={() => act(PC.POSITION, { role: r.id })}>
                  <Text style={[s.numText, on && { color: "#FFFFFF" }]}>{r.id}</Text>
                  <Text style={[P.dim, on && { color: "#FFFFFF" }]}>{on ? "Now" : known ? "Known" : `${cost} pts`}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Section>
      ) : null}
    </>
  );
}

const s = trackStyles({
  points: { alignItems: "center", minWidth: 64, paddingVertical: 8, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  pointsN: { fontSize: 24, fontWeight: "900", color: theme.colors.gold },
  attr: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
  attrName: { width: 104, fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  attrV: { minWidth: 34, textAlign: "right", fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  up: { width: 58, alignItems: "center", paddingVertical: 6, borderRadius: 8, backgroundColor: theme.colors.surfaceSecondary },
  upText: { fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary },
  num: { width: 42, height: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  numText: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  role: { width: 66, alignItems: "center", paddingVertical: 7, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
});
