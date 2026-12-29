/**
 * gameServices.js — Game Center (iPhone, iPad) and Google Play Games (Android),
 * through the app's own native module (modules/game-services).
 *
 * The game never waits for it: achievements are kept on the device
 * (achievementLog.js) and passed on from there. What an account has been sent
 * is remembered, so whatever failed (no connection, not signed in) goes out
 * the next time: when something is earned, and when the app comes to the front.
 *
 * On the web, in Expo Go, in builds made before the module was added, and on
 * Android without a project id, status is "unavailable" and everything here
 * does nothing.
 *
 * What leaves the device: which achievements are earned, how far the counted
 * ones are, and the leaderboard scores. Nothing else.
 */
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { ACHIEVEMENTS, LEADERBOARDS } from "../data/achievements";
import { GOOGLE_IDS } from "../config/gameServices";
import { progressOf } from "../utils/achievements";
import { achievementLog, adoptEarned, loadAchievements, onAchievements } from "./achievementLog";

const KEY = "fm_game_services_v1"; // { account: { a: { id: percent }, l: { id: score } } }, on this device only
const storage = () => require("@react-native-async-storage/async-storage").default;
const SETTLE_MS = 2500;
const QUIET_MAX_MS = 30000; // the sign-in at the start
const ASKED_MAX_MS = 180000; // one the player is busy with

export const SERVICE = Platform.OS === "android" ? "Google Play Games" : "Game Center";

let mod; // undefined: not looked for yet; null: not in this build
let now = { status: "idle", name: null }; // idle | unavailable | signing | out | in
let account = null;
let sent = null;
let google = null; // our ids → Google's: { a: { id: { id, counted } }, l: { id: id } }
let busy = null;
let again = false;
let timer = null;
let started = false;
const listeners = new Set();
const set = (next) => {
  now = { ...now, ...next };
  listeners.forEach((fn) => fn());
};

function native() {
  if (mod !== undefined) return mod;
  mod = null;
  if (Platform.OS === "web") return mod;
  try {
    const found = require("expo").requireOptionalNativeModule("GameServices");
    mod = found?.isAvailable?.() ? found : null;
  } catch (e) {
    mod = null;
  }
  return mod;
}

const within = (promise, ms) => {
  let t;
  return Promise.race([promise, new Promise((_, no) => (t = setTimeout(() => no(new Error("No answer")), ms)))]).finally(() => clearTimeout(t));
};

/** Somebody has signed in or out, whoever began it. */
function onPlayer(p) {
  const was = account;
  account = p?.signedIn ? p.id || "player" : null;
  if (account !== was) google = null;
  set({ status: account ? "in" : "out", name: account ? p.name || null : null });
  if (account && account !== was) restore().then(sync);
}

/** The sign-in. `ask`: the player tapped the button, so the service may show its own page. */
export async function signIn(ask = true) {
  const m = native();
  if (!m) {
    set({ status: "unavailable" });
    return { ok: false, reason: "unavailable" };
  }
  if (now.status === "signing") return { ok: false, reason: "busy" };
  if (account) return { ok: true };
  set({ status: "signing" });
  try {
    const p = await within(m.signIn(!!ask), ask ? ASKED_MAX_MS : QUIET_MAX_MS);
    onPlayer(p);
    return p?.signedIn ? { ok: true } : { ok: false, reason: p?.reason || "cancelled" };
  } catch (e) {
    if (!account) set({ status: "out" });
    return { ok: !!account, reason: "failed" };
  }
}

/** Google's own ids, by name (Game Center uses ours). */
async function idsOf(m) {
  if (Platform.OS !== "android") return null;
  if (google) return google;
  const plain = (s) => String(s || "").trim().toLowerCase();
  const [a, l] = await Promise.all([m.loadAchievements(), m.loadLeaderboards()]);
  const pick = (list, rows, own) => Object.fromEntries(rows.map((x) => [x.id, list.find((y) => (own[x.id] ? y.id === own[x.id] : plain(y.name) === plain(x.name)))]).filter(([, y]) => y));
  const found = { a: pick(a || [], ACHIEVEMENTS, GOOGLE_IDS.achievements), l: pick(l || [], LEADERBOARDS, GOOGLE_IDS.leaderboards) };
  // (nothing there yet: asked again next time)
  if (Object.keys(found.a).length) google = found;
  return found;
}

/** What this account has already earned elsewhere is earned here too. */
async function restore() {
  const m = native();
  try {
    if (!m || !account) return;
    const ids = await idsOf(m);
    const list = ids ? Object.entries(ids.a).map(([id, y]) => ({ id, unlocked: y.unlocked })) : await m.loadAchievements();
    await adoptEarned((list || []).filter((x) => x.unlocked).map((x) => x.id));
  } catch (e) {
    /* no connection: the next time */
  }
}

async function sendAll() {
  const m = native();
  if (!m || !account) return;
  const who = account;
  await loadAchievements();
  if (!sent) {
    try {
      sent = JSON.parse((await storage().getItem(KEY)) || "{}") || {};
    } catch (e) {
      sent = {};
    }
  }
  const mine = { a: { ...sent[who]?.a }, l: { ...sent[who]?.l } };
  const { best, got, points } = achievementLog();
  const ids = await idsOf(m);
  const figures = { ...best, points };

  const news = ACHIEVEMENTS.map((a) => {
    const p = progressOf(a, best), done = !!got[a.id];
    const percent = done ? 100 : a.steps ? Math.min(99, Math.floor(p.share * 100)) : 0;
    const to = ids ? ids.a[a.id] : { id: a.id };
    // (Google counts the steps itself; the ones it has as "standard" are only unlocked)
    return to && percent > (mine.a[a.id] || 0) && (done || !ids || to.steps) ? { own: a.id, id: to.id, percent, done, steps: ids && to.steps ? (done ? to.steps : Math.min(to.steps, p.now)) : 0 } : null;
  }).filter(Boolean);
  if (news.length) {
    // (a whole pile at once, from an older career or on a new account: no banner for each)
    const banner = news.filter((x) => x.done).length <= 3;
    const ok = new Set(await m.reportAchievements(news.map(({ id, percent, steps, done }) => ({ id, percent, steps, done, banner }))));
    news.filter((x) => ok.has(x.id)).forEach((x) => (mine.a[x.own] = x.percent));
  }
  const scores = LEADERBOARDS.map((l) => {
    const value = Math.min(l.max, Math.floor(figures[l.metric] || 0)), id = ids ? ids.l[l.id]?.id : l.id;
    return id && value > (mine.l[l.id] || 0) ? { own: l.id, id, value } : null;
  }).filter(Boolean);
  if (scores.length) {
    const ok = new Set(await m.submitScores(scores.map(({ id, value }) => ({ id, value }))));
    scores.filter((x) => ok.has(x.id)).forEach((x) => (mine.l[x.own] = x.value));
  }
  if (news.length || scores.length) {
    sent = { ...sent, [who]: mine };
    await storage().setItem(KEY, JSON.stringify(sent));
  }
}

/** Pass on whatever this account hasn't been told yet. One at a time. */
export function sync() {
  if (busy) {
    again = true;
    return busy;
  }
  busy = sendAll()
    .catch(() => {}) // (stays unsent: the next time)
    .then(() => {
      busy = null;
      if (!again) return undefined;
      again = false;
      return sync();
    });
  return busy;
}

/** Once, when the app has settled: signs in quietly where the player already uses the service. */
export function initGameServices() {
  if (started) return;
  started = true;
  const m = native();
  if (!m) return void set({ status: "unavailable" });
  m.addListener?.("onPlayer", onPlayer);
  onAchievements(() => {
    clearTimeout(timer);
    timer = setTimeout(sync, SETTLE_MS);
  });
  AppState.addEventListener("change", (s) => {
    if (s !== "active") return;
    if (account) sync();
    // (Play Games doesn't tell the app about a sign-in made elsewhere)
    else if (Platform.OS === "android" && now.status === "out") signIn(false);
  });
  signIn(false);
}

/** The service's own page: "achievements" or "leaderboards". @returns { ok, reason } */
export async function openService(page) {
  const m = native();
  if (!m) return { ok: false, reason: "unavailable" };
  if (!account) {
    const r = await signIn(true);
    if (!r.ok) return r;
  }
  try {
    await sync();
    await m.show(page);
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: "failed" };
  }
}

export const gameServices = () => now;
export function useGameServices() {
  const [s, setS] = useState(now);
  useEffect(() => {
    const fn = () => setS(now);
    listeners.add(fn);
    fn();
    return () => listeners.delete(fn);
  }, []);
  return s;
}
