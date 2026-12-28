/**
 * CareerScreen — contract and offers, the agent, the numbers, the rivals, what
 * he has won, and his country.
 * params: { tab }
 */
import React, { useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { useGame } from "../../context/GameContext";
import { useScreenSize } from "../../utils/useScreenSize";
import { PlayerFace, TeamBadge } from "../../components/UI";
import { ChipRow, Meter, PillTabs, Section, StatTile, ordinal } from "../../components/InsightBits";
import { Btn, PcHeader, pcStyles as P, rateColor, Row } from "../../components/play/bits";
import { ACHIEVEMENTS, AGENT, AGENTS, PATHS, TIER_STYLE } from "../../playercareer/pcData";
import { careerTotals, form, kindOf, money, myClub, overallOf, seasonLine } from "../../playercareer/pcCore";
import { rivalTable } from "../../playercareer/pcLife";
import { askOdds, ASKS, ROLES, windowOpen } from "../../playercareer/pcAgent";
import { cupGroup, nationStanding, nationTie } from "../../playercareer/pcNation";
import { canRetire, legacyOf, PC } from "../../playercareer/pcReducer";
import { nationFlag } from "../../utils/customSquad";
import { ChallengeCard, EnergyPill } from "../../components/play/PcCards";
import DreamClub from "./DreamClub";
import ProgressView, { Records } from "./ProgressView";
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
      <PillTabs active={tab} onChange={setTab} tabs={[{ key: "contract", label: "Contract", badge: n || null }, { key: "stats", label: "Stats" }, { key: "rivals", label: "Rivals" }, { key: "honours", label: "Honours" }, { key: "country", label: "Country" }]} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={P.body} keyboardShouldPersistTaps="handled">
        {tab === "contract" ? <Contract state={state} dispatch={dispatch} act={act} /> : null}
        {tab === "stats" ? <Stats state={state} start={route?.params?.view} /> : null}
        {tab === "rivals" ? <Rivals state={state} act={act} /> : null}
        {tab === "honours" ? <Honours state={state} /> : null}
        {tab === "country" ? <Country state={state} act={act} navigation={navigation} /> : null}
      </ScrollView>
    </View>
  );
}

// ── Contract, offers, agent ──────────────────────────────────────────────────
function Contract({ state, dispatch, act }) {
  const pc = state.pc, c = pc.contract, club = myClub(state), move = useMove(state, dispatch), { split } = useScreenSize();
  const open = windowOpen(state), left = (c?.until || 0) - state.currentSeason;
  const ask = (kind, title, text) => (pc.request === kind ? act(PC.REQUEST, { kind: null }) : Alert.alert(title, text, [{ text: "Not now", style: "cancel" }, { text: "Do it", onPress: () => act(PC.REQUEST, { kind }) }]));
  const deal = (
    <Section icon="document-text" title={pc.loan ? `Your contract (${pc.loan.from.name})` : "Your contract"} right={ROLES[c?.role]?.name} testID="pc-contract">
      <View style={{ flexDirection: "row", gap: 6 }}>
        <StatTile value={money(c?.wage)} label="a week" />
        <StatTile value={left <= 0 ? "This season" : `${left + 1} seasons`} label={`until S${c?.until}`} color={left <= 0 ? theme.colors.warning : undefined} />
        <StatTile value={money(c?.goalBonus)} label="a goal" />
        {c?.release ? <StatTile value={money(c.release)} label="release" /> : null}
      </View>
      <Extras c={c} />
      <Text style={[P.dim, { marginTop: 6 }]}>{ROLES[c?.role]?.text}.</Text>
      {pc.loan ? <Text style={[P.p, { marginTop: 6 }]}>On loan at {club?.name} until the summer.</Text> : pc.mustSign ? null : (
        <View style={[P.wrap, { marginTop: 10 }]}>
          <Btn testID="req-renew" small kind={pc.request === "renew" ? "main" : "quiet"} label={pc.request === "renew" ? "New deal: asked" : "Ask for a new deal"} icon="create" onPress={() => act(PC.REQUEST, { kind: pc.request === "renew" ? null : "renew" })} />
          <Btn testID="req-loan" small kind={pc.request === "loan" ? "main" : "quiet"} label={pc.request === "loan" ? "Loan: asked" : "Ask to go on loan"} icon="swap-horizontal" onPress={() => act(PC.REQUEST, { kind: pc.request === "loan" ? null : "loan" })} />
          <Btn testID="req-transfer" small kind={pc.request === "transfer" ? "danger" : "quiet"} label={pc.request === "transfer" ? "Withdraw request" : "Transfer request"} icon="exit" onPress={() => ask("transfer", "Hand in a transfer request?", "Clubs will hear that you're available. The manager and the fans will hear it too.")} />
        </View>
      )}
    </Section>
  );
  const offers = (
    <Section icon="mail-open" title={pc.mustSign ? "Out of contract: pick your next club" : "Offers"} right={open ? "Window open" : "Window closed"} testID="pc-offers">
      {!(pc.offers || []).length ? <Text style={P.p}>{open ? "Nothing on the table this week. Play well and the phone rings." : "Clubs can only move for you while the transfer window is open."}</Text> : null}
      {(pc.offers || []).map((o) => <Offer key={o.id} o={o} state={state} act={act} move={move} />)}
    </Section>
  );
  const agent = <Agent state={state} act={act} />;
  const aim = <DreamClub state={state} act={act} />;
  return split ? <View style={{ flexDirection: "row", gap: 12 }}><View style={{ flex: 1, gap: 12 }}>{deal}{offers}</View><View style={{ flex: 1, gap: 12 }}>{agent}{aim}</View></View> : <>{deal}{offers}{agent}{aim}</>;
}
/** The small print: what else is paid, and what a promotion or relegation does. */
function Extras({ c }) {
  const list = [c?.appBonus && `${money(c.appBonus)} a match`, c?.assistBonus && `${money(c.assistBonus)} an assist`, c?.cleanBonus && `${money(c.cleanBonus)} a clean sheet`, c?.up && `+${Math.round(c.up * 100)}% if promoted`, c?.down && `−${Math.round(c.down * 100)}% if relegated`].filter(Boolean);
  return list.length ? <Text style={[P.dim, { marginTop: 6 }]}>Also: {list.join(", ")}.</Text> : null;
}
const KIND = { transfer: "Transfer", loan: "Loan", renew: "New deal", free: "Free transfer" };
export function Offer({ o, state, act, move }) {
  const [talk, setTalk] = useState(false), pc = state.pc, odds = askOdds(state, o);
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
        <StatTile value={money(o.goalBonus)} label="a goal" />
      </View>
      <Extras c={o} />
      {o.release ? <Text style={[P.dim, { marginTop: 4 }]}>Release clause: {money(o.release)}</Text> : null}
      {o.said ? <Text style={[P.p, { marginTop: 6, fontWeight: "800", color: o.last?.ok ? theme.colors.success : theme.colors.warning }]}>{o.said}</Text> : null}
      {o.dead ? null : (
        <>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            {pc.mustSign ? null : <Btn testID={`refuse-${o.teamId}`} small kind="quiet" label="No thanks" style={{ flex: 1 }} onPress={() => act(PC.REFUSE, { id: o.id })} />}
            {o.kind === "loan" ? null : <Btn testID={`talk-${o.teamId}`} small kind="quiet" label={talk ? "Close" : "Negotiate"} icon="chatbubbles" style={{ flex: 1 }} onPress={() => setTalk(!talk)} />}
            <Btn testID={`sign-${o.teamId}`} small label={move.busy === o.id ? "Signing…" : "Sign"} icon="create" style={{ flex: 1 }} disabled={!!move.busy} onPress={sign} />
          </View>
          {talk ? (
            <View style={{ marginTop: 8 }}>
              <Text style={P.dim}>Your agent puts the chance of a yes at {Math.round(odds * 100)}%. {o.tries >= 2 ? "Push once more and they may walk away." : "Every ask makes the next one harder."}</Text>
              <View style={[P.wrap, { marginTop: 6 }]}>
                {ASKS.filter((a) => (a.id !== "role" || o.role !== "star") && (a.id !== "release" || !o.release) && (a.id !== "signing" || o.signing)).map((a) => <Btn key={a.id} testID={`ask-${a.id}`} small kind="quiet" icon={a.icon} label={a.label} onPress={() => act(PC.HAGGLE, { id: o.id, what: a.id })} />)}
              </View>
            </View>
          ) : null}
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
function Figures({ state }) {
  const pc = state.pc, t = careerTotals(state), l = seasonLine(state), gk = pc.role === "GK";
  return (
    <>
      <Section icon="stats-chart" title={`Season ${state.currentSeason}`} right={`Form ${form(pc).toFixed(1)}`}>
        <View style={P.wrap}>
          {[["Matches", l.apps], ["Goals", l.goals], ["Assists", l.assists], ["Clean sheets", l.cleanSheets], gk ? ["Saves", l.saves] : null, ["Best on pitch", l.motm], ["Minutes", l.minutes], ["Yellow", l.yellow], ["Red", l.red], ["Rating", l.rating ? l.rating.toFixed(2) : "–"]].filter(Boolean).map(([k, v]) => <StatTile key={k} value={v} label={k} />)}
        </View>
      </Section>
      <Section icon="infinite" title="Career">
        <View style={P.wrap}>
          {[["Matches", t.apps], ["Goals", t.goals], ["Assists", t.assists], ["Clean sheets", t.cleanSheets], ["Hat-tricks", t.hats], ["Best on pitch", t.motm], ["Trophies", t.trophies], ["Caps", t.caps], ["Earned", money(pc.earned || 0)]].map(([k, v]) => <StatTile key={k} value={v} label={k} />)}
        </View>
      </Section>
      {(pc.seasons || []).length ? (
        <Section icon="calendar" title="Season by season">
          {pc.seasons.map((r) => (
            <View key={r.season} style={[P.across, { paddingVertical: 6 }]}>
              <TeamBadge teamName={r.club} teamColor={r.color} logoUrl={r.logo} size={28} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={P.h} numberOfLines={1}>S{r.season} · {r.club}{r.loan ? " (loan)" : ""}</Text>
                <Text style={P.dim} numberOfLines={1}>{r.line.apps} matches · {gk ? `${r.line.cleanSheets} clean sheets` : `${r.line.goals} goals · ${r.line.assists} assists`} · {r.ovr} overall</Text>
                {(r.honours || []).length ? <Text style={[P.dim, { color: theme.colors.gold }]} numberOfLines={2}>{r.honours.map((h) => h.short || h.name).join(", ")}</Text> : null}
              </View>
              <Text style={{ fontSize: 13, fontWeight: "900", color: r.line.rating ? rateColor(r.line.rating) : theme.colors.textTertiary }}>{r.line.rating ? r.line.rating.toFixed(2) : "–"}</Text>
            </View>
          ))}
        </Section>
      ) : null}
      <Section icon="trail-sign" title="Clubs">
        {(pc.clubs || []).map((c, i) => (
          <View key={i} style={[P.across, { paddingVertical: 5 }]}>
            <TeamBadge teamName={c.name} teamColor={c.color} logoUrl={c.logo} size={28} />
            <Text style={[P.p, { flex: 1 }]} numberOfLines={1}><Text style={P.strong}>{c.name}</Text>{c.loan ? " (loan)" : ""}</Text>
            <Text style={P.dim}>S{c.from}{c.to ? c.to !== c.from ? `–${c.to}` : "" : "–"}{c.fee ? ` · ${money(c.fee)}` : ""}</Text>
          </View>
        ))}
      </Section>
      {(pc.log || []).length ? <Section icon="list" title="Recent matches">{pc.log.slice(0, 20).map((x) => <LogRow key={x.id} l={x} />)}</Section> : null}
    </>
  );
}

// ── Rivals ───────────────────────────────────────────────────────────────────
function Rivals({ state, act }) {
  const pc = state.pc, list = useMemo(() => rivalTable(state).filter((r) => r.player), [state]), def = ["GK", "CB", "FB", "CDM"].includes(kindOf(pc));
  const cols = [["Matches", "apps"], ...(kindOf(pc) === "GK" ? [] : [["Goals", "goals"], ["Assists", "assists"]]), ...(def ? [["Clean sheets", "cleanSheets"]] : []), ["Man of the match", "motm"], ["Rating", "rating"]];
  return (
    <>
      <ChallengeCard state={state} act={act} />
      {list.map((r) => (
        <Section key={r.rival.kind} icon={r.rival.kind === "club" ? "shirt" : "newspaper"} title={r.rival.kind === "club" ? "Your place in the team" : "Your name in the papers"} right={`${r.rival.wins || 0}-${r.rival.losses || 0} in seasons`} testID={`rival-${r.rival.kind}`}>
          <View style={[P.across, { justifyContent: "space-between", marginBottom: 6 }]}>
            <Side id={pc.heroId} name={pc.short} sub={`${overallOf(pc)}`} />
            <Text style={{ fontSize: 13, fontWeight: "900", color: r.lead >= 0 ? theme.colors.success : theme.colors.error }}>{r.lead >= 0 ? "You lead" : "He leads"}</Text>
            <Side id={r.player.id} name={r.player.name} sub={`${r.player.overall} · ${r.team.name}`} />
          </View>
          {cols.map(([label, k]) => {
            const a = r.mine[k] || 0, b = r.theirs[k] || 0, f = (v) => (k === "rating" ? (v ? v.toFixed(2) : "–") : v);
            return (
              <View key={k} style={[P.across, { paddingVertical: 3 }]}>
                <Text style={[s.duel, a > b && { color: theme.colors.success }]}>{f(a)}</Text>
                <Text style={[P.dim, { flex: 1, textAlign: "center" }]}>{label}</Text>
                <Text style={[s.duel, b > a && { color: theme.colors.error }]}>{f(b)}</Text>
              </View>
            );
          })}
        </Section>
      ))}
      {!list.length ? <Text style={P.p}>Nobody is measured against you yet. That changes once the season gets going.</Text> : null}
      <Text style={P.dim}>Finish three seasons ahead of a rival and the argument is over: followers, XP and a new name to chase.</Text>
      {(pc.pastRivals || []).length ? <Section icon="time" title="Old rivalries">{pc.pastRivals.slice().reverse().map((r, i) => <Row key={i} title={r.name} text={`${r.teamName} · ${r.wins || 0} won, ${r.losses || 0} lost`} right={r.beaten ? "Seen off" : ""} />)}</Section> : null}
    </>
  );
}
const Side = ({ id, name, sub }) => (
  <View style={{ alignItems: "center", width: "34%" }}>
    <PlayerFace playerId={id} name={name} size={46} />
    <Text style={[P.h, { marginTop: 3 }]} numberOfLines={1}>{name}</Text>
    <Text style={P.dim} numberOfLines={1}>{sub}</Text>
  </View>
);

// ── Honours, achievements, the end ───────────────────────────────────────────
function Honours({ state }) {
  const { dispatch } = useGame(), pc = state.pc, leg = legacyOf(state), have = pc.achieved || {}, [show, setShow] = useState("open");
  const list = ACHIEVEMENTS.filter((a) => (show === "done" ? have[a.id] : show === "open" ? !have[a.id] : true));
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
      <Section icon="medal" title="Achievements" right={`${Object.keys(have).length} / ${ACHIEVEMENTS.length}`}>
        <ChipRow items={[{ key: "open", label: "To do" }, { key: "done", label: "Done" }, { key: "all", label: "All" }]} active={show} onChange={setShow} />
        {list.map((a) => <Row key={a.id} icon={have[a.id] ? "medal" : "medal-outline"} color={TIER_STYLE[a.tier].color} title={a.name} text={a.text} right={have[a.id] ? `S${have[a.id].s}` : `${TIER_STYLE[a.tier].coins} coins`} />)}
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
  const pc = state.pc, st = nationStanding(state), n = pc.nation || {}, tie = nationTie(state), group = pc.cup ? cupGroup(pc.cup) : null;
  const name = (id) => pc.cup?.entrants.find((e) => e.id === id)?.name || id;
  return (
    <>
      <Section icon="flag" title={`${nationFlag(pc.nationality)} ${pc.nationality}`} right={st.called ? "In the squad" : "Not called up"} testID="pc-country">
        <View style={{ flexDirection: "row", gap: 6 }}>
          <StatTile value={n.caps || 0} label="Caps" /><StatTile value={n.goals || 0} label="Goals" /><StatTile value={n.assists || 0} label="Assists" /><StatTile value={n.won || 0} label="Cups won" />
        </View>
        {st.nation ? <Text style={[P.p, { marginTop: 8 }]}>{st.called ? st.starter ? "The coach builds the team around players like you." : "You're in the squad, not yet in the eleven." : `The coach looks for players of about ${Math.ceil(st.need)} overall. You're at ${overallOf(pc)}: form helps too.`}</Text> : <Text style={[P.p, { marginTop: 8 }]}>Your country has no team in this game's internationals.</Text>}
        <Text style={[P.dim, { marginTop: 4 }]}>Squads are named in four breaks a season and before each summer tournament.</Text>
      </Section>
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
  duel: { width: 56, textAlign: "center", fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
});
