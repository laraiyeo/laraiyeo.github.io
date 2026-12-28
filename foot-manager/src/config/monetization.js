/**
 * monetization.js — the identifiers for ads and purchases.
 *
 * Everything left blank keeps the app working: without ad units of your own,
 * Google's public TEST ads are shown; without a RevenueCat key the store says
 * it isn't available yet and nothing can be bought.
 *
 * To go live:
 *  1. AdMob: create the app (iOS and Android) and one interstitial ad unit for
 *     each. Put the ad unit ids below, and the two APP ids (they have a "~") in
 *     app.json → plugins → "react-native-google-mobile-ads". Then make a new
 *     build: the app ids are part of the native app.
 *  2. RevenueCat: create the project, connect App Store Connect / Google Play,
 *     and paste the PUBLIC app-specific keys (appl_…, goog_…) below. They are
 *     meant to be in the app; never put a secret key (sk_…) here.
 *  3. Create the products with the ids below in the stores and in RevenueCat
 *     (coin packs: consumable; remove ads: non-consumable, attached to the
 *     entitlement named below).
 */
export const ADS = {
  /** A full-screen ad after this many finished games (career and Ultimate Team). */
  gamesPerAd: 3,
  interstitial: { ios: "ca-app-pub-5617473101887750/9367851291", android: "ca-app-pub-5617473101887750/3603700369" },
};

export const REVENUECAT = {
  apiKey: { ios: "appl_rZnJTIcyDPXTutfEmOhwcUeqHXn", android: "" },
  /** The entitlement that switches ads off. */
  noAdsEntitlement: "no_ads",
};

export const NO_ADS_PRODUCT = "remove_ads";

/** Settings → Enter a code: switches ads off and pays the coins, once per device. */
export const BONUS_CODE = { code: "SportsHeart", coins: 50000 };

/** Coin packs: the store product, and the coins it pays. */
export const COIN_PACKS = [
  { id: "coins_10000", coins: 10000, name: "Pouch of coins" },
  { id: "coins_30000", coins: 30000, name: "Bag of coins", tag: "+20% value" },
  { id: "coins_75000", coins: 75000, name: "Chest of coins", tag: "+50% value" },
  { id: "coins_200000", coins: 200000, name: "Vault of coins", tag: "Best value" },
];
