/**
 * LifeWorldScreen — down in his own neighbourhood: walk, drive, go in, talk.
 * The picture and the hands are components/life3d (LifeStage); what a place
 * does is the same as on the Life screen (LifeShops), opened by walking up to
 * it. params: { at } a place to start at (his front door without one).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { world3DReady } from "../../components/world3d/glView";
import LifeStage from "../../components/life3d/LifeStage";
import { Afternoons, BootShop, Cabinet, CarShop, fxLines, FurnitureShop, GoodsShop, HomeShop, SlotPicker, useLifeWorld, WearShop } from "../../components/life3d/LifeShops";
import PcPrompts from "../../components/play/PcPrompts";
import { Btn, Effects, pcStyles as P } from "../../components/play/bits";
import { money } from "../../playercareer/pcCore";
import { ACTS_A_WEEK, homeOf, weekOf } from "../../playercareer/pcLife";
import { PC } from "../../playercareer/pcReducer";
import { CAR, KINDS, PERSON, PIECE, PLACE, TALKS_A_WEEK } from "../../playercareer/lifeData";
import { peopleOf, talkOf } from "../../playercareer/lifeActs";

export const TIMES = [["sunny", "Day", 0], ["partly-sunny", "Dusk", 0.5], ["moon", "Night", 1]];
/** The afternoons a piece of furniture is good for. */
const PIECE_ACTS = { bed: ["rest"], sofa: ["rest"], chair: ["rest"], tv: ["stream"], desk: ["stream"], big: ["stream"] };
let hourWas = 0, shownHelp = false; // (the light he left it in; the help once a session)

export default function LifeWorldScreen({ navigation, route }) {
  const { state, dispatch } = useGame(), pc = state.pc, { edge, insets, landscape, side, height, width } = useScreenSize();
  const [hour, setHour] = useState(hourWas), [mode, setMode] = useState("walk"), [near, setNear] = useState(null), [sheet, setSheet] = useState(null), [outfit, setOutfit] = useState(null), [ready, setReady] = useState(false), [note, setNote] = useState(null), [help, setHelp] = useState(!shownHelp);
  const stage = useRef(null), world = useLifeWorld(state, outfit), gone = !pc || pc.retired || !world3DReady();
  const act = useCallback((type, payload = {}) => dispatch({ type, payload }), [dispatch]);
  useEffect(() => { if (gone) navigation.goBack(); }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { shownHelp = true; const id = setTimeout(() => setHelp(false), 9000); return () => clearTimeout(id); }, []);
  useEffect(() => { if (!note) return undefined; const id = setTimeout(() => setNote(null), 2600); return () => clearTimeout(id); }, [note]);
  const start = useCallback((v) => (route?.params?.at && route.params.at !== "home" ? v.toPlace(route.params.at) : v.toStreet()), [route?.params?.at]);
  const go = (fn) => { const v = stage.current; if (!v) return; fn(v); setMode(v.mode); setNear(null); setSheet(null); };
  const shut = () => { setSheet(null); if (stage.current) stage.current.talking = null; };

  const wear = sheet?.kind === "place" ? PLACE[sheet.id]?.shop === "wear" : sheet?.kind === "slot" && sheet.slot === "wardrobe";
  useEffect(() => { stage.current?.setMirror(wear ? (landscape ? "right" : "bottom") : null); if (!wear) setOutfit(null); }, [wear, landscape, ready]);

  const low = !!sheet && !landscape && sheet.kind !== "person";
  useEffect(() => { if (stage.current) stage.current.sheet = low; }, [low, ready]);

  const back = useCallback(() => {
    if (sheet) { shut(); return true; }
    navigation.goBack();
    return true;
  }, [sheet, navigation]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", back);
    if (Platform.OS !== "web") return () => sub.remove();
    const key = (e) => { if (e.key === "Escape") back(); };
    window.addEventListener("keydown", key);
    return () => { sub.remove(); window.removeEventListener("keydown", key); };
  }, [back]);

  const people = useMemo(() => (pc ? Object.fromEntries(peopleOf(state).map((p) => [p.id, p])) : {}), [state.currentWeek, state.playerTeam, pc?.home]); // eslint-disable-line react-hooks/exhaustive-deps
  if (gone) return <View style={P.screen} />;

  const action = near ? label(near, pc, people) : null;
  const onAct = () => {
    const n = stage.current?.near;
    if (!n || sheet) return;
    if (n.kind === "home") go((v) => v.enter());
    else if (n.kind === "out") go((v) => v.leave());
    else if (n.kind === "car") go((v) => v.getIn(n.id));
    else if (n.kind === "getout") go((v) => v.getOut());
    else if (n.kind === "pet") setNote(n.id === "dog" ? "He leans his whole weight on your leg." : "She allows it. For four seconds.");
    else if (n.kind === "person") {
      const t = talkOf(state, n.id);
      stage.current.talking = n.id;
      setSheet({ kind: "person", id: n.id, line: t.line, counts: t.counts, done: t.done });
      if (t.counts) act(PC.LIFE, { op: "talk", id: n.id });
    } else setSheet({ kind: n.kind, id: n.id, slot: n.slot?.kind });
  };
  const w = weekOf(state), left = Math.max(0, ACTS_A_WEEK - w.acts), top = Math.max(insets.top, 10), onMap = mode === "map", time = TIMES[hour];
  const nextHour = () => { const h = (hour + 1) % TIMES.length; hourWas = h; setHour(h); };

  return (
    <View style={[P.screen, { backgroundColor: "#0E131C" }]} testID="life-world">
      <LifeStage
        ref={stage} world={world} time={time[2]} start={start} mode={mode} action={action} paused={!!sheet} edge={{ left: edge.left, right: edge.right, bottom: Math.max(insets.bottom - 8, 0) }}
        onNear={setNear} onAct={onAct} onPick={(id) => setSheet({ kind: "go", id })} onReady={(v) => { setMode(v.mode); setReady(true); }} onFail={() => navigation.goBack()}
      />
      <View style={[s.top, { paddingTop: top, paddingLeft: 12 + edge.left, paddingRight: 12 + edge.right }]} pointerEvents="box-none">
        <Round icon="close" label="Back to the Life screen" onPress={() => navigation.goBack()} testID="life-leave" />
        <View style={s.chip} pointerEvents="none">
          <Text asWritten style={s.chipText} numberOfLines={1} testID="life-cash">{money(pc.cash)}</Text>
          <Text asWritten style={s.chipSub} numberOfLines={1}>{left ? `${left} free afternoon${left === 1 ? "" : "s"}` : "The week is full"}</Text>
        </View>
        <View style={{ flex: 1 }} pointerEvents="none" />
        <Round icon={time[0]} label={`Time of day: ${time[1]}`} onPress={nextHour} testID="life-time" />
        <Round icon={onMap ? "walk" : "map"} label={onMap ? "Walk around" : "Map"} onPress={() => go((v) => (onMap ? v.toStreet() : (v.setMirror(null), v.toMap())))} testID="life-map" />
      </View>
      {help && ready && !sheet && !onMap ? <View style={[s.note, { top: top + 56 }]} pointerEvents="none"><Text asWritten style={s.noteText}>{Platform.OS === "web" ? "WASD or the left stick to walk, drag to look round, E for the button" : "Left thumb walks, right thumb looks round"}</Text></View> : null}
      {note ? <View style={[s.note, { top: top + 56 }]} pointerEvents="none"><Text asWritten style={s.noteText}>{note}</Text></View> : null}
      {onMap && !sheet ? <View style={[s.note, { bottom: 22 + insets.bottom }]} pointerEvents="none"><Text asWritten style={s.noteText}>Tap a place to go there</Text></View> : null}

      {sheet ? (
        <View style={[s.sheet, landscape ? { right: 0, top: 0, bottom: 0, width: Math.min(430, width * 0.48), paddingRight: edge.right, borderTopLeftRadius: 18, borderBottomLeftRadius: 18 } : { left: 0, right: 0, bottom: 0, maxHeight: height * 0.56, borderTopLeftRadius: 18, borderTopRightRadius: 18 }]} testID="life-sheet">
          <Sheet {...{ sheet, state, pc, act, shut, go, people, navigation, setOutfit, insets, landscape, side }} />
        </View>
      ) : null}
      <PcPrompts navigation={navigation} />
    </View>
  );
}

const Round = ({ icon, label: text, onPress, testID }) => (
  <TouchableOpacity style={s.round} onPress={onPress} testID={testID} accessibilityRole="button" accessibilityLabel={text} activeOpacity={0.8} hitSlop={4}><Ionicons asWritten name={icon} size={20} color="#FFFFFF" /></TouchableOpacity>
);

/** What the one button says. */
function label(n, pc, people) {
  switch (n.kind) {
    case "home": return { icon: "home", label: "Go in", sub: homeOf(pc).name };
    case "out": return { icon: "exit", label: "Go outside" };
    case "place": return { icon: PLACE[n.id].icon, label: PLACE[n.id].name, sub: PLACE[n.id].shop ? "Have a look" : "Go in" };
    case "car": return { icon: CAR[n.id].icon, label: CAR[n.id].bike ? "Ride the bike" : `Drive the ${CAR[n.id].model}` };
    case "getout": return { icon: "walk", label: CAR[n.id].bike ? "Get off" : "Get out" };
    case "pet": return { icon: "paw", label: n.id === "dog" ? "Stroke the dog" : "Stroke the cat" };
    case "person": return { icon: "chatbubble-ellipses", label: `Talk to ${people[n.id]?.name || PERSON[n.id].name}`, sub: PERSON[n.id].role };
    default: { const p = PIECE[n.slot?.piece]; return { icon: "swap-horizontal", label: p ? p.name : "An empty spot", sub: p ? "Use or change" : KINDS[n.slot?.kind] }; }
  }
}

function Sheet({ sheet, state, pc, act, shut, go, people, navigation, setOutfit, insets, landscape }) {
  const place = sheet.kind === "place" || sheet.kind === "go" ? PLACE[sheet.id] : null, who = sheet.kind === "person" ? people[sheet.id] || PERSON[sheet.id] : null, slot = sheet.kind === "slot" ? sheet.slot : null;
  const title = place?.name || who?.name || KINDS[slot], sub = place?.text || who?.role, w = weekOf(state), acts = place ? place.acts : PIECE_ACTS[slot];
  return (
    <>
      <View style={[s.head, landscape && { paddingTop: Math.max(12, insets.top) }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          {sub ? <Text style={s.sub} numberOfLines={2}>{sub}</Text> : null}
        </View>
        <TouchableOpacity onPress={shut} style={s.shut} testID="life-shut" accessibilityLabel="Close" accessibilityRole="button" hitSlop={6}><Ionicons name="close" size={20} color={theme.colors.textPrimary} /></TouchableOpacity>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.body, { paddingBottom: 18 + insets.bottom }]} style={landscape ? { flex: 1 } : null}>
        {sheet.kind === "go" ? <Btn label={sheet.id === "home" ? "Walk from your front door" : "Go there"} icon="walk" testID="life-go" onPress={() => go((v) => (sheet.id === "home" ? v.toStreet() : v.toPlace(sheet.id)))} /> : null}
        {who ? (
          <>
            <Text style={s.line} testID="life-line">{sheet.line}</Text>
            {sheet.counts ? <Effects lines={talkLines(who.fx)} /> : <Text style={P.dim}>{sheet.done ? "You've already had your chat this week." : `${TALKS_A_WEEK} good chats a week is about what you've got in you.`}</Text>}
            <Btn label="See you around" kind="quiet" testID="life-bye" onPress={shut} />
          </>
        ) : null}
        {acts?.length ? (
          <>
            <Text style={P.dim}>{Math.max(0, ACTS_A_WEEK - w.acts)} of {ACTS_A_WEEK} free afternoons left this week.</Text>
            <Afternoons state={state} act={act} ids={acts} />
          </>
        ) : null}
        {place?.drills ? <Btn label="Out on the pitch: your drills" kind="quiet" icon="football" testID="life-drills" onPress={() => navigation.navigate("Main", { screen: "Squad", params: { tab: "training" } })} /> : null}
        {sheet.kind === "place" ? <Shelf shop={place.shop} pc={pc} act={act} setOutfit={setOutfit} shut={shut} /> : null}
        {slot === "wardrobe" ? <WearShop pc={pc} act={act} mine onShow={setOutfit} /> : null}
        {slot === "cabinet" ? <Cabinet pc={pc} /> : null}
        {slot ? <SlotPicker pc={pc} act={act} at={sheet.id} /> : null}
      </ScrollView>
    </>
  );
}
const talkLines = (fx) => [...fxLines(fx), ...(fx.media ? [{ label: "The press", value: "+", good: true }] : []), ...(fx.heart || fx.pro || fx.showman ? [{ label: "Character", value: "+", good: true }] : [])];
function Shelf({ shop, pc, act, setOutfit, shut }) {
  switch (shop) {
    case "car": return <CarShop pc={pc} act={act} />;
    case "paint": return <CarShop pc={pc} act={act} only="mine" />;
    case "wear": return <WearShop pc={pc} act={act} onShow={setOutfit} />;
    case "room": return <FurnitureShop pc={pc} act={act} />;
    case "boots": return <BootShop pc={pc} act={act} />;
    case "pet": return <GoodsShop pc={pc} act={act} />;
    case "big": return <GoodsShop pc={pc} act={act} big />;
    case "home": return <HomeShop pc={pc} act={act} onMoved={shut} />;
    default: return null;
  }
}

const s = trackStyles({
  top: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(12,16,24,0.74)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.3)" },
  chip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 21, minHeight: 42, justifyContent: "center", backgroundColor: "rgba(12,16,24,0.74)" },
  chipText: { fontSize: 13, fontWeight: "900", color: "#FFFFFF" },
  chipSub: { fontSize: 10, fontWeight: "700", color: "#D5DCE8" },
  note: { position: "absolute", alignSelf: "center", maxWidth: "84%", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: "rgba(12,16,24,0.8)" },
  noteText: { fontSize: 12, lineHeight: 16, fontWeight: "700", color: "#FFFFFF", textAlign: "center" },
  sheet: { position: "absolute", backgroundColor: theme.colors.primary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  title: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  sub: { fontSize: 12, lineHeight: 16, color: theme.colors.textSecondary, marginTop: 1 },
  shut: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  body: { paddingHorizontal: 14, paddingTop: 2, gap: 10 },
  line: { fontSize: 15.5, lineHeight: 22, fontStyle: "italic", color: theme.colors.textPrimary },
});
