/**
 * NationSlider — the strip under the tournament map: one card per qualified
 * nation (flag, name, strength) or club (crest, name, country). Tapping a
 * card selects it; selecting on the map scrolls the strip to it. A nation
 * that isn't open yet carries its price (`price`, utils/unlocks.js).
 */
import React, { memo, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, FlatList } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { theme } from "../../styles/theme";
import { TeamBadge } from "../UI";
import { PriceTag } from "../UnlockSheet";
import { flagEmoji } from "../../utils/flags";

const CARD_W = 104;
const GAP = 8;

const Card = memo(function Card({ item, selected, onPress, clubs }) {
  return (
    <TouchableOpacity
      testID={`nation-card-${item.id}`}
      activeOpacity={0.8}
      onPress={() => onPress(item.id)}
      style={[styles.card, selected && styles.cardOn, item.mine && !selected && styles.cardMine]}
    >
      {clubs ? (
        <TeamBadge teamName={item.label} teamColor={item.color} logoUrl={item.logo} size={34} />
      ) : (
        <Text style={styles.flag}>{flagEmoji(item.nation) || "🏳️"}</Text>
      )}
      <Text style={[styles.name, selected && { color: theme.colors.gold }]} numberOfLines={2}>
        {item.label}
      </Text>
      <View style={styles.metaRow}>
        {clubs ? <Text style={styles.meta}>{flagEmoji(item.nation)} </Text> : null}
        <Text style={[styles.rating, { color: theme.getOverallColor ? theme.getOverallColor(Math.round(item.rating)) : theme.colors.textPrimary }]}>{Math.round(item.rating)}</Text>
      </View>
      {item.host ? <Text style={styles.tag}>HOST</Text> : item.mine ? <Text style={[styles.tag, { color: theme.colors.accent }]}>YOUR CLUB</Text> : null}
      {item.price ? <PriceTag coins={item.price} style={styles.price} testID={`nation-price-${item.nation}`} /> : null}
    </TouchableOpacity>
  );
});

export default function NationSlider({ items = [], selectedId, onSelect, clubs = false, testID = "nation-slider" }) {
  const list = useRef(null);
  const [width, setWidth] = useState(0);
  const index = items.findIndex((it) => it.id === selectedId);
  useEffect(() => {
    if (index < 0 || !width || !list.current?.scrollToOffset) return;
    // The selected card in the middle (never past either end of the strip)
    const total = 24 + items.length * (CARD_W + GAP) - GAP;
    const offset = Math.max(0, Math.min(total - width, 12 + (CARD_W + GAP) * index - (width - CARD_W) / 2));
    try {
      list.current.scrollToOffset({ offset, animated: true });
    } catch (e) {
      // (layout not ready yet)
    }
  }, [index, width, items.length]);
  return (
    <FlatList showsVerticalScrollIndicator={false}
      ref={list}
      testID={testID}
      data={items}
      horizontal
      keyExtractor={(it) => it.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      getItemLayout={(_, i) => ({ length: CARD_W + GAP, offset: 12 + (CARD_W + GAP) * i, index: i })}
      initialNumToRender={8}
      renderItem={({ item }) => <Card item={item} selected={item.id === selectedId} onPress={onSelect} clubs={clubs} />}
      extraData={selectedId}
    />
  );
}

const styles = trackStyles({
  row: { paddingHorizontal: 12, paddingVertical: 8, gap: GAP },
  card: {
    width: CARD_W,
    minHeight: 112,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  cardOn: { borderColor: theme.colors.gold, borderWidth: 2, backgroundColor: theme.colors.goldSoft },
  cardMine: { borderColor: theme.alpha ? theme.alpha(theme.colors.accent, 0.6) : theme.colors.accent },
  flag: { fontSize: 30, lineHeight: 36 },
  name: { fontSize: 12, fontWeight: "800", color: theme.colors.textPrimary, textAlign: "center" },
  metaRow: { flexDirection: "row", alignItems: "center" },
  meta: { fontSize: 11, color: theme.colors.textSecondary },
  rating: { fontSize: 12, fontWeight: "900" },
  price: { paddingHorizontal: 6, paddingVertical: 3 },
  tag: { fontSize: 9, fontWeight: "900", letterSpacing: 0.6, color: theme.colors.gold },
});
