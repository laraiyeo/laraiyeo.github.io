/**
 * ProScreen.js — Pro: what it gives, what it costs, and everything the stores
 * ask for beside a subscription (renewal, how to cancel, restore, terms and
 * privacy). The purchase itself is services/purchases.js.
 *
 * Route params: { from?: "developer" | "country" | "nation" | "slot" | … }: the
 * lock that led here; its benefit comes first.
 */
import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Linking, Platform, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import Coin from "../ultimate/Coin";
import { useUT } from "../ultimate/UTContext";
import { HeaderBackButton } from "../components/BackButton";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { LEGAL, PRO } from "../config/monetization";
import { useStore, buy, restore, initPurchases } from "../services/purchases";
import { track } from "../services/analytics";
import { EXTRA_SLOTS, FREE_COUNTRIES } from "../utils/unlocks";
import { WORLD_COUNTRIES } from "../data/worldLeagues";
import { untilWeekly } from "../utils/proCoins";

const fmt = (n) => n.toLocaleString("en-US");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayText = (ms) => {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

const BENEFITS = [
  { id: "country", icon: "earth", title: `All ${WORLD_COUNTRIES.length} countries`, text: `Start and move anywhere. ${FREE_COUNTRIES.length} are free without Pro.` },
  { id: "nation", icon: "flag", title: "Every nation", text: "Lead any side at the summer tournaments, not only the five smallest." },
  { id: "coins", icon: null, title: `${fmt(PRO.weeklyCoins)} coins a week`, text: "Paid by themselves, for as long as you have Pro." },
  { id: "developer", icon: "code-slash", title: "Developer mode", text: "Edit clubs, players, money and stadiums in a career you start with it." },
  { id: "ads", icon: "eye-off", title: "No ads", text: "None at all, in every part of the game." },
  { id: "slot", icon: "albums", title: `${EXTRA_SLOTS.length} more save slots`, text: "Five careers side by side instead of three." },
];

/** Where a subscription is cancelled. */
const manageUrl = (store) => store.manage || (Platform.OS === "android" ? "https://play.google.com/store/account/subscriptions" : "https://apps.apple.com/account/subscriptions");
const open = (url) => Linking.openURL(url).catch(() => Alert.alert("Couldn't open the page", url));

const STATUS_TEXT = {
  idle: "Connecting to the store…",
  loading: "Connecting to the store…",
  unavailable: "Pro is bought in the iPhone or Android app. The store isn't available in this version.",
  offline: "The store can't be reached. Check your connection.",
};

export default function ProScreen({ navigation, route }) {
  const store = useStore();
  const { wallet } = useUT();
  const { insets, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge();
  const [restoring, setRestoring] = useState(false);
  const from = route?.params?.from;
  useEffect(() => {
    initPurchases();
    track("pro_page_seen", { from: from || "menu" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const product = store.products[PRO.product];
  const price = product?.priceString || PRO.price;
  const on = !!store.pro;
  const benefits = [...BENEFITS].sort((a, b) => (b.id === from) - (a.id === from));

  const subscribe = async () => {
    const r = await buy(PRO.product);
    if (r.ok) Alert.alert("Welcome to Pro", "Everything is open, and your first weekly coins are on their way.");
    else if (!r.cancelled) Alert.alert("Not bought", r.message);
  };
  const again = async () => {
    setRestoring(true);
    const r = await restore();
    setRestoring(false);
    Alert.alert(r.ok ? (r.pro || r.noAds ? "Restored" : "Nothing to restore") : "Not restored", r.ok ? (r.pro ? "Pro is on again." : r.noAds ? "Ads are switched off again. No Pro subscription was found for this account." : "No earlier purchase was found for this account.") : r.message);
  };

  const hero = (
    // (dark in both modes: its colours are written as they are)
    <LinearGradient colors={["#3A2A08", "#1A1410", "#141014"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, compact && { paddingVertical: 16 }]}>
      <View style={styles.gem}>
        <Ionicons name="diamond" size={26} color="#1A1410" />
      </View>
      <Text asWritten style={styles.heroTitle}>SportsHeart Pro</Text>
      <Text asWritten style={styles.heroText}>{on ? "Pro is on. Thank you for supporting the game." : "The whole game, open."}</Text>
    </LinearGradient>
  );

  const listEl = (
    <View style={styles.card} testID="pro-benefits">
      {benefits.map((b, i) => (
        <View key={b.id} style={[styles.row, i > 0 && styles.line, b.id === from && styles.rowOn]} testID={`pro-benefit-${b.id}`}>
          <View style={styles.icon}>{b.icon ? <Ionicons name={b.icon} size={18} color={theme.colors.gold} /> : <Coin size={20} />}</View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.rowTitle}>{b.title}</Text>
            <Text style={styles.rowText}>{b.text}</Text>
          </View>
        </View>
      ))}
    </View>
  );

  const buyEl = on ? (
    <View style={[styles.card, styles.pay]} testID="pro-active">
      <Text style={styles.price}>{store.pro === "code" ? "With the SportsHeart code" : store.renews ? "Active" : "Cancelled"}</Text>
      <Text style={styles.center}>
        {store.pro === "code"
          ? "Pro stays on for this device. Nothing is charged."
          : !store.until
            ? "Your subscription is running."
            : store.renews
              ? `Renews on ${dayText(store.until)}.`
              : `Runs until ${dayText(store.until)} and isn't renewed.`}
      </Text>
      {wallet?.proAt ? <Text style={styles.center} testID="pro-next-coins">Next {fmt(PRO.weeklyCoins)} coins {untilWeekly(wallet)}.</Text> : null}
      {store.pro === "sub" ? (
        <TouchableOpacity style={styles.quiet} onPress={() => open(manageUrl(store))} testID="pro-manage">
          <Text style={styles.quietText}>Manage or cancel</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  ) : (
    <View style={[styles.card, styles.pay]} testID="pro-buy">
      <Text style={styles.price} testID="pro-price">{price}<Text style={styles.per}> a month</Text></Text>
      <TouchableOpacity style={[styles.primary, (!product || store.busy) && { opacity: 0.5 }]} disabled={!product || !!store.busy} onPress={subscribe} testID="pro-subscribe">
        {store.busy === PRO.product ? <ActivityIndicator color="#1A1410" /> : <Text asWritten style={styles.primaryText}>Get Pro</Text>}
      </TouchableOpacity>
      {product ? null : <Text style={styles.center} testID="pro-store-status">{STATUS_TEXT[store.status] || "Pro isn't for sale in the store right now. Please try again later."}</Text>}
      <Text style={styles.small}>
        {price} every month. It renews by itself each month until you cancel, at least 24 hours before the month ends. Cancel any time in your {Platform.OS === "android" ? "Google Play" : "App Store"} subscriptions; Pro then stays on until the month you paid for is over.
      </Text>
      <TouchableOpacity style={styles.quiet} disabled={restoring} onPress={again} testID="pro-restore">
        <Text style={styles.quietText}>{restoring ? "Looking…" : "Restore purchases"}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.quiet} onPress={() => navigation.navigate("Settings")} testID="pro-code">
        <Text style={styles.quietText}>I have a code</Text>
      </TouchableOpacity>
    </View>
  );

  const endEl = (
    <>
      <Text style={styles.small}>
        If Pro ends, your saves, coins and everything you unlocked with coins stay. A career with developer mode goes on as it is; only its editing is shut.
      </Text>
      <View style={styles.links}>
        <TouchableOpacity onPress={() => open(LEGAL.terms)} testID="pro-terms"><Text style={styles.link}>Terms of use</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => open(LEGAL.privacy)} testID="pro-privacy"><Text style={styles.link}>Privacy policy</Text></TouchableOpacity>
      </View>
    </>
  );
  const pad = [styles.scroll, { paddingBottom: insets.bottom + 28 }];
  return (
    <View style={styles.container} testID="pro-screen">
      <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
        <HeaderBackButton navigation={navigation} testID="pro-back" />
        <Text style={[styles.title, compact && { fontSize: 18 }]} numberOfLines={1}>Pro</Text>
      </View>
      {split ? (
        <SplitPanes
          testID="pro-split"
          left={<ScrollView contentContainerStyle={pad} showsVerticalScrollIndicator={false}>{hero}{buyEl}{endEl}</ScrollView>}
          right={<ScrollView contentContainerStyle={pad} showsVerticalScrollIndicator={false}>{listEl}</ScrollView>}
        />
      ) : (
        <ScrollView contentContainerStyle={pad} showsVerticalScrollIndicator={false}>
          {hero}
          {on ? buyEl : null}
          {listEl}
          {on ? null : buyEl}
          {endEl}
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  title: { flex: 1, fontSize: 22, fontWeight: "800", color: theme.colors.textPrimary },
  scroll: { padding: 14, gap: 12 },
  hero: { alignItems: "center", paddingVertical: 24, paddingHorizontal: 18, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,201,74,0.45)" },
  gem: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", backgroundColor: "#FFC94A" },
  heroTitle: { marginTop: 10, fontSize: 25, fontWeight: "900", color: "#FFFFFF" },
  heroText: { marginTop: 3, fontSize: 14.5, color: "#E6D9B8", textAlign: "center" },
  card: { borderRadius: 16, backgroundColor: theme.colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  rowOn: { backgroundColor: theme.colors.goldSoft },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.goldSoft },
  rowTitle: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary },
  rowText: { marginTop: 1, fontSize: 12.5, lineHeight: 17, color: theme.colors.textSecondary },
  pay: { padding: 16, alignItems: "center", gap: 8 },
  price: { fontSize: 24, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center" },
  per: { fontSize: 15, fontWeight: "700", color: theme.colors.textSecondary },
  center: { fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary, textAlign: "center" },
  primary: { alignSelf: "stretch", alignItems: "center", paddingVertical: 15, borderRadius: 14, backgroundColor: "#FFC94A" },
  primaryText: { fontSize: 16, fontWeight: "900", color: "#1A1410" },
  small: { fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary, textAlign: "center" },
  quiet: { paddingVertical: 8, paddingHorizontal: 16 },
  quietText: { fontSize: 13.5, fontWeight: "800", color: theme.colors.accent },
  links: { flexDirection: "row", justifyContent: "center", gap: 26 },
  link: { paddingVertical: 8, fontSize: 13, fontWeight: "700", color: theme.colors.accent },
});
