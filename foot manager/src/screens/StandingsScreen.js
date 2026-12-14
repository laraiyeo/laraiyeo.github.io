import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from "react-native";
import {
  Ionicons,
  MaterialCommunityIcons,
  FontAwesome6,
} from "@expo/vector-icons";
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Circle,
  Path,
  Line,
  Text as SvgText,
} from "react-native-svg";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "../components/UI";
import { getCompetitionForPosition } from "../utils/clubSystems";
import WorldLeaguesView from "../components/WorldLeaguesView";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const TABS = ["Standings", "World", "Teams", "Stats", "TOTW"];

const StandingsScreen = ({ navigation, route }) => {
  const { state } = useGame();
  const [activeTab, setActiveTab] = useState(route?.params?.tab || "Standings");
  const [viewMode, setViewMode] = useState("short"); // 'full' or 'short'

  const sortedLeague = useMemo(() => {
    return [...state.league].sort(
      (a, b) =>
        b.points - a.points ||
        b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) ||
        b.goalsFor - a.goalsFor,
    );
  }, [state.league]);

  const playerPosition =
    sortedLeague.findIndex((e) => e.teamId === state.playerTeam) + 1;

  const totalGoals = state.league.reduce((s, t) => s + t.goalsFor, 0);
  const totalMatches = state.league.reduce((s, t) => s + t.played, 0) / 2;

  // ─── Tab Bar ───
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

  // Get team abbreviation (3 letters)
  const getTeamAbbr = (name) => {
    if (!name) return "???";
    const words = name.split(" ");
    if (words.length >= 3)
      return words
        .slice(0, 3)
        .map((w) => w[0])
        .join("")
        .toUpperCase();
    if (words.length === 2)
      return (words[0][0] + words[1].slice(0, 2)).toUpperCase();
    return name.slice(0, 3).toUpperCase();
  };

  // Get last 5 match results for form display
  const getTeamForm = (teamId) => {
    const teamMatches = state.matches
      .filter(
        (m) => m.played && (m.homeTeam === teamId || m.awayTeam === teamId),
      )
      .sort((a, b) => b.week - a.week)
      .slice(0, 5);
    return teamMatches.map((m) => {
      const isHome = m.homeTeam === teamId;
      const gf = isHome ? m.homeScore : m.awayScore;
      const ga = isHome ? m.awayScore : m.homeScore;
      return gf > ga ? "W" : gf < ga ? "L" : "D";
    });
  };

  // ─── STANDINGS TAB ───
  const renderStandingsTab = () => (
    <View style={styles.tabContent}>
      <View style={styles.bubble}>
        {/* View mode toggle */}
        <View style={styles.viewToggle}>
          {["short", "full"].map((mode) => (
            <TouchableOpacity
              key={mode}
              style={[
                styles.viewBtn,
                viewMode === mode && styles.viewBtnActive,
              ]}
              onPress={() => setViewMode(mode)}
            >
              <Text
                style={[
                  styles.viewBtnText,
                  {
                    color:
                      viewMode === mode
                        ? theme.colors.accent
                        : theme.colors.textTertiary,
                  },
                ]}
              >
                {mode !== "full" ? "Full" : "Short"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Table header */}
        <View style={styles.tableHeader}>
          <Text style={[styles.colPos]}>#</Text>
          <Text style={[styles.colTeam, { flex: 1, marginLeft: 4 }]}>Team</Text>
          <Text style={styles.colNum}>P</Text>
          <Text style={styles.colNum}>W</Text>
          <Text style={styles.colNum}>D</Text>
          <Text style={styles.colNum}>L</Text>
          {viewMode === "short" ? (
            <>
              <Text style={styles.colNum}>GF</Text>
              <Text style={styles.colNum}>GA</Text>
              <Text style={styles.colNum}>GD</Text>
            </>
          ) : null}
          <Text style={styles.colPts}>PTS</Text>
        </View>

        {/* Rows */}
        {sortedLeague.map((entry, index) => {
          const isPlayer = entry.teamId === state.playerTeam;
          const team = state.teams.find((t) => t.id === entry.teamId);
          const gd = entry.goalsFor - entry.goalsAgainst;
          const gdColor =
            gd > 0
              ? theme.colors.success
              : gd < 0
                ? theme.colors.error
                : theme.colors.textTertiary;

          // Zone colors from league destinations
          let zoneColor = null;
          let zoneName = null;
          const pos = index + 1;
          const destinations = state.leagueData?.destinations || [];
          for (const dest of destinations) {
            if (pos >= dest.position_start && pos <= dest.position_end) {
              zoneColor = dest.color || "#58a6ff";
              zoneName = dest.destination_name;
              break;
            }
          }

          // Fallback zone colours + competition reasoning
          if (!zoneColor) {
            const comp = getCompetitionForPosition(
              pos,
              sortedLeague.length,
              destinations,
            );
            if (comp) {
              zoneColor = comp.color;
              zoneName = comp.name;
            }
          }

          // Form (last 5 matches)
          const form = viewMode === "full" ? getTeamForm(entry.teamId) : [];

          return (
            <TouchableOpacity
              key={entry.teamId}
              style={[styles.tableRow, isPlayer && styles.playerRow]}
              onPress={() => {}}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.posIndicator,
                  zoneColor && { backgroundColor: zoneColor },
                ]}
              >
                <Text style={styles.posText}>{index + 1}</Text>
              </View>
              <View
                style={{
                  flex: 1,
                  marginLeft: 4,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: isPlayer ? "700" : "600",
                      color: isPlayer
                        ? theme.colors.accent
                        : theme.colors.textPrimary,
                    }}
                    numberOfLines={1}
                  >
                    {team?.shortName ||
                      team?.symbolicName ||
                      (viewMode === "short"
                        ? getTeamAbbr(entry.name)
                        : entry.name)}
                  </Text>
                  {viewMode === "full" && form.length > 0 && (
                    <View
                      style={{ flexDirection: "row", gap: 2, marginTop: 3 }}
                    >
                      {form.map((r, fi) => (
                        <View
                          key={fi}
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 3,
                            justifyContent: "center",
                            alignItems: "center",
                            backgroundColor:
                              r === "W"
                                ? theme.colors.success
                                : r === "L"
                                  ? theme.colors.error
                                  : theme.colors.warning,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 8,
                              fontWeight: "800",
                              color: "#fff",
                            }}
                          >
                            {r}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
              <Text style={styles.colNum}>{entry.played}</Text>
              <Text style={[styles.colNum, { color: theme.colors.success }]}>
                {entry.won}
              </Text>
              <Text style={[styles.colNum, { color: theme.colors.warning }]}>
                {entry.drawn}
              </Text>
              <Text style={[styles.colNum, { color: theme.colors.error }]}>
                {entry.lost}
              </Text>
              {viewMode === "short" ? (
                <>
                  <Text style={styles.colNum}>{entry.goalsFor}</Text>
                  <Text style={styles.colNum}>{entry.goalsAgainst}</Text>
                  <Text style={[styles.colNum, { color: gdColor }]}>
                    {gd > 0 ? `+${gd}` : gd}
                  </Text>
                </>
              ) : null}
              <Text
                style={[
                  styles.colPts,
                  { fontWeight: isPlayer ? "800" : "700" },
                ]}
              >
                {entry.points}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Legend — uses actual league destinations */}
      <View style={styles.bubble}>
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>Qualification</Text>
        </View>
        {(state.leagueData?.destinations || []).length > 0
          ? state.leagueData.destinations.map((dest, i) => (
              <View key={i} style={styles.legendRow}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: dest.color || "#58a6ff" },
                  ]}
                />
                <Text style={styles.legendText}>
                  {dest.destination_name}: Positions {dest.position_start}
                  {dest.position_end !== dest.position_start
                    ? `-${dest.position_end}`
                    : ""}
                </Text>
              </View>
            ))
          : [
              { c: "#22c55e", l: "Champions League (Top 4)" },
              { c: "#3b82f6", l: "Europa League (5th-6th)" },
              { c: "#ef4444", l: "Relegation Zone (18th-20th)" },
            ].map((item, i) => (
              <View key={i} style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: item.c }]} />
                <Text style={styles.legendText}>{item.l}</Text>
              </View>
            ))}
      </View>

      {/* League stats */}
      <View style={styles.bubble}>
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>League Stats</Text>
        </View>
        <View style={styles.leagueStatsGrid}>
          {[
            { v: totalGoals, l: "Total Goals" },
            { v: Math.round(totalMatches), l: "Matches Played" },
            {
              v: `${state.currentWeek}/${state.matches.length > 0 ? Math.max(...state.matches.map((m) => m.week)) : 38}`,
              l: "Current Week",
            },
            {
              v:
                totalMatches > 0 ? (totalGoals / totalMatches).toFixed(2) : "0",
              l: "Goals/Match",
            },
          ].map((s, i) => (
            <View key={i} style={styles.leagueStatCard}>
              <Text style={styles.leagueStatValue}>{s.v}</Text>
              <Text style={styles.leagueStatLabel}>{s.l}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );

  // ─── TEAMS TAB ───
  const renderTeamsTab = () => {
    // Order teams by league standing
    const teamsByStanding = sortedLeague
      .map((entry) => state.teams.find((t) => t.id === entry.teamId))
      .filter(Boolean);

    return (
      <View style={styles.tabContent}>
        <View style={styles.bubble}>
          <View style={styles.sectionBubble}>
            <Text style={styles.sectionBubbleText}>
              All Teams ({state.teams.length})
            </Text>
          </View>
          {teamsByStanding.map((team, i) => {
            const avgOVR = Math.round(
              team.players.reduce((s, p) => s + p.overall, 0) /
                team.players.length,
            );
            const isPlayer = team.id === state.playerTeam;
            const standing =
              sortedLeague.findIndex((e) => e.teamId === team.id) + 1;
            return (
              <TouchableOpacity
                key={team.id}
                style={[
                  styles.teamRow,
                  isPlayer && { borderLeftColor: theme.colors.accent },
                ]}
                activeOpacity={0.7}
              >
                <View
                  style={[
                    styles.posIndicator,
                    { backgroundColor: theme.colors.textTertiary },
                  ]}
                >
                  <Text style={styles.posText}>{standing}</Text>
                </View>
                <TeamBadge
                  teamName={team.name}
                  teamColor={team.teamColor}
                  logoUrl={team.teamLogoUrl}
                  size={36}
                  style={[
                    styles.teamBadgeSmall,
                    {
                      borderColor: team.teamColor || theme.colors.accent + "44",
                    },
                  ]}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.teamRowName,
                      isPlayer && { color: theme.colors.accent },
                    ]}
                  >
                    {team.displayName || team.name}
                  </Text>
                  <Text style={styles.teamRowInfo}>
                    {team.shortName || team.symbolicName} | OVR {avgOVR}
                  </Text>
                </View>
                <View
                  style={[
                    styles.teamOVRBadge,
                    {
                      backgroundColor: theme.getRatingColor(avgOVR / 10) + "22",
                      borderColor: theme.getRatingColor(avgOVR / 10) + "44",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.teamOVRText,
                      { color: theme.getRatingColor(avgOVR / 10) },
                    ]}
                  >
                    {avgOVR}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  // ─── STATS TAB ───
  const renderStatsTab = () => {
    // Collect top scorers, assisters across all teams
    const allPlayers = state.teams.flatMap((t) =>
      t.players.map((p) => ({ ...p, teamName: t.name, teamId: t.id })),
    );
    const topScorers = allPlayers
      .map((p) => ({
        ...p,
        goals: p.statistics?.[state.currentSeason]?.goals || 0,
      }))
      .filter((p) => p.goals > 0)
      .sort((a, b) => b.goals - a.goals)
      .slice(0, 10);
    const topAssists = allPlayers
      .map((p) => ({
        ...p,
        assists: p.statistics?.[state.currentSeason]?.assists || 0,
      }))
      .filter((p) => p.assists > 0)
      .sort((a, b) => b.assists - a.assists)
      .slice(0, 10);

    return (
      <View style={styles.tabContent}>
        {/* Top Scorers */}
        <View style={styles.bubble}>
          <View style={styles.sectionBubble}>
            <Text style={styles.sectionBubbleText}>Top Scorers</Text>
          </View>
          {topScorers.length === 0 ? (
            <Text style={styles.noData}>No goals scored yet</Text>
          ) : (
            topScorers.map((p, i) => (
              <TouchableOpacity
                key={i}
                style={styles.statsRow}
                onPress={() => {
                  const t = state.teams.find((t) => t.id === p.teamId);
                  if (t)
                    navigation.navigate("PlayerDetail", { player: p, team: t });
                }}
              >
                <Text style={styles.statsRank}>{i + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.statsPlayerName}>{p.name}</Text>
                  <Text style={styles.statsTeamName}>{p.teamName}</Text>
                </View>
                <Text
                  style={[styles.statsValue, { color: theme.colors.success }]}
                >
                  {p.goals}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Top Assists */}
        <View style={styles.bubble}>
          <View style={styles.sectionBubble}>
            <Text style={styles.sectionBubbleText}>Top Assists</Text>
          </View>
          {topAssists.length === 0 ? (
            <Text style={styles.noData}>No assists recorded yet</Text>
          ) : (
            topAssists.map((p, i) => (
              <TouchableOpacity
                key={i}
                style={styles.statsRow}
                onPress={() => {
                  const t = state.teams.find((t) => t.id === p.teamId);
                  if (t)
                    navigation.navigate("PlayerDetail", { player: p, team: t });
                }}
              >
                <Text style={styles.statsRank}>{i + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.statsPlayerName}>{p.name}</Text>
                  <Text style={styles.statsTeamName}>{p.teamName}</Text>
                </View>
                <Text
                  style={[styles.statsValue, { color: theme.colors.accent }]}
                >
                  {p.assists}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>
      </View>
    );
  };

  // ─── TOTW TAB ───
  const [totwSelectedIdx, setTotwSelectedIdx] = useState(null);

  const renderTOTWTab = () => {
    const totw = state.totw;
    const totwEntries = totw?.entries || [];
    const totwWeek = totw?.week || null;
    const totwFormation = totw?.formation || "4-3-3";

    if (totwEntries.length === 0) {
      return (
        <View style={styles.tabContent}>
          <View
            style={[
              styles.bubble,
              { alignItems: "center", paddingVertical: 30 },
            ]}
          >
            <Text style={{ fontSize: 13, color: theme.colors.textTertiary }}>
              Team of the Week will be generated after the first match week.
            </Text>
          </View>
        </View>
      );
    }

    const selectedEntry =
      totwSelectedIdx != null ? totwEntries[totwSelectedIdx] : null;
    const selectedPlayer = selectedEntry
      ? state.teams
          .flatMap((t) => t.players)
          .find((p) => p.id === selectedEntry.playerId)
      : null;
    const selectedTeam = selectedEntry
      ? state.teams.find((t) => t.id === selectedEntry.teamId)
      : null;
    const selectedMatch =
      selectedEntry && totwWeek
        ? state.matches.find(
            (m) =>
              m.week === totwWeek &&
              m.played &&
              (m.homeTeam === selectedEntry.teamId ||
                m.awayTeam === selectedEntry.teamId),
          )
        : null;
    const selectedEvents = selectedMatch
      ? (selectedMatch.events || []).filter(
          (e) => e.type !== "stats" && e.type !== "corners",
        )
      : [];
    const bestRating = Math.max(...totwEntries.map((e) => e.rating));

    return (
      <View style={styles.tabContent}>
        <View style={styles.bubble}>
          {/* Header with week */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 10,
            }}
          >
            <View style={styles.sectionBubble}>
              <Text style={styles.sectionBubbleText}>Team of the Week</Text>
            </View>
            {totwWeek && (
              <View style={{ flexDirection: "row", gap: 6 }}>
                <View
                  style={{
                    backgroundColor: theme.colors.accent + "22",
                    borderRadius: 12,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: theme.colors.accent,
                    }}
                  >
                    Week {totwWeek}
                  </Text>
                </View>
                <View
                  style={{
                    backgroundColor: theme.colors.surface,
                    borderRadius: 12,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderWidth: 1,
                    borderColor: theme.colors.cardBorder,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: theme.colors.textSecondary,
                    }}
                  >
                    {totwFormation}
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Pitch — grid layout matching MatchDetailScreen PitchDisplay */}
          <View style={{ alignItems: "center" }}>
            <View
              style={[
                styles.totwPitch,
                { width: SCREEN_WIDTH - 48, minHeight: 480 },
              ]}
            >
              <View style={styles.totwPitchBg}>
                <View style={styles.totwPitchHalfwayLine} />
                <View style={styles.totwPitchCenterCircle} />
                <View style={[styles.totwPitchPenaltyArea, { top: 0 }]} />
                <View style={[styles.totwPitchPenaltyArea, { bottom: 0 }]} />
                <View style={[styles.totwPitchGoalArea, { top: 0 }]} />
                <View style={[styles.totwPitchGoalArea, { bottom: 0 }]} />
              </View>

              <View style={styles.totwPitchPlayersOverlay}>
                {(() => {
                  // Build row mapping from TOTW entries — exact same logic as MatchDetailScreen PitchDisplay
                  const rowMap = {};
                  totwEntries.forEach((p, i) => {
                    // Derive row from position
                    const pos = p.position;
                    let row;
                    if (pos === "GK") row = 5;
                    else if (pos === "DEF") row = 4;
                    else if (pos === "MID") row = 3;
                    else row = 2; // FWD
                    if (!rowMap[row]) rowMap[row] = [];
                    rowMap[row].push({ entry: p, index: i });
                  });
                  const sortedRows = Object.keys(rowMap).sort((a, b) => b - a);

                  return sortedRows.map((rowKey) => {
                    const items = rowMap[rowKey];
                    return (
                      <View key={`row-${rowKey}`} style={styles.totwGridRow}>
                        {items.map(({ entry, index }) => {
                          const isSelected = totwSelectedIdx === index;
                          const team = state.teams.find(
                            (t) => t.id === entry.teamId,
                          );
                          const player = team?.players?.find(
                            (pl) => pl.id === entry.playerId,
                          );
                          const matchEvts = (
                            state.matches.find(
                              (m) =>
                                m.week === totwWeek &&
                                m.played &&
                                (m.homeTeam === entry.teamId ||
                                  m.awayTeam === entry.teamId),
                            )?.events || []
                          ).filter(
                            (e) => e.type !== "stats" && e.type !== "corners",
                          );

                          return (
                            <View key={index} style={styles.totwGridCell}>
                              <TotwPlayerTile
                                playerData={entry}
                                playerObj={player}
                                teamObj={team}
                                matchEvents={matchEvts}
                                onPress={() =>
                                  setTotwSelectedIdx(isSelected ? null : index)
                                }
                                isSelected={isSelected}
                              />
                            </View>
                          );
                        })}
                      </View>
                    );
                  });
                })()}
              </View>
            </View>
          </View>

          <Text
            style={{
              fontSize: 11,
              color: theme.colors.textTertiary,
              textAlign: "center",
              marginTop: 8,
            }}
          >
            Based on Week {totwWeek || "\u2014"} performances
          </Text>
        </View>

        {/* Detail cards below pitch — uses same PlayerTile + TeamBadge */}
        {selectedEntry && (
          <View style={{ marginTop: 14 }}>
            {/* Player info card with PlayerTile + match stats */}
            <TouchableOpacity
              style={[
                styles.bubble,
                { flexDirection: "row", alignItems: "center", gap: 14 },
              ]}
              activeOpacity={0.7}
              onPress={() => {
                if (selectedPlayer && selectedTeam) {
                  navigation.navigate("PlayerDetail", {
                    player: selectedPlayer,
                    team: selectedTeam,
                  });
                }
              }}
            >
              {/* PlayerTile — same style as pitch */}
              <TotwPlayerTile
                playerData={selectedEntry}
                playerObj={selectedPlayer}
                teamObj={selectedTeam}
                matchEvents={selectedEvents}
                onPress={() => {}}
                isSelected={false}
              />

              {/* Info column */}
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: "700",
                    color: theme.colors.textPrimary,
                  }}
                >
                  {selectedEntry.playerName}
                </Text>
                <Text
                  style={{
                    fontSize: 12,
                    color: theme.colors.textSecondary,
                    marginTop: 2,
                  }}
                >
                  {selectedEntry.position} •{" "}
                  {selectedTeam?.displayName || selectedEntry.teamName}
                </Text>
                {selectedPlayer && (
                  <Text
                    style={{
                      fontSize: 11,
                      color: theme.colors.textTertiary,
                      marginTop: 1,
                    }}
                  >
                    OVR {selectedPlayer.overall} • Age {selectedPlayer.age}
                  </Text>
                )}
                {/* Match stats chips */}
                {selectedEvents.length > 0 && (
                  <View
                    style={{
                      flexDirection: "row",
                      gap: 8,
                      marginTop: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    {(() => {
                      const pEvts = selectedEvents.filter(
                        (e) =>
                          e.playerId === selectedEntry.playerId ||
                          (e.player && e.player === selectedEntry.playerName),
                      );
                      const gls = pEvts.filter((e) => e.type === "goal").length;
                      const ast = selectedEvents.filter(
                        (e) =>
                          e.type === "goal" &&
                          e.assistId === selectedEntry.playerId,
                      ).length;
                      const sv = pEvts.filter((e) => e.type === "save").length;
                      const chips = [
                        {
                          label: "RTG",
                          value: selectedEntry.rating.toFixed(1),
                          color: theme.getRatingColor(selectedEntry.rating),
                        },
                      ];
                      if (gls > 0)
                        chips.push({
                          label: "GLS",
                          value: String(gls),
                          color: theme.colors.success,
                        });
                      if (ast > 0)
                        chips.push({
                          label: "AST",
                          value: String(ast),
                          color: theme.colors.accent,
                        });
                      if (sv > 0)
                        chips.push({
                          label: "SV",
                          value: String(sv),
                          color: "#58a6ff",
                        });
                      return chips.map((c) => (
                        <View key={c.label} style={{ alignItems: "center" }}>
                          <Text
                            style={{
                              fontSize: 16,
                              fontWeight: "800",
                              color: c.color || theme.colors.textPrimary,
                            }}
                          >
                            {c.value}
                          </Text>
                          <Text
                            style={{
                              fontSize: 9,
                              fontWeight: "700",
                              color: theme.colors.textTertiary,
                            }}
                          >
                            {c.label}
                          </Text>
                        </View>
                      ));
                    })()}
                  </View>
                )}
              </View>

              {/* Team badge — real logo */}
              <TeamBadge
                teamName={
                  selectedTeam?.displayName ||
                  selectedTeam?.name ||
                  selectedEntry.teamName
                }
                teamColor={selectedTeam?.teamColor || theme.colors.accent}
                logoUrl={selectedTeam?.teamLogoUrl}
                size={40}
                style={{ borderRadius: 10 }}
              />
            </TouchableOpacity>

            {/* Match card for this player's game */}
            {selectedMatch &&
              (() => {
                const isHome = selectedMatch.homeTeam === selectedEntry.teamId;
                const opponent = state.teams.find(
                  (t) =>
                    t.id ===
                    (isHome ? selectedMatch.awayTeam : selectedMatch.homeTeam),
                );
                const homeTeam = state.teams.find(
                  (t) => t.id === selectedMatch.homeTeam,
                );
                const awayTeamObj = state.teams.find(
                  (t) => t.id === selectedMatch.awayTeam,
                );
                const gf = isHome
                  ? selectedMatch.homeScore
                  : selectedMatch.awayScore;
                const ga = isHome
                  ? selectedMatch.awayScore
                  : selectedMatch.homeScore;
                const result = gf > ga ? "W" : gf < ga ? "L" : "D";
                const resultColor =
                  result === "W"
                    ? theme.colors.win
                    : result === "L"
                      ? theme.colors.loss
                      : theme.colors.draw;

                return (
                  <View
                    style={[
                      styles.bubble,
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        padding: 12,
                      },
                    ]}
                  >
                    {/* Home team logo */}
                    <TeamBadge
                      teamName={
                        homeTeam?.displayName || homeTeam?.name || "Home"
                      }
                      teamColor={homeTeam?.teamColor || theme.colors.accent}
                      logoUrl={homeTeam?.teamLogoUrl}
                      size={32}
                      style={{ borderRadius: 8 }}
                    />

                    {/* Score */}
                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 8,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 22,
                            fontWeight: "800",
                            color: theme.colors.textPrimary,
                          }}
                        >
                          {selectedMatch.homeScore}
                        </Text>
                        <Text
                          style={{
                            fontSize: 16,
                            color: theme.colors.textTertiary,
                          }}
                        >
                          —
                        </Text>
                        <Text
                          style={{
                            fontSize: 22,
                            fontWeight: "800",
                            color: theme.colors.textPrimary,
                          }}
                        >
                          {selectedMatch.awayScore}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 11,
                          color: theme.colors.textSecondary,
                          textAlign: "center",
                          marginTop: 2,
                        }}
                      >
                        Week {selectedMatch.week}
                      </Text>
                    </View>

                    {/* Away team logo */}
                    <TeamBadge
                      teamName={
                        awayTeamObj?.displayName || awayTeamObj?.name || "Away"
                      }
                      teamColor={awayTeamObj?.teamColor || "#f85149"}
                      logoUrl={awayTeamObj?.teamLogoUrl}
                      size={32}
                      style={{ borderRadius: 8 }}
                    />

                    {/* W/L/D */}
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: resultColor,
                        justifyContent: "center",
                        alignItems: "center",
                        marginLeft: 10,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: "#fff",
                        }}
                      >
                        {result}
                      </Text>
                    </View>
                  </View>
                );
              })()}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        {navigation.canGoBack() && (
          <TouchableOpacity
            testID="standings-back"
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
          </TouchableOpacity>
        )}
        <Text style={styles.headerTitle}>
          {state.leagueData?.leagueName || "League"}
        </Text>
        <Text style={styles.headerSubtitle}>
          Season {state.currentSeason} • Week {state.currentWeek}/
          {state.matches.length > 0
            ? Math.max(...state.matches.map((m) => m.week))
            : 38}
        </Text>
        {playerPosition > 0 && (
          <View
            style={[
              styles.posBadge,
              {
                backgroundColor:
                  playerPosition <= 4
                    ? theme.colors.success + "33"
                    : playerPosition >= 18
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
                    playerPosition <= 4
                      ? theme.colors.success
                      : playerPosition >= 18
                        ? theme.colors.error
                        : theme.colors.textSecondary,
                },
              ]}
            >
              {playerPosition}
              {getOrdinal(playerPosition)} Place
            </Text>
          </View>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {renderTabs()}
        {activeTab === "Standings" && renderStandingsTab()}
        {activeTab === "World" && <WorldLeaguesView state={state} initialKey={route?.params?.leagueKey} />}
        {activeTab === "Teams" && renderTeamsTab()}
        {activeTab === "Stats" && renderStatsTab()}
        {activeTab === "TOTW" && renderTOTWTab()}
        <View style={{ height: 30 }} />
      </ScrollView>
    </View>
  );
};

function getOrdinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },

  // Header
  header: {
    paddingTop: 60,
    paddingBottom: 16,
    paddingHorizontal: 20,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
    alignItems: "center",
  },
  backBtn: {
    position: "absolute",
    left: 16,
    top: 52,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surfaceSecondary,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  posBadge: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
  },
  posBadgeText: { fontSize: 15, fontWeight: "800" },

  // Tabs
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

  // Content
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

  // View toggle
  viewToggle: { flexDirection: "row", marginBottom: 12, gap: 4 },
  viewBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: theme.colors.primary,
  },
  viewBtnActive: { backgroundColor: theme.colors.accent + "22" },
  viewBtnText: { fontSize: 12, fontWeight: "700" },

  // Table
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  playerRow: { backgroundColor: theme.colors.accent + "08" },
  posIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 8,
    backgroundColor: theme.colors.textTertiary,
  },
  posText: { fontSize: 11, fontWeight: "800", color: "#fff" },
  colPos: {
    width: 8,
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    textAlign: "center",
  },
  colTeam: { fontSize: 13, fontWeight: "600", color: theme.colors.textPrimary },
  colNum: {
    width: 30,
    fontSize: 12,
    fontWeight: "500",
    color: theme.colors.textSecondary,
    textAlign: "center",
  },
  colPts: {
    width: 32,
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    textAlign: "right",
  },

  // Legend
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, color: theme.colors.textSecondary },

  // League stats
  leagueStatsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  leagueStatCard: {
    flex: 1,
    minWidth: "45%",
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  leagueStatValue: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  leagueStatLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    marginTop: 4,
  },

  // Teams
  teamRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
    borderLeftWidth: 3,
    borderLeftColor: "transparent",
  },
  teamBadgeSmall: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: theme.colors.accent + "22",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
  },
  teamBadgeSmallText: {
    fontSize: 12,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  teamRowName: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  teamRowInfo: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  teamOVRBadge: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  teamOVRText: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },

  // Stats
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  statsRank: {
    width: 20,
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.textTertiary,
    textAlign: "center",
  },
  statsPlayerName: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.textPrimary,
  },
  statsTeamName: {
    fontSize: 11,
    color: theme.colors.textTertiary,
    marginTop: 1,
  },
  statsValue: {
    fontSize: 18,
    fontWeight: "800",
    minWidth: 30,
    textAlign: "right",
  },
  noData: {
    fontSize: 13,
    color: theme.colors.textTertiary,
    textAlign: "center",
    paddingVertical: 20,
  },

  // TOTW — PlayerTile + pitch styles
  totwPitch: {
    position: "relative",
    borderRadius: 0,
    minHeight: 480,
    overflow: "hidden",
  },
  totwPitchBg: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#1a5c2a",
  },
  totwPitchHalfwayLine: {
    position: "absolute",
    top: "50%",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: "rgba(255,255,255,0.3)",
  },
  totwPitchCenterCircle: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
    transform: [{ translateX: -30 }, { translateY: -30 }],
  },
  totwPitchPenaltyArea: {
    position: "absolute",
    left: "20%",
    width: "60%",
    height: "18%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  totwPitchGoalArea: {
    position: "absolute",
    left: "35%",
    width: "30%",
    height: "8%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  totwPitchPlayersOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "column",
  },
  totwGridRow: { flex: 1, flexDirection: "row" },
  totwGridCell: { flex: 1, alignItems: "center", justifyContent: "center" },
  // PlayerTile styles for TOTW
  totwTileWrap: { alignItems: "center", width: 86 },
  totwTileCard: { width: 55, height: 55, position: "relative" },
  totwTileAvatar: {
    width: 55,
    height: 55,
    borderRadius: 27.5,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  totwTileRatingBadge: {
    position: "absolute",
    top: -3,
    right: -9,
    borderRadius: 5,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
    minWidth: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  totwTileRatingText: { fontSize: 9, fontWeight: "800" },
  totwTileMetaRow: {
    marginTop: 3,
    maxWidth: 86,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  totwTileLastName: {
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 12,
    maxWidth: 76,
    textAlign: "center",
  },
  totwPitchIconBubble: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  totwPitchIconBottomRight: { bottom: -3, right: 3 },
  totwPitchIconBottomLeft: { bottom: -3, left: 3 },
  totwPitchIconMiddleLeft: { top: 21, left: 3 },
  totwPitchTeamBadge: {
    position: "absolute",
    bottom: -3,
    right: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
});

// ── TOTW PlayerTile: defined OUTSIDE StandingsScreen so React.memo identity is stable ──
// Custom comparator: only re-render when visually-relevant props change.
// Ignores new object/function references from .find(), .filter(), inline callbacks.
const TotwPlayerTile = React.memo(
  ({ playerData, playerObj, teamObj, matchEvents, onPress, isSelected }) => {
    if (!playerData) return null;
    const pEvts = (matchEvents || []).filter(
      (e) =>
        e.playerId === playerData.playerId ||
        (e.player && e.player === playerData.playerName),
    );
    const goals = pEvts.filter((e) => e.type === "goal").length;
    const assists = (matchEvents || []).filter(
      (e) =>
        e.type === "goal" &&
        (e.assistId === playerData.playerId ||
          (e.assist && e.assist === playerData.playerName)),
    ).length;
    const yel = pEvts.filter((e) => e.type === "yellow_card").length;
    const red = pEvts.filter((e) => e.type === "red_card").length;
    const saves = pEvts.filter((e) => e.type === "save").length;
    const rc = theme.getRatingColor(playerData.rating);
    const teamColor = teamObj?.teamColor || theme.colors.accent;
    const bgText = (hex) => {
      if (!hex) return "#FFF";
      const c = hex.replace("#", "");
      if (c.length < 6) return "#FFF";
      const r = parseInt(c.substring(0, 2), 16),
        g = parseInt(c.substring(2, 4), 16),
        b = parseInt(c.substring(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5 ? "#000" : "#FFF";
    };
    return (
      <TouchableOpacity
        style={styles.totwTileWrap}
        activeOpacity={0.75}
        onPress={onPress}
      >
        <View
          style={[
            styles.totwTileCard,
            isSelected && { transform: [{ scale: 1.08 }] },
          ]}
        >
          <View
            style={[
              styles.totwTileAvatar,
              { borderColor: teamColor, backgroundColor: teamColor + "22" },
            ]}
          >
            <PlayerFace
              name={playerData.playerName}
              faceUrl={playerObj?.playerFaceUrl}
              playerId={playerData.playerId}
              size={51}
              color={teamColor + "30"}
            />
          </View>
          {isSelected && (
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  borderRadius: 27.5,
                  borderWidth: 2.5,
                  borderColor: teamColor,
                },
              ]}
            />
          )}
          <View style={[styles.totwTileRatingBadge, { backgroundColor: rc }]}>
            <Text style={[styles.totwTileRatingText, { color: bgText(rc) }]}>
              {playerData.rating.toFixed(1)}
            </Text>
          </View>
          {goals > 0 &&
            Array.from({ length: Math.min(goals, 2) }).map((_, idx) => (
              <View
                key={`g${idx}`}
                style={[
                  styles.totwPitchIconBubble,
                  styles.totwPitchIconBottomRight,
                  { right: 0 - idx * 8 },
                ]}
              >
                <FontAwesome6 name="soccer-ball" size={12} color="#000" />
              </View>
            ))}
          {goals > 2 && (
            <View
              style={[
                styles.totwPitchIconBubble,
                styles.totwPitchIconBottomRight,
                { right: 0 - 2 * 8 },
              ]}
            >
              <Text style={{ fontSize: 8, fontWeight: "700" }}>
                +{goals - 2}
              </Text>
            </View>
          )}
          {assists > 0 &&
            Array.from({ length: Math.min(assists, 2) }).map((_, idx) => (
              <View
                key={`a${idx}`}
                style={[
                  styles.totwPitchIconBubble,
                  styles.totwPitchIconBottomLeft,
                  { left: 0 - idx * 8 },
                ]}
              >
                <MaterialCommunityIcons
                  name="shoe-cleat"
                  size={12}
                  color="#000"
                  style={{ transform: [{ rotate: "-30deg" }] }}
                />
              </View>
            ))}
          {yel > 0 &&
            Array.from({ length: yel }).map((_, idx) => (
              <View
                key={`yc${idx}`}
                style={[
                  styles.totwPitchIconBubble,
                  styles.totwPitchIconMiddleLeft,
                  { left: -8 - idx * 8 },
                ]}
              >
                <MaterialCommunityIcons
                  name="card"
                  size={11}
                  color="#facc15"
                  style={{ transform: [{ rotate: "90deg" }] }}
                />
              </View>
            ))}
          {red > 0 &&
            Array.from({ length: red }).map((_, idx) => (
              <View
                key={`rc${idx}`}
                style={[
                  styles.totwPitchIconBubble,
                  styles.totwPitchIconMiddleLeft,
                  { left: -8 - (yel + idx) * 8 },
                ]}
              >
                <MaterialCommunityIcons
                  name="card"
                  size={11}
                  color="#ef4444"
                  style={{ transform: [{ rotate: "90deg" }] }}
                />
              </View>
            ))}
          {saves > 0 &&
            Array.from({ length: Math.min(saves, 2) }).map((_, idx) => (
              <View
                key={`s${idx}`}
                style={[
                  styles.totwPitchIconBubble,
                  styles.totwPitchIconBottomRight,
                  { right: 0 - (goals + idx) * 8 },
                ]}
              >
                <Ionicons name="hand-left" size={11} color="#58a6ff" />
              </View>
            ))}
          {saves > 2 && (
            <View
              style={[
                styles.totwPitchIconBubble,
                styles.totwPitchIconBottomRight,
                { right: 0 - (goals + 2) * 8 },
              ]}
            >
              <Text style={{ fontSize: 8, fontWeight: "700" }}>
                +{saves - 2}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.totwTileMetaRow}>
          <Text
            style={[
              styles.totwTileLastName,
              { color: theme.colors.textPrimary },
            ]}
            numberOfLines={1}
          >
            {playerData.playerName
              ? playerData.playerName.split(" ").pop()
              : "?"}
          </Text>
        </View>
      </TouchableOpacity>
    );
  },
  // Custom comparator — only re-render when visually-relevant props change
  (prev, next) => {
    return (
      prev.playerData?.playerId === next.playerData?.playerId &&
      prev.playerData?.rating === next.playerData?.rating &&
      prev.isSelected === next.isSelected &&
      prev.playerObj?.playerFaceUrl === next.playerObj?.playerFaceUrl &&
      prev.teamObj?.teamColor === next.teamObj?.teamColor
    );
  },
);

export default StandingsScreen;
