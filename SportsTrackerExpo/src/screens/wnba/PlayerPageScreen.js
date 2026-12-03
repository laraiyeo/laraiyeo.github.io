import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import * as Sharing from "expo-sharing";
import ViewShot from "react-native-view-shot";
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { WNBAService } from "../../services/WNBAService";

const { width } = require("react-native").Dimensions.get("window");
const TAB_BUTTON_WIDTH = Math.max(92, Math.floor(width / 4.1));

const TABS = ["Player", "Game Log", "Career", "Splits", "Awards"];
const GAME_LOG_PAGE_SIZE = 15;

const ESPN_ATHLETE_BASE =
  "https://site.api.espn.com/apis/common/v3/sports/basketball/wnba/athletes";

const getTextOnColor = (hex) => {
  if (!hex || typeof hex !== "string" || !hex.startsWith("#")) return "#FFFFFF";
  const c = hex.replace("#", "").padEnd(6, "0");
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return "#FFFFFF";
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.5 ? "#000000" : "#FFFFFF";
};

const getCurrentDateLines = () => {
  const now = new Date();
  return {
    monthDay: now.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    year: now.toLocaleDateString("en-US", { year: "numeric" }),
  };
};

const toLabel = (key) =>
  String(key || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");

const fmtPct = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "-";
  return `${(n * 100).toFixed(1)}%`;
};

const fmtPlusMinus = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "-";
  return n > 0 ? `+${n}` : String(n);
};

const getWnbaTeamLogoUrl = (abbr, isDarkMode) => {
  const clean = String(abbr || "")
    .trim()
    .toLowerCase();
  if (!clean) return null;
  return `https://a.espncdn.com/i/teamlogos/wnba/500${isDarkMode ? "-dark" : ""}/${clean}.png`;
};

const formatGameDate = (d) => {
  if (!d) return "";
  try {
    return new Date(d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return String(d);
  }
};

const hasValue = (value) => {
  if (value == null) return false;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed !== "" && trimmed !== "-";
  }
  if (typeof value === "number") return Number.isFinite(value);
  return true;
};

// Basketball stat categories. ESPN's NBA/WNBA payloads use the same three
// buckets for every player, so the "primary" category is always `averages`.
const getPrimaryCategory = () => "averages";

const CATEGORY_ALIASES = {
  averages: "averages",
  totals: "totals",
  miscellaneous: "miscellaneous",
};

const canonicalCategory = (name) =>
  CATEGORY_ALIASES[String(name || "").toLowerCase()] || "";

// Short box-score labels keyed by stat name. The same stat appears under
// different names across the averages, totals, game-log and splits payloads,
// so every variant is listed here. The lookup is deliberately flat: a stat
// name always maps to the same short label no matter which category (or which
// payload) it came from, so nothing can fall through to the long display name.
const STAT_LABELS = {
  gamesPlayed: "GP",
  gamesStarted: "GS",
  avgMinutes: "MIN",
  minutes: "MIN",
  "avgFieldGoalsMade-avgFieldGoalsAttempted": "FG",
  "fieldGoalsMade-fieldGoalsAttempted": "FG",
  fieldGoalPct: "FG%",
  "avgThreePointFieldGoalsMade-avgThreePointFieldGoalsAttempted": "3PT",
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": "3PT",
  threePointFieldGoalPct: "3P%",
  threePointPct: "3P%",
  "avgFreeThrowsMade-avgFreeThrowsAttempted": "FT",
  "freeThrowsMade-freeThrowsAttempted": "FT",
  "Free Throws Made-Attempted Per Game": "FT",
  freeThrowPct: "FT%",
  avgOffensiveRebounds: "OR",
  offensiveRebounds: "OR",
  avgDefensiveRebounds: "DR",
  defensiveRebounds: "DR",
  avgRebounds: "REB",
  totalRebounds: "REB",
  avgAssists: "AST",
  assists: "AST",
  avgBlocks: "BLK",
  blocks: "BLK",
  avgSteals: "STL",
  steals: "STL",
  avgFouls: "PF",
  fouls: "PF",
  avgTurnovers: "TO",
  turnovers: "TO",
  avgPoints: "PTS",
  points: "PTS",
  doubleDouble: "DD2",
  tripleDouble: "TD3",
  disqualifications: "DQ",
  ejections: "EJECT",
  technicalFouls: "TECH",
  flagrantFouls: "FLAG",
  assistTurnoverRatio: "AST/TO",
  stealTurnoverRatio: "STL/TO",
  scoringEfficiency: "SC-EFF",
  shootingEfficiency: "SH-EFF",
};

// Prefix applied to a colliding label from a non-primary category.
const CATEGORY_PREFIX = {
  averages: "AVG",
  totals: "TOT",
  miscellaneous: "MISC",
};

const getBaseLabel = (name) => STAT_LABELS[name] || toLabel(name);

// Build unique column metadata from parallel label/name arrays.
// Labels follow the GameDetails box-score wording: the primary category keeps
// the plain label (e.g. "PTS") while a colliding label from a secondary
// category gets a prefix (e.g. "TOT PTS").
const buildColumnMeta = (labels, names, displayNames, categories, position) => {
  const primaryCategory = getPrimaryCategory(position);
  const catList = categories || [];

  // Map each flat stat index back to its category using cumulative counts.
  const catForIndex = [];
  let cursor = 0;
  catList.forEach((c) => {
    const count = Number(c?.count) || 0;
    for (let k = 0; k < count; k += 1) catForIndex[cursor + k] = c;
    cursor += count;
  });

  const meta = (names || []).map((name, i) => {
    const cat = catForIndex[i] || null;
    // Game-log and splits payloads carry no category metadata, so fall back to
    // the primary category to keep the short box-score labels.
    const catKey = canonicalCategory(cat?.name) || primaryCategory || "";
    return {
      index: i,
      name,
      label: getBaseLabel(name),
      longLabel: displayNames?.[i] || toLabel(name),
      category: cat?.displayName || "",
      categoryKey: catKey,
    };
  });

  // Count label collisions, then prefix the non-primary duplicates.
  const counts = {};
  meta.forEach((col) => {
    counts[col.label] = (counts[col.label] || 0) + 1;
  });

  meta.forEach((col) => {
    if (counts[col.label] < 2) return;
    if (!primaryCategory || col.categoryKey === primaryCategory) return;
    const prefix = CATEGORY_PREFIX[col.categoryKey];
    if (prefix) col.label = `${prefix} ${col.label}`;
  });

  return meta;
};

// Flatten every category of a stats payload into position-aware columns.
// The same stat name can appear in several categories (e.g. `fieldGoalPct` in
// both averages and totals); the primary category's copy wins so labels stay
// unique and the headline picker can look stats up by name.
const buildStatsColumns = (statsPayload, position) => {
  const cats = statsPayload?.categories || [];
  const primaryCategory = getPrimaryCategory(position);
  const all = [];

  cats.forEach((cat, catIdx) => {
    const catKey = canonicalCategory(cat?.name);
    const names = cat?.names || [];
    const displayNames = cat?.displayNames || [];
    names.forEach((name, i) => {
      all.push({
        catIndex: catIdx,
        index: i,
        name,
        label: getBaseLabel(name),
        longLabel: displayNames[i] || toLabel(name),
        category: cat?.displayName || "",
        categoryKey: catKey,
      });
    });
  });

  const byName = {};
  all.forEach((col) => {
    const existing = byName[col.name];
    if (!existing) {
      byName[col.name] = col;
      return;
    }
    if (
      primaryCategory &&
      col.categoryKey === primaryCategory &&
      existing.categoryKey !== primaryCategory
    ) {
      byName[col.name] = col;
    }
  });

  const columns = Object.values(byName);

  const counts = {};
  columns.forEach((col) => {
    counts[col.label] = (counts[col.label] || 0) + 1;
  });

  columns.forEach((col) => {
    if (counts[col.label] < 2) return;
    if (!primaryCategory || col.categoryKey === primaryCategory) return;
    const prefix = CATEGORY_PREFIX[col.categoryKey];
    if (prefix) col.label = `${prefix} ${col.label}`;
  });

  return columns;
};

// Merge per-season rows across all stat categories.
// Rows are keyed by season + team so multi-team seasons stay separate.
const buildCareerRows = (statsPayload, position) => {
  const cats = statsPayload?.categories || [];
  const teams = statsPayload?.teams || {};
  const columns = buildStatsColumns(statsPayload, position);
  const bySeason = {};

  cats.forEach((cat, catIdx) => {
    const catColumns = columns.filter((c) => c.catIndex === catIdx);

    (cat?.statistics || []).forEach((row) => {
      const year = row?.season?.displayName || row?.season?.year;
      if (!year) return;
      const slug = row?.teamSlug || "";
      // ESPN emits a "<year> Totals" pseudo-row for multi-team seasons; the
      // per-team rows above already cover it.
      if (/ totals$/i.test(slug)) return;
      const key = `${year}|${slug}`;
      if (!bySeason[key]) {
        const teamMeta = slug ? teams[slug] : null;
        bySeason[key] = {
          key,
          year: String(year),
          teamId: row?.teamId,
          teamSlug: slug,
          teamName:
            teamMeta?.displayName ||
            teamMeta?.shortDisplayName ||
            teamMeta?.name ||
            "",
          teamAbbrev: teamMeta?.abbreviation || "",
          position: row?.position,
          stats: {},
        };
      }
      catColumns.forEach((col) => {
        const raw = row?.stats?.[col.index];
        if (!hasValue(raw)) return;
        bySeason[key].stats[col.name] = {
          label: col.label,
          longLabel: col.longLabel,
          category: col.category,
          value: raw,
        };
      });
    });
  });

  return Object.values(bySeason).sort((a, b) => {
    const diff = Number(b.year) - Number(a.year);
    if (diff !== 0) return diff;
    return String(a.teamName).localeCompare(String(b.teamName));
  });
};

// Merge career totals across all stat categories.
const buildCareerTotals = (statsPayload, position) => {
  const cats = statsPayload?.categories || [];
  const columns = buildStatsColumns(statsPayload, position);
  const totals = {};

  cats.forEach((cat, catIdx) => {
    const raw = cat?.totals;
    if (!Array.isArray(raw)) return;
    columns
      .filter((c) => c.catIndex === catIdx)
      .forEach((col) => {
        const v = raw[col.index];
        if (!hasValue(v)) return;
        totals[col.name] = {
          label: col.label,
          longLabel: col.longLabel,
          category: col.category,
          value: v,
        };
      });
  });

  return totals;
};

// Merge game-log stat arrays across categories, keyed by eventId.
const buildGameLog = (gamelog, position) => {
  const labels = gamelog?.labels || [];
  const names = gamelog?.names || [];
  const displayNames = gamelog?.displayNames || [];
  const categories = gamelog?.categories || [];
  const events = gamelog?.events || {};
  const seasonType = (gamelog?.seasonTypes || [])[0];
  const merged = {};

  (seasonType?.categories || []).forEach((cat) => {
    (cat?.events || []).forEach((ev) => {
      const id = ev?.eventId;
      if (!id) return;
      if (!merged[id]) merged[id] = [];
      merged[id].push(...(ev?.stats || []));
    });
  });

  const rows = Object.entries(merged).map(([eventId, stats]) => {
    const meta = events[eventId] || {};
    return {
      eventId,
      stats,
      week: meta.week,
      atVs: meta.atVs,
      gameDate: meta.gameDate,
      score: meta.score,
      gameResult: meta.gameResult,
      opponent: meta.opponent || null,
    };
  });

  rows.sort((a, b) => new Date(b.gameDate || 0) - new Date(a.gameDate || 0));

  return {
    columns: buildColumnMeta(
      labels,
      names,
      displayNames,
      categories,
      position,
    ),
    rows,
  };
};

// True when any of the given columns has a non-zero value in some game.
const hasColumnActivity = (columns, rows) => {
  if (!rows || rows.length === 0) return true;
  return columns.some((col) =>
    rows.some((row) => {
      const raw = row?.stats?.[col.index];
      if (raw == null) return false;
      const n = Number(String(raw).replace(/,/g, ""));
      return Number.isFinite(n) ? n !== 0 : String(raw).trim() !== "";
    }),
  );
};

// Pick the 4 most meaningful game-log columns for the card headline.
const pickGameLogColumns = (columns, position, rows) => {
  const preferredNames = [
    "points",
    "totalRebounds",
    "assists",
    "minutes",
    "steals",
    "blocks",
    "turnovers",
    "fieldGoalsMade-fieldGoalsAttempted",
    "threePointFieldGoalsMade-threePointFieldGoalsAttempted",
    "freeThrowsMade-freeThrowsAttempted",
  ];

  const picked = [];
  preferredNames.forEach((name) => {
    const col = columns.find((c) => c.name === name);
    if (col && !picked.includes(col)) picked.push(col);
  });

  for (let i = 0; i < columns.length && picked.length < 4; i += 1) {
    if (!picked.includes(columns[i])) picked.push(columns[i]);
  }

  return picked.slice(0, 4);
};

// Headline stat names in priority order for the season/career chips.
const HEADLINE_NAMES = [
  "gamesPlayed",
  "avgPoints",
  "avgRebounds",
  "avgAssists",
  "avgSteals",
  "avgBlocks",
  "avgMinutes",
  "fieldGoalPct",
  "threePointFieldGoalPct",
  "freeThrowPct",
  "avgTurnovers",
  "avgFouls",
  "doubleDouble",
  "tripleDouble",
];

// Pick up to `limit` headline stats from a career row's stat map.
const pickCareerHeadline = (stats, position, limit = 5) => {
  const keys = [];
  HEADLINE_NAMES.forEach((name) => {
    if (keys.length >= limit) return;
    if (keys.includes(name)) return;
    if (stats?.[name] && hasValue(stats[name].value)) keys.push(name);
  });

  if (keys.length < limit) {
    Object.keys(stats || {}).forEach((name) => {
      if (keys.length >= limit) return;
      if (keys.includes(name)) return;
      if (hasValue(stats[name].value)) keys.push(name);
    });
  }

  return keys;
};

const WNBAPlayerPageScreen = ({ route, navigation }) => {
  const { playerId, playerName: routePlayerName } = route.params ?? {};
  const { theme, colors, isDarkMode } = useTheme();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [athlete, setAthlete] = useState(null);
  const [gamelog, setGamelog] = useState(null);
  const [statsPayload, setStatsPayload] = useState(null);
  const [splitsPayload, setSplitsPayload] = useState(null);
  const [bio, setBio] = useState(null);
  const [activeTab, setActiveTab] = useState("Player");
  const [headerHeight, setHeaderHeight] = useState(170);
  const [gameLogPage, setGameLogPage] = useState(0);
  const [seasonShareVisible, setSeasonShareVisible] = useState(false);
  const [seasonSharing, setSeasonSharing] = useState(false);
  const seasonShareRef = useRef(null);

  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      if (!playerId) {
        setError("Missing player id.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");

      const base = `${ESPN_ATHLETE_BASE}/${encodeURIComponent(playerId)}`;
      const safeJson = (url) =>
        fetch(url)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);

      try {
        const [athleteRes, gamelogRes, statsRes, splitsRes, bioRes] =
          await Promise.all([
            safeJson(base),
            safeJson(`${base}/gamelog`),
            safeJson(`${base}/stats`),
            safeJson(`${base}/splits`),
            safeJson(`${base}/bio`),
          ]);

        if (!mounted) return;

        if (!athleteRes?.athlete) {
          throw new Error("Player data unavailable.");
        }

        setAthlete(athleteRes.athlete);
        setGamelog(gamelogRes);
        setStatsPayload(statsRes);
        setSplitsPayload(splitsRes);
        setBio(bioRes);
      } catch (e) {
        if (!mounted) return;
        setError(e?.message || "Failed to load player data.");
      } finally {
        if (mounted) setLoading(false);
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [playerId]);

  const info = athlete;

  const displayName =
    String(info?.fullName || "").trim() ||
    `${String(info?.firstName || "").trim()} ${String(info?.lastName || "").trim()}`.trim() ||
    routePlayerName ||
    "Player";

  const teamAbbrev = String(info?.team?.abbreviation || "WNBA").toUpperCase();
  const teamName = info?.team?.displayName || "";
  const teamColor = WNBAService.getTeamColor(teamAbbrev, colors.primary);
  const headerTextColor = getTextOnColor(teamColor);
  const teamLogo = getWnbaTeamLogoUrl(teamAbbrev, isDarkMode);
  const headshot = info?.headshot?.href || info?.headshot || null;

  const positionAbbrev = String(info?.position?.abbreviation || "").toUpperCase();
  const positionName = info?.position?.displayName || info?.position?.name || "";

  const headerBadge = [
    positionAbbrev,
    positionName,
    info?.jersey ? `#${info.jersey}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const seasonStats = info?.statsSummary?.statistics || [];

  const careerTotals = useMemo(
    () => buildCareerTotals(statsPayload, positionAbbrev),
    [statsPayload, positionAbbrev],
  );

  const careerRows = useMemo(
    () => buildCareerRows(statsPayload, positionAbbrev),
    [statsPayload, positionAbbrev],
  );

  // The ESPN summary only carries 4 headline stats, so top up from the
  // current-season rows of the full stats payload to reach 8 chips.
  const topChips = useMemo(() => {
    const chips = [];
    const seen = new Set();

    const push = (label, value) => {
      if (!hasValue(value)) return;
      const key = String(label);
      if (seen.has(key)) return;
      seen.add(key);
      chips.push({ label, value });
    };

    seasonStats.forEach((s) => {
      push(
        getBaseLabel(s?.name) || s?.abbreviation || toLabel(s?.name),
        s?.displayValue ?? s?.value,
      );
    });

    if (chips.length < 8) {
      const currentYear = String(new Date().getFullYear());
      const seasonRow =
        careerRows.find((r) => r.year === currentYear) || careerRows[0];
      if (seasonRow) {
        const candidates = Object.values(seasonRow.stats);
        // Prefer stats the player actually recorded over zeroes.
        const isZero = (v) => Number(String(v).replace(/,/g, "")) === 0;
        const ordered = [
          ...candidates.filter((s) => !isZero(s.value)),
          ...candidates.filter((s) => isZero(s.value)),
        ];
        ordered.forEach((s) => {
          if (chips.length >= 8) return;
          push(s.label, s.value);
        });
      }
    }

    return chips.slice(0, 8);
  }, [seasonStats, careerRows]);

  const careerChips = useMemo(() => {
    const chips = [];
    const seen = new Set();
    const isZero = (v) => Number(String(v).replace(/,/g, "")) === 0;
    const candidates = Object.values(careerTotals).filter((s) =>
      hasValue(s.value),
    );
    const ordered = [
      ...candidates.filter((s) => !isZero(s.value)),
      ...candidates.filter((s) => isZero(s.value)),
    ];
    ordered.forEach((s) => {
      if (chips.length >= 8) return;
      const key = String(s.label);
      if (seen.has(key)) return;
      seen.add(key);
      chips.push({ label: s.label, value: s.value });
    });
    return chips;
  }, [careerTotals]);

  const visibleTopChips = useMemo(
    () => topChips.filter((chip) => hasValue(chip?.value)),
    [topChips],
  );
  const visibleCareerChips = useMemo(
    () => careerChips.filter((chip) => hasValue(chip?.value)),
    [careerChips],
  );

  const gameLogData = useMemo(
    () => buildGameLog(gamelog, positionAbbrev),
    [gamelog, positionAbbrev],
  );
  const gameLogColumns = useMemo(
    () => pickGameLogColumns(gameLogData.columns, positionAbbrev, gameLogData.rows),
    [gameLogData, positionAbbrev],
  );

  const gameLogPages = Math.max(
    1,
    Math.ceil(gameLogData.rows.length / GAME_LOG_PAGE_SIZE),
  );
  const gameLogSlice = gameLogData.rows.slice(
    gameLogPage * GAME_LOG_PAGE_SIZE,
    gameLogPage * GAME_LOG_PAGE_SIZE + GAME_LOG_PAGE_SIZE,
  );

  const stickyThreshold = Math.max(headerHeight - 40, 90);
  const stickyOpacity = scrollY.interpolate({
    inputRange: [stickyThreshold, stickyThreshold + 40],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const stickyMiniHeight = scrollY.interpolate({
    inputRange: [stickyThreshold, stickyThreshold + 40],
    outputRange: [0, 56],
    extrapolate: "clamp",
  });

  const seasonShareStats = useMemo(() => {
    const chips = [...visibleTopChips, ...visibleCareerChips];
    return chips.slice(0, 9).map((c) => ({
      label: c.label,
      value: c.value,
    }));
  }, [visibleTopChips, visibleCareerChips]);

  const shareTopStats = useMemo(
    () => visibleTopChips.slice(0, 3),
    [visibleTopChips],
  );

  const handleSeasonShare = async () => {
    if (!seasonShareRef.current || seasonSharing) return;
    try {
      setSeasonSharing(true);
      await new Promise((res) => setTimeout(res, 280));
      const uri = await seasonShareRef.current.capture();
      await Sharing.shareAsync(uri, { mimeType: "image/png" });
    } catch (e) {
      console.warn("WNBA player share failed", e);
    } finally {
      setSeasonSharing(false);
    }
  };

  const renderStatBubble = (title, chips, showShareButton = false) => (
    <View
      style={[
        styles.bubble,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <View style={styles.bubbleHeaderRow}>
        <Text style={[styles.bubbleTitle, { color: theme.textSecondary }]}>
          {title}
        </Text>
        {showShareButton ? (
          <TouchableOpacity
            onPress={() => setSeasonShareVisible(true)}
            style={[
              styles.seasonShareBtn,
              { borderColor: theme.border, backgroundColor: teamColor },
            ]}
            activeOpacity={0.75}
          >
            <Text style={[styles.seasonShareBtnText, { color: "#fff" }]}>
              Share
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.chipsGrid}>
        {chips.map((chip, idx) => (
          <View
            key={`${title}-${chip.label}-${idx}`}
            style={[styles.chip, { backgroundColor: theme.background }]}
          >
            <Text style={[styles.chipValue, { color: theme.text }]}>
              {chip.value ?? "-"}
            </Text>
            <Text style={[styles.chipLabel, { color: theme.textSecondary }]}>
              {chip.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );

  const renderPlayerTab = () => (
    <View style={styles.tabWrap}>
      {visibleTopChips.length > 0
        ? renderStatBubble("Season", visibleTopChips, true)
        : null}
      {visibleCareerChips.length > 0
        ? renderStatBubble("Career Totals", visibleCareerChips)
        : null}

      <View
        style={[
          styles.bubble,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.bubbleTitle, { color: theme.text }]}>Bio</Text>
        {[
          ["Height", info?.displayHeight || "-"],
          ["Weight", info?.displayWeight || "-"],
          ["Age", info?.age != null ? String(info.age) : "-"],
          ["Position", positionName || "-"],
          ["College", info?.college?.name || info?.college || "-"],
          ["Experience", info?.displayExperience || "-"],
          ["Draft", info?.displayDraft || "Undrafted / N/A"],
          ["Birth Date", info?.displayDOB || "-"],
          ["Birth Place", info?.displayBirthPlace || "-"],
        ].map(([k, v], idx, arr) => (
          <View
            key={k}
            style={[
              styles.bioRow,
              idx !== arr.length - 1 && {
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.bioKey, { color: theme.textSecondary }]}>
              {k}
            </Text>
            <Text style={[styles.bioVal, { color: theme.text }]}>{v}</Text>
          </View>
        ))}
      </View>
    </View>
  );

  const renderGameLogTab = () => (
    <View style={{ paddingTop: 6, paddingBottom: 40 }}>
      {gameLogSlice.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No game log entries.
          </Text>
        </View>
      ) : (
        gameLogSlice.map((entry, idx) => {
          const opponentAbbrev = String(
            entry?.opponent?.abbreviation || "",
          ).toUpperCase();
          const opponentName = entry?.opponent?.displayName || "Opponent";
          const oppLogoUrl = getWnbaTeamLogoUrl(opponentAbbrev, isDarkMode);
          const playerTeamLogoUrl = getWnbaTeamLogoUrl(teamAbbrev, isDarkMode);
          const oppColor = WNBAService.getTeamColor(
            opponentAbbrev,
            "#888888",
          );
          const prefix = entry?.atVs === "@" ? "@" : "vs";
          const gradId = `wnba_gl_${idx}`;

          return (
            <View key={`gamelog-${idx}-${entry.eventId}`} style={styles.cardWrap}>
              <TouchableOpacity
                style={[styles.card, { backgroundColor: theme.surface }]}
                activeOpacity={0.75}
                onPress={() =>
                  entry.eventId != null &&
                  navigation.navigate("GameDetails", {
                    sport: "wnba",
                    gameId: String(entry.eventId),
                  })
                }
              >
                <Svg
                  style={StyleSheet.absoluteFill}
                  width="100%"
                  height="100%"
                  pointerEvents="none"
                >
                  <Defs>
                    <SvgLinearGradient
                      id={gradId}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="0%"
                    >
                      <Stop
                        offset="0%"
                        stopColor={teamColor}
                        stopOpacity="0.15"
                      />
                      <Stop
                        offset="40%"
                        stopColor={theme.surface}
                        stopOpacity="0"
                      />
                      <Stop
                        offset="60%"
                        stopColor={theme.surface}
                        stopOpacity="0"
                      />
                      <Stop
                        offset="100%"
                        stopColor={oppColor}
                        stopOpacity="0.15"
                      />
                    </SvgLinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill={`url(#${gradId})`} />
                </Svg>

                <View style={styles.cardInner}>
                  <View style={styles.leftCol}>
                    <Text
                      allowFontScaling={false}
                      style={[styles.dateText, { color: theme.textSecondary }]}
                      numberOfLines={2}
                    >
                      {formatGameDate(entry.gameDate)}
                    </Text>
                    {playerTeamLogoUrl ? (
                      <Image
                        source={{ uri: playerTeamLogoUrl }}
                        style={styles.leftLogo}
                        contentFit="contain"
                      />
                    ) : (
                      <View
                        style={[
                          styles.leftLogoFallback,
                          { backgroundColor: `${teamColor}33` },
                        ]}
                      >
                        <Text
                          style={[
                            styles.leftLogoFallbackText,
                            { color: teamColor },
                          ]}
                        >
                          {teamAbbrev}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.middle}>
                    <View style={styles.topStatGrid}>
                      {gameLogColumns.map((col) => (
                        <View key={col.label} style={styles.topStatCell}>
                          <Text
                            allowFontScaling={false}
                            style={[
                              styles.topStatValue,
                              { color: theme.text },
                            ]}
                            numberOfLines={1}
                          >
                            {entry.stats?.[col.index] ?? "-"}
                          </Text>
                          <Text
                            allowFontScaling={false}
                            style={[
                              styles.topStatLabel,
                              { color: theme.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {col.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </View>

                <View
                  style={[
                    styles.oppRow,
                    { borderTopColor: theme.border },
                  ]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.oppPrefix, { color: theme.textSecondary }]}
                  >
                    {prefix}
                  </Text>
                  {oppLogoUrl ? (
                    <Image
                      source={{ uri: oppLogoUrl }}
                      style={styles.oppLogo}
                      contentFit="contain"
                    />
                  ) : (
                    <View
                      style={[
                        styles.oppLogoFallback,
                        { backgroundColor: oppColor },
                      ]}
                    >
                      <Text style={styles.oppLogoFallbackText}>
                        {opponentAbbrev.charAt(0)}
                      </Text>
                    </View>
                  )}
                  <Text
                    allowFontScaling={false}
                    style={[styles.oppName, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {opponentName}
                  </Text>
                  {!!entry.score && (
                    <Text
                      allowFontScaling={false}
                      style={[
                        styles.oppName,
                        {
                          color:
                            entry.gameResult === "W"
                              ? theme.success
                              : entry.gameResult === "L"
                                ? theme.error
                                : theme.textSecondary,
                          fontWeight: "700",
                          flex: 0,
                        },
                      ]}
                    >
                      {entry.gameResult} {entry.score}
                    </Text>
                  )}
                  <Text
                    style={[
                      styles.oppChevron,
                      { color: theme.textTertiary || theme.textSecondary },
                    ]}
                  >
                    ›
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          );
        })
      )}

      {gameLogPages > 1 && (
        <View style={styles.pagination}>
          <TouchableOpacity
            disabled={gameLogPage === 0}
            onPress={() => setGameLogPage((p) => Math.max(0, p - 1))}
            style={[
              styles.pageBtnMlb,
              {
                backgroundColor:
                  gameLogPage === 0 ? theme.border : teamColor,
              },
            ]}
          >
            <Text
              style={[
                styles.pageBtnTextMlb,
                { color: gameLogPage === 0 ? theme.textSecondary : "#fff" },
              ]}
            >
              Prev
            </Text>
          </TouchableOpacity>
          <Text style={[styles.pageLabelMlb, { color: theme.textSecondary }]}>
            {gameLogPage + 1} / {gameLogPages}
          </Text>
          <TouchableOpacity
            disabled={gameLogPage >= gameLogPages - 1}
            onPress={() =>
              setGameLogPage((p) => Math.min(gameLogPages - 1, p + 1))
            }
            style={[
              styles.pageBtnMlb,
              {
                backgroundColor:
                  gameLogPage >= gameLogPages - 1 ? theme.border : teamColor,
              },
            ]}
          >
            <Text
              style={[
                styles.pageBtnTextMlb,
                {
                  color:
                    gameLogPage >= gameLogPages - 1
                      ? theme.textSecondary
                      : "#fff",
                },
              ]}
            >
              Next
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  const renderCareerTab = () => {
    if (careerRows.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No career data available.
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.careerContainer}>
        {visibleCareerChips.length > 0 ? (
          <View
            style={[styles.careerBubble, { backgroundColor: theme.surface }]}
          >
            <View
              style={[
                styles.careerBubbleHeader,
                {
                  borderBottomColor: teamColor,
                  backgroundColor: `${teamColor}33`,
                },
              ]}
            >
              <Text
                style={[
                  styles.careerBubbleTitle,
                  { color: theme.textSecondary },
                ]}
              >
                Career Totals
              </Text>
            </View>

            <View style={styles.careerTotalsRow}>
              <View style={styles.careerTotalsInfo}>
                <Text
                  style={[styles.careerRowTeam, { color: theme.text }]}
                  numberOfLines={1}
                >
                  All Games
                </Text>
                <Text
                  style={[styles.careerRowYear, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  WNBA Career
                </Text>
              </View>
              <View style={styles.careerTotalsGrid}>
                {visibleCareerChips.map((chip, idx) => (
                  <View
                    key={`career-total-${chip.label}-${idx}`}
                    style={styles.careerTotalsCell}
                  >
                    <Text
                      style={[styles.careerRowStatVal, { color: theme.text }]}
                    >
                      {chip.value ?? "-"}
                    </Text>
                    <Text
                      style={[
                        styles.careerRowStatLbl,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        ) : null}

        <View style={[styles.careerBubble, { backgroundColor: theme.surface }]}>
          <View
            style={[
              styles.careerBubbleHeader,
              {
                borderBottomColor: teamColor,
                backgroundColor: `${teamColor}33`,
              },
            ]}
          >
            <Text
              style={[styles.careerBubbleTitle, { color: theme.textSecondary }]}
            >
              Season by Season
            </Text>
          </View>

          {[...careerRows].reverse().map((row, idx) => {
            const headlineKeys = pickCareerHeadline(
              row.stats,
              row.position || positionAbbrev,
              5,
            );
            const rowAbbrev = row.teamAbbrev || teamAbbrev;
            const rowColor = WNBAService.getTeamColor(rowAbbrev, teamColor);
            const rowLogo = getWnbaTeamLogoUrl(rowAbbrev, isDarkMode);
            const teamLabel =
              row.teamName || row.teamAbbrev || positionAbbrev || "Team";

            return (
              <View
                key={`career-${row.key}`}
                style={[
                  styles.careerYearRow,
                  idx < careerRows.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                {rowLogo ? (
                  <Image
                    source={{ uri: rowLogo }}
                    style={styles.careerRowLogo}
                    contentFit="contain"
                  />
                ) : (
                  <View
                    style={[
                      styles.careerRowLogoFallback,
                      { backgroundColor: `${rowColor}33` },
                    ]}
                  >
                    <Text
                      style={[
                        styles.careerRowLogoFallbackText,
                        { color: rowColor },
                      ]}
                    >
                      {rowAbbrev}
                    </Text>
                  </View>
                )}

                <View style={styles.careerRowInfo}>
                  <Text
                    style={[styles.careerRowTeam, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {teamLabel}
                  </Text>
                  <Text
                    style={[styles.careerRowYear, { color: theme.textSecondary }]}
                  >
                    {row.year}
                  </Text>
                </View>

                <View style={styles.careerRowStats}>
                  {headlineKeys.map((k) => (
                    <View key={k} style={styles.careerRowStatCell}>
                      <Text
                        style={[styles.careerRowStatVal, { color: theme.text }]}
                      >
                        {row.stats[k].value}
                      </Text>
                      <Text
                        style={[
                          styles.careerRowStatLbl,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {row.stats[k].label}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  const renderSplitsTab = () => {
    const splitCats = splitsPayload?.splitCategories || [];
    const labels = splitsPayload?.labels || [];
    const names = splitsPayload?.names || [];
    const displayNames = splitsPayload?.displayNames || [];
    const categories = splitsPayload?.categories || [];

    if (splitCats.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No split data available.
          </Text>
        </View>
      );
    }

    const splitColumns = buildColumnMeta(
      labels,
      names,
      displayNames,
      categories,
      positionAbbrev,
    );
    const headlineCols = pickGameLogColumns(splitColumns, positionAbbrev);

    // ESPN labels the first split bucket "split"; give it a readable title.
    const splitTitle = (cat) => {
      const raw = String(cat?.displayName || cat?.name || "");
      if (raw.toLowerCase() === "split") return "Overall";
      return toLabel(raw);
    };

    return (
      <View style={styles.careerContainer}>
        {splitCats.map((cat) => (
          <View
            key={`split-${cat.name}`}
            style={[styles.careerBubble, { backgroundColor: theme.surface }]}
          >
            <View
              style={[
                styles.careerBubbleHeader,
                {
                  borderBottomColor: teamColor,
                  backgroundColor: `${teamColor}33`,
                },
              ]}
            >
              <Text
                style={[
                  styles.careerBubbleTitle,
                  { color: theme.textSecondary },
                ]}
              >
                {splitTitle(cat)}
              </Text>
            </View>

            {(cat.splits || []).map((split, idx, arr) => (
              <View
                key={`${cat.name}-${split.displayName}-${idx}`}
                style={[
                  styles.careerYearRow,
                  idx < arr.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                <View style={styles.careerRowInfo}>
                  <Text
                    style={[styles.careerRowTeam, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {split.displayName || "-"}
                  </Text>
                </View>

                <View style={styles.careerRowStats}>
                  {headlineCols.map((col) => (
                    <View key={col.label} style={styles.careerRowStatCell}>
                      <Text
                        style={[
                          styles.careerRowStatVal,
                          { color: theme.text },
                        ]}
                      >
                        {split.stats?.[col.index] ?? "-"}
                      </Text>
                      <Text
                        style={[
                          styles.careerRowStatLbl,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {col.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  };

  const renderAwardsTab = () => {
    const awards = bio?.awards || [];

    if (awards.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No awards listed.
          </Text>
        </View>
      );
    }

    const grouped = {};
    awards.forEach((award) => {
      const seasons = Array.isArray(award?.seasons) ? award.seasons : [];
      seasons.forEach((season) => {
        const key = String(season);
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push({
          name: award?.name || "Award",
          count: award?.displayCount || "",
        });
      });
    });

    const seasons = Object.keys(grouped).sort((a, b) => Number(b) - Number(a));

    if (seasons.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No awards listed.
          </Text>
        </View>
      );
    }

    return (
      <View style={{ paddingBottom: 24 }}>
        {seasons.map((seasonKey) => (
          <View key={`awards-season-${seasonKey}`}>
            <View
              style={[
                styles.awardsYearHeader,
                { backgroundColor: `${teamColor}18` },
              ]}
            >
              <Text style={[styles.awardsYearText, { color: teamColor }]}>
                {seasonKey}
              </Text>
            </View>
            {grouped[seasonKey].map((awardItem, idx) => (
              <View
                key={`${seasonKey}-${awardItem.name}-${idx}`}
                style={[
                  styles.awardRow,
                  {
                    backgroundColor: theme.surface,
                    borderBottomColor: theme.border,
                    borderBottomWidth:
                      idx < grouped[seasonKey].length - 1
                        ? StyleSheet.hairlineWidth
                        : 0,
                  },
                ]}
              >
                <View
                  style={[styles.awardDot, { backgroundColor: teamColor }]}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.awardName, { color: theme.text }]}
                    numberOfLines={2}
                  >
                    {awardItem.name}
                  </Text>
                  {!!awardItem.count && (
                    <Text
                      style={[styles.awardTeam, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {awardItem.count}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
          Loading player...
        </Text>
      </View>
    );
  }

  if (error || !info) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <Text style={[styles.errorText, { color: theme.error }]}>
          {error || "Player data unavailable."}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Animated.ScrollView
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          {
            useNativeDriver: false,
          },
        )}
        scrollEventThrottle={16}
        stickyHeaderIndices={[1]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.header,
            {
              backgroundColor: `${teamColor}33`,
              borderBottomColor: teamColor,
            },
          ]}
          onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        >
          <View style={styles.headerMain}>
            {headshot ? (
              <Image
                source={{ uri: headshot }}
                style={[
                  styles.headerHeadshot,
                  { borderColor: teamColor, backgroundColor: `${teamColor}66` },
                ]}
                contentFit="cover"
              />
            ) : (
              <View
                style={[
                  styles.headerHeadshot,
                  {
                    borderColor: teamColor,
                    backgroundColor: `${teamColor}66`,
                    alignItems: "center",
                    justifyContent: "center",
                  },
                ]}
              >
                <Text
                  style={{
                    color: headerTextColor,
                    fontSize: 24,
                    fontWeight: "800",
                  }}
                >
                  {displayName.charAt(0)}
                </Text>
              </View>
            )}
            <View style={styles.headerTextBlock}>
              <Text
                style={[styles.headerName, { color: theme.text }]}
                numberOfLines={2}
              >
                {displayName}
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.text }]}
                numberOfLines={1}
              >
                {teamName || "WNBA"}
              </Text>
              <Text
                style={[styles.headerSub2, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {headerBadge || "WNBA Player"}
              </Text>
            </View>
            {teamLogo ? (
              <Image
                source={{ uri: teamLogo }}
                style={styles.headerLogo}
                contentFit="contain"
              />
            ) : (
              <View
                style={[
                  styles.headerLogoFallback,
                  { backgroundColor: "rgba(255,255,255,0.2)" },
                ]}
              >
                <Text
                  style={[
                    styles.headerLogoFallbackText,
                    { color: headerTextColor },
                  ]}
                >
                  {teamAbbrev}
                </Text>
              </View>
            )}
          </View>
        </View>

        <View
          style={[
            styles.stickyWrap,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
        >
          <Animated.View
            style={[
              styles.stickyMini,
              {
                height: stickyMiniHeight,
                opacity: stickyOpacity,
                overflow: "hidden",
              },
            ]}
          >
            <Svg
              style={StyleSheet.absoluteFill}
              width="100%"
              height={60}
              pointerEvents="none"
            >
              <Defs>
                <SvgLinearGradient
                  id="wnbaPlayerGrad"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="0%"
                >
                  <Stop
                    offset="0%"
                    stopColor={theme.surfaceSecondary ?? theme.surface}
                    stopOpacity="1"
                  />
                  <Stop
                    offset="55%"
                    stopColor={theme.surfaceSecondary ?? theme.surface}
                    stopOpacity="1"
                  />
                  <Stop
                    offset="100%"
                    stopColor={teamColor}
                    stopOpacity="0.65"
                  />
                </SvgLinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#wnbaPlayerGrad)" />
            </Svg>

            <View style={styles.stickyMiniContent}>
              <Image
                source={{ uri: headshot || "" }}
                style={[
                  styles.stickyMiniLogo,
                  { borderColor: teamColor, backgroundColor: `${teamColor}66` },
                ]}
                contentFit="cover"
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[styles.stickyMiniName, { color: theme.text }]}
                  numberOfLines={1}
                >
                  {displayName}
                </Text>
                <Text
                  style={[
                    styles.stickyMiniLeague,
                    { color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {teamName || `${teamAbbrev}  ${headerBadge}`}
                </Text>
              </View>
            </View>
          </Animated.View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabBarContent}
            style={[styles.tabBar, { borderBottomColor: theme.border }]}
          >
            {TABS.map((tab) => (
              <TouchableOpacity
                key={tab}
                onPress={() => {
                  if (tab === "Game Log") setGameLogPage(0);
                  setActiveTab(tab);
                }}
                style={styles.tabBarBtn}
                activeOpacity={0.75}
              >
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={{
                    color: activeTab === tab ? theme.text : theme.textSecondary,
                    fontWeight: activeTab === tab ? "700" : "500",
                  }}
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
          </ScrollView>
        </View>

        {activeTab === "Player" && renderPlayerTab()}
        {activeTab === "Game Log" && renderGameLogTab()}
        {activeTab === "Career" && renderCareerTab()}
        {activeTab === "Splits" && renderSplitsTab()}
        {activeTab === "Awards" && renderAwardsTab()}
      </Animated.ScrollView>

      <Modal
        visible={seasonShareVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSeasonShareVisible(false)}
      >
        <View style={styles.shareOverlay}>
          <ViewShot
            ref={seasonShareRef}
            options={{ format: "png", quality: 1 }}
            style={{ overflow: "hidden" }}
          >
            <View
              style={[
                styles.shareCard,
                {
                  backgroundColor: theme.surface,
                  width: Math.min(width - 48, 540),
                },
              ]}
            >
              <View
                style={[
                  styles.shareHeader,
                  {
                    borderBottomColor: teamColor,
                    backgroundColor: `${teamColor}22`,
                  },
                ]}
              >
                <View style={styles.shareHeaderTop}>
                  <View
                    style={[styles.shareBadge, { backgroundColor: teamColor }]}
                  >
                    <Text
                      style={[
                        styles.shareBadgeText,
                        { color: getTextOnColor(teamColor) },
                      ]}
                    >
                      {positionAbbrev || "WNBA"} {" · "}
                      {positionName || "Player"}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontWeight: "800",
                      color: theme.text,
                      fontSize: 10,
                    }}
                  >
                    SEASON SNAPSHOT
                  </Text>
                </View>

                <View style={styles.shareHeaderBody}>
                  <Image
                    source={{ uri: headshot || "" }}
                    style={[styles.shareHeadshot, { borderColor: teamColor }]}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1 }}>
                    <View style={styles.shareTopStatsRow}>
                      {shareTopStats.map((item) => (
                        <View
                          key={`share-top-${item.label}`}
                          style={styles.shareTopStatCell}
                        >
                          <Text
                            style={[
                              styles.shareTopStatValue,
                              { color: theme.text },
                            ]}
                            numberOfLines={1}
                          >
                            {item.value}
                          </Text>
                          <Text
                            style={[
                              styles.shareTopStatLabel,
                              { color: theme.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {item.label}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View style={styles.shareNameDateRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={[styles.shareName, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {displayName}
                        </Text>
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 2,
                            marginTop: 2,
                          }}
                        >
                          {teamLogo ? (
                            <Image
                              source={{ uri: teamLogo }}
                              style={styles.shareLogo}
                              contentFit="contain"
                            />
                          ) : (
                            <View
                              style={[
                                styles.shareLogoFallback,
                                { backgroundColor: "rgba(255,255,255,0.2)" },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.shareLogoFallbackText,
                                  { color: headerTextColor },
                                ]}
                              >
                                {teamAbbrev}
                              </Text>
                            </View>
                          )}
                          <Text
                            style={[
                              styles.shareTeam,
                              { color: theme.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {teamName || teamAbbrev}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.shareDateWrap}>
                        <Text
                          style={[
                            styles.shareDateLine,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {getCurrentDateLines().monthDay}
                        </Text>
                        <Text
                          style={[
                            styles.shareDateLine,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {getCurrentDateLines().year}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              </View>

              <View style={styles.shareGrid}>
                {seasonShareStats.map((item, i) => (
                  <View
                    key={`share-stat-${item.label}-${i}`}
                    style={[
                      styles.shareStatCell,
                      { borderColor: theme.border },
                      i % 3 !== 2 && {
                        borderRightWidth: StyleSheet.hairlineWidth,
                      },
                      i < 6 && { borderBottomWidth: StyleSheet.hairlineWidth },
                    ]}
                  >
                    <Text
                      style={[styles.shareStatValue, { color: theme.text }]}
                      numberOfLines={1}
                    >
                      {item.value}
                    </Text>
                    <Text
                      style={[
                        styles.shareStatLabel,
                        { color: theme.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  </View>
                ))}
              </View>

              <View
                style={[styles.shareFooter, { borderTopColor: theme.border }]}
              >
                <Text style={[styles.shareFooterText, { color: theme.text }]}>
                  SportsHeart{" "}
                  <Ionicons name="heart" size={10} color={colors.primary} />
                </Text>
              </View>
            </View>
          </ViewShot>

          <View style={styles.shareActions}>
            <TouchableOpacity
              onPress={handleSeasonShare}
              disabled={seasonSharing}
              style={[styles.shareActionBtn, { backgroundColor: teamColor }]}
            >
              <Text style={styles.shareActionBtnTxt}>
                {seasonSharing ? "Sharing..." : "Share"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setSeasonShareVisible(false)}
              style={[styles.shareActionBtn, { backgroundColor: theme.border }]}
            >
              <Text style={[styles.shareActionBtnTxt, { color: theme.text }]}>
                Close
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const CHIP_GAP = 8;
const CHIP_COLS = 4;
const CHIP_W =
  (width - 2 * 12 - 2 * 14 - CHIP_GAP * (CHIP_COLS - 1)) / CHIP_COLS;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  loadingText: { marginTop: 10, fontSize: 14 },
  errorText: { fontSize: 14, textAlign: "center" },
  header: {
    paddingTop: 18,
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderBottomWidth: 2,
  },
  headerMain: { flexDirection: "row", alignItems: "center" },
  headerLogo: {
    width: 80,
    height: 44,
    borderRadius: 22,
    marginLeft: 10,
    opacity: 0.85,
  },
  headerLogoFallback: {
    width: 80,
    height: 44,
    borderRadius: 22,
    marginLeft: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  headerLogoFallbackText: { fontSize: 12, fontWeight: "800" },
  shareLogo: {
    width: 30,
    height: 20,
    borderRadius: 22,
    marginLeft: -6,
  },
  shareLogoFallback: {
    width: 30,
    height: 20,
    borderRadius: 22,
    marginLeft: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  shareLogoFallbackText: { fontSize: 12, fontWeight: "800" },
  headerTextBlock: { flex: 1, minWidth: 0 },
  headerName: { fontSize: 22, fontWeight: "800" },
  headerSub: { fontSize: 13, fontWeight: "700", marginTop: 2 },
  headerSub2: { fontSize: 12, marginTop: 2 },
  headerHeadshot: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: "transparent",
    marginRight: 12,
  },
  stickyWrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  stickyMini: {
    overflow: "hidden",
  },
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
  stickyMiniLogo: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 4,
    borderWidth: 1.5,
  },
  stickyMiniName: { fontSize: 14, fontWeight: "700" },
  stickyMiniLeague: { fontSize: 11, fontWeight: "500", marginTop: 1 },
  tabBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabBarContent: {
    flexGrow: 0,
    justifyContent: "flex-start",
    paddingHorizontal: 2,
  },
  tabBarBtn: {
    alignItems: "center",
    paddingVertical: 11,
    minWidth: TAB_BUTTON_WIDTH,
    position: "relative",
  },
  tabBarIndicator: {
    position: "absolute",
    bottom: 0,
    left: 8,
    right: 8,
    height: 2.5,
    borderRadius: 2,
  },
  tabWrap: { padding: 12, paddingBottom: 36, gap: 10 },
  bubble: {
    borderRadius: 16,
    padding: 14,
  },
  bubbleTitle: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  bubbleHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  seasonShareBtn: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  seasonShareBtnText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  chipsGrid: { flexDirection: "row", flexWrap: "wrap", gap: CHIP_GAP },
  chip: {
    width: CHIP_W,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    position: "relative",
    overflow: "visible",
  },
  chipValue: {
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 4,
    textAlign: "center",
  },
  chipLabel: {
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  bioRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    gap: 12,
  },
  bioKey: { fontSize: 13, fontWeight: "500", flex: 1 },
  bioVal: { fontSize: 13, fontWeight: "600", flex: 2, textAlign: "right" },
  cardWrap: {
    marginHorizontal: 12,
    marginTop: 10,
    position: "relative",
    overflow: "visible",
  },
  card: {
    borderRadius: 12,
    overflow: "hidden",
  },
  cardInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  leftCol: {
    width: 52,
    alignItems: "center",
    gap: 6,
  },
  dateText: {
    fontSize: 11,
    textAlign: "center",
    fontWeight: "500",
    lineHeight: 15,
  },
  leftLogo: { width: 55, height: 32 },
  leftLogoFallback: {
    width: 55,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  leftLogoFallbackText: { fontSize: 14, fontWeight: "800" },
  middle: { flex: 1, gap: 3 },
  topStatGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  topStatCell: {
    flex: 1,
    alignItems: "center",
    minWidth: 0,
  },
  topStatValue: {
    fontSize: 18,
    fontWeight: "800",
  },
  topStatLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
    textTransform: "uppercase",
    letterSpacing: 0.25,
  },
  oppRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  oppLogo: { width: 40, height: 20, marginHorizontal: -10 },
  oppLogoFallback: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  oppLogoFallbackText: { fontSize: 9, fontWeight: "800" },
  oppPrefix: { fontSize: 11, fontWeight: "600", width: 18 },
  oppName: { fontSize: 12, fontWeight: "500", flex: 1 },
  oppChevron: { fontSize: 20, lineHeight: 24, paddingLeft: 2 },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 12,
    marginTop: 16,
    marginBottom: 4,
  },
  pageBtnMlb: {
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  pageBtnTextMlb: { fontSize: 14, fontWeight: "700" },
  pageLabelMlb: { fontSize: 13, fontWeight: "600" },
  careerContainer: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 10,
  },
  careerBubble: {
    borderRadius: 16,
    overflow: "hidden",
  },
  careerBubbleHeader: {
    borderBottomWidth: 2,
  },
  careerBubbleTitle: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
  },
  careerYearRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  careerRowLogo: { width: 40, height: 32 },
  careerRowLogoFallback: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  careerRowLogoFallbackText: { fontSize: 13, fontWeight: "800" },
  careerRowInfo: { flex: 1 },
  careerRowTeam: { fontSize: 13, fontWeight: "700", marginBottom: 2 },
  careerRowYear: { fontSize: 11, fontWeight: "500" },
  careerTotalsRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  careerTotalsInfo: { flexShrink: 0, minWidth: 84 },
  careerTotalsGrid: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 10,
  },
  careerTotalsCell: {
    width: "25%",
    alignItems: "center",
  },
  careerRowStats: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  careerRowStatCell: { alignItems: "center", minWidth: 30 },
  careerRowStatVal: { fontSize: 13, fontWeight: "700" },
  careerRowStatLbl: { fontSize: 10, fontWeight: "500", marginTop: 1 },
  awardsYearHeader: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginTop: 12,
  },
  awardsYearText: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  awardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  awardDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  awardName: { fontSize: 14, fontWeight: "600", marginBottom: 2 },
  awardTeam: { fontSize: 12 },
  shareOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.88)",
    justifyContent: "center",
    alignItems: "center",
    gap: 18,
    padding: 20,
  },
  shareCard: {
    overflow: "hidden",
  },
  shareHeader: {
    padding: 14,
    borderBottomWidth: 2,
  },
  shareHeaderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  shareBadge: {
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  shareBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  shareHeaderBody: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  shareHeadshot: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2.5,
    backgroundColor: "rgba(128,128,128,0.1)",
  },
  shareTopStatsRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 4,
  },
  shareTopStatCell: {
    alignItems: "center",
  },
  shareTopStatValue: {
    fontSize: 18,
    fontWeight: "800",
    lineHeight: 20,
  },
  shareTopStatLabel: {
    fontSize: 9,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginTop: 1,
  },
  shareNameDateRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  shareName: {
    fontSize: 13,
    fontWeight: "600",
  },
  shareTeam: {
    fontSize: 11,
    fontWeight: "500",
    marginTop: 2,
  },
  shareDateWrap: {
    alignItems: "flex-end",
    marginLeft: 6,
    flexShrink: 0,
  },
  shareDateLine: {
    fontSize: 10,
    fontWeight: "500",
    textAlign: "right",
    lineHeight: 12,
  },
  shareGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  shareStatCell: {
    width: "33.333%",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 4,
    position: "relative",
  },
  shareStatValue: {
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
  },
  shareStatLabel: {
    fontSize: 9,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 3,
    textAlign: "center",
  },
  shareFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: "flex-end",
  },
  shareFooterText: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  shareActions: {
    flexDirection: "row",
    gap: 12,
  },
  shareActionBtn: {
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 28,
    minWidth: 120,
    alignItems: "center",
  },
  shareActionBtnTxt: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  emptyContainer: { alignItems: "center", paddingVertical: 56 },
  emptyText: { textAlign: "center", marginTop: 20, fontSize: 14 },
});

export default WNBAPlayerPageScreen;
