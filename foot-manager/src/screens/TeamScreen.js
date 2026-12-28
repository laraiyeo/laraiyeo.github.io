import React, { useState, useEffect, useRef } from "react";
import { MODAL_ORIENTATIONS } from "../utils/orientation";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Switch,
  PanResponder,
  Dimensions,
  TextInput,
  Alert,
} from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import {
  Ionicons,
  FontAwesome6,
  MaterialCommunityIcons,
} from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { theme, commonStyles } from "../styles/theme";
import { PlayerFace } from "../components/UI";
import { lastName } from "../utils/playerName";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const TRIGGER_CONDITIONS = [
  {
    id: "drawing",
    label: "Drawing",
    icon: "⚖️",
    description: "When the match is level",
  },
  {
    id: "winning_1",
    label: "Winning by 1",
    icon: "🟢",
    description: "When leading by 1 goal",
  },
  {
    id: "winning_2",
    label: "Winning by 2+",
    icon: "💚",
    description: "When leading by 2 or more",
  },
  {
    id: "losing_1",
    label: "Losing by 1",
    icon: "🟡",
    description: "When trailing by 1 goal",
  },
  {
    id: "losing_2",
    label: "Losing by 2+",
    icon: "🔴",
    description: "When trailing by 2 or more",
  },
];

// Position penalty: how much overall drops when playing out of position
function getPositionPenalty(player, targetPosition) {
  if (player.position === targetPosition) return 0;
  // Base penalties for each mismatch
  const penalties = {
    GK: { DEF: 15, MID: 20, FWD: 20 },
    DEF: { GK: 25, MID: 5, FWD: 10 },
    MID: { GK: 25, DEF: 5, FWD: 5 },
    FWD: { GK: 25, DEF: 12, MID: 5 },
  };
  let base = penalties[player.position]?.[targetPosition] ?? 10;
  // High defending stat reduces penalty for DEF spots, high shooting for FWD spots, etc.
  if (targetPosition === "DEF")
    base -= Math.max(0, ((player.defending || 50) - 50) / 10);
  if (targetPosition === "MID")
    base -= Math.max(0, ((player.passing || 50) - 50) / 15);
  if (targetPosition === "FWD")
    base -= Math.max(0, ((player.shooting || 50) - 50) / 10);
  if (targetPosition === "GK")
    base -= Math.max(0, ((player.defending || 50) - 50) / 5);
  return Math.max(1, Math.round(base));
}

// Stamina affects overall: every 20% energy decrease = -1 OVR (max -5)
function getEffectiveOverall(player) {
  const base = player.overall || 60;
  const fitness = player.fitness ?? 100; // 0-100 percentage
  const energyPct = fitness; // fitness IS the energy percentage now
  // Energy tiers: 100-81=0, 80-61=-1.5, 60-41=-3, 40-21=-4.5, 20-0=-6
  const penalty = Math.min(6, Math.floor((100 - energyPct) / 20) * 1);
  return Math.max(1, base - penalty);
}

// Energy display helper: shows energy value (4 * physical * fitness%)
function getEnergyDisplay(player) {
  const maxEnergy = (player.physical || 70) * 4;
  const fitness = player.fitness ?? 100;
  return Math.round((fitness / 100) * maxEnergy);
}

// Stamina bar component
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

// Rating badge text color helper (matches MatchDetailScreen's ratingBgText)
function getRatingBgText(hex) {
  if (!hex) return "#FFF";
  const c = hex.replace("#", "");
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.5 ? "#000" : "#FFF";
}

// Season stat icons for subs/reserves (goals, assists, cards, injury)
function getPlayerSeasonIcons(player, currentSeason) {
  const stats = player.statistics?.[currentSeason];
  if (!stats) return null;
  const goals = stats.goals || 0;
  const assists = stats.assists || 0;
  const yellows = stats.yellowCards || 0;
  const reds = stats.redCards || 0;
  const injured = player.injured > 0;
  if (!goals && !assists && !yellows && !reds && !injured) return null;
  return { goals, assists, yellows, reds, injured };
}

const TacticsScreen = ({ navigation }) => {
  const { state, dispatch } = useGame();
  const insets = useSafeAreaInsets();

  const getCurrentTeam = () => {
    if (!state.playerTeam) return null;
    return state.teams.find((team) => team.id === state.playerTeam);
  };

  const currentTeam = getCurrentTeam();

  // Initialize state from team data
  // Resolve captain/penaltyTaker from ID strings to full player objects
  const resolvePlayer = (idOrObj) => {
    if (!idOrObj) return null;
    if (typeof idOrObj === "object" && idOrObj.name) return idOrObj;
    // It's an ID string — find the player in the team
    return currentTeam?.players?.find((p) => p.id === idOrObj) || null;
  };

  const [selectedFormation, setSelectedFormation] = useState(
    currentTeam?.formation || "3-5-2",
  );
  const [captain, setCaptain] = useState(resolvePlayer(currentTeam?.captain));
  const [penaltyTaker, setPenaltyTaker] = useState(
    resolvePlayer(currentTeam?.penaltyTaker),
  );
  const [cornerTaker, setCornerTaker] = useState(
    resolvePlayer(currentTeam?.cornerTaker),
  );
  const [freeKickTaker, setFreeKickTaker] = useState(
    resolvePlayer(currentTeam?.freeKickTaker),
  );
  const [showFormationModal, setShowFormationModal] = useState(false);
  const [showPlayerSelection, setShowPlayerSelection] = useState(null);
  const [lineup, setLineup] = useState({});

  // Settings state - load from team data
  const [autoSub, setAutoSub] = useState(currentTeam?.autoSub ?? true);
  const [intensity, setIntensity] = useState(currentTeam?.intensity ?? 50);
  const [mentality, setMentality] = useState(
    currentTeam?.mentality || "neutral",
  );

  // Saved Lineups state
  const [savedLineups, setSavedLineups] = useState([]);
  const [showSaveLineupModal, setShowSaveLineupModal] = useState(false);
  const [showSavedLineupsModal, setShowSavedLineupsModal] = useState(false);
  const [lineupName, setLineupName] = useState("");
  const [substitutes, setSubstitutes] = useState([]);

  // Drag state for player swapping
  const [draggingPlayer, setDraggingPlayer] = useState(null);
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const [dragOverTarget, setDragOverTarget] = useState(null);
  const positionLayoutsRef = useRef({}); // { posId: { x, y, w, h } (page coords) }
  const fieldRef = useRef(null);
  const fieldLayoutRef = useRef({ x: 0, y: 0 }); // field page offset
  const isDraggingRef = useRef(false);
  const longPressTimerRef = useRef(null);
  const dragStartRef = useRef({ x: 0, y: 0 });

  // Match triggers state
  const [matchTriggers, setMatchTriggers] = useState(
    currentTeam?.matchTriggers || [],
  );
  const [showTriggerModal, setShowTriggerModal] = useState(false);
  const [editingTrigger, setEditingTrigger] = useState(null);
  const [triggerCondition, setTriggerCondition] = useState("drawing");
  const [triggerFormation, setTriggerFormation] = useState(
    currentTeam?.formation || "4-3-3",
  );
  const [triggerIntensity, setTriggerIntensity] = useState(50);
  const [triggerMentality, setTriggerMentality] = useState("neutral");
  const [showTriggerFormationPicker, setShowTriggerFormationPicker] =
    useState(false);
  const [triggerFormationSet, setTriggerFormationSet] = useState(false);

  // Save formation when it changes
  // Build a complete lineup for a given formation, reusing existing assignments where possible
  const buildLineupForFormation = (formationName) => {
    const fm = formations[formationName];
    if (!fm) return lineup;
    const newLineup = {};
    const usedIds = new Set();

    // Reuse existing assignments where position keys match
    fm.positions.forEach((pos) => {
      const existing = lineup[pos.id];
      if (
        existing &&
        existing.position === pos.position &&
        !usedIds.has(existing.id) &&
        !(existing.suspended > 0) &&
        !(existing.injured > 0)
      ) {
        newLineup[pos.id] = existing;
        usedIds.add(existing.id);
      }
    });

    // Fill remaining with best available
    fm.positions.forEach((pos) => {
      if (!newLineup[pos.id]) {
        const best = getBestPlayerForPosition(pos.position, [...usedIds]);
        if (best) {
          newLineup[pos.id] = best;
          usedIds.add(best.id);
        }
      }
    });

    return newLineup;
  };

  const updateFormation = (formation) => {
    console.log(`🏟️ TEAM SCREEN: Formation clicked - ${formation}`);
    setSelectedFormation(formation);
    dispatch({
      type: gameActions.UPDATE_FORMATION,
      payload: { teamId: state.playerTeam, formation },
    });

    // Build a complete lineup with correct position keys for the new formation
    const newLineup = buildLineupForFormation(formation);
    setLineup(newLineup);
    saveCurrentAsDefault(formation, newLineup);
  };

  // Save current lineup as team's default
  const saveCurrentAsDefault = (
    overrideFormation = null,
    overrideLineup = null,
    overrideSubstitutes = null,
  ) => {
    const finalFormation = overrideFormation || selectedFormation;
    const finalLineup = overrideLineup || lineup;
    const finalSubstitutes = overrideSubstitutes || substitutes;
    console.log(
      `💾 TEAM SCREEN: Saving lineup with formation - ${finalFormation}`,
    );

    // Save lineup with position mapping to preserve player positions
    const lineupWithPositions = {};
    Object.keys(finalLineup).forEach((positionKey) => {
      if (finalLineup[positionKey]) {
        lineupWithPositions[positionKey] = finalLineup[positionKey].id;
      }
    });

    const substitutesIds = finalSubstitutes.map((player) => player.id);

    const lineupData = {
      formation: finalFormation,
      starting11: lineupWithPositions, // Save as position mapping, not array
      substitutes: substitutesIds,
    };

    dispatch({
      type: gameActions.UPDATE_LINEUP,
      payload: {
        teamId: state.playerTeam,
        lineup: lineupData,
        formation: finalFormation,
      },
    });

    // Also update tactics
    updateTactics({
      captain: captain?.id || null,
      penaltyTaker: penaltyTaker?.id || null,
      intensity: intensity,
      mentality: mentality,
    });
  };

  // Save tactics when they change
  const updateTactics = (updates) => {
    dispatch({
      type: gameActions.UPDATE_TACTICS,
      payload: { teamId: state.playerTeam, ...updates },
    });
  };

  // ─── Match Triggers ──────────────────────────────────────────────────────

  const saveTrigger = () => {
    // Check if condition already exists (unless editing)
    const existing = matchTriggers.find(
      (t) => t.condition === triggerCondition && t.id !== editingTrigger?.id,
    );
    if (existing) {
      Alert.alert(
        "Duplicate",
        "A trigger for this condition already exists. Edit or delete it first.",
      );
      return;
    }

    const trigger = {
      id: editingTrigger?.id || Date.now().toString(),
      condition: triggerCondition,
      formation: triggerFormation,
      intensity: triggerIntensity,
      mentality: triggerMentality,
    };

    let updated;
    if (editingTrigger) {
      updated = matchTriggers.map((t) =>
        t.id === editingTrigger.id ? trigger : t,
      );
    } else {
      updated = [...matchTriggers, trigger];
    }

    setMatchTriggers(updated);
    // Persist to team data
    dispatch({
      type: gameActions.UPDATE_TACTICS,
      payload: { teamId: state.playerTeam, matchTriggers: updated },
    });

    setShowTriggerModal(false);
    setEditingTrigger(null);
    resetTriggerForm();
  };

  const deleteTrigger = (id) => {
    Alert.alert("Delete Trigger", "Remove this match trigger?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          const updated = matchTriggers.filter((t) => t.id !== id);
          setMatchTriggers(updated);
          dispatch({
            type: gameActions.UPDATE_TACTICS,
            payload: { teamId: state.playerTeam, matchTriggers: updated },
          });
        },
      },
    ]);
  };

  const startEditTrigger = (trigger) => {
    setEditingTrigger(trigger);
    setTriggerCondition(trigger.condition);
    setTriggerFormation(trigger.formation);
    setTriggerIntensity(trigger.intensity);
    setTriggerMentality(trigger.mentality);
    setTriggerFormationSet(true);
    setShowTriggerModal(true);
  };

  const resetTriggerForm = () => {
    setTriggerCondition("drawing");
    setTriggerFormation(currentTeam?.formation || "4-3-3");
    setTriggerIntensity(50);
    setTriggerMentality("neutral");
    setTriggerFormationSet(false);
  };

  const getConditionLabel = (conditionId) => {
    return (
      TRIGGER_CONDITIONS.find((c) => c.id === conditionId)?.label || conditionId
    );
  };

  const getConditionIcon = (conditionId) => {
    return TRIGGER_CONDITIONS.find((c) => c.id === conditionId)?.icon || "⚡";
  };

  if (!currentTeam) {
    return (
      <View style={styles.container}>
        <Text style={styles.noTeamText}>No team selected</Text>
      </View>
    );
  }

  const formations = {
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

  const getPlayersByPosition = (position) => {
    return currentTeam.players.filter((player) => player.position === position);
  };

  const getBestPlayerForPosition = (
    requiredPosition,
    excludePlayerIds = [],
    availablePool = null,
  ) => {
    // Use provided pool or get all players by position
    const playerPool = availablePool || getPlayersByPosition(requiredPosition);
    const availablePlayers = playerPool.filter(
      (player) =>
        player.position === requiredPosition &&
        !excludePlayerIds.includes(player.id) &&
        // Exclude suspended and injured players
        (!player.suspended || player.suspended === 0) &&
        (!player.injured || player.injured === 0),
    );
    if (availablePlayers.length === 0) return null;

    // Pick best by overall
    const bestByOverall = availablePlayers.reduce((best, current) =>
      current.overall > best.overall ? current : best,
    );

    // If best player has enough stamina, use them
    const fitness = bestByOverall.fitness ?? 100;
    if (fitness >= 50) return bestByOverall;

    // Otherwise prefer the best player who has >= 50% stamina
    const fitPlayers = availablePlayers.filter((p) => (p.fitness ?? 100) >= 50);
    if (fitPlayers.length > 0) {
      return fitPlayers.reduce((best, current) =>
        current.overall > best.overall ? current : best,
      );
    }

    // Fallback: all players are tired, just use the best overall
    return bestByOverall;
  };

  // Handle suspended/injured players - remove from lineup without replacement
  const removeSuspendedPlayers = () => {
    const unavailablePlayers = currentTeam.players.filter(
      (player) => player.suspended > 0 || player.injured > 0,
    );

    if (unavailablePlayers.length > 0) {
      console.log(
        `🚫 FOUND UNAVAILABLE PLAYERS:`,
        unavailablePlayers.map(
          (p) =>
            `${p.name} (${
              p.suspended > 0
                ? `suspended ${p.suspended} games`
                : `injured ${p.injured} games`
            })`,
        ),
      );

      const updatedLineup = { ...lineup };
      let lineupChanged = false;

      Object.keys(updatedLineup).forEach((positionId) => {
        const player = updatedLineup[positionId];
        if (player && unavailablePlayers.some((up) => up.id === player.id)) {
          console.log(
            `🔄 REMOVING ${player.name} from position ${positionId} - will appear in reserves`,
          );
          delete updatedLineup[positionId];
          lineupChanged = true;
        }
      });

      if (lineupChanged) {
        setLineup(updatedLineup);
      }
    }
  };

  // Initialize substitutes with best 10 non-starting players
  const initializeSubstitutes = () => {
    if (!currentTeam?.players?.length || !formations[selectedFormation]) {
      return; // Safety check
    }

    const formation = formations[selectedFormation];
    const startingXI = [];
    const usedPlayerIds = [];

    // Get all players currently in starting XI
    // IMPORTANT: Must match the same logic used on the pitch (including auto-fill)
    formation.positions.forEach((pos) => {
      let player = lineup[pos.id];
      if (!player) {
        // Auto-fill empty positions — same logic as pitch rendering
        player = getBestPlayerForPosition(pos.position, usedPlayerIds);
      }
      if (player && !usedPlayerIds.includes(player.id)) {
        if (!(player.suspended > 0) && !(player.injured > 0)) {
          startingXI.push(player.id);
          usedPlayerIds.push(player.id);
        }
      }
    });

    // Get available players count and validate
    const totalSquad = currentTeam.players.length;
    const availableForBench = Math.max(0, totalSquad - startingXI.length);
    const maxSubstitutes = Math.min(10, availableForBench);

    // Get best available non-starting players (exclude suspended/injured)
    const availableSubstitutes = currentTeam.players
      .filter(
        (player) =>
          !startingXI.includes(player.id) &&
          !(player.suspended > 0) &&
          !(player.injured > 0),
      )
      .sort((a, b) => b.overall - a.overall)
      .slice(0, maxSubstitutes);

    // Only update if the substitutes list has actually changed
    const currentSubIds = substitutes.map((p) => p.id).sort();
    const newSubIds = availableSubstitutes.map((p) => p.id).sort();
    const hasChanged =
      JSON.stringify(currentSubIds) !== JSON.stringify(newSubIds);

    if (hasChanged) {
      setSubstitutes(availableSubstitutes);
    }
  };

  // Swap player between substitutes and reserves
  const swapPlayerWithReserve = (subPlayer, reservePlayer) => {
    // No position restriction for substitute-reserve swaps
    const newSubstitutes = [...substitutes];
    const subIndex = newSubstitutes.findIndex((p) => p.id === subPlayer.id);

    if (subIndex !== -1) {
      newSubstitutes[subIndex] = reservePlayer;
      setSubstitutes(newSubstitutes);
      // Save with updated substitutes to avoid React state timing issues
      saveCurrentAsDefault(null, null, newSubstitutes);
    }
  };

  // Swap starting XI player with bench player (sub or reserve)
  const swapStartingPlayerWithBench = (positionId, newPlayer) => {
    const currentPlayer = lineup[positionId];
    let updatedSubstitutes = [...substitutes];

    if (currentPlayer) {
      // Check if new player is from substitutes
      const subIndex = substitutes.findIndex((p) => p.id === newPlayer.id);

      if (subIndex !== -1) {
        // Swapping with substitute: replace sub with current field player
        updatedSubstitutes[subIndex] = currentPlayer;
        setSubstitutes(updatedSubstitutes);
      } else {
        // Swapping with reserve: add current field player to end of substitutes if space, otherwise stays in reserves
        const currentSubsCount = substitutes.length;
        if (currentSubsCount < 10) {
          updatedSubstitutes = [...substitutes, currentPlayer];
          setSubstitutes(updatedSubstitutes);
        }
        // If substitutes is full, the player just goes to reserves automatically
      }
    }

    // Update the field position
    const updatedLineup = {
      ...lineup,
      [positionId]: newPlayer,
    };
    setLineup(updatedLineup);

    console.log(
      `🔄 PLAYER SWAP: ${currentPlayer?.name || "Empty"} → ${
        newPlayer.name
      } at ${positionId}`,
    );

    // Save with both updated lineup and substitutes to avoid React state timing issues
    saveCurrentAsDefault(null, updatedLineup, updatedSubstitutes);
  };

  // Debug function to check player distribution
  const debugPlayerDistribution = () => {
    const formation = formations[selectedFormation];
    const startingXI = [];
    const usedPlayerIds = [];

    formation.positions.forEach((pos) => {
      let player = lineup[pos.id]; // First check if manually assigned
      if (!player) {
        // If not manually assigned, get best available player for position
        player = getBestPlayerForPosition(pos.position, usedPlayerIds);
      }

      if (player && !usedPlayerIds.includes(player.id)) {
        startingXI.push(player.id);
        usedPlayerIds.push(player.id);
      }
    });

    const substituteIds = substitutes.map((p) => p.id);
    const reserves = currentTeam.players.filter(
      (player) =>
        !startingXI.includes(player.id) && !substituteIds.includes(player.id),
    );

    console.log("=== PLAYER DISTRIBUTION DEBUG ===");
    console.log(`Total squad: ${currentTeam.players.length}`);
    console.log(`Starting XI: ${startingXI.length}`, startingXI);
    console.log(`Substitutes: ${substitutes.length}`, substituteIds);
    console.log(
      `Reserves: ${reserves.length}`,
      reserves.map((p) => p.id),
    );
    console.log(
      `Sum: ${startingXI.length + substitutes.length + reserves.length}`,
    );
    console.log("==================================");
  };

  // Initialize lineup from savedLineup on mount
  useEffect(() => {
    if (
      currentTeam?.players?.length > 0 &&
      currentTeam?.savedLineup?.starting11 &&
      Object.keys(lineup).length === 0
    ) {
      const posMap = currentTeam.savedLineup.starting11;
      const newLineup = {};
      const usedIds = new Set();
      Object.keys(posMap).forEach((posId) => {
        const pid = posMap[posId];
        if (pid) {
          const player = currentTeam.players.find(
            (p) => p.id === pid && !p.suspended && !p.injured,
          );
          if (player) {
            newLineup[posId] = player;
            usedIds.add(player.id);
          }
        }
      });
      // Fill remaining positions with best available
      const formation = formations[selectedFormation];
      if (formation) {
        formation.positions.forEach((pos) => {
          if (!newLineup[pos.id]) {
            const best = getBestPlayerForPosition(pos.position, [...usedIds]);
            if (best) {
              newLineup[pos.id] = best;
              usedIds.add(best.id);
            }
          }
        });
      }
      setLineup(newLineup);
    }
  }, [currentTeam?.players, currentTeam?.savedLineup]);

  // Handle suspended/injured players when team data changes
  useEffect(() => {
    if (currentTeam?.players?.length > 0) {
      removeSuspendedPlayers();
    }
  }, [currentTeam?.players]);

  // Initialize substitutes when component mounts or lineup changes
  useEffect(() => {
    if (currentTeam?.players?.length > 0) {
      initializeSubstitutes();
    }
  }, [selectedFormation, lineup, currentTeam?.players]);

  // Separate debug effect (temporarily disabled)
  // useEffect(() => {
  //   if (substitutes.length > 0) {
  //     debugPlayerDistribution();
  //   }
  // }, [substitutes]);

  const setBestLineup = () => {
    // Find the best formation based on player availability and quality
    let bestFormation = "4-3-3";
    let bestScore = 0;

    Object.keys(formations).forEach((formationName) => {
      const formation = formations[formationName];
      let formationScore = 0;
      const usedPlayers = [];

      formation.positions.forEach((pos) => {
        const bestPlayer = getBestPlayerForPosition(pos.position, usedPlayers);
        if (bestPlayer) {
          formationScore += getEffectiveOverall(bestPlayer);
          usedPlayers.push(bestPlayer.id);
        }
      });

      if (formationScore > bestScore) {
        bestScore = formationScore;
        bestFormation = formationName;
      }
    });

    // Set the best formation
    setSelectedFormation(bestFormation);

    // Build and save the best lineup for this formation
    const newLineup = buildLineupForFormation(bestFormation);
    setLineup(newLineup);

    // Save the best formation and lineup to GameContext immediately
    console.log(`🎯 AUTO SET BEST LINEUP: Saving ${bestFormation} formation`);

    dispatch({
      type: gameActions.UPDATE_FORMATION,
      payload: { teamId: state.playerTeam, formation: bestFormation },
    });

    saveCurrentAsDefault(bestFormation, newLineup);

    // Note: initializeSubstitutes() will be called automatically by useEffect
    // when lineup state updates, so no need for manual call here
  };

  const getIntensityDescription = (value) => {
    if (value === 0) return "Very Passive";
    if (value === 25) return "Passive";
    if (value === 50) return "Balanced";
    if (value === 75) return "Aggressive";
    return "Very Aggressive";
  };

  const createSliderPanResponder = () => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        // Handle initial touch - use pageX for more accurate positioning
        const { pageX, locationX } = evt.nativeEvent;
        const sliderWidth = Dimensions.get("window").width - 80; // Account for padding
        const newValue = Math.round((locationX / sliderWidth) * 100);
        const finalValue = Math.max(0, Math.min(100, newValue));
        setIntensity(finalValue);
        updateTactics({ intensity: finalValue });
      },
      onPanResponderMove: (evt, gestureState) => {
        // Handle drag - use gestureState for better tracking
        const { dx } = gestureState;
        const { locationX } = evt.nativeEvent;
        const sliderWidth = Dimensions.get("window").width - 80;
        const newValue = Math.round((locationX / sliderWidth) * 100);
        const finalValue = Math.max(0, Math.min(100, newValue));
        setIntensity(finalValue);
        updateTactics({ intensity: finalValue });
      },
      onPanResponderRelease: () => {
        // Optional: handle release
      },
    });
  };

  const sliderPanResponder = createSliderPanResponder();

  const saveCurrentLineup = () => {
    if (!lineupName.trim()) {
      Alert.alert("Error", "Please enter a name for the lineup");
      return;
    }

    const newSavedLineup = {
      id: Date.now().toString(),
      name: lineupName.trim(),
      formation: selectedFormation,
      lineup: { ...lineup },
      captain: captain,
      penaltyTaker: penaltyTaker,
      mentality: mentality,
      intensity: intensity,
    };

    setSavedLineups((prev) => [...prev, newSavedLineup]);
    setLineupName("");
    setShowSaveLineupModal(false);
    Alert.alert(
      "Success",
      `Lineup "${newSavedLineup.name}" saved successfully!`,
    );
  };

  const loadSavedLineup = (savedLineup) => {
    setSelectedFormation(savedLineup.formation);
    setLineup(savedLineup.lineup);
    setCaptain(savedLineup.captain);
    setPenaltyTaker(savedLineup.penaltyTaker);
    setMentality(savedLineup.mentality);
    setIntensity(savedLineup.intensity);
    setShowSavedLineupsModal(false);
    Alert.alert("Success", `Lineup "${savedLineup.name}" loaded successfully!`);
  };

  const deleteSavedLineup = (lineupId) => {
    Alert.alert(
      "Delete Lineup",
      "Are you sure you want to delete this lineup?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            setSavedLineups((prev) =>
              prev.filter((lineup) => lineup.id !== lineupId),
            );
          },
        },
      ],
    );
  };

  // ─── Drag system ──────────────────────────────────────────────────────────

  const startDrag = (player) => {
    isDraggingRef.current = true;
    setDraggingPlayer(player);
  };

  const cancelDrag = () => {
    isDraggingRef.current = false;
    setDraggingPlayer(null);
    setDragOverTarget(null);
  };

  const completeSwap = (targetPlayer, targetPosId) => {
    if (!draggingPlayer) return;
    if (targetPlayer && draggingPlayer.id === targetPlayer.id) {
      cancelDrag();
      return;
    }
    const newLineup = { ...lineup };
    let newSubs = [...substitutes];
    const fromPos = Object.keys(newLineup).find(
      (k) => newLineup[k]?.id === draggingPlayer.id,
    );
    const fromSubIdx = newSubs.findIndex((p) => p.id === draggingPlayer.id);
    if (targetPosId && targetPlayer) {
      if (fromPos) newLineup[fromPos] = targetPlayer;
      else if (fromSubIdx !== -1) newSubs[fromSubIdx] = targetPlayer;
      newLineup[targetPosId] = draggingPlayer;
    } else if (targetPlayer) {
      if (fromPos) {
        newLineup[fromPos] = targetPlayer;
        const tIdx = newSubs.findIndex((p) => p.id === targetPlayer.id);
        if (tIdx !== -1) newSubs[tIdx] = draggingPlayer;
      } else if (fromSubIdx !== -1) {
        const tIdx = newSubs.findIndex((p) => p.id === targetPlayer.id);
        if (tIdx !== -1) {
          newSubs[fromSubIdx] = targetPlayer;
          newSubs[tIdx] = draggingPlayer;
        }
      }
    }
    setLineup(newLineup);
    setSubstitutes(newSubs);
    saveCurrentAsDefault(null, newLineup, newSubs);
    cancelDrag();
  };

  const hitTestPositions = (pageX, pageY) => {
    const layouts = positionLayoutsRef.current;
    for (const posId of Object.keys(layouts)) {
      const r = layouts[posId];
      if (!r) continue;
      if (
        pageX >= r.x &&
        pageX <= r.x + r.w &&
        pageY >= r.y &&
        pageY <= r.y + r.h
      )
        return posId;
    }
    return null;
  };

  // PanResponder for full-screen drag overlay (sits OUTSIDE ScrollView)
  const dragOverlayPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        setDragPos({ x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY });
      },
      onPanResponderMove: (evt) => {
        setDragPos({ x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY });
        setDragOverTarget(
          hitTestPositions(evt.nativeEvent.pageX, evt.nativeEvent.pageY),
        );
      },
      onPanResponderRelease: (evt) => {
        const hitPosId = hitTestPositions(
          evt.nativeEvent.pageX,
          evt.nativeEvent.pageY,
        );
        if (hitPosId) {
          const targetPlayer = lineup[hitPosId] || null;
          completeSwap(targetPlayer, hitPosId);
        } else {
          cancelDrag();
        }
      },
      onPanResponderTerminate: () => cancelDrag(),
    }),
  ).current;

  const renderFormationField = () => {
    const formation = formations[selectedFormation];

    return (
      <View style={styles.fieldContainer}>
        <View
          style={styles.field}
          onLayout={(e) => {
            e.target.measure((_x, _y, _w, _h, pageX, pageY) => {
              fieldLayoutRef.current = { x: pageX, y: pageY };
            });
          }}
        >
          <View style={styles.fieldMarkings}>
            <View style={styles.halfwayLine} />
            <View style={styles.centerCircle} />
            <View style={[styles.penaltyArea, { top: 0 }]} />
            <View style={[styles.penaltyArea, { bottom: 0 }]} />
            <View style={[styles.goalArea, { top: 0 }]} />
            <View style={[styles.goalArea, { bottom: 0 }]} />
          </View>

          {(() => {
            const assignedPlayerIds = [];
            const rowMap = {};
            formation.positions.forEach((pos) => {
              let row;
              if (pos.y >= 85) row = 5;
              else if (pos.y >= 65) row = 4;
              else if (pos.y >= 40) row = 3;
              else if (pos.y >= 15) row = 2;
              else row = 1;
              if (!rowMap[row]) rowMap[row] = [];
              rowMap[row].push(pos);
            });
            const sortedRows = Object.keys(rowMap).sort((a, b) => b - a);

            return sortedRows.map((rowKey) => {
              const positions = rowMap[rowKey];
              return (
                <View key={`row-${rowKey}`} style={styles.pitchGridRow}>
                  {positions.map((pos) => {
                    const assignedPlayer =
                      lineup[pos.id] ||
                      getBestPlayerForPosition(pos.position, assignedPlayerIds);
                    if (
                      assignedPlayer &&
                      !assignedPlayerIds.includes(assignedPlayer.id)
                    ) {
                      assignedPlayerIds.push(assignedPlayer.id);
                    }

                    const isDragOver = dragOverTarget === pos.id;
                    const isDraggingThis =
                      draggingPlayer?.id === assignedPlayer?.id;

                    return (
                      <View
                        key={pos.id}
                        style={styles.pitchGridCell}
                        onLayout={(e) => {
                          e.target.measure((_x, _y, w, h, pageX, pageY) => {
                            positionLayoutsRef.current[pos.id] = {
                              x: pageX,
                              y: pageY,
                              w,
                              h,
                            };
                          });
                        }}
                      >
                        <TouchableOpacity
                          onPress={() => {
                            if (!draggingPlayer) setShowPlayerSelection(pos);
                          }}
                          onLongPress={() => {
                            if (assignedPlayer) startDrag(assignedPlayer);
                          }}
                          delayLongPress={300}
                          activeOpacity={0.7}
                        >
                          <View style={styles.playerTileCard}>
                            <PlayerFace
                              name={assignedPlayer?.name}
                              faceUrl={assignedPlayer?.playerFaceUrl}
                              playerId={assignedPlayer?.id}
                              size={55}
                              color={
                                isDragOver
                                  ? "rgba(255,140,0,0.85)"
                                  : assignedPlayer
                                    ? theme.colors.accent + "30"
                                    : theme.colors.surface
                              }
                              style={[
                                styles.playerTileAvatar,
                                {
                                  borderColor: isDragOver
                                    ? "#FF8C00"
                                    : theme.colors.textPrimary,
                                  opacity: isDraggingThis ? 0.3 : 1,
                                },
                              ]}
                            />

                            {assignedPlayer &&
                              (() => {
                                const seasonStats =
                                  assignedPlayer.statistics?.[
                                    state.currentSeason
                                  ];
                                const goals = seasonStats?.goals || 0;
                                const assists = seasonStats?.assists || 0;
                                const apps = new Set(
                                  (seasonStats?.matches || [])
                                    .filter(
                                      (m) =>
                                        m.statType === "appearance" ||
                                        m.statType === "substitute_appearance",
                                    )
                                    .map((m) => m.matchId),
                                ).size;
                                const seasonAvg =
                                  apps > 0
                                    ? Math.round(
                                        (getEffectiveOverall(assignedPlayer) +
                                          goals * 0.5 +
                                          assists * 0.3) *
                                          10,
                                      ) / 10
                                    : getEffectiveOverall(assignedPlayer);
                                const ratingColor = theme.getRatingColor(
                                  seasonAvg / 10,
                                );

                                return (
                                  <>
                                    <View
                                      style={[
                                        styles.playerTileRatingBadge,
                                        { backgroundColor: ratingColor },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.playerTileRatingText,
                                          {
                                            color: getRatingBgText(ratingColor),
                                          },
                                        ]}
                                      >
                                        {Math.round(seasonAvg)}
                                      </Text>
                                    </View>

                                    {captain?.id === assignedPlayer.id &&
                                      !assignedPlayer.suspended && (
                                        <View style={styles.captainBadge}>
                                          <Text style={styles.captainText}>
                                            C
                                          </Text>
                                        </View>
                                      )}

                                    {assignedPlayer.suspended > 0 && (
                                      <View style={styles.suspensionBadge}>
                                        <Text style={styles.suspensionText}>
                                          {assignedPlayer.suspended}
                                        </Text>
                                      </View>
                                    )}

                                    {goals > 0 &&
                                      Array.from({
                                        length: Math.min(goals, 1),
                                      }).map((_, idx) => (
                                        <View
                                          key={`g${idx}`}
                                          style={[
                                            styles.pitchIconBubble,
                                            styles.pitchIconBottomRight,
                                            { right: 0 - idx * 8 },
                                          ]}
                                        >
                                          <FontAwesome6
                                            name="soccer-ball"
                                            size={12}
                                            color="#000"
                                          />
                                        </View>
                                      ))}
                                    {goals > 1 && (
                                      <View
                                        style={[
                                          styles.pitchIconBubble,
                                          styles.pitchIconBottomRight,
                                          { right: 0 - 2 * 4 },
                                        ]}
                                      >
                                        <Text
                                          style={{
                                            fontSize: goals - 1 > 10 ? 7 : 8,
                                            fontWeight: "700",
                                          }}
                                        >
                                          +{goals - 1}
                                        </Text>
                                      </View>
                                    )}

                                    {assists > 0 &&
                                      Array.from({
                                        length: Math.min(assists, 1),
                                      }).map((_, idx) => (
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
                                            style={{
                                              transform: [{ rotate: "-30deg" }],
                                            }}
                                          />
                                        </View>
                                      ))}
                                    {assists > 1 && (
                                      <View
                                        style={[
                                          styles.pitchIconBubble,
                                          styles.pitchIconBottomLeft,
                                          { left: 0 - 2 * 4 },
                                        ]}
                                      >
                                        <Text
                                          style={{
                                            fontSize: assists - 1 > 10 ? 7 : 8,
                                            fontWeight: "700",
                                          }}
                                        >
                                          +{assists - 1}
                                        </Text>
                                      </View>
                                    )}
                                  </>
                                );
                              })()}
                          </View>

                          <View style={styles.playerTileMetaRow}>
                            <Text
                              style={[
                                styles.playerTileLastName,
                                {
                                  color: theme.colors.textPrimary,
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {assignedPlayer
                                ? lastName(assignedPlayer.name)
                                : ""}
                            </Text>
                          </View>

                          {assignedPlayer && (
                            <StaminaBar
                              fitness={assignedPlayer.fitness}
                              width={55}
                            />
                          )}
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              );
            });
          })()}
        </View>
      </View>
    );
  };

  // Full-screen drag overlay — rendered at root level (outside ScrollView)
  const renderDragOverlay = () => {
    if (!draggingPlayer) return null;
    return (
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 9999,
          elevation: 99,
        }}
        {...dragOverlayPan.panHandlers}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: dragPos.x - fieldLayoutRef.current.x - 20,
            top: dragPos.y - fieldLayoutRef.current.y - 20,
          }}
        >
          <PlayerFace
            name={draggingPlayer.name}
            faceUrl={draggingPlayer.playerFaceUrl}
            playerId={draggingPlayer.id}
            size={40}
            color={theme.colors.accent}
            style={{
              borderColor: theme.colors.textPrimary,
              borderWidth: 2,
              opacity: 0.85,
            }}
          />
        </View>
      </View>
    );
  };

  const renderTacticsHeader = () => (
    <View
      style={[
        styles.tacticsHeader,
        { paddingTop: insets.top + theme.spacing.md },
      ]}
    >
      <View style={styles.tacticsOptions}>
        <TouchableOpacity
          style={styles.tacticsCard}
          onPress={() => setShowPlayerSelection({ type: "captain" })}
        >
          <Text style={styles.tacticsCardIcon}>👑</Text>
          <Text style={styles.tacticsCardLabel}>Captain</Text>
          <Text style={styles.tacticsCardValue}>
            {captain ? lastName(captain.name) : "Select"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.tacticsCard}
          onPress={() => setShowPlayerSelection({ type: "penalty" })}
        >
          <Text style={styles.tacticsCardIcon}>🏃</Text>
          <Text style={styles.tacticsCardLabel}>Penalties</Text>
          <Text style={styles.tacticsCardValue}>
            {penaltyTaker ? lastName(penaltyTaker.name) : "Select"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.tacticsCard}
          onPress={() => setShowFormationModal(true)}
        >
          <Text style={styles.tacticsCardIcon}>📋</Text>
          <Text style={styles.tacticsCardLabel}>Tactic</Text>
          <Text style={styles.tacticsCardValue}>{selectedFormation}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderPlayerSelectionModal = () => {
    if (!showPlayerSelection) return null;

    let availablePlayers = [];
    let title = "";

    if (showPlayerSelection.type === "captain") {
      availablePlayers = currentTeam.players;
      title = "Select Captain";
    } else if (showPlayerSelection.type === "penalty") {
      availablePlayers = currentTeam.players;
      title = "Select Penalty Taker";
    } else if (showPlayerSelection.type === "substitute-swap") {
      // Show all reserves for swapping (no position restriction)
      const formation = formations[selectedFormation];
      const startingXI = [];
      const usedPlayerIds = [];

      formation.positions.forEach((pos) => {
        let player = lineup[pos.id]; // First check if manually assigned
        if (!player) {
          // If not manually assigned, get best available player for position
          player = getBestPlayerForPosition(pos.position, usedPlayerIds);
        }

        if (player && !usedPlayerIds.includes(player.id)) {
          startingXI.push(player.id);
          usedPlayerIds.push(player.id);
        }
      });

      const substituteIds = substitutes.map((p) => p.id);

      availablePlayers = currentTeam.players.filter(
        (player) =>
          !startingXI.includes(player.id) && !substituteIds.includes(player.id),
      );
      title = `Swap ${showPlayerSelection.player.name} with Reserve`;
    } else if (showPlayerSelection.type === "reserve-swap") {
      // Show all substitutes for swapping (no position restriction)
      availablePlayers = substitutes;
      title = `Swap ${showPlayerSelection.player.name} with Substitute`;
    } else {
      // Starting XI position selection - show subs and reserves of same position
      const formation = formations[selectedFormation];
      const startingXI = [];
      const usedPlayerIds = [];

      formation.positions.forEach((pos) => {
        let player = lineup[pos.id]; // First check if manually assigned
        if (!player) {
          // If not manually assigned, get best available player for position
          player = getBestPlayerForPosition(pos.position, usedPlayerIds);
        }

        if (player && !usedPlayerIds.includes(player.id)) {
          startingXI.push(player.id);
          usedPlayerIds.push(player.id);
        }
      });

      // Show all bench players (subs + reserves) with same position
      availablePlayers = currentTeam.players.filter(
        (player) =>
          !startingXI.includes(player.id) &&
          player.position === showPlayerSelection.position,
      );
      title = `Select ${showPlayerSelection.position} for ${showPlayerSelection.id}`;
    }

    return (
      <Modal supportedOrientations={MODAL_ORIENTATIONS}
        visible={!!showPlayerSelection}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowPlayerSelection(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.playerSelectionModal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{title}</Text>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setShowPlayerSelection(null)}
              >
                <Text style={styles.modalCloseText}>×</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={styles.playersScrollView}>
              {availablePlayers.map((player) => (
                <TouchableOpacity
                  key={player.id}
                  style={styles.playerSelectionItem}
                  onPress={() => {
                    if (showPlayerSelection.type === "captain") {
                      setCaptain(player);
                      updateTactics({ captain: player.id });
                      saveCurrentAsDefault();
                    } else if (showPlayerSelection.type === "penalty") {
                      setPenaltyTaker(player);
                      updateTactics({ penaltyTaker: player.id });
                      saveCurrentAsDefault();
                    } else if (showPlayerSelection.type === "substitute-swap") {
                      swapPlayerWithReserve(showPlayerSelection.player, player);
                    } else if (showPlayerSelection.type === "reserve-swap") {
                      swapPlayerWithReserve(player, showPlayerSelection.player);
                    } else {
                      // This is a starting XI position swap
                      swapStartingPlayerWithBench(
                        showPlayerSelection.id,
                        player,
                      );
                    }
                    setShowPlayerSelection(null);
                  }}
                >
                  <View style={styles.playerSelectionInfo}>
                    <PlayerFace
                      name={player.name}
                      faceUrl={player.playerFaceUrl}
                      playerId={player.id}
                      size={50}
                      color={theme.colors.accent}
                      style={styles.playerSelectionCircle}
                    />
                    <View style={styles.playerSelectionDetails}>
                      <Text style={styles.playerSelectionName}>
                        {player.name}
                      </Text>
                      <Text style={styles.playerSelectionPosition}>
                        {player.position} • {player.age}y •{" "}
                        {getEffectiveOverall(player)} OVR
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  };

  const renderSaveLineupModal = () => (
    <Modal supportedOrientations={MODAL_ORIENTATIONS}
      visible={showSaveLineupModal}
      transparent={true}
      animationType="slide"
      onRequestClose={() => setShowSaveLineupModal(false)}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.saveLineupModal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Save Current Lineup</Text>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setShowSaveLineupModal(false)}
            >
              <Text style={styles.modalCloseText}>×</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.saveLineupContent}>
            <Text style={styles.inputLabel}>Lineup Name</Text>
            <TextInput
              style={styles.lineupNameInput}
              value={lineupName}
              onChangeText={setLineupName}
              placeholder="Enter lineup name..."
              placeholderTextColor={theme.colors.textMuted}
              maxLength={30}
            />

            <View style={styles.currentLineupPreview}>
              <Text style={styles.previewLabel}>Current Setup:</Text>
              <Text style={styles.previewText}>
                Formation: {selectedFormation}
              </Text>
              <Text style={styles.previewText}>
                Mentality:{" "}
                {mentality.charAt(0).toUpperCase() + mentality.slice(1)}
              </Text>
              <Text style={styles.previewText}>Intensity: {intensity}%</Text>
            </View>

            <View style={styles.saveLineupActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowSaveLineupModal(false)}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmSaveButton}
                onPress={saveCurrentLineup}
              >
                <Text style={styles.confirmSaveButtonText}>Save Lineup</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );

  const renderSavedLineupsModal = () => (
    <Modal supportedOrientations={MODAL_ORIENTATIONS}
      visible={showSavedLineupsModal}
      transparent={true}
      animationType="slide"
      onRequestClose={() => setShowSavedLineupsModal(false)}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.savedLineupsModal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Saved Lineups</Text>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setShowSavedLineupsModal(false)}
            >
              <Text style={styles.modalCloseText}>×</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={styles.savedLineupsContent}>
            {savedLineups.length === 0 ? (
              <View style={styles.noLineupsContainer}>
                <Text style={styles.noLineupsText}>No saved lineups yet</Text>
                <Text style={styles.noLineupsSubtext}>
                  Save your current lineup to see it here
                </Text>
              </View>
            ) : (
              savedLineups.map((savedLineup) => (
                <View key={savedLineup.id} style={styles.savedLineupCard}>
                  <View style={styles.savedLineupHeader}>
                    <Text style={styles.savedLineupName}>
                      {savedLineup.name}
                    </Text>
                    <TouchableOpacity
                      style={styles.deleteLineupButton}
                      onPress={() => deleteSavedLineup(savedLineup.id)}
                    >
                      <Text style={styles.deleteLineupText}>×</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.savedLineupPreview}>
                    <View style={styles.miniFieldContainer}>
                      <View style={styles.savedMiniField}>
                        {formations[savedLineup.formation].positions.map(
                          (pos, index) => (
                            <View
                              key={index}
                              style={[
                                styles.savedMiniPlayerDot,
                                {
                                  left: `${pos.x}%`,
                                  top: `${pos.y}%`,
                                },
                              ]}
                            />
                          ),
                        )}
                      </View>
                    </View>

                    <View style={styles.savedLineupInfo}>
                      <Text style={styles.savedLineupTactic}>
                        {savedLineup.formation}
                      </Text>
                      <Text style={styles.savedLineupDetails}>
                        {savedLineup.mentality} • {savedLineup.intensity}%
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={styles.loadLineupButton}
                    onPress={() => loadSavedLineup(savedLineup)}
                  >
                    <Text style={styles.loadLineupButtonText}>Load Lineup</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );

  const renderTriggerModal = () => (
    <Modal supportedOrientations={MODAL_ORIENTATIONS}
      visible={showTriggerModal}
      transparent={true}
      animationType="slide"
      onRequestClose={() => {
        setShowTriggerModal(false);
        setEditingTrigger(null);
      }}
    >
      <View style={styles.modalOverlay}>
        <View style={[styles.saveLineupModal, { maxHeight: "85%" }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {editingTrigger ? "Edit Trigger" : "Add Match Trigger"}
            </Text>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => {
                setShowTriggerModal(false);
                setEditingTrigger(null);
              }}
            >
              <Text style={styles.modalCloseText}>×</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ padding: theme.spacing.lg }}>
            {/* Condition selector */}
            <Text style={[styles.inputLabel, { marginBottom: 8 }]}>
              When...
            </Text>
            <View style={{ gap: 6, marginBottom: 20 }}>
              {TRIGGER_CONDITIONS.map((cond) => {
                const isSelected = triggerCondition === cond.id;
                return (
                  <TouchableOpacity
                    key={cond.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      padding: 12,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: isSelected
                        ? theme.colors.accent
                        : theme.colors.cardBorder,
                      backgroundColor: isSelected
                        ? theme.colors.accent + "15"
                        : theme.colors.primary,
                      gap: 10,
                    }}
                    onPress={() => setTriggerCondition(cond.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={{ fontSize: 20 }}>{cond.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "700",
                          color: theme.colors.textPrimary,
                        }}
                      >
                        {cond.label}
                      </Text>
                      <Text
                        style={{
                          fontSize: 12,
                          color: theme.colors.textMuted,
                          marginTop: 1,
                        }}
                      >
                        {cond.description}
                      </Text>
                    </View>
                    {isSelected && (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={theme.colors.accent}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Divider */}
            <View
              style={{
                height: 1,
                backgroundColor: theme.colors.cardBorder,
                marginBottom: 20,
              }}
            />

            {/* Switch to... */}
            <Text style={[styles.inputLabel, { marginBottom: 12 }]}>
              Switch to...
            </Text>

            {/* Formation */}
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: theme.colors.textSecondary,
                marginBottom: 6,
              }}
            >
              Formation
            </Text>
            <TouchableOpacity
              style={{
                backgroundColor: theme.colors.primary,
                borderWidth: 1,
                borderColor: theme.colors.cardBorder,
                borderRadius: theme.borderRadius.sm,
                padding: 12,
                marginBottom: 16,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
              onPress={() => {
                setShowTriggerModal(false);
                setTimeout(() => setShowTriggerFormationPicker(true), 300);
              }}
            >
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: "700",
                    color: theme.colors.textPrimary,
                  }}
                >
                  {triggerFormation}
                </Text>
                {triggerFormationSet && (
                  <Ionicons name="checkmark-circle" size={18} color="#22c55e" />
                )}
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.colors.textMuted}
              />
            </TouchableOpacity>

            {/* Intensity */}
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: theme.colors.textSecondary,
                marginBottom: 6,
              }}
            >
              Intensity: {triggerIntensity}%
            </Text>
            <View style={{ flexDirection: "row", gap: 6, marginBottom: 16 }}>
              {[
                { v: 0, l: "0%" },
                { v: 25, l: "25%" },
                { v: 50, l: "50%" },
                { v: 75, l: "75%" },
                { v: 100, l: "100%" },
              ].map(({ v, l }) => (
                <TouchableOpacity
                  key={v}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: theme.borderRadius.sm,
                    borderWidth: 1,
                    borderColor:
                      triggerIntensity === v
                        ? theme.colors.accent
                        : theme.colors.cardBorder,
                    backgroundColor:
                      triggerIntensity === v
                        ? theme.colors.accent + "20"
                        : theme.colors.primary,
                    alignItems: "center",
                  }}
                  onPress={() => setTriggerIntensity(v)}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "600",
                      color:
                        triggerIntensity === v
                          ? theme.colors.accent
                          : theme.colors.textPrimary,
                    }}
                  >
                    {l}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Mentality */}
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: theme.colors.textSecondary,
                marginBottom: 6,
              }}
            >
              Mentality
            </Text>
            <View style={{ flexDirection: "row", gap: 6, marginBottom: 24 }}>
              {["defensive", "neutral", "offensive"].map((type) => (
                <TouchableOpacity
                  key={type}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: theme.borderRadius.sm,
                    borderWidth: 1,
                    borderColor:
                      triggerMentality === type
                        ? theme.colors.accent
                        : theme.colors.cardBorder,
                    backgroundColor:
                      triggerMentality === type
                        ? theme.colors.accent + "20"
                        : theme.colors.primary,
                    alignItems: "center",
                  }}
                  onPress={() => setTriggerMentality(type)}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "600",
                      color:
                        triggerMentality === type
                          ? theme.colors.accent
                          : theme.colors.textPrimary,
                    }}
                  >
                    {type.charAt(0).toUpperCase() + type.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Save / Cancel */}
            <View style={{ flexDirection: "row", gap: 12 }}>
              <TouchableOpacity
                style={[styles.cancelButton, { flex: 1 }]}
                onPress={() => {
                  setShowTriggerModal(false);
                  setEditingTrigger(null);
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmSaveButton, { flex: 1 }]}
                onPress={saveTrigger}
              >
                <Text style={styles.confirmSaveButtonText}>
                  {editingTrigger ? "Update" : "Add Trigger"}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={{ height: 20 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );

  const renderTriggerFormationPicker = () => {
    if (!showTriggerFormationPicker) return null;
    const selectedFm = formations[triggerFormation];
    const previewPositions = selectedFm?.positions || [];

    return (
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: theme.colors.primary,
          zIndex: 1000,
        }}
      >
        {/* Header */}
        <View
          style={{
            paddingTop: insets.top + 12,
            paddingBottom: 12,
            paddingHorizontal: 16,
            backgroundColor: theme.colors.surface,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.cardBorder,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <TouchableOpacity
            onPress={() => {
              setShowTriggerFormationPicker(false);
              setTimeout(() => setShowTriggerModal(true), 300);
            }}
          >
            <Text
              style={{
                fontSize: 15,
                color: theme.colors.textMuted,
                fontWeight: "600",
              }}
            >
              Cancel
            </Text>
          </TouchableOpacity>
          <Text
            style={{
              fontSize: 16,
              fontWeight: "800",
              color: theme.colors.textPrimary,
            }}
          >
            Choose Formation
          </Text>
          <View style={{ width: 50 }} />
        </View>

        <ScrollView showsVerticalScrollIndicator={false}>
          {/* Formation grid */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 10,
              padding: 16,
              paddingBottom: 8,
            }}
          >
            {Object.values(formations).map((fm) => (
              <TouchableOpacity
                key={fm.name}
                style={{
                  width: (SCREEN_WIDTH - 62) / 4,
                  aspectRatio: 1,
                  backgroundColor:
                    triggerFormation === fm.name
                      ? theme.colors.accent + "20"
                      : theme.colors.surface,
                  borderRadius: 10,
                  padding: 6,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: triggerFormation === fm.name ? 2 : 1,
                  borderColor:
                    triggerFormation === fm.name
                      ? theme.colors.accent
                      : theme.colors.cardBorder,
                }}
                onPress={() => setTriggerFormation(fm.name)}
              >
                <View
                  style={{
                    width: "100%",
                    height: "60%",
                    backgroundColor: "#2E7D32",
                    borderRadius: 3,
                    position: "relative",
                    marginBottom: 4,
                    borderWidth: 1,
                    borderColor: "#FFFFFF",
                  }}
                >
                  {fm.positions.map((pos, idx) => (
                    <View
                      key={idx}
                      style={{
                        position: "absolute",
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        width: 4,
                        height: 4,
                        borderRadius: 2,
                        backgroundColor: "#FFF",
                        transform: [{ translateX: -2 }, { translateY: -2 }],
                      }}
                    />
                  ))}
                </View>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: theme.colors.textPrimary,
                  }}
                >
                  {fm.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Pitch preview */}
          <View style={{ marginHorizontal: 16, marginTop: 8 }}>
            <View
              style={{
                backgroundColor: "#2E7D32",
                borderRadius: 10,
                height: 380,
                position: "relative",
                borderWidth: 1.5,
                borderColor: "#2d6a3d",
                overflow: "hidden",
              }}
            >
              {/* Field markings */}
              <View
                style={{
                  position: "absolute",
                  top: "50%",
                  left: 0,
                  right: 0,
                  height: 2,
                  backgroundColor: "rgba(255,255,255,0.25)",
                }}
              />
              <View
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  borderWidth: 1.5,
                  borderColor: "rgba(255,255,255,0.25)",
                  transform: [{ translateX: -30 }, { translateY: -30 }],
                }}
              />
              <View
                style={{
                  position: "absolute",
                  left: "20%",
                  width: "60%",
                  height: "14%",
                  top: 0,
                  borderWidth: 1.5,
                  borderColor: "rgba(255,255,255,0.25)",
                }}
              />
              <View
                style={{
                  position: "absolute",
                  left: "20%",
                  width: "60%",
                  height: "14%",
                  bottom: 0,
                  borderWidth: 1.5,
                  borderColor: "rgba(255,255,255,0.25)",
                }}
              />

              {previewPositions.map((pos) => (
                <View
                  key={pos.id}
                  style={{
                    position: "absolute",
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    alignItems: "center",
                    transform: [{ translateX: -20 }, { translateY: -20 }],
                  }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: theme.colors.accent + "cc",
                      justifyContent: "center",
                      alignItems: "center",
                      borderWidth: 2,
                      borderColor: theme.colors.accent,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "800",
                        color: "#fff",
                      }}
                    >
                      {pos.id}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          {/* Formation info */}
          <View
            style={{
              alignItems: "center",
              paddingVertical: 16,
              marginBottom: 100,
            }}
          >
            <Text
              style={{
                fontSize: 24,
                fontWeight: "800",
                color: theme.colors.textPrimary,
              }}
            >
              {triggerFormation}
            </Text>
            <Text
              style={{
                fontSize: 14,
                color: theme.colors.textMuted,
                marginTop: 2,
              }}
            >
              {selectedFm?.type || ""}
            </Text>
          </View>
        </ScrollView>

        {/* Floating DONE button */}
        <View
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            padding: 16,
            paddingBottom: insets.bottom + 16,
            backgroundColor: "transparent",
          }}
        >
          <TouchableOpacity
            style={{
              backgroundColor: theme.colors.accent,
              borderRadius: 14,
              paddingVertical: 16,
              alignItems: "center",
              shadowColor: "#000",
              shadowOffset: { width: 0, height: -2 },
              shadowOpacity: 0.3,
              shadowRadius: 6,
              elevation: 8,
            }}
            onPress={() => {
              setTriggerFormationSet(true);
              setShowTriggerFormationPicker(false);
              setTimeout(() => setShowTriggerModal(true), 300);
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "800",
                color: "#FFF",
              }}
            >
              Done
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderFormationModal = () => (
    <Modal supportedOrientations={MODAL_ORIENTATIONS}
      visible={showFormationModal}
      transparent={true}
      animationType="slide"
      onRequestClose={() => setShowFormationModal(false)}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.formationModal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select Formation</Text>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setShowFormationModal(false)}
            >
              <Text style={styles.modalCloseText}>×</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={styles.formationsContainer}>
            {["Offensive", "Balanced", "Defensive"].map((type) => (
              <View key={type} style={styles.formationCategory}>
                <Text style={styles.formationCategoryTitle}>{type}</Text>
                <View style={styles.formationGrid}>
                  {Object.values(formations)
                    .filter((formation) => formation.type === type)
                    .map((formation) => (
                      <TouchableOpacity
                        key={formation.name}
                        style={[
                          styles.formationOption,
                          selectedFormation === formation.name &&
                            styles.selectedFormation,
                        ]}
                        onPress={() => {
                          updateFormation(formation.name);
                          setShowFormationModal(false);
                        }}
                      >
                        <View style={styles.miniField}>
                          {formation.positions.map((pos, index) => (
                            <View
                              key={index}
                              style={[
                                styles.miniPlayerDot,
                                {
                                  left: `${pos.x}%`,
                                  top: `${pos.y}%`,
                                },
                              ]}
                            />
                          ))}
                        </View>
                        <Text style={styles.formationName}>
                          {formation.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );

  return (
    <View style={styles.container}>
      {renderTacticsHeader()}
      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {renderFormationField()}

        {/* Substitutes Section */}
        <View style={styles.substitutesSection}>
          <Text style={styles.substitutesTitle}>
            Substitutes ({substitutes.length})
          </Text>
          <ScrollView showsVerticalScrollIndicator={false}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.substitutesScroll}
          >
            {substitutes.map((player) => (
              <TouchableOpacity
                key={player.id}
                style={styles.substituteCard}
                onPress={() => {
                  if (player.suspended > 0) return; // can't sub on banned player
                  if (draggingPlayer && draggingPlayer.id !== player.id) {
                    // Swap dragging player with this substitute
                    const newSubs = [...substitutes];
                    const subIdx = newSubs.findIndex((p) => p.id === player.id);
                    // Find where draggingPlayer is currently
                    const fromPos = Object.keys(lineup).find(
                      (k) => lineup[k]?.id === draggingPlayer.id,
                    );
                    if (fromPos) {
                      const newLineup = { ...lineup };
                      newLineup[fromPos] = player;
                      newSubs[subIdx] = draggingPlayer;
                      setLineup(newLineup);
                      setSubstitutes(newSubs);
                      saveCurrentAsDefault(null, newLineup, newSubs);
                    } else {
                      // draggingPlayer is also a sub
                      const fromIdx = newSubs.findIndex(
                        (p) => p.id === draggingPlayer.id,
                      );
                      if (fromIdx !== -1) {
                        newSubs[fromIdx] = player;
                        newSubs[subIdx] = draggingPlayer;
                        setSubstitutes(newSubs);
                        saveCurrentAsDefault(null, null, newSubs);
                      }
                    }
                    setDraggingPlayer(null);
                    setDragOverTarget(null);
                  } else if (!draggingPlayer) {
                    setShowPlayerSelection({ type: "substitute-swap", player });
                  }
                }}
                onLongPress={() => {
                  if (player.suspended > 0) return;
                  setDraggingPlayer(player);
                  setDragOverTarget(null);
                }}
                delayLongPress={200}
              >
                <View style={{ alignItems: "center", position: "relative" }}>
                  <PlayerFace
                    name={player.name}
                    faceUrl={player.playerFaceUrl}
                    playerId={player.id}
                    size={50}
                    color={theme.colors.surface}
                    style={[
                      styles.substituteCircle,
                      {
                        opacity:
                          player.suspended > 0 ||
                          draggingPlayer?.id === player.id
                            ? 0.4
                            : 1,
                      },
                    ]}
                  />
                  {(() => {
                    const icons = getPlayerSeasonIcons(
                      player,
                      state.currentSeason,
                    );
                    if (!icons) return null;
                    return (
                      <>
                        {icons.goals > 0 && (
                          <View
                            style={[
                              styles.subIconBubble,
                              { bottom: -2, right: -4 },
                            ]}
                          >
                            <FontAwesome6
                              name="soccer-ball"
                              size={10}
                              color="#000"
                            />
                          </View>
                        )}
                        {icons.assists > 0 && (
                          <View
                            style={[
                              styles.subIconBubble,
                              { bottom: -2, left: -4 },
                            ]}
                          >
                            <MaterialCommunityIcons
                              name="shoe-cleat"
                              size={10}
                              color="#000"
                              style={{ transform: [{ rotate: "-30deg" }] }}
                            />
                          </View>
                        )}
                        {icons.yellows > 0 && (
                          <View
                            style={[
                              styles.subIconBubble,
                              { top: 18, left: -4 },
                            ]}
                          >
                            <MaterialCommunityIcons
                              name="card"
                              size={11}
                              color="#facc15"
                              style={{ transform: [{ rotate: "90deg" }] }}
                            />
                          </View>
                        )}
                        {icons.reds > 0 && (
                          <View
                            style={[
                              styles.subIconBubble,
                              { top: 18, left: -4 },
                            ]}
                          >
                            <MaterialCommunityIcons
                              name="card"
                              size={11}
                              color="#ef4444"
                              style={{ transform: [{ rotate: "90deg" }] }}
                            />
                          </View>
                        )}
                        {icons.injured && (
                          <View
                            style={[
                              styles.subIconBubble,
                              { top: 0, right: -4 },
                            ]}
                          >
                            <Ionicons name="medkit" size={9} color="#ef4444" />
                          </View>
                        )}
                      </>
                    );
                  })()}
                  {/* Suspension badge */}
                  {player.suspended > 0 && (
                    <>
                      <View
                        style={[styles.subIconBubble, { top: 18, left: -4 }]}
                      >
                        <MaterialCommunityIcons
                          name="card"
                          size={9}
                          color="#ef4444"
                          style={{ transform: [{ rotate: "90deg" }] }}
                        />
                      </View>
                      <View
                        style={[styles.subIconBubble, { top: 18, left: -14 }]}
                      >
                        <Text
                          style={{
                            fontSize: 7,
                            fontWeight: "800",
                            color: "#ef4444",
                          }}
                        >
                          {player.suspended}
                        </Text>
                      </View>
                    </>
                  )}
                </View>
                <Text
                  style={[
                    styles.substituteRating,
                    {
                      color:
                        player.suspended > 0
                          ? theme.colors.textTertiary
                          : theme.getRatingColor(
                              getEffectiveOverall(player) / 10,
                            ),
                    },
                  ]}
                >
                  {getEffectiveOverall(player)}
                </Text>
                <Text
                  style={[
                    styles.substituteName,
                    player.suspended > 0 && {
                      color: theme.colors.textTertiary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {lastName(player.name)}
                </Text>
                <Text style={styles.substitutePosition}>{player.position}</Text>
                <StaminaBar fitness={player.fitness} width={50} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Reserves Section */}
        <View style={styles.reservesSection}>
          <Text style={styles.reservesTitle}>
            Reserves (
            {(() => {
              const formation = formations[selectedFormation];
              const startingXI = [];
              const usedPlayerIds = [];

              formation.positions.forEach((pos) => {
                let player = lineup[pos.id]; // First check if manually assigned
                if (!player) {
                  // If not manually assigned, get best available player for position
                  player = getBestPlayerForPosition(
                    pos.position,
                    usedPlayerIds,
                  );
                }

                if (player && !usedPlayerIds.includes(player.id)) {
                  startingXI.push(player.id);
                  usedPlayerIds.push(player.id);
                }
              });

              const substituteIds = substitutes.map((p) => p.id);
              const reserveCount = currentTeam.players.filter(
                (player) =>
                  !startingXI.includes(player.id) &&
                  !substituteIds.includes(player.id),
              ).length;

              return reserveCount;
            })()}
            )
          </Text>
          <ScrollView showsVerticalScrollIndicator={false}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.reservesScroll}
          >
            {(() => {
              const formation = formations[selectedFormation];
              const startingXI = [];
              const usedPlayerIds = [];

              // Get all players in starting XI, ensuring no duplicates
              formation.positions.forEach((pos) => {
                let player = lineup[pos.id]; // First check if manually assigned
                if (!player) {
                  // If not manually assigned, get best available player for position
                  player = getBestPlayerForPosition(
                    pos.position,
                    usedPlayerIds,
                  );
                }

                if (player && !usedPlayerIds.includes(player.id)) {
                  startingXI.push(player.id);
                  usedPlayerIds.push(player.id);
                }
              });

              // Get substitute IDs
              const substituteIds = substitutes.map((p) => p.id);

              // Filter reserves: not in starting XI and not in substitutes
              const reservePlayers = currentTeam.players.filter(
                (player) =>
                  !startingXI.includes(player.id) &&
                  !substituteIds.includes(player.id),
              );

              return reservePlayers.map((player) => (
                <TouchableOpacity
                  key={player.id}
                  style={styles.reserveCard}
                  onPress={() => {
                    if (player.suspended > 0) return;
                    if (draggingPlayer && draggingPlayer.id !== player.id) {
                      // Swap dragging player with this reserve
                      const fromPos = Object.keys(lineup).find(
                        (k) => lineup[k]?.id === draggingPlayer.id,
                      );
                      const fromSubIdx = substitutes.findIndex(
                        (p) => p.id === draggingPlayer.id,
                      );
                      if (fromPos) {
                        // draggingPlayer is on field
                        const newLineup = { ...lineup };
                        newLineup[fromPos] = player;
                        setLineup(newLineup);
                        saveCurrentAsDefault(null, newLineup);
                      } else if (fromSubIdx !== -1) {
                        // draggingPlayer is on bench
                        const newSubs = [...substitutes];
                        newSubs[fromSubIdx] = player;
                        setSubstitutes(newSubs);
                        saveCurrentAsDefault(null, null, newSubs);
                      }
                      setDraggingPlayer(null);
                      setDragOverTarget(null);
                    } else if (!draggingPlayer) {
                      setShowPlayerSelection({ type: "reserve-swap", player });
                    }
                  }}
                  onLongPress={() => {
                    if (player.suspended > 0) return;
                    setDraggingPlayer(player);
                    setDragOverTarget(null);
                  }}
                  delayLongPress={200}
                >
                  <View style={{ alignItems: "center", position: "relative" }}>
                    <PlayerFace
                      name={player.name}
                      faceUrl={player.playerFaceUrl}
                      playerId={player.id}
                      size={40}
                      color={theme.colors.surface}
                      style={[
                        styles.reserveCircle,
                        {
                          opacity:
                            player.suspended > 0 ||
                            draggingPlayer?.id === player.id
                              ? 0.4
                              : 1,
                        },
                      ]}
                    />
                    {(() => {
                      const icons = getPlayerSeasonIcons(
                        player,
                        state.currentSeason,
                      );
                      if (!icons) return null;
                      return (
                        <>
                          {icons.goals > 0 && (
                            <View
                              style={[
                                styles.subIconBubble,
                                { bottom: -2, right: -4 },
                              ]}
                            >
                              <FontAwesome6
                                name="soccer-ball"
                                size={10}
                                color="#000"
                              />
                            </View>
                          )}
                          {icons.assists > 0 && (
                            <View
                              style={[
                                styles.subIconBubble,
                                { bottom: -2, left: -4 },
                              ]}
                            >
                              <MaterialCommunityIcons
                                name="shoe-cleat"
                                size={10}
                                color="#000"
                                style={{ transform: [{ rotate: "-30deg" }] }}
                              />
                            </View>
                          )}
                          {icons.yellows > 0 && (
                            <View
                              style={[
                                styles.subIconBubble,
                                { top: 14, left: -4 },
                              ]}
                            >
                              <MaterialCommunityIcons
                                name="card"
                                size={9}
                                color="#facc15"
                                style={{ transform: [{ rotate: "90deg" }] }}
                              />
                            </View>
                          )}
                          {icons.reds > 0 && (
                            <View
                              style={[
                                styles.subIconBubble,
                                { top: 14, left: -4 },
                              ]}
                            >
                              <MaterialCommunityIcons
                                name="card"
                                size={9}
                                color="#ef4444"
                                style={{ transform: [{ rotate: "90deg" }] }}
                              />
                            </View>
                          )}
                          {icons.injured && (
                            <View
                              style={[
                                styles.subIconBubble,
                                { top: 0, right: -4 },
                              ]}
                            >
                              <Ionicons
                                name="medkit"
                                size={7}
                                color="#ef4444"
                              />
                            </View>
                          )}
                        </>
                      );
                    })()}
                    {/* Suspension badge */}
                    {player.suspended > 0 && (
                      <>
                        <View
                          style={[styles.subIconBubble, { top: 14, left: -4 }]}
                        >
                          <MaterialCommunityIcons
                            name="card"
                            size={9}
                            color="#ef4444"
                            style={{ transform: [{ rotate: "90deg" }] }}
                          />
                        </View>
                        <View
                          style={[styles.subIconBubble, { top: 14, left: -12 }]}
                        >
                          <Text
                            style={{
                              fontSize: 9,
                              fontWeight: "800",
                              color: "#ef4444",
                            }}
                          >
                            {player.suspended}
                          </Text>
                        </View>
                      </>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.reserveRating,
                      {
                        color:
                          player.suspended > 0
                            ? theme.colors.textTertiary
                            : theme.getRatingColor(
                                getEffectiveOverall(player) / 10,
                              ),
                      },
                    ]}
                  >
                    {getEffectiveOverall(player)}
                  </Text>
                  <Text
                    style={[
                      styles.reserveName,
                      player.suspended > 0 && {
                        color: theme.colors.textTertiary,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {lastName(player.name)}
                  </Text>
                  <Text style={styles.reservePosition}>{player.position}</Text>
                  <StaminaBar fitness={player.fitness} width={40} />
                </TouchableOpacity>
              ));
            })()}
          </ScrollView>
        </View>

        {/* Settings Section */}
        <View style={styles.settingsSection}>
          <Text style={styles.settingsTitle}>Team Settings</Text>

          {/* Best Lineup */}
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Best Lineup</Text>
              <Text style={styles.settingDescription}>
                Automatically set optimal formation and players
              </Text>
            </View>
            <TouchableOpacity
              style={styles.bestLineupButton}
              onPress={setBestLineup}
            >
              <Text style={styles.bestLineupButtonText}>Auto Set</Text>
            </TouchableOpacity>
          </View>

          {/* Auto Sub */}
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingLabel}>Auto Substitutions</Text>
              <Text style={styles.settingDescription}>
                Automatically substitute tired/injured players
              </Text>
            </View>
            <Switch
              value={autoSub}
              onValueChange={(value) => {
                setAutoSub(value);
                updateTactics({ autoSub: value });
              }}
              trackColor={{
                false: theme.colors.surface,
                true: theme.colors.accent,
              }}
              thumbColor={autoSub ? "#fff" : "#f4f3f4"}
            />
          </View>

          {/* Intensity */}
          <View style={styles.settingColumn}>
            <Text style={styles.settingLabel}>Intensity: {intensity}%</Text>
            <Text style={styles.settingDescription}>
              {getIntensityDescription(intensity)}
            </Text>
            <View style={{ flexDirection: "row", gap: 6, marginTop: 12 }}>
              {[
                { v: 0, l: "0%" },
                { v: 25, l: "25%" },
                { v: 50, l: "50%" },
                { v: 75, l: "75%" },
                { v: 100, l: "100%" },
              ].map(({ v, l }) => (
                <TouchableOpacity
                  key={v}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: theme.borderRadius.sm,
                    borderWidth: 1,
                    borderColor:
                      intensity === v
                        ? theme.colors.accent
                        : theme.colors.cardBorder,
                    backgroundColor:
                      intensity === v
                        ? theme.colors.accent + "20"
                        : theme.colors.primary,
                    alignItems: "center",
                  }}
                  onPress={() => {
                    setIntensity(v);
                    updateTactics({ intensity: v });
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "600",
                      color:
                        intensity === v
                          ? theme.colors.accent
                          : theme.colors.textPrimary,
                    }}
                  >
                    {l}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Mentality */}
          <View style={styles.settingColumn}>
            <Text style={styles.settingLabel}>Mentality</Text>
            <View style={styles.mentalityButtons}>
              {["defensive", "neutral", "offensive"].map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[
                    styles.mentalityButton,
                    mentality === type && styles.selectedMentalityButton,
                  ]}
                  onPress={() => {
                    setMentality(type);
                    updateTactics({ mentality: type });
                  }}
                >
                  <Text
                    style={[
                      styles.mentalityButtonText,
                      mentality === type && styles.selectedMentalityButtonText,
                    ]}
                  >
                    {type.charAt(0).toUpperCase() + type.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Saved Lineups */}
          <View style={styles.settingColumn}>
            <Text style={styles.settingLabel}>Saved Lineups</Text>
            <View style={styles.savedLineupsButtons}>
              <TouchableOpacity
                style={styles.saveLineupButton}
                onPress={() => setShowSaveLineupModal(true)}
              >
                <Text style={styles.saveLineupButtonText}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.viewLineupsButton}
                onPress={() => setShowSavedLineupsModal(true)}
              >
                <Text style={styles.viewLineupsButtonText}>
                  Saved Lineups ({savedLineups.length})
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Match Triggers */}
          <View style={[styles.settingColumn, { borderBottomWidth: 0 }]}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View>
                <Text style={styles.settingLabel}>Match Triggers</Text>
                <Text style={styles.settingDescription}>
                  Auto-adjust tactics during match based on score
                </Text>
              </View>
              <TouchableOpacity
                style={[
                  styles.bestLineupButton,
                  { flexDirection: "row", alignItems: "center", gap: 4 },
                ]}
                onPress={() => {
                  resetTriggerForm();
                  setEditingTrigger(null);
                  setShowTriggerModal(true);
                }}
              >
                <Ionicons name="add" size={16} color="#FFF" />
                <Text style={styles.bestLineupButtonText}>Add</Text>
              </TouchableOpacity>
            </View>

            {matchTriggers.length === 0 ? (
              <View style={{ paddingVertical: 14, alignItems: "center" }}>
                <Text style={{ fontSize: 13, color: theme.colors.textMuted }}>
                  No triggers set. Tap + to add one.
                </Text>
              </View>
            ) : (
              <View style={{ marginTop: 10, gap: 8 }}>
                {matchTriggers.map((trigger) => (
                  <View
                    key={trigger.id}
                    style={{
                      backgroundColor: theme.colors.primary,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.colors.cardBorder,
                      padding: 12,
                    }}
                  >
                    {/* Condition header */}
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: 10,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Text style={{ fontSize: 18 }}>
                          {getConditionIcon(trigger.condition)}
                        </Text>
                        <Text
                          style={{
                            fontSize: 15,
                            fontWeight: "700",
                            color: theme.colors.textPrimary,
                          }}
                        >
                          {getConditionLabel(trigger.condition)}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 6 }}>
                        <TouchableOpacity
                          onPress={() => startEditTrigger(trigger)}
                          style={{ padding: 4 }}
                        >
                          <Ionicons
                            name="pencil"
                            size={16}
                            color={theme.colors.accent}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => deleteTrigger(trigger.id)}
                          style={{ padding: 4 }}
                        >
                          <Ionicons name="trash" size={16} color="#FF4444" />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Trigger settings row */}
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View
                        style={{
                          flex: 1,
                          backgroundColor: theme.colors.surface,
                          borderRadius: 8,
                          padding: 8,
                          alignItems: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            color: theme.colors.textMuted,
                            marginBottom: 2,
                          }}
                        >
                          Formation
                        </Text>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: theme.colors.textPrimary,
                          }}
                        >
                          {trigger.formation}
                        </Text>
                      </View>
                      <View
                        style={{
                          flex: 1,
                          backgroundColor: theme.colors.surface,
                          borderRadius: 8,
                          padding: 8,
                          alignItems: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            color: theme.colors.textMuted,
                            marginBottom: 2,
                          }}
                        >
                          Intensity
                        </Text>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: theme.colors.textPrimary,
                          }}
                        >
                          {trigger.intensity}%
                        </Text>
                      </View>
                      <View
                        style={{
                          flex: 1,
                          backgroundColor: theme.colors.surface,
                          borderRadius: 8,
                          padding: 8,
                          alignItems: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            color: theme.colors.textMuted,
                            marginBottom: 2,
                          }}
                        >
                          Mentality
                        </Text>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "700",
                            color: theme.colors.textPrimary,
                          }}
                        >
                          {trigger.mentality.charAt(0).toUpperCase() +
                            trigger.mentality.slice(1)}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {renderPlayerSelectionModal()}
      {renderFormationModal()}
      {renderSaveLineupModal()}
      {renderSavedLineupsModal()}
      {renderTriggerModal()}
      {renderTriggerFormationPicker()}
      {renderDragOverlay()}
    </View>
  );
};

const styles = trackStyles({
  container: {
    flex: 1,
    backgroundColor: theme.colors.primary,
  },
  noTeamText: {
    fontSize: 18,
    textAlign: "center",
    marginTop: 100,
    color: theme.colors.textMuted,
  },
  content: {
    flex: 1,
  },

  // Header Styles
  tacticsHeader: {
    backgroundColor: theme.colors.surface,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
  },
  tacticsOptions: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tacticsCard: {
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    alignItems: "center",
    flex: 1,
    marginHorizontal: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  tacticsCardIcon: {
    fontSize: 16,
    marginBottom: theme.spacing.xs,
  },
  tacticsCardLabel: {
    fontSize: 12,
    color: theme.colors.textMuted,
    marginBottom: 2,
  },
  tacticsCardValue: {
    fontSize: 14,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
  },

  // Field Styles
  fieldContainer: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    marginVertical: 0,
  },
  field: {
    backgroundColor: "#1a5c2a",
    borderRadius: 0,
    flex: 1,
    minHeight: 500,
    position: "relative",
    margin: 0,
    borderColor: "#b62828ff",
    overflow: "hidden",
  },
  playerTileCard: {
    width: 55,
    height: 55,
    position: "relative",
  },
  playerTileAvatar: {
    width: 55,
    height: 55,
    borderRadius: 27.5,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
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
  playerTileRatingText: {
    fontSize: 9,
    fontWeight: "800",
  },
  captainBadge: {
    position: "absolute",
    top: -5,
    left: -4,
    backgroundColor: "#FFD700",
    borderRadius: 8,
    width: 16,
    height: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  captainText: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#000",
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
  pitchIconBottomRight: {
    bottom: -3,
    right: 3,
  },
  pitchIconBottomLeft: {
    bottom: -3,
    left: 3,
  },
  suspensionBadge: {
    position: "absolute",
    top: -5,
    left: -5,
    backgroundColor: "#FF4444",
    borderRadius: 8,
    width: 16,
    height: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  suspensionText: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#FFF",
  },
  suspensionBadgeText: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#FFF",
  },
  captainPrefix: {
    color: "#FFD700",
    fontWeight: "bold",
  },

  // Field Markings Styles (matching MatchDetailScreen)
  pitchPlayersOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "column",
  },
  pitchGridRow: { flex: 1, flexDirection: "row" },
  pitchGridCell: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  fieldMarkings: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  centerCircle: {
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
  halfwayLine: {
    position: "absolute",
    top: "50%",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: "rgba(255,255,255,0.3)",
  },
  penaltyArea: {
    position: "absolute",
    left: "20%",
    width: "60%",
    height: "18%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  goalArea: {
    position: "absolute",
    left: "35%",
    width: "30%",
    height: "8%",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },

  // Substitutes Styles
  substitutesSection: {
    backgroundColor: theme.colors.surface,
    paddingVertical: theme.spacing.md,
    marginTop: 0,
  },
  substitutesTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
  },
  substitutesScroll: {
    paddingLeft: theme.spacing.md,
  },
  substituteCard: {
    alignItems: "center",
    marginRight: theme.spacing.md,
    width: 80,
  },
  substituteCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: theme.colors.surface,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: theme.colors.cardBorder,
    marginBottom: theme.spacing.xs,
  },
  substituteInitials: {
    fontSize: 14,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
  },
  substituteRating: {
    fontSize: 12,
    fontWeight: "bold",
    color: theme.colors.accent,
    marginBottom: 2,
  },
  substituteName: {
    fontSize: 12,
    color: theme.colors.textPrimary,
    textAlign: "center",
    marginBottom: 2,
  },
  substitutePosition: {
    fontSize: 10,
    color: theme.colors.textMuted,
  },
  subIconBubble: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },

  // Reserves Styles
  reservesSection: {
    backgroundColor: theme.colors.surfaceVariant,
    paddingVertical: theme.spacing.md,
    marginTop: 0,
  },
  reservesTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
  },
  reservesScroll: {
    paddingLeft: theme.spacing.md,
  },
  reserveCard: {
    alignItems: "center",
    marginRight: theme.spacing.md,
    width: 70,
    opacity: 0.8,
  },
  reserveCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    marginBottom: theme.spacing.xs,
  },
  reserveInitials: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  reserveRating: {
    fontSize: 10,
    fontWeight: "600",
    color: theme.colors.textMuted,
    marginBottom: 2,
  },
  reserveName: {
    fontSize: 10,
    color: theme.colors.textSecondary,
    textAlign: "center",
    marginBottom: 2,
  },
  reservePosition: {
    fontSize: 8,
    color: theme.colors.textMuted,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    justifyContent: "flex-end",
  },
  playerSelectionModal: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.lg,
    borderTopRightRadius: theme.borderRadius.lg,
    maxHeight: "80%",
    paddingBottom: 20,
  },
  formationModal: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.lg,
    borderTopRightRadius: theme.borderRadius.lg,
    maxHeight: "90%",
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
  },
  modalCloseButton: {
    padding: theme.spacing.sm,
  },
  modalCloseText: {
    fontSize: 24,
    color: theme.colors.textPrimary,
  },
  playersScrollView: {
    maxHeight: 400,
  },
  playerSelectionItem: {
    padding: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
  },
  playerSelectionInfo: {
    flexDirection: "row",
    alignItems: "center",
  },
  playerSelectionCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: theme.colors.accent,
    justifyContent: "center",
    alignItems: "center",
    marginRight: theme.spacing.md,
  },
  playerSelectionInitials: {
    fontSize: 16,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
  },
  playerSelectionDetails: {
    flex: 1,
  },
  playerSelectionName: {
    fontSize: 16,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
    marginBottom: 4,
  },
  playerSelectionPosition: {
    fontSize: 14,
    color: theme.colors.textMuted,
  },

  // Formation Modal Styles
  formationsContainer: {
    padding: theme.spacing.md,
  },
  formationCategory: {
    marginBottom: theme.spacing.lg,
  },
  formationCategoryTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: theme.colors.textMuted,
    marginBottom: theme.spacing.md,
  },
  formationGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  formationOption: {
    width: "30%",
    aspectRatio: 1,
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing.md,
    borderWidth: 2,
    borderColor: "transparent",
  },
  selectedFormation: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent + "20",
  },
  miniField: {
    width: "100%",
    height: 60,
    backgroundColor: "#2E7D32",
    borderRadius: 4,
    position: "relative",
    marginBottom: theme.spacing.xs,
    borderWidth: 1,
    borderColor: "#FFFFFF",
  },
  miniPlayerDot: {
    position: "absolute",
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.textPrimary,
    transform: [{ translateX: -2 }, { translateY: -2 }], // Center the dots properly
  },
  formationName: {
    fontSize: 14,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
  },

  // Settings Styles
  settingsSection: {
    backgroundColor: theme.colors.surface,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    marginTop: 0,
  },
  settingsTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.md,
  },
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
  },
  settingColumn: {
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.cardBorder,
  },
  settingInfo: {
    flex: 1,
    marginRight: theme.spacing.md,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.textPrimary,
    marginBottom: 4,
  },
  settingDescription: {
    fontSize: 14,
    color: theme.colors.textMuted,
    lineHeight: 18,
  },
  bestLineupButton: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
  },
  bestLineupButtonText: {
    color: "#FFF",
    fontWeight: "600",
    fontSize: 14,
  },
  sliderContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: theme.spacing.sm,
  },
  sliderLabel: {
    fontSize: 12,
    color: theme.colors.textMuted,
    minWidth: 20,
    textAlign: "center",
  },
  customSlider: {
    flex: 1,
    height: 40,
    marginHorizontal: theme.spacing.sm,
    position: "relative",
    justifyContent: "center",
    paddingVertical: 10,
  },
  sliderTrack: {
    height: 4,
    backgroundColor: theme.colors.cardBorder,
    borderRadius: 2,
  },
  sliderFill: {
    position: "absolute",
    height: 4,
    backgroundColor: theme.colors.accent,
    borderRadius: 2,
  },
  sliderThumb: {
    position: "absolute",
    width: 16,
    height: 16,
    backgroundColor: "#FFF",
    borderRadius: 8,
    borderWidth: 2,
    borderColor: theme.colors.accent,
    marginLeft: -8,
  },
  mentalityButtons: {
    flexDirection: "row",
    marginTop: theme.spacing.sm,
  },
  mentalityButton: {
    flex: 1,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xs,
    backgroundColor: theme.colors.primary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    borderRadius: theme.borderRadius.sm,
    marginHorizontal: 2,
  },
  selectedMentalityButton: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  mentalityButtonText: {
    textAlign: "center",
    fontSize: 14,
    fontWeight: "500",
    color: theme.colors.textPrimary,
  },
  selectedMentalityButtonText: {
    color: "#FFF",
  },

  // Saved Lineups Styles
  savedLineupsButtons: {
    flexDirection: "row",
    marginTop: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  saveLineupButton: {
    flex: 1,
    backgroundColor: theme.colors.accent,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    alignItems: "center",
  },
  saveLineupButtonText: {
    color: "#FFF",
    fontWeight: "600",
    fontSize: 14,
  },
  viewLineupsButton: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  viewLineupsButtonText: {
    color: theme.colors.textPrimary,
    fontWeight: "600",
    fontSize: 14,
  },

  // Save Lineup Modal Styles
  saveLineupModal: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.lg,
    borderTopRightRadius: theme.borderRadius.lg,
    maxHeight: "60%",
    paddingBottom: 20,
  },
  saveLineupContent: {
    padding: theme.spacing.lg,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
  },
  lineupNameInput: {
    backgroundColor: theme.colors.primary,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    fontSize: 16,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.lg,
  },
  currentLineupPreview: {
    backgroundColor: theme.colors.primary,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    marginBottom: theme.spacing.lg,
  },
  previewLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
  },
  previewText: {
    fontSize: 14,
    color: theme.colors.textMuted,
    marginBottom: 2,
  },
  saveLineupActions: {
    flexDirection: "row",
    gap: theme.spacing.md,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  cancelButtonText: {
    color: theme.colors.textPrimary,
    fontWeight: "600",
    fontSize: 16,
  },
  confirmSaveButton: {
    flex: 1,
    backgroundColor: theme.colors.accent,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    alignItems: "center",
  },
  confirmSaveButtonText: {
    color: "#FFF",
    fontWeight: "600",
    fontSize: 16,
  },

  // Saved Lineups Modal Styles
  savedLineupsModal: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.lg,
    borderTopRightRadius: theme.borderRadius.lg,
    maxHeight: "85%",
    paddingBottom: 20,
  },
  savedLineupsContent: {
    padding: theme.spacing.md,
  },
  noLineupsContainer: {
    alignItems: "center",
    paddingVertical: theme.spacing.xl,
  },
  noLineupsText: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.textMuted,
    marginBottom: theme.spacing.sm,
  },
  noLineupsSubtext: {
    fontSize: 14,
    color: theme.colors.textMuted,
    textAlign: "center",
  },
  savedLineupCard: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.cardBorder,
  },
  savedLineupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: theme.spacing.md,
  },
  savedLineupName: {
    fontSize: 18,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
    flex: 1,
  },
  deleteLineupButton: {
    padding: theme.spacing.xs,
    borderRadius: theme.borderRadius.sm,
  },
  deleteLineupText: {
    fontSize: 20,
    color: "#FF4444",
    fontWeight: "bold",
  },
  savedLineupPreview: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: theme.spacing.md,
  },
  miniFieldContainer: {
    marginRight: theme.spacing.md,
  },
  savedMiniField: {
    width: 80,
    height: 60,
    backgroundColor: "#2E7D32",
    borderRadius: 4,
    position: "relative",
    borderWidth: 1,
    borderColor: "#FFFFFF",
  },
  savedMiniPlayerDot: {
    position: "absolute",
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "#FFF",
    transform: [{ translateX: -1.5 }, { translateY: -1.5 }],
  },
  savedLineupInfo: {
    flex: 1,
  },
  savedLineupTactic: {
    fontSize: 16,
    fontWeight: "bold",
    color: theme.colors.textPrimary,
    marginBottom: 4,
  },
  savedLineupDetails: {
    fontSize: 14,
    color: theme.colors.textMuted,
  },
  loadLineupButton: {
    backgroundColor: theme.colors.accent,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    alignItems: "center",
  },
  loadLineupButtonText: {
    color: "#FFF",
    fontWeight: "600",
    fontSize: 14,
  },
});

export default TacticsScreen;
