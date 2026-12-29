/**
 * adsHelp.js — the state of the ads and Google's error codes in plain words
 * (Settings → Ads check). No native code: used on the web and in tests too.
 */
export const plainCode = (e) => String(e?.code || "unknown").replace(/^googleMobileAds\//, "");

/** What an error from Google's ads means, and what to do about it. */
export function adErrorText({ code, message } = {}) {
  const m = String(message || "");
  if (/account not approved/i.test(m)) return "Google hasn't approved the AdMob account yet. Look in AdMob for a message about the review or missing payment details.";
  if (/app.{0,20}not (yet )?(approved|ready)|not ready for (ad )?serving/i.test(m)) return "Google hasn't approved this app for ads yet. In AdMob: Apps → this app → App settings, and link it to its store listing.";
  if (/publisher data not found/i.test(m)) return "Google doesn't know this app or ad unit yet. New ones can take from an hour to a few days, and the app id must be the one the ad unit belongs to.";
  if (/ad unit doesn'?t match|format/i.test(m) && code === "invalid-request") return "The ad unit isn't an interstitial (full-screen) one, or belongs to another app.";
  return (
    {
      "no-fill": "The request reached Google, but it had no ad to give. This is normal for a new app or ad unit, while the app isn't linked to a store listing or approved in AdMob, and now and then afterwards.",
      "mediation-no-fill": "The request reached Google, but none of its partners had an ad to give.",
      "network-error": "No connection to Google's ad server. An ad blocker, a private DNS or a VPN can cause this too.",
      timeout: "Google's ad server took too long to answer.",
      "server-error": "Google's ad server had a fault. It is tried again later.",
      "invalid-request": "Google refused the request: usually a wrong ad unit id, or an ad unit of another app.",
      "invalid-argument": "Google refused the request: usually a wrong ad unit id.",
      "app-id-missing": "The app was built without its AdMob app id (app.json). It needs a new build.",
      "application-identifier-missing": "The app was built without its AdMob app id (app.json). It needs a new build.",
      "internal-error": "Something went wrong inside Google's ads. On a new ad unit this can also mean it isn't active yet.",
      "ad-already-used": "This ad had already been shown. The next one is loaded.",
      "nil-vc": "The app had no screen to put the ad on at that moment.",
      "not-ready": "The ad wasn't ready any more. The next one is loaded.",
    }[code] || "An error Google gives no more detail on."
  );
}

/** Title and text for each state of adsStatus(). */
export function adsStateText(s) {
  switch (s?.state) {
    case "missing":
      return { title: "Not in this version of the app", text: "Google's ads are a native part of the app. They aren't in Expo Go, in a browser, or in a build made before they were added: make a new build and install it." };
    case "off":
      return { title: "Switched off", text: s.why === "pro" ? "Pro has no ads. That goes for the SportsHeart code too: on this phone you will never see one while playing." : "\"Remove ads\" was bought here." };
    case "consent":
      return { title: "Waiting for consent", text: "The law asks for a yes or no to ads here, and the form hasn't been answered or couldn't be shown. Nothing may be loaded before that." };
    case "loading":
      return { title: "Loading an ad", text: "Google has been asked for one." };
    case "ready":
      return { title: "Ready", text: `An ad is loaded. It is shown after every ${s.every} finished matches, when you leave the full-time screen.` };
    case "showing":
      return { title: "On screen", text: "" };
    case "error":
      return { title: "No ad", text: adErrorText(s.error) };
    default:
      return { title: "Not started yet", text: "Ads start a few seconds after the app opens." };
  }
}
