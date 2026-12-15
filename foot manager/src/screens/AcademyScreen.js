import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  Pressable,
} from "react-native";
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
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import { budgetForecast } from "../utils/clubForecasts";
import { BUDGETS, budgetIndex } from "../utils/budgets";
import {
  generateYouthName as generateYouthNameUtil,
  generateAcademyPlayers as generateAcademyPlayersUtil,
  academyCapacity,
  intakeContext,
  intakeOutlook,
  intakeMode,
  INTAKE_MODES,
  ACADEMY_LEAVE_AGE,
} from "../utils/academy";
import { getFacilityLevel } from "../utils/clubSystems";

const RT_CHART_H = 160;
const RT_PAD = { top: 28, bottom: 28, left: 28, right: 10 };
const RT_OVR_MIN = 20;
const RT_OVR_MAX = 90;
const GRACE_DAYS = 57;

const LAUNCH_DATE = new Date("2025-05-15T00:00:00").getTime();
function isReportReady() {
  return Date.now() - LAUNCH_DATE >= GRACE_DAYS * 24 * 60 * 60 * 1000;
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
                      : theme.colors.cardBorder + "22",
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

function generateYouthName() {
  return generateYouthNameUtil();
}

export function generateAcademyPlayers(count = 10) {
  return generateAcademyPlayersUtil(count);
}

export default function AcademyScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const academyPlayers = playerTeam?.academyPlayers || [];
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [intakeOpen, setIntakeOpen] = useState(false);
  // Capacity and next summer's intake (utils/academy.js)
  const capacity = academyCapacity(getFacilityLevel(state.facilities, "youthAcademy"));
  const outlook = useMemo(
    () => intakeOutlook(intakeContext(state, playerTeam)),
    [state.facilities, state.budgets, state.staff?.youthCoach?.rating, playerTeam?.reputation],
  );
  const mode = intakeMode(state);
  const unlocked = academyPlayers.filter((p) => !p.locked);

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

  const handleToggleLock = (player) => {
    const updated = academyPlayers.map((p) =>
      p.id === player.id ? { ...p, locked: !p.locked } : p,
    );
    dispatch({
      type: "UPDATE_ACADEMY",
      payload: { teamId: state.playerTeam, academyPlayers: updated },
    });
    if (selectedPlayer?.id === player.id)
      setSelectedPlayer({ ...player, locked: !player.locked });
  };

  const handlePromote = (player) => {
    if (player.age < 17) {
      Alert.alert("Too Young", "Must be 17+ to join senior squad.");
      return;
    }
    if (playerTeam.players.length >= 30) {
      Alert.alert("Squad Full", "Max 30 players.");
      return;
    }
    Alert.alert("Promote", `Promote ${player.name} (${player.overall} OVR)?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Promote",
        onPress: () => {
          const seniorPlayer = {
            ...player,
            isAcademy: false,
            teamId: state.playerTeam,
            teamName: playerTeam.name || playerTeam.displayName,
            teamColor: playerTeam.teamColor || "",
            teamLogoUrl: playerTeam.teamLogoUrl || "",
            teamHistory: [
              {
                teamId: state.playerTeam,
                teamName: playerTeam.name || playerTeam.displayName,
                teamColor: playerTeam.teamColor || "",
                teamLogoUrl: playerTeam.teamLogoUrl || "",
                startSeason: state.currentSeason,
                startWeek: state.currentWeek,
              },
            ],
          };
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

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons
            name="chevron-back"
            size={24}
            color={theme.colors.textPrimary}
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Youth Academy</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{academyPlayers.length}/{capacity}</Text>
          <Text style={styles.statLabel}>Players</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>
            {academyPlayers.filter((p) => p.age >= 17).length}
          </Text>
          <Text style={styles.statLabel}>Eligible</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>
            {academyPlayers.filter((p) => p.locked).length}
          </Text>
          <Text style={styles.statLabel}>Locked</Text>
        </View>
      </View>

      <View style={styles.youthCard} testID="academy-youth-card">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="school" size={16} color={theme.colors.violet} />
          <Text style={styles.youthTitle}>
            {state.staff?.youthCoach ? `Head of Youth: ${state.staff.youthCoach.name}` : "No Head of Youth"}
          </Text>
          <Text style={styles.youthBudget}>Budget: {BUDGETS.youth.presets[budgetIndex(state, "youth")].label}</Text>
        </View>
        <Text style={styles.youthText}>{budgetForecast(state, "youth")}</Text>
        {academyPlayers.length > 0 && (() => {
          const watch = [...academyPlayers].sort((a, b) => (b.academyPotential || 0) - (a.academyPotential || 0))[0];
          return (
            <Text style={styles.youthText}>
              The one to watch: <Text style={{ color: theme.colors.textPrimary, fontWeight: "800" }}>{watch.name}</Text> ({watch.age}, {watch.position}) — could be {watch.academyPotential}+ by the time he's ready.
            </Text>
          );
        })()}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <TouchableOpacity style={styles.youthBtn} onPress={() => navigation.navigate("Clubhouse", { tab: "Events" })} testID="academy-trial-day">
            <Ionicons name="calendar" size={13} color={theme.colors.violet} />
            <Text style={styles.youthBtnText}>Book a trial day</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.youthBtn} onPress={() => navigation.navigate("Office", { tab: state.staff?.youthCoach ? "Budgets" : "Hiring", role: "youthCoach" })}>
            <Ionicons name={state.staff?.youthCoach ? "wallet" : "person-add"} size={13} color={theme.colors.violet} />
            <Text style={styles.youthBtnText}>{state.staff?.youthCoach ? "Youth budget" : "Hire a Head of Youth"}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.intakeCard} testID="academy-intake-card">
        <TouchableOpacity style={styles.intakeHead} onPress={() => setIntakeOpen((o) => !o)} activeOpacity={0.7} testID="academy-intake-toggle">
          <Ionicons name="people" size={15} color={theme.colors.amber} />
          <Text style={styles.intakeTitle}>
            Next intake{" "}
            <Text style={{ color: theme.colors.amber }}>
              {outlook.min === outlook.max ? outlook.min : `${outlook.min}–${outlook.max}`}
            </Text>
            <Text style={styles.intakeDim}> of max {outlook.ceiling}</Text>
          </Text>
          <View style={[styles.modePill, mode === "release" && { backgroundColor: theme.alpha(theme.colors.rose || "#FF5C7A", 0.15) }]}>
            <Text style={[styles.modePillText, mode === "release" && { color: theme.colors.rose || "#FF5C7A" }]}>{INTAKE_MODES[mode].label}</Text>
          </View>
          <Ionicons name={intakeOpen ? "chevron-up" : "chevron-down"} size={15} color={theme.colors.textTertiary} />
        </TouchableOpacity>
        {intakeOpen && (
          <View style={{ gap: 8, marginTop: 8 }}>
            <Text style={styles.youthText}>
              New kids arrive every summer. How many depends on your academy level (up to {outlook.ceiling} at this level, 30 at Lv 10), the club's pull, the youth budget and the Head of Youth — with some luck either way. The academy holds {capacity}; anyone over that is turned away. Players leave at {ACADEMY_LEAVE_AGE}, so promote them at 17–18.
            </Text>
            {outlook.factors.map((f) => (
              <View key={f.key} style={styles.factorRow}>
                <Text style={styles.factorLabel}>{f.label}</Text>
                <View style={styles.factorTrack}>
                  <View style={[styles.factorFill, { width: `${Math.round(Math.max(0.04, f.value) * 100)}%` }]} />
                </View>
                <Text style={styles.factorNote}>{f.note}</Text>
              </View>
            ))}
            <Text style={[styles.factorLabel, { marginTop: 4 }]}>When the new intake arrives</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {Object.entries(INTAKE_MODES).map(([id, m]) => {
                const on = mode === id;
                return (
                  <TouchableOpacity key={id} testID={`intake-mode-${id}`} style={[styles.modeBtn, on && styles.modeBtnOn]} onPress={() => setMode(id)}>
                    <Ionicons name={m.icon} size={14} color={on ? theme.colors.amber : theme.colors.textSecondary} />
                    <Text style={[styles.modeBtnText, on && { color: theme.colors.amber }]}>{m.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.youthText}>{INTAKE_MODES[mode].desc}</Text>
            {mode === "release" && (
              <Text style={styles.youthText}>
                Next summer: {unlocked.length} unlocked player{unlocked.length === 1 ? "" : "s"} will be released, {academyPlayers.length - unlocked.length} locked will stay.
              </Text>
            )}
            {unlocked.length > 0 && (
              <TouchableOpacity style={styles.releaseAllBtn} onPress={handleReleaseUnlocked} testID="academy-release-unlocked">
                <Ionicons name="exit-outline" size={13} color="#FF3B30" />
                <Text style={styles.releaseAllText}>Release all unlocked now ({unlocked.length})</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {academyPlayers.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons
            name="school-outline"
            size={48}
            color={theme.colors.textTertiary}
          />
          <Text style={styles.emptyText}>No academy players yet</Text>
          <Text style={styles.emptySubtext}>
            New youth players will join at the start of each season.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.playerList}
          showsVerticalScrollIndicator={false}
        >
          {[...academyPlayers]
            .sort((a, b) => b.overall - a.overall)
            .map((p) => {
              const posColor = theme.getPositionColor(p.position);
              return (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.playerCard, { borderLeftColor: posColor }]}
                  onPress={() => setSelectedPlayer(p)}
                  activeOpacity={0.7}
                >
                  <View style={styles.cardHeader}>
                    <PlayerFace
                      name={p.name}
                      faceUrl={p.playerFaceUrl}
                      playerId={p.id}
                      size={40}
                      color={posColor + "22"}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.cardMeta}>
                        {p.position} • Age {p.age} • {p.overall} OVR
                      </Text>
                    </View>
                    <View style={{ alignItems: "center" }}>
                      <View
                        style={[
                          styles.ovrCircle,
                          { borderColor: theme.getRatingColor(p.overall / 10) },
                        ]}
                      >
                        <Text
                          style={[
                            styles.ovrText,
                            { color: theme.getRatingColor(p.overall / 10) },
                          ]}
                        >
                          {p.overall}
                        </Text>
                      </View>
                      {p.overall - (p.academyStartStats?.overall ?? p.overall) >
                        0 && (
                        <Text
                          style={{
                            fontSize: 9,
                            fontWeight: "800",
                            color: "#34C759",
                            marginTop: 2,
                          }}
                        >
                          +
                          {p.overall -
                            (p.academyStartStats?.overall ?? p.overall)}
                        </Text>
                      )}
                    </View>
                  </View>
                  <View style={styles.cardStats}>
                    <Text style={styles.starLabel}>
                      Talent {getStars(p.talent)}
                    </Text>
                    <Text style={styles.starLabel}>
                      Work {getStars(p.workEthic)}
                    </Text>
                    <Text style={styles.starLabel}>
                      Skills {getStars(p.skills)}
                    </Text>
                  </View>
                  {p.locked && (
                    <View style={styles.lockBadge}>
                      <Ionicons name="lock-closed" size={12} color="#FFD700" />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
        </ScrollView>
      )}

      {/* Detail Modal */}
      <Modal
        visible={!!selectedPlayer}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPlayer(null)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setSelectedPlayer(null)}
        >
          <Pressable
            style={styles.modalContainer}
            onPress={(e) => e.stopPropagation()}
          >
            {selectedPlayer &&
              (() => {
                const p = selectedPlayer;
                const posColor = theme.getPositionColor(p.position);
                const canPromote =
                  p.age >= 17 && playerTeam.players.length < 30;
                return (
                  <>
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
                                  p.academyPotential / 10,
                                ),
                              },
                            ]}
                          >
                            {p.academyPotential}
                          </Text>
                        </View>
                        {p.proPotential && (
                          <View style={styles.devItem}>
                            <Text style={styles.devLabel}>Pro Potential</Text>
                            <Text
                              style={[
                                styles.devValue,
                                {
                                  color: theme.getRatingColor(
                                    p.proPotential / 10,
                                  ),
                                },
                              ]}
                            >
                              {p.proPotential}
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

                      {/* Growth chart — interactive progression tracker */}
                      {(p.seasonProgress || []).length > 0 && (
                        <>
                          <Text style={styles.sectionTitle}>Growth</Text>
                          <RatingTracker player={p} />
                        </>
                      )}

                      {/* Actions */}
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
                            {p.locked ? "Locked" : "Lock"}
                          </Text>
                        </TouchableOpacity>
                        {canPromote && (
                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              { backgroundColor: theme.colors.accent },
                            ]}
                            onPress={() => handlePromote(p)}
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
                    </ScrollView>
                  </>
                );
              })()}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 60,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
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
});

const rtAcadStyles = StyleSheet.create({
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
