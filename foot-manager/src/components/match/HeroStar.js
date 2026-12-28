import React, { memo } from "react";
import { Text, View } from "react-native";

/**
 * The star over your own player's head (player career). In 3D the engine
 * draws it (world3d/labels.js); this is the one for the flat views. (x, y) is
 * the top of his head.
 */
function HeroStar({ x, y, size = 15 }) {
  return (
    <View testID="hero-star" pointerEvents="none" style={{ position: "absolute", left: x - size, top: y - size * 1.25, width: size * 2, alignItems: "center", zIndex: 5 }}>
      <Text asWritten style={{ fontSize: size, lineHeight: size * 1.2, color: "#FFC928", textShadowColor: "#0A0C10", textShadowRadius: 3, textShadowOffset: { width: 0, height: 0 }, includeFontPadding: false }}>★</Text>
    </View>
  );
}
export default memo(HeroStar);
