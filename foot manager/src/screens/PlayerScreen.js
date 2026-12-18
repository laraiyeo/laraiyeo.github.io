import React, {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
} from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  TouchableOpacity,
  Dimensions,
  Modal,
  Pressable,
} from "react-native";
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
  estimatedTotals,
  matchOpponent,
  clubDisplay,
  honoursBySeason,
  lineRating,
  faceAttributes,
  COMP_KIND_LABEL,
} from "../utils/careerStats";
import { moraleLabel } from "../utils/dynamics";
import { teamById } from "../utils/teamLookup";
import { ratingRange, valuationRange, scoutedValue, moneyBandLabel } from "../utils/scouting";
import { overallToday } from "../utils/effectiveOverall";

// Attribute row code → the player field the scouting band is seeded from

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const TABS = ["Main", "Game Log", "Career"];
const MATCH_PAGE_SIZE = 5;

// Career tab: award medal colours, rank suffixes and competition styling
const MEDAL = { 1: "#FFD23F", 2: "#C9D2E3", 3: "#D08A4A" };
const ORD_SUFFIX = { 1: "st", 2: "nd", 3: "rd" };
const COMP_ICON = { L: "list", P: "git-merge", C: "trophy", E: "star", X: "albums" };
const COMP_COLOR = { L: "#4DA3FF", P: "#A78BFA", C: "#F5B942", E: "#00C7BE", X: "#8A94A6" };

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

function RatingChart({ player, currentSeason, matches }) {
  const [chartW, setChartW] = useState(SCREEN_WIDTH - 72);

  const seasonStats = player.statistics?.[currentSeason];
  const hasStats =
    seasonStats && seasonStats.matches && seasonStats.matches.length > 0;
  const matchIds = useMemo(
    () =>
      hasStats ? [...new Set(seasonStats.matches.map((m) => m.matchId))] : [],
    [hasStats, seasonStats?.matches],
  );
  const n = matchIds.length;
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
        week: match?.week || idx + 1,
      };
    });
  }, [matchIds, seasonStats?.matches, matches]);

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
  const avgRating = ratingPoints.reduce((s, p) => s + p.rating, 0) / n;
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
            AVG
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
}) {
  // Opponent resolved by the caller from the whole world (other divisions,
  // European / cup guests), with the name kept on the log entry as fallback
  const isHome = opp ? opp.isHome : String(match.homeTeam) === String(playerTeam?.id);
  const opponent = opp ? { name: opp.name, displayName: opp.name, teamColor: opp.color, teamLogoUrl: opp.logo } : null;
  const gf = isHome ? match.homeScore : match.awayScore;
  const ga = isHome ? match.awayScore : match.homeScore;
  const result = gf > ga ? "W" : gf < ga ? "L" : "D";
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
            W{match.week}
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
  const posRatings = player.positionRatings || {};

  const getPosRating = (pos) => {
    const key = pos.toUpperCase();
    if (posRatings[key] != null) return posRatings[key];
    const stripped = key.replace(/^[LR]/, "");
    if (posRatings[stripped] != null) return posRatings[stripped];
    return null;
  };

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
function FootIndicator({ player }) {
  const isLeft = player.preferredFoot === "Left";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 20 }}>
      {/* Left foot */}
      <View style={{ alignItems: "center", gap: 6 }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            justifyContent: "center",
            alignItems: "center",
            borderWidth: 2,
            opacity: isLeft ? 1 : 0.3,
            backgroundColor: isLeft
              ? theme.colors.accent + "cc"
              : theme.colors.surface,
            borderColor: isLeft ? theme.colors.accent : theme.colors.cardBorder,
          }}
        >
          <Foundation
            name="foot"
            size={35}
            color={isLeft ? "#fff" : theme.colors.textTertiary}
            style={{ transform: [{ translateX: -3 }] }}
          />
        </View>
        <Text
          style={{
            fontSize: 10,
            fontWeight: "700",
            color: isLeft ? theme.colors.accent : theme.colors.textTertiary,
          }}
        >
          Left
        </Text>
      </View>
      {/* Right foot — mirrored */}
      <View style={{ alignItems: "center", gap: 6 }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            justifyContent: "center",
            alignItems: "center",
            borderWidth: 2,
            opacity: !isLeft ? 1 : 0.3,
            backgroundColor: !isLeft
              ? theme.colors.accent + "cc"
              : theme.colors.surface,
            borderColor: !isLeft
              ? theme.colors.accent
              : theme.colors.cardBorder,
          }}
        >
          <Foundation
            name="foot"
            size={35}
            color={!isLeft ? "#fff" : theme.colors.textTertiary}
            style={{ transform: [{ scaleX: -1 }, { translateX: -3 }] }}
          />
        </View>
        <Text
          style={{
            fontSize: 10,
            fontWeight: "700",
            color: !isLeft ? theme.colors.accent : theme.colors.textTertiary,
          }}
        >
          Right
        </Text>
      </View>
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

// ─── Current Season Card (Top5 style: league + stats grid + team footer) ────
function CurrentSeasonCard({ player, team, seasonStats, currentSeason }) {
  // (hook before the early return: hooks must run on every render)
  const { state } = useGame();
  if (!seasonStats) return null;

  const leagueName = state.leagueData?.leagueName || "League";
  const leagueLogoUrl =
    state.leagueData?.leagueLogoUrl ||
    (state.leagueData?.leagueApiId
      ? `https://api.sportsapipro.com/v1/football/images/competitions/${state.leagueData.leagueApiId}?imageVersion=1`
      : null);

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
        <Text style={csStyles.titleLabel}>CURRENT SEASON</Text>
        <View style={csStyles.leagueRow}>
          <TeamBadge
            teamName={leagueName}
            teamColor={state.leagueData?.leagueColor || theme.colors.accent}
            logoUrl={leagueLogoUrl}
            size={18}
          />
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
      <View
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
      </View>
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
  const freshPlayer = useMemo(() => {
    // First try the passed team
    const passedTeam = state.teams.find((t) => t.id === routeTeam?.id);
    if (passedTeam) {
      const fresh = passedTeam.players?.find((p) => p.id === routePlayer.id);
      if (fresh) return fresh;
    }
    // Search all teams
    for (const t of state.teams) {
      const found = t.players?.find((p) => p.id === routePlayer.id);
      if (found) return found;
    }
    // Last resort: match by name
    for (const t of state.teams) {
      const found = t.players?.find(
        (p) => p.name?.toLowerCase() === routePlayer.name?.toLowerCase(),
      );
      if (found) return found;
    }
    return routePlayer;
  }, [routePlayer, routeTeam?.id, state.teams]);
  // The live player object: stats and badges refresh after every match
  const player = freshPlayer;
  // Derive team from the player's actual current teamId
  // Use player?.teamId (stable string) as dependency, not the full player object
  const team = useMemo(
    () => state.teams.find((t) => t.id === player?.teamId) || routeTeam || null,
    [state.teams, player?.teamId, routeTeam?.id],
  );
  // OVR as the scouts see it: exact for your own players, a band for everyone
  // else (tighter for players a scouting trip reported on: utils/scouting.js)
  const ovrShown = ratingRange(player, state);
  // Value and attributes through the same scouting bands (exact for our players)
  const valueShown = valuationRange(player, state);

  const careerStats = useMemo(() => getPlayerCareerStats(player), [player]);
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
  const seasonStats = player.statistics?.[state.currentSeason];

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

  // Transfer history for this player
  const playerTransfers = useMemo(() => {
    return (state.transferHistory || [])
      .filter((t) => t.playerName === player.name || t.playerId === player.id)
      .reverse(); // Most recent first
  }, [state.transferHistory, player]);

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

      const isHome = m.homeTeam === team.id;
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
    [seasonStats, team?.id],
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
      style={[styles.header, { paddingTop: insets.top + 8 }]}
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
              {overallToday(player).drop > 0 ? ` (${overallToday(player).eff} today)` : ""}
            </Text>
          </View>
          <Text
            style={{
              fontSize: 13,
              color: theme.colors.textTertiary,
              marginTop: 4,
            }}
          >
            {team?.name || ""}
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
            v: `$${(player.wage / 1000).toFixed(0)}K/w`,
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
        ].map((s, i) => (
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
      />

      {/* Ratings Tracker */}
      {seasonStats && (
        <View style={{ marginHorizontal: 12, marginTop: 14 }}>
          <RatingChart
            player={player}
            currentSeason={state.currentSeason}
            matches={state.matches}
          />
        </View>
      )}

      {/* Player Attributes — hexagon left, list right */}
      <SectionBubble title={isKeeper ? "Goalkeeper Attributes" : "Player Attributes"}>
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
      </SectionBubble>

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
                    (player.positionRatings?.[
                      player.originalPositions
                        ?.split(",")[0]
                        ?.trim()
                        .toUpperCase()
                    ] || player.overall) / 10,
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
              {player.positionRatings?.[
                player.originalPositions?.split(",")[0]?.trim().toUpperCase()
              ] != null && (
                <Text
                  style={{
                    fontSize: 18,
                    fontWeight: "800",
                    color: theme.getRatingColor(
                      player.positionRatings[
                        player.originalPositions
                          .split(",")[0]
                          .trim()
                          .toUpperCase()
                      ] / 10,
                    ),
                  }}
                >
                  {
                    player.positionRatings[
                      player.originalPositions
                        .split(",")[0]
                        .trim()
                        .toUpperCase()
                    ]
                  }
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
                      const rating = player.positionRatings?.[trimmed];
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
                  width: (SCREEN_WIDTH - 80) / 3,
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
                        color: levelInfo.color,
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
                        color: nextTierInfo?.color || theme.colors.textTertiary,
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
    const totalPages = Math.ceil(teamMatches.length / MATCH_PAGE_SIZE);
    const pageEntries = teamMatches.slice(
      matchPage * MATCH_PAGE_SIZE,
      (matchPage + 1) * MATCH_PAGE_SIZE,
    );

    if (teamMatches.length === 0) {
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
              No matches played yet this season.
            </Text>
          </View>
        </View>
      );
    }

    return (
      <View style={[styles.tabContent, { paddingBottom: 40 }]}>
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>
            Game Log ({teamMatches.length})
          </Text>
        </View>
        {pageEntries.map((m, i) => {
          const stats = getMatchStats(m);
          const isGK = player.position === "GK";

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
                match={m}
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
    const allSeasons = Object.keys(player.statistics || {}).sort(
      (a, b) => b - a,
    );
    const isGK = player.position === "GK";
    // Seasons at clubs of other leagues before he joined (estimated lines)
    const est = estimatedTotals(player);

    const totalGoals = est.g + allSeasons.reduce(
      (s, k) => s + (player.statistics[k]?.goals || 0),
      0,
    );
    const totalAssists = est.a + allSeasons.reduce(
      (s, k) => s + (player.statistics[k]?.assists || 0),
      0,
    );
    const totalGoalsAgainst = est.gc + allSeasons.reduce(
      (s, k) => s + (player.statistics[k]?.goalsAgainst || 0),
      0,
    );
    const totalCleanSheets = est.cs + allSeasons.reduce(
      (s, k) => s + (player.statistics[k]?.cleanSheets || 0),
      0,
    );
    const totalMotm = allSeasons.reduce(
      (s, k) => s + (player.statistics[k]?.motm || 0),
      0,
    );

    // Average rating across all games
    const allRatings = [];
    allSeasons.forEach((k) => {
      const s = player.statistics[k];
      const matchIds = [...new Set((s?.matches || []).map((m) => m.matchId))];
      matchIds.forEach((mId) => {
        const events = s.matches.filter((m) => m.matchId === mId);
        const storedRating = events.find((e) => e.statType === "match_rating");
        if (storedRating && storedRating.rating != null) {
          allRatings.push(storedRating.rating);
        } else {
          let r = 6.5;
          r += events.filter((e) => e.statType === "goal").length * 0.8;
          r += events.filter((e) => e.statType === "assist").length * 0.5;
          r += events.filter((e) => e.statType === "save").length * 0.3;
          r +=
            events.filter((e) => e.statType === "successful_tackle").length *
            0.1;
          r += events.filter((e) => e.statType === "interception").length * 0.1;
          allRatings.push(Math.min(10, Math.max(1, r)));
        }
      });
    });
    // Season aggregates survive the end-of-season log cleanup, so prefer them
    const aggSum = est.rs / 10 + allSeasons.reduce((s, k) => s + (player.statistics[k]?.matchRating || 0), 0);
    const aggCount = est.rc + allSeasons.reduce((s, k) => s + (player.statistics[k]?.matchRatingCount || 0), 0);
    const avgRating =
      aggCount > 0
        ? aggSum / aggCount
        : allRatings.length > 0
          ? allRatings.reduce((s, r) => s + r, 0) / allRatings.length
          : null;
    const honourGroups = honoursBySeason(player);
    const seasonRows = careerSeasonRows(player);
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

    const careerCells = isGK
      ? [
          { label: "RTG", value: rtgStr, color: rtgColor },
          { label: "GC", value: String(totalGoalsAgainst) },
          { label: "CS", value: String(totalCleanSheets) },
          { label: "MOTM", value: String(totalMotm) },
          {
            label: "APP",
            value: String(careerStats.appearances + est.ap),
          },
          {
            label: "MP",
            value: String(careerStats.minutesPlayed + est.mp),
          },
        ]
      : [
          { label: "RTG", value: rtgStr, color: rtgColor },
          { label: "GLS", value: String(totalGoals) },
          { label: "AST", value: String(totalAssists) },
          { label: "MOTM", value: String(totalMotm) },
          {
            label: "APP",
            value: String(careerStats.appearances + est.ap),
          },
          {
            label: "MP",
            value: String(careerStats.minutesPlayed + est.mp),
          },
        ];

    const seasonHeaders = isGK
      ? ["RTG", "GC", "CS", "APP"]
      : ["RTG", "GLS", "AST", "APP"];

    return (
      <View style={styles.tabContent}>
        {/* Career Totals */}
        <SectionBubble title="Career Stats">
          <View
            style={{
              flexDirection: "row",
              paddingVertical: 16,
              paddingHorizontal: 8,
            }}
          >
            {careerCells.map(({ label, value, color }) => (
              <View key={label} style={{ flex: 1, alignItems: "center" }}>
                <Text
                  style={{
                    fontSize: 20,
                    fontWeight: "800",
                    color: color || theme.colors.textPrimary,
                    textAlign: "center",
                  }}
                >
                  {value}
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: theme.colors.textSecondary,
                    marginTop: 3,
                  }}
                >
                  {label}
                </Text>
              </View>
            ))}
          </View>
        </SectionBubble>

        {/* Honours: one row per season (club badge, club + season, award count); tap for the trophy cabinet */}
        <SectionBubble title="Honours">
          {honourGroups.length === 0 ? (
            <Text style={{ padding: 14, fontSize: 12, color: theme.colors.textTertiary }}>
              No individual awards yet. End-of-season awards honour the top three in each category.
            </Text>
          ) : (
            <View testID="player-honours">
              {honourGroups.map((g, gi) => {
                const club = clubDisplay(state, g.teamId, player);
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
                        <Text style={careerStyles.seasonLabel}>Season {g.season}</Text>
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
                      <View style={careerStyles.cabinet}>
                        {g.awards.map((h, i) => {
                          const def = AWARD_DEFS[h.award] || { name: h.award, icon: "ribbon", color: theme.colors.gold };
                          const medal = MEDAL[h.rank] || theme.colors.textTertiary;
                          return (
                            <View key={`${h.award}_${i}`} style={careerStyles.trophy}>
                              <View style={[careerStyles.trophyDisc, { borderColor: medal, backgroundColor: theme.alpha(def.color, 0.14) }]}>
                                <Ionicons name={def.icon} size={22} color={def.color} />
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
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </SectionBubble>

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
                            <View style={[careerStyles.compIcon, { backgroundColor: theme.alpha(COMP_COLOR[c.k] || theme.colors.accent, 0.16) }]}>
                              <Ionicons name={COMP_ICON[c.k] || "football"} size={11} color={COMP_COLOR[c.k] || theme.colors.accent} />
                            </View>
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
              const toTeam = findTeam(t.toTeam, t.toTeamId);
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
                  <View style={{ alignItems: "center", gap: 2 }}>
                    <Ionicons
                      name="arrow-forward"
                      size={16}
                      color={theme.colors.accent}
                    />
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
      </View>
    );
  };

  return (
    <View style={styles.container}>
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

        {activeTab === "Main" && renderMainTab()}
        {activeTab === "Game Log" && renderGameLogTab()}
        {activeTab === "Career" && renderCareerTab()}
        <View style={{ height: 40 }} />
      </Animated.ScrollView>

      {/* Badge Detail Modal — next level only, no carryover, fixed labels */}
      <Modal
        visible={!!selectedBadge}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedBadge(null)}
      >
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
                              color: levelInfo.color,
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
                            { color: tierLevel.color },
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
      </Modal>
    </View>
  );
};

// ─── Styles ─────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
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
const rtStyles = StyleSheet.create({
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
const mcStyles = StyleSheet.create({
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
const badgeStyles = StyleSheet.create({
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
const sbStyles = StyleSheet.create({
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
const csStyles = StyleSheet.create({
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
const careerStyles = StyleSheet.create({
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
  compIcon: { width: 20, height: 20, borderRadius: 6, alignItems: "center", justifyContent: "center" },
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
  cabinet: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 14,
    backgroundColor: theme.colors.surfaceSecondary,
  },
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
