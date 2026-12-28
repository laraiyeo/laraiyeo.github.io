import React, { useState, useEffect, useCallback, useSyncExternalStore, memo } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  Image,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { Ionicons } from "@expo/vector-icons";
import { faceSeed, onFaces } from "./face/traits";
import { theme, commonStyles } from "../styles/theme";
import {
  getCachedFaceUri,
  getCachedFaceUriSync,
  logoKey,
  prefetchFaces,
} from "../utils/imageCache";
import GeneratedFace from "./GeneratedFace";
import GeneratedCrest from "./GeneratedCrest";
import { flagEmoji } from "../utils/flags";

// ─── Bubble Section Header (top5 style) ───
export const SectionBubble = ({ title, style }) => (
  <View style={[commonStyles.sectionBubble, style]}>
    <Text style={commonStyles.sectionBubbleText}>{title}</Text>
  </View>
);

// ─── Enhanced Card Component ───
export const Card = ({ children, style, ...props }) => (
  <View style={[commonStyles.card, style]} {...props}>
    {children}
  </View>
);

// ─── Bubble Component (top5 pattern) ───
export const Bubble = ({ children, style, ...props }) => (
  <View style={[commonStyles.bubble, style]} {...props}>
    {children}
  </View>
);

// ─── Enhanced Button Component ───
export const Button = ({
  title,
  onPress,
  variant = "primary",
  size = "medium",
  disabled = false,
  style,
  textStyle,
  icon,
  ...props
}) => {
  const getButtonStyle = () => {
    const baseStyle =
      variant === "secondary"
        ? commonStyles.buttonSecondary
        : commonStyles.button;
    const sizeStyle =
      size === "small" ? { paddingVertical: 8, paddingHorizontal: 16 } : {};
    const disabledStyle = disabled ? { opacity: 0.6 } : {};
    return [baseStyle, sizeStyle, disabledStyle, style];
  };
  const getTextStyle = () => {
    const baseColor = theme.colors.textPrimary;
    return [{ ...theme.typography.button, color: baseColor }, textStyle];
  };
  return (
    <TouchableOpacity
      style={getButtonStyle()}
      onPress={onPress}
      disabled={disabled}
      {...props}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {icon && (
          <Ionicons name={icon} size={16} color={theme.colors.textPrimary} />
        )}
        <Text style={getTextStyle()}>{title}</Text>
      </View>
    </TouchableOpacity>
  );
};

// ─── Stat Card Component ───
export const StatCard = ({ label, value, change, color, style }) => (
  <View style={[commonStyles.statCard, style]}>
    <Text
      style={[
        theme.typography.statValue,
        { color: color || theme.colors.accent },
      ]}
    >
      {value}
    </Text>
    <Text
      style={[
        theme.typography.caption,
        { textAlign: "center", marginTop: 4, fontSize: 11 },
      ]}
    >
      {label}
    </Text>
    {change !== undefined && (
      <Text
        style={[
          theme.typography.tiny,
          {
            color: change >= 0 ? theme.colors.success : theme.colors.error,
            marginTop: 2,
          },
        ]}
      >
        {change >= 0 ? `+${change}` : change}
      </Text>
    )}
  </View>
);

// ─── Chip Component ───
export const Chip = ({ label, active, onPress, style, color }) => (
  <TouchableOpacity
    style={[
      commonStyles.chip,
      active && commonStyles.activeChip,
      color && {
        backgroundColor: color + "22",
        borderColor: color,
        borderWidth: 1,
      },
      style,
    ]}
    onPress={onPress}
  >
    <Text
      style={[
        { fontSize: 13, fontWeight: "600" },
        {
          color: active
            ? theme.colors.textPrimary
            : color || theme.colors.textSecondary,
        },
      ]}
    >
      {label}
    </Text>
  </TouchableOpacity>
);

// ─── Tab Bar (top5 style) ───
export const Top5TabBar = ({ tabs, activeTab, onTabChange, style }) => (
  <View style={[tStyles.tabBarWrapper, style]}>
    {tabs.map((tab) => (
      <TouchableOpacity
        key={tab}
        style={[
          tStyles.tabBarButton,
          activeTab === tab && tStyles.tabBarButtonActive,
        ]}
        onPress={() => onTabChange(tab)}
        activeOpacity={0.7}
      >
        <Text
          style={[
            tStyles.tabBarLabel,
            {
              color:
                activeTab === tab
                  ? theme.colors.accent
                  : theme.colors.textSecondary,
              fontWeight: activeTab === tab ? "700" : "400",
            },
          ]}
        >
          {tab}
        </Text>
      </TouchableOpacity>
    ))}
  </View>
);

const tStyles = trackStyles({
  tabBarWrapper: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.cardBorder,
    backgroundColor: theme.colors.secondary,
  },
  tabBarButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabBarButtonActive: {
    borderBottomColor: theme.colors.accent,
  },
  tabBarLabel: {
    fontSize: 13,
    fontWeight: "600",
    textTransform: "capitalize",
  },
});

// ─── Header Component ───
export const Header = ({ title, subtitle, rightComponent, style }) => (
  <View style={[commonStyles.headerCard, style]}>
    <View style={styles.headerContent}>
      <View style={styles.headerText}>
        <Text style={theme.typography.h1}>{title}</Text>
        {subtitle && (
          <Text style={[theme.typography.body, { marginTop: 4 }]}>
            {subtitle}
          </Text>
        )}
      </View>
      {rightComponent && (
        <View style={styles.headerRight}>{rightComponent}</View>
      )}
    </View>
  </View>
);

// ─── Progress Bar ───
export const ProgressBar = ({
  progress,
  color = theme.colors.accent,
  height = 4,
  style,
}) => (
  <View style={[styles.progressBackground, { height }, style]}>
    <View
      style={[
        styles.progressFill,
        {
          width: `${Math.max(0, Math.min(100, progress))}%`,
          backgroundColor: color,
          height,
        },
      ]}
    />
  </View>
);

// ─── Player Rating Badge ───
export const PlayerRating = ({ rating, size = "medium" }) => {
  const rColor = theme.getRatingColor
    ? theme.getRatingColor(rating)
    : rating >= 80
      ? theme.colors.success
      : rating >= 70
        ? theme.colors.warning
        : theme.colors.error;
  const s = size === "small" ? 24 : size === "large" ? 36 : 30;
  const fs = size === "small" ? 12 : size === "large" ? 16 : 14;
  return (
    <View
      style={[
        styles.ratingBadge,
        { width: s, height: s, backgroundColor: rColor },
      ]}
    >
      <Text style={{ fontSize: fs, fontWeight: "800", color: "#fff" }}>
        {rating}
      </Text>
    </View>
  );
};

// ─── Player Face ───
// Every player is drawn with a deterministic generated portrait (seeded by
// id/name); real face photos are intentionally never shown.
//
// Props:
//   name     – player name (seed fallback / initials)
//   faceUrl  – ignored (kept for call-site compatibility)
//   playerId – unique id used as the portrait seed
//   size     – diameter in dp (default 40)
//   color    – background / border color override
//   style    – extra container style
//   children – optional overlay (e.g. OVR badge)
// Memoised: faces and badges sit in long lists (squad, table, market) whose
// parents re-render on every game-state change; their props are primitives.
export const PlayerFace = memo(function PlayerFace({
  name,
  playerId,
  size = 40,
  color,
  style,
  children,
}) {
  const face = () => faceSeed(playerId || name);
  const seed = useSyncExternalStore(onFaces, face, face); // (a player career's look can change)
  const initials = (name || "")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const containerStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: color || theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: color || theme.colors.cardBorder,
    overflow: "hidden",
  };

  return (
    <View style={[containerStyle, style]}>
      {playerId || name ? (
        <GeneratedFace seed={seed} size={size} />
      ) : (
        <Text
          style={{
            fontSize: size * 0.35,
            fontWeight: "800",
            color: theme.colors.textPrimary,
          }}
        >
          {initials}
        </Text>
      )}
      {children}
    </View>
  );
});

// Keep backward-compatible alias
export const PlayerAvatar = PlayerFace;

// ─── Team Badge (logo with initials fallback) ───
// Shows team logo from URL, or falls back to initials.
// Uses team color for border/background tinting.
//
// Props:
//   teamName    – full team name (for initials fallback)
//   teamColor   – hex color for tinting
//   logoUrl     – remote URL for team logo
//   size        – diameter in dp (default 40)
//   style       – extra container style
//   children    – optional overlay
export const TeamBadge = memo(function TeamBadge({
  teamName,
  teamColor,
  logoUrl,
  size = 40,
  style,
  children,
  nation,
}) {
  // A national side (summer tournaments) shows its flag, not a generated
  // crest: `nation` when given, else a team named after a country with no logo
  const flag = nation ? flagEmoji(nation) : !logoUrl ? flagEmoji(teamName) : "";
  // Initialize from memory cache so already-cached logos render immediately (no initials flash)
  const [localUri, setLocalUri] = useState(() => {
    if (!logoUrl || !teamName) return null;
    const key = logoKey(teamName, logoUrl);
    return getCachedFaceUriSync(logoUrl, key) || null;
  });

  useEffect(() => {
    if (!logoUrl) {
      // Logo removed (e.g. back to a designed badge): drop the old image
      setLocalUri(null);
      return;
    }
    const key = logoKey(teamName, logoUrl);
    let live = true;
    const cached = getCachedFaceUri(logoUrl, key, (uri) => live && setLocalUri(uri));
    setLocalUri(cached || null);
    return () => {
      live = false;
    };
  }, [logoUrl, teamName]);

  const initials = (teamName || "")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 3);

  const bg = teamColor ? teamColor + "22" : theme.colors.surface;
  const border = teamColor || theme.colors.cardBorder;

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        },
        style,
      ]}
    >
      {flag ? (
        <View
          testID="team-flag"
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: teamColor ? teamColor + "22" : theme.colors.surface,
          }}
        >
          <Text style={{ fontSize: Math.round(size * 0.62), lineHeight: Math.round(size * 0.8), textAlign: "center" }}>{flag}</Text>
        </View>
      ) : localUri ? (
        <Image
          source={{ uri: localUri }}
          style={{
            width: size * 0.75,
            height: size * 0.75,
          }}
          resizeMode="contain"
        />
      ) : teamName ? (
        <GeneratedCrest name={teamName} color={teamColor} size={size * 0.86} />
      ) : (
        <Text
          style={{
            fontSize: size * 0.28,
            fontWeight: "800",
            color: theme.colors.textPrimary,
          }}
        >
          {initials}
        </Text>
      )}
      {children}
    </View>
  );
});

// ─── Stat Row ───
export const StatRow = ({
  label,
  homeValue,
  awayValue,
  isPercentage = false,
}) => {
  const total = (homeValue || 0) + (awayValue || 0);
  const homeP = total > 0 ? (homeValue / total) * 100 : 50;
  return (
    <View style={styles.statRowContainer}>
      <Text style={[styles.statRowValue, { textAlign: "right" }]}>
        {homeValue ?? "-"}
      </Text>
      <View style={styles.statBarContainer}>
        <View style={[styles.statBarLeft, { width: `${homeP}%` }]} />
        <View style={[styles.statBarRight, { width: `${100 - homeP}%` }]} />
      </View>
      <Text style={styles.statRowLabel}>{label}</Text>
      <View style={styles.statBarContainer}>
        <View style={[styles.statBarLeft2, { width: `${100 - homeP}%` }]} />
        <View style={[styles.statBarRight2, { width: `${homeP}%` }]} />
      </View>
      <Text style={[styles.statRowValue, { textAlign: "left" }]}>
        {awayValue ?? "-"}
      </Text>
    </View>
  );
};

const styles = trackStyles({
  headerContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  headerText: { flex: 1 },
  headerRight: { marginLeft: theme.spacing.md },
  progressBackground: {
    backgroundColor: theme.colors.surface,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: { borderRadius: 2 },
  ratingBadge: {
    borderRadius: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  statRowContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    gap: 8,
  },
  statRowValue: {
    width: 36,
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  statRowLabel: {
    width: 80,
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.textSecondary,
    textAlign: "center",
  },
  statBarContainer: {
    flex: 1,
    height: 4,
    flexDirection: "row",
    borderRadius: 2,
    overflow: "hidden",
  },
  statBarLeft: { backgroundColor: theme.colors.accent, height: "100%" },
  statBarRight: { backgroundColor: theme.colors.surface, height: "100%" },
  statBarLeft2: { backgroundColor: theme.colors.surface, height: "100%" },
  statBarRight2: { backgroundColor: theme.colors.accent, height: "100%" },
});
