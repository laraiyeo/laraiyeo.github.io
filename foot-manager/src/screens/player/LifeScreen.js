/**
 * LifeScreen — life off the pitch: his neighbourhood in 3D (walk around in it:
 * LifeWorldScreen), free afternoons, the house and the wardrobe, the shops,
 * the sponsors, and who he's becoming. Every list works without 3D as well.
 * params: { tab, shelf }
 */
import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { ChipRow, Meter, Section, StatTile } from "../../components/InsightBits";
import { Btn, PcHeader, pcStyles as P, PcTabs, Row } from "../../components/play/bits";
import { useShowing } from "../../components/life3d/GlStage";
import LifeStage from "../../components/life3d/LifeStage";
import LookStage from "../../components/life3d/LookStage";
import { Afternoons, BootShop, Cabinet, CarShop, Furnish, FurnitureShop, GoodsShop, HomeShop, useLifeWorld, WearShop } from "../../components/life3d/LifeShops";
import { world3DReady } from "../../components/world3d/glView";
import { bodyLook } from "../../components/world3d/cast";
import { ORIGIN, SHOP, TRAITS, TRAIT_IDS } from "../../playercareer/pcData";
import { carTitle, PLACE } from "../../playercareer/lifeData";
import { baysOf } from "../../playercareer/lifeTown";
import { carsOf, cosyOf, cosyWord, styleOf, styleWord, wearing } from "../../playercareer/lifeState";
import { People, EnergyPill } from "../../components/play/PcCards";
import { wantState } from "../../playercareer/pcPeople";
import { careerTotals, count, mainTrait, money, myPlayer } from "../../playercareer/pcCore";
import { ACTS_A_WEEK, comforts, homeOf, weekOf } from "../../playercareer/pcLife";
import { MAX_SPONSORS } from "../../playercareer/pcAgent";
import { PC } from "../../playercareer/pcReducer";
import { Post } from "./HubScreen";

export default function LifeScreen({ navigation, route }) {
  const { state, dispatch } = useGame(), pc = state.pc, { split } = useScreenSize();
  const [tab, setTab] = useState(route?.params?.tab || "week"), [held, setHeld] = useState(false);
  useEffect(() => {
    if (route?.params?.tab) setTab(route.params.tab);
  }, [route?.params]);
  if (!pc || pc.retired) return <View style={P.screen} />;
  const act = (type, payload = {}) => dispatch({ type, payload });
  return (
    <View style={P.screen} testID="pc-life">
      <PcHeader title="Life" sub={`${money(pc.cash)} · ${count(pc.followers)} followers`} navigation={navigation} right={<EnergyPill state={state} />} />
      <PcTabs active={tab} onChange={setTab} tabs={[{ key: "week", label: "Week" }, { key: "home", label: "Home" }, { key: "shop", label: "Shop" }, { key: "sponsors", label: "Deals", badge: (pc.sponsorOffers || []).length || null }, { key: "people", label: "People" }, { key: "persona", label: "You" }]} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={P.under} scrollEnabled={!held}>
        {tab === "week" ? <Town state={state} navigation={navigation} onGesture={setHeld} /> : null}
        {tab === "week" ? <Week state={state} act={act} /> : null}
        {tab === "home" ? <Home state={state} act={act} /> : null}
        {tab === "shop" ? <Shop pc={pc} act={act} first={route?.params?.shelf} /> : null}
        {tab === "sponsors" ? <Sponsors pc={pc} act={act} totals={careerTotals(state)} /> : null}
        {tab === "people" ? <People state={state} split={split} /> : null}
        {tab === "persona" ? <Persona pc={pc} /> : null}
      </ScrollView>
    </View>
  );
}

const TIMES = [["sunny", "Day", 0], ["partly-sunny", "Dusk", 0.5], ["moon", "Night", 1]];
/** His neighbourhood from above, and the way down into it. */
function Town({ state, navigation, onGesture }) {
  const pc = state.pc, world = useLifeWorld(state), [hour, setHour] = useState(0), [off, setOff] = useState(false), [pick, setPick] = useState(null), { focused } = useShowing(), { compact, height } = useScreenSize();
  const fail = useCallback(() => setOff(true), []);
  if (off || !world3DReady()) return null;
  const h = compact ? Math.max(210, height * 0.62) : 300, t = TIMES[hour], at = pick && PLACE[pick], cars = carsOf(pc);
  return (
    <View style={[P.card, { padding: 0, overflow: "hidden" }]} testID="pc-town">
      <View style={{ height: h, backgroundColor: hour === 2 ? "#0E1424" : "#BFD9EA" }}>
        {/* (another screen on top: the canvas goes, and comes back with him) */}
        {focused ? <LifeStage world={world} time={t[2]} mode="map" onPick={setPick} onFail={fail} onGesture={onGesture} testID="life-map-card" /> : null}
        <TouchableOpacity style={s.hour} onPress={() => setHour((hour + 1) % TIMES.length)} testID="town-time" accessibilityRole="button" accessibilityLabel={`Time of day: ${t[1]}`}><Ionicons asWritten name={t[0]} size={17} color="#FFFFFF" /></TouchableOpacity>
        <Text asWritten style={s.hint} pointerEvents="none">Drag to move, pinch to zoom, twist to turn</Text>
      </View>
      <View style={[P.across, { padding: 12 }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={P.h} numberOfLines={1}>{at ? at.name : "Your neighbourhood"}</Text>
          <Text style={P.dim} numberOfLines={2}>{at ? at.text : `${homeOf(pc).name}${cars.length ? `, ${carTitle(cars[0])} outside` : ""}. Tap a place, or go for a walk.`}</Text>
        </View>
        <Btn testID="walk-around" small icon="walk" label={at && pick !== "home" ? "Go there" : "Walk around"} onPress={() => navigation.navigate("LifeWorld", at ? { at: pick } : undefined)} />
      </View>
    </View>
  );
}

function Week({ state, act }) {
  const w = weekOf(state), left = Math.max(0, ACTS_A_WEEK - w.acts), { split } = useScreenSize(), me = myPlayer(state);
  return (
    <>
      <View style={P.card}>
        <Text style={P.h}>{left} of {ACTS_A_WEEK} free afternoons left</Text>
        <Text style={[P.p, { marginTop: 3 }]}>What you do with them shapes who you become, and how fresh you are on Saturday. Energy {me?.fitness ?? 100}, morale {me?.morale ?? 75}. Pick one here, or walk there.</Text>
      </View>
      <Afternoons state={state} act={act} split={split} where />
    </>
  );
}

const HOUSE = [{ key: "house", label: "House" }, { key: "rooms", label: "Rooms" }, { key: "wear", label: "Wardrobe" }, { key: "cabinet", label: "Cabinet" }, { key: "move", label: "Move" }];
function Home({ state, act }) {
  const pc = state.pc, mine = homeOf(pc), c = comforts(pc), [part, setPart] = useState("house"), cosy = cosyOf(pc), cars = carsOf(pc).filter((x) => !x.bike), bays = baysOf(pc.home).length;
  const others = pc.goods.filter((id) => SHOP.find((g) => g.id === id && !["car", "wear"].includes(g.type)) || ["yacht", "jet"].includes(id));
  return (
    <>
      <ChipRow items={HOUSE} active={part} onChange={setPart} />
      {part === "house" ? (
        <Section icon={mine.icon} title={mine.name} right={cosyWord(cosy.share)} testID="pc-home">
          <Text style={P.p}>{mine.text}</Text>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
            <StatTile value={`+${Math.round(c.energy * 0.6)}`} label="Energy a week" /><StatTile value={`+${Math.round(c.mood)}`} label="Usual morale" /><StatTile value={`+${c.gym * 5}%`} label="Drill XP" /><StatTile value={`×${c.fame.toFixed(2)}`} label="Fame" />
          </View>
          <View style={{ marginTop: 10 }}>
            <View style={P.across}><Text style={[P.p, { flex: 1 }]}>Comfort</Text><Text style={P.dim}>{Math.round(cosy.share * 100)}%</Text></View>
            <View style={{ flexDirection: "row", height: 6, marginTop: 4 }}><Meter value={cosy.share} height={6} /></View>
            <Text style={[P.dim, { marginTop: 5 }]}>A well furnished home lifts your usual morale by up to 2 and your weekly energy by up to 1.5.</Text>
          </View>
          <Row icon="car-sport" title={cars.length ? cars.map(carTitle).join(", ") : "No car yet"} text={cars.length > bays ? `Room for ${bays} on the drive: the dearest stand outside` : "On the drive"} lines={3} />
          <Row icon="shirt" title={styleWord(styleOf(wearing(pc)))} text="What people say about your clothes" />
          {others.length ? <Row icon="cube" title={others.map((id) => SHOP.find((g) => g.id === id)?.name).filter(Boolean).join(", ")} text="In and around the house" /> : null}
        </Section>
      ) : null}
      {part === "rooms" ? <Furnish pc={pc} act={act} /> : null}
      {part === "wear" ? <Dressing state={state} act={act} mine /> : null}
      {part === "cabinet" ? <Cabinet pc={pc} /> : null}
      {part === "move" ? <HomeShop pc={pc} act={act} /> : null}
    </>
  );
}
/** The clothes list with him beside it, turning. */
function Dressing({ state, act, mine }) {
  const pc = state.pc, [on, setOn] = useState(null), [show, setShow] = useState(() => ({ outfit: wearing(pc), look: bodyLook(pc.heroId, myPlayer(state)) }));
  useEffect(() => { if (on) setShow({ outfit: on, look: bodyLook(pc.heroId, myPlayer(state)) }); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <LookStage show={show} height={270} testID="wardrobe-look" />
      <WearShop pc={pc} act={act} mine={mine} onShow={setOn} />
    </>
  );
}
function Garage({ pc, act }) {
  const [show, setShow] = useState(null);
  return (
    <>
      {show ? <LookStage show={show} height={190} testID="garage-look" /> : null}
      <CarShop pc={pc} act={act} onShow={setShow} />
    </>
  );
}

const SHELVES = [{ key: "boots", label: "Boots" }, { key: "car", label: "Wheels" }, { key: "wear", label: "Clothes" }, { key: "room", label: "Furniture" }, { key: "pet", label: "Animals" }, { key: "big", label: "Toys" }];
function Shop({ pc, act, first }) {
  const { state } = useGame(), [shelf, setShelf] = useState(first || "boots");
  return (
    <>
      <ChipRow items={SHELVES} active={shelf} onChange={setShelf} />
      {shelf === "boots" ? <BootShop pc={pc} act={act} /> : null}
      {shelf === "car" ? <Garage pc={pc} act={act} /> : null}
      {shelf === "wear" ? <Dressing state={state} act={act} /> : null}
      {shelf === "room" ? <FurnitureShop pc={pc} act={act} /> : null}
      {shelf === "pet" ? <GoodsShop pc={pc} act={act} /> : null}
      {shelf === "big" ? <GoodsShop pc={pc} act={act} big /> : null}
    </>
  );
}

function Sponsors({ pc, act, totals }) {
  const i = pc.income, full = pc.sponsors.length >= MAX_SPONSORS;
  return (
    <>
      <Section icon="cash" title="Money in" right={money(pc.cash)}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <StatTile value={money(i?.wage ?? pc.contract?.wage)} label="Wage a week" /><StatTile value={money((pc.sponsors || []).reduce((a, x) => a + x.pay, 0))} label="Sponsors a week" /><StatTile value={money(i?.agent || 0)} label="Agent's cut" /><StatTile value={money(pc.earned || 0)} label="Career" />
        </View>
      </Section>
      {(pc.sponsorOffers || []).length ? (
        <Section icon="megaphone" title="Offers" testID="sponsor-offers">
          {full ? <Text style={P.p}>You already have {MAX_SPONSORS} deals. One has to run out first.</Text> : null}
          {pc.sponsorOffers.map((o) => (
            <View key={o.id}>
              <Row icon={o.icon} title={o.name} text={`${money(o.pay)} a week for ${o.weeks} weeks${o.boots ? ", and your own signature boot" : ""}`} />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Btn testID={`sp-no-${o.id}`} small kind="quiet" label="Not for me" style={{ flex: 1 }} onPress={() => act(PC.SPONSOR, { id: o.id, yes: false })} />
                <Btn testID={`sp-yes-${o.id}`} small label="Sign" style={{ flex: 1 }} disabled={full} onPress={() => act(PC.SPONSOR, { id: o.id, yes: true })} />
              </View>
            </View>
          ))}
        </Section>
      ) : null}
      <Section icon="ribbon" title="Running deals" right={`${pc.sponsors.length} / ${MAX_SPONSORS}`}>
        {pc.sponsors.length ? pc.sponsors.map((x) => {
          const w = wantState(x, totals);
          return (
            <Row key={x.id} icon={x.icon} title={x.name} text={`${x.weeks} week${x.weeks === 1 ? "" : "s"} to go`} right={money(x.pay)}>
              {w ? (
                <View style={{ marginTop: 4 }}>
                  <Text style={P.dim}>{w.paid ? `Bonus paid: ${w.text}` : `${money(w.pay)} extra for ${w.text}: ${count(w.v)} so far`}</Text>
                  <View style={{ flexDirection: "row", height: 4, marginTop: 3 }}><Meter value={w.share} height={4} color={w.paid ? theme.colors.success : theme.colors.accent} /></View>
                </View>
              ) : null}
            </Row>
          );
        }) : <Text style={P.p}>No deals yet. More followers bring bigger names, and a better agent brings better money.</Text>}
      </Section>
    </>
  );
}

function Persona({ pc }) {
  const main = mainTrait(pc), o = ORIGIN[pc.origin];
  return (
    <>
      <Section icon="person" title="Personality" right={TRAITS[main].name} testID="pc-persona">
        {TRAIT_IDS.map((id) => (
          <View key={id} style={{ paddingVertical: 5 }}>
            <View style={P.across}><Ionicons name={TRAITS[id].icon} size={14} color={TRAITS[id].color} /><Text style={[P.h, { flex: 1 }]}>{TRAITS[id].name}</Text><Text style={P.dim}>{Math.round(pc.traits[id])}</Text></View>
            <View style={{ flexDirection: "row", height: 6, marginVertical: 4 }}><Meter value={pc.traits[id] / 100} height={6} color={TRAITS[id].color} /></View>
            <Text style={P.dim}>{TRAITS[id].text}</Text>
          </View>
        ))}
      </Section>
      {o ? <Section icon={o.icon} title={o.name}><Text style={P.p}>{o.text}</Text></Section> : null}
      <Section icon="chatbubbles" title="Your feed" right={`${count(pc.followers)} followers`}>
        {(pc.feed || []).slice(0, 30).map((f) => <Post key={f.n} f={f} />)}
      </Section>
    </>
  );
}

const s = trackStyles({
  hour: { position: "absolute", right: 10, top: 10, width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(12,16,24,0.72)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.3)" },
  hint: { position: "absolute", left: 10, bottom: 8, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, overflow: "hidden", backgroundColor: "rgba(12,16,24,0.66)", fontSize: 10, fontWeight: "800", color: "#FFFFFF" },
});
