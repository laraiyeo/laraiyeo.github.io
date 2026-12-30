/**
 * MiniMap — the whole pitch, small, at the left of the picture: where all
 * twenty-two and the ball are while you play as one of them.
 *
 *   data   mapOf(…): what to draw, worked out a few times a second
 *   up     true: they attack up the map (the camera is behind him), else to the right
 *
 * LiveMap is the same for a match being watched: it looks at the pitch itself.
 */
import React, { memo, useEffect, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

const L = 105, W = 68, EDGE = 3;
/** The lines of the pitch, lying down: [x, y, w, h] in metres. */
const BOXES = [[0, 0, L, W], [0, 13.85, 16.5, 40.3], [88.5, 13.85, 16.5, 40.3], [0, 24.85, 5.5, 18.3], [99.5, 24.85, 5.5, 18.3]];

export const mapSize = (width, up) => ({ width, height: Math.round((width * ((up ? L : W) + EDGE * 2)) / ((up ? W : L) + EDGE * 2)) });

/**
 * list: [{ us, x, y, hero }] in metres (x 0..105, y 0..68; for `up`, x is the way they attack), ball { x, y }
 * → { up, us, them (paths of dots), hero, ball: [x, y] }
 */
export function mapOf(list, ball, up = false) {
  const at = (p) => (up ? [p.y, L - p.x] : [p.x, p.y]), out = { up, us: "", them: "", hero: null, ball: ball ? at(ball) : null };
  list.forEach((p) => {
    const [x, y] = at(p), r = p.hero ? 3.1 : 2.4;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (p.hero) out.hero = [x, y];
    out[p.us ? "us" : "them"] += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
  });
  return out;
}

const Lines = memo(function Lines({ up }) {
  const line = { stroke: "rgba(255,255,255,0.55)", strokeWidth: 0.8, fill: "none" };
  return (
    <>
      <Rect x={-EDGE} y={-EDGE} width={(up ? W : L) + EDGE * 2} height={(up ? L : W) + EDGE * 2} fill="rgba(16,58,32,0.72)" />
      {BOXES.map(([x, y, w, h], i) => <Rect key={i} x={up ? y : x} y={up ? x : y} width={up ? h : w} height={up ? w : h} {...line} />)}
      <Path d={up ? `M0 ${L / 2}H${W}` : `M${L / 2} 0V${W}`} {...line} />
      <Circle cx={up ? W / 2 : L / 2} cy={up ? L / 2 : W / 2} r={9.15} {...line} />
    </>
  );
});

const MiniMap = memo(function MiniMap({ data, us, them, width = 100, style, testID = "mini-map" }) {
  if (!data) return null;
  const { up } = data, size = mapSize(width, up), w = (up ? W : L) + EDGE * 2, h = (up ? L : W) + EDGE * 2;
  return (
    <View pointerEvents="none" testID={testID} accessibilityLabel="Map of the pitch" style={[{ position: "absolute", ...size, borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", opacity: 0.92 }, style]}>
      <Svg width="100%" height="100%" viewBox={`${-EDGE} ${-EDGE} ${w} ${h}`}>
        <Lines up={up} />
        {data.them ? <Path d={data.them} fill={them} stroke="#0B0F14" strokeWidth={0.9} /> : null}
        {data.us ? <Path d={data.us} fill={us} stroke="#FFFFFF" strokeWidth={0.9} /> : null}
        {data.hero ? <Circle cx={data.hero[0]} cy={data.hero[1]} r={4.6} stroke="#FFC928" strokeWidth={1.7} fill="none" /> : null}
        {data.ball ? <Circle cx={data.ball[0]} cy={data.ball[1]} r={1.8} fill="#FFFFFF" stroke="#000000" strokeWidth={0.9} /> : null}
      </Svg>
    </View>
  );
});

/** look() → { list, ball } from the match as it's drawn, or null. */
export const LiveMap = memo(function LiveMap({ look, ...rest }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    const see = () => {
      const s = look();
      setData(s ? mapOf(s.list, s.ball) : null);
    }, id = setInterval(see, 160);
    see();
    return () => clearInterval(id);
  }, [look]);
  return <MiniMap data={data} {...rest} />;
});

export default MiniMap;
