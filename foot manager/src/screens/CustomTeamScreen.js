import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Dimensions,
  FlatList,
  Image,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { theme } from "../styles/theme";
import { getPlayersForTeam, getTeamsInLeague } from "../utils/database";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// Copy a picked image into permanent app storage so the logo survives
// cache eviction and app restarts (picker URIs are temporary).
async function persistLogo(uri) {
  try {
    if (!uri || uri.startsWith("http")) return uri || "";
    const dir = `${FileSystem.documentDirectory}custom_logos/`;
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    const ext = (uri.split(".").pop() || "png").split("?")[0];
    const dest = `${dir}logo_${Date.now()}.${ext}`;
    await FileSystem.copyAsync({ from: uri, to: dest });
    return dest;
  } catch {
    return uri || "";
  }
}
const ICON_OPTIONS = [
  { id: "shield", icon: "shield", label: "Shield" },
  { id: "star", icon: "star", label: "Star" },
  { id: "flame", icon: "flame", label: "Flame" },
  { id: "flash", icon: "flash", label: "Flash" },
  { id: "diamond", icon: "diamond", label: "Diamond" },
  { id: "trophy", icon: "trophy", label: "Trophy" },
  { id: "football", icon: "football", label: "Football" },
  { id: "crown", icon: "crown", label: "Crown" },
  { id: "skull", icon: "skull", label: "Skull" },
  { id: "thunderstorm", icon: "thunderstorm", label: "Storm" },
  { id: "rocket", icon: "rocket", label: "Rocket" },
  { id: "globe", icon: "globe", label: "Globe" },
  { id: "heart", icon: "heart", label: "Heart" },
  { id: "leaf", icon: "leaf", label: "Leaf" },
  { id: "sunny", icon: "sunny", label: "Sun" },
  { id: "moon", icon: "moon", label: "Moon" },
];

const COLOR_PRESETS = [
  "#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#00C7BE",
  "#30B0C7", "#007AFF", "#5856D6", "#AF52DE", "#FF2D55",
  "#A2845E", "#8E8E93", "#1C1C1E", "#FFFFFF",
];

const MAX_SQUAD = 26;

export default function CustomTeamScreen({ navigation, route }) {
  const { dispatch } = useGame();
  const { leagueId, leagueName, leagueData, dbTeams, dbPlayers } = route.params || {};

  const [step, setStep] = useState(0); // 0=name/logo, 1=player select
  const [teamName, setTeamName] = useState("");
  const [teamColor, setTeamColor] = useState("#007AFF");
  const [selectedIcon, setSelectedIcon] = useState("shield");
  const [customLogoUri, setCustomLogoUri] = useState(null);
  const [selectedPlayers, setSelectedPlayers] = useState([]);
  const [availablePlayers, setAvailablePlayers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [positionFilter, setPositionFilter] = useState("ALL");

  // Load available players from the league
  useEffect(() => {
    if (dbPlayers && dbPlayers.length > 0) {
      const mapped = dbPlayers.map((p) => ({
        id: String(p.player_id),
        name: p.short_name || p.long_name || "Unknown",
        position: p.position || "MID",
        age: p.age || 25,
        overall: p.overall || 50,
        teamId: String(p.team_id || 0),
        teamName: p.team_name || "Unknown",
      }));
      setAvailablePlayers(mapped);
    }
  }, [dbPlayers]);

  const filteredPlayers = useMemo(() => {
    let filtered = [...availablePlayers];
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter((p) => p.name.toLowerCase().includes(q));
    }
    if (positionFilter !== "ALL") {
      filtered = filtered.filter((p) => p.position === positionFilter);
    }
    filtered.sort((a, b) => b.overall - a.overall);
    return filtered;
  }, [availablePlayers, searchQuery, positionFilter]);

  const handlePickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]) {
      setCustomLogoUri(result.assets[0].uri);
    }
  };

  const handleAutoSelect = () => {
    const sorted = [...availablePlayers].sort((a, b) => b.overall - a.overall);
    const selected = sorted.slice(0, MAX_SQUAD);
    setSelectedPlayers(selected.map((p) => p.id));
  };

  const togglePlayer = (playerId) => {
    setSelectedPlayers((prev) => {
      if (prev.includes(playerId)) {
        return prev.filter((id) => id !== playerId);
      }
      if (prev.length >= MAX_SQUAD) {
        Alert.alert("Squad Full", `Maximum ${MAX_SQUAD} players allowed.`);
        return prev;
      }
      return [...prev, playerId];
    });
  };

  const handleConfirm = async () => {
    if (!teamName.trim()) {
      Alert.alert("Team Name Required", "Please enter a team name.");
      return;
    }
    if (selectedPlayers.length < 11) {
      Alert.alert("Not Enough Players", "You need at least 11 players.");
      return;
    }

    setLoading(true);
    try {
      // Find the lowest rated team to replace
      const leagueTeams = dbTeams || (await getTeamsInLeague(leagueId));
      const lowestTeam = leagueTeams.reduce((min, t) =>
        (t.avg_overall || 0) < (min.avg_overall || 0) ? t : min,
        leagueTeams[0]
      );

      // Keep the RAW database rows — INITIALIZE_GAME_WITH_DATA converts them
      // itself. Passing already-converted game players here silently dropped
      // the whole custom squad because they no longer carry `team_id`.
      const customPlayers = (dbPlayers || []).filter((p) =>
        selectedPlayers.includes(String(p.player_id))
      );

      if (customPlayers.length < 11) {
        Alert.alert(
          "Player Data Missing",
          "Could not resolve the selected players. Please go back and try again."
        );
        setLoading(false);
        return;
      }

      // Persist an imported logo so it survives cache eviction / restarts
      let logoUrl = "";
      if (customLogoUri) {
        logoUrl = await persistLogo(customLogoUri);
      }

      const avgOverall = Math.round(
        customPlayers.reduce((s, p) => s + (p.overall || 50), 0) /
          customPlayers.length
      );

      // Create the custom team data
      const customTeamData = {
        team_id: lowestTeam.team_id,
        team_name: teamName.trim(),
        display_name: teamName.trim(),
        short_name: teamName.trim().substring(0, 3).toUpperCase(),
        symbolic_name: teamName.trim().substring(0, 3).toUpperCase(),
        team_color: teamColor,
        team_away_color: "#FFFFFF",
        team_logo_url: logoUrl,
        league_id: leagueId,
        league_name: leagueName,
        avg_overall: avgOverall,
        player_count: customPlayers.length,
        isCustom: true,
        customIcon: selectedIcon,
        customLogoUri: logoUrl,
      };

      // Navigate back to LeagueSelect with custom team data
      navigation.navigate("LeagueSelect", {
        customTeam: customTeamData,
        customPlayers,
        replaceTeamId: lowestTeam.team_id,
        leagueId,
        leagueName,
        leagueData,
      });
    } catch (err) {
      console.error("Failed to create custom team:", err);
      Alert.alert("Error", "Could not create team. Please try again.");
    }
    setLoading(false);
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
        <Text style={{ color: theme.colors.textSecondary, marginTop: 12 }}>
          Creating team...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (step === 0 ? navigation.goBack() : setStep(0))}
          style={styles.backBtn}
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {step === 0 ? "Create Team" : "Select Players"}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Step 0: Name & Logo */}
      {step === 0 && (
        <ScrollView contentContainerStyle={styles.stepContent}>
          <Text style={styles.sectionLabel}>Team Name</Text>
          <TextInput
            style={styles.nameInput}
            placeholder="Enter team name..."
            placeholderTextColor={theme.colors.textTertiary}
            value={teamName}
            onChangeText={setTeamName}
            maxLength={30}
          />

          <Text style={styles.sectionLabel}>Team Color</Text>
          <View style={styles.colorGrid}>
            {COLOR_PRESETS.map((c) => (
              <TouchableOpacity
                key={c}
                style={[
                  styles.colorSwatch,
                  { backgroundColor: c },
                  teamColor === c && styles.colorSwatchSelected,
                ]}
                onPress={() => setTeamColor(c)}
              />
            ))}
          </View>

          <Text style={styles.sectionLabel}>Logo</Text>
          <View style={styles.logoSection}>
            <TouchableOpacity
              style={[styles.logoPreview, { borderColor: teamColor }]}
              onPress={handlePickImage}
            >
              {customLogoUri ? (
                <Image source={{ uri: customLogoUri }} style={styles.logoImage} />
              ) : (
                <Ionicons name={selectedIcon} size={48} color={teamColor} />
              )}
              <Text style={styles.logoHint}>Tap to import image</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionLabel}>Or choose an icon</Text>
          <View style={styles.iconGrid}>
            {ICON_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.id}
                style={[
                  styles.iconOption,
                  selectedIcon === opt.id && !customLogoUri && styles.iconOptionSelected,
                ]}
                onPress={() => {
                  setSelectedIcon(opt.id);
                  setCustomLogoUri(null);
                }}
              >
                <Ionicons
                  name={opt.icon}
                  size={24}
                  color={selectedIcon === opt.id && !customLogoUri ? teamColor : theme.colors.textTertiary}
                />
                <Text style={styles.iconLabel}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.nextBtn, { backgroundColor: teamColor }]}
            onPress={() => {
              if (!teamName.trim()) {
                Alert.alert("Team Name Required", "Please enter a team name.");
                return;
              }
              setStep(1);
            }}
          >
            <Text style={styles.nextBtnText}>Next: Select Players</Text>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* Step 1: Player Selection */}
      {step === 1 && (
        <View style={{ flex: 1 }}>
          {/* Auto select button */}
          <View style={styles.autoSelectRow}>
            <TouchableOpacity style={styles.autoSelectBtn} onPress={handleAutoSelect}>
              <Ionicons name="flash" size={16} color={theme.colors.accent} />
              <Text style={styles.autoSelectText}>Auto-Select Best {MAX_SQUAD}</Text>
            </TouchableOpacity>
            <Text style={styles.selectedCount}>
              {selectedPlayers.length}/{MAX_SQUAD}
            </Text>
          </View>

          {/* Search + Filter */}
          <View style={styles.searchRow}>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={16} color={theme.colors.textTertiary} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search players..."
                placeholderTextColor={theme.colors.textTertiary}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>
          </View>
          <View style={styles.filterRow}>
            {["ALL", "GK", "DEF", "MID", "FWD"].map((pos) => (
              <TouchableOpacity
                key={pos}
                style={[styles.filterChip, positionFilter === pos && styles.filterChipActive]}
                onPress={() => setPositionFilter(pos)}
              >
                <Text style={[styles.filterText, positionFilter === pos && styles.filterTextActive]}>
                  {pos === "ALL" ? "All" : pos}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Player list */}
          <FlatList
            data={filteredPlayers}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => {
              const isSelected = selectedPlayers.includes(item.id);
              return (
                <TouchableOpacity
                  style={[styles.playerRow, isSelected && styles.playerRowSelected]}
                  onPress={() => togglePlayer(item.id)}
                  activeOpacity={0.7}
                >
                  <View style={styles.playerInfo}>
                    <Text style={[styles.playerName, isSelected && { color: theme.colors.textPrimary }]}>
                      {item.name}
                    </Text>
                    <Text style={styles.playerMeta}>
                      {item.position} • Age {item.age} • {item.teamName}
                    </Text>
                  </View>
                  <View style={[styles.ovrBadge, { borderColor: theme.getRatingColor(item.overall / 10) }]}>
                    <Text style={[styles.ovrText, { color: theme.getRatingColor(item.overall / 10) }]}>
                      {item.overall}
                    </Text>
                  </View>
                  <Ionicons
                    name={isSelected ? "checkmark-circle" : "ellipse-outline"}
                    size={24}
                    color={isSelected ? theme.colors.accent : theme.colors.textTertiary}
                  />
                </TouchableOpacity>
              );
            }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
            showsVerticalScrollIndicator={false}
          />

          {/* Confirm */}
          {selectedPlayers.length >= 11 && (
            <View style={styles.confirmBar}>
              <TouchableOpacity
                style={[styles.confirmBtn, { backgroundColor: teamColor }]}
                onPress={handleConfirm}
              >
                <Ionicons name="checkmark" size={20} color="#fff" />
                <Text style={styles.confirmText}>
                  Create {teamName} ({selectedPlayers.length} players)
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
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
  backBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: theme.colors.textPrimary },
  stepContent: { padding: 16, paddingBottom: 40 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    marginTop: 20,
    marginBottom: 8,
  },
  nameInput: {
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  colorGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  colorSwatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: "transparent",
  },
  colorSwatchSelected: { borderColor: "#fff", borderWidth: 3 },
  logoSection: { alignItems: "center" },
  logoPreview: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
  },
  logoImage: { width: 94, height: 94, borderRadius: 47 },
  logoHint: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 6 },
  iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  iconOption: {
    width: (SCREEN_WIDTH - 48) / 4,
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  iconOptionSelected: { borderColor: theme.colors.accent, borderWidth: 2 },
  iconLabel: { fontSize: 10, color: theme.colors.textTertiary, marginTop: 4 },
  nextBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 30,
  },
  nextBtnText: { fontSize: 16, fontWeight: "700", color: "#fff" },
  autoSelectRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  autoSelectBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.accent + "22",
    borderWidth: 1,
    borderColor: theme.colors.accent + "44",
  },
  autoSelectText: { fontSize: 13, fontWeight: "700", color: theme.colors.accent },
  selectedCount: { fontSize: 14, fontWeight: "800", color: theme.colors.textPrimary },
  searchRow: { paddingHorizontal: 16, marginBottom: 8 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.textPrimary, padding: 0 },
  filterRow: { flexDirection: "row", paddingHorizontal: 16, gap: 6, marginBottom: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  filterChipActive: { backgroundColor: theme.colors.accent + "22", borderColor: theme.colors.accent },
  filterText: { fontSize: 11, fontWeight: "700", color: theme.colors.textTertiary },
  filterTextActive: { color: theme.colors.accent },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    padding: 12,
    marginBottom: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    gap: 10,
  },
  playerRowSelected: { borderColor: theme.colors.accent, borderWidth: 1.5 },
  playerInfo: { flex: 1 },
  playerName: { fontSize: 14, fontWeight: "600", color: theme.colors.textSecondary },
  playerMeta: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  ovrBadge: {
    width: 36,
    height: 36,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  ovrText: { fontSize: 14, fontWeight: "800" },
  confirmBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: theme.colors.secondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.cardBorder,
  },
  confirmBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  confirmText: { fontSize: 15, fontWeight: "700", color: "#fff" },
});