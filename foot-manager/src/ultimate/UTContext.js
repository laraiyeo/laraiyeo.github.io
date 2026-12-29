import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getCardPool, getTeamBrandingRows } from "../utils/database";
import { indexPool, starterCards, todayKey, makeMarket, cardRating, marketRefreshInfo, mapUTCards, fictionalizeCard, realNameCard, careerPrizeAmount, divisionLabel, ordinal } from "./utCore";
import { reducer } from "./utReducer";
import { useGame } from "../context/GameContext";
import { gameActions } from "../utils/gameState";
import { formatMoney } from "../utils/clubSystems";
import { unpaidCoins, coinsToMoney, exchangeLeft } from "../utils/coinRewards";
import { onCoinPurchase } from "../services/purchases";
import { adoptUnlocks, setUnlockWallet } from "../utils/unlocks";
import { weeklyCredit } from "../utils/proCoins";
import { usePro } from "../utils/proStatus";
import { rememberLicence, useLicence } from "../utils/licenceDevice";
import { setCardLogos } from "./UTCard";

export { reducer };

const KEY = "fm_ultimate_team_v1";
const UTContext = createContext(null);

let poolCache = null;
// Real club crests (team_id → logo url) for licensed careers, loaded once
let logoCache = null;

export function UTProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, null);
  const [loaded, setLoaded] = useState(false);
  const [pool, setPool] = useState(poolCache);
  const saveTimer = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        // Older saves stored real names on cards: convert them to look-alikes
        if (raw) dispatch({ type: "LOAD", payload: mapUTCards(JSON.parse(raw), fictionalizeCard) });
      } catch (e) {
        console.warn("UT load failed", e);
      }
      setLoaded(true);
    })();
  }, []);

  // Persist: debounced (a burst of dispatches → one write), skipped when the
  // serialised state is unchanged, and flushed when the provider unmounts so
  // the last change before leaving is never dropped.
  const latest = useRef({ state, loaded });
  latest.current = { state, loaded };
  const lastSaved = useRef(undefined); // undefined: nothing written yet this session
  const persist = useCallback(() => {
    const { state: s, loaded: ready } = latest.current;
    if (!ready) return;
    const json = s ? JSON.stringify(s) : null;
    if (json === lastSaved.current) return;
    lastSaved.current = json;
    if (json) AsyncStorage.setItem(KEY, json).catch(() => {});
    else AsyncStorage.removeItem(KEY).catch(() => {});
  }, []);
  useEffect(() => {
    if (!loaded) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(persist, 500);
  }, [state, loaded, persist]);
  useEffect(
    () => () => {
      clearTimeout(saveTimer.current);
      persist();
    },
    [persist],
  );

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

  const refreshMarket = useCallback((opts) => {
    const first = opts?.first === true;
    if (!poolCache || !state) return false;
    if (!first && state.coins < marketRefreshInfo(state).cost) return false;
    const strength = Object.values(state.cards).map(cardRating).sort((a, b) => b - a).slice(0, 11);
    const around = Math.round(strength.reduce((a, b) => a + b, 0) / Math.max(1, strength.length)) || 72;
    const seed = (Date.now() & 0xffffffff) >>> 0;
    dispatch({ type: "MARKET_REFRESH", first, market: { seed, at: Date.now(), listings: makeMarket(poolCache, seed, around) } });
    return true;
  }, [state]);

  // Cards carry look-alike names beside the real ones. The real ones show once
  // the licence code has been accepted on this device, with any career open or
  // none, or while a career that uses them is.
  let game = null;
  try {
    game = useGame();
  } catch {
    game = null;
  }
  const licensed = useLicence(), careerReal = !!(game?.state?.initialized && game.state.realNames === true);
  const realNames = licensed || careerReal;
  // (a career licensed before devices kept the flag)
  useEffect(() => void (careerReal && rememberLicence()), [careerReal]);

  // UT top-3 / promotion finishes also pay the career club. Rewards wait in
  // UT state until a career is loaded, then go through the game's ledger.
  const pending = state?.pendingCareerRewards;
  const careerReady = !!(game?.state?.initialized && game.state.playerTeam && game.dispatch);
  useEffect(() => {
    if (!pending?.length || !careerReady) return;
    const gs = game.state;
    const club = gs.teams?.find((t) => t.id === gs.playerTeam);
    let paid = null;
    for (const r of pending) {
      const amount = careerPrizeAmount(r, gs);
      const div = divisionLabel(r.division);
      const place = ordinal(r.position);
      const feat = r.outcome === "promoted" ? `promotion out of ${div}` : r.outcome === "champion" ? `the ${div} title` : `a ${place}-place finish in ${div}`;
      game.dispatch({
        type: gameActions.UT_CAREER_REWARD,
        payload: {
          id: r.id,
          amount,
          description: `Ultimate Team bonus: ${place} in ${div}`,
          subject: `Ultimate Team bonus: ${formatMoney(amount)}`,
          body: `${r.clubName || "Your Ultimate Team"} finished ${place} in ${div}. The board has added ${formatMoney(amount)} to ${club?.name || "the club"}'s budget as a reward for ${feat}.`,
        },
      });
      paid = { amount, club: club?.name || "" };
    }
    dispatch({ type: "CAREER_REWARDS_PAID", ids: pending.map((r) => r.id), paid });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, careerReady]);
  // One balance for the whole app (coinRewards.js): what the career has earned
  // is paid in here, once per reward, then ticked off in the career's book
  const unpaid = careerReady ? unpaidCoins(game.state) : null;
  const unpaidKey = unpaid?.length ? unpaid.map((e) => e.id).join(",") : "";
  useEffect(() => {
    if (!loaded || !unpaidKey) return;
    dispatch({ type: "CREDIT", items: unpaid });
    game.dispatch({ type: gameActions.COINS_PAID, payload: { ids: unpaid.map((e) => e.id) } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, unpaidKey]);
  // Coins bought in the store: paid in once per transaction (services/purchases.js)
  useEffect(() => {
    if (!loaded) return undefined;
    return onCoinPurchase((items) => dispatch({ type: "CREDIT", items }));
  }, [loaded]);
  // Countries, nations and save slots opened with coins (utils/unlocks.js). The
  // reducer decides on the balance as it is now, so two quick taps can't both
  // be paid from the same coins
  useEffect(() => {
    if (!loaded) return undefined;
    setUnlockWallet({
      spend: (key, price) => {
        const action = { type: "UNLOCK", key, price, at: Date.now() };
        const before = latest.current.state, next = reducer(before, action);
        if (next === before) return false;
        latest.current = { ...latest.current, state: next };
        dispatch(action);
        return true;
      },
    });
    return () => setUnlockWallet(null);
  }, [loaded]);
  const unlocks = state?.wallet?.unlocks;
  useEffect(() => adoptUnlocks(unlocks), [unlocks]);
  // Pro's weekly coins (utils/proCoins.js): when the app opens and when it comes back to the front
  const { pro } = usePro();
  const [front, setFront] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener?.("change", (s) => s === "active" && setFront((n) => n + 1));
    return () => sub?.remove?.();
  }, []);
  const [weekly, setWeekly] = useState(0); // paid just now: the banner (components/AppServices.js)
  useEffect(() => {
    if (!loaded || !pro) return;
    const due = weeklyCredit(latest.current.state?.wallet);
    if (!due) return;
    const before = latest.current.state?.coins || 0, next = reducer(latest.current.state, due);
    latest.current = { ...latest.current, state: next };
    dispatch(due);
    if ((next?.coins || 0) > before) setWeekly(next.coins - before);
  }, [loaded, pro, front]);
  // Paid-in coins are written straight away, not with the next change
  const paidIn = (state?.wallet?.ids?.length || 0) + Object.keys(unlocks || {}).length;
  useEffect(() => {
    if (loaded && paidIn) persist();
  }, [loaded, paidIn, persist]);

  const weeklySeen = useCallback(() => setWeekly(0), []);
  const coins = state?.coins || 0;
  /** Coins → transfer budget of the career being played. @returns money, or 0 */
  const exchangeCoins = useCallback(
    (amount) => {
      const gs = game?.state;
      if (!gs?.playerTeam || !(amount > 0) || latest.current.state?.coins < amount || !latest.current.state || exchangeLeft(gs) < amount) return 0;
      const money = coinsToMoney(gs, amount);
      dispatch({ type: "SPEND", amount });
      game.dispatch({ type: gameActions.COIN_EXCHANGE, payload: { id: `x${Date.now()}`, coins: amount, money } });
      return money;
    },
    [game],
  );
  const shown = useMemo(() => (realNames && state ? mapUTCards(state, realNameCard) : state), [state, realNames]);

  // Licensed careers see the real club crests too (walkouts)
  const [logos, setLogos] = useState(logoCache);
  useEffect(() => {
    if (!realNames || logoCache) return;
    let live = true;
    (async () => {
      try {
        const rows = (await getTeamBrandingRows()) || [];
        logoCache = Object.fromEntries(rows.filter((r) => r?.team_logo_url).map((r) => [String(r.team_id), r.team_logo_url]));
        if (live) setLogos(logoCache);
      } catch (e) {
        console.warn("UT logos failed", e);
      }
    })();
    return () => {
      live = false;
    };
  }, [realNames]);
  // (the little crest on the cards themselves)
  useEffect(() => setCardLogos(realNames ? logos : null), [realNames, logos]);
  const clubLogo = useCallback((clubId) => (realNames && logos && clubId != null ? logos[String(clubId)] || null : null), [realNames, logos]);
  // Fresh cards (pack openings) in the names the manager sees everywhere else
  const showCard = useCallback((c) => (realNames ? realNameCard(c) : c), [realNames]);

  const value = useMemo(
    () => ({ ut: shown?.created ? shown : null, coins, wallet: state?.wallet || null, weekly, weeklySeen, exchangeCoins, dispatch, loaded, pool, loadPool, createClub, refreshMarket, realNames, clubLogo, showCard }),
    [shown, coins, state?.wallet, weekly, weeklySeen, exchangeCoins, loaded, pool, loadPool, createClub, refreshMarket, realNames, clubLogo, showCard],
  );
  return <UTContext.Provider value={value}>{children}</UTContext.Provider>;
}

export const useUT = () => {
  const ctx = useContext(UTContext);
  if (!ctx) throw new Error("useUT must be used inside UTProvider");
  return ctx;
};
