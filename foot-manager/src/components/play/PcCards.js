/** The player career's cards that more than one screen shows: energy, injury, challenge, relationships, badges. */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { Meter, Section } from "../InsightBits";
import { Btn, Gauge, pcStyles as P, share } from "./bits";
import { ATTR_LABEL, BADGE_ATTRS } from "../../playercareer/pcData";
import { growthOf, money, myPlayer, overallOf } from "../../playercareer/pcCore";
import { badgeAdd, badgeList, dayOf, sharpOf, sharpWord, todayOf } from "../../playercareer/pcGrowth";
import { challengeState, clinicCost, injuryOptions, levelWord, relations } from "../../playercareer/pcPeople";
import { PC } from "../../playercareer/pcReducer";
import { BADGE_LEVELS } from "../../utils/badgeSystem";

/** What's left in his legs, for the headers. */
export function EnergyPill({ state, value }) {
  const v = Math.round(value ?? myPlayer(state)?.fitness ?? 100), c = share(v / 100);
  return (
    <View style={s.pill} testID="pc-energy" accessibilityLabel={`Energy ${v} of 100`}>
      <Ionicons name={v >= 66 ? "battery-full" : v >= 35 ? "battery-half" : "battery-dead"} size={15} color={c} />
      <Text style={s.pillText}>{v}</Text>
    </View>
  );
}

const signed = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;
/** How he is, and how good that makes him today. */
export function Condition({ state }) {
  const me = myPlayer(state), day = dayOf(state), base = overallOf(state.pc), now = todayOf(state), g = growthOf(state.pc), sh = sharpOf(state.pc);
  return (
    <Section icon="body" title="How you are" right={now === base ? `${base} on the day` : `${now} on the day (${now > base ? "+" : "−"}${Math.abs(now - base)})`} testID="pc-condition">
      <Gauge icon="flash" label="Energy" value={me?.fitness ?? 100} />
      <Gauge icon="happy" label="Morale" value={me?.morale ?? 75} />
      <Gauge icon="fitness" label="Sharpness" value={sh} />
      <View style={[P.wrap, { marginTop: 6 }]}>
        {day.parts.filter((p) => Math.abs(p.v) >= 0.1).map((p) => <Text key={p.id} style={P.dim}><Text style={[P.strong, { color: p.v > 0 ? theme.colors.success : theme.colors.error }]}>{signed(p.v)}</Text> {p.label.toLowerCase()} ({p.why.toLowerCase()})</Text>)}
      </View>
      <Text style={[P.dim, { marginTop: 4 }]}>{sharpWord(sh)}. {g.name}: {g.text}</Text>
      {me?.suspended > 0 ? <Text style={[P.p, { color: theme.colors.error, marginTop: 4 }]}>Suspended for {me.suspended} match{me.suspended === 1 ? "" : "es"}</Text> : null}
    </Section>
  );
}

export function InjuryCard({ state, act }) {
  const o = injuryOptions(state);
  if (!o) return null;
  return (
    <Section icon="medkit" iconColor={theme.colors.error} title={o.type} right={`${o.out} match${o.out === 1 ? "" : "es"} out`} testID="pc-injury">
      <Text style={P.p}>Let it heal, see a specialist, or have it strapped and play: slower for four weeks, and three times as likely to go again.</Text>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
        <Btn testID="injury-clinic" small kind="quiet" icon="medkit" label={o.clinic || `Specialist ${money(clinicCost(state))}`} disabled={!!o.clinic} style={{ flex: 1 }} onPress={() => act(PC.TREAT, { what: "clinic" })} />
        <Btn testID="injury-play" small kind="danger" icon="bandage" label={o.play || "Play through it"} disabled={!!o.play} style={{ flex: 1 }} onPress={() => act(PC.TREAT, { what: "play" })} />
      </View>
    </Section>
  );
}

/** A rival's challenge: take it, leave it, or see how it stands. */
export function ChallengeCard({ state, act }) {
  const c = challengeState(state);
  if (!c) return null;
  const f = (v) => (c.rating ? (v ? v.toFixed(2) : "–") : v);
  return (
    <Section icon="flash" title={c.ch.on ? `You against ${c.ch.name}` : `${c.ch.name} has a point to make`} right={c.ch.on ? `${c.left} match${c.left === 1 ? "" : "es"} left` : c.ch.team} testID="pc-challenge">
      {c.ch.on ? null : <Text style={[P.p, { fontStyle: "italic" }]}>{c.ch.say}</Text>}
      <Text style={[P.h, { marginTop: 4 }]}>{c.text}</Text>
      {c.ch.on ? (
        <View style={[P.across, { marginTop: 8 }]}>
          <Text style={[s.score, c.lead > 0 && { color: theme.colors.success }]}>{f(c.a)}</Text>
          <Text style={[P.dim, { flex: 1, textAlign: "center" }]}>{c.lead > 0 ? "You're ahead" : c.lead < 0 ? "Behind" : "Level"}</Text>
          <Text style={[s.score, c.lead < 0 && { color: theme.colors.error }]}>{f(c.b)}</Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <Btn testID="challenge-no" small kind="quiet" label="Ignore it" style={{ flex: 1 }} onPress={() => act(PC.CHALLENGE, { yes: false })} />
          <Btn testID="challenge-yes" small label="You're on" icon="flash" style={{ flex: 1 }} onPress={() => act(PC.CHALLENGE, { yes: true })} />
        </View>
      )}
    </Section>
  );
}

/** The people around him, one card each. */
export function People({ state, split }) {
  return (
    <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12 } : { gap: 12 }} testID="pc-people">
      {relations(state).map((r) => {
        const c = share(r.value / 100);
        return (
          <View key={r.id} style={[P.card, split && { width: "48.5%", flexGrow: 1 }]} testID={`people-${r.id}`}>
            <View style={P.across}>
              <View style={[s.icon, { backgroundColor: theme.alpha(c, 0.16) }]}><Ionicons name={r.icon} size={17} color={c} /></View>
              <Text style={[P.h, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
              {["mentor", "captain"].includes(r.id) ? null : <Text style={[P.h, { color: c }]}>{levelWord(r.value)}</Text>}
            </View>
            {["mentor", "captain"].includes(r.id) ? null : <View style={{ flexDirection: "row", height: 6, marginVertical: 8 }}><Meter value={r.value / 100} height={6} color={c} /></View>}
            <Text style={P.p}>{r.does}.</Text>
            <Text style={[P.dim, { marginTop: 3 }]}>{["mentor", "captain"].includes(r.id) ? "Hopes" : "Wants"}: {r.wants}.</Text>
          </View>
        );
      })}
    </View>
  );
}

// ── Badges ───────────────────────────────────────────────────────────────────
const TIER = Object.fromEntries(Object.values(BADGE_LEVELS).map((l) => [l.id, l]));
const STAT = {
  shotsOnTarget: "Shots on target", shotAccuracy: "Shot accuracy %", goals: "Goals", conversionRate: "Conversion %", hatTricks: "Hat-tricks", assists: "Assists", successfulPasses: "Passes completed", keyPasses: "Key passes", passAccuracy: "Pass accuracy %", longPasses: "Long passes", tackles: "Tackles", interceptions: "Interceptions", tackleSuccess: "Tackle success %", blockedShots: "Blocked shots", cleanSheets: "Clean sheets",
  recoveries: "Balls recovered", saves: "Saves", savePercentage: "Save %", penaltySaves: "Penalties saved", distanceRun: "Kilometres run", sprints: "Sprints", successfulDribbles: "Men beaten", dribbleSuccess: "Dribble success %", skillMoves: "Skill moves", minutesPlayed: "Minutes played", fullMatches: "Full matches", aerialDuelsWon: "Headers won", clearances: "Clearances", appearances: "Matches", wins: "Wins", trophies: "Trophies", avgRating: "Average rating", foulsWon: "Fouls won",
};
const statName = (k) => STAT[k] || k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).trim();
const statNum = (k, v) => (k === "distanceRun" ? Math.round(v / 1000) : k === "avgRating" ? (Math.floor(v * 100 + 1e-6) / 100).toFixed(2) : Math.round(v)).toLocaleString("en-US");
export function Badges({ state, split }) {
  const list = badgeList(state), mine = list.filter((b) => b.level);
  return (
    <>
      <Section icon="ribbon" title="Your badges" right={`${mine.length} of ${list.length}`} testID="pc-badges">
        {mine.length ? (
          <View style={P.wrap}>
            {mine.map((b) => <View key={b.id} style={[s.badge, { borderColor: TIER[b.level].color }]}><Text style={{ fontSize: 20 }}>{b.badge.icon}</Text><Text style={[P.dim, { color: theme.colors.textPrimary, fontWeight: "800", textAlign: "center" }]} numberOfLines={2}>{b.badge.name}</Text></View>)}
          </View>
        ) : <Text style={P.p}>None yet. They come from what you do on the pitch, match after match.</Text>}
        <Text style={[P.dim, { marginTop: 8 }]}>A badge lifts the skills it's about in every match: +1 for bronze and silver, +2 for gold, +3 for diamond.</Text>
      </Section>
      <View style={split ? { flexDirection: "row", flexWrap: "wrap", gap: 12 } : { gap: 12 }}>
        {list.map((b) => {
          const lv = b.level && TIER[b.level], nx = b.next && TIER[b.next], add = badgeAdd(b.level);
          return (
            <View key={b.id} style={[P.card, split && { width: "48.5%", flexGrow: 1 }]} testID={`badge-${b.id}`}>
              <View style={P.across}>
                <Text style={{ fontSize: 24, opacity: lv ? 1 : 0.45 }}>{b.badge.icon}</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={P.h} numberOfLines={1}>{b.badge.name}</Text>
                  <Text style={P.dim} numberOfLines={2}>{b.badge.description}. {(BADGE_ATTRS[b.id] || []).map((k) => ATTR_LABEL[k]).join(", ")}{add ? ` +${add}` : ""}</Text>
                </View>
                <View style={[s.tier, { backgroundColor: lv ? lv.color : theme.colors.surfaceSecondary }]}><Text style={[s.tierText, { color: lv ? "#111111" : theme.colors.textTertiary }]}>{lv ? lv.name : "Not yet"}</Text></View>
              </View>
              {nx ? b.needs.map((n) => (
                <View key={n.stat} style={{ marginTop: 7 }}>
                  <View style={P.across}><Text style={[P.dim, { flex: 1 }]}>{nx.name}: {statName(n.stat).toLowerCase()}</Text><Text style={P.dim}>{statNum(n.stat, n.have)} / {statNum(n.stat, n.need)}</Text></View>
                  <View style={{ flexDirection: "row", height: 5, marginTop: 3 }}><Meter value={n.share} height={5} color={n.share >= 1 ? theme.colors.success : theme.colors.accent} /></View>
                </View>
              )) : <Text style={[P.dim, { marginTop: 6 }]}>As high as it goes.</Text>}
            </View>
          );
        })}
      </View>
    </>
  );
}

const s = trackStyles({
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary },
  pillText: { fontSize: 12.5, fontWeight: "900", color: theme.colors.textPrimary },
  icon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  score: { minWidth: 56, textAlign: "center", fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary },
  badge: { width: 84, alignItems: "center", gap: 2, paddingVertical: 7, paddingHorizontal: 4, borderRadius: 12, borderWidth: 1.5, backgroundColor: theme.colors.surfaceSecondary },
  tier: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  tierText: { fontSize: 10.5, fontWeight: "900" },
});
