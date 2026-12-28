/**
 * themeMode.js — dark / light mode (Settings → Appearance), kept on the device.
 *
 * The mode is read before the app's screens load (index.js: loadThemeMode,
 * so every StyleSheet is built in it), and switched live from Settings
 * (setThemeMode): the theme retints in place (styles/theme.js applyThemeMode),
 * App.js re-mounts its screens, and the home-screen icon follows
 * (services/AppIconService: icon_dark / icon_light), as in SportsHeart.
 */
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { applyThemeMode, getThemeMode, onThemeChange } from "../styles/theme";
import AppIconService from "../services/AppIconService";

export const THEME_MODE_KEY = "fm.themeMode";
export const THEME_MODES = [
  { key: "dark", label: "Dark", icon: "moon" },
  { key: "light", label: "Light", icon: "sunny" },
];

/** The saved mode (dark unless the manager chose light), applied. */
export async function loadThemeMode() {
  let saved = null;
  try {
    saved = await AsyncStorage.getItem(THEME_MODE_KEY);
  } catch (e) {
    // (no storage: dark)
  }
  applyThemeMode(saved === "light" ? "light" : "dark");
  // The icon matches the mode the app opens in (nothing chosen yet: it is the
  // app's own icon, the dark one)
  if (saved) {
    AppIconService.changeAppIcon(getThemeMode() === "dark", "red").catch(
      () => {},
    );
  }
  return getThemeMode();
}

/** Switch mode now: theme, saved choice and app icon. */
export async function setThemeMode(mode) {
  const next = mode === "light" ? "light" : "dark";
  applyThemeMode(next);
  try {
    await AsyncStorage.setItem(THEME_MODE_KEY, next);
  } catch (e) {
    console.warn("Saving the theme failed:", e);
  }
  await AppIconService.changeAppIcon(next === "dark", "red");
  return next;
}

export const toggleThemeMode = () =>
  setThemeMode(getThemeMode() === "dark" ? "light" : "dark");

/** The current mode; re-renders on a switch. */
export function useThemeMode() {
  const [mode, setMode] = useState(getThemeMode());
  useEffect(() => {
    setMode(getThemeMode());
    return onThemeChange(setMode);
  }, []);
  return mode;
}
