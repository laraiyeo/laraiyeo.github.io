/**
 * sorting.js — shared sort semantics for every sortable list in the app.
 *
 * A sort is { key, dir } with dir "asc" | "desc".
 *  - Tapping the active key flips the direction.
 *  - Tapping another key selects it in that key's natural direction
 *    (names A→Z, ratings/money high→low, age young→old …).
 *
 * Pure (no React): the hook and the chip UI live in components/SortControl.js.
 * Tested in _tests/sorting.js.
 */

export const ASC = "asc";
export const DESC = "desc";

/** Natural direction for common keys, used when a spec doesn't give one. */
export const DEFAULT_DIRS = {
  name: ASC,
  club: ASC,
  team: ASC,
  nation: ASC,
  nationality: ASC,
  position: ASC,
  pos: ASC,
  age: ASC,
  contract: ASC,
  level: ASC,
  date: DESC,
  latest: DESC,
  overall: DESC,
  ovr: DESC,
  potential: DESC,
  pot: DESC,
  growth: DESC,
  value: DESC,
  fee: DESC,
  wage: DESC,
  fitness: DESC,
  form: DESC,
  rating: DESC,
};

export const isDir = (d) => d === ASC || d === DESC;
export const flipDir = (d) => (d === ASC ? DESC : ASC);

const keyOf = (o) => (o == null ? null : o.key ?? o.id ?? o.value);

/**
 * Natural direction of `key`. `specs` may be a map { key: { dir } | fn } or
 * an option list [{ key|id|value, dir }].
 */
export function naturalDir(key, specs, fallback = DESC) {
  let spec = null;
  if (Array.isArray(specs)) spec = specs.find((o) => keyOf(o) === key) || null;
  else if (specs && typeof specs === "object") spec = specs[key] || null;
  if (spec && typeof spec === "object" && isDir(spec.dir)) return spec.dir;
  if (Object.prototype.hasOwnProperty.call(DEFAULT_DIRS, key)) return DEFAULT_DIRS[key];
  return fallback;
}

/** The sort after tapping `key`: flip when already active, else the key's natural direction. */
export function nextSort(current, key, specs) {
  if (current && current.key === key) return { key, dir: flipDir(isDir(current.dir) ? current.dir : naturalDir(key, specs)) };
  return { key, dir: naturalDir(key, specs) };
}

/**
 * Read a stored sort preference, tolerating old shapes: a bare key string
 * (pre-direction saves), { key, dir }, junk or nothing. Unknown keys fall
 * back to the default.
 */
export function normalizeSort(value, { defaultKey, defaultDir, specs, keys } = {}) {
  const valid = (k) => k != null && (!keys || keys.includes(k));
  let key = typeof value === "string" ? value : value && typeof value === "object" ? value.key : null;
  if (!valid(key)) key = defaultKey;
  let dir = value && typeof value === "object" && isDir(value.dir) && key === value.key ? value.dir : null;
  if (!dir) dir = key === defaultKey && isDir(defaultDir) ? defaultDir : naturalDir(key, specs);
  return { key, dir };
}

const blank = (v) => v == null || (typeof v === "number" && Number.isNaN(v)) || v === "";

/** Ascending comparison of two plain values: numbers numerically, strings A→Z (case/accents ignored). */
export function compareValues(a, b) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" || typeof b === "boolean") return Number(a) - Number(b);
  if (typeof a === "string" || typeof b === "string") return String(a).localeCompare(String(b), undefined, { sensitivity: "base", numeric: true });
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A copy of `list` sorted by accessor `key` in `dir`.
 * accessors: { [key]: (item) => value  |  { get: (item) => value, dir?, then?: (a, b) => number } }
 *   - `then` breaks ties the same way whichever direction is chosen (e.g.
 *     "then best OVR first"), so flipping only reverses the primary order.
 *   - Remaining ties keep their incoming order (stable).
 *   - Missing values (null/undefined/NaN/"") always sink to the bottom.
 * An unknown key returns an unsorted copy.
 */
export function sortBy(list, key, dir, accessors = {}) {
  const items = Array.isArray(list) ? list.slice() : [];
  const spec = accessors[key];
  if (!spec) return items;
  const get = typeof spec === "function" ? spec : spec.get;
  if (typeof get !== "function") return items;
  const then = typeof spec === "object" && typeof spec.then === "function" ? spec.then : null;
  const sign = (isDir(dir) ? dir : naturalDir(key, accessors)) === ASC ? 1 : -1;
  const decorated = items.map((item, i) => ({ item, i, v: get(item) }));
  decorated.sort((x, y) => {
    const bx = blank(x.v);
    const by = blank(y.v);
    if (bx || by) {
      if (bx && by) return (then ? then(x.item, y.item) : 0) || x.i - y.i;
      return bx ? 1 : -1;
    }
    return sign * compareValues(x.v, y.v) || (then ? then(x.item, y.item) : 0) || x.i - y.i;
  });
  return decorated.map((d) => d.item);
}

/**
 * Turn a natural-direction comparator into one for `dir`: the comparator's
 * order when dir is its natural direction, reversed otherwise. For lists
 * whose order is a legacy comparator rather than an accessor.
 */
export function directed(cmp, dir, natural = DESC) {
  return dir && dir !== natural ? (a, b) => cmp(b, a) : cmp;
}

/** Direction words for a key ("High → low", "A → Z", "Youngest first" …). */
export function dirHint(key, dir) {
  const asc = dir === ASC;
  if (["name", "club", "team", "nation", "nationality"].includes(key)) return asc ? "A to Z" : "Z to A";
  if (key === "age") return asc ? "youngest first" : "oldest first";
  if (key === "date" || key === "latest") return asc ? "oldest first" : "newest first";
  if (key === "contract") return asc ? "shortest first" : "longest first";
  return asc ? "low to high" : "high to low";
}

/** Screen-reader label for a sort chip. */
export function sortA11yLabel(label, key, active, dir) {
  if (!active) return `Sort by ${label}`;
  const word = dir === ASC ? "ascending" : "descending";
  return `Sorted by ${label}, ${word} (${dirHint(key, dir)}). Tap to reverse.`;
}
