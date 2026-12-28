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

// (as in imageCache.js: which cached picture a badge is, and whether an address is on the device)
export function logoKey(name, url) {
  let n = 5381;
  for (const c of String(url || "")) n = ((n * 33) ^ c.charCodeAt(0)) >>> 0;
  return `team_${String(name || "").replace(/[^A-Za-z0-9]+/g, "_")}_${n.toString(36)}`;
}
export const isLocalUri = (u) => /^(file|content|data|blob|ph|assets-library):/i.test(String(u || ""));
