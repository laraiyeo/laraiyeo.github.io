import React, { useState, useMemo, useRef, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Animated,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Path,
  Circle,
  Line,
  Text as SvgText,
} from "react-native-svg";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { getSeasonLength } from "../utils/weekFlow";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const TABS = ["Main", "Schedule", "Roster", "Transfers"];

// Energy tiers: 100-81=0, 80-61=-1.5, 60-41=-3, 40-21=-4.5, 20-0=-6
function getEffectiveOverall(player) {
  const base = player.overall || 60;
  const fitness = player.fitness ?? 100;
  const penalty = Math.min(6, Math.floor((100 - fitness) / 20) * 1);
  return Math.max(1, base - penalty);
}

// Country name → flag emoji (using Unicode regional indicator symbols)
const COUNTRY_FLAGS = {
  Argentina: "🇦🇷",
  Australia: "🇦🇹",
  Austria: "🇦🇹",
  Belgium: "🇧🇪",
  Brazil: "🇧🇷",
  Cameroon: "🇨🇲",
  Canada: "🇨🇦",
  Chile: "🇨🇱",
  "China PR": "🇨🇳",
  Colombia: "🇨🇴",
  Croatia: "🇭🇷",
  "Czech Republic": "🇨🇿",
  Denmark: "🇩🇰",
  Ecuador: "🇪🇨",
  Egypt: "🇪🇬",
  England: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  Finland: "🇫🇮",
  France: "🇫🇷",
  Germany: "🇩🇪",
  Ghana: "🇬🇭",
  Greece: "🇬🇷",
  Hungary: "🇭🇺",
  Iceland: "🇮🇸",
  Iran: "🇮🇷",
  Ireland: "🇮🇪",
  Italy: "🇮🇹",
  "Ivory Coast": "🇨🇮",
  Jamaica: "🇯🇲",
  Japan: "🇯🇵",
  Mexico: "🇲🇽",
  Morocco: "🇲🇦",
  Netherlands: "🇳🇱",
  "New Zealand": "🇳🇿",
  Nigeria: "🇳🇬",
  Norway: "🇳🇴",
  Paraguay: "🇵🇾",
  Peru: "🇵🇪",
  Poland: "🇵🇱",
  Portugal: "🇵🇹",
  Romania: "🇷🇴",
  Russia: "🇷🇺",
  "Saudi Arabia": "🇸🇦",
  Scotland: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
  Senegal: "🇸🇳",
  Serbia: "🇷🇸",
  Slovakia: "🇸🇰",
  Slovenia: "🇸🇮",
  "South Korea": "🇰🇷",
  Spain: "🇪🇸",
  Sweden: "🇸🇪",
  Switzerland: "🇨🇭",
  Tunisia: "🇹🇳",
  Türkiye: "🇹🇷",
  Ukraine: "🇺🇦",
  "United States": "🇺🇸",
  USA: "🇺🇸",
  Uruguay: "🇺🇾",
  Venezuela: "🇻🇪",
  Wales: "🏴󠁧󠁢󠁷󠁬󠁳󠁿",
  Algeria: "🇩🇿",
  Angola: "🇦🇴",
  "Bosnia and Herzegovina": "🇧🇦",
  "Costa Rica": "🇨🇷",
  "DR Congo": "🇨🇩",
  Ecuador: "🇪🇨",
  "El Salvador": "🇸🇻",
  Greece: "🇬🇷",
  Honduras: "🇭🇳",
  Iraq: "🇮🇶",
  Israel: "🇮🇱",
  Jamaica: "🇯🇲",
  Kosovo: "🇽🇰",
  Montenegro: "🇲🇪",
  "North Macedonia": "🇲🇰",
  Panama: "🇵🇦",
  "South Africa": "🇿🇦",
  "Trinidad and Tobago": "🇹🇹",
};
const getCountryFlag = (nationality) => COUNTRY_FLAGS[nationality] || "🏳️";

function getOrdinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

function areColorsSimilar(colorA, colorB) {
  if (!colorA || !colorB) return false;
  const a = colorA.replace("#", "");
  const b = colorB.replace("#", "");
  if (a.length < 6 || b.length < 6) return false;
  const ar = parseInt(a.slice(0, 2), 16),
    ag = parseInt(a.slice(2, 4), 16),
    ab = parseInt(a.slice(4, 6), 16);
  const br = parseInt(b.slice(0, 2), 16),
    bg = parseInt(b.slice(2, 4), 16),
    bb = parseInt(b.slice(4, 6), 16);
  const dr = ar - br,
    dg = ag - bg,
    dab = ab - bb;
  return Math.sqrt(dr * dr + dg * dg + dab * dab) <= 60;
}

function resolveMatchColors({
  homePrimary,
  homeSecondary,
  awayPrimary,
  awaySecondary,
  homeFallback,
  awayFallback,
}) {
  const homeColor = homePrimary ?? homeSecondary ?? homeFallback;
  const awayColor = awayPrimary ?? awaySecondary ?? awayFallback;
  if (!areColorsSimilar(homePrimary, awayPrimary))
    return { homeColor, awayColor };
  if (!areColorsSimilar(homePrimary, awaySecondary))
    return { homeColor, awayColor: awaySecondary ?? awayColor };
  return {
    homeColor: homeSecondary ?? homeColor,
    awayColor: awaySecondary ?? awayColor,
  };
}

// ─── Standings Tracker Chart ───
function StandingsTracker({ matches, playerTeamId, league, teamColor }) {
  const CHART_W = SCREEN_WIDTH - 72;
  const CHART_H = 160;
  const PAD = { top: 24, bottom: 28, left: 28, right: 10 };

  const positions = useMemo(() => {
    const pos = [];
    const tempLeague = league.map((e) => ({
      ...e,
      played: 0,
      points: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      won: 0,
      drawn: 0,
      lost: 0,
    }));

    // Group played matches by week
    const byWeek = {};
    matches.forEach((m) => {
      if (!m.played) return;
      if (!byWeek[m.week]) byWeek[m.week] = [];
      byWeek[m.week].push(m);
    });

    // Process weeks in order
    const weekNums = Object.keys(byWeek)
      .map(Number)
      .sort((a, b) => a - b);

    weekNums.forEach((wk) => {
      byWeek[wk].forEach((match) => {
        const homeIdx = tempLeague.findIndex(
          (e) => e.teamId === match.homeTeam,
        );
        const awayIdx = tempLeague.findIndex(
          (e) => e.teamId === match.awayTeam,
        );
        if (homeIdx < 0 || awayIdx < 0) return;
        tempLeague[homeIdx].played++;
        tempLeague[awayIdx].played++;
        tempLeague[homeIdx].goalsFor += match.homeScore;
        tempLeague[homeIdx].goalsAgainst += match.awayScore;
        tempLeague[awayIdx].goalsFor += match.awayScore;
        tempLeague[awayIdx].goalsAgainst += match.homeScore;
        if (match.homeScore > match.awayScore) {
          tempLeague[homeIdx].won++;
          tempLeague[homeIdx].points += 3;
          tempLeague[awayIdx].lost++;
        } else if (match.homeScore === match.awayScore) {
          tempLeague[homeIdx].drawn++;
          tempLeague[awayIdx].drawn++;
          tempLeague[homeIdx].points += 1;
          tempLeague[awayIdx].points += 1;
        } else {
          tempLeague[awayIdx].won++;
          tempLeague[awayIdx].points += 3;
          tempLeague[homeIdx].lost++;
        }
        tempLeague[homeIdx].goalDifference =
          tempLeague[homeIdx].goalsFor - tempLeague[homeIdx].goalsAgainst;
        tempLeague[awayIdx].goalDifference =
          tempLeague[awayIdx].goalsFor - tempLeague[awayIdx].goalsAgainst;
      });

      // After all matches in this week, record the team's position
      const sorted = [...tempLeague].sort(
        (a, b) =>
          b.points - a.points ||
          b.goalDifference - a.goalDifference ||
          b.goalsFor - a.goalsFor,
      );
      const teamPos = sorted.findIndex((e) => e.teamId === playerTeamId) + 1;
      pos.push({ week: wk, position: teamPos });
    });

    return pos;
  }, [matches, playerTeamId, league]);

  if (positions.length < 1) return null;
  const maxPos = 20;
  const chartW = CHART_W - PAD.left - PAD.right;
  const chartH = CHART_H - PAD.top - PAD.bottom;
  const stepX = chartW / Math.max(1, positions.length - 1);
  const pathD = positions
    .map((p, i) => {
      const x = PAD.left + i * stepX;
      const y = PAD.top + (p.position / maxPos) * chartH;
      return `${i === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
  const fillD = `${pathD} L ${PAD.left + (positions.length - 1) * stepX} ${PAD.top + chartH} L ${PAD.left} ${PAD.top + chartH} Z`;

  return (
    <Svg width={CHART_W} height={CHART_H}>
      <Defs>
        <LinearGradient id="posGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop
            offset="0%"
            stopColor={theme.legible(teamColor || theme.colors.accent)}
            stopOpacity="0.25"
          />
          <Stop
            offset="100%"
            stopColor={theme.legible(teamColor || theme.colors.accent)}
            stopOpacity="0.02"
          />
        </LinearGradient>
      </Defs>
      {[1, 5, 10, 15, 20].map((pos) => {
        const y = PAD.top + (pos / maxPos) * chartH;
        return (
          <React.Fragment key={pos}>
            <Line
              x1={PAD.left}
              y1={y}
              x2={CHART_W - PAD.right}
              y2={y}
              stroke={theme.colors.cardBorder}
              strokeWidth="0.5"
              strokeDasharray="4,4"
            />
            <SvgText
              x={PAD.left - 4}
              y={y + 4}
              fontSize="9"
              fill={theme.colors.textTertiary}
              textAnchor="end"
            >
              {pos}
            </SvgText>
          </React.Fragment>
        );
      })}
      <Path d={fillD} fill="url(#posGrad)" />
      <Path
        d={pathD}
        fill="none"
        stroke={theme.legible(teamColor || theme.colors.accent)}
        strokeWidth="2"
      />
      {positions.map((p, i) => {
        const x = PAD.left + i * stepX;
        const y = PAD.top + (p.position / maxPos) * chartH;
        return (
          <Circle
            key={i}
            cx={x}
            cy={y}
            r="3"
            fill={theme.legible(teamColor || theme.colors.accent)}
          />
        );
      })}
      {positions
        .filter(
          (_, i) =>
            i % Math.max(1, Math.floor(positions.length / 6)) === 0 ||
            i === positions.length - 1,
        )
        .map((p, i) => {
          const idx = positions.indexOf(p);
          const x = PAD.left + idx * stepX;
          return (
            <SvgText
              key={i}
              x={x}
              y={CHART_H - 4}
              fontSize="9"
              fill={theme.colors.textTertiary}
              textAnchor="middle"
            >
              W{p.week}
            </SvgText>
          );
        })}
    </Svg>
  );
}

// ─── Form Dots ───
function FormDots({ matches, playerTeamId, limit = 5 }) {
  const recent = matches
    .filter(
      (m) =>
        m.played &&
        (m.homeTeam === playerTeamId || m.awayTeam === playerTeamId),
    )
    .sort((a, b) => b.week - a.week)
    .slice(0, limit)
    .reverse();
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {recent.map((m, i) => {
        const isHome = m.homeTeam === playerTeamId;
        const diff = isHome
          ? m.homeScore - m.awayScore
          : m.awayScore - m.homeScore;
        const result = diff > 0 ? "W" : diff < 0 ? "L" : "D";
        const color =
          result === "W"
            ? theme.colors.win
            : result === "L"
              ? theme.colors.loss
              : theme.colors.draw;
        return (
          <View key={i} style={[styles.formDot, { backgroundColor: color }]}>
            <Text style={styles.formDotText}>{result}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ─── Schedule Match Card (top5 style) ───
function ScheduleMatchCard({ match, playerTeamId, teams, navigation, idx }) {
  if (!match) return null;
  const homeTeam = teams.find((t) => t.id === match.homeTeam);
  const awayTeam = teams.find((t) => t.id === match.awayTeam);
  const isHome = match.homeTeam === playerTeamId;
  const isPlayed = match.played;

  let result = null;
  if (isPlayed) {
    const diff = isHome
      ? match.homeScore - match.awayScore
      : match.awayScore - match.homeScore;
    result = diff > 0 ? "W" : diff < 0 ? "L" : "D";
  }
  const resultColor =
    result === "W"
      ? theme.colors.win
      : result === "L"
        ? theme.colors.loss
        : result === "D"
          ? theme.colors.draw
          : null;

  const gradId = `smc_${match.id}_${idx ?? 0}`;
  const weekLabel = `Week ${match.week}`;
  const statusLabel = isPlayed ? "Final" : "Sched.";
  const homeWinner = isPlayed && match.homeScore > match.awayScore;
  const awayWinner = isPlayed && match.awayScore > match.homeScore;
  const { homeColor, awayColor } = resolveMatchColors({
    homePrimary: homeTeam?.teamColor,
    homeSecondary: homeTeam?.teamAwayColor,
    awayPrimary: awayTeam?.teamColor,
    awaySecondary: awayTeam?.teamAwayColor,
    homeFallback: theme.colors.accent,
    awayFallback: "#f85149",
  });

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={msStyles.cardWrap}
      onPress={() => navigation.navigate("MatchDetail", { matchId: match.id })}
    >
      <View
        style={[
          msStyles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: isPlayed
              ? theme.colors.cardBorder
              : theme.colors.accent + "33",
          },
        ]}
      >
        {/* Gradient backdrop */}
        <Svg
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={homeColor} stopOpacity="0.08" />
              <Stop
                offset="40%"
                stopColor={theme.colors.surface}
                stopOpacity="0"
              />
              <Stop
                offset="60%"
                stopColor={theme.colors.surface}
                stopOpacity="0"
              />
              <Stop offset="100%" stopColor={awayColor} stopOpacity="0.08" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${gradId})`} />
        </Svg>

        <View style={msStyles.cardInner}>
          {/* Status column */}
          <View style={msStyles.statusCol}>
            <Text
              style={[msStyles.weekText, { color: theme.colors.textSecondary }]}
            >
              {weekLabel}
            </Text>
            <Text
              style={[
                msStyles.statusText,
                {
                  color: isPlayed
                    ? theme.colors.textTertiary
                    : theme.colors.accent,
                  fontWeight: isPlayed ? "500" : "700",
                },
              ]}
            >
              {statusLabel}
            </Text>
            {result && (
              <View
                style={[msStyles.resultPill, { backgroundColor: resultColor }]}
              >
                <Text style={msStyles.resultPillText}>{result}</Text>
              </View>
            )}
          </View>

          {/* Teams column */}
          <View style={msStyles.teamsCol}>
            {/* Home */}
            <View style={msStyles.teamRow}>
              <TeamBadge
                teamName={homeTeam?.displayName || homeTeam?.name}
                teamColor={homeColor}
                logoUrl={homeTeam?.teamLogoUrl}
                size={30}
              />
              <Text
                style={[
                  msStyles.teamRowName,
                  {
                    color: isPlayed
                      ? homeWinner
                        ? theme.colors.textPrimary
                        : theme.colors.textTertiary
                      : theme.colors.text,
                    fontWeight: homeWinner ? "800" : "500",
                  },
                ]}
                numberOfLines={1}
              >
                {homeTeam?.name || "Home"}
              </Text>
              {isPlayed && (
                <Text
                  style={[
                    msStyles.scoreText,
                    {
                      color: homeWinner ? homeColor : theme.colors.textTertiary,
                      fontWeight: homeWinner ? "800" : "500",
                    },
                  ]}
                >
                  {match.homeScore}
                </Text>
              )}
            </View>

            <View
              style={[
                msStyles.teamDivider,
                { backgroundColor: theme.colors.border },
              ]}
            />

            {/* Away */}
            <View style={msStyles.teamRow}>
              <TeamBadge
                teamName={awayTeam?.displayName || awayTeam?.name}
                teamColor={awayColor}
                logoUrl={awayTeam?.teamLogoUrl}
                size={30}
              />
              <Text
                style={[
                  msStyles.teamRowName,
                  {
                    color: isPlayed
                      ? awayWinner
                        ? theme.colors.textPrimary
                        : theme.colors.textTertiary
                      : theme.colors.text,
                    fontWeight: awayWinner ? "800" : "500",
                  },
                ]}
                numberOfLines={1}
              >
                {awayTeam?.name || "Away"}
              </Text>
              {isPlayed && (
                <Text
                  style={[
                    msStyles.scoreText,
                    {
                      color: awayWinner ? awayColor : theme.colors.textTertiary,
                      fontWeight: awayWinner ? "800" : "500",
                    },
                  ]}
                >
                  {match.awayScore}
                </Text>
              )}
            </View>
          </View>

          {/* Chevron */}
          <Ionicons
            name="chevron-forward"
            size={18}
            color={theme.colors.textTertiary}
          />
        </View>
      </View>
    </TouchableOpacity>
  );
}

// ─── Schedule Section (collapsible, top5 style) ───
function ScheduleSection({
  title,
  matches,
  collapsible,
  defaultExpanded = false,
  onToggle,
  playerTeamId,
  teams,
  navigation,
}) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const expanded = onToggle ? defaultExpanded : internalExpanded;
  const handleToggle = onToggle || (() => setInternalExpanded((v) => !v));

  if (matches.length === 0) return null;

  const visibleMatches = collapsible && !expanded ? [] : matches;

  return (
    <View style={{ marginBottom: 4 }}>
      <TouchableOpacity
        style={[
          msStyles.sectionHeader,
          { backgroundColor: theme.colors.surface },
        ]}
        onPress={collapsible ? handleToggle : undefined}
        activeOpacity={collapsible ? 0.7 : 1}
        disabled={!collapsible}
      >
        <Text style={[msStyles.sectionTitle, { color: theme.colors.text }]}>
          {title}
        </Text>
        {collapsible && !expanded && matches.length > 0 && (
          <View
            style={[
              msStyles.countBadge,
              { backgroundColor: theme.colors.accent + "22" },
            ]}
          >
            <Text
              style={[msStyles.countText, { color: theme.colors.textTertiary }]}
            >
              {matches.length}
            </Text>
          </View>
        )}
        {collapsible && (
          <Ionicons
            name={expanded ? "chevron-down" : "chevron-forward"}
            size={18}
            color={theme.colors.textSecondary}
          />
        )}
      </TouchableOpacity>
      {visibleMatches.map((match, idx) => (
        <ScheduleMatchCard
          key={match.id ?? idx}
          match={match}
          idx={idx}
          playerTeamId={playerTeamId}
          teams={teams}
          navigation={navigation}
        />
      ))}
    </View>
  );
}

const HomeScreen = ({ navigation }) => {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState("Main");
  const [expandedGroups, setExpandedGroups] = useState({
    FWD: true,
    __lastMatches: false,
    __upcoming: false,
  });
  const [headerHeight, setHeaderHeight] = useState(200);
  const scrollY = useRef(new Animated.Value(0)).current;

  const currentTeam = state.teams.find((t) => t.id === state.playerTeam);
  const leagueEntry = state.league.find((e) => e.teamId === state.playerTeam);
  const position = require("../utils/standings").standingPosition(state.league, state.playerTeam);

  // Move all derived data + hooks before any early returns
  const teamMatches = (state.matches || []).filter(
    (m) => m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam,
  );
  const playedMatches = teamMatches
    .filter((m) => m.played)
    .sort((a, b) => b.week - a.week);
  const upcomingMatches = teamMatches
    .filter((m) => !m.played)
    .sort((a, b) => a.week - b.week);
  const bestMatch = playedMatches.reduce((best, m) => {
    const isH = m.homeTeam === state.playerTeam;
    const gd =
      (isH ? m.homeScore : m.awayScore) - (isH ? m.awayScore : m.homeScore);
    if (!best || gd > best.gd) return { match: m, gd };
    return best;
  }, null);
  const totalGoals = playedMatches.reduce(
    (s, m) => s + (m.homeTeam === state.playerTeam ? m.homeScore : m.awayScore),
    0,
  );
  const totalConceded = playedMatches.reduce(
    (s, m) => s + (m.homeTeam === state.playerTeam ? m.awayScore : m.homeScore),
    0,
  );
  const cleanSheets = playedMatches.filter(
    (m) => (m.homeTeam === state.playerTeam ? m.awayScore : m.homeScore) === 0,
  ).length;
  const topScorer = useMemo(() => {
    if (!currentTeam || !currentTeam.players) return null;
    const goalCounts = {};
    currentTeam.players.forEach((p) => {
      goalCounts[p.id] = p.statistics?.[state.currentSeason]?.goals || 0;
    });
    playedMatches.forEach((m) => {
      (m.events || []).forEach((ev) => {
        if (ev.type === "goal") {
          const scorer = currentTeam.players.find(
            (p) => p.id === ev.playerId || p.name === ev.player,
          );
          if (scorer) {
            goalCounts[scorer.id] = (goalCounts[scorer.id] || 0) + 1;
          }
        }
      });
    });
    let best = null;
    Object.entries(goalCounts).forEach(([pid, goals]) => {
      if (goals > 0 && (!best || goals > best.goals)) {
        const player = currentTeam.players.find((p) => p.id === pid);
        if (player) best = { player, goals };
      }
    });
    return best;
  }, [currentTeam, playedMatches, state.currentSeason]);

  const toggleGroup = (pos) => {
    setExpandedGroups((prev) => ({ ...prev, [pos]: !prev[pos] }));
  };

  // Sticky header animations
  const threshold = Math.max(headerHeight - 40, 80);
  const stickyOpacity = scrollY.interpolate({
    inputRange: [threshold, threshold + 40],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const stickyMiniHeight = scrollY.interpolate({
    inputRange: [threshold, threshold + 40],
    outputRange: [0, 56 + (insets.top || 0)],
    extrapolate: "clamp",
  });

  // Early return AFTER all hooks
  if (!state.initialized || !state.playerTeam || !currentTeam) {
    // If not initialized at all, show "New Game" launcher
    if (!state.initialized || state.teams.length === 0) {
      return (
        <View
          style={[
            styles.container,
            { justifyContent: "center", alignItems: "center" },
          ]}
        >
          <View style={{ alignItems: "center", paddingHorizontal: 32 }}>
            <Ionicons name="football" size={64} color={theme.colors.accent} />
            <Text style={[styles.selectTitle, { marginTop: 20 }]}>
              Football Manager
            </Text>
            <Text
              style={[
                styles.selectSubtitle,
                { textAlign: "center", marginTop: 8, marginBottom: 32 },
              ]}
            >
              Build your squad with real FIFA data — choose a league, pick a
              team, and lead them to glory.
            </Text>
            <TouchableOpacity
              style={{
                backgroundColor: theme.colors.accent,
                paddingHorizontal: 40,
                paddingVertical: 16,
                borderRadius: 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
              onPress={() => navigation.navigate("LeagueSelect")}
            >
              <Ionicons name="play" size={20} color="#fff" />
              <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>
                New Game
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    // Old-style team selection (for legacy random init)
    return (
      <View style={styles.container}>
        <View style={styles.selectHeader}>
          <Text style={styles.selectTitle}>Football Manager</Text>
          <Text style={styles.selectSubtitle}>Choose your team to begin</Text>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.selectGrid}>
          {state.teams.map((team) => (
            <TouchableOpacity
              key={team.id}
              style={styles.teamCard}
              onPress={() =>
                dispatch({
                  type: gameActions.SELECT_TEAM,
                  payload: { teamId: team.id },
                })
              }
            >
              <View style={styles.teamBadge}>
                <Text style={styles.teamBadgeText}>
                  {team.name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 3)}
                </Text>
              </View>
              <Text style={styles.teamCardName} numberOfLines={1}>
                {team.name}
              </Text>
              <Text style={styles.teamCardOVR}>
                OVR{" "}
                {Math.round(
                  team.players.reduce((s, p) => s + p.overall, 0) /
                    team.players.length,
                )}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  }

  const renderHeader = () => (
    <View
      style={[styles.header, { paddingTop: insets.top + 16 }]}
      onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
    >
      <View style={styles.headerContent}>
        <TeamBadge
          teamName={currentTeam.displayName || currentTeam.name}
          teamColor={currentTeam.teamColor}
          logoUrl={currentTeam.teamLogoUrl}
          size={80}
          style={[styles.headerBadge]}
        />
        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle}>
            {currentTeam.displayName || currentTeam.name}
          </Text>
          <Text style={styles.headerSubtitle}>
            {state.leagueData?.leagueName || "League"} • Season{" "}
            {state.currentSeason} • Week {state.currentWeek}/{getSeasonLength(state)}
          </Text>
          <View style={styles.headerMeta}>
            {position > 0 && (
              <View
                style={[
                  styles.posBadge,
                  {
                    backgroundColor:
                      position <= 4
                        ? theme.colors.success + "33"
                        : position >= 18
                          ? theme.colors.error + "33"
                          : theme.colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.posBadgeText,
                    {
                      color:
                        position <= 4
                          ? theme.colors.success
                          : position >= 18
                            ? theme.colors.error
                            : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {position}
                  {getOrdinal(position)}
                </Text>
              </View>
            )}
            <FormDots matches={state.matches} playerTeamId={state.playerTeam} />
          </View>
        </View>
      </View>
      <View style={styles.quickStats}>
        {[
          { v: leagueEntry?.played || 0, l: "P", c: theme.colors.textPrimary },
          { v: leagueEntry?.won || 0, l: "W", c: theme.colors.success },
          { v: leagueEntry?.drawn || 0, l: "D", c: theme.colors.draw },
          { v: leagueEntry?.lost || 0, l: "L", c: theme.colors.error },
          {
            v: leagueEntry?.points || 0,
            l: "PTS",
            c: theme.colors.textPrimary,
          },
        ].map((s, i) => (
          <View key={i} style={styles.quickStat}>
            <Text style={[styles.quickStatValue, { color: s.c }]}>{s.v}</Text>
            <Text style={styles.quickStatLabel}>{s.l}</Text>
          </View>
        ))}
      </View>
      <TouchableOpacity
        style={styles.tacticsButton}
        onPress={() => navigation.navigate("Tactics")}
      >
        <Ionicons
          name="options-outline"
          size={16}
          color={theme.colors.accent}
        />
        <Text style={styles.tacticsButtonText}>
          Manage Tactics ({currentTeam.formation})
        </Text>
        <Ionicons
          name="chevron-forward"
          size={16}
          color={theme.colors.textTertiary}
        />
      </TouchableOpacity>
    </View>
  );

  const renderTabs = () => (
    <View style={styles.tabBar}>
      {TABS.map((tab) => (
        <TouchableOpacity
          key={tab}
          style={[
            styles.tabButton,
            activeTab === tab && styles.tabButtonActive,
          ]}
          onPress={() => setActiveTab(tab)}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.tabLabel,
              {
                color:
                  activeTab === tab
                    ? theme.colors.accent
                    : theme.colors.textSecondary,
                fontWeight: activeTab === tab ? "700" : "400",
              },
            ]}
          >
            {tab}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderMainTab = () => (
    <View style={styles.tabContent}>
      {state.weeklyReport && (
        <View style={styles.bubble}>
          <View style={styles.sectionBubble}>
            <Text style={styles.sectionBubbleText}>Weekly Report</Text>
          </View>
          <View style={styles.weeklyReportRow}>
            <View style={styles.weeklyReportItem}>
              <Text style={styles.weeklyReportLabel}>Income</Text>
              <Text style={[styles.weeklyReportValue, { color: theme.colors.accent }]}>
                +${((state.weeklyReport.income?.total || 0) / 1000000).toFixed(2)}M
              </Text>
            </View>
            <View style={styles.weeklyReportItem}>
              <Text style={styles.weeklyReportLabel}>Costs</Text>
              <Text style={[styles.weeklyReportValue, { color: theme.colors.rose }]}>
                -${(Math.abs(state.weeklyReport.costs?.total || 0) / 1000000).toFixed(2)}M
              </Text>
            </View>
            <View style={styles.weeklyReportItem}>
              <Text style={styles.weeklyReportLabel}>Net</Text>
              <Text
                style={[
                  styles.weeklyReportValue,
                  {
                    color:
                      (state.weeklyReport.net || 0) >= 0
                        ? theme.colors.accent
                        : theme.colors.rose,
                  },
                ]}
              >
                {(state.weeklyReport.net || 0) >= 0 ? "+" : "-"}$
                {(Math.abs(state.weeklyReport.net || 0) / 1000000).toFixed(2)}M
              </Text>
            </View>
          </View>
          <View style={styles.weeklyReportLines}>
            {(state.weeklyReport.income?.lines || []).map((l, i) => (
              <View key={`inc-${i}`} style={styles.weeklyReportLine}>
                <Ionicons name={l.icon} size={12} color={l.color} />
                <Text style={styles.weeklyReportLineLabel}>{l.label}</Text>
                <Text style={[styles.weeklyReportLineValue, { color: theme.colors.accent }]}>
                  +${(l.amount / 1000).toFixed(0)}K
                </Text>
              </View>
            ))}
            {(state.weeklyReport.costs?.lines || []).map((l, i) => (
              <View key={`cost-${i}`} style={styles.weeklyReportLine}>
                <Ionicons name={l.icon} size={12} color={l.color} />
                <Text style={styles.weeklyReportLineLabel}>{l.label}</Text>
                <Text style={[styles.weeklyReportLineValue, { color: theme.colors.rose }]}>
                  -${(Math.abs(l.amount) / 1000).toFixed(0)}K
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
      {playedMatches.length >= 1 && (
        <View style={styles.bubble}>
          <View style={styles.sectionBubble}>
            <Text style={styles.sectionBubbleText}>Season Progress</Text>
          </View>
          <StandingsTracker
            matches={state.matches}
            playerTeamId={state.playerTeam}
            league={state.league}
            teamColor={theme.colors.accent}
          />
        </View>
      )}
      {bestMatch && bestMatch.match && (
        <View style={styles.bubble}>
          <View style={styles.sectionBubble}>
            <Text style={styles.sectionBubbleText}>Best Match</Text>
          </View>
          <ScheduleMatchCard
            match={bestMatch.match}
            playerTeamId={state.playerTeam}
            teams={state.teams}
            navigation={navigation}
            idx={0}
          />
        </View>
      )}
      <View style={styles.bubble}>
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>Season Stats</Text>
        </View>
        <View style={styles.statsGrid}>
          {[
            { v: totalGoals, l: "Goals Scored" },
            { v: totalConceded, l: "Goals Conceded" },
            { v: cleanSheets, l: "Clean Sheets" },
            {
              v: leagueEntry
                ? (leagueEntry.goalsFor - leagueEntry.goalsAgainst > 0
                    ? "+"
                    : "") +
                  (leagueEntry.goalsFor - leagueEntry.goalsAgainst)
                : 0,
              l: "GD",
            },
          ].map((s, i) => (
            <View key={i} style={styles.statCard}>
              <Text style={styles.statCardValue}>{s.v}</Text>
              <Text style={styles.statCardLabel}>{s.l}</Text>
            </View>
          ))}
        </View>
      </View>
      {topScorer && topScorer.goals > 0 && (
        <View style={styles.bubble}>
          <View style={styles.sectionBubble}>
            <Text style={styles.sectionBubbleText}>Top Scorer</Text>
          </View>
          <TouchableOpacity
            style={styles.topScorerRow}
            onPress={() =>
              navigation.navigate("PlayerDetail", {
                player: topScorer.player,
                team: currentTeam,
              })
            }
          >
            <PlayerFace
              name={topScorer.player.name}
              faceUrl={topScorer.player.playerFaceUrl}
              playerId={topScorer.player.id}
              size={48}
              color={theme.colors.accent + "30"}
              style={styles.topScorerAvatar}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.topScorerName}>{topScorer.player.name}</Text>
              <Text style={styles.topScorerPos}>
                {topScorer.player.position} • OVR{" "}
                {getEffectiveOverall(topScorer.player)}
              </Text>
            </View>
            <View style={{ alignItems: "center" }}>
              <Text
                style={{
                  fontSize: 24,
                  fontWeight: "800",
                  color: theme.colors.success,
                }}
              >
                {topScorer.goals / 2}
              </Text>
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "600",
                  color: theme.colors.textTertiary,
                }}
              >
                Goals
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  const renderScheduleTab = () => {
    const currentWeekMatches = teamMatches
      .filter((m) => m.week === state.currentWeek)
      .sort((a, b) => a.week - b.week);
    const upcomingFiltered = teamMatches
      .filter((m) => !m.played && m.week > state.currentWeek)
      .sort((a, b) => a.week - b.week);

    return (
      <View style={{ paddingBottom: 8 }}>
        {/* Current Week — always visible */}
        <ScheduleSection
          title={`Current Week (${state.currentWeek})`}
          matches={currentWeekMatches}
          collapsible={false}
          defaultExpanded={true}
          playerTeamId={state.playerTeam}
          teams={state.teams}
          navigation={navigation}
        />

        {/* Last Matches — collapsible */}
        <ScheduleSection
          title="Last Matches"
          matches={playedMatches}
          collapsible={true}
          defaultExpanded={!!expandedGroups.__lastMatches}
          onToggle={() =>
            setExpandedGroups((prev) => ({
              ...prev,
              __lastMatches: !prev.__lastMatches,
            }))
          }
          playerTeamId={state.playerTeam}
          teams={state.teams}
          navigation={navigation}
        />

        {/* Upcoming — collapsible */}
        <ScheduleSection
          title="Upcoming"
          matches={upcomingFiltered}
          collapsible={true}
          defaultExpanded={!!expandedGroups.__upcoming}
          onToggle={() =>
            setExpandedGroups((prev) => ({
              ...prev,
              __upcoming: !prev.__upcoming,
            }))
          }
          playerTeamId={state.playerTeam}
          teams={state.teams}
          navigation={navigation}
        />
      </View>
    );
  };

  const renderRosterTab = () => {
    const posColor = (p) => theme.getPositionColor(p.position);
    const groupByPos = (players, pos) =>
      players
        .filter((p) => p.position === pos)
        .sort((a, b) => b.overall - a.overall);
    const groups = [
      { pos: "FWD", title: "Attackers" },
      { pos: "MID", title: "Midfielders" },
      { pos: "DEF", title: "Defenders" },
      { pos: "GK", title: "Goalkeepers" },
    ];
    return (
      <View style={styles.tabContent}>
        {groups.map(({ pos, title }) => {
          const players = groupByPos(currentTeam.players, pos);
          if (!players.length) return null;
          const isExpanded = expandedGroups[pos] ?? false;
          return (
            <View key={pos}>
              {/* Group header — collapsible like top5 */}
              <TouchableOpacity
                style={[
                  styles.rosterGroupHeader,
                  { backgroundColor: theme.colors.surface },
                ]}
                onPress={() => toggleGroup(pos)}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.rosterGroupTitle,
                    { color: theme.colors.text },
                  ]}
                >
                  {title}
                </Text>
                <View
                  style={[
                    styles.rosterGroupCount,
                    { backgroundColor: posColor(players[0]) + "1a" },
                  ]}
                >
                  <Text
                    style={[
                      styles.rosterGroupCountText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {players.length}
                  </Text>
                </View>
                <Ionicons
                  name={isExpanded ? "chevron-down" : "chevron-forward"}
                  size={18}
                  color={theme.colors.textSecondary}
                />
              </TouchableOpacity>

              {isExpanded &&
                players.map((p) => {
                  const seasonStats = p.statistics?.[state.currentSeason];
                  const goals = seasonStats?.goals || 0;
                  const assists = seasonStats?.assists || 0;
                  const apps = new Set(
                    (seasonStats?.matches || [])
                      .filter(
                        (m) =>
                          m.statType === "appearance" ||
                          m.statType === "substitute_appearance",
                      )
                      .map((m) => m.matchId),
                  ).size;
                  const minutes = seasonStats?.minutesPlayed || 0;
                  const isGK = p.position === "GK";
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={styles.rosterCard}
                      onPress={() =>
                        navigation.navigate("PlayerDetail", {
                          player: p,
                          team: currentTeam,
                        })
                      }
                      activeOpacity={0.8}
                    >
                      <View style={styles.rosterTopRow}>
                        {/* Headshot circle */}
                        <View style={styles.rosterHeadshotCol}>
                          <View
                            style={[
                              styles.rosterHeadshotWrap,
                              { backgroundColor: posColor(p) + "30" },
                            ]}
                          >
                            <PlayerFace
                              name={p.name}
                              faceUrl={p.playerFaceUrl}
                              playerId={p.id}
                              size={64}
                              color={posColor(p) + "50"}
                              style={styles.rosterHeadshot}
                            />
                            {/* OVR badge top-left */}
                            <View
                              style={[
                                styles.rosterOvrBadge,
                                { borderColor: posColor(p) },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.rosterOvrText,
                                  { color: posColor(p) },
                                ]}
                              >
                                {getEffectiveOverall(p)}
                              </Text>
                            </View>
                            {/* Position badge bottom-right */}
                            <View
                              style={[
                                styles.rosterPosBadge,
                                { backgroundColor: posColor(p) },
                              ]}
                            >
                              <Text style={styles.rosterPosBadgeText}>
                                {p.originalPositions?.split(",")[0]?.trim() ||
                                  pos}
                              </Text>
                            </View>
                            {/* Age badge top-right */}
                            <View style={styles.rosterAgeBadge}>
                              <Text
                                style={[
                                  styles.rosterAgeText,
                                  { color: theme.colors.textTertiary },
                                ]}
                              >
                                {p.age}
                              </Text>
                            </View>
                            {/* Country flag bottom-left */}
                            {p.nationality && (
                              <View style={styles.rosterCountryBadge}>
                                <Text style={{ fontSize: 14 }}>
                                  {getCountryFlag(p.nationality)}
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>

                        {/* Info column */}
                        <View style={styles.rosterInfoCol}>
                          <Text
                            style={[
                              styles.rosterCardName,
                              { color: theme.colors.text },
                            ]}
                            numberOfLines={2}
                          >
                            {p.jerseyNumber > 0 && (
                              <Text
                                style={{ color: theme.colors.textSecondary }}
                              >
                                {p.jerseyNumber} ·{" "}
                              </Text>
                            )}
                            {p.name}
                          </Text>
                          <View style={styles.rosterCardMeta}>
                            <Text
                              style={[
                                styles.rosterCardMetaText,
                                { color: theme.colors.textTertiary },
                              ]}
                            >
                              ${((p.value || 0) / 1000000).toFixed(1)}M value
                            </Text>
                            <Text
                              style={[
                                styles.rosterCardMetaText,
                                { color: theme.colors.textTertiary },
                              ]}
                            >
                              {p.contract || 0}yr contract
                            </Text>
                          </View>
                        </View>
                      </View>

                      {/* Stats row */}
                      <View
                        style={[
                          styles.rosterStatsRow,
                          { borderTopColor: theme.colors.border },
                        ]}
                      >
                        <View style={styles.rosterStatItem}>
                          <Text
                            style={[
                              styles.rosterStatValue,
                              { color: theme.colors.text },
                            ]}
                          >
                            {apps}
                          </Text>
                          <Text
                            style={[
                              styles.rosterStatLabel,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            APP
                          </Text>
                        </View>
                        <View style={styles.rosterStatItem}>
                          <Text
                            style={[
                              styles.rosterStatValue,
                              { color: theme.colors.text },
                            ]}
                          >
                            {goals}
                          </Text>
                          <Text
                            style={[
                              styles.rosterStatLabel,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            {isGK ? "GC" : "GLS"}
                          </Text>
                        </View>
                        <View style={styles.rosterStatItem}>
                          <Text
                            style={[
                              styles.rosterStatValue,
                              { color: theme.colors.text },
                            ]}
                          >
                            {assists}
                          </Text>
                          <Text
                            style={[
                              styles.rosterStatLabel,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            {isGK ? "CS" : "AST"}
                          </Text>
                        </View>
                        <View style={styles.rosterStatItem}>
                          <Text
                            style={[
                              styles.rosterStatValue,
                              { color: theme.colors.text },
                            ]}
                          >
                            {minutes}
                          </Text>
                          <Text
                            style={[
                              styles.rosterStatLabel,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            MP
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
            </View>
          );
        })}
      </View>
    );
  };

  const renderTransfersTab = () => {
    const history = (state.transferHistory || []).filter(
      (t) => t.season === state.currentSeason,
    );
    const sorted = [...history].sort(
      (a, b) => (b.timestamp || 0) - (a.timestamp || 0),
    );

    return (
      <View style={styles.tabContent}>
        {sorted.length === 0 ? (
          <View style={styles.bubble}>
            <View style={styles.sectionBubble}>
              <Text style={styles.sectionBubbleText}>Transfer Activity</Text>
            </View>
            <Text
              style={{
                fontSize: 13,
                color: theme.colors.textSecondary,
                textAlign: "center",
                paddingVertical: 20,
              }}
            >
              No transfers yet this season. Visit the Transfers tab to make
              signings.
            </Text>
          </View>
        ) : (
          <View style={styles.bubble}>
            <View style={styles.sectionBubble}>
              <Text style={styles.sectionBubbleText}>
                Transfer Activity ({sorted.length})
              </Text>
            </View>
            {sorted.map((t, i) => {
              const isIn = t.type === "IN";
              const posColor = theme.getPositionColor(t.position);
              // Look up player face URL from current team roster
              const playerData = currentTeam?.players?.find(
                (p) => String(p.id) === String(t.playerId),
              );

              return (
                <View
                  key={i}
                  style={[
                    styles.transferRow,
                    i < sorted.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.colors.border,
                    },
                  ]}
                >
                  {/* Direction indicator */}
                  <View
                    style={[
                      styles.transferDirBadge,
                      {
                        backgroundColor: isIn
                          ? theme.colors.success + "22"
                          : theme.colors.error + "22",
                      },
                    ]}
                  >
                    <Ionicons
                      name={isIn ? "arrow-down" : "arrow-up"}
                      size={14}
                      color={isIn ? theme.colors.success : theme.colors.error}
                    />
                  </View>

                  {/* Player face/initials */}
                  <PlayerFace
                    name={t.playerName}
                    faceUrl={playerData?.playerFaceUrl}
                    playerId={t.playerId}
                    size={36}
                    color={posColor + "30"}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.transferName,
                        { color: theme.colors.text },
                      ]}
                    >
                      {t.playerName}
                    </Text>
                    <Text
                      style={[
                        styles.transferMeta,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      {t.position} • {t.overall} OVR • Age {t.age}
                    </Text>
                  </View>

                  {/* Amount */}
                  <Text
                    style={[
                      styles.transferAmount,
                      {
                        color: isIn ? theme.colors.error : theme.colors.success,
                      },
                    ]}
                  >
                    ${(t.amount / 1000000).toFixed(1)}M
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Animated.ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: false },
        )}
        stickyHeaderIndices={[1]}
      >
        {/* [0] Hero Header */}
        {renderHeader()}

        {/* [1] Sticky: mini banner + tabs */}
        <View style={{ backgroundColor: theme.colors.surface }}>
          {/* Mini banner slides in on scroll */}
          <Animated.View
            style={{
              height: stickyMiniHeight,
              opacity: stickyOpacity,
              overflow: "hidden",
            }}
          >
            <View
              style={[
                styles.stickyMiniContent,
                { paddingTop: insets.top + 10 },
              ]}
            >
              <TeamBadge
                teamName={currentTeam.displayName || currentTeam.name}
                teamColor={currentTeam.teamColor}
                logoUrl={currentTeam.teamLogoUrl}
                size={40}
                style={[styles.stickyMiniBadge]}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[styles.stickyMiniName, { color: theme.colors.text }]}
                  numberOfLines={1}
                >
                  {currentTeam.name}
                </Text>
              </View>
              {position > 0 && (
                <View
                  style={[
                    styles.posBadge,
                    {
                      backgroundColor:
                        position <= 4
                          ? theme.colors.success + "33"
                          : position >= 18
                            ? theme.colors.error + "33"
                            : theme.colors.surface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.posBadgeText,
                      {
                        color:
                          position <= 4
                            ? theme.colors.success
                            : position >= 18
                              ? theme.colors.error
                              : theme.colors.textSecondary,
                      },
                    ]}
                  >
                    {position}
                    {getOrdinal(position)}
                  </Text>
                </View>
              )}
            </View>
          </Animated.View>

          {/* Tab bar */}
          {renderTabs()}
        </View>

        {activeTab === "Main" && renderMainTab()}
        {activeTab === "Schedule" && renderScheduleTab()}
        {activeTab === "Roster" && renderRosterTab()}
        {activeTab === "Transfers" && renderTransfersTab()}
        <View style={{ height: 30 }} />
      </Animated.ScrollView>
    </View>
  );
};

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  scrollContent: { paddingBottom: 20 },
  selectHeader: {
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  selectTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  selectSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  selectGrid: { flexDirection: "row", flexWrap: "wrap", padding: 12, gap: 8 },
  teamCard: {
    width: (SCREEN_WIDTH - 40) / 2,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  teamBadge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: theme.colors.accent + "33",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  teamBadgeText: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  teamCardName: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    textAlign: "center",
  },
  teamCardOVR: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  header: {
    paddingTop: 56,
    paddingBottom: 16,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },

  // Sticky mini header
  stickyMiniContent: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 6,
    paddingTop: 10,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  stickyMiniBadge: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  stickyMiniBadgeText: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  stickyMiniName: {
    fontSize: 15,
    fontWeight: "700",
  },

  // Schedule section headers (top5 style)
  scheduleSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    gap: 8,
  },
  scheduleSectionTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    color: theme.colors.text,
  },
  scheduleCountBadge: {
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  scheduleCountText: {
    fontSize: 11,
    fontWeight: "700",
  },
  headerContent: { flexDirection: "row", alignItems: "center", gap: 14 },
  headerBadge: {
    width: 65,
    height: 65,
    alignItems: "center",
    justifyContent: "center",
  },
  headerBadgeText: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  headerInfo: { flex: 1 },
  headerTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  posBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 },
  posBadgeText: { fontSize: 13, fontWeight: "800" },
  quickStats: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  quickStat: { alignItems: "center" },
  quickStatValue: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  quickStatLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    marginTop: 2,
  },
  tacticsButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  tacticsButtonText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.accent,
  },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
    backgroundColor: theme.colors.secondary,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabButtonActive: { borderBottomColor: theme.colors.accent },
  tabLabel: { fontSize: 13, fontWeight: "600" },
  tabContent: { paddingTop: 6 },
  bubble: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    marginHorizontal: 12,
    marginTop: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  sectionBubble: {
    backgroundColor: theme.colors.accent + "22",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignSelf: "flex-start",
    marginBottom: 10,
  },
  sectionBubbleText: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    color: theme.colors.accent,
  },
  formDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  formDotText: { fontSize: 10, fontWeight: "800", color: "#fff" },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statCard: {
    flex: 1,
    minWidth: "45%",
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  statCardValue: {
    fontSize: 22,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  statCardLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    marginTop: 4,
  },
  weeklyReportRow: {
    flexDirection: "row",
    gap: 8,
  },
  weeklyReportItem: {
    flex: 1,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.sm,
    padding: 10,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  weeklyReportLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
  },
  weeklyReportValue: {
    fontSize: 15,
    fontWeight: "800",
    marginTop: 3,
  },
  weeklyReportLines: {
    marginTop: 10,
    gap: 5,
  },
  weeklyReportLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  weeklyReportLineLabel: {
    flex: 1,
    fontSize: 11,
    color: theme.colors.textSecondary,
  },
  weeklyReportLineValue: {
    fontSize: 11,
    fontWeight: "700",
  },
  topScorerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  topScorerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.accent + "33",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.accent + "44",
  },
  topScorerInitials: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  topScorerName: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  topScorerPos: {
    fontSize: 11,
    color: theme.colors.textTertiary,
    marginTop: 2,
  },
  matchCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    overflow: "hidden",
    marginBottom: 8,
    backgroundColor: theme.colors.primary,
  },
  matchCardInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  matchWeek: { width: 40, alignItems: "center" },
  matchWeekText: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.textTertiary,
  },
  resultBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },
  resultText: { fontSize: 10, fontWeight: "800", color: "#fff" },
  matchTeams: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  matchTeamName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.textPrimary,
    textAlign: "center",
  },
  matchScore: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    minWidth: 50,
    textAlign: "center",
  },
  matchVs: {
    fontSize: 12,
    color: theme.colors.textTertiary,
    fontWeight: "600",
  },

  // Roster group header (top5 style)
  rosterGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    marginTop: 14,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  rosterGroupTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  rosterGroupCount: {
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  rosterGroupCountText: { fontSize: 11, fontWeight: "700" },

  // Roster card (top5 style)
  rosterCard: {
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
  },
  rosterTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  rosterHeadshotCol: {
    width: 88,
    alignItems: "center",
  },
  rosterHeadshotWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    overflow: "visible",
  },
  rosterHeadshot: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  rosterInitials: {
    fontSize: 18,
    fontWeight: "800",
  },
  rosterOvrBadge: {
    position: "absolute",
    top: -2,
    left: -8,
    minWidth: 24,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    borderWidth: 1.5,
    backgroundColor: theme.colors.primary,
  },
  rosterOvrText: { fontSize: 10, fontWeight: "800" },
  rosterPosBadge: {
    position: "absolute",
    right: -6,
    bottom: -3,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#FFFFFF",
  },
  rosterPosBadgeText: { fontSize: 8, fontWeight: "800", color: "#fff" },
  rosterAgeBadge: {
    position: "absolute",
    top: -2,
    right: -4,
    minWidth: 22,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.primary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  rosterAgeText: { fontSize: 9, fontWeight: "700" },
  rosterCountryBadge: {
    position: "absolute",
    bottom: -4,
    left: -4,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.primary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  rosterInfoCol: { flex: 1 },
  rosterCardName: { fontSize: 14, fontWeight: "700" },
  rosterCardMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 4,
  },
  rosterCardMetaText: { fontSize: 11 },
  rosterStatsRow: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  rosterStatItem: {
    minWidth: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  rosterStatValue: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  rosterStatLabel: { fontSize: 10, marginTop: 1, fontWeight: "600" },

  // Transfer history rows
  transferRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
  },
  transferDirBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  transferAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  transferAvatarText: { fontSize: 13, fontWeight: "800" },
  transferName: { fontSize: 14, fontWeight: "600" },
  transferMeta: { fontSize: 11, marginTop: 2 },
  transferAmount: { fontSize: 15, fontWeight: "800" },
});

// ─── Schedule Section Styles (top5 MatchesSection style) ───
const msStyles = trackStyles({
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    marginTop: 14,
    marginBottom: 2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  countBadge: {
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  countText: {
    fontSize: 11,
    fontWeight: "700",
  },
  // Match card
  cardWrap: {
    marginHorizontal: 12,
    marginTop: 8,
  },
  card: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 10,
  },
  // Status column
  statusCol: {
    width: 56,
    alignItems: "center",
    gap: 2,
  },
  weekText: {
    fontSize: 10,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  statusText: {
    fontSize: 11,
    fontWeight: "600",
  },
  resultPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    marginTop: 4,
  },
  resultPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#fff",
  },
  // Teams column
  teamsCol: {
    flex: 1,
  },
  teamRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 3,
  },
  teamDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 44,
    marginVertical: 2,
  },
  teamBadgeSmall: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  teamBadgeSmallText: {
    fontSize: 9,
    fontWeight: "800",
  },
  teamRowName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "500",
  },
  scoreText: {
    fontSize: 16,
    minWidth: 22,
    textAlign: "right",
  },
});

export default HomeScreen;
