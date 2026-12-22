/**
 * DrawStage — the studio: a lit stage with the bowls (pots) along the front,
 * the ball that comes out of the active bowl, cracks open and reveals the
 * slip with the club's name, the opponents "assigned by the software" in a
 * league-phase draw, and the slip flying off to the board.
 *
 * Driven by DrawCeremony: `phase` ("intro" | "pick" | "open" | "reveal" |
 * "assign" | "place" | "done") and one Animated value `anim` running 0 → 1
 * through each phase.
 */
import React, { memo, useMemo } from "react";
import { View, Text, StyleSheet, Animated } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import Svg, { Defs, LinearGradient, Stop, Rect, Path, Circle, G } from "react-native-svg";
import { theme } from "../../styles/theme";
import DrawCrest from "./DrawCrest";

const C = theme.colors;
// The stage is dark in both modes (a TV studio): its words stay light
const STAGE_TEXT = "#F4F4F4";
const STAGE_DIM = "#C8C8C8";
const STAGE_FAINT = "#A0A0A0";
export const STAGE_HEIGHT = 270;
const CENTER_Y = 96;
const R = 22; // ball radius before it is lifted (scale 1.5 at the top)
const SLIP_W = 232;
const SLIP_H = 86;

/** Bowl geometry for P pots across a stage `width` wide. */
export function bowlLayout(width, P) {
  const n = Math.max(1, P);
  const bw = Math.max(50, Math.min(96, (width - 24) / n - 10));
  const bh = bw * 0.62;
  const y = STAGE_HEIGHT - 38 - bh / 2;
  return Array.from({ length: n }, (_, i) => ({ x: width / 2 + (i - (n - 1) / 2) * (bw + 12), y, w: bw, h: bh }));
}

const star = (cx, cy, r) => {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? "L" : "M"}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)} `;
  }
  return d + "Z";
};

/** The backdrop: gradient, spotlights, a ring of stars and the stage floor. */
const Backdrop = memo(function Backdrop({ width, accent }) {
  const W = width;
  const H = STAGE_HEIGHT;
  const stars = Array.from({ length: 9 }, (_, i) => {
    const a = Math.PI * (1.08 + (0.84 * i) / 8);
    return star(W / 2 + Math.cos(a) * 128, 112 + Math.sin(a) * 92, i % 2 ? 4 : 5.5);
  });
  return (
    <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="drawBg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#0E1C38" />
          <Stop offset="0.65" stopColor="#081124" />
          <Stop offset="1" stopColor="#04070F" />
        </LinearGradient>
        <LinearGradient id="drawBeam" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
        <LinearGradient id="drawFloor" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={accent} stopOpacity="0.28" />
          <Stop offset="1" stopColor={accent} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={W} height={H} fill="url(#drawBg)" />
      <Path d={`M${W * 0.18} 0 L${W * 0.26} 0 L${W * 0.52} ${H} L${W * 0.02} ${H} Z`} fill="url(#drawBeam)" />
      <Path d={`M${W * 0.74} 0 L${W * 0.82} 0 L${W * 0.98} ${H} L${W * 0.48} ${H} Z`} fill="url(#drawBeam)" />
      <Path d={`M${W * 0.47} 0 L${W * 0.53} 0 L${W * 0.66} ${H * 0.75} L${W * 0.34} ${H * 0.75} Z`} fill="url(#drawBeam)" opacity={0.7} />
      <G opacity={0.55}>
        {stars.map((d, i) => (
          <Path key={i} d={d} fill={accent} opacity={0.35 + (i % 3) * 0.15} />
        ))}
      </G>
      <Path d={`M0 ${H - 64} Q${W / 2} ${H - 92} ${W} ${H - 64} L${W} ${H} L0 ${H} Z`} fill="url(#drawFloor)" />
      <Path d={`M0 ${H - 64} Q${W / 2} ${H - 92} ${W} ${H - 64}`} stroke={accent} strokeOpacity={0.5} strokeWidth={1.2} fill="none" />
    </Svg>
  );
});

/** One glass bowl with the balls still in it. */
const Bowl = memo(function Bowl({ b, count, total, active, accent, name }) {
  const shown = Math.min(count, 14);
  const balls = [];
  const r = Math.max(4, b.w / 13);
  for (let i = 0; i < shown; i++) {
    const row = Math.floor(i / 5);
    const col = i % 5;
    const inRow = Math.min(5, shown - row * 5);
    const x = b.w / 2 + (col - (inRow - 1) / 2) * (r * 2.1) + (row % 2 ? r * 0.5 : 0);
    const y = b.h - r - 4 - row * r * 1.8;
    if (y > r) balls.push({ x, y, k: i });
  }
  const bowl = `M2 ${b.h * 0.18} Q${b.w / 2} ${b.h * 0.34} ${b.w - 2} ${b.h * 0.18} Q${b.w - 2} ${b.h} ${b.w / 2} ${b.h} Q2 ${b.h} 2 ${b.h * 0.18} Z`;
  return (
    <View style={[st.bowl, { left: b.x - b.w / 2, top: b.y - b.h / 2, width: b.w }]}>
      <Svg width={b.w} height={b.h}>
        <Path d={bowl} fill={active ? accent : "#FFFFFF"} fillOpacity={active ? 0.18 : 0.07} stroke={active ? accent : "#FFFFFF"} strokeOpacity={active ? 0.9 : 0.35} strokeWidth={active ? 2 : 1.2} />
        {balls.map((p) => (
          <Circle key={p.k} cx={p.x} cy={p.y} r={r} fill="#F4F1E8" stroke="#B9B2A0" strokeWidth={0.8} />
        ))}
        <Path d={`M${b.w * 0.18} ${b.h * 0.4} Q${b.w * 0.14} ${b.h * 0.7} ${b.w * 0.3} ${b.h * 0.88}`} stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={2} fill="none" />
      </Svg>
      <Text style={[st.bowlName, active && { color: accent }]} numberOfLines={2}>
        {name}
      </Text>
      <Text style={st.bowlCount}>
        {count}/{total}
      </Text>
    </View>
  );
});

/** Half of the ball (top or bottom), drawn so the two halves meet at the seam. */
const HalfBall = ({ top, accent }) => (
  <Svg width={R * 2} height={R}>
    <Defs>
      <LinearGradient id={top ? "ballTop" : "ballBot"} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#FFFFFF" />
        <Stop offset="1" stopColor="#CFC8B6" />
      </LinearGradient>
    </Defs>
    <Path d={top ? `M0 ${R} A${R} ${R} 0 0 1 ${R * 2} ${R} Z` : `M0 0 A${R} ${R} 0 0 0 ${R * 2} 0 Z`} fill={`url(#${top ? "ballTop" : "ballBot"})`} />
    <Path d={top ? `M0 ${R - 1} L${R * 2} ${R - 1}` : `M0 1 L${R * 2} 1`} stroke={accent} strokeWidth={2.5} />
    {top ? <Circle cx={R * 0.62} cy={R * 0.55} r={R * 0.18} fill="#FFFFFF" opacity={0.9} /> : null}
  </Svg>
);

/** The paper slip with the club's name. */
export const Slip = memo(function Slip({ team, accent, caption, mine }) {
  if (!team) return null;
  return (
    <View style={[st.slip, mine && { borderColor: C.accent, borderWidth: 2 }]}>
      <View style={[st.slipStrip, { backgroundColor: accent }]} />
      <DrawCrest team={team} size={46} />
      <View style={{ flex: 1, minWidth: 0 }}>
        {caption ? <Text style={st.slipCaption} numberOfLines={1}>{caption}</Text> : null}
        <Text style={st.slipName} numberOfLines={2}>
          {team.name}
        </Text>
        {team.sub ? <Text style={st.slipSub} numberOfLines={1}>{team.sub}</Text> : null}
      </View>
    </View>
  );
});

function DrawStage({ spec, width, phase, step, anim, remaining }) {
  const accent = spec.accent || C.gold;
  const bowls = useMemo(() => bowlLayout(width, spec.pots.length), [width, spec.pots.length]);
  const cur = spec.steps[step] || null;
  const team = cur ? spec.teams[cur.team] : null;
  const b = cur ? bowls[cur.pot] || bowls[0] : bowls[0];
  const dx = b.x - width / 2;
  const dy = b.y - 8 - CENTER_Y;
  const inFlight = cur && (phase === "pick" || phase === "open");
  const slipOn = cur && (phase === "open" || phase === "reveal" || phase === "assign" || phase === "place");
  const mine = team && spec.mine && team.id === spec.mine;
  const totals = spec.pots.map((p, i) => spec.steps.filter((x) => x.pot === i).length || p.teams.length);

  // Every style below is an interpolation of `anim`, even where it holds a
  // constant (k): swapping an animated prop for a plain value between phases
  // is what left the slip invisible on device.
  const k = (v) => anim.interpolate({ inputRange: [0, 1], outputRange: [v, v] });
  // Ball: rises from the bowl (pick), then splits in two (open)
  const ballStyle =
    phase === "pick"
      ? {
          transform: [
            { translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [dx, 0] }) },
            { translateY: anim.interpolate({ inputRange: [0, 0.6, 1], outputRange: [dy, -26, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1.5] }) },
          ],
        }
      : { transform: [{ translateX: k(0) }, { translateY: k(0) }, { scale: k(1.5) }] };
  const half = (topHalf) =>
    phase === "open"
      ? {
          opacity: anim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 1, 0] }),
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, topHalf ? -22 : 22] }) },
            { rotate: anim.interpolate({ inputRange: [0, 1], outputRange: ["0deg", topHalf ? "-32deg" : "26deg"] }) },
          ],
        }
      : null;
  const numberStyle = phase === "open" ? { opacity: anim.interpolate({ inputRange: [0, 0.3], outputRange: [1, 0], extrapolate: "clamp" }) } : null;

  // Slip: pops out of the ball, holds, flies down to the board
  let slipStyle = null;
  if (phase === "open") {
    slipStyle = {
      opacity: anim.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0, 1] }),
      transform: [{ translateY: k(0) }, { scale: anim.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.2, 0.2, 1] }) }],
    };
  } else if (phase === "reveal") {
    slipStyle = { opacity: k(1), transform: [{ translateY: k(0) }, { scale: anim.interpolate({ inputRange: [0, 0.2, 0.4, 1], outputRange: [1, 1.06, 1, 1] }) }] };
  } else if (phase === "assign") {
    slipStyle = { opacity: k(1), transform: [{ translateY: anim.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, -22, -22] }) }, { scale: k(1) }] };
  } else if (phase === "place") {
    slipStyle = {
      opacity: anim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.6, 0] }),
      transform: [
        { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [cur?.opponents ? -22 : 0, 150] }) },
        { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }) },
      ],
    };
  }

  const caption =
    spec.style === "numbered" && team?.ball ? `No. ${team.ball}` : cur ? spec.pots[cur.pot]?.name : "";
  const opponents = phase === "assign" && cur?.opponents ? cur.opponents : null;
  const fanW = Math.min(36, (width - 24) / Math.max(1, opponents?.length || 1));

  return (
    <View style={[st.stage, { width, height: STAGE_HEIGHT }]} testID="draw-stage">
      <Backdrop width={width} accent={accent} />
      {bowls.map((bw, i) => (
        <Bowl key={i} b={bw} name={spec.pots[i]?.name} count={remaining[i] ?? 0} total={totals[i]} active={!!cur && cur.pot === i && phase !== "done" && phase !== "intro"} accent={accent} />
      ))}
      {inFlight ? (
        <Animated.View style={[st.ball, { left: width / 2 - R, top: CENTER_Y - R }, ballStyle]}>
          <Animated.View style={half(true)}>
            <HalfBall top accent={accent} />
          </Animated.View>
          <Animated.View style={half(false)}>
            <HalfBall accent={accent} />
          </Animated.View>
          {spec.style === "numbered" && team?.ball ? (
            <Animated.View style={[st.ballNum, numberStyle]}>
              <Text style={st.ballNumText}>{team.ball}</Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}
      {slipOn ? (
        <Animated.View style={[st.slipWrap, { left: width / 2 - SLIP_W / 2, top: CENTER_Y - SLIP_H / 2 }, slipStyle]}>
          <Slip team={team} accent={accent} caption={caption} mine={mine} />
        </Animated.View>
      ) : null}
      {opponents ? (
        <View style={[st.fan, { top: CENTER_Y + SLIP_H / 2 - 12 }]} testID="draw-fan">
          {opponents.map((o, i) => {
            const n = opponents.length;
            const a0 = i / (n + 2);
            const t = spec.teams[o.id];
            return (
              <Animated.View
                key={o.id}
                style={[
                  st.fanItem,
                  { width: fanW },
                  {
                    opacity: anim.interpolate({ inputRange: [0, a0 + 0.1, a0 + 0.22, 1], outputRange: [0, 0, 1, 1] }),
                    transform: [{ translateY: anim.interpolate({ inputRange: [0, a0 + 0.1, a0 + 0.22, 1], outputRange: [18, 18, 0, 0] }) }],
                  },
                ]}
              >
                <DrawCrest team={t} size={Math.min(28, fanW - 6)} />
                <Text style={[st.fanHA, { color: o.home ? C.accent : STAGE_DIM }]}>{o.home ? "H" : "A"}</Text>
                <Text style={[st.fanName, spec.mine === o.id && { color: C.accent }]} numberOfLines={1}>
                  {t?.short || t?.name}
                </Text>
              </Animated.View>
            );
          })}
        </View>
      ) : null}
      {phase === "intro" ? (
        <View style={st.introCard}>
          <Text style={[st.introComp, { color: accent }]} numberOfLines={1}>{String(spec.comp || "").toUpperCase()}</Text>
          <Text style={st.introTitle} numberOfLines={2}>{spec.title}</Text>
          {spec.subtitle ? <Text style={st.introSub} numberOfLines={2}>{spec.subtitle}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const st = trackStyles({
  stage: { overflow: "hidden", backgroundColor: "#04070F" },
  bowl: { position: "absolute", alignItems: "center" },
  bowlName: { marginTop: 2, fontSize: 9.5, lineHeight: 11, fontWeight: "800", color: STAGE_DIM, letterSpacing: 0.4, textTransform: "uppercase", textAlign: "center" },
  bowlCount: { fontSize: 9, fontWeight: "700", color: STAGE_FAINT },
  ball: { position: "absolute", width: R * 2, height: R * 2 },
  ballNum: { position: "absolute", left: 0, top: 0, width: R * 2, height: R * 2, alignItems: "center", justifyContent: "center" },
  ballNumText: { fontSize: 13, fontWeight: "900", color: "#1B2233" },
  slipWrap: { position: "absolute", width: SLIP_W, height: SLIP_H },
  slip: {
    width: SLIP_W,
    height: SLIP_H,
    borderRadius: 10,
    backgroundColor: "#F6F3EA",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#DAD3C2",
  },
  slipStrip: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5 },
  slipCaption: { fontSize: 9.5, fontWeight: "800", color: "#6B6455", letterSpacing: 0.6, textTransform: "uppercase" },
  slipName: { fontSize: 17, fontWeight: "900", color: "#121826", letterSpacing: -0.2 },
  slipSub: { fontSize: 11, fontWeight: "700", color: "#5D6577", marginTop: 1 },
  fan: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "center" },
  fanItem: { alignItems: "center" },
  fanHA: { fontSize: 9, fontWeight: "900", marginTop: 1 },
  fanName: { fontSize: 8.5, fontWeight: "800", color: STAGE_TEXT },
  introCard: { position: "absolute", left: 20, right: 20, top: 52, alignItems: "center" },
  introComp: { fontSize: 11, fontWeight: "900", letterSpacing: 2 },
  introTitle: { marginTop: 6, fontSize: 24, fontWeight: "900", color: STAGE_TEXT, textAlign: "center", letterSpacing: -0.4 },
  introSub: { marginTop: 6, fontSize: 12, fontWeight: "600", color: STAGE_DIM, textAlign: "center" },
});

export default memo(DrawStage);
