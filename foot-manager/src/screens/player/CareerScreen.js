/**
 * CareerScreen — contract and offers, the agent, the numbers, the rivals, the
 * award races, what he has won, and his country.
 * params: { tab }
 */
import React, { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { devOn } from "../../utils/developer";
import { TeamBadge } from "../../components/UI";
import { ChipRow, Meter, Section, StatTile, ordinal } from "../../components/InsightBits";
import { Btn, PcHeader, pcStyles as P, PcTabs, rateColor, Row } from "../../components/play/bits";
import { ACHIEVEMENTS, AGENT, AGENTS, clausePack, figuresFor, figureWord, isFor, PATHS, TIER_STYLE } from "../../playercareer/pcData";
import { careerTotals, form, kindOf, money, myClub, overallOf, seasonLine } from "../../playercareer/pcCore";
import { ROLES, windowOpen } from "../../playercareer/pcAgent";
import { windows } from "../../playercareer/pcAim";
import { requestBlock, TERM } from "../../playercareer/pcContract";
import { spanOf, spellsOf } from "../../playercareer/pcSpells";
import { seasonXp } from "../../playercareer/pcXp";
import { cupGroup, nationStanding, nationTie } from "../../playercareer/pcNation";
import { canRetire, legacyOf, PC } from "../../playercareer/pcReducer";
import { nationFlag } from "../../utils/customSquad";
import { EnergyPill } from "../../components/play/PcCards";
import AwardRaces from "./AwardRaces";
import { clauseLine, Clauses, Renewal, Talks } from "./ContractView";
import DreamClub from "./DreamClub";
import ProgressView, { Records } from "./ProgressView";
import RivalsView from "./RivalsView";
import PickCard from "./PickCard";
import { LogRow } from "./HubScreen";
import { useMove } from "./useMove";

export default function CareerScreen({ navigation, route }) {
  const { state, dispatch } = useGame(), pc = state.pc;
  const [tab, setTab] = useState(route?.params?.tab || "contract");
  useEffect(() => {
    if (route?.params?.tab) setTab(route.params.tab);
  }, [route?.params]);
  if (!pc || pc.retired) return <View style={P.screen} />;
  const act = (type, payload = {}) => dispatch({ type, payload });
  const n = (pc.offers || []).filter((o) => !o.dead).length;
  return (
    <View style={P.screen} testID="pc-career">
      <PcHeader title="Career" sub={`${myClub(state)?.name}${pc.loan ? ` · on loan from ${pc.loan.from.name}` : ""}`} navigation={navigation} right={<EnergyPill state={state} />} />
      <PcTabs active={tab} onChange={setTab} tabs={[{ key: "contract", label: "Contract", badge: n || null }, { key: "stats", label: "Stats" }, { key: "rivals", label: "Rivals" }, { key: "honours", label: "Awards" }, { key: "country", label: "Country" }]} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={P.under} keyboardShouldPersistTaps="handled">
        {tab === "contract" ? <Contract state={state} dispatch={dispatch} act={act} navigation={navigation} /> : null}
        {tab === "stats" ? <Stats state={state} start={route?.params?.view} /> : null}
        {tab === "rivals" ? <RivalsView state={state} act={act} /> : null}
        {tab === "honours" ? <Awards state={state} navigation={navigation} start={route?.params?.tab === "honours" ? "cabinet" : "races"} /> : null}
        {tab === "country" ? <Country state={state} act={act} navigation={navigation} /> : null}
      </ScrollView>
    </View>
  );
}

// ── Contract, offers, agent ──────────────────────────────────────────────────
function Contract({ state, dispatch, act, navigation }) {
  const pc = state.pc, c = pc.contract, club = myClub(state), move = useMove(state, dispatch), { split } = useScreenSize();
  const open = windowOpen(state), left = (c?.until || 0) - state.currentSeason;
  // (the bonus his position lives on: a goal for a striker, a clean sheet for a keeper)
  const main = Object.keys(clausePack(kindOf(pc), 0)).find((k) => c?.[k] > 0);
  const ask = (kind, title, text) => (pc.request === kind ? act(PC.REQUEST, { kind: null }) : Alert.alert(title, text, [{ text: "Not now", style: "cancel" }, { text: "Do it", onPress: () => act(PC.REQUEST, { kind }) }]));
  // What he can't ask for yet says how long it takes on the button (taking a request back always works)
  const wait = { renew: requestBlock(state, "renew"), loan: requestBlock(state, "loan"), transfer: requestBlock(state, "transfer") };
  const word = (kind, on, off) => (pc.request === kind ? on : wait[kind] ? `${off} · ${wait[kind].short.toLowerCase()}` : off), shut = (kind) => pc.request !== kind && !!wait[kind];
  const deal = (
    <Section icon="document-text" title={pc.loan ? `Your contract (${pc.loan.from.name})` : "Your contract"} right={ROLES[c?.role]?.name} testID="pc-contract">
      <View style={{ flexDirection: "row", gap: 6 }}>
        <StatTile value={money(c?.wage)} label="a week" />
        <StatTile value={left <= 0 ? "This season" : `${left + 1} seasons`} label={`until S${c?.until}`} color={left <= 0 ? theme.colors.warning : undefined} />
        {main ? <StatTile value={money(c[main])} label={TERM[main].per} /> : null}
        {c?.release ? <StatTile value={money(c.release)} label="release" /> : null}
      </View>
      <Text style={[P.dim, { marginTop: 6 }]}>{ROLES[c?.role]?.text}.</Text>
      {pc.loan ? <Text style={[P.p, { marginTop: 6 }]}>On loan at {club?.name} until the summer.</Text> : pc.mustSign ? null : (
        <View style={[P.wrap, { marginTop: 10 }]}>
          <Btn testID="req-renew" small kind={pc.request === "renew" ? "main" : "quiet"} label={word("renew", "New deal: asked", "New deal")} disabled={shut("renew")} icon="create" onPress={() => act(PC.REQUEST, { kind: pc.request === "renew" ? null : "renew" })} />
          <Btn testID="req-loan" small kind={pc.request === "loan" ? "main" : "quiet"} label={word("loan", "Loan: asked", "Ask to go on loan")} disabled={shut("loan")} icon="swap-horizontal" onPress={() => act(PC.REQUEST, { kind: pc.request === "loan" ? null : "loan" })} />
          <Btn testID="req-transfer" small kind={pc.request === "transfer" ? "danger" : "quiet"} label={word("transfer", "Withdraw request", "Transfer request")} disabled={shut("transfer")} icon="exit" onPress={() => ask("transfer", "Hand in a transfer request?", "Clubs will hear that you're available. The manager and the fans will hear it too.")} />
        </View>
      )}
      {pc.loan || pc.mustSign ? null : [shut("transfer") && wait.transfer, shut("renew") && wait.renew].filter(Boolean).map((b) => <Text key={b.id} testID={`wait-${b.id}`} style={[P.dim, { marginTop: 7 }]}>{b.text}</Text>)}
    </Section>
  );
  const offers = (
    <Section icon="mail-open" title={pc.mustSign ? "Out of contract: pick your next club" : "Offers"} right={open ? "Window open" : `${weeksWord(windows(state)[0].weeks)} until the next window\nWindow closed`} testID="pc-offers">
      {!(pc.offers || []).length ? <Text style={P.p}>{open ? "Nothing on the table this week. Play well and the phone rings." : "Clubs can only move for you while the transfer window is open."}</Text> : null}
      {(pc.offers || []).map((o) => <Offer key={o.id} o={o} state={state} act={act} move={move} />)}
    </Section>
  );
  const agent = <Agent state={state} act={act} />;
  const aim = <DreamClub state={state} act={act} navigation={navigation} />, renew = <Renewal state={state} />, clauses = <Clauses state={state} />;
  // (an offer waiting for an answer comes before the small print)
  const first = (pc.offers || []).length > 0;
  return split ? <View style={{ flexDirection: "row", gap: 12 }}><View style={{ flex: 1, gap: 12 }}>{deal}{offers}{clauses}</View><View style={{ flex: 1, gap: 12 }}>{renew}{agent}{aim}</View></View> : first ? <>{deal}{offers}{renew}{clauses}{agent}{aim}</> : <>{deal}{renew}{clauses}{offers}{agent}{aim}</>;
}
const weeksWord = (n) => `${n} week${n === 1 ? "" : "s"}`;
const KIND = { transfer: "Transfer", loan: "Loan", renew: "New deal", free: "Free transfer" };
export function Offer({ o, state, act, move }) {
  const [talk, setTalk] = useState(false), pc = state.pc, small = clauseLine(o);
  const sign = () => {
    const go = () => move.sign(o);
    if (o.kind === "renew") return go();
    return Alert.alert(`Sign for ${o.name}?`, `${KIND[o.kind]} · ${money(o.wage)} a week${o.years ? ` · ${o.years} year${o.years === 1 ? "" : "s"}` : ""}. You leave ${myClub(state)?.name}${o.kind === "loan" ? " until the summer" : ""}.`, [{ text: "Think about it", style: "cancel" }, { text: "Sign", onPress: go }]);
  };
  return (
    <View style={[s.offer, o.dead && { opacity: 0.5 }]} testID={`offer-${o.teamId}`}>
      <View style={P.across}>
        <TeamBadge teamName={o.name} teamColor={o.color} logoUrl={o.logo} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={P.h} numberOfLines={1}>{o.name}{o.dream ? " · your dream" : ""}</Text>
          <Text style={P.dim} numberOfLines={1}>{KIND[o.kind]} · {o.league}{o.position ? ` · ${ordinal(o.position)}` : ""} · strength {o.strength}</Text>
        </View>
        {o.fee ? <Text style={P.dim}>fee {money(o.fee)}</Text> : null}
      </View>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
        <StatTile value={money(o.wage)} label="a week" />
        {o.years ? <StatTile value={`${o.years} yr`} label="contract" /> : null}
        <StatTile value={ROLES[o.role].name.replace(" player", "")} label="role" />
        {o.signing ? <StatTile value={money(o.signing)} label="signing" /> : null}
      </View>
      {small ? <Text style={[P.dim, { marginTop: 6 }]}>{small}</Text> : null}
      {o.release ? <Text style={[P.dim, { marginTop: 4 }]}>Release clause: {money(o.release)}</Text> : null}
      {o.said ? <Text style={[P.p, { marginTop: 6, fontWeight: "800", color: o.last?.ok ? theme.colors.success : theme.colors.warning }]}>{o.said}</Text> : null}
      {o.dead ? null : (
        <>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            {pc.mustSign ? null : <Btn testID={`refuse-${o.teamId}`} small kind="quiet" label="No thanks" style={{ flex: 1 }} onPress={() => act(PC.REFUSE, { id: o.id })} />}
            {o.kind === "loan" ? null : <Btn testID={`talk-${o.teamId}`} small kind="quiet" label={talk ? "Close" : "Negotiate"} style={{ flex: 1 }} onPress={() => setTalk(!talk)} />}
            <Btn testID={`sign-${o.teamId}`} small label={move.busy === o.id ? "Signing…" : "Sign"} icon="create" style={{ flex: 1 }} disabled={!!move.busy} onPress={sign} />
          </View>
          {talk && o.kind !== "loan" ? <Talks state={state} o={o} act={(id, terms) => act(PC.HAGGLE, { id, terms })} /> : null}
        </>
      )}
    </View>
  );
}
function Agent({ state, act }) {
  const pc = state.pc, a = AGENT[pc.agent], [open, setOpen] = useState(false), ovr = overallOf(pc);
  return (
    <Section icon="briefcase" title="Your agent" right={open ? "Close" : "Change"} onRight={() => setOpen(!open)}>
      <Row icon="person-circle" title={`${a.name} · ${a.title}`} text={a.text} right={`${Math.round(a.cut * 100)}%`} />
      <Text style={P.dim}>Reaches clubs up to strength {a.reach >= 99 ? "any" : a.reach}. Sponsor deals ×{a.sponsor.toFixed(2)}.</Text>
      {open ? AGENTS.filter((x) => x.id !== pc.agent).map((x) => {
        const why = ovr < x.need ? `Takes on players from ${x.need} overall` : pc.cash < x.fee ? `Costs ${money(x.fee)}` : null;
        return <Row key={x.id} icon="person" title={`${x.name} · ${x.title}`} text={why || x.text} lines={3} disabled={!!why} right={<Btn testID={`agent-${x.id}`} small label={x.fee ? money(x.fee) : "Free"} disabled={!!why} onPress={() => act(PC.AGENT, { id: x.id })} />} />;
      }) : null}
    </Section>
  );
}

// ── Numbers ──────────────────────────────────────────────────────────────────
function Stats({ state, start }) {
  const [view, setView] = useState(start || "charts"), { split } = useScreenSize();
  useEffect(() => {
    if (start) setView(start);
  }, [start]);
  const views = <View><ChipRow items={[{ key: "charts", label: "Progress" }, { key: "numbers", label: "Numbers" }, { key: "records", label: "Records" }]} active={view} onChange={setView} /></View>;
  return (
    <>
      {view === "charts" ? null : views}
      {view === "charts" ? <ProgressView state={state} split={split} views={views} /> : view === "records" ? <Records pc={state.pc} /> : <Figures state={state} />}
    </>
  );
}
/** One club's part of a season: badge, matches, the two figures his position lives on, rating. */
function SpellRow({ club, line, title, kind, more, color, small }) {
  return (
    <View style={[P.across, { paddingVertical: small ? 4 : 6 }]}>
      <TeamBadge teamName={club.name} teamColor={club.color} logoUrl={club.logo} size={small ? 22 : 28} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={small ? [P.p, P.strong] : P.h} numberOfLines={1}>{title}</Text>
        <Text style={P.dim} numberOfLines={1}>{line.apps} match{line.apps === 1 ? "" : "es"} · {figuresFor(kind, 4).filter(([k]) => line[k] != null).slice(0, 2).map(([k]) => figureWord(k, line[k])).join(" · ")}{more ? ` · ${more}` : ""}</Text>
      </View>
      <Text style={{ fontSize: 13, fontWeight: "900", color: line.rating ? rateColor(line.rating) : color || theme.colors.textTertiary }}>{line.rating ? line.rating.toFixed(2) : "–"}</Text>
    </View>
  );
}
/** Where his XP came from, season by season, and what each medal was worth. */
function XpHistory({ pc }) {
  const list = Object.keys(pc.xpBook || {}).map(Number).sort((a, b) => b - a).map((season) => ({ season, ...seasonXp(pc, season) })).filter((x) => x.total), [open, setOpen] = useState(null);
  if (!list.length) return null;
  const now = open ?? list[0].season;
  return (
    <Section icon="trending-up" title="XP by season" testID="pc-xp">
      {list.map((x) => (
        <View key={x.season} style={{ paddingVertical: 3 }}>
          <TouchableOpacity testID={`xp-${x.season}`} style={[P.across, { paddingVertical: 4 }]} activeOpacity={0.8} onPress={() => setOpen(now === x.season ? 0 : x.season)}>
            <Text style={[P.h, { flex: 1 }]}>Season {x.season}{x.since ? <Text style={P.dim}> since week {x.since}</Text> : null}</Text>
            <Text style={P.strong}>{x.total.toLocaleString("en-US")} XP</Text>
            <Ionicons name={now === x.season ? "chevron-up" : "chevron-down"} size={14} color={theme.colors.textTertiary} />
          </TouchableOpacity>
          {now === x.season ? (
            <>
              {x.parts.map(([label, n]) => <View key={label} style={[P.across, { paddingVertical: 2 }]}><Text style={[P.p, { flex: 1 }]}>{label}</Text><Text style={P.p}>{n.toLocaleString("en-US")}</Text></View>)}
              {x.honours.map((h, i) => <View key={i} style={[P.across, { paddingVertical: 2, paddingLeft: 10 }]}><Ionicons name="trophy" size={11} color={theme.colors.gold} /><Text style={[P.dim, { flex: 1 }]} numberOfLines={1}>{h.name}</Text><Text style={P.dim}>+{h.xp}</Text></View>)}
            </>
          ) : null}
        </View>
      ))}
    </Section>
  );
}
function Figures({ state }) {
  const pc = state.pc, t = careerTotals(state), l = seasonLine(state), kind = kindOf(pc), own = figuresFor(kind), here = spellsOf(state);
  return (
    <>
      <Section icon="stats-chart" title={`Season ${state.currentSeason}`} right={`Form ${form(pc).toFixed(1)}`}>
        <View style={P.wrap}>
          {[["Matches", l.apps], ...own.map(([k, label]) => [label, l[k] || 0]), ["Best on pitch", l.motm], ["Minutes", l.minutes], ["Yellow", l.yellow], ["Red", l.red], ["Rating", l.rating ? l.rating.toFixed(2) : "–"]].map(([k, v]) => <StatTile key={k} value={v} label={k} />)}
        </View>
        {here.length > 1 ? <View style={{ marginTop: 6 }} testID="season-clubs"><Text style={P.dim}>The whole season, both clubs together. Of that:</Text>{[...here].reverse().map((x, i) => <SpellRow key={i} small club={x.club} line={x.line} kind={kind} title={`${x.club.name}${x.club.loan ? " (loan)" : ""}`} />)}</View> : null}
      </Section>
      <Section icon="infinite" title="Career">
        <View style={P.wrap}>
          {[["Matches", t.apps], ...own.map(([k, label]) => [label, t[k] || 0]), ...(isFor("field", kind) && (t.hats || ["W", "ST", "CAM"].includes(kind)) ? [["Hat-tricks", t.hats]] : []), ["Best on pitch", t.motm], ["Trophies", t.trophies], ["Caps", t.caps], ["Earned", money(pc.earned || 0)]].map(([k, v]) => <StatTile key={k} value={v} label={k} />)}
        </View>
      </Section>
      {(pc.seasons || []).length ? (
        <Section icon="calendar" title="Season by season">
          {pc.seasons.map((r) => {
            // (each club of the season with its own numbers; the season's sum under them)
            const list = spellsOf(state, r.season).reverse();
            return (
              <View key={r.season} style={{ paddingVertical: 2 }} testID={`season-${r.season}`}>
                {list.length > 1 ? list.map((x, i) => <SpellRow key={i} club={x.club} line={x.line} kind={kind} title={`S${r.season} · ${x.club.name}${x.club.loan ? " (loan)" : ""}`} more={i ? "" : `${r.ovr} overall`} />) : <SpellRow club={{ name: r.club, color: r.color, logo: r.logo }} line={r.line} kind={kind} title={`S${r.season} · ${r.club}${r.loan ? " (loan)" : ""}`} more={`${r.ovr} overall`} />}
                {list.length > 1 ? <Text style={[P.dim, { paddingLeft: 38 }]}>Together: {r.line.apps} matches · {figuresFor(kind, 4).filter(([k]) => r.line[k] != null).slice(0, 2).map(([k]) => figureWord(k, r.line[k])).join(" · ")}{r.line.rating ? ` · ${r.line.rating.toFixed(2)}` : ""}</Text> : null}
                {(r.honours || []).length ? <Text style={[P.dim, { color: theme.colors.gold, paddingLeft: 38 }]} numberOfLines={2}>{r.honours.map((h) => h.short || h.name || h).join(", ")}</Text> : null}
              </View>
            );
          })}
        </Section>
      ) : null}
      <XpHistory pc={pc} />
      <Section icon="trail-sign" title="Clubs" testID="pc-clubs">
        {(pc.clubs || []).map((c, i) => (
          <View key={i} style={[P.across, { paddingVertical: 5 }]}>
            <TeamBadge teamName={c.name} teamColor={c.color} logoUrl={c.logo} size={28} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={P.p} numberOfLines={1}><Text style={P.strong}>{c.name}</Text>{c.loan ? " (loan)" : ""}</Text>
              <Text style={P.dim}>{spanOf(c)}</Text>
            </View>
            {c.fee ? <Text style={P.dim}>{money(c.fee)}</Text> : null}
          </View>
        ))}
      </Section>
      {(pc.log || []).length ? <Section icon="list" title="Recent matches">{pc.log.slice(0, 5).map((x) => <LogRow key={x.id} l={x} kind={kind} />)}</Section> : null}
    </>
  );
}

// ── Honours, achievements, the end ───────────────────────────────────────────
/** The races of this season, and what's in the cabinet already. */
function Awards({ state, navigation, start }) {
  const [view, setView] = useState(start);
  return (
    <>
      <View><ChipRow items={[{ key: "races", label: "Award races" }, { key: "cabinet", label: "Honours and legacy" }]} active={view} onChange={setView} /></View>
      {view === "races" ? <AwardRaces state={state} navigation={navigation} /> : <Honours state={state} />}
    </>
  );
}
function Honours({ state }) {
  const { dispatch } = useGame(), pc = state.pc, leg = legacyOf(state), have = pc.achieved || {}, all = ACHIEVEMENTS.filter((a) => have[a.id] || isFor(a.who, kindOf(pc))), [show, setShow] = useState("open");
  const list = all.filter((a) => (show === "done" ? have[a.id] : show === "open" ? !have[a.id] : true));
  const hon = [...(pc.honours || [])].sort((a, b) => b.season - a.season);
  return (
    <>
      <Section icon="podium" title="Legacy" right={leg.title}>
        <View style={{ flexDirection: "row", height: 9 }}><Meter value={leg.score / 100} height={9} color={theme.colors.gold} /></View>
        <Text style={[P.dim, { marginTop: 5 }]}>{leg.score} / 100: how you would be remembered if you stopped today.</Text>
        {canRetire(state) ? <Retire dispatch={dispatch} pc={pc} /> : <Text style={[P.dim, { marginTop: 5 }]}>You can hang up the boots from the age of 33.</Text>}
      </Section>
      <Section icon="trophy" title="Honours" right={`${hon.length}`}>
        {hon.length ? hon.map((h) => <Row key={h.key} icon={h.kind === "trophy" ? "trophy" : "ribbon"} color={/^#[0-9a-f]{6}$/i.test(h.color || "") ? h.color : theme.colors.gold} title={h.name} text={`Season ${h.season}${h.club ? ` · ${h.club}` : ""}`} />) : <Text style={P.p}>The cabinet is empty, for now.</Text>}
      </Section>
      <Section icon="medal" title="Achievements" right={`${Object.keys(have).length} / ${all.length}`}>
        <ChipRow items={[{ key: "open", label: "To do" }, { key: "done", label: "Done" }, { key: "all", label: "All" }]} active={show} onChange={setShow} />
        {list.map((a) => <Row key={a.id} icon={have[a.id] ? "medal" : "medal-outline"} color={TIER_STYLE[a.tier].color} title={a.name} text={a.text} right={have[a.id] ? `S${have[a.id].s}` : devOn(state) ? "" : `${TIER_STYLE[a.tier].coins} coins`} />)}
      </Section>
    </>
  );
}
export function Retire({ dispatch, pc, open: start = false }) {
  const [open, setOpen] = useState(start);
  if (!open) return <Btn testID="retire-open" small kind="danger" icon="hand-right" label="Retire" style={{ marginTop: 10, alignSelf: "flex-start" }} onPress={() => setOpen(true)} />;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={P.h}>What comes after?</Text>
      {PATHS.map((p) => {
        const poor = p.need && pc.cash < p.need;
        return <Row key={p.id} testID={`path-${p.id}`} icon={p.icon} title={p.name} text={poor ? `Needs ${money(p.need)} in the bank` : p.text} lines={3} chevron disabled={!!poor} onPress={() => Alert.alert(`${p.name}?`, "This ends your playing days. There's no way back.", [{ text: "Not yet", style: "cancel" }, { text: "Retire", style: "destructive", onPress: () => dispatch({ type: PC.RETIRE, payload: { path: p.id } }) }])} />;
      })}
    </View>
  );
}

// ── His country ──────────────────────────────────────────────────────────────
function Country({ state, act, navigation }) {
  const pc = state.pc, st = nationStanding(state), n = pc.nation || {}, tie = nationTie(state), group = pc.cup ? cupGroup(pc.cup) : null, mine = { ...n.line, goals: n.goals || 0, assists: n.assists || 0 };
  const name = (id) => pc.cup?.entrants.find((e) => e.id === id)?.name || id;
  return (
    <>
      <Section icon="flag" title={`${nationFlag(pc.nationality)} ${pc.nationality}`} right={(n.pick?.s === state.currentSeason ? n.pick.called : st.called) ? "In the squad" : "Not called up"} testID="pc-country">
        <View style={{ flexDirection: "row", gap: 6 }}>
          <StatTile value={n.caps || 0} label="Caps" />{figuresFor(kindOf(pc), 2).map(([k, label]) => <StatTile key={k} value={mine[k] || 0} label={label} />)}<StatTile value={n.won || 0} label="Cups won" />
        </View>
        <Text style={[P.dim, { marginTop: 6 }]} testID="country-more">{figuresFor(kindOf(pc)).slice(2).map(([k]) => figureWord(k, mine[k] || 0)).join(" · ")}</Text>
        {st.nation ? <Text style={[P.p, { marginTop: 8 }]}>{st.called ? st.starter ? "The coach builds the team around players like you." : "You're in the squad, not yet in the eleven." : `The coach looks for players of about ${Math.ceil(st.need)} overall. You're at ${overallOf(pc)}: form helps too.`}</Text> : <Text style={[P.p, { marginTop: 8 }]}>Your country has no team in this game's internationals.</Text>}
        <Text style={[P.dim, { marginTop: 4 }]}>Squads are named in four breaks a season and before each summer tournament.</Text>
      </Section>
      <PickCard nation={n} />
      {tie ? (
        <Section icon="football" title={tie.title}>
          <Text style={P.p}>{tie.sub}</Text>
          <Text style={P.dim}>{tie.day.why}</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <Btn testID="nation-skip" small kind="quiet" label="Let it play" icon="play-forward" style={{ flex: 1 }} onPress={() => act(PC.NATION_SKIP)} />
            <Btn testID="nation-play" small label="Play" icon="football" style={{ flex: 1 }} onPress={() => navigation.navigate("MatchDay", { nation: true })} />
          </View>
        </Section>
      ) : null}
      {pc.cup ? (
        <Section icon="trophy" title={pc.cup.name}>
          {group ? (
            <>
              <Text style={P.dim}>Group {group.letter}</Text>
              {(group.table || []).map((r, i) => <View key={r.id ?? r.teamId ?? i} style={[P.across, { paddingVertical: 4 }]}><Text style={P.dim}>{i + 1}</Text><Text style={[P.p, { flex: 1 }, (r.id ?? r.teamId) === pc.cup.userId && P.strong]}>{name(r.id ?? r.teamId)}</Text><Text style={P.dim}>{r.played ?? r.p ?? 0} played</Text><Text style={P.strong}>{r.points ?? r.pts ?? 0}</Text></View>)}
            </>
          ) : null}
          {pc.cup.matches.filter((m) => m.played && (m.homeTeam === pc.cup.userId || m.awayTeam === pc.cup.userId)).map((m) => <Text key={m.id} style={[P.p, { paddingVertical: 2 }]}>{m.stage === "ko" ? m.round : "Group"}: {name(m.homeTeam)} {m.homeScore}-{m.awayScore} {name(m.awayTeam)}{m.shootout ? ` (${m.shootout.home}-${m.shootout.away} pens)` : ""}</Text>)}
        </Section>
      ) : null}
    </>
  );
}

const s = trackStyles({
  offer: { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
});
