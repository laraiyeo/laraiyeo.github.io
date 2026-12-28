/**
 * UpdateService.js — over-the-air updates (expo-updates, EAS Update).
 *
 * Only a release build can update itself: in development, on the web and in
 * Expo Go every call answers "not available" and nothing else happens.
 */
import { Platform } from "react-native";

// (required when needed: part of the Expo runtime)
const constants = () => {
  try {
    return require("expo-constants").default || {};
  } catch (e) {
    return {};
  }
};

let updates; // undefined: not looked for yet
function updatesModule() {
  if (updates !== undefined) return updates;
  updates = null;
  if (__DEV__ || Platform.OS === "web" || constants().executionEnvironment === "storeClient") return updates;
  try {
    const m = require("expo-updates");
    updates = m?.isEnabled ? m : null;
  } catch (e) {
    updates = null; // a build from before the module was added
  }
  return updates;
}

export const updatesSupported = () => !!updatesModule();

/** "1.0.0", and the update it runs when that isn't the one it was installed with. */
export function versionText() {
  const v = constants().expoConfig?.version || "1.0.0";
  const u = updatesModule();
  if (!u?.updateId || u.isEmbeddedLaunch) return v;
  const d = u.createdAt ? new Date(u.createdAt) : null;
  return d ? `${v} · update of ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}` : v;
}

let fetching = null;
/**
 * Look for an update and download it.
 * @returns { state: "ready" | "none" | "unsupported" | "error", message? }
 */
export function fetchUpdate() {
  const u = updatesModule();
  if (!u) return Promise.resolve({ state: "unsupported" });
  if (!fetching) {
    fetching = (async () => {
      try {
        const found = await u.checkForUpdateAsync();
        // (isRollBackToEmbedded: an update was withdrawn; fetching it goes back)
        if (!found.isAvailable && !found.isRollBackToEmbedded) return { state: "none" };
        const got = await u.fetchUpdateAsync();
        return { state: got.isNew || got.isRollBackToEmbedded ? "ready" : "none" };
      } catch (e) {
        return { state: "error", message: e?.message || String(e) };
      } finally {
        fetching = null;
      }
    })();
  }
  return fetching;
}

/** Start again on the downloaded update. */
export async function restartToUpdate() {
  const u = updatesModule();
  if (!u) return false;
  await u.reloadAsync();
  return true;
}
