/**
 * fictional.js
 *
 * Unlicensed mode: every real club and player name is turned into a
 * deterministic look-alike ("close to the real one") and real logos are
 * replaced by generated crests. Entering the licence code on the new-game
 * screen keeps the real names and logos for that save.
 */

export const REAL_DATA_CODE = "REALFOOTY26";

export const isRealDataCode = (code) =>
  String(code || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "") === REAL_DATA_CODE;

export function hashStr(s) {
  let h = 2166136261;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Words that stay untouched in club names (prefixes, suffixes, articles)
const KEEP = new Set(
  [
    "fc", "cf", "afc", "sc", "sv", "ac", "as", "ss", "us", "ud", "cd", "rc", "rcd", "sd", "ca", "cp", "ad", "ce", "cs", "sk", "fk", "bk", "if", "ik",
    "vfb", "vfl", "tsv", "tsg", "ssv", "fsv", "msv", "rb", "red", "bull", "real", "club", "de", "del", "la", "las", "los", "el", "le", "les", "da", "do", "dos",
    "di", "of", "the", "and", "y", "e", "city", "united", "town", "county", "rovers", "wanderers", "athletic", "atletico", "atlético", "athletico",
    "sporting", "olympique", "olympic", "racing", "deportivo", "calcio", "borussia", "eintracht", "dynamo", "inter", "internacional", "fortuna",
    "hotspur", "albion", "villa", "palace", "forest", "rangers", "celtic", "saint", "st", "st.", "stade", "union", "stadium", "1.", "04", "05", "07", "98",
    "1846", "1860", "1899", "1909", "1912", "1919", "1932", "ii", "b", "u23", "sad", "saf", "esporte", "clube", "futebol", "football", "soccer",
    "fútbol", "futbol", "sociedad", "juniors", "plate", "central", "nacional", "national", "academy", "galaxy",
  ].map((w) => w.toLowerCase()),
);

// Sound-alike spelling tweaks: [pattern, replacement]
const RULES = [
  [/ll/, "l"],
  [/([aeiou])l([aeiou])/, "$1ll$2"],
  [/tt/, "t"],
  [/([aeiou])t([aeiou])/, "$1tt$2"],
  [/ss/, "s"],
  [/([aeiou])s([aeiou])/, "$1ss$2"],
  [/ck/, "k"],
  [/c([aou])/, "k$1"],
  [/ph/, "f"],
  [/y$/, "ie"],
  [/ie$/, "y"],
  [/ey$/, "y"],
  [/er$/, "ar"],
  [/ar$/, "er"],
  [/or$/, "ar"],
  [/oo/, "u"],
  [/ou/, "ow"],
  [/ea/, "ee"],
  [/ee/, "ea"],
  [/on$/, "an"],
  [/an$/, "en"],
  [/en$/, "an"],
  [/ham$/, "hamm"],
  [/burg$/, "berg"],
  [/berg$/, "burg"],
  [/ville$/, "vile"],
  [/ford$/, "forth"],
  [/field$/, "feld"],
  [/ton$/, "town"],
  [/sch/, "sh"],
  [/w/, "v"],
  [/v/, "w"],
  [/z/, "s"],
  [/s$/, "z"],
  [/mm/, "m"],
  [/nn/, "n"],
  [/rr/, "r"],
  [/([aeiou])n([aeiou])/, "$1nn$2"],
  [/([aeiou])r([aeiou])/, "$1rr$2"],
  [/i([^aeiou])/, "y$1"],
  [/a([^aeiou])e$/, "ai$1e"],
  [/o([^aeiou]+)$/, "u$1"],
  [/u([^aeiou]+)$/, "o$1"],
  [/a([^aeiou]+)$/, "e$1"],
  [/e([^aeiou]+)$/, "a$1"],
  [/i$/, "y"],
  [/o$/, "u"],
  [/a$/, "ah"],
  [/pp/, "p"],
  [/([aeiou])p([aeiou])/, "$1pp$2"],
  [/uy/, "ui"],
  [/e$/, "a"],
];
const FALLBACK = [/([aeiouy])([bcdfgklmnprstvz])([aeiouy])/, "$1$2$2$3"];

const stripAccents = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ø/g, "o")
    .replace(/Ø/g, "O")
    .replace(/ß/g, "ss")
    .replace(/æ/g, "ae")
    .replace(/[łŁ]/g, "l");

/** One sound-alike tweak to a single word, chosen by a stable hash. */
export function mutateWord(word, salt = "") {
  if (!word || word.length < 3 || /\d/.test(word)) return word;
  const lower = stripAccents(word).toLowerCase();
  if (!/^[a-z'’-]+$/.test(lower)) return word;
  const body = lower.slice(1);
  const options = RULES.filter(([re]) => re.test(body));
  if (!options.length && FALLBACK[0].test(body)) options.push(FALLBACK);
  if (!options.length) return word;
  const [re, rep] = options[hashStr(lower + salt) % options.length];
  const next = lower[0] + body.replace(re, rep);
  if (next === lower) return word;
  const caps = word[0] === word[0].toUpperCase();
  const allCaps = word === word.toUpperCase() && word.length <= 4;
  if (allCaps) return next.toUpperCase();
  return caps ? next[0].toUpperCase() + next.slice(1) : next;
}

/** "Tottenham Hotspur" → "Tottenhamm Hotspur" (stable for a given name). */
export function fakeTeamName(name) {
  if (!name) return name;
  const words = String(name).split(/\s+/);
  let changed = false;
  const out = words.map((w) => {
    const key = stripAccents(w).toLowerCase().replace(/[.,]/g, "");
    if (KEEP.has(key) || KEEP.has(w.toLowerCase())) return w;
    const m = mutateWord(w, "team");
    if (m !== w) changed = true;
    return m;
  });
  if (!changed) {
    // Every word was generic ("Real Sociedad") – tweak the last word anyway
    const i = out.length - 1;
    out[i] = mutateWord(out[i], "force") || out[i];
  }
  return out.join(" ");
}

/** Short names / initials follow the fictional name. */
export function fakeShortName(fakeName, realShort) {
  if (!realShort) return realShort;
  if (realShort.length <= 4 && realShort === realShort.toUpperCase()) {
    const letters = stripAccents(fakeName).replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean);
    if (letters.length >= 2 && realShort.length <= 3) return letters.map((w) => w[0]).join("").slice(0, 3).toUpperCase();
    return stripAccents(fakeName).replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
  }
  return fakeTeamName(realShort);
}

/** "B. Saka" → "B. Sakka"; first names are kept, surnames tweaked. */
export function fakePlayerName(name) {
  if (!name) return name;
  const parts = String(name).split(/\s+/);
  if (parts.length === 1) return mutateWord(parts[0], "p");
  // Suffixes ("Jr.", "Júnior", "II") don't count as a surname: with only a
  // suffix after it, the first word is the name to change ("Vini Jr.").
  const SUFFIX = /^(jr\.?|j[uú]nior|sr\.?|filho|neto|ii|iii|iv)$/i;
  const named = parts.filter((w, i) => i > 0 && !SUFFIX.test(w) && !/^[A-Z]\.$/.test(w) && w.length > 2).length;
  return parts
    .map((w, i) => {
      if (i === 0) return named ? w : mutateWord(w, "p");
      if (SUFFIX.test(w) || /^[A-Z]\.$/.test(w) || w.length <= 2) return w;
      return mutateWord(w, "p");
    })
    .join(" ");
}

/**
 * Apply unlicensed naming to a raw DB team row. Generated clubs (tiers the
 * database doesn't cover) carry real club names too, so they get look-alikes
 * as well — the same names world.js compactTeam gives them in the World view.
 * Idempotent: a row that already has `real_name` is returned unchanged.
 */
export function fictionalizeTeamRow(row) {
  if (!row || row.real_name !== undefined) return row;
  const base = row.display_name || row.team_name;
  const name = fakeTeamName(base);
  return {
    ...row,
    real_name: base,
    team_name: name,
    display_name: name,
    short_name: fakeShortName(name, row.short_name),
    symbolic_name: "",
    team_logo_url: "",
  };
}

/** Apply unlicensed naming to a raw DB player row. */
export function fictionalizePlayerRow(row, teamNameById) {
  if (!row) return row;
  const tn = teamNameById?.[String(row.team_id)];
  return {
    ...row,
    short_name: fakePlayerName(row.short_name || row.long_name),
    long_name: fakePlayerName(row.long_name || row.short_name),
    team_name: tn || fakeTeamName(row.team_name),
    player_face_url: "",
  };
}
