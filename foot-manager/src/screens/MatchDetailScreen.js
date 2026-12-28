import React, {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
} from "react";
import { useScreenSize, useHeaderEdge } from "../utils/useScreenSize";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Alert,
  Modal,
  Image,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import {
  Ionicons,
  MaterialCommunityIcons,
  FontAwesome6,
} from "@expo/vector-icons";
import { conditionsLabel } from "../utils/matchConditions";
import { isNeutral, neutralVenue } from "../utils/venues";
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Circle,
  Path,
  Line,
  Text as SvgText,
} from "react-native-svg";
import { useGame } from "../context/GameContext";
import { gameActions, calculateTrustChange } from "../utils/gameState";
import {
  simulateWeekMatches,
  updateLeagueTable,
  processAIMatchStats,
  generateTOTW,
} from "../utils/matchSimulation";
import { theme } from "../styles/theme";
import CompetitionLogo from "../components/CompetitionLogo";
import { PlayerFace, TeamBadge } from "../components/UI";
import MatchPitchView from "../components/MatchPitchView";
import { updatePlayerBadges } from "../utils/badgeSystem";
import { getMatchLineup } from "../engine/liveMatchEngine";
import { goalMinuteText, penaltyTag, isPenaltyGoal } from "../engine/matchEvents";
import { buildMomentum } from "../engine/momentum";
import { getFormationSlots, positionRating } from "../utils/formations";

import { teamById } from "../utils/teamLookup";
import { resolveMatchKits } from "../utils/kits";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ModalSides from "../components/ModalSides";
import { lastName } from "../utils/playerName";
const TABS = ["Main", "Commentary", "Stats"];

// ─── Formations (shared with TeamScreen) ──────────────────────────────────────
const FORMATIONS = {
  "3-3-4": {
    name: "3-3-4",
    type: "Offensive",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "CB1", x: 25, y: 75, position: "DEF" },
      { id: "CB2", x: 50, y: 75, position: "DEF" },
      { id: "CB3", x: 75, y: 75, position: "DEF" },
      { id: "CM1", x: 25, y: 50, position: "MID" },
      { id: "CM2", x: 50, y: 50, position: "MID" },
      { id: "CM3", x: 75, y: 50, position: "MID" },
      { id: "LF", x: 20, y: 25, position: "FWD" },
      { id: "CF1", x: 40, y: 20, position: "FWD" },
      { id: "CF2", x: 60, y: 20, position: "FWD" },
      { id: "RF", x: 80, y: 25, position: "FWD" },
    ],
  },
  "3-4-3": {
    name: "3-4-3",
    type: "Offensive",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "CB1", x: 25, y: 75, position: "DEF" },
      { id: "CB2", x: 50, y: 75, position: "DEF" },
      { id: "CB3", x: 75, y: 75, position: "DEF" },
      { id: "LM", x: 15, y: 50, position: "MID" },
      { id: "CM1", x: 40, y: 55, position: "MID" },
      { id: "CM2", x: 60, y: 55, position: "MID" },
      { id: "RM", x: 85, y: 50, position: "MID" },
      { id: "LW", x: 20, y: 25, position: "FWD" },
      { id: "CF", x: 50, y: 20, position: "FWD" },
      { id: "RW", x: 80, y: 25, position: "FWD" },
    ],
  },
  "3-5-2": {
    name: "3-5-2",
    type: "Balanced",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "CB1", x: 25, y: 75, position: "DEF" },
      { id: "CB2", x: 50, y: 75, position: "DEF" },
      { id: "CB3", x: 75, y: 75, position: "DEF" },
      { id: "LWB", x: 15, y: 55, position: "MID" },
      { id: "CM1", x: 35, y: 50, position: "MID" },
      { id: "CM2", x: 50, y: 45, position: "MID" },
      { id: "CM3", x: 65, y: 50, position: "MID" },
      { id: "RWB", x: 85, y: 55, position: "MID" },
      { id: "ST1", x: 40, y: 20, position: "FWD" },
      { id: "ST2", x: 60, y: 20, position: "FWD" },
    ],
  },
  "4-3-3": {
    name: "4-3-3",
    type: "Balanced",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "LB", x: 20, y: 75, position: "DEF" },
      { id: "CB1", x: 40, y: 75, position: "DEF" },
      { id: "CB2", x: 60, y: 75, position: "DEF" },
      { id: "RB", x: 80, y: 75, position: "DEF" },
      { id: "CM1", x: 30, y: 50, position: "MID" },
      { id: "CM2", x: 50, y: 55, position: "MID" },
      { id: "CM3", x: 70, y: 50, position: "MID" },
      { id: "LW", x: 20, y: 25, position: "FWD" },
      { id: "CF", x: 50, y: 20, position: "FWD" },
      { id: "RW", x: 80, y: 25, position: "FWD" },
    ],
  },
  "4-4-2": {
    name: "4-4-2",
    type: "Balanced",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "LB", x: 20, y: 75, position: "DEF" },
      { id: "CB1", x: 40, y: 75, position: "DEF" },
      { id: "CB2", x: 60, y: 75, position: "DEF" },
      { id: "RB", x: 80, y: 75, position: "DEF" },
      { id: "LM", x: 20, y: 50, position: "MID" },
      { id: "CM1", x: 40, y: 55, position: "MID" },
      { id: "CM2", x: 60, y: 55, position: "MID" },
      { id: "RM", x: 80, y: 50, position: "MID" },
      { id: "ST1", x: 40, y: 20, position: "FWD" },
      { id: "ST2", x: 60, y: 20, position: "FWD" },
    ],
  },
  "4-5-1": {
    name: "4-5-1",
    type: "Defensive",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "LB", x: 20, y: 75, position: "DEF" },
      { id: "CB1", x: 40, y: 75, position: "DEF" },
      { id: "CB2", x: 60, y: 75, position: "DEF" },
      { id: "RB", x: 80, y: 75, position: "DEF" },
      { id: "LM", x: 15, y: 50, position: "MID" },
      { id: "CM1", x: 35, y: 55, position: "MID" },
      { id: "CM2", x: 50, y: 50, position: "MID" },
      { id: "CM3", x: 65, y: 55, position: "MID" },
      { id: "RM", x: 85, y: 50, position: "MID" },
      { id: "ST", x: 50, y: 20, position: "FWD" },
    ],
  },
  "5-3-2": {
    name: "5-3-2",
    type: "Defensive",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "LWB", x: 15, y: 70, position: "DEF" },
      { id: "CB1", x: 30, y: 75, position: "DEF" },
      { id: "CB2", x: 50, y: 75, position: "DEF" },
      { id: "CB3", x: 70, y: 75, position: "DEF" },
      { id: "RWB", x: 85, y: 70, position: "DEF" },
      { id: "CM1", x: 35, y: 50, position: "MID" },
      { id: "CM2", x: 50, y: 45, position: "MID" },
      { id: "CM3", x: 65, y: 50, position: "MID" },
      { id: "ST1", x: 40, y: 20, position: "FWD" },
      { id: "ST2", x: 60, y: 20, position: "FWD" },
    ],
  },
  "5-4-1": {
    name: "5-4-1",
    type: "Defensive",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "LWB", x: 15, y: 70, position: "DEF" },
      { id: "CB1", x: 30, y: 75, position: "DEF" },
      { id: "CB2", x: 50, y: 75, position: "DEF" },
      { id: "CB3", x: 70, y: 75, position: "DEF" },
      { id: "RWB", x: 85, y: 70, position: "DEF" },
      { id: "LM", x: 25, y: 45, position: "MID" },
      { id: "CM1", x: 42, y: 50, position: "MID" },
      { id: "CM2", x: 58, y: 50, position: "MID" },
      { id: "RM", x: 75, y: 45, position: "MID" },
      { id: "ST", x: 50, y: 20, position: "FWD" },
    ],
  },
  "5-2-3": {
    name: "5-2-3",
    type: "Defensive",
    positions: [
      { id: "GK", x: 50, y: 90, position: "GK" },
      { id: "LWB", x: 15, y: 70, position: "DEF" },
      { id: "CB1", x: 30, y: 75, position: "DEF" },
      { id: "CB2", x: 50, y: 75, position: "DEF" },
      { id: "CB3", x: 70, y: 75, position: "DEF" },
      { id: "RWB", x: 85, y: 70, position: "DEF" },
      { id: "CM1", x: 40, y: 50, position: "MID" },
      { id: "CM2", x: 60, y: 50, position: "MID" },
      { id: "LW", x: 25, y: 25, position: "FWD" },
      { id: "CF", x: 50, y: 20, position: "FWD" },
      { id: "RW", x: 75, y: 25, position: "FWD" },
    ],
  },
};

// ─── Color Helpers ────────────────────────────────────────────────────────────
function getTextOnColor(hex) {
  if (!hex) return "#FFF";
  const c = hex.replace("#", "");
  if (c.length < 6) return "#FFF";
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5
    ? "#000000"
    : "#FFFFFF";
}

function areColorsSimilar(colorA, colorB) {
  if (!colorA || !colorB) return false;
  const a = colorA.replace("#", "");
  const b = colorB.replace("#", "");
  if (a.length < 6 || b.length < 6) return false;
  const ar = parseInt(a.slice(0, 2), 16),
    ag = parseInt(a.slice(2, 4), 16),
    ab = parseInt(a.slice(4, 6), 16);
  const br = parseInt(b.slice(0, 2), 16),
    bg = parseInt(b.slice(2, 4), 16),
    bb = parseInt(b.slice(4, 6), 16);
  const dr = ar - br,
    dg = ag - bg,
    dab = ab - bb;
  return Math.sqrt(dr * dr + dg * dg + dab * dab) <= 60;
}

function resolveMatchColors({
  homePrimary,
  homeSecondary,
  awayPrimary,
  awaySecondary,
  homeFallback,
  awayFallback,
}) {
  const homeColor = homePrimary || homeSecondary || homeFallback;
  const awayColor = awayPrimary || awaySecondary || awayFallback;
  if (!areColorsSimilar(homePrimary, awayPrimary))
    return { homeColor, awayColor };
  if (!areColorsSimilar(homePrimary, awaySecondary))
    return { homeColor, awayColor: awaySecondary || awayColor };
  return {
    homeColor: homeSecondary || homeColor,
    awayColor: awaySecondary || awayColor,
  };
}

function getRatingColor(r) {
  if (r <= 6.0) return "#ef4444";
  if (r <= 7.0) return "#f59e0b";
  if (r <= 8.0) return "#22c55e";
  return "#8b5cf6";
}

function ratingBgText(hex) {
  if (!hex) return "#FFF";
  const c = hex.replace("#", "");
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5 ? "#000" : "#FFF";
}

// ─── Gradient Components ──────────────────────────────────────────────────────
function HeaderGradient({ homeColor, awayColor, headerWidth, headerHeight }) {
  const SCREEN_WIDTH = useScreenSize().width;
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          width: headerWidth || SCREEN_WIDTH,
          height: headerHeight || 400,
        },
      ]}
      pointerEvents="none"
    >
      <Svg
        width={headerWidth || SCREEN_WIDTH}
        height={headerHeight || 400}
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id="sGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop
              offset="0%"
              stopColor={homeColor || "#888"}
              stopOpacity="0.30"
            />
            <Stop
              offset="40%"
              stopColor={theme.colors.secondary}
              stopOpacity="0"
            />
            <Stop
              offset="60%"
              stopColor={theme.colors.secondary}
              stopOpacity="0"
            />
            <Stop
              offset="100%"
              stopColor={awayColor || "#888"}
              stopOpacity="0.30"
            />
          </LinearGradient>
        </Defs>
        <Rect
          width={headerWidth || SCREEN_WIDTH}
          height={headerHeight || 400}
          fill="url(#sGrad)"
        />
      </Svg>
    </View>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────
function StatusBadge({ isLive, isFinished, minute }) {
  if (isLive) {
    return (
      <View style={{ alignItems: "center" }}>
        <Text
          style={[styles.statusMain, { color: theme.colors.live || "#e03131" }]}
        >
          LIVE {minute}'
        </Text>
      </View>
    );
  }
  if (isFinished) {
    return (
      <View style={{ alignItems: "center" }}>
        <Text
          style={[styles.statusMain, { color: theme.colors.textSecondary }]}
        >
          FT
        </Text>
      </View>
    );
  }
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={[styles.statusMain, { color: theme.colors.text }]}>VS</Text>
    </View>
  );
}

// ─── Team Side ────────────────────────────────────────────────────────────────
function TeamSide({
  team,
  score,
  isWinner,
  draw,
  isFinished,
  isLive,
  side,
  teamColor,
  scoreOpacity,
}) {
  const scoreNode =
    (isLive || isFinished) && score != null ? (
      <Animated.Text
        style={[
          styles.teamScore,
          {
            color:
              isFinished && draw
                ? theme.colors.textPrimary
                : isWinner
                  ? theme.colors.textPrimary
                  : theme.colors.textTertiary,
            fontWeight: isWinner ? "800" : "400",
            opacity: scoreOpacity ?? 1,
          },
        ]}
      >
        {score}
      </Animated.Text>
    ) : null;

  const logoNode = (
    <TeamBadge
      teamName={team?.displayName || team?.name}
      teamColor={teamColor}
      logoUrl={team?.teamLogoUrl}
      size={56}
      style={styles.teamLogo}
    />
  );

  return (
    <View style={styles.teamSide}>
      <View style={side === "home" ? styles.logoScoreRow : styles.scoreLogo}>
        {side === "home" ? (
          <>
            {logoNode}
            {scoreNode}
          </>
        ) : (
          <>
            {scoreNode}
            {logoNode}
          </>
        )}
      </View>
      <Text
        style={[
          styles.teamName,
          {
            textAlign: "center",
            color:
              isFinished && draw
                ? theme.colors.textPrimary
                : isFinished
                  ? isWinner
                    ? theme.colors.textPrimary
                    : theme.colors.textTertiary
                  : theme.colors.textPrimary,
          },
        ]}
        numberOfLines={2}
      >
        {team?.name || "\u2014"}
      </Text>
    </View>
  );
}

// ─── Event Icon ───────────────────────────────────────────────────────────────
function EventIcon({ type, size = 16 }) {
  const iconMap = {
    goal: { lib: "FontAwesome6", name: "soccer-ball", color: "#22c55e" },
    yellow_card: {
      lib: "MaterialCommunity",
      name: "card",
      color: "#facc15",
      rotate: "90deg",
    },
    red_card: {
      lib: "MaterialCommunity",
      name: "card",
      color: "#ef4444",
      rotate: "90deg",
    },
    substitution: {
      lib: "FontAwesome6",
      name: "circle-arrow-left",
      color: "#58a6ff",
    },
    shot_on_target: {
      lib: "MaterialCommunity",
      name: "close-circle",
      color: "#58a6ff",
    },
    shot_off_target: {
      lib: "MaterialCommunity",
      name: "close-circle",
      color: "#484f58",
    },
    blocked_shot: { lib: "Ionicons", name: "shield", color: "#8b949e" },
    corner: { lib: "Ionicons", name: "flag", color: "#8b949e" },
    free_kick: { lib: "Ionicons", name: "football", color: "#6e7681" },
    foul: { lib: "Ionicons", name: "warning", color: "#f59e0b" },
    throw_in: { lib: "Ionicons", name: "arrow-redo", color: "#484f58" },
    save: { lib: "Ionicons", name: "hand-left", color: "#58a6ff" },
    tactic_change: { lib: "Ionicons", name: "options", color: "#a78bfa" },
    interception: { lib: "Ionicons", name: "git-merge", color: "#8b949e" },
    offside: { lib: "Ionicons", name: "flag", color: "#f59e0b" },
    key_pass: { lib: "Ionicons", name: "arrow-forward", color: "#58a6ff" },
    successful_dribble: { lib: "Ionicons", name: "walk", color: "#22c55e" },
    tackle_won: { lib: "Ionicons", name: "shield-checkmark", color: "#22c55e" },
    clearance: { lib: "Ionicons", name: "arrow-up", color: "#8b949e" },
    aerial_duel_won: {
      lib: "Ionicons",
      name: "arrow-up-circle",
      color: "#22c55e",
    },
    ball_recovery: { lib: "Ionicons", name: "refresh", color: "#58a6ff" },
    foul_won: { lib: "Ionicons", name: "warning", color: "#f59e0b" },
  };
  const icon = iconMap[type] || {
    lib: "Ionicons",
    name: "ellipse",
    color: "#484f58",
  };
  const st = icon.rotate ? { transform: [{ rotate: icon.rotate }] } : undefined;

  if (icon.lib === "MaterialCommunity")
    return (
      <MaterialCommunityIcons
        name={icon.name}
        size={size}
        color={icon.color}
        style={st}
      />
    );
  if (icon.lib === "FontAwesome6")
    return (
      <FontAwesome6
        name={icon.name}
        size={size}
        color={icon.color}
        style={st}
      />
    );
  return <Ionicons name={icon.name} size={size} color={icon.color} />;
}

// ─── Match Rating Utilities (module-level so sim tick + handleFinishMatch share) ──
const EMPTY_TALLY = {
  goals: 0,
  assists: 0,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
  keyPasses: 0,
  successfulDribbles: 0,
  failedDribbles: 0,
  tacklesWon: 0,
  tacklesAttempted: 0,
  clearances: 0,
  blocks: 0,
  aerialDuelsWon: 0,
  aerialDuelsLost: 0,
  ballRecoveries: 0,
  interceptions: 0,
  shotOnTarget: 0,
  shotOffTarget: 0,
  blockedShots: 0,
  fouls: 0,
  foulsWon: 0,
  passesCompleted: 0,
  passesAttempted: 0,
  longBallsCompleted: 0,
  crossesCompleted: 0,
  bigChancesCreated: 0,
  bigChancesMissed: 0,
  errorsLeadingToGoal: 0,
  goalsConceded: 0,
  cleanSheet: 0,
};

const dimRet = (count, fullThreshold, midThreshold) => {
  if (count <= fullThreshold) return count;
  if (count <= midThreshold)
    return fullThreshold + (count - fullThreshold) * 0.75;
  return (
    fullThreshold +
    (midThreshold - fullThreshold) * 0.75 +
    (count - midThreshold) * 0.5
  );
};

const computeMatchRating = (tally, position) => {
  const t = tally || EMPTY_TALLY;
  let r = 6.0;
  const isGK = position === "GK";
  const isDEF = position === "DEF";
  const isMID = position === "MID";
  const isFWD = position === "FWD";

  // === ATTACKING ===
  r += dimRet(t.goals, 2, 4) * 1.1;
  r += dimRet(t.assists, 1, 3) * 0.8;
  r += dimRet(t.shotOnTarget, 3, 6) * 0.08;
  r -= dimRet(t.shotOffTarget, 3, 6) * 0.05;
  r += dimRet(t.blockedShots, 2, 4) * 0.02;
  r += dimRet(t.keyPasses, 3, 6) * 0.1;
  r += dimRet(t.successfulDribbles, 3, 6) * 0.06;
  r -= dimRet(t.failedDribbles || 0, 2, 5) * 0.04;
  r -= (t.bigChancesMissed || 0) * 0.45;
  r += (t.bigChancesCreated || 0) * 0.3;

  // === PASSING ===
  const passAcc =
    t.passesAttempted > 0 ? (t.passesCompleted / t.passesAttempted) * 100 : 0;
  if (passAcc > 92) r += 0.3;
  else if (passAcc >= 88) r += 0.2;
  else if (passAcc >= 82) r += 0.1;
  else if (passAcc >= 70) {
  } // 0
  else if (passAcc >= 60) r -= 0.2;
  else if (t.passesAttempted > 0) r -= 0.4;
  r += dimRet(t.passesCompleted, 30, 60) * 0.004;

  // === DEFENDING ===
  r += dimRet(t.tacklesWon, 3, 6) * 0.1;
  r += dimRet(t.interceptions, 3, 6) * 0.1;
  r += dimRet(t.clearances, 3, 6) * 0.05;
  r += dimRet(t.blockedShots, 2, 4) * 0.1;
  r += dimRet(t.aerialDuelsWon, 3, 6) * 0.05;
  r -= (t.aerialDuelsLost || 0) * 0.03;
  r += dimRet(t.ballRecoveries, 3, 6) * 0.03;

  // === GOALKEEPING ===
  if (isGK) {
    r += dimRet(t.saves, 3, 6) * 0.12;
    r += (t.cleanSheet || 0) * 0.8;
    r -= (t.goalsConceded || 0) * 0.3;
  }

  // === DISCIPLINE ===
  r -= dimRet(t.fouls, 2, 4) * 0.05;
  r += dimRet(t.foulsWon, 2, 4) * 0.05;
  r -= t.yellowCards * 0.3;
  r -= t.redCards * 1.5;

  // === MATCH IMPACT ===
  r += 0.1; // 90 minutes played bonus

  // === POSITION MODIFIERS ===
  if (isFWD) {
    // Goals worth 100%, tackles 70%, clearances 40%
  } else if (isMID) {
    r *= 1.0; // balanced
  } else if (isDEF) {
    r += dimRet(t.tacklesWon, 3, 6) * 0.03;
    r += dimRet(t.clearances, 3, 6) * 0.05;
    r += (t.cleanSheet || 0) * 0.3;
  } else if (isGK) {
    // GK ignores most attacking stats (already handled above)
  }

  return Math.round(Math.max(3.0, Math.min(10.0, r)) * 10) / 10;
};

// Helper to update a live tally field
const bumpTally = (tallies, pid, field, amount = 1) => {
  if (!pid) return;
  if (!tallies[pid]) tallies[pid] = { ...EMPTY_TALLY };
  tallies[pid][field] = (tallies[pid][field] || 0) + amount;
};

// Stamina bar component (matches TeamScreen)
function StaminaBar({ fitness, width = 40 }) {
  const f = fitness ?? 100;
  const color = f > 60 ? "#22c55e" : f > 30 ? "#f59e0b" : "#ef4444";
  return (
    <View
      style={{
        width,
        height: 3,
        backgroundColor: "rgba(255,255,255,0.15)",
        borderRadius: 2,
        marginTop: 2,
      }}
    >
      <View
        style={{
          width: `${f}%`,
          height: 3,
          backgroundColor: color,
          borderRadius: 2,
        }}
      />
    </View>
  );
}

// Get the minute a player was subbed in (null if not subbed in)
function getSubMinute(playerId, playerName, events) {
  const subEvt = (events || []).find(
    (e) =>
      e.type === "substitution" &&
      (e.playerInId === playerId ||
        (e.playerIn && playerName && e.playerIn === playerName)),
  );
  return subEvt?.minute ?? null;
}

// ─── Player Tile (Top5-style pitch display) ───────────────────────────────────
const PlayerTile = React.memo(function PlayerTile({
  onCard = false, // on the bench card rather than the pitch
  player,
  teamColor,
  onPress,
  events = [],
  matchEnergyPercent = null, // stored end-of-match energy % (0-100)
}) {
  if (!player) return null;
  const initial = player.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  const surname = lastName(player.name);

  // Robust event matching: match by ID, name, or sub-out fields
  const playerEvents = events.filter(
    (e) =>
      e.playerId === player.id ||
      (e.player && player.name && e.player === player.name) ||
      e.playerOutId === player.id ||
      (e.playerOut && player.name && e.playerOut === player.name),
  );
  const goals = playerEvents.filter((e) => e.type === "goal").length;
  const assists = events.filter(
    (e) =>
      e.type === "goal" &&
      (e.assistId === player.id ||
        (e.assist && player.name && e.assist === player.name)),
  ).length;
  const yellowCards = playerEvents.filter(
    (e) => e.type === "yellow_card",
  ).length;
  const redCards = playerEvents.filter((e) => e.type === "red_card").length;

  // Diagnostic logging
  if (goals > 0 || assists > 0 || yellowCards > 0 || redCards > 0) {
  }

  const saves = playerEvents.filter((e) => e.type === "save").length;

  const isSubbedOut = playerEvents.some(
    (e) =>
      e.type === "substitution" &&
      (e.playerOut === player.name || e.playerOutId === player.id),
  );
  const isSubbedIn = playerEvents.some(
    (e) =>
      e.type === "substitution" &&
      (e.playerIn === player.name ||
        e.player === player.name ||
        e.playerInId === player.id),
  );
  const subMinute = isSubbedIn
    ? playerEvents.find(
        (e) =>
          e.type === "substitution" &&
          (e.playerIn === player.name ||
            e.player === player.name ||
            e.playerInId === player.id),
      )?.minute
    : null;
  const subOutMinute = isSubbedOut
    ? playerEvents.find(
        (e) =>
          e.type === "substitution" &&
          (e.playerOut === player.name || e.playerOutId === player.id),
      )?.minute
    : null;

  // Use stored match_rating if available, otherwise compute from events
  const storedMatchRating = playerEvents.find(
    (e) =>
      (e.statType === "match_rating" || e.type === "match_rating") &&
      e.rating != null,
  );
  let matchRating;
  if (storedMatchRating && storedMatchRating.rating != null) {
    matchRating = storedMatchRating.rating;
  } else {
    // Fallback: compute from visible events (pre-existing saves without stored ratings)
    const saves = playerEvents.filter((e) => e.type === "save").length;
    const t = {
      goals,
      assists,
      saves,
      yellowCards,
      redCards,
      keyPasses: 0,
      successfulDribbles: 0,
      failedDribbles: 0,
      tacklesWon: 0,
      clearances: 0,
      aerialDuelsWon: 0,
      aerialDuelsLost: 0,
      ballRecoveries: 0,
      interceptions: 0,
      shotOnTarget: playerEvents.filter((e) => e.type === "shot_on_target")
        .length,
      shotOffTarget: playerEvents.filter((e) => e.type === "shot_off_target")
        .length,
      blockedShots: 0,
      fouls: playerEvents.filter((e) => e.type === "foul").length,
      foulsWon: 0,
      passesCompleted: 0,
      passesAttempted: 0,
      bigChancesCreated: 0,
      bigChancesMissed: 0,
      goalsConceded: 0,
      cleanSheet: 0,
    };
    // Simple fallback formula
    let r = 6.0;
    r += t.goals * 1.1 + t.assists * 0.8;
    r += t.shotOnTarget * 0.08 - t.shotOffTarget * 0.05;
    r -= t.yellowCards * 0.3 - t.redCards * 1.5;
    if (player.position === "GK") r += t.saves * 0.12;
    matchRating = Math.round(Math.max(3.0, Math.min(10.0, r)) * 10) / 10;
  }

  // Check if this player actually participated in the match (not just a bench player)
  const hasMatchEvents = playerEvents.some(
    (e) => e.type !== "substitution" && e.type !== "match_rating",
  );
  const isSubbedOn = isSubbedIn;
  const hasStoredMatchRating =
    storedMatchRating && storedMatchRating.rating != null;
  const didPlay = hasMatchEvents || isSubbedOn || hasStoredMatchRating;

  const displayRating = didPlay
    ? (events.length > 0 ? matchRating : player.overall).toFixed(1)
    : null;
  const ovrColor = getRatingColor(
    typeof matchRating === "number" && matchRating <= 10
      ? matchRating
      : player.overall / 10,
  );

  return (
    <TouchableOpacity
      style={styles.playerTileWrap}
      activeOpacity={onPress ? 0.75 : 1}
      disabled={!onPress}
      onPress={() => onPress?.(player)}
    >
      <View style={styles.playerTileCard}>
        <PlayerFace
          name={player.name}
          faceUrl={player.playerFaceUrl}
          playerId={player.id}
          size={55}
          color={(teamColor || theme.colors.accent) + "30"}
          style={styles.playerTileAvatar}
        />

        {/* Rating badge — only for players who actually played */}
        {displayRating != null && (
          <View
            style={[
              styles.playerTileRatingBadge,
              { backgroundColor: ovrColor },
            ]}
          >
            <Text
              style={[
                styles.playerTileRatingText,
                { color: ratingBgText(ovrColor) },
              ]}
            >
              {displayRating}
            </Text>
          </View>
        )}

        {/* Goal icons */}
        {goals > 0 &&
          Array.from({ length: Math.min(goals, 2) }).map((_, idx) => (
            <View
              key={`g${idx}`}
              style={[
                styles.pitchIconBubble,
                styles.pitchIconBottomRight,
                { right: 0 - idx * 8 },
              ]}
            >
              <FontAwesome6 name="soccer-ball" size={12} color="#000" />
            </View>
          ))}
        {goals > 2 && (
          <View
            style={[
              styles.pitchIconBubble,
              styles.pitchIconBottomRight,
              { right: 0 - 2 * 8 },
            ]}
          >
            <Text style={{ fontSize: 8, fontWeight: "700" }}>+{goals - 2}</Text>
          </View>
        )}

        {/* Assist icons */}
        {assists > 0 &&
          Array.from({ length: Math.min(assists, 2) }).map((_, idx) => (
            <View
              key={`a${idx}`}
              style={[
                styles.pitchIconBubble,
                styles.pitchIconBottomLeft,
                { left: 0 - idx * 8 },
              ]}
            >
              <MaterialCommunityIcons
                name="shoe-cleat"
                size={12}
                color="#000"
                style={{ transform: [{ rotate: "-30deg" }] }}
              />
            </View>
          ))}

        {/* Yellow card */}
        {yellowCards > 0 &&
          Array.from({ length: yellowCards }).map((_, idx) => (
            <View
              key={`yc${idx}`}
              style={[
                styles.pitchIconBubble,
                styles.pitchIconMiddleLeft,
                { left: -8 - idx * 8 },
              ]}
            >
              <MaterialCommunityIcons
                name="card"
                size={11}
                color="#facc15"
                style={{ transform: [{ rotate: "90deg" }] }}
              />
            </View>
          ))}

        {/* Red card */}
        {redCards > 0 &&
          Array.from({ length: redCards }).map((_, idx) => (
            <View
              key={`rc${idx}`}
              style={[
                styles.pitchIconBubble,
                styles.pitchIconMiddleLeft,
                { left: -8 - (yellowCards + idx) * 8 },
              ]}
            >
              <MaterialCommunityIcons
                name="card"
                size={11}
                color="#ef4444"
                style={{ transform: [{ rotate: "90deg" }] }}
              />
            </View>
          ))}

        {/* Sub in indicator */}
        {isSubbedIn && subMinute != null && (
          <View style={[styles.pitchIconBubble, styles.pitchIconTopLeft]}>
            <Text
              asWritten
              style={[styles.pitchSubMinuteText, { color: onCard ? theme.colors.textPrimary : "#FFFFFF" }]}
            >
              {subMinute}'
            </Text>
            <MaterialCommunityIcons
              name="arrow-right-bold-circle"
              size={15}
              color="#2a9d4b"
            />
          </View>
        )}

        {/* Sub out indicator */}
        {isSubbedOut && subOutMinute != null && (
          <View style={[styles.pitchIconBubble, styles.pitchIconTopLeft]}>
            <Text
              asWritten
              style={[styles.pitchSubMinuteText, { color: onCard ? theme.colors.textPrimary : "#FFFFFF" }]}
            >
              {subOutMinute}'
            </Text>
            <MaterialCommunityIcons
              name="arrow-left-bold-circle"
              size={15}
              color="#d62828"
            />
          </View>
        )}
      </View>

      <View style={styles.playerTileMetaRow}>
        <Text
          asWritten
          style={[
            styles.playerTileLastName,
            { color: onCard ? theme.colors.textPrimary : "#FFFFFF" }, // (on the pitch: white in both modes)
          ]}
          numberOfLines={1}
        >
          {surname}
        </Text>
      </View>

      <StaminaBar fitness={matchEnergyPercent ?? player.fitness} width={55} />
    </TouchableOpacity>
  );
});

// ─── The XI and bench a team actually used in this match ─────────────────────
/**
 * Live-engine matches store the line-up they kicked off with (slots, formation,
 * bench). Older saves only have starter ids; unplayed or quick-simmed games use
 * the same picker the match engine uses, so the report always shows the XI the
 * manager chose on the tactics board / pre-match screen.
 * @returns {{ formation, entries: [{ slot, player }], bench: Player[] }|null}
 */
// Cached per (team, match) object: re-rendering the report (switching tabs,
// opening a player) no longer re-runs the line-up picker for both sides
// A computer match keeps no team sheet, but it does keep a rating for everyone
// who played: those are the eleven (and the substitutes) that the report shows.
// Picking today's best eleven instead put players on the pitch who never played
// that day, and so had no rating.
function ratedLineup(match, team, byId) {
  const same = (e) => String(e.teamId ?? e.team) === String(team.id);
  const ratings = (match?.events || []).filter((e) => e.type === "match_rating" && e.rating != null && e.playerId && same(e));
  if (ratings.length < 7) return null;
  const cameOn = new Set((match.events || []).filter((e) => e.type === "substitution" && e.playerInId).map((e) => e.playerInId));
  // Somebody who has left the club since still played in this match
  const seen = new Set();
  const people = ratings
    .filter((e) => !seen.has(e.playerId) && seen.add(e.playerId))
    .map((e) => byId.get(e.playerId) || { id: e.playerId, name: e.player || "Unknown player", position: e.position || null, overall: 60, left: true });
  const started = people.filter((p) => !cameOn.has(p.id)).slice(0, 11);
  const formation = match.formations?.[team.id] || team.savedLineup?.formation || team.formation || "4-4-2";
  const open = getFormationSlots(formation).slice();
  const entries = [];
  const place = (p, slot) => {
    open.splice(open.indexOf(slot), 1);
    entries.push({ slot, player: p });
  };
  const lineOf = (slot) => slot.group;
  // Everyone in his own line first, best fitting role first; then the gaps
  let left = [];
  ["GK", "DEF", "MID", "FWD"].forEach((line) => {
    started
      .filter((p) => p.position === line)
      .forEach((p) => {
        const fit = open.filter((s) => lineOf(s) === line).sort((a, b) => positionRating(p, b.role) - positionRating(p, a.role))[0];
        if (fit) place(p, fit);
        else left.push(p);
      });
  });
  left = [...left, ...started.filter((p) => !["GK", "DEF", "MID", "FWD"].includes(p.position))];
  left.forEach((p) => {
    const slot = open.slice().sort((a, b) => Number(lineOf(a) === "GK") - Number(lineOf(b) === "GK"))[0];
    if (slot) place(p, slot);
  });
  const on = new Set(started.map((p) => p.id));
  const subs = people.filter((p) => !on.has(p.id));
  const rest = getMatchLineup(team).bench.filter((p) => !on.has(p.id) && !subs.some((s) => s.id === p.id));
  return { formation, entries, bench: [...subs, ...rest.map((p) => byId.get(p.id) || p)].slice(0, Math.max(9, subs.length)) };
}

const reportLineups = new WeakMap();
const NO_MATCH = {};
function getReportLineup(match, team) {
  if (!team || typeof team !== "object") return null;
  let byMatch = reportLineups.get(team);
  if (!byMatch) reportLineups.set(team, (byMatch = new WeakMap()));
  const key = match && typeof match === "object" ? match : NO_MATCH;
  if (!byMatch.has(key)) byMatch.set(key, computeReportLineup(match, team));
  return byMatch.get(key);
}
function computeReportLineup(match, team) {
  if (!team) return null;
  const byId = new Map((team.players || []).map((p) => [p.id, p]));
  const lu = match?.lineups?.[team.id];
  if (lu && Array.isArray(lu.starters) && lu.starters.length) {
    const formation = lu.formation || team.savedLineup?.formation || team.formation || "4-4-2";
    const slots = getFormationSlots(formation);
    const placed = new Set();
    const entries = slots.map((slot) => ({ slot, player: null }));
    if (Array.isArray(lu.slots) && lu.slots.length) {
      lu.slots.forEach((s) => {
        const e = entries.find((x) => !x.player && x.slot.id === s.slotId);
        const p = byId.get(s.playerId);
        if (e && p && !placed.has(p.id)) {
          e.player = p;
          placed.add(p.id);
        }
      });
    }
    // Starters without a stored slot go into the free slots in kick-off order
    lu.starters.forEach((id) => {
      const p = byId.get(id);
      if (!p || placed.has(id)) return;
      const e = entries.find((x) => !x.player);
      if (e) {
        e.player = p;
        placed.add(id);
      }
    });
    let bench;
    if (Array.isArray(lu.bench)) {
      bench = lu.bench.map((id) => byId.get(id)).filter(Boolean);
    } else {
      // Older results: who came on, then the rest of the matchday squad
      const subIds = (lu.subs || []).map((s) => s.playerId);
      bench = subIds.map((id) => byId.get(id)).filter(Boolean);
      getMatchLineup(team).bench.forEach((p) => {
        if (!placed.has(p.id) && !bench.some((b) => b.id === p.id)) bench.push(p);
      });
      bench = bench.slice(0, Math.max(9, subIds.length));
    }
    return { formation, entries: entries.filter((e) => e.player), bench: bench.filter((p) => !placed.has(p.id)) };
  }
  const rated = ratedLineup(match, team, byId);
  if (rated) return rated;
  const { starters, bench, formation } = getMatchLineup(team);
  const slots = getFormationSlots(formation);
  const entries = starters.map((p, i) => ({
    slot: slots.find((s) => s.id === p.slotId) || slots[i] || { id: `S${i}`, role: p.role, x: 50, y: 50 },
    player: byId.get(p.id) || p,
  }));
  return { formation, entries, bench: bench.map((p) => byId.get(p.id) || p) };
}

// ─── Pitch Display (Top5-style grid layout) ───────────────────────────────────
function PitchDisplay({
  lineup,
  teamColor,
  events,
  onPlayerPress,
  matchEnergy = null,
}) {
  if (!lineup || !lineup.entries?.length) return null;

  // One row per line of the formation, the way the tactics board shows it: attack
  // at the top, goalkeeper at the bottom, each line ordered left → right
  const rowMap = new Map();
  lineup.entries.forEach((e) => {
    const key = Math.round(e.slot.y ?? 50);
    if (!rowMap.has(key)) rowMap.set(key, []);
    rowMap.get(key).push(e);
  });
  const rows = [...rowMap.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([key, list]) => [key, list.sort((a, b) => (a.slot.x ?? 50) - (b.slot.x ?? 50))]);

  return (
    <View style={[styles.pitchContainer, { backgroundColor: "#1a5c2a" }]}>
      <View style={styles.pitchMarkings}>
        <View style={styles.pitchHalfwayLine} />
        <View style={styles.pitchCenterCircle} />
        <View style={[styles.pitchPenaltyArea, { top: 0 }]} />
        <View style={[styles.pitchPenaltyArea, { bottom: 0 }]} />
        <View style={[styles.pitchGoalArea, { top: 0 }]} />
        <View style={[styles.pitchGoalArea, { bottom: 0 }]} />
      </View>

      <View style={styles.pitchPlayersOverlay}>
        {rows.map(([key, list]) => (
          <View key={`row-${key}`} style={styles.pitchGridRow}>
            {list.map((e) => (
              <View key={e.slot.id} style={styles.pitchGridCell}>
                <PlayerTile
                  player={e.player}
                  teamColor={teamColor}
                  events={events}
                  onPress={e.player.left ? null : onPlayerPress}
                  matchEnergyPercent={matchEnergy?.[e.player.id] ?? null}
                />
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── Momentum Chart ───────────────────────────────────────────────────────────
// Built from the match's own events (engine/momentum.js): shots by quality,
// corners, penalties, goals and — for live matches — who had the ball each
// minute, smoothed into spells. Home pressure rises above the axis, away
// pressure falls below it; goals are marked on the side that scored.
function MomentumChart({ events, homeId, awayId, possession, homeColor, awayColor, homeName, awayName }) {
  const CHART_W = Math.min(useScreenSize().width, 820) - 48;
  const CHART_H = 132;
  const padX = 6;
  const padTop = 14;
  const padBottom = 14;
  const halfH = (CHART_H - padTop - padBottom) / 2;
  const midY = padTop + halfH;
  const mom = useMemo(
    () => buildMomentum(events, { homeId, awayId, possession }),
    [events, homeId, awayId, possession],
  );
  const n = mom.values.length;
  const hc = homeColor || theme.colors.accent;
  let ac = awayColor || "#f85149";
  if (String(ac).toLowerCase() === String(hc).toLowerCase()) ac = "#f85149";
  const x = (i) => padX + (n > 1 ? (i / (n - 1)) * (CHART_W - padX * 2) : 0);
  const area = (pick) => {
    let d = `M ${x(0).toFixed(1)} ${midY.toFixed(1)}`;
    mom.values.forEach((v, i) => {
      d += ` L ${x(i).toFixed(1)} ${(midY - pick(v) * halfH).toFixed(1)}`;
    });
    d += ` L ${x(n - 1).toFixed(1)} ${midY.toFixed(1)} Z`;
    return d;
  };
  const homeArea = area((v) => Math.max(0, v));
  const awayArea = area((v) => Math.min(0, v));
  const slotX = (minute) => {
    const idx = mom.slots.findIndex((s) => s.minute === minute && !s.added);
    return x(idx < 0 ? 0 : idx);
  };
  const ticks = [
    { label: "0'", x: x(0), anchor: "start" },
    { label: "15'", x: slotX(15) },
    { label: "30'", x: slotX(30) },
    { label: "HT", x: x(mom.halfIndex - 0.5) },
    { label: "60'", x: slotX(60) },
    { label: "75'", x: slotX(75) },
    { label: "90'", x: slotX(90) },
    ...(mom.extraIndex != null ? [{ label: "105'", x: slotX(105) }, { label: "120'", x: slotX(120) }] : []),
  ];
  const htX = x(mom.halfIndex - 0.5);

  return (
    <View style={{ alignItems: "center" }} testID="momentum-chart">
      <Svg width={CHART_W} height={CHART_H + 12}>
        <Defs>
          <LinearGradient id="momHomeFill" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={hc} stopOpacity="0.85" />
            <Stop offset="100%" stopColor={hc} stopOpacity="0.25" />
          </LinearGradient>
          <LinearGradient id="momAwayFill" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={ac} stopOpacity="0.25" />
            <Stop offset="100%" stopColor={ac} stopOpacity="0.85" />
          </LinearGradient>
        </Defs>
        <Line x1={htX} y1={padTop - 6} x2={htX} y2={CHART_H - padBottom + 6} stroke={theme.colors.cardBorder} strokeWidth="1" strokeDasharray="3,3" />
        <Path d={homeArea} fill="url(#momHomeFill)" stroke={hc} strokeWidth="1.2" />
        <Path d={awayArea} fill="url(#momAwayFill)" stroke={ac} strokeWidth="1.2" />
        <Line x1={padX} y1={midY} x2={CHART_W - padX} y2={midY} stroke={theme.colors.textTertiary} strokeWidth="1" opacity={0.6} />
        {mom.goals.map((g, i) => {
          const gx = x(g.index);
          const home = g.side === "home";
          const gy = home ? padTop - 7 : CHART_H - padBottom + 7;
          return (
            <React.Fragment key={`mg${i}`}>
              <Line x1={gx} y1={home ? gy + 4 : midY} x2={gx} y2={home ? midY : gy - 4} stroke={home ? hc : ac} strokeWidth="1" strokeDasharray="2,2" opacity={0.8} />
              <Circle cx={gx} cy={gy} r={4.5} fill={home ? hc : ac} stroke="#FFFFFF" strokeWidth="1.2" />
              {g.penalty ? (
                <SvgText x={gx} y={gy + 2.6} fontSize="6.5" fontWeight="bold" fill="#FFFFFF" textAnchor="middle">P</SvgText>
              ) : null}
            </React.Fragment>
          );
        })}
        {ticks.map((t, i) => (
          <SvgText key={`mt${i}`} x={t.x} y={CHART_H + 10} fontSize="9" fill={theme.colors.textTertiary} textAnchor={t.anchor || (i === ticks.length - 1 ? "end" : "middle")}>
            {t.label}
          </SvgText>
        ))}
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", width: CHART_W, paddingHorizontal: 4, marginTop: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: hc }} />
          <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.textSecondary }} numberOfLines={1}>
            {homeName || "Home"}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.textSecondary }} numberOfLines={1}>
            {awayName || "Away"}
          </Text>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ac }} />
        </View>
      </View>
    </View>
  );
}

// ─── Player Heatmap (deterministic, derived from role, minutes & events) ─────
// The pitch is drawn horizontally (own goal on the left, attacking to the
// right). A player's map is a kernel-density estimate over "touches": a
// seeded cloud around the anchor of his role (left back hugs the top flank,
// a striker lives on the edge of the box, …) sized by the minutes he played,
// plus the match's own events (shots and goals in the box, tackles and
// clearances deeper, saves in the six-yard box). Memoised per player/match.
const HEAT_COLS = 32; // along the length of the pitch
const HEAT_ROWS = 20; // across its width
const HEAT_PITCH_H = 180;
const HEAT_CELL_H = HEAT_PITCH_H / HEAT_ROWS;
const HEAT_RENDER_THRESHOLD = 0.07;

// Role anchors: x = 0 own goal line → 1 opponent's goal line, y = 0 top
// (left flank when attacking right) → 1 bottom. sx/sy = spread.
const HEAT_ROLES = {
  GK: { x: 0.06, y: 0.5, sx: 0.035, sy: 0.1 },
  CB: { x: 0.22, y: 0.5, sx: 0.09, sy: 0.12, central: true },
  LB: { x: 0.34, y: 0.13, sx: 0.17, sy: 0.07 },
  RB: { x: 0.34, y: 0.87, sx: 0.17, sy: 0.07 },
  LWB: { x: 0.44, y: 0.11, sx: 0.2, sy: 0.07 },
  RWB: { x: 0.44, y: 0.89, sx: 0.2, sy: 0.07 },
  CDM: { x: 0.38, y: 0.5, sx: 0.12, sy: 0.16, central: true },
  CM: { x: 0.5, y: 0.5, sx: 0.16, sy: 0.17, central: true },
  LM: { x: 0.56, y: 0.15, sx: 0.18, sy: 0.08 },
  RM: { x: 0.56, y: 0.85, sx: 0.18, sy: 0.08 },
  CAM: { x: 0.64, y: 0.5, sx: 0.13, sy: 0.17, central: true },
  LW: { x: 0.72, y: 0.16, sx: 0.14, sy: 0.09 },
  RW: { x: 0.72, y: 0.84, sx: 0.14, sy: 0.09 },
  CF: { x: 0.74, y: 0.5, sx: 0.12, sy: 0.14, central: true },
  ST: { x: 0.8, y: 0.5, sx: 0.1, sy: 0.13, central: true },
};
const HEAT_GROUP_ROLE = { GK: "GK", DEF: "CB", MID: "CM", FWD: "ST" };
const HEAT_ROLE_ALIAS = { LCB: "CB", RCB: "CB", SW: "CB", LDM: "CDM", RDM: "CDM", DM: "CDM", LCM: "CM", RCM: "CM", AM: "CAM", LAM: "CAM", RAM: "CAM", LF: "CF", RF: "CF", LS: "ST", RS: "ST" };

function heatRoleOf(player) {
  const raw = [player.role, player.slotRole, String(player.originalPositions || player.original_positions || "").split(",")[0]]
    .map((r) => String(r || "").trim().toUpperCase())
    .find((r) => r && (HEAT_ROLES[r] || HEAT_ROLE_ALIAS[r]));
  const role = raw ? HEAT_ROLE_ALIAS[raw] || raw : HEAT_GROUP_ROLE[player.position] || "CM";
  // A listed role from the wrong line (keeper listed as ST…) falls back to the group
  if (player.position === "GK") return "GK";
  return role === "GK" ? HEAT_GROUP_ROLE[player.position] || "CM" : role;
}

/** Small seeded PRNG (mulberry32) so the same player/match always looks the same. */
function heatRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const heatHash = (s) => {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/** Minutes on the pitch from the stored line-ups / substitution events (null = didn't play). */
function heatMinutes(player, match, matchEvents) {
  const id = player.id;
  const subs = (matchEvents || []).filter((e) => e.type === "substitution");
  const off = subs.find((e) => e.playerOutId === id);
  const on = subs.find((e) => e.playerInId === id);
  const red = (matchEvents || []).find((e) => e.type === "red_card" && e.playerId === id);
  const lineups = match?.lineups ? Object.values(match.lineups) : [];
  const started = lineups.length ? lineups.some((l) => (l?.starters || []).includes(id)) : !on;
  if (!started && !on) return null;
  const from = started ? 0 : on?.minute || 60;
  const full = match?.aet ? 120 : 90;
  const to = Math.min(off?.minute || full, red?.minute || full);
  return Math.max(4, to - from);
}

function buildHeatCells(player, matchEvents, match) {
  const cells = new Array(HEAT_COLS * HEAT_ROWS).fill(0);
  const minutes = heatMinutes(player, match, matchEvents);
  if (minutes == null) return { cells, played: false };
  const roleKey = heatRoleOf(player);
  const role = HEAT_ROLES[roleKey] || HEAT_ROLES.CM;
  const r = heatRng(heatHash(`${player.id}|${match?.id ?? ""}`));
  const gauss = () => {
    // Box–Muller
    const u = Math.max(1e-6, r());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
  const clamp01 = (v) => Math.max(0.01, Math.min(0.99, v));
  // Central players drift to one side (left/right centre-back, box-to-box…)
  const lane = role.central ? (r() - 0.5) * 0.28 : 0;
  const ax = role.x + (r() - 0.5) * 0.06;
  const ay = role.y + lane;
  const pts = [];
  const add = (x, y, w = 1) => pts.push([clamp01(x), clamp01(y), w]);
  const touches = Math.round(18 + 42 * (minutes / 90));
  for (let i = 0; i < touches; i++) {
    // Phases of play: mostly in position, sometimes pushed up or pinned back
    const phase = r();
    const push = phase < 0.22 ? 0.13 : phase > 0.85 ? -0.1 : 0;
    add(ax + push + gauss() * role.sx, ay + gauss() * role.sy, 1);
  }
  // The match's own events for this player, placed where they happen
  const mine = (e) => e.playerId === player.id || (e.player && player.name && e.player === player.name && !e.playerId);
  (matchEvents || []).forEach((e) => {
    if (e.type === "goal" && e.assistId === player.id) return add(0.8 + gauss() * 0.06, ay * 0.5 + 0.25 + gauss() * 0.12, 2.2);
    if (!mine(e)) return;
    switch (e.type) {
      case "goal":
      case "shot_on_target":
      case "shot_off_target":
      case "blocked_shot":
        add(0.86 + gauss() * 0.05, 0.5 + (ay - 0.5) * 0.4 + gauss() * 0.1, e.type === "goal" ? 3 : 1.8);
        break;
      case "key_pass":
      case "successful_dribble":
        add(Math.max(ax, 0.6) + gauss() * 0.08, ay + gauss() * 0.1, 1.6);
        break;
      case "tackle_won":
      case "interception":
      case "ball_recovery":
      case "foul":
        add(ax - 0.06 + gauss() * 0.08, ay + gauss() * 0.1, 1.5);
        break;
      case "clearance":
      case "aerial_duel_won":
        add(Math.min(ax, 0.25) + gauss() * 0.05, 0.5 + (ay - 0.5) * 0.6 + gauss() * 0.1, 1.5);
        break;
      case "save":
        add(0.04 + Math.abs(gauss()) * 0.03, 0.5 + gauss() * 0.08, 2);
        break;
      default:
        break;
    }
  });
  // Gaussian kernel density over the grid
  const sigma = 1.55;
  const k2 = 2 * sigma * sigma;
  const reach = Math.ceil(sigma * 3);
  pts.forEach(([x, y, w]) => {
    const cx = x * HEAT_COLS - 0.5;
    const cy = y * HEAT_ROWS - 0.5;
    const c0 = Math.max(0, Math.floor(cx - reach));
    const c1 = Math.min(HEAT_COLS - 1, Math.ceil(cx + reach));
    const r0 = Math.max(0, Math.floor(cy - reach));
    const r1 = Math.min(HEAT_ROWS - 1, Math.ceil(cy + reach));
    for (let row = r0; row <= r1; row++) {
      for (let c = c0; c <= c1; c++) {
        const dx = c - cx;
        const dy = row - cy;
        cells[row * HEAT_COLS + c] += w * Math.exp(-(dx * dx + dy * dy) / k2);
      }
    }
  });
  return { cells, played: true, role: roleKey, minutes };
}

// Classic heatmap ramp: transparent → green → yellow → orange → red
function heatColor(intensity) {
  const t = Math.max(0, Math.min(1, intensity));
  const stops = [
    [0, [46, 204, 113]],
    [0.4, [241, 196, 15]],
    [0.7, [243, 112, 33]],
    [1, [231, 29, 54]],
  ];
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const [t0, c0] = stops[i];
  const [t1, c1] = stops[i + 1];
  const f = (t - t0) / Math.max(1e-6, t1 - t0);
  const ch = (k) => Math.round(c0[k] + (c1[k] - c0[k]) * f);
  const a = Math.min(0.92, 0.12 + t * 0.85);
  return `rgba(${ch(0)},${ch(1)},${ch(2)},${a.toFixed(3)})`;
}

function PlayerHeatmap({ player, teamColor, matchEvents, match }) {
  // Across the screen (re-measured on rotation), up to the 820 the page's cards reach
  const cardW = Math.min(useScreenSize().width, 820) - 24;
  const HEAT_PITCH_W = cardW - 28;
  const HEAT_CELL_W = HEAT_PITCH_W / HEAT_COLS;
  const heat = useMemo(
    () => (player ? buildHeatCells(player, matchEvents, match) : { cells: [], played: false }),
    [player?.id, player?.position, player?.role, matchEvents, match?.id, match?.lineups],
  );

  if (!player) return null;

  const cells = heat.cells;
  const maxVal = Math.max(0.01, ...cells);

  return (
    <View
      style={[
        styles.heatmapCard,
        { width: cardW },
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.cardBorder,
        },
      ]}
    >
      <View
        style={[
          styles.heatmapHeader,
          { borderBottomColor: theme.colors.cardBorder },
        ]}
      >
        <Text
          style={[styles.heatmapTitle, { color: theme.colors.textPrimary }]}
        >
          HEATMAP
        </Text>
        <Text
          style={[
            styles.heatmapSubtitle,
            { color: theme.colors.textSecondary },
          ]}
        >
          {player.name}
          {heat.played ? ` · ${heat.role} · ${heat.minutes}'` : ""}
        </Text>
      </View>
      <View
        style={[
          styles.heatmapPitch,
          { backgroundColor: "#0F3D24", height: HEAT_PITCH_H },
        ]}
      >
        {/* Density (drawn first, pitch lines on top) — slightly oversized
            cells overlap so the gradient reads as one smooth surface */}
        <Svg width={HEAT_PITCH_W} height={HEAT_PITCH_H} style={{ position: "absolute", left: 0, top: 0 }}>
          {cells.map((val, idx) => {
            const normalized = val / maxVal;
            if (normalized <= HEAT_RENDER_THRESHOLD) return null;
            const row = Math.floor(idx / HEAT_COLS);
            const col = idx % HEAT_COLS;
            return (
              <Rect
                key={idx}
                x={col * HEAT_CELL_W - 0.5}
                y={row * HEAT_CELL_H - 0.5}
                width={HEAT_CELL_W + 1}
                height={HEAT_CELL_H + 1}
                fill={heatColor(normalized)}
              />
            );
          })}
        </Svg>
        {/* Pitch markings */}
        <View style={styles.heatmapPitchOutline} />
        <View style={styles.heatmapPitchMidline} />
        <View style={styles.heatmapPitchCenterCircle} />
        <View style={styles.heatmapPitchLeftBox} />
        <View style={styles.heatmapPitchRightBox} />
        {!heat.played && (
          <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800", opacity: 0.85 }}>Did not play</Text>
          </View>
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, marginTop: -6, marginBottom: 12 }}>
        <Text style={{ fontSize: 10, fontWeight: "700", color: theme.colors.textTertiary }}>Own goal</Text>
        <Text style={{ fontSize: 10, fontWeight: "800", color: theme.colors.textSecondary }}>Attacking direction →</Text>
      </View>
    </View>
  );
}

// ─── Player Detail Modal ──────────────────────────────────────────────────────
function PlayerDetailModal({
  visible,
  onClose,
  player,
  team,
  teamColor,
  matchEvents,
  match,
}) {
  if (!player || !visible) return null;

  // Robust matching: match by ID or by player name
  const matchPlayerEvents = (matchEvents || []).filter(
    (e) =>
      e.playerId === player.id ||
      (e.player && player.name && e.player === player.name) ||
      e.assistId === player.id ||
      (e.assist && player.name && e.assist === player.name),
  );

  const goals = matchPlayerEvents.filter(
    (e) =>
      e.type === "goal" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const assists = matchPlayerEvents.filter(
    (e) =>
      e.type === "goal" &&
      (e.assistId === player.id || e.assist === player.name),
  ).length;
  const shots = matchPlayerEvents.filter(
    (e) =>
      (e.type === "shot_on_target" || e.type === "shot_off_target") &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const saves = matchPlayerEvents.filter(
    (e) =>
      e.type === "save" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const fouls = matchPlayerEvents.filter(
    (e) =>
      e.type === "foul" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const yellowCards = matchPlayerEvents.filter(
    (e) =>
      e.type === "yellow_card" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const redCards = matchPlayerEvents.filter(
    (e) =>
      e.type === "red_card" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  // Advanced stats
  const keyPasses = matchPlayerEvents.filter(
    (e) =>
      e.type === "key_pass" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const dribbles = matchPlayerEvents.filter(
    (e) =>
      e.type === "successful_dribble" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const tacklesWon = matchPlayerEvents.filter(
    (e) =>
      e.type === "tackle_won" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const interceptions = matchPlayerEvents.filter(
    (e) =>
      e.type === "interception" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const clearances = matchPlayerEvents.filter(
    (e) =>
      e.type === "clearance" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const aerialDuels = matchPlayerEvents.filter(
    (e) =>
      e.type === "aerial_duel_won" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const ballRecoveries = matchPlayerEvents.filter(
    (e) =>
      e.type === "ball_recovery" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const blockedShots = matchPlayerEvents.filter(
    (e) =>
      e.type === "blocked_shot" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  const foulsWon = matchPlayerEvents.filter(
    (e) =>
      e.type === "foul_won" &&
      (e.playerId === player.id || e.player === player.name),
  ).length;
  // Stored match rating
  const matchRatingEvt = (matchEvents || []).find(
    (e) =>
      (e.statType === "match_rating" || e.type === "match_rating") &&
      e.playerId === player.id &&
      e.rating != null,
  );
  const matchRating = matchRatingEvt?.rating ?? null;

  const initial = player.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  const color = teamColor || theme.colors.accent;

  const statItems = [
    matchRating != null
      ? { label: "RTG", value: matchRating, max: 10, isRating: true }
      : null,
    {
      label: "OVR",
      value: Math.min(
        player.overall,
        player.overall -
          Math.min(6, Math.floor((100 - (player.fitness ?? 100)) / 20) * 1),
      ),
      max: 100,
    },
    {
      label: "ENERGY",
      value: Math.round(
        ((player.fitness ?? 100) / 100) * ((player.physical || 70) * 4),
      ),
      max: (player.physical || 70) * 4,
    },
    { label: "GOALS", value: goals, max: Math.max(1, goals, 3) },
    { label: "ASSISTS", value: assists, max: Math.max(1, assists, 3) },
    { label: "SHOTS", value: shots, max: Math.max(1, shots, 5) },
    { label: "SAVES", value: saves, max: Math.max(1, saves, 5) },
    { label: "KEY PASSES", value: keyPasses, max: Math.max(1, keyPasses, 5) },
    { label: "DRIBBLES", value: dribbles, max: Math.max(1, dribbles, 5) },
    { label: "TACKLES", value: tacklesWon, max: Math.max(1, tacklesWon, 5) },
    {
      label: "INTERC.",
      value: interceptions,
      max: Math.max(1, interceptions, 5),
    },
    { label: "CLEARANCES", value: clearances, max: Math.max(1, clearances, 5) },
    { label: "AERIALS", value: aerialDuels, max: Math.max(1, aerialDuels, 5) },
    {
      label: "RECOVERIES",
      value: ballRecoveries,
      max: Math.max(1, ballRecoveries, 5),
    },
    { label: "BLOCKS", value: blockedShots, max: Math.max(1, blockedShots, 3) },
    { label: "FOULS", value: fouls, max: Math.max(1, fouls, 5) },
    { label: "FOULS WON", value: foulsWon, max: Math.max(1, foulsWon, 3) },
    { label: "YC", value: yellowCards, max: Math.max(1, yellowCards, 2) },
    { label: "RC", value: redCards, max: Math.max(1, redCards, 1) },
    { label: "PACE", value: player.pace, max: 99 },
    { label: "SHOOT", value: player.shooting, max: 99 },
    { label: "PASS", value: player.passing, max: 99 },
    { label: "DEF", value: player.defending, max: 99 },
    { label: "DRIB", value: player.dribbling, max: 99 },
    { label: "PHYS", value: player.physical, max: 99 },
    { label: "FITNESS", value: Math.round(player.fitness ?? 100), max: 100 },
    { label: "MORALE", value: player.morale, max: 100 },
  ].filter((s) => s && s.value != null);

  return (
    <Modal supportedOrientations={MODAL_ORIENTATIONS}
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    ><ModalSides>
      <View style={styles.modalBackdrop}>
        <TouchableOpacity
          style={styles.modalBackdropTap}
          activeOpacity={1}
          onPress={onClose}
        />
        <View
          style={[
            styles.playerModalSheet,
            { backgroundColor: theme.colors.surface, borderTopColor: color },
          ]}
        >
          <View
            style={[
              styles.playerModalHeader,
              { borderBottomColor: theme.colors.cardBorder },
            ]}
          >
            <View style={{ width: 28 }} />
            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.playerModalCloseBtn,
                { backgroundColor: theme.colors.error },
              ]}
            >
              <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800" }}>
                {"\u2715"}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={{ alignItems: "center", paddingTop: 8 }}>
            <PlayerFace
              name={player.name}
              faceUrl={player.playerFaceUrl}
              playerId={player.id}
              size={80}
              color={color + "30"}
              style={[styles.playerModalAvatar, { borderColor: color }]}
            />
            <Text
              style={[
                styles.playerModalName,
                { color: theme.colors.textPrimary },
              ]}
              numberOfLines={2}
            >
              {player.name}
            </Text>
            <Text
              style={[
                styles.playerModalSub,
                { color: theme.colors.textSecondary },
              ]}
            >
              {player.position} {"\u00B7"} {player.age}y
              {team?.name ? ` \u00B7 ${team.name}` : ""}
            </Text>
          </View>

          {/* Key stats rings */}
          <View style={styles.keyStatsRow}>
            {[
              {
                label: "OVR",
                value: Math.min(
                  player.overall,
                  player.overall -
                    Math.min(
                      6,
                      Math.floor((100 - (player.fitness ?? 100)) / 20) * 1,
                    ),
                ),
                max: 99,
              },
              { label: "GOALS", value: goals, max: Math.max(1, goals) },
              { label: "ASSISTS", value: assists, max: Math.max(1, assists) },
            ].map((stat) => (
              <View key={stat.label} style={styles.keyStatItem}>
                <View style={styles.keyStatRing}>
                  <Svg
                    width={62}
                    height={62}
                    style={{ position: "absolute", left: 0, top: 0 }}
                  >
                    <Circle
                      cx={31}
                      cy={31}
                      r={27}
                      stroke={`${color}33`}
                      strokeWidth={4}
                      fill="none"
                    />
                    <Circle
                      cx={31}
                      cy={31}
                      r={27}
                      stroke={color}
                      strokeWidth={4}
                      fill="none"
                      strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 27} ${2 * Math.PI * 27}`}
                      strokeDashoffset={
                        2 *
                        Math.PI *
                        27 *
                        (1 -
                          Math.max(
                            0,
                            Math.min(1, stat.value / Math.max(1, stat.max)),
                          ))
                      }
                      transform="rotate(-90 31 31)"
                    />
                  </Svg>
                  <View
                    style={[
                      styles.keyStatCore,
                      { backgroundColor: theme.colors.secondary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.keyStatValue,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {stat.value}
                    </Text>
                  </View>
                </View>
                <Text
                  style={[
                    styles.keyStatLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {stat.label}
                </Text>
              </View>
            ))}
          </View>

          <View
            style={[
              styles.keyStatsDivider,
              { backgroundColor: theme.colors.cardBorder },
            ]}
          />

          {/* Scrollable area: heatmap + stat rows */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            {/* Heatmap */}
            <PlayerHeatmap
              player={player}
              teamColor={color}
              matchEvents={matchEvents || []}
              match={match}
            />

            {/* Stat rows */}
            {statItems.map((item) => (
              <View key={item.label} style={styles.statRowModal}>
                <Text
                  style={[
                    styles.statRowLabel,
                    {
                      color: item.isRating
                        ? getRatingColor(item.value)
                        : theme.colors.textPrimary,
                    },
                  ]}
                >
                  {item.label}
                </Text>
                <View style={styles.statRowRight}>
                  <View
                    style={[
                      styles.statBarTrack,
                      { backgroundColor: theme.colors.secondary },
                    ]}
                  >
                    <View
                      style={[
                        styles.statBarFill,
                        {
                          width: `${Math.max(3, (item.value / Math.max(1, item.max)) * 100)}%`,
                          backgroundColor: item.isRating
                            ? getRatingColor(item.value)
                            : color,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.statRowValue,
                      {
                        color: item.isRating
                          ? getRatingColor(item.value)
                          : theme.colors.textPrimary,
                      },
                    ]}
                  >
                    {item.isRating ? item.value.toFixed(1) : item.value}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </ModalSides></Modal>
  );
}

// ─── Events Section (Top5-style left/right sides, period dividers) ────────────
function EventsSection({
  events,
  homeTeam,
  awayTeam,
  homeId,
  awayId,
  homeColor,
  awayColor,
}) {
  // Filter to only goals, cards, and substitutions
  const KEY_EVENT_TYPES = ["goal", "yellow_card", "red_card", "substitution"];
  const filteredEvents = (events || []).filter((e) =>
    KEY_EVENT_TYPES.includes(e.type),
  );

  if (!filteredEvents || filteredEvents.length === 0) {
    return (
      <View
        style={[
          styles.sectionCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.cardBorder,
          },
        ]}
      >
        <Text
          style={{
            color: theme.colors.textTertiary,
            textAlign: "center",
            paddingVertical: 20,
            fontSize: 13,
          }}
        >
          No events recorded
        </Text>
      </View>
    );
  }

  const sorted = [...filteredEvents].sort(
    (a, b) => (a.minute || 0) * 100 - (b.minute || 0) * 100,
  );
  const firstHalf = sorted.filter((e) => (e.minute || 0) <= 45);
  const secondHalf = sorted.filter((e) => (e.minute || 0) > 45 && (e.minute || 0) <= 90);
  const extraTime = sorted.filter((e) => (e.minute || 0) > 90);

  const renderEvent = (ev, idx) => {
    const isHome = ev.team === homeId || ev.teamId === homeId;

    // Substitutions: stacked with arrows (Top5 style)
    if (ev.type === "substitution") {
      return (
        <View
          key={`${ev.type}-${ev.minute}-${idx}`}
          style={{ width: "100%", minHeight: 38 }}
        >
          {isHome ? (
            <View style={{ alignItems: "flex-start", paddingVertical: 8 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  maxWidth: "90%",
                }}
              >
                <Text
                  style={[
                    styles.eventMinute,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {goalMinuteText(ev)}
                </Text>
                <View style={{ gap: 2 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <MaterialCommunityIcons
                      name="arrow-left-bold-circle"
                      size={14}
                      color="#d62828"
                    />
                    <Text
                      style={[
                        styles.eventDesc,
                        { color: theme.colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {ev.playerOut || "?"}
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <MaterialCommunityIcons
                      name="arrow-right-bold-circle"
                      size={14}
                      color="#2a9d4b"
                    />
                    <Text
                      style={[
                        styles.eventDesc,
                        { color: theme.colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {ev.playerIn || ev.player || "?"}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          ) : (
            <View style={{ alignItems: "flex-end", paddingVertical: 8 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  maxWidth: "90%",
                }}
              >
                <View style={{ gap: 2, alignItems: "flex-end" }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Text
                      style={[
                        styles.eventDesc,
                        { color: theme.colors.textPrimary, textAlign: "right" },
                      ]}
                      numberOfLines={1}
                    >
                      {ev.playerOut || "?"}
                    </Text>
                    <MaterialCommunityIcons
                      name="arrow-left-bold-circle"
                      size={14}
                      color="#d62828"
                    />
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Text
                      style={[
                        styles.eventDesc,
                        {
                          color: theme.colors.textSecondary,
                          textAlign: "right",
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {ev.playerIn || ev.player || "?"}
                    </Text>
                    <MaterialCommunityIcons
                      name="arrow-right-bold-circle"
                      size={14}
                      color="#2a9d4b"
                    />
                  </View>
                </View>
                <Text
                  style={[
                    styles.eventMinute,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {goalMinuteText(ev)}
                </Text>
              </View>
            </View>
          )}
        </View>
      );
    }

    let desc = "";
    let detail = "";
    switch (ev.type) {
      case "goal":
        desc = ev.player || "Unknown";
        detail = ev.assist ? `Assist: ${ev.assist}` : "";
        break;
      case "yellow_card":
      case "red_card":
        desc = ev.player || "Unknown";
        break;
      case "substitution":
        desc = `${ev.playerOut || "?"} \u2192 ${ev.playerIn || ev.player || "?"}`;
        break;
      case "tactic_change":
        desc = ev.detail || "Tactical change";
        break;
      default:
        desc = ev.player || ev.type?.replace(/_/g, " ") || "";
    }

    return (
      <View
        key={`${ev.type}-${ev.minute}-${idx}`}
        style={{ width: "100%", minHeight: 38 }}
      >
        {isHome ? (
          <View style={{ alignItems: "flex-start", paddingVertical: 8 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                maxWidth: "90%",
              }}
            >
              <Text
                style={[
                  styles.eventMinute,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {goalMinuteText(ev)}
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  flexShrink: 1,
                }}
              >
                <View style={{ width: 20, alignItems: "center" }}>
                  <EventIcon type={ev.type} />
                </View>
                <View style={{ flexShrink: 1 }}>
                  <Text
                    style={[
                      styles.eventDesc,
                      { color: theme.colors.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {desc}
                  </Text>
                  {detail ? (
                    <Text
                      style={[
                        styles.eventDetail,
                        { color: theme.colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {detail}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          </View>
        ) : (
          <View style={{ alignItems: "flex-end", paddingVertical: 8 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                maxWidth: "90%",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  flexShrink: 1,
                }}
              >
                <View style={{ flexShrink: 1, alignItems: "flex-end" }}>
                  <Text
                    style={[
                      styles.eventDesc,
                      { color: theme.colors.textPrimary, textAlign: "right" },
                    ]}
                    numberOfLines={1}
                  >
                    {desc}
                  </Text>
                  {detail ? (
                    <Text
                      style={[
                        styles.eventDetail,
                        {
                          color: theme.colors.textSecondary,
                          textAlign: "right",
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {detail}
                    </Text>
                  ) : null}
                </View>
                <View style={{ width: 20, alignItems: "center" }}>
                  <EventIcon type={ev.type} />
                </View>
              </View>
              <Text
                style={[
                  styles.eventMinute,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {goalMinuteText(ev)}
              </Text>
            </View>
          </View>
        )}
      </View>
    );
  };

  const renderPeriodDivider = (label) => (
    <View style={styles.periodDividerRow}>
      <View
        style={[
          styles.periodDividerLine,
          { backgroundColor: theme.colors.cardBorder },
        ]}
      />
      <View
        style={[
          styles.periodDividerBadge,
          {
            borderColor: theme.colors.cardBorder,
            backgroundColor: theme.colors.secondary,
          },
        ]}
      >
        <Text
          style={[
            styles.periodDividerLabel,
            { color: theme.colors.textPrimary },
          ]}
        >
          {label}
        </Text>
      </View>
      <View
        style={[
          styles.periodDividerLine,
          { backgroundColor: theme.colors.cardBorder },
        ]}
      />
    </View>
  );

  return (
    <View
      style={[
        styles.sectionCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.cardBorder,
        },
      ]}
    >
      <View
        style={[
          styles.sectionHeader,
          { borderBottomColor: theme.colors.cardBorder },
        ]}
      >
        <Text
          style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
        >
          EVENTS
        </Text>
      </View>
      <View style={{ paddingHorizontal: 14 }}>
        {firstHalf.length > 0 && (
          <>
            {renderPeriodDivider("1ST HALF")}
            {firstHalf.map((ev, idx) => renderEvent(ev, idx))}
          </>
        )}
        {secondHalf.length > 0 && (
          <>
            {renderPeriodDivider("2ND HALF")}
            {secondHalf.map((ev, idx) =>
              renderEvent(ev, idx + firstHalf.length),
            )}
          </>
        )}
        {extraTime.length > 0 && (
          <>
            {renderPeriodDivider("EXTRA TIME")}
            {extraTime.map((ev, idx) => renderEvent(ev, idx + firstHalf.length + secondHalf.length))}
          </>
        )}
        {sorted.length === 0 && (
          <Text
            style={{
              color: theme.colors.textTertiary,
              textAlign: "center",
              paddingVertical: 20,
              fontSize: 13,
            }}
          >
            No events recorded
          </Text>
        )}
      </View>
    </View>
  );
}

// ─── Stats Section (Top5-style widgets) ───────────────────────────────────────
function StatsSection({ stats, homeTeam, awayTeam, homeColor, awayColor }) {
  if (!stats) return null;

  const renderPossession = () => {
    const hP = stats.possession[0];
    const aP = stats.possession[1];
    return (
      <View style={{ gap: 6 }}>
        <Text
          style={{
            fontSize: 11,
            fontWeight: "700",
            color: theme.colors.textSecondary,
            textTransform: "uppercase",
            letterSpacing: 0.35,
          }}
        >
          Ball Possession
        </Text>
        <View
          style={[styles.posTrack, { backgroundColor: theme.colors.secondary }]}
        >
          <View
            style={[
              styles.posFillLeft,
              { width: `${hP}%`, backgroundColor: theme.legible(homeColor) },
            ]}
          >
            {hP >= 20 && (
              <Text
                style={[
                  styles.posFillText,
                  { color: getTextOnColor(homeColor) },
                ]}
              >
                {hP}%
              </Text>
            )}
          </View>
          <View
            style={[
              styles.posFillRight,
              { width: `${aP}%`, backgroundColor: theme.legible(awayColor) },
            ]}
          >
            {aP >= 20 && (
              <Text
                style={[
                  styles.posFillText,
                  { color: getTextOnColor(awayColor) },
                ]}
              >
                {aP}%
              </Text>
            )}
          </View>
        </View>
      </View>
    );
  };

  const renderShotsWidget = () => {
    const hSOT = stats.shotsOnTarget[0];
    const aSOT = stats.shotsOnTarget[1];
    return (
      <View style={{ gap: 6 }}>
        <Text
          style={{
            fontSize: 11,
            fontWeight: "700",
            color: theme.colors.textSecondary,
            textTransform: "uppercase",
            letterSpacing: 0.35,
          }}
        >
          Shots
        </Text>
        <View
          style={[styles.shotsOuter, { borderColor: theme.colors.cardBorder }]}
        >
          <View style={styles.shotsOuterValuesRow}>
            <Text
              style={[
                styles.shotsOuterValue,
                { color: theme.colors.textPrimary },
              ]}
            >
              {stats.shots[0]}
            </Text>
            <Text
              style={[
                styles.shotsOuterValue,
                { color: theme.colors.textPrimary, textAlign: "right" },
              ]}
            >
              {stats.shots[1]}
            </Text>
          </View>
          <View style={[styles.shotsInner, { borderColor: "#fff" }]}>
            <View style={styles.shotsInnerValues}>
              {(() => {
                const totalSOT = hSOT + aSOT;
                const homeSOTPct = totalSOT > 0 ? (hSOT / totalSOT) * 100 : 50;
                const awaySOTPct = totalSOT > 0 ? (aSOT / totalSOT) * 100 : 50;
                return (
                  <>
                    <View
                      style={[
                        styles.shotsFillLeft,
                        {
                          width: `${homeSOTPct}%`,
                          backgroundColor: theme.legible(homeColor) + "88",
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.shotsFillRight,
                        {
                          width: `${awaySOTPct}%`,
                          backgroundColor: theme.legible(awayColor) + "88",
                        },
                      ]}
                    />
                  </>
                );
              })()}
              <View style={styles.shotsInnerValuesRow}>
                <Text
                  style={[
                    styles.shotsInnerValue,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {hSOT}
                </Text>
                <Text
                  style={{
                    fontSize: 9,
                    fontWeight: "600",
                    color: theme.colors.textPrimary,
                    textTransform: "uppercase",
                  }}
                >
                  ON TARGET
                </Text>
                <Text
                  style={[
                    styles.shotsInnerValue,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {aSOT}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const renderStatRow = (label, homeVal, awayVal) => {
    const total = (Number(homeVal) || 0) + (Number(awayVal) || 0);
    const homeP = total > 0 ? (Number(homeVal) / total) * 100 : 50;
    return (
      <View key={label} style={{ gap: 5 }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: theme.colors.textPrimary,
              minWidth: 44,
            }}
          >
            {homeVal}
          </Text>
          <Text
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: theme.colors.textPrimary,
              minWidth: 44,
              textAlign: "right",
            }}
          >
            {awayVal}
          </Text>
        </View>
        <View
          style={[
            styles.statBarOuter,
            { backgroundColor: theme.colors.secondary },
          ]}
        >
          <View
            style={[
              styles.statBarHome,
              { width: `${homeP}%`, backgroundColor: theme.legible(homeColor) },
            ]}
          />
          <View
            style={[
              styles.statBarAway,
              { width: `${100 - homeP}%`, backgroundColor: theme.legible(awayColor) },
            ]}
          />
        </View>
        <Text
          style={{
            fontSize: 11,
            fontWeight: "600",
            color: theme.colors.textSecondary,
            textAlign: "center",
            marginTop: 1,
          }}
        >
          {label}
        </Text>
      </View>
    );
  };

  return (
    <View style={{ paddingTop: 6 }}>
      <View
        style={[
          styles.sectionCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.cardBorder,
          },
        ]}
      >
        <View
          style={[
            styles.sectionHeader,
            { borderBottomColor: theme.colors.cardBorder },
          ]}
        >
          <Text
            style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
          >
            MAIN STATS
          </Text>
        </View>
        <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 12 }}>
          {renderPossession()}
          {renderShotsWidget()}
        </View>
      </View>

      <View
        style={[
          styles.sectionCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.cardBorder,
          },
        ]}
      >
        <View
          style={[
            styles.sectionHeader,
            { borderBottomColor: theme.colors.cardBorder },
          ]}
        >
          <Text
            style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
          >
            OVERALL
          </Text>
        </View>
        <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 12 }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginBottom: 4,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: theme.legible(homeColor) }}>
              {homeTeam?.name || "Home"}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: "700", color: theme.legible(awayColor) }}>
              {awayTeam?.name || "Away"}
            </Text>
          </View>
          {renderStatRow("Corners", stats.corners[0], stats.corners[1])}
          {renderStatRow("Fouls", stats.fouls[0], stats.fouls[1])}
          {renderStatRow(
            "Yellow Cards",
            stats.yellowCards[0],
            stats.yellowCards[1],
          )}
          {renderStatRow("Red Cards", stats.redCards[0], stats.redCards[1])}
          {renderStatRow("Passes", stats.passes[0], stats.passes[1])}
          {renderStatRow("Tackles", stats.tackles[0], stats.tackles[1])}
          {renderStatRow("Saves", stats.saves[0], stats.saves[1])}
          {[
            ["Interceptions", "interceptions"],
            ["Clearances", "clearances"],
            ["Offsides", "offsides"],
          ].map(([label, k]) =>
            Array.isArray(stats[k]) && stats[k][0] + stats[k][1] > 0 ? (
              <React.Fragment key={k}>{renderStatRow(label, stats[k][0], stats[k][1])}</React.Fragment>
            ) : null,
          )}
        </View>
      </View>
    </View>
  );
}

// ─── Commentary Section (Top5-style: filter chips, time+half left, bubble right) ─
function CommentarySection({
  events,
  homeTeam,
  awayTeam,
  homeId,
  awayId,
  homeColor,
  awayColor,
}) {
  const [activeType, setActiveType] = useState("ALL");
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;

  // Build commentary entries from events
  const getCommentType = useCallback((ev) => {
    switch (ev.type) {
      case "goal":
        return "GOAL";
      case "yellow_card":
        return "YELLOW CARD";
      case "red_card":
        return "RED CARD";
      case "substitution":
        return "SUBSTITUTION";
      case "shot_on_target":
        return "SHOT ATTEMPT";
      case "shot_off_target":
        return "SHOT ATTEMPT";
      case "corner":
        return "CORNER";
      case "offside":
        return "OFFSIDE";
      case "foul":
        return "FOUL";
      case "save":
        return "SAVE";
      case "free_kick":
        return "FREE KICK";
      case "throw_in":
        return "THROW IN";
      case "blocked_shot":
        return "BLOCKED SHOT";
      case "interception":
        return "INTERCEPTION";
      case "tactic_change":
        return "TACTICAL CHANGE";
      case "penalty":
      case "penalty_missed":
        return "PENALTY";
      default:
        return "UPDATE";
    }
  }, []);

  const getCommentText = useCallback(
    (ev) => {
      const isHome = ev.team === homeId || ev.teamId === homeId;
      const teamName = isHome
        ? homeTeam?.name || "Home"
        : awayTeam?.name || "Away";
      switch (ev.type) {
        case "goal":
          if (isPenaltyGoal(ev)) return `${ev.player || "Unknown"} scores from the penalty spot for ${teamName}!`;
          return `${ev.player || "Unknown"} scores for ${teamName}!${ev.assist ? ` Assisted by ${ev.assist}.` : ""}`;
        case "penalty":
          return `Penalty to ${teamName}! ${ev.player || "The taker"} steps up.`;
        case "penalty_missed":
          return ev.saved ? `Penalty saved! ${ev.player || "The taker"} is denied from the spot.` : `${ev.player || "The taker"} misses the penalty!`;
        case "yellow_card":
          return `Yellow card shown to ${ev.player || "Unknown"} of ${teamName}.`;
        case "red_card":
          return `Red card! ${ev.player || "Unknown"} is sent off.`;
        case "substitution":
          return `${teamName} make a substitution: ${ev.playerOut || "?"} is replaced by ${ev.playerIn || ev.player || "?"}.`;
        case "shot_on_target":
          return `${ev.player || "Unknown"} forces a save from the goalkeeper.`;
        case "shot_off_target":
          return `${ev.player || "Unknown"} shoots wide.`;
        case "corner":
          return `Corner kick awarded to ${teamName}.`;
        case "offside":
          return `${ev.player || "Unknown"} is flagged offside.`;
        case "foul":
          return `Foul by ${ev.player || "Unknown"}.`;
        case "save":
          return `Great save by ${ev.player || "the goalkeeper"}!`;
        case "free_kick":
          return `Free kick for ${teamName}.`;
        case "throw_in":
          return `Throw in for ${teamName}.`;
        case "blocked_shot":
          return `Shot blocked from ${ev.player || "Unknown"}.`;
        case "interception":
          return `${ev.player || "Unknown"} makes an interception.`;
        case "tactic_change":
          return `Tactical change by ${teamName}: ${ev.detail || "formation adjustment"}.`;
        default:
          return `${(ev.type || "").replace(/_/g, " ")}`;
      }
    },
    [homeId, homeTeam, awayTeam],
  );

  // Score tracking — compute scores in chronological order, then reverse for display
  const buildEntries = useMemo(() => {
    if (!events || events.length === 0) return [];
    // Sort chronologically (oldest first) to compute running score correctly
    const sorted = [...events].sort(
      (a, b) =>
        (a.minute || 0) * 100 +
        (a.extra_minute || a.added || 0) -
        ((b.minute || 0) * 100 + (b.extra_minute || b.added || 0)),
    );

    // Compute running score chronologically
    let homeScore = 0;
    let awayScore = 0;
    const withScores = sorted.map((ev, idx) => {
      const isHome = ev.team === homeId || ev.teamId === homeId;
      // Update score for goals (score reflects state AFTER the goal)
      if (ev.type === "goal") {
        if (isHome) homeScore++;
        else awayScore++;
      }

      const minute = ev.minute || 0;
      const half = minute <= 45 ? 1 : minute <= 90 ? 2 : 3;
      const type = getCommentType(ev);
      const comment = getCommentText(ev);

      return {
        id: `${ev.type}-${ev.minute}-${idx}`,
        minute,
        extra_minute: ev.extra_minute || ev.added || 0,
        half,
        type,
        comment,
        score: { home: homeScore, away: awayScore },
        isHome,
        teamName: isHome ? homeTeam?.name || "Home" : awayTeam?.name || "Away",
        player: ev.player || null,
        event: ev,
      };
    });

    // Reverse so newest events appear first in the commentary feed
    // Filter out entries with type "UPDATE" (unrecognized event types)
    return withScores.filter((e) => e.type !== "UPDATE").reverse();
  }, [events, homeId, homeTeam, awayTeam, getCommentType, getCommentText]);

  // Filter types
  const filterTypes = useMemo(() => {
    const all = ["ALL"];
    const found = new Set(buildEntries.map((x) => x.type));
    const preferredOrder = [
      "GOAL",
      "SUBSTITUTION",
      "YELLOW CARD",
      "RED CARD",
      "CORNER",
      "SHOT ATTEMPT",
      "SAVE",
      "FOUL",
      "OFFSIDE",
      "FREE KICK",
      "THROW IN",
      "BLOCKED SHOT",
      "INTERCEPTION",
      "TACTICAL CHANGE",
      "PENALTY",
    ];
    for (const t of preferredOrder) {
      if (found.has(t)) all.push(t);
    }
    for (const t of found) {
      if (!all.includes(t)) all.push(t);
    }
    return all;
  }, [buildEntries]);

  useEffect(() => {
    if (!filterTypes.includes(activeType)) setActiveType("ALL");
  }, [filterTypes, activeType]);

  const filteredEntries = useMemo(() => {
    if (activeType === "ALL") return buildEntries;
    return buildEntries.filter((entry) => entry.type === activeType);
  }, [buildEntries, activeType]);

  // Reset page when filter changes
  useEffect(() => {
    setPage(0);
  }, [activeType]);

  const totalPages = Math.ceil(filteredEntries.length / PAGE_SIZE);
  const pagedEntries = filteredEntries.slice(
    page * PAGE_SIZE,
    (page + 1) * PAGE_SIZE,
  );

  if (buildEntries.length === 0) return null;

  const renderScore = (entry, colorOverride = null) => {
    if (!entry?.score) return null;
    const isGoal = entry?.type === "GOAL";
    const textColor = colorOverride || theme.colors.textPrimary;
    return (
      <Text style={[cmStyles.scoreText, { color: textColor }]}>
        <Text
          style={
            isGoal && entry?.isHome
              ? [cmStyles.scoreTextBold, { color: textColor }]
              : [cmStyles.scoreTextNormal, { color: textColor }]
          }
        >
          {entry.score.home}
        </Text>
        {" - "}
        <Text
          style={
            isGoal && !entry?.isHome
              ? [cmStyles.scoreTextBold, { color: textColor }]
              : [cmStyles.scoreTextNormal, { color: textColor }]
          }
        >
          {entry.score.away}
        </Text>
      </Text>
    );
  };

  return (
    <View style={cmStyles.sectionWrap}>
      {/* Filter chips */}
      <ScrollView showsVerticalScrollIndicator={false}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={cmStyles.filterRow}
      >
        {filterTypes.map((type) => {
          const active = activeType === type;
          return (
            <TouchableOpacity
              key={type}
              activeOpacity={0.8}
              onPress={() => setActiveType(type)}
              style={[
                cmStyles.filterChip,
                {
                  borderColor: active
                    ? theme.colors.accent
                    : theme.colors.cardBorder,
                  backgroundColor: active
                    ? theme.colors.surface
                    : "transparent",
                },
              ]}
            >
              <Text
                style={[
                  cmStyles.filterChipText,
                  {
                    color: active
                      ? theme.colors.accent
                      : theme.colors.textSecondary,
                  },
                ]}
              >
                {type}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Commentary cards */}
      <View style={cmStyles.cardsWrap}>
        {pagedEntries.map((entry, idx) => {
          const hasMinute = entry?.minute != null;
          const hasExtra = Number(entry?.extra_minute ?? 0) > 0;
          const teamColor = entry.isHome ? homeColor : awayColor;
          const goalBg = `${teamColor}33`;
          const goalTextColor = theme.colors.textPrimary;

          let cardBorderColor = theme.colors.cardBorder;
          if (entry.type === "YELLOW CARD") cardBorderColor = "#facc15";
          if (entry.type === "RED CARD") cardBorderColor = "#d62828";
          if (entry.type === "GOAL") cardBorderColor = teamColor;

          const cardBackgroundColor =
            entry.type === "GOAL" ? goalBg : theme.colors.surface;

          return (
            <View key={`${entry.id}-${idx}`} style={cmStyles.rowWrap}>
              {/* Time column */}
              <View style={cmStyles.timeCol}>
                {hasMinute ? (
                  <>
                    <Text
                      style={[
                        cmStyles.minuteText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {entry.minute}'
                    </Text>
                    {entry.type === "GOAL" && penaltyTag(entry.event) ? (
                      <Text style={[cmStyles.halfText, { color: theme.colors.textSecondary }]}>(P.)</Text>
                    ) : null}
                    {hasExtra ? (
                      <Text
                        style={[
                          cmStyles.extraMinuteText,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        +{entry.extra_minute}'
                      </Text>
                    ) : null}
                    <Text
                      style={[
                        cmStyles.halfText,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      {["1H", "2H", "ET"][entry.half - 1]}
                    </Text>
                  </>
                ) : null}
              </View>

              {/* Comment bubble */}
              <View
                style={[
                  cmStyles.card,
                  {
                    backgroundColor: cardBackgroundColor,
                    borderColor: cardBorderColor,
                  },
                ]}
              >
                <View style={cmStyles.cardHeaderRow}>
                  <View style={cmStyles.cardHeaderLeft}>
                    {entry.type === "GOAL" ? (
                      <MaterialCommunityIcons
                        name="soccer"
                        size={14}
                        color={goalTextColor}
                      />
                    ) : entry.type === "YELLOW CARD" ? (
                      <MaterialCommunityIcons
                        name="card"
                        size={14}
                        color="#facc15"
                        style={cmStyles.headerCardIcon}
                      />
                    ) : entry.type === "RED CARD" ? (
                      <MaterialCommunityIcons
                        name="card"
                        size={14}
                        color="#d62828"
                        style={cmStyles.headerCardIcon}
                      />
                    ) : entry.type === "SUBSTITUTION" ? (
                      <Ionicons
                        name="swap-horizontal"
                        size={14}
                        color={theme.colors.accent}
                      />
                    ) : entry.type === "SAVE" ? (
                      <Ionicons name="hand-left" size={14} color="#58a6ff" />
                    ) : entry.type === "FOUL" ? (
                      <Ionicons name="warning" size={14} color="#f59e0b" />
                    ) : entry.type === "CORNER" ? (
                      <Ionicons name="flag" size={14} color="#8b949e" />
                    ) : entry.type === "OFFSIDE" ? (
                      <Ionicons name="flag" size={14} color="#f59e0b" />
                    ) : null}

                    <Text
                      style={[
                        cmStyles.cardHeaderTitle,
                        {
                          color:
                            entry.type === "GOAL"
                              ? goalTextColor
                              : theme.colors.textPrimary,
                        },
                      ]}
                    >
                      {entry.type}
                    </Text>
                  </View>
                  {renderScore(
                    entry,
                    entry.type === "GOAL"
                      ? goalTextColor
                      : theme.colors.textSecondary,
                  )}
                </View>

                <Text
                  style={[
                    cmStyles.commentText,
                    {
                      color:
                        entry.type === "GOAL"
                          ? goalTextColor
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {entry.comment}
                </Text>

                {/* Team name at bottom right */}
                <Text
                  style={[
                    cmStyles.cardTeamLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {entry.teamName}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* Pagination */}
      {totalPages > 1 && (
        <View style={cmStyles.paginationWrap}>
          <TouchableOpacity
            disabled={page === 0}
            onPress={() => setPage((p) => Math.max(0, p - 1))}
            style={[
              cmStyles.pageBtn,
              {
                borderColor:
                  page === 0 ? theme.colors.cardBorder : theme.colors.accent,
                opacity: page === 0 ? 0.4 : 1,
              },
            ]}
          >
            <Ionicons
              name="chevron-back"
              size={16}
              color={
                page === 0 ? theme.colors.textTertiary : theme.colors.accent
              }
            />
          </TouchableOpacity>
          <Text
            style={[cmStyles.pageText, { color: theme.colors.textSecondary }]}
          >
            {page + 1} / {totalPages}
          </Text>
          <TouchableOpacity
            disabled={page >= totalPages - 1}
            onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            style={[
              cmStyles.pageBtn,
              {
                borderColor:
                  page >= totalPages - 1
                    ? theme.colors.cardBorder
                    : theme.colors.accent,
                opacity: page >= totalPages - 1 ? 0.4 : 1,
              },
            ]}
          >
            <Ionicons
              name="chevron-forward"
              size={16}
              color={
                page >= totalPages - 1
                  ? theme.colors.textTertiary
                  : theme.colors.accent
              }
            />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

// ─── Helper: get starting 11 for a team (the engine's own line-up picker) ──
function getStartingEleven(team) {
  if (!team) return [];
  // Same XI the match engine fields: the tactics-board slots, gaps filled by role fit
  return getMatchLineup(team).starters.map(
    (p) => team.players.find((x) => x.id === p.id) || p,
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
// The match can disappear while this card is open (new season replaces the
// fixture list): the body runs ~40 hooks, so it only mounts while the match
// exists — an early return between its hooks would change the hook count
// ("Rendered fewer hooks than expected").
const MatchDetailScreen = ({ route, navigation }) => {
  const { state } = useGame();
  const matchId = route?.params?.matchId;
  const found = (state.matches || []).some((m) => m.id === matchId);
  if (found) return <MatchDetailBody route={route} navigation={navigation} />;
  return (
    <View
      style={[styles.centered, { backgroundColor: theme.colors.primary }]}
    >
      <Ionicons name="alert-circle" size={48} color={theme.colors.error} />
      <Text
        style={{
          fontSize: 16,
          color: theme.colors.textSecondary,
          marginTop: 10,
        }}
      >
        Match not found
      </Text>
      <TouchableOpacity
        onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate("Main"))}
        style={styles.retryBtn}
      >
        <Text style={styles.retryBtnText}>Go Back</Text>
      </TouchableOpacity>
    </View>
  );
};

const MatchDetailBody = ({ route, navigation }) => {
  const { compact } = useScreenSize(); // a phone on its side: the header and the sticky score bar slim down
  const headerEdge = useHeaderEdge(); // landscape: bar buttons clear the rounded corner away from the notch
  const SCREEN_WIDTH = useScreenSize().width; // re-measured on rotation
  const { matchId, startSimulation } = route.params || {};
  const { state, dispatch } = useGame();
  const [activeTab, setActiveTab] = useState("Main");
  const [showOpponent, setShowOpponent] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const handlePlayerPress = useCallback((p) => setSelectedPlayer(p), []);

  const [simMode, setSimMode] = useState(false);
  const [simTime, setSimTime] = useState(0);
  const [simEvents, setSimEvents] = useState([]);
  const [simHomeScore, setSimHomeScore] = useState(0);
  const [simAwayScore, setSimAwayScore] = useState(0);
  const [simFinished, setSimFinished] = useState(false);
  const [simHighlight, setSimHighlight] = useState(null);
  const [simPaused, setSimPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState(1);
  const highlightTimerRef = useRef(null);
  const simInterval = useRef(null);
  const simStartersRef = useRef({ home: [], away: [] });
  const simBenchRef = useRef({ home: [], away: [] }); // bench players (substitutes)
  const simSubCountRef = useRef({ home: 0, away: 0 }); // sub count per team
  const simSubbedOffRef = useRef(new Set()); // playerIds subbed off (no more events/stamina)
  const simSubbedOnRef = useRef(new Set()); // playerIds subbed on during match (shouldn't be subbed off again)
  const simFitnessRef = useRef(new Map()); // playerId → current sim fitness
  const bannedPlayersRef = useRef(new Map()); // playerId → { teamId, banGames }
  const yellowCardTrackerRef = useRef(new Map()); // playerId → count during sim
  const simAllParticipantsRef = useRef([]); // all players who ever participated (starters + subbed-in)
  const simPlayerTeamMapRef = useRef(new Map()); // playerId → teamId

  const scrollY = useRef(new Animated.Value(0)).current;
  const [headerH, setHeaderH] = useState(200);
  // Safe-area aware top spacing (notch / status bar), never tighter than 24pt
  const insets = useSafeAreaInsets();
  const topInset = compact ? insets.top || 0 : Math.max(24, insets.top || 0);

  const match = state.matches.find((m) => m.id === matchId);

  useEffect(() => {
    if (startSimulation && match && !match.played && !simMode) {
      // Compute starting 11 for both teams so simulation only uses starters
      const ht = teamById(state, match.homeTeam);
      const at = teamById(state, match.awayTeam);
      simStartersRef.current = {
        home: getStartingEleven(ht, ht?.formation || "4-4-2"),
        away: getStartingEleven(at, at?.formation || "4-4-2"),
      };
      // Initialize bench (substitutes) for both teams
      const getBench = (team, starters) => {
        const starterIds = new Set(starters.map((p) => p.id));
        const savedSubIds = team?.savedLineup?.substitutes || [];
        let bench;
        if (savedSubIds.length > 0) {
          bench = savedSubIds
            .map((id) => team.players.find((p) => p.id === id))
            .filter(
              (p) => p && !starterIds.has(p.id) && !p.injured && !p.suspended,
            );
        } else {
          bench = (team?.players || [])
            .filter((p) => !starterIds.has(p.id) && !p.injured && !p.suspended)
            .sort((a, b) => b.overall - a.overall)
            .slice(0, 10);
        }
        return bench;
      };
      simBenchRef.current = {
        home: getBench(ht, simStartersRef.current.home),
        away: getBench(at, simStartersRef.current.away),
      };
      simSubCountRef.current = { home: 0, away: 0 };
      simSubbedOffRef.current = new Set();
      simSubbedOnRef.current = new Set();
      // Initialize live energy tracking for all starters (energy = 4 * physical)
      // Use current fitness from team screen, NOT max energy
      const fitMap = new Map();
      [...simStartersRef.current.home, ...simStartersRef.current.away].forEach(
        (p) => {
          const maxEnergy = (p.physical || 70) * 4;
          const currentEnergy = ((p.fitness ?? 100) / 100) * maxEnergy;
          fitMap.set(p.id, currentEnergy);
        },
      );
      simFitnessRef.current = fitMap;
      bannedPlayersRef.current = new Map();
      yellowCardTrackerRef.current = new Map();
      // Initialize all-participants tracking for live ratings
      simAllParticipantsRef.current = [
        ...simStartersRef.current.home,
        ...simStartersRef.current.away,
      ];
      const teamMapInit = new Map();
      simStartersRef.current.home.forEach((p) =>
        teamMapInit.set(p.id, match.homeTeam),
      );
      simStartersRef.current.away.forEach((p) =>
        teamMapInit.set(p.id, match.awayTeam),
      );
      simPlayerTeamMapRef.current = teamMapInit;
      setSimMode(true);
      setSimTime(0);
      setSimEvents([]);
      setSimHomeScore(0);
      setSimAwayScore(0);
      setSimFinished(false);
    }
    return () => {
      if (simInterval.current) clearInterval(simInterval.current);
    };
  }, [startSimulation, match?.id]);

  // Run simulation tick
  useEffect(() => {
    if (!simMode || simFinished) return;
    const firedTriggers = new Set();
    // Possession tracking: count "possessions" per team (pass attempts, dribbles, etc.)
    let homePossCount = 0;
    let awayPossCount = 0;

    simInterval.current = setInterval(() => {
      // Team data + intensity/mentality (used by event gen, logging, AND energy drain)
      const homeTeamObj = teamById(state, match.homeTeam);
      const awayTeamObj = teamById(state, match.awayTeam);
      const homeIntensity = homeTeamObj?.intensity ?? 50;
      const awayIntensity = awayTeamObj?.intensity ?? 50;
      const homeMentality = homeTeamObj?.mentality || "neutral";
      const awayMentality = awayTeamObj?.mentality || "neutral";
      const homeDrainMod =
        (homeIntensity - 50) / 100 +
        (homeMentality === "offensive"
          ? 0.5
          : homeMentality === "defensive"
            ? -0.5
            : 0);
      const awayDrainMod =
        (awayIntensity - 50) / 100 +
        (awayMentality === "offensive"
          ? 0.5
          : awayMentality === "defensive"
            ? -0.5
            : 0);

      setSimTime((prev) => {
        const newTime = prev + 1;

        if (Math.random() < 0.35) {
          const rand = Math.random();
          // Team possession chance weighted by STARTER strength + tactics
          // Use starter OVR (not full squad) for more accurate possession calculation
          const homeOvr =
            simStartersRef.current.home.length > 0
              ? simStartersRef.current.home.reduce(
                  (s, p) => s + (p.overall || 70),
                  0,
                ) / simStartersRef.current.home.length
              : 70;
          const awayOvr =
            simStartersRef.current.away.length > 0
              ? simStartersRef.current.away.reduce(
                  (s, p) => s + (p.overall || 70),
                  0,
                ) / simStartersRef.current.away.length
              : 70;
          // Intensity mod: 0-100 → -0.25 to +0.25
          const homeIntMod = (homeIntensity - 50) / 200;
          const awayIntMod = (awayIntensity - 50) / 200;
          // Mentality mod: offensive +0.15, defensive -0.15
          const homeMenMod =
            homeMentality === "offensive"
              ? 0.15
              : homeMentality === "defensive"
                ? -0.15
                : 0;
          const awayMenMod =
            awayMentality === "offensive"
              ? 0.15
              : awayMentality === "defensive"
                ? -0.15
                : 0;
          const ovrDiff = homeOvr - awayOvr;
          // Amplify OVR difference: tanh curve maps diff to ~0.25-0.75 range
          // diff=5 → ~59%, diff=10 → ~65%, diff=15 → ~69%
          const baseRatio = 0.5 + Math.tanh(ovrDiff / 12) * 0.22;
          // Tactics shift: attacking/high-intensity gains possession
          const tacticShift =
            (homeIntMod + homeMenMod - (awayIntMod + awayMenMod)) * 0.08;
          const strengthRatio = Math.max(
            0.25,
            Math.min(0.75, baseRatio + tacticShift),
          );
          const homeChance = Math.random() < strengthRatio;

          // Attacking intensity/mentality boosts goal & shot probability
          const activeTeamIntMod = homeChance ? homeIntMod : awayIntMod;
          const activeTeamMenMod = homeChance ? homeMenMod : awayMenMod;
          const attackBoost = (activeTeamIntMod + activeTeamMenMod) * 2; // shifts thresholds
          // Defensive mentality reduces opponent's attacking chances
          const defTeamMenMod = homeChance ? awayMenMod : homeMenMod;
          const defReduction =
            defTeamMenMod < 0 ? Math.abs(defTeamMenMod) * 1.5 : 0;

          const team = homeChance ? match.homeTeam : match.awayTeam;
          const otherTeamId = homeChance ? match.awayTeam : match.homeTeam;
          const starters = (
            homeChance
              ? simStartersRef.current.home
              : simStartersRef.current.away
          ).filter((p) => !simSubbedOffRef.current.has(p.id));
          const otherStarters = (
            homeChance
              ? simStartersRef.current.away
              : simStartersRef.current.home
          ).filter((p) => !simSubbedOffRef.current.has(p.id));
          const outfieldPlayers = starters.filter((p) => p.position !== "GK");
          const otherOutfield = otherStarters.filter(
            (p) => p.position !== "GK",
          );
          const otherGK = otherStarters.find((p) => p.position === "GK");
          const players = starters;

          // Weighted player selection based on stats
          const weightedPick = (arr, weightFn) => {
            if (arr.length === 0) return null;
            const weights = arr.map((p) => Math.max(1, weightFn(p)));
            const total = weights.reduce((s, w) => s + w, 0);
            let r = Math.random() * total;
            for (let i = 0; i < arr.length; i++) {
              r -= weights[i];
              if (r <= 0) return arr[i];
            }
            return arr[arr.length - 1];
          };
          // Scorer weight: shooting + pace + overall (forwards heavily favored)
          const scorerWeight = (p) => {
            const base =
              p.overall * 0.4 +
              (p.shooting || 50) * 0.35 +
              (p.pace || 50) * 0.15 +
              (p.dribbling || 50) * 0.1;
            const posMul =
              p.position === "FWD"
                ? 3
                : p.position === "MID"
                  ? 1.5
                  : p.position === "DEF"
                    ? 0.4
                    : 0.05;
            return base * posMul;
          };
          // Assister weight: passing + dribbling + overall
          const assisterWeight = (p) => {
            const base =
              p.overall * 0.3 +
              (p.passing || 50) * 0.35 +
              (p.dribbling || 50) * 0.2 +
              (p.shooting || 50) * 0.15;
            const posMul =
              p.position === "MID"
                ? 2.5
                : p.position === "FWD"
                  ? 1.8
                  : p.position === "DEF"
                    ? 0.6
                    : 0.05;
            return base * posMul;
          };
          // Defensive weight: defending + physical + overall
          const defWeight = (p) => {
            const base =
              p.overall * 0.3 +
              (p.defending || 50) * 0.4 +
              (p.physical || 50) * 0.2 +
              (p.pace || 50) * 0.1;
            const posMul =
              p.position === "DEF"
                ? 3
                : p.position === "MID"
                  ? 1.5
                  : p.position === "FWD"
                    ? 0.3
                    : 0.05;
            return base * posMul;
          };
          // General weight: overall + physical
          const generalWeight = (p) =>
            p.overall * 0.7 + (p.physical || 50) * 0.3;

          // Track possession
          if (homeChance) homePossCount++;
          else awayPossCount++;

          // Calculate quality multiplier based on STARTER OVR (not full squad)
          // This uses the actual players on the pitch for goal probability
          const homeStarterOvr =
            simStartersRef.current.home.length > 0
              ? simStartersRef.current.home.reduce(
                  (s, p) => s + (p.overall || 70),
                  0,
                ) / simStartersRef.current.home.length
              : homeOvr;
          const awayStarterOvr =
            simStartersRef.current.away.length > 0
              ? simStartersRef.current.away.reduce(
                  (s, p) => s + (p.overall || 70),
                  0,
                ) / simStartersRef.current.away.length
              : awayOvr;
          const attackStarterOvr = homeChance ? homeStarterOvr : awayStarterOvr;
          const defendStarterOvr = homeChance ? awayStarterOvr : homeStarterOvr;
          const qualityDiff = attackStarterOvr - defendStarterOvr;
          // Scale: each OVR point = ~10% change in goal probability
          // +5 OVR = 50% more likely to score, -5 OVR = 50% less likely
          const qualityMultiplier = Math.max(
            0.3,
            Math.min(2.5, 1 + qualityDiff * 0.1),
          );

          // All thresholds computed BEFORE the if-else chain (intensity/mentality-aware)
          const baseGoal = 0.05 * qualityMultiplier;
          const goalThreshold = Math.max(
            0.02,
            baseGoal + attackBoost * 0.02 - defReduction * 0.01,
          );
          const sotThreshold = Math.max(
            goalThreshold + 0.02,
            0.12 * qualityMultiplier + attackBoost * 0.03 - defReduction * 0.02,
          );
          const sotOffThreshold = Math.max(
            sotThreshold + 0.02,
            0.18 + attackBoost * 0.03,
          );
          const keyPassThreshold = sotOffThreshold + 0.04;
          const dribbleThreshold = keyPassThreshold + 0.05;
          const tackleThreshold = Math.max(
            dribbleThreshold + 0.02,
            dribbleThreshold + 0.04 + defReduction * 0.03,
          );
          const clearanceThreshold = tackleThreshold + 0.04;
          const aerialThreshold = clearanceThreshold + 0.04;
          const ballRecoveryThreshold = aerialThreshold + 0.04;
          const cornerThreshold = ballRecoveryThreshold + 0.05;
          const foulThreshold = cornerThreshold + 0.06;
          const foulWonThreshold = foulThreshold + 0.04;
          const freeKickThreshold = foulWonThreshold + 0.05;
          const blockedShotThreshold = freeKickThreshold + 0.03;
          const cardThreshold = blockedShotThreshold + 0.06;
          const interceptionThreshold = cardThreshold + 0.04;

          // Intensity/mentality impact logging every 10 minutes
          if (newTime % 10 === 0 && newTime > 0) {
            const homeOvr =
              simStartersRef.current.home.reduce(
                (s, p) => s + (p.overall || 70),
                0,
              ) / Math.max(1, simStartersRef.current.home.length);
            const awayOvr =
              simStartersRef.current.away.reduce(
                (s, p) => s + (p.overall || 70),
                0,
              ) / Math.max(1, simStartersRef.current.away.length);
            const homePoss =
              homePossCount + awayPossCount > 0
                ? Math.round(
                    (homePossCount / (homePossCount + awayPossCount)) * 100,
                  )
                : 50;
            const homeDrainRate = Math.max(0.05, 2 + homeDrainMod).toFixed(2);
            const awayDrainRate = Math.max(0.05, 2 + awayDrainMod).toFixed(2);
            console.log(`\n═══════ SIM ${newTime}' ═══════`);
            console.log(
              `📊 HOME: OVR=${homeOvr.toFixed(1)} | INT=${homeIntensity} (${homeIntensity >= 75 ? "AGGRESSIVE" : homeIntensity >= 50 ? "BALANCED" : "PASSIVE"}) | MEN=${homeMentality} | Drain=${homeDrainRate}/min`,
            );
            console.log(
              `📊 AWAY: OVR=${awayOvr.toFixed(1)} | INT=${awayIntensity} (${awayIntensity >= 75 ? "AGGRESSIVE" : awayIntensity >= 50 ? "BALANCED" : "PASSIVE"}) | MEN=${awayMentality} | Drain=${awayDrainRate}/min`,
            );
            console.log(
              `⚽ Possession: HOME ${homePoss}% - ${100 - homePoss}% AWAY | Score: ${simHomeScore}-${simAwayScore}`,
            );
            console.log(
              `🎯 Attack boost: ${(attackBoost * 100).toFixed(1)}% | Defense reduction: ${(defReduction * 100).toFixed(1)}%`,
            );
            console.log(
              `📈 Thresholds: Goal=${(goalThreshold * 100).toFixed(1)}% SOT=${(sotThreshold * 100).toFixed(1)}% Tackle=${(tackleThreshold * 100).toFixed(1)}%`,
            );
            console.log(
              `⚡ Quality multiplier: ${qualityMultiplier.toFixed(2)}x (Starter OVR: ${homeStarterOvr.toFixed(1)} vs ${awayStarterOvr.toFixed(1)})`,
            );
            if (homeOvr > awayOvr + 3) {
              console.log(
                `💡 HOME favored by ${(((homeOvr - awayOvr) / awayOvr) * 100).toFixed(1)}% OVR advantage`,
              );
            } else if (awayOvr > homeOvr + 3) {
              console.log(
                `💡 AWAY favored by ${(((awayOvr - homeOvr) / homeOvr) * 100).toFixed(1)}% OVR advantage`,
              );
            }
            if (homeIntensity > awayIntensity + 15) {
              console.log(
                `🔥 HOME pressing harder (+${homeIntensity - awayIntensity} intensity) — more attacking but drains faster`,
              );
            } else if (awayIntensity > homeIntensity + 15) {
              console.log(
                `🔥 AWAY pressing harder (+${awayIntensity - homeIntensity} intensity) — more attacking but drains faster`,
              );
            }
            if (
              homeMentality === "offensive" &&
              awayMentality !== "offensive"
            ) {
              console.log(
                `⚔️ HOME playing attacking mentality — more chances, higher risk`,
              );
            } else if (
              awayMentality === "offensive" &&
              homeMentality !== "offensive"
            ) {
              console.log(
                `⚔️ AWAY playing attacking mentality — more chances, higher risk`,
              );
            }
            if (
              homeMentality === "defensive" &&
              awayMentality !== "defensive"
            ) {
              console.log(
                `🛡️ HOME sitting deep — fewer chances conceded, less energy drain`,
              );
            } else if (
              awayMentality === "defensive" &&
              homeMentality !== "defensive"
            ) {
              console.log(
                `🛡️ AWAY sitting deep — fewer chances conceded, less energy drain`,
              );
            }
            console.log(`═════════════════════════\n`);
          }

          if (rand < goalThreshold) {
            // GOAL — weighted by shooting/pace/overall, forwards favored
            const scorer = weightedPick(outfieldPlayers, scorerWeight);
            const assistPool = starters.filter((p) => p.id !== scorer?.id);
            const hasAssist = Math.random() < 0.7;
            const assister =
              hasAssist && assistPool.length > 0
                ? weightedPick(assistPool, assisterWeight)
                : null;
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: "goal",
                team,
                teamId: team,
                player: scorer?.name,
                playerId: scorer?.id,
                assist: assister?.name,
                assistId: assister?.id,
              },
            ]);
            if (homeChance) setSimHomeScore((s) => s + 1);
            else setSimAwayScore((s) => s + 1);
          } else if (rand < sotThreshold) {
            // SHOT ON TARGET + SAVE — weighted by shooting
            const shooter = weightedPick(
              outfieldPlayers,
              (p) =>
                p.overall * 0.3 +
                (p.shooting || 50) * 0.5 +
                (p.pace || 50) * 0.2,
            );
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: "shot_on_target",
                team,
                teamId: team,
                player: shooter?.name,
                playerId: shooter?.id,
              },
            ]);
            if (otherGK)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "save",
                  team: otherTeamId,
                  teamId: otherTeamId,
                  player: otherGK.name,
                  playerId: otherGK.id,
                },
              ]);
          } else if (rand < sotOffThreshold) {
            // SHOT OFF TARGET — weighted by shooting
            const shooter = weightedPick(
              outfieldPlayers,
              (p) =>
                p.overall * 0.3 +
                (p.shooting || 50) * 0.5 +
                (p.pace || 50) * 0.2,
            );
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: "shot_off_target",
                team,
                teamId: team,
                player: shooter?.name,
                playerId: shooter?.id,
              },
            ]);
          } else if (rand < keyPassThreshold) {
            // KEY PASS — weighted by passing
            const passer = weightedPick(
              outfieldPlayers.filter(
                (p) => p.position === "MID" || p.position === "FWD",
              ),
              (p) =>
                (p.passing || 50) * 0.6 +
                (p.dribbling || 50) * 0.25 +
                p.overall * 0.15,
            );
            if (passer)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "key_pass",
                  team,
                  teamId: team,
                  player: passer.name,
                  playerId: passer.id,
                },
              ]);
          } else if (rand < dribbleThreshold) {
            // SUCCESSFUL DRIBBLE — weighted by dribbling/pace
            const dribbler = weightedPick(
              outfieldPlayers.filter(
                (p) => p.position === "MID" || p.position === "FWD",
              ),
              (p) =>
                (p.dribbling || 50) * 0.5 +
                (p.pace || 50) * 0.3 +
                p.overall * 0.2,
            );
            if (dribbler)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "successful_dribble",
                  team,
                  teamId: team,
                  player: dribbler.name,
                  playerId: dribbler.id,
                },
              ]);
          } else if (rand < tackleThreshold) {
            // TACKLE WON — weighted by defending/physical
            const tackler = weightedPick(
              outfieldPlayers.filter(
                (p) => p.position === "DEF" || p.position === "MID",
              ),
              defWeight,
            );
            if (tackler)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "tackle_won",
                  team,
                  teamId: team,
                  player: tackler.name,
                  playerId: tackler.id,
                },
              ]);
          } else if (rand < clearanceThreshold) {
            // CLEARANCE — weighted by defending
            const clearer = weightedPick(
              outfieldPlayers.filter((p) => p.position === "DEF"),
              defWeight,
            );
            if (clearer)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "clearance",
                  team,
                  teamId: team,
                  player: clearer.name,
                  playerId: clearer.id,
                },
              ]);
          } else if (rand < aerialThreshold) {
            // AERIAL DUEL WON — weighted by physical/defending
            const aerialPlayer = weightedPick(
              outfieldPlayers.filter(
                (p) => p.position === "DEF" || p.position === "FWD",
              ),
              (p) =>
                (p.physical || 50) * 0.5 +
                (p.defending || 50) * 0.3 +
                p.overall * 0.2,
            );
            if (aerialPlayer)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "aerial_duel_won",
                  team,
                  teamId: team,
                  player: aerialPlayer.name,
                  playerId: aerialPlayer.id,
                },
              ]);
          } else if (rand < ballRecoveryThreshold) {
            // BALL RECOVERY — weighted by defending/physical
            const recoverer = weightedPick(
              outfieldPlayers.filter(
                (p) => p.position === "MID" || p.position === "DEF",
              ),
              defWeight,
            );
            if (recoverer)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "ball_recovery",
                  team,
                  teamId: team,
                  player: recoverer.name,
                  playerId: recoverer.id,
                },
              ]);
          } else if (rand < cornerThreshold) {
            // CORNER
            setSimEvents((p) => [
              ...p,
              { minute: newTime, type: "corner", team, teamId: team },
            ]);
          } else if (rand < foulThreshold) {
            // FOUL — random weighted by overall
            const fouler = weightedPick(players, generalWeight);
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: "foul",
                team,
                teamId: team,
                player: fouler?.name,
                playerId: fouler?.id,
              },
            ]);
          } else if (rand < foulWonThreshold) {
            // FOUL WON — weighted by dribbling/pace
            const fouled = weightedPick(
              otherOutfield,
              (p) =>
                (p.dribbling || 50) * 0.4 +
                (p.pace || 50) * 0.3 +
                p.overall * 0.3,
            );
            if (fouled)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "foul_won",
                  team: otherTeamId,
                  teamId: otherTeamId,
                  player: fouled.name,
                  playerId: fouled.id,
                },
              ]);
          } else if (rand < freeKickThreshold) {
            // FREE KICK — weighted by passing/shooting
            const taker = weightedPick(
              outfieldPlayers,
              (p) =>
                (p.passing || 50) * 0.5 +
                (p.shooting || 50) * 0.3 +
                p.overall * 0.2,
            );
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: "free_kick",
                team,
                teamId: team,
                player: taker?.name,
                playerId: taker?.id,
              },
            ]);
          } else if (rand < blockedShotThreshold) {
            // BLOCKED SHOT — weighted by defending
            const blocker = weightedPick(
              otherOutfield.filter((p) => p.position === "DEF"),
              defWeight,
            );
            if (blocker)
              setSimEvents((p) => [
                ...p,
                {
                  minute: newTime,
                  type: "blocked_shot",
                  team: otherTeamId,
                  teamId: otherTeamId,
                  player: blocker.name,
                  playerId: blocker.id,
                },
              ]);
          } else if (rand < cardThreshold) {
            // CARD
            const cardTeam = Math.random() < 0.5 ? team : otherTeamId;
            const cPlayers = cardTeam === team ? starters : otherStarters;
            const cPlayer = weightedPick(cPlayers, generalWeight);
            const cType = Math.random() < 0.88 ? "yellow_card" : "red_card";
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: cType,
                team: cardTeam,
                teamId: cardTeam,
                player: cPlayer?.name,
                playerId: cPlayer?.id,
              },
            ]);

            // Track yellows and send off on red or 2nd yellow
            if (cPlayer) {
              let shouldSendOff = false;
              if (cType === "red_card") {
                shouldSendOff = true;
              } else {
                const prevYellows =
                  yellowCardTrackerRef.current.get(cPlayer.id) || 0;
                const newYellows = prevYellows + 1;
                yellowCardTrackerRef.current.set(cPlayer.id, newYellows);
                if (newYellows >= 2) shouldSendOff = true;
              }
              if (shouldSendOff && !bannedPlayersRef.current.has(cPlayer.id)) {
                bannedPlayersRef.current.set(cPlayer.id, {
                  teamId: cardTeam,
                  banGames: 2,
                });
                // RED CARD = SENT OFF. No replacement, team plays with fewer players.
                simSubbedOffRef.current.add(cPlayer.id);
                // Remove from starters array (team now has 10 or fewer)
                const isHomeTeam = cardTeam === match.homeTeam;
                const currentStarters = isHomeTeam
                  ? simStartersRef.current.home
                  : simStartersRef.current.away;
                const idx = currentStarters.findIndex(
                  (p) => p.id === cPlayer.id,
                );
                if (idx !== -1) currentStarters.splice(idx, 1);
              }
            }
          } else if (rand < interceptionThreshold) {
            // INTERCEPTION
            const intTeam = Math.random() < 0.5 ? team : otherTeamId;
            const intPlayers = (
              intTeam === team ? starters : otherStarters
            ).filter((p) => p.position !== "GK");
            const intPlayer = weightedPick(intPlayers, defWeight);
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: "interception",
                team: intTeam,
                teamId: intTeam,
                player: intPlayer?.name,
                playerId: intPlayer?.id,
              },
            ]);
          }
        }

        // ── Stamina-driven substitution check (every tick, both teams, max 5 each) ──
        if (newTime >= 45) {
          [match.homeTeam, match.awayTeam].forEach((subTeamId) => {
            const isHomeSub = subTeamId === match.homeTeam;
            const subCount = isHomeSub
              ? simSubCountRef.current.home
              : simSubCountRef.current.away;
            const bench = isHomeSub
              ? simBenchRef.current.home
              : simBenchRef.current.away;
            const currentStarters = isHomeSub
              ? simStartersRef.current.home
              : simStartersRef.current.away;

            if (subCount >= 5 || bench.length === 0) return;

            const outfieldStarters = currentStarters.filter(
              (p) =>
                p.position !== "GK" &&
                !simSubbedOffRef.current.has(p.id) &&
                !simSubbedOnRef.current.has(p.id),
            );
            if (outfieldStarters.length === 0) return;

            const sortedByFitness = [...outfieldStarters].sort((a, b) => {
              const aMax = (a.physical || 70) * 4;
              const bMax = (b.physical || 70) * 4;
              const aPct =
                ((simFitnessRef.current.get(a.id) ?? aMax) / aMax) * 100;
              const bPct =
                ((simFitnessRef.current.get(b.id) ?? bMax) / bMax) * 100;
              return aPct - bPct;
            });
            const lowestPlayer = sortedByFitness[0];
            const lowestMax = (lowestPlayer?.physical || 70) * 4;
            const lowestFitnessPct =
              ((simFitnessRef.current.get(lowestPlayer?.id) ?? lowestMax) /
                lowestMax) *
              100;

            let shouldSub = false;
            if (newTime >= 50 && newTime <= 75) {
              // Peak sub window: low threshold + high random chance
              if (lowestFitnessPct < 50) shouldSub = true;
              else if (Math.random() < 0.25) shouldSub = true;
            } else if (newTime >= 45 && newTime < 50) {
              if (lowestFitnessPct < 30) shouldSub = true;
              else if (Math.random() < 0.08) shouldSub = true;
            } else if (newTime > 75) {
              if (lowestFitnessPct < 40) shouldSub = true;
              else if (Math.random() < 0.2) shouldSub = true;
            }

            if (!shouldSub) return;

            const subOut = sortedByFitness[0];
            const samePosBench = bench.filter(
              (p) => p.position === subOut?.position,
            );
            const subIn =
              samePosBench.sort(
                (a, b) =>
                  (simFitnessRef.current.get(b.id) ?? b.fitness ?? 100) -
                  (simFitnessRef.current.get(a.id) ?? a.fitness ?? 100),
              )[0] ||
              bench.sort(
                (a, b) =>
                  (simFitnessRef.current.get(b.id) ?? b.fitness ?? 100) -
                  (simFitnessRef.current.get(a.id) ?? a.fitness ?? 100),
              )[0];
            if (!subOut || !subIn) return;

            simSubbedOffRef.current.add(subOut.id);
            const idx = currentStarters.findIndex((p) => p.id === subOut.id);
            if (idx !== -1) currentStarters[idx] = subIn;
            const benchIdx = bench.findIndex((p) => p.id === subIn.id);
            if (benchIdx !== -1) bench.splice(benchIdx, 1);
            // Sub keeps their current fitness from team screen, NOT reset to max
            const subMaxEnergy = (subIn.physical || 70) * 4;
            const subCurrentEnergy =
              ((subIn.fitness ?? 100) / 100) * subMaxEnergy;
            simFitnessRef.current.set(subIn.id, subCurrentEnergy);
            subIn.fitness = subIn.fitness ?? 100; // Keep current fitness display
            if (isHomeSub) simSubCountRef.current.home++;
            else simSubCountRef.current.away++;
            simSubbedOnRef.current.add(subIn.id);
            simAllParticipantsRef.current.push(subIn);
            simPlayerTeamMapRef.current.set(subIn.id, subTeamId);
            setSimEvents((p) => [
              ...p,
              {
                minute: newTime,
                type: "substitution",
                team: subTeamId,
                teamId: subTeamId,
                playerOut: subOut.name,
                playerOutId: subOut.id,
                playerIn: subIn.name,
                playerInId: subIn.id,
                player: subIn.name,
              },
            ]);
          });
        }

        // ── Live rating update every 10 game-minutes ──
        if (newTime > 0 && newTime % 10 === 0) {
          setSimEvents((prev) => {
            // Build tallies from all events so far
            const tallies = {};
            const ensure = (pid) => {
              if (!tallies[pid]) tallies[pid] = { ...EMPTY_TALLY };
              return tallies[pid];
            };
            prev.forEach((ev) => {
              if (ev.type === "match_rating") return;
              const pid = ev.playerId;
              const aid = ev.assistId;
              switch (ev.type) {
                case "goal":
                  if (pid) {
                    ensure(pid).goals++;
                    ensure(pid).shotOnTarget++;
                  }
                  if (aid) ensure(aid).assists++;
                  break;
                case "shot_on_target":
                  if (pid) ensure(pid).shotOnTarget++;
                  break;
                case "shot_off_target":
                  if (pid) ensure(pid).shotOffTarget++;
                  break;
                case "save":
                  if (pid) ensure(pid).saves++;
                  break;
                case "yellow_card":
                  if (pid) ensure(pid).yellowCards++;
                  break;
                case "red_card":
                  if (pid) ensure(pid).redCards++;
                  break;
                case "foul":
                  if (pid) ensure(pid).fouls++;
                  break;
                case "foul_won":
                  if (pid) ensure(pid).foulsWon++;
                  break;
                case "key_pass":
                  if (pid) ensure(pid).keyPasses++;
                  break;
                case "successful_dribble":
                  if (pid) ensure(pid).successfulDribbles++;
                  break;
                case "tackle_won":
                  if (pid) ensure(pid).tacklesWon++;
                  break;
                case "clearance":
                  if (pid) ensure(pid).clearances++;
                  break;
                case "aerial_duel_won":
                  if (pid) ensure(pid).aerialDuelsWon++;
                  break;
                case "ball_recovery":
                  if (pid) ensure(pid).ballRecoveries++;
                  break;
                case "interception":
                  if (pid) ensure(pid).interceptions++;
                  break;
                case "blocked_shot":
                  if (pid) ensure(pid).blockedShots++;
                  break;
              }
            });

            // Generate pass stats proportional to game time (ACTIVE players only)
            // Subbed-off players are excluded so their rating freezes at the point of substitution
            const allRatingParticipants = simAllParticipantsRef.current;
            const activeForPasses = allRatingParticipants.filter(
              (p) => !simSubbedOffRef.current.has(p.id),
            );
            activeForPasses.forEach((p) => {
              const t = ensure(p.id);
              const passRate =
                p.position === "MID"
                  ? 0.55
                  : p.position === "DEF"
                    ? 0.45
                    : p.position === "FWD"
                      ? 0.3
                      : 0.15;
              const expectedPasses = Math.floor(newTime * passRate);
              if (t.passesAttempted < expectedPasses) {
                const newPasses = expectedPasses - t.passesAttempted;
                const baseAcc =
                  p.position === "DEF"
                    ? 0.87
                    : p.position === "MID"
                      ? 0.84
                      : p.position === "GK"
                        ? 0.75
                        : 0.78;
                t.passesAttempted += newPasses;
                t.passesCompleted += Math.round(
                  newPasses * (baseAcc + (Math.random() * 0.1 - 0.05)),
                );
              }
            });

            // Goals conceded for GKs
            const homeGoals = prev.filter(
              (e) => e.type === "goal" && e.teamId === match.homeTeam,
            ).length;
            const awayGoals = prev.filter(
              (e) => e.type === "goal" && e.teamId === match.awayTeam,
            ).length;
            const homeGK = simStartersRef.current.home.find(
              (p) => p.position === "GK",
            );
            const awayGK = simStartersRef.current.away.find(
              (p) => p.position === "GK",
            );
            if (homeGK) {
              ensure(homeGK.id).goalsConceded = awayGoals;
              ensure(homeGK.id).cleanSheet = awayGoals === 0 ? 1 : 0;
            }
            if (awayGK) {
              ensure(awayGK.id).goalsConceded = homeGoals;
              ensure(awayGK.id).cleanSheet = homeGoals === 0 ? 1 : 0;
            }

            // Compute ratings for ALL participants (including subbed-off players)
            const withoutRatings = prev.filter(
              (e) => e.type !== "match_rating",
            );
            const ratingEvents = allRatingParticipants.map((p) => ({
              minute: newTime,
              type: "match_rating",
              statType: "match_rating",
              team: simPlayerTeamMapRef.current.get(p.id) || match.homeTeam,
              teamId: simPlayerTeamMapRef.current.get(p.id) || match.homeTeam,
              player: p.name,
              playerId: p.id,
              rating: computeMatchRating(tallies[p.id], p.position),
            }));

            return [...withoutRatings, ...ratingEvents];
          });
        }

        // ── Drain live energy each tick (skip subbed-off players) ──
        // Energy system: max = 4 * physical attribute, drain = 2/min base (GK 0.15)
        // Modified by intensity and mentality (computed above before setSimTime)

        const allStartersForFitness = [
          ...simStartersRef.current.home,
          ...simStartersRef.current.away,
        ];
        allStartersForFitness.forEach((p) => {
          if (simSubbedOffRef.current.has(p.id)) return; // skip subbed-off
          const cur = simFitnessRef.current.get(p.id) ?? (p.physical || 70) * 4;
          const isHome = simStartersRef.current.home.some(
            (hp) => hp.id === p.id,
          );
          const drainMod = isHome ? homeDrainMod : awayDrainMod;
          // Base drain: GK 0.15/min, others 2/min, modified by intensity+mentality
          const baseDrain = p.position === "GK" ? 0.15 : 2;
          const drain = Math.max(0.05, baseDrain + drainMod);
          const drained = Math.max(0, cur - drain - Math.random() * 0.1);
          simFitnessRef.current.set(p.id, drained);
          // Convert energy to percentage for display (stamina bar)
          const maxEnergy = (p.physical || 70) * 4;
          p.fitness = Math.round((drained / maxEnergy) * 100);
        });

        if (newTime >= 90 + Math.floor(Math.random() * 5)) {
          clearInterval(simInterval.current);
          setSimFinished(true);
        }
        return newTime;
      });
    }, 120 / Math.max(1, simSpeed));
    return () => {
      if (simInterval.current) clearInterval(simInterval.current);
    };
  }, [simMode, simFinished, simSpeed]);

  // ── Highlight banner: react to the newest sim event ──
  useEffect(() => {
    if (!simMode || simEvents.length === 0) return;
    const latest = simEvents[simEvents.length - 1];
    const side = latest.teamId === match?.homeTeam ? "home" : "away";
    let highlight = null;
    switch (latest.type) {
      case "goal":
        highlight = { kind: "goal", side, label: "GOAL!", player: latest.player };
        break;
      case "yellow_card":
        highlight = { kind: "card", card: "yellow", side, label: "YELLOW CARD", player: latest.player };
        break;
      case "red_card":
        highlight = { kind: "card", card: "red", side, label: "RED CARD", player: latest.player };
        break;
      case "substitution":
        highlight = { kind: "sub", side, label: "SUBSTITUTION", player: latest.playerIn || latest.player };
        break;
      case "corner":
        highlight = { kind: "corner", side, label: "CORNER" };
        break;
      case "penalty":
        highlight = { kind: "penalty", side, label: "PENALTY" };
        break;
      case "save":
        highlight = { kind: "save", side, label: "SAVE", player: latest.player };
        break;
      default:
        break;
    }
    if (!highlight) return;
    setSimHighlight(highlight);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setSimHighlight(null), 2200);
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, [simEvents.length, simMode, match?.homeTeam]);

  // Kickoff / half-time / full-time banners
  useEffect(() => {
    if (!simMode) return;
    let banner = null;
    if (simTime === 0) banner = { kind: "kickoff", label: "KICK OFF" };
    else if (simTime === 45) banner = { kind: "halftime", label: "HALF TIME" };
    else if (simFinished) banner = { kind: "fulltime", label: "FULL TIME" };
    if (!banner) return;
    setSimHighlight(banner);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setSimHighlight(null), 2400);
  }, [simTime, simFinished, simMode]);

  const handleFinishMatch = useCallback(() => {
    // Capture end-of-match energy percentages for all starters (before UPDATE_STAMINA overwrites them)
    const endOfMatchEnergy = {};
    [...simStartersRef.current.home, ...simStartersRef.current.away].forEach(
      (p) => {
        const maxEnergy = (p.physical || 70) * 4;
        const simEnergy = simFitnessRef.current.get(p.id);
        if (simEnergy != null) {
          endOfMatchEnergy[p.id] = Math.round((simEnergy / maxEnergy) * 100);
        }
      },
    );
    // Also capture subbed-in players
    simAllParticipantsRef.current.forEach((p) => {
      if (!endOfMatchEnergy[p.id]) {
        const maxEnergy = (p.physical || 70) * 4;
        const simEnergy = simFitnessRef.current.get(p.id);
        if (simEnergy != null) {
          endOfMatchEnergy[p.id] = Math.round((simEnergy / maxEnergy) * 100);
        }
      }
    });

    const finalMatch = {
      ...match,
      homeScore: simHomeScore,
      awayScore: simAwayScore,
      played: true,
      events: simEvents,
      playerEnergy: endOfMatchEnergy, // store end-of-match energy % for display
      matchStats: {
        possession: [50, 50], // will be updated after event tallying
        shots: [0, 0],
        shotsOnTarget: [0, 0],
        corners: [0, 0],
        fouls: [0, 0],
        yellowCards: [0, 0],
        redCards: [0, 0],
        passes: [0, 0],
        tackles: [0, 0],
        saves: [0, 0],
        interceptions: [0, 0],
        clearances: [0, 0],
        blocks: [0, 0],
        aerialDuelsWon: [0, 0],
        ballRecoveries: [0, 0],
        dribbles: [0, 0],
        keyPasses: [0, 0],
      },
    };

    // Tally events into matchStats
    simEvents.forEach((ev) => {
      const idx =
        ev.team === match.homeTeam || ev.teamId === match.homeTeam ? 0 : 1;
      if (ev.type === "goal") {
        finalMatch.matchStats.shotsOnTarget[idx]++;
        finalMatch.matchStats.shots[idx]++;
      }
      if (ev.type === "shot_on_target") {
        finalMatch.matchStats.shotsOnTarget[idx]++;
        finalMatch.matchStats.shots[idx]++;
      }
      if (ev.type === "shot_off_target") finalMatch.matchStats.shots[idx]++;
      if (ev.type === "blocked_shot") {
        finalMatch.matchStats.blocks[idx]++;
        finalMatch.matchStats.shots[idx]++;
      }
      if (ev.type === "save") finalMatch.matchStats.saves[idx]++;
      if (ev.type === "yellow_card") finalMatch.matchStats.yellowCards[idx]++;
      if (ev.type === "red_card") finalMatch.matchStats.redCards[idx]++;
      if (ev.type === "corner") finalMatch.matchStats.corners[idx]++;
      if (ev.type === "foul") finalMatch.matchStats.fouls[idx]++;
      if (ev.type === "interception")
        finalMatch.matchStats.interceptions[idx]++;
      if (ev.type === "clearance") finalMatch.matchStats.clearances[idx]++;
      if (ev.type === "aerial_duel_won")
        finalMatch.matchStats.aerialDuelsWon[idx]++;
      if (ev.type === "ball_recovery")
        finalMatch.matchStats.ballRecoveries[idx]++;
      if (ev.type === "successful_dribble")
        finalMatch.matchStats.dribbles[idx]++;
      if (ev.type === "key_pass") finalMatch.matchStats.keyPasses[idx]++;
      if (ev.type === "tackle_won") finalMatch.matchStats.tackles[idx]++;
    });

    const updatedMatches = state.matches.map((m) =>
      m.id === match.id ? finalMatch : m,
    );
    let updatedLeague = updateLeagueTable(
      state.league,
      finalMatch,
      state.teams,
    );
    updatedLeague.sort(
      (a, b) =>
        b.points - a.points ||
        b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst),
    );
    // NOTE: We defer the UPDATE_MATCHES_AND_LEAGUE dispatch until after match_rating
    // events are computed, so the Redux store gets the complete match with ratings.

    const trackStat = (playerId, statType, minute, extra) => {
      if (!playerId) return;
      dispatch({
        type: "UPDATE_PLAYER_STATS",
        payload: {
          playerId,
          statType,
          week: match.week,
          season: state.currentSeason,
          minute: minute || 0,
          matchId: match.id,
          ...(extra || {}),
        },
      });
    };

    const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
    const opponentTeam = state.teams.find(
      (t) =>
        t.id ===
        (match.homeTeam === state.playerTeam ? match.awayTeam : match.homeTeam),
    );

    // Track ALL event types for BOTH teams + compute per-player tallies for ratings
    const playerTallies = {};
    const ensureTally = (pid) => {
      if (!playerTallies[pid]) playerTallies[pid] = { ...EMPTY_TALLY };
      return playerTallies[pid];
    };

    simEvents.forEach((ev) => {
      const pid = ev.playerId;
      const aid = ev.assistId;
      switch (ev.type) {
        case "goal":
          if (pid) {
            trackStat(pid, "goal", ev.minute);
            trackStat(pid, "shot_on_target", ev.minute);
            ensureTally(pid).goals++;
            ensureTally(pid).shotOnTarget++;
          }
          if (aid) {
            trackStat(aid, "assist", ev.minute);
            ensureTally(aid).assists++;
          }
          break;
        case "shot_on_target":
          if (pid) {
            trackStat(pid, "shot_on_target", ev.minute);
            ensureTally(pid).shotOnTarget++;
          }
          break;
        case "shot_off_target":
          if (pid) {
            trackStat(pid, "shot_off_target", ev.minute);
            ensureTally(pid).shotOffTarget++;
          }
          break;
        case "save":
          if (pid) {
            trackStat(pid, "save", ev.minute);
            ensureTally(pid).saves++;
          }
          break;
        case "yellow_card":
          if (pid) {
            trackStat(pid, "yellow_card", ev.minute);
            ensureTally(pid).yellowCards++;
          }
          break;
        case "red_card":
          if (pid) {
            trackStat(pid, "red_card", ev.minute);
            ensureTally(pid).redCards++;
          }
          break;
        case "foul":
          if (pid) {
            trackStat(pid, "foul", ev.minute);
            ensureTally(pid).fouls++;
          }
          break;
        case "foul_won":
          if (pid) {
            trackStat(pid, "foul_won", ev.minute);
            ensureTally(pid).foulsWon++;
          }
          break;
        case "key_pass":
          if (pid) {
            trackStat(pid, "key_pass", ev.minute);
            ensureTally(pid).keyPasses++;
          }
          break;
        case "successful_dribble":
          if (pid) {
            trackStat(pid, "successful_dribble", ev.minute);
            ensureTally(pid).successfulDribbles++;
          }
          break;
        case "tackle_won":
          if (pid) {
            trackStat(pid, "successful_tackle", ev.minute);
            ensureTally(pid).tacklesWon++;
          }
          break;
        case "clearance":
          if (pid) {
            trackStat(pid, "clearance", ev.minute);
            ensureTally(pid).clearances++;
          }
          break;
        case "aerial_duel_won":
          if (pid) {
            trackStat(pid, "aerial_duel_won", ev.minute);
            ensureTally(pid).aerialDuelsWon++;
          }
          break;
        case "ball_recovery":
          if (pid) {
            trackStat(pid, "ball_recovery", ev.minute);
            ensureTally(pid).ballRecoveries++;
          }
          break;
        case "interception":
          if (pid) {
            trackStat(pid, "interception", ev.minute);
            ensureTally(pid).interceptions++;
          }
          break;
        case "blocked_shot":
          if (pid) {
            trackStat(pid, "blocked_shot", ev.minute);
            ensureTally(pid).blockedShots++;
          }
          break;
      }
    });

    // Track appearance, captain, passes, and match rating for BOTH teams
    const homeTeamObj = teamById(state, match.homeTeam);
    const awayTeamObj = teamById(state, match.awayTeam);
    const allRatingEvents = [];
    [homeTeamObj, awayTeamObj].forEach((team) => {
      if (!team) return;
      const teamStarters = getStartingEleven(team, team?.formation || "4-4-2");

      // Build list of all participating players (starters + subbed-in)
      const allParticipants = [...teamStarters];
      const subbedInIds = new Set();
      const subbedOutMinute = {}; // playerId → minute subbed out
      const subbedInMinute = {}; // playerId → minute subbed in
      simEvents
        .filter((e) => e.type === "substitution" && e.teamId === team.id)
        .forEach((ev) => {
          if (ev.playerOutId) subbedOutMinute[ev.playerOutId] = ev.minute || 90;
          if (ev.playerInId) {
            const subPlayer = team.players.find((p) => p.id === ev.playerInId);
            if (
              subPlayer &&
              !allParticipants.some((p) => p.id === subPlayer.id)
            ) {
              allParticipants.push(subPlayer);
              subbedInIds.add(subPlayer.id);
              subbedInMinute[subPlayer.id] = ev.minute || 45;
            }
          }
        });

      // Initialize tallies for ALL participants so they always have a rating
      allParticipants.forEach((p) => ensureTally(p.id));

      allParticipants.forEach((p) => {
        // Calculate correct minutes played
        const isSubIn = subbedInIds.has(p.id);
        const outMin = subbedOutMinute[p.id];
        let mp;
        if (isSubIn) {
          mp = 90 - (subbedInMinute[p.id] || 45);
        } else if (outMin != null) {
          mp = outMin;
        } else {
          mp = 90;
        }
        mp = Math.max(1, mp);

        trackStat(p.id, "appearance", 0);
        trackStat(p.id, "minutes_played", mp, { minutes: mp });
        // Pass stats for all participants — also update tallies for rating
        const passes = Math.round(
          (15 + Math.floor(Math.random() * 30)) * (mp / 90),
        );
        const completed = Math.floor(passes * (0.75 + Math.random() * 0.2));
        for (let i = 0; i < passes; i++)
          trackStat(
            p.id,
            Math.random() < completed / passes
              ? "successful_pass"
              : "failed_pass",
            Math.floor(Math.random() * mp) + 1,
          );
        // Feed pass totals into tallies so rating accounts for them
        const t = ensureTally(p.id);
        t.passesAttempted += passes;
        t.passesCompleted += completed;
        // Generate some dribble attempts for attackers/midfielders
        if (p.position === "FWD" || p.position === "MID") {
          const dribbles = Math.round(
            (1 + Math.floor(Math.random() * 4)) * (mp / 90),
          );
          const succDribbles = Math.floor(
            dribbles * (0.5 + Math.random() * 0.3),
          );
          t.successfulDribbles += succDribbles;
          t.failedDribbles += dribbles - succDribbles;
          for (let i = 0; i < succDribbles; i++)
            trackStat(
              p.id,
              "successful_dribble",
              Math.floor(Math.random() * mp) + 1,
            );
        }
        // Generate some tackles for defenders/midfielders
        if (p.position === "DEF" || p.position === "MID") {
          const tackles = Math.round(
            (1 + Math.floor(Math.random() * 4)) * (mp / 90),
          );
          const succTackles = Math.floor(tackles * (0.6 + Math.random() * 0.2));
          t.tacklesWon += succTackles;
          for (let i = 0; i < succTackles; i++)
            trackStat(
              p.id,
              "successful_tackle",
              Math.floor(Math.random() * mp) + 1,
            );
        }
      });

      // Captain tracking
      if (team.captain) {
        const captainPlayer = teamStarters.find((p) => p.id === team.captain);
        if (captainPlayer) trackStat(captainPlayer.id, "captain_game", 0);
      }

      // Clean sheet / goals conceded for GK (BEFORE rating computation so tallies reflect it)
      const gk = teamStarters.find((p) => p.position === "GK");
      if (gk) {
        const isHome = team.id === match.homeTeam;
        const goalsConceded = isHome ? simAwayScore : simHomeScore;
        if (goalsConceded === 0) {
          trackStat(gk.id, "clean_sheet", 0);
          ensureTally(gk.id).cleanSheet = 1;
        }
        trackStat(gk.id, "goals_conceded", 0, { goals: goalsConceded });
        ensureTally(gk.id).goalsConceded = goalsConceded;
      }

      // Compute and store match rating for each participant (starters + subbed-in)
      allParticipants.forEach((p) => {
        const tally = playerTallies[p.id] || EMPTY_TALLY;
        const rating = computeMatchRating(tally, p.position);
        trackStat(p.id, "match_rating", 0, { rating });
        allRatingEvents.push({
          minute: 90,
          type: "match_rating",
          team: team.id,
          teamId: team.id,
          player: p.name,
          playerId: p.id,
          rating,
        });
      });
    });

    // Single replacement of match_rating events (AFTER both teams are processed)
    // This prevents the second team's iteration from stripping the first team's ratings
    finalMatch.events = [
      ...finalMatch.events.filter((e) => e.type !== "match_rating"),
      ...allRatingEvents,
    ];
    setSimEvents((prev) => [
      ...prev.filter((e) => e.type !== "match_rating"),
      ...allRatingEvents,
    ]);

    // Fill in missing stats from player tallies (no random filler — keep stats consistent)
    // Passes and tackles: sum from individual player tallies
    let homePasses = 0,
      awayPasses = 0,
      homeTackles = 0,
      awayTackles = 0;
    Object.entries(playerTallies).forEach(([pid, t]) => {
      const isHome = simStartersRef.current.home.some((p) => p.id === pid);
      if (isHome) {
        homePasses += t.passesAttempted;
        homeTackles += t.tacklesWon;
      } else {
        awayPasses += t.passesAttempted;
        awayTackles += t.tacklesWon;
      }
    });
    finalMatch.matchStats.passes[0] = homePasses;
    finalMatch.matchStats.passes[1] = awayPasses;
    finalMatch.matchStats.tackles[0] = homeTackles;
    finalMatch.matchStats.tackles[1] = awayTackles;
    // Saves: consistent with opponent shots on target minus goals
    finalMatch.matchStats.saves[0] = Math.max(
      finalMatch.matchStats.saves[0],
      finalMatch.matchStats.shotsOnTarget[1] - simAwayScore,
    );
    finalMatch.matchStats.saves[1] = Math.max(
      finalMatch.matchStats.saves[1],
      finalMatch.matchStats.shotsOnTarget[0] - simHomeScore,
    );
    // Possession from play event counts (consistent with live Stats tab computation)
    const POSSESSION_EVENT_TYPES_FINAL = new Set([
      "goal",
      "shot_on_target",
      "shot_off_target",
      "blocked_shot",
      "save",
      "key_pass",
      "successful_dribble",
      "tackle_won",
      "clearance",
      "aerial_duel_won",
      "ball_recovery",
      "interception",
      "corner",
      "free_kick",
      "throw_in",
      "foul",
      "foul_won",
    ]);
    let homePossEvents = 0,
      awayPossEvents = 0;
    finalMatch.events.forEach((ev) => {
      if (ev.type === "match_rating" || ev.type === "substitution") return;
      if (!POSSESSION_EVENT_TYPES_FINAL.has(ev.type)) return;
      const isH = ev.team === match.homeTeam || ev.teamId === match.homeTeam;
      if (isH) homePossEvents++;
      else awayPossEvents++;
    });
    const totalPossEvents = homePossEvents + awayPossEvents;
    finalMatch.matchStats.possession =
      totalPossEvents > 0
        ? [
            Math.round((homePossEvents / totalPossEvents) * 100),
            100 - Math.round((homePossEvents / totalPossEvents) * 100),
          ]
        : [50, 50];

    // Compute the fully-updated match list (with match_rating events)
    // This will be the base for the final dispatch after AI matches are processed
    const finalUpdatedMatches = state.matches.map((m) =>
      m.id === match.id ? { ...finalMatch } : m,
    );

    const trustChange = calculateTrustChange(
      state.playerTeam,
      finalMatch,
      state.teams,
      state,
    );
    if (trustChange !== 0) {
      const n = Math.max(0, Math.min(100, state.managerTrust + trustChange));
      dispatch({
        type: "UPDATE_TRUST",
        payload: { trust: n, change: trustChange },
      });
    }

    // Apply 2-game bans for players sent off (red card or 2 yellows)
    bannedPlayersRef.current.forEach(({ teamId }, playerId) => {
      const team = teamById(state, teamId);
      if (team) {
        const player = team.players.find((p) => p.id === playerId);
        if (player) {
          player.suspended = 2;
          player.suspensionAge = 0; // new ban — REDUCE_SUSPENSIONS won't decrement this week
          // Send suspension mail if it's the player's team
          if (teamId === state.playerTeam) {
            dispatch({
              type: gameActions.ADD_MAIL,
              payload: {
                id: `susp_${playerId}_${Date.now()}`,
                subject: `Suspension: ${player.name}`,
                body: `${player.name} has been suspended for 2 games following a red card in the match. They will be unavailable for selection until the suspension is served.`,
                type: "suspension",
                read: false,
                week: state.currentWeek,
                season: state.currentSeason,
                timestamp: Date.now(),
              },
            });
          }
        }
      }
    });

    dispatch({ type: gameActions.REDUCE_SUSPENSIONS, payload: {} });
    dispatch({ type: gameActions.REDUCE_INJURIES, payload: {} });

    [homeTeamObj, awayTeamObj].forEach((team) => {
      if (!team) return;
      const starters = team.players
        .filter((p) => !p.injured && !p.suspended)
        .slice(0, 11);
      const bench = team.players
        .filter((p) => !p.injured && !p.suspended)
        .slice(11);
      const staminaUpdates = {};
      starters.forEach((p) => {
        const maxEnergy = (p.physical || 70) * 4;
        const simEnergy = simFitnessRef.current.get(p.id);
        if (simEnergy != null) {
          // Energy system: permanent loss = 50% of energy used during match
          const energyUsed = maxEnergy - simEnergy;
          const permanentLoss = energyUsed * 0.5;
          const newEnergy = Math.max(0, maxEnergy - permanentLoss);
          // Convert to fitness percentage for storage (0-100)
          staminaUpdates[p.id] = Math.round((newEnergy / maxEnergy) * 100);
        } else {
          // Fallback for AI teams: apply drain based on minutes played
          const drainMod =
            ((team.intensity || 50) - 50) / 100 +
            (team.mentality === "offensive"
              ? 0.5
              : team.mentality === "defensive"
                ? -0.5
                : 0);
          const baseDrain = p.position === "GK" ? 0.15 : 2;
          const totalDrain = (baseDrain + drainMod) * 90;
          const permanentLoss = totalDrain * 0.25;
          const newEnergy = Math.max(0, maxEnergy - permanentLoss);
          staminaUpdates[p.id] = Math.round((newEnergy / maxEnergy) * 100);
        }
      });
      bench.forEach((p) => {
        const maxEnergy = (p.physical || 70) * 4;
        const currentFitness = p.fitness ?? 100;
        const currentEnergy = (currentFitness / 100) * maxEnergy;
        // Check if this bench player was subbed on during the match
        const subOnEvt = simEvents.find(
          (e) => e.type === "substitution" && e.playerInId === p.id,
        );
        if (subOnEvt) {
          // Subbed on — drain based on minutes played
          const minutesPlayed = 90 - (subOnEvt.minute || 45);
          const drainMod =
            ((team.intensity || 50) - 50) / 100 +
            (team.mentality === "offensive"
              ? 0.5
              : team.mentality === "defensive"
                ? -0.5
                : 0);
          const baseDrain = p.position === "GK" ? 0.15 : 2;
          const totalDrain =
            Math.max(0.05, baseDrain + drainMod) * minutesPlayed;
          const permanentLoss = totalDrain * 0.5;
          const newEnergy = Math.max(0, maxEnergy - permanentLoss);
          staminaUpdates[p.id] = Math.round((newEnergy / maxEnergy) * 100);
        } else {
          // Didn't play — bench recovery: 25% of max energy
          const recovered = Math.min(
            maxEnergy,
            currentEnergy + maxEnergy * 0.25,
          );
          staminaUpdates[p.id] = Math.round((recovered / maxEnergy) * 100);
        }
      });
      dispatch({
        type: gameActions.UPDATE_STAMINA,
        payload: { teamId: team.id, updates: staminaUpdates },
      });
    });

    const aiMatches = simulateWeekMatches(
      finalUpdatedMatches,
      state.teams,
      match.week,
    );
    // Build finalMatches from finalUpdatedMatches (has match_rating events)
    // NOT from updatedMatches (which has stale finalMatch without ratings)
    let finalMatches = finalUpdatedMatches;
    let finalLeague = updatedLeague;
    aiMatches.forEach((am) => {
      finalMatches = finalMatches.map((m) => (m.id === am.id ? am : m));
      finalLeague = updateLeagueTable(finalLeague, am, state.teams);
    });
    finalLeague.sort(
      (a, b) =>
        b.points - a.points ||
        b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst),
    );
    dispatch({
      type: "UPDATE_MATCHES_AND_LEAGUE",
      payload: { matches: finalMatches, league: finalLeague },
    });

    // Persist AI team formations from selectBestFormation (simulateMatch mutates team objects)
    const aiTeamIds = new Set();
    aiMatches.forEach((am) => {
      aiTeamIds.add(am.homeTeam);
      aiTeamIds.add(am.awayTeam);
    });

    // ── Energy drain for AI-vs-AI teams ──
    aiMatches.forEach((am) => {
      [am.homeTeam, am.awayTeam].forEach((teamId) => {
        // Skip the user match teams (already drained above)
        if (teamId === match.homeTeam || teamId === match.awayTeam) return;
        const team = teamById(state, teamId);
        if (!team) return;

        const subEvents = (am.events || []).filter(
          (e) => e.type === "substitution",
        );
        const subbedInIds = new Set(
          subEvents.map((e) => e.playerInId).filter(Boolean),
        );
        const subbedOutMinute = {};
        const subbedInMinute = {};
        subEvents.forEach((e) => {
          if (e.playerOutId) subbedOutMinute[e.playerOutId] = e.minute || 90;
          if (e.playerInId) subbedInMinute[e.playerInId] = e.minute || 45;
        });

        const teamStarters = team.players
          .filter((p) => !p.injured && !p.suspended)
          .slice(0, 11);
        const teamBench = team.players
          .filter((p) => !p.injured && !p.suspended)
          .slice(11);
        const aiStaminaUpdates = {};

        teamStarters.forEach((p) => {
          const maxEnergy = (p.physical || 70) * 4;
          const outMin = subbedOutMinute[p.id];
          const minutesPlayed = outMin != null ? outMin : 90;
          const drainMod =
            ((team.intensity || 50) - 50) / 100 +
            (team.mentality === "offensive"
              ? 0.5
              : team.mentality === "defensive"
                ? -0.5
                : 0);
          const baseDrain = p.position === "GK" ? 0.15 : 2;
          const totalDrain =
            Math.max(0.05, baseDrain + drainMod) * minutesPlayed;
          const permanentLoss = totalDrain * 0.5;
          const newEnergy = Math.max(0, maxEnergy - permanentLoss);
          aiStaminaUpdates[p.id] = Math.round((newEnergy / maxEnergy) * 100);
        });

        teamBench.forEach((p) => {
          const maxEnergy = (p.physical || 70) * 4;
          const currentFitness = p.fitness ?? 100;
          const currentEnergy = (currentFitness / 100) * maxEnergy;
          if (subbedInIds.has(p.id)) {
            const minutesPlayed = 90 - (subbedInMinute[p.id] || 45);
            const drainMod =
              ((team.intensity || 50) - 50) / 100 +
              (team.mentality === "offensive"
                ? 0.5
                : team.mentality === "defensive"
                  ? -0.5
                  : 0);
            const baseDrain = 2;
            const totalDrain =
              Math.max(0.05, baseDrain + drainMod) * minutesPlayed;
            const permanentLoss = totalDrain * 0.5;
            const newEnergy = Math.max(0, maxEnergy - permanentLoss);
            aiStaminaUpdates[p.id] = Math.round((newEnergy / maxEnergy) * 100);
          } else {
            const recovered = Math.min(
              maxEnergy,
              currentEnergy + maxEnergy * 0.25,
            );
            aiStaminaUpdates[p.id] = Math.round((recovered / maxEnergy) * 100);
          }
        });

        dispatch({
          type: gameActions.UPDATE_STAMINA,
          payload: { teamId: team.id, updates: aiStaminaUpdates },
        });
      });
    });

    aiTeamIds.forEach((teamId) => {
      const team = teamById(state, teamId);
      if (team?.formation) {
        dispatch({
          type: gameActions.UPDATE_FORMATION,
          payload: { teamId, formation: team.formation },
        });
      }
    });

    // Track AI match player stats and compute ratings
    const aiRatings = [];
    let latestMatches = finalMatches; // track the most up-to-date matches array
    if (aiMatches.length > 0) {
      const { statActions, allRatings, updatedMatches } = processAIMatchStats(
        aiMatches,
        state.teams,
        state.currentSeason,
      );
      // Batch dispatch all AI stats in a single reducer pass (~100x faster)
      if (statActions.length > 0) {
        dispatch({
          type: "BATCH_UPDATE_PLAYER_STATS",
          payload: statActions,
        });
      }
      aiRatings.push(...allRatings);
      // Re-dispatch matches with match_rating events appended to AI matches
      if (updatedMatches && updatedMatches.length > 0) {
        const matchesWithRatings = finalMatches.map(
          (m) => updatedMatches.find((um) => um.id === m.id) || m,
        );
        latestMatches = matchesWithRatings;
        dispatch({
          type: "UPDATE_MATCHES_AND_LEAGUE",
          payload: { matches: matchesWithRatings, league: finalLeague },
        });
      }
    }

    // Collect user match ratings from the final events
    const userRatings = [];
    [homeTeamObj, awayTeamObj].forEach((team) => {
      if (!team) return;
      const starters = getStartingEleven(team, team?.formation || "4-4-2");
      starters.forEach((p) => {
        const tally = playerTallies[p.id] || EMPTY_TALLY;
        userRatings.push({
          playerId: p.id,
          teamId: team.id,
          teamName: team.name,
          position: p.position,
          rating: computeMatchRating(tally, p.position),
          matchId: match.id,
          playerName: p.name,
        });
      });
    });

    // Generate TOTW from ALL played matches this week (not just newly-simulated ones).
    // Some AI matches may have been simulated by MatchScreen before the user played,
    // so simulateWeekMatches would skip them. Instead, read match_rating events from
    // every played match for the week.
    const allWeekRatings = [];
    latestMatches
      .filter((m) => m.week === match.week && m.played)
      .forEach((m) => {
        const ratingEvents = (m.events || []).filter(
          (e) => e.type === "match_rating",
        );
        ratingEvents.forEach((e) => {
          const team = teamById(state, e.teamId);
          const player = team?.players?.find((p) => p.id === e.playerId);
          allWeekRatings.push({
            playerId: e.playerId,
            teamId: e.teamId,
            teamName: team?.name || "Unknown",
            position: player?.position || "MID",
            rating: e.rating,
            matchId: m.id,
            playerName: e.player,
          });
        });
      });
    const totw = generateTOTW(allWeekRatings, match.week);
    if (totw) {
      dispatch({ type: gameActions.SET_TOTW, payload: totw });
      // Send TOTW mail if any player's team is the user's team
      const myTeamTOTW = totw.entries.filter(
        (e) => e.teamId === state.playerTeam,
      );
      if (myTeamTOTW.length > 0) {
        const names = myTeamTOTW.map((e) => e.playerName).join(", ");
        dispatch({
          type: gameActions.ADD_MAIL,
          payload: {
            id: `totw_${match.week}_${Date.now()}`,
            subject: `Team of the Week - Week ${match.week}`,
            body: `Congratulations! ${names} ${myTeamTOTW.length > 1 ? "have" : "has"} been selected for the Team of the Week for Week ${match.week}. Great performance on the pitch!`,
            type: "totw",
            read: false,
            week: state.currentWeek,
            season: state.currentSeason,
            timestamp: Date.now(),
          },
        });
      }
    }

    // ── Debug: print complete stats for ALL players on my team ──
    const myTeam =
      state.playerTeam === match.homeTeam ? homeTeamObj : awayTeamObj;
    const myStarters = getStartingEleven(myTeam, myTeam?.formation || "4-4-2");
    myStarters.forEach((p) => {
      const t = playerTallies[p.id] || EMPTY_TALLY;
      const computedRating = computeMatchRating(t, p.position);
      // Find what rating was stored in match_rating events
      const storedEvt = (finalMatch.events || []).find(
        (e) => e.type === "match_rating" && e.playerId === p.id,
      );
      const storedRating = storedEvt?.rating ?? "—";
      const passAcc =
        t.passesAttempted > 0
          ? Math.round((t.passesCompleted / t.passesAttempted) * 100)
          : 0;
    });

    // Update badges for all players in both teams
    [homeTeamObj, awayTeamObj].forEach((team) => {
      if (!team) return;
      team.players.forEach((p) => {
        updatePlayerBadges(p);
      });
    });

    setSimMode(false);
    navigation.goBack();
  }, [simHomeScore, simAwayScore, simEvents, match, state]);

  const homeTeam = teamById(state, match.homeTeam);
  const awayTeam = teamById(state, match.awayTeam);
  const playerTeam = state.teams.find((t) => t.id === state.playerTeam);
  const isPlayerHome = match.homeTeam === state.playerTeam;
  const isPlayerMatch =
    match.homeTeam === state.playerTeam || match.awayTeam === state.playerTeam;
  const opponentTeam = isPlayerHome ? awayTeam : homeTeam;

  const { homeColor, awayColor } = resolveMatchColors({
    homePrimary: homeTeam?.teamColor,
    homeSecondary: homeTeam?.teamAwayColor,
    awayPrimary: awayTeam?.teamColor,
    awaySecondary: awayTeam?.teamAwayColor,
    homeFallback: theme.colors.accent,
    awayFallback: "#f85149",
  });
  // Club kits for the sim pitch (utils/kits.js): clash-free, keepers stand out
  const matchKits = resolveMatchKits(homeTeam, awayTeam);

  const displayHomeScore = simMode ? simHomeScore : match.homeScore;
  const displayAwayScore = simMode ? simAwayScore : match.awayScore;
  const displayEvents = simMode ? simEvents : match.events || [];
  const displayIsFinished = simMode ? simFinished : match.played;
  const displayIsLive = simMode && !simFinished;
  const displayHomeWins =
    displayIsFinished && displayHomeScore > displayAwayScore;
  const displayAwayWins =
    displayIsFinished && displayAwayScore > displayHomeScore;
  const isDraw = displayIsFinished && displayHomeScore === displayAwayScore;

  const sortedEvents = useMemo(() => {
    return [...displayEvents].sort(
      (a, b) =>
        (a.minute || 0) * 100 +
        (a.extra_minute || a.added || 0) -
        ((b.minute || 0) * 100 + (b.extra_minute || b.added || 0)),
    );
  }, [displayEvents]);

  const goalEvents = sortedEvents.filter((e) => e.type === "goal");
  const scorersHome = goalEvents.filter(
    (e) => e.team === match.homeTeam || e.teamId === match.homeTeam,
  );
  const scorersAway = goalEvents.filter(
    (e) => e.team === match.awayTeam || e.teamId === match.awayTeam,
  );

  // Group goals by player name for the scorers box
  const groupGoals = (goals) => {
    const grouped = {};
    goals.forEach((ev) => {
      const name = lastName(ev.player) || "Unknown";
      const minute = goalMinuteText(ev);
      if (!grouped[name]) grouped[name] = [];
      grouped[name].push(minute);
    });
    return Object.entries(grouped).map(([name, minutes]) => ({
      name,
      minutes: minutes.join(", "),
    }));
  };
  const groupedHome = groupGoals(scorersHome);
  const groupedAway = groupGoals(scorersAway);

  const threshold = headerH > 0 ? headerH - 40 : 160;
  const stickyOpacity = scrollY.interpolate({
    inputRange: [threshold, threshold + 40],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const gameScoreOpacity = scrollY.interpolate({
    inputRange: [threshold, threshold + 40],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const stickyMiniHeight = scrollY.interpolate({
    inputRange: [threshold, threshold + 40],
    outputRange: [0, compact ? 64 : 100 + Math.max(0, topInset - 30)],
    extrapolate: "clamp",
  });

  const matchStats = useMemo(() => {
    // Team stats always start from THIS match's own events (every match keeps
    // its event list, CPU games included, plus the engine's "stats"/"corners"
    // summaries), so a CPU-simulated game shows its real numbers rather than
    // zeros. Stats the match persisted itself (live engine, AI pass/tackle
    // totals) take precedence key by key.
    const KEYS = [
      "possession", "shots", "shotsOnTarget", "corners", "fouls", "yellowCards",
      "redCards", "passes", "tackles", "saves", "offsides", "interceptions",
      "clearances", "aerialDuelsWon", "ballRecoveries", "dribbles", "keyPasses", "blocks",
    ];
    const base = Object.fromEntries(KEYS.map((k) => [k, k === "possession" ? [50, 50] : [0, 0]]));
    const isHome = (ev) =>
      String(ev.team ?? ev.teamId) === String(match.homeTeam) || String(ev.teamId) === String(match.homeTeam);
    let homePoss = 0;
    let awayPoss = 0;
    let summary = null;
    let corners = null;
    // Only count events that represent actual ball activity for possession
    const POSSESSION_EVENT_TYPES = new Set([
      "goal", "shot_on_target", "shot_off_target", "blocked_shot", "save", "key_pass",
      "successful_dribble", "tackle_won", "clearance", "aerial_duel_won", "ball_recovery",
      "interception", "corner", "free_kick", "throw_in", "foul", "foul_won",
    ]);
    const COUNT = {
      shot_off_target: ["shots"],
      blocked_shot: ["shots", "blocks"],
      yellow_card: ["yellowCards"],
      red_card: ["redCards"],
      corner: ["corners"],
      foul: ["fouls"],
      tackle_won: ["tackles"],
      offside: ["offsides"],
      interception: ["interceptions"],
      clearance: ["clearances"],
      aerial_duel_won: ["aerialDuelsWon"],
      ball_recovery: ["ballRecoveries"],
      successful_dribble: ["dribbles"],
      key_pass: ["keyPasses"],
    };
    sortedEvents.forEach((ev) => {
      if (ev.type === "stats") return void (summary = ev);
      if (ev.type === "corners") return void (corners = ev);
      // Skip meta-events (match_rating, etc.)
      if (ev.type === "match_rating" || ev.type === "substitution") return;
      const idx = isHome(ev) ? 0 : 1;
      if (ev.type === "goal" || ev.type === "shot_on_target") {
        if (ev.type === "goal" && ev.ownGoal) return;
        base.shotsOnTarget[idx]++;
        base.shots[idx]++;
      }
      // A save is made by the keeper of the team the event belongs to
      if (ev.type === "save") base.saves[idx]++;
      (COUNT[ev.type] || []).forEach((k) => base[k][idx]++);
      if (POSSESSION_EVENT_TYPES.has(ev.type)) {
        if (idx === 0) homePoss++;
        else awayPoss++;
      }
    });
    const totalPoss = homePoss + awayPoss;
    if (summary && Number.isFinite(summary.homePossession)) {
      base.possession = [summary.homePossession, 100 - summary.homePossession];
    } else if (totalPoss > 0) {
      base.possession = [Math.round((homePoss / totalPoss) * 100), 100 - Math.round((homePoss / totalPoss) * 100)];
    }
    if (summary) {
      // The engine's own shot totals include chances that never became events
      base.shots = [Math.max(base.shots[0], summary.homeShots || 0), Math.max(base.shots[1], summary.awayShots || 0)];
      base.shotsOnTarget = [Math.max(base.shotsOnTarget[0], summary.homeShotsOnTarget || 0), Math.max(base.shotsOnTarget[1], summary.awayShotsOnTarget || 0)];
      if (!base.fouls[0] && !base.fouls[1]) base.fouls = [summary.homeFouls || 0, summary.awayFouls || 0];
    }
    if (corners && !base.corners[0] && !base.corners[1]) base.corners = [corners.homeCorners || 0, corners.awayCorners || 0];
    // Keepers can't make more saves than the shots on target they faced (minus goals)
    if (!displayIsLive && match.played) {
      base.saves = [
        Math.max(base.saves[0], Math.max(0, base.shotsOnTarget[1] - (displayAwayScore || 0))),
        Math.max(base.saves[1], Math.max(0, base.shotsOnTarget[0] - (displayHomeScore || 0))),
      ];
    }
    if (match?.matchStats && !displayIsLive) {
      // Live-engine matches store a fuller stats object; use any real pair it has
      KEYS.forEach((k) => {
        const v = match.matchStats[k];
        if (!Array.isArray(v) || v.length < 2) return;
        const pair = [Number(v[0]) || 0, Number(v[1]) || 0];
        if (k === "possession" ? pair[0] + pair[1] > 0 : match.liveSimulated || pair[0] || pair[1]) base[k] = pair;
      });
    }
    return base;
  }, [sortedEvents, match?.matchStats, match.homeTeam, match.liveSimulated, match.played, displayIsLive, displayHomeScore, displayAwayScore]);

  const renderHeader = () => (
    <View
      style={[styles.header, { backgroundColor: theme.colors.secondary, paddingTop: topInset + (compact ? 10 : navigation.canGoBack() ? 58 : 26) }, headerEdge]}
      onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}
    >
      <HeaderGradient
        homeColor={homeColor}
        awayColor={awayColor}
        headerWidth={SCREEN_WIDTH}
        headerHeight={headerH || 400}
      />
      {navigation.canGoBack() && (
        <TouchableOpacity
          testID="match-detail-back"
          onPress={() => navigation.goBack()}
          style={{
            position: "absolute",
            left: 14,
            top: topInset + (compact ? 6 : 10),
            width: 38,
            height: 38,
            borderRadius: 19,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(0,0,0,0.35)",
            zIndex: 5,
          }}
        >
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      )}
      <Text style={[styles.venue, { color: theme.colors.textTertiary }]}>
        Week {match.week || "-"} {"\u00B7"} Season{" "}
        {match.season || state.currentSeason}
        {match.conditions ? ` \u00B7 ${conditionsLabel(match.conditions)}` : ""}
        {isNeutral(match) ? `\n${neutralVenue(state, match).label}` : ""}
      </Text>
      <View style={styles.teamsRow}>
        <TeamSide
          team={homeTeam}
          score={displayHomeScore}
          isWinner={displayHomeWins}
          draw={isDraw}
          isFinished={displayIsFinished}
          isLive={displayIsLive}
          side="home"
          teamColor={homeColor}
          scoreOpacity={gameScoreOpacity}
        />
        <View style={styles.statusBadge}>
          <StatusBadge
            isLive={displayIsLive}
            isFinished={displayIsFinished}
            minute={simTime}
          />
        </View>
        <TeamSide
          team={awayTeam}
          score={displayAwayScore}
          isWinner={displayAwayWins}
          draw={isDraw}
          isFinished={displayIsFinished}
          isLive={displayIsLive}
          side="away"
          teamColor={awayColor}
          scoreOpacity={gameScoreOpacity}
        />
      </View>
      {match.aet && displayIsFinished ? (
        <Text testID="detail-aet" style={{ color: theme.colors.textSecondary, fontSize: 11, fontWeight: "700", textAlign: "center", marginBottom: 4 }}>
          After extra time
        </Text>
      ) : null}
      {match.forfeit != null && displayIsFinished ? (
        <Text testID="detail-forfeit" style={{ color: "#F0526B", fontSize: 11, fontWeight: "800", textAlign: "center", marginBottom: 4 }}>
          Forfeited: {(String(match.forfeit) === String(match.homeTeam) ? homeTeam : awayTeam)?.name || "One side"} couldn't field a team
        </Text>
      ) : null}
      {match.shootout && !match.shootout.forfeit && displayIsFinished ? (
        // Decided on penalties: the same shootout the live view played (engine/shootout.js)
        <View testID="detail-pens" style={{ alignItems: "center", marginTop: -2, marginBottom: 6 }}>
          <Text style={{ color: "#FFB020", fontSize: 12, fontWeight: "900", letterSpacing: 0.5 }}>
            {match.shootout.home} - {match.shootout.away} on penalties
          </Text>
          {Array.isArray(match.shootout.kicks) && match.shootout.kicks.length ? (
            <View style={{ flexDirection: "row", gap: 14, marginTop: 3 }}>
              {["home", "away"].map((sd) => (
                <Text key={sd} style={{ color: theme.colors.textSecondary, fontSize: 11, fontWeight: "700", letterSpacing: 1 }}>
                  {match.shootout.kicks.filter((k) => k.side === sd).map((k) => (k.scored ? "●" : "○")).join(" ")}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {(groupedHome.length > 0 || groupedAway.length > 0) && (
        <View style={styles.scorersSection}>
          <View style={styles.scorersSideLeft}>
            {groupedHome.map((s, idx) => (
              <Text
                key={idx}
                style={[
                  styles.scorerText,
                  { color: theme.colors.textSecondary, textAlign: "right" },
                ]}
                numberOfLines={2}
              >
                {s.name} {s.minutes}
              </Text>
            ))}
          </View>
          <View style={styles.scorersBallCol}>
            <FontAwesome6
              name="soccer-ball"
              size={12}
              color={theme.colors.textSecondary}
            />
          </View>
          <View style={styles.scorersSideRight}>
            {groupedAway.map((s, idx) => (
              <Text
                key={idx}
                style={[
                  styles.scorerText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {s.name} {s.minutes}
              </Text>
            ))}
          </View>
        </View>
      )}
    </View>
  );

  const renderMainTab = () => {
    // Use stored end-of-match energy for display on finished matches
    const matchEnergy = match?.playerEnergy || null;

    // Build sub box for a team
    const renderSubBox = (tObj, tColor, lineup) => {
      if (!tObj || !lineup) return null;
      // The bench this team actually named for the match
      const benchPlayers = [...lineup.bench];
      if (benchPlayers.length === 0) return null;

      // Sort: subbed-in players first (by minute subbed in), then alphabetical
      benchPlayers.sort((a, b) => {
        const aMin = getSubMinute(a.id, a.name, sortedEvents);
        const bMin = getSubMinute(b.id, b.name, sortedEvents);
        const aSub = aMin != null;
        const bSub = bMin != null;
        if (aSub && !bSub) return -1; // subbed-in go first
        if (!aSub && bSub) return 1;
        if (aSub && bSub) return aMin - bMin; // sort by minute
        return (a.name || "").localeCompare(b.name || "");
      });

      // Split into two rows
      const mid = Math.ceil(benchPlayers.length / 2);
      const row1 = benchPlayers.slice(0, mid);
      const row2 = benchPlayers.slice(mid);

      return (
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.cardBorder,
              marginTop: 10,
            },
          ]}
        >
          <View
            style={[
              styles.sectionHeader,
              {
                borderBottomColor: theme.colors.cardBorder,
                backgroundColor: tColor + "15",
              },
            ]}
          >
            <Ionicons name="swap-horizontal" size={14} color={tColor} />
            <Text style={[styles.sectionTitle, { color: theme.legible(tColor) }]}>
              {(tObj?.name || "Team") + " \u2014 Substitutes"}
            </Text>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 10,
              paddingTop: 20,
              paddingBottom: 14,
              gap: 4,
            }}
            style={{ maxHeight: 280 }}
          >
            <View style={{ gap: 10 }}>
              {[row1, row2].map((row, ri) => (
                <View
                  key={ri}
                  style={{
                    flexDirection: "row",
                    gap: 4,
                    marginTop: ri > 0 ? 6 : 0,
                  }}
                >
                  {row.map((p) => (
                    <View key={p.id} style={{ alignItems: "center" }}>
                      <PlayerTile
                        onCard
                        player={p}
                        teamColor={tColor}
                        events={sortedEvents}
                        onPress={handlePlayerPress}
                      />
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      );
    };

    // Determine which teams/pitches to show
    const homePitchTeam = isPlayerMatch
      ? isPlayerHome
        ? homeTeam
        : awayTeam
      : homeTeam;
    const homePitchColor = isPlayerMatch ? theme.colors.accent : homeColor;
    const homePitchLineup = getReportLineup(match, homePitchTeam);
    const homePitchFormation = homePitchLineup?.formation || "4-4-2";

    const awayPitchTeam = isPlayerMatch
      ? isPlayerHome
        ? awayTeam
        : homeTeam
      : awayTeam;
    const awayPitchColor = awayColor;
    const awayPitchLineup = getReportLineup(match, awayPitchTeam);
    const awayPitchFormation = awayPitchLineup?.formation || "4-4-2";

    return (
      <View style={{ paddingTop: 6 }}>
        {/* Home team pitch */}
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.cardBorder,
            },
          ]}
        >
          <View
            style={[
              styles.sectionHeader,
              { borderBottomColor: theme.colors.cardBorder },
            ]}
          >
            <Text
              style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
            >
              {(isPlayerMatch ? "YOUR TEAM" : homeTeam?.name || "Home") +
                " \u2014 " +
                homePitchFormation}
            </Text>
          </View>
          <PitchDisplay
            lineup={homePitchLineup}
            teamColor={homePitchColor}
            events={sortedEvents}
            onPlayerPress={handlePlayerPress}
            matchEnergy={displayIsFinished ? matchEnergy : null}
          />
        </View>

        {/* Home team substitutes */}
        {renderSubBox(homePitchTeam, homePitchColor, homePitchLineup)}

        {/* Opponent toggle */}
        {isPlayerMatch && (
          <TouchableOpacity
            style={[
              styles.opponentToggle,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.cardBorder,
              },
            ]}
            onPress={() => setShowOpponent(!showOpponent)}
          >
            <Ionicons
              name={showOpponent ? "eye-off" : "eye"}
              size={16}
              color={theme.colors.accent}
            />
            <Text
              style={[
                styles.opponentToggleText,
                { color: theme.colors.accent },
              ]}
            >
              {showOpponent ? "Hide" : "Show"} Opponent Team
            </Text>
          </TouchableOpacity>
        )}

        {/* Opponent pitch + subs */}
        {(showOpponent || !isPlayerMatch) && (
          <>
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.cardBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.sectionHeader,
                  {
                    borderBottomColor: theme.colors.cardBorder,
                    backgroundColor: awayColor + "15",
                  },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.legible(awayColor) }]}>
                  {(isPlayerMatch
                    ? opponentTeam?.name || "Opponent"
                    : awayTeam?.name || "Away") +
                    " \u2014 " +
                    awayPitchFormation}
                </Text>
              </View>
              <PitchDisplay
                lineup={awayPitchLineup}
                teamColor={awayPitchColor}
                events={sortedEvents}
                onPlayerPress={handlePlayerPress}
                matchEnergy={displayIsFinished ? matchEnergy : null}
              />
            </View>

            {/* Opponent substitutes */}
            {renderSubBox(awayPitchTeam, awayPitchColor, awayPitchLineup)}
          </>
        )}

        {/* Events (goals, cards, substitutions) */}
        {sortedEvents.length > 0 && (
          <View style={{ paddingTop: 6 }}>
            <EventsSection
              events={sortedEvents}
              homeTeam={homeTeam}
              awayTeam={awayTeam}
              homeId={match.homeTeam}
              awayId={match.awayTeam}
              homeColor={homeColor}
              awayColor={awayColor}
            />
          </View>
        )}

        {displayIsFinished && sortedEvents.length > 0 && (
          <View
            style={[
              styles.sectionCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.cardBorder,
              },
            ]}
          >
            <View
              style={[
                styles.sectionHeader,
                { borderBottomColor: theme.colors.cardBorder },
              ]}
            >
              <Text
                style={[
                  styles.sectionTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                MATCH MOMENTUM
              </Text>
            </View>
            <View style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
              <MomentumChart
                events={sortedEvents}
                homeId={match.homeTeam}
                awayId={match.awayTeam}
                possession={simMode ? null : match.momentum}
                homeColor={homeColor}
                awayColor={awayColor}
                homeName={homeTeam?.shortName || homeTeam?.name}
                awayName={awayTeam?.shortName || awayTeam?.name}
              />
            </View>
          </View>
        )}

        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.cardBorder,
            },
          ]}
        >
          <View
            style={[
              styles.sectionHeader,
              { borderBottomColor: theme.colors.cardBorder },
            ]}
          >
            <Text
              style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}
            >
              MATCH INFO
            </Text>
          </View>
          <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <Ionicons
                name="football-outline"
                size={16}
                color={theme.colors.textTertiary}
              />
              <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                Week {match.week || "-"}, Season{" "}
                {match.season || state.currentSeason}
              </Text>
            </View>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <Ionicons
                name="home-outline"
                size={16}
                color={theme.colors.textTertiary}
              />
              <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                {homeTeam?.name || "Home"} (Home)
              </Text>
            </View>
            {match.isCup && (
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <CompetitionLogo
                  name={match.competition}
                  size={18}
                  fallback={<Ionicons name="trophy-outline" size={16} color={theme.colors.textTertiary} />}
                />
                <Text
                  style={{ fontSize: 13, color: theme.colors.textSecondary }}
                >
                  {match.competition || "Cup"} {"\u2014"} {match.round || ""}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.primary }]}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: false },
        )}
        scrollEventThrottle={16}
      >
        {renderHeader()}

        {/* Sticky unit */}
        <View
          style={[
            styles.stickyUnit,
            {
              backgroundColor: theme.colors.surface,
              borderBottomColor: theme.colors.cardBorder,
            },
          ]}
        >
          <Animated.View
            style={[
              styles.stickyMini,
              {
                height: stickyMiniHeight,
                opacity: stickyOpacity,
                backgroundColor: theme.colors.surface,
                borderBottomColor: theme.colors.cardBorder,
              },
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                transform: [{ translateY: compact ? 10 : 15 + Math.max(0, topInset - 30) / 2 }],
              }}
            >
              <View style={[styles.miniSide, { justifyContent: "flex-start" }]}>
                <TeamBadge
                  teamName={homeTeam?.displayName || homeTeam?.name}
                  teamColor={homeColor}
                  logoUrl={homeTeam?.teamLogoUrl}
                  size={28}
                  style={styles.miniLogo}
                />
                <Text
                  style={[
                    styles.miniScore,
                    {
                      color: displayHomeWins
                        ? theme.colors.textPrimary
                        : theme.colors.textTertiary,
                      fontWeight: displayHomeWins ? "800" : "400",
                    },
                  ]}
                >
                  {displayHomeScore ?? ""}
                </Text>
              </View>
              <View style={styles.miniStatusBlock}>
                {displayIsLive ? (
                  <Text
                    style={[
                      styles.miniStatusLine,
                      { color: theme.colors.live || "#e03131" },
                    ]}
                  >
                    LIVE {simTime}'
                  </Text>
                ) : displayIsFinished ? (
                  <Text
                    style={[
                      styles.miniStatusLine,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    FT
                  </Text>
                ) : (
                  <Text
                    style={[
                      styles.miniStatusLine,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    VS
                  </Text>
                )}
              </View>
              <View style={[styles.miniSide, { justifyContent: "flex-end" }]}>
                <Text
                  style={[
                    styles.miniScore,
                    {
                      color: displayAwayWins
                        ? theme.colors.textPrimary
                        : theme.colors.textTertiary,
                      fontWeight: displayAwayWins ? "800" : "400",
                    },
                  ]}
                >
                  {displayAwayScore ?? ""}
                </Text>
                <TeamBadge
                  teamName={awayTeam?.displayName || awayTeam?.name}
                  teamColor={awayColor}
                  logoUrl={awayTeam?.teamLogoUrl}
                  size={28}
                  style={styles.miniLogo}
                />
              </View>
            </View>
          </Animated.View>

          <View style={styles.tabBar}>
            {TABS.map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tabButton,
                  activeTab === tab && {
                    borderBottomColor: theme.colors.accent,
                    borderBottomWidth: 2,
                  },
                ]}
                onPress={() => setActiveTab(tab)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.tabLabel,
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
        </View>

        {simMode && (
          <View>
            <MatchPitchView
              homePlayers={simStartersRef.current.home.map((p) => ({
                ...p,
                teamName: homeTeam?.shortName || homeTeam?.name,
              }))}
              awayPlayers={simStartersRef.current.away.map((p) => ({
                ...p,
                teamName: awayTeam?.shortName || awayTeam?.name,
              }))}
              homeFormation={homeTeam?.formation || "4-4-2"}
              awayFormation={awayTeam?.formation || "4-4-2"}
              homeColor={homeColor}
              awayColor={awayColor}
              homeKit={matchKits.home}
              awayKit={matchKits.away}
              homeScore={simHomeScore}
              awayScore={simAwayScore}
              minute={simTime}
              paused={simPaused || simFinished}
              highlight={simHighlight}
            />

            {/* Playback controls */}
            <View style={styles.simControls}>
              <TouchableOpacity
                style={styles.simControlBtn}
                onPress={() => setSimPaused((p) => !p)}
                disabled={simFinished}
              >
                <Ionicons
                  name={simPaused ? "play" : "pause"}
                  size={16}
                  color={theme.colors.textPrimary}
                />
                <Text style={styles.simControlText}>
                  {simPaused ? "Resume" : "Pause"}
                </Text>
              </TouchableOpacity>

              <View style={styles.simSpeedGroup}>
                {[1, 2, 4].map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={[
                      styles.simSpeedBtn,
                      simSpeed === s && styles.simSpeedBtnActive,
                    ]}
                    onPress={() => setSimSpeed(s)}
                  >
                    <Text
                      style={[
                        styles.simSpeedText,
                        simSpeed === s && { color: theme.colors.accent },
                      ]}
                    >
                      {s}×
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.simLivePill}>
                <View style={styles.simLiveDot} />
                <Text style={styles.simLiveText}>
                  {simFinished ? "FT" : `${simTime}'`}
                </Text>
              </View>
            </View>
          </View>
        )}

        {simMode && simFinished && (
          <TouchableOpacity
            style={[
              styles.sectionCard,
              {
                marginHorizontal: 12,
                marginTop: 14,
                alignItems: "center",
                backgroundColor: theme.colors.accent,
              },
            ]}
            onPress={handleFinishMatch}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#fff" }}>
              Continue
            </Text>
          </TouchableOpacity>
        )}

        {activeTab === "Main" && renderMainTab()}
        {activeTab === "Commentary" && (
          <View style={{ paddingTop: 6 }}>
            <CommentarySection
              events={sortedEvents}
              homeTeam={homeTeam}
              awayTeam={awayTeam}
              homeId={match.homeTeam}
              awayId={match.awayTeam}
              homeColor={homeColor}
              awayColor={awayColor}
            />
          </View>
        )}
        {activeTab === "Stats" && (
          <StatsSection
            stats={matchStats}
            homeTeam={homeTeam}
            awayTeam={awayTeam}
            homeColor={homeColor}
            awayColor={awayColor}
          />
        )}
      </Animated.ScrollView>

      <PlayerDetailModal
        visible={!!selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
        player={selectedPlayer}
        team={
          // (a guest side — a cup opponent from another division — is not in state.teams)
          [...state.teams, homeTeam, awayTeam].find((t) =>
            t?.players?.some((p) => String(p.id) === String(selectedPlayer?.id)),
          )
        }
        teamColor={theme.colors.accent}
        matchEvents={sortedEvents}
        match={match}
      />
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = trackStyles({
  container: { flex: 1 },
  simControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.cardBorder,
  },
  simControlBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  simControlText: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.textPrimary,
  },
  simSpeedGroup: {
    flexDirection: "row",
    gap: 3,
    padding: 2,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  simSpeedBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.pill,
  },
  simSpeedBtnActive: { backgroundColor: theme.colors.accentSoft },
  simSpeedText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.colors.textTertiary,
  },
  simLivePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginLeft: "auto",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.roseSoft,
  },
  simLiveDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.live,
  },
  simLiveText: {
    fontSize: 10,
    fontWeight: "900",
    color: theme.colors.live,
    letterSpacing: 0.4,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 14,
    padding: 24,
  },
  retryBtn: {
    marginTop: 4,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: theme.colors.accent,
  },
  retryBtnText: { fontSize: 14, fontWeight: "700", color: theme.colors.accent },

  header: {
    paddingBottom: 20,
    paddingHorizontal: 16,
    position: "relative",
  },

  venue: {
    fontSize: 12,
    textAlign: "center",
    marginBottom: 14,
    letterSpacing: 0.2,
  },
  teamsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  teamSide: { flex: 1, alignItems: "center", gap: 8 },
  logoScoreRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  scoreLogo: { flexDirection: "row", alignItems: "center", gap: 8 },
  teamLogo: {
    width: 56,
    height: 56,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  teamLogoInitial: { fontSize: 20, fontWeight: "800" },
  teamScore: { fontSize: 42, lineHeight: 48, fontWeight: "800" },
  teamName: {
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 17,
    maxWidth: 120,
    textAlign: "center",
  },
  statusBadge: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    minWidth: 64,
  },
  statusMain: { fontSize: 15, fontWeight: "800", textAlign: "center" },

  scorersSection: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 10,
    minHeight: 24,
  },
  scorersSideLeft: { flex: 1, alignItems: "flex-end", paddingRight: 8, gap: 2 },
  scorersSideRight: {
    flex: 1,
    alignItems: "flex-start",
    paddingLeft: 8,
    gap: 2,
  },
  scorersBallCol: { width: 28, alignItems: "center", paddingTop: 2 },
  scorerText: { fontSize: 11, lineHeight: 16 },

  stickyUnit: { borderBottomWidth: 0 },
  stickyMini: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    overflow: "hidden",
    borderBottomWidth: 1,
  },
  miniSide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  miniLogo: {
    width: 28,
    height: 24,
    borderRadius: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  miniAbbr: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  miniScore: { fontSize: 22, lineHeight: 26 },
  miniStatusBlock: {
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 1,
    paddingHorizontal: 4,
  },
  miniStatusLine: { fontSize: 11, fontWeight: "700", textAlign: "center" },

  tabBar: { flexDirection: "row" },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabLabel: { fontSize: 13 },

  sectionCard: {
    marginHorizontal: 12,
    marginTop: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },

  pitchContainer: {
    borderRadius: 0,
    minHeight: 480,
    position: "relative",
    overflow: "hidden",
  },
  pitchMarkings: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  pitchHalfwayLine: {
    position: "absolute",
    top: "50%",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: "rgba(255,255,255,0.3)",
  },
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
  pitchPenaltyArea: {
    position: "absolute",
    left: "20%",
    width: "60%",
    height: "18%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  pitchGoalArea: {
    position: "absolute",
    left: "35%",
    width: "30%",
    height: "8%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  pitchPlayersOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "column",
  },
  pitchGridRow: { flex: 1, flexDirection: "row" },
  pitchGridCell: { flex: 1, alignItems: "center", justifyContent: "center" },

  playerTileWrap: { alignItems: "center", width: 86 },
  playerTileCard: { width: 55, height: 55, position: "relative" },
  playerTileAvatar: {
    width: 55,
    height: 55,
    borderRadius: 27.5,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  playerTileInitial: { fontSize: 18, fontWeight: "800" },
  playerTileRatingBadge: {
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
  playerTileRatingText: { fontSize: 9, fontWeight: "800" },
  playerTileMetaRow: {
    marginTop: 3,
    maxWidth: 86,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  playerTileLastName: {
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 12,
    maxWidth: 76,
    textAlign: "center",
  },

  pitchIconBubble: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  pitchIconTopLeft: { top: 0, left: -3 },
  pitchIconBottomRight: { bottom: -3, right: 3 },
  pitchIconBottomLeft: { bottom: -3, left: 3 },
  pitchIconMiddleLeft: { top: 21, left: 3 },
  pitchSubMinuteText: {
    position: "absolute",
    top: -12,
    left: "50%",
    marginLeft: -20,
    width: 40,
    fontSize: 9,
    fontWeight: "800",
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1,
  },

  opponentToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginHorizontal: 12,
    marginTop: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  opponentToggleText: { fontSize: 13, fontWeight: "600" },

  eventMinute: { fontSize: 13, fontWeight: "700", width: 46 },
  eventDesc: { fontSize: 13, fontWeight: "500", flexShrink: 1 },
  eventDetail: { fontSize: 12, fontWeight: "400", marginTop: 1 },

  periodDividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 8,
  },
  periodDividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  periodDividerBadge: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  periodDividerLabel: { fontSize: 12, fontWeight: "800", letterSpacing: 0.4 },

  posTrack: {
    height: 28,
    borderRadius: 999,
    overflow: "hidden",
    flexDirection: "row",
  },
  posFillLeft: {
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: 999,
    borderBottomLeftRadius: 999,
  },
  posFillRight: {
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderTopRightRadius: 999,
    borderBottomRightRadius: 999,
  },
  posFillText: { fontSize: 12, fontWeight: "800" },

  shotsOuter: {
    height: 130,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "hidden",
    position: "relative",
  },
  shotsOuterValuesRow: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    zIndex: 2,
  },
  shotsOuterValue: { fontSize: 22, fontWeight: "900", minWidth: 36 },
  shotsInner: {
    width: "62%",
    height: "62.5%",
    borderBottomWidth: 0,
    borderWidth: 8,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    justifyContent: "center",
  },
  shotsInnerValues: { flex: 1, position: "relative", overflow: "hidden" },
  shotsFillLeft: { position: "absolute", left: 0, top: 0, bottom: 0 },
  shotsFillRight: { position: "absolute", right: 0, top: 0, bottom: 0 },
  shotsInnerValuesRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    flex: 1,
  },
  shotsInnerValue: { fontSize: 18, fontWeight: "900" },

  statBarOuter: {
    height: 8,
    borderRadius: 999,
    overflow: "hidden",
    flexDirection: "row",
  },
  statBarHome: {
    height: "100%",
    borderTopLeftRadius: 999,
    borderBottomLeftRadius: 999,
  },
  statBarAway: {
    height: "100%",
    borderTopRightRadius: 999,
    borderBottomRightRadius: 999,
  },

  heatmapCard: {
    marginHorizontal: 12,
    marginTop: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    alignSelf: "center",
  },
  heatmapHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heatmapTitle: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  heatmapSubtitle: { fontSize: 11, fontWeight: "600" },
  heatmapPitch: {
    margin: 14,
    height: 190,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#6b7280",
    overflow: "hidden",
    position: "relative",
  },
  heatmapPitchOutline: {
    position: "absolute",
    top: 5,
    left: 5,
    right: 5,
    bottom: 5,
    borderWidth: 1.5,
    borderColor: "#ffffff",
    borderRadius: 8,
  },
  heatmapPitchMidline: {
    position: "absolute",
    top: 5,
    bottom: 5,
    left: "50%",
    width: 1.5,
    marginLeft: -0.75,
    backgroundColor: "#ffffff",
  },
  heatmapPitchCenterCircle: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: "#ffffff",
    marginTop: -22,
    marginLeft: -22,
  },
  heatmapPitchLeftBox: {
    position: "absolute",
    left: 5,
    top: "30%",
    width: 34,
    height: "40%",
    borderTopWidth: 1.5,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: "#ffffff",
  },
  heatmapPitchRightBox: {
    position: "absolute",
    right: 5,
    top: "30%",
    width: 34,
    height: "40%",
    borderTopWidth: 1.5,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: "#ffffff",
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.52)",
    justifyContent: "flex-end",
  },
  modalBackdropTap: { flex: 1 },
  playerModalSheet: {
    maxHeight: "80%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 3,
    overflow: "hidden",
  },
  playerModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  playerModalCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  playerModalAvatar: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  playerModalInitial: { fontSize: 26, fontWeight: "800" },
  playerModalName: {
    marginTop: 10,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "800",
    textAlign: "center",
    paddingHorizontal: 24,
  },
  playerModalSub: {
    marginTop: 2,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "600",
  },

  keyStatsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 16,
    marginTop: 16,
    marginBottom: 4,
  },
  keyStatItem: { alignItems: "center", width: 82 },
  keyStatRing: {
    width: 62,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  keyStatCore: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  keyStatValue: { fontSize: 14, fontWeight: "800" },
  keyStatLabel: {
    marginTop: 6,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  keyStatsDivider: {
    height: 1,
    marginTop: 8,
    marginBottom: 4,
    marginHorizontal: 16,
    opacity: 0.85,
  },

  statRowModal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  statRowLabel: { flex: 0.48, fontSize: 13, fontWeight: "600" },
  statRowRight: {
    flex: 0.52,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statBarTrack: { flex: 1, height: 8, borderRadius: 999, overflow: "hidden" },
  statBarFill: { height: "100%", borderRadius: 999 },
  statRowValue: {
    minWidth: 34,
    textAlign: "right",
    fontSize: 12,
    fontWeight: "700",
  },
});

// ─── Commentary Styles (matching Top5 cmStyles exactly) ─────────────────────
const cmStyles = trackStyles({
  sectionWrap: {
    marginTop: 8,
  },
  filterRow: {
    paddingHorizontal: 12,
    paddingBottom: 6,
    gap: 8,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  cardsWrap: {
    marginTop: 6,
    gap: 10,
    paddingHorizontal: 12,
  },
  rowWrap: {
    flexDirection: "row",
    gap: 10,
    alignItems: "stretch",
  },
  timeCol: {
    width: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
  },
  minuteText: {
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 18,
    textAlign: "center",
  },
  extraMinuteText: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  halfText: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: "600",
    textAlign: "center",
  },
  card: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  headerCardIcon: {
    transform: [{ rotate: "90deg" }],
  },
  cardHeaderTitle: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
  scoreText: {
    fontSize: 12,
    fontWeight: "500",
  },
  scoreTextNormal: {
    fontWeight: "500",
  },
  scoreTextBold: {
    fontWeight: "800",
  },
  commentText: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
  },
  paginationWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingVertical: 16,
    paddingHorizontal: 12,
  },
  pageBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  pageText: {
    fontSize: 13,
    fontWeight: "600",
  },
  cardTeamLabel: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: "600",
    textAlign: "right",
  },
});

export default MatchDetailScreen;
