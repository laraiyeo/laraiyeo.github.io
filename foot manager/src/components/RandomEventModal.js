import React from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme, themed } from "../styles/theme";
import ModalSides from "./ModalSides";
import { eventChoiceBlocks } from "../utils/randomEvents";


const TONE_COLORS = themed({
  positive: theme.colors.success,
  neutral: theme.colors.sky,
  negative: theme.colors.rose,
});

/**
 * Global modal that surfaces a pending random event. Mounted once at the app
 * root so it appears regardless of which screen the manager is on.
 */
export default function RandomEventModal() {
  const { state, dispatch } = useGame();
  const event = state.pendingEvent;
  const outcome = state.eventOutcome;
  if (!event && outcome) return <OutcomeCard outcome={outcome} onClose={() => dispatch({ type: gameActions.CLEAR_EVENT_OUTCOME })} />;
  if (!event) return null;

  // Choices that cost money the club doesn't have are shut, with the reason
  const blocks = eventChoiceBlocks(state, event);
  const handleChoice = (index) => {
    if (blocks[index]) return;
    dispatch({
      type: gameActions.RESOLVE_EVENT,
      payload: { event, choiceIndex: index },
    });
  };

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade"><ModalSides>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
          <LinearGradient
            colors={theme.gradients.hero}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.headerGradient}
          >
            <View style={styles.iconCircle}>
              <Ionicons name="sparkles" size={22} color={theme.colors.gold} />
            </View>
            <Text style={styles.kicker}>CLUB EVENT</Text>
            <Text style={styles.title}>{event.title}</Text>
          </LinearGradient>

          <Text style={styles.body}>{event.body}</Text>

          <View style={styles.choices}>
            {event.choices.map((choice, i) => {
              const blocked = blocks[i];
              const color = blocked ? theme.colors.textTertiary : TONE_COLORS[choice.tone] || theme.colors.sky;
              return (
                <TouchableOpacity
                  key={i}
                  testID={`event-choice-${i}`}
                  disabled={!!blocked}
                  style={[styles.choice, { borderColor: theme.alpha(color, 0.5) }, blocked && { opacity: 0.55 }]}
                  onPress={() => handleChoice(i)}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.choiceDot,
                      { backgroundColor: theme.alpha(color, 0.18) },
                    ]}
                  >
                    <Ionicons
                      name={
                        choice.tone === "positive"
                          ? "trending-up"
                          : choice.tone === "negative"
                            ? "trending-down"
                            : "remove"
                      }
                      size={14}
                      color={color}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.choiceText}>{choice.label}</Text>
                    {!!choice.hint && <Text style={styles.choiceHint}>{choice.hint}</Text>}
                    {blocked ? (
                      <Text style={[styles.choiceHint, { color: theme.colors.error }]} testID={`event-choice-${i}-blocked`}>
                        {blocked}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name={blocked ? "lock-closed" : "chevron-forward"}
                    size={16}
                    color={theme.colors.textTertiary}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
          </ScrollView>
        </View>
      </View>
    </ModalSides></Modal>
  );
}

/** What the choice actually did: shown once, after the decision. */
function OutcomeCard({ outcome, onClose }) {
  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS} visible transparent animationType="fade" onRequestClose={onClose}><ModalSides>
      <View style={styles.backdrop}>
        <View style={styles.card} testID="event-outcome">
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
          <View style={styles.outcomeHead}>
            <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>{outcome.title?.toUpperCase()}</Text>
              <Text style={styles.outcomeChoice}>{outcome.choice}</Text>
            </View>
          </View>
          <View style={styles.outcomeLines}>
            {(outcome.lines || []).map((l, i) => (
              <View key={i} style={styles.outcomeLine}>
                <View style={styles.outcomeDot} />
                <Text style={styles.outcomeText}>{l}</Text>
              </View>
            ))}
          </View>
          <TouchableOpacity style={styles.okBtn} onPress={onClose} activeOpacity={0.85} testID="event-outcome-ok">
            <Text style={styles.okText}>OK</Text>
          </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </ModalSides></Modal>
  );
}

const styles = trackStyles({
  choiceHint: { fontSize: 11, color: theme.colors.textTertiary, marginTop: 2 },
  outcomeHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: 16, paddingBottom: 8 },
  outcomeChoice: { fontSize: 16, fontWeight: "800", color: theme.colors.textPrimary, marginTop: 2 },
  outcomeLines: { paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
  outcomeLine: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  outcomeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.accent, marginTop: 6 },
  outcomeText: { flex: 1, fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary },
  okBtn: { margin: 16, marginTop: 8, paddingVertical: 12, borderRadius: theme.borderRadius.sm, backgroundColor: theme.colors.accentSoft, borderWidth: 1, borderColor: theme.colors.accent, alignItems: "center" },
  okText: { fontSize: 14, fontWeight: "800", color: theme.colors.accent },

  backdrop: {
    flex: 1,
    backgroundColor: "rgba(7,7,7,0.82)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    // The backdrop pads 20: as wide as fits up to 420, and never taller than the screen (scrolls)
    width: "100%",
    maxWidth: 420,
    maxHeight: "100%",
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderStrong,
  },
  headerGradient: {
    padding: 20,
    alignItems: "center",
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.goldSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  kicker: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
    color: theme.colors.textTertiary,
  },
  title: {
    fontSize: 20,
    fontWeight: "900",
    color: theme.colors.textPrimary,
    marginTop: 4,
    textAlign: "center",
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  choices: { padding: 16, gap: 8 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
  },
  choiceDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
});
