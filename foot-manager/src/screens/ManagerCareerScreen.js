/**
 * ManagerCareerScreen — the manager's career year by year (Settings →
 * "Manager career"): every club and league, each season's league finish,
 * cup / European / play-off runs, trophies, the players of the season and
 * their awards, sackings and moves, and the summer tournaments the manager
 * took charge of (national sides, the Club World Cup).
 * Data: utils/managerCareer.careerTimeline.
 */
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme, themed } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { careerTimeline } from "../utils/managerCareer";
import { formerPlayer } from "../utils/formerPlayer";
import { useHeaderEdge } from "../utils/useScreenSize";

const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const KIND = themed({
  C: { icon: "trophy-outline", color: theme.colors.sky, label: "Cup" },
  E: { icon: "star-outline", color: theme.colors.violet, label: "Europe" },
  P: { icon: "git-merge-outline", color: theme.colors.amber, label: "Play-offs" },
});
const STATUS_COLOR = themed({ won: theme.colors.gold, final: theme.colors.textPrimary, alive: theme.colors.accent, left: theme.colors.textSecondary, out: theme.colors.textTertiary });
const TROPHY_COLOR = themed({ league: theme.colors.gold, cup: theme.colors.sky, europe: theme.colors.violet, tournament: theme.colors.rose });
// Won green, drawn yellow, lost red (scored / conceded take the outer two)
const RES = themed({ w: theme.colors.win, d: theme.colors.draw, l: theme.colors.loss });

/** "12W 8D 11L", each figure in its colour (inside a Text). */
const Record = ({ x }) => (
  <>
    <Text style={{ color: RES.w }}>{x.w}W</Text> <Text style={{ color: RES.d }}>{x.d}D</Text> <Text style={{ color: RES.l }}>{x.l}L</Text>
  </>
);

function Stat({ value, label, color, small, testID }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, small && styles.statValueSmall, color && { color }]} numberOfLines={1} adjustsFontSizeToFit testID={testID}>{value}</Text>
      <Text style={[styles.statLabel, small && styles.statLabelSmall]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
    </View>
  );
}

/** Won, drawn, lost, scored and conceded as figures of their own. */
function ResultStats({ x, small, id }) {
  return (
    <View style={[styles.statsRow, small && styles.statsRowSmall]} testID={`career-results-${id}`}>
      {small ? <Stat small value={x.p} label="Played" /> : null}
      <Stat small={small} value={x.w} label="Wins" color={RES.w} testID={`career-${id}-w`} />
      <Stat small={small} value={x.d} label="Draws" color={RES.d} testID={`career-${id}-d`} />
      <Stat small={small} value={x.l} label="Losses" color={RES.l} testID={`career-${id}-l`} />
      {x.gf != null ? <Stat small={small} value={x.gf} label="Scored" color={RES.w} testID={`career-${id}-gf`} /> : null}
      {x.ga != null ? <Stat small={small} value={x.ga} label="Conceded" color={RES.l} testID={`career-${id}-ga`} /> : null}
    </View>
  );
}

function SpellBlock({ sp, season, onPlayer }) {
  const leagueLine = [
    sp.pos ? `${ord(sp.pos)}${sp.of ? ` of ${sp.of}` : ""}` : null,
    sp.pts != null ? `${sp.pts} pts` : null,
  ].filter(Boolean);
  const when = sp.fromWeek && sp.toWeek ? `Weeks ${sp.fromWeek}–${sp.toWeek}` : sp.fromWeek ? `From week ${sp.fromWeek}` : sp.toWeek ? `Until week ${sp.toWeek}` : null;
  const people = [
    sp.scorer && { icon: "football-outline", label: "Top scorer", p: sp.scorer, unit: "goals" },
    sp.assister && { icon: "git-network-outline", label: "Most assists", p: sp.assister, unit: "assists" },
    sp.apps && { icon: "shirt-outline", label: "Most games", p: sp.apps, unit: "apps" },
  ].filter(Boolean);
  return (
    <View style={styles.spell} testID={`career-spell-${sp.clubId}`}>
      <View style={styles.spellHead}>
        <TeamBadge teamName={sp.name} teamColor={sp.color} logoUrl={sp.logo} size={30} />
        <View style={{ flex: 1 }}>
          <Text style={styles.club} numberOfLines={1}>{sp.name}</Text>
          <Text style={styles.dim} numberOfLines={1}>
            {sp.flag ? `${sp.flag} ` : ""}{sp.league || "League"}{sp.country ? ` · ${sp.country}` : ""}{when ? ` · ${when}` : ""}
          </Text>
        </View>
        {sp.sacked ? (
          <Text style={[styles.tag, { color: theme.colors.error, borderColor: theme.colors.error }]}>Sacked</Text>
        ) : sp.ended ? (
          <Text style={[styles.tag, { color: theme.colors.textSecondary, borderColor: theme.colors.border }]}>{sp.reason === "resigned" ? "Resigned" : "Left"}</Text>
        ) : sp.inProgress ? (
          <Text style={[styles.tag, { color: theme.colors.accent, borderColor: theme.colors.accent }]}>Now</Text>
        ) : null}
      </View>

      {/* League */}
      <View style={styles.line}>
        <Ionicons name="podium-outline" size={14} color={sp.pos === 1 && !sp.inProgress && !sp.ended ? theme.colors.gold : theme.colors.textSecondary} />
        <Text style={styles.lineName}>League</Text>
        <Text style={styles.lineValue} numberOfLines={2}>
          {leagueLine.length ? leagueLine.join(" · ") : sp.p ? "" : "No league games"}
          {sp.inProgress ? " (so far)" : sp.ended ? " (when you left)" : ""}
        </Text>
      </View>
      {sp.p ? <ResultStats x={sp} small id={`${sp.clubId}-${season}`} /> : null}
      {(sp.move || sp.qualified || (sp.pos === 1 && !sp.inProgress && !sp.ended)) && (
        <Text style={[styles.note, sp.move === "relegated" && { color: theme.colors.error }]}>
          {[
            sp.pos === 1 && !sp.inProgress && !sp.ended ? "Champions" : null,
            sp.move === "promoted" ? "Promoted" : sp.move === "relegated" ? "Relegated" : null,
            sp.qualified ? `Qualified for the ${sp.qualified}` : null,
          ].filter(Boolean).join(" · ")}
        </Text>
      )}

      {/* Cups, Europe, play-offs */}
      {sp.comps.map((c) => {
        const k = KIND[c.kind] || KIND.C;
        return (
          <View key={`${c.kind}|${c.name}`} style={styles.line} testID={`career-comp-${c.kind}`}>
            <CompetitionLogo name={c.name} size={20} icon={c.status === "won" ? "trophy" : k.icon} color={c.status === "won" ? theme.colors.gold : k.color} />
            <Text style={styles.lineName} numberOfLines={1}>{c.name}</Text>
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text style={[styles.lineValue, { color: STATUS_COLOR[c.status] || theme.colors.textSecondary, fontWeight: c.status === "won" ? "900" : "700" }]} numberOfLines={1}>
                {c.label}{c.by ? ` · ${c.by}` : ""}
              </Text>
              {c.p > 0 && <Text style={styles.dim}>P{c.p} · <Record x={c} /> · {c.gf}-{c.ga}</Text>}
            </View>
          </View>
        );
      })}

      {/* Highlights */}
      {(sp.biggestWin || sp.worstLoss) && (
        <View style={styles.pills}>
          {sp.biggestWin && (
            <Text style={[styles.pill, { color: theme.colors.success }]} numberOfLines={1}>
              Best: {sp.biggestWin.score} {sp.biggestWin.home ? "vs" : "at"} {sp.biggestWin.opp}
            </Text>
          )}
          {sp.worstLoss && (
            <Text style={[styles.pill, { color: theme.colors.error }]} numberOfLines={1}>
              Worst: {sp.worstLoss.score} {sp.worstLoss.home ? "vs" : "at"} {sp.worstLoss.opp}
            </Text>
          )}
        </View>
      )}
      {people.length > 0 && (
        <View style={styles.people}>
          {people.map((x) => (
            <TouchableOpacity key={x.label} style={styles.person} onPress={() => onPlayer(x.p)} activeOpacity={0.75}>
              <Ionicons name={x.icon} size={12} color={theme.colors.textTertiary} />
              <View style={{ flexShrink: 1 }}>
                <Text style={styles.personLabel}>{x.label}</Text>
                <Text style={styles.personName} numberOfLines={1}>{x.p.name} · {x.p.n}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {sp.to && (
        <Text style={styles.moveNote}>
          <Ionicons name="arrow-forward" size={11} color={theme.colors.textTertiary} /> {sp.sacked ? "Dismissed, then took over at" : sp.reason === "resigned" ? "Resigned, then took over at" : "Moved on to"} {sp.to.name}
        </Text>
      )}
    </View>
  );
}

function SeasonCard({ x, open, onToggle, onPlayer, onTournament }) {
  // Newest spell first: the club the season ended (or stands) with leads the card
  const [main, ...before] = x.spells;
  const head = main ? `${main.name}${before.length ? ` (from ${before.map((sp) => sp.name).join(", ")})` : ""}` : "";
  return (
    <View style={styles.card} testID={`career-season-${x.season}`}>
      <TouchableOpacity style={styles.cardHead} onPress={onToggle} activeOpacity={0.8}>
        <View style={styles.seasonBox}>
          <Text style={styles.seasonKicker}>SEASON</Text>
          <Text style={styles.seasonNum}>{x.season}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle} numberOfLines={1}>{head || "—"}</Text>
          <Text style={styles.dim} numberOfLines={1}>
            {x.current ? "In progress · " : ""}
            {main?.pos ? `${ord(main.pos)} in the ${main.league || "league"}` : main?.league || ""}
            {x.trophies.length ? ` · ${x.trophies.length} troph${x.trophies.length === 1 ? "y" : "ies"}` : ""}
          </Text>
        </View>
        {x.trophies.length > 0 && <Ionicons name="trophy" size={16} color={theme.colors.gold} style={{ marginRight: 6 }} />}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.colors.textTertiary} />
      </TouchableOpacity>
      {open && (
        <View style={styles.cardBody}>
          {x.trophies.length > 0 && (
            <View style={styles.trophies}>
              {x.trophies.map((t) => (
                <View key={`${t.season}|${t.name}`} style={[styles.trophy, { borderColor: TROPHY_COLOR[t.kind] || theme.colors.gold }]}>
                  <CompetitionLogo name={t.name} size={18} color={TROPHY_COLOR[t.kind] || theme.colors.gold} />
                  <Text style={styles.trophyText} numberOfLines={1}>{t.name}</Text>
                </View>
              ))}
            </View>
          )}
          {x.spells.map((sp, i) => (
            <SpellBlock key={`${sp.clubId}|${i}`} sp={sp} season={x.season} onPlayer={onPlayer} />
          ))}
          {x.awards.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Season awards</Text>
              {x.awards.map((a) => (
                <TouchableOpacity key={`${a.key}|${a.playerId}`} style={styles.line} onPress={() => onPlayer({ id: a.playerId, name: a.name })} activeOpacity={0.75}>
                  <Ionicons name="medal-outline" size={14} color={a.rank === 1 ? theme.colors.gold : theme.colors.textSecondary} />
                  <Text style={styles.lineName} numberOfLines={1}>{a.award}</Text>
                  <Text style={styles.lineValue} numberOfLines={1}>{a.rank === 1 ? "Won" : ord(a.rank)} · {a.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {x.tournaments.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Summer tournaments</Text>
              {x.tournaments.map((t) => (
                <TouchableOpacity key={t.id} style={styles.line} onPress={() => onTournament(t)} activeOpacity={0.75} testID={`career-tournament-${t.key}`}>
                  <Ionicons name={t.result === "Winners" ? "trophy" : "globe-outline"} size={14} color={t.result === "Winners" ? theme.colors.gold : theme.colors.rose} />
                  <Text style={styles.lineName} numberOfLines={1}>{t.name}{t.year ? ` ${t.year}` : ""}</Text>
                  <View style={{ flex: 1, alignItems: "flex-end" }}>
                    <Text style={[styles.lineValue, t.result === "Winners" && { color: theme.colors.gold, fontWeight: "900" }]} numberOfLines={1}>
                      {t.team?.name ? `${t.team.name}: ` : ""}{t.result || "—"}
                    </Text>
                    {t.result !== "Winners" && t.winner && <Text style={styles.dim} numberOfLines={1}>Won by {t.winner}{t.score ? ` (${t.score})` : ""}</Text>}
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

export default function ManagerCareerScreen({ navigation }) {
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const tl = useMemo(
    () => careerTimeline(state),
    [state.careerResults, state.managerHistory, state.seasonHistory, state.cupHistory, state.tournamentHistory, state.awardsHistory, state.league, state.teams, state.currentSeason, state.cup, state.euro, state.playoff, state.sacked],
  );
  const [openSet, setOpenSet] = useState(() => new Set(tl.seasons.slice(0, 1).map((x) => x.season)));
  const toggle = (s) =>
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  const onPlayer = (p) => {
    if (!p?.id) return;
    for (const t of state.teams || []) {
      const hit = (t.players || []).find((x) => String(x.id) === String(p.id));
      if (hit) return navigation.navigate("PlayerDetail", { player: hit, team: t });
    }
    // Sold abroad, released or retired since: what the save kept of him
    const gone = formerPlayer(state, p.id);
    if (gone) navigation.navigate("PlayerDetail", { player: gone.player, team: gone.team, former: true });
  };
  const onTournament = (t) => navigation.navigate("TournamentHistory", { key: t.key });
  const s = tl.summary;
  const tournamentTrophies = tl.trophies.filter((t) => t.kind === "tournament").length;

  return (
    <View style={styles.container} testID="manager-career">
      <View style={[styles.header, { paddingTop: insets.top + 8 }, headerEdge]}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()} testID="career-back">
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Manager Career</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40 }}>
        <View style={[styles.hero]}>
          <View style={styles.statsRow}>
            <Stat value={s.seasons} label={s.seasons === 1 ? "Season" : "Seasons"} />
            <Stat value={s.clubs} label={s.clubs === 1 ? "Club" : "Clubs"} />
            <Stat value={s.p} label="Games" />
            <Stat value={`${s.winPct}%`} label="Win rate" color={theme.colors.accent} />
          </View>
          <ResultStats x={s} id="all" />
          <View style={styles.statsRow}>
            <Stat value={s.trophies} label="Trophies" color={s.trophies ? theme.colors.gold : undefined} />
            <Stat value={s.titles} label="Titles" />
            <Stat value={s.cups} label="Cups" />
            <Stat value={s.europe} label="Europe" />
          </View>
          <Text style={styles.heroLine}>
            {s.tournaments ? `${s.tournaments} summer tournament${s.tournaments === 1 ? "" : "s"}${tournamentTrophies ? ` (${tournamentTrophies} won)` : ""} · ` : ""}
            {s.sackings ? `Sacked ${s.sackings}×` : "Never sacked"}
            {s.countries.length > 1 ? ` · Managed in ${s.countries.join(", ")}` : ""}
          </Text>
        </View>

        <Text style={styles.sectionHead}>Clubs</Text>
        <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
          {tl.clubs.map((c) => (
            <View key={c.id} style={[styles.clubChip, c.current && { borderColor: theme.colors.accent }]} testID={`career-club-${c.id}`}>
              <TeamBadge teamName={c.name} teamColor={c.color} logoUrl={c.logo} size={26} />
              <View>
                <Text style={styles.club} numberOfLines={1}>{c.name}</Text>
                <Text style={styles.dim}>
                  P{c.p} · <Record x={c} />{c.trophies ? ` · ${c.trophies} 🏆` : ""}
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>

        <Text style={styles.sectionHead}>Season by season</Text>
        {tl.seasons.map((x) => (
          <SeasonCard key={x.season} x={x} open={openSet.has(x.season)} onToggle={() => toggle(x.season)} onPlayer={onPlayer} onTournament={onTournament} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  title: { fontSize: 19, fontWeight: "800", color: theme.colors.textPrimary },
  hero: { padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, gap: 12 },
  statsRow: { flexDirection: "row" },
  stat: { flex: 1, alignItems: "center" },
  statValue: { fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary },
  statValueSmall: { fontSize: 16 },
  statLabelSmall: { fontSize: 8.5, letterSpacing: 0.3 },
  statsRowSmall: { paddingVertical: 6, borderRadius: 10, backgroundColor: theme.colors.cardBackground },
  statLabel: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, textTransform: "uppercase", letterSpacing: 0.6 },
  heroLine: { fontSize: 12, color: theme.colors.textSecondary, textAlign: "center" },
  sectionHead: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 18, marginBottom: 8 },
  clubChip: { flexDirection: "row", alignItems: "center", gap: 8, padding: 8, paddingRight: 12, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, maxWidth: 240 },
  card: { borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, marginBottom: 10, overflow: "hidden" },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  seasonBox: { width: 46, alignItems: "center", paddingVertical: 4, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  seasonKicker: { fontSize: 8, fontWeight: "800", letterSpacing: 0.8, color: theme.colors.textTertiary },
  seasonNum: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  cardTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  cardBody: { paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  trophies: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  trophy: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, maxWidth: "100%" },
  trophyText: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary, flexShrink: 1 },
  spell: { padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, gap: 6 },
  spellHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  club: { fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary, flexShrink: 1 },
  dim: { fontSize: 11, color: theme.colors.textTertiary },
  tag: { fontSize: 9, fontWeight: "900", letterSpacing: 0.5, textTransform: "uppercase", borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, overflow: "hidden" },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  lineName: { fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary, maxWidth: "45%" },
  lineValue: { flex: 1, textAlign: "right", fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  note: { fontSize: 11, fontWeight: "800", color: theme.colors.gold, marginLeft: 22 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: theme.colors.cardBackground, overflow: "hidden", maxWidth: "100%" },
  people: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  person: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: theme.colors.cardBackground, flexGrow: 1, flexBasis: "30%" },
  personLabel: { fontSize: 9, fontWeight: "800", color: theme.colors.textTertiary, textTransform: "uppercase" },
  personName: { fontSize: 11, fontWeight: "700", color: theme.colors.textPrimary },
  moveNote: { fontSize: 11, fontStyle: "italic", color: theme.colors.textTertiary },
  section: { gap: 6 },
  sectionTitle: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: theme.colors.textTertiary, textTransform: "uppercase" },
});
