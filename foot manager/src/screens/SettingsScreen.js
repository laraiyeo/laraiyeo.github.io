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
import { startNextSeason } from "../utils/worldFlow";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import { HeaderBackButton } from "../components/BackButton";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MAIL_CATEGORIES, MAIL_MAX_AGE_WEEKS, getMailSettings, settingsActions } from "../utils/mailSettings";

const TOAST_MODES = [
  { key: "all", label: "All mail" },
  { key: "important", label: "Decisions only" },
  { key: "off", label: "Off" },
];

/** Mail pop-ups and which kinds of mail are delivered at all. */
function MailSettings({ state, dispatch }) {
  const mail = getMailSettings(state);
  const [open, setOpen] = useState(false);
  const mutedCount = MAIL_CATEGORIES.filter((c) => mail.muted[c.key]).length;
  const set = (payload) => dispatch({ type: settingsActions.UPDATE_MAIL_SETTINGS, payload });
  return (
    <>
      <View style={styles.card} testID="settings-mail">
        <View style={styles.mailHead}>
          <View style={styles.iconCircle}>
            <Ionicons name="notifications-outline" size={20} color={theme.colors.accent} />
          </View>
          <View style={styles.settingText}>
            <Text style={styles.settingTitle}>Mail pop-ups</Text>
            <Text style={styles.settingSubtitle}>
              {mail.toasts === "off"
                ? "No banners: new mail waits quietly in the inbox"
                : mail.toasts === "important"
                  ? "Only mail that needs a decision pops up"
                  : "Every new mail drops in as a banner"}
            </Text>
          </View>
        </View>
        <View style={styles.segment}>
          {TOAST_MODES.map((m) => {
            const on = mail.toasts === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                testID={`settings-toasts-${m.key}`}
                style={[styles.segmentBtn, on && styles.segmentBtnOn]}
                onPress={() => set({ toasts: m.key })}
                activeOpacity={0.8}
              >
                <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.settingRow} testID="settings-mail-autodelete">
        <View style={styles.iconCircle}>
          <Ionicons name="trash-bin-outline" size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>Clear out old mail</Text>
          <Text style={styles.settingSubtitle}>
            {mail.autoDelete
              ? `Mail older than ${MAIL_MAX_AGE_WEEKS} weeks is deleted as the weeks go by. Anything still waiting on a decision stays.`
              : "Mail is kept until the inbox fills up (newest 200)"}
          </Text>
        </View>
        <Switch
          testID="settings-mail-autodelete-switch"
          value={mail.autoDelete}
          onValueChange={(v) => set({ autoDelete: v })}
          trackColor={{ false: theme.colors.surfaceTertiary, true: theme.colors.accent }}
          thumbColor="#fff"
        />
      </View>

      <TouchableOpacity style={styles.settingRow} onPress={() => setOpen((v) => !v)} activeOpacity={0.7} testID="settings-mail-types">
        <View style={styles.iconCircle}>
          <Ionicons name="mail-unread-outline" size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>Mail you receive</Text>
          <Text style={styles.settingSubtitle}>
            {mutedCount ? `${mutedCount} kind${mutedCount === 1 ? "" : "s"} of mail turned off` : "Receiving every kind of mail"}
          </Text>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.colors.textTertiary} />
      </TouchableOpacity>

      {open ? (
        <View style={[styles.card, { paddingVertical: 4 }]}>
          {MAIL_CATEGORIES.map((c, i) => (
            <View key={c.key} style={[styles.mailCatRow, i > 0 && styles.mailCatDivider]}>
              <Ionicons name={c.icon} size={17} color={mail.muted[c.key] ? theme.colors.textTertiary : theme.colors.accent} />
              <View style={styles.settingText}>
                <Text style={[styles.mailCatTitle, mail.muted[c.key] && { color: theme.colors.textTertiary }]}>{c.label}</Text>
                <Text style={styles.mailCatDesc}>{c.desc}</Text>
              </View>
              <Switch
                testID={`settings-mail-${c.key}`}
                value={!mail.muted[c.key]}
                onValueChange={(v) => set({ muted: { [c.key]: !v } })}
                trackColor={{ false: theme.colors.surfaceTertiary, true: theme.colors.accent }}
                thumbColor="#fff"
              />
            </View>
          ))}
          <View style={styles.mailNote}>
            <Ionicons name="lock-closed-outline" size={12} color={theme.colors.textTertiary} />
            <Text style={styles.mailNoteText}>
              Mail that needs a decision always arrives: replies, loan offers, board warnings and job news.
            </Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

const SettingsScreen = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { state, dispatch, resetGame } = useGame();
  const [wiping, setWiping] = useState(false);

  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);

  // Wipe the career and go straight to picking a new club: the stack is
  // rebuilt as [title screen, league select] so nothing from the old career
  // stays mounted, and Back from the picker lands on the title screen.
  const handleDeleteData = () => {
    if (wiping) return;
    Alert.alert(
      "Delete All Data",
      "This will permanently delete your saved career and all progress, then take you to pick a club for a new one. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Everything",
          style: "destructive",
          onPress: async () => {
            setWiping(true);
            try {
              await resetGame();
              navigation.reset({
                index: 1,
                routes: [{ name: "Main", params: { screen: "Home" } }, { name: "LeagueSelect" }],
              });
            } catch (e) {
              setWiping(false);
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
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <HeaderBackButton navigation={navigation} testID="settings-back" />
        <View style={styles.headerText}>
          <Text style={styles.headerTitle} numberOfLines={1}>Settings</Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>Manage your game</Text>
        </View>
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

        {/* Mail & notifications */}
        <View style={styles.sectionBubble}>
          <Text style={styles.sectionBubbleText}>Mail & Notifications</Text>
        </View>
        <MailSettings state={state} dispatch={dispatch} />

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
          subtitle={wiping ? "Deleting..." : "Erase your career and start a new one with a fresh club"}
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
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 12, // + the safe-area top inset, set inline
    paddingBottom: 20,
    paddingHorizontal: 20,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  headerText: { flex: 1, minWidth: 0 },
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
  mailHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  segment: {
    flexDirection: "row",
    marginTop: 12,
    padding: 3,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceSecondary,
    gap: 3,
  },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  segmentBtnOn: { backgroundColor: theme.colors.accent },
  segmentText: { fontSize: 12, fontWeight: "700", color: theme.colors.textSecondary },
  segmentTextOn: { color: "#04140C", fontWeight: "800" },
  mailCatRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  mailCatDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  mailCatTitle: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  mailCatDesc: { fontSize: 11.5, color: theme.colors.textTertiary, marginTop: 1 },
  mailNote: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingTop: 8, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  mailNoteText: { flex: 1, fontSize: 11, lineHeight: 15, color: theme.colors.textTertiary },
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
