/**
 * licenceDevice.js
 *
 * Remembers on this device that the licence code (real names & logos) was
 * accepted once, so new careers start licensed and Settings can convert a
 * save without the code being typed again. Only a flag is stored, never the
 * code itself.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "fm_licence_accepted";

export async function isLicenceRemembered() {
  try {
    return (await AsyncStorage.getItem(KEY)) === "1";
  } catch (e) {
    return false;
  }
}

export async function rememberLicence() {
  try {
    await AsyncStorage.setItem(KEY, "1");
  } catch (e) {
    // not critical: the code can be typed again
  }
}
