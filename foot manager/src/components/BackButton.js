import React from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../styles/theme";

/**
 * Back chevron that sits IN a screen's header row (a normal flex child, not
 * floating over the content). Renders nothing when there is nowhere to go
 * back to, so a header can always include it.
 *  <View style={{ flexDirection: "row", alignItems: "center" }}>
 *    <HeaderBackButton navigation={navigation} />
 *    <Text>Title</Text>
 *  </View>
 */
export function HeaderBackButton({ navigation, style, testID = "screen-back", size = 34 }) {
  if (!navigation?.canGoBack?.()) return null;
  return (
    <TouchableOpacity
      testID={testID}
      onPress={() => navigation.goBack()}
      style={[styles.inline, { width: size, height: size, borderRadius: size / 2 }, style]}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel="Back"
    >
      <Ionicons name="chevron-back" size={Math.round(size * 0.6)} color={theme.colors.textPrimary} />
    </TouchableOpacity>
  );
}

/**
 * Floating back chevron (absolute, top-left) — only for full-bleed screens
 * with no header row to hold one. Prefer HeaderBackButton.
 */
export function BackButton({ navigation }) {
  const insets = useSafeAreaInsets();
  if (!navigation?.canGoBack?.()) return null;
  return (
    <TouchableOpacity
      testID="screen-back"
      onPress={() => navigation.goBack()}
      style={[styles.btn, { top: insets.top + 8 }]}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
    </TouchableOpacity>
  );
}

/** @deprecated screens now put HeaderBackButton in their own header. */
export function withBackButton(Screen) {
  const Wrapped = (props) => (
    <View style={{ flex: 1 }}>
      <Screen {...props} />
      <BackButton navigation={props.navigation} />
    </View>
  );
  Wrapped.displayName = `WithBack(${Screen.displayName || Screen.name || "Screen"})`;
  return Wrapped;
}

const styles = trackStyles({
  inline: {
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  btn: {
    position: "absolute",
    left: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    zIndex: 50,
  },
});
