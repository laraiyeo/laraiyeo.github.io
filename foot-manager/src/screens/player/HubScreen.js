/**
 * HubScreen — home of a player career: who he is, what's next, how he feels,
 * what the week still holds, the manager's goals, the rivals and what people
 * are saying.
 */
import React, { useMemo } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { PlayerFace, TeamBadge } from "../../components/UI";
import { Meter, Section, StatTile } from "../../components/InsightBits";
import { ChallengeCard, Condition, InjuryCard } from "../../components/play/PcCards";
import { aimState } from "../../playercareer/pcAim";
import { relations, levelWord } from "../../playercareer/pcPeople";
import { todayOf } from "../../playercareer/pcGrowth";
import { Btn, PcHeader, share, pcStyles as P, rateColor, Row } from "../../components/play/bits";
import { ARCHETYPE, figuresFor, figureWord, HOMES } from "../../playercareer/pcData";
import { count, kindOf, money, myClub, myPlayer, overallOf, perksWaiting, seasonLine, xpNeed } from "../../playercareer/pcCore";
import { ACTS_A_WEEK, drillsAWeek, goalProgress, weekOf } from "../../playercareer/pcLife";
import { rivalTable } from "../../playercareer/pcRivals";
import { hereLine } from "../../playercareer/pcSpells";
import { heroDay, isBigMatch, leadersOf, opponentOf } from "../../playercareer/pcMatch";
import { managerAsks } from "../../playercareer/pcTalk";
import { nationTie } from "../../playercareer/pcNation";
import { getUserMatchForWeek } from "../../utils/weekFlow";
import { nationFlag } from "../../utils/customSquad";
import { isNeutral } from "../../utils/venues";
import LegendScreen from "./LegendScreen";

export const SLOT_STYLE = { start: ["Starting", "#22C55E", "checkmark-circle"], bench: ["On the bench", "#F59E0B", "time"], out: ["Not in the squad", "#F0526B", "close-circle"] };

export default function HubScreen({ navigation }) {
  const { state, dispatch } = useGame();
  if (!state.pc) return null;
  return state.pc.retired ? <LegendScreen navigation={navigation} legend={state.pc.retired} home /> : <Hub navigation={navigation} state={state} act={(type, payload = {}) => dispatch({ type, payload })} />;
}

function Hub({ navigation, state, act }) {
  const { split } = useScreenSize(), pc = state.pc, club = myClub(state), me = myPlayer(state);
  // (came during the season: his numbers for this club, and the whole season's underneath)
  const line = hereLine(state), whole = seasonLine(state), moved = whole.apps > line.apps, week = weekOf(state), waiting = perksWaiting(pc);
  const next = useMemo(() => nextUp(state), [state.matches, state.currentWeek, state.pc, state.teams]); // eslint-disable-line react-hooks/exhaustive-deps
  const rivals = useMemo(() => rivalTable(state), [state.teams, pc.rivals]); // eslint-disable-line react-hooks/exhaustive-deps
  const lead = useMemo(() => leadersOf(state), [state.teams, pc.role, pc.attrs]), words = pc.promises || []; // eslint-disable-line react-hooks/exhaustive-deps
  const offers = (pc.offers || []).filter((o) => !o.dead).length;
  const todo = [
    pc.points > 0 && { key: "points", icon: "trending-up", title: `${pc.points} skill point${pc.points === 1 ? "" : "s"} to spend`, text: "My player → Skills", go: ["Squad", { tab: "skills" }] },
    waiting > 0 && { key: "perks", icon: "ribbon", title: `${waiting} perk${waiting === 1 ? "" : "s"} to choose`, text: "My player → Perks", go: ["Squad", { tab: "perks" }] },
    offers > 0 && { key: "offers", icon: "document-text", title: `${offers} contract offer${offers === 1 ? "" : "s"} on the table`, text: "Career → Contract", go: ["Transfers", { tab: "contract" }] },
    (pc.sponsorOffers || []).length > 0 && { key: "sponsors", icon: "megaphone", title: `${pc.sponsorOffers.map((x) => x.name).join(" and ")} want${pc.sponsorOffers.length === 1 ? "s" : ""} an answer`, text: "Life → Deals", go: ["Club", { tab: "sponsors" }] },
  ].filter(Boolean);
  const energy = Math.round(me?.fitness ?? 100), today = todayOf(state), aim = useMemo(() => aimState(state), [state.pc, state.teams, state.currentWeek]); // eslint-disable-line react-hooks/exhaustive-deps
  const arch = ARCHETYPE[pc.archetype], drillsLeft = Math.max(0, drillsAWeek(pc) - week.drills), actsLeft = Math.max(0, ACTS_A_WEEK - week.acts);

  const left = (
    <>
      <LinearGradient colors={["#7F1D1D", "#1A1012"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero} testID="pc-hero">
        <PlayerFace name={pc.name} playerId={pc.heroId} size={78} color="rgba(255,255,255,0.12)" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={1} adjustsFontSizeToFit asWritten>{pc.name}</Text>
          <Text style={s.meta} numberOfLines={1} asWritten>{nationFlag(pc.nationality)} {me?.age} · {pc.role} · #{pc.number}{pc.captain ? " · Captain" : ""}</Text>
          <View style={[P.across, { marginTop: 4 }]}>
            <Ionicons name={arch?.icon || "star"} size={12} color={arch?.color} asWritten />
            <Text style={[s.meta, { marginTop: 0 }]} numberOfLines={1} asWritten>{arch?.name} · level {pc.level}</Text>
          </View>
          <View style={{ height: 6, marginTop: 7, flexDirection: "row" }}><Meter value={pc.xp / xpNeed(pc.level)} color="#FFC94A" height={6} /></View>
          <Text style={s.tiny} asWritten>{pc.xp} / {xpNeed(pc.level)} XP</Text>
          <View style={[P.across, { marginTop: 5, gap: 6 }]} testID="pc-energy">
            <Ionicons name="flash" size={11} color="#FFFFFF" asWritten />
            <View style={{ flex: 1, height: 6, flexDirection: "row" }}><Meter value={energy / 100} color={energy >= 66 ? "#22C55E" : energy >= 40 ? "#F5B942" : "#F0526B"} height={6} /></View>
            <Text style={[s.tiny, { marginTop: 0 }]} asWritten>{energy} energy</Text>
          </View>
        </View>
        <View style={{ alignItems: "center" }}>
          <Text style={[s.ovr, { color: "#FFC94A" }]} asWritten testID="pc-ovr">{overallOf(pc)}</Text>
          <Text style={s.tiny} asWritten>{today === overallOf(pc) ? "OVR" : `${today} today`}</Text>
          <TeamBadge teamName={club?.name} teamColor={club?.teamColor} logoUrl={club?.teamLogoUrl} size={30} style={{ marginTop: 6 }} />
        </View>
      </LinearGradient>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pill testID="hub-money" icon="wallet" text={money(pc.cash)} label={`${money(pc.cash)} in the bank. Open the shop`} onPress={() => navigation.navigate("Club", { tab: "shop" })} />
        <Pill testID="hub-followers" icon="people" text={`${count(pc.followers)} followers`} label={`${count(pc.followers)} followers. Open sponsors`} onPress={() => navigation.navigate("Club", { tab: "sponsors" })} />
        <Pill testID="hub-home" icon="home" text={HOMES.find((h) => h.id === pc.home)?.name} label="Your home" onPress={() => navigation.navigate("Club", { tab: "home" })} />
      </View>
      {next ? <NextMatch next={next} pc={pc} navigation={navigation} /> : null}
      {todo.length ? (
        <Section icon="alert-circle" title="Waiting for you" testID="pc-todo">
          {todo.map((t) => <Row key={t.key} testID={`todo-${t.key}`} icon={t.icon} title={t.title} text={t.text} chevron onPress={() => navigation.navigate(...t.go)} />)}
        </Section>
      ) : null}
      <InjuryCard state={state} act={act} />
      <ChallengeCard state={state} act={act} />
      <Condition state={state} />
      <Section icon="people" title="What they think of you" right="More" onRight={() => navigation.navigate("Club", { tab: "people" })} testID="pc-relations">
        <View style={{ flexDirection: "row", gap: 6 }}>
          {relations(state).slice(0, 4).map((r) => <StatTile key={r.id} value={levelWord(r.value)} label={{ manager: "Manager", team: "Team-mates", crowd: "Supporters", media: "Press" }[r.id]} color={share(r.value / 100)} />)}
        </View>
      </Section>
      {lead ? (
        <Section icon="ribbon" title="Armband and set pieces" right={lead.cap && lead.takes ? "All yours" : lead.cap ? "Captain" : lead.takes ? "Set pieces" : ""} testID="pc-leaders">
          <Text style={P.p}>{lead.text}</Text>
        </Section>
      ) : null}
      {words.length ? (
        <Section icon="mic" title="You said it" testID="pc-promise">
          {words.slice(0, 3).map((x, i) => <Text key={i} style={P.p}>You told the press you'd {x.text}. They'll check.</Text>)}
        </Section>
      ) : null}
      <Section icon="calendar" title="This week">
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn testID="hub-train" small label={drillsLeft ? `Train (${drillsLeft} left)` : "Training done"} icon="barbell" kind={drillsLeft ? "main" : "quiet"} style={{ flex: 1 }} onPress={() => navigation.navigate("Squad", { tab: "training" })} />
          <Btn testID="hub-life" small label={actsLeft ? `Free time (${actsLeft} left)` : "Week is full"} icon="cafe" kind={actsLeft ? "main" : "quiet"} style={{ flex: 1 }} onPress={() => navigation.navigate("Club", { tab: "week" })} />
        </View>
      </Section>
    </>
  );
  const right = (
    <>
      <Section icon="stats-chart" title={moved ? `Season ${state.currentSeason}, at this club` : `Season ${state.currentSeason}`} right="Your progress" onRight={() => navigation.navigate("Transfers", { tab: "stats", view: "charts" })}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <StatTile value={line.apps} label="Matches" />
          {figuresFor(kindOf(pc), 2).map(([k, label]) => <StatTile key={k} value={line[k] || 0} label={label} />)}
          <StatTile value={line.rating ? line.rating.toFixed(2) : "–"} label="Rating" color={line.rating ? rateColor(line.rating) : undefined} />
        </View>
        {moved ? <Text style={[P.dim, { marginTop: 5 }]} testID="hub-whole">The whole season: {whole.apps} matches, {figuresFor(kindOf(pc), 2).map(([k]) => figureWord(k, whole[k] || 0)).join(", ")}{whole.rating ? `, ${whole.rating.toFixed(2)}` : ""}.</Text> : null}
        {(pc.log || []).filter((l) => l.played).slice(0, 5).map((l) => <LogRow key={`${l.id}`} l={l} kind={kindOf(pc)} />)}
      </Section>
      {aim ? (
        <Section icon="navigate" title={aim.name} right="What they want" onRight={() => navigation.navigate("Transfers", { tab: "contract" })} testID="pc-aim">
          <View style={P.across}>
            <TeamBadge teamName={aim.name} teamColor={aim.color} logoUrl={aim.logo} size={32} />
            <View style={{ flex: 1 }}>
              <Text style={P.p}>{aim.met} of {aim.needs.length} done. {aim.win.name} window {aim.win.open ? "open now" : `in ${aim.win.weeks} week${aim.win.weeks === 1 ? "" : "s"}`}.</Text>
              <View style={{ flexDirection: "row", height: 5, marginTop: 4 }}><Meter value={aim.met / aim.needs.length} height={5} color={aim.all ? theme.colors.success : theme.colors.accent} /></View>
            </View>
          </View>
          {aim.needs.filter((n) => !n.met).slice(0, 2).map((n) => <Text key={n.id} style={[P.dim, { marginTop: 5 }]}>Next: {n.label} ({n.text})</Text>)}
        </Section>
      ) : null}
      {(pc.goals || []).length ? (
        <Section icon="flag" title="The manager expects" testID="pc-goals">
          {pc.goals.map((g) => <GoalRow key={g.id} g={g} p={goalProgress(state, g)} />)}
        </Section>
      ) : null}
      {rivals.some((r) => r.player) ? (
        <Section icon="git-compare" title="Rivals" right="Compare" onRight={() => navigation.navigate("Transfers", { tab: "rivals" })}>
          {rivals.filter((r) => r.player).map((r) => (
            <Row key={r.rival.kind} title={r.player.name} text={r.rival.kind === "club" ? "Wants your place in the team" : `${r.team.name}: your rival this season`} right={<Text style={{ fontSize: 12, fontWeight: "900", color: r.lead >= 0 ? theme.colors.success : theme.colors.error }}>{r.lead >= 0 ? "Ahead" : "Behind"}</Text>} />
          ))}
        </Section>
      ) : null}
      <Section icon="chatbubbles" title="What they're saying" testID="pc-feed">
        {(pc.feed || []).slice(0, 8).map((f) => <Post key={f.n} f={f} />)}
      </Section>
    </>
  );
  return (
    <View style={P.screen} testID="pc-hub">
      <PcHeader title={club?.displayName || club?.name || pc.short} sub={`Season ${state.currentSeason} · Week ${state.currentWeek}${pc.loan ? ` · on loan from ${pc.loan.from.name}` : ""}`} navigation={navigation}
        right={<View style={{ flexDirection: "row", gap: 8 }}>
          {state.developer?.on ? <Round icon="code-slash" label="Developer" testID="hub-developer" onPress={() => navigation.navigate("Developer")} /> : null}
          <Round icon="list" label="League table" testID="hub-table" onPress={() => navigation.navigate("LeagueTable")} />
          <Round icon="settings-sharp" label="Settings" testID="hub-settings" onPress={() => navigation.navigate("Settings")} />
        </View>} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={P.body}>
        {split ? <View style={{ flexDirection: "row", gap: 12 }}><View style={{ flex: 1, gap: 12 }}>{left}</View><View style={{ flex: 1, gap: 12 }}>{right}</View></View> : <>{left}{right}</>}
      </ScrollView>
    </View>
  );
}

/** What comes next on the pitch: his country's match or the club's. */
function nextUp(state) {
  const tie = nationTie(state);
  if (tie) return { nation: true, title: tie.title, opp: { name: tie.opp }, where: tie.cup ? tie.sub : tie.home ? "Home" : "Away", day: tie.day, big: tie.cup };
  const m = getUserMatchForWeek(state);
  if (!m || m.played) return null;
  const opp = opponentOf(state, m);
  return { match: m, title: m.isFriendly ? "Friendly" : m.isCup ? `${m.competition || "Cup"}${m.round ? ` · ${m.round}` : ""}` : state.leagueData?.leagueName || "League", opp, where: isNeutral(m) ? "Neutral ground" : String(m.homeTeam) === String(state.playerTeam) ? "Home" : "Away", day: heroDay(state, m), big: isBigMatch(state, m) };
}
function NextMatch({ next, navigation }) {
  const { state } = useGame(), [label, color, icon] = next.day.rested ? ["Rested", "#F59E0B", "bed"] : SLOT_STYLE[next.day.slot], ask = next.match && managerAsks(state, next.match);
  return (
    <TouchableOpacity testID="pc-next" style={[P.card, { borderColor: theme.alpha(color, 0.7) }]} activeOpacity={0.85} onPress={() => navigation.navigate("MatchDay", next.nation ? { nation: true } : { matchId: next.match.id })}>
      <Text style={P.dim} numberOfLines={1}>{next.title}{next.big ? " · Big match" : ""}</Text>
      <View style={[P.across, { marginTop: 6 }]}>
        <TeamBadge teamName={next.opp?.name} teamColor={next.opp?.teamColor} logoUrl={next.opp?.teamLogoUrl} size={40} nation={next.nation ? next.opp?.name : undefined} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[P.h, { fontSize: 15 }]} numberOfLines={1}>{next.opp?.displayName || next.opp?.name || "Opponent"}</Text>
          <Text style={P.dim}>{next.where}</Text>
        </View>
        <View style={{ alignItems: "flex-end", maxWidth: "46%" }}>
          <View style={P.across}><Ionicons name={icon} size={15} color={color} /><Text style={{ fontSize: 13, fontWeight: "900", color }}>{label}</Text></View>
          <Text style={[P.dim, { textAlign: "right" }]} numberOfLines={2}>{next.day.why}</Text>
        </View>
      </View>
      {ask ? (
        <View style={[P.across, { marginTop: 9 }]} testID="pc-next-talk">
          <Ionicons name="chatbubbles" size={14} color={theme.colors.gold} />
          <Text style={[P.p, { flex: 1, fontWeight: "800", color: theme.colors.textPrimary }]}>{ask.title} about this one</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}
export function LogRow({ l, kind = "ST" }) {
  const r = l.won ? ["W", theme.colors.success] : l.drew ? ["D", theme.colors.warning] : ["L", theme.colors.error];
  // (a goal is always worth a word; the rest is what his position is measured by)
  const all = { ...l.stats, goals: l.goals, assists: l.assists, saves: l.saves, cleanSheets: l.them === 0 && l.minutes >= 60 ? 1 : 0 }, keys = figuresFor(kind, 3).map(([k]) => k).filter((k) => k !== "conceded");
  const did = [...new Set(["goals", "assists", ...keys])].filter((k) => all[k] > 0).map((k) => (k === "cleanSheets" ? "clean sheet" : figureWord(k, all[k]))).slice(0, 3).join(", ");
  return (
    <View style={[P.across, { paddingVertical: 5 }]}>
      <Text style={{ width: 14, fontSize: 12, fontWeight: "900", color: r[1] }}>{r[0]}</Text>
      <Text style={[P.p, { flex: 1 }]} numberOfLines={1}><Text style={P.strong}>{l.us}-{l.them}</Text> {l.opp}{did ? ` · ${did}` : ""}</Text>
      {l.played ? <><Text style={P.dim}>{l.minutes}'</Text><Text style={{ width: 32, textAlign: "right", fontSize: 12.5, fontWeight: "900", color: rateColor(l.rating) }}>{l.rating?.toFixed(1)}</Text></> : <Text style={P.dim}>{l.why || "Didn't play"}</Text>}
    </View>
  );
}
export function GoalRow({ g, p }) {
  return (
    <View style={{ paddingVertical: 5 }}>
      <View style={P.across}>
        <Ionicons name={p.done ? "checkmark-circle" : g.main ? "star" : "ellipse-outline"} size={14} color={p.done ? theme.colors.success : g.main ? theme.colors.gold : theme.colors.textTertiary} />
        <Text style={[P.p, { flex: 1, fontWeight: g.main ? "800" : "500", color: theme.colors.textPrimary }]} numberOfLines={1}>{g.text}</Text>
        <Text style={P.dim}>{p.text} · {money(g.cash)}</Text>
      </View>
      <View style={{ flexDirection: "row", height: 4, marginTop: 4 }}><Meter value={p.share} height={4} color={p.done ? theme.colors.success : theme.colors.accent} /></View>
    </View>
  );
}
export function Post({ f }) {
  const c = { good: theme.colors.success, bad: theme.colors.error }[f.tone] || theme.colors.textTertiary;
  return (
    <View style={[s.post, { borderLeftColor: c }]}>
      <Text style={P.dim}>{f.who} · S{f.s} W{f.w}</Text>
      <Text style={[P.p, { color: theme.colors.textPrimary }]}>{f.text}</Text>
    </View>
  );
}
const Pill = ({ icon, text, label, onPress, testID }) => (
  <TouchableOpacity testID={testID} style={s.pill} activeOpacity={0.75} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
    <Ionicons name={icon} size={12} color={theme.colors.accent} />
    <Text style={s.pillText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{text}</Text>
  </TouchableOpacity>
);
const Round = ({ icon, onPress, label, testID }) => (
  <TouchableOpacity testID={testID} style={s.round} onPress={onPress} accessibilityLabel={label}>
    <Ionicons name={icon} size={17} color={theme.colors.textPrimary} />
  </TouchableOpacity>
);

const s = trackStyles({
  hero: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, overflow: "hidden" },
  name: { color: "#FFFFFF", fontSize: 19, fontWeight: "900" },
  meta: { color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "700", marginTop: 1 },
  tiny: { color: "rgba(255,255,255,0.65)", fontSize: 10, fontWeight: "800", marginTop: 2 },
  ovr: { color: "#FFC94A", fontSize: 34, fontWeight: "900", lineHeight: 38 },
  pill: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 10, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  pillText: { flexShrink: 1, fontSize: 11.5, fontWeight: "800", color: theme.colors.textPrimary },
  post: { borderLeftWidth: 3, paddingLeft: 9, marginVertical: 5 },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
});
