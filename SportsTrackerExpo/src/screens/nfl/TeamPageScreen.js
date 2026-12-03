import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  RefreshControl,
  Dimensions,
  PanResponder,
} from "react-native";
import { Image } from "expo-image";
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Rect,
} from "react-native-svg";
import { useTheme } from "../../context/ThemeContext";
import { NFLService } from "../../services/NFLService";

const { width } = Dimensions.get("window");
const STAT_CHIP_COLS = 3;
const STAT_CHIP_GAP = 8;
const STAT_CHIP_W =
  (width - 2 * 12 - 2 * 14 - STAT_CHIP_GAP * (STAT_CHIP_COLS - 1)) /
  STAT_CHIP_COLS;
const TOP3_CARD_COLS = 2;
const TOP3_CARD_GAP = 10;
const TOP3_CARD_W =
  (width - 2 * 12 - TOP3_CARD_GAP * (TOP3_CARD_COLS - 1)) / TOP3_CARD_COLS;
const FILTER_PANEL_H = 34;

const TABS = ["Team", "Matches", "Stats", "Roster"];

const TEAM_ID_TO_ABBR = {
  1: "ATL",
  2: "BUF",
  3: "CHI",
  4: "CIN",
  5: "CLE",
  6: "DAL",
  7: "DEN",
  8: "DET",
  9: "GB",
  10: "TEN",
  11: "IND",
  12: "KC",
  13: "LV",
  14: "LAR",
  15: "MIA",
  16: "MIN",
  17: "NE",
  18: "NO",
  19: "NYG",
  20: "NYJ",
  21: "PHI",
  22: "ARI",
  23: "PIT",
  24: "LAC",
  25: "SF",
  26: "SEA",
  27: "TB",
  28: "WAS",
  29: "CAR",
  30: "JAX",
  33: "BAL",
  34: "HOU",
};

const ABBR_TO_ID = Object.fromEntries(
  Object.entries(TEAM_ID_TO_ABBR).map(([id, abbr]) => [abbr, id]),
);

const normalizeAbbr = (abbr) => {
  if (!abbr) return null;
  return String(abbr).toUpperCase();
};

const resolveTeamInput = (params) => {
  const raw = params?.teamId ?? params?.team ?? null;
  const teamObj =
    params?.team && typeof params.team === "object" ? params.team : null;

  let id = null;
  let abbreviation = null;
  let displayName = null;

  if (teamObj) {
    id = teamObj.id != null ? String(teamObj.id) : null;
    abbreviation = teamObj.abbreviation
      ? normalizeAbbr(teamObj.abbreviation)
      : null;
    displayName = teamObj.displayName || teamObj.name || null;
  }

  if (raw != null && typeof raw === "object") {
    id = id || (raw.id != null ? String(raw.id) : null);
    abbreviation =
      abbreviation ||
      (raw.abbreviation ? normalizeAbbr(raw.abbreviation) : null);
    displayName = displayName || raw.displayName || raw.name || null;
  } else if (raw != null) {
    const token = String(raw);
    if (/^\d+$/.test(token)) {
      id = id || token;
      abbreviation = abbreviation || TEAM_ID_TO_ABBR[token] || null;
    } else {
      abbreviation = abbreviation || normalizeAbbr(token);
    }
  }

  const resolvedId = id || (abbreviation ? ABBR_TO_ID[abbreviation] : null);

  return {
    id: resolvedId,
    abbreviation,
    displayName,
    endpointId: resolvedId || abbreviation,
  };
};

const getTextOnColor = (hex) => {
  if (!hex) return "#FFFFFF";
  const c = String(hex).replace("#", "");
  if (c.length < 6) return "#FFFFFF";
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.5 ? "#000000" : "#FFFFFF";
};

const formatDate = (dateStr) => {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return String(dateStr);
  }
};

const formatTime = (dateStr) => {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return "";
  }
};

const getTodayDateStr = () => {
  try {
    const now = new Date();
    const localToday = now.toLocaleDateString("en-CA");
    if (now.getHours() < 2) {
      const prev = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      return prev.toLocaleDateString("en-CA");
    }
    return localToday;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

const gameToLocalDateStr = (gameDate) => {
  if (!gameDate) return "";
  try {
    return new Date(gameDate).toLocaleDateString("en-CA");
  } catch {
    return String(gameDate).slice(0, 10);
  }
};

const getGameLabel = (game) => {
  const type = Number(game?.gameType || 2);
  if (type === 1) return "Preseason";
  if (type === 3) return "Playoffs";
  return null;
};

const toTitleWords = (value) =>
  String(value || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");

const toFinite = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const extractAthleteId = (ref) => {
  const m = String(ref || "").match(/athletes\/(\d+)/);
  return m ? m[1] : null;
};

const passesValueFilter = (value, minValue, comparator) => {
  const v = Number(value);
  const threshold = Number(minValue);
  if (!Number.isFinite(v) || !Number.isFinite(threshold)) return false;
  return comparator === "<=" ? v <= threshold : v >= threshold;
};

const buildLeaderCards = (categories, rosterIndex, filters) => {
  const selectedPosition = String(filters?.position || "ALL").toUpperCase();
  const minValue = Number(filters?.minValue || 0);
  const comparator = filters?.comparator === "<=" ? "<=" : ">=";

  return (Array.isArray(categories) ? categories : [])
    .map((cat) => {
      const leaders = (cat?.leaders || [])
        .map((leader) => {
          const playerId = extractAthleteId(leader?.athlete?.$ref);
          const meta = playerId ? rosterIndex[playerId] : null;
          if (!meta) return null;
          return {
            playerId,
            firstName: meta.firstName,
            lastName: meta.lastName,
            fullName: meta.fullName,
            headshot: meta.headshot,
            positionCode: meta.positionCode,
            value: leader?.displayValue ?? String(leader?.value ?? ""),
            numericValue: toFinite(leader?.value, 0),
          };
        })
        .filter(Boolean)
        .filter((p) => {
          if (selectedPosition !== "ALL" && p.positionCode !== selectedPosition)
            return false;
          return passesValueFilter(p.numericValue, minValue, comparator);
        })
        .sort((a, b) => b.numericValue - a.numericValue);

      if (!leaders.length) return null;

      return {
        key: cat?.name || "stat",
        label: cat?.displayName || toTitleWords(cat?.name),
        leaders,
      };
    })
    .filter(Boolean);
};

const StatBubble = ({ title, rows, expanded, onToggle, teamColor, theme }) => {
  const visibleRows = expanded ? rows : rows.slice(0, 5);
  return (
    <TouchableOpacity
      style={[sbStyles.bubble, { backgroundColor: theme.surface }]}
      onPress={onToggle}
      activeOpacity={0.85}
    >
      <View style={sbStyles.bubbleHeader}>
        <Text
          allowFontScaling={false}
          style={[sbStyles.bubbleTitle, { color: theme.text }]}
        >
          {title}
        </Text>
        <View style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}>
          <Text style={[sbStyles.bubbleChevron, { color: theme.text }]}>›</Text>
        </View>
      </View>
      <View>
        {visibleRows.map(({ key, label, value, pct }) => (
          <View key={key} style={sbStyles.statRow}>
            <Text
              allowFontScaling={false}
              style={[sbStyles.statRowLabel, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {label}
            </Text>
            <View style={sbStyles.statRowRight}>
              <Text
                allowFontScaling={false}
                style={[sbStyles.statRowValue, { color: theme.text }]}
              >
                {value}
              </Text>
              <View
                style={[
                  sbStyles.statBarTrack,
                  { backgroundColor: theme.border },
                ]}
              >
                <View
                  style={[
                    sbStyles.statBarFill,
                    {
                      width: `${Math.round(pct * 100)}%`,
                      backgroundColor: teamColor,
                    },
                  ]}
                />
              </View>
            </View>
          </View>
        ))}
        {!expanded && rows.length > 5 && (
          <Text
            allowFontScaling={false}
            style={[sbStyles.showMore, { color: theme.textSecondary }]}
          >
            +{rows.length - 5} more ›
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
};

const sbStyles = StyleSheet.create({
  bubble: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 0,
  },
  bubbleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  bubbleTitle: { fontSize: 14, fontWeight: "800", letterSpacing: 0.3 },
  bubbleChevron: { fontSize: 20, lineHeight: 22 },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  statRowLabel: { flex: 1, fontSize: 12, fontWeight: "500", paddingRight: 8 },
  statRowRight: { alignItems: "flex-end", gap: 4 },
  statRowValue: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    minWidth: 40,
  },
  statBarTrack: { width: 64, height: 3, borderRadius: 2, overflow: "hidden" },
  statBarFill: { height: "100%", borderRadius: 2, minWidth: 2 },
  showMore: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "right",
    marginTop: 2,
  },
});

const RosterPlayerRow = ({
  player,
  teamColor,
  theme,
  navigation,
  sport,
  teamId,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [headshotError, setHeadshotError] = useState(false);
  const personId = player.person?.id;
  const headshotUrl =
    player.headshot ||
    (personId
      ? `https://a.espncdn.com/i/headshots/nfl/players/full/${personId}.png`
      : null);

  const statEntries = Object.entries(player.stats || {}).filter(
    ([, v]) => v?.value != null,
  );

  const rankTextColor = getTextOnColor(teamColor);
  const statusColor =
    player.status?.description === "Active" ? theme.success : theme.error;

  return (
    <View style={[rStyles.playerBubble, { backgroundColor: theme.surface }]}>
      <TouchableOpacity
        style={rStyles.playerRow}
        onPress={() => setExpanded((v) => !v)}
        activeOpacity={0.75}
      >
        {headshotUrl && !headshotError ? (
          <Image
            cachePolicy="memory-disk"
            source={{ uri: headshotUrl }}
            style={[
              rStyles.headshot,
              { backgroundColor: teamColor + "66", borderColor: teamColor },
            ]}
            onError={() => setHeadshotError(true)}
          />
        ) : (
          <View
            style={[
              rStyles.headshot,
              rStyles.headshotPlaceholder,
              { backgroundColor: teamColor + "33" },
            ]}
          />
        )}

        <View style={rStyles.nameBlock}>
          <Text
            allowFontScaling={false}
            style={[rStyles.playerName, { color: theme.text }]}
            numberOfLines={1}
          >
            {player.person?.fullName || ""}
          </Text>
          <Text
            allowFontScaling={false}
            style={[rStyles.playerMeta, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            {player.position?.name || ""} • #{player.jerseyNumber || ""}
          </Text>
        </View>

        <Text
          allowFontScaling={false}
          style={[rStyles.statusText, { color: statusColor }]}
          numberOfLines={2}
        >
          {player.status?.description || ""}
        </Text>

        <View style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}>
          <Text style={[rStyles.chevron, { color: theme.textSecondary }]}>
            ›
          </Text>
        </View>
      </TouchableOpacity>

      {expanded &&
        (statEntries.length === 0 ? (
          <View style={rStyles.noStats}>
            <Text style={[rStyles.noStatsText, { color: theme.textSecondary }]}>
              No stats available
            </Text>
          </View>
        ) : (
          <View style={rStyles.statsDropdown}>
            <View style={rStyles.statsGrid}>
              {statEntries.map(([label, info]) => (
                <View
                  key={label}
                  style={[
                    rStyles.statChip,
                    { backgroundColor: theme.background },
                  ]}
                >
                  {info.rank != null && (
                    <View
                      style={[
                        rStyles.rankBadge,
                        { backgroundColor: teamColor },
                      ]}
                    >
                      <Text
                        allowFontScaling={false}
                        style={[rStyles.rankText, { color: rankTextColor }]}
                      >
                        #{info.rank}
                      </Text>
                    </View>
                  )}
                  <Text
                    allowFontScaling={false}
                    style={[rStyles.chipValue, { color: theme.text }]}
                  >
                    {info.value}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[rStyles.chipLabel, { color: theme.textSecondary }]}
                    numberOfLines={2}
                  >
                    {info?.label || label}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ))}

      {expanded && (
        <View style={[rStyles.playerFooter, { borderTopColor: theme.border }]}>
          <TouchableOpacity
            style={[
              rStyles.goToPlayerBtn,
              { borderColor: teamColor, backgroundColor: teamColor + "18" },
            ]}
            onPress={() =>
              navigation.navigate("PlayerPage", {
                playerId: personId,
                playerName: player.person?.fullName,
                teamId,
                sport,
              })
            }
            activeOpacity={0.75}
          >
            <Text
              allowFontScaling={false}
              style={[rStyles.goToPlayerBtnText, { color: teamColor }]}
            >
              View Player
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const rStyles = StyleSheet.create({
  playerBubble: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: "visible",
  },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  headshot: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(128,128,128,0.1)",
    borderWidth: 1,
  },
  headshotPlaceholder: { borderRadius: 23 },
  nameBlock: { flex: 1 },
  playerName: { fontSize: 14, fontWeight: "700", marginBottom: 2 },
  playerMeta: { fontSize: 12 },
  statusText: { fontSize: 12, textAlign: "right", maxWidth: 80 },
  chevron: { fontSize: 22, lineHeight: 26, paddingLeft: 4 },
  statsDropdown: {
    paddingHorizontal: 12,
    paddingBottom: 14,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(128,128,128,0.2)",
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingTop: 6,
  },
  statChip: {
    width: STAT_CHIP_W,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
    position: "relative",
    overflow: "visible",
    marginBottom: 8,
  },
  rankBadge: {
    position: "absolute",
    top: -8,
    right: -8,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1,
  },
  rankText: { fontSize: 9, fontWeight: "700" },
  chipValue: { fontSize: 15, fontWeight: "800", marginBottom: 4, textAlign: "center" },
  chipLabel: { fontSize: 10, fontWeight: "500", textAlign: "center" },
  noStats: { paddingHorizontal: 16, paddingBottom: 14, paddingTop: 6 },
  noStatsText: { fontSize: 13 },
  posSection: {},
  posSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 12,
    marginTop: 14,
    marginBottom: 2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  posSectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  posSectionCount: {
    fontSize: 12,
    fontWeight: "800",
  },
  playerFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
  },
  goToPlayerBtn: {
    minWidth: 140,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  goToPlayerBtnText: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.2,
    textTransform: "uppercase",
  },
});

const MinValueSlider = ({ value, min, max, onChange, theme, teamColor }) => {
  const [trackW, setTrackW] = useState(0);
  const ratio =
    max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const knobLeft = ratio * trackW;

  const updateFromX = useCallback(
    (x) => {
      if (!trackW || max <= min) return;
      const clamped = Math.max(0, Math.min(trackW, x));
      const next = Math.round(min + (clamped / trackW) * (max - min));
      onChange(next);
    },
    [trackW, max, min, onChange],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => updateFromX(evt.nativeEvent.locationX),
        onPanResponderMove: (evt) => updateFromX(evt.nativeEvent.locationX),
      }),
    [updateFromX],
  );

  return (
    <View style={topStyles.sliderRow}>
      <View
        style={topStyles.sliderTrackWrap}
        onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
        {...panResponder.panHandlers}
      >
        <View
          style={[topStyles.sliderTrack, { backgroundColor: theme.border }]}
        />
        <View
          style={[
            topStyles.sliderFill,
            { width: knobLeft, backgroundColor: teamColor },
          ]}
        />
        <View
          style={[
            topStyles.sliderKnob,
            {
              left: knobLeft - 8,
              borderColor: teamColor,
              backgroundColor: theme.surface,
            },
          ]}
        />
      </View>
      <Text style={[topStyles.sliderValue, { color: theme.text }]}>
        {value}
      </Text>
    </View>
  );
};

const TopFilters = ({
  theme,
  teamColor,
  positionOptions,
  selectedPosition,
  onSelectPosition,
  showPositionPanel,
  setShowPositionPanel,
  minValue,
  onChangeMinValue,
  maxValue,
  comparator,
  onChangeComparator,
  showValuePanel,
  setShowValuePanel,
}) => {
  return (
    <View style={topStyles.filtersWrap}>
      <View style={topStyles.filtersBtnRow}>
        <TouchableOpacity
          style={[
            topStyles.filterMainBtn,
            {
              borderColor: teamColor,
              backgroundColor: showPositionPanel
                ? teamColor + "22"
                : "transparent",
            },
          ]}
          onPress={() => setShowPositionPanel((v) => !v)}
        >
          <Text style={[topStyles.filterMainBtnText, { color: theme.text }]}>
            Position
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            topStyles.filterMainBtn,
            {
              borderColor: teamColor,
              backgroundColor: showValuePanel
                ? teamColor + "22"
                : "transparent",
            },
          ]}
          onPress={() => setShowValuePanel((v) => !v)}
        >
          <Text style={[topStyles.filterMainBtnText, { color: theme.text }]}>
            Min Value
          </Text>
        </TouchableOpacity>
      </View>

      {showPositionPanel && (
        <View style={topStyles.filterPanel}>
          <View style={topStyles.pillsWrap}>
            {positionOptions.map((pos) => {
              const active = selectedPosition === pos;
              return (
                <TouchableOpacity
                  key={pos}
                  onPress={() => onSelectPosition(pos)}
                  style={[
                    topStyles.pill,
                    {
                      borderColor: teamColor,
                      backgroundColor: active ? teamColor : "transparent",
                    },
                  ]}
                >
                  <Text
                    style={[
                      topStyles.pillText,
                      {
                        color: active ? getTextOnColor(teamColor) : theme.text,
                      },
                    ]}
                  >
                    {pos}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {showValuePanel && (
        <View style={topStyles.filterPanel}>
          <View style={topStyles.compRow}>
            {[">=", "<="].map((op) => {
              const active = comparator === op;
              return (
                <TouchableOpacity
                  key={op}
                  onPress={() => onChangeComparator(op)}
                  style={[
                    topStyles.compBtn,
                    {
                      borderColor: teamColor,
                      backgroundColor: active ? teamColor : "transparent",
                    },
                  ]}
                >
                  <Text
                    style={[
                      topStyles.compBtnText,
                      {
                        color: active ? getTextOnColor(teamColor) : theme.text,
                      },
                    ]}
                  >
                    {op}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <MinValueSlider
            value={minValue}
            min={0}
            max={Math.max(0, maxValue)}
            onChange={onChangeMinValue}
            theme={theme}
            teamColor={teamColor}
          />
        </View>
      )}
    </View>
  );
};

const TopThreeCard = ({ card, theme, teamColor }) => {
  const [headshotError, setHeadshotError] = useState(false);
  const first = card?.leaders?.[0] || null;
  const firstLabelFirst = String(first?.firstName || "").trim() || "Unknown";
  const firstLabelLast =
    String(first?.lastName || "").trim() ||
    String(first?.fullName || "")
      .trim()
      .split(/\s+/)
      .slice(1)
      .join(" ") ||
    "Player";

  return (
    <View style={[topStyles.card, { backgroundColor: theme.surface }]}>
      <Text
        allowFontScaling={false}
        style={[topStyles.cardLabel, { color: theme.text }]}
        numberOfLines={1}
      >
        {card?.label || "Stat"}
      </Text>

      {first ? (
        <View style={topStyles.firstCol}>
          <View style={topStyles.firstHeadshotWrap}>
            {first.headshot && !headshotError ? (
              <Image
                cachePolicy="memory-disk"
                source={{ uri: first.headshot }}
                style={[
                  topStyles.firstHeadshot,
                  {
                    backgroundColor: teamColor + "33",
                    borderColor: teamColor,
                  },
                ]}
                onError={() => setHeadshotError(true)}
              />
            ) : (
              <View
                style={[
                  topStyles.firstHeadshot,
                  topStyles.firstHeadshotFallback,
                  { backgroundColor: teamColor + "22", borderColor: teamColor },
                ]}
              >
                <Text style={[topStyles.firstInitial, { color: teamColor }]}>
                  {firstLabelLast.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            {!!first.positionCode && (
              <View
                style={[
                  topStyles.positionBadge,
                  { backgroundColor: teamColor, borderColor: theme.surface },
                ]}
              >
                <Text
                  style={[
                    topStyles.positionBadgeText,
                    { color: getTextOnColor(teamColor) },
                  ]}
                >
                  {first.positionCode}
                </Text>
              </View>
            )}
          </View>

          <Text
            allowFontScaling={false}
            style={[topStyles.firstName, { color: theme.text }]}
            numberOfLines={1}
          >
            {firstLabelFirst}
          </Text>
          <Text
            allowFontScaling={false}
            style={[topStyles.lastName, { color: theme.text }]}
            numberOfLines={1}
          >
            {firstLabelLast}
          </Text>
          <Text
            allowFontScaling={false}
            style={[topStyles.firstValue, { color: teamColor }]}
            numberOfLines={1}
          >
            {first.value}
          </Text>
        </View>
      ) : null}

      {card.leaders.length > 1 && (
        <>
          <View
            style={[topStyles.divider, { backgroundColor: theme.border }]}
          />
          {card.leaders.slice(1, 3).map((leader, idx) => (
            <View
              key={`${card.key}-${leader.playerId || idx}`}
              style={topStyles.rankRow}
            >
              <Text
                allowFontScaling={false}
                style={[topStyles.rankName, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {`${idx + 2}. ${leader.firstName ? `${leader.firstName.charAt(0)}. ` : ""}${leader.lastName || leader.fullName || ""}`}
              </Text>
              <Text
                allowFontScaling={false}
                style={[topStyles.rankValue, { color: theme.text }]}
                numberOfLines={1}
              >
                {leader.value}
              </Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
};

const TopThreeSection = ({
  title,
  cards,
  theme,
  teamColor,
  expanded,
  onToggle,
}) => {
  if (!cards.length) return null;
  return (
    <View style={topStyles.sectionWrap}>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={onToggle}
        style={topStyles.sectionHeaderBtn}
      >
        <View style={[topStyles.sectionLine, { backgroundColor: teamColor }]} />
        <Text
          allowFontScaling={false}
          style={[topStyles.sectionTitle, { color: teamColor }]}
        >
          {title}
        </Text>
        <View style={[topStyles.sectionLine, { backgroundColor: teamColor }]} />
        <Text style={[topStyles.sectionChevron, { color: theme.text }]}>
          {expanded ? "▲" : "▼"}
        </Text>
      </TouchableOpacity>

      {expanded && (
        <View style={topStyles.grid}>
          {cards.map((card) => (
            <TopThreeCard
              key={card.key}
              card={card}
              theme={theme}
              teamColor={teamColor}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const topStyles = StyleSheet.create({
  filtersWrap: {
    marginBottom: 2,
    gap: 8,
  },
  filtersBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterMainBtn: {
    flex: 1,
    height: FILTER_PANEL_H,
    borderWidth: 1,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  filterMainBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },
  filterPanel: {
    borderRadius: 10,
    padding: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(128,128,128,0.3)",
  },
  pillsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  pillText: { fontSize: 11, fontWeight: "700" },
  compRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  compBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  compBtnText: { fontSize: 11, fontWeight: "700" },
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sliderTrackWrap: {
    flex: 1,
    height: 22,
    justifyContent: "center",
  },
  sliderTrack: {
    height: 4,
    borderRadius: 3,
  },
  sliderFill: {
    position: "absolute",
    left: 0,
    height: 4,
    borderRadius: 3,
  },
  sliderKnob: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  sliderValue: {
    width: 40,
    textAlign: "right",
    fontSize: 12,
    fontWeight: "700",
  },
  sectionWrap: {
    gap: 10,
  },
  sectionHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 2,
  },
  sectionLine: {
    flex: 1,
    height: 2,
    borderRadius: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    minWidth: 74,
    textAlign: "center",
  },
  sectionChevron: {
    fontSize: 14,
    fontWeight: "700",
    width: 14,
    textAlign: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: TOP3_CARD_GAP,
  },
  card: {
    width: TOP3_CARD_W,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: 196,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.3,
    marginBottom: 10,
    textAlign: "center",
  },
  firstCol: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  firstHeadshotWrap: { position: "relative", marginBottom: 8 },
  firstHeadshot: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
  },
  firstHeadshotFallback: {
    justifyContent: "center",
    alignItems: "center",
  },
  positionBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    borderRadius: 8,
    borderWidth: 1,
    minWidth: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  positionBadgeText: {
    fontSize: 8,
    fontWeight: "800",
    lineHeight: 10,
  },
  firstInitial: { fontSize: 16, fontWeight: "800" },
  firstName: {
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 14,
    textAlign: "center",
  },
  lastName: {
    fontSize: 14,
    fontWeight: "800",
    lineHeight: 16,
    textAlign: "center",
  },
  firstValue: {
    fontSize: 20,
    fontWeight: "800",
    marginTop: 5,
    textAlign: "center",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 4,
    marginTop: 10,
  },
  rankRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
  },
  rankName: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    paddingRight: 8,
  },
  rankValue: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    minWidth: 28,
  },
});

const TeamTab = ({ teamData, teamColor, theme }) => {
  const record = teamData?.record || null;
  const totalStats = record?.total || {};
  const homeStats = record?.home || {};
  const roadStats = record?.road || {};
  const divisionRows = teamData?.divisionStandings || [];
  const divisionName = teamData?.divisionName || "Division";
  const thisTeamRow =
    divisionRows.find((row) => row.isThisTeam) || divisionRows[0] || null;

  const thisTeamStreak = String(thisTeamRow?.streak || "");
  const thisTeamStreakColor = thisTeamStreak.startsWith("W")
    ? theme.success || "#4CAF50"
    : thisTeamStreak.startsWith("L")
      ? theme.error || "#E53935"
      : theme.textSecondary;

  const thisTeamDiff = Number(thisTeamRow?.differential);
  const thisTeamDiffStr = Number.isFinite(thisTeamDiff)
    ? thisTeamDiff > 0
      ? `+${thisTeamDiff}`
      : String(thisTeamDiff)
    : "-";
  const thisTeamDiffColor = Number.isFinite(thisTeamDiff)
    ? thisTeamDiff > 0
      ? theme.success || "#4CAF50"
      : thisTeamDiff < 0
        ? theme.error || "#E53935"
        : theme.textSecondary
    : theme.textSecondary;

  const fmtNum = (v, fallback = "-") => {
    const n = Number(v);
    return Number.isFinite(n) ? String(n) : fallback;
  };

  const toPct = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(1, n));
  };

  const fmtPct = (v) => `${(toPct(v) * 100).toFixed(1)}%`;

  const recordStr = (stats) => {
    const w = stats?.wins;
    const l = stats?.losses;
    const t = stats?.ties;
    if (w == null && l == null) return "-";
    return Number(t) > 0
      ? `${fmtNum(w)}-${fmtNum(l)}-${fmtNum(t)}`
      : `${fmtNum(w)}-${fmtNum(l)}`;
  };

  const streakRaw = String(totalStats?.streak ?? "");
  const streakValue = streakRaw || "-";
  const streakColor = streakRaw.startsWith("W")
    ? theme.success || "#4CAF50"
    : streakRaw.startsWith("L")
      ? theme.error || "#E53935"
      : theme.textSecondary;

  const diff = Number(totalStats?.differential);
  const diffStr = Number.isFinite(diff)
    ? diff > 0
      ? `+${diff}`
      : String(diff)
    : "-";
  const diffColor = Number.isFinite(diff)
    ? diff > 0
      ? theme.success || "#4CAF50"
      : diff < 0
        ? theme.error || "#E53935"
        : theme.textSecondary
    : theme.textSecondary;

  const snapshotItems = [
    { label: "Record", value: recordStr(totalStats) },
    { label: "Win %", value: fmtPct(totalStats?.winPercent) },
    { label: "Points For", value: fmtNum(totalStats?.pointsFor) },
    { label: "Points Against", value: fmtNum(totalStats?.pointsAgainst) },
    { label: "Point Diff", value: diffStr },
    { label: "Streak", value: streakValue },
    { label: "Division Rank", value: fmtNum(teamData?.divisionRank) },
    { label: "Conference Rank", value: fmtNum(teamData?.conferenceRank) },
    { label: "League Rank", value: fmtNum(teamData?.leagueRank) },
    { label: "Playoff Seed", value: fmtNum(totalStats?.playoffSeed) },
  ];

  if (String(teamData?.clinchIndicator || "").trim()) {
    snapshotItems.push({
      label: "Clinch",
      value: String(teamData?.clinchIndicator || "").toUpperCase(),
    });
  }

  const gamesPlayed = Math.max(1, Number(totalStats?.gamesPlayed) || 1);
  const pfPerGame = Number(totalStats?.pointsFor) / gamesPlayed;
  const paPerGame = Number(totalStats?.pointsAgainst) / gamesPlayed;

  const comparisonRows = [
    {
      key: "Win %",
      value: toPct(totalStats?.winPercent),
      display: fmtPct(totalStats?.winPercent),
    },
    {
      key: "Points / Game",
      value: Math.max(0, Math.min(1, pfPerGame / 40)),
      display: Number.isFinite(pfPerGame) ? pfPerGame.toFixed(1) : "-",
    },
    {
      key: "Points Allowed / Game",
      value: Math.max(0, Math.min(1, paPerGame / 40)),
      display: Number.isFinite(paPerGame) ? paPerGame.toFixed(1) : "-",
    },
    {
      key: "Point Diff / Game",
      value: Math.max(
        0,
        Math.min(1, (Number(totalStats?.differential) / gamesPlayed + 20) / 40),
      ),
      display: Number.isFinite(Number(totalStats?.differential))
        ? (Number(totalStats?.differential) / gamesPlayed).toFixed(1)
        : "-",
    },
  ];

  const splitRates = [
    {
      key: "Home",
      value: toPct(homeStats?.winPercent),
      label: recordStr(homeStats),
    },
    {
      key: "Road",
      value: toPct(roadStats?.winPercent),
      label: recordStr(roadStats),
    },
    {
      key: "Division",
      value: toPct(totalStats?.divisionWinPercent),
      label: `${fmtNum(totalStats?.divisionWins)}-${fmtNum(totalStats?.divisionLosses)}`,
    },
  ];

  return (
    <View
      style={{
        paddingHorizontal: 12,
        paddingTop: 8,
        paddingBottom: 24,
        gap: 12,
      }}
    >
      {!!thisTeamRow && (
        <View style={[ttStyles.bubble, { backgroundColor: theme.surface }]}>
          <Text
            allowFontScaling={false}
            style={[ttStyles.sectionTitle, { color: teamColor }]}
          >
            {divisionName}
          </Text>

          <View style={ttStyles.standingHeaderRow}>
            <Text
              style={[
                ttStyles.colTeam,
                ttStyles.colHeader,
                { color: theme.textSecondary },
              ]}
            >
              Team
            </Text>
            <Text
              style={[
                ttStyles.colStat,
                ttStyles.colHeader,
                { color: theme.textSecondary },
              ]}
            >
              W
            </Text>
            <Text
              style={[
                ttStyles.colStat,
                ttStyles.colHeader,
                { color: theme.textSecondary },
              ]}
            >
              L
            </Text>
            <Text
              style={[
                ttStyles.colStat,
                ttStyles.colHeader,
                { color: theme.textSecondary },
              ]}
            >
              T
            </Text>
            <Text
              style={[
                ttStyles.colStat,
                ttStyles.colHeader,
                { color: theme.textSecondary },
              ]}
            >
              Rank
            </Text>
          </View>

          <View
            style={[
              ttStyles.standingRow,
              { backgroundColor: teamColor + "18" },
            ]}
          >
            <View style={ttStyles.standingRowInner}>
              <Text
                allowFontScaling={false}
                style={[
                  ttStyles.colTeam,
                  { color: teamColor, fontWeight: "700" },
                ]}
                numberOfLines={1}
              >
                {thisTeamRow.name ?? ""}
              </Text>
              <Text
                allowFontScaling={false}
                style={[
                  ttStyles.colStat,
                  { color: teamColor, fontWeight: "700" },
                ]}
              >
                {thisTeamRow.wins ?? "-"}
              </Text>
              <Text
                allowFontScaling={false}
                style={[
                  ttStyles.colStat,
                  { color: teamColor, fontWeight: "700" },
                ]}
              >
                {thisTeamRow.losses ?? "-"}
              </Text>
              <Text
                allowFontScaling={false}
                style={[
                  ttStyles.colStat,
                  { color: teamColor, fontWeight: "700" },
                ]}
              >
                {thisTeamRow.ties ?? "-"}
              </Text>
              <Text
                allowFontScaling={false}
                style={[ttStyles.colStat, { color: teamColor }]}
              >
                {thisTeamRow.rank ?? "-"}
              </Text>
            </View>

            <View style={ttStyles.secRow}>
              {[
                {
                  label: "Home",
                  value: thisTeamRow.home || "-",
                  color: teamColor,
                },
                {
                  label: "Away",
                  value: thisTeamRow.road || "-",
                  color: teamColor,
                },
                {
                  label: "Streak",
                  value: thisTeamRow.streak || "-",
                  color: thisTeamStreakColor,
                },
                {
                  label: "Diff",
                  value: thisTeamDiffStr,
                  color: thisTeamDiffColor,
                },
                {
                  label: "PCT",
                  value: thisTeamRow.pct || "-",
                  color: teamColor,
                },
              ].map(({ label, value, color }) => (
                <View key={label} style={ttStyles.secChip}>
                  <Text
                    allowFontScaling={false}
                    style={[ttStyles.secValue, { color }]}
                  >
                    {value}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[ttStyles.secLabel, { color: theme.textSecondary }]}
                  >
                    {label}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      )}

      {!!record && (
        <View style={[ttStyles.bubble, { backgroundColor: theme.surface }]}>
          <Text
            allowFontScaling={false}
            style={[ttStyles.sectionTitle, { color: teamColor }]}
          >
            Standings Snapshot
          </Text>
          <View style={ttStyles.snapshotGrid}>
            {snapshotItems.map((item) => (
              <View
                key={item.label}
                style={[
                  ttStyles.snapshotChip,
                  { backgroundColor: theme.background },
                ]}
              >
                <Text style={[ttStyles.snapshotValue, { color: theme.text }]}>
                  {item.value}
                </Text>
                <Text
                  style={[
                    ttStyles.snapshotLabel,
                    { color: theme.textSecondary },
                  ]}
                >
                  {item.label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {!!record && (
        <View style={[ttStyles.bubble, { backgroundColor: theme.surface }]}>
          <Text
            allowFontScaling={false}
            style={[ttStyles.sectionTitle, { color: teamColor }]}
          >
            Bar Comparisons
          </Text>

          {comparisonRows.map((row, idx) => (
            <View
              key={row.key}
              style={[
                ttStyles.compRow,
                idx < comparisonRows.length - 1 && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.border,
                },
              ]}
            >
              <View style={ttStyles.compHeaderRow}>
                <Text
                  style={[ttStyles.compLabel, { color: theme.textSecondary }]}
                >
                  {row.key}
                </Text>
                <Text style={[ttStyles.compValue, { color: theme.text }]}>
                  {row.display}
                </Text>
              </View>
              <View
                style={[ttStyles.compTrack, { backgroundColor: theme.border }]}
              >
                <View
                  style={[
                    ttStyles.compFill,
                    {
                      width: `${Math.round(row.value * 100)}%`,
                      backgroundColor: teamColor,
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}

      {!!record && (
        <View style={[ttStyles.bubble, { backgroundColor: theme.surface }]}>
          <Text
            allowFontScaling={false}
            style={[ttStyles.sectionTitle, { color: teamColor }]}
          >
            Split Performance
          </Text>

          {splitRates.map((row, idx) => (
            <View
              key={row.key}
              style={[
                ttStyles.compRow,
                idx < splitRates.length - 1 && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.border,
                },
              ]}
            >
              <View style={ttStyles.compHeaderRow}>
                <Text
                  style={[ttStyles.compLabel, { color: theme.textSecondary }]}
                >
                  {row.key}
                </Text>
                <Text style={[ttStyles.compValue, { color: theme.text }]}>
                  {fmtPct(row.value)}
                </Text>
              </View>
              <View
                style={[ttStyles.compTrack, { backgroundColor: theme.border }]}
              >
                <View
                  style={[
                    ttStyles.compFill,
                    {
                      width: `${Math.round(row.value * 100)}%`,
                      backgroundColor: teamColor,
                    },
                  ]}
                />
              </View>
              <Text
                style={[ttStyles.compSubText, { color: theme.textSecondary }]}
              >
                {row.label}
              </Text>
            </View>
          ))}
        </View>
      )}

      {!!teamData?.venue && (
        <View style={[ttStyles.bubble, { backgroundColor: theme.surface }]}>
          <Text
            allowFontScaling={false}
            style={[ttStyles.sectionTitle, { color: teamColor }]}
          >
            Team Info
          </Text>
          <View style={ttStyles.coachRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ttStyles.coachName, { color: theme.text }]}>
                {teamData.venue}
              </Text>
              <Text style={[ttStyles.coachJob, { color: theme.textSecondary }]}>
                Home Venue
              </Text>
            </View>
          </View>
          {!!teamData?.standingSummary && (
            <View style={ttStyles.coachRow}>
              <View style={{ flex: 1 }}>
                <Text style={[ttStyles.coachName, { color: theme.text }]}>
                  {teamData.standingSummary}
                </Text>
                <Text
                  style={[ttStyles.coachJob, { color: theme.textSecondary }]}
                >
                  Standing Summary
                </Text>
              </View>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const ttStyles = StyleSheet.create({
  bubble: {
    borderRadius: 14,
    overflow: "hidden",
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
  },
  standingHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(128,128,128,0.2)",
  },
  standingRow: {
    flexDirection: "column",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  standingRowInner: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  secRow: {
    marginTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 2,
    paddingBottom: 2,
  },
  secChip: {
    alignItems: "center",
    minWidth: 44,
  },
  secValue: { fontSize: 12, fontWeight: "700" },
  secLabel: {
    fontSize: 10,
    fontWeight: "500",
    marginTop: 1,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  colHeader: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  colTeam: { flex: 1, fontSize: 13, paddingRight: 6 },
  colStat: { width: 42, textAlign: "center", fontSize: 13 },
  snapshotGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  snapshotChip: {
    width: "31%",
    minWidth: 96,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  snapshotValue: {
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 3,
  },
  snapshotLabel: {
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 0.3,
    textAlign: "center",
  },
  compRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  compHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  compLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  compValue: {
    fontSize: 12,
    fontWeight: "700",
  },
  compTrack: {
    width: "100%",
    height: 8,
    borderRadius: 5,
    overflow: "hidden",
  },
  compFill: {
    height: "100%",
    borderRadius: 5,
    minWidth: 2,
  },
  compSubText: {
    fontSize: 11,
    marginTop: 6,
  },
  coachRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  coachName: { fontSize: 14, fontWeight: "600", marginBottom: 2 },
  coachJob: { fontSize: 12 },
});

const MatchCard = ({
  game,
  idx,
  navigation,
  sport,
  isDarkMode,
  theme,
  colors,
  teamColor,
  getLogo,
}) => {
  const label = getGameLabel(game);
  const away = game.teams?.away?.team || {};
  const home = game.teams?.home?.team || {};
  const awayScore = game.teams?.away?.score;
  const homeScore = game.teams?.home?.score;

  const state = String(game.status?.codedGameState || "").toUpperCase();
  const isLive = ["I", "MA", "MC"].includes(state);
  const isScheduled = ["S", "P"].includes(state);
  const isFinished = !isLive && !isScheduled && !!state;

  const awayLogo = getLogo(away.abbreviation || away.id, isDarkMode);
  const homeLogo = getLogo(home.abbreviation || home.id, isDarkMode);
  const awayColor = NFLService.getTeamColor(away.abbreviation, colors.primary);
  const homeColor = NFLService.getTeamColor(
    home.abbreviation,
    colors.secondary || colors.primary,
  );
  const awayDisplayName = away.name || away.abbreviation || "Away";
  const homeDisplayName = home.name || home.abbreviation || "Home";

  const awayWinner =
    isFinished &&
    awayScore != null &&
    homeScore != null &&
    Number(awayScore) > Number(homeScore);
  const homeWinner =
    isFinished &&
    homeScore != null &&
    awayScore != null &&
    Number(homeScore) > Number(awayScore);

  const statusLabel = isScheduled
    ? formatTime(game.gameDate)
    : isLive
      ? "LIVE"
      : game.status?.detailedState?.includes("Final")
        ? "Final"
        : (game.status?.detailedState || "").slice(0, 8);

  const gradId = `nfl_match_${idx}_${game.gamePk || "x"}`;

  return (
    <View style={styles.matchCardWrap}>
      {label ? (
        <View
          style={[
            styles.matchGameBadge,
            {
              backgroundColor: teamColor + "80",
              borderColor: teamColor,
            },
          ]}
        >
          <Text
            allowFontScaling={false}
            style={[styles.matchGameBadgeText, { color: theme.textSecondary }]}
          >
            {label}
          </Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={[styles.matchCard, { backgroundColor: theme.surface }]}
        onPress={() =>
          navigation.navigate("GameDetails", {
            sport: sport || "nfl",
            gameId: game.gamePk,
          })
        }
        activeOpacity={0.75}
      >
        <Svg
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
          pointerEvents="none"
        >
          <Defs>
            <SvgLinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={awayColor} stopOpacity="0.08" />
              <Stop offset="40%" stopColor={theme.surface} stopOpacity="0" />
              <Stop offset="60%" stopColor={theme.surface} stopOpacity="0" />
              <Stop offset="100%" stopColor={homeColor} stopOpacity="0.08" />
            </SvgLinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${gradId})`} />
        </Svg>

        <View style={styles.matchCardInner}>
          <View style={styles.matchStatusCol}>
            <Text
              allowFontScaling={false}
              style={[styles.matchDateText, { color: theme.textSecondary }]}
              numberOfLines={2}
            >
              {formatDate(game.gameDate)}
            </Text>
            <Text
              allowFontScaling={false}
              style={[
                styles.matchStatusText,
                isLive
                  ? { color: "#E53935", fontWeight: "700" }
                  : { color: theme.textTertiary || theme.textSecondary },
              ]}
              numberOfLines={1}
            >
              {statusLabel}
            </Text>
          </View>

          <View style={styles.matchTeamsList}>
            <View style={styles.matchTeamRow}>
              <View style={styles.matchLogoWrap}>
                {awayLogo ? (
                  <Image
                    cachePolicy="memory-disk"
                    source={{ uri: awayLogo }}
                    style={styles.matchTeamLogo}
                    resizeMode="contain"
                  />
                ) : (
                  <View
                    style={[
                      styles.matchTeamLogoFallback,
                      { backgroundColor: awayColor },
                    ]}
                  >
                    <Text style={styles.matchLogoFallbackText}>
                      {(away.abbreviation || away.name || "A").charAt(0)}
                    </Text>
                  </View>
                )}
              </View>

              <Text
                allowFontScaling={false}
                style={[
                  styles.matchTeamName,
                  {
                    color: awayWinner ? theme.text : theme.textSecondary,
                    fontWeight: awayWinner ? "800" : "400",
                  },
                ]}
                numberOfLines={1}
              >
                {awayDisplayName}
              </Text>

              {awayScore != null && (
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.matchScoreText,
                    {
                      color: awayWinner ? theme.text : theme.textSecondary,
                      fontWeight: awayWinner ? "800" : "400",
                    },
                  ]}
                >
                  {awayScore}
                </Text>
              )}
            </View>

            <View
              style={[
                styles.matchTeamDivider,
                { backgroundColor: theme.border },
              ]}
            />

            <View style={styles.matchTeamRow}>
              <View style={styles.matchLogoWrap}>
                {homeLogo ? (
                  <Image
                    cachePolicy="memory-disk"
                    source={{ uri: homeLogo }}
                    style={styles.matchTeamLogo}
                    resizeMode="contain"
                  />
                ) : (
                  <View
                    style={[
                      styles.matchTeamLogoFallback,
                      { backgroundColor: homeColor },
                    ]}
                  >
                    <Text style={styles.matchLogoFallbackText}>
                      {(home.abbreviation || home.name || "H").charAt(0)}
                    </Text>
                  </View>
                )}
              </View>

              <Text
                allowFontScaling={false}
                style={[
                  styles.matchTeamName,
                  {
                    color: homeWinner ? theme.text : theme.textSecondary,
                    fontWeight: homeWinner ? "800" : "400",
                  },
                ]}
                numberOfLines={1}
              >
                {homeDisplayName}
              </Text>

              {homeScore != null && (
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.matchScoreText,
                    {
                      color: homeWinner ? theme.text : theme.textSecondary,
                      fontWeight: homeWinner ? "800" : "400",
                    },
                  ]}
                >
                  {homeScore}
                </Text>
              )}
            </View>
          </View>

          <Text
            style={[
              styles.matchChevron,
              { color: theme.textTertiary || theme.textSecondary },
            ]}
          >
            ›
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );
};

const MatchesSection = ({
  title,
  games,
  collapsible,
  navigation,
  sport,
  isDarkMode,
  theme,
  colors,
  teamColor,
  getLogo,
}) => {
  const [expanded, setExpanded] = useState(false);
  if (!games.length) return null;

  const visibleGames = collapsible && !expanded ? games.slice(0, 1) : games;

  return (
    <View style={{ marginBottom: 6 }}>
      <TouchableOpacity
        style={[mStyles.sectionHeader, { backgroundColor: theme.surface }]}
        onPress={collapsible ? () => setExpanded((v) => !v) : undefined}
        activeOpacity={collapsible ? 0.7 : 1}
        disabled={!collapsible}
      >
        <Text
          allowFontScaling={false}
          style={[mStyles.sectionTitle, { color: teamColor }]}
        >
          {title}
        </Text>

        {collapsible && !expanded && games.length > 1 && (
          <View
            style={[mStyles.countBadge, { backgroundColor: teamColor + "22" }]}
          >
            <Text
              allowFontScaling={false}
              style={[mStyles.countText, { color: theme.textTertiary }]}
            >
              +{games.length - 1}
            </Text>
          </View>
        )}

        {collapsible && (
          <View
            style={{
              transform: [{ rotate: expanded ? "90deg" : "0deg" }],
              marginLeft: 4,
            }}
          >
            <Text
              style={[mStyles.sectionChevron, { color: theme.textSecondary }]}
            >
              ›
            </Text>
          </View>
        )}
      </TouchableOpacity>

      {visibleGames.map((game, idx) => (
        <MatchCard
          key={game.gamePk || idx}
          game={game}
          idx={idx}
          navigation={navigation}
          sport={sport}
          isDarkMode={isDarkMode}
          theme={theme}
          colors={colors}
          teamColor={teamColor}
          getLogo={getLogo}
        />
      ))}
    </View>
  );
};

const mStyles = StyleSheet.create({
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
  countText: { fontSize: 11, fontWeight: "700" },
  sectionChevron: { fontSize: 22, lineHeight: 26 },
});

const TeamPageScreen = ({ route, navigation }) => {
  const params = route.params || {};
  const { sport = "nfl" } = params;
  const { theme, colors, isDarkMode, getTeamLogoUrl } = useTheme();

  const teamInput = useMemo(() => resolveTeamInput(params), [params]);

  const [teamData, setTeamData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState("Team");
  const [headerHeight, setHeaderHeight] = useState(180);
  const [leadersExpanded, setLeadersExpanded] = useState(true);
  const [showPositionPanel, setShowPositionPanel] = useState(false);
  const [showValuePanel, setShowValuePanel] = useState(false);
  const [selectedPosition, setSelectedPosition] = useState("ALL");
  const [comparator, setComparator] = useState(">=");
  const [minValue, setMinValue] = useState(0);

  const scrollY = useRef(new Animated.Value(0)).current;

  const getLogo = useCallback(
    (abbrOrId, dark) => {
      const abbr =
        normalizeAbbr(abbrOrId) || TEAM_ID_TO_ABBR[String(abbrOrId)] || null;
      if (!abbr) return null;
      if (!getTeamLogoUrl) return null;
      const url = getTeamLogoUrl("nfl", abbr);
      if (!url) return null;
      if (!dark) return url;
      return url.replace(/\/teamlogos\/([^/]+)\/(\d+)\//, "/teamlogos/$1/$2-dark/");
    },
    [getTeamLogoUrl],
  );

  const loadTeam = useCallback(
    async (isRefresh = false) => {
      if (!teamInput.endpointId) {
        setLoading(false);
        return;
      }

      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const teamId = teamInput.endpointId;
        const base = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${encodeURIComponent(teamId)}`;

        const [teamRes, scheduleRes, rosterRes, statsRes, leadersRes] =
          await Promise.all([
            fetch(base).then((r) => (r.ok ? r.json() : null)),
            fetch(`${base}/schedule`).then((r) => (r.ok ? r.json() : null)),
            fetch(`${base}/roster`).then((r) => (r.ok ? r.json() : null)),
            fetch(`${base}/statistics`).then((r) => (r.ok ? r.json() : null)),
            fetch(
              `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/${new Date().getFullYear()}/types/2/teams/${encodeURIComponent(teamId)}/leaders`,
            ).then((r) => (r.ok ? r.json() : null)),
          ]);

        const team = teamRes?.team || null;
        const abbr = normalizeAbbr(team?.abbreviation) || teamInput.abbreviation;

        const recordItems = team?.record?.items || [];
        const pickRecord = (type) => {
          const item = recordItems.find((i) => i.type === type);
          if (!item) return null;
          return (item.stats || []).reduce((acc, s) => {
            acc[s.name] = s.value;
            return acc;
          }, {});
        };

        const rosterGroups = rosterRes?.athletes || [];
        const rosterPlayers = rosterGroups.flatMap((g) =>
          (g.items || []).map((item) => ({
            ...item,
            rosterGroup: g.position || "Other",
          })),
        );

        const rosterIndex = {};
        rosterPlayers.forEach((p) => {
          const pid = String(p?.id || "");
          if (!pid) return;
          rosterIndex[pid] = {
            firstName: String(p?.firstName || "").trim(),
            lastName: String(p?.lastName || "").trim(),
            fullName: String(p?.fullName || p?.displayName || "").trim(),
            headshot: p?.headshot?.href || p?.headshot || null,
            positionCode: String(
              p?.position?.abbreviation || "",
            ).toUpperCase(),
          };
        });

        const leaderCategories = leadersRes?.categories || [];
        const playerStats = {};
        leaderCategories.forEach((cat) => {
          (cat?.leaders || []).forEach((leader) => {
            const pid = extractAthleteId(leader?.athlete?.$ref);
            if (!pid) return;
            if (!playerStats[pid]) playerStats[pid] = {};
            playerStats[pid][cat.name] = {
              label: cat.displayName || toTitleWords(cat.name),
              value: leader?.displayValue ?? String(leader?.value ?? ""),
              numericValue: toFinite(leader?.value, 0),
            };
          });
        });

        const roster = rosterPlayers.map((p) => {
          const pid = String(p?.id || "");
          const injury = Array.isArray(p?.injuries) ? p.injuries[0] : null;
          return {
            person: {
              id: pid,
              firstName: String(p?.firstName || "").trim(),
              lastName: String(p?.lastName || "").trim(),
              fullName: String(p?.fullName || p?.displayName || "").trim(),
            },
            position: {
              name: p?.position?.displayName || p?.position?.name || "",
              abbreviation: String(
                p?.position?.abbreviation || "",
              ).toUpperCase(),
            },
            jerseyNumber: p?.jersey != null ? String(p.jersey) : "",
            status: {
              description: injury?.status
                ? injury.status
                : p?.status?.abbreviation || "Active",
            },
            headshot: p?.headshot?.href || p?.headshot || null,
            rosterGroup: p?.rosterGroup || "Other",
            stats: playerStats[pid] || {},
          };
        });

        const statCategories = statsRes?.results?.stats?.categories || [];

        const scheduleEvents = scheduleRes?.events || [];
        const normalizedGames = scheduleEvents.map((event) => {
          const comp = event?.competitions?.[0] || {};
          const competitors = comp?.competitors || [];
          const home = competitors.find((c) => c.homeAway === "home") || {};
          const away = competitors.find((c) => c.homeAway === "away") || {};
          const state = comp?.status?.type?.state;
          const codedGameState =
            state === "in" ? "I" : state === "pre" ? "S" : "F";
          const seasonType = Number(event?.seasonType?.type || 2);

          return {
            gamePk: event?.id,
            gameType: seasonType === 1 ? 1 : seasonType === 3 ? 3 : 2,
            gameDate: event?.date,
            venue: comp?.venue?.fullName || "",
            status: {
              codedGameState,
              detailedState: comp?.status?.type?.description || "",
            },
            teams: {
              away: {
                score: away?.score?.displayValue ?? away?.score,
                team: {
                  id: away?.team?.id,
                  abbreviation: normalizeAbbr(away?.team?.abbreviation),
                  name: away?.team?.displayName || away?.team?.name,
                },
              },
              home: {
                score: home?.score?.displayValue ?? home?.score,
                team: {
                  id: home?.team?.id,
                  abbreviation: normalizeAbbr(home?.team?.abbreviation),
                  name: home?.team?.displayName || home?.team?.name,
                },
              },
            },
          };
        });

        let divisionStandings = [];
        let divisionName = "";
        let divisionRank = null;
        let conferenceRank = null;
        let leagueRank = null;
        let clinchIndicator = null;

        try {
          const standingsRaw = await NFLService.getStandings();
          const formatted = NFLService.formatStandingsForMobile(standingsRaw);
          const targetAbbr = normalizeAbbr(abbr);

          Object.entries(formatted || {}).forEach(([confName, divisions]) => {
            Object.entries(divisions || {}).forEach(([divName, entries]) => {
              const rows = (entries || []).map((entry) => {
                const stats = entry?.stats || {};
                const t = entry?.team || {};
                return {
                  id: t.id,
                  name: t.shortDisplayName || t.displayName || "",
                  abbreviation: normalizeAbbr(t.abbreviation),
                  wins: toFinite(stats.wins, 0),
                  losses: toFinite(stats.losses, 0),
                  ties: toFinite(stats.ties, 0),
                  pct: stats.winPercent || ".000",
                  home: stats.Home || "-",
                  road: stats.Road || "-",
                  streak: stats.streak || "",
                  differential: toFinite(stats.differential, 0),
                  seed: toFinite(t.seed, 99),
                  isThisTeam: normalizeAbbr(t.abbreviation) === targetAbbr,
                };
              });

              const hasTeam = rows.some((r) => r.isThisTeam);
              if (!hasTeam) return;

              divisionName = divName;
              divisionStandings = rows
                .slice()
                .sort((a, b) => {
                  const ap = toFinite(a.pct, 0);
                  const bp = toFinite(b.pct, 0);
                  if (bp !== ap) return bp - ap;
                  return a.seed - b.seed;
                })
                .map((r, i) => ({ ...r, rank: i + 1 }));

              const thisRow = divisionStandings.find((r) => r.isThisTeam);
              divisionRank = thisRow?.rank ?? null;
              clinchIndicator = thisRow?.clinch || null;

              const confTeams = Object.values(divisions || {})
                .flat()
                .map((entry) => {
                  const stats = entry?.stats || {};
                  const t = entry?.team || {};
                  return {
                    abbreviation: normalizeAbbr(t.abbreviation),
                    pct: toFinite(stats.winPercent, 0),
                    seed: toFinite(t.seed, 99),
                  };
                })
                .sort((a, b) => {
                  if (b.pct !== a.pct) return b.pct - a.pct;
                  return a.seed - b.seed;
                });

              const confIdx = confTeams.findIndex(
                (t) => t.abbreviation === targetAbbr,
              );
              conferenceRank = confIdx >= 0 ? confIdx + 1 : null;
            });
          });

          const allTeams = Object.values(formatted || {})
            .flatMap((divisions) => Object.values(divisions || {}))
            .flat()
            .map((entry) => {
              const stats = entry?.stats || {};
              const t = entry?.team || {};
              return {
                abbreviation: normalizeAbbr(t.abbreviation),
                pct: toFinite(stats.winPercent, 0),
                seed: toFinite(t.seed, 99),
              };
            })
            .sort((a, b) => {
              if (b.pct !== a.pct) return b.pct - a.pct;
              return a.seed - b.seed;
            });

          const leagueIdx = allTeams.findIndex(
            (t) => t.abbreviation === targetAbbr,
          );
          leagueRank = leagueIdx >= 0 ? leagueIdx + 1 : null;
        } catch (e) {
          console.warn("NFL team standings lookup failed", e);
        }

        setTeamData({
          team: {
            id: team?.id,
            abbreviation: abbr,
            name: team?.displayName || team?.name || teamInput.displayName,
            shortName: team?.shortDisplayName || team?.name,
            color: team?.color ? `#${team.color}` : null,
            logos: team?.logos || [],
          },
          record: {
            total: pickRecord("total"),
            home: pickRecord("home"),
            road: pickRecord("road"),
          },
          standingSummary: team?.standingSummary || "",
          venue: team?.franchise?.venue?.fullName || "",
          conferenceName: team?.groups?.parent?.id === "8" ? "AFC" : "NFC",
          divisionName,
          divisionStandings,
          divisionRank,
          conferenceRank,
          leagueRank,
          clinchIndicator,
          roster,
          leaders: leaderCategories,
          statCategories,
          schedule: { games: normalizedGames },
        });
      } catch (e) {
        console.error("Failed to load NFL team", e);
        setTeamData(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [teamInput],
  );

  useEffect(() => {
    loadTeam(false);
  }, [loadTeam]);

  const team = teamData?.team || null;
  const resolvedAbbr = normalizeAbbr(
    team?.abbreviation || teamInput.abbreviation || teamInput.endpointId,
  );
  const teamColor = NFLService.getTeamColor(resolvedAbbr, colors.primary);
  const teamLogo = getLogo(resolvedAbbr, isDarkMode);

  const conferenceLabel =
    teamData?.conferenceName === "AFC"
      ? "American Football Conference"
      : teamData?.conferenceName === "NFC"
        ? "National Football Conference"
        : "National Football League";
  const divisionLabel = teamData?.divisionName
    ? `${teamData.divisionName}`
    : "";
  const clinchIndicator = String(teamData?.clinchIndicator || "")
    .trim()
    .toUpperCase();

  const rosterIndex = useMemo(() => {
    const index = {};
    for (const player of Array.isArray(teamData?.roster)
      ? teamData.roster
      : []) {
      const pid = String(player?.person?.id || "");
      if (!pid) continue;
      index[pid] = {
        firstName: String(player?.person?.firstName || "").trim(),
        lastName: String(player?.person?.lastName || "").trim(),
        fullName: String(player?.person?.fullName || "").trim(),
        headshot: player?.headshot || null,
        positionCode: String(
          player?.position?.abbreviation || "",
        ).toUpperCase(),
      };
    }
    return index;
  }, [teamData?.roster]);

  const positionOptions = useMemo(() => {
    const set = new Set(["ALL"]);
    for (const player of Array.isArray(teamData?.roster)
      ? teamData.roster
      : []) {
      const pos = String(player?.position?.abbreviation || "").toUpperCase();
      if (pos) set.add(pos);
    }
    return [...set];
  }, [teamData?.roster]);

  const maxLeaderValue = useMemo(() => {
    let max = 0;
    for (const cat of teamData?.leaders || []) {
      for (const leader of cat?.leaders || []) {
        const v = toFinite(leader?.value, 0);
        if (v > max) max = v;
      }
    }
    return Math.max(0, Math.round(max));
  }, [teamData?.leaders]);

  useEffect(() => {
    setMinValue((v) => Math.min(v, maxLeaderValue));
  }, [maxLeaderValue]);

  const leaderCards = useMemo(
    () =>
      buildLeaderCards(teamData?.leaders || [], rosterIndex, {
        position: selectedPosition,
        minValue,
        comparator,
      }),
    [teamData?.leaders, rosterIndex, selectedPosition, minValue, comparator],
  );

  const hasBaseStats = (teamData?.leaders || []).length > 0;

  const statsContent = !hasBaseStats ? (
    <View style={styles.emptyContainer}>
      <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
        No stats available
      </Text>
    </View>
  ) : (
    <View
      style={{
        paddingHorizontal: 12,
        paddingTop: 8,
        paddingBottom: 24,
        gap: 12,
      }}
    >
      <TopFilters
        theme={theme}
        teamColor={teamColor}
        positionOptions={positionOptions}
        selectedPosition={selectedPosition}
        onSelectPosition={setSelectedPosition}
        showPositionPanel={showPositionPanel}
        setShowPositionPanel={setShowPositionPanel}
        minValue={minValue}
        onChangeMinValue={setMinValue}
        maxValue={maxLeaderValue}
        comparator={comparator}
        onChangeComparator={setComparator}
        showValuePanel={showValuePanel}
        setShowValuePanel={setShowValuePanel}
      />

      {leaderCards.length > 0 && (
        <TopThreeSection
          title="Leaders"
          cards={leaderCards}
          theme={theme}
          teamColor={teamColor}
          expanded={leadersExpanded}
          onToggle={() => setLeadersExpanded((v) => !v)}
        />
      )}

      {leaderCards.length === 0 && (
        <View style={{ alignItems: "center", paddingVertical: 28 }}>
          <Text style={{ fontSize: 14, color: theme.textSecondary }}>
            No players match current filters
          </Text>
        </View>
      )}
    </View>
  );

  const todayStr = getTodayDateStr();
  const allGamesList = teamData?.schedule?.games || [];
  const todayGames = allGamesList.filter(
    (g) => gameToLocalDateStr(g.gameDate) === todayStr,
  );
  const pastGames = allGamesList
    .filter((g) => gameToLocalDateStr(g.gameDate) < todayStr)
    .sort((a, b) => new Date(b.gameDate) - new Date(a.gameDate));
  const upcomingGames = allGamesList
    .filter((g) => gameToLocalDateStr(g.gameDate) > todayStr)
    .sort((a, b) => new Date(a.gameDate) - new Date(b.gameDate));
  const hasAnyGames =
    todayGames.length + pastGames.length + upcomingGames.length > 0;

  const threshold = Math.max(headerHeight - 40, 80);
  const stickyOpacity = scrollY.interpolate({
    inputRange: [threshold, threshold + 40],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const stickyMiniHeight = scrollY.interpolate({
    inputRange: [threshold, threshold + 40],
    outputRange: [0, 64],
    extrapolate: "clamp",
  });

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={teamColor} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: false },
        )}
        stickyHeaderIndices={[1]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadTeam(true)}
            tintColor={teamColor}
          />
        }
      >
        <View
          style={[
            styles.header,
            {
              backgroundColor: teamColor + "22",
              borderBottomColor: teamColor,
            },
          ]}
          onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        >
          <View style={styles.headerMain}>
            {teamLogo ? (
              <Image
                cachePolicy="memory-disk"
                source={{ uri: teamLogo }}
                style={styles.headerLogo}
                resizeMode="contain"
              />
            ) : (
              <View
                style={[
                  styles.headerLogoFallback,
                  { backgroundColor: teamColor },
                ]}
              >
                <Text
                  style={[
                    styles.headerLogoFallbackText,
                    { color: getTextOnColor(teamColor) },
                  ]}
                >
                  {(team?.abbreviation || "?").charAt(0)}
                </Text>
              </View>
            )}

            <View style={styles.headerTextBlock}>
              <View style={styles.headerNameRow}>
                <Text
                  allowFontScaling={false}
                  style={[styles.headerName, { color: teamColor }]}
                  numberOfLines={1}
                >
                  {team?.name || "NFL Team"}
                </Text>
                {!!clinchIndicator && (
                  <View
                    style={[
                      styles.clinchBadge,
                      {
                        backgroundColor: teamColor + "22",
                        borderColor: teamColor + "66",
                      },
                    ]}
                  >
                    <Text style={[styles.clinchText, { color: teamColor }]}>
                      {clinchIndicator}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                allowFontScaling={false}
                style={[styles.headerLeague, { color: teamColor + "BB" }]}
                numberOfLines={1}
              >
                {conferenceLabel}
              </Text>
              {!!divisionLabel && (
                <Text
                  allowFontScaling={false}
                  style={[styles.headerDivision, { color: teamColor + "99" }]}
                  numberOfLines={1}
                >
                  {divisionLabel}
                </Text>
              )}
            </View>
          </View>
        </View>

        <View style={{ backgroundColor: theme.surface }}>
          <Animated.View
            style={{
              height: stickyMiniHeight,
              opacity: stickyOpacity,
              overflow: "hidden",
            }}
          >
            <Svg
              style={StyleSheet.absoluteFill}
              width="100%"
              height={64}
              pointerEvents="none"
            >
              <Defs>
                <SvgLinearGradient
                  id="nflStickyGrad"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="0%"
                >
                  <Stop
                    offset="0%"
                    stopColor={theme.surfaceSecondary}
                    stopOpacity="1"
                  />
                  <Stop
                    offset="55%"
                    stopColor={theme.surfaceSecondary}
                    stopOpacity="1"
                  />
                  <Stop
                    offset="100%"
                    stopColor={teamColor}
                    stopOpacity="0.65"
                  />
                </SvgLinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#nflStickyGrad)" />
            </Svg>

            <View style={styles.stickyMiniContent}>
              {teamLogo ? (
                <Image
                  cachePolicy="memory-disk"
                  source={{ uri: teamLogo }}
                  style={styles.stickyMiniLogo}
                  resizeMode="contain"
                />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text
                  allowFontScaling={false}
                  style={[styles.stickyMiniName, { color: theme.text }]}
                  numberOfLines={1}
                >
                  {team?.name || "NFL Team"}
                </Text>
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.stickyMiniLeague,
                    { color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {conferenceLabel}
                </Text>
              </View>
            </View>
          </Animated.View>

          <View style={[styles.tabBar, { borderBottomColor: theme.border }]}>
            {TABS.map((tab) => (
              <TouchableOpacity
                key={tab}
                onPress={() => setActiveTab(tab)}
                style={styles.tabBarBtn}
              >
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.tabBarText,
                    activeTab === tab
                      ? { color: teamColor, fontWeight: "700" }
                      : { color: theme.textSecondary },
                  ]}
                >
                  {tab}
                </Text>
                {activeTab === tab && (
                  <View
                    style={[
                      styles.tabBarIndicator,
                      { backgroundColor: teamColor },
                    ]}
                  />
                )}
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.content}>
          {activeTab === "Matches" &&
            (!hasAnyGames ? (
              <View style={styles.emptyContainer}>
                <Text
                  style={[styles.emptyText, { color: theme.textSecondary }]}
                >
                  No matches available
                </Text>
              </View>
            ) : (
              <View style={{ paddingBottom: 8 }}>
                <MatchesSection
                  title="Today"
                  games={todayGames}
                  collapsible={false}
                  navigation={navigation}
                  sport={sport}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  colors={colors}
                  teamColor={teamColor}
                  getLogo={getLogo}
                />
                <MatchesSection
                  title="Last Matches"
                  games={pastGames}
                  collapsible={true}
                  navigation={navigation}
                  sport={sport}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  colors={colors}
                  teamColor={teamColor}
                  getLogo={getLogo}
                />
                <MatchesSection
                  title="Upcoming"
                  games={upcomingGames}
                  collapsible={true}
                  navigation={navigation}
                  sport={sport}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  colors={colors}
                  teamColor={teamColor}
                  getLogo={getLogo}
                />
              </View>
            ))}

          {activeTab === "Team" && (
            <TeamTab teamData={teamData} teamColor={teamColor} theme={theme} />
          )}

          {activeTab === "Stats" && statsContent}

          {activeTab === "Roster" &&
            (() => {
              const roster = teamData?.roster || [];
              if (!roster.length) {
                return (
                  <View style={styles.emptyContainer}>
                    <Text
                      style={[styles.emptyText, { color: theme.textSecondary }]}
                    >
                      No roster available
                    </Text>
                  </View>
                );
              }

              const getPosGroup = (player) => {
                const raw = String(player?.rosterGroup || "").toLowerCase();
                if (raw === "offense") return "Offense";
                if (raw === "defense") return "Defense";
                if (raw === "specialteam") return "Special Teams";
                if (raw === "injuredreserveorout") return "Injured Reserve";
                if (raw === "suspended") return "Suspended";
                if (raw === "practicesquad") return "Practice Squad";
                return "Other";
              };

              const groups = {};
              for (const player of roster) {
                const grp = getPosGroup(player);
                if (!groups[grp]) groups[grp] = [];
                groups[grp].push(player);
              }

              const ordered = [
                "Offense",
                "Defense",
                "Special Teams",
                "Injured Reserve",
                "Suspended",
                "Practice Squad",
                "Other",
              ].filter((k) => Array.isArray(groups[k]) && groups[k].length > 0);

              return (
                <View style={{ paddingBottom: 24 }}>
                  {ordered.map((posType) => (
                    <View key={posType} style={rStyles.posSection}>
                      <View
                        style={[
                          rStyles.posSectionHeader,
                          { backgroundColor: teamColor + "22" },
                        ]}
                      >
                        <Text
                          allowFontScaling={false}
                          style={[
                            rStyles.posSectionTitle,
                            { color: teamColor },
                          ]}
                        >
                          {posType}
                        </Text>
                        <Text
                          allowFontScaling={false}
                          style={[
                            rStyles.posSectionCount,
                            { color: teamColor },
                          ]}
                        >
                          {groups[posType].length}
                        </Text>
                      </View>

                      {groups[posType].map((player, idx) => (
                        <RosterPlayerRow
                          key={player.person?.id || idx}
                          player={player}
                          teamColor={teamColor}
                          theme={theme}
                          navigation={navigation}
                          sport={sport}
                          teamId={teamInput.endpointId}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              );
            })()}
        </View>
      </Animated.ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: 2,
  },
  headerMain: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 18,
  },
  headerLogo: {
    width: 88,
    height: 68,
    marginRight: 14,
  },
  headerLogoFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    marginRight: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  headerLogoFallbackText: { fontSize: 28, fontWeight: "800" },
  headerTextBlock: { flex: 1 },
  headerNameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerName: { fontSize: 22, fontWeight: "800", marginBottom: 3 },
  clinchBadge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginBottom: 3,
  },
  clinchText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  headerLeague: { fontSize: 13, fontWeight: "600", marginBottom: 2 },
  headerDivision: { fontSize: 12 },
  stickyMiniContent: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 10,
  },
  stickyMiniLogo: { width: 50, height: 32, marginRight: 10 },
  stickyMiniName: { fontSize: 15, fontWeight: "700" },
  stickyMiniLeague: { fontSize: 11, fontWeight: "500", marginTop: 1 },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabBarBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 11,
    position: "relative",
  },
  tabBarText: { fontSize: 13 },
  tabBarIndicator: {
    position: "absolute",
    bottom: 0,
    left: 12,
    right: 12,
    height: 2.5,
    borderRadius: 2,
  },
  content: { paddingBottom: 40, paddingTop: 6 },
  emptyContainer: { alignItems: "center", paddingVertical: 56 },
  emptyText: { fontSize: 15 },
  matchCardWrap: {
    marginHorizontal: 12,
    marginTop: 10,
    position: "relative",
    overflow: "visible",
  },
  matchCard: {
    borderRadius: 12,
    overflow: "hidden",
  },
  matchGameBadge: {
    position: "absolute",
    top: -8,
    right: 8,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    zIndex: 2,
  },
  matchGameBadgeText: { fontSize: 10, fontWeight: "700" },
  matchCardInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 10,
  },
  matchStatusCol: {
    width: 72,
    alignItems: "center",
  },
  matchDateText: {
    fontSize: 11,
    textAlign: "center",
    marginBottom: 4,
    lineHeight: 15,
  },
  matchStatusText: { fontSize: 12, textAlign: "center" },
  matchTeamsList: { flex: 1 },
  matchTeamRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
  matchTeamDivider: { height: StyleSheet.hairlineWidth, marginLeft: 32 },
  matchLogoWrap: {
    width: 24,
    height: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  matchTeamLogo: { width: 40, height: 24 },
  matchTeamLogoFallback: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  matchLogoFallbackText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  matchTeamName: { flex: 1, fontSize: 14 },
  matchScoreText: { fontSize: 16, minWidth: 26, textAlign: "right" },
  matchChevron: { fontSize: 24, lineHeight: 28, paddingLeft: 4 },
});

export default TeamPageScreen;
