/**
 * analytics.js — anonymous usage figures for Google Analytics 4, without a
 * native module: events go out over the Measurement Protocol (a plain POST).
 *
 *  • Nothing is sent, kept or counted until both fields of ANALYTICS
 *    (config/monetization.js) are filled in, or while sharing is switched off.
 *  • An event is a name and a few fixed words or numbers. Never a name, never
 *    anything typed in, never an account: EVENTS below is the whole list, and a
 *    field that isn't in it is dropped.
 *  • `client_id` is a random number made on this device, thrown away when
 *    sharing is switched off. It says "the same install", not who.
 *  • Events wait in a queue (kept on the device, at most QUEUE_MAX) and go out
 *    together. Offline they wait; older than Google takes them (72 h) they are
 *    dropped. Nothing here is awaited by the game, and nothing here can throw.
 *
 * In a browser the reply can't be read (Google's server sends no CORS headers),
 * so the request is made "no-cors", with a plain-text body: it arrives, and it
 * counts as sent unless the network itself failed.
 *
 * Sharing, unless the person chose in Settings: on, except in Europe (EEA, UK,
 * Switzerland), where it stays off until the switch is turned on. A no in the
 * ads' consent form counts as a no here too, anywhere.
 */
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ANALYTICS } from "../config/monetization";

const KEY = "fm_usage_v1"; // { id, choice: true | false | null, ads: true | false | null }
const QUEUE_KEY = "fm_usage_queue_v1";
const QUEUE_MAX = 200;
const BATCH = 25; // the most Google takes in one request
const SEND_AFTER_MS = 20000;
const SESSION_GAP_MS = 30 * 60000;
const TOO_OLD_MS = 70 * 3600000;

/** Every event there is, with the fields it may carry. */
export const EVENTS = {
  app_open: [],
  page_view: ["page_title", "page_location", "screen_name"],
  career_started: ["kind", "country", "difficulty", "developer"],
  match_finished: ["kind"],
  season_finished: ["kind", "season"],
  tournament_started: ["tournament"],
  country_unlocked: ["country", "coins"],
  nation_unlocked: ["nation", "coins"],
  pro_page_seen: ["from"],
  purchase: ["currency", "value", "item"],
  ad_shown: ["kind"],
  unlock_achievement: ["achievement_id"],
};

let saved = { id: null, choice: null, ads: null };
let read = null;
let queue = [];
let timer = null;
let sending = false;
let session = null; // { id, last }
let front = Date.now(); // engagement is counted from here to the next event
let screen = null;
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn());

export const analyticsReady = () => !!(ANALYTICS.measurementId && ANALYTICS.apiSecret);

/** By the device's time zone: no location is asked for or looked up. */
export function inEurope() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    return /^Europe\/|^Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik)|^Asia\/(Nicosia|Famagusta)|^Arctic\//.test(zone);
  } catch (e) {
    return true; // (not known: as careful as where it matters most)
  }
}
/** Is usage data shared? His own choice, else not after a no to the ads' form, else by where he is. */
export const sharing = () => saved.choice ?? (saved.ads !== false && !inEurope());

const digits = () => Math.floor(1e9 + Math.random() * 9e9 - 1);
const persist = () => AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {});
let writing = null;
const persistQueue = () => {
  clearTimeout(writing);
  writing = setTimeout(() => (queue.length ? AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue)) : AsyncStorage.removeItem(QUEUE_KEY)).catch(() => {}), 1500);
};
const load = () =>
  (read = read || (async () => {
    try {
      saved = { ...saved, ...JSON.parse((await AsyncStorage.getItem(KEY)) || "{}") };
      const old = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) || "[]");
      if (Array.isArray(old)) queue = [...old, ...queue].slice(-QUEUE_MAX);
    } catch (e) {
      // (nothing kept: a new install as far as the figures go)
    }
    if (!sharing()) queue = [];
    tell();
  })());

function forget() {
  queue = [];
  saved.id = null;
  AsyncStorage.removeItem(QUEUE_KEY).catch(() => {});
}
/** The switch in Settings. */
export async function setSharing(on) {
  await load();
  saved = { ...saved, choice: !!on };
  if (!on) forget();
  persist();
  tell();
}
/** The ads' consent form: `measure` true / false once he has answered it, null when he wasn't asked. */
export async function noteAdsConsent(measure) {
  await load();
  if (measure === saved.ads) return;
  saved = { ...saved, ads: measure };
  if (!sharing()) forget();
  persist();
  tell();
}

function sessionNow(now) {
  if (!session || now - session.last > SESSION_GAP_MS) session = { id: Math.floor(now / 1000), last: now };
  session.last = now;
  return session.id;
}

/** Note an event. Never waits, never throws. */
export function track(name, params = {}) {
  try {
    if (!analyticsReady() || !EVENTS[name]) return;
    const now = Date.now();
    const p = {};
    EVENTS[name].forEach((k) => {
      const v = params[k];
      if (typeof v === "number" ? Number.isFinite(v) : typeof v === "string" || typeof v === "boolean") p[k] = typeof v === "string" ? v.slice(0, 100) : typeof v === "boolean" ? Number(v) : v;
    });
    const e = { n: name, p, t: now, s: sessionNow(now), e: Math.max(1, Math.min(now - front, SESSION_GAP_MS)) };
    front = now;
    load().then(() => {
      if (!sharing()) return;
      queue = [...queue, e].slice(-QUEUE_MAX);
      persistQueue();
      if (!timer) timer = setTimeout(flush, SEND_AFTER_MS);
    });
  } catch (e) {
    // (figures are never worth an error)
  }
}
/** The screen on show (App.js). A web data stream calls it a page. */
export function trackScreen(name) {
  if (!name || name === screen) return;
  screen = name;
  track("page_view", { page_title: name, page_location: `https://sportsheart.ca/app/${name}`, screen_name: name });
}

async function post(events) {
  const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(ANALYTICS.measurementId)}&api_secret=${encodeURIComponent(ANALYTICS.apiSecret)}`;
  const body = JSON.stringify({
    client_id: saved.id,
    timestamp_micros: events[events.length - 1].t * 1000,
    non_personalized_ads: true,
    user_properties: { platform: { value: Platform.OS } },
    events: events.map((e) => ({ name: e.n, params: { ...e.p, session_id: String(e.s), engagement_time_msec: e.e } })),
  });
  const r = await fetch(url, Platform.OS === "web" ? { method: "POST", mode: "no-cors", keepalive: true, body } : { method: "POST", body });
  if (r.status >= 500) throw new Error(`HTTP ${r.status}`); // (0 on the web: the answer is hidden there)
}

/** Send what is waiting, one session's events (at most 10 minutes of them) at a time. */
export async function flush() {
  clearTimeout(timer);
  timer = null;
  if (sending || !analyticsReady()) return;
  sending = true;
  try {
    await load();
    queue = queue.filter((e) => Date.now() - e.t < TOO_OLD_MS);
    while (queue.length && sharing()) {
      if (!saved.id) {
        saved.id = `${digits()}.${digits()}`;
        persist();
      }
      const first = queue[0], batch = [];
      for (const e of queue) {
        if (batch.length >= BATCH || e.s !== first.s || e.t - first.t > 600000) break;
        batch.push(e);
      }
      await post(batch);
      const done = new Set(batch);
      queue = queue.filter((e) => !done.has(e));
    }
  } catch (e) {
    // (offline: they wait for the next event, or the next time the app is opened)
  }
  persistQueue();
  sending = false;
}

let started = false;
/** Once, as the app starts. */
export function initAnalytics() {
  load();
  if (started) return;
  started = true;
  front = Date.now();
  track("app_open");
  AppState.addEventListener?.("change", (s) => {
    if (s === "active") {
      front = Date.now(); // (time in the background isn't time played)
      if (!session || Date.now() - session.last > SESSION_GAP_MS) track("app_open");
    } else if (s === "background") flush();
  });
}

/** { ready, on }, live, for Settings. */
export function useSharing() {
  const [, tick] = useState(0);
  useEffect(() => {
    const again = () => tick((n) => n + 1);
    listeners.add(again);
    load();
    return () => void listeners.delete(again);
  }, []);
  return { ready: analyticsReady(), on: sharing(), europe: inEurope(), chosen: saved.choice != null };
}
