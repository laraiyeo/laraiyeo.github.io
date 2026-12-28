// The camera for the chances you play (device-wide, not part of a save):
// "play" from the side or "behind" the player; null = not chosen yet, then a
// phone on its side gets the side view and an upright one the view from behind.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "fm.play.view";
let cached = null;
export const playView = (landscape) => cached || (landscape ? "play" : "behind");
export async function loadPlayView(storage = AsyncStorage) {
  try {
    const v = await storage.getItem(KEY);
    if (v === "play" || v === "behind") cached = v;
  } catch (e) {
    // the usual one then
  }
  return cached;
}
export function savePlayView(v, storage = AsyncStorage) {
  cached = v;
  storage.setItem(KEY, v).catch(() => {});
}
