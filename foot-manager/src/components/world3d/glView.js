import { AppState, PixelRatio, Platform } from "react-native";

/**
 * The GL canvas the 3D views draw on: expo-gl's GLView, or null when this
 * device or this build of the app can't do WebGL 2 (the 2D views are used).
 */
let GLView; // undefined = not looked for yet
export function glView() {
  if (GLView !== undefined) return GLView;
  GLView = null;
  try {
    if (Platform.OS === "web") {
      if (!document.createElement("canvas").getContext("webgl2")) return null;
    } else {
      const { requireOptionalNativeModule } = require("expo-modules-core");
      if (!requireOptionalNativeModule("ExpoGL")) return null;
    }
    GLView = require("expo-gl").GLView || null;
  } catch (e) {
    GLView = null;
  }
  return GLView;
}
export const world3DReady = () => !!glView();

/** Phones: lighter shadows and crowd, and never more than two pixels a point. */
export const LOW = Platform.OS !== "web";
/** expo-gl only smooths edges on iPhones, so elsewhere the engine does it. */
export const SOFTEN = Platform.OS === "android";
export const SHARPNESS = Platform.OS === "web" ? 1 : Math.min(1, 2 / Math.max(1, PixelRatio.get()));

/**
 * On a phone every GL call only joins a queue that another thread works off,
 * and nothing in expo-gl holds the app back when that thread can't keep up:
 * the queue just grows, seconds of frames at a time, until the memory is gone
 * and the app with it. So whoever draws frame after frame asks this one:
 *
 *   ok(now)     → draw this frame? (not while the app is in the background)
 *   drawn(gl)   → waits for the queue every other frame, every frame once it's slow
 *   finer       → the share of the full size a slow chip should draw at (engine.js finer)
 */
export function createPacer({ native = Platform.OS !== "web", clock = Date.now, state = () => AppState.currentState } = {}) {
  const P = { since: 0, wait: 0, finer: 1, gap: 0, last: 0, slowFor: 0 };
  P.ok = (now = clock()) => {
    if (!native) return true;
    if (state() === "background") return false;
    if (P.gap && now - P.last < P.gap) return false;
    P.last = now;
    return true;
  };
  P.drawn = (gl) => {
    if (!native || !gl?.getError) return;
    P.since++;
    if (P.since < (P.wait > 14 ? 1 : 2)) return;
    const t = clock();
    gl.getError(); // (the one cheap question that has to wait for its answer)
    const each = (clock() - t) / P.since;
    P.wait += (each - P.wait) * 0.12;
    P.since = 0;
    // Far behind: fewer pixels, and in the end fewer frames, rather than less and less memory
    P.slowFor = P.wait > 26 ? P.slowFor + 1 : Math.max(0, P.slowFor - 2);
    if (P.slowFor > 45 && P.finer > 0.62) {
      P.finer = Math.round((P.finer - 0.18) * 100) / 100;
      P.slowFor = 0;
    }
    P.gap = P.wait > 60 ? Math.min(120, P.wait * 1.1) : 0;
  };
  return P;
}
