/**
 * ads.web.js
 *
 * Web implementation: Google Mobile Ads is not supported.
 * All ad operations are safely disabled.
 */
import { track } from "./analytics";

export const adUnitId = () => null;

export function initAds() {
  return Promise.resolve(false);
}

/** kind: "career" | "tournament" | "ultimate"; none given: a player career's match. */
export async function noteGameFinished(kind = "player") {
  track("match_finished", { kind });
  return 0;
}

export async function showAdIfDue() {
  return false;
}

export const adsStatus = () => ({ state: "missing", unit: null, games: 0, every: 0, consent: null, error: null });
export const useAds = adsStatus;
export const checkAds = async () => ({ ok: false, message: "Google's ads aren't in the browser version." });
export const showTestAd = checkAds;
