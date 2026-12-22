/**
 * AppIconService — the home-screen icon follows the theme, as in SportsHeart
 * (SportsTrackerExpo/src/services/AppIconService.js): "icon_dark" in dark
 * mode, "icon_light" in light mode (assets/appicons, nixa-expo-dynamic-app-icon
 * in app.json). The default icon (assets/icon.png) is the dark one.
 * Needs a development or store build: Expo Go and the web can't change it.
 */
import { Platform } from "react-native";

let setAppIcon = null;
let getAppIcon = null;
if (Platform.OS !== "web") {
  try {
    const dynamicAppIcon = require("nixa-expo-dynamic-app-icon");
    setAppIcon = dynamicAppIcon.setAppIcon;
    getAppIcon = dynamicAppIcon.getAppIcon;
  } catch (e) {
    // (no native module in this build)
  }
}

const isExpoGo = () => {
  try {
    return (
      require("expo-constants").default?.executionEnvironment === "storeClient"
    );
  } catch (e) {
    return false;
  }
};

// The names in app.json (nixa-expo-dynamic-app-icon): letters, digits and _
// only, as they become Android resource names (@mipmap/icon_dark)
export const iconNameFor = (isDarkMode) => (isDarkMode ? "icon_dark" : "icon_light");

/** The icon images, for previews (Settings → Appearance). */
export const ICON_PREVIEWS = {
  dark: require("../../assets/appicons/preview-dark.png"),
  light: require("../../assets/appicons/preview-light.png"),
};

const AppIconService = {
  available() {
    return Platform.OS !== "web" && !!setAppIcon && !isExpoGo();
  },

  /** Switch the icon to the mode's (no-op when it already is: iOS tells the user on every change). */
  async changeAppIcon(isDarkMode, palette = "red") {
    if (!this.available()) return false;
    const name = iconNameFor(isDarkMode, palette);
    try {
      const current = getAppIcon ? await getAppIcon() : null;
      // The default icon is the dark one
      if (
        current === name ||
        (isDarkMode && (current === "DEFAULT" || current == null))
      )
        return true;
      const result = await setAppIcon(name, "DEFAULT");
      return result !== false;
    } catch (e) {
      console.warn("Changing the app icon failed:", e);
      return false;
    }
  },

  async getCurrentIcon() {
    if (!this.available() || !getAppIcon) return null;
    try {
      const icon = await getAppIcon();
      return icon === "DEFAULT" ? null : icon;
    } catch (e) {
      return null;
    }
  },
};

export default AppIconService;
