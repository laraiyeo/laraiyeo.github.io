import React, { memo } from "react";
import { View, Text, StyleSheet } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../../styles/theme";
import { FAST_FORWARD_X } from "../../engine/choreographer";

/**
 * Key mode's stand-in for the pitch while the minutes between key moments
 * fast-forward: too much happens at 16x to follow players, so this shows
 * just the essentials — the ticking clock, the score, where the ball is (a
 * mini pitch strip with a zone marker in the colours of the side on it),
 * possession and the latest line of commentary.
 *
 * Props are plain values updated a few times a second by MatchDayScreen;
 * the component is memoised and draws only Views (no per-frame work).
 *   zone: { x: 0…1 along the pitch (home end left in the first half), side } | null
 */
function FastForwardView({ width, height, clock, homeName, awayName, homeColor, awayColor, homeScore = 0, awayScore = 0, zone, possHome = 50, comment, paused }) {
  const stripW = Math.min(width - 48, 520);
  const stripH = Math.max(34, Math.min(54, height * 0.2));
  const zoneColor = zone ? (zone.side === "home" ? homeColor : awayColor) : null;
  const zx = zone ? Math.max(0, Math.min(1, zone.x)) : 0.5;
  const third = stripW / 3;
  const bandLeft = Math.max(0, Math.min(stripW - third, zx * stripW - third / 2));
  const dot = 10;
  const ph = Math.max(0, Math.min(100, Math.round(possHome)));
  return (
    <LinearGradient
      colors={[theme.gradients.hero[0], theme.colors.primary]}
      style={[styles.wrap, { width, height }]}
      testID="fast-forward-view"
      accessibilityLabel={`Fast-forwarding to the next key moment. ${clock}, ${homeName} ${homeScore}, ${awayName} ${awayScore}`}
    >
      <View style={styles.badge}>
        <Ionicons name={paused ? "pause" : "play-forward"} size={11} color={theme.colors.accent} />
        <Text style={styles.badgeText}>{paused ? "PAUSED" : `FAST-FORWARDING · ${FAST_FORWARD_X}×`}</Text>
      </View>

      <View style={styles.middle}>
        <Text style={styles.clock} testID="ff-clock">{clock}</Text>
        <View style={styles.scoreRow}>
          <View style={[styles.kitDot, { backgroundColor: homeColor }]} />
          <Text style={styles.team} numberOfLines={1}>{homeName}</Text>
          <Text style={styles.score} testID="ff-score">{homeScore} – {awayScore}</Text>
          <Text style={[styles.team, { textAlign: "left" }]} numberOfLines={1}>{awayName}</Text>
          <View style={[styles.kitDot, { backgroundColor: awayColor }]} />
        </View>
      </View>

      {/* Mini pitch: halfway line, centre spot, both boxes; the ball's third lit in the colours of the side on it */}
      <View style={[styles.strip, { width: stripW, height: stripH }]}>
        {zone ? <View style={[styles.band, { left: bandLeft, width: third, backgroundColor: theme.alpha(zoneColor, 0.28) }]} /> : null}
        <View style={styles.halfway} />
        <View style={[styles.centre, { width: stripH * 0.5, height: stripH * 0.5, borderRadius: stripH * 0.25, marginLeft: -stripH * 0.25, marginTop: -stripH * 0.25 }]} />
        <View style={[styles.box, { left: -1, width: stripW * 0.13, top: stripH * 0.2, bottom: stripH * 0.2 }]} />
        <View style={[styles.box, { right: -1, width: stripW * 0.13, top: stripH * 0.2, bottom: stripH * 0.2 }]} />
        {zone ? (
          <View
            testID="ff-ball"
            style={[styles.ball, { left: zx * stripW - dot / 2, top: stripH / 2 - dot / 2, width: dot, height: dot, borderRadius: dot / 2, borderColor: zoneColor }]}
          />
        ) : null}
      </View>

      <View style={[styles.possRow, { width: stripW }]}>
        <Text style={styles.possVal}>{ph}%</Text>
        <View style={styles.possTrack}>
          <View style={{ flex: ph, backgroundColor: theme.legible(homeColor) }} />
          <View style={{ width: 2 }} />
          <View style={{ flex: 100 - ph, backgroundColor: theme.legible(awayColor) }} />
        </View>
        <Text style={styles.possVal}>{100 - ph}%</Text>
      </View>

      <Text style={[styles.comment, { width: stripW }]} numberOfLines={1}>
        {comment || "Back to the pitch for the next key moment."}
      </Text>
    </LinearGradient>
  );
}

const styles = trackStyles({
  wrap: { alignItems: "center", justifyContent: "space-evenly", paddingVertical: 8, overflow: "hidden" },
  badge: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: theme.colors.accentSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.accent },
  badgeText: { fontSize: 9, fontWeight: "900", letterSpacing: 1.2, color: theme.colors.accent },
  middle: { alignItems: "center" },
  clock: { fontSize: 30, fontWeight: "900", color: theme.colors.textPrimary, letterSpacing: -0.5 },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 1 },
  kitDot: { width: 8, height: 8, borderRadius: 4 },
  team: { maxWidth: 110, fontSize: 12, fontWeight: "800", color: theme.colors.textSecondary, textAlign: "right" },
  score: { fontSize: 15, fontWeight: "900", color: theme.colors.textPrimary, paddingHorizontal: 4 },
  strip: { borderRadius: 6, backgroundColor: "#123A28", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)", overflow: "hidden" },
  band: { position: "absolute", top: 0, bottom: 0 },
  halfway: { position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.3)" },
  centre: { position: "absolute", left: "50%", top: "50%", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" },
  box: { position: "absolute", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" },
  ball: { position: "absolute", backgroundColor: "#FFFFFF", borderWidth: 2 },
  possRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  possTrack: { flex: 1, flexDirection: "row", height: 4, borderRadius: 2, overflow: "hidden" },
  possVal: { width: 32, fontSize: 10, fontWeight: "800", color: theme.colors.textSecondary, textAlign: "center" },
  comment: { fontSize: 11, color: theme.colors.textTertiary, textAlign: "center" },
});

export default memo(FastForwardView);
