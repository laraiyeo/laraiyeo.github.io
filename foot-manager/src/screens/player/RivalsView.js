/**
 * RivalsView — this season's two rivals next to him, number by number, and
 * every rivalry of the seasons before. (The rules: playercareer/pcRivals.js.)
 */
import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../../styles/theme";
import { PlayerFace, TeamBadge } from "../../components/UI";
import { Meter, Section, StatTile } from "../../components/InsightBits";
import { pcStyles as P, Row } from "../../components/play/bits";
import { ChallengeCard } from "../../components/play/PcCards";
import { kindOf, overallOf } from "../../playercareer/pcCore";
import { duelScore, rivalRecord, rivalTable } from "../../playercareer/pcRivals";

const DEF = ["GK", "CB", "FB", "CDM"];
const HOW = { GK: "clean sheets count most, then average rating and matches", D: "clean sheets, goals, assists and average rating", A: "goals count most, then assists and average rating" };
const RESULT = (r) => (r.win == null ? ["Undecided", theme.colors.textTertiary] : r.win ? ["You won", theme.colors.success] : ["He won", theme.colors.error]);

/** Both players' season, line by line, and the matches between their clubs. */
function Compare({ mine, theirs, h2h, kind }) {
  const cols = [["Matches", "apps"], ...(kind === "GK" ? [] : [["Goals", "goals"], ["Assists", "assists"]]), ...(DEF.includes(kind) ? [["Clean sheets", "cleanSheets"]] : []), ...(kind === "GK" && (mine?.saves != null || theirs?.saves != null) ? [["Saves", "saves"]] : []), ["Man of the match", "motm"], ["Rating", "rating"]];
  return (
    <>
      {cols.map(([label, k]) => {
        const a = mine?.[k] || 0, b = theirs?.[k] || 0, f = (v) => (k === "rating" ? (v ? v.toFixed(2) : "–") : v);
        return (
          <View key={k} style={[P.across, { paddingVertical: 3 }]}>
            <Text style={[s.duel, a > b && { color: theme.colors.success }]}>{f(a)}</Text>
            <Text style={[P.dim, { flex: 1, textAlign: "center" }]}>{label}</Text>
            <Text style={[s.duel, b > a && { color: theme.colors.error }]}>{f(b)}</Text>
          </View>
        );
      })}
      {h2h?.games?.length ? (
        <View style={s.h2h}>
          <Text style={P.dim}>Head to head: {h2h.w} won, {h2h.d} drawn, {h2h.l} lost{kind === "GK" ? "" : ` · goals in them ${h2h.myG} to ${h2h.hisG}`}</Text>
          {h2h.games.map((g, i) => <Text key={i} style={P.p}><Text style={{ fontWeight: "900", color: g.us > g.them ? theme.colors.success : g.us < g.them ? theme.colors.error : theme.colors.warning }}>{g.us}-{g.them}</Text> {g.home ? "at home" : "away"}, week {g.w}{g.comp === "League" ? "" : ` · ${g.comp}`}</Text>)}
        </View>
      ) : null}
    </>
  );
}
/** Who's ahead, as one bar. */
function Score({ mine, theirs, kind }) {
  const a = Math.max(0, duelScore(mine, kind)), b = Math.max(0, duelScore(theirs, kind)), all = a + b;
  return (
    <View style={[P.across, { marginBottom: 6 }]}>
      <Text style={[s.score, a >= b && { color: theme.colors.success }]}>{a.toFixed(1)}</Text>
      <View style={{ flex: 1, height: 8, flexDirection: "row" }}><Meter value={all ? a / all : 0.5} height={8} color={a >= b ? theme.colors.success : theme.colors.error} /></View>
      <Text style={[s.score, b > a && { color: theme.colors.error }]}>{b.toFixed(1)}</Text>
    </View>
  );
}

export default function RivalsView({ state, act }) {
  const pc = state.pc, kind = kindOf(pc), list = useMemo(() => rivalTable(state).filter((r) => r.player), [state]), log = pc.rivalLog || [], rec = rivalRecord(pc), old = pc.pastRivals || [];
  return (
    <>
      <ChallengeCard state={state} act={act} />
      {list.map((r) => (
        <Section key={r.rival.kind} icon={r.rival.kind === "club" ? "shirt" : "newspaper"} title={r.rival.kind === "club" ? "For your place in the team" : "Your rival this season"} right={!r.lead ? "Level" : r.lead > 0 ? "You lead" : "Behind"} testID={`rival-${r.rival.kind}`}>
          <View style={[P.across, { justifyContent: "space-between", marginBottom: 6 }]}>
            <Side id={pc.heroId} name={pc.short} sub={`${overallOf(pc)}`} />
            <Text style={[P.dim, { textAlign: "center", flexShrink: 1 }]} testID={`since-${r.rival.kind}`}>Season {state.currentSeason}{r.since ? `\nsince week ${r.since}` : ""}</Text>
            <Side id={r.player.id} name={r.player.name} sub={`${r.player.overall} · ${r.team.name}`} />
          </View>
          <Score mine={r.mine} theirs={r.theirs} kind={kind} />
          <Compare mine={r.mine} theirs={r.theirs} h2h={r.h2h} kind={kind} />
        </Section>
      ))}
      {!list.length ? <Text style={P.p}>Nobody is measured against you yet. That changes once the season gets going.</Text> : null}
      <Text style={P.dim}>The top line is the score that decides it at the end of the season: {HOW[kind === "GK" ? "GK" : DEF.includes(kind) ? "D" : "A"]}. Then both names go into the book below, and the new season brings new ones. Change clubs during a season and both duels end undecided: the new ones start from nothing, for you and for them.</Text>
      <Section icon="time" title="Past rivalries" right={log.length ? `${log.length}` : ""} testID="rival-log">
        {log.length ? <View style={{ flexDirection: "row", gap: 6, marginBottom: 4 }}><StatTile value={rec.won} label="Won" color={theme.colors.success} /><StatTile value={rec.lost} label="Lost" color={theme.colors.error} /><StatTile value={rec.open} label="Undecided" /></View> : <Text style={P.p}>None yet. When the season ends, both rivals are kept here with your numbers and theirs.</Text>}
        {log.map((r, i) => <Past key={`${r.season}${r.kind}${r.id}${i}`} r={r} pc={pc} kind={kind} />)}
        {old.slice().reverse().map((r, i) => <Row key={`o${i}`} title={r.name} text={`${r.teamName} · ${r.wins || 0} season${r.wins === 1 ? "" : "s"} won, ${r.losses || 0} lost`} right={r.beaten ? "Seen off" : ""} />)}
      </Section>
    </>
  );
}
function Past({ r, pc, kind }) {
  const [open, setOpen] = useState(false), [word, color] = RESULT(r);
  return (
    <View style={s.past}>
      <TouchableOpacity testID={`past-${r.season}-${r.kind}`} style={P.across} activeOpacity={0.8} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={`${r.name}, season ${r.season}: ${word}`}>
        <PlayerFace playerId={r.id} name={r.name} size={34} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={P.h} numberOfLines={1}>{r.name}</Text>
          <View style={[P.across, { gap: 4 }]}>
            <TeamBadge teamName={r.team} teamColor={r.color} logoUrl={r.logo} size={14} />
            <Text style={[P.dim, { flex: 1 }]} numberOfLines={1}>S{r.season} · {r.kind === "club" ? "Team-mate" : r.team}{r.ovr ? ` · ${r.ovr} overall` : ""}</Text>
          </View>
        </View>
        <Text style={{ fontSize: 12, fontWeight: "900", color }}>{word}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={15} color={theme.colors.textTertiary} />
      </TouchableOpacity>
      {open ? (
        <View style={{ marginTop: 6 }}>
          <Text style={[P.dim, { textAlign: "center", marginBottom: 2 }]}>{pc.short} ({r.myOvr}) against {r.name} ({r.ovr ?? "–"}){r.from ? `, since week ${r.from}` : ""}{r.why ? `. ${r.why}.` : ""}</Text>
          {r.theirs ? <Score mine={r.mine} theirs={r.theirs} kind={kind} /> : null}
          <Compare mine={r.mine} theirs={r.theirs} h2h={r.h2h} kind={kind} />
        </View>
      ) : null}
    </View>
  );
}
const Side = ({ id, name, sub }) => (
  <View style={{ alignItems: "center", width: "36%" }}>
    <PlayerFace playerId={id} name={name} size={46} />
    <Text style={[P.h, { marginTop: 3 }]} numberOfLines={1}>{name}</Text>
    <Text style={P.dim} numberOfLines={1}>{sub}</Text>
  </View>
);

const s = trackStyles({
  duel: { width: 56, textAlign: "center", fontSize: 14, fontWeight: "900", color: theme.colors.textPrimary },
  score: { width: 48, textAlign: "center", fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  h2h: { marginTop: 6, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder, alignItems: "center" },
  past: { paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
});
