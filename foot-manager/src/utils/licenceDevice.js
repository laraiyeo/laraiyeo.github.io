/**
 * licenceDevice.js
 *
 * Remembers on this device that the licence code (real names & logos) was
 * accepted once, so new careers start licensed and Settings can convert a
 * save without the code being typed again. Only a flag is stored, never the
 * code itself. Ultimate Team belongs to no career, so it goes by this flag
 * (useLicence): real names and crests on its cards as soon as it's set.
 */
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "fm_licence_accepted";
let known = null; // read once, then kept in step
const listeners = new Set();
const tell = (v) => {
  if (known === v) return;
  known = v;
  listeners.forEach((fn) => fn(v));
};

export async function isLicenceRemembered() {
  if (known) return true;
  try {
    const v = (await AsyncStorage.getItem(KEY)) === "1";
    tell(v || known === true);
    return known === true;
  } catch (e) {
    return known === true;
  }
}

export async function rememberLicence() {
  tell(true);
  try {
    await AsyncStorage.setItem(KEY, "1");
  } catch (e) {
    // not critical: the code can be typed again
  }
}

/** Run `fn` when the code is accepted from now on. @returns unsubscribe */
export function onLicence(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Accepted on this device? Follows it when the code goes in while the screen is open. */
export function useLicence() {
  const [on, setOn] = useState(known === true);
  useEffect(() => {
    listeners.add(setOn);
    if (known != null) setOn(known);
    else isLicenceRemembered();
    return () => void listeners.delete(setOn);
  }, []);
  return on;
}
