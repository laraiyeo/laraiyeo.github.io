/**
 * imageCache.web.js
 *
 * Web variant of imageCache. Browsers cache images themselves, so remote
 * URLs are returned directly. Player faces from cdn.sofifa.net are rejected
 * (the CDN only accepts a sofifa.com Referer, which browsers cannot send),
 * so for those we return null and the UI renders a generated face instead.
 */

const BLOCKED_HOSTS = ["cdn.sofifa.net"];

const isBlocked = (url) => BLOCKED_HOSTS.some((h) => (url || "").includes(h));

export function getCachedFaceUri(faceUrl, playerId, onCached) {
  if (!faceUrl || isBlocked(faceUrl)) return null;
  return faceUrl;
}

export function getCachedFaceUriSync(faceUrl) {
  if (!faceUrl || isBlocked(faceUrl)) return null;
  return faceUrl;
}

export async function prefetchFaces() {}

export async function getCacheSize() {
  return 0;
}

export async function clearFaceCache() {}
