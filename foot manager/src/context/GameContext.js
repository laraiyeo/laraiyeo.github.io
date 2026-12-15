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
import AsyncStorage from "@react-native-async-storage/async-storage";
import { saveGame, loadGame, autoSave, deleteSave, setSavesUrgent } from "../utils/saveSystem";
import { safeReducer } from "../utils/errorLog";
import { SIM_EARLY_KICKOFFS, simEarlyKickoffs } from "../engine/earlyKickoffs";
import { initDatabase } from "../utils/database";
import { ensureWorld, ensureEuroSquads } from "../utils/worldFlow";
import { euroSquadsNeeded } from "../utils/europeFlow";

const GameContext = createContext();

// "Delete All Data": the whole career goes and the store is back to a fresh,
// uninitialised state (a new object, so the provider always re-renders).
export const RESET_ALL_DATA = "RESET_ALL_DATA";
// An action that throws is logged and leaves the state as it was (errorLog.js)
// instead of crashing the app.
const rootReducer = safeReducer((state, action) => {
  if (action?.type === RESET_ALL_DATA) return { ...initialGameState };
  // Fixtures kicking off before the manager's (engine/earlyKickoffs.js)
  if (action?.type === SIM_EARLY_KICKOFFS) return simEarlyKickoffs(state, { gameReducer, gameActions });
  return gameReducer(state, action);
});

export const useGame = () => {
  const context = useContext(GameContext);
  if (!context) {
    throw new Error("useGame must be used within a GameProvider");
  }
  return context;
};

export const GameProvider = ({ children }) => {
  const [state, dispatch] = useReducer(rootReducer, initialGameState);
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
  // (also domestic cup opponents from other divisions of the country)
  // (scans every fixture: recomputed only when its inputs change, not per dispatch)
  const euroNeed = useMemo(
    () => (state.world ? euroSquadsNeeded(state).join(",") : ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.world, state.matches, state.teams, state.euroTeams, state.euro, state.guestSquadsTried, state.playerTeam, state.currentSeason],
  );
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
  const savePromise = useRef(null);
  // While the data is being wiped no save may run (one finishing late would
  // write the old career back)
  const resetting = useRef(false);
  const runSave = useCallback(() => {
    if (resetting.current) return Promise.resolve();
    if (saving.current) {
      again.current = true;
      return savePromise.current || Promise.resolve();
    }
    saving.current = true;
    const p = (async () => {
      try {
        do {
          again.current = false;
          const st = latest.current;
          if (resetting.current) break;
          if (st.initialized && st.playerTeam) await autoSave(st);
        } while (again.current && !resetting.current);
      } finally {
        saving.current = false;
        savePromise.current = null;
      }
    })();
    savePromise.current = p;
    return p;
  }, []);

  /**
   * Wipe the career: wait for any save in flight, delete the save from storage
   * and put the store back to a fresh state. The caller then sends the manager
   * to the new-game flow.
   */
  const resetGame = useCallback(async () => {
    resetting.current = true;
    try {
      try {
        await savePromise.current;
      } catch (e) {
        // a failed save doesn't matter: it's being deleted
      }
      await AsyncStorage.removeItem("footballManagerSave").catch(() => {});
      const ok = await deleteSave();
      if (!ok) throw new Error("Could not delete the save");
      dispatch({ type: RESET_ALL_DATA });
    } catch (e) {
      resetting.current = false;
      throw e;
    }
  }, []);
  // The fresh state is in: saving can resume (it only saves a career anyway)
  useEffect(() => {
    if (resetting.current && !state.playerTeam) resetting.current = false;
  }, [state]);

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
    state.settings,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener?.("change", (s) => {
      // Held saves (live match) must still land before the OS may kill the app
      setSavesUrgent(s === "background" || s === "inactive");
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

  const value = useMemo(
    () => ({ state, dispatch: enhancedDispatch, saveGame: saveGameManually, resetGame }),
    [state, enhancedDispatch, saveGameManually, resetGame],
  );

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
