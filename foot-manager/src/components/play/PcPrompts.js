/**
 * PcPrompts — what a player career has to say or ask, one card at a time over
 * the tabs: a signing, the season's review, an event, the press, a level, a
 * training report, medals, achievements. Mounted once with the tabs (App.js).
 */
import React from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { MODAL_ORIENTATIONS, isShortLandscape } from "../../utils/orientation";
import { useScreenSize } from "../../utils/useScreenSize";
import { devOn } from "../../utils/developer";
import { useGame } from "../../context/GameContext";
import ModalSides, { MODAL_DIM } from "../ModalSides";
import { PlayerFace, TeamBadge } from "../UI";
import { StatTile } from "../InsightBits";
import { ACHIEVEMENTS, ATTR_LABEL, TIER_STYLE, TRAITS } from "../../playercareer/pcData";
import { money, overallOf } from "../../playercareer/pcCore";
import { PC } from "../../playercareer/pcReducer";
import { Btn, Effects, pcStyles as P } from "./bits";

/** The next card to show, or null. */
export function nextPrompt(pc) {
  if (!pc || pc.retired) return null;
  if (pc.signing) return "signing";
  if (pc.report) return "report";
  if (pc.event) return "event";
  if (pc.press?.qs?.length) return "press";
  if (pc.levelUp) return "levelUp";
  if (pc.trophyNews?.length) return "trophyNews";
  if (pc.cupResult) return "cupResult";
  if (pc.review && !pc.review.seen) return "review";
  if (pc.unlocked?.length) return "unlocked";
  if (pc.traitChanged) return "traitChanged";
  return null;
}

export default function PcPrompts({ navigation }) {
  const { state, dispatch } = useGame(), focused = useIsFocused(), pc = state.pc, kind = focused ? nextPrompt(pc) : null, win = useScreenSize();
  // (a phone held sideways: a question on the left, its answers on the right, all of it in view)
  const twoUp = isShortLandscape(win) && kind === "press";
  if (!kind) return null;
  const close = () => dispatch({ type: PC.SEEN, payload: { keys: [kind] } });
  const go = (route, params) => {
    close();
    navigation?.navigate(route, params);
  };
  const Card = CARDS[kind];
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={kind === "event" || kind === "press" ? undefined : close}>
      <ModalSides>
        <View style={s.back}>
          <View style={[s.card, twoUp && { maxWidth: 740 }]} testID={`prompt-${kind}`}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
              <Card pc={pc} state={state} dispatch={dispatch} close={close} go={go} twoUp={twoUp} />
            </ScrollView>
          </View>
        </View>
      </ModalSides>
    </Modal>
  );
}

const Top = ({ icon, color = theme.colors.accent, kicker, title }) => (
  <>
    <View style={[s.icon, { backgroundColor: theme.alpha(color, 0.18) }]}><Ionicons name={icon} size={28} color={color} /></View>
    {kicker ? <Text style={[s.kicker, { color }]}>{kicker}</Text> : null}
    <Text style={s.title}>{title}</Text>
  </>
);
const Ok = ({ onPress, label = "Continue" }) => <Btn testID="prompt-ok" label={label} onPress={onPress} style={s.wide} />;
// (notes: a line under an answer, e.g. that it's a promise)
const Choices = ({ items, notes = [], onPick }) => items.map((label, i) => (
  <TouchableOpacity key={i} testID={`prompt-choice-${i}`} style={s.choice} onPress={() => onPick(i)} activeOpacity={0.8}><View style={{ flex: 1 }}><Text style={s.choiceText}>{label}</Text>{notes[i] ? <Text style={s.note}>{notes[i]}</Text> : null}</View><Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} /></TouchableOpacity>
));

const CARDS = {
  signing: ({ pc, close }) => {
    const x = pc.signing;
    return (
      <>
        <Text style={[s.kicker, { color: theme.colors.gold }]}>{x.loan ? "ON LOAN" : "HERE HE IS"}</Text>
        <View style={P.across}><TeamBadge teamName={x.name} teamColor={x.color} logoUrl={x.logo} size={54} /><PlayerFace name={pc.name} playerId={pc.heroId} size={92} /></View>
        <Text style={s.title}>{pc.name} joins {x.name}</Text>
        <Text style={s.text}>Number {x.number} · {x.league}{x.fee ? ` · ${money(x.fee)} fee` : ""}</Text>
        <View style={s.tiles}><StatTile value={money(x.wage)} label="a week" />{x.years ? <StatTile value={x.years} label={x.years === 1 ? "season" : "seasons"} /> : null}</View>
        <Ok onPress={close} label="Get to work" />
      </>
    );
  },
  report: ({ pc, close }) => {
    const r = pc.report;
    return (
      <>
        <Top icon={r.icon || "chatbubble"} color={r.bad ? theme.colors.warning : theme.colors.accent} title={r.title} />
        <Text style={[s.text, r.quote && { fontStyle: "italic", color: theme.colors.textPrimary }]}>{r.quote ? `“${r.text}”` : r.text}</Text>
        <Effects center lines={(r.lines || []).map((l) => (l.attr ? { ...l, label: ATTR_LABEL[l.attr] } : l))} />
        {r.promise ? <Text style={[s.text, { color: theme.colors.warning, fontWeight: "800" }]}>{r.promise}</Text> : null}
        <Ok onPress={close} />
      </>
    );
  },
  event: ({ pc, dispatch }) => (
    <>
      <Top icon={pc.event.icon || "sparkles"} kicker="LIFE" title={pc.event.title} />
      <Text style={s.text}>{pc.event.text}</Text>
      <Choices items={pc.event.choices} onPick={(i) => dispatch({ type: PC.EVENT, payload: { i } })} />
    </>
  ),
  press: ({ pc, dispatch, twoUp }) => {
    const c = pc.press, q = c.qs[c.i];
    const asked = (
      <>
        <Top icon="mic" kicker={`PRESS CONFERENCE · ${c.i + 1} OF ${c.qs.length}`} title={c.title} />
        <Text style={s.small}>{c.sub}</Text>
        <Text style={[s.text, s.ask]} testID="press-question">“{q.text}”</Text>
      </>
    );
    const answers = (
      <>
        <Choices items={q.choices.map((x) => x.label)} notes={q.choices.map((x) => (x.promise ? "A promise: they'll hold you to it" : null))} onPick={(i) => dispatch({ type: PC.PRESS, payload: { i } })} />
        <Btn testID="press-skip" kind="quiet" small label="No comment, end it here" style={s.wide} onPress={() => dispatch({ type: PC.PRESS, payload: { skip: true } })} />
      </>
    );
    return twoUp ? <View style={s.two}><View style={s.half}>{asked}</View><View style={s.half}>{answers}</View></View> : <>{asked}{answers}</>;
  },
  levelUp: ({ pc, close, go }) => (
    <>
      <Top icon="trending-up" color={theme.colors.gold} kicker="LEVEL UP" title={`Level ${pc.levelUp.to}`} />
      <Text style={s.text}>{pc.points > 0 ? `You have ${pc.points} skill point${pc.points === 1 ? "" : "s"} to spend.` : "Your points were spent for you."}</Text>
      {pc.points > 0 ? <Btn testID="prompt-spend" label="Spend them" icon="options" style={s.wide} onPress={() => go("Squad", { tab: "skills" })} /> : null}
      <Btn testID="prompt-ok" kind="quiet" label={pc.points > 0 ? "Later" : "Continue"} style={s.wide} onPress={close} />
    </>
  ),
  trophyNews: ({ pc, close }) => (
    <>
      <Top icon="trophy" color={theme.colors.gold} kicker="FOR THE CABINET" title={pc.trophyNews.length === 1 ? pc.trophyNews[0] : `${pc.trophyNews.length} honours`} />
      {pc.trophyNews.length > 1 ? pc.trophyNews.map((n) => <Text key={n} style={s.text}>{n}</Text>) : null}
      <Ok onPress={close} label="Nice" />
    </>
  ),
  cupResult: ({ pc, close }) => {
    const c = pc.cupResult;
    return (
      <>
        <Top icon={c.won ? "trophy" : "flag"} color={c.won ? theme.colors.gold : theme.colors.accent} kicker={String(c.name).toUpperCase()} title={c.won ? "Champions!" : c.runner ? "So close" : `${c.winner || "Somebody else"} win${c.winner ? "" : "s"} it`} />
        <Text style={s.text}>{c.won ? `${pc.nationality} have done it, and you were there. They'll be telling this one for fifty years.` : c.runner ? "Beaten in the final. It will sting all summer." : "Your country's summer is over. There will be another."}</Text>
        <Ok onPress={close} />
      </>
    );
  },
  review: ({ pc, close }) => {
    const r = pc.review, l = r.line || {}, gk = pc.role === "GK";
    return (
      <>
        <Text style={[s.kicker, { color: theme.colors.gold }]}>SEASON {r.season}</Text>
        <TeamBadge teamName={r.club} teamColor={r.color} logoUrl={r.logo} size={54} />
        <Text style={s.title}>{r.club}</Text>
        <View style={s.tiles}><StatTile value={l.apps || 0} label="Matches" /><StatTile value={gk ? l.cleanSheets || 0 : l.goals || 0} label={gk ? "Clean sheets" : "Goals"} /><StatTile value={gk ? l.saves || 0 : l.assists || 0} label={gk ? "Saves" : "Assists"} /><StatTile value={l.rating ? l.rating.toFixed(2) : "–"} label="Rating" /></View>
        {(r.honours || []).length ? <Text style={[s.text, { color: theme.colors.gold, fontWeight: "800" }]}>{r.honours.map((h) => h.name || h).join(" · ")}</Text> : null}
        {r.xp?.total ? (
          <View style={{ alignSelf: "stretch", gap: 4 }} testID="review-xp">
            <Text style={P.h}>{r.xp.total.toLocaleString("en-US")} XP this season</Text>
            <Text style={P.dim}>{r.xp.parts.map(([label, n]) => `${label} ${n.toLocaleString("en-US")}`).join(" · ")}</Text>
            {(r.xp.honours || []).map((h, i) => <View key={i} style={P.across}><Ionicons name="trophy" size={14} color={theme.colors.gold} /><Text style={[P.p, { flex: 1 }]} numberOfLines={1}>{h.name}</Text><Text style={P.strong}>+{h.xp}</Text></View>)}
          </View>
        ) : null}
        {(pc.lastGoals || []).length ? (
          <View style={{ alignSelf: "stretch", gap: 4 }}>
            <Text style={P.h}>What the manager asked</Text>
            {pc.lastGoals.map((g) => <View key={g.id} style={P.across}><Ionicons name={g.done ? "checkmark-circle" : "close-circle"} size={15} color={g.done ? theme.colors.success : theme.colors.error} /><Text style={[P.p, { flex: 1 }]}>{g.text}</Text></View>)}
          </View>
        ) : null}
        {(r.duels || []).length ? (
          <View style={{ alignSelf: "stretch", gap: 4 }}>
            <Text style={P.h}>Your rivals</Text>
            {r.duels.map((d) => <View key={d.name} style={P.across}><Ionicons name={d.win ? "checkmark-circle" : "close-circle"} size={15} color={d.win ? theme.colors.success : theme.colors.error} /><Text style={[P.p, { flex: 1 }]}>{d.win ? `You had the better season than ${d.name}` : `${d.name} had the better season`}</Text></View>)}
            <Text style={P.dim}>It's all under Career, Rivals. New season, new rivals.</Text>
          </View>
        ) : null}
        <Text style={s.text}>You're {overallOf(pc)} overall at level {pc.level}. On to the next one.</Text>
        <Ok onPress={close} label="New season" />
      </>
    );
  },
  unlocked: ({ pc, state, close, go }) => {
    const list = pc.unlocked.map((id) => ACHIEVEMENTS.find((a) => a.id === id)).filter(Boolean);
    return (
      <>
        <Top icon="medal" color={TIER_STYLE[list[0]?.tier]?.color || theme.colors.gold} kicker={list.length === 1 ? "ACHIEVEMENT" : "ACHIEVEMENTS"} title={list.length === 1 ? list[0].name : `${list.length} unlocked`} />
        {list.map((a) => <Text key={a.id} style={s.text}>{list.length > 1 ? `${a.name}: ` : ""}{a.text} (+{TIER_STYLE[a.tier].xp} XP{devOn(state) ? "" : `, ${TIER_STYLE[a.tier].coins} coins`})</Text>)}
        <Ok onPress={close} label="Nice" />
        <Btn kind="quiet" label="See them all" style={s.wide} onPress={() => go("Transfers", { tab: "honours" })} />
      </>
    );
  },
  traitChanged: ({ pc, close }) => {
    const t = TRAITS[pc.traitChanged];
    return (
      <>
        <Top icon={t.icon} color={t.color} kicker="WHO YOU'RE BECOMING" title={t.name} />
        <Text style={s.text}>{t.text}</Text>
        <Ok onPress={close} />
      </>
    );
  },
};

const s = trackStyles({
  back: { flex: 1, alignItems: "center", justifyContent: "center", padding: 18, backgroundColor: MODAL_DIM },
  card: { width: "100%", maxWidth: 420, maxHeight: "94%", borderRadius: 20, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  body: { alignItems: "center", gap: 10, padding: 18 },
  icon: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  kicker: { fontSize: 11, fontWeight: "900", letterSpacing: 1.2, textAlign: "center" },
  title: { fontSize: 20, lineHeight: 25, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center" },
  text: { fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary, textAlign: "center" },
  tiles: { flexDirection: "row", gap: 6, alignSelf: "stretch" },
  wide: { alignSelf: "stretch" },
  two: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: 18 },
  half: { flex: 1, alignItems: "center", gap: 10 },
  choice: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  small: { fontSize: 11.5, fontWeight: "700", color: theme.colors.textTertiary, textAlign: "center", marginTop: -6 },
  ask: { fontSize: 15, lineHeight: 21, fontStyle: "italic", color: theme.colors.textPrimary },
  note: { fontSize: 11, lineHeight: 15, fontWeight: "700", color: theme.colors.warning, marginTop: 2 },
  choiceText: { fontSize: 13, lineHeight: 18, fontWeight: "700", color: theme.colors.textPrimary },
});
