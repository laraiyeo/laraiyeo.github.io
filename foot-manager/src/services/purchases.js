/**
 * purchases.js — the store (RevenueCat): Pro, "Remove ads" and coin packs.
 *
 * Pro is a monthly subscription, or comes with the SportsHeart code. This file
 * is where that is decided; the rest of the app asks utils/proStatus.js. Like
 * "Remove ads" it is remembered for the next start without a connection, up to
 * a few days past the date it was paid until; the store's own answer always wins.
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
import { isLicenceRemembered, onLicence, rememberLicence, setRealNamesWanted } from "../utils/licenceDevice";
import { setPro } from "../utils/proStatus";
import { track } from "./analytics";
import { isRealDataCode } from "../utils/fictional";
import { REVENUECAT, COIN_PACKS, NO_ADS_PRODUCT, BONUS_CODE, PRO } from "../config/monetization";

const KEY = "fm_store_v1"; // { noAds, code, since, sub, until }
// noAds: ads are off (bought, with Pro, or by the code); code: the bonus code was used here
// pro: null | "code" | "sub"; until / renews / manage: the subscription's end date, whether it goes on, and where to cancel
const store = { status: "idle", noAds: false, code: false, pro: null, until: null, renews: true, manage: null, products: {}, busy: null };
let owned = false; // "Remove ads" bought
let sub = false; // the Pro subscription is active
let licence = false; // the same word was accepted as the licence code (utils/licenceDevice.js)
let known = false; // the device's memory has been read
const GRACE_MS = 3 * 86400000; // offline, past the date Pro was paid until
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

const persist = () => AsyncStorage.setItem(KEY, JSON.stringify({ noAds: owned, code: store.code, since, sub, until: store.until })).catch(() => {});
/** What follows from what is owned: Pro, and no ads. */
function settle() {
  store.pro = sub ? "sub" : store.code || licence ? "code" : null;
  store.noAds = owned || !!store.pro;
  if (known) setPro(!!store.pro);
}
onLicence((on) => {
  if (!on || licence) return;
  licence = true;
  settle();
  changed();
});

let read = null;
/** What this device remembers from the last start (read once): called as the app starts. */
export const loadSaved = () =>
  (read = read || (async () => {
    try {
      const saved = JSON.parse((await AsyncStorage.getItem(KEY)) || "null");
      since = saved?.since || Date.now() - 600000;
      owned = !!saved?.noAds;
      store.code = !!saved?.code;
      store.until = saved?.until || null;
      sub = !!saved?.sub && (!store.until || Date.now() < store.until + GRACE_MS);
      licence = licence || (await isLicenceRemembered());
      known = true;
      settle();
      if (store.code && isRealDataCode(BONUS_CODE.code)) rememberLicence(); // (used before it opened the names too)
      if (!saved) persist();
      changed();
    } catch (e) {
      since = Date.now() - 600000;
    }
  })());

const plain = (s) => String(s || "").replace(/[\s-]/g, "").toLowerCase();
/**
 * Settings → Enter a code: Pro (so no ads either) and coins, once per device. The wallet pays
 * the id only once as well, so a second try after a crash can't pay twice.
 * @returns { ok, coins?, message? }
 */
export async function redeemCode(text) {
  if (!plain(text)) return { ok: false, message: "Enter a code first." };
  if (plain(text) !== plain(BONUS_CODE.code)) return { ok: false, message: "That code isn't valid. Check it and try again." };
  await loadSaved();
  if (store.code) return { ok: false, message: "This code has already been used on this device." };
  store.code = known = true;
  // The same word is the licence code: real names and crests on this device too (utils/fictional.js)
  const names = isRealDataCode(text);
  if (names) {
    rememberLicence();
    setRealNamesWanted(true);
  }
  settle();
  handOver([{ id: `code:${plain(BONUS_CODE.code)}`, coins: BONUS_CODE.coins }]);
  await persist();
  changed();
  return { ok: true, coins: BONUS_CODE.coins, names };
}

/** What the customer owns: the entitlement, and coin packs not handed over yet. */
function readCustomer(info) {
  if (!info) return;
  const bought = !!info.entitlements?.active?.[REVENUECAT.noAdsEntitlement] || (info.allPurchasedProductIdentifiers || []).includes(NO_ADS_PRODUCT);
  // Pro: the entitlement, or the subscription itself should it not be attached to one in RevenueCat
  const ent = info.entitlements?.active?.[REVENUECAT.proEntitlement];
  const running = !!ent || (info.activeSubscriptions || []).some((id) => String(id).split(":")[0] === PRO.product);
  const until = Date.parse(ent?.expirationDate || info.latestExpirationDate || "") || null;
  if (bought !== owned || running !== sub || (running && (until !== store.until || (ent && ent.willRenew !== store.renews)))) {
    owned = bought;
    sub = running;
    Object.assign(store, { until: running ? until : null, renews: ent ? ent.willRenew !== false : true, manage: info.managementURL || null });
    settle();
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
      // (Google sells subscriptions apart from the rest: two questions. One that fails leaves the other's products)
      const ask = (ids, category) => P.getProducts(ids, P.PRODUCT_CATEGORY?.[category] || category);
      const lists = await Promise.allSettled([ask([NO_ADS_PRODUCT, ...COIN_PACKS.map((p) => p.id)], "NON_SUBSCRIPTION"), ask([PRO.product], "SUBSCRIPTION")]);
      if (lists.every((l) => l.status === "rejected")) throw lists[0].reason;
      store.products = Object.fromEntries(lists.flatMap((l) => l.value || []).map((p) => [String(p.identifier).split(":")[0], p]));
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
 * Buy Pro, "remove ads" or a coin pack.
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
    track("purchase", { currency: product.currencyCode || "USD", value: Number(product.price) || 0, item: productId });
    // (a payment still to be approved, by a parent for example: it arrives by itself later)
    if (productId === PRO.product && !sub) return { ok: false, message: "The store is still confirming the payment. Pro switches on by itself as soon as it is through." };
    return { ok: true };
  } catch (e) {
    if (e?.userCancelled) return { ok: false, cancelled: true };
    return { ok: false, message: e?.message || "The purchase didn't go through. You haven't been charged." };
  } finally {
    store.busy = null;
    changed();
  }
}

/** The app is back in front: a subscription may have been renewed, cancelled or run out meanwhile. */
export async function refreshCustomer() {
  if (!sdk) return;
  try {
    readCustomer(await sdk.getCustomerInfo());
  } catch (e) {
    // (offline: what is remembered goes on counting)
  }
}

/** Pro or "Remove ads" bought before, on this account. @returns { ok, noAds, pro, message? } */
export async function restore() {
  if (!sdk) return { ok: false, message: "The store isn't available right now." };
  try {
    readCustomer(await sdk.restorePurchases());
    return { ok: true, noAds: owned || sub, pro: sub };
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
