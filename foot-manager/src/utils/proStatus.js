/**
 * proStatus.js — is this person Pro? The one answer the whole app goes by.
 *
 * services/purchases.js writes it (the subscription, or the SportsHeart code);
 * everything else only reads it. Kept free of imports so the reducers can ask.
 * Not known yet (the first moments, before the device's memory is read) counts
 * as open for locks: nobody is shut out of what he paid for by a slow start.
 */
import { useEffect, useState } from "react";

let pro = null; // null: not known yet
const listeners = new Set();

export const isPro = () => pro === true;
export const proKnown = () => pro !== null;
/** Known not to be Pro: what is only for Pro is shut. */
export const proLocked = () => pro === false;

export function setPro(v) {
  const next = v == null ? null : !!v;
  if (next === pro) return;
  pro = next;
  listeners.forEach((fn) => fn(pro));
}
export function onProChange(fn) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** { pro, locked }, live. */
export function usePro() {
  const [v, set] = useState(pro);
  useEffect(() => {
    set(pro);
    return onProChange(set);
  }, []);
  return { pro: v === true, locked: v === false };
}
