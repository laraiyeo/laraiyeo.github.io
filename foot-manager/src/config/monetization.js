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
 *  4. Pro: an auto-renewing monthly subscription with the id below ($9.99), in
 *     App Store Connect / Google Play and in RevenueCat, attached to the
 *     entitlement "pro".
 *  5. Google Analytics: see ANALYTICS at the end of this file.
 */
export const ADS = {
  /** A full-screen ad after this many finished games (career and Ultimate Team). */
  gamesPerAd: 3,
  interstitial: { ios: "ca-app-pub-5617473101887750/9367851291", android: "ca-app-pub-5617473101887750/3603700369" },
};

export const REVENUECAT = {
  apiKey: { ios: "appl_rZnJTIcyDPXTutfEmOhwcUeqHXn", android: "goog_FpNHMwNJztnlfEbmhLeahGxoutW" },
  /** The entitlement that switches ads off. */
  noAdsEntitlement: "no_ads",
  /** The entitlement of the Pro subscription. */
  proEntitlement: "pro",
};

export const NO_ADS_PRODUCT = "remove_ads";

/**
 * Pro, a monthly subscription: developer mode, weekly coins, no ads and every
 * country and nation. The price shown is always the store's own; `price` is
 * only the label for when the store can't be reached.
 */
export const PRO = { product: "sfm_pro_monthly", price: "$9.99", weeklyCoins: 50000 };

/** Terms and privacy policy (the stores want both beside a subscription). */
export const LEGAL = { terms: "https://sportsheart.ca/legal.html#terms", privacy: "https://sportsheart.ca/legal.html#privacy" };

/** Settings → Enter a code: gives Pro on this device, and pays the coins once. */
export const BONUS_CODE = { code: "SportsHeart", coins: 50000 };

/** Coin packs: the store product, and the coins it pays. The main way to get coins: careers pay a few (utils/coinRewards.js). */
export const COIN_PACKS = [
  { id: "coins_10000", coins: 10000, name: "Pouch of coins" },
  { id: "coins_30000", coins: 30000, name: "Bag of coins", tag: "+20% value" },
  { id: "coins_75000", coins: 75000, name: "Chest of coins", tag: "+50% value" },
  { id: "coins_200000", coins: 200000, name: "Vault of coins", tag: "Best value" },
];

/**
 * Google Analytics 4 (services/analytics.js). Left blank, nothing is sent.
 *
 * To switch it on:
 *  1. analytics.google.com → Admin → Create → Property (or use one you have),
 *     then Data streams → Add stream → Web, with any address of yours and a name
 *     such as "Football Manager app". Turn "Enhanced measurement" off. Make a
 *     stream of its own: not the website's, or its visitors and the players mix.
 *  2. Copy the stream's "Measurement ID" (G-…) into measurementId.
 *  3. In the same stream: Measurement Protocol API secrets → Create, and copy
 *     the value into apiSecret. (It only lets somebody send events to this
 *     stream. It is in the app, so it isn't really a secret: if odd numbers turn
 *     up, delete it there and make a new one.)
 *  4. Admin → Data collection: leave Google signals and ads personalisation off.
 * Both are plain text in the app, so an over-the-air update is enough.
 */
export const ANALYTICS = { measurementId: "G-T78SWK957M", apiSecret: "_UkFEINSQC-ajhkVCcO7Qw" };
