
/**
 * ads.web.js
 *
 * Web implementation: Google Mobile Ads is not supported.
 * All ad operations are safely disabled.
 */

export const adUnitId = () => null;

export function initAds() {
  return Promise.resolve(false);
}

export async function noteGameFinished() {
  return 0;
}

export async function showAdIfDue() {
  return false;
}
