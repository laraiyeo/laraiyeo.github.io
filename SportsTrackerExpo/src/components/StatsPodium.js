import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";

const GOLD = "#FFD700";
const SILVER = "#C0C0C0";
const BRONZE = "#CD7F32";

const BAR_HEIGHTS = { 1: 100, 2: 70, 3: 55 };
const BAR_COLORS = { 1: GOLD, 2: SILVER, 3: BRONZE };

// Some feeds return `{ imperial, metric }` objects instead of scalars.
const toDisplayValue = (value) => {
  if (value == null) return "-";
  if (typeof value === "object") {
    if (Number.isFinite(Number(value.metric))) return String(value.metric);
    if (Number.isFinite(Number(value.imperial))) return String(value.imperial);
    return "-";
  }
  return String(value);
};

/**
 * StatsPodium – top-3 leader podium shared by the NHL / NFL / MLB stats screens.
 *
 * Renders 2nd (left), 1st (center), 3rd (right) with a headshot (or team logo),
 * a name, a medal-coloured bar carrying the stat value, and a rank badge.
 *
 * `leaders` items must provide: `name`, `value`, and optionally `imageUrl`,
 * `teamLogoUrl`, `teamColor`, and `onPress`.
 */
const StatsPodium = ({ leaders = [], theme }) => {
  const podium = leaders.slice(0, 3);
  if (podium.length === 0) return null;

  // Arrange as 2nd (left), 1st (center), 3rd (right).
  const ordered = [podium[1], podium[0], podium[2]].filter(Boolean);

  return (
    <View style={styles.podiumContainer}>
      {ordered.map((leader) => {
        const rank = podium.indexOf(leader) + 1;
        const isFirst = rank === 1;
        const barColor = BAR_COLORS[rank] || BRONZE;
        const teamColor = leader?.teamColor || "#888888";

        return (
          <TouchableOpacity
            key={`podium-${rank}-${leader?.id ?? leader?.name ?? ""}`}
            style={styles.podiumPlayer}
            onPress={leader?.onPress}
            activeOpacity={leader?.onPress ? 0.7 : 1}
            disabled={!leader?.onPress}
          >
            <View style={styles.podiumHeadshotContainer}>
              {leader?.imageUrl ? (
                <Image
                  cachePolicy="memory-disk"
                  source={{ uri: leader.imageUrl }}
                  style={[
                    styles.podiumHeadshot,
                    { borderColor: teamColor },
                    isFirst && styles.podiumHeadshotFirst,
                  ]}
                />
              ) : null}

              {leader?.teamLogoUrl ? (
                <Image
                  cachePolicy="memory-disk"
                  source={{ uri: leader.teamLogoUrl }}
                  style={[
                    leader?.imageUrl
                      ? styles.podiumLogoOverlay
                      : styles.podiumTeamLogo,
                    { borderColor: teamColor },
                    isFirst &&
                      (leader?.imageUrl
                        ? styles.podiumLogoOverlayFirst
                        : styles.podiumTeamLogoFirst),
                  ]}
                />
              ) : null}
            </View>

            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[
                styles.podiumName,
                { color: theme?.text || "#FFFFFF" },
                isFirst && styles.podiumNameFirst,
              ]}
            >
              {leader?.name || "-"}
            </Text>

            <View
              style={[
                styles.podiumBar,
                { height: BAR_HEIGHTS[rank], backgroundColor: barColor },
                isFirst && styles.podiumBarFirst,
              ]}
            >
              <Text
                allowFontScaling={false}
                style={[
                  styles.podiumBarValue,
                  isFirst && styles.podiumBarValueFirst,
                ]}
              >
                {toDisplayValue(leader?.value)}
              </Text>
            </View>

            <View style={[styles.podiumRankBadge, { backgroundColor: barColor }]}>
              <Text allowFontScaling={false} style={styles.podiumRankText}>
                {rank}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  podiumContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "flex-end",
    paddingTop: 8,
    paddingBottom: 4,
  },
  podiumPlayer: {
    alignItems: "center",
    marginHorizontal: 6,
    flex: 1,
    maxWidth: 110,
  },
  podiumHeadshotContainer: {
    position: "relative",
    marginBottom: 6,
  },
  podiumHeadshot: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
  },
  podiumHeadshotFirst: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
  },
  podiumTeamLogo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
  },
  podiumTeamLogoFirst: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
  },
  podiumLogoOverlay: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    backgroundColor: "#ffffff42",
  },
  podiumLogoOverlayFirst: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  podiumName: {
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 6,
    maxWidth: 100,
  },
  podiumNameFirst: {
    fontSize: 13,
    fontWeight: "700",
  },
  podiumBar: {
    width: "100%",
    borderRadius: 6,
    justifyContent: "center",
    alignItems: "center",
    minHeight: 36,
  },
  podiumBarFirst: {
    borderRadius: 8,
  },
  podiumBarValue: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333",
  },
  podiumBarValueFirst: {
    fontSize: 20,
    color: "#5a4a00",
  },
  podiumRankBadge: {
    marginTop: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  podiumRankText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#fff",
  },
});

export default StatsPodium;
