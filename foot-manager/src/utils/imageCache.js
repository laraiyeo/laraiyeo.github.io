/**
 * imageCache.js
 *
 * Persistent image cache for player face URLs.
 * Downloads PNG images from cdn.sofifa.net and stores them locally
 * under <documentDirectory>/player_faces/<playerId>.png.
 *
 * On subsequent requests the local file is used — no network needed.
 *
 * NOTE: cdn.sofifa.net returns HTTP 403 for requests without a browser-like
 * User-Agent / Referer. Every download therefore sends those headers, and
 * falls back through a list of known-good CDN variants before giving up.
 */

import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

const CACHE_DIR = `${FileSystem.documentDirectory}player_faces/`;

// Headers required by the SofaScore/FIFA CDN. Without these the CDN replies 403.
const CDN_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Referer: "https://sofifa.com/",
  Accept: "image/avif,image/webp,image/png,image/*,*/*;q=0.8",
};

/**
 * Build the ordered list of candidate URLs for a player face.
 * The DB stores a single URL (…/26_120.png); older FIFA editions and the
 * smaller 60px variant are used as fallbacks when the primary 404s.
 */
function buildFaceCandidates(faceUrl) {
  if (!faceUrl) return [];
  const candidates = [faceUrl];
  const m = faceUrl.match(/^(.*\/)(\d{2})_(\d+)\.png$/);
  if (m) {
    const [, prefix, edition, size] = m;
    const ed = parseInt(edition, 10);
    // Same edition, smaller size (cheaper + almost always present)
    if (size !== "60") candidates.push(`${prefix}${edition}_60.png`);
    // Previous editions
    for (let e = ed - 1; e >= 22; e--) {
      candidates.push(`${prefix}${String(e).padStart(2, "0")}_120.png`);
    }
  }
  return candidates;
}

// Images already on the device (a picked club logo, a data/blob URI) are
// shown as they are: nothing to download, and copying them through
// downloadAsync reports a non-200 status even when the copy succeeds.
export const isLocalUri = (u) => /^(file|content|data|blob|ph|assets-library):/i.test(String(u || ""));

/**
 * File name for a club's logo. Letters and digits only (a "/" in a name, as in
 * Bodø/Glimt, would point into a folder that isn't there), and the address is
 * part of it: clubs in two countries can share a name, and a badge can change.
 */
export function logoKey(name, url) {
  let n = 5381;
  for (const c of String(url || "")) n = ((n * 33) ^ c.charCodeAt(0)) >>> 0;
  return `team_${String(name || "").replace(/[^A-Za-z0-9]+/g, "_")}_${n.toString(36)}`;
}

// In-memory map: playerId → localUri  (avoids repeated filesystem checks)
const memCache = new Map();

// Track in-flight downloads so we don't duplicate
const inFlight = new Map();

let dirReady = false;

async function ensureDir() {
  if (dirReady) return;
  const info = await FileSystem.getInfoAsync(CACHE_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
  }
  dirReady = true;
}

/**
 * Return a local file URI for a player's face image.
 *
 * - If already in memory cache → returns immediately.
 * - If on disk → returns immediately.
 * - If not cached → starts an async download, returns `null` for now.
 *   Once the download finishes, calls `onCached(localUri)` so the caller
 *   can re-render with the local image.
 *
 * @param {string} faceUrl   – Remote CDN URL (e.g. https://cdn.sofifa.net/…)
 * @param {string|number} playerId – Unique player id (used as filename)
 * @param {function} [onCached] – Called once download completes with localUri
 * @returns {string|null}     – Local URI if cached, null if download started
 */
export function getCachedFaceUri(faceUrl, playerId, onCached) {
  if (!faceUrl) return null;
  if (isLocalUri(faceUrl)) return faceUrl;
  if (!playerId) return null;

  const key = String(playerId);

  // 1. Memory hit
  if (memCache.has(key)) return memCache.get(key);

  // 2. Start disk check + possible download (fire-and-forget)
  if (!inFlight.has(key)) {
    const promise = (async () => {
      try {
        await ensureDir();
        const localPath = `${CACHE_DIR}${key}.png`;
        const info = await FileSystem.getInfoAsync(localPath);

        if (info.exists) {
          // Already on disk
          memCache.set(key, localPath);
          return localPath;
        }

        // Download (with CDN headers + fallback URLs)
        const candidates = buildFaceCandidates(faceUrl);
        for (const url of candidates) {
          try {
            const result = await FileSystem.downloadAsync(url, localPath, {
              headers: CDN_HEADERS,
            });
            if (result.status === 200) {
              memCache.set(key, localPath);
              return localPath;
            }
          } catch {
            // try next candidate
          }
        }
        // All candidates failed — don't cache
        return null;
      } catch {
        return null;
      } finally {
        inFlight.delete(key);
      }
    })();

    inFlight.set(key, promise);
  }

  // When the download finishes, notify the caller
  inFlight.get(key).then((localUri) => {
    if (localUri && onCached) onCached(localUri);
  });

  return null; // not ready yet
}

/**
 * Synchronous check: returns cached URI if already in memory, null otherwise.
 * Use this to initialize state so cached images render immediately without flashing initials.
 */
export function getCachedFaceUriSync(faceUrl, playerId) {
  if (!faceUrl) return null;
  if (isLocalUri(faceUrl)) return faceUrl;
  if (!playerId) return null;
  return memCache.get(String(playerId)) || null;
}

/**
 * Pre-cache a batch of player face URLs in the background.
 * Useful for pre-loading a squad's faces on team selection.
 *
 * @param {Array<{faceUrl: string, playerId: string|number}>} players
 */
export async function prefetchFaces(players) {
  await ensureDir();
  const tasks = players
    .filter((p) => p.faceUrl && p.playerId)
    .slice(0, 30) // cap to avoid hammering the CDN
    .map(async ({ faceUrl, playerId }) => {
      const key = String(playerId);
      if (memCache.has(key)) return;
      const localPath = `${CACHE_DIR}${key}.png`;
      const info = await FileSystem.getInfoAsync(localPath);
      if (info.exists) {
        memCache.set(key, localPath);
        return;
      }
      try {
        const candidates = buildFaceCandidates(faceUrl);
        for (const url of candidates) {
          try {
            const result = await FileSystem.downloadAsync(url, localPath, {
              headers: CDN_HEADERS,
            });
            if (result.status === 200) {
              memCache.set(key, localPath);
              return;
            }
          } catch {
            // try next candidate
          }
        }
      } catch {
        // ignore individual failures
      }
    });
  await Promise.allSettled(tasks);
}

/**
 * Get how many faces are currently cached on disk.
 */
export async function getCacheSize() {
  try {
    await ensureDir();
    const files = await FileSystem.readDirectoryAsync(CACHE_DIR);
    return files.length;
  } catch {
    return 0;
  }
}

/**
 * Clear all cached face images.
 */
export async function clearFaceCache() {
  try {
    await ensureDir();
    await FileSystem.deleteAsync(CACHE_DIR, { idempotent: true });
    memCache.clear();
    dirReady = false;
  } catch {
    // ignore
  }
}
