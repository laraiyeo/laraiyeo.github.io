import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "../../context/ThemeContext";
import { useBetSlip } from "../../context/BetSlipContext";
import { BannerAdWrapper } from "../../services/ads";
import { NFLService } from "../../services/NFLService";
import StatsPodium from "../../components/StatsPodium";

const AD_SPACE = 80;

// Helper function to convert HTTP URLs to HTTPS
const convertToHttps = (url) => {
  if (url && url.startsWith("http://")) {
    return url.replace("http://", "https://");
  }
  return url;
};

// NFL-specific year logic: July-December uses current year, otherwise previous year
const getNFLYear = () => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const month = now.getMonth(); // 0-based: 0=January, 6=July, 11=December

  // If current month is July (6) to December (11), use current year
  if (month >= 6) {
    return currentYear;
  }

  // Otherwise use previous year (January to June)
  return currentYear - 1;
};

const getNflTeamLogoUrl = (abbr, isDarkMode) => {
  const clean = String(abbr || "")
    .trim()
    .toLowerCase();
  if (!clean) return null;
  return `https://a.espncdn.com/i/teamlogos/nfl/500${isDarkMode ? "-dark" : ""}/${clean}.png`;
};

const getHeadshotUrl = (playerId) =>
  `https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/${playerId}.png&w=200`;

const parseIdFromRef = (ref) => {
  const match = String(ref || "").match(/\/(\d+)(?:\?|$)/);
  return match ? Number(match[1]) : null;
};

const fmtLabel = (value) =>
  String(value || "")
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

// Player leader categories grouped into the sections the screen renders.
const ATHLETE_SECTIONS = [
  {
    key: "Passing",
    categories: ["passingYards", "passingTouchdowns", "quarterbackRating"],
  },
  {
    key: "Rushing",
    categories: ["rushingYards", "rushingTouchdowns"],
  },
  {
    key: "Receiving",
    categories: ["receivingYards", "receptions", "receivingTouchdowns"],
  },
  {
    key: "Defense",
    categories: ["totalTackles", "sacks", "interceptions", "passesDefended"],
  },
  {
    key: "Special Teams",
    categories: ["kickoffYards", "puntYards"],
  },
  {
    key: "Scoring",
    categories: ["totalPoints", "totalTouchdowns"],
  },
];

const StatsScreen = () => {
  const { theme, colors, isDarkMode } = useTheme();
  const navigation = useNavigation();
  const { isPro } = useBetSlip();

  const [selectedType, setSelectedType] = useState("ATHLETES");
  const [loading, setLoading] = useState(true);
  const [athleteSections, setAthleteSections] = useState({});
  const [teamCategories, setTeamCategories] = useState([]);
  const [expandedSections, setExpandedSections] = useState({});

  const [modalVisible, setModalVisible] = useState(false);
  const [modalData, setModalData] = useState([]);
  const [modalTitle, setModalTitle] = useState("");
  const [modalType, setModalType] = useState("ATHLETES");

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        const currentYear = getNFLYear();

        const [playerRes, teamRes] = await Promise.all([
          fetch(
            `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/${currentYear}/types/2/leaders?limit=10`,
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(
            "https://site.web.api.espn.com/apis/site/v3/sports/football/nfl/teamleaders",
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);

        // Resolve every athlete / team reference once, then reuse the maps.
        const athleteRefs = new Set();
        const teamRefs = new Set();

        (playerRes?.categories || []).forEach((category) => {
          (category.leaders || []).forEach((leader) => {
            if (leader?.athlete?.$ref) athleteRefs.add(leader.athlete.$ref);
            if (leader?.team?.$ref) teamRefs.add(leader.team.$ref);
          });
        });

        const [athleteResults, teamResults] = await Promise.all([
          Promise.all(
            Array.from(athleteRefs).map((ref) =>
              fetch(convertToHttps(ref))
                .then((res) => res.json())
                .catch(() => null),
            ),
          ),
          Promise.all(
            Array.from(teamRefs).map((ref) =>
              fetch(convertToHttps(ref))
                .then((res) => res.json())
                .catch(() => null),
            ),
          ),
        ]);

        const athleteMap = new Map();
        const teamMap = new Map();
        Array.from(athleteRefs).forEach((ref, i) => {
          if (athleteResults[i]) athleteMap.set(ref, athleteResults[i]);
        });
        Array.from(teamRefs).forEach((ref, i) => {
          if (teamResults[i]) teamMap.set(ref, teamResults[i]);
        });

        const byCategory = {};
        (playerRes?.categories || []).forEach((category) => {
          const leaders = (category.leaders || [])
            .map((leader) => {
              const athlete = leader?.athlete?.$ref
                ? athleteMap.get(leader.athlete.$ref)
                : null;
              const team = leader?.team?.$ref
                ? teamMap.get(leader.team.$ref)
                : null;
              const playerId =
                Number(athlete?.id) || parseIdFromRef(leader?.athlete?.$ref);
              if (!playerId) return null;

              const teamAbbr = String(
                team?.abbreviation || athlete?.team?.abbreviation || "",
              ).toUpperCase();

              return {
                id: playerId,
                playerId,
                name: athlete?.displayName || athlete?.fullName || "Unknown",
                teamAbbr,
                teamName: team?.displayName || team?.name || "",
                teamColor: NFLService.getTeamColor(teamAbbr, colors.primary),
                imageUrl: getHeadshotUrl(playerId),
                teamLogoUrl: getNflTeamLogoUrl(teamAbbr, isDarkMode),
                value: leader?.displayValue ?? leader?.value ?? "-",
              };
            })
            .filter(Boolean);

          if (leaders.length > 0) byCategory[category.name] = leaders;
        });

        const nextSections = {};
        ATHLETE_SECTIONS.forEach((section) => {
          const cats = section.categories
            .filter((name) => byCategory[name]?.length)
            .map((name) => ({
              id: name,
              title: fmtLabel(name),
              leaders: byCategory[name],
            }));
          if (cats.length > 0) nextSections[section.key] = cats;
        });

        const nextTeamCategories = [];
        (teamRes?.teamLeaders?.categories || []).forEach((category) => {
          const leaders = (category.leaders || [])
            .map((leader) => {
              const team = leader?.team || {};
              const teamAbbr = String(team?.abbreviation || "").toUpperCase();
              if (!teamAbbr) return null;
              return {
                id: teamAbbr,
                teamAbbr,
                name: team?.displayName || team?.name || teamAbbr,
                teamName: team?.displayName || team?.name || teamAbbr,
                teamColor: NFLService.getTeamColor(teamAbbr, colors.primary),
                teamLogoUrl: getNflTeamLogoUrl(teamAbbr, isDarkMode),
                value: leader?.displayValue ?? leader?.value ?? "-",
              };
            })
            .filter(Boolean);

          if (leaders.length === 0) return;
          nextTeamCategories.push({
            id: category.name,
            title: fmtLabel(category.displayName || category.name),
            leaders,
          });
        });

        if (!mounted) return;
        setAthleteSections(nextSections);
        setTeamCategories(nextTeamCategories);
        setExpandedSections(
          Object.keys(nextSections).reduce(
            (acc, key, idx) => ({ ...acc, [key]: idx === 0 }),
            {},
          ),
        );
      } catch (error) {
        console.error("Error loading NFL stats:", error);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [colors.primary, isDarkMode]);

  const statTypes = useMemo(
    () => [
      { key: "ATHLETES", name: "Athletes" },
      { key: "TEAMS", name: "Teams" },
    ],
    [],
  );

  const toggleSection = (name) => {
    setExpandedSections((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const openModal = (leaders, title, type) => {
    setModalData(leaders);
    setModalTitle(title);
    setModalType(type);
    setModalVisible(true);
  };

  const onPressAthlete = (leader) => {
    const playerId = Number(leader?.playerId);
    if (!Number.isFinite(playerId) || playerId <= 0) return;
    setModalVisible(false);
    navigation.navigate("PlayerPage", {
      playerId,
      playerName: leader?.name,
      teamId: leader?.teamAbbr,
      sport: "nfl",
    });
  };

  const onPressTeam = (leader) => {
    setModalVisible(false);
    navigation.navigate("TeamPage", {
      teamId: leader?.teamAbbr,
      teamName: leader?.teamName,
      sport: "nfl",
    });
  };

  const renderLeaderRow = (leader, index, isAthlete) => (
    <View
      key={`${leader?.id || "row"}-${index}`}
      style={[styles.leaderRow, { borderTopColor: theme.border }]}
    >
      <Text
        allowFontScaling={false}
        style={[styles.rank, { color: theme.textSecondary }]}
      >
        {index + 1}
      </Text>
      <Image
        source={{ uri: leader?.teamLogoUrl }}
        style={styles.teamLogoSmall}
      />
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={[styles.playerNameCompact, { color: theme.text }]}
      >
        {leader?.name}
      </Text>
      <Text
        allowFontScaling={false}
        style={[styles.statValueCompact, { color: colors.primary }]}
      >
        {leader?.value}
      </Text>
    </View>
  );

  const renderCategory = (category, type) => {
    const isAthlete = type === "ATHLETES";
    const leaders = category?.leaders || [];

    return (
      <TouchableOpacity
        key={category?.id}
        style={[
          styles.categoryContainer,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
        onPress={() => openModal(leaders, category?.title, type)}
        activeOpacity={0.85}
      >
        <View style={styles.categoryHeader}>
          <Text
            allowFontScaling={false}
            style={[styles.categoryTitle, { color: colors.primary }]}
          >
            {category?.title}
          </Text>
        </View>

        <StatsPodium
          theme={theme}
          leaders={leaders.map((leader) => ({
            ...leader,
            onPress: () =>
              isAthlete ? onPressAthlete(leader) : onPressTeam(leader),
          }))}
        />

        {leaders.slice(3, 5).map((leader, idx) => (
          <View key={`${category?.id}-${idx}`}>
            {renderLeaderRow(leader, idx + 3, isAthlete)}
          </View>
        ))}

        {leaders.length > 5 ? (
          <Text
            allowFontScaling={false}
            style={[styles.viewMore, { color: colors.secondary }]}
          >
            Tap to view all {leaders.length} leaders
          </Text>
        ) : null}
      </TouchableOpacity>
    );
  };

  const renderAthleteSections = () =>
    ATHLETE_SECTIONS.map((section) => {
      const categories = athleteSections[section.key] || [];
      if (categories.length === 0) return null;
      const expanded = !!expandedSections[section.key];

      return (
        <View key={section.key} style={styles.sectionWrap}>
          <TouchableOpacity
            style={[
              styles.sectionHeader,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={() => toggleSection(section.key)}
          >
            <Text
              allowFontScaling={false}
              style={[styles.sectionTitle, { color: theme.text }]}
            >
              {section.key}
            </Text>
            <Text
              allowFontScaling={false}
              style={[styles.sectionCount, { color: theme.textSecondary }]}
            >
              {categories.length}
            </Text>
            <Text
              allowFontScaling={false}
              style={[styles.sectionChevron, { color: theme.textSecondary }]}
            >
              {expanded ? "▾" : "▸"}
            </Text>
          </TouchableOpacity>

          {expanded
            ? categories.map((c) => renderCategory(c, "ATHLETES"))
            : null}
        </View>
      );
    });

  const renderModalItem = ({ item, index }) => {
    const isAthlete = modalType === "ATHLETES";

    return (
      <TouchableOpacity
        style={[
          styles.modalItem,
          {
            backgroundColor: theme.surface,
            borderColor: item?.teamColor || theme.border,
          },
        ]}
        onPress={() => (isAthlete ? onPressAthlete(item) : onPressTeam(item))}
        activeOpacity={0.8}
      >
        <View style={styles.modalMainRow}>
          <Text
            allowFontScaling={false}
            style={[styles.modalRank, { color: theme.textSecondary }]}
          >
            {index + 1}
          </Text>

          {isAthlete ? (
            <Image
              source={{ uri: item?.imageUrl }}
              style={[
                styles.modalHeadshot,
                {
                  backgroundColor: `${item?.teamColor || "#888888"}66`,
                  borderColor: item?.teamColor || "#888888",
                  borderWidth: 1.5,
                },
              ]}
            />
          ) : (
            <Image
              source={{ uri: item?.teamLogoUrl }}
              style={styles.modalHeadshot}
            />
          )}

          <View style={styles.modalPlayerInfo}>
            <View style={styles.modalNameRow}>
              {isAthlete ? (
                <Image
                  source={{ uri: item?.teamLogoUrl }}
                  style={styles.modalTeamLogo}
                />
              ) : null}
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.modalPlayerName, { color: theme.text }]}
              >
                {item?.name}
              </Text>
            </View>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.modalTeamName, { color: theme.textSecondary }]}
            >
              {isAthlete ? item?.teamName : item?.teamAbbr}
            </Text>
          </View>

          <Text
            allowFontScaling={false}
            style={[styles.modalStatValue, { color: colors.primary }]}
          >
            {item?.value}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  if (loading) {
    return (
      <View
        style={[styles.loadingContainer, { backgroundColor: theme.background }]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
        <Text
          allowFontScaling={false}
          style={[styles.loadingText, { color: theme.textSecondary }]}
        >
          Loading stats...
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.leagueSelector,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
          },
        ]}
      >
        {statTypes.map((type) => (
          <TouchableOpacity
            key={type.key}
            style={[
              styles.leagueButton,
              {
                backgroundColor:
                  selectedType === type.key ? colors.secondary : "transparent",
                borderColor:
                  selectedType === type.key ? colors.secondary : colors.primary,
              },
            ]}
            onPress={() => setSelectedType(type.key)}
          >
            <Text
              allowFontScaling={false}
              style={[
                styles.leagueButtonText,
                { color: selectedType === type.key ? "#fff" : colors.primary },
              ]}
            >
              {type.name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: isPro ? 32 : 32 + AD_SPACE }}
      >
        <Text
          allowFontScaling={false}
          style={[styles.sectionIntroTitle, { color: theme.text }]}
        >
          {selectedType === "ATHLETES" ? "Player Leaders" : "Team Leaders"}
        </Text>

        {selectedType === "ATHLETES"
          ? renderAthleteSections()
          : teamCategories.map((category) => renderCategory(category, "TEAMS"))}
      </ScrollView>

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

      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setModalVisible(false)}
      >
        <View
          style={[styles.modalContainer, { backgroundColor: theme.background }]}
        >
          <View
            style={[
              styles.modalHeader,
              {
                backgroundColor: theme.surface,
                borderBottomColor: theme.border,
              },
            ]}
          >
            <Text
              allowFontScaling={false}
              style={[styles.modalHeaderTitle, { color: theme.text }]}
            >
              {modalTitle}
            </Text>
            <TouchableOpacity
              onPress={() => setModalVisible(false)}
              style={styles.modalCloseButton}
            >
              <Text
                allowFontScaling={false}
                style={[styles.modalCloseText, { color: colors.primary }]}
              >
                Close
              </Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={modalData}
            renderItem={renderModalItem}
            keyExtractor={(item, index) =>
              `${modalType}-${item?.id || "row"}-${index}`
            }
            style={styles.modalList}
            contentContainerStyle={{ paddingBottom: 40 }}
          />
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
  },
  leagueSelector: {
    flexDirection: "row",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    gap: 10,
  },
  leagueButton: {
    paddingVertical: 8,
    paddingHorizontal: 22,
    borderRadius: 20,
    borderWidth: 1,
    minWidth: 110,
    alignItems: "center",
  },
  leagueButtonText: {
    fontSize: 14,
    fontWeight: "600",
  },
  scrollView: {
    flex: 1,
    padding: 16,
  },
  sectionIntroTitle: {
    fontSize: 20,
    fontWeight: "700",
    marginTop: 4,
    marginBottom: 12,
    textAlign: "center",
  },
  sectionWrap: {
    marginBottom: 10,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: "700",
    marginRight: 8,
  },
  sectionChevron: {
    fontSize: 20,
    fontWeight: "700",
    marginTop: -4,
  },
  categoryContainer: {
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 3,
  },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  categoryTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  teamLogoSmall: {
    width: 20,
    height: 20,
    marginRight: 8,
  },
  leaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rank: {
    fontSize: 13,
    fontWeight: "600",
    width: 28,
    textAlign: "center",
  },
  playerNameCompact: {
    flex: 1,
    fontSize: 13,
    marginLeft: 6,
  },
  statValueCompact: {
    fontSize: 15,
    fontWeight: "700",
    minWidth: 46,
    textAlign: "right",
  },
  viewMore: {
    textAlign: "center",
    marginTop: 8,
    fontSize: 12.5,
    fontWeight: "600",
  },
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
  },
  modalHeaderTitle: {
    fontSize: 18,
    fontWeight: "bold",
    flex: 1,
    paddingRight: 10,
  },
  modalCloseButton: { padding: 8 },
  modalCloseText: {
    fontSize: 16,
    fontWeight: "600",
  },
  modalList: {
    flex: 1,
    padding: 16,
  },
  modalMainRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  modalItem: {
    flexDirection: "column",
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
  },
  modalRank: {
    fontSize: 16,
    fontWeight: "bold",
    width: 30,
    textAlign: "center",
  },
  modalHeadshot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginHorizontal: 12,
  },
  modalPlayerInfo: { flex: 1 },
  modalNameRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 2,
  },
  modalTeamLogo: {
    width: 16,
    height: 16,
    marginRight: 6,
  },
  modalPlayerName: {
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  modalTeamName: {
    fontSize: 12,
  },
  modalStatValue: {
    fontSize: 17,
    fontWeight: "700",
    minWidth: 56,
    textAlign: "right",
  },
});

export default StatsScreen;
