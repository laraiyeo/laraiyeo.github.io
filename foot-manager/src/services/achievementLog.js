/**
 * achievementLog.js — what this device knows about the achievements: the best
 * every figure has been (utils/achievements.js), and when each was earned.
 *
 *   noteFigures(careerFigures(state))   after something may have changed
 *   useAchievements()                   { ready, best, got, points }
 *   onEarned(fn)                        fn(list, past): earned just now; `past`
 *                                       is the first look at saves that were
 *                                       there before there were achievements
 *
 * App-wide, not part of a save: earned is earned, whichever save is open or
 * deleted later.
 */
import { useEffect, useState } from "react";
import { ACHIEVEMENTS } from "../data/achievements";
import { betterOf, pointsOf, reached } from "../utils/achievements";

const KEY = "fm_achievements_v1"; // { best: { figure: number }, got: { id: when } }
const storage = () => require("@react-native-async-storage/async-storage").default;

let log = { best: {}, got: {} };
let ready = false;
let isNew = false; // nothing was kept yet: the first look
let reading = null;
let writing = Promise.resolve();
const listeners = new Set();
const earners = new Set();
const tell = () => listeners.forEach((fn) => fn());

export function loadAchievements() {
  reading = reading || (async () => {
    try {
      const raw = await storage().getItem(KEY);
      const saved = raw ? JSON.parse(raw) : null;
      if (saved) log = { best: saved.best || {}, got: saved.got || {} };
      else isNew = true;
    } catch (e) {
      isNew = true;
    }
    ready = true;
    tell();
    return log;
  })();
  return reading;
}
const persist = () => {
  const text = JSON.stringify(log);
  writing = writing.then(() => storage().setItem(KEY, text)).catch(() => {});
  return writing;
};

/** Newer figures: the best of each is kept, and what they earn. */
export async function noteFigures(figures) {
  await loadAchievements();
  const best = betterOf(log.best, figures);
  const fresh = reached(best).filter((a) => !log.got[a.id]);
  if (best === log.best && !fresh.length) return [];
  const past = isNew;
  isNew = false;
  const at = Date.now();
  log = { best, got: { ...log.got, ...Object.fromEntries(fresh.map((a) => [a.id, at])) } };
  tell();
  if (fresh.length) earners.forEach((fn) => fn(fresh, past));
  await persist();
  return fresh;
}

/** Earned earlier with the same account, on another device or before the app was deleted: no announcement. */
export async function adoptEarned(ids) {
  await loadAchievements();
  const fresh = ACHIEVEMENTS.filter((a) => ids.includes(a.id) && !log.got[a.id]);
  if (!fresh.length) return;
  log = { ...log, got: { ...log.got, ...Object.fromEntries(fresh.map((a) => [a.id, Date.now()])) } };
  tell();
  await persist();
}

export const achievementLog = () => ({ ready, best: log.best, got: log.got, points: pointsOf(log.got) });
export const onAchievements = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const onEarned = (fn) => (earners.add(fn), () => earners.delete(fn));

export function useAchievements() {
  const [now, setNow] = useState(achievementLog);
  useEffect(() => {
    const off = onAchievements(() => setNow(achievementLog()));
    loadAchievements().then(() => setNow(achievementLog()));
    return off;
  }, []);
  return now;
}
