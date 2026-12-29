/**
 * DreamClub — Career → Contract: the clubs that might want him, what each asks
 * for, and how far he is, for the coming summer and winter windows (pcAim.js).
 * The list can be narrowed to a country and one of its leagues. Clubs in a
 * country that isn't open yet are there with its price (utils/unlocks.js).
 */
import React, { useMemo, useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { TeamBadge } from "../../components/UI";
import { ChipRow, Meter, ordinal, Section } from "../../components/InsightBits";
import { Btn, pcStyles as P } from "../../components/play/bits";
import { aimPlaces, aimState, candidates, clubStrength, suitors, windowFor, windows, withNeeds } from "../../playercareer/pcAim";
import { offerFrom, placeOpen, ROLES } from "../../playercareer/pcAgent";
import { money, overallOf } from "../../playercareer/pcCore";
import { PC } from "../../playercareer/pcReducer";
import UnlockSheet, { PriceTag } from "../../components/UnlockSheet";
import { countryPrice, useUnlocks } from "../../utils/unlocks";

const tone = (t) => ({ good: theme.colors.success, mid: theme.colors.warning })[t] || theme.colors.textTertiary;
const when = (w) => (w.open ? "open now" : `in ${w.weeks} week${w.weeks === 1 ? "" : "s"}`);

/** The checklist for one club and one window. */
export function Needs({ state, club }) {
  const both = windows(state), [win, setWin] = useState(() => windowFor(state, club).id), c = withNeeds(state, club, win), w = both.find((x) => x.id === win), deal = useMemo(() => offerFrom(state, club, "transfer"), [state, club]);
  return (
    <View testID="aim-needs">
      <View style={s.windows}>
        {both.map((x) => (
          <TouchableOpacity key={x.id} testID={`aim-win-${x.id}`} style={[s.window, x.id === win && { borderColor: theme.colors.accent }]} onPress={() => setWin(x.id)} accessibilityState={{ selected: x.id === win }}>
            <Text style={[P.h, { fontSize: 12.5, color: x.id === win ? theme.colors.accent : theme.colors.textPrimary }]}>{x.name} window</Text>
            <Text style={P.dim}>{when(x)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ height: 6 }} />
      {c.needs.map((n) => (
        <View key={n.id} style={{ paddingVertical: 5 }} testID={`need-${n.id}`}>
          <View style={P.across}>
            <Ionicons name={n.met ? "checkmark-circle" : n.icon} size={16} color={n.met ? theme.colors.success : theme.colors.textTertiary} />
            <Text style={[P.p, { flex: 1, color: theme.colors.textPrimary, fontWeight: "700" }]}>{n.label}</Text>
            <Text style={P.dim}>{n.text}</Text>
          </View>
          <View style={{ flexDirection: "row", height: 4, marginTop: 4 }}><Meter value={n.share} height={4} color={n.met ? theme.colors.success : theme.colors.accent} /></View>
        </View>
      ))}
      <Text style={[P.p, { marginTop: 4 }]}>{c.all ? (w.open ? "All done. The offer is on its way: play your next week." : `All done. Stay there until the ${w.name.toLowerCase()} window opens and they'll call.`) : `Have all ${c.needs.length} done when the window is open and they'll make an offer.`}</Text>
      <Text style={[P.dim, { marginTop: 3 }]}>What they'd offer today: about {money(deal.wage)} a week, {ROLES[deal.role].name.toLowerCase()}.</Text>
    </View>
  );
}

/** Why a place has nobody for him: too strong for now, or nothing there that would be a step for him. */
const nobody = (x, name, ovr) => `No club ${/league|liga|serie|division|championship/i.test(name) ? `in the ${name.replace(/^the /i, "")}` : `in ${name}`} is a match for you right now. ${x.lo > ovr ? `They start at strength ${x.lo} and you're ${ovr} overall: come back when you've grown.` : x.hi < ovr - 1 ? `Their best is strength ${x.hi}, and you're ${ovr} overall: it would be a step down.` : "Better form or a few more points of overall changes that."}`;
/** Countries and leagues by name: tap one to look there. */
function Found({ places, find, onPick }) {
  const hits = places.flatMap((x) => [...(x.country.toLowerCase().includes(find) ? [{ key: x.country, text: `${x.flag ? `${x.flag} ` : ""}${x.country}`, n: x.n, w: { country: x.country } }] : []), ...x.leagues.filter((l) => l.name.toLowerCase().includes(find)).map((l) => ({ key: `${x.country}|${l.key}`, text: `${x.flag ? `${x.flag} ` : ""}${l.name}`, sub: x.country, n: l.n, w: { country: x.country, league: l.key } }))]).slice(0, 8);
  if (!hits.length) return <Text style={[P.dim, { paddingVertical: 6 }]}>No country or league by that name.</Text>;
  return hits.map((h) => (
    <TouchableOpacity key={h.key} testID={`aim-hit-${h.key}`} style={s.hit} onPress={() => onPick(h.w)}>
      <Text style={[P.p, { flex: 1 }]} numberOfLines={1}><Text style={P.strong}>{h.text}</Text>{h.sub ? ` · ${h.sub}` : ""}</Text>
      <Text style={P.dim}>{h.n ? `${h.n} club${h.n === 1 ? "" : "s"}` : "nobody yet"}</Text>
    </TouchableOpacity>
  ));
}

export default function DreamClub({ state, act, navigation }) {
  useUnlocks(); // (drawn again when a country opens)
  const [ask, setAsk] = useState(null), shut = (c) => !placeOpen(state, c), openIt = (c, then) => setAsk({ kind: "country", name: c.country, flag: c.flag, then });
  const pc = state.pc, aim = useMemo(() => aimState(state), [state]), [open, setOpen] = useState(false), [pick, setPick] = useState(null), [kind, setKind] = useState("up");
  // (where to look stays as he left it while this screen is open)
  const [where, setWhere] = useState({ country: null, league: null }), [q, setQ] = useState("");
  const any = useMemo(() => (open ? candidates(state) : []), [open, state]), places = useMemo(() => (open ? aimPlaces(state, any) : []), [open, state, any]);
  const land = places.find((x) => x.country === where.country) || null, league = land?.leagues.find((l) => l.key === where.league) || null, find = q.trim().toLowerCase();
  const look = (w) => { setWhere({ country: null, league: null, ...w }); setPick(null); };
  const all = useMemo(() => (open ? suitors(state, { country: land?.country, league: league?.key }, any) : []), [open, state, any, land?.country, league?.key]), home = useMemo(() => clubStrength(state), [state]);
  // A step up, ready to sign, or the lot. (Nothing in a group: the group isn't offered)
  const groups = [["up", "A step up", all.filter((c) => c.strength > home + 1)], ["ready", "Ready now", all.filter((c) => c.all)], ["all", "Everyone", all]].filter((g) => g[2].length), group = groups.find((g) => g[0] === kind) || groups[0], list = group ? group[2] : [], chosen = pick && list.find((c) => String(c.teamId) === String(pick));
  return (
    <Section icon="navigate" title="The club you dream of" right={open ? "Close" : pc.aim ? "Change" : "See who's interested"} onRight={() => { setOpen(!open); setPick(null); }} testID="pc-dream">
      {aim && !open ? (
        <View>
          <View style={[P.across, { marginBottom: 8 }]}>
            <TeamBadge teamName={aim.name} teamColor={aim.color} logoUrl={aim.logo} size={38} />
            <View style={{ flex: 1, minWidth: 0 }}><Text style={P.h} numberOfLines={1}>{aim.name}</Text><Text style={P.dim} numberOfLines={1}>{aim.league} · strength {aim.strength}</Text></View>
            <Text style={[P.h, { color: tone(aim.tone) }]}>{aim.look}</Text>
            <TouchableOpacity testID="aim-clear" onPress={() => act(PC.AIM, { club: null })} hitSlop={8} accessibilityLabel="Stop chasing this club"><Ionicons name="close" size={18} color={theme.colors.textTertiary} /></TouchableOpacity>
          </View>
          <Needs key={String(aim.teamId)} state={state} club={aim} />
          {shut(aim) ? <Btn testID="aim-open-country" small icon="lock-open" label={`Open ${aim.country}, or they can't sign you`} style={{ marginTop: 8 }} onPress={() => openIt(aim)} /> : null}
        </View>
      ) : null}
      {!aim && !open ? <Text style={P.p}>Your agent hears which clubs might want you. Pick one, and you'll see exactly what they need to see before they sign you.</Text> : null}
      {open && places.length > 1 ? (
        <View style={s.where} testID="aim-where">
          <View style={s.find}>
            <Ionicons name="search" size={14} color={theme.colors.textTertiary} />
            <TextInput testID="aim-search" value={q} onChangeText={setQ} placeholder="Find a country or a league" placeholderTextColor={theme.colors.textMuted} style={s.input} autoCorrect={false} />
            {q ? <TouchableOpacity onPress={() => setQ("")} hitSlop={8} accessibilityLabel="Clear the search"><Ionicons name="close-circle" size={16} color={theme.colors.textTertiary} /></TouchableOpacity> : null}
          </View>
          {find ? <Found places={places} find={find} onPick={(w) => { look(w); setQ(""); }} /> : (
            <>
              <ChipRow label="Country" active={land?.country || "any"} onChange={(k) => look({ country: k === "any" ? null : k })} items={[{ key: "any", label: `Anywhere (${any.length})`, testID: "aim-c-any" }, ...places.map((x) => ({ key: x.country, label: `${x.flag ? `${x.flag} ` : ""}${x.country} (${x.n})${shut(x) ? " 🔒" : ""}`, dim: !x.n, testID: `aim-c-${x.country}` }))]} />
              {land && land.leagues.length > 1 ? <ChipRow label="League" active={league?.key || "any"} onChange={(k) => look({ country: land.country, league: k === "any" ? null : k })} items={[{ key: "any", label: `All (${land.n})`, testID: "aim-l-any" }, ...land.leagues.map((x) => ({ key: x.key, label: `${x.name} (${x.n})`, dim: !x.n, testID: `aim-l-${x.key}` }))]} /> : null}
            </>
          )}
        </View>
      ) : null}
      {open && !find && !list.length ? (
        <View testID="aim-empty">
          <Text style={P.p}>{land ? nobody(league || land, league ? league.name : land.country, overallOf(pc)) : "Nobody is asking yet. Play, and play well."}</Text>
          {land ? <Btn testID="aim-anywhere" small kind="quiet" icon="earth" label="Look anywhere" style={{ marginTop: 8, alignSelf: "flex-start" }} onPress={() => look({})} /> : null}
        </View>
      ) : null}
      {open && !find && list.length && groups.length > 1 ? <View style={{ marginBottom: 8 }}><ChipRow items={groups.map(([key, label, l]) => ({ key, label: `${label} (${l.length})` }))} active={group[0]} onChange={(k) => { setKind(k); setPick(null); }} /></View> : null}
      {open && !find ? list.map((c) => {
        const on = chosen === c;
        return (
          <View key={String(c.teamId)} style={[s.club, on && { borderColor: theme.colors.accent }]}>
            <TouchableOpacity testID={`aim-${c.teamId}`} style={P.across} activeOpacity={0.8} onPress={() => setPick(on ? null : c.teamId)}>
              <TeamBadge teamName={c.name} teamColor={c.color} logoUrl={c.logo} size={34} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={P.h} numberOfLines={1}>{c.name}</Text>
                <Text style={P.dim} numberOfLines={1}>{c.flag ? `${c.flag} ` : ""}{c.league}</Text>
                <Text style={P.dim}>{c.position ? `${ordinal(c.position)} · ` : ""}strength {c.strength}</Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ fontSize: 11.5, fontWeight: "900", color: tone(c.tone) }}>{c.look}</Text>
                <Text style={P.dim}>{c.met} of {c.needs.length} done</Text>
                {shut(c) ? <PriceTag coins={countryPrice(c.country)} testID={`aim-price-${c.teamId}`} style={{ marginTop: 3 }} /> : null}
              </View>
            </TouchableOpacity>
            {on ? (
              <View style={{ marginTop: 8 }}>
                <Needs state={state} club={c} />
                <Btn testID="aim-choose" small icon="navigate" label={String(pc.aim?.teamId) === String(c.teamId) ? "This is the one" : shut(c) ? `Open ${c.country} to go for ${c.name}` : `Work towards ${c.name}`} disabled={String(pc.aim?.teamId) === String(c.teamId)} style={{ marginTop: 8 }} onPress={() => { const go = () => { act(PC.AIM, { club: c }); setOpen(false); setPick(null); }; if (shut(c)) openIt(c, go); else go(); }} />
              </View>
            ) : null}
          </View>
        );
      }) : null}
      <UnlockSheet what={ask} onClose={() => setAsk(null)} onDone={(w) => w.then?.()} navigation={navigation} />
    </Section>
  );
}

const s = trackStyles({
  where: { gap: 7, marginBottom: 8 },
  find: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceSecondary },
  input: { flex: 1, minWidth: 0, paddingVertical: 8, fontSize: 13, color: theme.colors.textPrimary, outlineStyle: "none" },
  hit: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: theme.colors.cardBorder },
  windows: { flexDirection: "row", gap: 8 },
  window: { flex: 1, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceTertiary || theme.colors.cardBackground },
  club: { padding: 9, marginBottom: 7, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceSecondary },
});
