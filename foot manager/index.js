/**
 * The app's entry. The saved dark / light mode is applied BEFORE App.js and
 * its screens load, so every StyleSheet is built in that mode, and
 * StyleSheet.create is set up first to remember where each colour came from
 * (styles/theme.js), so Settings can switch mode live.
 */
import React, { useEffect, useState } from "react";
import { registerRootComponent } from "expo";
import { Text, Animated, StyleSheet } from "react-native";
import { installStyleTracking } from "./src/styles/theme";
import { installLightModeText } from "./src/styles/lightText";
import { loadThemeMode } from "./src/utils/themeMode";

installStyleTracking();
// Light mode: coloured words and icons deep enough to read on white
installLightModeText({ Text, AnimatedText: Animated.Text, flatten: StyleSheet.flatten, React });

function Boot() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadThemeMode().finally(() => setReady(true));
  }, []);
  if (!ready) return null;
  const App = require("./App").default;
  return <App />;
}

registerRootComponent(Boot);
