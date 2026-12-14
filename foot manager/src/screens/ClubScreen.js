import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import GroundsView from "../components/GroundsView";
import { formatMoney, getStadiumCapacity, FACILITY_DEFS } from "../utils/clubSystems";

const SECTIONS = [
  {
    title: "Grounds",
    items: [
      { id: "Stadium", label: "Stadium", icon: "business", color: "#4DA3FF", desc: "Stands, seats, roof" },
      { id: "Facilities", label: "Facilities", icon: "construct", color: "#FF5C7A", desc: "Upgrade buildings" },
      { id: "Training", label: "Training", icon: "barbell", color: "#FFA53D", desc: "Weekly focus" },
      { id: "Academy", label: "Academy", icon: "school", color: "#A78BFA", desc: "Youth prospects" },
    ],
  },
  {
    title: "Office",
    items: [
      { id: "Staff", label: "Staff", icon: "people-circle", color: "#00C7BE", desc: "Coaches & scouts" },
      { id: "Finances", label: "Finances", icon: "wallet", color: "#00E08A", desc: "Ledger & budget" },
      { id: "Sponsors", label: "Sponsors", icon: "megaphone", color: "#FFC94A", desc: "Commercial deals" },
      { id: "TeamManagement", label: "Contracts", icon: "document-text", color: "#FF8C42", desc: "Sell & loan" },
    ],
  },
  {
    title: "Competition",
    items: [
      { id: "LeagueTable", label: "League", icon: "podium", color: "#4DA3FF", desc: "Standings" },
      { id: "Objectives", label: "Objectives", icon: "flag", color: "#FFC94A", desc: "Board targets" },
      { id: "Cup", label: "Cup", icon: "trophy-outline", color: "#FFB020", desc: "Knock-out cup" },
      { id: "Awards", label: "Awards", icon: "trophy", color: "#FFD23F", desc: "Season honours" },
      { id: "ClubOverview", label: "Season", icon: "stats-chart", color: "#A78BFA", desc: "Season overview" },
      { id: "Dynamics", label: "Dressing Room", icon: "people", color: "#00E08A", desc: "Morale & promises" },
    ],
  },
  {
    title: "Manager",
    items: [
      { id: "Mailbox", label: "Inbox", icon: "mail", color: "#00E08A", desc: "News & offers" },
      { id: "Stadium", params: { tab: "Tickets" }, key: "Tickets", label: "Tickets", icon: "ticket", color: "#4DA3FF", desc: "Matchday prices" },
      { id: "UltimateTeam", label: "Ultimate", icon: "albums", color: "#FF5C7A", desc: "Card minigame" },
      { id: "Settings", label: "Settings", icon: "settings", color: "#8E8E93", desc: "Save & data" },
    ],
  },
];

export default function ClubScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const capacity = getStadiumCapacity(state.stadium);
  const avgFacility = state.facilities
    ? (Object.keys(FACILITY_DEFS).reduce((s, k) => s + (state.facilities[k]?.level || 1), 0) / Object.keys(FACILITY_DEFS).length).toFixed(1)
    : "1.0";

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 24 }} testID="club-screen">
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        {team && <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={40} />}
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>CLUB HQ</Text>
          <Text style={styles.title} numberOfLines={1}>{team?.name || "Club"}</Text>
        </View>
        <View style={styles.budget}>
          <Text style={styles.budgetText}>{formatMoney(team?.budget || 0)}</Text>
        </View>
      </View>

      <View style={{ paddingHorizontal: 14, paddingTop: 12 }}>
        <GroundsView
          facilities={state.facilities}
          stadium={state.stadium}
          teamColor={team?.teamColor}
          width={Math.min(winW, 820) - 28}
          onPressBuilding={(key) => navigation.navigate(key === "stadium" ? "Stadium" : key === "trainingGround" ? "Training" : key === "youthAcademy" ? "Academy" : "Facilities")}
        />
        <View style={styles.stats}>
          {[
            ["Capacity", capacity.toLocaleString()],
            ["Facilities", `Lv ${avgFacility}`],
            ["Staff", `${Object.keys(state.staff || {}).length}/7`],
            ["Sponsors", `${(state.sponsors || []).length}/4`],
          ].map(([l, v]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statVal}>{v}</Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </View>

        {SECTIONS.map((sec) => (
          <View key={sec.title}>
            <Text style={styles.section}>{sec.title}</Text>
            <View style={styles.grid}>
              {sec.items.map((it) => (
                <TouchableOpacity key={it.key || it.id} testID={`club-${it.key || it.id}`} style={styles.tile} activeOpacity={0.8} onPress={() => navigation.navigate(it.id, it.params)}>
                  <View style={[styles.tileIcon, { backgroundColor: theme.alpha(it.color, 0.15) }]}>
                    <Ionicons name={it.icon} size={20} color={it.color} />
                  </View>
                  <Text style={styles.tileLabel}>{it.label}</Text>
                  <Text style={styles.tileDesc} numberOfLines={1}>{it.desc}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary },
  budget: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.colors.accentSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.accent },
  budgetText: { fontSize: 12, fontWeight: "900", color: theme.colors.accent },
  stats: { flexDirection: "row", gap: 8, marginTop: 10 },
  stat: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  statVal: { fontSize: 13, fontWeight: "900", color: theme.colors.textPrimary },
  statLabel: { fontSize: 9, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 2 },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase", marginTop: 18, marginBottom: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: "23%", flexGrow: 1, alignItems: "center", paddingVertical: 12, paddingHorizontal: 4, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  tileIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  tileLabel: { fontSize: 11, fontWeight: "800", color: theme.colors.textPrimary },
  tileDesc: { fontSize: 9, color: theme.colors.textTertiary, marginTop: 1 },
});
