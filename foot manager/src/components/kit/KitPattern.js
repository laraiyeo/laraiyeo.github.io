import React from "react";
import { View } from "react-native";

/**
 * A kit's second-colour pattern (utils/kits.js) inside a shirt-shaped View
 * that clips (overflow hidden). Small sprites get the broad strokes only.
 */
export default function KitPattern({ kit, w, h }) {
  if (!kit || !kit.pattern || kit.pattern === "plain") return null;
  const c = kit.secondary;
  const bar = (k, st) => <View key={k} style={[{ position: "absolute", backgroundColor: c }, st]} />;
  const diag = (k, deg) => bar(k, { left: -w * 0.3, top: h * 0.38, width: w * 1.6, height: h * 0.26, transform: [{ rotate: `${deg}deg` }] });
  switch (kit.pattern) {
    case "stripes":
      return [1, 3, 5].map((i) => bar(i, { left: (i * w) / 7, top: 0, width: w / 7, height: h }));
    case "thinStripes":
      return [1, 2, 3, 4, 5].map((i) => bar(i, { left: (i * w) / 6 - 0.5, top: 0, width: 1, height: h }));
    case "centreStripe":
      return bar(0, { left: w * 0.38, top: 0, width: w * 0.24, height: h });
    case "hoops":
      return [1, 3, 5].map((i) => bar(i, { left: 0, top: (i * h) / 7, width: w, height: h / 7 }));
    case "thinHoops":
      return [1, 2, 3, 4].map((i) => bar(i, { left: 0, top: (i * h) / 5 - 0.5, width: w, height: 1 }));
    case "band":
    case "chevron":
      return bar(0, { left: 0, top: h * 0.36, width: w, height: h * 0.28 });
    case "halves":
      return bar(0, { left: w / 2, top: 0, width: w / 2, height: h });
    case "split":
      return bar(0, { left: 0, top: h / 2, width: w, height: h / 2 });
    case "quarters":
    case "checks":
      return [bar(0, { left: w / 2, top: 0, width: w / 2, height: h / 2 }), bar(1, { left: 0, top: h / 2, width: w / 2, height: h / 2 })];
    case "cross":
      return [bar(0, { left: w * 0.41, top: 0, width: w * 0.18, height: h }), bar(1, { left: 0, top: h * 0.38, width: w, height: h * 0.18 })];
    case "sash":
    case "diagonal":
      return diag(0, 45);
    case "saltire":
      return [diag(0, 45), diag(1, -45)];
    case "chief":
      return bar(0, { left: 0, top: 0, width: w, height: h * 0.3 });
    default:
      return null;
  }
}

