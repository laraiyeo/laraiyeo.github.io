// Live-match viewing preferences (device-wide, not part of a career save):
// the highlight mode, Full or Key (engine/choreographer.js HIGHLIGHT_MODES).
// Values stored by older builds ("extended" / "ext", the old third level)
// read back as Full.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalizeHighlightMode, DEFAULT_HIGHLIGHT_MODE } from "../engine/choreographer";

export const HIGHLIGHT_MODE_KEY = "fm.match.highlightMode";

// Remembered for the session so the next match opens in the same mode at once
let cached = null;

export function cachedHighlightMode() {
  return cached || DEFAULT_HIGHLIGHT_MODE;
}

export async function loadHighlightMode(storage = AsyncStorage) {
  try {
    const raw = await storage.getItem(HIGHLIGHT_MODE_KEY);
    const mode = normalizeHighlightMode(raw);
    cached = mode;
    // Rewrite an old / unknown value so it is migrated once
    if (raw != null && raw !== mode) await storage.setItem(HIGHLIGHT_MODE_KEY, mode);
    return mode;
  } catch (e) {
    return cachedHighlightMode();
  }
}

export async function saveHighlightMode(mode, storage = AsyncStorage) {
  const m = normalizeHighlightMode(mode);
  cached = m;
  try {
    await storage.setItem(HIGHLIGHT_MODE_KEY, m);
  } catch (e) {
    // not fatal: the choice still holds for this session
  }
  return m;
}
