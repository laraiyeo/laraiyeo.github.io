/**
 * ThemeContext — dark / light mode as React state, like SportsHeart's
 * (SportsTrackerExpo/src/context/ThemeContext.js), red palette only.
 *
 *   const { isDarkMode, theme, colors, toggleTheme, setMode } = useTheme();
 *
 * `theme` holds the mode's surfaces and text (theme.colors: background
 * aliases included), `colors` the SportsHeart red palette. Switching saves
 * the choice and changes the app icon (utils/themeMode.js). Every screen is
 * re-mounted in the new colours by App.js; styles built with StyleSheet.create
 * follow the mode too (babel/themedStyleSheets.js → styles/theme.js).
 */
import React, { createContext, useContext, useMemo } from "react";
import { theme as appTheme, SPORTSHEART_RED } from "../styles/theme";
import { setThemeMode, toggleThemeMode, useThemeMode } from "../utils/themeMode";

const palette = {
  primary: SPORTSHEART_RED.primary,
  primaryDark: SPORTSHEART_RED.primaryDark,
  secondary: SPORTSHEART_RED.secondary,
  accent: SPORTSHEART_RED.accent,
  light: SPORTSHEART_RED.light,
  name: "Championship Red",
};

const valueFor = (mode) => {
  const c = appTheme.colors;
  return {
    mode,
    isDarkMode: mode !== "light",
    // SportsHeart's names, mapped onto the app's tokens
    theme: {
      ...c,
      background: c.primary,
      surface: c.surface,
      surfaceSecondary: c.surfaceSecondary,
      text: c.textPrimary,
      textSecondary: c.textSecondary,
      textTertiary: c.textTertiary,
      border: c.border,
      borderSecondary: c.borderStrong,
    },
    colors: palette,
    currentColorPalette: "red",
    toggleTheme: toggleThemeMode,
    setMode: setThemeMode,
  };
};

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const mode = useThemeMode();
  const value = useMemo(() => valueFor(mode), [mode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The current mode and its colours (re-renders on a switch). */
export function useTheme() {
  const ctx = useContext(ThemeContext);
  const mode = useThemeMode();
  return ctx || valueFor(mode);
}

export default ThemeContext;
