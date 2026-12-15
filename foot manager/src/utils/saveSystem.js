// Save/Load game persistence using AsyncStorage.
//
// Saves are LZ-compressed (≈10× smaller) and split into chunks so no single
// AsyncStorage row exceeds Android's ~2 MB cursor-window limit and the web
// build stays well inside the localStorage quota.
//
// The JSON is compressed in independent segments: lz-string keeps its
// dictionary in a plain object, and Hermes throws "Property storage exceeds
// 196607 properties" once a single compression run builds a dictionary that
// large. Small segments keep every dictionary far below that limit.
// Legacy uncompressed (3.0) and single-stream compressed (4.0) saves still load.
import AsyncStorage from "@react-native-async-storage/async-storage";
import LZString from "lz-string";

const SAVE_KEY = "football_manager_save";
const SAVE_SLOTS_KEY = "football_manager_slots";
const SEGMENT_CHARS = 60000; // JSON characters per compression segment
const SAVE_VERSION = "5.0";

const chunkKey = (i) => `${SAVE_KEY}_chunk_${i}`;

// Runtime-only fields that must never be persisted
const TRANSIENT_KEYS = ["liveMatch"];

/** @returns {string[]} independently compressed segments */
export const serializeState = (state) => {
  const clean = { ...state };
  TRANSIENT_KEYS.forEach((k) => delete clean[k]);
  const json = JSON.stringify({ ...clean, savedAt: new Date().toISOString(), version: SAVE_VERSION });
  const segments = [];
  for (let i = 0; i < json.length; i += SEGMENT_CHARS) {
    segments.push(LZString.compressToUTF16(json.slice(i, i + SEGMENT_CHARS)));
  }
  return segments;
};

const nextTick = () => new Promise((r) => setTimeout(r, 0));
// Compressed segments from the last save, keyed by their JSON text: a segment
// whose text hasn't changed since is reused instead of compressed again.
let segmentCache = new Map();

/**
 * Same output as serializeState, but compresses one segment at a time and
 * yields to the UI between segments (≈30 ms of work each instead of one
 * ~0.9 s freeze), reusing segments that haven't changed since the last save.
 */
export const serializeStateAsync = async (state) => {
  const clean = { ...state };
  TRANSIENT_KEYS.forEach((k) => delete clean[k]);
  const json = JSON.stringify({ ...clean, savedAt: new Date().toISOString(), version: SAVE_VERSION });
  await nextTick();
  const segments = [];
  const nextCache = new Map();
  for (let i = 0; i < json.length; i += SEGMENT_CHARS) {
    const piece = json.slice(i, i + SEGMENT_CHARS);
    let packed = segmentCache.get(piece);
    if (packed === undefined) {
      packed = LZString.compressToUTF16(piece);
      await nextTick();
    }
    nextCache.set(piece, packed);
    segments.push(packed);
  }
  segmentCache = nextCache;
  return segments;
};

/** Accepts the segment array (5.0) or one compressed string (4.0). */
export const deserializeState = (compressed) => {
  const parts = Array.isArray(compressed) ? compressed : [compressed];
  let json = "";
  for (const p of parts) {
    const piece = LZString.decompressFromUTF16(p);
    if (piece == null) return null;
    json += piece;
  }
  return json ? JSON.parse(json) : null;
};

let previousChunkCount = 0;

export const saveGame = async (state, slotName = "Auto Save") => {
  try {
    const chunks = await serializeStateAsync(state);
    const pairs = chunks.map((c, i) => [chunkKey(i), c]);
    const manifest = {
      version: SAVE_VERSION,
      compressed: true,
      segmented: true,
      chunks: chunks.length,
      savedAt: new Date().toISOString(),
      slotName,
    };
    await AsyncStorage.multiSet([...pairs, [SAVE_KEY, JSON.stringify(manifest)]]);
    // Remove stale chunks from a previously larger save
    const stale = [];
    for (let i = chunks.length; i < Math.max(previousChunkCount, chunks.length + 4); i++) {
      stale.push(chunkKey(i));
    }
    if (stale.length) await AsyncStorage.multiRemove(stale).catch(() => {});
    previousChunkCount = chunks.length;

    const slots = await getSaveSlots();
    const slotInfo = {
      name: slotName,
      season: state.currentSeason,
      week: state.currentWeek,
      savedAt: manifest.savedAt,
      teamName: state.teams.find((t) => t.id === state.playerTeam)?.name || "Unknown",
    };
    const idx = slots.findIndex((s) => s.name === slotName);
    if (idx >= 0) slots[idx] = slotInfo;
    else slots.push(slotInfo);
    await AsyncStorage.setItem(SAVE_SLOTS_KEY, JSON.stringify(slots));
    return true;
  } catch (error) {
    console.error("Failed to save game:", error);
    return false;
  }
};

export const loadGame = async () => {
  try {
    const raw = await AsyncStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const head = JSON.parse(raw);
    if (!head?.compressed) return head; // legacy uncompressed save
    const keys = Array.from({ length: head.chunks }, (_, i) => chunkKey(i));
    const values = await AsyncStorage.multiGet(keys);
    if (values.some(([, v]) => v == null)) {
      console.error("Save is missing chunks — ignoring corrupt save");
      return null;
    }
    previousChunkCount = head.chunks;
    const parts = values.map(([, v]) => v);
    return deserializeState(head.segmented ? parts : parts.join(""));
  } catch (error) {
    console.error("Failed to load game:", error);
    return null;
  }
};

export const getSaveSlots = async () => {
  try {
    const slots = await AsyncStorage.getItem(SAVE_SLOTS_KEY);
    return slots ? JSON.parse(slots) : [];
  } catch {
    return [];
  }
};

export const deleteSave = async () => {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const ours = keys.filter((k) => k.startsWith(SAVE_KEY) || k === SAVE_SLOTS_KEY);
    await AsyncStorage.multiRemove(ours);
    previousChunkCount = 0;
    return true;
  } catch (error) {
    console.error("Failed to delete save:", error);
    return false;
  }
};

export const hasSave = async () => {
  try {
    return (await AsyncStorage.getItem(SAVE_KEY)) !== null;
  } catch {
    return false;
  }
};

export const autoSave = async (state) => saveGame(state, "Auto Save");
