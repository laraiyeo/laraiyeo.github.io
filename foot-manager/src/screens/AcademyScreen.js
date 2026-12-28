import React, { useState, useEffect, useMemo } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import SplitPanes from "../components/SplitPanes";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  Pressable,
  FlatList,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import Svg, {
  Path,
  Circle,
  Line,
  Defs,
  LinearGradient,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { LinearGradient as HeroGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme, themed } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { LineChart } from "../components/Charts";
import { Section, StatTile, Meter, Sparkline, Stars, PillTabs, ChipRow, MiniBars, insightStyles as IS } from "../components/InsightBits";
import { SortControl, useSort } from "../components/SortControl";
import { budgetForecast } from "../utils/clubForecasts";
import { BUDGETS, budgetIndex } from "../utils/budgets";
import {
  academyCapacity,
  intakeContext,
  intakeOutlook,
  intakeMode,
  INTAKE_MODES,
  ACADEMY_LEAVE_AGE,
} from "../utils/academy";
import {
  potentialStars,
  prospectTier,
  devProgress,
  academyPotentialRange,
  proPotentialRange,
  academyWidths,
  youthEyeStars,
  progressSeries,
  careerSeries,
  positionMix,
  ageMix,
  facilityInfo,
  nextIntake,
  academyGraduates,
  graduateGoneText,
  seniorFromAcademy,
  PROMOTE_AGE,
  SENIOR_SQUAD_MAX,
  headOfYouth,
  sortProspects,
  PROSPECT_SORTS,
} from "../utils/academyInsights";
import { formerPlayer } from "../utils/formerPlayer";
import ModalSides from "../components/ModalSides";

const RT_CHART_H = 160;
const RT_PAD = { top: 28, bottom: 28, left: 28, right: 10 };
const RT_OVR_MIN = 20;
const RT_OVR_MAX = 90;
const C = theme.colors;
const TABS = [
  { key: "prospects", label: "Prospects", icon: "people" },
  { key: "academy", label: "Academy", icon: "school" },
  { key: "graduates", label: "Graduates", icon: "ribbon" },
];
const FILTER_CHIPS = [
  { key: "ALL", label: "All" },
  { key: "READY", label: `${PROMOTE_AGE}+` },
  { key: "GK", label: "GK" },
  { key: "DEF", label: "DEF" },
  { key: "MID", label: "MID" },
  { key: "FWD", label: "FWD" },
  { key: "LOCKED", label: "Locked" },
];
const SORT_CHIPS = Object.entries(PROSPECT_SORTS).map(([key, v]) => ({ key, label: v.label, dir: v.dir }));
const TIER_COLOR = themed({ wonderkid: "#8FE9FF", top: C.success, good: C.sky, squad: C.amber, long: C.textTertiary });

/** "Sam Hill turns 19 before the next intake and will leave the academy." (one or many; first four named) */
export function leavingSentence(names, age) {
  const n = names.length;
  const who = n > 4 ? `${names.slice(0, 4).join(", ")} and ${n - 4} more` : n > 1 ? `${names.slice(0, -1).join(", ")} and ${names[n - 1]}` : names.join("");
  return `${who} ${n === 1 ? "turns" : "turn"} ${age} before the next intake and will leave the academy.`;
}

function RatingTracker({ player }) {
  const [chartW, setChartW] = useState(300);
  // null = follow the latest week (the default); a number = the week the
  // manager scrubbed to.
  const [selectedIdx, setSelectedIdx] = useState(null);
  const progress = useMemo(() => {
    if (!player || !player.seasonProgress || player.seasonProgress.length < 1)
      return [];
    return player.seasonProgress
      .map((pt) => ({ week: pt.week, overall: pt.overall }))
      .sort((a, b) => a.week - b.week);
  }, [player]);

  if (progress.length < 1) return null;

  const n = progress.length;
  const innerW = Math.max(chartW - RT_PAD.left - RT_PAD.right, 1);
  const innerH = RT_CHART_H - RT_PAD.top - RT_PAD.bottom;
  const validIdx =
    selectedIdx == null ? n - 1 : Math.max(0, Math.min(selectedIdx, n - 1));

  const xFor = (i) =>
    RT_PAD.left + (n > 1 ? (i / (n - 1)) * innerW : innerW / 2);
  const yFor = (v) =>
    RT_PAD.top + ((RT_OVR_MAX - v) / (RT_OVR_MAX - RT_OVR_MIN)) * innerH;

  const selected = progress[validIdx];
  const selColor = theme.getRatingColor(selected.overall / 10);
  const lastOvr = progress[n - 1].overall;
  const firstOvr = progress[0].overall;
  const diff = lastOvr - firstOvr;

  return (
    <View style={rtAcadStyles.container}>
      <View style={rtAcadStyles.titleRow}>
        <Text style={[rtAcadStyles.title, { color: theme.colors.textPrimary }]}>
          OVERALL PROGRESSION
        </Text>
        <View style={{ flexDirection: "row", alignItems: "baseline" }}>
          <View
            style={[
              rtAcadStyles.diffBadge,
              {
                backgroundColor:
                  diff > 0
                    ? theme.colors.success + "33"
                    : diff < 0
                      ? "#FF3B3022"
                      : theme.colors.cardBorder, // (already an rgba: a hex alpha suffix made it invalid)
              },
            ]}
          >
            <Text
              style={{
                color:
                  diff > 0
                    ? theme.colors.success
                    : diff < 0
                      ? "#FF3B30"
                      : theme.colors.textTertiary,
                fontSize: 12,
                fontWeight: "800",
              }}
            >
              {diff > 0 ? `+${diff}` : diff}
            </Text>
          </View>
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
                progress.slice(0, -1).map((pt, i) => {
                  const next = progress[i + 1];
                  return (
                    <React.Fragment key={i}>
                      <LinearGradient
                        id={`acSeg${i}`}
                        x1="0%"
                        y1="0%"
                        x2="100%"
                        y2="0%"
                      >
                        <Stop
                          offset="0%"
                          stopColor={theme.getRatingColor(pt.overall / 10)}
                          stopOpacity="0.25"
                        />
                        <Stop
                          offset="100%"
                          stopColor={theme.getRatingColor(next.overall / 10)}
                          stopOpacity="0.25"
                        />
                      </LinearGradient>
                      <LinearGradient
                        id={`acLine${i}`}
                        x1="0%"
                        y1="0%"
                        x2="100%"
                        y2="0%"
                      >
                        <Stop
                          offset="0%"
                          stopColor={theme.getRatingColor(pt.overall / 10)}
                          stopOpacity="1"
                        />
                        <Stop
                          offset="100%"
                          stopColor={theme.getRatingColor(next.overall / 10)}
                          stopOpacity="1"
                        />
                      </LinearGradient>
                    </React.Fragment>
                  );
                })}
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

            {/* Y-axis grid */}
            {[30, 40, 50, 60, 70, 80].map((r) => (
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

            {/* Area fill */}
            {n > 1 &&
              progress.slice(0, -1).map((pt, i) => {
                const next = progress[i + 1];
                const x0 = xFor(i);
                const y0 = yFor(pt.overall);
                const x1 = xFor(i + 1);
                const y1 = yFor(next.overall);
                const base = RT_CHART_H - RT_PAD.bottom;
                const d = `M${x0.toFixed(1)},${y0.toFixed(1)} L${x1.toFixed(1)},${y1.toFixed(1)} L${x1.toFixed(1)},${base.toFixed(1)} L${x0.toFixed(1)},${base.toFixed(1)}Z`;
                return <Path key={i} d={d} fill={`url(#acSeg${i})`} />;
              })}

            {/* Lines */}
            {n > 1 &&
              progress.slice(0, -1).map((pt, i) => {
                const next = progress[i + 1];
                const d = `M${xFor(i).toFixed(1)},${yFor(pt.overall).toFixed(1)} L${xFor(i + 1).toFixed(1)},${yFor(next.overall).toFixed(1)}`;
                return (
                  <Path
                    key={i}
                    d={d}
                    fill="none"
                    stroke={`url(#acLine${i})`}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                );
              })}

            {/* Vertical indicator for selection */}
            {selected && (
              <Line
                x1={xFor(validIdx)}
                y1={RT_PAD.top - 4}
                x2={xFor(validIdx)}
                y2={RT_CHART_H - RT_PAD.bottom}
                stroke={selColor}
                strokeWidth={1.5}
                strokeOpacity={0.6}
              />
            )}

            {/* Data points */}
            {progress.map((pt, i) => {
              const ptColor = theme.getRatingColor(pt.overall / 10);
              const isSel = i === validIdx;
              return (
                <Circle
                  key={i}
                  cx={xFor(i)}
                  cy={yFor(pt.overall)}
                  r={isSel ? 9 : 5}
                  fill={isSel ? ptColor : theme.colors.surface}
                  stroke={ptColor}
                  strokeWidth={isSel ? 0 : 1.5}
                  onPress={() => setSelectedIdx(i)}
                />
              );
            })}

            {/* Badge above selected */}
            {selected && (
              <>
                <Circle
                  cx={xFor(validIdx)}
                  cy={Math.max(yFor(selected.overall) - 15, 14)}
                  r={11}
                  fill={selColor}
                />
                <SvgText
                  x={xFor(validIdx)}
                  y={Math.max(yFor(selected.overall) - 15, 14) + 4}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight="700"
                  fill="#fff"
                >
                  {selected.overall}
                </SvgText>
              </>
            )}

            {/* X-axis labels */}
            {progress.map((pt, i) => {
              const isFirst = i === 0;
              const isLast = i === n - 1;
              const xStep = n <= 10 ? 1 : n <= 16 ? 2 : 3;
              const isStep = i % xStep === 0;
              const show = isFirst || isLast || isStep;
              if (!show) return null;
              return (
                <SvgText
                  key={`rxl${i}`}
                  x={xFor(i)}
                  y={RT_CHART_H - RT_PAD.bottom + 14}
                  textAnchor={isFirst ? "start" : isLast ? "end" : "middle"}
                  fontSize={9}
                  fill={i === validIdx ? selColor : theme.colors.textTertiary}
                  fontWeight={i === validIdx ? "700" : "400"}
                >
                  W{pt.week}
                </SvgText>
              );
            })}
          </Svg>
        )}
      </View>
      {/* Navigation row */}
      <View style={rtAcadStyles.navRow}>
        <TouchableOpacity
          onPress={() => setSelectedIdx(Math.max(0, validIdx - 1))}
          disabled={validIdx === 0}
          style={rtAcadStyles.navArrowBtn}
          activeOpacity={0.6}
        >
          <Text
            style={{
              fontSize: 36,
              lineHeight: 42,
              color:
                validIdx === 0
                  ? theme.colors.cardBorder
                  : theme.colors.textPrimary,
            }}
          >
            ‹
          </Text>
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text
            style={{
              color: theme.colors.textPrimary,
              fontSize: 20,
              fontWeight: "800",
            }}
          >
            Week {selected?.week || "—"} — {selected?.overall} OVR
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setSelectedIdx(Math.min(n - 1, validIdx + 1))}
          disabled={validIdx === n - 1}
          style={rtAcadStyles.navArrowBtn}
          activeOpacity={0.6}
        >
          <Text
            style={{
              fontSize: 36,
              lineHeight: 42,
              color:
                validIdx === n - 1
                  ? theme.colors.cardBorder
                  : theme.colors.textPrimary,
            }}
          >
            ›
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** One academy prospect in the list: potential stars, growth line, progress to potential. */
const ProspectCard = React.memo(function ProspectCard({ p, season, hoy, onPress, onToggleLock }) {
  const posColor = theme.getPositionColor(p.position);
  // Potential as the Head of Youth reads it (a band; utils/academyInsights.js)
  const potR = academyPotentialRange(p, hoy);
  const dev = devProgress(p, season, potR.mid);
  const tier = prospectTier(p, hoy);
  const series = progressSeries(p, 14).map((x) => x.value);
  const leaving = (p.age || 0) + 1 >= ACADEMY_LEAVE_AGE;
  const ready = (p.age || 0) >= PROMOTE_AGE;
  const ovrColor = theme.getOverallColor(p.overall);
  return (
    <TouchableOpacity style={[styles.playerCard, { borderLeftColor: posColor }]} onPress={() => onPress(p)} activeOpacity={0.7} testID={`prospect-${p.id}`}>
      <View style={styles.cardHeader}>
        <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={40} color={posColor + "22"} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={[styles.cardName, { flexShrink: 1 }]} numberOfLines={1}>{p.name}</Text>
            {p.locked && <Ionicons name="lock-closed" size={11} color="#FFD700" />}
            {p.autoGraduate && <Ionicons name="school" size={12} color={C.accent} testID={`prospect-autograd-${p.id}`} />}
          </View>
          <Text style={styles.cardMeta}>
            {p.position} • Age {p.age}
            {dev.seasons != null ? ` • ${dev.seasons ? `${dev.seasons} season${dev.seasons === 1 ? "" : "s"} in` : "new"}` : ""}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 }}>
            <Stars value={potentialStars(p, hoy)} size={10} />
            <Text style={[styles.tierText, { color: TIER_COLOR[tier.key] }]}>{tier.label}</Text>
          </View>
        </View>
        <Sparkline values={series} width={54} height={26} color={dev.gain > 0 ? C.success : C.textTertiary} />
        <View style={{ alignItems: "center", minWidth: 38 }}>
          <View style={[styles.ovrCircle, { borderColor: ovrColor }]}>
            <Text style={[styles.ovrText, { color: ovrColor }]}>{p.overall}</Text>
          </View>
          {dev.gain > 0 && <Text style={styles.gainText}>+{dev.gain}</Text>}
        </View>
        {onToggleLock ? (
          <TouchableOpacity
            onPress={() => onToggleLock(p)}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            style={[styles.cardLockBtn, p.locked && styles.cardLockBtnOn]}
            accessibilityRole="button"
            accessibilityLabel={p.locked ? `Unlock ${p.name}` : `Lock ${p.name}`}
            testID={`prospect-lock-${p.id}`}
          >
            <Ionicons name={p.locked ? "lock-closed" : "lock-open-outline"} size={16} color={p.locked ? "#FFD700" : C.textTertiary} />
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.progressRow}>
        <Text style={styles.progressLabel}>{dev.start}</Text>
        <Meter value={dev.filled} ghost={1} color={ovrColor} height={5} />
        <Text style={styles.progressLabel}>{potR.label} pot</Text>
      </View>
      {(ready || leaving) && (
        <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
          {ready && (
            <View style={[IS.pill, { backgroundColor: C.accentSoft }]}>
              <Text style={[IS.pillText, { color: C.accent }]}>Ready to promote</Text>
            </View>
          )}
          {leaving && (
            <View style={[IS.pill, { backgroundColor: C.roseSoft }]}>
              <Text style={[IS.pillText, { color: C.rose }]}>Leaves at the next intake</Text>
            </View>
          )}
        </View>
      )}
    </TouchableOpacity>
  );
});

export default function AcademyScreen({ navigation, route }) {
  // headerTop: status bar / notch + 12 (6 on a phone on its side); compact: a
  // phone on its side (header and tabs in one row); split: the prospect list
  // with the open prospect docked beside it
  const { headerTop, compact, split } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const academyPlayers = playerTeam?.academyPlayers || [];
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [tab, setTab] = useState(TABS.some((t) => t.key === route?.params?.tab) ? route.params.tab : "prospects");
  const [filter, setFilter] = useState("ALL");
  const { key: sortKey, dir: sortDir, onSort } = useSort("potential", PROSPECT_SORTS.potential.dir, SORT_CHIPS);
  // Capacity and next summer's intake (utils/academy.js, utils/academyInsights.js)
  const facility = useMemo(() => facilityInfo(state, academyPlayers.length), [state.facilities, academyPlayers.length]);
  const capacity = facility.capacity;
  const outlook = useMemo(
    () => intakeOutlook(intakeContext(state, playerTeam)),
    [state.facilities, state.budgets, state.staff?.youthCoach?.rating, playerTeam?.reputation],
  );
  const intake = useMemo(() => nextIntake(state), [state.matches, state.currentWeek, state.currentSeason]);
  const hoy = useMemo(() => headOfYouth(state), [state.staff?.youthCoach]);
  const mix = useMemo(() => positionMix(academyPlayers), [academyPlayers]);
  const agesMix = useMemo(() => ageMix(academyPlayers), [academyPlayers]);
  // Head of Youth stars (0 = none): how wide the potential bands are
  const hoyStars = youthEyeStars(state);
  const listed = useMemo(() => sortProspects(academyPlayers, { sort: sortKey, filter, dir: sortDir, hoy: hoyStars }), [academyPlayers, sortKey, filter, sortDir, hoyStars]);
  // (those who left the league as they are now: older, where they play, or retired — formerPlayer.js)
  const graduates = useMemo(
    () =>
      tab === "graduates"
        ? academyGraduates(state).map((g) => {
            const f = g.gone ? formerPlayer(state, g.player.id) : null;
            return f ? { ...g, player: f.player, team: f.team, where: f.status.kind === "sold" || f.status.kind === "left" ? graduateGoneText(g.gone) : `${f.status.title}${f.status.stopped != null ? ` · S${f.status.stopped}` : ""}` } : g;
          })
        : null,
    [tab, state.teams, state.playerTeam, state.loansAbroad, state.academyGradRecords, state.freeAgents, state.knownPlayers, state.lastAgedYear],
  );
  const mode = intakeMode(state);
  const unlocked = academyPlayers.filter((p) => !p.locked);
  // Places open at the next intake: after the 18-year-olds leave (and, on auto-release, the unlocked)
  const nextFree = Math.max(0, capacity - academyPlayers.filter((p) => (p.age || 0) + 1 < ACADEMY_LEAVE_AGE && (mode !== "release" || p.locked)).length);
  const openProspect = React.useCallback((p) => setSelectedPlayer(p), []);

  const setMode = (m) => dispatch({ type: gameActions.SET_ACADEMY_SETTINGS, payload: { intakeMode: m } });

  const handleReleaseUnlocked = () => {
    if (!unlocked.length) return;
    Alert.alert(
      "Release unlocked players",
      `Let ${unlocked.length} academy player${unlocked.length === 1 ? "" : "s"} go now? Locked players stay.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Release",
          style: "destructive",
          onPress: () =>
            dispatch({
              type: "UPDATE_ACADEMY",
              payload: { teamId: state.playerTeam, academyPlayers: academyPlayers.filter((p) => p.locked) },
            }),
        },
      ],
    );
  };

  const handleRelease = (player) => {
    Alert.alert("Release Player", `Release ${player.name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Release",
        style: "destructive",
        onPress: () => {
          const updated = academyPlayers.filter((p) => p.id !== player.id);
          dispatch({
            type: "UPDATE_ACADEMY",
            payload: { teamId: state.playerTeam, academyPlayers: updated },
          });
          setSelectedPlayer(null);
        },
      },
    ]);
  };

  // Lock / unlock by id (gameState TOGGLE_ACADEMY_LOCK reads the live academy,
  // so a press is never lost to a stale copy of the list). Stable for the
  // memoised cards.
  const handleToggleLock = React.useCallback(
    (player) => {
      if (!player) return;
      const locked = !player.locked;
      dispatch({ type: gameActions.TOGGLE_ACADEMY_LOCK, payload: { playerId: player.id, locked } });
      setSelectedPlayer((cur) => (cur && cur.id === player.id ? { ...cur, locked } : cur));
    },
    [dispatch],
  );

  const handlePromote = (player) => {
    if (player.age < PROMOTE_AGE) {
      Alert.alert("Too Young", `Must be ${PROMOTE_AGE}+ to join senior squad.`);
      return;
    }
    if (playerTeam.players.length >= SENIOR_SQUAD_MAX) {
      Alert.alert("Squad Full", `Max ${SENIOR_SQUAD_MAX} players.`);
      return;
    }
    Alert.alert("Promote", `Promote ${player.name} (${player.overall} OVR)?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Promote",
        onPress: () => {
          // His senior record: position, country, professional ceiling, graduate tag (academyInsights.js)
          const seniorPlayer = seniorFromAcademy(state, playerTeam, player);
          dispatch({
            type: "UPDATE_TEAM_PLAYERS",
            payload: {
              teamId: state.playerTeam,
              players: [...playerTeam.players, seniorPlayer],
            },
          });
          const updated = academyPlayers.filter((p) => p.id !== player.id);
          dispatch({
            type: "UPDATE_ACADEMY",
            payload: { teamId: state.playerTeam, academyPlayers: updated },
          });
          dispatch({
            type: "ADD_MAIL",
            payload: {
              id: `mail_promote_${player.id}_${Date.now()}`,
              subject: `Academy Graduation: ${player.name}`,
              body: `${player.name} (${player.position}, ${player.overall} OVR) has been promoted from the youth academy to the senior squad!`,
              type: "academy",
              read: false,
              week: state.currentWeek,
              season: state.currentSeason,
              timestamp: Date.now(),
            },
          });
          setSelectedPlayer(null);
        },
      },
    ]);
  };

  const getStars = (n) => "★".repeat(n) + "☆".repeat(5 - n);

  // ── Prospects tab ──
  const leavingNames = agesMix.leaving.map((p) => p.name);
  const prospectsHeader = (
    <View style={{ gap: 10, marginBottom: 4 }}>
      <View style={IS.grid}>
        <StatTile value={`${academyPlayers.length}/${capacity}`} label="Players" />
        <StatTile value={agesMix.eligible.length} label={`Ready (${PROMOTE_AGE}+)`} color={agesMix.eligible.length ? C.accent : undefined} />
        <StatTile value={academyPlayers.length - unlocked.length} label="Locked" color={academyPlayers.length - unlocked.length ? C.gold : undefined} />
        <StatTile
          value={academyPlayers.filter((p) => potentialStars(p, hoyStars) >= 3.5).length}
          label="Top prospects"
          sub="3½★+"
          color={C.violet}
        />
      </View>
      {agesMix.leaving.length > 0 && (
        <View style={styles.warnCard} testID="academy-leaving">
          <Ionicons name="alert-circle" size={16} color={C.rose} />
          <Text style={[IS.body, { flex: 1 }]}>
            <Text style={IS.strong}>Promote or lose them: </Text>
            {leavingSentence(leavingNames, ACADEMY_LEAVE_AGE)}
          </Text>
        </View>
      )}
      <ChipRow items={FILTER_CHIPS} active={filter} onChange={setFilter} color={C.violet} label="SHOW" />
      <SortControl options={SORT_CHIPS} sortKey={sortKey} dir={sortDir} onSort={onSort} color={C.sky} label="SORT" testID="academy-sort" />
    </View>
  );

  // ── Academy tab ──
  const renderAcademy = () => (
    <>
      <HeroGradient colors={theme.gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero]} testID="academy-facility-card">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={styles.heroIcon}>
            <Ionicons name="school" size={22} color={C.violet} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroKicker}>YOUTH ACADEMY · LEVEL {facility.level}</Text>
            <Text style={styles.heroTitle}>
              {facility.count} of {facility.capacity} places filled
            </Text>
            <Text style={styles.heroSub}>
              {nextFree ? `${nextFree} place${nextFree === 1 ? "" : "s"} free at the next intake` : "Full: new kids will be turned away"}
              {facility.maxLevel ? " · top level" : ` · Lv ${facility.level + 1} holds ${academyCapacity(facility.level + 1)}`}
            </Text>
          </View>
        </View>
        <Meter value={facility.fill} color={facility.fill >= 1 ? C.rose : C.violet} height={7} style={{ flex: 0, marginTop: 12 }} />
        {!facility.maxLevel && (
          <TouchableOpacity style={styles.inlineBtn} onPress={() => navigation.navigate("Facilities")}>
            <Ionicons name="construct" size={13} color={C.violet} />
            <Text style={styles.inlineBtnText}>Upgrade the academy</Text>
          </TouchableOpacity>
        )}
      </HeroGradient>

      <Section icon="person" iconColor={C.violet} title="Head of Youth" right={`Budget: ${BUDGETS.youth.presets[budgetIndex(state, "youth")].label}`} testID="academy-youth-card">
        {hoy ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={styles.staffAvatar}>
                <Text style={styles.staffInitials}>{hoy.name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.youthTitle}>{hoy.name}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                  <Stars value={hoy.stars} size={11} />
                  <Text style={IS.dim}>
                    {hoy.age ? `${hoy.age}y · ` : ""}
                    {hoy.contract != null ? `${hoy.contract} season${hoy.contract === 1 ? "" : "s"} left` : ""}
                  </Text>
                </View>
              </View>
            </View>
            {(hoy.development != null || hoy.trials != null) && (
              <View style={{ gap: 6, marginTop: 10 }}>
                {[
                  ["Development", hoy.development, "How fast the kids improve"],
                  ["Trials", hoy.trials, "Picks the right ones at trial days"],
                ]
                  .filter(([, v]) => v != null)
                  .map(([label, v, note]) => (
                    <View key={label} style={styles.factorRow}>
                      <Text style={styles.factorLabel}>{label}</Text>
                      <Meter value={v / 5} color={C.violet} height={5} />
                      <Text style={[styles.factorNote, { width: 40 }]}>{v}★</Text>
                    </View>
                  ))}
              </View>
            )}
          </>
        ) : (
          <Text style={IS.body}>No Head of Youth. Intakes are smaller and the kids develop more slowly without one.</Text>
        )}
        <Text style={[styles.youthText, { marginTop: 8 }]}>{budgetForecast(state, "youth")}</Text>
        {academyPlayers.length > 0 &&
          (() => {
            const watch = sortProspects(academyPlayers, { sort: "potential", hoy: hoyStars })[0];
            return (
              <Text style={styles.youthText}>
                The one to watch: <Text style={{ color: C.textPrimary, fontWeight: "800" }}>{watch.name}</Text> ({watch.age}, {watch.position}) — could be{" "}
                {academyPotentialRange(watch, hoyStars).label} by the time he's ready.
              </Text>
            );
          })()}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <TouchableOpacity style={styles.youthBtn} onPress={() => navigation.navigate("Clubhouse", { tab: "Events" })} testID="academy-trial-day">
            <Ionicons name="calendar" size={13} color={C.violet} />
            <Text style={styles.youthBtnText}>Book a trial day</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.youthBtn}
            onPress={() => navigation.navigate("Office", { tab: state.staff?.youthCoach ? "Budgets" : "Hiring", role: "youthCoach" })}
          >
            <Ionicons name={state.staff?.youthCoach ? "wallet" : "person-add"} size={13} color={C.violet} />
            <Text style={styles.youthBtnText}>{state.staff?.youthCoach ? "Youth budget" : "Hire a Head of Youth"}</Text>
          </TouchableOpacity>
        </View>
      </Section>

      <Section icon="people" iconColor={C.amber} title="Next intake" right={`Season ${intake.nextSeason}`} testID="academy-intake-card">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={styles.countdown}>
            <Text style={styles.countdownNum}>{intake.weeksLeft}</Text>
            <Text style={styles.countdownLabel}>week{intake.weeksLeft === 1 ? "" : "s"}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.intakeTitle}>
              Expect <Text style={{ color: C.amber }}>{outlook.min === outlook.max ? outlook.min : `${outlook.min}–${outlook.max}`}</Text>
              <Text style={styles.intakeDim}> new kids (max {outlook.ceiling})</Text>
            </Text>
            <Text style={IS.dim}>
              Arrives in the summer, after week {intake.seasonLength}. You're in week {Math.min(intake.week, intake.seasonLength)}.
            </Text>
            <Meter value={intake.progress} color={C.amber} height={5} style={{ flex: 0, marginTop: 6 }} />
          </View>
        </View>
        <View style={{ gap: 7, marginTop: 12 }}>
          {outlook.factors.map((f) => (
            <View key={f.key} style={styles.factorRow}>
              <Text style={styles.factorLabel}>{f.label}</Text>
              <Meter value={Math.max(0.04, f.value)} color={C.amber} height={5} />
              <Text style={styles.factorNote}>{f.note}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.youthText, { marginTop: 8 }]}>
          How many arrive depends on your academy level (up to {outlook.ceiling} at this level, 30 at Lv 10), the club's pull, the youth budget and the
          Head of Youth, with some luck either way. The academy holds {capacity}; anyone over that is turned away. Players leave at {ACADEMY_LEAVE_AGE}, so
          promote them at 17–18.
        </Text>
      </Section>

      <Section icon="settings" iconColor={C.amber} title="When the new intake arrives">
        <View style={{ gap: 8 }}>
          {Object.entries(INTAKE_MODES).map(([id, m]) => {
            const on = mode === id;
            return (
              <TouchableOpacity key={id} testID={`intake-mode-${id}`} style={[styles.modeCard, on && styles.modeCardOn]} onPress={() => setMode(id)} activeOpacity={0.8}>
                <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={18} color={on ? C.amber : C.textTertiary} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Ionicons name={m.icon} size={14} color={on ? C.amber : C.textSecondary} />
                    <Text style={[styles.modeBtnText, on && { color: C.amber }]}>{m.label}</Text>
                  </View>
                  <Text style={[styles.youthText, { marginTop: 3 }]}>{m.desc}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[IS.body, { marginTop: 10 }]}>
          {mode === "release"
            ? `Next summer: ${unlocked.length} unlocked player${unlocked.length === 1 ? "" : "s"} will be released, ${academyPlayers.length - unlocked.length} locked will stay.`
            : `Next summer: everyone stays${agesMix.leaving.length ? ` except ${agesMix.leaving.length === 1 ? "the one who turns" : `the ${agesMix.leaving.length} who turn`} ${ACADEMY_LEAVE_AGE}` : ""}; new kids fill up to ${nextFree} free place${nextFree === 1 ? "" : "s"}.`}
        </Text>
        {unlocked.length > 0 && (
          <TouchableOpacity style={styles.releaseAllBtn} onPress={handleReleaseUnlocked} testID="academy-release-unlocked">
            <Ionicons name="exit-outline" size={13} color="#FF3B30" />
            <Text style={styles.releaseAllText}>Release all unlocked now ({unlocked.length})</Text>
          </TouchableOpacity>
        )}
      </Section>

      {academyPlayers.length > 0 && (
        <Section icon="grid" iconColor={C.sky} title="Shape of the academy">
          <Text style={IS.subHead}>By position</Text>
          <MiniBars
            bars={mix.map((m) => ({
              key: m.pos,
              label: m.pos,
              value: m.count,
              note: `ideal ~${Math.round(m.ideal)}`,
              color: m.short ? C.rose : theme.getPositionColor(m.pos),
            }))}
            height={54}
          />
          {mix.some((m) => m.short) && (
            <Text style={[IS.dim, { marginTop: 4 }]}>
              Light on {mix.filter((m) => m.short).map((m) => m.pos).join(", ")}. A trial day can bring in a specific kid.
            </Text>
          )}
          <Text style={IS.subHead}>By age</Text>
          <MiniBars
            bars={agesMix.ages.map((a) => ({
              key: String(a.age),
              label: a.age === 13 ? "≤13" : String(a.age),
              value: a.count,
              color: a.age + 1 >= ACADEMY_LEAVE_AGE ? C.rose : a.age >= PROMOTE_AGE ? C.accent : C.violet,
            }))}
            max={agesMix.max}
            height={54}
          />
          <Text style={[IS.dim, { marginTop: 4 }]}>Green: old enough to promote. Red: leaves at the next intake.</Text>
        </Section>
      )}
    </>
  );

  // ── Graduates tab ──
  const renderGraduates = () => {
    const list = graduates || [];
    const atClub = list.filter((g) => g.atClub);
    const apps = list.reduce((s, g) => s + g.apps, 0);
    return (
      <>
        <Section icon="ribbon" iconColor={C.gold} title="Academy graduates" right={`${list.length} promoted`}>
          <View style={IS.grid}>
            <StatTile value={list.length} label="Graduates" />
            <StatTile value={atClub.length} label="In your squad" color={atClub.length ? C.accent : undefined} />
            <StatTile value={list.length - atClub.length} label="Elsewhere" />
            <StatTile value={apps} label="Senior apps" />
          </View>
          {!list.length && (
            <Text style={[IS.body, { marginTop: 8 }]}>
              Nobody has come through yet. Promote a prospect once he's {PROMOTE_AGE} and he'll be tracked here, wherever his career takes him.
            </Text>
          )}
        </Section>
        {list.map((g) => {
          const p = g.player;
          const posColor = theme.getPositionColor(p.position);
          const grew = g.promotedOvr != null ? p.overall - g.promotedOvr : null;
          return (
            <TouchableOpacity
              key={p.id}
              style={[styles.playerCard, { borderLeftColor: posColor, marginTop: 0 }]}
              onPress={() => navigation.navigate("PlayerDetail", { player: p, team: g.team, ...(g.gone ? { former: true } : {}) })}
              testID={`graduate-${p.id}`}
              activeOpacity={0.7}
            >
              <View style={styles.cardHeader}>
                <PlayerFace name={p.name} faceUrl={p.playerFaceUrl} playerId={p.id} size={40} color={posColor + "22"} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {p.position} • Age {p.age}
                    {g.promotedSeason != null ? ` • promoted S${g.promotedSeason}` : ""}
                    {g.promotedOvr != null ? ` at ${g.promotedOvr}` : ""}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                    {g.team?.name ? <TeamBadge teamName={g.team.name} teamColor={g.team.teamColor} logoUrl={g.team.teamLogoUrl} size={16} /> : <Ionicons name="exit-outline" size={14} color={C.textTertiary} />}
                    <Text style={[styles.cardMeta, { marginTop: 0, flexShrink: 1, color: g.atClub ? C.accent : g.onLoan ? C.violet : C.textSecondary }]} numberOfLines={1}>
                      {g.atClub ? "In your squad" : g.gone ? g.where || graduateGoneText(g.gone) : g.onLoan || p.loanedOut ? `On loan at ${g.team?.name || "another club"}` : g.team?.name}
                    </Text>
                    <Text style={[styles.cardMeta, { marginTop: 0 }]}>
                      • {g.apps} app{g.apps === 1 ? "" : "s"}
                      {g.goals ? ` • ${g.goals} goal${g.goals === 1 ? "" : "s"}` : ""}
                    </Text>
                  </View>
                </View>
                <View style={{ alignItems: "center", minWidth: 38 }}>
                  <View style={[styles.ovrCircle, { borderColor: theme.getOverallColor(p.overall) }]}>
                    <Text style={[styles.ovrText, { color: theme.getOverallColor(p.overall) }]}>{p.overall ?? "–"}</Text>
                  </View>
                  {grew ? <Text style={[styles.gainText, grew < 0 && { color: C.rose }]}>{grew > 0 ? `+${grew}` : grew}</Text> : null}
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </>
    );
  };

  // The open prospect: in a modal, or docked beside the list in split screen
  const detailBody = selectedPlayer
    ? (() => {
                // Live copy, so a lock toggle or a week's growth shows straight away
                const p = academyPlayers.find((x) => x.id === selectedPlayer.id) || selectedPlayer;
                const posColor = theme.getPositionColor(p.position);
                const potR = academyPotentialRange(p, hoyStars);
                const proR = proPotentialRange(p, hoyStars);
                const dev = devProgress(p, state.currentSeason, potR.mid);
                const tier = prospectTier(p, hoyStars);
                // Start, S1, …, Current: his OVR season by season since he joined
                const career = careerSeries(p, 12);
                const canPromote =
                  p.age >= PROMOTE_AGE && playerTeam.players.length < SENIOR_SQUAD_MAX;
                return (
                  <>
                    {/* Detail Modal */}
                    {/* (shown in the modal below, or docked beside the list in split screen) */}
                    <TouchableOpacity
                      style={styles.modalClose}
                      onPress={() => setSelectedPlayer(null)}
                    >
                      <Ionicons
                        name="close"
                        size={22}
                        color={theme.colors.textSecondary}
                      />
                    </TouchableOpacity>
                    <ScrollView showsVerticalScrollIndicator={false}>
                      <View style={styles.detailHeader}>
                        <PlayerFace
                          name={p.name}
                          faceUrl={p.playerFaceUrl}
                          playerId={p.id}
                          size={64}
                          color={posColor + "22"}
                        />
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text style={styles.detailName}>{p.name}</Text>
                          <Text style={styles.detailMeta}>
                            {p.position} • Age {p.age}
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
                              style={[
                                styles.ovrCircle,
                                {
                                  borderColor: theme.getRatingColor(
                                    p.overall / 10,
                                  ),
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.ovrText,
                                  {
                                    color: theme.getRatingColor(p.overall / 10),
                                  },
                                ]}
                              >
                                {p.overall}
                              </Text>
                            </View>
                            {p.overall -
                              (p.academyStartStats?.overall ?? p.overall) >
                              0 && (
                              <Text
                                style={{
                                  fontSize: 14,
                                  fontWeight: "800",
                                  color: "#34C759",
                                }}
                              >
                                +
                                {p.overall -
                                  (p.academyStartStats?.overall ?? p.overall)}
                              </Text>
                            )}
                          </View>
                        </View>
                      </View>

                      <Text style={styles.sectionTitle}>Attributes</Text>
                      <View style={styles.attrGrid}>
                        {[
                          { l: "PAC", k: "pace", v: p.pace },
                          { l: "SHO", k: "shooting", v: p.shooting },
                          { l: "PAS", k: "passing", v: p.passing },
                          { l: "DEF", k: "defending", v: p.defending },
                          { l: "DRI", k: "dribbling", v: p.dribbling },
                          { l: "PHY", k: "physical", v: p.physical },
                        ].map((a) => {
                          const startVal = p.academyStartStats?.[a.k] ?? a.v;
                          const delta = a.v - startVal;
                          return (
                            <View key={a.l} style={styles.attrItem}>
                              <Text style={styles.attrLabel}>{a.l}</Text>
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "baseline",
                                  gap: 3,
                                }}
                              >
                                <Text style={styles.attrValue}>{a.v}</Text>
                                {delta > 0 && (
                                  <Text
                                    style={{
                                      fontSize: 10,
                                      fontWeight: "800",
                                      color: "#34C759",
                                    }}
                                  >
                                    +{delta}
                                  </Text>
                                )}
                              </View>
                              <View style={styles.attrBarBg}>
                                <View
                                  style={[
                                    styles.attrBarFill,
                                    {
                                      width: `${a.v}%`,
                                      backgroundColor: theme.getRatingColor(
                                        a.v / 10,
                                      ),
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                          );
                        })}
                      </View>

                      <Text style={styles.sectionTitle}>Development</Text>
                      <View style={styles.devRow}>
                        <View style={styles.devItem}>
                          <Text style={styles.devLabel}>Potential</Text>
                          <Text
                            style={[
                              styles.devValue,
                              {
                                color: theme.getRatingColor(
                                  potR.mid / 10,
                                ),
                              },
                              !potR.exact && { fontSize: 15 },
                            ]}
                          >
                            {potR.label}
                          </Text>
                        </View>
                        {proR && (
                          <View style={styles.devItem}>
                            <Text style={styles.devLabel}>Pro Potential</Text>
                            <Text
                              style={[
                                styles.devValue,
                                {
                                  color: theme.getRatingColor(
                                    proR.mid / 10,
                                  ),
                                },
                                !proR.exact && { fontSize: 15 },
                              ]}
                            >
                              {proR.label}
                            </Text>
                          </View>
                        )}
                        <View style={styles.devItem}>
                          <Text style={styles.devLabel}>Talent</Text>
                          <Text style={styles.devStars}>
                            {getStars(p.talent)}
                          </Text>
                        </View>
                        <View style={styles.devItem}>
                          <Text style={styles.devLabel}>Work Ethic</Text>
                          <Text style={styles.devStars}>
                            {getStars(p.workEthic)}
                          </Text>
                        </View>
                        <View style={styles.devItem}>
                          <Text style={styles.devLabel}>Skills</Text>
                          <Text style={styles.devStars}>
                            {getStars(p.skills)}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.devSummary}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <Stars value={potentialStars(p, hoyStars)} size={13} />
                          <Text style={[styles.tierText, { color: TIER_COLOR[tier.key], fontSize: 12 }]}>{tier.label}</Text>
                        </View>
                        <View style={styles.progressRow}>
                          <Text style={styles.progressLabel}>{dev.start}</Text>
                          <Meter value={dev.filled} ghost={1} color={theme.getOverallColor(dev.now)} height={6} />
                          <Text style={styles.progressLabel}>{potR.label}</Text>
                        </View>
                        <Text style={styles.youthText}>
                          {dev.gain > 0 ? `+${dev.gain} OVR since joining` : "No growth yet since joining"}
                          {dev.seasons ? ` (${dev.seasons} season${dev.seasons === 1 ? "" : "s"} ago)` : ""} · {Math.round(dev.filled * 100)}% of the way to his
                          likely academy potential
                          {dev.remaining > 0 ? `, about ${Math.round(dev.remaining)} to go` : ""}
                          {dev.recent > 0 ? ` · +${dev.recent} in recent weeks` : ""}.
                          {(p.age || 0) + 1 >= ACADEMY_LEAVE_AGE ? ` He turns ${ACADEMY_LEAVE_AGE} before the next intake: promote him or he leaves.` : ""}
                        </Text>
                        <Text style={[IS.dim, { marginTop: 6 }]} testID="academy-potential-note">
                          {hoyStars
                            ? `Your Head of Youth (${hoyStars}★) reads potential to within ${academyWidths(hoyStars).potential} points and pro potential to within ${academyWidths(hoyStars).pro}. A better one narrows the bands.`
                            : `No Head of Youth: potential is a rough guess (${academyWidths(0).potential}-point bands, pro potential ${academyWidths(0).pro}). Hire one to narrow them.`}
                        </Text>
                      </View>

                      {career.length > 1 && (
                        <>
                          <Text style={styles.sectionTitle}>Academy career</Text>
                          <View style={styles.careerChart}>
                            <LineChart
                              points={career}
                              height={130}
                              min={Math.min(95, Math.max(...career.map((x) => x.value)) + 5)}
                              max={Math.max(20, Math.min(...career.map((x) => x.value)) - 5)}
                              ticks={[30, 40, 50, 60, 70, 80, 90]}
                              color={C.violet}
                              valueFormat={(v) => `${Math.round(v)}`}
                            />
                          </View>
                        </>
                      )}

                      {/* Growth chart — interactive progression tracker */}
                      {(p.seasonProgress || []).length > 0 && (
                        <>
                          <Text style={styles.sectionTitle}>This season</Text>
                          <RatingTracker player={p} />
                        </>
                      )}

                    </ScrollView>
                      {/* Actions: outside the scroll, so Lock / Promote / Release are always in reach */}
                      <View style={styles.detailActions}>
                        <TouchableOpacity
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: p.locked
                                ? "#FFD70022"
                                : theme.colors.surface,
                            },
                          ]}
                          onPress={() => handleToggleLock(p)}
                          accessibilityRole="button"
                          testID="academy-detail-lock"
                        >
                          <Ionicons
                            name={p.locked ? "lock-closed" : "lock-open"}
                            size={18}
                            color={
                              p.locked ? "#FFD700" : theme.colors.textTertiary
                            }
                          />
                          <Text
                            style={[
                              styles.actionText,
                              {
                                color: p.locked
                                  ? "#FFD700"
                                  : theme.colors.textTertiary,
                              },
                            ]}
                          >
                            {p.locked ? "Unlock" : "Lock"}
                          </Text>
                        </TouchableOpacity>
                        {canPromote && (
                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              { backgroundColor: theme.colors.accent },
                            ]}
                            onPress={() => handlePromote(p)}
                            testID="academy-detail-promote"
                          >
                            <Ionicons name="arrow-up" size={18} color="#fff" />
                            <Text
                              style={[styles.actionText, { color: "#fff" }]}
                            >
                              Promote
                            </Text>
                          </TouchableOpacity>
                        )}
                        {!p.locked && (
                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              { backgroundColor: "#FF3B3022" },
                            ]}
                            onPress={() => handleRelease(p)}
                            testID="academy-detail-release"
                          >
                            <Ionicons
                              name="exit-outline"
                              size={18}
                              color="#FF3B30"
                            />
                            <Text
                              style={[styles.actionText, { color: "#FF3B30" }]}
                            >
                              Release
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      {/* Auto-graduate: he goes up to the senior squad the week he's old enough.
                          Only offered before he's 16 (then it's the Promote button); one already
                          waiting for room keeps the switch so it can be turned off */}
                      {(p.age || 0) < PROMOTE_AGE || p.autoGraduate ? (
                      <TouchableOpacity
                        style={[styles.autoGradRow, p.autoGraduate && styles.autoGradRowOn]}
                        onPress={() => dispatch({ type: gameActions.SET_ACADEMY_AUTO_GRADUATE, payload: { playerId: p.id, on: !p.autoGraduate } })}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: !!p.autoGraduate }}
                        testID="academy-detail-autograd"
                      >
                        <Ionicons name={p.autoGraduate ? "school" : "school-outline"} size={18} color={p.autoGraduate ? C.accent : C.textTertiary} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.actionText, { color: p.autoGraduate ? C.accent : C.textPrimary }]}>Auto-graduate</Text>
                          <Text style={IS.dim} numberOfLines={2}>
                            {p.autoGraduate
                              ? p.autoGradWaiting
                                ? `Waiting for room: he goes up the week the squad is under ${SENIOR_SQUAD_MAX}.`
                                : `He joins the senior squad the week he turns ${PROMOTE_AGE}.`
                              : `Promote him automatically as soon as he's ${PROMOTE_AGE}.`}
                          </Text>
                        </View>
                        <View style={[styles.autoGradPill, p.autoGraduate && styles.autoGradPillOn]}>
                          <View style={[styles.autoGradKnob, p.autoGraduate && styles.autoGradKnobOn]} />
                        </View>
                      </TouchableOpacity>
                      ) : null}
                      {p.locked ? (
                        <Text style={[IS.dim, { textAlign: "center", marginBottom: 4 }]}>
                          Locked: he stays through an auto-release intake and can't be released until you unlock him.
                        </Text>
                      ) : null}
                  </>
                );
      })()
    : null;
  const headerSub = `Lv ${facility.level} · ${academyPlayers.length}/${capacity} players · intake in ${intake.weeksLeft} week${intake.weeksLeft === 1 ? "" : "s"}`;
  // Split screen: the open prospect sits beside the list instead of in a modal
  const docked = split && tab === "prospects";

  return (
    <View style={styles.container}>
      {compact ? (
        // A phone on its side: back, title (and the summary) and the tabs in one slim row
        <View style={[styles.stickyTop, styles.stickyTopCompact, { paddingTop: headerTop }, headerEdge]}>
          <TouchableOpacity style={styles.backBtnCompact} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={22} color={C.textPrimary} />
          </TouchableOpacity>
          <View style={{ flexShrink: 1, maxWidth: 220 }}>
            <Text style={[styles.headerTitle, { fontSize: 17 }]} numberOfLines={1}>Youth Academy</Text>
            <Text style={styles.headerSub} numberOfLines={1}>{headerSub}</Text>
          </View>
          <PillTabs tabs={TABS} active={tab} onChange={setTab} style={styles.tabsInline} />
        </View>
      ) : (
      <View style={[styles.stickyTop, headerEdge]}>
        <View style={[styles.header, { paddingTop: headerTop }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={24} color={C.textPrimary} />
          </TouchableOpacity>
          <View style={{ alignItems: "center" }}>
            <Text style={styles.headerTitle}>Youth Academy</Text>
            <Text style={styles.headerSub}>{headerSub}</Text>
          </View>
          <View style={{ width: 40 }} />
        </View>
        <PillTabs tabs={TABS} active={tab} onChange={setTab} style={{ paddingTop: 0 }} />
      </View>
      )}

      {tab === "prospects" ? (
        <SplitIf
          on={docked}
          right={
            detailBody ? (
              <View style={styles.detailPane} testID="academy-detail-pane">
                {detailBody}
              </View>
            ) : (
              <View style={styles.detailPaneEmpty} testID="academy-detail-pane-empty">
                <Ionicons name="person-circle-outline" size={40} color={C.textTertiary} />
                <Text style={styles.emptySubtext}>Tap a prospect to see his attributes, development and options.</Text>
              </View>
            )
          }
        >
        <FlatList
          data={listed}
          keyExtractor={(p) => String(p.id)}
          renderItem={({ item }) => <ProspectCard p={item} season={state.currentSeason} hoy={hoyStars} onPress={openProspect} onToggleLock={handleToggleLock} />}
          ListHeaderComponent={prospectsHeader}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="school-outline" size={44} color={C.textTertiary} />
              <Text style={styles.emptyText}>{academyPlayers.length ? "No one matches this filter" : "No academy players yet"}</Text>
              <Text style={styles.emptySubtext}>
                {academyPlayers.length
                  ? "Try another filter."
                  : `New youth players join every summer: the next intake is in ${intake.weeksLeft} week${intake.weeksLeft === 1 ? "" : "s"}.`}
              </Text>
            </View>
          }
          contentContainerStyle={styles.playerList}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          windowSize={7}
        />
        </SplitIf>
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {tab === "academy" ? renderAcademy() : renderGraduates()}
        </ScrollView>
      )}

      {/* The prospect detail's modal (not used in split screen: docked instead) */}
      <Modal supportedOrientations={MODAL_ORIENTATIONS}
        visible={!!selectedPlayer && !split}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPlayer(null)}
      ><ModalSides>
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSelectedPlayer(null)}
            accessibilityLabel="Close"
            testID="academy-detail-backdrop"
          />
          <View style={styles.modalContainer} testID="academy-detail">
            {split ? null : detailBody}
          </View>
        </View>
      </ModalSides></Modal>
    </View>
  );
}

/** The list alone, or the list with a pane beside it (split screen). */
function SplitIf({ on, right, children }) {
  if (!on) return children;
  return <SplitPanes testID="academy-split" leftFlex={1.1} left={children} right={right} />;
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  stickyTop: { backgroundColor: C.secondary, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.cardBorder },
  stickyTopCompact: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingBottom: 6 },
  backBtnCompact: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  tabsInline: { flex: 1, paddingTop: 0, paddingHorizontal: 0 },
  detailPane: { flex: 1, padding: 16, paddingTop: 12 },
  detailPaneEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 8, paddingHorizontal: 16 },
  headerSub: { fontSize: 10.5, color: C.textTertiary, marginTop: 1 },
  body: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 40, gap: 10, width: "100%", maxWidth: 820, alignSelf: "center" },
  hero: { borderRadius: 16, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(C.violet, 0.35) },
  heroIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: C.violetSoft },
  heroKicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.1, color: C.textTertiary },
  heroTitle: { fontSize: 17, fontWeight: "900", color: C.textPrimary, marginTop: 1 },
  heroSub: { fontSize: 11, color: C.textSecondary, marginTop: 2 },
  inlineBtn: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: C.violetSoft },
  inlineBtnText: { fontSize: 11, fontWeight: "800", color: C.violet },
  staffAvatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.violetSoft },
  staffInitials: { fontSize: 14, fontWeight: "900", color: C.violet },
  countdown: { width: 62, height: 62, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: C.amberSoft },
  countdownNum: { fontSize: 24, fontWeight: "900", color: C.amber },
  countdownLabel: { fontSize: 9.5, fontWeight: "800", color: C.amber, marginTop: -2 },
  modeCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 10, borderRadius: 12, backgroundColor: C.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  modeCardOn: { borderColor: C.amber, backgroundColor: theme.alpha(C.amber, 0.1) },
  warnCard: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 10, borderRadius: 12, backgroundColor: C.roseSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(C.rose, 0.4) },
  tierText: { fontSize: 10, fontWeight: "800" },
  gainText: { fontSize: 9, fontWeight: "800", color: "#34C759", marginTop: 2 },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  progressLabel: { fontSize: 9.5, fontWeight: "800", color: C.textTertiary, minWidth: 18, textAlign: "center" },
  devSummary: { marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: C.surface, gap: 2 },
  careerChart: { borderRadius: 12, backgroundColor: C.surface, paddingTop: 4, overflow: "hidden" },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  youthCard: { marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(theme.colors.violet, 0.4), gap: 4 },
  youthTitle: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  youthBudget: { fontSize: 10, fontWeight: "800", color: theme.colors.violet },
  youthText: { fontSize: 11, color: theme.colors.textSecondary, lineHeight: 16 },
  youthBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.violetSoft },
  youthBtnText: { fontSize: 11, fontWeight: "800", color: theme.colors.violet },
  intakeCard: { marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(theme.colors.amber, 0.4) },
  intakeHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  intakeTitle: { flex: 1, fontSize: 13, fontWeight: "800", color: theme.colors.textPrimary },
  intakeDim: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary },
  modePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: theme.alpha(theme.colors.amber, 0.15) },
  modePillText: { fontSize: 10, fontWeight: "800", color: theme.colors.amber },
  factorRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  factorLabel: { width: 96, fontSize: 11, fontWeight: "700", color: theme.colors.textSecondary },
  factorTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: theme.colors.surfaceTertiary || theme.colors.surfaceSecondary, overflow: "hidden" },
  factorFill: { height: "100%", backgroundColor: theme.colors.amber },
  factorNote: { width: 92, textAlign: "right", fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary },
  modeBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: "transparent" },
  modeBtnOn: { borderColor: theme.colors.amber, backgroundColor: theme.alpha(theme.colors.amber, 0.12) },
  modeBtnText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  releaseAllBtn: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: "#FF3B3022" },
  releaseAllText: { fontSize: 11, fontWeight: "800", color: "#FF3B30" },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  statsBar: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  statItem: { flex: 1, alignItems: "center" },
  statValue: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  statLabel: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  playerList: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  playerCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    marginTop: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    borderLeftWidth: 4,
    position: "relative",
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardName: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  cardMeta: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  ovrCircle: {
    width: 36,
    height: 36,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  ovrText: { fontSize: 14, fontWeight: "800" },
  cardStats: { flexDirection: "row", marginTop: 8, gap: 12 },
  starLabel: { fontSize: 10, color: "#FFD700" },
  cardLockBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  cardLockBtnOn: { backgroundColor: "#FFD70022" },
  lockBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#FFD70022",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.textSecondary,
  },
  emptySubtext: {
    fontSize: 13,
    color: theme.colors.textTertiary,
    textAlign: "center",
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContainer: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: theme.colors.secondary,
    borderRadius: 16,
    padding: 20,
    maxHeight: "85%",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  modalClose: {
    position: "absolute",
    top: 12,
    right: 12,
    zIndex: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    paddingRight: 30,
  },
  detailName: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  detailMeta: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    marginTop: 16,
    marginBottom: 8,
  },
  attrGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  attrItem: { width: "30%", alignItems: "center" },
  attrLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: theme.colors.textTertiary,
  },
  attrValue: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    marginTop: 2,
  },
  attrBarBg: {
    width: "100%",
    height: 3,
    backgroundColor: theme.colors.primary,
    borderRadius: 2,
    marginTop: 4,
    overflow: "hidden",
  },
  attrBarFill: { height: "100%", borderRadius: 2 },
  devRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  devItem: { alignItems: "center", minWidth: 70 },
  devLabel: {
    fontSize: 10,
    fontWeight: "600",
    color: theme.colors.textTertiary,
  },
  devValue: { fontSize: 18, fontWeight: "800", marginTop: 2 },
  devStars: { fontSize: 12, color: "#FFD700", marginTop: 2 },
  detailActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
    marginBottom: 8,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
  },
  actionText: { fontSize: 13, fontWeight: "700" },
  autoGradRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, marginBottom: 8, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surface },
  autoGradRowOn: { borderColor: theme.colors.accent },
  autoGradPill: { width: 38, height: 22, borderRadius: 11, backgroundColor: theme.colors.surfaceTertiary || "#2A3346", padding: 3, justifyContent: "center" },
  autoGradPillOn: { backgroundColor: theme.colors.accent },
  autoGradKnob: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#fff" },
  autoGradKnobOn: { alignSelf: "flex-end" },
});

const rtAcadStyles = trackStyles({
  container: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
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
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  diffBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
    paddingVertical: 10,
  },
  navArrowBtn: {
    width: 56,
    paddingVertical: 6,
    alignItems: "center",
    justifyContent: "center",
  },
});
