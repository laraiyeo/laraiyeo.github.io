import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCardPool } from "../utils/database";
import { indexPool, starterCards, todayKey, makeMarket, cardRating, marketRefreshInfo } from "./utCore";
import { reducer } from "./utReducer";

export { reducer };

const KEY = "fm_ultimate_team_v1";
const UTContext = createContext(null);

let poolCache = null;

export function UTProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, null);
  const [loaded, setLoaded] = useState(false);
  const [pool, setPool] = useState(poolCache);
  const saveTimer = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) dispatch({ type: "LOAD", payload: JSON.parse(raw) });
      } catch (e) {
        console.warn("UT load failed", e);
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (state) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
      else AsyncStorage.removeItem(KEY).catch(() => {});
    }, 500);
  }, [state, loaded]);

  // New day → new daily objectives
  useEffect(() => {
    if (state?.created && state.daily?.date !== todayKey()) dispatch({ type: "ROLL_DAY", key: todayKey() });
  }, [state?.created, state?.daily?.date]);

  const loadPool = useCallback(async () => {
    if (poolCache) {
      setPool(poolCache);
      return poolCache;
    }
    const rows = await getCardPool(50);
    poolCache = indexPool(rows || []);
    setPool(poolCache);
    return poolCache;
  }, []);

  const createClub = useCallback(
    async (clubName) => {
      const p = poolCache || (await loadPool());
      dispatch({ type: "CREATE", starter: starterCards(p), clubName, seed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0 });
    },
    [loadPool],
  );

  const refreshMarket = useCallback(() => {
    if (!poolCache || !state) return false;
    if (state.coins < marketRefreshInfo(state).cost) return false;
    const strength = Object.values(state.cards).map(cardRating).sort((a, b) => b - a).slice(0, 11);
    const around = Math.round(strength.reduce((a, b) => a + b, 0) / Math.max(1, strength.length)) || 72;
    const seed = (Date.now() & 0xffffffff) >>> 0;
    dispatch({ type: "MARKET_REFRESH", market: { seed, at: Date.now(), listings: makeMarket(poolCache, seed, around) } });
    return true;
  }, [state]);

  const value = useMemo(() => ({ ut: state, dispatch, loaded, pool, loadPool, createClub, refreshMarket }), [state, loaded, pool, loadPool, createClub, refreshMarket]);
  return <UTContext.Provider value={value}>{children}</UTContext.Provider>;
}

export const useUT = () => {
  const ctx = useContext(UTContext);
  if (!ctx) throw new Error("useUT must be used inside UTProvider");
  return ctx;
};
