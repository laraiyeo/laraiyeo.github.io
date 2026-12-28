/**
 * AppServices.js — what runs beside the game, inside the navigation container:
 *  • the store and the ads are set up once the app has settled;
 *  • a new version is looked for at the start and when the app comes back to
 *    the front; when one has been downloaded the manager is asked whether to
 *    restart now. Never during a match (saves are held then), and the career
 *    is saved first. "Later": it is used the next time the app starts.
 */
import { useEffect, useRef } from "react";
import { Alert, AppState } from "react-native";
import { useGame } from "../context/GameContext";
import { savesHeld } from "../utils/saveSystem";
import { initPurchases } from "../services/purchases";
import { initAds } from "../services/ads";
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

export default function AppServices() {
  const { flushSave } = useGame();
  const last = useRef(0);
  const asked = useRef(false);
  const flush = useRef(flushSave);
  flush.current = flushSave;

  useEffect(() => {
    // (after the first screens: none of this may slow the start down)
    const t = setTimeout(async () => {
      await initPurchases().catch(() => {}); // first: it knows whether ads were removed
      initAds();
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

  return null;
}
