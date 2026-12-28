import React, { useState, useMemo } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import CompetitionLogo from "../components/CompetitionLogo";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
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
import TeamGlow from "../components/TeamGlow";
import WorldLeaguesView from "../components/WorldLeaguesView";
import { sortStandings } from "../utils/standings";
import { compSeasonStats } from "../utils/careerStats";
import { lastName } from "../utils/playerName";

const TABS = ["World", "Teams", "Stats", "TOTW"];
// A wide screen: Team of the Week's pitch | the picked player's game
const TOTW_LEFT_FLEX = 1.2;

const StandingsScreen = ({ navigation, route }) => {
  // headerTop: status bar / notch + 12 (6 on a phone on its side); width re-measured on rotation
  const { headerTop, compact, split, width: SCREEN_WIDTH } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state } = useGame();
  // "World" (every league, Europe, cups) is the main view; it opens on the manager's league
  const [activeTab, setActiveTab] = useState(TABS.includes(route?.params?.tab) ? route.params.tab : "World");
  const [statKey, setStatKey] = useState("goals");
  const [statScope, setStatScope] = useState("L");

  // The one table order (utils/standings.js) — the Home tab's mini table uses it too
  const sortedLeague = useMemo(() => sortStandings(state.league), [state.league]);

  // (0 until the season's first game: an unplayed table is only in alphabetical order)
  const playerPosition = sortedLeague.some((e) => e.played > 0) ? sortedLeague.findIndex((e) => e.teamId === state.playerTeam) + 1 : 0;
  // Green in a place that leads somewhere (Europe, promotion), red in a relegation place of this league
  const posZone = playerPosition > 0 ? (state.leagueData?.destinations || []).find((x) => playerPosition >= x.position_start && playerPosition <= x.position_end) : null;
  const posTone = !posZone ? null : /releg/i.test(posZone.destination_name || "") ? theme.colors.error : theme.colors.success;


  // ─── Tab Bar ───
  // (a phone on its side: inline in the header row)
  const renderTabs = (inline = false) => (
    <View style={[styles.tabBar, inline && styles.tabBarInline]}>
      {TABS.map((tab) => (
        <TouchableOpacity
          key={tab}
          testID={`standings-tab-${tab}`}
          style={[
            styles.tabButton,
            inline && styles.tabButtonInline,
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

  // ─── TEAMS TAB ───
  const renderTeamsTab = () => {
    const rows = sortedLeague
      .map((entry, i) => {
        const team = state.teams.find((t) => t.id === entry.teamId);
        if (!team) return null;
        const players = team.players || [];
        const best = [...players].sort((a, b) => b.overall - a.overall).slice(0, 16);
        const ovr = best.length ? Math.round(best.reduce((s, p) => s + p.overall, 0) / best.length) : 0;
        const age = players.length ? (players.reduce((s, p) => s + (p.age || 0), 0) / players.length).toFixed(1) : "–";
        return { team, pos: i + 1, ovr, age, squad: players.length, star: best[0] };
      })
      .filter(Boolean);
    const ranked = [...rows].sort((a, b) => b.ovr - a.ovr);
    const strengthRank = (id) => ranked.findIndex((r) => r.team.id === id) + 1;

    return (
      <View style={styles.tabContent}>
        <View style={styles.bubble}>
          <View style={styles.cardHeadRow}>
            <Text style={styles.cardTitle}>Clubs</Text>
            <Text style={styles.cardMeta}>{rows.length} teams · by league position</Text>
          </View>
          <View style={styles.listHead}>
            <Text style={[styles.listHeadText, styles.cRank]}>#</Text>
            <Text style={[styles.listHeadText, { flex: 1 }]}>Club</Text>
            <Text style={[styles.listHeadText, styles.cNum]}>Squad</Text>
            <Text style={[styles.listHeadText, styles.cNum]}>Age</Text>
            <Text style={[styles.listHeadText, styles.cOvr]}>OVR</Text>
          </View>
          {rows.map(({ team, pos, ovr, age, squad, star }, i) => {
            const isPlayer = team.id === state.playerTeam;
            const rc = theme.getRatingColor(ovr / 10);
            return (
              <View key={team.id} style={[styles.listRow, isPlayer && styles.listRowMine, i === rows.length - 1 && { borderBottomWidth: 0 }]}>
                <Text style={[styles.cRank, styles.rankText]}>{pos}</Text>
                <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={28} />
                <View style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
                  <Text style={[styles.rowTitle, isPlayer && { color: theme.colors.accent }]} numberOfLines={1}>
                    {team.displayName || team.name}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {strengthRank(team.id)}
                    {getOrdinal(strengthRank(team.id))} strongest{star ? ` · ★ ${star.name} ${star.overall}` : ""}
                  </Text>
                </View>
                <Text style={[styles.cNum, styles.numText]}>{squad}</Text>
                <Text style={[styles.cNum, styles.numText]}>{age}</Text>
                <View style={[styles.cOvr, styles.ovrPill, { backgroundColor: rc + "22", borderColor: rc + "55" }]}>
                  <Text style={[styles.ovrPillText, { color: rc }]}>{ovr}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  // ─── STATS TAB ───
  const STAT_BOARDS = [
    { key: "goals", label: "Goals", head: "G", color: theme.colors.success },
    { key: "assists", label: "Assists", head: "A", color: theme.colors.accent },
    { key: "rating", label: "Avg rating", head: "Avg", color: theme.colors.gold },
    { key: "cleanSheets", label: "Clean sheets", head: "CS", color: theme.colors.sky || theme.colors.accent },
  ];
  // Which matches the boards count: the league by default (league stats are
  // league stats), the cups and Europe on their own, or every competition
  const STAT_SCOPES = [
    { key: "L", label: "League" },
    { key: "CP", label: "Cups" },
    { key: "E", label: "Europe" },
    { key: "all", label: "All comps" },
  ];
  const renderStatsTab = () => {
    const board = STAT_BOARDS.find((b) => b.key === statKey) || STAT_BOARDS[0];
    const clubs = state.teams.filter((t) => !t.guest);
    // Only the scopes somebody in the league has played in this season
    const kindsPlayed = new Set(clubs.flatMap((t) => (t.players || []).flatMap((p) => (p.compStats?.[state.currentSeason] || []).filter((l) => !l.est && l.ap > 0).map((l) => l.k))));
    const scopes = STAT_SCOPES.filter((sc) => sc.key === "L" || sc.key === "all" || [...sc.key].some((k) => kindsPlayed.has(k)));
    const scope = scopes.find((sc) => sc.key === statScope) || scopes[0];
    const all = clubs.flatMap((t) =>
      (t.players || []).map((p) => {
        const st = compSeasonStats(p, state.currentSeason, scope.key) || {};
        return {
          p,
          team: t,
          apps: st.appearances || 0,
          goals: st.goals || 0,
          assists: st.assists || 0,
          cleanSheets: p.position === "GK" ? st.cleanSheets || 0 : 0,
          rating: st.matchRatingCount ? st.matchRating / st.matchRatingCount : 0,
        };
      }),
    );
    const maxApps = Math.max(0, ...all.map((r) => r.apps));
    const minApps = Math.max(1, Math.round(maxApps * 0.4));
    const list = all
      .filter((r) => (board.key === "rating" ? r.apps >= minApps && r.rating > 0 : r[board.key] > 0))
      .sort((a, b) => b[board.key] - a[board.key] || b.rating - a.rating)
      .slice(0, 15);

    return (
      <View style={styles.tabContent}>
        <View style={styles.scopeRow}>
          {scopes.map((sc) => (
            <TouchableOpacity key={sc.key} testID={`stats-scope-${sc.key}`} style={[styles.scopeBtn, sc.key === scope.key && styles.scopeBtnOn]} onPress={() => setStatScope(sc.key)}>
              <Text style={[styles.scopeText, sc.key === scope.key && styles.scopeTextOn]}>{sc.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.statChips}>
          {STAT_BOARDS.map((b) => (
            <TouchableOpacity key={b.key} testID={`stats-${b.key}`} style={[styles.statChip, b.key === board.key && styles.statChipOn]} onPress={() => setStatKey(b.key)}>
              <Text style={[styles.statChipText, b.key === board.key && { color: theme.colors.accent }]}>{b.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.bubble}>
          <View style={styles.cardHeadRow}>
            <Text style={styles.cardTitle}>{board.label}</Text>
            <Text style={styles.cardMeta}>
              {scope.key === "all" ? "All competitions" : `${scope.label} only`} · Season {state.currentSeason}
              {board.key === "rating" ? ` · min ${minApps} ${minApps === 1 ? "app" : "apps"}` : ""}
            </Text>
          </View>
          <View style={styles.listHead}>
            <Text style={[styles.listHeadText, styles.cRank]}>#</Text>
            <Text style={[styles.listHeadText, { flex: 1 }]}>Player</Text>
            <Text style={[styles.listHeadText, styles.cNum]}>Apps</Text>
            <Text style={[styles.listHeadText, styles.cVal]}>{board.head}</Text>
          </View>
          {list.length === 0 ? (
            <Text style={styles.noData}>Nothing recorded yet this season</Text>
          ) : (
            list.map((r, i) => {
              const mine = r.team.id === state.playerTeam;
              return (
                <TouchableOpacity
                  key={r.p.id}
                  style={[styles.listRow, mine && styles.listRowMine, i === list.length - 1 && { borderBottomWidth: 0 }]}
                  onPress={() => navigation.navigate("PlayerDetail", { player: r.p, team: r.team })}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cRank, styles.rankText, i < 3 && { color: ["#FFD23F", "#C9D2E3", "#D08A4A"][i] }]}>{i + 1}</Text>
                  <PlayerFace name={r.p.name} faceUrl={r.p.playerFaceUrl} playerId={r.p.id} size={30} />
                  <View style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {r.p.name}
                    </Text>
                    <View style={styles.rowSubLine}>
                      <TeamBadge teamName={r.team.name} teamColor={r.team.teamColor} logoUrl={r.team.teamLogoUrl} size={12} />
                      <Text style={[styles.rowSub, mine && { color: theme.colors.accent }]} numberOfLines={1}>
                        {r.team.name} · {r.p.position}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.cNum, styles.numText]}>{r.apps}</Text>
                  <Text style={[styles.cVal, styles.valText, { color: board.color }]}>{board.key === "rating" ? r.rating.toFixed(2) : r[board.key]}</Text>
                </TouchableOpacity>
              );
            })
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

    // The pitch, and the picked player's card + match below it (a wide screen: beside it)
    const pitchEl = (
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
              { width: Math.min((split ? paneWidths(SCREEN_WIDTH, { leftFlex: TOTW_LEFT_FLEX }).left : SCREEN_WIDTH) - 48, 560), minHeight: 480 },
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
                // Attack at the top, goalkeeper at the bottom, as on the tactics board
                const sortedRows = Object.keys(rowMap).sort((a, b) => a - b);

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
                              mine={entry.teamId === state.playerTeam}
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
    );
    const detailEl = selectedEntry ? (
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
    ) : null;

    if (split) {
      return (
        <SplitPanes
          testID="totw-split"
          leftFlex={TOTW_LEFT_FLEX}
          left={
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.tabContent}>{pitchEl}</View>
              <View style={{ height: 30 }} />
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false}>
              {detailEl || (
                <View style={[styles.bubble, { alignItems: "center", paddingVertical: 30 }]} testID="totw-pane-empty">
                  <Text style={{ fontSize: 13, color: theme.colors.textTertiary, textAlign: "center" }}>
                    Tap a player on the pitch to see his game here.
                  </Text>
                </View>
              )}
              <View style={{ height: 30 }} />
            </ScrollView>
          }
        />
      );
    }

    return (
      <View style={styles.tabContent}>
        {pitchEl}

        {/* Detail cards below pitch — uses same PlayerTile + TeamBadge */}
        {detailEl}
      </View>
    );
  };

  const lastWeek = state.matches.length > 0 ? Math.max(...state.matches.map((m) => m.week)) : 38;
  const posColor = posTone || theme.colors.textSecondary;
  const totwSplit = split && activeTab === "TOTW";

  return (
    <View style={styles.container}>
      {/* Header (a phone on its side: one slim row: back · league · season/place · tabs) */}
      {compact ? (
        <View style={[styles.header, styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
          {navigation.canGoBack() && (
            <TouchableOpacity
              testID="standings-back"
              style={[styles.backBtn, styles.backBtnCompact]}
              onPress={() => navigation.goBack()}
            >
              <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          )}
          <View style={styles.titleWrapCompact}>
            <Text style={[styles.headerTitle, styles.headerTitleCompact]} numberOfLines={1}>
              {state.leagueData?.leagueName || "League"}
            </Text>
            <Text style={styles.headerSubCompact} numberOfLines={1}>
              S{state.currentSeason} • Wk {state.currentWeek}/{lastWeek}
              {playerPosition > 0 ? (
                <Text style={{ color: posColor, fontWeight: "800" }}>
                  {" "}• {playerPosition}
                  {getOrdinal(playerPosition)}
                </Text>
              ) : null}
            </Text>
          </View>
          {renderTabs(true)}
        </View>
      ) : (
      <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
        {/* Back sits in the title row (not floating over it), balanced by a spacer so the title stays centred */}
        <View style={styles.headerTitleRow}>
          {navigation.canGoBack() && (
            <TouchableOpacity
              testID="standings-back"
              style={styles.backBtn}
              onPress={() => navigation.goBack()}
            >
              <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          )}
          <Text style={[styles.headerTitle, styles.headerTitleFlex]} numberOfLines={1}>
            {state.leagueData?.leagueName || "League"}
          </Text>
          {navigation.canGoBack() && (
            <View style={[styles.backSpacer, { alignItems: "flex-end", justifyContent: "center" }]}>
              <CompetitionLogo name={state.leagueData?.leagueName} size={34} fallback={null} />
            </View>
          )}
        </View>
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
                  posTone ? posTone + "33" : theme.colors.surface,
              },
            ]}
          >
            <Text
              style={[
                styles.posBadgeText,
                {
                  color:
                    posTone || theme.colors.textSecondary,
                },
              ]}
            >
              {playerPosition}
              {getOrdinal(playerPosition)} Place
            </Text>
          </View>
        )}
      </View>
      )}

      {totwSplit ? (
        // A wide screen: the pitch and the picked player side by side, each scrolling
        <>
          {!compact && renderTabs()}
          {renderTOTWTab()}
        </>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          {!compact && renderTabs()}
          {activeTab === "World" && <WorldLeaguesView state={state} initialKey={route?.params?.leagueKey} initialSection={route?.params?.section} />}
          {activeTab === "Teams" && renderTeamsTab()}
          {activeTab === "Stats" && renderStatsTab()}
          {activeTab === "TOTW" && renderTOTWTab()}
          <View style={{ height: 30 }} />
        </ScrollView>
      )}
    </View>
  );
};

function getOrdinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },

  // Header
  header: {
    paddingBottom: 16,
    paddingHorizontal: 20,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
    alignItems: "center",
  },
  headerTitleRow: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: 8 },
  headerTitleFlex: { flex: 1, minWidth: 0, textAlign: "center" },
  backSpacer: { width: 40, flexShrink: 0 },
  backBtn: {
    flexShrink: 0,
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
  // A phone on its side: the header is one slim row with the tabs in it
  headerCompact: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 0, paddingHorizontal: 12 },
  backBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  titleWrapCompact: { maxWidth: 230, flexShrink: 1 },
  headerTitleCompact: { fontSize: 17 },
  headerSubCompact: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 1 },
  tabBarInline: { flex: 1, alignSelf: "stretch", borderBottomWidth: 0, backgroundColor: "transparent" },
  tabButtonInline: { paddingVertical: 10, justifyContent: "center" },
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

  // Teams / Stats lists
  cardHeadRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 8 },
  cardTitle: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  cardMeta: { fontSize: 11, fontWeight: "600", color: theme.colors.textTertiary },
  listHead: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.primary,
    marginBottom: 2,
  },
  listHeadText: { fontSize: 10, fontWeight: "900", letterSpacing: 0.6, textTransform: "uppercase", color: theme.colors.textTertiary },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  listRowMine: { backgroundColor: theme.colors.accent + "14", borderRadius: 8 },
  cRank: { width: 26, textAlign: "center" },
  cNum: { width: 42, textAlign: "center" },
  cVal: { width: 46, textAlign: "right" },
  cOvr: { width: 42, marginLeft: 4, alignItems: "center", textAlign: "center" },
  rankText: { fontSize: 12, fontWeight: "900", color: theme.colors.textTertiary },
  rowTitle: { fontSize: 13.5, fontWeight: "800", color: theme.colors.textPrimary },
  rowSub: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2, flexShrink: 1 },
  rowSubLine: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  numText: { fontSize: 12, fontWeight: "600", color: theme.colors.textSecondary, fontVariant: ["tabular-nums"] },
  valText: { fontSize: 16, fontWeight: "900", fontVariant: ["tabular-nums"] },
  ovrPill: { paddingVertical: 3, borderRadius: 8, borderWidth: 1 },
  ovrPillText: { fontSize: 13, fontWeight: "900" },
  statChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginHorizontal: 12, marginTop: 10 },
  scopeRow: {
    flexDirection: "row",
    marginHorizontal: 12,
    marginTop: 14,
    padding: 3,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  scopeBtn: { flex: 1, alignItems: "center", paddingVertical: 7, borderRadius: 9 },
  scopeBtnOn: { backgroundColor: theme.colors.accent },
  scopeText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },
  scopeTextOn: { color: "#FFFFFF" },
  statChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  statChipOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accent + "1F" },
  statChipText: { fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary },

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
  ({ playerData, playerObj, teamObj, matchEvents, onPress, isSelected, mine }) => {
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
          {/* Your own players stand out with a soft glow in your club's colour */}
          {mine && <TeamGlow color={teamColor} size={55} testID="totw-mine-glow" />}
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
              ? lastName(playerData.playerName)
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
      prev.mine === next.mine &&
      prev.playerObj?.playerFaceUrl === next.playerObj?.playerFaceUrl &&
      prev.teamObj?.teamColor === next.teamObj?.teamColor
    );
  },
);

export default StandingsScreen;
