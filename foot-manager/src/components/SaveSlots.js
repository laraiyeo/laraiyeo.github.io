/**
 * SaveSlots.js — the home menu's careers: continue one, start a new one in an
 * empty slot, or delete one (saveSystem.js slots, GameContext.js). Three slots
 * are free, two more are opened with coins (utils/unlocks.js); a slot with a
 * career in it is always there.
 */
import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles, theme } from "../styles/theme";
import { PlayerFace, TeamBadge } from "./UI";
import UnlockSheet, { PriceTag } from "./UnlockSheet";
import { useGame } from "../context/GameContext";
import { useUnlocks } from "../utils/unlocks";
import { dateLabel, matchDateOf } from "../utils/schedule";

const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || "th"}`;

/** "2 min ago", "3 h ago", "yesterday", "12 May 2026". */
export function savedAgo(iso, now = Date.now()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 14) return `${d} days ago`;
  const dt = new Date(t);
  return `${dt.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][dt.getMonth()]} ${dt.getFullYear()}`;
}

/** The two lines under a save's club name. */
export function saveLines(save) {
  const bits = [];
  if (save.season) bits.push(`Season ${save.season}`);
  if (save.week) bits.push(`Week ${save.week}`);
  if (save.season && save.week) bits.push(dateLabel(matchDateOf({ week: save.week, day: 0 }, save.season), true));
  const second = save.player
    ? `${save.retired ? "Retired · " : ""}${[save.teamName, save.overall && !save.retired ? `${save.overall} overall` : null].filter(Boolean).join(" · ")}`
    : save.sacked
    ? "Out of work: choosing the next club"
    : [save.league, save.position && save.played ? ordinal(save.position) : null].filter(Boolean).join(" · ");
  return { first: bits.join(" · "), second };
}

export default function SaveSlots({ navigation }) {
  const { openCareer, deleteCareer, pickNewCareerSlot, listSaves } = useGame();
  const [saves, setSaves] = useState(null);
  const [busy, setBusy] = useState(null); // the slot being opened or deleted
  const { ready, slotOpen, slotPrice } = useUnlocks();
  const [ask, setAsk] = useState(null);

  const refresh = useCallback(async () => setSaves(await listSaves()), [listSaves]);
  useEffect(() => {
    refresh();
    // Back from the new-career screens, or from Ultimate Team: read them again
    return navigation.addListener?.("focus", refresh);
  }, [refresh, navigation]);

  const open = async (save) => {
    if (busy) return;
    setBusy(save.slot);
    try {
      const ok = await openCareer(save.slot);
      if (!ok) {
        setBusy(null);
        Alert.alert("Couldn't open this save", "The career in this slot can't be read. You can delete it and start a new one there.");
      }
      // (opened: the title screen gives way to the career's home)
    } catch (e) {
      setBusy(null);
      Alert.alert("Couldn't open this save", "Something went wrong while loading. Please try again.");
    }
  };
  const start = (slot, player) => {
    if (busy) return;
    pickNewCareerSlot(slot);
    navigation.navigate(player ? "CreatePlayer" : "LeagueSelect");
  };
  const remove = (save) => {
    if (busy) return;
    Alert.alert("Delete this career?", `${save.player || save.teamName}${save.season ? `, season ${save.season}` : ""} in slot ${save.slot} will be gone for good. Your other saves and Ultimate Team stay.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusy(save.slot);
          const ok = await deleteCareer(save.slot);
          setBusy(null);
          await refresh();
          if (!ok) Alert.alert("Couldn't delete the save", "Please try again.");
        },
      },
    ]);
  };

  if (!saves) {
    return (
      <View style={[styles.slot, styles.slotEmpty]} testID="save-slots-loading">
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }
  const newest = saves.filter((s) => !s.empty && !s.broken).sort((a, b) => Date.parse(b.savedAt || 0) - Date.parse(a.savedAt || 0))[0];
  // (an extra slot stays away until it is known whether it's open)
  const extra = (s) => s.empty && slotPrice(s.slot) > 0 && !(ready && slotOpen(s.slot));
  const next = ready ? saves.find(extra) : null;
  return (
    <View style={styles.wrap} testID="save-slots">
      {saves.filter((s) => !extra(s)).map((save) => {
        if (save.empty) {
          return (
            <View key={save.slot} style={styles.pair}>
              <TouchableOpacity testID={`save-new-${save.slot}`} style={[styles.slot, styles.slotEmpty, styles.half]} activeOpacity={0.8} onPress={() => start(save.slot)} accessibilityLabel={`Start a new manager career in slot ${save.slot}`}>
                <Ionicons name="clipboard" size={21} color={theme.colors.accent} />
                <View style={styles.text}>
                  <Text style={styles.name} numberOfLines={1}>Manager</Text>
                  <Text style={styles.line} numberOfLines={1}>New career · slot {save.slot}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity testID={`save-new-player-${save.slot}`} style={[styles.slot, styles.slotEmpty, styles.half]} activeOpacity={0.8} onPress={() => start(save.slot, true)} accessibilityLabel={`Start a new player career in slot ${save.slot}`}>
                <Ionicons name="person-add" size={21} color={theme.colors.gold} />
                <View style={styles.text}>
                  <Text style={styles.name} numberOfLines={1}>Player</Text>
                  <Text style={styles.line} numberOfLines={1}>New career · slot {save.slot}</Text>
                </View>
              </TouchableOpacity>
            </View>
          );
        }
        const lines = saveLines(save);
        const latest = newest?.slot === save.slot;
        return (
          <View key={save.slot} style={[styles.slot, latest && styles.slotLatest]} testID={`save-slot-${save.slot}`}>
            <TouchableOpacity
              testID={`save-open-${save.slot}`}
              style={styles.main}
              activeOpacity={0.8}
              onPress={() => open(save)}
              disabled={!!busy || save.broken}
              accessibilityLabel={`Continue with ${save.player || save.teamName}`}
            >
              {save.player ? <PlayerFace name={save.player} playerId={save.playerId} size={40} /> : <TeamBadge teamName={save.teamName} teamColor={save.teamColor} logoUrl={save.logoUrl} size={40} />}
              <View style={styles.text}>
                <Text style={styles.name} numberOfLines={1}>{save.player || save.teamName}</Text>
                {lines.first ? <Text style={styles.line} numberOfLines={2}>{lines.first}</Text> : null}
                {lines.second ? <Text style={styles.line} numberOfLines={1}>{lines.second}</Text> : null}
                <Text style={styles.saved} numberOfLines={1}>
                  Slot {save.slot}
                  {save.savedAt ? ` · saved ${savedAgo(save.savedAt)}` : ""}
                </Text>
              </View>
              {busy === save.slot ? (
                <ActivityIndicator color={theme.colors.accent} />
              ) : save.broken ? null : (
                <View style={[styles.go, !latest && styles.goQuiet]}>
                  <Text style={[styles.goText, !latest && styles.goTextQuiet]}>{latest ? "Continue" : "Load"}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity testID={`save-delete-${save.slot}`} style={styles.bin} onPress={() => remove(save)} disabled={!!busy} accessibilityLabel={`Delete the career in slot ${save.slot}`}>
              <Ionicons name="trash-outline" size={18} color={theme.colors.textTertiary} />
            </TouchableOpacity>
          </View>
        );
      })}
      {next ? (
        <TouchableOpacity testID={`save-extra-${next.slot}`} style={[styles.slot, styles.slotEmpty, styles.extra]} activeOpacity={0.8} onPress={() => setAsk({ kind: "slot", slot: next.slot })} accessibilityLabel={`One more save slot, ${slotPrice(next.slot)} coins`}>
          <Ionicons name="add-circle-outline" size={19} color={theme.colors.textSecondary} />
          <Text style={[styles.line, styles.text, { marginTop: 0 }]} numberOfLines={1}>One more save slot</Text>
          <PriceTag coins={slotPrice(next.slot)} />
        </TouchableOpacity>
      ) : null}
      <UnlockSheet what={ask} onClose={() => setAsk(null)} navigation={navigation} />
    </View>
  );
}

const styles = trackStyles({
  wrap: { alignSelf: "stretch", gap: 8 },
  slot: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    minHeight: 64,
  },
  pair: { flexDirection: "row", gap: 8, alignSelf: "stretch" },
  half: { flex: 1, alignSelf: "auto", minWidth: 0, gap: 10, paddingHorizontal: 11 },
  slotLatest: { borderWidth: 1.5, borderColor: theme.colors.accent },
  slotEmpty: { gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderStyle: "dashed", borderWidth: 1, backgroundColor: "transparent" },
  extra: { minHeight: 46, paddingVertical: 8 },
  main: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 12, paddingVertical: 10 },
  text: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontWeight: "800", color: theme.colors.textPrimary },
  line: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 },
  saved: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  go: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.accent },
  goQuiet: { backgroundColor: theme.colors.surfaceSecondary },
  goText: { fontSize: 12.5, fontWeight: "800", color: "#FFFFFF" },
  goTextQuiet: { color: theme.colors.textPrimary },
  bin: { width: 44, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
});
