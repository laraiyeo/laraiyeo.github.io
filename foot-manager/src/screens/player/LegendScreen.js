/** LegendScreen — a finished career: how he'll be remembered, and what comes next. */
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { PlayerFace, TeamBadge } from "../../components/UI";
import { Section, StatTile } from "../../components/InsightBits";
import { Btn, PcHeader, pcStyles as P, Row } from "../../components/play/bits";
import { PATHS } from "../../playercareer/pcData";
import { money } from "../../playercareer/pcCore";
import { spanOf } from "../../playercareer/pcSpells";
import { nationFlag } from "../../utils/customSquad";
import { PC } from "../../playercareer/pcReducer";

const EPILOGUE = {
  pundit: "The studio lights suit you. You say what you think, the switchboard lights up, and on Sundays people pretend they agreed with you all along.",
  owner: "The badge over the door is yours now. The first thing you change is the tea. The second is the pitch.",
  academy: "Forty kids, four pitches, one rule: the ball stays on the floor. One of them, a small one, reminds you of somebody.",
  away: "The house by the water has no television. Somebody in the village still asks for a photo now and then. You always say yes.",
};

export default function LegendScreen({ navigation, legend: l, home }) {
  const { dispatch } = useGame(), t = l.totals || {}, gk = l.role === "GK", path = PATHS.find((p) => p.id === l.path);
  return (
    <View style={P.screen} testID="pc-legend">
      <PcHeader title={home ? "The end of the road" : l.name} sub={`Season ${l.season}`} navigation={navigation} back={!home} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={P.body}>
        <LinearGradient colors={["#5B4410", "#15120A"]} style={s.top}>
          <PlayerFace name={l.name} playerId={l.id} size={96} color="rgba(255,201,74,0.18)" />
          <Text style={s.name} asWritten>{l.name}</Text>
          <Text style={s.sub} asWritten>{nationFlag(l.nationality)} {l.role} · retired at {l.age}</Text>
          <Text style={s.title} asWritten testID="legend-title">{l.title}</Text>
          <Text style={s.sub} asWritten>Legacy {l.score} / 100</Text>
        </LinearGradient>
        <View style={P.wrap}>
          {[["Matches", t.apps], gk ? ["Clean sheets", t.cleanSheets] : ["Goals", t.goals], gk ? ["Saves", t.saves] : ["Assists", t.assists], ["Trophies", t.trophies], ["Caps", t.caps], ["Golden player", l.golden || 0], ["Seasons", t.seasons], ["Fortune", money(t.cash)]].map(([k, v]) => <StatTile key={k} value={v ?? 0} label={k} />)}
        </View>
        <Section icon={path?.icon || "sunny"} title={path?.name || "What came next"}>
          <Text style={P.p}>{EPILOGUE[l.path] || path?.text}</Text>
        </Section>
        <Section icon="trail-sign" title="Clubs">
          {(l.clubs || []).slice().reverse().map((c, i) => (
            <View key={i} style={[P.across, { paddingVertical: 5 }]}>
              <TeamBadge teamName={c.name} teamColor={c.color} logoUrl={c.logo} size={28} />
              <Text style={[P.p, P.strong, { flex: 1 }]} numberOfLines={1}>{c.name}{c.loan ? " (loan)" : ""}</Text>
              <Text style={P.dim}>{spanOf({ ...c, to: c.to ?? l.season })}</Text>
            </View>
          ))}
        </Section>
        {(l.honours || []).length ? <Section icon="trophy" title="Honours">{l.honours.map((h) => <Row key={h.key} icon={h.kind === "trophy" ? "trophy" : "ribbon"} color={theme.colors.gold} title={h.name} text={`Season ${h.season}${h.club ? ` · ${h.club}` : ""}`} />)}</Section> : null}
        {home ? (
          <>
            <Btn testID="legend-manage" icon="clipboard" label={`Come back as ${l.club || "your club"}'s manager`} onPress={() => dispatch({ type: PC.RETIRE, payload: { path: "manager" } })} />
            <Btn testID="legend-menu" kind="quiet" icon="home" label="Settings and main menu" onPress={() => navigation.navigate("Settings")} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
const s = trackStyles({
  top: { alignItems: "center", gap: 5, paddingVertical: 20, borderRadius: 16, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,201,74,0.4)" },
  name: { color: "#FFFFFF", fontSize: 24, fontWeight: "900", marginTop: 6 },
  sub: { color: "rgba(255,255,255,0.75)", fontSize: 12.5, fontWeight: "700" },
  title: { color: "#FFC94A", fontSize: 21, fontWeight: "900", marginTop: 6 },
});
