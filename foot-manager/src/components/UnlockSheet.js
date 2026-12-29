/**
 * UnlockSheet.js — "open this with coins?" (utils/unlocks.js), the same
 * everywhere a country, a nation or a save slot is shut.
 *
 *   const [ask, setAsk] = useState(null);
 *   <PriceTag coins={countryPrice("Spain")} />                       on the locked card
 *   <UnlockSheet what={ask} onClose={() => setAsk(null)} onDone={(what) => …} navigation={navigation} />
 *   setAsk({ kind: "country", name: "Spain", flag })
 *   setAsk({ kind: "nation", name: "France", flag, entrants })       entrants: the tournament's nations
 *   setAsk({ kind: "slot", slot: 4 })
 *
 * With too few coins it shows the way to more, and to Pro. onDone runs once
 * it is open, bought here or not.
 */
import React from "react";
import { View, Text, Modal, TouchableOpacity, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import ModalSides from "./ModalSides";
import Coin from "../ultimate/Coin";
import { useUT } from "../ultimate/UTContext";
import { useUnlocks } from "../utils/unlocks";
import { PRO } from "../config/monetization";
import { useStore } from "../services/purchases";
import { track } from "../services/analytics";

export const coinText = (n) => Math.round(n || 0).toLocaleString("en-US");

/** The lock and its price, on a card that is shut. */
export function PriceTag({ coins, style, testID }) {
  return (
    <View style={[styles.tag, style]} testID={testID}>
      <Ionicons name="lock-closed" size={11} color={theme.colors.textSecondary} />
      <Coin size={12} />
      <Text style={styles.tagText}>{coinText(coins)}</Text>
    </View>
  );
}

/** What the sheet says and does for each kind. */
function detail(what, U) {
  if (what.kind === "nation")
    return { title: `Lead ${what.name}`, text: `${what.name} can be your side at this tournament and at every one after it, in all your saves.`, price: U.nationPrice(what.name, what.entrants), open: U.nationOpen(what.name, what.entrants), buy: () => U.unlockNation(what.name, what.entrants), note: "The five lowest rated nations at each tournament are free." };
  if (what.kind === "slot")
    return { title: `Save slot ${what.slot}`, text: "Room for one more career beside the ones you have. It stays yours for good.", price: U.slotPrice(what.slot), open: U.slotOpen(what.slot), buy: () => U.unlockSlot(what.slot), note: "Three slots are free." };
  return { title: `Open ${what.name}`, text: `Clubs in ${what.name} open up in all your saves at once: for new careers and for moves. You pay once.`, price: U.countryPrice(what.name), open: U.countryOpen(what.name), buy: () => U.unlockCountry(what.name), note: "Five countries are free." };
}

export default function UnlockSheet(props) {
  return props.what ? <Sheet {...props} /> : null;
}

function Sheet({ what, onClose, onDone, navigation }) {
  const U = useUnlocks();
  const { coins } = useUT();
  const store = useStore();
  const d = detail(what, U);
  const short = Math.max(0, d.price - coins);
  const go = (screen, params) => {
    onClose();
    navigation?.navigate(screen, params);
  };
  const buy = () => {
    if (!d.open && !d.buy()) return;
    if (!d.open && what.kind !== "slot") track(`${what.kind}_unlocked`, { [what.kind]: what.name, coins: d.price });
    onClose();
    onDone?.(what);
  };
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={onClose}>
      <ModalSides>
        <View style={styles.backdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel="Close" />
          <ScrollView style={styles.scroll} contentContainerStyle={styles.card} bounces={false} showsVerticalScrollIndicator={false} testID="unlock-sheet">
            <View style={styles.badge}>
              {what.flag ? <Text style={styles.flag}>{what.flag}</Text> : <Ionicons name={what.kind === "slot" ? "albums" : "lock-open"} size={26} color={theme.colors.gold} />}
            </View>
            <Text style={styles.title}>{d.title}</Text>
            <Text style={styles.text}>{d.text}</Text>
            <View style={styles.sums}>
              <View style={styles.sum}>
                <Text style={styles.sumLabel}>Price</Text>
                <View style={styles.sumRow}><Coin size={15} /><Text style={styles.sumText}>{coinText(d.price)}</Text></View>
              </View>
              <View style={styles.sumLine} />
              <View style={styles.sum}>
                <Text style={styles.sumLabel}>You have</Text>
                <View style={styles.sumRow}><Coin size={15} /><Text style={[styles.sumText, short > 0 && { color: theme.colors.error }]} testID="unlock-balance">{coinText(coins)}</Text></View>
              </View>
            </View>
            {short > 0 && !d.open ? (
              <>
                <Text style={styles.short} testID="unlock-short">{coinText(short)} more coins needed</Text>
                <TouchableOpacity style={styles.primary} onPress={() => go("Coins")} testID="unlock-coins">
                  <Text style={styles.primaryText}>How to get coins</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={styles.primary} onPress={buy} testID="unlock-buy">
                <Text style={styles.primaryText}>{d.open ? "Go on" : `Unlock for ${coinText(d.price)} coins`}</Text>
              </TouchableOpacity>
            )}
            {d.open ? null : (
              <TouchableOpacity style={styles.pro} onPress={() => go("Pro", { from: what.kind })} testID="unlock-pro">
                <Ionicons name="diamond" size={15} color={theme.colors.gold} />
                <Text style={styles.proText}>Or everything with Pro, {store.products?.[PRO.product]?.priceString || PRO.price} a month</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.cancel} onPress={onClose} testID="unlock-cancel">
              <Text style={styles.cancelText}>Not now</Text>
            </TouchableOpacity>
            <Text style={styles.note}>{d.note}</Text>
          </ScrollView>
        </View>
      </ModalSides>
    </Modal>
  );
}

const styles = trackStyles({
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  tagText: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary },
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 18, backgroundColor: "rgba(0,0,0,0.6)" },
  scroll: { flexGrow: 0, width: "100%", maxWidth: 380, maxHeight: "100%", borderRadius: 20, backgroundColor: theme.colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.cardBorder },
  card: { alignItems: "center", padding: 20 },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.goldSoft },
  flag: { fontSize: 34, lineHeight: 42 },
  title: { marginTop: 10, fontSize: 20, fontWeight: "900", color: theme.colors.textPrimary, textAlign: "center" },
  text: { marginTop: 6, fontSize: 13.5, lineHeight: 19, color: theme.colors.textSecondary, textAlign: "center" },
  sums: { flexDirection: "row", alignSelf: "stretch", marginTop: 14, paddingVertical: 10, borderRadius: 14, backgroundColor: theme.colors.surfaceSecondary },
  sum: { flex: 1, alignItems: "center", gap: 3 },
  sumLine: { width: StyleSheet.hairlineWidth, backgroundColor: theme.colors.cardBorder },
  sumLabel: { fontSize: 11.5, fontWeight: "700", color: theme.colors.textSecondary },
  sumRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sumText: { fontSize: 17, fontWeight: "900", color: theme.colors.textPrimary },
  short: { marginTop: 12, fontSize: 13.5, fontWeight: "800", color: theme.colors.error },
  primary: { alignSelf: "stretch", alignItems: "center", marginTop: 14, paddingVertical: 14, borderRadius: 13, backgroundColor: theme.colors.accent },
  primaryText: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },
  pro: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 8, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, borderColor: theme.colors.gold, backgroundColor: theme.colors.goldSoft },
  proText: { flexShrink: 1, fontSize: 13.5, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center" },
  cancel: { paddingVertical: 12, paddingHorizontal: 20, marginTop: 2 },
  cancelText: { fontSize: 14, fontWeight: "700", color: theme.colors.textSecondary },
  note: { fontSize: 12, color: theme.colors.textTertiary, textAlign: "center" },
});
