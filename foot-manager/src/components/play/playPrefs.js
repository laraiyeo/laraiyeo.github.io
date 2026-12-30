// The camera for the chances you play (device-wide, not part of a save):
// "play" from the side or "behind" the player; null = not chosen yet, then a
// phone on its side gets the side view and an upright one the view from behind.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "fm.play.view";
const ZOOM = "fm.play.zoom"; // how near that camera is, by pinching: 1 = as it comes
export const ZOOMS = [0.55, 1.8];
let cached = null, near = 1;
const fits = (z) => Math.max(ZOOMS[0], Math.min(ZOOMS[1], z));
export const playZoom = () => near;
export async function loadPlayZoom(storage = AsyncStorage) {
  try {
    const z = Number(await storage.getItem(ZOOM));
    if (z > 0) near = fits(z);
  } catch (e) {
    // as it comes then
  }
  return near;
}
/** Nearer or further by this much. (Close to the usual distance is the usual distance.) */
export function zoomPlay(k) {
  near = fits(near * k);
  return near;
}
export function savePlayZoom(storage = AsyncStorage) {
  if (Math.abs(near - 1) < 0.05) near = 1;
  storage.setItem(ZOOM, near.toFixed(3)).catch(() => {});
  return near;
}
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
