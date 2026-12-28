import React from "react";
import { Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../styles/theme";

/**
 * A backing for the status bar on screens whose header scrolls away, so the
 * content doesn't run under the clock. Pass the screen's `scrollY`
 * (Animated.Value: fades in with the first scroll) or `on`.
 */
export default function StatusScrim({ scrollY, on = false, color }) {
  const insets = useSafeAreaInsets();
  if (!insets.top || (!scrollY && !on)) return null;
  const opacity = scrollY ? scrollY.interpolate({ inputRange: [0, 16], outputRange: [0, 1], extrapolate: "clamp" }) : 1;
  return <Animated.View pointerEvents="none" testID="status-scrim" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, zIndex: 20, opacity, backgroundColor: color || theme.colors.primary }} />;
}
