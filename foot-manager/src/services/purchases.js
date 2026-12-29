/**
 * purchases.js — the store (RevenueCat): "Remove ads" and coin packs.
 *
 * Coin packs are consumables: each transaction is handed over once to whoever
 * keeps the coins (onCoinPurchase, UTContext's wallet, which pays an id only
 * once). Bought but not handed over because the app was closed in between: the
 * customer info lists it, and it is handed over at the next start.
 *
 * Without the native module (web, Expo Go, older builds) or a key in
 * config/monetization.js, storeStatus() is "unavailable" and nothing is sold.
 */
import { useEffect, useState } from "react";
import { Platform, NativeModules } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { rememberLicence } from "../utils/licenceDevice";
import { isRealDataCode } from "../utils/fictional";
import { REVENUECAT, COIN_PACKS, NO_ADS_PRODUCT, BONUS_CODE } from "../config/monetization";

const KEY = "fm_store_v1"; // { noAds, code, since }
// noAds: ads are off (bought, or by the code); code: the bonus code was used here
const store = { status: "idle", noAds: false, code: false, products: {}, busy: null };
let owned = false; // "Remove ads" bought
let since = 0; // coin transactions from before this device's first start belong to another install
let sdk = null;
let started = null;
const listeners = new Set();
const coinListeners = new Set();
let waiting = []; // coins paid for before the wallet was listening

const changed = () => listeners.forEach((fn) => fn({ ...store }));
export function onStoreChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
/** Ads are switched off (known from the last start too, so also offline). */
export const adsRemoved = () => store.noAds;
export const storeState = () => ({ ...store });

/** Called with [{ id, coins }] for every coin pack paid for. */
export function onCoinPurchase(fn) {
  coinListeners.add(fn);
  if (waiting.length) {
    const list = waiting;
    waiting = [];
    fn(list);
  }
  return () => coinListeners.delete(fn);
}
function handOver(items) {
  if (!items.length) return;
  if (!coinListeners.size) waiting.push(...items);
  else coinListeners.forEach((fn) => fn(items));
}
const packOf = (productId) => COIN_PACKS.find((p) => p.id === productId || String(productId || "").startsWith(`${p.id}:`));

const persist = () => AsyncStorage.setItem(KEY, JSON.stringify({ noAds: owned, code: store.code, since })).catch(() => {});

let read = null;
/** What this device remembers from the last start (read once). */
const loadSaved = () =>
  (read = read || (async () => {
    try {
      const saved = JSON.parse((await AsyncStorage.getItem(KEY)) || "null");
      since = saved?.since || Date.now() - 600000;
      owned = !!saved?.noAds;
      store.code = !!saved?.code;
      store.noAds = owned || store.code;
      if (store.code && isRealDataCode(BONUS_CODE.code)) rememberLicence(); // (used before it opened the names too)
      if (!saved) persist();
      changed();
    } catch (e) {
      since = Date.now() - 600000;
    }
  })());

const plain = (s) => String(s || "").replace(/[\s-]/g, "").toLowerCase();
/**
 * Settings → Enter a code: ads off and coins, once per device. The wallet pays
 * the id only once as well, so a second try after a crash can't pay twice.
 * @returns { ok, coins?, message? }
 */
export async function redeemCode(text) {
  if (!plain(text)) return { ok: false, message: "Enter a code first." };
  if (plain(text) !== plain(BONUS_CODE.code)) return { ok: false, message: "That code isn't valid. Check it and try again." };
  await loadSaved();
  if (store.code) return { ok: false, message: "This code has already been used on this device." };
  store.code = true;
  // The same word is the licence code: real names and crests on this device too (utils/fictional.js)
  const names = isRealDataCode(text);
  if (names) rememberLicence();
  store.noAds = true;
  handOver([{ id: `code:${plain(BONUS_CODE.code)}`, coins: BONUS_CODE.coins }]);
  await persist();
  changed();
  return { ok: true, coins: BONUS_CODE.coins, names };
}

/** What the customer owns: the entitlement, and coin packs not handed over yet. */
function readCustomer(info) {
  if (!info) return;
  const bought = !!info.entitlements?.active?.[REVENUECAT.noAdsEntitlement] || (info.allPurchasedProductIdentifiers || []).includes(NO_ADS_PRODUCT);
  if (bought !== owned) {
    owned = bought;
    store.noAds = owned || store.code;
    persist();
    changed();
  }
  handOver(
    (info.nonSubscriptionTransactions || [])
      .filter((t) => packOf(t.productIdentifier) && Date.parse(t.purchaseDate) >= since)
      .map((t) => ({ id: `rc:${t.transactionIdentifier}`, coins: packOf(t.productIdentifier).coins })),
  );
}

const nativePurchases = () => {
  if (Platform.OS === "web" || !NativeModules?.RNPurchases) return null;
  try {
    const m = require("react-native-purchases");
    return m.default || m;
  } catch (e) {
    return null;
  }
};

/** Connect to the store (safe to call again). @returns true when it's open */
export function initPurchases() {
  if (started) return started;
  started = (async () => {
    await loadSaved();
    const P = nativePurchases();
    const apiKey = REVENUECAT.apiKey[Platform.OS];
    if (!P || !apiKey) {
      store.status = "unavailable";
      changed();
      return false;
    }
    store.status = "loading";
    changed();
    try {
      P.configure({ apiKey });
      sdk = P;
      P.addCustomerInfoUpdateListener?.(readCustomer);
      readCustomer(await P.getCustomerInfo());
      const list = await P.getProducts([NO_ADS_PRODUCT, ...COIN_PACKS.map((p) => p.id)], P.PRODUCT_CATEGORY?.NON_SUBSCRIPTION || "NON_SUBSCRIPTION");
      store.products = Object.fromEntries((list || []).map((p) => [String(p.identifier).split(":")[0], p]));
      store.status = Object.keys(store.products).length ? "ready" : "empty";
      changed();
      return true;
    } catch (e) {
      console.warn("Store not available:", e?.message || e);
      store.status = "offline";
      changed();
      return false;
    }
  })();
  started.then((ok) => {
    if (!ok && store.status === "offline") started = null; // can be tried again
  });
  return started;
}

/**
 * Buy "remove ads" or a coin pack.
 * @returns { ok, cancelled?, message? }
 */
export async function buy(productId) {
  const product = store.products[productId];
  if (!sdk || !product) return { ok: false, message: "The store isn't available right now." };
  if (store.busy) return { ok: false, cancelled: true };
  store.busy = productId;
  changed();
  try {
    const r = await sdk.purchaseStoreProduct(product);
    const pack = packOf(productId);
    if (pack && r?.transaction?.transactionIdentifier) handOver([{ id: `rc:${r.transaction.transactionIdentifier}`, coins: pack.coins }]);
    readCustomer(r?.customerInfo);
    return { ok: true };
  } catch (e) {
    if (e?.userCancelled) return { ok: false, cancelled: true };
    return { ok: false, message: e?.message || "The purchase didn't go through. You haven't been charged." };
  } finally {
    store.busy = null;
    changed();
  }
}

/** "Remove ads" bought before, on this account. @returns { ok, noAds, message? } */
export async function restore() {
  if (!sdk) return { ok: false, message: "The store isn't available right now." };
  try {
    readCustomer(await sdk.restorePurchases());
    return { ok: true, noAds: store.noAds };
  } catch (e) {
    return { ok: false, message: e?.message || "Couldn't reach the store. Please try again." };
  }
}

/** The store's state, live. */
export function useStore() {
  const [s, setS] = useState(storeState);
  useEffect(() => {
    setS(storeState());
    return onStoreChange(setS);
  }, []);
  return s;
}
