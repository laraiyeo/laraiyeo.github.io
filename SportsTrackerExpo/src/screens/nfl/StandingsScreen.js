import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "../../context/ThemeContext";
import { useBetSlip } from "../../context/BetSlipContext";
import { BannerAdWrapper } from "../../services/ads";
import { useFavorites } from "../../context/FavoritesContext";
import { NFLService } from "../../services/NFLService";
import Svg, { Defs, LinearGradient, Stop, Rect } from "react-native-svg";

const CONFERENCE_ORDER = ["AFC", "NFC"];

const DIVISION_ORDER = [
  "AFC East",
  "AFC North",
  "AFC South",
  "AFC West",
  "NFC East",
  "NFC North",
  "NFC South",
  "NFC West",
];

const SORT_OPTIONS = [
  { label: "Home Record", key: "home" },
  { label: "Road Record", key: "road" },
  { label: "Division Record", key: "division" },
  { label: "Conference Record", key: "conference" },
];

// NFL team abbreviation -> id mapping for navigation
const NFL_TEAM_IDS = {
  buf: "2",
  mia: "15",
  ne: "17",
  nyj: "20",
  bal: "33",
  cin: "4",
  cle: "5",
  pit: "23",
  hou: "34",
  ind: "11",
  jax: "30",
  ten: "10",
  den: "7",
  kc: "12",
  lv: "13",
  lac: "24",
  dal: "6",
  nyg: "19",
  phi: "21",
  was: "28",
  chi: "3",
  det: "8",
  gb: "9",
  min: "16",
  atl: "1",
  car: "29",
  no: "18",
  tb: "27",
  ari: "22",
  lar: "14",
  sf: "25",
  sea: "26",
};

const toNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const parseRecord = (value) => {
  const parts = String(value ?? "")
    .split("-")
    .map((part) => toNum(part, 0));
  return {
    wins: parts[0] ?? 0,
    losses: parts[1] ?? 0,
    ties: parts[2] ?? 0,
  };
};

const recordPct = (record) => {
  if (!record) return 0;
  const games = record.wins + record.losses + record.ties;
  if (!games) return 0;
  return (record.wins + record.ties * 0.5) / games;
};

const formatRecord = (record) => {
  if (!record) return "0-0";
  return record.ties > 0
    ? `${record.wins}-${record.losses}-${record.ties}`
    : `${record.wins}-${record.losses}`;
};

const getConferenceAbbrev = (conferenceName, divisionName) => {
  const division = String(divisionName || "").toUpperCase();
  if (division.startsWith("AFC")) return "AFC";
  if (division.startsWith("NFC")) return "NFC";
  const conference = String(conferenceName || "").toUpperCase();
  if (conference.includes("AMERICAN")) return "AFC";
  if (conference.includes("NATIONAL")) return "NFC";
  return "AFC";
};

const getDivisionSortKey = (name) => {
  const idx = DIVISION_ORDER.findIndex(
    (d) => d.toLowerCase() === String(name || "").toLowerCase(),
  );
  return idx === -1 ? 99 : idx;
};

const getStandingsLogo = (teamLogo, isDarkMode) => {
  if (!teamLogo) return null;
  const normalized = String(teamLogo).replace("http://", "https://");
  if (!isDarkMode) return normalized;
  return normalized.replace(
    /\/teamlogos\/([^/]+)\/(\d+)\//,
    "/teamlogos/$1/$2-dark/",
  );
};

const getTextOnColor = (hex) => {
  const clean = String(hex || "").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#fff";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? "#111" : "#fff";
};

const normalizeTeam = (entry, conferenceName, divisionName) => {
  const team = entry.team || {};
  const stats = entry.stats || {};

  const wins = toNum(stats.wins, 0);
  const losses = toNum(stats.losses, 0);
  const ties = toNum(stats.ties, 0);
  const gamesPlayed = wins + losses + ties;
  const winPct =
    stats.winPercent != null
      ? toNum(stats.winPercent, 0)
      : gamesPlayed > 0
        ? (wins + ties * 0.5) / gamesPlayed
        : 0;

  return {
    id: team.id?.toString() || undefined,
    abbreviation: team.abbreviation || "",
    displayName: team.displayName || team.shortDisplayName || "Team",
    shortDisplayName: team.shortDisplayName || team.displayName || "Team",
    logo: team.logo || null,
    seed: toNum(team.seed, 99),
    wins,
    losses,
    ties,
    winPct,
    winPercentage: stats.winPercent || winPct.toFixed(3).replace(/^0/, ""),
    pointsFor: toNum(stats.pointsFor, 0),
    pointsAgainst: toNum(stats.pointsAgainst, 0),
    differential: toNum(stats.differential, 0),
    streak: stats.streak || "",
    home: parseRecord(stats.Home),
    road: parseRecord(stats.Road),
    division: parseRecord(stats["vs. Div."]),
    conference: parseRecord(stats["vs. Conf."]),
    conferenceName: conferenceName || "NFL",
    conferenceAbbrev: getConferenceAbbrev(conferenceName, divisionName),
    divisionName: divisionName || "NFL",
    clinchIndicator: team.clincher || null,
  };
};

const compareTeams = (a, b) => {
  if (b.winPct !== a.winPct) return b.winPct - a.winPct;
  if (b.wins !== a.wins) return b.wins - a.wins;
  if (b.differential !== a.differential) return b.differential - a.differential;
  return a.seed - b.seed;
};

const getSortPct = (team, sortBy) => {
  if (!sortBy) return -1;
  if (sortBy.key === "home") return recordPct(team.home);
  if (sortBy.key === "road") return recordPct(team.road);
  if (sortBy.key === "division") return recordPct(team.division);
  return recordPct(team.conference);
};

const getSortRecord = (team, sortBy) => {
  if (!sortBy) return null;
  if (sortBy.key === "home") return formatRecord(team.home);
  if (sortBy.key === "road") return formatRecord(team.road);
  if (sortBy.key === "division") return formatRecord(team.division);
  return formatRecord(team.conference);
};

const getTeamKey = (team) => team.id || team.abbreviation || "unknown";

const TeamRow = ({
  team,
  theme,
  colors,
  isFav,
  onPress,
  getTeamLogoUrl,
  isDarkMode,
  rank,
  sortBy,
}) => {
  const clinchCode = team.clinchIndicator
    ? String(team.clinchIndicator).toUpperCase()
    : null;
  const clinchColor =
    clinchCode === "X"
      ? theme.success
      : clinchCode === "*"
        ? colors.primary
        : clinchCode === "Z"
          ? theme.warning
          : clinchCode === "E"
            ? theme.error
            : clinchCode === "Y"
              ? theme.info
              : null;

  const standingsLogoUri = getStandingsLogo(team.logo, isDarkMode);
  const cachedLogoUri =
    getTeamLogoUrl && team.abbreviation
      ? getTeamLogoUrl("nfl", team.abbreviation)
      : null;
  const logoUri = standingsLogoUri || cachedLogoUri;
  const teamColor = NFLService.getTeamColor(team, colors.primary);
  const textOnTeam = getTextOnColor(teamColor);
  const sortRecord = getSortRecord(team, sortBy);
  const gradientId = `nflStandingsGrad-${getTeamKey(team)}`;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={[
        styles.teamRow,
        { backgroundColor: theme.surface },
        clinchColor
          ? { borderLeftColor: clinchColor, borderLeftWidth: 3 }
          : null,
      ]}
    >
      <View style={styles.rightGradientOverlay} pointerEvents="none">
        <Svg width="100%" height="100%" pointerEvents="none">
          <Defs>
            <LinearGradient
              id={gradientId}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="0%"
            >
              <Stop offset="0%" stopColor={teamColor} stopOpacity="0" />
              <Stop offset="100%" stopColor={teamColor} stopOpacity="0.72" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      </View>

      <View style={styles.rankCol}>
        <Text style={[styles.rankText, { color: theme.textSecondary }]}>
          {rank}
        </Text>
      </View>

      {logoUri ? (
        <Image
          cachePolicy="memory-disk"
          source={{ uri: logoUri }}
          style={styles.teamLogo}
          contentFit="contain"
        />
      ) : (
        <View
          style={[
            styles.teamLogoPlaceholder,
            { backgroundColor: theme.border },
          ]}
        >
          <Text
            style={{
              color: theme.textSecondary,
              fontSize: 9,
              fontWeight: "700",
            }}
          >
            {(team.abbreviation || "NFL").slice(0, 3).toUpperCase()}
          </Text>
        </View>
      )}

      <View style={styles.teamInfo}>
        <Text
          style={[
            styles.teamName,
            { color: isFav ? colors.primary : theme.text },
          ]}
          numberOfLines={1}
        >
          {isFav ? "★ " : ""}
          {clinchCode ? `${clinchCode} - ` : ""}
          {team.displayName}
        </Text>

        {sortBy ? (
          <Text
            style={[
              styles.recordText,
              { color: theme.textSecondary, marginTop: 2 },
            ]}
          >
            {sortRecord}
          </Text>
        ) : (
          <>
            <View style={styles.recordRow}>
              <Text style={[styles.recordText, { color: theme.textSecondary }]}>
                {formatRecord(team)}
              </Text>
              {!!team.streak && (
                <Text
                  style={[
                    styles.streakText,
                    {
                      color: team.streak.startsWith("W")
                        ? theme.success
                        : team.streak.startsWith("L")
                          ? theme.error
                          : theme.textSecondary,
                    },
                  ]}
                >
                  {team.streak}
                </Text>
              )}
            </View>

            <View style={{ flexDirection: "row" }}>
              <Text style={[styles.xrText, { color: theme.textSecondary }]}>
                PF: {team.pointsFor} | PA: {team.pointsAgainst} |{" "}
              </Text>
              <Text
                style={[
                  styles.xrText,
                  {
                    color:
                      team.differential > 0
                        ? theme.success
                        : team.differential < 0
                          ? theme.error
                          : theme.textSecondary,
                  },
                ]}
              >
                {team.differential > 0
                  ? `+${team.differential}`
                  : team.differential}
              </Text>
            </View>
          </>
        )}
      </View>

      {!sortBy && (
        <View style={styles.rightCol}>
          <Text style={[styles.pctValue, { color: textOnTeam }]}>
            {team.winPercentage}
          </Text>
          <Text style={[styles.pctLabel, { color: textOnTeam }]}>PCT</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const NFLStandingsScreen = () => {
  const navigation = useNavigation();
  const { theme, colors, getTeamLogoUrl, isDarkMode } = useTheme();
  const { isFavorite } = useFavorites();
  const { isPro } = useBetSlip();
  const AD_SPACE = 80;

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [standings, setStandings] = useState(null);
  const [sortBy, setSortBy] = useState(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showMode, setShowMode] = useState("division");

  const load = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const data = await NFLService.getStandings();
      const formatted = NFLService.formatStandingsForMobile(data);
      const hasTeams = Object.values(formatted || {}).some((divisions) =>
        Object.values(divisions || {}).some(
          (entries) => (entries || []).length > 0,
        ),
      );

      if (!hasTeams) {
        setStandings(null);
        setMessage("No standings available");
        return;
      }

      setStandings(formatted);
    } catch (e) {
      console.error("Failed to load NFL standings", e);
      setStandings(null);
      setMessage("Failed to load standings. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const teams = useMemo(() => {
    if (!standings) return [];
    const rows = [];
    Object.entries(standings).forEach(([conferenceName, divisions]) => {
      Object.entries(divisions || {}).forEach(([divisionName, entries]) => {
        (entries || []).forEach((entry) => {
          rows.push(normalizeTeam(entry, conferenceName, divisionName));
        });
      });
    });
    return rows;
  }, [standings]);

  const groupedDivisions = useMemo(() => {
    const map = {};
    teams.forEach((team) => {
      const key = team.divisionName || "NFL";
      if (!map[key]) map[key] = [];
      map[key].push(team);
    });

    return Object.entries(map)
      .map(([name, list]) => ({ name, teams: [...list].sort(compareTeams) }))
      .sort((a, b) => {
        const ka = getDivisionSortKey(a.name);
        const kb = getDivisionSortKey(b.name);
        if (ka !== kb) return ka - kb;
        return a.name.localeCompare(b.name);
      });
  }, [teams]);

  const sortedTeams = useMemo(() => {
    if (!sortBy) return [];
    return [...teams].sort((a, b) => {
      const ap = getSortPct(a, sortBy);
      const bp = getSortPct(b, sortBy);
      if (bp !== ap) return bp - ap;
      return compareTeams(a, b);
    });
  }, [teams, sortBy]);

  const teamsByNfl = useMemo(() => [...teams].sort(compareTeams), [teams]);

  const conferenceStandings = useMemo(() => {
    return CONFERENCE_ORDER.map((confKey) => {
      const confTeams = teams.filter(
        (team) => team.conferenceAbbrev === confKey,
      );

      const divisionMap = {};
      confTeams.forEach((team) => {
        const key = team.divisionName || "NFL";
        if (!divisionMap[key]) divisionMap[key] = [];
        divisionMap[key].push(team);
      });

      const divisions = Object.entries(divisionMap)
        .map(([name, list]) => ({ name, teams: [...list].sort(compareTeams) }))
        .sort((a, b) => getDivisionSortKey(a.name) - getDivisionSortKey(b.name));

      const divisionLeaders = divisions
        .map((division) => division.teams[0])
        .filter(Boolean)
        .sort(compareTeams);

      const leaderKeys = new Set(divisionLeaders.map(getTeamKey));

      const wildcardTeams = confTeams
        .filter((team) => !leaderKeys.has(getTeamKey(team)))
        .sort(compareTeams);

      return {
        conferenceAbbrev: confKey,
        conferenceName: `${confKey} Conference`,
        divisionLeaders,
        wildcardTeams,
      };
    });
  }, [teams]);

  const hasData = !loading && !message && teams.length > 0;

  const renderTeamRow = (team, key, rank, activeSort = sortBy) => {
    const teamId =
      team.id || NFL_TEAM_IDS[String(team.abbreviation).toLowerCase()] || null;

    return (
      <TeamRow
        key={key}
        team={team}
        theme={theme}
        colors={colors}
        rank={rank}
        sortBy={activeSort}
        isDarkMode={isDarkMode}
        isFav={!!teamId && isFavorite(teamId, "nfl")}
        getTeamLogoUrl={getTeamLogoUrl}
        onPress={() =>
          navigation.navigate("TeamPage", {
            teamId: teamId || team.abbreviation,
            sport: "nfl",
          })
        }
      />
    );
  };

  const renderSortView = () => {
    if (!sortBy) return null;
    return (
      <View style={styles.divisionContainer}>
        <View
          style={[styles.divisionHeader, { backgroundColor: colors.primary }]}
        >
          <Text allowFontScaling={false} style={styles.divisionTitle}>
            {sortBy.label}
          </Text>
        </View>
        {sortedTeams.map((team, i) =>
          renderTeamRow(team, `sorted-${getTeamKey(team)}-${i}`, i + 1, sortBy),
        )}
      </View>
    );
  };

  const renderDivisionView = () => {
    return groupedDivisions.map((group) => (
      <View key={`div-${group.name}`} style={styles.divisionContainer}>
        <View
          style={[styles.divisionHeader, { backgroundColor: colors.primary }]}
        >
          <Text allowFontScaling={false} style={styles.divisionTitle}>
            {group.name}
          </Text>
        </View>
        {group.teams.map((team, i) =>
          renderTeamRow(team, `${group.name}-${getTeamKey(team)}-${i}`, i + 1, null),
        )}
      </View>
    ));
  };

  const renderByNflView = () => {
    return (
      <View style={styles.divisionContainer}>
        <View
          style={[styles.divisionHeader, { backgroundColor: colors.primary }]}
        >
          <Text allowFontScaling={false} style={styles.divisionTitle}>
            NFL
          </Text>
        </View>
        {teamsByNfl.map((team, i) =>
          renderTeamRow(team, `nfl-${getTeamKey(team)}-${i}`, i + 1, null),
        )}
      </View>
    );
  };

  const renderCutoffMarker = (key) => (
    <View key={key} style={styles.cutoffRow}>
      <View style={[styles.cutoffLine, { backgroundColor: theme.error }]} />
      <Text style={[styles.cutoffText, { color: theme.error }]}>CUTOFF</Text>
      <View style={[styles.cutoffLine, { backgroundColor: theme.error }]} />
    </View>
  );

  const renderByWildcardView = () => {
    return conferenceStandings.map((conference) => (
      <View
        key={`conf-${conference.conferenceAbbrev}`}
        style={styles.conferenceContainer}
      >
        <View
          style={[styles.divisionHeader, { backgroundColor: colors.primary }]}
        >
          <Text allowFontScaling={false} style={styles.divisionTitle}>
            {conference.conferenceName}
          </Text>
        </View>

        <View
          style={[
            styles.subHeader,
            { borderColor: theme.border, backgroundColor: theme.surface },
          ]}
        >
          <Text style={[styles.subHeaderText, { color: theme.text }]}>
            Division Leaders
          </Text>
        </View>

        {conference.divisionLeaders.map((team, idx) =>
          renderTeamRow(
            team,
            `conf-leader-${conference.conferenceAbbrev}-${getTeamKey(team)}-${idx}`,
            idx + 1,
            null,
          ),
        )}

        <View
          style={[
            styles.subHeader,
            { borderColor: theme.border, backgroundColor: theme.surface },
          ]}
        >
          <Text style={[styles.subHeaderText, { color: theme.text }]}>
            Wild Card
          </Text>
        </View>

        {conference.wildcardTeams.flatMap((team, idx, arr) => {
          const row = renderTeamRow(
            team,
            `conf-wc-row-${conference.conferenceAbbrev}-${getTeamKey(team)}-${idx}`,
            idx + 1,
            null,
          );

          const shouldCutoff = idx === 2 && arr.length > 3;

          return shouldCutoff
            ? [
                row,
                renderCutoffMarker(
                  `cutoff-${conference.conferenceAbbrev}-${idx}`,
                ),
              ]
            : [row];
        })}
      </View>
    ));
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.sortByBar,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
        <Text style={[styles.sortByLabel, { color: theme.text }]}>Sort By</Text>
        <TouchableOpacity
          onPress={() => setDropdownOpen((v) => !v)}
          style={[
            styles.sortByButton,
            { backgroundColor: theme.background, borderColor: theme.border },
          ]}
        >
          <Text
            style={[
              styles.sortByButtonText,
              { color: sortBy ? colors.primary : theme.textSecondary },
            ]}
          >
            {sortBy ? sortBy.label : "Default"}
          </Text>
          <Text
            style={{ color: theme.textSecondary, marginLeft: 4, fontSize: 11 }}
          >
            {dropdownOpen ? "▲" : "▼"}
          </Text>
        </TouchableOpacity>
        {!!sortBy && (
          <TouchableOpacity
            onPress={() => setSortBy(null)}
            style={styles.clearSortBtn}
          >
            <Text
              style={{
                color: theme.error ?? "#e55",
                fontSize: 12,
                fontWeight: "700",
              }}
            >
              ✕ CLEAR
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {dropdownOpen && (
        <View
          style={[
            styles.dropdown,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {SORT_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              style={[
                styles.dropdownItem,
                sortBy?.key === opt.key && {
                  backgroundColor: colors.primary + "22",
                },
              ]}
              onPress={() => {
                setSortBy(opt);
                setDropdownOpen(false);
              }}
            >
              <Text
                style={[
                  styles.dropdownItemText,
                  {
                    color:
                      sortBy?.key === opt.key ? colors.primary : theme.text,
                  },
                ]}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {loading && (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}

      {!loading && !!message && (
        <View style={styles.centered}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            {message}
          </Text>
          <TouchableOpacity onPress={load} style={{ marginTop: 12 }}>
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              Retry
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {hasData && (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: 16 }]}
          onScrollBeginDrag={() => dropdownOpen && setDropdownOpen(false)}
        >
          {sortBy
            ? renderSortView()
            : showMode === "wildcard"
              ? renderByWildcardView()
              : showMode === "nfl"
                ? renderByNflView()
                : renderDivisionView()}

          <View
            style={[styles.legendContainer, { backgroundColor: theme.surface }]}
          >
            <Text
              allowFontScaling={false}
              style={[styles.legendTitle, { color: colors.primary }]}
            >
              Legend
            </Text>
            <View style={styles.legendItems}>
              {[
                {
                  color: colors.primary,
                  label: "* - Clinched Division and Home Field",
                },
                { color: theme.success, label: "X - Clinched Playoffs" },
                { color: theme.warning, label: "Z - Clinched Division" },
                { color: theme.info, label: "Y - Clinched Wild Card" },
                { color: theme.error, label: "E - Eliminated" },
              ].map(({ color, label }) => (
                <View key={label} style={styles.legendItem}>
                  <View
                    style={[styles.legendSwatch, { backgroundColor: color }]}
                  />
                  <Text
                    allowFontScaling={false}
                    style={[styles.legendLabel, { color: theme.text }]}
                  >
                    {label}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      )}

      {hasData && (
        <View
          style={[
            styles.showBar,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              marginBottom: isPro ? 0 : AD_SPACE - 13,
            },
          ]}
        >
          <Text style={[styles.showLabel, { color: theme.textSecondary }]}>
            Show
          </Text>
          {[
            { key: "division", label: "By Division" },
            { key: "wildcard", label: "By Wild Card" },
            { key: "nfl", label: "By NFL" },
          ].map(({ key, label }) => {
            const isActive = showMode === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => {
                  setShowMode(key);
                  setSortBy(null);
                }}
                style={[
                  styles.showButton,
                  isActive
                    ? { backgroundColor: colors.primary }
                    : {
                        backgroundColor: "transparent",
                        borderColor: theme.border,
                        borderWidth: 1,
                      },
                ]}
              >
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.showButtonText,
                    { color: isActive ? "#fff" : theme.text },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {!isPro && (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: "center",
          }}
        >
          <BannerAdWrapper />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  emptyText: { fontSize: 16, textAlign: "center" },

  sortByBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  sortByLabel: { fontSize: 14, fontWeight: "600" },
  sortByButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  sortByButtonText: { fontSize: 13, fontWeight: "500" },
  clearSortBtn: {
    marginLeft: "auto",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },

  dropdown: {
    marginHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    zIndex: 10,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  dropdownItem: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  dropdownItemText: { fontSize: 14 },

  scrollContent: { paddingVertical: 8, paddingBottom: 16 },
  divisionContainer: { marginBottom: 16 },
  conferenceContainer: { marginBottom: 16 },
  divisionHeader: {
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 6,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  divisionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#fff",
    textAlign: "center",
  },
  subHeader: {
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 8,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  subHeaderText: {
    fontSize: 13,
    fontWeight: "700",
  },

  teamRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingRight: 12,
    paddingLeft: 10,
    marginHorizontal: 12,
    marginBottom: 2,
    borderRadius: 8,
    overflow: "hidden",
  },
  rightGradientOverlay: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: "44%",
  },
  rankCol: { width: 22, marginRight: 8, alignItems: "center" },
  rankText: { fontSize: 13, fontWeight: "600" },
  teamLogo: { width: 40, height: 40, marginRight: 10 },
  teamLogoPlaceholder: {
    width: 40,
    height: 40,
    marginRight: 10,
    borderRadius: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  teamInfo: { flex: 1 },
  teamName: { fontSize: 15, fontWeight: "600" },
  recordRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  recordText: { fontSize: 12 },
  streakText: { fontSize: 12, fontWeight: "600" },
  xrText: { fontSize: 11, marginTop: 2 },
  rightCol: { alignItems: "flex-end", minWidth: 44 },
  pctValue: {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
  pctLabel: {
    fontSize: 9,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 1,
  },

  cutoffRow: {
    marginHorizontal: 12,
    marginVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  cutoffLine: {
    flex: 1,
    height: 2,
  },
  cutoffText: {
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 1,
    marginHorizontal: 12,
  },

  legendContainer: {
    marginHorizontal: 12,
    marginTop: 12,
    padding: 12,
    borderRadius: 6,
    marginBottom: 8,
  },
  legendTitle: { fontSize: 14, fontWeight: "700", marginBottom: 8 },
  legendItems: { flexDirection: "column" },
  legendItem: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  legendSwatch: { width: 16, height: 16, borderRadius: 4, marginRight: 8 },
  legendLabel: { fontSize: 12 },

  showBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 6,
  },
  showLabel: {
    fontSize: 13,
    fontWeight: "600",
    marginRight: 2,
  },
  showButton: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 20,
    alignItems: "center",
  },
  showButtonText: {
    fontSize: 11,
    fontWeight: "600",
  },
});

export default NFLStandingsScreen;
