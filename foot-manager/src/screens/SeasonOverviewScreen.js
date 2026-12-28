/**
 * SeasonOverviewScreen.js
 *
 * The Club tab's "Season" page: one screen that pulls the whole season into a
 * single organised view — where the club stands, how the squad has performed,
 * what the board thinks, and the money story. Deliberately different from the
 * Home tab: Home is about what happens next, this is the season so far.
 */
import React, { useMemo } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { TeamBadge, PlayerFace } from "../components/UI";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import { formatMoney, getStadiumCapacity } from "../utils/clubSystems";
import { fundsColor } from "../utils/money";
import { evaluateAllObjectives, formatBonus } from "../utils/objectives";
import { getSeasonLength } from "../utils/weekFlow";
import { compDisplayName } from "../utils/competitions";
import LineChart, { winRateSeries } from "../components/Charts";
import { seasonFinished } from "./PortalScreen";

const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const RESULT_COLOR = { W: "#22C55E", D: "#F5B942", L: "#F0526B" };

/** A dense block of label/value tiles used across the page. */
function StatGrid({ items }) {
  return (
    <View style={styles.statGrid}>
      {items.map(([label, value, color]) => (
        <View key={label} style={styles.statTile}>
          <Text style={[styles.statValue, color ? { color } : null]} numberOfLines={1}>
            {value}
          </Text>
          <Text style={styles.statLabel}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function Section({ icon, title, right, children, testID }) {
  return (
    <View style={styles.section} testID={testID}>
      <View style={styles.sectionHead}>
        <Ionicons name={icon} size={14} color={theme.colors.accent} />
        <Text style={styles.sectionTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export default function SeasonOverviewScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const { width, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const team = state.teams.find((t) => t.id === state.playerTeam);

  const data = useMemo(() => {
    if (!team) return null;
    const season = state.currentSeason;
    const played = (state.matches || [])
      .filter((m) => m.played && !m.isCup && (m.homeTeam === team.id || m.awayTeam === team.id))
      .sort((a, b) => a.week - b.week);
    const seasonLength = getSeasonLength(state);

    let won = 0, drawn = 0, lost = 0, gf = 0, ga = 0, cleanSheets = 0, failedToScore = 0, biggest = null;
    played.forEach((m) => {
      const home = m.homeTeam === team.id;
      const my = home ? m.homeScore : m.awayScore;
      const th = home ? m.awayScore : m.homeScore;
      if (my > th) won++; else if (my === th) drawn++; else lost++;
      gf += my; ga += th;
      if (th === 0) cleanSheets++;
      if (my === 0) failedToScore++;
      const margin = my - th;
      if (!biggest || margin > biggest.margin) biggest = { margin, my, th, week: m.week };
    });

    const entry = (state.league || []).find((e) => e.teamId === team.id);
    const pos = require("../utils/standings").standingPosition(state.league, team.id);
    const totalTeams = (state.league || []).length || 20;
    const ppg = entry?.played ? (entry.points / entry.played).toFixed(2) : "—";
    const form = played.slice(-5).map((m) => {
      const home = m.homeTeam === team.id;
      const my = home ? m.homeScore : m.awayScore;
      const th = home ? m.awayScore : m.homeScore;
      return { id: m.id, r: my > th ? "W" : my === th ? "D" : "L", my, th, week: m.week };
    });

    // Squad leaders from this season's stats + match ratings
    const stat = (p) => p.statistics?.[season] || {};
    const byGoals = [...team.players].map((p) => ({ p, v: stat(p).goals || 0 })).sort((a, b) => b.v - a.v)[0];
    const byAssists = [...team.players].map((p) => ({ p, v: stat(p).assists || 0 })).sort((a, b) => b.v - a.v)[0];
    // Appearances come from the season aggregate. (The per-match log holds
    // several entries per game — saves, goals conceded, rating, minutes… — so
    // its length inflated keepers' totals by ~8 a match.)
    const byApps = [...team.players].map((p) => ({ p, v: stat(p).appearances || 0 })).sort((a, b) => b.v - a.v)[0];
    const ratings = [...team.players]
      .map((p) => {
        const st = stat(p);
        const n = st.matchRatingCount || 0;
        return { p, v: n ? (st.matchRating || 0) / n : 0, n };
      });
    // A regular's average, not a 7.9 from a couple of cameos: a quarter of the busiest player's games (3 at least)
    const minRated = Math.max(3, Math.round(Math.max(0, ...ratings.map((x) => x.n)) * 0.25));
    const rated = ratings.filter((x) => x.n >= minRated).sort((a, b) => b.v - a.v);

    const objectives = evaluateAllObjectives(state);
    const earned = objectives.reduce((s, o) => s + (o.progress.achieved ? o.progress.payout : 0), 0);

    const spent = (state.finances || []).filter((f) => f.season === season);
    const income = spent.filter((f) => f.amount > 0).reduce((s, f) => s + f.amount, 0);
    const costs = spent.filter((f) => f.amount < 0).reduce((s, f) => s + f.amount, 0);

    const att = state.fans?.attendance?.filter((a) => a.season === season) || [];
    const avgAtt = att.length ? Math.round(att.reduce((s, a) => s + a.attendance, 0) / att.length) : 0;
    const capacity = getStadiumCapacity(state.stadium);

    return {
      season, seasonLength, progress: seasonLength ? Math.min(1, (entry?.played || 0) / seasonLength) : 0,
      played: played.length, won, drawn, lost, gf, ga, cleanSheets, failedToScore, biggest,
      entry, pos, totalTeams, ppg, form,
      winRate: winRateSeries(state.matches, team.id),
      goals: byGoals, assists: byAssists, apps: byApps, ratings: rated, minRated,
      objectives, earned, income, costs, avgAtt, capacity, matchesAtt: att.length,
      honour: (state.seasonHistory || []).slice(-3).reverse(),
    };
  }, [state, team]);

  if (!team) return <View style={styles.container} />;
  // First-frame estimate (body 14 + section 12 padding each side); LineChart
  // then measures the section itself.
  // (split screen: the chart sits in the left column)
  const chartW = (split ? paneWidths(width).left : width) - 52;

  // Win percentage after every game this season (league and cups), dots
  // coloured by that game's result.
  const winPoints = data.winRate.map((p) => ({ ...p, color: RESULT_COLOR[p.result] }));
  const winNow = winPoints.length ? winPoints[winPoints.length - 1] : null;
  const lastFive = winPoints.slice(-5);
  const winPct = (v) => `${Math.round(v)}%`;

  // Hero — stays pinned above the scrolling page
  const heroEl = (
      <View style={[styles.hero, compact && styles.heroCompact, { paddingTop: compact ? headerTop : insets.top + 12 }, headerEdge]}>
        <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={compact ? 30 : 46} />
        {compact ? (
          // A phone on its side: one slim row, the season beside the club's name
          <View style={styles.heroInline}>
            <Text style={[styles.heroTitle, styles.heroTitleCompact]} numberOfLines={1}>{team.name}</Text>
            <Text style={styles.heroKicker} numberOfLines={1}>SEASON {data.season} · {state.leagueData?.leagueName || "League"}</Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={styles.heroKicker}>SEASON {data.season} · {state.leagueData?.leagueName || "League"}</Text>
            <Text style={styles.heroTitle} numberOfLines={1}>{team.name}</Text>
          </View>
        )}
        <TouchableOpacity style={styles.closeBtn} onPress={() => navigation.goBack()} testID="season-overview-back">
          <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>
  );

  const leftEl = (
      <>
        {/* Headline: where the season stands */}
        <View style={styles.headlineCard}>
          <Text style={styles.headlinePos}>{data.pos && data.entry?.played ? ord(data.pos) : "—"}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.headlineLabel}>
              {!data.entry?.played
                ? "Season to come"
                : state.leagueData?.destinations
                ? (() => {
                    const d = (state.leagueData.destinations || []).find((x) => data.pos >= x.position_start && data.pos <= x.position_end);
                    return d ? compDisplayName(d.destination_name, state.realNames !== false) : `${data.entry?.points ?? 0} pts`;
                  })()
                : `${data.entry?.points ?? 0} pts`}
            </Text>
            <Text style={styles.dim}>
              {data.entry?.played || 0}/{data.seasonLength} played · {data.ppg} pts/game
            </Text>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(data.progress * 100)}%`, backgroundColor: theme.legible(team.teamColor || theme.colors.accent) }]} />
            </View>
            <Text style={styles.dimTight}>{Math.round(data.progress * 100)}% of the league season complete</Text>
          </View>
        </View>

        {/* Record */}
        <Section icon="stats-chart" title="League Record" testID="season-record">
          <StatGrid items={[
            ["Played", data.played],
            ["Won", data.won, RESULT_COLOR.W],
            ["Drawn", data.drawn, RESULT_COLOR.D],
            ["Lost", data.lost, RESULT_COLOR.L],
            ["Goals for", data.gf],
            ["Goals against", data.ga],
            ["Goal diff", (data.gf - data.ga > 0 ? "+" : "") + (data.gf - data.ga)],
            ["Clean sheets", data.cleanSheets],
          ]} />
          {data.biggest && (
            <Text style={styles.footnote}>
              Biggest win: {data.biggest.my}-{data.biggest.th} (week {data.biggest.week})
            </Text>
          )}
        </Section>

        {/* Win percentage over the season */}
        <Section
          icon="pulse"
          title="Win Percentage"
          right={winNow ? (
            <Text style={styles.dim}>
              <Text style={styles.winNow}>{winPct(winNow.value)}</Text> · {winNow.won} won of {winNow.played}
            </Text>
          ) : null}
          testID="season-form"
        >
          {winPoints.length ? (
            <>
              <LineChart
                points={winPoints}
                width={chartW}
                height={150}
                min={100}
                max={0}
                ticks={[0, 25, 50, 75, 100]}
                format={winPct}
                valueFormat={winPct}
                color="#22C55E"
                testID="season-winrate-chart"
              />
              <View style={styles.formFoot}>
                <Text style={styles.dimTight}>LAST 5</Text>
                <View style={styles.formRow}>
                  {lastFive.map((f, i) => (
                    <View key={`${f.label}_${i}`} style={[styles.formPill, { backgroundColor: RESULT_COLOR[f.result] }]}>
                      <Text style={styles.formText}>{f.result}</Text>
                    </View>
                  ))}
                </View>
                <Text style={[styles.dimTight, { flex: 1, textAlign: "right" }]}>All competitions</Text>
              </View>
            </>
          ) : (
            <Text style={styles.dim}>No matches played yet.</Text>
          )}
        </Section>

      </>
  );

  const rightEl = (
      <>
        {/* Squad leaders */}
        <Section icon="people" title="Squad Leaders" testID="season-leaders">
          {[
            ["goals", "Top scorer", data.goals, "football"],
            ["assists", "Most assists", data.assists, "hand-left"],
            ["apps", "Most appearances", data.apps, "calendar"],
          ].map(([key, label, leader, icon]) =>
            leader && leader.v > 0 ? (
              <TouchableOpacity
                key={key}
                testID={`season-leader-${key}`}
                style={styles.leaderRow}
                onPress={() => navigation.navigate("PlayerDetail", { player: leader.p, team })}
              >
                <PlayerFace name={leader.p.name} playerId={leader.p.id} size={34} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.leaderName} numberOfLines={1}>{leader.p.name}</Text>
                  <Text style={styles.dimTight}>{label} · {leader.p.position}</Text>
                </View>
                <View style={styles.leaderValue}>
                  <Ionicons name={icon} size={12} color={theme.colors.accent} />
                  <Text style={styles.leaderValueText}>{leader.v}</Text>
                </View>
              </TouchableOpacity>
            ) : null,
          )}
          {data.ratings.length > 0 && (
            <>
              <Text style={styles.subHead}>BEST AVERAGE RATING · MIN {data.minRated} GAMES</Text>
              {data.ratings.slice(0, 3).map((r) => (
                <TouchableOpacity
                  key={r.p.id}
                  style={styles.leaderRow}
                  onPress={() => navigation.navigate("PlayerDetail", { player: r.p, team })}
                >
                  <PlayerFace name={r.p.name} playerId={r.p.id} size={28} />
                  <Text style={[styles.leaderName, { flex: 1 }]} numberOfLines={1}>{r.p.name}</Text>
                  <Text style={styles.dim}>{r.n} games  </Text>
                  <Text style={styles.ratingValue}>{r.v.toFixed(2)}</Text>
                </TouchableOpacity>
              ))}
            </>
          )}
          {!data.goals?.v && !data.assists?.v && !data.apps?.v && !data.ratings.length && (
            <Text style={styles.dim}>Stats appear once players have featured.</Text>
          )}
        </Section>

        {/* Board */}
        <Section
          icon="flag"
          title="Board & Objectives"
          right={<TouchableOpacity onPress={() => navigation.navigate("Objectives")}><Text style={styles.link}>All ›</Text></TouchableOpacity>}
          testID="season-objectives"
        >
          <View style={styles.trustRow}>
            <Text style={styles.dimTight}>BOARD CONFIDENCE</Text>
            <View style={styles.trustTrack}>
              <View style={[styles.trustFill, { width: `${state.managerTrust ?? 65}%`, backgroundColor: (state.managerTrust ?? 65) >= 70 ? "#22C55E" : (state.managerTrust ?? 65) >= 45 ? "#F5B942" : "#F0526B" }]} />
            </View>
            <Text style={styles.trustValue}>{state.managerTrust ?? 65}%</Text>
          </View>
          {data.objectives.slice(0, 4).map((o) => (
            <View key={o.id} style={styles.objRow}>
              <Ionicons
                name={o.progress.achieved ? "checkmark-circle" : "ellipse-outline"}
                size={14}
                color={o.progress.achieved ? "#22C55E" : theme.colors.textTertiary}
              />
              <Text style={[styles.objLabel, o.main && { fontWeight: "900" }]} numberOfLines={1}>{o.label}</Text>
              <Text style={styles.dimTight}>{o.progress.display}</Text>
            </View>
          ))}
          <Text style={styles.footnote}>
            {seasonFinished(state) ? "Bonus earned this season" : "Bonus if the season ended now"}: <Text style={{ color: "#22C55E", fontWeight: "900" }}>{formatBonus(data.earned)}</Text>
          </Text>
        </Section>

        {/* Money and crowds */}
        <Section icon="wallet" title="Season So Far — Off the Pitch" testID="season-club">
          <StatGrid items={[
            ["Income", formatMoney(data.income), "#22C55E"],
            ["Spending", formatMoney(Math.abs(data.costs)), "#F0526B"],
            ["Net", `${data.income + data.costs >= 0 ? "+" : "-"}${formatMoney(Math.abs(data.income + data.costs))}`, data.income + data.costs >= 0 ? "#22C55E" : "#F0526B"],
            ["Budget", formatMoney(team.budget), fundsColor(team.budget)],
            ["Avg crowd", data.avgAtt ? data.avgAtt.toLocaleString() : "—"],
            ["Home games", data.matchesAtt],
            ["Capacity", getStadiumCapacity(state.stadium).toLocaleString()],
            ["Fill rate", data.avgAtt && data.capacity ? `${Math.round((data.avgAtt / data.capacity) * 100)}%` : "—"],
          ]} />
          <View style={styles.quickRow}>
            <TouchableOpacity style={styles.quickBtn} onPress={() => navigation.navigate("Finances")}>
              <Ionicons name="stats-chart" size={14} color={theme.colors.accent} />
              <Text style={styles.quickText}>Finances</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickBtn} onPress={() => navigation.navigate("Sponsors")}>
              <Ionicons name="megaphone" size={14} color={theme.colors.gold} />
              <Text style={styles.quickText}>Sponsors</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickBtn} onPress={() => navigation.navigate("Stadium", { tab: "Stands" })}>
              <Ionicons name="business" size={14} color="#4DA3FF" />
              <Text style={styles.quickText}>Stadium</Text>
            </TouchableOpacity>
          </View>
        </Section>

        {/* Previous seasons */}
        {data.honour.length > 0 && (
          <Section icon="trophy" title="Previous Seasons" testID="season-history">
            {data.honour.map((h) => (
              <View key={h.season} style={styles.historyRow}>
                <Text style={styles.historySeason}>S{h.season}</Text>
                <Text style={styles.historyLeague} numberOfLines={1}>{h.league || "League"}</Text>
                <Text style={styles.historyPos}>
                  {h.position ? ord(h.position) : "—"}
                  {h.move === "promoted" ? " ↑" : h.move === "relegated" ? " ↓" : ""}
                </Text>
                <Text style={styles.historyPrize}>{formatMoney(h.prize || 0)}</Text>
              </View>
            ))}
          </Section>
        )}
      </>
  );
  const scrollContent = { paddingBottom: insets.bottom + 30 };

  return (
    <View style={styles.container} testID="season-overview">
      {heroEl}
      {split ? (
        // Split screen (a phone on its side, a tablet): where the club stands and the form | people, board and money
        <SplitPanes
          testID="season-split"
          left={
            <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll} contentContainerStyle={scrollContent}>
              <View style={styles.body}>{leftEl}</View>
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll} contentContainerStyle={scrollContent}>
              <View style={styles.body}>{rightEl}</View>
            </ScrollView>
          }
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll} contentContainerStyle={scrollContent}>
          <View style={styles.body}>
            {leftEl}
            {rightEl}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  scroll: { flex: 1 },
  hero: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 12, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder, zIndex: 2 },
  heroKicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.1, color: theme.colors.textTertiary },
  heroTitle: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary },
  // A phone on its side: one slim hero row
  heroCompact: { paddingBottom: 6 },
  heroInline: { flex: 1, flexDirection: "row", alignItems: "baseline", gap: 10 },
  heroTitleCompact: { fontSize: 18, flexShrink: 1 },
  closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surfaceSecondary },
  body: { paddingHorizontal: 14, paddingTop: 12, gap: 10 },
  headlineCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  headlinePos: { fontSize: 34, fontWeight: "900", color: theme.colors.textPrimary, minWidth: 66 },
  headlineLabel: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  dim: { fontSize: 11.5, color: theme.colors.textTertiary },
  dimTight: { fontSize: 10.5, color: theme.colors.textTertiary, marginTop: 3 },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden", marginTop: 7 },
  progressFill: { height: "100%" },
  section: { padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  sectionTitle: { flex: 1, fontSize: 12.5, fontWeight: "900", color: theme.colors.textPrimary },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  statTile: { width: "23%", flexGrow: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  statValue: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  statLabel: { fontSize: 8.5, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2, textAlign: "center" },
  footnote: { fontSize: 10.5, color: theme.colors.textTertiary, marginTop: 8 },
  formRow: { flexDirection: "row", gap: 5 },
  formFoot: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  formPill: { width: 22, height: 22, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  formText: { fontSize: 11, fontWeight: "900", color: "#111111" },
  winNow: { fontSize: 12.5, fontWeight: "900", color: "#22C55E" },
  leaderRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  leaderName: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary },
  leaderValue: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.accentSoft },
  leaderValueText: { fontSize: 12, fontWeight: "900", color: theme.colors.accent },
  ratingValue: { fontSize: 12.5, fontWeight: "900", color: "#22C55E" },
  subHead: { fontSize: 9, fontWeight: "800", letterSpacing: 0.9, color: theme.colors.textTertiary, marginTop: 10, marginBottom: 2 },
  trustRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  trustTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  trustFill: { height: "100%" },
  trustValue: { fontSize: 11, fontWeight: "900", color: theme.colors.textPrimary },
  objRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 4 },
  objLabel: { flex: 1, fontSize: 11.5, fontWeight: "600", color: theme.colors.textSecondary },
  link: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  quickRow: { flexDirection: "row", gap: 6, marginTop: 10 },
  quickBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  quickText: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary },
  historyRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
  historySeason: { fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary, width: 30 },
  historyLeague: { flex: 1, fontSize: 11.5, fontWeight: "700", color: theme.colors.textSecondary },
  historyPos: { fontSize: 11.5, fontWeight: "900", color: theme.colors.textPrimary },
  historyPrize: { fontSize: 11, fontWeight: "700", color: "#22C55E", width: 58, textAlign: "right" },
});
