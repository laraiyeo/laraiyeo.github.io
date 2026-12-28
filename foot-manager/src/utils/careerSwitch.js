/**
 * careerSwitch.js — the manager opened another save (saveSystem.js slots).
 *
 * A few modules remember what they worked out (the other leagues' seasons,
 * cup ties, team talks given), under keys that only tell apart clubs, seasons
 * and weeks. Two careers can share all of those, so whatever belongs to the
 * old career is dropped when another one is loaded.
 */
const fns = new Set();

/** Run `fn` whenever another career takes over (returns an unsubscribe). */
export function onCareerSwitch(fn) {
  fns.add(fn);
  return () => fns.delete(fn);
}

export function careerSwitched() {
  for (const fn of fns) {
    try {
      fn();
    } catch (e) {
      console.warn("Career switch:", e);
    }
  }
}
