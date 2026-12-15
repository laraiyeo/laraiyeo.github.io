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

// ── Save holds ──
// A save in progress takes the JS thread in short slices; during a live match
// those slices show up as stutter, so the match screen holds saves until the
// final whistle (and the app going to the background flushes regardless).
let holds = 0;
let releaseWaiters = [];
export const holdSaves = () => {
  holds++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds = Math.max(0, holds - 1);
    if (!holds) {
      const w = releaseWaiters;
      releaseWaiters = [];
      w.forEach((r) => r());
    }
  };
};
let flushing = false;
/** App going to the background: held saves must run now (and until active again). */
export const setSavesUrgent = (urgent) => {
  flushing = !!urgent;
  if (flushing) {
    const w = releaseWaiters;
    releaseWaiters = [];
    w.forEach((r) => r());
  }
};
const waitForRelease = () => (holds && !flushing ? new Promise((r) => releaseWaiters.push(r)) : null);
const yieldSlice = async () => {
  await nextTick();
  const w = waitForRelease();
  if (w) await w;
};

// ── Incremental serialisation ──
// The JSON document is produced as a sequence of text pieces that follow the
// state's structure: one per club shell, per group of players, per group of
// fixtures, per entry of the bigger objects, and groups of the small top-level
// fields. A piece whose source objects are the very same references as at the
// last save (reducers never mutate, so same reference = same content) reuses
// its compressed segments: it is neither stringified nor compressed again.
// Concatenating the decompressed segments still gives one JSON document, so
// the stored format (5.0) and loading are unchanged.
const PLAYERS_PER_PIECE = 6;
const MATCHES_PER_PIECE = 40;
const SMALL_GROUP_CHARS = 30000;
// Top-level values that are split into pieces
const SPLIT_ARRAYS = { teams: 1, euroTeams: 1, matches: MATCHES_PER_PIECE };
const SPLIT_OBJECTS = ["world"];
let pieceCache = new Map(); // piece id -> { refs, text-prefix, packed[] }
let keyChars = new Map(); // top-level key -> JSON length last time it was written

const sameRefs = (a, b) => {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const J = (v) => {
  const t = JSON.stringify(v);
  return t === undefined ? "null" : t;
};
const isSquad = (t) => t && typeof t === "object" && !Array.isArray(t) && Array.isArray(t.players);

/** Pieces for one value: [{ id, refs, make }] interleaved with structural text. */
function planValue(out, id, v) {
  if (Array.isArray(v) && SPLIT_ARRAYS[id]) {
    out.push("[");
    const n = SPLIT_ARRAYS[id];
    for (let i = 0; i < v.length; i += n) {
      if (i) out.push(",");
      if (n === 1 && isSquad(v[i])) planSquad(out, `${id}[${i}]`, v[i]);
      else {
        const items = v.slice(i, i + n);
        out.push({ id: `${id}[${i}]`, refs: items, make: () => items.map(J).join(",") });
      }
    }
    out.push("]");
    return;
  }
  if (v && typeof v === "object" && !Array.isArray(v) && SPLIT_OBJECTS.includes(id)) {
    out.push("{");
    Object.keys(v)
      .filter((k) => v[k] !== undefined && typeof v[k] !== "function")
      .forEach((k, i) => {
        out.push(`${i ? "," : ""}${J(k)}:`);
        if (isSquad(v[k])) planSquad(out, `${id}.${k}`, v[k]);
        else out.push({ id: `${id}.${k}`, refs: [v[k]], make: () => J(v[k]) });
      });
    out.push("}");
    return;
  }
  out.push({ id, refs: [v], make: () => J(v) });
}

/** A club: its fields first, then its players in groups. */
function planSquad(out, id, team) {
  const shellKeys = Object.keys(team).filter((k) => k !== "players" && team[k] !== undefined && typeof team[k] !== "function");
  const shellRefs = [shellKeys.join("|"), ...shellKeys.map((k) => team[k])];
  out.push({
    id: `${id}#shell`,
    refs: shellRefs,
    make: () => {
      const body = shellKeys.map((k) => `${J(k)}:${J(team[k])}`).join(",");
      return `{${body}${body ? "," : ""}"players":[`;
    },
  });
  const ps = team.players;
  for (let i = 0; i < ps.length; i += PLAYERS_PER_PIECE) {
    const items = ps.slice(i, i + PLAYERS_PER_PIECE);
    const lead = i ? "," : "";
    out.push({ id: `${id}#p${i}`, refs: items, make: () => lead + items.map(J).join(",") });
  }
  out.push("]}");
}

/**
 * Plan the whole document: small top-level fields grouped first, then the
 * split ones. Structural text between pieces becomes the next piece's prefix.
 */
function planState(clean) {
  const out = [];
  const keys = Object.keys(clean).filter((k) => clean[k] !== undefined && typeof clean[k] !== "function");
  const big = keys.filter((k) => SPLIT_ARRAYS[k] || SPLIT_OBJECTS.includes(k) || (keyChars.get(k) || 0) > SMALL_GROUP_CHARS);
  const small = keys.filter((k) => !big.includes(k));
  let first = true;
  const lead = () => {
    const t = first ? "{" : ",";
    first = false;
    return t;
  };
  // Small fields in groups of about SMALL_GROUP_CHARS (sizes from the last save)
  let group = [];
  let size = 0;
  const flush = () => {
    if (!group.length) return;
    const ks = group;
    out.push(lead());
    out.push({
      id: `small:${ks.join(",")}`,
      refs: ks.map((k) => clean[k]),
      make: () => ks.map((k) => `${J(k)}:${J(clean[k])}`).join(","),
      keys: ks,
    });
    group = [];
    size = 0;
  };
  for (const k of small) {
    group.push(k);
    size += keyChars.get(k) || 2000;
    if (size >= SMALL_GROUP_CHARS) flush();
  }
  flush();
  for (const k of big) {
    out.push(`${lead()}${J(k)}:`);
    const start = out.length;
    planValue(out, k, clean[k]);
    for (let i = start; i < out.length; i++) if (typeof out[i] === "object") out[i].key = k;
  }
  return out;
}

/**
 * Same document as serializeState, built incrementally: unchanged pieces reuse
 * their compressed segments, and the work yields to the UI between segments
 * (and waits while saves are held, e.g. during a live match).
 */
export const serializeStateAsync = async (state) => {
  const clean = { ...state };
  TRANSIENT_KEYS.forEach((k) => delete clean[k]);
  const plan = planState(clean);
  const segments = [];
  const nextCache = new Map();
  const nextChars = new Map();
  let prefix = "";
  let work = 0;
  for (const item of plan) {
    if (typeof item === "string") {
      prefix += item;
      continue;
    }
    const hit = pieceCache.get(item.id);
    let entry;
    if (hit && hit.prefix === prefix && sameRefs(hit.refs, item.refs)) {
      entry = hit;
    } else {
      const text = prefix + item.make();
      const packed = [];
      for (let i = 0; i < text.length; i += SEGMENT_CHARS) {
        packed.push(LZString.compressToUTF16(text.slice(i, i + SEGMENT_CHARS)));
        work += Math.min(SEGMENT_CHARS, text.length - i);
        // yield after roughly a segment's worth of work
        if (work >= SEGMENT_CHARS / 2) {
          work = 0;
          await yieldSlice();
        }
      }
      entry = { refs: item.refs, prefix, packed, chars: text.length };
    }
    nextCache.set(item.id, entry);
    if (item.keys) item.keys.forEach((k) => nextChars.set(k, Math.round(entry.chars / item.keys.length)));
    else if (item.key) nextChars.set(item.key, (nextChars.get(item.key) || 0) + entry.chars);
    segments.push(...entry.packed);
    prefix = "";
  }
  // Closing text and the save stamp change every time: their own small segment
  segments.push(LZString.compressToUTF16(`${prefix},"savedAt":${J(new Date().toISOString())},"version":${J(SAVE_VERSION)}}`));
  pieceCache = nextCache;
  // A small field that has grown is split out next time (and vice versa)
  keyChars = new Map([...keyChars, ...nextChars]);
  return segments;
};

/** Forget cached pieces (after a failed write or when the save is deleted). */
export const resetSaveCache = () => {
  pieceCache = new Map();
  lastWritten = [];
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
// Chunk text as last written to storage (index -> string): unchanged rows are
// not written again.
let lastWritten = [];

export const saveGame = async (state, slotName = "Auto Save") => {
  try {
    const chunks = await serializeStateAsync(state);
    const pairs = [];
    chunks.forEach((c, i) => {
      if (lastWritten[i] !== c) pairs.push([chunkKey(i), c]);
    });
    const manifest = {
      version: SAVE_VERSION,
      compressed: true,
      segmented: true,
      chunks: chunks.length,
      savedAt: new Date().toISOString(),
      slotName,
    };
    try {
      await AsyncStorage.multiSet([...pairs, [SAVE_KEY, JSON.stringify(manifest)]]);
    } catch (e) {
      // Unknown what landed: write every row next time
      lastWritten = [];
      throw e;
    }
    lastWritten = chunks;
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
    lastWritten = head.segmented ? parts.slice() : [];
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
    resetSaveCache();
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
