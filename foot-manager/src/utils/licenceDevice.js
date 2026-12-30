/**
 * licenceDevice.js
 *
 * Remembers on this device that the licence code (real names & logos) was
 * accepted once, so new careers start licensed and Settings can convert a
 * save without the code being typed again. Only a flag is stored, never the
 * code itself. Ultimate Team belongs to no career, so it goes by this flag
 * (useRealNames): real names and crests on its cards as soon as it's set.
 *
 * Settings can switch real names off again. The licence stays accepted (so
 * they come back without the code); a second flag remembers that they're off,
 * and Ultimate Team and new careers follow it.
 */
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "fm_licence_accepted";
const OFF_KEY = "fm_real_names_off";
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

let off = null; // switched off in Settings; read once like the flag above
const offListeners = new Set();
const tellOff = (v) => {
  if (off === v) return;
  off = v;
  offListeners.forEach((fn) => fn(v));
};
/** Has the player switched real names off on this device? */
export async function areRealNamesOff() {
  if (off !== null) return off;
  let v = false;
  try {
    v = (await AsyncStorage.getItem(OFF_KEY)) === "1";
  } catch (e) {
    v = false;
  }
  if (off === null) tellOff(v);
  return off;
}
/** The switch itself: real names wanted or not, for Ultimate Team and new careers. */
export async function setRealNamesWanted(on) {
  tellOff(!on);
  try {
    if (on) await AsyncStorage.removeItem(OFF_KEY);
    else await AsyncStorage.setItem(OFF_KEY, "1");
  } catch (e) {
    // not critical: it can be switched again
  }
}
/** Switched off? Follows the switch while the screen is open. */
export function useRealNamesOff() {
  const [v, setV] = useState(off === true);
  useEffect(() => {
    offListeners.add(setV);
    if (off !== null) setV(off);
    else areRealNamesOff();
    return () => void offListeners.delete(setV);
  }, []);
  return v;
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
