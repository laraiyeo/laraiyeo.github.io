/**
 * AppServices.js — what runs beside the game, inside the navigation container:
 *  • what this device remembers about Pro and unlocks is read at once, the
 *    store and the ads are set up once the app has settled;
 *  • Pro's weekly coins are announced, and usage figures noted (analytics.js);
 *  • achievements are worked out after something has happened, announced, and
 *    passed on to Game Center / Google Play Games (gameServices.js);
 *  • a new version is looked for at the start and when the app comes back to
 *    the front; when one has been downloaded the manager is asked whether to
 *    restart now. Never during a match (saves are held then), and the career
 *    is saved first. "Later": it is used the next time the app starts.
 */
import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { useGame } from "../context/GameContext";
import { getActiveSlot, listSaves, savesHeld } from "../utils/saveSystem";
import { initPurchases, loadSaved, refreshCustomer } from "../services/purchases";
import { initAds } from "../services/ads";
import { initAnalytics, track } from "../services/analytics";
import { noteFigures, onEarned } from "../services/achievementLog";
import { gameServices, initGameServices } from "../services/gameServices";
import { careerFigures, ultimateFigures } from "../utils/achievements";
import { adoptCareer, loadUnlocks } from "../utils/unlocks";
import { useUT } from "../ultimate/UTContext";
import ToastNotification from "./ToastNotification";
import { fetchUpdate, restartToUpdate, updatesSupported } from "../services/UpdateService";

const CHECK_EVERY_MS = 30 * 60 * 1000;

export async function askToRestart(flushSave) {
  return new Promise((resolve) => {
    Alert.alert("Update ready", "A new version of the game has been downloaded. Restart now to use it? Your career is saved first.", [
      { text: "Later", style: "cancel", onPress: () => resolve(false) },
      {
        text: "Restart",
        onPress: async () => {
          try {
            await flushSave();
            await restartToUpdate();
            resolve(true);
          } catch (e) {
            Alert.alert("Couldn't restart", "The update is used the next time you open the game.");
            resolve(false);
          }
        },
      },
    ]);
  });
}

/** Pro's weekly coins have just been paid: a banner, after the match when one is being played. */
function WeeklyCoins() {
  const { weekly, weeklySeen } = useUT();
  const [mail, setMail] = useState(null);
  useEffect(() => {
    if (!weekly) return undefined;
    let t = null;
    const show = () => {
      if (savesHeld()) return void (t = setTimeout(show, 15000));
      setMail({ id: "pro-week", type: "finance", subject: `${weekly.toLocaleString("en-US")} coins from Pro`, body: "This week's coins are in your balance. The next ones come in 7 days." });
      weeklySeen();
      return undefined;
    };
    t = setTimeout(show, 1500);
    return () => clearTimeout(t);
  }, [weekly, weeklySeen]);
  return <ToastNotification mail={mail} onDismiss={() => setMail(null)} />;
}

/** Achievements: worked out a moment after a match, a week or a pack, never during a match. */
function Achievements({ navigationRef }) {
  const { state } = useGame();
  const { ut } = useUT();
  const [queue, setQueue] = useState([]);
  const latest = useRef(null);
  latest.current = { state, ut };
  useEffect(() => {
    let t = null;
    const look = () => {
      if (savesHeld()) return void (t = setTimeout(look, 10000));
      const figures = { ...careerFigures(latest.current.state), ...ultimateFigures(latest.current.ut) };
      if (Object.keys(figures).length) noteFigures(figures);
      return undefined;
    };
    t = setTimeout(look, 1800);
    return () => clearTimeout(t);
  }, [state.playerTeam, state.currentSeason, state.currentWeek, state.careerResults, state.coinBook, state.tournamentHistory, state.pc, ut]);
  useEffect(
    () =>
      onEarned((list, past) => {
        list.forEach((a) => track("unlock_achievement", { achievement_id: a.id }));
        // (signed in, the service shows a banner of its own for each, except for a whole pile at once)
        if (gameServices().status === "in" && list.length <= 3) return;
        const one = list.length === 1 && !past ? list[0] : null;
        setQueue((q) => [...q, {
          id: `ach-${list[0].id}`,
          type: "award",
          subject: one ? `Achievement: ${one.name}` : `${list.length} achievement${list.length === 1 ? "" : "s"} earned${past ? " so far" : ""}`,
          body: one ? one.done : past ? "What you have already done counts too. Tap to see them all." : list.map((a) => a.name).join(", "),
        }]);
      }),
    [],
  );
  return (
    <ToastNotification
      mail={queue[0] || null}
      onDismiss={() => setQueue((q) => q.slice(1))}
      onPress={() => navigationRef?.isReady?.() && navigationRef.navigate("Achievements")}
    />
  );
}

export default function AppServices({ navigationRef }) {
  const { flushSave, state } = useGame();
  const last = useRef(0);
  const asked = useRef(false);
  const flush = useRef(flushSave);
  flush.current = flushSave;

  useEffect(() => {
    loadSaved();
    initAnalytics();
    const sub = AppState.addEventListener("change", (s) => s === "active" && refreshCustomer());
    return () => sub?.remove?.();
  }, []);
  // The countries of the saves that were there before countries were opened with coins
  const country = state.playerTeam ? state.leagueData?.country : null;
  useEffect(() => {
    loadUnlocks(listSaves).then(() => adoptCareer(getActiveSlot(), country));
  }, [country]);

  // Usage figures: a season over, a summer tournament begun (only what happens
  // in the career that was open a moment ago: loading a save is neither)
  const T = state.tournament, before = useRef({});
  const now = { career: state.playerTeam ? state.coinBook?.id : null, season: state.currentSeason, tournament: T?.phase === "play" ? T.key : null };
  useEffect(() => {
    const was = before.current;
    before.current = now;
    if (!now.career || was.career !== now.career) return;
    if (now.season > was.season) track("season_finished", { kind: state.pc ? "player" : "career", season: was.season });
    if (now.tournament && !was.tournament) track("tournament_started", { tournament: now.tournament });
  }, [now.career, now.season, now.tournament]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // (after the first screens: none of this may slow the start down)
    const t = setTimeout(async () => {
      // First: it knows whether ads were removed. (A store that doesn't answer can't hold the ads up)
      await Promise.race([initPurchases().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
      initAds();
      initGameServices();
    }, 4000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!updatesSupported()) return undefined;
    const look = async () => {
      if (asked.current || Date.now() - last.current < CHECK_EVERY_MS) return;
      last.current = Date.now();
      const r = await fetchUpdate();
      if (r.state !== "ready" || asked.current) return;
      const ask = () => {
        if (asked.current) return;
        if (savesHeld()) {
          setTimeout(ask, 20000); // a match is on
          return;
        }
        asked.current = true;
        askToRestart(() => flush.current());
      };
      ask();
    };
    const t = setTimeout(look, 6000);
    const sub = AppState.addEventListener("change", (s) => s === "active" && look());
    return () => {
      clearTimeout(t);
      sub?.remove?.();
    };
  }, []);

  return (
    <>
      <WeeklyCoins />
      <Achievements navigationRef={navigationRef} />
    </>
  );
}
