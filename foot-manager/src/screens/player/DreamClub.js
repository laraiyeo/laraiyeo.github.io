/**
 * DreamClub — Career → Contract: the clubs that might want him, what each asks
 * for, and how far he is, for the coming summer and winter windows (pcAim.js).
 */
import React, { useMemo, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { TeamBadge } from "../../components/UI";
import { ChipRow, Meter, ordinal, Section } from "../../components/InsightBits";
import { Btn, pcStyles as P } from "../../components/play/bits";
import { aimState, clubStrength, suitors, windowFor, windows, withNeeds } from "../../playercareer/pcAim";
import { offerFrom, ROLES } from "../../playercareer/pcAgent";
import { money } from "../../playercareer/pcCore";
import { PC } from "../../playercareer/pcReducer";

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

export default function DreamClub({ state, act }) {
  const pc = state.pc, aim = useMemo(() => aimState(state), [state]), [open, setOpen] = useState(false), [pick, setPick] = useState(null), [kind, setKind] = useState("up");
  const all = useMemo(() => (open ? suitors(state) : []), [open, state]), home = useMemo(() => clubStrength(state), [state]);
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
        </View>
      ) : null}
      {!aim && !open ? <Text style={P.p}>Your agent hears which clubs might want you. Pick one, and you'll see exactly what they need to see before they sign you.</Text> : null}
      {open && !list.length ? <Text style={P.p}>Nobody is asking yet. Play, and play well.</Text> : null}
      {open && list.length ? <View style={{ marginBottom: 8 }}><ChipRow items={groups.map(([key, label, l]) => ({ key, label: `${label} (${l.length})` }))} active={group[0]} onChange={(k) => { setKind(k); setPick(null); }} /></View> : null}
      {open ? list.map((c) => {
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
              </View>
            </TouchableOpacity>
            {on ? (
              <View style={{ marginTop: 8 }}>
                <Needs state={state} club={c} />
                <Btn testID="aim-choose" small icon="navigate" label={String(pc.aim?.teamId) === String(c.teamId) ? "This is the one" : `Work towards ${c.name}`} disabled={String(pc.aim?.teamId) === String(c.teamId)} style={{ marginTop: 8 }} onPress={() => { act(PC.AIM, { club: c }); setOpen(false); setPick(null); }} />
              </View>
            ) : null}
          </View>
        );
      }) : null}
    </Section>
  );
}

const s = trackStyles({
  windows: { flexDirection: "row", gap: 8 },
  window: { flex: 1, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceTertiary || theme.colors.cardBackground },
  club: { padding: 9, marginBottom: 7, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surfaceSecondary },
});
