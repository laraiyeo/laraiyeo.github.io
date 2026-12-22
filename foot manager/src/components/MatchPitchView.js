import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../styles/theme";
import { useScreenSize } from "../utils/useScreenSize";
import {
  buildInitialPositions,
  stepPositions,
  pickPossessionTarget,
  makeRng,
} from "../utils/matchChoreography";

const PITCH_ASPECT = 0.62; // height / width
/** Pitch size for the screen: full width less margins (up to 820); on a phone on its side, no taller than the screen. */
export const pitchViewSize = ({ width, height, compact }) => {
  const w = Math.max(160, Math.min(width - 24, 820, compact ? (height - 60) / PITCH_ASPECT : Infinity));
  return { w, h: w * PITCH_ASPECT };
};

const PLAYER_SIZE = 15;
const BALL_SIZE = 7;

/**
 * Animated 2D match pitch.
 *
 * Renders 22 players + ball on a top-down pitch and animates them with a
 * requestAnimationFrame loop. Player positions are driven by
 * matchChoreography.stepPositions so the shape stays coherent.
 *
 * Props:
 *   homePlayers / awayPlayers – starting XI arrays
 *   homeFormation / awayFormation
 *   homeColor / awayColor
 *   homeKit / awayKit – optional { outfield, keeper } kits (utils/kits.js resolveMatchKits)
 *   homeScore / awayScore
 *   minute
 *   paused
 *   highlight – optional { kind, side, label } overlay banner
 */
export default function MatchPitchView({
  homePlayers = [],
  awayPlayers = [],
  homeFormation = "4-4-2",
  awayFormation = "4-4-2",
  homeColor = "#00E08A",
  awayColor = "#FF5C7A",
  homeKit = null,
  awayKit = null,
  homeScore = 0,
  awayScore = 0,
  minute = 0,
  paused = false,
  highlight = null,
}) {
  // Re-measured on rotation (was read once at load)
  const { w: PITCH_W, h: PITCH_H } = pitchViewSize(useScreenSize());
  const initial = useMemo(
    () =>
      buildInitialPositions(
        homePlayers,
        awayPlayers,
        homeFormation,
        awayFormation,
      ),
    [homePlayers, awayPlayers, homeFormation, awayFormation],
  );

  const [frame, setFrame] = useState(() => ({
    players: initial,
    ball: { x: 50, y: 50 },
    possession: "home",
    targetPlayerId: null,
  }));

  const stateRef = useRef(frame);
  const rafRef = useRef(null);
  const lastTsRef = useRef(0);
  const rngRef = useRef(makeRng(1337));
  const nextSwitchRef = useRef(0);

  // Reset when the lineups change
  useEffect(() => {
    const next = {
      players: initial,
      ball: { x: 50, y: 50 },
      possession: "home",
      targetPlayerId: null,
    };
    stateRef.current = next;
    setFrame(next);
  }, [initial]);

  useEffect(() => {
    if (paused) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }

    const loop = (ts) => {
      const dt = lastTsRef.current ? Math.min(0.05, (ts - lastTsRef.current) / 1000) : 0.016;
      lastTsRef.current = ts;

      const s = stateRef.current;
      const now = ts;

      // Switch possession every ~1.4-2.6s — but the ball is only played on
      // once the man it went to has actually got to it
      const holder = s.players.find((p) => p.id === s.targetPlayerId);
      const onBall = !holder || Math.hypot(holder.x - s.ball.x, holder.y - s.ball.y) < 2.5;
      if (now > nextSwitchRef.current && onBall) {
        const rng = rngRef.current;
        const flip = rng() < 0.42;
        const side = flip ? (s.possession === "home" ? "away" : "home") : s.possession;
        const target = pickPossessionTarget(s.players, side, rng);
        s.possession = side;
        s.targetPlayerId = target?.id || null;
        nextSwitchRef.current = now + 1400 + rng() * 1200;
      }

      // The ball travels to the target at pass speed (pitch units/s) while he
      // runs onto it (stepPositions drives him at the ball)
      const target = s.players.find((p) => p.id === s.targetPlayerId);
      if (target) {
        const dx = target.x - s.ball.x;
        const dy = target.y - s.ball.y;
        const d = Math.hypot(dx, dy);
        const step = Math.min(d, 38 * dt);
        if (d > 0.01) s.ball = { x: s.ball.x + (dx / d) * step, y: s.ball.y + (dy / d) * step };
      }

      const next = stepPositions(s, dt);
      stateRef.current = next;
      setFrame(next);

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTsRef.current = 0;
    };
  }, [paused]);

  const toPx = (x, y) => ({
    left: (x / 100) * PITCH_W - PLAYER_SIZE / 2,
    top: (y / 100) * PITCH_H - PLAYER_SIZE / 2,
  });

  const ballPx = {
    left: (frame.ball.x / 100) * PITCH_W - BALL_SIZE / 2,
    top: (frame.ball.y / 100) * PITCH_H - BALL_SIZE / 2,
  };

  return (
    <View style={styles.wrapper}>
      {/* Scoreboard */}
      <View style={styles.scoreboard}>
        <View style={styles.scoreSide}>
          <View style={[styles.colorDot, { backgroundColor: homeKit?.outfield?.primary || homeColor }]} />
          <Text style={styles.scoreTeam} numberOfLines={1}>
            {homePlayers[0]?.teamName || "HOME"}
          </Text>
        </View>
        <View style={styles.scoreCenter}>
          <Text style={styles.scoreText}>
            {homeScore} <Text style={styles.scoreDash}>–</Text> {awayScore}
          </Text>
          <Text style={styles.minuteText}>{minute}'</Text>
        </View>
        <View style={[styles.scoreSide, { justifyContent: "flex-end" }]}>
          <Text style={[styles.scoreTeam, { textAlign: "right" }]} numberOfLines={1}>
            {awayPlayers[0]?.teamName || "AWAY"}
          </Text>
          <View style={[styles.colorDot, { backgroundColor: awayKit?.outfield?.primary || awayColor }]} />
        </View>
      </View>

      {/* Pitch */}
      <View style={[styles.pitch, { width: PITCH_W, height: PITCH_H, alignSelf: "center" }]}>
        <LinearGradient
          colors={["#0F4A2A", "#0B3A20", "#0F4A2A"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Mowing stripes */}
        {Array.from({ length: 8 }).map((_, i) => (
          <View
            key={`stripe-${i}`}
            style={{
              position: "absolute",
              left: (i / 8) * PITCH_W,
              top: 0,
              width: PITCH_W / 8,
              height: PITCH_H,
              backgroundColor:
                i % 2 === 0 ? "rgba(255,255,255,0.022)" : "transparent",
            }}
          />
        ))}

        {/* Markings */}
        <View style={styles.touchline} />
        <View style={styles.halfwayLine} />
        <View style={[styles.centerCircle, { width: PITCH_H * 0.26, height: PITCH_H * 0.26, marginLeft: -(PITCH_H * 0.26) / 2, marginTop: -(PITCH_H * 0.26) / 2, borderRadius: PITCH_H * 0.13 }]} />
        <View style={styles.centerSpot} />
        <View style={[styles.penaltyBox, styles.penaltyBoxLeft]} />
        <View style={[styles.penaltyBox, styles.penaltyBoxRight]} />
        <View style={[styles.sixYardBox, styles.sixYardBoxLeft]} />
        <View style={[styles.sixYardBox, styles.sixYardBoxRight]} />
        <View style={[styles.goal, styles.goalLeft]} />
        <View style={[styles.goal, styles.goalRight]} />

        {/* Players */}
        {frame.players.map((p) => {
          const pos = toPx(p.x, p.y);
          const isHome = p.side === "home";
          const sideKit = isHome ? homeKit : awayKit;
          const kit = sideKit ? (p.position === "GK" ? sideKit.keeper : sideKit.outfield) : null;
          const color = kit ? kit.primary : isHome ? homeColor : awayColor;
          return (
            <View
              key={p.id}
              style={[
                styles.player,
                pos,
                {
                  backgroundColor: color,
                  borderColor: kit ? kit.secondary : "rgba(0,0,0,0.45)",
                },
              ]}
            >
              <Text style={[styles.playerNumber, kit && { color: kit.number.color }]}>{p.number}</Text>
            </View>
          );
        })}

        {/* Ball */}
        <View style={[styles.ball, ballPx]} />
      </View>

      {/* Highlight banner */}
      {highlight && (
        <View style={styles.highlightWrap} pointerEvents="none">
          <View
            style={[
              styles.highlight,
              {
                backgroundColor:
                  highlight.kind === "goal"
                    ? theme.colors.accent
                    : highlight.kind === "card"
                      ? highlight.card === "red"
                        ? theme.colors.rose
                        : theme.colors.gold
                      : theme.colors.surfaceTertiary,
              },
            ]}
          >
            <Text
              style={[
                styles.highlightText,
                {
                  color:
                    highlight.kind === "goal" || highlight.kind === "card"
                      ? "#04120C"
                      : theme.colors.textPrimary,
                },
              ]}
            >
              {highlight.label}
            </Text>
            {highlight.player ? (
              <Text
                style={[
                  styles.highlightPlayer,
                  {
                    color:
                      highlight.kind === "goal" || highlight.kind === "card"
                        ? "rgba(0,0,0,0.65)"
                        : theme.colors.textSecondary,
                  },
                ]}
              >
                {highlight.player}
              </Text>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = trackStyles({
  wrapper: { marginHorizontal: 12, marginTop: 12 },
  scoreboard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.md,
    borderTopRightRadius: theme.borderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    borderColor: theme.colors.cardBorder,
  },
  scoreSide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  colorDot: { width: 8, height: 8, borderRadius: 4 },
  scoreTeam: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.colors.textSecondary,
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  scoreCenter: { alignItems: "center", paddingHorizontal: 10 },
  scoreText: {
    fontSize: 22,
    fontWeight: "900",
    color: theme.colors.textPrimary,
    letterSpacing: -0.5,
  },
  scoreDash: { color: theme.colors.textTertiary, fontWeight: "400" },
  minuteText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.colors.accent,
    letterSpacing: 0.6,
  },
  pitch: {
    overflow: "hidden",
    borderBottomLeftRadius: theme.borderRadius.md,
    borderBottomRightRadius: theme.borderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
    position: "relative",
  },
  touchline: {
    position: "absolute",
    top: 6,
    left: 6,
    right: 6,
    bottom: 6,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.30)",
    borderRadius: 3,
  },
  halfwayLine: {
    position: "absolute",
    left: "50%",
    top: 6,
    bottom: 6,
    width: 1.5,
    marginLeft: -0.75,
    backgroundColor: "rgba(255,255,255,0.30)",
  },
  centerCircle: {
    position: "absolute",
    left: "50%",
    top: "50%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.30)",
  },
  centerSpot: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: 4,
    height: 4,
    marginLeft: -2,
    marginTop: -2,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  penaltyBox: {
    position: "absolute",
    top: "22%",
    height: "56%",
    width: "16%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.30)",
  },
  penaltyBoxLeft: { left: 6, borderLeftWidth: 0 },
  penaltyBoxRight: { right: 6, borderRightWidth: 0 },
  sixYardBox: {
    position: "absolute",
    top: "36%",
    height: "28%",
    width: "7%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.30)",
  },
  sixYardBoxLeft: { left: 6, borderLeftWidth: 0 },
  sixYardBoxRight: { right: 6, borderRightWidth: 0 },
  goal: {
    position: "absolute",
    top: "42%",
    height: "16%",
    width: 5,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  goalLeft: { left: 1 },
  goalRight: { right: 1 },
  player: {
    position: "absolute",
    width: PLAYER_SIZE,
    height: PLAYER_SIZE,
    borderRadius: PLAYER_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  playerNumber: {
    fontSize: 7,
    fontWeight: "900",
    color: "#111111",
  },
  ball: {
    position: "absolute",
    width: BALL_SIZE,
    height: BALL_SIZE,
    borderRadius: BALL_SIZE / 2,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.5)",
  },
  highlightWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  highlight: {
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 10,
  },
  highlightText: {
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  highlightPlayer: {
    fontSize: 12,
    fontWeight: "700",
    marginTop: 3,
  },
});
