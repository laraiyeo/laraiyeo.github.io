import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme } from "../styles/theme";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const TONE_COLORS = {
  positive: theme.colors.accent,
  neutral: theme.colors.sky,
  negative: theme.colors.rose,
};

/**
 * Global modal that surfaces a pending random event. Mounted once at the app
 * root so it appears regardless of which screen the manager is on.
 */
export default function RandomEventModal() {
  const { state, dispatch } = useGame();
  const event = state.pendingEvent;
  if (!event) return null;

  const handleChoice = (index) => {
    dispatch({
      type: gameActions.RESOLVE_EVENT,
      payload: { event, choiceIndex: index },
    });
  };

  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.card}>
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
              const color = TONE_COLORS[choice.tone] || theme.colors.sky;
              return (
                <TouchableOpacity
                  key={i}
                  style={[styles.choice, { borderColor: theme.alpha(color, 0.5) }]}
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
                  <Text style={styles.choiceText}>{choice.label}</Text>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={theme.colors.textTertiary}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 6, 12, 0.82)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: Math.min(SCREEN_WIDTH - 40, 420),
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
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
});
