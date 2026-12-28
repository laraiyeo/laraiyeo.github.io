/**
 * LifeScreen — life off the pitch: free afternoons, the house, the shop, the
 * boots, the sponsors, and who he's becoming.
 * params: { tab }
 */
import React, { useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { ChipRow, Meter, PillTabs, Section, StatTile } from "../../components/InsightBits";
import { Btn, Effects, PcHeader, pcStyles as P, Row } from "../../components/play/bits";
import { ACTIVITIES, ATTR_LABEL, BOOTS, HOMES, ORIGIN, SHOP, TRAITS, TRAIT_IDS } from "../../playercareer/pcData";
import { People, EnergyPill } from "../../components/play/PcCards";
import { wantState } from "../../playercareer/pcPeople";
import { careerTotals, count, mainTrait, money, myPlayer } from "../../playercareer/pcCore";
import { ACTS_A_WEEK, activityBlock, comforts, homeCost, homeOf, weekOf } from "../../playercareer/pcLife";
import { MAX_SPONSORS } from "../../playercareer/pcAgent";
import { PC } from "../../playercareer/pcReducer";
import { Post } from "./HubScreen";

const FX = [["energy", "Energy"], ["mood", "Morale"], ["manager", "Manager"], ["team", "Team"], ["xp", "XP"]];
const fxLines = (fx) => [
  ...FX.filter(([k]) => fx[k]).map(([k, l]) => ({ label: l, value: `${fx[k] > 0 ? "+" : ""}${fx[k]}`, good: fx[k] > 0 })),
  ...(fx.fans ? [{ label: "Followers", value: "+", good: true }] : []), ...(fx.pay ? [{ label: "Paid", value: "+", good: true }] : []), ...(fx.edge ? [{ label: "Next match", value: "sharper", good: true }] : []),
];

export default function LifeScreen({ navigation, route }) {
  const { state, dispatch } = useGame(), pc = state.pc, { split } = useScreenSize();
  const [tab, setTab] = useState(route?.params?.tab || "week");
  useEffect(() => {
    if (route?.params?.tab) setTab(route.params.tab);
  }, [route?.params]);
  if (!pc || pc.retired) return <View style={P.screen} />;
  const act = (type, payload = {}) => dispatch({ type, payload });
  return (
    <View style={P.screen} testID="pc-life">
      <PcHeader title="Life" sub={`${money(pc.cash)} · ${count(pc.followers)} followers`} navigation={navigation} right={<EnergyPill state={state} />} />
      <PillTabs active={tab} onChange={setTab} tabs={[{ key: "week", label: "Week" }, { key: "home", label: "Home" }, { key: "shop", label: "Shop" }, { key: "sponsors", label: "Deals", badge: (pc.sponsorOffers || []).length || null }, { key: "people", label: "People" }, { key: "persona", label: "You" }]} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={P.body}>
        {tab === "week" ? <Week state={state} act={act} /> : null}
        {tab === "home" ? <Home pc={pc} act={act} /> : null}
        {tab === "shop" ? <Shop pc={pc} act={act} /> : null}
        {tab === "sponsors" ? <Sponsors pc={pc} act={act} totals={careerTotals(state)} /> : null}
        {tab === "people" ? <People state={state} split={split} /> : null}
        {tab === "persona" ? <Persona pc={pc} /> : null}
      </ScrollView>
    </View>
  );
}

function Week({ state, act }) {
  const w = weekOf(state), left = Math.max(0, ACTS_A_WEEK - w.acts), { split } = useScreenSize(), me = myPlayer(state);
  return (
    <>
      <View style={P.card}>
        <Text style={P.h}>{left} of {ACTS_A_WEEK} free afternoons left</Text>
        <Text style={[P.p, { marginTop: 3 }]}>What you do with them shapes who you become, and how fresh you are on Saturday. Energy {me?.fitness ?? 100}, morale {me?.morale ?? 75}.</Text>
      </View>
      <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12 } : { gap: 12 }}>
        {ACTIVITIES.map((a) => {
          const no = activityBlock(state, a);
          return (
            <View key={a.id} style={[P.card, { paddingVertical: 6 }, split && { width: "48.5%", flexGrow: 1 }]}>
              <Row icon={a.icon} title={a.name} text={a.text} right={<Btn testID={`act-${a.id}`} small label={a.cost ? money(a.cost) : "Go"} disabled={!!no} onPress={() => act(PC.ACTIVITY, { id: a.id })} />}>
                <Effects lines={fxLines(a.fx)} />
                {no && no !== "No free afternoons left this week" ? <Text style={[P.dim, { marginTop: 3, color: theme.colors.warning }]}>{no}</Text> : null}
              </Row>
            </View>
          );
        })}
      </View>
    </>
  );
}

function Home({ pc, act }) {
  const mine = homeOf(pc), c = comforts(pc), at = HOMES.indexOf(mine);
  return (
    <>
      <Section icon={mine.icon} title={mine.name} testID="pc-home">
        <Text style={P.p}>{mine.text}</Text>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
          <StatTile value={`+${Math.round(c.energy * 0.6)}`} label="Energy a week" /><StatTile value={`+${Math.round(c.mood)}`} label="Usual morale" /><StatTile value={`+${c.gym * 5}%`} label="Drill XP" /><StatTile value={`×${c.fame.toFixed(2)}`} label="Fame" />
        </View>
        {pc.goods.length ? <Text style={[P.dim, { marginTop: 8 }]}>In and around the house: {pc.goods.map((id) => SHOP.find((g) => g.id === id)?.name).filter(Boolean).join(", ")}.</Text> : null}
      </Section>
      <Section icon="key" title="Move up">
        {HOMES.slice(at + 1).map((h) => {
          const cost = homeCost(pc, h);
          return <Row key={h.id} icon={h.icon} title={h.name} text={`${h.text} Energy +${h.energy}, morale +${h.mood}${h.gym ? ", home gym" : ""}.`} lines={3} right={<Btn testID={`home-${h.id}`} small label={money(cost)} disabled={pc.cash < cost} onPress={() => Alert.alert(`Move to the ${h.name.toLowerCase()}?`, `${money(cost)}${mine.price ? " after selling your old place" : ""}.`, [{ text: "Stay put", style: "cancel" }, { text: "Move", onPress: () => act(PC.HOME, { id: h.id }) }])} />} />;
        })}
        {at === HOMES.length - 1 ? <Text style={P.p}>There is nothing bigger to buy.</Text> : null}
      </Section>
    </>
  );
}

const SHELVES = [{ key: "boots", label: "Boots" }, { key: "car", label: "Wheels" }, { key: "wear", label: "Style" }, { key: "room", label: "House" }, { key: "pet", label: "Animals" }];
function Shop({ pc, act }) {
  const [shelf, setShelf] = useState("boots");
  return (
    <>
      <ChipRow items={SHELVES} active={shelf} onChange={setShelf} />
      {shelf === "boots" ? (
        <Section icon="footsteps" title="Boots">
          {BOOTS.map((b) => {
            const on = pc.boots === b.id, own = pc.bootsOwned.includes(b.id), locked = b.need === "bootdeal" && !pc.sponsors.some((x) => x.boots);
            const what = b.bonus ? Object.entries(b.bonus).map(([k, v]) => `${ATTR_LABEL[k]} +${v}`).join(", ") : "No bonus";
            return <Row key={b.id} icon={b.icon} color={b.color === "#1F2937" ? theme.colors.textSecondary : b.color} title={b.name} text={`${what}. ${locked ? "Comes with a boot deal." : b.text}`} lines={3} right={on ? <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} /> : <Btn testID={`boots-${b.id}`} small kind={own ? "quiet" : "main"} label={own ? "Wear" : locked ? "Locked" : money(b.price)} disabled={locked || (!own && pc.cash < b.price)} onPress={() => act(PC.BOOTS, { id: b.id })} />} />;
          })}
        </Section>
      ) : (
        <Section icon="bag-handle" title={SHELVES.find((x) => x.key === shelf).label}>
          {SHOP.filter((g) => g.type === shelf).map((g) => {
            const own = pc.goods.includes(g.id), does = [g.mood && `morale +${g.mood}`, g.energy && `energy +${g.energy} a week`, g.fame && `fame +${Math.round((g.fame - 1) * 100)}%`, g.heal && "quicker recovery"].filter(Boolean).join(", ");
            return <Row key={g.id} icon={g.icon} title={g.name} text={`${g.text}${does ? ` ${does[0].toUpperCase()}${does.slice(1)}.` : ""}`} lines={3} right={own ? <Btn testID={`sell-${g.id}`} small kind="quiet" label={`Sell ${money(g.price / 2)}`} onPress={() => act(PC.SELL, { id: g.id })} /> : <Btn testID={`buy-${g.id}`} small label={money(g.price)} disabled={pc.cash < g.price} onPress={() => act(PC.BUY, { id: g.id })} />} />;
          })}
        </Section>
      )}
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
