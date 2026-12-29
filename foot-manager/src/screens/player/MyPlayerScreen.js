/**
 * MyPlayerScreen — the player himself: skills and points, archetype and
 * perks, the training ground, the dressing room, and his looks, number and
 * position. (Skills: SkillsView · perks: PerksView.)
 * params: { tab }
 */
import React, { useEffect, useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { PlayerFace } from "../../components/UI";
import { Section } from "../../components/InsightBits";
import SquadScreen from "../SquadScreen";
import { Badges, EnergyPill } from "../../components/play/PcCards";
import { Btn, PcHeader, pcStyles as P, PcTabs, Row } from "../../components/play/bits";
import PitchPicker from "../../components/play/PitchPicker";
import LookPicker from "../../components/face/LookPicker";
import { faceSalt, lookDetail, lookSeed, sameLook, setFaceAlias } from "../../components/face/traits";
import { ARCHETYPE, ATTR_LABEL, BOOTS, DRILLS, PITCH_ROLES, ROLE_KIND } from "../../playercareer/pcData";
import { isKeeper, kindOf, myClub, myPlayer, overallOf, perksWaiting } from "../../playercareer/pcCore";
import { drillBlock, drillEnergy, drillsAWeek, GRADES, weekOf } from "../../playercareer/pcLife";
import { PC } from "../../playercareer/pcReducer";
import { teamKits } from "../../utils/kits";
import SkillsView from "./SkillsView";
import PerksView from "./PerksView";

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
      <PcTabs active={tab} onChange={setTab} tabs={[{ key: "skills", label: "Skills", badge: pc.points || null }, { key: "perks", label: "Perks", badge: waiting || null }, { key: "badges", label: "Badges" }, { key: "training", label: "Train" }, { key: "team", label: "Team" }, { key: "me", label: "Me" }]} />
      {tab === "team" ? (
        <SquadScreen navigation={navigation} career={{ me: pc.heroId, onMe: () => setTab("skills") }} />
      ) : (
      <ScrollView key={tab} showsVerticalScrollIndicator={false} contentContainerStyle={P.under}>
        {tab === "skills" ? <SkillsView pc={pc} act={act} split={split} /> : null}
        {tab === "perks" ? <PerksView pc={pc} act={act} split={split} /> : null}
        {tab === "badges" ? <Badges state={state} split={split} /> : null}
        {tab === "training" ? <Training state={state} act={act} navigation={navigation} split={split} /> : null}
        {tab === "me" ? <Me state={state} act={act} /> : null}
      </ScrollView>
      )}
    </View>
  );
}

function Training({ state, act, navigation, split }) {
  const pc = state.pc, block = drillBlock(state), week = weekOf(state), kind = kindOf(pc), most = drillsAWeek(pc);
  const list = DRILLS.filter((d) => d.who.includes(kind));
  return (
    <>
      <View style={P.card}>
        <Text style={P.h}>{Math.max(0, most - week.drills)} of {most} sessions left this week</Text>
        <Text style={[P.p, { marginTop: 3 }]}>Play a drill yourself: the better it goes, the more you learn. Once you've played one, the coaches can run it for you: it counts as your best score. Energy: {myPlayer(state)?.fitness ?? 100}.</Text>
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
                {best != null ? <Btn testID={`drill-auto-${d.id}`} small label={`Coaches · ${GRADES.find(([, n]) => best >= n)?.[0]}`} icon="play-forward" kind="quiet" style={{ flex: 1 }} disabled={!!block} onPress={() => act(PC.DRILL, { id: d.id, auto: true })} /> : null}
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
  const pc = state.pc, me = myPlayer(state), club = myClub(state), had = pc.look || lookDetail(pc.heroId), [look, setLook] = useState(had);
  const used = new Set((club?.players || []).filter((p) => p.id !== pc.heroId).map((p) => Number(p.jerseyNumber)));
  const salt = faceSalt(pc.heroId), seed = lookSeed(look, salt), changed = !sameLook(look, had);
  // He stands there in what he plays in
  const kits = teamKits(club), k = (isKeeper(pc) && kits.keeper) || kits.home, kit = { shirt: k?.primary, trim: k?.secondary, shorts: k?.shorts?.color, socks: k?.socks?.color };
  const learn = (role) => {
    const known = pc.secondary.includes(role), cost = role === pc.role || known ? 0 : ROLE_KIND[role] === ROLE_KIND[pc.role] ? 2 : 4;
    return { text: role === pc.role ? "Now" : known ? "Known" : `${cost} pts`, known, off: pc.points < cost };
  };
  const [numbers, setNumbers] = useState(false);
  return (
    <>
      <View style={P.card}>
        <View style={[P.across, { marginBottom: 10 }]}>
          {changed ? null : <PlayerFace playerId={seed} name={pc.name} size={44} />}
          <View style={{ flex: 1 }}>
            <Text style={P.h}>{pc.name}</Text>
            <Text style={P.dim}>{me?.age} · {pc.nationality} · {pc.foot} footed</Text>
          </View>
          {changed ? <Btn testID="look-drop" small kind="quiet" label="Leave it" onPress={() => setLook(had)} /> : null}
          {changed ? <Btn testID="look-save" small label="Keep it" icon="checkmark" onPress={() => { setFaceAlias(pc.heroId, seed); act(PC.LOOK, { look }); }} /> : null}
        </View>
        <LookPicker look={look} onChange={setLook} salt={salt} prefix="pclook" keeper={isKeeper(pc)} kit={kit} bootColor={BOOTS.find((b) => b.id === pc.boots)?.color} />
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
          <PitchPicker testID="me-pitch" value={pc.role} roles={PITCH_ROLES.filter((r) => r.id !== "GK")} note={learn} onPick={(role) => act(PC.POSITION, { role })} />
        </Section>
      ) : null}
    </>
  );
}

const s = trackStyles({
  num: { width: 42, height: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  numText: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
});
