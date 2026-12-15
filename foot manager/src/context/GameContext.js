import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useCallback,
  useState,
  useMemo,
  useRef,
} from "react";
import { View, Text, ActivityIndicator, StyleSheet, InteractionManager, AppState } from "react-native";
import { initialGameState, gameReducer, gameActions } from "../utils/gameState";
import { saveGame, loadGame, autoSave } from "../utils/saveSystem";
import { initDatabase } from "../utils/database";
import { ensureWorld, ensureEuroSquads } from "../utils/worldFlow";
import { euroSquadsNeeded } from "../utils/europeFlow";

const GameContext = createContext();

export const useGame = () => {
  const context = useContext(GameContext);
  if (!context) {
    throw new Error("useGame must be used within a GameProvider");
  }
  return context;
};

export const GameProvider = ({ children }) => {
  const [state, dispatch] = useReducer(gameReducer, initialGameState);
  const [booting, setBooting] = useState(true);

  // Initialize database and try to load saved game on mount
  useEffect(() => {
    const initialize = async () => {
      try {
        // Initialize the SQLite database (copies bundled DB on first launch)
        await initDatabase();
        console.log("✅ Database ready");
      } catch (err) {
        console.warn("⚠️ Database init failed:", err.message);
        // App can still work with random data as fallback
      }

      // Try to load saved game
      try {
        const saved = await loadGame();
        if (saved && saved.version) {
          dispatch({ type: gameActions.LOAD_GAME, payload: saved });
        }
      } finally {
        setBooting(false);
      }
    };
    initialize();
  }, []);

  // Saves from before the multi-league world get one built on load
  useEffect(() => {
    if (!booting && state.playerTeam && !state.world) ensureWorld(state, dispatch);
  }, [booting, state.playerTeam, !!state.world]);

  // Real squads for the manager's European opponents (generated ones until then)
  const euroNeed = state.euro ? euroSquadsNeeded(state).join(",") : "";
  useEffect(() => {
    if (!booting && euroNeed) ensureEuroSquads(state, dispatch);
  }, [booting, euroNeed]);

  // Auto-save after state changes. Debounced, run only once animations and
  // touches have settled, never two at once (a request made mid-save is folded
  // into one more save of the newest state), and flushed when the app is sent
  // to the background. Compression yields between segments (saveSystem).
  const latest = useRef(state);
  latest.current = state;
  const saving = useRef(false);
  const again = useRef(false);
  const runSave = useCallback(async () => {
    if (saving.current) {
      again.current = true;
      return;
    }
    saving.current = true;
    try {
      do {
        again.current = false;
        const st = latest.current;
        if (st.initialized && st.playerTeam) await autoSave(st);
      } while (again.current);
    } finally {
      saving.current = false;
    }
  }, []);

  useEffect(() => {
    if (state.initialized && state.playerTeam) {
      let task = null;
      const timer = setTimeout(() => {
        task = InteractionManager.runAfterInteractions(() => runSave());
      }, 3000);
      return () => {
        clearTimeout(timer);
        task?.cancel?.();
      };
    }
    return undefined;
  }, [
    state.currentWeek,
    state.currentSeason,
    state.league,
    state.teams,
    state.training,
    state.stadium,
    state.facilities,
    state.staff,
    state.sponsors,
    state.mailbox,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener?.("change", (s) => {
      if (s === "background" || s === "inactive") runSave();
    });
    return () => sub?.remove?.();
  }, [runSave]);

  // Enhanced dispatch with save capability
  const enhancedDispatch = useCallback((action) => {
    dispatch(action);
  }, []);

  const saveGameManually = useCallback(
    async (slotName) => {
      return await saveGame(state, slotName);
    },
    [state],
  );

  const value = useMemo(() => ({ state, dispatch: enhancedDispatch, saveGame: saveGameManually }), [state, enhancedDispatch, saveGameManually]);

  if (booting) {
    return (
      <View style={splash.wrap}>
        <Text style={splash.kicker}>FOOTBALL MANAGER</Text>
        <Text style={splash.title}>27</Text>
        <ActivityIndicator color="#00E08A" style={{ marginTop: 24 }} />
        <Text style={splash.sub}>Loading career?</Text>
      </View>
    );
  }

  return (
    <GameContext.Provider
      value={value}
    >
      {children}
    </GameContext.Provider>
  );
};

const splash = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#060B14" },
  kicker: { fontSize: 13, fontWeight: "800", letterSpacing: 3, color: "#8A97AD" },
  title: { fontSize: 64, fontWeight: "900", color: "#00E08A", letterSpacing: -2 },
  sub: { marginTop: 10, fontSize: 12, color: "#8A97AD" },
});
