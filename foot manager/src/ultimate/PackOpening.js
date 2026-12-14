import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Modal, Animated, Easing, ScrollView, Platform } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import UTCard from "./UTCard";
import Walkout from "./Walkout";
import { cardRating, quickSellValue } from "./utCore";

const useNative = Platform.OS !== "web";

/**
 * Pack opening: shake → (walkout for 83+ or in-forms: nation, position, club,
 * then the card) → grid of every item with send/quick-sell actions.
 */
export default function PackOpening({ visible, pack, cards, ownedPids, onFinish }) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState("pack");
  const [sellSet, setSellSet] = useState(new Set());
  const shake = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const best = cards?.[0];
  const walkout = best && (cardRating(best) >= 83 || best.special);

  useEffect(() => {
    if (!visible) return;
    setPhase("pack");
    setSellSet(new Set());
    shake.setValue(0);
    glow.setValue(0);
    Animated.loop(
      Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 90, useNativeDriver: useNative }),
        Animated.timing(shake, { toValue: -1, duration: 90, useNativeDriver: useNative }),
        Animated.timing(shake, { toValue: 0, duration: 90, useNativeDriver: useNative }),
        Animated.delay(700),
      ]),
    ).start();
  }, [visible, shake, glow]);

  const open = () => {
    shake.stopAnimation();
    Animated.timing(glow, { toValue: 1, duration: 500, easing: Easing.out(Easing.quad), useNativeDriver: useNative }).start(() => {
      if (walkout) {
        setPhase("walkout");
      } else {
        showGrid();
      }
    });
  };

  const showGrid = () => {
    setPhase("grid");
    reveal.setValue(0);
    Animated.timing(reveal, { toValue: 1, duration: 450, useNativeDriver: useNative }).start();
  };

  // A new pack must never be priced with the previous pack's selection
  useEffect(() => {
    setSellSet(new Set());
  }, [cards]);

  if (!visible || !cards) return null;
  const dupes = cards.filter((c) => ownedPids?.has(c.pid));
  const toggleSell = (uid) =>
    setSellSet((prev) => {
      const n = new Set(prev);
      if (n.has(uid)) n.delete(uid);
      else n.add(uid);
      return n;
    });
  const selling = cards.filter((c) => c && sellSet.has(c.uid));
  const sellValue = selling.reduce((s, c) => s + quickSellValue(c), 0);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => onFinish(cards, new Set())}>
      <LinearGradient colors={["#050A14", "#0B1630", "#050A14"]} style={[styles.wrap, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        {phase === "pack" && (
          <TouchableOpacity testID="pack-open" activeOpacity={0.9} onPress={open} style={{ alignItems: "center" }}>
            <Animated.View
              style={{
                transform: [
                  { rotate: shake.interpolate({ inputRange: [-1, 1], outputRange: ["-4deg", "4deg"] }) },
                  { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) },
                ],
                opacity: glow.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
              }}
            >
              <LinearGradient colors={pack?.color || ["#FFE27A", "#8C6510"]} style={styles.pack}>
                <Ionicons name="albums" size={48} color="rgba(255,255,255,0.9)" />
                <Text style={styles.packName}>{pack?.name}</Text>
                <Text style={styles.packItems}>{cards.length} items</Text>
              </LinearGradient>
            </Animated.View>
            <Text style={styles.tapText}>Tap to open</Text>
          </TouchableOpacity>
        )}

        {phase === "walkout" && best && <Walkout card={best} onDone={showGrid} />}

        {phase === "grid" && (
          <Animated.View style={[{ flex: 1, width: "100%" }, { opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }] }]}>
            <Text style={styles.gridTitle}>{pack?.name}</Text>
            <Text style={styles.gridSub}>Tap cards to mark them for quick sell{dupes.length ? ` · ${dupes.length} duplicate${dupes.length > 1 ? "s" : ""}` : ""}</Text>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.grid} testID="pack-grid">
              {cards.map((c) => (
                <TouchableOpacity key={c.uid} testID="pack-card" onPress={() => toggleSell(c.uid)} style={{ alignItems: "center" }}>
                  <UTCard card={c} size="md" dim={sellSet.has(c.uid)} />
                  {sellSet.has(c.uid) ? (
                    <Text style={styles.sellTag}>SELL {quickSellValue(c)}</Text>
                  ) : ownedPids?.has(c.pid) ? (
                    <Text style={styles.dupTag}>DUPLICATE</Text>
                  ) : (
                    <Text style={styles.newTag}>NEW</Text>
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={styles.actions}>
              <TouchableOpacity
                testID="pack-mark-dupes"
                style={styles.secondary}
                onPress={() => setSellSet(new Set(cards.filter((c) => ownedPids?.has(c.pid) || cardRating(c) < 65).map((c) => c.uid)))}
              >
                <Text style={styles.secondaryText}>Mark dupes & bronze</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="pack-done" style={styles.primary} onPress={() => onFinish(cards, new Set(selling.map((c) => c.uid)))}>
                <Text style={styles.primaryText}>{selling.length ? `Keep ${cards.length - selling.length} · Sell ${sellValue}` : "Send all to club"}</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 50, paddingBottom: 30, paddingHorizontal: 12 },
  pack: { width: 180, height: 250, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 10, borderWidth: 2, borderColor: "rgba(255,255,255,0.5)" },
  packName: { fontSize: 18, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  packItems: { fontSize: 12, fontWeight: "800", color: "rgba(255,255,255,0.8)" },
  tapText: { marginTop: 18, fontSize: 13, fontWeight: "800", color: "rgba(255,255,255,0.7)" },
  gridTitle: { fontSize: 18, fontWeight: "900", color: "#FFFFFF", textAlign: "center" },
  gridSub: { fontSize: 11, color: "rgba(255,255,255,0.6)", textAlign: "center", marginTop: 2, marginBottom: 10 },
  // Cards sit centred on the screen rather than hugging the top of the list
  grid: { flexGrow: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", alignContent: "center", gap: 10, paddingVertical: 12 },
  sellTag: { marginTop: 3, fontSize: 9, fontWeight: "900", color: "#FF5C7A" },
  dupTag: { marginTop: 3, fontSize: 9, fontWeight: "900", color: "#F5B942" },
  newTag: { marginTop: 3, fontSize: 9, fontWeight: "900", color: "#00E08A" },
  // Keep the buttons clear of the home indicator / browser chrome
  actions: { flexDirection: "row", gap: 8, paddingTop: 14, paddingBottom: 18, marginBottom: 6 },
  secondary: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  secondaryText: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  primary: { flex: 1.3, paddingVertical: 13, borderRadius: 12, alignItems: "center", backgroundColor: "#00E08A" },
  primaryText: { fontSize: 12.5, fontWeight: "900", color: "#04120C" },
});
