/**
 * Which side the notch / camera cut-out is on in landscape: "left", "right"
 * or null (portrait, or not known yet).
 *
 * iOS reports the same safe-area inset on both sides in landscape, so the
 * app would leave a ~50px strip on the side with nothing there. The device
 * orientation says where the top of the phone (the notch) is:
 * expo-screen-orientation's LANDSCAPE_LEFT is the interface turned with the
 * home end on the left, the notch on the right; LANDSCAPE_RIGHT the other
 * way round (the same on Android). orientation.sideInsets then pads only that
 * side. Android already reports the cut-out side alone (and a side navigation
 * bar where there is one), so its insets are used as they are.
 *
 * One listener for the whole app; components read it through useNotchSide().
 * Without the native module (web, node tests) it stays null: both sides padded.
 */
import { useEffect, useState } from "react";

let SO = null;
try {
  // eslint-disable-next-line global-require
  SO = require("expo-screen-orientation");
} catch (e) {
  SO = null;
}

const LANDSCAPE_LEFT = 3;
const LANDSCAPE_RIGHT = 4;

/** Expo's Orientation value → the side the notch is on. */
export const notchSideFor = (orientation) => (orientation === LANDSCAPE_LEFT ? "right" : orientation === LANDSCAPE_RIGHT ? "left" : null);

let current = null;
const subs = new Set();
let started = false;

function set(v) {
  if (v === current) return;
  current = v;
  subs.forEach((fn) => fn(v));
}

function start() {
  if (started) return;
  started = true;
  if (typeof window !== "undefined" && window.document) return; // a browser: a wide screen says nothing about a notch
  try {
    if (typeof SO?.getOrientationAsync === "function") SO.getOrientationAsync().then((o) => set(notchSideFor(o)), () => {});
    if (typeof SO?.addOrientationChangeListener === "function") SO.addOrientationChangeListener((e) => set(notchSideFor(e?.orientationInfo?.orientation)));
  } catch (e) {
    // no native module: both sides stay padded
  }
}

/** The notch side right now (no subscription). */
export const getNotchSide = () => current;

/** The notch side, updated as the device turns. */
export function useNotchSide() {
  const [side, setSide] = useState(current);
  useEffect(() => {
    start();
    subs.add(setSide);
    if (side !== current) setSide(current);
    return () => {
      subs.delete(setSide);
    };
  }, []);
  return side;
}

/** Tests: set the side by hand. */
export const _setNotchSideForTest = (v) => set(v);
