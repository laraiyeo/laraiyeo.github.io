import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { useUT } from "./UTContext";
import LadderView from "./LadderView";
import CareerPlayerView from "./CareerPlayerView";
import CupView from "./CupView";
import DraftView from "./DraftView";
import PenaltiesView from "./PenaltiesView";
import EvolutionsView from "./EvolutionsView";
import TrackView from "./TrackView";
import { CUP_ROUNDS, cupEntry, cupNext, draftEntry, draftNext, evoDone, pensStatus, trackStatus } from "./utModes";
import { draftMoney, fmtPrice } from "./utDraft";
import { ladderStatus } from "./utLadder";
import { todayKey } from "./utCore";

// The mode last looked at stays open when a match brings you back; the Home tab
// can ask for one
let lastMode = "ladder";
let asked = null;
export const askForMode = (id) => (asked = id);

/** What there is to do in the modes today: tiles for the tab and for Home. */
export function modesNow(ut) {
  const day = todayKey(), st = ladderStatus(ut.ladder, day), tie = cupNext(ut.cup?.run), drafting = ut.draft?.run && !ut.draft.run.over ? ut.draft.run : null;
  const pens = pensStatus(ut, day), track = trackStatus(ut);
  const evos = (ut.evo?.active || []).filter((a) => ut.cards[a.uid]), evoReady = evos.filter(evoDone).length;
  return [
    { id: "cup", label: "Ultimate Cup", icon: "trophy", meta: tie ? CUP_ROUNDS[tie.round].name : cupEntry(ut, day).free ? "Free entry" : "Knockout" },
    { id: "draft", label: "Draft", icon: "shuffle", meta: drafting ? (drafting.step < 11 ? (drafting.budget ? `${fmtPrice(draftMoney(drafting).left)} left` : `Pick ${drafting.step + 1} of 11`) : draftNext(drafting)?.name || "") : draftEntry(ut, day).free ? "Free today" : "Pick a team" },
    { id: "pens", label: "Shootout", icon: "football", meta: `${pens.left} left today` },
    { id: "ladder", label: "3v3 Ladder", icon: "podium", meta: st.run.active ? `Streak ${st.run.streak}` : `${st.left}/5 left today` },
    { id: "player", label: "My Player", icon: "person", meta: ut.myPlayer ? `${ut.cards[ut.myPlayer.uid]?.ovr || ut.myPlayer.ovr} OVR · ${ut.myPlayer.stars || 0}★` : "Create", dot: !!ut.myPlayer?.notice },
    { id: "evos", label: "Evolutions", icon: "sparkles", meta: evoReady ? "Upgrade ready" : evos.length ? `${evos.length} in progress` : "Upgrade a card", dot: evoReady > 0 },
    { id: "track", label: "Season track", icon: "gift", meta: track.ready.length ? `${track.ready.length} to claim` : `Level ${track.level}`, dot: track.ready.length > 0 },
  ];
}

/**
 * true from the second frame on. Opening the tab first paints the light
 * header (the tab bar highlight responds at once); the heavy body — the
 * ladder's card strip, trio and opponent cards, each with an SVG face — is
 * mounted right after that paint instead of blocking the tap.
 * rAF runs just before the next paint; the timeout inside it runs after it
 * (web), and on native the light commit is already on its way to the UI thread.
 */
export function useAfterFirstPaint() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let timer = null;
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => (timer = setTimeout(() => setReady(true), 0))) : null;
    if (raf == null) timer = setTimeout(() => setReady(true), 16);
    return () => {
      if (raf != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, []);
  return ready;
}

const VIEWS = { ladder: LadderView, player: CareerPlayerView, cup: CupView, draft: DraftView, pens: PenaltiesView, evos: EvolutionsView, track: TrackView };

/** Ultimate Team "Modes" tab: everything there is to do besides Division Rivals. */
export default function ModesTab({ navigation }) {
  const { ut } = useUT();
  const [mode, setMode] = useState(() => {
    const first = asked || (ut?.myPlayer?.notice ? "player" : lastMode);
    asked = null;
    return first;
  });
  const pick = (id) => {
    lastMode = id;
    setMode(id);
  };
  const ready = useAfterFirstPaint();
  const modes = modesNow(ut);
  const View_ = VIEWS[mode] || LadderView;
  return (
    <View>
      <View style={styles.seg}>
        {modes.map((m) => (
          <TouchableOpacity key={m.id} testID={`ut-mode-${m.id}`} style={[styles.segBtn, mode === m.id && styles.segOn]} onPress={() => pick(m.id)}>
            <Ionicons name={m.icon} size={16} color={mode === m.id ? theme.colors.accent : theme.colors.textTertiary} />
            <Text style={[styles.segText, mode === m.id && { color: theme.colors.accent }]} numberOfLines={1}>{m.label}</Text>
            <Text style={styles.segMeta} numberOfLines={1}>{m.meta}</Text>
            {m.dot ? <View style={styles.dot} /> : null}
          </TouchableOpacity>
        ))}
      </View>
      {!ready ? (
        <View style={styles.placeholder} testID="ut-modes-loading">
          <View style={[styles.ghost, { height: 128 }]} />
          <View style={[styles.ghost, { height: 220 }]} />
        </View>
      ) : (
        <View_ navigation={navigation} />
      )}
    </View>
  );
}

const styles = trackStyles({
  seg: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 },
  segBtn: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 78,
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.cardBackground,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  segOn: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSoft },
  segText: { fontSize: 11.5, fontWeight: "900", color: theme.colors.textPrimary },
  segMeta: { fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary, marginTop: 1 },
  placeholder: { gap: 12 },
  ghost: { borderRadius: 14, backgroundColor: theme.colors.cardBackground, borderWidth: 1, borderColor: theme.colors.cardBorder, opacity: 0.6 },
  dot: { position: "absolute", top: 7, right: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.gold },
});
