import React, {
  useState,
  useMemo,
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
} from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  RefreshControl,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Defs, LinearGradient, Stop, Rect } from "react-native-svg";
import { useGame } from "../context/GameContext";
import { gameActions, generateSeasonSummary } from "../utils/gameState";
import { startNextSeason } from "../utils/worldFlow";
import {
  simulateWeekMatches,
  updateLeagueTable,
  processAIMatchStats,
  generateTOTW,
} from "../utils/matchSimulation";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { updatePlayerBadges } from "../utils/badgeSystem";
import { getSeasonLength, getContinueAction, pendingReplies } from "../utils/weekFlow";

import { teamById } from "../utils/teamLookup";
// Auto-sim tracing; flip to console.log when debugging (logging on every render slows native builds).
const debugLog = () => {};

/** Short badge for a cup-style fixture: UCL / UEL / UECL, PLAY-OFF, or CUP. */
const compTag = (m) => {
  if (m.isEuro) return /conference/i.test(m.competition || "") ? "UECL" : /europa/i.test(m.competition || "") ? "UEL" : "UCL";
  if (m.isPlayoff) return "PLAY-OFF";
  return "CUP";
};

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const WEEK_ITEM_W = 72;
const WEEK_FADE_W = 40;
const WEEK_BAR_H = 48;
const GRID_GAP = 8;
const GRID_PAD = 12;
const CARD_WIDTH = (SCREEN_WIDTH - GRID_PAD * 2 - GRID_GAP) / 2;

// ─── Helpers ───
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

// Generate a deterministic kick-off time for a match based on its id
function getMatchKickoff(match) {
  const slots = [
    { h24: 10, m: 30, label: "10:30 AM" },
    { h24: 11, m: 0, label: "11:00 AM" },
    { h24: 11, m: 30, label: "11:30 AM" },
    { h24: 12, m: 0, label: "12:00 PM" },
    { h24: 12, m: 30, label: "12:30 PM" },
    { h24: 13, m: 0, label: "1:00 PM" },
    { h24: 13, m: 30, label: "1:30 PM" },
    { h24: 14, m: 0, label: "2:00 PM" },
    { h24: 14, m: 30, label: "2:30 PM" },
    { h24: 15, m: 0, label: "3:00 PM" },
  ];
  const hash =
    typeof match.id === "number"
      ? match.id
      : String(match.id)
          .split("")
          .reduce((a, c) => a + c.charCodeAt(0), 0);
  const slotIdx = hash % slots.length;
  const slot = slots[slotIdx];
  const ampm = slot.h24 >= 12 ? "PM" : "AM";
  const displayH = slot.h24 > 12 ? slot.h24 - 12 : slot.h24;
  const displayM = String(slot.m).padStart(2, "0");
  return {
    time: `${displayH}:${displayM}`,
    ampm,
    sortOrder: slot.h24 * 60 + slot.m,
  };
}

// ─── Week Picker Bar ───
function WeekPickerBar({ weeks, selectedWeek, onSelect, currentWeek, theme }) {
  const scrollRef = useRef(null);
  const [scrollW, setScrollW] = useState(0);
  const selectedIdx = weeks.indexOf(selectedWeek);

  const scrollToIdx = useCallback(
    (idx, animated = true) => {
      if (!scrollRef.current || scrollW === 0) return;
      const maxOffset = Math.max(0, weeks.length * WEEK_ITEM_W - scrollW);
      const raw = idx * WEEK_ITEM_W - (scrollW / 2 - WEEK_ITEM_W / 2);
      scrollRef.current.scrollTo({
        x: Math.max(0, Math.min(raw, maxOffset)),
        animated,
      });
    },
    [scrollW, weeks.length],
  );

  React.useEffect(() => {
    if (selectedIdx < 0 || scrollW === 0) return;
    const t = setTimeout(() => scrollToIdx(selectedIdx, true), 80);
    return () => clearTimeout(t);
  }, [selectedWeek, selectedIdx, scrollToIdx, scrollW]);

  return (
    <View
      style={[
        weekBarStyles.outerWrapper,
        { backgroundColor: theme.colors.secondary },
      ]}
    >
      <View style={weekBarStyles.wrapper}>
        <View
          style={weekBarStyles.scrollArea}
          onLayout={(e) => setScrollW(e.nativeEvent.layout.width)}
        >
          <ScrollView
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
          >
            {weeks.map((wk, idx) => {
              const isSelected = wk === selectedWeek;
              const isCurrent = wk === currentWeek;
              const dist = Math.abs(idx - selectedIdx);
              const opacity =
                dist === 0 ? 1 : dist === 1 ? 0.6 : dist === 2 ? 0.35 : 0.18;
              return (
                <TouchableOpacity
                  key={wk}
                  style={weekBarStyles.item}
                  onPress={() => onSelect(wk)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      weekBarStyles.itemText,
                      {
                        color: isSelected
                          ? theme.colors.accent
                          : isCurrent
                            ? theme.colors.success
                            : theme.colors.text,
                        fontWeight: isSelected
                          ? "700"
                          : isCurrent
                            ? "700"
                            : "500",
                        opacity,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    Week {wk}
                  </Text>
                  <View
                    style={[
                      weekBarStyles.itemIndicator,
                      {
                        backgroundColor: isSelected
                          ? theme.colors.accent
                          : isCurrent
                            ? theme.colors.success + "88"
                            : "transparent",
                      },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {/* Left fade */}
          <Svg
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: WEEK_FADE_W,
              height: WEEK_BAR_H,
            }}
            width={WEEK_FADE_W}
            height={WEEK_BAR_H}
            pointerEvents="none"
          >
            <Defs>
              <LinearGradient id="wfL" x1="0%" y1="0%" x2="100%" y2="0%">
                <Stop
                  offset="0%"
                  stopColor={theme.colors.secondary}
                  stopOpacity="1"
                />
                <Stop
                  offset="100%"
                  stopColor={theme.colors.secondary}
                  stopOpacity="0"
                />
              </LinearGradient>
            </Defs>
            <Rect
              x={0}
              y={0}
              width={WEEK_FADE_W}
              height={WEEK_BAR_H}
              fill="url(#wfL)"
            />
          </Svg>
          {/* Right fade */}
          <Svg
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              width: WEEK_FADE_W,
              height: WEEK_BAR_H,
            }}
            width={WEEK_FADE_W}
            height={WEEK_BAR_H}
            pointerEvents="none"
          >
            <Defs>
              <LinearGradient id="wfR" x1="100%" y1="0%" x2="0%" y2="0%">
                <Stop
                  offset="0%"
                  stopColor={theme.colors.secondary}
                  stopOpacity="1"
                />
                <Stop
                  offset="100%"
                  stopColor={theme.colors.secondary}
                  stopOpacity="0"
                />
              </LinearGradient>
            </Defs>
            <Rect
              x={0}
              y={0}
              width={WEEK_FADE_W}
              height={WEEK_BAR_H}
              fill="url(#wfR)"
            />
          </Svg>
        </View>
        {/* Current week button */}
        <TouchableOpacity
          style={[
            weekBarStyles.currentBtn,
            {
              backgroundColor:
                selectedWeek === currentWeek
                  ? theme.colors.accent + "33"
                  : "transparent",
              borderColor: theme.colors.accent + "66",
            },
          ]}
          onPress={() => onSelect(currentWeek)}
        >
          <Ionicons name="today" size={16} color={theme.colors.accent} />
        </TouchableOpacity>
      </View>
      <View
        style={[
          weekBarStyles.separator,
          { backgroundColor: theme.colors.border },
        ]}
      />
    </View>
  );
}

// ─── Grid Card Gradient ───
function CardGradient({ gradId, homeColor, awayColor, cardHeight }) {
  const safeH = Math.max(cardHeight || 1, 1);
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width={CARD_WIDTH}
      height={safeH}
      viewBox={`0 0 ${CARD_WIDTH} ${safeH}`}
      preserveAspectRatio="none"
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id={`cg_${gradId}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop
            offset="0%"
            stopColor={homeColor || "#58a6ff"}
            stopOpacity="0.30"
          />
          <Stop
            offset="35%"
            stopColor={homeColor || "#58a6ff"}
            stopOpacity="0"
          />
          <Stop
            offset="65%"
            stopColor={awayColor || "#f85149"}
            stopOpacity="0"
          />
          <Stop
            offset="100%"
            stopColor={awayColor || "#f85149"}
            stopOpacity="0.30"
          />
        </LinearGradient>
      </Defs>
      <Rect
        x={0}
        y={0}
        width={CARD_WIDTH}
        height={safeH}
        fill={`url(#cg_${gradId})`}
      />
    </Svg>
  );
}

// ─── Match Grid Card ───
function MatchGridCard({
  match,
  teams,
  lookup,
  playerTeamId,
  navigation,
  gIdx,
  isCurrentWeek,
}) {
  const [cardH, setCardH] = useState(0);
  const homeTeam = teams.find((t) => t.id === match.homeTeam) || teamById(lookup, match.homeTeam);
  const awayTeam = teams.find((t) => t.id === match.awayTeam) || teamById(lookup, match.awayTeam);
  const isPlayerMatch =
    match.homeTeam === playerTeamId || match.awayTeam === playerTeamId;
  const isPlayed = match.played;
  const homeWins = isPlayed && match.homeScore > match.awayScore;
  const awayWins = isPlayed && match.awayScore > match.homeScore;

  const { homeColor, awayColor } = resolveMatchColors({
    homePrimary: homeTeam?.teamColor,
    homeSecondary: homeTeam?.teamAwayColor,
    awayPrimary: awayTeam?.teamColor,
    awaySecondary: awayTeam?.teamAwayColor,
    homeFallback: theme.colors.accent,
    awayFallback: "#f85149",
  });

  // Use symbolic name or short name for display
  const homeAbbr = homeTeam
    ? homeTeam.shortName ||
      homeTeam.symbolicName ||
      homeTeam.name.substring(0, 3).toUpperCase()
    : "HOM";
  const awayAbbr = awayTeam
    ? awayTeam.shortName ||
      awayTeam.symbolicName ||
      awayTeam.name.substring(0, 3).toUpperCase()
    : "AWY";

  // Kickoff time
  const kickoff = getMatchKickoff(match);

  // Status
  let statusLine1 = "";
  let statusLine2 = "";
  if (isPlayed) {
    statusLine1 = "FT";
  } else {
    statusLine1 = kickoff.time;
    statusLine2 = kickoff.ampm;
  }

  // Result for player team
  let playerResult = null;
  if (isPlayed && isPlayerMatch) {
    const isHome = match.homeTeam === playerTeamId;
    const diff = isHome
      ? match.homeScore - match.awayScore
      : match.awayScore - match.homeScore;
    playerResult = diff > 0 ? "W" : diff < 0 ? "L" : "D";
  }

  // Play button only on current week for player's unplayed match
  const showPlayButton = isCurrentWeek && isPlayerMatch && !isPlayed;

  const handlePress = () => {
    if (showPlayButton) {
      navigation.navigate("MatchDay", { matchId: match.id });
    } else {
      navigation.navigate("MatchDetail", { matchId: match.id });
    }
  };

  return (
    <TouchableOpacity
      style={[
        gridStyles.card,
        {
          backgroundColor: theme.colors.surfaceSecondary,
          width: CARD_WIDTH,
          borderColor: isPlayerMatch
            ? theme.colors.accent + "66"
            : theme.colors.cardBorder,
          borderWidth: isPlayerMatch ? 1.5 : StyleSheet.hairlineWidth,
        },
      ]}
      onLayout={(e) => {
        const h = Math.round(e.nativeEvent.layout.height || 0);
        if (h !== cardH) setCardH(h);
      }}
      activeOpacity={0.8}
      onPress={handlePress}
    >
      <CardGradient
        gradId={gIdx}
        homeColor={homeColor}
        awayColor={awayColor}
        cardHeight={cardH}
      />

      {match.isCup && (
        <View style={{ position: "absolute", top: 6, left: 6, zIndex: 2, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(255,176,32,0.18)" }}>
          <Ionicons name="trophy" size={9} color="#FFB020" />
          <Text style={{ fontSize: 8, fontWeight: "900", color: "#FFB020" }}>{match.shootout ? `PENS ${match.shootout.home}-${match.shootout.away}` : compTag(match)}</Text>
        </View>
      )}

      {/* Player match indicator */}
      {isPlayerMatch && (
        <View
          style={[
            gridStyles.playerBadge,
            { backgroundColor: theme.colors.accent + "30" },
          ]}
        >
          <Ionicons name="football" size={14} color={theme.colors.accent} />
        </View>
      )}

      {/* Status */}
      <View style={gridStyles.cardTop}>
        {isPlayed ? (
          <Text
            style={[
              gridStyles.statusText,
              { color: theme.colors.textSecondary },
            ]}
          >
            {statusLine1}
          </Text>
        ) : (
          <>
            <Text style={[gridStyles.statusText, { color: theme.colors.text }]}>
              {statusLine1}
            </Text>
            {statusLine2 ? (
              <Text
                style={[
                  gridStyles.statusSub,
                  { color: theme.colors.textTertiary },
                ]}
              >
                {statusLine2}
              </Text>
            ) : null}
          </>
        )}
      </View>

      {/* Teams side by side */}
      <View style={gridStyles.teamsRow}>
        {/* Home */}
        <View style={gridStyles.teamSide}>
          {isPlayed ? (
            <View style={gridStyles.scoreCell}>
              <Text
                style={[
                  gridStyles.scoreText,
                  {
                    color: homeWins ? theme.colors.accent : theme.colors.text,
                    fontWeight: homeWins ? "800" : "400",
                    opacity: !homeWins && !awayWins ? 1 : !homeWins ? 0.55 : 1,
                  },
                ]}
              >
                {match.homeScore ?? "\u2014"}
              </Text>
              {homeTeam?.teamLogoUrl && (
                <TeamBadge
                  teamName={homeTeam?.displayName || homeTeam?.name}
                  teamColor={homeColor}
                  logoUrl={homeTeam?.teamLogoUrl}
                  size={30}
                  style={gridStyles.scoreLogoOverlay}
                />
              )}
            </View>
          ) : (
            <TeamBadge
              teamName={homeTeam?.displayName || homeTeam?.name}
              teamColor={homeColor}
              logoUrl={homeTeam?.teamLogoUrl}
              size={50}
              style={{ borderColor: homeColor + "44" }}
            />
          )}
          <Text
            style={[
              gridStyles.teamAbbr,
              {
                color: isPlayed
                  ? homeWins
                    ? theme.colors.text
                    : theme.colors.textTertiary
                  : theme.colors.text,
                fontWeight: homeWins ? "700" : "500",
              },
            ]}
          >
            {homeAbbr}
          </Text>
        </View>

        <View
          style={[gridStyles.divider, { backgroundColor: theme.colors.border }]}
        />

        {/* Away */}
        <View style={gridStyles.teamSide}>
          {isPlayed ? (
            <View style={gridStyles.scoreCell}>
              <Text
                style={[
                  gridStyles.scoreText,
                  {
                    color: awayWins ? theme.colors.accent : theme.colors.text,
                    fontWeight: awayWins ? "800" : "400",
                    opacity: !homeWins && !awayWins ? 1 : !awayWins ? 0.55 : 1,
                  },
                ]}
              >
                {match.awayScore ?? "\u2014"}
              </Text>
              {awayTeam?.teamLogoUrl && (
                <TeamBadge
                  teamName={awayTeam?.displayName || awayTeam?.name}
                  teamColor={awayColor}
                  logoUrl={awayTeam?.teamLogoUrl}
                  size={30}
                  style={gridStyles.scoreLogoOverlay}
                />
              )}
            </View>
          ) : (
            <TeamBadge
              teamName={awayTeam?.displayName || awayTeam?.name}
              teamColor={awayColor}
              logoUrl={awayTeam?.teamLogoUrl}
              size={50}
              style={{ borderColor: awayColor + "44" }}
            />
          )}
          <Text
            style={[
              gridStyles.teamAbbr,
              {
                color: isPlayed
                  ? awayWins
                    ? theme.colors.text
                    : theme.colors.textTertiary
                  : theme.colors.text,
                fontWeight: awayWins ? "700" : "500",
              },
            ]}
          >
            {awayAbbr}
          </Text>
        </View>
      </View>

      {/* Footer */}
      <View
        style={[gridStyles.cardFooter, { borderTopColor: theme.colors.border }]}
      >
        {isPlayerMatch && playerResult && (
          <View
            style={[
              gridStyles.resultPill,
              {
                backgroundColor:
                  playerResult === "W"
                    ? theme.colors.win + "33"
                    : playerResult === "L"
                      ? theme.colors.loss + "33"
                      : theme.colors.draw + "33",
              },
            ]}
          >
            <Text
              style={[
                gridStyles.resultPillText,
                {
                  color:
                    playerResult === "W"
                      ? theme.colors.win
                      : playerResult === "L"
                        ? theme.colors.loss
                        : theme.colors.draw,
                },
              ]}
            >
              {playerResult}
            </Text>
          </View>
        )}
        {showPlayButton && (
          <View
            style={[
              gridStyles.playPill,
              { backgroundColor: theme.colors.accent + "22" },
            ]}
          >
            <Ionicons name="play" size={10} color={theme.colors.accent} />
            <Text
              style={[gridStyles.playPillText, { color: theme.colors.accent }]}
            >
              Play
            </Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

// ─── Main Match Screen ───
const MatchScreen = ({ navigation }) => {
  const { state, dispatch } = useGame();
  const [selectedWeek, setSelectedWeek] = useState(state.currentWeek);
  const [refreshing, setRefreshing] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const hasAutoSimmed = useRef(false);
  // Cache early-match simulation results so they render immediately (no flash)
  const earlyMatchCacheRef = useRef({ week: null, matches: null });

  const seasonLength = getSeasonLength(state);
  const allWeeks = useMemo(
    () => Array.from({ length: seasonLength }, (_, i) => i + 1),
    [seasonLength],
  );

  // Matches for selected week — sorted by kickoff time ascending (earliest first)
  // If we have cached early-match results (from auto-sim), merge them in
  // so they display as played immediately without a visible flash
  const weekMatches = useMemo(() => {
    const base = state.matches
      .filter((m) => m.week === selectedWeek)
      .sort((a, b) => {
        const aKO = getMatchKickoff(a);
        const bKO = getMatchKickoff(b);
        return aKO.sortOrder - bKO.sortOrder;
      });

    const cache = earlyMatchCacheRef.current;
    if (cache.week === selectedWeek && cache.matches) {
      const cachedIds = new Set(cache.matches.map((m) => m.id));
      const merged = base.map((m) =>
        cachedIds.has(m.id) ? cache.matches.find((c) => c.id === m.id) || m : m,
      );
      debugLog(
        "[weekMatches] cache HIT for week",
        selectedWeek,
        "- merged",
        cachedIds.size,
        "cached matches",
      );
      return merged;
    }
    debugLog(
      "[weekMatches] cache MISS for week",
      selectedWeek,
      "- base count:",
      base.length,
      "all played:",
      base.every((m) => m.played),
    );
    return base;
  }, [state.matches, selectedWeek]);

  // A week can hold a league game and a cup tie: the unplayed one comes first
  const playerMatch =
    weekMatches.find((m) => !m.played && (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam)) ||
    weekMatches.find((m) => m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam);

  // Reset auto-sim flag when player finishes their match
  useEffect(() => {
    if (playerMatch?.played) {
      hasAutoSimmed.current = false;
    }
  }, [playerMatch?.played]);

  const allPlayed = weekMatches.every((m) => m.played);
  const isCurrentWeek = selectedWeek === state.currentWeek;
  const isSeasonComplete =
    state.currentWeek >= seasonLength &&
    state.matches.filter((m) => m.week === seasonLength).every((m) => m.played);

  // Simulate AI matches for current week (non-player matches that haven't been played yet)
  const simulateAIMatches = async () => {
    setSimulating(true);
    try {
      const currentRankingBefore =
        state.league.findIndex((e) => e.teamId === state.playerTeam) + 1;

      const simulatedMatches = simulateWeekMatches(
        state.matches,
        state.teams,
        state.currentWeek,
        state.playerTeam,
      );
      const updatedMatches = state.matches.map((m) => {
        const sim = simulatedMatches.find((sm) => sm.id === m.id);
        return sim || m;
      });

      let updatedLeague = [...state.league];
      simulatedMatches.forEach((m) => {
        updatedLeague = updateLeagueTable(updatedLeague, m, state.teams);
      });
      updatedLeague.sort(
        (a, b) =>
          b.points - a.points ||
          b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst),
      );

      const currentRankingAfter =
        updatedLeague.findIndex((e) => e.teamId === state.playerTeam) + 1;
      const rankingChange = currentRankingBefore - currentRankingAfter;

      // Track AI match player stats and compute ratings
      let latestMatches = updatedMatches;
      if (simulatedMatches.length > 0) {
        const {
          statActions,
          allRatings,
          updatedMatches: matchesWithRatings,
        } = processAIMatchStats(
          simulatedMatches,
          state.teams,
          state.currentSeason,
        );
        // Batch dispatch all AI stats in a single reducer pass
        if (statActions.length > 0) {
          dispatch({
            type: "BATCH_UPDATE_PLAYER_STATS",
            payload: statActions,
          });
        }
        if (matchesWithRatings && matchesWithRatings.length > 0) {
          latestMatches = updatedMatches.map(
            (m) => matchesWithRatings.find((um) => um.id === m.id) || m,
          );
        }
      }

      // Single consolidated dispatch for matches + league
      dispatch({
        type: "UPDATE_MATCHES_AND_LEAGUE",
        payload: { matches: latestMatches, league: updatedLeague },
      });

      // Generate TOTW from ALL played matches this week
      const allWeekRatings = [];
      latestMatches
        .filter((m) => m.week === state.currentWeek && m.played)
        .forEach((m) => {
          const ratingEvents = (m.events || []).filter(
            (e) => e.type === "match_rating",
          );
          ratingEvents.forEach((e) => {
            const team = teamById(state, e.teamId);
            const player = team?.players?.find((p) => p.id === e.playerId);
            allWeekRatings.push({
              playerId: e.playerId,
              teamId: e.teamId,
              teamName: team?.name || "Unknown",
              position: player?.position || "MID",
              rating: e.rating,
              matchId: m.id,
              playerName: e.player,
            });
          });
        });
      const totw = generateTOTW(allWeekRatings, state.currentWeek);
      if (totw) {
        dispatch({ type: gameActions.SET_TOTW, payload: totw });
        // Send TOTW mail if any player's team is the user's team
        const myTeamTOTW = totw.entries.filter(
          (e) => e.teamId === state.playerTeam,
        );
        if (myTeamTOTW.length > 0) {
          const names = myTeamTOTW.map((e) => e.playerName).join(", ");
          dispatch({
            type: gameActions.ADD_MAIL,
            payload: {
              id: `totw_wk${state.currentWeek}_${Date.now()}`,
              subject: `Team of the Week - Week ${state.currentWeek}`,
              body: `Congratulations! ${names} ${myTeamTOTW.length > 1 ? "have" : "has"} been selected for the Team of the Week for Week ${state.currentWeek}. Great performance on the pitch!`,
              type: "totw",
              read: false,
              week: state.currentWeek,
              season: state.currentSeason,
              timestamp: Date.now(),
            },
          });
        }
      }

      if (rankingChange !== 0) {
        dispatch({
          type: "UPDATE_RANKING_CHANGE",
          payload: {
            previousRanking: currentRankingBefore,
            change: rankingChange,
          },
        });
      }

      dispatch({ type: gameActions.REDUCE_SUSPENSIONS, payload: {} });
      dispatch({ type: gameActions.REDUCE_INJURIES, payload: {} });

      // ── Energy drain for ALL teams after AI matches ──
      // Collect every team's stamina update and dispatch once — dispatching
      // per team caused 20+ sequential reducer passes (and 20+ full re-renders)
      // which is what made "simulate week" feel slow.
      const staminaBatch = [];
      simulatedMatches.forEach((match) => {
        [match.homeTeam, match.awayTeam].forEach((teamId) => {
          const team = teamById(state, teamId);
          if (!team) return;

          // Find subbed-in players from this match
          const subEvents = (match.events || []).filter(
            (e) => e.type === "substitution",
          );
          const subbedInIds = new Set(
            subEvents.map((e) => e.playerInId).filter(Boolean),
          );
          const subbedOutMinute = {};
          const subbedInMinute = {};
          subEvents.forEach((e) => {
            if (e.playerOutId) subbedOutMinute[e.playerOutId] = e.minute || 90;
            if (e.playerInId) subbedInMinute[e.playerInId] = e.minute || 45;
          });

          const starters = team.players
            .filter((p) => !p.injured && !p.suspended)
            .slice(0, 11);
          const bench = team.players
            .filter((p) => !p.injured && !p.suspended)
            .slice(11);
          const staminaUpdates = {};

          starters.forEach((p) => {
            const maxEnergy = (p.physical || 70) * 4;
            // Check if this starter was subbed out
            const outMin = subbedOutMinute[p.id];
            const minutesPlayed = outMin != null ? outMin : 90;

            // Drain based on intensity/mentality and minutes played
            const drainMod =
              ((team.intensity || 50) - 50) / 100 +
              (team.mentality === "offensive"
                ? 0.5
                : team.mentality === "defensive"
                  ? -0.5
                  : 0);
            const baseDrain = p.position === "GK" ? 0.15 : 2;
            const totalDrain =
              Math.max(0.05, baseDrain + drainMod) * minutesPlayed;
            const permanentLoss = totalDrain * 0.5;
            const newEnergy = Math.max(0, maxEnergy - permanentLoss);
            staminaUpdates[p.id] = Math.round((newEnergy / maxEnergy) * 100);
          });

          bench.forEach((p) => {
            const maxEnergy = (p.physical || 70) * 4;
            const currentFitness = p.fitness ?? 100;
            const currentEnergy = (currentFitness / 100) * maxEnergy;

            if (subbedInIds.has(p.id)) {
              // This bench player came on as sub — drain them
              const minutesPlayed = 90 - (subbedInMinute[p.id] || 45);
              const drainMod =
                ((team.intensity || 50) - 50) / 100 +
                (team.mentality === "offensive"
                  ? 0.5
                  : team.mentality === "defensive"
                    ? -0.5
                    : 0);
              const baseDrain = 2; // outfield only (GKs rarely subbed)
              const totalDrain =
                Math.max(0.05, baseDrain + drainMod) * minutesPlayed;
              const permanentLoss = totalDrain * 0.5;
              const newEnergy = Math.max(0, maxEnergy - permanentLoss);
              staminaUpdates[p.id] = Math.round((newEnergy / maxEnergy) * 100);
            } else {
              // Didn't play — bench recovery: 25% of max energy
              const recovered = Math.min(
                maxEnergy,
                currentEnergy + maxEnergy * 0.25,
              );
              staminaUpdates[p.id] = Math.round((recovered / maxEnergy) * 100);
            }
          });

          staminaBatch.push({ teamId: team.id, updates: staminaUpdates });
        });
      });

      if (staminaBatch.length > 0) {
        dispatch({
          type: gameActions.BATCH_UPDATE_STAMINA,
          payload: staminaBatch,
        });
      }

      // Update badges for all players after AI matches.
      // NOTE: updatePlayerBadges mutates the player object in place, so we must
      // clone before calling it — otherwise we mutate the previous state tree
      // and React never sees a change (and memoised screens go stale).
      const teamsWithBadges = state.teams.map((team) => ({
        ...team,
        players: team.players.map((p) => {
          const clone = { ...p };
          updatePlayerBadges(clone);
          return clone;
        }),
      }));
      dispatch({
        type: gameActions.UPDATE_ALL_TEAMS,
        payload: { teams: teamsWithBadges },
      });
    } catch (e) {
      console.error("AI simulation error:", e);
    } finally {
      setSimulating(false);
    }
  };

  // Simulate week: player match → navigate to MatchDetail, AI matches → simulate here
  const handleSimulateWeek = async () => {
    if (!isCurrentWeek) {
      setSelectedWeek(state.currentWeek);
      return;
    }

    const pMatch = playerMatch;

    if (pMatch && !pMatch.played) {
      // Navigate to MatchDetail for player's match simulation
      navigation.navigate("MatchDay", { matchId: pMatch.id });
    } else {
      // No player match or already played — simulate AI matches
      await simulateAIMatches();
    }
  };

  const handleAdvanceWeek = () => {
    // Must-reply mail (or a pending club decision) gates the week, exactly
    // like the global Continue button: send the manager to the inbox instead.
    const gate = getContinueAction(state);
    if (gate.type === "mail") {
      navigation.navigate("Mailbox", { mailId: gate.mailId });
      return;
    }
    if (gate.type === "event" || gate.type === "sacked") return;
    // Clear early-match cache when advancing to new week
    earlyMatchCacheRef.current = { week: null, matches: null };
    debugLog(
      "[AdvanceWeek] cleared cache, advancing from",
      state.currentWeek,
      "to",
      state.currentWeek + 1,
    );
    dispatch({ type: gameActions.ADVANCE_WEEK });
    setSelectedWeek(state.currentWeek + 1);
  };

  const handleSeasonAdvance = () => {
    // ADVANCE_SEASON pays merit + qualification prize money itself
    if (generateSeasonSummary(state)) {
      startNextSeason(state, dispatch);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    setSelectedWeek(state.currentWeek);
    setRefreshing(false);
  };

  // Auto-simulate earlier AI matches when screen loads for current week
  const prevWeekRef = useRef(state.currentWeek);
  useFocusEffect(
    useCallback(() => {
      setSelectedWeek(state.currentWeek);
      if (state.currentWeek !== prevWeekRef.current) {
        hasAutoSimmed.current = false;
        prevWeekRef.current = state.currentWeek;
      }
    }, [state.currentWeek]),
  );

  // Separate effect for auto-sim so it responds to match data changes
  // useLayoutEffect runs synchronously BEFORE paint, preventing the
  // visible flash of "scheduled" → "played" matches
  useLayoutEffect(() => {
    debugLog("[AutoSim] effect fired", {
      isCurrentWeek,
      hasAutoSimmed: hasAutoSimmed.current,
      playerMatchId: playerMatch?.id,
      playerPlayed: playerMatch?.played,
    });

    if (!isCurrentWeek || hasAutoSimmed.current) return;
    if (!playerMatch || playerMatch.played) return;

    const playerKO = getMatchKickoff(playerMatch).sortOrder;
    const earlierUnplayed = weekMatches.filter(
      (m) =>
        !m.played &&
        m.id !== playerMatch.id &&
        m.homeTeam !== state.playerTeam &&
        m.awayTeam !== state.playerTeam &&
        getMatchKickoff(m).sortOrder < playerKO,
    );

    if (earlierUnplayed.length === 0) {
      debugLog("[AutoSim] no earlier unplayed matches, skipping");
      return;
    }

    debugLog(
      "[AutoSim] simulating",
      earlierUnplayed.length,
      "early matches",
    );
    hasAutoSimmed.current = true;

    const simulated = simulateWeekMatches(
      state.matches,
      state.teams,
      state.currentWeek,
      state.playerTeam,
    );

    const earlierIds = new Set(earlierUnplayed.map((m) => m.id));
    const earlySimResults = simulated.filter((s) => earlierIds.has(s.id));

    // Cache early match results so weekMatches memo picks them up immediately
    // This prevents the flash of "scheduled" → "played" on first render
    if (earlySimResults.length > 0) {
      earlyMatchCacheRef.current = {
        week: state.currentWeek,
        matches: earlySimResults,
      };
      debugLog(
        "[AutoSim] cached",
        earlySimResults.length,
        "early matches for week",
        state.currentWeek,
      );
    }

    const updatedMatches = state.matches.map((m) => {
      if (earlierIds.has(m.id)) {
        const sim = simulated.find((s) => s.id === m.id);
        return sim || m;
      }
      return m;
    });

    let updatedLeague = [...state.league];
    updatedMatches
      .filter((m) => earlierIds.has(m.id) && m.played)
      .forEach((m) => {
        updatedLeague = updateLeagueTable(updatedLeague, m, state.teams);
      });
    updatedLeague.sort(
      (a, b) =>
        b.points - a.points ||
        b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst),
    );

    dispatch({
      type: "UPDATE_MATCHES_AND_LEAGUE",
      payload: { matches: updatedMatches, league: updatedLeague },
    });

    // Track AI match player stats
    const earlySimulated = simulated.filter((s) => earlierIds.has(s.id));
    if (earlySimulated.length > 0) {
      const { statActions, updatedMatches: matchesWithRatings } =
        processAIMatchStats(earlySimulated, state.teams, state.currentSeason);
      // Batch dispatch all AI stats in a single reducer pass
      if (statActions.length > 0) {
        dispatch({
          type: "BATCH_UPDATE_PLAYER_STATS",
          payload: statActions,
        });
      }
      // Re-dispatch matches with match_rating events
      if (matchesWithRatings && matchesWithRatings.length > 0) {
        const finalUpdated = updatedMatches.map(
          (m) => matchesWithRatings.find((um) => um.id === m.id) || m,
        );
        dispatch({
          type: "UPDATE_MATCHES_AND_LEAGUE",
          payload: { matches: finalUpdated, league: updatedLeague },
        });
      }
    }
  }, [isCurrentWeek, playerMatch?.id, playerMatch?.played, weekMatches.length]);

  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.primary }}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Match Hub</Text>
        <Text style={styles.headerSubtitle}>
          {playerTeam?.name || "No Team"} • Season {state.currentSeason}
          {playerTeam
            ? ` • ${state.league.findIndex((e) => e.teamId === state.playerTeam) + 1}${getOrdinal(state.league.findIndex((e) => e.teamId === state.playerTeam) + 1)}`
            : ""}
        </Text>
      </View>

      {/* Week Picker */}
      <WeekPickerBar
        weeks={allWeeks}
        selectedWeek={selectedWeek}
        onSelect={setSelectedWeek}
        currentWeek={state.currentWeek}
        theme={theme}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* Action Buttons */}
        {isCurrentWeek && !allPlayed && (
          <TouchableOpacity
            style={[
              styles.actionButton,
              { backgroundColor: theme.colors.accent },
              simulating && { opacity: 0.6 },
            ]}
            onPress={handleSimulateWeek}
            disabled={simulating}
          >
            <Ionicons name="football" size={18} color="#fff" />
            <Text style={styles.actionButtonText}>
              {simulating
                ? "Simulating..."
                : playerMatch && !playerMatch.played
                  ? "Play Match"
                  : "Simulate Week"}
            </Text>
          </TouchableOpacity>
        )}

        {isCurrentWeek && allPlayed && state.currentWeek < seasonLength && (() => {
          const repliesDue = pendingReplies(state).length;
          return (
            <TouchableOpacity
              style={[
                styles.actionButton,
                {
                  backgroundColor: repliesDue
                    ? theme.colors.warning
                    : theme.colors.accentDark,
                },
              ]}
              onPress={handleAdvanceWeek}
              testID="fixtures-advance-week"
            >
              <Ionicons
                name={repliesDue ? "mail-unread" : "arrow-forward"}
                size={18}
                color="#fff"
              />
              <Text style={styles.actionButtonText}>
                {repliesDue
                  ? `Reply to ${repliesDue} message${repliesDue === 1 ? "" : "s"} first`
                  : `Advance to Week ${state.currentWeek + 1}`}
              </Text>
            </TouchableOpacity>
          );
        })()}

        {isSeasonComplete && (
          <TouchableOpacity
            style={[
              styles.actionButton,
              { backgroundColor: theme.colors.warning },
            ]}
            onPress={handleSeasonAdvance}
          >
            <Ionicons name="trophy" size={18} color="#fff" />
            <Text style={styles.actionButtonText}>Start New Season</Text>
          </TouchableOpacity>
        )}

        {/* Grid of matches */}
        {weekMatches.length > 0 ? (
          <View style={styles.gridContainer}>
            {weekMatches.map((match, idx) => (
              <MatchGridCard
                key={match.id}
                match={match}
                teams={state.teams}
                lookup={state}
                playerTeamId={state.playerTeam}
                navigation={navigation}
                gIdx={idx}
                isCurrentWeek={isCurrentWeek}
              />
            ))}
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons
              name="football-outline"
              size={48}
              color={theme.colors.textTertiary}
            />
            <Text style={styles.emptyText}>No matches this week</Text>
          </View>
        )}

        <View style={{ height: 20 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingTop: 60,
    paddingBottom: 16,
    paddingHorizontal: 20,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  scrollContent: { paddingHorizontal: GRID_PAD, paddingTop: 12 },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 10,
    marginBottom: 16,
  },
  actionButtonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  gridContainer: { flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP },
  emptyState: { alignItems: "center", paddingVertical: 60, gap: 12 },
  emptyText: {
    fontSize: 15,
    color: theme.colors.textTertiary,
    fontWeight: "500",
  },
});

// ─── Week Bar Styles ───
const weekBarStyles = StyleSheet.create({
  outerWrapper: { marginBottom: 0 },
  wrapper: { flexDirection: "row", alignItems: "center", height: WEEK_BAR_H },
  separator: { height: StyleSheet.hairlineWidth },
  scrollArea: { flex: 1, height: WEEK_BAR_H, overflow: "hidden" },
  item: {
    width: WEEK_ITEM_W,
    height: WEEK_BAR_H,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  itemText: { fontSize: 13, textAlign: "center" },
  itemIndicator: { height: 2, width: 24, borderRadius: 1, marginTop: 4 },
  currentBtn: {
    width: 40,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    marginRight: 4,
  },
});

// ─── Grid Card Styles ───
const gridStyles = StyleSheet.create({
  card: {
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 2,
  },
  playerBadge: {
    position: "absolute",
    top: 5,
    left: 5,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 5,
  },
  cardTop: {
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 6,
    minHeight: 30,
    justifyContent: "center",
  },
  statusText: { fontSize: 11, fontWeight: "700", textAlign: "center" },
  statusSub: {
    fontSize: 9,
    fontWeight: "500",
    textAlign: "center",
    marginTop: 1,
  },
  teamsRow: {
    flexDirection: "row",
    paddingHorizontal: 8,
    paddingBottom: 10,
    alignItems: "flex-start",
  },
  teamSide: { flex: 1, alignItems: "center", gap: 4 },
  teamBadgeSmall: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
  },
  teamBadgeText: { fontSize: 11, fontWeight: "800" },
  teamAbbr: { fontSize: 11, fontWeight: "600", textAlign: "center" },
  scoreCell: {
    width: 52,
    height: 52,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 4,
    position: "relative",
  },
  scoreText: { fontSize: 34, lineHeight: 42, textAlign: "center" },
  scoreLogoOverlay: {
    position: "absolute",
    bottom: 0,
    right: 0,
  },
  divider: {
    width: 1,
    alignSelf: "stretch",
    marginHorizontal: 4,
    opacity: 0.35,
  },
  cardFooter: {
    borderTopWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: "center",
    minHeight: 28,
    justifyContent: "center",
  },
  resultPill: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 10 },
  resultPillText: { fontSize: 11, fontWeight: "800" },
  playPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 10,
  },
  playPillText: { fontSize: 11, fontWeight: "700" },
});

export default MatchScreen;
