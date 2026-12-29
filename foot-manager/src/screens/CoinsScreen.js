/**
 * CoinsScreen.js — the one coin balance (career and Ultimate Team):
 *  • exchange coins for transfer budget (utils/coinRewards.js),
 *  • what earns coins, and what this career has earned,
 *  • what coins open: countries, nations, save slots (utils/unlocks.js),
 *  • coin packs, Pro and "Remove ads" from the store (services/purchases.js).
 */
import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { useGame } from "../context/GameContext";
import { useUT } from "../ultimate/UTContext";
import Coin from "../ultimate/Coin";
import { HeaderBackButton } from "../components/BackButton";
import SplitPanes from "../components/SplitPanes";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { formatMoney } from "../utils/clubSystems";
import { devOn } from "../utils/developer";
import { REWARD_LIST, EXCHANGE_STEPS, EXCHANGE_SEASON_CAP, coinsToMoney, exchangeLeft } from "../utils/coinRewards";
import { COIN_PACKS, NO_ADS_PRODUCT, ADS } from "../config/monetization";
import { useStore, buy, restore, initPurchases } from "../services/purchases";
import ProRow from "../components/ProRow";
import { useUnlocks } from "../utils/unlocks";
import { usePro } from "../utils/proStatus";
import { WORLD_COUNTRIES } from "../data/worldLeagues";

const fmt = (n) => Math.round(n || 0).toLocaleString("en-US");

function Amount({ coins, size = 13, color }) {
  return (
    <View style={styles.amount}>
      <Coin size={size} />
      <Text style={[styles.amountText, { fontSize: size, color: color || theme.colors.textPrimary }]}>{fmt(coins)}</Text>
    </View>
  );
}

function Exchange() {
  const { state, flushSave } = useGame();
  const { coins, exchangeCoins } = useUT();
  const [amount, setAmount] = useState(EXCHANGE_STEPS[1]);
  const club = (state.teams || []).find((t) => t.id === state.playerTeam);
  if (!club) {
    return <Text style={styles.note} testID="coins-no-career">Open a career to exchange coins for its transfer budget.</Text>;
  }
  const left = exchangeLeft(state);
  const money = coinsToMoney(state, amount);
  const why = coins < amount ? `You need ${fmt(amount - coins)} more coins.` : left < amount ? (left ? `Only ${fmt(left)} coins can still be exchanged this season.` : "You have reached this season's limit.") : null;
  const go = () =>
    Alert.alert("Exchange coins?", `${fmt(amount)} coins become ${formatMoney(money)} for ${club.displayName || club.name}. This can't be turned back.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Exchange",
        onPress: () => {
          const got = exchangeCoins(amount);
          if (!got) return Alert.alert("Not exchanged", "Your balance or this season's limit has changed. Please try again.");
          // Both sides of the deal are written straight away
          setTimeout(() => flushSave?.(), 600);
          return Alert.alert("Added to the budget", `${formatMoney(got)} is in the club's account.`);
        },
      },
    ]);
  return (
    <View style={styles.card} testID="coins-exchange">
      <View style={styles.steps}>
        {EXCHANGE_STEPS.map((n) => (
          <TouchableOpacity key={n} testID={`coins-step-${n}`} style={[styles.step, amount === n && styles.stepOn]} onPress={() => setAmount(n)}>
            <Text style={[styles.stepText, amount === n && styles.stepTextOn]}>{fmt(n)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.deal}>
        <Amount coins={amount} size={16} />
        <Ionicons name="arrow-forward" size={18} color={theme.colors.textTertiary} />
        <Text style={styles.dealMoney} testID="coins-money">{formatMoney(money)}</Text>
      </View>
      <TouchableOpacity testID="coins-exchange-go" style={[styles.primary, why && { opacity: 0.45 }]} disabled={!!why} onPress={go}>
        <Text style={styles.primaryText}>Exchange</Text>
      </TouchableOpacity>
      <Text style={styles.small}>
        {why || `${fmt(left)} of ${fmt(EXCHANGE_SEASON_CAP)} coins left to exchange this season. The rate follows what clubs in your league have to spend.`}
      </Text>
    </View>
  );
}

const STATUS_TEXT = {
  idle: "Connecting to the store…",
  loading: "Connecting to the store…",
  unavailable: "The store isn't available in this version of the app.",
  empty: "The store has nothing for sale right now.",
  offline: "The store can't be reached. Check your connection.",
};

function Store() {
  const store = useStore();
  const [restoring, setRestoring] = useState(false);
  useEffect(() => {
    initPurchases();
  }, []);
  const purchase = async (id, done) => {
    const r = await buy(id);
    if (r.ok) Alert.alert("Thank you", done);
    else if (!r.cancelled) Alert.alert("Not bought", r.message);
  };
  const ready = store.status === "ready";
  const Price = ({ id, done }) => {
    const p = store.products[id];
    if (store.busy === id) return <ActivityIndicator color={theme.colors.accent} />;
    return (
      <TouchableOpacity testID={`buy-${id}`} style={[styles.price, !p && { opacity: 0.4 }]} disabled={!p || !!store.busy} onPress={() => purchase(id, done)}>
        <Text style={styles.priceText}>{p?.priceString || "–"}</Text>
      </TouchableOpacity>
    );
  };
  return (
    <>
      <View style={styles.card} testID="coins-store">
        {COIN_PACKS.map((p, i) => (
          <View key={p.id} style={[styles.row, i > 0 && styles.line]}>
            <Coin size={26} />
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle}>{fmt(p.coins)} coins</Text>
              <Text style={styles.rowText}>{p.tag ? `${p.name} · ${p.tag}` : p.name}</Text>
            </View>
            <Price id={p.id} done={`${fmt(p.coins)} coins are in your balance.`} />
          </View>
        ))}
        {!ready ? <Text style={[styles.small, { marginTop: 0, paddingBottom: 12 }]} testID="coins-store-status">{STATUS_TEXT[store.status] || STATUS_TEXT.offline}</Text> : null}
      </View>
      <View style={styles.card} testID="coins-noads">
        <View style={styles.row}>
          <View style={styles.adsIcon}>
            <Ionicons name={store.noAds ? "checkmark" : "eye-off-outline"} size={17} color={theme.colors.accent} />
          </View>
          <View style={styles.rowMain}>
            <Text style={styles.rowTitle}>{store.noAds ? "Ads are off" : "Remove ads"}</Text>
            <Text style={styles.rowText}>{store.noAds ? (store.pro ? "Pro has no ads." : "Thank you for supporting the game.") : `No more full-screen ads after every ${ADS.gamesPerAd} matches. You pay once.`}</Text>
          </View>
          {store.noAds ? null : <Price id={NO_ADS_PRODUCT} done="Ads are switched off." />}
        </View>
        {store.noAds ? null : (
          <TouchableOpacity
            testID="coins-restore"
            style={[styles.restore, styles.line]}
            disabled={restoring}
            onPress={async () => {
              setRestoring(true);
              const r = await restore();
              setRestoring(false);
              Alert.alert(r.ok ? (r.noAds ? "Restored" : "Nothing to restore") : "Not restored", r.ok ? (r.pro ? "Pro is on again." : r.noAds ? "Ads are switched off again." : "No earlier purchase was found for this account.") : r.message);
            }}
          >
            <Text style={styles.restoreText}>{restoring ? "Looking…" : "Bought it before? Restore"}</Text>
          </TouchableOpacity>
        )}
      </View>
    </>
  );
}

function Rewards() {
  const { state } = useGame();
  const [open, setOpen] = useState(REWARD_LIST[0].group);
  const [all, setAll] = useState(false);
  const dev = !!state.playerTeam && devOn(state), earned = state.playerTeam ? (state.coinBook?.earned || []).filter((e) => e.coins > 0) : [];
  const total = earned.reduce((n, e) => n + e.coins, 0);
  const shown = all ? earned : earned.slice(0, 5);
  return (
    <>
      {earned.length ? (
        <>
          <Text style={styles.head}>Earned in this career: {fmt(total)}</Text>
          <View style={styles.card} testID="coins-earned">
            {shown.map((e, i) => (
              <View key={e.id} style={[styles.row, i > 0 && styles.line]}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{e.title}</Text>
                  <Text style={styles.rowText}>Season {e.season}{e.week ? `, week ${e.week}` : ""}</Text>
                </View>
                <Amount coins={e.coins} color={theme.colors.textPrimary} />
              </View>
            ))}
            {earned.length > 5 ? (
              <TouchableOpacity testID="coins-earned-all" style={[styles.restore, styles.line]} onPress={() => setAll((v) => !v)}>
                <Text style={styles.restoreText}>{all ? "Show fewer" : `Show all ${earned.length}`}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </>
      ) : null}
      <Text style={styles.head}>What earns coins</Text>
      {dev ? <Text testID="coins-dev" style={styles.small}>This career has developer mode on, so nothing in it earns coins. Ultimate Team still does.</Text> : null}
      <View style={styles.card} testID="coins-rewards">
        {REWARD_LIST.map((g, i) => {
          const on = open === g.group;
          return (
            <View key={g.group} style={i > 0 && styles.line}>
              <TouchableOpacity testID={`coins-group-${g.group}`} style={styles.row} onPress={() => setOpen(on ? null : g.group)} activeOpacity={0.7}>
                <Ionicons name={g.icon} size={18} color={theme.colors.accent} />
                <Text style={[styles.rowTitle, { flex: 1 }]}>{g.group}</Text>
                <Ionicons name={on ? "chevron-up" : "chevron-down"} size={16} color={theme.colors.textTertiary} />
              </TouchableOpacity>
              {on
                ? g.rows.map(([label, coins]) => (
                    <View key={label} style={styles.rewardRow}>
                      <Text style={styles.rewardText}>{label}</Text>
                      <Amount coins={coins} size={12} />
                    </View>
                  ))
                : null}
              {on ? <View style={{ height: 8 }} /> : null}
            </View>
          );
        })}
      </View>
      <Text style={styles.small}>Rewards are paid by themselves. You also earn coins in Ultimate Team, for matches, objectives and challenges.</Text>
    </>
  );
}

/** What the coins open, for good and in every save. */
function Opens({ navigation }) {
  const { openCountries } = useUnlocks();
  const { pro } = usePro();
  const open = openCountries().length;
  const rows = [
    ["earth", "Countries", pro ? "All open with Pro" : `${open} of ${WORLD_COUNTRIES.length} open. Tap one that is locked when you start a career or change club.`],
    ["flag", "Nations at summer tournaments", pro ? "All open with Pro" : "The five lowest rated are free. Open a stronger one when you choose your side."],
    ["save", "Save slots", pro ? "All open with Pro" : "Three are free, two more can be opened on the title screen."],
  ];
  return (
    <>
      <Text style={styles.head}>What coins open</Text>
      <View style={styles.card} testID="coins-opens">
        {rows.map(([icon, title, text], i) => (
          <View key={title} style={[styles.row, i > 0 && styles.line]}>
            <Ionicons name={icon} size={20} color={theme.colors.accent} />
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle}>{title}</Text>
              <Text style={styles.rowText}>{text}</Text>
            </View>
          </View>
        ))}
      </View>
      <ProRow navigation={navigation} from="coins" testID="coins-pro" />
    </>
  );
}

export default function CoinsScreen({ navigation }) {
  const { coins } = useUT();
  const { insets, compact, split, headerTop } = useScreenSize();
  const headerEdge = useHeaderEdge();
  const pad = { paddingBottom: insets.bottom + 32 };
  const spendEl = (
    <>
      <Text style={[styles.head, { marginTop: 0 }]}>Exchange for transfer budget</Text>
      <Exchange />
      <Text style={styles.head}>Ultimate Team</Text>
      <TouchableOpacity testID="coins-ut" style={[styles.card, styles.row, { paddingHorizontal: 12 }]} onPress={() => navigation.navigate("UltimateTeam")} activeOpacity={0.8}>
        <Ionicons name="albums" size={20} color={theme.colors.accent} />
        <View style={styles.rowMain}>
          <Text style={styles.rowTitle}>Open packs</Text>
          <Text style={styles.rowText}>Spend the same coins on packs and players</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
      </TouchableOpacity>
      <Opens navigation={navigation} />
    </>
  );
  const storeEl = (
    <>
      <Text style={styles.head}>Store</Text>
      <Store />
    </>
  );
  return (
    <View style={styles.container} testID="coins-screen">
      <View style={[styles.header, { paddingTop: headerTop }, headerEdge]}>
        <HeaderBackButton navigation={navigation} testID="coins-back" />
        <Text style={[styles.title, compact && { fontSize: 18 }]} numberOfLines={1}>Coins</Text>
        <View style={styles.balance} testID="coins-balance">
          <Coin size={16} />
          <Text style={styles.balanceText}>{fmt(coins)}</Text>
        </View>
      </View>
      {split ? (
        <SplitPanes
          testID="coins-split"
          left={<ScrollView contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false}>{spendEl}{storeEl}</ScrollView>}
          right={<ScrollView contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false}><Rewards /></ScrollView>}
        />
      ) : (
        <ScrollView contentContainerStyle={[styles.scroll, pad]} showsVerticalScrollIndicator={false}>
          {spendEl}
          <Rewards />
          {storeEl}
        </ScrollView>
      )}
    </View>
  );
}

const styles = trackStyles({
  container: { flex: 1, backgroundColor: theme.colors.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: theme.colors.secondary, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.cardBorder },
  title: { flex: 1, fontSize: 22, fontWeight: "800", color: theme.colors.textPrimary },
  balance: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: theme.colors.surfaceSecondary, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  balanceText: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary },
  scroll: { padding: 14 },
  head: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 20, marginBottom: 8 },
  card: { backgroundColor: theme.colors.surface, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder, paddingHorizontal: 12, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11 },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14, fontWeight: "700", color: theme.colors.textPrimary },
  rowText: { fontSize: 12, lineHeight: 16, color: theme.colors.textSecondary, marginTop: 1 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.cardBorder },
  amount: { flexDirection: "row", alignItems: "center", gap: 5 },
  amountText: { fontWeight: "800" },
  steps: { flexDirection: "row", gap: 6, paddingTop: 12 },
  step: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary },
  stepOn: { backgroundColor: theme.colors.accent },
  stepText: { fontSize: 13, fontWeight: "800", color: theme.colors.textSecondary },
  stepTextOn: { color: "#FFFFFF" },
  deal: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14, paddingVertical: 16 },
  dealMoney: { fontSize: 20, fontWeight: "900", color: theme.colors.success },
  primary: { alignItems: "center", backgroundColor: theme.colors.accent, borderRadius: 12, paddingVertical: 13 },
  primaryText: { fontSize: 14.5, fontWeight: "800", color: "#FFFFFF" },
  small: { fontSize: 12, lineHeight: 17, color: theme.colors.textSecondary, marginTop: 10, marginBottom: 12 },
  note: { fontSize: 13.5, lineHeight: 19, color: theme.colors.textSecondary },
  price: { minWidth: 76, alignItems: "center", backgroundColor: theme.colors.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  priceText: { fontSize: 13.5, fontWeight: "800", color: "#FFFFFF" },
  adsIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: theme.alpha(theme.colors.accent, 0.15) },
  restore: { alignItems: "center", paddingVertical: 12 },
  restoreText: { fontSize: 13, fontWeight: "700", color: theme.colors.accent },
  rewardRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6, paddingLeft: 30 },
  rewardText: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary },
});
