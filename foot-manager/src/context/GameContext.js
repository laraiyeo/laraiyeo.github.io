import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useCallback,
  useState,
  useMemo,
  useRef,
  use,
} from "react";
import { View, Text, ActivityIndicator, StyleSheet, InteractionManager, AppState } from "react-native";
// Follows dark / light mode (Settings → Appearance)
import { trackStyles } from "../styles/theme";
import { initialGameState, gameReducer, gameActions } from "../utils/gameState";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { saveGame, loadGame, autoSave, deleteSave, setSavesUrgent, listSaves, setActiveSlot, getActiveSlot, rememberSlot, rememberedSlot } from "../utils/saveSystem";
import { careerSwitched } from "../utils/careerSwitch";
import { safeReducer } from "../utils/errorLog";
import { SIM_EARLY_KICKOFFS, SIM_REST_OF_WEEK, simEarlyKickoffs } from "../engine/earlyKickoffs";
import { simulateRestOfWeek } from "../engine/matchdayFinalizer";
import { initDatabase, getWorldPoolRows, getPlayersByIds } from "../utils/database";
import { ensureWorldPool, onWorldPool, worldPoolReady } from "../utils/worldSim";
import { activeEdition, editionOf } from "../utils/edition";
import { leagueWorldBids } from "../utils/worldMarket";
import { ensureWorld, ensureEuroSquads, worldIncomplete } from "../utils/worldFlow";
import { euroSquadsNeeded } from "../utils/europeFlow";
import { syncCrestRegistry, notifyCrestRegistry } from "../utils/crest";
import { setWorldContext } from "../utils/worldPlayers";
import { computeSeasonAwards } from "../utils/awards";
import { whenIdle } from "../utils/idle";

// What screens read: each screen's own copy (held while it isn't focused,
// see HoldGameWhenBlurred). Components outside any screen read the live one.
const GameContext = createContext();
// The store's latest value. Only the per-screen holds and the UI outside the
// screens (tab-independent modals, toasts, Ultimate Team) subscribe to it, so a
// dispatch doesn't reach the consumers inside screens that are held.
const LiveGameContext = createContext();

// "Delete All Data": the whole career goes and the store is back to a fresh,
// uninitialised state (a new object, so the provider always re-renders).
export const RESET_ALL_DATA = "RESET_ALL_DATA";
// An action that throws is logged and leaves the state as it was (errorLog.js)
// instead of crashing the app.
const rootReducer = safeReducer((state, action) => {
  if (action?.type === RESET_ALL_DATA) return { ...initialGameState };
  // Fixtures kicking off before the manager's (engine/earlyKickoffs.js)
  if (action?.type === SIM_EARLY_KICKOFFS) return simEarlyKickoffs(state, { gameReducer, gameActions });
  // The rest of the week's fixtures (Fixtures screen), the manager's own left to play
  if (action?.type === SIM_REST_OF_WEEK) return state?.playerTeam ? simulateRestOfWeek(state, { gameReducer, gameActions }, { skipTeam: state.playerTeam }) : state;
  return gameReducer(state, action);
});

export const useGame = () => {
  // Inside a screen: its (possibly held) copy. Elsewhere: the live value.
  // (`use` may be called conditionally; the branch never changes for a component.)
  const context = useContext(GameContext) || use(LiveGameContext);
  if (!context) {
    throw new Error("useGame must be used within a GameProvider");
  }
  return context;
};

export const GameProvider = ({ children }) => {
  const [state, dispatch] = useReducer(rootReducer, initialGameState);
  const [booting, setBooting] = useState(true);
  // Designed club badges: GeneratedCrest finds them by club name (utils/crest.js).
  // Subscribers are told only when a crest actually changed, not on every
  // dispatch that touches a squad.
  const crestsChanged = useMemo(() => syncCrestRegistry(state.teams), [state.teams]);
  // The database's players age with this career (utils/worldPlayers.js): set
  // during render so any read a screen starts sees the right year
  // (and finds the world's transferred players at their new clubs: worldMarket.js)
  useMemo(() => setWorldContext(state), [state.playerTeam, state.edition, state.lastAgedYear, state.currentSeason, state.currentWeek, state.world?.moves, state.world?.homes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (crestsChanged) notifyCrestRegistry();
  }, [crestsChanged, state.teams]);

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

      // Open the save the manager was in (none: he left to the home menu)
      try {
        const slot = await rememberedSlot();
        const saved = slot == null ? null : await loadGame(slot);
        if (saved && saved.version) {
          dispatch({ type: gameActions.LOAD_GAME, payload: saved });
        }
      } finally {
        setBooting(false);
      }
    };
    initialize();
  }, []);

  // Work that reads the database for one career must not land in another one
  // the manager opened meanwhile (closeCareer / openCareer count this up)
  const epoch = useRef(0);
  const careerDispatch = () => {
    const mine = epoch.current;
    return (action) => {
      if (mine === epoch.current) dispatch(action);
    };
  };

  // Saves from before the multi-league world get one built on load, and the ones
  // from before the rest of FC 27's leagues get those
  const lacksWorld = !booting && worldIncomplete(state);
  useEffect(() => {
    if (lacksWorld) ensureWorld(state, careerDispatch());
  }, [lacksWorld, state.playerTeam]);

  // The other leagues' players (light, once a session): their simulated
  // stats and transfers (utils/worldSim.js). Loaded after the screen settles.
  // (dropped and read again when the new-career screen has been in another edition's database)
  const [poolTick, setPoolTick] = useState(0);
  useEffect(() => onWorldPool(() => setPoolTick((n) => n + 1)), []);
  useEffect(() => {
    if (booting || !state.world || worldPoolReady() || activeEdition() !== editionOf(state)) return undefined;
    const task = InteractionManager.runAfterInteractions(() => {
      ensureWorldPool(getWorldPoolRows);
    });
    return () => task?.cancel?.();
  }, [booting, !!state.world, state.edition, poolTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // In the windows the league's AI clubs shop abroad too (worldMarket.leagueWorldBids):
  // their targets' full records come from the database, then the reducer signs them
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (booting || !state.world || !worldPoolReady()) return undefined;
    let cancelled = false;
    const send = careerDispatch();
    const task = InteractionManager.runAfterInteractions(async () => {
      try {
        const s = stateRef.current;
        const bids = leagueWorldBids(s);
        if (!bids.length) return;
        setWorldContext(s);
        const rows = await getPlayersByIds(bids.map((b) => b.pid));
        if (cancelled) return;
        const byId = new Map((rows || []).map((r) => [String(r.player_id), r]));
        const signings = bids.map((b) => ({ ...b, row: byId.get(String(b.pid)) })).filter((b) => b.row);
        send({ type: gameActions.AI_WORLD_SIGNINGS, payload: { season: s.currentSeason, week: s.currentWeek, signings } });
      } catch (e) {
        console.warn("League world signings:", e);
      }
    });
    return () => {
      cancelled = true;
      task?.cancel?.();
    };
  }, [booting, state.currentSeason, state.currentWeek, poolTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // The awards race (the other leagues and every cup played out: a few hundred
  // ms on a phone) is worked out once the week has settled, so the Awards
  // screen opens on it straight away (awards.js keeps the last result)
  const playedCount = useMemo(() => (state.matches || []).reduce((n, m) => n + (m.played ? 1 : 0), 0), [state.matches]);
  // (only once the manager has stopped tapping for a few seconds: a warm-up
  // starting just before a tap held that button up — idle.js)
  useEffect(() => {
    if (booting || !state.playerTeam || !state.world || !worldPoolReady()) return undefined;
    let cancelIdle = null;
    const task = InteractionManager.runAfterInteractions(() => {
      cancelIdle = whenIdle(
        () => {
          try {
            computeSeasonAwards(stateRef.current);
          } catch (e) {
            console.warn("Awards warm-up:", e);
          }
        },
        { quiet: 4000 },
      );
    });
    return () => {
      task?.cancel?.();
      cancelIdle?.();
    };
  }, [booting, state.currentSeason, state.currentWeek, playedCount, poolTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real squads for the manager's European opponents (generated ones until then)
  // (also domestic cup opponents from other divisions of the country)
  // (scans every fixture: recomputed only when its inputs change, not per dispatch)
  const euroNeed = useMemo(
    () => (state.world ? euroSquadsNeeded(state).join(",") : ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.world, state.matches, state.teams, state.euroTeams, state.euro, state.guestSquadsTried, state.playerTeam, state.currentSeason],
  );
  useEffect(() => {
    if (!booting && euroNeed) ensureEuroSquads(state, careerDispatch());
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
  /** Leave the running career where it is: saved, and the store empty again. */
  const closeCareer = useCallback(async () => {
    resetting.current = true; // (no autosave may start from here on)
    setSavesUrgent(true);
    try {
      try {
        await savePromise.current;
      } catch (e) {
        // (reported by saveSystem; the save below is the one that counts)
      }
      if (latest.current.playerTeam && !(await autoSave(latest.current))) throw new Error("Could not save the career");
    } catch (e) {
      resetting.current = false;
      throw e;
    } finally {
      setSavesUrgent(false);
    }
    epoch.current++;
    careerSwitched();
    dispatch({ type: RESET_ALL_DATA });
  }, []);

  /** Settings → Home menu: save, close the career and show the title screen. */
  const exitToMenu = useCallback(async () => {
    await closeCareer();
    await rememberSlot(null);
  }, [closeCareer]);

  /** Open the career in a slot (home menu). False: it couldn't be read. */
  const openCareer = useCallback(
    async (slot) => {
      if (latest.current.playerTeam) {
        if (getActiveSlot() === slot) return true;
        await closeCareer();
      }
      const saved = await loadGame(slot);
      if (!saved?.version) return false;
      resetting.current = false;
      epoch.current++;
      careerSwitched();
      dispatch({ type: gameActions.LOAD_GAME, payload: saved });
      await rememberSlot(slot);
      return true;
    },
    [closeCareer],
  );

  /** The next new career is saved in this slot (an empty one). */
  const pickNewCareerSlot = useCallback((slot) => {
    careerSwitched();
    setActiveSlot(slot);
  }, []);

  /** Delete the save in a slot from the home menu (never the career being played). */
  const deleteCareer = useCallback(async (slot) => {
    if (latest.current.playerTeam && getActiveSlot() === slot) return false;
    return deleteSave(slot);
  }, []);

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
      epoch.current++;
      careerSwitched();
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
      // Once the screen has been left alone for 2.5 s (at most 15 s on), so
      // the save's serialising doesn't hold up the next tap (idle.js)
      let task = null;
      const cancelIdle = whenIdle(() => {
        task = InteractionManager.runAfterInteractions(() => runSave());
      }, { quiet: 2500, maxWait: 15000 });
      return () => {
        cancelIdle();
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
    state.tournament, // summer tournament progress (tournaments.js)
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
    () => ({ state, dispatch: enhancedDispatch, saveGame: saveGameManually, flushSave: runSave, resetGame, exitToMenu, openCareer, deleteCareer, pickNewCareerSlot, listSaves }),
    [state, enhancedDispatch, saveGameManually, runSave, resetGame, exitToMenu, openCareer, deleteCareer, pickNewCareerSlot],
  );

  if (booting) {
    return (
      <View style={splash.wrap}>
        <Text style={splash.kicker}>YOUR CLUB, YOUR CAREER</Text>
        <Text style={splash.title}>SportsHeart</Text>
        <Text style={splash.subtitle}>Football Manager</Text>
        <ActivityIndicator color="#DC2626" style={{ marginTop: 24 }} />
        <Text style={splash.sub}>Loading career…</Text>
      </View>
    );
  }

  return (
    <LiveGameContext.Provider value={value}>
      {children}
    </LiveGameContext.Provider>
  );
};

/**
 * A screen that isn't focused (a tab under a pushed card, a card under
 * another card) keeps the game state it last rendered with: a dispatch from
 * the screen on top no longer re-renders every screen underneath it. This is
 * what freezeOnBlur would do, but the JS stack never freezes the screens under
 * a card (their activity is an animated value). The held screen catches up in
 * one render as soon as it is focused again. Wrapped in App.js (guard()).
 * dispatch is the same function either way.
 *
 * The hold reads the live context and provides the screen's GameContext; the
 * root provides only the live one. (A changing GameContext above the screens
 * would still schedule every consumer inside them: React's context
 * propagation doesn't stop at a nested provider of the same context.)
 */
/**
 * A different game value for the screens inside (the tournament side's view
 * of the career: components/tournament/TournamentScope.js).
 */
export function GameScope({ value, children }) {
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function HoldGameWhenBlurred({ active, children }) {
  const game = useContext(LiveGameContext);
  const held = useRef(game);
  if (active || !held.current) held.current = game;
  return <GameContext.Provider value={held.current}>{children}</GameContext.Provider>;
}

const splash = trackStyles({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#121212" },
  kicker: { fontSize: 13, fontWeight: "800", letterSpacing: 3, color: "#999999" },
  title: { fontSize: 44, fontWeight: "900", color: "#DC2626", letterSpacing: -1 },
  subtitle: { fontSize: 25, fontWeight: "700", color: "#e14747" },
  sub: { marginTop: 10, fontSize: 12, color: "#999999" },
});
