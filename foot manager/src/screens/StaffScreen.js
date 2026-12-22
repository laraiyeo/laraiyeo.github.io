import React, { useState } from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import SplitPanes from "../components/SplitPanes";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import {
  STAFF_ROLES,
  getStaffWageBill,
  formatMoney,
} from "../utils/clubSystems";
import { renewAnswer, raiseLabel } from "../utils/staffSystem";
import { fundsColor } from "../utils/money";
import { RenewPicker } from "../components/StaffRenew";
import { StaffMemberDetail } from "../components/StaffDetail";
import { staffLeagueName } from "../utils/staffRelativity";
import { aOrAn } from "../utils/grammar";

const TABS = ["My Staff", "Market"];

export default function StaffScreen({ navigation }) {
  const { headerTop, compact, split } = useScreenSize(); // headerTop: status bar / notch + 12 (6 on a phone on its side)
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const { state, dispatch } = useGame();
  const [tab, setTab] = useState("My Staff");
  const [renewing, setRenewing] = useState(null);
  // Tap a member of staff for their in-depth stats
  const [openRole, setOpenRole] = useState(null);
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const staff = state.staff || {};
  const market = state.staffMarket || [];
  const wageBill = getStaffWageBill(staff);

  const handleHire = (candidate) => {
    const fee = Math.round(candidate.wage * 4);
    if (!playerTeam || playerTeam.budget < fee) {
      Alert.alert(
        "Insufficient Funds",
        `You need ${formatMoney(fee)} to sign ${candidate.name}.`,
      );
      return;
    }
    const existing = staff[candidate.role];
    Alert.alert(
      existing ? "Replace Staff Member?" : "Hire Staff Member?",
      `${candidate.name} — ${STAFF_ROLES[candidate.role]?.name}\nRating ${candidate.rating} · ${formatMoney(candidate.wage)}/wk\nSigning fee: ${formatMoney(fee)}${existing ? `\n\nThis will replace ${existing.name}.` : ""}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: existing ? "Replace" : "Hire",
          onPress: () =>
            dispatch({ type: gameActions.HIRE_STAFF, payload: { candidate } }),
        },
      ],
    );
  };

  const handleFire = (role) => {
    const member = staff[role];
    if (!member) return;
    Alert.alert(
      "Release Staff Member?",
      `${member.name} will leave the club. Severance: ${formatMoney(member.wage * 2)}.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Release",
          style: "destructive",
          onPress: () =>
            dispatch({ type: gameActions.FIRE_STAFF, payload: { role } }),
        },
      ],
    );
  };

  // New deal at a 5% / 7.5% / 10% rise: they may turn a low one down
  const offerRenew = (role, raise, years) => {
    const member = staff[role];
    if (!member) return;
    const r = renewAnswer(state, { ...member, role }, raise, years);
    dispatch({ type: "STAFF_RENEW", payload: { role, raise, years } });
    if (r.ok) {
      setRenewing(null);
      Alert.alert(`${member.name} signed`, `${years} year${years > 1 ? "s" : ""} at ${formatMoney(r.offer.wage)}/wk (${raiseLabel(raise)}).`);
    }
  };

  const renderStaffCard = (role, member) => {
    const def = STAFF_ROLES[role];
    return (
      <View key={role} style={[styles.card, member && openRole === role && { borderColor: theme.alpha(def.color, 0.5) }]}>
        <TouchableOpacity
          activeOpacity={member ? 0.85 : 1}
          disabled={!member}
          onPress={() => setOpenRole(openRole === role ? null : role)}
          style={styles.cardTop}
          testID={`staff-open-${role}`}
        >
          <View
            style={[
              styles.iconWrap,
              { backgroundColor: theme.alpha(def.color, 0.16) },
            ]}
          >
            <Ionicons name={def.icon} size={20} color={def.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.roleLabel}>{def.name}</Text>
            <Text style={styles.memberName}>
              {member ? member.name : "Vacant"}
            </Text>
          </View>
          {member && (
            <View
              style={[
                styles.ratingBadge,
                { backgroundColor: theme.getOverallColor(member.rating) },
              ]}
            >
              <Text style={styles.ratingText}>{member.rating}</Text>
            </View>
          )}
          {member ? (
            <Ionicons
              name={openRole === role ? "chevron-up" : "chevron-down"}
              size={16}
              color={theme.colors.textTertiary}
            />
          ) : null}
        </TouchableOpacity>
        {member ? (
          <>
            <Text style={styles.effectText}>{def.effect(member.rating)}</Text>
            {openRole === role ? (
              <StaffMemberDetail
                member={member}
                role={role}
                state={state}
                testID={`staff-detail-${role}`}
              />
            ) : null}
            <View style={styles.cardBottom}>
              <Text style={styles.wageText}>
                {formatMoney(member.wage)}/wk · {member.contract}y left
              </Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <TouchableOpacity
                  style={styles.renewBtn}
                  onPress={() => setRenewing(renewing === role ? null : role)}
                  testID={`staff-renew-${role}`}
                >
                  <Text style={styles.renewBtnText}>Renew +5–10%</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.fireBtn}
                  onPress={() => handleFire(role)}
                >
                  <Text style={styles.fireBtnText}>Release</Text>
                </TouchableOpacity>
              </View>
            </View>
            {renewing === role ? (
              <RenewPicker
                state={state}
                member={{ ...member, role }}
                budget={playerTeam?.budget || 0}
                onCancel={() => setRenewing(null)}
                onOffer={(raise, years) => offerRenew(role, raise, years)}
                testID={`staff-renew-${role}`}
              />
            ) : null}
          </>
        ) : (
          <Text style={styles.vacantText}>
            Hire {aOrAn(def.name.toLowerCase())} from the market to unlock:{" "}
            {def.effect(70)}
          </Text>
        )}
      </View>
    );
  };

  // A phone on its side: the tabs sit in the header row. A wide screen shows
  // My Staff and the Market side by side, so no tabs at all.
  const tabsInline = compact && !split;
  const tabsEl = (
    <View style={[styles.tabBar, tabsInline && styles.tabBarInline]}>
      {TABS.map((t) => (
        <TouchableOpacity
          key={t}
          style={[styles.tab, tabsInline && styles.tabCompact, tab === t && styles.tabActive]}
          onPress={() => setTab(t)}
        >
          <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
            {t}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const heroEl = (
    <>
        <LinearGradient
          colors={theme.gradients.hero}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>STAFF WAGE BILL</Text>
            <Text style={styles.heroValue}>{formatMoney(wageBill)}</Text>
            <Text style={styles.heroSub}>per week</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.heroLabel}>BUDGET</Text>
            <Text style={[styles.heroValue, { color: fundsColor(playerTeam?.budget, theme.colors.accent) }]}>
              {formatMoney(playerTeam?.budget || 0)}
            </Text>
          </View>
        </LinearGradient>

        <Text style={styles.leagueNote} testID="staff-league-note">
          Ratings and stars are relative to the {staffLeagueName(state)}: the same person rates lower in a stronger league.
        </Text>
    </>
  );
  const myStaffEl = Object.keys(STAFF_ROLES).map((role) => renderStaffCard(role, staff[role]));
  const marketEl = (
          <>
            <TouchableOpacity
              style={styles.refreshBtn}
              onPress={() =>
                dispatch({ type: gameActions.REFRESH_STAFF_MARKET })
              }
            >
              <Ionicons name="refresh" size={15} color={theme.colors.accent} />
              <Text style={styles.refreshText}>Refresh Candidates</Text>
            </TouchableOpacity>

            {market.length === 0 && (
              <View style={styles.empty}>
                <Ionicons
                  name="people-outline"
                  size={40}
                  color={theme.colors.textTertiary}
                />
                <Text style={styles.emptyText}>No candidates available</Text>
              </View>
            )}

            {market.map((c) => {
              const def = STAFF_ROLES[c.role];
              return (
                <View key={c.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View
                      style={[
                        styles.iconWrap,
                        { backgroundColor: theme.alpha(def.color, 0.16) },
                      ]}
                    >
                      <Ionicons name={def.icon} size={20} color={def.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>{c.name}</Text>
                      <Text style={styles.roleLabel}>{def.name}</Text>
                    </View>
                    <View
                      style={[
                        styles.ratingBadge,
                        { backgroundColor: theme.getOverallColor(c.rating) },
                      ]}
                    >
                      <Text style={styles.ratingText}>{c.rating}</Text>
                    </View>
                  </View>
                  <Text style={styles.effectText}>{def.effect(c.rating)}</Text>
                  <View style={styles.cardBottom}>
                    <Text style={styles.wageText}>
                      {formatMoney(c.wage)}/wk · {c.contract}y contract
                    </Text>
                    <TouchableOpacity
                      style={styles.hireBtn}
                      onPress={() => handleHire(c)}
                    >
                      <Text style={styles.hireBtnText}>
                        Hire · {formatMoney(c.wage * 4)}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </>
  );

  return (
    <View style={styles.container}>
      <View style={[styles.header, compact && styles.headerCompact, { paddingTop: headerTop }, headerEdge]}>
        <TouchableOpacity
          style={[styles.iconBtn, compact && styles.iconBtnCompact]}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, compact && styles.headerTitleCompact]}>Staff</Text>
        {tabsInline ? tabsEl : <View style={{ width: compact ? 34 : 40 }} />}
      </View>

      {!compact && !split && tabsEl}

      {split ? (
        <SplitPanes
          testID="staff-split"
          left={
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {heroEl}
              <Text style={styles.paneHead}>MY STAFF</Text>
              {myStaffEl}
              <View style={{ height: 40 }} />
            </ScrollView>
          }
          right={
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              <Text style={styles.paneHead}>MARKET</Text>
              {marketEl}
              <View style={{ height: 40 }} />
            </ScrollView>
          }
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {heroEl}
          {tab === "My Staff" && myStaffEl}
          {tab === "Market" && marketEl}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  leagueNote: { fontSize: 11, color: theme.colors.textTertiary, marginBottom: 10, lineHeight: 15 },
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.secondary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surfaceSecondary,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: theme.colors.textPrimary,
    letterSpacing: -0.3,
  },
  tabBar: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  tabActive: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textSecondary,
  },
  tabTextActive: { color: theme.colors.accent },
  // A phone on its side: a slim header with the tabs in it
  headerCompact: { paddingBottom: 6 },
  iconBtnCompact: { width: 34, height: 34, borderRadius: 17 },
  headerTitleCompact: { fontSize: 17, marginHorizontal: 12 },
  tabBarInline: { flex: 1, paddingTop: 0, paddingHorizontal: 0 },
  tabCompact: { paddingVertical: 6 },
  paneHead: { fontSize: 11, fontWeight: "800", letterSpacing: 1.1, color: theme.colors.textTertiary, marginBottom: 8 },
  content: { padding: 16 },
  heroCard: {
    flexDirection: "row",
    borderRadius: theme.borderRadius.lg,
    padding: 18,
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderStrong,
  },
  heroLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    color: theme.colors.textTertiary,
  },
  heroValue: {
    fontSize: 26,
    fontWeight: "900",
    color: theme.colors.textPrimary,
    marginTop: 4,
    letterSpacing: -0.8,
  },
  heroSub: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  card: {
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  roleLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
  },
  memberName: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.textPrimary,
    marginTop: 1,
  },
  ratingBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingText: { fontSize: 14, fontWeight: "900", color: "#111111" },
  effectText: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textSecondary,
    marginTop: 10,
  },
  cardBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
  },
  wageText: { fontSize: 11, color: theme.colors.textTertiary },
  fireBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.roseSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.rose,
  },
  fireBtnText: { fontSize: 11, fontWeight: "800", color: theme.colors.rose },
  renewBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.accent,
  },
  renewBtnText: { fontSize: 11, fontWeight: "800", color: theme.colors.accent },
  hireBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.accent,
  },
  hireBtnText: { fontSize: 11, fontWeight: "800", color: "#FFFFFF" },
  vacantText: {
    fontSize: 11,
    color: theme.colors.textTertiary,
    marginTop: 10,
    lineHeight: 16,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.accent,
    marginBottom: 12,
  },
  refreshText: { fontSize: 12, fontWeight: "800", color: theme.colors.accent },
  empty: { alignItems: "center", paddingVertical: 40, gap: 10 },
  emptyText: { fontSize: 13, color: theme.colors.textTertiary },
});
