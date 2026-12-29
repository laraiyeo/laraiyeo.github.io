import React, { useMemo, useRef, useState, useCallback } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { View, Text, StyleSheet, TouchableOpacity, Animated, Image, ScrollView } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { gradientEdge } from "../utils/orientation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { TeamBadge, PlayerFace } from "../components/UI";
import { getNextFixture, getBoardObjective, getSeasonLength } from "../utils/weekFlow";
import { boardReviewStatus } from "../utils/jobSecurity";
import { formatMoney } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import { evaluateAllObjectives, formatBonus } from "../utils/objectives";
import { ObjectiveRow } from "./ObjectivesScreen";
import { cupOverview, entryRound } from "../utils/cup";
import { moraleLabel } from "../utils/dynamics";
import LineChart from "../components/Charts";
import SaveSlots from "../components/SaveSlots";
import GuideCard from "../components/GuideCard";
import ProRow from "../components/ProRow";
import Coin from "../ultimate/Coin";

import { teamById } from "../utils/teamLookup";
import { isNeutral, neutralVenue } from "../utils/venues";
import { matchConditions, weatherBadge, WEATHERS } from "../utils/matchConditions";
import { competitionStanding, competitionTag } from "../utils/matchContext";
import { byMatchOrder, matchWhen, matchDateOf, dateLabel } from "../utils/schedule";
import { sortStandings } from "../utils/standings";
import { promotionGroundRisk } from "../utils/grading";
const ord = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const isLeagueGame = (m) => !m.isCup && !m.isEuro && !m.isFriendly && !m.isPlayoff;

/** The hero's league line: "3rd · 12 pts", or when the season starts before a ball is kicked. */
export function heroLeagueLine(state, pos, entry) {
  if (pos && entry?.played > 0) return `${ord(pos)} · ${entry?.points ?? 0} pts`;
  const me = state.playerTeam;
  const first = (state.matches || [])
    .filter((m) => isLeagueGame(m) && !m.played && (m.homeTeam === me || m.awayTeam === me))
    .sort((a, b) => (a.week || 0) - (b.week || 0) || byMatchOrder(a, b))[0];
  return first ? `Season starts ${dateLabel(matchDateOf(first, state.currentSeason), true)}` : "Pre-season";
}

/** The club's next tie in the domestic cup (never a European, friendly or play-off game). */
export function nextCupTie(state, teamId, cupName) {
  return (state.matches || [])
    .filter((m) => m.isCup && !m.isEuro && !m.isFriendly && !m.isPlayoff && !m.played && (m.homeTeam === teamId || m.awayTeam === teamId) && (!cupName || !m.competition || m.competition === cupName))
    .sort((a, b) => (a.week || 0) - (b.week || 0) || byMatchOrder(a, b))[0] || null;
}

/** Every league game played (the table is final; the board's verdict is in). */
export function leagueFinished(state) {
  const league = (state.matches || []).filter(isLeagueGame);
  return league.length > 0 && league.every((m) => m.played);
}
/** The whole season's done: the last week is reached and every game in it is played. */
export function seasonFinished(state) {
  const len = getSeasonLength(state);
  return (state.currentWeek || 1) >= len && (state.matches || []).filter((m) => m.week === state.currentWeek).every((m) => m.played) && leagueFinished(state);
}

/** Board objective chip: live wording during the season, a verdict once the league's over. */
export function objectiveStatusMeta(status, final) {
  if (final) {
    if (status === "on_track") return { label: "Target met", color: "#22C55E" };
    if (status === "behind" || status === "failing") return { label: "Target missed", color: status === "failing" ? "#F0526B" : "#F5B942" };
  }
  return {
    on_track: { label: "On track", color: "#22C55E" },
    behind: { label: "Slightly behind", color: "#F5B942" },
    failing: { label: "Board concerned", color: "#F0526B" },
    neutral: { label: "Season starting", color: theme.colors.textSecondary },
  }[status || "neutral"] || { label: "Season starting", color: theme.colors.textSecondary };
}

/**
 * Home banner: the team is in the promotion / play-off places but the ground
 * would fail (or has failed) the inspection for the division above.
 */
export function GroundRiskBanner({ state, navigation }) {
  let risk = null;
  try {
    risk = promotionGroundRisk(state);
  } catch (e) {
    risk = null;
  }
  if (!risk) return null;
  const place = risk.zone === "auto" ? "a promotion place" : "the play-off places";
  const title = risk.failed ? `Ground failed the ${risk.upName} inspection` : `Ground not ready for ${risk.upName}`;
  const text = risk.failed
    ? `The team is in ${place}, but the ground failed the inspection: the club can't go up this season and the next club in line takes the place.`
    : `The team is in ${place}, but the ground would fail the inspection in week ${risk.inspectionWeek}${risk.weeksToInspection ? ` (${risk.weeksToInspection} week${risk.weeksToInspection === 1 ? "" : "s"} away)` : ""}. Fail it and the club can't go up.`;
  const missing = risk.missing.slice(0, 4).map((m) => (risk.failed ? m.label : `${m.label} (${m.text})`)).join(" · ");
  return (
    <View style={styles.riskBanner} testID="ground-risk-banner">
      <View style={styles.riskHead}>
        <Ionicons name="warning" size={16} color="#F0526B" />
        <Text style={styles.riskTitle} numberOfLines={2}>{title}</Text>
      </View>
      <Text style={styles.riskText}>{text}</Text>
      {missing ? (
        <Text style={styles.riskMissing} testID="ground-risk-missing">
          {risk.failed ? "Failed: " : "Missing: "}
          {missing}
          {risk.missing.length > 4 ? ` · +${risk.missing.length - 4} more` : ""}
        </Text>
      ) : null}
      {!risk.failed ? (
        <TouchableOpacity style={styles.riskBtn} onPress={() => navigation.navigate("Stadium", { panel: "grading" })} testID="ground-risk-fix">
          <Ionicons name="construct" size={14} color="#FFFFFF" />
          <Text style={styles.riskBtnText}>Fix the ground</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/**
 * League-position tracker for the current season. Replays the played matches
 * week by week to show where the club has been in the table.
 */
function SeasonProgressCard({ state, team, navigation, width }) {
  const points = useMemo(() => {
    const table = (state.league || []).map((e) => ({
      ...e,
      played: 0, points: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, won: 0, drawn: 0, lost: 0,
    }));
    const byWeek = {};
    (state.matches || []).forEach((m) => {
      // League games only: cup, European and play-off results never touch the table
      if (!m.played || m.isCup || m.isEuro || m.isPlayoff) return;
      (byWeek[m.week] = byWeek[m.week] || []).push(m);
    });
    const out = [];
    Object.keys(byWeek).map(Number).sort((a, b) => a - b).forEach((wk) => {
      byWeek[wk].forEach((m) => {
        const h = table.findIndex((e) => e.teamId === m.homeTeam);
        const a = table.findIndex((e) => e.teamId === m.awayTeam);
        if (h < 0 || a < 0) return;
        table[h].played++; table[a].played++;
        table[h].goalsFor += m.homeScore; table[h].goalsAgainst += m.awayScore;
        table[a].goalsFor += m.awayScore; table[a].goalsAgainst += m.homeScore;
        if (m.homeScore > m.awayScore) { table[h].won++; table[h].points += 3; table[a].lost++; }
        else if (m.homeScore === m.awayScore) { table[h].drawn++; table[a].drawn++; table[h].points++; table[a].points++; }
        else { table[a].won++; table[a].points += 3; table[h].lost++; }
      });
      const sorted = sortStandings(table);
      const pos = sorted.findIndex((e) => e.teamId === state.playerTeam) + 1;
      // (from our first game: others can have kicked off before us)
      if (pos > 0 && sorted[pos - 1].played > 0) out.push({ label: `W${wk}`, value: pos });
    });
    return out;
  }, [state.matches, state.league, state.playerTeam]);

  const current = points[points.length - 1];
  const best = points.length ? Math.min(...points.map((p) => p.value)) : null;
  // First-frame estimate (body 14 + card 12 padding each side); LineChart then
  // measures the card itself so the line never runs past its edge.
  const chartW = width - 52;

  return (
    <TouchableOpacity
      testID="season-progress-card"
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => navigation.navigate("LeagueTable")}
    >
      <View style={styles.cardHead}>
        <Ionicons name="trending-up" size={14} color={theme.colors.success} />
        <Text style={styles.cardTitle}>Season Progress</Text>
        {current ? (
          <Text style={styles.dim}>
            {ord(current.value)} now{best != null && best < current.value ? ` · best ${ord(best)}` : ""}
          </Text>
        ) : (
          <Text style={styles.dim}>No games yet</Text>
        )}
      </View>
      <LineChart
        points={points}
        width={chartW}
        min={1}
        max={(state.league || []).length || 20}
        ticks={(() => {
          const n = (state.league || []).length || 20;
          const step = n <= 12 ? 3 : n <= 20 ? 5 : 6;
          const t = [1];
          for (let v = step; v < n; v += step) t.push(v);
          return [...t, n];
        })()}
        color={theme.legible(team?.teamColor || theme.colors.accent)}
        testID="season-progress-chart"
        emptyLabel="Play a match to start the tracker"
      />
    </TouchableOpacity>
  );
}
const TITLE_ICON = { dark: require("../../assets/appicons/title-dark.png"), light: require("../../assets/appicons/title-light.png") };

function TitleScreen({ navigation }) {
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const insets = useSafeAreaInsets();
  const { compact, split } = useScreenSize();
  const brandEl = (
    <View style={styles.titleBrand}>
      <Image source={theme.mode === "light" ? TITLE_ICON.light : TITLE_ICON.dark} style={[styles.titleIcon, compact && styles.titleIconSmall]} />
      <Text style={styles.titleBig}>SportsHeart</Text>
      <Text style={styles.titleKicker}>FOOTBALL MANAGER</Text>
      <Text style={styles.titleSub}>Run a club, or live a player&apos;s career. Live 3D match day, your own ground and a whole world of football.</Text>
    </View>
  );
  const menuEl = (
    <View style={styles.titleMenu}>
      <Text style={styles.titleHead}>Your careers</Text>
      <SaveSlots navigation={navigation} />
      <TouchableOpacity testID="title-ultimate" style={styles.titleBtnAlt} onPress={() => navigation.navigate("UltimateTeam")}>
        <Ionicons name="albums" size={18} color={theme.colors.textPrimary} />
        <Text style={styles.titleBtnAltText}>Ultimate Team</Text>
      </TouchableOpacity>
      <ProRow navigation={navigation} from="title" testID="title-pro" style={{ alignSelf: "stretch", marginTop: 10 }} />
      <View style={styles.featureRow}>
        {[
          ["title-guide", "book-outline", "How to play", "Guide"],
          ["title-achievements", "trophy-outline", "Achievements", "Achievements"],
          ["title-coins", null, "Coins", "Coins"],
          ["title-settings", "settings-outline", "Settings", "Settings"],
        ].map(([id, icon, label, route]) => (
          <TouchableOpacity key={id} testID={id} style={styles.feature} onPress={() => navigation.navigate(route)}>
            {route === "Coins" ? <Coin size={19} /> : <Ionicons name={icon} size={19} color={theme.colors.accent} />}
            <Text style={styles.featureText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
  return (
    <LinearGradient colors={[theme.alpha(theme.colors.accent, theme.mode === "light" ? 0.1 : 0.16), theme.colors.primary]} style={{ flex: 1 }}>
      <ScrollView
        testID="title-screen"
        contentContainerStyle={[styles.title, split && styles.titleWide, { paddingTop: insets.top + (compact ? 16 : 36), paddingBottom: insets.bottom + 24 }, gradientEdge(headerEdge, 24)]}
        showsVerticalScrollIndicator={false}
      >
        {brandEl}
        {menuEl}
      </ScrollView>
    </LinearGradient>
  );
}

export default function PortalScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { width, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const colW = split ? Math.floor((width - 28 - 12) / 2) : width; // each column on a wide landscape screen
  const team = state.teams.find((t) => t.id === state.playerTeam);

  // Sticky compact header: fades/slides in once the hero has scrolled away
  const scrollY = useRef(new Animated.Value(0)).current;
  const [heroH, setHeroH] = useState(0);
  const [stickyOn, setStickyOn] = useState(false);
  const stickyAt = Math.max(60, (heroH || insets.top + 90) - 56);
  const stickyAtRef = useRef(stickyAt);
  stickyAtRef.current = stickyAt;
  // Created once: swapping a native-driven onScroll handler after mount is fragile
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: (e) => {
          const on = e.nativeEvent.contentOffset.y > stickyAtRef.current;
          setStickyOn((prev) => (prev === on ? prev : on));
        },
      }),
    [scrollY],
  );
  const onHeroLayout = useCallback((e) => {
    const h = Math.round(e.nativeEvent.layout.height);
    setHeroH((prev) => (prev === h ? prev : h));
  }, []);

  const data = useMemo(() => {
    if (!team) return null;
    const next = getNextFixture(state);
    const objective = getBoardObjective(state);
    // The one table order (utils/standings.js), exactly as the Standings screen sorts it
    const table = sortStandings(state.league);
    const pos = table.findIndex((e) => e.teamId === team.id) + 1;
    const entry = table.find((e) => e.teamId === team.id);
    // Newest first, by date and kick-off (a week can hold two or three games)
    const played = state.matches
      .filter((m) => m.played && (m.homeTeam === team.id || m.awayTeam === team.id))
      .sort((a, b) => (b.week || 0) - (a.week || 0) || byMatchOrder(b, a));
    const toPlay = state.matches.filter((m) => !m.played && (m.homeTeam === team.id || m.awayTeam === team.id)).length;
    // Last five, oldest → newest (left to right, like FM)
    const form = played
      .slice(0, 5)
      .reverse()
      .map((m) => {
        const home = m.homeTeam === team.id;
        const my = home ? m.homeScore : m.awayScore;
        const th = home ? m.awayScore : m.homeScore;
        const opp = teamById(state, (home ? m.awayTeam : m.homeTeam));
        return { id: m.id, r: my > th ? "W" : my === th ? "D" : "L", my, th, home, opp };
      });
    const objectives = evaluateAllObjectives(state);
    const injured = team.players.filter((p) => p.injured > 0);
    const suspended = team.players.filter((p) => p.suspended > 0);
    const avgFit = Math.round(team.players.reduce((s, p) => s + (p.fitness ?? 100), 0) / Math.max(1, team.players.length));
    const avgMorale = Math.round(team.players.reduce((s, p) => s + (p.morale ?? 75), 0) / Math.max(1, team.players.length));
    const scorers = team.players
      .map((p) => ({ p, g: p.statistics?.[state.currentSeason]?.goals || 0 }))
      .filter((x) => x.g > 0)
      .sort((a, b) => b.g - a.g)
      .slice(0, 3);
    const unread = (state.mailbox || []).filter((m) => !m.read).slice(0, 3);
    const window = (() => {
      const i = Math.max(0, pos - 3);
      const start = Math.min(i, Math.max(0, table.length - 5));
      return table.slice(start, start + 5).map((e) => ({ ...e, pos: table.indexOf(e) + 1 }));
    })();
    return { next, objective, objectives, pos, entry, form, injured, suspended, avgFit, avgMorale, scorers, unread, window, last: played[0], toPlay };
  }, [state, team]);

  if (!team) return <TitleScreen navigation={navigation} />;

  const { next, objective, objectives, pos, entry, form, injured, suspended, avgFit, avgMorale, scorers, unread, window, last, toPlay } = data;
  const opp = next ? teamById(state, (next.homeTeam === team.id ? next.awayTeam : next.homeTeam)) : null;
  const isHome = next?.homeTeam === team.id;
  // A neutral ground (a cup final): where it is; and the forecast wherever the match is played
  const venue = next ? neutralVenue(state, next) : null;
  const forecast = next ? matchConditions(state, next, teamById(state, next.homeTeam)) : null;
  // Records in the next match's competition (league table, European league phase or the cup run)
  const standMe = next ? competitionStanding(state, next, team.id) : null;
  const standOpp = next && opp ? competitionStanding(state, next, opp.id) : null;
  // On a cup / European match day the hero shows that competition instead of the league
  const cupDay = !!(next && next.isCup && next.week === state.currentWeek && standMe);
  const heroKicker = cupDay ? standMe.title || next.competition || "Cup" : state.leagueData?.leagueName || "League";
  const heroLine = cupDay
    ? `${standMe.primary}${standMe.secondary && standMe.secondary !== standMe.primary ? ` · ${standMe.secondary}` : ""}`
    : heroLeagueLine(state, pos, entry);
  const trust = state.managerTrust ?? 65;
  const trustColor = trust >= 70 ? "#22C55E" : trust >= 45 ? "#F5B942" : "#F0526B";
  const review = boardReviewStatus(state); // position under review below 45% (jobSecurity.js)
  const leagueOver = leagueFinished(state);
  const seasonOver = seasonFinished(state);
  const statusMeta = objectiveStatusMeta(objective?.status, leagueOver);

  const stickyOpacity = scrollY.interpolate({ inputRange: [stickyAt - 30, stickyAt + 10], outputRange: [0, 1], extrapolate: "clamp" });
  const stickyShift = scrollY.interpolate({ inputRange: [stickyAt - 30, stickyAt + 10], outputRange: [-12, 0], extrapolate: "clamp" });

  return (
    <View style={styles.container}>
    <Animated.ScrollView showsVerticalScrollIndicator={false}
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 24 }}
      testID="portal"
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      <LinearGradient onLayout={onHeroLayout} colors={[theme.alpha(team.teamColor || theme.colors.accent, theme.mode === "light" ? 0.16 : 0.35), theme.colors.primary]} style={[styles.hero, { paddingTop: insets.top + 14 }, gradientEdge(headerEdge, 16)]}>
        <View style={styles.heroRow}>
          <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.kicker, { color: theme.colors.textSecondary }, cupDay && { color: theme.colors.gold }]} numberOfLines={1} testID="hero-kicker">{heroKicker.toUpperCase()}</Text>
            <Text style={styles.clubName} numberOfLines={1}>{team.name}</Text>
            <Text style={styles.heroMeta} numberOfLines={1} testID="hero-meta">
              {heroLine} · Budget <Text style={fundsStyle(team.budget)} testID="hero-balance">{formatMoney(team.budget)}</Text>
            </Text>
          </View>
          <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate("Settings")}>
            <Ionicons name="settings-outline" size={18} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        </View>
      </LinearGradient>

      <View style={[styles.body, split && styles.bodySplit]}>
        {/* Wide landscape (split): the cards in two columns */}
        <View style={split ? [styles.col, { width: colW }] : styles.stack} testID={split ? "portal-col-left" : undefined}>
        <GuideCard state={state} navigation={navigation} />
        <GroundRiskBanner state={state} navigation={navigation} />
        {next && opp && (
          <TouchableOpacity testID="next-match-card" style={[styles.nextCard, next.isCup && { borderColor: theme.alpha(theme.colors.amber, 0.6) }]} activeOpacity={0.85} onPress={() => navigation.navigate("MatchDay", { matchId: next.id })}>
            <View style={styles.nextHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.kicker} numberOfLines={1} testID="next-match-when">NEXT MATCH · {matchWhen(next, state.currentSeason).toUpperCase()}</Text>
                {next.isCup ? (
                  <View style={styles.compRow}>
                    <CompetitionLogo name={next.competition} size={18} icon={next.isFriendly ? "football-outline" : "trophy"} color={theme.colors.amber} />
                    <Text style={styles.compText} numberOfLines={1}>{next.competition || "Cup"}{next.round ? ` · ${next.round}` : ""}</Text>
                  </View>
                ) : null}
              </View>
              <View style={[styles.haPill, { backgroundColor: isHome ? theme.colors.accentSoft : theme.colors.skySoft }]}>
                <Text style={[styles.haText, { color: isHome ? theme.colors.accent : theme.colors.sky }]}>{venue ? "NEUTRAL" : isHome ? "HOME" : "AWAY"}</Text>
              </View>
            </View>
            {/* Opponent name sits on the badges' centre line; the standings go in the strip below */}
            <View style={styles.nextRow}>
              <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={44} />
              <Text style={styles.vs}>vs</Text>
              <TeamBadge teamName={opp.name} teamColor={opp.teamColor} logoUrl={opp.teamLogoUrl} size={44} />
              <Text style={[styles.nextOpp, { flex: 1, marginLeft: 4 }]} numberOfLines={1} testID="next-opp-name">{opp.name}</Text>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textTertiary} />
            </View>
            {forecast ? (
              <View style={styles.nextWeather} testID="next-weather">
                <Ionicons name={weatherBadge(forecast).icon} size={13} color={theme.colors.textSecondary} />
                <Text style={[styles.dim, { flex: 1 }]} numberOfLines={1}>{venue ? `${venue.label} · ` : ""}{WEATHERS[forecast.weather].name}, {forecast.temp}°C at kick-off</Text>
              </View>
            ) : null}
            {standMe && standOpp && (
              <View style={styles.nextStrip} testID="next-standings">
                <View style={{ flex: 1 }}>
                  <Text style={styles.stripLabel} numberOfLines={1}>{team.shortName || team.name}</Text>
                  <Text style={styles.stripMain} numberOfLines={1}>{standMe.primary}</Text>
                  {standMe.secondary ? <Text style={styles.dim} numberOfLines={1}>{standMe.secondary}</Text> : null}
                </View>
                <View style={styles.stripMid}>
                  <Text style={styles.stripComp} numberOfLines={1}>{!next.isCup ? "TABLE" : next.isFriendly ? "FRIENDLIES" : next.isEuro ? competitionTag(next, state) : next.isPlayoff ? "PLAY-OFFS" : next.isSuperCup ? "SUPER CUP" : "CUP RUN"}</Text>
                </View>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={[styles.stripLabel, { textAlign: "right" }]} numberOfLines={1}>{opp.shortName || opp.name}</Text>
                  <Text style={[styles.stripMain, { textAlign: "right" }]} numberOfLines={1}>{standOpp.primary}</Text>
                  {standOpp.secondary ? <Text style={[styles.dim, { textAlign: "right" }]} numberOfLines={1}>{standOpp.secondary}</Text> : null}
                </View>
              </View>
            )}
          </TouchableOpacity>
        )}

        {/* The whole season in one list (every competition, by date) */}
        <TouchableOpacity testID="full-schedule" style={[styles.card, styles.scheduleRow]} activeOpacity={0.85} onPress={() => navigation.navigate("Schedule")}>
          <Ionicons name="calendar" size={16} color={theme.colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Full schedule</Text>
            <Text style={styles.dim} numberOfLines={1}>Every fixture this season by date · {toPlay} to play</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
        </TouchableOpacity>

        <View style={styles.card} testID="form-card">
          <View style={styles.cardHead}>
            <Ionicons name="pulse" size={14} color={theme.colors.accent} />
            <Text style={styles.cardTitle}>Form · last 5</Text>
            <Text style={styles.dim}>{form.filter((f) => f.r === "W").length}W {form.filter((f) => f.r === "D").length}D {form.filter((f) => f.r === "L").length}L</Text>
          </View>
          {form.length ? (
            <View style={styles.formRow}>
              {form.map((f) => (
                <TouchableOpacity key={f.id} testID="form-pill" style={styles.formItem} onPress={() => navigation.navigate("MatchDetail", { matchId: f.id })}>
                  <View style={[styles.formPill, { backgroundColor: f.r === "W" ? "#22C55E" : f.r === "D" ? "#F5B942" : "#F0526B" }]}>
                    <Text style={styles.formText}>{f.r}</Text>
                  </View>
                  <Text style={styles.formScore}>{f.my}-{f.th}</Text>
                  <Text style={styles.formOpp} numberOfLines={1}>{f.home ? "v" : "@"} {f.opp?.shortName || f.opp?.name?.slice(0, 3).toUpperCase() || "—"}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <Text style={styles.dim}>No games yet</Text>
          )}
        </View>

        <TouchableOpacity style={styles.card} testID="objectives-card" activeOpacity={0.85} onPress={() => navigation.navigate("Objectives")}>
          <View style={styles.cardHead}>
            <Ionicons name="flag" size={14} color={theme.colors.gold} />
            <Text style={styles.cardTitle}>Board Objectives</Text>
            <Text style={[styles.status, { color: statusMeta.color }]}>{statusMeta.label}</Text>
          </View>
          <View style={styles.confRow}>
            <Text style={styles.kicker}>BOARD CONFIDENCE</Text>
            <View style={[styles.meter, { flex: 1, marginTop: 0 }]}>
              <View style={[styles.meterFill, { width: `${trust}%`, backgroundColor: trustColor }]} />
            </View>
            <Text style={[styles.confVal, { color: trustColor }]}>{trust}%</Text>
          </View>
          {review && (
            <View testID="board-review" style={styles.reviewBox}>
              <Ionicons name="warning" size={14} color="#F0526B" />
              <Text style={styles.reviewText}>
                <Text style={{ fontWeight: "900", color: "#F0526B" }}>Position under review. </Text>
                Get confidence back to {review.target}% within {review.matchesLeft} competitive match{review.matchesLeft === 1 ? "" : "es"} or you will be dismissed.
              </Text>
            </View>
          )}
          {objectives.map((o) => (
            <ObjectiveRow key={o.id} o={o} compact />
          ))}
          <View style={styles.objFoot}>
            <Text style={styles.dim} testID="objectives-bonus">{seasonOver ? "Bonus earned this season" : "Bonus if the season ended now"}: <Text style={{ color: "#22C55E", fontWeight: "900" }}>{formatBonus(objectives.reduce((sum, o) => sum + (o.progress.achieved ? o.progress.payout : 0), 0))}</Text></Text>
            <Text style={styles.link}>All objectives ›</Text>
          </View>
        </TouchableOpacity>
        
        <SeasonProgressCard state={state} team={team} navigation={navigation} width={colW} />
        </View>
        <View style={split ? [styles.col, { width: colW }] : styles.stack} testID={split ? "portal-col-right" : undefined}>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="podium" size={14} color={theme.colors.sky} />
            <Text style={styles.cardTitle}>League Table</Text>
            <TouchableOpacity onPress={() => navigation.navigate("LeagueTable")}>
              <Text style={styles.link}>Full table</Text>
            </TouchableOpacity>
          </View>
          {window.map((e) => {
            const p = e.pos;
            const t = state.teams.find((x) => x.id === e.teamId);
            const mine = e.teamId === team.id;
            return (
              <View key={e.teamId} style={[styles.tableRow, mine && styles.tableRowMine]}>
                <Text style={styles.tablePos}>{p}</Text>
                <TeamBadge teamName={t?.name} teamColor={t?.teamColor} logoUrl={t?.teamLogoUrl} size={20} />
                <Text style={[styles.tableName, mine && { color: theme.colors.accent }]} numberOfLines={1}>{t?.name}</Text>
                <Text style={styles.tableNum}>{e.played}</Text>
                <Text style={styles.tableNum}>{e.goalsFor - e.goalsAgainst > 0 ? "+" : ""}{e.goalsFor - e.goalsAgainst}</Text>
                <Text style={[styles.tableNum, { color: theme.colors.textPrimary, fontWeight: "900" }]}>{e.points}</Text>
              </View>
            );
          })}
        </View>

        {last && (
          <TouchableOpacity style={styles.card} onPress={() => navigation.navigate("MatchDetail", { matchId: last.id })}>
            <View style={styles.cardHead}>
              <Ionicons name="time" size={14} color={theme.colors.violet} />
              <Text style={styles.cardTitle}>Last Result</Text>
              <Ionicons name="chevron-forward" size={14} color={theme.colors.textTertiary} />
            </View>
            <View style={styles.lastRow}>
              <Text style={styles.lastTeam} numberOfLines={1}>{teamById(state, last.homeTeam)?.name}</Text>
              <Text style={styles.lastScore}>{last.homeScore} - {last.awayScore}</Text>
              <Text style={[styles.lastTeam, { textAlign: "right" }]} numberOfLines={1}>{teamById(state, last.awayTeam)?.name}</Text>
            </View>
          </TouchableOpacity>
        )}

        {["cup", "leagueCup"].map((slot) => {
          const cup = state[slot]?.season === state.currentSeason ? cupOverview(state, slot) : null;
          if (!cup) return null;
          const comesIn = entryRound(cup, team.id);
          const nextTie = nextCupTie(state, team.id, cup.name);
          const nextOpp = nextTie && teamById(state, (nextTie.homeTeam === team.id ? nextTie.awayTeam : nextTie.homeTeam));
          const live = cup.rounds.find((r) => r.drawn && !r.done);
          const text = cup.winner
            ? cup.winner === team.id
              ? "Champions! 🏆"
              : `Won by ${teamById(state, cup.winner)?.name}`
            : nextTie
              ? `${nextTie.round}: ${nextTie.homeTeam === team.id || isNeutral(nextTie) ? "vs" : "@"} ${nextOpp?.name} · week ${nextTie.week}`
              : cup.userExitRound
                ? `Out in the ${cup.userExitRound}`
                : live
                  ? `We come in at the ${(live.index < (comesIn?.index ?? 0) ? comesIn : cup.rounds[live.index + 1])?.name || "next round"}`
                  : "In the next round";
          return (
            <TouchableOpacity key={slot} style={styles.card} testID={slot === "cup" ? "cup-card" : "league-cup-card"} onPress={() => navigation.navigate("Cup", { slot })}>
              <View style={styles.cardHead}>
                <CompetitionLogo name={cup.name} size={22} color={theme.colors.amber} />
                <Text style={styles.cardTitle}>{cup.name}</Text>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textTertiary} />
              </View>
              <Text style={styles.statusText}>{text}</Text>
            </TouchableOpacity>
          );
        })}

        <View style={styles.row2}>
          <TouchableOpacity style={[styles.card, { flex: 1 }]} onPress={() => navigation.navigate("Squad")}>
            <Text style={styles.kicker}>SQUAD STATUS</Text>
            <View style={styles.statusLine}>
              <Ionicons name="pulse" size={13} color="#22C55E" />
              <Text style={styles.statusText}>Fitness {avgFit}%</Text>
            </View>
            <View style={styles.statusLine}>
              <Ionicons name="happy" size={13} color={theme.colors.gold} />
              <Text style={styles.statusText}>Morale {moraleLabel(avgMorale).label}</Text>
            </View>
            <View style={styles.statusLine}>
              <Ionicons name="medkit" size={13} color={theme.colors.rose} />
              <Text style={styles.statusText}>{injured.length} injured · {suspended.length} banned</Text>
            </View>
          </TouchableOpacity>
          <View style={[styles.card, { flex: 1 }]}>
            <Text style={styles.kicker}>TOP SCORERS</Text>
            {scorers.length ? scorers.map(({ p, g }) => (
              <View key={p.id} style={styles.scorerRow}>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={20} />
                <Text style={styles.scorerName} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.scorerGoals}>{g}</Text>
              </View>
            )) : <Text style={[styles.dim, { marginTop: 8 }]}>No goals yet</Text>}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="mail" size={14} color={theme.colors.accent} />
            <Text style={styles.cardTitle}>Inbox</Text>
            <TouchableOpacity onPress={() => navigation.navigate("Mailbox")}>
              <Text style={styles.link}>Open</Text>
            </TouchableOpacity>
          </View>
          {unread.length === 0 ? (
            <Text style={styles.dim}>You're all caught up.</Text>
          ) : (
            unread.map((m) => (
              <TouchableOpacity key={m.id} style={styles.mailRow} onPress={() => navigation.navigate("Mailbox")}>
                <View style={styles.unreadDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.mailSubject} numberOfLines={1}>{m.subject}</Text>
                  <Text style={styles.dim} numberOfLines={1}>{m.body}</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        {state.weeklyReport && (
          <TouchableOpacity style={styles.card} onPress={() => navigation.navigate("Finances")}>
            <View style={styles.cardHead}>
              <Ionicons name="wallet" size={14} color={theme.colors.gold} />
              <Text style={styles.cardTitle}>Finances This Week</Text>
              <Text style={[styles.status, { color: state.weeklyReport.net >= 0 ? "#22C55E" : "#F0526B" }]}>
                {state.weeklyReport.net >= 0 ? "+" : ""}{formatMoney(state.weeklyReport.net)}
              </Text>
            </View>
            <Text style={styles.dim}>
              Income {formatMoney(state.weeklyReport.income?.total || 0)} · Costs {formatMoney(Math.abs(state.weeklyReport.costs?.total || 0))}
            </Text>
          </TouchableOpacity>
        )}

        <Text style={styles.section}>Quick Actions</Text>
        <View style={styles.quickGrid}>
          {[
            ["Tactics", "easel", "Tactics", theme.colors.accent],
            ["Training", "barbell", "Training", theme.colors.amber],
            ["Stadium", "business", "Stadium", theme.colors.sky],
            ["Academy", "school", "Academy", theme.colors.violet],
            ["Ultimate", "albums", "UltimateTeam", theme.colors.rose],
            ["Awards", "trophy", "Awards", theme.colors.gold],
            ["Cup", "trophy-outline", "Cup", theme.colors.amber],
            ["Dressing Room", "people", "Dynamics", theme.colors.accent],
            ["Objectives", "flag", "Objectives", theme.colors.amber],
            ["Tickets", "ticket", "Stadium", theme.colors.sky],
          ].map(([label, icon, route, color]) => (
            <TouchableOpacity key={label} testID={`quick-${route}`} style={styles.quick} onPress={() => navigation.navigate(route, label === "Tickets" ? { tab: "Tickets" } : undefined)}>
              <View style={[styles.quickIcon, { backgroundColor: theme.alpha(color, 0.15) }]}>
                <Ionicons name={icon} size={20} color={color} />
              </View>
              <Text style={styles.quickText}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        </View>
      </View>
    </Animated.ScrollView>

      {/* Compact sticky header — fades in once the hero scrolls out of view */}
      <Animated.View
        testID="portal-sticky-header"
        pointerEvents={stickyOn ? "auto" : "none"}
        style={[styles.sticky, { paddingTop: insets.top + 6, opacity: stickyOpacity, transform: [{ translateY: stickyShift }] }, headerEdge]}
      >
        <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={30} />
        <View style={{ flex: 1 }}>
          <Text style={styles.stickyName} numberOfLines={1}>{team.name}</Text>
          <Text style={[styles.stickyMeta, cupDay && { color: theme.colors.gold }]} numberOfLines={1}>
            {cupDay ? `${heroKicker} · ` : ""}{heroLine}{next && opp ? ` · Next: ${isHome || venue ? "vs" : "@"} ${opp.shortName || opp.name}` : ""}
          </Text>
        </View>
        <TouchableOpacity style={styles.stickyBtn} onPress={() => navigation.navigate("Settings")}>
          <Ionicons name="settings-outline" size={16} color={theme.colors.textPrimary} />
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  title: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 22, paddingHorizontal: 24 },
  titleWide: { flexDirection: "row", gap: 36 },
  titleBrand: { alignItems: "center", flexShrink: 1, maxWidth: 420 },
  titleMenu: { alignSelf: "stretch", flexShrink: 1, flexGrow: 1, maxWidth: 520, width: "100%" },
  titleHead: { fontSize: 12, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase", color: theme.colors.textTertiary, marginBottom: 8 },
  titleIcon: { width: 96, height: 96, borderRadius: 23 },
  titleIconSmall: { width: 72, height: 72, borderRadius: 17 },
  titleKicker: { fontSize: 13, fontWeight: "900", letterSpacing: 4, color: theme.colors.textSecondary },
  titleBig: { marginTop: 12, fontSize: 34, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -1 },
  titleSub: { fontSize: 14, color: theme.colors.textSecondary, textAlign: "center", lineHeight: 21, marginTop: 6 },
  titleBtnAlt: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 14, paddingHorizontal: 26, paddingVertical: 13, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: "rgba(255,255,255,0.06)" },
  titleBtnAltText: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  featureRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  feature: { flex: 1, minWidth: 0, alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 3, borderRadius: 12, backgroundColor: theme.colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  featureText: { fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary, textAlign: "center" },
  hero: { paddingHorizontal: 16, paddingBottom: 18 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary },
  clubName: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -0.5 },
  heroMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)" },
  body: { paddingHorizontal: 14, gap: 10 },
  bodySplit: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  // exact widths (colW): flex columns in a ScrollView sized to their content on a phone and ran off the screen
  col: { gap: 10 },
  stack: { gap: 10 },
  nextCard: { padding: 14, borderRadius: theme.borderRadius.lg, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.alpha(theme.colors.gold, 0.45) },
  nextHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  haPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  haText: { fontSize: 9, fontWeight: "900", letterSpacing: 0.8 },
  nextRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  vs: { fontSize: 11, fontWeight: "900", color: theme.colors.textTertiary },
  formRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  formItem: { flex: 1, alignItems: "center", gap: 3 },
  formScore: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  formOpp: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, maxWidth: 60 },
  confRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  riskBanner: { padding: 12, borderRadius: 14, borderWidth: 1, borderColor: "rgba(240,82,107,0.55)", backgroundColor: "rgba(240,82,107,0.12)", gap: 6 },
  riskHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  riskTitle: { flex: 1, fontSize: 13.5, fontWeight: "900", color: "#F0526B" },
  riskText: { fontSize: 12, lineHeight: 16, color: theme.colors.textSecondary },
  riskMissing: { fontSize: 11.5, lineHeight: 15, fontWeight: "700", color: theme.colors.textPrimary },
  riskBtn: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: "#F0526B" },
  riskBtnText: { fontSize: 12, fontWeight: "900", color: "#FFFFFF" },
  reviewBox: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 2, marginBottom: 6, padding: 8, borderRadius: 10, backgroundColor: "rgba(240,82,107,0.1)" },
  reviewText: { flex: 1, fontSize: 11, lineHeight: 15, color: theme.colors.textSecondary },
  confVal: { fontSize: 13, fontWeight: "900", minWidth: 36, textAlign: "right" },
  objFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, gap: 8 },
  nextOpp: { fontSize: 16, fontWeight: "800", color: theme.colors.textPrimary },
  compRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  compText: { flexShrink: 1, fontSize: 11, fontWeight: "800", color: theme.colors.amber },
  nextWeather: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  nextStrip: { flexDirection: "row", alignItems: "center", marginTop: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  stripLabel: { fontSize: 9, fontWeight: "800", letterSpacing: 0.8, color: theme.colors.textTertiary, textTransform: "uppercase" },
  stripMain: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary, marginTop: 2 },
  stripMid: { paddingHorizontal: 8, maxWidth: 90, alignItems: "center" },
  stripComp: { fontSize: 9, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary },
  sticky: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 8, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder, zIndex: 10, elevation: 6 },
  stickyName: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -0.2 },
  stickyMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 1 },
  stickyBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)" },
  dim: { fontSize: 11, color: theme.colors.textTertiary, lineHeight: 16 },
  link: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  row2: { flexDirection: "row", gap: 10 },
  card: { padding: 12, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  cardTitle: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  scheduleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  status: { fontSize: 11, fontWeight: "800" },
  objective: { fontSize: 16, fontWeight: "900", color: theme.colors.textPrimary, marginBottom: 4 },
  bigNum: { fontSize: 26, fontWeight: "900", marginTop: 4 },
  meter: { height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary, marginTop: 6, overflow: "hidden" },
  meterFill: { height: "100%", borderRadius: 3 },
  formPill: { width: 32, height: 26, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  formText: { fontSize: 12, fontWeight: "900", color: "#06140D" },
  tableRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5, paddingHorizontal: 4, borderRadius: 6 },
  tableRowMine: { backgroundColor: theme.colors.accentSoft },
  tablePos: { width: 18, fontSize: 11, fontWeight: "800", color: theme.colors.textSecondary, textAlign: "center" },
  tableName: { flex: 1, fontSize: 12, fontWeight: "700", color: theme.colors.textPrimary },
  tableNum: { width: 28, fontSize: 11, color: theme.colors.textSecondary, textAlign: "right" },
  lastRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  lastTeam: { flex: 1, fontSize: 13, fontWeight: "700", color: theme.colors.textPrimary },
  lastScore: { fontSize: 18, fontWeight: "900", color: theme.colors.textPrimary },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 7 },
  statusText: { fontSize: 12, color: theme.colors.textSecondary },
  scorerRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 7 },
  scorerName: { flex: 1, fontSize: 12, color: theme.colors.textPrimary },
  scorerGoals: { fontSize: 13, fontWeight: "900", color: theme.colors.accent },
  mailRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.accent },
  mailSubject: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 6 },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quick: { width: "23%", flexGrow: 1, alignItems: "center", gap: 6, paddingVertical: 12, borderRadius: theme.borderRadius.md, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  quickIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  quickText: { fontSize: 11, fontWeight: "700", color: theme.colors.textPrimary },
});
