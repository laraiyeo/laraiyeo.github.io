import React, { memo } from "react";
import { View } from "react-native";

/** The game's own coin: a gold disc with a raised rim and a ball-like dot. */
function Coin({ size = 14, style }) {
  const rim = Math.max(1, size * 0.12);
  const dot = size * 0.34;
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, borderWidth: rim, borderColor: "#A8780F", backgroundColor: "#FFD24A", alignItems: "center", justifyContent: "center" },
        style,
      ]}
    >
      <View style={{ width: dot, height: dot, borderRadius: dot * 0.25, backgroundColor: "#A8780F", transform: [{ rotate: "45deg" }] }} />
    </View>
  );
}

export default memo(Coin);
