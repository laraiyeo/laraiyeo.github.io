/**
 * PitchPlayerTile.js
 *
 * Presentational pieces of the match-sim pitch (MatchDetailScreen's Top5-style
 * "PitchDisplay"): the green pitch with its markings and the player tile —
 * headshot, rating badge in the top-right corner, little stat bubbles around
 * the face and the name underneath.
 *
 * The match screen counts its bubbles from live match events; this version
 * takes plain numbers, so other screens (e.g. the Squad field view) can show
 * season or career totals with the same look.
 */
import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons, MaterialCommunityIcons, FontAwesome6 } from "@expo/vector-icons";
import { theme } from "../styles/theme";
import { PlayerFace } from "./UI";
import { lastName } from "../utils/playerName";

/** Dark or light text for a coloured badge background. */
export function readableTextOn(hex) {
  const h = String(hex || "").replace("#", "");
  if (h.length < 6) return "#04120C";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? "#04120C" : "#FFFFFF";
}

/** The match-sim pitch: dark green with halfway line, centre circle and boxes. */
export function PitchField({ minHeight = 480, style, children, testID }) {
  return (
    <View testID={testID} style={[styles.pitchContainer, { minHeight }, style]}>
      <View style={styles.pitchMarkings}>
        <View style={styles.pitchHalfwayLine} />
        <View style={styles.pitchCenterCircle} />
        <View style={[styles.pitchPenaltyArea, { top: 0 }]} />
        <View style={[styles.pitchPenaltyArea, { bottom: 0 }]} />
        <View style={[styles.pitchGoalArea, { top: 0 }]} />
        <View style={[styles.pitchGoalArea, { bottom: 0 }]} />
      </View>
      <View style={styles.pitchPlayersOverlay}>{children}</View>
    </View>
  );
}

/** One row of the pitch grid; each child gets an equal-width cell. */
export function PitchRow({ children }) {
  return (
    <View style={styles.pitchGridRow}>
      {React.Children.map(children, (child, i) => (
        <View key={i} style={styles.pitchGridCell}>
          {child}
        </View>
      ))}
    </View>
  );
}

/** White bubble holding an icon and, when count is given, the number beside it. */
function Bubble({ style, children, count }) {
  const showCount = count != null;
  return (
    <View style={[styles.bubble, showCount && styles.bubbleWide, style]}>
      {children}
      {showCount ? <Text style={styles.bubbleCount}>{count}</Text> : null}
    </View>
  );
}

/**
 * @param player      the player object (name, id, playerFaceUrl)
 * @param subtitle    text under the name (e.g. the position)
 * @param rating      value for the top-right badge (omit to hide it)
 * @param ratingColor background colour of the rating badge
 * @param ringColor   optional ring around the headshot (e.g. position fit)
 * @param stats       { goals, assists, yellowCards, redCards, motm, cleanSheets }
 *                    — each shown as a bubble around the face when > 0
 * @param size        headshot diameter (match sim uses 55)
 * @param dimmed      fade the tile (injured / suspended)
 * @param flag        optional Ionicons name drawn at the top-left (e.g. "medkit")
 */
export default function PitchPlayerTile({
  player,
  subtitle,
  rating,
  ratingColor,
  ringColor,
  stats = {},
  size = 55,
  teamColor,
  dimmed = false,
  flag,
  flagColor = "#FF5C7A",
  onPress,
  testID,
}) {
  const name = player?.name || "";
  const surname = name ? lastName(name) : "Empty";
  const goals = stats.goals || 0;
  const assists = stats.assists || 0;
  const yellow = stats.yellowCards || 0;
  const red = stats.redCards || 0;
  const motm = stats.motm || 0;
  const cleanSheets = stats.cleanSheets || 0;
  const icon = Math.round(size * 0.22);
  const wrapW = Math.max(size + 28, Math.round(size * 1.56));
  const badgeBg = ratingColor || theme.colors.accent;

  return (
    <TouchableOpacity
      testID={testID}
      style={[styles.tileWrap, { width: wrapW }, dimmed && { opacity: 0.5 }]}
      activeOpacity={onPress ? 0.75 : 1}
      disabled={!onPress}
      onPress={() => onPress?.(player)}
    >
      <View style={{ width: size, height: size, position: "relative" }}>
        {player ? (
          <PlayerFace
            name={name}
            faceUrl={player.playerFaceUrl}
            playerId={player.id}
            size={size}
            color={(teamColor || theme.colors.accent) + "30"}
            style={ringColor ? { borderWidth: Math.max(2, Math.round(size * 0.055)), borderColor: ringColor } : undefined}
          />
        ) : (
          <View style={[styles.emptyFace, { width: size, height: size, borderRadius: size / 2 }]}>
            <Text style={styles.emptyText}>{subtitle || "–"}</Text>
          </View>
        )}

        {/* Rating badge (top-right, like the match rating in the sim) */}
        {rating != null && (
          <View style={[styles.ratingBadge, { backgroundColor: badgeBg }]}>
            <Text style={[styles.ratingText, { color: readableTextOn(badgeBg) }]}>{rating}</Text>
          </View>
        )}

        {/* Goals — bottom right */}
        {goals > 0 && (
          <Bubble style={[styles.posBottomRight, { left: size * 0.62 }]} count={goals}>
            <FontAwesome6 name="soccer-ball" size={icon - 1} color="#000" />
          </Bubble>
        )}

        {/* Clean sheets (keepers) — middle right, mirroring the cards */}
        {cleanSheets > 0 && (
          <Bubble style={{ left: size - 8, top: size * 0.38 }} count={cleanSheets}>
            <MaterialCommunityIcons name="hand-back-left" size={icon - 1} color="#000" />
          </Bubble>
        )}

        {/* Assists — bottom left */}
        {assists > 0 && (
          <Bubble style={[styles.posBottomLeft, { right: size * 0.62 }]} count={assists}>
            <MaterialCommunityIcons name="shoe-cleat" size={icon} color="#000" style={{ transform: [{ rotate: "-30deg" }] }} />
          </Bubble>
        )}

        {/* Cards — middle left: one bubble. With both colours the red card
            sits on top of the yellow, nudged left so the yellow still shows. */}
        {(yellow > 0 || red > 0) && (
          <View style={[styles.bubble, styles.bubbleWide, { right: size - 8, top: size * 0.38 }]} testID={testID ? `${testID}-cards` : undefined}>
            <View style={{ width: yellow > 0 && red > 0 ? icon + 4 : icon - 1, height: icon, justifyContent: "center" }}>
              {yellow > 0 && (
                <MaterialCommunityIcons name="card" size={icon - 1} color="#facc15" style={[styles.cardIcon, { right: 0 }]} />
              )}
              {red > 0 && (
                <MaterialCommunityIcons name="card" size={icon - 1} color="#ef4444" style={[styles.cardIcon, { left: 0 }]} />
              )}
            </View>
            {yellow > 0 && <Text style={styles.bubbleCount}>{yellow}</Text>}
            {red > 0 && <Text style={[styles.bubbleCount, yellow > 0 && { color: "#dc2626", marginLeft: 2 }]}>{red}</Text>}
          </View>
        )}

        {/* Man of the match — top left (where the sim shows sub minutes) */}
        {motm > 0 && (
          <Bubble style={[styles.posTopLeft, { right: size * 0.7 }]} count={motm}>
            <Ionicons name="star" size={icon - 2} color="#E0A800" />
          </Bubble>
        )}

        {flag ? (
          <View style={[styles.flag, { left: motm > 0 ? size * 0.3 : -3 }]}>
            <Ionicons name={flag} size={10} color={flagColor} />
          </View>
        ) : null}
      </View>

      <View style={styles.metaRow}>
        <Text style={styles.lastName} numberOfLines={1}>
          {surname}
        </Text>
      </View>
      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = trackStyles({
  pitchContainer: { position: "relative", overflow: "hidden", backgroundColor: "#1a5c2a" },
  pitchMarkings: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  pitchHalfwayLine: { position: "absolute", top: "50%", left: 0, right: 0, height: 1.5, backgroundColor: "rgba(255,255,255,0.3)" },
  pitchCenterCircle: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
    transform: [{ translateX: -30 }, { translateY: -30 }],
  },
  pitchPenaltyArea: { position: "absolute", left: "20%", width: "60%", height: "18%", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.3)" },
  pitchGoalArea: { position: "absolute", left: "35%", width: "30%", height: "8%", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.3)" },
  pitchPlayersOverlay: { ...StyleSheet.absoluteFillObject, flexDirection: "column" },
  pitchGridRow: { flex: 1, flexDirection: "row" },
  pitchGridCell: { flex: 1, alignItems: "center", justifyContent: "center" },

  tileWrap: { alignItems: "center" },
  emptyFace: { borderWidth: 1.5, borderColor: theme.colors.cardBorder, backgroundColor: theme.colors.surface, alignItems: "center", justifyContent: "center" },
  emptyText: { fontSize: 12, fontWeight: "800", color: theme.colors.textTertiary },
  ratingBadge: {
    position: "absolute",
    top: -3,
    right: -9,
    borderRadius: 5,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
    minWidth: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingText: { fontSize: 9, fontWeight: "800" },
  bubble: {
    position: "absolute",
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  bubbleWide: { paddingHorizontal: 3, gap: 1 },
  bubbleCount: { fontSize: 9, fontWeight: "900", color: "#000", includeFontPadding: false },
  posBottomRight: { bottom: -3 },
  posBottomLeft: { bottom: -3 },
  posTopLeft: { top: -2 },
  cardIcon: { position: "absolute", top: 0, transform: [{ rotate: "90deg" }] },
  flag: { position: "absolute", top: -3, width: 16, height: 16, borderRadius: 8, backgroundColor: "rgba(17,17,17,0.85)", alignItems: "center", justifyContent: "center" },
  metaRow: { marginTop: 3, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, maxWidth: "100%" },
  // (on the pitch: white in both modes)
  lastName: { fontSize: 10, fontWeight: "600", lineHeight: 12, color: "#FFFFFF", textAlign: "center", maxWidth: 76 },
  subtitle: { fontSize: 9, fontWeight: "800", lineHeight: 11, color: "rgba(255,255,255,0.7)", letterSpacing: 0.4, textAlign: "center", marginTop: 1 },
});
