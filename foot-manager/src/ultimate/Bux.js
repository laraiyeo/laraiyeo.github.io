import React, { memo } from "react";
import Svg, { Path, Polygon } from "react-native-svg";

/** Bux on dark panels and buttons (on the page itself: theme.colors.success). */
export const BUX_GREEN = "#5CF0B2";

/** Bux, Ultimate Team's own money: a cut green gem (coins are the gold disc, Coin.js). */
function Bux({ size = 14, style }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <Polygon points="7,2.5 17,2.5 22.5,9 12,22 1.5,9" fill="#18B877" stroke="#0A6B45" strokeWidth={1.8} strokeLinejoin="round" />
      <Polygon points="7,2.5 17,2.5 16,9 8,9" fill="#8CF5C6" />
      <Polygon points="8,9 16,9 12,22" fill="#3BDC9A" />
      <Path d="M1.5 9 H22.5" stroke="#0A6B45" strokeWidth={1} />
    </Svg>
  );
}

export default memo(Bux);
