import React, {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
} from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  TouchableOpacity,
  Modal,
  Pressable,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import StatusScrim from "../components/StatusScrim";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, Foundation } from "@expo/vector-icons";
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
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { HeaderBackButton } from "../components/BackButton";
import {
  BADGE_DEFINITIONS,
  BADGE_LEVELS,
  getPlayerBadges,
  getStatBoosts,
  calculateBadgeProgress,
  getPlayerCareerStats,
  normalizeBadgeLevel,
  nextBadgeTier,
} from "../utils/badgeSystem";
import { AWARD_DEFS } from "../utils/awards";
import {
  careerSeasonRows,
  matchOpponent,
  clubDisplay,
  honoursBySeason,
  awardsFromHistory,
  lineRating,
  faceAttributes,
  COMP_KIND_LABEL,
  seasonCardWithFormer,
  clubSeasons,
} from "../utils/careerStats";
import { moraleLabel } from "../utils/dynamics";
import { teamById } from "../utils/teamLookup";
import { abroadLoanee, careerMoves } from "../utils/loans";
import { formerPlayer } from "../utils/formerPlayer";
import { loanGamesIn } from "../utils/loanGameLog";
import { ratingRange, valuationRange, scoutedValue, moneyBandLabel } from "../utils/scouting";
import { overallToday } from "../utils/effectiveOverall";
import { heroToday } from "../playercareer/pcGrowth";
import { intlOf, careerTables, tourClubId } from "../utils/intlStats";
import { worldSimPlayer, worldGameLog, worldPoolVersion, onWorldPool, worldPool, worldClubsThisSeason } from "../utils/worldSim";
import { allClubTrophies } from "../utils/worldTrophies";
import { withCompGames, compGameLog, withPastCompGames } from "../utils/cupSim";
import { livePositionRating } from "../utils/formations";
import ModalSides from "../components/ModalSides";

// Attribute row code → the player field the scouting band is seeded from

const TABS = ["Main", "Game Log", "Career"];
const MATCH_PAGE_SIZE = 5;

// Career tab: award medal colours, rank suffixes and competition styling
const MEDAL = { 1: "#FFD23F", 2: "#C9D2E3", 3: "#D08A4A" };
const ORD_SUFFIX = { 1: "st", 2: "nd", 3: "rd" };
const COMP_ICON = { L: "list", P: "git-merge", C: "trophy", E: "star", X: "albums" };
const COMP_COLOR = { L: "#4DA3FF", P: "#A78BFA", C: "#F5B942", E: "#00C7BE", X: "#8A94A6" };

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** "Group E · Matchday 2" → MD2, "Round of 16" → R16, "Quarter-finals" → QF … */
function intlRoundShort(rd = "", st = "") {
  const md = /Matchday (\d+)/.exec(rd);
  if (md) return `MD${md[1]}`;
  const ro = /Round of (\d+)/.exec(rd);
  if (ro) return `R${ro[1]}`;
  if (/Quarter/.test(rd)) return "QF";
  if (/Semi/.test(rd)) return "SF";
  if (/Final/.test(rd)) return "F";
  if (/play-off/i.test(rd)) return "PO";
  const nth = /(First|Second|Third|Fourth|Fifth|Sixth) Round/.exec(rd);
  if (nth) return `R${["First", "Second", "Third", "Fourth", "Fifth", "Sixth"].indexOf(nth[1]) + 1}`;
  return st === "group" ? "GRP" : "KO";
}

const RT_CHART_H = 180;
const RT_PAD = { top: 28, bottom: 30, left: 28, right: 10 };
const RT_RATING_MIN = 4.0;
const RT_RATING_MAX = 10.0;

/** camelCase or oneWord → Title Case with spaces */
function prettifyStatLabel(key) {
  if (!key) return "—";
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/^./, (s) => s.toUpperCase())
    .replace(/\b\w/g, (s) => s.toUpperCase());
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

/**
 * The tier to show objectives for: the first one above the badge's stored
 * level (not the first one the career stats have not met — a created player
 * can hold silver with no stats), or null at max level.
 */
const getNextLevel = (level, progress) => nextBadgeTier(level, progress);

// ─── Ratings Tracker (top5 style) ────────────────────────────────────────────

/** Every match's rating this season. A club change during it is an upright line, and the average is this club's. */
function RatingChart({ player, currentSeason, matches, teamId }) {
  const [chartW, setChartW] = useState(useScreenSize().width - 72); // first guess; onLayout measures it

  const seasonStats = player.statistics?.[currentSeason];
  const hasStats =
    seasonStats && seasonStats.matches && seasonStats.matches.length > 0;
  const matchIds = useMemo(
    () =>
      hasStats ? [...new Set(seasonStats.matches.map((m) => m.matchId))] : [],
    [hasStats, seasonStats?.matches],
  );
  const n = matchIds.length;
  // (matches of a league he has left aren't in the fixtures any more: the week he came tells them apart)
  const last = player.teamHistory?.[player.teamHistory.length - 1];
  const joined = last?.startSeason === currentSeason && player.teamHistory.length > 1 ? last.startWeek || 0 : 0;
  const [selectedIdx, setSelectedIdx] = useState(Math.max(0, n - 1));

  // Memoize expensive rating computation
  const ratingPoints = useMemo(() => {
    if (n < 1) return [];
    return matchIds.map((mId, idx) => {
      const gameEvents = seasonStats.matches.filter((m) => m.matchId === mId);
      const storedRating = gameEvents.find(
        (e) => e.statType === "match_rating",
      );
      let rating;
      if (storedRating && storedRating.rating != null) {
        rating = storedRating.rating;
      } else {
        const goals = gameEvents.filter((e) => e.statType === "goal").length;
        const assists = gameEvents.filter(
          (e) => e.statType === "assist",
        ).length;
        const tackles = gameEvents.filter(
          (e) => e.statType === "successful_tackle",
        ).length;
        const interceptions = gameEvents.filter(
          (e) => e.statType === "interception",
        ).length;
        const saves = gameEvents.filter((e) => e.statType === "save").length;
        let r = 6.5;
        r +=
          goals * 0.8 +
          assists * 0.5 +
          tackles * 0.1 +
          interceptions * 0.1 +
          saves * 0.3;
        rating = Math.round(Math.min(10, Math.max(1, r)) * 10) / 10;
      }
      const match = matches.find((m) => m.id === mId);
      return {
        matchId: mId,
        rating: Math.round(rating * 10) / 10,
        week: match?.week || gameEvents[0]?.week || idx + 1,
        // (whose match: this club's, or one he played before he came)
        here: match ? String(match.homeTeam) === String(teamId) || String(match.awayTeam) === String(teamId) : !(joined && (gameEvents[0]?.week || 0) < joined),
      };
    });
  }, [matchIds, seasonStats?.matches, matches, teamId, joined]);

  if (n < 1 || ratingPoints.length < 1) return null;
  const innerW = Math.max(chartW - RT_PAD.left - RT_PAD.right, 1);
  const innerH = RT_CHART_H - RT_PAD.top - RT_PAD.bottom;

  const xFor = (i) =>
    RT_PAD.left + (n > 1 ? (i / (n - 1)) * innerW : innerW / 2);
  const yFor = (r) =>
    RT_PAD.top +
    ((RT_RATING_MAX - r) / (RT_RATING_MAX - RT_RATING_MIN)) * innerH;

  const gridRatings = [5, 6, 7, 8, 9, 10];
  const xLabelStep = n <= 10 ? 1 : n <= 20 ? 2 : n <= 30 ? 3 : 5;

  // Average rating
  const cut = ratingPoints.findIndex((p, i) => i > 0 && p.here && !ratingPoints[i - 1].here);
  const ours = cut > 0 ? ratingPoints.slice(cut) : ratingPoints;
  const avgRating = ours.reduce((s, p) => s + p.rating, 0) / ours.length;
  const avgColor = theme.getRatingColor(avgRating);

  // Clamp selected index
  const selIdx = Math.min(selectedIdx, n - 1);
  const selected = ratingPoints[selIdx];
  const selColor = selected
    ? theme.getRatingColor(selected.rating)
    : theme.colors.accent;
  const selCy = selected ? yFor(selected.rating) : 0;
  const badgeCy = Math.max(selCy - 15, 14);

  return (
    <View
      style={[
        rtStyles.container,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.cardBorder,
        },
      ]}
    >
      {/* Title */}
      <View style={rtStyles.titleRow}>
        <Text style={[rtStyles.title, { color: theme.colors.textPrimary }]}>
          RATINGS TRACKER
        </Text>
        <View style={{ flexDirection: "row", alignItems: "baseline" }}>
          <Text
            style={{
              color: avgColor,
              fontSize: 13,
              fontWeight: "800",
            }}
          >
            {avgRating.toFixed(1)}
          </Text>
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: 11,
              fontWeight: "600",
              marginLeft: 3,
            }}
          >
            {cut > 0 ? "AVG AT THIS CLUB" : "AVG"}
          </Text>
        </View>
      </View>

      {/* Chart */}
      <View
        onLayout={(e) => setChartW(e.nativeEvent.layout.width)}
        style={{ height: RT_CHART_H, marginHorizontal: 4 }}
      >
        {chartW > 0 && (
          <Svg width={chartW} height={RT_CHART_H}>
            <Defs>
              {n > 1 &&
                ratingPoints.slice(0, -1).map((pt, i) => (
                  <React.Fragment key={`rtGrads${i}`}>
                    <LinearGradient
                      id={`rtSeg${i}`}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="0%"
                    >
                      <Stop
                        offset="0%"
                        stopColor={theme.getRatingColor(pt.rating)}
                        stopOpacity="0.28"
                      />
                      <Stop
                        offset="100%"
                        stopColor={theme.getRatingColor(
                          ratingPoints[i + 1].rating,
                        )}
                        stopOpacity="0.28"
                      />
                    </LinearGradient>
                    <LinearGradient
                      id={`rtLine${i}`}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="0%"
                    >
                      <Stop
                        offset="0%"
                        stopColor={theme.getRatingColor(pt.rating)}
                        stopOpacity="1"
                      />
                      <Stop
                        offset="100%"
                        stopColor={theme.getRatingColor(
                          ratingPoints[i + 1].rating,
                        )}
                        stopOpacity="1"
                      />
                    </LinearGradient>
                  </React.Fragment>
                ))}
            </Defs>

            {/* Axes */}
            <Line
              x1={RT_PAD.left}
              y1={RT_PAD.top - 4}
              x2={RT_PAD.left}
              y2={RT_CHART_H - RT_PAD.bottom}
              stroke={theme.colors.cardBorder}
              strokeWidth={1}
            />
            <Line
              x1={RT_PAD.left}
              y1={RT_CHART_H - RT_PAD.bottom}
              x2={chartW - RT_PAD.right}
              y2={RT_CHART_H - RT_PAD.bottom}
              stroke={theme.colors.cardBorder}
              strokeWidth={1}
            />

            {/* Horizontal grid lines + Y labels */}
            {gridRatings.map((r) => (
              <React.Fragment key={`ryg${r}`}>
                <Line
                  x1={RT_PAD.left}
                  y1={yFor(r)}
                  x2={chartW - RT_PAD.right}
                  y2={yFor(r)}
                  stroke={theme.colors.cardBorder}
                  strokeWidth={0.7}
                  strokeDasharray="3,4"
                />
                <SvgText
                  x={RT_PAD.left - 4}
                  y={yFor(r) + 4}
                  textAnchor="end"
                  fontSize={9}
                  fill={theme.colors.textTertiary}
                >
                  {r}
                </SvgText>
              </React.Fragment>
            ))}

            {/* Area fill — per-segment trapezoids */}
            {n > 1 &&
              ratingPoints.slice(0, -1).map((pt, i) => {
                const next = ratingPoints[i + 1];
                const x0 = xFor(i);
                const y0 = yFor(pt.rating);
                const x1 = xFor(i + 1);
                const y1 = yFor(next.rating);
                const base = RT_CHART_H - RT_PAD.bottom;
                const d = `M${x0.toFixed(1)},${y0.toFixed(1)} L${x1.toFixed(1)},${y1.toFixed(1)} L${x1.toFixed(1)},${base.toFixed(1)} L${x0.toFixed(1)},${base.toFixed(1)}Z`;
                return <Path key={i} d={d} fill={`url(#rtSeg${i})`} />;
              })}

            {/* Line — per-segment gradient */}
            {n > 1 &&
              ratingPoints.slice(0, -1).map((pt, i) => {
                const next = ratingPoints[i + 1];
                const d = `M${xFor(i).toFixed(1)},${yFor(pt.rating).toFixed(1)} L${xFor(i + 1).toFixed(1)},${yFor(next.rating).toFixed(1)}`;
                return (
                  <Path
                    key={i}
                    d={d}
                    fill="none"
                    stroke={`url(#rtLine${i})`}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                );
              })}

            {/* The day he changed clubs */}
            {cut > 0 && (
              <Line
                x1={(xFor(cut - 1) + xFor(cut)) / 2}
                y1={RT_PAD.top - 4}
                x2={(xFor(cut - 1) + xFor(cut)) / 2}
                y2={RT_CHART_H - RT_PAD.bottom}
                stroke={theme.colors.textSecondary}
                strokeWidth={1.5}
              />
            )}

            {/* Selected vertical indicator */}
            {selected && (
              <Line
                x1={xFor(selIdx)}
                y1={RT_PAD.top - 4}
                x2={xFor(selIdx)}
                y2={RT_CHART_H - RT_PAD.bottom}
                stroke={selColor}
                strokeWidth={1.5}
                strokeOpacity={0.6}
              />
            )}

            {/* Data point circles */}
            {ratingPoints.map((pt, i) => {
              const ptColor = theme.getRatingColor(pt.rating);
              const isSel = i === selIdx;
              return (
                <Circle
                  key={i}
                  cx={xFor(i)}
                  cy={yFor(pt.rating)}
                  r={isSel ? 9 : 5}
                  fill={isSel ? ptColor : theme.colors.surface}
                  stroke={ptColor}
                  strokeWidth={isSel ? 0 : 1.5}
                  onPress={() => setSelectedIdx(i)}
                />
              );
            })}

            {/* Rating badge above selected point */}
            {selected && (
              <>
                <Circle cx={xFor(selIdx)} cy={badgeCy} r={11} fill={selColor} />
                <SvgText
                  x={xFor(selIdx)}
                  y={badgeCy + 4}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight="700"
                  fill="#fff"
                >
                  {selected.rating.toFixed(1)}
                </SvgText>
              </>
            )}

            {/* X-axis week labels */}
            {ratingPoints.map((pt, i) => {
              const isFirst = i === 0;
              const isLast = i === n - 1;
              const isStep = i % xLabelStep === 0;
              const tooCloseToEnd = !isLast && n - 1 - i < xLabelStep;
              const showLabel = isFirst || isLast || (isStep && !tooCloseToEnd);
              if (!showLabel) return null;
              return (
                <SvgText
                  key={`rxl${i}`}
                  x={xFor(i)}
                  y={RT_CHART_H - RT_PAD.bottom + 14}
                  textAnchor={
                    i === 0 ? "start" : i === n - 1 ? "end" : "middle"
                  }
                  fontSize={9}
                  fill={
                    i === selIdx
                      ? theme.getRatingColor(pt.rating)
                      : theme.colors.textTertiary
                  }
                  fontWeight={i === selIdx ? "700" : "400"}
                >
                  W{pt.week}
                </SvgText>
              );
            })}
          </Svg>
        )}
      </View>

      {/* Navigation row */}
      <View
        style={[rtStyles.navRow, { borderTopColor: theme.colors.cardBorder }]}
      >
        <TouchableOpacity
          onPress={() => setSelectedIdx((v) => Math.max(0, v - 1))}
          disabled={selIdx === 0}
          style={rtStyles.navArrowBtn}
          activeOpacity={0.6}
        >
          <Text
            style={[
              rtStyles.navArrowText,
              {
                color:
                  selIdx === 0
                    ? theme.colors.cardBorder
                    : theme.colors.textPrimary,
              },
            ]}
          >
            ‹
          </Text>
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={[rtStyles.navDate, { color: theme.colors.textPrimary }]}>
            Week {selected?.week || "—"}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setSelectedIdx((v) => Math.min(n - 1, v + 1))}
          disabled={selIdx === n - 1}
          style={rtStyles.navArrowBtn}
          activeOpacity={0.6}
        >
          <Text
            style={[
              rtStyles.navArrowText,
              {
                color:
                  selIdx === n - 1
                    ? theme.colors.cardBorder
                    : theme.colors.textPrimary,
              },
            ]}
          >
            ›
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── MatchCard (top5-style) ─────────────────────────────────────────────────

function MatchCardComponent({
  match,
  playerTeam,
  topStat,
  stats4,
  yellowCards,
  redCards,
  opponent: opp,
  shootout,
}) {
  // Opponent resolved by the caller from the whole world (other divisions,
  // European / cup guests), with the name kept on the log entry as fallback
  const isHome = opp ? opp.isHome : String(match.homeTeam) === String(playerTeam?.id);
  const opponent = opp ? { name: opp.name, displayName: opp.name, teamColor: opp.color, teamLogoUrl: opp.logo } : null;
  const gf = isHome ? match.homeScore : match.awayScore;
  const ga = isHome ? match.awayScore : match.homeScore;
  // A tie settled on penalties counts as the shoot-out's result
  const so = shootout || (match.shootout ? [match.shootout.home, match.shootout.away] : null);
  const result = gf > ga ? "W" : gf < ga ? "L" : so && so[0] !== so[1] ? ((isHome ? so[0] > so[1] : so[1] > so[0]) ? "W" : "L") : "D";
  const resultColor =
    result === "W"
      ? theme.colors.win
      : result === "L"
        ? theme.colors.loss
        : theme.colors.draw;
  const teamColor = playerTeam?.teamColor || theme.colors.accent;

  const gradId = `mc_${match.id}`;

  return (
    <View
      style={[
        mcStyles.card,
        { backgroundColor: theme.colors.surface, borderRadius: 12 },
      ]}
    >
      {/* Gradient */}
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={teamColor} stopOpacity="0.20" />
            <Stop offset="40%" stopColor={teamColor} stopOpacity="0" />
            <Stop offset="60%" stopColor={resultColor} stopOpacity="0" />
            <Stop offset="100%" stopColor={resultColor} stopOpacity="0.15" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradId})`} />
      </Svg>

      {/* Main row */}
      <View style={mcStyles.cardInner}>
        {/* Left: week + team badge */}
        <View style={mcStyles.leftCol}>
          <Text
            style={[mcStyles.dateText, { color: theme.colors.textSecondary }]}
          >
            {match.label || `W${match.week}`}
          </Text>
          <TeamBadge
            teamName={playerTeam?.displayName || playerTeam?.name}
            teamColor={playerTeam?.teamColor || theme.colors.accent}
            logoUrl={playerTeam?.teamLogoUrl}
            size={40}
          />
        </View>

        {/* Middle: 4 stats always */}
        <View style={mcStyles.middle}>
          {match.played ? (
            <View style={mcStyles.statsRow}>
              {(stats4 || [topStat]).map((s, si) => (
                <View key={si} style={mcStyles.statChip}>
                  <Text
                    style={[
                      mcStyles.chipValue,
                      { color: s.color || theme.colors.textPrimary },
                    ]}
                  >
                    {s.value}
                  </Text>
                  <Text
                    style={[
                      mcStyles.chipLabel,
                      { color: s.color || theme.colors.textSecondary },
                    ]}
                  >
                    {s.label}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: theme.colors.textTertiary,
              }}
            >
              {match.kickoffTime || "TBD"}
            </Text>
          )}
        </View>

        {/* Right: W/L/D bubble + card indicators */}
        <View style={{ alignItems: "center", gap: 3 }}>
          {match.played && (
            <View
              style={[mcStyles.wldBubble, { backgroundColor: resultColor }]}
            >
              <Text style={mcStyles.wldText}>{result}</Text>
            </View>
          )}
          {/* Card indicators */}
          {match.played && (yellowCards > 0 || redCards > 0) && (
            <View style={{ flexDirection: "row", gap: 2 }}>
              {yellowCards > 0 && (
                <View
                  style={{
                    width: 12,
                    height: 16,
                    borderRadius: 2,
                    backgroundColor: "#f59e0b",
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Text
                    style={{ fontSize: 7, fontWeight: "800", color: "#000" }}
                  >
                    {yellowCards}
                  </Text>
                </View>
              )}
              {redCards > 0 && (
                <View
                  style={{
                    width: 12,
                    height: 16,
                    borderRadius: 2,
                    backgroundColor: "#ef4444",
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Text
                    style={{ fontSize: 7, fontWeight: "800", color: "#fff" }}
                  >
                    {redCards}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </View>

      {/* Bottom: opponent row */}
      <View
        style={[mcStyles.oppRow, { borderTopColor: theme.colors.cardBorder }]}
      >
        <Text
          style={[mcStyles.oppPrefix, { color: theme.colors.textSecondary }]}
        >
          {isHome ? "vs" : "@"}
        </Text>
        <TeamBadge
          teamName={opponent?.displayName || opponent?.name}
          teamColor={opponent?.teamColor || theme.colors.textSecondary}
          logoUrl={opponent?.teamLogoUrl}
          size={30}
        />
        <Text
          style={[mcStyles.oppName, { color: theme.colors.textSecondary }]}
          numberOfLines={1}
        >
          {opponent?.name || "Unknown"}
        </Text>
        {match.sub ? (
          <Text style={[mcStyles.oppComp, { color: theme.colors.textTertiary }]} numberOfLines={1}>
            {match.sub}
          </Text>
        ) : null}
        {/* The competition's real logo (none for a name without one) */}
        <CompetitionLogo name={match.comp} size={22} fallback={null} />
      </View>
    </View>
  );
}

// ─── Hexagon Stat Chart ─────────────────────────────────────────────────────
function HexagonChart({ attrs }) {
  const SIZE = 150;
  const CENTER = SIZE / 2;
  const RADIUS = 55;
  // attrs: six { k, v, b } (outfield PAC…PHY or keeper DIV…POS)
  const labels = attrs.map((a) => a.k);
  const values = attrs.map((a) => Math.max(1, Math.min(99, (a.v || 50) + (a.b || 0))));

  const getPoint = (index, radius) => {
    const angle = (Math.PI * 2 * index) / 6 - Math.PI / 2;
    return {
      x: CENTER + radius * Math.cos(angle),
      y: CENTER + radius * Math.sin(angle),
    };
  };

  const outerPoints = labels.map((_, i) => getPoint(i, RADIUS));
  const innerPoints = values.map((v, i) => getPoint(i, (v / 99) * RADIUS));
  const outerPath =
    outerPoints
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
      .join(" ") + " Z";
  const innerPath =
    innerPoints
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
      .join(" ") + " Z";

  const gridPaths = [0.25, 0.5, 0.75, 1].map(
    (scale) =>
      labels
        .map((_, i) => {
          const p = getPoint(i, RADIUS * scale);
          return `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`;
        })
        .join(" ") + " Z",
  );
  const spokes = labels.map((_, i) => {
    const p = getPoint(i, RADIUS);
    return `M ${CENTER} ${CENTER} L ${p.x} ${p.y}`;
  });

  return (
    <View style={{ alignItems: "center", flexShrink: 0 }}>
      <Svg width={SIZE} height={SIZE}>
        {gridPaths.map((d, i) => (
          <Path
            key={i}
            d={d}
            fill="none"
            stroke={theme.colors.cardBorder}
            strokeWidth="0.5"
          />
        ))}
        {spokes.map((d, i) => (
          <Path
            key={i}
            d={d}
            fill="none"
            stroke={theme.colors.cardBorder}
            strokeWidth="0.5"
          />
        ))}
        <Path
          d={innerPath}
          fill={theme.colors.accent + "33"}
          stroke={theme.colors.accent}
          strokeWidth="2"
        />
        <Path
          d={outerPath}
          fill="none"
          stroke={theme.colors.cardBorder}
          strokeWidth="1"
        />
        {labels.map((label, i) => {
          const p = getPoint(i, RADIUS + 16);
          return (
            <SvgText
              key={i}
              x={p.x}
              y={p.y + 4}
              fontSize="10"
              fontWeight="700"
              fill={theme.colors.textSecondary}
              textAnchor="middle"
            >
              {label}
            </SvgText>
          );
        })}
        {innerPoints.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r="3" fill={theme.colors.accent} />
        ))}
      </Svg>
    </View>
  );
}

// ─── Position Pitch ─────────────────────────────────────────────────────────
function PositionPitch({ player }) {
  const PITCH_W = 160;
  const PITCH_H = 200;
  const allPositions = {
    GK: { x: 50, y: 90 },
    CB: { x: 50, y: 79 },
    LCB: { x: 30, y: 79 },
    RCB: { x: 70, y: 79 },
    LB: { x: 12, y: 74 },
    RB: { x: 88, y: 74 },
    LWB: { x: 10, y: 60 },
    RWB: { x: 90, y: 60 },
    CDM: { x: 50, y: 68 },
    LDM: { x: 38, y: 68 },
    RDM: { x: 62, y: 68 },
    CM: { x: 50, y: 50 },
    LCM: { x: 28, y: 50 },
    RCM: { x: 72, y: 50 },
    CAM: { x: 50, y: 32 },
    LAM: { x: 34, y: 32 },
    RAM: { x: 66, y: 32 },
    LM: { x: 14, y: 50 },
    RM: { x: 86, y: 50 },
    LW: { x: 14, y: 26 },
    RW: { x: 86, y: 26 },
    LF: { x: 34, y: 24 },
    RF: { x: 66, y: 24 },
    CF: { x: 50, y: 24 },
    ST: { x: 50, y: 14 },
    LS: { x: 36, y: 14 },
    RS: { x: 64, y: 14 },
  };

  const playerPositions = (player.originalPositions || "")
    .split(",")
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  const primaryPos = playerPositions[0] || null;
  const secondaryPositions = playerPositions.slice(1);

  // Levels as they are now: they grow (or fade) with the player's overall
  const getPosRating = (pos) => livePositionRating(player, pos);

  return (
    <View style={{ width: PITCH_W, height: PITCH_H }}>
      <View
        style={{
          flex: 1,
          backgroundColor: "#1a472a",
          borderRadius: 8,
          position: "relative",
          borderWidth: 1.5,
          borderColor: "#2d6a3d",
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            top: "50%",
            left: 0,
            right: 0,
            height: 1,
            backgroundColor: "rgba(255,255,255,0.25)",
          }}
        />
        <View
          style={{
            position: "absolute",
            top: "38%",
            left: "35%",
            width: "30%",
            aspectRatio: 1,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.25)",
          }}
        />
        <View
          style={{
            position: "absolute",
            left: "22%",
            width: "56%",
            height: "16%",
            top: -1.5,
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.25)",
          }}
        />
        <View
          style={{
            position: "absolute",
            left: "22%",
            width: "56%",
            height: "16%",
            bottom: -1.5,
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.25)",
          }}
        />
        {Object.entries(allPositions).map(([pos, coords]) => {
          const isPrimary = pos === primaryPos;
          const isSecondary =
            secondaryPositions.includes(pos) ||
            secondaryPositions.includes(pos.replace(/^[LR]/, ""));
          const isActive = isPrimary || isSecondary;
          if (!isActive) return null; // Don't render inactive positions at all
          const rating = getPosRating(pos);
          const ratingColor =
            rating != null
              ? theme.getRatingColor(rating / 10)
              : theme.colors.accent;

          return (
            <View
              key={pos}
              style={[
                {
                  position: "absolute",
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  justifyContent: "center",
                  alignItems: "center",
                  marginLeft: -16,
                  marginTop: -16,
                  borderWidth: 2,
                  backgroundColor: ratingColor + "cc",
                  borderColor: isPrimary ? "#fff" : ratingColor,
                  left: `${coords.x}%`,
                  top: `${coords.y}%`,
                },
              ]}
            >
              {rating != null ? (
                <View style={{ alignItems: "center" }}>
                  <Text
                    style={{
                      fontSize: 9,
                      fontWeight: "900",
                      color: "#fff",
                      lineHeight: 10,
                    }}
                  >
                    {rating}
                  </Text>
                  <Text
                    style={{
                      fontSize: 6,
                      fontWeight: "700",
                      color: "rgba(255,255,255,0.8)",
                      lineHeight: 7,
                    }}
                  >
                    {pos}
                  </Text>
                </View>
              ) : (
                <Text style={{ fontSize: 8, fontWeight: "800", color: "#fff" }}>
                  {pos}
                </Text>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

// ─── Foot Indicator (Foundation foot icon) ───────────────────────────────────
// Both feet are green: the strong foot in full, the weak foot as strong as its
// star rating (3★ → 60% opacity, 5★ → as strong as the other)
function FootIndicator({ player }) {
  const isLeft = player.preferredFoot === "Left";
  const wf = Math.max(1, Math.min(5, Math.round(Number(player.weakFoot) || 3)));
  const foot = (left) => {
    const strong = left === isLeft;
    return (
      <View style={{ alignItems: "center", gap: 6 }} testID={`player-foot-${left ? "left" : "right"}`}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            justifyContent: "center",
            alignItems: "center",
            borderWidth: 2,
            opacity: strong ? 1 : wf / 5,
            backgroundColor: theme.colors.accent + "cc",
            borderColor: theme.colors.accent,
          }}
        >
          <Foundation name="foot" size={35} color="#fff" style={{ transform: left ? [{ translateX: -3 }] : [{ scaleX: -1 }, { translateX: -3 }] }} />
        </View>
        <Text style={{ fontSize: 10, fontWeight: "700", color: theme.colors.accent, opacity: strong ? 1 : Math.max(0.6, wf / 5) }}>
          {left ? "Left" : "Right"}
          {strong ? "" : ` · ${wf}★`}
        </Text>
      </View>
    );
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 20 }}>
      {foot(true)}
      {foot(false)}
    </View>
  );
}

// ─── Section Bubble (Top5 style: accent bar + title inside card) ─────────────
function SectionBubble({ title, children, style: extraStyle }) {
  return (
    <View style={[sbStyles.card, extraStyle]}>
      <View style={sbStyles.titleRow}>
        <View style={sbStyles.accentBar} />
        <Text style={sbStyles.titleText}>{title}</Text>
      </View>
      <View style={sbStyles.content}>{children}</View>
    </View>
  );
}

/** The club a man played a match for: the one he's at, or (a game from before a move) the one the match has him down for. */
function clubInMatch(m, playerId, teamId) {
  const inIt = (id) => id != null && (String(id) === String(m.homeTeam) || String(id) === String(m.awayTeam));
  const rated = (m.events || []).find((e) => String(e.playerId) === String(playerId) && e.type === "match_rating");
  const side = rated?.team === "home" ? m.homeTeam : rated?.team === "away" ? m.awayTeam : rated?.teamId ?? rated?.team;
  return inIt(side) ? side : inIt(teamId) ? teamId : null;
}

// ─── Current Season Card (Top5 style: league + stats grid + team footer) ────
// The big numbers are for the club he's at. Came during the season: his earlier
// club(s) and the whole season stand under them, each named.
function CurrentSeasonCard({ player, team: now, seasonStats: whole, currentSeason, former }) {
  // (hook before the early return: hooks must run on every render)
  const { state } = useGame();
  const clubs = useMemo(() => (former || !whole ? null : clubSeasons(player, currentSeason, now?.id)), [player, currentSeason, now?.id, former, whole]);
  if (!whole) return null;
  const split = clubs?.length > 1;
  const seasonStats = split ? clubs[0].card : whole;

  // A man who has left: these games were for the club he played them for, not the one he is at
  const shirt = former ? (player.compStats?.[currentSeason] || []).filter((l) => l && !l.est && l.t != null).pop()?.t : null;
  const team = former ? (shirt != null ? teamById(state, shirt) : null) : now;

  // A player of another league: his own league (worldSim.worldSimPlayer)
  const wl = seasonStats.worldLeague;
  const leagueName = wl?.name || state.leagueData?.leagueName || "League";

  // Collect top stats — the season aggregates count every match (cups and
  // Europe included); the per-match log is only a fallback for old saves
  const avgRating = (() => {
    if (seasonStats.matchRatingCount > 0)
      return seasonStats.matchRating / seasonStats.matchRatingCount;
    const matchIds = [
      ...new Set((seasonStats.matches || []).map((m) => m.matchId)),
    ];
    const ratings = [];
    matchIds.forEach((mId) => {
      const evts = seasonStats.matches.filter((m) => m.matchId === mId);
      const stored = evts.find((e) => e.statType === "match_rating");
      if (stored?.rating != null) {
        ratings.push(stored.rating);
        return;
      }
      let r = 6.5;
      r += evts.filter((e) => e.statType === "goal").length * 0.8;
      r += evts.filter((e) => e.statType === "assist").length * 0.5;
      r += evts.filter((e) => e.statType === "save").length * 0.3;
      ratings.push(Math.min(10, Math.max(1, r)));
    });
    return ratings.length > 0
      ? ratings.reduce((a, b) => a + b, 0) / ratings.length
      : null;
  })();

  const apps = seasonStats.appearances || new Set(
    (seasonStats.matches || [])
      .filter(
        (m) =>
          m.statType === "appearance" || m.statType === "substitute_appearance",
      )
      .map((m) => m.matchId),
  ).size;

  const isGK = player.position === "GK";
  const lineOf = (c) => {
    const n = c.appearances || 0;
    const two = isGK ? `${c.cleanSheets || 0} CS · ${c.goalsAgainst || 0} GC` : `${c.goals || 0} G · ${c.assists || 0} A`;
    return `${n} ${n === 1 ? "app" : "apps"} · ${two}`;
  };
  const avgOf = (c) => (c.matchRatingCount ? c.matchRating / c.matchRatingCount : null);
  const statsGrid = [
    {
      value: avgRating != null ? avgRating.toFixed(1) : "—",
      label: "RTG",
      color: avgRating != null ? theme.getRatingColor(avgRating) : null,
    },
    isGK
      ? { value: String(seasonStats.goalsAgainst || 0), label: "GC" }
      : { value: String(seasonStats.goals || 0), label: "GLS" },
    isGK
      ? { value: String(seasonStats.cleanSheets || 0), label: "CS" }
      : { value: String(seasonStats.assists || 0), label: "AST" },
    { value: String(apps), label: "APP" },
  ];

  return (
    <View style={csStyles.card}>
      {/* Title row */}
      <View style={csStyles.titleRow}>
        <Text style={csStyles.titleLabel}>{former ? "BEFORE HE LEFT" : "CURRENT SEASON"}</Text>
        <View style={csStyles.leagueRow}>
          <CompetitionLogo name={leagueName} size={22} icon="list" />
          <Text style={csStyles.leagueName} numberOfLines={1}>
            {leagueName}
          </Text>
        </View>
      </View>

      {/* Season name */}
      <Text style={csStyles.seasonName}>Season {currentSeason}</Text>

      {/* Stats grid */}
      <View style={csStyles.statsGrid}>
        {statsGrid.map((s, i) => (
          <View key={i} style={csStyles.statItem}>
            <Text
              style={[csStyles.statValue, s.color ? { color: s.color } : null]}
            >
              {s.value}
            </Text>
            <Text style={csStyles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      {/* Team footer */}
      {former && !team ? null : <View
        style={[
          csStyles.teamFooter,
          { borderTopColor: team?.teamColor || theme.colors.accent },
        ]}
      >
        <TeamBadge
          teamName={team?.displayName || team?.name}
          teamColor={team?.teamColor || theme.colors.accent}
          logoUrl={team?.teamLogoUrl}
          size={24}
        />
        <Text style={csStyles.teamFooterName} numberOfLines={1}>
          {team?.displayName || team?.name || ""}
        </Text>
      </View>}

      {/* The rest of his season: where he was before, and all of it together */}
      {split && (
        <View style={csStyles.elsewhere} testID="season-elsewhere">
          {[...clubs.slice(1).map((c) => ({ key: String(c.teamId), club: clubDisplay(state, c.teamId, player), card: c.card })), { key: "all", card: whole }].map(({ key, club, card }) => (
            <View key={key} style={csStyles.elsewhereRow}>
              {club ? <TeamBadge teamName={club.name} teamColor={club.color || theme.colors.accent} logoUrl={club.logo} size={18} /> : <Ionicons name="calendar" size={14} color={theme.colors.textTertiary} style={{ width: 18, textAlign: "center" }} />}
              <Text style={csStyles.elsewhereName} numberOfLines={1}>{club ? `Before, at ${club.name}` : `All of season ${currentSeason}`}</Text>
              <Text style={csStyles.elsewhereLine}>{lineOf(card)}</Text>
              <Text style={[csStyles.elsewhereAvg, avgOf(card) != null && { color: theme.getRatingColor(avgOf(card)) }]}>{avgOf(card) != null ? avgOf(card).toFixed(1) : "—"}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// ─── Main PlayerScreen ──────────────────────────────────────────────────────
// No player in the params (a card opened without one): a back card instead of
// a TypeError on `routePlayer.id` (the body's hooks can't early-return).
const PlayerScreen = ({ route, navigation }) => {
  if (route?.params?.player) return <PlayerScreenBody route={route} navigation={navigation} />;
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center", gap: 12 }}>
      <Text style={{ color: theme.colors.textSecondary, fontSize: 16 }}>Player not found</Text>
      <TouchableOpacity onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate("Main"))}>
        <Text style={{ color: theme.colors.accent, fontWeight: "700" }}>Go Back</Text>
      </TouchableOpacity>
    </View>
  );
};

const PlayerScreenBody = ({ route, navigation }) => {
  const { width: SCREEN_WIDTH_FULL, split } = useScreenSize(); // re-measured on rotation
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  // Wide landscape: the profile card on the left, the tabs on the right
  const PANES = { leftFlex: 0.8, rightFlex: 1.4 };
  const SCREEN_WIDTH = split ? paneWidths(SCREEN_WIDTH_FULL, PANES).right : SCREEN_WIDTH_FULL;
  const { player: routePlayer, team: routeTeam } = route.params;
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState("Main");
  const [selectedBadge, setSelectedBadge] = useState(null);
  const [matchPage, setMatchPage] = useState(0);
  const [openSeasonRow, setOpenSeasonRow] = useState(null);
  const [openHonour, setOpenHonour] = useState(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const [headerHeight, setHeaderHeight] = useState(200);

  // Always use fresh player/team data from state to avoid stale snapshots
  // Find the player first across all teams, then derive the team from that
  // Use a ref cache so the player object reference stays stable when
  // the player's actual data hasn't changed — this prevents expensive
  // downstream memos (careerStats, badges, teamMatches) from recomputing
  // unnecessarily when state.teams changes for unrelated reasons.
  const playerCacheRef = useRef(null);
  // Someone who left the career's squads (a graduate sold abroad, released,
  // retired): put together from what the save kept of him, with where he is now
  const former = useMemo(
    () => (route.params.former ? formerPlayer(state, routePlayer?.id) : null),
    [route.params.former, routePlayer?.id, state.teams, state.loansAbroad, state.freeAgents, state.academyGradRecords, state.knownPlayers, state.leagueAlumni, state.lastAgedYear], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const freshPlayer = useMemo(() => {
    if (former) return former.player;
    // First try the passed team
    const rid = routePlayer?.id != null ? String(routePlayer.id) : null;
    const passedTeam = state.teams.find((t) => t.id === routeTeam?.id);
    if (passedTeam && rid) {
      const fresh = passedTeam.players?.find((p) => String(p.id) === rid);
      if (fresh) return fresh;
    }
    // Search all teams
    if (rid) {
      for (const t of state.teams) {
        const found = t.players?.find((p) => String(p.id) === rid);
        if (found) return found;
      }
      // Out on loan at a club of another league (loans.js): his live record
      const away = abroadLoanee(state, rid);
      if (away) return away.player;
      // Not in the career's squads: a player of another league (never a
      // namesake: two L. Martínez are two players)
      return routePlayer;
    }
    // Last resort (an old entry with no id): match by name
    for (const t of state.teams) {
      const found = t.players?.find(
        (p) => p.name?.toLowerCase() === routePlayer.name?.toLowerCase(),
      );
      if (found) return found;
    }
    return routePlayer;
  }, [routePlayer, routeTeam?.id, state.teams, state.loansAbroad, former]);
  // A player of another league (not in the career's squads): his season so
  // far and his past seasons come from the world's simulated matches
  // (utils/worldSim.js, once the light player pool has loaded)
  const [worldPoolV, setWorldPoolV] = useState(worldPoolVersion());
  useEffect(() => onWorldPool(setWorldPoolV), []);
  // During a summer tournament the screen runs on the tournament view: his
  // club seasons are played out on the club career underneath it
  const simState = state.clubState || state;
  const isWorldPlayer = useMemo(() => {
    if (!freshPlayer) return false;
    const pid = String(freshPlayer.id);
    if ((simState.teams || []).some((t) => !t.guest && t.players?.some((p) => String(p.id) === pid))) return false;
    // One of the manager's players on loan abroad keeps his own (simulated) record
    if (abroadLoanee(simState, pid)) return false;
    // Without a club, or retired: nothing more is played out for him
    if (former && !freshPlayer.teamId) return false;
    return !!simState.world?.teams?.[String(freshPlayer.teamId)] || !!worldPool()?.byId.has(pid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshPlayer, simState.teams, simState.world, worldPoolV]);
  // The light world pool has no positions (nor detailed attributes): his full
  // database record is read once, for the mini pitch and the position levels
  const [fullRow, setFullRow] = useState(null);
  useEffect(() => {
    setFullRow(null);
    if (!isWorldPlayer || !freshPlayer) return undefined;
    if (freshPlayer.originalPositions && Object.keys(freshPlayer.positionRatings || {}).length) return undefined;
    let live = true;
    try {
      // (lazily: the screen stays loadable without the database)
      const db = require("../utils/database");
      if (typeof db.getPlayersByIds !== "function") return undefined;
      Promise.resolve(db.getPlayersByIds([freshPlayer.id]))
        .then((rows) => {
          const row = (rows || []).find((r) => String(r.player_id) === String(freshPlayer.id));
          if (live && row) setFullRow(row);
        })
        .catch(() => {});
    } catch (e) {
      // no database (tests): the pool's position group stays
    }
    return () => {
      live = false;
    };
  }, [isWorldPlayer, freshPlayer?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const identified = useMemo(() => {
    if (!fullRow || !freshPlayer) return freshPlayer;
    try {
      const { convertDbPlayerToGamePlayer } = require("../utils/gameState");
      const full = convertDbPlayerToGamePlayer(fullRow);
      return {
        ...freshPlayer,
        originalPositions: freshPlayer.originalPositions || full.originalPositions,
        positionRatings: Object.keys(freshPlayer.positionRatings || {}).length ? freshPlayer.positionRatings : full.positionRatings,
        detailedAttrs: freshPlayer.detailedAttrs && Object.values(freshPlayer.detailedAttrs).some(Boolean) ? freshPlayer.detailedAttrs : full.detailedAttrs,
        weakFoot: full.weakFoot ?? freshPlayer.weakFoot,
        skillMoves: full.skillMoves ?? freshPlayer.skillMoves,
        workRate: freshPlayer.workRate || full.workRate,
        playerTraits: freshPlayer.playerTraits || full.playerTraits,
        playerTags: freshPlayer.playerTags || full.playerTags,
        weightKg: full.weightKg || freshPlayer.weightKg,
        internationalReputation: full.internationalReputation || freshPlayer.internationalReputation,
        playerFaceUrl: freshPlayer.playerFaceUrl || full.playerFaceUrl,
      };
    } catch (e) {
      return freshPlayer;
    }
  }, [fullRow, freshPlayer]);

  // The live player object: stats and badges refresh after every match.
  // His cup and European ties that only the simulation played (another
  // nation's cup, a European competition without the manager's club) are
  // laid in too (utils/cupSim.js); not on a tournament view (that season is
  // the tournament's)
  const { player, compGames } = useMemo(
    () => {
      // (a world player's past seasons: his ties replayed from the kept draws)
      const base = isWorldPlayer ? withPastCompGames(simState, worldSimPlayer(simState, identified)) : freshPlayer;
      if (!base || state.tournamentView) return { player: base, compGames: [] };
      const clubs = isWorldPlayer ? worldClubsThisSeason(simState, freshPlayer) : [base.teamId];
      try {
        const out = withCompGames(simState, base, clubs);
        return { player: out.player, compGames: out.games };
      } catch (e) {
        console.warn("Cup games for", base.name, e);
        return { player: base, compGames: [] };
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isWorldPlayer, freshPlayer, identified, worldPoolV, simState.world, simState.worldTables, simState.currentSeason, simState.currentWeek, simState.cup, state.tournamentView],
  );
  // Derive team from the player's actual current teamId
  // Use player?.teamId (stable string) as dependency, not the full player object
  const team = useMemo(
    () => state.teams.find((t) => t.id === player?.teamId) || (former ? former.team : routeTeam) || null,
    [state.teams, player?.teamId, routeTeam?.id, former],
  );
  // OVR as the scouts see it: exact for your own players, a band for everyone
  // else (tighter for players a scouting trip reported on: utils/scouting.js)
  const ovrShown = ratingRange(player, state);
  // Value and attributes through the same scouting bands (exact for our players)
  const valueShown = valuationRange(player, state);

  const careerStats = useMemo(() => getPlayerCareerStats(player), [player]);
  const today = player ? heroToday(state, player) || overallToday(player) : null;
  const boosts = useMemo(() => getStatBoosts(player), [player]);
  // Keepers are shown with their goalkeeping attributes (DIV/HAN/KIC/REF/SPD/POS)
  const isKeeper = player.position === "GK";
  const attrRows = useMemo(() => {
    // faceAttributes: the same rows (and band seeds) the Transfers market shows
    const rows = faceAttributes(player, boosts);
    // Seeds match the Transfers screen's attribute bands (pace, shooting, …)
    return rows.map((a) => {
      const r = scoutedValue(player, state, a.v, a.key);
      return r.exact ? { ...a, label: String(a.v) } : { ...a, v: Math.round(r.mid), label: r.label, range: r };
    });
  }, [player, boosts, isKeeper, state.playerTeam, state.staff?.scout, state.facilities?.scoutingNetwork, state.scoutKnowledge, state.transferHistory]);
  const badges = useMemo(() => getPlayerBadges(player), [player]);
  // (signed this season from another league: his games there count too)
  const seasonStats = useMemo(() => seasonCardWithFormer(player, state.currentSeason), [player, state.currentSeason]);

  // Team matches for game log
  // Game log: only matches where this player actually appeared
  // (a player signed mid-season keeps the games he played for his old club)
  const teamMatches = useMemo(() => {
    if (!team) return [];
    return state.matches
      .filter(
        (m) =>
          m.played &&
          (m.season || 1) === state.currentSeason &&
          // Only include matches where the player has an appearance event
          (seasonStats?.matches || []).some(
            (ev) =>
              ev.matchId === m.id &&
              (ev.statType === "appearance" ||
                ev.statType === "substitute_appearance"),
          ),
      )
      .sort((a, b) => b.week - a.week);
  }, [state.matches, team?.id, state.currentSeason, seasonStats]);

  // Country matches (summer tournaments, utils/intlStats.js) of this season.
  // In tournament mode they're already state.matches (the tournament view).
  const intl = useMemo(() => intlOf(player, state), [player, state.tournament, state.intlBank]); // eslint-disable-line react-hooks/exhaustive-deps
  const intlGames = useMemo(() => {
    if (state.tournamentView || !intl?.log?.length) return [];
    return intl.log
      .filter((x) => (x.season || 0) === state.currentSeason)
      .slice()
      .reverse()
      .map((x) => ({ intl: x, id: `intl_${x.m}` }));
  }, [intl, state.tournamentView, state.currentSeason]);
  // Another league's player: his simulated league games, and anyone's
  // simulated cup / European ties (same card as a country match)
  const worldGames = useMemo(() => {
    // (on the tournament view the game log is the tournament's)
    if (state.tournamentView) return [];
    // (signed this season from another league: his games at the old club, kept at the signing)
    const former = !isWorldPlayer && player.formerLog?.season === state.currentSeason ? player.formerLog.games || [] : [];
    const league = isWorldPlayer ? worldGameLog(simState, player) : former;
    // (his games on loan at a club of another league: utils/loanGameLog.js)
    const onLoan = isWorldPlayer ? [] : loanGamesIn(player, state.currentSeason);
    return [...league, ...onLoan, ...compGameLog(simState, compGames)].map((x) => ({ intl: x, id: `world_${x.m}`, week: x.wk }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWorldPlayer, player, compGames, worldPoolV, state.currentSeason]);
  // Newest first across his club's matches and the simulated ones
  const gameLog = useMemo(
    () => [...[...teamMatches, ...worldGames].sort((a, b) => (b.week || 0) - (a.week || 0)), ...intlGames],
    [teamMatches, worldGames, intlGames],
  );

  // Transfer history for this player, most recent first: the career's moves and
  // the world market's, loans marked as their start / end (loans.careerMoves).
  // By id only: a returned regen has the old player's name but a new id and a clean record
  // (old entries without an id still match by name)
  const playerTransfers = useMemo(
    () => careerMoves(state, player),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.transferHistory, state.world?.moves, state.teams, player],
  );

  // All other teams this player played for (besides current)
  // Build team history from player.teamHistory (includes current + previous teams)
  const teamHistoryEntries = useMemo(() => {
    const history = player.teamHistory || [];
    return history
      .map((entry) => {
        // Try to find team by ID first, then by name as fallback
        const teamData =
          state.teams.find((t) => t.id === entry.teamId) ||
          state.teams.find(
            (t) =>
              t.name === entry.teamName || t.displayName === entry.teamName,
          );
        // Merge: prefer live team data, fall back to stored teamHistory data
        return {
          ...entry,
          team: teamData || {
            id: entry.teamId,
            name: entry.teamName,
            displayName: entry.teamName,
            teamColor: entry.teamColor || "",
            teamLogoUrl: entry.teamLogoUrl || "",
          },
          isCurrent: !entry.endSeason,
        };
      })
      .sort((a, b) => {
        if (a.isCurrent && !b.isCurrent) return -1;
        if (!a.isCurrent && b.isCurrent) return 1;
        if (a.startSeason !== b.startSeason)
          return b.startSeason - a.startSeason;
        return b.startWeek - a.startWeek;
      });
  }, [player.teamHistory, state.teams]);

  // Game log stats per match — uses stored match_rating when available
  const getMatchStats = useCallback(
    (m) => {
      const matchEvents =
        seasonStats?.matches?.filter((ev) => ev.matchId === m.id) || [];
      const goals = matchEvents.filter((e) => e.statType === "goal").length;
      const assists = matchEvents.filter((e) => e.statType === "assist").length;
      const saves = matchEvents.filter((e) => e.statType === "save").length;
      const yellowCards = matchEvents.filter(
        (e) => e.statType === "yellow_card",
      ).length;
      const redCards = matchEvents.filter(
        (e) => e.statType === "red_card",
      ).length;
      const minutes =
        matchEvents
          .filter((e) => e.statType === "minutes_played")
          .reduce((s, e) => s + (e.minutes || 90), 0) || 90;

      // Use stored match_rating if available, otherwise compute
      const storedRating = matchEvents.find(
        (e) => e.statType === "match_rating",
      );
      let rating;
      if (storedRating && storedRating.rating != null) {
        rating = storedRating.rating;
      } else {
        const tackles = matchEvents.filter(
          (e) => e.statType === "successful_tackle",
        ).length;
        const interceptions = matchEvents.filter(
          (e) => e.statType === "interception",
        ).length;
        let r = 6.5;
        r +=
          goals * 0.8 +
          assists * 0.5 +
          saves * 0.3 +
          tackles * 0.1 +
          interceptions * 0.1;
        rating = Math.round(Math.min(10, Math.max(1, r)) * 10) / 10;
      }

      // (a game for the club he came from: from that side of it)
      const side = clubInMatch(m, player.id, team?.id);
      const isHome = side == null || String(m.homeTeam) === String(side);
      const ga = isHome ? m.awayScore : m.homeScore;
      const cleanSheet = ga === 0 ? 1 : 0;

      return {
        rating: typeof rating === "number" ? Math.round(rating * 10) / 10 : 6.0,
        goals,
        assists,
        saves,
        goalsAgainst: ga,
        cleanSheet,
        minutes,
        yellowCards,
        redCards,
      };
    },
    [seasonStats, team?.id, player.id],
  );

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

  const renderHeader = () => (
    <View
      style={[styles.header, { paddingTop: insets.top + 8 }, headerEdge]}
      onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
    >
      {/* Back sits in the header's own top row, clear of the portrait */}
      <View style={styles.headerTopRow}>
        <HeaderBackButton navigation={navigation} testID="player-back" />
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          marginTop: 10,
        }}
      >
        <PlayerFace
          name={player.name}
          faceUrl={player.playerFaceUrl}
          playerId={player.id}
          size={64}
          color={theme.colors.surface}
          style={{
            borderWidth: 3,
            borderColor: theme.getPositionColor(player.position),
          }}
        />
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: 22,
              fontWeight: "800",
              color: theme.colors.textPrimary,
            }}
          >
            {player.name}
          </Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              marginTop: 6,
            }}
          >
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: 6,
                backgroundColor: theme.getPositionColor(player.position),
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "800",
                  color: "#fff",
                }}
              >
                {player.position}
              </Text>
            </View>
            <Text
              style={{
                fontSize: 13,
                color: theme.colors.textSecondary,
              }}
            >
              Age {player.age}
            </Text>
            <Text
              style={{
                fontSize: 13,
                color: theme.colors.textSecondary,
              }}
            >
              OVR {ovrShown.label}
              {today?.drop ? ` (${today.eff} today)` : ""}
            </Text>
          </View>
          <Text
            style={{
              fontSize: 13,
              color: theme.colors.textTertiary,
              marginTop: 4,
            }}
          >
            {former?.status.kind === "retired" ? "Retired" : former?.status.kind === "free" ? "Free agent" : former?.status.kind === "released" ? "Released" : team?.name || ""}
            {player.retiring ? " · Retiring at the end of the season" : ""}
            {player.formerOf ? ` · Back from retirement (peak ${player.formerOf.peak})` : ""}
          </Text>
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-around",
          marginTop: 16,
          paddingTop: 14,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.cardBorder,
        }}
      >
        {[
          {
            v: ovrShown.label,
            l: "OVR",
            c: theme.getRatingColor(ovrShown.mid / 10),
          },
          {
            v: moneyBandLabel(valueShown, player.value),
            l: "Value",
            c: theme.colors.success,
          },
          {
            v: player.wage ? `$${(player.wage / 1000).toFixed(0)}K/w` : "—",
            l: "Wage",
            c: theme.colors.textSecondary,
          },
          {
            v: `${player.contract}yr`,
            l: "Contract",
            c: theme.colors.textSecondary,
          },
          {
            v: moraleLabel(player.morale ?? 75).label,
            l: "Morale",
            c: moraleLabel(player.morale ?? 75).color,
          },
        ]
          // No contract or morale to know of a man who has left; what he did instead
          .filter((x) => !former || !["Contract", "Morale", ...(former.status.kind === "retired" || !player.value ? ["Value"] : []), ...(former.status.kind === "retired" || !player.wage ? ["Wage"] : [])].includes(x.l))
          .concat(former ? [{ v: String(former.status.apps), l: "Games", c: theme.colors.textPrimary }, { v: String(former.status.goals), l: "Goals", c: theme.colors.textPrimary }] : [])
          .map((s, i) => (
          <View key={i} style={{ alignItems: "center", flexShrink: 1 }}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={{
                // Scouted bands ("$9.8M–14.1M", "78–90") are longer than one figure
                fontSize: String(s.v).length > 7 ? 13 : 16,
                fontWeight: "800",
                color: s.c,
              }}
            >
              {s.v}
            </Text>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: theme.colors.textTertiary,
                marginTop: 2,
              }}
            >
              {s.l}
            </Text>
          </View>
        ))}
      </View>
      {former ? (
        <View style={styles.formerRow} testID="player-former">
          <Ionicons name={former.status.icon} size={18} color={former.status.kind === "retired" ? theme.colors.gold : theme.colors.textSecondary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.formerTitle} testID="player-former-title">{former.status.title}</Text>
            <Text style={styles.formerText}>{former.status.text} {former.status.record} on record.</Text>
          </View>
        </View>
      ) : null}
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
      {/* Current Season */}
      <CurrentSeasonCard
        player={player}
        team={team}
        seasonStats={seasonStats}
        currentSeason={state.currentSeason}
        former={!!former}
      />

      {/* Ratings Tracker */}
      {seasonStats && (
        <View style={{ marginHorizontal: 12, marginTop: 14 }}>
          <RatingChart
            player={player}
            currentSeason={state.currentSeason}
            matches={state.matches}
            teamId={team?.id}
          />
        </View>
      )}

      {/* Player Attributes — hexagon left, list right (an old record may not have kept them) */}
      {former && !isKeeper && player.pace == null ? null : <SectionBubble title={isKeeper ? "Goalkeeper Attributes" : "Player Attributes"}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
          }}
        >
          {/* Left side - 60% */}
          <View
            style={{
              flex: 0.6,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <HexagonChart attrs={attrRows} />
          </View>

          {/* Right side - 40% */}
          <View
            style={{
              flex: 0.4,
              paddingLeft: 14,
            }}
          >
            {attrRows.map((a) => (
              <View
                key={a.k}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingVertical: 4,
                }}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={{
                    width: 72,
                    fontSize: 12,
                    fontWeight: "700",
                    color: theme.colors.textSecondary,
                  }}
                >
                  {a.full}
                </Text>

                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: a.range ? 13 : 16,
                    fontWeight: "800",
                    color: theme.colors.textPrimary,
                    minWidth: 30,
                  }}
                >
                  {a.label}
                </Text>

                {a.b > 0 && (
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: theme.colors.success,
                    }}
                  >
                    +{a.b}
                  </Text>
                )}
              </View>
            ))}
          </View>
        </View>
      </SectionBubble>}

      {/* Positions & Foot */}
      <SectionBubble title="Positions & Foot">
        {/* Top: Pitch + Position text */}
        <View
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}
        >
          <PositionPitch player={player} />
          <View style={{ flex: 1, paddingTop: 4 }}>
            <Text
              style={{
                fontSize: 10,
                fontWeight: "700",
                color: theme.colors.textTertiary,
                letterSpacing: 0.5,
                textTransform: "uppercase",
                marginBottom: 4,
              }}
            >
              Primary
            </Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginBottom: 14,
              }}
            >
              <View
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 8,
                  backgroundColor: theme.getRatingColor(
                    (livePositionRating(player, player.originalPositions?.split(",")[0]) || player.overall) / 10,
                  ),
                }}
              >
                <Text
                  style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}
                >
                  {player.originalPositions?.split(",")[0]?.trim() ||
                    player.position}
                </Text>
              </View>
              {livePositionRating(player, player.originalPositions?.split(",")[0]) != null && (
                <Text
                  style={{
                    fontSize: 18,
                    fontWeight: "800",
                    color: theme.getRatingColor(livePositionRating(player, player.originalPositions.split(",")[0]) / 10),
                  }}
                  testID="player-primary-level"
                >
                  {livePositionRating(player, player.originalPositions.split(",")[0])}
                </Text>
              )}
            </View>
            {player.originalPositions?.split(",").length > 1 && (
              <>
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "700",
                    color: theme.colors.textTertiary,
                    letterSpacing: 0.5,
                    textTransform: "uppercase",
                    marginBottom: 4,
                  }}
                >
                  Other Positions
                </Text>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
                >
                  {player.originalPositions
                    .split(",")
                    .slice(1)
                    .map((pos) => {
                      const trimmed = pos.trim().toUpperCase();
                      const rating = livePositionRating(player, trimmed);
                      const color =
                        rating != null
                          ? theme.getRatingColor(rating / 10)
                          : theme.colors.textSecondary;
                      return (
                        <View
                          key={trimmed}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: color + "22",
                              borderWidth: 1,
                              borderColor: color + "44",
                            }}
                          >
                            <Text
                              style={{ fontSize: 12, fontWeight: "700", color }}
                            >
                              {trimmed}
                            </Text>
                          </View>
                          {rating != null && (
                            <Text
                              style={{ fontSize: 13, fontWeight: "800", color }}
                            >
                              {rating}
                            </Text>
                          )}
                        </View>
                      );
                    })}
                </View>
              </>
            )}
          </View>
        </View>
        {/* Divider */}
        <View
          style={{
            height: 1,
            backgroundColor: theme.colors.cardBorder,
            marginVertical: 14,
          }}
        />
        {/* Bottom: Preferred Foot */}
        <View style={{ alignItems: "center" }}>
          <Text
            style={{
              fontSize: 10,
              fontWeight: "700",
              color: theme.colors.textTertiary,
              letterSpacing: 0.5,
              textTransform: "uppercase",
              marginBottom: 10,
            }}
          >
            Preferred Foot
          </Text>
          <FootIndicator player={player} />
        </View>
      </SectionBubble>

      {/* Badges */}
      <SectionBubble title="Badges">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {Object.entries(BADGE_DEFINITIONS).map(([id, badge]) => {
            const level = normalizeBadgeLevel(badges[id]);
            const levelInfo = level ? BADGE_LEVELS[level.toUpperCase()] : null;
            const progress = calculateBadgeProgress(player, id);
            // The next level above the one held (not the first the stats miss)
            const nextTier = getNextLevel(level, progress);
            const nextTierInfo = nextTier
              ? BADGE_LEVELS[nextTier.toUpperCase()]
              : null;
            const nextTierProgress = nextTier ? progress?.[nextTier] : null;
            // Use next tier color for border if no badge earned yet, otherwise use current level
            // Border color: earned level color, or previous tier color if working on next, or default
            let borderColor = theme.colors.cardBorder;
            if (levelInfo) {
              borderColor = levelInfo.color;
            } else {
              const tierOrder = ["bronze", "silver", "gold", "diamond"];
              const nextIdx = nextTier ? tierOrder.indexOf(nextTier) : -1;
              if (nextIdx > 0) {
                const prevTier = tierOrder[nextIdx - 1];
                const prevCompleted = progress?.[prevTier]?.completed;
                if (prevCompleted) {
                  borderColor = BADGE_LEVELS[prevTier.toUpperCase()].color;
                }
              }
            }
            // Show next tier progress percentage, or 100% if all complete
            const displayPercent =
              levelInfo && !nextTier ? 100 : nextTierProgress?.progress || 0;
            return (
              <TouchableOpacity
                key={id}
                onPress={() =>
                  setSelectedBadge({
                    id,
                    badge,
                    level,
                    levelInfo,
                    progress,
                  })
                }
                activeOpacity={0.7}
                style={{
                  width: "30%",
                  flexGrow: 1,
                  backgroundColor: theme.colors.primary,
                  borderRadius: 10,
                  padding: 10,
                  alignItems: "center",
                  borderWidth: 1.5,
                  borderColor,
                }}
              >
                <Text style={{ fontSize: 22, marginBottom: 4 }}>
                  {badge.icon}
                </Text>
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "700",
                    color: theme.colors.textPrimary,
                    marginBottom: 4,
                  }}
                >
                  {badge.name}
                </Text>
                {levelInfo ? (
                  <View
                    style={{
                      borderRadius: 8,
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      backgroundColor: levelInfo.color + "33",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: "700",
                        color: theme.legible(levelInfo.color),
                      }}
                    >
                      {levelInfo.name}
                    </Text>
                  </View>
                ) : (
                  <View
                    style={{
                      borderRadius: 8,
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      backgroundColor:
                        (nextTierInfo?.color || theme.colors.textTertiary) +
                        "22",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: "700",
                        color: nextTierInfo?.color ? theme.legible(nextTierInfo.color) : theme.colors.textTertiary,
                      }}
                    >
                      {displayPercent}%
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </SectionBubble>
    </View>
  );

  // ─── Game Log Tab (top5 MatchCard style) ─────────────────────────────────
  const renderGameLogTab = () => {
    const totalPages = Math.ceil(gameLog.length / MATCH_PAGE_SIZE);
    const pageEntries = gameLog.slice(
      matchPage * MATCH_PAGE_SIZE,
      (matchPage + 1) * MATCH_PAGE_SIZE,
    );
    // Round labels for tournament fixtures (MD1, R16, QF…)
    const roundShort = (m) => {
      if (!m.isTournament) return null;
      if (m.stage === "group") return `MD${m.week}`;
      return (state.tournament?.rounds || []).find((r) => r.n === m.week)?.short || "KO";
    };

    if (gameLog.length === 0) {
      return (
        <View style={styles.tabContent}>
          <View
            style={[
              styles.bubble,
              { alignItems: "center", paddingVertical: 30 },
            ]}
          >
            <Text
              style={{
                fontSize: 13,
                color: theme.colors.textTertiary,
              }}
            >
              {former ? "No matches on record this season. His earlier seasons are under Career." : "No matches played yet this season."}
            </Text>
          </View>
        </View>
      );
    }

    return (
      <View style={[styles.tabContent, { paddingBottom: 40 }]}>
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>
            Game Log ({gameLog.length})
          </Text>
        </View>
        {pageEntries.map((m, i) => {
          const isGK = player.position === "GK";
          if (m.intl) {
            // A country match: everything comes from his international log
            const x = m.intl;
            const r = Number(x.r) || 6;
            const ga = x.h ? x.as : x.hs;
            const cells = isGK
              ? [
                  { label: "RTG", value: r.toFixed(1), color: theme.getRatingColor(r) },
                  { label: "GC", value: String(ga) },
                  { label: "CS", value: String(ga === 0 ? 1 : 0) },
                  { label: "MP", value: String(x.mins || 90) },
                ]
              : [
                  { label: "RTG", value: r.toFixed(1), color: theme.getRatingColor(r) },
                  { label: "GLS", value: String(x.g || 0) },
                  { label: "AST", value: String(x.a || 0) },
                  { label: "MP", value: String(x.mins || 90) },
                ];
            const match = { id: m.id, played: true, homeScore: x.hs, awayScore: x.as, homeTeam: x.h ? x.t : x.opp, awayTeam: x.h ? x.opp : x.t, label: x.loan ? "LOAN" : intlRoundShort(x.rd, x.st), comp: x.comp, sub: x.loan ? `${x.comp} · ${intlRoundShort(x.rd, x.st) === "KO" ? x.rd : intlRoundShort(x.rd, x.st)}` : x.comp };
            return (
              <View key={m.id} style={mcStyles.cardWrap} testID={x.loan ? `gamelog-loan-${x.m}` : `gamelog-intl-${x.m}`}>
                <MatchCardComponent
                  match={match}
                  playerTeam={{ id: x.t, name: x.tn, displayName: x.tn, teamColor: x.tc, teamLogoUrl: x.tl }}
                  opponent={{ name: x.on, color: x.oc, logo: x.ol, isHome: !!x.h }}
                  stats4={cells}
                  yellowCards={x.yc || 0}
                  redCards={x.rc || 0}
                  shootout={x.so}
                />
              </View>
            );
          }
          const stats = getMatchStats(m);

          // Always show 4 stats: RTG + 3 position-based
          const statValues = isGK
            ? [
                {
                  label: "RTG",
                  value: stats.rating.toFixed(1),
                  color: theme.getRatingColor(stats.rating),
                },
                { label: "SV", value: String(stats.saves) },
                { label: "CS", value: String(stats.cleanSheet) },
                { label: "MP", value: String(stats.minutes) },
              ]
            : [
                {
                  label: "RTG",
                  value: stats.rating.toFixed(1),
                  color: theme.getRatingColor(stats.rating),
                },
                { label: "GLS", value: String(stats.goals) },
                { label: "AST", value: String(stats.assists) },
                { label: "MP", value: String(stats.minutes) },
              ];

          // Card indicator
          const hasRed = stats.redCards > 0;
          const hasYellow = stats.yellowCards > 0;

          // The club he played this match for (a mid-season signing keeps the
          // games he played for his old club)
          const ratedFor = (m.events || []).find((e) => e.type === "match_rating" && e.playerId === player.id)?.teamId;
          const forId =
            ratedFor != null && (String(ratedFor) === String(m.homeTeam) || String(ratedFor) === String(m.awayTeam))
              ? ratedFor
              : String(m.homeTeam) === String(team?.id) || String(m.awayTeam) === String(team?.id)
                ? team?.id
                : null;
          const pTeam = forId == null ? team : String(forId) === String(team?.id) ? team : teamById(state, forId) || team;
          const appEntry = (seasonStats?.matches || []).find(
            (ev) => ev.matchId === m.id && (ev.statType === "appearance" || ev.statType === "substitute_appearance"),
          );
          return (
            <View key={m.id} style={mcStyles.cardWrap}>
              <MatchCardComponent
                match={{ ...m, comp: m.isFriendly ? null : m.competition || state.leagueData?.leagueName, ...(roundShort(m) ? { label: roundShort(m), sub: m.round } : null) }}
                playerTeam={pTeam}
                opponent={matchOpponent(state, m, pTeam?.id, appEntry)}
                stats4={statValues}
                yellowCards={stats.yellowCards}
                redCards={stats.redCards}
              />
            </View>
          );
        })}

        {/* Pagination */}
        {totalPages > 1 && (
          <View style={mcStyles.pagination}>
            <TouchableOpacity
              style={[
                mcStyles.pageBtn,
                {
                  backgroundColor: theme.colors.surface,
                  opacity: matchPage === 0 ? 0.35 : 1,
                },
              ]}
              disabled={matchPage === 0}
              onPress={() => setMatchPage((p) => p - 1)}
              activeOpacity={0.75}
            >
              <Text
                style={[mcStyles.pageBtnText, { color: theme.colors.accent }]}
              >
                ‹ Prev
              </Text>
            </TouchableOpacity>
            <Text
              style={[
                mcStyles.pageLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              {matchPage + 1} / {totalPages}
            </Text>
            <TouchableOpacity
              style={[
                mcStyles.pageBtn,
                {
                  backgroundColor: theme.colors.surface,
                  opacity: matchPage === totalPages - 1 ? 0.35 : 1,
                },
              ]}
              disabled={matchPage === totalPages - 1}
              onPress={() => setMatchPage((p) => p + 1)}
              activeOpacity={0.75}
            >
              <Text
                style={[mcStyles.pageBtnText, { color: theme.colors.accent }]}
              >
                Next ›
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  // ─── Career Tab (top5 style with teams & transfers) ──────────────────────
  const renderCareerTab = () => {
    const isGK = player.position === "GK";
    // Season Stats rows, Country Stats rows, and Career Stats = their sum
    // (utils/intlStats.careerTables)
    const { seasonRows, natSeasons, natFirstSeason, totals: ct } = careerTables(player, intl);
    const totalApps = ct.ap;
    const totalGoals = ct.g;
    const totalAssists = ct.a;
    const totalGoalsAgainst = ct.gc;
    const totalCleanSheets = ct.cs;
    const totalMins = ct.mp;
    const avgRating = ct.rating;
    const totalMotm = ct.motm;

    // Club awards plus summer-tournament honours (utils/tournaments.js: state.tournamentHonours)
    // (a Club World Cup's medals go with his club's season, not a group of their own: intlStats.tourClubId)
    const tournamentHonours = (state.tournamentHonours?.[String(player?.id)] || []).map((h) => {
      const clubId = tourClubId(h.teamId);
      return clubId !== String(h.teamId ?? "") ? { ...h, teamId: clubId, clubTour: true } : h;
    });
    // …club trophies he played his part in (utils/playerTrophies.js: league titles, cups, Europe)
    // (and the world's: another league's title, cup or European trophy — utils/worldTrophies.js)
    const clubTrophies = allClubTrophies(state, player?.id);
    // …and season awards from the galas' records (a Golden Ball podium from another league)
    const galaAwards = awardsFromHistory(state.awardsHistory, player);
    const extraHonours = [...galaAwards, ...tournamentHonours, ...clubTrophies];
    const honourGroups = honoursBySeason(extraHonours.length ? { ...player, awards: [...(player.awards || []), ...extraHonours] } : player);
    // Cells for a season/competition line: rating from the archived rating
    // sums (the per-match log is cleared at season end, which is what left
    // past seasons showing "—"), apps from the aggregate count.
    const statCells = (l) => {
      const r = lineRating(l);
      return isGK
        ? [r != null ? r.toFixed(1) : "—", String(l.gc || 0), String(l.cs || 0), String(l.ap || 0)]
        : [r != null ? r.toFixed(1) : "—", String(l.g || 0), String(l.a || 0), String(l.ap || 0)];
    };
    const rtgStr = avgRating != null ? avgRating.toFixed(1) : "—";
    const rtgColor =
      avgRating != null
        ? theme.getRatingColor(avgRating)
        : theme.colors.textPrimary;

    // Two rows of three
    const careerCells = isGK
      ? [
          { label: "APP", value: String(totalApps) },
          { label: "CS", value: String(totalCleanSheets) },
          { label: "GC", value: String(totalGoalsAgainst) },
          { label: "RTG", value: rtgStr, color: rtgColor },
          { label: "MOTM", value: String(totalMotm) },
          { label: "MP", value: String(totalMins) },
        ]
      : [
          { label: "APP", value: String(totalApps) },
          { label: "GLS", value: String(totalGoals) },
          { label: "AST", value: String(totalAssists) },
          { label: "RTG", value: rtgStr, color: rtgColor },
          { label: "MOTM", value: String(totalMotm) },
          { label: "MP", value: String(totalMins) },
        ];

    const tourCells = (x) => {
      const r = x.ap ? x.rs / x.ap : null;
      return isGK
        ? [r != null ? r.toFixed(1) : "—", String(x.gc || 0), String(x.cs || 0), String(x.ap || 0)]
        : [r != null ? r.toFixed(1) : "—", String(x.g || 0), String(x.a || 0), String(x.ap || 0)];
    };
    const statGrid = (cells, testID) => (
      <View style={careerStyles.grid} testID={testID}>
        {[cells.slice(0, 3), cells.slice(3, 6)].map((row, ri) => (
          <View key={ri} style={[careerStyles.gridRow, ri === 1 && careerStyles.gridRowLast]}>
            {row.map(({ label, value, color }) => (
              <View key={label} style={careerStyles.gridCell}>
                <Text style={[careerStyles.gridValue, color && { color }]}>{value}</Text>
                <Text style={careerStyles.gridLabel}>{label}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    );

    const seasonHeaders = isGK
      ? ["RTG", "GC", "CS", "APP"]
      : ["RTG", "GLS", "AST", "APP"];

    return (
      <View style={styles.tabContent}>
        {/* Career Totals (club + country), two rows of three */}
        <SectionBubble title="Career Stats">{statGrid(careerCells, "career-stats-grid")}</SectionBubble>

        {/* Season-by-season: one row per club per season; tap for the competitions */}
        {seasonRows.length > 0 && (
          <SectionBubble title="Season Stats">
            <View style={careerStyles.headRow}>
              <Text style={[careerStyles.headCell, { flex: 1, textAlign: "left" }]}>Club</Text>
              {seasonHeaders.map((h) => (
                <Text key={h} style={careerStyles.headCell}>{h}</Text>
              ))}
              <View style={{ width: 18 }} />
            </View>
            {seasonRows.map((row, ri) => {
              const club = clubDisplay(state, row.teamId, player);
              const open = openSeasonRow === row.key;
              const expandable = row.comps.length > 0;
              const vals = statCells(row.totals);
              return (
                <View
                  key={row.key}
                  style={[careerStyles.rowWrap, ri === seasonRows.length - 1 && { borderBottomWidth: 0 }]}
                >
                  <TouchableOpacity
                    activeOpacity={0.7}
                    disabled={!expandable}
                    onPress={() => setOpenSeasonRow(open ? null : row.key)}
                    style={careerStyles.row}
                    testID={`season-row-${row.key}`}
                  >
                    <View style={careerStyles.rowLabel}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <TeamBadge teamName={club.name} teamColor={club.color} logoUrl={club.logo} size={26} />
                        <View style={{ flex: 1 }}>
                          <Text style={careerStyles.clubName} numberOfLines={1}>{club.name}</Text>
                          <Text style={careerStyles.seasonLabel}>Season {row.season}</Text>
                        </View>
                      </View>
                    </View>
                    {vals.map((v, vi) => (
                      <Text
                        key={vi}
                        style={[
                          careerStyles.cell,
                          vi === 0 && v !== "—" && { color: theme.getRatingColor(parseFloat(v)) },
                        ]}
                      >
                        {v}
                      </Text>
                    ))}
                    <Ionicons
                      name={open ? "chevron-up" : "chevron-down"}
                      size={13}
                      color={expandable ? theme.colors.textTertiary : "transparent"}
                      style={{ width: 18, textAlign: "right" }}
                    />
                  </TouchableOpacity>
                  {open &&
                    row.comps.map((c, ci) => {
                      const cv = statCells(c);
                      return (
                        <View key={`${c.k}_${c.n}_${ci}`} style={careerStyles.compRow}>
                          <View style={[careerStyles.rowLabel, { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 8 }]}>
                            <CompetitionLogo name={c.n} size={22} icon={COMP_ICON[c.k] || "football"} color={COMP_COLOR[c.k] || theme.colors.accent} />
                            <View style={{ flex: 1 }}>
                              <Text style={careerStyles.compName} numberOfLines={1}>{c.n}</Text>
                              <Text style={careerStyles.compKind}>{COMP_KIND_LABEL[c.k] || "Competition"}</Text>
                            </View>
                          </View>
                          {cv.map((v, vi) => (
                            <Text
                              key={vi}
                              style={[
                                careerStyles.cell,
                                careerStyles.compCell,
                                vi === 0 && v !== "—" && { color: theme.getRatingColor(parseFloat(v)) },
                              ]}
                            >
                              {v}
                            </Text>
                          ))}
                          <View style={{ width: 18 }} />
                        </View>
                      );
                    })}
                </View>
              );
            })}
          </SectionBubble>
        )}

        {/* Country stats: one row per season for his nation (same look as
            Season Stats); tap for that summer's tournaments */}
        {natSeasons.length > 0 && (
          <SectionBubble title="Country Stats">
            <View style={careerStyles.headRow} testID="country-stats">
              <Text style={[careerStyles.headCell, { flex: 1, textAlign: "left" }]}>Country</Text>
              {seasonHeaders.map((h) => (
                <Text key={h} style={careerStyles.headCell}>{h}</Text>
              ))}
              <View style={{ width: 18 }} />
            </View>
            {natSeasons.map((row, ri) => {
              const key = `intl_${row.season}`;
              const open = openSeasonRow === key;
              return (
                <View key={key} style={[careerStyles.rowWrap, ri === natSeasons.length - 1 && { borderBottomWidth: 0 }]}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => setOpenSeasonRow(open ? null : key)}
                    style={careerStyles.row}
                    testID={`country-row-${row.season}`}
                  >
                    <View style={careerStyles.rowLabel}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <TeamBadge teamName={row.name} nation={row.nation} teamColor={row.color} size={26} />
                        <View style={{ flex: 1 }}>
                          <Text style={careerStyles.clubName} numberOfLines={1}>{row.name}</Text>
                          <Text style={careerStyles.seasonLabel}>Season {row.season}</Text>
                        </View>
                      </View>
                    </View>
                    {tourCells(row.totals).map((v, vi) => (
                      <Text key={vi} style={[careerStyles.cell, vi === 0 && v !== "—" && { color: theme.getRatingColor(parseFloat(v)) }]}>{v}</Text>
                    ))}
                    <Ionicons name={open ? "chevron-up" : "chevron-down"} size={13} color={theme.colors.textTertiary} style={{ width: 18, textAlign: "right" }} />
                  </TouchableOpacity>
                  {open &&
                    row.tours.map((x) => (
                      <View key={x.tid} style={careerStyles.compRow} testID={`country-tour-${x.tid}`}>
                        <View style={[careerStyles.rowLabel, { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 8 }]}>
                          <CompetitionLogo name={x.name} size={22} color={theme.colors.gold} />
                          <View style={{ flex: 1 }}>
                            <Text style={careerStyles.compName} numberOfLines={1}>{x.name}</Text>
                            <Text style={[careerStyles.compKind, x.won && { color: "#FFD23F" }]} numberOfLines={1}>
                              {x.live ? "In progress" : x.finish || "International"}
                            </Text>
                          </View>
                        </View>
                        {tourCells(x).map((v, vi) => (
                          <Text key={vi} style={[careerStyles.cell, careerStyles.compCell, vi === 0 && v !== "—" && { color: theme.getRatingColor(parseFloat(v)) }]}>{v}</Text>
                        ))}
                        <View style={{ width: 18 }} />
                      </View>
                    ))}
                </View>
              );
            })}
          </SectionBubble>
        )}

        {/* Teams section */}
        <SectionBubble title="Teams">
          {teamHistoryEntries.map((entry, i) => {
            const teamData = entry.team;
            const teamColor = teamData?.teamColor || theme.colors.textTertiary;
            const formatDate = (season, week) => {
              if (!season) return "Present";
              return `S${season}, W${week}`;
            };
            const startLabel = formatDate(entry.startSeason, entry.startWeek);
            const endLabel = entry.isCurrent
              ? "Present"
              : formatDate(entry.endSeason, entry.endWeek);

            return (
              <View
                key={`${entry.teamId}-${entry.startSeason}-${entry.startWeek}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingVertical: 10,
                  borderBottomWidth:
                    i === teamHistoryEntries.length - 1
                      ? 0
                      : StyleSheet.hairlineWidth,
                  borderBottomColor: theme.colors.cardBorder,
                  borderLeftWidth: 3,
                  borderLeftColor: teamColor,
                  paddingLeft: 12,
                }}
              >
                <TeamBadge
                  teamName={
                    teamData?.displayName || teamData?.name || entry.teamName
                  }
                  teamColor={teamColor}
                  logoUrl={teamData?.teamLogoUrl}
                  size={40}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "700",
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {teamData?.displayName || teamData?.name || entry.teamName}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      color: entry.isCurrent
                        ? theme.colors.success
                        : theme.colors.textTertiary,
                      marginTop: 2,
                      fontWeight: entry.isCurrent ? "700" : "400",
                    }}
                  >
                    {startLabel} → {endLabel}
                  </Text>
                </View>
              </View>
            );
          })}
          {/* The country he plays for */}
          {natSeasons.length > 0 && (
            <View
              testID="teams-national"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingVertical: 10,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.cardBorder,
                borderLeftWidth: 3,
                borderLeftColor: intl.color || theme.colors.textTertiary,
                paddingLeft: 12,
              }}
            >
              <TeamBadge teamName={intl.teamName || intl.nation} nation={intl.nation} teamColor={intl.color} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary }}>
                  {intl.teamName || intl.nation}
                </Text>
                <Text style={{ fontSize: 12, color: theme.colors.success, marginTop: 2, fontWeight: "700" }}>
                  S{natFirstSeason} → Present
                </Text>
              </View>
            </View>
          )}
        </SectionBubble>

        {/* Transfers section */}
        {playerTransfers.length > 0 && (
          <SectionBubble title="Transfers">
            {playerTransfers.map((t, i) => {
              const isIn = t.type === "IN";
              const findTeam = (name, id, storedColor, storedLogo) =>
                state.teams.find((tk) => tk.id === String(id)) ||
                state.teams.find(
                  (tk) => tk.name === name || tk.displayName === name,
                ) ||
                // A club of another league (the world's), by id
                (id != null ? teamById(state, id) : null) ||
                (name
                  ? {
                      name,
                      displayName: name,
                      teamColor: storedColor || "",
                      teamLogoUrl: storedLogo || "",
                    }
                  : null);
              // Always use the transfer record's from/to team data
              // This works for IN, OUT, and AI transfers
              const fromTeam = findTeam(
                t.fromTeam,
                t.fromTeamId,
                t.fromTeamColor,
                t.fromTeamLogoUrl,
              );
              const toTeam = findTeam(t.toTeam, t.toTeamId, t.toTeamColor, t.toTeamLogoUrl);
              // A loan: a purple arrow, "Loan Start" when he goes, "Loan End" when he comes back
              const loanKind = t.kind === "loanStart" ? "Loan Start" : t.kind === "loanEnd" ? "Loan End" : null;
              const fromColor =
                fromTeam?.teamColor || theme.colors.textTertiary;
              const toColor = toTeam?.teamColor || theme.colors.textTertiary;

              return (
                <View
                  key={i}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: 10,
                    borderBottomWidth:
                      i === playerTransfers.length - 1
                        ? 0
                        : StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.cardBorder,
                    gap: 10,
                  }}
                >
                  {/* From team */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      flex: 1,
                      gap: 8,
                    }}
                  >
                    <TeamBadge
                      teamName={
                        fromTeam?.displayName ||
                        fromTeam?.name ||
                        t.fromTeam ||
                        "?"
                      }
                      teamColor={fromColor}
                      logoUrl={fromTeam?.teamLogoUrl}
                      size={32}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 11,
                          color: theme.colors.textTertiary,
                          fontWeight: "600",
                        }}
                      >
                        From
                      </Text>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: theme.colors.textPrimary,
                        }}
                        numberOfLines={1}
                      >
                        {fromTeam?.displayName ||
                          fromTeam?.name ||
                          t.fromTeam ||
                          "Unknown"}
                      </Text>
                    </View>
                  </View>

                  {/* Arrow + amount */}
                  <View style={{ alignItems: "center", gap: 2 }} testID={loanKind ? `transfer-loan-${t.kind}` : undefined}>
                    <Ionicons
                      name="arrow-forward"
                      size={16}
                      color={loanKind ? theme.colors.violet : theme.colors.accent}
                    />
                    {loanKind ? (
                      <Text style={{ fontSize: 10, fontWeight: "800", color: theme.colors.violet }}>
                        {loanKind}
                      </Text>
                    ) : null}
                    {t.amount ? (
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: isIn
                            ? theme.colors.error
                            : theme.colors.success,
                        }}
                      >
                        ${(t.amount / 1000000).toFixed(1)}M
                      </Text>
                    ) : null}
                    <Text
                      style={{ fontSize: 10, color: theme.colors.textTertiary }}
                    >
                      S{t.season}, W{t.week}
                    </Text>
                  </View>

                  {/* To team */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      flex: 1,
                      gap: 8,
                      justifyContent: "flex-end",
                    }}
                  >
                    <View style={{ flex: 1, alignItems: "flex-end" }}>
                      <Text
                        style={{
                          fontSize: 11,
                          color: theme.colors.textTertiary,
                          fontWeight: "600",
                        }}
                      >
                        To
                      </Text>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: theme.colors.textPrimary,
                        }}
                        numberOfLines={1}
                      >
                        {toTeam?.displayName ||
                          toTeam?.name ||
                          t.toTeam ||
                          "Unknown"}
                      </Text>
                    </View>
                    <TeamBadge
                      teamName={
                        toTeam?.displayName || toTeam?.name || t.toTeam || "?"
                      }
                      teamColor={toColor}
                      logoUrl={toTeam?.teamLogoUrl}
                      size={32}
                    />
                  </View>
                </View>
              );
            })}
          </SectionBubble>
        )}

        {/* Honours: one row per season (club badge, club + season, award count); tap for the trophy cabinet */}
        <SectionBubble title="Honours">
          {honourGroups.length === 0 ? (
            <Text style={{ padding: 14, fontSize: 12, color: theme.colors.textTertiary }}>
              No individual awards yet. End-of-season awards honour the top three in each category.
            </Text>
          ) : (
            <View testID="player-honours">
              {honourGroups.map((g, gi) => {
                // A national side's tournament: that side's name and colours (a Club World Cup sits in his club's season)
                const tHon = g.awards[0]?.tid && !g.awards.some((a) => a.clubTour || !a.tid) ? g.awards[0] : null;
                const club = tHon ? { name: tHon.teamName, color: tHon.teamColor, logo: tHon.teamLogo } : clubDisplay(state, g.teamId, player);
                const open = openHonour === g.key;
                const wins = g.awards.filter((a) => a.rank === 1).length;
                return (
                  <View
                    key={g.key}
                    style={[
                      careerStyles.rowWrap,
                      gi === honourGroups.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => setOpenHonour(open ? null : g.key)}
                      style={careerStyles.row}
                      testID={`honour-season-${g.season}`}
                    >
                      <TeamBadge teamName={club.name} teamColor={club.color} logoUrl={club.logo} size={30} />
                      <View style={careerStyles.rowLabel}>
                        <Text style={careerStyles.clubName} numberOfLines={1}>{club.name}</Text>
                        <Text style={careerStyles.seasonLabel}>{tHon ? `${tHon.tournament} · Season ${g.season}` : `Season ${g.season}`}</Text>
                      </View>
                      <View style={careerStyles.awardCount}>
                        <Ionicons name="trophy" size={12} color={wins ? "#FFD23F" : theme.colors.textSecondary} />
                        <Text style={careerStyles.awardCountText}>{g.awards.length}</Text>
                      </View>
                      <Ionicons
                        name={open ? "chevron-up" : "chevron-down"}
                        size={14}
                        color={theme.colors.textTertiary}
                        style={{ marginLeft: 6 }}
                      />
                    </TouchableOpacity>
                    {open && (
                      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={careerStyles.cabinetScroll} contentContainerStyle={careerStyles.cabinet} testID={`honour-cabinet-${g.season}`}>
                        {g.awards.map((h, i) => {
                          const def = AWARD_DEFS[h.award] || (h.tid || h.club ? { name: h.short || h.name, icon: h.icon || "trophy", color: h.color || theme.colors.gold } : { name: h.award, icon: "ribbon", color: theme.colors.gold });
                          const medal = MEDAL[h.rank] || theme.colors.textTertiary;
                          return (
                            <View key={`${h.award}_${i}`} style={careerStyles.trophy}>
                              <View style={[careerStyles.trophyDisc, { borderColor: medal, backgroundColor: theme.alpha(def.color, 0.14) }]}>
                                <CompetitionLogo name={h.tid || h.club ? h.name || h.short : null} size={34} fallback={<Ionicons name={def.icon} size={22} color={def.color} />} />
                                <View style={[careerStyles.rankPip, { backgroundColor: medal }]}>
                                  <Text style={careerStyles.rankPipText}>{h.rank}</Text>
                                </View>
                              </View>
                              <Text style={careerStyles.trophyName} numberOfLines={2}>{def.name}</Text>
                              <Text style={[careerStyles.trophyRank, { color: medal }]}>
                                {h.rank === 1 ? "Winner" : `${h.rank}${ORD_SUFFIX[h.rank] || "th"} place`}
                              </Text>
                            </View>
                          );
                        })}
                      </ScrollView>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </SectionBubble>
      </View>
    );
  };

  const tabContent = (
    <>
      {activeTab === "Main" && renderMainTab()}
      {activeTab === "Game Log" && renderGameLogTab()}
      {activeTab === "Career" && renderCareerTab()}
      <View style={{ height: 40 }} />
    </>
  );

  return (
    <View style={styles.container}>
      {split ? (
        <SplitPanes
          testID="player-split"
          {...PANES}
          left={<ScrollView contentContainerStyle={{ paddingBottom: 20 }} showsVerticalScrollIndicator={false}>{renderHeader()}</ScrollView>}
          right={
            <ScrollView contentContainerStyle={{ paddingBottom: 20, paddingTop: insets.top }} showsVerticalScrollIndicator={false} stickyHeaderIndices={[0]}>
              <View style={{ backgroundColor: theme.colors.surface }}>{renderTabs()}</View>
              {tabContent}
            </ScrollView>
          }
        />
      ) : (
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: 20 }}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: false },
        )}
        scrollEventThrottle={16}
      >
        {renderHeader()}

        {/* Sticky: mini banner + tabs */}
        <View style={{ backgroundColor: theme.colors.surface }}>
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
              <HeaderBackButton navigation={navigation} testID="player-sticky-back" size={32} />
              {/* Generated portrait only — real photos are never shown */}
              <PlayerFace
                name={player?.name}
                playerId={player?.id}
                size={32}
                color={theme.getPositionColor(player.position) + "33"}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.stickyMiniName,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {player.name}
                </Text>
                <Text
                  style={{ fontSize: 11, color: theme.colors.textTertiary }}
                >
                  {player.position} • OVR {ovrShown.label} • {team?.name || ""}
                </Text>
              </View>
            </View>
          </Animated.View>
          {renderTabs()}
        </View>

        {tabContent}
      </Animated.ScrollView>
      )}
      {split ? null : (
        <StatusScrim scrollY={scrollY} color={theme.colors.surface} />
      )}

      {/* Badge Detail Modal — next level only, no carryover, fixed labels */}
      <Modal supportedOrientations={MODAL_ORIENTATIONS}
        visible={!!selectedBadge}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedBadge(null)}
      ><ModalSides>
        <Pressable
          style={badgeStyles.overlay}
          onPress={() => setSelectedBadge(null)}
        >
          <Pressable
            style={[
              badgeStyles.sheet,
              { backgroundColor: theme.colors.surface },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {selectedBadge &&
              (() => {
                const { badge, level, levelInfo, progress } = selectedBadge;
                const nextTier = getNextLevel(level, progress);

                if (!nextTier) {
                  // Nothing above the held level — max level
                  const maxInfo = levelInfo || BADGE_LEVELS.DIAMOND;
                  return (
                    <>
                      <View
                        style={[
                          badgeStyles.sheetHeader,
                          {
                            borderBottomColor: theme.colors.cardBorder,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 28 }}>{badge.icon}</Text>
                        <Text
                          style={[
                            badgeStyles.sheetTitle,
                            {
                              color: theme.colors.textPrimary,
                            },
                          ]}
                        >
                          {badge.name}
                        </Text>
                        <View
                          style={[
                            badgeStyles.levelPill,
                            {
                              backgroundColor: maxInfo.color + "33",
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: "800",
                              color: maxInfo.color,
                            }}
                          >
                            {maxInfo.name}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          badgeStyles.sheetDesc,
                          {
                            color: theme.colors.textSecondary,
                          },
                        ]}
                      >
                        {badge.description}
                      </Text>
                      <Text
                        style={[
                          badgeStyles.sheetBoost,
                          {
                            color: theme.colors.textTertiary,
                          },
                        ]}
                      >
                        Stat boost: {prettifyStatLabel(badge.statBoost)} (+
                        {maxInfo.boost})
                      </Text>
                      <View
                        style={{
                          paddingHorizontal: 20,
                          paddingVertical: 24,
                          alignItems: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 16,
                            fontWeight: "700",
                            color: theme.colors.textPrimary,
                          }}
                        >
                          Max level
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[
                          badgeStyles.closeBtn,
                          {
                            borderColor: theme.colors.cardBorder,
                          },
                        ]}
                        onPress={() => setSelectedBadge(null)}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: theme.colors.textSecondary,
                          }}
                        >
                          Close
                        </Text>
                      </TouchableOpacity>
                    </>
                  );
                }

                const tierLevel = BADGE_LEVELS[nextTier.toUpperCase()];
                const tierProgress = progress?.[nextTier];
                const reqs = badge.requirements?.[nextTier] || {};

                return (
                  <>
                    <View
                      style={[
                        badgeStyles.sheetHeader,
                        {
                          borderBottomColor: theme.colors.cardBorder,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 28 }}>{badge.icon}</Text>
                      <Text
                        style={[
                          badgeStyles.sheetTitle,
                          {
                            color: theme.colors.textPrimary,
                          },
                        ]}
                      >
                        {badge.name}
                      </Text>
                      {levelInfo && (
                        <View
                          style={[
                            badgeStyles.levelPill,
                            {
                              backgroundColor: levelInfo.color + "33",
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: "800",
                              color: theme.legible(levelInfo.color),
                            }}
                          >
                            {levelInfo.name}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text
                      style={[
                        badgeStyles.sheetDesc,
                        {
                          color: theme.colors.textSecondary,
                        },
                      ]}
                    >
                      {badge.description}
                    </Text>
                    <Text
                      style={[
                        badgeStyles.sheetBoost,
                        {
                          color: theme.colors.textTertiary,
                        },
                      ]}
                    >
                      Stat boost: {prettifyStatLabel(badge.statBoost)}
                      {levelInfo ? ` (+${levelInfo.boost})` : ""}
                    </Text>

                    {/* Next level progress */}
                    <View
                      style={[
                        badgeStyles.tierCard,
                        {
                          borderColor: tierProgress?.completed
                            ? tierLevel.color
                            : theme.colors.cardBorder,
                        },
                      ]}
                    >
                      <View style={badgeStyles.tierHeader}>
                        <Text
                          style={[
                            badgeStyles.tierName,
                            { color: theme.legible(tierLevel.color) },
                          ]}
                        >
                          Next: {tierLevel.name}
                        </Text>
                        {tierProgress?.completed ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color={tierLevel.color}
                          />
                        ) : (
                          <Text
                            style={{
                              fontSize: 11,
                              color: theme.colors.textTertiary,
                            }}
                          >
                            {tierProgress?.progress || 0}%
                          </Text>
                        )}
                      </View>
                      {Object.entries(reqs).map(([stat, val]) => {
                        const detailed = tierProgress?.detailedProgress?.[stat];
                        const pct = detailed?.progress || 0;
                        return (
                          <View key={stat} style={badgeStyles.reqRow}>
                            <Text
                              style={[
                                badgeStyles.reqLabel,
                                {
                                  color: theme.colors.textSecondary,
                                },
                              ]}
                            >
                              {prettifyStatLabel(stat)}
                            </Text>
                            <View style={{ flex: 1 }}>
                              <View
                                style={[
                                  badgeStyles.reqBarBg,
                                  {
                                    backgroundColor: theme.colors.primary,
                                  },
                                ]}
                              >
                                <View
                                  style={[
                                    badgeStyles.reqBarFill,
                                    {
                                      width: `${Math.min(pct, 100)}%`,
                                      backgroundColor: tierLevel.color,
                                      position: "absolute",
                                      top: 0,
                                      left: 0,
                                      bottom: 0,
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                            <Text
                              style={[
                                badgeStyles.reqValue,
                                {
                                  color: theme.colors.textPrimary,
                                },
                              ]}
                            >
                              {detailed?.current || 0}/{val}
                            </Text>
                          </View>
                        );
                      })}
                    </View>

                    <TouchableOpacity
                      style={[
                        badgeStyles.closeBtn,
                        {
                          borderColor: theme.colors.cardBorder,
                        },
                      ]}
                      onPress={() => setSelectedBadge(null)}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: theme.colors.textSecondary,
                        }}
                      >
                        Close
                      </Text>
                    </TouchableOpacity>
                  </>
                );
              })()}
          </Pressable>
        </Pressable>
      </ModalSides></Modal>
    </View>
  );
};

// ─── Styles ─────────────────────────────────────────────────────────────────

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  formerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary },
  formerTitle: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  formerText: { fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary, marginTop: 2 },
  stickyMiniContent: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  stickyMiniBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: theme.colors.accent + "33",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  stickyMiniName: {
    fontSize: 15,
    fontWeight: "700",
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 34,
  },
  header: {
    paddingTop: 8, // + the safe-area top inset, set inline
    paddingBottom: 16,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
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
    marginHorizontal: 12,
    marginTop: 14,
  },
  sectionBubbleText: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    color: theme.colors.accent,
  },
  teamRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingLeft: 12,
    borderLeftWidth: 3,
  },
  teamLogoBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
});

// ─── Rating Tracker Styles ───────────────────────────────────────────────────
const rtStyles = trackStyles({
  container: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  title: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
  },
  navArrowBtn: {
    width: 64,
    paddingVertical: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  navArrowText: { fontSize: 40, lineHeight: 48 },
  navDate: { fontSize: 22, fontWeight: "800" },
});

// ─── MatchCard Styles ───────────────────────────────────────────────────────
const mcStyles = trackStyles({
  cardWrap: { marginHorizontal: 12, marginTop: 10 },
  card: { borderRadius: 14, overflow: "hidden" },
  cardInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  leftCol: { width: 52, alignItems: "center", gap: 6 },
  dateText: {
    fontSize: 11,
    textAlign: "center",
    fontWeight: "500",
    lineHeight: 15,
  },
  leftBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  leftBadgeText: { fontSize: 10, fontWeight: "800" },
  middle: { flex: 1 },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  statChip: { alignItems: "center", minWidth: 40 },
  chipLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    marginTop: 2,
  },
  chipValue: { fontSize: 20, fontWeight: "800" },
  wldBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
  },
  wldText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
  oppRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  oppPrefix: { fontSize: 11, fontWeight: "600", width: 18 },
  oppComp: { fontSize: 11, fontWeight: "600", marginLeft: "auto", flexShrink: 0, maxWidth: "48%", textAlign: "right" },
  oppBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  oppBadgeText: { fontSize: 8, fontWeight: "800" },
  oppName: { fontSize: 12, fontWeight: "500", flex: 1 },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 12,
    marginTop: 16,
    marginBottom: 4,
  },
  pageBtn: {
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  pageBtnText: { fontSize: 14, fontWeight: "700" },
  pageLabel: { fontSize: 13, fontWeight: "600" },
});

// ─── Badge Modal Styles ─────────────────────────────────────────────────────
const badgeStyles = trackStyles({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "80%",
    paddingBottom: 30,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "800",
    flex: 1,
    marginRight: 10,
  },
  levelPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  sheetDesc: {
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  sheetBoost: {
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 10,
  },
  tierCard: {
    marginHorizontal: 20,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  tierHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  tierName: { fontSize: 14, fontWeight: "800" },
  reqRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
    gap: 8,
  },
  reqLabel: { fontSize: 11, fontWeight: "600", width: 80 },
  reqBarBg: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  reqBarFill: { borderRadius: 3 },
  reqValue: {
    fontSize: 11,
    fontWeight: "700",
    width: 44,
    textAlign: "right",
  },
  closeBtn: {
    marginHorizontal: 20,
    marginTop: 18,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
});

// ─── SectionBubble Styles (Top5 PlayerSectionBubble pattern) ────────────────
const sbStyles = trackStyles({
  card: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: 12,
    marginTop: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    overflow: "hidden",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  accentBar: {
    width: 4,
    height: 16,
    borderRadius: 2,
    backgroundColor: theme.colors.accent,
  },
  titleText: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    color: theme.colors.textPrimary,
  },
  content: {
    padding: 14,
  },
});

// ─── CurrentSeasonCard Styles (Top5 CurrentSeasonCard pattern) ───────────────
const csStyles = trackStyles({
  elsewhere: { marginHorizontal: -14, paddingHorizontal: 14, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  elsewhereRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 4 },
  elsewhereName: { flex: 1, minWidth: 0, fontSize: 11.5, color: theme.colors.textSecondary },
  elsewhereLine: { fontSize: 11.5, fontWeight: "700", color: theme.colors.textPrimary },
  elsewhereAvg: { width: 26, textAlign: "right", fontSize: 11.5, fontWeight: "800", color: theme.colors.textTertiary },
  card: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: 12,
    marginTop: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    paddingHorizontal: 14,
    paddingTop: 12,
    overflow: "hidden",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  titleLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    color: theme.colors.textTertiary,
  },
  leagueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
  },
  leagueName: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textSecondary,
    flexShrink: 1,
  },
  seasonName: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    marginBottom: 12,
    textAlign: "center",
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    marginBottom: 4,
  },
  statItem: {
    width: "25%",
    alignItems: "center",
    paddingVertical: 8,
  },
  statValue: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: "600",
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  teamFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderTopWidth: 1.5,
    paddingVertical: 10,
    marginHorizontal: -14,
    paddingHorizontal: 14,
  },
  teamFooterName: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
});

// Career tab rows (season stats + honours)
const careerStyles = trackStyles({
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  headCell: {
    width: 38,
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.textTertiary,
    textAlign: "center",
  },
  rowWrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 0,
  },
  rowLabel: { flex: 1, minWidth: 0, paddingRight: 6 },
  clubName: { fontSize: 12.5, fontWeight: "800", color: theme.colors.textPrimary },
  seasonLabel: { fontSize: 10.5, color: theme.colors.textSecondary, marginTop: 1 },
  cell: {
    width: 38,
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.textSecondary,
    textAlign: "center",
  },
  compRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: theme.colors.surfaceSecondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  compName: { fontSize: 11.5, fontWeight: "700", color: theme.colors.textPrimary },
  compKind: { fontSize: 9.5, color: theme.colors.textTertiary, marginTop: 1 },
  compCell: { fontSize: 11 },
  awardCount: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  awardCountText: { fontSize: 12, fontWeight: "900", color: theme.colors.textPrimary },
  // One row of trophies that scrolls sideways
  cabinetScroll: { backgroundColor: theme.colors.surfaceSecondary },
  cabinet: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 14,
  },
  grid: { paddingVertical: 6 },
  gridRow: { flexDirection: "row", paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  gridRowLast: { borderBottomWidth: 0 },
  gridCell: { flex: 1, alignItems: "center" },
  gridValue: { fontSize: 20, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center" },
  gridLabel: { fontSize: 11, fontWeight: "600", color: theme.colors.textSecondary, marginTop: 3 },

  trophy: { width: 92, alignItems: "center", paddingTop: 10 },
  trophyDisc: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  rankPip: {
    position: "absolute",
    right: -4,
    bottom: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  rankPipText: { fontSize: 10, fontWeight: "900", color: "#0B0F14" },
  trophyName: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    textAlign: "center",
    marginTop: 7,
  },
  trophyRank: { fontSize: 10, fontWeight: "800", marginTop: 2 },
});

export default PlayerScreen;
