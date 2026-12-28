import { PixelRatio, Platform } from "react-native";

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
