import React, { useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";
import {
  SPONSOR_TYPES,
  getSponsorWeeklyIncome,
  formatMoney,
} from "../utils/clubSystems";

export default function SponsorsScreen({ navigation }) {
  const { state, dispatch } = useGame();
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const sponsors = state.sponsors || [];
  const offers = state.sponsorOffers || [];
  const weekly = getSponsorWeeklyIncome(sponsors);

  useEffect(() => {
    if (offers.length === 0) {
      dispatch({ type: gameActions.REFRESH_SPONSOR_OFFERS });
    }
  }, []);

  const handleSign = (offer) => {
    Alert.alert(
      "Sign Sponsorship?",
      `${offer.name} — ${SPONSOR_TYPES[offer.type]?.name}\n${formatMoney(offer.weeklyAmount)} per week for ${offer.seasons} season${offer.seasons > 1 ? "s" : ""}.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign",
          onPress: () =>
            dispatch({ type: gameActions.SIGN_SPONSOR, payload: { offer } }),
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Sponsors</Text>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => dispatch({ type: gameActions.REFRESH_SPONSOR_OFFERS })}
        >
          <Ionicons name="refresh" size={18} color={theme.colors.accent} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={theme.gradients.gold}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <Text style={styles.heroLabel}>SPONSORSHIP INCOME</Text>
          <Text style={styles.heroValue}>{formatMoney(weekly)}</Text>
          <Text style={styles.heroSub}>per week · {sponsors.length} active deals</Text>
        </LinearGradient>

        {sponsors.length > 0 && (
          <>
            <Text style={styles.sectionLabel}>Active Deals</Text>
            {sponsors.map((s) => {
              const def = SPONSOR_TYPES[s.type] || SPONSOR_TYPES.shirt;
              return (
                <View key={s.id} style={styles.card}>
                  <View
                    style={[
                      styles.iconWrap,
                      { backgroundColor: theme.alpha(def.color, 0.16) },
                    ]}
                  >
                    <Ionicons name={def.icon} size={20} color={def.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{s.name}</Text>
                    <Text style={styles.cardDesc}>{def.name}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.amount}>
                      {formatMoney(s.weeklyAmount)}
                    </Text>
                    <Text style={styles.perWeek}>/wk</Text>
                  </View>
                </View>
              );
            })}
          </>
        )}

        <Text style={styles.sectionLabel}>Available Offers</Text>
        {offers.length === 0 && (
          <View style={styles.empty}>
            <Ionicons
              name="megaphone-outline"
              size={40}
              color={theme.colors.textTertiary}
            />
            <Text style={styles.emptyText}>
              All sponsorship slots are filled. Tap refresh to look for new
              offers.
            </Text>
          </View>
        )}
        {offers.map((o) => {
          const def = SPONSOR_TYPES[o.type] || SPONSOR_TYPES.shirt;
          return (
            <View key={o.id} style={styles.card}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: theme.alpha(def.color, 0.16) },
                ]}
              >
                <Ionicons name={def.icon} size={20} color={def.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{o.name}</Text>
                <Text style={styles.cardDesc}>
                  {def.name} · {o.seasons} season{o.seasons > 1 ? "s" : ""}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.signBtn}
                onPress={() => handleSign(o)}
              >
                <Text style={styles.signBtnText}>
                  {formatMoney(o.weeklyAmount)}/wk
                </Text>
              </TouchableOpacity>
            </View>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 56,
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
  content: { padding: 16 },
  heroCard: {
    borderRadius: theme.borderRadius.lg,
    padding: 18,
    marginBottom: 18,
  },
  heroLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    color: "rgba(0,0,0,0.55)",
  },
  heroValue: {
    fontSize: 32,
    fontWeight: "900",
    color: "#1A1206",
    marginTop: 4,
    letterSpacing: -1,
  },
  heroSub: { fontSize: 11, color: "rgba(0,0,0,0.55)", marginTop: 2 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
    color: theme.colors.textTertiary,
    textTransform: "uppercase",
    marginBottom: 10,
    marginTop: 6,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  cardDesc: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  amount: { fontSize: 14, fontWeight: "800", color: theme.colors.gold },
  perWeek: { fontSize: 10, color: theme.colors.textTertiary },
  signBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.gold,
  },
  signBtnText: { fontSize: 11, fontWeight: "800", color: "#1A1206" },
  empty: { alignItems: "center", paddingVertical: 30, gap: 10 },
  emptyText: {
    fontSize: 12,
    color: theme.colors.textTertiary,
    textAlign: "center",
    paddingHorizontal: 20,
    lineHeight: 18,
  },
});
