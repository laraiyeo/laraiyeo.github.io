import React, { useMemo } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes, { paneWidths } from "../components/SplitPanes";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { theme } from "../styles/theme";
import { TeamBadge } from "../components/UI";
import GroundMap from "../components/ground/GroundMap";
import { formatMoney, getStadiumCapacity, getFloodlightOption, STAFF_ROLES } from "../utils/clubSystems";
import { fundsStyle } from "../utils/money";
import { sponsorSlots, stadiumDisplayName } from "../utils/sponsors";
import { overallMood, moodLabel } from "../utils/fans";
import { helperMood } from "../utils/events";
import { promotionMeter } from "../utils/grading";
import { reputationLabel } from "../utils/clubScale";
import { devOn } from "../utils/developer";

const SECTIONS = [
  {
    title: "Grounds",
    items: [
      { id: "Stadium", label: "The Ground", icon: "business", color: "#4DA3FF", desc: "Build & stands" },
      { id: "Clubhouse", label: "Clubhouse", icon: "beer", color: "#E0A458", desc: "Fans, prices, events" },
      { id: "Training", label: "Training", icon: "barbell", color: "#FFA53D", desc: "Weekly focus" },
      { id: "Academy", label: "Academy", icon: "school", color: "#A78BFA", desc: "Youth prospects" },
    ],
  },
  {
    title: "Office",
    items: [
      { id: "Office", label: "Club Office", icon: "briefcase", color: "#00C7BE", desc: "Staff & loans" },
      { id: "Facilities", label: "Facilities", icon: "construct", color: "#FF5C7A", desc: "Upgrade buildings" },
      { id: "Finances", label: "Finances", icon: "wallet", color: "#00E08A", desc: "Ledger & budget" },
      { id: "Sponsors", label: "Sponsors", icon: "megaphone", color: "#FFC94A", desc: "Commercial deals" },
      { id: "TeamManagement", label: "Squad Hub", icon: "document-text", color: "#FF8C42", desc: "Depth, contracts, sell & loan" },
      { id: "Scout", label: "Scout", icon: "telescope", color: "#4DA3FF", desc: "Scouting trips" },
      { id: "ClubLook", label: "Club Look", icon: "color-palette", color: "#A78BFA", desc: "Badge & colours" },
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
      { id: "HeadToHead", label: "Head to Head", icon: "git-compare", color: "#FF5C7A", desc: "Rivals & records" },
      { id: "Friendlies", label: "Friendlies", icon: "football-outline", color: "#4DA3FF", desc: "Book a friendly" },
      { id: "TournamentHistory", label: "Tournaments", icon: "earth", color: "#FFC94A", desc: "World Cup & past winners" },
    ],
  },
  {
    title: "Manager",
    items: [
      { id: "Mailbox", label: "Inbox", icon: "mail", color: "#00E08A", desc: "News & offers" },
      { id: "Clubhouse", params: { tab: "Prices" }, key: "Tickets", label: "Tickets", icon: "ticket", color: "#4DA3FF", desc: "Matchday prices" },
      { id: "Coins", label: "Coins", icon: "server", color: "#FFC94A", desc: "Rewards & budget" },
      { id: "Guide", label: "How to Play", icon: "book", color: "#4DA3FF", desc: "The game explained" },
      { id: "UltimateTeam", label: "Ultimate", icon: "albums", color: "#FF5C7A", desc: "Card minigame" },
      { id: "Settings", label: "Settings", icon: "settings", color: "#8E8E93", desc: "Save & data" },
    ],
  },
];

export default function ClubScreen({ navigation }) {
  const { state } = useGame();
  const insets = useSafeAreaInsets();
  const { width: winW, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const team = state.teams.find((t) => t.id === state.playerTeam);
  const capacity = getStadiumCapacity(state.stadium);
  const staffCount = Object.keys(state.staff || {}).length;
  const slots = sponsorSlots(state).length;
  const mood = state.fans ? moodLabel(overallMood(state.fans)) : null;
  const helpers = state.calendar ? helperMood(state) : null;
  // Only recomputed when something it reads changes (coming back to the tab re-renders this screen)
  const meter = useMemo(() => {
    try {
      return promotionMeter(state);
    } catch (e) {
      return null;
    }
  }, [state.stadium, state.ground, state.league, state.contracts, state.grading, state.currentSeason, state.currentWeek, state.world, state.selectedLeague, state.playerTeam]);
  // Stable props so the (memoised) ground preview skips re-rendering unless the ground itself changed
  const teamColors = useMemo(() => [team?.teamColor || "#C8102E", team?.teamAwayColor || "#FFFFFF"], [team?.teamColor, team?.teamAwayColor]);
  const lux = getFloodlightOption(state.stadium?.floodlights).lux;
  // Split screen (a phone on its side, a tablet): the ground and meters on the
  // left, the club's rooms on the right, each scrolling on its own
  const paneW = split ? paneWidths(winW).left : Math.min(winW, 820);
  const mapW = paneW - 28;

  const header = (
    <View style={[styles.header, compact && styles.headerCompact, { paddingTop: compact ? headerTop : insets.top + 10 }, headerEdge]}>
      {team && <TeamBadge teamName={team.name} teamColor={team.teamColor} logoUrl={team.teamLogoUrl} size={compact ? 28 : 40} />}
      <View style={{ flex: 1 }}>
        {!compact && <Text style={styles.kicker}>CLUB HQ</Text>}
        <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={1}>{team?.name || "Club"}</Text>
      </View>
      <View style={styles.budget}>
        <Text style={[styles.budgetText, fundsStyle(team?.budget)]} testID="club-balance">{formatMoney(team?.budget || 0)}</Text>
      </View>
    </View>
  );

  const overview = (
      <>
        <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate("Stadium")} testID="club-ground-preview">
          <View pointerEvents="none">
            <GroundMap
              stadium={state.stadium}
              ground={state.ground}
              teamColor={team?.teamColor}
              teamColors={teamColors}
              crest={team ? { name: team.name, color: team.teamColor, logoUrl: team.teamLogoUrl || null, crest: team.crest || null } : null}
              clubName={team?.name}
              pitchCondition={state.pitch?.condition}
              lux={lux}
              height={Math.round(paneW * 0.55)}
              width={mapW}
              interactive={false}
              initialZoom={1.25}
            />
          </View>
          <View style={styles.groundTag}>
            <Text style={styles.groundTagText} numberOfLines={1}>{stadiumDisplayName(state)} · tap to build</Text>
          </View>
        </TouchableOpacity>
        {meter && (
          <View style={styles.meters}>
            {[
              [meter.top ? "Grading" : "Promotion", `${meter.filled} of ${meter.segments}`, meter.label, meter.tone === "good" ? "#22C55E" : meter.tone === "mid" ? "#FFC94A" : "#F0526B", "Stadium", { panel: "grading" }],
              ["Fans", mood?.label || "—", `${(state.fans?.base || 0).toLocaleString()} fans · ${(state.fans?.followers || 0).toLocaleString()} followers`, mood?.color || "#888", "Clubhouse", { tab: "Fans" }],
              ["Reputation", reputationLabel(team?.reputation), `${team?.reputation ?? 60}/100`, "#A78BFA", "Clubhouse", { tab: "Honours" }],
              ["Helpers", helpers?.label || "—", helpers ? `${helpers.energy}/${helpers.max} energy for events` : "", helpers?.color || "#888", "Clubhouse", { tab: "Events" }],
            ].map(([k, v, sub, color, to, params]) => (
              <TouchableOpacity key={k} style={styles.meterCard} onPress={() => navigation.navigate(to, params)} activeOpacity={0.85}>
                <Text style={styles.meterK}>{k}</Text>
                <Text style={[styles.meterV, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{v}</Text>
                <Text style={styles.meterSub} numberOfLines={2}>{sub}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={styles.stats}>
          {[
            ["Capacity", capacity.toLocaleString()],
            ["Pitch", `${Math.round(state.pitch?.condition ?? 0)}`],
            ["Staff", `${staffCount}/${Object.keys(STAFF_ROLES).length}`],
            ["Sponsors", `${(state.sponsors || []).length}/${slots}`],
          ].map(([l, v]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statVal}>{v}</Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </View>
      </>
  );

  // Developer mode (chosen when the career started): its editor comes first
  const sections = devOn(state) ? [{ title: "Developer", items: [{ id: "Developer", label: "Edit everything", icon: "code-slash", color: "#F0526B", desc: "Funds, players, staff, fans, stadium" }] }, ...SECTIONS] : SECTIONS;
  const rooms = sections.map((sec) => (
          <View key={sec.title}>
            <Text style={styles.section}>{sec.title}</Text>
            <View style={styles.grid}>
              {sec.items.map((it) => (
                <TouchableOpacity key={it.key || it.id} testID={`club-${it.key || it.id}`} style={[styles.tile, sec.items.length === 9 && !split && { width: "31%" }]} activeOpacity={0.8} onPress={() => navigation.navigate(it.id, it.params)}>
                  <View style={[styles.tileIcon, { backgroundColor: theme.alpha(it.color, 0.15) }]}>
                    <Ionicons name={it.icon} size={20} color={it.color} />
                  </View>
                  <Text style={styles.tileLabel}>{it.label}</Text>
                  <Text style={styles.tileDesc} numberOfLines={1}>{it.desc}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ));

  if (split) {
    return (
      <View style={styles.container} testID="club-screen">
        {header}
        <SplitPanes
          testID="club-split"
          left={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24 }}>
              {overview}
            </ScrollView>
          }
          right={
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 24 }}>
              {rooms}
            </ScrollView>
          }
        />
      </View>
    );
  }

  return (
    <View style={styles.container} testID="club-screen">
      {header}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24 }}>
        {overview}
        {rooms}
      </ScrollView>
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 12, backgroundColor: theme.colors.secondary },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, color: theme.colors.textTertiary },
  title: { fontSize: 22, fontWeight: "900", color: theme.colors.textPrimary },
  headerCompact: { paddingBottom: 6 },
  titleCompact: { fontSize: 18 },
  budget: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.alpha(theme.colors.success, 0.12), borderWidth: StyleSheet.hairlineWidth, borderColor: theme.alpha(theme.colors.success, 0.5) },
  budgetText: { fontSize: 12, fontWeight: "900", color: theme.colors.success },
  stats: { flexDirection: "row", gap: 8, marginTop: 10 },
  groundTag: { position: "absolute", left: 10, bottom: 10, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: "rgba(12,12,12,0.78)", maxWidth: "80%" },
  groundTagText: { fontSize: 11, fontWeight: "800", color: "#FFFFFF" },
  meters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  meterCard: { width: "48%", flexGrow: 1, padding: 10, borderRadius: 12, backgroundColor: theme.colors.cardBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  meterK: { fontSize: 9, fontWeight: "900", letterSpacing: 1, color: theme.colors.textTertiary, textTransform: "uppercase" },
  meterV: { fontSize: 14, fontWeight: "900", marginTop: 2 },
  meterSub: { fontSize: 10, color: theme.colors.textSecondary, marginTop: 2 },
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
