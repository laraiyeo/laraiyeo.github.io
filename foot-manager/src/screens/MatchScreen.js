import React, {
  useState,
  useMemo,
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
} from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  InteractionManager,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Defs, LinearGradient, Stop, Rect } from "react-native-svg";
import { useGame } from "../context/GameContext";
import { gameActions, generateSeasonSummary } from "../utils/gameState";
import { startNextSeason } from "../utils/worldFlow";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { getSeasonLength, getContinueAction, pendingReplies } from "../utils/weekFlow";
import { fixtureSections, byMatchOrder } from "../utils/schedule";
import { standingPosition } from "../utils/standings";
import FixtureCalendar from "../components/FixtureCalendar";

import { teamById } from "../utils/teamLookup";
import { openJobCentre } from "../components/jobCentre";
import { openInsolvency } from "../components/InsolvencyModal";
import { getMatchKickoff, earlyFixtures, SIM_EARLY_KICKOFFS, SIM_REST_OF_WEEK } from "../engine/earlyKickoffs";
// Auto-sim tracing; flip to console.log when debugging (logging on every render slows native builds).
const debugLog = () => {};

/** Short badge for a cup-style fixture: UCL / UEL / UECL, PLAY-OFF, SUPER CUP / UEFA SC, or CUP. */
const compTag = (m) => {
  if (m.isFriendly) return "FRIENDLY";
  if (m.isEuro) return /conference/i.test(m.competition || "") ? "UECL" : /europa/i.test(m.competition || "") ? "UEL" : "UCL";
  if (m.isPlayoff) return "PLAY-OFF";
  if (m.isSuperCup) return m.superKey === "UEFA" ? "UEFA SC" : "SUPER CUP";
  return "CUP";
};

const WEEK_ITEM_W = 72;
const WEEK_PAD = 10; // clear of the screen edge at both ends
const WEEK_FADE_W = 40;
const WEEK_BAR_H = 48;
const GRID_GAP = 8;
const GRID_PAD = 12;
/** Cards a row, across the screen's width (re-measured on rotation) */
// Two a row on a phone held upright, three on a wide portrait screen, and always three on its side
export const gridColumns = (width, landscape = false) => (landscape || width >= 700 ? 3 : 2);
const useCardWidth = () => {
  const { width, landscape } = useScreenSize();
  const cols = gridColumns(width, landscape);
  return Math.floor((width - GRID_PAD * 2 - GRID_GAP * (cols - 1)) / cols);
};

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
  // Empty strings (a custom club without a colour) count as missing
  const homeColor = homePrimary || homeSecondary || homeFallback;
  const awayColor = awayPrimary || awaySecondary || awayFallback;
  if (!areColorsSimilar(homePrimary, awayPrimary))
    return { homeColor, awayColor };
  if (!areColorsSimilar(homePrimary, awaySecondary))
    return { homeColor, awayColor: awaySecondary || awayColor };
  return {
    homeColor: homeSecondary || homeColor,
    awayColor: awaySecondary || awayColor,
  };
}

// Kick-off times: engine/earlyKickoffs.js (shared with the early-fixture sim)

// ─── Week Picker Bar ───
function WeekPickerBar({ weeks, selectedWeek, onSelect, currentWeek, theme, onOpenCalendar }) {
  const scrollRef = useRef(null);
  const [scrollW, setScrollW] = useState(0);
  const selectedIdx = weeks.indexOf(selectedWeek);

  const scrollToIdx = useCallback(
    (idx, animated = true) => {
      if (!scrollRef.current || scrollW === 0) return;
      const maxOffset = Math.max(0, weeks.length * WEEK_ITEM_W + WEEK_PAD * 2 - scrollW);
      const raw = WEEK_PAD + idx * WEEK_ITEM_W - (scrollW / 2 - WEEK_ITEM_W / 2);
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
          <ScrollView showsVerticalScrollIndicator={false}
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            contentContainerStyle={{ paddingHorizontal: WEEK_PAD }}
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
          onPress={onOpenCalendar || (() => onSelect(currentWeek))}
          onLongPress={() => onSelect(currentWeek)}
          testID="fixtures-calendar-btn"
          accessibilityLabel="Open fixture calendar"
        >
          <Ionicons name="calendar" size={16} color={theme.colors.accent} />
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
  const CARD_WIDTH = useCardWidth();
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
  isNext,
}) {
  const CARD_WIDTH = useCardWidth();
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
    statusLine1 = match.shootout ? "FT" : match.aet ? "AET" : "FT";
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

  // Play button only on the manager's next game (whatever kicks off first is played first)
  const showPlayButton = isCurrentWeek && isPlayerMatch && !isPlayed && isNext;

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
        <View testID="fixture-cup-tag" style={{ position: "absolute", top: 6, right: 6, zIndex: 2, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(255,176,32,0.18)" }}>
          <CompetitionLogo
            name={match.isFriendly ? null : match.competition}
            size={13}
            fallback={<Ionicons name={match.isFriendly ? "football-outline" : "trophy"} size={9} color="#FFB020" />}
          />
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
            <View style={[gridStyles.scoreCell, { flexDirection: "row-reverse" }]}>
              <Text
                style={[
                  gridStyles.scoreText,
                  {
                    color: theme.colors.text,
                    fontWeight: homeWins ? "800" : "400",
                    opacity: !homeWins && !awayWins ? 1 : !homeWins ? 0.55 : 1,
                  },
                ]}
              >
                {match.homeScore ?? "\u2014"}
              </Text>
              {/* Real logo or the generated crest (TeamBadge falls back to it), outside the score */}
              {homeTeam && (
                <TeamBadge
                  teamName={homeTeam?.displayName || homeTeam?.name}
                  teamColor={homeColor}
                  logoUrl={homeTeam?.teamLogoUrl}
                  size={34}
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
                    color: theme.colors.text,
                    fontWeight: awayWins ? "800" : "400",
                    opacity: !homeWins && !awayWins ? 1 : !awayWins ? 0.55 : 1,
                  },
                ]}
              >
                {match.awayScore ?? "\u2014"}
              </Text>
              {awayTeam && (
                <TeamBadge
                  teamName={awayTeam?.displayName || awayTeam?.name}
                  teamColor={awayColor}
                  logoUrl={awayTeam?.teamLogoUrl}
                  size={34}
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

      {/* Footer: only the manager's own games have something in it */}
      {(isPlayerMatch && playerResult) || showPlayButton ? (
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
      ) : null}
    </TouchableOpacity>
  );
}

// ─── Main Match Screen ───
const MatchScreen = ({ navigation, route }) => {
  const { headerTop, compact, width, landscape } = useScreenSize(); // status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const [selectedWeek, setSelectedWeek] = useState(route?.params?.week || state.currentWeek);
  // Date sections the manager opened (key → true); collapsed ones show their first row of games
  const [openDates, setOpenDates] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const hasAutoSimmed = useRef(false);
  // Cache early-match simulation results so they render immediately (no flash)
  const earlyMatchCacheRef = useRef({ week: null, matches: null });

  const seasonLength = getSeasonLength(state);
  const allWeeks = useMemo(
    () => Array.from({ length: seasonLength }, (_, i) => i + 1),
    [seasonLength],
  );

  // Matches for selected week — in date and kick-off order (earliest first)
  // If we have cached early-match results (from auto-sim), merge them in
  // so they display as played immediately without a visible flash
  const weekMatches = useMemo(() => {
    const base = state.matches.filter((m) => m.week === selectedWeek).sort(byMatchOrder);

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

  // A week can hold a league game, a friendly and a midweek tie: the unplayed
  // one that kicks off first (date, then time) is the one to play
  const playerMatch =
    weekMatches
      .filter((m) => !m.played && (m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam))
      .sort(byMatchOrder)[0] ||
    weekMatches.find((m) => m.homeTeam === state.playerTeam || m.awayTeam === state.playerTeam);

  // Reset auto-sim flag when player finishes their match
  useEffect(() => {
    if (playerMatch?.played) {
      hasAutoSimmed.current = false;
    }
  }, [playerMatch?.played]);

  const perRow = gridColumns(width, landscape); // a collapsed date fills one row
  const sections = useMemo(
    () => fixtureSections(weekMatches, { playerTeam: state.playerTeam, season: state.currentSeason, expanded: openDates, collapsed: perRow }),
    [weekMatches, state.playerTeam, state.currentSeason, openDates, perRow],
  );
  const toggleDate = useCallback((key) => setOpenDates((o) => ({ ...o, [key]: !o[key] })), []);

  const allPlayed = weekMatches.every((m) => m.played);
  const isCurrentWeek = selectedWeek === state.currentWeek;
  const isSeasonComplete =
    state.currentWeek >= seasonLength &&
    state.matches.filter((m) => m.week === seasonLength).every((m) => m.played);

  // Simulate AI matches for current week (non-player matches that haven't been played yet)
  // The rest of the week's fixtures (the manager's own excepted): one state
  // transition — results, table, stats, cards, fitness, Team of the Week
  // (engine/matchdayFinalizer.js simulateRestOfWeek, the same as on advance)
  const simulateAIMatches = async () => {
    setSimulating(true);
    try {
      dispatch({ type: SIM_REST_OF_WEEK });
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
    if (gate.type === "insolvency") {
      openInsolvency();
      return;
    }
    if (gate.type === "sacked") {
      openJobCentre();
      return;
    }
    if (gate.type === "event") return;
    if (gate.type === "pc") {
      navigation.navigate(...gate.go);
      return;
    }
    if (gate.type === "pc_return") return; // (the Continue button takes him back)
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
      // Opened for a given week (Home > Full schedule): show it once, then back to normal
      const wk = route?.params?.week;
      if (wk) {
        setSelectedWeek(wk);
        navigation.setParams?.({ week: undefined });
      } else setSelectedWeek(state.currentWeek);
      if (state.currentWeek !== prevWeekRef.current) {
        hasAutoSimmed.current = false;
        prevWeekRef.current = state.currentWeek;
      }
    }, [state.currentWeek, route?.params?.week]),
  );

  // Fixtures that kick off before the manager's are already over. This used
  // to run synchronously in a layout effect on every visit (simulating the
  // whole round and firing four dispatches before the tab could paint) — the
  // pause when opening Fixtures. Now it is one state transition
  // (engine/earlyKickoffs.js), run once the tab transition has finished.
  useEffect(() => {
    // Once per manager fixture: a midweek tie after his weekend game gets its own early kick-offs
    if (!isCurrentWeek || !playerMatch || playerMatch.played) return undefined;
    if (hasAutoSimmed.current === playerMatch.id) return undefined;
    // Same rule as the reducer: games before the manager's (date, then kick-off)
    if (!earlyFixtures(state).length) return undefined;
    const task = InteractionManager.runAfterInteractions(() => {
      hasAutoSimmed.current = playerMatch.id;
      dispatch({ type: SIM_EARLY_KICKOFFS });
    });
    return () => task?.cancel?.();
  }, [isCurrentWeek, playerMatch?.id, playerMatch?.played, weekMatches.length]);

  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.primary }}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: headerTop }, compact && styles.headerCompact, headerEdge]}>
        <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]}>Match Hub</Text>
        <Text style={[styles.headerSubtitle, compact && styles.headerSubtitleCompact]} numberOfLines={1}>
          {playerTeam?.name || "No Team"} • Season {state.currentSeason}
          {playerTeam
            ? ` • ${standingPosition(state.league, state.playerTeam)}${getOrdinal(standingPosition(state.league, state.playerTeam))}`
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
        onOpenCalendar={() => setCalendarOpen(true)}
      />

      <FixtureCalendar
        visible={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        state={state}
        onOpenMatch={(m) => {
          setCalendarOpen(false);
          navigation.navigate("MatchDetail", { matchId: m.id });
        }}
        onSelectWeek={(wk) => {
          setCalendarOpen(false);
          setSelectedWeek(wk);
        }}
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
                  : "Simulate Rest of Week"}
            </Text>
          </TouchableOpacity>
        )}

        {/* The manager's games this week are done: advancing plays the rest (simulateRestOfWeek) */}
        {isCurrentWeek && (allPlayed || !(playerMatch && !playerMatch.played)) && state.currentWeek < seasonLength && (() => {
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
              { backgroundColor: theme.colors.accent },
            ]}
            onPress={handleSeasonAdvance}
          >
            <Ionicons name="trophy" size={18} color="#fff" />
            <Text style={styles.actionButtonText}>Start New Season</Text>
          </TouchableOpacity>
        )}

        {/* The week's games by date: collapsed sections show their first row (kick-off order) */}
        {weekMatches.length > 0 ? (
          (() => {
            let gIdx = 0;
            return sections.map((sec) => {
              const more = sec.matches.length > perRow;
              return (
                <View key={sec.key} style={styles.dateSection} testID={`fixture-date-${sec.key}`}>
                  <TouchableOpacity
                    style={styles.dateHead}
                    activeOpacity={more ? 0.7 : 1}
                    disabled={!more}
                    onPress={() => toggleDate(sec.key)}
                    testID={`fixture-date-toggle-${sec.key}`}
                    accessibilityLabel={`${sec.label}${sec.mine ? ", your team plays" : ""}, ${sec.matches.length} match${sec.matches.length === 1 ? "" : "es"}`}
                  >
                    <View style={styles.dateStar}>
                      {sec.mine ? <Ionicons name="star" size={14} color={theme.colors.gold || "#F5B942"} testID="fixture-date-star" /> : null}
                    </View>
                    <Text style={[styles.dateTitle, sec.mine && { color: theme.colors.textPrimary }]} numberOfLines={1}>
                      {sec.label}
                    </Text>
                    <Text style={styles.dateCount}>
                      {sec.matches.length} match{sec.matches.length === 1 ? "" : "es"}
                    </Text>
                    {more ? <Ionicons name={sec.open ? "chevron-up" : "chevron-down"} size={16} color={theme.colors.textTertiary} /> : null}
                  </TouchableOpacity>
                  <View style={styles.gridContainer}>
                    {sec.visible.map((match) => (
                      <MatchGridCard
                        key={match.id}
                        match={match}
                        teams={state.teams}
                        lookup={state}
                        playerTeamId={state.playerTeam}
                        navigation={navigation}
                        gIdx={gIdx++}
                        isCurrentWeek={isCurrentWeek}
                        isNext={!!playerMatch && !playerMatch.played && playerMatch.id === match.id}
                      />
                    ))}
                  </View>
                  {sec.hidden > 0 || (more && sec.open) ? (
                    <TouchableOpacity style={styles.dateMore} onPress={() => toggleDate(sec.key)} testID={`fixture-date-more-${sec.key}`}>
                      <Text style={styles.dateMoreText}>{sec.open ? "Show less" : `Show all ${sec.matches.length} matches`}</Text>
                      <Ionicons name={sec.open ? "chevron-up" : "chevron-down"} size={13} color={theme.colors.accent} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            });
          })()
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

const styles = trackStyles({
  header: {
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
  // A phone on its side: title and subtitle on one slim line
  headerCompact: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingBottom: 6 },
  headerTitleCompact: { fontSize: 18 },
  headerSubtitleCompact: { flex: 1, marginTop: 0, fontSize: 12 },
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
  dateSection: { marginBottom: 14 },
  dateHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 4,
    marginBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  dateStar: { width: 16, alignItems: "center" },
  dateTitle: { flex: 1, fontSize: 14, fontWeight: "800", color: theme.colors.textSecondary },
  dateCount: { fontSize: 11, fontWeight: "600", color: theme.colors.textTertiary },
  dateMore: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8, marginTop: 4 },
  dateMoreText: { fontSize: 12, fontWeight: "700", color: theme.colors.accent },
  emptyState: { alignItems: "center", paddingVertical: 60, gap: 12 },
  emptyText: {
    fontSize: 15,
    color: theme.colors.textTertiary,
    fontWeight: "500",
  },
});

// ─── Week Bar Styles ───
const weekBarStyles = trackStyles({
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
    marginRight: GRID_PAD,
  },
});

// ─── Grid Card Styles ───
const gridStyles = trackStyles({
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
  // (reversed on the home side: badge, score | score, badge)
  scoreCell: { height: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  scoreText: { fontSize: 30, lineHeight: 38, minWidth: 20, textAlign: "center" },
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
