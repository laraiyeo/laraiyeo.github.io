/**
 * ads.native.js — a full-screen ad after every few finished games (AdMob).
 *
 * Finished games are counted (noteGameFinished) and the ad is shown when the
 * manager leaves the full-time screen (showAdIfDue), never during a game. If
 * no ad has loaded by then the game just goes on, and the next one leaves the
 * count where it is: it only starts again once an ad has really been on
 * screen. Nothing is loaded or shown with Pro or "Remove ads".
 *
 * The native module is missing on the web, in Expo Go and in builds made
 * before it was added: everything here is then a no-op.
 *
 * Google throws a loaded ad away after an hour, so one that has waited longer
 * is replaced before it is needed (LIVE_MS).
 */
import { useEffect, useState } from "react";
import { AppState, Platform, TurboModuleRegistry, NativeModules } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ADS } from "../config/monetization";
import { adsRemoved, onStoreChange, storeState } from "./purchases";
import { noteAdsConsent, track } from "./analytics";
import { adErrorText, plainCode } from "./adsHelp";

const COUNT_KEY = "fm_games_since_ad";
// Google's public test interstitials
const TEST_UNIT = { ios: "ca-app-pub-3940256099942544/4411468910", android: "ca-app-pub-3940256099942544/1033173712" };
const LIVE_MS = 50 * 60000; // a loaded ad is good for an hour
const LOAD_MAX_MS = 2 * 60000; // no answer at all by then: ask again
const SHOW_MAX_MS = 10 * 60000; // "closed" never came: don't wait for it for ever
const RETRY_MAX_MS = 15 * 60000;

let mod; // undefined: not looked for yet; null: not in this build
let prepared = null; // promise of consent and the SDK
let wanted = false; // the app has settled: ads may be loaded
let ad = null;
let ready = false;
let at = 0; // when it was asked for, then when it had loaded
let showing = 0; // since when
let games = null;
let retry = null;
let tries = 0;
let consent = null; // { status, can, message? }
let error = null; // the last one: { code, message, at }
let starting = false;
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn());

/** The native module, or null where it can't exist. */
function adsModule() {
  if (mod !== undefined) return mod;
  mod = null;
  if (Platform.OS === "web") return mod;
  try {
    // (looking the module up first: requiring the package without it throws)
    const native = TurboModuleRegistry?.get?.("RNGoogleMobileAdsModule") || NativeModules?.RNGoogleMobileAdsModule;
    if (native) mod = require("react-native-google-mobile-ads");
  } catch (e) {
    console.warn("Ads module:", e?.message || e);
    mod = null;
  }
  return mod;
}

export const adUnitId = () => {
  const own = ADS.interstitial[Platform.OS];
  return __DEV__ || !own ? TEST_UNIT[Platform.OS] || TEST_UNIT.android : own;
};

async function loadCount() {
  if (games != null) return games;
  try {
    games = Math.max(0, Number(await AsyncStorage.getItem(COUNT_KEY)) || 0);
  } catch {
    games = games ?? 0;
  }
  return games;
}
const saveCount = () => AsyncStorage.setItem(COUNT_KEY, String(games)).catch(() => {});

// ── Consent, then the SDK ────────────────────────────────────────────────────

/**
 * The consent form of the AdMob account, where the law asks for one (Europe).
 * With no form set up in AdMob, or offline, the question itself fails: ads go
 * ahead then (non-personalised, as always) unless an answer is known to be
 * needed here and hasn't been given.
 */
async function askConsent(m) {
  let info = null, message = null;
  try {
    info = await m.AdsConsent.gatherConsent();
  } catch (e) {
    message = e?.message || String(e);
    try {
      info = await m.AdsConsent.getConsentInfo();
    } catch (x) {
      info = null;
    }
    if (info) info = { ...info, canRequestAds: info.canRequestAds || info.status !== "REQUIRED" };
  }
  consent = { status: info?.status || "UNKNOWN", can: info ? info.canRequestAds !== false : true, message };
  // The same answer decides on usage figures, where he gave one (services/analytics.js)
  if (consent.status === "OBTAINED") {
    try {
      const c = await m.AdsConsent.getUserChoices();
      noteAdsConsent(!!(c?.storeAndAccessInformationOnDevice && c?.measureContentPerformance));
    } catch (e) {
      noteAdsConsent(false);
    }
  }
  return consent.can;
}

/** Consent and the SDK, once. @returns { ok, why? }: "missing" | "consent" | "sdk" */
function prepare() {
  if (prepared) return prepared;
  starting = true;
  tell();
  prepared = (async () => {
    const m = adsModule();
    if (!m) return { ok: false, why: "missing" };
    if (!(await askConsent(m))) return { ok: false, why: "consent" };
    try {
      const sdk = (m.default || m.MobileAds)();
      await sdk.setRequestConfiguration({ maxAdContentRating: m.MaxAdContentRating?.PG });
      await sdk.initialize();
      return { ok: true };
    } catch (e) {
      console.warn("Ads not available:", e?.message || e);
      error = { code: plainCode(e), message: e?.message || String(e), at: Date.now() };
      return { ok: false, why: "sdk" };
    }
  })();
  prepared.then((r) => {
    starting = false;
    if (!r.ok) prepared = null; // (no answer to the form, or no connection: can be tried again)
    tell();
  });
  return prepared;
}

// ── The ad in waiting ────────────────────────────────────────────────────────

function drop() {
  ad?.off();
  ad = null;
  ready = false;
}
const stale = () => !!ad && Date.now() - at > (ready ? LIVE_MS : LOAD_MAX_MS);

/** Ask for an ad and listen to it. on: { loaded, opened, closed, error } */
function request(unit, on) {
  const { InterstitialAd, AdEventType } = adsModule();
  const next = InterstitialAd.createForAdRequest(unit, { requestNonPersonalizedAdsOnly: true });
  const offs = [
    next.addAdEventListener(AdEventType.LOADED, () => on.loaded?.()),
    next.addAdEventListener(AdEventType.OPENED, () => on.opened?.()),
    next.addAdEventListener(AdEventType.CLOSED, () => on.closed?.()),
    next.addAdEventListener(AdEventType.ERROR, (e) => on.error?.({ code: plainCode(e), message: e?.message || "", at: Date.now() })),
  ];
  next.load();
  return { show: () => next.show(), off: () => offs.forEach((f) => f?.()) };
}

/** Try again later, more slowly each time, but never give up. */
function later() {
  clearTimeout(retry);
  retry = setTimeout(loadAd, Math.min(RETRY_MAX_MS, 30000 * 2 ** Math.min(tries++, 6)));
}

function loadAd() {
  if (!adsModule() || !wanted || adsRemoved() || showing) return;
  if (stale()) drop();
  if (ad) return;
  clearTimeout(retry);
  at = Date.now();
  try {
    const mine = request(adUnitId(), {
      loaded: () => {
        ready = true;
        at = Date.now();
        tries = 0;
        error = null;
        tell();
      },
      // It is really on screen: only now does the count start again
      opened: () => {
        games = 0;
        saveCount();
        track("ad_shown", { kind: "interstitial" });
        tell();
      },
      closed: () => {
        showing = 0;
        drop();
        loadAd(); // the next one, well before it's needed
        tell();
      },
      // Not loaded, or loaded and then refused to open: the count stays, the next exit tries again
      error: (e) => {
        showing = 0;
        error = e;
        drop();
        later();
        tell();
      },
    });
    ad = mine;
  } catch (e) {
    error = { code: plainCode(e), message: e?.message || String(e), at: Date.now() };
    ad = null;
    later();
  }
  tell();
}

/** Once, after the app has settled: consent where it's required, then the first ad. */
export async function initAds() {
  wanted = true;
  if (!adsModule() || adsRemoved()) {
    tell();
    return false;
  }
  await loadCount();
  const r = await prepare();
  if (r.ok) loadAd();
  return r.ok;
}
// Pro or "Remove ads" came: the loaded one is dropped. Pro ran out: ads are back
let removed = null;
onStoreChange(() => {
  const now = adsRemoved();
  if (now === removed) return;
  removed = now;
  if (now) {
    drop();
    clearTimeout(retry);
  } else if (wanted) initAds();
  tell();
});

/** One more finished game. kind: "career" | "tournament" | "ultimate"; none given: a player career's match. */
export async function noteGameFinished(kind = "player") {
  track("match_finished", { kind });
  await loadCount();
  games++;
  saveCount();
  initAds(); // (also swaps an ad that has waited too long)
  return games;
}

/**
 * Leaving the full-time screen: the ad, if it's time for one.
 * @returns true when an ad opens
 */
export async function showAdIfDue() {
  await loadCount();
  if (showing && Date.now() - showing > SHOW_MAX_MS) {
    showing = 0;
    drop();
  }
  if (games < ADS.gamesPerAd || showing || adsRemoved()) return false;
  if (AppState.currentState && AppState.currentState !== "active") return false;
  if (!ad || !ready || stale()) {
    initAds();
    return false;
  }
  showing = Date.now();
  tell();
  try {
    await ad.show(); // (refused by the phone: "error" above, or thrown here)
    return !!showing;
  } catch (e) {
    showing = 0;
    error = { code: plainCode(e), message: e?.message || String(e), at: Date.now() };
    drop();
    loadAd();
    tell();
    return false;
  }
}

// ── Settings → Ads check ─────────────────────────────────────────────────────

/** Where the ads stand: { state, why, unit, games, every, consent, error } (adsHelp.adsStateText puts it in words). */
export function adsStatus() {
  const base = { unit: adsModule() ? adUnitId() : null, test: adUnitId() === TEST_UNIT[Platform.OS], games: games || 0, every: ADS.gamesPerAd, consent, error };
  if (!adsModule()) return { ...base, state: "missing" };
  if (adsRemoved()) return { ...base, state: "off", why: storeState().pro ? "pro" : "bought" };
  if (showing) return { ...base, state: "showing" };
  if (ready) return { ...base, state: "ready" };
  if (consent && !consent.can) return { ...base, state: "consent" };
  if (ad || starting) return { ...base, state: "loading" };
  return { ...base, state: error ? "error" : "idle" };
}
export function useAds() {
  const [s, set] = useState(adsStatus);
  useEffect(() => {
    const again = () => set(adsStatus());
    listeners.add(again);
    loadCount().then(again);
    return () => void listeners.delete(again);
  }, []);
  return s;
}

/** One request outside the usual ones, for the check. show: put it on screen when it has loaded. */
async function tryOne(unit, show) {
  const r = await prepare();
  if (!r.ok) return { ok: false, code: r.why, message: r.why === "missing" ? "Google's ads aren't in this version of the app." : r.why === "consent" ? "The consent form hasn't been answered, so nothing may be loaded." : adErrorText(error || {}) };
  return new Promise((resolve) => {
    let mine = null;
    const end = (x) => {
      clearTimeout(limit);
      mine?.off();
      resolve(x);
    };
    const fail = (e) => end({ ok: false, code: e.code, raw: e.message, message: adErrorText(e) });
    const limit = setTimeout(() => fail({ code: "timeout", message: "" }), LOAD_MAX_MS);
    try {
      mine = request(unit, {
        loaded: async () => {
          clearTimeout(limit);
          if (!show) return end({ ok: true });
          try {
            await mine.show();
          } catch (e) {
            fail({ code: plainCode(e), message: e?.message || "" });
          }
          return undefined;
        },
        closed: () => end({ ok: true }),
        error: fail,
      });
    } catch (e) {
      fail({ code: plainCode(e), message: e?.message || "" });
    }
  });
}
/** Ask Google for an ad with the app's own ad unit, without showing it: works with Pro too. */
export const checkAds = () => tryOne(ADS.interstitial[Platform.OS] || adUnitId(), false);
/** One of Google's own test ads, on screen: works with Pro too. */
export const showTestAd = () => tryOne(TEST_UNIT[Platform.OS] || TEST_UNIT.android, true);
