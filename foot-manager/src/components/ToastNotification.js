import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Animated, TouchableOpacity, PanResponder, Platform } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useScreenSize } from "../utils/useScreenSize";

const AUTO_DISMISS_MS = 4500;
const HIDDEN_Y = -160;

export const MAIL_TYPE_ICONS = {
  suspension: { icon: "card", color: "#FF453A" },
  totw: { icon: "star", color: "#FFD60A" },
  transfer: { icon: "swap-horizontal", color: "#64A8FF" },
  loan: { icon: "airplane", color: "#BF5AF2" },
  academy: { icon: "school", color: "#FF9F0A" },
  general: { icon: "mail", color: "#8E8E93" },
  finance: { icon: "wallet", color: "#30D158" },
  injury: { icon: "medkit", color: "#FF9F0A" },
  welcome: { icon: "hand-right", color: "#30D158" },
  match: { icon: "football", color: "#30D158" },
  training: { icon: "barbell", color: "#FF9F0A" },
  objective: { icon: "flag", color: "#FFD60A" },
  award: { icon: "trophy", color: "#FFD60A" },
  board: { icon: "briefcase", color: "#64A8FF" },
  cup: { icon: "trophy-outline", color: "#FFB020" },
  dynamics: { icon: "people", color: "#00E08A" },
  staff: { icon: "people-circle", color: "#64A8FF" },
  sponsor: { icon: "pricetag", color: "#30D158" },
  fans: { icon: "megaphone", color: "#FF9F0A" },
};

/**
 * iPhone-style banner that drops in from the top of the screen.
 * Swipe up (or sideways) to dismiss, tap to open the inbox.
 */
const ToastNotification = ({ mail, onDismiss, onPress }) => {
  const { insets, side } = useScreenSize();
  const translateY = useRef(new Animated.Value(HIDDEN_Y)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef(null);
  const dismissing = useRef(false);
  const useNative = Platform.OS !== "web";

  const typeInfo = MAIL_TYPE_ICONS[mail?.type] || MAIL_TYPE_ICONS.general;

  const handleDismiss = () => {
    if (dismissing.current) return;
    dismissing.current = true;
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    Animated.parallel([
      Animated.timing(translateY, { toValue: HIDDEN_Y, duration: 240, useNativeDriver: useNative }),
      Animated.timing(opacity, { toValue: 0, duration: 240, useNativeDriver: useNative }),
    ]).start(() => {
      translateX.setValue(0);
      onDismiss?.();
    });
  };

  useEffect(() => {
    if (!mail) return undefined;
    dismissing.current = false;
    translateY.setValue(HIDDEN_Y);
    translateX.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, useNativeDriver: useNative, tension: 70, friction: 11 }),
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: useNative }),
    ]).start();
    dismissTimer.current = setTimeout(handleDismiss, AUTO_DISMISS_MS);
    return () => dismissTimer.current && clearTimeout(dismissTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mail]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onPanResponderMove: (_, g) => {
        translateX.setValue(g.dx);
        if (g.dy < 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 110 || g.dy < -30) handleDismiss();
        else {
          Animated.spring(translateX, { toValue: 0, useNativeDriver: useNative }).start();
          Animated.spring(translateY, { toValue: 0, useNativeDriver: useNative }).start();
        }
      },
    }),
  ).current;

  if (!mail) return null;

  return (
    <Animated.View
      testID="mail-toast"
      pointerEvents="box-none"
      style={[styles.container, { top: insets.top + 6, left: 8 + side.left, right: 8 + side.right, transform: [{ translateY }, { translateX }], opacity }]}
      {...panResponder.panHandlers}
    >
      <TouchableOpacity
        style={styles.banner}
        activeOpacity={0.9}
        onPress={() => {
          handleDismiss();
          onPress?.(mail);
        }}
      >
        <View style={styles.appIcon}>
          <Ionicons name={typeInfo.icon} size={18} color={typeInfo.color} />
        </View>
        <View style={styles.textWrap}>
          <View style={styles.metaRow}>
            <Text asWritten style={styles.app}>FOOTBALL MANAGER</Text>
            <Text asWritten style={styles.time}>now</Text>
          </View>
          <Text asWritten style={styles.subject} numberOfLines={1}>
            {mail.subject}
          </Text>
          <Text asWritten style={styles.body} numberOfLines={2}>
            {mail.body}
          </Text>
        </View>
      </TouchableOpacity>
      <View style={styles.grabber} />
    </Animated.View>
  );
};

const styles = trackStyles({
  container: {
    position: "absolute",
    left: 8,
    right: 8,
    zIndex: 9999,
    elevation: 999,
    alignItems: "center",
    alignSelf: "center",
    maxWidth: 520,
  },
  banner: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: "rgba(38,40,48,0.96)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 12,
  },
  appIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B1A12",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,224,138,0.5)",
  },
  textWrap: { flex: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  app: { fontSize: 10, fontWeight: "700", letterSpacing: 0.6, color: "rgba(235,235,245,0.6)" },
  time: { fontSize: 10, color: "rgba(235,235,245,0.6)" },
  subject: { fontSize: 14, fontWeight: "700", color: "#FFFFFF", marginTop: 1 },
  body: { fontSize: 12.5, color: "rgba(235,235,245,0.82)", marginTop: 1, lineHeight: 16 },
  grabber: { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.25)", marginTop: 5 },
});

export default ToastNotification;
