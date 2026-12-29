/** ProRow.js — the way to the Pro page: a row on the title screen, in Settings and on Coins & Store. */
import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { usePro } from "../utils/proStatus";
import { useStore } from "../services/purchases";
import { PRO } from "../config/monetization";

export default function ProRow({ navigation, from = "menu", testID = "pro-row", style }) {
  const { pro } = usePro();
  const store = useStore();
  return (
    <TouchableOpacity testID={testID} style={[styles.row, style]} activeOpacity={0.8} onPress={() => navigation.navigate("Pro", { from })}>
      <View style={styles.gem}>
        <Ionicons name="diamond" size={17} color={theme.colors.gold} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.title}>{pro ? "Pro is on" : "Get Pro"}</Text>
        <Text style={styles.text}>{pro ? "Everything is open" : `Every country, coins, no ads · ${store.products?.[PRO.product]?.priceString || PRO.price} a month`}</Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} />
    </TouchableOpacity>
  );
}

const styles = trackStyles({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 14, borderWidth: 1, borderColor: theme.alpha(theme.colors.gold, 0.55), backgroundColor: theme.colors.goldSoft },
  gem: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: theme.alpha(theme.colors.gold, 0.2) },
  title: { fontSize: 14.5, fontWeight: "800", color: theme.colors.textPrimary },
  text: { marginTop: 1, fontSize: 12, lineHeight: 16, color: theme.colors.textSecondary },
});
