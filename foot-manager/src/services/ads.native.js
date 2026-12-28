/**
 * ads.js — a full-screen ad after every few finished games (AdMob).
 *
 * Finished games are counted (noteGameFinished) and the ad is shown when the
 * manager leaves the full-time screen (showAdIfDue), never during a game. If
 * no ad has loaded by then the game just goes on, and the next one leaves the
 * count where it is. Nothing is loaded or shown once "Remove ads" is owned.
 *
 * The native module is missing on the web, in Expo Go and in builds made
 * before it was added: everything here is then a no-op.
 */
import { Platform, TurboModuleRegistry, NativeModules } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ADS } from "../config/monetization";
import { adsRemoved, onStoreChange } from "./purchases";

const COUNT_KEY = "fm_games_since_ad";
// Google's public test interstitials
const TEST_UNIT = { ios: "ca-app-pub-3940256099942544/4411468910", android: "ca-app-pub-3940256099942544/1033173712" };

let mod; // undefined: not looked for yet; null: not in this build
let started = null; // promise of the SDK being ready
let ad = null;
let ready = false;
let showing = false;
let games = null;
let retry = null;
let tries = 0;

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
    games = 0;
  }
  return games;
}
const saveCount = () => AsyncStorage.setItem(COUNT_KEY, String(games)).catch(() => {});

function loadAd() {
  const m = adsModule();
  if (!m || adsRemoved() || ready || ad) return;
  const { InterstitialAd, AdEventType } = m;
  const next = InterstitialAd.createForAdRequest(adUnitId(), { requestNonPersonalizedAdsOnly: true });
  ad = next;
  const drop = () => {
    if (ad === next) {
      ad = null;
      ready = false;
    }
    offs.forEach((off) => off?.());
  };
  const offs = [
    next.addAdEventListener(AdEventType.LOADED, () => {
      ready = true;
      tries = 0;
    }),
    next.addAdEventListener(AdEventType.CLOSED, () => {
      showing = false;
      drop();
      loadAd(); // the next one, well before it's needed
    }),
    next.addAdEventListener(AdEventType.ERROR, () => {
      showing = false;
      drop();
      // No ad right now (offline, nothing to show): try again later, more slowly each time
      clearTimeout(retry);
      if (tries < 6) retry = setTimeout(loadAd, 30000 * 2 ** tries++);
    }),
  ];
  next.load();
}

/** Once, after the app has settled: consent where it's required, then the first ad. */
export function initAds() {
  if (started) return started;
  started = (async () => {
    const m = adsModule();
    if (!m || adsRemoved()) return false;
    await loadCount();
    try {
      // The consent form of the AdMob account, where the law asks for one (Europe)
      const info = await m.AdsConsent.gatherConsent();
      if (info && info.canRequestAds === false) return false;
    } catch (e) {
      // (no form set up, or offline: non-personalised ads only, as always)
    }
    try {
      const sdk = (m.default || m.MobileAds)();
      await sdk.setRequestConfiguration?.({ maxAdContentRating: m.MaxAdContentRating?.PG });
      await sdk.initialize();
      loadAd();
      return true;
    } catch (e) {
      console.warn("Ads not available:", e?.message || e);
      return false;
    }
  })();
  // (not running because ads were removed, or there was no connection: can be started again)
  started.then((ok) => {
    if (!ok) started = null;
  });
  return started;
}
// "Remove ads" bought: the loaded one is dropped
onStoreChange(() => {
  if (adsRemoved()) {
    ad = null;
    ready = false;
    clearTimeout(retry);
  }
});

/** One more finished game. */
export async function noteGameFinished() {
  await loadCount();
  games++;
  saveCount();
  if (adsModule() && !adsRemoved()) initAds().then(loadAd);
  return games;
}

/**
 * Leaving the full-time screen: the ad, if it's time for one.
 * @returns true when an ad opens
 */
export async function showAdIfDue() {
  await loadCount();
  if (games < ADS.gamesPerAd || showing || adsRemoved()) return false;
  if (!ad || !ready) {
    if (adsModule()) initAds().then(loadAd);
    return false;
  }
  showing = true;
  try {
    await ad.show();
    games = 0;
    saveCount();
    return true;
  } catch (e) {
    showing = false;
    ad = null;
    ready = false;
    loadAd();
    return false;
  }
}
