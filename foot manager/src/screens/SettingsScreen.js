import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useGame } from "../context/GameContext";
import { gameActions, initialGameState } from "../utils/gameState";
import { startNextSeason } from "../utils/worldFlow";
import { theme } from "../styles/theme";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { deleteSave } from "../utils/saveSystem";
import { TeamBadge } from "../components/UI";

const SettingsScreen = ({ navigation }) => {
  const { state, dispatch } = useGame();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);

  const handleDeleteData = () => {
    Alert.alert(
      "Delete All Data",
      "This will permanently delete your saved game and all progress. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Everything",
          style: "destructive",
          onPress: async () => {
            try {
              await AsyncStorage.removeItem("footballManagerSave");
              await deleteSave();
              // Reset state back to uninitialized - HomeScreen will show new game options
              dispatch({
                type: gameActions.LOAD_GAME,
                payload: { ...initialGameState, initialized: false },
              });
              Alert.alert(
                "Data Deleted",
                "Your save data has been cleared. Go to the Home screen to start a new game.",
              );
            } catch (e) {
              Alert.alert("Error", "Failed to delete save data.");
            }
          },
        },
      ],
    );
  };

  const handleResetSeason = () => {
    Alert.alert(
      "Reset Season",
      "This will reset the current season to Week 1 without deleting your team data.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset Season",
          style: "destructive",
          onPress: async () => {
            await startNextSeason(state, dispatch);
            Alert.alert("Season Reset", "A new season has started.");
          },
        },
      ],
    );
  };

  const SettingRow = ({ icon, title, subtitle, onPress, danger, right }) => (
    <TouchableOpacity
      style={styles.settingRow}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View
        style={[
          styles.iconCircle,
          danger && { backgroundColor: theme.colors.error + "22" },
        ]}
      >
        <Ionicons
          name={icon}
          size={20}
          color={danger ? theme.colors.error : theme.colors.accent}
        />
      </View>
      <View style={styles.settingText}>
        <Text
          style={[styles.settingTitle, danger && { color: theme.colors.error }]}
        >
          {title}
        </Text>
        {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
      </View>
      {right || (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.colors.textTertiary}
        />
      )}
    </TouchableOpacity>
  );

  const InfoCard = ({ label, value }) => (
    <View style={styles.infoCard}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Settings</Text>
        <Text style={styles.headerSubtitle}>Manage your game</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Game Info Section */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>Game Info</Text>
        </View>

        <View style={styles.infoGrid}>
          <InfoCard label="Team" value={playerTeam?.name || "None"} />
          <InfoCard label="Season" value={`${state.currentSeason}`} />
          <InfoCard
            label="Week"
            value={`${state.currentWeek}/${state.matches.length > 0 ? Math.max(...state.matches.map((m) => m.week)) : 38}`}
          />
          <InfoCard
            label="Budget"
            value={
              playerTeam ? `$${(playerTeam.budget / 1000000).toFixed(1)}M` : "-"
            }
          />
          <InfoCard
            label="Squad Size"
            value={playerTeam ? `${playerTeam.players.length}` : "-"}
          />
          <InfoCard label="Manager Trust" value={`${state.managerTrust}%`} />
        </View>

        {/* Team Info Section */}
        {playerTeam && (
          <>
            <View style={styles.sectionBubble}>
              <Text style={styles.sectionBubbleText}>Team Settings</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.teamHeader}>
                <TeamBadge
                  teamName={playerTeam.displayName || playerTeam.name}
                  teamColor={playerTeam.teamColor}
                  logoUrl={playerTeam.teamLogoUrl}
                  size={48}
                  style={{
                    borderColor: playerTeam.teamColor || theme.colors.accent,
                  }}
                />
                <View>
                  <Text style={styles.teamName}>
                    {playerTeam.displayName || playerTeam.name}
                  </Text>
                  <Text style={styles.teamInfo}>
                    {playerTeam.shortName || playerTeam.symbolicName} | OVR{" "}
                    {Math.round(
                      playerTeam.players.reduce((s, p) => s + p.overall, 0) /
                        playerTeam.players.length,
                    )}
                  </Text>
                </View>
              </View>
            </View>

            <SettingRow
              icon="options-outline"
              title="Tactics & Formation"
              subtitle={`Current: ${playerTeam.formation}`}
              onPress={() => navigation.navigate("Tactics")}
            />
          </>
        )}

        {/* Danger Zone */}
        <View
          style={[
            styles.sectionBubble,
            { backgroundColor: theme.colors.error + "22" },
          ]}
        >
          <Text
            style={[styles.sectionBubbleText, { color: theme.colors.error }]}
          >
            Danger Zone
          </Text>
        </View>

        <SettingRow
          icon="refresh-outline"
          title="New Season"
          subtitle="Advance to the next season"
          onPress={handleResetSeason}
          danger
        />

        <SettingRow
          icon="trash-outline"
          title="Delete All Data"
          subtitle="Permanently erase your save and start over"
          onPress={handleDeleteData}
          danger
        />

        {/* About Section */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>About</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.aboutTitle}>Football Manager</Text>
          <Text style={styles.aboutText}>Version 2.0</Text>
          <Text style={styles.aboutText}>
            Manage your team, set tactics, make transfers, and lead your club to
            glory!
          </Text>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  header: {
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  sectionBubble: {
    backgroundColor: theme.colors.accent + "22",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignSelf: "flex-start",
    marginTop: 20,
    marginBottom: 12,
  },
  sectionBubbleText: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    color: theme.colors.accent,
  },
  infoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  infoCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 14,
    minWidth: "30%",
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  teamHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  teamBadge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: theme.colors.accent + "33",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.accent + "44",
  },
  teamBadgeText: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.accent,
  },
  teamName: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
  },
  teamInfo: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    gap: 12,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.accent + "22",
    alignItems: "center",
    justifyContent: "center",
  },
  settingText: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  settingSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  aboutTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    marginBottom: 4,
  },
  aboutText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    lineHeight: 20,
    marginTop: 4,
  },
});

export default SettingsScreen;
